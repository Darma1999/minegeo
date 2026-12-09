// MineGeo - MESIN DESAIN JALAN (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
// Alur seperti Civil 3D / RoadEng:  kendaraan & kecepatan rencana → parameter → ALINEMEN HORIZONTAL (garis lurus + busur
// dengan jari-jari minimum) → PROFIL MEMANJANG (grade maks + lengkung vertikal, opsional optimasi galian/timbunan) →
// PENAMPANG tiap stasiun (crossfall / superelevasi + transisi, pelebaran tikungan, tanggul, parit, lereng berjenjang
// sampai daylight — cara "DaylightMultipleBench") → FEATURE LINE (kode sama disambung antar stasiun) → DTM & volume.
import { buildCDT } from './cdt.js';
import { cleanOpen } from './expand.js';
const D2R = Math.PI / 180, TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// =====================================================================================================
// 1. KENDARAAN & PARAMETER DARI KECEPATAN RENCANA
// =====================================================================================================
// width = lebar keseluruhan (m), wb = jarak sumbu roda (m), turnR = jari-jari belok minimum (m), tyre = diameter ban (m)
export const VEHICLES = [
  { id: 'hd785', name: 'Komatsu HD785-7 (91 t)', width: 5.53, wb: 4.95, turnR: 10.1, tyre: 2.7, src: 'Komatsu: jari-jari belok min 10,1 m; lebar transport 5,53 m' },
  { id: 'cat777', name: 'Caterpillar 777 (90–98 t)', width: 6.2, wb: 4.57, turnR: 14.2, tyre: 2.7, src: 'Cat: lebar kanopi 6,2 m, wheel base 4,57 m, lingkaran belok (clearance) Ø 28,4 m' },
  { id: 'adt40', name: 'Articulated dump truck 40 t (perkiraan)', width: 3.5, wb: 4.5, turnR: 9.0, tyre: 1.75, src: 'perkiraan umum — cek brosur unit' },
  { id: 'dt30', name: 'Dump truck on-road 6×4 ±30 t (perkiraan)', width: 2.5, wb: 4.6, turnR: 9.0, tyre: 1.05, src: 'perkiraan umum — cek brosur unit' },
  { id: 'lv', name: 'Kendaraan ringan / LV (perkiraan)', width: 1.9, wb: 3.1, turnR: 6.5, tyre: 0.8, src: 'perkiraan umum' },
  { id: 'custom', name: 'Kustom (isi sendiri)', width: 4, wb: 4.5, turnR: 10, tyre: 1.8, src: '' }
];
export const SURFACES = [
  { id: 'gravel', name: 'Kerikil / batu pecah (baik)', k: 0.85, nc: 3 },
  { id: 'paved', name: 'Aspal / perkerasan halus', k: 1.0, nc: 2 },
  { id: 'wet', name: 'Tanah licin / basah / lumpur', k: 0.6, nc: 4 }
];
// gesekan samping maks (AASHTO, kecepatan rendah) per km/jam — dikali faktor permukaan
const F_SIDE = [[15, 0.40], [20, 0.35], [30, 0.28], [40, 0.23], [50, 0.19], [60, 0.17], [70, 0.15], [80, 0.14]];
// laju relatif perubahan kemiringan tepi (%) untuk panjang transisi superelevasi (AASHTO)
const D_REL = [[20, 0.80], [30, 0.75], [40, 0.70], [50, 0.65], [60, 0.60], [70, 0.55], [80, 0.51]];
const table = (T, v) => { if (v <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (v <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (v - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };
export const sideFriction = (V, surf = 'gravel') => Math.max(0.06, table(F_SIDE, V) * ((SURFACES.find(s => s.id === surf) || SURFACES[0]).k));
export const relGradient = (V) => table(D_REL, V) / 100;
// jari-jari minimum: R = V² / (127 (e + f))
export const minRadius = (V, e, f) => (V * V) / (127 * (e + f));
// kecepatan aman di tikungan R: V = √(127 R (e + f))
export const safeSpeed = (R, e, f) => Math.sqrt(Math.max(0, 127 * R * (e + f)));
// jarak pandang henti: 0,278 V t + V² / (254 (fl ± G))  — G turunan negatif
export const stoppingDist = (V, grade = 0, t = 2.5, fl = 0.30) => 0.278 * V * t + (V * V) / (254 * Math.max(0.05, fl + grade));
// K lengkung vertikal (m per % beda grade): cembung dari jarak pandang & tinggi mata, cekung (lampu) AASHTO
export const kCrest = (S, h1 = 2.4, h2 = 0.6) => (S * S) / (200 * (Math.sqrt(h1) + Math.sqrt(h2)) ** 2);
export const kSag = (S) => (S * S) / (120 + 3.5 * S);
// pelebaran tikungan (offtracking + tambahan kecepatan), per lajur
export const curveWidening = (R, wb, V, lanes = 2) => (R > wb ? lanes * (R - Math.sqrt(R * R - wb * wb)) + 0.1 * V / Math.sqrt(R) : 0);

// parameter otomatis dari kendaraan & kecepatan. `man` = nilai yang diisi manual (menimpa otomatis)
export function designParams(inp = {}, man = {}) {
  const veh = { ...(VEHICLES.find(v => v.id === inp.vehicle) || VEHICLES[0]), ...(inp.veh || {}) };
  const V = Math.max(5, +inp.speed || 30), lanes = +inp.lanes === 1 ? 1 : 2, surf = inp.surface || 'gravel';
  const S0 = SURFACES.find(s => s.id === surf) || SURFACES[0];
  const f = sideFriction(V, surf);
  const auto = {};
  auto.width = +(veh.width * (lanes === 2 ? 3.5 : 2.0)).toFixed(2);          // Cat / MSHA: 2 lajur 3–3,5 × lebar truk; 1 lajur 2 ×
  auto.nc = S0.nc;                                                         // crossfall normal (%)
  auto.emax = 6;                                                           // superelevasi maks (%)
  auto.maxGrade = 10;                                                      // grade maksimum (%)
  const e = (man.emax ?? auto.emax) / 100;
  auto.Rmin = Math.max(veh.turnR * 1.5, Math.ceil(minRadius(V, e, f)));
  auto.Rsw = Math.ceil(Math.max(veh.turnR + veh.width / 2 + 1, (man.width ?? auto.width) / 2 + 2));   // tikungan balik (switchback)
  auto.bund = +(veh.tyre / 2).toFixed(2);                                  // tanggul pengaman ≈ ½ diameter ban (tinggi as roda)
  const P = { ...auto, ...Object.fromEntries(Object.entries(man).filter(([, v]) => v !== '' && v != null && isFinite(+v)).map(([k, v]) => [k, +v])) };
  const G = (P.maxGrade || 10) / 100;
  P.f = f; P.V = V; P.lanes = lanes; P.veh = veh; P.surface = surf;
  P.ssd = stoppingDist(V, -G, 2.5, 0.30 * S0.k);
  P.Kc = Math.max(1, kCrest(P.ssd, Math.max(1.2, veh.tyre * 1.2), 0.6));
  P.Ks = Math.max(1, kSag(P.ssd));
  P.cornerWidth = +(veh.width * (lanes === 2 ? 4 : 2.5)).toFixed(2);        // Cat: tikungan 2 lajur 3,5–4 × lebar truk
  P.auto = auto;
  return P;
}

// =====================================================================================================
// 2. ALINEMEN HORIZONTAL (garis lurus + busur)
// =====================================================================================================
// sederhanakan polyline (Douglas–Peucker) → titik PI; mengembalikan indeks yang dipertahankan
export function simplifyIdx(P, tol) {
  const n = P.length; if (n < 3) return P.map((_, i) => i);
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); const A = P[a], B = P[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = L > 1e-12 ? Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / L : Math.hypot(P[i][0] - A[0], P[i][1] - A[1]); if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  // buang titik ganda
  return out.filter((k, j) => j === 0 || Math.hypot(P[k][0] - P[out[j - 1]][0], P[k][1] - P[out[j - 1]][1]) > 1e-6);
}
// PI: [[x,y],...]; R: jari-jari rencana; o: { Rmin (batas peringatan), Rsw (batas switchback), swAngle (°) }
// hasil: { els:[{t:'L',a,b,len}|{t:'A',c,R,a0,da,dir,len,pi,ts,te}], curves:[...], length }
export function fitAlignment(PI, R, o = {}) {
  const n = PI.length; if (n < 2) throw new Error('As jalan minimal 2 titik');
  const Rmin = o.Rmin ?? R, Rsw = o.Rsw ?? R * 0.5, swA = (o.swAngle ?? 120) * D2R;
  const seg = []; for (let i = 0; i < n - 1; i++) { const dx = PI[i + 1][0] - PI[i][0], dy = PI[i + 1][1] - PI[i][1], L = Math.hypot(dx, dy); seg.push({ L, u: [dx / (L || 1), dy / (L || 1)] }); }
  const cv = [];
  for (let i = 1; i < n - 1; i++) {
    const u1 = seg[i - 1].u, u2 = seg[i].u;
    const cr = u1[0] * u2[1] - u1[1] * u2[0], dt = u1[0] * u2[0] + u1[1] * u2[1];
    const delta = Math.atan2(cr, dt);                                  // + kiri, − kanan
    if (Math.abs(delta) < 1e-4) { cv.push(null); continue; }
    const isSw = o.swPi ? !!o.swPi[i] : Math.abs(delta) >= swA;
    const want = o.Rpi && o.Rpi[i] > 0 ? o.Rpi[i] : (isSw ? Math.max(Rsw, Math.min(R, o.Rswitch ?? R)) : R);
    cv.push({ i, delta, R: want, T: want * Math.tan(Math.abs(delta) / 2), sw: isSw });
  }
  // batasi panjang tangen agar busur tidak saling tumpang: tiap segmen dibagi sebanding kebutuhan kedua ujungnya
  for (let pass = 0; pass < 4; pass++) {
    for (let j = 0; j < n - 1; j++) {
      const a = j - 1 >= 0 ? cv[j - 1] : null, b = j < cv.length ? cv[j] : null;   // cv[k] ada di PI k+1
      const Ta = a ? a.T : 0, Tb = b ? b.T : 0, L = seg[j].L;
      if (Ta + Tb > L + 1e-9) { const k = L / (Ta + Tb); if (a) a.T *= k; if (b) b.T *= k; }
    }
  }
  for (const c of cv) if (c) c.R = c.T / Math.tan(Math.abs(c.delta) / 2);
  // elemen
  const els = [], curves = [];
  let cur = PI[0].slice(0, 2);
  for (let i = 1; i < n - 1; i++) {
    const c = cv[i - 1];
    if (!c || c.R < 1e-6) continue;
    const u1 = seg[i - 1].u, u2 = seg[i].u, B = PI[i];
    const ts = [B[0] - u1[0] * c.T, B[1] - u1[1] * c.T], te = [B[0] + u2[0] * c.T, B[1] + u2[1] * c.T];
    const dir = c.delta > 0 ? 1 : -1;
    const nl = [-u1[1] * dir, u1[0] * dir];                            // normal ke arah pusat
    const ctr = [ts[0] + nl[0] * c.R, ts[1] + nl[1] * c.R];
    if (Math.hypot(ts[0] - cur[0], ts[1] - cur[1]) > 1e-9) els.push({ t: 'L', a: cur, b: ts, len: Math.hypot(ts[0] - cur[0], ts[1] - cur[1]) });
    const a0 = Math.atan2(ts[1] - ctr[1], ts[0] - ctr[0]);
    const arc = { t: 'A', c: ctr, R: c.R, a0, da: c.delta, dir, len: c.R * Math.abs(c.delta), pi: i, ts, te, delta: c.delta };
    els.push(arc);
    curves.push({ pi: i, x: B[0], y: B[1], delta: c.delta, R: c.R, T: c.T, len: arc.len, el: els.length - 1, below: c.R < Rmin * 0.995, switchback: c.sw, belowSw: c.R < Rsw * 0.995 });
    cur = te;
  }
  const last = PI[n - 1];
  if (Math.hypot(last[0] - cur[0], last[1] - cur[1]) > 1e-9) els.push({ t: 'L', a: cur, b: [last[0], last[1]], len: Math.hypot(last[0] - cur[0], last[1] - cur[1]) });
  let s = 0; for (const e of els) { e.s0 = s; s += e.len; e.s1 = s; }
  for (const c of curves) { const e = els[c.el]; c.s0 = e.s0; c.s1 = e.s1; c.sm = (e.s0 + e.s1) / 2; }
  return { els, curves, length: s };
}
// HALUSKAN jalur rapat (mis. hasil Hybrid A* yang tersusun dari potongan pendek) menjadi alinemen PI yang rapi:
// Douglas–Peucker → busur di tiap PI (R min; kelompok belokan searah dengan total ≥ swAngle = tikungan balik pakai R sw)
// → PI yang busurnya tidak muat digabung dengan tetangganya (perpotongan tangen luar) / dibuang bila belokannya kecil.
// P: [[x,y],…]; o: { Rmin, Rsw, swAngle (°), tol, lockStart (titik ke-2 dikunci → arah awal tetap), lockEnd }
export function smoothAlign(P, o = {}) {
  const Rmin = o.Rmin ?? 30, Rsw = Math.min(Rmin, o.Rsw ?? Rmin / 2), swA = (o.swAngle ?? 120) * D2R;
  const tol = o.tol ?? Math.max(0.5, Rmin * 0.08), maxMove = o.maxMove ?? Math.max(3, Rmin * 0.35);
  // jarak ke jalur asli (hash grid) — perubahan hanya diterima bila geometri baru tetap dekat jalur asli
  const hc = Math.max(2, maxMove), H = new Map(), hk = (i, j) => i * 73856093 ^ j * 19349663;
  P.forEach((p, i) => { if (i) { const a = P[i - 1], L = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.max(1, Math.ceil(L / (hc / 2))); for (let k = 0; k <= n; k++) { const x = a[0] + (p[0] - a[0]) * k / n, y = a[1] + (p[1] - a[1]) * k / n, key = hk(Math.floor(x / hc), Math.floor(y / hc)); if (!H.has(key)) H.set(key, []); H.get(key).push(x, y); } } });
  const near = (x, y) => { const i0 = Math.floor(x / hc), j0 = Math.floor(y / hc); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const b = H.get(hk(i, j)); if (b) for (let k = 0; k < b.length; k += 2) if (Math.hypot(b[k] - x, b[k + 1] - y) <= maxMove) return true; } return false; };
  const segNear = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k <= n; k++) if (!near(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; return true; };
  const idx = simplifyIdx(P, tol);
  let PI = idx.map(i => [P[i][0], P[i][1]]), lock = PI.map((_, i) => i === 0 || i === PI.length - 1), acc = PI.map(() => false);
  // arah awal / akhir tetap: sisipkan titik bantu terkunci di sepanjang arah asli
  const ins = (at, pt) => { PI.splice(at, 0, pt); lock.splice(at, 0, true); acc.splice(at, 0, false); };
  const del = (at, k, ...rep) => { PI.splice(at, k, ...rep); lock.splice(at, k, ...rep.map(() => false)); acc.splice(at, k, ...rep.map(() => false)); };
  if (o.lockStart && PI.length >= 2 && P.length >= 2) { const h = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]), d = Math.min(8, Math.hypot(PI[1][0] - PI[0][0], PI[1][1] - PI[0][1]) / 3); ins(1, [PI[0][0] + Math.cos(h) * d, PI[0][1] + Math.sin(h) * d]); }
  if (o.lockEnd && PI.length >= 2 && P.length >= 2) { const n = P.length, h = Math.atan2(P[n - 1][1] - P[n - 2][1], P[n - 1][0] - P[n - 2][0]), m = PI.length, d = Math.min(8, Math.hypot(PI[m - 1][0] - PI[m - 2][0], PI[m - 1][1] - PI[m - 2][1]) / 3); ins(m - 1, [PI[m - 1][0] - Math.cos(h) * d, PI[m - 1][1] - Math.sin(h) * d]); }
  const turn = (i) => { const a = PI[i - 1], b = PI[i], c = PI[i + 1]; const u1 = Math.atan2(b[1] - a[1], b[0] - a[0]), u2 = Math.atan2(c[1] - b[1], c[0] - b[0]); let d = u2 - u1; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  const segL = (i) => Math.hypot(PI[i + 1][0] - PI[i][0], PI[i + 1][1] - PI[i][1]);
  const lineX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return { p: [a[0] + t * r[0], a[1] + t * r[1]], t, u }; };
  let AL = null, req = [];
  for (let it = 0; it < 4000; it++) {
    const n = PI.length;
    // buang PI dengan belokan sangat kecil / titik ganda
    let removed = false;
    for (let i = 1; i < n - 1; i++) if (!lock[i] && (Math.abs(turn(i)) < 0.5 * D2R || segL(i - 1) < 1e-3)) { del(i, 1); removed = true; break; }
    if (removed) continue;
    // kelompok belokan searah yang berdekatan → tikungan balik bila total besar
    const d = PI.map((_, i) => (i > 0 && i < n - 1 ? turn(i) : 0)), sw = new Array(n).fill(false), Rp = new Array(n).fill(Rmin);
    for (let i = 1; i < n - 1;) {
      let j = i, sum = d[i];
      while (j + 1 < n - 1 && Math.sign(d[j + 1]) === Math.sign(d[i]) && segL(j) < Rmin * (Math.tan(Math.abs(d[j]) / 2) + Math.tan(Math.abs(d[j + 1]) / 2)) * 1.05) { j++; sum += d[j]; }
      if (Math.abs(sum) >= swA) for (let k = i; k <= j; k++) { sw[k] = true; Rp[k] = Rsw; }
      i = j + 1;
    }
    AL = fitAlignment(PI, Rmin, { Rmin, Rsw, swAngle: o.swAngle ?? 120, Rpi: Rp, swPi: sw }); req = Rp;
    let worst = null, wr = 0.995;
    for (const c of AL.curves) { const r = c.R / Rp[c.pi]; if (r < wr && !acc[c.pi]) { wr = r; worst = c; } }
    if (!worst) break;
    const i = worst.pi;
    // tetangga pengikat: segmen yang lebih pendek relatif terhadap kebutuhan
    const needL = i > 1 ? segL(i - 1) / Math.max(1e-6, Rp[i] * Math.tan(Math.abs(d[i]) / 2) + Rp[i - 1] * Math.tan(Math.abs(d[i - 1]) / 2)) : Infinity;
    const needR = i < n - 2 ? segL(i) / Math.max(1e-6, Rp[i] * Math.tan(Math.abs(d[i]) / 2) + Rp[i + 1] * Math.tan(Math.abs(d[i + 1]) / 2)) : Infinity;
    const j = needL <= needR ? i - 1 : i + 1;
    // perbaikan hanya bila geometri tidak bergeser lebih dari maxMove; bila tidak bisa → diterima apa adanya (ditandai)
    const canDrop = (k) => k >= 1 && k <= n - 2 && !lock[k] && segNear(PI[k - 1], PI[k + 1]);
    let done = false;
    if (j >= 1 && j <= n - 2 && !lock[i] && !lock[j]) {
      const a = Math.min(i, j), b = a + 1;
      if (Math.sign(d[a]) === Math.sign(d[b]) && Math.abs(d[a] + d[b]) < 170 * D2R) {
        const X = lineX(PI[a - 1], PI[a], PI[b], PI[b + 1]);
        if (X && X.t > 0 && X.u < 1 && segNear(PI[a - 1], X.p) && segNear(X.p, PI[b + 1])) { del(a, 2, X.p); done = true; }
      }
      if (!done) { const k = Math.abs(d[a]) <= Math.abs(d[b]) ? a : b, k2 = k === a ? b : a; if (canDrop(k)) { del(k, 1); done = true; } else if (canDrop(k2)) { del(k2, 1); done = true; } }
    } else if (canDrop(i)) { del(i, 1); done = true; }
    else if (canDrop(j)) { del(j, 1); done = true; }
    if (!done) acc[i] = true;
  }
  return { AL, PI, req };
}

