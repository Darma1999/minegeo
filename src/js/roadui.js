// MineGeo - DESAIN JALAN (UI): panel melayang "Desain jalan" + alat RUTE otomatis interaktif
// Kendaraan & kecepatan rencana → parameter otomatis (bisa diubah manual) → alinemen halus (busur, R min) → profil
// (ikut string / grade / optimal) → penampang (crossfall, superelevasi + transisi, pelebaran, tanggul, parit, lereng
// berjenjang) → string feature line + DTM desain + volume & laporan penampang.
import { S, emit, addLayer, addItem, addDTM, getDTM, activeLayer, checkpoint, selItems, setSel, isLocked } from './state.js';
import { floatPanel, toast, esc, fmt, form, message } from './ui.js';
import { tinIndexOf } from './view.js';
import * as RE from './roadeng.js';
import { hybridRoute } from './roadroute.js';

const LS = 'mg-road';
const load = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(LS, JSON.stringify({ inp: RW.inp, man: RW.man, cfg: RW.cfg, out: RW.out })); } catch { } };
const L0 = load();
export const RW = {
  open: false, src: null, res: null, err: '', follow: true, preview: true, sta: 0,
  inp: { vehicle: 'hd785', speed: 30, lanes: 2, surface: 'gravel', veh: {}, ...(L0.inp || {}) },
  man: { ...(L0.man || {}) },
  cfg: { interval: 5, tol: 0.25, mode: 'crown', superOn: true, widen: true, profMode: 'string', grade: 8, zs: '', zeMode: 'string', swell: 1.2,
    cutBench: true, fillBench: true, cutRows: [{ h: 10, a: 60, w: 5 }], fillRows: [{ h: 10, a: 37, w: 5 }], cutA: 60, fillA: 37, maxD: 150,
    bund: 'fill', ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, dtm: '', straighten: 'off', benchMode: 'rel', benchRef: 0, benchHc: 10, benchHf: 10, benchMinH: 1, fillMaxH: 30, wallA: 70, ...(L0.cfg || {}) },
  out: { layer: 'new', name: 'Desain jalan', dtm: true, final: true, sn: { cl: 11, eop: 10, bund: 13, ditch: 14, crest: 15, toe: 16, day: 12 }, ...(L0.out || {}) }
};
export const HOOKS = { pickPoint: null, lastSnap: null, cancelPick: null };
const PARAMS = [
  { k: 'width', label: 'Lebar jalan', u: 'm', d: 2, hint: '2 lajur: 3,5 × lebar truk; 1 lajur: 2 × (Cat / MSHA)' },
  { k: 'Rmin', label: 'Jari-jari tikungan min', u: 'm', d: 1, hint: 'R = V² / (127 (e + f))' },
  { k: 'Rsw', label: 'Jari-jari tikungan balik', u: 'm', d: 1, hint: 'switchback: jari-jari belok truk + ½ lebar + ruang aman' },
  { k: 'maxGrade', label: 'Grade maksimum', u: '%', d: 1, hint: 'jalan angkut umumnya 8–10 %' },
  { k: 'nc', label: 'Crossfall normal', u: '%', d: 1, hint: 'kerikil 3 %, aspal 2 %, licin 4 %' },
  { k: 'emax', label: 'Superelevasi maks', u: '%', d: 1, hint: 'umum 6 %; daerah licin lebih kecil' },
  { k: 'bund', label: 'Tinggi tanggul pengaman', u: 'm', d: 2, hint: '≈ ½ diameter ban (setinggi as roda)' }
];
const surfaces = () => S.project.dtms.filter(d => !d.solid && d.tris && d.tris.length);
const curDTM = () => { const ds = surfaces(); return (RW.cfg.dtm !== '' ? ds.find(d => String(d.id) === String(RW.cfg.dtm)) : null) || ds.find(d => d.visible) || ds[0] || null; };
const srcOk = () => { const s = RW.src; if (!s) return false; if (s.layer.items.includes(s.item) && S.project.layers.includes(s.layer)) return true; const L = S.project.layers.find(l => l.id === s.layer.id), it = L && L.items.find(i => i.id === s.item.id); if (L && it) { RW.src = { layer: L, item: it }; return true; } return false; };
function takeSelection() { const a = selItems().filter(x => x.item.type === 'line' && !x.item.closed && x.item.pts.length >= 2 && !x.layer.road); /* abaikan string hasil desain jalan */ if (a.length) { const s = a[a.length - 1]; if (!RW.src || RW.src.item !== s.item) { RW.src = s; return true; } } return false; }

