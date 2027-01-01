// Uji isolasi Pengolah Foto Udara (ODM) di aplikasi Electron sungguhan (Playwright _electron).
// Membuktikan MineGeo dan ODM tidak saling mengganggu: crash jendela foto / jendela utama, MineGeo dimatikan paksa,
// ODM mati di tengah / gagal, hentikan, tutup MineGeo saat ODM berjalan — lalu impor hasil ke jendela utama.
//
//   node tests/e2e/odm-isolation.mjs [--odm <folder ODM>] [--out <folder laporan>]
// Tanpa --odm memakai ODM tiruan (tests/e2e/fake-odm). Linux: jalankan lewat xvfb-run.
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { execFileSync } from 'child_process';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IS_WIN = process.platform === 'win32';
const FAKE = path.join(fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'mg-fakeodm-'))), 'fake-odm'); fs.cpSync(path.join(HERE, 'fake-odm'), FAKE, { recursive: true }); fs.rmSync(path.join(FAKE, 'fake-config.json'), { force: true });      // salinan sendiri: uji boleh berjalan bersamaan
process.on('exit', () => { try { fs.rmSync(path.dirname(FAKE), { recursive: true, force: true }); } catch { } });
const ODM = arg('--odm', FAKE);
const isFake = path.resolve(ODM) === path.resolve(FAKE);
const REAL_FULL = process.argv.includes('--full');   // ODM asli: jalankan setiap skenario sampai selesai (lama)
const INSTALL = process.argv.includes('--install');  // Windows: pasang ODM lewat tombol "Unduh & pasang" (unduhan resmi + SHA-256 + installer senyap)
if (IS_WIN && isFake) {
  // ODM tiruan di Windows: win32env.bat kosong + penanda lingkungan Python (python dari PATH yang dipakai)
  fs.writeFileSync(path.join(FAKE, 'win32env.bat'), '@echo off\r\n');
  fs.mkdirSync(path.join(FAKE, 'venv', 'Scripts'), { recursive: true });
  fs.writeFileSync(path.join(FAKE, 'venv', 'Scripts', 'python.exe'), '');
}
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-odm-'));
const OUT = arg('--out', path.join(T, 'laporan'));
fs.mkdirSync(OUT, { recursive: true });
const PHOTOS = arg('--photos', path.join(T, 'foto'));
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const results = [];
let failed = 0;
function ok(name, cond, note = '') { results.push({ name, ok: !!cond, note: String(note) }); if (!cond) failed++; console.log(`${cond ? 'LULUS' : 'GAGAL'}  ${name}${note ? '  — ' + note : ''}`); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, label, step = 300) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('waktu habis: ' + label); await sleep(step); } }
function fakeCfg(o) { if (isFake) fs.writeFileSync(path.join(FAKE, 'fake-config.json'), JSON.stringify(o)); }
function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

// ---------- lingkungan terisolasi ----------
const HOME = path.join(T, 'home');
const env = { ...process.env, MINEGEO_PG_HOME: path.join(T, 'pghome') };
if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); }
else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const appData = IS_WIN ? env.APPDATA : path.join(HOME, '.config');
// Windows: Electron mengambil userData dari Known Folder (bukan variabel APPDATA) → lisensi uji juga ditulis ke sana bila belum ada
if (IS_WIN) for (const n of ['MineGeo', 'minegeo']) { const d = path.join(os.homedir(), 'AppData', 'Roaming', n); if (!fs.existsSync(path.join(d, 'license.json'))) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'license.json'), JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() })); } }
for (const n of ['MineGeo', 'minegeo']) { fs.mkdirSync(path.join(appData, n), { recursive: true }); fs.writeFileSync(path.join(appData, n, 'license.json'), JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() })); }
const updDir = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater');
fs.mkdirSync(updDir, { recursive: true }); fs.writeFileSync(path.join(updDir, 'state.json'), JSON.stringify({ autoCheck: false }));
if (!fs.existsSync(PHOTOS)) execFileSync(IS_WIN ? 'python' : 'python3', [path.join(HERE, 'make-photos.py'), PHOTOS, '12'], { stdio: 'inherit' });
const RESULTS_ROOT = path.join(T, 'hasil');
fs.mkdirSync(RESULTS_ROOT, { recursive: true });

