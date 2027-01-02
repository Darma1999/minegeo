// MineGeo Survey — matriks least square untuk diperiksa sendiri: A, P, L, N, N⁻¹, x, V. Modul murni.
// Satuan di lembar: ukuran sudut ″, ukuran jarak / tinggi mm, koreksi koordinat mm, koreksi arah nol alat ″.
import * as C from './svcore.js';
import { solveNet, RHO } from './svnet.js';
import { colName } from './xlsx.js';
import { byRoute } from './svcalc.js';

export const MAXU = 150, MAXM = 800;
const ANG = (t) => t === 'dir' || t === 'zen' || t === 'az', DEG = 180 / Math.PI;
export const tooBig = (R) => R.u > MAXU || R.m > MAXM;
// satu putaran hitungan MineGeo apa adanya: putaran terakhir yang masih menggeser koordinat ≥ 0.01 mm
export function matrices(P, m) {
  const R = m.ls, S = []; if (!R.ok || tooBig(R)) return null; if (!solveNet(R.B.net, { only: [], trace: s => S.push(s) }).ok) return null;
  const mx = S.map(s => Math.max(0, ...s.D.map((d, i) => (s.U[i][1] === 'o' ? 0 : Math.abs(d))))), k = Math.max(0, mx.findLastIndex(v => v >= 1e-5)), s = S[k], stn = C.setupNames(P), cnt = {}, set = {};
  for (const [id, ax] of s.U) if (ax === 'o') { const n = stn[id] || id; cnt[n] = (cnt[n] || 0) + 1; set[id] = [n, cnt[n]]; }
  const rt = byRoute(m), ord = s.U.map((_, i) => i).sort((a, b) => { const [na, xa] = s.U[a], [nb, xb] = s.U[b]; return (xa === 'o') - (xb === 'o') || (xa === 'o' ? a - b : rt({ name: na }, { name: nb }) || a - b); }), at = []; ord.forEach((i, j) => { at[i] = j; });
  const par = ord.map(i => { const [nm, ax] = s.U[i], o = ax === 'o'; return { name: o ? set[nm][0] + (cnt[set[nm][0]] > 1 ? ` (${set[nm][1]})` : '') : nm, ax, x0: o ? s.ori[nm] * DEG : s.pts[nm][ax], x: s.D[i] * (o ? RHO : 1000), end: o ? R.ori[nm].o * DEG : R.pts[nm][ax] }; }), pu = ord.map(i => (s.U[i][1] === 'o' ? RHO : 1000));
  const obs = s.obs.map(({ o, A, l }) => { const a = ANG(o.t), q = a ? RHO : 1000, r = new Array(par.length).fill(0); for (const [i, v] of A) r[at[i]] += v * q / pu[at[i]]; return { t: o.t, from: o.from || '', to: o.to, ang: a, val: a ? o.val * DEG : o.val, c: a ? (o.val - l) * DEG : o.val - l, s: o.s * q, p: 1 / (o.s * q) ** 2, l: l * q, A: r }; });
  const u = par.length, N = Array.from({ length: u }, () => new Array(u).fill(0)), h = new Array(u).fill(0); for (const o of obs) for (let i = 0; i < u; i++) if (o.A[i]) { h[i] += o.A[i] * o.p * o.l; for (let j = 0; j < u; j++) N[i][j] += o.A[i] * o.p * o.A[j]; }
  const Q = ord.map((i, a) => { const c = s.F.col(i); return ord.map((j, b) => c[j] * pu[a] * pu[b]); }), x = Q.map(r => r.reduce((t, v, j) => t + v * h[j], 0)); par.forEach((p, i) => { p.x = x[i]; }); for (const o of obs) o.v = o.A.reduce((t, a, i) => t + a * x[i], 0) - o.l;
  return { k: k + 1, iter: S.length, mx: mx.map(v => v * 1000), par, obs, N, Q, h, m: obs.length, u, dof: R.dof, s0: R.s0 };
}
const JOBS = { dir: 'Arah Hz', sd: 'Jarak miring', hd: 'Jarak datar', zen: 'Zenit', dh: 'Beda tinggi', az: 'Azimut', e: 'Titik ikat E', n: 'Titik ikat N', z: 'Titik ikat Z' }, AX = { e: 'E', n: 'N', z: 'Z', o: 'Arah nol alat' };
// lembar Excel dengan rumus hidup; kolom A mulai di L supaya ukuran, bobot, dan barisnya sejajar
export function matrixSheet(P, m, tr = s => s) {
  const name = tr('Matriks least square'), M = matrices(P, m); if (!M) return { name, rows: [[{ v: name, s: 'title' }], [{ v: tr(m.ls.ok ? 'Jaringan terlalu besar untuk ditulis sebagai matriks (lebih dari {u} parameter atau {m} ukuran).' : 'Least square belum bisa dihitung.', { u: MAXU, m: MAXM }), s: 'sub' }]], cols: [100] };
  const rows = [], put = (r, c, v, s, f) => { (rows[r] || (rows[r] = []))[c] = f ? { v, s, f } : { v, s }; }, head = (r, c, L) => L.forEach((t, i) => put(r, c + i, t, 'head')), u = M.u, n = M.m, c0 = 11, L0 = colName(c0), L1 = colName(c0 + u - 1), col = (j) => colName(c0 + j), lab = (p) => `${p.ax === 'o' ? 'o' : AX[p.ax]} ${p.name}`;
  put(0, 0, name, 'title');
  [tr('Jumlah ukuran {m}, parameter {u}, ukuran lebih {d}. Hitungan berhenti setelah {k} putaran, yaitu saat koordinat tidak bergeser lagi.', { m: n, u, d: M.dof, k: M.iter }), tr('Lembar ini memuat putaran {k}: dimulai dari koordinat perkiraan X0, lalu dikoreksi sebesar x.', { k: M.k }), tr('Satuan: sudut dalam detik (″), jarak dan koordinat dalam mm. P diagonal, jadi cukup ditulis satu kolom; elemen lainnya nol. Huruf o di judul kolom = arah nol alat.'), tr('Sel biru muda berisi rumus Excel, jadi bisa ditelusuri dan dihitung ulang.')].forEach((t, i) => put(1 + i, 0, t, 'sub'));
  // letak: 1 parameter, 2 ukuran, 3 N, 4 N⁻¹, 5 uji
  const rP = 8, rA = rP + u + 5, rN = rA + n + 3, rQ = rN + u + 3, rU = rQ + u + 2, R1 = (r) => r + 1, V = (c, r, k) => `$${c}$${R1(r)}:$${c}$${R1(r + k - 1)}`;
  put(rP - 2, 0, tr('1. Parameter yang dicari: X = X0 + x'), 'bold'); head(rP - 1, 0, ['No', tr('Titik'), tr('Parameter'), tr('Perkiraan X0 (m / °)'), tr('Koreksi x (mm / ″)'), tr('Hasil X (m / °)'), tr('Hasil MineGeo (m / °)'), tr('Selisih (mm / ″)')]);
  M.par.forEach((p, i) => { const r = rP + i, q = p.ax === 'o' ? 3600 : 1000, d = p.ax === 'o' ? 'd6' : 'd4'; let e = p.end; if (p.ax === 'o') e += 360 * Math.round((p.x0 - e) / 360); put(r, 0, i + 1, 'd0'); put(r, 1, p.name, 'cell'); put(r, 2, tr(AX[p.ax]), 'cell'); put(r, 3, p.x0, d); put(r, 4, p.x, 'calc', `J${R1(rQ + i)}`); put(r, 5, p.x0 + p.x / q, p.ax === 'o' ? 'calc6' : 'calc', `D${R1(r)}+E${R1(r)}/${q}`); put(r, 6, e, d); put(r, 7, (p.x0 + p.x / q - e) * q, 'calc', `(F${R1(r)}-G${R1(r)})*${q}`); });
  put(rA - 3, 0, tr('2. Ukuran, bobot P = 1/σ², L = ukuran − hitungan, dan matriks A'), 'bold'); put(rA - 3, c0, tr('Matriks A ({m} × {u}): perubahan ukuran bila parameter berubah 1 satuan', { m: n, u }), 'bold'); put(rA - 2, c0 - 1, 'x', 'bold');
  head(rA - 1, 0, ['No', tr('Dari'), tr('Ke'), tr('Jenis'), tr('Ukuran (m / °)'), tr('Hitungan dari X0 (m / °)'), 'σ (mm / ″)', 'P', 'L (mm / ″)', 'V = Ax − L']); M.par.forEach((p, j) => { put(rA - 1, c0 + j, lab(p), 'head'); put(rA - 2, c0 + j, p.x, 'calc', `E${R1(rP + j)}`); });
  M.obs.forEach((o, i) => { const r = rA + i, d = o.ang ? 'd6' : 'd4', e = R1(r); put(r, 0, i + 1, 'd0'); put(r, 1, o.from, 'cell'); put(r, 2, o.to, 'cell'); put(r, 3, tr(JOBS[o.t] || o.t), 'cell'); put(r, 4, o.val, d); put(r, 5, o.c, d); put(r, 6, o.s, 'd3'); put(r, 7, o.p, 'calc6', `1/G${e}^2`); put(r, 8, o.l, 'calc', `(E${e}-F${e})*${o.ang ? 3600 : 1000}`); put(r, 9, o.v, 'calc', `SUMPRODUCT(${L0}${e}:${L1}${e},$${L0}$${R1(rA - 2)}:$${L1}$${R1(rA - 2)})-I${e}`); o.A.forEach((a, j) => put(r, c0 + j, a, 'd4')); });
  const pv = V('H', rA, n), lv = V('I', rA, n), Ac = (j) => V(col(j), rA, n);
  put(rN - 2, 0, tr('3. Persamaan normal: N = AᵀPA'), 'bold'); put(rN - 2, c0, tr('Matriks N ({u} × {u})', { u }), 'bold'); put(rN - 1, 9, 'AᵀPL', 'head');
  put(rQ - 2, 0, tr('4. Penyelesaian: x = N⁻¹ · AᵀPL'), 'bold'); put(rQ - 2, c0, tr('Matriks N⁻¹ ({u} × {u})', { u }), 'bold'); put(rQ - 1, 9, 'x (mm / ″)', 'head');
  M.par.forEach((p, i) => { put(rN - 1, c0 + i, lab(p), 'head'); put(rQ - 1, c0 + i, lab(p), 'head'); put(rN + i, 9, M.h[i], 'calc', `SUMPRODUCT(${Ac(i)},${pv},${lv})`); put(rN + i, 10, lab(p), 'cell'); put(rQ + i, 9, p.x, 'calc', `SUMPRODUCT(${V(col(i), rQ, u)},${V('J', rN, u)})`); put(rQ + i, 10, lab(p), 'cell'); for (let j = 0; j < u; j++) { put(rN + i, c0 + j, M.N[i][j], 'calc6', `SUMPRODUCT(${Ac(i)},${pv},${Ac(j)})`); put(rQ + i, c0 + j, M.Q[i][j], 'calc6'); } });
  Object.assign(rows[rQ][c0], { f: `MINVERSE(${L0}${R1(rN)}:${L1}${R1(rN + u - 1)})`, arr: `${L0}${R1(rQ)}:${L1}${R1(rQ + u - 1)}` });
  const vv = M.obs.reduce((t, o) => t + o.v * o.v * o.p, 0); put(rU - 1, 0, tr('5. Uji: σ0 = √(VᵀPV / ukuran lebih)'), 'bold'); [['VᵀPV', vv, `SUMPRODUCT(${V('J', rA, n)},${V('J', rA, n)},${pv})`], [tr('Ukuran lebih'), M.dof, `${n}-${u}`], ['σ0', M.dof ? Math.sqrt(vv / M.dof) : '', M.dof ? `SQRT(E${R1(rU)}/E${R1(rU + 1)})` : ''], [tr('σ0 menurut MineGeo'), M.s0 ?? '', '', 'd4']].forEach(([t, v, f, s], i) => { put(rU + i, 1, t, 'cell'); put(rU + i, 4, v, s || 'calc', f); });
  return { name, rows: Array.from(rows, r => (r ? Array.from(r, q => q ?? null) : [])), cols: [5, 14, 14, 16, 18, 18, 18, 14, 14, 14, 16, ...new Array(u).fill(13)] };
}
