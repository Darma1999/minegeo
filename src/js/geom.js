// MineGeo - fungsi geometri: TIN, interpolasi, kontur, volume, penampang
import Delaunator from 'delaunator';

// ---------- dasar ----------
export function dist2(a, b) { const dx = a[0] - b[0], dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy); }
export function dist3(a, b) { const dx = a[0] - b[0], dy = a[1] - b[1], dz = (a[2] || 0) - (b[2] || 0); return Math.sqrt(dx * dx + dy * dy + dz * dz); }

// Azimuth (derajat, dari utara searah jarum jam)
export function azimuth(a, b) {
  let az = Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
  if (az < 0) az += 360;
  return az;
}
export function toDMS(deg) {
  let d = Math.floor(deg), mf = (deg - d) * 60, m = Math.floor(mf), s = (mf - m) * 60;
  if (s >= 59.995) { s = 0; m += 1; } if (m >= 60) { m = 0; d += 1; }
  return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(2).padStart(5, '0')}"`;
}

export function polyLength(pts, closed, use3d) {
  let L = 0; const f = use3d ? dist3 : dist2;
  for (let i = 1; i < pts.length; i++) L += f(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) L += f(pts[pts.length - 1], pts[0]);
  return L;
}
export function polyArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
}
export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
export function bboxOf(pts) {
  const b = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
  for (const p of pts) {
    if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1];
    if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
    const z = p[2] || 0; if (z < b[4]) b[4] = z; if (z > b[5]) b[5] = z;
  }
  return b;
}
// jarak titik ke segmen (2D)
export function distPointSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L ? ((px - a[0]) * dx + (py - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx, y = a[1] + t * dy;
  return { d: Math.hypot(px - x, py - y), t };
}
// perpotongan 2 segmen (2D) -> {t,u} atau null
export function segIntersect(a, b, c, d) {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
  const den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-12) return null;
  const qp0 = c[0] - a[0], qp1 = c[1] - a[1];
  const t = (qp0 * s1 - qp1 * s0) / den;
  const u = (qp0 * r1 - qp1 * r0) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

// ---------- TIN / DTM ----------
// pts: [[x,y,z],...]  opsi: {maxEdge, boundary:[[x,y],...]}
export function buildTIN(inputPts, opts = {}) {
  // hapus duplikat XY
  const seen = new Map(); const pts = [];
  for (const p of inputPts) {
    if (!isFinite(p[0]) || !isFinite(p[1]) || !isFinite(p[2])) continue;
    const k = Math.round(p[0] * 1000) + '_' + Math.round(p[1] * 1000);
    if (seen.has(k)) continue;
    seen.set(k, 1); pts.push([p[0], p[1], p[2]]);
  }
  if (pts.length < 3) throw new Error('Minimal 3 titik unik untuk membuat DTM');
  const coords = new Float64Array(pts.length * 2);
  pts.forEach((p, i) => { coords[2 * i] = p[0]; coords[2 * i + 1] = p[1]; });
  const d = new Delaunator(coords);
  const tris = [];
  const maxE = opts.maxEdge > 0 ? opts.maxEdge : 0;
  const bnd = opts.boundary && opts.boundary.length > 2 ? opts.boundary : null;
  for (let i = 0; i < d.triangles.length; i += 3) {
    const a = d.triangles[i], b = d.triangles[i + 1], c = d.triangles[i + 2];
    const A = pts[a], B = pts[b], C = pts[c];
    if (maxE && (dist2(A, B) > maxE || dist2(B, C) > maxE || dist2(C, A) > maxE)) continue;
    if (bnd) {
      const cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3;
      if (!pointInPoly(cx, cy, bnd)) continue;
    }
    // buang segitiga degenerate
    const area2 = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
    if (Math.abs(area2) < 1e-9) continue;
    tris.push(a, b, c);
  }
  if (!tris.length) throw new Error('Tidak ada segitiga terbentuk (cek batas / panjang sisi maksimum)');
  return { pts, tris };
}

export function tinStats(dtm) {
  const { pts, tris } = dtm;
  let area2d = 0, area3d = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const A = pts[tris[i]], B = pts[tris[i + 1]], C = pts[tris[i + 2]];
    area2d += Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) / 2;
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    area3d += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
  }
  const bb = bboxOf(pts);
  return { nPts: pts.length, nTris: tris.length / 3, area2d, area3d, bbox: bb };
}

