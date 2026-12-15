'use strict';
// Model geoid (undulasi N, meter) untuk pengolah foto udara — modul murni (tanpa Electron / DOM), dipakai proses
// utama, jendela foto (esbuild) dan uji akurasi (sec 59).
//
// Grid disimpan seragam: { name, lat0, lon0, dlat, dlon, rows, cols, data: Float32Array (baris 0 = paling selatan,
// tiap baris barat → timur, NaN = kosong), wrap (meliputi 360°) }. lat0 / lon0 = posisi SIMPUL pertama (bukan pojok sel).
// Pembaca: GTX (PROJ / NOAA VDatum, mis. INAGEOID2020*.gtx), NGS .bin (GEOID18/12B), NGS ASCII, Surfer DSAA / DSBB / DSRB,
// ESRI ASCII grid (.asc), ISG 1.0 / 2.0 (ISGeoid), NGA .GRD (WW15MGH), XYZ / CSV (lintang bujur N, grid teratur) dan
// format MineGeo .mgeoid. GeoTIFF dibaca di jendela foto (geotiff.js) lalu diserahkan ke `fromArray`.
// H (ortometrik) = h (ellipsoid) − N.

const NAN = NaN;

function mk(o) {
  const g = { name: o.name || 'geoid', lat0: +o.lat0, lon0: +o.lon0, dlat: +o.dlat, dlon: +o.dlon, rows: o.rows | 0, cols: o.cols | 0, data: o.data, source: o.source || '', format: o.format || '' };
  if (!(g.rows >= 2 && g.cols >= 2)) throw new Error('Grid geoid terlalu kecil (minimal 2 × 2 simpul)');
  if (!(g.dlat > 0 && g.dlon > 0) || !isFinite(g.lat0) || !isFinite(g.lon0)) throw new Error('Header grid geoid tidak valid');
  if (!g.data || g.data.length !== g.rows * g.cols) throw new Error(`Jumlah nilai grid tidak sesuai header (${g.data ? g.data.length : 0} ≠ ${g.rows} × ${g.cols})`);
  g.wrap = o.wrap != null ? !!o.wrap : g.cols * g.dlon >= 360 - g.dlon * 0.01;
  return g;
}
// nodata → NaN (nilai sangat besar juga dianggap kosong)
function clean(data, nodata) {
  const out = data instanceof Float32Array ? data : Float32Array.from(data);
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (!isFinite(v) || Math.abs(v) > 1e4 || (nodata != null && Math.abs(v - nodata) < 1e-3 * Math.max(1, Math.abs(nodata)))) out[i] = NAN; }
  return out;
}
// array baris utara → selatan menjadi selatan → utara
function flipRows(data, rows, cols) {
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) out.set(data.subarray((rows - 1 - r) * cols, (rows - r) * cols), r * cols);
  return out;
}
const asU8 = (b) => b instanceof Uint8Array ? b : b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
const dv = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const text = (u8, n) => { let s = ''; const m = Math.min(u8.length, n == null ? u8.length : n); for (let i = 0; i < m; i++) s += String.fromCharCode(u8[i]); return s; };
function utf8(u8) { try { return new TextDecoder('utf-8').decode(u8); } catch { return text(u8); } }

