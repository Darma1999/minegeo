// MineGeo - konversi gambar CAD (DWG / DXF yang dibaca LibreDWG) menjadi layer string & DTM MineGeo.
// Fungsi murni (tanpa DOM) sehingga bisa diuji dengan file DWG sungguhan di tests/accuracy.mjs.

// opsi:
//  split    : true = satu layer MineGeo per layer CAD, false = semua dalam satu layer
//  snMode   : 'layer' (nomor string per layer CAD 1,2,3…) | 'color' (indeks warna ACI) | 'one' (semua 1)
//  segs     : segmen per lingkaran penuh untuk busur / lingkaran / elips / spline
//  blocks   : 'point' (titik di posisi blok, nama + atribut sbg deskripsi) | 'explode' | 'skip'
//  text     : 'skip' | 'desc' (titik + teks sbg deskripsi) | 'elev' (teks angka → titik ber-Z)
//  faces    : true = 3DFACE dikumpulkan menjadi DTM per layer
//  layers   : daftar nama layer CAD yang diimpor (kosong = semua)
export const CAD_DEFAULTS = { split: true, snMode: 'layer', segs: 72, blocks: 'point', text: 'desc', faces: true, hatch: 'line', attrs: true, layers: null };

export function cadSummary(db) {
  const ms = modelSpace(db);
  const count = new Map();
  for (const e of db.entities) { if (!inModel(e, ms)) continue; const k = e.layer || '0'; const c = count.get(k) || { n: 0, types: {} }; c.n++; c.types[e.type] = (c.types[e.type] || 0) + 1; count.set(k, c); }
  return { layers: [...count.entries()].map(([name, c]) => ({ name, n: c.n, types: c.types })).sort((a, b) => a.name.localeCompare(b.name)), total: [...count.values()].reduce((a, c) => a + c.n, 0) };
}
function modelSpace(db) {
  const b = (db.blocks || []).find(x => /^\*model_space$/i.test(x.name || ''));
  return b ? b.handle : null;
}
const inModel = (e, ms) => !ms || !e.ownerBlockRecordSoftId || e.ownerBlockRecordSoftId === ms;

