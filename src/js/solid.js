// MineGeo - SOLID 3D (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
//
// Solid = mesh segitiga TERTUTUP { pts:[[x,y,z]], tris:[i,j,k,…] } dengan normal menghadap ke luar. Disimpan sebagai
// DTM bertanda `solid` (sama seperti solid cut/fill), sehingga tampil, disimpan & diekspor seperti DTM.
//
//  extrudeSolid(ring, top, bot, o)  → solid dari polygon tertutup: atas & bawah masing-masing dari
//                                      { mode:'poly' } Z polygon • { mode:'elev', z } elevasi tetap •
//                                      { mode:'offset', d } Z polygon + d (mis. -5 = 5 m di bawah polygon) •
//                                      { mode:'dtm', zAt(x,y) } permukaan DTM (dicuplik pada grid berjarak o.step)
//  loftSolid(rings)                 → solid yang menghubungkan beberapa polygon (mis. outline badan bijih per level)
//  solidStats(pts, tris)            → volume, luas permukaan, luas proyeksi, kotak batas, pusat massa, cek tertutup
//  volumeBelow(pts, tris, h)        → volume bagian solid di bawah elevasi h (tepat, teorema divergensi)
//  benchTable(pts, tris, o)         → volume & tonase per jenjang (bench) dari elevasi acuan dan tinggi jenjang
//  flipSolid(tris)                  → balik arah normal (bila volume negatif)
import { buildCDT } from './cdt.js';
import { TinIndex, pointInPoly } from './geom.js';

const area2 = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
const clean = (ring) => {
  const R = []; for (const p of ring) { const l = R[R.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-6) R.push([+p[0], +p[1], +p[2] || 0]); }
  if (R.length > 2 && Math.hypot(R[0][0] - R[R.length - 1][0], R[0][1] - R[R.length - 1][1]) < 1e-6) R.pop();
  return R;
};
// sisipkan titik pada sisi polygon agar jarak antartitik ≤ step (Z diinterpolasi linear)
function densify(R, step) {
  if (!(step > 0)) return R;
  const out = [];
  for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length]; out.push(a);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / step);
    for (let k = 1; k <= n; k++) { const t = k / (n + 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}
// ear clipping berbasis indeks (polygon CCW) → [i,j,k,…]
function earIdx(P) {
  const idx = P.map((_, i) => i), out = []; let guard = 0;
  const cr = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[c][0] - P[a][0]) * (P[b][1] - P[a][1]);
  const inside = (a, b, c, k) => cr(a, b, k) >= 0 && cr(b, c, k) >= 0 && cr(c, a, k) >= 0;
  while (idx.length > 3 && guard++ < 200000) {
    let found = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(a, b, c) <= 1e-12) continue;
      if (idx.some(k => k !== a && k !== b && k !== c && inside(a, b, c, k))) continue;
      out.push(a, b, c); idx.splice(i, 1); found = true; break;
    }
    if (!found) { out.push(idx[0], idx[1], idx[2]); idx.splice(1, 1); }
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