// ---------- hitung ----------
export function compute() {
  RW.err = ''; RW.res = null;
  if (!srcOk()) { RW.err = 'Pilih garis as jalan (garis terbuka)'; return null; }
  const it = RW.src.item, pts = it.pts;
  const d = curDTM(); if (!d) { RW.err = 'Butuh DTM topografi untuk lereng samping'; return null; }
  const ix = tinIndexOf(d), zAt = (x, y) => ix.zAt(x, y);
  const P = RE.designParams(RW.inp, RW.man), c = RW.cfg;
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
  // profil
  const G = P.maxGrade / 100, K = { crest: P.Kc, sag: P.Ks }, Lvc = Math.max(10, P.V / 2);
  const zs = c.zs !== '' && isFinite(+c.zs) ? +c.zs : src.at(0);
  let prof, profInfo = '';
  if (c.profMode === 'grade') { const g = (+c.grade || 0) / 100; prof = (s) => zs + g * s; profInfo = `grade tetap ${fmt(+c.grade, 2)} %`; }
  else if (c.profMode === 'optimal' || c.profMode === 'balance') {
    const iv = Math.max(5, +c.interval || 5), Ss = []; for (let s = 0; s < AL.length; s += iv) Ss.push(s); Ss.push(AL.length);
    const zg = Ss.map(s => { const a = RE.alignAt(AL, s); return zAt(a.x, a.y) ?? src.at(s); });
    const ze = c.zeMode === 'string' ? src.at(AL.length) : null;
    // sudut lereng keseluruhan (dengan berm) + kemiringan melintang tanah → profil menghindari timbunan yang tidak bertemu tanah
    const opt = { G, zs, ze, W: P.width, aCut: c.cutBench ? RE.overallAngle(c.cutRows, 60) : c.cutA, aFill: c.fillBench ? RE.overallAngle(c.fillRows, 37) : c.fillA, xs: RE.crossSlopes(AL, Ss, zAt, P.width), maxD: Math.max(5, +c.maxD || 150) };
    let Z = RE.optimizeProfile(Ss, zg, opt);
    if (Z && c.profMode === 'balance') {
      const vol = (Zx) => Zx.cut * (+c.swell || 1) - Zx.fill;
      let lo = -0.9, hi = 0.9; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, Zm = RE.optimizeProfile(Ss, zg, { ...opt, wCut: 1 + m, wFill: 1 - m, dz: 0.1 }); if (!Zm) break; Z = Zm; if (vol(Zm) > 0) lo = m; else hi = m; }
    }
    if (!Z) { RW.err = `Profil tidak bisa dibuat: beda tinggi terlalu besar untuk grade ${P.maxGrade} % pada panjang ${fmt(AL.length, 0)} m`; Z = RE.gradeClip(Ss, Ss.map(s => src.at(s)), G, true, false); }
    const vp = RE.vcProfile(RE.profileVPI(Ss, Z, 0.1), K, Lvc); prof = vp.zAt; profInfo = `optimal${c.profMode === 'balance' ? ' seimbang' : ''} • ${vp.vc.length} lengkung vertikal`;
  } else {
    const Sx = [], Zx = []; const step = Math.max(2, AL.length / 600); for (let s = 0; s < AL.length; s += step) { Sx.push(s); Zx.push(src.at(s)); } Sx.push(AL.length); Zx.push(src.at(AL.length));
    if (c.zs !== '' && isFinite(+c.zs)) { const dz0 = zs - Zx[0]; for (let i = 0; i < Zx.length; i++) Zx[i] += dz0; }
    const vp = RE.vcProfile(RE.profileVPI(Sx, Zx, 0.05), K, Lvc); prof = vp.zAt; profInfo = `ikut Z string • ${vp.vc.length} lengkung vertikal`;
  }
  const T = {
    W: P.width, bund: c.bund, bundH: P.bund, bundM: 1.5, ditch: c.ditch, ditchD: +c.ditchD || 0, ditchW: +c.ditchW || 1.5, ditchB: Math.max(0, +c.ditchB || 0), maxD: Math.max(5, +c.maxD || 150),
    fillMaxH: Math.max(0, +c.fillMaxH || 0), wallFill: Math.max(0, Math.min(89, +c.wallA || 0)),
    cut: c.cutBench ? { rows: c.cutRows.filter(r => +r.h > 0 || c.benchMode === 'abs') } : { a: +c.cutA || 60 }, fill: c.fillBench ? { rows: c.fillRows.filter(r => +r.h > 0 || c.benchMode === 'abs') } : { a: +c.fillA || 37 }
  };
  // jenjang datar di elevasi tetap (ref + n·interval) atau relatif terhadap tepi jalan (ΔZ tetap)
  if (c.benchMode === 'abs') {
    const ref = isFinite(+c.benchRef) ? +c.benchRef : 0, minH = Math.max(0, +c.benchMinH || 0);
    if (T.cut.rows) T.cut.lev = { ref, H: Math.max(0.1, +c.benchHc || 10), minH };
    if (T.fill.rows) T.fill.lev = { ref, H: Math.max(0.1, +c.benchHf || 10), minH };
  }
  let C;
  try { C = RE.buildCorridor({ AL, zAt, P, T, profile: prof, interval: c.interval, mode: c.mode, superOn: c.superOn, widen: c.widen, swell: +c.swell || 1 }); }
  catch (e) { RW.err = 'Koridor gagal: ' + e.message; return null; }
  RW.res = { P, AL, C, prof, profInfo, T, zAt, dtm: d };
  return RW.res;
}

