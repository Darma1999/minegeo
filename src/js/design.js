// MineGeo - DESAIN SEDERHANA (DSG): jendela melayang interaktif
//  • Lereng berjenjang (pit / timbunan): dari garis toe / crest, offset berdasarkan tinggi jenjang, sudut lereng & lebar berm;
//    tiap jenjang bisa diubah manual, jumlah jenjang atau sampai elevasi target, keluar / ke dalam, naik / turun
//  • Jalan: lebar, posisi garis (as / tepi), elevasi ikut string atau grade %, kemiringan melintang, lereng samping ke DTM (daylight)
//  • Pratinjau langsung di peta; hasil ke layer baru / aktif, opsional DTM desain (otomatis ikut bila string diedit)
import polygonClipping from 'polygon-clipping';
import { S, emit, addLayer, addItem, addDTM, getLayer, getDTM, activeLayer, checkpoint, selItems, setSel, isLocked } from './state.js';
import { offsetPolyline } from './modify.js';
import { TinIndex } from './geom.js';
import { floatPanel, toast, esc, fmt } from './ui.js';

const D2R = Math.PI / 180;
export const DS = {
  open: false, tab: 'bench', src: null, follow: true, preview: true, res: null, err: '',
  bench: { start: 'toe', vdir: 'up', hdir: 'out', n: 3, useTarget: false, target: 0, h: 10, a: 60, w: 5, lastBerm: false, rows: [] },
  road: { width: 12, pos: 'center', zmode: 'string', grade: 8, z0: null, cross: 0, side: 'none', dtm: '', cutA: 60, fillA: 37, maxD: 150, regrade: true },
  out: { layer: 'new', name: 'Desain', snToe: 1, snCrest: 2, snEdge: 10, snCl: 11, snDay: 12, dtm: false }
};
// ---------- sumber ----------
const srcItem = () => { const s = DS.src; if (!s || !s.layer || !s.layer.items.includes(s.item)) return null; return s; };
function takeSelection() { const a = selItems().filter(x => x.item.type === 'line' && x.item.pts.length > 1); if (a.length) { DS.src = a[a.length - 1]; return true; } return false; }
const signedArea = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const zAvg = (P) => P.reduce((s, p) => s + (+p[2] || 0), 0) / P.length;
// sisi offset (+1 kanan / -1 kiri arah string): keluar / ke dalam utk garis tertutup
export function sideFor(pts, closed, hdir) {
  if (hdir === 'right') return 1; if (hdir === 'left') return -1;
  const out = closed ? (signedArea(pts) > 0 ? 1 : -1) : 1;
  return hdir === 'in' ? -out : out;
}
// bersihkan loop pada polygon hasil offset (cekung) → cincin luar; Z diambil dari offset mentah terdekat
function cleanRing(raw, inward) {
  let g; try { g = polygonClipping.union([[[...raw.map(p => [p[0], p[1]]), [raw[0][0], raw[0][1]]]]]); } catch { return [raw]; }
  if (!g.length) return [];
  const zOf = (x, y) => { let best = Infinity, z = raw[0][2]; for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); if (d < best) { best = d; z = (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)); } } return z; };
  const rings = g.map(poly => poly[0].slice(0, -1).map(p => [p[0], p[1], zOf(p[0], p[1]), '']));
  const areaRaw = Math.abs(signedArea(raw));
  // offset ke dalam: buang potongan kecil sisa lipatan (< 0,1 % luas)
  return rings.filter(r => r.length > 2 && Math.abs(signedArea(r)) > (inward ? areaRaw * 0.001 : 0)).map(r => (signedArea(r) > 0) === (signedArea(raw) > 0) ? r : r.reverse());
}
function offsetOnce(cur, closed, d, side, dz, inward) {
  const raw = offsetPolyline(cur, closed, d, side, 'dz', dz);
  if (!raw) return [];
  if (!closed) return [raw];
  return cleanRing(raw, inward);
}
// ---------- desain lereng berjenjang ----------
export function benchRows(b) {
  const n = Math.max(1, Math.min(60, b.n | 0)); const rows = (b.rows || []).slice(0, n);
  while (rows.length < n) rows.push({ h: b.h, a: b.a, w: b.w });
  return rows;
}
export function computeBench(src, b) {
  const it = src.item, closed = !!it.closed; const out = [];
  const side = sideFor(it.pts, closed, b.hdir); const up = b.vdir === 'up' ? 1 : -1;
  const inward = closed && b.hdir === 'in';
  let kind = b.start === 'crest' ? 'crest' : 'toe';
  let cur = [it.pts.map(p => [p[0], p[1], +p[2] || 0, ''])];
  out.push({ kind, pts: cur[0], closed, src: true });
  // urutan langkah: lereng (batter) lalu berm, atau berm dulu bila garis awal adalah sisi atas (naik dari crest / turun dari toe)
  const batterFirst = (kind === 'toe' && up > 0) || (kind === 'crest' && up < 0);
  const rows = benchRows(b);
  const steps = [];
  rows.forEach((r, i) => { const last = i === rows.length - 1; if (batterFirst) { steps.push({ t: 'batter', r, i }); if (!last || b.lastBerm) steps.push({ t: 'berm', r, i }); } else { steps.push({ t: 'berm', r, i }); steps.push({ t: 'batter', r, i }); } });
  let z0 = zAvg(cur[0]); let hTot = 0, dTot = 0;
  for (const st of steps) {
    let d, dz;
    if (st.t === 'batter') {
      let h = Math.max(0, +st.r.h || 0); const a = Math.max(1, Math.min(89.9, +st.r.a || 60));
      if (b.useTarget) { const rem = up * (b.target - z0); if (rem <= 1e-6) break; h = Math.min(h, rem); }
      if (!(h > 0)) continue;
      d = h / Math.tan(a * D2R); dz = up * h; hTot += h;
    } else { d = Math.max(0, +st.r.w || 0); dz = 0; if (!(d > 0)) { continue; } }
    const next = []; for (const c of cur) next.push(...offsetOnce(c, closed, d, side, dz, inward));
    if (!next.length) { DS.err = 'Offset ke dalam habis (area terlalu kecil) — jenjang berikutnya dihentikan'; break; }
    cur = next; z0 += dz; dTot += d;
    kind = st.t === 'batter' ? (up > 0 ? 'crest' : 'toe') : (up > 0 ? 'toe' : 'crest');
    cur.forEach(p => out.push({ kind, pts: p, closed, bench: st.i + 1 }));
    if (b.useTarget && Math.abs(b.target - z0) < 1e-6 && st.t === 'batter') break;
  }
  return { strings: out, hTot, dTot, overall: dTot > 0 ? Math.atan(hTot / dTot) / D2R : 90, zEnd: z0 };
}
// ---------- desain jalan ----------
export function computeRoad(src, r) {
  const it = src.item; if (it.closed) return { err: 'Jalan memakai garis terbuka (as / tepi jalan)' };
  const P = it.pts.map(p => [p[0], p[1], +p[2] || 0, p[3] || '']);
  // elevasi as jalan
  let ch = 0; const z0 = r.z0 != null && isFinite(r.z0) ? +r.z0 : P[0][2];
  const C = P.map((p, i) => { if (i) ch += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); return [p[0], p[1], r.zmode === 'grade' ? z0 + ch * (+r.grade || 0) / 100 : p[2], '']; });
  const W = Math.max(0.1, +r.width || 0);
  const dropEdge = (W / 2) * (+r.cross || 0) / 100;
  let L, Rr;
  // tepi sumber: kemiringan melintang penuh (satu arah) ke tepi seberang
  if (r.pos === 'left') { L = C.map(p => [p[0], p[1], p[2], '']); Rr = offsetPolyline(C, false, W, 1, 'dz', -W * (+r.cross || 0) / 100); }
  else if (r.pos === 'right') { Rr = C.map(p => [p[0], p[1], p[2], '']); L = offsetPolyline(C, false, W, -1, 'dz', -W * (+r.cross || 0) / 100); }
  else { L = offsetPolyline(C, false, W / 2, -1, 'dz', -dropEdge); Rr = offsetPolyline(C, false, W / 2, 1, 'dz', -dropEdge); }
  const res = { center: C, left: L, right: Rr, length: ch, zStart: C[0][2], zEnd: C[C.length - 1][2], dayL: null, dayR: null, miss: 0 };
  if (r.side === 'dtm') {
    const d = (r.dtm !== '' && r.dtm != null ? getDTM(+r.dtm) : null) || (!r.dtm ? S.project.dtms.find(x => !x.solid) : null); if (!d) return { ...res, err: 'Pilih DTM untuk lereng samping' };
    const idx = new TinIndex(d);
    const ray = (E, n) => {
      const zt0 = idx.zAt(E[0], E[1]); if (zt0 == null) { res.miss++; return [E[0], E[1], E[2], '']; }
      const cut = zt0 > E[2]; const tn = Math.tan((cut ? +r.cutA : +r.fillA) * D2R) * (cut ? 1 : -1);
      const f = (t) => { const x = E[0] + n[0] * t, y = E[1] + n[1] * t; const zt = idx.zAt(x, y); if (zt == null) return null; return (E[2] + tn * t) - zt; };
      const maxD = Math.max(1, +r.maxD || 100); let t0 = 0, f0 = f(0); const step = Math.max(0.2, Math.min(2, maxD / 200));
      for (let t = step; t <= maxD + 1e-9; t += step) {
        const f1 = f(t); if (f1 == null) break;
        if ((f0 <= 0 && f1 >= 0) || (f0 >= 0 && f1 <= 0)) { let a = t0, b2 = t, fa = f0; for (let k = 0; k < 40; k++) { const m = (a + b2) / 2, fm = f(m); if (fm == null) break; if ((fa <= 0) === (fm <= 0)) { a = m; fa = fm; } else b2 = m; } const tt = (a + b2) / 2; return [E[0] + n[0] * tt, E[1] + n[1] * tt, E[2] + tn * tt, '']; }
        t0 = t; f0 = f1;
      }
      res.miss++; const tt = Math.min(maxD, t0); return [E[0] + n[0] * tt, E[1] + n[1] * tt, E[2] + tn * tt, ''];
    };
    const nrm = (A, B) => { const dx = A[0] - B[0], dy = A[1] - B[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    // arah tegak lurus keluar dari jalan di tiap vertex tepi
    const outward = (E, O, i) => { if (Math.hypot(E[0] - O[0], E[1] - O[1]) > 1e-6) return nrm(E, O); const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)]; const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return r.pos === 'left' ? [ty / l, -tx / l].map(v => -v) : [ty / l, -tx / l]; };
    res.dayL = L.map((E, i) => ray(E, outward(E, r.pos === 'left' ? Rr[i] : C[i], i)));
    res.dayR = Rr.map((E, i) => ray(E, outward(E, r.pos === 'right' ? L[i] : C[i], i)));
  }
  return res;
}
// ---------- hitung untuk pratinjau ----------
export function compute() {
  DS.res = null; DS.err = '';
  const s = srcItem(); if (!s) { DS.err = 'Pilih garis sumber (toe / crest / as jalan) lalu klik "Pakai seleksi" atau "Pilih di peta"'; return null; }
  try {
    if (DS.tab === 'bench') DS.res = { type: 'bench', ...computeBench(s, DS.bench) };
    else { const r = computeRoad(s, DS.road); if (r.err) { DS.err = r.err; if (!r.left) return null; } DS.res = { type: 'road', ...r }; }
  } catch (e) { DS.err = 'Gagal: ' + e.message; DS.res = null; }
  return DS.res;
}
// ---------- terapkan ----------
export function apply() {
  const r = compute(); if (!r) { toast(DS.err || 'Tidak ada hasil', 'warn'); return null; }
  const o = DS.out; let ly;
  if (o.layer === 'active') { ly = activeLayer(); if (!ly || isLocked(ly)) { toast('Layer aktif terkunci / tidak ada', 'warn'); return null; } }
  checkpoint();
  if (!ly) ly = addLayer(o.name || (DS.tab === 'bench' ? 'Desain lereng' : 'Desain jalan'));
  const made = [];
  const add = (sn, pts, closed, desc) => made.push(addItem(ly, { type: 'line', sn, closed, pts: pts.map(p => [p[0], p[1], p[2], desc]) }));
  if (r.type === 'bench') {
    for (const s of r.strings) { if (s.src && o.layer === 'active' && srcItem()?.layer === ly) continue; add(s.kind === 'toe' ? o.snToe : o.snCrest, s.pts, s.closed, s.kind); }
  } else {
    if (DS.road.regrade || DS.road.pos === 'center') add(o.snCl, r.center, false, 'as');
    add(o.snEdge, r.left, false, 'tepi'); add(o.snEdge, r.right, false, 'tepi');
    if (r.dayL) { add(o.snDay, r.dayL, false, 'daylight'); add(o.snDay, r.dayR, false, 'daylight'); }
  }
  let dtm = null;
  if (o.dtm) {
    const src = { layerIds: [ly.id], brk: true, maxEdge: 0, auto: true };
    const T = DESIGN_HOOKS.buildDTM ? DESIGN_HOOKS.buildDTM(src) : null;
    if (T && T.tris && T.tris.length) { dtm = addDTM(`DTM ${ly.name}`, T.pts, T.tris); dtm.source = src; if (DESIGN_HOOKS.sourceSig) dtm.srcSig = DESIGN_HOOKS.sourceSig(src); }
  }
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection');
  toast(`${DS.tab === 'bench' ? 'Desain lereng' : 'Desain jalan'}: ${made.length} string → layer "${ly.name}"${dtm ? ' + DTM desain' : ''}`, 'ok');
  return { layer: ly, items: made, dtm };
}
export const DESIGN_HOOKS = { buildDTM: null, sourceSig: null, pick: null };

