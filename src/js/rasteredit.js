// MineGeo - EDIT RASTER / CITRA (modul murni, tanpa DOM): potong, klip poligon, warna, transparansi, resample / luruskan
// ke utara, gabung (mosaik), tulis GeoTIFF / world file / .prj. Data piksel: { data: Uint8ClampedArray RGBA, w, h }.
// Affine [a, b, c, d, e, f]: x = a + b·kolom + c·baris, y = d + e·kolom + f·baris (acuan POJOK piksel, sama dengan imagery.js).

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function invAffine(A) {
  const [a, b, c, d, e, f] = A, det = b * f - c * e;
  if (Math.abs(det) < 1e-30) throw new Error('Georeferensi citra tidak valid');
  return (x, y) => [(f * (x - a) - c * (y - d)) / det, (-e * (x - a) + b * (y - d)) / det];
}
export const pixelSize = (A) => Math.sqrt(Math.abs(A[1] * A[5] - A[2] * A[4]));
export const isNorthUp = (A) => Math.abs(A[2]) < 1e-12 && Math.abs(A[4]) < 1e-12 && A[1] > 0 && A[5] < 0;
// affine jendela piksel [c0, r0] dengan faktor skala s (piksel baru = s piksel lama)
export function subAffine(A, c0, r0, s = 1) { const [a, b, c, d, e, f] = A; return [a + b * c0 + c * r0, b * s, c * s, d + e * c0 + f * r0, e * s, f * s]; }
// kotak dunia [xmin, ymin, xmax, ymax] dari affine + ukuran
export function bboxOf(A, w, h) {
  const P = [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => [A[0] + A[1] * u + A[2] * v, A[3] + A[4] * u + A[5] * v]);
  return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
}
export const interBox = (a, b) => { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[2] > r[0] && r[3] > r[1] ? r : null; };
export const unionBox = (L) => L.reduce((u, b) => u ? [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])] : b.slice(), null);
// jendela piksel (dibulatkan keluar, dijepit ke citra) yang menutupi kotak dunia
export function pixelWindow(A, w, h, box) {
  const inv = invAffine(A), P = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(([x, y]) => inv(x, y));
  const c0 = clamp(Math.floor(Math.min(...P.map(p => p[0]))), 0, w), c1 = clamp(Math.ceil(Math.max(...P.map(p => p[0]))), 0, w);
  const r0 = clamp(Math.floor(Math.min(...P.map(p => p[1]))), 0, h), r1 = clamp(Math.ceil(Math.max(...P.map(p => p[1]))), 0, h);
  return c1 > c0 && r1 > r0 ? [c0, r0, c1, r1] : null;
}
// potong jendela piksel dari data
export function cropPixels(px, win) {
  const [c0, r0, c1, r1] = win, w = c1 - c0, h = r1 - r0, out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) out.set(px.data.subarray(((r0 + r) * px.w + c0) * 4, ((r0 + r) * px.w + c1) * 4), r * w * 4);
  return { data: out, w, h };
}

