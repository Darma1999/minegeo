// MineGeo Survey — inti perataan kuadrat terkecil (least square) jaringan 1D / 2D / 3D dan statistiknya. Modul murni, tanpa DOM.
// Model: arah + orientasi per berdiri alat, jarak miring / datar, zenit, beda tinggi, azimut, koordinat berbobot.
// Jarak datar grid = jarak datar lapangan × faktor skala; kelengkungan bumi & refraksi ikut di sudut zenit: garis bidik terputar
// (1 − k)·D/2R terhadap bidang datar di tengah sisi, jadi jarak miringnya sendiri tidak berubah.
export const RHO = 206264.80624709636;            // detik busur per radian
export const R_BUMI = 6371000;
export const D2R = Math.PI / 180;
export const wrap2 = (a) => { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };          // 0 … 2π
export const wrap1 = (a) => { a = wrap2(a); return a > Math.PI ? a - 2 * Math.PI : a; };        // −π … π

// ---------- sebaran statistik ----------
const LG = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
function lnGamma(x) { let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of LG) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
export function gammaP(a, x) {                                                                   // gamma taklengkap teratur P(a, x)
  if (!(x > 0)) return 0;
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let i = 0; i < 2000; i++) { del *= x / ++ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 2000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-15) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
export const chi2cdf = (x, n) => gammaP(n / 2, x / 2);
export function chi2inv(p, n) { let lo = 0, hi = Math.max(10, n * 4 + 60); while (chi2cdf(hi, n) < p) hi *= 2; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (chi2cdf(m, n) < p) lo = m; else hi = m; if (hi - lo < 1e-11 * (1 + hi)) break; } return (lo + hi) / 2; }
export const erf = (x) => (x < 0 ? -1 : 1) * gammaP(0.5, x * x);
export const normCdf = (x) => 0.5 * (1 + erf(x / Math.SQRT2));
export function normInv(p) { let lo = -12, hi = 12; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (normCdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }

// ---------- elips & galat lingkaran ----------
export function ellipse(qee, qnn, qen) {   // simpangan baku sumbu panjang / pendek dan azimut sumbu panjang (derajat dari utara)
  const m = (qee + qnn) / 2, w = Math.hypot((qnn - qee) / 2, qen);
  const a = Math.sqrt(Math.max(0, m + w)), b = Math.sqrt(Math.max(0, m - w));
  let az = 0.5 * Math.atan2(2 * qen, qnn - qee) / D2R; if (az < 0) az += 180;
  return { a, b, az: a > 0 ? az : 0 };
}
// peluang titik sebenarnya jatuh di dalam lingkaran berjari-jari R (sebaran normal dwimatra, simpangan sumbu a ≥ b)
export function circleProb(R, a, b) {
  if (!(a > 0)) return 1; if (!(R > 0)) return 0;
  const n = 200, h = Math.PI / 2 / n; let s = 0;
  for (let i = 0; i <= n; i++) { const t = i * h, x = R * Math.sin(t), y = R * Math.cos(t); const f = Math.exp(-0.5 * (x / a) ** 2) * (b > 0 ? erf(y / (b * Math.SQRT2)) : (y > 0 ? 1 : 0)) * y; s += f * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); }
  return Math.min(1, 2 * s * h / 3 / (a * Math.sqrt(2 * Math.PI)));
}
const ZN = new Map(), zn = (p) => { if (!ZN.has(p)) ZN.set(p, normInv((1 + p) / 2)); return ZN.get(p); };
// jari-jari dengan peluang p: selalu di antara kasus satu arah (b = 0) dan lingkaran (b = a), dicari dengan garis potong
export function circularError(a, b, p) {
  if (!(a > 0)) return 0; const r = Math.max(0, Math.min(1, b / a)); let x0 = zn(p) - 1e-9, x1 = Math.sqrt(-2 * Math.log(1 - p)) + 1e-9; if (r < 1e-9) return zn(p) * a;
  let f0 = circleProb(x0, 1, r) - p, f1 = circleProb(x1, 1, r) - p, x = x1, sd = 0;
  for (let i = 0; i < 60 && x1 - x0 > 1e-10 && f0 !== f1; i++) { x = (x0 * f1 - x1 * f0) / (f1 - f0); if (!(x > x0 && x < x1)) x = (x0 + x1) / 2; const f = circleProb(x, 1, r) - p; if (Math.abs(f) < 1e-11) break; if (f < 0) { x0 = x; f0 = f; if (sd === -1) f1 /= 2; sd = -1; } else { x1 = x; f1 = f; if (sd === 1) f0 /= 2; sd = 1; } }
  return x * a;
}
export const LE90 = 1.6448536269514722, LE95 = 1.959963984540054, K95 = 2.4477468306808166;     // K95: pengali elips 95 % (√χ²₀,₉₅;₂)