// ---------- jendela ----------
export function openDesign(tab) {
  DS.open = true; if (tab) DS.tab = tab;
  if (!srcItem() || (DS.follow && selItems().length)) takeSelection();
  render(); emit('design-preview');
}
export function closeDesign() { DS.open = false; DS.res = null; document.getElementById('dsgPanel')?.remove(); emit('design-preview'); }
export function onSelection() { if (DS.open && DS.follow && takeSelection()) render(); }
const num = (k, lbl, v, step = 'any', extra = '') => `<label class="dsf"><span>${lbl}</span><input type="number" step="${step}" data-k="${k}" value="${v ?? ''}" ${extra}></label>`;
const sel = (k, lbl, v, opts) => `<label class="dsf"><span>${lbl}</span><select data-k="${k}">${opts.map(([a, b]) => `<option value="${a}" ${String(v) === String(a) ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`;
const chk = (k, lbl, v) => `<label class="dsc"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${lbl}</label>`;
export function render() {
  let el = document.getElementById('dsgPanel');
  if (!DS.open) { el?.remove(); return; }
  const host = document.getElementById('views'); if (!host) return;
  if (!el) {
    el = document.createElement('div'); el.id = 'dsgPanel'; el.className = 'shapepanel dsgpanel';
    floatPanel(el, 'design', { handle: '.sphead', place: () => { const r = host.getBoundingClientRect(); return { x: r.right - 470, y: r.top + 14 }; } });
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    // saat dibuka: jangan menutupi toolbar (toolbar bisa tinggi bila semua kelompok tampil)
    requestAnimationFrame(() => requestAnimationFrame(() => { const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect(); if (r.top < hr.top + 4) el.style.top = (hr.top + 8) + 'px'; fitPanel(el); }));
    el.addEventListener('mouseup', () => setTimeout(() => fitPanel(el), 0));
    if (!fitPanel.wired) { fitPanel.wired = true; addEventListener('resize', () => { const p = document.getElementById('dsgPanel'); if (p) fitPanel(p); }); }
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeDesign(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.blur(); } });
  }
  const sc = el.querySelector('.dsbody')?.scrollTop || 0;
  compute();
  const s = srcItem(); const b = DS.bench, r = DS.road, o = DS.out;
  const srcTxt = s ? `<b>${esc(s.layer.name)} / string ${s.item.sn}</b> — ${s.item.pts.length} titik, ${s.item.closed ? 'tertutup' : 'terbuka'}, Z ≈ ${fmt(zAvg(s.item.pts), 2)}` : '<span class="muted">belum ada</span>';
  const dt = S.project.dtms.filter(d => !d.solid);
  let body = '';
  if (DS.tab === 'bench') {
    const rows = benchRows(b);
    body = `<div class="dsgrid">
      ${sel('bench.start', 'Garis awal', b.start, [['toe', 'Toe (kaki lereng)'], ['crest', 'Crest (puncak lereng)']])}
      ${sel('bench.vdir', 'Arah elevasi', b.vdir, [['up', 'Naik (pit: dari dasar ke atas)'], ['down', 'Turun (timbunan / dari atas)']])}
      ${sel('bench.hdir', 'Arah offset', b.hdir, s && !s.item.closed ? [['right', 'Kanan arah string'], ['left', 'Kiri arah string']] : [['out', 'Keluar (melebar)'], ['in', 'Ke dalam (menyempit)']])}
      ${num('bench.n', 'Jumlah jenjang', b.n, '1', 'min="1" max="60"')}
      ${chk('bench.useTarget', 'Berhenti di elevasi target', b.useTarget)}
      ${b.useTarget ? num('bench.target', 'Elevasi target (m)', b.target) : '<span></span>'}
      ${chk('bench.lastBerm', 'Berm setelah jenjang terakhir', b.lastBerm)}<span></span>
    </div>
    <div class="dsdef"><span class="muted">Nilai bawaan:</span>${num('bench.h', 'Tinggi (m)', b.h)}${num('bench.a', 'Sudut (°)', b.a)}${num('bench.w', 'Berm (m)', b.w)}<button class="btn" data-a="allrows" title="Terapkan nilai bawaan ke semua jenjang">Semua</button></div>
    <table class="dstab"><tr><th>#</th><th>Tinggi (m)</th><th>Sudut (°)</th><th>Berm (m)</th><th>Datar lereng</th></tr>
      ${rows.map((q, i) => `<tr><td>${i + 1}</td><td><input type="number" step="any" data-row="${i}" data-f="h" value="${q.h}"></td><td><input type="number" step="any" data-row="${i}" data-f="a" value="${q.a}"></td><td><input type="number" step="any" data-row="${i}" data-f="w" value="${q.w}"></td><td class="muted">${fmt(q.h / Math.tan(Math.max(1, Math.min(89.9, q.a)) * D2R), 2)} m</td></tr>`).join('')}
    </table>`;
  } else {
    body = `<div class="dsgrid">
      ${num('road.width', 'Lebar jalan (m)', r.width)}
      ${sel('road.pos', 'Garis sumber adalah', r.pos, [['center', 'As (tengah) jalan'], ['left', 'Tepi kiri'], ['right', 'Tepi kanan']])}
      ${sel('road.zmode', 'Elevasi', r.zmode, [['string', 'Ikut Z string'], ['grade', 'Grade tetap dari Z awal']])}
      ${r.zmode === 'grade' ? num('road.grade', 'Grade (%) (− = turun)', r.grade) : '<span></span>'}
      ${r.zmode === 'grade' ? num('road.z0', 'Z awal (kosong = titik pertama)', r.z0 ?? '') : '<span></span>'}
      ${num('road.cross', 'Kemiringan melintang (%)', r.cross)}
      ${sel('road.side', 'Lereng samping', r.side, [['none', 'Tidak'], ...(dt.length ? [['dtm', 'Sampai permukaan DTM (daylight)']] : [])])}
      ${r.side === 'dtm' ? sel('road.dtm', 'DTM', r.dtm || (dt[0] && dt[0].id), dt.map(d => [d.id, d.name])) : '<span></span>'}
      ${r.side === 'dtm' ? num('road.cutA', 'Sudut lereng galian (°)', r.cutA) : ''}${r.side === 'dtm' ? num('road.fillA', 'Sudut lereng timbunan (°)', r.fillA) : ''}
      ${r.side === 'dtm' ? num('road.maxD', 'Jarak cari maks (m)', r.maxD) : ''}
      ${chk('road.regrade', 'Simpan as jalan (dengan elevasi baru)', r.regrade)}
    </div>`;
  }
  // ringkasan hasil
  let info = `<span class="muted">${esc(DS.err || '')}</span>`;
  const R = DS.res;
  if (R && R.type === 'bench') info = `${R.strings.length - 1} string baru • tinggi total <b>${fmt(R.hTot, 2)} m</b> • lebar datar <b>${fmt(R.dTot, 2)} m</b> • sudut keseluruhan <b>${fmt(R.overall, 1)}°</b> • Z akhir ≈ ${fmt(R.zEnd, 2)}${DS.err ? `<br><span class="muted">${esc(DS.err)}</span>` : ''}`;
  if (R && R.type === 'road') info = `Panjang <b>${fmt(R.length, 2)} m</b> • Z ${fmt(R.zStart, 2)} → ${fmt(R.zEnd, 2)} (${fmt(R.length ? (R.zEnd - R.zStart) / R.length * 100 : 0, 2)} %)${R.dayL ? ` • daylight ${R.dayL.length + R.dayR.length} titik${R.miss ? `, <span class="muted">${R.miss} di luar DTM / tidak ketemu</span>` : ''}` : ''}`;
  el.innerHTML = `<div class="sphead" title="Seret untuk memindah, tarik sudut kanan-bawah untuk ubah ukuran"><b>Desain lereng & jalan</b><span class="spcmd">DSG</span><button class="spx ib" data-a="close" title="Tutup (Esc)">✕</button></div>
    <div class="dsbody">
    <div class="spchips dstabs"><button class="chip ${DS.tab === 'bench' ? 'on' : ''}" data-a="tab" data-v="bench">Lereng berjenjang</button><button class="chip ${DS.tab === 'road' ? 'on' : ''}" data-a="tab" data-v="road">Jalan</button></div>
    <div class="dssrc"><div>Garis sumber: ${srcTxt}</div><div class="row"><button class="btn" data-a="usesel">Pakai seleksi</button><button class="btn" data-a="pick">Pilih di peta</button>${chk('follow', 'Ikuti seleksi', DS.follow)}</div></div>
    ${body}
    <div class="dsout"><div class="muted" style="font-weight:600">Hasil</div><div class="dsgrid">
      ${sel('out.layer', 'Simpan ke', o.layer, [['new', 'Layer baru'], ...(activeLayer() ? [['active', `Layer aktif (${esc(activeLayer().name)})`]] : [])])}
      ${o.layer === 'new' ? `<label class="dsf"><span>Nama layer</span><input data-k="out.name" value="${esc(o.name)}"></label>` : '<span></span>'}
      ${DS.tab === 'bench' ? num('out.snToe', 'String toe', o.snToe, '1') + num('out.snCrest', 'String crest', o.snCrest, '1') : num('out.snEdge', 'String tepi', o.snEdge, '1') + num('out.snCl', 'String as', o.snCl, '1') + (DS.road.side === 'dtm' ? num('out.snDay', 'String daylight', o.snDay, '1') : '')}
      ${chk('out.dtm', 'Buat DTM desain (ikut berubah bila string diedit)', o.dtm)}
    </div></div>
    <div class="dsres">${info}</div>
    <label class="dsc">${'<input type="checkbox" data-k="preview" ' + (DS.preview ? 'checked' : '') + '>'} Pratinjau di peta (toe hijau, crest jingga, jalan biru)</label>
    <div class="spbtns"><button class="btn" data-a="close">Tutup</button><button class="btn primary" data-a="apply" ${DS.res ? '' : 'disabled'}>Buat desain</button></div></div>`;
  const bd = el.querySelector('.dsbody'); if (bd) bd.scrollTop = sc;
  fitPanel(el);
  emit('design-preview');
}
// tinggi maksimum panel = sisa layar di bawah posisinya (isi panel di-scroll, kepala tetap terlihat)
function fitPanel(el) { const r = el.getBoundingClientRect(); el.style.maxHeight = Math.max(160, innerHeight - Math.max(0, r.top) - 8) + 'px'; }
function setK(k, v) { const [a, b] = k.split('.'); if (b) DS[a][b] = v; else DS[a] = v; }
function onClick(e) {
  const t = e.target.closest('[data-a]'); if (!t || t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
  const a = t.dataset.a;
  if (a === 'close') return closeDesign();
  if (a === 'tab') { DS.tab = t.dataset.v; return render(); }
  if (a === 'usesel') { if (!takeSelection()) toast('Pilih garis dulu di peta', 'warn'); return render(); }
  if (a === 'pick') { if (DESIGN_HOOKS.pick) DESIGN_HOOKS.pick().then(x => { if (x) { DS.src = x; render(); } }); return; }
  if (a === 'allrows') { DS.bench.rows = []; return render(); }
  if (a === 'apply') { apply(); return render(); }
}
function readVal(t) { if (t.type === 'checkbox') return t.checked; if (t.type === 'number') { if (t.value === '') return null; const v = parseFloat(t.value); return isFinite(v) ? v : null; } return t.value; }
function onChange(e) {
  const t = e.target;
  if (t.dataset.row != null) { const rows = benchRows(DS.bench); const i = +t.dataset.row; const v = parseFloat(t.value); if (isFinite(v)) rows[i] = { ...rows[i], [t.dataset.f]: v }; DS.bench.rows = rows; return render(); }
  const k = t.dataset.k; if (!k) return;
  let v = readVal(t);
  if (k === 'bench.n') { v = Math.max(1, Math.min(60, Math.round(v || 1))); DS.bench.rows = benchRows({ ...DS.bench, n: v }); }
  if (k === 'road.dtm') v = String(v);
  setK(k, v);
  if (k === 'bench.h' || k === 'bench.a' || k === 'bench.w') { const f = k.split('.')[1]; DS.bench.rows = benchRows(DS.bench).map(q => ({ ...q, [f]: v })); }   // nilai bawaan → semua jenjang
  render();
}
let inT = 0;
function onInput(e) { const t = e.target; if (t.type !== 'number' && !(t.dataset.k === 'out.name')) return; if (t.dataset.k === 'out.name') { DS.out.name = t.value; return; } clearTimeout(inT); inT = setTimeout(() => { const ae = document.activeElement; const key = ae && (ae.dataset.k || (ae.dataset.row != null ? 'r' + ae.dataset.row + ae.dataset.f : null)); const pos = ae && ae.selectionStart; onChange({ target: t }); const el = document.getElementById('dsgPanel'); if (key && el) { const n = ae.dataset.k ? el.querySelector(`[data-k="${ae.dataset.k}"]`) : el.querySelector(`[data-row="${ae.dataset.row}"][data-f="${ae.dataset.f}"]`); if (n) { n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch { } } } }, 350); }
// ---------- pratinjau ----------
export function drawPreview(ctx, v) {
  if (!DS.open || !DS.preview || !DS.res) return;
  const line = (P, closed, col, w, dash) => { if (!P || P.length < 2) return; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); P.forEach((p, i) => { const q = v.project(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); if (closed) ctx.closePath(); ctx.stroke(); };
  ctx.save(); ctx.lineJoin = 'round';
  const R = DS.res;
  if (R.type === 'bench') R.strings.forEach(s => { if (!s.src) line(s.pts, s.closed, s.kind === 'toe' ? '#22c55e' : '#f97316', 2); });
  else { line(R.center, false, '#38bdf8', 1.5, [6, 4]); line(R.left, false, '#3b82f6', 2.2); line(R.right, false, '#3b82f6', 2.2); if (R.dayL) { line(R.dayL, false, '#eab308', 1.8); line(R.dayR, false, '#eab308', 1.8); for (const [E, D] of [[R.left, R.dayL], [R.right, R.dayR]]) E.forEach((p, i) => line([p, D[i]], false, 'rgba(234,179,8,.45)', 1)); } }
  ctx.setLineDash([]); ctx.restore();
}
