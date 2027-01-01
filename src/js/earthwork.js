// MineGeo - ANALISA EARTHWORK & GEOTEKNIK DESAIN JALAN (modul murni, tanpa DOM — diuji di tests/accuracy.mjs)
//
// Menilai hasil buildCorridor() TANPA mengubah desain / parameter pengguna:
//  1. Kelas lereng samping (kemiringan tanah melintang) → metode kerja lapangan:
//       < 40 %   galian-timbunan seimbang (cut & fill), cukup dozer
//       40–55 %  galian penuh (full bench); sisa galian boleh didorong ke samping & dipadatkan bila ada tempat stabil
//       > 55 %   galian penuh + sisa galian WAJIB diangkut (end-haul) — tidak bisa tanpa alat angkut
//     (batas bisa diubah; mengikuti pedoman jalan hutan / jalan angkut di lereng)
//  2. Stabilitas timbunan (penyaringan, lereng tak hingga material tanpa kohesi): FK = k · tan φ / tan β
//       • lereng tunggal (batter) dan lereng keseluruhan (dengan berm) dari parameter timbunan
//       • alas timbunan: β = kemiringan tanah asli di bawah timbunan (timbunan meluncur di atas lereng asli)
//       k = 1 kering; k = γ'/γsat ≈ 0,51 bila jenuh dengan rembesan sejajar lereng
//     Bukan pengganti kajian geoteknik (kohesi, muka air, gempa, metode irisan).
//  3. Neraca material: galian (bank) × faktor → setara timbunan padat.
//       • tanpa alat angkut: dipakai di stasiun yang sama, lalu didorong dozer ≤ jarak dorong ke timbunan terdekat;
//         sisa dibuang ke samping di tempat stabil terdekat (sisi bawah) dalam jarak dorong, bila tidak ada → ditandai
//       • dengan alat angkut: diagram mass haul (Bruckner), garis seimbang, jarak angkut rata-rata, buangan / borrow
//  4. Zona tidak sesuai (rentang stasiun) + temuan (pesan teknis) + putusan bisa / tidak bisa.

const D2R = Math.PI / 180;

export const EW_DEF = {
  haul: 'none',      // 'none' = tanpa alat angkut (dozer saja) | 'truck' = ada alat angkut
  push: 60,          // jarak dorong dozer maks (m) — ekonomis ±17–90 m tergantung kelandaian
  phi: 35,           // sudut geser dalam material timbunan (°)
  water: 'dry',      // 'dry' | 'sat' (jenuh, rembesan sejajar lereng)
  fsSingle: 1.1,     // FK min lereng tunggal
  fsMin: 1.3,        // FK min lereng keseluruhan / alas timbunan / tempat buang
  clsBal: 40,        // batas kelas lereng samping (%) seimbang → galian penuh
  clsBench: 55,      // batas (%) galian penuh → wajib angkut
  keySlope: 20,      // tanah asli lebih curam dari ini (%) di bawah timbunan → wajib undakan kunci (benching / keyway)
  factor: null,      // galian bank → timbunan padat (kosong = faktor kembang profil)
  cutHmax: 30,       // tinggi lereng galian di atas ini (m) → perlu kajian geoteknik lereng galian
  nearest: false,    // profil 'utamakan tanah asli': timbunan hanya dari galian jalan terdekat (tabel alokasi)
  haulMax: 250       // jarak angkut maks galian → timbunan untuk alokasi terdekat (m)
};

export const waterK = (w) => (w === 'sat' ? (20 - 9.81) / 20 : 1);
export function fsInfinite(phi, beta, k = 1) { return k * Math.tan(phi * D2R) / Math.tan(Math.max(0.05, beta) * D2R); }
// sudut maksimum yang masih memenuhi FK
export function maxAngleFor(phi, fs, k = 1) { return Math.atan(k * Math.tan(phi * D2R) / Math.max(1e-6, fs)) / D2R; }
// sudut lereng keseluruhan dari jenjang [{h, a, w}]
export function overallOf(cfg) {
  const rows = cfg && cfg.rows && cfg.rows.length ? cfg.rows : null;
  if (!rows) { const a = +(cfg && cfg.a) || 37; return { single: a, overall: a }; }
  let H = 0, U = 0; for (const r of rows) { const h = +r.h > 0 ? +r.h : 10, a = +r.a || 37; H += h; U += h / Math.tan(a * D2R) + (+r.w || 0); }
  return { single: Math.max(...rows.map(r => +r.a || 37)), overall: Math.atan(H / Math.max(1e-6, U)) / D2R };
}

function sideOf(sec, sd) { const L = sec.line, i = L.findIndex(p => p.code === 'CL'); return sd === 'L' ? L.slice(0, i).reverse() : L.slice(i + 1); }
const hingeOf = (arr) => { let h = null; for (const p of arr) if (/^(EOP|BUNDO|DITCHO)$/.test(p.code)) h = p; return h || arr[0] || null; };