// ---------- geometri ----------
const P = (p, z = 0) => [p.x, p.y, p.z ?? z];
// sistem koordinat objek (OCS) → dunia, algoritma sumbu sembarang AutoCAD
function ocs(ext) {
  if (!ext || (Math.abs(ext.x) < 1e-12 && Math.abs(ext.y) < 1e-12 && ext.z >= 0) || (!ext.x && !ext.y && !ext.z)) return null;
  const N = norm3([ext.x, ext.y, ext.z]);
  const Ax = Math.abs(N[0]) < 1 / 64 && Math.abs(N[1]) < 1 / 64 ? norm3(cross([0, 1, 0], N)) : norm3(cross([0, 0, 1], N));
  const Ay = norm3(cross(N, Ax));
  return (p) => [Ax[0] * p[0] + Ay[0] * p[1] + N[0] * p[2], Ax[1] * p[0] + Ay[1] * p[1] + N[1] * p[2], Ax[2] * p[0] + Ay[2] * p[1] + N[2] * p[2]];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
function arcPoints(c, r, a0, a1, segs, z) {
  let d = a1 - a0; while (d <= 1e-12) d += 2 * Math.PI;
  const n = Math.max(2, Math.ceil(d / (2 * Math.PI) * segs));
  const out = []; for (let i = 0; i <= n; i++) { const t = a0 + d * i / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), z]); }
  return out;
}
// segmen ber-bulge pada LWPOLYLINE → titik-titik busur
function bulgePts(a, b, bulge, segs) {
  const th = 4 * Math.atan(bulge); const ch = Math.hypot(b[0] - a[0], b[1] - a[1]); if (ch < 1e-12) return [];
  const r = ch / (2 * Math.sin(Math.abs(th) / 2));
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const h = Math.sqrt(Math.max(0, r * r - ch * ch / 4)) * Math.sign(bulge) * (Math.abs(th) > Math.PI ? -1 : 1);
  const ux = -(b[1] - a[1]) / ch, uy = (b[0] - a[0]) / ch;
  const c = [mx + ux * h, my + uy * h];
  const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const n = Math.max(2, Math.ceil(Math.abs(th) / (2 * Math.PI) * segs));
  const out = []; for (let i = 1; i < n; i++) { const t = a0 + th * i / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), a[2]]); }
  return out;
}
// spline: titik fit bila ada, selain itu kurva B-spline dari titik kontrol & knot
function splinePts(e, segs) {
  if (e.fitPoints && e.fitPoints.length >= 2) return e.fitPoints.map(p => P(p));
  const cp = (e.controlPoints || []).map(p => P(p)); const k = e.knots || []; const deg = e.degree || 3;
  if (cp.length < 2) return cp;
  if (k.length !== cp.length + deg + 1) return cp;
  const n = Math.max(cp.length * 8, segs); const out = [];
  const lo = k[deg], hi = k[cp.length];
  for (let s = 0; s <= n; s++) {
    const t = lo + (hi - lo) * s / n;
    let i = deg; while (i < cp.length - 1 && t >= k[i + 1]) i++;
    const d = []; for (let j = 0; j <= deg; j++) d.push(cp[i - deg + j].slice());
    const w = (e.weights && e.weights.length === cp.length) ? e.weights.slice(i - deg, i + 1) : null;
    if (w) for (let j = 0; j <= deg; j++) { d[j] = [d[j][0] * w[j], d[j][1] * w[j], d[j][2] * w[j], w[j]]; }
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
      const a = (t - k[i - deg + j]) / ((k[i + 1 + j - r] - k[i - deg + j]) || 1);
      d[j] = d[j].map((v, q) => (1 - a) * d[j - 1][q] + a * v);
    }
    out.push(w ? [d[deg][0] / d[deg][3], d[deg][1] / d[deg][3], d[deg][2] / d[deg][3]] : d[deg]);
  }
  return out;
}
const num = (s) => { const m = /^[\s+]*([-+]?\d+(?:[.,]\d+)?)\s*(m|mdpl|rl)?\s*$/i.exec(String(s).replace(/\\[A-Za-z][^;]*;|[{}]/g, '').trim()); return m ? parseFloat(m[1].replace(',', '.')) : null; };
// teks CAD: kode MTEXT (\P baris baru, \f font;, \H tinggi; …), Unicode \U+XXXX (AutoCAD / ArcGIS / QGIS) & %%d %%p %%c
const cleanText = (s) => String(s || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\M\+[0-9A-Fa-f]{5}/g, '')
  .replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%%/g, '%').replace(/%%[uUoOkK]/g, '')
  .replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/\\[LlOoKkNn~]/g, '').replace(/\\([\\{}])/g, '$1').replace(/(^|[^\\])[{}]/g, '$1').replace(/\s+/g, ' ').trim();
// nama layer: hanya Unicode \U+XXXX & %%c/%%d/%%p (tanpa membuang kode MTEXT)
const decName = (s) => String(s ?? '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø');
// atribut dari XDATA (mis. ArcGIS "Export To CAD": 1001 nama aplikasi, lalu 1000 nama kolom / nilai).
// Pola nama–nilai berselang → { NAMA: nilai }; selain itu → { APP_1, APP_2, … }
export function xdataAttr(xd) {
  const out = {};
  const list = Array.isArray(xd) ? xd : xd ? [xd] : [];
  for (const g of list) {
    const app = String(g.appName || 'XDATA').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 10);
    const vals = []; const walk = (a) => { for (const v of a || []) { if (Array.isArray(v.value)) walk(v.value); else if (typeof v.value === 'string' || typeof v.value === 'number') vals.push(v.value); } }; walk(g.value);
    if (!vals.length) continue;
    const pairs = vals.length % 2 === 0 && vals.every((v, i) => i % 2 || (typeof v === 'string' && /^[A-Za-z_][\w ]{0,30}$/.test(v)));
    if (pairs) for (let i = 0; i < vals.length; i += 2) out[String(vals[i]).trim().replace(/\s+/g, '_').slice(0, 10)] = vals[i + 1];
    else vals.forEach((v, i) => { out[`${app.slice(0, 7)}_${i + 1}`] = v; });
  }
  return out;
}

// transformasi sisipan blok (skala, rotasi, posisi; basis blok)
function insertXf(ins, base) {
  const sx = ins.xScale ?? 1, sy = ins.yScale ?? 1, sz = ins.zScale ?? 1, r = ins.rotation || 0;
  const c = Math.cos(r), s = Math.sin(r); const bp = base ? [base.x || 0, base.y || 0, base.z || 0] : [0, 0, 0];
  const ip = [ins.insertionPoint?.x || 0, ins.insertionPoint?.y || 0, ins.insertionPoint?.z || 0];
  return (p) => { const x = (p[0] - bp[0]) * sx, y = (p[1] - bp[1]) * sy, z = (p[2] - bp[2]) * sz; return [ip[0] + x * c - y * s, ip[1] + x * s + y * c, ip[2] + z]; };
}