// titik pada alinemen di chainage s → { x, y, h (arah, rad), k (kelengkungan bertanda, + kiri) }
export function alignAt(AL, s) {
  const els = AL.els; if (!els.length) return null;
  s = clamp(s, 0, AL.length);
  let lo = 0, hi = els.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (els[m].s1 < s) lo = m + 1; else hi = m; }
  const e = els[lo], t = s - e.s0;
  if (e.t === 'L') { const u = [(e.b[0] - e.a[0]) / (e.len || 1), (e.b[1] - e.a[1]) / (e.len || 1)]; return { x: e.a[0] + u[0] * t, y: e.a[1] + u[1] * t, h: Math.atan2(u[1], u[0]), k: 0, el: lo }; }
  const ang = e.a0 + e.dir * t / e.R;
  const x = e.c[0] + e.R * Math.cos(ang), y = e.c[1] + e.R * Math.sin(ang);
  return { x, y, h: ang + e.dir * Math.PI / 2, k: e.dir / e.R, el: lo };
}
// bangun alinemen dari elemen jadi (hasil rute otomatis) — format sama dengan fitAlignment
export function alignFromEls(raw) {
  const els = raw.map(e => ({ ...e })); let s = 0; const curves = [];
  els.forEach((e, i) => { e.s0 = s; s += e.len; e.s1 = s; if (e.t === 'A') { const p = alignAt({ els: [e], length: e.len }, 0); curves.push({ pi: i, x: p.x, y: p.y, delta: e.da, R: e.R, len: e.len, el: i, s0: e.s0, s1: e.s1, sm: (e.s0 + e.s1) / 2 }); } });
  return { els, curves, length: s };
}
// gabung busur berurutan sejenis (rute otomatis menghasilkan banyak potongan busur kecil)
export function mergeEls(els) {
  const out = [];
  for (const e of els) {
    const p = out[out.length - 1];
    if (p && p.t === 'L' && e.t === 'L') { const ux = (p.b[0] - p.a[0]) / p.len, uy = (p.b[1] - p.a[1]) / p.len, vx = (e.b[0] - e.a[0]) / e.len, vy = (e.b[1] - e.a[1]) / e.len; if (Math.abs(ux * vy - uy * vx) < 1e-6 && ux * vx + uy * vy > 0) { p.b = e.b; p.len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]); continue; } }
    if (p && p.t === 'A' && e.t === 'A' && p.dir === e.dir && Math.abs(p.R - e.R) < 1e-6 && Math.hypot(p.c[0] - e.c[0], p.c[1] - e.c[1]) < 1e-3 * Math.max(1, p.R)) { p.da += e.da; p.len += e.len; continue; }
    out.push({ ...e });
  }
  return out;
}

