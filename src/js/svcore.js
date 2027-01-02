// MineGeo Survey — hitungan poligon & jaringan kontrol dari data mentah: reduksi bidikan, koordinat awal, resection,
// Bowditch (rata / berbobot), Transit, least square 1D–3D, titik detail, status titik, uji titik ikat, simulasi. Modul murni.
import * as N from './svnet.js';
const { RHO, D2R, R_BUMI, wrap1, wrap2 } = N;

export const DEF = {
  angFmt: 'dms', sfMode: 'none', sf: 1, geoid: 0, zone: 0, south: true, k: 0.13, curv: true,
  sHz: 5, sV: 5, sD: 2, ppm: 2, ci: 1.5, ct: 1.5, sh: 1.5, cw: 0.5,                                    // ″ ″ mm ppm mm mm mm
  tol: { ang: 10, lin: 5000, h: 25, face: 20, dist: 5, conflict: 0.5 },                      // ″√n · 1:X · mm√km · ″ · mm · m
  final: 'ls', zsrc: 'level', lim: { xy: 30, z: 30 }, alpha: 5, crit: 3.29, patK: '', patS: '',
  lev: { mode: 'jarak', sKm: 2.5, sSlag: 1, cls: 'LC', kTol: 12, bt: 2, bal: 5, max: 60, dbl: 2, coll: 0, curv: false, scoped: 'TP*,CP*,TB*' }
};
export function newProject(name = '') { return { app: 'MineGeo Survey', v: 1, name, date: new Date().toISOString().slice(0, 10), surveyor: '', company: '', location: '', set: JSON.parse(JSON.stringify(DEF)), sources: [], points: [], setups: [], obs: [], azs: [], level: { slags: [] }, trav: { route: '', bs: '', fs: '', ctl: 'auto', bm: {} }, note: '', over: '', hist: [], nid: 1 }; }
export function fixProject(P) {   // lengkapi berkas lama / buatan tangan
  const B = newProject(); P = { ...B, ...P }; P.set = { ...B.set, ...(P.set || {}) }; for (const k of ['tol', 'lim', 'lev']) P.set[k] = { ...B.set[k], ...(P.set[k] || {}) };
  P.level = { slags: [], ...(P.level || {}) }; P.trav = { ...B.trav, ...(P.trav || {}) }; if (!P.trav.bm || typeof P.trav.bm !== 'object') P.trav.bm = {}; for (const k of ['sources', 'points', 'setups', 'obs', 'azs', 'hist']) if (!Array.isArray(P[k])) P[k] = [];
  let mx = 0; for (const a of [P.sources, P.setups, P.obs, P.level.slags, P.azs]) for (const o of a) mx = Math.max(mx, +o.id || 0); P.nid = Math.max(P.nid || 1, mx + 1); return P;
}
export const nid = (P) => P.nid++;

// ---------- sudut ----------
export const num = (s) => { if (typeof s === 'number') return s; let t = String(s ?? '').trim().replace(/\s/g, ''); if (!t) return NaN; if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else if (/^-?\d*,\d+$/.test(t)) t = t.replace(',', '.'); return Number(t); };
// 'dms' = angka tunggal dibaca DDD.MMSS; 'deg' = derajat desimal; 'gon'. Bentuk berpisah (123°45'30", 123 45 30, 123-45-30, 123:45:30) selalu D M S
export function parseAngle(s, fmt = 'dms') {
  if (s == null || s === '') return null;
  if (typeof s !== 'number') {
    const t = String(s).trim().replace(/,(?=\d+\D*$)/, '.'); if (!t) return null;
    const m = /^([+-]?)(\d{1,3})\s*[°dD:\s\-]\s*(\d{1,2})\s*(?:['’′mM:\s\-]\s*(\d{1,2}(?:\.\d+)?)?)?\s*["”″sS']{0,2}$/.exec(t);
    if (m) { if (+m[3] >= 60 || +(m[4] || 0) >= 60) return NaN; const v = +m[2] + m[3] / 60 + (m[4] || 0) / 3600; return m[1] === '-' ? -v : v; }
    s = Number(t.replace(/[°]$/, '')); if (!isFinite(s)) return NaN;
  }
  if (fmt === 'gon') return s * 0.9;
  if (fmt === 'deg') return s;
  const g = s < 0 ? -1 : 1, a = Math.abs(s) + 1e-11, d = Math.floor(a), mm = (a - d) * 100, m = Math.floor(mm + 1e-9), sec = Math.max(0, (mm - m) * 100);
  if (m >= 60 || sec >= 60.0001) return NaN; const v = d + m / 60 + sec / 3600; return Math.round(g * v * 3.6e8) / 3.6e8;
}
export function dms(deg, dec = 1) {
  if (deg == null || !isFinite(deg)) return ''; const neg = deg < 0, f = 10 ** dec; let t = Math.round(Math.abs(deg) * 3600 * f), s = (t % (60 * f)) / f; t = Math.floor(t / (60 * f)); const m = t % 60, d = Math.floor(t / 60);
  return `${neg ? '-' : ''}${d}°${String(m).padStart(2, '0')}'${s.toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}"`;
}
export const showAng = (deg, fmt, dec = 1) => deg == null || !isFinite(deg) ? '' : fmt === 'deg' ? deg.toFixed(5) : fmt === 'gon' ? (deg / 0.9).toFixed(5) : dms(deg, dec);

// ---------- skala jarak lapangan → grid ----------
// UTM: k = k0·(1 + x²/2R²k0² + x⁴/24R⁴k0⁴) × R/(R + h), R = jari-jari Gauss di lintang pekerjaan, h = tinggi ortometrik + undulasi geoid
const E2 = 0.00669437999014, K0 = 0.9996;
export function radiusOf(P) {
  const L = (P.points || []).filter(p => !p.off && hasXY(p)); if (!L.length) return R_BUMI; const n = mean(L.map(p => +p.n)) - (P.set.south ? 1e7 : 0);
  if (Math.abs(n) > 9.4e6) return R_BUMI; const s = Math.sin(n / K0 / 6367449.1458); return 6378137 * Math.sqrt(1 - E2) / (1 - E2 * s * s);
}
export function scaleOf(set, P = null) {
  if (set.sfMode === 'manual') { const f = +set.sf || 1; return () => f; }
  if (set.sfMode === 'utm') { const R = P ? radiusOf(P) : R_BUMI, N = +set.geoid || 0; return (e, h) => { const q = ((e - 500000) / (R * K0)) ** 2; return K0 * (1 + q / 2 + q * q / 24) * R / (R + (h || 0) + N); }; }
  return () => 1;
}

// ---------- pola nama ----------
export const globs = (s) => String(s || '').split(/[,;\s]+/).filter(Boolean).map(g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'));
const hit = (rx, s) => !!s && rx.some(r => r.test(s));
export const ptOf = (P, nm) => P.points.find(p => p.name === nm) || null;
export const hasXY = (p) => p && isFinite(p.e) && isFinite(p.n) && p.e !== null && p.n !== null;
export const hasZ = (p) => p && p.z !== null && p.z !== '' && isFinite(p.z);
const ctl = (p, ax) => !!p && !p.off && String(p.ctl || '').includes(ax) && (ax === 'Z' ? hasZ(p) : hasXY(p));

// nama titik berdiri: alat bebas (resection) yang namanya kembar dipisah per berdiri alat
export function setupNames(P) {
  const cnt = {}, out = {}; for (const s of P.setups) { let k = String(s.stn || '').trim() || 'ALAT'; if (s.free || !String(s.stn || '').trim()) { cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] > 1) k += '~' + cnt[k]; } out[s.id] = k; } return out;
}

// ---------- pemilahan otomatis kontrol / situasi + tanda periksa ----------
export function classify(P, o = {}) {
  const stn = setupNames(P), stations = new Set(P.setups.filter(s => !s.free).map(s => stn[s.id])), K = globs(P.set.patK), S = globs(P.set.patS), byT = {};
  const src = new Set(o.src ? [].concat(o.src) : P.sources.map(s => s.id));
  for (const b of P.obs) (byT[b.to] || (byT[b.to] = [])).push(b);
  // banyak titik yang hanya dibidik dari satu alat, walau dibaca B dan LB: itu titik detail, bukan titik kontrol baru
  const one = {}, free = new Set(P.setups.filter(s => s.free).map(s => s.id)); for (const k in byT) { const L = byT[k], s = L[0].set; if (!free.has(s) && !stations.has(k) && !ptOf(P, k)?.ctl && L.every(x => x.set === s) && new Set(L.map(faceOf)).size > 1) (one[s] || (one[s] = new Set())).add(k); }
  let n = 0;
  for (const b of P.obs) {
    if (b.man || (o.src && !src.has(b.src))) continue;      // pilihan pengguna tidak ditimpa
    const L = byT[b.to], known = ptOf(P, b.to), sets = new Set(L.map(x => x.set)), both = new Set(L.filter(x => x.set === b.set).map(x => faceOf(x))).size > 1;
    let r = 'S';
    if (hit(S, b.to) || hit(S, b.code)) r = 'S';
    else if (hit(K, b.to) || hit(K, b.code)) r = 'K';
    else if ((known && known.ctl) || stations.has(b.to)) r = 'K';
    else if (both) r = one[b.set]?.size > 2 && one[b.set].has(b.to) ? 'S' : 'K';
    else if (sets.size > 1 && !/^\d+$/.test(b.to)) r = 'K';
    if (b.hz == null || (b.sd == null && b.hd == null && r === 'S')) r = b.hz == null ? 'X' : 'S';
    if (b.role !== r) { b.role = r; n++; }
  }
  return n;
}
export const faceOf = (b) => b.face === 1 || b.face === 2 ? b.face : b.v != null && b.v > 180 ? 2 : 1;

