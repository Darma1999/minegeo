// Data poligon / resection / waterpass tiruan dengan kebenaran yang diketahui (dipakai uji akurasi & e2e Survey).
import * as C from '../src/js/svcore.js';
import { RHO, R_BUMI, D2R } from '../src/js/svnet.js';
export function rng(seed = 7) { let q = seed; const u = () => { q = (q * 16807) % 2147483647; return q / 2147483647; }; return { u, g: () => Math.sqrt(-2 * Math.log(u() || 1e-9)) * Math.cos(2 * Math.PI * u()) }; }
// bidikan dari titik i ke j: { hz, v, sd } persis (kelengkungan bumi & refraksi ikut), + galat acak bila diminta
export function shot(T, i, j, o = {}) {
  const a = T[i], b = T[j], de = b[0] - a[0], dn = b[1] - a[1], h = Math.hypot(de, dn) / (o.sf || 1), kr = (1 - 0.13) / (2 * R_BUMI), w = b[2] + (o.ht || 0) - a[2] - (o.hi || 0) - kr * h * h, r = o.rnd, k = o.noise || 0;
  const n = (s) => (r ? k * s * r.g() : 0); let hz = Math.atan2(de, dn) / D2R - (o.ori || 0) + n((o.sHz || 5) * Math.SQRT2) / 3600, v = Math.atan2(h, w) / D2R + n((o.sV || 5) * Math.SQRT2) / 3600; const sd = Math.hypot(h, w) + (o.dn || 0);
  if (o.face === 2) { hz += 180; v = 360 - v; } return { hz: ((hz % 360) + 360) % 360, v, sd };
}
export function project(T, sets, o = {}) {   // sets: [[titik alat, [sasaran…], { free, hi, ht }]]
  const P = C.newProject(o.name || 'uji'); P.set.ci = P.set.ct = P.set.sh = o.cent ?? 0; P.sources.push({ id: C.nid(P), name: 'uji', kind: 'ts' }); const src = P.sources[0].id;
  sets.forEach(([st, tg, q = {}], i) => { const id = C.nid(P), hi = q.free ? null : q.hi ?? 1.5, ori = (37 * i + 11) % 360; P.setups.push({ id, src, stn: st, hi, free: !!q.free, date: '' }); const dn = Object.fromEntries(tg.map(t => [t, o.rnd ? (o.noise || 0) * 0.002 * o.rnd.g() : 0])); for (const face of o.faces || [1, 2]) for (const t of tg) { const ht = q.ht ?? (q.free ? 0 : 1.6), s = shot(T, st, t, { hi: hi || 0, ht, ori, face, ...o, dn: dn[t] }); P.obs.push({ id: C.nid(P), src, set: id, to: t, ...s, hd: null, dh: null, ht, pc: 0, ppm: 0, code: '', face: null, role: (q.S || []).includes(t) ? 'S' : 'K' }); } });
  for (const [nm, ctl] of Object.entries(o.fix || {})) P.points.push({ name: nm, e: T[nm][0], n: T[nm][1], z: T[nm][2], ctl, sxy: 0, sz: 0, note: '' }); return P;
}
export const E0 = 512000, N0 = 9912000;
export const LOOP = { BM: [E0 - 80, N0 - 60, 101.2], P1: [E0, N0, 100], P2: [E0 + 120, N0 + 35, 103.1], P3: [E0 + 180, N0 + 160, 99.4], P4: [E0 + 60, N0 + 210, 96.2], P5: [E0 - 40, N0 + 110, 98.3], CP: [E0 + 300, N0 + 40, 104.4], CQ: [E0 + 420, N0 + 90, 107.7], D1: [E0 + 90, N0 + 120, 95.5] };
export const loopSets = [['P1', ['BM', 'P5', 'P2']], ['P2', ['P1', 'P3', 'D1'], { S: ['D1'] }], ['P3', ['P2', 'P4']], ['P4', ['P3', 'P5']], ['P5', ['P4', 'P1']]];
export const linkSets = [['P1', ['BM', 'P2']], ['P2', ['P1', 'P3']], ['P3', ['P2', 'CP']], ['CP', ['P3', 'CQ']]];
// decline underground: pasangan prisma dinding tiap 25 m, alat bebas di tengah
export function decline(n = 10) { const T = {}, sets = [], at = (x, off, dz) => [E0 + x * Math.sin(0.6) + off * Math.cos(0.6), N0 + x * Math.cos(0.6) - off * Math.sin(0.6), 50 - x / 7 + dz]; for (let k = 0; k <= n; k++) { T['L' + k] = at(k * 25, -2.3, 1.5); T['R' + k] = at(k * 25, 2.4, 1.4); } for (let i = 1; i < n; i++) { T['FS' + i] = at((i + 0.5) * 25 - 12.5 + 11, i % 2 ? 0.7 : -0.6, 1.6); sets.push(['FS' + i, [i - 1, i, i + 1].flatMap(k => ['L' + k, 'R' + k]), { free: true }]); } return { T, sets }; }
