// MineGeo - SOLID BUKAAN TAMBANG BAWAH TANAH (fungsi murni, tanpa DOM; diuji di tests/ug-tests.mjs)
//
//  profile(kind, w, h, o)      → bentuk penampang [[u, v]] (u = mendatar, v = ke atas; 0,0 = tengah lantai)
//  tunnelAlong(path, prof, o)  → solid desain: penampang didorong sepanjang centerline lantai (belokan disambung miring tepat)
//  autoPath(pts)               → garis tengah bukaan dari titik dinding / atap / lantai
//  solidFromPoints(pts, path)  → solid dari titik & garis hasil ukur total station: SETIAP titik menjadi sudut solid
//  solidFromSections(rings)    → solid dari penampang berurutan (tegak, miring, atau mendatar; drift, stope, shaft)
//  chainageOf(path, p)         → jarak sepanjang centerline
// Semua hasil: { pts, tris, … } tertutup rapat dengan normal ke luar. Solid dari awan titik ada di ugcloud.js.
import Delaunator from 'delaunator';
import { earIdx, solidStats, flipSolid } from './solid.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const P3 = (p) => [+p[0], +p[1], +p[2] || 0], TAU = Math.PI * 2;
const median = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
export const cleanPath = (L, tol = 1e-3) => { const R = []; for (const q of L) { const p = P3(q); if (!R.length || dist(R[R.length - 1], p) > tol) R.push(p); } return R; };
export const pathLength = (L) => { let s = 0; for (let i = 1; i < L.length; i++) s += dist(L[i - 1], L[i]); return s; };
function outward(pts, tris) { const s = solidStats(pts, tris); return s.inverted ? { pts, tris: flipSolid(tris), stats: { ...s, inverted: false, signedVolume: s.volume } } : { pts, tris, stats: s }; }