// =====================================================================================================
// 3. SUPERELEVASI (crossfall di tikungan) + transisi, PELEBARAN
// =====================================================================================================
// e untuk tikungan R: sebanding R min (AASHTO metode 1), minimal crossfall normal, maksimal e maks
export const superRate = (R, P) => clamp((P.emax / 100) * (P.Rmin / Math.max(1e-6, R)), P.nc / 100, P.emax / 100);
// jadwal superelevasi: kemiringan "tepi luar" o(s) (+ = naik ke luar) & faktor rotasi φ (0 normal … 1 penuh)
export function superSchedule(AL, P, o = {}) {
  const nc = P.nc / 100, wr = (o.wRot ?? P.width / 2), drel = relGradient(P.V);
  const Z = AL.curves.map(c => {
    const e = o.superOn === false ? nc : superRate(c.R, P);
    const Lr = Math.max(o.minRunout ?? 10, e * wr / drel), Lt = nc * wr / drel;
    const wid = o.widen === false ? 0 : Math.max(0, Math.max(curveWidening(c.R, P.veh.wb, P.V, P.lanes), c.R < 3 * P.Rmin ? P.cornerWidth - P.width : 0));
    return { c, e, Lr, Lt, dir: Math.sign(c.delta), wid, fIn: c.s0 + Lr / 3, f0: c.s0 + Lr / 3 - Lr, fn: c.s0 + Lr / 3 - Lr - Lt, fOut: c.s1 - Lr / 3, g0: c.s1 - Lr / 3 + Lr, gn: c.s1 - Lr / 3 + Lr + Lt };
  });
  return { list: Z, nc };
}
// di stasiun s: { gL, gR } kemiringan melintang (+ = naik ke luar) tiap sisi, wL / wR pelebaran, e, dir
export function superAt(SC, s, mode = 'crown') {
  // tiap tikungan menyumbang perubahan kemiringan (relatif kondisi normal) & pelebaran yang kontinu terhadap s; sumbangan
  // beberapa tikungan yang transisinya bertumpuk (tikungan berbalik / berdekatan) DIJUMLAH lalu dibatasi e maks → penampang
  // berubah mulus (tanpa lompatan tepi jalan / kemiringan)
  const nc = SC.nc;
  const base = mode === 'left' ? { gL: -nc, gR: nc } : mode === 'right' ? { gL: nc, gR: -nc } : { gL: -nc, gR: -nc };
  let dL = 0, dR = 0, wL = 0, wR = 0, eMax = 0, dir = 0, rhoMax = 0, emaxAll = nc;
  for (const z of SC.list) {
    emaxAll = Math.max(emaxAll, z.e);
    if (s < z.fn || s > z.gn) continue;
    const up = s <= z.fn ? -nc : s <= z.f0 ? lerp(-nc, 0, (s - z.fn) / Math.max(1e-9, z.f0 - z.fn)) : s <= z.fIn ? lerp(0, z.e, (s - z.f0) / Math.max(1e-9, z.fIn - z.f0)) : z.e;
    const dn = s >= z.gn ? -nc : s >= z.g0 ? lerp(-nc, 0, (z.gn - s) / Math.max(1e-9, z.gn - z.g0)) : s >= z.fOut ? lerp(0, z.e, (z.g0 - s) / Math.max(1e-9, z.g0 - z.fOut)) : z.e;
    const o = Math.min(up, dn), rho = clamp((o + nc) / Math.max(1e-9, z.e + nc), 0, 1);
    let gIn, gOut;
    if (mode === 'crown') { gOut = o; gIn = -Math.max(nc, o); }
    else {
      const pBase = (mode === 'left' ? 1 : -1) * nc, pt = z.dir > 0 ? z.e : -z.e, pp = lerp(pBase, pt, rho);
      if (z.dir > 0) { gIn = -pp; gOut = pp; } else { gOut = -pp; gIn = pp; }
    }
    const gl = z.dir > 0 ? gIn : gOut, gr = z.dir > 0 ? gOut : gIn;
    dL += gl - base.gL; dR += gr - base.gR;
    if (z.dir > 0) wL = Math.max(wL, z.wid * rho); else wR = Math.max(wR, z.wid * rho);
    if (rho > rhoMax) { rhoMax = rho; dir = z.dir; eMax = z.e * rho; }
  }
  if (rhoMax <= 0 && dL === 0 && dR === 0) return { ...base, wL: 0, wR: 0, e: 0, dir: 0, rho: 0 };
  return { gL: clamp(base.gL + dL, -emaxAll, emaxAll), gR: clamp(base.gR + dR, -emaxAll, emaxAll), wL, wR, e: eMax, dir, rho: rhoMax };
}

