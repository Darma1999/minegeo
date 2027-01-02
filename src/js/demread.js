// MineGeo — baca DEM GeoTIFF (DSM / DTM hasil ODM) langsung dari disk per blok, dengan overview (COG) bila ada,
// lalu ubah ke TIN grid. Dipakai jendela Pengolah Foto Udara (proses renderer terpisah dari jendela utama).
import { fromCustomClient, BaseClient, BaseResponse } from 'geotiff';
import OC from '../../photogram/odmcore.js';
import { t as tr } from './i18n.js';
import { tiffAffine, tiffCrs } from './georef.js';

class Resp extends BaseResponse {
  constructor(data, start, total) { super(); this._d = data; this._s = start; this._t = total; }
  get status() { return 206; }
  getHeader(n) { return String(n).toLowerCase() === 'content-range' ? `bytes ${this._s}-${this._s + Math.max(0, this._d.byteLength - 1)}/${this._t}` : undefined; }
  async getData() { return this._d; }
}
class Client extends BaseClient {
  constructor(path, api) { super('file:///' + path); this.path = path; this.api = api; }
  async request(opts = {}) {
    const h = opts.headers || {};
    const m = /bytes=(\d+)-(\d+)/.exec(h.Range || h.range || '');
    if (!m) throw new Error('Range tidak valid');
    const a = +m[1], b = +m[2];
    const r = await this.api.readRange(this.path, a, b - a + 1);
    const u = r.data;
    return new Resp(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), a, r.size);
  }
}

// info dasar: ukuran, ukuran piksel, CRS (EPSG UTM), nodata
export async function demInfo(path, api) {
  const tiff = await fromCustomClient(new Client(path, api), { blockSize: 65536, cacheSize: 800 });
  const im = await tiff.getImage(0);
  const W = im.getWidth(), H = im.getHeight(), A = tiffAffine(im);
  if (!A) throw new Error(tr('GeoTIFF ini tidak bergeoreferensi'));
  if (A[2] || A[4]) throw new Error(tr('GeoTIFF ini terputar — luruskan ke utara dulu'));
  let nodata = null; try { nodata = im.getGDALNoData(); } catch { }
  const m = /^EPSG:(\d+)$/.exec(tiffCrs(im).crs || ''), epsg = m ? +m[1] : null;
  return { tiff, W, H, affine: A, px: Math.abs(A[1]), nodata: nodata == null || !isFinite(nodata) ? null : nodata, crs: epsg ? OC.utmFromEpsg(epsg) || { epsg } : null };
}

// contoh DEM gw × gh: nilai piksel yang memuat pusat tiap sel + letak PUSAT piksel itu (xs, ys), jadi tinggi dan posisinya selalu dari
// piksel yang sama. (Pengecilan bawaan pustaka mengambil piksel kiri-atas sel: seluruh DTM bergeser ±½ jarak titik.)
async function demGrid(I, gw, gh) {
  let L = null; const n = await I.tiff.getImageCount();
  for (let i = 0; i < n; i++) {
    const im = await I.tiff.getImage(i), w = im.getWidth(), h = im.getHeight(); let st = 0; try { st = +im.fileDirectory.getValue('NewSubfileType') || 0; } catch { }
    if (i && ((st & 4) || w > I.W || Math.abs(w / h - I.W / I.H) > 0.03 * (I.W / I.H))) continue;
    if (!L || (w < L.w && w >= gw * 0.98)) L = { im, w, h };
  }
  const col = Int32Array.from({ length: gw }, (_, i) => Math.min(L.w - 1, Math.floor((i + 0.5) * L.w / gw))), row = Int32Array.from({ length: gh }, (_, j) => Math.min(L.h - 1, Math.floor((j + 0.5) * L.h / gh)));
  const data = new Float64Array(gw * gh), bh = Math.max(1, L.im.getTileHeight() || 1), band = Math.max(bh, Math.floor(20e6 / L.w / bh) * bh);
  for (let y = 0, j = 0; y < L.h && j < gh; y += band) {
    const y1 = Math.min(L.h, y + band); if (row[j] >= y1) continue;
    const z = (await L.im.readRasters({ window: [0, y, L.w, y1], samples: [0] }))[0];
    for (; j < gh && row[j] < y1; j++) for (let i = 0, o = (row[j] - y) * L.w; i < gw; i++) data[j * gw + i] = z[o + col[i]];
  }
  const kx = I.W / L.w, ky = I.H / L.h;
  return { data, xs: Float64Array.from(col, c => I.affine[0] + I.affine[1] * (c + 0.5) * kx), ys: Float64Array.from(row, r => I.affine[3] + I.affine[5] * (r + 0.5) * ky) };
}

// o: { spacing (m, 0 = otomatis), maxPts } → { xyz: Float64Array, tris: Uint32Array, n, spacing, crs, W, H }
export async function demToTinFile(path, api, o = {}, onStep = () => { }) {
  const I = await demInfo(path, api);
  const maxPts = o.maxPts || 1e6;
  let step = o.spacing > 0 ? Math.max(1, Math.round(o.spacing / I.px)) : OC.demStep(I.W * I.H * 0.8, maxPts);
  // jaga batas titik walau jarak diminta pengguna terlalu rapat
  while (Math.ceil(I.W / step) * Math.ceil(I.H / step) > maxPts * 1.6) step++;
  const gw = Math.max(2, Math.ceil(I.W / step)), gh = Math.max(2, Math.ceil(I.H / step));
  onStep(tr('Membaca DEM {a}×{b} → grid {c}×{d}…', { a: I.W, b: I.H, c: gw, d: gh }));
  const { data, xs, ys } = await demGrid(I, gw, gh);
  const sx = I.affine[1] * I.W / gw, sy = I.affine[5] * I.H / gh;
  onStep(tr('Membuat TIN…'));
  await new Promise(r => setTimeout(r, 0));
  const T = OC.demToTin({ w: gw, h: gh, data, nodata: I.nodata, affine: [I.affine[0], sx, 0, I.affine[3], 0, sy], xs, ys }, 1);
  if (!T.tris.length) throw new Error('DEM tidak berisi data (semua nodata)');
  const xyz = new Float64Array(T.pts.length * 3);
  for (let i = 0; i < T.pts.length; i++) { const p = T.pts[i]; xyz[3 * i] = p[0]; xyz[3 * i + 1] = p[1]; xyz[3 * i + 2] = p[2]; }
  return { xyz, tris: Uint32Array.from(T.tris), n: T.pts.length, spacing: Math.abs(sx), crs: I.crs, W: I.W, H: I.H };
}
