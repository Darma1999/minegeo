// MineGeo - MESIN DESAIN JALAN (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
// Alur seperti Civil 3D / RoadEng:  kendaraan & kecepatan rencana → parameter → ALINEMEN HORIZONTAL (garis lurus + busur
// dengan jari-jari minimum) → PROFIL MEMANJANG (grade maks + lengkung vertikal, opsional optimasi galian/timbunan) →
// PENAMPANG tiap stasiun (crossfall / superelevasi + transisi, pelebaran tikungan, tanggul, parit, lereng berjenjang
// sampai daylight — cara "DaylightMultipleBench") → FEATURE LINE (kode sama disambung antar stasiun) → DTM & volume.
import { buildCDT } from './cdt.js';
import { TinIndex } from './geom.js';
import { cleanOpen } from './expand.js';
import { trS } from './i18n.js';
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
// tingkat pelurusan lekukan kecil → { minDefl (°), straightDev (m) }
export function straightenOpts(level, W = 20) {
  return level === 'low' ? { minDefl: 8, straightDev: 0.25 * W } : level === 'high' ? { minDefl: 30, straightDev: 1.0 * W } : level === 'off' || !level ? { minDefl: 0 } : { minDefl: 15, straightDev: 0.5 * W };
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
  // LURUSKAN lekukan kecil (lebih mudah dibuat di lapangan): PI dengan belokan < minDefl dibuang — juga pasangan belok
  // kiri-kanan (S kecil) — selama garis lurus penggantinya tetap dalam straightDev m dari jalur asli. Yang terkecil dulu.
  if (o.minDefl > 0) {
    const md = o.minDefl * D2R, dev = Math.max(0.5, o.straightDev ?? maxMove), rc = Math.ceil(dev / hc);
    const nearR = (x, y) => { const i0 = Math.floor(x / hc), j0 = Math.floor(y / hc); for (let i = i0 - rc - 1; i <= i0 + rc + 1; i++) for (let j = j0 - rc - 1; j <= j0 + rc + 1; j++) { const b = H.get(hk(i, j)); if (b) for (let k = 0; k < b.length; k += 2) if (Math.hypot(b[k] - x, b[k + 1] - y) <= dev) return true; } return false; };
    const segOk = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k <= n; k++) if (!nearR(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; return true; };
    for (let guard = 0; guard < 5000; guard++) {
      let best = -1, bv = Infinity, two = false;
      for (let i = 1; i < PI.length - 1; i++) {
        if (lock[i]) continue; const d = Math.abs(turn(i));
        if (d < md && d < bv && segOk(PI[i - 1], PI[i + 1])) { bv = d; best = i; two = false; }
        // S kecil: dua belokan berlawanan arah yang berdekatan
        if (i + 1 < PI.length - 1 && !lock[i + 1]) { const d2 = turn(i + 1); if (Math.sign(d2) !== Math.sign(turn(i)) && Math.max(d, Math.abs(d2)) < 2 * md && segL(i) < 6 * Rmin && Math.max(d, Math.abs(d2)) < bv && segOk(PI[i - 1], PI[i + 2])) { bv = Math.max(d, Math.abs(d2)); best = i; two = true; } }
      }
      if (best < 0) break;
      del(best, two ? 2 : 1);
    }
  }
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
  // titik geometri vertikal (seperti Civil 3D "At vertical geometry points / At high-low points"): PVC, PVT, PVI tanpa
  // lengkung, titik tertinggi / terendah di dalam lengkung → dipakai buildCorridor untuk menaruh stasiun tepat di sana
  const geo = [], ranges = [];
  for (const c of vc) {
    if (!c) continue; const sv = VPI[c.i][0], a = sv - c.L / 2, b = sv + c.L / 2;
    geo.push({ s: a, kind: 'PVC' }, { s: b, kind: 'PVT' }); ranges.push([a, b]);
    const x = -c.g1 * c.L / (c.g2 - c.g1); if (x > 0 && x < c.L) geo.push({ s: a + x, kind: c.crest ? 'HP' : 'LP' });
  }
  zAt.vgeo = geo; zAt.vranges = ranges;
  zAt.pvi = VPI.map((v, i) => { const c = vc[i - 1]; return { s: v[0], z: v[1], gIn: i ? g[i - 1] * 100 : null, gOut: i < n - 1 ? g[i] * 100 : null, L: c ? c.L : 0, A: c ? c.A : 0, K: c && Math.abs(c.A) > 1e-9 ? c.L / Math.abs(c.A) : null, crest: c ? c.crest : null }; });   // untuk laporan grade
  return { zAt, vc: vc.filter(Boolean), grades: g, geo };
}
// Haluskan profil (penghalus Whittaker orde 2, ujung dikunci, lalu batas grade): naik-turun dengan panjang gelombang
// (lembah → puncak → lembah) ≤ Ls tersisa ≤ 6 %, kecenderungan naik / turun yang jauh lebih panjang tetap.
// S naik (jarak kira-kira seragam), Ls = panjang penghalusan (m).
export function smoothProfile(S, Z, Ls = 100, G = Infinity) {
  const n = Z.length; if (n < 5 || !(Ls > 0)) return Z.slice();
  const ds = (S[n - 1] - S[0]) / (n - 1), lam = Math.pow(Ls / (Math.PI * Math.max(1e-6, ds)), 4);
  const w = new Array(n).fill(1); w[0] = w[n - 1] = 1e8;
  // (W + λ DᵀD) z = W Z — matriks pita simetris (lebar 2), Cholesky pita
  const A = []; for (let i = 0; i < n; i++) A.push([w[i], 0, 0]);   // A[i][k] = elemen (i, i+k)
  for (let i = 0; i + 2 < n; i++) { const c = [1, -2, 1]; for (let a = 0; a < 3; a++) for (let b = a; b < 3; b++) A[i + a][b - a] += lam * c[a] * c[b]; }
  const L = A.map(r => r.slice());
  for (let i = 0; i < n; i++) {
    for (let k = 1; k <= 2 && i - k >= 0; k++) { let v = L[i - k][k]; for (let m = 1; m + k <= 2 && i - k - m >= 0; m++) v -= L[i - k - m][m] * L[i - k - m][m + k]; L[i - k][k] = v / L[i - k][0]; }
    let d = A[i][0]; for (let k = 1; k <= 2 && i - k >= 0; k++) d -= L[i - k][k] * L[i - k][k] * L[i - k][0];
    L[i][0] = d;
  }
  const y = Z.map((z, i) => w[i] * z);
  for (let i = 0; i < n; i++) for (let k = 1; k <= 2 && i - k >= 0; k++) y[i] -= L[i - k][k] * y[i - k];
  for (let i = 0; i < n; i++) y[i] /= L[i][0];
  for (let i = n - 1; i >= 0; i--) for (let k = 1; k <= 2 && i + k < n; k++) y[i] -= L[i][k] * y[i + k];
  return isFinite(G) ? gradeClip(S, y, G, true, true) : y;
}
// sederhanakan profil (s,z) menjadi VPI
export function profileVPI(S, Z, tol = 0.1) { const P = S.map((s, i) => [s, Z[i]]); return simplifyIdx(P, tol).map(i => P[i]); }
// VPI dengan syarat lengkung vertikal WAJIB (seperti batasan K minimum Softree Optimal / Civil 3D): setiap lengkung
// L = maks(Lmin, K·|A|) harus muat penuh di antara PVI tetangga (tidak dipendekkan). PVI yang terlalu rapat digabung:
// pasangan PVI diganti satu PVI di perpotongan tangen luarnya (grade masuk & keluar tetap); bila tangen tidak
// berpotongan di dalam rentang, PVI dengan perubahan grade terkecil dibuang. Perubahan grade < Amin % juga dibuang.
// VPI [[s, z]] (ujung tetap) → VPI baru; K = { crest, sag } (m per %)
export function fitVerticalK(VPI, K = { crest: 10, sag: 10 }, Lmin = 10, o = {}) {
  const Amin = o.Amin ?? 0.3, V = VPI.map(p => [p[0], p[1]]);
  const gr = (a, b) => (b[1] - a[1]) / Math.max(1e-9, b[0] - a[0]);
  const Aof = (i) => (gr(V[i], V[i + 1]) - gr(V[i - 1], V[i])) * 100;
  const Lof = (i) => { const A = Aof(i); return Math.max(Lmin, (A < 0 ? K.crest : K.sag) * Math.abs(A)); };
  for (let guard = 0; guard < 10000 && V.length > 2; guard++) {
    // perubahan grade sangat kecil → PVI tidak perlu
    let rm = -1; for (let i = 1; i < V.length - 1; i++) if (Math.abs(Aof(i)) < Amin) { rm = i; break; }
    if (rm > 0) { V.splice(rm, 1); continue; }
    // cari konflik terburuk: kebutuhan panjang / ruang yang tersedia
    let worst = 1 + 1e-9, wi = -1, kind = '';
    for (let i = 1; i < V.length - 1; i++) {
      const L = Lof(i);
      if (i === 1 && L / 2 / (V[1][0] - V[0][0]) > worst) { worst = L / 2 / (V[1][0] - V[0][0]); wi = 1; kind = 'start'; }
      if (i === V.length - 2 && L / 2 / (V[i + 1][0] - V[i][0]) > worst) { worst = L / 2 / (V[i + 1][0] - V[i][0]); wi = i; kind = 'end'; }
      if (i < V.length - 2) { const r = (L / 2 + Lof(i + 1) / 2) / (V[i + 1][0] - V[i][0]); if (r > worst) { worst = r; wi = i; kind = 'pair'; } }
    }
    if (wi < 0) break;
    if (kind !== 'pair') { V.splice(wi, 1); continue; }
    // gabung PVI wi & wi+1 di perpotongan tangen V[wi-1]→V[wi] dan V[wi+1]→V[wi+2]
    const a = V[wi - 1], b = V[wi], c = V[wi + 1], d = V[wi + 2], g1 = gr(a, b), g2 = gr(c, d);
    let ok = false;
    if (Math.abs(g1 - g2) > 1e-6) {
      const s = (d[1] - g2 * d[0] - (a[1] - g1 * a[0])) / (g1 - g2);
      if (s > a[0] + 1e-3 && s < d[0] - 1e-3) { V.splice(wi, 2, [s, a[1] + g1 * (s - a[0])]); ok = true; }
    }
    if (!ok) V.splice(Math.abs(Aof(wi)) <= Math.abs(Aof(wi + 1)) ? wi : wi + 1, 1);
  }
  return V;
}
// periksa lengkung vertikal profil hasil: jumlah PVI yang lengkungnya harus dipendekkan (K tidak terpenuhi)
export function checkVerticalK(VPI, K, Lmin = 10) {
  let bad = 0, worst = Infinity; const gr = (a, b) => (b[1] - a[1]) / Math.max(1e-9, b[0] - a[0]);
  const L = VPI.map((p, i) => { if (i === 0 || i === VPI.length - 1) return 0; const A = (gr(VPI[i], VPI[i + 1]) - gr(VPI[i - 1], VPI[i])) * 100; return Math.max(Lmin, (A < 0 ? K.crest : K.sag) * Math.abs(A)); });
  for (let i = 1; i < VPI.length - 1; i++) { const room = Math.min(VPI[i][0] - VPI[i - 1][0] - (i > 1 ? L[i - 1] / 2 : 0), VPI[i + 1][0] - VPI[i][0] - (i < VPI.length - 2 ? L[i + 1] / 2 : 0)); if (L[i] / 2 > room + 1e-6) { bad++; worst = Math.min(worst, room / (L[i] / 2)); } }
  return { bad, n: VPI.length - 2, worst: isFinite(worst) ? worst : 1 };
}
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
  // full bench (praktik jalan hutan / tambang, mis. Softree, FS Road Handbook): bila tanah turun ke luar lebih curam dari
  // o.fullBench (mis. 0,55 = 55 %), tepi jalan di sisi itu TIDAK boleh di atas tanah (timbunan di lereng curam tidak
  // bertemu tanah / longsor) → penalti besar, jalan dipotong masuk ke tanah asli
  // diukur di engsel luar = tepi + o.fbEdge (kaki tanggul / parit), bukan hanya tepi perkerasan
  const fbT = o.fullBench > 0 ? o.fullBench : null, wFA = o.wFillAt || null, fbE = Math.max(0, o.fbEdge ?? 0);
  const side = (d, g, eh, go) => {
    if (fbT != null && g < -fbT) {
      const f1 = d - g * (b + fbE);
      if (f1 > -0.2) { const r = sideBase(d, g, eh, go); r[2] += (Math.max(0, f1) + 0.2) * (b + maxD) * pen; return r; }
    }
    return sideBase(d, g, eh, go);
  };
  const sideBase = (d, g, eh, go) => {
    let cu = 0, fi = 0;
    // badan jalan 0..b: f(u) = d − g·u
    const f0 = d, f1 = d - g * b;
    if (f0 >= 0 && f1 >= 0) fi += (f0 + f1) / 2 * b; else if (f0 <= 0 && f1 <= 0) cu += -(f0 + f1) / 2 * b;
    else { const u0 = d / g; if (f0 > 0) { fi += f0 * u0 / 2; cu += -f1 * (b - u0) / 2; } else { cu += -f0 * u0 / 2; fi += f1 * (b - u0) / 2; } }
    let px = 0;   // penalti (tidak dihitung sebagai volume, tidak ikut bobot seimbang)
    // lereng curam: timbunan di zona engsel (tepi + tanggul) yang tidak akan bertemu tanah (tanah di luar engsel turun lebih
    // curam dari lereng timbunan) → penalti besar, profil memilih jalan masuk penuh ke bukit (full bench cut)
    if (eh != null) { const fh = d - eh, k = tF + go; if (fh > -0.3 && k <= 0.02) { const a = (Math.max(0, fh) + 0.3 + 0.5) * maxD; fi += Math.max(0, fh) * maxD / 2; px += a * pen; return [cu, fi, px]; } }
    if (f1 > 0) { const k = tF + g; let x = k > 1e-6 ? f1 / k : Infinity; if (x > maxD) { const a = (f1 + (f1 - k * maxD)) / 2 * maxD; fi += a; px += a * pen; } else fi += f1 * x / 2; }
    else if (f1 < 0) { const k = tC - g; let x = k > 1e-6 ? -f1 / k : Infinity; if (x > maxD) { const a = (-f1) * maxD; cu += a; px += a * pen; } else cu += -f1 * x / 2; }
    return [cu, fi, px];
  };
  let curI = 0;
  const cf = xs ? (d) => { const X = xs[curI], l = side(d, X[0], X.e?.[0], X.k?.[0]), r = side(d, X[1], X.e?.[1], X.k?.[1]); return [l[0] + r[0], l[1] + r[1], l[2] + r[2]]; } : (d) => (d < 0 ? [W * -d + d * d / tC, 0, 0] : [0, W * d + d * d / tF, 0]);
  const area = (d) => { const v = cf(d); return wC * v[0] + wF * (wFA ? wFA[curI] ?? 1 : 1) * v[1] + v[2]; };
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
  // out.A[i] = [luas galian, luas timbunan] (m², tanpa penalti); out.fb = stasiun full bench yang tetap timbunan
  let vc = 0, vf = 0; out.A = []; out.fb = [];
  for (let i = 0; i < n; i++) {
    curI = i; const ds = ((S[Math.min(n - 1, i + 1)] - S[Math.max(0, i - 1)]) / 2), v = cf(out[i] - zg[i]); vc += v[0] * ds; vf += v[1] * ds; out.A.push([v[0], v[1]]);
    if (fbT != null && xs && xs[i]) { const d = out[i] - zg[i]; if ([0, 1].some(sd => xs[i][sd] < -fbT && d - xs[i][sd] * (b + fbE) > 0.05)) out.fb.push(i); }
  }
  out.cut = vc; out.fill = vf;
  return out;
}

// ALOKASI GALIAN → TIMBUNAN TERDEKAT (timbunan hanya dari galian jalan): pasangan stasiun galian–timbunan diurutkan dari
// jarak terpendek (penampang yang sama dulu = jarak 0), volume dipindah sampai habis; jarak > dmax tidak dipakai.
// S: stasiun, cutV / fillV: volume per stasiun (m³ bank / m³ padat), swell: m³ padat per m³ bank galian
// → { moves: [{ from, to, v (padat), d }], borrow[] (timbunan tanpa sumber), waste[] (galian sisa, bank), avgD, used }
export function allocateNearest(S, cutV, fillV, o = {}) {
  const n = S.length, sw = o.swell ?? 1, dmax = o.dmax ?? 250;
  const av = cutV.map(v => Math.max(0, v) * sw), nd = fillV.map(v => Math.max(0, v));
  const pairs = [];
  for (let i = 0; i < n; i++) if (av[i] > 1e-9) for (let j = 0; j < n; j++) if (nd[j] > 1e-9) { const d = Math.abs(S[i] - S[j]); if (d <= dmax + 1e-9) pairs.push([d, i, j]); }
  pairs.sort((a, b) => a[0] - b[0]);
  const moves = []; let used = 0, dv = 0;
  for (const [d, i, j] of pairs) { const v = Math.min(av[i], nd[j]); if (v <= 1e-9) continue; av[i] -= v; nd[j] -= v; used += v; dv += v * d; moves.push({ from: i, to: j, v, d }); }
  return { moves, borrow: nd, waste: av.map(v => v / sw), used, avgD: used > 0 ? dv / used : 0, borrowTot: nd.reduce((a, b) => a + b, 0), wasteTot: av.reduce((a, b) => a + b, 0) / sw };
}
// PROFIL "UTAMAKAN TANAH ASLI" (cut-first): optimasi galian / timbunan dengan
//   • full bench di lereng samping curam (≥ o.fullBench, default 55 %): jalan dipotong ke tanah asli, bukan timbunan;
//   • timbunan lebih mahal dari galian (wFill 2), dan
//   • timbunan HANYA dari galian jalan terdekat (≤ dmax m): stasiun timbunan yang tidak punya sumber galian (borrow) dinaikkan
//     bobot timbunannya di sekitarnya, lalu dioptimasi ulang — sampai borrow ≈ 0 atau iterasi habis.
// → Z (array) + Z.alloc (allocateNearest), Z.iter, Z.fb (stasiun full bench yang tetap timbunan, mis. grade terkunci)
export function cutFirstProfile(S, zg, opt = {}, o = {}) {
  const n = S.length, sw = o.swell ?? 1.2, dmax = o.dmax ?? 250, iters = o.iters ?? 6;
  const base = { wFill: 2, fullBench: 0.55, ...opt };
  const wFA = new Array(n).fill(1);
  const vols = (Z) => { const cv = [], fv = []; for (let i = 0; i < n; i++) { const ds = (S[Math.min(n - 1, i + 1)] - S[Math.max(0, i - 1)]) / 2; cv.push(Z.A[i][0] * ds); fv.push(Z.A[i][1] * ds); } return [cv, fv]; };
  let best = null, it = 0;
  for (; it < iters; it++) {
    const Z = optimizeProfile(S, zg, { ...base, wFillAt: wFA.slice() });
    if (!Z) break;
    const [cv, fv] = vols(Z), al = allocateNearest(S, cv, fv, { swell: sw, dmax });
    Z.alloc = al; Z.iter = it + 1;
    if (!best || al.borrowTot < best.alloc.borrowTot - 1e-6) best = Z;
    if (al.borrowTot <= Math.max(1, 0.01 * Z.fill)) break;
    // naikkan bobot timbunan di sekitar stasiun tanpa sumber (lebar ± dmax / 2) → profil turun ke tanah asli di sana
    let any = false;
    for (let j = 0; j < n; j++) if (al.borrow[j] > 0.5) { any = true; for (let k = 0; k < n; k++) if (Math.abs(S[k] - S[j]) <= dmax / 2) wFA[k] = Math.min(200, wFA[k] * 3); }
    if (!any) break;
  }
  if (best) best.iters = it + 1;
  return best;
}

// GESER JALAN KE ARAH BUKIT di tebing curam (praktik full bench: jalan dipotong masuk ke lereng, bukan ditimbun di atas
// tebing). Di stasiun yang tepi luarnya (tepi + o.edge, mis. kaki tanggul) masih di atas tanah pada sisi yang turun lebih
// curam dari o.slope (default 0,55) dan sisi seberangnya naik, as digeser tegak lurus ke arah bukit sejauh yang dibutuhkan
// agar tepi luar itu ≥ 0,2 m di bawah tanah (maks o.maxShift). Geseran dilebarkan (±o.taper/2) lalu dirata-rata (±o.taper)
// agar alinemen tetap mulus; ujung awal / akhir tetap. → { P: [[x, y, sLama]], S, off, n (stasiun digeser), max, partial }
export function hillShift(AL, prof, zAt, o = {}) {
  const W = o.W ?? 20, b = W / 2 + (o.edge ?? 0), maxS = Math.max(0, o.maxShift ?? W), step = o.step ?? 5, thr = o.slope ?? 0.55, Lw = o.taper ?? 60;
  const S = [], raw = [], N = [];
  for (let s = 0; ; s = Math.min(AL.length, s + step)) { S.push(s); if (s >= AL.length) break; }
  let partial = 0;
  for (const s of S) {
    const a = alignAt(AL, s), nx = -Math.sin(a.h), ny = Math.cos(a.h), Z = prof(s), at = (u) => zAt(a.x + nx * u, a.y + ny * u);
    N.push([a.x, a.y, nx, ny]);
    let best = 0;
    for (const sd of [1, -1]) {
      const ze = at(sd * b), zo = at(sd * (b + 15)), zu = at(-sd * b);
      if (ze == null || zo == null || zu == null) continue;
      if (Z - ze <= 0.3 || (zo - ze) / 15 > -thr || zu <= ze + 0.1 * b) continue;      // bukan timbunan di tebing curam / seberang tidak naik (bukan bukit)
      let need = null;
      for (let u = 1; u <= maxS + 1e-9; u += 1) { const z2 = at(sd * (b - u)); if (z2 == null) break; if (z2 >= Z + 0.2) { need = u; break; } }
      if (need == null) { need = maxS; partial++; }
      if (need > Math.abs(best)) best = -sd * need;
    }
    raw.push(best);
  }
  const n = S.length, hw = Math.max(1, Math.round(Lw / 2 / step)), dil = raw.slice();
  // lebarkan (nilai absolut terbesar di jendela, tanda ikut) → lalu rata-rata bergerak → geseran halus
  for (let i = 0; i < n; i++) { let v = raw[i]; for (let j = Math.max(0, i - 2 * hw); j <= Math.min(n - 1, i + 2 * hw); j++) if (Math.abs(raw[j]) > Math.abs(v)) v = raw[j]; dil[i] = v; }
  // (lebar lebarkan 2× jendela rata-rata → di stasiun yang butuh, hasil rata-rata ≥ kebutuhannya)
  const off = new Array(n).fill(0);
  for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - hw); j <= Math.min(n - 1, i + hw); j++) { sum += dil[j]; c++; } off[i] = sum / c; }
  // ujung tetap: geseran diredam ke 0 dalam taper meter dari ujung
  for (let i = 0; i < n; i++) { const d = Math.min(S[i], AL.length - S[i]), t = Math.min(1, d / Math.max(1, Lw)); off[i] *= t * t * (3 - 2 * t); }
  const P = S.map((s, i) => [N[i][0] + N[i][2] * off[i], N[i][1] + N[i][3] * off[i], s]);
  let cnt = 0, mx = 0; raw.forEach(v => { if (v) cnt++; }); off.forEach(v => { mx = Math.max(mx, Math.abs(v)); });
  return { P, S, off, raw, n: cnt, max: mx, partial };
}