// Indeks spasial untuk mencari Z di titik XY
export class TinIndex {
  constructor(dtm) {
    this.pts = dtm.pts; this.tris = dtm.tris;
    const bb = bboxOf(dtm.pts); this.bb = bb;
    const nT = dtm.tris.length / 3;
    const n = Math.max(1, Math.ceil(Math.sqrt(nT / 2)));
    this.nx = n; this.ny = n;
    this.cw = (bb[2] - bb[0]) / n || 1; this.ch = (bb[3] - bb[1]) / n || 1;
    this.cells = new Array(n * n);
    for (let t = 0; t < nT; t++) {
      const A = this.pts[this.tris[3 * t]], B = this.pts[this.tris[3 * t + 1]], C = this.pts[this.tris[3 * t + 2]];
      const x0 = Math.min(A[0], B[0], C[0]), x1 = Math.max(A[0], B[0], C[0]);
      const y0 = Math.min(A[1], B[1], C[1]), y1 = Math.max(A[1], B[1], C[1]);
      const i0 = this.ci(x0), i1 = this.ci(x1), j0 = this.cj(y0), j1 = this.cj(y1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i; (this.cells[k] || (this.cells[k] = [])).push(t);
      }
    }
  }
  ci(x) { return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.bb[0]) / this.cw))); }
  cj(y) { return Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.bb[1]) / this.ch))); }
  // segitiga yang memuat titik XY -> [A,B,C] atau null
  locate(x, y) {
    const bb = this.bb;
    if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) return null;
    const list = this.cells[this.cj(y) * this.nx + this.ci(x)];
    if (!list) return null;
    for (const t of list) {
      const A = this.pts[this.tris[3 * t]], B = this.pts[this.tris[3 * t + 1]], C = this.pts[this.tris[3 * t + 2]];
      const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      if (det === 0) continue;
      const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / det;
      const l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / det;
      if (l1 >= -1e-9 && l2 >= -1e-9 && 1 - l1 - l2 >= -1e-9) return [A, B, C];
    }
    return null;
  }
  zAt(x, y) {
    const bb = this.bb;
    if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) return null;
    const list = this.cells[this.cj(y) * this.nx + this.ci(x)];
    if (!list) return null;
    for (const t of list) {
      const A = this.pts[this.tris[3 * t]], B = this.pts[this.tris[3 * t + 1]], C = this.pts[this.tris[3 * t + 2]];
      const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      if (det === 0) continue;
      const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / det;
      const l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / det;
      const l3 = 1 - l1 - l2;
      const e = -1e-9;
      if (l1 >= e && l2 >= e && l3 >= e) return l1 * A[2] + l2 * B[2] + l3 * C[2];
    }
    return null;
  }
}

