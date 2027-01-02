// MineGeo - impor/ekspor: Surpac STR, DXF, CSV/TXT
// Model data:
//   entity: { type:'line'|'points', sn, closed, pts:[[x,y,z,desc]] }
//   hasil impor: { layers:[{name, items:[entity]}], dtms:[{name, pts, tris}] }

import SB from '../../surpacbin.js';
import { toNum, dotText } from './numtext.js';
const num = (s) => { const v = parseFloat(String(s).trim()); return isFinite(v) ? v : NaN; };

// ================= Surpac STR =================
export function parseSTR(text, name = 'STR') {
  if (text.includes('\0')) throw new Error(SB.MSG); // jangan pernah menafsirkan byte biner sebagai koordinat
  const lines = text.split(/\r?\n/);
  const items = [];
  let cur = null, curSn = null;
  const points = new Map(); // sn -> entity points (segmen 1 titik)
  const flush = () => {
    if (cur && cur.length) {
      if (cur.length === 1) {
        let e = points.get(curSn);
        if (!e) { e = { type: 'points', sn: curSn, closed: false, pts: [] }; points.set(curSn, e); items.push(e); }
        e.pts.push(cur[0]);
      } else {
        let closed = false;
        const a = cur[0], b = cur[cur.length - 1];
        if (cur.length > 3 && Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4 && Math.abs(a[2] - b[2]) < 1e-3) {
          closed = true; cur.pop();
        }
        items.push({ type: 'line', sn: curSn, closed, pts: cur });
      }
    }
    cur = null;
  };
  for (let li = 2; li < lines.length; li++) {
    const ln = lines[li].trim();
    if (!ln) continue;
    const parts = ln.split(',');
    const sn = parseInt(parts[0], 10);
    if (!isFinite(sn)) continue;
    if (sn === 0) {
      flush();
      if (/END/i.test(parts.slice(4).join(','))) break;
      continue;
    }
    const y = num(parts[1]), x = num(parts[2]), z = num(parts[3]);
    if (!isFinite(x) || !isFinite(y)) continue;
    if (cur && sn !== curSn) flush();
    if (!cur) { cur = []; curSn = sn; }
    cur.push([x, y, isFinite(z) ? z : 0, parts.slice(4).join(',').trim()]);
  }
  flush();
  return { layers: [{ name, items }], dtms: [] };
}

export function exportSTR(layerItems, title = 'MineGeo') {
  const f = (v) => (+v).toFixed(3);
  const d = new Date();
  const ds = `${String(d.getDate()).padStart(2, '0')}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}-${String(d.getFullYear()).slice(2)}`;
  const out = [`${title},${ds},,MineGeo export`, '0,           0.000,           0.000,           0.000,           0.000,           0.000,           0.000'];
  const sorted = [...layerItems].sort((a, b) => (a.sn || 1) - (b.sn || 1));
  for (const e of sorted) {
    const sn = Math.max(1, Math.min(32000, e.sn | 0 || 1));
    if (e.type === 'points') {
      for (const p of e.pts) {
        out.push(`${sn}, ${f(p[1])}, ${f(p[0])}, ${f(p[2] || 0)}${p[3] ? ', ' + p[3] : ''}`);
        out.push('0, 0.000, 0.000, 0.000,');
      }
    } else {
      const pts = e.closed ? [...e.pts, e.pts[0]] : e.pts;
      for (const p of pts) out.push(`${sn}, ${f(p[1])}, ${f(p[0])}, ${f(p[2] || 0)}${p[3] ? ', ' + p[3] : ''}`);
      out.push('0, 0.000, 0.000, 0.000,');
    }
  }
  out.push('0, 0.000, 0.000, 0.000, END');
  return out.join('\r\n') + '\r\n';
}

