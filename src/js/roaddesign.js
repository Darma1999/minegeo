// MineGeo - DESAIN JALAN lanjutan (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
//  • sideDz / daylightAlong : lereng samping BERJENJANG terpisah untuk galian (cut) & timbunan (fill):
//                             tiap baris { h tinggi, a sudut lereng, w lebar berm }, baris terakhir diulang
//  • gradeCheck             : grade tiap segmen as jalan vs grade maksimum yang diwajibkan
//  • roadSections           : penampang melintang tiap interval → luas cut / fill, volume (rata-rata luas ujung),
//                             kumulatif (diagram neraca / mass haul)
//  • solveBalance           : cari nilai (mis. Z awal) agar cut = fill (bisection)
//  • gradeProfile           : profil memanjang yang mengikuti tanah tetapi tidak melebihi grade maksimum
//  • autoRoute              : rute otomatis titik awal → akhir di atas DTM (A* grid 16 arah) dengan grade maksimum,
//                             menghindari galian / timbunan dalam; hasil profil desain memenuhi grade maksimum
const D2R = Math.PI / 180;

// ---------- lereng samping berjenjang ----------
// cfg: { rows:[{h,a,w}] } atau { a } (satu lereng tanpa berm). Mengembalikan beda tinggi (≥ 0) pada jarak datar t.
export function sideDz(t, cfg) {
  const rows = cfg && cfg.rows && cfg.rows.length ? cfg.rows : [{ h: Infinity, a: cfg?.a ?? 45, w: 0 }];
  let x = 0, z = 0, k = 0, guard = 0;
  while (guard++ < 10000) {
    const r = rows[Math.min(k, rows.length - 1)];
    const a = Math.max(1, Math.min(89.9, +r.a || 45)), h = +r.h > 0 ? +r.h : Infinity, w = Math.max(0, +r.w || 0);
    const run = h === Infinity ? Infinity : h / Math.tan(a * D2R);
    if (t <= x + run) return z + (t - x) * Math.tan(a * D2R);
    x += run; z += h;
    if (t <= x + w) return z;
    x += w; k++;
  }
  return z;
}
// titik-titik patahan lereng berjenjang (toe/crest tiap jenjang) sampai jarak t (untuk string berm)
export function sideBreaks(tMax, cfg) {
  const rows = cfg && cfg.rows && cfg.rows.length ? cfg.rows : null; if (!rows) return [];
  const out = []; let x = 0, z = 0, k = 0;
  while (x < tMax && k < 500) {
    const r = rows[Math.min(k, rows.length - 1)]; const a = Math.max(1, Math.min(89.9, +r.a || 45)), h = +r.h > 0 ? +r.h : 0, w = Math.max(0, +r.w || 0);
    if (!(h > 0)) break;
    x += h / Math.tan(a * D2R); z += h; if (x >= tMax) break; out.push({ t: x, dz: z, kind: 'crest' });
    if (w > 0) { x += w; if (x >= tMax) break; out.push({ t: x, dz: z, kind: 'toe' }); }
    k++;
  }
  return out;
}
// cari titik daylight dari tepi E (x,y,z) ke arah n: galian bila tanah di atas tepi, timbunan bila di bawah
export function daylightAlong(E, n, zAt, cut, fill, maxD = 150) {
  const zt0 = zAt(E[0], E[1]); if (zt0 == null) return { p: [E[0], E[1], E[2]], miss: true, t: 0 };
  const isCut = zt0 > E[2]; const cfg = isCut ? cut : fill, sg = isCut ? 1 : -1;
  const f = (t) => { const zt = zAt(E[0] + n[0] * t, E[1] + n[1] * t); if (zt == null) return null; return E[2] + sg * sideDz(t, cfg) - zt; };
  const step = Math.max(0.2, Math.min(2, maxD / 200)); let t0 = 0, f0 = f(0);
  for (let t = step; t <= maxD + 1e-9; t += step) {
    const f1 = f(t); if (f1 == null) break;
    if ((f0 <= 0 && f1 >= 0) || (f0 >= 0 && f1 <= 0)) {
      let a = t0, b = t, fa = f0;
      for (let k = 0; k < 40; k++) { const m = (a + b) / 2, fm = f(m); if (fm == null) break; if ((fa <= 0) === (fm <= 0)) { a = m; fa = fm; } else b = m; }
      const tt = (a + b) / 2; return { p: [E[0] + n[0] * tt, E[1] + n[1] * tt, E[2] + sg * sideDz(tt, cfg)], miss: false, t: tt, cut: isCut };
    }
    t0 = t; f0 = f1;
  }
  const tt = Math.min(maxD, t0); return { p: [E[0] + n[0] * tt, E[1] + n[1] * tt, E[2] + sg * sideDz(tt, cfg)], miss: true, t: tt, cut: isCut };
}

