// MineGeo — GEOREFERENSI CITRA (modul murni, tanpa DOM): satu tempat untuk membaca & menulis letak dan sistem koordinat citra,
// dipakai jendela utama, jendela foto udara dan uji (sec 95). Aturan baku yang diikuti:
//  • affine MineGeo [a, b, c, d, e, f]: x = a + b·kolom + c·baris, y = d + e·kolom + f·baris — acuan POJOK kiri-atas piksel (0, 0);
//  • GeoTIFF (OGC 19-008): RasterPixelIsArea = tiepoint di pojok piksel, RasterPixelIsPoint = di pusat piksel (geser ½ piksel);
//  • world file (.tfw / .jgw / .pgw): enam baris, baris 5–6 = PUSAT piksel kiri-atas;
//  • .prj = WKT1 ESRI (ArcGIS, Civil 3D, Global Mapper); <berkas>.aux.xml = WKT1 + kode EPSG (QGIS / GDAL / ArcGIS untuk JPG & PNG).
// Sistem koordinat citra disimpan sebagai teks: "EPSG:32751", WKT, atau "+proj=…" (dibaca photogram/crs.js).
import CR from '../../photogram/crs.js';

const DEG = 'UNIT["Degree",0.0174532925199433]', GREEN = 'PRIMEM["Greenwich",0.0]';
// datum katalog: nama ESRI, nama OGC, kode datum / spheroid / geografis EPSG
const DAT = {
  WGS84: { esri: ['GCS_WGS_1984', 'D_WGS_1984', 'WGS_1984'], ogc: ['WGS 84', 'WGS_1984', 'WGS 84'], code: 4326, dcode: 6326, ecode: 7030, a: 6378137, rf: 298.257223563, proj: 'WGS_1984' },
  SRGI: { esri: ['GCS_SRGI2013', 'Sistem_Referensi_Geospasial_Indonesia_2013', 'WGS_1984'], ogc: ['SRGI2013', 'Sistem_Referensi_Geospasial_Indonesia_2013', 'WGS 84'], code: 9470, dcode: 1293, ecode: 7030, a: 6378137, rf: 298.257223563, proj: 'SRGI2013' },
  DGN95: { esri: ['GCS_DGN_1995', 'D_Datum_Geodesi_Nasional_1995', 'WGS_1984'], ogc: ['DGN95', 'Datum_Geodesi_Nasional_1995', 'WGS 84'], code: 4755, dcode: 6755, ecode: 7030, a: 6378137, rf: 298.257223563, proj: 'DGN_1995' },
  ID74: { esri: ['GCS_Indonesian_1974', 'D_Indonesian_1974', 'Indonesian'], ogc: ['ID74', 'Indonesian_Datum_1974', 'Indonesian National Spheroid'], code: 4238, dcode: 6238, ecode: 7021, a: 6378160, rf: 298.247, proj: 'Indonesian_1974' }
};
const isWkt = (s) => /^\s*(PROJCS|GEOGCS|PROJCRS|GEOGCRS|PROJECTEDCRS|GEODCRS|COMPOUNDCRS|COMPD_CS)\s*\[/i.test(s);
// kode katalog → parameter proyeksi Transverse Mercator
function paramsOf(code, name) {
  const e = +String(code).replace(/^EPSG:/i, ''); let m;
  if ((e > 32600 && e <= 32660) || (e > 32700 && e <= 32760)) return { datum: 'WGS84', zone: e % 100, south: e > 32700 };
  if ((m = /^(SRGI2013|DGN95|ID74) \/ UTM zona (\d+)([NS])/.exec(name || ''))) return { datum: m[1] === 'SRGI2013' ? 'SRGI' : m[1], zone: +m[2], south: m[3] === 'S' };
  if ((m = /^DGN95 \/ TM-3 zona ([\d.]+)/.exec(name || ''))) return { datum: 'DGN95', tm3: m[1], lon0: 94.5 + 3 * (e - 23830) };
  if (e === 4326 || e === 4979) return { datum: 'WGS84', geo: true };
  if (e === 9470) return { datum: 'SRGI', geo: true };
  if (e === 4755) return { datum: 'DGN95', geo: true };
  return null;
}
// kode / WKT / proj4 / { zone, south } → { code, epsg, name, geographic, P (parameter TM katalog), def, wkt, unknown }; null bila kosong
export function crsInfo(x) {
  if (!x) return null;
  if (typeof x === 'object') return x.code && x.name ? x : x.zone ? crsInfo('EPSG:' + ((x.south ? 32700 : 32600) + (+x.zone | 0))) : null;
  const s = String(x).trim(); if (!s) return null;
  let m = /^EPSG:(\d+)$/i.exec(s);
  if (m) {
    const epsg = +m[1];
    try { const r = CR.resolve(s), P = paramsOf(s, r.name); return { code: 'EPSG:' + epsg, epsg, name: r.name, geographic: !!r.geographic, P, def: r.def }; }
    catch { return { code: 'EPSG:' + epsg, epsg, name: 'EPSG:' + epsg, geographic: epsg >= 4000 && epsg < 5000, P: null, unknown: true }; }
  }
  try { const r = CR.resolve(s); return { code: s, epsg: null, name: r.name, geographic: !!r.geographic, P: null, def: r.def, wkt: isWkt(s) ? s : null }; }
  catch { return { code: s, epsg: null, name: (/"([^"]+)"/.exec(s) || [])[1] || s.slice(0, 40), geographic: /^\s*GEOG/i.test(s), P: null, wkt: isWkt(s) ? s : null, unknown: true }; }
}
// daftar untuk pilihan: [{ code, name, group }] tanpa yang geografis
export const crsChoices = () => CR.CATALOG.filter(c => !c.geographic).map(c => ({ code: c.code, name: c.name, group: c.group }));
// dua sistem yang koordinatnya berimpit (WGS84 / SRGI2013 / DGN95 dianggap sama: parameter transformasinya nol)
export function sameGrid(a, b) {
  const A = crsInfo(a), B = crsInfo(b); if (!A || !B) return false; if (A.code === B.code) return true;
  const k = (q) => { const t = tmOf(q); return t && [t.lon0, t.lat0, t.k0, t.fe, t.fn, t.a, t.rf].map(v => +(+v).toFixed(6)).join(); }, ka = k(A);
  return !!ka && ka === k(B);
}
// parameter Transverse Mercator sebuah sistem (derajat, meter); null bila bukan TM
function tmOf(c) {
  const P = c && c.P;
  if (P && !P.geo) { const D = DAT[P.datum]; return P.tm3 ? { lat0: 0, lon0: P.lon0, k0: 0.9999, fe: 200000, fn: 1500000, a: D.a, rf: D.rf, datum: P.datum } : { lat0: 0, lon0: -183 + 6 * P.zone, k0: 0.9996, fe: 500000, fn: P.south ? 1e7 : 0, a: D.a, rf: D.rf, datum: P.datum }; }
  if (!c || c.unknown || c.geographic) return null;
  try {
    const q0 = CR.resolve(c.code).proj, q = q0.oProj || q0, d = 180 / Math.PI; if (!/^(utm|tmerc|transverse_mercator|transverse mercator|etmerc|extended_transverse_mercator|gauss|universal transverse mercator)/i.test(q.projName || '') || !(q.a > 0)) return null;
    if (q.to_meter && Math.abs(q.to_meter - 1) > 1e-9) return null;
    const utm = /^utm$/i.test(q.projName), rf = q.rf || 1 / (1 - q.b / q.a), fix = (v, n) => +(+v || 0).toFixed(n);
    const t = { lat0: fix((q.lat0 || 0) * d, 9), lon0: fix(utm && q.zone ? -183 + 6 * q.zone : q.long0 * d, 9), k0: utm ? 0.9996 : q.k0 || 1, fe: utm ? 500000 : +q.x0 || 0, fn: utm ? (q.utmSouth ? 1e7 : 0) : +q.y0 || 0, a: q.a, rf: +rf.toFixed(9) };
    return [t.lat0, t.lon0, t.k0, t.fe, t.fn, t.rf].every(isFinite) ? t : null;
  } catch { return null; }
}
const num = (v) => (Number.isInteger(+v) ? (+v).toFixed(1) : String(+v));

// ---------- WKT ----------
// WKT1 gaya ESRI untuk berkas .prj (sama dengan keluaran GDAL / ArcGIS). null bila tidak dapat dibuat.
export function esriWKT(x) {
  const c = crsInfo(x); if (!c) return null; if (c.wkt) return c.wkt;
  const P = c.P, t = tmOf(c), D = P && DAT[P.datum];
  const [g, d, e] = D ? D.esri : ['GCS_Unknown', 'D_Unknown', 'Unknown'];
  if (P && P.geo) return `GEOGCS["${g}",DATUM["${d}",SPHEROID["${e}",${num(D.a)},${D.rf}]],${GREEN},${DEG}]`;
  if (!t) return null;
  const wgs = !D && t.a === 6378137 && Math.abs(t.rf - 298.257223563) < 1e-6, G = wgs ? DAT.WGS84.esri : [g, d, e];
  const nm = P ? (P.tm3 ? `DGN_1995_Indonesia_TM-3_Zone_${P.tm3}` : `${D.proj}_UTM_${P.datum === 'SRGI' ? 'zone' : 'Zone'}_${P.zone}${P.south ? 'S' : 'N'}`) : 'Transverse_Mercator_MineGeo';
  return `PROJCS["${nm}",GEOGCS["${G[0]}",DATUM["${G[1]}",SPHEROID["${G[2]}",${num(t.a)},${t.rf}]],${GREEN},${DEG}],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",${num(t.fe)}],PARAMETER["False_Northing",${num(t.fn)}],PARAMETER["Central_Meridian",${num(t.lon0)}],PARAMETER["Scale_Factor",${num(t.k0)}],PARAMETER["Latitude_Of_Origin",${num(t.lat0)}],UNIT["Meter",1.0]]`;
}
// WKT1 OGC dengan kode EPSG (untuk .aux.xml → QGIS / GDAL langsung mengenali kodenya)
export function ogcWKT(x) {
  const c = crsInfo(x); if (!c) return null; if (c.wkt) return c.wkt;
  const P = c.P; if (!P) return esriWKT(c);
  const D = DAT[P.datum], A = (v) => `AUTHORITY["EPSG","${v}"]`;
  const geo = (v) => `GEOGCS["${D.ogc[0]}",DATUM["${D.ogc[1]}",SPHEROID["${D.ogc[2]}",${D.a},${D.rf},${A(D.ecode)}],${A(D.dcode)}],PRIMEM["Greenwich",0,${A(8901)}],UNIT["degree",0.0174532925199433,${A(9122)}],${A(v)}]`;
  if (P.geo) return geo(D.code);
  const t = tmOf(c), nm = P.tm3 ? `DGN95 / Indonesia TM-3 zone ${P.tm3}` : `${D.ogc[0]} / UTM zone ${P.zone}${P.south ? 'S' : 'N'}`;
  return `PROJCS["${nm}",${geo(D.code)},PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",${t.lon0}],PARAMETER["scale_factor",${t.k0}],PARAMETER["false_easting",${t.fe}],PARAMETER["false_northing",${t.fn}],UNIT["metre",1,${A(9001)}],AXIS["Easting",EAST],AXIS["Northing",NORTH],${A(c.epsg)}]`;
}
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// isi <berkas>.aux.xml (GDAL PAM): hanya sistem koordinat — letak tetap dari world file
export function auxXML(x) { const w = ogcWKT(x); return w ? `<PAMDataset>\n  <SRS dataAxisToSRSAxisMapping="${crsInfo(x).geographic ? '2,1' : '1,2'}">${xml(w)}</SRS>\n</PAMDataset>\n` : null; }
// WKT → "EPSG:…" bila dikenali (kode otoritas, atau parameter + datum sama dengan katalog); bila tidak, WKT-nya sendiri
export function crsFromWkt(text) {
  const s = String(text || '').replace(/^﻿/, '').trim(); if (!isWkt(s)) return null;
  let m = /(?:AUTHORITY|ID)\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]\s*\]\s*$/i.exec(s);
  if (m && !/^\s*COMP/i.test(s)) return 'EPSG:' + m[1];
  const dn = (/(?:DATUM|ENSEMBLE)\s*\[\s*"([^"]+)"/i.exec(s) || [])[1] || '';
  const dat = /SRGI|Sistem.Referensi.Geo/i.test(dn) ? 'SRGI' : /DGN|Geodesi.Nasional/i.test(dn) ? 'DGN95' : /Indonesian.(Datum.)?1974|ID74/i.test(dn) ? 'ID74' : /^(D_)?(WGS.?(19)?84|World Geodetic System 1984)/i.test(dn) ? 'WGS84' : null;
  const c = crsInfo(s); if (!dat || !c || c.unknown) return s;
  if (c.geographic) return { WGS84: 'EPSG:4326', SRGI: 'EPSG:9470', DGN95: 'EPSG:4755' }[dat] || s;
  const t = tmOf(c); return (t && findTM(t, dat)) || s;
}
// parameter TM + datum → kode EPSG katalog / UTM WGS84 zona mana pun
function findTM(t, dat) {
  const near = (a, b, e) => Math.abs(a - b) < e; if (!near(t.lat0, 0, 1e-8)) return null;
  if (near(t.k0, 0.9996, 1e-9) && near(t.fe, 500000, 1e-4) && (near(t.fn, 0, 1e-4) || near(t.fn, 1e7, 1e-4))) {
    const z = (t.lon0 + 183) / 6, south = t.fn > 1, zi = Math.round(z); if (!near(z, zi, 1e-7) || zi < 1 || zi > 60) return null;
    if (dat === 'WGS84') return 'EPSG:' + ((south ? 32700 : 32600) + zi);
    const pre = { SRGI: 'SRGI2013', DGN95: 'DGN95', ID74: 'ID74' }[dat], q = CR.CATALOG.find(c => c.name.startsWith(`${pre} / UTM zona ${zi}${south ? 'S' : 'N'}`)); return q ? q.code : null;
  }
  if (dat === 'DGN95' && near(t.k0, 0.9999, 1e-9) && near(t.fe, 200000, 1e-4) && near(t.fn, 1500000, 1e-4)) { const i = (t.lon0 - 94.5) / 3, n = Math.round(i); return near(i, n, 1e-7) && n >= 0 && n < 16 ? 'EPSG:' + (23830 + n) : null; }
  return null;
}
// <berkas>.aux.xml → { crs, affine } (yang tidak ada = null)
export function parseAux(text) {
  const t = String(text || ''), un = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const s = /<SRS[^>]*>([\s\S]*?)<\/SRS>/i.exec(t), g = /<GeoTransform>([\s\S]*?)<\/GeoTransform>/i.exec(t), v = g ? g[1].split(',').map(Number) : [];
  return { crs: s ? crsFromWkt(un(s[1])) : null, affine: v.length === 6 && v.every(isFinite) ? v : null };
}

