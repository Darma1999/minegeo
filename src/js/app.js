// MineGeo - aplikasi utama (renderer)
import { S, on, emit, selected, selItems, activeLayer, undo, redo, extent } from './state.js';
import { GView } from './view.js';
import * as T from './tools.js';
import * as A from './actions.js';
import { computeSection, drawSection } from './section.js';
import { $, $$, esc, fmt, toast, buildMenus, isModalOpen } from './ui.js';
import { bboxOf } from './geom.js';
import { styleForSn, effStyle, invalidateStyles, LINE_TYPES, MARKERS } from './styles.js';

const api = window.mg || null;

// ---------- ikon ----------
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  select: I('<path d="M5 3l14 8-6 2-3 6z"/>'),
  orbit: I('<ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  pivot: I('<circle cx="12" cy="10" r="3"/><path d="M12 13v9"/><path d="M12 2v2M5 10H3M21 10h-2"/><path d="M7 5l-1.4-1.4M17 5l1.4-1.4"/>'),
  point: I('<circle cx="6" cy="7" r="2"/><circle cx="17" cy="6" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="18" cy="16" r="2"/>'),
  line: I('<path d="M4 18l6-9 5 5 5-9"/><circle cx="4" cy="18" r="1.5"/><circle cx="10" cy="9" r="1.5"/><circle cx="15" cy="14" r="1.5"/><circle cx="20" cy="5" r="1.5"/>'),
  poly: I('<path d="M5 8l7-5 7 6-2 10H7z"/>'),
  vmove: I('<circle cx="12" cy="12" r="2.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M10 4l2-2 2 2M10 20l2 2 2-2M4 10l-2 2 2 2M20 10l2 2-2 2"/>'),
  vins: I('<path d="M3 18L10 8l4 6 7-9"/><circle cx="14" cy="14" r="2.2" fill="currentColor"/><path d="M18 19h4M20 17v4"/>'),
  vdel: I('<path d="M3 18L10 8l4 6 7-9"/><circle cx="10" cy="8" r="2.2"/><path d="M17 17l4 4M21 17l-4 4"/>'),
  sdel: I('<path d="M3 18l5-7"/><path d="M16 9l5-5"/><path d="M8 11l8-2" stroke-dasharray="2 2.5"/><path d="M10 17l4 4M14 17l-4 4"/>'),
  brk: I('<path d="M3 18l6-6"/><path d="M15 9l6-6"/><path d="M9 6l1 4M14 18l-1-4M6 9l4 1M18 14l-4-1"/>'),
  join: I('<path d="M3 17l5-5"/><path d="M16 12l5-5"/><path d="M8 12h8"/><circle cx="8" cy="12" r="1.8"/><circle cx="16" cy="12" r="1.8"/>'),
  renum: I('<path d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16"/>'),
  clip: I('<path d="M6 3v12a3 3 0 003 3h12"/><path d="M3 6h12a3 3 0 013 3v12"/>'),
  measure: I('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
  section: I('<path d="M3 20h18"/><path d="M3 16l4-6 4 3 4-7 6 6"/>'),
  fit: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
  redo: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
  eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeoff: I('<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.7M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 004.4-1"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'),
  save: I('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h8V3M8 21v-7h8v7"/>'),
  open: I('<path d="M3 7h6l2 2h10v10H3z"/>'),
  key: I('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>'),
  style: I('<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 000 20c1 0 2-1 2-2 0-1.5-1-1.5-1-3s1-2 2.5-2H18a4 4 0 004-4c0-5-4.5-9-10-9z"/>')
};

let V;

function applyTheme(t) {
  S.settings.theme = t;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('mg-theme', t); } catch { }
  $('#btnTheme').innerHTML = t === 'dark' ? ICON.sun : ICON.moon;
  if (V) { V.readTheme(); V.render(); }
  renderSection();
}