// ---------- kontur ----------
// hasil: [{z, pts:[[x,y,z]...], closed}]
// opts: zMin, zMax (batas level), base (level acuan, default 0)
export function contourLevels(zlo, zhi, interval, opts = {}) {
  const base = opts.base || 0;
  const lo = Math.max(zlo, opts.zMin ?? -Infinity), hi = Math.min(zhi, opts.zMax ?? Infinity);
  const k0 = Math.ceil((lo - base) / interval - 1e-9), k1 = Math.floor((hi - base) / interval + 1e-9);
  const out = []; for (let k = k0; k <= k1; k++) out.push(+(base + k * interval).toFixed(6));
  return out;
}
export function contours(dtm, interval, opts = {}) {
  const { pts, tris } = dtm;
  if (!(interval > 0)) throw new Error('Interval kontur harus > 0');
  const bb = bboxOf(pts);
  const levels = contourLevels(bb[4], bb[5], interval, opts);
  if (levels.length > 5000) throw new Error(`Terlalu banyak level kontur (${levels.length}), perbesar interval`);
  if (!levels.length) return [];
  const L0 = levels[0], NL = levels.length;
  // segmen dikumpulkan per level: tiap segitiga hanya diperiksa untuk level di rentang Z-nya
  const segsBy = Array.from({ length: NL }, () => []);
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t], ib = tris[t + 1], ic = tris[t + 2];
    const za = pts[ia][2], zb = pts[ib][2], zc = pts[ic][2];
    const lo = Math.min(za, zb, zc), hi = Math.max(za, zb, zc);
    if (hi < L0) continue;
    let k0 = Math.max(0, Math.ceil((lo - L0) / interval - 1e-9)), k1 = Math.min(NL - 1, Math.floor((hi - L0) / interval + 1e-9));
    for (let k = k0; k <= k1; k++) {
      const L = levels[k];
      // titik tepat di level dianggap sedikit di atas → tidak ada segmen ganda / nol
      const ids = [ia, ib, ic]; let h0 = null, h1 = null;
      for (let e = 0; e < 3; e++) {
        const i = ids[e], j = ids[(e + 1) % 3];
        const zi = pts[i][2], zj = pts[j][2];
        const ai = zi >= L, aj = zj >= L;
        if (ai === aj) continue;
        const r = (L - zi) / (zj - zi);
        const P = [pts[i][0] + r * (pts[j][0] - pts[i][0]), pts[i][1] + r * (pts[j][1] - pts[i][1]), L];
        const key = i < j ? i * 4194304 + j : j * 4194304 + i;
        if (h0 === null) h0 = [key, P]; else h1 = [key, P];
      }
      if (h0 && h1) segsBy[k].push(h0[0], h0[1], h1[0], h1[1]);
    }
  }
  const out = [];
  for (let k = 0; k < NL; k++) {
    const S = segsBy[k]; const n = S.length / 4; if (!n) continue;
    const L = levels[k];
    const adj = new Map(), ptOf = new Map();
    for (let i = 0; i < n; i++) {
      for (const o of [0, 2]) { const key = S[4 * i + o]; const a = adj.get(key); if (a) a.push(i); else adj.set(key, [i]); ptOf.set(key, S[4 * i + o + 1]); }
    }
    const used = new Uint8Array(n);
    const walk = (startKey, line) => {
      let key = startKey;
      for (;;) {
        const a = adj.get(key); let si = -1;
        if (a) for (const c of a) if (!used[c]) { si = c; break; }
        if (si < 0) break;
        used[si] = 1;
        key = S[4 * si] === key ? S[4 * si + 2] : S[4 * si];
        line.push(key);
      }
      return line;
    };
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const fwd = walk(S[4 * i + 2], [S[4 * i], S[4 * i + 2]]);
      const back = walk(S[4 * i], []);
      const keys = back.reverse().concat(fwd);
      const closed = keys.length > 3 && keys[0] === keys[keys.length - 1];
      if (closed) keys.pop();
      const P = [];
      for (const key of keys) { const q = ptOf.get(key); const l = P[P.length - 1]; if (!l || Math.abs(l[0] - q[0]) > 1e-9 || Math.abs(l[1] - q[1]) > 1e-9) P.push([q[0], q[1], L]); }
      if (P.length >= 2) out.push({ z: L, closed: closed && P.length > 2, pts: P });
    }
  }
  return out;
}
export function lineLength(pts, closed) {
  let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (closed && pts.length > 2) s += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return s;
}
// penghalusan Chaikin (Z tetap); ujung garis terbuka dipertahankan.
// iter boleh pecahan (mis. 1.4): bagian pecahan = satu iterasi dengan potongan 0.25 × pecahan → perubahan bentuk mulus saat digeser
export function smoothLine(pts, closed, iter = 2) {
  let P = pts;
  const full = Math.floor(iter + 1e-9), frac = iter - full;
  const pass = (q) => {
    const out = []; const n = P.length, m = closed ? n : n - 1;
    if (!closed) out.push(P[0]);
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (closed || i > 0) out.push([(1 - q) * a[0] + q * b[0], (1 - q) * a[1] + q * b[1], a[2]]);
      if (closed || i < m - 1) out.push([q * a[0] + (1 - q) * b[0], q * a[1] + (1 - q) * b[1], b[2]]);
    }
    if (!closed) out.push(P[n - 1]);
    P = out;
  };
  for (let it = 0; it < full; it++) { if (P.length < 3) break; pass(0.25); }
  if (frac > 0.02 && P.length >= 3) pass(0.25 * frac);
  return P;
}
// penyederhanaan Douglas–Peucker (toleransi dalam meter)
export function simplifyLine(pts, closed, tol) {
  if (!(tol > 0) || pts.length < 4) return pts;
  const dp = (P) => {
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
    const st = [[0, P.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = -1, mi = -1;
      const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
      for (let i = a + 1; i < b; i++) {
        let t = L2 ? ((P[i][0] - A[0]) * dx + (P[i][1] - A[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(P[i][0] - A[0] - t * dx, P[i][1] - A[1] - t * dy);
        if (d > md) { md = d; mi = i; }
      }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return P.filter((_, i) => keep[i]);
  };
  if (!closed) return dp(pts);
  // tertutup: bagi di titik terjauh dari titik awal
  let far = 0, fd = -1; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
  const a = dp(pts.slice(0, far + 1)), b = dp(pts.slice(far).concat([pts[0]]));
  const r = a.concat(b.slice(1, -1));
  return r.length >= 3 ? r : pts;
}
const pip = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const inAny = (x, y, polys) => { let c = false; for (const p of polys) if (pip(x, y, p)) c = !c; return c; };
// potong polyline dengan polygon batas → bagian di dalam (mode 'inside') / di luar ('outside')
export function clipPolyline(pts, closed, polys, mode = 'inside') {
  const want = mode !== 'outside';
  const P = closed ? pts.concat([pts[0]]) : pts;
  const pieces = []; let cur = null;
  const flush = () => { if (cur && cur.length >= 2) pieces.push(cur); cur = null; };
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const ts = [0, 1];
    for (const poly of polys) for (let j = 0, k = poly.length - 1; j < poly.length; k = j++) {
      const c = poly[k], d = poly[j];
      const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]];
      const den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-15) continue;
      const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
      if (t > 1e-12 && t < 1 - 1e-12 && u >= 0 && u <= 1) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    for (let m = 0; m < ts.length - 1; m++) {
      const t0 = ts[m], t1 = ts[m + 1]; if (t1 - t0 < 1e-12) continue;
      const tm = (t0 + t1) / 2;
      const ins = inAny(a[0] + tm * (b[0] - a[0]), a[1] + tm * (b[1] - a[1]), polys) === want;
      const at = (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
      if (ins) { if (!cur) cur = [at(t0)]; cur.push(at(t1)); } else flush();
    }
  }
  flush();
  // garis tertutup yang seluruhnya di dalam → tetap tertutup
  if (closed && pieces.length === 1 && pieces[0].length === P.length) return [{ pts: pts.map(p => p.slice()), closed: true }];
  if (closed && pieces.length > 1) {
    const f = pieces[0], l = pieces[pieces.length - 1];
    if (Math.hypot(f[0][0] - l[l.length - 1][0], f[0][1] - l[l.length - 1][1]) < 1e-9) { pieces[0] = l.concat(f.slice(1)); pieces.pop(); }
  }
  return pieces.map(p => ({ pts: p, closed: false }));
}

// ---------- volume ----------
// top: TinIndex, base: TinIndex | number (elevasi)  boundary: poly|null
export function volumeGrid(top, base, opts = {}) {
  const boundary = opts.boundary && opts.boundary.length > 2 ? opts.boundary : null;
  let bb;
  if (boundary) { const b = bboxOf(boundary); bb = [b[0], b[1], b[2], b[3]]; }
  else {
    bb = top.bb.slice(0, 4);
    if (typeof base !== 'number') {
      bb = [Math.max(bb[0], base.bb[0]), Math.max(bb[1], base.bb[1]), Math.min(bb[2], base.bb[2]), Math.min(bb[3], base.bb[3])];
    }
  }
  const W = bb[2] - bb[0], H = bb[3] - bb[1];
  if (!(W > 0 && H > 0)) throw new Error('Area perhitungan kosong (permukaan tidak saling tumpang)');
  let cell = opts.cell > 0 ? opts.cell : Math.max(W, H) / 400;
  // batasi jumlah sel
  while ((W / cell) * (H / cell) > 6e6) cell *= 1.5;
  const nx = Math.ceil(W / cell), ny = Math.ceil(H / cell);
  const ca = cell * cell;
  let cut = 0, fill = 0, area = 0, areaCut = 0, areaFill = 0, areaCommon = 0, n = 0;
  let maxUp = 0, maxDown = 0;
  for (let j = 0; j < ny; j++) {
    const y = bb[1] + (j + 0.5) * cell;
    for (let i = 0; i < nx; i++) {
      const x = bb[0] + (i + 0.5) * cell;
      if (boundary && !pointInPoly(x, y, boundary)) continue;
      const zt = top.zAt(x, y); if (zt == null) continue;
      const zb = typeof base === 'number' ? base : base.zAt(x, y); if (zb == null) continue;
      const d = zt - zb; n++; area += ca;
      if (Math.abs(d) <= ZERO_TOL) areaCommon += ca;
      else if (d > 0) { cut += d * ca; areaCut += ca; if (d > maxUp) maxUp = d; }
      else { fill += -d * ca; areaFill += ca; if (-d > maxDown) maxDown = -d; }
    }
  }
  if (!n) throw new Error('Tidak ada sel yang valid – permukaan tidak tumpang tindih / di luar batas');
  return { cut, fill, net: cut - fill, area, areaCut, areaFill, areaCommon, cell, cells: n, maxUp, maxDown };
}

// ---------- penampang ----------
// sampel profil DTM sepanjang garis A-B
export function profileDTM(index, A, B, n = 600) {
  const L = dist2(A, B); const out = [];
  let seg = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const x = A[0] + t * (B[0] - A[0]), y = A[1] + t * (B[1] - A[1]);
    const z = index.zAt(x, y);
    if (z == null) { if (seg.length) { out.push(seg); seg = []; } continue; }
    seg.push([t * L, z]);
  }
  if (seg.length) out.push(seg);
  return out; // array of polylines [[ch,z],...]
}
// titik potong string dengan garis penampang
export function sectionHits(A, B, pts, closed) {
  const L = dist2(A, B); const hits = [];
  const n = pts.length; const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const r = segIntersect(A, B, p, q);
    if (r) hits.push([r.t * L, (p[2] || 0) + r.u * ((q[2] || 0) - (p[2] || 0))]);
  }
  return hits;
}

// ---------- warna elevasi ----------
const RAMP = [
  [0.0, [37, 99, 235]], [0.25, [6, 182, 212]], [0.5, [16, 185, 129]],
  [0.75, [234, 179, 8]], [1.0, [220, 38, 38]]
];
export function rampColor(t) {
  t = Math.max(0, Math.min(1, isFinite(t) ? t : 0));
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [t0, c0] = RAMP[i - 1], [t1, c1] = RAMP[i];
      const f = (t - t0) / (t1 - t0);
      return [c0[0] + f * (c1[0] - c0[0]), c0[1] + f * (c1[1] - c0[1]), c0[2] + f * (c1[2] - c0[2])];
    }
  }
  return RAMP[RAMP.length - 1][1];
}

