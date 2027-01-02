// MineGeo - citra: orthophoto (dengan / tanpa georeferensi), satelit online (XYZ), drape ke DTM
import { S, newId, extent } from './state.js';
import { utmToLatLon, latLonToUTM } from './io.js';
import { fromArrayBuffer, fromCustomClient, BaseClient, BaseResponse } from 'geotiff';
import * as GR from './georef.js';
import { T as TS, TilePool, tileBudget, tiffPyramid, xyzPyramid, cellsIn, cover, canMake, kids, halve } from './imgtiles.js';

const canvases = new Map();          // id -> canvas tekstur dasar (dengan border transparan 1 px)
const tiffs = new Map();             // id -> GeoTIFF terbuka (dibaca per tile langsung dari disk)
let MAXTEX = 8192;                   // disesuaikan dengan batas GPU (setMaxTexture)
const BASE_TIFF = 4096;              // tekstur dasar GeoTIFF; detail diambil sesuai zoom
export const getCanvas = (id) => canvases.get(id) || null;
export const hasPixels = (id) => canvases.has(id);
export function setMaxTexture(n) { if (n > 0) MAXTEX = Math.max(2048, Math.min(8192, n - 2)); }

export const PRESETS = {
  esri: { label: 'Esri World Imagery (satelit, gratis dengan atribusi)', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max: 19 },
  google: { label: 'Google Satellite (lihat ketentuan layanan Google)', url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', max: 20, subs: ['0', '1', '2', '3'] },
  googleh: { label: 'Google Hybrid (satelit + label)', url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', max: 20, subs: ['0', '1', '2', '3'] },
  osm: { label: 'OpenStreetMap (peta jalan)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19 }
};

function putCanvas(id, src, w, h) {
  const sc = Math.min(1, MAXTEX / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
  const c = document.createElement('canvas'); c.width = cw + 2; c.height = ch + 2;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(src, 1, 1, cw, ch);
  canvases.set(id, c);
  return c;
}

// ---------- pemetaan dunia -> UV tekstur ----------
function xyzPixel(q, x, y) {
  const [lat, lon] = utmToLatLon(x, y, q.zone, q.south);
  const n = 256 * Math.pow(2, q.z);
  const px = (lon + 180) / 360 * n;
  const s = Math.sin(lat * Math.PI / 180);
  const py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return [px - q.x0 * 256, py - q.y0 * 256];
}
function xyzWorld(q, col, row) {
  const n = 256 * Math.pow(2, q.z);
  const px = col + q.x0 * 256, py = row + q.y0 * 256;
  const lon = px / n * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * py / n))) * 180 / Math.PI;
  return latLonToUTM(lat, lon, q.zone).slice(0, 2);
}
export function pixelOf(img, x, y) {
  if (img.kind === 'xyz') return xyzPixel(img.xyz, x, y);
  const [a, b, c, d, e, f] = img.affine;
  const det = b * f - c * e;
  return [(f * (x - a) - c * (y - d)) / det, (-e * (x - a) + b * (y - d)) / det];
}
export function worldOfPixel(img, col, row) {
  if (img.kind === 'xyz') return xyzWorld(img.xyz, col, row);
  const [a, b, c, d, e, f] = img.affine;
  return [a + b * col + c * row, d + e * col + f * row];
}
export function uvOf(img, x, y) {
  const cv = canvases.get(img.id); if (!cv) return [0, 0];
  const [col, row] = pixelOf(img, x, y);
  const cw = cv.width - 2, ch = cv.height - 2;
  return [(col / img.w * cw + 1) / cv.width, 1 - (row / img.h * ch + 1) / cv.height];
}
export function footprint(img) {
  return [[0, 0], [img.w, 0], [img.w, img.h], [0, img.h]].map(([c, r]) => worldOfPixel(img, c, r));
}

// ---------- muat file citra ----------
// GeoTIFF kecil (sudah di memori)
async function decodeTIFF(buf) {
  const tiff = await fromArrayBuffer(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  const t = await tiffInfo(tiff);
  const src = await baseFromTiff(t);
  return { src, w: t.W, h: t.H, affine: t.affine, tiff: t };
}
// GeoTIFF dibaca langsung dari disk per blok (file berukuran GB tidak dimuat seluruhnya)
class IpcResponse extends BaseResponse {
  constructor(data, start, total) { super(); this._d = data; this._s = start; this._t = total; }
  get status() { return 206; }
  getHeader(n) { return String(n).toLowerCase() === 'content-range' ? `bytes ${this._s}-${this._s + Math.max(0, this._d.byteLength - 1)}/${this._t}` : undefined; }
  async getData() { return this._d; }
}
class IpcClient extends BaseClient {
  constructor(path, api) { super('file:///' + path); this.path = path; this.api = api; }
  async request(opts = {}) {
    const h = opts.headers || {};
    const m = /bytes=(\d+)-(\d+)/.exec(h.Range || h.range || '');
    if (!m) throw new Error('Range tidak valid');
    const a = +m[1], b = +m[2];
    const r = await this.api.readRange(this.path, a, b - a + 1);
    const u = r.data;
    return new IpcResponse(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), a, r.size);
  }
}
export async function openTiffPath(path, api) {
  const tiff = await fromCustomClient(new IpcClient(path, api), { blockSize: 65536, cacheSize: 800 });
  return tiffInfo(tiff);
}
const tagOf = (im, k) => { try { return im.fileDirectory.getValue ? im.fileDirectory.getValue(k) : im.fileDirectory[k]; } catch { return undefined; } };
// ringkasan GeoTIFF: level resolusi (overview) yang tersedia, georeferensi, nodata
async function tiffInfo(tiff) {
  const n = await tiff.getImageCount();
  const im0 = await tiff.getImage(0);
  const W = im0.getWidth(), H = im0.getHeight();
  const levels = [];
  for (let i = 0; i < n; i++) {
    const im = i ? await tiff.getImage(i) : im0;
    const w = im.getWidth(), h = im.getHeight();
    const nst = +tagOf(im, 'NewSubfileType') || 0;
    if (i && ((nst & 4) || w > W || Math.abs(w / h - W / H) > 0.03 * (W / H))) continue;   // mask / bukan overview
    levels.push({ im, w, h, tiled: !!im.isTiled, bh: Math.max(1, im.getTileHeight?.() || 1), bits: im.getBitsPerSample?.(0) || 8 });
  }
  levels.sort((a, b) => b.w - a.w);
  const affine = GR.tiffAffine(im0), { crs, keys } = GR.tiffCrs(im0);      // termasuk PixelIsPoint, citra terputar, tiepoint bukan di piksel 0,0
  let nodata = null; try { nodata = im0.getGDALNoData(); } catch { }
  return { tiff, W, H, levels, affine, crs, keys, nodata: nodata == null || !isFinite(nodata) ? null : nodata };
}
// pilih level overview terkecil yang masih >= skala yang dibutuhkan (s = lebar_target / lebar_penuh)
function pickLevel(t, s) {
  let best = t.levels[0];
  for (const L of t.levels) if (L.w >= t.W * s * 0.98) best = L;
  return best;
}
const yieldUI = () => new Promise(r => setTimeout(r, 0));
// baca jendela [x0,y0,x1,y1] (piksel level) → RGBA tw×th, per pita agar memori tetap kecil
async function readScaled(t, L, win, tw, th, { signal, onProgress, avg = false } = {}) {
  if (avg && (tw < win[2] - win[0] || th < win[3] - win[1]) && tw <= win[2] - win[0] && th <= win[3] - win[1]) return readAverage(t, L, win, tw, th, onProgress);
  const out = new Uint8ClampedArray(tw * th * 4);
  const ww = win[2] - win[0], wh = win[3] - win[1];
  // piksel sumber untuk tiap piksel target = yang memuat PUSATNYA. (Pengecilan bawaan pustaka memakai round(i × skala): seluruh
  // gambar bergeser ±½ piksel layar ke kiri-atas.)
  const rpt = wh / th, cx = Int32Array.from({ length: tw }, (_, i) => Math.min(ww - 1, Math.floor((i + 0.5) * ww / tw))), rowOf = (j) => win[1] + Math.min(wh - 1, Math.floor((j + 0.5) * rpt));
  let row = 0;
  let band = Math.max(L.bh, Math.floor(40e6 / Math.max(1, ww)));  // ≤ ~40 juta piksel per pita
  band = Math.max(L.bh, Math.floor(band / L.bh) * L.bh);  // sejajarkan dengan tinggi tile/strip
  const scale16 = L.bits > 8 ? 255 / (2 ** L.bits - 1) : 1;
  const nd = t.nodata;
  let y = win[1];
  while (y < win[3]) {
    if (signal?.aborted) throw new DOMException('dibatalkan', 'AbortError');
    let y1 = Math.min(win[3], (Math.floor(y / L.bh) + 1) * L.bh + band - L.bh);
    if (row < th && rowOf(row) < y1) {
      const rgb = await L.im.readRGB({ window: [win[0], y, win[2], y1], interleave: true, enableAlpha: true, signal });
      const ch = Math.round(rgb.length / (ww * (y1 - y)));
      for (let j = row * tw * 4; row < th && rowOf(row) < y1; row++) for (let i = 0, k0 = (rowOf(row) - y) * ww; i < tw; i++) {
        const k = (k0 + cx[i]) * ch;
        const r = rgb[k] * scale16, g = rgb[k + 1] * scale16, b = rgb[k + 2] * scale16;
        out[j++] = r; out[j++] = g; out[j++] = b;
        let a = ch >= 4 ? rgb[k + 3] * scale16 : 255;
        if (nd !== null && rgb[k] === nd && rgb[k + 1] === nd && rgb[k + 2] === nd) a = 0;
        out[j++] = a;
      }
    }
    y = y1;
    onProgress && onProgress((y - win[1]) / wh);
    await yieldUI();
  }
  return out;
}
// pengecilan untuk DISIMPAN: rata-rata luas (tiap piksel berkas dibagi ke piksel hasil menurut luas tindihnya, alfa diperhitungkan) →
// letak dan warna tepat, tidak bergerigi. Untuk tampilan dipakai readScaled biasa (lebih cepat).
async function readAverage(t, L, win, tw, th, onProgress) {
  const ww = win[2] - win[0], wh = win[3] - win[1], out = new Uint8ClampedArray(tw * th * 4), s16 = L.bits > 8 ? 255 / (2 ** L.bits - 1) : 1, nd = t.nodata;
  const part = (n, m) => { const i = new Int32Array(n), w = new Float32Array(n); for (let k = 0; k < n; k++) { const a = k * m / n, b = (k + 1) * m / n, q = Math.min(m - 1, Math.floor(a + 1e-9)); i[k] = q; w[k] = b > q + 1 ? (q + 1 - a) / (b - a) : 1; } return { i, w }; };      // piksel ke-k → hasil i (bobot w) dan i + 1 (sisanya)
  const X = part(ww, tw), Y = part(wh, th); let cur = new Float32Array(tw * 5), nxt = new Float32Array(tw * 5), j = 0;
  const flush = () => { for (let i = 0, k = 0, o = j * tw * 4; i < tw; i++, k += 5, o += 4) if (cur[k + 3] > 0) { out[o] = cur[k] / cur[k + 3]; out[o + 1] = cur[k + 1] / cur[k + 3]; out[o + 2] = cur[k + 2] / cur[k + 3]; out[o + 3] = cur[k + 3] / cur[k + 4]; } [cur, nxt] = [nxt, cur]; nxt.fill(0); j++; };
  const add = (B, k, w, r, g, b, a) => { const q = w * a; B[k] += r * q; B[k + 1] += g * q; B[k + 2] += b * q; B[k + 3] += q; B[k + 4] += w; }, band = Math.max(L.bh, Math.floor(40e6 / ww / L.bh) * L.bh);
  for (let y = win[1]; y < win[3];) {
    const y1 = Math.min(win[3], (Math.floor(y / L.bh) + 1) * L.bh + band - L.bh), rgb = await L.im.readRGB({ window: [win[0], y, win[2], y1], interleave: true, enableAlpha: true }), ch = Math.round(rgb.length / (ww * (y1 - y)));
    for (let r = y, p = 0; r < y1; r++) {
      const q = r - win[1], wy = Y.w[q]; while (Y.i[q] > j) flush();
      for (let c = 0; c < ww; c++, p += ch) {
        const v0 = rgb[p], v1 = rgb[p + 1], v2 = rgb[p + 2], a = nd !== null && v0 === nd && v1 === nd && v2 === nd ? 0 : ch >= 4 ? rgb[p + 3] * s16 : 255, i = X.i[c] * 5, wx = X.w[c], R = v0 * s16, G = v1 * s16, B = v2 * s16;
        add(cur, i, wx * wy, R, G, B, a); if (wx < 1) add(cur, i + 5, (1 - wx) * wy, R, G, B, a);
        if (wy < 1) { add(nxt, i, wx * (1 - wy), R, G, B, a); if (wx < 1) add(nxt, i + 5, (1 - wx) * (1 - wy), R, G, B, a); }
      }
    }
    y = y1; onProgress && onProgress((y - win[1]) / wh); await yieldUI();
  }
  while (j < th) flush(); return out;
}
function rgbaCanvas(data, w, h, border = 0) {
  const c = document.createElement('canvas'); c.width = w + 2 * border; c.height = h + 2 * border;
  c.getContext('2d').putImageData(new ImageData(data, w, h), border, border);
  return c;
}
async function baseFromTiff(t, onProgress) {
  const target = Math.min(MAXTEX, BASE_TIFF);
  const sc = Math.min(1, target / Math.max(t.W, t.H));
  const tw = Math.max(1, Math.round(t.W * sc)), th = Math.max(1, Math.round(t.H * sc));
  const L = pickLevel(t, sc);
  const data = await readScaled(t, L, [0, 0, L.w, L.h], tw, th, { onProgress });
  return rgbaCanvas(data, tw, th);
}
// ukuran gambar JPEG/PNG dari header (tanpa mendekode seluruh gambar)
export function imageDims(u8) {
  if (u8[0] === 0x89 && u8[1] === 0x50) { const dv = new DataView(u8.buffer, u8.byteOffset); return [dv.getUint32(16), dv.getUint32(20)]; }
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    let i = 2;
    while (i < u8.length - 9) {
      if (u8[i] !== 0xff) { i++; continue; }
      const m = u8[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [(u8[i + 7] << 8) | u8[i + 8], (u8[i + 5] << 8) | u8[i + 6]];
      i += 2 + ((u8[i + 2] << 8) | u8[i + 3]);
    }
  }
  return null;
}
async function decodeRaster(data) {
  const blob = new Blob([data]);
  const d = imageDims(data);
  try {
    if (d && Math.max(d[0], d[1]) > MAXTEX) {
      const sc = MAXTEX / Math.max(d[0], d[1]);
      const bmp = await createImageBitmap(blob, { resizeWidth: Math.round(d[0] * sc), resizeHeight: Math.round(d[1] * sc), resizeQuality: 'high' });
      return { src: bmp, w: d[0], h: d[1] };
    }
    const bmp = await createImageBitmap(blob);
    return { src: bmp, w: bmp.width, h: bmp.height };
  } catch {
    throw new Error(`Gambar ${d ? d[0] + '×' + d[1] + ' piksel ' : ''}terlalu besar untuk didekode sebagai JPEG/PNG. Simpan orthophoto sebagai GeoTIFF (tiled/COG, dengan overview) — GeoTIFF sebesar apa pun bisa dibuka.`);
  }
}
const cacheKey = (path, st) => `${path}|${st?.size}|${st?.mtime}|b${Math.min(MAXTEX, BASE_TIFF)}|v2`;
async function cachedBase(path, st, api) {
  if (!api?.imgCacheGet || !st) return null;
  const buf = await api.imgCacheGet(cacheKey(path, st)).catch(() => null); if (!buf) return null;
  try { const bmp = await createImageBitmap(new Blob([buf])); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); return c; } catch { return null; }
}
function storeBase(path, st, cv, api) {
  if (!api?.imgCachePut || !st) return;
  cv.toBlob(async (b) => { if (b) api.imgCachePut(cacheKey(path, st), new Uint8Array(await b.arrayBuffer())).catch(() => { }); }, 'image/webp', 0.9);
}
// buka GeoTIFF dari path: tekstur dasar dari overview (atau dari cache), detail menyusul sesuai zoom
async function loadTiffPath(path, api, onProgress, id) {
  const st = await api.statFile(path);
  if (!st) throw new Error('File tidak ditemukan: ' + path);
  const t = await openTiffPath(path, api);
  let cv = await cachedBase(path, st, api), bordered = !!cv;
  if (!cv) {
    const t0 = performance.now();
    cv = await baseFromTiff(t, onProgress);
    if (performance.now() - t0 > 1500) { const b = withBorder(cv); storeBase(path, st, b, api); cv = b; bordered = true; }
  }
  return { t, cv, bordered, st };
}
function withBorder(src) {
  const c = document.createElement('canvas'); c.width = src.width + 2; c.height = src.height + 2;
  c.getContext('2d').drawImage(src, 1, 1); return c;
}

