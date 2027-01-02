// Uji: georeferensi citra yang DISIMPAN dari jendela utama (GeoTIFF, PNG, JPG, gambar tampilan, tata letak). Citra uji berisi bercak putih di
// koordinat yang diketahui; sesudah disimpan lewat dialog yang sama dengan pengguna, letak bercak dihitung dari berkas hasilnya saja.
// Pembanding independen: GDAL (mesin QGIS) bila ada Python + osgeo; selalu: pembaca sederhana di berkas uji ini.
//   node tests/e2e/georef-ekspor.mjs [--out <folder>] [--lang en] [--app <folder MineGeo lain>] [--ukur]     (Linux: lewat xvfb-run)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), { _electron: electron } = require('playwright'), { fromArrayBuffer } = await import('geotiff');
const HERE = path.dirname(fileURLToPath(import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('--app', path.join(HERE, '..', '..'))), IS_WIN = process.platform === 'win32', LANG = arg('--lang', 'id'), UKUR = process.argv.includes('--ukur');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-georef-')), OUT = arg('--out', path.join(T, 'laporan')); fs.mkdirSync(OUT, { recursive: true });
let bad = 0, nOk = 0; const ok = (n, c, note = '') => { c ? nOk++ : bad++; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${n}${note !== '' ? '  — ' + note : ''}`); }, sleep = (ms) => new Promise(r => setTimeout(r, ms)), J = JSON.stringify;
const HOME = path.join(T, 'home'), env = { ...process.env };
if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); } else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const lic = J({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() }), PROF = path.join(T, 'profil'); fs.mkdirSync(PROF, { recursive: true }); fs.writeFileSync(path.join(PROF, 'license.json'), lic);
const upd = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater'); fs.mkdirSync(upd, { recursive: true }); fs.writeFileSync(path.join(upd, 'state.json'), J({ autoCheck: false }));
let PY = null; for (const p of ['python3.12', 'python3', 'python']) { try { execFileSync(p, ['-c', 'from osgeo import gdal; import numpy'], { stdio: 'ignore' }); PY = p; break; } catch { } }
console.log(PY ? `pembanding GDAL: ${PY}` : 'tanpa GDAL: pembaca sederhana saja');

// ---------- citra uji ----------
// bercak 9×9 piksel putih di piksel berpusat (c + 0.5, r + 0.5) di atas latar gelap
const BERCAK = [[40, 30], [260, 50], [70, 160], [230, 170], [150, 101]], W = 300, H = 200;
const gambar = (w, h, B, s = 4) => { const d = Buffer.alloc(w * h * 3, 40); for (const [c, r] of B) for (let y = r - s; y <= r + s; y++) d.fill(255, (y * w + c - s) * 3, (y * w + c + s + 1) * 3); return d; };
// penulis TIFF sederhana di uji ini (bukan penulis MineGeo): tag georeferensi apa adanya
function tiff(f, w, h, data, tags) {
  const z = zlib.deflateSync(data, { level: 1 }), L = [[256, 4, [w]], [257, 4, [h]], [258, 3, [8, 8, 8]], [259, 3, [8]], [262, 3, [2]], [273, 4, [0]], [277, 3, [3]], [278, 4, [h]], [279, 4, [z.length]], [284, 3, [1]], ...tags].sort((a, b) => a[0] - b[0]);
  const sz = { 2: 1, 3: 2, 4: 4, 12: 8 }, ex = []; let off = 8 + 2 + L.length * 12 + 4; const dir = Buffer.alloc(2 + L.length * 12 + 4); dir.writeUInt16LE(L.length);
  const enc = ([, t, v]) => { if (t === 2) return Buffer.from(v + '\0', 'latin1'); const b = Buffer.alloc(v.length * sz[t]); v.forEach((x, i) => (t === 3 ? b.writeUInt16LE(x, i * 2) : t === 4 ? b.writeUInt32LE(x, i * 4) : b.writeDoubleLE(x, i * 8))); return b; };
  const rest = L.reduce((s, t) => { const n = enc(t).length; return s + (n > 4 ? n + (n & 1) : 0); }, 0), at = off + rest;
  L.forEach((t, i) => { if (t[0] === 273) t[2] = [at]; const b = enc(t), o = 2 + i * 12; dir.writeUInt16LE(t[0], o); dir.writeUInt16LE(t[1], o + 2); dir.writeUInt32LE(b.length / sz[t[1]], o + 4); if (b.length <= 4) b.copy(dir, o + 8); else { dir.writeUInt32LE(off, o + 8); const q = Buffer.concat([b, Buffer.alloc(b.length & 1)]); ex.push(q); off += q.length; } });
  const hd = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]); fs.writeFileSync(f, Buffer.concat([hd, dir, ...ex, z]));
}
const KEY = (epsg, rt = 1) => [34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, rt, 3072, 0, 1, epsg]];
const dunia = (A, B = BERCAK) => B.map(([c, r]) => [A[0] + A[1] * (c + 0.5) + A[2] * (r + 0.5), A[3] + A[4] * (c + 0.5) + A[5] * (r + 0.5)]);
const px = gambar(W, H, BERCAK), F = (n) => path.join(T, n), X0 = 512340.25, Y0 = 9871234.75, G = 0.05, A0 = [X0, G, 0, Y0, 0, -G];
tiff(F('biasa.tif'), W, H, px, [[33550, 12, [G, G, 0]], [33922, 12, [0, 0, 0, X0, Y0, 0]], KEY(32751)]);
tiff(F('titik.tif'), W, H, px, [[33550, 12, [G, G, 0]], [33922, 12, [0, 0, 0, X0 + G / 2, Y0 - G / 2, 0]], KEY(32751, 2)]);
tiff(F('geser.tif'), W, H, px, [[33550, 12, [G, G, 0]], [33922, 12, [100, 50, 0, X0 + 100 * G, Y0 - 50 * G, 0]], KEY(32751)]);
const th = 30 * Math.PI / 180, AR = [X0, G * Math.cos(th), G * Math.sin(th), Y0, G * Math.sin(th), -G * Math.cos(th)];
tiff(F('putar.tif'), W, H, px, [[34264, 12, [AR[1], AR[2], 0, AR[0], AR[4], AR[5], 0, AR[3], 0, 0, 0, 0, 0, 0, 0, 1]], KEY(32751)]);
const AT = [223456.5, 0.1, 0, 1398765.5, 0, -0.1]; tiff(F('tm3.tif'), W, H, px, [[33550, 12, [0.1, 0.1, 0]], [33922, 12, [0, 0, 0, AT[0], AT[3], 0]], KEY(23840)]);
const AK = [51234.5, 0.1, 0, 21234.5, 0, -0.1];      // TM lokal tambang: bujur tengah 122,75°, faktor skala 1, X0 50 km
tiff(F('khusus.tif'), W, H, px, [[33550, 12, [0.1, 0.1, 0]], [33922, 12, [0, 0, 0, AK[0], AK[3], 0]], [34735, 3, [1, 1, 0, 12, 1024, 0, 1, 1, 1025, 0, 1, 1, 1026, 34737, 9, 0, 2048, 0, 1, 4326, 3072, 0, 1, 32767, 3074, 0, 1, 32767, 3075, 0, 1, 1, 3076, 0, 1, 9001, 3080, 34736, 1, 0, 3081, 34736, 1, 1, 3082, 34736, 1, 2, 3092, 34736, 1, 3]], [34736, 12, [122.75, 0, 50000, 1]], [34737, 2, 'TM Mine|']]);
const BW = 20000, BH = 1501, BB = [[100, 100], [19800, 120], [150, 1380], [19700, 1400], [10000, 750]], AB = [X0, G, 0, Y0, 0, -G]; tiff(F('lebar.tif'), BW, BH, gambar(BW, BH, BB, 15), [[33550, 12, [G, G, 0]], [33922, 12, [0, 0, 0, X0, Y0, 0]], KEY(32751)]);
// JPG / PNG dibuat di Electron; world file & .prj ditulis di sini (pusat piksel)
const wf = (A) => [A[1], A[4], A[2], A[5], A[0] + A[1] / 2 + A[2] / 2, A[3] + A[4] / 2 + A[5] / 2].map(v => v.toFixed(10)).join('\n') + '\n';
const PRJ = 'PROJCS["SRGI2013_UTM_zone_51S",GEOGCS["GCS_SRGI2013",DATUM["D_SRGI_2013",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",123.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';

const app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [...(IS_WIN ? [] : ['--no-sandbox']), '--user-data-dir=' + PROF, ROOT], cwd: ROOT, env, timeout: 60000 }), errs = [];
const hard = setTimeout(() => { console.log('GAGAL  batas waktu uji'); app.process().kill('SIGKILL'); process.exit(1); }, 240000);
const hasil = [];
try {
  let w = null; for (let i = 0; i < 200 && !w; i++) { w = app.windows().find(x => /index\.html/.test(x.url())); if (!w) await sleep(200); }
  await w.waitForFunction(() => window.__mg && window.__mg.IMG, null, { timeout: 60000 }); if (LANG !== 'id') { await w.evaluate((l) => localStorage.setItem('mg-lang', l), LANG); await w.reload(); await w.waitForFunction(() => window.__mg && window.__mg.IMG, null, { timeout: 60000 }); }
  w.on('pageerror', e => errs.push(String(e))); w.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); await sleep(600);
  await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__to }); });
  const ke = (p) => app.evaluate((_, p) => { globalThis.__to = p; }, p);
  // jpg / png uji dari kanvas
  for (const [n, t] of [['foto.jpg', 'image/jpeg'], ['peta.png', 'image/png']]) fs.writeFileSync(F(n), Buffer.from(await w.evaluate(async ([w, h, b, t]) => { const s = atob(b), d = new Uint8ClampedArray(w * h * 4); for (let i = 0, j = 0; i < w * h; i++) { d[j++] = s.charCodeAt(3 * i); d[j++] = s.charCodeAt(3 * i + 1); d[j++] = s.charCodeAt(3 * i + 2); d[j++] = 255; } const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return c.toDataURL(t, 0.98).split(',')[1]; }, [W, H, px.toString('base64'), t]), 'base64'));
  fs.writeFileSync(F('foto.jgw'), wf(A0)); fs.writeFileSync(F('foto.prj'), PRJ); fs.writeFileSync(F('peta.pgw'), wf(A0));
  const crsProyek = (c) => w.evaluate((c) => { window.__mg.S.project.crs = c; }, c);
  const muat = (n) => w.evaluate(async (p) => { const M = window.__mg; for (const i of M.S.images.slice()) M.IMG.removeImage(i.id); const r = await M.IMG.loadImageFile({ path: p, name: p.split(/[\\/]/).pop() }, window.mg); M.emit('images'); return { id: r.id, affine: r.affine, crs: r.crs || null, georef: r.georef }; }, F(n));
  // simpan lewat dialog Edit citra seperti pengguna; pilih = { kolom: nilai }
  const simpan = async (fmt, to, pilih = {}, shot) => {
    await ke(to); await w.locator('#imgList .ied').first().click(); const D = w.locator('.modal-back').last(); await D.locator('[data-k="fmt"]').waitFor();
    if (await D.locator('[data-k="fmt"]').inputValue() !== fmt) { await D.locator('[data-k="fmt"]').selectOption(fmt); await sleep(250); }
    for (const [k, v] of Object.entries(pilih)) { const E = w.locator('.modal-back').last().locator(`[data-k="${k}"]`); if (typeof v === 'boolean') await E.setChecked(v); else if (await E.evaluate(e => e.tagName) === 'SELECT') await E.selectOption(v); else await E.fill(v); await sleep(250); }
    const info = await w.evaluate(() => { const e = [...document.querySelectorAll('.rasted')].pop(), s = e.querySelector('[data-k="crs"]'); return { crs: s ? s.selectedOptions[0].textContent : '', note: (e.querySelector('.rcrs') || {}).innerText || '' }; });
    if (shot) { await sleep(500); await w.locator('.modal-back').last().locator('[data-k="fmt"]').scrollIntoViewIfNeeded(); await w.screenshot({ path: path.join(OUT, shot) }); }
    const t0 = Date.now() - 50; await w.locator('.modal-back').last().locator('.modal-foot .btn.primary').click();
    for (let i = 0; i < 200; i++) { await sleep(150); if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= t0 && !(await w.locator('.rasted').count())) break; } await sleep(300); return info;
  };
  // pembaca sederhana: letak dari tag GeoTIFF / world file saja, bercak dari pikselnya
  const baca = async (f) => {
    const x = f.split('.').pop(); let d, w0, h0, A = null, epsg = null;
    if (x === 'tif') { const b = fs.readFileSync(f), im = await (await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))).getImage(), q = (k) => { try { return im.fileDirectory.getValue(k); } catch { return null; } }; w0 = im.getWidth(); h0 = im.getHeight(); d = await im.readRasters({ interleave: true }); const s = q('ModelPixelScale'), t = q('ModelTiepoint'); A = s && t ? [t[3] - t[0] * s[0], s[0], 0, t[4] + t[1] * s[1], 0, -s[1]] : null; const gk = im.getGeoKeys(); epsg = gk ? gk.ProjectedCSTypeGeoKey || null : null; if (d.length === w0 * h0 * 3) { const e = new Uint8Array(w0 * h0 * 4); for (let i = 0; i < w0 * h0; i++) { e[4 * i] = d[3 * i]; e[4 * i + 2] = d[3 * i + 2]; e[4 * i + 3] = 255; } d = e; } }
    else { const r = await w.evaluate(async (b) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))])), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const q = g.getImageData(0, 0, i.width, i.height).data; let s = ''; for (let k = 0; k < q.length; k += 32768) s += String.fromCharCode.apply(null, q.subarray(k, k + 32768)); return { w: i.width, h: i.height, d: btoa(s) }; }, fs.readFileSync(f).toString('base64')); d = Buffer.from(r.d, 'base64'); w0 = r.w; h0 = r.h; const wp = f.replace(/\.\w+$/, x === 'jpg' ? '.jgw' : '.pgw'); if (fs.existsSync(wp)) { const v = fs.readFileSync(wp, 'utf8').trim().split(/\s+/).map(Number); A = [v[4] - v[0] / 2 - v[2] / 2, v[0], v[2], v[5] - v[1] / 2 - v[3] / 2, v[1], v[3]]; } }
    const m = (c, r) => { const i = (r * w0 + c) * 4; return d[i + 3] > 128 ? (d[i] + d[i + 2]) / 2 : 0; }, seen = new Uint8Array(w0 * h0), P = [];
    if (A) for (let r = 0; r < h0; r++) for (let c = 0; c < w0; c++) { if (seen[r * w0 + c] || m(c, r) <= 150) continue; const st = [[c, r]]; seen[r * w0 + c] = 1; let n = 0, b = [c, r, c, r]; while (st.length) { const [x, y] = st.pop(); n++; b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; for (const [u, v] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (u >= 0 && v >= 0 && u < w0 && v < h0 && !seen[v * w0 + u] && m(u, v) > 150) { seen[v * w0 + u] = 1; st.push([u, v]); } } if (n < 4 || n > 2e5) continue;
      let s = 0, sx = 0, sy = 0; for (let y = Math.max(0, b[1] - 2); y <= Math.min(h0 - 1, b[3] + 2); y++) for (let x = Math.max(0, b[0] - 2); x <= Math.min(w0 - 1, b[2] + 2); x++) { const v = Math.max(0, m(x, y) - 41); s += v; sx += v * (x + 0.5); sy += v * (y + 0.5); } P.push([A[0] + A[1] * sx / s + A[2] * sy / s, A[3] + A[4] * sx / s + A[5] * sy / s]); }
    return { A, epsg, titik: P, w: w0, h: h0 };
  };
  const beda = (P, Q) => Math.max(...Q.map(q => Math.min(...(P.length ? P : [[1e9, 1e9]]).map(p => Math.hypot(p[0] - q[0], p[1] - q[1])))));
  // satu kasus: simpan → letak bercak (toleransi 0,15 piksel) + kode EPSG; dicatat untuk GDAL
  const kasus = async (nama, f, Q, gsd, epsg, x = {}) => { const r = await baca(f), e = beda(r.titik, Q); ok(`${nama}: letak benar`, e < (x.tol || 0.15) * gsd, `selisih ${(e / gsd).toFixed(3)} piksel (${(e * 1000).toFixed(1)} mm)`); if (/tif$/.test(f) && epsg !== undefined) ok(`${nama}: kode EPSG di dalam GeoTIFF`, r.epsg === epsg, String(r.epsg)); hasil.push({ nama, f, Q, gsd, epsg, ...x }); return r; };

  await crsProyek(null); let i;
  await muat('biasa.tif'); i = await simpan('tif', F('h-biasa.tif'), {}, `1-dialog-${LANG}.png`); await kasus('GeoTIFF UTM, proyek belum punya sistem koordinat', F('h-biasa.tif'), dunia(A0), G, 32751);
  if (!UKUR) { ok('Dialog: sistem koordinat diambil dari citra + titik tengah lintang / bujur', /51S/.test(i.crs) && /-1\.1650/.test(i.note) && /123\.1109/.test(i.note), i.crs + ' | ' + i.note); ok('GeoTIFF: .tfw dan .prj ESRI ikut ditulis', fs.existsSync(F('h-biasa.tfw')) && /WGS_1984_UTM_Zone_51S/.test(fs.readFileSync(F('h-biasa.prj'), 'utf8'))); }
  for (const [x, t] of [['png', 'PNG'], ['jpg', 'JPG']]) { await muat('biasa.tif'); await simpan(x, F(`h-biasa-${x}.${x}`)); await kasus(`${t} dari GeoTIFF UTM`, F(`h-biasa-${x}.${x}`), dunia(A0), G, 32751); }
  await muat('titik.tif'); await simpan('tif', F('h-titik.tif')); await kasus('GeoTIFF PixelIsPoint', F('h-titik.tif'), dunia(A0), G, 32751);
  await muat('geser.tif'); await simpan('tif', F('h-geser.tif')); await kasus('GeoTIFF dengan tiepoint bukan di pojok', F('h-geser.tif'), dunia(A0), G, 32751);
  for (const x of ['tif', 'png', 'jpg']) { await muat('putar.tif'); await simpan(x, F(`h-putar-${x}.${x}`)); const r = await kasus(`Citra terputar 30° → ${x}`, F(`h-putar-${x}.${x}`), dunia(AR), G, 32751); ok(`Citra terputar → ${x}: diluruskan ke utara`, !!r.A && r.A[2] === 0 && r.A[4] === 0); }
  await crsProyek({ zone: 51, south: true });
  await muat('tm3.tif'); await simpan('tif', F('h-tm3.tif')); await kasus('GeoTIFF DGN95 / TM-3 di proyek UTM', F('h-tm3.tif'), dunia(AT), 0.1, 23840);
  await muat('tm3.tif'); await simpan('jpg', F('h-tm3-jpg.jpg')); await kasus('JPG DGN95 / TM-3', F('h-tm3-jpg.jpg'), dunia(AT), 0.1, 23840);
  await muat('khusus.tif'); await simpan('tif', F('h-khusus.tif')); await kasus('GeoTIFF TM lokal (tanpa EPSG)', F('h-khusus.tif'), dunia(AK), 0.1, undefined, { tm: [122.75, 1, 50000, 0] });
  await muat('khusus.tif'); await simpan('png', F('h-khusus-png.png')); await kasus('PNG TM lokal (tanpa EPSG)', F('h-khusus-png.png'), dunia(AK), 0.1, undefined, { tm: [122.75, 1, 50000, 0] });
  await crsProyek({ zone: 50, south: true }); await muat('foto.jpg'); await simpan('tif', F('h-foto.tif')); await kasus('JPG + .jgw + .prj SRGI2013 → GeoTIFF', F('h-foto.tif'), dunia(A0), G, 9491);
  await crsProyek({ zone: 51, south: true }); await muat('peta.png'); await simpan('tif', F('h-peta.tif')); await kasus('PNG + .pgw tanpa .prj → ikut sistem proyek', F('h-peta.tif'), dunia(A0), G, 32751);
  await muat('lebar.tif'); await simpan('tif', F('h-lebar.tif')); await kasus('GeoTIFF 20000 piksel (dikecilkan ke batas)', F('h-lebar.tif'), dunia(AB, BB), G, 32751, { tol: 1.3 });
  // potong + ubah resolusi
  await muat('biasa.tif'); await simpan('tif', F('h-resolusi.tif'), { ps: '0.08' }); await kasus('Ukuran piksel diubah 0.05 → 0.08 m', F('h-resolusi.tif'), dunia(A0), 0.08, 32751); await w.evaluate(() => 0);
  await muat('biasa.tif'); await simpan('tif', F('h-potong.tif'), { ps: '', area: 'coords' });
  await kasus('Potong dengan koordinat', F('h-potong.tif'), dunia(A0), G, 32751);
  if (!UKUR) {
    // menimpa berkas lama yang punya .aux.xml / .ovr dari tempat lain
    fs.writeFileSync(F('h-timpa.tif.aux.xml'), '<PAMDataset><GeoTransform>0,1,0,0,0,-1</GeoTransform></PAMDataset>'); fs.writeFileSync(F('h-timpa.tif.ovr'), 'x'); fs.writeFileSync(F('h-timpa.tif'), 'x'); fs.writeFileSync(F('h-timpa.shp'), 'shp'); fs.writeFileSync(F('h-timpa.prj'), 'milik shapefile');
    await muat('biasa.tif'); await simpan('tif', F('h-timpa.tif'), { area: 'all' }); await kasus('Menimpa berkas lama', F('h-timpa.tif'), dunia(A0), G, 32751);
    ok('.aux.xml / .ovr basi dibuang, .prj milik Shapefile tidak diubah', !fs.existsSync(F('h-timpa.tif.aux.xml')) && !fs.existsSync(F('h-timpa.tif.ovr')) && fs.readFileSync(F('h-timpa.prj'), 'utf8') === 'milik shapefile');
    // dipilih sendiri & lokal
    await muat('biasa.tif'); i = await simpan('tif', F('h-lokal.tif'), { crs: '' }); let r = await baca(F('h-lokal.tif')); ok('Tanpa sistem koordinat: letak tetap ada, tanpa kode, diberi peringatan', r.epsg === null && beda(r.titik, dunia(A0)) < 0.01 && /⚠/.test(i.note), i.note);
    await muat('biasa.tif'); i = await simpan('tif', F('h-salah.tif'), { crs: 'EPSG:32651' }); ok('Peringatan bila label berbeda dengan citra', (i.note.match(/⚠/g) || []).length >= 1, i.note);
    // GEOREF tangan: sistem lama citra tidak dibawa
    await crsProyek({ zone: 50, south: true }); await muat('biasa.tif'); ok('Citra yang digeoreferensi ulang memakai sistem proyek', await w.evaluate(() => { const M = window.__mg, i = M.S.images[0], a = M.IMG.crsOf(i); i.georef = '2titik'; delete i.crs; return a === 'EPSG:32751' && M.IMG.crsOf(i) === 'EPSG:32750'; })); await crsProyek({ zone: 51, south: true });
    // dibuka lagi di MineGeo
    for (const n of ['h-biasa.tif', 'h-biasa-png.png', 'h-tm3-jpg.jpg', 'h-khusus.tif']) { const r = await muat(n), B = /tm3/.test(n) ? AT : /khusus/.test(n) ? AK : A0; ok(`Dibuka kembali di MineGeo: ${n}`, Math.max(...B.map((v, k) => Math.abs(v - r.affine[k]))) < 1e-6 && (/khusus/.test(n) ? /122\.75/.test(r.crs || '') : r.crs === (/tm3/.test(n) ? 'EPSG:23840' : 'EPSG:32751')), r.crs); }
  }
  // mosaik dua citra bersebelahan
  { tiff(F('timur.tif'), W, H, px, [[33550, 12, [G, G, 0]], [33922, 12, [0, 0, 0, X0 + W * G, Y0, 0]], KEY(32751)]); await muat('biasa.tif'); await w.evaluate(async (p) => { const M = window.__mg; await M.IMG.loadImageFile({ path: p, name: 'timur.tif' }, window.mg); M.emit('images'); }, F('timur.tif')); await sleep(300);
    await ke(F('h-mosaik.tif')); await w.locator('#imgList .ied').first().click(); const D = () => w.locator('.modal-back').last(); await D().locator('[data-k="fmt"]').waitFor(); for (const q of await D().locator('[data-src]').all()) await q.setChecked(true); await D().locator('[data-k="ps"]').fill(''); await D().locator('[data-k="ps"]').dispatchEvent('change'); await D().locator('.modal-foot .btn.primary').click(); for (let k = 0; k < 60 && !(fs.existsSync(F('h-mosaik.tif')) && !(await w.locator('.rasted').count())); k++) await sleep(150); await sleep(300);
    await kasus('Mosaik dua citra', F('h-mosaik.tif'), [...dunia(A0), ...dunia([X0 + W * G, G, 0, Y0, 0, -G])], G, 32751); }
  // tata letak peta → PNG dengan world file bingkai peta
  if (!UKUR) { await muat('biasa.tif'); await w.evaluate(async ([to, x, y]) => { const M = window.__mg, L = M.LT.newLayout('uji'); M.S.images[0].z = 0; let m = L.items.find(i => i.type === 'map'); if (!m) L.items.push(m = M.LT.makeItem('map', { x: 20, y: 20, w: 200, h: 150 })); m.center = [x + 7.5, y - 5]; m.scale = 100; m.mapRot = 15; m.grid.on = false; await M.LE.exportPNG(L, to, 150); }, [F('h-layout.png'), X0, Y0]); await sleep(400); fs.copyFileSync(F('h-layout.png'), path.join(OUT, 'layout.png')); await kasus('Tata letak → PNG (peta diputar 15°)', F('h-layout.png'), dunia(A0), 25.4 / 150 / 1000 * 100, 32751, { tol: 0.6 }); }
  // gambar tampilan: plan, diputar, 3D
  await muat('biasa.tif'); await w.evaluate(([x, y]) => { const M = window.__mg; M.S.images[0].z = 0; M.V.setView('plan'); M.V.fit([x - 1, y - 11, x + 16, y + 1, 0, 1]); M.emit('images'); M.V.render(); }, [X0, Y0]); await sleep(1500);
  for (const [n, az] of [['plan', 0], ['plan diputar 25°', 25]]) { const f = F(`h-view${az}.png`); await ke(f); await w.evaluate((az) => { const V = window.__mg.V; V.setAngles(az, 90); V.render(); }, az); await sleep(900); await w.evaluate(() => { window.__mg.run('png'); }); for (let k = 0; k < 40 && !fs.existsSync(f); k++) await sleep(150); await sleep(500); fs.copyFileSync(f, path.join(OUT, `view${az}.png`)); const gs = await w.evaluate(() => window.__mg.V.upp / (window.devicePixelRatio || 1)); await kasus(`Simpan gambar tampilan (${n})`, f, dunia(A0), gs, 32751, { tol: 0.6, view: 1 }); }
  { const e = await w.evaluate(async ([Q]) => { const V = window.__mg.V, R = []; for (const [az, el] of [[0, 90], [25, 90], [200, 90], [40, 55]]) { V.setAngles(az, el); await new Promise(r => setTimeout(r, 350)); const i = new Image(); i.src = V.png(); await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, k = c.width / V.W; for (const [x0, y0] of Q) { const q = V.project([x0, y0, 0]), m = 24 * k; let s = 0, x = 0, y = 0; for (let b = -m; b <= m; b++) for (let a = -m; a <= m; a++) { const px = Math.round(q[0] * k + a), py = Math.round(q[1] * k + b); if (px < 0 || py < 0 || px >= c.width || py >= c.height) { s = -1e9; break; } const o = (py * c.width + px) * 4; if (d[o] > 200 && d[o + 2] > 200) { s++; x += px + 0.5; y += py + 0.5; } } if (s > 0) R.push(Math.hypot(x / s - q[0] * k, y / s - q[1] * k) * V.upp / k); } } return R; }, [dunia(A0)]); ok('Citra tergambar tepat di koordinatnya (plan, diputar, 3D)', e.length >= 12 && Math.max(...e) < 0.03, `${e.length} titik, terjauh ${(Math.max(...e) * 1000).toFixed(0)} mm`); await w.evaluate(() => window.__mg.V.setView('plan')); }
  if (!UKUR) {
    const f = F('h-3d.png'); await ke(f); fs.writeFileSync(F('h-3d.pgw'), 'basi'); await w.evaluate(() => { const V = window.__mg.V; V.setAngles(30, 45); V.render(); window.__mg.run('png'); }); for (let k = 0; k < 40 && !fs.existsSync(f); k++) await sleep(150); await sleep(500); ok('Gambar tampilan 3D: tidak diberi world file palsu', fs.existsSync(f) && !fs.existsSync(F('h-3d.pgw')));
    // satelit: warna petak = indeks petak; letaknya diperiksa dengan rumus Web Mercator
    const srv = http.createServer((q, r) => { const [z, x, y] = q.url.split('/').slice(1).map(s => parseInt(s)); r.setHeader('content-type', 'image/png'); r.end(png(256, [(x * 50) & 255, (y * 50) & 255, 90])); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
    await w.evaluate(async (u) => { const M = window.__mg; for (const i of M.S.images.slice()) M.IMG.removeImage(i.id); const r = await M.IMG.loadXYZ({ b: [510000, 9870000, 512000, 9871500], zone: 51, south: true, z: 16, url: u, api: window.mg }); M.emit('images'); return r.fail; }, `http://127.0.0.1:${srv.address().port}/{z}/{x}/{y}.png`);
    await simpan('tif', F('h-satelit.tif'), { ps: '2' }); srv.close(); const bf = fs.readFileSync(F('h-satelit.tif')), im = await (await fromArrayBuffer(bf.buffer.slice(bf.byteOffset, bf.byteOffset + bf.length))).getImage(), d = await im.readRasters({ interleave: true }), s = im.getResolution(), o = im.getOrigin(), W0 = im.getWidth(); let cek = 0, salah = 0;
    const CR = require('../../photogram/crs.js'); for (let r = 20; r < im.getHeight() - 20; r += 37) for (let c = 20; c < W0 - 20; c += 41) { const q = CR.toLatLon('EPSG:32751', o[0] + (c + 0.5) * s[0], o[1] + (r + 0.5) * s[1]), n = 2 ** 16, x = (q.lon + 180) / 360 * n, sn = Math.sin(q.lat * Math.PI / 180), y = (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n, k = (r * W0 + c) * 4, e = 0.02; if (d[k + 3] < 250 || [x, y].some(v => v - Math.floor(v) < e || v - Math.floor(v) > 1 - e)) continue; cek++; if (Math.abs(d[k] - ((Math.floor(x) * 50) & 255)) > 2 || Math.abs(d[k + 1] - ((Math.floor(y) * 50) & 255)) > 2) salah++; }
    ok('Citra satelit → GeoTIFF: tiap petak di tempat yang benar (Web Mercator → UTM)', cek > 200 && salah === 0 && im.getGeoKeys().ProjectedCSTypeGeoKey === 32751, `${cek} titik, ${salah} salah`);
  }
  const e = errs.filter(x => !/Electron Security|gvt1|ERR_|Content-Security|swiftshader|GL Driver/i.test(x)); ok('tidak ada galat JavaScript', !e.length, e.slice(0, 3).join(' | '));
  // GDAL: satu-satunya yang dibaca = berkas hasil
  if (PY) {
    const R = JSON.parse(execFileSync(PY, [path.join(HERE, 'georef-cek.py'), ...hasil.map(h => h.f)], { maxBuffer: 1e9 }).toString());
    for (const h of hasil) { const r = R[h.f], t = r.titik || [], q = t.length ? beda(t, h.Q) : 1e9; ok(`GDAL: ${h.nama}`, q < (h.tol || 0.15) * h.gsd && (h.epsg === undefined || String(r.epsg) === String(h.epsg)) && (!h.tm || (r.tm && h.tm.every((v, k) => Math.abs(v - r.tm[k]) < 1e-9))), `EPSG ${r.epsg || '-'} (${r.name || 'tanpa sistem koordinat'}), selisih ${(q / h.gsd).toFixed(3)} piksel${r.galat ? ' ' + r.galat : ''}`); }
  }
} catch (e) { ok('Uji berjalan sampai akhir', false, e.stack || e); }
function png(n, c) { const crc = (b) => { let k = ~0; for (const v of b) { k ^= v; for (let i = 0; i < 8; i++) k = k & 1 ? (k >>> 1) ^ 0xedb88320 : k >>> 1; } return ~k >>> 0; }, ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); }, h = Buffer.alloc(13); h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(n).fill(Buffer.from(c)))]); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', h), ch('IDAT', zlib.deflateSync(Buffer.concat(Array(n).fill(row)))), ch('IEND', Buffer.alloc(0))]); }
clearTimeout(hard); try { app.process().kill('SIGKILL'); } catch { } console.log(bad ? `\n${bad} GAGAL, ${nOk} lulus` : `\nSEMUA LULUS (${nOk}) · ${OUT}`); process.exit(bad ? 1 : 0);
