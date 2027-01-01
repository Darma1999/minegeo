// MineGeo - panel penampang (cross section) interaktif
//  • garis A–B atau garis/string yang dipilih di peta (polyline)
//  • pembesaran vertikal DIKUNCI (VE tetap, skala H bisa diatur / roda mouse) atau DINAMIS (muat panel)
//  • alat: Baca (Z tiap permukaan, beda tinggi, lereng lokal), Jarak & slope (° / % / 1:n, ΔZ, jarak miring), Luas (poligon)
//  • luas galian / timbunan antar dua permukaan pertama otomatis
//  • solid yang tampil diiris bidang penampang: polygon irisan berwarna + luasnya
import { S } from './state.js';
import { TinIndex, azimuth, toDMS } from './geom.js';
import { i18nCanvas, NUM, PLAIN } from './i18n.js';
import { profileAlong, hitsAlong, pointAtCh, lineLen, zAtCh } from './xsec.js';
import { sliceSolid } from './solid.js';
import { dtmStyle } from './dtmstyle.js';

const DTM_COLORS = ['#10b981', '#f97316', '#3b82f6', '#e11d48', '#a855f7', '#0ea5e9'];
const idxCache = new WeakMap();
const getIdx = (d) => { let i = idxCache.get(d); if (!i || i.__n !== d.tris.length) { i = new TinIndex(d); i.__n = d.tris.length; idxCache.set(d, i); } return i; };
const PX_M = 25.4 / 96 / 1000;   // ukuran 1 piksel layar dalam meter (96 dpi) → skala 1:N
function nice(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const f = (v, d = 2) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });

// ---------------- status panel ----------------
export const SV = {
  view: null,        // { ch0, ch1, zc } jendela tampilan
  tool: 'read',      // read | dist | area
  cur: null,         // chainage kursor (alat Baca)
  meas: [],          // [{ type: 'dist', a: [ch,z], b: [ch,z] } | { type: 'area', pts: [[ch,z]...] }]
  draft: null,       // pengukuran yang sedang dibuat
  hover: null,       // [ch, z] posisi mouse (sudah di-snap)
  key: ''            // tanda garis penampang (reset tampilan bila berubah)
};
export const secMode = () => S.settings.secMode === 'dyn' ? 'dyn' : 'lock';
export const secVE = () => S.settings.vexag > 0 ? S.settings.vexag : 1;

