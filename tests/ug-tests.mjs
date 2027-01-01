// Uji solid tambang bawah tanah: terowongan dari centerline, titik / garis total station, penampang, point cloud scanner, pembaca awan titik,
// gabung bukaan, desain vs aktual, kemajuan per periode.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import * as U from '../src/js/ug.js'; import * as C from '../src/js/ugcloud.js'; import * as BO from '../src/js/boolean.js'; import { solidStats } from '../src/js/solid.js'; import { readCloud, setLazLoader } from '../src/js/pcread.js';
import ManifoldModule from 'manifold-3d'; import { createLazPerf } from 'laz-perf';

const O = [512000, 9912000, -250], A = (L) => L.map(q => [q[0] + O[0], q[1] + O[1], q[2] + O[2]]);
export function rng(seed) { let s = seed; const u = () => (s = (s * 16807) % 2147483647) / 2147483647; return { u, g: () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(6.283185307 * u()) }; }
// titik acak merata di permukaan solid (tiruan hasil scanner)
export function onMesh(S, n, R, { keep = () => true, noise = 0.005 } = {}) {
  const P = [], W = []; let t = 0; for (let i = 0; i < S.tris.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => S.pts[S.tris[i + k]]), u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]); t += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; W.push(t); }
  for (let j = 0; j < n; j++) { const r = R.u() * t; let lo = 0, hi = W.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (W[m] < r) lo = m + 1; else hi = m; } let p = R.u(), q = R.u(); if (p + q > 1) { p = 1 - p; q = 1 - q; } const [a, b, c] = [0, 1, 2].map(k => S.pts[S.tris[3 * lo + k]]), x = a.map((v, k) => v + (b[k] - v) * p + (c[k] - v) * q + noise * R.g()); if (keep(x)) P.push(x); } return P;
}
export default async function ({ sec, check, checkTrue }) {
  BO.setManifoldLoader(() => ManifoldModule()); setLazLoader(() => createLazPerf());
  const pct = (name, want, S, tol) => { const s = solidStats(S.pts, S.tris); check(name, want, s.volume, want * tol / 100, 'm³'); checkTrue(name + ': tertutup rapat', s.watertight && !s.inverted, `${s.openEdges} sisi terbuka`); };
  const R = rng(3), rect = U.profile('rect', 5, 5), arch = U.profile('arch', 5, 5, { rise: 2.5, seg: 60 }), a24 = U.profile('arch', 5, 5, { rise: 2.5, seg: 24 }), aA = 5 * 2.5 + Math.PI * 2.5 * 2.5 / 2;
  const line = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * 1.2; line.push([60 * Math.sin(a), 60 * (1 - Math.cos(a)), i * 0.15]); } const off = (u, v) => A(line.map((p, i) => { const a = i / 60 * 1.2; return [p[0] + Math.sin(a) * u, p[1] - Math.cos(a) * u, p[2] + v]; }));

  sec('80. Underground: terowongan dari centerline');
  pct('Kotak 5 × 5 lurus 50 m', 1250, U.tunnelAlong(A([[0, 0, 0], [0, 50, 0]]), rect), 1e-7); pct('Tapal kuda 50 m arah serong', aA * 50, U.tunnelAlong(A([[0, 0, 0], [30, 40, 0]]), arch), 0.03);
  pct('Belok 90° sambil naik (jarak mendatar × luas tegak)', 25 * 90, U.tunnelAlong(A([[0, 0, 0], [0, 50, 5], [40, 50, 9]]), rect), 1e-7); pct('Shaft Ø4 m tegak 100 m', Math.PI * 400, U.tunnelAlong(A([[0, 0, 0], [0, 0, -100]]), U.profile('circle', 4, 0, { seg: 60 })), 0.2);
  const rs = [[0, 0, 0], [20, 0, 55], [40, 5, 110]]; pct('Raise miring Ø3 m', Math.PI * 2.25 * U.pathLength(rs), U.tunnelAlong(A(rs), U.profile('circle', 3, 0, { seg: 60 })), 0.2);
  const cu = U.profileFromRing([[100, 200], [106, 200], [106, 204], [103, 206], [100, 204]]); pct('Bentuk gambar sendiri (luas 30 m²)', 30 * 20, U.tunnelAlong(A([[0, 0, 0], [20, 0, 0]]), cu), 1e-6);
  const fl = U.filletPath([[0, 0, 0], [0, 50, 0], [50, 50, 0]], 10, 0.1); check('Belokan dihaluskan jari-jari 10 m: panjang', 80 + Math.PI * 5, U.pathLength(fl), 0.01, 'm');
  let e = ''; try { U.tunnelAlong(A([[0, 0, 0], [0, 50, 0], [1, 1, 0]]), rect); } catch (x) { e = x.message; } checkTrue('Belokan balik arah ditolak dengan pesan jelas', /terlalu tajam/.test(e));

  sec('81. Underground: solid dari hasil ukur total station');
  const D = U.tunnelAlong(A(line), arch), box = U.tunnelAlong(A(line), rect).stats.volume, mix = (L) => L.map(v => [R.u(), v]).sort((p, q) => p[0] - q[0]).map(v => v[1]);
  pct('4 garis TS (lantai & atap kiri-kanan), centerline otomatis', box, U.solidFromPoints([], null, { lines: [off(-2.5, 0), off(2.5, 0), off(-2.5, 5), off(2.5, 5)] }), 0.05);
  const D2 = U.tunnelAlong(A(line.filter((_, i) => i % 3 === 0)), a24); pct('Titik TS di 21 penampang, urutan acak, tanpa centerline', D2.stats.volume, U.solidFromPoints(mix(D2.pts)), 0.3); pct('… dengan centerline lantai', D2.stats.volume, U.solidFromPoints(mix(D2.pts), A(line)), 0.3);
  const sp = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 3; sp.push([25 * Math.cos(a), 25 * Math.sin(a), i / 120 * 35]); } const SP = U.tunnelAlong(A(sp), a24); pct('Ramp spiral 1,5 putaran dari titik + centerline', SP.stats.volume, U.solidFromPoints(SP.pts, A(sp)), 0.8);
  const P4 = U.solidFromPoints(D2.pts.filter(p => p[2] < O[2] + 4 || p[1] > O[1] + 20), A(line)); checkTrue('Atap yang tidak terukur dilaporkan', P4.info.holes.some(h => h.side === 'atap'), JSON.stringify(P4.info.holes));
  const used = U.solidFromPoints(D2.pts); checkTrue('Titik ukur menjadi sudut solid tanpa digeser', D2.pts.filter(p => used.pts.some(q => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6)).length > D2.pts.length * 0.97);
  const secs = [0, 10, 25, 40, 60].map(i => { const a = i / 60 * 1.2, p = line[i]; return A(arch.map(([u, v]) => [p[0] + Math.sin(a) * u, p[1] - Math.cos(a) * u, p[2] + v])); }), want = solidStats(...Object.values((({ pts, tris }) => ({ pts, tris }))(U.solidFromSections(secs, { order: 'given' })))).volume, mixd = mix(secs); mixd[1] = mixd[1].slice().reverse(); pct('5 penampang drift: urutan & arah gambar acak, hasil sama', want, U.solidFromSections(mixd), 0.01);
  pct('Stope miring dari 2 level, jumlah titik berbeda', 4000, U.solidFromSections([[[0, 0, 0], [20, 0, 0], [20, 10, 0], [0, 10, 0]], [[5, 2, 20], [25, 2, 20], [25, 12, 20], [15, 12, 20], [5, 12, 20]]].map(A)), 1e-6);

  sec('82. Underground: point cloud scanner');
  const prof = U.profile('arch', 5, 5, { rise: 2, seg: 24 }), dr = U.tunnelAlong(A([[0, 0, 0], [0, 40, 2]]), prof), x1 = U.tunnelAlong(A([[-20, 20, 1], [20, 20, 1]]), prof), X = await BO.solidBoolean(dr, x1, 'union');
  const scan = async (name, S, n, o = {}, tol = 1) => { const T = new C.Thin(0.06); for (const p of onMesh(S, n, R, o)) T.add(...p); for (const p of o.extra || []) T.add(...p); const c = T.done(), reach = o.reach || (await C.suggestReach(c, { seeds: o.seeds })).reach, r = await C.solidFromCloud(c, { reach, h: 0.25, seeds: o.seeds }); pct(name, o.want || S.stats.volume, r, tol); return { r, reach, c }; };
  const s1 = await scan('Drift 40 m, noise 5 mm', dr, 60000); const sm = await BO.simplifySolid(s1.r, 0.01); check('… disederhanakan 1 cm: volume tetap', solidStats(s1.r.pts, s1.r.tris).volume, sm.stats.volume, 1, 'm³'); checkTrue('… segitiga jauh lebih sedikit & tetap rapat', sm.tris.length < s1.r.tris.length / 2 && sm.stats.watertight, `${s1.r.tris.length / 3} → ${sm.tris.length / 3}`);
  { const q = { pts: sm.pts.map(p => p.map(v => +v.toFixed(3))), tris: sm.tris }; checkTrue('… solid scan siap dipakai boolean, juga setelah koordinatnya dibulatkan ke mm (Surpac)', BO.prepareMesh(sm.pts, sm.tris).closed && BO.prepareMesh(q.pts, q.tris).closed); }
  await scan('Kedua ujung terbuka (ditutup datar)', dr, 60000, { keep: p => p[1] - O[1] > 0.03 && p[1] - O[1] < 39.97 }); await scan('Persimpangan 4 arah', X, 110000);
  const who = []; for (let i = 0; i < 4000; i++) { const a = R.u() * 6.28; who.push([O[0] + 0.25 * Math.cos(a), O[1] + 20 + 0.25 * Math.sin(a), O[2] + 2 + R.u() * 1.7]); } await scan('Orang di tengah drift tidak mengurangi volume', dr, 60000, { extra: who });
  const st = U.solidFromSections([[[0, 0, 0], [25, 0, 0], [25, 12, 0], [0, 10, 0]], [[4, 2, 15], [30, 1, 15], [28, 16, 15], [3, 14, 15]], [[8, 5, 32], [26, 6, 32], [25, 15, 32], [9, 16, 32]]].map(A)), ss = await scan('Stope 25 × 12 × 32 m: ukuran bukaan dicari sendiri', st, 70000); checkTrue('… ukuran bukaan yang dipilih cukup besar', ss.reach >= 14, ss.reach + ' m');
  const up = U.tunnelAlong(A([[0, 0, 15], [0, 40, 17]]), prof), two = { pts: dr.pts.concat(up.pts), tris: dr.tris.concat(up.tris.map(i => i + dr.pts.length)), stats: { volume: dr.stats.volume + up.stats.volume } }, t2 = await scan('Dua level berjarak 10 m: batuan di antaranya tidak ikut', two, 120000); checkTrue('… tepat dua bagian', t2.r.info.parts === 2, String(t2.r.info.parts));
  await scan('… hanya level yang ditunjuk garis', two, 120000, { seeds: A([[0, 10, 2], [0, 30, 3]]), want: dr.stats.volume });

  sec('83. Pembaca awan titik (LAS, LAZ, E57, PLY, PTS, PTX, XYZ, CSV)');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'cloud'), ref = fs.readFileSync(path.join(dir, 'acuan.xyz'), 'utf8').trim().split(/\r?\n/).map(l => l.trim().split(/\s+/).map(Number)), src = (b, name) => ({ name, size: b.length, read: async (o, n) => new Uint8Array(b.subarray(o, o + n)) });
  for (const f of fs.readdirSync(dir).sort()) {   // dibuat dengan laspy, lazrs, dan libE57
    const b = fs.readFileSync(path.join(dir, f)), P = [], r = await readCloud(src(b, f), (x, y, z) => P.push([x, y, z])), Q = f === 'padat.e57' ? ref.filter((_, i) => i !== 14) : ref; let m = P.length === Q.length ? 0 : Infinity; P.forEach((p, i) => { for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(p[k] - Q[i][k])); });
    check(`${f}: ${r.format}, ${P.length} titik, selisih terbesar`, 0, m, 2e-5, 'm'); if (/e57|ptx/.test(f)) checkTrue(`${f}: posisi alat terbaca`, r.scanners.length > 0 && Math.abs(r.scanners[0][1] - 9912010) < 0.01);
  }
  for (const [n, txt] of [['desimal koma', '512000,5 9912000,25 -250,125\r\n512001,5 9912001,25 -249,5\r\n'], ['kepala kolom Y X Z', 'Y,X,Z\n9912000.25,512000.5,-250.125\n9912001.25,512001.5,-249.5\n'], ['tab + warna', '512000.5\t9912000.25\t-250.125\t255\t0\t0\n512001.5\t9912001.25\t-249.5\t1\t2\t3']]) { const P = []; await readCloud(src(Buffer.from(txt), 'a.txt'), (...p) => P.push(p)); checkTrue(`Teks ${n}`, P.length === 2 && P[0].join() === '512000.5,9912000.25,-250.125' && P[1][2] === -249.5, JSON.stringify(P)); }
  let bad = 0; for (const f of ['drift2.las', 'drift4.laz', 'drift.e57', 'drift.ply']) { const b = fs.readFileSync(path.join(dir, f)); for (const k of [150, Math.floor(b.length * 0.5)]) { try { let n = 0; await readCloud(src(b.subarray(0, k), f), () => n++); if (n > ref.length) bad++; } catch (x) { if (!(x instanceof Error)) bad++; } } } checkTrue('Berkas terpotong tidak membuat aplikasi macet', bad === 0);

  sec('84. Underground: gabung, desain vs aktual, kemajuan per periode');
  const L = A([[0, 0, 0], [0, 40, 2], [30, 70, 4]]), ds = U.tunnelAlong(L, U.profile('rect', 5, 5)), ac = U.tunnelAlong(L, U.profile('rect', 5.4, 5.2)), cr = U.tunnelAlong(A([[-20, 20, 1], [20, 20, 1]]), rect), un = await BO.uniteSolids([ds, cr]);
  check('Gabung: jumlah − tumpang = volume gabungan', un.sum - un.overlap, un.stats.volume, 1e-6, 'm³'); check('Tumpang di persimpangan (5 × 5 × 5 m, selisih kemiringan)', 123.4375, un.overlap, 0.01, 'm³');
  const w = U.reachOf(L, ds, ac), ax = U.axisFor(L, w), N = U.pathLength(ax), c = await BO.compareSolids(ds, ac, U.stations(ax, -1, N + 1, 5), w), sum = (k) => c.rows.reduce((s, r) => s + r[k], 0);
  check('Desain − underbreak + overbreak = aktual', c.vA, c.vD - c.vUnder + c.vOver, 1e-5, 'm³'); check('Overbreak total', ac.stats.volume - ds.stats.volume, c.vOver, 0.01, 'm³'); check('Jumlah per ruas = total desain (termasuk di belokan)', c.vD, sum('design'), c.vD * 0.006, 'm³'); check('Jumlah per ruas = total overbreak', c.vOver, sum('over'), c.vOver * 0.02, 'm³');
  const sl = U.slicePlane(ds, { ...U.stations(L, 19.9, 20.1, 1e9)[0], t: [0, 1, 0], r: [1, 0, 0], u: [0, 0, 1] }); const xs = sl.flatMap(s => [s[0], s[2]]), ys = sl.flatMap(s => [s[1], s[3]]); check('Lebar penampang dari irisan', 5, Math.max(...xs) - Math.min(...xs), 1e-6, 'm'); check('Tinggi penampang dari irisan', 5, Math.max(...ys) - Math.min(...ys), 1e-6, 'm');
  const old = U.tunnelAlong(A([[0, 0, 0], [0, 30, 0]]), rect), nw = U.tunnelAlong(A([[0, -0.001, -0.01], [0, 47.3, -0.01]]), U.profile('rect', 5.06, 5.05)), only = U.tunnelAlong(A([[0, 30, 0], [0, 47.3, 0]]), rect), adv = async (B) => { const P = U.pathOfSolid(B), q = U.reachOf(P, old, B), F = U.axisFor(P, q), r = await BO.compareSolids(old, B, U.stations(F, -0.5, U.pathLength(F) + 0.5, 2), q); return { r, m: U.advanceMeters(r.rows) }; };
  const a1 = await adv(nw), a2 = await adv(only); check('Meter maju 17,3 m (solid baru berisi seluruh drift, ukuran sedikit beda)', 17.3, a1.m.meters, 0.15, 'm'); check('Meter maju 17,3 m (solid baru hanya bagian baru)', 17.3, a2.m.meters, 0.15, 'm'); check('Volume kemajuan bagian baru', 17.3 * 25, a2.r.vOver, 1e-5, 'm³');
}