// entity → daftar geometri [{kind:'line'|'point'|'face', pts, closed, desc}]
function geomOf(e, o, blocks, depth = 0) {
  const segs = Math.max(8, o.segs | 0 || 72);
  const toW = ocs(e.extrusionDirection);
  const W = (p) => (toW ? toW(p) : p);
  switch (e.type) {
    case 'LINE': return [{ kind: 'line', pts: [P(e.startPoint), P(e.endPoint)] }];
    case 'POINT': return [{ kind: 'point', pts: [P(e.position)] }];
    case 'LWPOLYLINE': {
      const z = e.elevation || 0; const V = e.vertices || []; if (!V.length) return [];
      const closed = !!(e.flag & 512);   // LWPOLYLINE (DWG / LibreDWG): bit 512 = tertutup
      const out = [];
      for (let i = 0; i < V.length; i++) {
        const a = [V[i].x, V[i].y, z]; out.push(a);
        const j = i + 1 < V.length ? i + 1 : (closed ? 0 : -1);
        if (j >= 0 && V[i].bulge) out.push(...bulgePts(a, [V[j].x, V[j].y, z], V[i].bulge, segs));
      }
      return [{ kind: 'line', pts: out.map(W), closed }];
    }
    case 'POLYLINE2D': case 'POLYLINE3D': case 'POLYLINE': {
      const V = (e.vertices || []).filter(v => !(v.flag & 16));   // lewati titik kontrol spline
      if (!V.length) return [];
      const closed = !!(e.flag & 1);
      const z = e.elevation ?? 0;
      const out = [];
      for (let i = 0; i < V.length; i++) {
        const a = [V[i].x, V[i].y, e.type === 'POLYLINE3D' ? (V[i].z ?? 0) : (V[i].z || z)]; out.push(a);
        const j = i + 1 < V.length ? i + 1 : (closed ? 0 : -1);
        if (j >= 0 && V[i].bulge && e.type !== 'POLYLINE3D') out.push(...bulgePts(a, [V[j].x, V[j].y, a[2]], V[i].bulge, segs));
      }
      return [{ kind: 'line', pts: e.type === 'POLYLINE3D' ? out : out.map(W), closed }];
    }
    case 'HATCH': {
      // arsiran / isian polygon (QGIS & GDAL menulis polygon sebagai HATCH): tiap jalur batas → garis tertutup
      if (o.hatch === 'skip') return [];
      const z = e.elevationPoint?.z ?? e.elevation ?? 0; const out = [];
      for (const bp of e.boundaryPaths || []) {
        const q = [];
        if (bp.vertices) {
          const V = bp.vertices; if (!V.length) continue;
          for (let i = 0; i < V.length; i++) { const a = [V[i].x, V[i].y, z]; q.push(a); const j = i + 1 < V.length ? i + 1 : 0; if (V[i].bulge) q.push(...bulgePts(a, [V[j].x, V[j].y, z], V[i].bulge, segs)); }
        } else for (const ed of bp.edges || []) {
          const add = (pts) => { for (const p of pts) { const l = q[q.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-9) q.push(p); } };
          if (ed.type === 1) add([[ed.start.x, ed.start.y, z], [ed.end.x, ed.end.y, z]]);
          else if (ed.type === 2) { const ccw = ed.isCCW !== false, a0 = ed.startAngle || 0, a1 = ed.endAngle || 0; let pts = arcPoints([ed.center.x, ed.center.y, z], ed.radius, a0, a1, segs, z); if (!ccw) pts = pts.map(p => [ed.center.x + (p[0] - ed.center.x), ed.center.y - (p[1] - ed.center.y), z]); add(pts); }
          else if (ed.type === 3) { const M = ed.end, a = Math.hypot(M.x, M.y), b = a * (ed.lengthOfMinorAxis || 1), rot = Math.atan2(M.y, M.x); let t0 = ed.startAngle || 0, t1 = ed.endAngle ?? 2 * Math.PI, d = t1 - t0; while (d <= 1e-12) d += 2 * Math.PI; const n = Math.max(8, Math.ceil(d / (2 * Math.PI) * segs)), sg = ed.isCCW === false ? -1 : 1, pts = []; for (let i = 0; i <= n; i++) { const t = sg * (t0 + d * i / n), x = a * Math.cos(t), y = b * Math.sin(t); pts.push([ed.center.x + x * Math.cos(rot) - y * Math.sin(rot), ed.center.y + x * Math.sin(rot) + y * Math.cos(rot), z]); } add(pts); }
          else if (ed.type === 4) { const sp = splinePts({ degree: ed.degree, knots: ed.knots || [], controlPoints: (ed.controlPoints || []).map(p => ({ x: p.x, y: p.y, z })), fitPoints: (ed.fitDatum || []).map(p => ({ x: p.x, y: p.y, z })), weights: (ed.controlPoints || []).map(p => p.weight ?? 1) }, segs); add(sp.length ? sp.map(p => [p[0], p[1], z]) : (ed.controlPoints || []).map(p => [p.x, p.y, z])); }
        }
        if (q.length > 2) out.push({ kind: 'line', pts: q.map(W), closed: true });
      }
      return out;
    }
    case 'CIRCLE': { const c = P(e.center); const pts = arcPoints(c, e.radius, 0, 2 * Math.PI, segs, c[2]); pts.pop(); return [{ kind: 'line', pts: pts.map(W), closed: true }]; }
    case 'ARC': { const c = P(e.center); return [{ kind: 'line', pts: arcPoints(c, e.radius, e.startAngle || 0, e.endAngle || 0, segs, c[2]).map(W) }]; }
    case 'ELLIPSE': {
      const c = P(e.center), M = e.majorAxisEndPoint || { x: 1, y: 0 }; const a = Math.hypot(M.x, M.y), b = a * (e.axisRatio || 1), rot = Math.atan2(M.y, M.x);
      let t0 = e.startAngle || 0, t1 = e.endAngle ?? 2 * Math.PI; let d = t1 - t0; while (d <= 1e-12) d += 2 * Math.PI;
      const full = Math.abs(d - 2 * Math.PI) < 1e-6;
      const n = Math.max(8, Math.ceil(d / (2 * Math.PI) * segs)); const pts = [];
      for (let i = 0; i <= n; i++) { const t = t0 + d * i / n; const x = a * Math.cos(t), y = b * Math.sin(t); pts.push([c[0] + x * Math.cos(rot) - y * Math.sin(rot), c[1] + x * Math.sin(rot) + y * Math.cos(rot), c[2]]); }
      if (full) pts.pop();
      return [{ kind: 'line', pts, closed: full }];
    }
    case 'SPLINE': { const pts = splinePts(e, segs); return pts.length >= 2 ? [{ kind: 'line', pts, closed: !!(e.flag & 1) }] : []; }
    case '3DFACE': case 'SOLID': case 'TRACE': {
      const c = [e.corner1, e.corner2, e.corner3, e.corner4].filter(Boolean).map(p => P(p));
      return o.faces && e.type === '3DFACE' ? [{ kind: 'face', pts: c }] : [{ kind: 'line', pts: c, closed: true }];
    }
    case 'TEXT': case 'MTEXT': case 'ATTRIB': {
      if (o.text === 'skip') return [];
      const t = e.type === 'ATTRIB' ? e.text : e; const s = cleanText(t?.text);
      const ip = t?.insertionPoint || t?.startPoint; if (!ip || !s) return [];
      const p = W([ip.x, ip.y, ip.z ?? t.elevation ?? 0]);
      if (o.text === 'elev') { const v = num(s); if (v === null) return []; return [{ kind: 'point', pts: [[p[0], p[1], v]], desc: s, elev: true }]; }
      return [{ kind: 'point', pts: [p], desc: s.slice(0, 120) }];
    }
    case 'INSERT': {
      if (o.blocks === 'skip') return [];
      const ip = P(e.insertionPoint || { x: 0, y: 0, z: 0 });
      const att = (e.attribs || []).map(a => cleanText(a.text?.text)).filter(Boolean);
      if (o.blocks === 'point' || depth > 4) {
        const nv = att.map(num).find(v => v !== null);
        return [{ kind: 'point', pts: [o.text === 'elev' && nv !== undefined && nv !== null ? [ip[0], ip[1], nv] : ip], desc: [e.name, ...att].join(' ').slice(0, 120) }];
      }
      const blk = blocks.get(e.name); if (!blk) return [];
      const xf = insertXf(e, blk.basePoint);
      const out = [];
      for (const be of blk.entities || []) for (const g of geomOf(be, o, blocks, depth + 1)) out.push({ ...g, pts: g.pts.map(xf) });
      return out;
    }
    default: return [];
  }
}