export async function loadImageFile(file, api, onProgress) {
  const ext = file.name.split('.').pop().toLowerCase();
  let dec, georef = 'none', tinfo = null, bordered = false;
  if (ext === 'tif' || ext === 'tiff') {
    if (file.path && api?.readRange && !file.data) {
      const r = await loadTiffPath(file.path, api, onProgress);
      tinfo = r.t; bordered = r.bordered;
      dec = { src: r.cv, w: r.t.W, h: r.t.H, affine: r.t.affine };
    } else {
      dec = await decodeTIFF(file.data); tinfo = dec.tiff;
    }
    if (dec.affine) georef = 'geotiff';
  } else {
    let data = file.data;
    if (!data && api && file.path) { const f = await api.readBinary(file.path); if (!f) throw new Error('File tidak ditemukan'); if (f.tooBig) throw new Error('File JPEG/PNG lebih dari 2 GB. Simpan sebagai GeoTIFF (tiled/COG).'); data = f.data; }
    dec = { ...(await decodeRaster(data)), affine: null };
  }
  let crs = tinfo ? tinfo.crs : null, keys = tinfo ? tinfo.keys : null;
  if (!dec.affine && api && file.path) {
    const stem = file.path.replace(/\.[^.\\/]+$/, '');
    for (const we of (WF[ext] || ['wld'])) {
      for (const cand of [stem + '.' + we, stem + '.' + we.toUpperCase(), file.path + 'w']) {
        const t = await api.readText(cand).catch(() => null);
        if (t) { const a = parseWorldFile(t); if (a) { dec.affine = a; georef = 'worldfile'; break; } }
      }
      if (dec.affine) break;
    }
  }
  if (api && file.path && (!dec.affine || !(crs || keys))) { const s = await sideGeo(file.path, api); if (!dec.affine && s.affine) { dec.affine = s.affine; georef = 'worldfile'; } if (!crs && !keys) crs = s.crs; }
  const img = { id: newId(), name: file.name, path: file.path || null, kind: 'file', w: dec.w, h: dec.h, affine: dec.affine, georef, visible: true, opacity: 1, mode: 'plane', dtmId: null, z: null };
  if (georef !== 'none') { if (crs) img.crs = crs; if (keys) img.crsKeys = keys; }
  if (!img.affine) fitToExtent(img);
  if (bordered) canvases.set(img.id, dec.src); else if (tinfo) canvases.set(img.id, withBorder(dec.src)); else putCanvas(img.id, dec.src, dec.w, dec.h);      // GeoTIFF: ukuran apa adanya — direntangkan membuat gambar buram dikira sudah tajam
  if (tinfo) tiffs.set(img.id, tinfo);
  S.images.push(img);
  return img;
}
// sistem koordinat (dan letak) dari berkas di samping citra: <berkas>.aux.xml, lalu <nama>.prj
async function sideGeo(path, api) {
  const rd = (p) => api.readText(p).catch(() => null), a = await rd(path + '.aux.xml'), r = a ? GR.parseAux(a) : { crs: null, affine: null };
  if (!r.crs) { const p = await rd(path.replace(/\.[^.\\/]+$/, '') + '.prj'); if (p) r.crs = GR.crsFromWkt(p); }
  return r;
}
// sistem koordinat sebuah citra: satelit = UTM zonanya; berkas = yang tertulis di berkasnya; tanpa keterangan / digeoreferensi
// sendiri = sistem koordinat proyek. → kode / WKT / null
export function crsOf(img, project = S.project.crs) {
  if (img.kind === 'xyz') return GR.crsInfo({ zone: img.xyz.zone, south: img.xyz.south }).code;
  if (img.crs && (img.georef === 'geotiff' || img.georef === 'worldfile' || img.edited)) return img.crs;
  return project && project.zone ? GR.crsInfo(project).code : null;
}
export function parseWorldFile(text) {
  const v = text.split(/\s+/).map(Number).filter(x => isFinite(x));
  if (v.length < 6) return null;
  const [A, D, B, E, C, F] = v;
  // world file mengacu pusat piksel kiri-atas; ubah ke acuan pojok piksel
  return [C - 0.5 * A - 0.5 * B, A, B, F - 0.5 * D - 0.5 * E, D, E];
}
const WF = { jpg: ['jgw', 'jpgw', 'wld'], jpeg: ['jgw', 'jpegw', 'wld'], png: ['pgw', 'pngw', 'wld'], tif: ['tfw', 'tifw', 'wld'], tiff: ['tfw', 'tiffw', 'wld'], bmp: ['bpw', 'wld'], webp: ['wld'] };