const MENUS = [
  { label: 'File', items: [
    { label: 'Proyek baru', cmd: 'new' }, { label: 'Buka proyek…', cmd: 'open', key: 'Ctrl+O' },
    { label: 'Simpan', cmd: 'save', key: 'Ctrl+S' }, { label: 'Simpan sebagai…', cmd: 'saveas', key: 'Ctrl+Shift+S' }, '-',
    { label: 'Ganti nama proyek', cmd: 'rename' }, { label: 'Simpan gambar tampilan (PNG)', cmd: 'png' }, '-',
    { label: 'Keluar', cmd: 'quit' }] },
  { label: 'Impor', items: [
    { label: 'String Surpac (.str)', cmd: 'imp-str' }, { label: 'AutoCAD DXF (.dxf)', cmd: 'imp-dxf' },
    { label: 'Titik CSV / TXT / XYZ', cmd: 'imp-csv' }, { label: 'GPS GPX (→ UTM)', cmd: 'imp-gpx' }, '-',
    { label: 'Style Surpac (.ssi) / MineGeo (.mgs)', cmd: 'imp-ssi' }] },
  { label: 'Ekspor', items: [
    { label: 'Layer aktif → STR Surpac', cmd: 'exp-str' }, { label: 'Layer & DTM → DXF', cmd: 'exp-dxf' },
    { label: 'Semua layer tampil → CSV', cmd: 'exp-csv' }, { label: 'Titik DTM → STR', cmd: 'exp-dtmstr' }, { label: 'Style → .mgs', cmd: 'exp-style' }] },
  { label: 'Edit', items: [
    { label: 'Undo', cmd: 'undo', key: 'Ctrl+Z' }, { label: 'Redo', cmd: 'redo', key: 'Ctrl+Y' }, '-',
    { label: 'Salin string terpilih', cmd: 'copy', key: 'Ctrl+C' }, { label: 'Tempel ke layer aktif', cmd: 'paste', key: 'Ctrl+V' },
    { label: 'Tempel khusus (layer / geser / nomor)…', cmd: 'paste2', key: 'Ctrl+Shift+V' },
    { label: 'Salin ke layer…', cmd: 'copyto' }, { label: 'Pindah ke layer…', cmd: 'moveto' }, { label: 'Geser (ΔX ΔY ΔZ)…', cmd: 'movexyz' }, '-',
    { label: 'Pilih semua segmen bernomor sama', cmd: 'selsn' }, { label: 'Pilih semua di layer aktif', cmd: 'sellayer', key: 'Ctrl+A' }, '-',
    { label: 'Ganti nomor string…', cmd: 'renum', key: 'N' }, { label: 'Tutup / buka string', cmd: 'close' }, { label: 'Balik arah string', cmd: 'reverse' },
    { label: 'Ubah garis ↔ titik', cmd: 'type' }, { label: 'Offset string (jenjang)', cmd: 'offset' }, { label: 'Set / drape elevasi', cmd: 'setz' }, '-',
    { label: 'Klip dengan string batas terpilih…', cmd: 'clip-sel' }, { label: 'Klip manual (digitize batas)', cmd: 'tool-clip' }, '-',
    { label: 'Hapus string terpilih', cmd: 'del', key: 'Del' }, { label: 'Layer baru', cmd: 'layer-new' }] },
  { label: 'Style', items: [
    { label: 'Kelola style string…', cmd: 'styles' }, { label: 'Impor style .ssi / .mgs…', cmd: 'imp-ssi' }, { label: 'Ekspor style .mgs', cmd: 'exp-style' }, '-',
    { label: 'Warna menurut style / layer', cmd: 'colormode' }, '-',
    { label: 'Label nomor string on/off', cmd: 'lbl-sn' }, { label: 'Label deskripsi on/off', cmd: 'lbl-desc' }, { label: 'Label elevasi on/off', cmd: 'lbl-z' }] },
  { label: 'DTM', items: [
    { label: 'Buat DTM (TIN) dari layer', cmd: 'dtm-new' }, { label: 'Buat kontur', cmd: 'contour' }, { label: 'Info DTM', cmd: 'dtm-info' }] },
  { label: 'Analisis', items: [
    { label: 'Volume cut / fill (eksak)', cmd: 'vol' }, { label: 'Volume stockpile (eksak)', cmd: 'vol-sp' }, '-',
    { label: 'Penampang (section)', cmd: 'tool-section', key: 'S' }, { label: 'Ukur jarak & azimuth', cmd: 'tool-measure', key: 'M' },
    { label: 'Pergi ke koordinat', cmd: 'goto', key: 'Ctrl+G' }] },
  { label: 'Tampilan', items: [
    { label: 'Zoom ke semua data', cmd: 'fit', key: 'F' }, '-',
    { label: 'Plan (dari atas)', cmd: 'v-plan', key: 'Home' }, { label: 'Lihat ke Utara', cmd: 'v-n', key: '2' }, { label: 'Lihat ke Timur', cmd: 'v-e', key: '3' },
    { label: 'Lihat ke Selatan', cmd: 'v-s', key: '4' }, { label: 'Isometrik', cmd: 'v-iso', key: '5' }, '-',
    { label: 'Pin pusat rotasi', cmd: 'tool-pivot', key: 'T' }, { label: 'Lepas pin pusat rotasi', cmd: 'unpin' }, '-',
    { label: 'Grid on/off', cmd: 'grid' }, { label: 'Tema gelap / terang', cmd: 'theme' }, { label: 'Pengaturan…', cmd: 'settings' }] },
  { label: 'Bantuan', items: [{ label: 'Panduan singkat', cmd: 'help', key: 'F1' }, { label: 'Tentang MineGeo', cmd: 'about' }] }
];

