// MineGeo - TATA LETAK PETA (layout) ala QGIS: halaman, peta (bisa lebih dari satu), label statis / dinamis,
// gambar / logo, panah utara, skala batang, legenda, tabel, kotak / elips / garis / polygon / panah.
// Satuan semua item: milimeter. Gambar memakai satu antarmuka (Gfx) dengan dua keluaran: SVG (ekspor PDF / SVG, vektor)
// dan Canvas (tampilan editor & ekspor PNG) → hasil cetak sama dengan yang terlihat di editor.
import { S, emit, extent, imagesTop } from './state.js';
import * as IMG from './imagery.js';
import { effStyle, layerStyleSrc, styleListOf, usesStyle } from './styles.js';
import { dtmStyle, paletteColor, slopeDeg, faceColor } from './dtmstyle.js';
import { toast, form, message, esc, holdModal } from './ui.js';
import { PAPERS, niceIv, parseQPT } from './plot.js';
import { NUM, PLAIN, t as tr } from './i18n.js';

const api = typeof window !== 'undefined' ? window.mg : null;
const PT = 0.352778;   // 1 pt = mm
const fN = (v, d = 0) => Number(v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const clone = (o) => JSON.parse(JSON.stringify(o));
const rad = (d) => d * Math.PI / 180;
let UID = 1; const uid = () => 'i' + Date.now().toString(36) + (UID++).toString(36);

// ======================================================================
// Gfx: SVG dan Canvas
// ======================================================================
const dashArr = (d, w) => (Array.isArray(d) ? d : ({ dash: [3, 1.6], dot: [0.4, 1.2], dashdot: [3, 1, 0.4, 1] })[d] || null);
const measCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
export function textWidth(str, size, font = 'Segoe UI', weight = 400, italic = false) {
  if (!measCtx) return String(str).length * size * 0.55;
  measCtx.font = `${italic ? 'italic ' : ''}${weight} 100px ${font}, Arial, sans-serif`;
  return measCtx.measureText(String(str)).width / 100 * size;
}
let SVG_ID = 1;
export class SvgG {
  constructor() { this.o = []; this.defs = []; }
  push(t) { this.o.push(`<g${t ? ` transform="${t}"` : ''}>`); }
  pop() { this.o.push('</g>'); }
  clip(x, y, w, h) { const id = 'lc' + (SVG_ID++); this.defs.push(`<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>`); this.o.push(`<g clip-path="url(#${id})">`); }
  st(s = {}) {
    const a = [];
    a.push(`fill="${s.fill || 'none'}"`); if (s.fill && s.fillOpacity !== undefined) a.push(`fill-opacity="${s.fillOpacity}"`);
    if (s.stroke && (s.width ?? 0.25) > 0) {
      a.push(`stroke="${s.stroke}" stroke-width="${+(s.width ?? 0.25).toFixed(4)}" stroke-linejoin="${s.join || 'round'}" stroke-linecap="${s.cap || 'round'}"`);
      const d = dashArr(s.dash); if (d) a.push(`stroke-dasharray="${d.map(v => +(v * Math.max(1, (s.width ?? 0.25) / 0.25)).toFixed(3)).join(' ')}"`);
    }
    if (s.opacity !== undefined && s.opacity < 1) a.push(`opacity="${s.opacity}"`);
    return a.join(' ');
  }
  path(P, closed, s) { if (P.length < 2) return; this.o.push(`<path d="${P.map((p, i) => (i ? 'L' : 'M') + (+p[0].toFixed(3)) + ' ' + (+p[1].toFixed(3))).join('')}${closed ? 'Z' : ''}" ${this.st(s)}/>`); }
  paths(list, s) { if (!list.length) return; this.o.push(`<path d="${list.map(([P, closed]) => P.map((p, i) => (i ? 'L' : 'M') + (+p[0].toFixed(3)) + ' ' + (+p[1].toFixed(3))).join('') + (closed ? 'Z' : '')).join('')}" ${this.st(s)}/>`); }
  rect(x, y, w, h, s, r = 0) { this.o.push(`<rect x="${+x.toFixed(3)}" y="${+y.toFixed(3)}" width="${+w.toFixed(3)}" height="${+h.toFixed(3)}"${r ? ` rx="${r}"` : ''} ${this.st(s)}/>`); }
  ellipse(cx, cy, rx, ry, s) { this.o.push(`<ellipse cx="${+cx.toFixed(3)}" cy="${+cy.toFixed(3)}" rx="${+rx.toFixed(3)}" ry="${+ry.toFixed(3)}" ${this.st(s)}/>`); }
  dots(P, r, color) { if (P.length) this.o.push(`<g fill="${color}">${P.map(p => `<circle cx="${+p[0].toFixed(3)}" cy="${+p[1].toFixed(3)}" r="${+r.toFixed(3)}"/>`).join('')}</g>`); }
  text(str, x, y, s = {}) {
    const size = s.size || 3, anchor = s.anchor || 'start';
    const dy = s.base === 'top' ? size * 0.78 : s.base === 'middle' ? size * 0.35 : s.base === 'bottom' ? -size * 0.22 : 0;
    const f = `font-family="${esc(s.font || 'Segoe UI')}, Arial, sans-serif" font-size="${+size.toFixed(3)}"${s.weight && s.weight !== 400 ? ` font-weight="${s.weight}"` : ''}${s.italic ? ' font-style="italic"' : ''}`;
    const tr = `translate(${+x.toFixed(3)} ${+y.toFixed(3)})${s.rot ? ` rotate(${+s.rot.toFixed(3)})` : ''}`;
    const t = esc(str);
    if (s.halo) this.o.push(`<text data-noi18n transform="${tr}" y="${+dy.toFixed(3)}" text-anchor="${anchor}" ${f} fill="none" stroke="${s.haloColor || '#fff'}" stroke-width="${s.halo}" stroke-linejoin="round">${t}</text>`);
    this.o.push(`<text data-noi18n transform="${tr}" y="${+dy.toFixed(3)}" text-anchor="${anchor}" ${f} fill="${s.color || '#000'}">${t}</text>`);
  }
  // m = [a,b,c,d,e,f]: piksel gambar → mm
  image(src, w, h, m, opacity = 1) {
    const href = typeof src === 'string' ? src : src.toDataURL(src.__jpeg ? 'image/jpeg' : 'image/png', 0.92);
    this.o.push(`<image href="${href}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" transform="matrix(${m.map(v => +v.toFixed(6)).join(' ')})"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`);
  }
  str() { return (this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '') + this.o.join(''); }
}
export class CanvasG {
  constructor(ctx, k, ox = 0, oy = 0) { this.c = ctx; this.k = k; ctx.setTransform(k, 0, 0, k, ox, oy); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; this.n = 0; }
  push(t) { this.c.save(); if (t) applyTr(this.c, t); this.n++; }
  pop() { this.c.restore(); this.n--; }
  clip(x, y, w, h) { this.c.save(); this.c.beginPath(); this.c.rect(x, y, w, h); this.c.clip(); this.n++; }
  _st(s = {}) {
    const c = this.c;
    if (s.fill) { c.globalAlpha = (s.opacity ?? 1) * (s.fillOpacity ?? 1); c.fillStyle = s.fill; c.fill(); }
    if (s.stroke && (s.width ?? 0.25) > 0) {
      c.globalAlpha = s.opacity ?? 1; c.strokeStyle = s.stroke; c.lineWidth = Math.max(s.width ?? 0.25, 0.35 / this.k);
      const d = dashArr(s.dash); c.setLineDash(d ? d.map(v => v * Math.max(1, (s.width ?? 0.25) / 0.25)) : []);
      c.lineJoin = s.join || 'round'; c.lineCap = s.cap || 'round'; c.stroke(); c.setLineDash([]);
    }
    c.globalAlpha = 1;
  }
  path(P, closed, s) { if (P.length < 2) return; const c = this.c; c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]); if (closed) c.closePath(); this._st(s); }
  paths(list, s) { if (!list.length) return; const c = this.c; c.beginPath(); for (const [P, closed] of list) { c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]); if (closed) c.closePath(); } this._st(s); }
  rect(x, y, w, h, s, r = 0) { const c = this.c; c.beginPath(); if (r && c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); this._st(s); }
  ellipse(cx, cy, rx, ry, s) { const c = this.c; c.beginPath(); c.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2); this._st(s); }
  dots(P, r, color) { const c = this.c; c.fillStyle = color; c.beginPath(); for (const p of P) { c.moveTo(p[0] + r, p[1]); c.arc(p[0], p[1], r, 0, Math.PI * 2); } c.fill(); }
  text(str, x, y, s = {}) {
    const c = this.c, size = s.size || 3;
    c.save(); c.translate(x, y); if (s.rot) c.rotate(rad(s.rot));
    c.font = `${s.italic ? 'italic ' : ''}${s.weight || 400} ${size}px ${s.font || 'Segoe UI'}, Arial, sans-serif`;
    c.textAlign = s.anchor === 'middle' ? 'center' : s.anchor === 'end' ? 'right' : 'left';
    const dy = s.base === 'top' ? size * 0.78 : s.base === 'middle' ? size * 0.35 : s.base === 'bottom' ? -size * 0.22 : 0;
    c.textBaseline = 'alphabetic';
    if (s.halo) { c.lineWidth = s.halo; c.strokeStyle = s.haloColor || '#fff'; c.lineJoin = 'round'; c.strokeText(String(str), 0, dy); }
    c.fillStyle = s.color || '#000'; c.fillText(String(str), 0, dy); c.restore();
  }
  image(src, w, h, m, opacity = 1) {
    const c = this.c; if (!src) return;
    c.save(); c.transform(m[0], m[1], m[2], m[3], m[4], m[5]); c.globalAlpha = opacity;
    try { c.drawImage(src, 0, 0, w, h); } catch { }
    c.restore();
  }
}
function applyTr(c, t) {   // dukung "translate(x y) rotate(a cx cy)" sederhana
  const re = /(translate|rotate|scale)\(([^)]*)\)/g; let m;
  while ((m = re.exec(t))) {
    const a = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'translate') c.translate(a[0], a[1] || 0);
    else if (m[1] === 'scale') c.scale(a[0], a[1] ?? a[0]);
    else { if (a.length > 1) { c.translate(a[1], a[2]); c.rotate(rad(a[0])); c.translate(-a[1], -a[2]); } else c.rotate(rad(a[0])); }
  }
}

