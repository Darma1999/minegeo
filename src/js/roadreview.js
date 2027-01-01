// MineGeo - TINJAUAN DESAIN JALAN TAMBANG (modul murni, tanpa DOM — diuji di tests/accuracy.mjs)
//
// Memeriksa hasil compute() desain jalan terhadap kaidah jalan tambang & earthwork, TANPA mengubah apa pun:
//  • kelandaian: batas regulasi (Kepmen ESDM 1827: ≤ 12 %) dan batas perusahaan (default 10 %), landai curam menerus
//  • jari-jari tikungan / tikungan balik terhadap kendaraan rencana (nilai otomatis kendaraan, bukan isian manual)
//  • lebar jalan lurus (1 lajur 2×, 2 lajur 3,5× lebar truk) dan tikungan, crossfall, superelevasi, tinggi tanggul
//  • jarak antar kaki tikungan balik / ruas sejajar: ruang untuk lereng + berm penangkap runtuhan
//  • jarak pandang henti di tikungan yang sisi dalamnya galian (middle ordinate)
//  • galian tinggi / tembus punggungan (dari analisa earthwork)
// Hasil: temuan (prioritas), zona per stasiun, rekomendasi perbaikan.
import { trS, NUM, PLAIN } from './i18n.js';
import { skewTrue } from './roadeng.js';

const D2R = Math.PI / 180;
export const RV_DEF = { gLaw: 12, gCo: 10, gLong: 8, lLong: 500, cfMin: 2, cfMax: 4, eMax: 8, cutH: 30, legGap: 4.5 };

function runsOf(flags, S, gap = 2) {
  const out = []; let a = null, last = -9;
  flags.forEach((f, i) => { if (!f) return; if (a && i - last <= gap + 1) { a.i1 = i; a.s1 = S[i]; } else { if (a) out.push(a); a = { i0: i, i1: i, s0: S[i], s1: S[i] }; } last = i; });
  if (a) out.push(a); return out;
}
const fmtR = (runs, max = 6) => runs.slice(0, max).map(r => (Math.abs(r.s1 - r.s0) < 0.5 ? `${r.s0.toFixed(0)}` : `${r.s0.toFixed(0)}–${r.s1.toFixed(0)}`)).join(', ') + (runs.length > max ? `, … (+${runs.length - max})` : '');
const n0 = (v) => Math.round(v).toLocaleString(NUM, PLAIN), n1 = (v, d = 1) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const sideOf = (sec, sd) => { const L = sec.line, i = L.findIndex(p => p.code === 'CL'); return sd === 'L' ? L.slice(0, i).reverse() : L.slice(i + 1); };