// =====================================================================
// VOLUME EKSAK — perpotongan segitiga TIN (metode prisma segitiga)
// Setiap segitiga permukaan atas dipotong dengan segitiga permukaan acuan
// (dan segitiga batas). Di dalam tiap poligon hasil potongan, selisih
// Z kedua permukaan adalah fungsi linear, sehingga volume = luas × selisih
// di titik berat (eksak). Poligon dibelah pada garis selisih = 0 untuk
// memisahkan cut dan fill secara tepat.
// =====================================================================
function clipConvex(subj, clip) {
  let out = subj;
  const n = clip.length;
  for (let i = 0; i < n && out.length; i++) {
    const A = clip[i], B = clip[(i + 1) % n];
    const ex = B[0] - A[0], ey = B[1] - A[1];
    const inp = out; out = [];
    const m = inp.length;
    for (let j = 0; j < m; j++) {
      const P = inp[j], Q = inp[(j + 1) % m];
      const sp = ex * (P[1] - A[1]) - ey * (P[0] - A[0]);
      const sq = ex * (Q[1] - A[1]) - ey * (Q[0] - A[0]);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
    }
  }
  return out;
}
function halfPlane(poly, a, b, c, sgn) {
  const out = []; const m = poly.length;
  for (let j = 0; j < m; j++) {
    const P = poly[j], Q = poly[(j + 1) % m];
    const sp = sgn * (a * P[0] + b * P[1] + c), sq = sgn * (a * Q[0] + b * Q[1] + c);
    if (sp >= 0) out.push(P);
    if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
  }
  return out;
}
function areaCentroid(poly) {
  let A = 0, cx = 0, cy = 0; const m = poly.length;
  for (let i = 0; i < m; i++) {
    const p = poly[i], q = poly[(i + 1) % m];
    const cr = p[0] * q[1] - q[0] * p[1];
    A += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr;
  }
  if (Math.abs(A) < 1e-14) return [0, 0, 0];
  return [Math.abs(A / 2), cx / (3 * A), cy / (3 * A)];
}
function planeOf(A, B, C) {
  const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
  if (Math.abs(det) < 1e-12) return null;
  const a = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / det;
  const b = ((C[2] - A[2]) * (B[0] - A[0]) - (B[2] - A[2]) * (C[0] - A[0])) / det;
  return [a, b, A[2] - a * A[0] - b * A[1]];
}
const ccw = (t) => (((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) < 0 ? [t[0], t[2], t[1]] : t);

class TriBuckets {
  constructor(tris) { // tris: [{p:[[x,y],..3], bb:[x0,y0,x1,y1], ...}]
    this.tris = tris;
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const t of tris) { bb[0] = Math.min(bb[0], t.bb[0]); bb[1] = Math.min(bb[1], t.bb[1]); bb[2] = Math.max(bb[2], t.bb[2]); bb[3] = Math.max(bb[3], t.bb[3]); }
    this.bb = bb;
    const n = Math.max(1, Math.ceil(Math.sqrt(tris.length / 2)));
    this.n = n; this.cw = (bb[2] - bb[0]) / n || 1; this.ch = (bb[3] - bb[1]) / n || 1;
    this.cells = new Array(n * n);
    tris.forEach((t, k) => this.cellsOf(t.bb, (c) => (this.cells[c] || (this.cells[c] = [])).push(k)));
    this.stamp = new Int32Array(tris.length); this.mark = 0;
  }
  cellsOf(b, fn) {
    const n = this.n, cl = (v) => Math.max(0, Math.min(n - 1, v));
    const i0 = cl(Math.floor((b[0] - this.bb[0]) / this.cw)), i1 = cl(Math.floor((b[2] - this.bb[0]) / this.cw));
    const j0 = cl(Math.floor((b[1] - this.bb[1]) / this.ch)), j1 = cl(Math.floor((b[3] - this.bb[1]) / this.ch));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i);
  }
  query(b) {
    const out = [];
    if (b[2] < this.bb[0] || b[0] > this.bb[2] || b[3] < this.bb[1] || b[1] > this.bb[3]) return out;
    this.mark++;
    this.cellsOf(b, (c) => {
      const L = this.cells[c]; if (!L) return;
      for (const k of L) {
        if (this.stamp[k] === this.mark) continue; this.stamp[k] = this.mark;
        const t = this.tris[k].bb;
        if (t[2] < b[0] || t[0] > b[2] || t[3] < b[1] || t[1] > b[3]) continue;
        out.push(this.tris[k]);
      }
    });
    return out;
  }
}
function triList(dtm, ox, oy) {
  const out = [];
  for (let i = 0; i < dtm.tris.length; i += 3) {
    const A = dtm.pts[dtm.tris[i]], B = dtm.pts[dtm.tris[i + 1]], C = dtm.pts[dtm.tris[i + 2]];
    const a = [A[0] - ox, A[1] - oy, A[2]], b = [B[0] - ox, B[1] - oy, B[2]], c = [C[0] - ox, C[1] - oy, C[2]];
    const pl = planeOf(a, b, c); if (!pl) continue;
    const p = ccw([a, b, c]);
    out.push({ p, pl, bb: [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1])] });
  }
  return out;
}
// triangulasi poligon sederhana (ear clipping) -> daftar segitiga CCW [[x,y]x3]
export function triangulatePolygon(poly) {
  let pts = poly.map(p => [p[0], p[1]]);
  // buang titik duplikat berurutan
  pts = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9; });
  if (pts.length < 3) return [];
  let area = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; }
  if (area < 0) pts.reverse();
  const idx = pts.map((_, i) => i); const out = [];
  const isEar = (i0, i1, i2) => {
    const A = pts[i0], B = pts[i1], C = pts[i2];
    if ((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) <= 1e-12) return false;
    for (const k of idx) {
      if (k === i0 || k === i1 || k === i2) continue;
      const P = pts[k];
      const d1 = (B[0] - A[0]) * (P[1] - A[1]) - (B[1] - A[1]) * (P[0] - A[0]);
      const d2 = (C[0] - B[0]) * (P[1] - B[1]) - (C[1] - B[1]) * (P[0] - B[0]);
      const d3 = (A[0] - C[0]) * (P[1] - C[1]) - (A[1] - C[1]) * (P[0] - C[0]);
      if (d1 >= 0 && d2 >= 0 && d3 >= 0) return false;
    }
    return true;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 100000) {
    let found = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (isEar(a, b, c)) { out.push([pts[a], pts[b], pts[c]]); idx.splice(i, 1); found = true; break; }
    }
    if (!found) { // poligon tidak sederhana: potong paksa
      const a = idx[0], b = idx[1], c = idx[2];
      out.push(ccw([pts[a], pts[b], pts[c]])); idx.splice(1, 1);
    }
  }
  if (idx.length === 3) out.push(ccw([pts[idx[0]], pts[idx[1]], pts[idx[2]]]));
  return out;
}

