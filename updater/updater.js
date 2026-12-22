// MineGeo - Software Update Center (proses utama Electron, modul terpisah)
//
// Alur: periksa manifest rilis stabil (GitHub Release, tanpa token) → unduh di dalam aplikasi (progres, kecepatan,
// sisa waktu, jeda / lanjut / batal, coba ulang) → verifikasi SHA-256 (+ tanda tangan bila ada) → "Siap dipasang"
// → atas persetujuan pengguna: simpan pekerjaan, tutup aman → updater helper terpisah (update-helper.ps1) mencadangkan
// data pengguna & program lama, menjalankan installer NSIS dalam mode pembaruan di folder yang sama, memeriksa hasil,
// rollback bila gagal, lalu menjalankan ulang MineGeo.
//
// Folder terpisah:
//   program       : folder instalasi (path.dirname(process.execPath)) — diganti di tempat
//   updater       : %LOCALAPPDATA%\MineGeo-Updater (unduhan, helper, cadangan rollback, cadangan konfigurasi, log)
//   data pengguna : %APPDATA%\MineGeo (app.getPath('userData')) — tidak pernah disentuh installer; dicadangkan dulu
'use strict';
const { app, net, ipcMain, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const C = require('./core');

const PKG = (() => { try { return require('../package.json'); } catch { return {}; } })();
const CFG = PKG.minegeoUpdate || {};
const REPO = CFG.repo || 'Darma1999/minegeo-releases';
const MANIFEST = 'minegeo-update.json';
const CHECK_EVERY = 6 * 3600 * 1000;

// uji otomatis end-to-end (CI Windows): hanya aktif bila kedua variabel lingkungan diisi
const SELFTEST_DIR = process.env.MINEGEO_UPDATE_SELFTEST || '';
const FEED_OVERRIDE = SELFTEST_DIR ? (process.env.MINEGEO_UPDATE_FEED || '') : '';

const D = (() => {
  const base = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : path.join(os.homedir(), '.cache');
  return path.join(base, 'MineGeo-Updater');
})();
const F = {
  state: path.join(D, 'state.json'), downloads: path.join(D, 'downloads'), status: path.join(D, 'job-status.json'),
  log: path.join(D, 'updater.log'), helperDir: path.join(D, 'helper'), appBackup: path.join(D, 'app-backup'),
  regBackup: path.join(D, 'reg-backup'), configBackup: path.join(D, 'config-backup'), launchOk: path.join(D, 'launch-ok.json')
};
const installDir = () => path.dirname(process.execPath);
const PUBKEY = (() => { try { return fs.readFileSync(path.join(__dirname, 'update-pubkey.pem'), 'utf8'); } catch { return null; } })();

let P = { autoCheck: true, lastCheck: null, snoozeUntil: 0, latest: null, ready: null, job: null, lastResult: null, lastVersion: null };
const st = { state: 'idle', error: '', errorPhase: '', progress: null, verify: null, notice: null };
let ac = null, abortReason = '', meter = new C.RateMeter(), lastStart = null, progressHook = null, quitFn = null, inited = false;

function log(m) { try { fs.mkdirSync(D, { recursive: true }); fs.appendFileSync(F.log, `${new Date().toISOString()} [app ${app.getVersion()}] ${m}\n`); } catch { } }
function save() { try { C.writeJsonAtomic(F.state, P); } catch (e) { log('gagal simpan state: ' + e.message); } }
function load() { const s = C.readJson(F.state); if (s && typeof s === 'object') P = { ...P, ...s }; }

function status() {
  const L = P.latest;
  return {
    state: st.state, error: st.error, errorPhase: st.errorPhase, progress: st.progress, verify: st.verify || (P.ready && P.ready.verify) || null,
    current: app.getVersion(), latest: L ? { version: L.version, notes: L.notes, releaseDate: L.releaseDate, size: L.file.size, name: L.file.name, sha256: L.file.sha256 } : null,
    lastCheck: P.lastCheck, autoCheck: P.autoCheck, source: FEED_OVERRIDE ? FEED_OVERRIDE : `GitHub Release (stabil) — github.com/${REPO}`,
    arch: process.arch, platform: process.platform, packaged: app.isPackaged, canInstall: process.platform === 'win32' && app.isPackaged,
    folders: { app: installDir(), userData: app.getPath('userData'), updater: D },
    lastResult: P.lastResult && !P.lastResult.reported ? P.lastResult : null, notice: st.notice,
    hasPackage: !!(P.ready && P.ready.path && fs.existsSync(P.ready.path))
  };
}
let lastSend = 0, sendTimer = null;
function broadcast(force) {
  const now = Date.now();
  if (!force && now - lastSend < 200) { if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; broadcast(true); }, 200); return; }
  lastSend = now;
  const s = status();
  for (const w of BrowserWindow.getAllWindows()) { try { if (!w.isDestroyed()) w.webContents.send('upd:status', s); } catch { } }
  st.notice = null;
}
function setState(s, extra = {}) { st.state = s; Object.assign(st, extra); if (s !== 'failed') { st.error = ''; st.errorPhase = ''; } broadcast(true); }
function fail(phase, e) {
  const msg = typeof e === 'string' ? e : (e && e.message) || String(e);
  log(`GAGAL [${phase}] ${msg}`);
  st.state = 'failed'; st.error = msg; st.errorPhase = phase; broadcast(true);
}

