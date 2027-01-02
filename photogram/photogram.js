// MineGeo — Pengolah Foto Udara (ODM): modul proses utama TERPISAH dari jendela utama.
//
// Prinsip isolasi (agar MineGeo dan ODM tidak saling mengganggu):
//  • ODM berjalan sebagai proses sistem operasi sendiri (cucu proses, lepas dari job object MineGeo) dengan prioritas
//    "di bawah normal" → MineGeo tetap responsif; bila MineGeo ditutup / crash, ODM tetap berjalan sampai selesai.
//  • Semua status job ada di berkas pada folder proyek (pid.json, odm.log, exitcode.txt) → setelah MineGeo dibuka lagi
//    job "disambung" kembali; job yang mati di tengah (PC mati, proses dihentikan) ditandai "terputus" dan bisa
//    dilanjutkan (ODM melanjutkan dari tahap terakhir yang belum selesai).
//  • Jendela Pengolah Foto Udara adalah proses renderer tersendiri; crash di jendela ini tidak mengenai jendela utama
//    (dan sebaliknya). Konversi DSM/DTM → TIN dikerjakan di jendela foto, jendela utama hanya menerima hasil akhir.
//  • Semua handler IPC & timer di modul ini dibungkus try/catch: galat di sini tidak pernah menjatuhkan proses utama.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Notification } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const crypto = require('crypto');
const path = require('path');
const { spawn, execFile } = require('child_process');
const OC = require('./odmcore');
const CR = require('./crs');
const GE = require('./geoid');
const zlib = require('zlib');
const UC = require('../updater/core');

const IS_WIN = process.platform === 'win32';
const APPDIR = path.join(__dirname, '..');
const HOME = process.env.MINEGEO_PG_HOME || path.join(IS_WIN ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : path.join(os.homedir(), '.cache'), 'MineGeo-ODM');
const F = { state: path.join(HOME, 'state.json'), projects: path.join(HOME, 'projects.json'), log: path.join(HOME, 'photogram.log'), downloads: path.join(HOME, 'downloads'), pycache: path.join(HOME, 'pycache') };
const JOBDIR = 'minegeo-job';
const PHOTO_EXT = /\.(jpe?g|tiff?)$/i;

let netRequest = null, psEnv = () => process.env, getMain = () => null;
let S = { odm: null, lastRoot: '' };
let projects = [];                 // [{ id, name, root, dir, created }]
const rt = new Map();              // id → status runtime (parser, offset log, persiapan, cek pid)
let photoWin = null, pollTimer = null, inited = false;
const inst = { state: 'idle', progress: null, error: '', detail: '', ac: null, files: 0 };

function log(m) { try { fs.mkdirSync(HOME, { recursive: true }); fs.appendFileSync(F.log, `${new Date().toISOString()} ${m}\n`); } catch { } }
function saveState() { try { UC.writeJsonAtomic(F.state, S); } catch (e) { log('gagal simpan state: ' + e.message); } }
function saveProjects() { try { UC.writeJsonAtomic(F.projects, projects); } catch (e) { log('gagal simpan daftar proyek: ' + e.message); } }
const jobPath = (p, f) => path.join(p.dir, JOBDIR, f);
// dialog sistem dari proses utama ikut bahasa tampilan (dikirim jendela lewat pg:lang)
const tx = (id, en) => (S.lang === 'en' ? en : id);
const readText = async (f) => { try { return await fsp.readFile(f, 'utf8'); } catch { return null; } };
const exists = async (f) => { try { return await fsp.stat(f); } catch { return null; } };
const errMsg = (e) => (e && e.message) || String(e);

// ======================================================================
// Komponen ODM (unduh resmi + pasang senyap per pengguna, atau pakai yang sudah terpasang)
// ======================================================================
function hasOddChars(p) { return /[^\x21-\x7e]/.test(p); }   // spasi / non-ASCII: dihindari untuk folder ODM
function odmTargetDir() {
  const a = path.join(HOME, 'odm-' + OC.ODM_PKG.version);
  if (!IS_WIN || !hasOddChars(a)) return a;
  return path.join((process.env.SystemDrive || 'C:') + '\\', 'MineGeo-ODM', 'odm-' + OC.ODM_PKG.version);
}
async function validateOdmDir(dir) {
  if (!dir) return { ok: false, error: 'Folder ODM belum dipilih' };
  const need = IS_WIN ? ['run.py', 'win32env.bat'] : ['run.py'];
  for (const f of need) if (!(await exists(path.join(dir, f)))) return { ok: false, error: `Folder ini bukan instalasi ODM (${f} tidak ada)` };
  // ODM 3.6.x: Python 3.12 disalin installer ke venv\Scripts (lihat innosetup.iss & win32env.bat ODM)
  if (IS_WIN && !(await exists(path.join(dir, 'venv', 'Scripts', 'python.exe')))) return { ok: false, error: 'Instalasi ODM tidak lengkap (lingkungan Python ODM tidak ada) — pasang ulang' };
  const v = ((await readText(path.join(dir, 'VERSION'))) || '').split(/\r?\n/)[0].trim();
  return { ok: true, version: v || '?' };
}
function odmStatus() {
  return {
    installed: !!(S.odm && S.odm.dir), dir: S.odm && S.odm.dir, version: S.odm && S.odm.version, source: S.odm && S.odm.source, testedAt: S.odm && S.odm.testedAt, testOut: S.odm && S.odm.testOut,
    pkg: { version: OC.ODM_PKG.version, size: OC.ODM_PKG.size, url: OC.ODM_PKG.url, sha256: OC.ODM_PKG.sha256, license: OC.ODM_PKG.license },
    target: odmTargetDir(), platform: process.platform,
    inst: { state: inst.state, progress: inst.progress, error: inst.error, detail: inst.detail, files: inst.files }
  };
}
function setInst(state, extra = {}) { inst.state = state; Object.assign(inst, extra); if (state !== 'failed') inst.error = ''; push(); }
function instFail(e) { inst.state = 'failed'; inst.error = errMsg(e); log('ODM pasang GAGAL: ' + inst.error); push(); }

async function installOdm() {
  if (['downloading', 'verifying', 'installing', 'testing'].includes(inst.state)) return odmStatus();
  if (!IS_WIN) throw new Error('Pemasangan ODM otomatis hanya untuk Windows. Di Linux/macOS pakai "Gunakan ODM yang sudah terpasang".');
  if (!netRequest) throw new Error('Modul unduhan tidak tersedia');
  const K = OC.ODM_PKG, dest = path.join(F.downloads, K.name);
  // ruang disk: installer + hasil pasang (±2,5 GB)
  const free = diskFree(odmTargetDir());
  if (free !== null && free < K.size + 3.2e9) throw new Error(`Ruang disk tidak cukup untuk ODM (perlu ±3.5 GB, tersedia ${(free / 1e9).toFixed(1)} GB)`);
  inst.ac = new AbortController();
  setInst('downloading', { progress: { got: 0, total: K.size, pct: 0, speed: 0 }, detail: '' });
  const meter = new UC.RateMeter();
  (async () => {
    try {
      if (!(await exists(dest)) || (await UC.hashFile(dest)).sha256 !== K.sha256) {
        await UC.download({
          url: K.url, dest, size: K.size, sha256: K.sha256, request: netRequest, signal: inst.ac.signal,
          onProgress: (got, total) => { meter.add(got); inst.progress = { got, total, pct: Math.round(got / total * 1000) / 10, speed: meter.rate() }; push(); }
        });
      }
      setInst('verifying', { progress: null });
      const h = await UC.hashFile(dest);
      if (h.size !== K.size || h.sha256 !== K.sha256) { try { fs.unlinkSync(dest); } catch { } throw new Error('SHA-256 installer ODM tidak cocok dengan versi teruji — berkas dihapus, coba unduh ulang'); }
      log(`installer ODM terverifikasi sha256=${h.sha256}`);
      await runInstaller(dest, true);
    } catch (e) {
      if (e && e.name === 'AbortError') { setInst('idle', { progress: null, detail: 'Unduhan dijeda — klik Unduh & pasang untuk melanjutkan' }); return; }
      instFail(e);
    }
  })();
  return odmStatus();
}
function pauseInstall() { if (inst.ac && inst.state === 'downloading') inst.ac.abort(); return odmStatus(); }

async function installFromFile(file, confirmed) {
  if (!IS_WIN) throw new Error('Installer ODM (.exe) hanya untuk Windows');
  const h = await UC.hashFile(file);
  const verified = h.sha256 === OC.ODM_PKG.sha256;
  if (!verified && !confirmed) return { needConfirm: true, sha256: h.sha256, size: h.size };
  (async () => { try { await runInstaller(file, verified); } catch (e) { instFail(e); } })();
  return odmStatus();
}
// Inno Setup senyap, per pengguna (tanpa UAC); VC++ runtime dipasang installer ODM bila belum ada (bisa minta izin admin)
async function runInstaller(exe, verified) {
  const dir = odmTargetDir();
  const logf = path.join(HOME, 'odm-install.log');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try { fs.unlinkSync(logf); } catch { }
  setInst('installing', { progress: null, files: 0, detail: dir });
  log(`pasang ODM: ${exe} → ${dir} (terverifikasi: ${verified})`);
  const args = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/CURRENTUSER', '/NOICONS', `/DIR="${dir}"`, `/LOG="${logf}"`];
  const code = await new Promise((resolve, reject) => {
    const ch = spawn(exe, args, { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
    const t = setInterval(() => { try { const s = fs.readFileSync(logf, 'utf8'); inst.files = (s.match(/Dest filename:/g) || []).length; push(); } catch { } }, 2000);
    const to = setTimeout(() => { try { ch.kill(); } catch { } }, 60 * 60 * 1000);
    ch.on('error', (e) => { clearInterval(t); clearTimeout(to); reject(e); });
    ch.on('exit', (c) => { clearInterval(t); clearTimeout(to); resolve(c); });
  });
  if (code !== 0) {
    let tail = ''; try { tail = fs.readFileSync(logf, 'utf8').split(/\r?\n/).filter(Boolean).slice(-6).join(' | '); } catch { }
    throw new Error(`Installer ODM berhenti dengan kode ${code}. ${tail}`);
  }
  const v = await validateOdmDir(dir);
  if (!v.ok) throw new Error(v.error);
  S.odm = { dir, version: v.version, source: verified ? 'minegeo' : 'file', at: new Date().toISOString() };
  saveState();
  await testOdm();
}
// uji cepat: lingkungan Python ODM bisa dimuat (run.py --version)
async function testOdm() {
  if (!S.odm) throw new Error('ODM belum terpasang');
  setInst('testing', { progress: null });
  const dir = S.odm.dir;
  const r = await new Promise((resolve) => {
    let cmd, args, opts = { cwd: dir, windowsHide: true, timeout: 180000, maxBuffer: 4 << 20 };
    if (IS_WIN) { cmd = process.env.ComSpec || 'cmd.exe'; args = ['/d', '/s', '/c', `"call "${path.join(dir, 'win32env.bat')}" >nul && python -X utf8 "${path.join(dir, 'run.py')}" --version"`]; opts.windowsVerbatimArguments = true; }
    else { cmd = 'python3'; args = [path.join(dir, 'run.py'), '--version']; }
    execFile(cmd, args, opts, (err, out, errOut) => resolve({ err, out: String(out || '') + String(errOut || '') }));
  });
  const m = /ODM\s+(\d+\.\d+\.\d+)/.exec(r.out);
  S.odm.testedAt = new Date().toISOString(); S.odm.testOut = (m ? m[0] : r.out.trim().split(/\r?\n/).slice(-3).join(' ')).slice(0, 300);
  if (m) S.odm.version = m[1];
  saveState();
  if (!m) { const e = new Error('ODM terpasang tetapi tidak dapat dijalankan: ' + (r.err ? errMsg(r.err) + ' ' : '') + S.odm.testOut); instFail(e); return odmStatus(); }
  log('uji ODM: ' + S.odm.testOut);
  setInst('done', { detail: S.odm.testOut });
  return odmStatus();
}
async function useExisting(dir) {
  const v = await validateOdmDir(dir);
  if (!v.ok) throw new Error(v.error);
  S.odm = { dir, version: v.version, source: 'custom', at: new Date().toISOString() };
  saveState(); log('pakai ODM yang sudah terpasang: ' + dir);
  return testOdm();
}
async function forgetOdm(uninstall) {
  if (anyRunning()) throw new Error('Hentikan pengolahan yang sedang berjalan terlebih dahulu');
  const o = S.odm; S.odm = null; saveState();
  if (uninstall && o && o.source !== 'custom' && IS_WIN) {
    const un = path.join(o.dir, 'unins000.exe');
    if (await exists(un)) await new Promise((res) => { const ch = spawn(un, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { windowsHide: true, stdio: 'ignore' }); ch.on('exit', res); ch.on('error', res); });
  }
  setInst('idle', { detail: '' });
  return odmStatus();
}

// ======================================================================
// Proyek & job
// ======================================================================
async function scanPhotos(dir) {
  const es = await fsp.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of es) {
    if (!e.isFile() || !PHOTO_EXT.test(e.name)) continue;
    const st = await exists(path.join(dir, e.name)); if (!st) continue;
    out.push({ name: e.name, path: path.join(dir, e.name), size: st.size });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return out;
}
async function readHead(p, n = 262144) {
  const fh = await fsp.open(p, 'r');
  try { const b = Buffer.alloc(Math.min(n, 4 << 20)); const { bytesRead } = await fh.read(b, 0, b.length, 0); return new Uint8Array(b.buffer, b.byteOffset, bytesRead); }
  finally { await fh.close(); }
}
function diskFree(p) {
  try { let d = p; while (d && !fs.existsSync(d)) d = path.dirname(d); const st = fs.statfsSync(d); return st.bavail * st.bsize; } catch { return null; }
}

// lokasi asli sebuah foto: job.src[nama] (foto dari beberapa folder / dipilih satu per satu) atau folder foto proyek
const srcOf = (job, n) => (job.src && job.src[n]) || path.join(job.photosDir || '', n);
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// daftar berkas → { nama unik di proyek: lokasi asli }. Nama yang sama dari folder lain (DJI_0001.JPG) diberi awalan nama foldernya.
async function photoSources(files, used = new Set(), skipSrc = new Set()) {
  const out = [], seen = new Set(skipSrc), low = new Set([...used].map(n => n.toLowerCase()));
  for (const f of files || []) {
    const full = path.resolve(String(f)), key = full.toLowerCase();
    if (seen.has(key) || !PHOTO_EXT.test(full)) continue;
    const st = await exists(full); if (!st || !st.isFile()) continue;
    seen.add(key);
    // spasi pada nama foto memutus kolom gcp_list.txt / geo.txt ODM
    const base = path.basename(full).replace(/\s+/g, '_'), dir = OC.safeName(path.basename(path.dirname(full)));
    let n = base; for (let k = 1; low.has(n.toLowerCase()); k++) n = k === 1 ? `${dir}_${base}` : `${dir}_${k}_${base}`;
    low.add(n.toLowerCase());
    out.push({ name: n, src: full, size: st.size });
  }
  return out;
}

// o: { name, root, photosDir, photos: [nama], files: [lokasi foto, boleh dari beberapa folder], gcp, opts: { preset, dsm, dtm, orthoRes, demRes, threads, model3d, … } }
async function createProject(o) {
  const name = OC.safeName(o.name);
  if (!o.root) throw new Error('Folder proyek belum dipilih');
  const dir = path.join(o.root, name);
  if (projects.some(p => path.resolve(p.dir).toLowerCase() === path.resolve(dir).toLowerCase())) throw new Error('Proyek dengan folder ini sudah ada di daftar');
  const st = await exists(dir);
  if (st && (await fsp.readdir(dir)).length) throw new Error(`Folder ${dir} sudah berisi data — pilih nama proyek lain`);
  let pick, src = null, photosDir = o.photosDir || '';
  if (o.files && o.files.length) {
    pick = await photoSources(o.files);
    if (pick.length) photosDir = path.dirname(pick[0].src);
    src = {}; for (const f of pick) if (f.src !== path.join(photosDir, f.name)) src[f.name] = f.src;
    if (!Object.keys(src).length) src = null;
  } else {
    const all = await scanPhotos(photosDir);
    pick = o.photos && o.photos.length ? all.filter(f => o.photos.includes(f.name)) : all;
  }
  if (pick.length < 2) throw new Error('Foto di folder tersebut kurang (minimal 2, disarankan puluhan)');
  if (samePath(photosDir, path.join(dir, 'images'))) throw new Error('Folder foto tidak boleh sama dengan folder hasil');
  await fsp.mkdir(path.join(dir, JOBDIR), { recursive: true });
  await fsp.mkdir(path.join(dir, 'images'), { recursive: true });
  let gcpPath = null;
  if (o.gcp) { gcpPath = path.join(dir, 'gcp_list.txt'); await fsp.copyFile(o.gcp, gcpPath); }
  const threads = Math.max(0, Math.min(os.cpus().length, Math.round(+(o.opts && o.opts.threads) || 0)));      // 0 = otomatis (dihitung per tahap dari RAM)
  const opts = { ...(o.opts || {}), threads };
  const args = OC.buildArgs({ ...opts, name, projectRoot: o.root, gcpPath });
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const job = { id, name, root: o.root, dir, created: new Date().toISOString(), photosDir, ...(src ? { src } : {}), photos: pick.map(f => f.name), bytes: pick.reduce((a, f) => a + f.size, 0), gcp: gcpPath, opts, args, prepared: false, runs: [] };
  UC.writeJsonAtomic(jobPath(job, OC.JOB_FILES.job), job);
  projects.unshift({ id, name, root: o.root, dir, created: job.created });
  saveProjects();
  S.lastRoot = o.root; saveState();
  log(`proyek baru ${name} (${pick.length} foto) di ${dir}`);
  prepare(id, { autostart: o.autostart !== false, align: !!o.align });
  return { ok: true, id };
}
// ---------- proyek awan titik dari luar (LAS / LAZ pemindai, drone lain, perangkat lunak lain) ----------
// Struktur folder sama dengan proyek ODM (LAZ di odm_georeferencing, DEM di odm_dem) supaya sunting, impor & ekspor memakai jalur yang sama.
// job.kind = 'awan'; job.cloud = { src, step, crs: { code, name } | null, origin: [x, y, 0], ready, info }
const isCloud = (job) => !!(job && job.kind === 'awan');
// o: { name, root, file, crs: 'EPSG:…' | '' (lokal), step (m, 0 = semua titik) }
async function createCloud(o) {
  if (!S.odm) throw new Error(tx('Komponen ODM belum terpasang — awan titik dibaca dengan Python + PDAL milik ODM', 'The ODM component is not installed — point clouds are read with the Python + PDAL of ODM'));
  const name = OC.safeName(o.name);
  if (!o.root) throw new Error('Folder proyek belum dipilih');
  const st = o.file && await exists(o.file); if (!st || !st.isFile()) throw new Error(tx('Berkas awan titik tidak ditemukan', 'Point cloud file not found'));
  const info = OC.lasInfo(await readHead(o.file, 1 << 20));
  if (!info.n) throw new Error(tx('Berkas tidak berisi titik', 'The file contains no points'));
  const [x0, y0, , x1, y1] = info.box;
  if (Math.abs(x0) <= 180 && Math.abs(x1) <= 180 && Math.abs(y0) <= 90 && Math.abs(y1) <= 90 && x1 - x0 < 1 && y1 - y0 < 1) throw new Error(tx('Koordinat berkas dalam derajat (lintang / bujur) — ekspor dulu ke koordinat meter (UTM / TM-3 / lokal)', 'The file uses degrees (latitude / longitude) — export it to metres first (UTM / TM-3 / local)'));
  let crs = null;
  if (o.crs) { let c; try { c = CR.resolve(o.crs); } catch (e) { const m = /^EPSG:(\d+)$/i.exec(o.crs); if (!m) throw e; c = { code: 'EPSG:' + m[1], name: 'EPSG:' + m[1] }; } if (c.geographic) throw new Error(tx('Pilih sistem koordinat proyeksi (meter)', 'Choose a projected coordinate system (metres)')); crs = { code: c.code, name: c.name }; }
  const dir = path.join(o.root, name);
  if (projects.some(p => path.resolve(p.dir).toLowerCase() === path.resolve(dir).toLowerCase())) throw new Error('Proyek dengan folder ini sudah ada di daftar');
  const d0 = await exists(dir);
  if (d0 && (await fsp.readdir(dir)).length) throw new Error(`Folder ${dir} sudah berisi data — pilih nama proyek lain`);
  const free = diskFree(o.root); if (free !== null && free < st.size * 1.3 + 300e6) throw new Error(tx('Ruang disk folder hasil tidak cukup', 'Not enough disk space in the result folder'));
  await fsp.mkdir(path.join(dir, JOBDIR), { recursive: true });
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const origin = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), 0];
  const job = { id, kind: 'awan', name, root: o.root, dir, created: new Date().toISOString(), photosDir: '', photos: [], bytes: st.size, gcp: null, opts: {}, args: [], prepared: false, runs: [], cloud: { src: o.file, step: Math.max(0, +o.step || 0), crs, origin, ready: false, info: { ...info, wkt: undefined } } };
  UC.writeJsonAtomic(jobPath(job, OC.JOB_FILES.job), job);
  projects.unshift({ id, name, root: o.root, dir, created: job.created }); saveProjects();
  S.lastRoot = o.root; saveState();
  log(`proyek awan titik ${name} (${info.n} titik) dari ${o.file}`);
  cloudPrepare(id).catch(() => { });
  return { ok: true, id };
}
// salin / ubah berkas menjadi LAZ proyek + titik tampilan (bisa diulang bila terputus)
async function cloudPrepare(id) {
  const p = proj(id), job = await readJob(p); if (!isCloud(job)) throw new Error('Bukan proyek awan titik');
  const c = job.cloud, laz = path.join(p.dir, ...PC_LAZ.split('/'));
  if (!(await exists(c.src))) { const m = tx('Berkas sumber tidak ditemukan: ', 'Source file not found: ') + c.src; pcRun.set(id, { state: 'gagal', msg: m, at: new Date().toISOString(), kind: 'open' }); push(); throw new Error(m); }
  return pcTask(id, 'open', async (st) => {
    const r = await runPcPython(p, { mode: 'open', src: c.src, laz, step: c.step, out: jobPath(p, PC_VIEW), max: PC_SHOW }, 'buka', st);
    const org = r.origin || c.origin;
    await fsp.writeFile(path.join(p.dir, 'odm_georeferencing', 'coords.txt'), `${c.crs ? c.crs.code : 'Lokal'}\n${org[0]} ${org[1]}\n`, 'utf8');
    await patchJob(p, job, x => { x.cloud = { ...x.cloud, origin: org, ready: true }; x.prepared = true; x.pc = { view: viewInfo(r, x, null) }; });
    log(`awan titik ${p.name}: ${r.total} titik dibuka (${r.sec} dtk)`);
    return { ok: true, n: r.total };
  });
}
async function refreshCloud(p, r, job) {
  const run = pcRun.get(p.id), c = job.cloud || {}, opening = !!(run && run.state === 'berjalan' && run.kind === 'open');
  const status = c.ready ? 'selesai' : opening ? 'menyiapkan' : 'belumsiap';
  r.last = status;
  const outputs = c.ready ? await listOutputs(p) : [];
  if (outputs.crs) outputs.crs.text = c.crs ? c.crs.name : 'Koordinat lokal';
  return {
    id: p.id, name: p.name, dir: p.dir, root: p.root, created: p.created, kind: 'awan', cloud: { src: c.src, step: c.step, crs: c.crs, origin: c.origin, info: c.info, ready: !!c.ready }, status,
    statusLabel: c.ready ? 'Awan titik siap' : opening ? 'Membuka awan titik' : 'Belum selesai dibuka', photos: 0, photosAll: 0, dirty: false, bytes: job.bytes, opts: {}, gcp: false, prep: null, startError: '', runs: 0, ref: null, post: null,
    pcRun: run || null, pc: job.pc || null, outHeight: '', progress: { done: [], stage: '', pct: c.ready ? 100 : (run && run.pct) || 0 }, warn: '', hints: [], tail: await tailText(p), outputs
  };
}
async function tailText(p) { const f = jobPath(p, OC.JOB_FILES.log), st = await exists(f); if (!st) return []; const fh = await fsp.open(f, 'r'); try { const n = Math.min(16384, st.size), b = Buffer.alloc(n); await fh.read(b, 0, n, st.size - n); return b.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-80); } finally { await fh.close(); } }