// ---------- penampang ----------
export const PROFILES = [['arch', 'Tapal kuda (dinding tegak, atap lengkung)'], ['rect', 'Kotak'], ['circle', 'Lingkaran (raise / shaft)'], ['custom', 'Gambar sendiri (polygon terpilih)']];
export function profile(kind, w, h, o = {}) {
  w = +w; h = +h; const n = o.seg || 24;
  if (!(w > 0)) throw new Error('Lebar bukaan harus lebih dari 0');
  if (kind === 'circle') { const r = w / 2; return Array.from({ length: n * 2 }, (_, i) => [r * Math.cos(Math.PI * i / n - Math.PI / 2), r + r * Math.sin(Math.PI * i / n - Math.PI / 2)]); }
  if (!(h > 0)) throw new Error('Tinggi bukaan harus lebih dari 0');
  if (kind === 'rect') return [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
  // tapal kuda: tinggi lengkung (rise) di atas dinding tegak; busur lingkaran / elips setengah
  const rise = Math.min(h, o.rise > 0 ? +o.rise : Math.min(w / 2, h / 2)), hw = h - rise, R = [[-w / 2, 0], [w / 2, 0]];
  const circ = rise < w / 2 - 1e-9, rr = (w * w / 4 + rise * rise) / (2 * rise), a0 = Math.asin(Math.min(1, w / 2 / rr));
  for (let i = 0; i <= n; i++) {
    const t = 1 - 2 * i / n, p = circ ? [rr * Math.sin(a0 * t), h - rr + rr * Math.cos(a0 * t)] : [w / 2 * Math.sin(Math.PI / 2 * t), hw + rise * Math.cos(Math.PI / 2 * t)];
    if (hw < 1e-9 && (i === 0 || i === n)) continue; R.push(p);
  }
  return R;
}
// polygon yang digambar di denah / penampang → [[u, v]] dengan tengah bawah di (0, 0); polygon tegak dibaca menurut bidangnya
export function profileFromRing(ring) {
  const P = openRing(ring); if (P.length < 3) throw new Error('Penampang perlu minimal 3 titik');
  const zs = P.map(p => p[2]), flat = Math.max(...zs) - Math.min(...zs) < 1e-6; let Q;
  if (flat) Q = P.map(p => [p[0], p[1]]);
  else { const nn = newell(P), a = unit(Math.hypot(nn[0], nn[1]) > 1e-9 ? [-nn[1], nn[0], 0] : [1, 0, 0]); Q = P.map(p => [dot(sub(p, P[0]), a), p[2] - P[0][2]]); }
  const u = Q.map(q => q[0]), v = Q.map(q => q[1]), cu = (Math.min(...u) + Math.max(...u)) / 2, v0 = Math.min(...v);
  Q = Q.map(q => [q[0] - cu, q[1] - v0]); return area2(Q) < 0 ? Q.reverse() : Q;
}
export const area2 = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
export const ringArea = (P) => len(newell(P));
function newell(P) { const o = P[0], n = [0, 0, 0]; for (let i = 1; i + 1 < P.length; i++) { const c = cross(sub(P[i], o), sub(P[i + 1], o)); n[0] += c[0] / 2; n[1] += c[1] / 2; n[2] += c[2] / 2; } return n; }
function openRing(R) { const P = cleanPath(R, 1e-6); if (P.length > 2 && dist(P[0], P[P.length - 1]) < 1e-6) P.pop(); return P; }

// ---------- dorong penampang sepanjang centerline ----------
// Tegak (drift, ramp): lebar diukur mendatar tegak lurus arah, tinggi diukur vertikal. Curam (> 60°, raise / shaft): tegak lurus sumbu.
// Di tiap belokan kedua ruas bertemu di bidang bagi sudut, jadi tidak ada celah atau tumpang tindih di sumbu.
export function tunnelAlong(path, prof, o = {}) {
  const L = cleanPath(path); if (L.length < 2) throw new Error('Centerline perlu minimal 2 titik');
  const D = []; for (let i = 0; i + 1 < L.length; i++) D.push(unit(sub(L[i + 1], L[i])));
  const mode = o.plane && o.plane !== 'auto' ? o.plane : (Math.max(...D.map(d => Math.abs(d[2]))) > Math.sin(Math.PI / 3) ? 'perp' : 'vert');
  const ring2 = area2(prof) < 0 ? prof.slice().reverse() : prof, n = ring2.length, rings = []; let sharp = 0, used = 0;
  const wmax = Math.max(...ring2.map(p => Math.abs(p[0])));
  const cut = (R, d, c, nn) => R.map(p => { const k = dot(d, nn); return add(p, d, dot(sub(c, p), nn) / k); });
  const H = D.map(d => mode === 'vert' ? unit([d[0], d[1], 0]) : d);
  if (mode === 'vert' && D.some(d => Math.hypot(d[0], d[1]) < 1e-6)) throw new Error('Ada ruas centerline yang tegak. Pakai bidang tegak lurus sumbu.');
  // cincin awal di titik pertama
  const r0 = mode === 'vert' ? [H[0][1], -H[0][0], 0] : unit(Math.abs(D[0][2]) < 0.999 ? [D[0][1], -D[0][0], 0] : [1, 0, 0]), u0 = mode === 'vert' ? [0, 0, 1] : cross(r0, D[0]);
  const axis = mode === 'perp' && o.center !== false ? median([Math.min(...ring2.map(p => p[1])), Math.max(...ring2.map(p => p[1]))]) : 0;   // raise: centerline = sumbu tengah
  let cur = ring2.map(p => add(add(L[0], r0, p[0]), u0, p[1] - axis)); rings.push(cur);
  for (let i = 1; i < L.length; i++) {
    const last = i === L.length - 1, a = H[i - 1], b = last ? a : H[i], m = add(a, b); let nn = len(m) < 1e-6 ? a : unit(m);
    const c = dot(a, nn); if (c < 0.35) throw Object.assign(new Error('Belokan centerline di titik {n} terlalu tajam (lebih dari 139°)'), { v: { n: i + 1 } });
    const t = wmax * Math.sqrt(1 - c * c) / c; if (t > Math.min(dist(L[i - 1], L[i]), last ? Infinity : dist(L[i], L[i + 1]))) sharp++;
    if (mode !== 'vert') { cur = cut(cur, D[i - 1], L[i], nn); rings.push(cur); continue; }
    // tegak: lantai selalu datar ke samping. Sisi dalam tikungan lebih pendek, jadi puntiran lantainya dibatasi di tikungan saja:
    // ditambahkan cincin sedikit sebelum dan sesudah tikungan tajam pada jalur yang menanjak.
    const at = (p, h, k) => ring2.map(q => add(add(p, [h[1], -h[0], 0], q[0] / k), [0, 0, 1], q[1])), horiz = (d) => 2 * t / Math.hypot(d[0], d[1]), l0 = dist(L[i - 1], L[i]), bend = !last && c < 0.9962 && (Math.abs(D[i - 1][2]) > 1e-4 || Math.abs(D[i][2]) > 1e-4);
    if (bend && horiz(D[i - 1]) + used + 0.01 < l0) rings.push(at(add(L[i], D[i - 1], -horiz(D[i - 1])), a, 1));
    rings.push(at(L[i], nn, c)); used = 0;
    if (bend) { const n2 = i + 2 < L.length ? add(b, H[i + 1]) : null, c2 = n2 && len(n2) > 1e-6 ? dot(b, unit(n2)) : 1, t2 = c2 > 0.35 ? wmax * Math.sqrt(Math.max(0, 1 - c2 * c2)) / c2 : 0, h = horiz(D[i]); if (h + t2 * h / (t || 1) + 0.02 < dist(L[i], L[i + 1])) { rings.push(at(add(L[i], D[i], h), b, 1)); used = h; } }
  }
  const pts = rings.flat(), tris = [], cap = earIdx(ring2), off = (rings.length - 1) * n;
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) { const q = (k + 1) % n, A = i * n + k, B = i * n + q, C = A + n, E = B + n; if (ring2[q][0] >= ring2[k][0]) tris.push(A, B, E, A, E, C); else tris.push(A, B, C, B, E, C); }   // diagonal lantai & atap searah, jadi tingginya sama di mana pun
  for (let i = 0; i < cap.length; i += 3) tris.push(cap[i], cap[i + 2], cap[i + 1], off + cap[i], off + cap[i + 1], off + cap[i + 2]);
  const r = outward(pts, tris); return { ...r, info: { length: pathLength(L), area: Math.abs(area2(ring2)) / 2, mode, sharp, sections: rings.length } };
}
// perhalus belokan: sudut centerline diganti busur berjari-jari r
export function filletPath(path, r, step = 1) {
  const L = cleanPath(path); if (!(r > 0) || L.length < 3) return L; const out = [L[0]];
  for (let i = 1; i + 1 < L.length; i++) {
    const a = unit(sub(L[i - 1], L[i])), b = unit(sub(L[i + 1], L[i])), ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))); if (Math.PI - ang < 0.01 || ang < 0.05) { out.push(L[i]); continue; }
    const t = Math.min(r / Math.tan(ang / 2), dist(L[i - 1], L[i]) * 0.49, dist(L[i], L[i + 1]) * 0.49), rr = t * Math.tan(ang / 2), c = add(L[i], unit(add(a, b)), rr / Math.sin(ang / 2));
    const p0 = add(L[i], a, t), p1 = add(L[i], b, t), v0 = sub(p0, c), v1 = sub(p1, c), sw = Math.PI - ang, k = Math.max(2, Math.ceil(rr * sw / step));
    for (let j = 0; j <= k; j++) { const s = j / k; out.push(add(add(c, v0, Math.sin((1 - s) * sw) / Math.sin(sw)), v1, Math.sin(s * sw) / Math.sin(sw))); }
  }
  out.push(L[L.length - 1]); return cleanPath(out);
}

