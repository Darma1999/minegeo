// MineGeo - impor/ekspor: Surpac STR, DXF, CSV/TXT
// Model data:
//   entity: { type:'line'|'points', sn, closed, pts:[[x,y,z,desc]] }
//   hasil impor: { layers:[{name, items:[entity]}], dtms:[{name, pts, tris}] }

const num = (s) => { const v = parseFloat(String(s).trim()); return isFinite(v) ? v : NaN; };

// ================= Surpac STR =================
export function parseSTR(text, name = 'STR') {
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
        if (cur.length > 3 && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6) {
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
    const x = num(r[opt.cx]), y = num(r[opt.cy]);
    const z = opt.cz >= 0 ? num(r[opt.cz]) : 0;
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
