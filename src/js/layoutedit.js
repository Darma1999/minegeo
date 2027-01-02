// MineGeo - EDITOR TATA LETAK (layout designer) ala QGIS
// - halaman kertas dengan penggaris & garis bantu (tarik dari penggaris), zoom roda mouse, pan (tengah / spasi / alat geser)
// - alat: pilih/geser item, geser ISI peta, edit simpul, tambah peta / gambar / label / legenda / skala / panah utara / tabel /
//   persegi / elips / polyline / polygon / panah
// - seleksi banyak (Shift, kotak), 8 pegangan ubah ukuran + pegangan putar, snap ke grid / garis bantu / tepi & tengah item lain
// - panel Item (tampil / kunci / urutan / ganti nama) + Properti item + pengaturan halaman
// - undo / redo, salin / tempel / gandakan, panah keyboard, klik kanan
// - simpan ke proyek (otomatis), simpan / buka templat (.mgl, impor .qpt QGIS), ekspor PDF / PNG / SVG
import { S, emit, on, extent } from './state.js';
import * as LT from './layout.js';
import { sidecars } from './georef.js';
import { toast, form, message, esc, holdModal, contextMenu, closeContextMenu } from './ui.js';
import { trHtml } from './i18n.js';

const { PAPERS, fN, clone, api } = LT;
let E = null;          // keadaan editor yang terbuka
let HOOKED = false;
let VIEW_CENTER = null; // fungsi → [x,y] pusat tampilan peta utama (diisi app.js)
export function setViewCenterFn(fn) { VIEW_CENTER = fn; }
let VIEW_ANG = null;   // fungsi → { az, el, ex } sudut pandang jendela peta (diisi app.js)
export function setViewAngleFn(fn) { VIEW_ANG = fn; }
const POLY = new Set(['line', 'polyline', 'polygon', 'arrow']);
const ADD_TOOLS = ['map', 'picture', 'label', 'legend', 'scalebar', 'north', 'table', 'rect', 'ellipse'];
const DRAW_TOOLS = ['polyline', 'polygon', 'arrow'];
const RULER = 20;

