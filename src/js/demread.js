// MineGeo — baca DEM GeoTIFF (DSM / DTM hasil ODM) langsung dari disk per blok, dengan overview (COG) bila ada,
// lalu ubah ke TIN grid. Dipakai jendela Pengolah Foto Udara (proses renderer terpisah dari jendela utama).
import { fromCustomClient, BaseClient, BaseResponse } from 'geotiff';
import OC from '../../photogram/odmcore.js';
import { t as tr } from './i18n.js';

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
  const tiff = await fromCustomClient(new Client(path, api), { blockSize: 65536, cacheSize: 400 });
  const im = await tiff.getImage(0);
  const W = im.getWidth(), H = im.getHeight(), o = im.getOrigin(), r = im.getResolution();
  let nodata = null; try { nodata = im.getGDALNoData(); } catch { }
  let epsg = null; try { const gk = im.getGeoKeys() || {}; epsg = gk.ProjectedCSTypeGeoKey || null; } catch { }
  return { tiff, W, H, affine: [o[0], r[0], 0, o[1], 0, r[1]], px: Math.abs(r[0]), nodata: nodata == null || !isFinite(nodata) ? null : nodata, crs: epsg ? OC.utmFromEpsg(epsg) || { epsg } : null };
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
  const rs = await I.tiff.readRasters({ width: gw, height: gh, resampleMethod: 'nearest', samples: [0] });
  const data = rs[0];
  const sx = I.affine[1] * I.W / gw, sy = I.affine[5] * I.H / gh;
  onStep(tr('Membuat TIN…'));
  await new Promise(r => setTimeout(r, 0));
  const T = OC.demToTin({ w: gw, h: gh, data, nodata: I.nodata, affine: [I.affine[0], sx, 0, I.affine[3], 0, sy] }, 1);
  if (!T.tris.length) throw new Error('DEM tidak berisi data (semua nodata)');
  const xyz = new Float64Array(T.pts.length * 3);
  for (let i = 0; i < T.pts.length; i++) { const p = T.pts[i]; xyz[3 * i] = p[0]; xyz[3 * i + 1] = p[1]; xyz[3 * i + 2] = p[2]; }
  return { xyz, tris: Uint32Array.from(T.tris), n: T.pts.length, spacing: Math.abs(sx), crs: I.crs, W: I.W, H: I.H };
}