// ---------- reduksi: rata-rata biasa / luar biasa & seri per sasaran ----------
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const angMean = (a) => { const r = a[0]; return ((r + mean(a.map(x => wrap1((x - r) * D2R) / D2R))) % 360 + 360) % 360; };
export function distOf(P, b) {   // jarak terkoreksi konstanta prisma + ppm (m)
  const s = P.sources.find(x => x.id === b.src) || {}, d = b.sd != null ? b.sd : b.hd; if (d == null) return null;
  return d * (1 + ((+b.ppm || 0) + (+s.ppmAdd || 0)) * 1e-6) + ((+b.pc || 0) + (+s.pcAdd || 0)) / 1000;
}
// bacaan yang ditolak sebagian: b.cut berisi h (arah Hz), v (zenit), d (jarak), z (beda tinggi saja). Bacaan lain di baris itu tetap dipakai
export const cutOf = (b, c) => !!b.cut && b.cut.includes(c);
export function reduce(P, roles = 'K') {
  const stn = setupNames(P), G = new Map();
  for (const b of P.obs) {
    if (!roles.includes(b.role) || b.hz == null || !b.to) continue; const s = P.setups.find(x => x.id === b.set); if (!s) continue;
    if (b.to === stn[s.id]) continue;
    const key = [b.set, b.to, b.ht || 0].join('|'); let g = G.get(key); if (!g) G.set(key, g = { key, set: b.set, from: stn[s.id], to: b.to, hi: +s.hi || 0, ht: +b.ht || 0, free: !!s.free, src: b.src, code: b.code || '', L: [] });
    const f = faceOf(b); g.L.push({ b, f, hz: f === 2 ? (b.hz + 180) % 360 : b.hz, v: b.v == null ? null : f === 2 ? 360 - b.v : b.v, d: distOf(P, b), flat: b.sd == null });
  }
  const out = [];
  for (const g of G.values()) {
    const L = g.L, Lh = L.filter(x => !cutOf(x.b, 'h')), hz = Lh.length ? angMean(Lh.map(x => x.hz)) : null, V = L.filter(x => x.v != null && !cutOf(x.b, 'v')), noV = !V.length && L.some(x => x.v != null), D = L.filter(x => x.d != null && x.d > 0 && !cutOf(x.b, 'd') && (x.flat || !noV)),   // tanpa zenit, jarak miring tidak bisa didatarkan
       one = (q, f) => q.filter(x => x.f === f);
    const F1 = one(Lh, 1), F2 = one(Lh, 2), r = { ...g, hz, v: V.length ? mean(V.map(x => x.v)) : null, n: Lh.length || L.length, n1: one(L, 1).length, n2: one(L, 2).length, ids: L.map(x => x.b.id) };
    const md = D.length ? mean(D.map(x => x.d)) : null; if (md != null) { if (r.v != null && !D[0].flat) { r.sd = md; r.hd = flatOf(P, md, r.v); } else r.hd = md; }
    if (L.every(x => cutOf(x.b, 'z'))) r.noZ = true; if (L.some(x => x.b.cut)) { const f1 = one(V, 1).length, f2 = one(V, 2).length; if (Lh.length < L.length && Lh.length && !(F1.length && F2.length)) r.h1 = F1.length ? 1 : -1; if (V.length < L.length && V.length && !(f1 && f2)) r.v1 = f1 ? 1 : -1; }
    const H = L.filter(x => x.b.dh != null && isFinite(x.b.dh)); if (H.length) r.dhObs = mean(H.map(x => x.b.dh));
    if (F1.length && F2.length) r.dHz = wrap1((angMean(F2.map(x => x.hz)) - angMean(F1.map(x => x.hz))) * D2R) * RHO; { const a = one(V, 1), c = one(V, 2); if (a.length && c.length) r.dV = (mean(a.map(x => x.v)) - mean(c.map(x => x.v))) * 3600; }
    if (D.length > 1) r.dD = (Math.max(...D.map(x => x.d)) - Math.min(...D.map(x => x.d))) * 1000;
    const spread = Lh.length ? Math.max(...Lh.map(x => Math.abs(wrap1((x.hz - hz) * D2R)))) * RHO : 0; r.spread = spread; delete r.L; out.push(r);
  }
  // selisih biasa–luar biasa (2C) dinilai terhadap rata-rata satu berdiri alat: kolimasi tetap tidak dianggap salah
  // poligon biasa hanya 1–2 sasaran per alat: kolimasinya diambil dari seluruh bidikan alat (sumber) yang sama.
  // Terlalu sedikit untuk itu: hanya selisih di atas 60″ yang dianggap salah, karena kolimasi alat yang wajar tidak sebesar itu.
  const by = (f) => { const o = {}; for (const g of out) (o[g[f]] || (o[g[f]] = [])).push(g); return o; }, med = (L, k) => { const s = L.map(g => g[k]).filter(x => x != null).sort((a, b) => a - b); return s.length > 2 ? s[s.length >> 1] : null; }, bySrc = by('src');
  for (const L of Object.values(by('set'))) for (const k of ['dHz', 'dV']) for (const g of L) if (g[k] != null) { const md = med(L, k) ?? med(bySrc[g.src], k), c = md != null && Math.abs(md) <= 120; g[k + 'c'] = c ? md : null; g[k + 'x'] = c ? g[k] - md : Math.abs(g[k]) > 60 ? g[k] : 0; }   // …c = bagian tetap alat, …x = sisanya
  // tinggal satu kedudukan karena pasangannya ditolak: kolimasi dan kesalahan indeks diambil dari bidikan lain alat yang sama
  for (const g of out) if (g.h1 || g.v1) { const md = (k) => { const x = med(by('set')[g.set], k) ?? med(bySrc[g.src], k); return x != null && Math.abs(x) <= 120 ? x : 0; }; if (g.h1) g.hz = ((g.hz + g.h1 * md('dHz') / 7200) % 360 + 360) % 360; if (g.v1) { g.v -= g.v1 * md('dV') / 7200; if (g.sd != null) g.hd = flatOf(P, g.sd, g.v); } }
  return roles === 'K' ? toGrid(P, out) : out;
}

// jarak miring → jarak datar pada tinggi rata-rata sisi (kelengkungan & refraksi ikut; 200 m dengan kemiringan 30° ≈ 1 mm)
export const krOf = (P) => (P.set.curv === false ? 0 : (1 - P.set.k) / (2 * R_BUMI));
export const flatOf = (P, sd, v) => { const h = sd * Math.sin(v * D2R); return h * (1 - krOf(P) * sd * Math.cos(v * D2R)); };
// skala UTM: tiap sisi memakai skala di tengah sisinya sendiri, dan arah diberi koreksi t − T (garis bidik di peta melengkung)
function toGrid(P, red) {
  if (P.set.sfMode !== 'utm' || !red.length) return red; const ap = approx(P, red, { az: P.azs.filter(a => a.on !== false && a.az != null), lev: levelObs(P) }), R = radiusOf(P) * K0;
  for (const g of red) { const a = ap.xy[g.from], b = ap.xy[g.to]; if (!a || !b) continue; const z = [ap.z[g.from], ap.z[g.to]].filter(x => x != null); g.me = (a[0] + b[0]) / 2; if (z.length) g.mz = mean(z); g.tT = -(b[1] - a[1]) * (2 * (a[0] - 500000) + (b[0] - 500000)) / (6 * R * R) * RHO; if (Math.abs(g.tT) < 60 && g.hz != null) g.hz = ((g.hz + g.tT / 3600) % 360 + 360) % 360; else g.tT = 0; }
  return red;
}

// tanda "perlu diperiksa" tiap bidikan mentah
export function flagRaw(P) {
  const F = {}, add = (id, t) => { (F[id] || (F[id] = [])).push(t); }, T = P.set.tol;
  const R = reduce(P, 'KS'), at = new Map(P.obs.map(o => [o.id, o]));
  for (const g of R) {
    const seen = g.ids.every(i => at.get(i).cek), big = Math.max(60, 2 * T.face), over = (d) => d != null && Math.abs(d) > (seen ? big : T.face);   // sudah dicocokkan pengguna: hanya yang jauh di luar toleransi tetap ditandai
    if (over(g.dHzx)) g.ids.forEach(i => add(i, 'Selisih Hz biasa–luar biasa besar'));
    if (over(g.dVx)) g.ids.forEach(i => add(i, 'Selisih zenit biasa–luar biasa besar'));
    if (g.dD != null && g.dD > T.dist) g.ids.forEach(i => add(i, 'Jarak berulang tidak sama'));
    if (g.dHz == null && g.spread > T.face) g.ids.forEach(i => add(i, 'Bacaan Hz berulang tidak sama'));
  }
  const seen = new Map();
  for (const b of P.obs) {
    if (b.role === 'X') continue;
    if (b.hz == null) add(b.id, 'Sudut Hz kosong');
    if (b.sd == null && b.hd == null && b.role === 'S') add(b.id, 'Jarak kosong');
    if ((b.sd != null && b.sd < 0.3) || (b.hd != null && b.hd < 0.3)) add(b.id, 'Jarak terlalu pendek');
    if (b.v != null && b.sd != null && (b.v < 5 || Math.abs(b.v - 180) < 5 || b.v > 355)) add(b.id, 'Sudut zenit hampir tegak');
    if (b.role === 'K' && b.ht == null) add(b.id, 'Tinggi prisma kosong');
    if (b.hz != null) { const k = [b.set, b.to, b.hz.toFixed(5), (b.v ?? 0).toFixed(5), (b.sd ?? b.hd ?? 0).toFixed(3)].join('|'); if (seen.has(k)) add(b.id, 'Bidikan ganda persis sama'); else seen.set(k, b.id); }
  }
  return F;
}