// ======================================================================
// Model tata letak
// ======================================================================
export const ITEM_TYPES = {
  map: 'Peta', label: 'Label / teks', picture: 'Gambar', north: 'Panah utara', scalebar: 'Skala batang', legend: 'Legenda',
  table: 'Tabel', roadgrade: 'Profil & grade jalan', rect: 'Persegi', ellipse: 'Elips', line: 'Garis', polyline: 'Polyline', polygon: 'Polygon', arrow: 'Panah'
};
export function newLayout(name = 'Tata letak 1', paper = 'A3', orient = 'landscape') {
  let [w, h] = PAPERS[paper] || PAPERS.A3; if (orient === 'portrait') [w, h] = [h, w];
  return { v: 1, kind: 'MineGeoLayout', name, page: { paper, orient, w, h, color: '#ffffff' }, items: [], grid: { show: false, step: 5, snap: false }, guides: true };
}
const BASE = { x: 10, y: 10, w: 50, h: 30, rot: 0, hidden: false, locked: false, frame: { on: false, color: '#000000', width: 0.3 }, bg: { on: false, color: '#ffffff' }, opacity: 1 };
export function makeItem(type, o = {}) {
  const d = {
    map: { w: 200, h: 140, frame: { on: true, color: '#000000', width: 0.5 }, center: null, scale: 1000, mapRot: 0, layers: null, images: true, dtm: 'style', view: 'plan', az: 35, el: 35, zex: 1, lineScale: 1, pointScale: 1, ctLabels: true, ptLabels: true,
      grid: { on: true, iv: 0, style: 'lines', color: '#7c8a99', width: 0.15, labels: true, size: 2.2, dec: 0, ticks: true, frameStyle: 'none', sep: false }, overview: null },
    label: { w: 60, h: 10, text: 'Teks label', size: 10, color: '#000000', bold: false, italic: false, font: 'Segoe UI', align: 'left', valign: 'top', margin: 1, wrap: true },
    picture: { w: 30, h: 20, src: '', mode: 'fit' },
    north: { w: 12, h: 18, style: 1, color: '#000000', mapId: null, label: true },
    scalebar: { w: 70, h: 9, mapId: null, segs: 4, segLen: 0, units: 'm', height: 2, style: 'box', size: 7, color: '#000000', font: 'Segoe UI' },
    legend: { w: 70, h: 50, mapId: null, title: 'Legenda', size: 7, titleSize: 9, auto: true, manual: '', columns: 1, sym: 7, frame: { on: false, color: '#000000', width: 0.3 } },
    table: { w: 90, h: 24, rows: 3, cols: 3, cells: [['Dibuat oleh', 'Diperiksa oleh', 'Disetujui oleh'], ['', '', ''], ['', '', '']], rowH: [1, 3, 1], size: 6, color: '#000000', border: '#000000', bw: 0.3, header: true },
    roadgrade: { w: 240, h: 110, data: null, title: '', size: 6, titleSize: 9, axisSize: 5.5, autoText: true, ground: true, gradeLabels: true, pvi: true, band: true, legend: true, vex: 0, color: '#1e3a8a', groundColor: '#92400e', frame: { on: true, color: '#000000', width: 0.3 } },
    rect: { w: 40, h: 25, stroke: '#000000', width: 0.4, dash: 'solid', fill: '#ffffff', fillOn: false, radius: 0 },
    ellipse: { w: 30, h: 20, stroke: '#000000', width: 0.4, dash: 'solid', fill: '#ffffff', fillOn: false },
    line: { w: 40, h: 0.01, pts: [[0, 0], [40, 0]], stroke: '#000000', width: 0.4, dash: 'solid' },
    polyline: { pts: [], stroke: '#000000', width: 0.4, dash: 'solid' },
    polygon: { pts: [], stroke: '#000000', width: 0.4, dash: 'solid', fill: '#e2e8f0', fillOn: true },
    arrow: { pts: [[0, 0], [40, 0]], w: 40, h: 0.01, stroke: '#000000', width: 0.4, dash: 'solid', head: 3, headStart: false, headEnd: true }
  }[type] || {};
  const it = { ...clone(BASE), ...clone(d), ...clone(o), id: uid(), type };
  if (!it.name) it.name = ITEM_TYPES[type] || type;
  if (it.autoText && !(it.w0 > 0)) { it.w0 = it.w; it.h0 = it.h; }
  return it;
}
// templat standar A3 (mirip contoh QGIS: peta di kiri, panel judul / legenda / tanda tangan di kanan)
export function standardLayout(name = 'Tata letak A3') {
  const L = newLayout(name, 'A3', 'landscape');
  const P = (t, o) => { const it = makeItem(t, o); L.items.push(it); return it; };
  P('rect', { name: 'Bingkai halaman', x: 5, y: 5, w: 410, h: 287, width: 0.7, locked: true });
  const m = P('map', { name: 'Peta utama', x: 12, y: 12, w: 286, h: 273 });
  P('rect', { name: 'Panel kanan', x: 302, y: 12, w: 106, h: 273, width: 0.5 });
  P('label', { name: 'Judul', x: 304, y: 15, w: 102, h: 14, text: '[%proyek%]', size: 14, bold: true, align: 'center', valign: 'middle' });
  P('line', { name: 'Garis 1', x: 302, y: 31, w: 106, h: 0.01, pts: [[0, 0], [106, 0]], width: 0.4 });
  P('north', { name: 'Panah utara', x: 306, y: 34, w: 11, h: 17, mapId: m.id });
  P('label', { name: 'Teks skala', x: 321, y: 34, w: 84, h: 6, text: 'SKALA 1 : [%skala_angka%]', size: 8, bold: true });
  P('scalebar', { name: 'Skala batang', x: 321, y: 41, w: 70, h: 9, mapId: m.id });
  P('label', { name: 'Info proyeksi', x: 305, y: 53, w: 100, h: 13, text: 'Proyeksi : Transverse Mercator\nDatum : [%crs%]\nSistem grid : Grid Universal Transverse Mercator', size: 5.5 });
  P('line', { name: 'Garis 2', x: 302, y: 68, w: 106, h: 0.01, pts: [[0, 0], [106, 0]], width: 0.4 });
  P('picture', { name: 'Logo', x: 330, y: 70, w: 50, h: 18 });
  P('line', { name: 'Garis 3', x: 302, y: 90, w: 106, h: 0.01, pts: [[0, 0], [106, 0]], width: 0.4 });
  P('label', { name: 'Judul diagram lokasi', x: 304, y: 91, w: 102, h: 5, text: 'DIAGRAM LOKASI', size: 6.5, bold: true, align: 'center' });
  P('map', { name: 'Peta lokasi', x: 306, y: 97, w: 98, h: 50, frame: { on: true, color: '#000000', width: 0.3 }, grid: { on: false, iv: 0, style: 'lines', color: '#94a3b8', width: 0.1, labels: false, size: 1.8, dec: 0, ticks: false, frameStyle: 'none' }, overview: { mapId: m.id, color: '#ef4444', width: 0.6 }, scaleMul: 4, ptLabels: false, ctLabels: false });
  P('line', { name: 'Garis 4', x: 302, y: 150, w: 106, h: 0.01, pts: [[0, 0], [106, 0]], width: 0.4 });
  P('legend', { name: 'Legenda', x: 305, y: 152, w: 100, h: 62, mapId: m.id, title: 'Legenda :' });
  P('label', { name: 'Sumber', x: 305, y: 216, w: 100, h: 22, text: 'Sumber :\n1. Hasil pengukuran topografi\n2. Data perencanaan tambang\nTanggal cetak : [%tanggal%]', size: 5 });
  P('table', { name: 'Tanda tangan', x: 304, y: 241, w: 102, h: 42, cells: [['Dibuat oleh', 'Diperiksa oleh', 'Disetujui oleh'], ['', '', ''], ['', '', '']], rowH: [1, 4, 1] });
  return L;
}

