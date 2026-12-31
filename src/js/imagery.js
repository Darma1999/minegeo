// MineGeo - citra: orthophoto (dengan / tanpa georeferensi), satelit online (XYZ), drape ke DTM
import { S, newId, extent } from './state.js';
import { utmToLatLon, latLonToUTM } from './io.js';
import { fromArrayBuffer, fromCustomClient, BaseClient, BaseResponse } from 'geotiff';

const canvases = new Map();          // id -> canvas tekstur dasar (dengan border transparan 1 px)
const tiffs = new Map();             // id -> GeoTIFF terbuka (dibaca per tile langsung dari disk)
const details = new Map();           // id -> tekstur detail untuk area yang sedang dilihat
let MAXTEX = 8192;                   // disesuaikan dengan batas GPU (setMaxTexture)
const BASE_TIFF = 4096;              // tekstur dasar GeoTIFF; detail diambil sesuai zoom
export const getCanvas = (id) => canvases.get(id) || null;
export const getDetail = (id) => details.get(id) || null;
export const hasPixels = (id) => canvases.has(id);
export function setMaxTexture(n) { if (n > 0) MAXTEX = Math.max(2048, Math.min(8192, n)); }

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
  let affine = null;
  try {
    const o = im0.getOrigin(), r = im0.getResolution();
    if (o && r && isFinite(o[0]) && isFinite(r[0]) && r[0] !== 0) affine = [o[0], r[0], 0, o[1], 0, r[1]];
  } catch { /* tanpa georeferensi */ }
  let nodata = null; try { nodata = im0.getGDALNoData(); } catch { }
  return { tiff, W, H, levels, affine, nodata: nodata == null || !isFinite(nodata) ? null : nodata };
}
// pilih level overview terkecil yang masih >= skala yang dibutuhkan (s = lebar_target / lebar_penuh)
function pickLevel(t, s) {
  let best = t.levels[0];
  for (const L of t.levels) if (L.w >= t.W * s * 0.98) best = L;
  return best;
}
const yieldUI = () => new Promise(r => setTimeout(r, 0));
// baca jendela [x0,y0,x1,y1] (piksel level) → RGBA tw×th, per pita agar memori tetap kecil
async function readScaled(t, L, win, tw, th, { signal, onProgress } = {}) {
  const out = new Uint8ClampedArray(tw * th * 4);
  const ww = win[2] - win[0], wh = win[3] - win[1];
  const rpt = wh / th;                                   // baris level per baris target
  let band = Math.max(L.bh, Math.floor(40e6 / Math.max(1, ww)));  // ≤ ~40 juta piksel per pita
  band = Math.max(L.bh, Math.floor(band / L.bh) * L.bh);  // sejajarkan dengan tinggi tile/strip
  const scale16 = L.bits > 8 ? 255 / (2 ** L.bits - 1) : 1;
  const nd = t.nodata;
  let y = win[1];
  while (y < win[3]) {
    if (signal?.aborted) throw new DOMException('dibatalkan', 'AbortError');
    let y1 = Math.min(win[3], (Math.floor(y / L.bh) + 1) * L.bh + band - L.bh);
    const tr0 = Math.round((y - win[1]) / rpt), tr1 = y1 >= win[3] ? th : Math.round((y1 - win[1]) / rpt);
    if (tr1 > tr0) {
      const rows = tr1 - tr0;
      const rgb = await L.im.readRGB({ window: [win[0], y, win[2], y1], width: tw, height: rows, interleave: true, enableAlpha: true, signal });
      const ch = Math.round(rgb.length / (tw * rows));
      let j = tr0 * tw * 4;
      for (let i = 0, k = 0; i < tw * rows; i++, k += ch) {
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
const cacheKey = (path, st) => `${path}|${st?.size}|${st?.mtime}|b${Math.min(MAXTEX, BASE_TIFF)}|v1`;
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
  const img = { id: newId(), name: file.name, path: file.path || null, kind: 'file', w: dec.w, h: dec.h, affine: dec.affine, georef, visible: true, opacity: 1, mode: 'plane', dtmId: null, z: null };
  if (!img.affine) fitToExtent(img);
  if (bordered) canvases.set(img.id, dec.src); else putCanvas(img.id, dec.src, dec.w, dec.h);
  if (tinfo) tiffs.set(img.id, tinfo);
  S.images.push(img);
  return img;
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
      if (r.bordered) canvases.set(img.id, r.cv); else putCanvas(img.id, r.cv, r.t.W, r.t.H);
      tiffs.set(img.id, r.t);
      // berkasnya diganti di luar (ortofoto diproses / dipotong ulang): ukuran & posisi ikut berkas yang sekarang, bukan yang tersimpan —
      // kalau tidak, gambar baru direntangkan ke kotak lama dan letaknya salah. Citra yang digeoreferensi tangan tidak disentuh.
      if (img.georef === 'geotiff' && r.t.affine && !img.edited) { img.w = r.t.W; img.h = r.t.H; img.affine = r.t.affine.slice(); }
      return true;
    }
    const f = await api.readBinary(img.path); if (!f || f.tooBig) return false;
    const d = await decodeRaster(f.data); putCanvas(img.id, d.src, d.w, d.h);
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
// Saat memperbesar, bagian citra yang terlihat dibaca ulang pada resolusi layar:
// GeoTIFF dari level overview yang paling cocok, satelit dari level zoom tile yang lebih tinggi.
function dropDetail(id) { const d = details.get(id); if (d) { d.ac?.abort(); details.delete(id); } const p = pending.get(id); if (p) { p.abort(); pending.delete(id); } }
const pending = new Map();   // id -> AbortController untuk pembacaan yang sedang berjalan
const pendingPlan = new Map();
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
function grow(b, f) { const dx = (b[2] - b[0]) * f, dy = (b[3] - b[1]) * f; return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy]; }

// rencana detail untuk satu citra (tanpa membaca data) — diekspor untuk pengujian
export function planDetail(img, vb, upp, dpr = 1) {
  const fpb = bboxOf(footprint(img));
  const want = inter(grow(vb, 0.25), fpb); if (!want) return null;
  if (img.kind === 'file') {
    const t = tiffs.get(img.id); const cv = canvases.get(img.id); if (!t || !cv) return null;
    const px = [[want[0], want[1]], [want[2], want[1]], [want[2], want[3]], [want[0], want[3]]].map(([x, y]) => pixelOf(img, x, y));
    const c0 = Math.max(0, Math.floor(Math.min(...px.map(p => p[0])))), c1 = Math.min(img.w, Math.ceil(Math.max(...px.map(p => p[0]))));
    const r0 = Math.max(0, Math.floor(Math.min(...px.map(p => p[1])))), r1 = Math.min(img.h, Math.ceil(Math.max(...px.map(p => p[1]))));
    if (c1 - c0 < 2 || r1 - r0 < 2) return null;
    const a = img.affine, pxw = Math.hypot(a[1], a[4]) || 1;
    const need = Math.min(1, pxw / (upp / dpr));                 // texel citra-penuh per piksel layar
    const base = (cv.width - 2) / img.w;
    if (base >= need * 0.85) return { none: true };              // tekstur dasar sudah cukup tajam
    let tw = Math.max(1, Math.round((c1 - c0) * need)), th = Math.max(1, Math.round((r1 - r0) * need));
    const cap = 4096 / Math.max(tw, th); if (cap < 1) { tw = Math.max(1, Math.round(tw * cap)); th = Math.max(1, Math.round(th * cap)); }
    const s = tw / (c1 - c0);
    const L = pickLevel(t, s), k = L.w / t.W, kh = L.h / t.H;
    const win = [Math.floor(c0 * k), Math.floor(r0 * kh), Math.min(L.w, Math.ceil(c1 * k)), Math.min(L.h, Math.ceil(r1 * kh))];
    const cost = L.tiled ? (win[2] - win[0]) * (win[3] - win[1]) : L.w * (win[3] - win[1]);
    return { kind: 'file', win: [c0, r0, c1, r1], lwin: win, level: t.levels.indexOf(L), tw, th, scale: s, cost, key: `f${t.levels.indexOf(L)}:${win.join(',')}:${tw}x${th}` };
  }
  if (img.kind === 'xyz') {
    const q = img.xyz, P = PRESETS[q.preset] || { max: 20 };
    const cx = (want[0] + want[2]) / 2, cy = (want[1] + want[3]) / 2;
    const lat = utmToLatLon(cx, cy, q.zone, q.south)[0];
    let zd = Math.ceil(Math.log2(156543.034 * Math.cos(lat * Math.PI / 180) / (upp / dpr)));
    zd = Math.min(zd, P.max || 20, 21);
    const cs = [[want[0], want[1]], [want[2], want[1]], [want[2], want[3]], [want[0], want[3]]].map(([x, y]) => utmToLatLon(x, y, q.zone, q.south));
    let x0, x1, y0, y1;
    for (; zd > q.z; zd--) {
      const lats = cs.map(c => c[0]), lons = cs.map(c => c[1]);
      x0 = Math.floor(lon2x(Math.min(...lons), zd)); x1 = Math.floor(lon2x(Math.max(...lons), zd));
      y0 = Math.floor(lat2y(Math.max(...lats), zd)); y1 = Math.floor(lat2y(Math.min(...lats), zd));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 64) break;
    }
    if (zd <= q.z) return { none: true };
    return { kind: 'xyz', z: zd, x0, y0, nx: x1 - x0 + 1, ny: y1 - y0 + 1, key: `x${zd}:${x0},${y0},${x1},${y1}` };
  }
  return null;
}
// apakah detail yang ada sudah menutup rencana baru dengan resolusi cukup
function covers(cur, pl) {
  if (!cur || !pl || cur.kind !== pl.kind) return false;
  if (pl.kind === 'file') { const a = cur.win, b = pl.win; return cur.scale >= pl.scale * 0.85 && a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3]; }
  return cur.z === pl.z && cur.x0 <= pl.x0 && cur.y0 <= pl.y0 && cur.x0 + cur.nx >= pl.x0 + pl.nx && cur.y0 + cur.ny >= pl.y0 + pl.ny;
}
function makeDetail(img, pl, cv) {
  const cw = cv.width - 2, ch = cv.height - 2;
  if (pl.kind === 'file') {
    const [c0, r0, c1, r1] = pl.win;
    return { ...pl, cv,
      uv: (x, y) => { const p = pixelOf(img, x, y); return [((p[0] - c0) / (c1 - c0) * cw + 1) / cv.width, 1 - ((p[1] - r0) / (r1 - r0) * ch + 1) / cv.height]; },
      world: (u, v) => worldOfPixel(img, c0 + u * (c1 - c0), r0 + v * (r1 - r0)), grid: 1 };
  }
  const q = { z: pl.z, x0: pl.x0, y0: pl.y0, zone: img.xyz.zone, south: img.xyz.south };
  return { ...pl, cv,
    uv: (x, y) => { const p = xyzPixel(q, x, y); return [(p[0] + 1) / cv.width, 1 - (p[1] + 1) / cv.height]; },
    world: (u, v) => xyzWorld(q, u * cw, v * ch), grid: 16 };
}
let running = false, again = false;
// dipanggil setelah tampilan berhenti bergerak; onUpdate(id) membangun ulang mesh detail citra tsb.
export async function refreshDetails(view, api, onUpdate, onBusy) {
  if (running) {
    again = true;
    // batalkan pembacaan yang sudah tidak sesuai tampilan baru (mis. digeser jauh / zoom berubah)
    for (const [id, ac] of pending) {
      const img = S.images.find(i => i.id === id); const pp = pendingPlan.get(id);
      const vb = img && visibleBox(view, zMidOf(img));
      const pl = vb ? planDetail(img, vb, view.upp, window.devicePixelRatio || 1) : null;
      if (!pl || pl.none || !covers(pp, pl)) ac.abort();
    }
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const dpr = window.devicePixelRatio || 1;
      for (const img of S.images.slice()) {
        if (!img.visible || !canvases.has(img.id) || (img.kind !== 'xyz' && !tiffs.has(img.id))) { if (details.has(img.id)) { dropDetail(img.id); onUpdate(img.id); } continue; }
        const vb = visibleBox(view, zMidOf(img));
        const pl = vb ? planDetail(img, vb, view.upp, dpr) : null;
        const cur = details.get(img.id);
        if (!pl || pl.none) { if (cur) { dropDetail(img.id); onUpdate(img.id); } continue; }
        if (covers(cur, pl) || (pl.kind === 'file' && pl.cost > 160e6)) continue;
        pending.get(img.id)?.abort();
        const ac = new AbortController(); pending.set(img.id, ac); pendingPlan.set(img.id, pl);
        onBusy && onBusy(true, img);
        try {
          let cv;
          if (pl.kind === 'file') {
            const t = tiffs.get(img.id), L = t.levels[pl.level];
            const data = await readScaled(t, L, pl.lwin, pl.tw, pl.th, { signal: ac.signal });
            cv = rgbaCanvas(data, pl.tw, pl.th, 1);
          } else {
            const P = PRESETS[img.xyz.preset] || {};
            cv = document.createElement('canvas'); cv.width = pl.nx * 256 + 2; cv.height = pl.ny * 256 + 2;
            const r = await fetchTiles({ tpl: img.xyz.url || P.url, subs: P.subs, z: pl.z, x0: pl.x0, y0: pl.y0, nx: pl.nx, ny: pl.ny, api, ctx: cv.getContext('2d'), ox: 1, oy: 1, signal: ac.signal });
            if (r.fail === r.total) cv = null;
          }
          if (ac.signal.aborted || !S.images.includes(img)) continue;
          if (cv) { details.set(img.id, makeDetail(img, pl, cv)); onUpdate(img.id); }
        } catch (e) { if (e?.name !== 'AbortError') console.warn('detail citra', e); }
        finally { if (pending.get(img.id) === ac) pending.delete(img.id); onBusy && onBusy(false, img); }
      }
    } while (again);
  } finally { running = false; }
}
// buang data citra yang tidak lagi ada di proyek (mis. setelah membuka proyek lain)
export function pruneImages() { const ids = new Set(S.images.map(i => i.id)); for (const M of [canvases, tiffs]) for (const id of [...M.keys()]) if (!ids.has(id)) M.delete(id); for (const id of [...details.keys()]) if (!ids.has(id)) dropDetail(id); }
export function clearDetails() { for (const id of [...details.keys()]) dropDetail(id); }