// ================= DXF =================
export function parseDXF(text, name = 'DXF') {
  const raw = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pairs.push([parseInt(raw[i].trim(), 10), raw[i + 1].trim()]);
  // cari section ENTITIES
  let i = 0;
  while (i < pairs.length && !(pairs[i][0] === 2 && pairs[i][1] === 'ENTITIES' && pairs[i - 1] && pairs[i - 1][1] === 'SECTION')) i++;
  if (i >= pairs.length) i = 0;
  const layers = new Map();
  const layerSn = new Map();
  const L = (ln) => {
    if (!layers.has(ln)) { layers.set(ln, []); layerSn.set(ln, 1); }
    return layers.get(ln);
  };
  const faces = new Map(); // layer -> list of tri [[x,y,z]x3]
  // baca entitas
  const ents = [];
  let curE = null;
  for (; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0) {
      if (v === 'ENDSEC' && !curE?.inPoly) { if (curE) ents.push(curE); curE = null; break; }
      if (curE) ents.push(curE);
      curE = { t: v, g: [] };
    } else if (curE) curE.g.push([c, v]);
  }
  if (curE) ents.push(curE);

  const get = (e, code, def) => { const f = e.g.find(p => p[0] === code); return f ? f[1] : def; };
  const getN = (e, code, def = 0) => { const v = num(get(e, code, def)); return isFinite(v) ? v : def; };

  for (let k = 0; k < ents.length; k++) {
    const e = ents[k];
    const ln = get(e, 8, '0');
    if (e.t === 'POINT') {
      const arr = L(ln);
      let pe = arr.find(x => x.type === 'points');
      if (!pe) { pe = { type: 'points', sn: 1, closed: false, pts: [] }; arr.push(pe); }
      pe.pts.push([getN(e, 10), getN(e, 20), getN(e, 30), '']);
    } else if (e.t === 'LINE') {
      L(ln).push({ type: 'line', sn: 1, closed: false, pts: [[getN(e, 10), getN(e, 20), getN(e, 30), ''], [getN(e, 11), getN(e, 21), getN(e, 31), '']] });
    } else if (e.t === 'LWPOLYLINE') {
      const elev = getN(e, 38, 0); const pts = []; let cx = null;
      for (const [c, v] of e.g) {
        if (c === 10) cx = num(v);
        else if (c === 20 && cx != null) { pts.push([cx, num(v), elev, '']); cx = null; }
      }
      const flag = getN(e, 70, 0);
      if (pts.length) L(ln).push({ type: 'line', sn: 1, closed: !!(flag & 1), pts });
    } else if (e.t === 'POLYLINE') {
      const flag = getN(e, 70, 0); const pts = [];
      const isMesh = !!(flag & 64);
      const vtx = []; const fidx = [];
      k++;
      while (k < ents.length && ents[k].t !== 'SEQEND') {
        const v = ents[k];
        if (v.t === 'VERTEX') {
          const vf = getN(v, 70, 0);
          if (isMesh && (vf & 128) && !(vf & 64)) {
            fidx.push([Math.abs(getN(v, 71)), Math.abs(getN(v, 72)), Math.abs(getN(v, 73)), Math.abs(getN(v, 74))]);
          } else {
            vtx.push([getN(v, 10), getN(v, 20), getN(v, 30), '']);
          }
        }
        k++;
      }
      if (isMesh && fidx.length) {
        const list = faces.get(ln) || faces.set(ln, []).get(ln);
        for (const f of fidx) {
          if (f[0] && f[1] && f[2]) list.push([vtx[f[0] - 1], vtx[f[1] - 1], vtx[f[2] - 1]]);
          if (f[3] && f[2] && f[0]) list.push([vtx[f[0] - 1], vtx[f[2] - 1], vtx[f[3] - 1]]);
        }
      } else if (vtx.length) {
        L(ln).push({ type: 'line', sn: 1, closed: !!(flag & 1), pts: vtx });
      }
    } else if (e.t === '3DFACE') {
      const p = [0, 1, 2, 3].map(j => [getN(e, 10 + j), getN(e, 20 + j), getN(e, 30 + j)]);
      const list = faces.get(ln) || faces.set(ln, []).get(ln);
      list.push([p[0], p[1], p[2]]);
      if (Math.abs(p[3][0] - p[2][0]) > 1e-9 || Math.abs(p[3][1] - p[2][1]) > 1e-9) list.push([p[0], p[2], p[3]]);
    } else if (e.t === 'TEXT' || e.t === 'MTEXT') {
      // abaikan teks
    }
  }
  const outLayers = [];
  for (const [ln, items] of layers) if (items.length) outLayers.push({ name: `${name} : ${ln}`, items });
  const dtms = [];
  for (const [ln, list] of faces) {
    if (!list.length) continue;
    const idx = new Map(); const pts = []; const tris = [];
    const id = (p) => {
      const k = p[0].toFixed(4) + '_' + p[1].toFixed(4) + '_' + p[2].toFixed(4);
      if (!idx.has(k)) { idx.set(k, pts.length); pts.push([p[0], p[1], p[2]]); }
      return idx.get(k);
    };
    for (const t of list) {
      if (!t[0] || !t[1] || !t[2]) continue;
      const a = id(t[0]), b = id(t[1]), c = id(t[2]);
      if (a !== b && b !== c && a !== c) tris.push(a, b, c);
    }
    if (tris.length) dtms.push({ name: `${name} : ${ln}`, pts, tris });
  }
  return { layers: outLayers, dtms };
}

