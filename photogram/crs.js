'use strict';
// Sistem koordinat & sistem tinggi untuk pengolah foto udara (gaya "Reference Settings" Metashape) — modul murni,
// dipakai proses utama, jendela foto (esbuild) dan uji akurasi (sec 59).
//
// Konsep:
//  • ODM selalu mengolah dalam WGS84 UTM (zona dari GCP / foto) dan meneruskan nilai Z apa adanya (tidak ada
//    konversi tinggi). Jadi sistem tinggi hasil (DSM / DTM / awan titik) = sistem tinggi masukan.
//  • MineGeo menyamakan semua masukan sebelum ODM dijalankan: koordinat foto (EXIF / CSV) dan GCP dari CRS apa pun
//    diubah ke WGS84 UTM, tinggi diubah ke sistem tinggi keluaran: H (ortometrik) = h (ellipsoid) − N (geoid).
//  • Hasil dapat diproyeksikan ulang ke CRS keluaran (mis. DGN95 / TM-3) sesudah ODM selesai (skrip GDAL / PDAL ODM).
//  • SRGI2013 dan DGN95 memakai ellipsoid WGS84 dengan parameter transformasi nol (sama seperti EPSG / PROJ).

const proj4 = require('./vendor/proj4');
const G = require('./geoid');

const ELL0 = '+ellps=WGS84 +towgs84=0,0,0,0,0,0,0';
// ID74 → WGS84 (EPSG ID74 to WGS 84 (3), ±3 m; konvensi coordinate frame → rotasi dibalik untuk proj4 / position vector)
const ID74 = '+a=6378160 +rf=298.247 +towgs84=-1.977,-13.06,-9.993,0.364,0.254,0.689,-1.037';

const CATALOG = [];
const add = (code, name, group, def, geographic = false) => CATALOG.push({ code, name, group, def, geographic });
add('EPSG:4326', 'WGS 84 (lintang / bujur)', 'Geografis', '+proj=longlat +datum=WGS84 +no_defs', true);
add('EPSG:9470', 'SRGI2013 (lintang / bujur)', 'Geografis', `+proj=longlat ${ELL0} +no_defs`, true);
add('EPSG:4755', 'DGN95 (lintang / bujur)', 'Geografis', `+proj=longlat ${ELL0} +no_defs`, true);
for (let z = 46; z <= 54; z++) for (const s of [false, true]) {
  if (!s && z > 52) continue;
  add(`EPSG:${(s ? 32700 : 32600) + z}`, `WGS 84 / UTM zona ${z}${s ? 'S' : 'N'}`, 'WGS84 UTM', `+proj=utm +zone=${z}${s ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`);
}
for (let z = 46; z <= 54; z++) for (const s of [false, true]) {
  if ((!s && z > 52) || (s && z < 47)) continue;
  const srgi = s ? 9487 + z - 47 : 9476 + z - 46;
  add(`EPSG:${srgi}`, `SRGI2013 / UTM zona ${z}${s ? 'S' : 'N'}`, 'SRGI2013 UTM', `+proj=utm +zone=${z}${s ? ' +south' : ''} ${ELL0} +units=m +no_defs`);
}
for (let z = 46; z <= 54; z++) for (const s of [false, true]) {
  if ((!s && z > 52) || (s && z < 47)) continue;
  add(`EPSG:${s ? 23877 + z - 47 : 23866 + z - 46}`, `DGN95 / UTM zona ${z}${s ? 'S' : 'N'}`, 'DGN95 UTM', `+proj=utm +zone=${z}${s ? ' +south' : ''} ${ELL0} +units=m +no_defs`);
}
const TM3 = [];
for (let i = 0; i < 16; i++) {
  // EPSG:23830 = zona 46.2 (94,5°), 23831 = 47.1, 23832 = 47.2, … 23845 = 54.1 (139,5°)
  const lon0 = 94.5 + 3 * i, label = `${46 + ((i + 1) >> 1)}.${i % 2 ? 1 : 2}`;
  TM3.push({ code: `EPSG:${23830 + i}`, label, lon0 });
  add(`EPSG:${23830 + i}`, `DGN95 / TM-3 zona ${label}`, 'DGN95 TM-3', `+proj=tmerc +lat_0=0 +lon_0=${lon0} +k=0.9999 +x_0=200000 +y_0=1500000 ${ELL0} +units=m +no_defs`);
}
for (let z = 46; z <= 54; z++) for (const s of [false, true]) {
  if ((!s && z > 52) || (s && z < 47)) continue;
  add(`EPSG:${s ? 23887 + z - 47 : 23846 + z - 46}`, `ID74 / UTM zona ${z}${s ? 'S' : 'N'} (±3 m)`, 'ID74 UTM', `+proj=utm +zone=${z}${s ? ' +south' : ''} ${ID74} +units=m +no_defs`);
}
const BY_CODE = new Map(CATALOG.map(c => [c.code, c]));