// tempatkan citra tanpa georeferensi agar menutupi area data (proporsi dipertahankan)
export function fitToExtent(img, b) {
  b = b || extent(true) || [0, 0, img.w, img.h];
  const W = Math.max(b[2] - b[0], 1), H = Math.max(b[3] - b[1], 1);
  const s = Math.max(W / img.w, H / img.h);
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  img.affine = [cx - img.w * s / 2, s, 0, cy + img.h * s / 2, 0, -s];
}
// georeferensi 2 titik: transformasi similaritas (geser + putar + skala seragam)
export function similarityFrom2(pix1, pix2, w1, w2) {
  // kompleks: W = A + B * (col - i*row)
  const p1 = [pix1[0], -pix1[1]], p2 = [pix2[0], -pix2[1]];
  const dp = [p2[0] - p1[0], p2[1] - p1[1]], dw = [w2[0] - w1[0], w2[1] - w1[1]];
  const den = dp[0] * dp[0] + dp[1] * dp[1];
  if (den < 1e-12) throw new Error('Dua titik citra terlalu berdekatan');
  const Br = (dw[0] * dp[0] + dw[1] * dp[1]) / den, Bi = (dw[1] * dp[0] - dw[0] * dp[1]) / den;
  const Ar = w1[0] - (Br * p1[0] - Bi * p1[1]), Ai = w1[1] - (Br * p1[1] + Bi * p1[0]);
  // x = Ar + Br*col + Bi*row ; y = Ai + Bi*col - Br*row
  return [Ar, Br, Bi, Ai, Bi, -Br];
}
// affine penuh dari >= 3 pasangan titik (kuadrat terkecil)
export function affineFromPairs(pix, world) {
  const n = pix.length; if (n < 3) throw new Error('Butuh minimal 3 titik');
  let s = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = [1, pix[i][0], pix[i][1]];
    for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) s[a][b] += r[a] * r[b]; bx[a] += r[a] * world[i][0]; by[a] += r[a] * world[i][1]; }
  }
  const solve = (M, v) => { const A = M.map((row, i) => [...row, v[i]]); for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; } } return A.map((r, i) => r[3] / r[i]); };
  const cx = solve(s, bx), cy = solve(s, by);
  return [cx[0], cx[1], cx[2], cy[0], cy[1], cy[2]];
}

