// MineGeo - DESAIN JALAN (UI): panel melayang "Desain jalan" + alat RUTE otomatis interaktif
// Kendaraan & kecepatan rencana → parameter otomatis (bisa diubah manual) → alinemen halus (busur, R min) → profil
// (ikut string / grade / optimal) → penampang (crossfall, superelevasi + transisi, pelebaran, tanggul, parit, lereng
// berjenjang) → string feature line + DTM desain + volume & laporan penampang.
import { S, emit, addLayer, addItem, addDTM, getDTM, activeLayer, checkpoint, selItems, setSel, isLocked } from './state.js';
import { floatPanel, toast, esc, fmt, form, message } from './ui.js';
import { tinIndexOf } from './view.js';
import * as RE from './roadeng.js';
import * as EW from './earthwork.js';
import * as RV from './roadreview.js';
import { hybridRoute } from './roadroute.js';
import { trS } from './i18n.js';
import { gradeReportUI } from './roadgradeui.js';

const LS = 'mg-road';
const load = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(LS, JSON.stringify({ inp: RW.inp, man: RW.man, cfg: RW.cfg, out: RW.out })); } catch { } };
const L0 = load();
export const RW = {
  open: false, src: null, res: null, err: '', follow: true, preview: true, sta: 0,
  inp: { vehicle: 'hd785', speed: 30, lanes: 2, surface: 'gravel', veh: {}, ...(L0.inp || {}) },
  man: { ...(L0.man || {}) },
  cfg: { interval: 5, tol: 0.25, mode: 'crown', superOn: true, widen: true, bundTop: 0, bundBase: '', bundA: 33.7, profMode: 'string', profSmooth: 0, profK: true, fbSlope: 55, haulMax: 250, shiftMax: 0, grade: 8, zs: '', zeMode: 'string', swell: 1.2,
    cutBench: true, fillBench: true, cutRows: [{ h: 10, a: 60, w: 5 }], fillRows: [{ h: 10, a: 37, w: 5 }], cutA: 60, fillA: 37, maxD: 150,
    bund: 'fill', ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, dtm: '', straighten: 'off', benchMode: 'rel', benchRef: 0, benchHc: 10, benchHf: 10, benchMinH: 1, benchTaper: '', fillMaxH: 30, wallA: 70, autoFix: false,
    depOn: false, depCutD: 3, depCutA: 34, depFillD: 1.5, depFillA: 14, rockDtm: '', rockRows: [{ h: 10, a: 75, w: 3 }], rockWC: 2, pave: [], ...(L0.cfg || {}),
    ew: { ...EW.EW_DEF, factor: '', ...((L0.cfg || {}).ew || {}) },
    rv: { ...RV.RV_DEF, ...((L0.cfg || {}).rv || {}) },
    rec: { cutMat: 'hardsoil', ...EW.MAT_CUT.hardsoil, fillMat: 'compact', phiF: EW.MAT_FILL.compact.phi, hc: 10, hf: 10, Ht: '', ...((L0.cfg || {}).rec || {}) } },
  out: { layer: 'new', name: 'Desain jalan', dtm: true, final: true, zones: true, sn: { cl: 11, eop: 10, bund: 13, ditch: 14, crest: 15, toe: 16, day: 12 }, ...(L0.out || {}) }
};
export const HOOKS = { pickPoint: null, lastSnap: null, cancelPick: null };
const PARAMS = [
  { k: 'width', label: 'Lebar jalan', u: 'm', d: 2, hint: '2 lajur: 3.5 × lebar truk; 1 lajur: 2 × (Cat / MSHA)' },
  { k: 'Rmin', label: 'Jari-jari tikungan min', u: 'm', d: 1, hint: 'R = V² / (127 (e + f))' },
  { k: 'Rsw', label: 'Jari-jari tikungan balik', u: 'm', d: 1, hint: 'switchback: jari-jari belok truk + ½ lebar + ruang aman' },
  { k: 'maxGrade', label: 'Grade maksimum', u: '%', d: 1, hint: 'jalan angkut umumnya 8–10 %' },
  { k: 'nc', label: 'Crossfall normal', u: '%', d: 1, hint: 'kerikil 3 %, aspal 2 %, licin 4 %' },
  { k: 'emax', label: 'Superelevasi maks', u: '%', d: 1, hint: 'umum 6 %; daerah licin lebih kecil' },
  { k: 'bund', label: 'Tinggi tanggul pengaman', u: 'm', d: 2, hint: '≈ ½ diameter ban (setinggi as roda)' }
];
const surfaces = () => S.project.dtms.filter(d => !d.solid && d.tris && d.tris.length);
const rockDTM = (c) => (c.rockDtm !== '' && c.rockDtm != null ? surfaces().find(d => String(d.id) === String(c.rockDtm)) : null) || null;
const curDTM = () => { const ds = surfaces(); return (RW.cfg.dtm !== '' ? ds.find(d => String(d.id) === String(RW.cfg.dtm)) : null) || ds.find(d => d.visible) || ds[0] || null; };
const srcOk = () => { const s = RW.src; if (!s) return false; if (s.layer.items.includes(s.item) && S.project.layers.includes(s.layer)) return true; const L = S.project.layers.find(l => l.id === s.layer.id), it = L && L.items.find(i => i.id === s.item.id); if (L && it) { RW.src = { layer: L, item: it }; return true; } return false; };
function takeSelection() { const a = selItems().filter(x => x.item.type === 'line' && !x.item.closed && x.item.pts.length >= 2 && !x.layer.road); /* abaikan string hasil desain jalan */ if (a.length) { const s = a[a.length - 1]; if (!RW.src || RW.src.item !== s.item) { RW.src = s; return true; } } return false; }

// ---------- hitung ----------
// lebar kaki tanggul (dari tepi jalan ke kaki luar)
export const bundOf = (c, P) => RE.bundGeom(P.bund, { top: c.bundTop, base: c.bundBase, a: c.bundA });
export const bundFoot = (c, P) => bundOf(c, P).base;
// profil sumber (Z garis) untuk alinemen baru: chainage baru → chainage lama lewat titik terdekat pada jalur rapat
// dense [[x, y, sLama]] (pencarian maju searah dengan jendela)
function remapSrc(A1, dense, src0) {
  const step = 2, map = []; let k = 0;
  for (let sn = 0; ; sn = Math.min(A1.length, sn + step)) {
    const p = RE.alignAt(A1, sn); let best = Infinity, bk = k;
    for (let j = Math.max(0, k - 20); j < Math.min(dense.length, k + 200); j++) { const d = (dense[j][0] - p.x) ** 2 + (dense[j][1] - p.y) ** 2; if (d < best) { best = d; bk = j; } }
    k = bk; map.push(dense[bk][2]); if (sn >= A1.length) break;
  }
  for (let i = 1; i < map.length; i++) map[i] = Math.max(map[i], map[i - 1]);
  const old = (sn) => { const f = Math.max(0, Math.min(map.length - 1, sn / step)), i = Math.min(map.length - 2, Math.floor(f)); return i < 0 ? map[0] : map[i] + (map[i + 1] - map[i]) * (f - i); };
  return { ...src0, at: (sn) => src0.at(old(sn)) };
}
// ovr: pengaturan pengganti untuk menghitung ALTERNATIF tanpa mengubah pengaturan / hasil pengguna
export function compute(ovr = null) {
  if (ovr) { const keep = { err: RW.err, res: RW.res, si: RW.straightInfo, sh: RW.shiftInfo }; try { return compute0(ovr); } finally { RW.err0 = RW.err; RW.err = keep.err; RW.res = keep.res; RW.straightInfo = keep.si; RW.shiftInfo = keep.sh; } }
  return compute0(null);
}
const ewOpts = (c) => { const e = { ...EW.EW_DEF, ...(c.ew || {}) }; return { ...e, factor: e.factor === '' || e.factor == null ? null : +e.factor, nearest: c.profMode === 'cutfirst', haulMax: Math.max(10, +c.haulMax || 250) }; };
function compute0(ovr) {
  RW.err = ''; RW.res = null;
  if (!srcOk()) { RW.err = 'Pilih garis as jalan (garis terbuka)'; return null; }
  const it = RW.src.item, pts = it.pts;
  const d = curDTM(); if (!d) { RW.err = 'Butuh DTM topografi untuk lereng samping'; return null; }
  const ix = tinIndexOf(d), zAt = (x, y) => ix.zAt(x, y);
  const P = RE.designParams(RW.inp, RW.man), c = ovr ? { ...RW.cfg, ...ovr } : RW.cfg;
  // alinemen: dari elemen rute otomatis (bila garis belum diubah) atau dari PI garis
  let AL, src;
  const sig = pts.length + ':' + pts[0][0].toFixed(3) + ':' + pts.at(-1)[1].toFixed(3);
  try {
    if (it.align && it.align.sig === sig && it.align.els) {
      AL = RE.alignFromEls(it.align.els);
      const Sx = it.align.S; src = { at: (s) => { let i = 1; while (i < Sx.length - 1 && Sx[i] < s) i++; const t = Sx[i] > Sx[i - 1] ? (s - Sx[i - 1]) / (Sx[i] - Sx[i - 1]) : 0; return (+pts[i - 1][2] || 0) + ((+pts[i][2] || 0) - (+pts[i - 1][2] || 0)) * Math.max(0, Math.min(1, t)); }, S: Sx, Z: pts.map(p => +p[2] || 0) };
    } else {
      const idx = RE.simplifyIdx(pts, Math.max(0.01, +c.tol || 0.25));
      AL = RE.fitAlignment(idx.map(i => pts[i]), P.Rmin, { Rmin: P.Rmin, Rsw: P.Rsw });
      src = RE.sourceProfile(pts, idx, AL);
    }
  } catch (e) { RW.err = e.message; return null; }
  // luruskan lekukan kecil (opsional): alinemen dirapikan ulang, profil sumber dipetakan lewat posisi terdekat
  RW.straightInfo = '';
  if (c.straighten && c.straighten !== 'off') {
    try {
      const so = RE.straightenOpts(c.straighten, P.width), dense = [];
      for (let s = 0; s < AL.length; s += 1) { const a = RE.alignAt(AL, s); dense.push([a.x, a.y, s]); }
      { const a = RE.alignAt(AL, AL.length); dense.push([a.x, a.y, AL.length]); }
      const sm = RE.smoothAlign(dense, { Rmin: P.Rmin, Rsw: P.Rsw, ...so, maxMove: Math.max(Math.max(3, P.Rmin * 0.35), so.straightDev * 0.6) });
      if (sm.AL) {
        const A0 = AL, src0 = src, A1 = sm.AL, n0 = AL.curves.length;
        // peta chainage baru → lama (maju searah, jendela pencarian)
        let k = 0; const sOld = (sn) => { const p = RE.alignAt(A1, sn); let best = Infinity, bk = k; for (let j = Math.max(0, k - 30); j < Math.min(dense.length, k + 240); j++) { const d = (dense[j][0] - p.x) ** 2 + (dense[j][1] - p.y) ** 2; if (d < best) { best = d; bk = j; } } k = bk; return dense[bk][2]; };
        const at = (sn) => src0.at(sOld(sn));
        const ratio = A0.length / Math.max(1e-9, A1.length); src = { ...src0, at: (sn) => { k = Math.max(0, Math.floor(sn * ratio) - 90); return at(sn); } };
        AL = A1; void A0;
        RW.straightInfo = `diluruskan: ${n0} → ${AL.curves.length} tikungan`;
      }
    } catch (e) { RW.straightInfo = 'pelurusan gagal: ' + e.message; }
  }
  // profil (fungsi: dihitung ulang bila alinemen digeser ke arah bukit)
  const G = P.maxGrade / 100, K = { crest: P.Kc, sag: P.Ks }, Lvc = Math.max(10, P.V / 2);
  let prof, profInfo = '', noFillBad = null, smInfo = '', kInfo = '', cfAlloc = null;
  const mkProf = () => {
    profInfo = ''; noFillBad = null; smInfo = ''; kInfo = ''; cfAlloc = null;
    const zs = c.zs !== '' && isFinite(+c.zs) ? +c.zs : src.at(0);
    // lengkung vertikal WAJIB memenuhi K (PVI rapat digabung, bukan lengkung dipendekkan → tidak bergelombang)
    const vcFit = (Sx, Zx, tol) => {
      const v0 = RE.profileVPI(Sx, Zx, tol); if (c.profK === false) return RE.vcProfile(v0, K, Lvc);
      const v1 = RE.fitVerticalK(v0, K, Lvc), vp = RE.vcProfile(v1, K, Lvc);
      let m = 0; for (let i = 0; i < Sx.length; i++) m = Math.max(m, Math.abs(vp.zAt(Sx[i]) - Zx[i]));
      kInfo = ` • K terpenuhi: ${v0.length - 2} → ${v1.length - 2} PVI (ΔZ maks ${fmt(m, 2)} m)`; return vp;
    };
    const smoothNote = (Z0, Z1) => { let m = 0; for (let i = 0; i < Z0.length; i++) m = Math.max(m, Math.abs(Z1[i] - Z0[i])); return ` • dihaluskan ${fmt(+c.profSmooth, 0)} m (ΔZ maks ${fmt(m, 2)} m)`; };
    if (c.profMode === 'grade') { const g = (+c.grade || 0) / 100; prof = (s) => zs + g * s; profInfo = `grade tetap ${fmt(+c.grade, 2)} %`; }
    else if (c.profMode === 'optimal' || c.profMode === 'balance' || c.profMode === 'ground' || c.profMode === 'nofill' || c.profMode === 'cutfirst') {
      const iv = Math.max(5, +c.interval || 5), Ss = []; for (let s = 0; s < AL.length; s += iv) Ss.push(s); Ss.push(AL.length);
      const zg = Ss.map(s => { const a = RE.alignAt(AL, s); return zAt(a.x, a.y) ?? src.at(s); });
      const ze = c.zeMode === 'string' ? src.at(AL.length) : null;
      // sudut lereng keseluruhan (dengan berm) + kemiringan melintang tanah → profil menghindari timbunan yang tidak bertemu tanah
      const opt = { G, zs, ze, W: P.width, aCut: c.cutBench ? RE.overallAngle(c.cutRows, 60) : c.cutA, aFill: c.fillBench ? RE.overallAngle(c.fillRows, 37) : c.fillA, xs: RE.crossSlopes(AL, Ss, zAt, P.width), maxD: Math.max(5, +c.maxD || 150) };
      if (c.profMode === 'ground') opt.xs = null;     // ikut tanah asli: selisih di as minimum, tanpa memperhitungkan lereng samping
      let Z = c.profMode === 'nofill' ? null
        : c.profMode === 'cutfirst' ? RE.cutFirstProfile(Ss, zg, { ...opt, fullBench: Math.max(0, +c.fbSlope || 0) / 100, fbEdge: c.bund === 'none' ? 0.5 : bundFoot(c, P) + 0.5 }, { swell: +c.swell || 1, dmax: Math.max(10, +c.haulMax || 250) })
        : RE.optimizeProfile(Ss, zg, opt);
      if (Z && c.profMode === 'cutfirst') cfAlloc = { alloc: Z.alloc, fb: Z.fb.map(i => Ss[i]), iters: Z.iters };
      if (c.profMode === 'nofill') {
        // tanpa timbunan: Z ≤ tanah terendah di zona jalan + tanggul, dibatasi kelandaian maks; titik tak layak dilaporkan
        const gzs = (s, u) => { const a = RE.alignAt(AL, s), nx = -Math.sin(a.h), ny = Math.cos(a.h); return zAt(a.x - nx * u, a.y - ny * u); };
        const NF = EW.noFillProfile(Ss, gzs, { G, W: P.width, bundH: c.bund === 'none' ? 0 : P.bund, edge: c.bund === 'none' ? 1 : bundFoot(c, P) + 0.5, cross: P.nc / 100, zs, ze: ze ?? null });
        Z = NF.Z; noFillBad = NF.bad.map(i => Ss[i]);
      }
      if (Z && c.profMode === 'balance') {
        const vol = (Zx) => Zx.cut * (+c.swell || 1) - Zx.fill;
        let lo = -0.9, hi = 0.9; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, Zm = RE.optimizeProfile(Ss, zg, { ...opt, wCut: 1 + m, wFill: 1 - m, dz: 0.1 }); if (!Zm) break; Z = Zm; if (vol(Zm) > 0) lo = m; else hi = m; }
      }
      if (!Z) { RW.err = `Profil tidak bisa dibuat: beda tinggi terlalu besar untuk grade ${P.maxGrade} % pada panjang ${fmt(AL.length, 0)} m`; Z = RE.gradeClip(Ss, Ss.map(s => src.at(s)), G, true, false); }
      if (c.profMode !== 'nofill' && +c.profSmooth > 0) { const Z0 = Z; Z = RE.smoothProfile(Ss, Z, +c.profSmooth, G); smInfo = smoothNote(Z0, Z); }
      const vp = c.profMode === 'nofill' ? null : vcFit(Ss, Z, 0.1);
      if (vp) prof = vp.zAt; else { const Zn = Z; prof = (s) => { let i = Math.min(Ss.length - 2, Math.max(0, Math.floor(s / iv))); while (i > 0 && Ss[i] > s) i--; while (i < Ss.length - 2 && Ss[i + 1] < s) i++; const t = (s - Ss[i]) / Math.max(1e-9, Ss[i + 1] - Ss[i]); return Zn[i] + (Zn[i + 1] - Zn[i]) * Math.max(0, Math.min(1, t)); }; }
      profInfo = c.profMode === 'nofill' ? `tanpa timbunan (galian penuh)${noFillBad.length ? ` — ${noFillBad.length} titik tidak bisa dipenuhi kelandaian` : ''}` : c.profMode === 'cutfirst' ? `utamakan tanah asli • ${vp.vc.length} lengkung vertikal` : c.profMode === 'ground' ? `ikut tanah asli • ${vp.vc.length} lengkung vertikal` : `optimal${c.profMode === 'balance' ? ' seimbang' : ''} • ${vp.vc.length} lengkung vertikal`;
    } else {
      const Sx = [], Zx = []; const step = Math.max(2, AL.length / 600); for (let s = 0; s < AL.length; s += step) { Sx.push(s); Zx.push(src.at(s)); } Sx.push(AL.length); Zx.push(src.at(AL.length));
      if (c.zs !== '' && isFinite(+c.zs)) { const dz0 = zs - Zx[0]; for (let i = 0; i < Zx.length; i++) Zx[i] += dz0; }
      // haluskan: batas grade = maks(grade desain, grade garis) agar ujung tetap tercapai
      if (+c.profSmooth > 0) { let g0 = G; for (let i = 1; i < Zx.length; i++) g0 = Math.max(g0, Math.abs(Zx[i] - Zx[i - 1]) / Math.max(1e-9, Sx[i] - Sx[i - 1])); const Z0 = Zx.slice(), Zs = RE.smoothProfile(Sx, Zx, +c.profSmooth, g0); Zx.splice(0, Zx.length, ...Zs); smInfo = smoothNote(Z0, Zx); }
      const vp = vcFit(Sx, Zx, 0.05); prof = vp.zAt; profInfo = `ikut Z string • ${vp.vc.length} lengkung vertikal`;
    }
  };
  mkProf();
  // geser jalan ke arah bukit di tebing curam (full bench): alinemen dirapikan ulang dengan R min, profil dihitung ulang
  RW.shiftInfo = '';
  if (+c.shiftMax > 0 && c.profMode !== 'grade') {
    try {
      let tot = 0, mx = 0, part = 0;
      for (let pass = 0; pass < 2; pass++) {
        const HS = RE.hillShift(AL, prof, zAt, { W: P.width, edge: c.bund === 'none' ? 0.5 : bundFoot(c, P) + 0.5, maxShift: Math.max(0, +c.shiftMax - mx), slope: Math.max(1, +c.fbSlope || 55) / 100, taper: Math.max(40, 2 * P.Rmin) });
        if (!HS.n || HS.max < 0.5) break;
        const sm = RE.smoothAlign(HS.P, { Rmin: P.Rmin, Rsw: P.Rsw, maxMove: Math.max(2, P.Rmin * 0.15), lockStart: true, lockEnd: true });
        if (!sm.AL) break;
        src = remapSrc(sm.AL, HS.P, src); AL = sm.AL; mkProf();
        tot = Math.max(tot, HS.n); mx += HS.max; part = HS.partial;
      }
      if (tot) RW.shiftInfo = `digeser ke bukit: ${tot} stasiun, maks ${fmt(mx, 1)} m${part ? ` (${part} stasiun masih timbunan — batas geser)` : ''}`;
    } catch (e) { RW.shiftInfo = 'geser ke bukit gagal: ' + e.message; }
  }
  const T = {
    W: P.width, bund: c.bund, bundH: P.bund, bundM: bundOf(c, P).m, bundTop: bundOf(c, P).top, ditch: c.ditch, ditchD: +c.ditchD || 0, ditchW: +c.ditchW || 1.5, ditchB: Math.max(0, +c.ditchB || 0), maxD: Math.max(5, +c.maxD || 150),
    // perbaikan otomatis HANYA bila diizinkan pengguna (mengubah lereng dari parameter): tanpa berm / dinding / batas tinggi
    fallback: !!c.autoFix, fillMaxH: c.autoFix ? Math.max(0, +c.fillMaxH || 0) : 0, wallFill: c.autoFix ? Math.max(0, Math.min(89, +c.wallA || 0)) : 0,
    cut: c.cutBench ? { rows: c.cutRows.filter(r => +r.h > 0 || c.benchMode === 'abs') } : { a: +c.cutA || 60 }, fill: c.fillBench ? { rows: c.fillRows.filter(r => +r.h > 0 || c.benchMode === 'abs') } : { a: +c.fillA || 37 }
  };
  // B. lereng bersyarat kedalaman: galian dangkal / timbunan rendah pakai lereng tunggal yang lebih landai
  if (c.depOn) { if (+c.depCutD > 0) T.cut.depth = [{ d: +c.depCutD, a: +c.depCutA || 34 }]; if (+c.depFillD > 0) T.fill.depth = [{ d: +c.depFillD, a: +c.depFillA || 14 }]; }
  // B. DTM batuan: muka batuan di bawah permukaan batuan, lereng tanah di atasnya (tidak untuk jenjang elevasi tetap)
  { const rd = rockDTM(c); if (rd && c.benchMode !== 'abs') { const rix = tinIndexOf(rd); T.rock = { zAt: (x, y) => rix.zAt(x, y), cut: { rows: (c.rockRows || []).filter(r => +r.h > 0) }, wC: Math.max(0, +c.rockWC || 0) }; if (!T.rock.cut.rows.length) T.rock.cut = { a: 75 }; } }
  // C. lapisan perkerasan: galian / timbunan sampai dasar perkerasan, volume per lapisan
  { const pv = (c.pave || []).filter(q => +q.t > 0); if (pv.length) T.pave = pv.map(q => ({ name: q.name, t: +q.t, f: +q.f || 1 })); }
  // jenjang datar di elevasi tetap (ref + n·interval) atau relatif terhadap tepi jalan (ΔZ tetap)
  if (c.benchMode === 'abs') {
    const ref = isFinite(+c.benchRef) ? +c.benchRef : 0, minH = Math.max(0, +c.benchMinH || 0);
    // peralihan berm: tinggi lereng pertama saat berm mencapai lebar penuh (kosong = ½ interval; 0 = cara lama dengan tinggi min)
    const tp = (H) => c.benchTaper === '' || c.benchTaper == null ? H / 2 : Math.max(0, Math.min(H, +c.benchTaper || 0));
    if (T.cut.rows) { const H = Math.max(0.1, +c.benchHc || 10); T.cut.lev = { ref, H, minH, taper: tp(H) }; }
    if (T.fill.rows) { const H = Math.max(0.1, +c.benchHf || 10); T.fill.lev = { ref, H, minH, taper: tp(H) }; }
  }
  let C;
  try { C = RE.buildCorridor({ AL, zAt, P, T, profile: prof, interval: c.interval, mode: c.mode, superOn: c.superOn, widen: c.widen, swell: +c.swell || 1 }); }
  catch (e) { RW.err = 'Koridor gagal: ' + e.message; return null; }
  let ew = null; try { ew = EW.analyzeEarthwork(C, T, ewOpts(c), +c.swell || 1); } catch (e) { console.warn('analisa earthwork', e); }
  let skew = null; if (c.benchMode === 'abs') { try { skew = RE.benchSkew(C); } catch (e) { console.warn('serong jenjang', e); } }
  let rv = null; try { rv = RV.reviewRoad({ P, AL, C, prof, T, ew, cfg: c, skew }, c.rv || {}); } catch (e) { console.warn('tinjauan desain', e); }
  const res = { P, AL, C, prof, profInfo: trS(profInfo) + trS(smInfo) + trS(kInfo), cfAlloc, waves: profWaves(prof, AL.length), T, zAt, dtm: d, ew, rv, noFillBad, skew, cfg: c };
  RW.res = res;
  return res;
}