async function run(cmd) {
  switch (cmd) {
    case 'new': return A.newProject();
    case 'open': return A.openProject();
    case 'save': return A.saveProject(false);
    case 'saveas': return A.saveProject(true);
    case 'rename': return A.renameProject();
    case 'png': return A.exportPNG(V.png(), (S.project.name || 'minegeo') + '.png');
    case 'quit': return requestClose();
    case 'imp-str': return A.importSTR(); case 'imp-dxf': return A.importDXF();
    case 'imp-csv': return A.importCSV(); case 'imp-gpx': return A.importGPX(); case 'imp-ssi': return A.importSSI();
    case 'exp-str': return A.exportSTRActive(); case 'exp-dxf': return A.exportDXFAll();
    case 'exp-csv': return A.exportCSVAll(); case 'exp-dtmstr': return A.exportDTMasSTR(); case 'exp-style': return A.exportStyles();
    case 'undo': if (undo()) { invalidateStyles(); emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-undo'); return;
    case 'redo': if (redo()) { invalidateStyles(); emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-redo'); return;
    case 'copy': return A.copySel(); case 'paste': return A.pasteClip(false); case 'paste2': return A.pasteClip(true);
    case 'copyto': return A.moveSelToLayer(true); case 'moveto': return A.moveSelToLayer(false); case 'movexyz': return A.moveSel();
    case 'selsn': return A.selectBySn(); case 'sellayer': return A.selectLayerAll();
    case 'renum': return A.renumberDialog(); case 'close': return A.toggleClosed(); case 'reverse': return A.reverseSel();
    case 'type': return A.toggleType(); case 'offset': return A.offsetSel(); case 'setz': return A.setSelZ();
    case 'clip-sel': return A.clipDialog();
    case 'del': return A.deleteSelected();
    case 'layer-new': return A.newLayer();
    case 'styles': return A.styleEditor();
    case 'colormode': S.settings.colorMode = S.settings.colorMode === 'style' ? 'layer' : 'style'; if (S.settings.colorMode === 'style' && !S.project.styles.length) toast('Belum ada style — buka Style → Kelola style', 'warn'); emit('styles'); return;
    case 'lbl-sn': S.settings.labels.sn = !S.settings.labels.sn; syncLabelBtns(); V.render(); return;
    case 'lbl-desc': S.settings.labels.desc = !S.settings.labels.desc; syncLabelBtns(); V.render(); return;
    case 'lbl-z': S.settings.labels.z = !S.settings.labels.z; syncLabelBtns(); V.render(); return;
    case 'dtm-new': return A.createDTM(); case 'contour': return A.makeContours(); case 'dtm-info': return A.dtmInfo();
    case 'vol': return A.volume(false); case 'vol-sp': return A.volume(true);
    case 'goto': return A.gotoCoord(V);
    case 'fit': return V.fit();
    case 'v-plan': return V.setView('plan'); case 'v-n': return V.setView('n'); case 'v-e': return V.setView('e');
    case 'v-s': return V.setView('s'); case 'v-iso': return V.setView('iso');
    case 'unpin': V.setPivot(null); toast('Pin pusat rotasi dilepas'); return;
    case 'grid': S.settings.grid = !S.settings.grid; V.render(); return;
    case 'theme': return applyTheme(S.settings.theme === 'dark' ? 'light' : 'dark');
    case 'settings': return A.settingsDialog();
    case 'help': return A.help();
    case 'about': return A.about();
    default:
      if (cmd.startsWith('tool-')) return setTool(cmd.slice(5));
  }
}

const TOOLBAR = [
  [['select', 'Pilih / edit (V)'], ['orbit', 'Orbit — seret kiri putar, kanan zoom (O)'], ['pivot', 'Pin pusat rotasi (T) — juga klik ganda tombol tengah']],
  [['point', 'Gambar titik (P)'], ['line', 'Gambar garis (L)'], ['poly', 'Gambar polygon (G)']],
  [['vmove', 'Pindah titik (W)'], ['vins', 'Sisip titik (I)'], ['vdel', 'Hapus titik (D)'], ['sdel', 'Hapus segmen (E)'], ['brk', 'Break string (B)'], ['join', 'Join string (J)'], ['renum', 'Ganti nomor string (N)'], ['clip', 'Klip manual — digitize batas']],
  [['measure', 'Ukur jarak & azimuth (M)'], ['section', 'Penampang (S)']]
];
function buildToolbar() {
  const tb = $('#toolbar'); tb.innerHTML = '';
  const grp = (cls) => { const g = document.createElement('div'); g.className = 'tgroup ' + (cls || ''); tb.appendChild(g); return g; };
  const btn = (g, icon, title, fn) => { const b = document.createElement('button'); b.className = 'tbtn'; b.title = title; b.innerHTML = icon; b.onclick = fn; g.appendChild(b); return b; };
  const g0 = grp();
  btn(g0, ICON.open, 'Buka proyek (Ctrl+O)', () => run('open'));
  btn(g0, ICON.save, 'Simpan proyek (Ctrl+S)', () => run('save'));
  for (const tools of TOOLBAR) {
    const g = grp();
    tools.forEach(([t, title]) => { const b = btn(g, ICON[t], title, () => setTool(t)); b.dataset.tool = t; });
  }
  const gv = grp('views');
  [['plan', 'Plan', 'Plan — dari atas (Home)'], ['n', 'U', 'Lihat ke Utara (2)'], ['e', 'T', 'Lihat ke Timur (3)'], ['iso', 'Iso', 'Isometrik (5)']].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'vbtn'; b.textContent = l; b.title = t; b.onclick = () => V.setView(k); gv.appendChild(b);
  });
  btn(gv, ICON.fit, 'Zoom ke semua (F)', () => run('fit'));
  const gs = grp('snaps');
  gs.innerHTML = '<span class="lbl">Snap</span>';
  [['point', 'Titik', 'Snap ke vertex'], ['line', 'Garis', 'Snap ke posisi pada segmen'], ['surface', 'Permukaan', 'Snap ke permukaan DTM']].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'chip snapc'; b.textContent = l; b.title = t; b.dataset.snap = k;
    b.onclick = () => { S.settings.snap[k] = !S.settings.snap[k]; syncSnapBtns(); };
    gs.appendChild(b);
  });
  const gl = grp('labels');
  gl.innerHTML = '<span class="lbl">Label</span>';
  [['sn', 'No.', 'Label nomor string'], ['desc', 'Desk', 'Label deskripsi'], ['z', 'Z', 'Label elevasi']].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'chip lblc'; b.textContent = l; b.title = t; b.dataset.lbl = k;
    b.onclick = () => run('lbl-' + k); gl.appendChild(b);
  });
  btn(gl, ICON.style, 'Kelola style string', () => run('styles'));
  const gu = grp();
  btn(gu, ICON.key, 'Ketik koordinat (K)', () => T.typeCoordinate());
  btn(gu, ICON.undo, 'Undo (Ctrl+Z)', () => run('undo'));
  btn(gu, ICON.redo, 'Redo (Ctrl+Y)', () => run('redo'));
  const gz = grp('zgroup');
  gz.innerHTML = `<span class="lbl">Z</span>
    <select id="zMode" title="Sumber elevasi bila tidak ada snap"><option value="const">Konstan</option><option value="dtm">Dari DTM</option></select>
    <input id="zVal" type="number" step="any" title="Z default digitize" value="${S.settings.defaultZ}">`;
  $('#zMode').onchange = (e) => { S.settings.zMode = e.target.value; $('#zVal').disabled = e.target.value === 'dtm'; };
  $('#zVal').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.defaultZ = isFinite(v) ? v : 0; };
  syncSnapBtns(); syncLabelBtns();
}
function syncSnapBtns() { $$('.snapc').forEach(b => b.classList.toggle('on', !!S.settings.snap[b.dataset.snap])); }
function syncLabelBtns() { $$('.lblc').forEach(b => b.classList.toggle('on', !!S.settings.labels[b.dataset.lbl])); }