// ---------- satelit online (XYZ / slippy map) ----------
const lon2x = (lon, z) => (lon + 180) / 360 * Math.pow(2, z);
const lat2y = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * Math.pow(2, z); };
export function autoZoom(b, zone, south, maxTiles = 64, maxZ = 19) {
  const c1 = utmToLatLon(b[0], b[1], zone, south), c2 = utmToLatLon(b[2], b[3], zone, south);
  for (let z = maxZ; z >= 1; z--) {
    const nx = Math.floor(lon2x(Math.max(c1[1], c2[1]), z)) - Math.floor(lon2x(Math.min(c1[1], c2[1]), z)) + 1;
    const ny = Math.floor(lat2y(Math.min(c1[0], c2[0]), z)) - Math.floor(lat2y(Math.max(c1[0], c2[0]), z)) + 1;
    if (nx * ny <= maxTiles) return z;
  }
  return 1;
}
function tileUrl(tpl, subs, z, x, y) {
  const sd = subs && subs.length ? subs[(x + y) % subs.length] : 'a';
  return tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{-y}', (1 << z) - 1 - y).replace('{s}', sd);
}
// unduh tile paralel (12 sekaligus; timeout, coba ulang & cache disk di proses utama)
async function fetchTiles({ tpl, subs, z, x0, y0, nx, ny, api, ctx, ox = 0, oy = 0, onProgress, signal, onTile }) {
  const jobs = [];
  const cx = (nx - 1) / 2, cy = (ny - 1) / 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) jobs.push([i, j]);
  jobs.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));  // tengah dulu
  let done = 0, fail = 0, k = 0;
  const worker = async () => {
    while (k < jobs.length) {
      if (signal?.aborted) return;
      const [i, j] = jobs[k++];
      const r = await api.netGet(tileUrl(tpl, subs, z, x0 + i, y0 + j)).catch(e => ({ ok: false, error: String(e) }));
      if (signal?.aborted) return;
      if (r && r.ok) { try { const bmp = await createImageBitmap(new Blob([r.data])); ctx.drawImage(bmp, ox + i * 256, oy + j * 256, 256, 256); bmp.close?.(); onTile && onTile(); } catch { fail++; } } else fail++;
      done++; onProgress && onProgress(done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(12, jobs.length) }, worker));
  return { fail, total: jobs.length };
}
export async function loadXYZ({ b, zone, south, z, preset, url, api, onProgress }) {
  const P = PRESETS[preset] || { url, max: 20 };
  const tpl = url || P.url;
  const cs = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => utmToLatLon(x, y, zone, south));
  const lats = cs.map(c => c[0]), lons = cs.map(c => c[1]);
  const x0 = Math.floor(lon2x(Math.min(...lons), z)), x1 = Math.floor(lon2x(Math.max(...lons), z));
  const y0 = Math.floor(lat2y(Math.max(...lats), z)), y1 = Math.floor(lat2y(Math.min(...lats), z));
  const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
  if (nx * ny > 400) throw new Error(`Terlalu banyak tile (${nx * ny}). Perkecil area atau zoom — detail tajam akan diunduh otomatis saat Anda memperbesar tampilan.`);
  const c = document.createElement('canvas'); c.width = nx * 256; c.height = ny * 256;
  const r = await fetchTiles({ tpl, subs: P.subs, z, x0, y0, nx, ny, api, ctx: c.getContext('2d'), onProgress });
  if (r.fail === r.total) throw new Error('Semua tile gagal diunduh (cek koneksi internet / alamat server).');
  const img = { id: newId(), name: `${(PRESETS[preset] || {}).label?.split(' (')[0] || 'Satelit'} z${z}`, kind: 'xyz', w: c.width, h: c.height, xyz: { z, x0, y0, zone, south, preset, url: tpl, b }, visible: true, opacity: 1, mode: 'plane', dtmId: null, z: null };
  putCanvas(img.id, c, c.width, c.height);
  S.images.push(img);
  return { img, fail: r.fail, total: r.total };
}
export function removeImage(id) { canvases.delete(id); tiffs.delete(id); dropDetail(id); S.images = S.images.filter(i => i.id !== id); }
export async function reloadImage(img, api, onProgress) {
  if (!api) return false;
  if (img.kind === 'file' && img.path) {
    const ext = img.path.split('.').pop().toLowerCase();
    if (ext === 'tif' || ext === 'tiff') {
      const r = await loadTiffPath(img.path, api, onProgress);
      canvases.set(img.id, r.bordered ? r.cv : withBorder(r.cv));
      tiffs.set(img.id, r.t);
      // berkasnya diganti di luar (ortofoto diproses / dipotong ulang): ukuran & posisi ikut berkas yang sekarang, bukan yang tersimpan —
      // kalau tidak, gambar baru direntangkan ke kotak lama dan letaknya salah. Citra yang digeoreferensi tangan tidak disentuh.
      if (img.georef === 'geotiff' && r.t.affine && !img.edited) { img.w = r.t.W; img.h = r.t.H; img.affine = r.t.affine.slice(); if (r.t.crs) img.crs = r.t.crs; else if (r.t.keys) img.crsKeys = r.t.keys; }
      return true;
    }
    const f = await api.readBinary(img.path); if (!f || f.tooBig) return false;
    const d = await decodeRaster(f.data); putCanvas(img.id, d.src, d.w, d.h);
    if (!img.crs && img.georef === 'worldfile') { const s = await sideGeo(img.path, api); if (s.crs) img.crs = s.crs; }   // proyek dari versi lama
    return true;
  }
  if (img.kind === 'xyz' && img.xyz) {
    const q = img.xyz, P = PRESETS[q.preset] || {};
    const nx = Math.round(img.w / 256), ny = Math.round(img.h / 256);
    const c = document.createElement('canvas'); c.width = nx * 256; c.height = ny * 256;
    const r = await fetchTiles({ tpl: q.url || P.url, subs: P.subs, z: q.z, x0: q.x0, y0: q.y0, nx, ny, api, ctx: c.getContext('2d'), onProgress });
    if (r.fail === r.total) return false;
    putCanvas(img.id, c, c.width, c.height);
    return true;
  }
  return false;
}
export const imageMeta = (img) => { const { ...m } = img; return m; };
export const isLargeTiff = (id) => tiffs.has(id);
export const tiffLevels = (id) => (tiffs.get(id)?.levels || []).map(L => [L.w, L.h, L.tiled]);