export function sectionLine() {
  const s = S.section; if (!s) return null;
  return s.pts && s.pts.length >= 2 ? s.pts.map(p => [p[0], p[1]]) : [[s.A[0], s.A[1]], [s.B[0], s.B[1]]];
}
export function computeSection() {
  const line = sectionLine(); if (!line) return null;
  const L = lineLen(line); if (!(L > 0)) return null;
  const vch = [0]; for (let i = 1; i < line.length; i++) vch.push(vch[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const dtms = S.project.dtms.filter(d => d.visible && !d.solid && d.tris && d.tris.length).map((d, k) => { const idx = getIdx(d); return { name: d.name, color: DTM_COLORS[k % DTM_COLORS.length], segs: profileAlong(d, idx, line), idx }; }).filter(d => d.segs.length);
  const hits = []; const src = S.section.src || null;
  for (const ly of S.project.layers) {
    if (!ly.visible) continue;
    for (const it of ly.items) {
      if (it.type !== 'line' || it.hidden || it.pts.length < 2 || it === src) continue;
      for (const h of hitsAlong(line, it.pts, it.closed)) hits.push({ ch: h[0], z: h[1], color: ly.color, label: `${ly.name}/${it.sn}` });
    }
  }
  hits.sort((a, b) => a.ch - b.ch);
  const solids = S.project.dtms.filter(d => d.visible && d.solid && d.tris && d.tris.length).map(d => ({ name: d.name, color: dtmStyle(d).single || '#f59e0b', ...sliceSolid(d.pts, d.tris, line) })).filter(x => x.rings.length);
  let zmin = Infinity, zmax = -Infinity;
  solids.forEach(x => x.rings.forEach(r => r.pts.forEach(p => { if (p[1] < zmin) zmin = p[1]; if (p[1] > zmax) zmax = p[1]; })));
  dtms.forEach(d => d.segs.forEach(sg => sg.forEach(p => { if (p[1] < zmin) zmin = p[1]; if (p[1] > zmax) zmax = p[1]; })));
  hits.forEach(h => { if (h.z < zmin) zmin = h.z; if (h.z > zmax) zmax = h.z; });
  const cf = dtms.length >= 2 ? cutFill(dtms[0].segs, dtms[1].segs) : null;
  return { L, line, vch, dtms, solids, hits, zmin, zmax, cf, az: azimuth(line[0], line[line.length - 1]), at: (ch) => pointAtCh(line, ch), name: S.section.name || 'A–B' };
}
// luas galian (permukaan 1 di atas 2) & timbunan (di bawah) sepanjang penampang (m²), eksak antar vertex profil
export function cutFill(A, B) {
  const chs = new Set(); [A, B].forEach(S2 => S2.forEach(sg => sg.forEach(p => chs.add(p[0]))));
  const xs = [...chs].sort((a, b) => a - b); let cut = 0, fill = 0;
  for (let i = 1; i < xs.length; i++) {
    const x0 = xs[i - 1], x1 = xs[i]; if (x1 - x0 < 1e-12) continue;
    const a0 = zAtCh(A, x0 + 1e-9), a1 = zAtCh(A, x1 - 1e-9), b0 = zAtCh(B, x0 + 1e-9), b1 = zAtCh(B, x1 - 1e-9);
    if (a0 == null || a1 == null || b0 == null || b1 == null) continue;
    const d0 = a0 - b0, d1 = a1 - b1, w = x1 - x0;
    if ((d0 >= 0) === (d1 >= 0)) { const ar = (d0 + d1) / 2 * w; if (ar >= 0) cut += ar; else fill -= ar; }
    else { const t = d0 / (d0 - d1); const p = d0 * t * w / 2, q = d1 * (1 - t) * w / 2; if (p >= 0) cut += p; else fill -= p; if (q >= 0) cut += q; else fill -= q; }
  }
  return { cut, fill };
}
// hasil ukur jarak / slope antara dua titik penampang
export function measDist(a, b) {
  const dh = Math.abs(b[0] - a[0]), dz = b[1] - a[1], sd = Math.hypot(dh, dz);
  const deg = Math.atan2(Math.abs(dz), dh) * 180 / Math.PI, pct = dh > 0 ? Math.abs(dz) / dh * 100 : Infinity;
  return { dh, dz, sd, deg, pct, ratio: Math.abs(dz) > 1e-9 ? dh / Math.abs(dz) : Infinity };
}
export function polyArea(P) { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; }
export function polyPerim(P) { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += Math.hypot(q[0] - p[0], q[1] - p[1]); } return s; }

// ---------------- skala & tampilan ----------------
const PAD = { l: 64, r: 16, t: 26, b: 30 };
export function viewOf(data, W, H) {
  const pw = Math.max(20, W - PAD.l - PAD.r), ph = Math.max(20, H - PAD.t - PAD.b);
  if (!SV.view || SV.key !== secKey()) resetView(data);
  const v = SV.view; const sx = pw / Math.max(1e-6, v.ch1 - v.ch0);
  let sz, zc = v.zc;
  if (secMode() === 'dyn' || !isFinite(data.zmin)) {
    const zr = Math.max(1, (data.zmax - data.zmin) || 1) * 1.12; sz = ph / zr; zc = (data.zmin + data.zmax) / 2;
  } else sz = sx * secVE();
  const X = (ch) => PAD.l + (ch - v.ch0) * sx, Y = (z) => PAD.t + ph / 2 - (z - zc) * sz;
  const ch = (x) => v.ch0 + (x - PAD.l) / sx, zz = (y) => zc - (y - PAD.t - ph / 2) / sz;
  return { pw, ph, sx, sz, zc, X, Y, ch, z: zz, ve: sz / sx, scaleH: 1 / (sx * PX_M), scaleV: 1 / (sz * PX_M) };
}
const secKey = () => JSON.stringify(sectionLine());
export function resetView(data) {
  SV.key = secKey();
  SV.view = { ch0: 0, ch1: data ? data.L : 1, zc: data && isFinite(data.zmin) ? (data.zmin + data.zmax) / 2 : 0 };
  if (data) { const pad = data.L * 0.02; SV.view.ch0 = -pad; SV.view.ch1 = data.L + pad; }
}
// atur skala horizontal 1:N (piksel layar 96 dpi), tengah tampilan tetap
export function setScaleH(N, W) {
  if (!SV.view || !(N > 0)) return; const pw = Math.max(20, W - PAD.l - PAD.r); const sx = 1 / (N * PX_M);
  const c = (SV.view.ch0 + SV.view.ch1) / 2, half = pw / sx / 2; SV.view.ch0 = c - half; SV.view.ch1 = c + half;
}
export function zoomAt(x, factor, VW) {
  const v = SV.view; if (!v) return; const c = VW.ch(x);
  v.ch0 = c - (c - v.ch0) / factor; v.ch1 = c + (v.ch1 - c) / factor;
}

// ---------------- snap titik ukur ----------------
export function snapAt(data, VW, x, y, free) {
  const ch = VW.ch(x), z = VW.z(y);
  if (free) return { p: [ch, z], how: 'bebas' };
  let best = null, bd = 9;
  for (const h of data.hits) { const d = Math.hypot(VW.X(h.ch) - x, VW.Y(h.z) - y); if (d < bd) { bd = d; best = { p: [h.ch, h.z], how: h.label }; } }
  if (best) return best;
  bd = 14;
  for (const d of data.dtms) { const zs = zAtCh(d.segs, ch); if (zs == null) continue; const dd = Math.abs(VW.Y(zs) - y); if (dd < bd) { bd = dd; best = { p: [ch, zs], how: d.name }; } }
  return best || { p: [ch, z], how: 'bebas' };
}

// ---------------- gambar ----------------
export function drawSection(canvas, data, colors) {
  const r = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(50, r.width), H = Math.max(50, r.height);
  canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const ctx = i18nCanvas(canvas.getContext('2d')); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, W, H);
  ctx.font = '11px Segoe UI, sans-serif';
  if (!data) { ctx.fillStyle = colors.text; ctx.fillText('Belum ada garis penampang. Pilih alat Penampang lalu klik titik A dan B di peta, atau "Pilih garis di peta".', 16, 24); return null; }
  if (!isFinite(data.zmin)) { ctx.fillStyle = colors.text; ctx.fillText('Garis penampang tidak memotong DTM atau string yang tampil.', 16, 24); return null; }
  const VW = viewOf(data, W, H); const { X, Y, pw, ph } = VW;
  const x0 = PAD.l, x1 = PAD.l + pw, y0 = PAD.t, y1 = PAD.t + ph;
  // grid
  ctx.strokeStyle = colors.grid; ctx.fillStyle = colors.gridText; ctx.lineWidth = 1;
  const zs = nice(40 / VW.sz), cs = nice(80 / VW.sx);
  ctx.beginPath();
  const zTop = VW.z(y0), zBot = VW.z(y1);
  for (let z = Math.ceil(zBot / zs) * zs; z <= zTop + 1e-9; z += zs) { const y = Math.round(Y(z)) + 0.5; ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.fillText(z.toFixed(zs < 1 ? (zs < 0.1 ? 2 : 1) : 0), 6, y + 4); }
  const c0 = VW.ch(x0), c1 = VW.ch(x1);
  for (let c = Math.ceil(c0 / cs) * cs; c <= c1 + 1e-9; c += cs) { const x = Math.round(X(c)) + 0.5; ctx.moveTo(x, y0); ctx.lineTo(x, y1); const t = c.toFixed(cs < 1 ? 1 : 0); ctx.fillText(t, x - ctx.measureText(t).width / 2, H - 12); }
  ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 - 2, pw, ph + 4); ctx.clip();
  // batas penampang & vertex garis (polyline)
  ctx.strokeStyle = colors.text; ctx.globalAlpha = 0.35; ctx.setLineDash([2, 3]); ctx.beginPath();
  data.vch.forEach(c => { const x = X(c); ctx.moveTo(x, y0); ctx.lineTo(x, y1); }); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  // arsir galian / timbunan antar dua permukaan pertama
  if (data.dtms.length >= 2) {
    const A = data.dtms[0].segs, B = data.dtms[1].segs; const chs = new Set(); [A, B].forEach(S2 => S2.forEach(sg => sg.forEach(p => chs.add(p[0])))); const xs = [...chs].sort((a, b) => a - b);
    const pc = new Path2D(), pf = new Path2D(); const quad = (P, xa, a1, b1, xb, a2, b2) => { P.moveTo(X(xa), Y(a1)); P.lineTo(X(xb), Y(a2)); P.lineTo(X(xb), Y(b2)); P.lineTo(X(xa), Y(b1)); P.closePath(); };
    for (let i = 1; i < xs.length; i++) {
      const xa = xs[i - 1], xb = xs[i]; const a0 = zAtCh(A, xa + 1e-9), a1 = zAtCh(A, xb - 1e-9), b0 = zAtCh(B, xa + 1e-9), b1 = zAtCh(B, xb - 1e-9);
      if (a0 == null || a1 == null || b0 == null || b1 == null) continue; const d0 = a0 - b0, d1 = a1 - b1;
      if ((d0 >= 0) === (d1 >= 0)) quad(d0 >= 0 ? pc : pf, xa, a0, b0, xb, a1, b1);
      else { const t = d0 / (d0 - d1), xm = xa + t * (xb - xa), zm = a0 + t * (a1 - a0); quad(d0 >= 0 ? pc : pf, xa, a0, b0, xm, zm, zm); quad(d1 >= 0 ? pc : pf, xm, zm, zm, xb, a1, b1); }
    }
    ctx.fillStyle = 'rgba(225,29,72,.22)'; ctx.fill(pc); ctx.fillStyle = 'rgba(37,99,235,.24)'; ctx.fill(pf);
  }
  // irisan solid
  (data.solids || []).forEach(so => {
    so.rings.forEach(r => { ctx.beginPath(); r.pts.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); if (r.closed) { ctx.closePath(); ctx.globalAlpha = 0.35; ctx.fillStyle = so.color; ctx.fill('evenodd'); ctx.globalAlpha = 1; } ctx.strokeStyle = so.color; ctx.lineWidth = 1.6; ctx.stroke(); });
  });
  // titik potong string
  data.hits.forEach(h => { ctx.fillStyle = h.color; ctx.beginPath(); ctx.arc(X(h.ch), Y(h.z), 3, 0, Math.PI * 2); ctx.fill(); });
  // profil DTM
  data.dtms.forEach(d => { ctx.strokeStyle = d.color; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; d.segs.forEach(l => { ctx.beginPath(); l.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke(); }); });
  // pengukuran
  const lbl = (t, x, y, col) => { ctx.font = 'bold 11px Segoe UI, sans-serif'; const w = ctx.measureText(t).width + 10; const bx = Math.min(x1 - w - 2, Math.max(x0 + 2, x - w / 2)), by = Math.max(y0 + 2, Math.min(y1 - 20, y)); ctx.fillStyle = 'rgba(15,23,42,.88)'; ctx.fillRect(bx, by, w, 18); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(bx + .5, by + .5, w - 1, 17); ctx.fillStyle = '#f8fafc'; ctx.fillText(t, bx + 5, by + 13); };
  const drawM = (m, live) => {
    const col = m.type === 'dist' ? '#facc15' : '#a78bfa';
    if (m.type === 'dist') {
      const b = m.b || SV.hover?.p; if (!m.a || !b) { if (m.a) dot(m.a, col); return; }
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(live ? [6, 4] : []); ctx.beginPath(); ctx.moveTo(X(m.a[0]), Y(m.a[1])); ctx.lineTo(X(b[0]), Y(b[1])); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = .6; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X(m.a[0]), Y(m.a[1])); ctx.lineTo(X(b[0]), Y(m.a[1])); ctx.lineTo(X(b[0]), Y(b[1])); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      dot(m.a, col); dot(b, col);
      const r2 = measDist(m.a, b);
      lbl(`D ${f(r2.dh)} m · ΔZ ${r2.dz >= 0 ? '+' : ''}${f(r2.dz)} m · ${f(r2.deg, 1)}° · ${isFinite(r2.pct) ? f(r2.pct, 1) + '%' : '∞'}`, (X(m.a[0]) + X(b[0])) / 2, (Y(m.a[1]) + Y(b[1])) / 2 - 24, col);
    } else {
      const P = m.pts.concat(live && SV.hover ? [SV.hover.p] : []); if (!P.length) return;
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(167,139,250,.22)'; ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); if (!live || P.length > 2) ctx.closePath(); if (P.length > 2) ctx.fill(); ctx.setLineDash(live ? [6, 4] : []); ctx.stroke(); ctx.setLineDash([]);
      P.forEach(p => dot(p, col));
      if (P.length > 2) { const cx = P.reduce((s, p) => s + X(p[0]), 0) / P.length, cy = P.reduce((s, p) => s + Y(p[1]), 0) / P.length; lbl(`Luas ${f(polyArea(P))} m²`, cx, cy - 9, col); }
    }
  };
  const dot = (p, col) => { ctx.fillStyle = '#fff'; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 4, 0, 7); ctx.fill(); ctx.stroke(); };
  SV.meas.forEach(m => drawM(m, false)); if (SV.draft) drawM(SV.draft, true);
  // garis baca (alat Baca)
  if (SV.tool === 'read' && SV.cur != null && SV.cur >= -1e-9 && SV.cur <= data.L + 1e-9) {
    const x = X(SV.cur); ctx.strokeStyle = colors.text; ctx.globalAlpha = .6; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    const zz = data.dtms.map(d => [d, zAtCh(d.segs, SV.cur)]).filter(q => q[1] != null);
    if (zz.length > 1) { const ya = Y(zz[0][1]), yb = Y(zz[1][1]), dz = zz[0][1] - zz[1][1]; ctx.strokeStyle = dz >= 0 ? '#e11d48' : '#2563eb'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, ya); ctx.lineTo(x, yb); ctx.stroke(); lbl(`Δ ${dz >= 0 ? '+' : ''}${f(dz)} m`, x + 50, (ya + yb) / 2 - 9, dz >= 0 ? '#e11d48' : '#2563eb'); }
    zz.forEach(([d, z]) => { ctx.fillStyle = '#fff'; ctx.strokeStyle = d.color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, Y(z), 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.font = 'bold 10.5px Consolas, monospace'; ctx.fillStyle = d.color; ctx.fillText(f(z, 2), x + 7, Y(z) - 6); });
  }
  if (SV.tool !== 'read' && SV.hover) { const x = X(SV.hover.p[0]), y = Y(SV.hover.p[1]); ctx.strokeStyle = SV.hover.how === 'bebas' ? colors.text : '#22d3ee'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke(); }
  ctx.restore();
  // judul & legenda
  ctx.font = '11px Segoe UI, sans-serif'; ctx.fillStyle = colors.text;
  const head = `${data.name}  ${f(data.L, 1)} m   Az ${toDMS(data.az)}   VE ${f(VW.ve, 2)}× ${secMode() === 'lock' ? '(dikunci)' : '(dinamis)'}   H 1:${Math.round(VW.scaleH).toLocaleString(NUM, PLAIN)}  V 1:${Math.round(VW.scaleV).toLocaleString(NUM, PLAIN)}`;
  ctx.fillText(head, PAD.l, 16); let lx = PAD.l + ctx.measureText(head).width + 24;
  data.dtms.forEach(d => { ctx.fillStyle = d.color; ctx.fillRect(lx, 8, 14, 3); ctx.fillStyle = colors.text; ctx.fillText(d.name, lx + 18, 16); lx += ctx.measureText(d.name).width + 34; });
  (data.solids || []).forEach(d => { ctx.globalAlpha = 0.5; ctx.fillStyle = d.color; ctx.fillRect(lx, 5, 14, 9); ctx.globalAlpha = 1; ctx.fillStyle = colors.text; const t = `${d.name} (${f(d.area)} m²)`; ctx.fillText(t, lx + 18, 16); lx += ctx.measureText(t).width + 34; });
  ctx.fillStyle = colors.text; if (X(0) >= x0 - 1) ctx.fillText('A', X(0) - 4, H - 2); if (X(data.L) <= x1 + 1) ctx.fillText('B', X(data.L) - 4, H - 2);
  return VW;
}