async function readJob(p) { return UC.readJson(jobPath(p, OC.JOB_FILES.job)); }
// ubah sebagian job.json dari isi TERBARU di disk: langkah yang lama (salin foto, proyeksi ulang, sunting awan titik) tidak
// boleh menimpa perubahan lain yang disimpan selama langkah itu berjalan (GCP, referensi, foto nonaktif)
async function patchJob(p, job, fn) { const j = (await readJob(p)) || job; fn(j); fn(job); UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), j); }
function R(id) { if (!rt.has(id)) rt.set(id, { parser: OC.createLogParser(), off: 0, prep: null, verified: null, last: null, notified: false }); return rt.get(id); }

// salin foto (hard link bila satu drive → instan & tanpa ruang tambahan; selain itu salin), bisa dilanjutkan
async function prepare(id, { autostart = true, align = false } = {}) {
  const p = projects.find(x => x.id === id); if (!p) return;
  const r = R(id);
  if (r.prep && r.prep.active) return;
  const job = await readJob(p); if (!job) return;
  r.prep = { active: true, done: 0, total: job.photos.length, cancel: false, linked: 0, error: '' };
  push();
  try {
    const free = diskFree(p.dir);
    const off = new Set(job.off || []);
    r.prep.total = job.photos.length - off.size;
    for (const n of job.photos) {
      if (off.has(n)) continue;
      if (r.prep.cancel) throw new Error('Persiapan dibatalkan');
      const src = srcOf(job, n), dst = path.join(p.dir, 'images', n);
      const s = await exists(src); if (!s && await exists(dst)) { r.prep.done++; continue; }   // sudah disalin; folder sumber boleh sudah dipindah
      if (!s) throw new Error('Foto tidak ditemukan: ' + src);
      const d = await exists(dst);
      if (!(d && d.size === s.size)) {
        if (d) await fsp.unlink(dst);
        try { await fsp.link(src, dst); r.prep.linked++; }
        catch { if (free !== null && diskFree(p.dir) < s.size + 200e6) throw new Error('Ruang disk habis saat menyalin foto'); await fsp.copyFile(src, dst + '.tmp'); await fsp.rename(dst + '.tmp', dst); }
      }
      r.prep.done++; push();
    }
    await patchJob(p, job, j => { j.prepared = true; });
    r.prep = null;
    log(`foto siap: ${p.name}`);
    if (autostart) { try { await startJob(id, { align }); } catch (e) { log('mulai otomatis: ' + errMsg(e)); r.startError = errMsg(e); } }
  } catch (e) {
    r.prep = { active: false, error: errMsg(e) };
    log(`persiapan ${p.name} gagal: ${errMsg(e)}`);
  }
  push();
}

function pidAlive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// PID bisa dipakai ulang oleh proses lain setelah PC dinyalakan ulang: cocokkan waktu mulai / baris perintah
async function verifyPid(info) {
  if (!pidAlive(info.pid)) return false;
  if (IS_WIN) {
    if (!info.start) return true;
    const out = await psRun(`$p = Get-Process -Id ${+info.pid} -ErrorAction SilentlyContinue; if ($p) { $p.StartTime.ToUniversalTime().ToString('o') }`);
    const t = Date.parse((out || '').trim());
    return isFinite(t) && Math.abs(t - Date.parse(info.start)) < 3000;
  }
  try { return fs.readFileSync(`/proc/${info.pid}/cmdline`, 'utf8').includes('run-job'); } catch { return process.platform !== 'linux'; }
}
function psRun(script, timeout = 30000) {
  return new Promise((resolve) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { timeout, windowsHide: true, env: psEnv() }, (err, out, e2) => resolve(err ? null : String(out)));
  });
}

function anyRunning() { for (const p of projects) { const r = rt.get(p.id); if (r && (r.last === 'berjalan' || (r.prep && r.prep.active))) return true; } return false; }

const RERUN_FROM = ['opensfm', 'openmvs', 'odm_filterpoints', 'odm_meshing', 'odm_georeferencing', 'odm_dem', 'odm_orthophoto'];
// o: { fresh: dari awal, from: tahap ODM, align: berhenti sesudah penyelarasan foto, optimal: kamera dihitung ulang dari penyelarasan
// yang sudah ada (GCP / posisi foto berubah) tanpa mengekstrak & mencocokkan fitur lagi }
async function startJob(id, o = {}) {
  let fresh = !!o.fresh || !!o.optimal;
  const p = projects.find(x => x.id === id); if (!p) throw new Error('Proyek tidak ditemukan');
  if (!S.odm) throw new Error('Komponen ODM belum terpasang');
  const v = await validateOdmDir(S.odm.dir); if (!v.ok) throw new Error(v.error);
  for (const q of projects) if (q.id !== id && rt.get(q.id) && rt.get(q.id).last === 'berjalan') throw new Error(`Proyek "${q.name}" masih diproses — satu pengolahan pada satu waktu agar komputer tetap responsif`);
  const job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (isCloud(job)) throw new Error('Proyek awan titik tidak diproses dengan ODM');
  if (!job.prepared) throw new Error('Foto belum siap');
  const cur = await refresh(p); if (cur.status === 'berjalan') return cur;
  // langkah MineGeo yang masih memakai berkas hasil (sunting awan titik, proyeksi ulang, ekspor) diselesaikan dulu
  if (pcRun.get(id) && pcRun.get(id).state === 'berjalan') throw new Error(tx('Tunggu awan titik selesai diproses', 'Wait until the point cloud has been processed'));
  if (postRun.get(id) && postRun.get(id).state === 'berjalan') throw new Error(tx('Tunggu proyeksi ulang hasil selesai', 'Wait until the results have been reprojected'));
  if (exportBusy.has(id)) throw new Error(tx('Tunggu ekspor hasil selesai', 'Wait until the results have been exported'));
  cropGuard(id);
  // pengaturan referensi aktif: geo.txt / gcp_list.txt ditulis ulang dari data terbaru (EXIF, GCP, geoid)
  const ws0 = await wsRead(p, job);
  if (ws0.ref && ws0.ref.on) {
    const a = await applyReference(p, job, ws0, { fresh });
    if (a.res && a.res.noMeta) throw new Error(`${a.res.noMeta} foto belum terbaca posisi GPS-nya — buka ruang kerja proyek (tab Foto) sampai semua terbaca, lalu mulai lagi`);
  } else if (!job.runs.length || fresh || job.dirty || job.rtkGeo) await applyReference(p, job, ws0, { geoOnly: true, fresh });
  const optimal = !!o.optimal && job.runs.length > 0 && await canOptimize(p, job);
  // melanjutkan penyelarasan yang terputus = tetap berhenti sesudah penyelarasan
  const align = o.align !== undefined ? !!o.align : !!job.alignOnly && cur.status !== 'selesai' && !o.from && !o.fresh;
  // foto dinonaktifkan / GCP diubah sesudah pernah diproses → ODM harus mengulang dari awal agar perubahan dipakai
  if (job.dirty && job.runs.length) fresh = true;
  job.dirty = job.dirtyRef = false; job.ranPhotos = activeSig(job); job.ranFeature = OC.procOf(job.opts).feature; job.alignOnly = align;
  // hasil proyeksi ulang lama tidak berlaku lagi untuk hasil yang akan dibuat
  postRun.delete(id); job.post = null;
  for (const d of [[POST_DIR], [CUT_DIR, 'crs']]) await fsp.rm(path.join(p.dir, ...d, 'info.json'), { force: true }).catch(() => { });
  // bangun ulang DSM / DTM dari awan titik yang sudah disunting: ODM mengulang mulai tahap odm_dem (LAZ dipakai apa adanya)
  const from = !fresh && RERUN_FROM.includes(o.from) ? o.from : '';
  if (from === 'odm_dem' && !o.manual) { if (!(await exists(path.join(p.dir, ...PC_LAZ.split('/'))))) throw new Error(tx('Awan titik LAZ belum ada', 'The LAZ point cloud does not exist yet')); }
  const last = job.args[job.args.length - 1], base = job.args.slice(0, -1);
  if (align) { const i = base.indexOf('--end-with'); if (i >= 0) base.splice(i, 2); base.push('--end-with', 'opensfm'); }
  const args = [...base, ...(fresh ? ['--rerun-all'] : from ? ['--rerun-from', from] : []), last];
  const jd = path.join(p.dir, JOBDIR);
  for (const f of [OC.JOB_FILES.exit, OC.JOB_FILES.cancel, 'exitcode.tmp']) { try { await fsp.unlink(path.join(jd, f)); } catch { } }
  // penjalan ODM (thread per tahap dari RAM, ulang otomatis bila RAM habis, perbaikan data setengah jadi): disalin ke folder job
  // karena Python tidak bisa membaca isi app.asar
  for (const f of ['minegeo_odm.py', 'minegeo_orto.py']) await fsp.writeFile(path.join(jd, f), await fsp.readFile(path.join(__dirname, f)));
  const cfg = path.join(jd, 'run.json'), pc = OC.procOf(job.opts);
  UC.writeJsonAtomic(cfg, { odmDir: S.odm.dir, jobDir: jd, log: jobPath(p, OC.JOB_FILES.log), beban: pc.beban, threads: +(job.opts || {}).threads || 0, skip: align ? [] : OC.stagePlan(job.opts).skip, align, optimal });
  await fsp.rm(path.join(jd, 'ram.json'), { force: true }).catch(() => { });
  let info;
  if (IS_WIN) {
    const script = path.join(jd, 'run-job.cmd');
    await fsp.writeFile(script, OC.jobScriptWin({ odmDir: S.odm.dir, args, cfg, pycache: F.pycache }), 'utf8');
    // PowerShell (anak biasa, di dalam job object MineGeo) → Start-Process cmd.exe: cucu proses lepas otomatis dari
    // job object (silent breakaway) sehingga ODM tetap berjalan walau MineGeo ditutup / crash.
    const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const out = await psRun(`$ErrorActionPreference = 'Stop'; $p = Start-Process -FilePath ${psq(process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe')} -ArgumentList ${psq('/d /s /c ""' + script + '""')} -WorkingDirectory ${psq(jd)} -WindowStyle Hidden -PassThru; [pscustomobject]@{ pid = $p.Id; start = $p.StartTime.ToUniversalTime().ToString('o') } | ConvertTo-Json -Compress`, 60000);
    try { info = JSON.parse(UC.stripBom((out || '').trim())); } catch { info = null; }
    if (!info || !info.pid) throw new Error('ODM tidak dapat dijalankan (PowerShell diblokir kebijakan / antivirus?)');
  } else {
    const script = path.join(jd, 'run-job.sh');
    await fsp.writeFile(script, OC.jobScriptSh({ odmDir: S.odm.dir, args, cfg }), { mode: 0o755 });
    const ch = spawn('/bin/sh', [script], { cwd: jd, detached: true, stdio: 'ignore' });   // sesi sendiri (setsid)
    await new Promise((res, rej) => { ch.once('spawn', res); ch.once('error', rej); });
    ch.unref();
    info = { pid: ch.pid, start: new Date().toISOString() };
  }
  info.at = new Date().toISOString(); info.platform = process.platform; info.fresh = fresh;
  UC.writeJsonAtomic(path.join(jd, OC.JOB_FILES.pid), info);
  job.runs.push({ start: info.at, pid: info.pid, fresh, ...(from ? { from } : {}), ...(align ? { align } : {}), ...(optimal ? { optimal } : {}) });
  if (from === 'odm_dem' && job.pc) job.pc.demRun = job.runs.length;
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
  const r = R(id); r.verified = true; r.notified = false; r.startError = '';
  log(`mulai ODM ${p.name} pid ${info.pid}${optimal ? ' (optimalkan kamera)' : fresh ? ' (ulang dari awal)' : ''}${align ? ' — penyelarasan saja' : ''}`);
  if (o.optimal && !optimal) log(`${p.name}: penyelarasan lama tidak bisa dipakai lagi → diproses dari awal`);
  ensurePoll();
  return refresh(p);
}