// ---------- GeoTIFF: baca ----------
const val = (im, k) => { try { const d = im.fileDirectory, v = d.getValue ? d.getValue(k) : d[k]; return v == null ? null : v; } catch { return null; } };
// letak: ModelPixelScale + ModelTiepoint (tiepoint boleh bukan di piksel 0,0), ModelTransformation (citra terputar), ≥ 3 tiepoint
// (kuadrat terkecil), PixelIsPoint digeser ½ piksel ke pojok. null = tanpa georeferensi di dalam berkas.
export function tiffAffine(im) {
  const sc = val(im, 'ModelPixelScale'), tp = val(im, 'ModelTiepoint'), mt = val(im, 'ModelTransformation'); let A = null;
  if (sc && sc.length >= 2 && sc[0] && sc[1] && tp && tp.length >= 6) { const sx = +sc[0], sy = Math.abs(+sc[1]); A = [tp[3] - tp[0] * sx, sx, 0, tp[4] + tp[1] * sy, 0, -sy]; }
  else if (mt && mt.length >= 8) A = [mt[3], mt[0], mt[1], mt[7], mt[4], mt[5]];
  else if (tp && tp.length >= 18) { const n = Math.floor(tp.length / 6), pix = [], w = []; for (let i = 0; i < n; i++) { pix.push([tp[6 * i], tp[6 * i + 1]]); w.push([tp[6 * i + 3], tp[6 * i + 4]]); } A = lsqAffine(pix, w); }
  if (!A || !A.every(isFinite) || Math.abs(A[1] * A[5] - A[2] * A[4]) < 1e-30) return null;
  const gk = geoKeyMap(im); if (gk && gk.get(1025) === 2) { A[0] -= 0.5 * (A[1] + A[2]); A[3] -= 0.5 * (A[4] + A[5]); }
  return A.map(Number);
}
function lsqAffine(pix, w) {
  const n = pix.length, c = [0, 0], g = [0, 0]; for (let i = 0; i < n; i++) for (const k of [0, 1]) { c[k] += pix[i][k] / n; g[k] += w[i][k] / n; }
  let uu = 0, uv = 0, vv = 0; const b = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { const u = pix[i][0] - c[0], v = pix[i][1] - c[1]; uu += u * u; uv += u * v; vv += v * v; for (const k of [0, 1]) { const d = w[i][k] - g[k]; b[2 * k] += u * d; b[2 * k + 1] += v * d; } }
  const det = uu * vv - uv * uv; if (Math.abs(det) < 1e-9) return null;
  const L = [0, 1].map(k => { const p = (b[2 * k] * vv - b[2 * k + 1] * uv) / det, q = (b[2 * k + 1] * uu - b[2 * k] * uv) / det; return [g[k] - p * c[0] - q * c[1], p, q]; }); return [...L[0], ...L[1]];
}
function geoKeyMap(im) {
  const d = val(im, 'GeoKeyDirectory'); if (!d || d.length < 4) return null; const db = val(im, 'GeoDoubleParams') || [], as = val(im, 'GeoAsciiParams') || '', M = new Map();
  for (let i = 0; i < d[3]; i++) { const [k, loc, n, v] = [d[4 + 4 * i], d[5 + 4 * i], d[6 + 4 * i], d[7 + 4 * i]]; if (k == null) break; M.set(k, loc === 34736 ? (n > 1 ? Array.from(db).slice(v, v + n) : +db[v]) : loc === 34737 ? String(as).slice(v, v + n).replace(/\|?\0*$/, '') : v); }
  return M;
}
// sistem koordinat dari GeoKeys → { crs (kode / proj4) | null, keys (salinan mentah bila tidak dapat dikenali) }
export function tiffCrs(im) {
  const M = geoKeyMap(im); if (!M) return { crs: null, keys: null };
  const u = (k) => { const v = M.get(k); return v && v !== 32767 ? v : 0; }, model = M.get(1024), raw = () => ({ dir: Array.from(val(im, 'GeoKeyDirectory')), dbl: Array.from(val(im, 'GeoDoubleParams') || []), asc: String(val(im, 'GeoAsciiParams') || '').replace(/\0+$/, '') });
  if (u(3072)) return { crs: 'EPSG:' + u(3072), keys: crsInfo('EPSG:' + u(3072)).unknown ? raw() : null };
  if (model === 2) return u(2048) ? { crs: 'EPSG:' + u(2048), keys: crsInfo('EPSG:' + u(2048)).unknown ? raw() : null } : { crs: null, keys: M.size > 2 ? raw() : null };
  const metre = !u(3076) || u(3076) === 9001, g = u(2048), pr = u(3074), cit = String(M.get(2049) || ''), tw = [].concat(M.get(2062) || 0).some(v => +v);
  const e84 = !g && !tw && (u(2056) === 7030 || (M.get(2057) === 6378137 && Math.abs(M.get(2059) - 298.257223563) < 1e-6));   // datum "unknown" ODM: ellipsoid WGS84, geseran nol
  const dat = g === 4326 ? 'WGS84' : g === 9470 ? 'SRGI' : g === 4755 ? 'DGN95' : g === 4238 ? 'ID74' : !e84 ? null : /SRGI/i.test(cit) ? 'SRGI' : /DGN|Geodesi/i.test(cit) ? 'DGN95' : 'WGS84';
  if (metre && dat === 'WGS84' && ((pr > 16000 && pr <= 16060) || (pr > 16100 && pr <= 16160))) return { crs: 'EPSG:' + ((pr > 16100 ? 32700 : 32600) + pr % 100), keys: null };
  if (metre && M.get(3075) === 1) {
    const f = (...k) => { for (const q of k) if (M.has(q)) return +M.get(q); return 0; }, t = { lon0: f(3080, 3088, 3084), lat0: f(3081, 3089, 3085), fe: f(3082, 3090, 3086), fn: f(3083, 3091, 3087), k0: f(3092, 3093) || 1 };
    const e = dat && findTM(t, dat); if (e) return { crs: e, keys: null };
    const D = dat && DAT[dat], a = D ? D.a : f(2057), rf = D ? D.rf : f(2059) || (f(2058) && f(2057) ? 1 / (1 - f(2058) / f(2057)) : 0);
    if (dat !== 'ID74' && a > 6e6 && rf > 200) return { crs: `+proj=tmerc +lat_0=${t.lat0} +lon_0=${t.lon0} +k=${t.k0} +x_0=${t.fe} +y_0=${t.fn} +a=${a} +rf=${rf} +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`, keys: raw() };
  }
  return { crs: null, keys: M.size > 2 ? raw() : null };
}