// ---------- aljabar ----------
// Jaringan ukur hampir kosong (titik hanya terhubung ke tetangganya): urutan RCM merapatkan isinya ke diagonal, lalu Cholesky
// hanya mengerjakan bagian yang berisi. adj[i] = tetangga parameter i.
export function rcm(adj, n) {
  const deg = adj.map(a => a.size), seen = new Uint8Array(n), out = [], bfs = (s) => { const L = [s], lv = new Map([[s, 0]]); for (let h = 0; h < L.length; h++) for (const k of [...adj[L[h]]].sort((a, b) => deg[a] - deg[b])) if (!lv.has(k)) { lv.set(k, lv.get(L[h]) + 1); L.push(k); } return { L, d: lv.get(L[L.length - 1]) }; };
  for (let i = 0; i < n; i++) if (!seen[i]) { let r = bfs(i), e = r.L[r.L.length - 1]; for (let t = 0; t < 4; t++) { const q = bfs(e); if (q.d <= r.d && t) break; r = q; e = q.L[q.L.length - 1]; } for (const k of r.L) { seen[k] = 1; out.push(k); } }
  return out.reverse();
}
// N = L Lᵀ (dinormalkan diagonal, urutan pm). Hasil { solve(b) } atau { bad: indeks tak tertentu }
export function factor(N, n, pm) {
  const s = new Float64Array(n), f = new Int32Array(n), L = new Float64Array(n * n); for (let i = 0; i < n; i++) { const d = N[i * n + i]; if (!(d > 0)) return { bad: i }; s[i] = 1 / Math.sqrt(d); }
  for (let i = 0; i < n; i++) {
    const pi = pm[i], ri = pi * n, a = i * n; let c = 0; while (c < i && N[ri + pm[c]] === 0) c++; f[i] = c;
    for (let j = c; j <= i; j++) { const pj = pm[j], b = j * n; let v = N[ri + pj] * s[pi] * s[pj]; for (let k = c > f[j] ? c : f[j]; k < j; k++) v -= L[a + k] * L[b + k]; if (i === j) { if (!(v > 1e-11)) return { bad: pi }; L[a + i] = Math.sqrt(v); } else L[a + j] = v / L[b + j]; }
  }
  const y = new Float64Array(n), run = (z) => {   // z = baris pertama yang berisi
    for (let i = z; i < n; i++) { const a = i * n; let v = y[i]; for (let k = f[i] > z ? f[i] : z; k < i; k++) v -= L[a + k] * y[k]; y[i] = v / L[a + i]; }
    for (let i = n - 1; i >= 0; i--) { const a = i * n, v = y[i] / L[a + i]; y[i] = v; if (v) for (let k = f[i]; k < i; k++) y[k] -= L[a + k] * v; }
  };
  const back = () => { const x = new Float64Array(n); for (let i = 0; i < n; i++) x[pm[i]] = y[i] * s[pm[i]]; return x; }, at = new Int32Array(n); for (let i = 0; i < n; i++) at[pm[i]] = i;
  return { solve(b) { for (let i = 0; i < n; i++) y[i] = b[pm[i]] * s[pm[i]]; run(0); return back(); }, col(p) { y.fill(0); y[at[p]] = s[p]; run(at[p]); return back(); } };   // col = kolom ke-p dari N⁻¹
}

/* ---------- perataan ----------
   net = { pts: { nama: { e, n, z, fixXY, fixZ, noXY, noZ } }, obs: [...], sf: (e, h) => skala, k: koefisien refraksi, curv: bool }
   obs: { t, from, to, set, val, s, hi, ht }  t = dir | sd | hd | zen | dh | az | e | n | z   (sudut radian, jarak m; s = simpangan baku satuan sama)
   opt = { free, sim, maxIter, alpha, only } — free: jaringan bebas (batasan dalam); sim: hanya ketelitian (nilai ukur = nilai hitung);
   trace: fungsi(putaran) dipanggil sebelum koreksi diterapkan;
   only: [nama] = kovarians titik itu saja; []: tanpa kovarians (cepat, tanpa redundansi) */