// ---------- detail sesuai tampilan ----------
// Saat diperbesar, bagian citra yang terlihat dibaca per petak 512 piksel pada resolusi layar: GeoTIFF dari level overview yang
// paling cocok, satelit dari zoom yang lebih tinggi. Petak yang sudah dibaca disimpan (imgtiles.js) dan dipakai lagi saat zoom out,
// zoom in, digeser, atau citra disembunyikan sebentar — tidak dibaca / diunduh ulang selama jatah memori cukup.
const POOL = new TilePool(tileBudget(typeof window !== 'undefined' && window.mg ? window.mg.ramGB : 0));
const pyrs = new Map(), badT = new Map(), flying = new Set(), stats = { read: 0, make: 0 }; let gen = 0;
function dropDetail(id) { const E = pyrs.get(id); if (E) { E.dead = true; POOL.drop(E.pre); for (const k of [...badT.keys()]) if (k.startsWith(E.pre)) badT.delete(k); pyrs.delete(id); } }
function pyrOf(img) {
  const cv = canvases.get(img.id), t = tiffs.get(img.id); if (!cv || (img.kind === 'xyz' ? !img.xyz : !t)) { if (pyrs.has(img.id)) dropDetail(img.id); return null; }
  const q = img.xyz, sig = img.kind === 'xyz' ? [q.z, q.x0, q.y0, q.url, q.preset, img.w, img.h].join('|') : [img.w, img.h, cv.width].join('|'), E = pyrs.get(img.id);
  if (E && E.sig === sig && E.t === t) return E; if (E) dropDetail(img.id);
  const P = img.kind === 'xyz' ? xyzPyramid(q, img.w, img.h, Math.min((PRESETS[q.preset] || {}).max || 20, 21)) : tiffPyramid(img.w, img.h, t.levels, img.w / (cv.width - 2)), N = { sig, t, P, pre: `${img.id}#${++gen}|` }; pyrs.set(img.id, N); return N;
}
export function setTileLimit(mb) { POOL.limit = mb * 1048576; POOL.trim(); }      // untuk uji
export const tileStats = () => ({ ...stats, tiles: POOL.m.size, mb: Math.round(POOL.bytes / 1048576), limitMB: Math.round(POOL.limit / 1048576), busy: flying.size });
function bboxOf(pts) { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
const dtmZ = new WeakMap();
function zMidOf(img) {
  const dtm = img.mode === 'drape' ? S.project.dtms.find(d => d.id === img.dtmId && d.visible) : null;
  if (dtm) {
    let z = dtmZ.get(dtm);
    if (z === undefined) { let lo = Infinity, hi = -Infinity; for (const p of dtm.pts) { if (p[2] < lo) lo = p[2]; if (p[2] > hi) hi = p[2]; } z = (lo + hi) / 2; dtmZ.set(dtm, z); }
    return z;
  }
  const ext = extent(true);
  return img.z ?? (ext ? ext[4] : 0);
}
// kotak dunia yang terlihat pada bidang Z (null bila pandangan terlalu miring)
export function visibleBox(view, z) {
  if (!view || !view.W || !view.H) return null;
  if (!view.isPlan() && Math.abs(view.f?.[2] ?? 1) < 0.35) return null;
  const pts = [];
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) pts.push(view.planePoint(view.W * i / 4, view.H * j / 4, z));
  return bboxOf(pts);
}
function inter(a, b) { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[2] > r[0] && r[3] > r[1] ? r : null; }

