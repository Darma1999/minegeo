// MineGeo - citra: orthophoto (dengan / tanpa georeferensi), satelit online (XYZ), drape ke DTM
import { S, newId, extent } from './state.js';
import { utmToLatLon, latLonToUTM } from './io.js';
import { fromArrayBuffer } from 'geotiff';

const canvases = new Map();          // id -> canvas tekstur (dengan border transparan 1 px)
const MAXTEX = 8192;
export const getCanvas = (id) => canvases.get(id) || null;
export const hasPixels = (id) => canvases.has(id);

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
export function pixelOf(img, x, y) {
  if (img.kind === 'xyz') {
    const [lat, lon] = utmToLatLon(x, y, img.xyz.zone, img.xyz.south);
    const n = 256 * Math.pow(2, img.xyz.z);
    const px = (lon + 180) / 360 * n;
    const s = Math.sin(lat * Math.PI / 180);
    const py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
    return [px - img.xyz.x0 * 256, py - img.xyz.y0 * 256];
  }
  const [a, b, c, d, e, f] = img.affine;
  const det = b * f - c * e;
  return [(f * (x - a) - c * (y - d)) / det, (-e * (x - a) + b * (y - d)) / det];
}
export function worldOfPixel(img, col, row) {
  if (img.kind === 'xyz') {
    const n = 256 * Math.pow(2, img.xyz.z);
    const px = col + img.xyz.x0 * 256, py = row + img.xyz.y0 * 256;
    const lon = px / n * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * py / n))) * 180 / Math.PI;
    return latLonToUTM(lat, lon, img.xyz.zone).slice(0, 2);
  }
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
async function decodeTIFF(buf) {
  const tiff = await fromArrayBuffer(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  const im = await tiff.getImage();
  const w = im.getWidth(), h = im.getHeight();
  let affine = null;
  try {
    const o = im.getOrigin(), r = im.getResolution();
    if (o && r && isFinite(o[0]) && isFinite(r[0]) && r[0] !== 0) affine = [o[0], r[0], 0, o[1], 0, r[1]];
  } catch { /* tanpa georeferensi */ }
  const sc = Math.min(1, MAXTEX / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * sc)), th = Math.max(1, Math.round(h * sc));
  const rgb = await im.readRGB({ width: tw, height: th, interleave: true, enableAlpha: true });
  const ch = rgb.length / (tw * th);
  const id = new ImageData(tw, th);
  for (let i = 0, j = 0; i < tw * th; i++) {
    id.data[j++] = rgb[i * ch]; id.data[j++] = rgb[i * ch + 1]; id.data[j++] = rgb[i * ch + 2]; id.data[j++] = ch >= 4 ? rgb[i * ch + 3] : 255;
  }
  const c = document.createElement('canvas'); c.width = tw; c.height = th; c.getContext('2d').putImageData(id, 0, 0);
  return { src: c, w, h, affine };
}
export function parseWorldFile(text) {
  const v = text.split(/\s+/).map(Number).filter(x => isFinite(x));
  if (v.length < 6) return null;
  const [A, D, B, E, C, F] = v;
  // world file mengacu pusat piksel kiri-atas; ubah ke acuan pojok piksel
  return [C - 0.5 * A - 0.5 * B, A, B, F - 0.5 * D - 0.5 * E, D, E];
}
const WF = { jpg: ['jgw', 'jpgw', 'wld'], jpeg: ['jgw', 'jpegw', 'wld'], png: ['pgw', 'pngw', 'wld'], tif: ['tfw', 'tifw', 'wld'], tiff: ['tfw', 'tiffw', 'wld'], bmp: ['bpw', 'wld'], webp: ['wld'] };

export async function loadImageFile(file, api) {
  const ext = file.name.split('.').pop().toLowerCase();
  let dec, georef = 'none';
  if (ext === 'tif' || ext === 'tiff') {
    dec = await decodeTIFF(file.data);
    if (dec.affine) georef = 'geotiff';
  } else {
    const blob = new Blob([file.data]);
    const bmp = await createImageBitmap(blob);
    dec = { src: bmp, w: bmp.width, h: bmp.height, affine: null };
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
  putCanvas(img.id, dec.src, dec.w, dec.h);
  S.images.push(img);
  return img;
}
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
export async function loadXYZ({ b, zone, south, z, preset, url, api, onProgress }) {
  const P = PRESETS[preset] || { url, max: 20 };
  const tpl = url || P.url;
  const cs = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => utmToLatLon(x, y, zone, south));
  const lats = cs.map(c => c[0]), lons = cs.map(c => c[1]);
  const x0 = Math.floor(lon2x(Math.min(...lons), z)), x1 = Math.floor(lon2x(Math.max(...lons), z));
  const y0 = Math.floor(lat2y(Math.max(...lats), z)), y1 = Math.floor(lat2y(Math.min(...lats), z));
  const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
  if (nx * ny > 400) throw new Error(`Terlalu banyak tile (${nx * ny}). Perkecil area atau zoom.`);
  const c = document.createElement('canvas'); c.width = nx * 256; c.height = ny * 256;
  const g = c.getContext('2d');
  const jobs = []; for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push([tx, ty]);
  let done = 0, fail = 0, k = 0;
  const worker = async () => {
    while (k < jobs.length) {
      const [tx, ty] = jobs[k++];
      const u = tpl.replace('{z}', z).replace('{x}', tx).replace('{y}', ty).replace('{s}', (P.subs || ['a'])[(tx + ty) % (P.subs || ['a']).length]);
      const r = await api.netGet(u);
      if (r && r.ok) { try { const bmp = await createImageBitmap(new Blob([r.data])); g.drawImage(bmp, (tx - x0) * 256, (ty - y0) * 256); } catch { fail++; } } else fail++;
      done++; onProgress && onProgress(done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));
  if (fail === jobs.length) throw new Error('Semua tile gagal diunduh (cek koneksi internet).');
  const img = { id: newId(), name: `${(PRESETS[preset] || {}).label?.split(' (')[0] || 'Satelit'} z${z}`, kind: 'xyz', w: c.width, h: c.height, xyz: { z, x0, y0, zone, south, preset, url: tpl, b }, visible: true, opacity: 1, mode: 'plane', dtmId: null, z: null };
  putCanvas(img.id, c, c.width, c.height);
  S.images.push(img);
  return { img, fail, total: jobs.length };
}
export function removeImage(id) { canvases.delete(id); S.images = S.images.filter(i => i.id !== id); }
export async function reloadImage(img, api) {
  if (img.kind === 'file' && img.path && api) {
    const f = await api.readBinary(img.path); if (!f) return false;
    const ext = img.path.split('.').pop().toLowerCase();
    if (ext === 'tif' || ext === 'tiff') { const d = await decodeTIFF(f.data); putCanvas(img.id, d.src, d.w, d.h); }
    else { const bmp = await createImageBitmap(new Blob([f.data])); putCanvas(img.id, bmp, bmp.width, bmp.height); }
    return true;
  }
  return false;
}
export const imageMeta = (img) => { const { ...m } = img; return m; };