// rentang stasiun berurutan dengan tanda yang sama → [{ s0, s1, i0, i1 }] (celah ≤ gap stasiun digabung)
export function runsOf(flags, S, gap = 1) {
  const out = []; let a = null, last = -9;
  flags.forEach((f, i) => {
    if (!f) return;
    if (a && i - last <= gap + 1) { a.i1 = i; a.s1 = S[i]; } else { if (a) out.push(a); a = { i0: i, i1: i, s0: S[i], s1: S[i] }; }
    last = i;
  });
  if (a) out.push(a);
  return out;
}
const lenOf = (runs, S, ds) => runs.reduce((t, r) => { let L = 0; for (let i = r.i0; i <= r.i1; i++) L += ds[i]; return t + L; }, 0);
export const fmtRuns = (runs, max = 6) => runs.slice(0, max).map(r => (Math.abs(r.s1 - r.s0) < 0.5 ? `${r.s0.toFixed(0)}` : `${r.s0.toFixed(0)}–${r.s1.toFixed(0)}`)).join(', ') + (runs.length > max ? `, … (+${runs.length - max})` : '');
import { trS, NUM, PLAIN } from './i18n.js';
import { allocateNearest } from './roadeng.js';
const n0 = (v) => Math.round(v).toLocaleString(NUM, PLAIN);
const n1 = (v, d = 1) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });

// C = hasil buildCorridor; T = templat (W, fill, cut, …); swell = faktor kembang profil; opt = EW_DEF parsial
export function analyzeEarthwork(C, T, opt = {}, swell = 1) {
  const o = { ...EW_DEF, ...opt };
  const st = C.stations, n = st.length, S = st.map(s => s.s);
  const ds = S.map((s, i) => (n < 2 ? 0 : ((S[Math.min(n - 1, i + 1)] - S[Math.max(0, i - 1)]) / 2)));
  const k = waterK(o.water), f = o.factor != null && o.factor !== '' && isFinite(+o.factor) && +o.factor > 0 ? +o.factor : (+swell || 1);
  const W = T.W || 10, b = W / 2 + 10;
  const fillA = overallOf(T.fill || { a: 37 }), cutA = overallOf(T.cut || { a: 60 });
  const aSpoil = maxAngleFor(o.phi, o.fsMin, k), keyAng = Math.atan(o.keySlope / 100) / D2R;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const s = st[i], sec = s.sec, gz = sec.gz;
    const gl = gz(-b), gr = gz(b);
    const xs = gl == null || gr == null ? null : Math.abs(gl - gr) / (2 * b) * 100;
    const cls = xs == null ? null : xs < o.clsBal ? 'bal' : xs < o.clsBench ? 'bench' : 'haul';
    const r = { s: s.s, x: s.x, y: s.y, z: s.z, xs, cls, hang: false, fill: false, gAng: 0, fsBase: Infinity, key: false, cutH: 0, wall: false, flat: false,
      cutV: (sec.cutA || 0) * ds[i], fillV: (sec.fillA || 0) * ds[i], ds: ds[i] };
    for (const sd of ['L', 'R']) {
      if (sec['fb' + sd] === 'wall') r.wall = true; else if (sec['fb' + sd] === 'flat') r.flat = true;
      const arr = sideOf(sec, sd), h = hingeOf(arr), e = arr[arr.length - 1];
      if (!h || !e) continue;
      if (sec['miss' + sd]) r.hang = true;
      const sg = sd === 'L' ? -1 : 1, gh = gz(h.u);
      if (sec['cut' + sd]) { if (e.code === 'DAY') r.cutH = Math.max(r.cutH, e.z - h.z); continue; }
      if (gh == null) continue;
      const du = Math.abs(e.u - h.u);
      if (h.z - gh < 0.3 && du < 1) continue;                    // praktis tanpa timbunan di sisi ini
      r.fill = true;
      const L = Math.max(5, Math.min(30, du || 5)), g2 = gz(h.u + sg * L);
      const ang = g2 == null ? 0 : Math.max(0, Math.atan2(gh - g2, L) / D2R);
      r.gAng = Math.max(r.gAng, ang); r.fsBase = Math.min(r.fsBase, fsInfinite(o.phi, ang, k));
      if (ang > keyAng) r.key = true;
    }
    rows.push(r);
  }
  // ---- neraca material ----
  const cutE = rows.map(r => r.cutV * f), fillN = rows.map(r => (r.hang ? 0 : r.fillV)), fillBad = rows.reduce((a, r) => a + (r.hang ? r.fillV : 0), 0);
  const totCut = rows.reduce((a, r) => a + r.cutV, 0), totCutE = totCut * f, totFill = rows.reduce((a, r) => a + r.fillV, 0), totFillN = totFill - fillBad;
  const ratio = totCutE / Math.max(1, totFillN);
  const status = Math.abs(ratio - 1) <= 0.05 ? 'seimbang' : ratio > 1 ? 'surplus' : 'kurang';
  const M = []; { let m = 0; for (let i = 0; i < n; i++) { m += cutE[i] - fillN[i]; M.push(m); } }
  const bal = { cut: totCut, cutE, factor: f, fill: totFill, fillBuild: totFillN, fillBad, ratio, status, net: totCutE - totFillN, M };
  // jarak angkut rata-rata (truk): garis seimbang = median ordinat mass haul
  { const srt = M.map((m, i) => [m, ds[i]]).sort((a, c) => a[0] - c[0]); let half = srt.reduce((a, q) => a + q[1], 0) / 2, med = 0; for (const [m, w] of srt) { half -= w; if (half <= 0) { med = m; break; } }
    let I = 0; for (let i = 0; i < n; i++) I += Math.abs(M[i] - med) * ds[i];
    const matched = Math.min(totCutE, totFillN); bal.balanceLine = med; bal.avgHaul = matched > 1 ? I / matched : 0; bal.haulVol = I; }
  // ---- tanpa alat angkut: imbang di tempat + dorong dozer ≤ push ----
  const rem = cutE.slice(), need = fillN.slice();
  for (let i = 0; i < n; i++) { const t = Math.min(rem[i], need[i]); rem[i] -= t; need[i] -= t; }
  let usedSame = 0; for (let i = 0; i < n; i++) usedSame += cutE[i] - rem[i];
  let usedPush = 0;
  for (let j = 0; j < n; j++) {
    if (need[j] <= 1e-9) continue;
    const idx = []; for (let q = j - 1; q >= 0 && S[j] - S[q] <= o.push; q--) idx.push(q); for (let q = j + 1; q < n && S[q] - S[j] <= o.push; q++) idx.push(q);
    idx.sort((a, c) => Math.abs(S[a] - S[j]) - Math.abs(S[c] - S[j]));
    for (const q of idx) { if (rem[q] <= 0) continue; const t = Math.min(rem[q], need[j]); rem[q] -= t; need[j] -= t; usedPush += t; if (need[j] <= 1e-9) break; }
  }
  // tempat buang stabil terdekat untuk sisa galian (sisi bawah, tanah ≤ sudut aman, dalam jarak dorong dari as)
  const site = rows.map(() => null);
  for (let i = 0; i < n; i++) {
    if (rem[i] <= 1e-6) continue;
    const sec = st[i].sec, gz = sec.gz; let best = null;
    for (const sd of ['L', 'R']) {
      const sg = sd === 'L' ? -1 : 1, arr = sideOf(sec, sd), e = arr[arr.length - 1]; if (!e) continue;
      const gO = gz(sg * (W / 2 + 20)); if (gO == null || gO > st[i].z + 1) continue;           // hanya sisi yang turun (dozer mendorong ke bawah)
      const u0 = Math.abs(e.u), lim = Math.max(o.push, u0) + 0.01;
      for (let u = u0; u <= lim; u += 2) { const g0 = gz(sg * u), g1 = gz(sg * (u + 10)); if (g0 == null || g1 == null) break; if (Math.atan2(Math.abs(g0 - g1), 10) / D2R <= aSpoil) { if (!best || u < best.d) best = { d: u, sd, x: st[i].x - sec.nx * sg * u, y: st[i].y - sec.ny * sg * u, z: g0 }; break; } }
    }
    site[i] = best;
  }
  let waste = 0, wasteNoSite = 0, borrow = 0; const noSite = rows.map(() => false), short = rows.map(() => false);
  for (let i = 0; i < n; i++) { if (rem[i] > 1e-6) { if (site[i] && site[i].d <= o.push + 1e-6) waste += rem[i]; else { wasteNoSite += rem[i]; noSite[i] = rem[i] > 0.5 * Math.max(1, ds[i]); } } if (need[i] > 1e-6) { borrow += need[i]; short[i] = need[i] > 0.5 * Math.max(1, ds[i]); } }
  const local = { usedSame, usedPush, waste, wasteNoSite, borrow, rem, need, site };
  // ---- timbunan hanya dari galian jalan, terdekat dulu (≤ haulMax) — tabel alokasi per bagian timbunan ----
  let near = null;
  if (o.nearest) {
    const al = allocateNearest(S, rows.map(r => r.cutV), fillN, { swell: f, dmax: o.haulMax });
    near = { ...al, table: allocTable(S, ds, fillN, al), same: al.moves.reduce((a, m) => a + (m.from === m.to ? m.v : 0), 0) };
  }
  // ---- panjang per kelas / zona ----
  const len = (fl) => rows.reduce((a, r, i) => a + (fl(r, i) ? ds[i] : 0), 0);
  const classes = { bal: len(r => r.cls === 'bal'), bench: len(r => r.cls === 'bench'), haul: len(r => r.cls === 'haul'), none: len(r => r.cls == null) };
  const fsSingle = fsInfinite(o.phi, fillA.single, k), fsOverall = fsInfinite(o.phi, fillA.overall, k);
  const zdef = [
    ['gantung', 'error', 'Lereng tidak bertemu tanah (menggantung) — tidak bisa dibangun', (r) => r.hang],
    ['fk1', 'error', `Alas timbunan tidak stabil (FK < ${n1(o.fsSingle, 1)})`, (r) => r.fill && !r.hang && r.fsBase < o.fsSingle],
    ['fk2', 'warn', `Alas timbunan kritis (FK ${n1(o.fsSingle, 1)}–${n1(o.fsMin, 1)})`, (r) => r.fill && !r.hang && r.fsBase >= o.fsSingle && r.fsBase < o.fsMin],
    ['angkut', o.haul === 'none' ? 'error' : 'info', `Lereng samping > ${o.clsBench} % — galian penuh, sisa galian wajib diangkut`, (r) => r.cls === 'haul'],
    ['buang', o.haul === 'none' ? 'error' : 'info', `Sisa galian tanpa tempat buang stabil dalam ${n0(o.push)} m`, (r, i) => noSite[i]],
    ['kurang', o.haul === 'none' ? 'warn' : 'info', `Timbunan tanpa sumber galian dalam ${n0(o.push)} m`, (r, i) => short[i]],
    ['tanpasumber', 'warn', `Timbunan tanpa sumber galian jalan dalam ${n0(o.haulMax)} m`, (r, i) => !!near && near.borrow[i] > 0.5 * Math.max(1, ds[i])],
    ['dinding', 'warn', 'Perbaikan otomatis: dinding penahan / timbunan batu', (r) => r.wall]
  ];
  const zones = zdef.map(([kind, level, label, fn]) => { const runs = runsOf(rows.map((r, i) => !!fn(r, i)), S, 2); return { kind, level, label: trS(label), runs, length: lenOf(runs, S, ds) }; }).filter(z => z.runs.length);
  // ---- temuan (pernyataan teknis) ----
  const F = []; const add = (level, code, msg) => F.push({ level, code, msg: trS(msg) });
  const Z = (kd) => zones.find(z => z.kind === kd);
  if (bal.status === 'seimbang') add('ok', 'neraca', `Material seimbang: galian ${n0(totCut)} m³ bank × ${n1(f, 2)} = ${n0(totCutE)} m³ ≈ timbunan ${n0(totFillN)} m³ (rasio ${n1(ratio, 2)}).`);
  else add('warn', 'neraca', `Material TIDAK seimbang dengan parameter ini: galian ${n0(totCut)} m³ bank × ${n1(f, 2)} = ${n0(totCutE)} m³ vs timbunan yang bisa dibangun ${n0(totFillN)} m³ (rasio ${n1(ratio, 2)}) → ${bal.status === 'surplus' ? `sisa galian ${n0(bal.net)} m³ harus dibuang` : `kurang timbunan ${n0(-bal.net)} m³ (perlu borrow)`}.`);
  if (fillBad > 1) add('error', 'gantung', `${n0(fillBad)} m³ timbunan berada di lereng yang tidak bertemu tanah (sta ${fmtRuns(Z('gantung')?.runs || [])}) — tidak bisa dibangun dan tidak dihitung dalam neraca. Solusi: profil masuk ke bukit, geser rute, atau dinding penahan.`);
  if (fsSingle < o.fsSingle) add('warn', 'batter', `Lereng timbunan tunggal ${n1(fillA.single, 1)}° dengan φ ${n1(o.phi, 0)}°${o.water === 'sat' ? ' (jenuh)' : ''} → FK ${n1(fsSingle, 2)} < ${n1(o.fsSingle, 1)}: material lepas berada di sudut longsor alaminya. Padatkan per lapis / pakai material batuan (φ lebih besar), atau landaikan batter ke ≤ ${n1(maxAngleFor(o.phi, o.fsSingle, k), 1)}°.`);
  else add('ok', 'batter', `Lereng timbunan tunggal ${n1(fillA.single, 1)}° → FK ${n1(fsSingle, 2)} (≥ ${n1(o.fsSingle, 1)}).`);
  if (fsOverall < o.fsMin) add('warn', 'overall', `Lereng timbunan keseluruhan ${n1(fillA.overall, 1)}° → FK ${n1(fsOverall, 2)} < ${n1(o.fsMin, 1)}; sudut keseluruhan aman ≤ ${n1(maxAngleFor(o.phi, o.fsMin, k), 1)}° (perlebar berm / landaikan batter).`);
  else add('ok', 'overall', `Lereng timbunan keseluruhan ${n1(fillA.overall, 1)}° → FK ${n1(fsOverall, 2)} (≥ ${n1(o.fsMin, 1)}).`);
  if (Z('fk1')) add('error', 'fk1', `Timbunan di atas tanah asli yang terlalu curam sepanjang ${n0(Z('fk1').length)} m (FK alas < ${n1(o.fsSingle, 1)}, tanah > ${n1(maxAngleFor(o.phi, o.fsSingle, k), 1)}°) — sta ${fmtRuns(Z('fk1').runs)}. Timbunan berpotensi meluncur; hindari timbunan di sini (galian penuh / geser rute) atau rancang struktur penahan.`);
  if (Z('fk2')) add('warn', 'fk2', `Alas timbunan kritis sepanjang ${n0(Z('fk2').length)} m (FK ${n1(o.fsSingle, 1)}–${n1(o.fsMin, 1)}) — sta ${fmtRuns(Z('fk2').runs)}. Perlu undakan kunci, drainase bawah, dan kajian geoteknik.`);
  { const keyRuns = runsOf(rows.map(r => r.fill && !r.hang && r.key), S, 2), kl = lenOf(keyRuns, S, ds); if (kl > 0) add('info', 'key', `Tanah asli di bawah timbunan lebih curam dari ${o.keySlope} % sepanjang ${n0(kl)} m — buat undakan kunci (benching / keyway) pada tanah asli sebelum menimbun, buang lapisan humus / organik.`); }
  add(classes.haul > 0 && o.haul === 'none' ? 'error' : 'info', 'kelas', `Lereng samping: < ${o.clsBal} % ${n0(classes.bal)} m (galian-timbunan seimbang) • ${o.clsBal}–${o.clsBench} % ${n0(classes.bench)} m (galian penuh, sisa didorong ke samping & dipadatkan) • > ${o.clsBench} % ${n0(classes.haul)} m (galian penuh + sisa galian diangkut)${classes.haul > 0 && o.haul === 'none' ? ' ' + trS(`→ TANPA ALAT ANGKUT bagian ini tidak bisa dikerjakan (sta ${fmtRuns(Z('angkut')?.runs || [])})`) : ''}.`);
  if (o.haul === 'none') {
    add(wasteNoSite > 1 || borrow > 1 ? 'warn' : 'ok', 'lokal', `Tanpa alat angkut (dorong dozer ≤ ${n0(o.push)} m): ${n0(usedSame)} m³ dipakai di penampang yang sama, ${n0(usedPush)} m³ didorong ke timbunan terdekat, ${n0(waste)} m³ dibuang ke samping di tempat stabil (tanah ≤ ${n1(aSpoil, 1)}°)${wasteNoSite > 1 ? trS(`, ${n0(wasteNoSite)} m³ TIDAK punya tempat buang stabil (sta ${fmtRuns(Z('buang')?.runs || [])})`) : ''}${borrow > 1 ? trS(`, ${n0(borrow)} m³ timbunan tanpa sumber galian dekat (sta ${fmtRuns(Z('kurang')?.runs || [])})`) : ''}.`);
  } else {
    add('info', 'angkut', `Dengan alat angkut: volume seimbang ${n0(Math.min(totCutE, totFillN))} m³, jarak angkut rata-rata ±${n0(bal.avgHaul)} m (garis seimbang mass haul); ${bal.net > 0 ? `buangan ke disposal ${n0(bal.net)} m³` : `borrow ${n0(-bal.net)} m³`}.`);
  }
  if (near) {
    const zt = Z('tanpasumber');
    add(near.borrowTot > 1 ? 'warn' : 'ok', 'terdekat', `Timbunan hanya dari galian jalan (terdekat dulu, ≤ ${n0(o.haulMax)} m): ${n0(near.same)} m³ dari galian di penampang yang sama, ${n0(near.used - near.same)} m³ dipindah dari galian terdekat (jarak rata-rata ±${n0(near.avgD)} m)${near.borrowTot > 1 ? trS(`; ${n0(near.borrowTot)} m³ timbunan TIDAK punya sumber galian jalan (sta ${fmtRuns(zt?.runs || [])}) — turunkan profil / geser jalan ke bukit di sana`) : trS('; semua timbunan terpenuhi dari galian jalan')}; sisa galian ${n0(near.wasteTot)} m³ bank.`);
  }
  if (rows.some(r => r.cutH > o.cutHmax)) { const cr = runsOf(rows.map(r => r.cutH > o.cutHmax), S, 2); add('warn', 'galian', `Lereng galian lebih tinggi dari ${o.cutHmax} m (maks ${n1(Math.max(...rows.map(r => r.cutH)), 1)} m) di sta ${fmtRuns(cr)} — kestabilan galian bergantung massa batuan; perlu kajian geoteknik lereng galian.`); }
  if (Z('dinding')) add('warn', 'dinding', `Perbaikan otomatis membuat dinding penahan / timbunan batu sepanjang ${n0(Z('dinding').length)} m (sta ${fmtRuns(Z('dinding').runs)}) — ini MENGUBAH lereng dari parameter Anda; struktur ini perlu desain tersendiri.`);
  // ---- putusan ----
  const blockers = zones.filter(z => z.level === 'error');
  const verdict = o.haul === 'none'
    ? (blockers.length ? { ok: false, text: trS(`TIDAK BISA dikerjakan sepenuhnya dengan dozer saja: ${blockers.map(z => `${z.label.charAt(0).toLowerCase() + z.label.slice(1)} ${n0(z.length)} m`).join('; ')}.`) } : { ok: true, text: trS('Bisa dikerjakan dengan dozer saja: semua lereng bertemu tanah, alas timbunan stabil, sisa galian punya tempat buang dalam jarak dorong.') })
    : (blockers.length ? { ok: false, text: trS(`Ada bagian yang tidak bisa dibangun / tidak stabil: ${blockers.map(z => `${z.label.charAt(0).toLowerCase() + z.label.slice(1)} ${n0(z.length)} m`).join('; ')}.`) } : { ok: true, text: trS('Bisa dikerjakan dengan alat angkut: semua lereng bertemu tanah dan alas timbunan stabil.') });
  return { opt: o, k, rows, S, ds, bal, local, near, classes, zones, findings: F, verdict, fillA, cutA, fsSingle, fsOverall, aSpoil };
}