export function exportDXF(layers, dtms = []) {
  const o = [];
  const w = (c, v) => { o.push(String(c)); o.push(String(v)); };
  const clean = (s) => String(s || '0').replace(/[<>\/\\":;?*|=,]/g, '_').slice(0, 60) || '0';
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const ly of layers) {
    const ln = clean(ly.name);
    for (const e of ly.items) {
      if (e.type === 'points') {
        for (const p of e.pts) { w(0, 'POINT'); w(8, ln); w(10, p[0]); w(20, p[1]); w(30, p[2] || 0); }
      } else {
        w(0, 'POLYLINE'); w(8, ln); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, 8 + (e.closed ? 1 : 0));
        for (const p of e.pts) { w(0, 'VERTEX'); w(8, ln); w(10, p[0]); w(20, p[1]); w(30, p[2] || 0); w(70, 32); }
        w(0, 'SEQEND'); w(8, ln);
      }
    }
  }
  for (const d of dtms) {
    const ln = clean(d.name);
    for (let i = 0; i < d.tris.length; i += 3) {
      const A = d.pts[d.tris[i]], B = d.pts[d.tris[i + 1]], C = d.pts[d.tris[i + 2]];
      w(0, '3DFACE'); w(8, ln);
      w(10, A[0]); w(20, A[1]); w(30, A[2]);
      w(11, B[0]); w(21, B[1]); w(31, B[2]);
      w(12, C[0]); w(22, C[1]); w(32, C[2]);
      w(13, C[0]); w(23, C[1]); w(33, C[2]);
    }
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return o.join('\r\n') + '\r\n';
}

// ================= CSV / TXT =================
export function sniffCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 30);
  const cands = [',', ';', '\t', ' '];
  let best = ',', bestScore = -1;
  for (const d of cands) {
    const counts = lines.map(l => splitRow(l, d).length);
    const mode = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)] || 0;
    const score = mode > 1 ? counts.filter(c => c === mode).length * mode : 0;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  // koma desimal: tiap baris punya ≥ 2 kolom seperti "539870,916" bila dipisah ; / tab / spasi → koma bukan pemisah
  if (best === ',') for (const d of [';', '\t', ' ']) { const n = lines.filter(l => splitRow(l, d).filter(c => /^[-+]?(\d+|\d{1,3}(\.\d{3})+),\d+$/.test(c)).length >= 2).length; if (n && n >= (lines.length - 1) * 0.6) { best = d; break; } }
  const rows = lines.map(l => splitRow(l, best));
  const first = rows[0] || [];
  const numericCount = first.filter(c => isFinite(parseFloat(c))).length;
  const header = numericCount < Math.min(2, first.length);
  return { delim: best, header, preview: rows.slice(0, 8), ncol: Math.max(...rows.map(r => r.length), 0) };
}
export function splitRow(line, d) {
  if (d === ' ') return line.trim().split(/\s+/);
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { q = !q; continue; }
    if (ch === d && !q) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}
// opsi: {delim, header, cx, cy, cz, cd(-1), asLine}
export function parseCSV(text, opt, name = 'CSV') {
  const lines = text.split(/\r?\n/);
  const pts = [];
  let first = true;
  for (const l of lines) {
    if (!l.trim()) continue;
    if (first && opt.header) { first = false; continue; }
    first = false;
    const r = splitRow(l, opt.delim);
    const x = toNum(r[opt.cx]), y = toNum(r[opt.cy]);   // toNum: 539870,916 = 539870.916
    const z = opt.cz >= 0 ? toNum(r[opt.cz]) : 0;
    if (!isFinite(x) || !isFinite(y)) continue;
    pts.push([x, y, isFinite(z) ? z : 0, opt.cd >= 0 ? (r[opt.cd] || '') : '']);
  }
  const item = { type: opt.asLine ? 'line' : 'points', sn: 1, closed: false, pts };
  return { layers: [{ name, items: [item] }], dtms: [] };
}

export function exportCSV(layers) {
  const out = ['Layer,String,Tipe,X_Easting,Y_Northing,Z_Elevasi,Deskripsi'];
  for (const ly of layers) for (const e of ly.items) for (const p of e.pts) {
    out.push([`"${ly.name}"`, e.sn, e.type, p[0].toFixed(3), p[1].toFixed(3), (p[2] || 0).toFixed(3), `"${(p[3] || '').replace(/"/g, "'")}"`].join(','));
  }
  return out.join('\r\n') + '\r\n';
}

// ================= GPX/KML? (titik sederhana) =================
export function parseGPXasLatLon(text) {
  const pts = [];
  const re = /<(trkpt|wpt|rtept)[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(text))) {
    const ele = /<ele>([-\d.]+)<\/ele>/.exec(m[4]);
    pts.push([+m[3], +m[2], ele ? +ele[1] : 0]);
  }
  return pts;
}

// konversi lat/lon WGS84 -> UTM (zona otomatis / ditentukan)
export function latLonToUTM(lat, lon, forceZone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const zone = forceZone || Math.floor((lon + 180) / 6) + 1;
  const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const φ = lat * Math.PI / 180, λ = lon * Math.PI / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2);
  const T = Math.tan(φ) ** 2, C = ep2 * Math.cos(φ) ** 2, A = Math.cos(φ) * (λ - lon0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * φ - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * φ)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * φ) - (35 * e2 ** 3 / 3072) * Math.sin(6 * φ));
  const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  let y = k0 * (M + N * Math.tan(φ) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24 + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
  if (lat < 0) y += 10000000;
  return [x, y, zone];
}

