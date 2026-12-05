// MineGeo - Trim & Extend ala AutoCAD (geometri murni, tanpa DOM — diuji di tests/accuracy.mjs)
//
// Perpotongan dihitung di bidang XY (plan), seperti TRIM / EXTEND AutoCAD pada tampilan plan.
// Elevasi titik potong / titik perpanjangan diatur oleh zMode:
//   'follow' — ikut kemiringan garis yang dipotong / diperpanjang (Z diinterpolasi / grade segmen ujung diteruskan)
//   'keep'   — tidak ikut kemiringan: Z sama dengan vertex terdekat yang dipertahankan / Z titik ujung
//   'edge'   — Z diambil dari garis batas (cutting / boundary edge) di titik potong
// Posisi pada string dinyatakan sebagai parameter s = indeks segmen + t (0 ≤ t ≤ 1).

const EPS = 1e-9;
const zOf = (p) => +p[2] || 0;
const cp = (p) => [+p[0], +p[1], zOf(p), p[3] || ''];

// semua segmen garis dari daftar objek → [{ a, b, item, seg, x0, y0, x1, y1 }]
export function edgesOf(items) {
  const out = [];
  for (const it of items) {
    if (!it || it.type !== 'line' || it.pts.length < 2) continue;
    const n = it.pts.length, m = n - 1 + (it.closed ? 1 : 0);
    for (let i = 0; i < m; i++) {
      const a = it.pts[i], b = it.pts[(i + 1) % n];
      out.push({ a, b, item: it, seg: i, x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) });
    }
  }
  return out;
}

function bboxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return { x0, y0, x1, y1 };
}
// perpotongan dua segmen a-b dan c-d (termasuk ujung), toleransi kecil di tepi
function segX(a, b, c, d) {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
  const den = r0 * s1 - r1 * s0;
  const L = Math.hypot(r0, r1) * Math.hypot(s0, s1);
  if (!L || Math.abs(den) <= 1e-12 * L) return null;   // sejajar / segmen nol
  const qp0 = c[0] - a[0], qp1 = c[1] - a[1];
  const t = (qp0 * s1 - qp1 * s0) / den, u = (qp0 * r1 - qp1 * r0) / den;
  const e = 1e-10;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { t: Math.min(1, Math.max(0, t)), u: Math.min(1, Math.max(0, u)) };
}

// titik-titik potong string `item` dengan segmen batas → [{ s, ze }] terurut menurut s (ze = Z garis batas di titik itu)
// Segmen milik string itu sendiri ikut menjadi batas (perpotongan diri), kecuali segmen yang sama / bersebelahan.
export function hitsOn(item, edges) {
  const P = item.pts, n = P.length;
  if (item.type !== 'line' || n < 2) return [];
  const m = n - 1 + (item.closed ? 1 : 0);
  const bb = bboxOf(P), pad = 1e-6;
  const near = edges.filter(e => !(e.x1 < bb.x0 - pad || e.x0 > bb.x1 + pad || e.y1 < bb.y0 - pad || e.y0 > bb.y1 + pad));
  const hits = [];
  for (let i = 0; i < m; i++) {
    const A = P[i], B = P[(i + 1) % n];
    const sx0 = Math.min(A[0], B[0]) - pad, sx1 = Math.max(A[0], B[0]) + pad, sy0 = Math.min(A[1], B[1]) - pad, sy1 = Math.max(A[1], B[1]) + pad;
    for (const e of near) {
      if (e.x1 < sx0 || e.x0 > sx1 || e.y1 < sy0 || e.y0 > sy1) continue;
      if (e.item === item) {
        const d = Math.abs(e.seg - i);
        if (d <= 1 || (item.closed && d === m - 1)) continue;   // segmen sendiri / bersebelahan
      }
      const x = segX(A, B, e.a, e.b); if (!x) continue;
      hits.push({ s: i + x.t, ze: zOf(e.a) + x.u * (zOf(e.b) - zOf(e.a)) });
    }
  }
  hits.sort((p, q) => p.s - q.s);
  // titik potong ganda (mis. vertex batas tepat di garis) digabung; untuk garis terbuka ujungnya sendiri bukan titik potong
  const L = item.closed ? n : n - 1, out = [];
  for (const h of hits) {
    if (item.closed) { if (h.s >= L - EPS) h.s = 0; }
    else if (h.s <= 1e-7 || h.s >= L - 1e-7) continue;
    if (out.length && Math.abs(out[out.length - 1].s - h.s) < 1e-7) continue;
    out.push(h);
  }
  if (item.closed && out.length > 1 && Math.abs(out[out.length - 1].s - out[0].s) < 1e-7) out.pop();
  return out.sort((p, q) => p.s - q.s);
}