// R: hasil compute (P, AL, C, prof, T, ew, cfg); o: RV_DEF parsial
export function reviewRoad(R, opt = {}) {
  const o = { ...RV_DEF, ...opt }, P = R.P, A = P.auto || P, C = R.C, st = C.stations, n = st.length, S = st.map(s => s.s);
  const ds = S.map((s, i) => (n < 2 ? 0 : (S[Math.min(n - 1, i + 1)] - S[Math.max(0, i - 1)]) / 2));
  const lenR = (runs) => runs.reduce((t, r) => { let L = 0; for (let i = r.i0; i <= r.i1; i++) L += ds[i]; return t + L; }, 0);
  const F = [], Z = []; const add = (level, code, msg, fix = null) => F.push({ level, code, msg: trS(msg), fix });
  const zone = (kind, level, label, flags) => { const runs = runsOf(flags, S); if (runs.length) Z.push({ kind, level, label: trS(label), runs, length: lenR(runs) }); return runs; };
  const veh = P.veh || {};
  // ---- 1. kelandaian ----
  const prof = R.prof || ((s) => { let i = 0; while (i < n - 1 && S[i + 1] < s) i++; const t = i < n - 1 ? (s - S[i]) / Math.max(1e-9, S[i + 1] - S[i]) : 0; return st[i].z + ((st[i + 1] || st[i]).z - st[i].z) * Math.max(0, Math.min(1, t)); });
  const L = C.length || S[n - 1] || 0;
  const g = S.map(s => { const a = Math.max(0, s - 5), b = Math.min(L, s + 5); return b > a ? (prof(b) - prof(a)) / (b - a) * 100 : 0; });
  const gMax = Math.max(0, ...g.map(Math.abs));
  const rLaw = zone('grade12', 'error', `Kelandaian > ${o.gLaw} % (batas Kepmen ESDM 1827)`, g.map(v => Math.abs(v) > o.gLaw + 0.05));
  const rCo = zone('gradeco', 'warn', `Kelandaian ${o.gCo}–${o.gLaw} % (di atas batas perusahaan)`, g.map(v => Math.abs(v) > o.gCo + 0.05 && Math.abs(v) <= o.gLaw + 0.05));
  if (rLaw.length) add('error', 'grade12', `Kelandaian maks ${n1(gMax, 2)} % melebihi ${o.gLaw} % (Kepmen ESDM 1827) sepanjang ${n0(lenR(rLaw))} m — sta ${fmtR(rLaw)}. Truk bermuatan turun berisiko rem blong; tanjakan menurunkan kecepatan & menaikkan konsumsi BBM.`, 'reroute');
  if (rCo.length) add('warn', 'gradeco', `Kelandaian di atas batas perusahaan ${o.gCo} % sepanjang ${n0(lenR(rCo))} m — sta ${fmtR(rCo)}.`, 'reroute');
  if (!rLaw.length && !rCo.length) add('ok', 'grade', `Kelandaian maks ${n1(gMax, 2)} % (≤ ${o.gCo} %).`);
  { const longR = runsOf(g.map(v => Math.abs(v) > o.gLong), S, 1).filter(r => r.s1 - r.s0 >= o.lLong);
    if (longR.length) { Z.push({ kind: 'gradelong', level: 'info', label: trS(`Landai > ${o.gLong} % menerus ≥ ${o.lLong} m`), runs: longR, length: lenR(longR) }); add('info', 'gradelong', `Landai > ${o.gLong} % menerus lebih dari ${o.lLong} m di sta ${fmtR(longR)} — sisipkan bagian landai pemulihan (≤ 2–3 %, ±50–100 m) agar rem truk tidak panas.`, 'reroute'); } }
  // ---- 2. jari-jari tikungan ----
  const curves = (R.AL && R.AL.curves) || [];
  // tikungan balik = kelompok busur searah yang berdekatan (tangen antar busur < 2·R min) dengan total belokan ≥ 120°
  const swSet = new Set();
  for (let i = 0; i < curves.length;) {
    let j = i, tot = Math.abs(curves[i].delta || 0); const sg = Math.sign(curves[i].delta || 0);
    while (j + 1 < curves.length && Math.sign(curves[j + 1].delta || 0) === sg && ((curves[j + 1].s0 ?? 0) - (curves[j].s1 ?? 0)) < 2 * A.Rmin) { j++; tot += Math.abs(curves[j].delta || 0); }
    if (tot >= 120 * D2R - 1e-9) for (let q = i; q <= j; q++) swSet.add(q);
    i = j + 1;
  }
  const swOf = (c) => c.switchback ?? swSet.has(curves.indexOf(c));
  const badC = curves.filter(c => c.R < (swOf(c) ? A.Rsw : A.Rmin) * 0.995);
  const fc = S.map(s => badC.some(c => s >= (c.s0 ?? c.sm - 1) - 0.01 && s <= (c.s1 ?? c.sm + 1) + 0.01));
  const rR = zone('radius', 'error', 'Jari-jari tikungan di bawah kebutuhan kendaraan', fc);
  if (badC.length) { const rmin = Math.min(...badC.map(c => c.R)); add('error', 'radius', `${badC.length} tikungan dengan R di bawah kebutuhan ${veh.name || 'kendaraan'} (R min ${n1(A.Rmin, 0)} m, tikungan balik ${n1(A.Rsw, 0)} m); terkecil R ${n1(rmin, 1)} m — sta ${fmtR(rR)}. Truk sulit berbelok, ban belakang keluar badan jalan, garis lereng sisi dalam berdesakan.`, 'reroute'); }
  else if (curves.length) add('ok', 'radius', `Semua ${curves.length} tikungan memenuhi R min ${n1(A.Rmin, 0)} m / tikungan balik ${n1(A.Rsw, 0)} m.`);
  // ---- 3. lebar, crossfall, superelevasi, tanggul ----
  const lanes = P.lanes || 2, wReq = A.width ?? (veh.width ? veh.width * (lanes === 2 ? 3.5 : 2) : P.width);
  if (P.width < wReq - 0.01) add('error', 'lebar', `Lebar jalan ${n1(P.width, 2)} m < ${n1(wReq, 2)} m (${lanes === 2 ? '2 lajur = 3.5' : '1 lajur = 2'} × lebar ${veh.name || 'truk'} ${n1(veh.width || 0, 2)} m).`, 'auto');
  else add('ok', 'lebar', `Lebar jalan lurus ${n1(P.width, 2)} m (≥ ${n1(wReq, 2)} m).`);
  if (P.cornerWidth) {
    const fw = st.map(s => Math.abs(s.k || 0) > 1e-4 && P.width + (s.wL || 0) + (s.wR || 0) < P.cornerWidth - 0.05);
    const rw = zone('lebarkt', 'warn', 'Lebar di tikungan kurang', fw);
    if (rw.length) add('warn', 'lebarkt', `Lebar di tikungan < ${n1(P.cornerWidth, 2)} m (${lanes === 2 ? '±4' : '±2,5'} × lebar truk) di sta ${fmtR(rw)} — tambah pelebaran tikungan.`, 'auto');
  }
  if (P.nc < o.cfMin || P.nc > o.cfMax) add('warn', 'crossfall', `Crossfall ${n1(P.nc, 1)} % di luar ${o.cfMin}–${o.cfMax} % — terlalu datar air menggenang, terlalu miring truk tergelincir ke samping.`, 'auto');
  if (P.emax > o.eMax) add('warn', 'super', `Superelevasi maks ${n1(P.emax, 1)} % > ${o.eMax} % — truk lambat / berhenti di tikungan bisa tergelincir ke dalam.`, 'auto');
  const bundReq = veh.tyre ? veh.tyre / 2 : A.bund;
  const bundMode = R.cfg ? R.cfg.bund : 'fill';
  if (bundMode === 'none') add('error', 'tanggul', `Tanpa tanggul pengaman — sisi jalan yang berbatasan dengan lereng / jurang wajib diberi tanggul setinggi ≥ ½ diameter ban (${n1(bundReq || 0, 2)} m).`, 'auto');
  else if (bundReq && P.bund < bundReq - 0.01) add('error', 'tanggul', `Tanggul pengaman ${n1(P.bund, 2)} m < ½ diameter ban ${veh.name || ''} (${n1(bundReq, 2)} m).`, 'auto');
  else add('ok', 'tanggul', `Tanggul pengaman ${n1(P.bund, 2)} m (≥ ½ diameter ban).`);
  // ---- 4. jarak antar kaki (tikungan balik / ruas sejajar) ----
  const fillOv = R.ew ? R.ew.fillA.overall : 30, cutOv = R.ew ? R.ew.cutA.overall : 45;
  const W = P.width, cell = 20, grid = new Map(), key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  st.forEach((s, i) => { const k = key(s.x, s.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const legF = st.map(() => false), legInfo = [];
  const sep = Math.max(60, 4 * W), reach = W + 70;
  for (let i = 0; i < n; i += 1) {
    const s = st[i], cx = Math.floor(s.x / cell), cy = Math.floor(s.y / cell), rr = Math.ceil(reach / cell);
    let best = null;
    for (let gx = cx - rr; gx <= cx + rr; gx++) for (let gy = cy - rr; gy <= cy + rr; gy++) { const L2 = grid.get(`${gx},${gy}`); if (!L2) continue; for (const j of L2) { if (Math.abs(S[j] - S[i]) < sep) continue; const d = Math.hypot(st[j].x - s.x, st[j].y - s.y); if (d < reach && (!best || d < best.d)) best = { j, d }; } }
    if (!best) continue;
    const t = st[best.j], dz = s.z - t.z; if (dz <= 0.5) continue;                    // i = kaki atas
    const clear = best.d - W - 2 * 2.5;                                              // tepi ke tepi, dikurangi tanggul / parit ±2,5 m
    const aOv = Math.min(fillOv, cutOv), need = dz / Math.tan(aOv * D2R) + o.legGap;
    if (clear < need) { legF[i] = true; legF[best.j] = true; legInfo.push({ i, j: best.j, d: best.d, clear, need, dz }); }
  }
  const rLeg = zone('kaki', 'error', 'Kaki jalan terlalu dekat (lereng atas menimpa jalan bawah)', legF);
  if (rLeg.length) { const w = legInfo.reduce((a, b) => (b.need - b.clear > a.need - a.clear ? b : a)); add('error', 'kaki', `Ruas jalan yang bertingkat terlalu dekat di sta ${fmtR(rLeg)}: contoh sta ${n0(S[w.i])} ↔ ${n0(S[w.j])} beda tinggi ${n1(w.dz, 1)} m, ruang antar tepi ${n1(Math.max(0, w.clear), 1)} m, perlu ≥ ${n1(w.need, 1)} m (lereng ${n1(Math.min(fillOv, cutOv), 1)}° + berm penangkap ${o.legGap} m). Lereng / material runtuh dari jalan atas jatuh ke jalan bawah. Perpanjang kaki tikungan balik / geser titik balik, atau rancang berm penangkap + tanggul di sisi bukit jalan bawah.`, 'reroute'); }
  // ---- 5. jarak pandang henti di tikungan dengan galian di sisi dalam ----
  const ssd = P.ssd || 0, ditchW = R.T ? (R.T.ditchW || 0) : 0;
  const sightF = st.map(s => {
    const k = s.k || 0; if (Math.abs(k) < 1e-4 || !ssd) return false;
    const Rr = 1 / Math.abs(k), sd = k > 0 ? 'L' : 'R'; if (!s.sec['cut' + sd]) return false;
    const M = Rr * (1 - Math.cos(ssd / (2 * Rr))), avail = W / (lanes === 2 ? 4 : 2) + ditchW + (sd === 'L' ? (s.wL || 0) : (s.wR || 0));
    const arr = sideOf(s.sec, sd); const hg = arr.find(p => /DITCHO|EOP/.test(p.code)), e = arr[arr.length - 1];
    if (!hg || !e || e.z - hg.z < 1.5) return false;                                   // lereng galian rendah tidak menghalangi pandangan
    return M > avail;
  });
  const rS = zone('pandang', 'warn', `Jarak pandang henti ${n0(ssd)} m terhalang lereng galian sisi dalam tikungan`, sightF);
  if (rS.length) add('warn', 'pandang', `Jarak pandang henti ${n0(ssd)} m (kecepatan ${n0(P.V || 0)} km/jam) tidak terpenuhi di tikungan yang sisi dalamnya galian — sta ${fmtR(rS)}. Pangkas lereng sisi dalam (sight bench), perbesar R, atau pasang rambu batas kecepatan.`, 'reroute');
  // ---- 6. galian tinggi / tembus punggungan ----
  if (R.ew) {
    const rows = R.ew.rows, hi = rows.map(r => r.cutH > o.cutH), ridge = st.map((s, i) => s.sec.cutL && s.sec.cutR && (s.zg - s.z) > 8 && rows[i] && rows[i].cutH > 15);
    const rH = zone('galian', 'warn', `Lereng galian > ${o.cutH} m`, hi), rRg = zone('punggung', 'info', 'Galian tembus punggungan', ridge);
    if (rH.length) add('warn', 'galian', `Lereng galian setinggi sampai ${n1(Math.max(...rows.map(r => r.cutH)), 0)} m di sta ${fmtR(rH)} — volume galian & risiko longsor besar. Geser rute mengikuti kontur (memutari punggungan) atau turunkan profil; cek dengan Rekomendasi lereng & kajian geoteknik.`, 'reroute');
    if (rRg.length) add('info', 'punggung', `Galian tembus punggungan (kedua sisi galian, as > 8 m di bawah tanah) di sta ${fmtR(rRg)} — pertimbangkan memutari punggungan bila material galian tidak dibutuhkan untuk timbunan di dekatnya.`, 'reroute');
  }
  // ---- 7. clip penampang oleh ruas lain (lereng saling memotong) ----
  { const clip = st.map(s => !!(s.sec.clipL || s.sec.clipR)); const rc = runsOf(clip, S); if (rc.length) add('info', 'clip', `Lereng dipotong oleh ruas jalan lain di sta ${fmtR(rc)} — periksa penampang di area tikungan balik.`); }
  // ---- 8. garis jenjang menyerong terhadap jalan (jenjang elevasi tetap) ----
  // templat lereng tegak lurus jalan: bila garis jenjang menyerong θ, muka sebenarnya tan(a)/cos θ dan berm w·cos θ
  if (R.skew && R.cfg && R.cfg.benchMode === 'abs') {
    const c = R.cfg, phi = +(c.ew && c.ew.phi) || 37;
    for (const [sd, k, bench, rows, a0] of [['galian', R.skew.cut, c.cutBench, c.cutRows, +c.cutA || 60], ['timbunan', R.skew.fill, c.fillBench, c.fillRows, +c.fillA || 37]]) {
      if (!k || k.f10 < 0.05) continue;
      const r = (bench && rows && rows[0]) || { a: a0, w: 0 }, a = +r.a || a0, w = +r.w || 0, t = skewTrue(a, w, k.p95), bad = sd === 'timbunan' && a < phi && t.a >= phi;   // serong yang membuat timbunan melewati φ (bila sudut rencana sudah ≥ φ, analisa earthwork yang menandai)
      add(bad ? 'error' : 'warn', 'serong', `Garis jenjang ${sd} menyerong terhadap jalan (jenjang elevasi tetap pada jalan naik-turun / menanjak): ${n0(k.f10 * 100)} % panjang garis > 10°, 95 % di bawah ${n0(k.p95)}°. Muka lereng sebenarnya ${n0(a)}° → ±${n1(t.a)}°${w ? trS(`, berm ${n1(w)} m → ±${n1(t.w)} m`) : ''}${bad ? trS(`, melewati φ timbunan ${n0(phi)}° (FK < 1)`) : ''}. Pilih elevasi jenjang "Ikut elevasi jalan" agar garis sejajar jalan.`, 'benchrel');
    }
  }
  // ---- rekomendasi ----
  const fixes = [];
  if (F.some(f => f.fix === 'reroute' && f.level !== 'ok')) fixes.push({ id: 'reroute', text: `Buat rute ulang antara titik awal & akhir yang sama dengan kelandaian ≤ ${o.gCo} %, R min ${n1(A.Rmin, 0)} m, tikungan balik ${n1(A.Rsw, 0)} m, mengikuti kontur (hindari galian / timbunan kuat) dan lekukan kecil diluruskan.` });
  if (F.some(f => f.fix === 'auto' && f.level !== 'ok')) fixes.push({ id: 'auto', text: `Kembalikan lebar, crossfall, superelevasi, tanggul & jari-jari ke nilai otomatis kendaraan ${veh.name || ''} (isian manual dihapus).` });
  if (F.some(f => f.fix === 'benchrel')) fixes.push({ id: 'benchrel', text: 'Ubah elevasi jenjang ke "Ikut elevasi jalan": garis crest / toe sejajar jalan dengan jarak tetap dari tepi jalan, sudut muka & lebar berm persis sesuai parameter (berm ikut kelandaian jalan).' });
  const nE = F.filter(f => f.level === 'error').length, nW = F.filter(f => f.level === 'warn').length;
  const verdict = nE ? { ok: false, text: `${nE} pelanggaran kaidah, ${nW} perhatian — desain perlu diperbaiki sebelum dibangun.` } : nW ? { ok: true, text: `Memenuhi kaidah utama; ${nW} hal perlu perhatian.` } : { ok: true, text: 'Desain memenuhi semua kaidah yang diperiksa.' };
  fixes.forEach(f => { f.text = trS(f.text); }); verdict.text = trS(verdict.text);
  return { opt: o, findings: F, zones: Z, fixes, verdict, gMax, g, S, ds, legInfo, ssd };
}
