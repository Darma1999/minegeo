// MineGeo - dialog LAPORAN GRADE JALAN: ringkasan, grafik profil berwarna per kelas grade, histogram, tabel ruas / per
// interval / PVI, ekspor CSV / PDF, dan "Tampilkan di Layout" (item Profil & grade jalan + tabel + ringkasan, teks proporsional).
import { S } from './state.js';
import { message, form, toast, esc, fmt } from './ui.js';
import * as RE from './roadeng.js';
import * as RG from './roadgrade.js';
import * as LT from './layout.js';
import * as LE from './layoutedit.js';
import { trS, trHtml, NUM, PLAIN, dateLoc } from './i18n.js';

const api = typeof window !== 'undefined' ? window.mg || null : null;
const GO = { co: null, law: null, step: 50 };

function build(R) {
  const rv = (R.cfg && R.cfg.rv) || {};
  const co = GO.co ?? (+rv.gCo || 8), law = GO.law ?? (+rv.gLaw || 12);
  const ground = (s) => { const a = RE.alignAt(R.AL, Math.max(0, Math.min(R.AL.length, s))); return R.zAt(a.x, a.y); };
  return RG.gradeReport({ L: R.AL.length, prof: R.prof, ground, name: (R.cfg && R.cfg.name) || '' }, { co, law, step: GO.step });
}
// data snapshot untuk item tata letak (tetap ada tanpa desain jalan terbuka)
const snap = (G, name) => ({ name, L: G.L, co: G.opt.co, law: G.opt.law, chart: G.chart, segs: G.segs.map(q => ({ kind: q.kind, s0: q.s0, s1: q.s1, z0: q.z0, z1: q.z1, g: q.g, cls: q.cls })), pvi: G.pvi.map(p => ({ s: p.s, z: p.z, L: p.L })), gMax: G.gMax, gAvg: G.gAvg });
function chartSVG(G, name, w = 280, h = 120) {
  const it = LT.makeItem('roadgrade', { x: 0, y: 0, w, h, data: snap(G, name), frame: { on: false } });
  const g = new LT.SvgG(); LT.drawItem(g, it, { items: [], page: { w, h } }, { export: true, svg: true });
  return `<svg viewBox="0 0 ${w} ${h}" class="rgsvg" style="background:#fff">${g.str()}</svg>`;
}
const pct = (v, L) => fmt(L > 0 ? v / L * 100 : 0, 1);
function bodyHTML(G, name) {
  const o = G.opt, L = G.L, CI = RG.CLASS_INFO;
  const bar = ['ok', 'warn', 'bad'].map(k => `<span style="width:${G.cls[k] / L * 100}%;background:${CI[k].col}" title="${esc(trS(CI[k].label))}"></span>`).join('');
  const hmax = Math.max(...G.bins.map(b => b.len), 1);
  return `<div class="rg-top">
      <div class="rg-kpi"><div><small>Panjang</small><b>${fmt(L, 1)} m</b></div><div><small>Grade maks</small><b class="${Math.abs(G.gMax) > o.law ? 'rerr' : Math.abs(G.gMax) > o.co ? 'rwarn' : 'rok'}">${fmt(G.gMax, 2)} %</b><small>sta ${fmt(G.sMax, 0)}</small></div>
        <div><small>Grade rata-rata</small><b>${fmt(G.gAvg, 2)} %</b></div><div><small>Naik / turun</small><b>${fmt(G.rise, 1)} / ${fmt(G.fall, 1)} m</b></div>
        <div><small>Tanjakan menerus > ${fmt(o.co, 0)} %</small><b>${G.run ? fmt(G.run.s1 - G.run.s0, 0) + ' m' : '—'}</b>${G.run ? `<small>sta ${fmt(G.run.s0, 0)}–${fmt(G.run.s1, 0)}</small>` : ''}</div></div>
      <div class="rg-opts"><label>Batas perusahaan (%) <input type="number" step="any" data-g="co" value="${o.co}"></label><label>Batas regulasi (%) <input type="number" step="any" data-g="law" value="${o.law}"></label><label>Interval tabel (m) <input type="number" step="any" min="1" data-g="step" value="${o.step}"></label></div></div>
    <div class="rg-cls"><div class="rg-bar">${bar}</div><div class="small">${['ok', 'warn', 'bad'].map(k => `<span class="rg-dot" style="--c:${CI[k].col}"></span>${esc(trS(CI[k].label))} (${k === 'ok' ? '≤ ' + fmt(o.co, 0) : k === 'warn' ? fmt(o.co, 0) + '–' + fmt(o.law, 0) : '> ' + fmt(o.law, 0)} %): <b>${fmt(G.cls[k], 0)} m</b> (${pct(G.cls[k], L)} %)`).join(' &nbsp; ')}</div></div>
    <div class="rg-chart">${chartSVG(G, name)}</div>
    <div class="rg-cols"><div><h4>Sebaran grade</h4><table class="rtab rg-hist">${G.bins.map(b => `<tr><td>${fmt(b.g0, 0)}${isFinite(b.g1) ? '–' + fmt(b.g1, 0) : '+'} %</td><td class="hb"><span style="width:${b.len / hmax * 100}%;background:${RG.CLASS_INFO[RG.gradeClass(b.g0 + 0.01, o)].col}"></span></td><td>${fmt(b.len, 0)} m</td><td>${pct(b.len, L)} %</td></tr>`).join('')}</table>
        <h4>PVI & lengkung vertikal</h4><table class="rtab"><tr><th>Sta</th><th>Z</th><th>Grade masuk</th><th>Grade keluar</th><th>L (m)</th><th>K</th></tr>${G.pvi.map(p => `<tr><td>${fmt(p.s, 2)}</td><td>${fmt(p.z, 2)}</td><td>${p.gIn == null ? '—' : fmt(p.gIn, 2)}</td><td>${p.gOut == null ? '—' : fmt(p.gOut, 2)}</td><td>${p.L ? fmt(p.L, 1) : '—'}</td><td>${p.K ? fmt(p.K, 1) : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Profil tanpa PVI (grade tetap / linear)</td></tr>'}</table></div>
      <div><h4>Ruas grade</h4><table class="rtab"><tr><th>#</th><th>Jenis</th><th>Sta awal</th><th>Sta akhir</th><th>Panjang</th><th>Grade (%)</th></tr>${G.segs.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(trS(q.kind))}</td><td>${fmt(q.s0, 1)}</td><td>${fmt(q.s1, 1)}</td><td>${fmt(q.len, 1)}</td><td style="color:${RG.CLASS_INFO[q.cls].col};font-weight:600">${q.kind === 'tangen' ? fmt(q.g, 2) : fmt(q.gIn, 2) + ' → ' + fmt(q.gOut, 2)}</td></tr>`).join('')}</table>
        <h4>Per ${fmt(o.step, 0)} m</h4><table class="rtab"><tr><th>Sta</th><th>Z desain</th><th>Z tanah</th><th>ΔZ (m)</th><th>Grade (%)</th></tr>${G.rows.map(r => `<tr><td>${fmt(r.s, 0)}</td><td>${fmt(r.z, 2)}</td><td>${r.zg == null ? '—' : fmt(r.zg, 2)}</td><td>${r.dz == null ? '—' : fmt(r.dz, 2)}</td><td style="color:${r.cls ? RG.CLASS_INFO[r.cls].col : 'inherit'}">${r.g == null ? '—' : fmt(r.g, 2)}</td></tr>`).join('')}</table></div></div>`;
}

export async function gradeReportUI(R) {
  if (!R) { toast('Belum ada desain jalan', 'warn'); return; }
  const name = (R.cfg && R.cfg.name) || (S.project.name || '');
  let G = build(R);
  const el = document.createElement('div'); el.className = 'rg-report';
  const draw = () => { el.innerHTML = bodyHTML(G, name) + `<div class="rbtns"><button class="btn" data-a="csv">Ekspor CSV…</button><button class="btn" data-a="pdf">Ekspor PDF…</button><button class="btn primary" data-a="layout">Tampilkan di Layout…</button></div>`; };
  draw();
  el.addEventListener('change', (e) => { const k = e.target.dataset.g; if (!k) return; const v = +e.target.value; if (!(v > 0)) return; GO[k] = v; G = build(R); draw(); });
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'csv') await exportCSV(G);
    else if (a === 'pdf') await exportPDF(G, name);
    else if (a === 'layout') { const L = await toLayout(G, name); if (L) { el.closest('.modal-back')?.querySelector('.modal-foot .btn')?.click(); LE.openEditor(L); } }
  });
  await message('Laporan grade jalan', '', { wide: true, xwide: true, noEnter: true, body: el, buttons: [{ label: 'Tutup', primary: true, value: true }] });
}

async function exportCSV(G) {
  if (!api) { toast('Ekspor hanya di aplikasi desktop', 'warn'); return; }
  const p = await api.saveFile({ title: 'Simpan laporan grade (CSV)', defaultPath: 'laporan_grade_jalan.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], text: '﻿' + RG.gradeCSV(G, trS) });
  if (p) toast('CSV disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok');
}
async function exportPDF(G, name) {
  if (!api?.htmlToPdf) { toast('Ekspor PDF hanya di aplikasi desktop', 'warn'); return; }
  const p = await api.saveFile({ defaultPath: 'laporan_grade_jalan.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], pickOnly: true, title: 'Simpan laporan PDF' }); if (!p) return;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font:10px 'Segoe UI',Arial,sans-serif;color:#111;margin:14mm}h2{margin:0 0 6px}h4{margin:10px 0 4px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:2px 4px;text-align:right}th{background:#eee}td:first-child{text-align:left}
    .rg-kpi{display:flex;gap:16px;margin:6px 0}.rg-kpi div{display:flex;flex-direction:column}.rg-opts,.rbtns{display:none}.rg-bar{display:flex;height:8px;margin:4px 0}.rg-bar span{display:block}.rg-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:3px}
    .rg-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}.hb span{display:block;height:8px}.rok{color:#16a34a}.rwarn{color:#b45309}.rerr{color:#dc2626}svg{width:100%;height:auto}</style></head><body>
    <h2>${esc(trS('Laporan grade jalan'))}${name ? ' — ' + esc(name) : ''}</h2><div>${new Date().toLocaleString(dateLoc())}</div>${bodyHTML(G, name)}</body></html>`;
  const r = await api.htmlToPdf(trHtml(html), p, { pageSize: 'A4' });
  if (!r || !r.ok) { toast('Gagal membuat PDF: ' + (r && r.error), 'error'); return; }
  toast('Laporan PDF disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok');
}

// ---------- ke tata letak ----------
async function toLayout(G, name) {
  const Ls = LE.layouts();
  const v = await form('Tampilkan di Layout', [
    { key: 'to', label: 'Tata letak', type: 'select', value: 'new', options: [{ value: 'new', label: 'Tata letak baru (A3 lanskap)' }, ...Ls.map((L, i) => ({ value: String(i), label: L.name }))] },
    { key: 'chart', label: 'Grafik profil & grade', type: 'checkbox', value: true },
    { key: 'table', label: 'Tabel ruas grade', type: 'checkbox', value: true },
    { key: 'sum', label: 'Ringkasan (panjang per kelas grade)', type: 'checkbox', value: true },
    { key: 'p', type: 'html', html: '<p class="muted">Semua teks <b>proporsional</b>: perbesar / perkecil kotak di tata letak, tulisan ikut. Ukuran huruf dasar diatur di properti item (pt).</p>' }
  ], { okText: 'Tampilkan' });
  if (!v) return null;
  let L, x0 = 10, y0 = 10, W = 400;
  if (v.to === 'new') {
    L = LT.newLayout(trS('Laporan grade jalan') + (name ? ' — ' + name : ''), 'A3', 'landscape'); LE.addLayout(L);
    L.items.push(LT.makeItem('rect', { name: 'Bingkai halaman', x: 5, y: 5, w: 410, h: 287, width: 0.7, locked: true }));
    L.items.push(LT.makeItem('label', { name: 'Judul', x: 10, y: 8, w: 400, h: 10, text: `${trS('LAPORAN GRADE JALAN')}${name ? ' — ' + name : ''}\n[%proyek%] • [%tanggal%]`, size: 12, bold: true, align: 'center', valign: 'middle', autoText: true }));
    y0 = 22;
  } else { L = Ls[+v.to]; const P = L.page; W = Math.min(400, P.w - 20); y0 = 10; }
  const o = G.opt, fN = (x, d) => (+x).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
  if (v.chart) L.items.push(LT.makeItem('roadgrade', { name: trS('Profil & grade jalan'), x: x0, y: y0, w: W, h: 150, data: snap(G, name), title: '', size: 7, axisSize: 6.5, titleSize: 11 }));
  const yT = y0 + (v.chart ? 155 : 0);
  if (v.table) {
    const segs = G.segs, max = 29, rows = segs.slice(0, max);
    const cells = [[trS('No'), trS('Jenis'), trS('Sta awal'), trS('Sta akhir'), trS('Panjang (m)'), trS('Grade (%)')], ...rows.map((q, i) => [String(i + 1), trS(q.kind), fN(q.s0, 1), fN(q.s1, 1), fN(q.len, 1), q.kind === 'tangen' ? fN(q.g, 2) : fN(q.gIn, 2) + ' → ' + fN(q.gOut, 2)])];
    if (segs.length > max) cells.push(['…', `+${segs.length - max}`, '', '', '', '']);
    L.items.push(LT.makeItem('table', { name: trS('Tabel ruas grade'), x: x0, y: yT, w: v.sum ? 250 : W, h: Math.min(110, 4 + cells.length * 3.6), rows: cells.length, cols: 6, cells, rowH: cells.map(() => 1), colW: [0.6, 1.3, 1, 1, 1, 1.2], size: 6, autoText: true, header: true }));
  }
  if (v.sum) {
    const CI = RG.CLASS_INFO, L0 = G.L;
    const txt = [`${trS('RINGKASAN GRADE')}`, `${trS('Panjang')}: ${fN(L0, 1)} m`, `${trS('Grade maks')}: ${fN(G.gMax, 2)} % (sta ${fN(G.sMax, 0)})`, `${trS('Grade rata-rata')}: ${fN(G.gAvg, 2)} %`,
      ...['ok', 'warn', 'bad'].map(k => `${trS(CI[k].label)}: ${fN(G.cls[k], 0)} m (${fN(G.cls[k] / L0 * 100, 1)} %)`),
      `${trS('Tanjakan menerus terpanjang')} > ${fN(o.co, 0)} %: ${G.run ? fN(G.run.s1 - G.run.s0, 0) + ' m (sta ' + fN(G.run.s0, 0) + '–' + fN(G.run.s1, 0) + ')' : '—'}`,
      `${trS('Batas perusahaan')} ${fN(o.co, 0)} % • ${trS('regulasi')} ${fN(o.law, 0)} %`].join('\n');
    L.items.push(LT.makeItem('label', { name: trS('Ringkasan grade'), x: v.table ? x0 + 255 : x0, y: yT, w: v.table ? W - 255 : W, h: 60, text: txt, size: 8, autoText: true, frame: { on: true, color: '#000000', width: 0.3 } }));
  }
  S.dirty = true;
  toast(`Ditambahkan ke tata letak "${L.name}"`, 'ok');
  return L;
}