// ---------- WARNA ----------
// o: brightness (−100…100), contrast (−100…100), gamma (0,1…5), saturation (−100…100), gray, invert
export function adjustPixels(px, o = {}) {
  const br = (+o.brightness || 0) * 2.55, ct = clamp(+o.contrast || 0, -99, 100), g = clamp(+o.gamma || 1, 0.1, 5), sat = 1 + clamp(+o.saturation || 0, -100, 100) / 100;
  const k = (259 * (ct * 2.55 + 255)) / (255 * (259 - ct * 2.55));
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) { let x = k * (v - 128) + 128 + br; x = clamp(x, 0, 255) / 255; x = Math.pow(x, 1 / g) * 255; if (o.invert) x = 255 - x; lut[v] = Math.round(x); }
  const d = px.data, out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], gg = d[i + 1], b = d[i + 2];
    if (o.gray || sat !== 1) { const l = 0.299 * r + 0.587 * gg + 0.114 * b; const s = o.gray ? 0 : sat; r = l + (r - l) * s; gg = l + (gg - l) * s; b = l + (b - l) * s; }
    out[i] = lut[clamp(Math.round(r), 0, 255)]; out[i + 1] = lut[clamp(Math.round(gg), 0, 255)]; out[i + 2] = lut[clamp(Math.round(b), 0, 255)]; out[i + 3] = d[i + 3];
  }
  return { data: out, w: px.w, h: px.h };
}
// warna → transparan (mis. bingkai hitam / putih nodata). edge = hanya area yang tersambung ke tepi citra (warna sama di
// tengah citra tidak ikut hilang). Hasil: jumlah piksel dibuat transparan.
export function colorToAlpha(px, rgb, tol = 10, edge = false) {
  const d = px.data, n = px.w * px.h, t2 = tol * tol * 3;
  const near = (i) => { const j = i * 4, a = d[j] - rgb[0], b = d[j + 1] - rgb[1], c = d[j + 2] - rgb[2]; return d[j + 3] > 0 && a * a + b * b + c * c <= t2; };
  let cnt = 0;
  if (!edge) { for (let i = 0; i < n; i++) if (near(i)) { d[i * 4 + 3] = 0; cnt++; } return cnt; }
  const seen = new Uint8Array(n), st = [];
  const push = (i) => { if (!seen[i]) { seen[i] = 1; if (d[i * 4 + 3] === 0 || near(i)) st.push(i); } };
  for (let c = 0; c < px.w; c++) { push(c); push((px.h - 1) * px.w + c); }
  for (let r = 0; r < px.h; r++) { push(r * px.w); push(r * px.w + px.w - 1); }
  while (st.length) { const i = st.pop(); if (d[i * 4 + 3]) { d[i * 4 + 3] = 0; cnt++; } const c = i % px.w, r = (i - c) / px.w; if (c) push(i - 1); if (c < px.w - 1) push(i + 1); if (r) push(i - px.w); if (r < px.h - 1) push(i + px.w); }
  return cnt;
}
// di luar poligon (koordinat dunia; beberapa poligon = gabungan, aturan genap-ganjil per poligon) → transparan
export function maskPolygons(px, A, polys, keepInside = true) {
  const inv = invAffine(A), P = polys.map(pl => pl.map(([x, y]) => inv(x, y))).filter(pl => pl.length >= 3);
  const d = px.data, xs = [];
  let cut = 0;
  for (let r = 0; r < px.h; r++) {
    const y = r + 0.5, ins = new Uint8Array(px.w);
    for (const pl of P) {
      xs.length = 0;
      for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) { const a = pl[i], b = pl[j]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) { const c0 = clamp(Math.ceil(xs[k] - 0.5), 0, px.w), c1 = clamp(Math.ceil(xs[k + 1] - 0.5), 0, px.w); for (let c = c0; c < c1; c++) ins[c] = 1; }
    }
    for (let c = 0; c < px.w; c++) if (!!ins[c] !== keepInside) { const j = (r * px.w + c) * 4 + 3; if (d[j]) { d[j] = 0; cut++; } }
  }
  return cut;
}
// pangkas tepi yang seluruhnya transparan → jendela piksel (null bila kosong)
export function opaqueWindow(px) {
  let c0 = px.w, r0 = px.h, c1 = -1, r1 = -1;
  for (let r = 0; r < px.h; r++) for (let c = 0; c < px.w; c++) if (px.data[(r * px.w + c) * 4 + 3]) { if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r; }
  return c1 < 0 ? null : [c0, r0, c1 + 1, r1 + 1];
}