// kemiringan melintang tanah di tiap stasiun (naik ke luar, per m) dari sampel di tepi jalan + 25 m
// [gL, gR, eL, eR]: g = kemiringan rata-rata as → tepi + 25 m; e = beda tinggi tanah di zona engsel (tepi + 4 m: tanggul /
// parit) terhadap tanah di as, dan k = kemiringan tanah di luar engsel (engsel → engsel + 25 m) — dipakai menilai apakah lereng
// timbunan / galian bisa bertemu tanah
export function crossSlopes(AL, S, zAt, W) {
  const b = W / 2 + 25, bh = W / 2 + 4, bo = bh + 25;
  return S.map(s => {
    const a = alignAt(AL, s), nx = -Math.sin(a.h), ny = Math.cos(a.h), z0 = zAt(a.x, a.y);
    if (z0 == null) return [0, 0];
    const at = (d) => zAt(a.x + nx * d, a.y + ny * d);
    const zl = at(b), zr = at(-b), hl = at(bh), hr = at(-bh), ol = at(bo), or = at(-bo);
    const r = [zl == null ? 0 : (zl - z0) / b, zr == null ? 0 : (zr - z0) / b];
    r.e = [hl == null ? r[0] * bh : hl - z0, hr == null ? r[1] * bh : hr - z0];
    r.k = [hl == null || ol == null ? r[0] : (ol - hl) / 25, hr == null || or == null ? r[1] : (or - hr) / 25];
    return r;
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
// lereng samping; HANYA bila diizinkan pengguna (o.fallback = true, "perbaikan otomatis") ada cadangan bila lereng berjenjang tidak bertemu tanah dalam maxD (tanah lebih curam dari lereng
// keseluruhan): (1) lereng menerus tanpa berm pada sudut batter tercuram, (2) dinding penahan / lereng batu curam (wallA°)
// dari engsel sampai tanah. Hasil: fb = 'flat' | 'wall', ext = kemiringan ruas terakhir (dz/du ke luar)
// spesifikasi jenjang elevasi tetap: ref + n·H; taper = tinggi lereng pertama saat berm pertama mencapai lebar penuh
// (0 = cara lama: lereng pertama minimal minH, berm muncul/hilang mendadak)
function levSpec(cfg) {
  if (!cfg || !cfg.lev || !(+cfg.lev.H > 0)) return null;
  const H = +cfg.lev.H, taper = clamp(+cfg.lev.taper || 0, 0, H);
  return { ref: +cfg.lev.ref || 0, H, taper, minH: taper > 0 ? 0 : Math.max(0, cfg.lev.minH ?? Math.min(1, H / 4)) };
}
const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function sideSlope(start, side, cfgCut, cfgFill, gz, maxD, force, o = {}) {
  if (o.forceWall) {   // diseragamkan dengan tetangga (lihat buildCorridor): langsung dinding penahan
    const r0 = sideSlope0(start, side, cfgCut, cfgFill, gz, maxD, force, o.minRun), aw = r0.cut ? (o.wallCut ?? 0) : (o.wallFill ?? 70);
    if (aw > 0 && r0.pts.length) { const c = { a: aw }, q = sideSlope0(start, side, c, c, gz, maxD, r0.cut, o.minRun); if (!q.miss) { q.fb = 'wall'; q.cfgUsed = c; q.ext = (r0.cut ? 1 : -1) * Math.tan(clamp(aw, 1, 89.9) * D2R); return q; } }
  }
  const r = sideSlope0(start, side, cfgCut, cfgFill, gz, maxD, force, o.minRun, o.rock);
  const cfg = r.cut ? cfgCut : cfgFill, sg = r.cut ? 1 : -1;
  // B. LERENG BERSYARAT KEDALAMAN (Civil 3D "conditional cut / fill", Trimble "slope by depth"): aturan { d, a } urut dari
  // yang terdangkal — bila lereng tunggal a° sudah bertemu tanah dalam tinggi ≤ d, pakai itu (mis. timbunan ≤ 1,5 m 4:1,
  // galian dangkal tanpa jenjang); selain itu templat biasa (berjenjang / batuan)
  const DR = (cfg.depth || []).filter(q => +q.d > 0 && +q.a > 0).sort((a, b) => a.d - b.d);
  for (const q0 of DR) {
    const c = { a: clamp(+q0.a, 1, 89.9) }, q = sideSlope0(start, side, c, c, gz, maxD, r.cut, o.minRun), e = q.pts[q.pts.length - 1];
    if (!q.miss && e && Math.abs(e.z - start.z) <= +q0.d + 1e-6) { q.cfgUsed = c; q.ext = sg * Math.tan(c.a * D2R); q.depth = +q0.d; return q; }
  }
  const rows = cfg.rows && cfg.rows.length ? cfg.rows : null;
  r.ext = rows ? null : sg * Math.tan(clamp(+cfg.a || (r.cut ? 60 : 37), 1, 89.9) * D2R);
  // timbunan yang memang bertemu tanah tetapi sangat tinggi (tanah hampir sejajar lereng keseluruhan → daylight sangat jauh
  // dan melompat-lompat antar stasiun) diperlakukan seperti tidak bertemu tanah
  const eR = r.pts[r.pts.length - 1], tooHigh = !!o.fallback && !r.miss && !r.cut && (o.fillMaxH ?? 30) > 0 && eR && start.z - eR.z > (o.fillMaxH ?? 30);
  if ((!r.miss && !tooHigh) || !o.fallback || !r.pts.length) return r;
  const aMax = rows ? Math.max(...rows.map(q => +q.a || 45)) : +cfg.a || (r.cut ? 60 : 37);
  const tries = [];
  if (rows) tries.push(['flat', aMax]);
  const aw = r.cut ? (o.wallCut ?? 0) : (o.wallFill ?? 70);
  if (aw > aMax + 1) tries.push(['wall', aw]);
  // lereng menerus tanpa berm hanya dipakai bila tingginya wajar (≤ 2 tinggi jenjang); timbunan menerus yang jauh lebih
  // tinggi (tanah hampir sejajar lereng) diganti dinding penahan yang pendek
  let hMax = o.flatMaxH ?? 2 * (rows ? (+rows[0].h > 0 ? +rows[0].h : 10) : 10); if (!r.cut && (o.fillMaxH ?? 30) > 0) hMax = Math.min(hMax, o.fillMaxH ?? 30);
  for (const [fb, a] of tries) {
    const c = { a }, q = sideSlope0(start, side, c, c, gz, maxD, r.cut, o.minRun);
    const e = q.pts[q.pts.length - 1];
    if (!q.miss && fb === 'flat' && e && Math.abs(e.z - start.z) > hMax) continue;
    if (!q.miss) { q.fb = fb; q.cfgUsed = c; q.ext = sg * Math.tan(clamp(a, 1, 89.9) * D2R); return q; }
  }
  return r;
}
function sideSlope0(start, side, cfgCut, cfgFill, gz, maxD, force, minRun0, rock) {
  // start: { u, z } titik engsel (hinge); side: −1 kiri, +1 kanan; gz(u) tanah
  const z0g = gz(start.u); if (z0g == null) return { pts: [], miss: true, cut: false, edge: true };
  // galian / timbunan ditentukan dari tanah sedikit di luar engsel (bukan tepat di engsel) agar tidak berkedip pada tonjolan kecil
  const zpr = gz(start.u + side * 2), cut = force != null ? !!force : (zpr ?? z0g) >= start.z, cfg = cut ? cfgCut : cfgFill, sg = cut ? 1 : -1;
  const rows = cfg.rows && cfg.rows.length ? cfg.rows : [{ h: Infinity, a: cfg.a ?? (cut ? 60 : 37), w: 0 }];
  const pts = []; let u = start.u, z = start.z, k = 0, total = 0;
  const f = (uu, zz) => { const g = gz(uu); return g == null ? null : zz - g; };   // desain − tanah
  const step = 0.5, minRun = minRun0 ?? 3;
  // tanda "sisi galian/timbunan": desain di bawah tanah (galian) → f < 0; di atas (timbunan) → f > 0
  const dir = cut ? -1 : 1;
  const findCross = (u0, z0, du, dzdu, len) => {
    // cari t ∈ (0, len] di mana desain memotong tanah: desain(u0 + side·t) = z0 + dzdu·t. Tonjolan / cekungan sempit
    // (< minRun m) yang hanya menyentuh lereng sebentar lalu lereng kembali ke sisi semula diabaikan → daylight tidak berkedip
    let tp = 0, fp = f(u0, z0); if (fp == null) return { miss: true };
    for (let t = Math.min(step, len); ; t = Math.min(len, t + step)) {
      const fc = f(u0 + side * t, z0 + dzdu * t); if (fc == null) return { miss: true, t: tp };
      if ((fp <= 0) !== (fc <= 0) || Math.abs(fc) < 1e-9) {
        let a = tp, b = t, fa = fp; for (let it = 0; it < 40; it++) { const m = (a + b) / 2, fm = f(u0 + side * m, z0 + dzdu * m); if (fm == null) break; if ((fa <= 0) === (fm <= 0)) { a = m; fa = fm; } else b = m; }
        const tc = (a + b) / 2;
        // cek apakah lereng (diperpanjang) kembali ke sisi semula dalam minRun → abaikan
        let back = false;
        for (let q = 1; q <= minRun; q++) { const fq = f(u0 + side * (tc + q), z0 + dzdu * (tc + q)); if (fq == null) break; if (Math.sign(fq) === Math.sign(fp) && Math.abs(fq) > 0.05) { back = true; break; } }
        if (!back || tc < 1e-6) return { t: tc };
      }
      tp = t; fp = fc; if (t >= len - 1e-12) return null;
    }
  };
  void dir;
  // mode elevasi tetap (jenjang datar): crest / toe tepat di ref + n·H di semua stasiun; lereng pertama dari tepi jalan
  // setinggi sisa ke elevasi jenjang terdekat (min minH), sudut & berm tetap dari baris jenjang
  const lev = cfg.rows && cfg.rows.length ? levSpec(cfg) : null;
  // elevasi jenjang berikutnya dari zz; setelah lereng pertama (k > 0) selalu elevasi berikutnya yang benar-benar lain
  const nextLevel = (zz, kk = 0) => {
    const mh = kk > 0 ? Math.max(lev.minH, 1e-6) : lev.minH;
    if (cut) { let L = lev.ref + lev.H * Math.ceil((zz - lev.ref) / lev.H - 1e-9); if (L - zz < mh - 1e-9) L += lev.H; return L; }
    let L = lev.ref + lev.H * Math.floor((zz - lev.ref) / lev.H + 1e-9); if (zz - L < mh - 1e-9) L -= lev.H; return L;
  };   // (lev.minH = 0 bila berm meruncing aktif)
  const tag = (L) => '@' + (+L.toFixed(3));
  // B. DTM BATUAN (galian): di bawah permukaan batuan pakai baris lereng batuan; di batas batuan titik CREST (rock: 1) + berm
  // batas (opsional, wC) lalu baris lereng tanah mulai dari baris pertama. Tidak untuk jenjang elevasi tetap.
  const RK = rockSpec(rock, cut, lev), rowsR = RK && RK.rows;
  let inRock = !!RK && RK.below(start.u + side * 0.3, start.z), k0 = 0;
  // engsel sudah di sisi lain tanah (mis. galian dipilih tapi engsel di atas tanah) → daylight tepat di engsel
  { const f0 = start.z - z0g; if ((cut && f0 > 1e-9) || (!cut && f0 < -1e-9)) return { pts: [{ code: 'DAY', u: start.u, z: start.z }], miss: false, cut }; }
  while (k < 200) {
    if (inRock && !RK.below(u + side * 0.3, z)) { inRock = false; k0 = k; }
    const r = inRock ? rowsR[Math.min(k - k0, rowsR.length - 1)] : rows[Math.min(k - k0, rows.length - 1)];
    const lv = lev ? nextLevel(z, k) : null;
    const a = clamp(+r.a || 45, 1, 89.9), tanA = Math.tan(a * D2R), h = lev ? Math.abs(lv - z) : +r.h > 0 ? +r.h : Infinity, w0 = Math.max(0, +r.w || 0);
    // jenjang elevasi tetap: berm pertama meruncing dari 0 (tepat di tepi jalan saat jalan memotong elevasi jenjang) ke
    // lebar penuh setelah lereng pertama setinggi lev.taper → garis jenjang menyatu ke tepi jalan, tanpa lompatan / patahan
    const w = lev && lev.taper > 0 && k === 0 ? w0 * smooth01(h / lev.taper) : w0;
    const run = isFinite(h) ? h / tanA : Math.max(0, maxD - total);
    const x = findCross(u, z, side, sg * tanA, Math.max(1e-6, Math.min(run, maxD - total)));
    if (inRock) {   // muka batuan memotong permukaan batuan sebelum tanah → titik batas batuan
      const lim = x ? (x.t ?? 0) : Math.min(run, maxD - total), tr = RK.cross(u, z, side, tanA, lim);
      if (tr != null) {
        u += side * tr; z += tanA * tr; total += tr; pts.push({ code: 'CREST' + (k + 1), u, z, rock: 1 });
        if (RK.wC > 0) {
          const y = findCross(u, z, side, 0, Math.min(RK.wC, maxD - total));
          if (y && y.miss) return { pts: [...pts, { code: 'DAY', u: u + side * (y.t || 0), z }], miss: true, cut, edge: true };
          if (y) { pts.push({ code: 'DAY', u: u + side * y.t, z }); return { pts, miss: false, cut }; }
          u += side * RK.wC; total += RK.wC; pts.push({ code: 'TOE' + (k + 2), u, z });
        }
        inRock = false; k++; k0 = k; continue;
      }
    }
    if (x && x.miss) return { pts: [...pts, { code: 'DAY', u: u + side * (x.t || 0), z: z + sg * tanA * (x.t || 0) }], miss: true, cut, edge: true };
    if (x) { pts.push({ code: 'DAY', u: u + side * x.t, z: z + sg * tanA * x.t }); return { pts, miss: false, cut }; }
    // batter penuh
    if (!isFinite(h) || total + run >= maxD - 1e-9) { pts.push({ code: 'DAY', u: u + side * Math.min(run, maxD - total), z: z + sg * tanA * Math.min(run, maxD - total) }); return { pts, miss: true, cut }; }
    u += side * run; z = lev ? lv : z + sg * h; total += run;
    pts.push({ code: (cut ? 'CREST' : 'TOE') + (lev ? tag(lv) : k + 1), u, z });
    if (w0 > 0 && lev && lev.taper > 0 && w < 1e-6) pts.push({ code: (cut ? 'TOE' : 'CREST') + tag(lv), u, z });   // berm selebar 0 (ujung runcing)
    else if (w > 0) {
      const y = findCross(u, z, side, 0, Math.min(w, maxD - total));
      if (y && y.miss) return { pts: [...pts, { code: 'DAY', u: u + side * (y.t || 0), z }], miss: true, cut, edge: true };
      if (y) { pts.push({ code: 'DAY', u: u + side * y.t, z }); return { pts, miss: false, cut }; }
      u += side * w; total += w;
      pts.push({ code: (cut ? 'TOE' : 'CREST') + (lev ? tag(lv) : k + 2), u, z });
      if (total >= maxD - 1e-9) return { pts, miss: true, cut };
    }
    k++;
  }
  return { pts, miss: true, cut };
}
// permukaan batuan sepanjang penampang: rock = { gz(u) → z batuan, cfg (baris lereng batuan / { a }), wC (berm batas) }
function rockSpec(rock, cut, lev) {
  if (!rock || !cut || lev || !rock.gz || !rock.cfg) return null;
  const c = rock.cfg, rows = c.rows && c.rows.length ? c.rows : [{ h: Infinity, a: c.a ?? 70, w: 0 }];
  const below = (u, z) => { const g = rock.gz(u); return g != null && g > z + 1e-6; };
  // t ∈ (0, lim] tempat muka (naik tanA per m) menembus permukaan batuan
  const cross = (u0, z0, side, tanA, lim) => {
    const f = (t) => { const g = rock.gz(u0 + side * t); return g == null ? null : z0 + tanA * t - g; };
    let tp = 0, fp = f(0); if (fp == null || !(lim > 0)) return null;
    for (let t = Math.min(0.5, lim); ; t = Math.min(lim, t + 0.5)) {
      const fc = f(t); if (fc == null) return null;
      if (fp < 0 && fc >= 0) { let a = tp, b = t; for (let it = 0; it < 40; it++) { const m = (a + b) / 2, fm = f(m); if (fm == null || fm < 0) a = m; else b = m; } return (a + b) / 2; }
      tp = t; fp = fc; if (t >= lim - 1e-12) return null;
    }
  };
  return { rows, wC: Math.max(0, +rock.wC || 0), below, cross };
}
// templat lereng "maya" (tanpa melihat tanah) dari engsel sampai maxD: posisi crest / toe di luar daylight, dipakai untuk
// mencari titik tepat garis jenjang keluar / masuk tanah di antara dua stasiun (ujung garis rapi, tanpa gerigi)
function slopeTemplate(start, side, cfg, cut, maxD, rock) {
  const lev = levSpec(cfg), RK = rockSpec(rock, cut, lev && cfg.rows && cfg.rows.length ? lev : null);
  const rows0 = cfg.rows && cfg.rows.length ? cfg.rows : null; if (!rows0 && !RK) return [];
  const rows = rows0 || [{ h: Infinity, a: cfg.a ?? (cut ? 60 : 37), w: 0 }];
  const sg = cut ? 1 : -1, out = []; let u = start.u, z = start.z, total = 0, inRock = !!RK && RK.below(start.u + side * 0.3, start.z), k0 = 0;
  const nextLevel = (zz, kk = 0) => { const mh = kk > 0 ? Math.max(lev.minH, 1e-6) : lev.minH; if (cut) { let L = lev.ref + lev.H * Math.ceil((zz - lev.ref) / lev.H - 1e-9); if (L - zz < mh - 1e-9) L += lev.H; return L; } let L = lev.ref + lev.H * Math.floor((zz - lev.ref) / lev.H + 1e-9); if (zz - L < mh - 1e-9) L -= lev.H; return L; };
  for (let k = 0; k < 200 && total < maxD; k++) {
    if (inRock && !RK.below(u + side * 0.3, z)) { inRock = false; k0 = k; }
    const r = inRock ? RK.rows[Math.min(k - k0, RK.rows.length - 1)] : rows[Math.min(k - k0, rows.length - 1)], lv = lev ? nextLevel(z, k) : null;
    const tanA = Math.tan(clamp(+r.a || 45, 1, 89.9) * D2R), h = lev ? Math.abs(lv - z) : +r.h > 0 ? +r.h : Infinity, w0 = Math.max(0, +r.w || 0);
    const w = lev && lev.taper > 0 && k === 0 ? w0 * smooth01(h / lev.taper) : w0;
    if (inRock) {
      const tr = RK.cross(u, z, side, tanA, Math.min(isFinite(h) ? h / tanA : Infinity, maxD - total));
      if (tr != null) { u += side * tr; z += tanA * tr; total += tr; out.push({ code: 'CREST' + (k + 1), u, z, rock: 1 }); if (RK.wC > 0) { u += side * RK.wC; total += RK.wC; out.push({ code: 'TOE' + (k + 2), u, z }); } inRock = false; k0 = k + 1; continue; }
    }
    if (!isFinite(h)) break;
    const run = h / tanA; u += side * run; z = lev ? lv : z + sg * h; total += run;
    out.push({ code: (cut ? 'CREST' : 'TOE') + (lev ? '@' + (+lv.toFixed(3)) : k + 1), u, z });
    if (w > 0 || (w0 > 0 && lev && lev.taper > 0)) { u += side * w; total += w; out.push({ code: (cut ? 'TOE' : 'CREST') + (lev ? '@' + (+lv.toFixed(3)) : k + 2), u, z }); }
  }
  return out;
}
// GEOMETRI TANGGUL PENGAMAN (trapesium): tinggi H, lebar atas top (0 = segitiga), lalu lebar bawah base ATAU sudut sisi a (°).
// Kedua sisi sama miring: base = top + 2·H / tan a. Base yang tidak lebih besar dari top tidak dipakai (bad = true, ikut sudut).
// → { H, top, base, run (jarak datar satu sisi), m (run / H), a (°), bad }
export function bundGeom(H, o = {}) {
  H = Math.max(0, +H || 0); const top = Math.max(0, +o.top || 0);
  let run, bad = false;
  const hasBase = o.base !== '' && o.base != null && isFinite(+o.base);
  if (hasBase && +o.base > top + 1e-6) run = (+o.base - top) / 2;
  else { if (hasBase) bad = true; const a = clamp(+o.a || 33.69, 5, 85); run = H / Math.tan(a * D2R); }
  return { H, top, base: top + 2 * run, run, m: H > 0 ? run / H : 1.5, a: H > 0 ? Math.atan2(H, run) / D2R : +o.a || 33.69, bad };
}
// st: { x, y, h, z, gL, gR, wL, wR }; T: template { W, bund:'fill'|'both'|'none', bundH, bundM (datar/tegak sisi), bundTop (lebar atas), ditch:'cut'|'none', ditchD, ditchW (atas), ditchB (dasar), cut, fill, maxD }
export function buildSection(st, T, zAt) {
  const nx = -Math.sin(st.h), ny = Math.cos(st.h);                    // normal kiri
  const gz = (u) => zAt(st.x - nx * u, st.y - ny * u);                // u: + kanan, − kiri
  const half = T.W / 2, out = { L: [], R: [], missL: false, missR: false };
  const rz = T.rock && T.rock.zAt ? (u) => { const r = T.rock.zAt(st.x - nx * u, st.y - ny * u), g = gz(u); return r == null ? null : g == null ? r : Math.min(r, g); } : null;   // batuan tak pernah di atas tanah
  const rock = rz ? { gz: rz, cfg: T.rock.cut || { a: 70 }, wC: T.rock.wC } : null;
  for (const side of [-1, 1]) {
    const w = half + (side < 0 ? st.wL : st.wR), g = side < 0 ? st.gL : st.gR;
    const eop = { code: 'EOP', u: side * w, z: st.z + g * w };
    const pts = [eop];
    let hinge = { u: eop.u, z: eop.z };
    const zg = gz(eop.u), zp = gz(eop.u + side * 2);
    const fc = side < 0 ? st.forceL : st.forceR;   // status galian/timbunan dipaksa (perataan status antar stasiun)
    const isCut = fc != null ? !!fc : zg != null && (zp ?? zg) >= eop.z;
    if (T.bundH > 0 && ((!isCut && (T.bund === 'fill' || T.bund === 'both')) || (isCut && T.bund === 'both'))) {
      // tanggul: BUND = puncak sisi jalan, BUNDT = puncak sisi luar (hanya bila lebar atas > 0), BUNDO = kaki luar
      const b = T.bundH * (T.bundM || 1.5), tw = Math.max(0, +T.bundTop || 0);
      pts.push({ code: 'BUND', u: eop.u + side * b, z: eop.z + T.bundH });
      if (tw > 1e-3) pts.push({ code: 'BUNDT', u: eop.u + side * (b + tw), z: eop.z + T.bundH });
      pts.push({ code: 'BUNDO', u: eop.u + side * (2 * b + tw), z: eop.z });
      hinge = { u: eop.u + side * (2 * b + tw), z: eop.z };
    } else if (isCut && T.ditch === 'cut' && T.ditchD > 0) {
      // parit trapesium: lebar atas dw, lebar dasar db (0 = bentuk V), kedalaman ditchD
      const dw = Math.max(0.2, T.ditchW || 1.5), db = clamp(+T.ditchB || 0, 0, dw - 0.1), sl = (dw - db) / 2;
      if (db > 1e-6) pts.push({ code: 'DITCH', u: eop.u + side * sl, z: eop.z - T.ditchD }, { code: 'DITCHB', u: eop.u + side * (sl + db), z: eop.z - T.ditchD });
      else pts.push({ code: 'DITCH', u: eop.u + side * dw / 2, z: eop.z - T.ditchD });
      pts.push({ code: 'DITCHO', u: eop.u + side * dw, z: eop.z });
      hinge = { u: eop.u + side * dw, z: eop.z };
    }
    const sl = sideSlope(hinge, side, T.cut || { a: 60 }, T.fill || { a: 37 }, gz, T.maxD ?? 150, fc, { rock, fallback: T.fallback, wallFill: T.wallFill, wallCut: T.wallCut, fillMaxH: T.fillMaxH, minRun: side < 0 ? st.minRunL : st.minRunR, forceWall: side < 0 ? st.wallL : st.wallR });
    pts.push(...sl.pts);
    const tpl = sl.pts.length ? slopeTemplate(hinge, side, sl.cfgUsed || (sl.cut ? (T.cut || { a: 60 }) : (T.fill || { a: 37 })), sl.cut, T.maxD ?? 150, sl.cfgUsed ? null : rock) : [];
    const sd = side < 0 ? 'L' : 'R';
    out['dep' + sd] = sl.depth ?? null;
    out[sd] = pts; out['miss' + sd] = sl.miss; out['cut' + sd] = sl.cut; out['tpl' + sd] = tpl; out['ext' + sd] = sl.ext; out['fb' + sd] = sl.fb || null;
  }
  // polyline penampang kiri → kanan
  const line = [...out.L.slice().reverse(), { code: 'CL', u: 0, z: st.z }, ...out.R];
  const ar = sectionAreas(line, gz, { rz, sub: T.subDepth });
  return { line, cutA: ar.cutA, fillA: ar.fillA, rockA: ar.rockA, depL: out.depL, depR: out.depR, rz, sub: T.subDepth, missL: out.missL, missR: out.missR, cutL: out.cutL, cutR: out.cutR, tplL: out.tplL, tplR: out.tplR, extL: out.extL, extR: out.extR, fbL: out.fbL, fbR: out.fbR, nx, ny, gz, world: (p) => [st.x - nx * p.u, st.y - ny * p.u, p.z] };
}
// luas galian / timbunan (integrasi tanah vs desain di antara ujung penampang)
// o.rz(u): permukaan batuan → rockA = galian di bawah batuan; o.sub: tebal perkerasan total → di badan jalan (EOP kiri–kanan)
// galian / timbunan dihitung sampai DASAR perkerasan (subgrade)
export function sectionAreas(line, gz, o = {}) {
  let cutA = 0, fillA = 0, rockA = 0; const u0 = line[0].u, u1 = line[line.length - 1].u, du = Math.max(0.25, Math.min(1, (u1 - u0) / 200));
  const sub = Math.max(0, +o.sub || 0), eo = line.filter(p => p.code === 'EOP').map(p => p.u), eL = sub && eo.length ? Math.min(...eo) : 0, eR = sub && eo.length ? Math.max(...eo) : 0;
  const desAt0 = (u) => { for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; if (u <= b.u + 1e-12) { const t = b.u - a.u > 1e-12 ? (u - a.u) / (b.u - a.u) : 0; return a.z + (b.z - a.z) * clamp(t, 0, 1); } } return line[line.length - 1].z; };
  const desAt = sub ? (u) => desAt0(u) - (u >= eL - 1e-9 && u <= eR + 1e-9 ? sub : 0) : desAt0;
  for (let u = u0; u < u1 - 1e-9; u += du) { const um = Math.min(u1, u + du / 2), len = Math.min(du, u1 - u); const g = gz(um); if (g == null) continue; const dz = desAt(um), d = g - dz; if (d > 0) { cutA += d * len; if (o.rz) { const r = o.rz(um); if (r != null && r > dz) rockA += (Math.min(r, g) - dz) * len; } } else fillA -= d * len; }
  return { cutA, fillA, rockA };
}

// =====================================================================================================
// 6. KORIDOR: stasiun → penampang → feature line, volume, DTM
// =====================================================================================================
// src: { AL, zAt (tanah), profile (fungsi s→z), P (designParams), T (template), interval, mode (crown|left|right), superOn, widen }
export function buildCorridor(o) {
  const { AL, zAt, P } = o; const prof = o.profile;
  // C. LAPISAN PERKERASAN (jalan terbatu): T.pave = [{ name, t (tebal padat m), f (faktor lepas / padat) }] dari atas ke bawah;
  // permukaan desain = permukaan jadi, galian / timbunan dihitung sampai dasar perkerasan (subgrade) di badan jalan
  const PV = (o.T.pave || []).filter(q => +q.t > 0), T = PV.length ? { ...o.T, subDepth: PV.reduce((a, q) => a + +q.t, 0) } : o.T;
  const iv = Math.max(1, +o.interval || 5);
  const SC = superSchedule(AL, P, { superOn: o.superOn, widen: o.widen });
  // stasiun: interval + batas elemen + rapat di busur (1,5–5° per langkah, makin rapat untuk R kecil agar garis lereng di sisi luar tetap halus) + titik transisi superelevasi
  const set = new Set();
  for (let s = 0; s < AL.length; s += iv) set.add(+s.toFixed(4));
  set.add(+AL.length.toFixed(4));
  for (const e of AL.els) { set.add(+e.s0.toFixed(4)); set.add(+e.s1.toFixed(4)); if (e.t === 'A') { const step = clamp(iv / (e.R + 40), 1.5 * D2R, 5 * D2R), n = Math.ceil(Math.abs(e.da) / step); for (let k = 1; k < n; k++) set.add(+(e.s0 + e.len * k / n).toFixed(4)); } }
  for (const z of SC.list) for (const v of [z.fn, z.f0, z.fIn, z.fOut, z.g0, z.gn]) if (v > 0 && v < AL.length) set.add(+v.toFixed(4));
  // A. stasiun di geometri vertikal (Civil 3D "Frequency to Apply Assemblies"): PVC / PVT / puncak / lembah, dan lebih rapat
  // sepanjang lengkung vertikal (½ interval; aturan yang lebih rapat menang). Profil tanpa data geometri → puncak / lembah
  // dicari dari perubahan tanda grade (sampel 1 m, diperhalus dengan parabola)
  if (o.vStations !== false) {
    const add = (v) => { if (v > 0.05 && v < AL.length - 0.05) set.add(+v.toFixed(4)); };
    if (prof.vgeo) {
      for (const g of prof.vgeo) add(g.s);
      const vi = Math.max(1, o.vcInterval ?? iv / 2);
      for (const [a, b] of prof.vranges || []) { const n = Math.ceil((b - a) / vi); for (let k = 1; k < n; k++) add(a + (b - a) * k / n); }
    } else {
      let pg = null;
      for (let x = 1; x <= AL.length; x += 1) { const g = prof(x) - prof(x - 1); if (pg != null && Math.abs(g) > 1e-6 && Math.abs(pg) > 1e-6 && Math.sign(g) !== Math.sign(pg)) { const z0 = prof(x - 2 < 0 ? 0 : x - 2), z1 = prof(x - 1), z2 = prof(x), den = z0 - 2 * z1 + z2; add(Math.abs(den) > 1e-9 ? x - 1 + (z0 - z2) / (2 * den) : x - 1); } if (Math.abs(g) > 1e-6) pg = g; }
    }
  }
  const SS = [...set].sort((a, b) => a - b).filter((s, i, a) => i === 0 || s - a[i - 1] > 0.05);
  const stations = [];
  for (const s of SS) {
    const a = alignAt(AL, s), z = prof(s), sp = superAt(SC, s, o.mode || 'crown');
    const st = { s, x: a.x, y: a.y, h: a.h, k: a.k, z, gL: sp.gL, gR: sp.gR, wL: sp.wL, wR: sp.wR, e: sp.e, dir: sp.dir };
    const sec = buildSection(st, T, zAt);
    st.sec = sec; st.zg = zAt(a.x, a.y); stations.push(st);
  }
  // jenjang elevasi tetap: stasiun tambahan tepat di tempat tepi jalan (engsel) memotong elevasi jenjang → di sana berm
  // meruncing ke titik tepi jalan, garis jenjang berakhir TEPAT di tepi jalan (bukan menggantung di antara stasiun)
  const LV = [levSpec(T.cut), levSpec(T.fill)].filter(Boolean);
  if (LV.length && LV.some(l => l.taper > 0) && o.levelStations !== false) {
    const hingeZ = (st, sd) => { const L = st.sec.line, iC = L.findIndex(p => p.code === 'CL'), side = sd === 'L' ? L.slice(0, iC).reverse() : L.slice(iC + 1); let z = st.z; for (const p of side) { if (/^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)$/.test(p.code)) z = p.code === 'BUNDO' || p.code === 'DITCHO' || p.code === 'EOP' ? p.z : z; else break; } return z; };
    const mkSt = (s) => { const a = alignAt(AL, s), z = prof(s), sp = superAt(SC, s, o.mode || 'crown'); const st = { s, x: a.x, y: a.y, h: a.h, k: a.k, z, gL: sp.gL, gR: sp.gR, wL: sp.wL, wR: sp.wR, e: sp.e, dir: sp.dir, lvl: true }; st.sec = buildSection(st, T, zAt); st.zg = zAt(a.x, a.y); return st; };
    const extra = [];
    for (let i = 0; i + 1 < stations.length; i++) for (const sd of ['L', 'R']) {
      const A = stations[i], B = stations[i + 1], za = hingeZ(A, sd), zb = hingeZ(B, sd);
      for (const l of LV) { const lo = Math.min(za, zb), hi = Math.max(za, zb); for (let n = Math.ceil((lo - l.ref) / l.H); l.ref + n * l.H <= hi; n++) {
        const L = l.ref + n * l.H; if (Math.abs(zb - za) < 1e-9) continue; let t = (L - za) / (zb - za); if (t <= 1e-6 || t >= 1 - 1e-6) continue;
        // posisi tepat (tepi jalan = elevasi jenjang): beberapa langkah regula falsi di antara A dan B
        let s0 = A.s, s1 = B.s, f0 = za - L, f1 = zb - L, sx = A.s + (B.s - A.s) * t, st = null;
        for (let it = 0; it < 4; it++) { st = mkSt(sx); const fz = hingeZ(st, sd) - L; if (Math.abs(fz) < 1e-6) break; if ((fz < 0) === (f0 < 0)) { s0 = sx; f0 = fz; } else { s1 = sx; f1 = fz; } if (Math.abs(f1 - f0) < 1e-12) break; sx = s0 - f0 * (s1 - s0) / (f1 - f0); st = null; }
        if (!st) st = mkSt(sx);
        if (sx - A.s > 0.05 && B.s - sx > 0.05) extra.push(st);
      } }
    }
    extra.sort((a, b) => a.s - b.s);
    for (const st of extra) if (!stations.some(q => Math.abs(q.s - st.s) < 0.05)) stations.push(st);
    stations.sort((a, b) => a.s - b.s);
  }
  // ratakan status galian / timbunan: deretan pendek (≤ 2 stasiun / < 20 m) yang berbeda dari kedua tetangganya dipaksa
  // mengikuti tetangga → garis jenjang & parit / tanggul tidak berkedip
  if (o.smoothState !== false && stations.length > 4) for (const sd of ['L', 'R']) {
    const stt = stations.map(st => !!st.sec['cut' + sd]);
    for (let i = 1; i < stations.length - 1;) {
      if (stt[i] === stt[i - 1]) { i++; continue; }
      let j = i; while (j + 1 < stations.length && stt[j + 1] === stt[i]) j++;
      const len = stations[j].s - stations[i].s;
      if (j + 1 < stations.length && stt[j + 1] === stt[i - 1] && (j - i + 1 <= 2 || len < (o.stateMin ?? 30))) {
        for (let k = i; k <= j; k++) { const st = stations[k]; st['force' + sd] = stt[i - 1]; st.sec = buildSection(st, T, zAt); stt[k] = stt[i - 1]; }
      }
      i = j + 1;
    }
  }
  // A. stasiun di PERALIHAN galian ↔ timbunan per sisi (seperti Civil 3D "Adjacent to offset target start / end"): posisi tepat
  // tempat tepi jalan memotong tanah dicari dengan regula falsi, lalu dua stasiun ± o.transGap (0,1 m) dengan status masing-
  // masing → tanggul / parit mulai & berhenti tegas di sana, bukan miring sepanjang satu interval
  if (o.transStations !== false && stations.length > 2 && !(LV.length && o.levContour !== false)) {   // mode elevasi tetap: garis jenjang = kontur permukaan gabungan, tak perlu
    const gap = Math.max(0.02, o.transGap ?? 0.5), extra = [];
    const mk = (s, src) => { const a = alignAt(AL, s), z = prof(s), sp = superAt(SC, s, o.mode || 'crown'); const st = { s, x: a.x, y: a.y, h: a.h, k: a.k, z, gL: sp.gL, gR: sp.gR, wL: sp.wL, wR: sp.wR, e: sp.e, dir: sp.dir, trans: true }; if (src) { st.forceL = !!src.sec.cutL; st.forceR = !!src.sec.cutR; } st.sec = buildSection(st, T, zAt); st.zg = zAt(a.x, a.y); return st; };
    // selisih tanah di tepi (+2 m ke luar) terhadap tepi jalan: ≥ 0 → galian (aturan buildSection)
    const edgeF = (s, sd) => { const a = alignAt(AL, s), sp = superAt(SC, s, o.mode || 'crown'), side = sd === 'L' ? -1 : 1, w = T.W / 2 + (side < 0 ? sp.wL : sp.wR), g = side < 0 ? sp.gL : sp.gR, ez = prof(s) + g * w, nx = -Math.sin(a.h), ny = Math.cos(a.h);
      const gz = (u) => zAt(a.x - nx * u, a.y - ny * u), zg = gz(side * w), zp = gz(side * (w + 2)); return zg == null ? null : (zp ?? zg) - ez; };
    for (let i = 0; i + 1 < stations.length; i++) {
      const A = stations[i], B = stations[i + 1]; if (B.s - A.s < 5 * gap || A.lvl || B.lvl || Math.max(Math.abs(A.k || 0), Math.abs(B.k || 0)) > 1 / 60) continue;   // tikungan tajam sudah rapat (densifikasi busur)
      for (const sd of ['L', 'R']) {
        if (!!A.sec['cut' + sd] === !!B.sec['cut' + sd]) continue;
        let s0 = A.s, s1 = B.s, f0 = edgeF(s0, sd), f1 = edgeF(s1, sd), sx = (A.s + B.s) / 2;
        if (f0 != null && f1 != null && (f0 >= 0) !== (f1 >= 0)) for (let it = 0; it < 6; it++) { sx = s0 - f0 * (s1 - s0) / (f1 - f0); const f = edgeF(sx, sd); if (f == null || Math.abs(f) < 1e-4) break; if ((f >= 0) === (f0 >= 0)) { s0 = sx; f0 = f; } else { s1 = sx; f1 = f; } }
        sx = clamp(sx, A.s + 2 * gap, B.s - 2 * gap);
        extra.push(mk(sx - gap, A), mk(sx + gap, B));
        break;   // satu pasang per selang (sisi lain ikut status tetangganya)
      }
    }
    if (extra.length) { for (const st of extra) if (!stations.some(q => Math.abs(q.s - st.s) < 0.02)) stations.push(st); stations.sort((a, b) => a.s - b.s); }
  }
  // daylight pencilan: satu-dua penampang yang lerengnya jauh lebih panjang dari kedua tetangganya (tonjolan tanah kecil
  // diabaikan lalu lereng tidak bertemu tanah lagi) dibuat ulang dengan perpotongan pertama → tanpa "lidah" lereng sempit
  if (o.smoothDay !== false && stations.length > 4) for (const sd of ['L', 'R']) {
    const dl = (st) => { const L = st.sec.line, e = sd === 'L' ? L[0] : L[L.length - 1]; return st.sec['miss' + sd] || !e || e.code !== 'DAY' ? Infinity : Math.abs(e.u); };
    const D = stations.map(dl);
    for (let i = 1; i + 1 < stations.length; i++) {
      if (!(D[i] > 2 * D[i - 1] + 10)) continue;
      for (let j = i; j < Math.min(stations.length - 1, i + 3); j++) {
        const ref = 2 * Math.max(D[i - 1], D[j + 1]) + 10;
        let all = true; for (let k = i; k <= j; k++) if (!(D[k] > ref)) { all = false; break; }
        if (!all) break;
        if (D[j + 1] === Infinity) continue;
        for (let k = i; k <= j; k++) { const st = stations[k]; st['minRun' + sd] = 0; st.sec = buildSection(st, T, zAt); D[k] = dl(st); }
        break;
      }
    }
  }
  // seragamkan dinding penahan: deretan pendek lereng timbunan panjang (≤ 3 stasiun / < 20 m) yang diapit dinding di
  // kedua sisi ikut dibuat dinding → tanpa "lidah" timbunan sempit yang menjulur di antara dinding
  if (o.smoothWall !== false && stations.length > 4) for (const sd of ['L', 'R']) {
    for (let pass = 0; pass < 2; pass++) {
      const W = stations.map(st => st.sec['fb' + sd] === 'wall');
      for (let i = 1; i < stations.length - 1;) {
        if (W[i] || !W[i - 1] || stations[i].sec['cut' + sd]) { i++; continue; }
        let j = i; while (j + 1 < stations.length && !W[j + 1] && !stations[j + 1].sec['cut' + sd]) j++;
        if (j + 1 < stations.length && W[j + 1] && (j - i + 1 <= 3 || stations[j].s - stations[i].s < 20)) {
          for (let k = i; k <= j; k++) { const st = stations[k]; st['wall' + sd] = true; st.sec = buildSection(st, T, zAt); }
        }
        i = j + 1;
      }
    }
  }
  // potong penampang yang masuk ke wilayah bagian jalan lain (sisi dalam tikungan tajam, kaki serpentin yang berdekatan):
  // tiap titik lereng hanya milik stasiun yang as-nya PALING DEKAT (partisi Voronoi as jalan) → tanpa lipatan / silang
  const VF = o.clip === false ? null : clipSections(AL, stations);
  // volume (rata-rata luas ujung) + kumulatif / mass haul
  let cut = 0, fill = 0, rockV = 0; const swell = o.swell || 1;
  stations.forEach((st, i) => { if (i) { const p = stations[i - 1], d = st.s - p.s; cut += (p.sec.cutA + st.sec.cutA) / 2 * d; fill += (p.sec.fillA + st.sec.fillA) / 2 * d; rockV += ((p.sec.rockA || 0) + (st.sec.rockA || 0)) / 2 * d; } st.cumCut = cut; st.cumFill = fill; st.mass = cut * swell - fill; });
  // titik tepat garis jenjang (crest / toe) keluar / masuk tanah di antara dua stasiun, dari templat lereng maya →
  // garis berakhir rapi di daylight (tanpa gerigi), dan garis daylight melewati titik-titik itu
  const sideLine = (st, sd) => { const L = st.sec.line, iC = L.findIndex(p => p.code === 'CL'); return sd === 'L' ? L.slice(0, iC) : L.slice(iC + 1); };
  const cross = new Map(), isSlope = (c) => /^(CREST|TOE)/.test(c), isEdge = (c) => /^(DITCH|DITCHB|DITCHO|BUND|BUNDT|BUNDO)$/.test(c), mid3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];   // parit / tanggul meruncing ke satu titik di tepi jalan
  for (let i = 0; i + 1 < stations.length; i++) {
    const A = stations[i], B = stations[i + 1];
    for (const sd of ['L', 'R']) {
      if (!!A.sec['cut' + sd] !== !!B.sec['cut' + sd]) continue;
      const la = new Map(sideLine(A, sd).map(p => [p.code, p])), lb = new Map(sideLine(B, sd).map(p => [p.code, p]));
      const ta = new Map((A.sec['tpl' + sd] || []).map(p => [p.code, p])), tb = new Map((B.sec['tpl' + sd] || []).map(p => [p.code, p]));
      const list = [];
      for (const c of new Set([...la.keys(), ...lb.keys()])) {
        if (!isSlope(c)) continue;
        const inA = la.has(c), inB = lb.has(c); if (inA === inB) continue;
        const pa = inA ? la.get(c) : ta.get(c), pb = inB ? lb.get(c) : tb.get(c); if (!pa || !pb) continue;
        const wa = A.sec.world(pa), wb = B.sec.world(pb), ga = zAt(wa[0], wa[1]), gb = zAt(wb[0], wb[1]); if (ga == null || gb == null) continue;
        const fa = pa.z - ga, fb = pb.z - gb; if (!(fa * fb < 0)) continue;
        const t = fa / (fa - fb), P = [wa[0] + (wb[0] - wa[0]) * t, wa[1] + (wb[1] - wa[1]) * t, pa.z + (pb.z - pa.z) * t];
        if (VF && VF.bad(Math.abs(pa.u) + (Math.abs(pb.u) - Math.abs(pa.u)) * t, P[0], P[1])) continue;
        list.push({ code: c, t, p: P, out: inA });
      }
      if (list.length) cross.set(i + '|' + sd, list.sort((a, b) => a.t - b.t));
    }
  }
  // feature line: kode sama disambung antar stasiun (sisi kiri / kanan terpisah)
  const n = stations.length, at = new Map();
  const put = (key, i, w) => { if (!at.has(key)) at.set(key, new Array(n).fill(null)); at.get(key)[i] = w; };
  stations.forEach((st, i) => { put('CL', i, st.sec.world({ u: 0, z: st.z })); for (const sd of ['L', 'R']) for (const p of sideLine(st, sd)) put(p.code + '_' + sd, i, st.sec.world(p)); });
  const feats = [];
  const flushTo = (key, cur) => {
    const dd = []; for (const q of cur) if (!dd.length || Math.hypot(q[0] - dd[dd.length - 1][0], q[1] - dd[dd.length - 1][1]) > 0.05) dd.push(q);
    if (dd.length < 2) return;
    let cl = key === 'CL' ? dd : cleanOpen(dd.map(q => [q[0], q[1], q[2], '']));
    if (cl.length < 2) return;
    if (/^(CREST|TOE)/.test(key) && o.fillet !== false) cl = filletLine(cl, o.filletR ?? 4);
    let len = 0; for (let k = 1; k < cl.length; k++) len += Math.hypot(cl[k][0] - cl[k - 1][0], cl[k][1] - cl[k - 1][1]);
    feats.push({ code: key, pts: cl.map(q => [q[0], q[1], q[2]]), minor: key !== 'CL' && (cl.length < 3 || len < 4) });
  };
  // garis jenjang yang terputus karena dipotong batas as terdekat (sisi dalam tikungan: offset > jari-jari) disambung
  // lewat perpotongan arah ujung-ujungnya → sudut (lalu dihaluskan), bukan dua potongan dengan celah
  const clipGap = (i, sd, code) => { const st = stations[i]; if (!st || !st.sec['clip' + sd]) return false; const t = (st.sec['tpl' + sd] || []).find(p => p.code === code); const L = sideLine(st, sd), e = L[L.length - 1]; return !!t && !!e && Math.abs(t.u) > Math.abs(e.u) - 1e-6; };
  const bridge = (A, B) => {
    const a1 = A[A.length - 1], a0 = A[A.length - 2] || a1, b0 = B[0], b1 = B[1] || b0;
    const gap = Math.hypot(b0[0] - a1[0], b0[1] - a1[1]);
    const d1 = [a1[0] - a0[0], a1[1] - a0[1]], d2 = [b1[0] - b0[0], b1[1] - b0[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) > 1e-9) {
      const t = ((b0[0] - a1[0]) * d2[1] - (b0[1] - a1[1]) * d2[0]) / den, u = ((b0[0] - a1[0]) * d1[1] - (b0[1] - a1[1]) * d1[0]) / den;
      const X = [a1[0] + d1[0] * t, a1[1] + d1[1] * t, (a1[2] + b0[2]) / 2];
      if (t >= 0 && u <= 0 && Math.hypot(X[0] - a1[0], X[1] - a1[1]) <= 3 * gap + 5 && Math.hypot(X[0] - b0[0], X[1] - b0[1]) <= 3 * gap + 5) return [...A, X, ...B];
    }
    return gap <= 60 ? [...A, ...B] : null;
  };
  for (const [key, arr] of at) {
    const m = /^(.*)_(L|R)$/.exec(key), code = m ? m[1] : key, sd = m ? m[2] : null;
    const cx = (i, out) => { const l = sd && cross.get(i + '|' + sd); return l ? l.find(c => c.code === code && c.out === out) : null; };
    const pieces = []; let cur = [], i0 = 0, sClip = false;
    for (let i = 0; i < n; i++) {
      const w = arr[i];
      if (!w) continue;
      if (!cur.length) { i0 = i; sClip = isSlope(code) && i > 0 && !arr[i - 1] && clipGap(i - 1, sd, code); if (i > 0 && !arr[i - 1] && isSlope(code)) { const c = cx(i - 1, false); if (c) cur.push(c.p); }
        // parit / tanggul yang mulai di tengah jalan: disambung (meruncing) dari tepi jalan stasiun sebelumnya
        if (i > 0 && !arr[i - 1] && isEdge(code)) { const e = at.get('EOP_' + sd); if (e && e[i - 1] && e[i]) cur.push(mid3(e[i - 1], e[i])); } }
      if (code === 'DAY' && cur.length && i > 0 && arr[i - 1]) { const l = cross.get((i - 1) + '|' + sd); if (l) for (const c of l) cur.push(c.p); }
      cur.push(w);
      if (i + 1 >= n || !arr[i + 1]) {
        let eClip = false;
        if (isSlope(code) && i + 1 < n) { const c = cx(i, true); if (c) cur.push(c.p); else eClip = clipGap(i + 1, sd, code); }
        if (isEdge(code) && i + 1 < n) { const e = at.get('EOP_' + sd); if (e && e[i + 1] && e[i]) cur.push(mid3(e[i], e[i + 1])); }
        pieces.push({ pts: cur, i0, i1: i, sClip, eClip }); cur = [];
      }
    }
    // sambung potongan berurutan yang terputus karena pemotongan (bukan karena keluar tanah)
    const merged = [];
    for (const pc of pieces) {
      const last = merged[merged.length - 1];
      if (last && last.eClip && pc.sClip && pc.i0 - last.i1 <= 200) { const j = bridge(last.pts, pc.pts); if (j) { last.pts = j; last.i1 = pc.i1; last.eClip = pc.eClip; continue; } }
      merged.push({ ...pc });
    }
    for (const pc of merged) flushTo(key, pc.pts);
  }
  // masalah
  const issues = [];
  AL.curves.forEach((c, i) => { if (c.below && !c.switchback) issues.push({ kind: 'radius', s: c.sm, msg: `Tikungan ${i + 1}: R ${c.R.toFixed(1)} m < R min ${P.Rmin} m — kecepatan aman ${safeSpeed(c.R, P.emax / 100, P.f).toFixed(0)} km/jam` }); if (c.switchback && c.belowSw) issues.push({ kind: 'radius', s: c.sm, msg: `Tikungan balik ${i + 1}: R ${c.R.toFixed(1)} m < R switchback ${P.Rsw} m` }); });
  const G = P.maxGrade / 100; let gmax = 0;
  for (let i = 1; i < stations.length; i++) { const d = stations[i].s - stations[i - 1].s; if (d < 1e-6) continue; const g = (stations[i].z - stations[i - 1].z) / d; if (Math.abs(g) > Math.abs(gmax)) gmax = g; if (Math.abs(g) > G + 1e-4) issues.push({ kind: 'grade', s: stations[i].s, g, max: P.maxGrade }); }
  const miss = stations.filter(st => st.sec.missL || st.sec.missR);
  if (miss.length) issues.push({ kind: 'daylight', s: miss[0].s, msg: `${miss.length} stasiun: lereng samping tidak mencapai tanah dalam ${T.maxD ?? 150} m (atau keluar DTM)` });
  const fbRuns = (kind) => { const out = []; for (const sd of ['L', 'R']) { let a = null; stations.forEach((st, i) => { const on = st.sec['fb' + sd] === kind; if (on && !a) a = { s0: st.s, s1: st.s, sd, n: 0 }; if (on) { a.s1 = st.s; a.n++; } if ((!on || i === stations.length - 1) && a) { out.push(a); a = null; } }); } return out.sort((p, q) => p.s0 - q.s0); };
  const fmtRuns = (R) => R.slice(0, 6).map(r => `${r.s0.toFixed(0)}–${r.s1.toFixed(0)} ${r.sd === 'L' ? trS('kiri') : trS('kanan')}`).join(', ') + (R.length > 6 ? ', …' : '');
  const fl = fbRuns('flat'), wl = fbRuns('wall');
  if (fl.length) issues.push({ kind: 'fallback', s: fl[0].s0, msg: `${fl.reduce((a, r) => a + r.n, 0)} penampang: lereng berjenjang tidak bertemu tanah (tanah lebih curam) → dibuat lereng menerus tanpa berm (sta ${fmtRuns(fl)})` });
  if (wl.length) issues.push({ kind: 'wall', s: wl[0].s0, msg: `${wl.reduce((a, r) => a + r.n, 0)} penampang: tanah lebih curam dari lereng timbunan → perlu dinding penahan / timbunan batu ${T.wallFill ?? 70}° atau jalan digeser ke arah bukit (sta ${fmtRuns(wl)})` });
  let outFeats = feats, inside = VF ? corridorDomain(stations, VF.F, cross) : null, surf = null;
  if (VF && o.surface !== false) {
    // permukaan kontinu: garis jenjang = templat lereng yang menerus antar stasiun, dipotong oleh daerah aktif 2D;
    // daylight = kontur batas daerah aktif → halus, menerus, tanpa gerigi / lompatan antar penampang
    surf = corridorSurface(AL, stations, VF.F, zAt, o);
    outFeats = [...feats.filter(f => !/^(CREST|TOE|DAY)/.test(f.code)), ...surf.feats];
    // sambungkan garis: daylight menempel tepi jalan, garis jenjang berakhir TEPAT di daylight (titik bersama)
    if (o.stitch !== false) { let wMax = 0; for (const c of [T.cut, T.fill]) for (const r of (c && c.rows) || []) wMax = Math.max(wMax, +r.w || 0); const so = { capTol: o.capTol ?? wMax * 1.6 + 1, zAt }; outFeats = stitchCorridor(outFeats, so); if ([T.cut, T.fill].some(c => c && c.lev)) outFeats = stitchCorridor(outFeats, { ...so, joinTol: 0, smoothLevels: false }); for (const f of outFeats) if (f.code === 'DAY') f._hp = f.pts.slice(); for (let pass = 0; pass < 2; pass++) { outFeats = closeBenchEnds(outFeats, { capTol: so.capTol, stat: o.closeStat }); outFeats = fixBenchConflicts(outFeats, { stat: o.fixStat }); } outFeats = closeBenchEnds(outFeats, { capTol: so.capTol, stat: o.closeStat }); for (const f of outFeats) delete f._hp; }   // penutup topologi (2×: potongan di tepi jalan disambung ulang)   // jenjang datar: lintasan kedua merapikan sambungan setelah penghalusan
    inside = surf.inside;
  }
  // garis puncak dinding penahan (engsel penampang yang memakai dinding) → string penanda untuk lapangan
  for (const sd of ['L', 'R']) {
    let run = [];
    const flush = () => { if (run.length >= 2) outFeats.push({ code: 'WALL_' + sd, pts: run, minor: false }); run = []; };
    stations.forEach((st) => {
      if (st.sec['fb' + sd] !== 'wall') { flush(); return; }
      const L = sideLine(st, sd), hg = [...L].reverse().find(p => /^(EOP|BUNDO|DITCHO)$/.test(p.code)) || L[0];
      if (!hg) return; const w = st.sec.world(hg);
      if (!run.length || Math.hypot(w[0] - run[run.length - 1][0], w[1] - run[run.length - 1][1]) > 0.05) run.push(w);
    });
    flush();
  }
  // volume tiap lapisan perkerasan (lebar badan jalan EOP–EOP × tebal, rata-rata luas ujung) — padat & lepas (× faktor)
  let pave = null;
  if (PV.length) {
    const wd = (st) => { const e = st.sec.line.filter(p => p.code === 'EOP').map(p => p.u); return e.length > 1 ? Math.max(...e) - Math.min(...e) : 0; };
    let A = 0; for (let i = 1; i < stations.length; i++) A += (wd(stations[i - 1]) + wd(stations[i])) / 2 * (stations[i].s - stations[i - 1].s);
    let z = 0; pave = PV.map(q => { const v = A * +q.t, f = +q.f > 0 ? +q.f : 1, r = { name: q.name || '', t: +q.t, top: z, f, vol: v, loose: v * f }; z += +q.t; return r; });
    pave.area = A; pave.depth = T.subDepth;
  }
  return { stations, feats: outFeats, cut, fill, net: cut - fill, swell, length: AL.length, SC, issues: dedupIssues(issues), gradeMax: gmax * 100, inside, surf, rock: T.rock ? rockV : null, pave };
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
  const bad = (st, u, x, y) => { const n = F.nearest(x, y); if (!n) return false; return n.d < Math.abs(u) - (0.1 + 0.002 * Math.abs(u)); };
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
      const ar = sectionAreas(sec.line, sec.gz, { rz: sec.rz, sub: sec.sub }); sec.cutA = ar.cutA; sec.fillA = ar.fillA; sec.rockA = ar.rockA;
    }
    st.extL = Math.abs(sec.line[0].u); st.extR = Math.abs(sec.line[sec.line.length - 1].u);
  }
  return { F, bad: (u, x, y) => { const n = F.nearest(x, y); return !!n && n.d < Math.abs(u) - (0.1 + 0.002 * Math.abs(u)); } };
}
// PERMUKAAN KORIDOR 2D (raster): tiap sel milik stasiun as terdekat; profil desain (badan jalan + templat lereng) diinterpolasi
// antar dua stasiun → daerah aktif (lereng di bawah tanah untuk galian / di atas tanah untuk timbunan) yang tersambung ke
// badan jalan. Lubang kecil diisi. Daylight = kontur batas daerah aktif; garis jenjang = templat menerus yang dipotong batas.
// pangkas "telinga": jalan memutar pendek (ujung lancip / cusp kecil hasil sapuan templat di tikungan tajam, kerut raster)
// diganti tali lurus bila jarak dua titik ≤ chord sedangkan panjang lintasannya ≥ 1,6 × jaraknya
export function cutEars(P, chord = 4) {
  if (P.length < 4) return P;
  const n = P.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const out = [P[0]];
  for (let i = 0; i < n - 1;) {
    let jb = -1;
    for (let j = i + 2; j < n && cum[j] - cum[i] <= 6 * chord; j++) { const c = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]); if (c <= chord && cum[j] - cum[i] >= 1.6 * c + 0.3) jb = j; }
    if (jb > 0) { out.push(P[jb]); i = jb; } else { out.push(P[i + 1]); i++; }
  }
  return out;
}
// buang simpul (potong diri) pada deret titik garis {w:[x,y,z], u, gap}: bagian di antara dua ruas yang berpotongan diganti
// titik potongnya. Hanya di dalam bagian menerus (tanpa gap). Kisi ruang agar cepat.
function removeLoops(R) {
  for (let pass = 0; pass < 50; pass++) {
    const n = R.length; if (n < 4) return;
    const cs = 4, G = new Map(), K = (i, j) => i * 73856093 ^ j * 19349663;
    for (let k = 0; k + 1 < n; k++) {
      if (R[k + 1].gap) continue;
      const a = R[k].w, b = R[k + 1].w;
      for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const kk = K(i, j); let L = G.get(kk); if (!L) G.set(kk, L = []); L.push(k); }
    }
    let best = null;
    for (const L of G.values()) for (let x = 0; x < L.length; x++) for (let y = x + 1; y < L.length; y++) {
      let k = L[x], m = L[y]; if (k > m) [k, m] = [m, k]; if (m - k < 2) continue;
      let cont = true; for (let q = k + 1; q <= m; q++) if (R[q].gap) { cont = false; break; } if (!cont) continue;
      const a = R[k].w, b = R[k + 1].w, c = R[m].w, d = R[m + 1].w;
      const d1x = b[0] - a[0], d1y = b[1] - a[1], d2x = d[0] - c[0], d2y = d[1] - c[1], den = d1x * d2y - d1y * d2x;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c[0] - a[0]) * d2y - (c[1] - a[1]) * d2x) / den, v = ((c[0] - a[0]) * d1y - (c[1] - a[1]) * d1x) / den;
      if (t <= 1e-9 || t >= 1 - 1e-9 || v <= 1e-9 || v >= 1 - 1e-9) continue;
      // simpul terpendek dulu (simpul bersarang)
      if (!best || m - k < best.m - best.k) best = { k, m, t };
    }
    if (!best) return;
    const { k, m, t } = best, a = R[k], b = R[k + 1];
    const X = { i: a.i, w: [a.w[0] + (b.w[0] - a.w[0]) * t, a.w[1] + (b.w[1] - a.w[1]) * t, a.w[2] + (b.w[2] - a.w[2]) * t], u: a.u + (b.u - a.u) * t, cut: a.cut, gap: false, loopX: true };
    R.splice(k + 1, m - k, X);
  }
}
function corridorSurface(AL, stations, F, zAt, o = {}) {
  const ROAD = /^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)$/;
  const S = stations.map(st => st.s);
  // profil per stasiun per sisi: |u| naik → z, sampai engsel (badan jalan) lalu templat lereng
  const prof = stations.map(st => {
    const L = st.sec.line, iC = L.findIndex(p => p.code === 'CL'), r = {};
    for (const sd of ['L', 'R']) {
      const side = sd === 'L' ? L.slice(0, iC).reverse() : L.slice(iC + 1);
      const U = [0], Z = [st.z], C = ['CL']; let k = 0;
      for (; k < side.length && ROAD.test(side[k].code); k++) { U.push(Math.abs(side[k].u)); Z.push(side[k].z); C.push(side[k].code); }
      const hinge = U[U.length - 1], clip = st.sec['clip' + sd] ? Math.abs(side[side.length - 1].u) : Infinity;
      for (const p of st.sec['tpl' + sd] || []) { if (Math.abs(p.u) <= U[U.length - 1] + 1e-9) continue; U.push(Math.abs(p.u)); Z.push(p.z); C.push(p.code); }
      // ruas lereng terakhir (tanpa jenjang / batter terakhir) diperpanjang sampai maxD
      const maxU = hinge + (o.maxD ?? 150);
      if (U.length >= 2 && U[U.length - 1] < maxU) {
        const tanA = side.length > k && st.sec['cut' + sd] !== undefined ? null : null; void tanA;
        const n = U.length, du = U[n - 1] - U[n - 2], dz = Z[n - 1] - Z[n - 2];
        const ext = st.sec['ext' + sd];
        const g = k === side.length || !(st.sec['tpl' + sd] || []).length ? (ext != null ? ext : (st.sec['cut' + sd] ? 1 : -1) * Math.tan(((st.sec['cut' + sd] ? o.cutA : o.fillA) ?? (st.sec['cut' + sd] ? 60 : 37)) * D2R)) : (du > 1e-9 ? dz / du : 0);
        U.push(maxU); Z.push(Z[n - 1] + g * (maxU - U[n - 1])); C.push('EXT');
      }
      // jarak daylight penampang sendiri (∞ bila tidak bertemu tanah) → batas jangkauan daerah aktif antar stasiun
      const last = side[side.length - 1], day = st.sec['miss' + sd] || !last || last.code !== 'DAY' ? Infinity : Math.abs(last.u);
      r[sd] = { U, Z, C, nRoad: k + 1, hinge, clip, cut: !!st.sec['cut' + sd], maxU, day };
    }
    return r;
  });
  const zOf = (P, d) => { if (d > P.clip + 0.01 || d > P.maxU) return null; const U = P.U; if (d <= U[0]) return P.Z[0]; let lo = 0, hi = U.length - 1; if (d >= U[hi]) return null; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (U[m] <= d) lo = m; else hi = m; } const t = (d - U[lo]) / Math.max(1e-12, U[hi] - U[lo]); return P.Z[lo] + (P.Z[hi] - P.Z[lo]) * t; };
  // evaluasi titik: { z desain, aktif?, jalan? }
  const evalAt = (x, y) => {
    const n = F.nearest(x, y); if (!n) return null;
    const cr = Math.cos(n.h) * (y - n.y) - Math.sin(n.h) * (x - n.x), sd = cr > 0 ? 'L' : 'R';
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= n.s) lo = m; else hi = m; }
    if (S.length === 1) hi = lo;
    // ujung awal / akhir: titik di belakang stasiun pertama / terakhir tidak termasuk
    const al = Math.cos(n.h) * (x - n.x) + Math.sin(n.h) * (y - n.y);
    if ((n.s <= S[0] + 1e-6 && al < -F.ds) || (n.s >= S[S.length - 1] - 1e-6 && al > F.ds)) return null;
    const t = S[hi] > S[lo] ? clamp((n.s - S[lo]) / (S[hi] - S[lo]), 0, 1) : 0;
    const A = prof[lo][sd], B = prof[hi][sd], d = n.d;
    const za = zOf(A, d), zb = zOf(B, d);
    if (za == null && zb == null) return null;
    const z = za == null ? zb : zb == null ? za : za + (zb - za) * t;
    const hinge = A.hinge + (B.hinge - A.hinge) * t, road = d <= hinge + 1e-6;
    const cut = t < 0.5 ? A.cut : B.cut;
    // di luar jangkauan daylight kedua penampang (interpolasi + kelonggaran) tidak aktif: templat yang muncul lagi di atas
    // tanah jauh di luar daylight (tanah makin curam) tidak membentuk "baji" timbunan menggantung
    let far = false;
    if (!road && (A.day < Infinity || B.day < Infinity)) { const dl = A.day === Infinity ? B.day : B.day === Infinity ? A.day : A.day + (B.day - A.day) * t; far = d > dl + Math.max(4, 0.2 * dl) && (A.day < Infinity && B.day < Infinity); }
    return { z, road, cut, far, d, hinge };
  };
  // raster
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of stations) for (const sd of ['L', 'R']) { const P = prof[stations.indexOf(st)] ? null : null; void P; }
  stations.forEach((st, i) => { for (const sd of ['L', 'R']) { const P = prof[i][sd], e = Math.min(P.clip, P.maxU); const nx = -Math.sin(st.h), ny = Math.cos(st.h); for (const sg of [-1, 1]) { const ex = st.x + nx * e * sg, ey = st.y + ny * e * sg; x0 = Math.min(x0, ex, st.x); x1 = Math.max(x1, ex, st.x); y0 = Math.min(y0, ey, st.y); y1 = Math.max(y1, ey, st.y); } } });
  x0 -= 8; y0 -= 8; x1 += 8; y1 += 8;
  const h = o.cell ?? Math.max(0.75, Math.sqrt((x1 - x0) * (y1 - y0) / 1.2e6)), NX = Math.ceil((x1 - x0) / h) + 1, NY = Math.ceil((y1 - y0) / h) + 1;
  const PHI = new Float32Array(NX * NY).fill(NaN), ST = new Uint8Array(NX * NY);   // ST: 0 luar, 1 aktif lereng, 2 jalan, 3 tidak aktif
  const ZD = new Float32Array(NX * NY).fill(NaN), DH = new Float32Array(NX * NY).fill(NaN), CF = new Uint8Array(NX * NY), GZ = new Float32Array(NX * NY).fill(NaN);   // DH: jarak dari as − jarak engsel (≤ 0 = badan jalan)
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const c = j * NX + i, x = x0 + (i + 0.5) * h, y = y0 + (j + 0.5) * h;
    const e = evalAt(x, y); if (!e) continue;
    DH[c] = e.d - e.hinge;
    if (e.road) { ST[c] = 2; ZD[c] = e.z; PHI[c] = 1; continue; }
    const g = zAt(x, y); if (g == null) continue;
    const phi = e.cut ? g - e.z : e.z - g; PHI[c] = e.far ? Math.min(phi, -0.05) : phi; ZD[c] = e.z; ST[c] = phi >= -0.02 && !e.far ? 1 : 3;
    CF[c] = (e.cut ? 1 : 0) | (e.far ? 2 : 0); GZ[c] = g;
  }
  const cellOf = (x, y) => { const i = Math.floor((x - x0) / h), j = Math.floor((y - y0) / h); return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i; };
  const cx = (i) => x0 + (i + 0.5) * h, cy = (j) => y0 + (j + 0.5) * h;
  // jenjang elevasi tetap: permukaan gabungan (galian terendah / timbunan tertinggi, lihat levelContours) juga dipakai untuk
  // daerah aktif & daylight → daylight konsisten dengan garis jenjang di sisi dalam tikungan
  let VCF = null;
  // (cara lama — peralihan berm 0 — tetap memakai garis templat per stasiun)
  const levLines = o.levContour === false ? null : levelContours();
  if (VCF) for (let c = 0; c < NX * NY; c++) {
    if (ST[c] !== 1 && ST[c] !== 3) continue; const cut = CF[c] & 1, z = cut ? VCF[0][c] : VCF[1][c]; if (!isFinite(z)) continue;
    const phi = cut ? GZ[c] - z : z - GZ[c]; PHI[c] = CF[c] & 2 ? Math.min(phi, -0.05) : phi; ZD[c] = z; ST[c] = phi >= -0.02 && !(CF[c] & 2) ? 1 : 3;
  }
  // daerah aktif yang tersambung ke badan jalan (BFS 4-tetangga)
  const IN = new Uint8Array(NX * NY), q = new Int32Array(NX * NY); let qh = 0, qt = 0;
  for (let c = 0; c < NX * NY; c++) if (ST[c] === 2) { IN[c] = 1; q[qt++] = c; }
  while (qh < qt) { const c = q[qh++], i = c % NX, j = (c - i) / NX; const nb = [i > 0 ? c - 1 : -1, i < NX - 1 ? c + 1 : -1, j > 0 ? c - NX : -1, j < NY - 1 ? c + NX : -1]; for (const m of nb) if (m >= 0 && !IN[m] && ST[m] === 1) { IN[m] = 1; q[qt++] = m; } }
  for (let i = 0; i < NX; i++) { IN[i] = 0; IN[(NY - 1) * NX + i] = 0; } for (let j = 0; j < NY; j++) { IN[j * NX] = 0; IN[j * NX + NX - 1] = 0; }   // tepi raster selalu luar → kontur tertutup
  // isi lubang kecil (pulau tidak aktif yang dikelilingi daerah aktif) → tanpa "bolong"
  const holeMax = (o.holeArea ?? 600) / (h * h), seen = new Uint8Array(NX * NY);
  for (let c0 = 0; c0 < NX * NY; c0++) {
    if (IN[c0] || seen[c0] || ST[c0] === 0) continue;
    const comp = []; let open = false; qh = qt = 0; q[qt++] = c0; seen[c0] = 1;
    while (qh < qt) { const c = q[qh++], i = c % NX, j = (c - i) / NX; comp.push(c); if (i === 0 || j === 0 || i === NX - 1 || j === NY - 1) open = true; const nb = [i > 0 ? c - 1 : -1, i < NX - 1 ? c + 1 : -1, j > 0 ? c - NX : -1, j < NY - 1 ? c + NX : -1]; for (const m of nb) { if (m < 0) continue; if (ST[m] === 0) { open = true; continue; } if (!IN[m] && !seen[m]) { seen[m] = 1; q[qt++] = m; } } if (comp.length > holeMax) open = true; }
    if (!open && comp.length <= holeMax) for (const c of comp) { IN[c] = 1; ST[c] = 1; }
  }
  const inside = (x, y) => { const c = cellOf(x, y); return c >= 0 && IN[c] === 1; };
  // daylight: marching squares pada pusat sel (nilai: di dalam / luar), titik potong sisi diinterpolasi dari φ
  const edgePt = (ca, cb, ax, ay, bx, by) => {
    // ca di dalam, cb di luar
    let t = 0.5; const pa = PHI[ca], pb = PHI[cb];
    if (ST[ca] === 2 && DH[cb] === DH[cb]) {   // (sel luar di luar ujung koridor / raster: perilaku lama)
      // badan jalan langsung berbatasan dengan luar (lereng tidak aktif / tinggi lereng 0): daylight TEPAT di garis engsel,
      // dengan Z desain engsel → garis daylight tidak memotong tepi jalan / kaki tanggul (dulu memotong dengan beda Z s.d.
      // belasan meter → segitiga tegak / spike di DTM)
      const da = DH[ca], db = DH[cb];
      if (da === da && db === db && db > 0 && db - da > 1e-9) t = clamp(-da / (db - da), 0, 1);
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, e = evalAt(x, y);
      if (e) return [x, y, e.z, 1];
      return [x, y];
    }
    if (ST[cb] === 3 && pa === pa && pb === pb && pa - pb > 1e-9) t = clamp(pa / (pa - pb), 0.02, 0.98);
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  };
  const segs = [];
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const c00 = j * NX + i, c10 = c00 + 1, c01 = c00 + NX, c11 = c01 + 1;
    const v = (IN[c00] ? 1 : 0) | (IN[c10] ? 2 : 0) | (IN[c11] ? 4 : 0) | (IN[c01] ? 8 : 0);
    if (v === 0 || v === 15) continue;
    const X0 = cx(i), X1 = cx(i + 1), Y0 = cy(j), Y1 = cy(j + 1);
    const E = {
      b: () => IN[c00] ? edgePt(c00, c10, X0, Y0, X1, Y0) : edgePt(c10, c00, X1, Y0, X0, Y0),
      r: () => IN[c10] ? edgePt(c10, c11, X1, Y0, X1, Y1) : edgePt(c11, c10, X1, Y1, X1, Y0),
      t: () => IN[c01] ? edgePt(c01, c11, X0, Y1, X1, Y1) : edgePt(c11, c01, X1, Y1, X0, Y1),
      l: () => IN[c00] ? edgePt(c00, c01, X0, Y0, X0, Y1) : edgePt(c01, c00, X0, Y1, X0, Y0)
    };
    const T = { 1: [['l', 'b']], 2: [['b', 'r']], 3: [['l', 'r']], 4: [['r', 't']], 5: [['l', 't'], ['b', 'r']], 6: [['b', 't']], 7: [['l', 't']], 8: [['t', 'l']], 9: [['t', 'b']], 10: [['t', 'r'], ['l', 'b']], 11: [['t', 'r']], 12: [['r', 'l']], 13: [['r', 'b']], 14: [['b', 'l']] }[v];
    for (const [a, b] of T) segs.push([E[a](), E[b]()]);
  }
  // rangkai segmen jadi polyline
  const key = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000);
  const adj = new Map(); segs.forEach((sg, k) => { for (const e of [0, 1]) { const kk = key(sg[e]); if (!adj.has(kk)) adj.set(kk, []); adj.get(kk).push(k); } });
  const used = new Uint8Array(segs.length), loops = [];
  for (let k0 = 0; k0 < segs.length; k0++) {
    if (used[k0]) continue; used[k0] = 1;
    const line = [segs[k0][0], segs[k0][1]];
    for (const dir of [1, -1]) {
      for (;;) {
        const end = dir > 0 ? line[line.length - 1] : line[0], cand = (adj.get(key(end)) || []).find(k => !used[k]);
        if (cand == null) break; used[cand] = 1;
        const sg = segs[cand], nxt = key(sg[0]) === key(end) ? sg[1] : sg[0];
        if (dir > 0) line.push(nxt); else line.unshift(nxt);
      }
    }
    loops.push(line);
  }
  const feats = [];
  const tol = o.dayTol ?? Math.max(0.15, h * 0.2);
  for (const L of loops) {
    if (L.length < 3) continue;
    // ruas di garis engsel (tanpa lereng) TIDAK disederhanakan (Z tepi jalan tidak linear: grade, superelevasi) → tetap
    // menempel tepi jalan dalam XY dan Z; ruas lereng biasa disederhanakan
    const id = []; for (let a = 0; a < L.length;) { let b = a; while (b + 1 < L.length && !!L[b + 1][3] === !!L[a][3]) b++; const lo = Math.max(0, a - 1), seg = L.slice(lo, b + 1), sid = L[a][3] ? seg.map((_, k) => k) : simplifyIdx(seg, tol); for (const k of sid) { const g = lo + k; if (!id.length || g > id[id.length - 1]) id.push(g); } a = b + 1; }
    const pts = [], onHinge = [];
    for (const i of id) { const p = L[i]; let q = null; if (p[3] && p[2] != null) q = [p[0], p[1], p[2]]; else { const g = zAt(p[0], p[1]); const e = g == null ? evalAt(p[0], p[1]) : null; q = g != null ? [p[0], p[1], g] : e ? [p[0], p[1], e.z] : null; } if (q) { pts.push(q); onHinge.push(p[3] ? 1 : 0); } }   // tanpa Z tak dikenal (bukan 0)
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (len < (o.minDay ?? 12)) continue;   // pulau / lubang sangat kecil diabaikan
    feats.push({ code: 'DAY', pts, minor: false, onHinge });
  }
  // garis jenjang dari templat menerus, dipotong batas daerah aktif
  const tplCodes = new Set(); stations.forEach(st => { for (const sd of ['L', 'R']) for (const p of st.sec['tpl' + sd] || []) tplCodes.add(p.code + '_' + sd); });
  const inAct = (x, y) => { const c = cellOf(x, y); return c >= 0 && IN[c] === 1 && ST[c] !== 2; };
  // JENJANG ELEVASI TETAP sebagai kontur permukaan gabungan: galian = permukaan TERENDAH dari semua penampang (pita antar
  // dua stasiun berurutan), timbunan = TERTINGGI. Garis jenjang = batas dataran berm: CREST@L = kontur L − ε, TOE@L = L + ε.
  // Di sisi dalam tikungan / kaki serpentin pita-pita saling tumpang dan jenjang berelevasi sama dari kedua arah bertemu
  // sendiri di garis lipatnya; kontur satu fungsi tidak pernah saling memotong (tanpa kait, ujung lancip, breakline silang).
  // jarak minimum garis kontur dari garis engsel = tinggi lereng pertama ±0,25 m (lebih rendah = berm baru muncul / ekor
  // setebal ±0 yang dibuang; ujungnya ditutup stitchCorridor)
  const HG = (cut) => (o.levGapH ?? 0.25) / Math.tan(((cut ? o.cutA : o.fillA) ?? (cut ? 60 : 37)) * D2R);
  function levelContours() {
    const levs = { c: new Set(), f: new Set() };
    stations.forEach(st => { for (const sd of ['L', 'R']) for (const p of st.sec['tpl' + sd] || []) { const m = /@(-?[\d.]+)$/.exec(p.code); if (m) levs[st.sec['cut' + sd] ? 'c' : 'f'].add(+m[1]); } });
    if (!levs.c.size && !levs.f.size) return null;
    const NN = NX * NY, VC = new Float64Array(NN).fill(Infinity), VF = new Float64Array(NN).fill(-Infinity), AC = new Float64Array(NN).fill(Infinity), AF = new Float64Array(NN).fill(-Infinity);
    // permukaan antar dua stasiun = segi empat antar titik berkode SAMA (seperti garis desain: titik kode di stasiun i
    // tersambung ke kode yang sama di stasiun i+1); kode yang hanya ada di satu stasiun (jenjang yang baru muncul)
    // dipasangkan dengan titik sebelumnya di stasiun lain (lebar 0). Segi empat panjang dibelah tiap ±4 m.
    const QD = [];   // { ax, ay, ... 4 sudut (x, y, z), road, cut }
    const worldOf = (st, sg, u) => [st.x - Math.sin(st.h) * sg * u, st.y + Math.cos(st.h) * sg * u];
    // stasiun maya 8 m di luar ujung awal / akhir (templat sama) → kontur menerus sampai daylight penutup ujung koridor
    const nS = stations.length, sA = stations[0], sZ = stations[nS - 1];
    const STN = [{ x: sA.x - Math.cos(sA.h) * 8, y: sA.y - Math.sin(sA.h) * 8, h: sA.h }, ...stations, { x: sZ.x + Math.cos(sZ.h) * 8, y: sZ.y + Math.sin(sZ.h) * 8, h: sZ.h }];
    const PRF = [prof[0], ...prof, prof[nS - 1]];
    for (let i = 0; i + 1 < STN.length; i++) for (const sd of ['L', 'R']) {
      const A = PRF[i][sd], B = PRF[i + 1][sd]; if (A.cut !== B.cut || !levs[A.cut ? 'c' : 'f'].size) continue;
      const s0 = STN[i], s1 = STN[i + 1], sg = sd === 'L' ? 1 : -1;
      const ia = new Map(A.C.map((c, k) => [c, k])), ib = new Map(B.C.map((c, k) => [c, k]));
      const pairs = []; let p = 0, q = 0;
      while (p < A.C.length || q < B.C.length) {
        const ca = A.C[p], cb = B.C[q];
        if (p < A.C.length && q < B.C.length && ca === cb) { pairs.push([p, q]); p++; q++; }
        else if (p < A.C.length && (q >= B.C.length || !ib.has(ca))) { pairs.push([p, Math.max(0, q - 1)]); p++; }
        else if (q < B.C.length && (p >= A.C.length || !ia.has(cb))) { pairs.push([Math.max(0, p - 1), q]); q++; }
        else if (A.U[p] <= B.U[q]) { pairs.push([p, Math.max(0, q - 1)]); p++; } else { pairs.push([Math.max(0, p - 1), q]); q++; }
      }
      for (let k = 0; k + 1 < pairs.length; k++) {
        const [pa, pb] = pairs[k], [na, nb] = pairs[k + 1];
        const road = na < A.nRoad && nb < B.nRoad;
        const ua0 = A.U[pa], ua1 = A.U[na], ub0 = B.U[pb], ub1 = B.U[nb];
        const len = Math.max(ua1 - ua0, ub1 - ub0); if (len < 1e-6) continue;
        const m = Math.max(1, Math.ceil(len / 4));
        for (let r = 0; r < m; r++) {
          const f0 = r / m, f1 = (r + 1) / m, za0 = A.Z[pa] + (A.Z[na] - A.Z[pa]) * f0, za1 = A.Z[pa] + (A.Z[na] - A.Z[pa]) * f1, zb0 = B.Z[pb] + (B.Z[nb] - B.Z[pb]) * f0, zb1 = B.Z[pb] + (B.Z[nb] - B.Z[pb]) * f1;
          const a = worldOf(s0, sg, ua0 + (ua1 - ua0) * f0), d = worldOf(s0, sg, ua0 + (ua1 - ua0) * f1), b = worldOf(s1, sg, ub0 + (ub1 - ub0) * f0), c = worldOf(s1, sg, ub0 + (ub1 - ub0) * f1);
          QD.push({ a, b, c, d, za: za0, zb: zb0, zc: zb1, zd: za1, road, cut: A.cut });
        }
      }
    }
    // (x, y) → nilai z pada segi empat (bilinear terbalik; segi empat terlipat bisa memberi dua)
    const cr = (ux, uy, vx, vy) => ux * vy - uy * vx;
    const evalQ = (Q, x, y) => {
      const ex = Q.b[0] - Q.a[0], ey = Q.b[1] - Q.a[1], fx = Q.d[0] - Q.a[0], fy = Q.d[1] - Q.a[1], gx = Q.a[0] - Q.b[0] + Q.c[0] - Q.d[0], gy = Q.a[1] - Q.b[1] + Q.c[1] - Q.d[1], hx = x - Q.a[0], hy = y - Q.a[1];
      const k2 = cr(gx, gy, fx, fy), k1 = cr(ex, ey, fx, fy) + cr(hx, hy, gx, gy), k0 = cr(hx, hy, ex, ey);
      const vs = [];
      if (Math.abs(k2) < 1e-9) { if (Math.abs(k1) > 1e-12) vs.push(-k0 / k1); } else { const w = k1 * k1 - 4 * k0 * k2; if (w >= 0) { const r = Math.sqrt(w); vs.push((-k1 - r) / (2 * k2), (-k1 + r) / (2 * k2)); } }
      let best = null;
      for (const v of vs) {
        if (!(v >= -1e-7 && v <= 1 + 1e-7)) continue;
        const dx = ex + gx * v, dy = ey + gy * v, dd = dx * dx + dy * dy; if (dd < 1e-12) continue;
        const u = ((hx - fx * v) * dx + (hy - fy * v) * dy) / dd; if (!(u >= -1e-7 && u <= 1 + 1e-7)) continue;
        const uu = clamp(u, 0, 1), vv = clamp(v, 0, 1);
        const z = (1 - uu) * (1 - vv) * Q.za + uu * (1 - vv) * Q.zb + uu * vv * Q.zc + (1 - uu) * vv * Q.zd;
        if (best == null || (Q.cut ? z < best : z > best)) best = z;
      }
      return best;
    };
    // indeks kisi kasar (4 m) segi empat → evaluasi tepat di titik mana pun
    const GB = 4, GIX = new Map(), gk = (i, j) => i * 1000003 + j;
    QD.forEach((Q, k) => {
      const xs = [Q.a[0], Q.b[0], Q.c[0], Q.d[0]], ys = [Q.a[1], Q.b[1], Q.c[1], Q.d[1]];
      for (let i = Math.floor(Math.min(...xs) / GB); i <= Math.floor(Math.max(...xs) / GB); i++) for (let j = Math.floor(Math.min(...ys) / GB); j <= Math.floor(Math.max(...ys) / GB); j++) { const kk = gk(i, j); let L = GIX.get(kk); if (!L) GIX.set(kk, L = []); L.push(k); }
    });
    // kelas titik (badan jalan / lereng) ditentukan TEPAT dari garis engsel (bukan dari sel raster) → garis jenjang di dekat
    // tepi jalan tidak bergerigi; bila tak ada segi empat sekelas yang memuat titik, kelas lain dipakai (permukaan menerus)
    const evalAll = (x, y, cut, cls) => {
      const L = GIX.get(gk(Math.floor(x / GB), Math.floor(y / GB))); if (!L) return null;
      let road = cls; if (road == null) { const e = evalAt(x, y); road = !!(e && e.road); }
      for (const cls of [road, !road]) { let v = null; for (const k of L) { const Q = QD[k]; if (Q.cut !== cut || Q.road !== cls) continue; const z = evalQ(Q, x, y); if (z != null && (v == null || (cut ? z < v : z > v))) v = z; } if (v != null) return v; }
      return null;
    };
    QD.forEach((Q, k) => {
      const V = Q.cut ? VC : VF;
      const xs = [Q.a[0], Q.b[0], Q.c[0], Q.d[0]], ys = [Q.a[1], Q.b[1], Q.c[1], Q.d[1]];
      const i0 = Math.max(0, Math.ceil((Math.min(...xs) - x0) / h - 0.5)), i1 = Math.min(NX - 1, Math.floor((Math.max(...xs) - x0) / h - 0.5)), j0 = Math.max(0, Math.ceil((Math.min(...ys) - y0) / h - 0.5)), j1 = Math.min(NY - 1, Math.floor((Math.max(...ys) - y0) / h - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = j * NX + i, z = evalQ(Q, cx(i), cy(j)); if (z == null) continue;
        if ((ST[c] === 2) !== Q.road) { const A = Q.cut ? AC : AF; if (Q.cut ? z < A[c] : z > A[c]) A[c] = z; continue; }   // kelas lain: cadangan
        if (Q.cut ? z < V[c] : z > V[c]) V[c] = z;
      }
    });
    for (let c = 0; c < NN; c++) { if (VC[c] === Infinity && AC[c] !== Infinity) VC[c] = AC[c]; if (VF[c] === -Infinity && AF[c] !== -Infinity) VF[c] = AF[c]; }
    VCF = [VC, VF];
    const EPS = 0.02, out = [];
    for (const cut of [true, false]) {
      const V = cut ? VC : VF, LV = [...levs[cut ? 'c' : 'f']];
      const TH = []; for (const L of LV) { TH.push([L - EPS, 'CREST', L], [L + EPS, 'TOE', L]); } TH.sort((a, b) => a[0] - b[0]);
      const thv = TH.map(q => q[0]);
      // titik potong tepat di sisi sel: bisection fungsi gabungan dengan pita pemenang kedua simpul
      // titik potong tepat di sisi sel (fungsi gabungan, regula falsi Illinois); hasil disimpan per sisi & ambang
      const EC = new Map();
      const exactOn = (ca, cb, ax, ay, bx, by, q) => {
        const key = (Math.min(ca, cb) * 2 + (cb - ca === 1 || ca - cb === 1 ? 0 : 1)) * TH.length + q, hit = EC.get(key); if (hit) return hit;
        // kelas tepat (badan jalan / lereng) hanya perlu dihitung bila kedua simpul berbeda kelas
        const ra = ST[ca] === 2, cls = ra === (ST[cb] === 2) ? ra : null;
        const lam = thv[q], f = (t) => evalAll(ax + (bx - ax) * t, ay + (by - ay) * t, cut, cls);
        // bisection (fungsi bisa bertekuk di tepi berm → regula falsi lambat / meleset)
        const sa = V[ca] < lam; let lo = 0, hi = 1, t = (lam - V[ca]) / (V[cb] - V[ca]);
        for (let it = 0; it < 12 && (hi - lo) * h > 3e-3; it++) { const m = (lo + hi) / 2, v = f(m); if (v == null) break; if ((v < lam) === sa) lo = m; else hi = m; t = (lo + hi) / 2; }
        const r = [ax + (bx - ax) * t, ay + (by - ay) * t]; EC.set(key, r); return r;
      };
      const segsBy = new Map();   // indeks ambang → segmen
      const ok = (v) => v !== Infinity && v !== -Infinity;
      for (let j = 0; j + 1 < NY; j++) for (let i = 0; i + 1 < NX; i++) {
        const c00 = j * NX + i, c10 = c00 + 1, c01 = c00 + NX, c11 = c01 + 1;
        const v00 = V[c00], v10 = V[c10], v01 = V[c01], v11 = V[c11];
        if (!ok(v00) || !ok(v10) || !ok(v01) || !ok(v11)) continue;
        const lo = Math.min(v00, v10, v01, v11), hi = Math.max(v00, v10, v01, v11); if (hi - lo < 1e-9) continue;
        let a = 0, b = thv.length; while (a < b) { const m = (a + b) >> 1; if (thv[m] <= lo) a = m + 1; else b = m; }
        for (let q = a; q < thv.length && thv[q] < hi; q++) {
          const lam = thv[q], X0 = cx(i), X1 = cx(i + 1), Y0 = cy(j), Y1 = cy(j + 1);
          const v = (v00 > lam ? 1 : 0) | (v10 > lam ? 2 : 0) | (v11 > lam ? 4 : 0) | (v01 > lam ? 8 : 0);
          if (v === 0 || v === 15) continue;
          const E = { b: () => exactOn(c00, c10, X0, Y0, X1, Y0, q), r: () => exactOn(c10, c11, X1, Y0, X1, Y1, q), t: () => exactOn(c01, c11, X0, Y1, X1, Y1, q), l: () => exactOn(c00, c01, X0, Y0, X0, Y1, q) };
          const ctr = (v00 + v10 + v01 + v11) / 4 > lam;
          const T = { 1: [['l', 'b']], 2: [['b', 'r']], 3: [['l', 'r']], 4: [['r', 't']], 5: ctr ? [['l', 't'], ['b', 'r']] : [['l', 'b'], ['r', 't']], 6: [['b', 't']], 7: [['l', 't']], 8: [['t', 'l']], 9: [['t', 'b']], 10: ctr ? [['l', 'b'], ['t', 'r']] : [['t', 'l'], ['b', 'r']], 11: [['t', 'r']], 12: [['r', 'l']], 13: [['r', 'b']], 14: [['b', 'l']] }[v];
          let L = segsBy.get(q); if (!L) segsBy.set(q, L = []);
          for (const [e1, e2] of T) L.push([E[e1](), E[e2]()]);
        }
      }
      for (const [q, segs] of segsBy) {
        const [, kind, Lv] = TH[q];
        // rangkai
        const key = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000);
        const adj = new Map(); segs.forEach((sg, k) => { for (const e of [0, 1]) { const kk = key(sg[e]); if (!adj.has(kk)) adj.set(kk, []); adj.get(kk).push(k); } });
        const used = new Uint8Array(segs.length);
        for (let k0 = 0; k0 < segs.length; k0++) {
          if (used[k0]) continue; used[k0] = 1; const line = [segs[k0][0], segs[k0][1]];
          for (const dir of [1, -1]) for (;;) { const end = dir > 0 ? line[line.length - 1] : line[0], cand = (adj.get(key(end)) || []).find(k => !used[k]); if (cand == null) break; used[cand] = 1; const sg = segs[cand], nxt = key(sg[0]) === key(end) ? sg[1] : sg[0]; if (dir > 0) line.push(nxt); else line.unshift(nxt); }
          out.push({ cut, kind, L: Lv, pts: line });
        }
      }
    }
    return out;
  }
  for (const kk of tplCodes) {
    const m = /^(.*)_(L|R)$/.exec(kk), code = m[1], sd = m[2];
    if (levLines && /@/.test(code)) continue;
    const run = []; const runs = [];
    stations.forEach((st, i) => {
      const p = (st.sec['tpl' + sd] || []).find(q => q.code === code), cut = !!st.sec['cut' + sd];
      if (run.length && (!p || run[run.length - 1].cut !== cut)) runs.push(run.splice(0));
      if (p) run.push({ i, w: st.sec.world(p), u: Math.abs(p.u), cut });
    });
    if (run.length) runs.push(run.splice(0));
    for (const R of runs) {
      const uAvg = R.reduce((a, q) => a + q.u, 0) / R.length;   // jarak rata-rata garis ini dari as → radius pembulatan sudut
      // titik sah: di daerah aktif DAN masih milik as stasiunnya sendiri (tidak menyeberang ke kaki jalan lain)
      const own0 = (x, y, u) => { const nn = F.nearest(x, y); return !nn || nn.d >= u - (0.1 + 0.002 * u); };
      // jenjang elevasi tetap: di wilayah as lain (sisi dalam tikungan, kaki serpentin) garis tetap berlanjut selama lereng
      // ini yang tampil di permukaan gabungan (timbunan: permukaan tertinggi, galian: terendah) dan masih di atas / di bawah
      // tanah → kontur elevasi yang sama dari dua ruas bertemu di satu titik (bukan terpotong di garis bagi)
      const lvz = /@/.test(code) ? R[0].w[2] : null, rcut = R[0].cut;
      for (let k = 0; k < R.length; k++) R[k].gap = k > 0 && R[k].i !== R[k - 1].i + 1;
      // jenjang elevasi tetap di sisi dalam tikungan: deret titik per stasiun berbalik arah dan memotong dirinya ("ekor
      // walet"). Simpul itu dibuang dan kedua bagian bertemu tepat di titik potongnya = tempat kontur elevasi yang sama dari
      // kedua arah jalan bertemu (bukan dipotong garis bagi lalu disambung paksa → kait / ujung lancip)
      if (lvz != null) removeLoops(R);
      const union = (x, y) => { const e = evalAt(x, y); if (!e || e.road) return false; const g = zAt(x, y); if (g == null) return false; const act = rcut ? g >= lvz - 0.02 : lvz >= g - 0.02; const dom = rcut ? e.z >= lvz - 0.01 : e.z <= lvz + 0.01; return act && dom; };
      const own = (x, y, u) => own0(x, y, u) || (lvz != null && union(x, y));
      const ok = (x, y, u) => inAct(x, y) && (own0(x, y, u) || (lvz != null && union(x, y)));
      const pieces = []; let cur = [], sOwn = false;
      const end = (eOwn) => { if (cur.length >= 2) pieces.push({ pts: cur, sOwn, eOwn }); cur = []; };
      for (let k = 0; k < R.length; k++) {
        const w = R[k].w, a = ok(w[0], w[1], R[k].u);
        if (R[k].gap) end(false);
        if (k > 0) {
          const pw = R[k - 1].w, pu = R[k - 1].u, pa = ok(pw[0], pw[1], pu);
          if (pa !== a) {
            // batas di antara dua titik (bisection); sebab: keluar daerah aktif (tanah) atau batas kepemilikan as (sudut dalam)
            let lo = 0, hi = 1; for (let it = 0; it < 12; it++) { const mm = (lo + hi) / 2, x = pw[0] + (w[0] - pw[0]) * mm, y = pw[1] + (w[1] - pw[1]) * mm; if (ok(x, y, pu + (R[k].u - pu) * mm) === pa) lo = mm; else hi = mm; }
            const tt = (lo + hi) / 2, X = [pw[0] + (w[0] - pw[0]) * tt, pw[1] + (w[1] - pw[1]) * tt, pw[2] + (w[2] - pw[2]) * tt];
            const xo = pw[0] + (w[0] - pw[0]) * hi, yo = pw[1] + (w[1] - pw[1]) * hi, ownCause = inAct(xo, yo) && !own(xo, yo, pu + (R[k].u - pu) * hi);
            if (pa) { cur.push(X); end(ownCause); } else { sOwn = inAct(pw[0] + (w[0] - pw[0]) * lo, pw[1] + (w[1] - pw[1]) * lo) && !own(pw[0] + (w[0] - pw[0]) * lo, pw[1] + (w[1] - pw[1]) * lo, pu + (R[k].u - pu) * lo); cur.push(X); }
          }
        }
        if (a) cur.push(w);
      }
      end(false);
      // potongan yang terputus karena batas kepemilikan as (sisi dalam tikungan) disambung lewat perpotongan arah ujungnya
      const merged = [];
      for (const pc of pieces) {
        const last = merged[merged.length - 1];
        if (last && last.eOwn && pc.sOwn) {
          const A = last.pts, B = pc.pts, a1 = A[A.length - 1], a0 = A[A.length - 2], b0 = B[0], b1 = B[1];
          const gap = Math.hypot(b0[0] - a1[0], b0[1] - a1[1]), d1 = [a1[0] - a0[0], a1[1] - a0[1]], d2 = [b1[0] - b0[0], b1[1] - b0[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
          let J = null;
          if (Math.abs(den) > 1e-9) { const t = ((b0[0] - a1[0]) * d2[1] - (b0[1] - a1[1]) * d2[0]) / den, u = ((b0[0] - a1[0]) * d1[1] - (b0[1] - a1[1]) * d1[0]) / den; const X = [a1[0] + d1[0] * t, a1[1] + d1[1] * t, (a1[2] + b0[2]) / 2]; if (t >= 0 && u <= 0 && Math.hypot(X[0] - a1[0], X[1] - a1[1]) <= 2 * gap + 3) J = [...A, X, ...B]; }
          if (!J && gap <= 3) J = [...A, ...B];
          if (J) { last.pts = J; last.eOwn = pc.eOwn; continue; }
        }
        merged.push({ ...pc });
      }
      for (const pc of merged) {
        let len = 0; for (let k = 1; k < pc.pts.length; k++) len += Math.hypot(pc.pts[k][0] - pc.pts[k - 1][0], pc.pts[k][1] - pc.pts[k - 1][1]);
        if (len < 1) continue;
        const cl = cleanOpen(pc.pts.map(q => [q[0], q[1], q[2], ''])), fl = o.fillet === false ? cl : roundCorners(cl, o.roundT ?? clamp(uAvg * 0.2, 6, 20), 20);
        feats.push({ code: kk, pts: fl.map(q => [q[0], q[1], q[2]]), minor: len < 4 || cl.length < 3 });
      }
    }
  }
  const cpieces = [];
  if (levLines) for (const ln of levLines) {
    // potong: hanya di daerah aktif (bukan badan jalan) dan jenjang masih di bawah tanah (galian) / di atas tanah (timbunan)
    const L = ln.L, okp = (x, y) => { const c = cellOf(x, y); if (c < 0 || IN[c] !== 1) return false; const e = evalAt(x, y); if (!e || e.road || e.d - e.hinge < HG(ln.cut)) return false; const g = zAt(x, y); return g != null && (ln.cut ? g >= L - 0.02 : L >= g - 0.02); };
    const P = ln.pts, pieces = []; let cur = [];
    for (let k = 0; k < P.length; k++) {
      const a = okp(P[k][0], P[k][1]);
      if (k > 0) {
        const b = okp(P[k - 1][0], P[k - 1][1]);
        if (a !== b) { let lo = 0, hi = 1; for (let it = 0; it < 12; it++) { const mm = (lo + hi) / 2; if (okp(P[k - 1][0] + (P[k][0] - P[k - 1][0]) * mm, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * mm) === b) lo = mm; else hi = mm; } const t = b ? lo : hi; cur.push([P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]); if (b) { pieces.push(cur); cur = []; } }
      }
      if (a) cur.push(P[k]);
    }
    if (cur.length) pieces.push(cur);
    for (const pc of pieces) {
      let len = 0; for (let k = 1; k < pc.length; k++) len += Math.hypot(pc[k][0] - pc[k - 1][0], pc[k][1] - pc[k - 1][1]);
      if (len < 1 || pc.length < 2) continue;
      const mid = pc[pc.length >> 1], nn = F.nearest(mid[0], mid[1]); if (!nn) continue;
      const sd = Math.cos(nn.h) * (mid[1] - nn.y) - Math.sin(nn.h) * (mid[0] - nn.x) > 0 ? 'L' : 'R';
      const idx = simplifyIdx(pc.map(q => [q[0], q[1], L]), 0.03), cl = idx.map(i => [pc[i][0], pc[i][1], L]);
      cpieces.push({ code: ln.kind + '@' + (+L.toFixed(3)) + '_' + sd, pts: cl.map(q => [q[0], q[1], L]) });
    }
  }
  if (levLines) {
    // sambung potongan berkode sama yang ujungnya berimpit (≤ 0,4 m), lalu pangkas telinga & bulatkan sudut
    const all = [...cpieces].map(f => ({ ...f, pts: f.pts.slice(), dead: false }));
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 0.4;
    for (let changed = true; changed;) {
      changed = false;
      for (let a = 0; a < all.length; a++) { const A = all[a]; if (A.dead) continue;
        for (let b = a + 1; b < all.length; b++) { const B = all[b]; if (B.dead || B.code !== A.code) continue;
          const a0 = A.pts[0], a1 = A.pts[A.pts.length - 1], b0 = B.pts[0], b1 = B.pts[B.pts.length - 1];
          let J = null;
          if (near(a1, b0)) J = [...A.pts, ...B.pts.slice(1)]; else if (near(a1, b1)) J = [...A.pts, ...B.pts.slice(0, -1).reverse()];
          else if (near(a0, b1)) J = [...B.pts, ...A.pts.slice(1)]; else if (near(a0, b0)) J = [...B.pts.slice().reverse(), ...A.pts.slice(1)];
          if (J) { A.pts = J; B.dead = true; changed = true; }
        }
      }
    }
    // titik muncul jenjang (berm selebar 0 tepat di garis engsel, stasiun jenjang): ujung kontur yang berhenti di dekat
    // tepi jalan disambung ke titik itu → berm meruncing menyatu tepat ke tepi jalan, crest & toe bertemu di satu titik
    const EM = [];
    stations.forEach((st, i) => { for (const sd of ['L', 'R']) { const P = prof[i][sd]; for (const p of st.sec['tpl' + sd] || []) if (/@/.test(p.code) && Math.abs(p.u) - P.hinge < 0.05) EM.push({ code: p.code + '_' + sd, w: st.sec.world(p) }); } });
    for (const f of all) {
      if (f.dead || !EM.length) continue;
      for (const end of [0, 1]) {
        const q = end ? f.pts[f.pts.length - 1] : f.pts[0]; let best = null, bd = o.emTol ?? 6;
        const eq = evalAt(q[0], q[1]); if (!eq || eq.d - eq.hinge > 1.5) continue;   // hanya ujung yang berhenti dekat tepi jalan
        for (const m of EM) { if (m.code !== f.code) continue; const d = Math.hypot(m.w[0] - q[0], m.w[1] - q[1]); if (d < bd && d > 1e-6) { bd = d; best = m; } }
        if (best) { const P = [best.w[0], best.w[1], q[2]]; if (end) f.pts.push(P); else f.pts.unshift(P); }
      }
    }
    for (const f of all) {
      if (f.dead) continue; let len = 0; for (let k = 1; k < f.pts.length; k++) len += Math.hypot(f.pts[k][0] - f.pts[k - 1][0], f.pts[k][1] - f.pts[k - 1][1]);
      if (len < 1) continue;
      const z = f.pts[0][2], cl = cleanOpen(cutEars(f.pts, o.earChord ?? 4).map(q => [q[0], q[1], z, ''])), fl = o.fillet === false ? cl : roundCorners(cl, o.roundT ?? 8, 20);
      feats.push({ code: f.code, pts: fl.map(q => [q[0], q[1], z]), minor: len < 4 || cl.length < 3 });
    }
  }
  return { feats, inside, cell: h };
}
// SAMBUNG GARIS KORIDOR (topologi rapi untuk lapangan & DTM):
//  1. titik daylight yang berada di garis engsel (lereng setinggi 0) dipindah TEPAT ke garis tepi jalan / kaki tanggul /
//     tepi parit terdekat dengan Z garis itu → daylight tidak memotong tepi jalan;
//  2. garis jenjang (crest / toe) dipotong di perpotongannya dengan daylight, bagian di luar daylight dibuang;
//  3. ujung garis jenjang yang dekat daylight ditarik TEPAT ke daylight dan titiknya disisipkan ke daylight (titik bersama,
//     Z = Z garis jenjang) → tidak ada ujung menggantung, tidak ada breakline bersilangan (sumber spike DTM).
export function stitchCorridor(feats, opt = {}) {
  const snapTol = opt.snapTol ?? 2.5, cs = 8, RV = opt.replaceTol ?? 0.6, exactTol = opt.exactTol ?? 1;
  const ROADC = /^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)_(L|R)$/, BENCH = /^(CREST|TOE)/;
  const day = feats.filter(f => f.code === 'DAY'), road = feats.filter(f => ROADC.test(f.code)), bench = feats.filter(f => BENCH.test(f.code));
  if (!day.length) return feats;
  const key = (i, j) => i + ',' + j;
  const grid = (list) => { const G = new Map(); list.forEach((f, fi) => { for (let k = 1; k < f.pts.length; k++) { const a = f.pts[k - 1], b = f.pts[k]; const i0 = Math.floor(Math.min(a[0], b[0]) / cs), i1 = Math.floor(Math.max(a[0], b[0]) / cs), j0 = Math.floor(Math.min(a[1], b[1]) / cs), j1 = Math.floor(Math.max(a[1], b[1]) / cs); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); let L = G.get(kk); if (!L) G.set(kk, L = []); L.push([fi, k]); } } }); return G; };
  const near = (G, list, x, y, r) => { const out = new Set(); const i0 = Math.floor((x - r) / cs), i1 = Math.floor((x + r) / cs), j0 = Math.floor((y - r) / cs), j1 = Math.floor((y + r) / cs); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const e of G.get(key(i, j)) || []) out.add(e[0] * 1e7 + e[1]); return [...out].map(v => [Math.floor(v / 1e7), v % 1e7]); };
  const proj = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 > 1e-18 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0; const x = a[0] + dx * t, y = a[1] + dy * t; return { t, x, y, z: a[2] + (b[2] - a[2]) * t, d: Math.hypot(p[0] - x, p[1] - y) }; };
  // 1. daylight di engsel → tepat di garis jalan terluar
  if (road.length) {
    const GR = grid(road);
    for (const f of day) {
      if (!f.onHinge) continue;
      f.pts.forEach((p, i) => {
        if (!f.onHinge[i]) return;
        let best = null; for (const [fi, k] of near(GR, road, p[0], p[1], 1.5)) { const q = proj(p, road[fi].pts[k - 1], road[fi].pts[k]); if (q.d <= 1.5 && (!best || q.d < best.d - 1e-9)) best = q; }
        if (best) f.pts[i] = [best.x, best.y, best.z];
      });
      // titik berurutan yang jatuh di tempat yang sama digabung
      const P = [], H = []; f.pts.forEach((p, i) => { const l = P[P.length - 1]; if (l && Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.01) return; P.push(p); H.push(f.onHinge[i]); }); f.pts = P; f.onHinge = H;
    }
  }
  // poligon daylight (genap-ganjil) → uji di dalam daerah desain
  const inDay = (x, y) => { let c = false; for (const f of day) { const q = f.pts; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } } return c; };
  const GD = grid(day);
  const ins = day.map(() => []);   // sisipan per garis daylight: { k (segmen), t, p }
  const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? { t, u } : null; };
  const outBench = [];
  for (const f of bench) {
    // 2. potong di perpotongan dengan daylight
    const cuts = [];   // { k (segmen garis jenjang), t, di (daylight), dk, du }
    for (let k = 1; k < f.pts.length; k++) {
      const a = f.pts[k - 1], b = f.pts[k], cand = new Set();
      for (const e of near(GD, day, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.01)) cand.add(e[0] * 1e7 + e[1]);
      for (const v of cand) { const di = Math.floor(v / 1e7), dk = v % 1e7, P = day[di].pts, x = segX(a, b, P[dk - 1], P[dk]); if (x) cuts.push({ k, t: x.t, di, dk, du: x.u }); }
    }
    cuts.sort((p, q) => p.k - q.k || p.t - q.t);
    const pieces = []; let cur = [f.pts[0]], sCut = null;
    let ci = 0;
    for (let k = 1; k < f.pts.length; k++) {
      const a = f.pts[k - 1], b = f.pts[k];
      while (ci < cuts.length && cuts[ci].k === k) { const c = cuts[ci++], X = [a[0] + (b[0] - a[0]) * c.t, a[1] + (b[1] - a[1]) * c.t, a[2] + (b[2] - a[2]) * c.t]; cur.push(X); pieces.push({ pts: cur, s: sCut, e: c }); cur = [X]; sCut = c; }
      cur.push(b);
    }
    pieces.push({ pts: cur, s: sCut, e: null });
    for (const pc of pieces) {
      const P = pc.pts; let len = 0; for (let k = 1; k < P.length; k++) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
      if (len < 0.5) continue;
      // bagian di luar daylight dibuang (uji di titik tengah panjang)
      let acc = 0, mid = P[0]; for (let k = 1; k < P.length; k++) { const l = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (acc + l >= len / 2) { const t = l > 0 ? (len / 2 - acc) / l : 0; mid = [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]; break; } acc += l; }
      if (pieces.length > 1 && !inDay(mid[0], mid[1])) continue;
      outBench.push({ ...f, pts: P });
    }
  }
  // 3. ujung garis jenjang → titik TEPAT di mana garis memotong tanah (Z garis = Z tanah, dicari ±3–4 m dari ujung),
  //    lalu titik itu disisipkan ke daylight terdekat (titik bersama). Tanpa perpotongan tanah: ditarik ke daylight terdekat.
  const zAt = opt.zAt;
  const refine = (Q) => {   // Q: ujung = titik terakhir; kembalikan Q baru atau null
    if (!zAt || Q.length < 2) return null;
    const n = Q.length, e = Q[n - 1], b = Q[n - 2], L = Math.hypot(e[0] - b[0], e[1] - b[1]); if (L < 1e-9) return null;
    const ux = (e[0] - b[0]) / L, uy = (e[1] - b[1]) / L, gz = (e[2] - b[2]) / L;
    // titik di jarak s dari ujung (s < 0 ke dalam menyusuri garis, s > 0 perpanjangan lurus)
    const at = (sv) => { if (sv >= 0) return [e[0] + ux * sv, e[1] + uy * sv, e[2] + gz * sv]; let acc = 0; for (let k = n - 1; k > 0; k--) { const a = Q[k - 1], c = Q[k], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (acc + l >= -sv) { const t = l > 0 ? (-sv - acc) / l : 0; return [c[0] + (a[0] - c[0]) * t, c[1] + (a[1] - c[1]) * t, c[2] + (a[2] - c[2]) * t]; } acc += l; } return null; };
    const phi = (sv) => { const p = at(sv); if (!p) return null; const g = zAt(p[0], p[1]); return g == null ? null : p[2] - g; };
    let best = null; const step = 0.25;
    for (const dir of [1, -1]) { let s0 = 0, f0 = phi(0); if (f0 == null) return null; if (Math.abs(f0) < 1e-9) return Q; for (let sv = step; sv <= (dir > 0 ? 3 : 4) + 1e-9; sv += step) { const s1 = dir * sv, f1 = phi(s1); if (f1 == null) break; if ((f0 < 0) !== (f1 < 0)) { let lo = s0, hi = s1, flo = f0; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, fm = phi(m); if (fm == null) break; if ((fm < 0) === (flo < 0)) { lo = m; flo = fm; } else hi = m; } const sc = (lo + hi) / 2; if (!best || Math.abs(sc) < Math.abs(best)) best = sc; break; } s0 = s1; f0 = f1; } }
    if (best == null) return null;
    const X = at(best); X[2] = zAt(X[0], X[1]) ?? X[2];
    if (best > 0) return [...Q, X];
    let acc = 0, k = n - 1; for (; k > 0; k--) { const l = Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); if (acc + l >= -best - 1e-9) break; acc += l; }
    const out = Q.slice(0, Math.max(1, k)); if (Math.hypot(X[0] - out[out.length - 1][0], X[1] - out[out.length - 1][1]) > 0.01) out.push(X); else out[out.length - 1] = X;
    return out.length >= 2 ? out : null;
  };
  const crossDay = (a, b, skip) => { for (const [di, k] of near(GD, day, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.01)) { if (skip && di === skip.di && k === skip.k) continue; const P = day[di].pts; if (segX(a, b, P[k - 1], P[k])) return true; } return false; };
  for (const f of outBench) {
    for (const end of [0, 1]) {
      const Q0 = end === 1 ? f.pts : f.pts.slice().reverse(), p0 = Q0[Q0.length - 1];
      let near0 = null; for (const [di, k] of near(GD, day, p0[0], p0[1], snapTol)) { const q = proj(p0, day[di].pts[k - 1], day[di].pts[k]); if (q.d <= snapTol && (!near0 || q.d < near0.d)) near0 = q; }
      if (!near0) continue;   // jauh dari daylight (mis. batas kepemilikan di sisi dalam tikungan) → biarkan
      let Q = refine(Q0) || Q0, p = Q[Q.length - 1];
      let best = null; for (const [di, k] of near(GD, day, p[0], p[1], snapTol)) { const q = proj(p, day[di].pts[k - 1], day[di].pts[k]); if (q.d <= snapTol && (!best || q.d < best.q.d)) best = { di, k, q }; }
      if (best && Q !== Q0 && best.q.d > exactTol) best = null;   // titik tepat terlalu jauh dari daylight → daylight tidak dibengkokkan
      if (!best) { Q = Q0; p = p0; for (const [di, k] of near(GD, day, p[0], p[1], snapTol)) { const q = proj(p, day[di].pts[k - 1], day[di].pts[k]); if (q.d <= snapTol && (!best || q.d < best.q.d)) best = { di, k, q }; } if (!best) continue; }
      const exact = Q !== Q0;
      // titik tepat di tanah disisipkan apa adanya; tanpa itu garis diperpanjang searah ruas terakhir sampai daylight
      // (atau ditarik tegak lurus ke daylight); Z titik bersama = Z garis jenjang (jenjang datar tetap datar)
      let np = exact ? Q[Q.length - 1] : null;
      if (!exact) {
        const e = Q[Q.length - 1], b = Q[Q.length - 2], L = Math.hypot(e[0] - b[0], e[1] - b[1]);
        if (L > 1e-9) { const R = [e[0] + (e[0] - b[0]) / L * snapTol, e[1] + (e[1] - b[1]) / L * snapTol]; let bt = Infinity; for (const [di, k] of near(GD, day, (e[0] + R[0]) / 2, (e[1] + R[1]) / 2, snapTol / 2 + 0.01)) { const P = day[di].pts, x = segX(e, [R[0], R[1], 0], P[k - 1], P[k]); if (x && x.t < bt) { bt = x.t; const X = [e[0] + (R[0] - e[0]) * x.t, e[1] + (R[1] - e[1]) * x.t]; best = { di, k, q: { ...proj(X, P[k - 1], P[k]), x: X[0], y: X[1] } }; np = [X[0], X[1], e[2]]; } } }
        if (!np) np = [best.q.x, best.q.y, e[2]];
        Q = Math.hypot(np[0] - e[0], np[1] - e[1]) < 0.05 ? [...Q.slice(0, -1), np] : [...Q, np];
      }
      const prev = Q[Q.length - 2]; if (prev && crossDay(prev, np, best)) continue;   // jangan melintasi daylight di tempat lain
      f.pts = end === 1 ? Q : Q.slice().reverse();
      ins[best.di].push({ k: best.k, t: best.q.t, p: np });
    }
  }
  // sisipkan titik bersama ke daylight (Z = Z garis jenjang → tidak ada beda Z di titik yang sama)
  day.forEach((f, di) => {
    const L = ins[di]; if (!L.length) return;
    L.sort((a, b) => a.k - b.k || a.t - b.t);
    const P = [f.pts[0]], H = f.onHinge ? [f.onHinge[0]] : null; let li = 0;
    for (let k = 1; k < f.pts.length; k++) {
      while (li < L.length && L[li].k === k) {
        // dekat titik daylight yang ada (≤ 0,3 m) → titik itu yang diganti (tanpa zig-zag); selain itu disisipkan
        const q = L[li++], last = P[P.length - 1], nx = f.pts[k];
        if (Math.hypot(q.p[0] - last[0], q.p[1] - last[1]) < RV) { P[P.length - 1] = [q.p[0], q.p[1], q.p[2]]; if (H) H[H.length - 1] = 0; continue; }
        if (Math.hypot(q.p[0] - nx[0], q.p[1] - nx[1]) < RV) { f.pts[k] = [q.p[0], q.p[1], q.p[2]]; if (f.onHinge) f.onHinge[k] = 0; continue; }
        P.push([q.p[0], q.p[1], q.p[2]]); if (H) H.push(0);
      }
      const b = f.pts[k], last = P[P.length - 1];
      if (Math.hypot(b[0] - last[0], b[1] - last[1]) < 0.01) continue;
      P.push(b); if (H) H.push(f.onHinge[k]);
    }
    // titik sisipan di luar ujung runcing daylight → buang titik tetangga yang membuat garis berlipat (zig-zag)
    const shared = new Set(L.map(q => q.p[0] + ',' + q.p[1])), isS = (p) => shared.has(p[0] + ',' + p[1]);
    const xs = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
    for (let j = 0; j < P.length; j++) {
      if (!isS(P[j])) continue;
      while (j + 2 < P.length && j >= 1 && !isS(P[j + 1]) && xs(P[j - 1], P[j], P[j + 1], P[j + 2])) { P.splice(j + 1, 1); if (H) H.splice(j + 1, 1); }
      while (j >= 2 && j + 1 < P.length && !isS(P[j - 1]) && xs(P[j - 2], P[j - 1], P[j], P[j + 1])) { P.splice(j - 1, 1); if (H) H.splice(j - 1, 1); j--; }
    }
    f.pts = P; if (H) f.onHinge = H;
  });
  // 3c. ujung garis jenjang yang berakhir di tepi jalan (berm meruncing pada jenjang elevasi tetap) → tepat di garis tepi
  //     jalan terluar, titiknya disisipkan ke garis itu (titik bersama) bila Z-nya sama (≤ 0,05 m)
  if (road.length) {
    const GRs = grid(road), rins = road.map(() => []);
    for (const f of outBench) for (const end of [0, 1]) {
      const i = end ? f.pts.length - 1 : 0, p = f.pts[i]; let best = null;
      for (const [ri, k] of near(GRs, road, p[0], p[1], 1.2)) { const q = proj(p, road[ri].pts[k - 1], road[ri].pts[k]); if (q.d <= 1.2 && Math.abs(q.z - p[2]) <= 0.15 && (!best || q.d < best.q.d)) best = { ri, k, q }; }
      if (!best || best.q.d < 1e-6) continue;
      const np = [best.q.x, best.q.y, p[2]], prev = f.pts[end ? f.pts.length - 2 : 1]; if (prev && crossDay(prev, np, null)) continue;
      if (best.q.d < 0.05) f.pts[i] = np; else f.pts = end ? [...f.pts, np] : [np, ...f.pts];
      rins[best.ri].push({ k: best.k, t: best.q.t, p: np });
    }
    road.forEach((f, ri) => { const L = rins[ri]; if (!L.length) return; L.sort((a, b) => a.k - b.k || a.t - b.t); const P = [f.pts[0]]; let li = 0; for (let k = 1; k < f.pts.length; k++) { while (li < L.length && L[li].k === k) { const q = L[li++], last = P[P.length - 1]; if (Math.hypot(q.p[0] - last[0], q.p[1] - last[1]) < 0.01) { P[P.length - 1] = q.p; continue; } if (Math.hypot(q.p[0] - f.pts[k][0], q.p[1] - f.pts[k][1]) < 0.01) { f.pts[k] = q.p; continue; } P.push(q.p); } P.push(f.pts[k]); } f.pts = P; });
  }
  const GD2 = grid(day);   // indeks ulang (titik bersama sudah disisipkan)
  // 3b. JENJANG ELEVASI TETAP yang berdekatan disambung jadi satu garis (kontur gabungan dua lereng): ujung bebas dua garis
  //     dengan elevasi & jenis sama (mis. kaki lereng dua ruas jalan di sisi dalam tikungan, potongan yang terputus batas
  //     kepemilikan as) disambung dengan cara paling pendek: (1) sudut dari perpotongan arah kedua ujung, (2) satu garis
  //     diperpanjang sampai badan garis lain (bagian yang tertimbun dibuang), (3) kedua garis dipotong di perpotongannya.
  //     Sudut sambungan dibulatkan → satu garis halus, tanpa patahan / celah.
  {
    const GR0 = road.length ? grid(road) : null, joinTol = opt.joinTol ?? 15;
    const isLv = (f) => /@/.test(f.code), base = (f) => f.code.replace(/_(L|R)$/, '');
    const onLine = (p) => { for (const [di, k] of near(GD2, day, p[0], p[1], 0.3)) if (proj(p, day[di].pts[k - 1], day[di].pts[k]).d < 0.3) return true; if (GR0) for (const [ri, k] of near(GR0, road, p[0], p[1], 0.3)) if (proj(p, road[ri].pts[k - 1], road[ri].pts[k]).d < 0.3) return true; return false; };
    const sx = (A, B, C, D) => { const r = [B[0] - A[0], B[1] - A[1]], q = [D[0] - C[0], D[1] - C[1]], dn = r[0] * q[1] - r[1] * q[0]; if (Math.abs(dn) < 1e-12) return null; const t = ((C[0] - A[0]) * q[1] - (C[1] - A[1]) * q[0]) / dn, u = ((C[0] - A[0]) * r[1] - (C[1] - A[1]) * r[0]) / dn; return { t, u }; };
    const plen = (P) => { let l = 0; for (let k = 1; k < P.length; k++) l += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); return l; };
    // sinar dari p arah d mengenai polyline Q (Q[0] = ujung yang disambung), dicari dalam lim m pertama Q
    const rayHit = (p, d, Q, maxT, lim) => { let acc = 0, best = null; const R = [p[0] + d[0] * maxT, p[1] + d[1] * maxT]; for (let k = 1; k < Q.length && acc <= lim; k++) { const x = sx(p, R, Q[k - 1], Q[k]); if (x && x.t > 1e-6 && x.t <= 1 && x.u >= 0 && x.u <= 1 && (!best || x.t < best.t)) best = { t: x.t * maxT, k, X: [Q[k - 1][0] + (Q[k][0] - Q[k - 1][0]) * x.u, Q[k - 1][1] + (Q[k][1] - Q[k - 1][1]) * x.u, Q[0][2]] }; acc += Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); } return best; };
    let lines = outBench.slice(), iter = 0;
    const tried = new Set();
    for (; iter < 2000; iter++) {
      const GB = grid(lines);
      const crossesOthers = (P, skip) => { for (let k = 1; k < P.length; k++) { const A = P[k - 1], B = P[k]; for (const [G, list] of [[GB, lines], [GD2, day], ...(GR0 ? [[GR0, road]] : [])]) for (const [fi, j] of near(G, list, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.hypot(B[0] - A[0], B[1] - A[1]) / 2 + 0.01)) { if (list === lines && skip.includes(fi)) continue; const Q = list[fi].pts, x = sx(A, B, Q[j - 1], Q[j]); if (x && x.t > 1e-4 && x.t < 1 - 1e-4 && x.u > 1e-4 && x.u < 1 - 1e-4) return true; } } return false; };
      const ends = [];
      lines.forEach((f, fi) => { if (!isLv(f) || f.pts.length < 2) return; for (const end of [0, 1]) { const P = f.pts, p = end ? P[P.length - 1] : P[0], q = end ? P[P.length - 2] : P[1]; if (onLine(p)) continue; const L = Math.hypot(p[0] - q[0], p[1] - q[1]); if (L < 1e-9) continue; ends.push({ fi, end, p, d: [(p[0] - q[0]) / L, (p[1] - q[1]) / L] }); } });
      let best = null;
      for (let i = 0; i < ends.length; i++) for (let j = 0; j < ends.length; j++) {
        if (i === j) continue; const ea = ends[i], eb = ends[j]; if (ea.fi === eb.fi) continue;
        const fa = lines[ea.fi], fb = lines[eb.fi]; if (base(fa) !== base(fb) || Math.abs(ea.p[2] - eb.p[2]) > 0.01) continue;
        const D = Math.hypot(eb.p[0] - ea.p[0], eb.p[1] - ea.p[1]); if (D > joinTol) continue;
        const key = ea.fi + ':' + ea.end + '|' + eb.fi + ':' + eb.end; if (tried.has(key)) continue;
        // A berakhir di a, B mulai di b
        const A = ea.end ? fa.pts : fa.pts.slice().reverse(), B = eb.end ? fb.pts.slice().reverse() : fb.pts, lim = 3 * D + 15, mT = 1.5 * D + 10;
        const opts = [];
        { const x = sx(ea.p, [ea.p[0] + ea.d[0], ea.p[1] + ea.d[1]], eb.p, [eb.p[0] + eb.d[0], eb.p[1] + eb.d[1]]); if (x && x.t >= 0 && x.u >= 0 && x.t <= mT && x.u <= mT) { const X = [ea.p[0] + ea.d[0] * x.t, ea.p[1] + ea.d[1] * x.t, ea.p[2]]; opts.push({ add: x.t + x.u, pts: [...A, X, ...B], conn: [ea.p, X, eb.p] }); } }
        { const h = rayHit(ea.p, ea.d, B, mT, lim); if (h) opts.push({ add: h.t, pts: [...A, h.X, ...B.slice(h.k)], conn: [ea.p, h.X] }); }
        { const Ar = A.slice().reverse(), h = rayHit(eb.p, eb.d, Ar, mT, lim); if (h) opts.push({ add: h.t, pts: [...Ar.slice(h.k).reverse(), h.X, ...B], conn: [h.X, eb.p] }); }
        { let accA = 0; outer: for (let ka = A.length - 1; ka > 0 && accA <= lim; ka--) { let accB = 0; for (let kb = 1; kb < B.length && accB <= lim; kb++) { const x = sx(A[ka - 1], A[ka], B[kb - 1], B[kb]); if (x && x.t >= 0 && x.t <= 1 && x.u >= 0 && x.u <= 1) { const X = [A[ka - 1][0] + (A[ka][0] - A[ka - 1][0]) * x.t, A[ka - 1][1] + (A[ka][1] - A[ka - 1][1]) * x.t, A[0][2]]; opts.push({ add: 0, pts: [...A.slice(0, ka), X, ...B.slice(kb)], conn: [] }); break outer; } accB += Math.hypot(B[kb][0] - B[kb - 1][0], B[kb][1] - B[kb - 1][1]); } accA += Math.hypot(A[ka][0] - A[ka - 1][0], A[ka][1] - A[ka - 1][1]); } }
        if (!opts.length && D > 0.01) { const ab = [(eb.p[0] - ea.p[0]) / D, (eb.p[1] - ea.p[1]) / D]; if (ea.d[0] * ab[0] + ea.d[1] * ab[1] >= 0.5 && -(eb.d[0] * ab[0] + eb.d[1] * ab[1]) >= 0.5) opts.push({ add: D, pts: [...A, ...B], conn: [ea.p, eb.p] }); }
        for (const o2 of opts) { if (!best || o2.add < best.add) best = { ...o2, ia: ea.fi, ib: eb.fi, key }; }
      }
      if (!best) break;
      tried.add(best.key);
      // bagian yang dibuang tidak boleh terlalu panjang (sambungan tidak masuk akal)
      const removed = plen(lines[best.ia].pts) + plen(lines[best.ib].pts) - plen(best.pts) + best.add;
      if (removed > 3 * joinTol || (best.conn.length && crossesOthers(best.conn, [best.ia, best.ib]))) continue;
      const P = []; for (const q of best.pts) { const l = P[P.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 1e-6) P.push([q[0], q[1], q[2]]); }
      const nf = { ...lines[best.ia], pts: roundCorners(P, opt.joinRound ?? 4, 15) };
      lines = lines.filter((_, i) => i !== best.ia && i !== best.ib); lines.push(nf); tried.clear();
    }
    // penghalusan akhir garis jenjang elevasi tetap (Z konstan → aman digeser sedikit dalam XY): sudut ≥ 12° dibulatkan,
    // lalu 2× pemotongan sudut Chaikin; ujung (di daylight / tepi jalan) tidak bergeser
    if (opt.smoothLevels !== false) lines = lines.map(f => { if (!isLv(f) || f.pts.length < 3) return f; let P = smoothLine(roundCorners(f.pts, opt.levRound ?? 5, 12), opt.levSigma ?? 0, opt.levShift ?? 0.75); for (let it = 0; it < 2; it++) { const Q = [P[0]]; for (let k = 0; k + 1 < P.length; k++) { const a = P[k], b = P[k + 1]; if (k > 0) Q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1], a[2]]); if (k + 2 < P.length) Q.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1], a[2]]); } Q.push(P[P.length - 1]); P = Q; } return { ...f, pts: simplifyIdx(P, 0.02).map(i => P[i]) }; });
    outBench.length = 0; outBench.push(...lines);
  }
  // 4. ujung berm yang berakhir di tengah lereng (mis. jenjang elevasi tetap yang berhenti di dekat ramp, atau pergantian
  //    galian/timbunan): crest & toe berm yang sama (Z sama) ditutup dengan garis penutup → tidak ada ujung menggantung
  // ujung runcing berm: ujung crest & toe elevasi sama yang hampir berimpit (≤ 0,3 m) dijadikan satu titik bersama
  { const E = []; outBench.forEach((f, fi) => { if (f.pts.length < 2) return; for (const end of [0, 1]) E.push({ fi, end }); });
    const P = (e) => e.end ? outBench[e.fi].pts[outBench[e.fi].pts.length - 1] : outBench[e.fi].pts[0];
    const set = (e, q) => { const f = outBench[e.fi]; if (e.end) f.pts[f.pts.length - 1] = q; else f.pts[0] = q; };
    const usedT = new Set();
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], b = E[j]; if (a.fi === b.fi || usedT.has(i) || usedT.has(j)) continue; const fa = outBench[a.fi], fb = outBench[b.fi]; if (fa.code.slice(-2) !== fb.code.slice(-2)) continue; const p = P(a), q = P(b); if (Math.abs(p[2] - q[2]) > 1e-6) continue; const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 1e-9 || d > 0.3) continue; const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2]]; set(a, m); set(b, m); usedT.add(i); usedT.add(j); } }
  const capTol = opt.capTol ?? 8, free = [];
  const GB0 = grid(outBench);
  const GR1 = road.length ? grid(road) : null;
  const touches = (p, fi0) => { for (const [di, k] of near(GD2, day, p[0], p[1], 0.3)) if (proj(p, day[di].pts[k - 1], day[di].pts[k]).d < 0.3) return true; if (GR1) for (const [ri, k] of near(GR1, road, p[0], p[1], 0.3)) if (proj(p, road[ri].pts[k - 1], road[ri].pts[k]).d < 0.3) return true; for (const [fi, k] of near(GB0, outBench, p[0], p[1], 0.3)) if (fi !== fi0 && proj(p, outBench[fi].pts[k - 1], outBench[fi].pts[k]).d < 0.3) return true; return false; };
  outBench.forEach((f, fi) => { for (const end of [0, 1]) { const p = end === 0 ? f.pts[0] : f.pts[f.pts.length - 1]; if (!touches(p, fi)) free.push({ fi, end, p }); } });
  const pairs = [];
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
    const a = free[i], b = free[j]; if (a.fi === b.fi) continue;
    const fa = outBench[a.fi], fb = outBench[b.fi]; if (fa.code.slice(-2) !== fb.code.slice(-2) || fa.code.startsWith('CREST') === fb.code.startsWith('CREST')) continue;   // sisi sama, satu crest satu toe
    const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]); if (d > capTol || Math.abs(a.p[2] - b.p[2]) > 0.04) continue;
    pairs.push({ a, b, d });
  }
  pairs.sort((x, y) => x.d - y.d); const used = new Set(), GB = GB0;
  // garis penutup tidak boleh memotong garis lain (jenjang lain / daylight)
  const crosses = (a, b) => { for (const [G, list] of [[GB, outBench], [GD2, day]]) for (const [fi, k] of near(G, list, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.01)) { const P = list[fi].pts, c = P[k - 1], d = P[k]; const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) continue; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) return true; } return false; };
  const capSegs = [], segHit = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) return false; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6; };
  for (const { a, b } of pairs) {
    const ka = a.fi + ':' + a.end, kb = b.fi + ':' + b.end; if (used.has(ka) || used.has(kb)) continue;
    if (crosses(a.p, b.p) || capSegs.some(([c, d]) => segHit(a.p, b.p, c, d))) continue;
    capSegs.push([a.p, b.p]);
    used.add(ka); used.add(kb);
    const f = outBench[a.fi], q = [b.p[0], b.p[1], b.p[2]];
    f.pts = a.end === 0 ? [q, ...f.pts] : [...f.pts, q];
  }
  for (const f of outBench) { delete f._s; delete f._e; }
  return [...feats.filter(f => !BENCH.test(f.code)), ...outBench];
}
// PENUTUP TOPOLOGI (lintasan terakhir, semua mode jenjang): setiap ujung garis crest / toe harus berakhir TEPAT di garis lain
// — daylight, tepi jalan, atau garis jenjang lain — supaya DTM tidak punya lubang / segitiga liar dan berm bisa dibentuk.
// Urutan untuk tiap ujung bebas: (1) ≤ 0,5 m dari garis lain → ditempelkan; (2) pasangan crest/toe berm yang sama juga bebas
// → ditutup garis penutup (ujung berm); (3) diperpanjang searah garis sampai mengenai garis lain (≤ 15 m); (4) disambung
// lurus ke titik daylight terdekat (≤ 8 m); (5) potongan pendek yang tetap melayang dibuang. Sambungan tidak boleh
// memotong garis lain. Titik sambung disisipkan ke garis sasaran (titik bersama). Z: di daylight dipakai Z jenjang; ke
// garis jenjang / tepi jalan hanya bila beda Z kecil (jenjang datar tetap datar).
export function closeBenchEnds(feats, opt = {}) {
  const ROADC = /^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)_(L|R)$/, BENCH = /^(CREST|TOE)/;
  const L = feats.map(f => ({ f, k: f.code === 'DAY' ? 'day' : ROADC.test(f.code) ? 'road' : BENCH.test(f.code) ? 'bench' : null })).filter(q => q.k);
  const capTol = opt.capTol ?? 8, cs = 6, EPS = 1e-3;
  const isLev = (f) => /@/.test(f.code), kindOf = (f) => f.code.startsWith('CREST') ? 'C' : 'T';
  const berm = (f) => f.code.replace(/^(CREST|TOE)/, '');   // @620_L atau 3_L
  let G = null;
  // indeks kisi; garis yang berubah ditambahkan ulang (entri lama yang basi tetap diuji geometrinya → aman)
  const addLine = (li) => { const P = L[li].f.pts; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k]; for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const kk = i * 100003 + j; let A = G.get(kk); if (!A) G.set(kk, A = []); A.push(li, k); } } };
  const build = () => { G = new Map(); L.forEach((q, li) => addLine(li)); };
  const touch = (...lis) => { for (const li of lis) addLine(li); };
  const segsNear = (x0, y0, x1, y1) => { const out = new Set(); for (let i = Math.floor(Math.min(x0, x1) / cs); i <= Math.floor(Math.max(x0, x1) / cs); i++) for (let j = Math.floor(Math.min(y0, y1) / cs); j <= Math.floor(Math.max(y0, y1) / cs); j++) { const A = G.get(i * 100003 + j); if (A) for (let n = 0; n < A.length; n += 2) if (A[n + 1] < L[A[n]].f.pts.length) out.add(A[n] * 1e7 + A[n + 1]); } return [...out].map(v => [Math.floor(v / 1e7), v % 1e7]); };
  const proj = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 > 1e-18 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0; const x = a[0] + dx * t, y = a[1] + dy * t; return { t, x, y, z: a[2] + (b[2] - a[2]) * t, d: Math.hypot(p[0] - x, p[1] - y) }; };
  const hit = (a, b, c, d) => { const r0 = b[0] - a[0], r1 = b[1] - a[1], q0 = d[0] - c[0], q1 = d[1] - c[1], den = r0 * q1 - r1 * q0; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * q1 - (c[1] - a[1]) * q0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null; };
  // ujung terhubung = ada ruas garis LAIN (bukan ruas ujung itu sendiri) dalam 1 mm
  const endOf = (q, e) => e ? q.f.pts[q.f.pts.length - 1] : q.f.pts[0];
  const connected = (li, e) => { const q = L[li], p = endOf(q, e), n = q.f.pts.length; for (const [lj, k] of segsNear(p[0] - EPS, p[1] - EPS, p[0] + EPS, p[1] + EPS)) { if (lj === li && (e ? k >= n - 2 : k <= 2)) continue; const P = L[lj].f.pts; if (proj(p, P[k - 1], P[k]).d < EPS) return true; } return false; };
  // ruas a→b memotong garis lain? (kecuali sentuhan di titik awal a dan sasaran yang dikecualikan)
  const blocked = (a, b, li, skip) => { for (const [lj, k] of segsNear(a[0], a[1], b[0], b[1])) { if (skip && skip(lj, k)) continue; const P = L[lj].f.pts; const h = hit(a, b, P[k - 1], P[k]); if (!h) continue; if (h.t < 1e-6 && lj === li) continue; if (h.t > 1e-6 && h.t < 1 - 1e-6) return true; if (h.t <= 1e-6 && lj !== li) continue; } return false; };
  const insertAt = (lj, k, pt) => { const P = L[lj].f.pts; if (Math.hypot(P[k - 1][0] - pt[0], P[k - 1][1] - pt[1]) < EPS) { P[k - 1] = [pt[0], pt[1], pt[2], ...P[k - 1].slice(3)]; return; } if (Math.hypot(P[k][0] - pt[0], P[k][1] - pt[1]) < EPS) { P[k] = [pt[0], pt[1], pt[2], ...P[k].slice(3)]; return; } P.splice(k, 0, pt); };
  const setEnd = (li, e, pt, prepend) => { const P = L[li].f.pts; if (prepend) { if (e) P.push(pt); else P.unshift(pt); } else { if (e) P[P.length - 1] = pt; else P[0] = pt; } };
  // Z titik sambung: daylight → Z jenjang; jenjang/jalan → Z sasaran bila beda kecil (garis datar: harus persis sama)
  // (jenjang datar yang menipis ke tepi jalan: titik ujung di tepi jalan memakai Z jalan, beda ≤ 0,3 m = sisa tinggi lereng)
  //  daylight yang berada di garis engsel (menempel tepi jalan) diperlakukan sebagai tepi jalan
  const roadZ = (x, y) => { for (const [lj, k] of segsNear(x - EPS, y - EPS, x + EPS, y + EPS)) { if (L[lj].k !== 'road') continue; const P = L[lj].f.pts, r = proj([x, y], P[k - 1], P[k]); if (r.d < EPS) return r.z; } return null; };
  const zJoin = (q, p, tk, tz, x, y) => { if (tk === 'day') { const rz = x != null ? roadZ(x, y) : null; if (rz == null) return p[2]; tk = 'road'; tz = rz; } const tol = tk === 'road' ? 0.3 : isLev(q.f) ? 1e-6 : 0.15; return Math.abs(tz - p[2]) <= tol ? tz : null; };
  const stat = { snap: 0, cap: 0, ray: 0, day: 0, drop: 0, left: 0 };
  const benchIdx = () => L.map((q, i) => q.k === 'bench' ? i : -1).filter(i => i >= 0);
  // (1) tempel ≤ 0,5 m
  build();
  for (const li of benchIdx()) for (const e of [0, 1]) {
    if (connected(li, e)) continue; const q = L[li], p = endOf(q, e); let best = null;
    for (const [lj, k] of segsNear(p[0] - 0.5, p[1] - 0.5, p[0] + 0.5, p[1] + 0.5)) { if (lj === li) continue; const P = L[lj].f.pts, r = proj(p, P[k - 1], P[k]); if (r.d > 0.5 || (best && r.d >= best.r.d)) continue; const z = zJoin(q, p, L[lj].k, r.z, r.x, r.y); if (z == null) continue; best = { lj, k, r, z }; }
    if (!best) continue;
    const np = [best.r.x, best.r.y, best.z]; if (blocked(p, np, li, (lj) => lj === best.lj)) continue;
    setEnd(li, e, np, best.r.d > 0.05); insertAt(best.lj, best.k, [np[0], np[1], L[best.lj].k === 'day' ? best.z : best.r.z]); stat.snap++; touch(li, best.lj);
  }
  // (2) tutup ujung berm: pasangan crest/toe berm yang sama, keduanya bebas
  const free = []; for (const li of benchIdx()) for (const e of [0, 1]) if (!connected(li, e)) free.push({ li, e });
  const pairs = [];
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
    const a = free[i], b = free[j], fa = L[a.li].f, fb = L[b.li].f; if (a.li === b.li || kindOf(fa) === kindOf(fb) || berm(fa) !== berm(fb)) continue;
    const pa = endOf(L[a.li], a.e), pb = endOf(L[b.li], b.e), d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]); if (d > capTol || Math.abs(pa[2] - pb[2]) > 0.05) continue; pairs.push({ a, b, d });
  }
  pairs.sort((x, y) => x.d - y.d); const usedE = new Set();
  for (const { a, b } of pairs) {
    const ka = a.li + ':' + a.e, kb = b.li + ':' + b.e; if (usedE.has(ka) || usedE.has(kb)) continue;
    const pa = endOf(L[a.li], a.e), pb = endOf(L[b.li], b.e); if (blocked(pa, pb, a.li, (lj, k) => lj === b.li && (b.e ? k === L[b.li].f.pts.length - 1 : k === 1))) continue;
    setEnd(a.li, a.e, [pb[0], pb[1], pb[2]], true); usedE.add(ka); usedE.add(kb); stat.cap++; touch(a.li);
  }
  // (2b) ujung bebas yang pasangannya sudah tersambung: garis penutup ke BADAN garis pasangan (berm ditutup)
  const capToBody = (li, e) => {
    const q = L[li], p = endOf(q, e); let best = null;
    for (const [lj, k] of segsNear(p[0] - capTol, p[1] - capTol, p[0] + capTol, p[1] + capTol)) {
      const g = L[lj].f; if (lj === li || L[lj].k !== 'bench' || kindOf(g) === kindOf(q.f) || berm(g) !== berm(q.f)) continue;
      const P = g.pts, r = proj(p, P[k - 1], P[k]); if (r.d > capTol || Math.abs(r.z - p[2]) > (isLev(q.f) ? 1e-6 : 0.05) || (best && r.d >= best.r.d)) continue; best = { lj, k, r };
    }
    if (!best || best.r.d < EPS) return false;
    const np = [best.r.x, best.r.y, best.r.z]; if (blocked(p, np, li, (lj, k) => lj === best.lj && k === best.k)) return false;
    setEnd(li, e, np, true); insertAt(best.lj, best.k, np); stat.cap++; touch(li, best.lj); return true;
  };
  // (3) perpanjang searah garis, (4) ke daylight terdekat, (5) buang potongan pendek melayang
  const dead = new Set();
  for (const li of benchIdx()) for (const e of [0, 1]) {
    if (dead.has(li) || connected(li, e)) continue; const q = L[li], P = q.f.pts, p = endOf(q, e); if (P.length < 2) continue;
    // arah ujung dari ±2 m terakhir
    let r = e ? P.length - 2 : 1, acc = 0; while (r > 0 && r < P.length - 1 && acc < 2) { acc += Math.hypot(P[r][0] - (e ? P[r + 1] : P[r - 1])[0], P[r][1] - (e ? P[r + 1] : P[r - 1])[1]); if (acc < 2) r += e ? -1 : 1; }
    const o = P[r], dl = Math.hypot(p[0] - o[0], p[1] - o[1]); let done = false;
    if (dl > 1e-6) {
      // (ke daylight boleh sampai 25 m — mis. ujung koridor; ke garis lain 15 m)
      const ux = (p[0] - o[0]) / dl, uy = (p[1] - o[1]) / dl, far = [p[0] + ux * 25, p[1] + uy * 25]; let best = null;
      for (const [lj, k] of segsNear(p[0], p[1], far[0], far[1])) { if (lj === li) continue; const Q = L[lj].f.pts, h = hit(p, far, Q[k - 1], Q[k]); if (!h || h.t < 1e-6) continue; if (!best || h.t < best.h.t) best = { lj, k, h }; }
      if (best && L[best.lj].k !== 'day' && best.h.t * 25 > 15) best = null;
      if (best) { const Q = L[best.lj].f.pts, tz = Q[best.k - 1][2] + (Q[best.k][2] - Q[best.k - 1][2]) * best.h.u, hx = p[0] + (far[0] - p[0]) * best.h.t, hy = p[1] + (far[1] - p[1]) * best.h.t, z = zJoin(q, p, L[best.lj].k, tz, hx, hy);
        if (z != null) { const np = [hx, hy, z]; setEnd(li, e, np, true); insertAt(best.lj, best.k, [np[0], np[1], L[best.lj].k === 'day' ? z : tz]); stat.ray++; done = true; touch(li, best.lj); } }
    }
    if (!done) { let best = null;
      for (const [lj, k] of segsNear(p[0] - 8, p[1] - 8, p[0] + 8, p[1] + 8)) { if (L[lj].k !== 'day') continue; const Q = L[lj].f.pts, rr = proj(p, Q[k - 1], Q[k]); if (rr.d <= 8 && (!best || rr.d < best.rr.d)) best = { lj, k, rr }; }
      if (best && roadZ(best.rr.x, best.rr.y) == null && !blocked(p, [best.rr.x, best.rr.y], li, (lj, k) => lj === best.lj && k === best.k)) { const np = [best.rr.x, best.rr.y, p[2]]; setEnd(li, e, np, true); insertAt(best.lj, best.k, np); stat.day++; done = true; touch(li, best.lj); } }
    if (!done) done = capToBody(li, e);
    if (!done) { let len = 0; for (let k = 1; k < P.length; k++) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if ((len < 8 && !connected(li, 1 - e)) || len < 4 || q.f.minor) { dead.add(li); stat.drop++; } else stat.left++; }
  }
  if (opt.stat) Object.assign(opt.stat, stat);
  const deadF = new Set([...dead].map(i => L[i].f));
  const out = feats.filter(f => !deadF.has(f)); markHinge(out); return out;
}
// tanda titik daylight di garis engsel (menempel garis tepi jalan, Z desain) disusun ulang setelah titik disisipkan
export function markHinge(feats) {
  const ROADC = /^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)_(L|R)$/, cs = 6, G = new Map();
  for (const f of feats) if (ROADC.test(f.code)) for (let k = 1; k < f.pts.length; k++) { const a = f.pts[k - 1], b = f.pts[k]; for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const kk = i * 100003 + j; let A = G.get(kk); if (!A) G.set(kk, A = []); A.push([a, b]); } }
  const on = (p) => { const A = G.get(Math.floor(p[0] / cs) * 100003 + Math.floor(p[1] / cs)) || []; for (const [a, b] of A) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 > 1e-18 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0; if (Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) < 1e-3) return 1; } return 0; };
  // tanda lama (mis. ujung koridor) dipertahankan menurut koordinat; titik baru ditandai bila menempel garis jalan
  for (const f of feats) if (f.code === 'DAY') { const old = new Map(); if (f.onHinge && f._hp) f._hp.forEach((p, i) => { if (f.onHinge[i]) old.set(p[0] + ',' + p[1], 1); }); else if (f.onHinge) f.pts.forEach((p, i) => { if (f.onHinge[i]) old.set(p[0] + ',' + p[1], 1); }); f.onHinge = f.pts.map(p => old.get(p[0] + ',' + p[1]) || on(p)); f._hp = f.pts.slice(); }
}
// BEREskan BENTROKAN BREAKLINE yang tersisa (penyebab galat DTM & spike): garis jenjang × daylight yang bersilangan atau
// bersentuhan di tengah ruas → titik bersama (daylight memakai Z jenjang di titik itu); garis jenjang × tepi jalan yang
// bersilangan → jenjang dipotong, bagian terpanjang dipertahankan; titik jenjang yang menempel tepi jalan dengan beda Z
// besar digeser 5 cm menjauh.
export function fixBenchConflicts(feats, opt = {}) {
  const ROADC = /^(EOP|BUND|BUNDT|BUNDO|DITCH|DITCHB|DITCHO)_(L|R)$/, BENCH = /^(CREST|TOE)/, ZT = opt.ztol ?? 0.05, cs = 6;
  const st = { dayX: 0, dayTouch: 0, roadCut: 0, roadNudge: 0 };
  const hit = (a, b, c, d) => { const r0 = b[0] - a[0], r1 = b[1] - a[1], q0 = d[0] - c[0], q1 = d[1] - c[1], den = r0 * q1 - r1 * q0; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * q1 - (c[1] - a[1]) * q0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den; return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? { t, u } : null; };
  const proj = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; const t = L2 > 1e-18 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0; return { t, d: Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t), z: a[2] + (b[2] - a[2]) * t }; };
  const idx = (list) => { const G = new Map(); list.forEach((f, fi) => { for (let k = 1; k < f.pts.length; k++) { const a = f.pts[k - 1], b = f.pts[k]; for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const kk = i * 100003 + j; let A = G.get(kk); if (!A) G.set(kk, A = []); A.push(fi, k); } } }); return G; };
  const cand = (G, a, b) => { const out = new Set(); for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const A = G.get(i * 100003 + j); if (A) for (let n = 0; n < A.length; n += 2) out.add(A[n] * 1e7 + A[n + 1]); } return [...out].map(v => [Math.floor(v / 1e7), v % 1e7]); };
  const day = feats.filter(f => f.code === 'DAY'), road = feats.filter(f => ROADC.test(f.code));
  let bench = feats.filter(f => BENCH.test(f.code));
  // 0. titik ganda berurutan (XY sama) dalam satu garis dibuang; garis jenjang yang memotong dirinya: simpulnya dibuang
  for (const f of [...bench, ...day]) { const out = [f.pts[0]]; for (let k = 1; k < f.pts.length; k++) { const a = out[out.length - 1], b = f.pts[k]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) continue; out.push(b); } f.pts = out; }
  //    (juga garis tepi jalan di tikungan yang jari-jarinya lebih kecil dari setengah lebar jalan)
  for (const f of [...bench, ...road]) { const R = f.pts.map((w, i) => ({ i, w, u: 0, gap: false })); removeLoops(R); if (R.length !== f.pts.length) { f.pts = R.map(q => q.w); st.loop = (st.loop || 0) + 1; } }
  // 0a. dua garis tepi jalan bersilangan (sambungan pendek saat tanggul / parit muncul-hilang di peralihan galian-timbunan):
  //     ruas yang lebih pendek dibuang (garisnya terbelah di situ)
  for (let it = 0; it < 50; it++) {
    const GR = idx(road); let X = null;
    for (let a = 0; a < road.length && !X; a++) { const P = road[a].pts; for (let k = 1; k < P.length && !X; k++) for (const [b, m] of cand(GR, P[k - 1], P[k])) { if (b === a) continue; const Q = road[b].pts, h = hit(P[k - 1], P[k], Q[m - 1], Q[m]); if (!h) continue; if (Math.abs(P[k - 1][2] + (P[k][2] - P[k - 1][2]) * h.t - Q[m - 1][2] - (Q[m][2] - Q[m - 1][2]) * h.u) <= ZT) continue; X = { a, k, b, m }; break; } }
    if (!X) break;
    const sl = (f, k) => Math.hypot(f.pts[k][0] - f.pts[k - 1][0], f.pts[k][1] - f.pts[k - 1][1]);
    const [ri, k] = sl(road[X.a], X.k) <= sl(road[X.b], X.m) ? [X.a, X.k] : [X.b, X.m];
    const f = road[ri], A = f.pts.slice(0, k), B = f.pts.slice(k);
    f.pts = A.length >= 2 ? A : B; if (A.length >= 2 && B.length >= 2) { const g = { ...f, pts: B }; road.push(g); feats.push(g); }
    if (f.pts.length < 2) { f.pts = []; }
    st.roadX = (st.roadX || 0) + 1;
  }
  // 0b. dua garis jenjang bersilangan dengan beda Z, atau crest & toe berm yang sama bersilangan (berm terbalik): ekor terpendek
  //     dari titik silang dipotong (5 cm sebelum garis lain) — tidak ada breakline bersilang
  for (let it = 0; it < 200; it++) {
    const GB = idx(bench); let X = null;
    for (let bi = 0; bi < bench.length && !X; bi++) { const P = bench[bi].pts; for (let k = 1; k < P.length && !X; k++) for (const [bj, m] of cand(GB, P[k - 1], P[k])) { if (bj === bi) continue; const Q = bench[bj].pts, h = hit(P[k - 1], P[k], Q[m - 1], Q[m]); if (!h) continue; const za = P[k - 1][2] + (P[k][2] - P[k - 1][2]) * h.t, zb = Q[m - 1][2] + (Q[m][2] - Q[m - 1][2]) * h.u; const sameBerm = bench[bi].code.replace(/^(CREST|TOE)/, '') === bench[bj].code.replace(/^(CREST|TOE)/, '') && bench[bi].code[0] !== bench[bj].code[0]; if (Math.abs(za - zb) <= ZT && !sameBerm) continue; X = { bi, k, t: h.t, bj, m, u: h.u }; break; } }
    if (!X) break;
    // panjang ekor tiap garis dari titik silang ke ujung terdekat
    const tail = (P, k, t) => { let a = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) * t, b = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) * (1 - t); for (let q = 1; q < k; q++) a += Math.hypot(P[q][0] - P[q - 1][0], P[q][1] - P[q - 1][1]); for (let q = k + 1; q < P.length; q++) b += Math.hypot(P[q][0] - P[q - 1][0], P[q][1] - P[q - 1][1]); return a <= b ? { len: a, head: true } : { len: b, head: false }; };
    const A = tail(bench[X.bi].pts, X.k, X.t), B = tail(bench[X.bj].pts, X.m, X.u);
    const [ci, ck, ct, T] = A.len <= B.len ? [X.bi, X.k, X.t, A] : [X.bj, X.m, X.u, B];
    const P = bench[ci].pts, a = P[ck - 1], b = P[ck], seg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (T.head) { const t2 = Math.min(1, ct + 0.05 / seg); bench[ci].pts = [[a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2, a[2] + (b[2] - a[2]) * t2], ...P.slice(ck)]; }
    else { const t2 = Math.max(0, ct - 0.05 / seg); bench[ci].pts = [...P.slice(0, ck), [a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2, a[2] + (b[2] - a[2]) * t2]]; }
    if (bench[ci].pts.length < 2) bench.splice(ci, 1);
    st.benchX = (st.benchX || 0) + 1;
  }
  // 1. jenjang × tepi jalan bersilangan → potong jenjang, simpan bagian terpanjang
  { const GR = idx(road), out = [];
    for (const f of bench) {
      let pieces = [f.pts.slice()];
      for (let guard = 0; guard < 6; guard++) {
        let cut = null;
        for (let pi = 0; pi < pieces.length && !cut; pi++) { const P = pieces[pi]; for (let k = 1; k < P.length && !cut; k++) for (const [ri, m] of cand(GR, P[k - 1], P[k])) { const Q = road[ri].pts, h = hit(P[k - 1], P[k], Q[m - 1], Q[m]); if (h) { cut = { pi, k, h }; break; } } }
        if (!cut) break;
        const P = pieces[cut.pi], a = P[cut.k - 1], b = P[cut.k], t = cut.h.t, X = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        // titik potong digeser 5 cm ke sisi masing-masing bagian (tidak menempel garis jalan dengan Z berbeda)
        const back = (from, to) => { const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, s0 = Math.min(0.05, d / 2) / d; return [X[0] + (from[0] - X[0]) * s0, X[1] + (from[1] - X[1]) * s0, X[2]]; };
        pieces.splice(cut.pi, 1, [...P.slice(0, cut.k), back(a, X)], [back(b, X), ...P.slice(cut.k)]); st.roadCut++;
      }
      const len = (P) => { let l = 0; for (let k = 1; k < P.length; k++) l += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); return l; };
      pieces.sort((x, y) => len(y) - len(x)); f.pts = pieces[0]; if (len(f.pts) > 0.5) out.push(f);
    }
    bench = out; }
  // 2. titik jenjang yang menempel tepi jalan (≤ 1 mm) dengan beda Z > toleransi → geser 5 cm menjauh dari garis jalan
  { const GR = idx(road);
    for (const f of bench) f.pts.forEach((p, i) => { for (const [ri, m] of cand(GR, [p[0] - 1e-3, p[1] - 1e-3], [p[0] + 1e-3, p[1] + 1e-3])) { const Q = road[ri].pts, r = proj(p, Q[m - 1], Q[m]); if (r.d < 1e-3 && Math.abs(r.z - p[2]) > 0.3) { const o = f.pts[i === 0 ? 1 : i - 1]; if (!o) continue; const d = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1, s0 = Math.min(0.05, d / 2) / d; f.pts[i] = [p[0] + (o[0] - p[0]) * s0, p[1] + (o[1] - p[1]) * s0, p[2]]; st.roadNudge++; break; } } }); }
  // 3. jenjang × daylight: perpotongan & sentuhan di tengah ruas → titik bersama dengan Z jenjang
  { const GB = idx(bench), ins = day.map(() => []);
    day.forEach((D, di) => { const Q = D.pts; for (let m = 1; m < Q.length; m++) for (const [bi, k] of cand(GB, Q[m - 1], Q[m])) { const P = bench[bi].pts, h = hit(P[k - 1], P[k], Q[m - 1], Q[m]); if (!h) continue; const z = P[k - 1][2] + (P[k][2] - P[k - 1][2]) * h.t, zd = Q[m - 1][2] + (Q[m][2] - Q[m - 1][2]) * h.u; if (Math.abs(z - zd) <= ZT) continue; const X = [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * h.t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * h.t, z]; ins[di].push({ m, u: h.u, X }); (bench[bi]._ins || (bench[bi]._ins = [])).push({ k, t: h.t, X }); st.dayX++; } });
    // sentuhan: titik jenjang di ruas daylight
    const GD = idx(day);
    bench.forEach((f) => f.pts.forEach((p) => { for (const [di, m] of cand(GD, [p[0] - 1e-3, p[1] - 1e-3], [p[0] + 1e-3, p[1] + 1e-3])) { const Q = day[di].pts, r = proj(p, Q[m - 1], Q[m]); if (r.d < 1e-3 && Math.abs(r.z - p[2]) > ZT) { if (r.t < 1e-9) Q[m - 1] = [Q[m - 1][0], Q[m - 1][1], p[2]]; else if (r.t > 1 - 1e-9) Q[m] = [Q[m][0], Q[m][1], p[2]]; else ins[di].push({ m, u: r.t, X: [p[0], p[1], p[2]] }); st.dayTouch++; } } }));
    // titik daylight di ruas jenjang → Z daylight = Z jenjang
    day.forEach((D) => D.pts.forEach((q, qi) => { for (const [bi, k] of cand(GB, [q[0] - 1e-3, q[1] - 1e-3], [q[0] + 1e-3, q[1] + 1e-3])) { const P = bench[bi].pts, r = proj(q, P[k - 1], P[k]); if (r.d < 1e-3 && Math.abs(r.z - q[2]) > ZT) { D.pts[qi] = [q[0], q[1], r.z]; if (r.t > 1e-9 && r.t < 1 - 1e-9) (bench[bi]._ins || (bench[bi]._ins = [])).push({ k, t: r.t, X: [q[0], q[1], r.z] }); st.dayTouch++; break; } } }));
    const apply = (P, L, kk, tt) => { if (!L || !L.length) return P; L.sort((a, b) => a[kk] - b[kk] || a[tt] - b[tt]); const out = [P[0]]; let li = 0; for (let k = 1; k < P.length; k++) { while (li < L.length && L[li][kk] === k) out.push(L[li++].X); out.push(P[k]); } return out; };
    day.forEach((D, di) => { D.pts = apply(D.pts, ins[di], 'm', 'u'); });
    bench.forEach((f) => { if (f._ins) { f.pts = apply(f.pts, f._ins, 'k', 't'); delete f._ins; } });
  }
  // 3b. titik daylight yang berimpit titik jenjang / jalan (XY sama, Z beda) → Z daylight disamakan
  { const H = new Map(), kk = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000);
    for (const f of [...road, ...bench]) for (const p of f.pts) if (!H.has(kk(p))) H.set(kk(p), p[2]);
    for (const D of day) D.pts = D.pts.map(q => { const z = H.get(kk(q)); if (z != null && Math.abs(z - q[2]) > ZT) { st.dayDup = (st.dayDup || 0) + 1; return [q[0], q[1], z, ...q.slice(3)]; } return q; }); }
  // 4. daylight × tepi jalan (daylight di garis engsel): titik daylight yang menempel / memotong garis jalan memakai Z jalan
  { const GR = idx(road);
    for (const D of day) {
      const out = [D.pts[0]];
      for (let m = 1; m < D.pts.length; m++) {
        const a = D.pts[m - 1], b = D.pts[m], X = [];
        for (const [ri, k] of cand(GR, a, b)) { const Q = road[ri].pts, h = hit(a, b, Q[k - 1], Q[k]); if (!h) continue; const zr = Q[k - 1][2] + (Q[k][2] - Q[k - 1][2]) * h.u, zd = a[2] + (b[2] - a[2]) * h.t; if (Math.abs(zr - zd) <= ZT) continue; X.push({ t: h.t, p: [a[0] + (b[0] - a[0]) * h.t, a[1] + (b[1] - a[1]) * h.t, zr], ri, k, u: h.u }); }
        X.sort((x, y) => x.t - y.t); for (const x of X) { out.push(x.p); (road[x.ri]._ins || (road[x.ri]._ins = [])).push({ k: x.k, t: x.u, X: x.p }); st.dayRoad = (st.dayRoad || 0) + 1; }
        out.push(b);
      }
      D.pts = out;
      D.pts.forEach((q, qi) => { for (const [ri, k] of cand(GR, [q[0] - 1e-3, q[1] - 1e-3], [q[0] + 1e-3, q[1] + 1e-3])) { const Q = road[ri].pts, r = proj(q, Q[k - 1], Q[k]); if (r.d < 1e-3 && Math.abs(r.z - q[2]) > ZT) { D.pts[qi] = [q[0], q[1], r.z]; if (r.t > 1e-9 && r.t < 1 - 1e-9) (road[ri]._ins || (road[ri]._ins = [])).push({ k, t: r.t, X: [q[0], q[1], r.z] }); st.dayRoad = (st.dayRoad || 0) + 1; break; } } });
    }
    const apply = (P, L) => { L.sort((a, b) => a.k - b.k || a.t - b.t); const out = [P[0]]; let li = 0; for (let k = 1; k < P.length; k++) { while (li < L.length && L[li].k === k) out.push(L[li++].X); out.push(P[k]); } return out; };
    for (const f of road) if (f._ins) { f.pts = apply(f.pts, f._ins); delete f._ins; }
  }
  // 4b. daylight yang berjalan sangat dekat (≤ 0,3 m) garis jenjang dengan Z berbeda → segitiga hampir tegak (spike).
  //     Daylight ditempelkan ke garis jenjang (titik daylight dipindah ke garis jenjang, titik jenjang disisipkan ke daylight),
  //     hanya bila ruas daylight yang baru tidak memotong garis jenjang / jalan / daylight lain
  { const SN = opt.daySnap ?? 0.3, GB = idx(bench), GDy = idx(day), GRo = idx(road), dins = day.map(() => []);
    const clear = (o, np, di, skipM) => {
      for (const [G, list] of [[GB, bench], [GRo, road]]) for (const [li, k] of cand(G, o, np)) { const P = list[li].pts; if (k >= P.length) continue; const h = hit(o, np, P[k - 1], P[k]); if (h && h.t < 1 - 1e-6) return false; }
      for (const [dj, m] of cand(GDy, o, np)) { const Q = day[dj].pts; if (m >= Q.length || (dj === di && Math.abs(m - skipM) <= 2)) continue; if (hit(o, np, Q[m - 1], Q[m])) return false; }
      return true;
    };
    day.forEach((D, di) => D.pts.forEach((q, qi) => { let best = null; for (const [bi, k] of cand(GB, [q[0] - SN, q[1] - SN], [q[0] + SN, q[1] + SN])) { const P = bench[bi].pts; if (k >= P.length) continue; const r = proj(q, P[k - 1], P[k]); if (r.d <= SN && r.d > 1e-4 && Math.abs(r.z - q[2]) > ZT && (!best || r.d < best.r.d)) best = { r, P, k }; }
      if (!best) return; const a = best.P[best.k - 1], b = best.P[best.k], t = best.r.t, np = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, best.r.z, ...q.slice(3)];
      if ([D.pts[qi - 1], D.pts[qi + 1]].filter(Boolean).every(o => clear(o, np, di, qi))) { D.pts[qi] = np; st.daySlv = (st.daySlv || 0) + 1; } }));
    bench.forEach((f) => f.pts.forEach((p) => { for (const [di, m] of cand(GDy, [p[0] - SN, p[1] - SN], [p[0] + SN, p[1] + SN])) { const Q = day[di].pts; if (m >= Q.length) continue; const r = proj(p, Q[m - 1], Q[m]); if (r.d <= SN && r.d > 1e-4 && r.t > 1e-6 && r.t < 1 - 1e-6 && Math.abs(r.z - p[2]) > ZT && clear(Q[m - 1], p, di, m) && clear(Q[m], p, di, m)) { dins[di].push({ m, t: r.t, X: [p[0], p[1], p[2]] }); st.daySlv = (st.daySlv || 0) + 1; break; } } }));
    day.forEach((D, di) => { const Lq = dins[di]; if (!Lq.length) return; Lq.sort((a, b) => a.m - b.m || a.t - b.t); const out = [D.pts[0]]; let q = 0; for (let k = 1; k < D.pts.length; k++) { while (q < Lq.length && Lq[q].m === k) out.push(Lq[q++].X); out.push(D.pts[k]); } D.pts = out; });
    // simpul kecil daylight yang mungkin terbentuk dibuang
    for (const D of day) { const R = D.pts.map((w, i) => ({ i, w, u: 0, gap: false })); removeLoops(R); if (R.length !== D.pts.length) { D.pts = R.map(q => q.w); st.dayLoop = (st.dayLoop || 0) + 1; } }
  }
  // 5. konsistensi titik: titik di XY yang sama memakai satu Z (Z jalan bila ada, lalu Z jenjang); titik yang menempel
  //    di tengah ruas garis jalan / jenjang lain disisipkan ke ruas itu dengan Z yang sama
  { const KEY = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000), Z = new Map();
    for (const f of road) for (const p of f.pts) if (!Z.has(KEY(p))) Z.set(KEY(p), p[2]);
    for (const f of bench) for (const p of f.pts) if (!Z.has(KEY(p))) Z.set(KEY(p), p[2]);
    for (const f of [...bench, ...day]) f.pts = f.pts.map(p => { const z = Z.get(KEY(p)); if (z != null && Math.abs(z - p[2]) > ZT) { st.zfix = (st.zfix || 0) + 1; return [p[0], p[1], z, ...p.slice(3)]; } return p; });
    const lines = [...road, ...bench], GL = idx(lines), ins = lines.map(() => []);
    for (const f of [...bench, ...day]) f.pts = f.pts.map(p => {
      for (const [li, k] of cand(GL, [p[0] - 1e-3, p[1] - 1e-3], [p[0] + 1e-3, p[1] + 1e-3])) { const g = lines[li]; if (g === f) continue; const Q = g.pts, r = proj(p, Q[k - 1], Q[k]); if (r.d >= 1e-3 || r.t < 1e-6 || r.t > 1 - 1e-6 || Math.abs(r.z - p[2]) <= ZT) continue; ins[li].push({ k, t: r.t, X: [p[0], p[1], r.z] }); st.onseg = (st.onseg || 0) + 1; return [p[0], p[1], r.z, ...p.slice(3)]; }
      return p; });
    lines.forEach((g, li) => { const Lq = ins[li]; if (!Lq.length) return; Lq.sort((a, b) => a.k - b.k || a.t - b.t); const out = [g.pts[0]]; let q = 0; for (let k = 1; k < g.pts.length; k++) { while (q < Lq.length && Lq[q].k === k) out.push(Lq[q++].X); out.push(g.pts[k]); } g.pts = out; });
    // titik jenjang di tengah ruas daylight → disisipkan ke daylight dengan Z jenjang
    const GDz = idx(day), dz = day.map(() => []);
    for (const f of bench) for (const p of f.pts) for (const [di, m] of cand(GDz, [p[0] - 1e-3, p[1] - 1e-3], [p[0] + 1e-3, p[1] + 1e-3])) { const Q = day[di].pts, r = proj(p, Q[m - 1], Q[m]); if (r.d < 1e-3 && r.t > 1e-6 && r.t < 1 - 1e-6 && Math.abs(r.z - p[2]) > ZT) { dz[di].push({ k: m, t: r.t, X: [p[0], p[1], p[2]] }); st.onseg = (st.onseg || 0) + 1; break; } }
    day.forEach((g, di) => { const Lq = dz[di]; if (!Lq.length) return; Lq.sort((a, b) => a.k - b.k || a.t - b.t); const out = [g.pts[0]]; let q = 0; for (let k = 1; k < g.pts.length; k++) { while (q < Lq.length && Lq[q].k === k) out.push(Lq[q++].X); out.push(g.pts[k]); } g.pts = out; });
  }
  if (opt.stat) Object.assign(opt.stat, st);
  markHinge(feats);
  return [...feats.filter(f => !BENCH.test(f.code) && f.pts.length >= 2), ...bench];
}
// domain koridor (untuk DTM): poligon antar stasiun berurutan per sisi (as → ujung penampang, lewat titik keluar-tanah garis
// jenjang); titik diuji terhadap poligon di sekitar stasiun pemilik (as terdekat) → sama persis dengan garis daylight
function corridorDomain(stations, F, cross) {
  const S = stations.map(st => st.s);
  const ends = stations.map(st => { const L = st.sec.line; return { c: [st.x, st.y], L: st.sec.world(L[0]), R: st.sec.world(L[L.length - 1]) }; });
  const polys = [];
  for (let j = 0; j + 1 < stations.length; j++) {
    const a = ends[j], b = ends[j + 1], row = {};
    for (const sd of ['L', 'R']) { const l = cross.get(j + '|' + sd) || []; row[sd] = [a.c, b.c, b[sd], ...l.slice().reverse().map(c => c.p), a[sd]]; }
    polys.push(row);
  }
  const inPoly = (x, y, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  return (x, y) => {
    const n = F.nearest(x, y); if (!n) return false;
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= n.s) lo = m; else hi = m; }
    for (let j = Math.max(0, lo - 3); j <= Math.min(polys.length - 1, lo + 3); j++) if (inPoly(x, y, polys[j].L) || inPoly(x, y, polys[j].R)) return true;
    return false;
  };
}
// penghalusan Gauss sepanjang garis (sigma m), geser tiap titik dibatasi maxShift m, ujung tetap (bobot naik di 2·sigma
// pertama / terakhir) → kelokan kecil akibat naik-turun profil jalan hilang tanpa menggeser garis jauh dari desain
export function smoothLine(P, sigma = 6, maxShift = 0.75) {
  if (P.length < 3 || !(sigma > 0)) return P;
  const R = []; let acc = 0; R.push({ p: P[0], s: 0 });
  for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.ceil(L / 1)); for (let j = 1; j <= n; j++) R.push({ p: [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, a[2] + (b[2] - a[2]) * j / n], s: acc + L * j / n }); acc += L; }
  const tot = acc; if (tot < 4 * sigma) return P;
  const out = R.map((r, i) => {
    let sx = 0, sy = 0, sw = 0;
    for (let j = i; j >= 0 && r.s - R[j].s <= 3 * sigma; j--) { const w = Math.exp(-((r.s - R[j].s) ** 2) / (2 * sigma * sigma)); sx += R[j].p[0] * w; sy += R[j].p[1] * w; sw += w; }
    for (let j = i + 1; j < R.length && R[j].s - r.s <= 3 * sigma; j++) { const w = Math.exp(-((R[j].s - r.s) ** 2) / (2 * sigma * sigma)); sx += R[j].p[0] * w; sy += R[j].p[1] * w; sw += w; }
    let dx = sx / sw - r.p[0], dy = sy / sw - r.p[1]; const d = Math.hypot(dx, dy); if (d > maxShift) { dx *= maxShift / d; dy *= maxShift / d; }
    const e = Math.min(1, Math.min(r.s, tot - r.s) / (2 * sigma)); return [r.p[0] + dx * e, r.p[1] + dy * e, r.p[2]];
  });
  out[0] = P[0]; out[out.length - 1] = P[P.length - 1];
  return out;
}
// bulatkan sudut tajam garis jenjang: belokan terkumpul ≥ minTurn dalam jarak pendek diganti kurva Bézier kuadrat yang
// menyinggung garis di titik sejauh T sebelum & sesudah sudut (ujung garis tetap) → garis jenjang halus, tanpa patahan V
export function roundCorners(P, T = 6, minTurn = 20) {
  if (P.length < 3) return P;
  const n = P.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = cum[n - 1]; if (L < 3 * T) T = L / 3; if (T < 0.5) return P;
  const at = (d) => { d = clamp(d, 0, L); let i = 1; while (i < n - 1 && cum[i] < d) i++; const t = cum[i] > cum[i - 1] ? (d - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0; return { i, p: [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, P[i - 1][2] + (P[i][2] - P[i - 1][2]) * t], dir: Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]) }; };
  const turnAt = (i) => { const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), b = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]); let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  // titik sudut: belokan tunggal besar
  const corners = []; for (let i = 1; i < n - 1; i++) if (Math.abs(turnAt(i)) >= minTurn * D2R) corners.push(i);
  if (!corners.length) return P;
  const out = []; let last = 0;   // indeks titik asli berikutnya yang belum dipakai
  for (const ci of corners) {
    const dc = cum[ci]; if (dc - T < cum[last] - 1e-9 || dc + T > L) continue;
    const a = at(dc - T), b = at(dc + T);
    for (let k = last; k < a.i; k++) out.push(P[k]);
    // titik kontrol = perpotongan garis singgung
    const d1 = [Math.cos(a.dir), Math.sin(a.dir)], d2 = [Math.cos(b.dir), Math.sin(b.dir)], den = d1[0] * d2[1] - d1[1] * d2[0];
    let C = [P[ci][0], P[ci][1]];
    if (Math.abs(den) > 1e-6) { const t = ((b.p[0] - a.p[0]) * d2[1] - (b.p[1] - a.p[1]) * d2[0]) / den; if (t > 0 && t < 3 * T) C = [a.p[0] + d1[0] * t, a.p[1] + d1[1] * t]; }
    const m = 8; for (let k = 0; k <= m; k++) { const t = k / m, u = 1 - t; out.push([u * u * a.p[0] + 2 * u * t * C[0] + t * t * b.p[0], u * u * a.p[1] + 2 * u * t * C[1] + t * t * b.p[1], a.p[2] + (b.p[2] - a.p[2]) * t]); }
    last = b.i;
  }
  for (let k = last; k < n; k++) out.push(P[k]);
  return out;
}
// haluskan sudut tajam garis jenjang dengan busur kecil (radius r, dikecilkan bila segmen pendek); ujung tetap
export function filletLine(P, r, minDefl = 12) {
  if (P.length < 3 || !(r > 0)) return P;
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 < 1e-6 || l2 < 1e-6) { out.push(b); continue; }
    const u1 = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], u2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2];
    let d = Math.atan2(u1[0] * u2[1] - u1[1] * u2[0], u1[0] * u2[0] + u1[1] * u2[1]);
    if (Math.abs(d) < minDefl * D2R) { out.push(b); continue; }
    const tn = Math.tan(Math.abs(d) / 2), rr = Math.min(r, 0.45 * Math.min(l1, l2) / tn), T = rr * tn;
    if (rr < 0.2) { out.push(b); continue; }
    const p1 = [b[0] - u1[0] * T, b[1] - u1[1] * T], sgn = Math.sign(d);
    const cx = p1[0] - u1[1] * rr * sgn, cy = p1[1] + u1[0] * rr * sgn, a0 = Math.atan2(p1[1] - cy, p1[0] - cx);
    const k = Math.max(2, Math.ceil(Math.abs(d) / (10 * D2R)));
    const z1 = b[2] + (a[2] - b[2]) * (T / l1), z2 = b[2] + (c[2] - b[2]) * (T / l2);
    for (let m = 0; m <= k; m++) { const t = m / k, ang = a0 + d * t; out.push([cx + rr * Math.cos(ang), cy + rr * Math.sin(ang), z1 + (z2 - z1) * t]); }
  }
  out.push(P[P.length - 1]);
  return out;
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
// Kemiringan (serong) garis jenjang terhadap jalan: sudut θ antara tiap ruas crest / toe dan ruas as jalan terdekat.
// Lereng dibentuk dengan templat yang tegak lurus jalan; bila garis jenjang menyerong θ, muka lereng sebenarnya
// (tegak lurus garis jenjang) lebih curam: tan(a') = tan(a) / cos θ, dan berm sebenarnya lebih sempit: w' = w · cos θ.
// Hasil per sisi (galian = di atas as, timbunan = di bawah as): panjang, bagian > 10° / > 20°, persentil 95 θ (berbobot panjang).
export function benchSkew(C) {
  const CL = (C.feats || []).find(f => f.code === 'CL'); if (!CL || CL.pts.length < 2) return null;
  const Q = CL.pts, cs = 25, G = new Map(), key = (i, j) => i + ',' + j;
  for (let k = 1; k < Q.length; k++) { const a = Q[k - 1], b = Q[k]; for (let i = Math.floor(Math.min(a[0], b[0]) / cs); i <= Math.floor(Math.max(a[0], b[0]) / cs); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / cs); j <= Math.floor(Math.max(a[1], b[1]) / cs); j++) { const kk = key(i, j); if (!G.has(kk)) G.set(kk, []); G.get(kk).push(k); } }
  const nearest = (x, y) => { let best = -1, bd = Infinity, bt = 0;
    for (let R = 2; R <= 14 && best < 0; R += 4) for (let i = Math.floor(x / cs) - R; i <= Math.floor(x / cs) + R; i++) for (let j = Math.floor(y / cs) - R; j <= Math.floor(y / cs) + R; j++) for (const k of G.get(key(i, j)) || []) {
      const a = Q[k - 1], b = Q[k], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = (a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2; if (d < bd) { bd = d; best = k; bt = t; } }
    return best < 0 ? null : { k: best, t: bt }; };
  const acc = { cut: [], fill: [] };
  for (const f of C.feats) {
    if (!/^(CREST|TOE)/.test(f.code) || f.minor) continue; const P = f.pts;
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const tot = cum[cum.length - 1];
    if (tot < 10) continue;                                                       // potongan pendek / penutup berm tidak dinilai
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
      if (cum[i] < 3 || cum[i - 1] > tot - 3) continue;                           // 3 m di ujung (sambungan ke daylight / tepi jalan)
      const nb = nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (!nb) continue;
      const c0 = Q[nb.k - 1], c1 = Q[nb.k], ex = c1[0] - c0[0], ey = c1[1] - c0[1], eL = Math.hypot(ex, ey); if (eL < 1e-9) continue;
      const sn = Math.abs(ex * (b[1] - a[1]) - ey * (b[0] - a[0])) / (eL * L), th = Math.asin(Math.min(1, sn)) * 180 / Math.PI;
      const zc = c0[2] + (c1[2] - c0[2]) * nb.t; acc[(a[2] + b[2]) / 2 >= zc ? 'cut' : 'fill'].push([th, L]);
    }
  }
  const sum = (arr) => { const len = arr.reduce((t, v) => t + v[1], 0); if (len < 50) return null; const s = arr.slice().sort((p, q) => p[0] - q[0]);
    let c = 0, p95 = 0; for (const [th, L] of s) { c += L; if (c >= 0.95 * len) { p95 = th; break; } }
    const fr = (lim) => arr.reduce((t, v) => t + (v[0] > lim ? v[1] : 0), 0) / len;
    return { len, f10: fr(10), f20: fr(20), p95 }; };
  return { cut: sum(acc.cut), fill: sum(acc.fill) };
}
// sudut muka lereng & lebar berm sebenarnya bila garis jenjang menyerong θ° terhadap arah templat
export const skewTrue = (a, w, th) => { const c = Math.cos(Math.min(89, th) * Math.PI / 180); return { a: Math.atan(Math.tan(Math.min(89.9, a) * Math.PI / 180) / c) * 180 / Math.PI, w: w * c }; };

