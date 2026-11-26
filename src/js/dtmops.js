// MineGeo - operasi permukaan: perpotongan 2 DTM, overlay polygon (GIS) dengan elevasi
import polygonClipping from 'polygon-clipping';
import { bboxOf, TinIndex, pointInPoly, polyArea } from './geom.js';
import { clipDTMExact } from './cdt.js';
import { tinStats } from './geom.js';

// ---------- util poligon ----------
function clipConvex(subj, clip) {
  let out = subj; const n = clip.length;
  for (let i = 0; i < n && out.length; i++) {
    const A = clip[i], B = clip[(i + 1) % n], ex = B[0] - A[0], ey = B[1] - A[1];
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length];
      const sp = ex * (P[1] - A[1]) - ey * (P[0] - A[0]), sq = ex * (Q[1] - A[1]) - ey * (Q[0] - A[0]);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
    }
  }
  return out;
}
function halfPlane(poly, a, b, c, sgn) {
  const out = [];
  for (let j = 0; j < poly.length; j++) {
    const P = poly[j], Q = poly[(j + 1) % poly.length];
    const sp = sgn * (a * P[0] + b * P[1] + c), sq = sgn * (a * Q[0] + b * Q[1] + c);
    if (sp >= 0) out.push(P);
    if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
  }
  return out;
}
function planeOf(A, B, C) {
  const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
  if (Math.abs(det) < 1e-12) return null;
  const a = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / det;
  const b = ((C[2] - A[2]) * (B[0] - A[0]) - (B[2] - A[2]) * (C[0] - A[0])) / det;
  return [a, b, A[2] - a * A[0] - b * A[1]];
}
const signedArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// rangkai segmen menjadi polyline / loop (kunci titik dibulatkan)
function chainSegments(segs, tol = 1e-5) {
  const k = (p) => Math.round(p[0] / tol) + '_' + Math.round(p[1] / tol);
  const adj = new Map();
  segs.forEach((s, i) => { for (const e of [0, 1]) { const kk = k(s[e]); const l = adj.get(kk); if (l) l.push(i); else adj.set(kk, [i]); } });
  const used = new Uint8Array(segs.length); const out = [];
  const walk = (line, endKey) => {
    for (;;) {
      const nx = (adj.get(endKey) || []).find(i => !used[i]); if (nx === undefined) break;
      used[nx] = 1; const s = segs[nx]; const nk0 = k(s[0]);
      const p = nk0 === endKey ? s[1] : s[0]; line.push(p); endKey = k(p);
    }
    return line;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const s = segs[i];
    const fwd = walk([s[0], s[1]], k(s[1]));
    const back = walk([], k(s[0])).reverse();
    const line = back.concat(fwd);
    const closed = line.length > 3 && k(line[0]) === k(line[line.length - 1]);
    if (closed) line.pop();
    out.push({ pts: line, closed });
  }
  return out;
}
// tepi luar gabungan poligon-poligon kecil (tepi bersama saling meniadakan)
function outlineOf(polys, tol = 1e-5) {
  const k = (p) => Math.round(p[0] / tol) + '_' + Math.round(p[1] / tol);
  const E = new Map();
  for (let poly of polys) {
    if (signedArea(poly) < 0) poly = poly.slice().reverse();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]; const ka = k(a), kb = k(b); if (ka === kb) continue;
      const rk = kb + '|' + ka;
      if (E.has(rk)) { const c = E.get(rk); if (c.n > 1) c.n--; else E.delete(rk); continue; }
      const fk = ka + '|' + kb; const c = E.get(fk); if (c) c.n++; else E.set(fk, { a, b, n: 1 });
    }
  }
  return chainSegments([...E.values()].map(e => [e.a, e.b]), tol).filter(l => l.closed && l.pts.length > 2);
}