// ---------- pembaca biner ----------
// GTX: header big-endian 40 byte (lat0, lon0, dlat, dlon: float64; rows, cols: int32), float32 BE baris dari selatan
function readGtx(u8, name) {
  const d = dv(u8);
  const tryE = (le) => ({ lat0: d.getFloat64(0, le), lon0: d.getFloat64(8, le), dlat: d.getFloat64(16, le), dlon: d.getFloat64(24, le), rows: d.getInt32(32, le), cols: d.getInt32(36, le), le });
  let h = tryE(false);
  const ok = (h) => h.rows > 1 && h.cols > 1 && h.rows < 1e6 && h.cols < 1e6 && 40 + h.rows * h.cols * 4 === u8.length && Math.abs(h.lat0) <= 90.0001 && h.dlat > 0 && h.dlon > 0;
  if (!ok(h)) { h = tryE(true); if (!ok(h)) throw new Error('Berkas GTX tidak valid (ukuran tidak sesuai header)'); }
  const data = new Float32Array(h.rows * h.cols);
  for (let i = 0; i < data.length; i++) data[i] = d.getFloat32(40 + i * 4, h.le);
  let lon0 = h.lon0; if (lon0 > 180) lon0 -= 360;
  return mk({ name, format: 'GTX', lat0: h.lat0, lon0, dlat: h.dlat, dlon: h.dlon, rows: h.rows, cols: h.cols, data: clean(data, -88.8888) });
}
// NGS .bin (GEOID18, GEOID12B, xGEOID): slat wlon dlat dlon (float64), nlat nlon ikind (int32), float32 baris dari selatan
function readNgsBin(u8, name) {
  const d = dv(u8);
  for (const le of [true, false]) {
    const h = { lat0: d.getFloat64(0, le), lon0: d.getFloat64(8, le), dlat: d.getFloat64(16, le), dlon: d.getFloat64(24, le), rows: d.getInt32(32, le), cols: d.getInt32(36, le), kind: d.getInt32(40, le) };
    if (h.kind !== 1 || !(h.rows > 1 && h.cols > 1) || 44 + h.rows * h.cols * 4 !== u8.length) continue;
    const data = new Float32Array(h.rows * h.cols);
    for (let i = 0; i < data.length; i++) data[i] = d.getFloat32(44 + i * 4, le);
    let lon0 = h.lon0; if (lon0 > 180) lon0 -= 360;
    return mk({ name, format: 'NGS bin', lat0: h.lat0, lon0, dlat: h.dlat, dlon: h.dlon, rows: h.rows, cols: h.cols, data: clean(data, -88.8888) });
  }
  throw new Error('Berkas NGS .bin tidak valid');
}
// Surfer 6 biner: "DSBB" nx ny (int16) xlo xhi ylo yhi zlo zhi (float64) lalu float32, baris dari ylo (selatan)
function readDsbb(u8, name) {
  const d = dv(u8), nx = d.getInt16(4, true), ny = d.getInt16(6, true);
  const xlo = d.getFloat64(8, true), xhi = d.getFloat64(16, true), ylo = d.getFloat64(24, true), yhi = d.getFloat64(32, true);
  if (56 + nx * ny * 4 > u8.length) throw new Error('Berkas Surfer DSBB terpotong');
  const data = new Float32Array(nx * ny);
  for (let i = 0; i < data.length; i++) data[i] = d.getFloat32(56 + i * 4, true);
  return mk({ name, format: 'Surfer 6 biner', lat0: ylo, lon0: xlo, dlat: (yhi - ylo) / (ny - 1), dlon: (xhi - xlo) / (nx - 1), rows: ny, cols: nx, data: clean(data, 1.70141e38) });
}
// Surfer 7: bagian bertanda (id int32, ukuran int32): DSRB, GRID (nRow nCol int32, xLL yLL xSize ySize zMin zMax rot blank float64), DATA (float64)
function readDsrb(u8, name) {
  const d = dv(u8); let o = 0, g = null, data = null;
  while (o + 8 <= u8.length) {
    const id = text(u8.subarray(o, o + 4)), sz = d.getInt32(o + 4, true); o += 8;
    if (id === 'GRID') g = { rows: d.getInt32(o, true), cols: d.getInt32(o + 4, true), x: d.getFloat64(o + 8, true), y: d.getFloat64(o + 16, true), dx: d.getFloat64(o + 24, true), dy: d.getFloat64(o + 32, true), blank: d.getFloat64(o + 64, true) };
    else if (id === 'DATA' && g) { data = new Float32Array(g.rows * g.cols); for (let i = 0; i < data.length; i++) data[i] = d.getFloat64(o + i * 8, true); break; }
    o += sz;                                             // DSRB (versi) dan bagian lain dilewati
  }
  if (!g || !data) throw new Error('Berkas Surfer 7 (DSRB) tidak valid');
  return mk({ name, format: 'Surfer 7', lat0: g.y, lon0: g.x, dlat: g.dy, dlon: g.dx, rows: g.rows, cols: g.cols, data: clean(data, g.blank) });
}
// format MineGeo: [uint32 LE panjang header][JSON][data] — i16 (× scale + offset) atau f32, baris 0 = selatan
function readMgeoid(u8, name) {
  const d = dv(u8), n = d.getUint32(0, true);
  const h = JSON.parse(text(u8.subarray(4, 4 + n)));
  if (h.format !== 'mgeoid') throw new Error('Bukan berkas .mgeoid');
  const N = h.rows * h.cols, o = 4 + n, data = new Float32Array(N);
  if (h.type === 'i16') { const s = h.scale || 1, b = h.offset || 0; for (let i = 0; i < N; i++) { const v = d.getInt16(o + i * 2, true); data[i] = v === -32768 ? NAN : v * s + b; } }
  else if (h.type === 'f32') { for (let i = 0; i < N; i++) data[i] = d.getFloat32(o + i * 4, true); }
  else throw new Error('Tipe data .mgeoid tidak dikenal: ' + h.type);
  return mk({ ...h, name: h.name || name, format: h.srcFormat || 'MineGeo', data: clean(data, null) });
}
// grid → berkas .mgeoid (float32, tanpa kehilangan presisi). Dikompres gzip oleh pemanggil.
function toMgeoid(g, extra = {}) {
  const h = { format: 'mgeoid', v: 1, name: g.name, lat0: g.lat0, lon0: g.lon0, dlat: g.dlat, dlon: g.dlon, rows: g.rows, cols: g.cols, type: 'f32', wrap: g.wrap, source: g.source || '', srcFormat: g.format || '', ...extra };
  let hb = new TextEncoder().encode(JSON.stringify(h));
  const pad = (8 - ((hb.length + 4) % 8)) % 8;
  const hdr = new Uint8Array(hb.length + pad).fill(32); hdr.set(hb); hb = hdr;
  const out = new Uint8Array(4 + hb.length + g.rows * g.cols * 4), d = dv(out);
  d.setUint32(0, hb.length, true); out.set(hb, 4);
  for (let i = 0; i < g.data.length; i++) d.setFloat32(4 + hb.length + i * 4, g.data[i], true);
  return out;
}
// grid → GTX (big-endian, nodata −88.8888) — dipakai skrip koreksi DEM (Python ODM)
function toGtx(g) {
  const out = new Uint8Array(40 + g.rows * g.cols * 4), d = dv(out);
  d.setFloat64(0, g.lat0); d.setFloat64(8, g.lon0); d.setFloat64(16, g.dlat); d.setFloat64(24, g.dlon); d.setInt32(32, g.rows); d.setInt32(36, g.cols);
  for (let i = 0; i < g.data.length; i++) d.setFloat32(40 + i * 4, isFinite(g.data[i]) ? g.data[i] : -88.8888);
  return out;
}