// tabel alokasi: bagian timbunan berurutan (runs) → volume, sumber galian (rentang sta), jarak rata-rata, kekurangan
export function allocTable(S, ds, fillN, al) {
  const runs = runsOf(fillN.map((v, i) => v > 0.5 * Math.max(1, ds[i])), S, 2), out = [];
  for (const r of runs) {
    const inR = (i) => S[i] >= r.s0 - 1e-6 && S[i] <= r.s1 + 1e-6;
    let v = 0, dv = 0, s0 = Infinity, s1 = -Infinity, fv = 0, bw = 0;
    for (const m of al.moves) if (inR(m.to)) { v += m.v; dv += m.v * m.d; s0 = Math.min(s0, S[m.from]); s1 = Math.max(s1, S[m.from]); }
    for (let i = 0; i < S.length; i++) if (inR(i)) { fv += fillN[i]; bw += al.borrow[i]; }
    out.push({ s0: r.s0, s1: r.s1, fill: fv, v, src0: isFinite(s0) ? s0 : null, src1: isFinite(s1) ? s1 : null, avgD: v > 0 ? dv / v : 0, borrow: bw });
  }
  return out;
}

// profil tanpa timbunan: batas atas Z tiap stasiun = tanah terendah di zona jalan (± W/2 + tepi tanggul) dikurangi
// crossfall & tanggul & jagaan, lalu dibatasi kelandaian maks dari kedua arah. Titik yang tidak bisa memenuhi
// (karena ujung jalan terkunci / kelandaian) dilaporkan sebagai stasiun tidak layak.
export function noFillProfile(Ss, gzAt, o) {
  const G = o.G, n = Ss.length, L = Ss[n - 1], hw = o.W / 2, bh = hw + (o.edge ?? 4), cf = o.cross ?? 0.03, bundH = o.bundH ?? 0, margin = o.margin ?? 0.3, endFree = o.endFree ?? 20;
  const U = new Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let u = -bh; u <= bh + 1e-9; u += 1) { const g = gzAt(Ss[i], u); if (g == null) continue; m = Math.min(m, g + Math.min(Math.abs(u), hw) * cf - margin - (Math.abs(u) > hw ? bundH : 0)); }
    U[i] = Ss[i] < endFree || L - Ss[i] < endFree || !isFinite(m) ? Infinity : m;
  }
  if (o.zs != null) U[0] = Math.min(U[0], o.zs); if (o.ze != null) U[n - 1] = Math.min(U[n - 1], o.ze);
  for (let i = 1; i < n; i++) U[i] = Math.min(U[i], U[i - 1] + G * (Ss[i] - Ss[i - 1]));
  for (let i = n - 2; i >= 0; i--) U[i] = Math.min(U[i], U[i + 1] + G * (Ss[i + 1] - Ss[i]));
  const lo = Ss.map(s => Math.max(o.zs != null ? o.zs - G * s : -Infinity, o.ze != null ? o.ze - G * (L - s) : -Infinity));
  const bad = []; for (let i = 0; i < n; i++) if (U[i] < lo[i] - 1e-6) bad.push(i);
  const Z = U.map((u, i) => (isFinite(u) ? Math.max(u, lo[i]) : lo[i]));
  // ujung yang dibebaskan: sambung lurus dengan kelandaian ≤ G ke titik terkunci
  for (let i = 1; i < n; i++) if (!isFinite(Z[i])) Z[i] = Z[i - 1];
  return { Z, bad, U, lo };
}