// ---------- perpotongan dua DTM ----------
// hasil: garis perpotongan (Z sama di kedua permukaan) + polygon area A di atas B (cut), A di bawah B (fill),
// dan batas area tumpang tindih kedua DTM.
export function dtmIntersection(A, B) {
  const bb = bboxOf(A.pts); const ox = bb[0], oy = bb[1];
  const tri = (d) => { const out = []; for (let i = 0; i < d.tris.length; i += 3) { const P = [d.pts[d.tris[i]], d.pts[d.tris[i + 1]], d.pts[d.tris[i + 2]]].map(p => [p[0] - ox, p[1] - oy, p[2]]); const pl = planeOf(...P); if (!pl) continue; let p2 = P.map(p => [p[0], p[1]]); if (signedArea(p2) < 0) p2.reverse(); out.push({ p: p2, pl, bb: [Math.min(P[0][0], P[1][0], P[2][0]), Math.min(P[0][1], P[1][1], P[2][1]), Math.max(P[0][0], P[1][0], P[2][0]), Math.max(P[0][1], P[1][1], P[2][1])] }); } return out; };
  const TA = tri(A), TB = tri(B);
  // grid untuk B
  const bbB = [Infinity, Infinity, -Infinity, -Infinity]; TB.forEach(t => { bbB[0] = Math.min(bbB[0], t.bb[0]); bbB[1] = Math.min(bbB[1], t.bb[1]); bbB[2] = Math.max(bbB[2], t.bb[2]); bbB[3] = Math.max(bbB[3], t.bb[3]); });
  const n = Math.max(1, Math.ceil(Math.sqrt(TB.length / 2))), cw = (bbB[2] - bbB[0]) / n || 1, ch = (bbB[3] - bbB[1]) / n || 1;
  const cells = new Map(); const ci = (x) => Math.max(0, Math.min(n - 1, Math.floor((x - bbB[0]) / cw))), cj = (y) => Math.max(0, Math.min(n - 1, Math.floor((y - bbB[1]) / ch)));
  TB.forEach((t, k) => { for (let j = cj(t.bb[1]); j <= cj(t.bb[3]); j++) for (let i = ci(t.bb[0]); i <= ci(t.bb[2]); i++) { const kk = j * n + i; const l = cells.get(kk); if (l) l.push(k); else cells.set(kk, [k]); } });
  const zeroSegs = [], posP = [], negP = [], allP = [];
  const stamp = new Int32Array(TB.length); let mark = 0;
  for (const t of TA) {
    if (t.bb[2] < bbB[0] || t.bb[0] > bbB[2] || t.bb[3] < bbB[1] || t.bb[1] > bbB[3]) continue;
    mark++;
    for (let j = cj(t.bb[1]); j <= cj(t.bb[3]); j++) for (let i = ci(t.bb[0]); i <= ci(t.bb[2]); i++) {
      const l = cells.get(j * n + i); if (!l) continue;
      for (const k of l) {
        if (stamp[k] === mark) continue; stamp[k] = mark;
        const s = TB[k];
        if (s.bb[2] < t.bb[0] || s.bb[0] > t.bb[2] || s.bb[3] < t.bb[1] || s.bb[1] > t.bb[3]) continue;
        const poly = clipConvex(t.p, s.p);
        if (poly.length < 3 || Math.abs(signedArea(poly)) < 1e-10) continue;
        allP.push(poly);
        const a = t.pl[0] - s.pl[0], b = t.pl[1] - s.pl[1], c = t.pl[2] - s.pl[2];
        const pos = halfPlane(poly, a, b, c, 1), neg = halfPlane(poly, a, b, c, -1);
        if (pos.length > 2 && Math.abs(signedArea(pos)) > 1e-10) posP.push(pos);
        if (neg.length > 2 && Math.abs(signedArea(neg)) > 1e-10) negP.push(neg);
        // garis d = 0 di dalam poly
        const hits = [];
        for (let q = 0; q < poly.length; q++) {
          const P = poly[q], Q = poly[(q + 1) % poly.length];
          const dp = a * P[0] + b * P[1] + c, dq = a * Q[0] + b * Q[1] + c;
          if ((dp > 0) !== (dq > 0) && dp !== dq) { const r = dp / (dp - dq); hits.push([P[0] + r * (Q[0] - P[0]), P[1] + r * (Q[1] - P[1])]); }
        }
        if (hits.length >= 2) {
          const z = (p) => t.pl[0] * p[0] + t.pl[1] * p[1] + t.pl[2];
          const [p0, p1] = [hits[0], hits[hits.length - 1]];
          if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1e-9) zeroSegs.push([[p0[0], p0[1], z(p0)], [p1[0], p1[1], z(p1)]]);
        }
      }
    }
  }
  const back = (l) => l.pts.map(p => [p[0] + ox, p[1] + oy, p[2] ?? 0]);
  const lines = chainSegments(zeroSegs, 1e-5).map(l => ({ pts: back(l), closed: l.closed }));
  const ia = new TinIndex(A);
  const drape = (l) => l.pts.map(p => { const x = p[0] + ox, y = p[1] + oy; const z = ia.zAt(x, y); return [x, y, z == null ? 0 : z]; });
  const cut = outlineOf(posP).map(l => ({ pts: drape(l), closed: true }));
  const fill = outlineOf(negP).map(l => ({ pts: drape(l), closed: true }));
  const overlap = outlineOf(allP).map(l => ({ pts: drape(l), closed: true }));
  return { lines, cut, fill, overlap };
}

