// Uji urutan citra di jendela utama: panel Citra (tombol, seret, Alt+panah, menu), hasil gambar sungguhan (piksel WebGL) di
// tampilan atas & 3D, citra datar / drape, urung / ulangi.
//   node tests/e2e/citra-urutan.mjs [--out <folder>]     (Linux: lewat xvfb-run)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url), { _electron: electron } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), IS_WIN = process.platform === 'win32';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-citra-')), OUT = arg('--out', path.join(T, 'laporan')); fs.mkdirSync(OUT, { recursive: true });
let failed = 0, total = 0;
const ok = (n, c, note = '') => { total++; if (!c) failed++; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${n}${note ? '  — ' + note : ''}`); };
const HOME = path.join(T, 'home'), env = { ...process.env, MINEGEO_PG_HOME: path.join(T, 'pghome') };
if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); } else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const lic = JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now() }), appData = IS_WIN ? env.APPDATA : path.join(HOME, '.config');
for (const base of [appData, ...(IS_WIN ? [path.join(os.homedir(), 'AppData', 'Roaming')] : [])]) for (const n of ['MineGeo', 'minegeo']) { const f = path.join(base, n, 'license.json'); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lic); } }
const upd = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater'); fs.mkdirSync(upd, { recursive: true }); fs.writeFileSync(path.join(upd, 'state.json'), JSON.stringify({ autoCheck: false }));

const app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [...(IS_WIN ? [] : ['--no-sandbox']), ROOT], cwd: ROOT, env, timeout: 60000 });
const errs = [];
try {
  let w = null; for (let i = 0; i < 200 && !w; i++) { w = app.windows().find(x => /index\.html/.test(x.url())); if (!w) await new Promise(r => setTimeout(r, 200)); }
  w.on('pageerror', e => errs.push(String(e)));
  await w.waitForFunction(() => window.__mg && window.__mg.IMG, null, { timeout: 60000 }); await w.waitForTimeout(800);
  // Windows: profil dipakai bersama semua uji; bahasa Inggris dari uji sebelumnya bisa tertinggal → selalu mulai dalam bahasa Indonesia
  if (await w.evaluate(() => { const en = (localStorage.getItem('mg-lang') || 'id') !== 'id'; if (en) { localStorage.setItem('mg-lang', 'id'); setTimeout(() => location.reload(), 50); } return en; })) { await new Promise(r => setTimeout(r, 1500)); await w.waitForFunction(() => window.__mg && window.__mg.IMG, null, { timeout: 60000 }); }
  // tiga citra 100×100 m bertumpuk (merah, hijau, biru), hijau diputar / Z lebih rendah
  await w.evaluate(() => {
    const M = window.__mg, mk = (name, c, affine, z) => { const n = 64, data = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) data.set([...c, 255], 4 * i); const im = M.IMG.addRasterImage({ name, px: { w: n, h: n, data }, affine }); im.z = z; return im; };
    const X = 538000, Y = 9935000, s = 100 / 64, r = s * Math.SQRT1_2;
    mk('merah', [255, 0, 0], [X, s, 0, Y + 100, 0, -s], 50); mk('hijau', [0, 255, 0], [X + 50 - 45, r, r, Y + 50, r, -r], 20); mk('biru', [0, 0, 255], [X, s, 0, Y + 100, 0, -s], 50);
    M.emit('images'); M.V.setView('plan'); M.V.fit([X, Y, X + 100, Y + 100, 0, 1]);
  });
  await w.waitForTimeout(900);
  // piksel yang benar-benar tergambar di beberapa titik dekat pusat
  const see = () => w.evaluate(async () => {
    const V = window.__mg.V; for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r)); V.renderNow(); V.renderNow(); V.renderNow();
    const gl = V.renderer.getContext(), cv = V.renderer.domElement, b = new Uint8Array(4), out = [];
    for (const [x, y] of [[538048, 9935052], [538055, 9935047], [538051, 9935058], [538042, 9935044]]) { const z = V.isPlan() ? 0 : 50, q = V.project([x, y, z]), k = cv.width / V.W; gl.readPixels(Math.round(q[0] * k), Math.round(cv.height - q[1] * k), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); const m = Math.max(b[0], b[1], b[2]); out.push(m < 60 ? '-' : 'RGB'[[b[0], b[1], b[2]].indexOf(m)]); }
    return out.join('');
  });
  const list = () => w.evaluate(() => [...document.querySelectorAll('#imgList .imgrow .lname span')].map(x => x.textContent).join(','));
  const row = (n) => w.locator('#imgList .imgrow', { hasText: n }), click = async (n, c) => { await row(n).locator(c).click(); await w.waitForTimeout(150); };
  ok('Citra yang dimuat terakhir ada di paling atas daftar dan paling atas di peta', await list() === 'biru,hijau,merah' && await see() === 'BBBB', await list() + ' · ' + await see());
  await w.screenshot({ path: path.join(OUT, '1-awal.png') });
  await click('merah', '.iup'); ok('Tombol ▲ menaikkan satu tingkat', await list() === 'biru,merah,hijau' && await see() === 'BBBB', await list());
  await click('merah', '.iup'); ok('Tombol ▲ lagi → merah tampil di peta', await list() === 'merah,biru,hijau' && await see() === 'RRRR', await list() + ' · ' + await see());
  await click('merah', '.idn'); ok('Tombol ▼ menurunkan', await list() === 'biru,merah,hijau' && await see() === 'BBBB');
  // seret baris hijau (Z paling rendah) ke paling atas (daftar pendek: digulir dulu ke barisnya, lalu ikut bergulir saat diseret)
  await row('hijau').scrollIntoViewIfNeeded();
  const a = await row('hijau').locator('.lname').boundingBox();
  await w.mouse.move(a.x + 20, a.y + a.height / 2); await w.mouse.down(); await w.mouse.move(a.x + 20, a.y - 12, { steps: 4 });
  const G = await w.locator('#imgList').boundingBox(); for (let i = 0; i < 40; i++) await w.mouse.move(a.x + 20 + i % 2, G.y + 6); await w.mouse.up(); await w.waitForTimeout(250);
  ok('Seret baris ke atas: citra dengan Z lebih rendah pun tampil paling atas di peta', await list() === 'hijau,biru,merah' && await see() === 'GGGG', await list() + ' · ' + await see());
  await w.screenshot({ path: path.join(OUT, '2-hijau-atas.png') });
  await w.evaluate(() => window.__mg.run('undo')); await w.waitForTimeout(250); const u = await list() + ' ' + await see(); await w.evaluate(() => window.__mg.run('redo')); await w.waitForTimeout(250);
  ok('Urung & ulangi urutan citra', u === 'biru,merah,hijau BBBB' && await list() === 'hijau,biru,merah' && await see() === 'GGGG', u);
  // menu klik kanan & Alt+panah
  await row('merah').locator('.lname').click({ button: 'right' }); await w.waitForTimeout(150); await w.getByText('Pindah ke paling atas', { exact: true }).click(); await w.waitForTimeout(200);
  ok('Menu klik kanan → Pindah ke paling atas', await list() === 'merah,hijau,biru' && await see() === 'RRRR', await list());
  await row('merah').locator('.lname').click(); await w.keyboard.press('Alt+ArrowDown'); await w.waitForTimeout(200);
  ok('Alt+↓ menurunkan citra terpilih', await list() === 'hijau,merah,biru' && await see() === 'GGGG', await list());
  await w.evaluate(() => window.__reorder('img', window.__mg.S.images.filter(i => i.name === 'hijau').map(i => i.id), 'bottom')); await w.waitForTimeout(200);
  ok('Pindah ke paling bawah', await list() === 'merah,biru,hijau' && await see() === 'RRRR');
  // 3D: dua citra sebidang (merah & biru, Z sama) mengikuti daftar, dari dua arah pandang
  await w.evaluate(() => { const V = window.__mg.V; V.setAngles(30, 40); V.render(); }); const r1 = await see();
  await w.evaluate(() => window.__reorder('img', window.__mg.S.images.filter(i => i.name === 'biru').map(i => i.id), 'top')); const r2 = await see();
  await w.evaluate(() => { const V = window.__mg.V; V.setAngles(200, 20); V.render(); }); const r3 = await see();
  ok('Tampilan 3D: citra sebidang mengikuti urutan daftar tanpa berkedip', r1 === 'RRRR' && r2 === 'BBBB' && r3 === 'BBBB', [r1, r2, r3].join(' '));
  // citra drape di DTM + citra datar
  await w.evaluate(() => {
    const M = window.__mg, X = 538000, Y = 9935000, pts = [], tris = []; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) pts.push([X + i * 10, Y + j * 10, 60 + 5 * Math.sin(i) + j]);
    for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const k = j * 11 + i; tris.push(k, k + 1, k + 12, k, k + 12, k + 11); }
    const d = { id: M.S.project.nextId++, name: 'topo', visible: true, pts, tris, mode: 'shade' }; M.S.project.dtms.push(d);
    const im = M.S.images.find(i => i.name === 'merah'); im.mode = 'drape'; im.dtmId = d.id; M.V.setView('plan'); M.emit('visual'); M.emit('images');
  }); await w.waitForTimeout(400);
  const ro = async (n, how) => { await w.evaluate(([n, how]) => window.__reorder('img', window.__mg.S.images.filter(i => i.name === n).map(i => i.id), how), [n, how]); await w.waitForTimeout(150); return see(); };
  const d1 = await ro('merah', 'top'), d2 = await ro('biru', 'top'), d3 = await ro('hijau', 'top');
  ok('Citra drape & datar bercampur: tampilan atas selalu mengikuti daftar', d1 === 'RRRR' && d2 === 'BBBB' && d3 === 'GGGG', [d1, d2, d3].join(' '));
  await w.evaluate(() => { window.__mg.S.images.forEach(i => { i.visible = i.name === 'biru'; }); window.__mg.emit('images'); }); await w.waitForTimeout(200); const h = await see();
  ok('Citra datar tanpa drape di bawahnya tetap tertutup DTM seperti sebelumnya', h !== 'BBBB', h);
  await w.evaluate(() => { window.__mg.S.images.forEach(i => { i.visible = true; }); window.__mg.emit('images'); });
  await w.waitForTimeout(300); await w.screenshot({ path: path.join(OUT, '3-drape.png') });
  // GeoTIFF yang berkasnya diganti di luar (ortofoto dipotong / diproses ulang) → sesudah proyek dibuka lagi letaknya ikut berkas
  {
    const G = await import('geotiff'), f = path.join(OUT, 'ganti.tif'), wr = async (W, H, x, y) => { const v = new Uint8Array(W * H * 3).map((_, i) => 40 + i % 200); fs.writeFileSync(f, Buffer.from(await G.writeArrayBuffer(v, { width: W, height: H, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, ModelPixelScale: [0.5, 0.5, 0], ModelTiepoint: [0, 0, 0, x, y, 0], ProjectedCSTypeGeoKey: 32751, GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1 }))); };
    await wr(120, 80, 538000, 9935100);
    const r = await w.evaluate(async (p) => { const M = window.__mg, im = await M.IMG.loadImageFile({ path: p, name: 'ganti.tif' }, window.mg); window.__gt = im.img || im; return [window.__gt.w, window.__gt.h, ...window.__gt.affine]; }, f);
    await wr(60, 40, 538010, 9935090);
    const q = await w.evaluate(async () => { const M = window.__mg, im = window.__gt; await M.IMG.reloadImage(im, window.mg); const a = [im.w, im.h, ...im.affine]; im.georef = 'manual'; im.affine = [1, 2, 3, 4, 5, 6]; await M.IMG.reloadImage(im, window.mg); const b = im.affine.join(); M.IMG.removeImage(im.id); M.emit('images'); return [a, b]; });
    ok('GeoTIFF diganti di luar → ukuran & letak mengikuti berkas baru; georeferensi tangan tidak diubah', r.join() === '120,80,538000,0.5,0,9935100,0,-0.5' && q[0].join() === '60,40,538010,0.5,0,9935090,0,-0.5' && q[1] === '1,2,3,4,5,6', JSON.stringify([r, q]));
  }
  // bahasa Inggris: tombol, menu, dan pesan urutan
  await w.evaluate(() => { window.__mg.run('lang'); }); await w.locator('select:has(option[value=en])').first().selectOption('en'); await w.getByRole('button', { name: 'Terapkan' }).click(); await w.waitForTimeout(700);
  await w.evaluate(() => window.__reorder('img', window.__mg.S.images.filter(i => i.name === 'biru').map(i => i.id), 'top')); await w.waitForTimeout(400);
  const en = await w.evaluate(() => [document.querySelector('#imgList .iup').title, document.querySelector('#imgList .idn').title, document.querySelector('#imgList .lname').title, (document.body.innerText.match(/(Image order|Urutan citra)[^\n]*/g) || []).pop()].join(' | '));
  ok('Bahasa Inggris: tombol, petunjuk, dan pesan', /Move image up/.test(en) && /Move image down/.test(en) && /drag the row/.test(en) && /Image order changed \(1 moved to the top\)/.test(en), en);
  ok('Tidak ada galat JavaScript', !errs.length, errs.slice(0, 3).join(' | '));
} catch (e) { ok('Uji berjalan sampai akhir', false, e.stack || e); }
try { app.process().kill('SIGKILL'); } catch { }
console.log(`${total - failed}/${total} lulus · ${OUT}`);
setTimeout(() => process.exit(failed ? 1 : 0), 500);