// tingkat & petak yang dibutuhkan tampilan sekarang; null bila tekstur dasar sudah cukup / citra tidak terlihat
const MAXCELL = { file: 140, xyz: 48 };
function viewOf(img, view) {
  const E = pyrOf(img); if (!E || E.P.max < E.P.min) return null;
  const vb = visibleBox(view, zMidOf(img)), want = vb && inter(vb, bboxOf(footprint(img))); if (!want) return null;
  const [x0, y0, x1, y1] = want, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, b = bboxOf([[x0, y0], [xm, y0], [x1, y0], [x1, ym], [x1, y1], [xm, y1], [x0, y1], [x0, ym]].map(([x, y]) => pixelOf(img, x, y)));
  const box = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(img.w, b[2]), Math.min(img.h, b[3])]; if (box[2] <= box[0] || box[3] <= box[1]) return null;
  const c = pixelOf(img, xm, ym), g0 = worldOfPixel(img, c[0], c[1]), g1 = worldOfPixel(img, c[0] + 1, c[1]), gs = Math.hypot(g1[0] - g0[0], g1[1] - g0[1]) || 1;      // m per piksel citra
  let l = E.P.level(view.upp / (window.devicePixelRatio || 1) / gs);
  for (; l <= E.P.max; l++) { const r = E.P.range(l, box); if ((r[2] - r[0] + 1) * (r[3] - r[1] + 1) <= MAXCELL[img.kind === 'xyz' ? 'xyz' : 'file']) break; }
  return l > E.P.max ? null : { E, l, box };
}
// yang digambar sekarang (dipanggil tiap bingkai): hanya dari memori. → { list: [{ key, tile, t, c }], full }
export function tileCover(img, view) {
  const V = viewOf(img, view); if (!V) return null; const { E, l, box } = V, r = cover(E.P, cellsIn(E.P, l, box), (k) => POOL.has(E.pre + k));
  return { full: r.full, list: r.list.map(q => ({ ...q, key: E.pre + q.t.key + '@' + q.c.key, tkey: E.pre + q.t.key, tile: POOL.get(E.pre + q.t.key) })) };
}
export const tilesTick = () => POOL.tick();
const save = (E, c, data, w, h, x = {}) => { if (!E.dead) POOL.set(E.pre + c.key, { bytes: data.byteLength, data, w, h, ...x, free() { this.gone = true; } }); };
function make(E, c) {      // susun dari petak yang lebih tajam di memori
  const has = POOL.peek(E.pre + c.key); if (has) return has; const K = [];
  for (const [n, [i, j]] of kids(c).entries()) { const k = E.P.cell(c.l - 1, i, j), v = k && make(E, k); if (v) K.push({ dx: (n & 1) * TS, dy: (n >> 1) * TS, w: v.w, h: v.h, data: v.data }); }
  stats.make++; save(E, c, halve(K, c.tw, c.th), c.tw, c.th); return POOL.peek(E.pre + c.key);
}
async function readTiff(E, cells) {      // satu petak, atau sebaris petak bersebelahan (berkas berbentuk strip)
  const v = E.P.V[cells[0].l], a = cells[0], z = cells[cells.length - 1], win = [a.win[0], a.win[1], z.win[2], a.win[3]], tw = cells.reduce((s, c) => s + c.tw, 0), D = await readScaled(E.t, v.L, win, tw, a.th); let x = 0; stats.read += cells.length;
  for (const c of cells) { let o; if (cells.length === 1) o = new Uint8Array(D.buffer, D.byteOffset, D.byteLength); else { o = new Uint8Array(c.tw * c.th * 4); for (let y = 0; y < c.th; y++) o.set(D.subarray((y * tw + x) * 4, (y * tw + x + c.tw) * 4), y * c.tw * 4); } x += c.tw; save(E, c, o, c.tw, c.th); }
}
async function readXYZ(E, img, c, api) {
  const q = img.xyz, P = PRESETS[q.preset] || {}, z = -c.l, g = new OffscreenCanvas(TS, TS).getContext('2d', { willReadFrequently: true }), s = c.w / 2; let good = 0, all = 0; stats.read++;
  await Promise.all([0, 1, 2, 3].map(async (n) => {
    const ox = n & 1, oy = n >> 1, x = c.x + ox * s, y = c.y + oy * s; if (x >= img.w || y >= img.h || x + s <= 1e-6 || y + s <= 1e-6) return; all++;
    const r = await api.netGet(tileUrl(q.url || P.url, P.subs, z, c.i * 2 + ox, c.j * 2 + oy)).catch(() => null); if (!r || !r.ok) return;
    try { const b = await createImageBitmap(new Blob([r.data])); g.drawImage(b, ox * 256, oy * 256, 256, 256); b.close(); good++; } catch { }
  }));
  if (good < all) badT.set(E.pre + c.key, Date.now() + 30000); if (good) save(E, c, new Uint8Array(g.getImageData(0, 0, TS, TS).data.buffer), TS, TS, { part: good < all });
}
let want = [], active = 0, CX = null;
const isBad = (k) => { const t = badT.get(k); if (t && Date.now() > t) { badT.delete(k); return false; } return !!t; };
// dipanggil setelah tampilan berhenti bergerak: daftar petak yang belum ada di memori (tengah dulu, tepi belakangan). onUpdate() = gambar ulang.
export function refreshDetails(view, api, onUpdate, onBusy) {
  CX = { api, onUpdate, onBusy }; want = [];
  for (const img of S.images) {
    if (!img.visible) continue; const V = viewOf(img, view); if (!V) continue; const { E, l, box } = V, P = E.P, miss = new Map(), cl = P.cost(l), seen = [];
    for (let c of cellsIn(P, l, box, 1)) {
      const edge = c.edge, d = c.d; while (c && isBad(E.pre + c.key) && !POOL.has(E.pre + c.key)) c = c.l < P.max ? P.cell(c.l + 1, c.i >> 1, c.j >> 1) : null;      // gagal dibaca: pakai tingkat di atasnya
      const v = c && POOL.peek(E.pre + c.key); if (!c || miss.has(c.key) || (v && !(v.part && !badT.has(E.pre + c.key)))) continue; miss.set(c.key, { ...c, edge, d }); seen.push(miss.get(c.key));
    }
    const see = seen.filter(c => !c.edge), rim = seen.filter(c => c.edge), dear = (L) => cl * L.filter(c => !canMake(P, c, k => POOL.has(E.pre + k))).length;
    if (dear(see) > 160e6) continue; const take = dear(rim) > 24e6 ? see : seen, strip = img.kind !== 'xyz' && (P.V[l].L.tiled === false || P.V[l].L.bh > 1024);
    if (!strip) { for (const c of take) want.push({ img, E, cells: [c], edge: c.edge, d: c.d }); continue; }
    const row = new Map(); for (const c of take) { const k = c.l + '/' + c.j; row.has(k) ? row.get(k).push(c) : row.set(k, [c]); }
    for (const L of row.values()) { L.sort((a, b) => a.i - b.i); let g = null; for (const c of L) { if (g && g.cells[g.cells.length - 1].i === c.i - 1) { g.cells.push(c); g.edge = g.edge && c.edge; g.d = Math.min(g.d, c.d); } else want.push(g = { img, E, cells: [c], edge: c.edge, d: c.d }); } }
  }
  want.sort((a, b) => a.edge - b.edge || a.d - b.d); pump();
}
function busyNow() { if (CX && CX.onBusy) CX.onBusy(want.some(j => !j.edge) || [...flying].some(j => !j.edge)); }
let drawT = 0; const draw = () => { if (!drawT) drawT = setTimeout(() => { drawT = 0; if (CX && CX.onUpdate) CX.onUpdate(); }, active ? 60 : 0); };      // beberapa petak sekaligus per gambar ulang
function pump() {
  while (active < 4 && want.length) {
    const j = want.shift(), { E, img } = j, fly = new Set([...flying].flatMap(f => (f.E === E ? f.cells.map(c => c.key) : []))); j.cells = j.cells.filter(c => !fly.has(c.key)); if (!j.cells.length || E.dead) continue;
    active++; flying.add(j);
    (async () => {
      const has = (k) => POOL.has(E.pre + k), rest = []; let old = j.cells.length === 1 && POOL.peek(E.pre + j.cells[0].key);
      for (const c of j.cells) if (!old && canMake(E.P, c, has)) { make(E, c); await yieldUI(); } else rest.push(c);
      if (!rest.length || E.dead) return; if (img.kind === 'xyz') { for (const c of rest) await readXYZ(E, img, c, CX.api); return; }
      let g = []; for (const c of rest) { if (g.length && g[g.length - 1].i !== c.i - 1) { await readTiff(E, g); g = []; } g.push(c); } if (g.length) await readTiff(E, g);
    })().catch(e => { console.warn('detail citra', e); for (const c of j.cells) if (!E.dead) badT.set(E.pre + c.key, Date.now() + 10000); })
      .finally(() => { active--; flying.delete(j); draw(); pump(); });
  }
  busyNow();
}
// buang data citra yang tidak lagi ada di proyek (mis. setelah membuka proyek lain)
export function pruneImages() { const ids = new Set(S.images.map(i => i.id)); for (const M of [canvases, tiffs]) for (const id of [...M.keys()]) if (!ids.has(id)) M.delete(id); for (const id of [...pyrs.keys()]) if (!ids.has(id)) dropDetail(id); }