// =====================================================================================================
// 4. PROFIL MEMANJANG
// =====================================================================================================
// VPI [[s, z]] → profil dengan lengkung vertikal parabola; K = { crest, sag } (m per %), Lmin
export function vcProfile(VPI, K = { crest: 10, sag: 10 }, Lmin = 10) {
  const n = VPI.length; const g = []; for (let i = 0; i < n - 1; i++) g.push((VPI[i + 1][1] - VPI[i][1]) / Math.max(1e-9, VPI[i + 1][0] - VPI[i][0]));
  const vc = [];
  for (let i = 1; i < n - 1; i++) {
    const A = (g[i] - g[i - 1]) * 100; if (Math.abs(A) < 1e-6) { vc.push(null); continue; }
    let L = Math.max(Lmin, (A < 0 ? K.crest : K.sag) * Math.abs(A));
    L = Math.min(L, (VPI[i][0] - VPI[i - 1][0]), (VPI[i + 1][0] - VPI[i][0]));   // muat di antara VPI
    vc.push({ i, L, g1: g[i - 1], g2: g[i], A, crest: A < 0 });
  }
  // cegah tumpang tindih lengkung berurutan
  for (let i = 1; i < vc.length; i++) { const a = vc[i - 1], b = vc[i]; if (!a || !b) continue; const gap = VPI[b.i][0] - VPI[a.i][0]; if (a.L / 2 + b.L / 2 > gap) { const k = gap / (a.L / 2 + b.L / 2); a.L *= k; b.L *= k; } }
  const zAt = (s) => {
    let i = 0; while (i < n - 2 && VPI[i + 1][0] < s) i++;
    let z = VPI[i][1] + g[i] * (s - VPI[i][0]);
    for (const c of vc) { if (!c) continue; const sv = VPI[c.i][0], a = sv - c.L / 2, b = sv + c.L / 2; if (s > a && s < b) { const zt = VPI[c.i][1] + c.g1 * (s - sv); const x = s - a; return zt + (c.g2 - c.g1) / (2 * c.L) * x * x; } }
    return z;
  };
  return { zAt, vc: vc.filter(Boolean), grades: g };
}
// sederhanakan profil (s,z) menjadi VPI
export function profileVPI(S, Z, tol = 0.1) { const P = S.map((s, i) => [s, Z[i]]); return simplifyIdx(P, tol).map(i => P[i]); }
// OPTIMASI profil (dynamic programming): minimalkan galian/timbunan dengan grade maks, ujung tetap / bebas
// zg: elevasi tanah di as tiap stasiun S; o: { G, zs, ze (null = bebas), W, aCut, aFill, wCut, wFill, dz }
export function optimizeProfile(S, zg, o = {}) {
  const n = S.length, G = Math.max(0.001, o.G ?? 0.1), W = o.W ?? 20;
  const tC = Math.tan((o.aCut ?? 60) * D2R), tF = Math.tan((o.aFill ?? 37) * D2R), wC = o.wCut ?? 1, wF = o.wFill ?? 1;
  const zs = o.zs ?? null, ze = o.ze ?? null;
  let zmin = Infinity, zmax = -Infinity; zg.forEach(z => { if (z < zmin) zmin = z; if (z > zmax) zmax = z; });
  if (zs != null) { zmin = Math.min(zmin, zs); zmax = Math.max(zmax, zs); }
  if (ze != null) { zmin = Math.min(zmin, ze); zmax = Math.max(zmax, ze); }
  zmin -= 30; zmax += 30;
  const dz = o.dz ?? Math.max(0.05, (zmax - zmin) / 2500);
  if (zs != null) zmin = zs - Math.ceil((zs - zmin) / dz) * dz;      // Z awal tepat di grid
  const M = Math.ceil((zmax - zmin) / dz) + 1, lev = (k) => zmin + k * dz, kOf = (z) => Math.round((z - zmin) / dz);
  // luas penampang: dengan kemiringan melintang tanah (o.xs[i] = [gL, gR], naik ke luar per m) bila ada — lereng timbunan
  // pada lereng curam yang tidak pernah bertemu tanah (tanah turun lebih curam dari lereng timbunan) mendapat penalti besar,
  // jadi profil memilih memotong ke bukit (full bench) seperti praktik di lapangan
  const xs = o.xs || null, maxD = o.maxD ?? 150, b = W / 2, pen = o.pen ?? 10;
  const side = (d, g) => {
    let cu = 0, fi = 0;
    // badan jalan 0..b: f(u) = d − g·u
    const f0 = d, f1 = d - g * b;
    if (f0 >= 0 && f1 >= 0) fi += (f0 + f1) / 2 * b; else if (f0 <= 0 && f1 <= 0) cu += -(f0 + f1) / 2 * b;
    else { const u0 = d / g; if (f0 > 0) { fi += f0 * u0 / 2; cu += -f1 * (b - u0) / 2; } else { cu += -f0 * u0 / 2; fi += f1 * (b - u0) / 2; } }
    let px = 0;   // penalti (tidak dihitung sebagai volume, tidak ikut bobot seimbang)
    if (f1 > 0) { const k = tF + g; let x = k > 1e-6 ? f1 / k : Infinity; if (x > maxD) { const a = (f1 + (f1 - k * maxD)) / 2 * maxD; fi += a; px += a * pen; } else fi += f1 * x / 2; }
    else if (f1 < 0) { const k = tC - g; let x = k > 1e-6 ? -f1 / k : Infinity; if (x > maxD) { const a = (-f1) * maxD; cu += a; px += a * pen; } else cu += -f1 * x / 2; }
    return [cu, fi, px];
  };
  let curI = 0;
  const cf = xs ? (d) => { const l = side(d, xs[curI][0]), r = side(d, xs[curI][1]); return [l[0] + r[0], l[1] + r[1], l[2] + r[2]]; } : (d) => (d < 0 ? [W * -d + d * d / tC, 0, 0] : [0, W * d + d * d / tF, 0]);
  const area = (d) => { const v = cf(d); return wC * v[0] + wF * v[1] + v[2]; };
  let cost = new Float64Array(M).fill(Infinity); const from = [];
  if (zs != null) cost[clamp(kOf(zs), 0, M - 1)] = 0; else for (let k = 0; k < M; k++) cost[k] = area(lev(k) - zg[0]) * 0.5 * ((S[1] ?? 1) - S[0]);
  for (let i = 1; i < n; i++) {
    curI = i;
    const ds = S[i] - S[i - 1], r = Math.max(0, Math.floor(G * ds / dz + 1e-9));
    const nc = new Float64Array(M).fill(Infinity), fr = new Int32Array(M).fill(-1);
    const L = S[n - 1];
    for (let k = 0; k < M; k++) {
      const z = lev(k);
      // kerucut keterjangkauan ujung akhir
      if (ze != null && Math.abs(z - ze) > G * (L - S[i]) + dz * 1.01) continue;
      if (zs != null && Math.abs(z - zs) > G * S[i] + dz * 1.01) continue;
      let best = Infinity, bj = -1;
      for (let j = Math.max(0, k - r); j <= Math.min(M - 1, k + r); j++) { const c = cost[j]; if (c < best) { best = c; bj = j; } }
      if (bj < 0 || best === Infinity) continue;
      nc[k] = best + area(z - zg[i]) * ds; fr[k] = bj;
    }
    cost = nc; from.push(fr);
  }
  let kEnd = -1;
  if (ze != null) { kEnd = clamp(kOf(ze), 0, M - 1); if (cost[kEnd] === Infinity) { let b = Infinity; for (let k = 0; k < M; k++) if (cost[k] < Infinity && Math.abs(lev(k) - ze) < b) { b = Math.abs(lev(k) - ze); kEnd = k; } } }
  else { let b = Infinity; for (let k = 0; k < M; k++) if (cost[k] < b) { b = cost[k]; kEnd = k; } }
  if (kEnd < 0 || cost[kEnd] === Infinity) return null;
  const Z = new Array(n); let k = kEnd; Z[n - 1] = lev(k);
  for (let i = n - 1; i >= 1; i--) { k = from[i - 1][k]; if (k < 0) return null; Z[i - 1] = lev(k); }
  if (zs != null) Z[0] = zs; if (ze != null && Math.abs(Z[n - 1] - ze) <= dz * 1.01) Z[n - 1] = ze;
  const out = gradeClip(S, Z, G, zs != null, ze != null);
  // perkiraan volume galian / timbunan (tanpa bobot, penalti termasuk) — dipakai untuk menyeimbangkan
  let vc = 0, vf = 0; for (let i = 0; i < n; i++) { curI = i; const ds = ((S[Math.min(n - 1, i + 1)] - S[Math.max(0, i - 1)]) / 2), v = cf(out[i] - zg[i]); vc += v[0] * ds; vf += v[1] * ds; }
  out.cut = vc; out.fill = vf;
  return out;
}