export function extrudeSolid(ring, top, bot, o = {}) {
  let R = clean(ring);
  if (R.length < 3) throw new Error('Polygon minimal 3 titik');
  if (area2(R) < 0) R.reverse();
  const A = area2(R) / 2; if (!(A > 1e-9)) throw new Error('Luas polygon nol');
  const usesDtm = top.mode === 'dtm' || bot.mode === 'dtm';
  const step = usesDtm ? (o.step > 0 ? o.step : Math.max(0.5, Math.sqrt(A) / 40)) : 0;
  const B = densify(R, step);
  // titik dalam (grid) hanya bila memakai DTM: permukaan dicuplik di tiap simpul
  const inner = [];
  if (step > 0) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of B) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const n = Math.ceil((x1 - x0) / step) * Math.ceil((y1 - y0) / step); if (n > 400000) throw new Error('Grid terlalu rapat — perbesar jarak cuplik');
    for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) {
      if (!pointInPoly(x, y, B)) continue;
      // jangan terlalu dekat batas (hindari segitiga tipis)
      let near = false; for (let i = 0; i < B.length && !near; i++) { const a = B[i], b = B[(i + 1) % B.length]; const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)); if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < step * 0.3) near = true; }
      if (!near) inner.push([x, y, 0]);
    }
  }
  // Z polygon di dalam: interpolasi linear dari TIN batas (polygon datar → bidang datar)
  let polyZ = null;
  const needPolyZ = top.mode === 'poly' || top.mode === 'offset' || bot.mode === 'poly' || bot.mode === 'offset';
  if (needPolyZ) {
    const t = buildCDT([], [{ pts: R.map(p => [p[0], p[1], p[2]]), closed: true, hard: true }], {});
    const ix = new TinIndex({ pts: t.pts, tris: t.tris }); const zc = R.reduce((s, p) => s + p[2], 0) / R.length;
    polyZ = (x, y) => { const z = ix.zAt(x, y); return z == null || !isFinite(z) ? zc : z; };
  }
  let missing = 0;
  const surf = (s, x, y, zb) => {
    if (s.mode === 'elev') return +s.z;
    if (s.mode === 'poly') return zb ?? polyZ(x, y);
    if (s.mode === 'offset') return (zb ?? polyZ(x, y)) + (+s.d || 0);
    if (s.mode === 'dtm') { const z = s.zAt(x, y); if (z == null || !isFinite(z)) { missing++; return null; } return z; }
    throw new Error('Mode permukaan tidak dikenal: ' + s.mode);
  };
  // triangulasi tutup: batas + titik dalam (constrained Delaunay), segitiga di luar polygon dibuang
  const cd = buildCDT(inner, [{ pts: B.map(p => [p[0], p[1], p[2]]), closed: true, hard: true }], {});
  const key = (x, y) => Math.round(x * 1e4) + ',' + Math.round(y * 1e4);
  const bz = new Map(B.map(p => [key(p[0], p[1]), p[2]]));
  const capT = [];
  for (let i = 0; i < cd.tris.length; i += 3) {
    const a = cd.pts[cd.tris[i]], b = cd.pts[cd.tris[i + 1]], c = cd.pts[cd.tris[i + 2]];
    if (!pointInPoly((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, B)) continue;
    const s = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(s) < 1e-12) continue;
    capT.push(s > 0 ? [cd.tris[i], cd.tris[i + 1], cd.tris[i + 2]] : [cd.tris[i], cd.tris[i + 2], cd.tris[i + 1]]);
  }
  if (!capT.length) throw new Error('Gagal mentriangulasi polygon');
  const used = [...new Set(capT.flat())];
  const pts = [], iT = new Map(), iB = new Map(); let clamped = 0, thinMax = 0;
  for (const k of used) {
    const p = cd.pts[k]; const zb = bz.get(key(p[0], p[1]));
    let zt = surf(top, p[0], p[1], zb), zbt = surf(bot, p[0], p[1], zb);
    if (zt == null) zt = zbt; if (zbt == null) zbt = zt; if (zt == null) zt = zbt = zb ?? (polyZ ? polyZ(p[0], p[1]) : 0);
    if (zbt > zt) { clamped++; thinMax = Math.max(thinMax, zbt - zt); zbt = zt; }
    iT.set(k, pts.length); pts.push([p[0], p[1], zt]);
    iB.set(k, pts.length); pts.push([p[0], p[1], zbt]);
  }
  const tris = [];
  for (const [a, b, c] of capT) { tris.push(iT.get(a), iT.get(b), iT.get(c)); tris.push(iB.get(a), iB.get(c), iB.get(b)); }
  // dinding di sepanjang batas (urutan CCW B)
  const kIdx = new Map(used.map(k => [key(cd.pts[k][0], cd.pts[k][1]), k]));
  const loop = B.map(p => kIdx.get(key(p[0], p[1]))).filter(k => k !== undefined);
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const ta = iT.get(a), tb = iT.get(b), ba = iB.get(a), bb = iB.get(b);
    const ha = pts[ta][2] - pts[ba][2], hb = pts[tb][2] - pts[bb][2];
    if (ha > 1e-9) tris.push(ta, ba, bb); if (hb > 1e-9) tris.push(ta, bb, tb);
  }
  return { pts, tris, info: { area: A, step, nodes: used.length, clamped, thinMax, missing } };
}