// Batas tebal nol (m): hanya untuk sisa pembulatan angka komputer (orde 1e-12 m) pada segitiga yang sama di kedua DTM,
// jauh di bawah ketelitian ukur apa pun — bukan toleransi lapangan. Sama dengan yang dipakai cutFillOutputs.
export const ZERO_TOL = 1e-6;
// top: dtm, base: dtm | number ; boundaries: [{name, pts}] (opsional)
export function volumeExact(top, base, boundaries = null, opts = {}) {
  const bbTop = bboxOf(top.pts);
  const ox = bbTop[0], oy = bbTop[1];
  const T = triList(top, ox, oy);
  const basePlane = typeof base === 'number';
  const BB = basePlane ? null : new TriBuckets(triList(base, ox, oy));
  const bnds = boundaries && boundaries.length ? boundaries.map(b => {
    const tris = triangulatePolygon(b.pts.map(p => [p[0] - ox, p[1] - oy]));
    const bb = bboxOf(tris.flat());
    return { name: b.name, tris, bb };
  }) : null;
  // Luas plan (proyeksi horizontal) dan luas permukaan miring (3D) dihitung bersamaan: dalam satu sel
  // perpotongan kedua permukaan berupa bidang, sehingga luas miring = luas plan × √(1 + gx² + gy²) — eksak.
  // Luas tidak berubah (areaCommon): potongan yang tebalnya nol di semua titik sudutnya (|Z1 − Z2| ≤ ZERO_TOL, mis. segitiga
  // identik di kedua DTM). Tidak masuk cut maupun fill, sehingga luas cut + fill + tidak berubah = luas total (tanpa dihitung ganda).
  const AK = ['cut', 'fill', 'area', 'areaCut', 'areaFill', 'areaCommon', 'area3dTop', 'area3dBase', 'areaCut3dTop', 'areaFill3dTop', 'areaCut3dBase', 'areaFill3dBase', 'areaCommon3dTop', 'areaCommon3dBase'];
  const mk = () => { const o = { maxCut: 0, maxFill: 0 }; for (const k of AK) o[k] = 0; return o; };
  const parts = bnds ? bnds.map(() => mk()) : [mk()];
  // kumpulkan potongan area cut / fill (untuk batas polygon & solid) bila diminta
  const col = opts.collect ? { ox, oy, cut: [], fill: [] } : null;
  const acc = (R, poly, pl, tp, bp) => {
    const a = pl[0], b = pl[1], c = pl[2];
    const ft = Math.sqrt(1 + tp[0] * tp[0] + tp[1] * tp[1]), fb = bp ? Math.sqrt(1 + bp[0] * bp[0] + bp[1] * bp[1]) : 1;
    const [A0] = areaCentroid(poly); if (A0 <= 0) return;
    R.area += A0; R.area3dTop += A0 * ft; R.area3dBase += A0 * fb;
    // tebal nol di semua sudut → bidang berimpit di seluruh potongan (bidang linear): bukan cut, bukan fill
    if (poly.every(p => Math.abs(a * p[0] + b * p[1] + c) <= ZERO_TOL)) { R.areaCommon += A0; R.areaCommon3dTop += A0 * ft; R.areaCommon3dBase += A0 * fb; return; }
    const pos = halfPlane(poly, a, b, c, 1);
    if (pos.length > 2) { const [Ap, cx, cy] = areaCentroid(pos); if (Ap > 0) { R.cut += Ap * (a * cx + b * cy + c); R.areaCut += Ap; R.areaCut3dTop += Ap * ft; R.areaCut3dBase += Ap * fb; if (col) col.cut.push({ poly: pos, tp, bp }); } }
    const neg = halfPlane(poly, a, b, c, -1);
    if (neg.length > 2) { const [An, cx, cy] = areaCentroid(neg); if (An > 0) { R.fill -= An * (a * cx + b * cy + c); R.areaFill += An; R.areaFill3dTop += An * ft; R.areaFill3dBase += An * fb; if (col) col.fill.push({ poly: neg, tp, bp }); } }
    for (const p of poly) { const d = a * p[0] + b * p[1] + c; if (d > R.maxCut) R.maxCut = d; if (-d > R.maxFill) R.maxFill = -d; }
  };
  for (const t of T) {
    const cands = basePlane ? [{ p: t.p, pl: [0, 0, base] }] : BB.query(t.bb);
    for (const s of cands) {
      const poly = basePlane ? t.p.map(q => [q[0], q[1]]) : clipConvex(t.p.map(q => [q[0], q[1]]), s.p);
      if (poly.length < 3) continue;
      const d = [t.pl[0] - s.pl[0], t.pl[1] - s.pl[1], t.pl[2] - s.pl[2]];
      if (!bnds) { acc(parts[0], poly, d, t.pl, s.pl); continue; }
      const pb = bboxOf(poly);
      bnds.forEach((B, k) => {
        if (pb[2] < B.bb[0] || pb[0] > B.bb[2] || pb[3] < B.bb[1] || pb[1] > B.bb[3]) return;
        for (const tri of B.tris) {
          const q = clipConvex(poly, tri);
          if (q.length > 2) acc(parts[k], q, d, t.pl, s.pl);
        }
      });
    }
  }
  const total = mk();
  parts.forEach(p => { for (const k of AK) total[k] += p[k]; total.maxCut = Math.max(total.maxCut, p.maxCut); total.maxFill = Math.max(total.maxFill, p.maxFill); });
  const fin = (r) => ({ ...r, net: r.cut - r.fill });
  if (!(total.area > 0)) throw new Error('Tidak ada area tumpang tindih antara permukaan / batas');
  return { total: fin(total), parts: bnds ? parts.map((p, k) => ({ name: bnds[k].name, ...fin(p) })) : null, pieces: col };
}
// ---------- batas polygon & solid area CUT / FILL dari potongan volumeExact (opts.collect) ----------
// Potongan bersebelahan berbagi sisi yang sama (tanpa T-junction), sehingga batas = sisi yang hanya dimiliki satu potongan.
// rings: cincin tertutup [[x,y,z]] (luar berlawanan jarum jam, lubang searah jarum jam; Z = permukaan 1)
// solid: mesh tertutup { pts, tris } — atas = permukaan 1, bawah = permukaan 2, dinding tegak di batas luar
export function cutFillOutputs(col, kind, snap = 1e-4) {
  const L = col[kind] || [], ox = col.ox, oy = col.oy;
  const key = (x, y) => Math.round(x / snap) + ',' + Math.round(y / snap);
  const zOf = (pl, x, y) => pl[0] * x + pl[1] * y + pl[2];
  const edges = new Map();   // "ka|kb" → { a, b, za, zb, ba, bb }
  const pts = [], tris = [], top = new Map(), bot = new Map();
  const vTop = (x, y, z) => { const k = key(x, y); let i = top.get(k); if (i === undefined) { i = pts.length; pts.push([x + ox, y + oy, z]); top.set(k, i); } return i; };
  const vBot = (x, y, z) => { const k = key(x, y); let i = bot.get(k); if (i === undefined) { i = pts.length; pts.push([x + ox, y + oy, z]); bot.set(k, i); } return i; };
  let area = 0;
  for (const pc of L) {
    let P = pc.poly; let s2 = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s2 += p[0] * q[1] - q[0] * p[1]; }
    if (Math.abs(s2) < 1e-14) continue;
    { const bq = pc.bp || [0, 0, 0]; if (P.every(p => Math.abs(zOf(pc.tp, p[0], p[1]) - zOf(bq, p[0], p[1])) < 1e-6)) continue; }   // tebal nol (permukaan berimpit) → bukan cut / fill
    if (s2 < 0) P = P.slice().reverse(); area += Math.abs(s2) / 2;
    // buang titik ganda (setelah dibulatkan)
    const Q = []; for (const p of P) { if (!Q.length || key(Q[Q.length - 1][0], Q[Q.length - 1][1]) !== key(p[0], p[1])) Q.push(p); }
    if (Q.length > 2 && key(Q[0][0], Q[0][1]) === key(Q[Q.length - 1][0], Q[Q.length - 1][1])) Q.pop();
    if (Q.length < 3) continue;
    const bp = pc.bp || [0, 0, 0];
    const it = Q.map(p => vTop(p[0], p[1], zOf(pc.tp, p[0], p[1]))), ib = Q.map(p => vBot(p[0], p[1], zOf(bp, p[0], p[1])));
    for (let i = 1; i < Q.length - 1; i++) { tris.push(it[0], it[i], it[i + 1]); tris.push(ib[0], ib[i + 1], ib[i]); }
    for (let i = 0; i < Q.length; i++) {
      const a = Q[i], b = Q[(i + 1) % Q.length], ka = key(a[0], a[1]), kb = key(b[0], b[1]);
      const rk = kb + '|' + ka;
      if (edges.has(rk)) { edges.delete(rk); continue; }   // sisi bersama → bukan batas
      edges.set(ka + '|' + kb, { ka, kb, a, b, ta: it[i], tb: it[(i + 1) % Q.length], ba: ib[i], bb: ib[(i + 1) % Q.length] });
    }
  }
  // dinding tegak di sepanjang batas (diabaikan bila tebal nol: garis nol cut/fill)
  for (const e of edges.values()) {
    const ha = Math.abs(pts[e.ta][2] - pts[e.ba][2]), hb = Math.abs(pts[e.tb][2] - pts[e.bb][2]);
    if (ha < 1e-9 && hb < 1e-9) continue;
    if (ha > 1e-9) tris.push(e.ta, e.ba, e.bb); if (hb > 1e-9) tris.push(e.ta, e.bb, e.tb);
  }
  // rangkai sisi batas menjadi cincin
  const from = new Map(); for (const e of edges.values()) { if (!from.has(e.ka)) from.set(e.ka, []); from.get(e.ka).push(e); }
  const used = new Set(), rings = [];
  for (const e0 of edges.values()) {
    if (used.has(e0)) continue;
    const R = []; let e = e0; let guard = 0;
    while (e && !used.has(e) && guard++ < 1e7) {
      used.add(e); R.push([e.a[0] + ox, e.a[1] + oy, pts[e.ta][2]]);
      const nx = (from.get(e.kb) || []).filter(x => !used.has(x)); e = nx[0] || null;
    }
    if (R.length >= 3) rings.push(simplifyRing(R));
  }
  return { rings: rings.filter(r => r.length >= 3), solid: { pts, tris }, area };
}
// buang titik segaris (tegak lurus < 1e-7 m) pada cincin tertutup
function simplifyRing(R) {
  let P = R.slice(); let changed = true;
  while (changed && P.length > 3) {
    changed = false;
    for (let i = 0; i < P.length && P.length > 3; i++) {
      const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const zl = Math.abs(((b[2] - a[2]) * Math.hypot(c[0] - a[0], c[1] - a[1])) - ((c[2] - a[2]) * Math.hypot(b[0] - a[0], b[1] - a[1])));
      if (Math.abs(cr) / L < 1e-7 && zl < 1e-6 * L) { P.splice(i, 1); i--; changed = true; }
    }
  }
  return P;
}
// volume mesh tertutup (teorema divergensi) — untuk memeriksa solid
export function meshVolume(pts, tris) { let v = 0; const o = pts[0] || [0, 0, 0]; const r = (p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; for (let i = 0; i < tris.length; i += 3) { const a = r(pts[tris[i]]), b = r(pts[tris[i + 1]]), c = r(pts[tris[i + 2]]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; }