// ---------- terapkan ----------
const CODE = (code) => {
  const m = /^(.*)@([-\d.]+)$/.exec(code.replace(/_(L|R)$/, ''));
  if (m) { const r = CODE(m[1]); return [r[0], r[1] + ' ' + m[2]]; }      // jenjang elevasi tetap: "crest 110"
  const c = code.replace(/_(L|R)$/, ''); const o = RW.out.sn;
  if (c === 'CL') return [o.cl, 'as']; if (c === 'EOP') return [o.eop, 'tepi']; if (c === 'BUND') return [o.bund, 'tanggul']; if (c === 'BUNDO') return [o.bund, 'kaki tanggul'];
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
  let dtm = null, fin = null;
  if (RW.out.dtm) { try { const T = RE.corridorTIN(r.C.feats, r.C); if (T.tris.length) dtm = addDTM(`DTM ${ly.name}`, T.pts, T.tris); } catch (e) { toast('DTM desain gagal: ' + e.message, 'warn'); } }
  // DTM akhir = topo + desain (tanpa lubang: di luar daerah desain tetap permukaan topo)
  if (RW.out.final && r.C.inside && r.dtm) { try { const M = RE.mergedTIN(r.C.feats, r.C, r.dtm); if (M.tris.length) fin = addDTM(`DTM akhir ${ly.name} (topo + desain)`, M.pts, M.tris); } catch (e) { toast('DTM akhir gagal: ' + e.message, 'warn'); } }
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection');
  const C = r.C;
  toast(`Desain jalan: ${made.length} string → layer "${ly.name}"${dtm ? ' + DTM desain' : ''}${fin ? ' + DTM akhir (topo + desain)' : ''} • galian ${fmt(C.cut, 0)} m³, timbunan ${fmt(C.fill, 0)} m³${C.issues.length ? ` • ${C.issues.length} peringatan` : ''}`, C.issues.length ? 'warn' : 'ok');
  return { layer: ly, items: made, dtm, final: fin };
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
let openSec = { veh: true, al: false, prof: false, sec: false, out: false };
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
  const c = RW.cfg, I = RW.inp, P = RE.designParams(I, RW.man);
  const sc = el.querySelector('.rbody')?.scrollTop || 0, foc = document.activeElement && el.contains(document.activeElement) ? (document.activeElement.dataset.k || document.activeElement.dataset.row) : null;
  const it = srcOk() ? RW.src.item : null;
  const veh = { ...(RE.VEHICLES.find(v => v.id === I.vehicle) || RE.VEHICLES[0]), ...(I.vehicle === 'custom' ? I.veh : {}) };
  const ds = surfaces();
  let summary = '';
  if (R) {
    const C = R.C, cv = R.AL.curves, bad = cv.filter(x => x.below && !x.switchback).length;
    summary = `<div class="rsum"><div><b>${fmt(R.AL.length, 1)} m</b> panjang • ${cv.length} tikungan${bad ? ` (<span class="rerr">${bad} di bawah R min</span>)` : ''} • grade maks <b>${fmt(Math.abs(C.gradeMax), 2)} %</b></div>
      <div>Galian <b>${fmt(C.cut, 0)} m³</b> • timbunan <b>${fmt(C.fill, 0)} m³</b> • netto ${fmt(C.cut * (+c.swell || 1) - C.fill, 0)} m³ (swell ${fmt(+c.swell || 1, 2)})</div>
      <div class="muted small">${C.stations.length} stasiun • profil ${esc(R.profInfo)}${RW.straightInfo ? ' • ' + esc(RW.straightInfo) : ''} • ${ms.toFixed(0)} ms</div>
      ${C.issues.length ? `<ul class="rissues">${C.issues.slice(0, 6).map(x => `<li>⚠ ${esc(x.msg)}</li>`).join('')}${C.issues.length > 6 ? `<li class="muted">… ${C.issues.length - 6} lainnya (lihat laporan)</li>` : ''}</ul>` : '<div class="rok">✓ Semua tikungan, grade dan lereng memenuhi parameter</div>'}</div>`;
  } else summary = `<div class="rsum"><span class="rerr">${esc(RW.err)}</span></div>`;
  const curvesTab = R && R.AL.curves.length ? `<table class="rtab rcurves"><tr><th>#</th><th>Sta</th><th>Δ (°)</th><th>R (m)</th><th>e (%)</th><th>Aman</th></tr>${R.AL.curves.slice(0, 80).map((cv, i) => { const z = R.C.SC.list[i]; const v = RE.safeSpeed(cv.R, (z ? z.e : P.nc / 100), P.f); return `<tr class="${cv.below && !cv.switchback ? 'bad' : ''}"><td>${i + 1}${cv.switchback ? ' ↩' : ''}</td><td>${fmt(cv.s0, 1)}</td><td>${fmt(Math.abs(cv.delta) * 180 / Math.PI, 1)}</td><td>${fmt(cv.R, 1)}</td><td>${fmt((z ? z.e : 0) * 100, 1)}</td><td>${fmt(v, 0)} km/j</td></tr>`; }).join('')}</table>` : '<p class="muted small">Belum ada tikungan.</p>';
  el.innerHTML = `<div class="sphead"><b>Desain jalan</b><span class="muted small">ROAD</span><span class="grow"></span><button class="spx ib" data-a="close" title="Tutup (Esc)">✕</button></div>
  <div class="rbody">
    <div class="rsrc"><div>${it ? `As jalan: <b>string ${it.sn}</b> — ${it.pts.length} titik, layer ${esc(RW.src.layer.name)}${it.align ? ' <span class="rbadge">rute otomatis</span>' : ''}` : '<span class="rerr">Belum ada garis as jalan — pilih garis lalu "Pakai seleksi", atau buat dengan Rute otomatis</span>'}</div>
      <div class="row"><button class="chip" data-a="usesel">Pakai seleksi</button><button class="chip" data-a="route" title="Klik titik awal & akhir di peta — rute dicari otomatis (ROUTE)">🧭 Rute otomatis…</button>${chk('follow', RW.follow, 'Ikuti seleksi')}${chk('preview', RW.preview, 'Pratinjau')}</div></div>
    <details data-sec="veh" ${openSec.veh ? 'open' : ''}><summary>Kendaraan & kecepatan rencana</summary>
      <div class="rgrid">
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
      <p class="muted small">Nilai "otomatis" dihitung dari kendaraan & kecepatan. Ubah angkanya untuk mengisi manual; klik "manual ↺" untuk kembali otomatis.</p>
    </details>
    <details data-sec="al" ${openSec.al ? 'open' : ''}><summary>Alinemen horizontal & superelevasi</summary>
      <div class="rgrid">
        <label class="rf">Interval stasiun (m) ${num('cfg.interval', c.interval)}</label>
        <label class="rf" title="Toleransi penyederhanaan garis sumber menjadi titik PI">Toleransi PI (m) ${num('cfg.tol', c.tol)}</label>
        <label class="rf">Crossfall normal ${sel('cfg.mode', c.mode, [['crown', 'Punggung (dua arah)'], ['left', 'Satu arah — miring ke kiri'], ['right', 'Satu arah — miring ke kanan']])}</label>
        <label class="rf" title="Tikungan / belokan kecil diganti garis lurus selama jalan baru tetap dekat garis asli — lebih mudah dibuat di lapangan">Luruskan lekukan kecil ${sel('cfg.straighten', c.straighten, [['off', 'Tidak (ikuti garis)'], ['low', 'Sedikit (< 8°, geser ≤ ¼ lebar)'], ['mid', 'Sedang (< 15°, geser ≤ ½ lebar)'], ['high', 'Kuat (< 30°, geser ≤ 1 lebar jalan)']])}</label>
        <div class="rf">${chk('cfg.superOn', c.superOn, 'Superelevasi di tikungan')}${chk('cfg.widen', c.widen, 'Pelebaran di tikungan')}</div>
      </div>
      ${curvesTab}
    </details>
    <details data-sec="prof" ${openSec.prof ? 'open' : ''}><summary>Profil memanjang</summary>
      <div class="rgrid">
        <label class="rf">Profil ${sel('cfg.profMode', c.profMode, [['string', 'Ikut Z garis (+ lengkung vertikal)'], ['optimal', 'Optimal — galian / timbunan minimum'], ['balance', 'Optimal seimbang (cut = fill)'], ['grade', 'Grade tetap']])}</label>
        ${c.profMode === 'grade' ? `<label class="rf">Grade (%) — negatif turun ${num('cfg.grade', c.grade)}</label>` : ''}
        <label class="rf">Z awal (kosong = dari garis) ${num('cfg.zs', c.zs)}</label>
        ${c.profMode === 'optimal' || c.profMode === 'balance' ? `<label class="rf">Z akhir ${sel('cfg.zeMode', c.zeMode, [['string', 'Tetap = Z ujung garis'], ['free', 'Bebas (dioptimalkan)']])}</label>` : ''}
        <label class="rf">Faktor kembang (swell) ${num('cfg.swell', c.swell)}</label>
      </div>
    </details>
    <details data-sec="sec" ${openSec.sec ? 'open' : ''}><summary>Penampang: tanggul, parit, lereng samping</summary>
      <div class="rgrid">
        <label class="rf">Tanggul pengaman ${sel('cfg.bund', c.bund, [['fill', 'Di sisi timbunan (tepi jurang)'], ['both', 'Kedua sisi'], ['none', 'Tidak ada']])}</label>
        <label class="rf">Parit ${sel('cfg.ditch', c.ditch, [['cut', 'Di sisi galian'], ['none', 'Tidak ada']])}</label>
        ${c.ditch === 'cut' ? `<label class="rf">Kedalaman parit (m) ${num('cfg.ditchD', c.ditchD)}</label><label class="rf" title="Lebar bukaan parit di permukaan jalan">Lebar atas parit (m) ${num('cfg.ditchW', c.ditchW)}</label><label class="rf" title="Lebar dasar parit (trapesium); 0 = bentuk V">Lebar dasar parit (m) ${num('cfg.ditchB', c.ditchB)}</label>` : ''}
        <label class="rf">DTM tanah ${sel('cfg.dtm', c.dtm, [['', ds.length ? 'DTM tampil pertama' : '— belum ada DTM —'], ...ds.map(d => [d.id, d.name])])}</label>
        <label class="rf">Jarak cari daylight maks (m) ${num('cfg.maxD', c.maxD)}</label>
        <label class="rf" title="Timbunan yang lebih tinggi dari ini (tanah hampir sejajar lereng) diganti lereng tanpa berm / dinding penahan. 0 = tanpa batas">Tinggi timbunan maks (m) ${num('cfg.fillMaxH', c.fillMaxH)}</label>
        <label class="rf" title="Bila lereng timbunan tidak bisa bertemu tanah (tanah lebih curam dari lereng): dinding penahan / timbunan batu dengan sudut ini sampai tanah. 0 = tidak (lereng dibiarkan menggantung)">Sudut dinding penahan (°) ${num('cfg.wallA', c.wallA)}</label>
      </div>
      <div class="rgrid rbmode">
        <label class="rf">Elevasi jenjang ${sel('cfg.benchMode', c.benchMode, [['rel', 'Ikut elevasi jalan (ΔZ tetap dari tepi jalan)'], ['abs', 'Elevasi tetap — jenjang datar (ref + n × interval)']])}</label>
        ${c.benchMode === 'abs' ? `<label class="rf">Elevasi acuan (m) ${num('cfg.benchRef', c.benchRef)}</label>
        <label class="rf">Interval elevasi galian (m) ${num('cfg.benchHc', c.benchHc)}</label><label class="rf">Interval elevasi timbunan (m) ${num('cfg.benchHf', c.benchHf)}</label>
        <label class="rf" title="Bila sisa tinggi dari tepi jalan ke elevasi jenjang terdekat lebih kecil dari ini, lereng pertama langsung ke elevasi jenjang berikutnya">Tinggi min lereng pertama (m) ${num('cfg.benchMinH', c.benchMinH)}</label>` : ''}
      </div>
      <p class="muted small">${c.benchMode === 'abs' ? `Crest / berm tepat di elevasi ${fmt(+c.benchRef || 0, 1)} ± n × interval di semua stasiun (garis datar, berhenti di tempat ramp memotong elevasi itu). Lereng pertama dari tepi jalan setinggi sisa ke elevasi jenjang terdekat.` : 'Tinggi jenjang dihitung dari tepi jalan, jadi crest / toe ikut naik-turun sejajar jalan (ramp).'}</p>
      <div class="rsides"><div class="rside"><b>Lereng GALIAN</b> ${chk('cfg.cutBench', c.cutBench, 'berjenjang')}${c.cutBench ? rowsTab('cut', c.cutRows, c.benchMode === 'abs') : `<label class="rf">Sudut (°) ${num('cfg.cutA', c.cutA)}</label>`}</div>
      <div class="rside"><b>Lereng TIMBUNAN</b> ${chk('cfg.fillBench', c.fillBench, 'berjenjang')}${c.fillBench ? rowsTab('fill', c.fillRows, c.benchMode === 'abs') : `<label class="rf">Sudut (°) ${num('cfg.fillA', c.fillA)}</label>`}</div></div>
    </details>
    <details data-sec="out" ${openSec.out ? 'open' : ''}><summary>Hasil</summary>
      <div class="rgrid">
        <label class="rf">Simpan ke ${sel('out.layer', RW.out.layer, [['new', 'Layer baru'], ['active', 'Layer aktif']])}</label>
        ${RW.out.layer === 'new' ? `<label class="rf">Nama layer <input type="text" data-k="out.name" value="${esc(RW.out.name)}"></label>` : ''}
      </div>
      <div class="rgrid r4">${[['cl', 'As'], ['eop', 'Tepi'], ['bund', 'Tanggul'], ['ditch', 'Parit'], ['crest', 'Crest'], ['toe', 'Toe'], ['day', 'Daylight']].map(([k, l]) => `<label class="rf">No. string ${l} ${num('sn.' + k, RW.out.sn[k])}</label>`).join('')}</div>
      ${chk('out.dtm', RW.out.dtm, 'Buat DTM desain (badan jalan + lereng saja)')}
      ${chk('out.final', RW.out.final, 'Buat DTM akhir (topo + desain digabung, tanpa lubang)')}
    </details>
    ${summary}
    <div class="rbtns"><button class="btn" data-a="report" ${R ? '' : 'disabled'}>Laporan & penampang…</button><button class="btn primary" data-a="apply" ${R ? '' : 'disabled'}>Buat jalan</button></div>
  </div>`;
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
  else if (a === 'out') RW.out[b] = v;
  else if (a === 'sn') RW.out.sn[b] = +v;
  else if (a === 'follow') RW.follow = v; else if (a === 'preview') RW.preview = v;
  save();
}
function val(t) { if (t.type === 'checkbox') return t.checked; if (t.type === 'number') { if (t.value === '') return ''; const v = parseFloat(t.value); return isFinite(v) ? v : null; } return t.value; }
function onChange(e) {
  const t = e.target;
  if (t.dataset.row) { const [key, i, f] = t.dataset.row.split(':'); const v = parseFloat(t.value); if (!isFinite(v)) return; RW.cfg[key + 'Rows'][+i][f] = v; save(); render(); return; }
  const k = t.dataset.k; if (!k) return; const v = val(t); if (v === null) return;
  if (k === 'inp.vehicle' && v === 'custom' && !Object.keys(RW.inp.veh || {}).length) { const p = RE.VEHICLES.find(x => x.id === RW.inp.vehicle) || RE.VEHICLES[0]; RW.inp.veh = { width: p.width, wb: p.wb, turnR: p.turnR, tyre: p.tyre }; }
  setPath(k, v); render();
}
function onInput(e) { const t = e.target; if (t.dataset.k === 'out.name') { RW.out.name = t.value; save(); } }
async function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.reset) { delete RW.man[b.dataset.reset]; save(); render(); return; }
  if (b.dataset.add) { const k = b.dataset.add + 'Rows'; const last = RW.cfg[k][RW.cfg[k].length - 1]; RW.cfg[k].push({ ...last }); save(); render(); return; }
  if (b.dataset.del) { const [key, i] = b.dataset.del.split(':'); RW.cfg[key + 'Rows'].splice(+i, 1); save(); render(); return; }
  const a = b.dataset.a;
  if (a === 'close') close();
  else if (a === 'usesel') { RW.src = null; takeSelection(); render(); }
  else if (a === 'apply') apply();
  else if (a === 'report') report();
  else if (a === 'route') routeTool();
}