export function cadToLayers(db, name, opts = {}) {
  const o = { ...CAD_DEFAULTS, ...opts };
  const ms = modelSpace(db);
  const blocks = new Map((db.blocks || []).map(b => [b.name, b]));
  const layerColor = new Map((db.layers || []).map(l => [l.name, l.colorIndex]));
  const want = o.layers && o.layers.length ? new Set(o.layers) : null;
  const order = [];
  const byLayer = new Map();   // nama layer CAD → { items, faces }
  const stats = { lines: 0, points: 0, faces: 0, skipped: {} };
  const snOfLayer = new Map();
  for (const e of db.entities) {
    if (!inModel(e, ms)) continue;
    const ln = e.layer || '0';
    if (want && !want.has(ln)) continue;
    if (e.isVisible === false || e.isInPaperSpace) continue;
    let gs; try { gs = geomOf(e, o, blocks); } catch { gs = []; }
    if (!gs.length) { stats.skipped[e.type] = (stats.skipped[e.type] || 0) + 1; continue; }
    if (!byLayer.has(ln)) { byLayer.set(ln, { items: [], faces: [] }); order.push(ln); snOfLayer.set(ln, order.length); }
    const L = byLayer.get(ln);
    const aci = e.colorIndex && e.colorIndex > 0 && e.colorIndex < 256 ? e.colorIndex : (layerColor.get(ln) || 7);
    const sn = o.snMode === 'color' ? Math.abs(aci) : o.snMode === 'one' ? 1 : snOfLayer.get(ln);
    // atribut objek: XDATA (ArcGIS) + atribut blok (ATTRIB: TAG = nilai)
    let attr = o.attrs === false ? null : { ...xdataAttr(e.xdata), ...Object.fromEntries((e.type === 'INSERT' ? e.attribs || [] : []).filter(a => a.tag).map(a => [String(a.tag).slice(0, 10), cleanText(a.text?.text)])) };
    if (attr) for (const k of Object.keys(attr)) if (typeof attr[k] === 'string' && attr[k] !== '' && /^[-+]?\d+(\.\d+)?$/.test(attr[k].trim())) attr[k] = +attr[k];
    if (attr && !Object.keys(attr).length) attr = null;
    for (const g of gs) {
      const pts = g.pts.filter(p => p.every(Number.isFinite));
      if (g.kind === 'face') { if (pts.length >= 3) { L.faces.push(pts); stats.faces++; } continue; }
      if (g.kind === 'point') { for (const p of pts) L.items.push({ type: 'points', sn, closed: false, pts: [[p[0], p[1], p[2] || 0, g.desc || '']], ...(attr ? { attr: { ...attr } } : {}) }); stats.points += pts.length; continue; }
      // garis: buang titik berurutan yang sama
      const q = []; for (const p of pts) { const l = q[q.length - 1]; if (!l || Math.abs(l[0] - p[0]) > 1e-9 || Math.abs(l[1] - p[1]) > 1e-9 || Math.abs(l[2] - p[2]) > 1e-9) q.push(p); }
      let closed = !!g.closed;
      if (q.length > 2 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 1e-9 && Math.abs(q[0][2] - q[q.length - 1][2]) < 1e-9) { q.pop(); closed = true; }
      if (q.length < 2) continue;
      L.items.push({ type: 'line', sn, closed: closed && q.length > 2, pts: q.map(p => [p[0], p[1], p[2] || 0, '']), ...(attr ? { attr: { ...attr } } : {}) });
      stats.lines++;
    }
  }
  // gabung titik mandiri per nomor string (seperti impor STR)
  const pack = (items) => {
    const pts = new Map(); const out = [];
    for (const it of items) { if (it.type !== 'points' || it.attr) { out.push(it); continue; } let g = pts.get(it.sn); if (!g) { g = { type: 'points', sn: it.sn, closed: false, pts: [] }; pts.set(it.sn, g); out.push(g); } g.pts.push(it.pts[0]); }
    return out;
  };
  const layers = [], dtms = [];
  if (o.split) for (const ln of order) { const L = byLayer.get(ln); if (L.items.length) layers.push({ name: `${name} : ${ln}`, items: pack(L.items), cadLayer: ln }); }
  else { const all = []; for (const ln of order) for (const it of byLayer.get(ln).items) all.push(it); if (all.length) layers.push({ name, items: pack(all) }); }
  for (const ln of order) {
    const F = byLayer.get(ln).faces; if (!F.length) continue;
    // titik bersama digabung (toleransi 1 mm) → TIN
    const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;
    const idx = new Map(), pts = [], tris = [];
    const id = (p) => { const k = key(p); let i = idx.get(k); if (i === undefined) { i = pts.length; idx.set(k, i); pts.push([p[0], p[1], p[2]]); } return i; };
    for (const f of F) {
      const a = id(f[0]), b = id(f[1]), c = id(f[2]);
      if (a !== b && b !== c && a !== c) tris.push(a, b, c);
      if (f[3]) { const d = id(f[3]); if (d !== c && d !== a && d !== b) tris.push(a, c, d); }
    }
    if (tris.length) dtms.push({ name: `${name} : ${ln} (3DFACE)`, pts, tris });
  }
  return { layers, dtms, stats };
}