// ---------- HTTP lewat Electron net (ikut pengaturan proxy Windows) ----------
const STALL_MS = 60000;
function bodyIter(res, signal, stop) {
  const q = []; let done = false, err = null, wake = null;
  const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
  res.on('data', c => { q.push(Buffer.from(c)); if (q.length > 64 && res.pause) res.pause(); poke(); });
  res.on('end', () => { done = true; poke(); });
  res.on('error', e => { err = err || e; poke(); });
  res.on('aborted', () => { err = err || new C.AbortError(); poke(); });
  if (signal) signal.addEventListener('abort', () => { err = new C.AbortError(); poke(); }, { once: true });
  return {
    async *[Symbol.asyncIterator]() {
      for (;;) {
        if (err && err.name === 'AbortError') throw err;
        if (q.length) { const c = q.shift(); if (q.length < 16 && res.resume) res.resume(); yield c; continue; }
        if (err) throw err;
        if (done) return;
        // koneksi "diam" (putus tanpa pemberitahuan): jangan menunggu selamanya → galat jaringan, unduhan dicoba lagi & dilanjutkan
        await new Promise(r => { const tm = setTimeout(() => { err = err || new Error('net::ERR_TIMED_OUT (tidak ada data selama 60 detik)'); poke(); if (stop) stop(); }, STALL_MS); wake = () => { clearTimeout(tm); r(); }; });
      }
    }
  };
}
function netRequest(url, headers = {}, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new C.AbortError());
    const urls = [url];
    let req;
    try { req = net.request({ url, method: 'GET', redirect: 'manual', cache: 'no-store', useSessionCookies: false }); } catch (e) { return reject(e); }
    req.setHeader('User-Agent', `MineGeo-Updater/${app.getVersion()} (${process.platform}; ${process.arch})`);
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    const tm = setTimeout(() => { reject(new Error('net::ERR_TIMED_OUT (server tidak menjawab)')); try { req.abort(); } catch { } }, STALL_MS);
    req.on('redirect', (_code, _m, to) => { urls.push(to); if (urls.length > 10) { req.abort(); reject(new Error('Terlalu banyak pengalihan')); } else req.followRedirect(); });
    req.on('response', (res) => {
      clearTimeout(tm);
      resolve({ status: res.statusCode, header: (n) => { const v = res.headers[String(n).toLowerCase()]; return Array.isArray(v) ? v[0] : v; }, body: bodyIter(res, signal, () => { try { req.abort(); } catch { } }), urls });
    });
    req.on('error', (e) => { clearTimeout(tm); reject(signal && signal.aborted ? new C.AbortError() : e); });
    req.on('abort', () => { clearTimeout(tm); reject(new C.AbortError()); });
    if (signal) signal.addEventListener('abort', () => { try { req.abort(); } catch { } }, { once: true });
    req.end();
  });
}
const netMsg = (e) => /ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION|NETWORK|TIMED_OUT|PROXY|ADDRESS_UNREACHABLE)/.test(String(e && e.message))
  ? 'Tidak dapat terhubung ke server pembaruan — periksa koneksi internet / proxy (' + e.message + ')' : (e && e.message) || String(e);