// ---------- koordinat awal (poligon, titik bebas / resection, blok terpisah) ----------
function helmert(A, B) {   // putar + geser tanpa skala: A lokal → B
  const n = A.length, a = [mean(A.map(p => p[0])), mean(A.map(p => p[1]))], b = [mean(B.map(p => p[0])), mean(B.map(p => p[1]))]; let s = 0, c = 0, ext = 0;
  for (let i = 0; i < n; i++) { const x = A[i][0] - a[0], y = A[i][1] - a[1], X = B[i][0] - b[0], Y = B[i][1] - b[1]; c += x * X + y * Y; s += X * y - Y * x; ext = Math.max(ext, Math.hypot(x, y)); }
  if (ext < 0.05) return null; const t = Math.atan2(s, c), C = Math.cos(t), Sn = Math.sin(t);
  const f = (p) => { const x = p[0] - a[0], y = p[1] - a[1]; return [b[0] + C * x + Sn * y, b[1] - Sn * x + C * y]; };
  let e = 0; for (let i = 0; i < n; i++) { const q = f(A[i]); e = Math.max(e, Math.hypot(q[0] - B[i][0], q[1] - B[i][1])); } return { f, t, e };
}
export function approx(P, red, extra = {}) {
  const sf = scaleOf(P.set, P), known = {}, hint = {}, bySet = {}, sc = (e, z) => sf(e || 500000, z || 0);
  for (const p of P.points) if (!p.off && hasXY(p)) { if (ctl(p, 'XY')) known[p.name] = [+p.e, +p.n]; else hint[p.name] = [+p.e, +p.n]; }
  const e0 = Object.values(known)[0] || Object.values(hint)[0] || [500000, 0], k0 = sc(e0[0], 0);
  for (const g of red) { const s = bySet[g.set] || (bySet[g.set] = { from: g.from, L: {} }); (s.L[g.to] || (s.L[g.to] = [])).push(g); }
  const Sx = Object.values(bySet).map(s => { const loc = { [s.from]: [0, 0] }, dir = {}; for (const [to, L0] of Object.entries(s.L)) { const L = L0.filter(g => g.hz != null); if (!L.length) continue; const a = angMean(L.map(g => g.hz)) * D2R, D = L.filter(g => g.hd != null); dir[to] = a; if (D.length) { const h = mean(D.map(g => g.hd)) * k0; loc[to] = [h * Math.sin(a), h * Math.cos(a)]; } } return { from: s.from, loc, dir }; });
  // arah saja: jarak dari berdiri alat balik (poligon yang backsight-nya hanya sudut)
  const grow = (K, list) => {
    const done = new Set();
    for (; ;) {
      let best = null;
      for (const s of list) {
        if (done.has(s)) continue;
        const c = Object.keys(s.loc).filter(k => K[k]); let T = null, score = 0;
        if (c.length >= 2) { const ext = Math.max(...c.map(a => Math.max(...c.map(b => Math.hypot(K[a][0] - K[b][0], K[a][1] - K[b][1]))))); T = helmert(c.map(k => s.loc[k]), c.map(k => K[k])); score = T ? c.length * 1e4 + Math.min(ext, 9999) : 0; }
        else if (K[s.from]) { const d = Object.keys(s.dir).filter(k => K[k]); if (d.length) { let x = 0, y = 0; for (const k of d) { const o = Math.atan2(K[k][0] - K[s.from][0], K[k][1] - K[s.from][1]) - s.dir[k]; x += Math.cos(o); y += Math.sin(o); } const t = Math.atan2(y, x), C = Math.cos(t), Sn = Math.sin(t), O = K[s.from]; T = { f: (p) => [O[0] + C * p[0] + Sn * p[1], O[1] - Sn * p[0] + C * p[1]], t }; score = 100; }
          if (!T) for (const z of extra.az || []) { const k = z.from === s.from ? z.to : null; if (k && s.dir[k] != null) { const t = z.az * D2R - s.dir[k], C = Math.cos(t), Sn = Math.sin(t), O = K[s.from]; T = { f: (p) => [O[0] + C * p[0] + Sn * p[1], O[1] - Sn * p[0] + C * p[1]], t }; score = 50; break; } } }
        if (T && (!best || score > best.score)) best = { s, T, score };
      }
      if (!best) break; done.add(best.s); for (const [k, p] of Object.entries(best.s.loc)) if (!K[k]) K[k] = best.T.f(p);
    }
    return done;
  };
  const K = { ...known }; let done = grow(K, Sx);
  if (done.size < Sx.length && Object.keys(hint).length) { for (const k in hint) if (!K[k] && Sx.some(s => !done.has(s) && (s.loc[k] || s.dir[k] != null))) K[k] = hint[k]; grow(K, Sx.filter(s => !done.has(s))).forEach(s => done.add(s)); }
  // blok tanpa orientasi: dirangkai di sistem lokal lalu ditempelkan ke ≥ 2 titik yang sudah diketahui
  let put = false, rest = Sx.filter(s => !done.has(s) && Object.keys(s.loc).length > 1);
  while (rest.length) {
    const L = {}; for (const [k, p] of Object.entries(rest[0].loc)) L[k] = p; const d = grow(L, rest); d.add(rest[0]);
    const c = Object.keys(L).filter(k => K[k]); const T = c.length >= 2 ? helmert(c.map(k => L[k]), c.map(k => K[k])) : null;
    if (T) for (const [k, p] of Object.entries(L)) if (!K[k]) K[k] = T.f(p);
    // sistem sementara: ditempel ke satu titik yang diketahui, atau di (1000, 1000)
    if (!T && extra.local && !put && (c.length || !Object.keys(K).length)) { put = true; const o = c.length ? [K[c[0]][0] - L[c[0]][0], K[c[0]][1] - L[c[0]][1]] : [1000, 1000]; for (const [k, p] of Object.entries(L)) if (!K[k]) K[k] = [p[0] + o[0], p[1] + o[1]]; }
    rest = rest.filter(s => !d.has(s));
  }
  // tinggi: rambat beda tinggi dari titik bertinggi tetap
  const Z = {}; for (const p of P.points) if (ctl(p, 'Z')) Z[p.name] = +p.z; const edges = [];
  for (const g of red) { const dz = dzOf(P, g); if (dz != null) edges.push([g.from, g.to, dz]); } for (const l of extra.lev || []) edges.push([l.from, l.to, l.dh]);
  if (!Object.keys(Z).length && extra.local && edges.length) Z[edges[0][0]] = 0;
  for (let ch = true; ch;) { ch = false; for (const [a, b, d] of edges) { if (Z[a] != null && Z[b] == null) { Z[b] = Z[a] + d; ch = true; } else if (Z[b] != null && Z[a] == null) { Z[a] = Z[b] - d; ch = true; } } }
  return { xy: K, z: Z };
}
export function dzOf(P, g) {   // beda tinggi titik ke titik (kelengkungan & refraksi ikut)
  if (g.noZ) return null; if (g.dhObs != null) return g.dhObs; if (g.sd == null || g.v == null) return null;
  const h = g.sd * Math.sin(g.v * D2R), kr = krOf(P); return g.sd * Math.cos(g.v * D2R) + kr * h * h + g.hi - g.ht;
}

// ---------- jaringan least square ----------
const srcAcc = (P, id) => { const s = P.sources.find(x => x.id === id) || {}, S = P.set, v = (k) => (s[k] === '' || s[k] == null || !isFinite(s[k]) ? +S[k] : +s[k]); return { sHz: v('sHz'), sV: v('sV'), sD: v('sD'), ppm: v('ppm'), ci: v('ci'), ct: v('ct'), sh: v('sh') }; };
export function sigmaOf(P, g) {
  const A = srcAcc(P, g.src), d = Math.max(0.5, g.hd || 50), q = Math.SQRT2 / Math.sqrt(Math.max(1, g.n)), ci = g.free ? 0 : A.ci / 1000, ct = (g.free && !g.ht ? +(P.set.cw ?? DEF.cw) : A.ct) / 1000, sh = Math.hypot(A.sh / 1000, g.free ? 0 : A.sh / 1000);
  const wall = g.free && !g.ht ? 0 : sh, sd = g.sd || g.hd || 50, sv = g.v != null ? Math.abs(Math.sin(g.v * D2R)) : 1;
  return { hz: Math.hypot(A.sHz * q / RHO, ct / d, ci / Math.SQRT2 / d), v: Math.hypot(A.sV * q / RHO, wall * sv / sd, ct * Math.sqrt(1 - sv * sv) / sd), sd: Math.hypot(A.sD / 1000, A.ppm * 1e-6 * sd, ct, ci), dh: Math.hypot(wall, 0.002) };
}
export function levelObs(P) { return levelUse(P).filter(s => s.dh != null).map(s => ({ t: 'dh', from: s.from, to: s.to, dh: s.dh, val: s.dh, s: levSigma(P, s), id: 'L' + s.id })); }
export function buildNet(P, o = {}) {
  const red = o.red || reduce(P, 'K'), az = P.azs.filter(a => a.on !== false && a.az != null), lev = o.level === false ? [] : levelObs(P), stN = new Set(red.flatMap(g => [g.from, g.to]));
  // hanya beda tinggi waterpass yang menyambung ke jaringan ini
  let use = lev; if (red.length) { const on = new Set(stN); for (let ch = true; ch;) { ch = false; for (const l of lev) if (on.has(l.from) !== on.has(l.to)) { on.add(l.from); on.add(l.to); ch = true; } } use = lev.filter(l => on.has(l.from) && on.has(l.to)); if (!use.some(l => stN.has(l.from) || stN.has(l.to))) use = []; }
  const ap = o.approx || approx(P, red, { az, lev: use, local: o.free }), pts = {}, miss = new Set(), sf = scaleOf(P.set, P), obs = [], noOri = [];
  const need = new Set(red.flatMap(g => [g.from, g.to])); for (const l of use) { need.add(l.from); need.add(l.to); }
  for (const nm of need) {
    const p = ptOf(P, nm), xy = ap.xy[nm], z = ap.z[nm], q = pts[nm] = { e: xy ? xy[0] : 0, n: xy ? xy[1] : 0, z: z ?? 0, noXY: !xy, noZ: z == null };
    if (ctl(p, 'XY')) { const s = +p.sxy || 0; if (s > 0) { obs.push({ t: 'e', to: nm, val: +p.e, s: s / 1000, id: 'P' }, { t: 'n', to: nm, val: +p.n, s: s / 1000, id: 'P' }); } else q.fixXY = true; }
    if (ctl(p, 'Z')) { const s = +p.sz || 0; if (s > 0) obs.push({ t: 'z', to: nm, val: +p.z, s: s / 1000, id: 'P' }); else q.fixZ = true; }
    if (!xy && stN.has(nm)) miss.add(nm);
  }
  const cnt = {}; for (const g of red) if (!miss.has(g.from) && !miss.has(g.to)) (cnt[g.set] || (cnt[g.set] = new Set())).add(g.to);
  for (const g of red) {
    if (miss.has(g.from) || miss.has(g.to)) continue; const s = sigmaOf(P, g), b = { from: g.from, to: g.to, id: g.key, g };
    if (g.hz != null) obs.push({ ...b, t: 'dir', set: String(g.set), val: g.hz * D2R, s: s.hz });
    const zz = ap.z[g.from] != null && ap.z[g.to] != null;
    if (g.sd != null && zz && !g.noZ) { obs.push({ ...b, t: 'sd', val: g.sd, s: s.sd, hi: g.hi, ht: g.ht }, { ...b, t: 'zen', val: g.v * D2R, s: s.v, hi: g.hi, ht: g.ht }); }
    else { if (g.hd != null) obs.push({ ...b, t: 'hd', val: g.hd, s: s.sd }); if (g.dhObs != null && zz && !g.noZ) obs.push({ ...b, t: 'dh', val: g.dhObs, s: s.dh }); }
  }
  for (const a of az) if (pts[a.from] && pts[a.to] && !miss.has(a.from) && !miss.has(a.to)) obs.push({ t: 'az', from: a.from, to: a.to, val: a.az * D2R, s: Math.max(0.1, +a.s || 10) / RHO, id: 'A' + a.id });
  for (const l of use) if (!pts[l.from].noZ && !pts[l.to].noZ) obs.push(l);
  return { net: { pts, obs, sf, k: +P.set.k, curv: P.set.curv !== false }, red, miss: [...miss], approx: ap, noOri };
}
// syarat minimum: tanpa titik ikat / arah, jaringan tidak bisa ditempatkan
export function datumCheck(P, B) {
  const nm = Object.keys(B.net.pts), xy = nm.filter(k => ctl(ptOf(P, k), 'XY')), z = nm.filter(k => ctl(ptOf(P, k), 'Z')), az = B.net.obs.some(o => o.t === 'az');
  if (!B.red.length) return z.length || !nm.length ? null : 'Belum ada titik dengan tinggi tetap'; if (!xy.length) return 'Belum ada titik ikat dengan koordinat tetap'; if (xy.length < 2 && !az) return 'Titik ikat kurang: perlu 2 titik berkoordinat, atau 1 titik dan 1 azimut'; return null;
}
export function adjust(P, o = {}) {
  const B = buildNet(P, o), bad = o.free ? null : datumCheck(P, B), empty = !B.red.length && !levelUse(P).length; if (!empty && bad) return { ok: false, err: bad, B }; if (!B.net.obs.length) return { ok: false, err: empty ? 'Belum ada bidikan kontrol untuk diratakan' : 'Belum ada titik dengan tinggi tetap', B };
  const R = N.solveNet(B.net, { free: o.free, only: o.only, alpha: (+P.set.alpha || 5) / 100 }); return { ...R, B };
}