// resample cincin (CCW) menjadi n titik berjarak sama menurut keliling
function resample(R, n) {
  const L = []; let tot = 0; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); L.push(d); tot += d; }
  const out = []; let seg = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const s = tot * k / n; while (seg < R.length - 1 && acc + L[seg] < s - 1e-12) { acc += L[seg]; seg++; }
    const a = R[seg], b = R[(seg + 1) % R.length], t = L[seg] > 0 ? (s - acc) / L[seg] : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}
export function loftSolid(rings, o = {}) {
  let Rs = rings.map(clean).filter(r => r.length >= 3);
  if (Rs.length < 2) throw new Error('Pilih minimal 2 polygon tertutup');
  if (Rs.some(r => Math.abs(area2(r)) < 1e-9)) throw new Error('Ada polygon dengan luas nol (titik segaris)');
  Rs = Rs.map(r => (area2(r) < 0 ? r.slice().reverse() : r));
  const zm = (r) => r.reduce((s, p) => s + p[2], 0) / r.length;
  if (o.order !== 'given') Rs.sort((a, b) => zm(a) - zm(b));
  for (let i = 1; i < Rs.length; i++) if (Math.abs(zm(Rs[i]) - zm(Rs[i - 1])) < 1e-9) throw new Error('Dua polygon pada elevasi sama — loft butuh polygon di elevasi berbeda');
  const n = Math.min(o.maxPts || 400, Math.max(...Rs.map(r => r.length), o.minPts || 24));
  const S = Rs.map(r => resample(r, n));
  // putar titik awal tiap cincin agar paling dekat dengan cincin sebelumnya (hindari puntiran)
  for (let i = 1; i < S.length; i++) {
    const P = S[i - 1], Q = S[i]; let best = 0, bd = Infinity;
    for (let s = 0; s < n; s++) { let d = 0; for (let k = 0; k < n; k += Math.max(1, n >> 6)) { const q = Q[(k + s) % n]; d += Math.hypot(q[0] - P[k][0], q[1] - P[k][1]); } if (d < bd) { bd = d; best = s; } }
    S[i] = Q.slice(best).concat(Q.slice(0, best));
  }
  const pts = S.flat(), tris = [];
  for (let i = 0; i + 1 < S.length; i++) for (let k = 0; k < n; k++) {
    const la = i * n + k, lb = i * n + (k + 1) % n, ua = (i + 1) * n + k, ub = (i + 1) * n + (k + 1) % n;
    tris.push(ua, la, lb, ua, lb, ub);
  }
  const bc = earIdx(S[0]), tc = earIdx(S[S.length - 1]), off = (S.length - 1) * n;
  for (let i = 0; i < bc.length; i += 3) tris.push(bc[i], bc[i + 2], bc[i + 1]);
  for (let i = 0; i < tc.length; i += 3) tris.push(off + tc[i], off + tc[i + 1], off + tc[i + 2]);
  return { pts, tris, info: { rings: S.length, perRing: n } };
}

export function flipSolid(tris) { const t = tris.slice(); for (let i = 0; i < t.length; i += 3) { const x = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = x; } return t; }