// titik pada string di parameter s (XY & Z diinterpolasi linear pada segmennya)
function at(P, closed, s) {
  const n = P.length, m = n - 1 + (closed ? 1 : 0);
  let i = Math.floor(s + 1e-12); if (i >= m) i = m - 1; if (i < 0) i = 0;
  const t = s - i, A = P[i % n], B = P[(i + 1) % n];
  if (t <= 1e-12) return { p: cp(A), vtx: i % n };
  if (t >= 1 - 1e-12) return { p: cp(B), vtx: (i + 1) % n };
  return { p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), zOf(A) + t * (zOf(B) - zOf(A)), ''], vtx: -1 };
}
// titik potong dengan aturan Z; kept = indeks vertex terdekat yang dipertahankan (untuk zMode 'keep' & deskripsi)
function cutPoint(P, closed, h, kept, zMode) {
  const r = at(P, closed, h.s);
  if (r.vtx >= 0) return r.p;   // tepat di vertex: vertex dipakai apa adanya
  const K = P[kept];
  if (zMode === 'keep') r.p[2] = zOf(K);
  else if (zMode === 'edge') r.p[2] = h.ze;
  r.p[3] = K[3] || '';
  return r.p;
}
// potongan string dari s0 ke s1 (s1 > s0; untuk string tertutup boleh > n, indeks diputar)
function piece(P, closed, h0, h1, zMode) {
  const n = P.length, out = [];
  const s0 = h0.s, s1 = h1.s;
  const sm = (s) => closed ? ((s % n) + n) % n : s;
  const k0 = Math.floor(s0 + 1e-9) + 1, k1 = Math.ceil(s1 - 1e-9) - 1;
  out.push(h0.cut ? cutPoint(P, closed, { ...h0, s: sm(s0) }, k0 % n, zMode) : at(P, closed, sm(s0)).p);
  for (let k = k0; k <= k1; k++) out.push(cp(P[k % n]));
  out.push(h1.cut ? cutPoint(P, closed, { ...h1, s: sm(s1) }, ((Math.max(k1, k0 - 1) % n) + n) % n, zMode) : at(P, closed, sm(s1)).p);
  // titik berurutan yang sama (potong tepat di vertex) dibuang
  const res = [out[0]];
  for (let i = 1; i < out.length; i++) { const a = res[res.length - 1], b = out[i]; if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9 || Math.abs(zOf(a) - zOf(b)) > 1e-9) res.push(b); }
  return res;
}

// Rencana TRIM: bagian string antara dua titik potong terdekat di kiri & kanan posisi klik (pickS) dibuang.
// Hasil: null (tidak ada batas yang memotong) atau { pieces: [pts...], removed: [[x,y,z]...], prev, next }
export function planTrim(item, pickS, edges, zMode = 'follow', hits = null) {
  const P = item.pts, n = P.length;
  if (item.type !== 'line' || n < 2) return null;
  const H = hits || hitsOn(item, edges);
  if (!H.length) return null;
  const L = item.closed ? n : n - 1;
  pickS = Math.min(L, Math.max(0, pickS));
  if (!item.closed) {
    let prev = null, next = null;
    for (const h of H) { if (h.s < pickS - 1e-9) prev = h; else if (h.s > pickS + 1e-9 && !next) next = h; }
    if (!prev && !next) return null;
    const start = { s: 0 }, end = { s: L };
    const pieces = [];
    if (prev) pieces.push(piece(P, false, start, { ...prev, cut: true }, zMode));
    if (next) pieces.push(piece(P, false, { ...next, cut: true }, end, zMode));
    const removed = piece(P, false, prev ? { ...prev } : start, next ? { ...next } : end, 'follow');
    return { pieces: pieces.filter(p => p.length >= 2), removed, prev, next };
  }
  // tertutup: perlu ≥ 2 titik potong; hasil satu garis terbuka dari titik potong berikut memutar ke titik potong sebelum
  if (H.length < 2) return null;
  let prev = null, next = null;
  for (const h of H) { if (h.s < pickS - 1e-9) prev = h; else if (h.s > pickS + 1e-9 && !next) next = h; }
  if (!prev) prev = H[H.length - 1];
  if (!next) next = H[0];
  if (prev === next) return null;
  const keepTo = prev.s > next.s ? prev.s : prev.s + n;
  const kept = piece(P, true, { ...next, cut: true }, { ...prev, s: keepTo, cut: true }, zMode);
  const remTo = next.s > prev.s ? next.s : next.s + n;
  const removed = piece(P, true, { ...prev }, { ...next, s: remTo }, 'follow');
  return { pieces: kept.length >= 2 ? [kept] : [], removed, prev, next, closed: true };
}

