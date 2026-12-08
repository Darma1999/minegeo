// MineGeo - konversi antar format file (fungsi murni, tanpa DOM, bisa diuji di tests/accuracy.mjs)
//
// Format tambahan di luar io.js:
//   KML (Google Earth, WGS84)  : tulis & baca — garis, polygon, titik, warna per string
//   GPX (GPS, WGS84)           : tulis — titik → waypoint, garis → track (baca ada di io.js)
//   GeoJSON                    : baca (tulis ada di io.js)
//   LandXML 1.2 (TIN surface)  : tulis & baca — dipakai Civil 3D, Global Mapper, Trimble, Leica, Carlson
//   XYZ                        : tulis titik DTM (X,Y,Z)
//   CSV MineGeo                : baca kembali hasil ekspor CSV MineGeo (layer, string, tipe dipertahankan)
//
// buildExport(fmt, data, opts) menyatukan semua penulis: hasilnya
//   { kind:'text', text }                       → satu file teks
//   { kind:'siblings', files:[{ext,text|base64}] } → beberapa file bersaudara (Shapefile, Surpac DTM)
//   { kind:'dwg', dxf }                         → DXF yang masih harus diubah ke DWG (ODA File Converter)
import * as IO from './io.js';

const xmlEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmlUnesc = (s) => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const f3 = (v) => (+v || 0).toFixed(3);

// ---------- daftar format ----------
export const LAYER_FORMATS = {
  str: { label: 'String Surpac (.str)', ext: 'str' },
  dxf: { label: 'AutoCAD DXF (.dxf)', ext: 'dxf' },
  dwg: { label: 'AutoCAD DWG (.dwg) — lewat ODA File Converter', ext: 'dwg' },
  shp: { label: 'ESRI Shapefile 3D (.shp + .shx + .dbf + .prj)', ext: 'shp' },
  csv: { label: 'CSV titik (.csv)', ext: 'csv' },
  geojson: { label: 'GeoJSON (.geojson)', ext: 'geojson' },
  kml: { label: 'Google Earth KML (.kml, WGS84)', ext: 'kml' },
  gpx: { label: 'GPS GPX (.gpx, WGS84)', ext: 'gpx' }
};
export const DTM_FORMATS = {
  surpac: { label: 'Surpac DTM (.dtm + .str) — bisa dibuka di Surpac', ext: 'dtm' },
  dxf: { label: 'AutoCAD DXF (3DFACE)', ext: 'dxf' },
  dwg: { label: 'AutoCAD DWG (3DFACE) — lewat ODA File Converter', ext: 'dwg' },
  landxml: { label: 'LandXML 1.2 TIN (.xml) — Civil 3D, Global Mapper, Trimble, Leica', ext: 'xml' },
  xyz: { label: 'Titik XYZ (.xyz) — X,Y,Z', ext: 'xyz' },
  shp: { label: 'Shapefile segitiga PolygonZ (.shp)', ext: 'shp' },
  kml: { label: 'Google Earth KML segitiga (.kml, WGS84)', ext: 'kml' }
};
export const NEEDS_CRS = new Set(['kml', 'gpx']);

// ---------- warna ----------
const ACI = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 255, 255, 255], [8, 128, 128, 128], [9, 192, 192, 192],
  [10, 255, 0, 0], [20, 255, 63, 0], [30, 255, 127, 0], [40, 255, 191, 0], [50, 255, 255, 0], [60, 191, 255, 0], [70, 127, 255, 0], [80, 63, 255, 0], [90, 0, 255, 0], [110, 0, 255, 127], [130, 0, 255, 255],
  [140, 0, 191, 255], [150, 0, 127, 255], [160, 0, 63, 255], [170, 0, 0, 255], [180, 63, 0, 255], [190, 127, 0, 255], [200, 191, 0, 255], [210, 255, 0, 255], [220, 255, 0, 191], [230, 255, 0, 127], [240, 255, 0, 63],
  [11, 255, 127, 127], [31, 255, 191, 127], [51, 255, 255, 127], [71, 191, 255, 127], [91, 127, 255, 127], [131, 127, 255, 255], [151, 127, 191, 255], [171, 127, 127, 255], [191, 191, 127, 255], [211, 255, 127, 255], [231, 255, 127, 191],
  [14, 127, 0, 0], [34, 127, 63, 0], [54, 127, 127, 0], [94, 0, 127, 0], [134, 0, 127, 127], [174, 0, 0, 127], [214, 127, 0, 127], [250, 51, 51, 51], [251, 91, 91, 91], [252, 132, 132, 132], [253, 173, 173, 173], [254, 214, 214, 214]];