// ---------- status titik ----------
export const STAT = { ok: 'Bagus', cek: 'Perlu dicek', bad: 'Tidak memenuhi', no: 'Tanpa kontrol', fix: 'Titik ikat (tetap)' };
export function pointStatus(P, R) {
  const L = P.set.lim, crit = +P.set.crit || 3.29, out = [], by = {};
  for (const o of R.obs) for (const nm of [o.from, o.to]) if (nm) (by[nm] || (by[nm] = [])).push(o);
  for (const [nm, p] of Object.entries(R.pts)) {
    if (!p.freeXY && !p.freeZ) { const q = ptOf(P, nm); if (q) out.push({ name: nm, ...p, st: 'fix', why: [], el: { a: 0, b: 0, az: 0 }, wmax: 0, sz: 0, se: 0, sn: 0, ce50: 0, ce90: 0, ce95: 0, le90: 0, le95: 0 }); continue; }
    const obs = by[nm] || [], el = N.ellipse(p.see, p.snn, p.sen), sz = Math.sqrt(Math.max(0, p.szz)), why = [];
    const r = { name: nm, ...p, el, se: Math.sqrt(Math.max(0, p.see)), sn: Math.sqrt(Math.max(0, p.snn)), sz, ce50: N.circularError(el.a, el.b, 0.5), ce90: N.circularError(el.a, el.b, 0.9), ce95: N.circularError(el.a, el.b, 0.95), le90: sz * N.LE90, le95: sz * N.LE95 };
    const other = (o) => (o.from === nm ? o.to : o.from), kin = (ts, sep) => new Set(obs.filter(o => ts.includes(o.t) && o.r > 0.01).map(o => (sep ? (o.t === 'dir' || o.t === 'az' ? 'a' : 'd') + '|' : '') + (o.from ? other(o) : '*' + o.t))).size;
    const nXY = p.freeXY ? kin(['dir', 'sd', 'hd', 'az', 'e', 'n'], true) : 9, nZ = p.freeZ ? kin(['zen', 'dh', 'z'], false) : 9; r.nXY = nXY; r.nZ = nZ;
    const wm = obs.reduce((m, o) => (o.r > 0.02 && Math.abs(o.w) > Math.abs(m) ? o.w : m), 0); r.wmax = wm;
    // residu besar milik titik sasaran atau alatnya sendiri
    if ((p.freeXY && nXY < 2) || (p.freeZ && nZ < (p.freeXY ? 2 : 2))) r.st = 'no', why.push(p.freeXY && nXY < 2 ? 'Posisi hanya ditentukan sekali, tidak ada ukuran pemeriksa' : 'Tinggi hanya ditentukan dari satu arah, tidak ada ukuran pemeriksa');
    let lv = 0; const up = (k, t) => { lv = Math.max(lv, k); why.push(t); };
    if (p.freeXY && r.ce95 * 1000 > L.xy) up(2, 'Galat lingkaran CE95 melebihi batas'); else if (p.freeXY && r.ce95 * 1000 > 0.7 * L.xy) up(1, 'CE95 mendekati batas');
    if (p.freeZ && r.le95 * 1000 > L.z) up(2, 'Galat tinggi LE95 melebihi batas'); else if (p.freeZ && r.le95 * 1000 > 0.7 * L.z) up(1, 'LE95 mendekati batas');
    if (Math.abs(wm) > crit) up(2, 'Ada ukuran yang dicurigai salah'); else if (Math.abs(wm) > 0.8 * crit) up(1, 'Ada residu yang mendekati batas');
    if (lv === 2) r.st = 'bad'; else if (!r.st) r.st = lv ? 'cek' : 'ok';
    r.why = why; out.push(r);
  }
  return out;
}

// ---------- titik detail (situasi) dari kontrol yang sudah diratakan ----------
// C = { nama: { e, n, z|null } }; orientasi dari R.ori bila ada, selain itu dari bidikan ke titik berkoordinat
export function details(P, C, R = null, red = null) {
  const K = red || reduce(P, 'K'), S = reduce(P, 'S'), sf = scaleOf(P.set, P), out = [], fail = [], ori = {}, KS = K.concat(S.filter(g => C[g.to]));
  const orient = (set, from) => {
    if (ori[set] !== undefined) return ori[set]; if (R && R.ori && R.ori[set]) return ori[set] = { o: R.ori[set].o, s: R.ori[set].s };
    let x = 0, y = 0, n = 0; const O = C[from]; if (O) for (const g of KS) if (g.set === set && g.hz != null && C[g.to]) { const T = C[g.to], d = Math.hypot(T.e - O.e, T.n - O.n); if (d < 0.05) continue; const a = Math.atan2(T.e - O.e, T.n - O.n) - g.hz * D2R; x += d * Math.cos(a); y += d * Math.sin(a); n++; }
    return ori[set] = n ? { o: Math.atan2(y, x), s: 0 } : null;
  };
  for (const g of S) {
    const O = C[g.from], q = orient(g.set, g.from); if (!O || !q || g.hd == null || g.hz == null) { fail.push({ ...g, why: !O ? 'Titik berdiri alat belum berkoordinat' : !q ? 'Berdiri alat tanpa backsight' : g.hz == null ? 'Sudut Hz ditolak' : 'Jarak kosong' }); continue; }
    const a = q.o + g.hz * D2R, dz = dzOf(P, g), h = g.hd * sf(O.e + g.hd * Math.sin(a) / 2, (O.z || 0) + (dz || 0) / 2), z = O.z != null && dz != null ? O.z + dz : null, s = sigmaOf(P, g), rp = R && R.pts[g.from];
    const v = rp ? rp.see + rp.snn : 0; out.push({ name: g.to, code: g.code, from: g.from, set: g.set, ids: g.ids, o: q.o, e: O.e + h * Math.sin(a), n: O.n + h * Math.cos(a), z, sxy: Math.sqrt((v + (h * Math.hypot(s.hz, q.s)) ** 2 + s.sd ** 2) / 2), sz: z == null ? null : Math.sqrt((rp ? rp.szz : 0) + (h * s.v) ** 2) });
  }
  return { pts: out, fail };
}
// nama yang sama tetapi posisinya berjauhan dari berdiri alat berbeda
export function conflicts(P, C, tol) {
  tol = tol ?? P.set.tol.conflict; const all = details({ ...P, obs: P.obs.map(b => (b.role === 'K' ? { ...b, role: 'S' } : b)) }, C, null, reduce(P, 'K')), by = {}, out = [];
  for (const p of all.pts) (by[p.name] || (by[p.name] = [])).push(p);
  for (const [nm, L] of Object.entries(by)) { const M = C[nm] && ptOf(P, nm) ? [{ ...C[nm], from: '' }, ...L] : L; let d = 0; for (const a of M) for (const b of M) d = Math.max(d, Math.hypot(a.e - b.e, a.n - b.n)); if (d > tol) out.push({ name: nm, d, from: [...new Set(L.map(x => x.from))] }); }
  return out.sort((a, b) => b.d - a.d);
}

// ---------- pemeriksaan tiap resection ----------
export function resections(P, C, red) {
  const out = [], by = {}, sf = scaleOf(P.set, P); for (const g of red || reduce(P, 'K')) (by[g.set] || (by[g.set] = [])).push(g);
  for (const s of P.setups) {
    const L = (by[s.id] || []).filter(g => C[g.to] && g.hd != null && g.hz != null); if (!L.length) continue; const from = by[s.id][0].from, A = [], B = []; for (const g of L) { const h = g.hd * sf(g.me ?? C[g.to].e, g.mz ?? C[g.to].z ?? 0); A.push([h * Math.sin(g.hz * D2R), h * Math.cos(g.hz * D2R)]); B.push([C[g.to].e, C[g.to].n]); }
    const T = L.length >= 2 ? helmert(A, B) : null, r = { set: s.id, stn: from, free: !!s.free, n: L.length, to: L.map(g => g.to), warn: [] };
    if (T) {
      r.res = L.map((g, i) => { const q = T.f(A[i]); return { to: g.to, de: q[0] - B[i][0], dn: q[1] - B[i][1] }; }); r.max = T.e;
      // galat arah alat untuk 1 mm ketidakpastian tiap prisma: 1/√Σr² terhadap titik berat
      const c = [mean(B.map(p => p[0])), mean(B.map(p => p[1]))], q = Math.sqrt(B.reduce((t, p) => t + (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2, 0)); r.span = Math.max(...B.map(a => Math.max(...B.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))))); r.ori = 0.002 / q * RHO;
    }
    if (s.free) { if (L.length < 2) r.warn.push('Prisma kurang dari 2, posisi alat tidak bisa dihitung'); else if (L.length === 2) r.warn.push('Hanya 2 prisma, salah baca sulit dilacak'); if (r.span != null && r.span < 20) r.warn.push('Prisma terlalu berdekatan, arah alat lemah'); }
    if (r.max * 1000 > Math.max(10, +P.set.lim.xy || 30)) r.warn.push('Selisih ke titik yang diketahui besar, periksa bidikan alat ini');
    out.push(r);
  }
  return out;
}

// ---------- uji titik ikat / titik lama bergerak ----------
// tiap titik ikat dilepas bergantian; pergeserannya diuji terhadap ketelitiannya (χ², 99 %)
export function stability(P, o = {}) {
  const Q = JSON.parse(JSON.stringify(P)), B0 = buildNet(P, o), names = Object.keys(B0.net.pts), C = names.filter(k => ctl(ptOf(P, k), 'XY')), H = names.filter(k => ctl(ptOf(P, k), 'Z')), out = [], test = (nm, ax) => {
    const S = { ...Q, points: Q.points.map(p => (p.name === nm ? { ...p, ctl: String(p.ctl).replace(ax === 'XY' ? 'XY' : 'Z', '') } : { ...p })) }, R = adjust(S, { approx: B0.approx, red: B0.red, only: [nm] }); if (!R.ok || !R.pts[nm]) return null; const p = R.pts[nm], k = ptOf(P, nm);
    if (ax === 'Z') { if (!p.freeZ) return null; const d = p.z - k.z, s2 = p.szz + ((+k.sz || 0) / 1000) ** 2; if (!(s2 > 0)) return null; const T = d * d / s2; return { dz: d, Tz: T, movedZ: T > N.chi2inv(0.99, 1) && Math.abs(d) > 0.001 }; }
    if (!p.freeXY) return null; const de = p.e - k.e, dn = p.n - k.n, s = ((+k.sxy || 0) / 1000) ** 2, a = p.see + s, b = p.snn + s, c = p.sen, D = a * b - c * c; if (!(D > 0)) return null; const T = (b * de * de - 2 * c * de * dn + a * dn * dn) / D; return { de, dn, d: Math.hypot(de, dn), T, moved: T > N.chi2inv(0.99, 2) && Math.hypot(de, dn) > 0.001 };
  };
  const enough = C.length >= 3 || (C.length === 2 && P.azs.some(a => a.on !== false));
  for (const nm of new Set([...C, ...H])) { const r = { name: nm }; if (enough && C.includes(nm)) Object.assign(r, test(nm, 'XY') || {}); if (H.length >= 2 && H.includes(nm)) Object.assign(r, test(nm, 'Z') || {}); if (r.T != null || r.Tz != null) out.push(r); }
  // hanya yang terbesar yang pasti dicurigai: titik lain ikut tertarik oleh titik yang bergeser
  const w = out.filter(r => r.moved).sort((a, b) => b.T - a.T)[0], wz = out.filter(r => r.movedZ).sort((a, b) => b.Tz - a.Tz)[0]; for (const r of out) { r.main = r === w; r.mainZ = r === wz; }
  return { list: out, enough, enoughZ: H.length >= 2 };
}