// ================= SHAPEFILE (ESRI .shp/.shx/.dbf) — geometri 3D =================
// Satu shapefile hanya boleh berisi satu jenis geometri, jadi layer dipecah menjadi:
//   <nama>_line (PolyLineZ), <nama>_poly (PolygonZ), <nama>_point (PointZ) — hanya yang ada isinya.
function shpBuild(type, recs) {
  // recs: [{parts:[[ [x,y,z],... ]], attr:{...}}]
  const recBufs = recs.map(r => {
    if (type === 11) {
      const p = r.parts[0][0]; const b = new DataView(new ArrayBuffer(4 + 32));
      b.setInt32(0, 11, true); b.setFloat64(4, p[0], true); b.setFloat64(12, p[1], true); b.setFloat64(20, +p[2] || 0, true); b.setFloat64(28, 0, true);
      return b;
    }
    const pts = r.parts.flat(); const np = pts.length, nparts = r.parts.length;
    const size = 4 + 32 + 4 + 4 + 4 * nparts + 16 * np + 16 + 8 * np + 16 + 8 * np;
    const b = new DataView(new ArrayBuffer(size)); let o = 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    pts.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, +p[2] || 0); z1 = Math.max(z1, +p[2] || 0); });
    b.setInt32(o, type, true); o += 4;
    [x0, y0, x1, y1].forEach(v => { b.setFloat64(o, v, true); o += 8; });
    b.setInt32(o, nparts, true); o += 4; b.setInt32(o, np, true); o += 4;
    let acc = 0; r.parts.forEach(pa => { b.setInt32(o, acc, true); o += 4; acc += pa.length; });
    pts.forEach(p => { b.setFloat64(o, p[0], true); b.setFloat64(o + 8, p[1], true); o += 16; });
    b.setFloat64(o, z0, true); b.setFloat64(o + 8, z1, true); o += 16;
    pts.forEach(p => { b.setFloat64(o, +p[2] || 0, true); o += 8; });
    b.setFloat64(o, 0, true); b.setFloat64(o + 8, 0, true); o += 16;
    pts.forEach(() => { b.setFloat64(o, 0, true); o += 8; });
    return b;
  });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  recs.forEach(r => r.parts.flat().forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, +p[2] || 0); z1 = Math.max(z1, +p[2] || 0); }));
  const header = (lenBytes) => {
    const h = new DataView(new ArrayBuffer(100));
    h.setInt32(0, 9994, false); h.setInt32(24, lenBytes / 2, false); h.setInt32(28, 1000, true); h.setInt32(32, type, true);
    [x0, y0, x1, y1, z0, z1, 0, 0].forEach((v, i) => h.setFloat64(36 + i * 8, isFinite(v) ? v : 0, true));
    return new Uint8Array(h.buffer);
  };
  const shpLen = 100 + recBufs.reduce((a, b) => a + 8 + b.byteLength, 0);
  const shp = new Uint8Array(shpLen); shp.set(header(shpLen), 0);
  const shx = new Uint8Array(100 + 8 * recs.length); shx.set(header(shx.length), 0);
  let o = 100;
  recBufs.forEach((b, i) => {
    const rh = new DataView(shp.buffer, o, 8); rh.setInt32(0, i + 1, false); rh.setInt32(4, b.byteLength / 2, false);
    const xh = new DataView(shx.buffer, 100 + i * 8, 8); xh.setInt32(0, o / 2, false); xh.setInt32(4, b.byteLength / 2, false);
    shp.set(new Uint8Array(b.buffer), o + 8); o += 8 + b.byteLength;
  });
  return { shp, shx };
}
function dbfBuild(fields, rows) {
  // fields: [{name, type:'C'|'N', len, dec}]
  const enc = (s, n) => { const out = new Uint8Array(n).fill(32); const t = String(s ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g, '?'); for (let i = 0; i < Math.min(n, t.length); i++) out[i] = t.charCodeAt(i); return out; };
  const recLen = 1 + fields.reduce((a, f) => a + f.len, 0);
  const hdrLen = 32 + 32 * fields.length + 1;
  const buf = new Uint8Array(hdrLen + recLen * rows.length + 1);
  const dv = new DataView(buf.buffer);
  const d = new Date();
  buf[0] = 0x03; buf[1] = d.getFullYear() - 1900; buf[2] = d.getMonth() + 1; buf[3] = d.getDate();
  dv.setUint32(4, rows.length, true); dv.setUint16(8, hdrLen, true); dv.setUint16(10, recLen, true);
  fields.forEach((f, i) => {
    const o = 32 + i * 32; const nm = enc(f.name.toUpperCase(), 11); nm.forEach((c, k) => buf[o + k] = c === 32 ? 0 : c);
    buf[o + 11] = f.type.charCodeAt(0); buf[o + 16] = f.len; buf[o + 17] = f.dec || 0;
  });
  buf[hdrLen - 1] = 0x0d;
  rows.forEach((r, ri) => {
    let o = hdrLen + ri * recLen; buf[o++] = 32;
    fields.forEach(f => {
      let v = r[f.name];
      let s = f.type === 'N' || f.type === 'F' ? (v !== null && v !== '' && isFinite(v) ? (+v).toFixed(f.dec || 0) : '') : f.type === 'L' ? (v === true ? 'T' : v === false ? 'F' : '?') : f.type === 'D' ? String(v ?? '').replace(/-/g, '').slice(0, 8) : String(v ?? '');
      if (f.type === 'N' || f.type === 'F') s = s.padStart(f.len).slice(-f.len);
      buf.set(enc(s, f.len), o); o += f.len;
    });
  });
  buf[buf.length - 1] = 0x1a;
  return buf;
}
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
// hasil: [{suffix:'_line', files:[{ext:'.shp',base64},...]}]
export function exportSHP(items, layerName = '', userFields = null) {
  const segNo = new Map();
  const groups = { line: [], poly: [], point: [] };
  for (const it of items) {
    const k = segNo.get(it.sn) || 0; segNo.set(it.sn, k + 1);
    const desc = it.pts.find(p => p[3])?.[3] || '';
    if (it.type === 'points' || it.pts.length === 1) {
      it.pts.forEach(p => groups.point.push({ parts: [[p]], attr: userFields ? (it.attr || {}) : { LAYER: layerName, STRING: it.sn, SEGMENT: k + 1, DESC: p[3] || '', Z: +p[2] || 0 } }));
    } else if (it.closed && it.pts.length > 2) {
      let ring = it.pts.map(p => [p[0], p[1], +p[2] || 0]);
      let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (a > 0) ring.reverse(); // cincin luar shapefile searah jarum jam
      ring.push(ring[0]);
      groups.poly.push({ parts: [ring], attr: userFields ? (it.attr || {}) : { LAYER: layerName, STRING: it.sn, SEGMENT: k + 1, DESC: desc, Z: +it.pts[0][2] || 0 } });
    } else {
      groups.line.push({ parts: [it.pts.map(p => [p[0], p[1], +p[2] || 0])], attr: userFields ? (it.attr || {}) : { LAYER: layerName, STRING: it.sn, SEGMENT: k + 1, DESC: desc, Z: +it.pts[0][2] || 0 } });
    }
  }
  const fields = userFields && userFields.length ? userFields.map(f => ({ name: f.name, type: 'DLNF'.includes(f.type) ? f.type : 'C', len: Math.min(254, f.type === 'L' ? 1 : f.type === 'D' ? 8 : f.len || (f.type === 'N' ? 18 : 80)), dec: f.dec || 0 })) : [{ name: 'LAYER', type: 'C', len: 40 }, { name: 'STRING', type: 'N', len: 10 }, { name: 'SEGMENT', type: 'N', len: 10 }, { name: 'DESC', type: 'C', len: 80 }, { name: 'Z', type: 'N', len: 16, dec: 3 }];
  const out = [];
  for (const [key, type, suf] of [['line', 13, '_line'], ['poly', 15, '_poly'], ['point', 11, '_point']]) {
    const recs = groups[key]; if (!recs.length) continue;
    const { shp, shx } = shpBuild(type, recs);
    const dbf = dbfBuild(fields, recs.map(r => r.attr));
    out.push({ suffix: suf, count: recs.length, files: [{ ext: '.shp', base64: b64(shp) }, { ext: '.shx', base64: b64(shx) }, { ext: '.dbf', base64: b64(dbf) }, { ext: '.cpg', text: 'ASCII' }] });
  }
  return out;
}