// kemiringan melintang tanah di tiap stasiun (naik ke luar, per m) dari sampel di tepi jalan + 25 m
export function crossSlopes(AL, S, zAt, W) {
  const b = W / 2 + 25;
  return S.map(s => {
    const a = alignAt(AL, s), nx = -Math.sin(a.h), ny = Math.cos(a.h), z0 = zAt(a.x, a.y);
    if (z0 == null) return [0, 0];
    const zl = zAt(a.x + nx * b, a.y + ny * b), zr = zAt(a.x - nx * b, a.y - ny * b);
    return [zl == null ? 0 : (zl - z0) / b, zr == null ? 0 : (zr - z0) / b];
  });
}
// sudut lereng keseluruhan (dengan berm) dari baris jenjang
export function overallAngle(rows, a0) {
  if (!rows || !rows.length) return a0;
  let H = 0, X = 0; for (const r of rows) { const h = +r.h > 0 ? +r.h : 10, t = Math.tan(clamp(+r.a || 45, 1, 89.9) * D2R); H += h; X += h / t + Math.max(0, +r.w || 0); }
  return Math.atan(H / Math.max(1e-6, X)) / D2R;
}
// paksa grade ≤ G (dua arah), ujung yang dikunci tidak diubah
export function gradeClip(S, Z, G, lockS = true, lockE = true) {
  const n = Z.length, z = Z.slice();
  for (let pass = 0; pass < 20; pass++) {
    let ch = false;
    for (let i = 1; i < n; i++) { if (i === n - 1 && lockE) continue; const d = (S[i] - S[i - 1]) * G; const v = clamp(z[i], z[i - 1] - d, z[i - 1] + d); if (Math.abs(v - z[i]) > 1e-12) { z[i] = v; ch = true; } }
    for (let i = n - 2; i >= 0; i--) { if (i === 0 && lockS) continue; const d = (S[i + 1] - S[i]) * G; const v = clamp(z[i], z[i + 1] - d, z[i + 1] + d); if (Math.abs(v - z[i]) > 1e-12) { z[i] = v; ch = true; } }
    if (!ch) break;
  }
  return z;
}