// ---------- pembaca teks ----------
const nums = (s) => (String(s).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][-+]?\d+)?/g) || []).map(x => +x.replace(/[dD]/, 'e'));
// Surfer 6 ASCII
function readDsaa(s, name) {
  const v = nums(s.replace(/^\s*DSAA/, ''));
  const [nx, ny, xlo, xhi, ylo, yhi] = v;
  const data = Float32Array.from(v.slice(8, 8 + nx * ny));
  if (data.length !== nx * ny) throw new Error('Berkas Surfer DSAA terpotong');
  return mk({ name, format: 'Surfer ASCII', lat0: ylo, lon0: xlo, dlat: (yhi - ylo) / (ny - 1), dlon: (xhi - xlo) / (nx - 1), rows: ny, cols: nx, data: clean(data, 1.70141e38) });
}
// ESRI ASCII grid: header kunci-nilai, data baris dari UTARA; xllcorner = pojok sel (simpul = +½ sel)
function readEsriAsc(s, name) {
  const lines = s.split(/\r?\n/); const h = {}; let i = 0;
  for (; i < lines.length; i++) { const m = /^\s*([a-z_]+)\s+(\S+)/i.exec(lines[i]); if (!m || !isNaN(+m[1])) break; h[m[1].toLowerCase()] = +m[2]; }
  const cols = h.ncols, rows = h.nrows, dx = h.cellsize || h.dx, dy = h.cellsize || h.dy;
  if (!(cols > 1 && rows > 1 && dx > 0 && dy > 0)) throw new Error('Header ESRI ASCII grid tidak lengkap (ncols, nrows, cellsize)');
  const x0 = h.xllcenter != null ? h.xllcenter : h.xllcorner + dx / 2, y0 = h.yllcenter != null ? h.yllcenter : h.yllcorner + dy / 2;
  const v = nums(lines.slice(i).join(' '));
  if (v.length < rows * cols) throw new Error('Berkas ESRI ASCII grid terpotong');
  return mk({ name, format: 'ESRI ASCII', lat0: y0, lon0: x0, dlat: dy, dlon: dx, rows, cols, data: clean(flipRows(Float32Array.from(v.slice(0, rows * cols)), rows, cols), h.nodata_value) });
}
// NGS ASCII (.asc GEOID): baris 1 = slat wlon dlat dlon nlat nlon ikind, lalu nilai baris dari selatan
function readNgsAsc(s, name) {
  const v = nums(s); const [lat0, lon0r, dlat, dlon, rows, cols] = v;
  const data = Float32Array.from(v.slice(7, 7 + rows * cols));
  if (data.length !== rows * cols) throw new Error('Berkas NGS ASCII terpotong');
  return mk({ name, format: 'NGS ASCII', lat0, lon0: lon0r > 180 ? lon0r - 360 : lon0r, dlat, dlon, rows, cols, data: clean(data, -88.8888) });
}
// NGA .GRD (WW15MGH.GRD / Und_min*.grd): baris 1 = selatan utara barat timur dlat dlon; data baris dari UTARA
function readNgaGrd(s, name) {
  const v = nums(s); const [s0, n0, w0, e0, dlat, dlon] = v;
  const rows = Math.round((n0 - s0) / dlat) + 1, cols = Math.round((e0 - w0) / dlon) + 1;
  const data = Float32Array.from(v.slice(6, 6 + rows * cols));
  if (data.length !== rows * cols) throw new Error('Berkas .GRD terpotong');
  let lon0 = w0 > 180 ? w0 - 360 : w0;
  return mk({ name, format: 'NGA GRD', lat0: s0, lon0, dlat, dlon, rows, cols, data: clean(flipRows(data, rows, cols), 9999) });
}
// derajat dari "−6.5" atau DMS "-6°30'00\"" / "-6 30 00"
function deg(s) {
  s = String(s).trim();
  if (/^[-+]?\d+(\.\d+)?$/.test(s)) return +s;
  const neg = /^-/.test(s) || /[SW]$/i.test(s);
  const p = nums(s.replace(/^-/, ''));
  if (!p.length) return NaN;
  const v = Math.abs(p[0]) + (p[1] || 0) / 60 + (p[2] || 0) / 3600;
  return neg ? -v : v;
}
// ISG (International Service for the Geoid) 1.0 / 2.0: header "kunci : nilai" / "kunci = nilai", data baris dari UTARA
function readIsg(s, name) {
  const a = s.indexOf('end_of_head');
  if (a < 0) throw new Error('Berkas ISG tanpa "end_of_head"');
  const head = s.slice(0, a), body = s.slice(s.indexOf('\n', a) + 1);
  const h = {};
  for (const l of head.split(/\r?\n/)) { const m = /^\s*([^:=]+?)\s*[:=]\s*(.*?)\s*$/.exec(l); if (m) h[m[1].toLowerCase().replace(/\s+/g, ' ')] = m[2]; }
  const g = (k) => deg(h[k]);
  let latMin = g('lat min'), latMax = g('lat max'), lonMin = g('lon min'), lonMax = g('lon max'), dlat = g('delta lat'), dlon = g('delta lon');
  let rows = +h.nrows, cols = +h.ncols;
  if (!(dlat > 0 && dlon > 0)) throw new Error('Header ISG tidak lengkap (delta lat / delta lon)');
  if (!rows) rows = Math.round((latMax - latMin) / dlat) + 1;
  if (!cols) cols = Math.round((lonMax - lonMin) / dlon) + 1;
  // registrasi: simpul di batas (gridline) atau di tengah sel (pixel)
  const cell = /pixel|cell/i.test(h['grid registration'] || '') || Math.abs((latMax - latMin) / dlat - rows) < 0.01;
  const lat0 = cell ? latMin + dlat / 2 : latMin, lon0 = cell ? lonMin + dlon / 2 : lonMin;
  const v = nums(body);
  if (v.length < rows * cols) throw new Error('Berkas ISG terpotong');
  const nod = h.nodata != null ? +h.nodata : -9999;
  return mk({ name: h['model name'] || name, format: 'ISG', lat0, lon0, dlat, dlon, rows, cols, data: clean(flipRows(Float32Array.from(v.slice(0, rows * cols)), rows, cols), nod), source: h['model name'] || '' });
}
// XYZ / CSV: lintang bujur N (atau bujur lintang N; urutan ditebak dari judul kolom / rentang nilai), harus grid teratur
function readXyz(s, name) {
  const lines = s.split(/\r?\n/); const pts = []; let head = null;
  for (const raw of lines) {
    const l = raw.trim(); if (!l || l.startsWith('#')) continue;
    const t = (/[;\t]/.test(l) ? l.split(/[;\t]/) : l.includes(',') ? l.split(',') : l.split(/\s+/)).map(x => x.trim());
    const v = t.map(x => +x.replace(',', '.'));
    if (v.slice(0, 3).some(x => !isFinite(x))) { if (!pts.length && !head) head = t.map(x => x.toLowerCase()); continue; }
    pts.push(v);
  }
  if (pts.length < 4) throw new Error('Berkas XYZ: minimal 4 titik (lintang, bujur, N)');
  let iLat = 0, iLon = 1, iN = 2;
  if (head) {
    const f = (re) => head.findIndex(x => re.test(x));
    const a = f(/^(lat|lintang|phi|y)/), b = f(/^(lon|long|bujur|lambda|x)/), c = f(/^(n|und|geoid|undulasi|h|z|value)/);
    if (a >= 0 && b >= 0) { iLat = a; iLon = b; iN = c >= 0 && c !== a && c !== b ? c : [0, 1, 2].find(k => k !== a && k !== b); }
  } else if (pts.some(p => Math.abs(p[0]) > 90) && pts.every(p => Math.abs(p[1]) <= 90)) { iLat = 1; iLon = 0; }
  const uq = (k) => { const a = [...new Set(pts.map(p => Math.round(p[k] * 1e7) / 1e7))].sort((x, y) => x - y); return a; };
  const la = uq(iLat), lo = uq(iLon);
  const step = (a) => { const d = []; for (let i = 1; i < a.length; i++) d.push(a[i] - a[i - 1]); d.sort((x, y) => x - y); return d[d.length >> 1]; };
  const dlat = step(la), dlon = step(lo);
  if (!(dlat > 0 && dlon > 0)) throw new Error('Berkas XYZ: titik harus membentuk grid teratur (lintang & bujur berulang)');
  const rows = Math.round((la[la.length - 1] - la[0]) / dlat) + 1, cols = Math.round((lo[lo.length - 1] - lo[0]) / dlon) + 1;
  if (rows * cols > 5e7) throw new Error('Berkas XYZ: grid terlalu besar');
  const data = new Float32Array(rows * cols).fill(NAN);
  let off = 0;
  for (const p of pts) {
    const r = (p[iLat] - la[0]) / dlat, c = (p[iLon] - lo[0]) / dlon, ri = Math.round(r), ci = Math.round(c);
    if (Math.abs(r - ri) > 0.05 || Math.abs(c - ci) > 0.05) { off++; continue; }
    data[ri * cols + ci] = p[iN];
  }
  if (off > pts.length * 0.05) throw new Error(`Berkas XYZ: ${off} titik tidak berada di grid teratur — gunakan grid dengan jarak lintang & bujur tetap`);
  return mk({ name, format: 'XYZ', lat0: la[0], lon0: lo[0], dlat, dlon, rows, cols, data: clean(data, null) });
}