// ---------- DXF → struktur entitas yang sama dengan hasil LibreDWG ----------
// (DXF dibaca sendiri agar DXF sederhana tanpa HEADER/TABLES pun terbaca; sudut DXF dalam derajat → radian)
export function dxfToDb(text) {
  const L = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const pairs = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { i--; continue; } pairs.push([c, L[i + 1].replace(/\s+$/, '')]); }
  const db = { layers: [], blocks: [{ name: '*Model_Space', handle: 'MS', entities: [] }], entities: [] };
  const rad = (d) => (+d || 0) * Math.PI / 180;
  let i = 0, section = null, block = null;
  const read = () => { const rec = { type: pairs[i][1], g: [] }; i++; while (i < pairs.length && pairs[i][0] !== 0) { rec.g.push(pairs[i]); i++; } return rec; };
  const one = (rec, c, d) => { const p = rec.g.find(x => x[0] === c); return p ? p[1] : d; };
  const numv = (rec, c, d = 0) => { const v = one(rec, c, null); return v === null ? d : parseFloat(v); };
  const pt = (rec, b) => ({ x: numv(rec, 10 + b), y: numv(rec, 20 + b), z: numv(rec, 30 + b) });
  // XDATA: 1001 nama aplikasi, lalu kode ≥ 1000 (bentuk sama dengan LibreDWG: { appName, value: [{ code, value }] })
  const xdata = (rec) => { const out = []; let g = null; for (const [k, v] of rec.g) { if (k === 1001) { g = { appName: v, value: [] }; out.push(g); } else if (g && k >= 1000 && k !== 1002) g.value.push({ code: k, value: (k >= 1010 && k < 1060) || (k >= 1070 && k <= 1071) ? parseFloat(v) : v }); } return out.length ? out : undefined; };
  const common = (rec) => ({ xdata: xdata(rec), isInPaperSpace: one(rec, 67, '0').trim() === '1', layer: decName(one(rec, 8, '0')), colorIndex: parseInt(one(rec, 62, '256'), 10), extrusionDirection: { x: numv(rec, 210, 0), y: numv(rec, 220, 0), z: numv(rec, 230, 1) }, ownerBlockRecordSoftId: block ? block.handle : 'MS' });
  const push = (e) => { if (!e) return; if (block) block.entities.push(e); else if (section === 'ENTITIES') db.entities.push(e); };
  // HATCH: jalur batas polyline (bulge) atau tepi (garis, busur, elips, spline); sudut busur → radian
  const hatch = (rec, c) => {
    const G = rec.g; let k = G.findIndex(x => x[0] === 91); if (k < 0) return null;
    const z = numv(rec, 30, 0); const nP = parseInt(G[k][1], 10); k++;
    const at = (code) => (k < G.length && G[k][0] === code ? G[k++][1] : null);
    const skipTo = (code) => { while (k < G.length && G[k][0] !== code) k++; };
    const paths = [];
    for (let p = 0; p < nP && k < G.length; p++) {
      skipTo(92); const fl = parseInt(at(92), 10) || 0;
      if (fl & 2) {
        const hb = +(at(72) || 0); at(73); const nv = parseInt(at(93), 10) || 0; const V = [];
        for (let j = 0; j < nv && k < G.length; j++) { const x = +at(10), y = +at(20); const b = hb ? +(at(42) || 0) : 0; V.push({ x, y, bulge: b }); }
        paths.push({ boundaryPathTypeFlag: fl, vertices: V });
      } else {
        const ne = parseInt(at(93), 10) || 0; const E = [];
        for (let j = 0; j < ne && k < G.length; j++) {
          skipTo(72); const t = parseInt(at(72), 10);
          if (t === 1) E.push({ type: 1, start: { x: +at(10), y: +at(20) }, end: { x: +at(11), y: +at(21) } });
          else if (t === 2) E.push({ type: 2, center: { x: +at(10), y: +at(20) }, radius: +at(40), startAngle: rad(at(50)), endAngle: rad(at(51)), isCCW: at(73) !== '0' });
          else if (t === 3) E.push({ type: 3, center: { x: +at(10), y: +at(20) }, end: { x: +at(11), y: +at(21) }, lengthOfMinorAxis: +at(40), startAngle: rad(at(50)), endAngle: rad(at(51)), isCCW: at(73) !== '0' });
          else if (t === 4) {
            const deg = parseInt(at(94), 10) || 3; const rat = at(73) === '1'; at(74); const nk = parseInt(at(95), 10) || 0, nc = parseInt(at(96), 10) || 0;
            const kn = [], cp = [], fp = []; for (let a = 0; a < nk; a++) kn.push(+at(40));
            for (let a = 0; a < nc; a++) { const x = +at(10), y = +at(20); const w = rat ? +(at(42) || 1) : 1; cp.push({ x, y, weight: w }); }
            // jumlah titik fit (R2010+) — bedakan dari 97 jumlah objek sumber di akhir jalur
            if (k + 1 < G.length && G[k][0] === 97 && (G[k + 1][0] === 11 || G[k + 1][0] === 97 || (G[k][1].trim() === '0' && G[k + 1][0] === 72))) { const nf = parseInt(at(97), 10) || 0; for (let a = 0; a < nf; a++) fp.push({ x: +at(11), y: +at(21) }); if (k < G.length && G[k][0] === 12) { at(12); at(22); at(13); at(23); } }
            E.push({ type: 4, degree: deg, knots: kn, controlPoints: cp, fitDatum: fp });
          }
        }
        paths.push({ boundaryPathTypeFlag: fl, edges: E });
      }
      const ns = k < G.length && G[k][0] === 97 ? parseInt(at(97), 10) || 0 : 0; for (let a = 0; a < ns && k < G.length && G[k][0] === 330; a++) k++;
    }
    return { type: 'HATCH', ...c, elevationPoint: { x: 0, y: 0, z }, boundaryPaths: paths };
  };
  const conv = (rec) => {
    const c = common(rec);
    switch (rec.type) {
      case 'LINE': return { type: 'LINE', ...c, startPoint: pt(rec, 0), endPoint: pt(rec, 1) };
      case 'POINT': return { type: 'POINT', ...c, position: pt(rec, 0) };
      case 'CIRCLE': return { type: 'CIRCLE', ...c, center: pt(rec, 0), radius: numv(rec, 40) };
      case 'ARC': return { type: 'ARC', ...c, center: pt(rec, 0), radius: numv(rec, 40), startAngle: rad(numv(rec, 50)), endAngle: rad(numv(rec, 51)) };
      case 'ELLIPSE': return { type: 'ELLIPSE', ...c, center: pt(rec, 0), majorAxisEndPoint: pt(rec, 1), axisRatio: numv(rec, 40, 1), startAngle: numv(rec, 41, 0), endAngle: numv(rec, 42, 2 * Math.PI) };
      case 'LWPOLYLINE': {
        const V = []; let cur = null;
        for (const [k, v] of rec.g) { if (k === 10) { cur = { x: +v, y: 0, bulge: 0 }; V.push(cur); } else if (k === 20 && cur) cur.y = +v; else if (k === 42 && cur) cur.bulge = +v; }
        return { type: 'LWPOLYLINE', ...c, flag: (parseInt(one(rec, 70, '0'), 10) & 1) ? 512 : 0, elevation: numv(rec, 38, 0), vertices: V };
      }
      case 'SPLINE': {
        const cp = [], fp = [], kn = [], w = []; let cc = null, ff = null;
        for (const [k, v] of rec.g) {
          if (k === 10) { cc = { x: +v, y: 0, z: 0 }; cp.push(cc); } else if (k === 20 && cc) cc.y = +v; else if (k === 30 && cc) cc.z = +v;
          else if (k === 11) { ff = { x: +v, y: 0, z: 0 }; fp.push(ff); } else if (k === 21 && ff) ff.y = +v; else if (k === 31 && ff) ff.z = +v;
          else if (k === 40) kn.push(+v); else if (k === 41) w.push(+v);
        }
        return { type: 'SPLINE', ...c, flag: parseInt(one(rec, 70, '0'), 10), degree: parseInt(one(rec, 71, '3'), 10), knots: kn, controlPoints: cp, fitPoints: fp, weights: w };
      }
      // TEXT rata tengah / kanan (72 / 73 ≠ 0): posisi sebenarnya di titik perataan 11/21/31
      case 'TEXT': { const al = +one(rec, 72, '0') || +one(rec, 73, '0'); return { type: 'TEXT', ...c, text: one(rec, 1, ''), startPoint: al && one(rec, 11, null) !== null ? pt(rec, 1) : pt(rec, 0) }; }
      case 'HATCH': return hatch(rec, c);
      case 'MTEXT': return { type: 'MTEXT', ...c, text: rec.g.filter(x => x[0] === 3).map(x => x[1]).join('') + one(rec, 1, ''), insertionPoint: pt(rec, 0) };
      case '3DFACE': case 'SOLID': case 'TRACE': return { type: rec.type, ...c, corner1: pt(rec, 0), corner2: pt(rec, 1), corner3: pt(rec, 2), corner4: pt(rec, 3) };
      default: return null;
    }
  };
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c !== 0) { i++; continue; }
    if (v === 'SECTION') { const rec = read(); section = one(rec, 2, null); continue; }
    if (v === 'ENDSEC') { section = null; i++; continue; }
    if (v === 'EOF') break;
    if (section === 'TABLES' && v === 'LAYER') { const rec = read(); const nm = one(rec, 2, null); if (nm) db.layers.push({ name: decName(nm), colorIndex: Math.abs(parseInt(one(rec, 62, '7'), 10)) }); continue; }
    if (section === 'BLOCKS' && v === 'BLOCK') { const rec = read(); block = { name: one(rec, 2, ''), handle: 'B' + db.blocks.length, basePoint: pt(rec, 0), entities: [] }; db.blocks.push(block); continue; }
    if (section === 'BLOCKS' && v === 'ENDBLK') { block = null; read(); continue; }
    if (section !== 'ENTITIES' && section !== 'BLOCKS') { i++; continue; }
    if (v === 'POLYLINE') {
      const rec = read(); const c0 = common(rec); const fl = parseInt(one(rec, 70, '0'), 10); const elev = numv(rec, 30, 0);
      const verts = [];
      while (i < pairs.length && pairs[i][1] === 'VERTEX') { const vr = read(); verts.push({ x: numv(vr, 10), y: numv(vr, 20), z: numv(vr, 30), bulge: numv(vr, 42, 0), flag: parseInt(one(vr, 70, '0'), 10), f: [71, 72, 73, 74].map(k => parseInt(one(vr, k, '0'), 10)) }); }
      if (i < pairs.length && pairs[i][1] === 'SEQEND') read();
      if (fl & 64) {
        // polyface mesh: titik (flag 64+128) & rekaman muka (flag 128 saja, indeks 71..74 berbasis 1)
        const P = verts.filter(x => (x.flag & 64)), F = verts.filter(x => (x.flag & 128) && !(x.flag & 64));
        for (const f of F) { const id = f.f.map(Math.abs).filter(n => n > 0 && n <= P.length); if (id.length >= 3) { const q = id.map(n => ({ x: P[n - 1].x, y: P[n - 1].y, z: P[n - 1].z })); push({ type: '3DFACE', ...c0, corner1: q[0], corner2: q[1], corner3: q[2], corner4: q[3] || q[2] }); } }
        continue;
      }
      push({ type: fl & 8 ? 'POLYLINE3D' : 'POLYLINE2D', ...c0, flag: fl & 1, elevation: elev, vertices: verts.map(x => ({ x: x.x, y: x.y, z: fl & 8 ? x.z : (x.z || elev), bulge: x.bulge, flag: x.flag & 16 })) });
      continue;
    }
    if (v === 'INSERT') {
      const rec = read(); const e = { type: 'INSERT', ...common(rec), name: one(rec, 2, ''), insertionPoint: pt(rec, 0), xScale: numv(rec, 41, 1), yScale: numv(rec, 42, 1), zScale: numv(rec, 43, 1), rotation: rad(numv(rec, 50, 0)), attribs: [] };
      if (one(rec, 66, '0') === '1') {
        while (i < pairs.length && pairs[i][1] === 'ATTRIB') { const ar = read(); e.attribs.push({ type: 'ATTRIB', tag: one(ar, 2, ''), text: { text: one(ar, 1, ''), startPoint: pt(ar, 0) } }); }
        if (i < pairs.length && pairs[i][1] === 'SEQEND') read();
      }
      push(e); continue;
    }
    const rec = read(); push(conv(rec));
  }
  return db;
}