// ---------- periksa ----------
async function check({ quiet = false } = {}) {
  if (['checking', 'downloading', 'verifying', 'installing', 'restarting'].includes(st.state)) return status();
  setState('checking');
  try {
    const url = FEED_OVERRIDE ? new URL(MANIFEST, FEED_OVERRIDE).href : `https://github.com/${REPO}/releases/latest/download/${MANIFEST}`;
    const r = await C.fetchText(netRequest, url);
    if (r.status === 404) throw new Error(`Belum ada rilis pembaruan di sumber resmi (HTTP 404: ${MANIFEST} tidak ditemukan di rilis terbaru).`);
    if (r.status !== 200) throw new Error(`Server pembaruan menjawab HTTP ${r.status}`);
    const base = C.pinnedBase(url, r.urls);
    let m; try { m = JSON.parse(C.stripBom(r.text)); } catch { throw new Error('Manifest pembaruan rusak (bukan JSON)'); }
    let manifestSig = 'tidak dikonfigurasi';
    if (PUBKEY) {
      const s = await C.fetchText(netRequest, new URL(MANIFEST + '.sig', base).href);
      if (s.status !== 200) throw new Error('Tanda tangan manifest tidak ditemukan — pembaruan ditolak');
      if (!C.verifySignature(Buffer.from(r.text, 'utf8'), s.text, PUBKEY)) throw new Error('Tanda tangan manifest TIDAK SAH — pembaruan ditolak');
      manifestSig = 'Ed25519 sah';
    }
    m = C.validateManifest(m);
    const file = C.pickFile(m, process.arch, process.platform === 'win32' ? 'win32' : 'win32');
    if (!file) throw new Error(`Rilis ${m.version} tidak berisi paket untuk Windows ${process.arch}`);
    P.lastCheck = new Date().toISOString();
    if (C.compareVersions(m.version, app.getVersion()) > 0) {
      const same = P.latest && P.latest.version === m.version && P.latest.file.sha256 === file.sha256;
      P.latest = { ...m, file, base, manifestSig };
      if (P.ready && (P.ready.sha256 !== file.sha256 || !fs.existsSync(P.ready.path))) P.ready = null;
      save();
      if (P.ready) setState('ready');
      else if (fs.existsSync(path.join(F.downloads, file.name + '.part'))) setState('paused', { progress: partProgress(file) });
      else setState('available', { notice: quiet && !same && Date.now() > (P.snoozeUntil || 0) ? { kind: 'available', version: m.version } : null });
    } else {
      P.latest = null; P.ready = null; save();
      setState('up-to-date');
    }
    log(`periksa: terbaru ${m.version}, terpasang ${app.getVersion()} → ${st.state}`);
  } catch (e) { P.lastCheck = new Date().toISOString(); save(); fail('check', netMsg(e)); }
  return status();
}
function partProgress(file) {
  let got = 0; try { got = fs.statSync(path.join(F.downloads, file.name + '.part')).size; } catch { }
  return { transferred: got, total: file.size, percent: file.size ? got * 100 / file.size : 0, speed: 0, eta: null };
}

// ---------- unduh ----------
async function download() {
  const L = P.latest;
  if (!L) return fail('download', 'Belum ada pembaruan yang diketahui — periksa pembaruan dulu');
  if (['downloading', 'verifying', 'installing', 'restarting'].includes(st.state)) return;
  if (P.ready && P.ready.sha256 === L.file.sha256 && fs.existsSync(P.ready.path)) return setState('ready');
  const dest = path.join(F.downloads, L.file.name);
  const url = new URL(L.file.name, L.base).href;
  meter.reset(); abortReason = '';
  setState('downloading', { progress: partProgress(L.file) });
  log(`unduh ${url}`);
  const waits = [2000, 5000, 10000];
  for (let attempt = 0; ; attempt++) {
    ac = new AbortController();
    try {
      await C.download({
        url, dest, size: L.file.size, sha256: L.file.sha256, request: netRequest, signal: ac.signal,
        onStart: (s) => { lastStart = s; log(`mulai unduh dari byte ${s.resumedFrom} (HTTP ${s.status})`); },
        onProgress: (got, total) => {
          meter.add(got); const sp = meter.rate();
          st.progress = { transferred: got, total, percent: got * 100 / total, speed: sp, eta: C.etaSeconds(total - got, sp) };
          broadcast(); if (progressHook) progressHook(got, total);
        }
      });
      ac = null;
      return verify(L, dest);
    } catch (e) {
      ac = null;
      if (e.name === 'AbortError') {
        if (abortReason === 'cancel') { for (const f of [dest + '.part', dest + '.part.json']) { try { fs.unlinkSync(f); } catch { } } setState('available', { progress: null }); log('unduhan dibatalkan'); }
        else { setState('paused', { progress: { ...partProgress(L.file), speed: 0, eta: null } }); log('unduhan dijeda'); }
        return;
      }
      const retryable = !/ukuran paket|rentang yang salah|HTTP 4\d\d/i.test(e.message);
      if (retryable && attempt < waits.length) { log(`unduh terputus (${e.message}); coba lagi ${attempt + 1}`); await new Promise(r => setTimeout(r, waits[attempt])); if (abortReason) { setState(abortReason === 'cancel' ? 'available' : 'paused'); return; } continue; }
      return fail('download', netMsg(e));
    }
  }
}
function pause() { if (ac && st.state === 'downloading') { abortReason = 'pause'; ac.abort(); } }
function cancel() {
  if (ac && st.state === 'downloading') { abortReason = 'cancel'; ac.abort(); return; }
  if (P.latest) { const dest = path.join(F.downloads, P.latest.file.name); for (const f of [dest + '.part', dest + '.part.json']) { try { fs.unlinkSync(f); } catch { } } }
  if (['paused', 'failed', 'ready'].includes(st.state)) {
    if (st.state === 'ready' && P.ready) { try { fs.unlinkSync(P.ready.path); } catch { } P.ready = null; save(); }
    setState(P.latest ? 'available' : 'idle', { progress: null });
  }
}