export function solveNet(net, opt = {}) {
  const pts = {}, names = Object.keys(net.pts), U = [], ix = {}, sets = {}, kr = net.curv === false ? 0 : (1 - (net.k ?? 0.13)) / (2 * R_BUMI);
  for (const nm of names) { const p = net.pts[nm]; pts[nm] = { e: +p.e || 0, n: +p.n || 0, z: +p.z || 0 }; }
  const free = !!opt.free;
  const obs = net.obs.filter(o => o.s > 0 && (o.t === 'e' || o.t === 'n' || o.t === 'z' ? !free && pts[o.to] : pts[o.from] && pts[o.to]));
  const usedXY = new Set(), usedZ = new Set();
  for (const o of obs) { if (o.t !== 'dh' && o.t !== 'z') { usedXY.add(o.to); if (o.from) usedXY.add(o.from); } if (o.t === 'zen' || o.t === 'sd' || o.t === 'dh' || o.t === 'z') { usedZ.add(o.to); if (o.from) usedZ.add(o.from); } }
  for (const nm of names) {
    const p = net.pts[nm], q = ix[nm] = { e: -1, n: -1, z: -1 };
    if (usedXY.has(nm) && !p.noXY && (free || !p.fixXY)) { q.e = U.push([nm, 'e']) - 1; q.n = U.push([nm, 'n']) - 1; }
    if (usedZ.has(nm) && !p.noZ && (free || !p.fixZ)) q.z = U.push([nm, 'z']) - 1;
  }
  const scale = net.sf || (() => 1);
  for (const o of obs) if (o.t === 'dir' && !sets[o.set]) sets[o.set] = { i: U.push([o.set, 'o']) - 1, o: null };
  // orientasi awal = rata-rata (azimut − bacaan)
  const azOf = (a, b) => Math.atan2(b.e - a.e, b.n - a.n);
  for (const k in sets) { let x = 0, y = 0; for (const o of obs) if (o.t === 'dir' && o.set === k) { const d = azOf(pts[o.from], pts[o.to]) - o.val; x += Math.cos(d); y += Math.sin(d); } sets[k].o = opt.sim ? 0 : Math.atan2(y, x); }
  const u = U.length, m = obs.length;
  if (!u) return { ok: false, err: 'Tidak ada titik yang perlu dihitung' };
  if (u > 2400) return { ok: false, err: 'Jaringan terlalu besar untuk sekali hitung (lebih dari 800 titik kontrol)' };
  // persamaan pengamatan: nilai hitung + turunan
  const eq = (o) => {
    const A = [], B = pts[o.to], ib = ix[o.to];
    if (o.t === 'e' || o.t === 'n' || o.t === 'z') { if (ib[o.t] >= 0) A.push([ib[o.t], 1]); return { c: B[o.t], A }; }
    const P = pts[o.from], ia = ix[o.from], put = (i, v) => { if (i >= 0) A.push([i, v]); };
    const de = B.e - P.e, dn = B.n - P.n, dz = B.z + (o.ht || 0) - P.z - (o.hi || 0), g = Math.hypot(de, dn) || 1e-9;
    if (o.t === 'dir' || o.t === 'az') { const fe = dn / (g * g), fn = -de / (g * g); put(ib.e, fe); put(ib.n, fn); put(ia.e, -fe); put(ia.n, -fn); let c = Math.atan2(de, dn); if (o.t === 'dir') { c -= sets[o.set].o; A.push([sets[o.set].i, -1]); } return { c, A, ang: true }; }
    if (o.t === 'dh') { put(ib.z, 1); put(ia.z, -1); return { c: dz, A }; }
    const f = scale((P.e + B.e) / 2, (P.z + B.z) / 2) || 1, h = g / f, ue = de / g, un = dn / g;
    if (o.t === 'hd') { put(ib.e, ue / f); put(ib.n, un / f); put(ia.e, -ue / f); put(ia.n, -un / f); return { c: h, A }; }
    const s = Math.hypot(h, dz) || 1e-9;
    if (o.t === 'sd') { const fh = h / s / f, fz = dz / s; put(ib.e, ue * fh); put(ib.n, un * fh); put(ia.e, -ue * fh); put(ia.n, -un * fh); put(ib.z, fz); put(ia.z, -fz); return { c: s, A }; }
    const fh = (dz / (s * s) + kr) / f, fz = -h / (s * s);   // zenit
    put(ib.e, ue * fh); put(ib.n, un * fh); put(ia.e, -ue * fh); put(ia.n, -un * fh); put(ib.z, fz); put(ia.z, -fz); return { c: Math.atan2(h, dz) + kr * h, A, ang: true };
  };
  // batasan dalam (jaringan bebas): pergeseran E, N, Z dan putaran — hanya yang memang tidak ditentukan ukuran
  let G = null, ng = 0;
  if (free) {
    const pn = names.filter(k => ix[k].e >= 0), zn = names.filter(k => ix[k].z >= 0), cols = [];
    if (pn.length) {
      const ce = pn.reduce((s, k) => s + pts[k].e, 0) / pn.length, cn = pn.reduce((s, k) => s + pts[k].n, 0) / pn.length;
      const r = Math.sqrt(pn.reduce((s, k) => s + (pts[k].e - ce) ** 2 + (pts[k].n - cn) ** 2, 0)) || 1, q = 1 / Math.sqrt(pn.length);
      cols.push(pn.map(k => [ix[k].e, q]), pn.map(k => [ix[k].n, q]));
      if (!obs.some(o => o.t === 'az')) cols.push(pn.flatMap(k => [[ix[k].e, (pts[k].n - cn) / r], [ix[k].n, -(pts[k].e - ce) / r]]));
    }
    if (zn.length) { const q = 1 / Math.sqrt(zn.length); cols.push(zn.map(k => [ix[k].z, q])); }
    G = cols; ng = cols.length;
  }
  let N, rhs, Q, F, pm, iter = 0, last = Infinity, conv = false;
  const maxIt = opt.sim ? 1 : opt.maxIter || 25;
  const W = opt.weights || null;     // pengali bobot (perataan robust)
  const build = () => {
    N = new Float64Array(u * u); rhs = new Float64Array(u);
    for (let i = 0; i < m; i++) { const o = obs[i], q = eq(o); let l = opt.sim ? 0 : o.val - q.c; if (q.ang) l = wrap1(l); o._l = l; o._A = q.A; o._c = q.c; const p = (W ? W[i] : 1) / (o.s * o.s); for (const [a, va] of q.A) { rhs[a] += p * va * l; for (const [b, vb] of q.A) N[a * u + b] += p * va * vb; } }
  };
  let cw = 1;
  for (; iter < maxIt; iter++) {
    build();
    if (!pm) { if (ng) pm = Array.from({ length: u }, (_, i) => i); else { const adj = Array.from({ length: u }, () => new Set()); for (const o of obs) for (const [a] of o._A) for (const [b] of o._A) if (a !== b) adj[a].add(b); pm = rcm(adj, u); } }
    if (ng) { let tr = 0; for (let i = 0; i < u; i++) if (U[i][1] !== 'o') tr = Math.max(tr, N[i * u + i]); cw = tr; for (const g of G) for (const [a, va] of g) for (const [b, vb] of g) N[a * u + b] += cw * va * vb; }
    F = factor(N, u, pm);
    if (F.bad !== undefined) { const [nm, ax] = U[F.bad]; return { ok: false, err: ax === 'o' ? 'Orientasi alat di {t} tidak bisa ditentukan' : ax === 'z' ? 'Tinggi titik {t} tidak bisa ditentukan dari ukuran yang ada' : 'Posisi titik {t} tidak bisa ditentukan dari ukuran yang ada', vars: { t: ax === 'o' ? (obs.find(o => o.set === nm) || {}).from || nm : nm }, pt: nm }; }
    const D = opt.sim ? new Float64Array(u) : F.solve(rhs); let mx = 0; if (opt.trace) opt.trace({ U, D, F, pts: JSON.parse(JSON.stringify(pts)), ori: Object.fromEntries(Object.entries(sets).map(([k, q]) => [k, q.o])), obs: obs.map(o => ({ o, A: o._A, l: o._l })) });   // isi satu putaran, untuk lembar matriks
    for (let i = 0; i < u; i++) { const d = D[i], [nm, ax] = U[i]; if (ax === 'o') sets[nm].o += d; else { pts[nm][ax] += d; mx = Math.max(mx, Math.abs(d)); } if (!isFinite(d)) return { ok: false, err: 'Perataan tidak konvergen — periksa koordinat awal dan ukuran yang sangat menyimpang' }; }
    if (opt.sim || mx < 1e-7) { conv = true; iter++; break; }
    if (iter > 8 && mx > last * 5) return { ok: false, err: 'Perataan tidak konvergen — periksa koordinat awal dan ukuran yang sangat menyimpang' };
    last = mx;
  }
  if (!conv && last > 1e-4) return { ok: false, err: 'Perataan tidak konvergen — periksa koordinat awal dan ukuran yang sangat menyimpang' };
  const only = opt.only ? new Set(opt.only) : null; Q = only && !only.size ? null : new Float64Array(u * u);
  if (Q) {
    const need = (i) => !only || (U[i][1] !== 'o' && only.has(U[i][0])); for (let i = 0; i < u; i++) if (need(i)) Q.set(F.col(i), i * u);
    if (ng) for (const g of G) {   // kovarians jaringan bebas: Q = M − c·(M g)(M g)ᵀ, M = (N + c·G Gᵀ)⁻¹
      const b = new Float64Array(u); for (const [a, va] of g) b[a] = va; const h = F.solve(b); for (let i = 0; i < u; i++) if (need(i) && h[i]) { const c = cw * h[i], r = i * u; for (let j = 0; j < u; j++) Q[r + j] -= c * h[j]; }
    }
  }
  build();
  let vtpv = 0; const out = [];
  for (let i = 0; i < m; i++) {
    const o = obs[i], v = opt.sim ? 0 : -o._l, p = 1 / (o.s * o.s); let q = 0;
    if (!only) for (const [a, va] of o._A) for (const [b, vb] of o._A) q += va * vb * Q[a * u + b];
    const r = Math.max(0, Math.min(1, 1 - q * p)); vtpv += v * v * p;
    out.push({ o, t: o.t, from: o.from, to: o.to, set: o.set, id: o.id, val: opt.sim ? o._c : o.val, adj: o._c, v, s: o.s, sa: Math.sqrt(Math.max(0, q)), r, w: r > 1e-6 ? v / (o.s * Math.sqrt(r)) : 0, mdb: r > 1e-6 ? 4.132 * o.s / Math.sqrt(r) : Infinity });
  }
  for (const o of obs) { delete o._l; delete o._A; delete o._c; }
  const dof = m - u + ng, s0 = dof > 0 ? Math.sqrt(vtpv / dof) : null, al = opt.alpha || 0.05;
  const chi = dof > 0 && !opt.sim ? { x: vtpv, lo: chi2inv(al / 2, dof), hi: chi2inv(1 - al / 2, dof), alpha: al } : null;
  if (chi) { chi.pass = chi.x >= chi.lo && chi.x <= chi.hi; chi.fLo = Math.sqrt(chi.lo / dof); chi.fHi = Math.sqrt(chi.hi / dof); }
  // pengali kovarians: bila uji χ² gagal di sisi atas, ketelitian diperbesar dengan s0 (tidak pernah diperkecil)
  const ks = chi && chi.x > chi.hi ? s0 : 1;
  const cov = (a, i, b, j) => { const p = ix[a] && ix[a][i], q = ix[b] && ix[b][j]; return Q && p >= 0 && q >= 0 ? Q[p * u + q] * ks * ks : 0; };
  const res = {};
  for (const nm of names) { const p = net.pts[nm], q = ix[nm]; if (!usedXY.has(nm) && !usedZ.has(nm)) continue; res[nm] = { ...pts[nm], hasXY: q.e >= 0 || (!!p.fixXY && !p.noXY), hasZ: q.z >= 0 || (!!p.fixZ && !p.noZ), freeXY: q.e >= 0, freeZ: q.z >= 0, see: cov(nm, 'e', nm, 'e'), snn: cov(nm, 'n', nm, 'n'), sen: cov(nm, 'e', nm, 'n'), szz: cov(nm, 'z', nm, 'z') }; }
  const ori = {}; for (const k in sets) ori[k] = { o: wrap2(sets[k].o), s: only ? null : Math.sqrt(Math.max(0, Q[sets[k].i * u + sets[k].i])) * ks };
  return { ok: true, iter, dof, m, u: u - ng, vtpv, s0, chi, ks, pts: res, obs: out, ori, cov, free, sim: !!opt.sim };
}