// ---------- posisi terhadap centerline ----------
function pathFrame(L) {
  const S = [0], T = [], R = [], U = []; for (let i = 0; i + 1 < L.length; i++) { T.push(unit(sub(L[i + 1], L[i]))); S.push(S[i] + dist(L[i], L[i + 1])); }
  const steep = T.some(t => Math.abs(t[2]) > 0.87);
  for (let i = 0; i < T.length; i++) {
    let r; if (!steep || !i) r = Math.hypot(T[i][0], T[i][1]) > 1e-6 ? unit([T[i][1], -T[i][0], 0]) : [1, 0, 0];
    else { const p = R[i - 1]; r = unit(add(p, T[i], -dot(p, T[i]))); }
    R.push(r); U.push(cross(r, T[i]));
  }
  return { L, S, T, R, U, steep, total: S[S.length - 1] };
}
// s boleh < 0 atau > panjang (ujung diperpanjang lurus, hanya bila tidak ada ruas lain yang dekat: ramp spiral); i = ruas terdekat
function locate(F, p) {
  let best = Infinity, bi = 0, bt = 0; const n = F.T.length;
  for (let i = 0; i < n; i++) {
    const a = F.L[i], l = F.S[i + 1] - F.S[i], x = dot(sub(p, a), F.T[i]), t = Math.max(i ? 0 : -Infinity, Math.min(i === n - 1 ? Infinity : l, x));
    const q = add(a, F.T[i], t), d = dist(p, q) + 0.5 * Math.max(0, -t, t - l); if (d < best - 1e-12) { best = d; bi = i; bt = t; }
  }
  return { i: bi, s: F.S[bi] + bt, d: best };
}
export function chainageOf(path, p) { return locate(pathFrame(cleanPath(path)), P3(p)).s; }
export function pointAt(path, s) {
  const F = path.S ? path : pathFrame(cleanPath(path)); let i = 0; while (i + 2 < F.S.length && s > F.S[i + 1]) i++;
  return { p: add(F.L[i], F.T[i], s - F.S[i]), t: F.T[i], r: F.R[i], u: F.U[i], i };
}
// bidang stasiun setiap `step` meter: { s, p, t, r, u, k, row }. Arah bidang berputar merata di belokan, dan belokan dihaluskan berjari-jari
// ≥ 1,6 w dulu (w = setengah lebar balok ruas), supaya bidang bertetangga tidak berpotongan di dalam bukaan. row = nomor ruas.
export function axisFor(path, w) { return filletPath(path, 1.6 * w, Math.max(0.5, w / 3)); }
export function stations(path, s0, s1, step) {
  const F = pathFrame(cleanPath(path)), L = [[s0, 1], [s1, 1]], e = 0.05, n = F.T.length; for (let k = Math.floor(s0 / step) + 1; k * step < s1 - 1e-6; k++) if (k * step > s0 + 1e-6) L.push([k * step, 1]);
  for (let i = 1; i < n; i++) if (F.S[i] > s0 + e && F.S[i] < s1 - e) L.push([F.S[i], 0]);
  const tv = F.L.map((_, i) => unit(add(F.T[Math.max(0, i - 1)], F.T[Math.min(n - 1, i)])));
  L.sort((a, b) => a[0] - b[0]); const out = []; let row = -1;
  for (const [s, main] of L) {
    const o = out[out.length - 1]; if (o && s - o.s < e) { if (main && !o.main) { o.main = 1; o.row = ++row; o.s = s; } continue; }
    if (main) row++; const q = pointAt(F, s), f = Math.max(0, Math.min(1, (s - F.S[q.i]) / (F.S[q.i + 1] - F.S[q.i]))), t = unit(add(tv[q.i].map(x => x * (1 - f)), tv[q.i + 1], f));
    const r = unit(add(q.r, t, -dot(q.r, t))); out.push({ s, p: q.p, t, r, u: cross(r, t), k: 1, row, main });
  }
  return out;
}