export function corridorTIN(feats, C = null) {
  const lines = feats.filter(f => f.pts.length >= 2 && !/^WALL/.test(f.code)).map(f => ({ pts: f.pts.map(p => [p[0], p[1], p[2]]), closed: false, hard: true }));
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

// DTM AKHIR = topo di luar daerah desain + desain di dalamnya (tanpa lubang, siap untuk volume / kontur / pit).
// Dulu hanya TITIK topo yang diambil lalu ditriangulasi ulang bersama garis desain: garis situasi topo (kontur, crest / toe,
// jalan lama, breakline) hilang — titiknya tersambung sembarang sehingga permukaan di luar desain bergeser.
// Sekarang seperti "paste surface": segitiga DESAIN dipakai persis (= DTM desain), segitiga TOPO yang tidak bersentuhan
// dengan desain dipakai persis (garis situasi utuh), dan hanya celah di antaranya yang ditriangulasi dengan breakline:
// tepi desain, tepi topo yang dipertahankan, sisi topo di celah, dan sisi topo yang terpotong tepi desain (dari ujung luar
// sampai titik potong; Z titik potong = Z tepi desain). Titik potong di tepi desain memecah segitiga desain tanpa mengubah
// bidangnya.
export function mergedTIN(feats, C, topo) {
  const D = corridorTIN(feats, C), DP = D.pts, DT = D.tris, P = topo.pts, Tt = topo.tris, nT = Tt.length / 3;
  const dix = new TinIndex({ pts: DP, tris: DT }), ix = new TinIndex(topo);
  // tepi daerah desain = sisi segitiga desain yang hanya dimiliki satu segitiga
  const ND = DP.length + 1, ekD = (i, j) => (i < j ? i * ND + j : j * ND + i), own = new Map();
  for (let t = 0; t < DT.length / 3; t++) for (let k = 0; k < 3; k++) { const key = ekD(DT[3 * t + k], DT[3 * t + (k + 1) % 3]); const o = own.get(key); own.set(key, o == null ? t : -1); }
  const segs = []; for (const [key, t] of own) if (t >= 0) segs.push({ a: Math.floor(key / ND), b: key % ND, t });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of segs) for (const v of [DP[g.a], DP[g.b]]) { x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]); }
  const cs = Math.max(2, Math.sqrt(Math.max(1, (x1 - x0) * (y1 - y0)) / Math.max(1, segs.length)) * 2), nx = Math.max(1, Math.ceil((x1 - x0) / cs) + 1), ny = Math.max(1, Math.ceil((y1 - y0) / cs) + 1);
  const grid = new Map(), cellsOf = (ax, ay, bx, by, f) => { if (!segs.length) return; const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / cs)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) - x0) / cs)), j0 = Math.max(0, Math.floor((Math.min(ay, by) - y0) / cs)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) - y0) / cs)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i); };
  segs.forEach((g, k) => cellsOf(DP[g.a][0], DP[g.a][1], DP[g.b][0], DP[g.b][1], (c) => { let L = grid.get(c); if (!L) grid.set(c, (L = [])); L.push(k); }));
  const E = 1e-9, orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const segX = (p, q, a, b) => { const d1 = orient(p, q, a), d2 = orient(p, q, b), d3 = orient(a, b, p), d4 = orient(a, b, q); if (((d1 > E && d2 < -E) || (d1 < -E && d2 > E)) && ((d3 > E && d4 < -E) || (d3 < -E && d4 > E))) return true;
    const on = (u, v, w, d) => Math.abs(d) <= E * Math.max(1, Math.hypot(v[0] - u[0], v[1] - u[1])) && Math.min(u[0], v[0]) - 1e-6 <= w[0] && w[0] <= Math.max(u[0], v[0]) + 1e-6 && Math.min(u[1], v[1]) - 1e-6 <= w[1] && w[1] <= Math.max(u[1], v[1]) + 1e-6;
    return on(p, q, a, d1) || on(p, q, b, d2) || on(a, b, p, d3) || on(a, b, q, d4); };
  const inTri = (p, a, b, c) => { const d1 = orient(a, b, p), d2 = orient(b, c, p), d3 = orient(c, a, p); return !((d1 < -E || d2 < -E || d3 < -E) && (d1 > E || d2 > E || d3 > E)); };
  const near = (ax, ay, bx, by, f) => { const seen = new Set(); let stop = false; cellsOf(ax, ay, bx, by, (cell) => { if (stop) return; const L = grid.get(cell); if (L) for (const k of L) { if (seen.has(k)) continue; seen.add(k); if (f(k) === true) { stop = true; return; } } }); };
  const hitDesign = (a, b, c) => { let hit = false; near(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), (k) => { const p = DP[segs[k].a], q = DP[segs[k].b]; if (inTri(p, a, b, c) || inTri(q, a, b, c) || segX(p, q, a, b) || segX(p, q, b, c) || segX(p, q, c, a)) return (hit = true); }); return hit; };
  // 1) segitiga topo yang dipertahankan: tidak ada titik di daerah desain & tidak tersentuh tepi desain
  const inP = new Uint8Array(P.length); for (let i = 0; i < P.length; i++) inP[i] = dix.zAt(P[i][0], P[i][1]) != null ? 1 : 0;
  const keepT = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) { const ia = Tt[3 * t], ib = Tt[3 * t + 1], ic = Tt[3 * t + 2]; if (inP[ia] || inP[ib] || inP[ic]) continue; const a = P[ia], b = P[ib], c = P[ic];
    if (dix.zAt((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3) != null) continue; if (hitDesign(a, b, c)) continue; keepT[t] = 1; }
  const N = P.length + 1, ek = (i, j) => (i < j ? i * N + j : j * N + i), cnt = new Map();
  for (let t = 0; t < nT; t++) if (keepT[t]) for (let k = 0; k < 3; k++) { const key = ek(Tt[3 * t + k], Tt[3 * t + (k + 1) % 3]); cnt.set(key, (cnt.get(key) || 0) + 1); }
  const lines = []; const L2 = (a, b) => lines.push({ pts: [[a[0], a[1], a[2]], [b[0], b[1], b[2]]], closed: false, hard: true });
  for (const [key, c] of cnt) if (c === 1) L2(P[Math.floor(key / N)], P[key % N]);          // tepi topo yang dipertahankan
  // 2) sisi topo di celah: utuh bila tidak terpotong desain, atau dari ujung luar sampai titik potong pertama di tepi desain
  const steiner = new Map(), ins = new Set();
  // titik desain yang tepat di tanah asli (daylight); tepi desain di luar tanah (tepi jalan di ujung, engsel) memakai Z desain
  const onG = DP.map(p => { const z = ix.zAt(p[0], p[1]); return z != null && Math.abs(z - p[2]) <= 0.05; });
  const cross = (pa, pb) => { const X = []; near(pa[0], pa[1], pb[0], pb[1], (k) => { const p = DP[segs[k].a], q = DP[segs[k].b];
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) { if (segX(p, q, pa, pb)) X.push({ bad: true }); return; }
      const t = ((p[0] - pa[0]) * ey - (p[1] - pa[1]) * ex) / den, u = ((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / den;
      if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) X.push({ t, u: Math.min(1, Math.max(0, u)), k }); }); return X; };
  for (let t = 0; t < nT; t++) if (!keepT[t]) for (let k = 0; k < 3; k++) { const i = Tt[3 * t + k], j = Tt[3 * t + (k + 1) % 3]; if (inP[i] && inP[j]) continue; const key = ek(i, j); if (cnt.has(key) || ins.has(key)) continue; ins.add(key);
    const pa = P[i], pb = P[j], X = cross(pa, pb);
    if (!X.length) { if (!inP[i] && !inP[j] && dix.zAt((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2) == null) L2(pa, pb); continue; }
    if (X.some(x => x.bad)) continue;
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const piece = (v, x, t0) => { if (Math.abs(x.t - t0) * len < 0.02) return; const g = segs[x.k], p = DP[g.a], q = DP[g.b];
      if (x.u * Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02 || (1 - x.u) * Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02) { L2(v, x.u < 0.5 ? p : q); return; }   // dekat titik tepi desain → ke titik itu
      const pt = [p[0] + (q[0] - p[0]) * x.u, p[1] + (q[1] - p[1]) * x.u, p[2] + (q[2] - p[2]) * x.u];
      if (onG[g.a] && onG[g.b]) { const zg = ix.zAt(pt[0], pt[1]); if (zg != null) pt[2] = zg; }   // tepi di tanah (daylight): Z = tanah asli tepat
      if (dix.zAt((v[0] + pt[0]) / 2, (v[1] + pt[1]) / 2) != null) return; L2(v, pt);
      let A = steiner.get(x.k); if (!A) steiner.set(x.k, (A = [])); A.push({ u: x.u, p: pt }); };
    if (!inP[i]) piece(pa, X.reduce((a, x) => (x.t < a.t ? x : a)), 0);
    if (!inP[j]) piece(pb, X.reduce((a, x) => (x.t > a.t ? x : a)), 1); }
  for (let k = 0; k < segs.length; k++) { const g = segs[k], A = (steiner.get(k) || []).sort((m, n) => m.u - n.u); lines.push({ pts: [DP[g.a], ...A.map(q => q.p), DP[g.b]].map(p => [p[0], p[1], p[2]]), closed: false, hard: true }); }   // tepi desain
  const gapPts = []; const usedK = new Uint8Array(P.length); for (let t = 0; t < nT; t++) if (keepT[t]) { usedK[Tt[3 * t]] = 1; usedK[Tt[3 * t + 1]] = 1; usedK[Tt[3 * t + 2]] = 1; }
  for (let i = 0; i < P.length; i++) if (!inP[i] && !usedK[i]) gapPts.push([P[i][0], P[i][1], P[i][2]]);
  const G = buildCDT(gapPts, lines, { ztol: 0.05 });
  // 3) rakit: titik digabung per XY (desain dulu, lalu topo, lalu celah)
  const out = [], xy = new Map(), kxy = (p) => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4);
  const add = (p) => { const k = kxy(p), e = xy.get(k); if (e != null) return e; out.push([p[0], p[1], p[2]]); xy.set(k, out.length - 1); return out.length - 1; };
  const dmap = DP.map(p => add(p)), tris = [];
  const kmap = new Int32Array(P.length).fill(-1); for (let t = 0; t < nT; t++) if (keepT[t]) for (let k = 0; k < 3; k++) { const v = Tt[3 * t + k]; if (kmap[v] < 0) kmap[v] = add(P[v]); tris.push(kmap[v]); }
  const nKeep = tris.length / 3, kept = { pts: P, tris: [] }; for (let t = 0; t < nT; t++) if (keepT[t]) kept.tris.push(Tt[3 * t], Tt[3 * t + 1], Tt[3 * t + 2]);
  const kix = new TinIndex(kept), gmap = new Int32Array(G.pts.length).fill(-1);
  const gi = (v) => { if (gmap[v] < 0) { const p = G.pts[v], k = kxy(p); if (!xy.has(k)) {   // titik baru tepat di tepi desain → pecah segitiga desain
        near(p[0] - 1e-6, p[1] - 1e-6, p[0] + 1e-6, p[1] + 1e-6, (s) => { const g = segs[s], a = DP[g.a], b = DP[g.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) return; const u = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L);
          if (u <= 1e-9 || u >= 1 - 1e-9 || Math.abs(orient(a, b, p)) / L > 1e-5) return; let A = steiner.get(s); if (A && A.some(q => Math.abs(q.p[0] - p[0]) < 1e-6 && Math.abs(q.p[1] - p[1]) < 1e-6)) return true; if (!A) steiner.set(s, (A = [])); A.push({ u, p: [p[0], p[1], p[2]] }); return true; }); }
      gmap[v] = add(p); } return gmap[v]; };
  for (let i = 0; i < G.tris.length; i += 3) { const a = G.pts[G.tris[i]], b = G.pts[G.tris[i + 1]], c = G.pts[G.tris[i + 2]], x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
    if (dix.zAt(x, y) != null || kix.zAt(x, y) != null || ix.zAt(x, y) == null) continue;
    const p = gi(G.tris[i]), q = gi(G.tris[i + 1]), r = gi(G.tris[i + 2]); if (p === q || q === r || p === r) continue; tris.push(p, q, r); }
  const nGap = tris.length / 3 - nKeep;
  // segitiga desain; yang tepinya mendapat titik potong dipecah (rekursif per sisi: kipas dari sudut seberang) — bidang sama
  const onE = new Map(), eKey = (i, j) => (i < j ? i + ',' + j : j + ',' + i);
  for (const [s, A] of steiner) { const g = segs[s], ia = dmap[g.a], ib = dmap[g.b], pts = [...new Set(A.sort((m, n) => m.u - n.u).map(q => add(q.p)))].filter(v => v !== ia && v !== ib); onE.set(eKey(ia, ib), { a: ia, list: pts }); }
  const along = (i, j) => { const e = onE.get(eKey(i, j)); if (!e) return []; return e.a === i ? e.list : e.list.slice().reverse(); };
  const splitTri = (a, b, c, depth) => {
    for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) { const m = along(p, q); if (!m.length || depth > 3) continue;
      const seq = [p, ...m, q]; for (let k = 0; k + 1 < seq.length; k++) splitTri(seq[k], seq[k + 1], r, depth + 1);   // sisi anak (titik, titik) tidak terpecah lagi
      return; }
    if (a !== b && b !== c && a !== c) tris.push(a, b, c); };
  for (let t = 0; t < DT.length / 3; t++) { const a = dmap[DT[3 * t]], b = dmap[DT[3 * t + 1]], c = dmap[DT[3 * t + 2]];
    if (!onE.has(eKey(a, b)) && !onE.has(eKey(b, c)) && !onE.has(eKey(c, a))) { tris.push(a, b, c); continue; }
    splitTri(a, b, c, 0); }
  return { pts: out, tris, errors: G.errors.concat(D.errors || []), keptTopo: nKeep, gapTris: nGap };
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