// ---------- ikon (SVG 18px) ----------
const ic = (d, extra = '') => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICONS = {
  select: ic('<path d="M5 3l13 8-6 1.5L9 19z"/>'),
  content: ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 7v10M7 12h10M12 7l-2 2M12 7l2 2M12 17l-2-2M12 17l2-2M7 12l2-2M7 12l2 2M17 12l-2-2M17 12l-2 2"/>'),
  pan: ic('<path d="M8 11V5.5a1.5 1.5 0 013 0V10m0-5.5a1.5 1.5 0 013 0V10m0-3.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.5 14a1.6 1.6 0 012.6-1.8L8 14"/>'),
  nodes: ic('<path d="M4 18L10 6l10 8"/><rect x="2.5" y="16.5" width="3" height="3"/><rect x="8.5" y="4.5" width="3" height="3"/><rect x="18.5" y="12.5" width="3" height="3"/>'),
  map: ic('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  picture: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/>'),
  label: ic('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  legend: ic('<rect x="3" y="4" width="5" height="3"/><rect x="3" y="10.5" width="5" height="3"/><rect x="3" y="17" width="5" height="3"/><path d="M11 5.5h10M11 12h10M11 18.5h10"/>'),
  scalebar: ic('<path d="M3 15h18v4H3z"/><path d="M7.5 15v4M12 15v4M16.5 15v4" /><path d="M3 11v2M21 11v2M12 11v2"/>'),
  north: ic('<path d="M12 3l5 16-5-4-5 4z"/>'),
  table: ic('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 15h18M9 4v16M15 4v16"/>'),
  rect: ic('<rect x="4" y="6" width="16" height="12" rx="1"/>'),
  ellipse: ic('<ellipse cx="12" cy="12" rx="9" ry="6.5"/>'),
  polyline: ic('<path d="M3 18l6-9 5 6 7-11"/>'),
  polygon: ic('<path d="M12 3l9 7-3.5 10h-11L3 10z"/>'),
  arrow: ic('<path d="M4 20L20 4M20 4h-8M20 4v8"/>'),
  undo: ic('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
  redo: ic('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>'),
  fit: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  eye: ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeoff: ic('<path d="M3 3l18 18M10.6 5.1A10.7 10.7 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 005.4-1.6"/>'),
  lock: ic('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>'),
  unlock: ic('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/>')
};
const TOOLS = [
  ['select', 'Pilih / geser / ubah ukuran item (V)', 'V'], ['content', 'Geser isi peta — seret = geser, roda = ubah skala (C)', 'C'], ['pan', 'Geser halaman (H / tahan Spasi / tombol tengah)', 'H'], ['nodes', 'Edit simpul polyline / polygon (N)', 'N'], '-',
  ['map', 'Tambah peta (muka peta) — seret kotak (M)', 'M'], ['picture', 'Tambah gambar / logo (I)', 'I'], ['label', 'Tambah label teks (T)', 'T'], ['legend', 'Tambah legenda (G)', 'G'], ['scalebar', 'Tambah skala batang (B)', 'B'],
  ['north', 'Tambah panah utara (U)', 'U'], ['table', 'Tambah tabel / kolom tanda tangan (J)', 'J'], '-', ['rect', 'Tambah persegi (R)', 'R'], ['ellipse', 'Tambah elips (E)', 'E'],
  ['polyline', 'Tambah garis / polyline — klik titik, klik ganda / Enter = selesai (L)', 'L'], ['polygon', 'Tambah polygon (P)', 'P'], ['arrow', 'Tambah panah (A)', 'A']
];

// ======================================================================
// buka / kelola
// ======================================================================
export function layouts() { if (!Array.isArray(S.project.layouts)) S.project.layouts = []; return S.project.layouts; }
function uniqueName(base) { const n = new Set(layouts().map(l => l.name)); if (!n.has(base)) return base; for (let i = 2; ; i++) if (!n.has(`${base} (${i})`)) return `${base} (${i})`; }
export function addLayout(L) { L.name = uniqueName(L.name || 'Tata letak'); layouts().push(L); S.dirty = true; return L; }
export function createLayout(kind = 'A3', name) {
  let L;
  if (kind === 'blank') L = LT.newLayout(name || 'Tata letak');
  else if (kind === 'A4') { L = LT.standardLayout(name || 'Tata letak A4'); scaleLayout(L, 297, 210); L.page.paper = 'A4'; }
  else L = LT.standardLayout(name || 'Tata letak A3');
  if (name) L.name = name;
  return addLayout(L);
}
// skala seluruh item ke ukuran kertas lain (templat standar A4)
function scaleLayout(L, w, h) {
  const sx = w / L.page.w, sy = h / L.page.h; const s = Math.min(sx, sy);
  for (const it of L.items) {
    it.x *= sx; it.y *= sy; it.w *= sx; it.h *= sy;
    if (it.pts) it.pts = it.pts.map(p => [p[0] * sx, p[1] * sy]);
    if (it.size) it.size *= s; if (it.titleSize) it.titleSize *= s;
  }
  L.page.w = w; L.page.h = h;
}
export async function openLayoutManager() {
  for (;;) {
    const list = layouts();
    if (!list.length) { const L = createLayout('A3', 'Tata letak 1'); return openEditor(L); }
    const body = document.createElement('div'); body.className = 'lymgr';
    body.innerHTML = `<p class="muted" style="margin:0 0 8px">Tata letak tersimpan di proyek (ikut tersimpan saat proyek disimpan). Pilih lalu <b>Buka</b>, atau buat baru.</p>
      <div class="lymgr-list">${list.map((l, i) => `<label class="lymgr-row"><input type="radio" name="lyp" value="${i}" ${i === 0 ? 'checked' : ''}><span class="n">${esc(l.name)}</span><span class="muted">${esc(l.page.paper || '')} ${l.page.w}×${l.page.h} mm · ${l.items.length} item</span></label>`).join('')}</div>`;
    body.addEventListener('dblclick', (e) => { if (e.target.closest('.lymgr-row')) body.closest('.modal')?.querySelector('.modal-foot .primary')?.click(); });
    const pick = () => +(body.querySelector('input[name=lyp]:checked')?.value ?? 0);
    const act = await message('Tata letak peta (layout)', '', {
      body, wide: true, buttons: [
        { label: 'Baru (standar A3)', value: 'newA3' }, { label: 'Baru (A4)', value: 'newA4' }, { label: 'Baru (kosong)', value: 'blank' }, { label: 'Impor templat…', value: 'import' },
        { label: 'Gandakan', onClick: () => 'dup:' + pick() }, { label: 'Ganti nama', onClick: () => 'ren:' + pick() }, { label: 'Hapus', onClick: () => 'del:' + pick() },
        { label: 'Buka', primary: true, onClick: () => 'open:' + pick() }]
    });
    if (!act) return null;
    if (act === 'newA3' || act === 'newA4' || act === 'blank') return openEditor(createLayout(act === 'newA4' ? 'A4' : act === 'blank' ? 'blank' : 'A3'));
    if (act === 'import') { const L = await importTemplate(); if (L) return openEditor(L); continue; }
    const [k, i] = act.split(':'); const L = list[+i]; if (!L) continue;
    if (k === 'open') return openEditor(L);
    if (k === 'dup') { const c = clone(L); c.name = L.name + ' salinan'; c.items.forEach(it => { it.id = LT.uid(); }); relinkIds(L, c); addLayout(c); }
    if (k === 'ren') { const v = await form('Ganti nama tata letak', [{ key: 'n', label: 'Nama', value: L.name }]); if (v && v.n.trim()) { L.name = v.n.trim(); S.dirty = true; } }
    if (k === 'del') { const ok = await message('Hapus tata letak', `Hapus tata letak <b>${esc(L.name)}</b>?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] }); if (ok) { list.splice(+i, 1); S.dirty = true; } }
  }
}
// gandakan: id peta yang dirujuk item lain ikut diganti
function relinkIds(src, dst) {
  const m = new Map(src.items.map((it, i) => [it.id, dst.items[i].id]));
  for (const it of dst.items) { if (it.mapId && m.has(it.mapId)) it.mapId = m.get(it.mapId); if (it.overview?.mapId && m.has(it.overview.mapId)) it.overview.mapId = m.get(it.overview.mapId); }
}
// templat: .mgl (JSON MineGeo) / .qpt (QGIS)
export async function templateFromText(text, fileName = 'templat') {
  const base = String(fileName).split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  let L;
  if (/^\s*</.test(text)) L = await LT.layoutFromQPT(text, base);
  else {
    const o = JSON.parse(text); if (o.kind !== 'MineGeoLayout' || !o.page || !Array.isArray(o.items)) throw new Error('Bukan templat tata letak MineGeo');
    L = o; L.name = o.name || base;
    const old = clone(o); L.items.forEach(it => { it.id = LT.uid(); }); relinkIds(old, L);
  }
  adaptMaps(L);
  return L;
}
// peta di templat dari proyek lain → pusatkan ulang ke data proyek ini
function adaptMaps(L) {
  const b = LT_extent();
  for (const m of L.items.filter(i => i.type === 'map')) {
    if (!m.center || !b) { m.center = null; continue; }
    const T = LT.mapTr(m); const [x0, y0, x1, y1] = T.bb;
    if (x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3]) m.center = null;
  }
  for (const m of L.items.filter(i => i.type === 'map' && !i.center)) LT.ensureMapCenter(m);
}
function LT_extent() { const b = []; let any = false; const ex = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of S.project.layers) if (l.visible) for (const it of l.items) for (const p of it.pts) { any = true; if (p[0] < ex[0]) ex[0] = p[0]; if (p[1] < ex[1]) ex[1] = p[1]; if (p[0] > ex[2]) ex[2] = p[0]; if (p[1] > ex[3]) ex[3] = p[1]; } for (const d of S.project.dtms) if (d.visible) for (const p of d.pts) { any = true; if (p[0] < ex[0]) ex[0] = p[0]; if (p[1] < ex[1]) ex[1] = p[1]; if (p[0] > ex[2]) ex[2] = p[0]; if (p[1] > ex[3]) ex[3] = p[1]; } return any ? ex : (b.length ? b : null); }
export async function importTemplate(path = null) {
  const p = path || (api?.pickFile ? await api.pickFile({ title: 'Buka templat tata letak', filters: [{ name: 'Templat tata letak (MineGeo .mgl, QGIS .qpt)', extensions: ['mgl', 'qpt', 'json'] }] }) : null);
  if (!p) return null;
  try {
    const text = await api.readText(p); if (text == null) throw new Error('file tidak terbaca');
    const L = addLayout(await templateFromText(text, p));
    toast(`Templat "${L.name}" dimuat (${L.items.length} item)`, 'ok');
    return L;
  } catch (e) { toast('Gagal membuka templat: ' + e.message, 'error'); return null; }
}
export function templateText(L) { const o = clone(L); o.kind = 'MineGeoLayout'; o.v = 1; return JSON.stringify(o, null, 1); }

// ======================================================================
// ekspor
// ======================================================================
const safeName = (s) => String(s || 'tata-letak').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'tata-letak';
export async function exportPDF(L, outPath = null) {
  if (!api?.htmlToPdf) { toast('Ekspor PDF hanya di aplikasi desktop', 'warn'); return null; }
  const p = outPath || await api.saveFile({ defaultPath: safeName(L.name) + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], pickOnly: true, title: 'Ekspor tata letak ke PDF' });
  if (!p) return null;
  const r = await api.htmlToPdf(trHtml(LT.pageHTML(L)), p, { cssPage: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  if (!r.ok) { toast('Gagal membuat PDF: ' + r.error, 'error'); return null; }
  toast(`PDF ${L.page.w}×${L.page.h} mm disimpan: ${String(p).split(/[\\/]/).pop()}`, 'ok'); return p;
}
export async function exportSVG(L, outPath = null) {
  const svg = '<?xml version="1.0" encoding="UTF-8"?>\n' + LT.pageSVG(L);
  if (!api?.saveFile) return svg;
  const p = await api.saveFile({ path: outPath || undefined, defaultPath: safeName(L.name) + '.svg', filters: [{ name: 'SVG', extensions: ['svg'] }], text: svg, title: 'Ekspor tata letak ke SVG' });
  if (p) toast('SVG disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok'); return p;
}
export async function exportPNG(L, outPath = null, dpi = null) {
  if (!dpi) { const v = await form('Ekspor PNG', [{ key: 'dpi', label: 'Resolusi (dpi)', type: 'select', value: '200', options: ['96', '150', '200', '300'].map(x => ({ value: x, label: x + ' dpi' })) }]); if (!v) return null; dpi = +v.dpi; }
  const cv = LT.renderPageCanvas(L, dpi); const b64 = cv.toDataURL('image/png').split(',')[1];
  if (!api?.saveFile) return b64;
  const p = await api.saveFile({ path: outPath || undefined, defaultPath: safeName(L.name) + '.png', filters: [{ name: 'PNG', extensions: ['png'] }], base64: b64, title: 'Ekspor tata letak ke PNG' });
  const ga = p && api.writeSiblings ? LT.pageAffine(L, dpi) : null; if (ga) await api.writeSiblings(p, sidecars('png', ga, S.project.crs));      // world file dari bingkai peta utama (QGIS, ArcGIS)
  if (p) toast(`PNG ${cv.width}×${cv.height} px disimpan`, 'ok'); return p;
}
export async function saveTemplate(L, outPath = null) {
  if (!api?.saveFile) return templateText(L);
  const p = await api.saveFile({ path: outPath || undefined, defaultPath: safeName(L.name) + '.mgl', filters: [{ name: 'Templat tata letak MineGeo', extensions: ['mgl'] }], text: templateText(L), title: 'Simpan templat tata letak' });
  if (p) toast('Templat disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok'); return p;
}

// ======================================================================
// editor
// ======================================================================
export const editorState = () => E;
export function openEditor(L) {
  if (E) { switchLayout(L); setWin({ min: false }); return E; }
  // jendela tata letak TIDAK mengunci aplikasi: jendela peta tetap bisa dipakai menggambar / mengedit
  const release = () => { };
  const root = document.createElement('div'); root.className = 'lyed win'; root.tabIndex = -1;
  root.innerHTML = `
  <div class="ly-top">
    <div class="ly-title"><span class="ly-badge">TATA LETAK</span><select class="ly-pick" title="Ganti tata letak"></select></div>
    <div class="ly-grp">
      <div class="ly-dd"><button class="lb" data-a="menu-new">Baru ▾</button></div>
      <button class="lb" data-a="mgr" title="Kelola tata letak proyek">Kelola…</button>
      <button class="lb" data-a="tpl-open" title="Buka templat .mgl / .qpt QGIS">Buka templat</button>
      <button class="lb" data-a="tpl-save" title="Simpan tata letak ini sebagai templat .mgl">Simpan templat</button>
    </div>
    <div class="ly-grp">
      <button class="lb ico" data-a="undo" title="Urungkan (Ctrl+Z)">${ICONS.undo}</button><button class="lb ico" data-a="redo" title="Ulangi (Ctrl+Y)">${ICONS.redo}</button>
      <button class="lb ico" data-a="fit" title="Zoom halaman penuh (Ctrl+0)">${ICONS.fit}</button><button class="lb" data-a="z100" title="Zoom 100% (Ctrl+1)">100%</button>
    </div>
    <div class="ly-grp ly-align">
      <button class="lb" data-a="al-l" title="Ratakan kiri">⫷</button><button class="lb" data-a="al-c" title="Ratakan tengah horizontal">⫼</button><button class="lb" data-a="al-r" title="Ratakan kanan">⫸</button>
      <button class="lb" data-a="al-t" title="Ratakan atas">⊤</button><button class="lb" data-a="al-m" title="Ratakan tengah vertikal">⊝</button><button class="lb" data-a="al-b" title="Ratakan bawah">⊥</button>
      <button class="lb" data-a="dist-h" title="Sebar merata horizontal">↔</button><button class="lb" data-a="dist-v" title="Sebar merata vertikal">↕</button>
      <button class="lb" data-a="raise" title="Naikkan (Ctrl+])">▲</button><button class="lb" data-a="lower" title="Turunkan (Ctrl+[)">▼</button>
      <button class="lb" data-a="lockSel" title="Kunci / buka kunci item terpilih (Ctrl+L)">${ICONS.lock}</button>
    </div>
    <div class="ly-grp ly-exp">
      <button class="lb" data-a="pdf">Ekspor PDF</button><button class="lb" data-a="png">PNG</button><button class="lb" data-a="svg">SVG</button>
    </div>
    <div class="ly-grp ly-panes">
      <button class="lb ico" data-a="pane-tools" title="Sembunyikan / tampilkan panel alat">◧</button><button class="lb ico" data-a="pane-side" title="Sembunyikan / tampilkan panel item & properti">◨</button><button class="lb ico" data-a="pane-swap" title="Pindahkan panel item & properti ke kiri / kanan">⇄</button>
    </div>
    <div class="ly-grp ly-winbtns"><button class="lb ico" data-a="win-min" title="Kecilkan jendela tata letak (jendela peta tetap bisa dipakai)">▁</button><button class="lb ico" data-a="win-max" title="Perbesar / kembalikan ukuran jendela tata letak">⤢</button></div>
    <button class="lb ly-close" data-a="close" title="Tutup editor (tata letak tetap tersimpan di proyek)">Tutup ✕</button>
  </div>
  <div class="ly-body">
    <div class="ly-tools">${TOOLS.map(t => t === '-' ? '<div class="sep"></div>' : `<button class="lt" data-t="${t[0]}" title="${esc(t[1])}">${ICONS[t[0]]}</button>`).join('')}</div>
    <div class="ly-cwrap">
      <canvas class="ly-rh"></canvas><canvas class="ly-rv"></canvas><div class="ly-corner"></div>
      <canvas class="ly-cv"></canvas>
      <input class="ly-inline" style="display:none">
    </div>
    <div class="ly-grip" title="Seret untuk mengubah lebar panel (klik ganda = sembunyikan)"></div>
    <div class="ly-side">
      <div class="ly-sec ly-items"><div class="ly-sh">Item <span class="muted ly-cnt"></span></div><div class="ly-list"></div>
        <div class="ly-lbar"><button class="lb" data-a="raise" title="Naikkan">▲</button><button class="lb" data-a="lower" title="Turunkan">▼</button><button class="lb" data-a="dup" title="Gandakan (Ctrl+D)">Gandakan</button><button class="lb danger" data-a="del" title="Hapus (Delete)">Hapus</button></div></div>
      <div class="ly-hgrip" title="Seret untuk mengatur tinggi daftar item"></div>
      <div class="ly-sec ly-propsec">
        <div class="ly-tabs"><button class="on" data-tab="item">Properti item</button><button data-tab="page">Tata letak</button></div>
        <div class="ly-props"></div>
      </div>
    </div>
  </div>
  <div class="ly-status"><span class="s-pos">—</span><span class="s-zoom"></span><span class="s-sel"></span><span class="s-hint"></span></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  E = {
    L, root, release, cv: $('.ly-cv'), rh: $('.ly-rh'), rv: $('.ly-rv'), wrap: $('.ly-cwrap'), list: $('.ly-list'), props: $('.ly-props'), tab: 'item',
    z: 2, ox: 40, oy: 40, sel: new Set(), tool: 'select', undo: [], redo: [], editOpen: false, drag: null, draft: null, guides: [], hover: null, mouse: null,
    cache: new Map(), ver: 1, space: false, activeNode: -1, clip: null, raf: 0, offs: []
  };
  E.ctx = E.cv.getContext('2d');
  if (!HOOKED) { HOOKED = true; on('layout-redraw', () => draw()); on('changed', () => { if (E) { E.ver++; draw(); } }); on('visual', () => { if (E) { E.ver++; draw(); } }); }
  bindUI(); bindPanes(); bindWin(); fitPage(); setTool('select'); refreshAll();
  requestAnimationFrame(() => { fitPage(); draw(); });
  root.focus();
  return E;
}
export function closeEditor() {
  if (!E) return;
  const e = E; E = null;
  removeEventListener('keydown', e.onKey, true); removeEventListener('keyup', e.onKeyUp, true); removeEventListener('resize', e.onResize);
  removeEventListener('mousemove', e.onMove); removeEventListener('mouseup', e.onUp);
  for (const f of e.offs) { try { f && f(); } catch { } }
  e.root.remove(); e.release(); closeContextMenu();
  emit('layout-closed'); emit('title');
}
function switchLayout(L) {
  if (!E) return openEditor(L);
  E.L = L; E.sel.clear(); E.undo = []; E.redo = []; E.cache.clear(); E.draft = null; E.drag = null;
  fitPage(); refreshAll();
}
function refreshAll() { refreshPick(); refreshList(); refreshProps(); draw(); }

// ---------- transformasi tampilan ----------
const toS = (u, v) => [E.ox + u * E.z, E.oy + v * E.z];
const toP = (sx, sy) => [(sx - E.ox) / E.z, (sy - E.oy) / E.z];
function canvasXY(e) { const r = E.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
// ---------- jendela tata letak: geser, ubah ukuran, perbesar, kecilkan; aktif / tidak aktif ----------
const WIN_KEY = 'mg-ly-win';
export function winState() {
  let st = {}; try { st = JSON.parse(localStorage.getItem(WIN_KEY) || '{}') || {}; } catch { }
  const W = innerWidth, H = innerHeight;
  const d = { x: Math.round(W * 0.28), y: 70, w: Math.round(W * 0.72) - 8, h: H - 78 };
  return { x: isFinite(st.x) ? st.x : d.x, y: isFinite(st.y) ? st.y : d.y, w: st.w > 0 ? st.w : d.w, h: st.h > 0 ? st.h : d.h, max: !!st.max, min: !!st.min };
}
export function setWin(ch = {}) {
  const st = { ...winState(), ...ch };
  st.w = Math.max(640, Math.min(innerWidth, st.w)); st.h = Math.max(360, Math.min(innerHeight, st.h));
  st.x = Math.max(-st.w + 160, Math.min(innerWidth - 160, st.x)); st.y = Math.max(0, Math.min(innerHeight - 40, st.y));
  try { localStorage.setItem(WIN_KEY, JSON.stringify(st)); } catch { }
  if (!E) return st;
  const r = E.root; r.classList.toggle('max', st.max); r.classList.toggle('min', st.min && !st.max);
  if (st.max) { r.style.left = r.style.top = r.style.width = r.style.height = ''; }
  else { r.style.left = st.x + 'px'; r.style.top = st.y + 'px'; r.style.width = st.w + 'px'; r.style.height = st.min ? '' : st.h + 'px'; }
  r.querySelector('[data-a="win-max"]')?.classList.toggle('on', st.max);
  requestAnimationFrame(() => draw());
  return st;
}
function setActive(on) { if (!E) return; E.active = on; E.root.classList.toggle('inactive', !on); }
function bindWin() {
  const r = E.root; setWin({}); setActive(true);
  r.querySelector('[data-a="win-max"]').addEventListener('click', () => { const st = winState(); setWin({ max: !st.max, min: false }); });
  r.querySelector('[data-a="win-min"]').addEventListener('click', () => { const st = winState(); setWin({ min: !st.min, max: false }); });
  // geser jendela lewat bar atas (bukan tombol / pilihan)
  r.querySelector('.ly-top').addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button,select,input,label,a,.ly-dd') || r.classList.contains('max')) return;
    e.preventDefault(); const b = r.getBoundingClientRect(); const ox = e.clientX - b.left, oy = e.clientY - b.top; r.classList.add('dragging');
    const mv = (ev) => { r.style.left = Math.max(-b.width + 160, Math.min(innerWidth - 160, ev.clientX - ox)) + 'px'; r.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px'; };
    const up = () => { r.classList.remove('dragging'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); const q = r.getBoundingClientRect(); setWin({ x: Math.round(q.left), y: Math.round(q.top) }); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
  r.querySelector('.ly-top').addEventListener('dblclick', (e) => { if (e.target.closest('button,select,input')) return; const st = winState(); setWin({ max: !st.max, min: false }); });
  // ubah ukuran (sudut kanan-bawah) → simpan
  if (typeof ResizeObserver !== 'undefined') { let t = 0; const ro = new ResizeObserver(() => { if (!E || r.classList.contains('max') || r.classList.contains('min')) return; clearTimeout(t); t = setTimeout(() => { const q = r.getBoundingClientRect(); const st = winState(); if (Math.abs(q.width - st.w) > 2 || Math.abs(q.height - st.h) > 2) setWin({ w: Math.round(q.width), h: Math.round(q.height) }); }, 150); }); ro.observe(r); E.offs.push(() => ro.disconnect()); }
  // aktif bila diklik di dalam jendela tata letak; klik di jendela peta → pintasan keyboard kembali ke peta
  const onDown = (e) => { if (!E) return; const inside = r.contains(e.target) || !!e.target.closest?.('.modal-back,.ctxmenu'); if (inside !== E.active) setActive(inside); };
  document.addEventListener('pointerdown', onDown, true); E.offs.push(() => document.removeEventListener('pointerdown', onDown, true));
  const onWinResize = () => setWin({}); addEventListener('resize', onWinResize); E.offs.push(() => removeEventListener('resize', onWinResize));
}
// panel samping: sembunyikan / tampilkan, ubah lebar, pindah kiri / kanan, tinggi daftar item — tersimpan
const PANE_KEY = 'mg-ly-panes';
export function paneState() { let st = {}; try { st = JSON.parse(localStorage.getItem(PANE_KEY) || '{}') || {}; } catch { } return { tools: st.tools !== false, side: st.side !== false, left: !!st.left, sideW: +st.sideW || 320, itemsH: +st.itemsH || 0 }; }
export function setPanes(ch) {
  const st = { ...paneState(), ...ch }; try { localStorage.setItem(PANE_KEY, JSON.stringify(st)); } catch { }
  if (!E) return st;
  const r = E.root, body = r.querySelector('.ly-body');
  body.classList.toggle('notools', !st.tools); body.classList.toggle('noside', !st.side); body.classList.toggle('sideleft', st.left);
  const side = r.querySelector('.ly-side'); side.style.width = Math.max(220, Math.min(760, st.sideW)) + 'px';
  const items = r.querySelector('.ly-items'); if (st.itemsH > 0) { items.style.flex = '0 0 auto'; items.style.height = Math.max(70, st.itemsH) + 'px'; } else { items.style.flex = ''; items.style.height = ''; }
  r.querySelector('[data-a="pane-tools"]')?.classList.toggle('on', st.tools); r.querySelector('[data-a="pane-side"]')?.classList.toggle('on', st.side);
  requestAnimationFrame(() => draw());
  return st;
}
function bindPanes() {
  const r = E.root; setPanes({});
  r.querySelector('[data-a="pane-tools"]').addEventListener('click', () => setPanes({ tools: !paneState().tools }));
  r.querySelector('[data-a="pane-side"]').addEventListener('click', () => setPanes({ side: !paneState().side }));
  r.querySelector('[data-a="pane-swap"]').addEventListener('click', () => setPanes({ left: !paneState().left, side: true }));
  const drag = (el, fn) => el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return; e.preventDefault(); el.classList.add('on');
    const mv = (ev) => fn(ev); const up = () => { el.classList.remove('on'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
  const grip = r.querySelector('.ly-grip');
  drag(grip, (ev) => { const b = r.querySelector('.ly-body').getBoundingClientRect(); const w = paneState().left ? ev.clientX - b.left - (paneState().tools ? 44 : 0) : b.right - ev.clientX; setPanes({ sideW: Math.round(w) }); });
  grip.addEventListener('dblclick', () => setPanes({ side: false }));
  drag(r.querySelector('.ly-hgrip'), (ev) => { const sd = r.querySelector('.ly-side').getBoundingClientRect(); setPanes({ itemsH: Math.round(Math.max(70, Math.min(sd.height - 160, ev.clientY - sd.top))) }); });
}
export function fitPage() {
  if (!E) return; const r = E.cv.getBoundingClientRect(); const W = r.width || 900, H = r.height || 600;
  E.z = Math.max(0.2, Math.min((W - 60) / E.L.page.w, (H - 60) / E.L.page.h));
  E.ox = (W - E.L.page.w * E.z) / 2; E.oy = (H - E.L.page.h * E.z) / 2; draw();
}
function zoomAt(f, sx, sy) {
  const [u, v] = toP(sx, sy); E.z = Math.max(0.15, Math.min(60, E.z * f));
  E.ox = sx - u * E.z; E.oy = sy - v * E.z; draw();
}

// ---------- item util ----------
const items = () => E.L.items;
const byId = (id) => items().find(i => i.id === id) || null;
const selList = () => items().filter(i => E.sel.has(i.id));
const single = () => { const s = selList(); return s.length === 1 ? s[0] : null; };
function center(it) { return [it.x + it.w / 2, it.y + it.h / 2]; }
function toLocal(it, u, v) { const [cx, cy] = center(it); const r = -LT.rad(it.rot || 0), c = Math.cos(r), s = Math.sin(r); const dx = u - cx, dy = v - cy; return [dx * c - dy * s + it.w / 2, dx * s + dy * c + it.h / 2]; }
function toPage(it, lx, ly) { const [cx, cy] = center(it); const r = LT.rad(it.rot || 0), c = Math.cos(r), s = Math.sin(r); const dx = lx - it.w / 2, dy = ly - it.h / 2; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; }
function corners(it) { return [[0, 0], [it.w, 0], [it.w, it.h], [0, it.h]].map(([a, b]) => toPage(it, a, b)); }
function bboxOf(list) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const it of list) for (const [x, y] of corners(it)) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return isFinite(b[0]) ? b : null;
}
function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; const L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
function hitItem(u, v, all = false) {
  const tol = 4 / E.z; const list = items();
  for (let i = list.length - 1; i >= 0; i--) {
    const it = list[i]; if (it.hidden || (it.locked && !all)) continue;
    const [lx, ly] = toLocal(it, u, v);
    if (POLY.has(it.type)) {
      const P = it.pts || []; for (let k = 1; k < P.length; k++) if (segDist([lx, ly], P[k - 1], P[k]) <= tol + (it.width || 0.3) / 2) return it;
      if (it.type === 'polygon' && P.length > 2) { if (segDist([lx, ly], P[P.length - 1], P[0]) <= tol) return it; if (it.fillOn && pip([lx, ly], P)) return it; }
      continue;
    }
    if (lx >= -tol && ly >= -tol && lx <= it.w + tol && ly <= it.h + tol) {
      // persegi / elips kosong tanpa isi: kena hanya di tepinya (item di bawahnya tetap bisa diklik)
      if ((it.type === 'rect' || it.type === 'ellipse') && !it.fillOn && !(it.bg && it.bg.on)) { const inner = lx > tol * 2 && ly > tol * 2 && lx < it.w - tol * 2 && ly < it.h - tol * 2; if (inner) continue; }
      return it;
    }
  }
  return null;
}
function pip(p, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
// pts polyline relatif terhadap item: hitung ulang kotak item dari titik-titiknya (titik tetap di posisi halaman)
function relocal(it) {
  const P = it.pts; if (!P || !P.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const nw = Math.max(x1 - x0, 0.01), nh = Math.max(y1 - y0, 0.01);
  const nc = toPage(it, x0 + nw / 2, y0 + nh / 2);
  it.pts = P.map(([x, y]) => [x - x0, y - y0]); it.w = nw; it.h = nh; it.x = nc[0] - nw / 2; it.y = nc[1] - nh / 2;
}
function setSize(it, w, h) {
  w = Math.max(0.5, w); h = Math.max(POLY.has(it.type) ? 0.01 : 0.5, h);
  if (POLY.has(it.type) && it.pts) { const sx = it.w > 0.011 ? w / it.w : 1, sy = it.h > 0.011 ? h / it.h : 1; it.pts = it.pts.map(([x, y]) => [x * sx, y * sy]); }
  it.w = w; it.h = h;
}

// ---------- undo ----------
function snapshot() { return JSON.stringify(E.L); }
function pushUndo() { E.undo.push(snapshot()); if (E.undo.length > 80) E.undo.shift(); E.redo.length = 0; S.dirty = true; }
function beginEdit() { if (!E.editOpen) { pushUndo(); E.editOpen = true; } }
function endEdit() { E.editOpen = false; }
function restoreFrom(json) { const o = JSON.parse(json); for (const k of Object.keys(E.L)) delete E.L[k]; Object.assign(E.L, o); E.sel = new Set([...E.sel].filter(id => byId(id))); E.cache.clear(); }
export function undo() { if (!E || !E.undo.length) return false; endEdit(); E.redo.push(snapshot()); restoreFrom(E.undo.pop()); refreshAll(); return true; }
export function redo() { if (!E || !E.redo.length) return false; endEdit(); E.undo.push(snapshot()); restoreFrom(E.redo.pop()); refreshAll(); return true; }

// ======================================================================
// gambar
// ======================================================================
let rafQ = false;
export function draw() { if (!E || rafQ) return; rafQ = true; requestAnimationFrame(() => { rafQ = false; if (E) drawNow(); }); }
export function drawNow() {
  const cv = E.cv, dpr = devicePixelRatio || 1; const r = cv.getBoundingClientRect();
  const W = Math.max(10, Math.round(r.width)), H = Math.max(10, Math.round(r.height));
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = E.ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = getComputedStyle(E.root).getPropertyValue('--ly-bg').trim() || '#1e2533'; c.fillRect(0, 0, W, H);
  const L = E.L;
  // bayangan & halaman
  const [px, py] = toS(0, 0); c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetY = 4; c.fillStyle = L.page.color || '#fff'; c.fillRect(px, py, L.page.w * E.z, L.page.h * E.z); c.restore();
  const g = new LT.CanvasG(c, E.z * dpr, E.ox * dpr, E.oy * dpr);
  g.clip(0, 0, L.page.w, L.page.h);
  // grid halaman
  if (L.grid && L.grid.show && L.grid.step > 0 && L.grid.step * E.z >= 4) {
    const st = L.grid.step; const P = []; for (let x = 0; x <= L.page.w + 1e-6; x += st) for (let y = 0; y <= L.page.h + 1e-6; y += st) P.push([x, y]);
    if (P.length < 60000) g.dots(P, 0.6 / E.z, '#94a3b8');
  }
  for (const it of L.items) if (!it.hidden) { try { LT.drawItem(g, it, L, { mapRaster: mapRaster }); } catch (err) { console.error(err); } }
  g.pop();
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // garis bantu (guides)
  c.save(); c.strokeStyle = '#d946ef'; c.lineWidth = 1; c.setLineDash([5, 4]);
  for (const x of (L.guideLines?.x || [])) { const sx = E.ox + x * E.z; c.beginPath(); c.moveTo(sx, 0); c.lineTo(sx, H); c.stroke(); }
  for (const y of (L.guideLines?.y || [])) { const sy = E.oy + y * E.z; c.beginPath(); c.moveTo(0, sy); c.lineTo(W, sy); c.stroke(); }
  c.restore();
  drawOverlay(c);
  drawRulers();
  updateStatus();
}
// isi peta di editor: raster tersimpan (cache) → geser / ubah ukuran item lain tetap cepat
function mapRaster(g, m) {
  const L = E.L; const ov = m.overview && L.items.find(x => x.id === m.overview.mapId);
  const key = JSON.stringify([m.center, m.scale, m.mapRot, m.w, m.h, m.layers, m.images, m.dtm, m.view, m.az, m.el, m.zex, m.cz, m.lineScale, m.pointScale, m.ctLabels, m.ptLabels, m.lblScale, m.grid, m.overview, m.bg, ov ? [ov.center, ov.scale, ov.w, ov.h, ov.mapRot] : 0, E.ver]);
  const dpr = devicePixelRatio || 1; let k = E.z * dpr * (E.fast ? 0.5 : 1);
  k = Math.min(k, 4096 / m.w, 4096 / m.h);
  let c = E.cache.get(m.id);
  const stale = !c || c.key !== key;
  if (stale || c.k === -1) {
    if (c && c.timer) clearTimeout(c.timer);
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(m.w * k)); cv.height = Math.max(1, Math.ceil(m.h * k));
    const g2 = new LT.CanvasG(cv.getContext('2d'), k);
    let gl = null; try { gl = LT.drawMapInner(g2, m, L, {}).gl; } catch (err) { console.error(err); }
    c = { key, k, cv, gl, timer: null }; E.cache.set(m.id, c);
  } else if (Math.abs(c.k - k) / k > 0.2 && !E.fast && !c.timer) {
    const cc = c; cc.timer = setTimeout(() => { cc.timer = null; if (!E || E.cache.get(m.id) !== cc) return; cc.k = -1; draw(); }, 160);
  }
  g.image(c.cv, c.cv.width, c.cv.height, [m.w / c.cv.width, 0, 0, m.h / c.cv.height, 0, 0]);
  LT.drawMapGridLabels(g, m, c.gl);
}
function drawOverlay(c) {
  const sl = selList();
  // kotak seleksi
  for (const it of sl) {
    const P = corners(it).map(p => toS(p[0], p[1]));
    c.save(); c.strokeStyle = it.locked ? '#f59e0b' : '#38bdf8'; c.lineWidth = 1; c.setLineDash(sl.length > 1 ? [4, 3] : []);
    c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke(); c.restore();
  }
  const one = single();
  if (one && !one.locked && E.tool === 'select') {
    for (const h of handles(one)) { c.fillStyle = h.rot ? '#38bdf8' : '#ffffff'; c.strokeStyle = '#0284c7'; c.lineWidth = 1.2; const [x, y] = h.s; c.beginPath(); if (h.rot) c.arc(x, y, 4.5, 0, Math.PI * 2); else c.rect(x - 4, y - 4, 8, 8); c.fill(); c.stroke(); }
    const top = toS(...toPage(one, one.w / 2, 0)), rh = handles(one).find(h => h.rot); if (rh) { c.strokeStyle = '#0284c7'; c.beginPath(); c.moveTo(top[0], top[1]); c.lineTo(rh.s[0], rh.s[1]); c.stroke(); }
  }
  // simpul (edit simpul)
  if (one && E.tool === 'nodes' && POLY.has(one.type)) {
    one.pts.forEach((p, i) => { const [x, y] = toS(...toPage(one, p[0], p[1])); c.fillStyle = i === E.activeNode ? '#f43f5e' : '#ffffff'; c.strokeStyle = '#e11d48'; c.lineWidth = 1.3; c.beginPath(); c.rect(x - 4, y - 4, 8, 8); c.fill(); c.stroke(); });
  }
  // hover
  if (E.hover && !E.sel.has(E.hover.id) && !E.drag) { const P = corners(E.hover).map(p => toS(p[0], p[1])); c.save(); c.strokeStyle = 'rgba(56,189,248,.55)'; c.setLineDash([3, 3]); c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.stroke(); c.restore(); }
  // smart guides
  if (E.guides.length) { c.save(); c.strokeStyle = '#f43f5e'; c.lineWidth = 1; c.setLineDash([2, 2]); for (const g of E.guides) { c.beginPath(); if (g.x !== undefined) { const sx = E.ox + g.x * E.z; c.moveTo(sx, 0); c.lineTo(sx, 9999); } else { const sy = E.oy + g.y * E.z; c.moveTo(0, sy); c.lineTo(9999, sy); } c.stroke(); } c.restore(); }
  // kotak seleksi tarik / kotak item baru
  const d = E.drag;
  if (d && (d.kind === 'band' || d.kind === 'add') && d.cur) {
    const [a, b] = [toS(...d.p0), toS(...d.cur)]; c.save(); c.strokeStyle = d.kind === 'add' ? '#22c55e' : '#38bdf8'; c.fillStyle = d.kind === 'add' ? 'rgba(34,197,94,.08)' : 'rgba(56,189,248,.08)'; c.setLineDash([4, 3]);
    c.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); c.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); c.restore();
    if (d.kind === 'add') { c.fillStyle = '#e2e8f0'; c.font = '11px Segoe UI'; c.fillText(`${fN(Math.abs(d.cur[0] - d.p0[0]), 1)} × ${fN(Math.abs(d.cur[1] - d.p0[1]), 1)} mm`, Math.max(a[0], b[0]) + 6, Math.max(a[1], b[1]) + 14); }
  }
  // polyline yang sedang digambar
  if (E.draft) {
    const P = [...E.draft.pts, ...(E.draft.cur ? [E.draft.cur] : [])].map(p => toS(p[0], p[1]));
    c.save(); c.strokeStyle = '#22c55e'; c.lineWidth = 1.5; c.beginPath(); P.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (E.draft.type === 'polygon' && P.length > 2) c.closePath(); c.stroke();
    c.fillStyle = '#22c55e'; for (const p of P) c.fillRect(p[0] - 3, p[1] - 3, 6, 6); c.restore();
  }
  // garis bantu yang sedang ditarik dari penggaris
  if (d && d.kind === 'guide' && d.val !== null) { c.save(); c.strokeStyle = '#d946ef'; c.lineWidth = 1; const s = d.axis === 'x' ? E.ox + d.val * E.z : E.oy + d.val * E.z; c.beginPath(); if (d.axis === 'x') { c.moveTo(s, 0); c.lineTo(s, 9999); } else { c.moveTo(0, s); c.lineTo(9999, s); } c.stroke(); c.restore(); }
}
function handles(it) {
  const L = [[0, 0, -1, -1], [it.w / 2, 0, 0, -1], [it.w, 0, 1, -1], [it.w, it.h / 2, 1, 0], [it.w, it.h, 1, 1], [it.w / 2, it.h, 0, 1], [0, it.h, -1, 1], [0, it.h / 2, -1, 0]];
  const thin = it.h * E.z < 10, narrow = it.w * E.z < 10;
  const out = L.filter(([, , hx, hy]) => !(thin && hy !== 0 && hx === 0) && !(narrow && hx !== 0 && hy === 0)).map(([lx, ly, hx, hy]) => ({ hx, hy, s: toS(...toPage(it, lx, ly)) }));
  if (!POLY.has(it.type) || it.h > 1) out.push({ rot: true, s: toS(...toPage(it, it.w / 2, -22 / E.z)) });
  return out;
}
function drawRulers() {
  const dpr = devicePixelRatio || 1;
  for (const [cv, horiz] of [[E.rh, true], [E.rv, false]]) {
    const r = cv.getBoundingClientRect(); const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(E.root); c.fillStyle = cs.getPropertyValue('--panel-2').trim() || '#16213a'; c.fillRect(0, 0, W, H); c.strokeStyle = cs.getPropertyValue('--muted').trim() || '#8a9bb8'; c.fillStyle = c.strokeStyle; c.font = '9px Segoe UI'; c.lineWidth = 1;
    const len = horiz ? W : H; const o = horiz ? E.ox : E.oy;   // penggaris sejajar dengan kanvas utama
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500]; const major = steps.find(s => s * E.z >= 50) || 1000; const minor = major / (major % 5 === 0 ? 5 : 2) ;
    const m0 = Math.floor(-o / E.z / major) * major, m1 = (len - o) / E.z;
    c.beginPath();
    for (let m = m0; m <= m1; m += minor) {
      const s = Math.round(o + m * E.z) + 0.5; const isM = Math.abs(m / major - Math.round(m / major)) < 1e-6; const tl = isM ? RULER : RULER * 0.35;
      if (horiz) { c.moveTo(s, RULER); c.lineTo(s, RULER - tl); } else { c.moveTo(RULER, s); c.lineTo(RULER - tl, s); }
      if (isM) { if (horiz) c.fillText(String(Math.round(m)), s + 2, 9); else { c.save(); c.translate(9, s - 2); c.rotate(-Math.PI / 2); c.fillText(String(Math.round(m)), 0, 0); c.restore(); } }
    }
    c.stroke();
    // penanda garis bantu & posisi kursor
    c.fillStyle = '#d946ef';
    for (const v of (E.L.guideLines?.[horiz ? 'x' : 'y'] || [])) { const s = o + v * E.z; c.beginPath(); if (horiz) { c.moveTo(s - 4, RULER); c.lineTo(s + 4, RULER); c.lineTo(s, RULER - 6); } else { c.moveTo(RULER, s - 4); c.lineTo(RULER, s + 4); c.lineTo(RULER - 6, s); } c.fill(); }
    if (E.mouse) { c.strokeStyle = '#38bdf8'; c.beginPath(); const s = o + E.mouse[horiz ? 0 : 1] * E.z + 0.5; if (horiz) { c.moveTo(s, 0); c.lineTo(s, RULER); } else { c.moveTo(0, s); c.lineTo(RULER, s); } c.stroke(); }
  }
}
function updateStatus() {
  const $ = (s) => E.root.querySelector(s);
  $('.s-pos').textContent = E.mouse ? `x: ${fN(E.mouse[0], 1)} mm   y: ${fN(E.mouse[1], 1)} mm` : '—';
  $('.s-zoom').textContent = `Zoom ${fN(E.z / (96 / 25.4) * 100, 0)}%`;
  const sl = selList(); const m = sl.find(i => i.type === 'map');
  $('.s-sel').textContent = sl.length ? `${sl.length} item dipilih${sl.length === 1 ? ' — ' + sl[0].name : ''}${m ? ` · skala 1:${fN(m.scale)}` : ''}` : `${E.L.items.length} item`;
  $('.s-hint').textContent = {
    select: 'Klik = pilih · Shift = tambah · seret = geser · pegangan = ubah ukuran / putar · Alt = tanpa snap',
    content: 'Seret di peta = geser isi · roda = ubah skala peta (Shift = halus)', pan: 'Seret = geser halaman · roda = zoom',
    nodes: 'Seret simpul = pindah · klik ganda di garis = tambah simpul · Delete = hapus simpul',
    polyline: 'Klik titik-titik · klik ganda / Enter = selesai · Backspace = mundur · Shift = 45°', polygon: 'Klik titik-titik · klik ganda / Enter = selesai', arrow: 'Klik titik-titik · klik ganda / Enter = selesai'
  }[E.tool] || 'Seret kotak di halaman untuk menempatkan item (klik = ukuran bawaan)';
}

// ======================================================================
// snap
// ======================================================================
function snapTargets(excl) {
  const L = E.L, xs = [0, L.page.w / 2, L.page.w], ys = [0, L.page.h / 2, L.page.h];
  for (const v of (L.guideLines?.x || [])) xs.push(v); for (const v of (L.guideLines?.y || [])) ys.push(v);
  if (L.guides !== false) for (const it of L.items) { if (excl.has(it.id) || it.hidden) continue; const b = bboxOf([it]); xs.push(b[0], (b[0] + b[2]) / 2, b[2]); ys.push(b[1], (b[1] + b[3]) / 2, b[3]); }
  return { xs, ys };
}
// geser kotak b (x0,y0,x1,y1) supaya tepi / tengahnya menempel; kembalikan [dx, dy] koreksi
function snapBox(b, excl, noSnap) {
  E.guides = []; if (noSnap) return [0, 0];
  const tol = 6 / E.z; const T = snapTargets(excl); let dx = 0, dy = 0;
  const g = E.L.grid;
  if (g && g.snap && g.step > 0) { dx = Math.round(b[0] / g.step) * g.step - b[0]; dy = Math.round(b[1] / g.step) * g.step - b[1]; }
  const best = (vals, cands) => { let bd = tol, r = null; for (const v of vals) for (const c of cands) { const d = c - v; if (Math.abs(d) < bd) { bd = Math.abs(d); r = { d, at: c }; } } return r; };
  const bx = best([b[0], (b[0] + b[2]) / 2, b[2]], T.xs), by = best([b[1], (b[1] + b[3]) / 2, b[3]], T.ys);
  if (bx) { dx = bx.d; E.guides.push({ x: bx.at }); } if (by) { dy = by.d; E.guides.push({ y: by.at }); }
  return [dx, dy];
}
function snapPoint(p, excl, noSnap) {
  E.guides = []; if (noSnap) return p;
  const tol = 6 / E.z; const T = snapTargets(excl); let [x, y] = p;
  const g = E.L.grid; if (g && g.snap && g.step > 0) { x = Math.round(x / g.step) * g.step; y = Math.round(y / g.step) * g.step; }
  let bx = tol, by = tol;
  for (const c of T.xs) if (Math.abs(c - p[0]) < bx) { bx = Math.abs(c - p[0]); x = c; }
  for (const c of T.ys) if (Math.abs(c - p[1]) < by) { by = Math.abs(c - p[1]); y = c; }
  if (bx < tol) E.guides.push({ x }); if (by < tol) E.guides.push({ y });
  return [x, y];
}

// ======================================================================
// interaksi mouse
// ======================================================================
function bindUI() {
  const root = E.root, cv = E.cv;
  root.querySelector('.ly-top').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) action(b.dataset.a, b); });
  root.querySelector('.ly-lbar').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) action(b.dataset.a, b); });
  root.querySelector('.ly-tools').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) setTool(b.dataset.t); });
  root.querySelector('.ly-pick').addEventListener('change', (e) => { const L = layouts()[+e.target.value]; if (L) switchLayout(L); });
  root.querySelector('.ly-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; E.tab = b.dataset.tab; root.querySelectorAll('.ly-tabs button').forEach(x => x.classList.toggle('on', x === b)); refreshProps(); });
  bindList(); bindProps();
  cv.addEventListener('mousedown', onDown);
  cv.addEventListener('dblclick', onDbl);
  cv.addEventListener('wheel', onWheel, { passive: false });
  cv.addEventListener('contextmenu', onContext);
  cv.addEventListener('mouseleave', () => { if (!E.drag) { E.mouse = null; E.hover = null; draw(); } });
  E.rh.addEventListener('mousedown', (e) => rulerDown(e, true)); E.rv.addEventListener('mousedown', (e) => rulerDown(e, false));
  E.onMove = (e) => onMove(e); E.onUp = (e) => onUp(e);
  addEventListener('mousemove', E.onMove); addEventListener('mouseup', E.onUp);
  E.onKey = (e) => onKey(e); E.onKeyUp = (e) => { if (e.code === 'Space' && E) { E.space = false; cursor(); } };
  addEventListener('keydown', E.onKey, true); addEventListener('keyup', E.onKeyUp, true);
  E.onResize = () => draw(); addEventListener('resize', E.onResize);
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => draw()); ro.observe(E.wrap); E.offs.push(() => ro.disconnect()); }
}
export function setTool(t) {
  if (!E) return; if (E.draft && t !== E.tool) finishDraft();
  E.tool = t; E.activeNode = -1; E.root.querySelectorAll('.ly-tools [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t)); cursor(); draw();
}
function cursor() { E.cv.style.cursor = E.space || E.tool === 'pan' ? 'grab' : E.tool === 'content' ? 'move' : ADD_TOOLS.includes(E.tool) || DRAW_TOOLS.includes(E.tool) ? 'crosshair' : 'default'; }
function handleAt(sx, sy) { const one = single(); if (!one || one.locked || E.tool !== 'select') return null; return handles(one).find(h => Math.abs(h.s[0] - sx) <= 6 && Math.abs(h.s[1] - sy) <= 6) || null; }
function onDown(e) {
  if (!E) return; E.root.focus({ preventScroll: true }); closeContextMenu(); hideInline();
  const [sx, sy] = canvasXY(e); const p = toP(sx, sy);
  if (e.button === 1 || (e.button === 0 && (E.space || E.tool === 'pan'))) { e.preventDefault(); E.drag = { kind: 'pan', s0: [sx, sy], o0: [E.ox, E.oy] }; E.cv.style.cursor = 'grabbing'; return; }
  if (e.button !== 0) return;
  const noSnap = e.altKey;
  if (DRAW_TOOLS.includes(E.tool)) {
    let q = snapPoint(p, new Set(), noSnap);
    if (!E.draft) E.draft = { type: E.tool, pts: [] };
    if (e.shiftKey && E.draft.pts.length) q = ortho(E.draft.pts[E.draft.pts.length - 1], q);
    E.draft.pts.push(q); draw(); return;
  }
  if (ADD_TOOLS.includes(E.tool)) { const q = snapPoint(p, new Set(), noSnap); E.drag = { kind: 'add', p0: q, cur: q, type: E.tool }; return; }
  if (E.tool === 'content') {
    const m = hitMapAt(p); if (!m) return;
    if (!E.sel.has(m.id)) { E.sel = new Set([m.id]); refreshList(); refreshProps(); }
    pushUndo(); if (LT.is3D(m)) LT.ensureZ(m); E.drag = { kind: 'content', m, s0: [sx, sy], c0: m.center.slice(), cz0: m.cz }; E.fast = true; return;
  }
  if (E.tool === 'nodes') {
    const one = single();
    if (one && POLY.has(one.type)) {
      const i = one.pts.findIndex(q => { const s = toS(...toPage(one, q[0], q[1])); return Math.abs(s[0] - sx) <= 6 && Math.abs(s[1] - sy) <= 6; });
      if (i >= 0) { E.activeNode = i; pushUndo(); E.drag = { kind: 'node', it: one, i }; draw(); return; }
    }
    const it = hitItem(...p); E.sel = new Set(it && POLY.has(it.type) ? [it.id] : []); E.activeNode = -1; refreshList(); refreshProps(); draw(); return;
  }
  // alat pilih
  const h = handleAt(sx, sy);
  if (h) {
    const it = single(); pushUndo();
    if (h.rot) E.drag = { kind: 'rot', it, c: center(it), r0: it.rot || 0 };
    else E.drag = { kind: 'resize', it, h, o: { x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0, pts: it.pts ? clone(it.pts) : null } };
    return;
  }
  const it = hitItem(...p);
  if (it) {
    if (e.shiftKey || e.ctrlKey) { if (E.sel.has(it.id)) E.sel.delete(it.id); else E.sel.add(it.id); refreshList(); refreshProps(); draw(); return; }
    if (!E.sel.has(it.id)) { E.sel = new Set([it.id]); refreshList(); refreshProps(); }
    const list = selList().filter(i => !i.locked);
    E.drag = { kind: 'move', p0: p, list, o: list.map(i => ({ x: i.x, y: i.y })), b0: bboxOf(list), moved: false };
    draw(); return;
  }
  if (!e.shiftKey) E.sel.clear();
  E.drag = { kind: 'band', p0: p, cur: p, add: e.shiftKey }; refreshList(); refreshProps(); draw();
}
function ortho(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const L = Math.hypot(dx, dy); return [a[0] + L * Math.cos(ang), a[1] + L * Math.sin(ang)]; }
function hitMapAt(p) { for (let i = items().length - 1; i >= 0; i--) { const it = items()[i]; if (it.type !== 'map' || it.hidden || it.locked) continue; const [lx, ly] = toLocal(it, ...p); if (lx >= 0 && ly >= 0 && lx <= it.w && ly <= it.h) return it; } return null; }
function onMove(e) {
  if (!E) return;
  const [sx, sy] = canvasXY(e); const p = toP(sx, sy); E.mouse = p;
  const d = E.drag; const noSnap = e.altKey;
  if (!d) {
    if (E.draft) { let q = snapPoint(p, new Set(), noSnap); if (e.shiftKey && E.draft.pts.length) q = ortho(E.draft.pts[E.draft.pts.length - 1], q); E.draft.cur = q; }
    else if (e.target === E.cv) {
      const h = handleAt(sx, sy);
      if (h) E.cv.style.cursor = h.rot ? 'crosshair' : (h.hx * h.hy > 0 ? 'nwse-resize' : h.hx * h.hy < 0 ? 'nesw-resize' : h.hx ? 'ew-resize' : 'ns-resize');
      else { cursor(); if (E.tool === 'select') { const it = hitItem(...p); E.hover = it; if (it && !it.locked) E.cv.style.cursor = 'move'; } }
    }
    draw(); return;
  }
  if (d.kind === 'pan') { E.ox = d.o0[0] + sx - d.s0[0]; E.oy = d.o0[1] + sy - d.s0[1]; draw(); return; }
  if (d.kind === 'guide') { const r = E.cv.getBoundingClientRect(); const inside = e.clientX >= r.left && e.clientY >= r.top; d.val = inside ? (d.axis === 'x' ? p[0] : p[1]) : null; if (d.val !== null && !noSnap) d.val = Math.round(d.val * 2) / 2; draw(); return; }
  if (d.kind === 'band' || d.kind === 'add') { d.cur = d.kind === 'add' ? snapPoint(p, new Set(), noSnap) : p; if (d.kind === 'add' && e.shiftKey) { const s = Math.max(Math.abs(d.cur[0] - d.p0[0]), Math.abs(d.cur[1] - d.p0[1])); d.cur = [d.p0[0] + Math.sign(d.cur[0] - d.p0[0] || 1) * s, d.p0[1] + Math.sign(d.cur[1] - d.p0[1] || 1) * s]; } draw(); return; }
  if (d.kind === 'move') {
    let dx = p[0] - d.p0[0], dy = p[1] - d.p0[1];
    if (!d.moved && Math.hypot(dx, dy) * E.z < 3) return;
    if (!d.moved) { pushUndo(); d.moved = true; }
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    if (d.b0) { const [cx, cy] = snapBox([d.b0[0] + dx, d.b0[1] + dy, d.b0[2] + dx, d.b0[3] + dy], new Set(d.list.map(i => i.id)), noSnap); dx += cx; dy += cy; }
    d.list.forEach((it, i) => { it.x = d.o[i].x + dx; it.y = d.o[i].y + dy; });
    liveGeom(); draw(); return;
  }
  if (d.kind === 'resize') { doResize(d, p, e.shiftKey, noSnap); liveGeom(); draw(); return; }
  if (d.kind === 'rot') { let a = Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) * 180 / Math.PI + 90; if (e.shiftKey) a = Math.round(a / 15) * 15; a = ((a % 360) + 540) % 360 - 180; d.it.rot = +a.toFixed(2); liveGeom(); draw(); return; }
  if (d.kind === 'content' && LT.is3D(d.m)) {
    const m = d.m; const a = toLocal(m, ...toP(...d.s0)), b = toLocal(m, ...p);
    const w = LT.proj3({ ...m, center: d.c0, cz: d.cz0 }).pan(b[0] - a[0], b[1] - a[1]);
    m.center = [d.c0[0] + w[0], d.c0[1] + w[1]]; m.cz = d.cz0 + w[2]; draw(); return;
  }
  if (d.kind === 'content') {
    const m = d.m; const T = LT.mapTr({ ...m, center: d.c0 });
    const a = toLocal(m, ...toP(...d.s0)), b = toLocal(m, ...p);
    const wa = T.from(a[0], a[1]), wb = T.from(b[0], b[1]);
    m.center = [d.c0[0] - (wb[0] - wa[0]), d.c0[1] - (wb[1] - wa[1])]; draw(); return;
  }
  if (d.kind === 'node') { const q = snapPoint(p, new Set([d.it.id]), noSnap); d.it.pts[d.i] = toLocal(d.it, ...q); draw(); return; }
}
function doResize(d, p, keep, noSnap) {
  const it = d.it, o = d.o, h = d.h;
  const tmp = { ...o }; const lp = toLocal(tmp, ...p);
  let x0 = h.hx === -1 ? lp[0] : 0, x1 = h.hx === 1 ? lp[0] : o.w, y0 = h.hy === -1 ? lp[1] : 0, y1 = h.hy === 1 ? lp[1] : o.h;
  if (!o.rot && !noSnap) {   // snap tepi yang digeser
    const pg = (lx, ly) => [o.x + lx, o.y + ly];
    const q = snapPoint(pg(h.hx === -1 ? x0 : x1, h.hy === -1 ? y0 : y1), new Set([it.id]), false);
    if (h.hx === -1) x0 = q[0] - o.x; if (h.hx === 1) x1 = q[0] - o.x; if (h.hy === -1) y0 = q[1] - o.y; if (h.hy === 1) y1 = q[1] - o.y;
    E.guides = E.guides.filter(g => (g.x !== undefined && h.hx) || (g.y !== undefined && h.hy));
  } else E.guides = [];
  if (keep && h.hx && h.hy && o.w > 0 && o.h > 0) {   // Shift: pertahankan rasio
    const r = o.w / o.h; let w = Math.abs(x1 - x0), hh = Math.abs(y1 - y0);
    if (w / r > hh) hh = w / r; else w = hh * r;
    if (h.hx === -1) x0 = x1 - w * Math.sign(x1 - x0 || 1); else x1 = x0 + w * Math.sign(x1 - x0 || 1);
    if (h.hy === -1) y0 = y1 - hh * Math.sign(y1 - y0 || 1); else y1 = y0 + hh * Math.sign(y1 - y0 || 1);
  }
  const nx0 = Math.min(x0, x1), nx1 = Math.max(x0, x1), ny0 = Math.min(y0, y1), ny1 = Math.max(y0, y1);
  const minH = POLY.has(it.type) ? 0.01 : 0.5;
  const nw = Math.max(0.5, nx1 - nx0), nh = Math.max(minH, ny1 - ny0);
  const c = toPage(tmp, nx0 + nw / 2, ny0 + nh / 2);
  if (POLY.has(it.type) && o.pts) { const sx = o.w > 0.011 ? nw / o.w : 1, sy = o.h > 0.011 ? nh / o.h : 1; const fx = x1 < x0, fy = y1 < y0; it.pts = o.pts.map(([x, y]) => [fx ? nw - x * sx : x * sx, fy ? nh - y * sy : y * sy]); }
  it.w = nw; it.h = nh; it.x = c[0] - nw / 2; it.y = c[1] - nh / 2;
}
function onUp(e) {
  if (!E) return; const d = E.drag; if (!d) return; E.drag = null; E.guides = [];
  if (d.kind === 'pan') { cursor(); return; }
  if (d.kind === 'guide') {
    if (d.val !== null && d.val >= -50) { pushUndo(); const G = E.L.guideLines || (E.L.guideLines = { x: [], y: [] }); if (d.idx >= 0) G[d.axis][d.idx] = d.val; else G[d.axis].push(d.val); }
    else if (d.idx >= 0) { pushUndo(); E.L.guideLines[d.axis].splice(d.idx, 1); }
    draw(); return;
  }
  if (d.kind === 'band') {
    const [a, b] = [d.p0, d.cur]; const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if ((x1 - x0) * E.z > 3 || (y1 - y0) * E.z > 3) {
      const crossing = b[0] < a[0];   // kanan→kiri: tersentuh (seperti CAD), kiri→kanan: harus di dalam
      for (const it of items()) { if (it.hidden || it.locked) continue; const bb = bboxOf([it]); const inside = bb[0] >= x0 && bb[2] <= x1 && bb[1] >= y0 && bb[3] <= y1; const touch = bb[2] >= x0 && bb[0] <= x1 && bb[3] >= y0 && bb[1] <= y1; if (crossing ? touch : inside) E.sel.add(it.id); }
    }
    refreshList(); refreshProps(); draw(); return;
  }
  if (d.kind === 'add') {
    const [a, b] = [d.p0, d.cur]; let x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
    const def = LT.makeItem(d.type);
    if (w < 2 || h < 2) { w = def.w; h = def.h; }
    addItem(d.type, { x, y, w, h }); setTool('select'); return;
  }
  if (d.kind === 'content') { E.fast = false; E.cache.delete(d.m.id); refreshProps(); draw(); return; }
  if (d.kind === 'node') { relocal(d.it); refreshProps(); draw(); return; }
  if (d.kind === 'move' || d.kind === 'resize' || d.kind === 'rot') { refreshProps(); draw(); }
}
// penggaris atas: tarik = garis bantu horizontal; penanda segitiga (garis bantu vertikal) bisa ditarik untuk memindah / dihapus.
// penggaris kiri: sebaliknya.
function rulerDown(e, top) {
  if (!E || e.button !== 0) return; e.preventDefault();
  const r = E.cv.getBoundingClientRect(); const p = toP(e.clientX - r.left, e.clientY - r.top);
  const G = E.L.guideLines || { x: [], y: [] }; const own = top ? 'x' : 'y'; const v = top ? p[0] : p[1];
  const idx = (G[own] || []).findIndex(g => Math.abs(g - v) * E.z <= 5);
  E.drag = idx >= 0 ? { kind: 'guide', axis: own, idx, val: G[own][idx] } : { kind: 'guide', axis: top ? 'y' : 'x', idx: -1, val: null };
}
function onDbl(e) {
  if (!E) return; const [sx, sy] = canvasXY(e); const p = toP(sx, sy);
  if (E.draft) { finishDraft(); return; }
  if (E.tool === 'nodes') {
    const one = single(); if (!one || !POLY.has(one.type)) return;
    const lp = toLocal(one, ...p); const P = one.pts; let best = -1, bd = 6 / E.z;
    const n = one.type === 'polygon' ? P.length : P.length - 1;
    for (let i = 0; i < n; i++) { const d = segDist(lp, P[i], P[(i + 1) % P.length]); if (d < bd) { bd = d; best = i; } }
    if (best >= 0) { pushUndo(); P.splice(best + 1, 0, lp); E.activeNode = best + 1; relocal(one); draw(); }
    return;
  }
  const it = hitItem(...p);
  if (!it) return;
  if (POLY.has(it.type)) { E.sel = new Set([it.id]); setTool('nodes'); refreshProps(); return; }
  if (it.type === 'label') { E.sel = new Set([it.id]); refreshList(); setTab('item'); setTimeout(() => { const ta = E.props.querySelector('textarea[data-p="text"]'); if (ta) { ta.focus(); ta.select(); } }, 30); return; }
  if (it.type === 'map') { E.sel = new Set([it.id]); refreshList(); refreshProps(); setTool('content'); }
}
function onWheel(e) {
  if (!E) return; e.preventDefault();
  const [sx, sy] = canvasXY(e); const p = toP(sx, sy);
  if (E.tool === 'content') {
    const m = hitMapAt(p);
    if (m) {
      beginEdit(); const f = Math.pow(e.shiftKey ? 1.05 : 1.25, e.deltaY > 0 ? 1 : -1);
      if (LT.is3D(m)) { m.scale = Math.max(1, Math.round(m.scale * f)); clearTimeout(E.wheelT); E.wheelT = setTimeout(() => { endEdit(); refreshProps(); }, 400); draw(); updateStatus(); return; }
      const lp = toLocal(m, ...p); const T0 = LT.mapTr(m); const w0 = T0.from(lp[0], lp[1]);
      m.scale = Math.max(1, Math.round(m.scale * f)); const T1 = LT.mapTr(m); const w1 = T1.from(lp[0], lp[1]);
      m.center = [m.center[0] + w0[0] - w1[0], m.center[1] + w0[1] - w1[1]];
      clearTimeout(E.wheelT); E.wheelT = setTimeout(() => { endEdit(); refreshProps(); }, 400); draw(); updateStatus(); return;
    }
  }
  zoomAt(Math.pow(1.15, e.deltaY > 0 ? -1 : 1), sx, sy);
}
function onContext(e) {
  e.preventDefault(); if (!E) return;
  if (E.draft) { finishDraft(); return; }
  const [sx, sy] = canvasXY(e); const p = toP(sx, sy); const it = hitItem(...p, true);
  if (it && !E.sel.has(it.id)) { E.sel = new Set([it.id]); refreshList(); refreshProps(); draw(); }
  const has = E.sel.size > 0;
  const m = [];
  if (has) m.push({ label: 'Salin', key: 'Ctrl+C', fn: () => action('copy') }, { label: 'Potong', key: 'Ctrl+X', fn: () => action('cut') });
  m.push({ label: 'Tempel', key: 'Ctrl+V', fn: () => action('paste') });
  if (has) m.push({ label: 'Gandakan', key: 'Ctrl+D', fn: () => action('dup') }, '-', { label: 'Naikkan', key: 'Ctrl+]', fn: () => action('raise') }, { label: 'Turunkan', key: 'Ctrl+[', fn: () => action('lower') }, { label: 'Paling atas', key: 'Ctrl+Shift+]', fn: () => action('top') }, { label: 'Paling bawah', key: 'Ctrl+Shift+[', fn: () => action('bottom') }, '-',
    { label: 'Kunci / buka kunci', key: 'Ctrl+L', fn: () => action('lockSel') }, { label: 'Sembunyikan', fn: () => action('hideSel') });
  if (it && it.type === 'map') m.push('-', { label: 'Sesuaikan peta ke seluruh data', fn: () => mapFit(it) }, { label: 'Ambil pusat dari tampilan peta utama', fn: () => mapFromView(it) });
  if (has) m.push('-', { label: 'Hapus', key: 'Delete', fn: () => action('del'), danger: true });
  m.push('-', { label: 'Pilih semua', key: 'Ctrl+A', fn: () => action('selAll') }, { label: 'Zoom halaman penuh', key: 'Ctrl+0', fn: fitPage });
  contextMenu(e.clientX, e.clientY, m);
}
function finishDraft() {
  const d = E.draft; E.draft = null; if (!d) return;
  const P = []; for (const q of d.pts) if (!P.length || Math.hypot(q[0] - P[P.length - 1][0], q[1] - P[P.length - 1][1]) > 0.05) P.push(q);
  if (P.length < (d.type === 'polygon' ? 3 : 2)) { draw(); return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  addItem(d.type, { x: x0, y: y0, w: Math.max(x1 - x0, 0.01), h: Math.max(y1 - y0, 0.01), pts: P.map(([x, y]) => [x - x0, y - y0]) });
  setTool('select');
}
export function addItem(type, o = {}) {
  pushUndo();
  const L = E.L; const maps = L.items.filter(i => i.type === 'map');
  const selMap = selList().find(i => i.type === 'map') || maps[0];
  const it = LT.makeItem(type, o);
  if (['north', 'scalebar', 'legend'].includes(type) && selMap) it.mapId = selMap.id;
  if (type === 'map') {
    const vc = VIEW_CENTER ? VIEW_CENTER() : null;
    LT.ensureMapCenter(it);
    if (vc && isFinite(vc[0]) && !maps.length) it.center = [vc[0], vc[1]];
    it.name = `Peta ${maps.length + 1}`;
  }
  if (type === 'label') { it.name = 'Label ' + (L.items.filter(i => i.type === 'label').length + 1); }
  L.items.push(it); E.sel = new Set([it.id]); refreshList(); refreshProps(); draw();
  return it;
}

// ======================================================================
// keyboard & aksi
// ======================================================================
const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
function onKey(e) {
  if (!E || !E.active) return;   // jendela peta sedang dipakai → pintasan milik aplikasi utama
  if (document.querySelector('.modal-back') || document.querySelector('.ctxmenu')) return;   // dialog / menu di atas editor
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (typing(e.target)) { if (k === 'Escape') { e.target.blur(); e.preventDefault(); } e.stopPropagation(); return; }
  e.stopPropagation();   // editor menahan semua pintasan aplikasi utama
  const done = () => e.preventDefault();
  if (k === ' ') { E.space = true; cursor(); return done(); }
  if (ctrl) {
    const K = k.toLowerCase();
    if (K === 'z' && !e.shiftKey) { undo(); return done(); }
    if (K === 'y' || (K === 'z' && e.shiftKey)) { redo(); return done(); }
    const map = { c: 'copy', x: 'cut', v: 'paste', d: 'dup', a: 'selAll', l: 'lockSel', s: 'save', e: 'pdf', '0': 'fit', '1': 'z100', ']': e.shiftKey ? 'top' : 'raise', '[': e.shiftKey ? 'bottom' : 'lower', '}': 'top', '{': 'bottom', '=': 'zin', '+': 'zin', '-': 'zout' };
    if (map[K]) { action(map[K]); return done(); }
    return;
  }
  if (k === 'Escape') { if (E.draft) { E.draft = null; draw(); } else if (E.drag) { E.drag = null; draw(); } else if (E.tool !== 'select') setTool('select'); else if (E.sel.size) { E.sel.clear(); refreshList(); refreshProps(); draw(); } else action('close'); return done(); }
  if (k === 'Enter' && E.draft) { finishDraft(); return done(); }
  if (k === 'Backspace' && E.draft) { E.draft.pts.pop(); if (!E.draft.pts.length) E.draft = null; draw(); return done(); }
  if (k === 'Delete' || k === 'Backspace') {
    const one = single();
    if (E.tool === 'nodes' && one && POLY.has(one.type) && E.activeNode >= 0 && one.pts.length > (one.type === 'polygon' ? 3 : 2)) { pushUndo(); one.pts.splice(E.activeNode, 1); E.activeNode = -1; relocal(one); draw(); return done(); }
    action('del'); return done();
  }
  if (k.startsWith('Arrow')) {
    const st = e.shiftKey ? 10 : e.altKey ? 0.1 : 1; const dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0;
    const list = selList().filter(i => !i.locked); if (!list.length) return done();
    beginEdit(); list.forEach(i => { i.x += dx; i.y += dy; }); clearTimeout(E.nudgeT); E.nudgeT = setTimeout(endEdit, 600); liveGeom(); draw(); return done();
  }
  if (!e.altKey && k.length === 1) { const t = TOOLS.find(x => x !== '-' && x[2] === k.toUpperCase()); if (t) { setTool(t[0]); return done(); } }
}
let CLIP = null;
export async function action(a, btn) {
  if (!E) return;
  const L = E.L; const sl = selList();
  switch (a) {
    case 'close': endEdit(); closeEditor(); return;
    case 'undo': return undo();
    case 'redo': return redo();
    case 'fit': return fitPage();
    case 'z100': { const r = E.cv.getBoundingClientRect(); return zoomAt((96 / 25.4) / E.z, r.width / 2, r.height / 2); }
    case 'zin': case 'zout': { const r = E.cv.getBoundingClientRect(); return zoomAt(a === 'zin' ? 1.25 : 0.8, r.width / 2, r.height / 2); }
    case 'save': S.dirty = true; toast('Tata letak tersimpan di proyek — simpan proyek (Ctrl+S di jendela utama) untuk menulis ke file', 'ok'); return;
    case 'selAll': E.sel = new Set(items().filter(i => !i.hidden && !i.locked).map(i => i.id)); refreshList(); refreshProps(); draw(); return;
    case 'del': { const del = sl.filter(i => !i.locked); if (!del.length) return; pushUndo(); const ids = new Set(del.map(i => i.id)); L.items = L.items.filter(i => !ids.has(i.id)); for (const it of L.items) { if (ids.has(it.mapId)) it.mapId = null; if (it.overview && ids.has(it.overview.mapId)) it.overview = null; } E.sel.clear(); refreshAll(); return; }
    case 'copy': case 'cut': if (!sl.length) return; CLIP = clone(sl); if (a === 'cut') action('del'); else toast(`${sl.length} item disalin`); return;
    case 'paste': case 'dup': {
      const src = a === 'dup' ? clone(sl) : CLIP ? clone(CLIP) : null; if (!src || !src.length) return;
      pushUndo(); const idm = new Map(); const out = src.map(it => { const n = { ...it, id: LT.uid(), x: it.x + 5, y: it.y + 5, locked: false, name: it.name + (a === 'dup' ? ' salinan' : '') }; idm.set(it.id, n.id); return n; });
      for (const it of out) { if (it.mapId && idm.has(it.mapId)) it.mapId = idm.get(it.mapId); else if (it.mapId && !byId(it.mapId)) it.mapId = L.items.find(i => i.type === 'map')?.id || null; }
      L.items.push(...out); E.sel = new Set(out.map(i => i.id)); if (CLIP && a === 'paste') CLIP = out.map(i => ({ ...clone(i) })); refreshAll(); return;
    }
    case 'raise': case 'lower': case 'top': case 'bottom': {
      if (!sl.length) return; pushUndo(); const arr = L.items; const ids = new Set(sl.map(i => i.id));
      if (a === 'top') { L.items = arr.filter(i => !ids.has(i.id)).concat(arr.filter(i => ids.has(i.id))); }
      else if (a === 'bottom') { L.items = arr.filter(i => ids.has(i.id)).concat(arr.filter(i => !ids.has(i.id))); }
      else if (a === 'raise') { for (let i = arr.length - 2; i >= 0; i--) if (ids.has(arr[i].id) && !ids.has(arr[i + 1].id)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]; }
      else { for (let i = 1; i < arr.length; i++) if (ids.has(arr[i].id) && !ids.has(arr[i - 1].id)) [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]; }
      refreshList(); draw(); return;
    }
    case 'lockSel': { if (!sl.length) return; pushUndo(); const on = !sl.every(i => i.locked); sl.forEach(i => { i.locked = on; }); refreshList(); refreshProps(); draw(); return; }
    case 'hideSel': { if (!sl.length) return; pushUndo(); sl.forEach(i => { i.hidden = true; }); E.sel.clear(); refreshAll(); return; }
    case 'al-l': case 'al-c': case 'al-r': case 'al-t': case 'al-m': case 'al-b': {
      const list = sl.filter(i => !i.locked); if (!list.length) return; pushUndo();
      const ref = list.length > 1 ? bboxOf(list) : [0, 0, L.page.w, L.page.h];
      for (const it of list) { const b = bboxOf([it]); let dx = 0, dy = 0; if (a === 'al-l') dx = ref[0] - b[0]; if (a === 'al-r') dx = ref[2] - b[2]; if (a === 'al-c') dx = (ref[0] + ref[2]) / 2 - (b[0] + b[2]) / 2; if (a === 'al-t') dy = ref[1] - b[1]; if (a === 'al-b') dy = ref[3] - b[3]; if (a === 'al-m') dy = (ref[1] + ref[3]) / 2 - (b[1] + b[3]) / 2; it.x += dx; it.y += dy; }
      refreshProps(); draw(); return;
    }
    case 'dist-h': case 'dist-v': {
      const list = sl.filter(i => !i.locked); if (list.length < 3) { toast('Pilih minimal 3 item untuk disebar merata', 'warn'); return; } pushUndo();
      const ax = a === 'dist-h' ? 0 : 1; const bs = list.map(it => ({ it, b: bboxOf([it]) })).sort((p, q) => p.b[ax] - q.b[ax]);
      const tot = bs[bs.length - 1].b[ax + 2] - bs[0].b[ax]; const used = bs.reduce((s, x) => s + x.b[ax + 2] - x.b[ax], 0); const gap = (tot - used) / (bs.length - 1);
      let cur = bs[0].b[ax]; for (const x of bs) { const d = cur - x.b[ax]; if (ax) x.it.y += d; else x.it.x += d; cur += x.b[ax + 2] - x.b[ax] + gap; }
      refreshProps(); draw(); return;
    }
    case 'menu-new': {
      const r = btn.getBoundingClientRect();
      contextMenu(r.left, r.bottom + 4, [{ h: 'Tata letak baru' }, { label: 'Standar A3 (peta + panel judul, legenda, tanda tangan)', fn: () => switchLayout(createLayout('A3')) }, { label: 'Standar A4', fn: () => switchLayout(createLayout('A4')) }, { label: 'Kosong', fn: () => switchLayout(createLayout('blank')) }, '-', { label: 'Gandakan tata letak ini', fn: () => { const c = clone(L); c.name = L.name + ' salinan'; c.items.forEach(it => { it.id = LT.uid(); }); relinkIds(L, c); switchLayout(addLayout(c)); } }]);
      return;
    }
    case 'mgr': { closeEditor(); return openLayoutManager(); }
    case 'tpl-open': { const N = await importTemplate(); if (N) switchLayout(N); return; }
    case 'tpl-save': return saveTemplate(L);
    case 'pdf': return exportPDF(L);
    case 'png': return exportPNG(L);
    case 'svg': return exportSVG(L);
  }
}
function setTab(t) { E.tab = t; E.root.querySelectorAll('.ly-tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === t)); refreshProps(); }

// ======================================================================
// panel Item
// ======================================================================
function refreshPick() {
  const sel = E.root.querySelector('.ly-pick'); const list = layouts();
  sel.innerHTML = list.map((l, i) => `<option value="${i}" ${l === E.L ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
}
const TYPE_IC = { map: 'map', label: 'label', picture: 'picture', north: 'north', scalebar: 'scalebar', legend: 'legend', table: 'table', roadgrade: 'legend', rect: 'rect', ellipse: 'ellipse', line: 'polyline', polyline: 'polyline', polygon: 'polygon', arrow: 'arrow' };
function refreshList() {
  if (!E) return;
  const arr = items().slice().reverse();   // atas daftar = item paling atas (seperti QGIS)
  E.list.innerHTML = arr.map(it => `<div class="ly-row ${E.sel.has(it.id) ? 'sel' : ''} ${it.hidden ? 'hid' : ''}" data-id="${it.id}" draggable="true">
    <button class="lr-v" title="Tampil / sembunyikan">${it.hidden ? ICONS.eyeoff : ICONS.eye}</button><button class="lr-l ${it.locked ? 'on' : ''}" title="Kunci">${it.locked ? ICONS.lock : ICONS.unlock}</button>
    <span class="lr-t">${ICONS[TYPE_IC[it.type]] || ''}</span><span class="lr-n">${esc(it.name)}</span></div>`).join('') || '<div class="muted" style="padding:8px">Belum ada item — pilih alat di kiri lalu seret kotak di halaman.</div>';
  E.root.querySelector('.ly-cnt').textContent = `(${items().length})`;
  updateStatus();
}
function bindList() {
  const el = E.list;
  el.addEventListener('click', (e) => {
    const row = e.target.closest('.ly-row'); if (!row) return; const it = byId(row.dataset.id); if (!it) return;
    if (e.target.closest('.lr-v')) { pushUndo(); it.hidden = !it.hidden; if (it.hidden) E.sel.delete(it.id); refreshList(); draw(); return; }
    if (e.target.closest('.lr-l')) { pushUndo(); it.locked = !it.locked; refreshList(); draw(); return; }
    if (e.shiftKey || e.ctrlKey) { if (E.sel.has(it.id)) E.sel.delete(it.id); else E.sel.add(it.id); } else E.sel = new Set([it.id]);
    refreshList(); refreshProps(); draw();
  });
  el.addEventListener('dblclick', (e) => {
    const row = e.target.closest('.ly-row'); if (!row || e.target.closest('button')) return; const it = byId(row.dataset.id); if (!it) return;
    const n = row.querySelector('.lr-n'); const inp = document.createElement('input'); inp.className = 'lr-edit'; inp.value = it.name; n.replaceWith(inp); inp.focus(); inp.select();
    const fin = (ok) => { if (ok && inp.value.trim() && inp.value.trim() !== it.name) { pushUndo(); it.name = inp.value.trim(); } refreshList(); refreshProps(); };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); ev.stopPropagation(); });
    inp.addEventListener('blur', () => fin(true));
  });
  // seret untuk mengubah urutan
  let dragId = null;
  el.addEventListener('dragstart', (e) => { const row = e.target.closest('.ly-row'); dragId = row?.dataset.id; e.dataTransfer.effectAllowed = 'move'; });
  el.addEventListener('dragover', (e) => { if (dragId) { e.preventDefault(); el.querySelectorAll('.ly-row').forEach(r => r.classList.remove('dropb', 'dropa')); const row = e.target.closest('.ly-row'); if (row) { const r = row.getBoundingClientRect(); row.classList.add(e.clientY < r.top + r.height / 2 ? 'dropb' : 'dropa'); } } });
  el.addEventListener('drop', (e) => {
    e.preventDefault(); const row = e.target.closest('.ly-row'); if (!dragId || !row || row.dataset.id === dragId) { dragId = null; refreshList(); return; }
    const r = row.getBoundingClientRect(); const above = e.clientY < r.top + r.height / 2;
    reorderItem(dragId, row.dataset.id, above); dragId = null;
  });
  el.addEventListener('dragend', () => { dragId = null; el.querySelectorAll('.ly-row').forEach(r => r.classList.remove('dropb', 'dropa')); });
}
// pindahkan item id ke atas (above=true, di daftar) / bawah target
export function reorderItem(id, targetId, above) {
  const arr = items(); const it = byId(id), tg = byId(targetId); if (!it || !tg || it === tg) return;
  pushUndo(); arr.splice(arr.indexOf(it), 1); const ti = arr.indexOf(tg);
  arr.splice(above ? ti + 1 : ti, 0, it);   // daftar terbalik: "di atas" di daftar = sesudah di array
  refreshList(); draw();
}

// ======================================================================
// panel Properti
// ======================================================================
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setP(o, p, v) { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = v; }
const r1 = (v) => (v == null || !isFinite(v) ? '' : +(+v).toFixed(2));
function F(type, p, label, o = {}) {
  const tgt = o.tgt || 'item'; const obj = tgt === 'page' ? E.L : o.obj; let v = o.value !== undefined ? o.value : getP(obj, p);
  const da = `data-p="${p}" data-t="${type}" data-o="${tgt}"`;
  const lab = label ? `<span class="pl">${esc(label)}</span>` : '';
  if (type === 'num') return `<label class="pr">${lab}<input type="number" ${da} value="${r1(v)}" step="${o.step || 'any'}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''}>${o.unit ? `<span class="pu">${o.unit}</span>` : ''}</label>`;
  if (type === 'text') return `<label class="pr">${lab}<input type="text" ${da} value="${esc(v ?? '')}"></label>`;
  if (type === 'color') return `<label class="pr">${lab}<input type="color" ${da} value="${esc(/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000')}"></label>`;
  if (type === 'check') return `<label class="pr chk"><input type="checkbox" ${da} ${v ? 'checked' : ''}>${esc(label)}</label>`;
  if (type === 'select') return `<label class="pr">${lab}<select ${da}>${o.options.map(([a, b]) => `<option value="${esc(a)}" ${String(a) === String(v ?? '') ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  if (type === 'area') return `<label class="pr col">${lab}<textarea ${da} rows="${o.rows || 3}" spellcheck="false">${esc(v ?? '')}</textarea></label>`;
  if (type === 'range') return `<label class="pr">${lab}<input type="range" ${da} min="${o.min}" max="${o.max}" step="${o.step}" value="${v ?? o.min}"><span class="pu">${v ?? ''}</span></label>`;
  return '';
}
const grp = (title, html, open = true) => `<details class="pg" ${open ? 'open' : ''}><summary>${esc(title)}</summary><div class="pgb">${html}</div></details>`;
const DASHES = [['solid', 'Garis penuh'], ['dash', 'Putus-putus'], ['dot', 'Titik-titik'], ['dashdot', 'Titik-garis']];
function mapOptions(none = true) { return (none ? [['', '— tidak ada —']] : []).concat(E.L.items.filter(i => i.type === 'map').map(m => [m.id, m.name])); }
// daftar entri legenda: centang = tampil, ketik = ganti nama, ↑↓ = urutan
function legendRows(it) {
  const es = LT.legendAuto(E.L, it);
  if (!es.length) return '<div class="muted" style="font-size:11px">Peta ini belum menampilkan layer / style apa pun.</div>';
  const sym = (e) => e.kind === 'point' ? `<span class="lesym" style="background:${esc(e.color)};border-radius:50%;width:8px;height:8px"></span>` : e.kind === 'poly' || e.kind === 'image' ? `<span class="lesym" style="background:${esc(e.color)}55;border:1.5px solid ${esc(e.color)}"></span>` : `<span class="lesym ln" style="border-top:2.5px ${e.dash ? 'dashed' : 'solid'} ${esc(e.color)}"></span>`;
  return `<div class="pl" style="margin-top:6px">Entri legenda — centang = tampil, ketik untuk mengganti nama</div><div class="legrows">${es.map((e, i) => `<div class="legrow ${e.on ? '' : 'off'}" data-key="${esc(e.key)}">
    <input type="checkbox" data-p="__le:${esc(e.key)}:on" data-t="check" data-o="item" ${e.on ? 'checked' : ''} title="Tampilkan di legenda">${sym(e)}
    <input type="text" data-p="__le:${esc(e.key)}:label" data-t="text" data-o="item" value="${esc(e.label === e.auto ? '' : e.label)}" placeholder="${esc(e.auto)}" title="Nama di legenda (kosong = ${esc(e.auto)})">
    <button class="ib" data-act="le-up" data-key="${esc(e.key)}" title="Naikkan" ${i ? '' : 'disabled'}>▲</button><button class="ib" data-act="le-dn" data-key="${esc(e.key)}" title="Turunkan" ${i < es.length - 1 ? '' : 'disabled'}>▼</button></div>`).join('')}</div>
    <div class="legbtns"><button class="btn" data-act="le-all">Tampilkan semua</button><button class="btn" data-act="le-reset">Reset nama & urutan</button></div>`;
}
function refreshProps() {
  if (!E) return; endEdit();
  const el = E.props; const openState = {}; el.querySelectorAll('details.pg').forEach(d => { openState[d.querySelector('summary').textContent] = d.open; });
  let html = '';
  if (E.tab === 'page') html = pageProps();
  else {
    const sl = selList();
    if (!sl.length) html = `<div class="muted" style="padding:10px">Pilih item di halaman atau di daftar Item untuk mengatur propertinya.<br><br>Tab <b>Tata letak</b>: ukuran kertas, warna halaman, grid & snap.</div>`;
    else if (sl.length > 1) html = `<div class="muted" style="padding:10px">${sl.length} item dipilih — geser bersama, ratakan (bilah atas), kunci, hapus. Pilih satu item untuk mengubah propertinya.</div>` + grp('Posisi bersama', `<div class="row2">${F('num', '__dx', 'Geser X', { value: 0, unit: 'mm' })}${F('num', '__dy', 'Geser Y', { value: 0, unit: 'mm' })}</div>`);
    else html = itemProps(sl[0]);
  }
  el.innerHTML = html;
  el.querySelectorAll('details.pg').forEach(d => { const k = d.querySelector('summary').textContent; if (k in openState) d.open = openState[k]; });
}
function itemProps(it) {
  const o = { obj: it };
  let h = grp('Item', `${F('text', 'name', 'Nama', o)}
    <div class="row2">${F('num', 'x', 'X', { ...o, unit: 'mm', step: 0.1 })}${F('num', 'y', 'Y', { ...o, unit: 'mm', step: 0.1 })}</div>
    <div class="row2">${F('num', 'w', 'Lebar', { ...o, unit: 'mm', step: 0.1, min: 0.5 })}${F('num', 'h', 'Tinggi', { ...o, unit: 'mm', step: 0.1, min: 0 })}</div>
    <div class="row2">${F('num', 'rot', 'Rotasi', { ...o, unit: '°', step: 1 })}${F('range', 'opacity', 'Opasitas', { ...o, min: 0, max: 1, step: 0.05 })}</div>
    <div class="row2">${F('check', 'locked', 'Kunci posisi', o)}${F('check', 'hidden', 'Sembunyikan', o)}</div>`);
  const t = it.type;
  if (t === 'map') h += mapProps(it);
  if (t === 'label') h += grp('Label', `${F('area', 'text', 'Teks (boleh teks dinamis)', { ...o, rows: 4 })}
    <label class="pr"><span class="pl">Sisipkan teks dinamis</span><select data-act="dyn"><option value="">— pilih —</option>${LT.DYN.map(([k, d]) => `<option value="${esc(k)}">${esc(d)}  ${esc(k)}</option>`).join('')}</select></label>
    <div class="pv muted">Pratinjau: <span class="pvt">${esc(LT.evalText(it.text, E.L, it)).replace(/\n/g, '<br>')}</span></div>
    <div class="row2">${F('num', 'size', 'Ukuran huruf', { ...o, unit: 'pt', step: 0.5, min: 1 })}${F('color', 'color', 'Warna', o)}</div>
    ${F('select', 'font', 'Font', { ...o, options: ['Segoe UI', 'Arial', 'Calibri', 'Tahoma', 'Verdana', 'Times New Roman', 'Georgia', 'Consolas', 'Courier New'].map(f => [f, f]) })}
    <div class="row2">${F('check', 'bold', 'Tebal', o)}${F('check', 'italic', 'Miring', o)}</div>
    <div class="row2">${F('select', 'align', 'Rata horizontal', { ...o, options: [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']] })}${F('select', 'valign', 'Rata vertikal', { ...o, options: [['top', 'Atas'], ['middle', 'Tengah'], ['bottom', 'Bawah']] })}</div>
    <div class="row2">${F('num', 'margin', 'Margin', { ...o, unit: 'mm', step: 0.5, min: 0 })}${F('check', 'wrap', 'Bungkus baris', o)}</div>`);
  if (t === 'picture') h += grp('Gambar', `<div class="row2"><button class="lb" data-act="pic-file">Pilih file gambar…</button><button class="lb" data-act="pic-clear">Kosongkan</button></div>
    ${F('select', 'mode', 'Penyesuaian', { ...o, options: [['fit', 'Pas (rasio tetap)'], ['fill', 'Isi penuh (dipotong)'], ['stretch', 'Regangkan']] })}
    <div class="muted" style="font-size:11px">${it.src ? 'Gambar tertanam di tata letak (' + Math.round(it.src.length / 1024) + ' kB)' : 'PNG / JPG / SVG — tertanam ke proyek & templat'}</div>`);
  if (t === 'north') h += grp('Panah utara', `${F('select', 'style', 'Gaya', { ...o, options: [[1, 'Klasik dua warna'], [2, 'Panah penuh'], [3, 'Garis sederhana']] })}
    ${F('select', 'mapId', 'Ikuti rotasi peta', { ...o, options: mapOptions() })}${F('color', 'color', 'Warna', o)}${F('check', 'label', 'Tampilkan huruf N', o)}`);
  if (t === 'scalebar') h += grp('Skala batang', `${F('select', 'mapId', 'Peta', { ...o, options: mapOptions(false) })}
    <div class="row2">${F('num', 'segs', 'Jumlah segmen', { ...o, step: 1, min: 1 })}${F('num', 'segLen', 'Panjang segmen (0 = otomatis)', { ...o, step: 1, min: 0 })}</div>
    <div class="row2">${F('select', 'units', 'Satuan', { ...o, options: [['m', 'meter'], ['km', 'kilometer']] })}${F('select', 'style', 'Gaya', { ...o, options: [['box', 'Kotak selang-seling'], ['line', 'Garis bertanda']] })}</div>
    <div class="row2">${F('num', 'height', 'Tinggi batang', { ...o, unit: 'mm', step: 0.5, min: 0.5 })}${F('num', 'size', 'Ukuran huruf', { ...o, unit: 'pt', step: 0.5 })}</div>${F('color', 'color', 'Warna', o)}`);
  if (t === 'legend') h += grp('Legenda', `${F('select', 'mapId', 'Peta', { ...o, options: mapOptions() })}${F('text', 'title', 'Judul', o)}
    <div class="row2">${F('num', 'titleSize', 'Huruf judul', { ...o, unit: 'pt', step: 0.5 })}${F('num', 'size', 'Huruf isi', { ...o, unit: 'pt', step: 0.5 })}</div>
    <div class="row2">${F('num', 'columns', 'Kolom', { ...o, step: 1, min: 1 })}${F('num', 'sym', 'Lebar simbol', { ...o, unit: 'mm', step: 0.5 })}</div>
    ${F('check', 'auto', 'Ambil entri dari layer / style peta', o)}
    ${it.auto ? legendRows(it) : ''}
    ${F('area', 'manual', 'Entri manual tambahan (satu per baris: #warna; garis|titik|area; keterangan)', { ...o, rows: 3 })}`);
  if (t === 'table') {
    const R = it.rows | 0, C = it.cols | 0; let cells = '<div class="tblg" style="grid-template-columns:repeat(' + C + ',1fr)">';
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) cells += `<input type="text" data-p="cell:${r}:${c}" data-t="text" data-o="item" value="${esc(it.cells?.[r]?.[c] ?? '')}" title="baris ${r + 1}, kolom ${c + 1}">`;
    cells += '</div>';
    h += grp('Tabel', `<div class="row2">${F('num', 'rows', 'Baris', { ...o, step: 1, min: 1 })}${F('num', 'cols', 'Kolom', { ...o, step: 1, min: 1 })}</div>${cells}
      <div class="row2">${F('text', 'rowH', 'Tinggi baris (rasio)', { ...o, value: (it.rowH || []).slice(0, R).join(', ') })}${F('text', 'colW', 'Lebar kolom (rasio)', { ...o, value: (it.colW || []).slice(0, C).join(', ') })}</div>
      <div class="row2">${F('num', 'size', 'Ukuran huruf', { ...o, unit: 'pt', step: 0.5 })}${F('check', 'header', 'Baris 1 tebal', o)}</div>
      <div class="row2">${F('color', 'border', 'Warna garis', o)}${F('num', 'bw', 'Tebal garis', { ...o, unit: 'mm', step: 0.05 })}</div>${F('color', 'color', 'Warna teks', o)}`);
  }
  if (t === 'roadgrade') h += grp('Profil & grade jalan', `${F('text', 'title', 'Judul (kosong = otomatis, satu spasi = tanpa judul)', o)}
    <div class="row2">${F('num', 'titleSize', 'Huruf judul', { ...o, unit: 'pt', step: 0.5, min: 1 })}${F('num', 'size', 'Huruf label', { ...o, unit: 'pt', step: 0.5, min: 1 })}</div>
    <div class="row2">${F('num', 'axisSize', 'Huruf sumbu', { ...o, unit: 'pt', step: 0.5, min: 1 })}${F('num', 'vex', 'Skala vertikal (×, 0 = otomatis)', { ...o, step: 1, min: 0 })}</div>
    <div class="row2">${F('check', 'ground', 'Tanah asli', o)}${F('check', 'gradeLabels', 'Label grade tiap ruas', o)}</div>
    <div class="row2">${F('check', 'pvi', 'Tanda PVI', o)}${F('check', 'band', 'Pita grade', o)}</div>
    <div class="row2">${F('check', 'legend', 'Legenda & ringkasan', o)}${F('color', 'groundColor', 'Warna tanah', o)}</div>
    <div class="muted" style="font-size:11px">${it.data ? `Data: ${esc(it.data.name || '')} • ${Math.round(it.data.L)} m • batas ${it.data.co} / ${it.data.law} %` : 'Belum ada data — buka Desain jalan → Laporan grade jalan → Tampilkan di Layout.'}</div>`);
  if (['label', 'legend', 'table', 'scalebar', 'roadgrade'].includes(t)) h += grp('Ukuran teks', `${F('check', 'autoText', 'Teks proporsional (ikut ukuran kotak)', o)}
    <div class="muted" style="font-size:11px">${it.autoText ? `Skala teks sekarang ×${LT.kText(it).toFixed(2)} — perbesar / perkecil kotak, tulisan ikut. Ukuran dasar (pt) diatur di atas.` : 'Mati: ukuran huruf tetap (pt) berapa pun ukuran kotak.'}</div>
    ${it.autoText ? '<button class="lb" data-act="text-base">Jadikan ukuran sekarang acuan (skala ×1)</button>' : ''}`);
  if (t === 'rect' || t === 'ellipse' || POLY.has(t)) {
    h += grp('Simbol', `<div class="row2">${F('color', 'stroke', 'Warna garis', o)}${F('num', 'width', 'Tebal garis', { ...o, unit: 'mm', step: 0.05, min: 0 })}</div>
      ${F('select', 'dash', 'Jenis garis', { ...o, options: DASHES })}
      ${t === 'rect' || t === 'ellipse' || t === 'polygon' ? `<div class="row2">${F('check', 'fillOn', 'Isi', o)}${F('color', 'fill', 'Warna isi', o)}</div>` : ''}
      ${t === 'rect' ? F('num', 'radius', 'Sudut membulat', { ...o, unit: 'mm', step: 0.5, min: 0 }) : ''}
      ${t === 'arrow' || t === 'polyline' || t === 'line' ? `<div class="row2">${F('check', 'headEnd', 'Kepala panah di ujung', o)}${F('check', 'headStart', 'Kepala panah di awal', o)}</div>${F('num', 'head', 'Ukuran kepala', { ...o, unit: 'mm', step: 0.5, min: 0.5 })}` : ''}
      ${POLY.has(t) ? '<div class="muted" style="font-size:11px">Klik ganda pada garis / alat Edit simpul (N) untuk memindah, menambah, menghapus simpul.</div>' : ''}`);
  }
  if (!['line', 'polyline', 'arrow'].includes(t)) h += grp('Bingkai & latar', `<div class="row2">${F('check', 'frame.on', 'Bingkai', o)}${F('color', 'frame.color', 'Warna', o)}</div>${F('num', 'frame.width', 'Tebal bingkai', { ...o, unit: 'mm', step: 0.05, min: 0 })}
    <div class="row2">${F('check', 'bg.on', 'Latar', o)}${F('color', 'bg.color', 'Warna latar', o)}</div>`, t !== 'map');
  return h;
}
function mapProps(m) {
  const o = { obj: m };
  const lys = S.project.layers; const all = !m.layers;
  const lyHtml = `${F('check', '__lyAll', 'Ikuti layer yang tampil di jendela utama', { ...o, value: all })}
    <div class="lychk ${all ? 'dis' : ''}">${lys.map(l => `<label class="pr chk"><input type="checkbox" data-p="__ly:${l.id}" data-t="check" data-o="item" ${all ? (l.visible ? 'checked' : '') : (m.layers.includes(l.id) ? 'checked' : '')} ${all ? 'disabled' : ''}><span class="sw" style="background:${esc(l.color)}"></span>${esc(l.name)}</label>`).join('') || '<span class="muted">Belum ada layer</span>'}</div>`;
  const ov = m.overview || {};
  return grp('Peta', `<div class="row2">${F('num', 'scale', 'Skala 1 :', { ...o, step: 1, min: 1 })}${F('select', '__scale', 'Skala baku', { ...o, value: '', options: [['', '—'], ...[250, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000, 100000].map(v => [v, '1:' + fN(v)])] })}</div>
      <div class="row2">${F('num', 'center.0', 'Pusat E', { ...o, step: 1 })}${F('num', 'center.1', 'Pusat N', { ...o, step: 1 })}</div>
      ${F('num', 'mapRot', 'Rotasi isi peta', { ...o, unit: '°', step: 1 })}
      <div class="row2"><button class="lb" data-act="map-fit" title="Pusat & skala menyesuaikan seluruh data">Sesuaikan ke data</button><button class="lb" data-act="map-view" title="Pusat dari tampilan jendela utama">Dari tampilan utama</button></div>
      <label class="pr"><span class="pl">Zoom objek — cari area di peta</span><select data-act="zoomto" title="Pusat & skala peta menyesuaikan area yang dipilih">${zoomTargets().map(([a, b]) => `<option value="${esc(a)}">${esc(b)}</option>`).join('')}</select></label>
      <div class="muted" style="font-size:11px">Alat <b>Geser isi peta (C)</b>: seret untuk menggeser, roda mouse untuk skala.</div>`) +
    grp('Tampilan 2D / 3D', `${F('select', 'view', 'Tampilan peta', { ...o, value: m.view || 'plan', options: [['plan', 'Denah 2D (plan)'], ['3d', '3D (perspektif ortografis)']] })}
      ${LT.is3D(m) ? `<div class="row2">${F('range', 'az', 'Azimuth pandang', { ...o, min: 0, max: 360, step: 1, value: m.az ?? 35 })}${F('range', 'el', 'Elevasi pandang', { ...o, min: 0, max: 90, step: 1, value: m.el ?? 35 })}</div>
      <div class="row2">${F('num', 'zex', 'Eksagerasi Z', { ...o, step: 0.1, min: 0.1, value: m.zex ?? 1 })}${F('num', 'cz', 'Elevasi pusat', { ...o, step: 1 })}</div>
      <div class="row2"><button class="lb" data-act="map-ang" title="Sudut azimuth / elevasi & eksagerasi Z sama dengan jendela peta">Sudut dari jendela peta</button><button class="lb" data-act="map-iso" title="Isometrik 35° / 35°">Isometrik</button></div>
      <div class="muted" style="font-size:11px">3D: seret dengan alat <b>Geser isi peta (C)</b> untuk menggeser, roda = skala. Grid koordinat & label kontur tidak digambar di 3D.</div>` : ''}`) +
    grp('Layer & isi', `${lyHtml}
      <div class="row2">${F('check', 'images', 'Citra / orthophoto', o)}${F('select', 'dtm', 'DTM', { ...o, value: m.dtm || 'none', options: [['style', 'sesuai tampilan DTM'], ['wire', 'jaring tipis'], ['none', 'tidak']] })}</div>
      <div class="row2">${F('check', 'ctLabels', 'Label kontur', o)}${F('check', 'ptLabels', 'Label titik / deskripsi', o)}</div>
      <div class="row2">${F('num', 'lineScale', 'Skala tebal garis', { ...o, step: 0.1, min: 0.1 })}${F('num', 'pointScale', 'Skala titik', { ...o, step: 0.1, min: 0.1 })}</div>${F('num', 'lblScale', 'Skala huruf label', { ...o, step: 0.1, min: 0.2, value: m.lblScale ?? 1 })}`, false) +
    grp('Grid koordinat', `<div class="row2">${F('check', 'grid.on', 'Tampilkan grid', o)}${F('num', 'grid.iv', 'Interval (0 = otomatis)', { ...o, unit: 'm', step: 1, min: 0 })}</div>
      <div class="row2">${F('select', 'grid.style', 'Gaya', { ...o, options: [['lines', 'Garis'], ['cross', 'Tanda silang'], ['none', 'Hanya label']] })}${F('color', 'grid.color', 'Warna', o)}</div>
      <div class="row2">${F('num', 'grid.width', 'Tebal', { ...o, unit: 'mm', step: 0.05 })}${F('check', 'grid.ticks', 'Tanda di bingkai', o)}</div>
      <div class="row2">${F('check', 'grid.labels', 'Label koordinat', o)}${F('num', 'grid.size', 'Ukuran label', { ...o, unit: 'mm', step: 0.1 })}</div>
      <div class="row2">${F('num', 'grid.dec', 'Desimal', { ...o, step: 1, min: 0, max: 4 })}${F('check', 'grid.sep', 'Pemisah ribuan', o)}</div>`, false) +
    grp('Overview (diagram lokasi)', `${F('select', 'overview.mapId', 'Tandai cakupan peta', { ...o, value: ov.mapId || '', options: mapOptions().filter(x => x[0] !== m.id) })}
      <div class="row2">${F('color', 'overview.color', 'Warna kotak', { ...o, value: ov.color || '#ef4444' })}${F('num', 'overview.width', 'Tebal', { ...o, unit: 'mm', step: 0.1, value: ov.width ?? 0.6 })}</div>`, false);
}
function pageProps() {
  const L = E.L; const o = { tgt: 'page' };
  return grp('Tata letak', `${F('text', 'name', 'Nama tata letak', o)}`) +
    grp('Halaman', `<div class="row2">${F('select', 'page.paper', 'Kertas', { ...o, options: [...Object.keys(PAPERS).map(k => [k, k]), ['Kustom', 'Kustom']] })}${F('select', 'page.orient', 'Orientasi', { ...o, options: [['landscape', 'Lanskap'], ['portrait', 'Potret']] })}</div>
      <div class="row2">${F('num', 'page.w', 'Lebar', { ...o, unit: 'mm', step: 1, min: 20 })}${F('num', 'page.h', 'Tinggi', { ...o, unit: 'mm', step: 1, min: 20 })}</div>
      ${F('color', 'page.color', 'Warna halaman', o)}
      ${F('check', '__scaleItems', 'Ubah skala semua item saat kertas diganti', { ...o, value: !!E.scaleItems })}`) +
    grp('Grid, snap & garis bantu', `<div class="row2">${F('check', 'grid.show', 'Tampilkan grid', o)}${F('check', 'grid.snap', 'Snap ke grid', o)}</div>
      ${F('num', 'grid.step', 'Jarak grid', { ...o, unit: 'mm', step: 1, min: 1 })}
      ${F('check', 'guides', 'Panduan pintar (snap ke tepi / tengah item lain)', o)}
      <div class="row2"><button class="lb" data-act="guides-clear">Hapus semua garis bantu</button></div>
      <div class="muted" style="font-size:11px">Garis bantu: tarik dari penggaris atas / kiri. Tarik kembali ke penggaris untuk menghapus. Tahan Alt saat menggeser = tanpa snap.</div>`) +
    grp('Teks dinamis yang tersedia', `<div class="dynlist">${LT.DYN.map(([k, d]) => `<div><code>${esc(k)}</code> <span class="muted">${esc(d)}</span></div>`).join('')}</div>
      <div class="muted" style="font-size:11px">Juga ekspresi QGIS umum: [% @project_title %], [% format_number(@map_scale, 0) %], [% format_date(now(), 'dd/MM/yyyy') %]</div>`, false);
}
function bindProps() {
  const el = E.props;
  const onInput = (e, final) => {
    const t = e.target; if (t.dataset.act === 'dyn') { if (!final) return; insertDyn(t.value); t.value = ''; return; }
    if (t.dataset.act === 'zoomto') { if (!final || !t.value) return; const it = single(); if (it && it.type === 'map') zoomTo(it, t.value); t.value = ''; return; }
    const p = t.dataset.p; if (!p) return;
    const type = t.dataset.t; let v = type === 'check' ? t.checked : type === 'num' || type === 'range' ? parseFloat(t.value) : t.value;
    if ((type === 'num' || type === 'range') && !isFinite(v)) return;
    if (type === 'range') { const s = t.parentElement.querySelector('.pu'); if (s) s.textContent = v; }
    beginEdit();
    if (t.dataset.o === 'page') applyPage(p, v, t); else { const sl = selList(); if (p === '__dx' || p === '__dy') { if (final) { sl.filter(i => !i.locked).forEach(i => { if (p === '__dx') i.x += v; else i.y += v; }); t.value = 0; endEdit(); } } else if (sl.length === 1) applyItem(sl[0], p, v, t, final); }
    draw();
  };
  el.addEventListener('input', (e) => onInput(e, false));
  el.addEventListener('change', (e) => { onInput(e, true); endEdit(); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT') return;
    const it = single(); const a = b.dataset.act;
    if (a === 'map-fit' && it) mapFit(it);
    if (a === 'map-view' && it) mapFromView(it);
    if (a === 'map-ang' && it) mapAnglesFromView(it);
    if (a === 'map-iso' && it) { pushUndo(); it.az = 35; it.el = 35; E.cache.delete(it.id); refreshProps(); draw(); }
    if (a === 'pic-file' && it) { const p = api?.pickFile ? await api.pickFile({ title: 'Pilih gambar / logo', filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'] }] }) : null; if (!p) return; const src = await LT.fileDataURL(p); if (!src) { toast('Gambar tidak terbaca', 'error'); return; } pushUndo(); it.src = src; if (it.name === 'Gambar' || it.name === 'Logo') it.name = p.split(/[\\/]/).pop(); refreshProps(); refreshList(); draw(); }
    if (a === 'pic-clear' && it) { pushUndo(); it.src = ''; refreshProps(); draw(); }
    if (a === 'text-base' && it) { pushUndo(); it.w0 = it.w; it.h0 = it.h; refreshProps(); draw(); }
    if (a === 'le-up' || a === 'le-dn') { if (!it) return; pushUndo(); const ks = LT.legendAuto(E.L, it).map(x => x.key); const i = ks.indexOf(b.dataset.key), j = a === 'le-up' ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= ks.length) return; [ks[i], ks[j]] = [ks[j], ks[i]]; it.order = ks; refreshProps(); draw(); }
    if (a === 'le-all' && it) { pushUndo(); const en = { ...(it.ents || {}) }; for (const k of Object.keys(en)) en[k] = { ...en[k], on: true }; it.ents = en; refreshProps(); draw(); }
    if (a === 'le-reset' && it) { pushUndo(); it.ents = {}; it.order = []; refreshProps(); draw(); }
    if (a === 'guides-clear') { pushUndo(); E.L.guideLines = { x: [], y: [] }; draw(); }
  });
  el.addEventListener('focusout', () => endEdit());
}
function insertDyn(tok) {
  const it = single(); if (!it || !tok) return; const ta = E.props.querySelector('textarea[data-p="text"]');
  pushUndo();
  if (ta) { const s = ta.selectionStart ?? ta.value.length, e2 = ta.selectionEnd ?? s; ta.value = ta.value.slice(0, s) + tok + ta.value.slice(e2); it.text = ta.value; ta.focus(); ta.selectionStart = ta.selectionEnd = s + tok.length; }
  else it.text = (it.text || '') + tok;
  updPreview(it); draw();
}
function updPreview(it) { const pv = E.props.querySelector('.pvt'); if (pv) pv.innerHTML = esc(LT.evalText(it.text, E.L, it)).replace(/\n/g, '<br>'); }
export function applyItem(it, p, v, inp, final = true) {
  if (p === 'w' || p === 'h') { setSize(it, p === 'w' ? v : it.w, p === 'h' ? v : it.h); }
  else if (p === '__scale') { if (v) { it.scale = +v; const s = E.props.querySelector('[data-p="scale"]'); if (s) s.value = v; } }
  else if (p === '__lyAll') { it.layers = v ? null : S.project.layers.filter(l => l.visible).map(l => l.id); if (final) refreshProps(); }
  else if (p.startsWith('__ly:')) { const id = +p.slice(5); const set = new Set(it.layers || S.project.layers.filter(l => l.visible).map(l => l.id)); if (v) set.add(id); else set.delete(id); it.layers = S.project.layers.map(l => l.id).filter(x => set.has(x)); }
  else if (p.startsWith('__le:')) { const k = p.slice(5, p.lastIndexOf(':')), f = p.slice(p.lastIndexOf(':') + 1); it.ents = { ...(it.ents || {}) }; it.ents[k] = { ...(it.ents[k] || {}), [f]: f === 'on' ? !!v : String(v) }; if (f === 'on') inp?.closest('.legrow')?.classList.toggle('off', !v); }
  else if (p.startsWith('cell:')) { const [, r, c] = p.split(':').map(Number); if (!it.cells) it.cells = []; while (it.cells.length <= r) it.cells.push([]); it.cells[r][c] = v; }
  else if (p === 'rows' || p === 'cols') { v = Math.max(1, Math.min(30, Math.round(v))); it[p] = v; if (final) refreshProps(); }
  else if (p === 'rowH' || p === 'colW') { it[p] = String(v).split(/[,;\s]+/).map(Number).filter(x => x > 0); }
  else if (p === 'overview.mapId') { it.overview = v ? { ...(it.overview || { color: '#ef4444', width: 0.6 }), mapId: v } : null; }
  else if (p.startsWith('overview.')) { if (!it.overview) return; setP(it, p, v); }
  else if (p === 'view') { it.view = v; if (v === '3d') { LT.ensureZ(it); if (it.az === undefined) it.az = 35; if (it.el === undefined) it.el = 35; if (!(it.zex > 0)) it.zex = 1; } E.cache.delete(it.id); if (final) refreshProps(); }
  else if (p === 'mapId') it.mapId = v || null;
  else if (p === 'autoText') { it.autoText = !!v; if (v) { it.w0 = it.w; it.h0 = it.h; } if (final) refreshProps(); }
  else if (p === 'style' && it.type === 'north') it.style = +v;
  else if (p.startsWith('center.')) { if (!it.center) it.center = [0, 0]; it.center[+p.slice(7)] = v; }
  else setP(it, p, v);
  if (p === 'name') refreshList();
  if (p === 'text') updPreview(it);
  if (p === 'locked' || p === 'hidden') refreshList();
}
function applyPage(p, v, inp) {
  const L = E.L;
  if (p === '__scaleItems') { E.scaleItems = v; return; }
  if (p === 'page.paper' || p === 'page.orient') {
    setP(L, p, v);
    if (L.page.paper !== 'Kustom') { let [w, h] = PAPERS[L.page.paper] || [L.page.w, L.page.h]; if (L.page.orient === 'portrait') [w, h] = [Math.min(w, h), Math.max(w, h)]; else [w, h] = [Math.max(w, h), Math.min(w, h)]; resizePage(w, h); }
    else if (p === 'page.orient') { const [w, h] = [L.page.w, L.page.h]; if ((v === 'portrait') === (w > h)) resizePage(h, w); }
    refreshProps(); fitPage(); return;
  }
  if (p === 'page.w' || p === 'page.h') { if (v < 20) return; L.page.paper = 'Kustom'; resizePage(p === 'page.w' ? v : L.page.w, p === 'page.h' ? v : L.page.h); const s = E.props.querySelector('[data-p="page.paper"]'); if (s) s.value = 'Kustom'; fitPage(); return; }
  if (p.startsWith('grid.')) { if (!L.grid) L.grid = { show: false, step: 5, snap: false }; }
  setP(L, p, v);
  if (p === 'name') refreshPick();
}
function resizePage(w, h) { const L = E.L; if (E.scaleItems) scaleLayout(L, w, h); else { L.page.w = w; L.page.h = h; } }
function mapFit(m) { pushUndo(); m.center = null; LT.ensureMapCenter(m); E.cache.delete(m.id); refreshProps(); draw(); }
// zoom isi peta ke kotak dunia [x0,y0,x1,y1,z0,z1] (2D: pusat & skala; 3D: proyeksi 8 sudut)
function niceRound(v) { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.ceil(v / p) * p; }
export function mapFitBox(m, b) {
  if (!b || !isFinite(b[0])) { toast('Tidak ada data untuk di-zoom', 'warn'); return false; }
  pushUndo();
  const z0 = isFinite(b[4]) ? b[4] : 0, z1 = isFinite(b[5]) ? b[5] : z0;
  m.center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; m.cz = (z0 + z1) / 2;
  let need;
  if (LT.is3D(m)) {
    const T = LT.proj3({ ...m, scale: 1000 }); const cs = []; for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) cs.push(T.P([x, y, z]));
    const ew = Math.max(...cs.map(q => q[0])) - Math.min(...cs.map(q => q[0])), eh = Math.max(...cs.map(q => q[1])) - Math.min(...cs.map(q => q[1]));
    need = 1000 * Math.max(ew / m.w, eh / m.h);
  } else {
    const r = (m.mapRot || 0) * Math.PI / 180, c = Math.abs(Math.cos(r)), s2 = Math.abs(Math.sin(r)); const W = b[2] - b[0], H = b[3] - b[1];
    need = Math.max((W * c + H * s2) / (m.w / 1000), (W * s2 + H * c) / (m.h / 1000));
  }
  m.scale = Math.max(10, niceRound(Math.max(need, 1) * 1.08));
  E.cache.delete(m.id); refreshProps(); draw(); return true;
}
function bboxPts(list) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const P of list) for (const p of P) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if ((+p[2] || 0) < b[2]) b[2] = +p[2] || 0; if (p[0] > b[3]) b[3] = p[0]; if (p[1] > b[4]) b[4] = p[1]; if ((+p[2] || 0) > b[5]) b[5] = +p[2] || 0; } return isFinite(b[0]) ? [b[0], b[1], b[3], b[4], b[2], b[5]] : null; }
export function zoomTargets() {
  const o = [['', '— pilih area —'], ['all', 'Seluruh data'], ['active', 'Layer aktif' + (S.project.layers.find(l => l.id === S.activeLayerId) ? ` (${S.project.layers.find(l => l.id === S.activeLayerId).name})` : '')], ['sel', 'Objek terpilih di jendela peta']];
  for (const l of S.project.layers) if (l.items.length) o.push(['ly:' + l.id, 'Layer: ' + l.name]);
  for (const d of S.project.dtms) o.push(['dt:' + d.id, 'DTM: ' + d.name]);
  return o;
}
export function zoomTo(m, what) {
  let b = null;
  if (what === 'all') { const e = extent(true); b = e ? [e[0], e[1], e[2], e[3], e[4], e[5]] : null; }
  else if (what === 'active') { const l = S.project.layers.find(x => x.id === S.activeLayerId); b = l ? bboxPts(l.items.filter(i => !i.hidden).map(i => i.pts)) : null; }
  else if (what === 'sel') { const sel = new Set((S.sel || []).map(x => x.itemId)); b = bboxPts(S.project.layers.flatMap(l => l.items.filter(i => sel.has(i.id)).map(i => i.pts))); if (!b) { toast('Belum ada objek terpilih di jendela peta', 'warn'); return false; } }
  else if (what.startsWith('ly:')) { const l = S.project.layers.find(x => x.id === +what.slice(3)); b = l ? bboxPts(l.items.map(i => i.pts)) : null; }
  else if (what.startsWith('dt:')) { const d = S.project.dtms.find(x => x.id === +what.slice(3)); b = d ? bboxPts([d.pts]) : null; }
  return mapFitBox(m, b);
}
function mapAnglesFromView(m) { const a = VIEW_ANG ? VIEW_ANG() : null; if (!a) return; pushUndo(); m.view = '3d'; m.az = +(+a.az).toFixed(1); m.el = +(+a.el).toFixed(1); if (a.ex > 0) m.zex = a.ex; E.cache.delete(m.id); refreshProps(); draw(); }
function mapFromView(m) { const c = VIEW_CENTER ? VIEW_CENTER() : null; if (!c) return; pushUndo(); m.center = [c[0], c[1]]; refreshProps(); draw(); }
// selama menggeser: perbarui kotak X/Y/W/H/rotasi di panel tanpa membangun ulang
function liveGeom() {
  const it = single(); if (!it || E.tab !== 'item') return;
  for (const k of ['x', 'y', 'w', 'h', 'rot']) { const inp = E.props.querySelector(`[data-p="${k}"]`); if (inp && document.activeElement !== inp) inp.value = r1(it[k]); }
}
function hideInline() { const i = E?.root.querySelector('.ly-inline'); if (i) i.style.display = 'none'; }
export const _test = { toS, toP, hitItem, snapBox, items, selList, relocal, setSize, doResize, finishDraft, onKey, bboxOf };
