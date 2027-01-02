// Uji pilihan proses & pengelolaan foto Pengolah Foto Udara dengan ODM tiruan: impor per foto dari beberapa folder, pilih foto sebelum
// diproses, pilih tahap & kualitas, RAM habis → diulang otomatis, hapus / tambah foto, urung & ulangi.
//   node tests/e2e/odm-proses.mjs [--out <folder laporan>]     (Linux: lewat xvfb-run)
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
if (IS_WIN && isFake) {
  // ODM tiruan di Windows: win32env.bat kosong + penanda lingkungan Python (python dari PATH yang dipakai)
  fs.writeFileSync(path.join(FAKE, 'win32env.bat'), '@echo off\r\n');
  fs.mkdirSync(path.join(FAKE, 'venv', 'Scripts'), { recursive: true });
  fs.writeFileSync(path.join(FAKE, 'venv', 'Scripts', 'python.exe'), '');
}
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-odm-proses-'));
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
// potong ortofoto memakai GDAL dari Python ODM; ODM tiruan memakai Python sistem yang belum tentu punya GDAL
const hasGdal = (py) => { try { execFileSync(py, ['-c', 'from osgeo import gdal, ogr, osr; import numpy'], { stdio: 'ignore' }); return true; } catch { return false; } };
const GPY = [process.env.MINEGEO_PG_PYTHON, IS_WIN ? 'python' : 'python3', ...(IS_WIN ? [] : ['python3.12'])].find(p => p && hasGdal(p));
if (GPY && !IS_WIN) env.MINEGEO_PG_PYTHON = GPY;
if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); }
else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const appData = IS_WIN ? env.APPDATA : path.join(HOME, '.config');
// Windows: Electron mengambil userData dari Known Folder (bukan variabel APPDATA) → lisensi uji juga ditulis ke sana bila belum ada
if (IS_WIN) for (const n of ['MineGeo', 'minegeo']) { const d = path.join(os.homedir(), 'AppData', 'Roaming', n); if (!fs.existsSync(path.join(d, 'license.json'))) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'license.json'), JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() })); } }
for (const n of ['MineGeo', 'minegeo']) { fs.mkdirSync(path.join(appData, n), { recursive: true }); fs.writeFileSync(path.join(appData, n, 'license.json'), JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() })); }
const updDir = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater');
fs.mkdirSync(updDir, { recursive: true }); fs.writeFileSync(path.join(updDir, 'state.json'), JSON.stringify({ autoCheck: false }));
if (isFake && !fs.existsSync(PHOTOS)) execFileSync(IS_WIN ? 'python' : 'python3', [path.join(HERE, 'make-photos.py'), PHOTOS, '12'], { stdio: 'inherit' });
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

const errs = [];
let pw, main;
const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
const shot = (n) => pw.screenshot({ path: path.join(OUT, n + '.png') });
const watch = () => pw.on('pageerror', e => errs.push(String(e)));

// tutup paksa (tanpa dialog 'belum disimpan')
const quit = async () => { const p = app && app.process(); if (!p) return; if (IS_WIN) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { } } else { try { p.kill('SIGKILL'); } catch { } } await until(async () => p.exitCode !== null || p.signalCode !== null, 15000, 'aplikasi tertutup').catch(() => { }); await sleep(500); };
let id;
const jobOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'minegeo-job', 'job.json'), 'utf8'));
const logOf = (dir) => { try { return fs.readFileSync(path.join(dir, 'minegeo-job', 'odm.log'), 'utf8'); } catch { return ''; } };
const imgs = (dir) => fs.readdirSync(path.join(dir, 'images')).filter(f => /\.jpe?g$/i.test(f)).sort();
const npCount = () => pw.evaluate(() => { const n = window.__pg.np(); return n && { all: n.files.length, on: n.files.filter(f => f.on).length, thumb: n.files.filter(f => f.thumb).length, far: (n.far || []).length, u: n.undo.length, r: n.redo.length, scan: n.scanning, name: n.name }; });
const scanned = (k) => until(async () => { const c = await npCount(); return c && !c.scan && c.all === k ? c : null; }, 30000, `${k} foto terbaca`);
const setPick = (files, dir) => app.evaluate(({ dialog }, [files, dir]) => { dialog.showOpenDialog = async (w, o) => { const p = ((o || w).properties || []); return { canceled: false, filePaths: p.includes('openDirectory') ? [dir] : files }; }; }, [files, dir]);
const ws = async (id, n) => { await pw.evaluate((id) => window.__pg.sel(id), id); return until(async () => { const d = await wsd(); return d && d.id === id && (n == null || d.photos === n) ? d : null; }, 20000, 'ruang kerja'); };
const srcHash = (d) => fs.readdirSync(d).sort().map(f => { const s = fs.statSync(path.join(d, f)); return `${f}:${s.size}:${s.mtimeMs}`; }).join('|');