// =====================================================================================================
// 5. PENAMPANG MELINTANG (template) di satu stasiun
// =====================================================================================================
// lereng samping berjenjang: rows [{h, a, w}] (baris terakhir diulang); single: { a }
function sideSlope(start, side, cfgCut, cfgFill, gz, maxD) {
  // start: { u, z } titik engsel (hinge); side: −1 kiri, +1 kanan; gz(u) tanah
  const z0g = gz(start.u); if (z0g == null) return { pts: [], miss: true, cut: false };
  const cut = z0g >= start.z, cfg = cut ? cfgCut : cfgFill, sg = cut ? 1 : -1;
  const rows = cfg.rows && cfg.rows.length ? cfg.rows : [{ h: Infinity, a: cfg.a ?? (cut ? 60 : 37), w: 0 }];
  const pts = []; let u = start.u, z = start.z, k = 0, total = 0;
  const f = (uu, zz) => { const g = gz(uu); return g == null ? null : zz - g; };   // desain − tanah
  const step = 0.5;
  const findCross = (u0, z0, du, dzdu, len) => {
    // cari t ∈ (0, len] di mana desain memotong tanah: desain(u0 + side·t) = z0 + dzdu·t
    let tp = 0, fp = f(u0, z0); if (fp == null) return { miss: true };
    for (let t = Math.min(step, len); ; t = Math.min(len, t + step)) {
      const fc = f(u0 + side * t, z0 + dzdu * t); if (fc == null) return { miss: true, t: tp };
      if ((fp <= 0) !== (fc <= 0) || Math.abs(fc) < 1e-9) { let a = tp, b = t, fa = fp; for (let it = 0; it < 40; it++) { const m = (a + b) / 2, fm = f(u0 + side * m, z0 + dzdu * m); if (fm == null) break; if ((fa <= 0) === (fm <= 0)) { a = m; fa = fm; } else b = m; } return { t: (a + b) / 2 }; }
      tp = t; fp = fc; if (t >= len - 1e-12) return null;
    }
  };
  // mode elevasi tetap (jenjang datar): crest / toe tepat di ref + n·H di semua stasiun; lereng pertama dari tepi jalan
  // setinggi sisa ke elevasi jenjang terdekat (min minH), sudut & berm tetap dari baris jenjang
  const lev = cfg.rows && cfg.rows.length && cfg.lev && +cfg.lev.H > 0 ? { ref: +cfg.lev.ref || 0, H: +cfg.lev.H, minH: Math.max(0, cfg.lev.minH ?? Math.min(1, +cfg.lev.H / 4)) } : null;
  const nextLevel = (zz) => {
    if (cut) { let L = lev.ref + lev.H * Math.ceil((zz - lev.ref) / lev.H - 1e-9); if (L - zz < lev.minH - 1e-9) L += lev.H; return L; }
    let L = lev.ref + lev.H * Math.floor((zz - lev.ref) / lev.H + 1e-9); if (zz - L < lev.minH - 1e-9) L -= lev.H; return L;
  };
  const tag = (L) => '@' + (+L.toFixed(3));
  while (k < 200) {
    const r = rows[Math.min(k, rows.length - 1)];
    const lv = lev ? nextLevel(z) : null;
    const a = clamp(+r.a || 45, 1, 89.9), tanA = Math.tan(a * D2R), h = lev ? Math.abs(lv - z) : +r.h > 0 ? +r.h : Infinity, w = Math.max(0, +r.w || 0);
    const run = isFinite(h) ? h / tanA : Math.max(0, maxD - total);
    const x = findCross(u, z, side, sg * tanA, Math.max(1e-6, Math.min(run, maxD - total)));
    if (x && x.miss) return { pts: [...pts, { code: 'DAY', u: u + side * (x.t || 0), z: z + sg * tanA * (x.t || 0) }], miss: true, cut };
    if (x) { pts.push({ code: 'DAY', u: u + side * x.t, z: z + sg * tanA * x.t }); return { pts, miss: false, cut }; }
    // batter penuh
    if (!isFinite(h) || total + run >= maxD - 1e-9) { pts.push({ code: 'DAY', u: u + side * Math.min(run, maxD - total), z: z + sg * tanA * Math.min(run, maxD - total) }); return { pts, miss: true, cut }; }
    u += side * run; z = lev ? lv : z + sg * h; total += run;
    pts.push({ code: (cut ? 'CREST' : 'TOE') + (lev ? tag(lv) : k + 1), u, z });
    if (w > 0) {
      const y = findCross(u, z, side, 0, Math.min(w, maxD - total));
      if (y && y.miss) return { pts: [...pts, { code: 'DAY', u: u + side * (y.t || 0), z }], miss: true, cut };
      if (y) { pts.push({ code: 'DAY', u: u + side * y.t, z }); return { pts, miss: false, cut }; }
      u += side * w; total += w;
      pts.push({ code: (cut ? 'TOE' : 'CREST') + (lev ? tag(lv) : k + 2), u, z });
      if (total >= maxD - 1e-9) return { pts, miss: true, cut };
    }
    k++;
  }
  return { pts, miss: true, cut };
}
// st: { x, y, h, z, gL, gR, wL, wR }; T: template { W, bund:'fill'|'both'|'none', bundH, bundM, ditch:'cut'|'none', ditchD, ditchW (atas), ditchB (dasar), cut, fill, maxD }
export function buildSection(st, T, zAt) {
  const nx = -Math.sin(st.h), ny = Math.cos(st.h);                    // normal kiri
  const gz = (u) => zAt(st.x - nx * u, st.y - ny * u);                // u: + kanan, − kiri
  const half = T.W / 2, out = { L: [], R: [], missL: false, missR: false };
  for (const side of [-1, 1]) {
    const w = half + (side < 0 ? st.wL : st.wR), g = side < 0 ? st.gL : st.gR;
    const eop = { code: 'EOP', u: side * w, z: st.z + g * w };
    const pts = [eop];
    let hinge = { u: eop.u, z: eop.z };
    const zg = gz(eop.u);
    const isCut = zg != null && zg >= eop.z;
    if (T.bundH > 0 && ((!isCut && (T.bund === 'fill' || T.bund === 'both')) || (isCut && T.bund === 'both'))) {
      const b = T.bundH * (T.bundM || 1.5);
      pts.push({ code: 'BUND', u: eop.u + side * b, z: eop.z + T.bundH }, { code: 'BUNDO', u: eop.u + side * 2 * b, z: eop.z });
      hinge = { u: eop.u + side * 2 * b, z: eop.z };
    } else if (isCut && T.ditch === 'cut' && T.ditchD > 0) {
      // parit trapesium: lebar atas dw, lebar dasar db (0 = bentuk V), kedalaman ditchD
      const dw = Math.max(0.2, T.ditchW || 1.5), db = clamp(+T.ditchB || 0, 0, dw - 0.1), sl = (dw - db) / 2;
      if (db > 1e-6) pts.push({ code: 'DITCH', u: eop.u + side * sl, z: eop.z - T.ditchD }, { code: 'DITCHB', u: eop.u + side * (sl + db), z: eop.z - T.ditchD });
      else pts.push({ code: 'DITCH', u: eop.u + side * dw / 2, z: eop.z - T.ditchD });
      pts.push({ code: 'DITCHO', u: eop.u + side * dw, z: eop.z });
      hinge = { u: eop.u + side * dw, z: eop.z };
    }
    const sl = sideSlope(hinge, side, T.cut || { a: 60 }, T.fill || { a: 37 }, gz, T.maxD ?? 150);
    pts.push(...sl.pts);
    if (side < 0) { out.L = pts; out.missL = sl.miss; out.cutL = sl.cut; } else { out.R = pts; out.missR = sl.miss; out.cutR = sl.cut; }
  }
  // polyline penampang kiri → kanan
  const line = [...out.L.slice().reverse(), { code: 'CL', u: 0, z: st.z }, ...out.R];
  const ar = sectionAreas(line, gz);
  return { line, cutA: ar.cutA, fillA: ar.fillA, missL: out.missL, missR: out.missR, cutL: out.cutL, cutR: out.cutR, nx, ny, gz, world: (p) => [st.x - nx * p.u, st.y - ny * p.u, p.z] };
}
// luas galian / timbunan (integrasi tanah vs desain di antara ujung penampang)
export function sectionAreas(line, gz) {
  let cutA = 0, fillA = 0; const u0 = line[0].u, u1 = line[line.length - 1].u, du = Math.max(0.25, Math.min(1, (u1 - u0) / 200));
  const desAt = (u) => { for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; if (u <= b.u + 1e-12) { const t = b.u - a.u > 1e-12 ? (u - a.u) / (b.u - a.u) : 0; return a.z + (b.z - a.z) * clamp(t, 0, 1); } } return line[line.length - 1].z; };
  for (let u = u0; u < u1 - 1e-9; u += du) { const um = Math.min(u1, u + du / 2), len = Math.min(du, u1 - u); const g = gz(um); if (g == null) continue; const d = g - desAt(um); if (d > 0) cutA += d * len; else fillA -= d * len; }
  return { cutA, fillA };
}