// ---------- garis tengah otomatis ----------
// Titik dinding dihubungkan ke tetangganya; jarak geodesik dari ujung terjauh membagi bukaan menjadi irisan, pusat tiap irisan = garis tengah.
export function autoPath(ptsIn, o = {}) {
  let P = ptsIn.map(P3); if (P.length < 6) throw new Error('Titik terlalu sedikit untuk mencari garis tengah (minimal 6)');
  if (P.length > 2500) { const k = P.length / 2500; P = Array.from({ length: 2500 }, (_, i) => P[Math.floor(i * k)]); }
  const n = P.length;
  // pohon rentang minimum (Prim): sisi terpanjangnya = jarak antar-penampang
  const D = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n), E = []; let cur = 0; done[0] = 1;
  for (let k = 1; k < n; k++) { let b = -1, bd = Infinity; for (let j = 0; j < n; j++) { if (done[j]) continue; const d = dist(P[cur], P[j]); if (d < D[j]) { D[j] = d; from[j] = cur; } if (D[j] < bd) { bd = D[j]; b = j; } } done[b] = 1; E.push(bd); cur = b; }
  const gap = Math.max(...E), R = o.radius || Math.max(gap * 1.6, median(E) * 3);
  const near = (q) => { const r = []; for (let j = 0; j < n; j++) { const d = dist(P[q], P[j]); if (d <= R && j !== q) r.push([j, d]); } return r; };
  const cache = new Map(), nb = (q) => { let r = cache.get(q); if (!r) cache.set(q, r = near(q)); return r; };
  const geo = (srcs) => { const d = new Float64Array(n).fill(Infinity), ok = new Uint8Array(n); for (const s of srcs) d[s] = 0; for (;;) { let b = -1, bd = Infinity; for (let j = 0; j < n; j++) if (!ok[j] && d[j] < bd) { bd = d[j]; b = j; } if (b < 0) break; ok[b] = 1; for (const [j, w] of nb(b)) if (d[b] + w < d[j]) d[j] = d[b] + w; } return d; };
  const far = (d) => { let b = 0; for (let j = 0; j < n; j++) if (isFinite(d[j]) && d[j] > d[b]) b = j; return b; };
  const a = far(geo([0])), d1 = geo([a]), b = far(d1), L = d1[b];
  // ujung = semua titik pada penampang ujung, supaya irisan tegak lurus sejak awal
  const ax = unit(sub(P[b], P[a])), pa = dot(P[a], ax), tip = P.map((p, i) => i).filter(i => d1[i] <= R * 1.2 && Math.abs(dot(P[i], ax) - pa) <= Math.max(gap * 0.5, 0.3)), dd = geo(tip.length ? tip : [a]);
  const max = dd.reduce((m, x) => (isFinite(x) && x > m ? x : m), 0), w = o.step || Math.max(gap * 1.05, max / 60, 0.5), bins = new Map();
  for (let i = 0; i < n; i++) if (isFinite(dd[i])) { const k = Math.round(dd[i] / w); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(P[i]); }
  let C = [...bins.keys()].sort((x, y) => x - y).map(k => bins.get(k)).filter(B => B.length >= 3).map(mid3);
  if (C.length < 2) { const c = mid3(P); C = [add(c, ax, -L / 2), add(c, ax, L / 2)]; }
  C = smooth(cleanPath(C, w * 0.2), 2);
  return recenter(P, C, { w, it: 3 });
}
const mid3 = (B) => [0, 1, 2].map(k => { let a = Infinity, b = -Infinity; for (const p of B) { if (p[k] < a) a = p[k]; if (p[k] > b) b = p[k]; } return (a + b) / 2; });
const smooth = (C, it) => { for (let k = 0; k < it; k++) C = C.map((p, i) => i && i < C.length - 1 ? [0, 1, 2].map(j => (C[i - 1][j] + 2 * p[j] + C[i + 1][j]) / 4) : p); return C; };
// pindahkan garis ke tengah bukaan menurut titik di sekelilingnya, dan panjangkan / pendekkan sampai titik paling ujung
export function recenter(P, path, o = {}) {
  let L = cleanPath(path); const it = o.it || 2;
  for (let k = 0; k < it; k++) {
    const F = pathFrame(L), Q = P.map(p => ({ p, ...locate(F, p) })); let s0 = Infinity, s1 = -Infinity; for (const q of Q) { if (q.s < s0) s0 = q.s; if (q.s > s1) s1 = q.s; }
    Q.sort((a, b) => a.s - b.s);
    // langkah ≥ jarak antar-penampang dan ≥ setengah lebar bukaan: langkah yang lebih rapat membuat garis tengah bergerigi
    let gap = 0; for (let i = 1; i < Q.length; i++) gap = Math.max(gap, Q[i].s - Q[i - 1].s);
    const w = Math.min((s1 - s0) / 2, Math.max(o.w || 0, gap * 1.2, median(Q.map(q => q.d)) * 1.2, (s1 - s0) / 80, 0.5)), n = Math.max(1, Math.round((s1 - s0) / w)), C = [];
    for (let j = 0; j <= n; j++) {
      const s = s0 + (s1 - s0) * j / n, f = pointAt(F, s); let h = w * 0.55, B = [];
      for (let g = 0; g < 4; g++) { B = Q.filter(q => Math.abs(q.s - s) <= h).map(q => { const v = sub(q.p, f.p); return [dot(v, f.r), dot(v, f.u)]; }); if (B.length >= 4 && gapOf(B) < 200) break; h *= 1.7; }
      if (B.length < 3) { C.push(f.p); continue; }
      const m = mid2(B); C.push(add(add(f.p, f.r, m[0]), f.u, m[1]));
    }
    // pusat di penampang paling ujung kurang pasti (titiknya hanya dari satu sisi): arah ujung diteruskan dari bagian dalam
    L = smooth(C, 1); if (L.length > 4) { const m = L.length - 1, ex = (i, a, b) => { const d = unit(sub(L[a], L[b])); L[i] = add(L[a], d, dist(L[a], L[i])); }; ex(0, 1, 2); ex(m, m - 1, m - 2); }
    L = cleanPath(L, w * 0.2);
  }
  return L;
}
const mid2 = (B) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const p of B) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > d) d = p[1]; } return [(a + b) / 2, (c + d) / 2]; };
const gapOf = (B) => { const m = mid2(B), t = B.map(p => Math.atan2(p[1] - m[1], p[0] - m[0])).sort((a, b) => a - b); let g = t[0] + TAU - t[t.length - 1]; for (let i = 1; i < t.length; i++) g = Math.max(g, t[i] - t[i - 1]); return g * 180 / Math.PI; };