// ---------- RESAMPLE / LURUSKAN KE UTARA / GABUNG (MOSAIK) ----------
// grid keluaran utara-atas di kotak dunia box dengan ukuran piksel ps; sumber [{ px, toPix(x, y) → [kolom, baris] }] urut
// dari ATAS (sumber pertama menutupi yang di bawahnya; piksel transparan diisi sumber berikutnya). Bilinear (premultiplied).
export function gridFor(box, ps, maxPx = 120e6, maxSide = 16384) {
  const w = Math.max(1, Math.round((box[2] - box[0]) / ps)), h = Math.max(1, Math.round((box[3] - box[1]) / ps));
  if (w > maxSide || h > maxSide || w * h > maxPx) { const k = Math.max(w / maxSide, h / maxSide, Math.sqrt(w * h / maxPx)); return { ...gridFor(box, ps * k * 1.0001, maxPx, maxSide), scaled: k }; }
  return { w, h, ps, A: [box[0], ps, 0, box[3], 0, -ps], scaled: 1 };
}
function sampleBilinear(px, u, v, out) {
  u -= 0.5; v -= 0.5;
  const c0 = Math.floor(u), r0 = Math.floor(v), tu = u - c0, tv = v - r0, d = px.data, W = px.w, H = px.h;
  let r = 0, g = 0, b = 0, a = 0, wsum = 0;
  for (let k = 0; k < 4; k++) {
    const c = clamp(c0 + (k & 1), 0, W - 1), rr = clamp(r0 + (k >> 1), 0, H - 1), wt = ((k & 1) ? tu : 1 - tu) * ((k >> 1) ? tv : 1 - tv);
    if (wt <= 0) continue; const j = (rr * W + c) * 4, al = d[j + 3] / 255 * wt;
    r += d[j] * al; g += d[j + 1] * al; b += d[j + 2] * al; a += al; wsum += wt;
  }
  if (a <= 1e-6) { out[3] = 0; return; }
  out[0] = r / a; out[1] = g / a; out[2] = b / a; out[3] = a / Math.max(1e-9, wsum) * 255;
}
export function warpMerge(sources, grid, o = {}) {
  const { w, h, A } = grid, out = new Uint8ClampedArray(w * h * 4), tmp = [0, 0, 0, 0];
  const near = o.method === 'nearest';
  for (let r = 0; r < h; r++) {
    const y = A[3] + A[5] * (r + 0.5);
    for (let c = 0; c < w; c++) {
      const x = A[0] + A[1] * (c + 0.5), j = (r * w + c) * 4;
      for (const s of sources) {
        const [u, v] = s.toPix(x, y); if (!(u >= 0 && v >= 0 && u < s.px.w && v < s.px.h)) continue;
        if (near) { const k = ((v | 0) * s.px.w + (u | 0)) * 4; if (!s.px.data[k + 3]) continue; tmp[0] = s.px.data[k]; tmp[1] = s.px.data[k + 1]; tmp[2] = s.px.data[k + 2]; tmp[3] = s.px.data[k + 3]; }
        else { sampleBilinear(s.px, u, v, tmp); if (tmp[3] < 1) continue; }
        if (out[j + 3] === 0) { out[j] = tmp[0]; out[j + 1] = tmp[1]; out[j + 2] = tmp[2]; out[j + 3] = tmp[3]; }
        else { const a0 = out[j + 3] / 255, a1 = tmp[3] / 255 * (1 - a0), at = a0 + a1; out[j] = (out[j] * a0 + tmp[0] * a1) / at; out[j + 1] = (out[j + 1] * a0 + tmp[1] * a1) / at; out[j + 2] = (out[j + 2] * a0 + tmp[2] * a1) / at; out[j + 3] = at * 255; }
        if (out[j + 3] >= 254) break;
      }
    }
  }
  return { data: out, w, h };
}

// ---------- EKSPOR: world file, .prj, GeoTIFF ----------
export function worldFileText(A) {
  const [a, b, c, d, e, f] = A, f12 = (v) => (+v).toFixed(12).replace(/\.?0+$/, '');
  return [b, e, c, f, a + 0.5 * b + 0.5 * c, d + 0.5 * e + 0.5 * f].map(f12).join('\r\n') + '\r\n';
}
export const utmEPSG = (zone, south) => (south ? 32700 : 32600) + (+zone | 0);
export function prjWKT(zone, south) {
  const z = +zone | 0, cm = -183 + 6 * z;
  return `PROJCS["WGS 84 / UTM zone ${z}${south ? 'S' : 'N'}",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",${cm}],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",${south ? 10000000 : 0}],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Easting",EAST],AXIS["Northing",NORTH],AUTHORITY["EPSG","${utmEPSG(z, south)}"]]`;
}
// deflate (format zlib) memakai CompressionStream — ada di Chromium / Electron & Node ≥ 18
async function zlib(u8) {
  const cs = new CompressionStream('deflate'), wr = cs.writable.getWriter(); wr.write(u8); wr.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}
