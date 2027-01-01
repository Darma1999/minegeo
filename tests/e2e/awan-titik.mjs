// Uji filter awan titik ala RiSCAN di aplikasi Electron sungguhan: buka LAS dari luar → Analisa otomatis → klik objek → filter manual →
// ubah kelas / hapus → terapkan → DSM/DTM → impor & ekspor; lalu analisa pada proyek ODM.
//   node tests/e2e/awan-titik.mjs [--odm <folder ODM>] [--out <folder laporan>] [--las <berkas>]
// Tanpa --odm memakai ODM tiruan. Butuh python + numpy + scipy untuk membuat adegan uji (tests/pc_scene.py). Linux: lewat xvfb-run.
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
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-odm-awan-'));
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

const PY = IS_WIN ? 'python' : 'python3';
const lasN = (f) => { try { const fd = fs.openSync(f, 'r'), b = Buffer.alloc(375); fs.readSync(fd, b, 0, 375, 0); fs.closeSync(fd); if (b.toString('latin1', 0, 4) !== 'LASF') return -1; return b[25] >= 4 && Number(b.readBigUInt64LE(247)) ? Number(b.readBigUInt64LE(247)) : b.readUInt32LE(107); } catch { return -1; } };
const LAS = path.join(T, 'pemindai laser.las'), LAB = path.join(T, 'label.bin');
const N = +execFileSync(PY, ['-B', path.join(HERE, '..', 'pc_scene.py'), LAS, LAB, '30'], { encoding: 'utf8' }), L = fs.readFileSync(LAB);
const errs = [];
let pw, main;
const wsd = () => pw.evaluate(() => window.__pg.ws ? window.__pg.ws.debug() : null);
const shot = (n) => pw.screenshot({ path: path.join(OUT, n + '.png') });
const idle = (ms = 180000, label = 'pekerjaan awan titik') => until(async () => { const d = await wsd(); return d && d.pc && !d.pc.busy && !(d.pc.st && d.pc.st.run && d.pc.st.run.state === 'berjalan') ? d : null; }, ms, label, 400);
const modalOk = async () => { await pw.waitForSelector('.modal-back .btn.primary', { timeout: 10000 }); await pw.click('.modal-back .btn.primary'); };
const cnts = () => pw.evaluate(() => window.__pg.ws.pcCounts());
const pick = (f, d) => app.evaluate(({ dialog }, [f, d]) => { dialog.showOpenDialog = async (w, o) => ({ canceled: false, filePaths: [((o || w).properties || []).includes('openDirectory') ? d : f] }); }, [f, d]);
const watch = () => pw.on('pageerror', e => errs.push(String(e)));

