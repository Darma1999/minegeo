// MineGeo - DTM dengan breakline (Constrained Delaunay Triangulation) + validasi ala Surpac
//
// Kaidah yang dipakai:
//  • Koordinat XY titik & breakline TIDAK diubah (kecuali titik yang identik secara XY digabung).
//  • Setiap segmen garis (string tipe line) menjadi breakline: tidak ada sisi segitiga yang memotongnya.
//  • Titik baru hanya dibuat di perpotongan breakline / titik yang tepat di atas breakline,
//    Z-nya diinterpolasi linear sepanjang breakline (garis lurus 3D antar vertex).
//  • Breakline bersilangan dengan beda Z > toleransi = ERROR (seperti "crossing breaklines" Surpac):
//    lokasi dilaporkan, breakline yang kedua tidak dipakai sebagai constraint.
import Delaunator from 'delaunator';
import Constrainautor from '@kninnug/constrainautor';
import { pointInPoly, bboxOf, TinIndex } from './geom.js';

const EPS_T = 1e-9;

class SegGrid {
  constructor(bb, cell) {
    this.x0 = bb[0]; this.y0 = bb[1]; this.cell = cell;
    this.nx = Math.max(1, Math.ceil((bb[2] - bb[0]) / cell) + 1); this.ny = Math.max(1, Math.ceil((bb[3] - bb[1]) / cell) + 1);
    this.map = new Map();
  }
  key(i, j) { return j * this.nx + i; }
  range(x0, y0, x1, y1, fn) {
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - this.x0) / this.cell)), i1 = Math.min(this.nx - 1, Math.floor((Math.max(x0, x1) - this.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((Math.min(y0, y1) - this.y0) / this.cell)), j1 = Math.min(this.ny - 1, Math.floor((Math.max(y0, y1) - this.y0) / this.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(this.key(i, j));
  }
  add(id, x0, y0, x1, y1) { this.range(x0, y0, x1, y1, k => { let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(id); }); }
}

/**
 * @param points  [[x,y,z],...]           titik lepas (spot height)
 * @param lines   [{pts:[[x,y,z]..], closed, hard:true|false}]  breakline (hard = Z otoritatif)
 * @param opt     { ztol, xytol }
 * @returns { pts, tris, errors:[{type,x,y,z,msg}], stats }
 */
export function buildCDT(points, lines, opt = {}) {
  const ztol = opt.ztol ?? 0.01, xytol = opt.xytol ?? 0.001;
  const errors = [];
  const all = [];
  points.forEach(p => all.push(p)); lines.forEach(l => l.pts.forEach(p => all.push(p)));
  if (all.length < 3) throw new Error('Minimal 3 titik untuk membuat DTM');
  const bb = bboxOf(all);
  const ox = bb[0], oy = bb[1];
  // ---------- 1. vertex unik (gabung XY identik) ----------
  const V = []; const src = []; const vkey = new Map();
  const kq = (x, y) => Math.round(x / xytol) + '_' + Math.round(y / xytol);
  const addV = (p, s) => {
    const x = p[0] - ox, y = p[1] - oy, z = +p[2];
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return -1;
    const k = kq(x, y);
    const e = vkey.get(k);
    if (e !== undefined) {
      const dz = Math.abs(V[e][2] - z);
      if (dz > ztol) {
        if (s === 'hard' && src[e] !== 'hard') { V[e][2] = z; src[e] = 'hard'; }
        else if (s === 'hard' && src[e] === 'hard') errors.push({ type: 'dup', x: p[0], y: p[1], z, msg: `Titik ganda pada breakline dengan beda Z ${dz.toFixed(3)} m` });
        else if (s !== 'hard' && src[e] !== 'hard') errors.push({ type: 'dupw', x: p[0], y: p[1], z, msg: `Titik ganda beda Z ${dz.toFixed(3)} m (dipakai yang pertama)`, warn: true });
      }
      return e;
    }
    vkey.set(k, V.length); V.push([x, y, z]); src.push(s); return V.length - 1;
  };
  points.forEach(p => addV(p, 'pt'));
  // ---------- 2. segmen breakline ----------
  const S = []; // {a,b,hard,line}
  lines.forEach((l, li) => {
    const idx = l.pts.map(p => addV(p, l.hard === false ? 'soft' : 'hard'));
    const n = idx.length, m = l.closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = idx[i], b = idx[(i + 1) % n];
      if (a < 0 || b < 0 || a === b) continue;
      S.push({ a, b, hard: l.hard !== false, line: li, split: [], drop: false });
    }
  });
  // ---------- 3. perpotongan antar breakline ----------
  let avg = 0; S.forEach(s => avg += Math.hypot(V[s.b][0] - V[s.a][0], V[s.b][1] - V[s.a][1])); avg = S.length ? avg / S.length : 1;
  const W = bb[2] - bb[0], H = bb[3] - bb[1];
  let cell = Math.max(avg * 2, Math.sqrt((W * H) / 250000) || 1, 1e-3);
  const G = new SegGrid([0, 0, W, H], cell);
  S.forEach((s, i) => G.add(i, V[s.a][0], V[s.a][1], V[s.b][0], V[s.b][1]));
  const zAlong = (s, t) => V[s.a][2] + t * (V[s.b][2] - V[s.a][2]);
  const seen = new Set();
  let nCross = 0;
  for (const [, list] of G.map) {
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const i = Math.min(list[p], list[q]), j = Math.max(list[p], list[q]);
      const key = i * 4294967 + j; if (seen.has(key)) continue; seen.add(key);
      const s1 = S[i], s2 = S[j];
      if (s1.a === s2.a || s1.a === s2.b || s1.b === s2.a || s1.b === s2.b) continue;
      const A = V[s1.a], B = V[s1.b], C = V[s2.a], D = V[s2.b];
      const r0 = B[0] - A[0], r1 = B[1] - A[1], q0 = D[0] - C[0], q1 = D[1] - C[1];
      const den = r0 * q1 - r1 * q0;
      if (Math.abs(den) < 1e-14) continue; // sejajar (tumpang tindih ditangani langkah 4)
      const t = ((C[0] - A[0]) * q1 - (C[1] - A[1]) * q0) / den;
      const u = ((C[0] - A[0]) * r1 - (C[1] - A[1]) * r0) / den;
      if (t <= EPS_T || t >= 1 - EPS_T || u <= EPS_T || u >= 1 - EPS_T) continue;
      const x = A[0] + t * r0, y = A[1] + t * r1;
      const z1 = zAlong(s1, t), z2 = zAlong(s2, u);
      if (s1.hard && s2.hard && Math.abs(z1 - z2) > ztol) {
        errors.push({ type: 'cross', x: x + ox, y: y + oy, z: Math.max(z1, z2), msg: `Breakline bersilangan, beda Z ${Math.abs(z1 - z2).toFixed(3)} m (Z ${z1.toFixed(3)} vs ${z2.toFixed(3)})` });
        s2.drop = true; nCross++;
        continue;
      }
      const z = s1.hard && !s2.hard ? z1 : !s1.hard && s2.hard ? z2 : (z1 + z2) / 2;
      const vi = addV([x + ox, y + oy, z], s1.hard || s2.hard ? 'hard' : 'soft');
      s1.split.push([t, vi]); s2.split.push([u, vi]);
    }
  }
  // ---------- 4. titik yang tepat di atas breakline (T-junction / tumpang tindih) ----------
  const snapTol = Math.max(xytol, 1e-6);
  for (let vi = 0; vi < V.length; vi++) {
    const P = V[vi];
    G.range(P[0] - snapTol, P[1] - snapTol, P[0] + snapTol, P[1] + snapTol, (k) => {
      const list = G.map.get(k); if (!list) return;
      for (const si of list) {
        const s = S[si]; if (s.a === vi || s.b === vi) continue;
        const A = V[s.a], B = V[s.b];
        const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy; if (!L2) continue;
        const t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2;
        if (t <= EPS_T || t >= 1 - EPS_T) continue;
        const d = Math.hypot(A[0] + t * dx - P[0], A[1] + t * dy - P[1]);
        if (d > snapTol) continue;
        if (s.split.some(sp => sp[1] === vi)) continue;
        const zs = zAlong(s, t);
        if (Math.abs(zs - P[2]) > ztol) {
          if (src[vi] === 'hard' && s.hard) errors.push({ type: 'onseg', x: P[0] + ox, y: P[1] + oy, z: P[2], msg: `Vertex breakline menempel breakline lain dengan beda Z ${Math.abs(zs - P[2]).toFixed(3)} m` });
          else if (s.hard) { P[2] = zs; } // titik lepas di atas breakline mengikuti Z breakline
        }
        s.split.push([t, vi]);
      }
    });
  }
  // ---------- 5. segmen akhir ----------
  const edges = []; const ekey = new Set();
  const pushE = (a, b) => { if (a === b) return; const k = a < b ? a + '_' + b : b + '_' + a; if (ekey.has(k)) return; ekey.add(k); edges.push([a, b]); };
  for (const s of S) {
    if (s.drop) continue;
    const sp = s.split.sort((p, q) => p[0] - q[0]);
    let prev = s.a; for (const [, vi] of sp) { pushE(prev, vi); prev = vi; } pushE(prev, s.b);
  }
  // ---------- 6. Delaunay + constraint ----------
  const coords = new Float64Array(V.length * 2);
  V.forEach((p, i) => { coords[2 * i] = p[0]; coords[2 * i + 1] = p[1]; });
  const del = new Delaunator(coords);
  let con = null, nFail = 0;
  try { con = new Constrainautor(del); } catch (e) { errors.push({ type: 'fatal', x: ox, y: oy, z: 0, msg: 'Triangulasi gagal: ' + e.message }); }
  if (con) {
    for (const [a, b] of edges) {
      try { con.constrainOne(a, b); }
      catch (e) {
        nFail++;
        const A = V[a], B = V[b];
        errors.push({ type: 'constraint', x: (A[0] + B[0]) / 2 + ox, y: (A[1] + B[1]) / 2 + oy, z: (A[2] + B[2]) / 2, msg: 'Breakline tidak bisa dipaksakan: ' + e.message });
      }
    }
    try { con.delaunify(true); } catch { }
  }
  const tris = [];
  const T = del.triangles;
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i], b = T[i + 1], c = T[i + 2];
    const A = V[a], B = V[b], C = V[c];
    if (Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) < 1e-10) continue;
    tris.push(a, b, c);
  }
  const pts = V.map(p => [p[0] + ox, p[1] + oy, p[2]]);
  return { pts, tris, errors, edges, stats: { nPts: V.length, nBreak: edges.length, nCross, nFail } };
}