// penyelarasan yang ada masih bisa dipakai untuk "Optimalkan": daftar foto & ketelitian sama, fitur + pasangan foto + posisi kamera lengkap
async function canOptimize(p, job) {
  if (!job.runs.length || job.ranPhotos !== activeSig(job) || (job.ranFeature && job.ranFeature !== OC.procOf(job.opts).feature)) return false;
  for (const d of ['opensfm', 'opensfm-lama']) {
    let n = 0; for (const f of ['features', 'matches', 'tracks.csv', 'reports/features.json', 'reports/matches.json']) if (await exists(path.join(p.dir, d, ...f.split('/')))) n++;
    if (n === 5 && (await exists(path.join(p.dir, d, 'reconstruction.topocentric.json')) || await exists(path.join(p.dir, d, 'reconstruction.json')))) return true;
  }
  return false;
}

async function cancelJob(id) {
  const p = projects.find(x => x.id === id); if (!p) throw new Error('Proyek tidak ditemukan');
  const r = R(id);
  if (r.prep && r.prep.active) { r.prep.cancel = true; return { ok: true }; }
  const info = UC.readJson(jobPath(p, OC.JOB_FILES.pid));
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.cancel), { at: new Date().toISOString() });
  if (info && pidAlive(info.pid) && (r.verified !== false)) {
    if (IS_WIN) await new Promise((res) => execFile('taskkill', ['/PID', String(info.pid), '/T', '/F'], { windowsHide: true }, () => res()));
    else { try { process.kill(-info.pid, 'SIGTERM'); } catch { } setTimeout(() => { try { process.kill(-info.pid, 'SIGKILL'); } catch { } }, 3000).unref?.(); }
  }
  log(`hentikan ODM ${p.name}`);
  return refresh(p);
}

async function removeProject(id, deleteFiles) {
  const p = projects.find(x => x.id === id); if (!p) return { ok: true };
  const r = rt.get(id);
  if (r && (r.last === 'berjalan' || (r.prep && r.prep.active))) throw new Error('Hentikan pengolahan proyek ini terlebih dahulu');
  cropGuard(id);
  projects = projects.filter(x => x.id !== id); saveProjects(); rt.delete(id);
  if (deleteFiles) {
    // hanya folder proyek buatan MineGeo (berisi minegeo-job/job.json dengan id ini)
    const j = UC.readJson(jobPath(p, OC.JOB_FILES.job));
    if (j && j.id === id) await fsp.rm(p.dir, { recursive: true, force: true });
  }
  log(`hapus proyek ${p.name}${deleteFiles ? ' + berkas' : ''}`);
  push();
  return { ok: true };
}

async function addExisting(dir) {
  const j = UC.readJson(path.join(dir, JOBDIR, OC.JOB_FILES.job));
  if (!j || !j.id) throw new Error('Folder ini bukan proyek Pengolah Foto Udara MineGeo (minegeo-job/job.json tidak ada)');
  if (projects.some(p => p.id === j.id)) throw new Error('Proyek sudah ada di daftar');
  // folder proyek dipindah / diganti nama: lokasi di argumen ODM & berkas GCP ikut lokasi sekarang (bukan lokasi lama)
  const moved = j.dir && path.resolve(j.dir) !== path.resolve(dir);
  j.dir = dir; j.root = path.dirname(dir);
  if (moved && isCloud(j)) j.name = path.basename(dir);
  else if (moved) {
    j.name = path.basename(dir);
    if (OC.safeName(j.name) !== j.name) throw new Error(tx(`Nama folder "${j.name}" tidak bisa dipakai ODM — ganti menjadi "${OC.safeName(j.name)}" lalu tambahkan lagi`, `ODM cannot use the folder name "${j.name}" — rename it to "${OC.safeName(j.name)}" and add it again`));
    const inDir = async (n) => { const f = path.join(dir, n); return (await exists(f)) ? f : null; };
    j.gcp = j.gcp ? await inDir('gcp_list.txt') : null;
    j.args = OC.buildArgs({ ...(j.opts || {}), name: j.name, projectRoot: j.root, gcpPath: j.gcp, geoPath: await inDir('geo.txt'), forceGps: !!(j.ref && j.ref.forceGps) });
  }
  UC.writeJsonAtomic(path.join(dir, JOBDIR, OC.JOB_FILES.job), j);
  projects.unshift({ id: j.id, name: j.name, root: j.root, dir, created: j.created }); saveProjects();
  push(); return { ok: true, id: j.id };
}

// baca status job dari berkas + ekor log (bertahap) → ringkasan untuk jendela foto
// berurutan per proyek: dua pembacaan bersamaan (poll + panggilan IPC) dulu memajukan r.off dua kali
// → baris log terlewat (mis. "Running odm_report stage") → status macet di Gagal
function tailLog(p, r) {
  const run = (r.tailQ || Promise.resolve()).then(() => tailLogNow(p, r));
  r.tailQ = run.catch(() => {});
  return run;
}
async function tailLogNow(p, r) {
  const f = jobPath(p, OC.JOB_FILES.log);
  const st = await exists(f); if (!st) return;
  if (st.size < r.off) { r.parser = OC.createLogParser(); r.off = 0; }
  if (st.size === r.off) return;
  const fh = await fsp.open(f, 'r');
  try {
    while (r.off < st.size) {
      const n = Math.min(4 << 20, st.size - r.off), b = Buffer.alloc(n);
      const { bytesRead } = await fh.read(b, 0, n, r.off); if (!bytesRead) break;
      r.parser.push(b.subarray(0, bytesRead).toString('utf8')); r.off += bytesRead;
    }
  } finally { await fh.close(); }
}
async function refresh(p) {
  const r = R(p.id);
  const job = await readJob(p);
  if (!job) { r.last = 'hilang'; return { id: p.id, name: p.name, dir: p.dir, status: 'hilang', statusLabel: 'Folder proyek tidak ditemukan' }; }
  if (isCloud(job)) return refreshCloud(p, r, job);
  const exitT = await readText(jobPath(p, OC.JOB_FILES.exit));
  const cancelled = !!(await exists(jobPath(p, OC.JOB_FILES.cancel)));
  const info = UC.readJson(jobPath(p, OC.JOB_FILES.pid));
  let alive = false;
  if (info && exitT === null) {
    if (r.verified === null || r.verifiedPid !== info.pid) { r.verified = await verifyPid(info); r.verifiedPid = info.pid; }
    alive = r.verified && pidAlive(info.pid);
  }
  await tailLog(p, r);
  const code = exitT === null ? null : OC.parseExitCode(exitT);
  const late = code !== null && code !== 0 && OC.lateStageFailure(r.parser.raw);
  let status = OC.resolveStatus({ exitCode: code, late, cancelled, pid: info, alive, preparing: !!(r.prep && r.prep.active) });
  if (status === 'siap' && !job.prepared) status = 'belumsiap';
  const prog = r.parser.state({ skip: OC.stagePlan(job.opts).off });
  // RAM & thread yang sedang dipakai (ditulis penjalan tiap ± 2 dtk)
  const ram = status === 'berjalan' ? UC.readJson(jobPath(p, 'ram.json')) : null;
  if (late) { prog.pct = 100; prog.finished = true; }
  const prev = r.last; r.last = status;
  const outputs = (status === 'selesai' || status === 'gagal' || status === 'dibatalkan' || status === 'terputus') ? await listOutputs(p) : [];
  if (prev === 'berjalan' && (status === 'selesai' || status === 'gagal') && !r.notified) { r.notified = true; notifyDone(p, status); }
  if (status === 'selesai') autoPost(p, job);
  const lastRun = job.runs[job.runs.length - 1], alignOnly = status === 'selesai' && !!job.alignOnly;
  return {
    id: p.id, name: p.name, dir: p.dir, root: p.root, created: p.created, status, alignOnly, canOpt: status !== 'berjalan' && !(r.prep && r.prep.active) && await canOptimize(p, job), statusLabel: alignOnly ? 'Penyelarasan selesai' : OC.STATUS_LABEL[status] || (status === 'belumsiap' ? 'Persiapan foto belum selesai' : status),
    photos: job.photos.length - (job.off || []).length, photosAll: job.photos.length, dirty: !!job.dirty, bytes: job.bytes, opts: job.opts, gcp: !!job.gcp, prep: r.prep ? { done: r.prep.done, total: r.prep.total, error: r.prep.error, active: r.prep.active, linked: r.prep.linked } : null,
    startError: r.startError || '', pid: info && info.pid, startedAt: lastRun && lastRun.start, runs: job.runs.length,
    ref: job.ref || null, post: postRun.get(p.id) || (job.post ? { state: 'selesai', ...job.post } : null), pcRun: pcRun.get(p.id) || null, pc: job.pc || null, cropRun: cropRun.get(p.id) || null, outHeight: outputs.height || '',
    ram: ram && ram.total ? { total: ram.total, avail: ram.avail, threads: ram.threads } : null, removed: (job.removed || []).length,
    progress: prog, warn: late ? OC.LATE_FAIL_NOTE : '', hints: status === 'gagal' || status === 'terputus' ? OC.diagnose(r.parser.raw.tail) : [], tail: r.parser.raw.tail.slice(-80), outputs
  };
}
async function listOutputs(p) {
  const out = [];
  // hasil langkah MineGeo (proyeksi ulang / koreksi tinggi) didahulukan; hasil asli ODM tetap tercantum
  const info = UC.readJson(path.join(p.dir, POST_DIR, 'info.json'));
  const post = info && info.ok ? info : null;
  const conv = new Set();
  if (post) for (const it of post.items || []) {
    const st = await exists(it.dst); if (!st) continue;
    const o = OC.OUTPUTS.find(x => x.kind === it.kind); if (!o) continue;
    conv.add(it.kind);
    out.push({ ...o, size: st.size, mtime: st.mtimeMs, path: it.dst, crsName: post.crs ? post.crs.name : '', height: post.height || '', converted: true });
  }
  for (const o of OC.OUTPUTS) {
    const st = await exists(path.join(p.dir, ...o.rel.split('/'))); if (!st) continue;
    out.push({ ...o, kind: conv.has(o.kind) ? o.kind + '-odm' : o.kind, size: st.size, mtime: st.mtimeMs, path: path.join(p.dir, ...o.rel.split('/')), original: conv.has(o.kind) });
  }
  // versi potong: berkas tambahan di samping versi utuh (kind + '-potong', asli ODM: kind + '-potong-odm')
  const cut = await cutInfo(p);
  if (cut) {
    const cp = UC.readJson(path.join(p.dir, CUT_DIR, 'crs', 'info.json'));
    for (const o of OC.OUTPUTS) {
      const it = cut.items[o.kind]; if (!it || it.stale) continue;
      const pi = post && cp && cp.ok && cp.cutAt === cut.at ? (cp.items || []).find(x => x.kind === o.kind) : null, st = pi && await exists(pi.dst);
      if (st) out.push({ ...o, kind: o.kind + '-potong', base: o.kind, cut: true, size: st.size, path: pi.dst, crsName: cp.crs ? cp.crs.name : '', height: cp.height || '', converted: true, area: it.area, n: it.n });
      out.push({ ...o, kind: o.kind + (st ? '-potong-odm' : '-potong'), base: o.kind, cut: true, size: it.size, path: it.path, original: !!st, area: it.area, n: it.n });
    }
    const ix = (x) => OC.OUTPUTS.findIndex(o => o.rel === x.rel) * 4 + (x.cut ? 2 : 0) + (x.original ? 1 : 0);
    out.sort((a, b) => ix(a) - ix(b));
  }
  const coords = await readText(path.join(p.dir, 'odm_georeferencing', 'coords.txt'));
  if (coords) { const c = OC.parseSrsHeader(coords.split(/\r?\n/)[0]); if (c) out.crs = c; }
  if (post && post.crs && conv.size) {
    const u = /^EPSG:(\d+)$/.exec(post.crs.code || ''), z = u ? OC.utmFromEpsg(+u[1]) : null;
    out.crsOdm = out.crs;
    out.crs = { text: post.crs.name, epsg: u ? +u[1] : null, zone: z ? z.zone : null, south: z ? z.south : null };
  }
  if (post) out.height = post.height || '';
  return out;
}
let lastList = [];
async function list() {
  const out = [];
  for (const p of projects) { try { out.push(await refresh(p)); } catch (e) { out.push({ id: p.id, name: p.name, dir: p.dir, status: 'galat', statusLabel: errMsg(e) }); } }
  lastList = out.map(x => ({ ...x, crs: x.outputs && x.outputs.crs }));
  return lastList;
}
function notifyDone(p, status) {
  const ok = status === 'selesai';
  const msg = ok ? tx(`Pengolahan foto udara "${p.name}" selesai`, `Aerial photo processing "${p.name}" finished`) : tx(`Pengolahan foto udara "${p.name}" gagal — lihat jendela Pengolah Foto Udara`, `Aerial photo processing "${p.name}" failed — see the Aerial Photo Processor window`);
  log(msg);
  try { if (Notification.isSupported()) new Notification({ title: 'MineGeo — ODM', body: msg }).show(); } catch { }
  const w = getMain(); if (w && !w.isDestroyed()) { try { w.webContents.send('pg:notice', { kind: ok ? 'ok' : 'error', text: msg, id: p.id }); } catch { } }
}