try {
  fakeCfg({ stage_sec: 0.15 });
  // folder kedua: nama berkas sama dengan folder pertama tetapi isi lain; + satu foto yang jauh (GPS digeser)
  const A = PHOTOS, B = path.join(T, 'foto sayap'); fs.mkdirSync(B, { recursive: true });
  const names = fs.readdirSync(A).filter(f => /\.jpe?g$/i.test(f)).sort();
  for (const f of names.slice(0, 2)) fs.writeFileSync(path.join(B, f), Buffer.concat([fs.readFileSync(path.join(A, f)), Buffer.from('b')]));
  const before = srcHash(A) + srcHash(B);
  main = await launch(); pw = await photoWin(main); watch();
  await pw.setViewportSize({ width: 1440, height: 900 }).catch(() => { });
  const use = await pw.evaluate((d) => window.mg.pg.odmUse(d), ODM); ok('Komponen ODM dikenali', use && use.installed, use && use.testOut);
  await until(() => pw.evaluate(async () => (await window.mg.pg.get()).odm.installed), 10000, 'odm'); await sleep(600);

  // ===== 1. impor per foto + pilih foto sebelum diproses =====
  await pw.click('[data-a="new"]'); await pw.waitForSelector('[data-a="np-files"]');
  await setPick(names.slice(0, 5).map(f => path.join(A, f)), A);
  await pw.click('[data-a="np-files"]'); let c = await scanned(5);
  ok('Tambah foto: 5 foto pilihan masuk daftar (bukan seluruh folder)', c.on === 5, JSON.stringify(c));
  await pw.click('[data-a="np-photos"]'); c = await scanned(names.length);
  ok('Tambah folder: sisanya ditambahkan tanpa foto ganda', c.all === names.length, JSON.stringify(c));
  await setPick(names.slice(0, 2).map(f => path.join(B, f)), B);
  await pw.click('[data-a="np-files"]'); c = await scanned(names.length + 2);
  ok('Foto bernama sama dari folder lain ikut masuk', c.all === names.length + 2, JSON.stringify(c));
  await until(async () => (await npCount()).thumb === names.length + 2, 20000, 'gambar kecil');
  ok('Setiap foto punya gambar kecil', await pw.evaluate(() => document.querySelectorAll('#npGrid .ws-tile img').length) === names.length + 2);
  await pw.click('#npGrid [data-np="0"]'); c = await npCount(); ok('Klik foto → tidak diproses', c.on === names.length + 1 && c.u === 1, JSON.stringify(c));
  await pw.click('#npGrid [data-np="3"]', { modifiers: ['Shift'] }); c = await npCount(); ok('Shift + klik → rentang 4 foto dikeluarkan', c.on === names.length - 2, JSON.stringify(c));
  await shot('1-pilih-foto');
  await pw.click('[data-a="np-undo"]'); c = await npCount(); ok('Urung pilihan foto', c.on === names.length + 1 && c.r === 1, JSON.stringify(c));
  await pw.keyboard.press('Control+z'); c = await npCount(); ok('Ctrl+Z mengurungkan lagi', c.on === names.length + 2, JSON.stringify(c));
  await pw.keyboard.press('Control+y'); c = await npCount(); ok('Ctrl+Y mengulangi', c.on === names.length + 1, JSON.stringify(c));
  // peta: seret kotak setengah kiri → dikeluarkan; Shift + seret seluruhnya → disertakan
  await pw.locator('#npMap').scrollIntoViewIfNeeded(); let bx = await pw.locator('#npMap').boundingBox();
  await pw.mouse.move(bx.x + 2, bx.y + 2); await pw.mouse.down(); await pw.mouse.move(bx.x + bx.width / 2, bx.y + bx.height - 2, { steps: 4 }); await pw.mouse.up();
  c = await npCount(); const half = c.on; ok('Seret kotak di peta mengeluarkan foto di dalamnya', half < names.length + 1 && half > 0, JSON.stringify(c));
  await pw.locator('#npMap').scrollIntoViewIfNeeded(); bx = await pw.locator('#npMap').boundingBox();
  await pw.keyboard.down('Shift'); await pw.mouse.move(bx.x + 12, bx.y + 6); await pw.mouse.down(); await pw.mouse.move(bx.x + bx.width - 12, bx.y + bx.height - 6, { steps: 4 }); await pw.mouse.up(); await pw.keyboard.up('Shift');
  c = await npCount(); ok('Shift + seret menyertakan kembali', c.on === names.length + 2, JSON.stringify(c));
  await pw.click('#npGrid [data-np="5"]');
  // pilihan proses: sampai awan titik, kualitas rendah, beban hemat
  await pw.click('[data-pq="cloud"]'); await pw.selectOption('#npPc', 'low'); await pw.selectOption('#npFeature', 'medium'); await pw.selectOption('#npBeban', 'hemat');
  await pw.fill('#npName', 'Pilih_Proses');
  const st = await pw.evaluate(() => ({ c: document.querySelector('#npCloud').checked, d: document.querySelector('#npDsm').checked, o: document.querySelector('#npOrthoOn').checked, dis: document.querySelector('#npOrtho').disabled }));
  ok('Tombol "Sampai awan titik" mengatur daftar proses', st.c && !st.d && !st.o && st.dis, JSON.stringify(st));
  await shot('2-pilih-proses');
  await pw.click('[data-a="np-root"]').catch(() => { }); await sleep(200);
  await pw.evaluate((r) => { window.__pg.np().root = r; }, RESULTS_ROOT);
  await pw.click('[data-a="np-create"]');
  let p = await until(async () => (await get()).projects.find(q => q.name === 'Pilih_Proses'), 15000, 'proyek dibuat'); const id = p.id, dir = p.dir;
  p = await waitStatus(pw, id, ['selesai', 'gagal']);   // proyek baru langsung diproses
  const L = imgs(dir), J = jobOf(dir);
  ok('Proyek berisi foto yang dipilih saja; nama ganda diberi awalan folder', L.length === names.length + 1 && !L.includes(names[5]) && L.includes(names[0]) && L.some(f => f.startsWith('foto_sayap_') && f.endsWith(names[0])), L.join(' '));
  ok('Isi foto bernama sama tidak tertukar', fs.statSync(path.join(dir, 'images', 'foto_sayap_' + names[0])).size === fs.statSync(path.join(B, names[0])).size && fs.statSync(path.join(dir, 'images', names[0])).size === fs.statSync(path.join(A, names[0])).size);
  const has = (args, k, v) => { const i = args.indexOf(k); return i >= 0 && (v === undefined || args[i + 1] === v); };
  ok('Argumen ODM sesuai pilihan', has(J.args, '--pc-quality', 'low') && has(J.args, '--feature-quality', 'medium') && has(J.args, '--end-with', 'odm_georeferencing') && has(J.args, '--skip-orthophoto') && !has(J.args, '--dsm') && !has(J.args, '--dtm'), J.args.join(' '));
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'minegeo-job', 'run.json'), 'utf8'));
  ok('Sampai awan titik: selesai tanpa membuat DSM / ortofoto', p.status === 'selesai' && !fs.existsSync(path.join(dir, 'odm_orthophoto', 'odm_orthophoto.tif')) && fs.existsSync(path.join(dir, 'odm_georeferencing')) && !/Running odm_dem/.test(logOf(dir)), `${p.status} ${p.progress.pct} % ${JSON.stringify(cfg.skip)} ${cfg.beban}`);
  ok('Beban & tahap yang dilewati diteruskan ke penjalan', cfg.beban === 'hemat' && cfg.skip.includes('odm_meshing'), JSON.stringify(cfg));
  let d = await ws(id, names.length + 1); await sleep(400); await shot('3-selesai-awan-titik');
  ok('Daftar tahap: tahap yang tidak dipilih ditandai dilewati, tidak "menunggu"', await pw.evaluate(() => { const t = document.querySelector('#pgApp, body').innerText; return !/100 %[\s\S]*menunggu/i.test(t); }));

  // ===== 2. atur proses pada proyek yang sudah ada =====
  await pw.click('[data-a="proc"]'); await pw.waitForSelector('.pg-procdlg'); await pw.click('.pg-procdlg [data-pq="all"]'); await sleep(150); await shot('4-atur-proses');
  await pw.click('.modal-back .btn.primary');
  await until(async () => /--dsm/.test(jobOf(dir).args.join(' ')), 10000, 'opsi tersimpan');
  await sleep(500); p = await waitStatus(pw, id, ['selesai', 'gagal']);
  ok('Atur proses → Semua: DSM, DTM & ortofoto dibuat, tahap lama tidak diulang', p.status === 'selesai' && ['odm_dem/dsm.tif', 'odm_dem/dtm.tif', 'odm_orthophoto/odm_orthophoto.tif'].every(f => fs.existsSync(path.join(dir, f))) && !has(jobOf(dir).args, '--end-with') && !p.dirty, p.status);
  {
    await pgCall(`window.mg.pg.start(${JSON.stringify(id)}, { from: 'odm_orthophoto', manual: true })`);
    await sleep(400); p = await waitStatus(pw, id, ['selesai', 'gagal']);
    const lg = logOf(dir); ok('Ulangi mulai dari ortofoto: hanya tahap itu & sesudahnya', p.status === 'selesai' && /Rerunning from: odm_orthophoto/.test(lg), p.status);
  }

  // ===== 3. hapus / tambah foto, urung & ulangi =====
  d = await ws(id, names.length + 1);
  await pw.evaluate(() => { window.__pg.ws.setBTab('photos'); }); await sleep(300);
  const v = names.slice(1, 3);
  await pw.click(`#wsBottom [data-ph="${v[0]}"]`); await pw.click(`#wsBottom [data-ph="${v[1]}"]`, { modifiers: ['Control'] });
  d = await wsd(); ok('Pilih foto di panel Foto', d.sel.length === 2, d.sel.join(' '));
  await shot('5-pilih-foto-proyek');
  await pw.keyboard.press('Delete'); d = await until(async () => { const q = await wsd(); return q.photos === names.length - 1 ? q : null; }, 8000, 'foto terhapus');
  ok('Del menghapus foto terpilih dari proyek', !imgs(dir).includes(v[0]) && !imgs(dir).includes(v[1]) && d.removed.length === 2 && d.hist.u.length === 1, JSON.stringify(d.hist));
  p = await proj(pw, id); ok('Foto dihapus sesudah diproses → proyek perlu diproses ulang', p.dirty === true);
  await pw.keyboard.press('Control+z'); d = await until(async () => { const q = await wsd(); return q.photos === names.length + 1 && q.hist.r.length === 1 ? q : null; }, 8000, 'urung hapus');
  ok('Ctrl+Z mengembalikan foto yang dihapus', imgs(dir).includes(v[0]) && imgs(dir).includes(v[1]) && !d.removed.length, JSON.stringify(d.hist));
  ok('Sesudah diurungkan proyek tidak perlu diproses ulang', (await proj(pw, id)).dirty === false && !d.dirty);
  await pw.click('[data-w="redo"]'); d = await until(async () => { const q = await wsd(); return q.photos === names.length - 1 && !q.hist.r.length ? q : null; }, 8000, 'ulangi hapus');
  ok('Tombol Ulangi menghapus lagi', !imgs(dir).includes(v[0]));
  await pw.click('[data-w="phback"]'); await until(async () => (await wsd()).photos === names.length + 1, 8000, 'kembalikan'); ok('Kembalikan foto terhapus', imgs(dir).includes(v[1]));
  // tambah foto yang tadinya tidak dipilih
  await setPick([path.join(A, names[5])], A); await pw.click('[data-w="phadd"]');
  d = await until(async () => { const q = await wsd(); return q.photos === names.length + 2 ? q : null; }, 10000, 'tambah foto'); await until(async () => imgs(dir).includes(names[5]), 5000, 'salinan foto baru');
  ok('Tambah foto ke proyek yang sudah ada', true);
  await pw.evaluate(() => window.__pg.ws.doHist(false)); await until(async () => (await wsd()).photos === names.length + 1, 8000, 'urung tambah'); ok('Urung tambah foto', !imgs(dir).includes(names[5]));
  // nonaktif + GCP + penanda ikut riwayat; hapus foto bertanda → penandanya ikut dan kembali saat diurungkan
  await pw.evaluate((n) => window.__pg.ws.enable([n], false), names[3]); d = await wsd(); ok('Nonaktifkan foto masuk riwayat', d.on === names.length && d.hist.u.length > 0);
  await pw.evaluate(() => window.__pg.ws.doHist(false)); d = await wsd(); ok('Urung nonaktif', d.on === names.length + 1 && imgs(dir).includes(names[3]));
  await pw.evaluate((n) => { window.__pg.ws.openPhoto(n); }, names[2]); await sleep(900);
  await pw.evaluate(() => window.__pg.ws.newGcpAt([100, 100])); await sleep(500);
  if (await pw.evaluate(() => !!document.querySelector('.modal-back .btn.primary'))) { await pw.click('.modal-back .btn.primary'); await sleep(400); }
  d = await wsd(); const g1 = d.gcp.points.length, gn = g1 && d.gcp.points[g1 - 1].name; ok('GCP baru dibuat lewat foto', g1 === 1 && !!(d.gcp.marks[gn] || {})[names[2]], JSON.stringify(d.gcp).slice(0, 200));
  await pw.evaluate((n) => window.__pg.ws.removePhotos([n]), names[2]); await until(async () => (await wsd()).photos === names.length, 8000, 'hapus foto bertanda');
  d = await wsd(); ok('Penanda GCP di foto yang dihapus ikut hilang', !(d.gcp.marks[gn] || {})[names[2]]);
  await pw.evaluate(() => window.__pg.ws.doHist(false)); await until(async () => (await wsd()).photos === names.length + 1, 8000, 'urung'); d = await wsd(); ok('… dan kembali saat diurungkan', !!(d.gcp.marks[gn] || {})[names[2]], JSON.stringify(d.hist));
  await pw.evaluate(async () => { const w = window.__pg.ws; while (w.debug().hist.u.length && w.debug().gcp.points.length) await w.doHist(false); }); d = await wsd(); ok('Urung pembuatan GCP', d.gcp.points.length === 0 && d.hist.r.length > 0, JSON.stringify(d.hist));
  await pw.evaluate(() => window.__pg.ws.doHist(true)); await sleep(300); d = await wsd(); ok('Ulangi mengembalikan GCP', d.gcp.points.length === 1, JSON.stringify(d.hist));
  // pilih foto dengan kotak di tampilan Model
  await pw.evaluate(() => { const w = window.__pg.ws; w.setCTab('model'); }); await sleep(800); await pw.evaluate(() => { window.__pg.ws.pcView('top'); window.__pg.ws.select([]); }); await sleep(400);
  await pw.click('[data-w="phsel"]'); await sleep(200); bx = await pw.locator('#wsCenter canvas, #wsView canvas, .ws-pane canvas').first().boundingBox();
  await pw.mouse.move(bx.x + 6, bx.y + 6); await pw.mouse.down(); await pw.mouse.move(bx.x + bx.width - 6, bx.y + bx.height - 6, { steps: 5 }); await pw.mouse.up(); await sleep(300);
  d = await wsd(); ok('Kotak seleksi di tampilan 3D memilih foto', d.sel.length >= names.length - 1, d.sel.length); await shot('6-seleksi-3d'); await pw.keyboard.press('Escape');
  const few = await pw.evaluate(async () => { const w = window.__pg.ws, L = Object.keys(w.debug().q); await w.removePhotos(L.slice(0, L.length - 2)); return w.debug().photos; });
  ok('Tidak bisa menghapus sampai kurang dari 3 foto', few === names.length + 1, few);
  ok('Foto asli di folder sumber tidak berubah sama sekali', srcHash(A) + srcHash(B) === before);
  await pgCall(`window.mg.pg.start(${JSON.stringify(id)})`); p = await waitStatus(pw, id, ['selesai', 'gagal']); ok('Diproses ulang sesudah foto diubah', p.status === 'selesai' && !p.dirty && /Rerunning|--rerun-all|Found \d+ usable/.test(logOf(dir)), p.status);

  // ===== 4. RAM habis di tengah proses =====
  const sel = async (id) => { await until(() => pw.evaluate((id) => { const s = window.__pg.state(); return !!s.projects.find(p => p.id === id); }, id), 10000, 'daftar proyek'); await pw.evaluate((id) => window.__pg.sel(id), id); };
  const mk = async (name) => { const r = await pw.evaluate((o) => window.mg.pg.create(o), { name, root: RESULTS_ROOT, files: names.map(f => path.join(A, f)), opts: { preset: 'standar' } }); if (!r.ok) throw new Error(r.error); return r.id; };
  fakeCfg({ stage_sec: 0.15, mem_fail: { tahap: 'openmvs', kali: 2 } });
  const m1 = await mk('RAM_Pulih'); await sel(m1);
  await until(async () => /RAM habis pada tahap/.test(logOf(path.join(RESULTS_ROOT, 'RAM_Pulih'))), 30000, 'RAM habis'); await sleep(1500); await shot('7-ram-diulang');
  p = await waitStatus(pw, m1, ['selesai', 'gagal'], 90000);
  const lg = logOf(p.dir), th = [...lg.matchAll(/RAM habis pada tahap openmvs/g)].length;
  ok('RAM habis 2× di awan titik → diulang otomatis dan SELESAI', p.status === 'selesai' && th === 2 && p.progress.retry === 2, `${p.status} · ${th}× · ${JSON.stringify(p.progress.notes)}`);
  ok('Tidak ada pesan galat palsu sesudah berhasil', !(p.progress.errors || []).length && !(p.hints || []).length, JSON.stringify([p.progress.errors, p.hints]));
  fakeCfg({ stage_sec: 0.1, mem_fail: { tahap: 'opensfm', kali: 99 } });
  const m2 = await mk('RAM_Gagal'); await sel(m2); p = await waitStatus(pw, m2, 'gagal', 90000);
  const nilai = (t) => [/Memori \(RAM\) tidak cukup/.test(t), !/pertampalan|bertampalan lebih|enough overlap/i.test(t), /tahap Penyelarasan foto/.test(t)]; let txt = '', N = [];      // tampilan menyusul status (diperbarui berkala): ditunggu, bukan jeda tetap
  await until(async () => (N = nilai(txt = await pw.evaluate(() => document.body.innerText))).every(Boolean), 15000, 'sebab RAM').catch(() => {}); await sleep(1200); N = nilai(txt = await pw.evaluate(() => document.body.innerText)); await shot('8-ram-gagal');
  ok('RAM tetap habis → sebabnya disebut RAM, bukan pertampalan foto', N.every(Boolean), JSON.stringify(N) + (N.every(Boolean) ? '' : ' ' + JSON.stringify([p.hints, p.progress.errors, p.progress.stage])));
  fakeCfg({ stage_sec: 0.1 });
  await pgCall(`window.mg.pg.start(${JSON.stringify(m2)})`); p = await waitStatus(pw, m2, ['selesai', 'gagal']); ok('Lanjutkan sesudah RAM lega → selesai', p.status === 'selesai', p.status);

  // ===== 5. versi potong ortofoto, DSM, DTM & awan titik (gambar batas dengan mouse sungguhan) =====
  {
    const OC = require(path.join(ROOT, 'photogram', 'odmcore.js')), G = await import(pathToFileURL(require.resolve('geotiff')).href), md5 = (f) => require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex');
    const dir = (await proj(pw, id)).dir, tif = path.join(dir, 'odm_orthophoto', 'odm_orthophoto.tif'), bak = path.join(dir, 'odm_orthophoto', 'odm_orthophoto.minegeo-utuh.tif'), CUT = path.join(dir, 'minegeo-potong'), cutF = path.join(CUT, 'ortofoto.tif');
    const src = { ortho: tif, dsm: path.join(dir, 'odm_dem', 'dsm.tif'), dtm: path.join(dir, 'odm_dem', 'dtm.tif'), laz: path.join(dir, 'odm_georeferencing', 'odm_georeferenced_model.laz') }, cut = { ortho: cutF, dsm: path.join(CUT, 'dsm.tif'), dtm: path.join(CUT, 'dtm.tif'), laz: path.join(CUT, 'awan-titik.laz') };
    const H0 = Object.fromEntries(Object.entries(src).map(([k, f]) => [k, md5(f)])), same = () => Object.entries(src).every(([k, f]) => md5(f) === H0[k]);
    const rd = async (f) => { const t = await G.fromArrayBuffer(new Uint8Array(fs.readFileSync(f)).buffer), im = await t.getImage(), r = await im.readRasters(), o = im.getOrigin(), s = im.getResolution(); return { w: im.getWidth(), h: im.getHeight(), x: o[0], y: o[1], px: s[0], py: s[1], b: r, n: im.getSamplesPerPixel() }; };
    const las = (f) => { const b = fs.readFileSync(f), off = b.readUInt32LE(96), rl = b.readUInt16LE(105), n = b.readUInt32LE(107) || Number(b.readBigUInt64LE(247)), s = [131, 139, 147].map(q => b.readDoubleLE(q)), o = [155, 163, 171].map(q => b.readDoubleLE(q)); return Array.from({ length: n }, (_, i) => [0, 1, 2].map(k => b.readInt32LE(off + i * rl + 4 * k) * s[k] + o[k])); };
    // beda piksel versi potong terhadap (versi utuh × batas); kosong = 0 (transparan) / nodata
    const diff = (F, B, L, void_) => { const c0 = Math.round((B.x - F.x) / F.px), r0 = Math.round((B.y - F.y) / F.py); let bad = 0, kept = 0; for (let r = 0; r < F.h; r++) for (let c = 0; c < F.w; c++) { const k = OC.cropKeeps(L, F.x + (c + 0.5) * F.px, F.y + (r + 0.5) * F.py), i = r * F.w + c, inb = c >= c0 && r >= r0 && c < c0 + B.w && r < r0 + B.h, j = (r - r0) * B.w + c - c0; for (let q = 0; q < F.n; q++) if ((inb ? B.b[q][j] : void_) !== (k ? F.b[q][i] : void_)) bad++; kept += k; } return { bad, kept }; };
    const F = await rd(tif), CR = () => pw.evaluate(() => window.__pg.ws.crop.state());
    await ws(id); await pw.evaluate(() => { window.__pg.ws.setCTab('ortho'); }); await sleep(1200);
    await pw.click('[data-w="crop"]'); await sleep(500);
    ok('Tombol "Potong hasil" membuka panel di tab Ortho', (await CR()).on && await pw.isVisible('#wsCropBar.on'));
    // letak piksel ortofoto (kolom, baris) di layar
    const at = async (c, r) => pw.evaluate(([E, N]) => { const v = window.__pg.ws.ortho().pz, q = v.toScreen(E, N), b = v.cv.getBoundingClientRect(); return [q[0] + b.left, q[1] + b.top]; }, [F.x + c * F.px, F.y + r * F.py]);
    const drag = async (a, b) => { const p = await at(...a), q = await at(...b); await pw.mouse.move(...p); await pw.mouse.down(); await pw.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 4 }); await pw.mouse.move(...q, { steps: 4 }); await pw.mouse.up(); await sleep(150); };
    const f = (x, y) => [x * F.w, y * F.h];
    await drag(f(0.12, 0.15), f(0.55, 0.8)); let s = await CR();
    ok('Seret = batas persegi', s.L.length === 1 && s.L[0].k === 'rect' && s.pending && Math.abs(OC.ringArea(s.L[0].r) / (0.43 * 0.65 * F.w * F.h * F.px * -F.py) - 1) < 0.03, JSON.stringify(s.L));
    await drag(f(0.55, 0.8), f(0.6, 0.85)); s = await CR(); ok('Seret titik sudut = ukuran persegi berubah, tetap persegi', s.L.length === 1 && Math.abs(OC.ringArea(s.L[0].r) / (0.48 * 0.7 * F.w * F.h * F.px * -F.py) - 1) < 0.03);
    await pw.click('[data-w="cropm"][data-t="out"]'); await pw.click('[data-w="croptool"][data-t="poly"]');
    for (const q of [f(0.25, 0.3), f(0.45, 0.35), f(0.4, 0.6)]) { await pw.mouse.click(...await at(...q)); await sleep(60); }
    ok('Klik = titik poligon', (await CR()).draft === 3); await shot('9a-potong-poligon');
    await pw.keyboard.press('Enter'); await sleep(150); s = await CR(); ok('Enter menutup poligon "Buang di dalam"', s.L.length === 2 && s.L[1].m === 'out' && s.L[1].r.length === 3 && !s.draft);
    await pw.click('[data-w="cropm"][data-t="in"]');
    for (const q of [f(0.7, 0.2), f(0.9, 0.2), f(0.9, 0.5)]) { await pw.mouse.click(...await at(...q)); await sleep(60); }
    await pw.mouse.dblclick(...await at(...f(0.7, 0.5))); await sleep(200); s = await CR(); ok('Klik ganda menutup poligon tanpa titik kembar', s.L.length === 3 && s.L[2].r.length === 4, JSON.stringify(s.L[2]));
    await pw.keyboard.press('Control+z'); await sleep(200); const u1 = (await CR()).L.length; await pw.keyboard.press('Control+y'); await sleep(200); ok('Urung & ulangi batas', u1 === 2 && (await CR()).L.length === 3);
    await shot('9b-potong-batas');
    ok('Belum ada berkas yang dibuat sebelum diterapkan', same() && !fs.existsSync(CUT));
    await sleep(500); await pw.click('[data-w="cropapply"]'); await until(async () => !(await CR()).busy, 60000, 'potong');
    s = await CR();
    if (GPY) {
      const B = await rd(cutF), d = diff(F, B, s.L, 0), kept = d.kept;
      ok('Versi potong ortofoto: semua piksel tepat (di dalam sama persis, di luar kosong), kotak gambar mengecil', d.bad === 0 && B.w < F.w && B.h < F.h && kept > 0, `${F.w}×${F.h} → ${B.w}×${B.h} · ${kept} piksel disisakan · beda ${d.bad}`);
      for (const k of ['dsm', 'dtm']) { const A1 = await rd(src[k]), B1 = await rd(cut[k]), q = diff(A1, B1, s.L, -9999); ok(`Versi potong ${k.toUpperCase()}: ketinggian di dalam batas sama persis, di luar nodata`, q.bad === 0 && B1.w < A1.w && B1.b[0].some(v => v > -9000), `${A1.w}×${A1.h} → ${B1.w}×${B1.h} · beda ${q.bad}`); }
      const P0 = las(src.laz), P1 = las(cut.laz), key = (p) => p.map(v => v.toFixed(3)).join(), W1 = new Set(P1.map(key)), want = P0.filter(p => OC.cropKeeps(s.L, p[0], p[1]));
      ok('Versi potong awan titik: tepat titik di dalam batas', P1.length === want.length && P1.length > 0 && P1.length < P0.length && want.every(p => W1.has(key(p))), `${P0.length} → ${P1.length} titik`);
      ok('Semua berkas asli ODM tidak berubah', same() && !fs.existsSync(bak));
      ok('Status versi potong tampil', Object.keys(s.applied.items).join() === 'ortho,dsm,dtm,laz' && !s.pending && /utuh \+ potong/.test(await pw.evaluate(() => document.querySelector('#wsTree').innerText)), JSON.stringify(s.applied.items));
      const lay = () => pw.evaluate(() => { const L = window.__pg.ws.ortho().o.getLayer(); return L && Math.round((L.box[2] - L.box[0]) * 100); }), fw = Math.round(F.w * F.px * 100), bw = Math.round(B.w * B.px * 100);
      await until(async () => (await lay()) === bw, 10000, 'versi potong tampil'); await sleep(400);
      ok('Sesudah dibuat, versi potong LANGSUNG tampil (panel tertutup)', !s.on && await pw.evaluate(() => document.querySelector('[data-w="ver"]').value) === 'cut'); await shot('9c-potong-hasil');
      await pw.selectOption('[data-w="ver"]', 'full'); await until(async () => (await lay()) === fw, 10000, 'versi utuh'); await shot('9d-utuh');
      ok('Pilihan versi: utuh ⇄ potong', true);
      await pw.selectOption('[data-w="ver"]', 'cut'); await pw.selectOption('[data-w="layer"]', 'dsm'); await until(async () => (await pw.evaluate(() => { const L = window.__pg.ws.ortho().o.getLayer(); return L && L.kind; })) === 'dsm', 10000, 'dsm potong');
      ok('Versi potong juga untuk DSM', (await lay()) < fw && await pw.isVisible('[data-w="ver"]')); await shot('9e-potong-dsm'); await pw.selectOption('[data-w="layer"]', 'ortho');
      // awan titik di tab Model
      await pw.evaluate(() => { window.__pg.ws.setCTab('model'); window.__pg.ws.pcSet({}); }); await sleep(900); const nv = () => pw.evaluate(() => window.__pg.ws.denseShown()); const v1 = await until(nv, 10000, 'awan titik'); const sp = () => pw.evaluate(() => window.__pg.ws.sparseShown()), t1 = await sp(); await shot('9f-model-potong');
      await pw.selectOption('[data-w="ver"]', 'full'); await sleep(400); const v2 = await nv(), t2 = await sp(); await pw.selectOption('[data-w="ver"]', 'cut');
      ok('Tab Model: awan titik & titik ikat versi potong ⇄ utuh', v1 > 0 && v1 < v2 && t1 > 0 && t1 < t2, `rapat ${v1} / ${v2} · titik ikat ${t1} / ${t2}`); await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
      // daftar hasil & ekspor
      const outs = (await proj(pw, id)).outputs.map(o => o.kind); ok('Daftar hasil memuat versi utuh & potong', ['ortho', 'ortho-potong', 'dsm', 'dsm-potong', 'dtm', 'dtm-potong', 'laz', 'laz-potong'].every(k => outs.includes(k)), outs.join());
      ok('Tombol "Masukkan" ada untuk tiap versi', await pw.evaluate(() => ['imp-ortho', 'imp-dem', 'imp-pc'].every(a => document.querySelector(`#wsOut [data-a="${a}"][data-cut]`) && document.querySelector(`#wsOut [data-a="${a}"]:not([data-cut])`))));
      const EXP = path.join(T, 'ekspor potong'); fs.mkdirSync(EXP, { recursive: true });
      await pw.evaluate((d) => localStorage.setItem('mg-pg-export', JSON.stringify({ dir: d, sel: { ortho: { on: true, fmt: 'tif' }, dsm: { on: true, fmt: 'tif' }, dtm: { on: false }, laz: { on: true, fmt: 'laz' } } })), EXP);
      await pw.click('#wsOut [data-a="export"]'); await pw.waitForSelector('.pe-dlg');
      const nm = () => pw.evaluate(() => [...document.querySelectorAll('.pe-name')].map(e => e.innerText.trim().replace(/\s+/g, ' + ')).filter(Boolean)); const n1 = await nm();
      await pw.selectOption('tr[data-kind="ortho"] [data-k="ver"]', 'both'); await pw.selectOption('tr[data-kind="laz"] [data-k="ver"]', 'full'); const n2x = await nm(); await shot('9g-ekspor-versi');
      ok('Dialog ekspor: versi utuh / terpotong / keduanya per jenis data', n1.every(x => /_potong\./.test(x)) && /_ortofoto\.tif \+ .*_ortofoto_potong\.tif/.test(n2x[0]) && /_dsm_potong\.tif$/.test(n2x[1]) && !/_potong/.test(n2x[2]), JSON.stringify([n1, n2x]));
      await pw.evaluate(() => [...document.querySelectorAll('.modal button, .dlg-back button')].find(b => b.textContent.trim() === 'Ekspor').click()); await until(() => pw.evaluate(() => !!document.querySelector('.pe-files')), 30000, 'ekspor');
      const ex = fs.readdirSync(EXP), fx = (re) => { const n = ex.find(q => re.test(q)); return n && md5(path.join(EXP, n)); };
      ok('Berkas ekspor = versi yang dipilih', fx(/_ortofoto\.tif$/) === H0.ortho && fx(/_ortofoto_potong\.tif$/) === md5(cutF) && fx(/_dsm_potong\.tif$/) === md5(cut.dsm) && !fx(/_dsm\.tif$/) && fx(/_awan-titik\.laz$/) === H0.laz, ex.join(', '));
      await pw.evaluate(() => [...document.querySelectorAll('.modal button, .dlg-back button')].find(b => b.textContent.trim() === 'Tutup').click()); await sleep(200);
      // jendela dimuat ulang: batas & status tetap ada
      await pw.evaluate(() => location.reload()); await pw.waitForFunction(() => window.__pg, null, { timeout: 20000 }); await sel(id); await ws(id); await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
      await until(async () => (await CR()).applied, 15000, 'status potongan'); s = await CR(); ok('Batas & status tersimpan sesudah jendela dimuat ulang', s.L.length === 3 && !s.pending); ok('Versi potong tetap yang tampil', await until(async () => (await lay()) === bw, 10000, 'potong lagi'));
      // batas diubah → dipotong ulang dari versi utuh; awan titik tidak ikut
      await pw.evaluate(() => window.__pg.ws.crop.setOn(true)); ok('Panel dibuka lagi: versi utuh tampil supaya batas bisa diperluas', await until(async () => (await lay()) === fw, 10000, 'utuh di panel'));
      await pw.click('[data-w="croprm"][data-i="1"]'); await pw.click('[data-w="cropkind"][data-k="laz"]'); await pw.evaluate(() => window.__pg.ws.crop.apply(false)); const B2 = await rd(cutF); s = await CR();
      let n2 = 0; for (const v of B2.b[3]) if (v) n2++; ok('Batas "buang" dihapus lalu dibuat lagi → bagian itu kembali; hanya hasil yang dicentang dipotong', n2 > kept && same() && !s.pending && !s.applied.items.laz && !fs.existsSync(cut.laz), `${kept} → ${n2} piksel`);
      // proyek v6.14: potongan menggantikan berkas ODM + cadangan utuh → dipisah menjadi dua versi
      { const st0 = fs.statSync(tif), hc = md5(cutF), L = OC.cropList(s.L); fs.renameSync(tif, bak); fs.renameSync(cutF, tif); fs.rmSync(CUT, { recursive: true });
        fs.writeFileSync(path.join(dir, 'minegeo-job', 'minegeo-potong-info.json'), JSON.stringify({ w: B2.w, h: B2.h, fullW: F.w, fullH: F.h, area: 1, sizes: [fs.statSync(tif).size], sig: OC.cropSig(L), shapes: L, at: '2026-12-01T00:00:00' }));
        const f = await pgCall(`window.mg.pg.files(${JSON.stringify(id)})`); ok('Proyek v6.14 (ortofoto tertimpa potongan) → versi utuh kembali & versi potong tetap ada', md5(tif) === H0.ortho && md5(cutF) === hc && !fs.existsSync(bak) && !!f.cut_ortho && f.ortho.size === st0.size, JSON.stringify(f.crop)); }
      // ODM membuat ortofoto baru → potongan lama dinyatakan perlu diterapkan lagi, lalu dipotong dari ortofoto baru
      await pgCall(`window.mg.pg.start(${JSON.stringify(id)}, { from: 'odm_orthophoto', manual: true })`); await waitStatus(pw, id, ['selesai', 'gagal']); await until(async () => (await CR()).stale, 15000, 'potongan basi');
      ok('Hasil dibuat ulang ODM → pengguna diberi tahu, versi potong lama tidak ditawarkan', (await CR()).pending && !(await proj(pw, id)).outputs.some(o => o.kind === 'ortho-potong'));
      for (const [k, f] of Object.entries(src)) H0[k] = md5(f);
      await pw.evaluate(() => window.__pg.ws.crop.apply(false)); s = await CR(); ok('Versi potong dibuat dari hasil baru', !!s.applied && !s.pending && !s.stale);
      await pw.evaluate(() => window.__pg.ws.crop.setOn(true)); await sleep(300); await pw.click('[data-w="croprestore"]'); await until(async () => { const q = await CR(); return !q.busy && !q.applied; }, 30000, 'hapus versi potong'); s = await CR();
      ok('Hapus versi potong: hasil utuh sama persis dengan buatan ODM', same() && !fs.existsSync(CUT) && !s.L.length);
      // komputer mati di antara dua penggantian nama berkas (v6.14)
      fs.renameSync(tif, bak); await pgCall(`window.mg.pg.files(${JSON.stringify(id)})`); ok('Terputus di tengah penggantian berkas v6.14 → ortofoto utuh dipulihkan sendiri', fs.existsSync(tif) && same() && !fs.existsSync(bak));
      const r = await pw.evaluate((id) => window.mg.pg.cropOrtho(id, { shapes: [{ m: 'in', r: [[0, 0], [10, 0], [10, 10]] }] }), id); ok('Batas di luar data → pesan jelas, hasil tidak berubah', r && r.ok === false && /tidak mengenai data/.test(r.error) && same(), r && r.error);
      await pw.evaluate(() => window.__pg.ws.crop.setOn(false));
    } else {
      ok('Tanpa GDAL (ODM tiruan): gagal dengan pesan, ortofoto asli tidak berubah', same() && !fs.existsSync(path.join(CUT, 'info.json')) && !s.applied && s.pending && await pw.evaluate(() => /Pemotongan gagal/.test(document.body.innerText)));
      await pw.evaluate(() => { window.__pg.ws.crop.set([], ''); window.__pg.ws.crop.setOn(false); });
    }

    // ===== 5b. resolusi asli di tab Ortho: ortofoto 3600 × 3000 piksel, tiap piksel berbeda =====
    const big = (file, W, H, px, x0, y0, epsg, pix) => {
      const ent = [], ext = []; let eo = 8; const put = (b) => { const o = eo; ext.push(b); eo += b.length; if (b.length & 1) { ext.push(Buffer.alloc(1)); eo++; } return o; };
      const u16 = (a) => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b; }, f64 = (a) => { const b = Buffer.alloc(a.length * 8); a.forEach((v, i) => b.writeDoubleLE(v, i * 8)); return b; }, u32 = (n, f) => { const b = Buffer.alloc(n * 4); for (let i = 0; i < n; i++) b.writeUInt32LE(f(i), i * 4); return b; };
      const E = (t, ty, n, v) => ent.push([t, ty, n, v]);
      E(256, 4, 1, W); E(257, 4, 1, H); E(258, 3, 4, put(u16([8, 8, 8, 8]))); E(259, 3, 1, 1); E(262, 3, 1, 2);
      const so = eo; const st = put(Buffer.alloc(H * 4)), sc = put(u32(H, () => W * 4));
      E(273, 4, H, st); E(277, 3, 1, 4); E(278, 4, 1, 1); E(279, 4, H, sc); E(284, 3, 1, 1); E(338, 3, 1, 2);
      E(33550, 12, 3, put(f64([px, px, 0]))); E(33922, 12, 6, put(f64([0, 0, 0, x0, y0, 0]))); E(34735, 3, 16, put(u16([1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, epsg])));
      const ifd = eo, data = ifd + 2 + ent.length * 12 + 4; u32(H, i => data + i * W * 4).copy(ext[ext.findIndex((_, i) => ext.slice(0, i).reduce((a, b) => a + b.length, 8) === so)]);
      const hd = Buffer.alloc(8); hd.write('II'); hd.writeUInt16LE(42, 2); hd.writeUInt32LE(ifd, 4); const id_ = Buffer.alloc(2 + ent.length * 12 + 4); id_.writeUInt16LE(ent.length, 0);
      ent.forEach(([t, ty, n, v], i) => { const o = 2 + i * 12; id_.writeUInt16LE(t, o); id_.writeUInt16LE(ty, o + 2); id_.writeUInt32LE(n, o + 4); if (ty === 3 && n === 1) id_.writeUInt16LE(v, o + 8); else id_.writeUInt32LE(v, o + 8); });
      const D = Buffer.alloc(W * H * 4); for (let r = 0, o = 0; r < H; r++) for (let c = 0; c < W; c++, o += 4) { const q = pix(c, r); D[o] = q[0]; D[o + 1] = q[1]; D[o + 2] = q[2]; D[o + 3] = 255; }
      fs.writeFileSync(file, Buffer.concat([hd, ...ext, id_, D]));
    };
    const pix = (c, r) => [(c * 37 + r * 91) & 255, (c * c + r * 13) & 255, ((c ^ r) * 53) & 255], W2 = 3600, H2 = 3000, px2 = F.w * F.px / W2, epsg = (await proj(pw, id)).outputs.crs?.epsg || 32651;
    const asli = fs.readFileSync(tif); big(tif, W2, H2, px2, F.x, F.y, epsg, pix);
    await pw.evaluate(() => window.__pg.ws.loadArtifacts()); await until(() => pw.evaluate((w) => { const L = window.__pg.ws.ortho().o.getLayer(); return L && L.W === w; }, W2), 20000, 'ortofoto besar');
    ok('Pratinjau ortofoto besar tetap ringkas', await pw.evaluate(() => window.__pg.ws.ortho().o.getLayer().bmp.width) === 2048);
    const zoomed = async (z) => {
      // z piksel layar per piksel berkas, sudut kiri-atas = piksel berkas (1500, 1200)
      await pw.evaluate(([z, px, x, y]) => { const v = window.__pg.ws.ortho().pz, s = z / px; v.T = { s, ox: -x * s, oy: y * s, r: 0 }; v.render(); }, [z, px2, F.x + 1500 * px2, F.y - 1200 * px2]);
      await until(() => pw.evaluate(() => window.__pg.ws.ortho().sharp), 20000, 'detail ' + z); await sleep(250);
      return pw.evaluate((z) => { const c = window.__pg.ws.ortho().pz.cv, n = 100, d = c.getContext('2d').getImageData(0, 0, n * z, n * z).data, o = []; for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { const i = 4 * ((Math.floor((r + 0.5) * z)) * n * z + Math.floor((q + 0.5) * z)); o.push([d[i], d[i + 1], d[i + 2]]); } return o; }, z);
    };
    await pw.evaluate(() => { for (const k of ['oPhotos', 'oGcp']) { const e = document.querySelector(`[data-w="show"][data-k="${k}"]`); if (e && e.checked) e.click(); } });
    ok('Selama tingkat resolusi masih dibaca, pratinjau tidak dianggap sudah tajam', await pw.evaluate(async ([px, x, y]) => { const O = window.__pg.ws.ortho(), t = O.o.getLayer().tiles, v = O.pz, s = 1 / px; await t.ready; const L = t.levels; t.levels = null; v.T = { s, ox: -x * s, oy: y * s, r: 0 }; v.render(); await new Promise(r => setTimeout(r, 120)); const a = window.__pg.ws.ortho().sharp; t.levels = L; v.render(); return a === false; }, [px2, F.x + 1500 * px2, F.y - 1200 * px2]));
    for (const z of [1, 4]) { const d = await zoomed(z); let bad = 0; d.forEach((q, i) => { const p = pix(1500 + i % 100, 1200 + Math.floor(i / 100)); if (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) > 3) bad++; }); ok(`Diperbesar ${z}×: yang tampil = piksel asli berkas (bukan pratinjau)`, bad === 0, `beda ${bad} dari 10000 piksel`); }
    await shot('9h-resolusi-asli');
    // yang sudah dimuat tidak dimuat ulang: zoom out → zoom in, geser → kembali, ganti lapisan → kembali
    { const rd = () => pw.evaluate(() => window.__pg.ws.ortho().o.getLayer().tiles.reads), ke = async (z, dx = 0) => { await pw.evaluate(([z, px, x, y]) => { const v = window.__pg.ws.ortho().pz, s = z / px; v.T = { s, ox: -x * s, oy: y * s, r: 0 }; v.render(); }, [z, px2, F.x + (1500 + dx) * px2, F.y - 1200 * px2]); const seketika = await pw.evaluate(() => window.__pg.ws.ortho().sharp); await until(() => pw.evaluate(() => window.__pg.ws.ortho().sharp), 20000, 'detail'); await sleep(150); return seketika; };
      await ke(1); await ke(1, 1400); const n0 = await rd(), T = []; await pw.evaluate(() => window.__pg.ws.ortho().fit()); await sleep(200); T.push(await ke(1)); T.push(await ke(4)); T.push(await ke(1, 1400)); T.push(await ke(1)); ok('Zoom out lalu zoom in / digeser lalu kembali: langsung tajam, tidak dimuat ulang', n0 > 0 && await rd() === n0 && T.every(Boolean), `${n0} petak dibaca, lalu ${await rd() - n0}`); }
    await pw.evaluate(() => window.__pg.ws.ortho().fit());
    // berkas sedang ditulis (terpotong) lalu selesai → muncul sendiri
    const muat = () => pw.evaluate(() => window.__pg.ws.loadArtifacts()), lay3 = () => pw.evaluate(() => { const L = window.__pg.ws.ortho().o.getLayer(); if (!L || L.kind !== 'ortho') return null; const c = document.createElement('canvas'); c.width = L.bmp.width; c.height = L.bmp.height; const x = c.getContext('2d'); x.drawImage(L.bmp, 0, 0); const d = x.getImageData(0, c.height - 1, c.width, 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] === 255; return [c.width, n]; });
    fs.writeFileSync(tif, Buffer.alloc(asli.length, 120)); await muat(); await sleep(700); const kosong = await lay3();
    fs.writeFileSync(tif, asli); ok('Ortofoto belum terbaca (sedang ditulis) → dicoba lagi & muncul sendiri', !kosong && await until(async () => (await lay3() || [])[0] === F.w, 15000, 'muncul lagi'), JSON.stringify(kosong));
    fs.writeFileSync(tif, asli.subarray(0, Math.floor(asli.length * 0.6))); await muat(); await sleep(900); const sebagian = await lay3();
    fs.writeFileSync(tif, asli); await muat(); ok('Berkas selesai ditulis → gambar utuh dibaca lagi, bukan yang sebagian', await until(async () => { const q = await lay3(); return q && q[0] === F.w && q[1] === F.w; }, 15000, 'utuh lagi'), JSON.stringify([sebagian, await lay3()]));

    // ===== 5c. "Ortofoto saja" sementara tampilan terakhir DSM & jendela dibuka selama proses =====
    await pw.evaluate(() => localStorage.setItem('mg-pgws-layer', '"dsm"')); await pw.evaluate(() => location.reload()); await pw.waitForFunction(() => window.__pg, null, { timeout: 20000 });
    fakeCfg({ stage_sec: 0.4 });
    const ro = await pw.evaluate((o) => window.mg.pg.create(o), { name: 'Orto_Saja', root: RESULTS_ROOT, files: names.map(f => path.join(A, f)), opts: { preset: 'standar', cloud: false, dsm: false, dtm: false, ortho: true } });
    await sel(ro.id); await ws(ro.id); await pw.evaluate(() => window.__pg.ws.setCTab('ortho'));
    p = await waitStatus(pw, ro.id, ['selesai', 'gagal']);
    const L3 = await until(() => pw.evaluate(() => { const L = window.__pg.ws.ortho().o.getLayer(); return L && L.kind; }), 15000, 'ortofoto saja'); ok('Ortofoto saja: langsung tampil walau pilihan terakhir DSM', p.status === 'selesai' && L3 === 'ortho' && await pw.evaluate(() => document.querySelector('[data-w="layer"]').value) === 'ortho'); await shot('9i-ortofoto-saja');
    await pw.evaluate(() => localStorage.setItem('mg-pgws-layer', '"ortho"')); await sel(id); await ws(id); fakeCfg({ stage_sec: 0.1 });
  }

  // ===== 6. bahasa Inggris =====
  await pw.evaluate(() => { localStorage.setItem('mg-lang', 'en'); location.reload(); });
  pw = await until(async () => { const w = app.windows().find(x => /photo\.html/.test(x.url())); try { await w.waitForFunction(() => window.__pg, null, { timeout: 3000 }); return w; } catch { return null; } }, 20000, 'muat ulang EN'); watch();
  const bad = new Set(), scan = async () => { for (const t of await pw.evaluate(() => { const re = /\b(foto|proses|diproses|Proses|Pilih|Kosongkan|Balik|Keluarkan|Urung|Ulangi|klik|titik|Awan|awan|Ketelitian|Kualitas|Beban|Batas|Tinggi|Rendah|Sedang|Sangat|Hemat|Seimbang|Penuh|Tanpa|tanpa|Jumlah|tahap|RAM habis|diulang|Hapus|hapus|Tambah|Kembalikan|penyelarasan|terpakai|otomatis|Simpan|Batal|menunggu|dilewati)\b/, out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (n.parentElement.closest('[data-noi18n],script,style,#wsConsole,pre')) continue; const t = n.textContent.trim(); if (t && re.test(t)) out.push(t.slice(0, 90)); } for (const e of document.querySelectorAll('[title]')) if (!e.closest('[data-noi18n]') && re.test(e.title)) out.push('title: ' + e.title.slice(0, 90)); return out; })) bad.add(t); };
  await sleep(500); await pw.evaluate(() => window.__pg.act('new')); await sleep(300); await pw.evaluate(async (L) => window.__pg.addFiles(L), names.map(f => ({ name: f, path: path.join(A, f), size: 1 }))); await scanned(names.length); await sleep(300); await scan(); await shot('9-proyek-baru-en');
  await pw.click('[data-pq="ortho"]'); await sleep(200); await scan();
  await ws(id); await pw.evaluate(() => window.__pg.ws.setBTab('photos')); await sleep(800); await pw.evaluate((n) => window.__pg.ws.removePhotos([n]), names[1]); await sleep(600); await scan(); await shot('10-proyek-en');
  await pw.evaluate(() => { window.__pg.ws.setCTab('ortho'); window.__pg.ws.crop.setOn(true); }); await sleep(700); await scan(); await shot('10b-potong-en'); await pw.evaluate(() => window.__pg.ws.crop.setOn(false));
  await pw.click('[data-a="proc"]'); await pw.waitForSelector('.pg-procdlg'); await sleep(300); await scan(); await shot('11-atur-proses-en');
  ok('Semua bagian baru tampil dalam bahasa Inggris', !bad.size, [...bad].slice(0, 14).join(' | '));
  await pw.evaluate(() => localStorage.setItem('mg-lang', 'id'));
  ok('Tidak ada galat JavaScript di jendela foto', !errs.length, errs.slice(0, 3).join(' | '));
} catch (e) {
  ok('Uji berjalan sampai akhir', false, e.stack || e);
  try { await shot('galat'); console.log(await pw.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '))); } catch { }
}
await quit(); fakeCfg({ stage_sec: 0.5 });
fs.writeFileSync(path.join(OUT, 'laporan-odm-proses.json'), JSON.stringify(results, null, 1));
console.log(`${results.length - failed}/${results.length} lulus · ${OUT}`);
if (process.exitCode === undefined) process.exitCode = failed ? 1 : 0;
setTimeout(() => process.exit(failed ? 1 : 0), 3000).unref();
