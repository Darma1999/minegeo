// MineGeo - plot peta ke PDF (tata letak kertas, skala, grid koordinat, legenda, skala batang, panah utara)
// Fungsi murni: menghasilkan SVG berukuran milimeter yang dicetak 1:1 ke PDF (skala peta akurat).
import { NUM, PLAIN, dateLoc } from './i18n.js';
export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
export const PLOT_DEFAULTS = {
  paper: 'A3', orient: 'landscape', margin: 10, scale: 1000, gridIv: 0, gridLabels: true, gridLines: true, frame: true,
  title: 'Peta Situasi', subtitle: '', company: '', author: '', note: '', legend: true, legendManual: '', scaleBar: true, north: true,
  coordInfo: true, dtmWire: false, lineScale: 1, fontScale: 1, panel: 'right'
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function niceIv(raw) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9)))); const m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const fN = (v, d = 0) => Number(v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });

// geometri halaman: ukuran kertas, kotak peta (mm) dan jangkauan dunia (m)
export function pageGeom(o, center) {
  let [W, H] = PAPERS[o.paper] || PAPERS.A3; if (o.orient === 'portrait') [W, H] = [H, W];
  const m = o.margin ?? 10;
  const panelW = o.panel === 'right' ? Math.min(75, W * 0.24) : 0, panelH = o.panel === 'bottom' ? Math.min(55, H * 0.22) : 0;
  const map = { x: m, y: m, w: W - 2 * m - panelW - (panelW ? 4 : 0), h: H - 2 * m - panelH - (panelH ? 4 : 0) };
  const k = 1000 / o.scale;                // mm kertas per meter dunia
  const ww = map.w / k, wh = map.h / k;    // jangkauan dunia (m)
  const X0 = center[0] - ww / 2, Y1 = center[1] + wh / 2;
  const toP = (x, y) => [map.x + (x - X0) * k, map.y + (Y1 - y) * k];
  return { W, H, m, map, panel: panelW ? { x: map.x + map.w + 4, y: m, w: panelW, h: map.h } : panelH ? { x: m, y: map.y + map.h + 4, w: map.w, h: panelH } : null, k, X0, X1: X0 + ww, Y0: Y1 - wh, Y1, toP };
}
// layers: [{ name, color, items:[{type, closed, pts, color, width}] }]; dtms: [{ name, color, pts, tris }]
export function plotSVG(layers, o, center, info = {}) {
  const g = pageGeom(o, center); const { map, k } = g;
  const fs = (v) => (v * (o.fontScale || 1)).toFixed(2);
  const lw = (v) => (v * (o.lineScale || 1)).toFixed(3);
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${g.W}mm" height="${g.H}mm" viewBox="0 0 ${g.W} ${g.H}" font-family="Segoe UI, Arial, sans-serif">`);
  out.push(`<defs><clipPath id="mf"><rect x="${map.x}" y="${map.y}" width="${map.w}" height="${map.h}"/></clipPath></defs>`);
  out.push(`<rect x="0" y="0" width="${g.W}" height="${g.H}" fill="#ffffff"/>`);
  // grid
  const iv = o.gridIv > 0 ? o.gridIv : niceIv((g.X1 - g.X0) / 6);
  const gx = [], gy = [];
  for (let x = Math.ceil(g.X0 / iv) * iv; x <= g.X1 + 1e-9; x += iv) gx.push(x);
  for (let y = Math.ceil(g.Y0 / iv) * iv; y <= g.Y1 + 1e-9; y += iv) gy.push(y);
  out.push(`<g clip-path="url(#mf)">`);
  if (o.gridLines) {
    out.push(`<g stroke="#9aa5b1" stroke-width="${lw(0.12)}" stroke-dasharray="1.2 1.2">`);
    for (const x of gx) { const p = g.toP(x, 0)[0]; out.push(`<line x1="${p.toFixed(3)}" y1="${map.y}" x2="${p.toFixed(3)}" y2="${map.y + map.h}"/>`); }
    for (const y of gy) { const p = g.toP(0, y)[1]; out.push(`<line x1="${map.x}" y1="${p.toFixed(3)}" x2="${map.x + map.w}" y2="${p.toFixed(3)}"/>`); }
    out.push(`</g>`);
  } else {
    // tanda silang di perpotongan grid
    out.push(`<g stroke="#64748b" stroke-width="${lw(0.15)}">`);
    for (const x of gx) for (const y of gy) { const [px, py] = g.toP(x, y); out.push(`<path d="M${(px - 1.5).toFixed(2)} ${py.toFixed(2)}h3M${px.toFixed(2)} ${(py - 1.5).toFixed(2)}v3"/>`); }
    out.push(`</g>`);
  }
  // DTM (jaring tipis, opsional)
  for (const d of (o.dtmWire ? (info.dtms || []) : [])) {
    const segs = [];
    for (let t = 0; t < d.tris.length && segs.length < 120000; t += 3) {
      const a = d.pts[d.tris[t]], b = d.pts[d.tris[t + 1]], c = d.pts[d.tris[t + 2]];
      if (Math.max(a[0], b[0], c[0]) < g.X0 || Math.min(a[0], b[0], c[0]) > g.X1 || Math.max(a[1], b[1], c[1]) < g.Y0 || Math.min(a[1], b[1], c[1]) > g.Y1) continue;
      const P = [a, b, c].map(q => g.toP(q[0], q[1]));
      segs.push(`M${P[0][0].toFixed(2)} ${P[0][1].toFixed(2)}L${P[1][0].toFixed(2)} ${P[1][1].toFixed(2)}L${P[2][0].toFixed(2)} ${P[2][1].toFixed(2)}Z`);
    }
    if (segs.length) out.push(`<path d="${segs.join('')}" fill="none" stroke="${d.color || '#94a3b8'}" stroke-width="${lw(0.06)}" opacity=".7"/>`);
  }
  // string / titik
  let nDrawn = 0;
  for (const ly of layers) {
    for (const it of ly.items) {
      let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
      for (const p of it.pts) { if (p[0] < bx0) bx0 = p[0]; if (p[0] > bx1) bx1 = p[0]; if (p[1] < by0) by0 = p[1]; if (p[1] > by1) by1 = p[1]; }
      if (bx1 < g.X0 || bx0 > g.X1 || by1 < g.Y0 || by0 > g.Y1) continue;
      const col = it.color || ly.color || '#111827';
      if (it.type === 'points' || it.pts.length === 1) {
        const r = 0.45 * (o.lineScale || 1);
        out.push(`<g fill="${col}">${it.pts.map(p => { const q = g.toP(p[0], p[1]); return `<circle cx="${q[0].toFixed(2)}" cy="${q[1].toFixed(2)}" r="${r.toFixed(2)}"/>`; }).join('')}</g>`);
      } else {
        const d = it.pts.map((p, i) => { const q = g.toP(p[0], p[1]); return (i ? 'L' : 'M') + q[0].toFixed(2) + ' ' + q[1].toFixed(2); }).join('') + (it.closed ? 'Z' : '');
        const dash = it.dash ? ` stroke-dasharray="${it.dash}"` : '';
        out.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="${lw(0.25 * (it.width || 1))}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
      }
      nDrawn++;
    }
  }
  out.push(`</g>`);
  // bingkai & label grid
  if (o.frame) out.push(`<rect x="${map.x}" y="${map.y}" width="${map.w}" height="${map.h}" fill="none" stroke="#0f172a" stroke-width="${lw(0.5)}"/>`);
  const labels = [];
  if (o.gridLabels) {
    out.push(`<g font-size="${fs(2.2)}" fill="#0f172a">`);
    for (const x of gx) { const p = g.toP(x, 0)[0]; if (p < map.x + 4 || p > map.x + map.w - 4) continue; labels.push({ axis: 'E', v: x, mm: p }); out.push(`<text x="${p.toFixed(2)}" y="${(map.y - 1).toFixed(2)}" text-anchor="middle">${fN(x)}</text><text x="${p.toFixed(2)}" y="${(map.y + map.h + 3).toFixed(2)}" text-anchor="middle">${fN(x)}</text>`); }
    for (const y of gy) { const p = g.toP(0, y)[1]; if (p < map.y + 4 || p > map.y + map.h - 4) continue; labels.push({ axis: 'N', v: y, mm: p }); out.push(`<text transform="translate(${(map.x - 1).toFixed(2)} ${p.toFixed(2)}) rotate(-90)" text-anchor="middle">${fN(y)}</text><text transform="translate(${(map.x + map.w + 2.6).toFixed(2)} ${p.toFixed(2)}) rotate(-90)" text-anchor="middle">${fN(y)}</text>`); }
    out.push(`</g>`);
  }
  // panel judul / legenda
  const P = g.panel;
  if (P) {
    out.push(`<rect x="${P.x}" y="${P.y}" width="${P.w}" height="${P.h}" fill="none" stroke="#0f172a" stroke-width="${lw(0.4)}"/>`);
    let y = P.y + 8; const x = P.x + 4, w = P.w - 8;
    out.push(`<text data-noi18n x="${x}" y="${y}" font-size="${fs(5)}" font-weight="700" fill="#0e7490">${esc(o.title)}</text>`); y += 6;
    if (o.subtitle) { out.push(`<text data-noi18n x="${x}" y="${y}" font-size="${fs(3)}" fill="#334155">${esc(o.subtitle)}</text>`); y += 5; }
    out.push(`<line x1="${P.x}" y1="${y}" x2="${P.x + P.w}" y2="${y}" stroke="#cbd5e1" stroke-width="0.3"/>`); y += 6;
    if (o.north) {
      const cx = x + w - 8, cy = y + 6;
      out.push(`<g><path d="M${cx} ${cy - 7}L${cx + 3.5} ${cy + 5}L${cx} ${cy + 2.5}L${cx - 3.5} ${cy + 5}Z" fill="#0f172a"/><path d="M${cx} ${cy - 7}L${cx} ${cy + 2.5}L${cx - 3.5} ${cy + 5}Z" fill="#ffffff" stroke="#0f172a" stroke-width="0.3"/><text x="${cx}" y="${cy - 8.5}" font-size="${fs(3.2)}" text-anchor="middle" font-weight="700">U</text></g>`);
    }
    out.push(`<text x="${x}" y="${y + 2}" font-size="${fs(3.2)}" font-weight="600">Skala 1 : ${fN(o.scale)}</text>`); y += 7;
    if (o.scaleBar) {
      const target = Math.min(w - 4, 50) / k; const L = niceIv(target / 1.2); const segs = 4; const segW = L / segs * k;
      for (let i = 0; i < segs; i++) out.push(`<rect x="${(x + i * segW).toFixed(2)}" y="${y}" width="${segW.toFixed(2)}" height="2" fill="${i % 2 ? '#ffffff' : '#0f172a'}" stroke="#0f172a" stroke-width="0.2"/>`);
      out.push(`<g font-size="${fs(2.2)}"><text x="${x}" y="${y + 5.2}" text-anchor="middle">0</text><text x="${(x + segs * segW).toFixed(2)}" y="${y + 5.2}" text-anchor="middle">${fN(L)} m</text></g>`);
      info.scaleBar = { meters: L, mm: segs * segW };
      y += 11;
    }
    if (o.coordInfo) {
      const lines = [info.crs || 'Koordinat proyek (m)', `Grid ${fN(iv)} m`, `E ${fN(g.X0, 1)} – ${fN(g.X1, 1)}`, `N ${fN(g.Y0, 1)} – ${fN(g.Y1, 1)}`];
      lines.forEach(t => { out.push(`<text x="${x}" y="${y}" font-size="${fs(2.4)}" fill="#334155">${esc(t)}</text>`); y += 3.6; });
      y += 2;
    }
    if (o.legend) {
      out.push(`<text x="${x}" y="${y}" font-size="${fs(3)}" font-weight="600">Legenda</text>`); y += 4.5;
      const entries = [...(info.legend || [])];
      for (const ln of String(o.legendManual || '').split(/\r?\n/)) { const m = ln.match(/^\s*(#[0-9a-f]{6})\s*[;,]\s*(.+)$/i); if (m) entries.push({ color: m[1], label: m[2].trim(), kind: 'line' }); }
      for (const e of entries) {
        if (y > P.y + P.h - 22) { out.push(`<text x="${x}" y="${y}" font-size="${fs(2.2)}" fill="#64748b">…</text>`); break; }
        if (e.kind === 'point') out.push(`<circle cx="${x + 3}" cy="${y - 1}" r="0.9" fill="${e.color}"/>`); else out.push(`<line x1="${x}" y1="${y - 1}" x2="${x + 7}" y2="${y - 1}" stroke="${e.color}" stroke-width="0.6"${e.dash ? ` stroke-dasharray="${e.dash}"` : ''}/>`);
        out.push(`<text data-noi18n x="${x + 9}" y="${y}" font-size="${fs(2.4)}">${esc(e.label)}</text>`); y += 3.8;
      }
    }
    // blok bawah: catatan, perusahaan, tanggal
    let yb = P.y + P.h - 3;
    const foot = [info.date || new Date().toLocaleDateString(dateLoc()), o.author ? 'Dibuat: ' + o.author : '', o.company].filter(Boolean).reverse();
    foot.forEach(t => { out.push(`<text x="${x}" y="${yb}" font-size="${fs(2.4)}" fill="#334155">${esc(t)}</text>`); yb -= 3.8; });
    if (o.note) String(o.note).split(/\r?\n/).reverse().forEach(t => { out.push(`<text data-noi18n x="${x}" y="${yb}" font-size="${fs(2.2)}" fill="#475569">${esc(t)}</text>`); yb -= 3.4; });
    out.push(`<line x1="${P.x}" y1="${yb + 1}" x2="${P.x + P.w}" y2="${yb + 1}" stroke="#cbd5e1" stroke-width="0.3"/>`);
  }
  out.push(`</svg>`);
  return { svg: out.join(''), geom: g, gridIv: iv, labels, nDrawn, scaleBar: info.scaleBar || null };
}
export function plotHTML(svg, o) {
  let [W, H] = PAPERS[o.paper] || PAPERS.A3; if (o.orient === 'portrait') [W, H] = [H, W];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page { size: ${W}mm ${H}mm; margin: 0; } html, body { margin: 0; padding: 0; } svg { display: block; }</style></head><body>${svg}</body></html>`;
}
// template tata letak QGIS (.qpt): hanya ukuran / orientasi halaman dan teks label yang diambil (kompatibilitas sebagian)
export function parseQPT(xml) {
  const out = {};
  const size = /<LayoutItem[^>]*type="65638"[^>]*size="([\d.]+),([\d.]+),mm"/.exec(xml) || /size="([\d.]+),([\d.]+),mm"/.exec(xml);
  if (size) {
    const w = +size[1], h = +size[2];
    const best = Object.entries(PAPERS).map(([k, [a, b]]) => [k, Math.min(Math.abs(a - Math.max(w, h)) + Math.abs(b - Math.min(w, h)))]).sort((a, b) => a[1] - b[1])[0];
    if (best && best[1] < 8) { out.paper = best[0]; out.orient = w >= h ? 'landscape' : 'portrait'; }
  }
  const labels = [...xml.matchAll(/<LayoutItem[^>]*type="65641"[^>]*labelText="([^"]*)"/g)].map(m => m[1].replace(/&#xa;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim()).filter(t => t && !/\[%/.test(t));
  if (labels[0]) out.title = labels[0];
  if (labels[1]) out.subtitle = labels[1];
  if (labels.length > 2) out.note = labels.slice(2).join('\n');
  const sc = /<LayoutItem[^>]*type="65639"[^>]*\bscale="?([\d.]+)/.exec(xml) || /<ComposerMap[^>]*\bscale="?([\d.]+)/.exec(xml);
  if (sc && +sc[1] > 1) out.scale = Math.round(+sc[1]);
  return out;
}
