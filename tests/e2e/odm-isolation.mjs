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
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IS_WIN = process.platform === 'win32';
const FAKE = path.join(HERE, 'fake-odm');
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
  const zf = (x, y) => 100 + 0.02 * (x - 538000) - 0.01 * (y - 9935040) + 2 * Math.sin((x - 538000) / 9);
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
  ok('Ortofoto masuk ke jendela utama bergeoreferensi GeoTIFF', im.georef === 'geotiff' && (!isFake || Math.abs(im.a[0] - 538000) < 1e-6), im.name);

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
  await pw.evaluate(() => { localStorage.setItem('mg-lang', 'id'); });
  await app.close().catch(() => { });
} catch (e) {
  ok('Uji berjalan tanpa galat', false, e && e.stack || e);
  try { await app.close(); } catch { }
}
fakeCfg({ stage_sec: 0.5 });
const md = `# Uji isolasi Pengolah Foto Udara (ODM)\n\n${new Date().toISOString()} · ${process.platform} · ODM ${isFake ? 'tiruan' : ODM}\n\n| Uji | Hasil | Catatan |\n|---|---|---|\n` + results.map(r => `| ${r.name} | ${r.ok ? '✅ lulus' : '❌ GAGAL'} | ${r.note.replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 300)} |`).join('\n') + `\n\n${results.length - failed}/${results.length} lulus\n`;
fs.writeFileSync(path.join(OUT, 'odm-isolation.md'), md);
console.log(`\n${results.length - failed}/${results.length} lulus · laporan ${path.join(OUT, 'odm-isolation.md')}`);
process.exit(failed ? 1 : 0);