// Rencana EXTEND: ujung string terbuka (end = 'start' | 'end') diperpanjang searah segmen ujung sampai garis batas terdekat.
// Hasil: null atau { end, from, p:[x,y,z,desc], dist, move } — move = true: titik ujung dipindah (zMode 'follow', segmen
// ujung tetap lurus & grade sama, seperti AutoCAD); false: vertex baru ditambahkan di titik perpanjangan.
export function planExtend(item, end, edges, zMode = 'follow') {
  const P = item.pts, n = P.length;
  if (item.type !== 'line' || item.closed || n < 2) return null;
  const iE = end === 'start' ? 0 : n - 1, dir = end === 'start' ? 1 : -1;
  const E = P[iE];
  let j = iE + dir; while (j >= 0 && j < n && Math.hypot(P[j][0] - E[0], P[j][1] - E[1]) < 1e-9) j += dir;
  if (j < 0 || j >= n) return null;   // semua titik berimpit di XY
  const Q = P[j];
  const len = Math.hypot(E[0] - Q[0], E[1] - Q[1]);
  const dx = (E[0] - Q[0]) / len, dy = (E[1] - Q[1]) / len;
  const grade = (zOf(E) - zOf(Q)) / len;
  // segmen ujung string itu sendiri (dan yang menempel pada titik ujung) tidak dijadikan batas
  const lo = Math.min(iE, j), hi = Math.max(iE, j);
  let best = null;
  for (const e of edges) {
    if (e.item === item && e.seg >= lo - 1 && e.seg < hi + 1) continue;
    const s0 = e.b[0] - e.a[0], s1 = e.b[1] - e.a[1];
    const den = dx * s1 - dy * s0;
    const sl = Math.hypot(s0, s1); if (!sl || Math.abs(den) <= 1e-12 * sl) continue;
    const qx = e.a[0] - E[0], qy = e.a[1] - E[1];
    const d = (qx * s1 - qy * s0) / den, u = (qx * dy - qy * dx) / den;
    if (d <= 1e-7 || u < -1e-10 || u > 1 + 1e-10) continue;
    if (!best || d < best.d) best = { d, u: Math.min(1, Math.max(0, u)), e };
  }
  if (!best) return null;
  const x = E[0] + dx * best.d, y = E[1] + dy * best.d;
  const ze = zOf(best.e.a) + best.u * (zOf(best.e.b) - zOf(best.e.a));
  const z = zMode === 'keep' ? zOf(E) : zMode === 'edge' ? ze : zOf(E) + grade * best.d;
  return { end, from: cp(E), p: [x, y, z, E[3] || ''], dist: best.d, move: zMode === 'follow' };
}
export function applyExtend(item, plan) {
  if (!plan) return false;
  if (plan.move) { const i = plan.end === 'start' ? 0 : item.pts.length - 1; const p = item.pts[i]; p[0] = plan.p[0]; p[1] = plan.p[1]; p[2] = plan.p[2]; }
  else if (plan.end === 'start') item.pts.unshift(plan.p.slice());
  else item.pts.push(plan.p.slice());
  return true;
}
// ujung mana yang diperpanjang bila string diklik di parameter s: ujung terdekat menurut panjang sepanjang string
export function nearEnd(item, s) {
  const P = item.pts, n = P.length; let a = 0, b = 0;
  for (let i = 0; i < n - 1; i++) { const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); if (i < Math.floor(s)) a += d; else if (i === Math.floor(s)) { a += d * (s - i); b += d * (1 - (s - i)); } else b += d; }
  return a <= b ? 'start' : 'end';
}

// titik potong dua garis di dekat kursor (untuk snap intersection): segmen dalam koordinat layar
// (pa, pb, qa, qb = [sx, sy]) → { t, u } atau null
export function screenX(pa, pb, qa, qb) { return segX(pa, pb, qa, qb); }