// ---------- pratinjau di peta ----------
const COL = (code) => { const c = code.replace(/_(L|R)$/, ''); return c === 'CL' ? ['#38bdf8', 1.6, [7, 5]] : c === 'EOP' ? ['#60a5fa', 2.2] : /^BUND/.test(c) ? ['#f59e0b', 1.6] : /^DITCH/.test(c) ? ['#14b8a6', 1.4] : /^CREST/.test(c) ? ['#f97316', 1.6] : /^TOE/.test(c) ? ['#22c55e', 1.6] : c === 'DAY' ? ['#eab308', 1.8] : ['#a3a3a3', 1]; };
export function drawPreview(ctx, v) {
  if (!RW.open || !RW.preview || !RW.res) return;
  const R = RW.res;
  const line = (P, col, w, dash) => { if (!P || P.length < 2) return; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); P.forEach((p, i) => { const q = v.project(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); };
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const f of R.C.feats) { const [c, w, d] = COL(f.code); line(f.pts, c, w, d); }
  // tikungan di bawah R min & masalah
  for (const cv of R.AL.curves) if (cv.below && !cv.switchback) { const P = []; for (let s = cv.s0; s <= cv.s1; s += Math.max(0.5, (cv.s1 - cv.s0) / 20)) { const a = RE.alignAt(R.AL, s); P.push([a.x, a.y, R.prof(s)]); } line(P, '#ef4444', 5); }
  ctx.setLineDash([]); ctx.fillStyle = '#ef4444';
  for (const st of R.C.stations) if (st.sec.missL || st.sec.missR) { const q = v.project([st.x, st.y, st.z]); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, Math.PI * 2); ctx.fill(); }
  { const f0 = ctx.fillStyle; ctx.fillStyle = '#a78bfa'; for (const st of R.C.stations) if ((st.sec.fbL === 'wall' || st.sec.fbR === 'wall') && !(st.sec.missL || st.sec.missR)) { const q = v.project([st.x, st.y, st.z]); ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = f0; }
  ctx.restore();
}