// ---------- solid dari titik & garis hasil ukur ----------
// Dinding bukaan "dibuka" menjadi bidang (jarak sepanjang centerline × keliling), ditriangulasi, lalu digulung kembali. Jadi tiap titik ukur
// tepat menjadi sudut solid, tanpa perataan. Kedua ujung ditutup bidang datar di penampang pertama dan terakhir.
// lines: garis hasil ukur (tepi lantai, dinding, atap) — dipadatkan supaya sisi solid mengikuti garisnya.
export function solidFromPoints(ptsIn, pathIn, o = {}) {
  const raw = ptsIn.map(P3), lines = (o.lines || []).map(l => cleanPath(l)); if (raw.length + lines.reduce((s, l) => s + l.length, 0) < 6) throw new Error('Titik terlalu sedikit (minimal 6 titik di dua penampang)');
  const all0 = raw.concat(lines.flat()); let path = pathIn && pathIn.length > 1 ? recenter(all0, pathIn, { it: 2, w: o.w }) : autoPath(all0);
  const step = o.dens || Math.max(0.25, Math.min(1, pathLength(path) / 200)), P = raw.slice();
  for (const l of lines) for (let i = 0; i < l.length; i++) { P.push(l[i]); if (i + 1 < l.length) { const k = Math.ceil(dist(l[i], l[i + 1]) / step); for (let j = 1; j < k; j++) P.push(add(l[i], sub(l[i + 1], l[i]), j / k)); } }
  const F = pathFrame(path), Q = []; let s0 = Infinity, s1 = -Infinity;
  { const seen = new Set(); for (const p of P) { const k = p.map(x => Math.round(x * 1000)).join(); if (seen.has(k)) continue; seen.add(k); const q = locate(F, p), c = pointAt(F, q.s), v = sub(p, c.p), u = dot(v, c.r), w = dot(v, c.u); Q.push({ p, s: q.s, th: (Math.atan2(w, u) + TAU) % TAU, r: Math.hypot(u, w) }); if (q.s < s0) s0 = q.s; if (q.s > s1) s1 = q.s; } }
  const Lt = s1 - s0; if (!(Lt > 0.05)) throw new Error('Semua titik berada di satu penampang. Perlu minimal dua penampang.');
  const Rm = median(Q.map(q => q.r)) || 1; if (Q.filter(q => q.r < Rm * 0.05).length) for (let i = Q.length - 1; i >= 0; i--) if (Q[i].r < Rm * 0.05) Q.splice(i, 1);
  // cincin ujung: titik penampang ujung (letaknya tetap; hanya dianggap satu stasiun saat ditriangulasi)
  const end = (se, dir) => {
    const B = Q.map(q => ({ q, d: (q.s - se) * dir })).sort((a, b) => a.d - b.d), big = (t) => { const a = t.slice().sort((x, y) => x - y); let g = a[0] + TAU - a[a.length - 1]; for (let i = 1; i < a.length; i++) g = Math.max(g, a[i] - a[i - 1]); return g; };
    // tebal irisan ujung: setipis mungkin asalkan titiknya sudah mengelilingi penampang
    const lim = Math.min(Lt * 0.45, Math.max(Rm * 1.5, Lt * 0.02)), W = []; for (let t = 0.01; ; t *= 1.35) { const d = Math.min(t, lim); let n = 0; while (n < B.length && B[n].d <= d) n++; W.push({ n, g: n < 3 ? TAU : big(B.slice(0, n).map(b => b.q.th)) }); if (d >= lim) break; }
    const bg = Math.min(...W.map(w => w.g)), k = W.find(w => w.n >= 3 && w.g <= Math.max(Math.PI * 0.6, bg * 1.2))?.n || Math.min(B.length, 3);
    // satu titik per arah (± 3°), yang paling ujung; titik lain di arah yang sama tetap menjadi sudut dinding
    let R = []; for (const { q } of B.slice(0, k)) if (!R.some(r => { const g = Math.abs(r.th - q.th); return Math.min(g, TAU - g) < 0.05; })) R.push(q);
    if (R.length < 3) throw new Error('Penampang di ujung bukaan kurang dari 3 titik');
    R.sort((a, b) => a.th - b.th);
    return { tol: B[k - 1].d, drop: new Set(R), ring: R.map(q => { return { p: q.p, s: se, th: q.th, r: q.r }; }), gap: big(R.map(q => q.th)) };
  };
  const A = end(s0, 1), B = end(s1, -1), V = [...A.ring, ...B.ring, ...Q.filter(q => !A.drop.has(q) && !B.drop.has(q) && q.s > s0 + 1e-6 && q.s < s1 - 1e-6)], nV = V.length, na = A.ring.length, nb = B.ring.length;
  const xy = new Float64Array(nV * 6); let seed = 7; const jit = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 1e-7;
  for (let i = 0; i < nV; i++) { const js = i < na + nb ? 0 : jit(), jt = jit(); for (let c = 0; c < 3; c++) { xy[2 * (c * nV + i)] = V[i].s + js; xy[2 * (c * nV + i) + 1] = (V[i].th + (c - 1) * TAU + jt) * Rm; } }
  const T = new Delaunator(xy).triangles, tris = [];
  for (let i = 0; i < T.length; i += 3) {
    const t = [T[i], T[i + 1], T[i + 2]], cy = t.reduce((s, k) => s + xy[2 * k + 1], 0) / 3 / Rm; if (cy < 0 || cy >= TAU) continue;
    const m = t.map(k => k % nV); if (m[0] === m[1] || m[1] === m[2] || m[0] === m[2]) continue; if (m.every(k => k < na) || m.every(k => k >= na && k < na + nb)) continue; tris.push(...m);
  }
  const pts = V.map(v => v.p), cap = (ring, off, se) => { const c = pointAt(F, se), R = ring.map(q => { const v = sub(q.p, c.p); return [dot(v, c.r), dot(v, c.u)]; }); return earIdx(R).map(k => k + off); };
  const ca = cap(A.ring, 0, s0), cb = cap(B.ring, na, s1);
  const r = orient(pts, tris.concat(ca, cb)), W = [];
  if (!r.stats.closed) W.push('open');
  // celah keliling: bagian atap / dinding / lantai yang tidak terukur
  const holes = coverage(Q, s0, s1, Rm);
  return { ...r, path, info: { from: 0, length: Lt, points: raw.length, used: nV, radius: Rm, holes, endGap: [A.gap, B.gap].map(g => g * 180 / Math.PI), warn: W } };
}
const SIDES = [['dinding kanan', -45, 45], ['atap', 45, 135], ['dinding kiri', 135, 225], ['lantai', 225, 315]];
// sisi yang tidak punya titik sama sekali sepanjang ≥ maks(8 m, 3 × jari-jari)
function coverage(Q, s0, s1, Rm) {
  const out = [], min = Math.max(8, 3 * Rm); for (const [name, a, b] of SIDES) { const S = Q.filter(q => { let t = q.th * 180 / Math.PI; if (a < 0 && t > 180) t -= 360; return t >= a - 8 && t <= b + 8; }).map(q => q.s).sort((x, y) => x - y); let p = s0; for (const s of [...S, s1]) { if (s - p > min) out.push({ side: name, from: p - s0, to: s - s0 }); p = Math.max(p, s); } } return out;
}
// arah segitiga diseragamkan dari tetangga ke tetangga lalu dihadapkan ke luar
function orient(pts, tris) {
  const E = new Map(), n = tris.length / 3, key = (a, b) => a < b ? a * 67108864 + b : b * 67108864 + a; for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const e = key(tris[i + k], tris[i + (k + 1) % 3]); if (!E.has(e)) E.set(e, []); E.get(e).push(i / 3); }
  const seen = new Uint8Array(n), T = tris.slice(), has = (t, a, b) => [0, 1, 2].some(k => T[3 * t + k] === a && T[3 * t + (k + 1) % 3] === b);
  for (let s = 0; s < n; s++) { if (seen[s]) continue; seen[s] = 1; const st = [s]; while (st.length) { const t = st.pop(); for (let k = 0; k < 3; k++) { const a = T[3 * t + k], b = T[3 * t + (k + 1) % 3], L = E.get(key(a, b)); if (L.length !== 2) continue; const u = L[0] === t ? L[1] : L[0]; if (seen[u]) continue; seen[u] = 1; if (has(u, a, b)) { const x = T[3 * u + 1]; T[3 * u + 1] = T[3 * u + 2]; T[3 * u + 2] = x; } st.push(u); } } }
  return outward(pts, T);
}