export function solidStats(pts, tris) {
  const o = pts[0] || [0, 0, 0];
  let V = 0, Ar = 0, Ap = 0, cx = 0, cy = 0, cz = 0;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); z0 = Math.min(z0, p[2]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); z1 = Math.max(z1, p[2]); }
  const E = new Map(); let degen = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const ia = tris[i], ib = tris[i + 1], ic = tris[i + 2];
    const a = [pts[ia][0] - o[0], pts[ia][1] - o[1], pts[ia][2] - o[2]], b = [pts[ib][0] - o[0], pts[ib][1] - o[1], pts[ib][2] - o[2]], c = [pts[ic][0] - o[0], pts[ic][1] - o[1], pts[ic][2] - o[2]];
    const v = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    V += v; cx += v * (a[0] + b[0] + c[0]) / 4; cy += v * (a[1] + b[1] + c[1]) / 4; cz += v * (a[2] + b[2] + c[2]) / 4;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const ar = Math.hypot(n[0], n[1], n[2]) / 2; Ar += ar; if (ar < 1e-12) degen++;
    if (n[2] > 0) Ap += n[2] / 2;
    for (const [p, q] of [[ia, ib], [ib, ic], [ic, ia]]) { const k = p < q ? p + ',' + q : q + ',' + p; const e = E.get(k) || { f: 0, r: 0 }; if (p < q) e.f++; else e.r++; E.set(k, e); }
  }
  let open = 0, nonManifold = 0, flipped = 0;
  for (const e of E.values()) { const t = e.f + e.r; if (t === 1) open++; else if (t > 2) nonManifold++; else if (e.f !== 1) flipped++; }
  const sgn = V < 0 ? -1 : 1, Va = Math.abs(V);
  return {
    volume: Va, signedVolume: V, inverted: V < 0, surfaceArea: Ar, planArea: Ap,
    bbox: [x0, y0, z0, x1, y1, z1], centroid: Va > 1e-12 ? [o[0] + cx / V, o[1] + cy / V, o[2] + cz / V] : [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    closed: open === 0 && nonManifold === 0 && flipped === 0, openEdges: open, nonManifold, flippedEdges: flipped, degenerate: degen,
    nTris: tris.length / 3, nPts: pts.length, sign: sgn
  };
}

// volume solid di bawah bidang z = h: ∑ (z̄ − h)·A_xy bertanda atas bagian segitiga di bawah h (tutup di z = h
// tidak berkontribusi karena z − h = 0 di sana). Tepat untuk mesh tertutup; tanda dikoreksi bila normal terbalik.
export function volumeBelow(pts, tris, h, sign = 1) {
  let V = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const T = [pts[tris[i]], pts[tris[i + 1]], pts[tris[i + 2]]];
    // potong segitiga dengan z ≤ h (Sutherland–Hodgman satu bidang)
    const P = [];
    for (let k = 0; k < 3; k++) {
      const a = T[k], b = T[(k + 1) % 3], ia = a[2] <= h, ib = b[2] <= h;
      if (ia) P.push(a);
      if (ia !== ib) { const t = (h - a[2]) / (b[2] - a[2]); P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, h]); }
    }
    for (let k = 1; k + 1 < P.length; k++) {
      const a = P[0], b = P[k], c = P[k + 1];
      const axy = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      V += axy * ((a[2] + b[2] + c[2]) / 3 - h);
    }
  }
  return V * sign;   // (z̄ − h) ≤ 0 di bagian bawah; dengan normal ke luar jumlahnya = +volume
}
// tabel per jenjang: level dari ref (elevasi acuan, mis. lantai jenjang) dengan tinggi jenjang bh
export function benchTable(pts, tris, o = {}) {
  const st = o.stats || solidStats(pts, tris);
  const bh = +o.bench > 0 ? +o.bench : 5, ref = isFinite(+o.ref) && o.ref !== '' && o.ref != null ? +o.ref : Math.floor(st.bbox[2] / bh) * bh;
  const dens = +o.density > 0 ? +o.density : 0;
  let lo = ref + Math.floor((st.bbox[2] - ref) / bh) * bh;
  const rows = []; let guard = 0;
  while (lo < st.bbox[5] - 1e-9 && guard++ < 5000) {
    const hi = lo + bh;
    const v = volumeBelow(pts, tris, hi, st.sign) - volumeBelow(pts, tris, lo, st.sign);
    if (v > 1e-9) rows.push({ from: lo, to: hi, volume: v, tonnes: dens ? v * dens : null });
    lo = hi;
  }
  const total = rows.reduce((s, r) => s + r.volume, 0);
  return { rows, total, tonnes: dens ? total * dens : null, bench: bh, ref };
}
