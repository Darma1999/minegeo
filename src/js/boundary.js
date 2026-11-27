// Boundary otomatis: dari tepi luar DTM, atau dari titik-titik terluar objek (concave / convex hull).
import Delaunator from 'delaunator';

const area2 = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// tepi luar sekumpulan segitiga → loop tertutup (indeks titik). Orientasi segitiga diseragamkan.
export function outlineLoops(pts, tris) {
  const half = new Map(); // "a,b" -> count
  const edges = [];
  for (let t = 0; t < tris.length; t += 3) {
    let a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const A = pts[a], B = pts[b], C = pts[c];
    if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0) { const k = b; b = c; c = k; }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { edges.push([u, v]); half.set(u + ',' + v, 1); }
  }
  const next = new Map(); // from -> [to...]
  for (const [u, v] of edges) if (!half.has(v + ',' + u)) { if (!next.has(u)) next.set(u, []); next.get(u).push(v); }
  const loops = [];
  for (const [start, outs] of next) {
    while (outs.length) {
      const loop = [start]; let cur = outs.pop(), guard = 0;
      while (cur !== start && guard++ < 1e7) {
        loop.push(cur);
        const o = next.get(cur); if (!o || !o.length) break;
        cur = o.pop();
      }
      if (cur === start && loop.length >= 3) loops.push(loop);
    }
  }
  return loops;
}

// gabungkan titik ganda (XY sama dalam toleransi)
function uniquePoints(points, tol = 0.001) {
  const seen = new Map(); const out = [];
  for (const p of points) {
    const k = Math.round(p[0] / tol) + '_' + Math.round(p[1] / tol);
    if (!seen.has(k)) { seen.set(k, out.length); out.push(p); }
  }
  return out;
}

export function medianEdge(points) {
  const P = uniquePoints(points); if (P.length < 3) return 0;
  const d = Delaunator.from(P, p => p[0], p => p[1]); const L = [];
  for (let e = 0; e < d.triangles.length; e++) {
    if (e > d.halfedges[e]) { const a = P[d.triangles[e]], b = P[d.triangles[e % 3 === 2 ? e - 2 : e + 1]]; L.push(Math.hypot(a[0] - b[0], a[1] - b[1])); }
  }
  L.sort((a, b) => a - b); return L[Math.floor(L.length / 2)] || 0;
}

// hull dari titik: mode 'convex' atau 'concave' (chi-shape: sisi tepi > maxEdge dikikis ke dalam selama bentuk tetap utuh)
export function hullFromPoints(points, { mode = 'concave', maxEdge = 0 } = {}) {
  const P = uniquePoints(points);
  if (P.length < 3) throw new Error('Butuh minimal 3 titik berbeda');
  const d = Delaunator.from(P, p => p[0], p => p[1]);
  if (!d.triangles.length) throw new Error('Titik segaris — tidak bisa membuat boundary');
  if (mode === 'convex') return { loops: [Array.from(d.hull).map(i => P[i])], removed: 0 };
  const T = d.triangles, H = d.halfedges, nT = T.length / 3;
  const alive = new Uint8Array(nT).fill(1);
  const onB = new Uint8Array(P.length);
  for (const i of d.hull) onB[i] = 1;
  const len = (e) => { const a = P[T[e]], b = P[T[e % 3 === 2 ? e - 2 : e + 1]]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const isBoundary = (e) => { const t = Math.floor(e / 3); if (!alive[t]) return false; const o = H[e]; return o < 0 || !alive[Math.floor(o / 3)]; };
  // antrean sisi tepi, terpanjang dulu
  let cand = []; for (let e = 0; e < T.length; e++) if (H[e] < 0) cand.push(e);
  let removed = 0;
  while (cand.length) {
    cand.sort((a, b) => len(b) - len(a));
    const nextCand = [];
    for (const e of cand) {
      if (!isBoundary(e) || len(e) <= maxEdge) continue;
      const t = Math.floor(e / 3);
      const c = T[t * 3 + ((e % 3) + 2) % 3]; // titik di seberang sisi e
      if (onB[c]) continue; // menjaga bentuk tetap satu poligon (tanpa titik jepit)
      alive[t] = 0; onB[c] = 1; removed++;
      for (const f of [t * 3 + ((e % 3) + 1) % 3, t * 3 + ((e % 3) + 2) % 3]) { const o = H[f]; if (o >= 0 && alive[Math.floor(o / 3)]) nextCand.push(o); }
    }
    cand = nextCand;
  }
  const tris = []; for (let t = 0; t < nT; t++) if (alive[t]) tris.push(T[3 * t], T[3 * t + 1], T[3 * t + 2]);
  const loops = outlineLoops(P, tris).map(l => l.map(i => P[i]));
  return { loops, removed };
}

// tepi luar DTM (termasuk lubang). Loop terluas = batas luar.
export function dtmOutline(dtm) {
  const loops = outlineLoops(dtm.pts, dtm.tris).map(l => l.map(i => dtm.pts[i]));
  loops.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
  const outerSign = loops.length ? Math.sign(area2(loops[0])) : 1;
  return loops.map((pts, i) => ({ pts, hole: i > 0 && Math.sign(area2(pts)) !== outerSign, area: Math.abs(area2(pts)) }));
}
export const polygonArea = (P) => Math.abs(area2(P));