let app = null;
async function launch() {
  app = await electron.launch({ executablePath: ELECTRON, args: [...(IS_WIN ? [] : ['--no-sandbox']), ROOT], cwd: ROOT, env, timeout: 60000 });
  app.process().stderr.on('data', d => { const s = String(d); if (/Error|error/.test(s) && !/GPU|gpu|dbus|Fontconfig|ALSA|libva|viz|vaInit|ContextResult/.test(s)) process.stderr.write('[electron] ' + s); });
  const main = await until(async () => app.windows().find(w => /index\.html/.test(w.url())), 60000, 'jendela utama');
  await main.waitForFunction(() => window.__mg && window.mg && window.mg.pg, null, { timeout: 60000 });
  // Windows: profil dipakai bersama semua uji; bahasa Inggris dari uji sebelumnya bisa tertinggal → selalu mulai dalam bahasa Indonesia
  if (await main.evaluate(() => { const en = (localStorage.getItem('mg-lang') || 'id') !== 'id'; if (en) { localStorage.setItem('mg-lang', 'id'); setTimeout(() => location.reload(), 50); } return en; })) { await new Promise(r => setTimeout(r, 1500)); await main.waitForFunction(() => window.__mg && window.mg && window.mg.pg, null, { timeout: 60000 }); }
  // dialog sistem diganti jawaban otomatis (uji tanpa layar); semua dialog dicatat
  await app.evaluate(({ dialog }) => {
    globalThis.__dlg = []; globalThis.__dlgResp = globalThis.__dlgResp ?? 0;
    dialog.showMessageBox = async (w, o) => { const opt = o || w; globalThis.__dlg.push({ message: opt.message, detail: opt.detail, buttons: opt.buttons }); return { response: globalThis.__dlgResp, checkboxChecked: false }; };
  });
  return main;
}
const setDlg = (r) => app.evaluate((_e, r) => { globalThis.__dlgResp = r; globalThis.__dlg = []; }, r);
const dlgs = () => app.evaluate(() => globalThis.__dlg);
async function photoWin(main) {
  const w = app.windows().find(x => /photo\.html/.test(x.url()));
  if (w) return w;
  const p = app.waitForEvent('window', { predicate: (x) => /photo\.html/.test(x.url()), timeout: 30000 });
  await main.evaluate(() => window.__mg.run('odm'));
  const pw = await p; await pw.waitForFunction(() => window.__pg, null, { timeout: 30000 });
  return pw;
}
// panggil API Pengolah Foto Udara lewat jendela mana pun yang hidup (Playwright tidak menyambung ulang halaman yang crash)
const pgCall = (expr) => app.evaluate(({ BrowserWindow }, expr) => {
  const ws = BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && !w.webContents.isCrashed() && !w.webContents.isLoading());
  const w = ws.find(x => /photo\.html/.test(x.webContents.getURL())) || ws[0];
  return w.webContents.executeJavaScript(expr);
}, expr);
const get = () => pgCall('window.mg.pg.get()');
const proj = async (_pw, id) => (await get()).projects.find(p => p.id === id);
async function waitStatus(pw, id, st, ms = 60000) { return until(async () => { const p = await proj(pw, id); return p && (Array.isArray(st) ? st.includes(p.status) : p.status === st) ? p : null; }, ms, `status ${st}`); }
async function mainAlive(main) { const t0 = Date.now(); const v = await main.evaluate(() => new Promise(r => requestAnimationFrame(() => r(window.__mg.S.project.layers.length >= 0)))); return v && Date.now() - t0 < 5000; }
async function newProject(pw, name, extra = {}) {
  const r = await pgCall(`window.mg.pg.create(${JSON.stringify({ name, root: RESULTS_ROOT, photosDir: PHOTOS, opts: { preset: 'standar', dsm: true, dtm: true, threads: isFake ? 2 : Math.max(1, os.cpus().length - 1) }, ...extra })})`);
  if (!r.ok) throw new Error('buat proyek: ' + r.error);
  return r.id;
}
// ODM tiruan (atau --full): tunggu selesai. ODM asli: isolasi sudah terbukti → hentikan supaya uji tidak berjam-jam
async function finishOrStop(pw, id, label) {
  if (isFake || REAL_FULL) { if (label !== '-') ok(label, (await waitStatus(pw, id, 'selesai', isFake ? 120000 : 3 * 3600000)).status === 'selesai'); return; }
  const p = await proj(pw, id);
  if (label !== '-') ok(label + ' (ODM asli: masih berjalan → dihentikan)', ['berjalan', 'selesai'].includes(p.status), `${p.status} ${p.progress.pct} %`);
  if (p.status === 'berjalan') { await pgCall(`window.mg.pg.cancel(${JSON.stringify(id)})`); await waitStatus(pw, id, 'dibatalkan', 30000); }
}
const pidOf = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'minegeo-job', 'pid.json'), 'utf8')).pid; } catch { return null; } };
function killTree(pid) { if (IS_WIN) { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F']); } catch { } } else { try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { } } } }

try {
  // ===== 0. jendela foto & komponen ODM =====
  fakeCfg({ stage_sec: 0.3 });
  let main = await launch();
  let pw = await photoWin(main);
  ok('Jendela Pengolah Foto Udara terbuka sebagai proses renderer terpisah', (await app.evaluate(({ BrowserWindow }) => { const ws = BrowserWindow.getAllWindows(); return ws.length === 2 && ws[0].webContents.getOSProcessId() !== ws[1].webContents.getOSProcessId(); })));
  if (INSTALL) {
    const t0 = Date.now();
    const st = await pw.evaluate(() => window.mg.pg.odmInstall());
    if (st && st.ok === false) throw new Error('pasang ODM: ' + st.error);
    const fin = await until(async () => { const o = (await get()).odm; return (o.installed && o.testOut) || o.inst.state === 'failed' ? o : null; }, 75 * 60000, 'pasang ODM', 3000);
    const instOk = fin.installed && /ODM \d/.test(fin.testOut || '');
    ok('ODM diunduh dari rilis resmi, SHA-256 cocok, dipasang senyap tanpa admin & lolos uji', instOk, `${((Date.now() - t0) / 60000).toFixed(1)} mnt · ${fin.dir} · ${fin.testOut || fin.inst.error}`);
    if (!instOk) throw new Error('ODM gagal dipasang — skenario berikutnya dilewati');
  } else {
    const use = await pw.evaluate((d) => window.mg.pg.odmUse(d), ODM);
    ok('ODM dikenali & diuji (run.py --version)', use && use.installed && /ODM \d/.test(use.testOut || ''), use && (use.testOut || use.error || (use.inst && use.inst.error)));
  }

  // ===== 1. proses normal + impor ke jendela utama =====
  const p1 = await newProject(pw, 'Uji_Normal');
  const lat = [], t1 = Date.now();
  const s1 = await until(async () => {
    const t0 = Date.now(); await main.evaluate(() => new Promise(r => requestAnimationFrame(() => r(1)))); lat.push(Date.now() - t0);
    const p = await proj(pw, p1); if (!p) return null;
    if (['selesai', 'gagal'].includes(p.status)) return p;
    // ODM tidak pernah mulai / berhenti tanpa kode (mis. komponen tidak lengkap) → jangan menunggu berjam-jam
    if (!['menyiapkan', 'berjalan', 'belumsiap', 'siap'].includes(p.status) || (Date.now() - t1 > 180000 && ['belumsiap', 'siap'].includes(p.status))) return p;
    return null;
  }, isFake ? 90000 : 3 * 3600000, 'proyek 1 selesai', 2000);
  lat.sort((a, b) => a - b);
  const q = (f) => lat[Math.min(lat.length - 1, Math.floor(lat.length * f))];
  if (!isFake) console.log('log ODM (akhir):\n' + (s1.tail || []).slice(-25).join('\n'));
  if (!isFake) console.log('INFO laporan PDF ODM: ' + (s1.outputs.some(o => o.kind === 'report') ? 'dibuat' : 'TIDAK dibuat') + (s1.warn ? ' · ' + s1.warn : ''));
  ok('Jendela utama tetap responsif selama ODM memproses (jeda bingkai p95 < 1 dtk)', q(0.95) < 1000, `${lat.length} sampel · median ${q(0.5)} ms · p95 ${q(0.95)} ms · maks ${lat.at(-1)} ms · durasi ODM ${s1.startedAt ? ((Date.now() - Date.parse(s1.startedAt)) / 60000).toFixed(1) + ' mnt' : '?'}`);
  ok('Proses normal selesai (foto disiapkan → ODM → hasil)', s1.status === 'selesai' && s1.outputs.some(o => o.kind === 'ortho') && s1.outputs.some(o => o.kind === 'dsm'), s1.outputs.map(o => o.kind).join(',') + (s1.warn ? ' · ' + s1.warn : ''));
  ok('Progres 100 % & semua tahap tercatat selesai', s1.progress.pct === 100 && s1.progress.done.includes('odm_orthophoto'));
  ok('Foto disiapkan dengan hard link (tanpa salinan ganda) bila satu drive', fs.readdirSync(path.join(s1.dir, 'images')).length === fs.readdirSync(PHOTOS).filter(f => /\.(jpe?g|tiff?)$/i.test(f)).length);
  // impor DSM lewat tombol di jendela foto
  await pw.evaluate((id) => window.__pg.sel(id), p1);
  const nD0 = await main.evaluate(() => window.__mg.S.project.dtms.length);
  await pw.click('[data-a="imp-dem"][data-kind="dsm"]');
  await until(() => main.evaluate((n) => window.__mg.S.project.dtms.length > n, nD0), 30000, 'DTM masuk');
  const dt = await main.evaluate(() => { const d = window.__mg.S.project.dtms.at(-1); return { name: d.name, n: d.pts.length, t: d.tris.length / 3, p: d.pts[Math.floor(d.pts.length / 2)], arr: Array.isArray(d.tris) }; });
  const X0 = 277412.986 - 30, Y0 = 9944701.051 + 65;   // = fake-odm/run.py
  const zf = (x, y) => 100 + 2 * Math.sin((x - X0) / 9) + 0.01 * (y - Y0);
  ok('DSM masuk ke jendela utama sebagai DTM (Z sesuai raster)', dt.n > 100 && dt.t > 100 && dt.arr && (!isFake || Math.abs(dt.p[2] - zf(dt.p[0], dt.p[1])) < 1e-3), `${dt.name}: ${dt.n} titik, ${dt.t} segitiga`);
  const undoOk = await main.evaluate(() => { window.__mg.run('undo'); return window.__mg.S.project.dtms.length; });
  ok('Impor DTM bisa di-undo di jendela utama', undoOk === nD0);
  await main.evaluate(() => window.__mg.run('redo'));
  // impor ortofoto: dialog "Citra" muncul di jendela utama → OK
  const nI0 = await main.evaluate(() => window.__mg.S.images.length);
  await pw.click('[data-a="imp-ortho"]');
  await main.waitForSelector('.modal-back .btn.primary', { timeout: 30000 });
  await main.click('.modal-back .btn.primary');
  await until(() => main.evaluate((n) => window.__mg.S.images.length > n, nI0), 30000, 'ortofoto masuk');
  const im = await main.evaluate(() => { const i = window.__mg.S.images.at(-1); return { georef: i.georef, a: i.affine, name: i.name }; });
  ok('Ortofoto masuk ke jendela utama bergeoreferensi GeoTIFF', im.georef === 'geotiff' && (!isFake || Math.abs(im.a[0] - X0) < 1e-6), im.name);

  // tracks.csv OpenSfM: teks v0–v2 (tab) atau biner v102 (cabang OpenSfM ODM 3.6: per pengamatan uint16 panjang foto, uint16 panjang id jejak,
  // nama foto, id jejak, lalu struct 20 bita {int32 fitur, float32 x, y, skala, uint8 r, g, b, 1 bita pengisi}) → baris [foto, jejak, fitur, x, y]
  function readTracks(buf) {
    const nl = buf.indexOf(10), head = buf.subarray(0, nl < 0 ? 0 : nl).toString('latin1').trim(), m = /^OPENSFM_TRACKS_VERSION_v(\d+)/.exec(head), ver = m ? +m[1] : 0;
    const rows = [];
    if (ver >= 100) {
      let o = nl + 1;
      while (o + 4 <= buf.length) {
        const li = buf.readUInt16LE(o), lt = buf.readUInt16LE(o + 2); o += 4;
        if (o + li + lt + 20 > buf.length) break;
        const img = buf.toString('utf8', o, o + li), tid = buf.toString('utf8', o + li, o + li + lt); o += li + lt;
        rows.push([img, tid, buf.readInt32LE(o), buf.readFloatLE(o + 4), buf.readFloatLE(o + 8)]); o += 20;
      }
    } else {
      for (const line of buf.toString('utf8').split(/\r?\n/)) { const c = line.split('\t'); if (c.length < 5 || /^OPENSFM/.test(c[0])) continue; rows.push([c[0], c[1], +c[2], +c[3], +c[4]]); }
    }
    return { rows, ver };
  }
  // ===== 1a (ODM asli). ketelitian penanda GCP: triangulasi dari pengamatan foto sungguhan (opensfm/tracks.csv) vs titik 3D OpenSfM =====
  if (!isFake && s1.status === 'selesai') {
    try {
      const OCm = require(path.join(ROOT, 'photogram', 'odmcore.js'));
      const od = path.join(s1.dir, 'opensfm');
      const rj = JSON.parse(fs.readFileSync(path.join(od, fs.existsSync(path.join(od, 'reconstruction.topocentric.json')) ? 'reconstruction.topocentric.json' : 'reconstruction.json'), 'utf8'));
      const rec = OCm.parseReconstruction(rj, { maxPts: 1 });
      const pts = {}; for (const r of rj) Object.assign(pts, r.points || {});
      const obs = new Map(), pe = [], { rows: lines, ver } = readTracks(fs.readFileSync(path.join(od, 'tracks.csv')));
      let nL = 0, nSP = 0, nIn = 0;
      for (const c of lines) {
        nL++;
        const s = rec.shots[c[0]], P = pts[c[1]]; if (!s || !P) continue;
        nSP++;
        const cam = rec.cameras[s.cam], S = Math.max(cam.width, cam.height);
        const px = [+c[3] * S + cam.width / 2 - 0.5, +c[4] * S + cam.height / 2 - 0.5];
        const q = OCm.projectPoint(P.coordinates, s, cam), e = q ? Math.hypot(q[0] - px[0], q[1] - px[1]) : Infinity;
        if (pe.length < 20000) pe.push(e);
        if (!(e <= 4)) continue;   // pengamatan inlier OpenSfM
        nIn++;
        if (!obs.has(c[1])) obs.set(c[1], {}); obs.get(c[1])[c[0]] = px;
      }
      pe.sort((a, b) => a - b);
      console.log(`INFO tracks.csv ODM asli: ${lines.length} baris · ${nL} pengamatan · ${nSP} cocok foto & titik (${Object.keys(rec.shots).length} foto, ${Object.keys(pts).length} titik) · versi ${ver} · inlier ≤ 4 px ${nIn} · galat proyeksi median ${pe.length ? pe[pe.length >> 1].toFixed(3) : '-'} px · kamera ${JSON.stringify(Object.values(rec.cameras)[0])} · contoh ${JSON.stringify(lines.slice(0, 2))} · kunci foto ${JSON.stringify(Object.keys(rec.shots).slice(0, 2))} · kunci titik ${JSON.stringify(Object.keys(pts).slice(0, 2))}`);
      const tracks = [...obs.entries()].filter(([, m]) => Object.keys(m).length >= 3).slice(0, 400);
      const dd = [], rr = [], camT = new Set(Object.values(rec.cameras).map(c => c.projection_type));
      for (const [id, m] of tracks) { const ms = OCm.markerSolve(m, rec.shots, rec.cameras); if (!ms) continue; const P = pts[id].coordinates; dd.push(Math.hypot(ms.X[0] - P[0], ms.X[1] - P[1], ms.X[2] - P[2])); rr.push(ms.rms); }
      dd.sort((a, b) => a - b); rr.sort((a, b) => a - b);
      const qq = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
      ok('ODM asli: posisi penanda dari penandaan di ≥ 3 foto (sinar + galat reproyeksi minimum) = titik 3D OpenSfM (median < 2 cm, p90 < 10 cm)', dd.length >= 50 && qq(dd, 0.5) < 0.02 && qq(dd, 0.9) < 0.10, `${dd.length} titik · kamera ${[...camT].join(',')} · selisih median ${(qq(dd, 0.5) * 100).toFixed(2)} cm, p90 ${(qq(dd, 0.9) * 100).toFixed(2)} cm · galat reproyeksi median ${rr.length ? qq(rr, 0.5).toFixed(2) : '-'} px · ${tracks.length} jejak ≥ 3 foto`);
      // perkiraan dari EXIF (sebelum diselaraskan) dibanding proyeksi kamera hasil penyelarasan — informasi (bergantung GPS / gimbal foto)
      const { readExif } = await import(pathToFileURL(path.join(ROOT, 'src', 'js', 'camera.js')).href);
      const ref = rec.ref, dpx = [];
      for (const [nm, s] of Object.entries(rec.shots).slice(0, 12)) {
        const e = readExif(fs.readFileSync(path.join(s1.dir, 'images', nm)).subarray(0, 196608));
        const yaw = isFinite(e.GimbalYawDegree) ? e.GimbalYawDegree : e.FlightYawDegree; if (!isFinite(yaw) || !isFinite(e.lat) || !e.focal35) continue;
        const k = OCm.exifCamera({ c: OCm.llaToEnu(e.lat, e.lon, isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt, ref), yaw, pitch: isFinite(e.GimbalPitchDegree) ? e.GimbalPitchDegree : -90, roll: e.GimbalRollDegree || 0, w: e.w || rec.cameras[s.cam].width, h: e.h || rec.cameras[s.cam].height, f35: e.focal35 });
        for (const [id] of tracks.slice(0, 60)) { const a = OCm.projectPoint(pts[id].coordinates, s, rec.cameras[s.cam]), b = OCm.projectPoint(pts[id].coordinates, k, k.cam); if (a && a[2] && b) dpx.push(Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(rec.cameras[s.cam].width, 1)); }
      }
      dpx.sort((a, b) => a - b);
      console.log('INFO perkiraan EXIF vs kamera selaras (ODM asli): ' + (dpx.length ? `median ${(qq(dpx, 0.5) * 100).toFixed(1)} % lebar foto (${dpx.length} pasang)` : 'foto tanpa arah gimbal / fokus 35 mm — tidak dibandingkan'));
    } catch (e) { ok('ODM asli: uji ketelitian penanda dari tracks.csv berjalan', false, e && e.stack || e); }
    // identifikasi Z di tab Ortho pada DSM asli ODM (GeoTIFF ubin + kompresi + overview) = nilai piksel yang dibaca langsung
    try {
      await pw.evaluate((id) => window.__pg.sel(id), p1);
      await until(() => pw.evaluate(() => !!(window.__pg.ws && window.__pg.ws.debug().photos)), 30000, 'ruang kerja ODM asli');
      await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
      await until(() => pw.evaluate(() => window.__pg.ws.debug().dem.dsm), 120000, 'DSM ODM asli', 1000);
      const { fromArrayBuffer } = await import('geotiff');
      const b = fs.readFileSync(path.join(s1.dir, 'odm_dem', 'dsm.tif')); const t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); const im = await t.getImage();
      const o = im.getOrigin(), r = im.getResolution(), nd = im.getGDALNoData();
      const res = [];
      for (const [fx, fy] of [[0.5, 0.5], [0.37, 0.61], [0.62, 0.42]]) {
        const i = Math.floor(im.getWidth() * fx), j = Math.floor(im.getHeight() * fy);
        const [v] = await im.readRasters({ window: [i, j, i + 1, j + 1] }); const z = v[0]; if (!isFinite(z) || z === nd || z < -9000) continue;
        const E = o[0] + (i + 0.5) * r[0], N = o[1] + (j + 0.5) * r[1];
        await pw.evaluate((u) => window.__pg.ws.identify({ utm: u }), [E, N]);
        const pin = await until(async () => { const p = (await pw.evaluate(() => window.__pg.ws.debug())).pin; return p && p.exact ? p : null; }, 30000, 'identifikasi ODM asli');
        res.push([z, pin.zDsm]);
      }
      ok('ODM asli: identifikasi Z DSM di pusat piksel = nilai piksel GeoTIFF ODM (< 1 mm)', res.length >= 2 && res.every(([a, c]) => Math.abs(a - c) < 1e-3), res.map(([a, c]) => `${a.toFixed(3)}/${c == null ? '–' : c.toFixed(3)}`).join(' · '));
    } catch (e) { ok('ODM asli: uji identifikasi DSM berjalan', false, e && e.stack || e); }
  }

  // ===== 1b. ruang kerja proyek (tampilan ala Agisoft: Model / Ortho / Foto, foto, Referensi, GCP) =====
  if (isFake) {
    await pw.evaluate((id) => window.__pg.sel(id), p1);
    const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
    const d0 = await until(async () => { const d = await wsd(); return d && d.photos && d.analyzed === d.photos && d.thumbs >= d.photos && d.aligned > 0 ? d : null; }, 90000, 'ruang kerja: foto dianalisis', 1000);
    ok('Ruang kerja: semua foto dibaca, dinilai ketajamannya & diberi thumbnail', d0.photos === 12 && d0.analyzed === 12 && d0.thumbs >= 12, `${d0.analyzed}/${d0.photos} dinilai · ${d0.thumbs} thumbnail`);
    const qs = Object.entries(d0.q);
    ok('Foto buram dikenali (DJI_0006 < 0,5; foto lain ≥ 0,5)', d0.q['DJI_0006.JPG'] < 0.5 && qs.filter(([k]) => k !== 'DJI_0006.JPG').every(([, v]) => v >= 0.5), qs.map(([k, v]) => k.slice(4, 8) + ':' + v.toFixed(2)).join(' '));
    ok('Hasil penyelarasan OpenSfM tampil (11 kamera selaras, 1 tidak selaras, 4000 titik ikat)', d0.aligned === 11 && d0.sparse === 4000, `${d0.aligned} selaras · ${d0.sparse} titik`);
    await pw.evaluate(() => window.__pg.ws.setCTab('model'));
    const d1 = await until(async () => { const d = await wsd(); return d && d.dense ? d : null; }, 30000, 'awan titik rapat');
    const m = d1.denseMean || [NaN, NaN, NaN];
    ok('Awan titik rapat (UTM − offset ODM 3.x) dimuat & dipindah ke sistem model (ENU)', d1.dense === 30300 && Math.abs(m[0] - 30) < 2 && Math.abs(m[1] - 20) < 2 && Math.abs(m[2]) < 3, `${d1.dense} titik · rata-rata ${m.map(v => v.toFixed(2)).join(', ')}`);
    await sleep(800);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-model.png') });
    await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
    await until(async () => { const d = await wsd(); return d && d.layers.ortho; }, 30000, 'lapisan ortofoto');
    await sleep(500);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-ortho.png') });
    ok('Ortofoto tampil di tab Ortho bersama posisi foto', true);
    // nonaktifkan / aktifkan foto (dipindah ke images-nonaktif, proyek ditandai perlu diproses ulang)
    const r0 = await pw.evaluate(() => window.__pg.ws.enable(['DJI_0006.JPG'], false));
    await until(async () => (await wsd()).on === 11, 10000, 'foto nonaktif');
    const offOk = fs.existsSync(path.join(s1.dir, 'images-nonaktif', 'DJI_0006.JPG')) && !fs.existsSync(path.join(s1.dir, 'images', 'DJI_0006.JPG'));
    const wsg = await pgCall(`window.mg.pg.wsGet(${JSON.stringify(p1)})`);
    ok('Foto buram dinonaktifkan → dipindah ke images-nonaktif & proyek ditandai perlu diproses ulang', offOk && wsg.dirty === true, JSON.stringify(r0 || ''));
    await pw.evaluate(() => window.__pg.ws.enable(['DJI_0006.JPG'], true));
    await until(async () => (await wsd()).on === 12, 10000, 'foto aktif lagi');
    // GCP: impor koordinat (UTM 51S) → tandai di foto → gcp_list.txt
    const ref = JSON.parse(fs.readFileSync(path.join(PHOTOS, '..', 'gcp-ref.json'), 'utf8'));
    const { latLonToUTM } = await import(pathToFileURL(path.join(ROOT, 'src', 'js', 'io.js')).href);
    const csv = path.join(T, 'gcp-koordinat.csv');
    fs.writeFileSync(csv, 'Nama,X,Y,Z\n' + ref.map(g => { const u = latLonToUTM(g.lat, g.lon, 51); return `${g.name},${u[0].toFixed(3)},${u[1].toFixed(3)},${g.z}`; }).join('\n') + '\n');
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, csv);
    await pw.click('[data-w="btab"][data-t="ref"]');
    await pw.click('[data-w="gcpimp"]');
    await pw.waitForSelector('#gcpCrsIn', { timeout: 10000 });
    const crsDef = await pw.inputValue('#gcpCrsIn');
    await pw.click('.modal-back .btn.primary');
    const d2 = await until(async () => { const d = await wsd(); return d.gcp && d.gcp.points.length === 4 ? d : null; }, 10000, 'GCP diimpor');
    ok('Koordinat GCP (CSV tanpa sistem koordinat) diimpor; sistem koordinat diusulkan dari foto', d2.gcp.crs === 'WGS84 UTM 51S' && crsDef === 'WGS84 UTM 51S', `${d2.gcp.points.length} titik · ${d2.gcp.crs}`);
    // perkiraan posisi GCP1 di DJI_0007 (pusat foto e 40 n 20; GCP1 e 35 n 15 → piksel ±(240, 320))
    await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP1', false));
    await pw.evaluate(() => window.__pg.ws.openPhoto('DJI_0007.JPG'));
    const e1 = (await wsd()).gcpEst.find(e => e.name === 'GCP1');
    ok('Perkiraan posisi GCP di foto (proyeksi kamera hasil penyelarasan) dekat target sebenarnya (< 15 px)', e1 && Math.hypot(e1.xy[0] - 240, e1.xy[1] - 320) < 15, e1 ? e1.xy.map(v => v.toFixed(1)).join(', ') : 'tidak ada');
    // tandai 3 GCP masing-masing di 3 foto (pada posisi target sebenarnya di foto)
    const truePx = (g, i) => [(g.e - ((i % 4) * 20 - 20)) / 40 * 640, (((Math.floor(i / 4)) * 20 + 15) - g.n) / 30 * 480];
    const inside = (xy) => xy[0] > 20 && xy[0] < 620 && xy[1] > 20 && xy[1] < 460;
    let nMark = 0;
    for (const g of ref.slice(0, 3)) {
      await pw.evaluate((n) => window.__pg.ws.setGcpAct(n, false), g.name);
      const L = [...Array(12).keys()].filter(i => i !== 11 && inside(truePx(g, i))).slice(0, 3);
      for (const i of L) {
        const nm = `DJI_${String(i + 1).padStart(4, '0')}.JPG`;
        await pw.evaluate((n) => window.__pg.ws.openPhoto(n), nm);
        await pw.evaluate((xy) => window.__pg.ws.placeMark(xy), truePx(g, i)); nMark++;
      }
    }
    await sleep(1200);
    await pw.click('[data-w="btab"][data-t="photos"]');
    await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP1', false));
    await pw.evaluate(() => window.__pg.ws.openPhoto('DJI_0007.JPG'));
    await sleep(600);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-foto-gcp.png') });
    // GCP4 belum ditandai: perkiraan posisinya tampil (lingkaran biru) di foto yang memuatnya
    await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP4', true));
    await sleep(800);
    const e4 = await wsd();
    ok('GCP belum ditandai → foto yang memuatnya dibuka otomatis dengan perkiraan posisi', e4.cur && e4.gcpEst.some(e => e.name === 'GCP4'), e4.cur);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-foto-perkiraan.png') });
    const gl = fs.existsSync(path.join(s1.dir, 'gcp_list.txt')) ? fs.readFileSync(path.join(s1.dir, 'gcp_list.txt'), 'utf8').trim().split(/\r?\n/) : [];
    ok('Penanda GCP disimpan ke gcp_list.txt (baris 1 sistem koordinat, satu baris per penanda)', gl[0] === 'WGS84 UTM 51S' && gl.length === 1 + nMark && nMark >= 4, `${nMark} penanda · ${gl.length} baris`);
    const job = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8'));
    ok('Proses berikutnya memakai GCP (--gcp gcp_list.txt di argumen ODM)', JSON.stringify(job.args || []).includes('gcp_list.txt'), (job.args || []).filter(a => /gcp/.test(a)).join(' '));
    await pw.click('[data-w="btab"][data-t="ref"]');
    await sleep(400);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-referensi.png') });
    // ===== 1b2. penanda GCP ala Metashape: galat penanda, seret penanda / perkiraan, menu klik kanan, identifikasi, putar, 3D =====
    {
      const OCm = require(path.join(ROOT, 'photogram', 'odmcore.js'));
      const recT = JSON.parse(fs.readFileSync(path.join(s1.dir, 'opensfm', 'reconstruction.topocentric.json'), 'utf8'));
      const rec = OCm.parseReconstruction(recT, { ref: JSON.parse(fs.readFileSync(path.join(s1.dir, 'opensfm', 'reference_lla.json'), 'utf8')) });
      const two = (d) => d.gcp.points.filter(g => Object.keys(d.gcp.marks[g.name] || {}).length >= 2);
      const dm = await until(async () => { const d = await wsd(); return d.mErr && two(d).length >= 2 && two(d).every(g => d.mErr[g.name]) ? d : null; }, 15000, 'galat penanda');
      let worst = 0; const inf = [];
      for (const g of two(dm)) {
        const ms = OCm.markerSolve(dm.gcp.marks[g.name], rec.shots, rec.cameras), l = OCm.enuToLla(...ms.X, rec.ref), u = latLonToUTM(l[0], l[1], 51), e = dm.mErr[g.name];
        worst = Math.max(worst, Math.abs(e.est[0] - u[0]), Math.abs(e.est[1] - u[1]), Math.abs(e.est[2] - l[2]), Math.abs(e.d[0] - (u[0] - g.x)), Math.abs(e.d[2] - (l[2] - g.z)), Math.abs(e.px - ms.rms) / 100);
        inf.push(`${g.name}: ${e.d.map(v => v.toFixed(3)).join('/')} m · ${e.px.toFixed(2)} px`);
      }
      ok('Galat penanda GCP (X / Y / Z m & px, ala Metashape) = triangulasi independen di Node (< 1 mm); galat wajar untuk kamera tiruan ±0,3 m & basis 20 m (< 1,5 m)', worst < 1e-3 && two(dm).every(g => dm.mErr[g.name].tot < 1.5 && dm.mErr[g.name].n === Object.keys(dm.gcp.marks[g.name]).length), `selisih maks ${worst.toExponential(1)} · ` + inf.join(' · '));
      const rtab = await pw.evaluate(() => { const t = document.querySelector('#wsBBody .ws-gcp'); return t ? [...t.querySelectorAll('th')].map(x => x.textContent).join('|') + ' || ' + document.querySelector('#wsBBody .ws-refc:nth-child(2) h4').textContent : ''; });
      ok('Tabel Penanda: kolom Galat X / Y / Z / (m) / (px) + RMSE titik kontrol', /Galat \(px\)/.test(rtab) && /RMSE titik kontrol/.test(rtab), rtab.slice(-160));
      // seret bendera penanda (klik kiri tahan) → posisi pindah sebesar geseran / skala; gcp_list.txt diperbarui
      const pc = async () => pw.evaluate(() => { const r = document.querySelector('.ws-pane[data-pane="photo"] canvas').getBoundingClientRect(); return { x: r.left, y: r.top }; });
      const g1p = Object.keys(dm.gcp.marks.GCP1)[0];
      await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP1', false));
      await pw.evaluate((n) => window.__pg.ws.openPhoto(n), g1p);
      await sleep(500);
      let d = await wsd(); const T = d.photoT, m0 = d.gcp.marks.GCP1[g1p], o = await pc();
      const sx = o.x + m0[0] * T.s + T.ox, sy = o.y + m0[1] * T.s + T.oy;
      await pw.mouse.move(sx, sy); await pw.mouse.down(); await pw.mouse.move(sx + 12, sy + 6, { steps: 4 }); await pw.mouse.move(sx + 30, sy + 20, { steps: 4 }); await pw.mouse.up();
      d = await wsd(); const m1 = d.gcp.marks.GCP1[g1p];
      ok('Penanda GCP diseret di foto → pindah tepat sebesar geseran (0,01 px), koordinat GCP tidak berubah', Math.abs(m1[0] - (m0[0] + 30 / T.s)) < 0.02 && Math.abs(m1[1] - (m0[1] + 20 / T.s)) < 0.02 && d.gcp.points[0].x === dm.gcp.points[0].x && d.gcp.points[0].z === dm.gcp.points[0].z, `${m0} → ${m1}`);
      await sleep(900);
      const gl3 = fs.readFileSync(path.join(s1.dir, 'gcp_list.txt'), 'utf8');
      ok('Posisi penanda hasil seret tersimpan di gcp_list.txt', gl3.includes(`${m1[0]} ${m1[1]} ${g1p} GCP1`), gl3.split('\n').find(l => l.includes(g1p) && l.includes('GCP1')));
      // kembalikan (tetap lewat seret)
      await pw.mouse.move(sx + 30, sy + 20); await pw.mouse.down(); await pw.mouse.move(sx + 10, sy + 5, { steps: 4 }); await pw.mouse.move(sx, sy, { steps: 4 }); await pw.mouse.up();
      d = await wsd();
      ok('Seret balik → kembali ke posisi semula', Math.hypot(d.gcp.marks.GCP1[g1p][0] - m0[0], d.gcp.marks.GCP1[g1p][1] - m0[1]) < 0.05);
      // seret lingkaran perkiraan GCP4 (biru) → menjadi penanda terpasang
      await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP4', true));
      await sleep(700);
      d = await wsd(); const ph4 = d.cur, e4b = d.est.find(e => e.name === 'GCP4');
      const n4 = Object.keys((d.gcp.marks.GCP4 || {})).length, o4 = await pc(), T4 = d.photoT;
      const ex4 = o4.x + e4b.xy[0] * T4.s + T4.ox, ey4 = o4.y + e4b.xy[1] * T4.s + T4.oy;
      await pw.mouse.move(ex4 + 8, ey4); await pw.mouse.down(); await pw.mouse.move(ex4 + 14, ey4 + 4, { steps: 4 }); await pw.mouse.move(ex4 + 18, ey4 + 6, { steps: 3 }); await pw.mouse.up();
      d = await wsd(); const mk4 = (d.gcp.marks.GCP4 || {})[ph4];
      ok('Lingkaran perkiraan diseret → menjadi penanda GCP di foto itu (seperti bendera biru Metashape)', mk4 && Object.keys(d.gcp.marks.GCP4).length === n4 + 1 && Math.abs(mk4[0] - (e4b.xy[0] + 10 / T4.s)) < 0.05 && Math.abs(mk4[1] - (e4b.xy[1] + 6 / T4.s)) < 0.05, `${ph4}: ${e4b.xy.map(v => v.toFixed(2))} → ${mk4}`);
      // menu klik kanan: "GCP baru di sini" di target GCP4 pada DJI_0001 → koordinat perkiraan dari sinar × DSM
      await pw.evaluate(() => window.__pg.ws.openPhoto('DJI_0001.JPG'));
      await sleep(500);
      d = await wsd(); const T1 = d.photoT, o1 = await pc(), g4 = ref[3], px4 = truePx(g4, 0);
      await pw.mouse.click(o1.x + px4[0] * T1.s + T1.ox, o1.y + px4[1] * T1.s + T1.oy, { button: 'right' });
      await pw.waitForSelector('.ctxmenu', { timeout: 5000 });
      const menu = await pw.evaluate(() => [...document.querySelectorAll('.ctxmenu .dd-item span:first-child, .ctxmenu .dd-head')].map(x => x.textContent));
      await pw.evaluate(() => [...document.querySelectorAll('.ctxmenu .dd-item')].find(b => /GCP baru di sini/.test(b.textContent)).click());
      d = await until(async () => { const q = await wsd(); return q.gcp.points.length === 5 ? q : null; }, 5000, 'GCP baru');
      const g5 = d.gcp.points[4], u4 = latLonToUTM(g4.lat, g4.lon, 51);
      ok('Klik kanan di foto: menu Pasang penanda (setiap GCP) & GCP baru di sini', menu.includes('GCP1') && menu.some(t => /GCP baru di sini/.test(t)) && menu.some(t => /Pasang penanda di sini/.test(t)), menu.join(' | '));
      ok('GCP baru dari klik kanan: koordinat awal = perpotongan sinar foto dengan DSM (± 1,5 m dari target; Z = DSM di titik itu) & penanda terpasang', g5.name === 'GCP5' && Math.hypot(g5.x - u4[0], g5.y - u4[1]) < 1.5 && Math.abs(g5.z - zf(g5.x, g5.y)) < 0.05 && d.gcp.marks.GCP5 && d.gcp.marks.GCP5['DJI_0001.JPG'], `${g5.x}, ${g5.y}, ${g5.z} · target ${u4[0].toFixed(3)}, ${u4[1].toFixed(3)}`);
      await pw.evaluate(() => window.__pg.ws.removeGcp('GCP5'));
      await until(async () => (await wsd()).gcp.points.length === 4, 5000, 'GCP5 dihapus');
      // tab Ortho: putar 30°, klik → identifikasi E / N / Z DSM / DTM dari resolusi penuh
      await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
      await until(async () => { const q = await wsd(); return q.layers.ortho && q.dem.dsm && q.dem.dtm ? q : null; }, 20000, 'DEM siap');
      await pw.click('[data-w="rotr"]'); await pw.click('[data-w="rotr"]');
      await sleep(300);
      d = await wsd();
      const P = [277412.986 + 10.3, 9944701.051 + 9.7], To = d.orthoT, oo = await pw.evaluate(() => { const r = document.querySelector('.ws-pane[data-pane="ortho"] canvas').getBoundingClientRect(); return { x: r.left, y: r.top }; });
      const a = P[0] * To.s, b = -P[1] * To.s, cx = oo.x + a * Math.cos(To.r) - b * Math.sin(To.r) + To.ox, cy = oo.y + a * Math.sin(To.r) + b * Math.cos(To.r) + To.oy;
      await pw.mouse.click(cx, cy);
      const pin = (await until(async () => { const q = await wsd(); return q.pin && q.pin.exact ? q : null; }, 10000, 'identifikasi')).pin;
      ok('Ortho diputar 30° (tombol ⟳ 2×) → klik peta tetap tepat di koordinat dunia (± 1 piksel layar)', Math.abs(d.rot - 30) < 1e-6 && Math.hypot(pin.E - P[0], pin.N - P[1]) < 1.5 / To.s, `rot ${d.rot.toFixed(1)}° · E ${pin.E.toFixed(3)} N ${pin.N.toFixed(3)} · harapan ${P.map(v => v.toFixed(3))}`);
      ok('Identifikasi titik: Z DSM resolusi penuh = permukaan sebenarnya (< 3 mm), Z DTM = DSM − 1 m', Math.abs(pin.zDsm - zf(pin.E, pin.N)) < 0.003 && Math.abs(pin.zDtm - (pin.zDsm - 1)) < 0.003, `DSM ${pin.zDsm.toFixed(4)} · harapan ${zf(pin.E, pin.N).toFixed(4)} · DTM ${pin.zDtm.toFixed(4)}`);
      const card = await pw.evaluate(() => document.getElementById('wsPin').textContent);
      ok('Kartu identifikasi tampil (E, N, lintang/bujur, Z DSM, Z DTM)', /Identifikasi titik/.test(card) && /Z DSM/.test(card) && /Lintang/.test(card), card.slice(0, 120));
      await sleep(300);
      await pw.screenshot({ path: path.join(OUT, 'ortho-putar-identifikasi.png') });
      // skala (kanan-bawah) & koordinat kursor (kiri-bawah) tidak saling menutupi
      await pw.mouse.move(cx + 3, cy + 3);
      const ov = await pw.evaluate(() => { const i = document.getElementById('wsInfo').getBoundingClientRect(), c = document.querySelector('.ws-pane[data-pane="ortho"] canvas').getBoundingClientRect(); return { infoR: i.right - c.left, infoT: i.top - c.top, w: c.width, h: c.height, txt: document.getElementById('wsInfo').textContent }; });
      const m120 = 120 / To.s, nl = (v) => { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; }, barL = ov.w - nl(m120) * To.s - 66;
      ok('Skala di kanan-bawah tidak menutupi koordinat kursor di kiri-bawah', ov.infoR < barL && /Z DSM/.test(ov.txt), `koordinat s.d. x=${ov.infoR.toFixed(0)} · skala mulai x≈${barL.toFixed(0)} · "${ov.txt}"`);
      await pw.click('[data-w="north"]');
      ok('Tombol "Utara ↑" mengembalikan arah utara', Math.abs((await wsd()).rot) < 1e-9);
      // tab Model: permukaan DSM bertekstur ortofoto + klik → koordinat & ketinggian
      await pw.evaluate(() => window.__pg.ws.setCTab('model'));
      await pw.selectOption('[data-w="surf"]', 'dsm');
      d = await until(async () => { const q = await wsd(); return q.surf && q.surf.tex ? q : null; }, 20000, 'permukaan 3D');
      ok('Model 3D: permukaan DSM bertekstur ortofoto', d.surf.tris > 50000, `${d.surf.tris} segitiga`);
      await pw.uncheck('[data-w="show"][data-k="cams"]');
      await pw.click('[data-w="top"]'); await sleep(400);
      const mc = await pw.evaluate(() => { const r = document.querySelector('.ws-pane[data-pane="model"] canvas').getBoundingClientRect(); return { x: r.left + r.width / 2 + 37, y: r.top + r.height / 2 + 23 }; });
      await pw.mouse.click(mc.x, mc.y);
      const pm = (await until(async () => { const q = await wsd(); return q.pin && q.pin.exact && q.pin.zPt != null && q.pin.kind ? q : null; }, 10000, 'identifikasi 3D')).pin;
      ok('Model 3D: klik permukaan / awan titik → E, N, Z (Z = permukaan sebenarnya ± 5 cm, = DSM di titik itu ± 5 cm)', Math.abs(pm.zPt - zf(pm.E, pm.N)) < 0.05 && Math.abs(pm.zPt - pm.zDsm) < 0.05, `${pm.kind}: E ${pm.E.toFixed(3)} N ${pm.N.toFixed(3)} Z ${pm.zPt.toFixed(3)} · DSM ${pm.zDsm.toFixed(3)} · harapan ${zf(pm.E, pm.N).toFixed(3)}`);
      await sleep(300);
      await pw.screenshot({ path: path.join(OUT, 'model-permukaan-identifikasi.png') });
      await pw.check('[data-w="show"][data-k="cams"]');
      // tabel kamera: koordinat UTM & tinggi kamera di atas DSM
      await pw.click('[data-w="btab"][data-t="ref"]');
      d = await until(async () => { const q = await wsd(); return q.dem.dsm ? q : null; }, 10000, 'DSM tabel');
      await sleep(400);
      const row = await pw.evaluate(() => { const t = document.querySelector('#wsBBody .ws-tbl'); const th = [...t.querySelectorAll('thead th')].map(x => x.textContent); const tr = t.querySelector('tr[data-ph="DJI_0007.JPG"]'); return { th, td: [...tr.querySelectorAll('td')].map(x => x.textContent) }; });
      const col = (re) => row.td[row.th.findIndex(h => re.test(h))];
      const num = (s) => +String(s).replace(/\./g, '').replace(',', '.');
      const ex7 = (await pgCall(`window.mg.pg.wsGet(${JSON.stringify(p1)})`)).ws.meta['DJI_0007.JPG'].exif, u7 = latLonToUTM(ex7.lat, ex7.lon, 51);
      const s7 = rec.shots['DJI_0007.JPG'], l7 = OCm.enuToLla(...s7.c, rec.ref), uu7 = latLonToUTM(l7[0], l7[1], 51), agl = l7[2] - zf(uu7[0], uu7[1]);
      ok('Tabel kamera: koordinat UTM (E / N) foto = konversi EXIF (± 1 mm)', Math.abs(num(col(/^E \(m\)/)) - u7[0]) < 0.0015 && Math.abs(num(col(/^N \(m\)/)) - u7[1]) < 0.0015, `${col(/^E \(m\)/)} / ${col(/^N \(m\)/)}`);
      ok('Tabel kamera: tinggi kamera di atas DSM (posisi hasil penyelarasan − DSM) ± 3 cm', Math.abs(num(col(/Di atas DSM/)) - agl) < 0.03, `${col(/Di atas DSM/)} · harapan ${agl.toFixed(2)}`);
      await pw.selectOption('[data-w="camcrs"]', 'll');
      const thLL = await pw.evaluate(() => [...document.querySelectorAll('#wsBBody .ws-tbl thead th')].map(x => x.textContent).join('|'));
      ok('Kolom posisi kamera bisa diganti UTM ↔ lintang / bujur', /Bujur/.test(thLL) && !/^E \(m\)/.test(thLL));
      await pw.selectOption('[data-w="camcrs"]', 'utm');
      await pw.screenshot({ path: path.join(OUT, 'referensi-kamera-utm.png') });
      await pw.click('[data-w="btab"][data-t="photos"]');
    }
    await pw.click('[data-w="btab"][data-t="photos"]');
    await pw.evaluate(() => window.__pg.ws.setGcpAct('', false));
    await pw.evaluate(() => window.__pg.ws.setCTab('model'));
    await sleep(600);
    await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-foto.png') });
  }

  // ===== 1b2. drone RTK selain DJI: ketelitian di foto diteruskan ke ODM lewat geo.txt tanpa pengaturan apa pun =====
  if (isFake) {
    const RTK = path.join(T, 'foto-rtk'); fs.mkdirSync(RTK, { recursive: true });
    for (const n of fs.readdirSync(PHOTOS).filter(x => /\.jpe?g$/i.test(x))) {
      const old = 'drone-dji:RelativeAltitude="+50.000" drone-dji:GimbalRollDegree="+0.00" drone-dji:GimbalYawDegree="+0.00"';
      const b = fs.readFileSync(path.join(PHOTOS, n)), k = b.indexOf(old, 0, 'latin1'); if (k < 0) throw new Error('XMP foto uji berubah');
      b.write('drone:RtkFlag="50" drone:RtkStdLon="0.0137" drone:RtkStdLat="0.0121" drone:RtkStdHgt="0.0300"'.padEnd(old.length), k, 'latin1');
      fs.writeFileSync(path.join(RTK, n), b);
    }
    const c = await pw.evaluate((o) => window.mg.pg.create(o), { name: 'Uji_RTK', root: RESULTS_ROOT, photosDir: RTK, opts: { preset: 'standar', dsm: true, dtm: false, threads: 2 } });
    if (!c || !c.ok) throw new Error('proyek RTK: ' + (c && c.error));
    const sR = await waitStatus(pw, c.id, 'selesai', 120000);
    const gR = fs.readFileSync(path.join(sR.dir, 'geo.txt'), 'utf8').trim().split(/\r?\n/), jR = JSON.parse(fs.readFileSync(path.join(sR.dir, 'minegeo-job', 'job.json'), 'utf8'));
    ok('Foto RTK selain DJI: geo.txt otomatis berisi ketelitian (0,027 / 0,060 m) & dibaca ODM', gR[0] === 'EPSG:4326' && gR.length === 13 && gR[1].endsWith(' nan nan nan 0.027 0.060') && jR.args.includes('--geo') && /Updated 12 image positions/.test(fs.readFileSync(path.join(sR.dir, 'minegeo-job', 'odm.log'), 'utf8')), gR[1]);
    const pv = await pw.evaluate(([i]) => window.mg.pg.refPreview(i, { ref: { on: true } }), [c.id]);
    ok('Pengaturan Referensi melaporkan ketelitian RTK foto', pv && pv.rtk && pv.rtk.n === 12 && Math.abs(pv.rtk.h - 0.0274) < 1e-6, JSON.stringify(pv && pv.rtk));
    ok('Foto tanpa RTK: perilaku lama (tanpa geo.txt)', !fs.existsSync(path.join(s1.dir, 'geo.txt')));
    await pw.evaluate((i) => window.mg.pg.remove && window.mg.pg.remove(i, false), c.id);
  }

  // ===== 1c. pengaturan referensi: tinggi ortometrik (geoid), CRS hasil TM-3, geo.txt, proyeksi ulang hasil =====
  if (isFake) {
    const CRm = require(path.join(ROOT, 'photogram', 'crs.js')), GEm = require(path.join(ROOT, 'photogram', 'geoid.js'));
    const zl = require('zlib');
    const ldG = (f) => GEm.readGrid(zl.gunzipSync(fs.readFileSync(path.join(ROOT, 'photogram', 'geoid', f))), f);
    const g08 = ldG('egm2008-indonesia.mgeoid.gz'), g96 = ldG('egm96-global.mgeoid.gz');
    const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
    await pw.click('[data-w="btab"][data-t="ref"]');
    await pw.evaluate(() => { window.__pg.ws.refSettings(); });
    await pw.waitForSelector('.pr-dlg [data-n="prev"] table', { timeout: 20000 });
    const geoSel = await pw.inputValue('.pr-dlg [data-k="geoid.id"]');
    await pw.selectOption('.pr-dlg [data-crs="out"]', 'EPSG:23839');
    await until(() => pw.evaluate(() => /TM-3 zona 51\.1/.test(document.querySelector('.pr-dlg [data-n="prev"]').textContent)), 10000, 'pratinjau CRS hasil');
    const prevTxt = await pw.evaluate(() => document.querySelector('.pr-dlg [data-n="prev"]').textContent);
    ok('Dialog Pengaturan referensi: geoid bawaan sesuai lokasi (EGM2008 Indonesia) & pratinjau h / N / H + CRS hasil', geoSel === 'egm2008-id' && /61[,.]2/.test(prevTxt) && /diproyeksikan ulang/.test(prevTxt), prevTxt.slice(0, 160));
    await pw.screenshot({ path: path.join(OUT, 'referensi-pengaturan.png') });
    await pw.click('.modal-back .btn.primary');
    await until(async () => { const d = await wsd(); return d.ref && d.ref.on && d.refRes ? d : null; }, 15000, 'referensi diterapkan');
    const wsg2 = await pgCall(`window.mg.pg.wsGet(${JSON.stringify(p1)})`);
    const ex = wsg2.ws.meta['DJI_0001.JPG'].exif;
    const geoL = fs.readFileSync(path.join(s1.dir, 'geo.txt'), 'utf8').trim().split(/\r?\n/);
    const r1 = geoL.find(l => l.startsWith('DJI_0001.JPG ')).split(' ');
    const zExp = ex.alt + GEm.undulation(g96, ex.lat, ex.lon) - GEm.undulation(g08, ex.lat, ex.lon);
    const u1 = CRm.fromLatLon('EPSG:32751', ex.lat, ex.lon);
    ok('geo.txt: WGS84 UTM 51S, 12 foto, tinggi MSL(EGM96) → ortometrik EGM2008 (H = alt + N96 − N08)', geoL[0] === 'WGS84 UTM 51S' && geoL.length === 13 && Math.abs(+r1[3] - zExp) < 0.002 && Math.abs(+r1[1] - u1[0]) < 0.002 && Math.abs(+r1[2] - u1[1]) < 0.002, `${r1.join(' ')} · harapan Z ${zExp.toFixed(3)}`);
    const gl2 = fs.readFileSync(path.join(s1.dir, 'gcp_list.txt'), 'utf8').trim().split(/\r?\n/);
    ok('gcp_list.txt: GCP ortometrik (BM) tetap Z = 100 di WGS84 UTM 51S', gl2[0] === 'WGS84 UTM 51S' && gl2.slice(1).every(l => l.split(' ')[2] === '100'), gl2[1]);
    const job2 = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8'));
    ok('Argumen ODM memakai --geo geo.txt; CRS hasil TM-3 51.1 dijadwalkan diproyeksi ulang', job2.args.includes('--geo') && job2.args.some(a => /geo\.txt$/.test(a)) && job2.ref.reproject && job2.ref.outCrs.code === 'EPSG:23839' && job2.dirty === true, job2.args.slice(-6).join(' '));
    const thTxt = await pw.evaluate(() => [...document.querySelectorAll('#wsBBody th')].map(t => t.textContent).join('|'));
    ok('Tabel Referensi menampilkan h / N / H / nilai ke ODM untuk foto & GCP', /N \(m\)/.test(thTxt) && /Ke ODM/.test(thTxt) && /Z lain/.test(thTxt), thTxt.slice(0, 120));
    await pw.screenshot({ path: path.join(OUT, 'referensi-tabel.png') });
    // BM dengan dua tinggi → koreksi geoid lokal (konstan)
    const gref = JSON.parse(fs.readFileSync(path.join(PHOTOS, '..', 'gcp-ref.json'), 'utf8'));
    const bmh = 100 + GEm.undulation(g08, gref[0].lat, gref[0].lon) + 0.35;
    const pv = await pgCall(`window.mg.pg.refPreview(${JSON.stringify(p1)}, { ref: { ...${JSON.stringify(wsg2.ws.ref)}, geoid: { id: 'egm2008-id', bm: 'const' } }, gcp: { ...${JSON.stringify(wsg2.ws.gcp)}, points: ${JSON.stringify(wsg2.ws.gcp.points)}.map((p, i) => i === 0 ? { ...p, z2: ${bmh} } : p) } })`);
    ok('Koreksi geoid dari BM (h GNSS + H BM): selisih 0,35 m terhadap EGM2008 terbaca', pv.fit && Math.abs(pv.fit.a - 0.35) < 1e-3 && pv.fit.n === 1, pv.fit && JSON.stringify({ a: pv.fit.a, n: pv.fit.n }));
    // proses ulang dengan referensi → ODM membaca geo.txt; sesudah selesai hasil diproyeksi ulang ke TM-3 (GDAL / PDAL ODM)
    fakeCfg({ stage_sec: 0.2 });
    await pgCall(`window.mg.pg.start(${JSON.stringify(p1)})`);
    const s1b = await waitStatus(pw, p1, 'selesai', 120000);
    const lg = fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'odm.log'), 'utf8');
    ok('ODM membaca geo.txt (12 posisi foto diganti)', /Found image geolocation file/.test(lg) && /Updated 12 image positions/.test(lg));
    const ps = await until(async () => { const p = await proj(pw, p1); return p.post && p.post.state !== 'berjalan' ? p : null; }, 120000, 'proyeksi ulang hasil');
    if (ps.post.state === 'selesai') {
      const o = ps.outputs.find(x => x.kind === 'dsm');
      ok('Hasil diproyeksi ulang ke DGN95 / TM-3 51.1 (GDAL ODM); hasil asli ODM tetap tercantum', o && /minegeo-crs/.test(o.path) && ps.crs && /TM-3 zona 51\.1/.test(ps.crs.text) && ps.crs.epsg === 23839 && ps.outputs.some(x => x.kind === 'dsm-odm'), o && o.path);
      const { fromArrayBuffer } = await import('geotiff');
      const rd = async (f) => { const b = fs.readFileSync(f); const t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); const im = await t.getImage(); const r = await im.readRasters({ interleave: true }); return { im, r, gk: im.getGeoKeys() }; };
      const a = await rd(o.path);
      const ctr = CRm.fromLatLon('EPSG:23839', -0.5, 121);
      ok('DSM TM-3: EPSG 23839 di GeoKey, lokasi sesuai (pusat area ±50 m dari 144347 / 1444716)', a.gk.ProjectedCSTypeGeoKey === 23839 && Math.abs(a.im.getOrigin()[0] - ctr[0]) < 120 && Math.abs(a.im.getOrigin()[1] - ctr[1]) < 120, a.im.getOrigin().map(v => v.toFixed(1)).join(', '));
      // koreksi tinggi tanpa proses ulang (ellipsoid → ortometrik): DSM berkurang N EGM2008 ≈ 61,27 m
      const mid = (x) => x.r[(x.im.getHeight() >> 1) * x.im.getWidth() + (x.im.getWidth() >> 1)];
      const before = mid(a);
      const rv = await pgCall(`window.mg.pg.postRun(${JSON.stringify(p1)}, { vshift: { geoid: 'egm2008-id', dir: 'h2H' } })`);
      const b2 = await rd(path.join(s1.dir, 'minegeo-crs', 'dsm.tif'));
      const after = mid(b2);
      ok('Koreksi DSM tanpa proses ulang: h → H (− N EGM2008 ≈ 61,27 m)', rv.ok && Math.abs((before - after) - GEm.undulation(g08, -0.5, 121)) < 0.05, `${before.toFixed(3)} → ${after.toFixed(3)}`);
      // impor DSM hasil TM-3 ke jendela utama
      const nD1 = await main.evaluate(() => window.__mg.S.project.dtms.length);
      await pw.evaluate((id) => window.__pg.sel(id), p1);
      await pw.click('[data-a="imp-dem"][data-kind="dsm"]');
      await until(() => main.evaluate((n) => window.__mg.S.project.dtms.length > n, nD1), 30000, 'DTM TM-3 masuk');
      const dt2 = await main.evaluate(() => { const d = window.__mg.S.project.dtms.at(-1); return d.pts[Math.floor(d.pts.length / 2)]; });
      ok('DSM TM-3 masuk ke jendela utama dengan koordinat TM-3', Math.abs(dt2[0] - ctr[0]) < 200 && Math.abs(dt2[1] - ctr[1]) < 200, dt2.map(v => v.toFixed(2)).join(', '));
    } else ok('Proyeksi ulang tanpa GDAL (ODM tiruan) gagal dengan pesan jelas, tidak mengganggu hasil ODM', /GDAL/.test(ps.post.msg || '') && ps.outputs.some(x => x.kind === 'dsm'), ps.post.msg);
  } else if (s1.status === 'selesai') {
    // ===== 1c (ODM asli): proyeksi ulang + koreksi tinggi dengan Python / GDAL / PDAL bawaan ODM =====
    try {
    const CRm = require(path.join(ROOT, 'photogram', 'crs.js')), GEm = require(path.join(ROOT, 'photogram', 'geoid.js'));
    const zl = require('zlib');
    const g96 = GEm.readGrid(zl.gunzipSync(fs.readFileSync(path.join(ROOT, 'photogram', 'geoid', 'egm96-global.mgeoid.gz'))), 'egm96');
    // jendela foto membaca EXIF semua foto (posisi untuk geoid area)
    await pw.evaluate((id) => window.__pg.sel(id), p1);
    const nPh = fs.readdirSync(path.join(s1.dir, 'images')).length;
    const wsE = await until(async () => { const w = await pgCall(`window.mg.pg.wsGet(${JSON.stringify(p1)})`); const m = Object.values((w.ws || {}).meta || {}).filter(x => x.exif && isFinite(x.exif.lat)); return m.length >= nPh ? m : null; }, 120000, 'EXIF foto terbaca', 1500);
    const la = wsE.reduce((a, m) => a + m.exif.lat, 0) / wsE.length, lo = wsE.reduce((a, m) => a + m.exif.lon, 0) / wsE.length;
    const def = `+proj=tmerc +lat_0=0 +lon_0=${(Math.round(lo * 10) / 10).toFixed(1)} +k=0.9999 +x_0=200000 +y_0=1500000 +ellps=WGS84 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
    const t0p = Date.now();
    let rv; try { rv = await pgCall(`window.mg.pg.postRun(${JSON.stringify(p1)}, { crs: ${JSON.stringify(def)}, vshift: { geoid: 'egm96', dir: 'h2H' } })`); } catch (e) { rv = { ok: false, msg: String(e && e.message || e) }; }
    const info = (() => { try { return JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-crs', 'info.json'), 'utf8')); } catch { return null; } })();
    console.log('INFO proyeksi ulang ODM asli: ' + JSON.stringify(info && { ok: info.ok, items: info.items.map(i => `${i.kind} ${i.sec}s`), errors: info.errors }));
    ok('ODM asli: proyeksi ulang (proj4 TM kustom) + koreksi tinggi EGM96 jalan dengan GDAL / PDAL bawaan ODM', rv.ok && info && info.ok, `${((Date.now() - t0p) / 1000).toFixed(0)} dtk · ${rv.msg || ''} · ${info ? info.items.map(i => i.kind).join(',') : 'info.json tidak ada'}`);
    ok('ODM asli: awan titik LAZ ikut diproyeksi ulang (pdal)', !!info && info.items.some(i => i.kind === 'laz') && fs.existsSync(path.join(s1.dir, 'minegeo-crs', 'odm_georeferenced_model.laz')), info && info.errors.join('; '));
    if (rv.ok) {
      const { fromArrayBuffer } = await import('geotiff');
      const rd = async (f) => { const b = fs.readFileSync(f); const t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); const im = await t.getImage(); const [r] = await im.readRasters(); return { im, r, nd: im.getGDALNoData(), gk: im.getGeoKeys() }; };
      const stat = (x) => { let s = 0, n = 0; for (const v of x.r) if (isFinite(v) && v !== x.nd && v > -9000) { s += v; n++; } return n ? s / n : NaN; };
      const ctrOf = (x) => { const o = x.im.getOrigin(), r = x.im.getResolution(); return [o[0] + r[0] * x.im.getWidth() / 2, o[1] + r[1] * x.im.getHeight() / 2]; };
      const a = await rd(path.join(s1.dir, 'odm_dem', 'dsm.tif')), b = await rd(path.join(s1.dir, 'minegeo-crs', 'dsm.tif'));
      const N = GEm.undulation(g96, la, lo);
      const dm = stat(b) - stat(a);
      ok('ODM asli: DSM ortometrik = h − N EGM96 (rata-rata, ±0,5 m)', Math.abs(dm + N) < 0.5, `selisih ${dm.toFixed(3)} m · N ${N.toFixed(3)} m`);
      const utm = a.gk.ProjectedCSTypeGeoKey, ca = ctrOf(a), cb = ctrOf(b);
      const ll = CRm.toLatLon('EPSG:' + utm, ca[0], ca[1]), exp = CRm.fromLatLon(def, ll.lat, ll.lon);
      ok('ODM asli: DSM ada di CRS kustom (pusat raster sesuai proj4, ±5 m)', Math.hypot(cb[0] - exp[0], cb[1] - exp[1]) < 5, `pusat ${cb.map(v => v.toFixed(1)).join(', ')} · harapan ${exp.map(v => v.toFixed(1)).join(', ')} · UTM EPSG ${utm}`);
      // ekspor ke folder pilihan dengan GDAL / PDAL ODM
      const EXP = path.join(T, 'ekspor hasil');
      const t0e = Date.now();
      const re = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EXP)}, prefix: 'Toledo', side: true, demStep: 5, info: true, items: [{ kind: 'ortho', fmt: 'jpg' }, { kind: 'dsm', fmt: 'csv' }, { kind: 'dtm', fmt: 'tif' }, { kind: 'laz', fmt: 'las' }, { kind: 'report', fmt: 'pdf' }] })`);
      console.log('INFO ekspor ODM asli: ' + JSON.stringify({ ok: re.ok, files: (re.files || []).map(f => f.name + (f.size ? ' ' + f.size : '') + (f.points ? ' ' + f.points + ' titik' : '')), errors: re.errors, error: re.error }));
      const csv = fs.existsSync(path.join(EXP, 'Toledo_dsm.csv')) ? fs.readFileSync(path.join(EXP, 'Toledo_dsm.csv'), 'utf8').split('\n') : [];
      const c1 = csv[1] ? csv[1].split(',').map(Number) : [];
      ok('ODM asli: ekspor ke folder pilihan — ortofoto JPEG + .jgw, DSM CSV 5 m (CRS kustom), DTM GeoTIFF + .tfw, LAS, laporan', re.ok && csv[0].trim() === 'X,Y,Z' && csv.length > 100 && Math.abs(c1[0] - cb[0]) < 3000 && Math.abs(c1[1] - cb[1]) < 3000 && ['Toledo_ortofoto.jpg', 'Toledo_ortofoto.jgw', 'Toledo_dtm.tif', 'Toledo_dtm.tfw', 'Toledo_awan-titik.las', 'Toledo_info.txt'].every(f => fs.existsSync(path.join(EXP, f))), `${((Date.now() - t0e) / 1000).toFixed(0)} dtk · ${csv.length - 1} titik CSV · ${(re.errors || []).join('; ')}${re.error || ''}`);
      // versi potong ortofoto, DSM, DTM & awan titik lewat jendela foto (jendela membaca ortofoto → berkas sedang terbuka), termasuk hasil di CRS kustom
      const OCm = require(path.join(ROOT, 'photogram', 'odmcore.js')), oF = path.join(s1.dir, 'odm_orthophoto', 'odm_orthophoto.tif'), CUT = path.join(s1.dir, 'minegeo-potong'), oC = path.join(s1.dir, 'minegeo-crs', 'odm_orthophoto.tif');
      const md5 = (f) => require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex');
      const rdA = async (f) => { const b = fs.readFileSync(f), t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), im = await t.getImage(), o = im.getOrigin(), r = im.getResolution(); return { w: im.getWidth(), h: im.getHeight(), x: o[0], y: o[1], px: r[0], py: r[1], b: await im.readRasters(), n: im.getSamplesPerPixel() }; };
      const h0 = md5(oF), F = await rdA(oF), C0 = await rdA(oC), P = (u, v) => [F.x + u * F.w * F.px, F.y + v * F.h * F.py];
      const shapes = OCm.cropList([{ m: 'in', k: 'poly', r: [P(0.2, 0.25), P(0.75, 0.2), P(0.8, 0.7), P(0.3, 0.8)] }, { m: 'out', k: 'poly', r: [P(0.45, 0.4), P(0.6, 0.42), P(0.5, 0.6)] }]);
      await pw.evaluate(() => { window.__pg.ws.setCTab('ortho'); window.__pg.ws.crop.setOn(true); });
      await until(() => pw.evaluate(() => { const v = window.__pg.ws.ortho(); return !!(v && v.o.getLayer()); }), 120000, 'pratinjau ortofoto asli');
      await pw.evaluate((L) => window.__pg.ws.crop.set(L, 'tambah batas potong'), shapes);
      const t0c = Date.now(), okA = await pw.evaluate(() => window.__pg.ws.crop.apply(false)), stC = await pw.evaluate(() => window.__pg.ws.crop.state()), tC = ((Date.now() - t0c) / 1000).toFixed(1);
      await pw.screenshot({ path: path.join(OUT, 'potong-ortofoto-asli.png') }).catch(() => { });
      if (okA) {
        const cmp = async (A, B, void_) => { const c0 = Math.round((B.x - A.x) / A.px), r0 = Math.round((B.y - A.y) / A.py); let bad = 0, kept = 0;
          for (let r = 0; r < A.h; r++) for (let c = 0; c < A.w; c++) {
            const k = OCm.cropKeeps(shapes, A.x + (c + 0.5) * A.px, A.y + (r + 0.5) * A.py), i = r * A.w + c, inb = c >= c0 && r >= r0 && c < c0 + B.w && r < r0 + B.h, j = (r - r0) * B.w + c - c0;
            let d = false; for (let b = 0; b < A.n; b++) if ((inb ? B.b[b][j] : void_) !== (k ? A.b[b][i] : void_)) d = true;
            if (d) bad++; if (k && A.b[A.n - 1][i] !== void_) kept++;
          } return { bad, kept }; };
        const B = await rdA(path.join(CUT, 'ortofoto.tif')), q = await cmp(F, B, 0);
        ok('ODM asli: versi potong ortofoto — piksel di dalam batas sama persis, di luar kosong; berkas asli tidak berubah', B.n === F.n && q.kept > 1000 && q.bad <= F.w * F.h * 1e-6 && md5(oF) === h0, `${F.w}×${F.h} → ${B.w}×${B.h} · ${q.kept} piksel · beda ${q.bad} · semua jenis data ${tC} dtk`);
        for (const k of ['dsm', 'dtm']) { const A1 = await rdA(path.join(s1.dir, 'odm_dem', k + '.tif')), B1 = await rdA(path.join(CUT, k + '.tif')), q1 = await cmp(A1, B1, -9999); ok(`ODM asli: versi potong ${k.toUpperCase()} — ketinggian di dalam batas sama persis`, q1.kept > 1000 && q1.bad <= A1.w * A1.h * 1e-6, `${A1.w}×${A1.h} → ${B1.w}×${B1.h} · beda ${q1.bad}`); }
        const az = stC.applied.items.laz; ok('ODM asli: versi potong awan titik (LAZ)', !!az && az.n > 1000 && az.n < az.total && fs.existsSync(path.join(CUT, 'awan-titik.laz')), JSON.stringify(az));
        const C1 = await rdA(path.join(CUT, 'crs', 'ortofoto.tif')), area = (q) => { let n = 0; for (const v of q.b[q.n - 1]) if (v) n++; return n * q.px * -q.py; };
        ok('ODM asli: versi potong di CRS kustom ikut dibuat (luas ±1 %), versi utuhnya tetap', C1.w < C0.w && Math.abs(area(C1) / (q.kept * F.px * -F.py) - 1) < 0.01 && (await rdA(oC)).w === C0.w, `${area(C1).toFixed(0)} / ${(q.kept * F.px * -F.py).toFixed(0)} m²`);
        const EX2 = path.join(T, 'ekspor versi'), r2 = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EX2)}, prefix: 'V', items: [{ kind: 'ortho', fmt: 'tif' }, { kind: 'ortho', fmt: 'tif', cut: true }, { kind: 'dsm', fmt: 'csv', cut: true }, { kind: 'laz', fmt: 'las', cut: true }] })`);
        ok('ODM asli: ekspor versi utuh & versi potong sekaligus', r2.ok && ['V_ortofoto.tif', 'V_ortofoto_potong.tif', 'V_dsm_potong.csv', 'V_awan-titik_potong.las'].every(n => fs.existsSync(path.join(EX2, n)) && fs.statSync(path.join(EX2, n)).size > 1000), JSON.stringify({ f: (r2.files || []).map(x => x.name), e: r2.errors, g: r2.error }));
        await pw.evaluate(() => window.__pg.ws.crop.apply(true)); ok('ODM asli: hapus versi potong → hasil utuh sama persis dengan buatan ODM', md5(oF) === h0 && !fs.existsSync(CUT));
      } else ok('ODM asli: versi potong dibuat', false, JSON.stringify(stC).slice(0, 200) + ' · ' + await pw.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ')));
      await pw.evaluate(() => window.__pg.ws.crop.setOn(false));
    }
    } catch (e) { ok('ODM asli: proyeksi ulang CRS / geoid', false, String(e && e.stack || e).slice(0, 300)); }
  }

  // ===== 1d. ekspor hasil ke folder pilihan (di luar folder proyek, path berspasi) =====
  if (isFake) {
    const EXP = path.join(T, 'ekspor hasil');
    await pw.evaluate((d) => localStorage.setItem('mg-pg-export', JSON.stringify({ dir: d, sel: { ortho: { on: true, fmt: 'tif' }, dsm: { on: true, fmt: 'tif' }, dtm: { on: false }, report: { on: true, fmt: 'pdf' } }, side: false, info: true })), EXP);
    await pw.evaluate((id) => window.__pg.sel(id), p1);
    const pe = await proj(pw, p1);
    await pw.click('[data-a="export"]');
    await pw.waitForSelector('.pe-dlg', { timeout: 10000 });
    const names = await pw.evaluate(() => [...document.querySelectorAll('.pe-dlg .pe-name')].map(e => e.textContent).filter(Boolean));
    await pw.screenshot({ path: path.join(OUT, 'ekspor-dialog.png') });
    ok('Dialog Ekspor hasil: daftar hasil, sumber, format & nama berkas', names.includes('Uji_Normal_ortofoto.tif') && names.includes('Uji_Normal_dsm.tif') && names.includes('Uji_Normal_laporan.pdf') && !names.some(n => /dtm/.test(n)), names.join(', '));
    await pw.click('.modal-back:has(.pe-dlg) .btn.primary');
    await until(() => pw.evaluate(() => /diekspor ke|exported to/.test(document.body.innerText)), 60000, 'ekspor selesai');
    await pw.screenshot({ path: path.join(OUT, 'ekspor-hasil.png') });
    const srcO = pe.outputs.find(x => x.kind === 'ortho'), fO = path.join(EXP, 'Uji_Normal_ortofoto.tif');
    const infoT = fs.existsSync(path.join(EXP, 'Uji_Normal_info.txt')) ? fs.readFileSync(path.join(EXP, 'Uji_Normal_info.txt'), 'utf8') : '';
    ok('Ekspor: ortofoto, DSM & laporan tersalin utuh ke folder pilihan + berkas info (CRS & tinggi)', fs.existsSync(fO) && fs.statSync(fO).size === srcO.size && fs.existsSync(path.join(EXP, 'Uji_Normal_dsm.tif')) && fs.existsSync(path.join(EXP, 'Uji_Normal_laporan.pdf')) && !fs.existsSync(path.join(EXP, 'Uji_Normal_dtm.tif')) && /sistem koordinat/.test(infoT), fs.readdirSync(EXP).join(', '));
    await pw.click('.modal-back .modal-foot .btn:not(.primary)');
    const rc = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EXP)}, prefix: 'Uji_Normal', items: [{ kind: 'ortho', fmt: 'tif' }] })`);
    const rIn = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(path.join(s1.dir, 'ekspor'))}, items: [{ kind: 'ortho', fmt: 'tif' }] })`);
    ok('Ekspor: berkas yang sudah ada tidak ditimpa tanpa konfirmasi; folder di dalam proyek ODM ditolak', rc.conflicts && rc.conflicts.includes('Uji_Normal_ortofoto.tif') && rIn.ok === false && /di luar folder proyek/.test(rIn.error), JSON.stringify(rc.conflicts) + ' · ' + rIn.error);
    const gdalOk = (() => { try { return JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-crs', 'info.json'), 'utf8')).ok; } catch { return false; } })();
    if (gdalOk) {
      const r2 = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EXP)}, prefix: 'Format', side: true, demStep: 2, overwrite: true, items: [{ kind: 'ortho', fmt: 'jpg' }, { kind: 'dsm', fmt: 'xyz' }, { kind: 'dtm', src: 'odm', fmt: 'asc' }] })`);
      const xyz = fs.existsSync(path.join(EXP, 'Format_dsm.xyz')) ? fs.readFileSync(path.join(EXP, 'Format_dsm.xyz'), 'utf8').trim().split('\n') : [];
      const a = xyz[Math.floor(xyz.length / 2)] ? xyz[Math.floor(xyz.length / 2)].split(' ').map(Number) : [];
      const CRm = require(path.join(ROOT, 'photogram', 'crs.js'));
      const ctr = CRm.fromLatLon('EPSG:23839', -0.5, 121);
      const prj = fs.existsSync(path.join(EXP, 'Format_dsm.prj')) ? fs.readFileSync(path.join(EXP, 'Format_dsm.prj'), 'utf8') : '';
      ok('Ekspor format (GDAL ODM): DSM → XYZ 2 m dalam TM-3 + .prj, DTM asli → ASCII Grid, ortofoto → JPEG + .jgw', r2.ok && xyz.length > 50 && a.length === 3 && Math.abs(a[0] - ctr[0]) < 200 && Math.abs(a[1] - ctr[1]) < 200 && /TM|Transverse/i.test(prj) && fs.existsSync(path.join(EXP, 'Format_dtm.asc')) && /^ncols/.test(fs.readFileSync(path.join(EXP, 'Format_dtm.asc'), 'utf8')) && fs.existsSync(path.join(EXP, 'Format_ortofoto.jpg')) && fs.existsSync(path.join(EXP, 'Format_ortofoto.jgw')), `${xyz.length} titik · ${xyz[0]} · ${(r2.errors || []).join('; ')}`);
    }
  }

  // ===== 1e. GCP sebelum diproses: perkiraan posisi dari EXIF / XMP (GPS + gimbal DJI + fokus 35 mm), seperti Metashape =====
  if (isFake) {
    const pE = await newProject(pw, 'Uji_EXIF', { autostart: false });
    await until(async () => { const p = await proj(pw, pE); return p && p.status === 'siap' ? p : null; }, 60000, 'proyek EXIF siap');
    const ws1 = await pgCall(`window.mg.pg.wsGet(${JSON.stringify(p1)})`);
    await pgCall(`window.mg.pg.wsSave(${JSON.stringify(pE)}, { gcp: ${JSON.stringify({ crs: ws1.ws.gcp.crs, points: ws1.ws.gcp.points, marks: {} })} })`);
    await pw.evaluate((id) => window.__pg.sel(id), pE);
    const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
    await until(async () => { const d = await wsd(); return d && d.id === pE && d.photos === 12 && d.gcp && d.gcp.points.length === 4 ? d : null; }, 20000, 'ruang kerja EXIF');
    await sleep(1500);
    await pw.evaluate(() => window.__pg.ws.setGcpAct('GCP1', false));
    await pw.evaluate(() => window.__pg.ws.openPhoto('DJI_0007.JPG'));
    const dE = await until(async () => { const d = await wsd(); return d.est && d.est.length ? d : null; }, 10000, 'perkiraan EXIF');
    const eE = dE.est.find(e => e.name === 'GCP1');
    ok('Sebelum diproses: perkiraan posisi GCP di foto dari EXIF/XMP (GPS, tinggi absolut, gimbal yaw/pitch, fokus 35 mm) < 5 px dari target', dE.aligned === 0 && eE && dE.estSrc.every(s => s === 'exif') && Math.hypot(eE.xy[0] - 240, eE.xy[1] - 320) < 5, eE ? `${eE.xy.map(v => v.toFixed(1))} · target 240, 320` : JSON.stringify(dE.est));
    // seret perkiraan EXIF → penanda; foto kandidat dari proyeksi EXIF
    await pw.evaluate(() => window.__pg.ws.setMark('GCP1', 'DJI_0007.JPG', [240, 320]));
    await sleep(900);
    const glE = fs.readFileSync(path.join(RESULTS_ROOT, 'Uji_EXIF', 'gcp_list.txt'), 'utf8');
    ok('Penanda GCP bisa dipasang sebelum diproses (gcp_list.txt dibuat untuk proses pertama)', /240 320 DJI_0007\.JPG GCP1/.test(glE), glE.split('\n')[1]);
    await pw.screenshot({ path: path.join(OUT, 'gcp-sebelum-proses-exif.png') });
  }

  // ===== 1f. sunting awan titik ala Metashape (seleksi → hapus → terapkan ke LAZ → bangun ulang DSM) + impor titik / STR =====
  if (isFake) {
    const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
    const lazF = path.join(s1.dir, 'odm_georeferencing', 'odm_georeferenced_model.laz'), bakF = path.join(s1.dir, 'odm_georeferencing', 'odm_georeferenced_model.minegeo-asli.laz');
    const lasN = (f) => { try { const b = fs.readFileSync(f); return b.toString('latin1', 0, 4) === 'LASF' ? b.readUInt32LE(107) : -1; } catch { return -1; } };
    const { fromArrayBuffer } = await import('geotiff');
    const X0f = 277412.986 - 30, Y0f = 9944701.051 + 65, zfF = (x, y) => 100 + 2 * Math.sin((x - X0f) / 9) + 0.01 * (y - Y0f);
    // DSM di sekitar gumpalan noise (ENU 50, 20 ±1 m): tertinggi − tanah
    const spike = async () => {
      const b = fs.readFileSync(path.join(s1.dir, 'odm_dem', 'dsm.tif')); const t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); const im = await t.getImage(); const [r] = await im.readRasters();
      let d = -Infinity; for (let j = 87; j <= 93; j++) for (let i = 157; i <= 163; i++) { const x = X0f + (i + 0.5) * 0.5, y = Y0f - (j + 0.5) * 0.5; d = Math.max(d, r[j * im.getWidth() + i] - zfF(x, y)); }
      return d;
    };
    await pw.evaluate((id) => window.__pg.sel(id), p1);
    await until(async () => { const d = await wsd(); return d && d.id === p1 && d.dense === 30300 ? d : null; }, 60000, 'awan titik rapat p1');
    const n0 = lasN(lazF), sp0 = await spike();
    ok('ODM tiruan: LAZ georeferensi 30300 titik (300 titik noise) & noise tampak sebagai paku di DSM', n0 === 30300 && sp0 > 10, `LAZ ${n0} titik · paku DSM ${sp0.toFixed(2)} m`);
    await pw.evaluate(() => window.__pg.ws.setCTab('model'));
    await pw.click('[data-w="pcedit"]');
    await until(() => pw.evaluate(() => document.querySelector('#wsPcBar.on [data-w="pcapply"]') && window.__pg.ws.debug().pc.st), 20000, 'panel sunting awan titik');
    // tampak depan (dari selatan): noise 15–20 m di atas tanah → persegi di atas permukaan hanya memuat noise
    await pw.evaluate(() => window.__pg.ws.pcView('front'));
    await sleep(300);
    const zM = (await wsd()).denseMean[2];
    const rect = await pw.evaluate(([z]) => { const P = window.__pg.ws.pcProject, a = P([48.6, 20, z + 8]), b = P([51.4, 20, z + 32]); return [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]; }, [zM]);
    const nSel = await pw.evaluate((q) => window.__pg.ws.pcSelect(q, 'new'), rect);
    // pilih juga dengan menyeret mouse di kanvas (laso) dari tampak atas: Shift = tambah ke pilihan
    await pw.evaluate(() => window.__pg.ws.pcView('top'));
    await sleep(300);
    const box = await pw.evaluate(() => { const r = document.querySelector('.ws-pane[data-pane="model"] canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const toPx = (q) => [box.x + (q[0] + 1) / 2 * box.w, box.y + (1 - q[1]) / 2 * box.h];
    const cE = await pw.evaluate(([z]) => window.__pg.ws.pcProject([0, 40, z]), [zM]);
    const [cx, cy] = toPx(cE);
    await pw.evaluate(() => window.__pg.ws.pcSetOn(true));
    await pw.click('[data-w="pctool"][data-t="lasso"]');
    await pw.keyboard.down('Shift');
    await pw.mouse.move(cx - 12, cy - 12); await pw.mouse.down();
    for (const [dx, dy] of [[12, -12], [12, 12], [-12, 12], [-12, -12]]) await pw.mouse.move(cx + dx, cy + dy, { steps: 6 });
    await pw.mouse.up(); await pw.keyboard.up('Shift');
    const dL = await wsd();
    ok('Seleksi awan titik: persegi di tampak depan memilih tepat 300 titik noise; laso (seret mouse, Shift) menambah pilihan', nSel === 300 && dL.pc.sel === 2 && dL.pc.nSel > 300 && dL.pc.tool === 'lasso', `persegi ${nSel} · sesudah laso ${dL.pc.nSel} terpilih (${dL.pc.sel} bentuk)`);
    await pw.screenshot({ path: path.join(OUT, 'sunting-awan-titik-pilih.png') });
    // Ctrl+Z membuang bentuk terakhir (laso), Del menghapus pilihan
    await pw.keyboard.press('Control+z');
    const dU = await wsd();
    await pw.keyboard.press('Delete');
    const dD = await wsd();
    ok('Ctrl+Z membatalkan laso; Del menghapus 300 titik terpilih (belum diterapkan)', dU.pc.nSel === 300 && dD.pc.nDel === 300 && dD.pc.nSel === 0 && dD.pc.ops === 1 && dD.pc.pending, `Ctrl+Z → ${dU.pc.nSel} terpilih · Del → ${dD.pc.nDel} dihapus, ${dD.pc.ops} operasi`);
    await pw.screenshot({ path: path.join(OUT, 'sunting-awan-titik-hapus.png') });
    const wsJ = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'workspace.json'), 'utf8'));
    await sleep(600);
    const wsJ2 = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'workspace.json'), 'utf8'));
    ok('Daftar suntingan disimpan di workspace.json (tidak hilang saat jendela ditutup)', ((wsJ2.pcEdit || wsJ.pcEdit || {}).ops || []).length === 1);
    // terapkan ke LAZ (skrip Python: semua titik LAZ dinilai dengan bentuk & kamera yang sama)
    await pw.click('[data-w="pcapply"]');
    const dA = await until(async () => { const d = await wsd(); return d.pc.st && d.pc.st.applied && !d.pc.pending && !d.pc.busy ? d : null; }, 90000, 'terapkan suntingan', 500);
    const n1 = lasN(lazF), nb = lasN(bakF);
    ok('Terapkan: 300 titik noise dihapus dari LAZ ODM, cadangan asli disimpan', n1 === 30000 && nb === 30300 && dA.pc.st.applied.deleted === 300, `LAZ ${n1} · cadangan ${nb} · ${JSON.stringify(dA.pc.st.applied)}`);
    // bangun ulang DSM/DTM: ODM mulai lagi dari odm_dem memakai LAZ yang sudah disunting
    const runs0 = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8')).runs.length;
    await pw.click('[data-w="pcdem"]');
    await pw.waitForSelector('.modal-back .btn.primary', { timeout: 10000 });
    await pw.click('.modal-back .btn.primary');
    await until(async () => { const j = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8')); return j.runs.length > runs0; }, 30000, 'ODM mulai dari odm_dem');
    const sR = await waitStatus(pw, p1, 'selesai', 120000);
    const jR = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8')), lgR = fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'odm.log'), 'utf8');
    const sp1 = await spike(), dR = await until(async () => { const d = await wsd(); return d.pc.st && d.pc.st.demAfter ? d : null; }, 20000, 'status DSM dibangun ulang').catch(() => wsd());
    ok('Bangun ulang DSM/DTM: ODM --rerun-from odm_dem, LAZ suntingan tetap, paku noise hilang dari DSM', sR.status === 'selesai' && jR.runs.at(-1).from === 'odm_dem' && /Rerunning from: odm_dem/.test(lgR) && lasN(lazF) === 30000 && sp1 < 0.01 && dR.pc.st.demAfter, `paku ${sp0.toFixed(2)} → ${sp1.toFixed(3)} m · run ${JSON.stringify(jR.runs.at(-1).from)} · demAfter ${dR.pc.st && dR.pc.st.demAfter}`);
    await pw.screenshot({ path: path.join(OUT, 'sunting-awan-titik-diterapkan.png') });
    // masukkan awan titik ke jendela utama sebagai titik STR (per kelas LAS)
    await pw.evaluate(() => window.__pg.ws.pcSetOn(false));
    await pw.evaluate((id) => { localStorage.setItem('mg-pg-pcimp', JSON.stringify({ step: 0, agg: 'min', cls: 'all', byClass: true })); }, p1);
    const hasL = () => main.evaluate(() => window.__mg.S.project.layers.some(l => l.name === 'Awan titik Uji_Normal'));
    await until(() => pw.evaluate(() => !!document.querySelector('[data-a="imp-pc"]')), 20000, 'tombol impor awan titik');
    await pw.click('[data-a="imp-pc"]');
    await pw.waitForSelector('.modal-back .pr-dlg [data-k="step"]', { timeout: 10000 });
    await pw.screenshot({ path: path.join(OUT, 'impor-awan-titik-dialog.png') });
    await pw.click('.modal-back .btn.primary');
    await until(hasL, 60000, 'layer awan titik masuk');
    const ly = await main.evaluate(() => { const l = window.__mg.S.project.layers.find(x => x.name === 'Awan titik Uji_Normal'); const it = l.items; const p = it[0].pts[Math.floor(it[0].pts.length / 2)]; return { name: l.name, n: it.reduce((a, x) => a + x.pts.length, 0), sns: it.map(x => x.sn), type: it.map(x => x.type), p }; });
    ok('Awan titik masuk ke jendela utama: layer titik STR (nomor string = kelas LAS), noise yang dihapus tidak ikut, Z tepat', ly.n === 30000 && ly.sns.join() === '2' && ly.type.every(t => t === 'points') && Math.abs(ly.p[2] - zfF(ly.p[0], ly.p[1])) < 0.002, `${ly.name}: ${ly.n} titik · sn ${ly.sns.join(',')} · contoh ${ly.p.slice(0, 3).map(v => v.toFixed(3)).join(', ')}`);
    await main.evaluate(() => window.__mg.run('undo'));
    const unOk = !(await hasL());
    ok('Impor awan titik bisa di-undo di jendela utama', unOk);
    // ekspor STR ditipiskan (grid 1 m, titik terendah) → dibaca kembali parser STR MineGeo
    const EXP2 = path.join(T, 'ekspor str');
    const rs = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EXP2)}, prefix: 'Awan', pcStep: 1, pcAgg: 'min', pcCls: 'all', items: [{ kind: 'laz', fmt: 'str' }] })`);
    const strF = path.join(EXP2, 'Awan_awan-titik.str');
    const IOm = await import(pathToFileURL(path.join(ROOT, 'src', 'js', 'io.js')).href);
    const st = fs.existsSync(strF) ? IOm.parseSTR(fs.readFileSync(strF, 'utf8')) : null;
    const stI = st ? st.layers[0].items : [], nStr = stI.reduce((a, x) => a + x.pts.length, 0);
    ok('Ekspor awan titik → Surpac STR (grid 1 m, titik terendah per sel)', rs && rs.ok !== false && nStr > 3000 && nStr < 10000 && stI.every(x => x.sn === 2 || x.sn === '2'), `${nStr} titik · ${rs && (rs.error || (rs.errors || []).join("; ") || (rs.files || []).length + " berkas")}`);
    // kembalikan asli: LAZ 30300 titik lagi, daftar suntingan kosong
    await pw.evaluate(() => window.__pg.ws.pcSetOn(true));
    await until(() => pw.evaluate(() => { const b = document.querySelector('#wsPcBar [data-w="pcrestore"]'); return b && !b.disabled; }), 20000, 'tombol kembalikan asli');
    await pw.click('[data-w="pcrestore"]');
    await pw.waitForSelector('.modal-back .btn.primary', { timeout: 10000 });
    await pw.click('.modal-back .btn.primary');
    const dO = await until(async () => { const d = await wsd(); return d.pc.ops === 0 && d.pc.st && !d.pc.st.applied && !d.pc.busy ? d : null; }, 90000, 'kembalikan asli', 500);
    ok('Kembalikan asli: LAZ kembali 30300 titik, cadangan dihapus, tampilan utuh', lasN(lazF) === 30300 && !fs.existsSync(bakF) && dO.pc.nDel === 0, `LAZ ${lasN(lazF)}`);
    await pw.evaluate(() => window.__pg.ws.pcSetOn(false));
  } else if (s1.status === 'selesai') {
    // ODM asli: LAZ terkompresi (pdal translate) disunting, DSM/DTM dibangun ulang dari tahap odm_dem, impor titik & STR
    try {
      const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
      const lazF = path.join(s1.dir, 'odm_georeferencing', 'odm_georeferenced_model.laz');
      const lasN = (f) => { try { const b = fs.readFileSync(f, { flag: 'r' }).subarray(0, 375); if (b.toString('latin1', 0, 4) !== 'LASF') return -1; return b[25] >= 4 && b.length >= 255 && Number(b.readBigUInt64LE(247)) ? Number(b.readBigUInt64LE(247)) : b.readUInt32LE(107); } catch { return -1; } };
      await pw.evaluate((id) => window.__pg.sel(id), p1);
      await pw.evaluate(() => window.__pg.ws.setCTab('model'));
      await until(async () => { const d = await wsd(); return d && d.dense > 1000 ? d : null; }, 300000, 'awan titik ODM asli', 2000);
      await pw.evaluate(() => window.__pg.ws.pcSetOn(true));
      await pw.evaluate(() => window.__pg.ws.pcView('top'));
      await sleep(500);
      const nSel = await pw.evaluate(() => window.__pg.ws.pcSelect([[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]], 'new'));
      await pw.evaluate(() => window.__pg.ws.pcOp('del'));
      const n0 = lasN(lazF), t0 = Date.now();
      await pw.evaluate(() => window.__pg.ws.pcApply());
      const dA = await until(async () => { const d = await wsd(); return d.pc.st && (d.pc.st.applied || (d.pc.st.run && d.pc.st.run.state === 'gagal')) && !d.pc.busy ? d : null; }, 900000, 'terapkan suntingan ODM asli', 2000);
      const n1 = lasN(lazF), a = dA.pc.st.applied;
      ok('ODM asli: hapus titik terpilih dari LAZ terkompresi (pdal translate + numpy), cadangan asli disimpan', !!a && a.deleted > 0 && n1 === n0 - a.deleted && fs.existsSync(lazF.replace('.laz', '.minegeo-asli.laz')), `${nSel} titik tampilan terpilih · LAZ ${n0} → ${n1} · ${JSON.stringify(a || dA.pc.st.run)} · ${((Date.now() - t0) / 1000).toFixed(0)} dtk`);
      if (a) {
        const t1 = Date.now();
        const rs = await pw.evaluate((id) => window.mg.pg.start(id, { from: 'odm_dem' }), p1);
        const sR = await waitStatus(pw, p1, ['selesai', 'gagal'], 3600000);
        const jR = JSON.parse(fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'job.json'), 'utf8'));
        ok('ODM asli: bangun ulang DSM/DTM dari LAZ suntingan (--rerun-from odm_dem), LAZ tidak ditulis ulang', rs && rs.ok !== false && sR.status === 'selesai' && jR.runs.at(-1).from === 'odm_dem' && lasN(lazF) === n1 && sR.outputs.some(o => o.kind === 'dsm'), `${sR.status} · ${((Date.now() - t1) / 60000).toFixed(1)} mnt · LAZ ${lasN(lazF)} · ${sR.warn || ''}`);
      }
      const ri = await pgCall(`window.mg.pg.pcImport(${JSON.stringify(p1)}, { src: 'odm', step: 1, agg: 'min', cls: 'all', byClass: true, reqId: 9001, name: 'Awan titik ODM asli' })`);
      await sleep(3000);
      const ly = await main.evaluate(() => { const l = window.__mg.S.project.layers.find(x => x.name === 'Awan titik ODM asli'); return l ? { n: l.items.reduce((s, x) => s + x.pts.length, 0), sn: l.items.map(x => x.sn) } : null; });
      ok('ODM asli: awan titik ditipiskan 1 m → layer titik STR di jendela utama', ri && ri.ok && ly && ly.n === ri.n && ly.n > 100, `${JSON.stringify(ri && { n: ri.n, total: ri.total, classes: ri.classes })} · layer ${JSON.stringify(ly)}`);
      const EXPs = path.join(T, 'ekspor str asli');
      const re = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(p1)}, { dir: ${JSON.stringify(EXPs)}, prefix: 'Asli', pcStep: 2, pcAgg: 'min', items: [{ kind: 'laz', src: 'odm', fmt: 'str' }] })`);
      const strF = path.join(EXPs, 'Asli_awan-titik.str'), lines = fs.existsSync(strF) ? fs.readFileSync(strF, 'utf8').split('\n').length : 0;
      ok('ODM asli: ekspor awan titik → Surpac STR (grid 2 m)', re && re.ok && lines > 100, `${lines} baris · ${re && (re.errors || []).join('; ')}`);
      await pgCall(`window.mg.pg.pcApply(${JSON.stringify(p1)}, { ops: [] })`);
      ok('ODM asli: kembalikan awan titik asli', lasN(lazF) === n0, `LAZ ${lasN(lazF)} · asli ${n0}`);
      // filter ala RiSCAN dengan Python / scipy / PDAL bawaan ODM: analisa proyek foto, lalu LAZ yang sama dibuka sebagai awan titik dari luar
      const cr = await pw.evaluate(() => { const d = window.__pg.ws.debug(); return d.pc && d.pc.st; });
      await pw.evaluate(() => { window.__pg.ws.pcSetOn(true); window.__pg.ws.pcSet({ tab: 'auto', auto: { preset: 'landai' } }); });
      // panel: titik yang masih ditandai hapus tidak masuk hitungan kelas (cA.del)
      const sumV = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);
      const t2 = Date.now(), an = await pw.evaluate(() => window.__pg.ws.pcAnalyze());
      const cA = await pw.evaluate(() => window.__pg.ws.pcCounts());
      ok('ODM asli: Analisa otomatis pada foto sungguhan — semua titik mendapat kelas, tanah ditemukan', an && an.ok && an.total === n0 && sumV(an.info.classes) === n0 && an.info.classes[2] > 0.05 * n0 && cA && Math.abs(sumV(cA.cls) + cA.del - n0) < 0.001 * n0, `${n0} titik · ${JSON.stringify(an && an.info && an.info.classes)} · panel ${JSON.stringify(cA)} · ${((Date.now() - t2) / 1000).toFixed(0)} dtk · ${JSON.stringify(an && an.info && an.info.objects)} ${cr && cr.run && cr.run.msg || ''}`);
      await pw.screenshot({ path: path.join(OUT, 'odm-asli-analisa.png') });
      const src2 = path.join(T, 'awan dari luar.laz'); fs.copyFileSync(lazF, src2);
      const cc = await pgCall(`window.mg.pg.cloudCreate(${JSON.stringify({ name: 'Awan_Luar', root: RESULTS_ROOT, file: src2, crs: '', step: 0.2 })})`);
      if (!cc.ok) throw new Error('buka awan titik: ' + cc.error);
      const pc2 = await until(async () => { const q = await proj(pw, cc.id); return q && (q.status === 'selesai' || (q.pcRun && q.pcRun.state === 'gagal')) ? q : null; }, 600000, 'awan titik luar dibuka', 1500);
      const ra = await pgCall(`window.mg.pg.pcClassify(${JSON.stringify(cc.id)}, { params: { preset: 'landai' } })`);
      const rp = await pgCall(`window.mg.pg.pcApply(${JSON.stringify(cc.id)}, { ops: [{ t: 'del', sh: [{ k: 'cls', c: [7, 18], mode: 'add' }] }] })`);
      const rd = await pgCall(`window.mg.pg.pcDem(${JSON.stringify(cc.id)}, { res: 0.5 })`);
      const l2 = path.join(pc2.dir, 'odm_georeferencing', 'odm_georeferenced_model.laz'), q2 = await proj(pw, cc.id);
      ok('ODM asli: LAZ dari luar → penipisan 0,2 m (PDAL), analisa, terapkan, DSM & DTM', pc2.status === 'selesai' && ra.ok && rp.ok && rd.ok && ra.total < n0 && lasN(l2) === ra.total - ((ra.info.classes[7] || 0) + (ra.info.classes[18] || 0)) && ['dsm', 'dtm', 'laz'].every(k => q2.outputs.some(o => o.kind === k)), `${n0} → ${ra.total} titik · ${JSON.stringify(ra.info && ra.info.classes)} · DEM ${rd.w}×${rd.h} ${rd.error || ra.error || rp.error || (pc2.pcRun && pc2.pcRun.msg) || ''}`);
      await pw.evaluate(() => window.__pg.ws.pcSetOn(false));
    } catch (e) { ok('ODM asli: uji sunting awan titik berjalan', false, e && e.stack || e); }
    // ODM asli: Optimalkan (kamera dihitung ulang dari penyelarasan lama) selagi ruang kerja terbuka, lalu lanjut sampai ortofoto
    try {
      const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
      const recF = path.join(s1.dir, 'opensfm', 'reconstruction.topocentric.json'), shots = () => Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(recF, 'utf8'))[0].shots).map(([n, q]) => [n, OC.shotCenter(OC.rotVec(q.rotation), q.translation)]));
      const OC = require(path.join(ROOT, 'photogram', 'odmcore.js')), logT = () => fs.readFileSync(path.join(s1.dir, 'minegeo-job', 'odm.log'), 'utf8');
      await pw.evaluate((id) => window.__pg.sel(id), p1); await until(async () => { const d = await wsd(); return d && d.id === p1 && d.aligned > 0; }, 60000, 'ruang kerja');
      const S0 = shots(), can = (await proj(pw, p1)).canOpt, n0 = logT().length, t0 = Date.now(), rs = await pw.evaluate((id) => window.mg.pg.start(id, { optimal: true, align: true }), p1), sR = await waitStatus(pw, p1, ['selesai', 'gagal'], 3600000), L = logT(), lg = L.length >= n0 ? L.slice(n0) : L;
      const S1 = shots(), dd = Object.keys(S1).filter(n => S0[n]).map(n => Math.hypot(...S1[n].map((v, k) => v - S0[n][k]))).sort((a, b) => a - b);
      ok('ODM asli: Optimalkan — fitur & pasangan foto dipakai lagi, kamera dihitung ulang, berhenti untuk diperiksa', can && rs && rs.ok !== false && sR.status === 'selesai' && sR.alignOnly && /optimasi selesai/.test(lg) && !/detect_features|match_features/.test(lg) && Object.keys(S1).length >= Object.keys(S0).length && dd[dd.length >> 1] < 1, `${((Date.now() - t0) / 1000).toFixed(0)} dtk · ${Object.keys(S1).length} foto · geser median ${dd.length ? dd[dd.length >> 1].toFixed(3) : '–'} m · ${(lg.match(/\[MineGeo\] (optimasi|penyelarasan|fitur).*/g) || []).join(' | ')}`);
      const t1 = Date.now(); await pw.evaluate((id) => window.mg.pg.start(id, { align: false }), p1); const sL = await waitStatus(pw, p1, ['selesai', 'gagal'], 3600000);
      ok('ODM asli: lanjutkan sesudah optimasi → DSM & ortofoto dibuat lagi', sL.status === 'selesai' && !sL.alignOnly && ['dsm', 'ortho'].every(k => sL.outputs.some(o => o.kind === k)), `${((Date.now() - t1) / 60000).toFixed(1)} mnt · ${sL.status}`);
    } catch (e) { ok('ODM asli: uji Optimalkan berjalan', false, e && e.stack || e); }
  }

  // ===== 2. crash jendela foto saat ODM berjalan =====
  fakeCfg({ stage_sec: isFake ? 1.2 : 0 });
  const p2 = await newProject(pw, 'Uji_CrashFoto');
  await waitStatus(pw, p2, 'berjalan');
  await setDlg(0);   // "Buka ulang jendela"
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /photo\.html/.test(x.webContents.getURL())); w.webContents.forcefullyCrashRenderer(); });
  await sleep(1500);
  const d2 = await dlgs();
  ok('Crash jendela foto → pesan "berhenti tak terduga", ODM & jendela utama dinyatakan aman', d2.some(d => /Pengolah Foto Udara berhenti/.test(d.message) && /TIDAK terpengaruh/.test(d.detail)));
  ok('Jendela utama tetap responsif & datanya utuh setelah jendela foto crash', await mainAlive(main) && (await main.evaluate(() => window.__mg.S.project.dtms.length)) >= 1);
  const reloaded = await until(() => app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /photo\.html/.test(x.webContents.getURL())); if (!w || w.webContents.isCrashed() || w.webContents.isLoading()) return false; try { return await w.webContents.executeJavaScript('!!window.__pg && document.querySelectorAll(".pg-item").length > 0'); } catch { return false; } }), 30000, 'jendela foto dimuat ulang');
  ok('Jendela foto dimuat ulang otomatis dan menampilkan proyek lagi', reloaded);
  const r2 = await proj(pw, p2);
  ok('ODM tetap berjalan selama jendela foto crash & dimuat ulang', ['berjalan', 'selesai'].includes(r2.status) && alive(pidOf(r2.dir)) !== false, r2.status);
  await finishOrStop(pw, p2, 'Proyek selesai setelah jendela foto crash');

  // ===== 3. crash jendela utama saat ODM berjalan =====
  const p3 = await newProject(pw, 'Uji_CrashUtama');
  await waitStatus(pw, p3, 'berjalan');
  await setDlg(0);   // "Muat ulang MineGeo"
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL())); w.webContents.forcefullyCrashRenderer(); });
  await sleep(1500);
  const d3 = await dlgs();
  ok('Crash jendela utama → tawarkan muat ulang, ODM dinyatakan tidak terpengaruh', d3.some(d => /Jendela utama MineGeo berhenti/.test(d.message) && /tidak terpengaruh/.test(d.detail)));
  const pr3 = await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /photo\.html/.test(x.webContents.getURL())); return !w.webContents.isCrashed() && await w.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => r(!!window.__pg)))'); });
  ok('Jendela foto tetap hidup & responsif saat jendela utama crash', pr3);
  const mre = await until(() => app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL())); if (!w || w.webContents.isCrashed() || w.webContents.isLoading()) return false; try { return await w.webContents.executeJavaScript('!!(window.__mg && window.mg && window.__mg.S.project)'); } catch { return false; } }), 60000, 'jendela utama dimuat ulang');
  ok('Jendela utama dimuat ulang & bisa dipakai lagi', mre);
  await finishOrStop(pw, p3, 'ODM tetap berjalan / selesai setelah jendela utama crash');

  // ===== 4. gagal di tengah (galat ODM) → saran → lanjutkan =====
  if (isFake) {
    fakeCfg({ stage_sec: 0.3, fail_at: 'opensfm' });
    const p4 = await newProject(pw, 'Uji_Gagal');
    const g = await waitStatus(pw, p4, 'gagal');
    ok('ODM gagal → status Gagal + saran perbaikan dari log (memori)', g.hints.some(h => /Memori/.test(h)) && g.progress.errors.length > 0, g.hints.join(' | '));
    ok('Jendela utama tidak terpengaruh kegagalan ODM', await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL())); return !w.webContents.isCrashed() && await w.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => r(!!window.__mg.S)))'); }));
    fakeCfg({ stage_sec: 0.3 });
    await pgCall(`window.mg.pg.start(${JSON.stringify(p4)})`);
    const g2 = await waitStatus(pw, p4, 'selesai');
    const log4 = fs.readFileSync(path.join(g2.dir, 'minegeo-job', 'odm.log'), 'utf8');
    ok('Lanjutkan dari tahap terakhir → selesai (tahap yang sudah selesai tidak diulang)', /Finished dataset stage[\s\S]*\[MineGeo\] mulai[\s\S]*Running dataset stage\S*\s*\S*\[INFO\]\s+Finished dataset stage/.test(log4.replace(/\x1b\[[0-9;]*m/g, '')) && g2.status === 'selesai');

    // ===== 4b. ODM gagal di tahap laporan PDF (kasus nyata ODM 3.6.2 Windows) → hasil utama sah, status Selesai + peringatan =====
    fakeCfg({ stage_sec: 0.2, fail_at: 'odm_report' });
    const p4b = await newProject(pw, 'Uji_GagalLaporan');
    const g4b = await waitStatus(pw, p4b, 'selesai');
    ok('ODM gagal hanya di tahap laporan PDF → Selesai dengan peringatan, ortofoto & DSM bisa dipakai', g4b.status === 'selesai' && /Laporan PDF/.test(g4b.warn || '') && g4b.progress.pct === 100 && g4b.outputs.some(o => o.kind === 'ortho') && g4b.outputs.some(o => o.kind === 'dsm') && !g4b.outputs.some(o => o.kind === 'report'), `${g4b.status} · ${g4b.warn} · ${g4b.outputs.map(o => o.kind).join(',')}`);

    // ===== 5. proses ODM mati mendadak (dibunuh / PC mati) → terputus → lanjutkan =====
    fakeCfg({ stage_sec: 1.5 });
    const p5 = await newProject(pw, 'Uji_Putus');
    const r5 = await waitStatus(pw, p5, 'berjalan');
    await until(async () => ((await proj(pw, p5)).progress.done || []).length >= 2, 30000, 'dua tahap');
    killTree(pidOf(r5.dir));
    const t5 = await waitStatus(pw, p5, 'terputus', 20000);
    ok('ODM dimatikan paksa → status Terputus (bukan hang / crash MineGeo)', t5.status === 'terputus');
    fakeCfg({ stage_sec: 0.3 });
    await pgCall(`window.mg.pg.start(${JSON.stringify(p5)})`);
    ok('Terputus → Lanjutkan → selesai', (await waitStatus(pw, p5, 'selesai')).status === 'selesai');

    // ===== 6. hentikan =====
    fakeCfg({ stage_sec: 2 });
    const p6 = await newProject(pw, 'Uji_Hentikan');
    const r6 = await waitStatus(pw, p6, 'berjalan');
    const pid6 = pidOf(r6.dir);
    await pgCall(`window.mg.pg.cancel(${JSON.stringify(p6)})`);
    const c6 = await waitStatus(pw, p6, 'dibatalkan', 15000);
    await sleep(3500);
    ok('Hentikan → status Dihentikan & proses ODM benar-benar berhenti', c6.status === 'dibatalkan' && !alive(pid6));
  }

  // ===== 7. MineGeo dimatikan paksa (crash proses utama) saat ODM berjalan → ODM lanjut → disambung lagi =====
  fakeCfg({ stage_sec: isFake ? 2.5 : 0 });
  const p7 = await newProject(pw, 'Uji_MatiPaksa');
  const r7 = await waitStatus(pw, p7, 'berjalan');
  const pid7 = pidOf(r7.dir);
  // ODM asli: tunggu sampai log ODM sudah berisi tahap pertama (supaya ada progres yang harus dibaca ulang)
  if (!isFake) await until(async () => (await proj(pw, p7)).progress.started, 180000, 'ODM mulai menulis log', 2000);
  const mainPid = app.process().pid;
  if (IS_WIN) { try { execFileSync('taskkill', ['/PID', String(mainPid), '/T', '/F']); } catch { } } else process.kill(mainPid, 'SIGKILL');
  await sleep(2500);
  ok('MineGeo mati paksa → proses ODM tetap hidup', alive(pid7) && !alive(mainPid), `pid ODM ${pid7}`);
  main = await launch();
  pw = await photoWin(main);
  const a7 = await proj(pw, p7);
  ok('MineGeo dibuka lagi → job disambung kembali (status Sedang diproses + progres dari log)', a7.status === 'berjalan' && (a7.progress.done.length >= 1 || (!isFake && a7.progress.started && a7.progress.lines > 0)), `${a7.status} ${a7.progress.pct} % · tahap ${a7.progress.stage || '-'} · ${a7.progress.lines} baris log`);
  await finishOrStop(pw, p7, 'Job yang disambung kembali selesai normal');

  // ===== 8. tutup MineGeo saat ODM berjalan: "Biarkan berjalan" =====
  fakeCfg({ stage_sec: isFake ? 5 : 0 });
  const p8 = await newProject(pw, 'Uji_Tutup');
  const r8 = await waitStatus(pw, p8, 'berjalan');
  const pid8 = pidOf(r8.dir);
  await setDlg(0);   // Biarkan berjalan di latar belakang
  const ePid8 = app.process().pid;
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL())).close(); });
  const t8 = Date.now();
  // MineGeo dianggap keluar bila proses Electron-nya hilang (event 'close' Playwright bisa terlambat karena inspector)
  const closedOk = await until(() => !alive(ePid8), 30000, 'MineGeo keluar').then(() => true, () => false);
  await sleep(1500);
  const ec8a = path.join(r8.dir, 'minegeo-job', 'exitcode.txt');
  ok('Tutup MineGeo saat ODM berjalan → ditanya; "Biarkan berjalan" → MineGeo keluar, ODM tetap berjalan', closedOk && alive(pid8), `pid ${pid8} · tutup ${((Date.now() - t8) / 1000).toFixed(1)} dtk · hidup ${alive(pid8)}`);
  const ec8 = ec8a;
  if (isFake || REAL_FULL) {
    await until(() => fs.existsSync(ec8), isFake ? 90000 : 3 * 3600000, 'ODM selesai tanpa MineGeo');
    ok('ODM menyelesaikan proyek walau MineGeo tertutup (kode keluar 0)', fs.readFileSync(ec8, 'utf8').trim() === '0');
    main = await launch(); pw = await photoWin(main);
    ok('Dibuka lagi → proyek tampil Selesai beserta hasilnya', (await proj(pw, p8)).status === 'selesai');
  } else {
    await sleep(20000);
    ok('ODM masih bekerja 20 dtk setelah MineGeo ditutup', alive(pid8) && !fs.existsSync(ec8));
    main = await launch(); pw = await photoWin(main);
    const a8 = await proj(pw, p8);
    ok('Dibuka lagi → proyek disambung kembali (Sedang diproses)', a8.status === 'berjalan', `${a8.status} ${a8.progress.pct} %`);
    await finishOrStop(pw, p8, '-');
  }

  // ===== 9. tutup MineGeo: "Hentikan pengolahan" =====
  if (isFake) {
    fakeCfg({ stage_sec: 2 });
    const p9 = await newProject(pw, 'Uji_TutupHenti');
    const r9 = await waitStatus(pw, p9, 'berjalan');
    const pid9 = pidOf(r9.dir);
    await setDlg(1);
    const ePid9 = app.process().pid;
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(x => /index\.html/.test(x.webContents.getURL())).close(); });
    const closed9 = await until(() => !alive(ePid9), 30000, 'MineGeo keluar').then(() => true, () => false);
    await sleep(3000);
    ok('Tutup MineGeo → "Hentikan pengolahan" → MineGeo keluar & ODM berhenti', closed9 && !alive(pid9));
    main = await launch(); pw = await photoWin(main);
    ok('Dibuka lagi → proyek berstatus Dihentikan & bisa dilanjutkan', (await proj(pw, p9)).status === 'dibatalkan');
  }

  // ===== 10. tampilan bahasa Inggris =====
  const en = await pw.evaluate(async () => { localStorage.setItem('mg-lang', 'en'); location.reload(); });
  pw = await until(async () => { const w = app.windows().find(x => /photo\.html/.test(x.url())); try { await w.waitForFunction(() => window.__pg, null, { timeout: 3000 }); return w; } catch { return null; } }, 20000, 'muat ulang EN');
  await pw.evaluate(() => window.__pg.act('new'));
  await sleep(500);
  const leftovers = await pw.evaluate(() => {
    const words = /\b(Proyek|Folder|foto|Pilih|Pengaturan|Batal|Buat|Komponen|Hasil|ukuran|cakupan|Lanjutkan|Hentikan)\b/;
    const out = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) { const n = tw.currentNode; if (n.parentElement.closest('[data-noi18n]')) continue; const t = n.textContent.trim(); if (t && words.test(t)) out.push(t); }
    return out;
  });
  ok('Jendela foto dalam bahasa Inggris tanpa sisa teks Indonesia (formulir proyek baru)', !leftovers.length, leftovers.slice(0, 8).join(' | '));
  await pw.screenshot({ path: path.join(OUT, 'jendela-foto-en.png') });
  // ruang kerja proyek dalam bahasa Inggris (setiap tab tengah & bawah)
  {
    await pw.evaluate(() => document.querySelector('.modal-back .btn') && document.querySelector('.modal-back .btn').click());
    const p1en = (await get()).projects.find(p => p.name === 'Uji_Normal');
    if (p1en) {
      await pw.evaluate((id) => window.__pg.sel(id), p1en.id);
      await until(() => pw.evaluate(() => !!(window.__pg.ws && window.__pg.ws.debug().photos)), 20000, 'ruang kerja EN');
      const words = /\b(Kamera|Titik ikat|Awan titik|Penanda|Tandai|Aktifkan|Nonaktifkan|Galat|Lintang|Bujur|Tinggi|Pilih|Urut|Semua foto|selaras|buram|Proses ulang|Hasil|Laporan|Sistem koordinat|Masukkan|belum|aktif|Pandangan|Pas layar|Ruang kerja|titik|foto)\b/;
      const bad = new Set();
      const scan = () => pw.evaluate((src) => { const re = new RegExp(src); const out = []; const tw = document.createTreeWalker(document.getElementById('pgApp') || document.body, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (n.parentElement.closest('[data-noi18n],.lname,script,style')) continue; const t = n.textContent.trim(); if (t && re.test(t)) out.push(t); } return out; }, words.source);
      for (const [c, b] of [['model', 'photos'], ['ortho', 'ref'], ['photo', 'console']]) {
        await pw.evaluate(([c, b]) => { window.__pg.ws.setCTab(c); window.__pg.ws.setBTab(b); }, [c, b]);
        if (c === 'photo') await pw.evaluate(() => window.__pg.ws.openPhoto('DJI_0007.JPG'));
        await sleep(500);
        (await scan()).forEach(t => bad.add(t));
      }
      await pw.evaluate(() => { window.__pg.ws.setCTab('model'); window.__pg.ws.setBTab('ref'); });
      await sleep(500);
      ok('Ruang kerja proyek dalam bahasa Inggris tanpa sisa teks Indonesia', !bad.size, [...bad].slice(0, 10).join(' | '));
      // dialog Pengaturan referensi dalam bahasa Inggris (seluruh isi dialog dipindai, termasuk pilihan CRS & pratinjau)
      if (isFake) {
        await pw.evaluate(() => { window.__pg.ws.refSettings(); });
        await pw.waitForSelector('.pr-dlg [data-n="prev"] table', { timeout: 20000 });
        await sleep(600);
        const words2 = /\b(Foto|Sumber|Jenis tinggi|Ketelitian|Ortometrik|Tinggi hasil|Koreksi|Bidang|Konstan|Sistem|Pratinjau|Masukan|Timur|Utara|zona|lintang|bujur|Lainnya|Otomatis|Muat|Terapkan|Batal|Matikan|Cakupan|proyek|berkas|sesudah|identik|tanpa|Hasil)\b/;
        const bad2 = await pw.evaluate((src) => { const re = new RegExp(src); const out = []; const root = document.querySelector('.modal-back:last-of-type') || document.body; const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (n.parentElement.closest('[data-noi18n],script,style')) continue; const t = n.textContent.trim(); if (t && re.test(t)) out.push(t); } return out; }, words2.source);
        await pw.screenshot({ path: path.join(OUT, 'referensi-pengaturan-en.png') });
        ok('Dialog Pengaturan referensi dalam bahasa Inggris tanpa sisa teks Indonesia', !bad2.length, bad2.slice(0, 10).join(' | '));
        await pw.evaluate(() => { const b = [...document.querySelectorAll('.modal-back .btn')].find(x => /^(Batal|Cancel)$/.test(x.textContent.trim())); if (b) b.click(); });
      }
      // dialog Ekspor hasil dalam bahasa Inggris
      await pw.click('[data-a="export"]');
      await pw.waitForSelector('.pe-dlg', { timeout: 10000 });
      const words3 = /\b(Folder tujuan|Awalan|Hasil|Sumber|Nama berkas|Ortofoto|permukaan|tanah|Awan titik|Laporan|Titik|pemisah|Jarak|setiap|piksel|Tulis|berkas|sistem|disalin|bawaan|Pilih|Ekspor|Batal|Asli|tekstur|perangkat)\b/;
      const bad3 = await pw.evaluate((src) => { const re = new RegExp(src); const out = []; const root = document.querySelector('.modal-back:has(.pe-dlg)'); const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (n.parentElement.closest('[data-noi18n],script,style')) continue; const t = n.textContent.trim(); if (t && re.test(t)) out.push(t); } return out; }, words3.source);
      await pw.screenshot({ path: path.join(OUT, 'ekspor-dialog-en.png') });
      ok('Dialog Ekspor hasil dalam bahasa Inggris tanpa sisa teks Indonesia', !bad3.length, bad3.slice(0, 10).join(' | '));
      await pw.evaluate(() => { const b = [...document.querySelectorAll('.modal-back:has(.pe-dlg) .btn')].find(x => !x.classList.contains('primary')); if (b) b.click(); });
      await pw.screenshot({ path: path.join(OUT, 'ruang-kerja-en.png') });
    }
  }
  await pw.evaluate(() => { localStorage.setItem('mg-lang', 'id'); });
  await app.close().catch(() => { });
} catch (e) {
  ok('Uji berjalan tanpa galat', false, e && e.stack || e);
  // jangan menggantung bila aplikasi tidak mau ditutup (mis. dialog terbuka): tunggu maks 15 dtk lalu matikan paksa
  try { await Promise.race([app.close(), sleep(15000)]); } catch { }
  try { if (app && app.process() && app.process().exitCode === null) killTree(app.process().pid); } catch { }
}
fakeCfg({ stage_sec: 0.5 });
const md = `# Uji isolasi Pengolah Foto Udara (ODM)\n\n${new Date().toISOString()} · ${process.platform} · ODM ${isFake ? 'tiruan' : ODM}\n\n| Uji | Hasil | Catatan |\n|---|---|---|\n` + results.map(r => `| ${r.name} | ${r.ok ? '✅ lulus' : '❌ GAGAL'} | ${r.note.replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 300)} |`).join('\n') + `\n\n${results.length - failed}/${results.length} lulus\n`;
fs.writeFileSync(path.join(OUT, 'odm-isolation.md'), md);
console.log(`\n${results.length - failed}/${results.length} lulus · laporan ${path.join(OUT, 'odm-isolation.md')}`);
process.exit(failed ? 1 : 0);