// ---------- poligon klasik ----------
export const angleTol = (P, n) => P.set.tol.ang * Math.sqrt(n);
export function legsOf(P, red) {
  const m = {}, sf = scaleOf(P.set, P); for (const g of red) { const k = g.from + '|' + g.to; (m[k] || (m[k] = [])).push(g); }
  const get = (a, b) => m[a + '|' + b] || [];
  return {
    get, dist: (a, b, e = 500000, z = 0) => { const A = get(a, b).concat(get(b, a)).find(g => g.me != null) || {}, F = get(a, b).filter(g => g.hd != null).map(g => g.hd), B = get(b, a).filter(g => g.hd != null).map(g => g.hd), all = F.concat(B); return all.length ? { d: mean([F, B].filter(x => x.length).map(mean)) * sf(A.me ?? e, A.mz ?? z), diff: F.length && B.length ? mean(F) - mean(B) : null } : null; },
    dz: (a, b) => { const F = get(a, b).map(g => dzOf(P, g)).filter(x => x != null), B = get(b, a).map(g => dzOf(P, g)).filter(x => x != null).map(x => -x); return F.length || B.length ? { d: mean([F, B].filter(x => x.length).map(mean)), diff: F.length && B.length ? mean(F) - mean(B) : null } : null; },
    ang: (a, s, b) => { const F = get(s, a), T = get(s, b), out = []; let n = 0, src = null, fr = false; for (const f of F) for (const t of T) if (f.set === t.set && f.hz != null && t.hz != null) { out.push(((t.hz - f.hz) % 360 + 360) % 360); n += Math.min(f.n, t.n); src = f.src; fr = f.free; } if (!out.length) return null; const A = angMean(out); return { a: A, n, src, free: fr, k: out.length, sp: out.length > 1 ? 2 * Math.max(...out.map(x => Math.abs(wrap1((x - A) * D2R)))) * RHO : 0 }; }
  };
}
// σ satu sudut (″) dari ketelitian alat, pemusatan, dan panjang kedua sisinya
function angSig(P, L, q, a, s, b) {
  const A1 = srcAcc(P, q.src), d1 = (L.dist(a, s) || { d: 50 }).d, d2 = (L.dist(s, b) || { d: 50 }).d, d3 = Math.sqrt(Math.max(0, d1 * d1 + d2 * d2 - 2 * d1 * d2 * Math.cos(q.a * D2R))), nn = Math.max(1, q.n);
  const v = 2 * (A1.sHz ** 2) * 2 / nn + RHO ** 2 * ((A1.ct / 1000 / d1) ** 2 + (A1.ct / 1000 / d2) ** 2 + (q.free ? 0 : (A1.ci / 1000) ** 2 / 2 * d3 ** 2 / (d1 * d1 * d2 * d2))); return { s: Math.sqrt(v), d1, d2 };
}
const azOf = (P, k) => P.azs.some(q => q.on !== false && q.az != null && (q.from === k || q.to === k));
// o = { start, end, bs, fs } bila BM dipilih pengguna; o.pp = paksa pergi–pulang; o.open = terbuka terikat awal; o.ring = kembali ke titik awal
export function autoRoute(P, red, o = {}) {
  red = red || reduce(P, 'K'); const L = legsOf(P, red), stn = setupNames(P), seq = [], occ = []; for (const s of P.setups) if (!s.free && red.some(g => g.set === s.id)) { occ.push(stn[s.id]); if (!seq.includes(stn[s.id])) seq.push(stn[s.id]); }
  if (!seq.length) return { route: [], bs: '', fs: '' }; const link = (a, b) => L.dist(a, b), known = (k) => ctl(ptOf(P, k), 'XY'), tgOf = (k) => [...new Set(red.filter(g => g.from === k).map(g => g.to))], ends = [o.bs, o.fs].filter(Boolean);
  let start = o.start && seq.includes(o.start) ? o.start : seq.find(known) || seq[0]; if (o.open && !o.bs && !azOf(P, start)) { const k = tgOf(start).find(known); if (k) ends.push(k); } const route = [start], used = new Set(route), end = o.end && o.end !== start ? o.end : '';
  const next = (c) => { const i = seq.indexOf(c); return seq.slice(i + 1).concat(seq.slice(0, Math.max(0, i))).filter(k => !used.has(k) && link(c, k) && (k === end || o.ring || !ends.includes(k))); };
  // ada cabang: urutan berdiri alat tetap didahulukan, tetapi cabang buntu ditinggalkan sampai rutenya menutup
  const walk = (() => { let left = 5000; const go = () => { const c = route[route.length - 1]; if (end && c === end) return true; if (left-- < 0) return false; for (const k of next(c)) { route.push(k); used.add(k); if (go()) return true; route.pop(); used.delete(k); } return !!o.ring && route.length > 2 && !!link(c, start); }; return (o.ring || end) && go(); })();
  if (!walk) for (; ;) { const c = route[route.length - 1]; if (end && c === end) break; const nx = next(c)[0]; if (!nx) break; route.push(nx); used.add(nx); }
  // terbuka, terikat di awal saja: berhenti di titik baru terakhir; ukuran ke titik yang sudah diketahui tidak dipakai
  if (o.open) { while (route.length > 1 && known(route[route.length - 1])) route.pop(); const l = route[route.length - 1], e = tgOf(l).find(k => !known(k) && !used.has(k) && link(l, k)); if (e) route.push(e); return { route, bs: o.bs || ends[0] || '', fs: '' }; }
  if (o.ring && route.length > 2 && link(route[route.length - 1], start)) { const p = route[route.length - 1], k = tgOf(start).filter(q => known(q) && q !== route[1]); return { route: route.concat(start), bs: o.bs || k.find(q => q !== p) || k[0] || (known(route[1]) ? route[1] : ''), fs: '' }; }
  const last = route[route.length - 1], tg = tgOf(last), n2 = (k) => occ.filter(x => x === k).length;
  const cand = (s, no) => tgOf(s).find(k => known(k) && !no.includes(k)) || '';
  // pergi–pulang: titik yang sama didirikan alat dua kali, urutannya berbalik
  const q = occ.filter((k, i) => k !== occ[i - 1]), t = route.length - 1, mirror = q.length > t + 1 && q.length >= 2 * t && q.length <= 2 * t + 1 && q.every((k, i) => k === route[i <= t ? i : 2 * t - i]);
  if (o.pp && !mirror && t > 1 && link(last, start)) { const bs = o.bs || cand(start, [route[1], last]); return { route: route.concat(start), bs, fs: o.fs || bs, pp: true }; }   // pulang lewat titik lain
  if (o.pp || (!end && !known(last) && !link(last, start) && mirror && (t > 1 || n2(last) > 1))) {
    const tw = n2(last) > 1 ? tg.filter(k => !used.has(k) && k !== route[t - 1] && !known(k) && new Set(red.filter(g => g.from === last && g.to === k).map(g => g.set)).size > 1)[0] : ''; if (tw) route.push(tw);
    const bs = o.bs || cand(start, [route[1]]); return { route: route.concat(route.slice(0, -1).reverse()), bs, fs: o.fs || bs, pp: true };
  }
  // ujung: kembali ke awal (kring) atau titik ikat yang tidak didirikan alat
  if (end) { if (last !== end && link(last, end)) route.push(end); } else if (route.length > 2 && link(last, start) && !(known(last) && last !== start)) route.push(start); else { const e = tg.find(k => known(k) && !used.has(k) && link(last, k)); if (e && !known(last)) route.push(e); }
  const s2 = route[1], e1 = route[route.length - 2], e2 = route[route.length - 1];
  return { route, bs: o.bs || cand(start, [s2, e2 === start ? e1 : '']) || cand(start, [s2]), fs: o.fs || (e2 === start ? '' : cand(e2, [e1])) };
}
// titik yang dilewati dua kali: ukuran pergi dan pulang dipisah per berdiri alat, supaya penutupnya dari ukuran yang benar-benar terpisah
function passes(P, red, rt) {
  const n = rt.length, at = {}; rt.forEach((k, i) => (at[k] || (at[k] = [])).push(i)); const loop = n > 2 && rt[0] === rt[n - 1], two = Object.keys(at).filter(k => at[k].length > 1), inner = two.filter(k => k !== rt[0] || !loop), turn = rt.findIndex((k, i) => i > 0 && i < n - 1 && rt[i - 1] === rt[i + 1]);
  if (!inner.length && turn < 0) return null; const many = two.find(k => at[k].length > 2); if (many) return { err: 'Titik {t} dilewati lebih dari dua kali di rute', vars: { t: many } };
  const stn = setupNames(P), S = P.setups.filter(s => red.some(g => g.set === s.id) && rt.includes(stn[s.id])), ix = new Map(S.map((s, i) => [s.id, i])), D = Object.fromEntries(S.map(s => [s.id, s.dir || ''])), back = (id, k) => D[id] === 'pl' || (D[id] !== 'pg' && ix.get(id) >= k), by = {}; for (const s of S) (by[stn[s.id]] || (by[stn[s.id]] = [])).push(s.id);
  let k = S.length, best = -1; for (let c = 0; c <= S.length; c++) { const v = two.filter(nm => (by[nm] || []).some(id => !back(id, c)) && (by[nm] || []).some(id => back(id, c))).length; if (v >= best) { best = v; k = c; } }
  const T = turn > 0 ? rt[turn] : '', sp = (nm) => two.includes(nm) || nm === T, no = inner.find(nm => !(by[nm] || []).some(id => back(id, k)) || !(by[nm] || []).some(id => !back(id, k)));
  if (no) return { err: 'Ukuran pulang di {t} belum ada. Kontrol pergi–pulang perlu alat didirikan dan dibidik ulang di titik itu saat pulang; jarak bolak-balik dari satu kali berdiri alat bukan pemeriksa.', vars: { t: no }, noBack: true };
  const go = legsOf(P, red.filter(g => !ix.has(g.set) || !sp(g.from) || !back(g.set, k))), bk = legsOf(P, red.filter(g => !ix.has(g.set) || !sp(g.from) || back(g.set, k))), second = (i) => at[rt[i]].length > 1 && at[rt[i]][1] === i;
  return { turn, go, bk, at: (i) => (second(i) ? bk : go), leg: (i) => (second(i) || second(i + 1) ? bk : go), dirs: Object.fromEntries(S.filter(s => sp(stn[s.id])).map(s => [s.id, back(s.id, k) ? 'pl' : 'pg'])), names: inner.concat(T ? [T] : []), idx: at };
}
// pasangan BM diperiksa dengan ukurannya sendiri: jarak dan beda tinggi lapangan dibandingkan dengan koordinatnya
export function bmPairs(P, red, rt, bs, fs) {
  const L = legsOf(P, red), out = [], T = P.set.tol, seen = new Set(); for (const [a, b] of [[bs, rt[0]], [rt[rt.length - 1], fs]]) {
    if (!a || !b || a === b || seen.has([a, b].sort().join('|'))) continue; seen.add([a, b].sort().join('|')); const p = ptOf(P, a), q = ptOf(P, b); if (!ctl(p, 'XY') || !ctl(q, 'XY')) continue; const c = Math.hypot(q.e - p.e, q.n - p.n), d = L.dist(a, b, +p.e, +p.z || 0), z = L.dz(a, b), cz = ctl(p, 'Z') && ctl(q, 'Z') ? q.z - p.z : null, r = { a, b, coord: c, meas: d ? d.d : null, dd: d ? d.d - c : null, tol0: Math.max(T.dist / 1000, c / T.lin / 2), tol: Math.hypot(Math.max(T.dist / 1000, c / T.lin / 2), 1.96 * (+p.sxy || 0) / 1000, 1.96 * (+q.sxy || 0) / 1000), cz, dz: z ? z.d : null, ddz: z && cz != null ? z.d - cz : null, tolZ: Math.hypot(Math.max(T.dist / 1000, T.h / 1000 * Math.sqrt(c / 1000)), 1.96 * (+p.sz || 0) / 1000, 1.96 * (+q.sz || 0) / 1000) };   // ketelitian BM yang diisi ikut melonggarkan batas
   
    r.ok = r.dd == null ? null : Math.abs(r.dd) <= r.tol + 1e-9; r.okZ = r.ddz == null ? null : Math.abs(r.ddz) <= r.tolZ + 1e-9; out.push(r); } return out;
}
export const parseRoute = (s) => String(s || '').split(/\s*(?:>|→|;|,|\|)\s*/).map(x => x.trim()).filter(Boolean);
/* hitungan poligon: o = { route:[...], bs, fs, ang: 'rata' | 'bobot' | 'jarak' | 'tanpa', rule: 'bowditch' | 'transit', zrule: 'jarak' | 'rata' | 'tanpa', endFree, viaBm }
   endFree: titik terakhir hanya dipakai untuk azimut penutup, koordinatnya tidak dipakai. viaBm: kembali ke titik awal, sudut penutupnya dibidik ke BM (bukan ke titik pertama) */