export function hexRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); const n = m ? parseInt(m[1], 16) : 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function hexToACI(hex) {
  const [r, g, b] = hexRgb(hex); let best = 7, bd = Infinity;
  for (const [i, R, G, B] of ACI) { const d = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
const kmlColor = (hex, a = 'ff') => { const [r, g, b] = hexRgb(hex); const h = (v) => v.toString(16).padStart(2, '0'); return a + h(b) + h(g) + h(r); };

// ---------- DXF dengan tabel layer & warna (lebih mudah dibaca AutoCAD / ODA) ----------
export function exportDXFFull(layers, dtms = [], o = {}) {
  const out = [];
  const w = (c, v) => { out.push(String(c)); out.push(String(v)); };
  // karakter non-ASCII ditulis \U+XXXX (dibaca AutoCAD, ODA, ArcGIS & GDAL/QGIS) → tidak rusak oleh codepage
  // (°, ± dan Ø memakai kode standar %%d %%p %%c yang juga dibaca GDAL / QGIS)
  const uni = (s) => String(s).replace(/°/g, '%%d').replace(/±/g, '%%p').replace(/[Ø⌀]/g, '%%c').replace(/[^\x20-\x7e]/g, (ch) => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const clean = (s) => uni(String(s || '0').replace(/[<>\/\\":;?*|=,`]/g, '_').slice(0, 60)) || '0';
  // atribut objek (tabel atribut) → XDATA aplikasi MINEGEO: pasangan nama / nilai (dibaca kembali oleh MineGeo)
  const xd = (e) => {
    const a = o.attrs === false ? null : e.attr; if (!a) return;
    const ent = Object.entries(a).filter(([, v]) => v !== null && v !== undefined && v !== ''); if (!ent.length) return;
    w(1001, 'MINEGEO');
    for (const [k, v] of ent) { w(1000, uni(k).slice(0, 255)); if (typeof v === 'number' && isFinite(v)) w(1040, v); else w(1000, uni(typeof v === 'boolean' ? (v ? 'Y' : 'N') : v).replace(/[\r\n]/g, ' ').slice(0, 250)); }
  };
  const colorOf = o.colorOf || ((ly) => ly.color);
  const names = new Map();
  for (const ly of layers) names.set(clean(ly.name), hexToACI(ly.color || '#ffffff'));
  for (const d of dtms) names.set(clean(d.name), hexToACI(d.color || '#9aa4b0'));
  if (!names.size) names.set('0', 7);
  let ex = null;
  const grow = (p) => { if (!ex) ex = [p[0], p[1], +p[2] || 0, p[0], p[1], +p[2] || 0]; else { ex[0] = Math.min(ex[0], p[0]); ex[1] = Math.min(ex[1], p[1]); ex[2] = Math.min(ex[2], +p[2] || 0); ex[3] = Math.max(ex[3], p[0]); ex[4] = Math.max(ex[4], p[1]); ex[5] = Math.max(ex[5], +p[2] || 0); } };
  layers.forEach(l => l.items.forEach(it => it.pts.forEach(grow))); dtms.forEach(d => d.pts.forEach(grow));
  ex = ex || [0, 0, 0, 1, 1, 0];
  w(0, 'SECTION'); w(2, 'HEADER');
  w(9, '$ACADVER'); w(1, 'AC1009');
  w(9, '$DWGCODEPAGE'); w(3, 'ANSI_1252');
  w(9, '$INSBASE'); w(10, 0); w(20, 0); w(30, 0);
  w(9, '$EXTMIN'); w(10, ex[0]); w(20, ex[1]); w(30, ex[2]);
  w(9, '$EXTMAX'); w(10, ex[3]); w(20, ex[4]); w(30, ex[5]);
  w(9, '$LIMMIN'); w(10, ex[0]); w(20, ex[1]);
  w(9, '$LIMMAX'); w(10, ex[3]); w(20, ex[4]);
  w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'TABLES');
  w(0, 'TABLE'); w(2, 'LTYPE'); w(70, 1);
  w(0, 'LTYPE'); w(2, 'CONTINUOUS'); w(70, 0); w(3, 'Solid line'); w(72, 65); w(73, 0); w(40, 0);
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'LAYER'); w(70, names.size + (names.has('0') ? 0 : 1));
  if (!names.has('0')) { w(0, 'LAYER'); w(2, '0'); w(70, 0); w(62, 7); w(6, 'CONTINUOUS'); }
  for (const [n, c] of names) { w(0, 'LAYER'); w(2, n); w(70, 0); w(62, c); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'APPID'); w(70, 2);
  w(0, 'APPID'); w(2, 'ACAD'); w(70, 0);
  w(0, 'APPID'); w(2, 'MINEGEO'); w(70, 0);
  w(0, 'ENDTAB');
  w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const ly of layers) {
    const ln = clean(ly.name);
    for (const e of ly.items) {
      const c = hexToACI(colorOf(ly, e) || ly.color || '#ffffff');
      if (e.type === 'points' || e.pts.length === 1) {
        for (const p of e.pts) {
          w(0, 'POINT'); w(8, ln); w(62, c); w(10, p[0]); w(20, p[1]); w(30, +p[2] || 0); xd(e);
          if (o.pointText !== false && p[3]) { w(0, 'TEXT'); w(8, ln); w(62, c); w(10, p[0]); w(20, p[1]); w(30, +p[2] || 0); w(40, o.textHeight || 1); w(1, uni(String(p[3]).replace(/[\r\n]/g, ' '))); }
        }
      } else {
        w(0, 'POLYLINE'); w(8, ln); w(62, c); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, 8 + (e.closed ? 1 : 0)); xd(e);
        for (const p of e.pts) { w(0, 'VERTEX'); w(8, ln); w(10, p[0]); w(20, p[1]); w(30, +p[2] || 0); w(70, 32); }
        w(0, 'SEQEND'); w(8, ln);
      }
    }
  }
  for (const d of dtms) {
    const ln = clean(d.name);
    for (let i = 0; i < d.tris.length; i += 3) {
      const A = d.pts[d.tris[i]], B = d.pts[d.tris[i + 1]], C = d.pts[d.tris[i + 2]];
      w(0, '3DFACE'); w(8, ln);
      w(10, A[0]); w(20, A[1]); w(30, +A[2] || 0);
      w(11, B[0]); w(21, B[1]); w(31, +B[2] || 0);
      w(12, C[0]); w(22, C[1]); w(32, +C[2] || 0);
      w(13, C[0]); w(23, C[1]); w(33, +C[2] || 0);
    }
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}

// ---------- KML ----------
// crs: { zone, south } — koordinat MineGeo (UTM WGS84) diubah ke lintang/bujur
export function exportKML(layers, crs, o = {}) {
  if (!crs || !crs.zone) throw new Error('Zona UTM proyek belum diatur');
  const colorOf = o.colorOf || ((ly) => ly.color);
  const ll = (p) => { const [lat, lon] = IO.utmToLatLon(p[0], p[1], crs.zone, !!crs.south); return `${lon.toFixed(9)},${lat.toFixed(9)},${f3(p[2])}`; };
  const styles = new Map();
  const sid = (hex) => { const k = String(hex || '#ffffff').toLowerCase(); if (!styles.has(k)) styles.set(k, 's' + styles.size); return styles.get(k); };
  const alt = o.clamp ? '<altitudeMode>clampToGround</altitudeMode>' : '<altitudeMode>absolute</altitudeMode>';
  const body = [];
  const segNo = new Map();
  for (const ly of layers) {
    body.push(`<Folder><name>${xmlEsc(ly.name)}</name>`);
    segNo.clear();
    for (const it of ly.items) {
      const k = (segNo.get(it.sn) || 0) + 1; segNo.set(it.sn, k);
      const st = sid(colorOf(ly, it) || ly.color);
      const ext = `<ExtendedData><Data name="string"><value>${it.sn}</value></Data><Data name="segment"><value>${k}</value></Data></ExtendedData>`;
      if (it.type === 'points' || it.pts.length === 1) {
        for (const p of it.pts) body.push(`<Placemark><name>${xmlEsc(p[3] || '')}</name><description>Z ${f3(p[2])}</description><styleUrl>#${st}</styleUrl>${ext}<Point>${alt}<coordinates>${ll(p)}</coordinates></Point></Placemark>`);
      } else if (it.closed && it.pts.length > 2) {
        const ring = [...it.pts, it.pts[0]].map(ll).join(' ');
        body.push(`<Placemark><name>${xmlEsc(it.pts.find(p => p[3])?.[3] || 'String ' + it.sn)}</name><styleUrl>#${st}</styleUrl>${ext}<Polygon>${alt}<outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
      } else {
        body.push(`<Placemark><name>${xmlEsc(it.pts.find(p => p[3])?.[3] || 'String ' + it.sn)}</name><styleUrl>#${st}</styleUrl>${ext}<LineString>${alt}<coordinates>${it.pts.map(ll).join(' ')}</coordinates></LineString></Placemark>`);
      }
    }
    body.push('</Folder>');
  }
  for (const d of (o.dtms || [])) {
    const st = sid(d.color || '#9aa4b0');
    body.push(`<Folder><name>${xmlEsc(d.name)}</name>`);
    for (let i = 0; i < d.tris.length; i += 3) {
      const A = d.pts[d.tris[i]], B = d.pts[d.tris[i + 1]], C = d.pts[d.tris[i + 2]];
      body.push(`<Placemark><styleUrl>#${st}</styleUrl><Polygon>${alt}<outerBoundaryIs><LinearRing><coordinates>${[A, B, C, A].map(ll).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
    }
    body.push('</Folder>');
  }
  const stl = [...styles].map(([hex, id]) => `<Style id="${id}"><LineStyle><color>${kmlColor(hex)}</color><width>2</width></LineStyle><PolyStyle><color>${kmlColor(hex, '59')}</color></PolyStyle><IconStyle><color>${kmlColor(hex)}</color><scale>0.6</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.7</scale></LabelStyle></Style>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n<Document><name>${xmlEsc(o.name || layers[0]?.name || 'MineGeo')}</name>\n${stl}\n${body.join('\n')}\n</Document>\n</kml>\n`;
}
// baca KML → { layers:[{name, items}] } dengan koordinat lintang/bujur (x = bujur, y = lintang); caller mengubah ke UTM
export function parseKML(text, name = 'KML') {
  const layers = new Map();
  const L = (n) => { if (!layers.has(n)) layers.set(n, { name: n, items: [], pts: [] }); return layers.get(n); };
  const coords = (s) => s.trim().split(/\s+/).map(t => t.split(',').map(Number)).filter(c => c.length >= 2 && isFinite(c[0]) && isFinite(c[1])).map(c => [c[0], c[1], isFinite(c[2]) ? c[2] : 0, '']);
  // folder terdalam untuk setiap Placemark: telusuri tag secara berurutan
  const re = /<(\/?)(Folder|Placemark)\b[^>]*>|<name>([\s\S]*?)<\/name>/g;
  const stack = []; let m, pmStart = -1, pendingFolder = false;
  const pms = [];
  while ((m = re.exec(text))) {
    if (m[2] === 'Folder') { if (m[1]) stack.pop(); else { stack.push(null); pendingFolder = true; } continue; }
    if (m[2] === 'Placemark') { if (!m[1]) { pmStart = m.index; pendingFolder = false; } else if (pmStart >= 0) { pms.push({ body: text.slice(pmStart, m.index), folder: stack.filter(Boolean).pop() || null }); pmStart = -1; } continue; }
    if (m[3] !== undefined && pendingFolder && pmStart < 0 && stack.length) { stack[stack.length - 1] = xmlUnesc(m[3]).trim() || null; pendingFolder = false; }
  }
  let sn = 0; const snOf = new Map();
  for (const pm of pms) {
    const ln = pm.folder ? `${name} : ${pm.folder}` : name;
    const ly = L(ln);
    if (!snOf.has(ln)) snOf.set(ln, ++sn);
    const nm = xmlUnesc((/<name>([\s\S]*?)<\/name>/.exec(pm.body) || [])[1] || '').trim();
    const dsn = +((/<Data name="string">\s*<value>([-\d]+)<\/value>/.exec(pm.body) || [])[1]);
    const s = isFinite(dsn) && dsn > 0 ? dsn : snOf.get(ln);
    const g = /<(Point|LineString|LinearRing)\b[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g; let q;
    while ((q = g.exec(pm.body))) {
      const c = coords(q[2]); if (!c.length) continue;
      if (q[1] === 'Point') { c[0][3] = nm; ly.pts.push({ sn: s, p: c[0] }); continue; }
      if (q[1] === 'LinearRing') {
        if (c.length > 1 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1]) c.pop();
        // cincin dalam (lubang) ikut sebagai string tertutup terpisah
        if (c.length > 2) { if (nm) c[0][3] = nm; ly.items.push({ type: 'line', sn: s, closed: true, pts: c }); }
        continue;
      }
      if (nm) c[0][3] = nm;
      ly.items.push({ type: c.length > 1 ? 'line' : 'points', sn: s, closed: false, pts: c });
    }
  }
  const out = [];
  for (const ly of layers.values()) {
    const bySn = new Map(); ly.pts.forEach(({ sn: s, p }) => { if (!bySn.has(s)) bySn.set(s, []); bySn.get(s).push(p); });
    for (const [s, pts] of bySn) ly.items.push({ type: 'points', sn: s, closed: false, pts });
    if (ly.items.length) out.push({ name: ly.name, items: ly.items });
  }
  return { layers: out, dtms: [] };
}

// ---------- GPX ----------
export function exportGPX(layers, crs, o = {}) {
  if (!crs || !crs.zone) throw new Error('Zona UTM proyek belum diatur');
  const ll = (p) => IO.utmToLatLon(p[0], p[1], crs.zone, !!crs.south);
  const wpt = [], trk = [];
  for (const ly of layers) for (const it of ly.items) {
    if (it.type === 'points' || it.pts.length === 1) {
      it.pts.forEach((p, i) => { const [lat, lon] = ll(p); wpt.push(`<wpt lat="${lat.toFixed(9)}" lon="${lon.toFixed(9)}"><ele>${f3(p[2])}</ele><name>${xmlEsc(p[3] || `${ly.name} ${it.sn}-${i + 1}`)}</name><desc>${xmlEsc(ly.name)} / string ${it.sn}</desc></wpt>`); });
    } else {
      const pts = it.closed ? [...it.pts, it.pts[0]] : it.pts;
      trk.push(`<trk><name>${xmlEsc(it.pts.find(p => p[3])?.[3] || `${ly.name} string ${it.sn}`)}</name><desc>${xmlEsc(ly.name)}</desc><trkseg>${pts.map(p => { const [lat, lon] = ll(p); return `<trkpt lat="${lat.toFixed(9)}" lon="${lon.toFixed(9)}"><ele>${f3(p[2])}</ele></trkpt>`; }).join('')}</trkseg></trk>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MineGeo" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xmlEsc(o.name || layers[0]?.name || 'MineGeo')}</name></metadata>\n${wpt.join('\n')}\n${trk.join('\n')}\n</gpx>\n`;
}
// GPX → layer (lintang/bujur); waypoint → titik, track/route → garis per segmen
export function parseGPX(text, name = 'GPX') {
  const items = [];
  const pt = (attrs, inner) => { const lat = +(/lat="([-\d.eE+]+)"/.exec(attrs) || [])[1], lon = +(/lon="([-\d.eE+]+)"/.exec(attrs) || [])[1]; const ele = +((/<ele>([-\d.eE+]+)<\/ele>/.exec(inner) || [])[1]); const nm = xmlUnesc((/<name>([\s\S]*?)<\/name>/.exec(inner) || [])[1] || '').trim(); return isFinite(lat) && isFinite(lon) ? [lon, lat, isFinite(ele) ? ele : 0, nm] : null; };
  const wp = []; let m;
  const rw = /<wpt\b([^>]*)>([\s\S]*?)<\/wpt>|<wpt\b([^>]*)\/>/g;
  while ((m = rw.exec(text))) { const p = pt(m[1] || m[3], m[2] || ''); if (p) wp.push(p); }
  if (wp.length) items.push({ type: 'points', sn: 1, closed: false, pts: wp });
  let sn = 1;
  const seg = (body, tag) => { const r = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>|<${tag}\\b([^>]*)\\/>`, 'g'); const pts = []; let q; while ((q = r.exec(body))) { const p = pt(q[1] || q[3], q[2] || ''); if (p) { p[3] = ''; pts.push(p); } } return pts; };
  const rt = /<trk\b[^>]*>([\s\S]*?)<\/trk>/g;
  while ((m = rt.exec(text))) {
    sn++; const nm = xmlUnesc((/<name>([\s\S]*?)<\/name>/.exec(m[1].split('<trkseg')[0]) || [])[1] || '').trim();
    const rs = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/g; let s;
    while ((s = rs.exec(m[1]))) { const pts = seg(s[1], 'trkpt'); if (pts.length > 1) { if (nm) pts[0][3] = nm; const cl = pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]; if (cl) pts.pop(); items.push({ type: 'line', sn, closed: cl, pts }); } }
  }
  const rr = /<rte\b[^>]*>([\s\S]*?)<\/rte>/g;
  while ((m = rr.exec(text))) { sn++; const pts = seg(m[1], 'rtept'); if (pts.length > 1) items.push({ type: 'line', sn, closed: false, pts }); }
  return { layers: items.length ? [{ name, items }] : [], dtms: [] };
}

// ---------- GeoJSON (baca) ----------
export function parseGeoJSON(text, name = 'GeoJSON') {
  const j = typeof text === 'string' ? JSON.parse(text) : text;
  const feats = j.type === 'FeatureCollection' ? j.features || [] : j.type === 'Feature' ? [j] : [{ type: 'Feature', properties: {}, geometry: j }];
  const items = []; const ptsBySn = new Map();
  let auto = 0;
  const c3 = (c, d) => [+c[0], +c[1], isFinite(+c[2]) ? +c[2] : 0, d || ''];
  for (const f of feats) {
    const pr = f.properties || {};
    const s0 = parseInt(pr.string ?? pr.STRING ?? pr.sn ?? pr.SN, 10);
    const sn = isFinite(s0) && s0 > 0 ? s0 : (++auto, 1);
    const desc = String(pr.desc ?? pr.DESC ?? pr.name ?? pr.NAME ?? pr.description ?? '');
    const geoms = f.geometry ? (f.geometry.type === 'GeometryCollection' ? f.geometry.geometries : [f.geometry]) : [];
    for (const g of geoms) {
      const T = g.type, C = g.coordinates;
      const addPt = (c) => { if (!ptsBySn.has(sn)) ptsBySn.set(sn, []); ptsBySn.get(sn).push(c3(c, desc)); };
      const addLine = (cs, closed) => { let p = cs.map((c, i) => c3(c, i === 0 ? desc : '')); if (closed && p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p = p.slice(0, -1); if (p.length > 1) items.push({ type: 'line', sn, closed: !!closed && p.length > 2, pts: p }); };
      if (T === 'Point') addPt(C); else if (T === 'MultiPoint') C.forEach(addPt);
      else if (T === 'LineString') addLine(C, false); else if (T === 'MultiLineString') C.forEach(l => addLine(l, false));
      else if (T === 'Polygon') C.forEach(r => addLine(r, true)); else if (T === 'MultiPolygon') C.forEach(pl => pl.forEach(r => addLine(r, true)));
    }
  }
  for (const [sn, pts] of ptsBySn) items.push({ type: 'points', sn, closed: false, pts });
  return { layers: items.length ? [{ name: j.name || name, items }] : [], dtms: [] };
}
// apakah koordinat tampak geografis (lintang/bujur)?
export function looksGeographic(data) {
  let n = 0, geo = 0;
  for (const l of data.layers || []) for (const it of l.items) for (const p of it.pts) { n++; if (Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) geo++; if (n > 2000) break; }
  return n > 0 && geo === n;
}
// ubah semua koordinat lon/lat → UTM (zona tetap)
export function toUTM(data, zone) {
  const z = zone || 51;
  for (const l of data.layers || []) for (const it of l.items) it.pts = it.pts.map(p => { const u = IO.latLonToUTM(p[1], p[0], z); return [u[0], u[1], +p[2] || 0, p[3] || '']; });
  return data;
}
export function autoZone(data) {
  for (const l of data.layers || []) for (const it of l.items) for (const p of it.pts) return { zone: Math.floor((p[0] + 180) / 6) + 1, south: p[1] < 0 };
  return { zone: 51, south: true };
}

// ---------- CSV MineGeo (baca kembali hasil ekspor) ----------
export function isMineGeoCSV(text) { return /^﻿?Layer,String,Tipe,X_Easting,Y_Northing,Z_Elevasi/.test(text); }
export function parseMineGeoCSV(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).slice(1);
  const layers = new Map();
  let last = null;
  for (const l of lines) {
    if (!l.trim()) continue;
    const r = IO.splitRow(l, ',');
    const ln = (r[0] || 'CSV').replace(/^"|"$/g, ''), sn = parseInt(r[1], 10) || 1, type = r[2] === 'points' ? 'points' : 'line';
    const p = [+r[3], +r[4], +r[5] || 0, (r[6] || '').replace(/^"|"$/g, '')];
    if (!isFinite(p[0]) || !isFinite(p[1])) continue;
    if (!layers.has(ln)) layers.set(ln, []);
    const items = layers.get(ln);
    // titik berurutan dengan layer / string / tipe sama = satu string (CSV tidak menyimpan pemisah segmen)
    if (last && last.ln === ln && last.it.sn === sn && last.it.type === type) last.it.pts.push(p);
    else { const it = { type, sn, closed: false, pts: [p] }; items.push(it); last = { ln, it }; }
  }
  return { layers: [...layers].map(([name, items]) => ({ name, items })), dtms: [] };
}

// ---------- LandXML 1.2 ----------
export function exportLandXML(dtms, o = {}) {
  const d0 = new Date();
  const date = d0.toISOString().slice(0, 10), time = d0.toTimeString().slice(0, 8);
  const surf = dtms.map(d => {
    const P = d.pts.map((p, i) => `<P id="${i + 1}">${(+p[1]).toFixed(4)} ${(+p[0]).toFixed(4)} ${(+p[2] || 0).toFixed(4)}</P>`).join('\n');
    const F = []; for (let i = 0; i < d.tris.length; i += 3) F.push(`<F>${d.tris[i] + 1} ${d.tris[i + 1] + 1} ${d.tris[i + 2] + 1}</F>`);
    let zmin = Infinity, zmax = -Infinity; d.pts.forEach(p => { zmin = Math.min(zmin, +p[2] || 0); zmax = Math.max(zmax, +p[2] || 0); });
    return `<Surface name="${xmlEsc(d.name)}" desc="MineGeo DTM"><Definition surfType="TIN" elevMin="${f3(zmin)}" elevMax="${f3(zmax)}">\n<Pnts>\n${P}\n</Pnts>\n<Faces>\n${F.join('\n')}\n</Faces>\n</Definition></Surface>`;
  }).join('\n');
  const cs = o.crs && o.crs.zone ? `<CoordinateSystem name="WGS 84 / UTM zone ${o.crs.zone}${o.crs.south ? 'S' : 'N'}" epsgCode="${(o.crs.south ? 32700 : 32600) + o.crs.zone}" horizontalDatum="WGS84"/>\n` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.landxml.org/schema/LandXML-1.2 http://www.landxml.org/schema/LandXML-1.2/LandXML-1.2.xsd" date="${date}" time="${time}" version="1.2" language="English" readOnly="false">\n<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/></Units>\n${cs}<Project name="${xmlEsc(o.name || 'MineGeo')}"/>\n<Application name="MineGeo" manufacturer="MineGeo" version="${xmlEsc(o.version || '')}"/>\n<Surfaces>\n${surf}\n</Surfaces>\n</LandXML>\n`;
}
export function parseLandXML(text, name = 'LandXML') {
  const dtms = [];
  const rs = /<Surface\b([^>]*)>([\s\S]*?)<\/Surface>/g; let m;
  while ((m = rs.exec(text))) {
    const nm = xmlUnesc((/name="([^"]*)"/.exec(m[1]) || [])[1] || name);
    const ids = new Map(); const pts = [];
    const rp = /<P\b([^>]*)>([^<]*)<\/P>/g; let q;
    while ((q = rp.exec(m[2]))) {
      const id = (/id="([^"]*)"/.exec(q[1]) || [])[1];
      const v = q[2].trim().split(/[\s,]+/).map(Number);
      if (v.length < 2 || !isFinite(v[0]) || !isFinite(v[1])) continue;
      ids.set(id ?? String(pts.length + 1), pts.length); pts.push([v[1], v[0], isFinite(v[2]) ? v[2] : 0]);   // LandXML: northing easting elevasi
    }
    const tris = [];
    const rf = /<F\b([^>]*)>([^<]*)<\/F>/g;
    while ((q = rf.exec(m[2]))) {
      if (/\bi="1"/.test(q[1])) continue;   // segitiga tak terlihat (di luar batas)
      const v = q[2].trim().split(/\s+/).map(s => ids.get(s));
      if (v.length >= 3 && v.slice(0, 3).every(x => x !== undefined) && v[0] !== v[1] && v[1] !== v[2] && v[0] !== v[2]) tris.push(v[0], v[1], v[2]);
    }
    if (tris.length) dtms.push({ name: nm, pts, tris });
  }
  // CgPoints (titik koordinat) → layer titik
  const cg = []; const rc = /<CgPoint\b([^>]*)>([^<]*)<\/CgPoint>/g; let c;
  while ((c = rc.exec(text))) { const v = c[2].trim().split(/[\s,]+/).map(Number); if (v.length >= 2 && isFinite(v[0])) cg.push([v[1], v[0], isFinite(v[2]) ? v[2] : 0, xmlUnesc((/name="([^"]*)"/.exec(c[1]) || [])[1] || '')]); }
  return { layers: cg.length ? [{ name: name + ' : titik', items: [{ type: 'points', sn: 1, closed: false, pts: cg }] }] : [], dtms };
}

// ---------- XYZ ----------
export function exportXYZ(dtms) {
  const out = ['X,Y,Z'];
  for (const d of dtms) for (const p of d.pts) out.push(`${(+p[0]).toFixed(3)},${(+p[1]).toFixed(3)},${f3(p[2])}`);
  return out.join('\r\n') + '\r\n';
}
// DTM → item string: segitiga tertutup (untuk Shapefile / GeoJSON / KML) atau titik
export function dtmToItems(d, mode = 'tris') {
  if (mode === 'points') return [{ type: 'points', sn: 1, closed: false, pts: d.pts.map(p => [p[0], p[1], +p[2] || 0, '']) }];
  const items = [];
  for (let i = 0; i < d.tris.length; i += 3) items.push({ type: 'line', sn: 1, closed: true, pts: [d.pts[d.tris[i]], d.pts[d.tris[i + 1]], d.pts[d.tris[i + 2]]].map(p => [p[0], p[1], +p[2] || 0, '']) });
  return items;
}
// PRJ WGS84 / UTM untuk Shapefile
export function prjUTM(crs) {
  if (!crs || !crs.zone) return null;
  const z = crs.zone, cm = (z - 1) * 6 - 180 + 3, s = !!crs.south;
  return `PROJCS["WGS_1984_UTM_Zone_${z}${s ? 'S' : 'N'}",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",${s ? '10000000.0' : '0.0'}],PARAMETER["Central_Meridian",${cm}.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
}

// gabungkan semua layer menjadi satu daftar item (untuk format satu-layer: STR, CSV satu layer, GeoJSON, Shapefile)
export function mergeItems(layers) { return layers.flatMap(l => l.items); }

// ---------- penulis gabungan ----------
// data: { layers:[{name, items, color}], dtms:[{name, pts, tris}] }
// o: { kind:'layer'|'dtm', name, crs, colorOf, stem (nama file tanpa ekstensi, untuk Surpac DTM) }
export function buildExport(fmt, data, o = {}) {
  const layers = data.layers || [], dtms = data.dtms || [];
  const name = o.name || layers[0]?.name || dtms[0]?.name || 'MineGeo';
  const isDtm = o.kind === 'dtm';
  if (isDtm) {
    if (!dtms.length) throw new Error('Tidak ada DTM');
    if (fmt === 'surpac') {
      const stem = o.stem || name.replace(/[\\/:*?"<>|\s]+/g, '_');
      const r = IO.exportSurpacDTM(dtms[0], stem + '.str', dtms[0].name, o.strings || null);
      return { kind: 'siblings', files: [{ ext: '.str', text: r.str }, { ext: '.dtm', text: r.dtm }] };
    }
    if (fmt === 'dxf') return { kind: 'text', text: exportDXFFull([], dtms), prj: prjUTM(o.crs) || null };
    if (fmt === 'dwg') return { kind: 'dwg', dxf: exportDXFFull([], dtms), prj: prjUTM(o.crs) || null };
    if (fmt === 'landxml') return { kind: 'text', text: exportLandXML(dtms, o) };
    if (fmt === 'xyz') return { kind: 'text', text: exportXYZ(dtms) };
    if (fmt === 'shp') return shpOut(dtms.flatMap(d => dtmToItems(d)), name, o.crs);
    if (fmt === 'kml') return { kind: 'text', text: exportKML([], o.crs, { name, dtms }) };
    throw new Error('Format DTM tidak dikenal: ' + fmt);
  }
  const items = mergeItems(layers);
  if (fmt === 'str') return { kind: 'text', text: IO.exportSTR(items, name) };
  // .prj pendamping (WKT UTM WGS84): ArcGIS membaca sistem koordinat CAD dari <nama>.prj di samping DXF / DWG
  if (fmt === 'dxf') return { kind: 'text', text: exportDXFFull(layers, dtms, o), prj: prjUTM(o.crs) || null };
  if (fmt === 'dwg') return { kind: 'dwg', dxf: exportDXFFull(layers, dtms, o), prj: prjUTM(o.crs) || null };
  if (fmt === 'csv') return { kind: 'text', text: IO.exportCSV(layers) };
  if (fmt === 'geojson') return { kind: 'text', text: IO.exportGeoJSON(items, name) };
  if (fmt === 'shp') return shpOut(items, name, o.crs, layers.length === 1 && layers[0].fields && layers[0].fields.length ? layers[0].fields : null, o.shpMainKind);
  if (fmt === 'kml') return { kind: 'text', text: exportKML(layers, o.crs, { ...o, name }) };
  if (fmt === 'gpx') return { kind: 'text', text: exportGPX(layers, o.crs, { name }) };
  throw new Error('Format tidak dikenal: ' + fmt);
}
function shpOut(items, name, crs, fields = null, mainKind = null) {
  const g = IO.exportSHP(items, name, fields);
  if (!g.length) throw new Error('Layer kosong');
  const prj = prjUTM(crs);
  const single = g.length === 1;
  // jenis utama (geometri file asal) tanpa akhiran agar file asal tetap diperbarui
  const files = g.flatMap(x => [...x.files, ...(prj ? [{ ext: '.prj', text: prj }] : [])].map(f => ({ ...f, ext: (single || (mainKind && x.suffix === '_' + mainKind) ? '' : x.suffix) + f.ext })));
  return { kind: 'siblings', files };
}