// ---------- solid dari penampang ----------
// Penampang boleh tegak, miring, atau mendatar; jumlah titiknya boleh berbeda. Sudut asli dipertahankan (tidak diambil contoh ulang):
// kedua cincin dijahit dengan diagonal total terpendek.
export function solidFromSections(ringsIn, o = {}) {
  let R = ringsIn.map(openRing).filter(r => r.length >= 3); if (R.length < 2) throw new Error('Perlu minimal 2 penampang');
  if (R.some(r => ringArea(r) < 1e-6)) throw new Error('Ada penampang dengan luas nol (titik segaris)');
  const cen = (r) => { const n = newell(r), o3 = r[0]; let A = 0, c = [0, 0, 0]; const nu = unit(n); for (let i = 1; i + 1 < r.length; i++) { const a = dot(cross(sub(r[i], o3), sub(r[i + 1], o3)), nu) / 2; A += a; for (let k = 0; k < 3; k++) c[k] += a * (o3[k] + r[i][k] + r[i + 1][k]) / 3; } return c.map(x => x / A); };
  if (o.order !== 'given') R = orderRings(R, cen);
  const C = R.map(cen), nn = R.map((r, i) => unit(sub(C[Math.min(i + 1, R.length - 1)], C[Math.max(i - 1, 0)]))); let side = 0;
  R = R.map((r, i) => { const n = newell(r), f = dot(unit(n), nn[i]); if (Math.abs(f) < 0.17) side++; return f < 0 ? r.slice().reverse() : r; });
  const pts = [], off = [], tris = []; for (const r of R) { off.push(pts.length); pts.push(...r); }
  for (let i = 0; i + 1 < R.length; i++) for (const t of stitch(R[i], R[i + 1], C[i], C[i + 1])) tris.push(...t.map(([k, j]) => off[i + k] + j));
  const cap = (r) => { const n = unit(newell(r)), u = unit(Math.abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)), v = cross(n, u); return earIdx(r.map(p => [dot(sub(p, r[0]), u), dot(sub(p, r[0]), v)])); };
  const c0 = cap(R[0]), c1 = cap(R[R.length - 1]), l = off[off.length - 1]; for (let i = 0; i < c0.length; i += 3) tris.push(c0[i], c0[i + 2], c0[i + 1]); for (let i = 0; i < c1.length; i += 3) tris.push(l + c1[i], l + c1[i + 1], l + c1[i + 2]);
  const r = outward(pts, tris); return { ...r, path: C, info: { sections: R.length, areas: R.map(ringArea), length: pathLength(C), side } };
}
// urutan penampang: rantai tetangga terdekat dengan total jarak terpendek (dicoba dari tiap ujung)
function orderRings(R, cen) {
  const C = R.map(cen), n = R.length; if (n < 3) return R; let best = null;
  const starts = n <= 60 ? C.map((_, i) => i) : [0, n - 1];
  for (const s of starts) { const u = new Uint8Array(n), q = [s]; u[s] = 1; let L = 0; while (q.length < n) { const a = q[q.length - 1]; let b = -1, bd = Infinity; for (let j = 0; j < n; j++) if (!u[j]) { const d = dist(C[a], C[j]); if (d < bd) { bd = d; b = j; } } u[b] = 1; q.push(b); L += bd; } if (!best || L < best.L - 1e-9) best = { L, q }; }
  return best.q.map(i => R[i]);
}
function stitch(A, B, ca, cb) {
  const n = A.length, m = B.length, a = A.map(p => sub(p, ca)), b = B.map(p => sub(p, cb)), d = (i, j) => dist(a[i % n], b[j % m]);
  // pasangan awal: titik B terdekat untuk beberapa titik A, dipilih yang total jahitannya terpendek
  const starts = []; const na = Math.min(n, 4); for (let k = 0; k < na; k++) { const i = Math.floor(k * n / na); let bj = 0, bd = Infinity; for (let j = 0; j < m; j++) { const x = d(i, j); if (x < bd) { bd = x; bj = j; } } starts.push([i, bj]); }
  let best = null;
  for (const [i0, j0] of starts) {
    const W = m + 1, cost = new Float64Array((n + 1) * W).fill(Infinity), dir = new Uint8Array((n + 1) * W); cost[0] = d(i0, j0);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { if (!i && !j) continue; const x = d(i0 + i, j0 + j), u = i ? cost[(i - 1) * W + j] : Infinity, v = j ? cost[i * W + j - 1] : Infinity, k = i * W + j; if (u <= v) { cost[k] = u + x; dir[k] = 1; } else { cost[k] = v + x; dir[k] = 2; } }
    const c = cost[n * W + m]; if (!best || c < best.c - 1e-9) best = { c, dir, i0, j0, W };
  }
  const T = []; let i = n, j = m; while (i || j) { const k = best.dir[i * best.W + j], ai = (best.i0 + i) % n, bj = (best.j0 + j) % m; if (k === 1) { T.push([[0, (best.i0 + i - 1) % n], [0, ai], [1, bj]]); i--; } else { T.push([[0, ai], [1, bj], [1, (best.j0 + j - 1) % m]]); j--; } }
  return T;
}