// ---------- untuk EDIT RASTER (rasteredit.js / rastereditui.js) ----------
// piksel RGBA jendela [c0, r0, c1, r1] (piksel citra penuh) dalam ukuran tw × th: GeoTIFF dibaca langsung dari file pada
// level overview yang cukup tajam; citra lain dari tekstur dasar (resolusi maks MAXTEX)
export async function readPixels(img, win, tw, th, onProgress) {
  const [c0, r0, c1, r1] = win, t = tiffs.get(img.id);
  if (t) {
    const L = pickLevel(t, Math.min(1, tw / Math.max(1, c1 - c0))), kx = L.w / t.W, ky = L.h / t.H;
    const lw = [Math.floor(c0 * kx), Math.floor(r0 * ky), Math.min(L.w, Math.ceil(c1 * kx)), Math.min(L.h, Math.ceil(r1 * ky))];
    return { data: await readScaled(t, L, lw, tw, th, { onProgress }), w: tw, h: th };
  }
  const cv = canvases.get(img.id); if (!cv) throw new Error(`Piksel citra "${img.name}" belum dimuat`);
  const sx = (cv.width - 2) / img.w, sy = (cv.height - 2) / img.h;
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  g.drawImage(cv, 1 + c0 * sx, 1 + r0 * sy, (c1 - c0) * sx, (r1 - r0) * sy, 0, 0, tw, th);
  return { data: g.getImageData(0, 0, tw, th).data, w: tw, h: th };
}
// resolusi asli yang tersedia (piksel tekstur / piksel citra) — untuk citra non-GeoTIFF besar yang diperkecil saat dimuat
export function pixelScale(img) { if (tiffs.has(img.id)) return 1; const cv = canvases.get(img.id); return cv ? (cv.width - 2) / img.w : 1; }
// tambah citra hasil edit (piksel di kanvas) ke daftar citra
export function addRasterImage({ name, px, affine, path = null, georef = 'manual', mode = 'plane', dtmId = null }) {
  const c = document.createElement('canvas'); c.width = px.w; c.height = px.h;
  c.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
  const img = { id: newId(), name, path, kind: 'file', w: px.w, h: px.h, affine, georef, visible: true, opacity: 1, mode, dtmId, z: null, edited: true };
  putCanvas(img.id, c, px.w, px.h);
  S.images.push(img);
  return img;
}
