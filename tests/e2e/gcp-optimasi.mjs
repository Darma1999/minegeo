// Uji halaman Proyek baru (gulir, peta & daftar foto besar, layar penuh, lokasi terpisah) dan alur GCP ala Metashape dengan ODM tiruan:
// selaraskan dulu → tandai GCP → perkiraan posisi dari penanda → koordinat perkiraan tidak dipakai ODM → Optimalkan dengan GCP → lanjutkan.
//   node tests/e2e/gcp-optimasi.mjs [--out <folder laporan>]     (Linux: lewat xvfb-run)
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
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-gcp-opt-'));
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
  fakeCfg({ stage_sec: 0.12, geser: [3, -2, 1.5] });
  const names = fs.readdirSync(PHOTOS).filter(f => /\.jpe?g$/i.test(f)).sort();
  main = await launch(); pw = await photoWin(main); watch();
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => /photo\.html/.test(x.webContents.getURL())); w.unmaximize(); w.setContentSize(1311, 842); });
  const use = await pw.evaluate((d) => window.mg.pg.odmUse(d), ODM); ok('Komponen ODM dikenali', use && use.installed, use && use.testOut);
  await until(() => pw.evaluate(async () => (await window.mg.pg.get()).odm.installed), 10000, 'odm'); await sleep(500);
  const mk = async (name, o = {}) => { const r = await pw.evaluate((o) => window.mg.pg.create(o), { name, root: RESULTS_ROOT, files: names.map(f => path.join(PHOTOS, f)), opts: { preset: 'standar' }, ...o }); if (!r.ok) throw new Error(r.error); return r.id; };

  // ===== 1. halaman Proyek baru =====
  const a = await mk('Proyek_Lama'); await waitStatus(pw, a, 'selesai'); await ws(a, names.length); await sleep(400);
  await pw.click('header [data-a="new"]'); await pw.waitForSelector('[data-a="np-files"]');
  await setPick([], PHOTOS); await pw.click('[data-a="np-photos"]'); await scanned(names.length); await sleep(400);
  const geo = () => pw.evaluate(() => { const d = document.querySelector('#detail'), r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, b: b.bottom }; }; return { ws: d.classList.contains('ws-host'), over: getComputedStyle(d).overflowY, sh: d.scrollHeight, ch: d.clientHeight, top: d.scrollTop, vw: innerWidth, vh: innerHeight, dbot: d.getBoundingClientRect().bottom, map: r('#npMap'), grid: r('#npGrid'), create: r('[data-a="np-create"]'), beban: r('#npBeban') }; });
  let g = await geo();
  ok('Proyek baru dari ruang kerja proyek yang terbuka: ruang kerja ditutup, halaman bisa digulir', !g.ws && g.over === 'auto' && g.sh > g.ch + 50, `${g.vw}×${g.vh} · isi ${g.sh} / ${g.ch} px`);
  ok('Tombol Buat selalu terlihat tanpa menggulir', g.create.b <= g.dbot + 1 && g.create.y > 0, JSON.stringify(g.create));
  await pw.mouse.move(g.vw / 2 + 100, 120); for (let i = 0; i < 30; i++) await pw.mouse.wheel(0, 200); await sleep(300); g = await geo();
  ok('Roda tetikus menggulir sampai pengaturan paling bawah', g.top + g.ch >= g.sh - 2 && g.beban.b < g.create.y && g.beban.y > 0, `gulir ${Math.round(g.top)} px`); await shot('1-proyek-baru-bawah');
  ok('Peta dan daftar foto jauh lebih besar (dahulu tinggi 200 px & 300 px)', g.map.h > 330 && g.grid.h > 330 && g.map.w > 400, `peta ${Math.round(g.map.w)}×${Math.round(g.map.h)} · daftar ${Math.round(g.grid.w)}×${Math.round(g.grid.h)}`);
  await pw.evaluate((id) => window.__pg.sel(id), a); const back = await until(async () => { const d = await wsd(); return d && d.id === a && d.photos === names.length && await pw.isVisible('#wsBottom') ? d : null; }, 10000, 'buka lagi').catch(() => null); ok('Proyek yang tadi terbuka bisa dibuka lagi', !!back);

  // 492 foto di 5 lokasi terpisah (seperti kasus pengguna)
  await pw.click('header [data-a="new"]'); await setPick([], PHOTOS); await pw.click('[data-a="np-photos"]'); await scanned(names.length);
  await pw.evaluate(() => {
    const n = window.__pg.np(), b = n.files[0]; let k = 0; n.files.length = 0;
    for (const [x, y, m, w] of [[0, 0, 149, 12], [2400, 1500, 120, 12], [900, 4000, 100, 10], [2000, 7000, 80, 10], [2900, 9000, 43, 8]]) for (let i = 0; i < m; i++, k++) { const nm = `DJI_${String(k).padStart(4, '0')}.JPG`; n.files.push({ ...b, name: nm, path: '/foto/' + nm, on: true, exif: { ...b.exif, lat: 0.75 + (y + Math.floor(i / w) * 26) / 110574, lon: 124.3 + (x + (i % w) * 28) / 111320 } }); }
    window.__pg.npPick([], true);
  });
  const st = () => pw.evaluate(() => { const n = window.__pg.np(); return { on: n.files.filter(f => f.on).length, u: n.undo.length, areas: n.areas.map(x => x.n), warn: document.querySelector('#npEst').innerText, grid: document.querySelector('#npGrid').scrollTop, tiles: document.querySelectorAll('#npGrid .ws-tile').length }; });
  let s = await st(); ok('5 lokasi pemotretan terpisah dikenali', JSON.stringify(s.areas) === '[149,120,100,80,43]' && /5 lokasi terpisah/.test(s.warn), JSON.stringify(s.areas));
  await pw.click('[data-pk="aonly"][data-i="0"]'); s = await st(); ok('"Hanya ini" pada lokasi → foto lokasi lain dikeluarkan sekaligus', s.on === 149 && !/lokasi terpisah/.test(s.warn));
  await pw.click('[data-a="np-undo"]'); s = await st(); ok('Satu kali Urung mengembalikan semuanya', s.on === 492);
  await pw.click('[data-pk="full"]'); await sleep(300); g = await geo(); ok('Layar penuh: peta + daftar memenuhi jendela', g.map.h > g.vh * 0.65 && g.map.w + g.grid.w > g.vw * 0.93, `peta ${Math.round(g.map.w)}×${Math.round(g.map.h)} · daftar ${Math.round(g.grid.w)}×${Math.round(g.grid.h)}`); await shot('2-layar-penuh');
  // zum ke satu lokasi, seret kotak "Hanya ini", roda tetikus, geser
  await pw.click('[data-pk="azoom"][data-i="1"]'); await pw.click('[data-pk="mode"][data-m="only"]'); await sleep(150);
  const M = async (fx, fy) => { const b = await pw.locator('#npMap').boundingBox(); return [b.x + b.width * fx, b.y + b.height * fy]; };
  const drag = async (p, q, o = {}) => { await pw.mouse.move(...p); await pw.mouse.down(o); await pw.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); await pw.mouse.move(...q); await pw.mouse.up(o); await sleep(120); };
  await drag(await M(0.005, 0.005), await M(0.9, 0.995)); s = await st(); ok('Kotak "Hanya ini" di peta yang diperbesar', s.on > 60 && s.on <= 120, `${s.on} foto`);
  const on1 = s.on; await pw.click('[data-pk="mode"][data-m="off"]'); await drag(await M(0.5, 0.5), await M(0.3, 0.4), { button: 'right' }); s = await st(); ok('Seret tombol kanan menggeser peta, pilihan tidak berubah', s.on === on1);
  await pw.mouse.move(...await M(0.5, 0.5)); await pw.mouse.wheel(0, -300); await sleep(150); await drag(await M(0.2, 0.2), await M(0.8, 0.8)); s = await st(); ok('Zum roda tetikus + kotak "Keluarkan"', s.on < on1 && s.on > 0, `${on1} → ${s.on}`); await shot('3-peta-zum');
  await pw.evaluate(() => { document.querySelector('#npGrid').scrollTop = 900; }); await sleep(100); const y0 = (await st()).grid, t0 = await pw.evaluate(() => { const g = document.querySelector('#npGrid').getBoundingClientRect(); const e = document.elementFromPoint(g.left + 60, g.top + 80).closest('[data-np]'); e.click(); return e.dataset.np; });
  s = await st(); ok('Memilih foto tidak menggeser daftar kembali ke atas', y0 > 500 && Math.abs(s.grid - y0) < 2 && s.on > 0, `foto ${t0} · gulir ${y0} → ${s.grid}`);
  await pw.keyboard.press('Escape'); await sleep(200); ok('Esc menutup layar penuh', !await pw.evaluate(() => document.querySelector('#npPhotos').classList.contains('np-full')));

  // ===== 2. selaraskan dulu =====
  await pw.click('[data-a="np-clear"]'); await setPick([], PHOTOS); await pw.click('[data-a="np-photos"]'); await scanned(names.length); await pw.fill('#npName', 'Selaras_Dulu');
  await pw.evaluate((r) => { window.__pg.np().root = r; }, RESULTS_ROOT); await pw.click('[data-a="np-align"]');
  let p = await until(async () => (await get()).projects.find(q => q.name === 'Selaras_Dulu'), 15000, 'proyek dibuat'); const id = p.id, dir = p.dir, J = () => jobOf(dir), R = () => JSON.parse(fs.readFileSync(path.join(dir, 'minegeo-job', 'run.json'), 'utf8'));
  p = await waitStatus(pw, id, ['selesai', 'gagal']); await ws(id, names.length); await sleep(900);
  ok('Buat & selaraskan foto dulu: berhenti sesudah penyelarasan', p.alignOnly && p.statusLabel === 'Penyelarasan selesai' && R().align && !/Running openmvs/.test(logOf(dir)) && !fs.existsSync(path.join(dir, 'odm_orthophoto')), p.statusLabel);
  const stx = () => pw.evaluate(() => document.querySelector('#wsStatus').innerText); await until(async () => /Lanjutkan pengolahan/.test(await stx()), 6000, 'tombol lanjutkan').catch(() => { });
  ok('Tombol lanjutkan & petunjuk GCP tampil', /Lanjutkan pengolahan/.test(await stx()) && p.canOpt, (await stx()).slice(0, 300)); await until(async () => (await wsd()).aligned === names.length - 1, 10000, 'kamera selaras');

  // ===== 3. tandai GCP di foto dulu =====
  // piksel sebenarnya titik di foto ke-i (make-photos.py: 16 piksel/m, tegak lurus)
  const GCPS = [[30, 10], [10, 30], [50, 30], [10, 10]], px = (i, [e, n]) => [320 + (e - (i % 4) * 20) * 16, 240 - (n - Math.floor(i / 4) * 20) * 16], inside = (q) => q[0] > 8 && q[0] < 632 && q[1] > 8 && q[1] < 472;
  const seen = (G) => names.map((n, i) => ({ n, i, q: px(i, G) })).filter(o => o.i < names.length - 1 && inside(o.q));
  const gtxt = () => { try { return fs.readFileSync(path.join(dir, 'gcp_list.txt'), 'utf8'); } catch { return ''; } }, UT = [277412.986, 9944701.051];
  const open = async (n) => { await pw.evaluate((n) => window.__pg.ws.openPhoto(n), n); await sleep(500); };
  const est = (n) => pw.evaluate((n) => window.__pg.ws.estimates(n), n);
  await pw.evaluate(() => window.__pg.ws.setBTab('ref')); const first = [];
  for (let k = 0; k < 4; k++) {
    const V = seen(GCPS[k]); if (V.length < 3) throw new Error('foto GCP kurang');
    await open(V[0].n); await pw.evaluate((q) => window.__pg.ws.newGcpAt(q), V[0].q); await sleep(150);
    const nm = (await wsd()).gcp.points[k].name;
    // perkiraan di foto lain sesudah 1 dan 2 penanda, dibandingkan letak sebenarnya
    const D = async (o) => { const e = (await est(o.n)).find(x => x.name === nm); return e ? { d: Math.hypot(e.xy[0] - o.q[0], e.xy[1] - o.q[1]), src: e.src } : null; };
    const d1 = await D(V[2]); await pw.evaluate(([g, n, q]) => window.__pg.ws.setMark(g, n, q), [nm, V[1].n, V[1].q]); const d2 = await D(V[2]);
    first.push({ nm, d1, d2, V });
  }
  ok('Ditandai di 2 foto → letak di foto lain dihitung dari penanda (lingkaran hijau)', first.every(f => f.d2 && f.d2.src === 'mark' && f.d2.d < 14), first.map(f => f.d2 && f.d2.d.toFixed(1)).join(' · ') + ' px');
  let d = await wsd(); await sleep(700); await shot('4-koordinat-perkiraan');
  ok('GCP dari foto ditandai "koordinat perkiraan"', d.gcp.points.every(q => (q.est || []).length === 3) && await pw.evaluate(() => document.querySelectorAll('.ws-gcp input.ws-aprx').length) === 12);
  for (const f of first) for (const o of f.V.slice(2)) await pw.evaluate(([g, n, q]) => window.__pg.ws.setMark(g, n, q), [f.nm, o.n, o.q]);
  await sleep(700); p = await proj(pw, id);
  ok('Koordinat perkiraan tidak masuk gcp_list.txt dan proyek tidak dianggap berubah', !gtxt() && !p.dirty && !p.gcp && /masih perkiraan/.test(await pw.evaluate(() => document.querySelector('.ws-gwarn').innerText)));
  await pw.evaluate(() => { window.__pg.act('start'); }); await sleep(500); p = await waitStatus(pw, id, ['selesai', 'gagal']);
  ok('Lanjutkan pengolahan: penyelarasan tidak diulang, ODM berjalan tanpa GCP perkiraan', p.status === 'selesai' && !p.alignOnly && !J().args.includes('--gcp') && !R().align && !/Rerun/.test(logOf(dir)) && fs.existsSync(path.join(dir, 'odm_orthophoto', 'odm_orthophoto.tif')), J().args.join(' '));

  // ===== 4. ketik koordinat ukur (papan ketik sungguhan, pindah sel dengan Tab) =====
  await ws(id); await pw.evaluate(() => window.__pg.ws.setBTab('ref')); await sleep(300);
  const cell = (i, k) => pw.locator(`.ws-gcp [data-g="${i}"] [data-k="${k}"]`), truth = GCPS.map(([e, n]) => [UT[0] + e, UT[1] + n, 100]);
  const type = async (i, n = 3) => { await cell(i, 'x').click(); for (const v of truth[i].slice(0, n)) { await pw.keyboard.press('Control+a'); await pw.keyboard.type(v.toFixed(3).replace('.', ',')); await pw.keyboard.press('Tab'); await sleep(120); } };
  await type(0, 2); d = await wsd(); await sleep(600);
  ok('X dan Y diketik, Z belum → titik tetap belum dipakai', JSON.stringify(d.gcp.points[0].est) === '["z"]' && !gtxt() && await pw.evaluate(() => document.activeElement.dataset.k) === 'z', JSON.stringify(d.gcp.points[0]));
  await cell(0, 'z').click(); await pw.keyboard.press('Control+a'); await pw.keyboard.type('100'); await pw.keyboard.press('Tab'); await sleep(150); for (const i of [1, 2, 3]) await type(i);
  d = await wsd(); await sleep(900); p = await proj(pw, id); await shot('5-koordinat-ukur');
  ok('Semua X, Y, Z diketik → GCP dipakai ODM & proyek perlu diproses ulang', d.gcp.points.every((q, i) => !q.est && Math.abs(q.x - truth[i][0]) < 2e-3 && Math.abs(q.y - truth[i][1]) < 2e-3 && q.z === 100) && new Set(gtxt().trim().split('\n').slice(1).map(l => l.split(' ')[6])).size === 4 && p.dirty && p.canOpt, `${gtxt().trim().split('\n').length - 1} baris`);
  const e0 = d.markers || await pw.evaluate(() => window.__pg.ws.markers()); ok('Galat GCP sebelum optimasi = galat GPS (± 3,9 m)', e0.length === 4 && e0.every(q => q.tot > 3 && q.tot < 5), e0.map(q => q.tot.toFixed(2)).join(' · ') + ' m');
  const far = []; for (const f of first) for (const o of f.V) { const e = (await est(o.n)).find(x => x.name === f.nm); far.push(Math.hypot(e.xy[0] - o.q[0], e.xy[1] - o.q[1])); } ok('Koordinat ukur yang beda 3,9 m dari GPS tidak menggeser perkiraan di foto', Math.max(...far) < 14, `terjauh ${Math.max(...far).toFixed(1)} px (dari koordinat: ± 58 px)`);

  // ===== 5. optimalkan dengan GCP =====
  ok('Tombol "Optimalkan dengan GCP" tampil di peringatan & tab Referensi', await pw.locator('[data-a="optimal"]').count() === 2);
  await pw.click('#wsStatus [data-a="optimal"]'); await sleep(300); await shot('6-dialog-optimasi');
  ok('Dialog menyebut GCP yang dipakai dan hasil lama yang dibuat ulang', /4 GCP/.test(await pw.evaluate(() => document.querySelector('.modal-back').innerText)) && /posisi kamera lama/.test(await pw.evaluate(() => document.querySelector('.modal-back').innerText)));
  await pw.click('.modal-back button:has-text("Kamera saja")'); await sleep(500); p = await waitStatus(pw, id, ['selesai', 'gagal']); await ws(id); await sleep(1200);
  ok('Kamera saja: penyelarasan lama dipakai lagi dengan GCP, berhenti untuk diperiksa', p.status === 'selesai' && p.alignOnly && !p.dirty && R().optimal && R().align && J().args.includes('--gcp') && /optimalkan dari penyelarasan lama \(ada\)/.test(logOf(dir)) && !fs.existsSync(path.join(dir, 'odm_orthophoto')), p.statusLabel);
  await until(async () => (await pw.evaluate(() => window.__pg.ws.markers())).every(q => q.tot < 1), 10000, 'galat baru').catch(() => { }); const e1 = await pw.evaluate(() => window.__pg.ws.markers()); ok('Galat GCP turun sesudah optimasi', e1.length === 4 && e1.every(q => q.tot < 1), e1.map(q => q.tot.toFixed(2)).join(' · ') + ' m'); await shot('7-sesudah-optimasi');
  await pw.click('#wsStatus [data-a="start"]'); await sleep(500); p = await waitStatus(pw, id, ['selesai', 'gagal']); ok('Lanjutkan → ortofoto & DSM dibuat, kamera tidak dihitung lagi', p.status === 'selesai' && !p.alignOnly && !R().optimal && fs.existsSync(path.join(dir, 'odm_orthophoto', 'odm_orthophoto.tif')) && J().runs.length === 4, JSON.stringify(J().runs.map(r => [r.fresh, r.align, r.optimal])));
  // langsung sampai selesai
  await ws(id); await pw.evaluate(() => window.__pg.ws.setBTab('ref')); await sleep(300); await pw.click('#wsBTools [data-a="optimal"]'); await sleep(200); await pw.click('.modal-back .btn.primary'); await sleep(500); p = await waitStatus(pw, id, ['selesai', 'gagal']);
  ok('Optimalkan & lanjutkan semua', p.status === 'selesai' && !p.alignOnly && R().optimal && !R().align && fs.existsSync(path.join(dir, 'odm_orthophoto', 'odm_orthophoto.tif')));
  // syarat optimasi
  await pw.evaluate(([id, n]) => window.mg.pg.photoEnable(id, [n], false), [id, names[2]]); p = await proj(pw, id); ok('Daftar foto berubah → optimasi tidak ditawarkan (harus diselaraskan ulang)', !p.canOpt && p.dirty);
  await pw.evaluate(([id, n]) => window.mg.pg.photoEnable(id, [n], true), [id, names[2]]); p = await proj(pw, id); ok('Foto dikembalikan → bisa dioptimalkan lagi', p.canOpt && !p.dirty);
  const o1 = p.opts; await pw.evaluate(([id, o]) => window.mg.pg.setOpts(id, { ...o, feature: 'low' }), [id, o1]); p = await proj(pw, id); ok('Ketelitian penyelarasan berubah → optimasi tidak ditawarkan', !p.canOpt); await pw.evaluate(([id, o]) => window.mg.pg.setOpts(id, { ...o, feature: 'high' }), [id, o1]);

  // ===== 6. bahasa Inggris =====
  await pw.evaluate(() => { localStorage.setItem('mg-lang', 'en'); location.reload(); });
  pw = await until(async () => { const w = app.windows().find(x => /photo\.html/.test(x.url())); try { await w.waitForFunction(() => window.__pg, null, { timeout: 3000 }); return w; } catch { return null; } }, 20000, 'muat ulang EN'); watch();
  const bad = new Set(), scan = async () => { for (const t of await pw.evaluate(() => { const re = /\b(foto|proses|diproses|Proses|Pilih|Kosongkan|Balik|Keluarkan|Sertakan|Hanya|Geser|Selesai|lokasi|Lanjutkan|Selaraskan|selaraskan|Optimalkan|koordinat|perkiraan|ketik|Penyelarasan|selesai|dipakai|kamera|Kamera|galat|dari|yang|belum|titik|layar|Kecil|Besar|Perbesar|Perkecil)\b/, o = []; const w = document.createTreeWalker(document.querySelector('#pgApp'), 4); const mb = document.querySelector('.modal-back'); const go = (w) => { let n; while ((n = w.nextNode())) { const e = n.parentElement; if (!e || e.closest('[data-noi18n],script,style,pre')) continue; if (re.test(n.nodeValue)) o.push(n.nodeValue.trim().slice(0, 70)); } }; go(w); if (mb) go(document.createTreeWalker(mb, 4)); for (const e of document.querySelectorAll('[title]')) if (!e.closest('[data-noi18n]') && !e.hasAttribute('data-noi18n') && re.test(e.title)) o.push('title: ' + e.title.slice(0, 70)); return o; })) bad.add(t); };
  await sleep(500); await pw.evaluate(() => window.__pg.act('new')); await sleep(300); await pw.evaluate(async (L) => window.__pg.addFiles(L), names.map(f => ({ name: f, path: path.join(PHOTOS, f), size: 1 }))); await scanned(names.length);
  await pw.evaluate(() => { const n = window.__pg.np(); n.files.forEach((f, i) => { if (i > 5) f.exif = { ...f.exif, lat: f.exif.lat + 0.02 }; }); window.__pg.npPick([], true); }); await sleep(300); await scan(); await pw.click('[data-pk="full"]'); await sleep(200); await scan(); await shot('8-layar-penuh-en'); await pw.keyboard.press('Escape');
  await ws(id); await pw.evaluate(() => window.__pg.ws.setBTab('ref')); await sleep(500); await open(names[1]); await pw.evaluate(() => window.__pg.ws.newGcpAt([200, 200])); await sleep(600); await scan(); await pw.evaluate(() => { window.__pg.act('optimal'); }); await sleep(300); await scan(); await shot('9-optimasi-en'); await pw.keyboard.press('Escape');
  ok('Semua bagian baru tampil dalam bahasa Inggris', !bad.size, [...bad].slice(0, 14).join(' | '));
  await pw.evaluate(() => localStorage.setItem('mg-lang', 'id'));
  ok('Tidak ada galat JavaScript di jendela foto', !errs.length, errs.slice(0, 3).join(' | '));
} catch (e) {
  ok('Uji berjalan sampai akhir', false, e.stack || e);
  try { await shot('galat'); console.log(await pw.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '))); } catch { }
}
await quit(); fakeCfg({ stage_sec: 0.5 });
fs.writeFileSync(path.join(OUT, 'laporan-gcp-optimasi.json'), JSON.stringify(results, null, 1));
console.log(`${results.length - failed}/${results.length} lulus · ${OUT}`);
if (process.exitCode === undefined) process.exitCode = failed ? 1 : 0;
setTimeout(() => process.exit(failed ? 1 : 0), 3000).unref();
