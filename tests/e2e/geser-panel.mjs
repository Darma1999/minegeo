// Uji garis pemisah panel di Electron dengan seretan mouse sungguhan: proyek kosong, banyak layer, jendela pendek, klik dua kali, lebar panel.
//   node tests/e2e/geser-panel.mjs [--out <folder>] [--lang en] [--size 1366x728]     (Linux: lewat xvfb-run)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), { _electron: electron } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..'), IS_WIN = process.platform === 'win32', arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-geser-')), OUT = path.resolve(arg('--out', path.join(T, 'laporan'))), HOME = path.join(T, 'home'), lang = arg('--lang', 'id'), SIZE = arg('--size', '1366x728').split('x').map(Number); fs.mkdirSync(OUT, { recursive: true });
const env = { ...process.env }; if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); } else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const lic = JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() }), PROF = path.join(T, 'profil'); fs.mkdirSync(PROF, { recursive: true }); fs.writeFileSync(path.join(PROF, 'license.json'), lic);
const upd = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater'); fs.mkdirSync(upd, { recursive: true }); fs.writeFileSync(path.join(upd, 'state.json'), JSON.stringify({ autoCheck: false }));
let bad = 0, n = 0; const ok = (nm, c, x = '') => { n++; if (!c) bad++; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${nm}${x !== '' ? '  — ' + x : ''}`); }, sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, label) => { const t0 = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('waktu habis: ' + label); await sleep(100); } };

const errs = [], app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [...(IS_WIN ? [] : ['--no-sandbox']), '--user-data-dir=' + PROF, ROOT], cwd: ROOT, env });
const hard = setTimeout(() => { console.log('GAGAL  batas waktu uji'); app.process().kill('SIGKILL'); process.exit(1); }, 240000);
let code = 1, w; try {
  w = await until(() => app.windows().find(x => /index\.html/.test(x.url())), 60000, 'jendela utama'); await w.waitForFunction(() => window.__mg, null, { timeout: 60000 }); w.setDefaultTimeout(8000); w.on('pageerror', e => errs.push(String(e)));
  const size = (z) => app.evaluate(({ BrowserWindow }, s) => { const q = BrowserWindow.getAllWindows().find(x => /index/.test(x.webContents.getURL())); q.unmaximize(); q.setMinimumSize(400, 300); q.setSize(...s); }, z); await size(SIZE);
  const ev = (f, a) => w.evaluate(f, a), shot = (nm) => w.screenshot({ path: path.join(OUT, `${nm}-${lang}.png`) }), reload = async () => { await w.reload(); await w.waitForFunction(() => window.__mg, null, { timeout: 60000 }); await sleep(400); };
  await ev((l) => { localStorage.setItem('mg-lang', l); localStorage.setItem('mg-theme', 'dark'); }, lang); await reload();
  const G = () => ev(() => Object.fromEntries([...document.querySelectorAll('main .panel')].filter(p => p.getClientRects().length).map(p => { const r = p.getBoundingClientRect(); return [p.dataset.panel, { y: r.top, h: r.height, b: r.bottom, x: r.left, w: r.width }]; })));
  const at = async (k) => { const b = await w.locator(`.panel[data-panel="${k}"] > .hsplit`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const seret = async (k, dy) => { const [x, y] = await at(k); await w.mouse.move(x, y); await w.mouse.down(); await w.mouse.move(x, y + dy / 2, { steps: 4 }); await w.mouse.move(x, y + dy, { steps: 4 }); const cur = await ev(() => getComputedStyle(document.body).cursor); await w.mouse.up(); await sleep(60); return cur; };
  const dekat = (a, b, t = 2) => Math.abs(a - b) <= t, r0 = (o) => Object.entries(o).map(([k, v]) => k + ' ' + Math.round(v.h)).join(' · ');

  // ---- 1. proyek kosong (laporan pengguna: garis di antara DTM dan Citra menyala tetapi tidak bergerak)
  const a = await G(); let c = await seret('img', 120), b = await G(); await shot('01-kosong-turun');
  ok('Proyek kosong: garis DTM | Citra ikut kursor ke bawah', dekat(b.img.y, a.img.y + 120) && dekat(b.dtm.h, a.dtm.h + 120) && dekat(b.layers.h, a.layers.h), r0(a) + ' → ' + r0(b)); ok('Kursor tetap tanda geser selama menyeret', c === 'row-resize', c);
  await seret('img', -60); c = await G(); ok('… dan ke atas', dekat(c.img.y, b.img.y - 60), r0(c));
  const sisa = Math.floor(await ev(() => document.querySelector('#left').getBoundingClientRect().bottom) - c.img.b), dy = Math.min(40, sisa - 4);   // tinggi kolom berbeda di tiap sistem
  await seret('dtm', dy); b = await G(); ok('Garis Layer | DTM ikut kursor, DTM dan Citra bergeser utuh selama masih ada tempat', dy >= 15 && dekat(b.dtm.y, c.dtm.y + dy) && dekat(b.dtm.h, c.dtm.h) && dekat(b.img.h, c.img.h), r0(b));
  await reload(); c = await G(); ok('Tinggi panel diingat setelah MineGeo dibuka lagi', ['layers', 'dtm', 'img'].every(k => dekat(c[k].h, b[k].h, 1)), r0(c));
  await seret('img', 3000); b = await G(); const kol = await ev(() => document.querySelector('#left').getBoundingClientRect().bottom); ok('Ditarik melewati bawah: semua panel tetap terlihat', b.img.b <= kol + 1 && b.img.h >= 34 && b.layers.h >= 34, r0(b));
  await seret('img', -3000); b = await G(); ok('Ditarik melewati atas: tidak ada panel yang hilang', Object.values(b).every(p => p.h >= 34) && b.img.b <= kol + 1, r0(b)); await shot('02-mentok-atas');
  for (const k of ['img', 'dtm']) { const [x, y] = await at(k); await w.mouse.dblclick(x, y); await sleep(60); } b = await G(); ok('Klik dua kali: tinggi otomatis seperti semula', ['layers', 'dtm', 'img'].every(k => dekat(b[k].h, a[k].h, 1)), r0(b));

  // ---- 2. dikecilkan saat kosong, lalu terisi
  await seret('img', -3000); await ev(() => { const { S, emit } = window.__mg, l = S.project.layers[0]; l.name = 'Topo'; l.items.push({ id: 'u1', type: 'points', sn: 1, pts: [[0, 0, 1], [90, 0, 2], [90, 90, 3], [0, 90, 2], [40, 50, 5]] }); emit('changed'); });
  await ev(() => { window.__mg.run('dtm-new'); }); await w.waitForSelector('.modal-back .modal'); await w.locator('.modal-back .modal .modal-foot .btn.primary').last().click(); await until(() => ev(() => document.querySelectorAll('#dtmList .lname').length), 15000, 'DTM jadi'); await sleep(200);
  ok('Panel yang dikecilkan saat kosong tinggi lagi begitu terisi', await ev(() => { const l = document.querySelector('#dtmList'); return l.scrollHeight - l.clientHeight <= 1; }), r0(await G()));

  // ---- 3. banyak layer (kolom penuh)
  await ev(() => { const { S, emit } = window.__mg, l = S.project.layers[0]; for (let k = 0; k < 40; k++) S.project.layers.push({ ...l, id: 'uji' + k, name: 'L' + k, items: [] }); emit('layers'); emit('changed'); }); await sleep(300);
  for (const k of ['img', 'dtm']) { const [x, y] = await at(k); await w.mouse.dblclick(x, y); await sleep(60); }
  b = await G(); await seret('dtm', -110); c = await G();
  ok('Banyak layer: garis Layer | DTM naik 110 px', dekat(c.dtm.y, b.dtm.y - 110) && c.dtm.h > b.dtm.h + 60, r0(b) + ' → ' + r0(c)); await seret('dtm', 70); b = await G(); ok('… dan turun 70 px', dekat(b.dtm.y, c.dtm.y + 70), r0(b)); await shot('03-banyak-layer');
  const [W0, H0] = SIZE; await size([W0, 560]); await sleep(300); b = await G(); const k2 = await ev(() => document.querySelector('#left').getBoundingClientRect().bottom); ok('Jendela dipendekkan: semua panel tetap terlihat', Object.entries(b).filter(([k]) => k !== 'props').every(([, p]) => p.h >= 34 && p.b <= k2 + 1), r0(b)); await size(SIZE); await sleep(300);

  // ---- 4. lebar panel kiri & kanan
  for (const [id, k, s] of [['#splitL', 'layers', 1], ['#splitR', 'props', -1]]) { const B = await w.locator(id).boundingBox(), g = await G(); await w.mouse.move(B.x + B.width / 2, 300); await w.mouse.down(); await w.mouse.move(B.x + B.width / 2 + s * 80, 300, { steps: 5 }); await w.mouse.up(); await sleep(80); const q = await G(); ok(`Lebar panel ${s > 0 ? 'kiri' : 'kanan'} ikut kursor`, dekat(q[k].w, g[k].w + 80), Math.round(g[k].w) + ' → ' + Math.round(q[k].w)); }
  ok('Tidak ada galat', !errs.length, errs.slice(0, 2).join(' | ')); code = bad ? 1 : 0;
} catch (e) { console.log('GAGAL  uji berhenti: ' + String(e.stack || e).slice(0, 700)); }
clearTimeout(hard); console.log(`${n - bad}/${n} lulus`); try { app.process().kill('SIGKILL'); } catch { } process.exit(code);