export function traverse(P, o) {
  const red = o.red || reduce(P, 'K'), L = legsOf(P, red), rt = o.route, n = rt.length, E = (t, vars) => ({ ok: false, err: t, vars }), C = (k) => { const p = ptOf(P, k); return ctl(p, 'XY') ? p : null; };
  if (n < 2) return E('Rute poligon belum diisi (minimal 2 titik)'); const loop = rt[0] === rt[n - 1] && n > 2, W = passes(P, red, rt); if (W && W.err) return { ...E(W.err, W.vars), noBack: !!W.noBack }; const turn = W ? W.turn : -1, La = (i) => (W ? W.at(i) : L), tie = loop && !W && !!o.bs && o.bs === rt[n - 2] && !!C(o.bs), ring = loop && !W && !tie && !o.viaBm && !!L.ang(rt[n - 2], rt[0], rt[1]), A = C(rt[0]), B0 = loop ? A : C(rt[n - 1]), Bp = o.endFree && !loop ? null : B0; if (!A) return E('Titik awal {t} belum punya koordinat tetap', { t: rt[0] });
  const azP = (a, b) => ((Math.atan2(b.e - a.e, b.n - a.n) / D2R) + 360) % 360, azIn = (a, b) => { const z = P.azs.find(q => q.on !== false && q.az != null && ((q.from === a && q.to === b) || (q.from === b && q.to === a))); return z ? (z.from === a ? z.az : (z.az + 180) % 360) : null; };
  const legs = [], ang = []; if (!o.bs) { const z = P.azs.find(q => q.on !== false && q.az != null && (q.from === rt[0] || q.to === rt[0]) && L.ang(q.from === rt[0] ? q.to : q.from, rt[0], rt[1])); if (z && azIn(rt[0], rt[1]) == null) o = { ...o, bs: z.from === rt[0] ? z.to : z.from }; } for (let i = 0; i < n - 1; i++) { const Q = W ? W.leg(i) : L, d = Q.dist(rt[i], rt[i + 1], A.e, A.z || 0) || (i === turn ? L.dist(rt[i], rt[i + 1], A.e, A.z || 0) : null); if (!d) return E('Jarak {a} – {b} tidak ada', { a: rt[i], b: rt[i + 1] }); const z = Q.dz(rt[i], rt[i + 1]); legs.push({ a: rt[i], b: rt[i + 1], d: d.d, diff: d.diff, dz: z ? z.d : null, dzdiff: z ? z.diff : null }); }
  const getA = (a, s, b, i) => { const q = La(i).ang(a, s, b); return q ? { st: s, bs: a, fs: b, a: q.a, n: q.n, k: q.k, sp: q.sp, ...angSig(P, L, q, a, s, b) } : null; };
  // azimut awal
  let az0 = null, azSrc = ''; const direct = azIn(rt[0], rt[1]); const bs = o.bs && (C(o.bs) || azIn(rt[0], o.bs) != null) ? o.bs : '';
  if (bs) { const a = getA(bs, rt[0], rt[1], 0); if (!a) return E('Sudut di {s} dari {a} ke {b} tidak ada', { s: rt[0], a: bs, b: rt[1] }); a.az0 = C(bs) ? azP(A, C(bs)) : azIn(rt[0], bs); az0 = a.az0; if (!ring) ang.push(a); else { az0 = (a.az0 + a.a) % 360; a.open = true; } a.i = 0; azSrc = C(bs) ? 'Koordinat backsight' : 'Azimut diketik'; if (ring) ang.start = a; }
  else if (direct != null) { az0 = direct; azSrc = 'Azimut diketik'; }
  for (let i = 1; i < n - 1; i++) { if (i === turn) continue; const a = getA(rt[i - 1], rt[i], rt[i + 1], i); if (!a) return E('Sudut di {s} dari {a} ke {b} tidak ada', { s: rt[i], a: rt[i - 1], b: rt[i + 1] }); a.i = i; ang.push(a); }
  let azEnd = null, azEndT = '';
  if (tie) azEnd = (az0 + 180) % 360;   // sisi terakhir = backsight → titik awal, azimutnya sudah diketahui
  else if (ring) { const a = getA(rt[n - 2], rt[0], rt[1], n - 1); if (a) { a.i = n - 1; ang.push(a); azEnd = 'loop'; azEndT = rt[1]; } }
  else { const f0 = o.fs || (loop ? bs : ''), fs = f0 && B0 && (C(f0) || azIn(rt[n - 1], f0) != null) ? f0 : ''; if (fs) { const a = getA(rt[n - 2], rt[n - 1], fs, n - 1); if (a) { a.i = n - 1; ang.push(a); azEnd = C(fs) ? azP(B0, C(fs)) : azIn(rt[n - 1], fs); azEndT = fs; } } }
  // tanpa azimut awal: hitung dengan azimut sementara lalu diputar ke titik akhir
  let rot = false; if (az0 == null) { if (!Bp || loop) return E('Azimut awal belum ada: isi backsight berkoordinat atau azimut diketik'); az0 = 0; rot = true; }
  const chain = (corr) => { const a = []; let z = bs && !ring ? null : az0; for (let i = 0; i < n - 1; i++) { if (i === 0) z = bs && !ring ? (az0 + ang[0].a + corr(0)) % 360 : az0; else { const k = ang.findIndex(q => q.i === i); z = k < 0 ? (z + 180) % 360 : (z + 180 + ang[k].a + corr(k)) % 360; } a.push(((z % 360) + 360) % 360); } let end = null; if (tie) end = a[n - 2]; else if (azEnd != null) { const k = ang.length - 1; end = (((a[n - 2] + 180 + ang[k].a + corr(k)) % 360) + 360) % 360; } return { a, end }; };
  const c0 = chain(() => 0), nA = ang.length; let fb = null; if (azEnd != null && !rot) fb = wrap1((c0.end - (azEnd === 'loop' ? az0 : azEnd)) * D2R) * RHO;
  const mode = fb == null ? 'tanpa' : o.ang || 'rata', wt = (a) => (mode === 'rata' ? 1 : mode === 'bobot' ? a.s * a.s : mode === 'jarak' ? (a.i < n - 1 ? 1 / legs[a.i].d : ring ? 1 / legs[0].d : 0) : 0), sw = ang.reduce((s, a) => s + wt(a), 0), cor = ang.map(a => (sw ? -fb * wt(a) / sw : 0));   // 'jarak': 1 ÷ sisi depan, sudut penutup tanpa sisi depan tidak dikoreksi
  let ch = chain((k) => cor[k] / 3600);
  const run = (dA) => legs.map((l, i) => ({ de: l.d * Math.sin((ch.a[i] + dA) * D2R), dn: l.d * Math.cos((ch.a[i] + dA) * D2R) })); let V = run(0);
  const per = legs.reduce((s, l) => s + l.d, 0), sum = (k) => V.reduce((s, v) => s + v[k], 0);
  if (rot) { const t = azP(A, Bp) - azP({ e: 0, n: 0 }, { e: sum('de'), n: sum('dn') }); V = run(t); ch = { a: ch.a.map(x => ((x + t) % 360 + 360) % 360) }; }
  let fe = null, fn = null, lin = null; if (Bp) { fe = sum('de') - (Bp.e - A.e); fn = sum('dn') - (Bp.n - A.n); lin = Math.hypot(fe, fn); }
  const se = V.reduce((s, v) => s + Math.abs(v.de), 0), sn = V.reduce((s, v) => s + Math.abs(v.dn), 0), tr = o.rule === 'transit';
  // tinggi
  const zA = hasZ(ptOf(P, rt[0])) && ctl(ptOf(P, rt[0]), 'Z') ? +ptOf(P, rt[0]).z : null, zB = loop ? zA : !o.endFree && ctl(ptOf(P, rt[n - 1]), 'Z') ? +ptOf(P, rt[n - 1]).z : null, allZ = legs.every(l => l.dz != null);
  const fz = zA != null && zB != null && allZ ? legs.reduce((s, l) => s + l.dz, 0) - (zB - zA) : null, zr = o.zrule || 'jarak';
  let e = +A.e, nn = +A.n, z = zA; const pts = { [rt[0]]: { e, n: nn, z } }, rows = [];
  legs.forEach((l, i) => {
    const v = V[i], ke = fe == null ? 0 : tr ? (se ? -fe * Math.abs(v.de) / se : 0) : -fe * l.d / per, kn = fn == null ? 0 : tr ? (sn ? -fn * Math.abs(v.dn) / sn : 0) : -fn * l.d / per, kz = fz == null || zr === 'tanpa' ? 0 : zr === 'rata' ? -fz / legs.length : -fz * l.d / per;
    e += v.de + ke; nn += v.dn + kn; z = z != null && l.dz != null ? z + l.dz + kz : null; const k = ang.findIndex(a => a.i === i);
    rows.push({ from: l.a, to: l.b, ang: k >= 0 ? ang[k] : null, cor: k >= 0 ? cor[k] : null, az: ch.a[i], d: l.d, diff: l.diff, de: v.de, dn: v.dn, ke, kn, dz: l.dz, dzdiff: l.dzdiff, kz, e, n: nn, z }); if (!(loop && i === legs.length - 1)) { const p0 = pts[l.b]; pts[l.b] = p0 ? { e: (p0.e + e) / 2, n: (p0.n + nn) / 2, z: p0.z != null && z != null ? (p0.z + z) / 2 : p0.z ?? z } : { e, n: nn, z }; }
  });
  // pergi dihitung dari BM awal, pulang dihitung mundur dari BM yang sama; keduanya tanpa koreksi
  function goBack() {
    const V0 = (i, c) => { const t = (c0.a[i] - c) * D2R; return [legs[i].d * Math.sin(t), legs[i].d * Math.cos(t), legs[i].dz]; }, go = [[+A.e, +A.n, zA]], bk = []; bk[n - 1] = [+A.e, +A.n, zA]; for (let i = 0; i < turn; i++) { const v = V0(i, 0), p = go[i]; go.push([p[0] + v[0], p[1] + v[1], p[2] != null && v[2] != null ? p[2] + v[2] : null]); } for (let i = n - 2; i >= turn; i--) { const v = V0(i, (fb || 0) / 3600), p = bk[i + 1]; bk[i] = [p[0] - v[0], p[1] - v[1], p[2] != null && v[2] != null ? p[2] - v[2] : null]; }
    const pts = [], an = [], di = [], T = P.set.tol, df = (a, b) => (a != null && b != null ? a - b : null); for (let i = 1; i <= turn; i++) { const g = go[i], b = bk[rt.lastIndexOf(rt[i])]; if (!b) continue; const de = b[0] - g[0], dn = b[1] - g[1], d = Math.hypot(de, dn); pts.push({ name: rt[i], go: g, back: b, de, dn, d, dz: df(b[2], g[2]), ok: d <= per / T.lin + 1e-9 }); }
    for (let i = 0; i < turn; i++) { const j = n - 1 - i; if (rt[j] !== rt[i]) break; const a = ang.find(q => q.i === i), b = ang.find(q => q.i === j), k = legs[j - 1]; if (a && b && a.bs === b.fs && a.fs === b.bs) { const x = wrap1((a.a + b.a) * D2R) * RHO; an.push({ st: rt[i], from: a.bs, to: a.fs, go: a.a, back: 360 - b.a, d: -x, ok: Math.abs(x) <= Math.max(T.ang * Math.SQRT2, 2.5 * Math.hypot(a.s, b.s)) + 1e-9 }); } if (k.a === legs[i].b && k.b === legs[i].a) { const z = legs[i].dz != null && k.dz != null ? -k.dz - legs[i].dz : null, tz = Math.max(T.dist / 1000, T.h / 1000 * Math.sqrt(2 * k.d / 1000)); di.push({ a: k.b, b: k.a, go: legs[i].d, back: k.d, d: k.d - legs[i].d, zgo: legs[i].dz, zback: k.dz == null ? null : -k.dz, dz: z, ok: Math.abs(k.d - legs[i].d) * 1000 <= T.dist + 1e-9, okZ: z == null ? null : Math.abs(z) <= tz + 1e-9 }); } } return { turn: rt[turn], pts, ang: an, leg: di };
  }
  const lastA = ang.length && ang[ang.length - 1].i === n - 1 ? { ang: ang[ang.length - 1], cor: cor[cor.length - 1], az: ch.end } : null, T = P.set.tol, tolA = nA ? angleTol(P, nA) : null, tolZ = T.h * Math.sqrt(per / 1000);
  const pp = W && turn > 0 && loop ? goBack() : null, type = pp ? 'pergi-pulang' : loop ? 'kring' : !Bp ? (fb != null ? 'azimut' : 'lepas') : fb != null ? 'terikat' : rot ? 'dua-koordinat' : 'tanpa-azimut-akhir';
  const okA = fb == null ? null : Math.abs(fb) <= tolA + 1e-9, okL = lin == null ? null : lin < 1e-9 || per / lin >= T.lin, okZ = fz == null ? null : Math.abs(fz) * 1000 <= tolZ + 1e-9;
  return { ok: true, type, loop, ring, tie, raw: { az: c0.a, d: legs.map(l => l.d) }, pp, dirs: W ? W.dirs : null, bm: bmPairs(P, red, rt, bs, azEndT && !ring ? azEndT : o.fs || ''), route: rt, bs, fs: azEndT, azSrc, az0: ang.start ? ang.start.az0 : az0, startAng: ang.start || null, angs: ang, cor, fb, tolA, okA, nA, per, fe, fn, lin, ratio: lin > 1e-9 ? per / lin : null, okL, fz, tolZ, okZ, rows, last: lastA, pts, mode, rule: tr ? 'transit' : 'bowditch', pass: okA !== false && okL !== false && okZ !== false, control: !!Bp || fb != null, dof: (fb != null ? 1 : 0) + (Bp ? (rot ? 1 : 2) : 0) };
}