// ---------- untuk EDIT RASTER (rasteredit.js / rastereditui.js) ----------
// piksel RGBA jendela [c0, r0, c1, r1] (piksel citra penuh) dalam ukuran tw × th: GeoTIFF dibaca langsung dari file pada
// level overview yang cukup tajam; citra lain dari tekstur dasar (resolusi maks MAXTEX). Hasil .win = jendela yang BENAR-BENAR dibaca
// (level overview dibulatkan keluar ke piksel levelnya) — pakai ini untuk menghitung letak, bukan jendela yang diminta.
export async function readPixels(img, win, tw, th, onProgress, avg = false) {
  const [c0, r0, c1, r1] = win, t = tiffs.get(img.id);
  if (t) {
    const L = pickLevel(t, Math.min(1, tw / Math.max(1, c1 - c0))), kx = L.w / t.W, ky = L.h / t.H;
    const lw = [Math.floor(c0 * kx), Math.floor(r0 * ky), Math.min(L.w, Math.ceil(c1 * kx)), Math.min(L.h, Math.ceil(r1 * ky))];
    return { data: await readScaled(t, L, lw, tw, th, { onProgress, avg }), w: tw, h: th, win: [lw[0] / kx, lw[1] / ky, lw[2] / kx, lw[3] / ky] };
  }
  const cv = canvases.get(img.id); if (!cv) throw new Error(`Piksel citra "${img.name}" belum dimuat`);
  const sx = (cv.width - 2) / img.w, sy = (cv.height - 2) / img.h;
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  g.drawImage(cv, 1 + c0 * sx, 1 + r0 * sy, (c1 - c0) * sx, (r1 - r0) * sy, 0, 0, tw, th);
  return { data: g.getImageData(0, 0, tw, th).data, w: tw, h: th, win: win.slice() };
}
// resolusi asli yang tersedia (piksel tekstur / piksel citra) — untuk citra non-GeoTIFF besar yang diperkecil saat dimuat
export function pixelScale(img) { if (tiffs.has(img.id)) return 1; const cv = canvases.get(img.id); return cv ? (cv.width - 2) / img.w : 1; }
// tambah citra hasil edit (piksel di kanvas) ke daftar citra
export function addRasterImage({ name, px, affine, path = null, georef = 'manual', mode = 'plane', dtmId = null, crs = null, crsKeys = null }) {
  const c = document.createElement('canvas'); c.width = px.w; c.height = px.h;
  c.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
  const img = { id: newId(), name, path, kind: 'file', w: px.w, h: px.h, affine, georef, visible: true, opacity: 1, mode, dtmId, z: null, edited: true };
  if (crs) img.crs = crs; if (crsKeys) img.crsKeys = crsKeys;
  putCanvas(img.id, c, px.w, px.h);
  S.images.push(img);
  return img;
}