// ---------- terapkan ----------
const CODE = (code) => {
  const m = /^(.*)@([-\d.]+)$/.exec(code.replace(/_(L|R)$/, ''));
  if (m) { const r = CODE(m[1]); return [r[0], r[1] + ' ' + m[2]]; }      // jenjang elevasi tetap: "crest 110"
  const c = code.replace(/_(L|R)$/, ''); const o = RW.out.sn;
  if (c === 'CL') return [o.cl, 'as']; if (c === 'EOP') return [o.eop, 'tepi']; if (c === 'BUND') return [o.bund, 'tanggul']; if (c === 'BUNDT') return [o.bund, 'tanggul sisi luar']; if (c === 'BUNDO') return [o.bund, 'kaki tanggul'];
  if (c === 'DITCH' || c === 'DITCHB') return [o.ditch, 'dasar parit']; if (c === 'DITCHO') return [o.ditch, 'tepi parit']; if (c === 'DAY') return [o.day, 'daylight']; if (c === 'WALL') return [o.bund, 'dinding penahan'];
  if (/^CREST/.test(c)) return [o.crest, 'crest']; if (/^TOE/.test(c)) return [o.toe, 'toe']; return [o.cl, c.toLowerCase()];
};
export function apply() {
  const r = compute(); if (!r) { toast(RW.err || 'Tidak ada hasil', 'warn'); return null; }
  let ly = null;
  if (RW.out.layer === 'active') { ly = activeLayer(); if (!ly || isLocked(ly)) { toast('Layer aktif terkunci / tidak ada', 'warn'); return null; } }
  checkpoint();
  if (!ly) { ly = addLayer(RW.out.name || 'Desain jalan'); ly.road = { inp: structuredClone(RW.inp), man: structuredClone(RW.man), cfg: structuredClone(RW.cfg) }; }
  const made = [];
  for (const f of r.C.feats) { if (f.minor) continue; /* potongan sangat pendek hanya untuk DTM */ const [sn, desc] = CODE(f.code); made.push(addItem(ly, { type: 'line', sn: +sn || 1, closed: false, pts: f.pts.map(p => [p[0], p[1], p[2], desc]) })); }
  // C. dasar perkerasan (subgrade): tepi kiri, as, tepi kanan diturunkan setebal perkerasan → string terpisah (no. string 17)
  if (r.C.pave) {
    const sub = r.C.pave.depth, Lp = [], Cp = [], Rp = [];
    for (const st of r.C.stations) { const e = st.sec.line.filter(p => p.code === 'EOP'); if (e.length < 2) continue; const w = st.sec.world; const a = w(e[0]), b = w(e[e.length - 1]); Lp.push([a[0], a[1], a[2] - sub, 'SUBGRADE']); Cp.push([st.x, st.y, st.z - sub, 'SUBGRADE']); Rp.push([b[0], b[1], b[2] - sub, 'SUBGRADE']); }
    for (const P of [Lp, Cp, Rp]) if (P.length > 1) made.push(addItem(ly, { type: 'line', sn: 17, closed: false, pts: P }));
  }
  let dtm = null, fin = null;
  if (RW.out.dtm) { try { const T = RE.corridorTIN(r.C.feats, r.C); if (T.tris.length) dtm = addDTM(`DTM ${ly.name}`, T.pts, T.tris); } catch (e) { toast('DTM desain gagal: ' + e.message, 'warn'); } }
  // DTM akhir = topo + desain (tanpa lubang: di luar daerah desain tetap permukaan topo)
  if (RW.out.final && r.C.inside && r.dtm) { try { const M = RE.mergedTIN(r.C.feats, r.C, r.dtm); if (M.tris.length) fin = addDTM(`DTM akhir ${ly.name} (topo + desain)`, M.pts, M.tris); } catch (e) { toast('DTM akhir gagal: ' + e.message, 'warn'); } }
  // zona tidak sesuai + tempat buang → layer analisa terpisah (string desain tetap bersih)
  let zl = null;
  if (RW.out.zones && r.ew && (r.ew.zones.length || r.ew.local.site.some(Boolean) || (r.rv && r.rv.zones.length))) {
    zl = addLayer(`Analisa — ${ly.name}`);
    // tiap jenis zona digeser sejajar as (−12 … +12 m) supaya zona yang bertumpuk tetap terlihat berdampingan
    const KO = Object.keys(ZONE), cl = (i0, i1, u) => { const P = []; for (let i = i0; i <= i1; i++) { const q = r.C.stations[i]; P.push([q.x - q.sec.nx * u, q.y - q.sec.ny * u, q.z]); } return P; };
    for (const z of r.ew.zones) { const sn = ZONE[z.kind]?.sn || 90, u = (KO.indexOf(z.kind) - (KO.length - 1) / 2) * 4; for (const run of z.runs) { const P = run.i1 > run.i0 ? cl(run.i0, run.i1, u) : cl(Math.max(0, run.i0 - 1), Math.min(r.C.stations.length - 1, run.i0 + 1), u); addItem(zl, { type: 'line', sn, closed: false, style: { color: ZONE[z.kind]?.col || '#94a3b8', width: z.level === 'error' ? 4 : 3 }, pts: P.map(p => [p[0], p[1], p[2], `${z.label} (sta ${fmt(run.s0, 0)}–${fmt(run.s1, 0)})`]) }); } }
    if (r.rv) { const KR = Object.keys(RZONE); for (const z of r.rv.zones) { const u = -(KR.indexOf(z.kind) + 2) * 4; for (const run of z.runs) { const P = run.i1 > run.i0 ? cl(run.i0, run.i1, u) : cl(Math.max(0, run.i0 - 1), Math.min(r.C.stations.length - 1, run.i0 + 1), u); addItem(zl, { type: 'line', sn: RZONE[z.kind]?.sn || 80, closed: false, style: { color: RZONE[z.kind]?.col || '#f43f5e', width: z.level === 'error' ? 4 : 3, line: 'dash' }, pts: P.map(p => [p[0], p[1], p[2], `${z.label} (sta ${fmt(run.s0, 0)}–${fmt(run.s1, 0)})`]) }); } } }
    const L = r.ew.local, sp = []; L.site.forEach((q, i) => { if (q && q.d <= r.ew.opt.push + 1e-6 && L.rem[i] > 0.5) sp.push([q.x, q.y, q.z, `tempat buang ±${fmt(L.rem[i], 0)} m³ (sta ${fmt(r.C.stations[i].s, 0)}, ${fmt(q.d, 0)} m dari as)`]); });
    if (sp.length) addItem(zl, { type: 'points', sn: 98, closed: false, style: { color: '#c4b5fd', marker: 'square' }, pts: sp });
  }
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection');
  const C = r.C;
  toast(`Desain jalan: ${made.length} string → layer "${ly.name}"${dtm ? trS(' + DTM desain') : ''}${fin ? trS(' + DTM akhir (topo + desain)') : ''} • galian ${fmt(C.cut, 0)} m³, timbunan ${fmt(C.fill, 0)} m³${C.issues.length ? ` • ${C.issues.length} peringatan` : ''}`, C.issues.length ? 'warn' : 'ok');
  return { layer: ly, items: made, dtm, final: fin, zoneLayer: zl };
}