// ======================= REKOMENDASI GEOMETRI LERENG (sebelum generate) =======================
// Material tipikal untuk perkiraan awal — GANTI dengan hasil uji laboratorium / kajian geoteknik bila ada.
//   c (kPa), φ (°), γ (kN/m³), amax = sudut batter maksimum yang lazim dibentuk alat (kendali struktur batuan tidak dimodelkan)
export const MAT_CUT = {
  softsoil: { name: 'Tanah lunak / lempung lunak', c: 10, phi: 18, gamma: 17, amax: 45, rock: false },
  hardsoil: { name: 'Tanah keras / lempung kaku / laterit', c: 25, phi: 25, gamma: 18.5, amax: 55, rock: false },
  xw: { name: 'Batuan sangat lapuk (saprolit)', c: 40, phi: 30, gamma: 20, amax: 60, rock: true },
  mw: { name: 'Batuan lapuk sedang', c: 100, phi: 33, gamma: 22, amax: 70, rock: true },
  fresh: { name: 'Batuan segar / keras', c: 300, phi: 38, gamma: 25, amax: 80, rock: true }
};
export const MAT_FILL = {
  loose: { name: 'Tanah lepas (didorong, tidak dipadatkan)', phi: 30 },
  compact: { name: 'Tanah dipadatkan per lapis', phi: 33 },
  rock: { name: 'Batuan / waste batuan lepas', phi: 37 },
  rockc: { name: 'Timbunan batu dipadatkan (rockfill)', phi: 40 }
};
// FK bidang runtuh planar melalui kaki lereng (Culmann), minimum terhadap sudut bidang θ.
// k mengurangi suku gesek (jenuh ≈ γ'/γsat). Penyaringan, bukan metode irisan.
export function fsCulmann(H, beta, m, k = 1) {
  if (!(H > 0) || !(beta > 0)) return Infinity;
  const b = beta * D2R, tp = Math.tan(m.phi * D2R) * k; let fs = Infinity;
  for (let t = 0.5; t < beta - 0.25; t += 0.25) {
    const th = t * D2R, W = 0.5 * m.gamma * H * H * (1 / Math.tan(th) - 1 / Math.tan(b)); if (W <= 1e-9) continue;
    const f = (m.c * H / Math.sin(th) + W * Math.cos(th) * tp) / (W * Math.sin(th)); if (f < fs) fs = f;
  }
  return fs;
}
// FK lereng homogen dengan bidang runtuh LINGKARAN — metode Bishop disederhanakan, pencarian grid pusat lingkaran
// (lingkaran melalui kaki lereng & sedikit di depan kaki). Fondasi datar dari material yang sama, permukaan atas datar.
// Air: ru (rasio tekanan pori) 0 kering, 0,5 jenuh. Penyaringan untuk material c–φ; struktur batuan tidak dimodelkan.
export function fsBishop(H, beta, m, ru = 0) {
  if (!(H > 0) || !(beta > 0)) return Infinity;
  const tb = Math.tan(beta * D2R), xc = H / tb, tp = Math.tan(m.phi * D2R), c = m.c, g = m.gamma;
  const surf = (x) => (x <= 0 ? 0 : x >= xc ? H : x * tb);
  let best = Infinity;
  const X0 = -0.6 * H, X1 = xc + 0.6 * H, Y0 = 0.3 * H, Y1 = 2.5 * H + xc * 0.6, NX = 14, NY = 12;
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) {
    const ox = X0 + (X1 - X0) * i / NX, oy = Y0 + (Y1 - Y0) * j / NY, r0 = Math.hypot(ox, oy);
    for (const ex of [0, 0.15 * H, 0.35 * H]) {                    // keluar di kaki atau di depan kaki
      const R = ex === 0 ? r0 : Math.hypot(ox + ex, oy); if (oy - R > -1e-9) continue;   // dasar lingkaran harus di bawah permukaan
      const xa = ox - Math.sqrt(Math.max(0, R * R - oy * oy));                         // perpotongan dengan y = 0 di depan
      // titik masuk: cari x terbesar di mana lingkaran (bagian bawah) memotong permukaan
      let xb = null; const yc = (x) => oy - Math.sqrt(Math.max(0, R * R - (x - ox) * (x - ox)));
      for (let x = ox + R - 1e-6; x > xa; x -= Math.max(0.05, R / 200)) { if (yc(x) <= surf(x) && Math.abs(x - ox) < R) { xb = x; break; } }
      if (xb == null || xb - xa < 0.2 * H) continue;
      const n = 30, bw = (xb - xa) / n; let num0 = 0, den = 0; const sl = [];
      for (let q = 0; q < n; q++) {
        const xm = xa + (q + 0.5) * bw, yb = yc(xm), hgt = surf(xm) - yb; if (hgt <= 0) continue;
        const al = Math.asin(Math.max(-1, Math.min(1, (xm - ox) / R))), W = g * hgt * bw;
        sl.push([W, al, hgt]); den += W * Math.sin(al);
      }
      if (den <= 1e-9) continue;
      let F = 1.5;
      for (let it = 0; it < 30; it++) {
        num0 = 0;
        for (const [W, al, hgt] of sl) { const u = ru * g * hgt, ma = Math.cos(al) * (1 + Math.tan(al) * tp / F); num0 += (c * bw + Math.max(0, W - u * bw) * tp) / Math.max(0.2, ma); }
        const Fn = num0 / den; if (Math.abs(Fn - F) < 1e-4) { F = Fn; break; } F = Fn;
      }
      if (F > 0 && F < best) best = F;
    }
  }
  return best;
}
export const ruOf = (w) => (w === 'sat' ? 0.5 : 0);
// FK galian yang dipakai rekomendasi: minimum lingkaran (Bishop) dan bidang planar (Culmann)
export const fsCut = (H, beta, m, water) => Math.min(fsBishop(H, beta, m, ruOf(water)), fsCulmann(H, beta, m, waterK(water)));
// sudut maksimum (kelipatan 0,5°) dengan FK ≥ target untuk tinggi H; null bila sudut 5° pun tidak memenuhi
export function maxBetaCut(H, m, fs, water) {
  const hi = m.amax ?? 80; if (fsCut(H, 5, m, water) < fs) return null;
  if (fsCut(H, hi, m, water) >= fs) return hi;
  let lo = 5, up = hi; for (let i = 0; i < 14; i++) { const mid = (lo + up) / 2; if (fsCut(H, mid, m, water) >= fs) lo = mid; else up = mid; }
  return Math.floor(lo * 2) / 2;
}
const ceil05 = (v) => Math.ceil(v * 2 - 1e-9) / 2, floor05 = (v) => Math.floor(v * 2 + 1e-9) / 2;
export const overallFrom = (h, a, w) => Math.atan(h / (h / Math.tan(a * D2R) + w)) / D2R;
// lebar berm minimum: batuan → Modified Ritchie (0,2·H + 4,5 m, tangkapan runtuhan); tanah → 3 m (perawatan / drainase)
export const bermMin = (h, rock) => (rock ? 0.2 * h + 4.5 : 3);
// rekomendasi galian: jenjang h dengan FK tunggal, lereng keseluruhan setinggi Ht dengan FK keseluruhan
export function recommendCut(m, o = {}) {
  const wt = o.water, h = +o.h > 0 ? +o.h : 10, Ht = Math.max(h, +o.Ht || h), fs1 = o.fsSingle ?? 1.1, fs2 = o.fsMin ?? 1.3;
  const a1 = maxBetaCut(h, m, fs1, wt); if (a1 == null) return { ok: false, h, Ht, msg: `Material ini tidak stabil pada jenjang ${h} m bahkan dengan sudut 5° — kecilkan tinggi jenjang atau perbaiki material (drainase / perkuatan).` };
  const ao = Ht > h ? maxBetaCut(Ht, m, fs2, wt) : Math.min(a1, maxBetaCut(h, m, fs2, wt) ?? a1);
  if (ao == null) return { ok: false, h, Ht, a: a1, msg: `Lereng galian setinggi ${Math.round(Ht)} m tidak bisa mencapai FK ${fs2} pada material ini — kurangi tinggi galian (geser / turunkan rute) atau perlu kajian geoteknik & perkuatan.` };
  const aOv = Math.min(ao, a1), need = h / Math.tan(aOv * D2R) - h / Math.tan(a1 * D2R);
  const w = ceil05(Math.max(bermMin(h, m.rock), need)), ov = overallFrom(h, a1, w);
  return { ok: true, h, Ht, a: a1, w, overall: ov, aOvMax: ao, fsSingle: fsCut(h, a1, m, wt), fsOverall: fsCut(Ht, ov, m, wt), wMin: bermMin(h, m.rock) };
}
// rekomendasi timbunan (tanpa kohesi): batter = atan(k·tanφ/FK tunggal), keseluruhan = atan(k·tanφ/FK keseluruhan)
export function recommendFill(phi, o = {}) {
  const k = waterK(o.water), h = +o.h > 0 ? +o.h : 10, fs1 = o.fsSingle ?? 1.1, fs2 = o.fsMin ?? 1.3;
  const a1 = floor05(maxAngleFor(phi, fs1, k)), ao = maxAngleFor(phi, fs2, k);
  const need = ao >= a1 ? 0 : h / Math.tan(ao * D2R) - h / Math.tan(a1 * D2R);
  const w = ceil05(Math.max(3, need)), ov = overallFrom(h, a1, w);
  return { ok: true, h, a: a1, w, overall: ov, aOvMax: ao, fsSingle: fsInfinite(phi, a1, k), fsOverall: fsInfinite(phi, ov, k), groundMax: ao };
}
// nilai parameter pengguna saat ini (untuk pembanding)
export function checkCut(rows, m, o = {}) { const r = rows[0] || { h: 10, a: 60, w: 5 }, h = +r.h || 10, a = +r.a || 60, w = +r.w || 0, ov = overallFrom(h, a, w), Ht = Math.max(h, +o.Ht || h); return { h, a, w, overall: ov, fsSingle: fsCut(h, a, m, o.water), fsOverall: fsCut(Ht, ov, m, o.water), Ht }; }
export function checkFill(rows, phi, o = {}) { const k = waterK(o.water), r = rows[0] || { h: 10, a: 37, w: 5 }, h = +r.h || 10, a = +r.a || 37, w = +r.w || 0, ov = overallFrom(h, a, w); return { h, a, w, overall: ov, fsSingle: fsInfinite(phi, a, k), fsOverall: fsInfinite(phi, ov, k) }; }