// ---------- mencari ukuran yang salah dari penutup poligon ----------
/* Satu sudut salah: seluruh fβ ditaruh di tiap titik bergantian; hanya di titik yang benar-benar salah penutup jaraknya ikut hilang.
   Satu jarak salah: penutup jaraknya sejajar dengan azimut sisi itu. Hasilnya dugaan; data tidak diubah.
   → { kind: 'sudut' | 'jarak', L: [terkuat dulu], sure, none, lin: batas wajar } */
export function suspects(P, t, red) {
  if (!t.ok || t.fb == null || t.lin == null || (t.okA !== false && t.okL !== false)) return null; const n = t.route.length, lim = Math.max(0.015, t.per / 20000), A = ptOf(P, t.route[0]), B = ptOf(P, t.route[n - 1]), dE = B.e - A.e, dN = B.n - A.n;
  const close = (k, w) => { let e = -dE, m = -dN; t.raw.d.forEach((d, i) => { const z = (t.raw.az[i] - (k != null && i >= k ? w : 0)) * D2R; e += d * Math.sin(z); m += d * Math.cos(z); }); return [e, m, Math.hypot(e, m)]; }, rank = (L) => L.sort((a, b) => a.lin - b.lin), sure = (L) => L.length > 0 && L[0].lin < lim && (L.length < 2 || (L[1].lin > 3 * L[0].lin && L[1].lin > lim));
  if (t.okA === false) {   // sudut yang sudah diulang dan cocok tidak dicurigai
    const L = rank(t.angs.filter(a => !(a.k > 1 && a.sp < Math.abs(t.fb))).map(a => ({ i: a.i, st: a.st, bs: a.bs, fs: a.fs, lin: close(a.i, t.fb / 3600)[2] }))).filter((x, i, Q) => { const j = Q.findIndex(q => q.st === x.st); if (j < i) Q[j].dup = true; return j === i; });   // dua sudut di titik yang sama memutar terhadap titik yang sama: tidak bisa dibedakan
     return { kind: 'sudut', L, v: t.fb, lim, sure: sure(L), none: !L.length || L[0].lin > Math.max(2 * lim, t.per / P.set.tol.lin) };
  }
  const L = rank(t.rows.map((r, i) => { const s = Math.sin(r.az * D2R), c = Math.cos(r.az * D2R), d = t.fe * s + t.fn * c; return { i, a: r.from, b: r.to, d: r.d, v: d, chk: r.diff != null && Math.abs(r.diff) * 1000 <= Math.max(3 * P.set.tol.dist, 15), lin: Math.hypot(t.fe - d * s, t.fn - d * c) }; })), F = L.filter(x => !x.chk);   // maju–balik cocok: jarak itu sudah terbukti
  return { kind: 'jarak', L: F, all: L, v: t.lin, lim, sure: sure(F), none: !F.length || F[0].lin > 2 * lim };
}
// sudut yang sama diukur dari berdiri alat berbeda (seri, atau bidikan BM di awal dan di akhir)
export function setDiffs(P, red) {
  const L = legsOf(P, red), by = {}, out = []; for (const g of red) if (!g.free && g.hz != null) ((by[g.from] || (by[g.from] = {}))[g.set] || (by[g.from][g.set] = {}))[g.to] = g;
  for (const st in by) { const S = Object.values(by[st]); for (let i = 1; i < S.length; i++) for (let j = 0; j < i; j++) { const K = Object.keys(S[j]).filter(k => S[i][k]); if (K.length < 2) continue; const r = K.slice().sort((a, b) => (L.dist(st, b)?.d || 0) - (L.dist(st, a)?.d || 0))[0]; for (const k of K) { if (k === r) continue; const ag = (X) => nrm0(X[k].hz - X[r].hz), x = ag(S[j]), y = ag(S[i]), d = wrap1((y - x) * D2R) * RHO, sg = angSig(P, L, { a: x, n: Math.min(S[j][k].n, S[i][k].n), src: S[j][k].src }, r, st, k).s; out.push({ st, from: r, to: k, a: x, b: y, d, ok: Math.abs(d) <= Math.max(P.set.tol.ang * Math.SQRT2, 2.5 * Math.SQRT2 * sg, 30), ids: [S[j][r], S[j][k], S[i][r], S[i][k]].flatMap(g => g.ids) }); } } }
  return out;
}
const nrm0 = (x) => ((x % 360) + 360) % 360;