// ---------- verifikasi ----------
// Windows PowerShell 5.1 dengan PSModulePath bawaan: bila MineGeo dijalankan dari PowerShell 7, PSModulePath
// warisan berisi modul PS7 yang gagal dimuat di 5.1 (ConvertFrom-Json, Get-AuthenticodeSignature, Get-FileHash …)
function psEnv() { const e = { ...process.env }; for (const k of Object.keys(e)) if (k.toUpperCase() === 'PSMODULEPATH') delete e[k]; return e; }
function powershell(script, timeout = 60000) {
  return new Promise((resolve) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { timeout, windowsHide: true, env: psEnv() }, (err, out) => resolve(err ? { error: err.message } : { out: String(out) }));
  });
}
const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";
async function authenticode(p) {
  if (process.platform !== 'win32') return { Status: 'NotChecked' };
  const r = await powershell(`$s = Get-AuthenticodeSignature -LiteralPath ${psq(p)}; $c = $s.SignerCertificate; [pscustomobject]@{ Status = [string]$s.Status; Subject = $(if ($c) { $c.Subject } else { '' }); Thumb = $(if ($c) { $c.Thumbprint } else { '' }) } | ConvertTo-Json -Compress`);
  try { return JSON.parse(C.stripBom(r.out.trim())); } catch { return { Status: 'UnknownError', error: r.error || 'tidak dapat membaca hasil' }; }
}
async function checkSignature(file) {
  const neu = await authenticode(file);
  const cur = app.isPackaged ? await authenticode(process.execPath) : { Status: 'NotChecked' };
  if (cur.Status === 'Valid' && !(neu.Status === 'Valid' && neu.Subject === cur.Subject)) throw new Error(`Tanda tangan digital installer (${neu.Status} ${neu.Subject || ''}) tidak sama dengan aplikasi terpasang (${cur.Subject}) — pembaruan ditolak`);
  if (neu.Status === 'HashMismatch' || neu.Status === 'Incompatible') throw new Error('Tanda tangan digital installer rusak (' + neu.Status + ') — pembaruan ditolak');
  return neu.Status === 'Valid' ? 'Valid — ' + neu.Subject : neu.Status === 'NotSigned' ? 'Installer tidak ditandatangani (integritas dijamin SHA-256)' : neu.Status === 'NotChecked' ? 'Tidak diperiksa (bukan Windows)' : `Status ${neu.Status} (integritas dijamin SHA-256)`;
}
async function verify(L, dest) {
  setState('verifying', { progress: { transferred: L.file.size, total: L.file.size, percent: 100, speed: 0, eta: 0 } });
  try {
    const h = await C.hashFile(dest);
    if (h.size !== L.file.size) throw new Error(`Ukuran paket ${h.size} byte, seharusnya ${L.file.size}`);
    if (h.sha256 !== L.file.sha256) throw new Error('SHA-256 paket tidak cocok dengan manifest rilis');
    if (L.file.sha512 && h.sha512 !== L.file.sha512) throw new Error('SHA-512 paket tidak cocok dengan manifest rilis');
    const signature = await checkSignature(dest);
    const v = { sha256: h.sha256, sha256Ok: true, signature, manifestSig: L.manifestSig || 'tidak dikonfigurasi', at: new Date().toISOString() };
    P.ready = { version: L.version, name: L.file.name, path: dest, sha256: h.sha256, sha512: h.sha512, size: h.size, verify: v };
    save();
    log(`terverifikasi ${L.file.name} sha256=${h.sha256}`);
    setState('ready', { verify: v, notice: { kind: 'ready', version: L.version } });
  } catch (e) {
    try { fs.unlinkSync(dest); } catch { }
    P.ready = null; save();
    fail('verify', 'Verifikasi gagal: ' + e.message + '. Paket dihapus; unduh ulang.');
  }
}