// ---------- bantuan laporan ----------
// contoh titik di permukaan solid (rapat ± step), untuk mencari garis tengah solid yang segitiganya besar
export function surfacePoints(S, step = 1, cap = 40000) {
  const out = []; let A = 0; const T = S.tris, P = S.pts; for (let i = 0; i < T.length; i += 3) A += len(cross(sub(P[T[i + 1]], P[T[i]]), sub(P[T[i + 2]], P[T[i]]))) / 2; const d = Math.max(step * step, A / cap); let acc = 0;
  for (let i = 0; i < T.length; i += 3) {
    const a = P[T[i]], u = sub(P[T[i + 1]], a), v = sub(P[T[i + 2]], a), ar = len(cross(u, v)) / 2; acc += ar / d; const n = Math.floor(acc); acc -= n;
    for (let k = 1; k <= n; k++) { let x = (k * 0.7548776662 + i * 0.137) % 1, y = (k * 0.5698402910 + i * 0.311) % 1; if (x + y > 1) { x = 1 - x; y = 1 - y; } out.push(add(add(a, u, x), v, y)); }
  }
  return out;
}
export function pathOfSolid(S) { return autoPath(surfacePoints(S, 0.7)); }
// setengah lebar balok ruas yang cukup untuk memuat bukaan di sekitar centerline (percabangan jauh tidak ikut melebarkan)
export function reachOf(path, ...solids) {
  const F = pathFrame(cleanPath(path)), D = []; for (const S of solids) for (const p of surfacePoints(S, 1, 4000)) { const q = locate(F, p); if (q.s > -1 && q.s < F.total + 1) D.push(q.d); } D.sort((a, b) => a - b);
  return D.length ? Math.max(1, Math.min(D[D.length - 1] * 1.08, D[Math.floor(D.length * 0.9)] * 1.5)) : 5;
}
// irisan solid dengan bidang stasiun → potongan garis [[x1, y1, x2, y2], …] (x = kanan, y = atas, terhadap centerline), hanya yang sejauh ≤ w
export function slicePlane(S, q, w = Infinity) {
  const P = S.pts, T = S.tris, D = new Float64Array(P.length), out = []; for (let i = 0; i < P.length; i++) { const d = dot(sub(P[i], q.p), q.t); D[i] = d === 0 ? 1e-12 : d; }
  for (let i = 0; i < T.length; i += 3) { const s = []; for (let k = 0; k < 3; k++) { const a = T[i + k], b = T[i + (k + 1) % 3]; if (D[a] * D[b] >= 0) continue; const v = sub(add(P[a], sub(P[b], P[a]), D[a] / (D[a] - D[b])), q.p); s.push(dot(v, q.r), dot(v, q.u)); } if (s.length === 4 && Math.max(Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2]), Math.abs(s[3])) <= w * 1.5) out.push(s); }
  return out;
}
// meter maju dari tabel per ruas (design = periode lama, actual = periode baru, over = baru − lama). Ruas di tengah kemajuan dihitung penuh;
// ruas di kedua ujungnya hanya terisi sebagian, jadi panjangnya = volumenya ÷ luas ruas di sebelahnya. Selisih tipis di dinding lama
// (beda pengukuran) tidak dihitung kecuali bersebelahan dengan ruas yang memang baru.
export function advanceMeters(rows) {
  const n = rows.length, len = rows.map(r => r.to - r.from), f = rows.map(r => r.actual > 1e-6 ? Math.min(1, r.over / r.actual) : 0), on = f.map((v, i) => v >= 0.5 || (v >= 0.05 && (f[i - 1] >= 0.5 || f[i + 1] >= 0.5))), ar = (i) => (i >= 0 && i < n && len[i] > 1e-9 ? rows[i].actual / len[i] : 0); let m = 0;
  const out = rows.map((r, i) => { let a = 0; if (on[i]) { const edge = !on[i - 1] || !on[i + 1]; if (!edge) a = f[i] * len[i]; else { const A = Math.max(on[i - 1] ? ar(i - 1) : 0, on[i + 1] ? ar(i + 1) : 0) || Math.max(ar(i - 1), ar(i), ar(i + 1)); a = Math.min(len[i], r.over / A); } } m += a; return a; });
  return { meters: m, rows: out };
}