// ---------- overlay polygon (GIS) dengan elevasi ----------
// setA, setB: array poligon [[x,y,z]...]; op: intersection | union | difference | xor
// zmode: 'source' (Z asli / interpolasi tepi asal) | 'dtm' (drape ke DTM) | 'const'
export function polygonOverlay(setA, setB, op, zmode = 'source', opt = {}) {
  const toPC = (set) => set.map(pl => { const r = pl.map(p => [p[0], p[1]]); r.push(r[0].slice()); return [r]; });
  const A = toPC(setA), B = toPC(setB);
  let res;
  if (op === 'union') res = polygonClipping.union(...A, ...B);
  else if (op === 'intersection') res = polygonClipping.intersection(A, B);
  else if (op === 'difference') res = polygonClipping.difference(A, B);
  else res = polygonClipping.xor(A, B);
  // Z: cari tepi asal terdekat
  const edges = [];
  [...setA, ...setB].forEach(pl => { for (let i = 0; i < pl.length; i++) edges.push([pl[i], pl[(i + 1) % pl.length]]); });
  const zSource = (x, y) => {
    let best = Infinity, z = 0;
    for (const [a, b] of edges) {
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
      if (d < best) { best = d; z = (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)); }
      if (best < 1e-9) break;
    }
    return z;
  };
  const idx = opt.dtm ? new TinIndex(opt.dtm) : null;
  const zOf = (x, y) => zmode === 'dtm' && idx ? (idx.zAt(x, y) ?? zSource(x, y)) : zmode === 'const' ? (+opt.z || 0) : zSource(x, y);
  const out = [];
  for (const poly of res) {
    poly.forEach((ring, ri) => {
      const r = ring.slice(0, -1).map(p => [p[0], p[1], zOf(p[0], p[1])]);
      if (r.length > 2) out.push({ pts: r, hole: ri > 0 });
    });
  }
  // luas 2D dan 3D (di atas DTM bila ada)
  let area2d = 0; out.forEach(o => area2d += (o.hole ? -1 : 1) * polyArea(o.pts));
  let area3d = null;
  if (opt.dtm) {
    try {
      const outer = out.filter(o => !o.hole).map(o => o.pts), holes = out.filter(o => o.hole).map(o => o.pts);
      let s = 0;
      if (outer.length) { const c = clipDTMExact(opt.dtm, outer, 'inside'); s += tinStats(c).area3d; }
      if (holes.length) { const c = clipDTMExact(opt.dtm, holes, 'inside'); s -= tinStats(c).area3d; }
      area3d = s;
    } catch { area3d = null; }
  }
  return { polys: out, area2d, area3d };
}