// ---------- pasang (lewat updater helper terpisah) ----------
function dirSize(d) {
  let n = 0; const stack = [d];
  while (stack.length) { const x = stack.pop(); let es; try { es = fs.readdirSync(x, { withFileTypes: true }); } catch { continue; } for (const e of es) { const p = path.join(x, e.name); if (e.isDirectory()) stack.push(p); else { try { n += fs.statSync(p).size; } catch { } } } }
  return n;
}
const MB = (b) => (b / 1048576).toFixed(0) + ' MB';
// Ruang disk yang dibutuhkan pembaruan, per drive (C:\, D:\ …):
//   folder updater : cadangan program (rollback) + cadangan pengaturan
//   TEMP           : paket aplikasi yang dikeluarkan installer (≈ ukuran installer) + hasil ekstrak (≈ ukuran program)
//                    + berkas lama yang dipindah uninstaller bila folder program ada di drive lain
//   folder program : salinan berkas baru
// Disk TEMP yang penuh membuat installer bawaan "berhasil" tanpa MineGeo.exe — jadi diperiksa SEBELUM menutup MineGeo.
function checkDiskSpace(dir, installerPath) {
  const prog = dirSize(dir), inst = (() => { try { return fs.statSync(installerPath).size; } catch { return 150 * 1048576; } })();
  const root = (p) => path.parse(path.resolve(p)).root.toUpperCase();
  const tmp = os.tmpdir(), need = new Map();
  const add = (p, b) => { const r = root(p); need.set(r, { p, b: ((need.get(r) || {}).b || 0) + b }); };
  add(D, prog + 100 * 1048576);
  add(tmp, inst + prog + (root(tmp) !== root(dir) ? prog : 0));
  add(dir, prog);
  for (const [r, { p, b }] of need) {
    let free; try { const st = fs.statfsSync(p); free = st.bavail * st.bsize; } catch { continue; }
    const want = b + 300 * 1048576;
    if (free < want) throw new Error(`Ruang disk ${r.replace(/\\$/, '')} tidak cukup untuk pembaruan (perlu ±${MB(want)}, tersedia ${MB(free)}) — kosongkan ±${MB(want - free)} lalu coba lagi. Tidak ada yang diubah.`);
  }
}
async function install() {
  try {
    if (process.platform !== 'win32') throw new Error('Pemasangan otomatis hanya tersedia di Windows');
    if (!app.isPackaged) throw new Error('MineGeo berjalan dari kode sumber (npm start), bukan hasil instalasi — pemasangan dilewati');
    const R = P.ready;
    if (!R || !fs.existsSync(R.path)) throw new Error('Paket pembaruan belum siap — unduh dulu');
    setState('installing', { progress: null });
    const h = await C.hashFile(R.path);   // periksa ulang: berkas bisa berubah sejak diunduh
    if (h.sha256 !== R.sha256) { try { fs.unlinkSync(R.path); } catch { } P.ready = null; save(); throw new Error('Paket berubah sejak diverifikasi (SHA-256 tidak cocok) — dihapus, unduh ulang'); }
    const dir = installDir();
    // sisa cadangan rollback dari percobaan yang gagal: MineGeo yang sedang berjalan ini sudah utuh, jadi tidak dipakai lagi
    // (kecuali pemulihan terakhir gagal — cadangan itu satu-satunya salinan utuh)
    if ((C.readJson(F.status) || {}).restored !== false) for (const f of [F.appBackup, F.regBackup]) { try { fs.rmSync(f, { recursive: true, force: true }); } catch { } }
    checkDiskSpace(dir, R.path);
    fs.mkdirSync(F.helperDir, { recursive: true });
    const helper = path.join(F.helperDir, 'update-helper.ps1');
    fs.writeFileSync(helper, fs.readFileSync(path.join(__dirname, 'update-helper.ps1')));
    const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const job = {
      id: Date.now().toString(36), from: app.getVersion(), to: R.version, installer: R.path, installerSha256: R.sha256,
      installDir: dir, exeName: path.basename(process.execPath), pid: process.pid, userData: app.getPath('userData'),
      updaterDir: D, statusFile: F.status, logFile: F.log, launchOkFile: F.launchOk, appBackup: F.appBackup, regBackupDir: F.regBackup,
      configBackupRoot: F.configBackup, keepConfigBackups: 3, healthTimeoutSec: 150, helperPath: helper, psExe,
      configExclude: ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'ShaderCache', 'GrShaderCache', 'Service Worker', 'Crashpad', 'blob_storage', 'tilecache', 'imgcache', 'logs']
    };
    const jobFile = path.join(F.helperDir, 'job.json');
    C.writeJsonAtomic(jobFile, job);
    for (const f of [F.status, F.launchOk]) { try { fs.unlinkSync(f); } catch { } }
    const bootLog = path.join(F.helperDir, 'helper-console.log');
    const cmd = `try { & ([ScriptBlock]::Create([IO.File]::ReadAllText(${psq(helper)}))) -JobFile ${psq(jobFile)} } catch { [IO.File]::AppendAllText(${psq(bootLog)}, "helper gagal dimulai: $($_ | Out-String)") ; exit 9 }`;
    log(`jalankan helper: ${job.from} → ${job.to} di ${dir}`);
    // Dua tahap: (1) PowerShell pendek sebagai anak biasa (konsol tersembunyi) → (2) Start-Process menjalankan helper
    // sebagai proses mandiri. Alasannya: anak biasa dimasukkan libuv ke job object "kill on close" sehingga ikut mati
    // saat MineGeo keluar, sedangkan anak "detached" (DETACHED_PROCESS, tanpa konsol) membuat PowerShell 5.1 tidak
    // berjalan. Cucu proses lepas otomatis dari job tersebut (silent breakaway) dan mendapat konsol tersembunyi sendiri.
    const enc = (t) => Buffer.from(t, 'utf16le').toString('base64');
    const stage1 = `Start-Process -FilePath ${psq(psExe)} -WindowStyle Hidden -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${enc(cmd)}')`;
    const outFd = fs.openSync(bootLog, 'w');
    const ch = spawn(psExe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc(stage1)], { stdio: ['ignore', outFd, outFd], windowsHide: true, env: psEnv() });
    fs.closeSync(outFd);
    let spawnErr = null, exitCode = null; ch.on('error', e => { spawnErr = e; }); ch.on('exit', c => { exitCode = c; });
    ch.unref();
    const t0 = Date.now();
    for (;;) {
      await new Promise(r => setTimeout(r, 250));
      if (spawnErr) throw new Error('Updater helper tidak dapat dijalankan: ' + spawnErr.message);
      if (exitCode != null && exitCode !== 0 && !(C.readJson(F.status) || {}).id) { let con = ''; try { con = fs.readFileSync(bootLog, 'utf8').trim().slice(-600); } catch { } throw new Error(`Updater helper berhenti (kode ${exitCode}) sebelum mulai. Tidak ada yang diubah. ${con}`); }
      const s = C.readJson(F.status);
      if (s && s.id === job.id) break;
      if (Date.now() - t0 > 30000) {
        let con = ''; try { con = fs.readFileSync(bootLog, 'utf8').trim().slice(-600); } catch { }
        log('helper tidak merespons; keluaran: ' + con);
        throw new Error('Updater helper tidak merespons (PowerShell diblokir kebijakan / antivirus?). Tidak ada yang diubah.' + (con ? ' Detail: ' + con.split(/\r?\n/).slice(0, 3).join(' ') : ''));
      }
    }
    P.job = job; save();
    setState('restarting');
    setTimeout(() => { if (quitFn) quitFn(); else app.exit(0); }, 400);
    return { ok: true };
  } catch (e) {
    fail('install', e);
    return { ok: false, error: st.error };
  }
}