// ======================================================================
// Ruang kerja proyek (tampilan bergaya Metashape): foto + EXIF, hasil antara ODM, GCP di foto, foto aktif/nonaktif
// ======================================================================
const WS_FILE = 'workspace.json', OFF_DIR = 'images-nonaktif';
const proj = (id) => { const p = projects.find(x => x.id === id); if (!p) throw new Error('Proyek tidak ditemukan'); return p; };
const busyNow = (id) => { const r = rt.get(id); return !!(r && (r.last === 'berjalan' || (r.prep && r.prep.active))); };
// berkas hasil antara (dipantau jendela foto selama ODM berjalan): ada / ukuran / waktu ubah
// ODM 3.x: setelah tahap opensfm, reconstruction.json dipindah ke sistem UTM − offset (coords.txt baris 2) dan versi ENU
// (terhadap reference_lla.json) disimpan sebagai reconstruction.topocentric.json; awan titik rapat ikut sistem UTM − offset.
const ART = { recon: 'opensfm/reconstruction.json', topo: 'opensfm/reconstruction.topocentric.json', ref: 'opensfm/reference_lla.json', dense: 'odm_filterpoints/point_cloud.ply', ortho: 'odm_orthophoto/odm_orthophoto.tif', dsm: 'odm_dem/dsm.tif', dtm: 'odm_dem/dtm.tif', laz: 'odm_georeferencing/odm_georeferenced_model.laz', report: 'odm_report/report.pdf', coords: 'odm_georeferencing/coords.txt' };
async function artifacts(p) {
  const out = {};
  const job = await readJob(p);
  // raster yang SEDANG ditulis ODM belum utuh (dan di Windows berkas yang dibuka bisa menghalangi penggantiannya) → belum ditawarkan
  const r = rt.get(p.id), stg = r && r.last === 'berjalan' ? r.parser.state().stage : '', making = { odm_orthophoto: ['ortho'], odm_dem: ['dsm', 'dtm'] }[stg] || [];
  await cropMigrate(p, job);
  for (const [k, rel] of Object.entries(ART)) { if (making.includes(k)) continue; const f = path.join(p.dir, ...rel.split('/')); const st = await exists(f); if (st) out[k] = { path: f, size: st.size, mtime: st.mtimeMs }; }
  // foto yang fiturnya sudah diekstrak / sudah dicocokkan (tahap OpenSfM berjalan) — nama berkas = nama foto + akhiran
  const names = async (d, re) => { try { return (await fsp.readdir(path.join(p.dir, 'opensfm', d))).map(n => n.replace(re, '')).filter(Boolean); } catch { return []; } };
  out.features = await names('features', /\.features\.npz$|\.npz$/);
  out.matches = await names('matches', /_matches\.pkl\.gz$|\.pkl\.gz$/);
  if (out.coords) {
    const l = ((await readText(out.coords.path)) || '').split(/\r?\n/);
    out.crs = OC.parseSrsHeader(l[0]);
    const o = (l[1] || '').trim().split(/\s+/).map(Number);
    if (o.length >= 2 && o.slice(0, 2).every(isFinite)) out.offset = [o[0], o[1]];
  }
  // titik tampilan dari LAZ (kelas, objek, intensitas) — bila cocok dengan awan titik sekarang dipakai menggantikan PLY ODM
  const v = await pcValidView(p, job);
  if (v) { const st = await exists(jobPath(p, PC_VIEW)); if (st) out.dense = { path: jobPath(p, PC_VIEW), size: st.size, mtime: st.mtimeMs, bin: v, anal: v.anal ? job.pc.anal : null }; }
  if (isCloud(job)) out.cloud = { origin: job.cloud.origin, crs: job.cloud.crs };
  // versi potong (berkas terpisah) — hanya yang dibuat dari hasil ODM sekarang
  else {
    const c = await cutInfo(p);
    if (c) {
      for (const [k, it] of Object.entries(c.items)) if (!it.stale) out['cut_' + k] = { path: it.path, size: it.size, mtime: it.mtime };
      const live = Object.fromEntries(Object.entries(c.items).filter(([, it]) => !it.stale).map(([k, it]) => [k, { w: it.w, h: it.h, area: it.area, n: it.n, total: it.total }]));
      out.crop = { sig: c.sig, at: c.at, shapes: c.shapes, items: live, stale: Object.keys(c.items).filter(k => c.items[k].stale) };
    }
  }
  return out;
}
async function wsRead(p, job) {
  let ws = UC.readJson(jobPath(p, WS_FILE)) || {};
  if (!ws.meta) ws.meta = {};
  if (!ws.gcp) {
    ws.gcp = { crs: '', points: [], marks: {} };
    // proyek lama / dibuat dengan berkas gcp_list.txt → titik & penanda diambil dari berkas itu
    const t = job.gcp ? await readText(job.gcp) : null;
    if (t) { try { ws.gcp = OC.gcpFromList(OC.parseGcp(t)); } catch { } }
  }
  return ws;
}
async function wsGet(id) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const off = new Set(job.off || []);
  const photos = [];
  for (const n of job.photos) {
    const on = !off.has(n);
    let f = path.join(p.dir, on ? 'images' : OFF_DIR, n);
    if (!(await exists(f))) f = srcOf(job, n);   // belum disiapkan → baca dari folder sumber
    photos.push({ name: n, path: f, on });
  }
  return { id, name: p.name, dir: p.dir, photos, ws: await wsRead(p, job), files: await artifacts(p), dirty: !!job.dirty, runs: job.runs.length, opts: job.opts, removed: (job.removed || []).map(x => x.name) };
}
// simpan bagian ruang kerja: meta (EXIF + kualitas, cache), gcp (titik + penanda), ref (pengaturan referensi)
// → gcp_list.txt / geo.txt + argumen ODM
async function wsSave(id, patch = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const ws = await wsRead(p, job);
  if (patch.meta) Object.assign(ws.meta, patch.meta);
  if (patch.view) ws.view = patch.view;
  if (patch.gcp) ws.gcp = { crs: String(patch.gcp.crs || ''), points: Array.isArray(patch.gcp.points) ? patch.gcp.points : [], marks: patch.gcp.marks || {} };
  if (patch.ref) ws.ref = CR.normRef(patch.ref);
  // suntingan awan titik yang belum / sudah diterapkan (operasi hapus / potong; disimpan agar tidak hilang saat jendela ditutup)
  if (patch.pcEdit) ws.pcEdit = { ops: (Array.isArray(patch.pcEdit.ops) ? patch.pcEdit.ops : []).map(OC.pcOpClean).filter(OC.pcOpOk) };
  if (patch.crop) ws.crop = { shapes: OC.cropList(patch.crop.shapes), off: (Array.isArray(patch.crop.off) ? patch.crop.off : []).filter(k => OC.CROP_KINDS.includes(k)) };
  let changed = false, res = null;
  if (patch.gcp || patch.ref) {
    const a = await applyReference(p, job, ws);
    changed = a.changed; res = a.res;
    UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
  }
  UC.writeJsonAtomic(jobPath(p, WS_FILE), ws);
  if (changed) push();
  return { ok: true, gcpChanged: changed, dirty: !!job.dirty, warn: res ? res.warn : [] };
}

// ======================================================================
// Sistem koordinat & tinggi (gaya Reference Settings Metashape) — lihat crs.js / geoid.js
// ======================================================================
const GEO_DIR = path.join(HOME, 'geoid'), GEO_INDEX = path.join(GEO_DIR, 'index.json');
const geoCache = new Map(), geoInfo = new Map();
const geoIndex = () => { const l = UC.readJson(GEO_INDEX); return Array.isArray(l) ? l : []; };
function geoFile(id) {
  const b = GE.BUILTIN.find(x => x.id === id); if (b) return path.join(__dirname, 'geoid', b.file);
  const u = geoIndex().find(x => x.id === id); if (u) return path.join(GEO_DIR, u.file);
  return null;
}
async function geoidLoad(id) {
  if (!id || id === 'none') return null;
  if (geoCache.has(id)) return geoCache.get(id);
  const f = geoFile(id); if (!f) throw new Error('Model geoid tidak ditemukan di pustaka: ' + id);
  let b = await fsp.readFile(f);
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const g = GE.readGrid(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), path.basename(f));
  if (geoCache.size > 4) geoCache.delete(geoCache.keys().next().value);
  geoCache.set(id, g);
  return g;
}
async function geoidList() {
  const out = [];
  for (const b of GE.BUILTIN) {
    if (!geoInfo.has(b.id)) { try { geoInfo.set(b.id, GE.info(await geoidLoad(b.id))); } catch (e) { geoInfo.set(b.id, { error: errMsg(e) }); } }
    out.push({ id: b.id, name: b.name, note: b.note, builtin: true, info: geoInfo.get(b.id) });
  }
  for (const u of geoIndex()) out.push({ ...u, builtin: false });
  return out;
}
async function geoidStore(g, srcName) {
  await fsp.mkdir(GEO_DIR, { recursive: true });
  const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const file = id + '.mgeoid.gz';
  await fsp.writeFile(path.join(GEO_DIR, file), zlib.gzipSync(Buffer.from(GE.toMgeoid(g)), { level: 6 }));
  const info = GE.info(g);
  const item = { id, name: g.name || srcName, file, src: srcName, format: g.format, info, added: new Date().toISOString() };
  const l = geoIndex(); l.push(item); UC.writeJsonAtomic(GEO_INDEX, l);
  geoCache.set(id, g);
  log(`geoid ditambahkan: ${item.name} (${g.format}, ${g.rows}×${g.cols}) dari ${srcName}`);
  return item;
}
// impor berkas geoid (format apa pun yang dikenal geoid.js; GeoTIFF dibaca di jendela foto lalu dikirim lewat pg:geoid-add-grid)
async function geoidImport(file) {
  const st = await exists(file); if (!st) throw new Error('Berkas tidak ada');
  if (st.size > 600e6) throw new Error('Berkas geoid terlalu besar (> 600 MB)');
  let b = await fsp.readFile(file);
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  try { return { ok: true, item: await geoidStore(GE.readGrid(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), file), path.basename(file)) }; }
  catch (e) { if (e.code === 'GEOTIFF') return { ok: false, geotiff: true, path: file }; throw e; }
}
async function geoidAddGrid(o) {
  const g = GE.fromArray({ ...o, values: o.values instanceof Float32Array || o.values instanceof Float64Array ? o.values : Float32Array.from(o.values || []) });
  if (o.name) g.name = String(o.name);
  return { ok: true, item: await geoidStore(g, String(o.src || o.name || 'geotiff')) };
}
async function geoidRemove(id) {
  const l = geoIndex(), u = l.find(x => x.id === id); if (!u) return { ok: false };
  await fsp.unlink(path.join(GEO_DIR, u.file)).catch(() => { });
  UC.writeJsonAtomic(GEO_INDEX, l.filter(x => x.id !== id)); geoCache.delete(id);
  return { ok: true };
}
async function geoidSample(id, pts) {
  const g = await geoidLoad(id);
  return (pts || []).map(([la, lo]) => { const v = g ? GE.undulation(g, la, lo) : NaN; return isFinite(v) ? v : null; });
}