// ---------- panel ----------
export function open(src) {
  if (src) RW.src = src; else if (!srcOk()) takeSelection();
  RW.open = true; render();
}
export function close() { RW.open = false; RW.res = null; document.getElementById('roadPanel')?.remove(); emit('design-preview'); }
let tmr = 0;
export function onSelection() { if (RW.open && RW.follow && takeSelection()) { clearTimeout(tmr); tmr = setTimeout(render, 60); } }
const badge = (k) => (RW.man[k] != null && RW.man[k] !== '' ? `<button class="rbadge man" data-reset="${k}" title="Diisi manual — klik untuk kembali ke nilai otomatis">manual ↺</button>` : '<span class="rbadge">otomatis</span>');
const sel = (k, v, opts) => `<select data-k="${k}">${opts.map(([a, b]) => `<option value="${a}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
const num = (k, v, extra = '') => `<input type="number" step="any" data-k="${k}" value="${v ?? ''}" ${extra}>`;
const chk = (k, v, lbl, t = '') => `<label class="rc" title="${esc(t)}"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${lbl}</label>`;
const rowsTab = (key, rows, abs) => `<table class="rtab"><tr><th>#</th>${abs ? '' : '<th>Tinggi (m)</th>'}<th>Sudut (°)</th><th>Berm (m)</th><th></th></tr>${rows.map((r, i) => `<tr><td>${i + 1}</td>${abs ? '' : `<td><input type="number" step="any" data-row="${key}:${i}:h" value="${r.h}"></td>`}<td><input type="number" step="any" data-row="${key}:${i}:a" value="${r.a}"></td><td><input type="number" step="any" data-row="${key}:${i}:w" value="${r.w}"></td><td>${rows.length > 1 ? `<button class="ib" data-del="${key}:${i}" title="Hapus jenjang">✕</button>` : ''}</td></tr>`).join('')}</table><button class="chip" data-add="${key}">+ Jenjang</button> <span class="muted small">jenjang terakhir diulang sampai menembus tanah</span>`;
// naik-turun pendek pada profil: puncak / lembah berurutan berjarak < 250 m dengan beda tinggi ≥ 1 m. Pada jalan seperti ini
// garis jenjang elevasi tetap ikut maju-mundur (berkelok) walaupun jalannya lurus.
function profWaves(prof, len) {
  const st = 5, ext = []; let pg = 0;
  for (let s = st; s <= len; s += st) { const g = prof(s) - prof(s - st); if (Math.abs(g) < 1e-3) continue; if (pg && Math.sign(g) !== Math.sign(pg)) ext.push([s - st, prof(s - st)]); pg = g; }
  let n = 0, amp = 0; for (let i = 1; i < ext.length; i++) { const d = Math.abs(ext[i][1] - ext[i - 1][1]); if (ext[i][0] - ext[i - 1][0] < 250 && d >= 1) { n++; amp = Math.max(amp, d); } }
  return { n, amp };
}
// jenjang elevasi tetap: garis jenjang datar = kontur, jadi ikut maju-mundur bila tepi jalan naik-turun (profil bergelombang)
// dan menyerong bila jalan menanjak (offset kaki lereng pertama berubah g / tan(a) per meter jalan). Templat lereng dibuat
// tegak lurus jalan, jadi di tempat garis menyerong θ muka lereng sebenarnya lebih curam (tan a / cos θ) dan berm lebih
// sempit (w · cos θ) — diukur dari hasil (R.skew) dan ditampilkan apa adanya; pilihan tetap di pengguna (tombol).
function absSkewNote(R, c) {
  if (c.benchMode !== 'abs' || !R || !R.C) return '';
  const g = Math.abs(R.C.gradeMax || 0) / 100, K = R.skew;
  const f10 = Math.max(K?.cut?.f10 || 0, K?.fill?.f10 || 0);
  if (g < 0.01 && f10 < 0.05) return '';
  const phi = +(c.ew && c.ew.phi) || EW.EW_DEF.phi;
  const side = (nm, k, bench, rows, a0, isFill) => {
    if (!k || k.f10 < 0.02) return '';
    const r = (bench && rows && rows[0]) || { a: a0, w: 0 }, a = +r.a || a0, w = +r.w || 0, t = RE.skewTrue(a, w, k.p95), bad = isFill && a < phi && t.a >= phi;
    return `<li>${nm}: ${fmt(k.f10 * 100, 0)} % panjang garis menyerong &gt; 10° (95 % di bawah ${fmt(k.p95, 0)}°) → muka ${fmt(a, 0)}° menjadi ±${fmt(t.a, 1)}°${w ? `, berm ${fmt(w, 1)} m tinggal ±${fmt(t.w, 1)} m` : ''}${bad ? ` — <b>melewati φ timbunan ${fmt(phi, 0)}°: tidak stabil</b>` : ''}</li>`; };
  const li = K ? side('Galian', K.cut, c.cutBench, c.cutRows, +c.cutA || 60, false) + side('Timbunan', K.fill, c.fillBench, c.fillRows, +c.fillA || 37, true) : '';
  const W = R.waves, wv = W && W.n && !(+c.profSmooth > 0) && c.profMode !== 'grade' && c.profMode !== 'nofill'
    ? `<br>Profil naik-turun ${W.n}× dalam jarak pendek (beda tinggi sampai ${fmt(W.amp, 1)} m), jadi garis jenjang datar ikut berkelok walau jalannya lurus. <button class="chip" data-a="smooth150">Haluskan profil 150 m</button>` : '';
  return `<div class="rwarn small">⚠ Jenjang elevasi tetap: garis jenjang datar mengikuti kontur, jadi ikut berkelok bila jalan naik-turun dan menyerong bila jalan menanjak (grade sampai ${fmt(g * 100, 1)} %) — geometri jenjang datar, bukan galat.${li ? `<br><b>Pengaruh ke kestabilan:</b> templat lereng dibuat tegak lurus jalan; di tempat garis menyerong, muka lereng sebenarnya lebih curam dan berm lebih sempit:<ul class="rfind">${li}</ul>` : ''}<button class="chip" data-a="benchrel">Pakai Ikut elevasi jalan — garis sejajar jalan</button> <span class="muted">garis crest / toe sejajar jalan dengan jarak tetap; sudut muka & berm persis sesuai parameter; berm ikut kelandaian jalan</span>${wv}</div>`;
}
let openSec = { veh: true, al: false, prof: false, sec: false, slp: false, out: false };
// tampilan per langkah: bagian & isiannya sama persis dengan tampilan "semua bagian", hanya ditampilkan satu langkah sekali.
// Nilainya disimpan di RW (bukan di elemen), jadi langkah yang tidak tampil tetap ikut dihitung.
const STEPS = [
  { n: 'Garis', t: 'Garis as jalan & kendaraan', sec: ['veh'] },
  { n: 'Alinemen', t: 'Alinemen horizontal & superelevasi', sec: ['al'], is: ['radius'] },
  { n: 'Profil', t: 'Profil memanjang', sec: ['prof'], is: ['grade'] },
  { n: 'Penampang', t: 'Penampang: tanggul, parit, perkerasan', sec: ['sec'] },
  { n: 'Lereng', t: 'Lereng samping', sec: ['slp'], is: ['daylight', 'fallback', 'wall'] },
  { n: 'Periksa', t: 'Periksa: tinjauan desain & earthwork', sec: ['rv', 'ew'] },
  { n: 'Hasil', t: 'Hasil: layer, string, DTM', sec: ['out'] }
];
const SEC_T = { veh: 'Kendaraan & kecepatan rencana', al: 'Alinemen horizontal & superelevasi', prof: 'Profil memanjang', sec: 'Penampang: tanggul, parit, perkerasan', slp: 'Lereng samping', rv: 'Tinjauan desain (kaidah jalan tambang)', ew: 'Analisa earthwork & geoteknik', out: 'Hasil' };
const VIEW_KEY = 'mg-road-view';
let step = 0, allView = (() => { try { return localStorage.getItem(VIEW_KEY) === 'all'; } catch { return false; } })();
function setStep(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); render(); const b = document.querySelector('#roadPanel .rbody'); if (b) b.scrollTop = 0; }
function showSec(id) { openSec[id] = true; const i = STEPS.findIndex(x => x.sec.includes(id)); if (i >= 0) step = i; }
export function render() {
  if (!RW.open) return;
  const host = document.getElementById('views'); if (!host) return;
  let el = document.getElementById('roadPanel');
  if (!el) {
    el = document.createElement('div'); el.id = 'roadPanel'; el.className = 'shapepanel roadpanel';
    host.appendChild(el);
    floatPanel(el, 'road', { handle: '.sphead', place: () => { const r = host.getBoundingClientRect(); return { x: r.right - 500, y: r.top + 8 }; } });
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    el.addEventListener('toggle', (e) => { const d = e.target.closest?.('details'); if (d && d.dataset.sec) openSec[d.dataset.sec] = d.open; }, true);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } e.stopPropagation(); });
    requestAnimationFrame(() => { const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect(); if (r.top < hr.top + 4) el.style.top = (hr.top + 8) + 'px'; fitPanel(el); });
  }
  const t0 = performance.now(); const R = compute(); const ms = performance.now() - t0;
  const c = RW.cfg, I = RW.inp, P = RE.designParams(I, RW.man), E = c.ew;
  const sc = el.querySelector('.rbody')?.scrollTop || 0, foc = document.activeElement && el.contains(document.activeElement) ? (document.activeElement.dataset.k || document.activeElement.dataset.row) : null;
  const it = srcOk() ? RW.src.item : null;
  const veh = { ...(RE.VEHICLES.find(v => v.id === I.vehicle) || RE.VEHICLES[0]), ...(I.vehicle === 'custom' ? I.veh : {}) };
  const ds = surfaces();
  let summary = '';
  if (R) {
    const C = R.C, cv = R.AL.curves, bad = cv.filter(x => x.below && !x.switchback).length;
    summary = `<div class="rsum"><div><b>${fmt(R.AL.length, 1)} m</b> panjang • ${cv.length} tikungan${bad ? ` (<span class="rerr">${bad} di bawah R min</span>)` : ''} • grade maks <b>${fmt(Math.abs(C.gradeMax), 2)} %</b></div>
      <div>Galian <b>${fmt(C.cut, 0)} m³</b> • timbunan <b>${fmt(C.fill, 0)} m³</b> • netto ${fmt(C.cut * (+c.swell || 1) - C.fill, 0)} m³ (swell ${fmt(+c.swell || 1, 2)})</div>
      ${C.rock != null ? `<div>Galian batuan <b>${fmt(C.rock, 0)} m³</b> (${fmt(C.cut > 0 ? C.rock / C.cut * 100 : 0, 1)} % dari galian) • galian tanah ${fmt(C.cut - C.rock, 0)} m³</div>` : ''}
      ${C.pave ? `<div>Perkerasan ${fmt(C.pave.depth, 2)} m: ${C.pave.map(q => `<span><span class="lname">${esc(q.name || '—')}</span> <b>${fmt(q.vol, 0)} m³</b> <span>padat / ${fmt(q.loose, 0)} m³ lepas</span></span>`).join(' • ')} <span class="muted small">(galian / timbunan dihitung sampai dasar perkerasan)</span></div>` : ''}
      <div class="muted small">${C.stations.length} stasiun • profil ${esc(R.profInfo)}${RW.straightInfo ? ' • ' + esc(RW.straightInfo) : ''}${RW.shiftInfo ? ' • ' + esc(trS(RW.shiftInfo)) : ''} • ${ms.toFixed(0)} ms</div>
      ${C.issues.length ? `<ul class="rissues">${C.issues.slice(0, 6).map(x => `<li>⚠ ${esc(x.msg)}</li>`).join('')}${C.issues.length > 6 ? `<li class="muted">… ${C.issues.length - 6} lainnya (lihat laporan)</li>` : ''}</ul>` : '<div class="rok">✓ Semua tikungan, grade dan lereng memenuhi parameter</div>'}
      ${R.rv ? rvSummary(R) : ''}${R.ew ? ewSummary(R) : ''}</div>`;
  } else summary = `<div class="rsum"><span class="rerr">${esc(RW.err)}</span></div>`;
  const curvesTab = R && R.AL.curves.length ? `<table class="rtab rcurves"><tr><th>#</th><th>Sta</th><th>Δ (°)</th><th>R (m)</th><th>e (%)</th><th>Aman</th></tr>${R.AL.curves.slice(0, 80).map((cv, i) => { const z = R.C.SC.list[i]; const v = RE.safeSpeed(cv.R, (z ? z.e : P.nc / 100), P.f); return `<tr class="${cv.below && !cv.switchback ? 'bad' : ''}"><td>${i + 1}${cv.switchback ? ' ↩' : ''}</td><td>${fmt(cv.s0, 1)}</td><td>${fmt(Math.abs(cv.delta) * 180 / Math.PI, 1)}</td><td>${fmt(cv.R, 1)}</td><td>${fmt((z ? z.e : 0) * 100, 1)}</td><td>${fmt(v, 0)} km/j</td></tr>`; }).join('')}</table>` : '<p class="muted small">Belum ada tikungan.</p>';
  // isi tiap bagian (dipakai kedua tampilan: semua bagian dan per langkah)
  const SEC = {
    src: `    <div class="rsrc"><div>${it ? `As jalan: <b>string ${it.sn}</b> — ${it.pts.length} titik, layer ${esc(RW.src.layer.name)}${it.align ? ' <span class="rbadge">rute otomatis</span>' : ''}` : '<span class="rerr">Belum ada garis as jalan — pilih garis lalu "Pakai seleksi", atau buat dengan Rute otomatis</span>'}</div>
      <div class="row"><button class="chip" data-a="usesel">Pakai seleksi</button><button class="chip" data-a="route" title="Klik titik awal & akhir di peta — rute dicari otomatis (ROUTE)">🧭 Rute otomatis…</button>${chk('follow', RW.follow, 'Ikuti seleksi')}${chk('preview', RW.preview, 'Pratinjau')}</div>
      <label class="rf rdtm">DTM tanah ${sel('cfg.dtm', c.dtm, [['', ds.length ? 'DTM tampil pertama' : '— belum ada DTM —'], ...ds.map(d => [d.id, d.name])])}</label></div>`,
    veh: `      <div class="rgrid">
        <label class="rf">Kendaraan rencana ${sel('inp.vehicle', I.vehicle, RE.VEHICLES.map(v => [v.id, v.name]))}</label>
        <label class="rf">Kecepatan maks (km/jam) ${num('inp.speed', I.speed)}</label>
        <label class="rf">Jumlah lajur ${sel('inp.lanes', I.lanes, [[2, '2 lajur (dua arah)'], [1, '1 lajur']])}</label>
        <label class="rf">Permukaan ${sel('inp.surface', I.surface, RE.SURFACES.map(s => [s.id, s.name]))}</label>
      </div>
      <div class="rveh">${I.vehicle === 'custom' ? `<div class="rgrid r4"><label class="rf">Lebar (m) ${num('veh.width', veh.width)}</label><label class="rf">Wheelbase (m) ${num('veh.wb', veh.wb)}</label><label class="rf">R belok (m) ${num('veh.turnR', veh.turnR)}</label><label class="rf">Ø ban (m) ${num('veh.tyre', veh.tyre)}</label></div>` : `<span class="muted small">Lebar ${fmt(veh.width, 2)} m • wheelbase ${fmt(veh.wb, 2)} m • R belok ${fmt(veh.turnR, 1)} m • Ø ban ${fmt(veh.tyre, 2)} m${veh.src ? ` — ${esc(veh.src)}` : ''}</span>`}</div>
      <table class="rtab rparams"><tr><th>Parameter</th><th>Nilai</th><th></th></tr>
        ${PARAMS.map(p => `<tr title="${esc(p.hint)}"><td>${p.label}</td><td><span class="rin">${num('man.' + p.k, +(+P[p.k]).toFixed(p.d))}<i>${p.u}</i></span></td><td>${badge(p.k)}</td></tr>`).join('')}
        <tr><td>Jarak pandang henti</td><td>${fmt(P.ssd, 1)} m</td><td><span class="rbadge">dihitung</span></td></tr>
        <tr><td>K lengkung vertikal cembung / cekung</td><td>${fmt(P.Kc, 1)} / ${fmt(P.Ks, 1)}</td><td><span class="rbadge">dihitung</span></td></tr>
        <tr><td>Lebar di tikungan tajam</td><td>${fmt(P.cornerWidth, 1)} m</td><td><span class="rbadge">dihitung</span></td></tr>
        <tr><td>Gesekan samping f</td><td>${fmt(P.f, 3)}</td><td><span class="rbadge">dihitung</span></td></tr>
      </table>
      <p class="muted small">Nilai "otomatis" dihitung dari kendaraan & kecepatan. Ubah angkanya untuk mengisi manual; klik "manual ↺" untuk kembali otomatis.</p>`,
    al: `      <div class="rgrid">
        <label class="rf">Interval stasiun (m) ${num('cfg.interval', c.interval)}</label>
        <label class="rf" title="Toleransi penyederhanaan garis sumber menjadi titik PI">Toleransi PI (m) ${num('cfg.tol', c.tol)}</label>
        <label class="rf">Crossfall normal ${sel('cfg.mode', c.mode, [['crown', 'Punggung (dua arah)'], ['left', 'Satu arah — miring ke kiri'], ['right', 'Satu arah — miring ke kanan']])}</label>
        <label class="rf" title="Tikungan / belokan kecil diganti garis lurus selama jalan baru tetap dekat garis asli — lebih mudah dibuat di lapangan">Luruskan lekukan kecil ${sel('cfg.straighten', c.straighten, [['off', 'Tidak (ikuti garis)'], ['low', 'Sedikit (< 8°, geser ≤ ¼ lebar)'], ['mid', 'Sedang (< 15°, geser ≤ ½ lebar)'], ['high', 'Kuat (< 30°, geser ≤ 1 lebar jalan)']])}</label>
        <label class="rf" title="Di tebing curam (lereng samping ≥ batas full bench) tepi jalan yang masih di atas tanah digeser masuk ke bukit sampai tepi luarnya di tanah asli. Geseran dihaluskan dan alinemen dirapikan ulang dengan jari-jari minimum; ujung tetap. 0 = tidak">Geser ke arah bukit di tebing curam — maks (m) ${num('cfg.shiftMax', c.shiftMax, 'placeholder="0 = tidak"')}</label>
        <div class="rf">${chk('cfg.superOn', c.superOn, 'Superelevasi di tikungan')}${chk('cfg.widen', c.widen, 'Pelebaran di tikungan')}</div>
      </div>
      ${curvesTab}`,
    prof: `      <div class="rgrid">
        <label class="rf">Profil ${sel('cfg.profMode', c.profMode, [['string', 'Ikut Z garis (+ lengkung vertikal)'], ['optimal', 'Optimal — galian / timbunan minimum'], ['balance', 'Optimal seimbang (cut = fill)'], ['ground', 'Ikut tanah asli (selisih di as minimum)'], ['nofill', 'Tanpa timbunan (galian penuh)'], ['cutfirst', 'Utamakan tanah asli — timbunan hanya dari galian jalan'], ['grade', 'Grade tetap']])}</label>
        ${c.profMode === 'grade' ? `<label class="rf">Grade (%) — negatif turun ${num('cfg.grade', c.grade)}</label>` : ''}
        <label class="rf">Z awal (kosong = dari garis) ${num('cfg.zs', c.zs)}</label>
        ${c.profMode !== 'grade' && c.profMode !== 'nofill' ? `<label class="rf" title="Menghapus naik-turun pendek pada profil; ujung tetap, grade tidak melebihi batas. Dengan profil halus, jenjang datar di jalan lurus ikut lurus. 0 = tidak">Haluskan naik-turun — panjang (m) ${num('cfg.profSmooth', c.profSmooth, 'placeholder="0 = tidak"')}</label>` : ''}
        ${c.profMode !== 'grade' && c.profMode !== 'nofill' ? `<div class="rf">${chk('cfg.profK', c.profK !== false, 'Lengkung vertikal wajib memenuhi K (tanpa gelombang)', 'Setiap lengkung vertikal dibuat sepanjang K × perubahan grade (jarak pandang henti). PVI yang terlalu rapat digabung di perpotongan tangennya, jadi profil tidak naik-turun pendek. Mati = cara lama (lengkung dipendekkan agar muat).')}</div>` : ''}
        ${c.profMode === 'cutfirst' ? `<label class="rf" title="Lereng samping lebih curam dari ini: tepi jalan di sisi turun harus di tanah asli (full bench), bukan timbunan. Praktik umum 50–60 %">Full bench bila lereng samping ≥ (%) ${num('cfg.fbSlope', c.fbSlope)}</label><label class="rf" title="Timbunan hanya diambil dari galian jalan, terdekat dulu, sampai jarak ini">Jarak angkut galian → timbunan maks (m) ${num('cfg.haulMax', c.haulMax)}</label>` : ''}
        ${['optimal', 'balance', 'ground', 'nofill', 'cutfirst'].includes(c.profMode) ? `<label class="rf">Z akhir ${sel('cfg.zeMode', c.zeMode, [['string', 'Tetap = Z ujung garis'], ['free', 'Bebas (dioptimalkan)']])}</label>` : ''}
        <label class="rf">Faktor kembang (swell) ${num('cfg.swell', c.swell)}</label>
      </div>`,
    sec: `      <div class="rgrid">
        <label class="rf">Tanggul pengaman ${sel('cfg.bund', c.bund, [['fill', 'Di sisi timbunan (tepi jurang)'], ['both', 'Kedua sisi'], ['none', 'Tidak ada']])}</label>
        ${c.bund !== 'none' ? (() => { const g = bundOf(c, P); return `<label class="rf" title="Lebar puncak tanggul; 0 = tanggul segitiga (cara lama)">Lebar atas tanggul (m) ${num('cfg.bundTop', c.bundTop)}</label><label class="rf" title="Lebar kaki tanggul (dasar). Kosong = dihitung dari kemiringan sisi">Lebar bawah tanggul (m) ${num('cfg.bundBase', c.bundBase, 'placeholder="dari kemiringan"')}</label><label class="rf" title="Sudut sisi tanggul terhadap bidang datar (dipakai bila lebar bawah kosong). 33.7° = 1 : 1.5">Kemiringan sisi tanggul (°) ${num('cfg.bundA', c.bundA)}</label>
        <div class="rf small ${g.bad ? 'rwarn' : 'muted'}">${g.bad ? '<span>⚠ Lebar bawah harus lebih besar dari lebar atas — dipakai kemiringan.</span> ' : ''}<span>Tanggul: tinggi ${fmt(g.H, 2)} m • atas ${fmt(g.top, 2)} m • bawah ${fmt(g.base, 2)} m • sisi ${fmt(g.a, 1)}° (1 : ${fmt(g.m, 2)})</span></div>`; })() : ''}
        <label class="rf">Parit ${sel('cfg.ditch', c.ditch, [['cut', 'Di sisi galian'], ['none', 'Tidak ada']])}</label>
        ${c.ditch === 'cut' ? `<label class="rf">Kedalaman parit (m) ${num('cfg.ditchD', c.ditchD)}</label><label class="rf" title="Lebar bukaan parit di permukaan jalan">Lebar atas parit (m) ${num('cfg.ditchW', c.ditchW)}</label><label class="rf" title="Lebar dasar parit (trapesium); 0 = bentuk V">Lebar dasar parit (m) ${num('cfg.ditchB', c.ditchB)}</label>` : ''}
      </div>
      <div class="rcond"><b>Lapisan perkerasan</b> <span class="muted small">(jalan terbatu — dari atas ke bawah)</span>
        ${(c.pave || []).length ? `<table class="rtab"><tr><th>#</th><th>Nama lapisan</th><th>Tebal padat (m)</th><th title="Volume lepas = volume padat × faktor">Faktor lepas</th><th></th></tr>${c.pave.map((q, i) => `<tr><td>${i + 1}</td><td><input type="text" data-pave="${i}:name" value="${esc(q.name || '')}" data-noi18n></td><td><input type="number" step="any" data-pave="${i}:t" value="${q.t}"></td><td><input type="number" step="any" data-pave="${i}:f" value="${q.f}"></td><td><button class="ib" data-pdel="${i}" title="Hapus lapisan">✕</button></td></tr>`).join('')}</table>` : ''}
        <button class="chip" data-padd="1">+ Lapisan</button> <span class="muted small">${(c.pave || []).length ? `tebal total ${fmt((c.pave || []).reduce((a, q) => a + (+q.t || 0), 0), 2)} m — galian / timbunan badan jalan sampai dasar perkerasan` : 'kosong = desain langsung di permukaan jadi'}</span></div>`,
    slp: `      <div class="rauto ${c.autoFix ? 'on' : ''}">${chk('cfg.autoFix', c.autoFix, '<b>Izinkan perbaikan otomatis</b> (mengubah lereng dari parameter Anda)', 'Bila lereng timbunan tidak bertemu tanah: lereng menerus tanpa berm, lalu dinding penahan / timbunan batu. Mati = parameter Anda dipakai persis; masalah hanya ditandai.')}
        ${c.autoFix ? `<div class="rgrid"><label class="rf" title="Timbunan lebih tinggi dari ini diganti lereng tanpa berm / dinding penahan. 0 = tanpa batas">Tinggi timbunan maks (m) ${num('cfg.fillMaxH', c.fillMaxH)}</label>
        <label class="rf" title="Sudut dinding penahan / timbunan batu sampai tanah. 0 = tidak ada dinding">Sudut dinding penahan (°) ${num('cfg.wallA', c.wallA)}</label></div>` : '<span class="muted small">Mati: parameter lereng Anda dipakai persis — lereng yang tidak bertemu tanah hanya ditandai.</span>'}</div>
      <div class="rgrid rbmode">
        <label class="rf">Elevasi jenjang ${sel('cfg.benchMode', c.benchMode, [['rel', 'Ikut elevasi jalan (ΔZ tetap dari tepi jalan)'], ['abs', 'Elevasi tetap — jenjang datar (ref + n × interval)']])}</label>
        ${c.benchMode === 'abs' ? `<label class="rf">Elevasi acuan (m) ${num('cfg.benchRef', c.benchRef)}</label>
        <label class="rf">Interval elevasi galian (m) ${num('cfg.benchHc', c.benchHc)}</label><label class="rf">Interval elevasi timbunan (m) ${num('cfg.benchHf', c.benchHf)}</label>
        <label class="rf" title="Berm pertama mulai dari lebar 0 di tepi jalan dan mencapai lebar penuh saat lereng pertama setinggi nilai ini. Kosong = ½ interval, 0 = tanpa peralihan">Peralihan berm — tinggi (m) ${num('cfg.benchTaper', c.benchTaper, 'placeholder="½ interval"')}</label>
        ${c.benchTaper !== '' && c.benchTaper != null && +c.benchTaper === 0 ? `<label class="rf" title="Sisa tinggi ke elevasi jenjang terdekat yang lebih kecil dari ini dilewati: lereng pertama langsung ke elevasi berikutnya">Tinggi min lereng pertama (m) ${num('cfg.benchMinH', c.benchMinH)}</label>` : ''}` : ''}
      </div>
      ${absSkewNote(R, c)}
      <div class="rgrid"><label class="rf">Jarak cari daylight maks (m) ${num('cfg.maxD', c.maxD)}</label></div>
      <div class="rrec"><button class="btn" data-a="slopeRec">Rekomendasi lereng…</button><span class="muted small">sudut batter, tinggi jenjang & lebar berm ideal dari material dan FK target — dihitung sebelum generate</span></div>
      <div class="rsides"><div class="rside"><b>Lereng GALIAN</b> ${chk('cfg.cutBench', c.cutBench, 'berjenjang')}${c.cutBench ? rowsTab('cut', c.cutRows, c.benchMode === 'abs') : `<label class="rf">Sudut (°) ${num('cfg.cutA', c.cutA)}</label>`}</div>
      <div class="rside"><b>Lereng TIMBUNAN</b> ${chk('cfg.fillBench', c.fillBench, 'berjenjang')}${c.fillBench ? rowsTab('fill', c.fillRows, c.benchMode === 'abs') : `<label class="rf">Sudut (°) ${num('cfg.fillA', c.fillA)}</label>`}</div></div>
      <div class="rcond">${chk('cfg.depOn', c.depOn, '<b>Lereng bersyarat kedalaman</b> (galian dangkal / timbunan rendah)', 'Seperti Conditional Cut/Fill di Civil 3D: bila lereng tunggal sudut ini sudah bertemu tanah dalam tinggi tersebut, dipakai lereng tunggal (tanpa jenjang). Lebih dalam = templat biasa.')}
        ${c.depOn ? `<div class="rgrid"><label class="rf" title="Kosong / 0 = tidak dipakai">Galian dangkal ≤ (m) ${num('cfg.depCutD', c.depCutD)}</label><label class="rf">… pakai sudut (°) ${num('cfg.depCutA', c.depCutA)}</label>
        <label class="rf" title="Kosong / 0 = tidak dipakai">Timbunan rendah ≤ (m) ${num('cfg.depFillD', c.depFillD)}</label><label class="rf" title="4 : 1 = 14°, 3 : 1 = 18.4°, 2 : 1 = 26.6°">… pakai sudut (°) ${num('cfg.depFillA', c.depFillA)}</label></div>
        <span class="muted small">Contoh: timbunan ≤ 1.5 m pakai 4 : 1 (14°) agar landai dan aman; galian ≤ 3 m tanpa jenjang.</span>` : ''}</div>
      <div class="rcond"><label class="rf" title="Permukaan atas batuan (DTM terpisah). Di bawahnya lereng galian memakai muka batuan; di atasnya lereng galian biasa (tanah)">DTM batuan ${sel('cfg.rockDtm', c.rockDtm, [['', '— tidak ada (semua tanah) —'], ...ds.filter(d => String(d.id) !== String(curDTM()?.id)).map(d => [d.id, d.name])])}</label>
        ${c.rockDtm !== '' && c.rockDtm != null ? (c.benchMode === 'abs' ? '<div class="small rwarn">⚠ DTM batuan tidak dipakai pada jenjang elevasi tetap — pilih "Ikut elevasi jalan".</div>' : `<div><b>Muka BATUAN</b> (di bawah permukaan batuan)</div>${rowsTab('rock', c.rockRows, false)}
        <label class="rf" title="Berm di garis batas batuan–tanah; 0 = langsung berganti sudut">Berm di batas batuan (m) ${num('cfg.rockWC', c.rockWC)}</label>
        <span class="muted small">Di atas batas batuan dipakai lereng GALIAN di atas (tanah) mulai jenjang pertama. Volume galian batuan dilaporkan terpisah.</span>`) : ''}</div>`,
    rv: `      <div class="rgrid">
        <label class="rf" title="Kepmen ESDM 1827: kelandaian jalan tambang ≤ 12 %">Batas kelandaian regulasi (%) ${num('rv.gLaw', c.rv.gLaw)}</label>
        <label class="rf" title="Batas internal perusahaan, umumnya 8–10 %">Batas kelandaian perusahaan (%) ${num('rv.gCo', c.rv.gCo)}</label>
        <label class="rf">Landai menerus: kelandaian > (%) ${num('rv.gLong', c.rv.gLong)}</label>
        <label class="rf">… sepanjang ≥ (m) ${num('rv.lLong', c.rv.lLong)}</label>
        <label class="rf">Crossfall min (%) ${num('rv.cfMin', c.rv.cfMin)}</label>
        <label class="rf">Crossfall maks (%) ${num('rv.cfMax', c.rv.cfMax)}</label>
        <label class="rf">Superelevasi maks (%) ${num('rv.eMax', c.rv.eMax)}</label>
        <label class="rf">Tinggi galian ditandai (m) ${num('rv.cutH', c.rv.cutH)}</label>
        <label class="rf" title="Ruang tambahan antar kaki tikungan balik untuk berm penangkap runtuhan">Berm penangkap antar kaki (m) ${num('rv.legGap', c.rv.legGap)}</label>
      </div>
      <p class="muted small">R min, lebar, tanggul dinilai terhadap nilai otomatis kendaraan rencana (bukan isian manual). Tinjauan tidak mengubah desain.</p>`,
    ew: `      <div class="rgrid">
        <label class="rf" title="Tanpa alat angkut: material hanya didorong dozer (imbang di tempat). Dengan alat angkut: mass haul, buangan ke disposal / borrow">Alat angkut material ${sel('ew.haul', E.haul, [['none', 'Tidak ada — dozer saja (timbun ke lokasi terdekat)'], ['truck', 'Ada — truk / ADT (mass haul)']])}</label>
        <label class="rf" title="Jarak dorong dozer ekonomis ±17–90 m tergantung kelandaian; dorong ke bawah">Jarak dorong dozer maks (m) ${num('ew.push', E.push)}</label>
        <label class="rf" title="Sudut geser dalam material timbunan: tanah lepas ±30–35°, batuan dipadatkan ±38–45°">Sudut geser dalam φ timbunan (°) ${num('ew.phi', E.phi)}</label>
        <label class="rf">Kondisi air ${sel('ew.water', E.water, [['dry', 'Kering / terdrainase'], ['sat', 'Jenuh — rembesan sejajar lereng']])}</label>
        <label class="rf" title="FK minimum lereng tunggal (batter)">FK min lereng tunggal ${num('ew.fsSingle', E.fsSingle)}</label>
        <label class="rf" title="FK minimum lereng keseluruhan, alas timbunan dan tempat buang">FK min keseluruhan / alas ${num('ew.fsMin', E.fsMin)}</label>
        <label class="rf" title="Kemiringan tanah melintang: di bawah ini galian-timbunan seimbang">Batas lereng samping seimbang (%) ${num('ew.clsBal', E.clsBal)}</label>
        <label class="rf" title="Di atas ini: galian penuh + sisa galian wajib diangkut (end-haul)">Batas wajib angkut (%) ${num('ew.clsBench', E.clsBench)}</label>
        <label class="rf" title="Tanah asli di bawah timbunan lebih curam dari ini → undakan kunci (benching / keyway)">Undakan kunci bila tanah > (%) ${num('ew.keySlope', E.keySlope)}</label>
        <label class="rf" title="Galian bank → timbunan padat. Kosong = sama dengan faktor kembang profil">Faktor galian → timbunan ${num('ew.factor', E.factor, 'placeholder="= swell"')}</label>
        <label class="rf" title="Lereng galian lebih tinggi dari ini perlu kajian geoteknik">Tinggi galian perlu kajian (m) ${num('ew.cutHmax', E.cutHmax)}</label>
      </div>
      <p class="muted small">Analisa tidak mengubah desain. Stabilitas = penyaringan lereng tak hingga (FK = k·tan φ / tan β, tanpa kohesi), bukan pengganti kajian geoteknik.</p>`,
    out: `      <div class="rgrid">
        <label class="rf">Simpan ke ${sel('out.layer', RW.out.layer, [['new', 'Layer baru'], ['active', 'Layer aktif']])}</label>
        ${RW.out.layer === 'new' ? `<label class="rf">Nama layer <input type="text" data-k="out.name" value="${esc(RW.out.name)}"></label>` : ''}
      </div>
      <div class="rgrid r4">${[['cl', 'As'], ['eop', 'Tepi'], ['bund', 'Tanggul'], ['ditch', 'Parit'], ['crest', 'Crest'], ['toe', 'Toe'], ['day', 'Daylight']].map(([k, l]) => `<label class="rf">No. string ${l} ${num('sn.' + k, RW.out.sn[k])}</label>`).join('')}</div>
      ${chk('out.dtm', RW.out.dtm, 'Buat DTM desain (badan jalan + lereng saja)')}
      ${chk('out.final', RW.out.final, 'Buat DTM akhir (topo + desain digabung, tanpa lubang)')}
      ${chk('out.zones', RW.out.zones, 'Buat string zona tidak sesuai + titik tempat buang (layer analisa terpisah)')}`
  };
  const BTN = {
    rvreport: `<button class="btn" data-a="rvreport" ${R && R.rv ? '' : 'disabled'}>Tinjauan desain…</button>`,
    ewreport: `<button class="btn" data-a="ewreport" ${R && R.ew ? '' : 'disabled'}>Analisa earthwork…</button>`,
    report: `<button class="btn" data-a="report" ${R ? '' : 'disabled'}>Laporan & penampang…</button>`,
    grade: `<button class="btn" data-a="grade" ${R ? '' : 'disabled'}>Laporan grade…</button>`,
    apply: `<button class="btn primary" data-a="apply" ${R ? '' : 'disabled'}>Buat jalan</button>`
  };
  const head = `<div class="sphead"><b>Desain jalan</b><span class="muted small">ROAD</span><span class="grow"></span><button class="chip rview" data-a="view" title="${allView ? 'Isi desain satu langkah sekali' : 'Semua bagian dalam satu daftar panjang (cara lama)'}">${allView ? 'Per langkah' : 'Semua bagian'}</button><button class="spx ib" data-a="close" title="Tutup (Esc)">✕</button></div>`;
  const box = (id) => `<details data-sec="${id}" ${openSec[id] ? 'open' : ''}><summary>${SEC_T[id]}</summary>${SEC[id]}</details>`;
  let html;
  if (allView) html = `<div class="rbody">${SEC.src}${Object.keys(SEC_T).map(box).join('')}${summary}<div class="rbtns">${BTN.rvreport}${BTN.ewreport}${BTN.report}${BTN.grade}${BTN.apply}</div></div>`;
  else {
    const st = STEPS[step], last = STEPS.length - 1, is = R ? R.C.issues : [], mine = (x) => is.filter(q => (x.is || []).includes(q.kind));
    const nav = STEPS.map((x, i) => { const n = mine(x).length + (i === 0 && !it ? 1 : 0); return `<button class="rstep${i === step ? ' on' : ''}${n ? ' warn' : ''}" data-step="${i}" title="${x.t}" ${i === step ? 'aria-current="step"' : ''}><b>${i + 1}</b><span>${x.n}</span></button>`; }).join('');
    const own = mine(st), notes = own.length ? `<ul class="rissues rstepis">${own.slice(0, 5).map(x => `<li>⚠ ${esc(x.msg)}</li>`).join('')}${own.length > 5 ? `<li class="muted">… ${own.length - 5} lainnya (lihat laporan)</li>` : ''}</ul>` : '';
    const body = (step === 0 ? SEC.src : '') + st.sec.map(id => `<div class="rstepbox" data-sec="${id}">${st.sec.length > 1 || step === 0 ? `<h4>${SEC_T[id]}</h4>` : ''}${SEC[id]}</div>`).join('') + notes
      + (step >= last - 1 ? summary : '') + (step === last - 1 ? `<div class="rbtns">${BTN.rvreport}${BTN.ewreport}</div>` : step === last ? `<div class="rbtns">${BTN.report}${BTN.grade}</div>` : '');
    const short = R ? `<span><b>${fmt(R.AL.length, 0)} m</b> • galian <b>${fmt(R.C.cut, 0)} m³</b> • timbunan <b>${fmt(R.C.fill, 0)} m³</b> • grade <b>${fmt(Math.abs(R.C.gradeMax), 1)}&nbsp;%</b></span>${is.length ? `<button class="chip rwarnb" data-step="${last - 1}" title="Lihat di langkah Periksa">⚠ <b>${is.length}</b> masalah</button>` : '<span class="rok">✓</span>'}` : `<span class="rerr">${esc(RW.err)}</span>`;
    html = `<div class="rsteps">${nav}</div><div class="rbody"><div class="rstept">${step + 1}. ${st.t}</div>${body}</div>
      <div class="rfoot"><div class="rshort">${short}</div><div class="rnav"><button class="btn" data-step="${step - 1}" ${step ? '' : 'disabled'}>‹ Kembali</button>${step < last ? `<button class="btn primary" data-step="${step + 1}">Lanjut: ${STEPS[step + 1].n} ›</button>` : BTN.apply}</div></div>`;
  }
  el.classList.toggle('steps', !allView);
  el.innerHTML = head + html;
  const bd = el.querySelector('.rbody'); if (bd) bd.scrollTop = sc;
  if (foc) { const i = el.querySelector(`[data-k="${foc}"],[data-row="${foc}"]`); if (i) { i.focus(); try { const n = String(i.value).length; i.setSelectionRange?.(n, n); } catch { } } }
  fitPanel(el);
  emit('design-preview');
}
function fitPanel(el) { const r = el.getBoundingClientRect(); el.style.maxHeight = Math.max(180, innerHeight - Math.max(0, r.top) - 8) + 'px'; }
function setPath(k, v) {
  const [a, b] = k.split('.');
  if (a === 'inp') RW.inp[b] = (b === 'speed' || b === 'lanes') ? +v : v;
  else if (a === 'veh') RW.inp.veh = { ...RW.inp.veh, [b]: +v };
  else if (a === 'man') { if (v === '' || v == null) delete RW.man[b]; else RW.man[b] = +v; }
  else if (a === 'cfg') RW.cfg[b] = v;
  else if (a === 'rv') RW.cfg.rv[b] = v === '' ? RV.RV_DEF[b] : +v;
  else if (a === 'ew') RW.cfg.ew[b] = (b === 'haul' || b === 'water') ? v : v === '' ? (b === 'factor' ? '' : EW.EW_DEF[b]) : +v;
  else if (a === 'out') RW.out[b] = v;
  else if (a === 'sn') RW.out.sn[b] = +v;
  else if (a === 'follow') RW.follow = v; else if (a === 'preview') RW.preview = v;
  save();
}
function val(t) { if (t.type === 'checkbox') return t.checked; if (t.type === 'number') { if (t.value === '') return ''; const v = parseFloat(t.value); return isFinite(v) ? v : null; } return t.value; }
function onChange(e) {
  const t = e.target;
  if (t.dataset.pave) { const [i, f] = t.dataset.pave.split(':'), q = RW.cfg.pave[+i]; if (!q) return; if (f === 'name') q.name = t.value; else { const v = parseFloat(t.value); if (!isFinite(v)) return; q[f] = v; } save(); render(); return; }
  if (t.dataset.row) { const [key, i, f] = t.dataset.row.split(':'); const v = parseFloat(t.value); if (!isFinite(v)) return; RW.cfg[key + 'Rows'][+i][f] = v; save(); render(); return; }
  const k = t.dataset.k; if (!k) return; const v = val(t); if (v === null) return;
  if (k === 'inp.vehicle' && v === 'custom' && !Object.keys(RW.inp.veh || {}).length) { const p = RE.VEHICLES.find(x => x.id === RW.inp.vehicle) || RE.VEHICLES[0]; RW.inp.veh = { width: p.width, wb: p.wb, turnR: p.turnR, tyre: p.tyre }; }
  if (k === 'cfg.autoFix' && v === true) { t.checked = false; askAutoFix().then(ok => { if (ok) { setPath(k, true); render(); } }); return; }
  setPath(k, v); render();
}
function onInput(e) { const t = e.target; if (t.dataset.k === 'out.name') { RW.out.name = t.value; save(); } }
async function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.reset) { delete RW.man[b.dataset.reset]; save(); render(); return; }
  if (b.dataset.add) { const k = b.dataset.add + 'Rows'; const last = RW.cfg[k][RW.cfg[k].length - 1]; RW.cfg[k].push({ ...last }); save(); render(); return; }
  if (b.dataset.padd) { const L = RW.cfg.pave || (RW.cfg.pave = []); L.push(L.length ? { name: 'Lapisan ' + (L.length + 1), t: 0.2, f: 1.3 } : { name: 'Lapisan aus (sirtu)', t: 0.3, f: 1.25 }); save(); render(); return; }
  if (b.dataset.pdel != null && b.dataset.pdel !== '') { RW.cfg.pave.splice(+b.dataset.pdel, 1); save(); render(); return; }
  if (b.dataset.del) { const [key, i] = b.dataset.del.split(':'); RW.cfg[key + 'Rows'].splice(+i, 1); save(); render(); return; }
  if (b.dataset.step) { setStep(+b.dataset.step); return; }
  const a = b.dataset.a;
  if (a === 'close') close();
  else if (a === 'view') { allView = !allView; try { localStorage.setItem(VIEW_KEY, allView ? 'all' : 'step'); } catch { } render(); const q = document.querySelector('#roadPanel .rbody'); if (q) q.scrollTop = 0; }
  else if (a === 'usesel') { RW.src = null; takeSelection(); render(); }
  else if (a === 'apply') { if (await gateApply()) apply(); }
  else if (a === 'report') report();
  else if (a === 'grade') gradeReport();
  else if (a === 'ewreport') ewReport();
  else if (a === 'slopeRec') slopeRec();
  else if (a === 'smooth150') { RW.cfg.profSmooth = 150; showSec('prof'); save(); render(); }
  else if (a === 'benchrel') { RW.cfg.benchMode = 'rel'; showSec('slp'); save(); render(); toast('Elevasi jenjang: Ikut elevasi jalan — garis jenjang sejajar jalan', 'ok'); }
  else if (a === 'rvreport') rvReport();
  else if (a === 'route') routeTool();
}

// ---------- pratinjau di peta ----------
const COL = (code) => { const c = code.replace(/_(L|R)$/, ''); return c === 'CL' ? ['#38bdf8', 1.6, [7, 5]] : c === 'EOP' ? ['#60a5fa', 2.2] : /^BUND/.test(c) ? ['#f59e0b', 1.6] : /^DITCH/.test(c) ? ['#14b8a6', 1.4] : /^CREST/.test(c) ? ['#f97316', 1.6] : /^TOE/.test(c) ? ['#22c55e', 1.6] : c === 'DAY' ? ['#eab308', 1.8] : ['#a3a3a3', 1]; };
export const RZONE = {
  grade12: { col: '#f43f5e', sn: 81 }, gradeco: { col: '#fb923c', sn: 82 }, gradelong: { col: '#facc15', sn: 83 }, radius: { col: '#e11d48', sn: 84 },
  lebarkt: { col: '#22d3ee', sn: 85 }, kaki: { col: '#dc2626', sn: 86 }, pandang: { col: '#2dd4bf', sn: 87 }, galian: { col: '#a3a3a3', sn: 88 }, punggung: { col: '#78716c', sn: 89 }
};
export const ZONE = {
  gantung: { col: '#ef4444', sn: 91 }, fk1: { col: '#f97316', sn: 92 }, fk2: { col: '#fbbf24', sn: 93 }, angkut: { col: '#e879f9', sn: 94 },
  buang: { col: '#a78bfa', sn: 95 }, kurang: { col: '#38bdf8', sn: 96 }, dinding: { col: '#94a3b8', sn: 97 }, tanpasumber: { col: '#0ea5e9', sn: 99 }
};
export function drawPreview(ctx, v) {
  if (!RW.open || !RW.preview || !RW.res) return;
  const R = RW.res;
  const line = (P, col, w, dash) => { if (!P || P.length < 2) return; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); P.forEach((p, i) => { const q = v.project(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); };
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const f of R.C.feats) { const [c, w, d] = COL(f.code); line(f.pts, c, w, d); }
  // tikungan di bawah R min & masalah
  for (const cv of R.AL.curves) if (cv.below && !cv.switchback) { const P = []; for (let s = cv.s0; s <= cv.s1; s += Math.max(0.5, (cv.s1 - cv.s0) / 20)) { const a = RE.alignAt(R.AL, s); P.push([a.x, a.y, R.prof(s)]); } line(P, '#ef4444', 5); }
  ctx.setLineDash([]);
  // zona tidak sesuai hasil analisa earthwork: pita berwarna sepanjang as (urutan: paling berat digambar terakhir)
  if (R.ew) {
    ctx.globalAlpha = 0.55;
    for (const kd of ['dinding', 'kurang', 'buang', 'angkut', 'fk2', 'fk1', 'gantung']) { const z = R.ew.zones.find(q => q.kind === kd); if (!z) continue; const u = (Object.keys(ZONE).indexOf(kd) - 3) * 3; for (const run of z.runs) { const P = []; for (let i = Math.max(0, run.i0 - (run.i0 === run.i1 ? 1 : 0)); i <= Math.min(R.C.stations.length - 1, run.i1 + (run.i0 === run.i1 ? 1 : 0)); i++) { const q = R.C.stations[i]; P.push([q.x - q.sec.nx * u, q.y - q.sec.ny * u, q.z]); } line(P, ZONE[kd].col, kd === 'gantung' || kd === 'fk1' ? 7 : 5); } }
    if (R.rv) { const KO = Object.keys(RZONE); for (const z of R.rv.zones) { const u = -(KO.indexOf(z.kind) + 2) * 3; for (const run of z.runs) { const P = []; for (let i = Math.max(0, run.i0 - (run.i0 === run.i1 ? 1 : 0)); i <= Math.min(R.C.stations.length - 1, run.i1 + (run.i0 === run.i1 ? 1 : 0)); i++) { const q = R.C.stations[i]; P.push([q.x - q.sec.nx * u, q.y - q.sec.ny * u, q.z]); } ctx.setLineDash([8, 4]); line(P, RZONE[z.kind]?.col || '#f43f5e', z.level === 'error' ? 6 : 4); ctx.setLineDash([]); } } }
    ctx.globalAlpha = 0.9; ctx.fillStyle = '#a78bfa';
    R.ew.local.site.forEach((q, i) => { if (!q || q.d > R.ew.opt.push + 1e-6 || R.ew.local.rem[i] <= 0.5 || i % 3) return; const p = v.project([q.x, q.y, q.z]); ctx.beginPath(); ctx.rect(p[0] - 2, p[1] - 2, 4, 4); ctx.fill(); });
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------- laporan grade jalan (ke tata letak) ----------
export function gradeReport() { const R = RW.res || (RW.open || srcOk() ? compute() : null); if (!R) { toast(RW.err || 'Buka Desain jalan dan pilih garis as dulu', 'warn'); return; } return gradeReportUI(R); }
// ---------- laporan & penampang ----------
export async function report() {
  const R = RW.res || compute(); if (!R) { toast(RW.err || 'Belum ada desain', 'warn'); return; }
  const C = R.C, st = C.stations, P = R.P;
  const el = document.createElement('div'); el.className = 'road-report';
  let k = Math.min(RW.sta || 0, st.length - 1);
  // A + E: tanda stasiun (PC/PT, PVC/PVT, puncak/lembah, peralihan G↔T) & stasiun bermasalah untuk navigasi
  const MK = RE.stationMarks(C, R.AL, R.prof), PR = RE.problemRuns(C, [R.rv && R.rv.zones, R.ew && R.ew.zones]);
  const MKN = { HP: 'PUNCAK', LP: 'LEMBAH', GT: 'G↔T' }, mkName = (m) => MKN[m] || m;
  const byGrp = (g) => MK.map((m, i) => m.some(x => RE.MARK_INFO[x].grp === g) ? i : -1).filter(i => i >= 0);
  const FL = { all: null, prob: [...new Set(PR.map(p => p.i))].sort((a, b) => a - b), v: byGrp('v'), h: byGrp('h'), t: byGrp('t') };
  let filt = RW.staFilt && FL[RW.staFilt] && FL[RW.staFilt].length ? RW.staFilt : 'all';
  const probAt = (i) => PR.filter(p => i >= p.i0 && i <= p.i1);
  const svgSec = (i) => {
    const s = st[i], L = s.sec.line, w = 640, h = 240;
    const nx = s.sec.nx, ny = s.sec.ny;
    const u0 = L[0].u - 5, u1 = L[L.length - 1].u + 5;
    const gpts = []; for (let u = u0; u <= u1; u += (u1 - u0) / 160) { const z = R.zAt(s.x - nx * u, s.y - ny * u); if (z != null) gpts.push([u, z]); }
    const rpts = []; if (s.sec.rz) for (let u = u0; u <= u1; u += (u1 - u0) / 160) { const z = s.sec.rz(u); if (z != null) rpts.push([u, z]); }
    const eo = L.filter(p => p.code === 'EOP'), spts = s.sec.sub > 0 && eo.length > 1 ? L.filter(p => p.u >= eo[0].u - 1e-9 && p.u <= eo[eo.length - 1].u + 1e-9).map(p => [p.u, p.z - s.sec.sub]) : [];
    const zs = [...L.map(p => p.z), ...gpts.map(p => p[1]), ...rpts.map(p => p[1])]; let z0 = Math.min(...zs), z1 = Math.max(...zs); const pad = (z1 - z0) * 0.15 + 1; z0 -= pad; z1 += pad;
    const sx = (w - 40) / (u1 - u0), sy = (h - 30) / (z1 - z0), sc = Math.min(sx, sy * 4);
    const X = (u) => 20 + (u - u0) * sx, Y = (z) => h - 15 - (z - z0) * (h - 30) / (z1 - z0);
    void sc;
    const pb = probAt(i), lv = pb.some(p => p.level === 'error') ? '#ef4444' : pb.length ? '#f59e0b' : 'none';
    return `<svg viewBox="0 0 ${w} ${h}" class="rsvg"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="none" stroke="${lv}" stroke-width="2" rx="4"/>
      ${MK[i].length ? `<text x="8" y="14" font-size="10" font-weight="700" fill="#38bdf8">${MK[i].map(m => esc(trS(mkName(m)))).join(' · ')}</text>` : ''}
      <polyline points="${gpts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#a16207" stroke-width="1.6"/>
      ${rpts.length > 1 ? `<polyline points="${rpts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#e11d48" stroke-width="1.3" stroke-dasharray="6 3"/><text x="${X(rpts[0][0]) + 2}" y="${Y(rpts[0][1]) + 11}" font-size="8.5" fill="#e11d48">batuan</text>` : ''}
      ${spts.length > 1 ? `<polyline points="${spts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#a3a3a3" stroke-width="1.2" stroke-dasharray="3 2"/>` : ''}
      <polyline points="${L.map(p => `${X(p.u).toFixed(1)},${Y(p.z).toFixed(1)}`).join(' ')}" fill="none" stroke="#38bdf8" stroke-width="2"/>
      ${L.filter(p => /CREST|TOE|DAY|EOP|BUNDT?$|DITCH$/.test(p.code)).map(p => `<circle cx="${X(p.u).toFixed(1)}" cy="${Y(p.z).toFixed(1)}" r="2.6" fill="${COL(p.code)[0]}"/>`).join('')}
      <line x1="${X(0)}" y1="10" x2="${X(0)}" y2="${h - 12}" stroke="#64748b" stroke-dasharray="3 3"/>
      <text x="${w - 8}" y="14" text-anchor="end" font-size="9" fill="currentColor">Sta ${fmt(s.s, 2)} • Z desain ${fmt(s.z, 2)} • tanah ${fmt(s.zg, 2)} • e ${fmt(s.e * 100, 1)} %</text>
      <text x="8" y="${h - 3}" font-size="8.5" fill="currentColor">${esc([`${trS('galian')} ${fmt(s.sec.cutA, 2)} m²${s.sec.rz ? ` (${trS('batuan')} ${fmt(s.sec.rockA || 0, 2)} m²)` : ''}`, `${trS('timbunan')} ${fmt(s.sec.fillA, 2)} m²`, s.sec.sub > 0 ? `${trS('dasar perkerasan')} −${fmt(s.sec.sub, 2)} m` : '', s.sec.depL || s.sec.depR ? trS('lereng bersyarat kedalaman') : ''].filter(Boolean).join(' • '))} (VE ×${fmt((h - 30) / (z1 - z0) / sx, 1)})</text></svg>`;
  };
  const rows = st.filter((s, i) => i % Math.max(1, Math.ceil(st.length / 400)) === 0).map(s => `<tr><td>${fmt(s.s, 2)}</td><td>${fmt(s.z, 2)}</td><td>${s.zg == null ? '-' : fmt(s.zg, 2)}</td><td>${fmt(s.gL * 100, 1)} / ${fmt(s.gR * 100, 1)}</td><td>${fmt(s.sec.cutA, 2)}</td><td>${fmt(s.sec.fillA, 2)}</td><td>${fmt(s.cumCut, 0)}</td><td>${fmt(s.cumFill, 0)}</td><td>${fmt(s.mass, 0)}</td><td>${s.sec.missL || s.sec.missR ? '⚠' : ''}${s.sec.fbL === 'wall' || s.sec.fbR === 'wall' ? ' dinding' : s.sec.fbL === 'flat' || s.sec.fbR === 'flat' ? ' tanpa berm' : ''}</td></tr>`).join('');
  const draw = () => {
    el.innerHTML = `<div class="rrep-top"><div><b>Panjang</b> ${fmt(R.AL.length, 2)} m • <b>tikungan</b> ${R.AL.curves.length} • <b>galian</b> ${fmt(C.cut, 0)} m³ • <b>timbunan</b> ${fmt(C.fill, 0)} m³ • <b>grade maks</b> ${fmt(Math.abs(C.gradeMax), 2)} %</div>
      <div class="muted small">Kendaraan: ${esc(P.veh.name)} • ${fmt(P.V, 0)} km/jam • lebar ${fmt(P.width, 2)} m • R min ${fmt(P.Rmin, 1)} m • superelevasi maks ${fmt(P.emax, 1)} % • crossfall ${fmt(P.nc, 1)} %</div></div>
      ${C.issues.length ? `<ul class="rissues">${C.issues.map(x => `<li>⚠ ${esc(x.msg)}</li>`).join('')}</ul>` : ''}
      <div class="rrep-sec">
        <div class="rnav"><button class="btn sm" data-nav="first" title="Stasiun pertama">⏮</button><button class="btn sm" data-nav="prev" title="Stasiun sebelumnya (sesuai pilihan Lompat ke)">◀</button>
          <label class="small">Sta <input type="number" step="any" data-stain value="${(+st[k].s).toFixed(2)}" title="Ketik stasiun lalu Enter"></label>
          <button class="btn sm" data-nav="next" title="Stasiun berikutnya (sesuai pilihan Lompat ke)">▶</button><button class="btn sm" data-nav="last" title="Stasiun terakhir">⏭</button>
          <label class="small">Lompat ke <select data-filt>
            <option value="all" ${filt === 'all' ? 'selected' : ''}>Semua stasiun (${st.length})</option>
            <option value="prob" ${filt === 'prob' ? 'selected' : ''} ${FL.prob.length ? '' : 'disabled'}>Stasiun bermasalah (${FL.prob.length})</option>
            <option value="v" ${filt === 'v' ? 'selected' : ''} ${FL.v.length ? '' : 'disabled'}>Lengkung vertikal: PVC / PVT / puncak / lembah (${FL.v.length})</option>
            <option value="h" ${filt === 'h' ? 'selected' : ''} ${FL.h.length ? '' : 'disabled'}>Tikungan: PC / PT (${FL.h.length})</option>
            <option value="t" ${filt === 't' ? 'selected' : ''} ${FL.t.length ? '' : 'disabled'}>Peralihan galian ↔ timbunan (${FL.t.length})</option></select></label>
          <span class="rnavpos muted small"></span></div>
        <input type="range" min="0" max="${st.length - 1}" value="${k}" data-sta class="rsl"><div class="rsecwrap">${svgSec(k)}</div><div class="rmarkinfo small"></div>
        ${PR.length ? `<details class="rprob"><summary>Daftar masalah (${PR.length}) — klik untuk melompat ke penampang terparah</summary><div class="rproblist">${PR.map((p, j) => `<div class="rprow ${p.level === 'error' ? 'rerr' : 'rwarn'}" data-go="${p.i}" data-pj="${j}">${p.level === 'error' ? '✗' : '⚠'} <b>Sta ${fmt(p.s0, 0)}${p.s1 - p.s0 > 0.5 ? '–' + fmt(p.s1, 0) : ''}</b> <span>${esc(trS(p.label))}</span></div>`).join('')}</div></details>` : '<div class="small rok">✓ Tidak ada stasiun bermasalah</div>'}
      </div>
      <div class="rrep-tab"><table class="rtab"><tr><th>Sta</th><th>Z desain</th><th>Z tanah</th><th>Kemiringan L / R (%)</th><th>Luas galian</th><th>Luas timbunan</th><th>Σ galian</th><th>Σ timbunan</th><th>Mass haul</th><th></th></tr>${rows}</table></div>`;
  };
  draw();
  const go = (i) => {
    k = Math.max(0, Math.min(st.length - 1, i)); RW.sta = k;
    el.querySelector('.rsecwrap').innerHTML = svgSec(k); el.querySelector('[data-sta]').value = k; el.querySelector('[data-stain]').value = (+st[k].s).toFixed(2);
    const L = FL[filt], pos = L ? L.indexOf(k) : k;
    el.querySelector('.rnavpos').textContent = L ? (pos >= 0 ? `${pos + 1} / ${L.length}` : `– / ${L.length}`) : `${k + 1} / ${st.length}`;
    const info = [...MK[k].map(m => `<span class="rmark">${esc(RE.MARK_INFO[m].label)}</span>`), ...probAt(k).map(p => `<span class="${p.level === 'error' ? 'rerr' : 'rwarn'}">${p.level === 'error' ? '✗' : '⚠'} ${esc(trS(p.label))}</span>`)];
    el.querySelector('.rmarkinfo').innerHTML = info.join(' ');
    el.querySelectorAll('.rprow').forEach(r => r.classList.toggle('on', +r.dataset.go === k));
  };
  const step = (d) => { const L = FL[filt]; if (!L) return go(k + d); if (!L.length) return; const j = d > 0 ? L.find(i => i > k) : [...L].reverse().find(i => i < k); go(j ?? (d > 0 ? L[0] : L[L.length - 1])); };
  go(k);
  el.addEventListener('input', (e) => { if (e.target.dataset.sta != null) go(+e.target.value); });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.filt != null) { filt = e.target.value; RW.staFilt = filt; const L = FL[filt]; if (L && L.length && !L.includes(k)) step(1); else go(k); }
    else if (e.target.dataset.stain != null) { const v = +e.target.value; let b = 0; st.forEach((s, i) => { if (Math.abs(s.s - v) < Math.abs(st[b].s - v)) b = i; }); go(b); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]'); if (b) { const n = b.dataset.nav; if (n === 'first') go(0); else if (n === 'last') go(st.length - 1); else step(n === 'next' ? 1 : -1); return; }
    const r = e.target.closest('[data-go]'); if (r) go(+r.dataset.go);
  });
  el.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' && e.target.type === 'number') return; if (e.key === 'PageDown') { step(1); e.preventDefault(); } else if (e.key === 'PageUp') { step(-1); e.preventDefault(); } });
  await message('Laporan desain jalan', '', { wide: true, xwide: true, noEnter: true, body: el, buttons: [{ label: 'Tutup', primary: true, value: true }] });
}

// ---------- ANALISA EARTHWORK: ringkasan panel, persetujuan, laporan + alternatif ----------
const LV = { error: ['✗', 'rerr'], warn: ['⚠', 'rwarn'], info: ['ℹ', 'muted'], ok: ['✓', 'rok'] };
function ewSummary(R) {
  const A = R.ew, b = A.bal, L = A.local;
  const st = b.status === 'seimbang' ? '<span class="rok">seimbang</span>' : b.status === 'surplus' ? `<span class="rwarn">sisa galian ${fmt(b.net, 0)} m³</span>` : `<span class="rwarn">kurang timbunan ${fmt(-b.net, 0)} m³</span>`;
  const chips = A.zones.map(z => `<span class="rzone" style="--zc:${ZONE[z.kind]?.col || '#94a3b8'}" title="${esc(z.label)} — sta ${esc(EW.fmtRuns(z.runs, 10))}">${esc(z.label.split(' — ')[0].split(' (')[0])} ${fmt(z.length, 0)} m</span>`).join('');
  return `<div class="rew"><div class="${A.verdict.ok ? 'rok' : 'rerr'}"><b>${A.verdict.ok ? '✓' : '✗'} ${esc(A.verdict.text)}</b></div>
    <div class="small">Material: ${st} (galian ${fmt(b.cut, 0)} m³ × ${fmt(b.factor, 2)} : timbunan ${fmt(b.fillBuild, 0)} m³${b.fillBad > 1 ? `, <span class="rerr">${fmt(b.fillBad, 0)} m³ menggantung</span>` : ''})${A.opt.haul === 'none' ? ` • dozer ≤ ${fmt(A.opt.push, 0)} m: dipakai ${fmt(L.usedSame + L.usedPush, 0)}, buang samping ${fmt(L.waste, 0)}${L.wasteNoSite > 1 ? `, <span class="rerr">tanpa tempat ${fmt(L.wasteNoSite, 0)}</span>` : ''} m³` : ` • angkut rata-rata ±${fmt(b.avgHaul, 0)} m`}</div>
    <div class="small">Lereng samping: seimbang ${fmt(A.classes.bal, 0)} m • galian penuh ${fmt(A.classes.bench, 0)} m • wajib angkut ${fmt(A.classes.haul, 0)} m • FK batter ${fmt(A.fsSingle, 2)} / keseluruhan ${fmt(A.fsOverall, 2)}</div>
    ${A.near ? `<div class="small">Timbunan dari galian jalan (≤ ${fmt(A.opt.haulMax, 0)} m, terdekat dulu): ${fmt(A.near.used, 0)} m³ terpenuhi, angkut rata-rata ±${fmt(A.near.avgD, 0)} m${A.near.borrowTot > 1 ? ` • <span class="rwarn">tanpa sumber ${fmt(A.near.borrowTot, 0)} m³</span>` : ' • <span class="rok">tanpa borrow</span>'}${R.cfAlloc && R.cfAlloc.fb.length ? ` • <span class="rwarn">full bench tidak tercapai di ${R.cfAlloc.fb.length} stasiun (grade terkunci) — geser jalan ke bukit di Alinemen</span>` : ''}</div>` : ''}
    ${chips ? `<div class="rzones">${chips}</div>` : ''}
    ${A.fsSingle < A.opt.fsSingle || A.fsOverall < A.opt.fsMin ? `<div class="small rwarn">⚠ Lereng timbunan di bawah FK target — <button class="chip" data-a="slopeRec">Rekomendasi lereng…</button></div>` : ''}</div>`;
}
async function askAutoFix() {
  const v = await message('Izinkan perbaikan otomatis?', `<p>Bila diizinkan, MineGeo <b>mengubah lereng dari parameter Anda</b> di penampang yang lerengnya tidak bisa bertemu tanah:</p>
    <ol><li>lereng berjenjang → <b>lereng menerus tanpa berm</b> (sudut batter tercuram) bila tingginya ≤ 2 jenjang;</li>
    <li>bila tanah masih lebih curam → <b>dinding penahan / timbunan batu</b> (sudut diatur, default 70°) sampai tanah;</li>
    <li>timbunan lebih tinggi dari <b>tinggi timbunan maks</b> ikut diganti.</li></ol>
    <p>Semua penampang yang diubah ditandai (zona "dinding", laporan, string dinding penahan). Dinding penahan perlu desain struktur tersendiri. Bila tidak diizinkan, parameter Anda dipakai persis dan masalah hanya ditandai.</p>`,
    { buttons: [{ label: 'Batal', value: false }, { label: 'Izinkan', primary: true, value: true }] });
  return v === true;
}
// persetujuan sebelum membuat jalan bila ada masalah / perubahan otomatis
async function gateApply() {
  const R = RW.res || compute(); if (!R || !R.ew) return true;
  const A = R.ew, bad = [...(R.rv ? R.rv.findings.filter(f => f.level === 'error' || f.level === 'warn') : []), ...A.findings.filter(f => f.level === 'error' || f.level === 'warn')];
  const autoN = R.C.stations.filter(s => s.sec.fbL || s.sec.fbR).length;
  if (!bad.length && A.verdict.ok && !autoN && !(R.noFillBad && R.noFillBad.length)) return true;
  // (temuan tinjauan desain + analisa earthwork digabung)
  const v = await message('Periksa sebelum membuat jalan', `${R.rv ? `<div class="${R.rv.verdict.ok ? 'rok' : 'rerr'}"><b>Tinjauan desain: ${esc(R.rv.verdict.text)}</b></div>` : ''}<div class="${A.verdict.ok ? 'rok' : 'rerr'}"><b>${esc(A.verdict.text)}</b></div>
    ${autoN ? `<p class="rwarn">⚠ Perbaikan otomatis mengubah lereng di ${autoN} penampang dari parameter Anda.</p>` : ''}
    ${R.noFillBad && R.noFillBad.length ? `<p class="rwarn">⚠ Profil tanpa timbunan tidak bisa dipenuhi di ${R.noFillBad.length} titik (kelandaian / ujung terkunci) — di sana tetap ada timbunan.</p>` : ''}
    <ul class="rfind">${bad.map(f => `<li class="${LV[f.level][1]}">${LV[f.level][0]} ${esc(f.msg)}</li>`).join('')}</ul>
    <p class="muted small">Zona tidak sesuai akan dibuat sebagai string di layer analisa terpisah${RW.out.zones ? '' : ' (opsi ini sedang mati)'}.</p>`,
    { wide: true, buttons: [{ label: 'Batal', value: 'no' }, { label: 'Lihat analisa…', value: 'view' }, { label: 'Tetap buat jalan (saya setuju)', primary: true, value: 'yes' }] });
  if (v === 'view') { ewReport(); return false; }
  return v === 'yes';
}
// diagram mass haul (Bruckner) + garis seimbang + pita zona
function massSvg(R) {
  const A = R.ew, S = A.S, M = A.bal.M, w = 720, h = 210, n = S.length; if (n < 2) return '';
  const m0 = Math.min(0, ...M, A.bal.balanceLine), m1 = Math.max(0, ...M, A.bal.balanceLine), pad = (m1 - m0) * 0.08 + 1;
  const X = (s) => 50 + (s - S[0]) / Math.max(1e-9, S[n - 1] - S[0]) * (w - 60), Y = (m) => 12 + (m1 + pad - m) / (m1 - m0 + 2 * pad) * (h - 46);
  const step = Math.max(1, Math.floor(n / 500)), pl = []; for (let i = 0; i < n; i += step) pl.push(`${X(S[i]).toFixed(1)},${Y(M[i]).toFixed(1)}`); pl.push(`${X(S[n - 1]).toFixed(1)},${Y(M[n - 1]).toFixed(1)}`);
  const bands = A.zones.map((z, k) => z.runs.map(r => `<rect x="${X(r.s0).toFixed(1)}" y="${h - 30 + (k % 3) * 6}" width="${Math.max(1.5, X(r.s1) - X(r.s0)).toFixed(1)}" height="5" fill="${ZONE[z.kind]?.col || '#94a3b8'}"><title>${esc(z.label)} ${fmt(r.s0, 0)}–${fmt(r.s1, 0)}</title></rect>`).join('')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="rsvg"><line x1="50" x2="${w - 10}" y1="${Y(0)}" y2="${Y(0)}" stroke="#64748b" stroke-width="1"/>
    <line x1="50" x2="${w - 10}" y1="${Y(A.bal.balanceLine)}" y2="${Y(A.bal.balanceLine)}" stroke="#34d399" stroke-dasharray="5 4" stroke-width="1.2"/>
    <polyline points="${pl.join(' ')}" fill="none" stroke="#38bdf8" stroke-width="1.8"/>${bands}
    <text x="6" y="${Y(m1) + 4}" font-size="9" fill="currentColor">${fmt(m1, 0)}</text><text x="6" y="${Y(m0) + 4}" font-size="9" fill="currentColor">${fmt(m0, 0)}</text>
    <text x="${w - 12}" y="${Y(A.bal.balanceLine) - 4}" text-anchor="end" font-size="9" fill="#34d399">garis seimbang</text>
    <text x="50" y="${h - 4}" font-size="9" fill="currentColor">Sta ${fmt(S[0], 0)}</text><text x="${w - 10}" y="${h - 4}" text-anchor="end" font-size="9" fill="currentColor">Sta ${fmt(S[n - 1], 0)} • ordinat = Σ(galian × faktor − timbunan) m³</text></svg>`;
}
const ALTS = [
  { id: 'nofill', name: 'Tanpa timbunan (galian penuh)', ovr: { profMode: 'nofill', autoFix: false }, why: 'profil diturunkan di bawah tanah terendah di zona jalan' },
  { id: 'ground', name: 'Ikut tanah asli', ovr: { profMode: 'ground', autoFix: false }, why: 'profil mengikuti tanah di as (selisih minimum)' },
  { id: 'cutfirst', name: 'Utamakan tanah asli', ovr: { profMode: 'cutfirst', autoFix: false }, why: 'full bench di lereng curam, timbunan hanya dari galian jalan terdekat' },
  { id: 'balance', name: 'Optimal seimbang', ovr: { profMode: 'balance', autoFix: false }, why: 'profil dicari agar galian × faktor ≈ timbunan' },
  { id: 'auto', name: 'Parameter Anda + perbaikan otomatis', ovr: { autoFix: true }, why: 'lereng tanpa berm / dinding penahan di tempat lereng tidak bertemu tanah' }
];
const PROFN = { string: 'Ikut Z garis', optimal: 'Optimal', balance: 'Optimal seimbang', ground: 'Ikut tanah asli', nofill: 'Tanpa timbunan', cutfirst: 'Utamakan tanah asli', grade: 'Grade tetap' };
function altRow(name, change, R, extra = '') {
  if (!R) return `<tr><td>${esc(name)}</td><td>${esc(change)}</td><td colspan="7" class="rerr">tidak bisa dihitung: ${esc(RW.err0 || '')}</td><td>${extra}</td></tr>`;
  const A = R.ew, z = (k) => A.zones.find(q => q.kind === k)?.length || 0, nb = R.noFillBad ? R.noFillBad.length : 0;
  const verdict = nb ? `<span class="rerr">tidak bisa penuh: ${nb} titik melanggar kelandaian</span> — ${esc(A.verdict.text)}` : `<span class="${A.verdict.ok ? 'rok' : 'rerr'}">${esc(A.verdict.text)}</span>`;
  return `<tr><td><b>${esc(name)}</b></td><td class="small">${esc(change)}</td><td>${fmt(A.bal.cut, 0)}</td><td>${fmt(A.bal.fillBuild, 0)}</td><td>${fmt(A.bal.ratio, 2)}</td><td>${fmt(z('gantung'), 0)}</td><td>${fmt(z('fk1'), 0)}</td><td>${fmt(A.local.wasteNoSite, 0)}</td><td class="small">${verdict}</td><td>${extra}</td></tr>`;
}
export async function ewReport() {
  const R = RW.res || compute(); if (!R || !R.ew) { toast(RW.err || 'Belum ada desain', 'warn'); return; }
  const A = R.ew, b = A.bal, L = A.local, o = A.opt;
  const el = document.createElement('div'); el.className = 'road-report ew-report';
  const zoneRows = A.zones.map(z => `<tr><td><span class="rzone" style="--zc:${ZONE[z.kind]?.col}">${esc(z.label)}</span></td><td class="${LV[z.level][1]}">${z.level === 'error' ? 'tidak sesuai' : z.level === 'warn' ? 'perhatian' : 'info'}</td><td>${fmt(z.length, 0)} m</td><td class="small" style="text-align:left">${esc(EW.fmtRuns(z.runs, 40))}</td></tr>`).join('');
  const cur = `${PROFN[RW.cfg.profMode] || RW.cfg.profMode}${RW.cfg.autoFix ? ' + perbaikan otomatis' : ''}`;
  el.innerHTML = `<div class="rew big"><div class="${A.verdict.ok ? 'rok' : 'rerr'}"><b>${A.verdict.ok ? '✓' : '✗'} ${esc(A.verdict.text)}</b></div>
      <div class="muted small">Desain saat ini: profil ${esc(cur)} • ${o.haul === 'none' ? `tanpa alat angkut, dorong dozer ≤ ${fmt(o.push, 0)} m` : 'dengan alat angkut'} • φ ${fmt(o.phi, 0)}° ${o.water === 'sat' ? '(jenuh)' : '(kering)'} • FK min ${fmt(o.fsSingle, 2)} / ${fmt(o.fsMin, 2)} • tempat buang stabil: tanah ≤ ${fmt(A.aSpoil, 1)}°</div></div>
    <div><b>Temuan</b><ul class="rfind">${A.findings.map(f => `<li class="${LV[f.level][1]}">${LV[f.level][0]} ${esc(f.msg)}</li>`).join('')}</ul></div>
    <div class="rgrid2"><table class="rtab"><tr><th>Neraca material</th><th>m³</th></tr>
      <tr><td>Galian (bank)</td><td>${fmt(b.cut, 0)}</td></tr><tr><td>× faktor ${fmt(b.factor, 2)} → setara timbunan</td><td>${fmt(b.cut * b.factor, 0)}</td></tr>
      <tr><td>Timbunan yang bisa dibangun</td><td>${fmt(b.fillBuild, 0)}</td></tr><tr><td>Timbunan menggantung (tidak dihitung)</td><td class="${b.fillBad > 1 ? 'rerr' : ''}">${fmt(b.fillBad, 0)}</td></tr>
      <tr><td><b>Selisih (+ sisa galian / − kurang)</b></td><td><b>${fmt(b.net, 0)}</b></td></tr></table>
    <table class="rtab"><tr><th>${o.haul === 'none' ? `Tanpa alat angkut (dozer ≤ ${fmt(o.push, 0)} m)` : 'Dengan alat angkut'}</th><th>m³</th></tr>
      ${o.haul === 'none' ? `<tr><td>Dipakai di penampang yang sama</td><td>${fmt(L.usedSame, 0)}</td></tr><tr><td>Didorong ke timbunan terdekat</td><td>${fmt(L.usedPush, 0)}</td></tr>
      <tr><td>Dibuang ke samping (tempat stabil)</td><td>${fmt(L.waste, 0)}</td></tr><tr><td>Sisa tanpa tempat buang stabil</td><td class="${L.wasteNoSite > 1 ? 'rerr' : ''}">${fmt(L.wasteNoSite, 0)}</td></tr>
      <tr><td>Timbunan tanpa sumber galian dekat</td><td class="${L.borrow > 1 ? 'rwarn' : ''}">${fmt(L.borrow, 0)}</td></tr>`
      : `<tr><td>Volume seimbang (dipindah)</td><td>${fmt(Math.min(b.cut * b.factor, b.fillBuild), 0)}</td></tr><tr><td>Jarak angkut rata-rata</td><td>±${fmt(b.avgHaul, 0)} m</td></tr>
      <tr><td>${b.net > 0 ? 'Buangan ke disposal' : 'Borrow (ambil dari luar)'}</td><td>${fmt(Math.abs(b.net), 0)}</td></tr>`}</table></div>
    ${A.near ? `<div><b>Alokasi timbunan dari galian jalan (terdekat dulu, ≤ ${fmt(o.haulMax, 0)} m)</b><div class="rrep-tab"><table class="rtab"><tr><th>Timbunan sta</th><th>Timbunan m³</th><th>Dari galian sta</th><th>Dipindah m³</th><th>Jarak rata-rata</th><th>Tanpa sumber m³</th></tr>
      ${A.near.table.map(t => `<tr><td>${fmt(t.s0, 0)}–${fmt(t.s1, 0)}</td><td>${fmt(t.fill, 0)}</td><td>${t.src0 == null ? '—' : `${fmt(t.src0, 0)}–${fmt(t.src1, 0)}`}</td><td>${fmt(t.v, 0)}</td><td>±${fmt(t.avgD, 0)} m</td><td class="${t.borrow > 1 ? 'rwarn' : ''}">${fmt(t.borrow, 0)}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td><b>${fmt(A.near.table.reduce((a, t) => a + t.fill, 0), 0)}</b></td><td></td><td><b>${fmt(A.near.used, 0)}</b></td><td>±${fmt(A.near.avgD, 0)} m</td><td><b>${fmt(A.near.borrowTot, 0)}</b></td></tr></table></div>
      <div class="muted small">Sisa galian (bank) setelah alokasi: ${fmt(A.near.wasteTot, 0)} m³ — dibuang ke tempat stabil / disposal.</div></div>` : ''}
    <div class="rrep-sec"><b>Diagram mass haul</b>${massSvg(R)}</div>
    <div><b>Lereng samping → metode kerja</b><table class="rtab"><tr><th>Kelas</th><th>Metode di lapangan</th><th>Panjang</th></tr>
      <tr><td>&lt; ${o.clsBal} %</td><td style="text-align:left">galian-timbunan seimbang (cut & fill), cukup dozer</td><td>${fmt(A.classes.bal, 0)} m</td></tr>
      <tr><td>${o.clsBal}–${o.clsBench} %</td><td style="text-align:left">galian penuh (full bench); sisa didorong ke samping & dipadatkan bila ada tempat stabil</td><td>${fmt(A.classes.bench, 0)} m</td></tr>
      <tr><td>&gt; ${o.clsBench} %</td><td style="text-align:left">galian penuh + sisa galian <b>wajib diangkut</b> (end-haul)</td><td class="${A.classes.haul > 0 && o.haul === 'none' ? 'rerr' : ''}">${fmt(A.classes.haul, 0)} m</td></tr></table></div>
    ${zoneRows ? `<div><b>Zona tidak sesuai</b><div class="rrep-tab"><table class="rtab"><tr><th>Zona</th><th>Status</th><th>Panjang</th><th style="text-align:left">Stasiun</th></tr>${zoneRows}</table></div></div>` : ''}
    <div class="rrep-sec"><b>Alternatif desain</b> <span class="muted small">dihitung dengan parameter Anda yang lain tetap; tidak ada yang dipakai tanpa persetujuan</span>
      <div class="ralt"><button class="btn" data-alt="run">Hitung alternatif</button></div></div>
    <p class="muted small">Catatan: stabilitas adalah penyaringan lereng tak hingga tanpa kohesi (FK = k·tan φ / tan β; k = γ'/γsat bila jenuh). Untuk desain final tetap perlu kajian geoteknik (kohesi, muka air tanah, beban gempa, metode irisan) sesuai ketentuan yang berlaku. Batas kelas lereng mengikuti pedoman jalan di lereng (seimbang &lt; 40 %, galian penuh 40–55 %, wajib angkut &gt; 55 %) dan bisa diubah.</p>`;
  el.addEventListener('click', async (e) => {
    const bt = e.target.closest('button'); if (!bt) return;
    if (bt.dataset.alt === 'run') {
      const box = el.querySelector('.ralt'); box.innerHTML = '<span class="muted">Menghitung alternatif… (beberapa detik per alternatif)</span>';
      const rows = [altRow(`Saat ini — ${cur}`, 'parameter Anda', R, '<span class="muted small">dipakai</span>')];
      const res = {};
      for (const a of ALTS) {
        if (a.id === RW.cfg.profMode && !RW.cfg.autoFix) continue;
        if (a.id === 'auto' && RW.cfg.autoFix) continue;
        await new Promise(r => setTimeout(r, 30));
        let Ra = null; try { Ra = compute(a.ovr); } catch (err) { RW.err0 = err.message; }
        res[a.id] = Ra;
        rows.push(altRow(a.name, a.why, Ra, Ra ? `<button class="chip" data-use="${a.id}">Pakai…</button>` : ''));
        box.innerHTML = `<table class="rtab altab"><tr><th>Alternatif</th><th>Yang berubah</th><th>Galian m³</th><th>Timbunan m³</th><th>Rasio</th><th>Menggantung m</th><th>FK&lt;${fmt(o.fsSingle, 1)} m</th><th>Tanpa tempat buang m³</th><th>Putusan</th><th></th></tr>${rows.join('')}</table>${ALTS.indexOf(a) < ALTS.length - 1 ? '<span class="muted small">menghitung…</span>' : ''}`;
      }
      return;
    }
    if (bt.dataset.use) {
      const a = ALTS.find(q => q.id === bt.dataset.use); if (!a) return;
      const ch = Object.entries(a.ovr).filter(([k, v]) => RW.cfg[k] !== v).map(([k, v]) => k === 'profMode' ? `Profil: ${PROFN[RW.cfg.profMode] || RW.cfg.profMode} → ${PROFN[v]}` : k === 'autoFix' ? `Perbaikan otomatis: ${RW.cfg.autoFix ? 'izin' : 'mati'} → ${v ? 'izin (mengubah lereng)' : 'mati'}` : `${k}: ${RW.cfg[k]} → ${v}`);
      const ok = await message('Pakai alternatif?', `<p>Pengaturan yang akan diubah:</p><ul>${ch.map(x => `<li>${esc(x)}</li>`).join('') || '<li>(tidak ada)</li>'}</ul><p class="muted small">Parameter lain (kendaraan, lebar, grade, lereng, tanggul, parit) tetap. Jalan belum dibuat — tekan "Buat jalan" untuk membuatnya.</p>`, { buttons: [{ label: 'Batal', value: false }, { label: 'Pakai', primary: true, value: true }] });
      if (ok === true) { Object.assign(RW.cfg, a.ovr); save(); render(); toast(`Alternatif dipakai: ${a.name}`, 'ok'); }
    }
  });
  await message('Analisa earthwork & geoteknik', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Tutup', primary: true, value: true }] });
}

// ---------- TINJAUAN DESAIN JALAN: ringkasan, laporan, perbaikan (dengan persetujuan) ----------
function rvSummary(R) {
  const V = R.rv, chips = V.zones.map(z => `<span class="rzone dash" style="--zc:${RZONE[z.kind]?.col || '#f43f5e'}" title="${esc(z.label)} — sta ${esc(EW.fmtRuns(z.runs, 10))}">${esc(z.label.split(' (')[0])} ${fmt(z.length, 0)} m</span>`).join('');
  return `<div class="rew"><div class="${V.verdict.ok ? 'rok' : 'rerr'}"><b>${V.verdict.ok ? '✓' : '✗'} Tinjauan desain: ${esc(V.verdict.text)}</b></div>
    <div class="small">Kelandaian maks ${fmt(V.gMax, 2)} % • R terkecil ${fmt(Math.min(Infinity, ...(R.AL.curves || []).map(c => c.R)), 1)} m (perlu ${fmt(R.P.auto.Rmin, 0)} / balik ${fmt(R.P.auto.Rsw, 0)}) • lebar ${fmt(R.P.width, 2)} m • tanggul ${fmt(R.P.bund, 2)} m</div>
    ${chips ? `<div class="rzones">${chips}</div>` : ''}${V.fixes.length ? `<div class="small"><button class="chip" data-a="rvreport">Lihat rekomendasi perbaikan…</button></div>` : ''}</div>`;
}
const rvMetrics = (R) => { if (!R) return null; const V = R.rv, A = R.ew, kaki = V ? V.zones.find(z => z.kind === 'kaki') : null;
  return { L: R.C.length, g: V ? V.gMax : 0, rmin: Math.min(Infinity, ...(R.AL.curves || []).map(c => c.R)), curves: (R.AL.curves || []).length, kaki: kaki ? kaki.length : 0, cutH: A ? Math.max(0, ...A.rows.map(r => r.cutH)) : 0, cut: A ? A.bal.cut : R.C.cut, fill: A ? A.bal.fillBuild : R.C.fill, hang: A ? A.bal.fillBad : 0, err: V ? V.findings.filter(f => f.level === 'error').length : 0, warn: V ? V.findings.filter(f => f.level === 'warn').length : 0, vt: V ? V.verdict.text : '' }; };
export async function rvReport() {
  const R = RW.res || compute(); if (!R || !R.rv) { toast(RW.err || 'Belum ada desain', 'warn'); return; }
  const V = R.rv, P = R.P;
  const ord = { error: 0, warn: 1, info: 2, ok: 3 }, fs = [...V.findings].sort((a, b) => ord[a.level] - ord[b.level]);
  const el = document.createElement('div'); el.className = 'road-report rv-report';
  el.innerHTML = `<div class="rew big"><div class="${V.verdict.ok ? 'rok' : 'rerr'}"><b>${V.verdict.ok ? '✓' : '✗'} ${esc(V.verdict.text)}</b></div>
      <div class="muted small">Kendaraan rencana ${esc(P.veh?.name || '')} (lebar ${fmt(P.veh?.width || 0, 2)} m, ban ${fmt(P.veh?.tyre || 0, 2)} m) • ${P.lanes === 2 ? '2 lajur' : '1 lajur'} • ${fmt(P.V, 0)} km/jam • jarak pandang henti ${fmt(P.ssd, 0)} m • batas kelandaian ${fmt(V.opt.gLaw, 0)} % (Kepmen ESDM 1827) / ${fmt(V.opt.gCo, 0)} % (perusahaan)</div></div>
    <div><b>Temuan (urut prioritas)</b><ul class="rfind">${fs.map(f => `<li class="${LV[f.level][1]}">${LV[f.level][0]} ${esc(f.msg)}</li>`).join('')}</ul></div>
    <div><b>Parameter vs kebutuhan kendaraan</b><table class="rtab"><tr><th>Parameter</th><th>Desain</th><th>Kebutuhan / kaidah</th></tr>
      <tr><td>Kelandaian maks</td><td>${fmt(V.gMax, 2)} %</td><td>≤ ${fmt(V.opt.gCo, 0)} % (perusahaan), ≤ ${fmt(V.opt.gLaw, 0)} % (regulasi)</td></tr>
      <tr><td>Jari-jari tikungan terkecil</td><td>${fmt(Math.min(Infinity, ...(R.AL.curves || []).map(c => c.R)), 1)} m</td><td>≥ ${fmt(P.auto.Rmin, 0)} m (tikungan balik ≥ ${fmt(P.auto.Rsw, 0)} m)</td></tr>
      <tr><td>Lebar jalan lurus</td><td>${fmt(P.width, 2)} m</td><td>≥ ${fmt(P.auto.width, 2)} m (${P.lanes === 2 ? fmt(3.5, 1) : '2'} × lebar truk)</td></tr>
      <tr><td>Lebar di tikungan</td><td>${fmt(P.width, 2)} m + pelebaran</td><td>≥ ${fmt(P.cornerWidth, 2)} m</td></tr>
      <tr><td>Crossfall</td><td>${fmt(P.nc, 1)} %</td><td>${fmt(V.opt.cfMin, 0)}–${fmt(V.opt.cfMax, 0)} %</td></tr>
      <tr><td>Superelevasi maks</td><td>${fmt(P.emax, 1)} %</td><td>≤ ${fmt(V.opt.eMax, 0)} %</td></tr>
      <tr><td>Tinggi tanggul pengaman</td><td>${RW.cfg.bund === 'none' ? 'tidak ada' : fmt(P.bund, 2) + ' m'}</td><td>≥ ${fmt((P.veh?.tyre || 0) / 2, 2)} m (½ diameter ban)</td></tr></table></div>
    ${V.zones.length ? `<div><b>Zona</b><div class="rrep-tab"><table class="rtab"><tr><th>Zona</th><th>Status</th><th>Panjang</th><th style="text-align:left">Stasiun</th></tr>${V.zones.map(z => `<tr><td><span class="rzone dash" style="--zc:${RZONE[z.kind]?.col}">${esc(z.label)}</span></td><td class="${LV[z.level][1]}">${z.level === 'error' ? 'pelanggaran' : z.level === 'warn' ? 'perhatian' : 'info'}</td><td>${fmt(z.length, 0)} m</td><td class="small" style="text-align:left">${esc(EW.fmtRuns(z.runs, 40))}</td></tr>`).join('')}</table></div></div>` : ''}
    ${V.fixes.length ? `<div class="rrep-sec"><b>Rekomendasi perbaikan</b><ul class="rfind">${V.fixes.map(f => `<li>➜ ${esc(f.text)} <button class="chip" data-fix="${f.id}">${f.id === 'reroute' ? 'Buat rute ulang…' : f.id === 'benchrel' ? 'Ubah ke Ikut elevasi jalan…' : 'Pakai nilai otomatis…'}</button></li>`).join('')}</ul><div class="rcmp"></div></div>` : ''}
    <p class="muted small">Kaidah: kelandaian ≤ 12 % (Kepmen ESDM 1827), lebar 2 lajur 3.5× / 1 lajur 2× lebar truk, tikungan ±4× / 2.5×, tanggul ≥ ½ diameter ban, jarak pandang henti dari kecepatan & kelandaian. Jarak antar kaki = ruang lereng pada sudut keseluruhan + berm penangkap. Semua perbaikan hanya dijalankan setelah Anda setuju; rute lama tidak dihapus.</p>`;
  el.addEventListener('click', async (e) => {
    const bt = e.target.closest('button[data-fix]'); if (!bt) return;
    if (bt.dataset.fix === 'auto') {
      const keys = Object.keys(RW.man).filter(k => RW.man[k] !== '' && RW.man[k] != null);
      const ok = await message('Pakai nilai otomatis kendaraan?', `<p>Isian manual berikut akan dihapus dan diganti nilai otomatis dari kendaraan rencana:</p><ul>${keys.map(k => `<li>${esc(k)}: ${esc(String(RW.man[k]))} → ${esc(String(P.auto[k] ?? 'otomatis'))}</li>`).join('') || '<li>(tidak ada isian manual)</li>'}</ul>${RW.cfg.bund === 'none' ? '<p>Tanggul pengaman: tidak ada → <b>di sisi timbunan</b>.</p>' : ''}`, { buttons: [{ label: 'Batal', value: false }, { label: 'Pakai', primary: true, value: true }] });
      if (ok !== true) return;
      RW.man = {}; if (RW.cfg.bund === 'none') RW.cfg.bund = 'fill'; save(); render(); toast('Nilai otomatis kendaraan dipakai', 'ok');
      el.querySelector('.rcmp').innerHTML = '<span class="rok">✓ Dipakai — ringkasan & analisa di panel sudah diperbarui.</span>';
      return;
    }
    if (bt.dataset.fix === 'benchrel') {
      const ok = await message('Ubah elevasi jenjang?', `<p>Elevasi jenjang: <b>Elevasi tetap</b> → <b>Ikut elevasi jalan</b>.</p><ul><li>Garis crest / toe sejajar jalan dengan jarak tetap dari tepi jalan — tidak berkelok mengikuti naik-turun profil.</li><li>Sudut muka lereng & lebar berm persis sesuai parameter di semua tempat.</li><li>Berm tidak lagi datar: ikut kelandaian jalan (air mengalir sepanjang berm — buat saluran / tanggul kecil di berm bila perlu).</li></ul><p class="muted small">Parameter lain tidak berubah. Jalan belum dibuat — tekan "Buat jalan" setelah memeriksa hasilnya.</p>`, { buttons: [{ label: 'Batal', value: false }, { label: 'Ubah', primary: true, value: true }] });
      if (ok !== true) return;
      RW.cfg.benchMode = 'rel'; showSec('slp'); save(); render(); toast('Elevasi jenjang: Ikut elevasi jalan — garis jenjang sejajar jalan', 'ok');
      el.querySelector('.rcmp').innerHTML = '<span class="rok">✓ Dipakai — ringkasan & analisa di panel sudah diperbarui.</span>';
      return;
    }
    if (bt.dataset.fix === 'reroute') {
      if (!srcOk()) { toast('Garis as jalan tidak ditemukan', 'warn'); return; }
      const it = RW.src.item, p0 = it.pts[0], p1 = it.pts[it.pts.length - 1], o = V.opt;
      const ok = await message('Buat rute ulang sesuai rekomendasi?', `<p>Rute baru dicari antara titik awal & akhir yang sama:</p><ul>
        <li>Awal ${fmt(p0[0], 2)}, ${fmt(p0[1], 2)} Z ${fmt(p0[2], 2)} → akhir ${fmt(p1[0], 2)}, ${fmt(p1[1], 2)} Z ${fmt(p1[2], 2)}</li>
        <li>Kelandaian maks <b>${fmt(o.gCo, 0)} %</b>, R min <b>${fmt(P.auto.Rmin, 0)} m</b>, tikungan balik <b>${fmt(P.auto.Rsw, 0)} m</b></li>
        <li>Hindari galian / timbunan: <b>kuat</b> (ikut kontur, memutari punggungan), lekukan kecil diluruskan</li></ul>
        <p class="muted small">Rute baru dibuat di layer baru; rute lama tetap ada. Panel desain pindah ke rute baru, lalu hasilnya dibandingkan dengan rute lama.</p>`, { buttons: [{ label: 'Batal', value: false }, { label: 'Buat rute ulang', primary: true, value: true }] });
      if (ok !== true) return;
      const before = rvMetrics(R);
      el.querySelector('.rcmp').innerHTML = '<span class="muted">Mencari rute… (bisa beberapa puluh detik)</span>';
      await new Promise(r => setTimeout(r, 30));
      const rr = await runRoute({ p: [p0[0], p0[1], p0[2]], z: p0[2], snap: null }, { p: [p1[0], p1[1], p1[2]], z: p1[2], snap: null }, [], undefined, { G: o.gCo, Rmin: P.auto.Rmin, Rsw: P.auto.Rsw, straight: 'high', avoid: 'high', margin: 0, open: true });
      if (!rr) { el.querySelector('.rcmp').innerHTML = `<span class="rerr">✗ Rute ulang tidak ditemukan dengan batasan ini — ${esc(RW.err || 'coba perlebar koridor atau tambah titik lewat')}</span>`; return; }
      RW.cfg.zeMode = 'string'; const R2 = compute(); render(); const after = rvMetrics(R2);
      const row = (lab, a, b, f = (v) => fmt(v, 0), better = 'low') => { const ba = a == null || b == null ? '' : (better === 'low' ? (b < a - 1e-9 ? 'rok' : b > a + 1e-9 ? 'rerr' : '') : ''); return `<tr><td>${lab}</td><td>${a == null ? '–' : f(a)}</td><td class="${ba}">${b == null ? '–' : f(b)}</td></tr>`; };
      el.querySelector('.rcmp').innerHTML = `<b>Perbandingan rute lama vs rute baru</b><table class="rtab"><tr><th></th><th>Rute lama</th><th>Rute baru</th></tr>
        ${row('Panjang (m)', before.L, after?.L, (v) => fmt(v, 0), 'none')}${row('Kelandaian maks (%)', before.g, after?.g, (v) => fmt(v, 2))}
        <tr><td>R terkecil (m)</td><td>${fmt(before.rmin, 1)}</td><td class="${after && after.rmin > before.rmin ? 'rok' : ''}">${after ? fmt(after.rmin, 1) : '–'}</td></tr>
        ${row('Kaki terlalu dekat (m)', before.kaki, after?.kaki)}${row('Lereng galian maks (m)', before.cutH, after?.cutH, (v) => fmt(v, 1))}
        ${row('Galian (m³)', before.cut, after?.cut)}${row('Timbunan bisa dibangun (m³)', before.fill, after?.fill, (v) => fmt(v, 0), 'none')}${row('Timbunan menggantung (m³)', before.hang, after?.hang)}
        ${row('Pelanggaran kaidah', before.err, after?.err)}${row('Perhatian', before.warn, after?.warn)}</table>
        <p class="small">${after ? esc(after.vt) : esc(RW.err || '')} — rute lama tetap ada di layernya; hapus bila rute baru dipakai.</p>`;
    }
  });
  await message('Tinjauan desain jalan tambang', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Tutup', primary: true, value: true }] });
}

// ---------- REKOMENDASI GEOMETRI LERENG (sebelum generate) ----------
const MATSEL = (obj, v) => Object.entries(obj).map(([k, m]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(m.name)}</option>`).join('') + `<option value="custom" ${v === 'custom' ? 'selected' : ''}>Kustom (data uji lab)</option>`;
const fsCls = (v, t) => (v >= t ? 'rok' : v >= t * 0.92 ? 'rwarn' : 'rerr');
export async function slopeRec() {
  const c = RW.cfg, q = { ...c.rec }, E = { ...c.ew };
  const R = RW.res, HtDesign = R && R.ew ? Math.max(0, ...R.ew.rows.map(r => r.cutH || 0)) : 0;
  const el = document.createElement('div'); el.className = 'road-report rec-report';
  const inp = (k, v, x = '') => `<input type="number" step="any" data-q="${k}" value="${v ?? ''}" ${x}>`;
  el.innerHTML = `<div class="rgrid2">
    <div class="rrep-sec"><b>Material GALIAN</b>
      <label class="rf">Jenis <select data-q="cutMat">${MATSEL(EW.MAT_CUT, q.cutMat)}</select></label>
      <div class="rgrid"><label class="rf">Kohesi c (kPa) ${inp('c', q.c)}</label><label class="rf">φ (°) ${inp('phi', q.phi)}</label><label class="rf">γ (kN/m³) ${inp('gamma', q.gamma)}</label>
      <label class="rf" title="Sudut batter maksimum yang lazim dibentuk (kendali struktur batuan tidak dimodelkan)">Batter maks (°) ${inp('amax', q.amax)}</label>
      <label class="rf">Tinggi jenjang (m) ${inp('hc', q.hc)}</label>
      <label class="rf" title="Tinggi lereng galian keseluruhan untuk cek FK keseluruhan. Kosong = dari desain saat ini">Tinggi galian total (m) ${inp('Ht', q.Ht, `placeholder="${HtDesign ? fmt(HtDesign, 1) + ' (desain)' : '30'}"`)}</label></div>
      <label class="rc"><input type="checkbox" data-q="rock" ${q.rock ? 'checked' : ''}> batuan (berm min Modified Ritchie 0.2·H + 4.5 m)</label></div>
    <div class="rrep-sec"><b>Material TIMBUNAN</b>
      <label class="rf">Jenis <select data-q="fillMat">${MATSEL(EW.MAT_FILL, q.fillMat)}</select></label>
      <div class="rgrid"><label class="rf">φ (°) ${inp('phiF', q.phiF)}</label><label class="rf">Tinggi jenjang (m) ${inp('hf', q.hf)}</label></div>
      <b style="margin-top:6px">Kriteria</b>
      <div class="rgrid"><label class="rf">Kondisi air <select data-e="water"><option value="dry" ${E.water === 'dry' ? 'selected' : ''}>Kering / terdrainase</option><option value="sat" ${E.water === 'sat' ? 'selected' : ''}>Jenuh / rembesan</option></select></label>
      <label class="rf">FK min lereng tunggal <input type="number" step="any" data-e="fsSingle" value="${E.fsSingle}"></label><label class="rf">FK min keseluruhan <input type="number" step="any" data-e="fsMin" value="${E.fsMin}"></label></div></div></div>
    <div class="rec-out"></div>
    <p class="muted small">Dasar: FK lereng tunggal ≥ 1.1 dan keseluruhan ≥ 1.3 (statis) sesuai praktik kajian lereng tambang menurut Kepmen ESDM 1827 K/30/MEM/2018 (desain final juga perlu FK dinamis & probabilitas kelongsoran). Galian: minimum dari bidang runtuh lingkaran (Bishop disederhanakan, grid pusat) dan planar (Culmann); timbunan tanpa kohesi: lereng tak hingga FK = k·tan φ / tan β. Berm batuan ≥ Modified Ritchie 0.2·H + 4.5 m; berm tanah ≥ 3 m. Material tipikal hanya perkiraan awal — ganti dengan hasil uji laboratorium; lereng batuan berkekar perlu analisis kinematik.</p>`;
  const out = el.querySelector('.rec-out'); let rc = null, rf = null;
  const calc = () => {
    const m = { c: +q.c || 0, phi: +q.phi || 0, gamma: +q.gamma || 18, amax: +q.amax || 70, rock: !!q.rock };
    const Ht = +q.Ht > 0 ? +q.Ht : (HtDesign || 30), o = { water: E.water, fsSingle: +E.fsSingle || 1.1, fsMin: +E.fsMin || 1.3 };
    rc = EW.recommendCut(m, { ...o, h: +q.hc || 10, Ht }); rf = EW.recommendFill(+q.phiF || 33, { ...o, h: +q.hf || 10 });
    const yc = c.cutBench ? EW.checkCut(c.cutRows, m, { ...o, Ht }) : (() => { const a = +c.cutA || 60, f = EW.fsCut(Ht, a, m, E.water); return { h: Ht, a, w: 0, overall: a, fsSingle: f, fsOverall: f }; })();
    const yf = c.fillBench ? EW.checkFill(c.fillRows, +q.phiF || 33, o) : (() => { const a = +c.fillA || 37, f = EW.fsInfinite(+q.phiF || 33, a, EW.waterK(E.water)); return { h: 0, a, w: 0, overall: a, fsSingle: f, fsOverall: f }; })();
    const col = (x, ok = true) => (ok && x ? [fmt(x.h, 1), fmt(x.a, 1) + '°', fmt(x.w, 1), fmt(x.overall, 1) + '°', `<span class="${fsCls(x.fsSingle, o.fsSingle)}">${fmt(x.fsSingle, 2)}</span>`, `<span class="${fsCls(x.fsOverall, o.fsMin)}">${fmt(x.fsOverall, 2)}</span>`] : ['–', '–', '–', '–', '–', '–']);
    const A1 = col(yc), A2 = col(rc, rc.ok), B1 = col(yf), B2 = col(rf);
    const lab = ['Tinggi jenjang (m)', 'Sudut batter', 'Lebar berm (m)', 'Sudut keseluruhan', `FK lereng tunggal (≥ ${fmt(o.fsSingle, 2)})`, `FK keseluruhan (≥ ${fmt(o.fsMin, 2)})${Ht ? ` — galian ${fmt(Ht, 0)} m` : ''}`];
    const opts = [5, 8, 10, 12, 15].map(h => { const r = EW.recommendCut(m, { ...o, h, Ht: Math.max(h, Ht) }); return r.ok ? `<tr><td>${h}</td><td>${fmt(r.a, 1)}°</td><td>${fmt(r.w, 1)}</td><td>${fmt(r.overall, 1)}°</td><td>${fmt(r.fsSingle, 2)}</td><td>${fmt(r.fsOverall, 2)}</td></tr>` : `<tr><td>${h}</td><td colspan="5" class="rerr">tidak memenuhi</td></tr>`; }).join('');
    const notes = [];
    if (!rc.ok) notes.push(`<li class="rerr">✗ Galian: ${esc(rc.msg)}</li>`);
    else if (yc.fsSingle < o.fsSingle || yc.fsOverall < o.fsMin) notes.push(`<li class="rwarn">⚠ Parameter galian Anda (${fmt(yc.a, 1)}° / berm ${fmt(yc.w, 1)} m) di bawah FK target pada material ini — rekomendasi ${fmt(rc.a, 1)}° / berm ${fmt(rc.w, 1)} m.</li>`);
    else notes.push(`<li class="rok">✓ Parameter galian Anda memenuhi FK target pada material ini.</li>`);
    if (yf.fsSingle < o.fsSingle || yf.fsOverall < o.fsMin) notes.push(`<li class="rwarn">⚠ Parameter timbunan Anda (${fmt(yf.a, 1)}° / berm ${fmt(yf.w, 1)} m) di bawah FK target untuk φ ${fmt(+q.phiF, 0)}° — rekomendasi ${fmt(rf.a, 1)}° / berm ${fmt(rf.w, 1)} m.</li>`);
    else notes.push(`<li class="rok">✓ Parameter timbunan Anda memenuhi FK target untuk φ ${fmt(+q.phiF, 0)}°.</li>`);
    notes.push(`<li class="muted">ℹ Timbunan hanya stabil di atas tanah asli yang lebih landai dari ±${fmt(rf.groundMax, 1)}° (FK alas ≥ ${fmt(o.fsMin, 2)}); lebih curam → galian penuh / geser rute / struktur penahan. Tanah asli > 20 % dibuat undakan kunci, humus dibuang, timbunan dipadatkan per lapis ±30–50 cm.</li>`);
    // dampak ke desain saat ini: timbunan dengan sudut keseluruhan rekomendasi tidak bertemu tanah bila tanah lebih curam
    if (R && R.ew) { const L = R.ew.rows.reduce((a, r) => a + (r.fill && r.gAng >= rf.overall - 0.5 ? r.ds : 0), 0), L0 = R.ew.rows.reduce((a, r) => a + (r.fill && r.gAng >= yf.overall - 0.5 ? r.ds : 0), 0);
      rf.steepLen = L; if (L > 1) notes.push(`<li class="rwarn">⚠ Pada rute saat ini ${fmt(L, 0)} m jalan bertimbunan berada di tanah lebih curam dari ${fmt(rf.overall, 1)}° (parameter Anda: ${fmt(L0, 0)} m di tanah lebih curam dari ${fmt(yf.overall, 1)}°). Di sana timbunan yang stabil <b>tidak akan bertemu tanah</b> — lereng lebih landai justru memperpanjang timbunan. Solusinya galian penuh (profil "Tanpa timbunan"), geser rute ke lereng landai, atau struktur penahan; jangan mencuramkan timbunan di bawah FK.</li>`); }
    if (HtDesign > 30) notes.push(`<li class="rwarn">⚠ Desain saat ini punya lereng galian setinggi ${fmt(HtDesign, 0)} m — sudut keseluruhan galian dibatasi tinggi ini; lebih baik kurangi tinggi galian (geser rute) dan lakukan kajian geoteknik.</li>`);
    out.innerHTML = `<table class="rtab"><tr><th></th><th>Galian — Anda</th><th>Galian — Rekomendasi</th><th>Timbunan — Anda</th><th>Timbunan — Rekomendasi</th></tr>
      ${lab.map((L, i) => `<tr><td>${L}</td><td>${A1[i]}</td><td><b>${A2[i]}</b></td><td>${B1[i]}</td><td><b>${B2[i]}</b></td></tr>`).join('')}</table>
      <ul class="rfind">${notes.join('')}</ul>
      <details><summary class="small">Pilihan tinggi jenjang galian (material & tinggi galian yang sama)</summary><table class="rtab"><tr><th>Tinggi jenjang (m)</th><th>Batter</th><th>Berm (m)</th><th>Keseluruhan</th><th>FK tunggal</th><th>FK keseluruhan</th></tr>${opts}</table></details>`;
  };
  let tm = 0; const later = () => { clearTimeout(tm); tm = setTimeout(calc, 120); };
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.q === 'cutMat') { q.cutMat = t.value; if (EW.MAT_CUT[t.value]) { Object.assign(q, EW.MAT_CUT[t.value]); for (const k of ['c', 'phi', 'gamma', 'amax']) el.querySelector(`[data-q="${k}"]`).value = q[k]; el.querySelector('[data-q="rock"]').checked = q.rock; } calc(); return; }
    if (t.dataset.q === 'fillMat') { q.fillMat = t.value; if (EW.MAT_FILL[t.value]) { q.phiF = EW.MAT_FILL[t.value].phi; el.querySelector('[data-q="phiF"]').value = q.phiF; } calc(); return; }
    if (t.dataset.q === 'rock') { q.rock = t.checked; calc(); return; }
    if (t.dataset.e === 'water') { E.water = t.value; calc(); }
  });
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.q && t.type === 'number') { q[t.dataset.q] = t.value === '' ? '' : +t.value; if (['c', 'phi', 'gamma', 'amax'].includes(t.dataset.q)) { q.cutMat = 'custom'; el.querySelector('[data-q="cutMat"]').value = 'custom'; } if (t.dataset.q === 'phiF') { q.fillMat = 'custom'; el.querySelector('[data-q="fillMat"]').value = 'custom'; } later(); }
    if (t.dataset.e && t.type === 'number') { E[t.dataset.e] = +t.value; later(); }
  });
  calc();
  const v = await message('Rekomendasi geometri lereng', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Tutup', value: 'close' }, { label: 'Pakai rekomendasi…', primary: true, value: 'use' }] });
  // simpan pilihan material & kriteria (bukan parameter desain)
  c.rec = { ...q }; c.ew.water = E.water; c.ew.fsSingle = +E.fsSingle || 1.1; c.ew.fsMin = +E.fsMin || 1.3; save();
  if (v !== 'use') { render(); return; }
  if (!rc || !rc.ok) { await message('Rekomendasi galian tidak tersedia', `<p>${esc(rc ? rc.msg : '')}</p><p>Hanya rekomendasi timbunan yang bisa dipakai — ubah material / tinggi jenjang galian dulu bila ingin keduanya.</p>`, { buttons: [{ label: 'OK', primary: true, value: true }] }); }
  const ch = [];
  if (rc && rc.ok) ch.push(`Lereng galian: ${c.cutBench ? c.cutRows.map(r => `${r.h} m / ${r.a}° / berm ${r.w} m`).join(', ') : `tunggal ${c.cutA}°`} → <b>${rc.h} m / ${rc.a}° / berm ${rc.w} m</b> (keseluruhan ${fmt(rc.overall, 1)}°)`);
  ch.push(`Lereng timbunan: ${c.fillBench ? c.fillRows.map(r => `${r.h} m / ${r.a}° / berm ${r.w} m`).join(', ') : `tunggal ${c.fillA}°`} → <b>${rf.h} m / ${rf.a}° / berm ${rf.w} m</b> (keseluruhan ${fmt(rf.overall, 1)}°)`);
  if ((+c.ew.phi) !== (+q.phiF)) ch.push(`φ timbunan untuk analisa: ${c.ew.phi}° → ${q.phiF}°`);
  if (rf.steepLen > 1) ch.push(`<span class="rwarn">⚠ ${fmt(rf.steepLen, 0)} m jalan bertimbunan ada di tanah lebih curam dari ${fmt(rf.overall, 1)}° — di sana timbunan akan menggantung lebih panjang; analisa akan menandainya.</span>`);
  const ok = await message('Pakai rekomendasi lereng?', `<p>Parameter yang akan diubah:</p><ul>${ch.map(x => `<li>${x}</li>`).join('')}</ul><p class="muted small">Parameter lain (kendaraan, lebar, grade, profil, tanggul, parit, elevasi jenjang) tetap. Jalan belum dibuat — periksa ringkasan & analisa, lalu tekan "Buat jalan".</p>`, { buttons: [{ label: 'Batal', value: false }, { label: 'Pakai', primary: true, value: true }] });
  if (ok !== true) { render(); return; }
  if (rc && rc.ok) { c.cutBench = true; c.cutRows = [{ h: rc.h, a: rc.a, w: rc.w }]; }
  c.fillBench = true; c.fillRows = [{ h: rf.h, a: rf.a, w: rf.w }]; c.ew.phi = +q.phiF;
  save(); RW.res = null; render(); toast('Rekomendasi lereng dipakai', 'ok');
}

// ---------- RUTE OTOMATIS interaktif ----------
function connInfo(snap, p) {
  if (!snap || !snap.ref || !snap.ref.item || snap.ref.item.type !== 'line' || snap.ref.item.closed) return null;
  const it = snap.ref.item, P = it.pts, n = P.length;
  const hd = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (snap.kind === 'point' && (snap.ref.idx === 0 || snap.ref.idx === n - 1) && n >= 2) {
    const atEnd = snap.ref.idx === n - 1;
    return { type: 'end', layer: snap.ref.layer, item: it, atEnd, z: +P[snap.ref.idx][2] || 0, out: atEnd ? hd(P[n - 2], P[n - 1]) : hd(P[1], P[0]), p: P[snap.ref.idx].slice(0, 3) };
  }
  if (snap.kind === 'line' || snap.kind === 'point') {
    const seg = snap.kind === 'line' ? snap.ref.seg : Math.min(snap.ref.idx, n - 2);
    return { type: 'tee', layer: snap.ref.layer, item: it, z: +p[2] || 0, dir: hd(P[seg], P[seg + 1]), p: p.slice(0, 3) };
  }
  return null;
}
export async function routeTool() {
  const d = curDTM(); if (!d) { toast('Butuh DTM topografi untuk rute otomatis', 'warn'); return null; }
  // garis terpilih → rute dari garis yang sudah ada (ujung garis = awal / akhir, garis bisa jadi panduan koridor)
  const sl = selItems().filter(x => x.item.type === 'line' && !x.item.closed && x.item.pts.length >= 2 && !x.layer.road);
  if (sl.length) {
    const L = sl[sl.length - 1], P0 = L.item.pts, n = P0.length;
    let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(P0[i][0] - P0[i - 1][0], P0[i][1] - P0[i - 1][1]);
    const hasZ = P0.some(p => Math.abs(+p[2] || 0) > 1e-6);
    const v = await form('Rute otomatis dari garis', [
      { key: 'h', type: 'html', html: `<p>Garis terpilih: <b>string ${L.item.sn}</b> — ${n} titik, panjang ${fmt(len, 1)} m, layer ${esc(L.layer.name)}</p>` },
      { key: 'src', label: 'Sumber rute', type: 'select', value: n > 2 ? 'guide' : 'ends', options: [{ value: 'guide', label: 'Ikuti garis — garis jadi panduan koridor, awal & akhir = ujung garis' }, { value: 'ends', label: 'Ujung garis saja — awal & akhir dari garis, jalur dicari bebas' }, { value: 'click', label: 'Abaikan garis — klik titik di peta' }] },
      { key: 'rev', label: 'Balik arah (mulai dari ujung akhir garis)', type: 'checkbox', value: false },
      { key: 'zsrc', label: 'Z titik awal & akhir', type: 'select', value: hasZ ? 'line' : 'dtm', options: [{ value: 'dtm', label: 'Dari DTM (permukaan tanah)' }, { value: 'line', label: 'Dari Z garis' }] }
    ], { okText: 'Lanjut', wide: true });
    if (!v) return null;
    if (v.src !== 'click') {
      const pts = P0.map(p => [+p[0], +p[1], +p[2] || 0]); if (v.rev) pts.reverse();
      const zl = v.zsrc === 'line';
      return runRoute({ p: pts[0], snap: null, z: zl ? pts[0][2] : null }, { p: pts[n - 1], snap: null, z: zl ? pts[n - 1][2] : null }, [], d, null, { guide: v.src === 'guide' ? pts : null, srcName: `string ${L.item.sn}` });
    }
  }
  const pick = async (prompt) => { const p = await HOOKS.pickPoint(prompt, null, { onEnter: () => ({ finish: true }) }); if (!p || p.finish) return p; return { p, snap: HOOKS.lastSnap ? HOOKS.lastSnap() : null }; };
  const A = await pick('RUTE  klik titik AWAL — snap ke ujung as jalan lama = menyambung (Z & arah ikut)'); if (!A || A.finish) return null;
  const B = await pick('RUTE  klik titik AKHIR — snap ke ujung as jalan lain = menyambung'); if (!B || B.finish) return null;
  const vias = [];
  for (;;) { const v = await pick(`RUTE  klik titik LEWAT (opsional, ${vias.length} dipilih) • Enter = lanjut`); if (!v || v.finish) break; vias.push(v); }
  return runRoute(A, B, vias, d);
}
export async function runRoute(A, B, vias = [], d = curDTM(), preset = null, extra = {}) {
  const ix = tinIndexOf(d), zAt = (x, y) => ix.zAt(x, y);
  const cA = connInfo(A.snap, A.p), cB = connInfo(B.snap, B.p);
  const P = RE.designParams(RW.inp, RW.man);
  const zA = cA ? cA.z : A.z != null ? A.z : (zAt(A.p[0], A.p[1]) ?? A.p[2]), zB = cB ? cB.z : B.z != null ? B.z : (zAt(B.p[0], B.p[1]) ?? B.p[2]);
  const D = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]);
  const v = preset || await form('Rute jalan otomatis', [
    { key: 'h', type: 'html', html: `<p>Awal: <b>${fmt(A.p[0], 2)}, ${fmt(A.p[1], 2)}</b> Z ${fmt(zA, 2)}${cA ? ` <span class="rbadge">${cA.type === 'end' ? 'menyambung ujung jalan' : 'simpang dari jalan'} (string ${cA.item.sn})</span>` : A.z != null ? ' (Z dari garis)' : ' (Z dari DTM)'}<br>Akhir: <b>${fmt(B.p[0], 2)}, ${fmt(B.p[1], 2)}</b> Z ${fmt(zB, 2)}${cB ? ` <span class="rbadge">menyambung string ${cB.item.sn}</span>` : B.z != null ? ' (Z dari garis)' : ' (Z dari DTM)'}${vias.length ? `<br>${vias.length} titik lewat` : ''}</p>
      <p class="muted">Jarak lurus ${fmt(D, 1)} m • beda tinggi ${fmt(zB - zA, 2)} m • panjang minimum pada grade ${fmt(P.maxGrade, 1)} %: <b>${fmt(Math.abs(zB - zA) / (P.maxGrade / 100), 0)} m</b>${Math.abs(zB - zA) / (P.maxGrade / 100) > D ? ' → rute akan berkelok (serpentin) agar sampai' : ''}</p>` },
    { key: 'G', label: 'Grade maksimum (%)', type: 'number', value: P.maxGrade },
    { key: 'Rmin', label: 'Jari-jari tikungan min (m) — dari kecepatan & kendaraan', type: 'number', value: P.Rmin },
    { key: 'Rsw', label: 'Jari-jari tikungan balik / switchback (m)', type: 'number', value: P.Rsw },
    { key: 'straight', label: 'Luruskan lekukan kecil (lebih mudah dibuat di lapangan)', type: 'select', value: 'high', options: [{ value: 'high', label: 'Kuat — belokan < 30° diluruskan (disarankan)' }, { value: 'mid', label: 'Sedang — belokan < 15°' }, { value: 'low', label: 'Sedikit — belokan < 8°' }, { value: 'off', label: 'Tidak' }] },
    { key: 'avoid', label: 'Hindari galian / timbunan', type: 'select', value: 'mid', options: [{ value: 'low', label: 'Sedikit — rute lebih pendek' }, { value: 'mid', label: 'Sedang (disarankan)' }, { value: 'high', label: 'Kuat — ikut kontur, rute lebih panjang' }] },
    ...(extra.guide ? [{ key: 'guideW', label: `Seberapa ketat mengikuti garis panduan (${esc(extra.srcName || 'garis')})`, type: 'select', value: 'mid', options: [{ value: 'low', label: 'Longgar — boleh menjauh demi galian / timbunan kecil' }, { value: 'mid', label: 'Sedang (disarankan)' }, { value: 'high', label: 'Ketat — sedekat mungkin dengan garis' }] }] : []),
    { key: 'prof', label: 'Profil rute', type: 'select', value: 'cutfirst', options: [{ value: 'cutfirst', label: 'Utamakan tanah asli — full bench di tebing, timbunan hanya dari galian terdekat (disarankan)' }, { value: 'optimal', label: 'Optimal — galian / timbunan minimum (cara lama)' }] },
    { key: 'shift', label: 'Geser ke arah bukit di tebing curam — maks (m, 0 = tidak)', type: 'number', value: RW.cfg.shiftMax > 0 ? RW.cfg.shiftMax : P.width },
    { key: 'margin', label: 'Lebar koridor pencarian (m, 0 = otomatis)', type: 'number', value: 0 },
    ...(cA && cA.type === 'end' ? [{ key: 'merge', label: `Gabungkan dengan as jalan lama (string ${cA.item.sn}) jadi satu string`, type: 'checkbox', value: false }] : []),
    { key: 'open', label: 'Lanjutkan ke panel Desain jalan', type: 'checkbox', value: true }
  ], { okText: 'Cari rute', wide: true });
  if (!v) return null;
  toast('Mencari rute…');
  await new Promise(r => setTimeout(r, 30));
  const G = (+v.G || P.maxGrade) / 100, Rmin = +v.Rmin || P.Rmin, Rsw = +v.Rsw || P.Rsw;
  const earthW = v.avoid === 'low' ? 0.3 : v.avoid === 'high' ? 3 : 1;
  const pts = [A.p, ...vias.map(x => x.p), B.p];
  let els = [], startH = cA ? (cA.type === 'end' ? cA.out : null) : null;
  const startHs = cA && cA.type === 'tee' ? [...Array(36).keys()].map(k => k * Math.PI / 18).filter(h => Math.abs(Math.sin(h - cA.dir)) >= Math.sin(60 * Math.PI / 180)) : null;
  let zCur = zA, info = null, totalIter = 0;
  const bb = ix.bb ? [ix.bb[0], ix.bb[1], ix.bb[2], ix.bb[3]] : undefined;
  try {
    for (let i = 0; i < pts.length - 1; i++) {
      const last = i === pts.length - 2;
      const zEnd = last ? zB : (zAt(pts[i + 1][0], pts[i + 1][1]) ?? pts[i + 1][2]);
      const r = hybridRoute(zAt, pts[i], pts[i + 1], { G, Rmin, Rsw, W: P.width, zA: zCur, zB: zEnd, startH, startHs: i === 0 ? startHs : null, endH: last && cB && cB.type === 'end' ? cB.out + Math.PI : null, bbox: bb, straighten: RE.straightenOpts(v.straight || 'high', P.width), guide: extra.guide || null, guideW: v.guideW === 'low' ? 0.5 : v.guideW === 'high' ? 6 : 1.5, margin: +v.margin > 0 ? +v.margin : undefined, earthW });
      els.push(...r.AL.els.map(e => { const o = { ...e }; delete o.s0; delete o.s1; return o; }));
      const endA = RE.alignAt(r.AL, r.AL.length); startH = endA.h; zCur = r.zEnd; totalIter += r.iter;
      info = info ? { ...r, length: info.length + r.length, gradeMax: Math.max(info.gradeMax, r.gradeMax), maxCut: Math.max(info.maxCut, r.maxCut), maxFill: Math.max(info.maxFill, r.maxFill), minR: Math.min(info.minR, r.minR), overlaps: [...info.overlaps, ...r.overlaps] } : r;
    }
  } catch (e) { toast(e.message, 'error'); emitLog('Rute otomatis gagal: ' + e.message); return null; }
  // profil akhir seluruh rute: optimal, ujung tetap
  const AL = RE.alignFromEls(RE.mergeEls(els));
  const iv = Math.max(2, Math.min(10, AL.length / 300)); const Ss = []; for (let s = 0; s < AL.length; s += iv) Ss.push(s); Ss.push(AL.length);
  const zg = Ss.map(s => { const a = RE.alignAt(AL, s); return zAt(a.x, a.y) ?? zA; });
  // sudut lereng dari templat panel (bukan default 60° / 37°), full bench + timbunan dari galian terdekat, lalu lengkung K
  const c = RW.cfg, popt = { G: G * 0.999, zs: zA, ze: zB, W: P.width, xs: RE.crossSlopes(AL, Ss, zAt, P.width), maxD: Math.max(5, +c.maxD || 150),
    aCut: c.cutBench ? RE.overallAngle(c.cutRows, 60) : +c.cutA || 60, aFill: c.fillBench ? RE.overallAngle(c.fillRows, 37) : +c.fillA || 37 };
  let Z = (v.prof === 'optimal' ? RE.optimizeProfile(Ss, zg, popt)
    : RE.cutFirstProfile(Ss, zg, { ...popt, fullBench: Math.max(1, +c.fbSlope || 55) / 100, fbEdge: c.bund === 'none' ? 0.5 : bundFoot(c, P) + 0.5 }, { swell: +c.swell || 1, dmax: Math.max(10, +c.haulMax || 250) }))
    || RE.gradeClip(Ss, Ss.map((s) => zA + (zB - zA) * s / AL.length), G, true, true);
  const K = { crest: P.Kc, sag: P.Ks }, Lvc = Math.max(10, P.V / 2);
  const prof = RE.vcProfile(RE.fitVerticalK(RE.profileVPI(Ss, Z, 0.1), K, Lvc), K, Lvc).zAt;
  { const Zk = Ss.map(prof); Z = Zk; }
  const dens = RE.densify(AL, prof, 5);
  dens[0][0] = A.p[0]; dens[0][1] = A.p[1]; dens[dens.length - 1][0] = B.p[0]; dens[dens.length - 1][1] = B.p[1];   // ujung tepat di titik klik
  checkpoint();
  let ly, it;
  const ptsOut = dens.map((p, i) => [p[0], p[1], p[2], i === 0 ? 'awal' : i === dens.length - 1 ? 'akhir' : '']);
  if (v.merge && cA && cA.type === 'end' && !isLocked(cA.layer)) {
    ly = cA.layer; it = cA.item;
    if (cA.atEnd) it.pts.push(...ptsOut.slice(1).map(p => [p[0], p[1], p[2], p[3] === 'akhir' ? 'akhir' : 'as'])); else it.pts.unshift(...ptsOut.slice(1).reverse().map(p => [p[0], p[1], p[2], 'as']));
    delete it.align;
  } else {
    ly = addLayer(`Rute jalan ${fmt(G * 100, 0)}%`); ly.color = '#38bdf8';
    it = addItem(ly, { type: 'line', sn: RW.out.sn.cl || 11, closed: false, pts: ptsOut });
    const sig = ptsOut.length + ':' + ptsOut[0][0].toFixed(3) + ':' + ptsOut.at(-1)[1].toFixed(3);
    it.align = { sig, els: AL.els.map(e => { const o = { ...e }; delete o.s0; delete o.s1; return o; }), S: dens.map(p => p[3]) };
  }
  S.activeLayerId = ly.id; setSel([{ layer: ly, item: it }]); emit('changed'); emit('selection'); emit('zoom-sel');
  let gmax = 0; for (let i = 1; i < Ss.length; i++) gmax = Math.max(gmax, Math.abs(Z[i] - Z[i - 1]) / Math.max(1e-9, Ss[i] - Ss[i - 1]));
  const msg = `Rute ${fmt(AL.length, 1)} m (lurus ${fmt(D, 1)} m) • Z ${fmt(Z[0], 2)} → ${fmt(Z[Z.length - 1], 2)} (target ${fmt(zB, 2)}) • grade maks ${fmt(gmax * 100, 2)} % • R terkecil ${fmt(isFinite(info.minR) ? info.minR : 0, 1)} m${info.overlaps.length ? ' • ⚠ ada bagian jalan yang berdekatan (cek tumpang tindih badan jalan)' : ''}${extra.guide ? (info.guideW === 0 ? ' • ⚠ garis panduan tidak bisa diikuti dengan grade ini — rute dicari bebas' : ' • mengikuti garis panduan') : ''}`;
  toast(msg, 'ok'); emitLog('Rute otomatis: ' + msg);
  if (+v.shift >= 0 && v.shift !== '') RW.cfg.shiftMax = +v.shift;
  if (v.open !== false) { RW.src = { layer: ly, item: it }; RW.cfg.profMode = v.prof === 'optimal' ? 'string' : 'cutfirst'; RW.cfg.zeMode = 'string'; RW.cfg.zs = ''; save(); open(); }
  return { layer: ly, item: it, AL, Z, Ss, info, iter: totalIter };
}
function emitLog(m) { try { emit('log', m); } catch { } }
