// MineGeo - LAPORAN GRADE JALAN (modul murni, tanpa DOM): ruas grade tetap & lengkung vertikal, tabel per interval,
// panjang per kelas grade (batas perusahaan / regulasi), histogram, tanjakan menerus terpanjang, data grafik untuk tata letak.
// Grade dalam persen (+ naik searah stasiun).

export const GRADE_DEF = { co: 8, law: 12, step: 50, bins: [0, 2, 4, 6, 8, 10, 12, 15] };
const r2 = (v) => Math.round(v * 100) / 100;
export const gradeClass = (g, o) => (Math.abs(g) <= o.co + 1e-9 ? 'ok' : Math.abs(g) <= o.law + 1e-9 ? 'warn' : 'bad');
export const CLASS_INFO = { ok: { col: '#16a34a', label: 'Sesuai batas perusahaan' }, warn: { col: '#f59e0b', label: 'Di atas batas perusahaan' }, bad: { col: '#dc2626', label: 'Di atas batas regulasi' } };

// R: { L (panjang), prof(s) → Z desain, ground(s) → Z tanah di as (opsional), name }
export function gradeReport(R, opt = {}) {
  const o = { ...GRADE_DEF, ...opt }, L = R.L, prof = R.prof;
  if (!(L > 0) || typeof prof !== 'function') throw new Error('Belum ada profil jalan');
  // sampel rapat untuk grade lokal
  const n = Math.max(2, Math.min(20000, Math.ceil(L))), ds = L / n, S = [], Z = [], G = [];
  for (let i = 0; i <= n; i++) { const s = i * ds; S.push(s); Z.push(prof(s)); }
  for (let i = 0; i < n; i++) G.push((Z[i + 1] - Z[i]) / ds * 100);
  // panjang per kelas + histogram + tanjakan terpanjang di atas batas perusahaan
  const cls = { ok: 0, warn: 0, bad: 0 }, bins = o.bins.map((b, i) => ({ g0: b, g1: o.bins[i + 1] ?? Infinity, len: 0 }));
  let up = 0, down = 0, rise = 0, fall = 0, sumAbs = 0, gMax = 0, sMax = 0, run = null, runBest = null;
  for (let i = 0; i < n; i++) {
    const g = G[i], a = Math.abs(g); cls[gradeClass(g, o)] += ds; sumAbs += a * ds;
    const b = bins.find(q => a >= q.g0 - 1e-9 && a < q.g1); if (b) b.len += ds;
    if (g > 0) { up += ds; rise += Z[i + 1] - Z[i]; } else { down += ds; fall += Z[i] - Z[i + 1]; }
    if (a > gMax) { gMax = a; sMax = S[i] + ds / 2; }
    if (a > o.co + 1e-9) { if (!run) run = { s0: S[i], s1: S[i + 1], dir: Math.sign(g) }; else run.s1 = S[i + 1]; }
    else if (run) { if (!runBest || run.s1 - run.s0 > runBest.s1 - runBest.s0) runBest = run; run = null; }
  }
  if (run && (!runBest || run.s1 - run.s0 > runBest.s1 - runBest.s0)) runBest = run;
  // ruas: tangen (grade tetap) & lengkung vertikal dari geometri profil; tanpa geometri → kelompok grade ± 0,05 %
  const segs = [], vr = (prof.vranges || []).slice().sort((a, b) => a[0] - b[0]);
  const zA = (s) => prof(Math.max(0, Math.min(L, s)));
  if (prof.pvi && prof.pvi.length >= 2) {
    let s = 0;
    for (const [a, b] of vr) { if (a > s + 0.01) segs.push({ kind: 'tangen', s0: s, s1: Math.min(a, L) }); segs.push({ kind: 'lengkung', s0: Math.max(0, a), s1: Math.min(b, L) }); s = b; }
    if (s < L - 0.01) segs.push({ kind: 'tangen', s0: s, s1: L });
  } else {
    let a = 0; for (let i = 1; i <= n; i++) { if (i === n || Math.abs(G[i] - G[a]) > 0.05) { segs.push({ kind: 'tangen', s0: S[a], s1: S[i] }); a = i; } }
  }
  for (const q of segs) { q.len = q.s1 - q.s0; q.z0 = zA(q.s0); q.z1 = zA(q.s1); q.g = q.len > 1e-9 ? (q.z1 - q.z0) / q.len * 100 : 0; q.gIn = (zA(q.s0 + 0.5) - q.z0) / 0.5 * 100; q.gOut = (q.z1 - zA(q.s1 - 0.5)) / 0.5 * 100; q.cls = gradeClass(q.kind === 'lengkung' ? Math.max(Math.abs(q.gIn), Math.abs(q.gOut)) : q.g, o); }
  // tabel per interval (stasiun tetap + akhir)
  const rows = [], st = Math.max(1, +o.step || 50);
  for (let s = 0; s < L + 1e-6; s = s + st > L && s < L - 1e-6 ? L : s + st) {
    const s1 = Math.min(L, s + st), z = zA(s), zg = R.ground ? R.ground(s) : null, g = s1 > s + 1e-9 ? (zA(s1) - z) / (s1 - s) * 100 : null;
    rows.push({ s, z, zg, dz: zg == null ? null : z - zg, g, cls: g == null ? null : gradeClass(g, o) });
    if (s >= L - 1e-6) break;
  }
  // data grafik ringkas (≤ 600 titik) untuk tata letak: s, z desain, z tanah, grade lokal
  const k = Math.max(1, Math.ceil(n / 600)), chart = [];
  for (let i = 0; i <= n; i += k) { const j = Math.min(n - 1, i); chart.push([r2(S[i]), +Z[i].toFixed(3), R.ground ? (v => v == null ? null : +v.toFixed(3))(R.ground(S[i])) : null, r2(G[j])]); }
  if (chart[chart.length - 1][0] < r2(L)) chart.push([r2(L), +Z[n].toFixed(3), R.ground ? (v => v == null ? null : +v.toFixed(3))(R.ground(L)) : null, r2(G[n - 1])]);
  const pvi = (prof.pvi || []).map(p => ({ ...p }));
  return { name: R.name || '', L, opt: o, cls, bins, up, down, rise, fall, gMax, sMax, gAvg: sumAbs / L, run: runBest, segs, rows, chart, pvi, z0: Z[0], z1: Z[n], zMin: Math.min(...Z), zMax: Math.max(...Z) };
}

// teks CSV (pemisah ;) — tabel interval + ruas
export function gradeCSV(G, t = (s) => s) {
  const f = (v, d = 2) => (v == null || !isFinite(v) ? '' : (+v).toFixed(d));
  const L = [[t('Sta (m)'), t('Z desain (m)'), t('Z tanah (m)'), t('Galian(−) / timbunan(+) di as (m)'), t('Grade ke stasiun berikut (%)'), t('Kelas')].join(';')];
  for (const r of G.rows) L.push([f(r.s), f(r.z, 3), f(r.zg, 3), f(r.dz, 3), f(r.g), r.cls ? t(CLASS_INFO[r.cls].label) : ''].join(';'));
  L.push('', [t('Ruas'), t('Jenis'), t('Sta awal'), t('Sta akhir'), t('Panjang (m)'), t('Grade (%)'), t('Grade masuk (%)'), t('Grade keluar (%)'), t('Kelas')].join(';'));
  G.segs.forEach((q, i) => L.push([i + 1, t(q.kind), f(q.s0), f(q.s1), f(q.len), f(q.g), f(q.gIn), f(q.gOut), t(CLASS_INFO[q.cls].label)].join(';')));
  return L.join('\r\n') + '\r\n';
}