// ---------- grade ----------
export function gradeCheck(C, maxGrade = null) {
  const seg = []; let ch = 0, maxAbs = 0;
  for (let i = 1; i < C.length; i++) {
    const L = Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]); if (L < 1e-9) continue;
    const g = (C[i][2] - C[i - 1][2]) / L * 100; maxAbs = Math.max(maxAbs, Math.abs(g));
    seg.push({ i, from: ch, to: ch + L, grade: g, over: maxGrade != null && maxGrade > 0 && Math.abs(g) > maxGrade + 1e-6 }); ch += L;
  }
  const over = seg.filter(s => s.over);
  return { seg, maxAbs, over, overLength: over.reduce((a, s) => a + s.to - s.from, 0), length: ch };
}

// ---------- penampang & neraca cut / fill ----------
// C: as jalan [[x,y,z]] (z desain), o: { width, pos:'center'|'left'|'right', cross (%), cut, fill, maxD, interval, du }
export function roadSections(C, zAt, o = {}) {
  const W = Math.max(0.1, +o.width || 10), cr = (+o.cross || 0) / 100, iv = Math.max(0.5, +o.interval || 10), du = Math.max(0.1, +o.du || 0.5), maxD = +o.maxD || 150;
  const wl = o.pos === 'left' ? 0 : o.pos === 'right' ? W : W / 2, wr = W - wl;
  // stasiun: tiap interval + tiap vertex
  const cum = [0]; for (let i = 1; i < C.length; i++) cum.push(cum[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
  const L = cum[cum.length - 1]; if (!(L > 0)) return { stations: [], cut: 0, fill: 0, net: 0, length: 0 };
  const chs = new Set(); for (let s = 0; s < L; s += iv) chs.add(+s.toFixed(6)); chs.add(+L.toFixed(6)); cum.forEach(c => chs.add(+c.toFixed(6)));
  const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = cum[i] > cum[i - 1] ? (s - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0; const a = C[i - 1], b = C[i]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return { x: a[0] + dx * t, y: a[1] + dy * t, z: a[2] + (b[2] - a[2]) * t, n: [dy / l, -dx / l] }; };   // n = kanan
  const stations = [];
  for (const s of [...chs].sort((a, b) => a - b)) {
    const P = at(s);
    // tepi: kemiringan melintang dari garis sumber (as → kedua tepi turun; tepi → tepi seberang turun)
    const zL = o.pos === 'left' ? P.z : P.z - (o.pos === 'right' ? W : wl) * cr, zR = o.pos === 'right' ? P.z : P.z - (o.pos === 'left' ? W : wr) * cr;
    const EL = [P.x - P.n[0] * wl, P.y - P.n[1] * wl, zL], ER = [P.x + P.n[0] * wr, P.y + P.n[1] * wr, zR];
    const dL = daylightAlong(EL, [-P.n[0], -P.n[1]], zAt, o.cut, o.fill, maxD), dR = daylightAlong(ER, P.n, zAt, o.cut, o.fill, maxD);
    const zs = (u) => {   // desain pada offset u (− kiri, + kanan)
      if (u < -wl) { const t = -wl - u; return zL + (dL.cut ? 1 : -1) * sideDz(t, dL.cut ? o.cut : o.fill); }
      if (u > wr) { const t = u - wr; return zR + (dR.cut ? 1 : -1) * sideDz(t, dR.cut ? o.cut : o.fill); }
      return wl + wr > 0 ? zL + (zR - zL) * (u + wl) / (wl + wr) : P.z;
    };
    const u0 = -wl - dL.t, u1 = wr + dR.t;
    let ca = 0, fa = 0, miss = dL.miss || dR.miss;
    const n = Math.max(2, Math.ceil((u1 - u0) / du));
    for (let k = 0; k < n; k++) {
      const ua = u0 + (u1 - u0) * k / n, ub = u0 + (u1 - u0) * (k + 1) / n, um = (ua + ub) / 2;
      const zt = zAt(P.x + P.n[0] * um, P.y + P.n[1] * um); if (zt == null) { miss = true; continue; }
      const d = zt - zs(um); if (d > 0) ca += d * (ub - ua); else fa -= d * (ub - ua);
    }
    stations.push({ ch: s, x: P.x, y: P.y, z: P.z, zt: zAt(P.x, P.y), cutA: ca, fillA: fa, miss, dayL: dL.p, dayR: dR.p });
  }
  let cut = 0, fill = 0;
  for (let i = 0; i < stations.length; i++) {
    if (i) { const a = stations[i - 1], b = stations[i], d = b.ch - a.ch; cut += (a.cutA + b.cutA) / 2 * d; fill += (a.fillA + b.fillA) / 2 * d; }
    stations[i].cumCut = cut; stations[i].cumFill = fill; stations[i].mass = cut * (o.swell || 1) - fill;
  }
  return { stations, cut, fill, net: cut - fill, length: L };
}
// cari x di [lo, hi] agar f(x) = 0 (f monoton); f mengembalikan cut − fill
export function solveBalance(f, lo, hi, tol = 1e-3, it = 60) {
  let fl = f(lo), fh = f(hi);
  if (!isFinite(fl) || !isFinite(fh)) return null;
  if (fl === 0) return lo; if (fh === 0) return hi;
  if ((fl > 0) === (fh > 0)) return null;
  for (let k = 0; k < it; k++) { const m = (lo + hi) / 2, fm = f(m); if (Math.abs(hi - lo) < tol) return m; if ((fm > 0) === (fl > 0)) { lo = m; fl = fm; } else hi = m; }
  return (lo + hi) / 2;
}

// ---------- profil memanjang dengan grade maksimum ----------
// ch: chainage, zt: tanah; g: grade maks (%); ujung (zs, ze) tetap bila diberikan. Mengikuti tanah (+ offset) sedekat mungkin.
export function gradeProfile(ch, zt, g, zs = null, ze = null, offset = 0) {
  const n = ch.length, G = Math.abs(g) / 100; const z = zt.map(v => v + offset);
  if (zs != null) z[0] = zs; if (ze != null) z[n - 1] = ze;
  for (let pass = 0; pass < 50; pass++) {
    let ch1 = false;
    for (let i = 1; i < n; i++) { const d = (ch[i] - ch[i - 1]) * G; if (i === n - 1 && ze != null) continue; const lo = z[i - 1] - d, hi = z[i - 1] + d; const v = Math.min(hi, Math.max(lo, z[i])); if (Math.abs(v - z[i]) > 1e-9) { z[i] = v; ch1 = true; } }
    for (let i = n - 2; i >= 0; i--) { const d = (ch[i + 1] - ch[i]) * G; if (i === 0 && zs != null) continue; const lo = z[i + 1] - d, hi = z[i + 1] + d; const v = Math.min(hi, Math.max(lo, z[i])); if (Math.abs(v - z[i]) > 1e-9) { z[i] = v; ch1 = true; } }
    if (!ch1) break;
  }
  return z;
}

// ---------- rute otomatis ----------
// A, B: [x,y]; zAt(x,y) tanah; o: { maxGrade (%), cell (m), margin (m), cutW (bobot galian/timbunan), turnW, bbox }
export function autoRoute(zAt, A, B, o = {}) {
  const G = Math.max(0.5, +o.maxGrade || 10) / 100;
  const D = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!(D > 0)) throw new Error('Titik awal dan akhir sama');
  const zA = zAt(A[0], A[1]), zB = zAt(B[0], B[1]);
  if (zA == null || zB == null) throw new Error('Titik awal / akhir di luar DTM');
  const margin = o.margin ?? Math.max(50, D * 0.6);
  let x0 = Math.min(A[0], B[0]) - margin, y0 = Math.min(A[1], B[1]) - margin, x1 = Math.max(A[0], B[0]) + margin, y1 = Math.max(A[1], B[1]) + margin;
  if (o.bbox) { x0 = Math.max(x0, o.bbox[0]); y0 = Math.max(y0, o.bbox[1]); x1 = Math.min(x1, o.bbox[2]); y1 = Math.min(y1, o.bbox[3]); }
  const cell = o.cell > 0 ? o.cell : Math.max(2, Math.sqrt((x1 - x0) * (y1 - y0) / 60000));
  const nx = Math.max(2, Math.ceil((x1 - x0) / cell) + 1), ny = Math.max(2, Math.ceil((y1 - y0) / cell) + 1);
  if (nx * ny > 2.5e6) throw new Error('Area rute terlalu luas untuk ukuran sel ini — perbesar ukuran sel');
  const Z = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const z = zAt(x0 + i * cell, y0 + j * cell); Z[j * nx + i] = z == null ? NaN : z; }
  const id = (i, j) => j * nx + i;
  const si = Math.round((A[0] - x0) / cell), sj = Math.round((A[1] - y0) / cell), ti = Math.round((B[0] - x0) / cell), tj = Math.round((B[1] - y0) / cell);
  const S0 = id(si, sj), T0 = id(ti, tj);
  // 16 arah (termasuk langkah kuda) → belokan lebih halus
  const M = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
  const cutW = o.cutW ?? 4, turnW = o.turnW ?? 0.15;
  // biaya langkah: panjang × (1 + cutW × kelebihan grade tanah / grade maks) — kelebihan grade = perlu galian / timbunan
  const g = new Float64Array(nx * ny).fill(Infinity), came = new Int32Array(nx * ny).fill(-1), dirOf = new Int8Array(nx * ny).fill(-1);
  const h = (k) => { const i = k % nx, j = (k / nx) | 0; const d = Math.hypot(i - ti, j - tj) * cell; const dz = Math.abs(Z[k] - zB); return Math.max(d, dz / G); };   // jalan butuh panjang ≥ Δz / grade
  // heap biner
  const heap = [], hp = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  // tahap 1: grade tanah per langkah ≤ grade maks (rute berkelok / serpentin bila perlu → tanpa galian besar);
  // tahap 2 (bila tidak ada rute): batas lunak — kelebihan grade dibayar sebagai galian / timbunan
  const search = (hard) => {
  g.fill(Infinity); came.fill(-1); dirOf.fill(-1); heap.length = 0;
  g[S0] = 0; hp(S0, h(S0));
  const closed = new Uint8Array(nx * ny); let iter = 0;
  while (heap.length && iter++ < 8e6) {
    const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
    if (k === T0) break;
    const i = k % nx, j = (k / nx) | 0, zk = Z[k];
    for (let d = 0; d < M.length; d++) {
      const ii = i + M[d][0], jj = j + M[d][1]; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const q = id(ii, jj); if (closed[q] || !isFinite(Z[q])) continue;
      // langkah kuda: sel tengah harus valid juga
      const len = Math.hypot(M[d][0], M[d][1]) * cell;
      const gr = Math.abs(Z[q] - zk) / len;
      if (hard && gr > G * (o.hardTol ?? 1)) continue;
      const exc = Math.max(0, gr - G) / G;
      let c = len * (1 + cutW * exc * exc + cutW * exc);
      if (dirOf[k] >= 0 && dirOf[k] !== d) { const a = M[dirOf[k]], b = M[d]; const cos = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1])); c += turnW * cell * (1 - cos) * 2; }
      const ng = g[k] + c; if (ng < g[q]) { g[q] = ng; came[q] = k; dirOf[q] = d; hp(q, ng + h(q)); }
    }
  }
  return came[T0] >= 0 || T0 === S0;
  };
  let hardOk = o.hard !== false && search(true);
  if (!hardOk && !search(false)) throw new Error('Rute tidak ditemukan (DTM tidak menyambung antara titik awal & akhir)');
  const path = []; for (let k = T0; k >= 0; k = came[k]) { path.push([x0 + (k % nx) * cell, y0 + ((k / nx) | 0) * cell]); if (k === S0) break; }
  path.reverse(); path[0] = [A[0], A[1]]; path[path.length - 1] = [B[0], B[1]];
  // haluskan (rata-rata bergerak) lalu sederhanakan (Douglas–Peucker) agar mudah dibangun
  let P = path;
  for (let it = 0; it < (o.smooth ?? 2); it++) P = P.map((p, i) => (i === 0 || i === P.length - 1 ? p : [(P[i - 1][0] + 2 * p[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * p[1] + P[i + 1][1]) / 4]));
  P = dp(P, o.simplify ?? cell * 0.35);
  // densifikasi untuk profil
  const Q = []; for (let i = 0; i < P.length; i++) { if (i) { const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / Math.max(2, cell / 2))); for (let k = 1; k < n; k++) Q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } Q.push(P[i]); }
  const ch = [0]; for (let i = 1; i < Q.length; i++) ch.push(ch[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const zt = Q.map(p => zAt(p[0], p[1]) ?? NaN).map((z, i, a) => (isFinite(z) ? z : (a[i - 1] ?? zA)));
  const L = ch[ch.length - 1];
  const feasible = Math.abs(zB - zA) <= G * L + 1e-6;
  const zd = gradeProfile(ch, zt, G * 100, zA, feasible ? zB : null);
  const pts = Q.map((p, i) => [p[0], p[1], zd[i]]);
  let maxCut = 0, maxFill = 0; zd.forEach((z, i) => { const d = zt[i] - z; if (d > maxCut) maxCut = d; if (-d > maxFill) maxFill = -d; });
  return { pts, length: L, zStart: zd[0], zEnd: zd[zd.length - 1], feasible, cell, hard: hardOk, maxCut, maxFill, gradeMax: gradeCheck(pts).maxAbs, straight: D };
}
function dp(P, tol) {
  if (P.length < 3) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = -1, mi = -1; const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } } if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return P.filter((_, i) => keep[i]);
}