// ---------- GeoTIFF: tulis ----------
// isi tag 34735 / 34736 / 34737 → { dir, dbl, asc }; null = tanpa sistem koordinat. keys = salinan GeoKeys asal untuk sistem yang tidak
// ada di katalog (ditulis utuh supaya tidak ada yang hilang).
export function geoKeys(x, keys = null) {
  const c = crsInfo(x);
  if (keys && keys.dir && (!c || c.unknown || !c.epsg)) { const dir = keys.dir.slice(); let has = false; for (let i = 4; i < dir.length; i += 4) if (dir[i] === 1025) { dir[i + 3] = 1; has = true; } return has ? { dir, dbl: keys.dbl || [], asc: keys.asc || '' } : withArea(dir, keys); }
  if (!c) return null;
  const K = [], dbl = []; let asc = '';
  const S = (k, v) => K.push([k, 0, 1, v]), T = (k, s) => { K.push([k, 34737, s.length + 1, asc.length]); asc += s + '|'; }, N = (k, v) => { K.push([k, 34736, 1, dbl.length]); dbl.push(+v); };
  const en = (s) => s.replace('/ UTM zona', '/ UTM zone').replace('/ TM-3 zona', '/ Indonesia TM-3 zone').replace(' (±3 m)', '').replace(/[^\x20-\x7e]/g, ''), D = c.P && DAT[c.P.datum];
  if (c.geographic) { if (!c.epsg) return null; S(1024, 2); S(1025, 1); S(2048, c.epsg); if (D) T(2049, D.ogc[0]); S(2054, 9102); }
  else if (c.epsg) { S(1024, 1); S(1025, 1); T(1026, en(c.name)); if (D) T(2049, D.ogc[0]); S(2054, 9102); S(3072, c.epsg); S(3076, 9001); }
  else {
    const t = tmOf(c); if (!t) return null; const wgs = t.a === 6378137 && Math.abs(t.rf - 298.257223563) < 1e-6;
    S(1024, 1); S(1025, 1); T(1026, en(c.name) || 'Transverse Mercator'); S(2048, wgs ? 4326 : 32767); if (!wgs) { T(2049, 'unknown'); S(2050, 32767); } S(2054, 9102); if (!wgs) { S(2056, 32767); N(2057, t.a); N(2059, t.rf); }
    S(3072, 32767); S(3074, 32767); S(3075, 1); S(3076, 9001); N(3080, t.lon0); N(3081, t.lat0); N(3082, t.fe); N(3083, t.fn); N(3092, t.k0);
  }
  K.sort((a, b) => a[0] - b[0]); return { dir: [1, 1, 0, K.length, ...K.flat()], dbl, asc };
}
function withArea(dir, keys) { const K = []; for (let i = 4; i + 3 < dir.length; i += 4) K.push(dir.slice(i, i + 4)); K.push([1025, 0, 1, 1]); K.sort((a, b) => a[0] - b[0]); return { dir: [1, 1, 0, K.length, ...K.flat()], dbl: keys.dbl || [], asc: keys.asc || '' }; }