// ======================================================================
// Teks dinamis: [%proyek%], [%skala%], [%tanggal%] … (juga ekspresi umum QGIS)
// ======================================================================
export const DYN = [
  ['[%proyek%]', 'Nama proyek'], ['[%tata_letak%]', 'Nama tata letak'], ['[%tanggal%]', 'Tanggal (1 Desember 2026)'], ['[%tanggal:dd/MM/yyyy%]', 'Tanggal (dd/MM/yyyy)'],
  ['[%jam%]', 'Jam'], ['[%skala%]', 'Skala peta (1 : 1000)'], ['[%skala_angka%]', 'Angka skala (1000)'], ['[%crs%]', 'Sistem koordinat'], ['[%epsg%]', 'Kode EPSG'],
  ['[%pusat_e%]', 'Koordinat pusat E'], ['[%pusat_n%]', 'Koordinat pusat N'], ['[%grid%]', 'Interval grid'], ['[%rotasi%]', 'Rotasi peta'], ['[%halaman%]', 'Ukuran halaman'], ['[%pengguna%]', 'Nama pengguna']
];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
function fmtDate(d, f) {
  const p2 = (n) => String(n).padStart(2, '0');
  const T = { yyyy: d.getFullYear(), yy: String(d.getFullYear()).slice(2), MMMM: MONTHS[d.getMonth()], MMM: MONTHS[d.getMonth()].slice(0, 3), MM: p2(d.getMonth() + 1), M: d.getMonth() + 1, dd: p2(d.getDate()), d: d.getDate(), HH: p2(d.getHours()), H: d.getHours(), mm: p2(d.getMinutes()), ss: p2(d.getSeconds()) };
  return String(f).replace(/yyyy|yy|MMMM|MMM|MM|M|dd|d|HH|H|mm|ss/g, (k) => T[k]);
}
export function crsText() { const c = S.project.crs; return c?.zone ? `WGS 84 / UTM zona ${c.zone}${c.south ? 'S' : 'N'}` : 'Koordinat proyek (m)'; }
export function epsgText() { const c = S.project.crs; return c?.zone ? 'EPSG:' + ((c.south ? 32700 : 32600) + c.zone) : '-'; }
export function evalText(txt, L, it) {
  const m = mapFor(L, it); const now = new Date();
  const sc = m ? m.scale : 0;
  const vars = {
    proyek: S.project.name || 'Proyek', project_title: S.project.name || 'Proyek', tata_letak: L.name, layout_name: L.name,
    tanggal: fmtDate(now, 'd MMMM yyyy'), jam: fmtDate(now, 'HH:mm'),
    skala: m ? '1 : ' + fN(sc) : '-', skala_angka: m ? fN(sc) : '-', map_scale: m ? String(Math.round(sc)) : '-',
    crs: crsText(), map_crs_description: crsText(), epsg: epsgText(), map_crs: epsgText(),
    pusat_e: m && m.center ? fN(m.center[0], 2) : '-', pusat_n: m && m.center ? fN(m.center[1], 2) : '-',
    grid: m ? fN(gridIv(m)) + ' m' : '-', rotasi: m ? fN(m.mapRot || 0, 1) + '°' : '-',
    halaman: `${L.page.paper || ''} ${L.page.w} × ${L.page.h} mm`.trim(), pengguna: S.settings.userName || '', user_full_name: S.settings.userName || ''
  };
  return String(txt ?? '').replace(/\[%\s*([^%]+?)\s*%\]/g, (all, e) => {
    let m1;
    if ((m1 = e.match(/^tanggal:(.+)$/))) return fmtDate(now, m1[1]);
    if ((m1 = e.match(/^@?(\w+)$/)) && vars[m1[1]] !== undefined) return vars[m1[1]];
    // ekspresi QGIS yang umum
    if ((m1 = e.match(/^format_number\(\s*@?(\w+)\s*(?:,\s*(\d+))?\s*\)$/)) && vars[m1[1]] !== undefined) { const v = parseFloat(vars[m1[1]]); return isFinite(v) ? fN(v, +(m1[2] || 0)) : vars[m1[1]]; }
    if ((m1 = e.match(/^format_date\(\s*now\(\)\s*,\s*'([^']+)'\s*\)$/))) return fmtDate(now, m1[1]);
    if (/^now\(\)$/.test(e)) return fmtDate(now, 'dd/MM/yyyy HH:mm');
    if ((m1 = e.match(/^'([^']*)'\s*\|\|\s*@?(\w+)$/)) && vars[m1[2]] !== undefined) return m1[1] + vars[m1[2]];
    return all;
  });
}
function mapFor(L, it) {
  const id = it && (it.mapId || it.type === 'map' && it.id);
  return L.items.find(x => x.type === 'map' && x.id === id) || L.items.find(x => x.type === 'map') || null;
}

// ======================================================================
// Peta: transformasi dunia (m) ↔ mm lokal item
// ======================================================================
export function mapTr(m) {
  const k = 1000 / m.scale, r = rad(m.mapRot || 0), c = Math.cos(r), s = Math.sin(r);
  const [cx, cy] = m.center || [0, 0];
  const to = (x, y) => { const dx = x - cx, dy = y - cy; return [m.w / 2 + (dx * c + dy * s) * k, m.h / 2 + (dx * s - dy * c) * k]; };
  const from = (u, v) => { const a = (u - m.w / 2) / k, b = (v - m.h / 2) / k; return [cx + a * c + b * s, cy + a * s - b * c]; };
  // kotak dunia yang tercakup (untuk seleksi data)
  const cs = [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]].map(([u, v]) => from(u, v));
  const bb = [Math.min(...cs.map(p => p[0])), Math.min(...cs.map(p => p[1])), Math.max(...cs.map(p => p[0])), Math.max(...cs.map(p => p[1]))];
  return { k, to, from, corners: cs, bb, c, s };
}
export function gridIv(m) { return m.grid && m.grid.iv > 0 ? m.grid.iv : niceIv(m.w / (1000 / m.scale) / 5); }
export function ensureMapCenter(m) {
  if (m.center && isFinite(m.center[0])) return;
  const b = extent(true);
  if (b) {
    m.center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const need = Math.max((b[2] - b[0]) / (m.w / 1000), (b[3] - b[1]) / (m.h / 1000)) * 1.06 * (m.scaleMul || 1);
    m.scale = niceScale(need);
  } else { m.center = [0, 0]; m.scale = 1000; }
}
export function niceScale(v) {
  const L = [100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 7500, 10000, 12500, 15000, 20000, 25000, 50000, 75000, 100000, 250000, 500000, 1000000];
  return L.find(x => x >= v) || Math.ceil(v / 100000) * 100000;
}
const DASHMAP = { dash: 'dash', dot: 'dot', dashdot: 'dashdot' };
function mapLayers(m) {
  return S.project.layers.filter(l => (m.layers ? m.layers.includes(l.id) : l.visible));
}
// ---------- tampilan 3D (ortografis, sudut azimuth / elevasi seperti jendela peta) ----------
export const is3D = (m) => m.view === '3d';
export function ensureZ(m) { if (isFinite(m.cz)) return; const b = extent(true); m.cz = b ? (b[4] + b[5]) / 2 : 0; }
export function proj3(m) {
  ensureZ(m);
  const k = 1000 / m.scale, D = Math.PI / 180, a = (+m.az || 0) * D, e = Math.max(-89.9, Math.min(90, +m.el || 0)) * D;
  const f = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)];
  const u = [Math.sin(a) * Math.sin(e), Math.cos(a) * Math.sin(e), Math.cos(e)];
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const [cx, cy] = m.center || [0, 0], cz = m.cz || 0, zx = +m.zex > 0 ? +m.zex : 1;
  const P = (p) => { const dx = p[0] - cx, dy = p[1] - cy, dz = ((+p[2] || 0) - cz) * zx; return [m.w / 2 + (dx * r[0] + dy * r[1] + dz * r[2]) * k, m.h / 2 - (dx * u[0] + dy * u[1] + dz * u[2]) * k, dx * f[0] + dy * f[1] + dz * f[2]]; };
  // geser layar (mm) → geser dunia
  const pan = (du, dv) => { const a1 = -du / k, b1 = dv / k; return [r[0] * a1 + u[0] * b1, r[1] * a1 + u[1] * b1, (r[2] * a1 + u[2] * b1) / zx]; };
  return { P, k, r, u, f, pan };
}
// ---------- DTM sesuai tampilan di jendela (warna tunggal / elevasi / kelas elevasi / kemiringan, bayangan, garis segitiga) ----------
const hexRGB = (h) => { const x = String(h || '#8fa3b8').replace('#', ''); const v = x.length === 3 ? x.split('').map(c => c + c).join('') : x.padEnd(6, '0'); return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
function zRange(d) { let z0 = Infinity, z1 = -Infinity; for (const p of d.pts) { if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2]; } if (!isFinite(z0)) { z0 = 0; z1 = 1; } if (z1 - z0 < 1e-6) z1 = z0 + 1; return [z0, z1]; }
const niceStepL = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v || 1))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
export function dtmColorer(d, ds) {
  let [z0, z1] = zRange(d);
  if (ds.color === 'elev') return { fn: (A, B, C) => paletteColor(ds.palette, ((A[2] + B[2] + C[2]) / 3 - z0) / (z1 - z0)), z0, z1 };
  if (ds.color === 'band') {
    const iv = ds.interval > 0 ? ds.interval : niceStepL((z1 - z0) / 12); z0 = Math.floor(z0 / iv) * iv; let nb = Math.max(1, Math.ceil((z1 - z0) / iv - 1e-9)); if (nb > 256) nb = 256;
    const cols = Array.from({ length: nb }, (_, k) => paletteColor(ds.palette, nb === 1 ? 0.5 : k / (nb - 1)));
    return { fn: (A, B, C) => cols[Math.max(0, Math.min(nb - 1, Math.floor(((A[2] + B[2] + C[2]) / 3 - z0) / iv)))], bands: cols.map((c, k) => ({ c, a: z0 + k * iv, b: z0 + (k + 1) * iv })) };
  }
  if (ds.color === 'slope') {
    const cls = (ds.slopeClasses && ds.slopeClasses.length ? ds.slopeClasses : [5, 10, 15, 20, 30, 45, 60]).slice().sort((a, b) => a - b); const nc = cls.length + 1;
    const cols = Array.from({ length: nc }, (_, k) => paletteColor(ds.slopePalette || 'slope', nc === 1 ? 0 : k / (nc - 1)));
    return { fn: (A, B, C) => { const sd = slopeDeg(A, B, C); let k = cls.findIndex(v => sd < v); if (k < 0) k = cls.length; return cols[k]; }, slope: cols.map((c, k) => ({ c, a: k ? cls[k - 1] : 0, b: cls[k] })) };
  }
  if (ds.color === 'faces') { const c = hexRGB(ds.single); return { fn: (A, B, C) => faceColor(c, A, B, C), single: c }; }
  const c = hexRGB(ds.single); return { fn: () => c, single: c };
}
const LIGHT = (() => { const v = [-0.45, 0.55, 0.7]; const n = Math.hypot(...v); return v.map(x => x / n); })();
function shadeOf(A, B, C, zx) {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = (B[2] - A[2]) * zx, vx = C[0] - A[0], vy = C[1] - A[1], vz = (C[2] - A[2]) * zx;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  return 0.5 + 0.5 * Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / L);
}
// gambar DTM sebagai raster (sisi segitiga di-mm item) → g.image; 3D: segitiga diurutkan jauh → dekat
function drawDTMs(g, m, toP, opt, is3) {
  const list = S.project.dtms.filter(d => d.visible && d.tris && d.tris.length);
  if (!list.length || m.dtm === 'none') return;
  const pxmm = Math.max(2, Math.min(opt.svg ? 10 : (g.k || 6), 4096 / Math.max(m.w, m.h)));
  const W = Math.max(1, Math.ceil(m.w * pxmm)), H = Math.max(1, Math.ceil(m.h * pxmm));
  for (const d of list) {
    const ds = m.dtm === 'wire' ? { faces: false, edges: true, edgeColor: '#94a3b8', edgeOpacity: 0.8 } : dtmStyle(d);
    if (ds.faces === false && !ds.edges) continue;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
    c.setTransform(pxmm, 0, 0, pxmm, 0, 0); c.lineJoin = 'round';
    const Q = d.pts.map(p => toP(p));
    const col = ds.faces !== false ? dtmColorer(d, ds) : null; const zx = +m.zex > 0 ? +m.zex : 1;
    const idx = []; const nT = Math.min(d.tris.length / 3, 600000);
    for (let t = 0; t < nT; t++) {
      const a = Q[d.tris[3 * t]], b = Q[d.tris[3 * t + 1]], cc = Q[d.tris[3 * t + 2]];
      if (Math.max(a[0], b[0], cc[0]) < -1 || Math.min(a[0], b[0], cc[0]) > m.w + 1 || Math.max(a[1], b[1], cc[1]) < -1 || Math.min(a[1], b[1], cc[1]) > m.h + 1) continue;
      idx.push(t);
    }
    if (is3) idx.sort((x, y) => { const dx = Q[d.tris[3 * x]][2] + Q[d.tris[3 * x + 1]][2] + Q[d.tris[3 * x + 2]][2], dy = Q[d.tris[3 * y]][2] + Q[d.tris[3 * y + 1]][2] + Q[d.tris[3 * y + 2]][2]; return dy - dx; });
    const seam = 0.7 / pxmm;
    for (const t of idx) {
      const ia = d.tris[3 * t], ib = d.tris[3 * t + 1], ic = d.tris[3 * t + 2]; const a = Q[ia], b = Q[ib], cc = Q[ic];
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(cc[0], cc[1]); c.closePath();
      if (col) {
        const A = d.pts[ia], B = d.pts[ib], C = d.pts[ic]; let rgb = col.fn(A, B, C);
        if (ds.shade) { const f = shadeOf(A, B, C, zx); rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f]; }
        const st = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`; c.fillStyle = st; c.fill(); c.strokeStyle = st; c.lineWidth = seam; c.stroke();
      }
      if (ds.edges) { c.globalAlpha = Math.max(0.05, Math.min(1, ds.edgeOpacity ?? 0.6)); c.strokeStyle = ds.edgeColor || '#1e293b'; c.lineWidth = Math.max(0.05, 0.08 * (m.lineScale || 1)); c.stroke(); c.globalAlpha = 1; }
    }
    g.image(cv, W, H, [1 / pxmm, 0, 0, 1 / pxmm, 0, 0], m.dtm === 'wire' ? 1 : Math.max(0.05, Math.min(1, ds.opacity ?? 1)));
  }
}
// isi peta: citra, DTM (opsional), string / titik, label kontur & deskripsi, grid, overview
export function drawMapInner(g, m, L, opt = {}) {
  ensureMapCenter(m);
  const is3 = is3D(m);
  const T = mapTr(m); const [bx0, by0, bx1, by1] = is3 ? [-Infinity, -Infinity, Infinity, Infinity] : T.bb;
  const pad = is3 ? 0 : Math.max(bx1 - bx0, by1 - by0) * 0.02;
  const P3 = is3 ? proj3(m).P : null;
  const toP = is3 ? P3 : (p) => T.to(p[0], p[1]);
  g.clip(0, 0, m.w, m.h);
  if (m.bg && m.bg.on) g.rect(0, 0, m.w, m.h, { fill: m.bg.color });
  // citra / orthophoto
  if (m.images !== false && !is3) {
    for (const img of S.images) {
      if (!img.visible) continue;
      const cv = IMG.getCanvas(img.id); if (!cv) continue;
      const fp = IMG.footprint(img); if (Math.max(...fp.map(p => p[0])) < bx0 || Math.min(...fp.map(p => p[0])) > bx1 || Math.max(...fp.map(p => p[1])) < by0 || Math.min(...fp.map(p => p[1])) > by1) continue;
      const cw = cv.width - 2, ch = cv.height - 2;
      // piksel kanvas (u,v) → kolom/baris asli → dunia → mm  (affine dari 3 titik)
      const W = (u, v) => { const w = IMG.worldOfPixel(img, (u - 1) * img.w / cw, (v - 1) * img.h / ch); return T.to(w[0], w[1]); };
      const p0 = W(0, 0), p1 = W(cv.width, 0), p2 = W(0, cv.height);
      const mtx = [(p1[0] - p0[0]) / cv.width, (p1[1] - p0[1]) / cv.width, (p2[0] - p0[0]) / cv.height, (p2[1] - p0[1]) / cv.height, p0[0], p0[1]];
      if (opt.svg) { if (!cv.__url) { try { cv.__url = cv.toDataURL('image/jpeg', 0.9); } catch { cv.__url = ''; } } if (cv.__url) g.image(cv.__url, cv.width, cv.height, mtx, img.opacity ?? 1); }
      else g.image(cv, cv.width, cv.height, mtx, img.opacity ?? 1);
    }
  }
  // DTM: sesuai tampilan (warna / bayangan / garis segitiga seperti di jendela) atau jaring tipis
  drawDTMs(g, m, toP, opt, is3);
  // string & titik
  const ls = (m.lineScale || 1), ps = (m.pointScale || 1);
  const labels = [];
  // urutan layer seperti panel: layer paling atas di panel digambar paling akhir (di atas)
  for (const ly of mapLayers(m).slice().reverse()) {
    const groups = new Map();   // gabung path sewarna & setebal → SVG lebih kecil
    for (const it of ly.items) {
      if (it.hidden) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of it.pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      if (x1 < bx0 - pad || x0 > bx1 + pad || y1 < by0 - pad || y0 > by1 + pad) continue;
      let st = null; try { st = effStyle(ly, it); } catch { }
      if (st && st.visible === false) continue;
      const col = st?.color || ly.color || '#111827';
      const P = it.pts.map(toP);
      if (it.type === 'points' || it.pts.length === 1) {
        const key = 'p|' + col; if (!groups.has(key)) groups.set(key, { kind: 'p', col, pts: [] }); { const g = groups.get(key).pts; for (const p of P) g.push(p); }
      } else if (st?.line !== 'none') {
        const w = 0.18 * (st?.width || 1) * ls; const dash = DASHMAP[st?.line] || '';
        const key = `l|${col}|${w}|${dash}`; if (!groups.has(key)) groups.set(key, { kind: 'l', col, w, dash, list: [] }); groups.get(key).list.push([P, it.closed]);
      }
      // label
      if (ly.contour) { if (m.ctLabels !== false && !is3) it.pts.forEach((p, i) => { if (p[3]) labels.push({ s: P[i], a: P[Math.max(0, i - 1)], b: P[Math.min(P.length - 1, i + 1)], t: p[3], col, ct: true }); }); }
      else if (m.ptLabels !== false && st && (st.lblDesc || st.lblZ || st.lblSn)) {
        it.pts.forEach((p, i) => { const parts = []; if (st.lblSn && i === 0) parts.push(String(it.sn)); if (st.lblDesc && p[3]) parts.push(p[3]); if (st.lblZ) parts.push((+p[2] || 0).toFixed(2)); if (parts.length) labels.push({ s: P[i], t: parts.join(' '), col }); });
      }
    }
    for (const gr of groups.values()) {
      if (gr.kind === 'p') g.dots(gr.pts, 0.35 * ps, gr.col);
      else g.paths(gr.list, { stroke: gr.col, width: gr.w, dash: gr.dash || null });
    }
  }
  // label kontur / deskripsi (hindari bertumpuk)
  const seen = []; const lsz = 1.6 * (m.lblScale || 1);
  for (const l of labels) {
    const [x, y] = l.s; if (x < -2 || y < -2 || x > m.w + 2 || y > m.h + 2) continue;
    if (seen.some(q => Math.abs(q[0] - x) < lsz * 4 && Math.abs(q[1] - y) < lsz * 1.4)) continue;
    seen.push([x, y]);
    if (l.ct) { let ang = Math.atan2(l.b[1] - l.a[1], l.b[0] - l.a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; g.text(l.t, x, y, { size: lsz, color: l.col, anchor: 'middle', base: 'middle', rot: ang, halo: lsz * 0.35, haloColor: '#ffffff', weight: 600 }); }
    else g.text(l.t, x + 0.8, y - 0.6, { size: lsz, color: l.col, halo: lsz * 0.3, haloColor: '#ffffff' });
  }
  // kotak overview (lokasi peta lain)
  if (m.overview && m.overview.mapId && !is3) {
    const o = L.items.find(x => x.id === m.overview.mapId && x.type === 'map');
    if (o && o.center) { const To = mapTr(o); g.path(To.corners.map(p => T.to(p[0], p[1])), true, { stroke: m.overview.color || '#ef4444', width: m.overview.width || 0.5, fill: m.overview.fill ? m.overview.color : null, fillOpacity: 0.15 }); }
  }
  // grid koordinat (di dalam bingkai)
  const G = m.grid || {}; let gl = null;
  if (G.on && !is3) {
    const iv = gridIv(m); gl = { iv, xs: [], ys: [] };
    for (let x = Math.ceil(bx0 / iv) * iv; x <= bx1 + 1e-9; x += iv) gl.xs.push(x);
    for (let y = Math.ceil(by0 / iv) * iv; y <= by1 + 1e-9; y += iv) gl.ys.push(y);
    if (gl.xs.length * gl.ys.length < 40000) {
      if (G.style === 'lines') {
        const list = [];
        for (const x of gl.xs) list.push([[T.to(x, by0 - iv), T.to(x, by1 + iv)], false]);
        for (const y of gl.ys) list.push([[T.to(bx0 - iv, y), T.to(bx1 + iv, y)], false]);
        g.paths(list, { stroke: G.color || '#7c8a99', width: G.width || 0.15, dash: G.dash || null });
      } else if (G.style === 'cross') {
        const list = []; const c = 1.6;
        for (const x of gl.xs) for (const y of gl.ys) { const p = T.to(x, y); list.push([[[p[0] - c, p[1]], [p[0] + c, p[1]]], false], [[[p[0], p[1] - c], [p[0], p[1] + c]], false]); }
        g.paths(list, { stroke: G.color || '#334155', width: G.width || 0.15 });
      }
    }
  }
  g.pop();
  return { gl };
}
export function drawMapContent(g, m, L, opt = {}) { const r = drawMapInner(g, m, L, opt); drawMapGridLabels(g, m, r.gl); return r; }
// label grid & tanda di luar bingkai peta
export function drawMapGridLabels(g, m, gl) {
  const G = m.grid || {}; const T = mapTr(m); const [bx0, by0, bx1, by1] = T.bb;
  if (gl && G.on && G.labels !== false) {
    const sz = G.size || 2.2; const out = [];
    const edges = [[[0, 0], [m.w, 0], 'top'], [[m.w, 0], [m.w, m.h], 'right'], [[0, m.h], [m.w, m.h], 'bottom'], [[0, 0], [0, m.h], 'left']];
    const inter = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]]; const den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null; };
    const fmtv = (v) => G.sep ? fN(v, G.dec || 0).replace(/\B(?<!\.\d*)(?=(\d{3})+(?!\d))/g, ' ') : (+v).toFixed(G.dec || 0);
    const doLine = (A, B, val, axis) => {
      for (const [c, d, side] of edges) {
        if ((axis === 'E' && (side === 'left' || side === 'right') && !m.mapRot) || (axis === 'N' && (side === 'top' || side === 'bottom') && !m.mapRot)) continue;
        const p = inter(A, B, c, d); if (!p) continue;
        if ((side === 'top' || side === 'bottom') && (p[0] < sz || p[0] > m.w - sz)) continue;
        if ((side === 'left' || side === 'right') && (p[1] < sz || p[1] > m.h - sz)) continue;
        out.push({ p, side, t: fmtv(val) });
      }
    };
    for (const x of gl.xs) doLine(T.to(x, by0 - gl.iv * 2), T.to(x, by1 + gl.iv * 2), x, 'E');
    for (const y of gl.ys) doLine(T.to(bx0 - gl.iv * 2, y), T.to(bx1 + gl.iv * 2, y), y, 'N');
    const tick = G.ticks ? 1.2 : 0; const col = '#111827';
    const tl = [];
    for (const o of out) {
      const [x, y] = o.p;
      if (o.side === 'top') { if (tick) tl.push([[[x, 0], [x, -tick]], false]); g.text(o.t, x, -tick - 0.6, { size: sz, color: col, anchor: 'middle', base: 'bottom' }); }
      if (o.side === 'bottom') { if (tick) tl.push([[[x, m.h], [x, m.h + tick]], false]); g.text(o.t, x, m.h + tick + 0.6, { size: sz, color: col, anchor: 'middle', base: 'top' }); }
      if (o.side === 'left') { if (tick) tl.push([[[0, y], [-tick, y]], false]); g.text(o.t, -tick - 0.6, y, { size: sz, color: col, anchor: 'middle', base: 'bottom', rot: -90 }); }
      if (o.side === 'right') { if (tick) tl.push([[[m.w, y], [m.w + tick, y]], false]); g.text(o.t, m.w + tick + 0.6, y, { size: sz, color: col, anchor: 'middle', base: 'bottom', rot: 90 }); }
    }
    g.paths(tl, { stroke: '#111827', width: 0.2 });
  }
}

// ======================================================================
// Gambar satu item (koordinat lokal 0..w, 0..h)
// ======================================================================
function wrapText(line, size, maxW, o) {
  if (!o.wrap || !(maxW > 0) || textWidth(line, size, o.font, o.bold ? 700 : 400, o.italic) <= maxW) return [line];
  const words = line.split(/(\s+)/); const out = []; let cur = '';
  for (const w of words) { const t = cur + w; if (cur && textWidth(t.trim(), size, o.font, o.bold ? 700 : 400, o.italic) > maxW) { out.push(cur.trim()); cur = w.trimStart(); } else cur = t; }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [''];
}
// entri otomatis legenda (tiap entri punya kunci tetap agar nama / tampil / urutan bisa diatur manual)
export function legendAuto(L, it) {
  const m = mapFor(L, it); const out = [];
  const lys = m ? mapLayers(m) : S.project.layers.filter(l => l.visible);
  // per layer: ikut style project → entri style project; style layer sendiri → entri style layer itu; warna polos → entri layer
  const stName = (st) => st.name || `String ${st.from}${st.to !== st.from ? '–' + st.to : ''}`;
  const lyEntry = (l) => ({ key: 'ly' + l.id, color: l.color, auto: l.name, kind: l.items.every(i => i.type === 'points') ? 'point' : l.items.every(i => i.closed) ? 'poly' : 'line' });
  const projUsed = new Set(), rest = [];
  for (const l of lys) {
    const src = layerStyleSrc(l), list = styleListOf(l);
    if (!usesStyle(l) || !list.length) { if (l.items.length) rest.push(lyEntry(l)); continue; }
    if (l.contour) { rest.push({ key: 'ct' + l.id, color: l.contour.cMajor || l.color, auto: l.name, kind: 'line' }); continue; }
    const used = new Set(); for (const i of l.items) { try { used.add(effStyle(l, i).color); } catch { } }
    if (src === 'project') used.forEach(c => projUsed.add(c));
    else for (const st of list) if (st.visible !== false && used.has(st.color)) rest.push({ key: `ls${l.id}-${st.from}-${st.to}`, color: st.color, auto: `${stName(st)} (${l.name})`, kind: 'line', dash: DASHMAP[st.line] || null });
  }
  for (const st of S.project.styles) if (st.visible !== false && projUsed.has(st.color)) out.push({ key: `st${st.from}-${st.to}`, color: st.color, auto: stName(st), kind: 'line', dash: DASHMAP[st.line] || null });
  out.push(...rest);
  // DTM sesuai warna tampilannya (tunggal / kelas elevasi / gradasi / kemiringan)
  if (!m || m.dtm !== 'none') for (const d of S.project.dtms) {
    if (!d.visible || !d.tris?.length) continue;
    const ds = m && m.dtm === 'wire' ? null : dtmStyle(d);
    const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`; const f2 = (v) => fN(v, Math.abs(v) < 100 ? 1 : 0);
    if (!ds || ds.faces === false) { out.push({ key: 'dt' + d.id, color: ds ? (ds.edgeColor || '#1e293b') : '#94a3b8', auto: d.name, kind: 'line' }); continue; }
    const C = dtmColorer(d, ds);
    if (C.single) out.push({ key: 'dt' + d.id, color: rgb(C.single), auto: d.name, kind: 'poly' });
    else if (C.bands) { const B = C.bands.length > 12 ? C.bands.filter((_, i) => i % Math.ceil(C.bands.length / 12) === 0) : C.bands; B.slice().reverse().forEach((b, i) => out.push({ key: `dt${d.id}b${b.a}`, color: rgb(b.c), auto: `${d.name}: ${f2(b.a)} – ${f2(b.b)} m`, kind: 'poly' })); }
    else if (C.slope) C.slope.slice().reverse().forEach(b => out.push({ key: `dt${d.id}s${b.a}`, color: rgb(b.c), auto: `${d.name}: ${b.b === undefined ? '≥ ' + b.a : b.a + ' – ' + b.b}°`, kind: 'poly' }));
    else for (let k = 4; k >= 0; k--) { const z = C.z0 + (C.z1 - C.z0) * k / 4; out.push({ key: `dt${d.id}e${k}`, color: rgb(paletteColor(ds.palette, k / 4)), auto: `${d.name}: ${f2(z)} m`, kind: 'poly' }); }
  }
  if (m && m.images !== false) for (const im of imagesTop()) if (im.visible) out.push({ key: 'im' + im.id, color: '#64748b', auto: im.name || 'Citra', kind: 'image' });
  // pengaturan per entri: it.ents[key] = { on, label }, it.order = [key...]
  const E = it.ents || {}; const ord = it.order || [];
  for (const e of out) { const o = E[e.key] || {}; e.on = o.on !== false; e.label = (o.label && String(o.label).trim()) || e.auto; }
  const pos = (k) => { const i = ord.indexOf(k); return i < 0 ? 1e9 : i; };
  return out.map((e, i) => [e, i]).sort((x, y) => (pos(x[0].key) - pos(y[0].key)) || (x[1] - y[1])).map(x => x[0]);
}
export function legendEntries(L, it) {
  if (!it.auto) return manualEntries(it.manual);
  return legendAuto(L, it).filter(e => e.on).map(({ color, label, kind, dash }) => ({ color, label, kind, dash })).concat(manualEntries(it.manual));
}
function manualEntries(txt) {
  const out = [];
  for (const ln of String(txt || '').split(/\r?\n/)) {
    const m = ln.match(/^\s*(#[0-9a-f]{3,8})\s*[;,|]\s*(?:(garis|line|titik|point|area|poly|polygon)\s*[;,|]\s*)?(.+)$/i);
    if (m) out.push({ color: m[1], kind: /titik|point/i.test(m[2] || '') ? 'point' : /area|poly/i.test(m[2] || '') ? 'poly' : 'line', label: m[3].trim() });
  }
  return out;
}
function northShape(g, it, rot = 0) {
  const w = it.w, h = it.h, c = it.color || '#000';
  const cx = w / 2, top = it.label ? h * 0.26 : 1, bot = h - 1, ww = Math.min(w * 0.42, (bot - top) * 0.34);
  g.push(`rotate(${rot} ${cx} ${(top + bot) / 2})`);
  const mid = top + (bot - top) * 0.72;
  if (it.style === 2) {
    g.path([[cx, top], [cx + ww, bot], [cx, mid], [cx - ww, bot]], true, { fill: c, stroke: c, width: 0.2 });
  } else if (it.style === 3) {
    g.path([[cx, top], [cx, bot]], false, { stroke: c, width: 0.4 }); g.path([[cx - ww * 0.7, top + ww * 1.2], [cx, top], [cx + ww * 0.7, top + ww * 1.2]], false, { stroke: c, width: 0.4 });
  } else {
    g.path([[cx, top], [cx + ww, bot], [cx, mid]], true, { fill: c, stroke: c, width: 0.2 });
    g.path([[cx, top], [cx, mid], [cx - ww, bot]], true, { fill: '#ffffff', stroke: c, width: 0.25 });
  }
  if (it.label) g.text('N', cx, top - 0.8, { size: Math.min(h * 0.22, w * 0.5), anchor: 'middle', base: 'bottom', weight: 700, color: c });
  g.pop();
}
// TEKS PROPORSIONAL: bila it.autoText, semua ukuran huruf item dikali √(luas kotak / luas acuan) — perbesar / perkecil
// kotak = tulisan ikut membesar / mengecil; ukuran dasar tetap diatur di properti (pt)
export const kText = (it) => (it && it.autoText && it.w0 > 0 && it.h0 > 0 ? Math.sqrt(Math.max(1e-6, Math.abs(it.w * it.h)) / (it.w0 * it.h0)) : 1);
export function drawItem(g, it, L, opt = {}) {
  const w = it.w, h = it.h;
  const T = `translate(${+it.x.toFixed(4)} ${+it.y.toFixed(4)})${it.rot ? ` rotate(${it.rot} ${w / 2} ${h / 2})` : ''}`;
  g.push(T);
  if (it.opacity !== undefined && it.opacity < 1 && g instanceof CanvasG) g.c.globalAlpha = it.opacity;
  if (it.bg && it.bg.on && it.type !== 'map') g.rect(0, 0, w, h, { fill: it.bg.color });
  switch (it.type) {
    case 'map': {
      if (opt.mapRaster) opt.mapRaster(g, it); else drawMapContent(g, it, L, opt);
      break;
    }
    case 'label': {
      const size = (it.size || 10) * PT * kText(it); const lh = size * 1.25; const o = { font: it.font, bold: it.bold, italic: it.italic, wrap: it.wrap !== false };
      const mg = it.margin ?? 1;
      const lines = []; for (const ln of evalText(it.text, L, it).split(/\r?\n/)) lines.push(...wrapText(ln, size, w - 2 * mg, o));
      const th = lines.length * lh;
      let y0 = it.valign === 'middle' ? (h - th) / 2 : it.valign === 'bottom' ? h - mg - th : mg;
      const ax = it.align === 'center' ? w / 2 : it.align === 'right' ? w - mg : mg;
      lines.forEach((t, i) => g.text(t, ax, y0 + i * lh + lh * 0.5, { size, color: it.color, font: it.font, weight: it.bold ? 700 : 400, italic: it.italic, anchor: it.align === 'center' ? 'middle' : it.align === 'right' ? 'end' : 'start', base: 'middle' }));
      break;
    }
    case 'picture': {
      const im = it.src ? pictureImage(it) : null;
      if (im && im.ok) {
        let iw = im.w, ih = im.h, dw = w, dh = h, ox = 0, oy = 0;
        if (it.mode !== 'stretch') { const s = it.mode === 'fill' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih); dw = iw * s; dh = ih * s; ox = (w - dw) / 2; oy = (h - dh) / 2; }
        if (it.mode === 'fill') g.clip(0, 0, w, h);
        g.image(opt.svg ? it.src : im.el, iw, ih, [dw / iw, 0, 0, dh / ih, ox, oy]);
        if (it.mode === 'fill') g.pop();
      } else if (!opt.export) {
        g.rect(0, 0, w, h, { stroke: '#94a3b8', width: 0.25, dash: 'dash' });
        g.text(it.src ? 'memuat…' : 'GAMBAR / LOGO', w / 2, h / 2, { size: Math.min(4, h * 0.25), anchor: 'middle', base: 'middle', color: '#94a3b8' });
      }
      break;
    }
    case 'north': {
      const m = it.mapId ? L.items.find(x => x.id === it.mapId) : null;
      northShape(g, it, m ? (m.mapRot || 0) : 0); break;
    }
    case 'scalebar': {
      const m = mapFor(L, it); if (!m) { if (!opt.export) g.text('Hubungkan ke peta', 2, h / 2, { size: 2.5, base: 'middle', color: '#94a3b8' }); break; }
      const k = 1000 / m.scale; const unit = it.units === 'km' ? 1000 : 1; const fs = (it.size || 7) * PT * kText(it);
      const avail = w - textWidth('0000 ' + (it.units || 'm'), fs) * 0.7 - 2;
      const segs = Math.max(1, it.segs || 4);
      let segM = it.segLen > 0 ? it.segLen * unit : niceIv(avail / k / segs / 1.05);
      if (!(segM > 0)) segM = 1;
      const segW = segM * k, bh = it.height || 2, y = 0.5 + 0, c = it.color || '#000';
      if (it.style === 'line') {
        g.path([[0, y], [0, y + bh], [segs * segW, y + bh], [segs * segW, y]], false, { stroke: c, width: 0.3 });
        for (let i = 1; i < segs; i++) g.path([[i * segW, y + bh * 0.4], [i * segW, y + bh]], false, { stroke: c, width: 0.3 });
      } else {
        for (let i = 0; i < segs; i++) g.rect(i * segW, y, segW, bh, { fill: i % 2 ? '#ffffff' : c, stroke: c, width: 0.2 });
      }
      const ty = y + bh + 0.8;
      for (let i = 0; i <= segs; i++) { const v = i * segM / unit; g.text(fN(v, v % 1 ? 1 : 0), i * segW, ty, { size: fs, anchor: 'middle', base: 'top', color: c, font: it.font }); }
      g.text(it.units === 'km' ? 'km' : 'm', segs * segW + textWidth(fN(segs * segM / unit), fs) / 2 + 1.2, ty, { size: fs, base: 'top', color: c, font: it.font });
      break;
    }
    case 'legend': {
      const es = legendEntries(L, it), kt = kText(it); const fs = (it.size || 7) * PT * kt, ts = (it.titleSize || 9) * PT * kt; const sym = it.sym || 7; const lh = Math.max(fs * 1.55, 3);
      let y = 1.5; const pad = 1.5;
      if (it.title) { g.text(it.title, pad, y + ts * 0.5, { size: ts, weight: 700, base: 'middle' }); y += ts * 1.5; }
      const cols = Math.max(1, it.columns || 1); const cw = (w - pad * 2) / cols; const perCol = Math.ceil(es.length / cols);
      const y0 = y; let overflow = false;
      es.forEach((e, i) => {
        const col = Math.floor(i / perCol), row = i % perCol; const x = pad + col * cw, yy = y0 + row * lh;
        if (yy + lh > h + 0.01) { overflow = true; return; }
        const cy = yy + lh / 2;
        if (e.kind === 'point') g.dots([[x + sym / 2, cy]], 0.8, e.color);
        else if (e.kind === 'poly') g.rect(x, cy - lh * 0.28, sym, lh * 0.56, { fill: e.color, fillOpacity: 0.35, stroke: e.color, width: 0.3 });
        else if (e.kind === 'image') g.rect(x, cy - lh * 0.28, sym, lh * 0.56, { fill: '#7c9a5a', stroke: '#475569', width: 0.15 });
        else g.path([[x, cy], [x + sym, cy]], false, { stroke: e.color, width: 0.5, dash: e.dash || null });
        for (const [j, t] of wrapText(e.label, fs, cw - sym - 3, { wrap: true }).slice(0, 2).entries()) g.text(t, x + sym + 1.8, cy + j * fs * 1.1 - (0), { size: fs, base: 'middle' });
      });
      if (overflow && !opt.export) g.text('… (perbesar kotak legenda)', pad, h - 1, { size: fs * 0.8, color: '#ef4444', base: 'bottom' });
      break;
    }
    case 'table': {
      const R = Math.max(1, it.rows | 0), C = Math.max(1, it.cols | 0);
      const rh = Array.from({ length: R }, (_, i) => +(it.rowH && it.rowH[i]) || 1); const rs = rh.reduce((a, b) => a + b, 0);
      const cwR = Array.from({ length: C }, (_, i) => +(it.colW && it.colW[i]) || 1); const cs = cwR.reduce((a, b) => a + b, 0);
      const fs = (it.size || 6) * PT * kText(it); let yy = 0;
      const lines = [];
      for (let r = 0; r < R; r++) {
        const hh = rh[r] / rs * h; let xx = 0;
        for (let c = 0; c < C; c++) {
          const ww = cwR[c] / cs * w;
          const t = evalText((it.cells && it.cells[r] && it.cells[r][c]) || '', L, it);
          if (t) { const ls = []; for (const ln of t.split(/\r?\n/)) ls.push(...wrapText(ln, fs, ww - 1.5, { wrap: true })); const lh = fs * 1.2; const t0 = yy + hh / 2 - (ls.length - 1) * lh / 2; ls.forEach((s, i) => g.text(s, xx + ww / 2, t0 + i * lh, { size: fs, anchor: 'middle', base: 'middle', color: it.color, weight: it.header && r === 0 ? 700 : 400 })); }
          if (c > 0) lines.push([[[xx, yy], [xx, yy + hh]], false]);
          xx += ww;
        }
        if (r > 0) lines.push([[[0, yy], [w, yy]], false]);
        yy += hh;
      }
      g.paths(lines, { stroke: it.border || '#000', width: it.bw ?? 0.3 });
      g.rect(0, 0, w, h, { stroke: it.border || '#000', width: it.bw ?? 0.3 });
      break;
    }
    case 'roadgrade': drawRoadGrade(g, it, opt); break;
    case 'rect': g.rect(0, 0, w, h, { stroke: it.stroke, width: it.width, dash: it.dash === 'solid' ? null : it.dash, fill: it.fillOn ? it.fill : null }, it.radius || 0); break;
    case 'ellipse': g.ellipse(w / 2, h / 2, w / 2, h / 2, { stroke: it.stroke, width: it.width, dash: it.dash === 'solid' ? null : it.dash, fill: it.fillOn ? it.fill : null }); break;
    case 'line': case 'polyline': case 'polygon': case 'arrow': {
      const P = it.pts || []; if (P.length < 2) break;
      const st = { stroke: it.stroke, width: it.width, dash: it.dash === 'solid' ? null : it.dash, fill: it.type === 'polygon' && it.fillOn ? it.fill : null };
      g.path(P, it.type === 'polygon', st);
      if (it.type === 'arrow' || it.headEnd || it.headStart) {
        const hs = it.head || 3;
        const head = (a, b) => { const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const l = [b[0] - hs * Math.cos(ang - 0.42), b[1] - hs * Math.sin(ang - 0.42)], r = [b[0] - hs * Math.cos(ang + 0.42), b[1] - hs * Math.sin(ang + 0.42)]; g.path([l, b, r], true, { fill: it.stroke, stroke: it.stroke, width: 0.1 }); };
        if (it.headEnd !== false) head(P[P.length - 2], P[P.length - 1]);
        if (it.headStart) head(P[1], P[0]);
      }
      break;
    }
  }
  if (it.frame && it.frame.on && !['line', 'polyline', 'arrow'].includes(it.type)) g.rect(0, 0, w, h, { stroke: it.frame.color || '#000', width: it.frame.width || 0.3, join: 'miter' });
  g.pop();
}
// PROFIL & GRADE JALAN (data snapshot dari laporan grade, jadi tetap ada saat proyek dibuka ulang): garis desain berwarna
// per kelas grade, tanah asli, label grade tiap ruas, PVI, pita grade di bawah, legenda. Ukuran huruf: size / titleSize /
// axisSize (pt) × kText (proporsional).
const GCOL = { ok: '#16a34a', warn: '#f59e0b', bad: '#dc2626' };
function drawRoadGrade(g, it, opt) {
  const D = it.data, w = it.w, h = it.h, kt = kText(it);
  if (!D || !D.chart || D.chart.length < 2) { if (!opt.export) g.text(tr('Buka Laporan grade jalan lalu "Tampilkan di Layout"'), w / 2, h / 2, { size: 3, anchor: 'middle', base: 'middle', color: '#94a3b8' }); return; }
  const fs = (it.size || 6) * PT * kt, ts = (it.titleSize || 9) * PT * kt, as = (it.axisSize || 5.5) * PT * kt, co = D.co ?? 8, law = D.law ?? 12;
  const cls = (v) => (Math.abs(v) <= co + 1e-9 ? 'ok' : Math.abs(v) <= law + 1e-9 ? 'warn' : 'bad');
  const C = D.chart, L = D.L;
  let z0 = Infinity, z1 = -Infinity; for (const q of C) { z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); if (it.ground && q[2] != null) { z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); } }
  const pad = Math.max(1, (z1 - z0) * 0.08); z0 -= pad; z1 += pad;
  const zl = (v) => fN(v, 0), labW = Math.max(textWidth(zl(z1), as), textWidth(zl(z0), as));
  const top = (it.title !== '' ? ts * 1.6 : 1) + 1, bandH = it.band ? Math.max(fs * 2.2, 4) : 0, legH = it.legend ? fs * 1.8 : 0;
  const x0 = labW + as * 2.4, x1 = w - 2, y0 = top, y1 = h - as * 3.2 - bandH - legH;
  if (x1 - x0 < 10 || y1 - y0 < 8) { g.text(tr('Perbesar kotak grafik'), 2, h / 2, { size: 2.5, base: 'middle', color: '#ef4444' }); return; }
  let zr = z1 - z0; if (it.vex > 0) { const need = (L / it.vex) * (y1 - y0) / (x1 - x0); if (need > zr) { const m = (z0 + z1) / 2; z0 = m - need / 2; z1 = m + need / 2; zr = need; } }
  const X = (s) => x0 + s / L * (x1 - x0), Y = (z) => y1 - (z - z0) / zr * (y1 - y0);
  if (it.title !== '') g.text(it.title || (tr('PROFIL MEMANJANG & GRADE JALAN') + (D.name ? ' — ' + D.name : '')), w / 2, 1 + ts * 0.8, { size: ts, anchor: 'middle', base: 'middle', weight: 700 });
  // grid & sumbu
  const ivS = niceIv(L / Math.max(2, (x1 - x0) / (textWidth('0000', as) * 2.2))), ivZ = niceIv(zr / Math.max(2, (y1 - y0) / (as * 3.2)));
  const gl = [];
  for (let s = 0; s <= L + 1e-6; s += ivS) gl.push([[[X(s), y0], [X(s), y1]], false]);
  for (let z = Math.ceil(z0 / ivZ) * ivZ; z <= z1; z += ivZ) gl.push([[[x0, Y(z)], [x1, Y(z)]], false]);
  g.paths(gl, { stroke: '#cbd5e1', width: 0.12 });
  for (let s = 0; s <= L + 1e-6; s += ivS) g.text(fN(s, 0), X(s), y1 + 0.8, { size: as, anchor: 'middle', base: 'top', color: '#334155' });
  for (let z = Math.ceil(z0 / ivZ) * ivZ; z <= z1; z += ivZ) g.text(zl(z), x0 - 0.8, Y(z), { size: as, anchor: 'end', base: 'middle', color: '#334155' });
  g.text(tr('Stasiun (m)'), (x0 + x1) / 2, y1 + as * 2.2, { size: as, anchor: 'middle', base: 'top', color: '#334155' });
  g.text(tr('Elevasi (m)'), as * 0.9, (y0 + y1) / 2, { size: as, anchor: 'middle', base: 'middle', rot: -90, color: '#334155' });
  g.rect(x0, y0, x1 - x0, y1 - y0, { stroke: '#475569', width: 0.2 });
  // tanah asli
  if (it.ground) { const P = []; const flush = () => { if (P.length > 1) g.path(P.splice(0), false, { stroke: it.groundColor || '#92400e', width: 0.3 }); else P.length = 0; }; for (const q of C) { if (q[2] == null) flush(); else P.push([X(q[0]), Y(q[2])]); } flush(); }
  // garis desain per kelas grade lokal
  let run = [[X(C[0][0]), Y(C[0][1])]], rc = cls(C[0][3]);
  for (let i = 1; i < C.length; i++) { const c2 = cls(C[i - 1][3]), p = [X(C[i][0]), Y(C[i][1])]; if (c2 !== rc) { g.path(run, false, { stroke: GCOL[rc], width: 0.55 }); run = [run[run.length - 1]]; rc = c2; } run.push(p); }
  g.path(run, false, { stroke: GCOL[rc], width: 0.55 });
  // label grade tiap ruas tangen (hanya yang muat) + PVI
  if (it.gradeLabels) for (const q of D.segs || []) {
    if (q.kind !== 'tangen') continue; const t = (q.g >= 0 ? '+' : '') + fN(q.g, 2) + ' %', tw = textWidth(t, fs);
    if (X(q.s1) - X(q.s0) < tw + 1) continue;
    const sm = (q.s0 + q.s1) / 2, zm = (q.z0 + q.z1) / 2, ang = Math.atan2(Y(q.z1) - Y(q.z0), X(q.s1) - X(q.s0)) * 180 / Math.PI;
    g.text(t, X(sm), Y(zm) - fs * 0.6, { size: fs, anchor: 'middle', base: 'bottom', rot: ang, color: GCOL[q.cls] || '#000', weight: 600, halo: fs * 0.25 });
  }
  if (it.pvi) for (const p of D.pvi || []) {
    if (p.s <= 1e-6 || p.s >= L - 1e-6) continue; const x = X(p.s), y = Y(p.z), r = Math.max(0.6, fs * 0.35);
    g.path([[x, y - r * 1.6], [x - r, y], [x + r, y]], true, { fill: '#ffffff', stroke: '#0f172a', width: 0.15 });
    g.text(`PVI ${fN(p.s, 0)}${p.L > 0 ? ' • L ' + fN(p.L, 0) : ''}`, x, y - r * 2, { size: fs * 0.8, anchor: 'start', base: 'bottom', rot: -90, color: '#0f172a', halo: fs * 0.2 });
  }
  // pita grade
  if (it.band) {
    const by = h - bandH - legH; g.text(tr('Grade'), x0 - 0.8, by + bandH / 2, { size: as, anchor: 'end', base: 'middle', weight: 700 });
    for (const q of D.segs || []) {
      const a = X(q.s0), b = X(q.s1), c = q.kind === 'tangen' ? GCOL[q.cls] : '#94a3b8';
      g.rect(a, by, Math.max(0.05, b - a), bandH * 0.92, { fill: c, fillOpacity: q.kind === 'tangen' ? 0.85 : 0.35, stroke: '#ffffff', width: 0.1 });
      const t = q.kind === 'tangen' ? fN(q.g, 1) + '%' : 'VC'; if (b - a > textWidth(t, fs) + 0.6) g.text(t, (a + b) / 2, by + bandH * 0.46, { size: fs, anchor: 'middle', base: 'middle', color: '#ffffff', weight: 700 });
    }
  }
  if (it.legend) {
    const ly = h - legH / 2; let lx = x0;
    for (const [k, lab] of [['ok', `≤ ${fN(co, 0)} %`], ['warn', `${fN(co, 0)}–${fN(law, 0)} %`], ['bad', `> ${fN(law, 0)} %`]]) { g.path([[lx, ly], [lx + fs * 2.2, ly]], false, { stroke: GCOL[k], width: 0.7 }); g.text(lab, lx + fs * 2.6, ly, { size: fs, base: 'middle' }); lx += fs * 2.6 + textWidth(lab, fs) + fs * 1.6; }
    if (it.ground) { g.path([[lx, ly], [lx + fs * 2.2, ly]], false, { stroke: it.groundColor || '#92400e', width: 0.3 }); g.text(tr('Tanah asli'), lx + fs * 2.6, ly, { size: fs, base: 'middle' }); lx += fs * 2.6 + textWidth(tr('Tanah asli'), fs) + fs * 1.6; }
    const sm = `${tr('Grade maks')} ${fN(D.gMax, 2)} % • ${tr('rata-rata')} ${fN(D.gAvg, 2)} % • ${tr('panjang')} ${fN(L, 0)} m`;
    g.text(sm, x1, ly, { size: fs, anchor: 'end', base: 'middle', color: '#334155' });
  }
}
const picCache = new Map();
function pictureImage(it) {
  let c = picCache.get(it.src);
  if (!c) {
    c = { ok: false, w: 1, h: 1, el: null }; picCache.set(it.src, c);
    const im = new Image(); im.onload = () => { c.ok = true; c.w = im.naturalWidth || 100; c.h = im.naturalHeight || 100; c.el = im; emit('layout-redraw'); }; im.src = it.src;
  }
  return c;
}
// SVG halaman penuh (mm) → PDF / SVG
export function pageSVG(L) {
  const g = new SvgG();
  g.rect(0, 0, L.page.w, L.page.h, { fill: L.page.color || '#ffffff' });
  for (const it of L.items) if (!it.hidden) drawItem(g, it, L, { svg: true, export: true });
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${L.page.w}mm" height="${L.page.h}mm" viewBox="0 0 ${L.page.w} ${L.page.h}">${g.str()}</svg>`;
}
export function pageHTML(L) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page { size: ${L.page.w}mm ${L.page.h}mm; margin: 0; } html, body { margin: 0; padding: 0; } svg { display: block; }</style></head><body>${pageSVG(L)}</body></html>`;
}
// letak halaman PNG di dunia mengikuti item peta terbesar (seperti QGIS: world file tata letak): affine acuan pojok piksel; null = tanpa peta
export function pageAffine(L, dpi) {
  const m = L.items.filter(i => i.type === 'map' && i.view !== '3d' && !i.hidden && isFinite(i.scale) && i.scale > 0).sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!m || !m.center) return null;
  const k = dpi / 25.4, t = mapTr(m), r = rad(m.rot || 0), c = Math.cos(r), s = Math.sin(r);
  const at = (px, py) => { const x = px / k - m.x - m.w / 2, y = py / k - m.y - m.h / 2; return t.from(m.w / 2 + x * c + y * s, m.h / 2 - x * s + y * c); };
  const o = at(0, 0), x = at(1000, 0), y = at(0, 1000); return [o[0], (x[0] - o[0]) / 1000, (y[0] - o[0]) / 1000, o[1], (x[1] - o[1]) / 1000, (y[1] - o[1]) / 1000];
}
export function renderPageCanvas(L, dpi = 150) {
  const k = dpi / 25.4; const cv = document.createElement('canvas');
  cv.width = Math.round(L.page.w * k); cv.height = Math.round(L.page.h * k);
  const g = new CanvasG(cv.getContext('2d'), k);
  g.rect(0, 0, L.page.w, L.page.h, { fill: L.page.color || '#ffffff' });
  for (const it of L.items) if (!it.hidden) drawItem(g, it, L, { export: true });
  return cv;
}

// ======================================================================
// Impor template QGIS (.qpt) → item MineGeo
// ======================================================================
export async function layoutFromQPT(xml, name = 'Template QGIS') {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const L = newLayout(name);
  const pg = doc.querySelector('PageCollection LayoutItem, LayoutItem[type="65638"]');
  const sz = (s) => { const m = String(s || '').split(','); return [+m[0] || 0, +m[1] || 0]; };
  if (pg) { const [w, h] = sz(pg.getAttribute('size')); if (w > 0 && h > 0) { L.page.w = w; L.page.h = h; const p = parseQPT(xml); L.page.paper = p.paper || 'Kustom'; L.page.orient = w >= h ? 'landscape' : 'portrait'; } }
  const col = (el, attr) => { const v = el?.getAttribute(attr); if (!v) return null; const a = v.split(',').map(Number); return a.length >= 3 ? '#' + a.slice(0, 3).map(x => Math.max(0, Math.min(255, x | 0)).toString(16).padStart(2, '0')).join('') : null; };
  const idMap = new Map();
  for (const el of doc.querySelectorAll('Layout > LayoutItem, Composition > LayoutItem, LayoutItem')) {
    const t = el.getAttribute('type'); if (t === '65638' || !el.getAttribute('position')) continue;
    if (el.parentElement && el.parentElement.tagName === 'LayoutItem') continue;
    let [x, y] = sz(el.getAttribute('positionOnPage') || el.getAttribute('position')); const [w, h] = sz(el.getAttribute('size'));
    const base = { x, y, w: Math.max(w, 0.5), h: Math.max(h, 0.5), rot: +el.getAttribute('itemRotation') || 0, name: el.getAttribute('id') || undefined, hidden: el.getAttribute('visibility') === '0',
      frame: { on: el.getAttribute('frame') === 'true', color: col(el.querySelector('FrameColor'), 'red') ? rgbOf(el.querySelector('FrameColor')) : '#000000', width: +(el.getAttribute('outlineWidthM') || '0.3').split(',')[0] || 0.3 },
      bg: { on: el.getAttribute('background') === 'true', color: rgbOf(el.querySelector('BackgroundColor')) || '#ffffff' } };
    let it = null;
    if (t === '65639') {   // peta
      it = makeItem('map', { ...base, scale: +el.getAttribute('scale') || 1000, mapRot: +el.getAttribute('mapRotation') || 0 });
      const ex = el.querySelector('Extent'); if (ex) { const xmin = +ex.getAttribute('xmin'), xmax = +ex.getAttribute('xmax'), ymin = +ex.getAttribute('ymin'), ymax = +ex.getAttribute('ymax'); if (isFinite(xmin) && isFinite(xmax)) it.center = [(xmin + xmax) / 2, (ymin + ymax) / 2]; }
      const gr = el.querySelector('ComposerMapGrid'); if (gr) { it.grid.on = gr.getAttribute('show') !== '0'; it.grid.iv = +gr.getAttribute('intervalX') || 0; it.grid.labels = gr.getAttribute('showAnnotation') === '1'; it.grid.style = gr.getAttribute('gridStyle') === '1' ? 'cross' : gr.getAttribute('gridStyle') === '3' ? 'none' : 'lines'; }
      else it.grid.on = false;
      const ov = el.querySelector('ComposerMapOverview'); if (ov) it.__ovRef = ov.getAttribute('frameMap');
    } else if (t === '65641') {   // label
      const f = el.querySelector('LabelFont, text-style'); const ts = el.querySelector('text-style');
      it = makeItem('label', { ...base, text: el.getAttribute('labelText') || '', size: +(ts?.getAttribute('fontSize') || 10), bold: /bold|700|75/i.test(ts?.getAttribute('fontWeight') || ts?.getAttribute('namedStyle') || ''), color: rgbOf(ts) || '#000000',
        align: { 4: 'center', 2: 'right', 132: 'center', 130: 'right' }[el.getAttribute('halign')] || 'left', valign: { 128: 'middle', 64: 'bottom' }[el.getAttribute('valign')] || 'top', font: ts?.getAttribute('fontFamily') || 'Segoe UI' });
      it.text = it.text.replace(/\[%\s*format_number\(\s*@map_scale\s*,\s*0\s*\)\s*%\]/g, '[%skala_angka%]').replace(/\[%\s*@map_scale\s*%\]/g, '[%skala_angka%]').replace(/\[%\s*@project_title\s*%\]/g, '[%proyek%]');
    } else if (t === '65640') {   // gambar
      it = makeItem('picture', { ...base, mode: 'fit' });
      const file = el.getAttribute('file') || '';
      if (/^base64:/.test(file)) it.src = 'data:image/png;base64,' + file.slice(7);
      else if (file) it.src = await fileDataURL(file);
      if (/north|arrow/i.test(file) && !it.src) it = makeItem('north', { ...base });
    } else if (t === '65642') it = makeItem('legend', { ...base, title: el.getAttribute('title') || 'Legenda', __mapRef: el.getAttribute('map_uuid') });
    else if (t === '65646') it = makeItem('scalebar', { ...base, segs: +el.getAttribute('numSegments') || 4, units: /km|kilom/i.test(el.getAttribute('unitLabel') || '') ? 'km' : 'm', __mapRef: el.getAttribute('mapUuid') });
    else if (t === '65643') { const sh = el.getAttribute('shapeType'); const sym = el.querySelector('symbol layer, layer'); it = makeItem(sh === '0' ? 'ellipse' : 'rect', { ...base, stroke: '#000000', width: 0.3, fillOn: false }); if (sym) { const fc = propColor(sym, 'color'); const oc = propColor(sym, 'outline_color'); if (oc) it.stroke = oc; if (fc && !/,0$/.test(propVal(sym, 'color') || '')) { it.fill = fc; it.fillOn = propVal(sym, 'style') !== 'no'; } it.width = +(propVal(sym, 'outline_width') || 0.3); } }
    else if (t === '65644' || t === '65645') {
      const nodes = [...el.querySelectorAll('nodes node')].map(n => [+n.getAttribute('x'), +n.getAttribute('y')]);
      it = makeItem(t === '65644' ? 'polygon' : 'polyline', { ...base, pts: nodes.length ? nodes : [[0, 0], [w, h]], fillOn: t === '65644' });
      const sym = el.querySelector('symbol layer'); if (sym) { const c = propColor(sym, 'line_color') || propColor(sym, 'outline_color'); if (c) it.stroke = c; it.width = +(propVal(sym, 'line_width') || propVal(sym, 'outline_width') || 0.3); }
      if (el.querySelector('symbol layer[class="ArrowLine"]') || /arrow|panah/i.test(el.getAttribute('id') || '')) { it.type = 'arrow'; it.headEnd = true; }
    }
    if (!it) continue;
    it.__uuid = el.getAttribute('uuid'); idMap.set(it.__uuid, it); L.items.push(it);
  }
  // hubungkan skala batang / legenda / overview ke peta
  const maps = L.items.filter(i => i.type === 'map');
  for (const it of L.items) {
    if (it.__mapRef && idMap.get(it.__mapRef)) it.mapId = idMap.get(it.__mapRef).id; else if (['scalebar', 'legend', 'north'].includes(it.type) && maps[0]) it.mapId = maps[0].id;
    if (it.__ovRef && idMap.get(it.__ovRef)) it.overview = { mapId: idMap.get(it.__ovRef).id, color: '#ef4444', width: 0.6 };
    delete it.__mapRef; delete it.__ovRef; delete it.__uuid;
  }
  return L;
}
function rgbOf(el) { if (!el) return null; const r = el.getAttribute('red') ?? el.getAttribute('r'), g = el.getAttribute('green'), b = el.getAttribute('blue'); if (r === null || g === null) { const c = el.getAttribute('color'); if (c) { const a = c.split(',').map(Number); if (a.length >= 3) return '#' + a.slice(0, 3).map(x => (x | 0).toString(16).padStart(2, '0')).join(''); } return null; } return '#' + [r, g, b].map(x => (+x | 0).toString(16).padStart(2, '0')).join(''); }
function propVal(sym, k) { const p = sym.querySelector(`prop[k="${k}"], Option[name="${k}"]`); return p ? (p.getAttribute('v') ?? p.getAttribute('value')) : null; }
function propColor(sym, k) { const v = propVal(sym, k); if (!v) return null; const a = v.split(',').map(Number); return a.length >= 3 && a.every(isFinite) ? '#' + a.slice(0, 3).map(x => (x | 0).toString(16).padStart(2, '0')).join('') : null; }

export async function fileDataURL(file) {
  if (!api?.readBinary || !file) return '';
  try {
    const r = await api.readBinary(file); if (!r || !r.data) return '';
    const u8 = r.data instanceof Uint8Array ? r.data : new Uint8Array(r.data);
    let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    const mime = /\.svg$/i.test(file) ? 'image/svg+xml' : /\.jpe?g$/i.test(file) ? 'image/jpeg' : /\.gif$/i.test(file) ? 'image/gif' : /\.webp$/i.test(file) ? 'image/webp' : 'image/png';
    return `data:${mime};base64,` + btoa(bin);
  } catch { return ''; }
}
export { PAPERS, toast, form, message, esc, holdModal, fN, clone, uid, api, rad };