// =====================================================================================================
// 6. KORIDOR: stasiun → penampang → feature line, volume, DTM
// =====================================================================================================
// src: { AL, zAt (tanah), profile (fungsi s→z), P (designParams), T (template), interval, mode (crown|left|right), superOn, widen }
export function buildCorridor(o) {
  const { AL, zAt, P, T } = o; const prof = o.profile;
  const iv = Math.max(1, +o.interval || 5);
  const SC = superSchedule(AL, P, { superOn: o.superOn, widen: o.widen });
  // stasiun: interval + batas elemen + rapat di busur (1,5–5° per langkah, makin rapat untuk R kecil agar garis lereng di sisi luar tetap halus) + titik transisi superelevasi
  const set = new Set();
  for (let s = 0; s < AL.length; s += iv) set.add(+s.toFixed(4));
  set.add(+AL.length.toFixed(4));
  for (const e of AL.els) { set.add(+e.s0.toFixed(4)); set.add(+e.s1.toFixed(4)); if (e.t === 'A') { const step = clamp(iv / (e.R + 40), 1.5 * D2R, 5 * D2R), n = Math.ceil(Math.abs(e.da) / step); for (let k = 1; k < n; k++) set.add(+(e.s0 + e.len * k / n).toFixed(4)); } }
  for (const z of SC.list) for (const v of [z.fn, z.f0, z.fIn, z.fOut, z.g0, z.gn]) if (v > 0 && v < AL.length) set.add(+v.toFixed(4));
  const SS = [...set].sort((a, b) => a - b).filter((s, i, a) => i === 0 || s - a[i - 1] > 0.05);
  const stations = [];
  for (const s of SS) {
    const a = alignAt(AL, s), z = prof(s), sp = superAt(SC, s, o.mode || 'crown');
    const st = { s, x: a.x, y: a.y, h: a.h, k: a.k, z, gL: sp.gL, gR: sp.gR, wL: sp.wL, wR: sp.wR, e: sp.e, dir: sp.dir };
    const sec = buildSection(st, T, zAt);
    st.sec = sec; st.zg = zAt(a.x, a.y); stations.push(st);
  }
  // potong penampang yang masuk ke wilayah bagian jalan lain (sisi dalam tikungan tajam, kaki serpentin yang berdekatan):
  // tiap titik lereng hanya milik stasiun yang as-nya PALING DEKAT (partisi Voronoi as jalan) → tanpa lipatan / silang
  const VF = o.clip === false ? null : clipSections(AL, stations);
  // volume (rata-rata luas ujung) + kumulatif / mass haul
  let cut = 0, fill = 0; const swell = o.swell || 1;
  stations.forEach((st, i) => { if (i) { const p = stations[i - 1], d = st.s - p.s; cut += (p.sec.cutA + st.sec.cutA) / 2 * d; fill += (p.sec.fillA + st.sec.fillA) / 2 * d; } st.cumCut = cut; st.cumFill = fill; st.mass = cut * swell - fill; });
  // feature line: kode sama disambung antar stasiun (sisi kiri / kanan terpisah)
  const lines = new Map();
  const push = (key, st, p) => { if (!lines.has(key)) lines.set(key, []); lines.get(key).push({ s: st.s, p: st.sec.world(p) }); };
  for (const st of stations) {
    push('CL', st, { u: 0, z: st.z });
    const L = st.sec.line, iC = L.findIndex(p => p.code === 'CL');
    L.slice(0, iC).forEach(p => push(p.code + '_L', st, p));
    L.slice(iC + 1).forEach(p => push(p.code + '_R', st, p));
  }
  // pecah bila ada stasiun yang tidak punya kode itu, lalu bersihkan lipatan (sisi dalam tikungan tajam)
  const idx = new Map(stations.map((st, i) => [st.s, i]));
  const feats = [];
  for (const [key, arr] of lines) {
    let cur = [], prevI = -2;
    const flush = () => {
      const dd = []; for (const q of cur) if (!dd.length || Math.hypot(q[0] - dd[dd.length - 1][0], q[1] - dd[dd.length - 1][1]) > 0.05) dd.push(q);
      if (dd.length >= 2) { const cl = key === 'CL' ? dd : cleanOpen(dd.map(q => [q[0], q[1], q[2], ''])); if (cl.length >= 2) { let len = 0; for (let i = 1; i < cl.length; i++) len += Math.hypot(cl[i][0] - cl[i - 1][0], cl[i][1] - cl[i - 1][1]); feats.push({ code: key, pts: cl.map(q => [q[0], q[1], q[2]]), minor: key !== 'CL' && (cl.length < 3 || len < 4) }); } }
      cur = [];
    };
    for (const q of arr) { const i = idx.get(q.s); if (i !== prevI + 1) flush(); cur.push(q.p); prevI = i; }
    flush();
  }
  // masalah
  const issues = [];
  AL.curves.forEach((c, i) => { if (c.below && !c.switchback) issues.push({ kind: 'radius', s: c.sm, msg: `Tikungan ${i + 1}: R ${c.R.toFixed(1)} m < R min ${P.Rmin} m — kecepatan aman ${safeSpeed(c.R, P.emax / 100, P.f).toFixed(0)} km/jam` }); if (c.switchback && c.belowSw) issues.push({ kind: 'radius', s: c.sm, msg: `Tikungan balik ${i + 1}: R ${c.R.toFixed(1)} m < R switchback ${P.Rsw} m` }); });
  const G = P.maxGrade / 100; let gmax = 0;
  for (let i = 1; i < stations.length; i++) { const d = stations[i].s - stations[i - 1].s; if (d < 1e-6) continue; const g = (stations[i].z - stations[i - 1].z) / d; if (Math.abs(g) > Math.abs(gmax)) gmax = g; if (Math.abs(g) > G + 1e-4) issues.push({ kind: 'grade', s: stations[i].s, g, max: P.maxGrade }); }
  const miss = stations.filter(st => st.sec.missL || st.sec.missR);
  if (miss.length) issues.push({ kind: 'daylight', s: miss[0].s, msg: `${miss.length} stasiun: lereng samping tidak mencapai tanah dalam ${T.maxD ?? 150} m (atau keluar DTM)` });
  return { stations, feats, cut, fill, net: cut - fill, swell, length: AL.length, SC, issues: dedupIssues(issues), gradeMax: gmax * 100, inside: VF ? VF.inside : null };
}
// raster "seed terdekat" (propagasi 2 lintasan, 8 tetangga): sx, sy = koordinat seed; kembalikan fungsi nearest(x, y)
export function seedField(sx, sy, x0, y0, x1, y1, h) {
  const ns = sx.length, nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1;
  const G = new Int32Array(nx * ny).fill(-1), D = new Float64Array(nx * ny).fill(Infinity);
  const d2 = (c, k) => { const cx = x0 + (c % nx + 0.5) * h, cy = y0 + (Math.floor(c / nx) + 0.5) * h, ax = sx[k] - cx, ay = sy[k] - cy; return ax * ax + ay * ay; };
  for (let k = 0; k < ns; k++) { const i = Math.floor((sx[k] - x0) / h), j = Math.floor((sy[k] - y0) / h); if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const c = j * nx + i, v = d2(c, k); if (v < D[c]) { D[c] = v; G[c] = k; } }
  const relax = (c, c2) => { const k = G[c2]; if (k < 0) return; const v = d2(c, k); if (v < D[c]) { D[c] = v; G[c] = k; } };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) { const c = j * nx + i; if (i) relax(c, c - 1); if (j) { relax(c, c - nx); if (i) relax(c, c - nx - 1); if (i < nx - 1) relax(c, c - nx + 1); } } for (let i = nx - 2; i >= 0; i--) relax(j * nx + i, j * nx + i + 1); }
    for (let j = ny - 1; j >= 0; j--) { for (let i = nx - 1; i >= 0; i--) { const c = j * nx + i; if (i < nx - 1) relax(c, c + 1); if (j < ny - 1) { relax(c, c + nx); if (i < nx - 1) relax(c, c + nx + 1); if (i) relax(c, c + nx - 1); } } for (let i = 1; i < nx; i++) relax(j * nx + i, j * nx + i - 1); }
  }
  // seed terdekat (cek 3×3 sel agar akurat); null di luar raster
  return (x, y) => {
    const i0 = Math.floor((x - x0) / h), j0 = Math.floor((y - y0) / h); if (i0 < 0 || j0 < 0 || i0 >= nx || j0 >= ny) return null;
    let best = -1, bd = Infinity;
    for (let j = Math.max(0, j0 - 1); j <= Math.min(ny - 1, j0 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(nx - 1, i0 + 1); i++) { const k = G[j * nx + i]; if (k < 0) continue; const v = (sx[k] - x) ** 2 + (sy[k] - y) ** 2; if (v < bd) { bd = v; best = k; } }
    return best < 0 ? null : { k: best, d: Math.sqrt(bd) };
  };
}
// medan jarak ke as jalan → seed terdekat (x, y, s, arah) untuk titik mana pun
function clFieldOf(AL, ext) {
  const ds = Math.max(0.5, Math.min(2, AL.length / 4000)), X = [], Y = [], Ss = [], Hh = [];
  const add = (s) => { const a = alignAt(AL, s); X.push(a.x); Y.push(a.y); Ss.push(s); Hh.push(a.h); };
  for (let s = 0; s < AL.length; s += ds) add(s); add(AL.length);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < X.length; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  x0 -= ext; y0 -= ext; x1 += ext; y1 += ext;
  const h = Math.max(0.75, Math.sqrt((x1 - x0) * (y1 - y0) / 2.5e6));
  const near = seedField(X, Y, x0, y0, x1, y1, h);
  const nearest = (x, y) => { const r = near(x, y); return r ? { d: r.d, s: Ss[r.k], x: X[r.k], y: Y[r.k], h: Hh[r.k] } : null; };
  return { nearest, ds };
}
function clipSections(AL, stations) {
  let ext = 10; for (const st of stations) for (const p of st.sec.line) ext = Math.max(ext, Math.abs(p.u) + 5);
  const F = clFieldOf(AL, ext);
  const bad = (st, u, x, y) => { const n = F.nearest(x, y); if (!n) return false; return n.d < Math.abs(u) - (0.4 + F.ds + 0.01 * Math.abs(u)); };
  for (const st of stations) {
    const sec = st.sec, L = sec.line, iC = L.findIndex(p => p.code === 'CL');
    let changed = false;
    for (const side of [-1, 1]) {
      // urutan dari as ke luar
      const idx = []; if (side < 0) for (let i = iC - 1; i >= 0; i--) idx.push(i); else for (let i = iC + 1; i < L.length; i++) idx.push(i);
      let prev = L[iC], cutAt = -1, cutP = null;
      for (let m = 0; m < idx.length && cutAt < 0; m++) {
        const q = L[idx[m]], len = Math.abs(q.u - prev.u), n = Math.max(1, Math.ceil(len / 2));
        for (let k = 1; k <= n; k++) {
          const t = k / n, u = prev.u + (q.u - prev.u) * t, w = sec.world({ u, z: 0 });
          if (bad(st, u, w[0], w[1])) {
            // cari batas tepat (bisection)
            let lo = (k - 1) / n, hi = t;
            for (let it = 0; it < 10; it++) { const mm = (lo + hi) / 2, um = prev.u + (q.u - prev.u) * mm, wm = sec.world({ u: um, z: 0 }); if (bad(st, um, wm[0], wm[1])) hi = mm; else lo = mm; }
            const uc = prev.u + (q.u - prev.u) * lo; cutAt = m; cutP = { code: 'DAY', u: uc, z: prev.z + (q.z - prev.z) * lo, clip: true }; break;
          }
        }
        prev = q;
      }
      if (cutAt >= 0) {
        // jangan memotong badan jalan / tepi jalan
        const keep = idx.slice(0, cutAt).map(i => L[i]);
        if (Math.abs(cutP.u) < Math.abs(L[idx[0]].u) - 1e-6) { keep.length = 0; keep.push(L[idx[0]]); cutP = { code: 'DAY', u: L[idx[0]].u, z: L[idx[0]].z, clip: true }; }
        if (side < 0) { sec.lineL = [...keep, cutP]; sec.missL = false; sec.clipL = true; } else { sec.lineR = [...keep, cutP]; sec.missR = false; sec.clipR = true; }
        changed = true;
      }
    }
    if (changed) {
      const left = sec.lineL || L.slice(0, iC).reverse(), right = sec.lineR || L.slice(iC + 1);
      sec.line = [...left.slice().reverse(), L[iC], ...right]; delete sec.lineL; delete sec.lineR;
      const ar = sectionAreas(sec.line, sec.gz); sec.cutA = ar.cutA; sec.fillA = ar.fillA;
    }
    st.extL = Math.abs(sec.line[0].u); st.extR = Math.abs(sec.line[sec.line.length - 1].u);
  }
  // domain koridor (untuk DTM): gabungan segi-empat antar stasiun berurutan (as → ujung penampang) di tiap sisi; titik
  // diuji terhadap segi-empat di sekitar stasiun pemilik (as terdekat) → sama persis dengan garis daylight, tanpa lubang
  const S = stations.map(st => st.s);
  const ends = stations.map(st => { const L = st.sec.line; return { c: [st.x, st.y], l: st.sec.world(L[0]), r: st.sec.world(L[L.length - 1]) }; });
  const inQuad = (x, y, q) => { let c = false; for (let i = 0, j = 3; i < 4; j = i++) { const a = q[i], b = q[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const inside = (x, y) => {
    const n = F.nearest(x, y); if (!n) return false;
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= n.s) lo = m; else hi = m; }
    for (let j = Math.max(0, lo - 3); j <= Math.min(S.length - 2, lo + 3); j++) {
      const a = ends[j], b = ends[j + 1];
      if (inQuad(x, y, [a.c, b.c, b.l, a.l]) || inQuad(x, y, [a.c, b.c, b.r, a.r])) return true;
    }
    return false;
  };
  return { inside, F };
}
// gabungkan pelanggaran grade berurutan jadi satu rentang stasiun (laporan ringkas)
function dedupIssues(list) {
  const out = []; let run = null;
  const flush = () => { if (!run) return; out.push({ kind: 'grade', s: run.s0, s1: run.s1, g: run.g, msg: run.s1 - run.s0 < 1e-6 ? `Grade ${(run.g * 100).toFixed(1)} % > maks ${run.max} % (sta ${run.s0.toFixed(1)})` : `Grade s.d. ${(run.g * 100).toFixed(1)} % > maks ${run.max} % pada sta ${run.s0.toFixed(1)} – ${run.s1.toFixed(1)}` }); run = null; };
  for (const x of list) {
    if (x.kind === 'grade') { if (run && x.s - run.s1 <= 25) { run.s1 = x.s; run.g = Math.max(run.g, Math.abs(x.g)); } else { flush(); run = { s0: x.s, s1: x.s, g: Math.abs(x.g), max: x.max }; } continue; }
    out.push(x);
  }
  flush();
  return out.sort((a, b) => a.s - b.s).slice(0, 60);
}

// DTM desain dari feature line (breakline) dibatasi poligon daylight kiri + kanan
export function corridorTIN(feats, C = null) {
  const lines = feats.filter(f => f.pts.length >= 2).map(f => ({ pts: f.pts.map(p => [p[0], p[1], p[2]]), closed: false, hard: true }));
  const dl = feats.filter(f => f.code === 'DAY_L').sort((a, b) => b.pts.length - a.pts.length)[0], dr = feats.filter(f => f.code === 'DAY_R').sort((a, b) => b.pts.length - a.pts.length)[0];
  const T = buildCDT([], lines, { ztol: 0.05 });
  let tris = T.tris;
  if (C && C.inside) {
    const keep = []; for (let i = 0; i < tris.length; i += 3) { const a = T.pts[tris[i]], b = T.pts[tris[i + 1]], c = T.pts[tris[i + 2]]; if (C.inside((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) keep.push(tris[i], tris[i + 1], tris[i + 2]); }
    tris = keep;
  } else if (dl && dr) {
    const poly = [...dl.pts, ...dr.pts.slice().reverse()];
    const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const keep = []; for (let i = 0; i < tris.length; i += 3) { const a = T.pts[tris[i]], b = T.pts[tris[i + 1]], c = T.pts[tris[i + 2]]; if (inside((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) keep.push(tris[i], tris[i + 1], tris[i + 2]); }
    tris = keep;
  }
  return { pts: T.pts, tris, errors: T.errors };
}

// =====================================================================================================
// 7. PEMETAAN Z SUMBER → CHAINAGE ALINEMEN (mode "ikut Z string")
// =====================================================================================================
// pts sumber, idx PI (hasil simplifyIdx), AL → fungsi s → z (interpolasi sebanding jarak di antara PI)
export function sourceProfile(pts, idx, AL) {
  const n = pts.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // chainage alinemen tiap PI: awal 0, akhir L, tengah = tengah busur (atau proyeksi bila tanpa busur)
  const sPI = idx.map((k, j) => { if (j === 0) return 0; if (j === idx.length - 1) return AL.length; const c = AL.curves.find(c => c.pi === j); return c ? c.sm : projectS(AL, pts[k]); });
  const S = [], Z = [];
  for (let j = 0; j < idx.length - 1; j++) {
    const a = idx[j], b = idx[j + 1], Ls = Math.max(1e-9, cum[b] - cum[a]);
    for (let i = a; i < b; i++) { S.push(lerp(sPI[j], sPI[j + 1], (cum[i] - cum[a]) / Ls)); Z.push(+pts[i][2] || 0); }
  }
  S.push(AL.length); Z.push(+pts[n - 1][2] || 0);
  for (let i = 1; i < S.length; i++) if (S[i] < S[i - 1]) S[i] = S[i - 1];
  return { S, Z, at: (s) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = S[i] > S[i - 1] ? (s - S[i - 1]) / (S[i] - S[i - 1]) : 0; return lerp(Z[i - 1], Z[i], clamp(t, 0, 1)); } };
}
export function projectS(AL, p) {
  let best = Infinity, bs = 0; const step = Math.max(0.5, AL.length / 4000);
  for (let s = 0; s <= AL.length; s += step) { const q = alignAt(AL, s); const d = Math.hypot(q.x - p[0], q.y - p[1]); if (d < best) { best = d; bs = s; } }
  let lo = Math.max(0, bs - step), hi = Math.min(AL.length, bs + step);
  for (let k = 0; k < 40; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; const d1 = Math.hypot(alignAt(AL, m1).x - p[0], alignAt(AL, m1).y - p[1]), d2 = Math.hypot(alignAt(AL, m2).x - p[0], alignAt(AL, m2).y - p[1]); if (d1 < d2) hi = m2; else lo = m1; }
  return (lo + hi) / 2;
}
// titik rapat sepanjang alinemen (untuk string as) — busur dibagi ≤ 2° atau ≤ 2 m
export function densify(AL, prof, maxStep = 5) {
  const out = [];
  for (const e of AL.els) {
    const n = e.t === 'A' ? Math.max(2, Math.ceil(Math.max(Math.abs(e.da) / (2 * D2R), e.len / 2))) : Math.max(1, Math.ceil(e.len / maxStep));
    for (let k = out.length ? 1 : 0; k <= n; k++) { const s = e.s0 + e.len * k / n; const a = alignAt(AL, s); out.push([a.x, a.y, prof ? prof(s) : 0, s]); }
  }
  return out;
}
