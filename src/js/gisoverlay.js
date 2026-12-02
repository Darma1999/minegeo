// MineGeo - OVERLAY VEKTOR ala QGIS (per fitur, atribut ikut):
//  intersection  : bagian yang beririsan, atribut input + overlay digabung
//  union         : seluruh area kedua layer dipecah di batas irisan, atribut keduanya (yang tidak ada = kosong)
//  clip          : input dipotong dengan batas overlay, atribut hanya dari input (titik / garis / polygon)
//  difference    : bagian input di luar overlay, atribut input (titik / garis / polygon)
//  symdifference : bagian yang TIDAK beririsan dari kedua layer, atribut masing-masing
import polygonClipping from 'polygon-clipping';
import { TinIndex, polyArea } from './geom.js';

export const ALGS = {
  intersection: { name: 'Intersection', id: 'Irisan', desc: 'Mengambil area yang saling beririsan dari dua layer dan menggabungkan atribut keduanya.', kinds: 'polygon' },
  union: { name: 'Union', id: 'Gabungan', desc: 'Menggabungkan seluruh fitur dan batas dua layer menjadi satu layer baru beserta seluruh atributnya.', kinds: 'polygon' },
  clip: { name: 'Clip', id: 'Potong', desc: 'Memotong fitur input dengan batas polygon overlay, tanpa menggabungkan atribut pemotongnya.', kinds: 'titik, garis, polygon' },
  difference: { name: 'Difference', id: 'Selisih', desc: 'Menghapus bagian input yang tumpang tindih dengan overlay; tersisa bagian di luar irisan.', kinds: 'titik, garis, polygon' },
  symdifference: { name: 'Symmetrical Difference', id: 'Selisih simetris', desc: 'Mempertahankan area yang tidak saling tumpang tindih dari kedua layer, membuang bagian irisan.', kinds: 'polygon' }
};
export const kindOf = (it) => it.type === 'points' ? 'point' : it.closed && it.pts.length > 2 ? 'poly' : 'line';
const bb = (P) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of P) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; } return b; };
const hit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const ring = (pts) => { const r = pts.map(p => [p[0], p[1]]); r.push(r[0].slice()); return r; };
const mp = (pts) => [[ring(pts)]];                     // polygon → MultiPolygon
const safePC = (fn, ...a) => { try { return fn(...a); } catch { return []; } };
// gabungan seluruh polygon overlay (dipakai clip / difference / symdiff)
function unionAll(list) { if (!list.length) return []; let u = []; for (let i = 0; i < list.length; i += 200) u = safePC(polygonClipping.union, u, ...list.slice(i, i + 200).map(f => mp(f.it.pts))); return u; }
function mpArea(m) { let s = 0; for (const poly of m) poly.forEach((r, i) => { s += (i ? -1 : 1) * Math.abs(polyArea(r.slice(0, -1))); }); return s; }
// titik di dalam MultiPolygon (genap-ganjil di semua cincin)
export function inMP(m, x, y) {
  let c = false;
  for (const poly of m) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// potong polyline dengan MultiPolygon: inside = true → bagian di dalam, false → di luar
export function clipLine(P, m, inside) {
  const edges = []; for (const poly of m) for (const r of poly) for (let i = 0; i < r.length - 1; i++) edges.push([r[i], r[i + 1]]);
  const out = []; let cur = [];
  const flush = () => { if (cur.length >= 2) out.push(cur); cur = []; };
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1]; const dx = b[0] - a[0], dy = b[1] - a[1];
    const ts = [0, 1];
    for (const [c, d] of edges) {
      const ex = d[0] - c[0], ey = d[1] - c[1]; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-14) continue;
      const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
      if (t > 1e-12 && t < 1 - 1e-12 && u >= -1e-12 && u <= 1 + 1e-12) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const at = (t) => [a[0] + dx * t, a[1] + dy * t, (+a[2] || 0) + ((+b[2] || 0) - (+a[2] || 0)) * t, t === 0 ? (a[3] || '') : t === 1 ? (b[3] || '') : ''];
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k], t1 = ts[k + 1]; if (t1 - t0 < 1e-12) continue;
      const tm = (t0 + t1) / 2; const isIn = inMP(m, a[0] + dx * tm, a[1] + dy * tm);
      if (isIn === inside) { const p0 = at(t0), p1 = at(t1); if (!cur.length) cur.push(p0); else { const q = cur[cur.length - 1]; if (Math.hypot(q[0] - p0[0], q[1] - p0[1]) > 1e-9) { flush(); cur.push(p0); } } cur.push(p1); }
      else flush();
    }
  }
  flush();
  return out;
}
// nama kolom gabungan: kolom overlay yang sama namanya diberi akhiran _2 (seperti QGIS)
export function mergeFields(fa, fb) {
  const out = fa.map(f => ({ ...f })); const names = new Set(out.map(f => f.name.toUpperCase())); const map = {};
  for (const f of fb) { let n = f.name; if (names.has(n.toUpperCase())) { const base = n.slice(0, 8); let k = 2; while (names.has((base + '_' + k).toUpperCase())) k++; n = base + '_' + k; } names.add(n.toUpperCase()); map[f.name] = n; out.push({ ...f, name: n }); }
  return { fields: out, map };
}
const attrA = (fa, a) => Object.fromEntries(fa.map(f => [f.name, a?.[f.name] ?? null]));
const attrB = (fb, map, b) => Object.fromEntries(fb.map(f => [map[f.name], b?.[f.name] ?? null]));