// ---------- pasang manual (cadangan bila updater helper gagal) ----------
// Menjalankan installer yang sudah terverifikasi secara biasa (wizard NSIS, bukan senyap) lalu menutup MineGeo.
// Bila paket belum / tidak lagi ada, paket diunduh ulang di dalam aplikasi (pengguna tidak pernah diarahkan ke browser).
async function manualInstall() {
  try {
    const R = P.ready;
    if (R && fs.existsSync(R.path)) {
      const h = await C.hashFile(R.path);
      if (h.sha256 !== R.sha256) { try { fs.unlinkSync(R.path); } catch { } P.ready = null; save(); throw new Error('Paket berubah sejak diverifikasi (SHA-256 tidak cocok) — dihapus, unduh ulang'); }
      log(`pasang manual: jalankan ${R.path}`);
      if (process.platform !== 'win32') { shell.showItemInFolder(R.path); return { ok: true, mode: 'folder', path: R.path }; }
      // /D= : wizard langsung menawarkan folder MineGeo yang sedang dipakai (bukan folder bawaan), agar tidak
      // terpasang dua kali bila entri uninstall Windows tidak menunjuk folder ini. /D= harus terakhir, tanpa kutip.
      let started = false;
      if (app.isPackaged) {
        started = await new Promise((resolve) => {
          try {
            const ch = spawn(R.path, ['/D=' + installDir()], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
            ch.once('error', (e) => { log('pasang manual: installer tidak dapat dijalankan langsung (' + e.message + '), buka biasa'); resolve(false); });
            ch.once('spawn', () => { ch.unref(); resolve(true); });
          } catch (e) { resolve(false); }
        });
      }
      if (!started) { const err = await shell.openPath(R.path); if (err) throw new Error('Installer tidak dapat dibuka: ' + err); }
      setTimeout(() => { if (quitFn) quitFn(); else app.exit(0); }, 1500);
      return { ok: true, mode: 'installer', path: R.path };
    }
    log('pasang manual: paket tidak ada, unduh ulang di aplikasi');
    if (!P.latest) { await check(); if (!P.latest) throw new Error(st.error || 'Tidak ada paket pembaruan untuk dipasang'); }
    download().catch(e => fail('download', netMsg(e)));
    return { ok: true, mode: 'download' };
  } catch (e) {
    log('pasang manual gagal: ' + e.message);
    return { ok: false, error: e.message };
  }
}

// ---------- saat aplikasi mulai: catat hasil pembaruan sebelumnya ----------
function finalize(s) {
  const job = P.job; if (!job) return;
  const ok = s && s.phase === 'success';
  P.lastResult = { status: s ? s.phase : 'unknown', from: job.from, to: job.to, message: s ? s.message : 'Updater helper tidak melaporkan hasil', at: (s && s.at) || new Date().toISOString(), runningVersion: app.getVersion(), reported: false };
  if (job.installer) { try { fs.unlinkSync(job.installer); } catch { } }
  P.ready = null; if (ok) P.latest = null;
  P.job = null; save();
  log(`hasil pembaruan: ${P.lastResult.status} — ${P.lastResult.message}`);
  if (['downloading', 'paused', 'verifying'].includes(st.state)) return;
  setState(ok ? 'success' : 'failed', ok ? {} : { error: P.lastResult.message, errorPhase: 'install' });
  if (!ok) st.state = 'failed';
}
let watchTimer = null;
function watchJob(maxMs = 300000) {
  const t0 = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const s = C.readJson(F.status);
      if (!P.job) return resolve();
      if (s && s.id === P.job.id && s.final) { finalize(s); return resolve(); }
      if (Date.now() - t0 > maxMs) { finalize(s && s.id === P.job.id ? { ...s, phase: app.getVersion() === P.job.to ? 'success' : 'failed', message: (s.message || '') + ' (helper tidak menyelesaikan laporan)' } : null); return resolve(); }
      watchTimer = setTimeout(tick, 1000);
    };
    tick();
  });
}
function startup() {
  load();
  const v = app.getVersion();
  if (P.job) {
    if (P.job.to === v) { try { C.writeJsonAtomic(F.launchOk, { version: v, pid: process.pid, at: new Date().toISOString() }); } catch { } }
    watchJob();
  }
  if (P.lastVersion !== v) { log(`versi aktif ${P.lastVersion || '-'} → ${v}`); P.lastVersion = v; save(); }
  // bersihkan unduhan yang tidak dipakai lagi
  try {
    const keep = new Set([P.ready && path.basename(P.ready.path), P.latest && P.latest.file.name, P.latest && P.latest.file.name + '.part', P.latest && P.latest.file.name + '.part.json'].filter(Boolean));
    for (const f of fs.readdirSync(F.downloads)) if (!keep.has(f)) fs.rmSync(path.join(F.downloads, f), { force: true, recursive: true });
  } catch { }
  if (P.ready && fs.existsSync(P.ready.path) && P.latest && C.compareVersions(P.ready.version, v) > 0) st.state = 'ready';
  else if (P.ready) { P.ready = null; save(); }
  if (P.latest && C.compareVersions(P.latest.version, v) <= 0) { P.latest = null; save(); }
  if (st.state === 'idle' && P.latest) st.state = fs.existsSync(path.join(F.downloads, P.latest.file.name + '.part')) ? 'paused' : 'available';
  if (st.state === 'paused') st.progress = partProgress(P.latest.file);
}