// ================= BACA SHAPEFILE (.shp + .dbf + .prj) =================
// shp/dbf: Uint8Array. Hasil: { type, features:[{ parts:[[ [x,y,z]... ]], kind:'point'|'line'|'poly', attr }], fields, bbox }
export function parseDBF(u8, encoding = 'utf-8') {
  if (!u8 || u8.length < 32) return { fields: [], rows: [] };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = dv.getUint32(4, true), hlen = dv.getUint16(8, true), rlen = dv.getUint16(10, true);
  const fields = [];
  for (let o = 32; o + 32 <= hlen && u8[o] !== 0x0d; o += 32) {
    let name = ''; for (let k = 0; k < 11 && u8[o + k]; k++) name += String.fromCharCode(u8[o + k]);
    fields.push({ name: name.trim(), type: String.fromCharCode(u8[o + 11]), len: u8[o + 16], dec: u8[o + 17] });
  }
  let dec; try { dec = new TextDecoder(encoding); } catch { dec = new TextDecoder('utf-8'); }
  const rows = [];
  for (let r = 0; r < n; r++) {
    const base = hlen + r * rlen; if (base + rlen > u8.length) break;
    if (u8[base] === 0x2a) { rows.push(null); continue; }   // rekaman terhapus
    let o = base + 1; const row = {};
    for (const f of fields) {
      const raw = dec.decode(u8.subarray(o, o + f.len)).replace(/\0/g, '').trim(); o += f.len;
      row[f.name] = (f.type === 'N' || f.type === 'F') ? (raw === '' || isNaN(+raw) ? null : +raw) : f.type === 'L' ? (/^[YyTt]/.test(raw) ? true : /^[NnFf]/.test(raw) ? false : null) : raw;
    }
    rows.push(row);
  }
  return { fields, rows };
}
export function parseSHP(shp, dbf = null, encoding = 'utf-8') {
  const dv = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  if (shp.length < 100 || dv.getInt32(0, false) !== 9994) throw new Error('Bukan file .shp yang valid');
  const type = dv.getInt32(32, true);
  const bbox = [dv.getFloat64(36, true), dv.getFloat64(44, true), dv.getFloat64(52, true), dv.getFloat64(60, true)];
  const D = parseDBF(dbf, encoding);
  const features = [];
  let o = 100, rec = 0;
  while (o + 8 <= shp.length) {
    const clen = dv.getInt32(o + 4, false) * 2; const c = o + 8; o = c + clen; if (c + 4 > shp.length) break;
    const st = dv.getInt32(c, true); const attr = D.rows[rec++] || {};
    if (st === 0) continue;
    const hasZ = st === 11 || st === 13 || st === 15 || st === 18;
    if (st === 1 || st === 11 || st === 21) { features.push({ kind: 'point', parts: [[[dv.getFloat64(c + 4, true), dv.getFloat64(c + 12, true), st === 11 ? dv.getFloat64(c + 20, true) : 0]]], attr }); continue; }
    if (st === 8 || st === 18 || st === 28) {
      const np = dv.getInt32(c + 36, true); const pts = [];
      for (let k = 0; k < np; k++) pts.push([dv.getFloat64(c + 40 + 16 * k, true), dv.getFloat64(c + 48 + 16 * k, true), 0]);
      if (hasZ) { const zo = c + 40 + 16 * np + 16; for (let k = 0; k < np; k++) pts[k][2] = dv.getFloat64(zo + 8 * k, true); }
      features.push({ kind: 'point', parts: [pts], attr }); continue;
    }
    if (st === 3 || st === 13 || st === 23 || st === 5 || st === 15 || st === 25) {
      const nparts = dv.getInt32(c + 36, true), np = dv.getInt32(c + 40, true);
      const starts = []; for (let k = 0; k < nparts; k++) starts.push(dv.getInt32(c + 44 + 4 * k, true));
      const po = c + 44 + 4 * nparts; const pts = [];
      for (let k = 0; k < np; k++) pts.push([dv.getFloat64(po + 16 * k, true), dv.getFloat64(po + 8 + 16 * k, true), 0]);
      if (hasZ) { const zo = po + 16 * np + 16; if (zo + 8 * np <= c + clen) for (let k = 0; k < np; k++) pts[k][2] = dv.getFloat64(zo + 8 * k, true); }
      const parts = starts.map((s0, k) => pts.slice(s0, k + 1 < nparts ? starts[k + 1] : np));
      features.push({ kind: st === 5 || st === 15 || st === 25 ? 'poly' : 'line', parts, attr });
    }
  }
  return { type, bbox, features, fields: D.fields };
}
// .prj geografis (lintang/bujur) → perlu dikonversi ke UTM
export const prjIsGeographic = (prj) => !!prj && /^\s*GEOGCS/i.test(prj) && !/PROJCS/i.test(prj);
export function prjUtmZone(prj) { const m = /UTM[_ ]zone[_ ](\d{1,2})\s*([NS])?/i.exec(prj || ''); return m ? { zone: +m[1], south: (m[2] || '').toUpperCase() === 'S' } : null; }
// fitur shapefile → item MineGeo
// o: { snField|null, snConst, descField|null, zMode:'geom'|'field'|'const', zField, zConst, toXY:(x,y)=>[x,y] }
export function shpToItems(res, o = {}) {
  const items = []; const snMap = new Map(); let nextSn = 1;
  // atribut ikut disimpan per objek (tabel atribut). Titik bertabel tetap 1 objek per fitur (≤ 20.000 titik).
  const nPt = res.features.filter(f => f.kind === 'point').length;
  const keepAttr = (res.fields || []).length > 0 && o.keepAttr !== false;
  const groupPts = !keepAttr || nPt > 20000;
  const snOf = (a) => {
    if (!o.snField) return o.snConst || 1;
    const v = a[o.snField];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v === Math.round(v) && v < 32000) return v;
    const k = String(v ?? ''); if (!snMap.has(k)) snMap.set(k, nextSn++); return snMap.get(k);
  };
  for (const f of res.features) {
    const a = f.attr || {};
    const sn = snOf(a);
    const desc = o.descField ? String(a[o.descField] ?? '').slice(0, 120) : '';
    const zf = o.zMode === 'field' ? +a[o.zField] : o.zMode === 'const' ? +o.zConst : null;
    const P = (p) => { const xy = o.toXY ? o.toXY(p[0], p[1]) : [p[0], p[1]]; const z = zf !== null && Number.isFinite(zf) ? zf : (Number.isFinite(p[2]) && Math.abs(p[2]) < 1e30 ? p[2] : 0); return [xy[0], xy[1], z, '']; };
    const attr = keepAttr ? { ...a } : null;
    if (f.kind === 'point') { for (const part of f.parts) for (const p of part) { const q = P(p); q[3] = desc; items.push({ type: 'points', sn, closed: false, pts: [q], attr }); } continue; }
    for (const part of f.parts) {
      let pts = part.map(P);
      let closed = false;
      if (f.kind === 'poly' && pts.length > 2) { const A = pts[0], B = pts[pts.length - 1]; if (Math.abs(A[0] - B[0]) < 1e-9 && Math.abs(A[1] - B[1]) < 1e-9) pts.pop(); closed = pts.length > 2; }
      if (pts.length < 2) continue;
      if (desc) pts[0][3] = desc;
      items.push({ type: 'line', sn, closed, pts, ...(attr ? { attr } : {}) });
    }
  }
  // titik mandiri dikelompokkan per nomor string
  const out = [], grp = new Map();
  for (const it of items) { if (it.type !== 'points' || !groupPts) { if (it.type === 'points' && !it.attr) delete it.attr; out.push(it); continue; } let g = grp.get(it.sn); if (!g) { g = { type: 'points', sn: it.sn, closed: false, pts: [] }; grp.set(it.sn, g); out.push(g); } g.pts.push(it.pts[0]); }
  const fields = keepAttr ? (res.fields || []).map(f => ({ name: f.name, type: 'CNLDF'.includes(f.type) ? f.type : 'C', len: f.len || (f.type === 'N' || f.type === 'F' ? 18 : 40), dec: f.dec || 0 })) : null;   // tipe & ukuran kolom asli dipertahankan
  if (groupPts && keepAttr && nPt) out.forEach(it => { if (it.type === 'points') delete it.attr; });
  return { items: out, snMap, fields };
}