function setTool(t) { T.setTool(t); }
on('tool', (t) => {
  $$('.tbtn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  $('#hint').textContent = T.TOOL_INFO[t] || '';
  V.ov.style.cursor = t === 'select' ? 'default' : t === 'orbit' ? 'grab' : 'crosshair';
  renderRight();
});

function renderLeft() {
  const L = $('#layerList');
  L.innerHTML = S.project.layers.length ? '' : '<div class="empty">Belum ada layer.<br>Impor data atau klik + untuk membuat layer.</div>';
  for (const ly of S.project.layers) {
    const n = ly.items.reduce((a, i) => a + i.pts.length, 0);
    const row = document.createElement('div');
    row.className = 'lrow' + (ly.id === S.activeLayerId ? ' active' : '');
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${ly.visible ? ICON.eye : ICON.eyeoff}</button>
      <input type="color" class="sw" value="${ly.color}" title="Warna layer (mode warna layer)">
      <div class="lname" title="${esc(ly.name)} — klik = layer aktif, klik ganda = ganti nama"><span>${esc(ly.name)}</span><small>${ly.items.length} segmen • ${n.toLocaleString('id-ID')} titik</small></div>
      <button class="ib zm" title="Zoom ke layer">${ICON.fit}</button>
      <button class="ib del" title="Hapus layer">${ICON.trash}</button>`;
    row.onclick = (e) => { if (e.target.closest('button,input')) return; S.activeLayerId = ly.id; renderLeft(); renderRight(); };
    $('.lname', row).ondblclick = () => A.renameLayer(ly.id);
    $('.vis', row).onclick = () => { ly.visible = !ly.visible; S.dirty = true; emit('visual'); };
    $('.sw', row).oninput = (e) => { ly.color = e.target.value; S.dirty = true; V.needsStrings = true; V.render(); };
    $('.zm', row).onclick = () => { const pts = ly.items.flatMap(i => i.pts); if (pts.length) V.fit(bboxOf(pts)); };
    $('.del', row).onclick = () => A.deleteLayer(ly.id);
    L.appendChild(row);
  }
  const D = $('#dtmList');
  D.innerHTML = S.project.dtms.length ? '' : '<div class="empty">Belum ada DTM.<br>Menu DTM → Buat DTM.</div>';
  const modeName = { shade: 'Warna', shadewire: 'Warna+garis', wire: 'Garis', solid: 'Polos' };
  const next = { shade: 'shadewire', shadewire: 'wire', wire: 'solid', solid: 'shade' };
  for (const d of S.project.dtms) {
    const row = document.createElement('div'); row.className = 'lrow';
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${d.visible ? ICON.eye : ICON.eyeoff}</button>
      <div class="dtm-badge"></div>
      <div class="lname" title="${esc(d.name)} — klik ganda untuk ganti nama"><span>${esc(d.name)}</span><small>${(d.tris.length / 3).toLocaleString('id-ID')} segitiga</small></div>
      <button class="chip mode" title="Gaya tampilan DTM">${modeName[d.mode] || 'Warna'}</button>
      <button class="ib inf" title="Info DTM">${ICON.info}</button>
      <button class="ib del" title="Hapus DTM">${ICON.trash}</button>`;
    $('.lname', row).ondblclick = () => A.renameDTM(d.id);
    $('.vis', row).onclick = () => { d.visible = !d.visible; S.dirty = true; emit('visual'); };
    $('.mode', row).onclick = () => { d.mode = next[d.mode] || 'shade'; S.dirty = true; emit('visual'); };
    $('.inf', row).onclick = () => A.dtmInfo(d.id);
    $('.del', row).onclick = () => A.deleteDTM(d.id);
    D.appendChild(row);
  }
}

let digInfo = null;
function styleBox(sel) {
  const sns = [...new Set(sel.map(x => x.item.sn))];
  const st = styleForSn(sns[0]);
  const eff = effStyle(sel[0].layer, sel[0].item);
  const color = st ? st.color : eff.color;
  return `<h4>Style string ${esc(sns.slice(0, 12).join(', '))}${sns.length > 12 ? '…' : ''} <small class="muted">— berlaku untuk semua string bernomor sama</small></h4>
    <div class="qstyle">
      <label>Warna <input type="color" class="sw" data-q="color" value="${color}"></label>
      <label>Garis <select data-q="line">${LINE_TYPES.map(o => `<option value="${o.value}" ${(st?.line || 'solid') === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>
      <label>Marker <select data-q="marker">${MARKERS.map(o => `<option value="${o.value}" ${(st?.marker || 'none') === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>
      <label class="ck"><input type="checkbox" data-q="lblSn" ${st?.lblSn ? 'checked' : ''}> No.</label>
      <label class="ck"><input type="checkbox" data-q="lblDesc" ${st?.lblDesc ? 'checked' : ''}> Desk</label>
      <label class="ck"><input type="checkbox" data-q="lblZ" ${st?.lblZ ? 'checked' : ''}> Z</label>
    </div>`;
}
function renderRight() {
  const R = $('#props');
  let html = '';
  const sel = selItems();
  if (S.tool === 'measure') {
    const m = T.getMeasure();
    html += `<h3>Ukur</h3>`;
    if (!m || !m.segs.length) html += `<p class="muted">Klik dua titik atau lebih. Snap titik/garis/permukaan berlaku.</p>`;
    else {
      html += `<table class="rep"><tr><th>#</th><th>Datar</th><th>Azimuth</th><th>ΔZ</th><th>Grade</th></tr>` +
        m.segs.map((s, i) => `<tr><td>${i + 1}</td><td>${fmt(s.d, 2)}</td><td>${s.azs}</td><td>${fmt(s.dz, 2)}</td><td>${fmt(s.grade, 1)}%</td></tr>`).join('') + `</table>
        <table class="rep"><tr><td>Total jarak datar</td><td>${fmt(m.total, 3)} m</td></tr><tr><td>Total jarak miring</td><td>${fmt(m.total3d, 3)} m</td></tr></table>`;
    }
  } else if (['line', 'point', 'poly', 'clip'].includes(S.tool) && digInfo) {
    html += `<h3>${S.tool === 'clip' ? 'Batas klip' : 'Menggambar'}</h3><table class="rep"><tr><td>Layer aktif</td><td>${esc(activeLayer().name)}</td></tr><tr><td>Jumlah titik</td><td>${digInfo.n}</td></tr>
      <tr><td>Panjang</td><td>${fmt(digInfo.len, 2)} m</td></tr><tr><td>Titik terakhir</td><td>${fmt(digInfo.last[0], 3)}<br>${fmt(digInfo.last[1], 3)}<br>Z ${fmt(digInfo.last[2], 3)}</td></tr></table>
      <div class="btnrow"><button class="btn primary" id="digDone">Selesai</button>${S.tool === 'line' ? '<button class="btn" id="digClose">Tutup (C)</button>' : ''}<button class="btn" id="digUndo">Hapus titik</button></div>`;
  } else if (sel.length === 1) {
    const s = sel[0];
    const rows = A.stringStatsRows(s.layer, s.item);
    html += `<h3>String terpilih</h3><table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>
      <div class="btnrow wrap">
        <button class="btn" data-a="renum">No. string</button><button class="btn" data-a="selsn">Pilih se-nomor</button><button class="btn" data-a="moveto">Pindah layer</button><button class="btn" data-a="copy">Salin</button>
        ${s.item.type === 'line' ? `<button class="btn" data-a="close">${s.item.closed ? 'Buka' : 'Tutup'}</button><button class="btn" data-a="reverse">Balik arah</button><button class="btn" data-a="offset">Offset</button>` : ''}
        <button class="btn" data-a="type">Jadikan ${s.item.type === 'line' ? 'titik' : 'garis'}</button>
        <button class="btn" data-a="setz">Set Z</button>${s.item.type === 'line' && s.item.closed ? '<button class="btn" data-a="clip-sel">Klip dgn batas ini</button>' : ''}<button class="btn danger" data-a="del">Hapus</button>
      </div>
      ${styleBox(sel)}
      <h4>Titik (${s.item.pts.length}) <small class="muted">— klik baris untuk edit</small></h4>
      <div class="vtable"><table class="rep small"><tr><th>#</th><th>X</th><th>Y</th><th>Z</th><th>Desk.</th></tr>
      ${s.item.pts.slice(0, 500).map((p, i) => `<tr data-i="${i}"><td>${i + 1}</td><td>${(+p[0]).toFixed(3)}</td><td>${(+p[1]).toFixed(3)}</td><td>${(+p[2]).toFixed(3)}</td><td>${esc(p[3] || '')}</td></tr>`).join('')}
      </table>${s.item.pts.length > 500 ? '<p class="muted">Menampilkan 500 titik pertama</p>' : ''}</div>`;
  } else if (sel.length > 1) {
    const nPts = sel.reduce((a, x) => a + x.item.pts.length, 0);
    const sns = [...new Set(sel.map(x => x.item.sn))].sort((a, b) => a - b);
    html += `<h3>${sel.length} string terpilih</h3><table class="rep"><tr><td>Jumlah titik</td><td>${nPts.toLocaleString('id-ID')}</td></tr><tr><td>Nomor string</td><td>${sns.slice(0, 20).join(', ')}${sns.length > 20 ? '…' : ''}</td></tr>
      <tr><td>Layer</td><td>${esc([...new Set(sel.map(x => x.layer.name))].join(', '))}</td></tr></table>
      <div class="btnrow wrap"><button class="btn" data-a="copy">Salin</button><button class="btn" data-a="copyto">Salin ke layer</button><button class="btn" data-a="moveto">Pindah layer</button>
      <button class="btn" data-a="movexyz">Geser XYZ</button><button class="btn" data-a="renum">No. string</button><button class="btn" data-a="setz">Set Z</button><button class="btn" data-a="reverse">Balik arah</button>
      <button class="btn" data-a="clip-sel">Klip dgn batas tertutup ini</button><button class="btn danger" data-a="del">Hapus</button></div>
      ${styleBox(sel)}`;
  } else {
    html += `<h3>Properti</h3><p class="muted">Klik string (alat Pilih) untuk melihat panjang, luas, elevasi, style dan daftar titiknya. Seret area kosong untuk memilih banyak string.</p>`;
  }
  if (S.clip.length) html += `<p class="muted">📋 Clipboard: ${S.clip.length} string (Ctrl+V)</p>`;
  if (S.report.length) {
    html += `<h3>Laporan terakhir</h3>` + S.report.slice(0, 3).map(r => `<details ${r === S.report[0] ? 'open' : ''}><summary>${esc(r.title)} <small>${esc(r.time)}</small></summary>
      <table class="rep">${r.rows.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table></details>`).join('');
  }
  R.innerHTML = html;
  $$('[data-a]', R).forEach(b => b.onclick = () => run(b.dataset.a));
  $$('tr[data-i]', R).forEach(tr => tr.onclick = () => { const s = selected(); if (s) T.editVertex(s.item, +tr.dataset.i); });
  $$('[data-q]', R).forEach(inp => inp.addEventListener('change', () => A.quickStyle({ [inp.dataset.q]: inp.type === 'checkbox' ? inp.checked : inp.value })));
  if ($('#digDone', R)) { $('#digDone').onclick = () => T.finishDigitize(true); if ($('#digClose')) $('#digClose').onclick = () => T.finishDigitize(true, true); $('#digUndo').onclick = () => T.undoLastPoint(); }
}

let sectionData = null;
function renderSection() {
  const p = $('#sectionPanel');
  if (!S.section) { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  const cs = getComputedStyle(document.documentElement);
  drawSection($('#secCanvas'), sectionData, { bg: cs.getPropertyValue('--canvas-bg').trim(), grid: cs.getPropertyValue('--grid').trim(), gridText: cs.getPropertyValue('--grid-text').trim(), text: cs.getPropertyValue('--text').trim() });
}
function refreshSection() { sectionData = S.section ? computeSection() : null; renderSection(); }

function updateTitle() {
  $('#projName').textContent = S.project.name + (S.dirty ? ' •' : '');
  document.title = `MineGeo — ${S.project.name}${S.dirty ? ' *' : ''}`;
  $('#stCount').textContent = `${S.project.layers.length} layer • ${S.project.dtms.length} DTM • warna: ${S.settings.colorMode === 'style' ? 'style' : 'layer'}`;
}

on('changed', () => { S.dirty = true; T.invalidateProj(); V.needsRebuild = true; V.render(); renderLeft(); renderRight(); updateTitle(); if (S.section) refreshSection(); });
on('visual', () => { V.needsRebuild = true; V.render(); renderLeft(); updateTitle(); if (S.section) refreshSection(); });
on('styles', () => { S.dirty = true; invalidateStyles(); V.needsStrings = true; V.render(); renderRight(); updateTitle(); });
on('imported', () => { S.dirty = true; V.ensureOrigin(); V.needsRebuild = true; renderLeft(); renderRight(); updateTitle(); V.fit(); });
on('project', () => { invalidateStyles(); V.resetOrigin(); V.needsRebuild = true; renderLeft(); renderRight(); updateTitle(); V.setView('plan'); V.fit(); refreshSection(); $('#zVal').value = S.settings.defaultZ; syncLabelBtns(); syncSnapBtns(); });
on('selection', () => { renderRight(); V.render(); });
on('clipboard', renderRight);
on('title', updateTitle);
on('report', renderRight);
on('settings', () => { V.needsRebuild = true; V.render(); refreshSection(); $('#zVal').value = S.settings.defaultZ; });
on('section', () => { setTool('select'); refreshSection(); V.render(); toast('Penampang dibuat. Klik "Lihat di jendela" untuk melihat tegak lurus garis A–B.', 'ok'); });
on('dig', (d) => { digInfo = d; renderRight(); });
on('measure', () => renderRight());
on('clip-request', (poly) => A.clipDialog(poly));
on('renumber-request', (hit) => A.renumberDialog(hit));
on('cursor', (c) => {
  $('#stX').textContent = 'X ' + c.x.toFixed(3);
  $('#stY').textContent = 'Y ' + c.y.toFixed(3);
  $('#stZ').textContent = 'Z ' + (c.z == null ? '—' : (+c.z).toFixed(3));
  const sb = $('#stSnap'); sb.textContent = c.snap ? ({ point: 'SNAP TITIK', line: 'SNAP GARIS', surface: 'SNAP PERMUKAAN' }[c.snap] || '') : '';
  sb.style.visibility = c.snap && c.snap !== 'plane' ? 'visible' : 'hidden';
});

function onKey(e) {
  if (isModalOpen()) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    const map = { s: e.shiftKey ? 'saveas' : 'save', o: 'open', z: 'undo', y: 'redo', c: 'copy', v: e.shiftKey ? 'paste2' : 'paste', a: 'sellayer', g: 'goto' };
    if (map[k]) { e.preventDefault(); run(map[k]); }
    return;
  }
  const dig = ['line', 'point', 'poly', 'clip'].includes(S.tool);
  if (k === 'escape') {
    if (dig) T.finishDigitize(false);
    else if (S.tool !== 'select') { T.resetTemp(); if (S.tool === 'measure') renderRight(); else setTool('select'); }
    else { S.sel = []; emit('selection'); }
    return;
  }
  if (k === 'enter' && dig) { T.finishDigitize(true); return; }
  if (k === 'backspace' && (dig || S.tool === 'measure')) { e.preventDefault(); T.undoLastPoint(); return; }
  if (k === 'c' && S.tool === 'line') { T.finishDigitize(true, true); return; }
  if (k === 'k') { T.typeCoordinate(); return; }
  if (k === 'delete') { run('del'); return; }
  if (k === 'f1') { e.preventDefault(); run('help'); return; }
  if (k === 'home' || k === '1') { V.setView('plan'); return; }
  const views = { '2': 'n', '3': 'e', '4': 's', '5': 'iso' };
  if (views[k]) { V.setView(views[k]); return; }
  if (k === 'arrowleft') { e.preventDefault(); V.setAngles(V.az + 5, V.el); return; }
  if (k === 'arrowright') { e.preventDefault(); V.setAngles(V.az - 5, V.el); return; }
  if (k === 'arrowup') { e.preventDefault(); V.setAngles(V.az, V.el - 5); return; }
  if (k === 'arrowdown') { e.preventDefault(); V.setAngles(V.az, V.el + 5); return; }
  if (k === 'pageup') { V.zoomAt(V.W / 2, V.H / 2, 1.25); return; }
  if (k === 'pagedown') { V.zoomAt(V.W / 2, V.H / 2, 0.8); return; }
  const tools = { v: 'select', o: 'orbit', t: 'pivot', p: 'point', l: 'line', g: 'poly', w: 'vmove', i: 'vins', d: 'vdel', e: 'sdel', b: 'brk', j: 'join', n: 'renum', m: 'measure', s: 'section' };
  if (tools[k]) { setTool(tools[k]); return; }
  if (k === 'f') run('fit');
}

async function requestClose() { if (await A.confirmDiscard()) { if (api) api.forceClose(); else window.close(); } }

function setupDrop() {
  const ov = $('#dropOverlay');
  window.addEventListener('dragover', e => { e.preventDefault(); ov.classList.add('show'); });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) ov.classList.remove('show'); });
  window.addEventListener('drop', async e => {
    e.preventDefault(); ov.classList.remove('show');
    for (const f of [...e.dataTransfer.files]) {
      const ext = f.name.split('.').pop().toLowerCase();
      const obj = { name: f.name, path: null, text: await f.text() };
      if (ext === 'mgp') await A.openProject(null, obj);
      else if (ext === 'str') await A.importSTR([obj]);
      else if (ext === 'dxf') await A.importDXF([obj]);
      else if (ext === 'gpx') await A.importGPX([obj]);
      else if (['csv', 'txt', 'xyz', 'pts'].includes(ext)) await A.importCSV([obj]);
      else toast(`Format .${ext} belum didukung lewat drag & drop`, 'warn');
    }
  });
}
function setupSection() {
  const sp = $('#secSplit'), panel = $('#sectionPanel');
  let y0 = null, h0 = 0;
  sp.onmousedown = (e) => { y0 = e.clientY; h0 = panel.getBoundingClientRect().height; e.preventDefault(); };
  window.addEventListener('mousemove', (e) => { if (y0 == null) return; panel.style.height = Math.max(120, Math.min(window.innerHeight * 0.7, h0 - (e.clientY - y0))) + 'px'; renderSection(); });
  window.addEventListener('mouseup', () => { y0 = null; });
  const applySlab = () => { if (S.section && $('#secSlab').checked) V.setSlab(S.section.A, S.section.B, Math.max(0.1, parseFloat($('#secSlabW').value) || 25)); else V.setSlab(null); T.invalidateProj(); };
  $('#secSlab').onchange = applySlab; $('#secSlabW').onchange = applySlab;
  on('section', () => { if ($('#secSlab').checked) applySlab(); });
  $('#secClose').onclick = () => { S.section = null; $('#secSlab').checked = false; V.setSlab(null); renderSection(); V.render(); };
  $('#secPng').onclick = () => A.exportPNG($('#secCanvas').toDataURL('image/png'), (S.project.name || 'minegeo') + '-penampang.png');
  $('#secVe').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.vexag = v > 0 ? v : 1; renderSection(); };
  $('#secView').onclick = () => { if (!S.section) return; $('#secSlab').checked = true; applySlab(); const ext = extent(true); V.viewSection(S.section.A, S.section.B, ext ? (ext[4] + ext[5]) / 2 : 0); };
  new ResizeObserver(() => renderSection()).observe(panel);
}

function init() {
  let theme = 'dark'; try { theme = localStorage.getItem('mg-theme') || 'dark'; } catch { }
  document.documentElement.dataset.theme = theme; S.settings.theme = theme;
  buildMenus($('#menubar'), MENUS, run);
  V = new GView($('#views'));
  buildToolbar();
  $('#btnTheme').onclick = () => run('theme');
  $('#btnAbout').onclick = () => run('about'); $('#btnAbout').innerHTML = ICON.info;
  $('#addLayer').innerHTML = ICON.plus; $('#addLayer').onclick = () => A.newLayer();
  $('#addDTM').innerHTML = ICON.plus; $('#addDTM').onclick = () => A.createDTM();
  $('#projName').ondblclick = () => A.renameProject();
  T.initTools(V);
  applyTheme(theme);
  setTool('select');
  renderLeft(); renderRight(); updateTitle();
  document.addEventListener('keydown', onKey);
  setupDrop(); setupSection();
  if (api) {
    api.onCloseRequest(requestClose);
    api.onOpenProject((p) => A.openProject(p));
    api.startupFile().then(p => { if (p) A.openProject(p); }).catch(() => { });
  } else window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.__mg = { S, V, run, emit, A, T };
}
window.addEventListener('DOMContentLoaded', init);