// ---------- A + E: tanda stasiun & daftar stasiun bermasalah (untuk navigasi penampang) ----------
// Tanda ala Civil 3D: PC / PT (awal / akhir tikungan), PVC / PVT (awal / akhir lengkung vertikal), PUNCAK / LEMBAH (titik
// tertinggi / terendah lengkung), G↔T (peralihan galian ↔ timbunan). Hasil: satu larik tanda per stasiun.
export const MARK_INFO = {
  PC: { grp: 'h', label: 'PC — awal tikungan' }, PT: { grp: 'h', label: 'PT — akhir tikungan' },
  PVC: { grp: 'v', label: 'PVC — awal lengkung vertikal' }, PVT: { grp: 'v', label: 'PVT — akhir lengkung vertikal' },
  HP: { grp: 'v', label: 'Puncak — titik tertinggi' }, LP: { grp: 'v', label: 'Lembah — titik terendah' },
  GT: { grp: 't', label: 'G↔T — peralihan galian / timbunan' },
};
export function stationMarks(C, AL, prof) {
  const st = C.stations, M = st.map(() => []);
  const at = (s, tol = 0.02) => { let lo = 0, hi = st.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st[m].s < s) lo = m; else hi = m; } const i = Math.abs(st[lo].s - s) <= Math.abs(st[hi].s - s) ? lo : hi; return Math.abs(st[i].s - s) <= tol ? i : -1; };
  const put = (s, k) => { const i = at(s); if (i >= 0 && !M[i].includes(k)) M[i].push(k); };
  if (AL && AL.els) for (const e of AL.els) if (e.t === 'A') { put(e.s0, 'PC'); put(e.s1, 'PT'); }
  if (prof && prof.vgeo) for (const g of prof.vgeo) put(g.s, g.kind);
  st.forEach((s, i) => { if (s.trans && !M[i].includes('GT')) M[i].push('GT'); });
  return M;
}
// Stasiun bermasalah: gabungan zona tinjauan desain + analisa earthwork (level error / warn) dan penampang yang lerengnya
// tidak bertemu tanah / dinding / tanpa berm. Tiap entri → stasiun terparah (luas galian + timbunan terbesar) untuk dilompati.
export function problemRuns(C, zoneLists = []) {
  const st = C.stations, out = [], rank = { error: 0, warn: 1 };
  const worst = (i0, i1) => { let b = i0, v = -1; for (let i = i0; i <= i1; i++) { const a = (st[i].sec.cutA || 0) + (st[i].sec.fillA || 0); if (a > v) { v = a; b = i; } } return b; };
  for (const Z of zoneLists) for (const z of Z || []) { if (!(z.level in rank)) continue; for (const r of z.runs || []) out.push({ level: z.level, label: z.label, kind: z.kind, i0: r.i0, i1: r.i1, s0: r.s0, s1: r.s1, i: worst(r.i0, r.i1) }); }
  const flag = (fn, label, kind, level) => { let a = null; st.forEach((s, i) => { if (fn(s)) { if (a && i - a.i1 <= 2) a.i1 = i; else { if (a) out.push(a); a = { level, label, kind, i0: i, i1: i }; } } }); if (a) out.push(a); };
  flag((s) => s.sec.missL || s.sec.missR, 'Lereng tidak bertemu tanah', 'miss', 'error');
  flag((s) => s.sec.fbL === 'wall' || s.sec.fbR === 'wall', 'Dinding penahan', 'wall', 'warn');
  flag((s) => s.sec.fbL === 'flat' || s.sec.fbR === 'flat', 'Lereng tanpa berm', 'flat', 'warn');
  for (const p of out) { p.s0 = st[p.i0].s; p.s1 = st[p.i1].s; if (p.i == null) p.i = worst(p.i0, p.i1); }
  out.sort((a, b) => a.s0 - b.s0 || rank[a.level] - rank[b.level]);
  return out;
}