// GeoTIFF RGBA 8-bit, strip, utara-atas (ModelPixelScale + ModelTiepoint), GeoKey EPSG UTM WGS 84 (bila epsg diberi),
// alpha = ExtraSamples 2 (tanpa premultiply). compress: deflate (default) / none. Hasil Uint8Array.
export async function writeGeoTIFF(px, A, o = {}) {
  if (!isNorthUp(A)) throw new Error('GeoTIFF hanya untuk citra utara-atas — luruskan ke utara dulu');
  const { w, h } = px, rps = Math.max(1, Math.min(h, Math.floor(262144 / (w * 4)) || 1)), ns = Math.ceil(h / rps), comp = o.compress !== 'none';
  const strips = [];
  for (let s = 0; s < ns; s++) { const raw = new Uint8Array(px.data.buffer, px.data.byteOffset + s * rps * w * 4, Math.min(rps, h - s * rps) * w * 4); strips.push(comp ? await zlib(raw) : raw.slice()); }
  const geo = o.epsg ? [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, o.epsg] : null;   // ModelType projected, RasterPixelIsArea, ProjectedCS
  // tag: [id, type, values]; type 3 = SHORT, 4 = LONG, 12 = DOUBLE
  const T = [[256, 4, [w]], [257, 4, [h]], [258, 3, [8, 8, 8, 8]], [259, 3, [comp ? 8 : 1]], [262, 3, [2]], [273, 4, strips.map(() => 0)], [277, 3, [4]], [278, 4, [rps]], [279, 4, strips.map(q => q.length)], [284, 3, [1]], [338, 3, [2]],
    [33550, 12, [A[1], -A[5], 0]], [33922, 12, [0, 0, 0, A[0], A[3], 0]]];
  if (geo) T.push([34735, 3, geo]);
  if (o.nodata != null) T.push([42113, 2, String(o.nodata) + '\0']);
  T.sort((a, b) => a[0] - b[0]);
  const SZ = { 2: 1, 3: 2, 4: 4, 12: 8 }, cnt = (t) => (t[1] === 2 ? t[2].length : t[2].length);
  const ifdLen = 2 + T.length * 12 + 4; let extra = 0; for (const t of T) { const n = cnt(t) * SZ[t[1]]; if (n > 4) extra += n + (n & 1); }
  const ifdOff = 8, dataOff = ifdOff + ifdLen + extra; let total = dataOff; const offs = []; for (const s of strips) { offs.push(total); total += s.length + (s.length & 1); }
  T.find(t => t[0] === 273)[2] = offs;
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x49; u8[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true);
  dv.setUint16(ifdOff, T.length, true); let p = ifdOff + 2, xo = ifdOff + ifdLen;
  const put = (at, t) => { const v = t[2]; for (let i = 0; i < cnt(t); i++) { if (t[1] === 2) dv.setUint8(at + i, v.charCodeAt(i)); else if (t[1] === 3) dv.setUint16(at + 2 * i, v[i], true); else if (t[1] === 4) dv.setUint32(at + 4 * i, v[i], true); else dv.setFloat64(at + 8 * i, v[i], true); } };
  for (const t of T) { const n = cnt(t) * SZ[t[1]]; dv.setUint16(p, t[0], true); dv.setUint16(p + 2, t[1], true); dv.setUint32(p + 4, cnt(t), true); if (n <= 4) put(p + 8, t); else { dv.setUint32(p + 8, xo, true); put(xo, t); xo += n + (n & 1); } p += 12; }
  dv.setUint32(p, 0, true);
  strips.forEach((s, i) => u8.set(s, offs[i]));
  return u8;
}