// buang vertex yang tidak dipakai
export function compact(pts, tris) {
  const map = new Int32Array(pts.length).fill(-1); const np = []; const nt = new Array(tris.length);
  for (let i = 0; i < tris.length; i++) { const v = tris[i]; if (map[v] < 0) { map[v] = np.length; np.push(pts[v]); } nt[i] = map[v]; }
  return { pts: np, tris: nt };
}

// filter segitiga: sisi maksimum & batas polygon (centroid; tepat karena batas sudah jadi constraint)
export function filterTris(pts, tris, { maxEdge = 0, polys = null, mode = 'inside', footprint = null } = {}) {
  const out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const A = pts[tris[i]], B = pts[tris[i + 1]], C = pts[tris[i + 2]];
    if (maxEdge > 0 && (Math.hypot(B[0] - A[0], B[1] - A[1]) > maxEdge || Math.hypot(C[0] - B[0], C[1] - B[1]) > maxEdge || Math.hypot(A[0] - C[0], A[1] - C[1]) > maxEdge)) continue;
    const cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3;
    if (footprint && !footprint.locate(cx, cy)) continue;
    if (polys && polys.length) {
      const inside = polys.some(pl => pointInPoly(cx, cy, pl));
      if ((mode === 'inside') !== inside) continue;
    }
    out.push(tris[i], tris[i + 1], tris[i + 2]);
  }
  return out;
}