// ---------- world file ----------
export function worldFileText(A) {
  const [a, b, c, d, e, f] = A, f12 = (v) => { const s = (+v).toFixed(12); return +s === 0 ? '0.000000000000' : s; };
  return [b, e, c, f, a + 0.5 * b + 0.5 * c, d + 0.5 * e + 0.5 * f].map(f12).join('\r\n') + '\r\n';
}
// berkas pendamping citra yang disimpan. kind: tif | png | jpg → [{ ext, text, full }] (full = ditambahkan di belakang nama lengkap,
// mis. peta.jpg.aux.xml). text null = berkas lama dengan nama itu harus dihapus (georeferensi citra yang ditimpa, bukan yang baru).
export function sidecars(kind, A, x, { prj = true } = {}) {
  const w = prj && x ? esriWKT(x) : null, aux = kind !== 'tif' && x ? auxXML(x) : null;
  return [{ ext: { tif: '.tfw', png: '.pgw', jpg: '.jgw' }[kind], text: worldFileText(A) }, { ext: '.prj', text: w, prj: true }, { ext: '.aux.xml', full: true, text: aux }, { ext: '.ovr', full: true, text: null }];
}
// titik tengah citra dalam lintang / bujur (untuk diperiksa pengguna); null bila sistemnya tidak dapat dihitung
export function latLonOf(x, X, Y) {
  const c = crsInfo(x); if (!c || c.unknown) return null;
  try { const q = CR.toLatLon(c.code, X, Y); return isFinite(q.lat) && isFinite(q.lon) && Math.abs(q.lat) <= 90 ? q : null; } catch { return null; }
}
// koordinat wajar untuk sistem itu? (mis. Northing 9 juta pada zona utara, atau koordinat lokal berlabel UTM)
export function plausible(x, X, Y) {
  const c = crsInfo(x), t = c && tmOf(c); if (!c) return true; if (c.geographic) return Math.abs(X) <= 180 && Math.abs(Y) <= 90; if (!t) return true;
  const q = latLonOf(c, X, Y); return !!q && Math.abs(X - t.fe) < 700000 && Math.abs(q.lat) < 84 && !(c.P && c.P.zone && !c.P.south && q.lat > 20 && c.P.zone >= 46 && c.P.zone <= 54) && !(c.P && c.P.south && q.lat > 12);
}