// inF / ovF: [{ it, layer }] — fa / fb: skema kolom kedua layer
export function overlay(alg, inF, ovF, fa, fb, opt = {}) {
  const both = alg === 'intersection' || alg === 'union' || alg === 'symdifference';
  const M = both ? mergeFields(fa, fb) : { fields: fa.map(f => ({ ...f })), map: {} };
  const out = [];   // { kind, pts, attr, sn, hole }
  const polyIn = inF.filter(f => kindOf(f.it) === 'poly'), polyOv = ovF.filter(f => kindOf(f.it) === 'poly');
  const ovBB = polyOv.map(f => bb(f.it.pts)); const inBB = polyIn.map(f => bb(f.it.pts));
  const skipped = { line: 0, point: 0 };
  // Z: dari tepi string asal terdekat / DTM / tetap
  const idx = opt.zmode === 'dtm' && opt.dtm ? new TinIndex(opt.dtm) : null;
  const zFrom = (srcs) => {
    const edges = []; for (const P of srcs) for (let i = 0; i < P.length; i++) edges.push([P[i], P[(i + 1) % P.length]]);
    return (x, y) => {
      if (opt.zmode === 'const') return +opt.z || 0;
      if (idx) { const z = idx.zAt(x, y); if (z !== null && z !== undefined) return z; }
      let best = Infinity, z = 0;
      for (const [a, b] of edges) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); if (d < best) { best = d; z = (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)); } }
      return z;
    };
  };
  const emitMP = (m, attr, sn, srcs) => {
    const zf = zFrom(srcs);
    for (const poly of m) poly.forEach((r, i) => { const pts = r.slice(0, -1).map(p => [p[0], p[1], zf(p[0], p[1]), '']); if (pts.length > 2 && Math.abs(polyArea(pts)) > 1e-9) out.push({ kind: 'poly', pts, attr: { ...attr }, sn, hole: i > 0 }); });
  };
  const uOv = (alg === 'clip' || alg === 'difference' || alg === 'union' || alg === 'symdifference') ? unionAll(polyOv) : null;
  const uIn = (alg === 'union' || alg === 'symdifference') ? unionAll(polyIn) : null;
  if (alg === 'intersection' || alg === 'union') {
    polyIn.forEach((a, i) => polyOv.forEach((b, j) => {
      if (!hit(inBB[i], ovBB[j])) return;
      const g = safePC(polygonClipping.intersection, mp(a.it.pts), mp(b.it.pts));
      if (g.length) emitMP(g, { ...attrA(fa, a.it.attr), ...attrB(fb, M.map, b.it.attr) }, a.it.sn, [a.it.pts, b.it.pts]);
    }));
  }
  if (alg === 'union' || alg === 'symdifference') {
    for (const a of polyIn) { const g = safePC(polygonClipping.difference, mp(a.it.pts), uOv); if (g.length) emitMP(g, { ...attrA(fa, a.it.attr), ...attrB(fb, M.map, null) }, a.it.sn, [a.it.pts]); }
    for (const b of polyOv) { const g = safePC(polygonClipping.difference, mp(b.it.pts), uIn); if (g.length) emitMP(g, { ...attrA(fa, null), ...attrB(fb, M.map, b.it.attr) }, b.it.sn, [b.it.pts]); }
  }
  if (alg === 'clip' || alg === 'difference') {
    const inside = alg === 'clip';
    for (const f of inF) {
      const k = kindOf(f.it), at = attrA(fa, f.it.attr);
      if (k === 'poly') { const g = safePC(inside ? polygonClipping.intersection : polygonClipping.difference, mp(f.it.pts), uOv); if (g.length) emitMP(g, at, f.it.sn, [f.it.pts]); }
      else if (k === 'line') { for (const part of clipLine(f.it.pts, uOv, inside)) out.push({ kind: 'line', pts: part, attr: { ...at }, sn: f.it.sn }); }
      else { const pts = f.it.pts.filter(p => inMP(uOv, p[0], p[1]) === inside); if (pts.length) out.push({ kind: 'point', pts, attr: { ...at }, sn: f.it.sn }); }
    }
  } else { for (const f of inF) { const k = kindOf(f.it); if (k !== 'poly') skipped[k]++; } }
  const area = out.filter(o => o.kind === 'poly').reduce((s, o) => s + (o.hole ? -1 : 1) * Math.abs(polyArea(o.pts)), 0);
  return { feats: out, fields: M.fields, area, skipped, nIn: inF.length, nOv: ovF.length, overlayArea: uOv ? mpArea(uOv) : null };
}