/**
 * Potong DTM secara EKSAK dengan polygon: sisi-sisi DTM menjadi breakline (hard),
 * garis batas menjadi breakline lunak (Z mengikuti permukaan DTM), lalu segitiga
 * dipilih di dalam / di luar batas. Bentuk permukaan tidak berubah sedikit pun.
 */
export function clipDTMExact(dtm, polys, mode = 'inside') {
  const idx = new TinIndex(dtm);
  const lines = [];
  const seen = new Set();
  for (let i = 0; i < dtm.tris.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const a = dtm.tris[i + e], b = dtm.tris[i + (e + 1) % 3];
      const k = a < b ? a + '_' + b : b + '_' + a; if (seen.has(k)) continue; seen.add(k);
      lines.push({ pts: [dtm.pts[a], dtm.pts[b]], closed: false, hard: true });
    }
  }
  const bb = bboxOf(dtm.pts);
  const polysZ = polys.map(pl => pl.map(p => {
    const z = idx.zAt(p[0], p[1]);
    return [p[0], p[1], z == null ? (bb[4] + bb[5]) / 2 : z];
  }));
  polysZ.forEach(pl => lines.push({ pts: pl, closed: true, hard: false }));
  const r = buildCDT([], lines, { ztol: 1e9 });
  const tris = filterTris(r.pts, r.tris, { polys: polysZ, mode, footprint: idx });
  const c = compact(r.pts, tris);
  return { ...c, errors: r.errors.filter(e => e.type === 'constraint' || e.type === 'fatal') };
}