// ================= GeoJSON (koordinat proyeksi apa adanya) =================
export function exportGeoJSON(items, layerName = '') {
  const segNo = new Map();
  const features = items.map(it => {
    const k = (segNo.get(it.sn) || 0) + 1; segNo.set(it.sn, k);
    const c = it.pts.map(p => [p[0], p[1], +p[2] || 0]);
    const props = { layer: layerName, string: it.sn, segment: k, desc: it.pts.find(p => p[3])?.[3] || '' };
    let geometry;
    if (it.type === 'points' || c.length === 1) geometry = c.length === 1 ? { type: 'Point', coordinates: c[0] } : { type: 'MultiPoint', coordinates: c };
    else if (it.closed && c.length > 2) geometry = { type: 'Polygon', coordinates: [[...c, c[0]]] };
    else geometry = { type: 'LineString', coordinates: c };
    return { type: 'Feature', properties: props, geometry };
  });
  return JSON.stringify({ type: 'FeatureCollection', name: layerName, features });
}

// ================= DTM SURPAC (.dtm + .str) =================
// Spesifikasi: header "<nama>.str,", baris "0, 0.000, 0.000, 0.000, END", OBJECT, TRISOLATION,
// record segitiga "no, v1, v2, v3, n1, n2, n3," (v = nomor record titik di .str, n = tetangga:
// n1 berhadapan v3 (sisi v1-v2), n2 berhadapan v1 (sisi v2-v3), n3 berhadapan v2 (sisi v3-v1)), END.
// Nomor titik .str dihitung dari record pertama setelah 2 baris header, record pemisah (0) ikut dihitung.
// strings (opsional): string sumber DTM [{ sn, closed, pts:[[x,y,z,desc]] }]. Bila ada, file .str berisi string
// asli (nomor string, urutan vertex, deskripsi, polygon tertutup) seperti Surpac, dan segitiga merujuk nomor
// record titik string itu. Titik DTM yang tidak ada di string (mis. titik potong) ditambahkan sebagai titik
// mandiri string 32000. Tanpa strings: tiap titik DTM = 1 segmen titik (cara lama).
export function exportSurpacDTM(dtm, strName, title = 'MineGeo DTM', strings = null) {
  const f = (v) => (+v).toFixed(3);
  const d = new Date();
  const ds = `${String(d.getDate()).padStart(2, '0')}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}-${String(d.getFullYear()).slice(2)}`;
  const str = [`${title.replace(/,/g, ' ')},${ds},,MineGeo DTM`, '0,           0.000,           0.000,           0.000,           0.000,           0.000,           0.000'];
  // nomor record = urutan baris setelah baris sumbu (record pemisah ikut dihitung)
  const rec = new Array(dtm.pts.length);
  if (strings && strings.length) {
    const key = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round((+z || 0) * 1000)}`;
    const byKey = new Map(); dtm.pts.forEach((p, i) => { const k = key(p[0], p[1], p[2]); const a = byKey.get(k); if (a) a.push(i); else byKey.set(k, [i]); });
    let r = 0;
    const desc = (p) => p[3] ? String(p[3]).replace(/[\r\n]/g, ' ') : '';
    for (const s of strings) {
      const sn = Math.max(1, Math.min(32000, s.sn | 0 || 1));
      const pts = s.closed && s.pts.length > 2 ? [...s.pts, s.pts[0]] : s.pts;
      if (s.type === 'points' && pts.length > 1) {
        // titik mandiri: tiap titik segmen sendiri (perilaku Surpac untuk spot height)
        for (const p of pts) { r++; str.push(`${sn}, ${f(p[1])}, ${f(p[0])}, ${f(p[2])}, ${desc(p)}`); const a = byKey.get(key(p[0], p[1], p[2])); if (a) a.forEach(i => { if (rec[i] === undefined) rec[i] = r; }); r++; str.push('0, 0.000, 0.000, 0.000,'); }
        continue;
      }
      for (const p of pts) { r++; str.push(`${sn}, ${f(p[1])}, ${f(p[0])}, ${f(p[2])}, ${desc(p)}`); const a = byKey.get(key(p[0], p[1], p[2])); if (a) a.forEach(i => { if (rec[i] === undefined) rec[i] = r; }); }
      r++; str.push('0, 0.000, 0.000, 0.000,');
    }
    dtm.pts.forEach((p, i) => { if (rec[i] !== undefined) return; r++; str.push(`32000, ${f(p[1])}, ${f(p[0])}, ${f(p[2])}, DTM`); rec[i] = r; r++; str.push('0, 0.000, 0.000, 0.000,'); });
  } else {
    // tiap titik = 1 segmen titik tunggal (record titik + record pemisah) -> nomor titik k = 2k+1
    dtm.pts.forEach((p, i) => { str.push(`1, ${f(p[1])}, ${f(p[0])}, ${f(p[2])},`); str.push('0, 0.000, 0.000, 0.000,'); rec[i] = 2 * i + 1; });
  }
  str.push('0, 0.000, 0.000, 0.000, END');
  // tetangga
  const T = dtm.tris, nT = T.length / 3;
  const edge = new Map();
  const key = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) {
    const a = T[3 * t + e], b = T[3 * t + (e + 1) % 3], k = key(a, b);
    const l = edge.get(k); if (l) l.push(t); else edge.set(k, [t]);
  }
  const nb = (t, a, b) => { const l = edge.get(key(a, b)); if (!l) return 0; const o = l.find(x => x !== t); return o === undefined ? 0 : o + 1; };
  const out = [`${strName},`, '0, 0.000, 0.000, 0.000, END', 'OBJECT, 1,', 'TRISOLATION, 1, neighbours=yes,validated=true,closed=no'];
  for (let t = 0; t < nT; t++) {
    let a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2];
    // orientasi berlawanan jarum jam dilihat dari atas
    const A = dtm.pts[a], B = dtm.pts[b], C = dtm.pts[c];
    if ((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) < 0) { const tmp = b; b = c; c = tmp; }
    out.push(`${t + 1}, ${rec[a]}, ${rec[b]}, ${rec[c]}, ${nb(t, a, b)}, ${nb(t, b, c)}, ${nb(t, c, a)},`);
  }
  out.push('END');
  return { str: str.join('\r\n') + '\r\n', dtm: out.join('\r\n') + '\r\n' };
}
// baca pasangan .str + .dtm Surpac -> {pts, tris, strName}
export function parseSurpacDTM(strText, dtmText) {
  if (strText.includes('\0') || dtmText.includes('\0')) throw new Error(SB.MSG);
  const lines = strText.split(/\r?\n/);
  const rec = [null]; // index = nomor record (mulai 1)
  for (let i = 2; i < lines.length; i++) {
    const s = lines[i].trim(); if (!s) continue;
    const parts = s.split(',');
    const sn = parseInt(parts[0], 10);
    if (sn === 0 && /END/i.test(parts.slice(4).join(','))) break;
    if (sn === 0) { rec.push(null); continue; }
    rec.push([num(parts[2]), num(parts[1]), num(parts[3])]);
  }
  const dl = dtmText.split(/\r?\n/);
  const strName = (dl[0] || '').split(',')[0].trim();
  const map = new Map(); const pts = []; const tris = [];
  const vid = (r) => { if (map.has(r)) return map.get(r); const p = rec[r]; if (!p || !isFinite(p[0])) return -1; map.set(r, pts.length); pts.push(p); return pts.length - 1; };
  let inTri = false;
  for (let i = 1; i < dl.length; i++) {
    const s = dl[i].trim(); if (!s) continue;
    if (/^TRISOLATION/i.test(s)) { inTri = true; continue; }
    if (/^OBJECT/i.test(s)) continue;
    if (/^END$/i.test(s)) { inTri = false; continue; }
    if (!inTri) continue;
    const f = s.split(',').map(x => parseInt(x, 10));
    if (f.length < 4 || !isFinite(f[1])) continue;
    const a = vid(f[1]), b = vid(f[2]), c = vid(f[3]);
    if (a < 0 || b < 0 || c < 0 || a === b || b === c || a === c) continue;
    tris.push(a, b, c);
  }
  return { pts, tris, strName };
}

// ================= UTM -> lintang/bujur (WGS84) =================
export function utmToLatLon(x, y, zone, south) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const X = x - 500000, Y = south ? y - 10000000 : y;
  const M = Y / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), T1 = Math.tan(p1) ** 2, C1 = ep2 * Math.cos(p1) ** 2;
  const R1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(p1) ** 2, 1.5), D = X / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
  return [lat * 180 / Math.PI, lon * 180 / Math.PI];
}