// ---------- uji end-to-end (CI) ----------
async function runSelftest() {
  const out = SELFTEST_DIR; fs.mkdirSync(out, { recursive: true });
  const write = (n, o) => C.writeJsonAtomic(path.join(out, n), { ...o, runningVersion: app.getVersion(), installDir: installDir() });
  quitFn = () => app.exit(0);
  try {
    if (P.job) await watchJob(400000);
    if (P.lastResult && !P.lastResult.reported) { write('result.json', P.lastResult); P.lastResult.reported = true; save(); return app.exit(0); }
    if (P.ready) { try { fs.unlinkSync(P.ready.path); } catch { } P.ready = null; save(); st.state = 'idle'; }
    await check();
    if (st.state !== 'available') { write('result.json', { status: st.state === 'up-to-date' ? 'no-update' : 'error', error: st.error }); return app.exit(st.state === 'up-to-date' ? 0 : 1); }
    let pausedAt = 0;
    progressHook = (got, total) => { if (!pausedAt && got >= total * 0.25) { pausedAt = got; pause(); } };
    await download();
    if (st.state !== 'paused') throw new Error('unduhan seharusnya dijeda, status: ' + st.state + ' ' + st.error);
    const partSize = partProgress(P.latest.file).transferred;
    progressHook = null;
    await new Promise(r => setTimeout(r, 1000));
    await download();
    if (st.state !== 'ready') throw new Error('paket tidak siap: ' + st.state + ' ' + st.error);
    write('download.json', { pausedAt, partSize, resumedFrom: lastStart && lastStart.resumedFrom, resumeStatus: lastStart && lastStart.status, verify: P.ready.verify });
    const r = await install();
    if (!r.ok) throw new Error(r.error);
  } catch (e) { write('result.json', { status: 'error', error: String((e && e.message) || e) }); app.exit(1); }
}