// ---------- waterpass ----------
export const LEVCLS = { LA: 4, LB: 8, LC: 12, LD: 18 };
// satu slag: belakang b {ba,bt,bb,d}, muka m {ba,bt,bb,d}, bacaan kedua b2 / m2 (m)
export function slagCalc(P, s) {
  const S = P.set.lev, warn = [], side = (q, nm) => { if (!q) return { r: null, d: null }; const has = q.ba != null && q.bb != null, mid = has ? (q.ba + q.bb) / 2 : null; if (has && q.bt != null && Math.abs(mid - q.bt) * 1000 > S.bt / 2 + 1e-6) warn.push(nm === 'b' ? 'Benang belakang: (BA+BB)/2 tidak sama dengan BT' : 'Benang muka: (BA+BB)/2 tidak sama dengan BT'); if (has && q.ba < q.bb) warn.push('BA lebih kecil dari BB'); return { r: q.bt != null ? q.bt : mid, d: q.d != null ? q.d : has ? Math.abs(q.ba - q.bb) * 100 : null }; };
  const b = side(s.b, 'b'), m = side(s.m, 'm'), out = { ...s, rb: b.r, rm: m.r, db: b.d, dm: m.d, warn }; out.D = b.d != null && m.d != null ? b.d + m.d : null;
  if (b.r == null || m.r == null) { out.dh = null; if (s.dhm != null) out.dh = +s.dhm; else warn.push('Bacaan belum lengkap'); } else {
    out.dh = b.r - m.r; if (s.b2 != null && s.m2 != null) { const d2 = s.b2 - s.m2; out.d12 = (out.dh - d2) * 1000; if (Math.abs(out.d12) > S.dbl + 1e-6) warn.push('Beda tinggi bacaan 1 dan 2 tidak sama'); out.dh = (out.dh + d2) / 2; }
    if (out.D != null) { const x = b.d - m.d; if (+S.coll) out.dh -= Math.tan(S.coll / RHO) * x; if (S.curv) out.dh -= (1 - (+P.set.k)) / (2 * R_BUMI) * (b.d * b.d - m.d * m.d); if (Math.abs(x) > S.bal) warn.push('Jarak belakang dan muka tidak seimbang'); if (Math.max(b.d, m.d) > S.max) warn.push('Jarak bidik terlalu jauh'); }
  }
  if (s.D != null && out.D == null) out.D = +s.D; return out;
}
export function levelUse(P) {   // slag yang dipakai; nama titik bantu (TP…) dibuat unik per jalur
  const rx = globs(P.set.lev.scoped), nm = (n, l) => (hit(rx, n) && !ptOf(P, n) ? `${n}·${l || 1}` : n); return P.level.slags.filter(s => s.on !== false && s.from && s.to && s.kind !== 'D').map(s => ({ ...slagCalc(P, s), from: nm(s.from, s.line), to: nm(s.to, s.line), f0: s.from, t0: s.to }));
}
export function levSigma(P, s) { const L = P.set.lev, ns = Math.max(1, +s.n || 1), D = s.D != null && s.D > 0 ? s.D : 60 * ns; return L.mode === 'slag' ? Math.max(0.05, +L.sSlag) / 1000 * Math.sqrt(ns) : Math.max(0.05, +L.sKm) / 1000 * Math.sqrt(D / 1000); }
export function levelLines(P, Z = null) {   // tiap jalur: salah penutup, toleransi, pembagian koreksi menurut jarak / slag
  const by = new Map(); for (const s of levelUse(P)) { const k = String(s.line || 1); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  const out = [], H = (k) => { const p = ptOf(P, k); return ctl(p, 'Z') ? +p.z : Z && Z[k] != null ? Z[k] : null; };
  for (const [line, L] of by) {
    const brk = []; for (let i = 1; i < L.length; i++) if (L[i].from !== L[i - 1].to) brk.push(L[i].from); const bad = L.some(s => s.dh == null), a = L[0].from, b = L[L.length - 1].to, sum = L.reduce((t, s) => t + (s.dh || 0), 0), D = L.reduce((t, s) => t + (s.D || 0), 0), noD = L.some(s => s.D == null), za = H(a), zb = a === b ? (za ?? 0) : H(b);
    const fh = !bad && !brk.length && (a === b || (za != null && zb != null)) ? sum - (a === b ? 0 : zb - za) : null, k = +P.set.lev.kTol, tol = noD || !D ? null : k * Math.sqrt(D / 1000), R = { line, slags: L, a, b, loop: a === b, n: L.length, sum, D, fh, tol, ok: fh == null || tol == null ? null : Math.abs(fh) * 1000 <= tol + 1e-9, brk, bad, noD, za, zb, sb: L.reduce((t, s) => t + (s.rb || 0), 0), sm: L.reduce((t, s) => t + (s.rm || 0), 0), bal: L.reduce((t, s) => t + ((s.db || 0) - (s.dm || 0)), 0) };
    const mode = P.set.lev.mode === 'slag' || noD || !D ? 'slag' : 'jarak'; let z = za, cum = 0; R.mode = mode; R.rows = L.map(s => { const c = fh == null ? 0 : mode === 'slag' ? -fh / L.length : -fh * s.D / D; cum += c; z = z != null && s.dh != null && !brk.length ? z + s.dh + c : null; return { ...s, c, cum, z }; }); out.push(R);
  }
  // pergi–pulang: jalur dengan ujung terbalik
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const x = out[i], y = out[j]; if (x.a === y.b && x.b === y.a && !x.loop && !x.bad && !y.bad) { const d = x.sum + y.sum, D = (x.D + y.D) / 2, tol = D ? P.set.lev.kTol * Math.sqrt(D / 1000) : null; x.pp = y.pp = { with: [x.line, y.line], d, tol, ok: tol == null ? null : Math.abs(d) * 1000 <= tol + 1e-9, mean: (x.sum - y.sum) / 2 }; } }
  return out;
}
export function levelAdjust(P, o = {}) { const Q = { ...P, obs: [], setups: [], azs: [] }, R = adjust(Q, { ...o, red: [] }); return R; }
export function levelDetails(P, Z) {   // titik detail waterpass (bacaan tengah): tinggi garis bidik − bacaan
  const out = [], rx = globs(P.set.lev.scoped), nm = (n, l) => (hit(rx, n) && !ptOf(P, n) ? `${n}·${l || 1}` : n), by = {}; for (const s of P.level.slags) if (s.on !== false && s.kind !== 'D') by[s.id] = s;
  for (const s of P.level.slags) { if (s.on === false || s.kind !== 'D') continue; const h = by[s.ref]; const c = h && slagCalc(P, h), d = slagCalc(P, { ...s, b: s.m }); if (!c || c.rb == null || d.rm == null) continue; const za = Z[nm(h.from, h.line)]; if (za != null) out.push({ name: s.to, z: za + c.rb - d.rm, line: s.line, note: s.note || '' }); } return out;
}

// ---------- simulasi (pra-analisis) ----------
/* rancangan underground: decline / drift lurus-berkelok, alat bebas membidik pasangan prisma dinding
   s = { L, step, pair, back, fwd, width, az, grade, zig, gyro, sGyro, mode: 'resection' | 'poligon', close } */
export function simulate(P, s) {
  const pts = {}, obs = [], S = P.set, W = (s.width || 5) / 2 - 0.3, Le = +s.L, st = Math.max(5, +s.step), slope = (+s.grade || 0) / 100, az = (+s.az || 0) * D2R, at = (x, off) => { const a = az + 0, u = [Math.sin(a), Math.cos(a)], v = [Math.cos(a), -Math.sin(a)]; return { e: 1000 + u[0] * x + v[0] * off, n: 1000 + u[1] * x + v[1] * off, z: 100 + slope * x }; };
  const add = (from, to, set, free) => { const a = pts[from], b = pts[to], h = Math.hypot(a.e - b.e, a.n - b.n), dz = b.z - a.z, sd = Math.hypot(h, dz), g = { n: 2 * (+s.sets || 1), free, hd: h, sd, v: Math.atan2(h, dz) / D2R, ht: free ? 0 : 1.5, src: null }, q = sigmaOf(P, g), b0 = { from, to, id: set + '|' + to }; obs.push({ ...b0, t: 'dir', set, val: 0, s: q.hz }, { ...b0, t: 'sd', val: 0, s: q.sd }, { ...b0, t: 'zen', val: 0, s: q.v }); };
  let last = null; const nS = Math.max(1, Math.ceil(Le / st - 1e-9));
  if (s.mode === 'poligon') {
    pts.BS = { ...at(-Math.min(st, 100), 0), fixXY: true, fixZ: true }; pts.P0 = { ...at(0, 0), fixXY: true, fixZ: true }; let prev = 'BS', c = 'P0';
    for (let i = 1; i <= nS; i++) { const nm = 'P' + i; pts[nm] = at(Math.min(Le, i * st), s.zig ? (i % 2 ? 1 : -1) * W * 0.6 : 0); add(c, prev, c, false); add(c, nm, c, false); if (s.gyro > 0 && i % s.gyro === 0) obs.push({ t: 'az', from: c, to: nm, val: 0, s: (+s.sGyro || 10) / RHO, id: 'gyro' + i }); prev = c; c = nm; } if (s.back) for (let i = nS; i > 0; i--) add('P' + i, 'P' + (i - 1), 'R' + i, false), i < nS && add('P' + i, 'P' + (i + 1), 'R' + i, false); last = c;
  } else {
    const pr = Math.max(5, +s.pair || 20), pair = (k) => { const x = k * pr, a = 'L' + k, b = 'R' + k; if (!pts[a]) { const f = k <= 1 ? { fixXY: true, fixZ: true } : {}; pts[a] = { ...at(x, -W), ...f }; pts[b] = { ...at(x, W), ...f }; pts[a].z += 1.5; pts[b].z += 1.5; } return [a, b]; };
    const nb = Math.max(1, Math.round((+s.nBack || 4) / 2)), nf = Math.max(1, Math.round((+s.nFwd || 2) / 2)), maxK = Math.max(2, Math.ceil(Le / pr - 1e-9)); let k = 1, i = 0;   // k = pasangan terdepan yang sudah ada
    while (k < maxK && i < 2000) { const x = (k + 0.5) * pr, nm = 'A' + (++i); pts[nm] = at(x, s.zig ? (i % 2 ? 1 : -1) * W * 0.4 : 0); pts[nm].z += 1.6; const L = []; for (let j = Math.max(0, k - nb + 1); j <= k; j++) L.push(...pair(j)); for (let j = k + 1; j <= Math.min(maxK, k + nf); j++) L.push(...pair(j)); for (const t of L) add(nm, t, nm, true); if (s.direct && i > 1) { add(nm, 'A' + (i - 1), nm, true); add('A' + (i - 1), nm, 'A' + (i - 1), true); } if (s.gyro > 0 && i % s.gyro === 0) obs.push({ t: 'az', from: nm, to: 'L' + Math.min(maxK, k + 1), val: 0, s: (+s.sGyro || 10) / RHO, id: 'gyro' + i }); k += 1; }
    last = 'L' + k;
  }
  if (s.close) { pts[last].fixXY = false; const c = pts[last]; obs.push({ t: 'e', to: last, val: c.e, s: 0.005, id: 'P' }, { t: 'n', to: last, val: c.n, s: 0.005, id: 'P' }, { t: 'z', to: last, val: c.z, s: 0.005, id: 'P' }); }
  const R = N.solveNet({ pts, obs, k: S.k, curv: S.curv }, { sim: true }); if (!R.ok) return R;
  const p = R.pts[last], ref = s.mode === 'poligon' ? 'P0' : 'L0', q = N.relative(R, ref, last, +s.az || 0); return { ...R, last, lat: q.lat, lon: q.lon, sz: Math.sqrt(p.szz), el: q, ce95: q.ce95, prof: Object.entries(R.pts).filter(([k]) => (s.mode === 'poligon' ? /^P/ : /^L/).test(k)).map(([k, v]) => { const r = N.relative(R, ref, k, +s.az || 0); return { k, x: (v.e - 1000) * Math.sin(az) + (v.n - 1000) * Math.cos(az), lat: k === ref ? 0 : r.lat, z: Math.sqrt(v.szz) }; }).sort((a, b) => a.x - b.x) };
}