// ---------- deteksi format ----------
// bytes: Uint8Array (sudah didekompres bila .gz). Kembalian: grid. GeoTIFF → galat khusus (dibaca di jendela foto).
function readGrid(bytes, fileName = '') {
  const u8 = asU8(bytes), ext = (/\.([a-z0-9]+)$/i.exec(String(fileName).replace(/\.gz$/i, '')) || [])[1] || '';
  const name = String(fileName).replace(/^.*[\\/]/, '').replace(/\.gz$/i, '').replace(/\.[^.]+$/, '') || 'geoid';
  if (u8.length < 16) throw new Error('Berkas geoid terlalu kecil');
  const sig = text(u8, 4);
  const tif = (u8[0] === 0x49 && u8[1] === 0x49 && (u8[2] === 42 || u8[2] === 43) && u8[3] === 0) || (u8[0] === 0x4d && u8[1] === 0x4d && u8[2] === 0 && (u8[3] === 42 || u8[3] === 43));
  if (tif) { const e = new Error('GeoTIFF'); e.code = 'GEOTIFF'; throw e; }
  if (u8[0] === 0x1f && u8[1] === 0x8b) { const e = new Error('Berkas terkompres gzip'); e.code = 'GZIP'; throw e; }
  if (sig === 'DSBB') return readDsbb(u8, name);
  if (sig === 'DSRB') return readDsrb(u8, name);
  // .mgeoid: panjang header kecil diikuti JSON
  if (u8[4] === 0x7b && dv(u8).getUint32(0, true) < 4096) { try { return readMgeoid(u8, name); } catch (e) { if (ext === 'mgeoid') throw e; } }
  if (/^(gtx)$/i.test(ext)) return readGtx(u8, name);
  if (/^(bin|byn)$/i.test(ext)) { try { return readNgsBin(u8, name); } catch { return readGtx(u8, name); } }
  // biner tanpa ekstensi jelas: coba GTX lalu NGS
  const bin = [...u8.subarray(0, 64)].some(b => b < 9 || (b > 13 && b < 32 && b !== 27));   // byte kendali = biner (UTF-8 ° tetap teks)
  if (bin) {
    try { return readGtx(u8, name); } catch { }
    try { return readNgsBin(u8, name); } catch { }
    throw new Error('Format biner geoid tidak dikenal (didukung: GTX, NGS .bin, Surfer 6/7, .mgeoid, GeoTIFF)');
  }
  const s = utf8(u8.length > 200e6 ? u8.subarray(0, 200e6) : u8);
  const t = s.replace(/^﻿/, '').trimStart();
  if (/^DSAA/.test(t)) return readDsaa(t, name);
  if (/begin_of_head/i.test(t.slice(0, 5000)) || /end_of_head/.test(t.slice(0, 20000))) return readIsg(t, name);
  if (/^ncols\b/i.test(t) || /^nrows\b/i.test(t)) return readEsriAsc(t, name);
  const first = nums(t.split(/\r?\n/)[0]);
  if (first.length === 7 && first[6] === 1 && first[4] > 1 && first[5] > 1 && Number.isInteger(first[4])) return readNgsAsc(t, name);
  if (first.length === 6 && first[0] < first[1] && first[2] < first[3] && first[4] > 0 && first[5] > 0 && first[4] < 10) return readNgaGrd(t, name);
  return readXyz(t, name);
}
// GeoTIFF / raster lain yang sudah dibaca (jendela foto): nilai baris dari UTARA, bbox pojok sel (PixelIsArea) atau simpul (PixelIsPoint)
// o: { width, height, values, west, north, resX, resY, pointIsNode, nodata, name }
function fromArray(o) {
  const half = o.pointIsNode ? 0 : 0.5;
  const lat0 = o.north - (o.height - 1 + half) * o.resY, lon0 = o.west + half * o.resX;
  return mk({ name: o.name || 'geoid', format: o.format || 'GeoTIFF', lat0, lon0: lon0 > 180 ? lon0 - 360 : lon0, dlat: o.resY, dlon: o.resX, rows: o.height, cols: o.width, data: clean(flipRows(Float32Array.from(o.values), o.height, o.width), o.nodata) });
}