// ---------------- teks info (bar bawah) ----------------
export function infoText(data) {
  if (!data || !isFinite(data.zmin)) return '';
  const parts = [];
  if (SV.tool === 'read' && SV.cur != null && SV.cur >= 0 && SV.cur <= data.L) {
    const [x, y] = data.at(SV.cur); const zz = data.dtms.map(d => [d, zAtCh(d.segs, SV.cur)]);
    parts.push(`CH ${f(SV.cur)} m · E ${f(x, 3)} N ${f(y, 3)}`);
    zz.forEach(([d, z]) => parts.push(`<span style="color:${d.color}">■</span> ${d.name}: ${z == null ? '–' : f(z, 3)}`));
    if (zz.length >= 2 && zz[0][1] != null && zz[1][1] != null) parts.push(`<b>Δ ${f(zz[0][1] - zz[1][1], 3)} m</b>`);
    const d0 = data.dtms[0]; if (d0) { const h = Math.max(0.5, data.L / 400), za = zAtCh(d0.segs, SV.cur - h), zb = zAtCh(d0.segs, SV.cur + h); if (za != null && zb != null) { const r2 = measDist([SV.cur - h, za], [SV.cur + h, zb]); parts.push(`lereng ${d0.name}: ${f(r2.deg, 1)}° · ${f(r2.pct, 1)}%`); } }
    const near = data.hits.find(hh => Math.abs(hh.ch - SV.cur) < data.L / 300); if (near) parts.push(`string ${near.label} Z ${f(near.z, 3)}`);
  }
  const last = SV.draft && (SV.draft.type === 'area' ? SV.draft.pts.length > 2 : SV.draft.a) ? SV.draft : SV.meas[SV.meas.length - 1];
  if (SV.tool !== 'read') {
    if (last && last.type === 'dist' && last.a && (last.b || SV.hover)) { const r2 = measDist(last.a, last.b || SV.hover.p); parts.push(`Jarak datar ${f(r2.dh, 3)} m · ΔZ ${r2.dz >= 0 ? '+' : ''}${f(r2.dz, 3)} m · jarak miring ${f(r2.sd, 3)} m · slope ${f(r2.deg, 2)}° · ${isFinite(r2.pct) ? f(r2.pct, 2) + ' %' : '∞'} · 1:${isFinite(r2.ratio) ? f(r2.ratio, 2) : '∞'}`); }
    else if (last && last.type === 'area' && last.pts.length > 2) { const P = last === SV.draft && SV.hover ? last.pts.concat([SV.hover.p]) : last.pts; parts.push(`Luas ${f(polyArea(P), 3)} m² · keliling ${f(polyPerim(P), 3)} m · ${P.length} titik`); }
    else parts.push(SV.tool === 'dist' ? 'Jarak & slope: klik titik pertama lalu titik kedua (snap ke profil / titik potong; Alt = bebas)' : 'Luas: klik titik-titik poligon, klik ganda / Enter = selesai, Backspace = hapus titik terakhir');
  }
  if (data.cf) parts.push(`<span style="color:#e11d48">Galian ${f(data.cf.cut)} m²</span> · <span style="color:#2563eb">Timbunan ${f(data.cf.fill)} m²</span> <span class="muted">(${data.dtms[0].name} vs ${data.dtms[1].name})</span>`);
  if (data.solids && data.solids.length) parts.push(data.solids.map(so => `<span style="color:${so.color}">■</span> ${so.name}: irisan ${f(so.area)} m²`).join(' · '));
  if (SV.tool === 'read' && SV.cur == null) parts.unshift(`Panjang ${f(data.L)} m · ${data.dtms.length} permukaan · ${data.hits.length} titik potong string — arahkan mouse ke grafik untuk membaca nilai, roda = zoom horizontal, seret = geser`);
  return parts.join('  ·  ');
}
