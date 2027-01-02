// Georeferensi citra (src/js/georef.js): sistem koordinat, GeoKey, WKT, world file, .aux.xml, dan pembacaan letak GeoTIFF.
import { fromArrayBuffer } from 'geotiff';
import { createRequire } from 'module';
import * as GR from '../src/js/georef.js'; import * as RX from '../src/js/rasteredit.js';
const require = createRequire(import.meta.url), CR = require('../photogram/crs.js'), C = require('../photogram/odmcore.js');
const baca = async (u8) => (await fromArrayBuffer(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length))).getImage();
const px = (w = 4, h = 3) => ({ w, h, data: new Uint8ClampedArray(w * h * 4).fill(200) }), dekat = (a, b, t = 1e-9) => a && b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= t);
// tiruan citra geotiff.js: hanya tag yang dibaca georef.js
const im = (tags, raster = 1) => { const t = { ...tags, GeoKeyDirectory: [1, 1, 0, 1, 1025, 0, 1, raster] }; return { fileDirectory: { getValue: (k) => t[k] }, getGeoKeys: () => ({ GTRasterTypeGeoKey: raster }), getWidth: () => 300, getHeight: () => 200 }; };

export default async function ({ sec, check, checkTrue }) {
  sec('95. Georeferensi citra yang disimpan');
  const A = [512340.25, 0.05, 0, 9871234.75, 0, -0.05], all = CR.CATALOG.map(c => c.code);
  checkTrue('WKT (ESRI dan OGC) semua sistem koordinat MineGeo terbaca kembali ke kode yang sama', all.every(c => [GR.esriWKT(c), GR.ogcWKT(c)].every(w => GR.crsInfo(GR.crsFromWkt(w))?.code === c)));
  { const w = GR.esriWKT('EPSG:32751'); checkTrue('.prj UTM 51S = gaya ESRI baku (dikenali ArcGIS, Civil 3D, Global Mapper)', /^PROJCS\["WGS_1984_UTM_Zone_51S",GEOGCS\["GCS_WGS_1984",DATUM\["D_WGS_1984",SPHEROID\["WGS_1984",6378137(\.0)?,298\.257223563\]\]/.test(w) && /"Central_Meridian",123(\.0)?\]/.test(w) && /"False_Northing",10000000(\.0)?\]/.test(w) && /UNIT\["Meter",1(\.0)?\]\]$/.test(w)); }
  // GeoTIFF → tulis → baca untuk semua sistem terproyeksi
  { let salah = []; for (const c of GR.crsChoices()) { const i = await baca(await RX.writeGeoTIFF(px(), A, { crs: c.code })), r = GR.tiffCrs(i); if (GR.crsInfo(r && r.crs)?.code !== c.code || i.getGeoKeys().ProjectedCSTypeGeoKey !== +c.code.slice(5) || !dekat(GR.tiffAffine(i), A)) salah.push(c.code); } checkTrue('Kode EPSG dan letak tersimpan di dalam GeoTIFF untuk semua sistem terproyeksi', !salah.length); }
  { const d = '+proj=tmerc +lat_0=0 +lon_0=122.75 +k=1 +x_0=50000 +y_0=0 +ellps=WGS84 +units=m +no_defs', i = await baca(await RX.writeGeoTIFF(px(), A, { crs: d })), k = i.getGeoKeys(), r = GR.tiffCrs(i), q = GR.crsInfo(r.crs); checkTrue('TM lokal tambang (tanpa EPSG) ditulis lengkap parameternya', k.ProjectedCSTypeGeoKey === 32767 && !q.epsg && /\+lon_0=122\.75 .*\+k=1 .*\+x_0=50000 /.test(q.def || r.crs)); }
  { const i = await baca(await RX.writeGeoTIFF(px(), A, {})); checkTrue('Tanpa sistem koordinat: letak tetap tersimpan, tidak ada kode EPSG palsu', dekat(GR.tiffAffine(i), A) && !GR.tiffCrs(i)?.crs); }
  // membaca letak
  const S = { ModelPixelScale: [0.05, 0.05, 0], ModelTiepoint: [0, 0, 0, A[0], A[3], 0] };
  checkTrue('PixelIsArea: pojok piksel', dekat(GR.tiffAffine(im(S)), A));
  checkTrue('PixelIsPoint: pusat piksel → digeser setengah piksel', dekat(GR.tiffAffine(im(S, 2)), [A[0] - 0.025, 0.05, 0, A[3] + 0.025, 0, -0.05], 1e-7));
  checkTrue('Titik ikat di tengah citra dihitung mundur ke pojok', dekat(GR.tiffAffine(im({ ...S, ModelTiepoint: [100, 50, 0, A[0] + 5, A[3] - 2.5, 0] })), A, 1e-7));
  { const c = Math.cos(0.5) * 0.05, s = Math.sin(0.5) * 0.05; checkTrue('Citra terputar (ModelTransformation) terbaca', dekat(GR.tiffAffine(im({ ModelTransformation: [c, s, 0, A[0], s, -c, 0, A[3], 0, 0, 0, 0, 0, 0, 0, 1] })), [A[0], c, s, A[3], s, -c])); }
  // berkas pendamping
  { const v = GR.worldFileText(A).trim().split(/\s+/).map(Number); checkTrue('World file memakai pusat piksel kiri-atas', dekat(v, [0.05, 0, 0, -0.05, A[0] + 0.025, A[3] - 0.025], 1e-9)); }
  { const q = (k, o) => GR.sidecars(k, A, 'EPSG:32751', o).filter(f => f.text !== null).map(f => f.ext).sort().join(); checkTrue('PNG / JPG: world file + .prj + .aux.xml; GeoTIFF: .tfw + .prj tanpa .aux.xml', q('png') === '.aux.xml,.pgw,.prj' && q('jpg') === '.aux.xml,.jgw,.prj' && q('tif') === '.prj,.tfw'); checkTrue('GeoTIFF: .aux.xml dan .ovr basi ditandai untuk dihapus', ['.aux.xml', '.ovr'].every(e => GR.sidecars('tif', A, 'EPSG:32751').some(f => f.ext === e && f.text === null && f.full))); }
  { const r = GR.parseAux(GR.auxXML('EPSG:23840')); checkTrue('.aux.xml terbaca kembali', GR.crsInfo(r && (r.crs || r))?.code === 'EPSG:23840'); }
  { const q = GR.latLonOf('EPSG:32751', 500000, 10000000); check('Titik tengah citra di meridian tengah zona 51', 123, q.lon, 1e-9, '°'); check('… tepat di khatulistiwa', 0, q.lat, 1e-9, '°'); }
  checkTrue('Zona / belahan bumi yang salah dikenali', GR.plausible('EPSG:32751', 512340, 9871234) && !GR.plausible('EPSG:32651', 512340, 9871234));
  checkTrue('Label berbeda, grid sama / berbeda', GR.sameGrid('EPSG:32751', { zone: 51, south: true }) && !GR.sameGrid('EPSG:32751', 'EPSG:32750') && !GR.sameGrid('EPSG:32751', 'EPSG:23840'));
  // DTM hasil ODM: titik dibaca di pusat piksel yang dipakai
  { const xs = [0.55, 1.35, 2.15], ys = [-0.35, -1.15, -1.95], data = new Float32Array(9); ys.forEach((y, r) => xs.forEach((x, c) => { data[r * 3 + c] = 10 + 2 * x + 3 * y; })); const t = C.demToTin({ w: 3, h: 3, data, affine: [0, 0.8, 0, 0, 0, -0.8], xs, ys }), P = t.pts; checkTrue('DTM dari raster: X Y tiap titik = pusat piksel yang dibaca', P.length === 9 && P.every(p => Math.abs(p[2] - (10 + 2 * p[0] + 3 * p[1])) < 1e-5)); }
}