// ---------- laporan & penampang ----------
export async function report() {
  const R = RW.res || compute(); if (!R) { toast(RW.err || 'Belum ada desain', 'warn'); return; }
  const C = R.C, st = C.stations, P = R.P;
  const el = document.createElement('div'); el.className = 'road-report';
  let k = Math.min(RW.sta || 0, st.length - 1);
  const svgSec = (i) => {
    const s = st[i], L = s.sec.line, w = 640, h = 240;
    const nx = s.sec.nx, ny = s.sec.ny;
    const u0 = L[0].u - 5, u1 = L[L.length - 1].u + 5;
    const gpts = []; for (let u = u0; u <= u1; u += (u1 - u0) / 160) { const z = R.zAt(s.x - nx * u, s.y - ny * u); if (z != null) gpts.push([u, z]); }
    const zs = [...L.map(p => p.z), ...gpts.map(p => p[1])]; let z0 = Math.min(...zs), z1 = Math.max(...zs); const pad = (z1 - z0) * 0.15 + 1; z0 -= pad; z1 += pad;
    const sx = (w - 40) / (u1 - u0), sy = (h - 30) / (z1 - z0), sc = Math.min(sx, sy * 4);
    const X = (u) => 20 + (u - u0) * sx, Y = (z) => h - 15 - (z - z0) * (h - 30) / (z1 - z0);
    void sc;
    return `<svg viewBox="0 0 ${w} ${h}" class="rsvg"><rect x="0" y="0" width="${w}" height="${h}" fill="none"/>
      <polyline points="${gpts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#a16207" stroke-width="1.6"/>
      <polyline points="${L.map(p => `${X(p.u).toFixed(1)},${Y(p.z).toFixed(1)}`).join(' ')}" fill="none" stroke="#38bdf8" stroke-width="2"/>
      ${L.filter(p => /CREST|TOE|DAY|EOP|BUND$|DITCH$/.test(p.code)).map(p => `<circle cx="${X(p.u).toFixed(1)}" cy="${Y(p.z).toFixed(1)}" r="2.6" fill="${COL(p.code)[0]}"/>`).join('')}
      <line x1="${X(0)}" y1="10" x2="${X(0)}" y2="${h - 12}" stroke="#64748b" stroke-dasharray="3 3"/>
      <text x="${w - 8}" y="14" text-anchor="end" font-size="9" fill="currentColor">Sta ${fmt(s.s, 2)} • Z desain ${fmt(s.z, 2)} • tanah ${fmt(s.zg, 2)} • e ${fmt(s.e * 100, 1)} %</text>
      <text x="8" y="${h - 3}" font-size="8.5" fill="currentColor">galian ${fmt(s.sec.cutA, 2)} m² • timbunan ${fmt(s.sec.fillA, 2)} m² (VE ×${fmt((h - 30) / (z1 - z0) / sx, 1)})</text></svg>`;
  };
  const rows = st.filter((s, i) => i % Math.max(1, Math.ceil(st.length / 400)) === 0).map(s => `<tr><td>${fmt(s.s, 2)}</td><td>${fmt(s.z, 2)}</td><td>${s.zg == null ? '-' : fmt(s.zg, 2)}</td><td>${fmt(s.gL * 100, 1)} / ${fmt(s.gR * 100, 1)}</td><td>${fmt(s.sec.cutA, 2)}</td><td>${fmt(s.sec.fillA, 2)}</td><td>${fmt(s.cumCut, 0)}</td><td>${fmt(s.cumFill, 0)}</td><td>${fmt(s.mass, 0)}</td><td>${s.sec.missL || s.sec.missR ? '⚠' : ''}${s.sec.fbL === 'wall' || s.sec.fbR === 'wall' ? ' dinding' : s.sec.fbL === 'flat' || s.sec.fbR === 'flat' ? ' tanpa berm' : ''}</td></tr>`).join('');
  const draw = () => {
    el.innerHTML = `<div class="rrep-top"><div><b>Panjang</b> ${fmt(R.AL.length, 2)} m • <b>tikungan</b> ${R.AL.curves.length} • <b>galian</b> ${fmt(C.cut, 0)} m³ • <b>timbunan</b> ${fmt(C.fill, 0)} m³ • <b>grade maks</b> ${fmt(Math.abs(C.gradeMax), 2)} %</div>
      <div class="muted small">Kendaraan: ${esc(P.veh.name)} • ${fmt(P.V, 0)} km/jam • lebar ${fmt(P.width, 2)} m • R min ${fmt(P.Rmin, 1)} m • superelevasi maks ${fmt(P.emax, 1)} % • crossfall ${fmt(P.nc, 1)} %</div></div>
      ${C.issues.length ? `<ul class="rissues">${C.issues.map(x => `<li>⚠ ${esc(x.msg)}</li>`).join('')}</ul>` : ''}
      <div class="rrep-sec"><input type="range" min="0" max="${st.length - 1}" value="${k}" data-sta class="rsl"><div class="rsecwrap">${svgSec(k)}</div></div>
      <div class="rrep-tab"><table class="rtab"><tr><th>Sta</th><th>Z desain</th><th>Z tanah</th><th>Kemiringan L / R (%)</th><th>Luas galian</th><th>Luas timbunan</th><th>Σ galian</th><th>Σ timbunan</th><th>Mass haul</th><th></th></tr>${rows}</table></div>`;
  };
  draw();
  el.addEventListener('input', (e) => { if (e.target.dataset.sta != null) { k = +e.target.value; RW.sta = k; el.querySelector('.rsecwrap').innerHTML = svgSec(k); } });
  await message('Laporan desain jalan', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Tutup', primary: true, value: true }] });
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
  let Z = RE.optimizeProfile(Ss, zg, { G: G * 0.999, zs: zA, ze: zB, W: P.width, xs: RE.crossSlopes(AL, Ss, zAt, P.width) }) || RE.gradeClip(Ss, Ss.map((s) => zA + (zB - zA) * s / AL.length), G, true, true);
  const prof = (s) => { let i = 1; while (i < Ss.length - 1 && Ss[i] < s) i++; const t = Ss[i] > Ss[i - 1] ? (s - Ss[i - 1]) / (Ss[i] - Ss[i - 1]) : 0; return Z[i - 1] + (Z[i] - Z[i - 1]) * Math.max(0, Math.min(1, t)); };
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
  if (v.open !== false) { RW.src = { layer: ly, item: it }; RW.cfg.profMode = 'string'; RW.cfg.zs = ''; save(); open(); }
  return { layer: ly, item: it, AL, Z, Ss, info, iter: totalIter };
}
function emitLog(m) { try { emit('log', m); } catch { } }