// ---------- interpolasi ----------
// N di (lat, lon), bilinear; simpul kosong diabaikan (rata-rata berbobot simpul yang ada). NaN di luar cakupan.
function undulation(g, lat, lon) {
  if (!g || !isFinite(lat) || !isFinite(lon)) return NAN;
  const r = (lat - g.lat0) / g.dlat;
  if (r < -1e-6 || r > g.rows - 1 + 1e-6) return NAN;
  let x = lon - g.lon0;
  x = ((x % 360) + 360) % 360;                          // bujur dinormalkan ke rentang grid
  let c = x / g.dlon;
  if (!g.wrap && c > g.cols - 1 + 1e-6) { c = (x - 360) / g.dlon; if (c < -1e-6) return NAN; }
  const i = Math.min(Math.max(Math.floor(r), 0), g.rows - 2), u = Math.min(Math.max(r - i, 0), 1);
  let j = Math.floor(c), v = c - j;
  if (!g.wrap) { if (j > g.cols - 2) { j = g.cols - 2; v = 1; } if (j < 0) { j = 0; v = 0; } }
  const j1 = g.wrap ? (j + 1) % g.cols : j + 1, j0 = g.wrap ? ((j % g.cols) + g.cols) % g.cols : j;
  const D = g.data, a = D[i * g.cols + j0], b = D[i * g.cols + j1], cc = D[(i + 1) * g.cols + j0], d = D[(i + 1) * g.cols + j1];
  const w = [(1 - u) * (1 - v), (1 - u) * v, u * (1 - v), u * v], z = [a, b, cc, d];
  let s = 0, sw = 0;
  for (let k = 0; k < 4; k++) if (isFinite(z[k]) && w[k] > 1e-12) { s += w[k] * z[k]; sw += w[k]; }
  return sw > 1e-9 ? s / sw : NAN;
}
// cakupan & statistik ringkas (untuk daftar / pratinjau)
function info(g) {
  let mn = Infinity, mx = -Infinity, n = 0;
  for (const v of g.data) if (isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; n++; }
  return { name: g.name, format: g.format, south: g.lat0, north: g.lat0 + (g.rows - 1) * g.dlat, west: g.lon0, east: g.lon0 + (g.cols - 1) * g.dlon, dlat: g.dlat, dlon: g.dlon, rows: g.rows, cols: g.cols, min: n ? mn : NAN, max: n ? mx : NAN, valid: n, wrap: g.wrap };
}
function covers(g, lat, lon) { return isFinite(undulation(g, lat, lon)); }
// potong grid ke kotak (derajat) + tepi (jumlah sel) — untuk berkas kecil yang dibawa ke skrip koreksi
function crop(g, s, w, n, e, margin = 2) {
  const r0 = Math.max(0, Math.floor((s - g.lat0) / g.dlat) - margin), r1 = Math.min(g.rows - 1, Math.ceil((n - g.lat0) / g.dlat) + margin);
  let x0 = w - g.lon0, x1 = e - g.lon0;
  if (g.wrap) { x0 = ((x0 % 360) + 360) % 360; x1 = x0 + (e - w); }
  const c0 = Math.floor(x0 / g.dlon) - margin, c1 = Math.ceil(x1 / g.dlon) + margin;
  const cs = g.wrap ? c0 : Math.max(0, c0), ce = g.wrap ? c1 : Math.min(g.cols - 1, c1);
  const rows = r1 - r0 + 1, cols = ce - cs + 1;
  if (rows < 2 || cols < 2) throw new Error('Area di luar cakupan geoid');
  const data = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const cc = g.wrap ? (((cs + c) % g.cols) + g.cols) % g.cols : cs + c; data[r * cols + c] = g.data[(r0 + r) * g.cols + cc]; }
  let lon0 = g.lon0 + cs * g.dlon; lon0 = ((lon0 + 180) % 360 + 360) % 360 - 180;
  return mk({ name: g.name, format: g.format, lat0: g.lat0 + r0 * g.dlat, lon0, dlat: g.dlat, dlon: g.dlon, rows, cols, data, wrap: false });
}

// geoid bawaan (berkas di photogram/geoid/)
const BUILTIN = [
  { id: 'egm2008-id', file: 'egm2008-indonesia.mgeoid.gz', name: 'EGM2008 – Indonesia (2,5′)', note: 'Model global NGA, cakupan 15°LS–10°LU, 90°–145°BT. Ketelitian di Indonesia ±0,1–0,5 m; untuk pekerjaan teliti gunakan INAGEOID2020 dari BIG.' },
  { id: 'egm96', file: 'egm96-global.mgeoid.gz', name: 'EGM96 – global (15′)', note: 'Model geoid yang dipakai penerima GPS / drone untuk "tinggi di atas MSL". Dipakai untuk mengubah tinggi foto MSL menjadi tinggi ellipsoid.' }
];

module.exports = { readGrid, fromArray, readMgeoid, toMgeoid, toGtx, undulation, info, covers, crop, BUILTIN, deg, readGtx, readIsg, readXyz };