// posisi & ketelitian RTK yang tercatat di foto (dibaca sekali per foto; simpanan sementara di memori)
const rtkCache = new Map();
async function photoGeos(p, job) {
  const off = new Set(job.off || []), names = job.photos.filter(n => !off.has(n) && /\.jpe?g$/i.test(n)), out = new Map();
  let k = 0;
  const work = async () => {
    while (k < names.length) {
      const n = names[k++], key = p.dir + '|' + n;
      if (!rtkCache.has(key)) {
        let g = null;
        for (const f of [path.join(p.dir, 'images', n), srcOf(job, n)]) { try { g = OC.photoGeo(await readHead(f, 196608)); break; } catch { } }
        if (!g) continue;                                          // foto tidak terbaca sekarang → dicoba lagi nanti
        rtkCache.set(key, g);
      }
      out.set(n, { name: n, ...rtkCache.get(key) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return out;
}

// koordinat & tinggi foto / GCP untuk proyek (tabel Referensi, geo.txt, gcp_list.txt)
async function refCompute(p, job, ws, refIn) {
  const ref = CR.normRef(refIn || ws.ref);
  const warn = [];
  const geos = await photoGeos(p, job);
  const photos = job.photos.map(n => {
    const e = ((ws.meta || {})[n] || {}).exif || {};
    // ODM memakai AbsoluteAltitude (XMP DJI) bila ada, selain itu GPSAltitude EXIF
    return { name: n, lat: e.lat, lon: e.lon, alt: isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt, relAlt: e.RelativeAltitude, hacc: (geos.get(n) || {}).hacc, vacc: (geos.get(n) || {}).vacc, noMeta: !((ws.meta || {})[n] || {}).exif };
  });
  let grid = null;
  if (ref.geoid.id !== 'none') { try { grid = await geoidLoad(ref.geoid.id); } catch (e) { warn.push(errMsg(e)); } }
  const e96 = await geoidLoad('egm96');
  const res = CR.buildReference({ ref, photos, gcp: ws.gcp, Ngrid: grid ? (la, lo) => GE.undulation(grid, la, lo) : null, N96: (la, lo) => GE.undulation(e96, la, lo) });
  res.warn = [...warn, ...res.warn];
  const noMeta = photos.filter(x => x.noMeta).length;
  if (noMeta) res.warn.push(`${noMeta} foto belum terbaca posisi GPS-nya — buka tab Foto sampai semua terbaca`);
  res.noMeta = noMeta;
  const acc = photos.filter(x => x.hacc > 0), med = (k) => { const v = acc.map(x => x[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  res.rtk = ref.cam.src === 'exif' && acc.length ? { n: acc.length, h: med('hacc'), v: med('vacc') } : null;
  if (grid) {
    const out = res.photos.filter(x => x.ok && !isFinite(GE.undulation(grid, x.lat, x.lon))).length + res.gcps.filter(x => isFinite(x.lat) && !isFinite(GE.undulation(grid, x.lat, x.lon))).length;
    if (out) res.warn.push(`${out} foto / GCP di luar cakupan geoid ${grid.name}`);
  }
  // petunjuk jenis tinggi EXIF (RelativeAltitude DJI vs tinggi tanah dari GCP)
  const gH = res.gcps.map(q => q.H).filter(isFinite).sort((a, b) => a - b);
  const Ns = res.photos.map(x => x.N).filter(isFinite).sort((a, b) => a - b);
  const N96s = res.photos.map(x => x.N96).filter(isFinite).sort((a, b) => a - b);
  const Nm = Ns.length ? Ns[Ns.length >> 1] : N96s[N96s.length >> 1];
  res.hint = ref.cam.src === 'exif' ? CR.detectCamHeight({ photos, groundH: gH.length ? gH[gH.length >> 1] : NaN, N: Nm }) : null;
  res.geoidName = grid ? grid.name : '';
  return res;
}
// tulis gcp_list.txt & geo.txt dan argumen ODM. ref.on = false → perilaku lama (GCP apa adanya, tanpa geo.txt).
async function applyReference(p, job, ws, o = {}) {
  const fG = path.join(p.dir, 'gcp_list.txt'), fGoff = path.join(p.dir, 'gcp_list.nonaktif.txt');
  const fP = path.join(p.dir, 'geo.txt'), fPoff = path.join(p.dir, 'geo.nonaktif.txt');
  const ref = CR.normRef(ws.ref);
  let gcpTxt, geoTxt = null, res = null;
  if (ref.on) {
    res = await refCompute(p, job, ws, ref);
    gcpTxt = res.gcpTxt || '';
    geoTxt = res.geoTxt;
  } else gcpTxt = OC.writeGcp(ws.gcp || {});
  // referensi mati: foto drone RTK selain DJI dibantu geo.txt berisi posisi apa adanya + ketelitiannya. Proyek yang sudah pernah
  // diproses tanpa itu tidak diubah diam-diam (baru dipakai bila memang diproses ulang dari awal).
  if (!ref.on && (job.rtkGeo || !job.runs.length || job.dirty || o.fresh)) geoTxt = OC.rtkGeoTxt([...(await photoGeos(p, job)).values()]);
  if (o.geoOnly && !geoTxt && !job.rtkGeo) return { changed: false, res };     // tidak ada yang dibantu: berkas pengguna dibiarkan
  job.rtkGeo = !ref.on && !!geoTxt;
  // referensi aktif & hasil sudah ada: ketelitian RTK dari foto baru ditambahkan saat diproses ulang (melanjutkan / membangun ulang DSM
  // dari awan titik yang sudah disunting tidak boleh berubah menjadi pengolahan ulang dari awal)
  if (ref.on && geoTxt && job.runs.length && !job.dirty && !o.fresh && !ref.cam.hacc && !ref.cam.vacc) {
    const prev = await readText(fP);
    if (prev !== null && prev === geoTxt.replace(/ nan nan nan \S+ \S+$/gm, '')) geoTxt = prev;
  }
  let changed = false;
  // ODM memakai gcp_list.txt / geo.txt di folder proyek walau tanpa --gcp / --geo → disingkirkan bila tidak dipakai
  const put = async (f, fOff, txt) => {
    const prev = await readText(f);
    if (txt && txt.trim().split('\n').length > 1) { if (prev !== txt) { await fsp.writeFile(f, txt, 'utf8'); changed = true; } return f; }
    if (prev !== null) { await fsp.rm(fOff, { force: true }).catch(() => { }); await fsp.rename(f, fOff).catch(() => { }); changed = true; }
    return null;
  };
  if (!o.geoOnly) job.gcp = await put(fG, fGoff, gcpTxt);
  const geo = await put(fP, fPoff, geoTxt);
  const prevRef = JSON.stringify(job.ref || null);
  job.ref = ref.on && res ? {
    on: true, header: res.header, outHeight: res.outHeight, camHeight: ref.cam.height, gcpHeight: ref.gcp.height, geoid: ref.geoid.id, geoidName: res.geoidName,
    bm: res.fit ? { mode: res.fit.mode, n: res.fit.n, a: res.fit.a, rms: res.fit.rms } : null, forceGps: ref.cam.forceGps,
    outCrs: res.outCrs ? { code: res.outCrs.code, name: res.outCrs.name, def: res.outCrs.def } : null, reproject: !!res.reproject
  } : null;
  if (JSON.stringify(job.ref) !== prevRef) changed = true;
  const prevArgs = JSON.stringify(job.args);
  job.args = OC.buildArgs({ ...job.opts, name: job.name, projectRoot: job.root, gcpPath: job.gcp, geoPath: geo, forceGps: !!(job.ref && job.ref.forceGps) });
  if (JSON.stringify(job.args) !== prevArgs) changed = true;
  if (changed && job.runs.length) job.dirty = job.dirtyRef = true;
  if (changed) log(`referensi ${p.name}: ${job.ref ? `${job.ref.header}, tinggi ${job.ref.outHeight}${job.ref.geoidName ? ' (' + job.ref.geoidName + ')' : ''}${job.ref.outCrs ? ', keluaran ' + job.ref.outCrs.name : ''}` : 'bawaan'}; GCP ${job.gcp ? 'ya' : 'tidak'}, geo.txt ${geo ? 'ya' : 'tidak'}`);
  return { changed, res };
}
// tabel Referensi (h / N / H) untuk pengaturan yang sedang diedit (belum disimpan)
async function refPreview(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const ws = await wsRead(p, job);
  const res = await refCompute(p, job, { ...ws, gcp: o.gcp || ws.gcp }, o.ref ? { ...o.ref, on: true } : ws.ref);
  const strip = (x) => { const r = {}; for (const [k, v] of Object.entries(x)) if (typeof v !== 'function') r[k] = typeof v === 'number' && !isFinite(v) ? null : v; return r; };
  return {
    ok: true, header: res.header, photos: res.photos.map(strip), gcps: res.gcps.map(strip), warn: res.warn, hint: res.hint, geoidName: res.geoidName, rtk: res.rtk,
    fit: res.fit ? { mode: res.fit.mode, n: res.fit.n, a: res.fit.a, b: res.fit.b, c: res.fit.c, rms: res.fit.rms, tilt: res.fit.tilt, resid: res.fit.resid } : null,
    outCrs: res.outCrs ? { code: res.outCrs.code, name: res.outCrs.name } : null, reproject: !!res.reproject, geoTxt: (res.geoTxt || '').split('\n').slice(0, 6).join('\n'), gcpTxt: (res.gcpTxt || '').split('\n').slice(0, 6).join('\n')
  };
}

// ---------- langkah sesudah ODM: proyeksi ulang ke CRS keluaran / koreksi tinggi DEM (Python ODM: GDAL + PDAL) ----------
const POST_DIR = 'minegeo-crs';
const POST_ITEMS = [['ortho', 'odm_orthophoto/odm_orthophoto.tif', 'odm_orthophoto.tif'], ['dsm', 'odm_dem/dsm.tif', 'dsm.tif'], ['dtm', 'odm_dem/dtm.tif', 'dtm.tif'], ['laz', 'odm_georeferencing/odm_georeferenced_model.laz', 'odm_georeferenced_model.laz']];
async function postConfig(p, job, o = {}) {
  const out = path.join(p.dir, POST_DIR);
  const r = job.ref || {};
  const tgt = o.crs ? CR.resolve(o.crs) : r.reproject && r.outCrs ? CR.resolve(r.outCrs.code) : null;
  let vshift = null;
  if (o.vshift) {
    // koreksi tinggi DEM: geoid dipotong ke area proyek → GTX kecil untuk skrip Python
    const g = await geoidLoad(o.vshift.geoid); if (!g) throw new Error('Pilih model geoid untuk koreksi tinggi');
    const ws = await wsRead(p, job);
    const ll = job.photos.map(n => ((ws.meta || {})[n] || {}).exif || {}).filter(e => isFinite(e.lat) && isFinite(e.lon) && !(e.lat === 0 && e.lon === 0));
    if (!ll.length) throw new Error('Posisi foto belum terbaca — buka tab Foto dulu');
    const la = ll.map(e => e.lat), lo = ll.map(e => e.lon);
    const s0 = Math.min(...la) - 0.05, n0 = Math.max(...la) + 0.05, w0 = Math.min(...lo) - 0.05, e0 = Math.max(...lo) + 0.05;
    const c = GE.crop(g, s0, w0, n0, e0, 3);
    await fsp.mkdir(out, { recursive: true });
    const gtx = path.join(out, 'geoid-area.gtx');
    await fsp.writeFile(gtx, Buffer.from(GE.toGtx(c)));
    const Ns = []; for (const e of ll) { const v = GE.undulation(g, e.lat, e.lon); if (isFinite(v)) Ns.push(v); }
    if (!Ns.length) throw new Error('Area proyek di luar cakupan geoid ' + g.name);
    const mean = Ns.reduce((a, b) => a + b, 0) / Ns.length, span = Math.max(...Ns) - Math.min(...Ns);
    // awan titik: koreksi konstan hanya bila N hampir rata di area (< 5 cm)
    vshift = { gtx, sign: o.vshift.dir === 'H2h' ? 1 : -1, lazConst: span < 0.05 ? mean : null, geoid: g.name, dir: o.vshift.dir === 'H2h' ? 'H2h' : 'h2H', nSpan: span };
  }
  const items = POST_ITEMS.map(([kind, rel, name]) => ({ kind, src: path.join(p.dir, ...rel.split('/')), dst: path.join(out, name) }));
  const heightOut = vshift ? (vshift.dir === 'h2H' ? 'ortho' : 'ellipsoid') : (r.outHeight || null);
  return {
    outDir: out, target: tgt ? { def: tgt.def, label: /^EPSG:\d+$/.test(tgt.code) ? tgt.code : tgt.def, name: tgt.name } : null, vshift, items,
    info: { crs: tgt ? { code: tgt.code, name: tgt.name } : (job.ref ? { code: CR.utmInfo(+(/(\d+)/.exec(job.ref.header) || [])[1], /S$/.test(job.ref.header)).code, name: job.ref.header } : null), height: heightOut, geoid: vshift ? vshift.geoid : (r.geoidName || ''), vshift: vshift ? { dir: vshift.dir, lazConst: vshift.lazConst, nSpan: vshift.nSpan } : null, srcRun: job.runs.length }
  };
}
// jalankan skrip Python MineGeo dengan Python ODM (GDAL / PDAL / numpy). Windows: lewat win32env.bat ODM;
// Linux: MINEGEO_PG_PYTHON atau python3. Keluaran ke odm.log proyek. → kode keluar
async function runOdmPython(jd, py, cfgF, cmdName) {
  const od = S.odm.dir.replace(/[\\/]+$/, '');
  let cmd, args;
  if (IS_WIN) {
    const script = path.join(jd, cmdName);
    await fsp.writeFile(script, ['@echo off', 'setlocal', 'cd /d "%~dp0"', 'set "MPLBACKEND=Agg"', `call ${OC.batArg(od + '\\win32env.bat')}`,
      `start "" /b /wait /belownormal python -X utf8 ${OC.batArg(py)} ${OC.batArg(cfgF)} >>"odm.log" 2>&1`, 'exit /b %ERRORLEVEL%', ''].join('\r\n'), 'utf8');
    cmd = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe'; args = ['/d', '/s', '/c', `"${script}"`];
  } else { cmd = '/bin/sh'; args = ['-c', `cd ${OC.shArg(jd)} && nice -n 10 ${OC.shArg(process.env.MINEGEO_PG_PYTHON || 'python3')} ${OC.shArg(py)} ${OC.shArg(cfgF)} >> odm.log 2>&1`]; }   // Linux: ODM dari sumber (python3 dengan GDAL)
  return new Promise((res) => {
    const ch = spawn(cmd, args, { cwd: jd, windowsHide: true, windowsVerbatimArguments: IS_WIN, stdio: 'ignore' });
    ch.on('error', () => res(-1)); ch.on('exit', (c) => res(c));
  });
}
const postRun = new Map();   // id → { state, msg, at }
async function runPost(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (!S.odm) throw new Error('Komponen ODM belum terpasang');
  if (busyNow(id)) throw new Error('Tunggu pengolahan selesai');
  cropGuard(id);
  const cur = postRun.get(id); if (cur && cur.state === 'berjalan') return cur;
  const cfg = await postConfig(p, job, o);
  if (!cfg.target && !cfg.vshift) throw new Error('Tidak ada yang perlu diproyeksikan ulang');
  return execPost(p, job, cfg);
}
async function postPython(p, cfg, tag) {
  const jd = path.join(p.dir, JOBDIR);
  await fsp.mkdir(cfg.outDir, { recursive: true });
  const cfgF = path.join(jd, `minegeo-crs${tag}.json`), py = path.join(jd, 'minegeo_crs.py');
  await fsp.writeFile(cfgF, JSON.stringify(cfg, null, 1), 'utf8');
  await fsp.writeFile(py, await fsp.readFile(path.join(__dirname, 'minegeo_crs.py')));   // dari app.asar ke folder proyek
  const code = await runOdmPython(jd, py, cfgF, `post-crs${tag}.cmd`), info = UC.readJson(path.join(cfg.outDir, 'info.json'));
  return { ok: code === 0 && !!info && !!info.ok, msg: info && info.errors && info.errors.length ? info.errors.join('; ') : code === 0 ? '' : `kode ${code}` };
}
// versi potong diproses dengan pengaturan CRS / tinggi yang sama → minegeo-potong/crs
async function postCut(p, cfg) {
  const c = await cutInfo(p); if (!c) return { ok: true, msg: '' };
  const out = path.join(p.dir, CUT_DIR, 'crs'), items = cfg.items.filter(i => c.items[i.kind] && !c.items[i.kind].stale).map(i => ({ kind: i.kind, src: c.items[i.kind].path, dst: path.join(out, path.basename(c.items[i.kind].path)) }));
  if (!items.length) return { ok: true, msg: '' };
  items.forEach(i => fileHold(i.dst, false));
  try { return await postPython(p, { ...cfg, outDir: out, items, info: { ...cfg.info, cutAt: c.at } }, '-potong'); } finally { items.forEach(i => fileHold(i.dst, true)); }
}
async function execPost(p, job, cfg) {
  const id = p.id, st = { state: 'berjalan', msg: '', at: new Date().toISOString() }; postRun.set(id, st); push();
  log(`proyeksi ulang ${p.name}: ${cfg.target ? cfg.target.name : '-'}${cfg.vshift ? `, koreksi tinggi ${cfg.vshift.dir} (${cfg.vshift.geoid})` : ''}`);
  const r = await postPython(p, cfg, '');
  const c = r.ok ? await postCut(p, cfg) : { ok: true, msg: '' };
  st.state = r.ok ? 'selesai' : 'gagal'; st.msg = r.ok && !c.ok ? tx('versi potong', 'cropped version') + ': ' + c.msg : r.msg;
  if (r.ok) { const post = { at: new Date().toISOString(), crs: cfg.info.crs, height: cfg.info.height, vshift: cfg.info.vshift, run: job.runs.length }; await patchJob(p, job, j => { j.post = post; }); }
  log(`proyeksi ulang ${p.name}: ${st.state}${st.msg ? ' — ' + st.msg : ''}`);
  push();
  return { ok: st.state === 'selesai', ...st };
}
// otomatis sesudah ODM selesai (juga bila MineGeo ditutup saat ODM berjalan: dikerjakan saat status selesai terbaca)
async function autoPost(p, job) {
  if (!job || !job.ref || !job.ref.reproject || !S.odm) return;
  if (postRun.has(p.id) || (job.post && job.post.run === job.runs.length)) return;
  if (!(await exists(path.join(p.dir, 'odm_orthophoto', 'odm_orthophoto.tif'))) && !(await exists(path.join(p.dir, 'odm_dem', 'dsm.tif')))) return;
  runPost(p.id).catch(e => { postRun.set(p.id, { state: 'gagal', msg: errMsg(e) }); log('proyeksi ulang: ' + errMsg(e)); });
}

// ---------- versi potong hasil ODM (persegi / poligon) dengan GDAL / PDAL ODM: minegeo_potong.py ----------
// Berkas asli ODM tidak pernah diubah. Potongan ortofoto, DSM, DTM & awan titik ditulis ke folder minegeo-potong (kisi & nilai sama),
// jadi versi utuh dan versi potong bisa ditampilkan, dimasukkan ke MineGeo dan diekspor sendiri-sendiri.
const CUT_DIR = 'minegeo-potong';
const CUT_ITEMS = [['ortho', 'odm_orthophoto/odm_orthophoto.tif', 'ortofoto.tif'], ['dsm', 'odm_dem/dsm.tif', 'dsm.tif'], ['dtm', 'odm_dem/dtm.tif', 'dtm.tif'], ['laz', 'odm_georeferencing/odm_georeferenced_model.laz', 'awan-titik.laz']];
let fileHold = () => { };     // (path, boleh ditahan) — main.js: pembacaan sebagian berkas tidak menahan berkas yang akan diganti
const cropRun = new Map();   // id → { state, msg, at, kind, pct, step }
function cropGuard(id) { const c = cropRun.get(id); if (c && c.state === 'berjalan') throw new Error(tx('Tunggu hasil selesai dipotong', 'Wait until the results have been cropped')); }
// → { sig, at, shapes, items: { kind: { path, size, mtime, stale, w, h, area | n, total } } } | null
// stale: hasil ODM sudah dibuat ulang (ukuran / waktu berkas berbeda) sesudah dipotong → potongan perlu diterapkan lagi
async function cutInfo(p) {
  const info = UC.readJson(path.join(p.dir, CUT_DIR, 'info.json')); if (!info || !info.items) return null;
  const items = {};
  for (const [k, rel, name] of CUT_ITEMS) {
    const it = info.items[k]; if (!it) continue;
    const f = path.join(p.dir, CUT_DIR, name), c = await exists(f), a = await exists(path.join(p.dir, ...rel.split('/')));
    if (!c || c.size !== it.size || !a) continue;
    items[k] = { ...it, path: f, mtime: c.mtimeMs, stale: !it.src || a.size !== it.src.size || Math.abs(a.mtimeMs - it.src.mtime) > 2000 };
  }
  return Object.keys(items).length ? { sig: info.sig || '?', at: info.at, shapes: OC.cropList(info.shapes), items } : null;
}
// proyek v6.14: potongan dulu MENGGANTIKAN ortofoto ODM (utuhnya di odm_orthophoto.minegeo-utuh.tif) → dipisah menjadi dua versi
const cropMig = new Map();
function cropMigrate(p, job) {
  if (cropMig.has(p.id)) return cropMig.get(p.id);
  const pr = migrateNow(p, job).catch(e => log(`potongan lama ${p.name}: ${errMsg(e)}`)).finally(() => cropMig.delete(p.id));
  cropMig.set(p.id, pr); return pr;
}
async function migrateNow(p, job) {
  const f = path.join(p.dir, 'odm_orthophoto', 'odm_orthophoto.tif'), bak = path.join(p.dir, 'odm_orthophoto', 'odm_orthophoto.minegeo-utuh.tif'), inf = jobPath(p, 'minegeo-potong-info.json');
  const b = await exists(bak); if (!b || !job || busyNow(p.id)) return;
  const a = await exists(f), old = UC.readJson(inf), i = a && old && Array.isArray(old.sizes) ? old.sizes.indexOf(a.size) : -1;
  if (a && !old) return;
  fileHold(f, false); fileHold(bak, false);
  try {
    if (!a) { await fsp.rename(bak, f); log(`ortofoto ${p.name}: berkas utuh dipulihkan dari cadangan`); }     // terputus di antara dua penggantian nama
    else if (i < 0) await fsp.rm(bak, { force: true });                                                         // ODM sudah membuat ortofoto baru
    else {
      const d = path.join(p.dir, CUT_DIR), c = path.join(d, 'ortofoto.tif');
      await fsp.mkdir(d, { recursive: true });
      if (i === 0 && !(await exists(path.join(d, 'info.json')))) {
        UC.writeJsonAtomic(path.join(d, 'info.json'), { sig: old.sig, at: old.at, shapes: old.shapes, items: { ortho: { src: { size: b.size, mtime: b.mtimeMs }, size: a.size, w: old.w, h: old.h, fullW: old.fullW, fullH: old.fullH, area: old.area } } });
        await fsp.rename(f, c);
      } else await fsp.rm(f, { force: true });
      await fsp.rename(bak, f);
      log(`ortofoto ${p.name}: versi utuh & versi potong dipisah`);
      // hasil di CRS keluaran dibuat dari ortofoto terpotong → dibuat ulang untuk kedua versi
      const pi = UC.readJson(path.join(p.dir, POST_DIR, 'info.json')), cfg = UC.readJson(jobPath(p, 'minegeo-crs.json'));
      if (S.odm && cfg && pi && pi.ok && (pi.items || []).some(x => x.kind === 'ortho')) execPost(p, job, cfg).catch(e => { postRun.set(p.id, { state: 'gagal', msg: errMsg(e) }); });
    }
    await fsp.rm(inf, { force: true });
  } finally { fileHold(f, true); fileHold(bak, true); }
}
// o: { shapes: [{ m, k, r }], kinds: ['ortho', 'dsm', 'dtm', 'laz'] (kosong = semua yang ada), restore: hapus versi potong }
async function cropApply(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (!S.odm && !o.restore) throw new Error('Komponen ODM belum terpasang');
  if (busyNow(id)) throw new Error('Tunggu pengolahan selesai');
  cropGuard(id);
  if (postRun.get(id) && postRun.get(id).state === 'berjalan') throw new Error(tx('Tunggu proyeksi ulang hasil selesai', 'Wait until the results have been reprojected'));
  if (exportBusy.has(id)) throw new Error(tx('Tunggu ekspor hasil selesai', 'Wait until the results have been exported'));
  if (pcRun.get(id) && pcRun.get(id).state === 'berjalan') throw new Error(tx('Tunggu awan titik selesai diproses', 'Wait until the point cloud has been processed'));
  const shapes = o.restore ? [] : OC.cropList(o.shapes), restore = !shapes.length, d = path.join(p.dir, CUT_DIR);
  const st = { state: 'berjalan', msg: '', at: new Date().toISOString(), kind: restore ? 'restore' : 'crop', pct: 0 }; cropRun.set(id, st);
  const lock = CUT_ITEMS.flatMap(x => [path.join(d, x[2]), path.join(d, 'crs', x[2])]);
  try {
    await cropMigrate(p, job);
    push(); lock.forEach(f => fileHold(f, false));
    if (restore) {
      if (!(await cutInfo(p))) throw new Error(tx('Belum ada versi potong', 'There is no cropped version yet'));
      await fsp.rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      st.state = 'selesai'; st.pct = 100; log(`potong hasil ${p.name}: versi potong dihapus`);
      return { ok: true, restore: true };
    }
    const items = [], src = {}; let need = 50e6;
    for (const [k, rel, name] of CUT_ITEMS) {
      if (Array.isArray(o.kinds) && o.kinds.length && !o.kinds.includes(k)) continue;
      const f = path.join(p.dir, ...rel.split('/')), a = await exists(f); if (!a) continue;
      items.push({ kind: k, src: f, dst: path.join(d, name) }); src[k] = { size: a.size, mtime: a.mtimeMs };
      need += k === 'laz' ? (await lasCount(f) || 0) * 80 + a.size : a.size * 1.2;      // awan titik: dua LAS sementara tanpa kompresi
    }
    if (!items.length) throw new Error(tx('Belum ada hasil ODM yang bisa dipotong', 'There are no ODM results to crop yet'));
    const free = diskFree(p.dir);
    if (free !== null && free < need) throw new Error(tx(`Ruang disk tidak cukup (perlu ±${Math.ceil(need / 1e8) / 10} GB)`, `Not enough disk space (about ${Math.ceil(need / 1e8) / 10} GB needed)`));
    log(`potong hasil ${p.name}: ${items.map(i => i.kind).join(', ')} · ${shapes.length} batas`);
    // keterangan lama dihapus dulu: bila terputus di tengah, berkas setengah jadi tidak dianggap versi potong
    for (const f of [path.join(d, 'info.json'), path.join(d, 'crs')]) await fsp.rm(f, { recursive: true, force: true });
    const r = await runPcPython(p, { items, shapes: shapes.map(s => ({ m: s.m, r: s.r })) }, 'potong', st, ['minegeo_potong.py', 'minegeo_pc.py']);
    const at = new Date().toISOString(), out = {};
    for (const [k, it] of Object.entries(r.items)) out[k] = { ...it, src: src[k] };
    UC.writeJsonAtomic(path.join(d, 'info.json'), { sig: OC.cropSig(shapes), at, shapes, items: out });
    for (const [k, , name] of CUT_ITEMS) if (!out[k]) await fsp.rm(path.join(d, name), { force: true }).catch(() => { });
    // hasil di CRS keluaran / koreksi tinggi: versi potongnya dibuat dengan pengaturan yang sama
    const pi = UC.readJson(path.join(p.dir, POST_DIR, 'info.json')), cfg = UC.readJson(jobPath(p, 'minegeo-crs.json')), errors = [...(r.errors || [])];
    if (pi && pi.ok && cfg) { st.step = 'crs'; push(); const c = await postCut(p, cfg); if (!c.ok) errors.push(c.msg); }
    st.state = 'selesai'; st.pct = 100;
    log(`potong hasil ${p.name}: ${Object.entries(out).map(([k, x]) => k + (x.w ? ` ${x.w}×${x.h}` : ` ${x.n} titik`)).join(', ')}${errors.length ? ' — ' + errors.join('; ') : ''} (${r.sec} dtk)`);
    return { ok: true, items: out, errors, sec: r.sec };
  } catch (e) { st.state = 'gagal'; st.msg = errMsg(e); log(`potong hasil ${p.name}: gagal — ${st.msg}`); throw e; }
  finally { lock.forEach(f => fileHold(f, true)); push(); }
}

// ---------- sunting awan titik (hapus titik ala Metashape) & impor titik ke jendela utama (Python ODM: numpy + pdal) ----------
// LAZ ODM disunting di tempat (DSM / DTM dibangun ulang ODM dari berkas ini: --rerun-from odm_dem); aslinya disimpan
// sekali sebagai cadangan. Operasi selalu diterapkan dari cadangan asli, jadi menambah / mengurangi operasi tidak menumpuk.
const PC_LAZ = 'odm_georeferencing/odm_georeferenced_model.laz', PC_BAK = 'odm_georeferencing/odm_georeferenced_model.minegeo-asli.laz';
async function lasCount(f) {
  let fh; try {
    fh = await fsp.open(f, 'r'); const b = Buffer.alloc(375); const { bytesRead } = await fh.read(b, 0, 375, 0);
    if (bytesRead < 227 || b.toString('latin1', 0, 4) !== 'LASF') return null;
    const minor = b[25], hs = b.readUInt16LE(94), n64 = minor >= 4 && hs >= 375 && bytesRead >= 255 ? Number(b.readBigUInt64LE(247)) : 0;
    return n64 || b.readUInt32LE(107);
  } catch { return null; } finally { if (fh) await fh.close().catch(() => { }); }
}
const pcRun = new Map();   // id → { state, msg, at, kind, pct }
// titik tampilan & hasil analisa otomatis per proyek (minegeo-job/): dihitung dari awan titik ASLI
const PC_VIEW = 'pc-tampil.bin', PC_ANAL = ['pc-kelas.bin', 'pc-objek.bin', 'pc-tinggi.bin'], PC_SHOW = 1.5e6;
const fullRuns = (job) => (job.runs || []).filter((r, i) => i === 0 || r.fresh).length;
const viewInfo = (r, job, anal) => ({ n: r.n, total: r.total, has: r.has, classes: r.classes, box: r.box, intRange: r.intRange || null, runs: fullRuns(job), anal: anal || '', at: new Date().toISOString() });
// awan titik asli = cadangan (bila LAZ sekarang memang hasil suntingan kita) atau LAZ itu sendiri
async function pcOrig(p, job) {
  const laz = path.join(p.dir, ...PC_LAZ.split('/')), bak = path.join(p.dir, ...PC_BAK.split('/'));
  const n = (await exists(laz)) ? await lasCount(laz) : null, nb = (await exists(bak)) ? await lasCount(bak) : null, a = job && job.pc && job.pc.applied;
  return nb != null && !(a && n !== a.kept) ? { file: bak, n: nb } : { file: laz, n };
}
async function pcValidView(p, job) {
  const v = job && job.pc && job.pc.view; if (!v) return null;
  const o = await pcOrig(p, job); if (o.n == null || o.n !== v.total || v.runs !== fullRuns(job)) return null;
  return v;
}
// satu pekerjaan awan titik per proyek; status & persen terlihat di jendela foto
async function pcTask(id, kind, fn) {
  if (kind !== 'open' && busyNow(id)) throw new Error(tx('Tunggu pengolahan ODM selesai', 'Wait until ODM processing has finished'));
  const cur = pcRun.get(id); if (cur && cur.state === 'berjalan') throw new Error(tx('Awan titik sedang diproses', 'The point cloud is being processed'));
  const st = { state: 'berjalan', msg: '', at: new Date().toISOString(), kind, pct: 0 }; pcRun.set(id, st); push();
  try { const r = await fn(st); st.state = 'selesai'; return r; }
  catch (e) { st.state = 'gagal'; st.msg = errMsg(e); log(`awan titik ${kind}: gagal — ${st.msg}`); throw e; }
  finally { push(); }
}
const frameOf = (job, o) => {
  if (isCloud(job)) return { origin: job.cloud.origin };
  if (!(o.zone >= 1 && o.zone <= 60 && o.ref && isFinite(o.ref.lat) && isFinite(o.ref.lon))) throw new Error(tx('Titik acuan / zona UTM model belum diketahui', 'The model reference point / UTM zone is unknown'));
  return { zone: +o.zone, south: !!o.south, ref: o.ref };
};
// titik tampilan dari LAZ (tanpa analisa bila belum ada) / analisa otomatis: o: { zone, south, ref, params }
async function pcView(id, o = {}, classify = false) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const orig = await pcOrig(p, job); if (orig.n == null) throw new Error(tx('Awan titik LAZ belum ada', 'The LAZ point cloud does not exist yet'));
  // numpy memuat seluruh titik (±130 bita per titik saat analisa)
  if (classify && orig.n * 130 > os.totalmem() * 0.9) throw new Error(tx(`Awan titik terlalu besar untuk RAM komputer ini (${(orig.n / 1e6).toFixed(0)} juta titik) — buka berkasnya lagi dengan penipisan, mis. 0.1 m`, `The point cloud is too large for this computer's RAM (${(orig.n / 1e6).toFixed(0)} million points) — open the file again with thinning, e.g. 0.1 m`));
  const frame = frameOf(job, o), jd = path.join(p.dir, JOBDIR);
  return pcTask(id, classify ? 'classify' : 'view', async (st) => {
    const old = await pcValidView(p, job), keep = !classify && old && old.anal ? jd : null;
    const r = await runPcPython(p, { mode: classify ? 'classify' : 'view', src: orig.file, out: jobPath(p, PC_VIEW), max: PC_SHOW, anal: classify ? jd : keep, params: o.params || {}, ...frame }, classify ? 'analisa' : 'tampil', st);
    const aid = classify ? Date.now().toString(36) : keep ? old.anal : '';
    await patchJob(p, job, x => { x.pc = { ...(x.pc || {}), view: viewInfo(r, x, aid), ...(classify ? { anal: { id: aid, at: new Date().toISOString(), ...r.info } } : keep ? {} : { anal: null }) }; });
    if (classify) log(`analisa awan titik ${p.name}: ${r.total} titik, kelas ${JSON.stringify(r.info.classes)} (${r.sec} dtk)`);
    return { ok: true, n: r.n, total: r.total, info: r.info || null, sec: r.sec };
  });
}
// DSM / DTM proyek awan titik luar: o: { res (m, 0 = otomatis), dsm, dtm }
async function pcDem(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!isCloud(job)) throw new Error('Bukan proyek awan titik');
  const laz = path.join(p.dir, ...PC_LAZ.split('/')), m = job.cloud.crs && /^EPSG:(\d+)$/.exec(job.cloud.crs.code || '');
  return pcTask(id, 'dem', async (st) => {
    const f = (k) => path.join(p.dir, 'odm_dem', k + '.tif');
    const r = await runPcPython(p, { mode: 'dem', src: laz, res: +o.res || 0, dsm: o.dsm === false ? '' : f('dsm'), dtm: o.dtm === false ? '' : f('dtm'), epsg: m ? +m[1] : 0 }, 'dem', st);
    await patchJob(p, job, x => { x.pc = { ...(x.pc || {}), dem: { at: new Date().toISOString(), res: r.res, sig: x.pc && x.pc.applied ? x.pc.applied.sig : '' } }; });
    log(`DSM/DTM ${p.name}: ${r.w}×${r.h} piksel, ${r.res} m (${r.sec} dtk)`);
    return { ok: true, ...r };
  });
}
async function pcState(id) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const laz = path.join(p.dir, ...PC_LAZ.split('/')), bak = path.join(p.dir, ...PC_BAK.split('/'));
  const n = (await exists(laz)) ? await lasCount(laz) : null, nb = (await exists(bak)) ? await lasCount(bak) : null;
  const a = job.pc && job.pc.applied || null;
  // diterapkan bila LAZ sekarang = hasil suntingan terakhir (jumlah titik); proses ulang penuh ODM menulis LAZ baru
  const applied = a && n != null && n === a.kept ? a : null;
  const v = await pcValidView(p, job), dem = job.pc && job.pc.dem;
  return { cloud: isCloud(job), view: v, anal: v && v.anal ? job.pc.anal : null, dem: dem || null, demSame: !!(dem && dem.sig === (applied ? applied.sig : '')), laz: n != null, n, backup: nb, applied, stale: !!(a && !applied), run: pcRun.get(id) || null, demAfter: !!(applied && job.pc.demRun != null && job.pc.demRun >= (job.pc.appliedRun ?? -1)) };
}
async function runPcPython(p, cfg, tag, run, scripts = ['minegeo_pc.py', 'minegeo_pcf.py']) {
  if (!S.odm) throw new Error(tx('Perlu komponen ODM (Python + PDAL)', 'Needs the ODM component (Python + PDAL)'));
  const jd = path.join(p.dir, JOBDIR);
  const cfgF = path.join(jd, `minegeo-pc-${tag}.json`), res = path.join(jd, `minegeo-pc-${tag}-hasil.json`), scr = path.join(jd, scripts[0]);
  await fsp.rm(res, { force: true });
  cfg.result = res; cfg.tmpdir = jd; if (run) { cfg.prog = path.join(jd, `minegeo-pc-${tag}-proses.json`); await fsp.rm(cfg.prog, { force: true }); }
  await fsp.writeFile(cfgF, JSON.stringify(cfg), 'utf8');
  for (const f of scripts) await fsp.writeFile(path.join(jd, f), await fsp.readFile(path.join(__dirname, f)));
  const t = run ? setInterval(() => { const q = UC.readJson(cfg.prog); if (q && (q.pct !== run.pct || q.msg !== run.step)) { run.pct = q.pct; run.step = q.msg; push(); } }, 700) : null;
  let code; try { code = await runOdmPython(jd, scr, cfgF, `awan-titik-${tag}.cmd`); } finally { clearInterval(t); if (cfg.prog) await fsp.rm(cfg.prog, { force: true }).catch(() => { }); }
  const r = UC.readJson(res);
  if (!r) throw new Error(tx(`Skrip pengolahan gagal (kode ${code}) — lihat Konsol`, `Processing script failed (code ${code}) — see the Console`));
  if (!r.ok) throw new Error((r.errors || []).join('; ') || `kode ${code}`);
  return r;
}
// o: { ops: [{ t, sh }], zone, south, ref: { lat, lon, alt } } — ops kosong = kembalikan awan titik asli
async function pcApply(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (busyNow(id)) throw new Error(tx('Tunggu pengolahan ODM selesai', 'Wait until ODM processing has finished'));
  const cur = pcRun.get(id); if (cur && cur.state === 'berjalan') throw new Error(tx('Awan titik sedang diproses', 'The point cloud is being processed'));
  const laz = path.join(p.dir, ...PC_LAZ.split('/')), bak = path.join(p.dir, ...PC_BAK.split('/'));
  if (!(await exists(laz))) throw new Error(tx('Awan titik LAZ ODM belum ada', 'The ODM LAZ point cloud does not exist yet'));
  const ops = (o.ops || []).map(OC.pcOpClean).filter(OC.pcOpOk);
  // hasil analisa ikut ditulis (kelas LAS) kecuali diminta mengembalikan awan titik asli
  const view = await pcValidView(p, job), anal = !o.restore && view && view.anal ? view.anal : '';
  if (ops.some(q => q.sh.some(h => h.k === 'obj' || h.k === 'hag')) && !anal) throw new Error(tx('Hasil analisa tidak berlaku lagi untuk awan titik ini — jalankan Analisa otomatis lagi', 'The analysis no longer matches this point cloud — run the automatic analysis again'));
  const work = ops.length > 0 || !!anal, frame = work ? frameOf(job, o) : {};
  // LAZ sekarang bukan hasil suntingan kita (ODM memproses ulang penuh) → cadangan lama tidak berlaku
  const st0 = await pcState(id);
  if (st0.backup != null && job.pc && job.pc.applied && st0.n !== job.pc.applied.kept) { await fsp.rm(bak, { force: true }); log(`awan titik ${p.name}: LAZ baru dari ODM — cadangan lama diganti`); }
  const st = { state: 'berjalan', msg: '', at: new Date().toISOString(), kind: work ? 'edit' : 'restore' }; pcRun.set(id, st); push();
  log(`awan titik ${p.name}: ${work ? ops.length + ' operasi' + (anal ? ' + kelas hasil analisa' : '') : 'kembalikan asli'}`);
  try {
    const r = await runPcPython(p, { mode: 'edit', laz, backup: bak, ops, anal: anal ? path.join(p.dir, JOBDIR) : null, ...frame }, 'sunting');
    const pc = { ...(job.pc || {}), applied: work ? { kept: r.kept, total: r.total, deleted: r.deleted, ops: ops.length, sig: OC.pcOpsSig(ops) + (anal ? '#' + anal : ''), classes: r.classes || null, at: new Date().toISOString() } : null, appliedRun: job.runs.length, demRun: null };
    // kembali ke asli: hasil analisa & titik tampilannya ikut dibuang (proyek ODM menampilkan PLY ODM lagi)
    if (!work && pc.anal) { pc.anal = null; pc.view = null; for (const f of [PC_VIEW, ...PC_ANAL]) await fsp.rm(jobPath(p, f), { force: true }).catch(() => { }); }
    await patchJob(p, job, x => { x.pc = pc; });
    if (!work) await fsp.rm(bak, { force: true }).catch(() => { });
    st.state = 'selesai'; st.res = r;
    log(`awan titik ${p.name}: ${r.deleted || 0} dari ${r.total} titik dihapus (${r.sec} dtk)`);
    if (!work && isCloud(job)) { st.state = 'selesai'; await pcView(id, {}).catch(e => log('titik tampilan: ' + errMsg(e))); }
    // awan titik di CRS hasil (minegeo-crs) ikut diperbarui
    if (job.post && (job.ref && job.ref.reproject)) runPost(id).catch(e => log('proyeksi ulang sesudah sunting: ' + errMsg(e)));
    return { ok: true, ...r };
  } catch (e) { st.state = 'gagal'; st.msg = errMsg(e); log(`awan titik ${p.name}: gagal — ${st.msg}`); throw e; }
  finally { push(); }
}
// titik awan (hasil MineGeo di CRS hasil bila ada, selain itu LAZ ODM) → ditipiskan → jendela utama sebagai titik STR
// o: { src: 'conv' | 'odm', step, agg ('min' | 'max' | 'mean' | 'center'), cls ('all' | 'ground' | 'nonground'), max, name, reqId }
async function pcImport(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const outs = await listOutputs(p);
  const src = OC.pickOutput(outs, 'laz', o);
  if (!src) throw new Error(tx('Awan titik LAZ belum ada', 'The LAZ point cloud does not exist yet'));
  const max = Math.min(+o.max || 3e6, 6e6);
  const out = path.join(p.dir, JOBDIR, 'minegeo-pc-titik.bin');
  const st = { state: 'berjalan', msg: '', at: new Date().toISOString(), kind: 'import' }; pcRun.set(id, st); push();
  try {
    const r = await runPcPython(p, { mode: 'points', src: src.path, out, step: +o.step || 0, agg: o.agg || 'min', cls: o.cls || 'all', max }, 'impor');
    if (r.tooMany) { st.state = 'selesai'; return { ok: false, tooMany: true, n: r.n, total: r.total, error: tx(`${r.n.toLocaleString('en-US', { useGrouping: false })} titik — terlalu banyak untuk jendela utama (maks. ${max.toLocaleString('en-US', { useGrouping: false })}); perbesar jarak titik`, `${r.n.toLocaleString('en-US', { useGrouping: false })} points — too many for the main window (max ${max.toLocaleString('en-US', { useGrouping: false })}); increase the point spacing`) }; }
    const b = await fsp.readFile(out); await fsp.rm(out, { force: true });
    const n = r.n, xyz = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 24)), cls = new Uint8Array(b.buffer.slice(b.byteOffset + n * 24, b.byteOffset + n * 25));
    const outInfo = (await listOutputs(p)).height;
    toMain({ kind: 'points', reqId: o.reqId, name: o.name || `Awan titik ${p.name}`, xyz, cls, byClass: o.cls === 'all' && o.byClass !== false, crs: src.converted ? null : (o.crs || null), crsName: src.crsName || '', step: +o.step || 0, height: outInfo || '' });
    st.state = 'selesai';
    log(`impor awan titik ${p.name} ke jendela utama: ${n} dari ${r.total} titik (grid ${+o.step || 0} m, ${o.agg || 'min'}, ${o.cls || 'all'})`);
    return { ok: true, n, total: r.total, classes: r.classes, src: src.path };
  } catch (e) { st.state = 'gagal'; st.msg = errMsg(e); throw e; }
  finally { push(); }
}

// aktif / nonaktifkan foto (tidak ikut diproses): dipindah antara images/ dan images-nonaktif/ (instan, satu drive)
async function photoEnable(id, names, on) {
  const p = proj(id);
  if (busyNow(id)) throw new Error('Foto tidak dapat diubah saat ODM berjalan / foto sedang disiapkan');
  const job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  const off = new Set(job.off || []), want = new Set(names || []);
  const active = job.photos.filter(n => on ? (!off.has(n) || want.has(n)) : (!off.has(n) && !want.has(n))).length;
  if (active < 3) throw new Error('Minimal 3 foto harus tetap aktif');
  await fsp.mkdir(path.join(p.dir, OFF_DIR), { recursive: true });
  let n = 0;
  for (const name of want) {
    if (!job.photos.includes(name) || off.has(name) === !on) continue;
    const a = path.join(p.dir, on ? OFF_DIR : 'images', name), b = path.join(p.dir, on ? 'images' : OFF_DIR, name);
    if (await exists(a)) { await fsp.rm(b, { force: true }); await fsp.rename(a, b); }
    if (on) off.delete(name); else off.add(name);
    n++;
  }
  job.off = [...off];
  if (n) markPhotos(job);
  // foto yang diaktifkan lagi tetapi belum pernah disalin → persiapan dilanjutkan
  if (on && n) { for (const name of want) if (!(await exists(path.join(p.dir, 'images', name)))) { job.prepared = false; break; } }
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
  log(`${p.name}: ${n} foto ${on ? 'diaktifkan' : 'dinonaktifkan'}`);
  push();
  return { ok: true, changed: n, dirty: !!job.dirty };
}
// ---------- tambah / hapus foto proyek (foto asli di folder sumber tidak pernah disentuh) ----------
// foto aktif berubah dibanding proses terakhir → perlu diproses ulang; kembali sama (mis. sesudah diurungkan) → tidak perlu lagi
const activeSig = (job) => { const off = new Set(job.off || []); return crypto.createHash('sha1').update(job.photos.filter(n => !off.has(n)).sort().join('\n')).digest('hex'); };
const markPhotos = (job) => { if (job.runs.length) job.dirty = !!job.dirtyRef || (job.ranPhotos ? activeSig(job) !== job.ranPhotos : true); };
const DEL_DIR = 'images-terhapus';
const photoGuard = async (id) => {
  const p = proj(id); if (busyNow(id)) throw new Error('Foto tidak dapat diubah saat ODM berjalan / foto sedang disiapkan');
  const job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (isCloud(job)) throw new Error('Proyek awan titik tidak memakai foto');
  return { p, job };
};
async function photoAdd(id, files) {
  const { p, job } = await photoGuard(id);
  const add = await photoSources(files, new Set([...job.photos, ...(job.removed || []).map(x => x.name)]), new Set(job.photos.map(n => path.resolve(srcOf(job, n)).toLowerCase())));
  // foto yang tadinya dihapus lalu ditambahkan lagi → dikembalikan dengan nama lamanya
  const back = [], neu = [];
  for (const f of add) { const x = (job.removed || []).find(q => samePath(q.src, f.src)); if (x) back.push(x.name); else neu.push(f); }
  if (neu.length) {
    job.src = job.src || {};
    for (const f of neu) { job.photos.push(f.name); job.src[f.name] = f.src; job.bytes = (job.bytes || 0) + f.size; }
    job.prepared = false; markPhotos(job);
    UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
    log(`${p.name}: ${neu.length} foto ditambahkan`);
  }
  if (back.length) await photoRestore(id, back);
  else if (neu.length) await prepare(id, { autostart: false });
  push();
  return { ok: true, added: [...neu.map(f => f.name), ...back], dirty: !!(await readJob(p)).dirty };
}
async function photoRemove(id, names) {
  const { p, job } = await photoGuard(id);
  const del = new Set((names || []).filter(n => job.photos.includes(n))), off = new Set(job.off || []);
  if (job.photos.filter(n => !del.has(n) && !off.has(n)).length < 3) throw new Error('Minimal 3 foto harus tetap aktif');
  job.removed = job.removed || [];
  for (const n of del) {
    const src = srcOf(job, n), s = await exists(src), was = off.has(n), f = path.join(p.dir, was ? OFF_DIR : 'images', n), c = await exists(f);
    // salinan proyek dibuang bila aslinya masih ada; kalau tidak, disimpan supaya bisa dikembalikan
    if (c) { if (s && s.size === c.size) await fsp.unlink(f); else { await fsp.mkdir(path.join(p.dir, DEL_DIR), { recursive: true }); await fsp.rename(f, path.join(p.dir, DEL_DIR, n)); } }
    job.removed.push({ name: n, src, off: was, size: (c || s || {}).size || 0 });
    job.bytes = Math.max(0, (job.bytes || 0) - ((c || s || {}).size || 0));
    off.delete(n); if (job.src) delete job.src[n];
  }
  job.photos = job.photos.filter(n => !del.has(n)); job.off = [...off]; markPhotos(job);
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
  log(`${p.name}: ${del.size} foto dihapus dari proyek`); push();
  return { ok: true, removed: [...del], dirty: !!job.dirty };
}
async function photoRestore(id, names) {
  const { p, job } = await photoGuard(id);
  const want = new Set(names || (job.removed || []).map(x => x.name)), off = new Set(job.off || []), done = [], miss = [];
  job.src = job.src || {};
  for (const x of (job.removed || []).filter(q => want.has(q.name))) {
    const d = path.join(p.dir, DEL_DIR, x.name), kept = await exists(d), dst = path.join(p.dir, x.off ? OFF_DIR : 'images', x.name);
    if (!kept && !(await exists(x.src))) { miss.push(x.name); continue; }
    if (kept) { await fsp.mkdir(path.dirname(dst), { recursive: true }); await fsp.rename(d, dst); }
    else if (!x.off) job.prepared = false;
    job.photos.push(x.name); if (x.src !== path.join(job.photosDir || '', x.name)) job.src[x.name] = x.src;
    if (x.off) off.add(x.name);
    job.bytes = (job.bytes || 0) + (x.size || 0); done.push(x.name);
  }
  const back = new Set(done);
  job.removed = (job.removed || []).filter(x => !back.has(x.name)); job.off = [...off];
  job.photos.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); markPhotos(job);
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job);
  if (!job.prepared) await prepare(id, { autostart: false });
  log(`${p.name}: ${done.length} foto dikembalikan`); push();
  return { ok: true, restored: done, missing: miss, dirty: !!job.dirty };
}
// pilihan proses diubah (kualitas, hasil yang dibuat, beban): dipakai pada proses berikutnya. ODM membandingkan dengan opsi
// proses sebelumnya dan hanya mengulang mulai dari tahap yang terpengaruh.
async function setOpts(id, opts) {
  const p = proj(id); if (busyNow(id)) throw new Error('Hentikan pengolahan proyek ini terlebih dahulu');
  const job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (isCloud(job)) throw new Error('Proyek awan titik tidak diproses dengan ODM');
  const inP = async (n) => { const f = path.join(p.dir, n); return (await exists(f)) ? f : null; };
  job.opts = { ...job.opts, ...(opts || {}) };
  job.opts.threads = Math.max(0, Math.min(os.cpus().length, Math.round(+job.opts.threads || 0)));
  job.args = OC.buildArgs({ ...job.opts, name: job.name, projectRoot: job.root, gcpPath: job.gcp, geoPath: await inP('geo.txt'), forceGps: !!(job.ref && job.ref.forceGps) });
  UC.writeJsonAtomic(jobPath(p, OC.JOB_FILES.job), job); push();
  return { ok: true, opts: job.opts };
}
// cache gambar kecil (thumbnail) per proyek: minegeo-job/thumbs/<nama>.jpg
const thumbFile = (p, name) => path.join(p.dir, JOBDIR, 'thumbs', name.replace(/[\\/:*?"<>|]/g, '_') + '.jpg');
async function thumbGet(id, name) { try { return new Uint8Array(await fsp.readFile(thumbFile(proj(id), name))); } catch { return null; } }
async function thumbPut(id, name, bytes) {
  const f = thumbFile(proj(id), name);
  await fsp.mkdir(path.dirname(f), { recursive: true });
  await fsp.writeFile(f, Buffer.from(bytes));
  return { ok: true };
}

// ---------- ekspor hasil ke folder pilihan pengguna (salin / ubah format dengan GDAL / PDAL ODM) ----------
const exportBusy = new Set();
async function exportResults(id, o = {}) {
  const p = proj(id), job = await readJob(p); if (!job) throw new Error('job.json proyek tidak ditemukan');
  if (busyNow(id)) throw new Error('Tunggu pengolahan selesai');
  if (exportBusy.has(id)) throw new Error('Ekspor proyek ini sedang berjalan');
  cropGuard(id);
  if (!o.dir) throw new Error('Pilih folder tujuan');
  const outputs = await listOutputs(p);
  const plan = OC.exportPlan(outputs, { ...o, sep: path.sep });
  if (!plan.ops.length) throw new Error(plan.errors.join('; ') || 'Tidak ada yang diekspor');
  const dir = path.resolve(o.dir);
  // tujuan tidak boleh di dalam folder proyek ODM (bisa tertimpa / terhapus saat proses ulang)
  const rel = path.relative(p.dir, dir);
  if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw new Error('Pilih folder di luar folder proyek ODM');
  const infoName = OC.exportName(o.prefix) + '_info.txt';
  if (!o.overwrite) {
    const ex = [];
    for (const op of plan.ops) if (await exists(op.dst)) ex.push(op.name);
    if (o.info !== false && await exists(path.join(dir, infoName))) ex.push(infoName);
    if (ex.length) return { ok: false, conflicts: ex };
  }
  // sistem koordinat untuk berkas .prj: hasil MineGeo = CRS hasil, hasil asli ODM = WGS84 UTM
  const post = UC.readJson(path.join(p.dir, POST_DIR, 'info.json'));
  const srsConv = post && post.ok && post.crs ? post.crs.code : '';
  const odmCrs = outputs.crsOdm || outputs.crs;
  const srsOdm = odmCrs && odmCrs.epsg ? 'EPSG:' + odmCrs.epsg : '';
  exportBusy.add(id);
  const t0 = Date.now(), done = [], errors = [...plan.errors];
  try {
    await fsp.mkdir(dir, { recursive: true });
    const free = diskFree(dir);
    if (free !== null) {
      let need = 0; for (const op of plan.ops) { const st = await exists(op.src); if (st && op.op === 'copy') need += st.size; }
      if (free < need + 50e6) throw new Error(`Ruang disk tujuan tidak cukup (perlu ±${Math.ceil(need / 1e9 * 10) / 10} GB)`);
    }
    log(`ekspor ${p.name} → ${dir}: ${plan.ops.map(x => x.kind + ':' + x.fmt).join(', ')}`);
    const py = [];
    for (const op of plan.ops) {
      const srs = op.converted ? srsConv : srsOdm;
      try {
        if (op.op === 'copy') {
          const tmp = op.dst + '.mgtmp';
          await fsp.copyFile(op.src, tmp); await fsp.rename(tmp, op.dst).catch(async () => { await fsp.rm(op.dst, { force: true }); await fsp.rename(tmp, op.dst); });
          done.push(op);
          const ras = op.kind !== 'laz' && op.kind !== 'report';
          for (const x of ras ? ['.aux.xml', '.ovr'] : []) await fsp.rm(op.dst + x, { force: true });   // milik berkas lama yang ditimpa
          if (ras && !op.side) await fsp.rm(op.dst.replace(/\.[^.\\/]+$/, '.tfw'), { force: true });
          if (op.side || (ras && S.odm && srs)) py.push({ ...op, op: 'side', srs });   // kode EPSG di dalam GeoTIFF + (bila diminta) .tfw & .prj
        } else if (op.op === 'dir') {
          await fsp.rm(op.dst, { recursive: true, force: true });
          await fsp.cp(op.src, op.dst, { recursive: true });
          const coords = path.join(p.dir, 'odm_georeferencing', 'coords.txt');   // geser (offset) koordinat model OBJ
          if (await exists(coords)) await fsp.copyFile(coords, path.join(op.dst, 'coords.txt'));
          done.push(op);
        } else py.push({ ...op, srs });
      } catch (e) { errors.push(`${op.name}: ${errMsg(e)}`); }
    }
    if (py.length) {
      if (!S.odm) errors.push(...py.map(x => `${x.name}: ${tx('perlu komponen ODM (GDAL / PDAL)', 'needs the ODM component (GDAL / PDAL)')}`));
      else {
        const jd = path.join(p.dir, JOBDIR);
        const cfgF = path.join(jd, 'minegeo-export.json'), res = path.join(jd, 'minegeo-export-hasil.json'), scr = path.join(jd, 'minegeo_export.py');
        await fsp.rm(res, { force: true });
        await fsp.writeFile(cfgF, JSON.stringify({ result: res, ops: py }, null, 1), 'utf8');
        await fsp.writeFile(scr, await fsp.readFile(path.join(__dirname, 'minegeo_export.py')));
        await fsp.writeFile(path.join(jd, 'minegeo_pc.py'), await fsp.readFile(path.join(__dirname, 'minegeo_pc.py')));
        const code = await runOdmPython(jd, scr, cfgF, 'ekspor.cmd');
        const r = UC.readJson(res);
        if (!r) errors.push(tx(`Konversi format gagal (kode ${code}) — lihat log`, `Format conversion failed (code ${code}) — see the log`));
        else {
          errors.push(...r.errors);
          for (const d of r.done) { const op = py.find(x => x.dst === d.dst && x.op === d.op); if (op && op.op !== 'side') done.push({ ...op, points: d.points }); }
        }
      }
    }
    // ringkasan: berkas + sistem koordinat & tinggi (untuk penerima data)
    const files = [];
    for (const op of done) {
      const st = await exists(op.dst);
      files.push({ name: op.name, kind: op.kind, fmt: op.fmt, size: st ? (st.isDirectory() ? null : st.size) : null, points: op.points });
      for (const f of [...['.tfw', '.jgw', '.prj'].map(ext => op.dst.replace(/\.[^.\\/]+$/, ext)), op.dst + '.aux.xml']) if (f !== op.dst && await exists(f)) files.push({ name: path.basename(f), side: true });
    }
    if (o.info !== false && files.length) {
      const h = post && post.ok ? post.height : (job.ref && job.ref.outHeight) || '';
      const L = [
        `MineGeo — ${tx('ekspor hasil pengolahan foto udara (ODM)', 'aerial photo processing results export (ODM)')}`,
        `${tx('Proyek', 'Project')}: ${p.name}`, `${tx('Tanggal', 'Date')}: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
        `${tx('Folder proyek', 'Project folder')}: ${p.dir}`, ''
      ];
      for (const op of done) {
        const crs = op.converted ? (post.crs && post.crs.name) || srsConv : (odmCrs && odmCrs.text) || srsOdm;
        const hh = op.converted ? h : (job.ref && job.ref.on !== false && job.ref.outHeight) || (op.kind === 'report' ? '' : tx('sesuai tinggi foto / GCP', 'as the photo / GCP heights'));
        const hl = { ortho: tx('ortometrik', 'orthometric'), ellipsoid: tx('elipsoid', 'ellipsoidal') }[hh] || hh;
        L.push(`${op.name}${op.cut ? ` (${tx('versi potong', 'cropped version')})` : ''}`, `  ${tx('sumber', 'source')}: ${op.src}`);
        if (crs && op.kind !== 'report') L.push(`  ${tx('sistem koordinat', 'coordinate system')}: ${crs}`);
        if (hl && ['dsm', 'dtm', 'laz', 'model'].includes(op.kind)) L.push(`  ${tx('sistem tinggi', 'height system')}: ${hl}${hh === 'ortho' && (post && post.ok ? post.geoid : job.ref && job.ref.geoidName) ? ' — ' + (post && post.ok ? post.geoid : job.ref.geoidName) : ''}`);
        if (op.step) L.push(`  ${tx('jarak titik', 'point spacing')}: ${op.step} m`);
        if (op.kind === 'model') L.push(`  ${tx('koordinat OBJ = UTM dikurangi geser di coords.txt', 'OBJ coordinates = UTM minus the offset in coords.txt')}`);
      }
      await fsp.writeFile(path.join(dir, infoName), L.join('\r\n') + '\r\n', 'utf8');
      files.push({ name: infoName, side: true });
    }
    S.lastExport = dir; saveState();
    log(`ekspor ${p.name}: ${done.length} berkas, ${errors.length} galat (${((Date.now() - t0) / 1000).toFixed(1)} dtk)${errors.length ? ' — ' + errors.join('; ') : ''}`);
    return { ok: !errors.length, dir, files, errors, sec: (Date.now() - t0) / 1000 };
  } finally { exportBusy.delete(id); }
}

// ---------- siaran ke jendela foto ----------
let pushTimer = null;
function push() {
  if (pushTimer) return;
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    if (!photoWin || photoWin.isDestroyed()) return;
    try { const l = await list(); if (photoWin && !photoWin.isDestroyed()) photoWin.webContents.send('pg:state', { odm: odmStatus(), projects: l }); } catch (e) { log('push: ' + errMsg(e)); }
  }, 250);
}
function ensurePoll() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    try {
      const busy = anyRunning() || inst.state === 'installing';
      const open = photoWin && !photoWin.isDestroyed();
      if (open) push();
      else if (busy) await list();            // tetap pantau agar notifikasi selesai muncul walau jendela foto ditutup
      else { clearInterval(pollTimer); pollTimer = null; }
    } catch (e) { log('poll: ' + errMsg(e)); }
  }, 1500);
  pollTimer.unref?.();
}

// ======================================================================
// Jendela Pengolah Foto Udara (proses renderer terpisah)
// ======================================================================
function openWindow() {
  if (photoWin && !photoWin.isDestroyed()) { if (photoWin.isMinimized()) photoWin.restore(); photoWin.focus(); return true; }
  photoWin = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 600, title: 'MineGeo — Pengolah Foto Udara (ODM)', backgroundColor: '#0b1220',
    icon: path.join(APPDIR, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(APPDIR, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  photoWin.setMenu(null);
  photoWin.loadFile(path.join(APPDIR, 'src', 'photo.html'));
  photoWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  photoWin.webContents.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && input.key === 'F12') photoWin.webContents.toggleDevTools(); });
  const w = photoWin;
  w.webContents.on('render-process-gone', async (_e, d) => {
    log(`jendela foto berhenti: ${d.reason} (kode ${d.exitCode})`);
    if (d.reason === 'clean-exit' || w.isDestroyed()) return;
    if (w._reloading) { w._reloading = false; w.webContents.reload(); return; }
    const r = await dialog.showMessageBox(w, {
      type: 'warning', title: tx('Pengolah Foto Udara', 'Aerial Photo Processor'), buttons: [tx('Buka ulang jendela', 'Reopen window'), tx('Tutup jendela', 'Close window')], defaultId: 0, cancelId: 1, noLink: true,
      message: tx('Jendela Pengolah Foto Udara berhenti tak terduga.', 'The Aerial Photo Processor window stopped unexpectedly.'),
      detail: tx(`Alasan: ${d.reason}. Pengolahan ODM yang sedang berjalan TIDAK terpengaruh (proses terpisah), dan jendela utama MineGeo beserta datanya tetap aman.`, `Reason: ${d.reason}. ODM processing that is running is NOT affected (separate process), and the MineGeo main window and its data are safe.`)
    });
    if (w.isDestroyed()) return;
    if (r.response === 0) w.webContents.reload(); else w.destroy();
  });
  w.on('unresponsive', async () => {
    log('jendela foto tidak merespons');
    const r = await dialog.showMessageBox(w, { type: 'warning', title: tx('Pengolah Foto Udara', 'Aerial Photo Processor'), buttons: [tx('Tunggu', 'Wait'), tx('Muat ulang jendela', 'Reload window')], defaultId: 0, cancelId: 0, noLink: true, message: tx('Jendela Pengolah Foto Udara tidak merespons.', 'The Aerial Photo Processor window is not responding.'), detail: tx('Pengolahan ODM dan jendela utama MineGeo tidak terpengaruh.', 'ODM processing and the MineGeo main window are not affected.') });
    if (r.response === 1 && !w.isDestroyed()) { w._reloading = true; w.webContents.forcefullyCrashRenderer(); }
  });
  w.on('closed', () => { if (photoWin === w) photoWin = null; });
  ensurePoll();
  return true;
}

// tanya sebelum MineGeo ditutup bila ODM masih berjalan. Hasil: 'ok' (lanjut tutup) | 'cancel'
async function beforeQuit(parent) {
  try {
    await list();
    const running = projects.filter(p => { const r = rt.get(p.id); return r && r.last === 'berjalan'; });
    const preparing = projects.filter(p => { const r = rt.get(p.id); return r && r.prep && r.prep.active; });
    if (!running.length && !preparing.length) return 'ok';
    const names = [...running, ...preparing].map(p => p.name).join(', ');
    const r = await dialog.showMessageBox(parent && !parent.isDestroyed() ? parent : undefined, {
      type: 'question', title: 'MineGeo', noLink: true, defaultId: 0, cancelId: 2,
      buttons: [tx('Biarkan berjalan di latar belakang', 'Keep running in the background'), tx('Hentikan pengolahan', 'Stop processing'), tx('Batal', 'Cancel')],
      message: tx(`Pengolahan foto udara masih berjalan (${names}).`, `Aerial photo processing is still running (${names}).`),
      detail: tx('Biarkan berjalan: ODM terus memproses walau MineGeo ditutup; buka lagi Pengolah Foto Udara untuk melihat hasilnya.', 'Keep running: ODM continues while MineGeo is closed; open the Aerial Photo Processor again to see the results.') + (preparing.length ? tx(' Penyalinan foto yang belum selesai dilanjutkan saat MineGeo dibuka lagi.', ' Unfinished photo copying resumes when MineGeo is opened again.') : '') + tx('\nHentikan: pengolahan dihentikan dan dapat dilanjutkan nanti dari tahap terakhir.', '\nStop: processing is stopped and can be resumed later from the last stage.')
    });
    if (r.response === 2) return 'cancel';
    if (r.response === 1) for (const p of [...running, ...preparing]) { try { await cancelJob(p.id); } catch { } }
    else log('MineGeo ditutup, ODM dibiarkan berjalan: ' + names);
    return 'ok';
  } catch (e) { log('beforeQuit: ' + errMsg(e)); return 'ok'; }
}
function closeWindow() { if (photoWin && !photoWin.isDestroyed()) photoWin.destroy(); photoWin = null; }

// ---------- kirim hasil ke jendela utama ----------
function toMain(payload) {
  const w = getMain();
  if (!w || w.isDestroyed()) throw new Error('Jendela utama MineGeo tidak tersedia');
  if (w.webContents.isCrashed && w.webContents.isCrashed()) throw new Error('Jendela utama MineGeo sedang dimuat ulang — coba lagi sebentar');
  w.webContents.send('pg:import', payload);
  if (w.isMinimized()) w.restore();
  w.focus();
  return { ok: true };
}

// ======================================================================
function init(o = {}) {
  if (inited) return; inited = true;
  netRequest = o.netRequest || null; if (o.psEnv) psEnv = o.psEnv; if (o.getMain) getMain = o.getMain; if (o.fileHold) fileHold = o.fileHold;
  S = { ...S, ...(UC.readJson(F.state) || {}) };
  projects = Array.isArray(UC.readJson(F.projects)) ? UC.readJson(F.projects) : [];
  // persiapan foto yang terputus (MineGeo ditutup saat menyalin) dilanjutkan; job yang masih berjalan dipantau lagi
  setTimeout(async () => {
    try {
      const l = await list();
      for (const p of l) if (p.status === 'belumsiap' && p.kind === 'awan') { log(`lanjutkan membuka awan titik ${p.name}`); cloudPrepare(p.id).catch(() => { }); } else if (p.status === 'belumsiap') { log(`lanjutkan persiapan foto ${p.name}`); prepare(p.id, { autostart: false }); }
      if (l.some(p => p.status === 'berjalan')) { log('job ODM yang masih berjalan disambung kembali: ' + l.filter(p => p.status === 'berjalan').map(p => p.name).join(', ')); ensurePoll(); }
    } catch (e) { log('init: ' + errMsg(e)); }
  }, 3000);

  const H = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { try { return await fn(e, ...a); } catch (err) { log(`${ch}: ${errMsg(err)}`); return { ok: false, error: errMsg(err) }; } });
  H('pg:open', () => openWindow());
  H('pg:get', async () => ({ odm: odmStatus(), projects: await list(), cpus: os.cpus().length, ramGB: Math.round(os.totalmem() / 1073741824 * 10) / 10, lastRoot: S.lastRoot || path.join(app.getPath('documents'), 'MineGeo-ODM'), home: HOME }));
  H('pg:odm-install', () => installOdm());
  H('pg:odm-pause', () => pauseInstall());
  H('pg:odm-file', async (e, file, confirmed) => {
    if (!file) { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Pilih installer ODM (ODM_Setup_x.y.z.exe)', filters: [{ name: 'Installer ODM', extensions: ['exe'] }], properties: ['openFile'] }); if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }; file = r.filePaths[0]; }
    const res = await installFromFile(file, confirmed); return { ...res, file };
  });
  H('pg:odm-use', async (e, dir) => {
    if (!dir) { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Pilih folder instalasi ODM (berisi run.py)', properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }; dir = r.filePaths[0]; }
    return useExisting(dir);
  });
  H('pg:odm-test', () => testOdm());
  H('pg:odm-forget', (_e, uninstall) => forgetOdm(!!uninstall));
  H('pg:pick-dir', async (e, title, def) => { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: title || 'Pilih folder', defaultPath: def || undefined, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0] || null; });
  H('pg:pick-file', async (e, title, filters) => { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: title || 'Pilih berkas', filters: filters || [], properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0] || null; });
  H('pg:scan', (_e, dir) => scanPhotos(dir));
  H('pg:head', (_e, p, n) => readHead(p, n));
  H('pg:read-text', async (_e, p) => { const st = await exists(p); if (!st || st.size > 8 << 20) throw new Error('Berkas tidak ada / terlalu besar'); return fsp.readFile(p, 'utf8'); });
  H('pg:disk', (_e, p) => ({ free: diskFree(p) }));
  H('pg:create', (_e, o) => createProject(o));
  H('pg:start', (_e, id, o) => startJob(id, o || {}));
  H('pg:cancel', (_e, id) => cancelJob(id));
  H('pg:cloud-create', (_e, o) => createCloud(o || {}));
  H('pg:pc-view', (_e, id, o) => pcView(id, o || {}));
  H('pg:pc-classify', (_e, id, o) => pcView(id, o || {}, true));
  H('pg:pc-dem', (_e, id, o) => pcDem(id, o || {}));
  H('pg:prepare', async (_e, id) => { if (isCloud(await readJob(proj(id)))) { cloudPrepare(id).catch(() => { }); return { ok: true }; } prepare(id, { autostart: false }); return { ok: true }; });
  H('pg:remove', (_e, id, del) => removeProject(id, !!del));
  H('pg:add-existing', async (e, dir) => { if (!dir) { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Pilih folder proyek (berisi minegeo-job)', properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }; dir = r.filePaths[0]; } return addExisting(dir); });
  H('pg:log', async (_e, id) => { const p = projects.find(x => x.id === id); if (!p) return ''; const f = jobPath(p, OC.JOB_FILES.log); return (await exists(f)) ? f : ''; });
  H('pg:open-path', async (_e, p, reveal) => { if (reveal) { shell.showItemInFolder(p); return ''; } return shell.openPath(p); });
  H('pg:home-log', () => shell.openPath(fs.existsSync(F.log) ? F.log : HOME));
  // impor ke jendela utama: ortofoto (path; dibaca per tile oleh jendela utama) / DTM (TIN sudah jadi dari jendela foto)
  H('pg:to-main', (_e, payload) => toMain(payload));
  // ruang kerja proyek
  H('pg:ws-get', (_e, id) => wsGet(id));
  H('pg:ws-save', (_e, id, patch) => wsSave(id, patch));
  H('pg:files', async (_e, id) => artifacts(proj(id)));
  H('pg:photo-enable', (_e, id, names, on) => photoEnable(id, names, !!on));
  H('pg:photo-add', (_e, id, files) => photoAdd(id, files));
  H('pg:photo-remove', (_e, id, names) => photoRemove(id, names));
  H('pg:photo-restore', (_e, id, names) => photoRestore(id, names));
  H('pg:opts', (_e, id, o) => setOpts(id, o));
  H('pg:pick-photos', async (e, title) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: title || tx('Pilih foto', 'Choose photos'), defaultPath: S.lastPhotos || undefined, filters: [{ name: tx('Foto', 'Photos'), extensions: ['jpg', 'jpeg', 'tif', 'tiff'] }], properties: ['openFile', 'multiSelections'] });
    if (r.canceled || !r.filePaths.length) return [];
    S.lastPhotos = path.dirname(r.filePaths[0]); saveState();
    const out = []; for (const f of r.filePaths) { const st = await exists(f); if (st && st.isFile() && PHOTO_EXT.test(f)) out.push({ name: path.basename(f), path: f, size: st.size }); }
    return out;
  });
  H('pg:thumb-get', (_e, id, name) => thumbGet(id, name));
  H('pg:thumb-put', (_e, id, name, bytes) => thumbPut(id, name, bytes));
  // sistem koordinat & geoid
  H('pg:geoid-list', () => geoidList());
  H('pg:geoid-import', async (e, file) => {
    if (!file) { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: tx('Pilih berkas model geoid', 'Choose a geoid model file'), filters: [{ name: 'Geoid', extensions: ['gtx', 'tif', 'tiff', 'bin', 'byn', 'grd', 'asc', 'isg', 'gri', 'xyz', 'csv', 'txt', 'dat', 'gz', 'mgeoid'] }, { name: '*', extensions: ['*'] }], properties: ['openFile'] }); if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }; file = r.filePaths[0]; }
    return geoidImport(file);
  });
  H('pg:geoid-add-grid', (_e, o) => geoidAddGrid(o));
  H('pg:geoid-remove', (_e, id) => geoidRemove(id));
  H('pg:geoid-sample', (_e, id, pts) => geoidSample(id, pts));
  H('pg:crs-catalog', () => CR.CATALOG.map(c => ({ code: c.code, name: c.name, group: c.group })));
  H('pg:ref-preview', (_e, id, o) => refPreview(id, o || {}));
  H('pg:post-run', (_e, id, o) => runPost(id, o || {}));
  H('pg:export', (_e, id, o) => exportResults(id, o || {}));
  H('pg:crop', (_e, id, o) => cropApply(id, o || {}));
  H('pg:pc-state', (_e, id) => pcState(id));
  H('pg:pc-apply', (_e, id, o) => pcApply(id, o || {}));
  H('pg:pc-import', (_e, id, o) => pcImport(id, o || {}));
  H('pg:export-dir', () => S.lastExport || app.getPath('documents'));
  H('pg:read-bin', async (_e, p, max) => { const st = await exists(p); if (!st) throw new Error('Berkas tidak ada'); if (st.size > (max || 400e6)) throw new Error('Berkas terlalu besar'); return new Uint8Array(await fsp.readFile(p)); });
  H('pg:save-text', async (e, title, name, text) => { const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title, defaultPath: name }); if (r.canceled || !r.filePath) return { ok: false, canceled: true }; await fsp.writeFile(r.filePath, text, 'utf8'); return { ok: true, path: r.filePath }; });
  ipcMain.on('pg:lang', (_e, l) => { if (l && l !== S.lang) { S.lang = String(l); saveState(); } });
  ipcMain.on('pg:import-done', (_e, r) => { if (photoWin && !photoWin.isDestroyed()) photoWin.webContents.send('pg:import-result', r); });
}

module.exports = { init, openWindow, closeWindow, beforeQuit, anyRunning, tx, _paths: F, HOME };
