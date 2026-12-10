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
  cutHmax: 30        // tinggi lereng galian di atas ini (m) → perlu kajian geoteknik lereng galian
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
const n0 = (v) => Math.round(v).toLocaleString('id-ID');
const n1 = (v, d = 1) => (+v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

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
    ['dinding', 'warn', 'Perbaikan otomatis: dinding penahan / timbunan batu', (r) => r.wall]
  ];
  const zones = zdef.map(([kind, level, label, fn]) => { const runs = runsOf(rows.map((r, i) => !!fn(r, i)), S, 2); return { kind, level, label, runs, length: lenOf(runs, S, ds) }; }).filter(z => z.runs.length);
  // ---- temuan (pernyataan teknis) ----
  const F = []; const add = (level, code, msg) => F.push({ level, code, msg });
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
  add(classes.haul > 0 && o.haul === 'none' ? 'error' : 'info', 'kelas', `Lereng samping: < ${o.clsBal} % ${n0(classes.bal)} m (galian-timbunan seimbang) • ${o.clsBal}–${o.clsBench} % ${n0(classes.bench)} m (galian penuh, sisa didorong ke samping & dipadatkan) • > ${o.clsBench} % ${n0(classes.haul)} m (galian penuh + sisa galian diangkut)${classes.haul > 0 && o.haul === 'none' ? ` → TANPA ALAT ANGKUT bagian ini tidak bisa dikerjakan (sta ${fmtRuns(Z('angkut')?.runs || [])})` : ''}.`);
  if (o.haul === 'none') {
    add(wasteNoSite > 1 || borrow > 1 ? 'warn' : 'ok', 'lokal', `Tanpa alat angkut (dorong dozer ≤ ${n0(o.push)} m): ${n0(usedSame)} m³ dipakai di penampang yang sama, ${n0(usedPush)} m³ didorong ke timbunan terdekat, ${n0(waste)} m³ dibuang ke samping di tempat stabil (tanah ≤ ${n1(aSpoil, 1)}°)${wasteNoSite > 1 ? `, ${n0(wasteNoSite)} m³ TIDAK punya tempat buang stabil (sta ${fmtRuns(Z('buang')?.runs || [])})` : ''}${borrow > 1 ? `, ${n0(borrow)} m³ timbunan tanpa sumber galian dekat (sta ${fmtRuns(Z('kurang')?.runs || [])})` : ''}.`);
  } else {
    add('info', 'angkut', `Dengan alat angkut: volume seimbang ${n0(Math.min(totCutE, totFillN))} m³, jarak angkut rata-rata ±${n0(bal.avgHaul)} m (garis seimbang mass haul); ${bal.net > 0 ? `buangan ke disposal ${n0(bal.net)} m³` : `borrow ${n0(-bal.net)} m³`}.`);
  }
  if (rows.some(r => r.cutH > o.cutHmax)) { const cr = runsOf(rows.map(r => r.cutH > o.cutHmax), S, 2); add('warn', 'galian', `Lereng galian lebih tinggi dari ${o.cutHmax} m (maks ${n1(Math.max(...rows.map(r => r.cutH)), 1)} m) di sta ${fmtRuns(cr)} — kestabilan galian bergantung massa batuan; perlu kajian geoteknik lereng galian.`); }
  if (Z('dinding')) add('warn', 'dinding', `Perbaikan otomatis membuat dinding penahan / timbunan batu sepanjang ${n0(Z('dinding').length)} m (sta ${fmtRuns(Z('dinding').runs)}) — ini MENGUBAH lereng dari parameter Anda; struktur ini perlu desain tersendiri.`);
  // ---- putusan ----
  const blockers = zones.filter(z => z.level === 'error');
  const verdict = o.haul === 'none'
    ? (blockers.length ? { ok: false, text: `TIDAK BISA dikerjakan sepenuhnya dengan dozer saja: ${blockers.map(z => `${z.label.charAt(0).toLowerCase() + z.label.slice(1)} ${n0(z.length)} m`).join('; ')}.` } : { ok: true, text: 'Bisa dikerjakan dengan dozer saja: semua lereng bertemu tanah, alas timbunan stabil, sisa galian punya tempat buang dalam jarak dorong.' })
    : (blockers.length ? { ok: false, text: `Ada bagian yang tidak bisa dibangun / tidak stabil: ${blockers.map(z => `${z.label.charAt(0).toLowerCase() + z.label.slice(1)} ${n0(z.length)} m`).join('; ')}.` } : { ok: true, text: 'Bisa dikerjakan dengan alat angkut: semua lereng bertemu tanah dan alas timbunan stabil.' });
  return { opt: o, k, rows, S, ds, bal, local, classes, zones, findings: F, verdict, fillA, cutA, fsSingle, fsOverall, aSpoil };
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