const utmDef = (zone, south) => `+proj=utm +zone=${zone}${south ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
function utmZone(lat, lon) { return { zone: (Math.floor((lon + 180) / 6) % 60) + 1, south: lat < 0 }; }
function utmInfo(zone, south) {
  const code = `EPSG:${(south ? 32700 : 32600) + zone}`;
  return { zone, south, code, header: `WGS84 UTM ${zone}${south ? 'S' : 'N'}`, def: utmDef(zone, south), name: `WGS 84 / UTM zona ${zone}${south ? 'S' : 'N'}` };
}
function tm3Of(lon) { const i = Math.floor((lon - 93) / 3); return i >= 0 && i < 16 ? TM3[i] : null; }

// definisi → { code, name, def, geographic }. Menerima: EPSG:xxxx (katalog atau UTM WGS84 zona apa pun),
// "WGS84 UTM 50S", string proj4 "+proj=…", WKT (isi berkas .prj, WKT1 / WKT2).
const cache = new Map();
function resolve(input) {
  const s = String(input == null ? '' : input).replace(/^﻿/, '').trim();
  if (!s) throw new Error('Sistem koordinat belum diisi');
  if (cache.has(s)) return cache.get(s);
  let r = null, m;
  if ((m = /^EPSG\s*:\s*(\d+)$/i.exec(s))) {
    const code = 'EPSG:' + m[1], e = +m[1];
    if (BY_CODE.has(code)) r = { ...BY_CODE.get(code) };
    else if ((e > 32600 && e <= 32660) || (e > 32700 && e <= 32760)) r = { ...utmInfo(e % 100, e > 32700), geographic: false };
    else if (e === 4979) r = { ...BY_CODE.get('EPSG:4326'), code };
    else if (e === 9469) r = { ...BY_CODE.get('EPSG:9470'), code, name: 'SRGI2013 (3D)' };
    else if (e === 9529 || e === 20043) r = { ...BY_CODE.get('EPSG:9470'), code, name: e === 9529 ? 'SRGI2013 + INAGeoid2020 v1' : 'SRGI2013 + INAGeoid2020 v2' };
    else throw new Error(`EPSG:${e} belum ada di katalog MineGeo — tempel definisi proj4 atau WKT (isi berkas .prj) sistem koordinat itu`);
  } else if ((m = /^WGS\s*84\s+UTM\s+(\d{1,2})\s*([NS])$/i.exec(s))) {
    r = { ...utmInfo(+m[1], m[2].toUpperCase() === 'S'), geographic: false };
  } else if (/^\+proj=|^\+init=/.test(s) || /^proj=/.test(s)) {
    const def = s.startsWith('+') ? s : '+' + s.replace(/\s+(?=[a-z_]+=)/g, ' +');
    r = { code: def, name: 'proj4: ' + def.replace(/\s*\+no_defs.*/, ''), def, geographic: /\+proj=(longlat|latlong|lonlat|latlon)\b/.test(def), custom: true };
  } else if (/^(PROJCS|GEOGCS|PROJCRS|GEOGCRS|PROJECTEDCRS|GEODCRS|COMPOUNDCRS|COMPD_CS)\s*\[/i.test(s)) {
    const nm = (/^\w+\s*\[\s*"([^"]+)"/.exec(s) || [])[1] || 'WKT';
    r = { code: s, name: nm, def: s, geographic: /^(GEOGCS|GEOGCRS|GEODCRS)/i.test(s), custom: true };
  } else throw new Error('Sistem koordinat tidak dikenal: ' + s.slice(0, 60));
  try { r.proj = proj4(r.def); } catch (e) { throw new Error('Definisi sistem koordinat tidak dapat dibaca: ' + (e && e.message || e)); }
  if (r.custom && r.proj && r.proj.projName) r.geographic = /longlat|identity/i.test(r.proj.projName);
  cache.set(s, r);
  return r;
}
function isValid(s) { try { resolve(s); return true; } catch { return false; } }
const WGS = () => resolve('EPSG:4326');
// (x, y) dalam CRS → { lat, lon }. CRS geografis: x = bujur, y = lintang.
function toLatLon(crs, x, y) {
  const c = typeof crs === 'string' ? resolve(crs) : crs;
  const p = proj4(c.proj, WGS().proj, [+x, +y]);
  return { lat: p[1], lon: p[0] };
}
function fromLatLon(crs, lat, lon) {
  const c = typeof crs === 'string' ? resolve(crs) : crs;
  const p = proj4(WGS().proj, c.proj, [+lon, +lat]);
  return [p[0], p[1]];
}
function transform(from, to, x, y) { const ll = toLatLon(from, x, y); return fromLatLon(to, ll.lat, ll.lon); }
// CRS yang cocok untuk lokasi (urutan tampilan pada dialog)
function suggest(lat, lon) {
  const { zone, south } = utmZone(lat, lon), zs = `${zone}${south ? 'S' : 'N'}`;
  const out = [utmInfo(zone, south).code];
  for (const c of CATALOG) if (c.group !== 'WGS84 UTM' && c.group !== 'Geografis' && c.name.includes(`zona ${zs}`)) out.push(c.code);
  const t = tm3Of(lon); if (t) out.push(t.code);
  return out;
}
function nameOf(s) { try { return resolve(s).name; } catch { return String(s || ''); } }

// ---------- tinggi ----------
// jenis tinggi: 'ellipsoid' (h), 'msl' (EGM96 — "tinggi di atas permukaan laut" penerima GPS / drone),
// 'ortho' (H terhadap geoid proyek, mis. tinggi BM)
const HEIGHT_TYPES = ['ellipsoid', 'msl', 'ortho'];
const HEIGHT_LABEL = { ellipsoid: 'Ellipsoid (h)', msl: 'MSL / EGM96 (GPS drone)', ortho: 'Ortometrik (H, geoid proyek)' };

// koreksi geoid dari BM: tiap BM punya h (ellipsoid) dan H (ortometrik) → Nobs = h − H. Dengan grid geoid,
// yang dicocokkan adalah selisih Nobs − Ngrid (geoid "disesuaikan" ke datum tinggi lokal).
// mode: 'off' | 'const' (rata-rata) | 'plane' (bidang miring, ≥ 3 BM). Koordinat datar lokal (m) di sekitar titik berat.
const M_LAT = 110574, M_LON = 111320;
function fitBm(obs, mode = 'const', Ngrid = null) {
  const pts = (obs || []).filter(o => isFinite(o.lat) && isFinite(o.lon) && isFinite(o.N)).map(o => ({ ...o, r: o.N - (Ngrid ? Ngrid(o.lat, o.lon) : 0) })).filter(o => isFinite(o.r));
  if (mode === 'off' || !pts.length) return null;
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
  const k = Math.cos(lat0 * Math.PI / 180);
  const xy = (lat, lon) => [(lon - lon0) * M_LON * k, (lat - lat0) * M_LAT];
  let a = pts.reduce((s, p) => s + p.r, 0) / pts.length, b = 0, c = 0, used = 'const';
  if (mode === 'plane' && pts.length >= 3) {
    // kuadrat terkecil r = a + b·x + c·y
    let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (const p of pts) { const [x, y] = xy(p.lat, p.lon), q = [1, x, y]; for (let i = 0; i < 3; i++) { v[i] += q[i] * p.r; for (let j = 0; j < 3; j++) S[i][j] += q[i] * q[j]; } }
    const sol = solve3(S, v);
    if (sol) { [a, b, c] = sol; used = 'plane'; }
  }
  const f = (lat, lon) => { const [x, y] = xy(lat, lon); return a + b * x + c * y; };
  const resid = pts.map(p => ({ name: p.name, d: p.r - f(p.lat, p.lon) }));
  const rms = Math.sqrt(resid.reduce((s, r) => s + r.d * r.d, 0) / resid.length);
  // kemiringan bidang (mm / km)
  const tilt = Math.hypot(b, c) * 1e6;
  return { mode: used, a, b, c, lat0, lon0, n: pts.length, resid, rms, tilt, f };
}
function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    if (Math.abs(M[p][i]) < 1e-12) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < 3; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j < 4; j++) M[k][j] -= f * M[i][j]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}
// fungsi N(lat, lon) proyek: grid geoid (bila ada) + koreksi BM (bila ada). null = tidak ada geoid sama sekali.
// grid: objek grid (geoid.js) atau fungsi (lat, lon) → N
function makeN(grid, fit) {
  if (!grid && !fit) return null;
  const g = !grid ? null : typeof grid === 'function' ? grid : (lat, lon) => G.undulation(grid, lat, lon);
  return (lat, lon) => (g ? g(lat, lon) : 0) + (fit ? fit.f(lat, lon) : 0);
}

// ---------- pengaturan referensi proyek ----------
function defaultRef(o = {}) {
  return {
    on: false,                                                  // false = perilaku lama (EXIF apa adanya, GCP apa adanya)
    cam: { src: 'exif', crs: 'EPSG:4326', height: 'msl', hacc: null, vacc: null, forceGps: false, points: [] },
    gcp: { height: 'ortho', hacc: null, vacc: null },
    geoid: { id: o.geoid || 'egm2008-id', bm: 'off' },
    out: { crs: 'auto', height: 'ortho' },
    ...o.ref
  };
}
function normRef(r) {
  const d = defaultRef();
  r = r || {};
  const pick = (v, list, dv) => list.includes(v) ? v : dv;
  const num = (v) => v === '' || v == null || !isFinite(+v) || +v <= 0 ? null : +v;
  const cam = { ...d.cam, ...(r.cam || {}) }, gcp = { ...d.gcp, ...(r.gcp || {}) }, geoid = { ...d.geoid, ...(r.geoid || {}) }, out = { ...d.out, ...(r.out || {}) };
  cam.src = pick(cam.src, ['exif', 'csv'], 'exif'); cam.height = pick(cam.height, HEIGHT_TYPES, 'msl'); cam.hacc = num(cam.hacc); cam.vacc = num(cam.vacc); cam.forceGps = !!cam.forceGps;
  cam.points = Array.isArray(cam.points) ? cam.points.filter(p => p && p.name && [p.x, p.y].every(v => isFinite(+v))).map(p => ({ name: String(p.name), x: +p.x, y: +p.y, z: isFinite(+p.z) && p.z !== null && p.z !== '' ? +p.z : null })) : [];
  gcp.height = pick(gcp.height, ['ellipsoid', 'ortho'], 'ortho'); gcp.hacc = num(gcp.hacc); gcp.vacc = num(gcp.vacc);
  geoid.bm = pick(geoid.bm, ['off', 'const', 'plane'], 'off'); geoid.id = String(geoid.id || 'none');
  out.height = pick(out.height, ['ellipsoid', 'ortho'], 'ortho'); out.crs = String(out.crs || 'auto');
  return { on: !!r.on, cam, gcp, geoid, out };
}

const r4 = (v, d = 4) => (Math.round(v * 10 ** d) / 10 ** d).toString();
// Inti: menyamakan koordinat foto & GCP ke WGS84 UTM + sistem tinggi keluaran.
// o: { ref, photos: [{ name, lat, lon, alt, on, relAlt? }], gcp: { crs, points: [{ name, x, y, z, z2?, on }], marks },
//      Ngrid: (lat, lon) → N | null (geoid proyek, tanpa koreksi BM), N96: (lat, lon) → N EGM96 | null }
// Kembalian: { zone, header, photos, gcps, fit, N, geoTxt, gcpTxt, args, warn, outCrs }
function buildReference(o) {
  const ref = normRef(o.ref), warn = [];
  const Ngrid = o.Ngrid || null, N96 = o.N96 || null;
  const gcpIn = o.gcp || { crs: '', points: [], marks: {} };
  // 1) titik GCP → lintang / bujur
  let gcrs = null;
  const gp = (gcpIn.points || []).filter(p => p.on !== false && !(Array.isArray(p.est) && p.est.length));      // koordinat perkiraan tidak dipakai
  if (gp.length) { try { gcrs = resolve(gcpIn.crs); } catch (e) { warn.push('GCP: ' + e.message); } }
  const gcps = gp.map(p => {
    const q = { name: p.name, x: +p.x, y: +p.y, zin: +p.z, z2: p.z2 === '' || p.z2 == null || !isFinite(+p.z2) ? null : +p.z2 };
    if (gcrs) { const ll = toLatLon(gcrs, q.x, q.y); q.lat = ll.lat; q.lon = ll.lon; }
    return q;
  });
  // 2) koreksi BM: titik yang punya kedua tinggi (z = jenis GCP, z2 = jenis lainnya)
  const obs = gcps.filter(q => q.z2 != null && isFinite(q.lat)).map(q => {
    const h = ref.gcp.height === 'ellipsoid' ? q.zin : q.z2, H = ref.gcp.height === 'ellipsoid' ? q.z2 : q.zin;
    return { name: q.name, lat: q.lat, lon: q.lon, N: h - H };
  });
  const fit = ref.geoid.bm !== 'off' && obs.length ? fitBm(obs, ref.geoid.bm, Ngrid) : null;
  if (ref.geoid.bm !== 'off' && !obs.length) warn.push('Koreksi geoid dari BM dipilih, tetapi belum ada GCP / BM yang punya tinggi ellipsoid dan ortometrik sekaligus');
  if (fit && fit.mode === 'const' && ref.geoid.bm === 'plane') warn.push('Koreksi bidang butuh ≥ 3 BM dengan dua jenis tinggi — dipakai koreksi konstan');
  const N = makeN(Ngrid, fit);
  const needN = ref.out.height === 'ortho' || ref.gcp.height !== ref.out.height || ref.cam.height === 'ortho';
  if (!N && needN) warn.push('Tanpa model geoid: tinggi tidak dapat diubah antara ellipsoid dan ortometrik — tinggi dipakai apa adanya');
  // 3) foto: dari EXIF (WGS84) atau CSV (CRS bebas)
  let cams = (o.photos || []).filter(p => p.on !== false).map(p => ({ name: p.name, lat: +p.lat, lon: +p.lon, alt: +p.alt, relAlt: p.relAlt, hacc: p.hacc, vacc: p.vacc, src: 'exif' }));
  if (ref.cam.src === 'csv') {
    let ccrs = null; try { ccrs = resolve(ref.cam.crs); } catch (e) { warn.push('Koordinat foto: ' + e.message); }
    const byName = new Map(ref.cam.points.map(p => [p.name.toLowerCase(), p]));
    const byBase = new Map(ref.cam.points.map(p => [p.name.toLowerCase().replace(/\.[^.]+$/, ''), p]));
    let miss = 0;
    cams = cams.map(c => {
      const p = byName.get(c.name.toLowerCase()) || byBase.get(c.name.toLowerCase().replace(/\.[^.]+$/, ''));
      if (!p || !ccrs) { miss++; return c; }
      const ll = toLatLon(ccrs, p.x, p.y);
      return { ...c, lat: ll.lat, lon: ll.lon, alt: p.z != null ? p.z : c.alt, hacc: undefined, vacc: undefined, src: 'csv' };
    });
    if (miss) warn.push(`${miss} foto tidak ada di berkas koordinat foto — dipakai posisi EXIF`);
  }
  const ok = cams.filter(c => isFinite(c.lat) && isFinite(c.lon) && !(c.lat === 0 && c.lon === 0));
  // 4) zona UTM proses: titik berat GCP (seperti ODM: GCP menentukan zona) atau foto
  const base = gcps.filter(q => isFinite(q.lat)).length ? gcps.filter(q => isFinite(q.lat)) : ok;
  if (!base.length) { warn.push('Tidak ada foto / GCP berkoordinat'); return { zone: null, header: '', photos: [], gcps: [], fit, N, geoTxt: null, gcpTxt: null, args: [], warn, ref }; }
  const la = base.reduce((a, p) => a + p.lat, 0) / base.length, lo = base.reduce((a, p) => a + p.lon, 0) / base.length;
  const U = utmInfo(utmZone(la, lo).zone, la < 0);
  const UC = resolve(U.code);
  // 5) tinggi
  const outOrtho = ref.out.height === 'ortho';
  const photos = cams.map(c => {
    const r = { name: c.name, lat: c.lat, lon: c.lon, alt: c.alt, hacc: c.hacc, vacc: c.vacc, src: c.src, ok: isFinite(c.lat) && isFinite(c.lon) && !(c.lat === 0 && c.lon === 0) };
    if (!r.ok) return r;
    [r.E, r.Nn] = fromLatLon(UC, c.lat, c.lon);
    r.N = N ? N(c.lat, c.lon) : NaN;
    r.N96 = N96 ? N96(c.lat, c.lon) : NaN;
    if (!isFinite(c.alt)) { r.h = r.H = r.z = NaN; return r; }
    if (ref.cam.height === 'ellipsoid') r.h = c.alt;
    else if (ref.cam.height === 'msl') r.h = isFinite(r.N96) ? c.alt + r.N96 : NaN;
    else r.h = isFinite(r.N) ? c.alt + r.N : NaN;
    r.H = isFinite(r.h) && isFinite(r.N) ? r.h - r.N : (ref.cam.height === 'ortho' ? c.alt : NaN);
    // tinggi untuk ODM; bila konversi tidak mungkin, dipakai apa adanya
    r.z = outOrtho ? (isFinite(r.H) ? r.H : c.alt) : (isFinite(r.h) ? r.h : c.alt);
    r.asIs = outOrtho ? !isFinite(r.H) : !isFinite(r.h);
    return r;
  });
  const gout = gcps.map(q => {
    const r = { ...q };
    if (!isFinite(q.lat)) { r.z = q.zin; return r; }
    [r.E, r.Nn] = fromLatLon(UC, q.lat, q.lon);
    r.N = N ? N(q.lat, q.lon) : NaN;
    if (ref.gcp.height === 'ortho') { r.H = q.zin; r.h = isFinite(r.N) ? q.zin + r.N : NaN; }
    else { r.h = q.zin; r.H = isFinite(r.N) ? q.zin - r.N : NaN; }
    r.z = outOrtho ? (isFinite(r.H) ? r.H : q.zin) : (isFinite(r.h) ? r.h : q.zin);
    r.asIs = outOrtho ? !isFinite(r.H) : !isFinite(r.h);
    return r;
  });
  if (photos.some(p => p.ok && p.asIs && isFinite(p.alt))) warn.push('Sebagian tinggi foto tidak dapat dikonversi (di luar cakupan geoid) — dipakai apa adanya');
  if (gout.some(p => p.asIs)) warn.push('Sebagian tinggi GCP tidak dapat dikonversi (di luar cakupan geoid) — dipakai apa adanya');
  // 6) geo.txt (posisi foto untuk ODM) — header WGS84 UTM, Z = tinggi keluaran, ketelitian opsional (yaw/pitch/roll = nan).
  // Tanpa isian pengguna dipakai ketelitian RTK dari foto: geo.txt tanpa kolom ketelitian membuat ODM membuang ketelitian foto (→ 10 m).
  const acc = ref.cam.hacc || ref.cam.vacc;
  if (!acc && photos.some(p => p.ok && p.src === 'csv')) warn.push('Ketelitian koordinat foto dari berkas belum diisi — ODM menganggapnya 10 m. Isi ketelitiannya (mis. PPK / RTK 0.03 dan 0.05 m)');
  const gl = [U.header];
  for (const p of photos) {
    if (!p.ok || !isFinite(p.z)) continue;
    const row = [p.name, r4(p.E, 3), r4(p.Nn, 3), r4(p.z, 3)];
    if (acc) row.push('nan', 'nan', 'nan', r4(ref.cam.hacc || ref.cam.vacc, 3), r4(ref.cam.vacc || ref.cam.hacc, 3));
    else if (p.hacc > 0) row.push('nan', 'nan', 'nan', r4(p.hacc, 3), r4(p.vacc || p.hacc, 3));
    gl.push(row.join(' '));
  }
  const geoTxt = gl.length > 1 ? gl.join('\n') + '\n' : null;
  // 7) gcp_list.txt dalam WGS84 UTM zona proses, Z = tinggi keluaran
  const gl2 = [U.header];
  for (const q of gout) {
    if (!isFinite(q.E)) continue;
    const m = (gcpIn.marks || {})[q.name] || {};
    for (const [img, xy] of Object.entries(m)) if (xy) gl2.push([r4(q.E), r4(q.Nn), r4(q.z), r4(xy[0], 2), r4(xy[1], 2), img, String(q.name).replace(/\s+/g, '_')].join(' '));
  }
  const gcpTxt = gl2.length > 1 ? gl2.join('\n') + '\n' : '';
  if (gcps.length && gcpIn.crs && !gcrs) warn.push('gcp_list.txt tidak dapat dibuat: sistem koordinat GCP tidak valid');
  const args = [];
  if (!ref.cam.forceGps && gl2.length > 1 && photos.some(p => p.ok && p.hacc > 0 && p.hacc < 0.2)) warn.push('Foto mempunyai ketelitian RTK, tetapi posisinya tidak ikut perataan karena ada GCP — centang "Posisi foto ikut perataan walau ada GCP" agar hasil lebih teliti');
  if (ref.cam.forceGps) args.push('--force-gps');
  // CRS keluaran: 'auto' = WGS84 UTM zona proses (tanpa proyeksi ulang)
  let outCrs = null;
  if (ref.out.crs && ref.out.crs !== 'auto') { try { outCrs = resolve(ref.out.crs); } catch (e) { warn.push('CRS keluaran: ' + e.message); } }
  const reproject = !!(outCrs && !sameAsUtm(outCrs, U));
  return { zone: U, header: U.header, photos, gcps: gout, fit, N, geoTxt, gcpTxt, args, warn, outCrs, reproject, ref, outHeight: ref.out.height };
}
// CRS yang secara numerik identik dengan WGS84 UTM zona proses (SRGI2013 / DGN95 UTM zona sama) → cukup diberi label
function sameAsUtm(c, U) {
  if (!c || c.geographic) return false;
  const d = c.def || '';
  if (!/\+proj=utm\b/.test(d)) return false;
  const z = +((/\+zone=(\d+)/.exec(d) || [])[1]), s = /\+south\b/.test(d);
  return z === U.zone && s === U.south && (/\+datum=WGS84|\+towgs84=0,0,0(,0,0,0,0)?(\s|$)/.test(d)) && !/\+a=|\+ellps=(?!WGS84)/.test(d);
}

// petunjuk jenis tinggi foto (EXIF) dari tinggi lepas landas: DJI menyimpan RelativeAltitude (dari titik terbang).
// alt − relAlt = tinggi titik terbang dalam sistem tinggi EXIF; dibandingkan dengan tinggi tanah (GCP ortometrik).
function detectCamHeight({ photos, groundH, N }) {
  const d = [];
  for (const p of photos || []) if (isFinite(p.alt) && isFinite(p.relAlt)) d.push(p.alt - p.relAlt);
  if (d.length < 3 || !isFinite(groundH) || !isFinite(N) || Math.abs(N) < 3) return null;
  d.sort((a, b) => a - b);
  const take = d[d.length >> 1], diff = take - groundH;
  const eEll = Math.abs(diff - N), eOrt = Math.abs(diff);
  const guess = eEll < eOrt ? 'ellipsoid' : 'msl';
  const sure = Math.min(eEll, eOrt) < Math.abs(N) * 0.35;
  return { takeoff: take, groundH, diff, N, guess: sure ? guess : null };
}

// koordinat foto dari CSV / TXT (PPK, RTK): nama, X, Y, Z (urutan kolom dari judul bila ada). CRS geografis: X = bujur.
function parseCamCsv(text, o = {}) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  const points = [], errors = []; let head = null, iN = 0, iX = 1, iY = 2, iZ = 3;
  const isNum = (s) => s != null && s !== '' && isFinite(+String(s).replace(',', '.'));
  const geo = !!o.geographic;
  lines.forEach((raw, k) => {
    const l = raw.trim(); if (!l || l.startsWith('#')) return;
    const t = (/[;\t]/.test(l) ? l.split(/[;\t]/) : l.includes(',') ? l.split(',') : l.split(/\s+/)).map(x => x.trim());
    if (!points.length && !head && t.filter(isNum).length < 2) {
      head = t.map(x => x.toLowerCase());
      const f = (re) => head.findIndex(x => re.test(x));
      const a = f(/^(name|nama|file|foto|image|photo|label|#?id)/), lat = f(/^(lat|lintang|y$|northing|utara|n$)/), lon = f(/^(lon|long|bujur|x$|easting|timur|e$)/), z = f(/^(alt|z$|h$|height|tinggi|elev|ell)/);
      if (a >= 0) iN = a;
      if (lat >= 0 && lon >= 0) { iX = lon; iY = lat; }
      if (z >= 0) iZ = z;
      return;
    }
    const name = t[iN], x = t[iX], y = t[iY], z = t[iZ];
    if (!name || !isNum(x) || !isNum(y)) { errors.push(`baris ${k + 1}: perlu nama foto, X, Y (Z)`); return; }
    points.push({ name: name.replace(/^"|"$/g, ''), x: +String(x).replace(',', '.'), y: +String(y).replace(',', '.'), z: isNum(z) ? +String(z).replace(',', '.') : null });
  });
  // tanpa judul & CRS geografis: urutan umum "nama lintang bujur tinggi" → tukar bila kolom X tampak lintang
  if (!head && geo && points.length && points.every(p => Math.abs(p.x) <= 90) && points.some(p => Math.abs(p.y) > 90)) for (const p of points) [p.x, p.y] = [p.y, p.x];
  return { points, errors };
}

module.exports = {
  CATALOG, TM3, resolve, isValid, toLatLon, fromLatLon, transform, utmZone, utmInfo, tm3Of, suggest, nameOf,
  HEIGHT_TYPES, HEIGHT_LABEL, fitBm, makeN, defaultRef, normRef, buildReference, sameAsUtm, detectCamHeight, parseCamCsv
};
