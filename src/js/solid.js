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
//  weldMesh / orientMesh / fillHoles / repairSolid → perbaikan solid (titik kembar, segitiga ganda, arah normal, lubang)
//  meshComponents / mergeMeshes     → pisah solid per bagian terpisah / gabung beberapa solid
//  openEdgeLoops                    → rangkaian sisi terbuka (untuk ditandai di peta)
//  solidBetween(A, B, o)            → solid di antara 2 permukaan (2 situasi / DTM vs elevasi): bagian A di atas B & B di atas A
import { buildCDT } from './cdt.js';
import { TinIndex, pointInPoly, volumeExact, cutFillOutputs } from './geom.js';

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
export function earIdx(P) {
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

// statistik solid dengan cache (kunci = larik segitiga; objek DTM diganti setiap kali diedit)
const _stc = new WeakMap();
export function statsCached(d) { let r = _stc.get(d.tris); if (!r) { r = solidStats(d.pts, d.tris); _stc.set(d.tris, r); } return r; }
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
    closed: open === 0 && nonManifold === 0 && flipped === 0, watertight: open === 0 && flipped === 0, openEdges: open, nonManifold, flippedEdges: flipped, degenerate: degen,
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

// ================= PERBAIKAN & EDIT SOLID =================
// Titik yang berimpit (≤ tol) disatukan; segitiga yang titiknya sama (merosot) dibuang; segitiga kembar
// (tiga titik sama) dibuang satu — bila arahnya berlawanan keduanya dibuang (dinding dalam di antara dua bagian).
export function weldMesh(pts, tris, tol = 1e-6) {
  const map = new Map(), P = [], idx = new Int32Array(pts.length);
  const q = (v) => Math.round(v / tol);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], k = q(p[0]) + ',' + q(p[1]) + ',' + q(+p[2] || 0);
    let j = map.get(k); if (j === undefined) { j = P.length; P.push([+p[0], +p[1], +p[2] || 0]); map.set(k, j); }
    idx[i] = j;
  }
  const T = [], seen = new Map(); let degenerate = 0, duplicate = 0, internal = 0;
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const a = idx[tris[i]], b = idx[tris[i + 1]], c = idx[tris[i + 2]];
    if (a === b || b === c || a === c) { degenerate++; continue; }
    const key = [a, b, c].sort((x, y) => x - y).join(',');
    // arah: rotasi siklik dengan indeks terkecil di depan
    const m = Math.min(a, b, c), rot = m === a ? [a, b, c] : m === b ? [b, c, a] : [c, a, b];
    const prev = seen.get(key);
    if (prev) {
      if (prev.dir[1] === rot[1]) { duplicate++; continue; }   // kembar searah
      prev.dead = true; internal++; continue;                    // berlawanan: dinding dalam
    }
    const rec = { at: T.length, dir: rot, dead: false }; seen.set(key, rec); T.push(a, b, c);
  }
  let out = T;
  if (internal) { const dead = new Set(); for (const r of seen.values()) if (r.dead) dead.add(r.at); out = []; for (let i = 0; i < T.length; i += 3) if (!dead.has(i)) out.push(T[i], T[i + 1], T[i + 2]); }
  // buang titik yang tidak dipakai
  const used = new Int32Array(P.length).fill(-1), P2 = [], T2 = new Array(out.length);
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (used[v] < 0) { used[v] = P2.length; P2.push(P[v]); } T2[i] = used[v]; }
  return { pts: P2, tris: T2, merged: pts.length - P.length, degenerate, duplicate, internal: internal * 2 };
}
const edgeKey = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
// tetangga per sisi: Map sisi → [indeks segitiga]
function edgeFaces(tris) {
  const E = new Map();
  for (let f = 0; f < tris.length / 3; f++) for (let k = 0; k < 3; k++) {
    const a = tris[3 * f + k], b = tris[3 * f + (k + 1) % 3], key = edgeKey(a, b);
    const L = E.get(key); if (L) L.push(f); else E.set(key, [f]);
  }
  return E;
}
// bagian terhubung (lewat sisi bersama) → daftar indeks segitiga per bagian
function faceGroups(tris, E = edgeFaces(tris)) {
  const nF = tris.length / 3, comp = new Int32Array(nF).fill(-1), groups = [];
  for (let s = 0; s < nF; s++) {
    if (comp[s] >= 0) continue; const g = [s]; comp[s] = groups.length;
    for (let h = 0; h < g.length; h++) { const f = g[h]; for (let k = 0; k < 3; k++) { const L = E.get(edgeKey(tris[3 * f + k], tris[3 * f + (k + 1) % 3])); for (const n of L) if (comp[n] < 0) { comp[n] = groups.length; g.push(n); } } }
    groups.push(g);
  }
  return groups;
}
// arah normal konsisten antar segitiga bertetangga, lalu tiap bagian tertutup dibalik bila volumenya negatif (normal ke dalam)
export function orientMesh(pts, tris) {
  const T = tris.slice(), nF = T.length / 3, E = edgeFaces(T);
  const done = new Uint8Array(nF); let flipped = 0;
  const hasDir = (f, a, b) => { for (let k = 0; k < 3; k++) if (T[3 * f + k] === a && T[3 * f + (k + 1) % 3] === b) return true; return false; };
  const flip = (f) => { const x = T[3 * f + 1]; T[3 * f + 1] = T[3 * f + 2]; T[3 * f + 2] = x; };
  for (let s = 0; s < nF; s++) {
    if (done[s]) continue; done[s] = 1; const Q = [s];
    for (let h = 0; h < Q.length; h++) {
      const f = Q[h];
      for (let k = 0; k < 3; k++) {
        const a = T[3 * f + k], b = T[3 * f + (k + 1) % 3], L = E.get(edgeKey(a, b));
        if (L.length !== 2) continue;   // sisi tepi / bercabang: tidak dipakai untuk merambat
        const n = L[0] === f ? L[1] : L[0]; if (done[n]) continue;
        if (hasDir(n, a, b)) { flip(n); flipped++; }   // tetangga harus memakai sisi a→b dengan arah b→a
        done[n] = 1; Q.push(n);
      }
    }
  }
  let inverted = 0;
  for (const g of faceGroups(T, E)) {
    const o = pts[T[3 * g[0]]]; let V = 0;
    for (const f of g) { const a = pts[T[3 * f]], b = pts[T[3 * f + 1]], c = pts[T[3 * f + 2]]; const ax = a[0] - o[0], ay = a[1] - o[1], az = a[2] - o[2], bx = b[0] - o[0], by = b[1] - o[1], bz = b[2] - o[2], cx = c[0] - o[0], cy = c[1] - o[1], cz = c[2] - o[2]; V += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx); }
    if (V < 0) { for (const f of g) flip(f); inverted++; flipped += g.length; }
  }
  return { tris: T, flipped, inverted };
}
// sisi terbuka berarah (milik satu segitiga saja) dirangkai menjadi cincin; lubang = cincin dengan arah dibalik
function boundaryLoops(tris) {
  const cnt = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const key = edgeKey(tris[i + k], tris[i + (k + 1) % 3]); cnt.set(key, (cnt.get(key) || 0) + 1); }
  const out = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = tris[i + k], b = tris[i + (k + 1) % 3];
    if (cnt.get(edgeKey(a, b)) !== 1) continue;
    const L = out.get(a); if (L) L.push(b); else out.set(a, [b]);
  }
  const loops = [];
  for (const start of [...out.keys()]) {
    while ((out.get(start) || []).length) {
      const path = [start], pos = new Map([[start, 0]]); let v = start, guard = 0;
      while (guard++ < 1e7) {
        const L = out.get(v); if (!L || !L.length) break;   // ujung buntu (rantai terbuka)
        const w = L.pop();
        if (pos.has(w)) {   // cincin tertutup: potong dari jalur
          const k = pos.get(w); const loop = path.slice(k); if (loop.length >= 3) loops.push(loop);
          for (const x of path.slice(k + 1)) pos.delete(x);
          path.length = k + 1; v = w;
          if (path.length === 1 && !(out.get(v) || []).length) break;
          continue;
        }
        pos.set(w, path.length); path.push(w); v = w;
      }
    }
  }
  return loops;
}
// sisi terbuka (milik 1 segitiga) & sisi bercabang (> 2 segitiga) dirangkai menjadi polyline untuk ditandai di peta
export function openEdgeLoops(pts, tris, kind = 'open') {
  const cnt = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = tris[i + k], b = tris[i + (k + 1) % 3], key = edgeKey(a, b); const e = cnt.get(key); if (e) e.n++; else cnt.set(key, { a, b, n: 1 }); }
  const adj = new Map(), add = (a, b) => { const L = adj.get(a); if (L) L.push(b); else adj.set(a, [b]); };
  for (const e of cnt.values()) if (kind === 'open' ? e.n === 1 : e.n > 2) { add(e.a, e.b); add(e.b, e.a); }
  const used = new Set(), lines = [], ek = (a, b) => edgeKey(a, b);
  const walk = (s) => { const L = [s]; let v = s; for (;;) { const nx = (adj.get(v) || []).find(w => !used.has(ek(v, w))); if (nx === undefined) break; used.add(ek(v, nx)); L.push(nx); v = nx; if (nx === s) break; } return L; };
  // mulai dari ujung rantai (derajat ganjil) dulu, lalu cincin
  for (const [v, L] of adj) if (L.length % 2 === 1) while ((adj.get(v) || []).some(w => !used.has(ek(v, w)))) lines.push(walk(v));
  for (const v of adj.keys()) while ((adj.get(v) || []).some(w => !used.has(ek(v, w)))) lines.push(walk(v));
  return lines.filter(L => L.length > 1).map(L => ({ closed: L.length > 2 && L[0] === L[L.length - 1], pts: (L.length > 2 && L[0] === L[L.length - 1] ? L.slice(0, -1) : L).map(i => pts[i].slice(0, 3)) }));
}
// tutup lubang: tiap cincin sisi terbuka diproyeksikan ke bidang rata-ratanya (normal Newell) lalu ditriangulasi
export function fillHoles(pts, tris, o = {}) {
  const loops = boundaryLoops(tris), add = []; let holes = 0, skipped = 0;
  const maxN = o.maxEdges > 0 ? o.maxEdges : Infinity;
  for (const L0 of loops) {
    if (L0.length > maxN) { skipped++; continue; }
    const L = L0.slice().reverse();   // segitiga penutup memakai sisi berlawanan arah
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < L.length; i++) { const p = pts[L[i]], q = pts[L[(i + 1) % L.length]]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
    const nl = Math.hypot(nx, ny, nz); if (nl < 1e-12) { skipped++; continue; }
    nx /= nl; ny /= nl; nz /= nl;
    // basis u, v pada bidang dengan u × v = n
    let ux, uy, uz; if (Math.abs(nz) < 0.9) { ux = -ny; uy = nx; uz = 0; } else { ux = 0; uy = -nz; uz = ny; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const P2 = L.map(i => { const p = pts[i]; return [p[0] * ux + p[1] * uy + p[2] * uz, p[0] * vx + p[1] * vy + p[2] * vz]; });
    const o0 = P2[0]; const Q = P2.map(p => [p[0] - o0[0], p[1] - o0[1]]);
    const t = earIdx(Q);
    for (let k = 0; k < t.length; k++) add.push(L[t[k]]);
    holes++;
  }
  return { tris: tris.concat(add), holes, added: add.length / 3, skipped };
}
// perbaikan lengkap: satukan titik kembar → buang segitiga rusak / kembar → samakan arah normal → tutup lubang → cek ulang
export function repairSolid(pts, tris, o = {}) {
  const w = weldMesh(pts, tris, o.tol > 0 ? o.tol : 1e-6);
  let T = orientMesh(w.pts, w.tris).tris;
  let h = { holes: 0, added: 0, skipped: 0 };
  if (o.fill !== false) { h = fillHoles(w.pts, T, { maxEdges: o.maxEdges }); T = orientMesh(w.pts, h.tris).tris; }
  const st = solidStats(w.pts, T);
  return { pts: w.pts, tris: T, stats: st, log: { merged: w.merged, degenerate: w.degenerate, duplicate: w.duplicate, internal: w.internal, holes: h.holes, capTris: h.added, holesSkipped: h.skipped } };
}
// pisah per bagian terhubung (mis. beberapa badan bijih dalam satu file)
export function meshComponents(pts, tris) {
  const groups = faceGroups(tris);
  return groups.map(g => {
    const map = new Map(), P = [], T = [];
    for (const f of g) for (let k = 0; k < 3; k++) { const v = tris[3 * f + k]; let j = map.get(v); if (j === undefined) { j = P.length; P.push(pts[v].slice(0, 3)); map.set(v, j); } T.push(j); }
    return { pts: P, tris: T };
  }).sort((a, b) => b.tris.length - a.tris.length);
}
export function mergeMeshes(list) {
  const P = [], T = [];
  for (const m of list) { const off = P.length; for (const p of m.pts) P.push(p.slice(0, 3)); for (const v of m.tris) T.push(v + off); }
  return { pts: P, tris: T };
}
// solid di antara 2 permukaan: bagian A di atas B ("atas", = cut A terhadap B) dan bagian B di atas A ("bawah", = fill).
// B boleh angka (bidang elevasi). boundary opsional (polygon [[x,y]]). Dinding tegak di batas luar, sisi atas = permukaan
// yang lebih tinggi, sisi bawah = yang lebih rendah; garis nol (A = B) dijahit sehingga solid tertutup rapat.
export function solidBetween(A, B, o = {}) {
  const bnd = o.boundary && o.boundary.length > 2 ? [{ name: 'batas', pts: o.boundary }] : null;
  const r = volumeExact(A, B, bnd, { collect: true });
  const out = { volume: r.total, above: null, below: null };
  for (const [k, kind] of [['above', 'cut'], ['below', 'fill']]) {
    const so = cutFillOutputs(r.pieces, kind).solid;
    if (!so.tris.length) continue;
    const rp = repairSolid(so.pts, so.tris, { fill: true });
    out[k] = { pts: rp.pts, tris: rp.tris, stats: rp.stats, log: rp.log };
  }
  return out;
}

// ================= IRISAN SOLID PADA PENAMPANG =================
// Potong mesh dengan bidang tegak sepanjang garis penampang (polyline). Hasil: rangkaian garis [[ch, z], …] (ch = jarak
// sepanjang penampang) — tertutup bila memotong solid utuh — dan luas irisan (m²). Titik tepat di bidang diperlakukan
// sedikit di sisi positif (konsisten) supaya potongan segitiga selalu tersambung.
export function sliceSolid(pts, tris, line) {
  const segs = []; let ch0 = 0;   // [[ch, z, kunci], [ch, z, kunci]] — kunci titik sisi = indeks sisi (tepat), titik potong ujung = koordinat
  const ck = (ch, z) => 'c' + Math.round(ch * 1e5) + ',' + Math.round(z * 1e5);
  for (let s = 0; s + 1 < line.length; s++) {
    const P = line[s], Q = line[s + 1], dx = Q[0] - P[0], dy = Q[1] - P[1], L = Math.hypot(dx, dy);
    if (!(L > 1e-9)) continue;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const bx0 = Math.min(P[0], Q[0]), bx1 = Math.max(P[0], Q[0]), by0 = Math.min(P[1], Q[1]), by1 = Math.max(P[1], Q[1]);
    const dOf = (v) => { const x = (v[0] - P[0]) * nx + (v[1] - P[1]) * ny; return x === 0 ? 1e-13 : x; };
    for (let i = 0; i < tris.length; i += 3) {
      const I3 = [tris[i], tris[i + 1], tris[i + 2]], V = I3.map(k => pts[k]);
      if (Math.max(V[0][0], V[1][0], V[2][0]) < bx0 - 1e-9 || Math.min(V[0][0], V[1][0], V[2][0]) > bx1 + 1e-9 || Math.max(V[0][1], V[1][1], V[2][1]) < by0 - 1e-9 || Math.min(V[0][1], V[1][1], V[2][1]) > by1 + 1e-9) continue;
      const d = V.map(dOf);
      if ((d[0] > 0) === (d[1] > 0) && (d[1] > 0) === (d[2] > 0)) continue;
      const out = [];
      for (let k = 0; k < 3; k++) {
        let ia = I3[k], ib = I3[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3];
        if ((da > 0) === (db > 0)) continue;
        if (ia > ib) { const t1 = ia; ia = ib; ib = t1; const t2 = da; da = db; db = t2; }   // urutan baku → titik identik dari kedua segitiga
        const a = pts[ia], b = pts[ib], t = da / (da - db);
        const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
        out.push([(x - P[0]) * ux + (y - P[1]) * uy, z, 'e' + s + ':' + ia + ',' + ib]);
      }
      if (out.length !== 2) continue;
      let [p, q] = out; if (p[0] > q[0]) [p, q] = [q, p];
      if (q[0] < 0 || p[0] > L) continue;
      const lerp = (t) => p[1] + (q[1] - p[1]) * (q[0] === p[0] ? 0 : (t - p[0]) / (q[0] - p[0]));
      const e0 = p[0] >= 0 ? [ch0 + p[0], p[1], p[2]] : [ch0, lerp(0), null], e1 = q[0] <= L ? [ch0 + q[0], q[1], q[2]] : [ch0 + L, lerp(L), null];
      if (e0[2] === null) e0[2] = ck(e0[0], e0[1]); if (e1[2] === null) e1[2] = ck(e1[0], e1[1]);
      segs.push([e0, e1]);
    }
    ch0 += L;
  }
  // solid terpotong di ujung awal / akhir penampang: tutup dengan garis tegak di ujung (titik potong diurutkan menurut Z
  // dan dipasangkan bergantian masuk–keluar), sehingga irisan tetap berupa polygon tertutup
  const Ltot = ch0;
  for (const end of [0, Ltot]) {
    const E = []; const seen = new Set();
    for (const g of segs) for (const p of g) if (p[2][0] === 'c' && Math.abs(p[0] - end) < 1e-7 && !seen.has(p[2])) { seen.add(p[2]); E.push(p); }
    E.sort((a, b) => a[1] - b[1]);
    for (let i = 0; i + 1 < E.length; i += 2) segs.push([E[i], E[i + 1]]);
  }
  // rangkai potongan menjadi polyline / polygon
  const key = (p) => p[2];
  const adj = new Map(); segs.forEach((g, i) => { for (const e of [0, 1]) { const k = key(g[e]); const L = adj.get(k); if (L) L.push(i); else adj.set(k, [i]); } });
  const used = new Uint8Array(segs.length), rings = [];
  const extend = (path, endKey) => { for (;;) { const L = adj.get(endKey) || []; const n = L.find(i => !used[i]); if (n === undefined) return endKey; used[n] = 1; const g = segs[n]; const nxt = key(g[0]) === endKey ? g[1] : g[0]; path.push(nxt); endKey = key(nxt); } };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const path = [segs[i][0], segs[i][1]];
    const e1 = extend(path, key(segs[i][1]));
    const closed = e1 === key(path[0]);
    if (!closed) { const back = [segs[i][0]]; extend(back, key(segs[i][0])); path.unshift(...back.slice(1).reverse()); }
    if (closed) path.pop();
    rings.push({ closed, pts: path });
  }
  // luas: cincin di dalam cincin lain sebanyak ganjil = lubang (arah jalan cincin tidak dipakai)
  const CR = rings.filter(r => r.closed && r.pts.length > 2).map(r => { let a = 0; for (let k = 0; k < r.pts.length; k++) { const p = r.pts[k], q = r.pts[(k + 1) % r.pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return { r, a: Math.abs(a / 2) }; });
  const inside = (pt, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  let area = 0;
  for (const x of CR) { const m = x.r.pts.reduce((acc, p) => [acc[0] + p[0] / x.r.pts.length, acc[1] + p[1] / x.r.pts.length], [0, 0]); const probe = inside(m, x.r.pts) ? m : x.r.pts[0]; let depth = 0; for (const y of CR) if (y !== x && y.a > x.a && inside(probe, y.r.pts)) depth++; area += depth % 2 ? -x.a : x.a; }
  return { rings: rings.filter(r => r.pts.length > 1).map(r => ({ closed: r.closed, pts: r.pts.map(p => [p[0], p[1]]) })), area: Math.abs(area) };
}