// ketelitian relatif dua titik (dipakai untuk tembusan): elips selisih + komponen memanjang / melintang arah az (derajat)
export function relative(R, a, b, az) {
  const c = (i, j) => R.cov(a, i, a, j) + R.cov(b, i, b, j) - R.cov(a, i, b, j) - R.cov(b, i, a, j);
  const qe = c('e', 'e'), qn = c('n', 'n'), qx = c('e', 'n'), qz = c('z', 'z'), el = ellipse(qe, qn, qx);
  const A = R.pts[a], B = R.pts[b]; if (az == null) az = Math.atan2(B.e - A.e, B.n - A.n) / D2R;
  const s = Math.sin(az * D2R), k = Math.cos(az * D2R);
  return { ...el, az0: az, lon: Math.sqrt(Math.max(0, s * s * qe + k * k * qn + 2 * s * k * qx)), lat: Math.sqrt(Math.max(0, k * k * qe + s * s * qn - 2 * s * k * qx)), z: Math.sqrt(Math.max(0, qz)), ce95: circularError(el.a, el.b, 0.95) };
}

// perataan robust (bobot Huber/Danish berulang): bobot kecil = ukuran yang dicurigai. Hanya petunjuk, tidak mengubah hasil akhir
// redundansi diambil dari perataan awal; tiap ulangan mulai dari koordinat ulangan sebelumnya
export function robustWeights(net, opt = {}) {
  let W = null, R = opt.base || solveNet(net, opt); if (!R.ok) return null; const red = R.obs.map(o => o.r); let cur = net;
  for (let it = 0; it < 15; it++) {
    if (it) { cur = { ...net, pts: Object.fromEntries(Object.entries(net.pts).map(([k, p]) => [k, R.pts[k] ? { ...p, e: R.pts[k].e, n: R.pts[k].n, z: R.pts[k].z } : p])) }; R = solveNet(cur, { ...opt, weights: W, only: [] }); if (!R.ok) return null; }
    const std = (o, i) => (red[i] > 0.01 ? Math.abs(o.v) / (o.s * Math.sqrt(Math.max(red[i], 0.05))) : null), med = R.obs.map(std).filter(x => x != null).sort((a, b) => a - b), sc = Math.max(1, (med[Math.floor(med.length / 2)] || 0) / 0.6745);
    let ch = 0; const N = R.obs.map((o, i) => { const x = (std(o, i) || 0) / sc, w = x <= 2 ? 1 : it < 3 ? 2 / x : Math.max(1e-6, Math.exp(-((x - 2) ** 1.4) * 0.35)); ch = Math.max(ch, Math.abs(w - (W ? W[i] : 1))); return w; });
    W = N; if (ch < 0.01) break;
  }
  return R.obs.map((o, i) => ({ id: o.id, t: o.t, from: o.from, to: o.to, w: W[i], v: o.v }));
}

// pencarian salah ukur (data snooping): ukuran dengan |w| terbesar di atas batas dikeluarkan satu per satu lalu dihitung ulang
export function snoop(net, opt = {}) {
  const crit = opt.crit || 3.29, out = [], group = opt.group || ((o) => o); let N = { ...net, obs: net.obs.slice() }, R = opt.base || solveNet(N, opt); const first = R;
  for (let k = 0; k < (opt.max || 10) && R.ok && R.dof > 0; k++) {
    let best = null; for (const o of R.obs) if (o.r > 0.02 && Math.abs(o.w) > crit && (!best || Math.abs(o.w) > Math.abs(best.w))) best = o;
    if (!best) break;
    const key = group(best.o), next = { ...N, obs: N.obs.filter(o => group(o) !== key) }, R2 = solveNet(next, opt);
    out.push({ id: best.id, t: best.t, from: best.from, to: best.to, v: best.v, w: best.w, est: best.r > 0 ? best.v / best.r : null, s0: R.s0, s0After: R2.ok ? R2.s0 : null, broken: !R2.ok || undefined });
    if (!R2.ok) break; N = next; R = R2;
  }
  return { list: out, before: first, after: R };
}