// ---------- inisialisasi ----------
function init({ quit } = {}) {
  if (inited) return; inited = true;
  quitFn = quit || null;
  startup();
  ipcMain.handle('upd:get', () => status());
  ipcMain.handle('upd:check', () => check());
  ipcMain.handle('upd:download', () => { download(); return status(); });
  ipcMain.handle('upd:pause', () => { pause(); return status(); });
  ipcMain.handle('upd:cancel', () => { cancel(); return status(); });
  ipcMain.handle('upd:install', () => install());
  ipcMain.handle('upd:manual', () => manualInstall());
  ipcMain.handle('upd:openLog', () => shell.openPath(fs.existsSync(F.log) ? F.log : D));
  ipcMain.handle('upd:later', () => { P.snoozeUntil = Date.now() + 24 * 3600 * 1000; save(); return status(); });
  ipcMain.handle('upd:set', (_e, o = {}) => { if ('autoCheck' in o) P.autoCheck = !!o.autoCheck; save(); return status(); });
  ipcMain.handle('upd:ack', () => { if (P.lastResult) { P.lastResult.reported = true; save(); } if (['success'].includes(st.state)) st.state = 'idle'; return status(); });
  if (!SELFTEST_DIR) {
    const auto = () => { if (P.autoCheck && (!P.lastCheck || Date.now() - Date.parse(P.lastCheck) > CHECK_EVERY - 60000) && ['idle', 'up-to-date', 'failed', 'available'].includes(st.state)) check({ quiet: true }); };
    setTimeout(auto, 25000);
    setInterval(auto, CHECK_EVERY).unref?.();
  }
}

module.exports = { init, runSelftest, selftestActive: !!SELFTEST_DIR, status, _paths: F, netRequest, psEnv };