const PART = +arg('--bagian', 0);   // 1 = awan titik luar, 2 = proyek ODM + bahasa Inggris, 0 = semua
// tutup paksa (tanpa dialog 'belum disimpan')
const quit = async () => { const p = app && app.process(); if (!p) return; if (IS_WIN) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { } } else { try { p.kill('SIGKILL'); } catch { } } await until(async () => p.exitCode !== null || p.signalCode !== null, 15000, 'aplikasi tertutup').catch(() => { }); await sleep(500); };
let id;
try {
  fakeCfg({ stage_sec: 0.2 });
  main = await launch(); pw = await photoWin(main); watch();
  await pw.setViewportSize({ width: 1440, height: 900 }).catch(() => { });
  // tanpa komponen ODM: tombol memberi tahu dan membuka halaman komponen
  await pw.click('[data-a="cloud"]'); await sleep(300);
  ok('Tanpa komponen ODM: Buka awan titik mengarahkan ke halaman Komponen ODM', await pw.evaluate(() => !document.querySelector('.modal-back') && !!document.querySelector('[data-a="odm-use"]')));
  const use = await pw.evaluate((d) => window.mg.pg.odmUse(d), ODM); ok('Komponen ODM dikenali', use && use.installed, use && use.testOut);
  await pw.evaluate(() => window.__pg.act('refresh')).catch(() => { });
  await until(() => pw.evaluate(async () => (await window.mg.pg.get()).odm.installed), 10000, 'odm'); await sleep(500);

  if (PART !== 2) {
  // ===== 1. buka LAS dari luar =====
  await pick(LAS, RESULTS_ROOT);
  await pw.click('header [data-a="cloud"]');
  await pw.waitForSelector('.modal-back .pr-dlg [data-k="crs"]', { timeout: 10000 });
  const dlg = await pw.evaluate(() => ({ crs: document.querySelector('.pr-dlg [data-k="crs"]').value, name: document.querySelector('.pr-dlg [data-k="name"]').value, t: document.querySelector('.pr-dlg').innerText }));
  await pw.click('.pr-dlg [data-k="pick"]'); await sleep(300); await shot('1-buka-awan-titik');
  ok('Dialog Buka awan titik: jumlah titik & sistem koordinat terbaca dari berkas', dlg.crs === 'EPSG:32650' && dlg.t.includes(N.toLocaleString('id-ID')), dlg.t.split('\n').slice(0, 2).join(' · '));
  await modalOk();
  const pj = await until(async () => { const p = (await get()).projects.find(x => x.kind === 'awan'); return p && p.status === 'selesai' ? p : p && p.status === 'belumsiap' && p.pcRun && p.pcRun.state === 'gagal' ? p : null; }, 120000, 'awan titik dibuka');
  id = pj.id; const laz = path.join(pj.dir, 'odm_georeferencing', 'odm_georeferenced_model.laz'), bak = laz.replace('.laz', '.minegeo-asli.laz');
  ok('LAS dari luar menjadi proyek awan titik; semua titik tersalin; berkas asli utuh', pj.status === 'selesai' && lasN(laz) === N && lasN(LAS) === N, pj.pcRun && pj.pcRun.msg || `${lasN(laz)} titik`);
  const d1 = await until(async () => { const d = await wsd(); return d && d.id === id && d.dense === N ? d : null; }, 60000, 'titik tampil');
  ok('Titik tampil di tab Model dengan koordinat dari titik asal', Math.abs(d1.denseMean[0]) < 20 && Math.abs(d1.denseMean[1]) < 20 && d1.denseMean[2] > 80 && d1.denseMean[2] < 120, JSON.stringify(d1.denseMean));
  const vis = await pw.evaluate(() => ({ foto: getComputedStyle(document.querySelector('#wsCTabs [data-t="photo"]')).display, ref: getComputedStyle(document.querySelector('#wsBTabs [data-t="ref"]')).display, tree: document.querySelector('#wsTree').innerText }));
  ok('Bagian foto / GCP disembunyikan untuk proyek awan titik', vis.foto === 'none' && vis.ref === 'none' && !/Kamera|GCP|Orto/.test(vis.tree), vis.tree.replace(/\n/g, ' '));

  // ===== 2. analisa otomatis =====
  await pw.click('[data-a="cloud-edit"]');
  await pw.waitForSelector('#wsPcBar.on [data-w="pcanal"]:not([disabled])', { timeout: 15000 });
  const t0 = Date.now(); await pw.click('[data-w="pcanal"]'); await sleep(1500); await shot('2-analisa-berjalan');
  await idle(); const tA = (Date.now() - t0) / 1000;
  const acc = await pw.evaluate((lab) => { const D = window.__pg.ws.pcData(), l = Uint8Array.from(atob(lab), c => c.charCodeAt(0)), W = [2, 6, 5, 18, 7], t = [0, 0, 0, 0, 0], h = [0, 0, 0, 0, 0]; for (let i = 0; i < D.n; i++) { t[l[i]]++; if (D.cls[i] === W[l[i]]) h[l[i]]++; } return D.n === l.length ? h.map((v, i) => +(100 * v / t[i]).toFixed(2)) : null; }, L.toString('base64'));
  ok('Analisa otomatis: tanah ≥ 99 %, alat ≥ 80 %, vegetasi ≥ 95 %, melayang ≥ 99 %, bawah permukaan ≥ 90 %', acc && acc[0] >= 99 && acc[1] >= 80 && acc[2] >= 95 && acc[3] >= 99 && acc[4] >= 90, `${JSON.stringify(acc)} · ${tA.toFixed(1)} dtk`);
  await sleep(400); await shot('3-kelas');
  const c1 = await cnts(), rows = await pw.evaluate(() => document.querySelectorAll('#wsPcBar .ws-pcci').length);
  ok('Daftar kelas berisi jumlah titik; belum ada yang dihapus', rows >= 5 && Object.values(c1.cls).reduce((a, b) => a + b, 0) === N && c1.del === 0 && lasN(laz) === N, JSON.stringify(c1.cls));

  // ===== 3. klik satu objek dengan mouse =====
  await pw.click('[data-w="pctab"][data-t="sel"]'); await pw.click('[data-w="pctool"][data-t="obj"]'); await pw.click('[data-w="top"]'); await sleep(500);
  const box = await pw.evaluate(() => { const r = document.querySelector('.ws-pane[data-pane="model"] canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const tgt = await pw.evaluate(() => { // objek alat terbesar yang tidak tertutup panel: titik tertinggi dekat pusatnya
    const D = window.__pg.ws.pcData(), m = new Map(); for (let i = 0; i < D.n; i++) if (D.obj[i] && D.cls[i] === 6) m.set(D.obj[i], (m.get(D.obj[i]) || 0) + 1);
    const P = window.__pg.ws.pcProject; for (const [o, n] of [...m].sort((a, b) => b[1] - a[1])) { let s = [0, 0]; for (let i = 0; i < D.n; i++) if (D.obj[i] === o) { s[0] += D.points[3 * i]; s[1] += D.points[3 * i + 1]; } let tot = 0; for (let i = 0; i < D.n; i++) if (D.obj[i] === o) tot++; s = s.map(v => v / tot); let b = null, bd = 1e9; for (let i = 0; i < D.n; i++) if (D.obj[i] === o) { const d = Math.hypot(D.points[3 * i] - s[0], D.points[3 * i + 1] - s[1]) - 0.5 * D.points[3 * i + 2]; if (d < bd) { bd = d; b = i; } } const q = P([D.points[3 * b], D.points[3 * b + 1], D.points[3 * b + 2]]); if (q[0] < 0.2 && q[0] > -0.8 && Math.abs(q[1]) < 0.8) return { o, tot, q }; } return null; });
  const cx = box.x + (tgt.q[0] + 1) / 2 * box.w, cy = box.y + (1 - tgt.q[1]) / 2 * box.h;
  await pw.mouse.click(cx, cy); await sleep(400);
  const dO = await wsd(); await shot('4-klik-objek');
  ok('Klik satu titik alat: seluruh objek terpilih (merah)', dO.pc.nSel === tgt.tot, `${dO.pc.nSel} dari ${tgt.tot} titik objek`);
  await pw.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.5); await pw.mouse.down(); await pw.mouse.move(box.x + box.w * 0.35, box.y + box.h * 0.4, { steps: 5 }); await pw.mouse.up(); await sleep(200);
  ok('Seret kiri memutar tampilan tanpa mengubah pilihan (alat Objek)', (await wsd()).pc.nSel === tgt.tot);
  // ubah kelasnya lalu urungkan
  await pw.selectOption('[data-w="pcto"]', '1'); await pw.click('[data-w="pcsetcls"]'); const c2 = await cnts();
  await pw.keyboard.press('Control+z'); const c3 = await cnts();
  ok('Ubah kelas objek terpilih; Ctrl+Z mengembalikan', c2.cls[6] === c1.cls[6] - tgt.tot && c3.cls[6] === c1.cls[6], `${c1.cls[6]} → ${c2.cls[6]} → ${c3.cls[6]}`);
  // kelas yang disembunyikan tidak ikut terpilih
  await pw.click('#wsPcBar input[data-w="pcvis"][data-c="2"]'); await pw.click('[data-w="top"]'); await sleep(300);
  const nH = await pw.evaluate(() => window.__pg.ws.pcSelect([[-2, -2], [2, -2], [2, 2], [-2, 2]], 'new')); await shot('5-tanah-disembunyikan');
  ok('Sembunyikan kelas Tanah lalu seleksi semua: tanah tidak ikut terpilih', nH <= N - c1.cls[2] && nH >= N - c1.cls[2] - c1.cls[18], `${nH} dari ${N} − ${c1.cls[2]} (titik nyasar jauh boleh di luar kotak)`);
  await pw.keyboard.press('Escape'); await pw.click('#wsPcBar input[data-w="pcvis"][data-c="2"]');

  // ===== 4. filter manual =====
  await pw.click('[data-w="pctab"][data-t="filter"]');
  const filt = async (kind, vals, mode = 'new') => { await pw.selectOption('[data-w="pcfk"]', kind); for (const [k, v] of Object.entries(vals)) { await pw.fill(`#wsPcBar [data-w="pcf"][data-k="${k}"]`, String(v)); await pw.press(`#wsPcBar [data-w="pcf"][data-k="${k}"]`, 'Tab'); } await pw.click(`[data-w="pcfil"][data-t="${mode}"]`); await sleep(150); return (await wsd()).pc.nSel; };
  const exp = await pw.evaluate(() => { const D = window.__pg.ws.pcData(); let z = 0, h = 0, t = 0; for (let i = 0; i < D.n; i++) { if (D.z[i] >= 105) z++; if (D.hag[i] >= 200) { h++; if (D.int[i] >= 2000) t++; } } return { z, h, t }; });
  const fz = await filt('z', { a: 105 }), fh = await filt('hag', { a: 2 }), fi = await filt('int', { a: 2000 }, 'and');
  ok('Filter ketinggian, tinggi di atas tanah, lalu saring intensitas', fz === exp.z && fh === exp.h && fi === exp.t, `${fz}/${exp.z} · ${fh}/${exp.h} · ${fi}/${exp.t}`);
  const fg = await filt('green', { a: 0.08 }); await shot('6-filter-kehijauan'); ok('Filter kehijauan memilih tumbuhan', fg > 1000 && fg < N / 2, `${fg}`);
  // ambil contoh warna & bidang dengan klik mouse
  await pw.selectOption('[data-w="pcfk"]', 'rgb'); await pw.click('[data-w="pcpick"][data-t="rgb"]'); await sleep(200); await pw.click('[data-w="top"]'); await sleep(300); await pw.mouse.click(cx, cy); await sleep(300);
  const fr = await filt('rgb', { tol: 45 }); await shot('7-filter-warna'); ok('Filter warna: contoh diambil dengan klik titik', fr > 50, `${fr} titik`);
  await pw.selectOption('[data-w="pcfk"]', 'plane'); await pw.click('[data-w="pcpick"][data-t="plane"]');
  for (const [a, b] of [[0.4, 0.4], [0.55, 0.7], [0.4, 0.65]]) { await pw.mouse.click(box.x + box.w * a, box.y + box.h * b); await sleep(200); }
  const p3 = await pw.evaluate(() => document.querySelector('[data-w="pcpick"][data-t="plane"]').textContent);
  const fp = await filt('plane', { a: -0.3, b: 0.3 }); await shot('8-filter-bidang'); ok('Filter bidang dari 3 titik yang diklik', /✓/.test(p3) && fp > 100 && fp !== fr && fp < N, `${p3} · ${fp} titik`);
  await pw.keyboard.press('Escape');
  await pw.selectOption('[data-w="pcfk"]', 'thin'); await pw.fill('#wsPcBar [data-w="pcf"][data-k="s"]', '0.5'); await pw.press('#wsPcBar [data-w="pcf"][data-k="s"]', 'Tab'); await pw.click('[data-w="pcthin"]'); await sleep(200);
  const dT = await wsd(); await pw.keyboard.press('Control+z'); const dT2 = await wsd();
  ok('Penipisan oktree 0,5 m, lalu diurungkan', dT.pc.nDel > N * 0.7 && dT2.pc.nDel === 0, `${dT.pc.nDel} dibuang`);

  // ===== 5. hapus semua bukan tanah → terapkan → DSM/DTM =====
  await pw.click('[data-w="pctab"][data-t="auto"]'); await pw.click('[data-w="pcng"]'); await sleep(300); await shot('9-bukan-tanah-terpilih');
  await pw.click('[data-w="pcdel"]'); await pw.click('[data-w="pcapply"]'); await sleep(500); const dA = await idle();
  ok('Terapkan: hanya tanah tersisa di LAZ, asli dicadangkan, status diterapkan', lasN(laz) === c1.cls[2] && lasN(bak) === N && dA.pc.st.applied && !dA.pc.pending, `${lasN(laz)} titik · ${JSON.stringify(dA.pc.st.applied && dA.pc.st.applied.classes)}`);
  await pw.click('[data-w="pcdem"]'); await pw.waitForSelector('.modal-back [data-k="res"]'); await pw.selectOption('.modal-back [data-k="res"]', '0.5'); await shot('10-buat-dem'); await modalOk(); await sleep(500); const dD = await idle();
  const pd = await proj(pw, id);
  ok('DSM & DTM dibuat dan muncul di daftar hasil', fs.existsSync(path.join(pj.dir, 'odm_dem', 'dtm.tif')) && ['laz', 'dsm', 'dtm'].every(k => pd.outputs.some(o => o.kind === k)) && dD.pc.st.demSame, pd.outputs.map(o => o.kind).join());
  await pw.evaluate(() => { window.__pg.ws.pcSetOn(false); window.__pg.ws.setCTab('ortho'); });
  await sleep(2500); await pw.evaluate(() => window.__pg.ws.identify({ utm: [542000, 244000] })); await sleep(1500); await shot('11-dtm-identifikasi');
  const pin = await pw.evaluate(() => document.querySelector('#wsPin').innerText);
  ok('Identifikasi di peta DTM: E / N, lintang / bujur dan Z DTM', /542.?000/.test(pin) && /244.?000/.test(pin) && /2[,.]\d{4}/.test(pin) && /DTM/.test(pin), pin.replace(/\n/g, ' ').slice(0, 220));
  // impor DTM & titik ke jendela utama; ekspor
  const nD0 = await main.evaluate(() => window.__mg.S.project.dtms.length);
  await pw.click('[data-a="imp-dem"][data-kind="dtm"]'); await until(() => main.evaluate((n) => window.__mg.S.project.dtms.length > n, nD0), 60000, 'DTM masuk');
  ok('DTM dari awan titik luar masuk ke jendela utama', true);
  await pw.evaluate(() => localStorage.setItem('mg-pg-pcimp', JSON.stringify({ step: 1, agg: 'min', cls: 'all', byClass: true })));
  await pw.click('[data-a="imp-pc"]'); await modalOk(); await until(() => main.evaluate(() => window.__mg.S.project.layers.some(l => /^Awan titik/.test(l.name))), 60000, 'layer titik');
  const zE = await main.evaluate(() => { const l = window.__mg.S.project.layers.find(l => /^Awan titik/.test(l.name)); const p = l.items[0].pts[0]; return [p[0], p[1], p[2]]; });
  ok('Titik tanah masuk ke jendela utama dengan koordinat asli', Math.abs(zE[0] - 542000) < 90 && Math.abs(zE[1] - 244000) < 80 && zE[2] > 60 && zE[2] < 130, JSON.stringify(zE));
  const EX = path.join(T, 'ekspor awan'), rx = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(id)}, { dir: ${JSON.stringify(EX)}, prefix: 'Pit', pcStep: 1, pcAgg: 'min', pcCls: 'all', items: [{ kind: 'laz', fmt: 'str' }, { kind: 'dtm', fmt: 'tif' }] })`), rx2 = await pgCall(`window.mg.pg.exportResults(${JSON.stringify(id)}, { dir: ${JSON.stringify(EX)}, prefix: 'Pit', overwrite: true, items: [{ kind: 'laz', fmt: 'laz' }] })`);
  ok('Ekspor LAZ, STR dan GeoTIFF', fs.existsSync(path.join(EX, 'Pit_awan-titik.str')) && lasN(path.join(EX, 'Pit_awan-titik.laz')) === c1.cls[2] && fs.existsSync(path.join(EX, 'Pit_dtm.tif')), rx && rx.error || rx2 && rx2.error || fs.readdirSync(EX).join());

  // ===== 6. tutup & buka lagi: analisa, suntingan tersimpan; pembukaan yang terputus dilanjutkan =====
  await quit();
  main = await launch(); pw = await photoWin(main); watch(); await pw.setViewportSize({ width: 1440, height: 900 }).catch(() => { });
  await pw.evaluate((i) => window.__pg.sel(i), id); await until(async () => { const d = await wsd(); return d && d.dense === N ? d : null; }, 60000, 'dibuka lagi');
  await pw.evaluate(() => window.__pg.ws.editCloud()); await idle(); const dR = await until(async () => { const d = await wsd(); return d.pc.st && d.pc.st.anal ? d : null; }, 20000, 'analisa tersimpan');
  ok('Sesudah MineGeo ditutup & dibuka: analisa dan suntingan masih ada, tidak dianggap tertunda', dR.pc.ops === 1 && !dR.pc.pending && dR.pc.nDel === N - c1.cls[2], `ops ${dR.pc.ops} · terhapus ${dR.pc.nDel}`);
  await pw.click('[data-w="pcrestore"]'); await modalOk(); await sleep(800); await idle();
  const dZ = await until(async () => { const d = await wsd(); return d.dense === N && d.pc.st && !d.pc.st.anal && !d.pc.st.applied ? d : null; }, 60000, 'kembali asli').catch(() => wsd());
  ok('Kembalikan asli: seluruh titik kembali, analisa dibuang', lasN(laz) === N && !fs.existsSync(bak) && dZ.pc.ops === 0 && dZ.pc.nDel === 0, `${lasN(laz)} titik`);
  const jf = path.join(pj.dir, 'minegeo-job', 'job.json');
  await quit();
  { const j = JSON.parse(fs.readFileSync(jf, 'utf8')); j.cloud.ready = false; j.pc = null; fs.writeFileSync(jf, JSON.stringify(j)); fs.rmSync(laz); }
  main = await launch(); pw = await photoWin(main); watch(); await pw.setViewportSize({ width: 1440, height: 900 }).catch(() => { });
  const pk = await waitStatus(pw, id, 'selesai', 90000);
  ok('Pembukaan yang terputus dilanjutkan otomatis saat MineGeo dibuka', pk.status === 'selesai' && lasN(laz) === N);

  } else {
    const r = await pgCall(`window.mg.pg.cloudCreate(${JSON.stringify({ name: 'pemindai', root: RESULTS_ROOT, file: LAS, crs: '', step: 0 })})`); id = r.id;
    const s = await waitStatus(pw, id, 'selesai', 60000); ok('Awan titik koordinat lokal (tanpa sistem koordinat) terbuka', s.status === 'selesai' && !s.cloud.crs, r.error);
  }
  if (PART !== 1) {
  // ===== 7. analisa pada proyek ODM =====
  if (isFake) {
    const r = await pgCall(`window.mg.pg.create(${JSON.stringify({ name: 'Foto', root: RESULTS_ROOT, photosDir: PHOTOS, opts: { preset: 'standar', dsm: true, dtm: true, threads: 2 } })})`);
    const s = await waitStatus(pw, r.id, ['selesai', 'gagal'], 90000), lz = path.join(s.dir, 'odm_georeferencing', 'odm_georeferenced_model.laz');
    await pw.evaluate((i) => window.__pg.sel(i), r.id); await until(async () => { const d = await wsd(); return d && d.id === r.id && d.dense === 30300 ? d : null; }, 60000, 'PLY ODM');
    await pw.evaluate(() => { window.__pg.ws.pcSetOn(true); window.__pg.ws.pcSet({ tab: 'auto' }); }); await pw.waitForSelector('[data-w="pcanal"]:not([disabled])', { timeout: 15000 });
    await pw.click('[data-w="pcanal"]'); await sleep(800); await idle(); const co = await cnts(); await shot('12-proyek-odm');
    ok('Proyek ODM: analisa memisahkan 300 titik noise dari tanah', co && co.cls[2] >= 29900 && Object.entries(co.cls).reduce((a, [k, v]) => a + (+k === 2 ? 0 : v), 0) >= 299, JSON.stringify(co && co.cls));
    await pw.click('[data-w="pcng"]'); await pw.click('[data-w="pcdel"]'); await pw.click('[data-w="pcapply"]'); await sleep(500); const da = await idle();
    ok('Proyek ODM: noise dihapus dari LAZ ODM, kelas ditulis', lasN(lz) === co.cls[2] && da.pc.st.applied && !da.pc.pending, `${lasN(lz)}`);
  }

  // ===== 8. bahasa Inggris =====
  await pw.evaluate(() => { localStorage.setItem('mg-lang', 'en'); location.reload(); });
  pw = await until(async () => { const w = app.windows().find(x => /photo\.html/.test(x.url())); try { await w.waitForFunction(() => window.__pg, null, { timeout: 3000 }); return w; } catch { return null; } }, 20000, 'muat ulang EN');
  const words = /\b(titik|Titik|Awan|Tanah|tanah|Alat|Vegetasi|Pilih|Hapus|Terapkan|Warna|warna|Kelas|kelas|Bidang|bidang|Jarak|jarak|Ketinggian|Penipisan|Ukuran|Buat|Buka|berkas|Berkas|Sumber|belum|Belum|sudah|Kembalikan|Urungkan|Batal|Seret|Klik|Dari|Sampai|Analisa|Lokal|Folder hasil|Nama|Semua|semua)\b/;
  const bad = new Set(), scan = () => pw.evaluate((src) => { const re = new RegExp(src), out = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (n.parentElement.closest('[data-noi18n],.lname,#list,#wsBBody,script,style')) continue; const t = n.textContent.trim(); if (t && re.test(t)) out.push(t); } for (const e of document.querySelectorAll('[title],[placeholder]')) for (const a of ['title', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v) && !e.closest('[data-noi18n]')) out.push('@' + v); } return out; }, words.source).then(l => l.forEach(t => bad.add(t)));
  await sleep(600); await scan();
  await pick(LAS, RESULTS_ROOT); await pw.click('header [data-a="cloud"]'); await pw.waitForSelector('.pr-dlg [data-k="crs"]'); await sleep(300); await scan(); await shot('13-buka-en'); await pw.click('.modal-back .btn:not(.primary):not([data-k])');
  await pw.evaluate((i) => window.__pg.sel(i), id); await until(async () => { const d = await wsd(); return d && d.dense === N ? d : null; }, 60000, 'EN'); await pw.evaluate(() => window.__pg.ws.editCloud());
  await pw.waitForSelector('[data-w="pcanal"]:not([disabled])'); await pw.click('[data-w="pcadv"]'); await sleep(200); await scan(); await pw.click('[data-w="pcanal"]'); await sleep(800); await scan(); await idle(); await sleep(300); await scan(); await shot('14-otomatis-en');
  await pw.click('[data-w="pctab"][data-t="sel"]'); await sleep(200); await scan(); await pw.click('[data-w="pctab"][data-t="filter"]');
  for (const k of ['rgb', 'green', 'z', 'hag', 'plane', 'int', 'thin']) { await pw.selectOption('[data-w="pcfk"]', k); await sleep(120); await scan(); }
  await shot('15-filter-en'); await pw.click('[data-w="pcdem"]').catch(() => { }); await sleep(400); await scan(); await shot('16-dem-en');
  ok('Seluruh panel & dialog awan titik dalam bahasa Inggris', !bad.size, [...bad].slice(0, 12).join(' | '));
  await pw.evaluate(() => localStorage.setItem('mg-lang', 'id'));
  }
  ok('Tidak ada galat JavaScript di jendela foto', !errs.length, errs.slice(0, 3).join(' | '));
} catch (e) {
  ok('Uji berjalan sampai akhir', false, e.stack || e);
  try { await shot('galat'); console.log(await pw.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '))); } catch { }
}
await quit();
fs.writeFileSync(path.join(OUT, `laporan-awan-titik${PART || ''}.json`), JSON.stringify(results, null, 1));
console.log(`${results.length - failed}/${results.length} lulus · ${OUT}`);
if (process.exitCode === undefined) process.exitCode = failed ? 1 : 0;
setTimeout(() => process.exit(failed ? 1 : 0), 3000).unref();
