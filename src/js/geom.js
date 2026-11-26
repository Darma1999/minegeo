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
export function contours(dtm, interval, opts = {}) {
  const { pts, tris } = dtm;
  if (!(interval > 0)) throw new Error('Interval kontur harus > 0');
  const bb = bboxOf(pts);
  const zMin = opts.zMin ?? Math.ceil(bb[4] / interval) * interval;
  const zMax = opts.zMax ?? bb[5];
  const levels = [];
  for (let z = zMin; z <= zMax + 1e-9; z += interval) levels.push(+z.toFixed(6));
  if (levels.length > 2000) throw new Error('Terlalu banyak level kontur, perbesar interval');
  const out = [];
  for (const L of levels) {
    // segmen per segitiga, kunci endpoint = id sisi
    const segs = []; // [keyA, ptA, keyB, ptB]
    for (let t = 0; t < tris.length; t += 3) {
      const ids = [tris[t], tris[t + 1], tris[t + 2]];
      const hits = [];
      for (let e = 0; e < 3; e++) {
        const i = ids[e], j = ids[(e + 1) % 3];
        const zi = pts[i][2], zj = pts[j][2];
        const ai = zi > L, aj = zj > L;
        if (ai === aj) continue;
        const r = (L - zi) / (zj - zi);
        const P = [pts[i][0] + r * (pts[j][0] - pts[i][0]), pts[i][1] + r * (pts[j][1] - pts[i][1]), L];
        hits.push([i < j ? i + '_' + j : j + '_' + i, P]);
      }
      if (hits.length === 2) segs.push([hits[0][0], hits[0][1], hits[1][0], hits[1][1]]);
    }
    if (!segs.length) continue;
    // gabungkan segmen jadi polyline
    const adj = new Map();
    segs.forEach((s, idx) => {
      for (const k of [s[0], s[2]]) { (adj.get(k) || adj.set(k, []).get(k)).push(idx); }
    });
    const used = new Uint8Array(segs.length);
    const ptOf = new Map(); segs.forEach(s => { ptOf.set(s[0], s[1]); ptOf.set(s[2], s[3]); });
    const walk = (startKey, line) => {
      let key = startKey;
      for (;;) {
        const nexts = (adj.get(key) || []).filter(i => !used[i]);
        if (!nexts.length) break;
        const si = nexts[0]; used[si] = 1;
        const s = segs[si];
        key = s[0] === key ? s[2] : s[0];
        line.push(key);
      }
      return line;
    };
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const s = segs[i];
      const fwd = walk(s[2], [s[0], s[2]]);
      const back = walk(s[0], []);
      const keys = back.reverse().concat(fwd);
      const closed = keys.length > 3 && keys[0] === keys[keys.length - 1];
      if (closed) keys.pop();
      out.push({ z: L, closed, pts: keys.map(k => ptOf.get(k).slice()) });
    }
  }
  return out;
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
  let cut = 0, fill = 0, area = 0, areaCut = 0, areaFill = 0, n = 0;
  let maxUp = 0, maxDown = 0;
  for (let j = 0; j < ny; j++) {
    const y = bb[1] + (j + 0.5) * cell;
    for (let i = 0; i < nx; i++) {
      const x = bb[0] + (i + 0.5) * cell;
      if (boundary && !pointInPoly(x, y, boundary)) continue;
      const zt = top.zAt(x, y); if (zt == null) continue;
      const zb = typeof base === 'number' ? base : base.zAt(x, y); if (zb == null) continue;
      const d = zt - zb; n++; area += ca;
      if (d > 0) { cut += d * ca; areaCut += ca; if (d > maxUp) maxUp = d; }
      else if (d < 0) { fill += -d * ca; areaFill += ca; if (-d > maxDown) maxDown = -d; }
    }
  }
  if (!n) throw new Error('Tidak ada sel yang valid – permukaan tidak tumpang tindih / di luar batas');
  return { cut, fill, net: cut - fill, area, areaCut, areaFill, cell, cells: n, maxUp, maxDown };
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
