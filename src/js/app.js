// MineGeo - aplikasi utama (renderer)
import { S, on, emit, getLayer, getDTM, selected, activeLayer, checkpoint, undo, redo } from './state.js';
import { View2D } from './view2d.js';
import { View3D } from './view3d.js';
import * as T from './tools.js';
import * as A from './actions.js';
import { computeSection, drawSection } from './section.js';
import { $, $$, esc, fmt, toast, buildMenus, isModalOpen, message } from './ui.js';
import { bboxOf } from './geom.js';

const api = window.mg || null;

// ---------- ikon ----------
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  select: I('<path d="M5 3l14 8-6 2-3 6z"/>'),
  line: I('<path d="M4 18l6-9 5 5 5-9"/><circle cx="4" cy="18" r="1.6"/><circle cx="10" cy="9" r="1.6"/><circle cx="15" cy="14" r="1.6"/><circle cx="20" cy="5" r="1.6"/>'),
  points: I('<circle cx="6" cy="7" r="2"/><circle cx="17" cy="6" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="18" cy="16" r="2"/>'),
  measure: I('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
  section: I('<path d="M3 20h18"/><path d="M3 16l4-6 4 3 4-7 6 6"/>'),
  fit: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
  redo: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
  snap: I('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeoff: I('<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.7M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 004.4-1"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'),
  save: I('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h8V3M8 21v-7h8v7"/>'),
  open: I('<path d="M3 7h6l2 2h10v10H3z"/>'),
  layers: I('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  key: I('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>')
};

// ---------- tema ----------
function applyTheme(t) {
  S.settings.theme = t;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('mg-theme', t); } catch { }
  $('#btnTheme').innerHTML = t === 'dark' ? ICON.sun : ICON.moon;
  if (v2d) { v2d.readTheme(); v2d.draw(); }
  if (v3d) v3d.markDirty();
  renderSection();
}

let v2d, v3d;

// ---------- menu ----------
const MENUS = [
  { label: 'File', items: [
    { label: 'Proyek baru', cmd: 'new' }, { label: 'Buka proyek…', cmd: 'open', key: 'Ctrl+O' },
    { label: 'Simpan', cmd: 'save', key: 'Ctrl+S' }, { label: 'Simpan sebagai…', cmd: 'saveas', key: 'Ctrl+Shift+S' }, '-',
    { label: 'Ganti nama proyek', cmd: 'rename' }, { label: 'Simpan gambar tampilan (PNG)', cmd: 'png' }, '-',
    { label: 'Keluar', cmd: 'quit' }] },
  { label: 'Impor', items: [
    { label: 'String Surpac (.str)', cmd: 'imp-str' }, { label: 'AutoCAD DXF (.dxf)', cmd: 'imp-dxf' },
    { label: 'Titik CSV / TXT / XYZ', cmd: 'imp-csv' }, { label: 'GPS GPX (→ UTM)', cmd: 'imp-gpx' }] },
  { label: 'Ekspor', items: [
    { label: 'Layer aktif → STR Surpac', cmd: 'exp-str' }, { label: 'Layer & DTM → DXF', cmd: 'exp-dxf' },
    { label: 'Semua layer tampil → CSV', cmd: 'exp-csv' }, { label: 'Titik DTM → STR', cmd: 'exp-dtmstr' }] },
  { label: 'Edit', items: [
    { label: 'Undo', cmd: 'undo', key: 'Ctrl+Z' }, { label: 'Redo', cmd: 'redo', key: 'Ctrl+Y' }, '-',
    { label: 'Layer baru', cmd: 'layer-new' }, { label: 'Hapus objek terpilih', cmd: 'del', key: 'Del' },
    { label: 'Offset string (jenjang)', cmd: 'offset' }, { label: 'Set / drape elevasi string', cmd: 'setz' }, '-',
    { label: 'Ketik koordinat (saat digitize)', cmd: 'typecoord', key: 'K' }] },
  { label: 'DTM', items: [
    { label: 'Buat DTM (TIN) dari layer', cmd: 'dtm-new' }, { label: 'Buat kontur', cmd: 'contour' }, { label: 'Info DTM', cmd: 'dtm-info' }] },
  { label: 'Analisis', items: [
    { label: 'Volume cut / fill', cmd: 'vol' }, { label: 'Volume stockpile', cmd: 'vol-sp' }, '-',
    { label: 'Penampang (section)', cmd: 'tool-section', key: 'S' }, { label: 'Ukur jarak & azimuth', cmd: 'tool-measure', key: 'M' },
    { label: 'Pergi ke koordinat', cmd: 'goto', key: 'G' }] },
  { label: 'Tampilan', items: [
    { label: 'Zoom ke semua data', cmd: 'fit', key: 'F' }, { label: 'Plan 2D / 3D', cmd: 'toggle-view', key: 'Tab' }, '-',
    { label: '3D: tampak atas', cmd: '3d-top' }, { label: '3D: tampak selatan', cmd: '3d-south' }, { label: '3D: isometrik', cmd: '3d-iso' }, '-',
    { label: 'Label titik on/off', cmd: 'labels' }, { label: 'Grid on/off', cmd: 'grid' }, { label: 'Tema gelap / terang', cmd: 'theme' },
    { label: 'Pengaturan…', cmd: 'settings' }] },
  { label: 'Bantuan', items: [{ label: 'Panduan singkat', cmd: 'help', key: 'F1' }, { label: 'Tentang MineGeo', cmd: 'about' }] }
];

async function run(cmd) {
  switch (cmd) {
    case 'new': return A.newProject();
    case 'open': return A.openProject();
    case 'save': return A.saveProject(false);
    case 'saveas': return A.saveProject(true);
    case 'rename': return A.renameProject();
    case 'png': return A.exportPNG(S.view === '3d' ? v3d.png() : v2d.cv.toDataURL('image/png'), (S.project.name || 'minegeo') + (S.view === '3d' ? '-3d' : '-plan') + '.png');
    case 'quit': return requestClose();
    case 'imp-str': return A.importSTR(); case 'imp-dxf': return A.importDXF();
    case 'imp-csv': return A.importCSV(); case 'imp-gpx': return A.importGPX();
    case 'exp-str': return A.exportSTRActive(); case 'exp-dxf': return A.exportDXFAll();
    case 'exp-csv': return A.exportCSVAll(); case 'exp-dtmstr': return A.exportDTMasSTR();
    case 'undo': if (undo()) { emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-undo'); return;
    case 'redo': if (redo()) { emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-redo'); return;
    case 'layer-new': return A.newLayer();
    case 'del': return A.deleteSelected();
    case 'offset': return A.offsetSel();
    case 'setz': if (!selected()) { toast('Pilih string terlebih dulu', 'warn'); return; } return A.setSelZ();
    case 'typecoord': if (S.tool !== 'line' && S.tool !== 'points') setTool('line'); return T.typeCoordinate();
    case 'dtm-new': return A.createDTM(); case 'contour': return A.makeContours(); case 'dtm-info': return A.dtmInfo();
    case 'vol': return A.volume(false); case 'vol-sp': return A.volume(true);
    case 'tool-section': setView('2d'); return setTool('section');
    case 'tool-measure': setView('2d'); return setTool('measure');
    case 'goto': setView('2d'); return A.gotoCoord(v2d);
    case 'fit': if (S.view === '3d') v3d.fit(); else v2d.fit(); return;
    case 'toggle-view': return setView(S.view === '2d' ? '3d' : '2d');
    case '3d-top': setView('3d'); return v3d.view('top');
    case '3d-south': setView('3d'); return v3d.view('south');
    case '3d-iso': setView('3d'); return v3d.view('iso');
    case 'labels': S.settings.labels = !S.settings.labels; v2d.draw(); return;
    case 'grid': S.settings.grid = !S.settings.grid; v2d.draw(); return;
    case 'theme': return applyTheme(S.settings.theme === 'dark' ? 'light' : 'dark');
    case 'settings': return A.settingsDialog();
    case 'help': return A.help();
    case 'about': return A.about();
  }
}

// ---------- toolbar ----------
const TOOLS = [
  ['select', 'Pilih / edit (V)'], ['line', 'Digitize garis (L)'], ['points', 'Digitize titik (P)'],
  ['measure', 'Ukur jarak & azimuth (M)'], ['section', 'Penampang (S)']
];
function buildToolbar() {
  const tb = $('#toolbar');
  tb.innerHTML = '';
  const grp = (cls) => { const g = document.createElement('div'); g.className = 'tgroup ' + (cls || ''); tb.appendChild(g); return g; };
  const btn = (g, icon, title, fn, id) => { const b = document.createElement('button'); b.className = 'tbtn'; b.title = title; b.innerHTML = icon; b.onclick = fn; if (id) b.id = id; g.appendChild(b); return b; };
  const g0 = grp();
  btn(g0, ICON.open, 'Buka proyek (Ctrl+O)', () => run('open'));
  btn(g0, ICON.save, 'Simpan proyek (Ctrl+S)', () => run('save'));
  const g1 = grp();
  TOOLS.forEach(([t, title]) => { const b = btn(g1, ICON[t], title, () => { setView('2d'); setTool(t); }); b.dataset.tool = t; });
  const g2 = grp();
  btn(g2, ICON.snap, 'Snap ke vertex', () => { S.settings.snap = !S.settings.snap; $('#btnSnap').classList.toggle('on', S.settings.snap); }, 'btnSnap').classList.toggle('on', S.settings.snap);
  btn(g2, ICON.key, 'Ketik koordinat (K)', () => run('typecoord'));
  btn(g2, ICON.fit, 'Zoom ke semua (F)', () => run('fit'));
  btn(g2, ICON.undo, 'Undo (Ctrl+Z)', () => run('undo'));
  btn(g2, ICON.redo, 'Redo (Ctrl+Y)', () => run('redo'));
  const g3 = grp('zgroup');
  g3.innerHTML = `<span class="lbl">Z digitize</span>
    <select id="zMode" title="Sumber elevasi saat digitize"><option value="const">Konstan</option><option value="dtm">Dari DTM</option></select>
    <input id="zVal" type="number" step="any" title="Z default" value="${S.settings.defaultZ}">`;
  $('#zMode').onchange = (e) => { S.settings.zMode = e.target.value; $('#zVal').disabled = e.target.value === 'dtm'; };
  $('#zVal').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.defaultZ = isFinite(v) ? v : 0; };
  const g4 = grp('views');
  g4.innerHTML = `<button class="vtab" data-view="2d">Plan 2D</button><button class="vtab" data-view="3d">3D</button>`;
  $$('.vtab', g4).forEach(b => b.onclick = () => setView(b.dataset.view));
}

function setTool(t) {
  T.setTool(t);
}
on('tool', (t) => {
  $$('.tbtn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  $('#hint').textContent = T.HINTS[t] || '';
  v2d.cv.style.cursor = t === 'select' ? 'default' : 'crosshair';
  renderRight();
});

function setView(v) {
  S.view = v;
  $$('.vtab').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  $('#c2dWrap').style.display = v === '2d' ? '' : 'none';
  $('#v3d').style.display = v === '3d' ? '' : 'none';
  v3d.show(v === '3d');
  if (v === '2d') v2d.resize();
}

// ---------- panel kiri ----------
function renderLeft() {
  const L = $('#layerList');
  L.innerHTML = S.project.layers.length ? '' : '<div class="empty">Belum ada layer.<br>Impor data atau klik + untuk membuat layer.</div>';
  for (const ly of S.project.layers) {
    const n = ly.items.reduce((a, i) => a + i.pts.length, 0);
    const row = document.createElement('div');
    row.className = 'lrow' + (ly.id === S.activeLayerId ? ' active' : '');
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${ly.visible ? ICON.eye : ICON.eyeoff}</button>
      <input type="color" class="sw" value="${ly.color}" title="Warna layer">
      <div class="lname" title="${esc(ly.name)} — klik ganda untuk ganti nama"><span>${esc(ly.name)}</span><small>${ly.items.length} string • ${n.toLocaleString('id-ID')} titik</small></div>
      <button class="ib zm" title="Zoom ke layer">${ICON.fit}</button>
      <button class="ib del" title="Hapus layer">${ICON.trash}</button>`;
    row.onclick = (e) => { if (e.target.closest('button,input')) return; S.activeLayerId = ly.id; renderLeft(); };
    $('.lname', row).ondblclick = () => A.renameLayer(ly.id);
    $('.vis', row).onclick = () => { ly.visible = !ly.visible; S.dirty = true; emit('visual'); };
    $('.sw', row).oninput = (e) => { ly.color = e.target.value; S.dirty = true; v2d.draw(); v3d.markDirty(); };
    $('.zm', row).onclick = () => { const pts = ly.items.flatMap(i => i.pts); if (pts.length) { setView('2d'); v2d.fit(bboxOf(pts)); } };
    $('.del', row).onclick = () => A.deleteLayer(ly.id);
    L.appendChild(row);
  }
  const D = $('#dtmList');
  D.innerHTML = S.project.dtms.length ? '' : '<div class="empty">Belum ada DTM.<br>Menu DTM → Buat DTM.</div>';
  const modeName = { fill: 'Warna', wire: 'Garis', both: 'Warna+garis' };
  for (const d of S.project.dtms) {
    const row = document.createElement('div'); row.className = 'lrow';
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${d.visible ? ICON.eye : ICON.eyeoff}</button>
      <div class="dtm-badge"></div>
      <div class="lname" title="${esc(d.name)} — klik ganda untuk ganti nama"><span>${esc(d.name)}</span><small>${(d.tris.length / 3).toLocaleString('id-ID')} segitiga</small></div>
      <button class="chip mode" title="Gaya tampilan">${modeName[d.mode] || 'Warna'}</button>
      <button class="ib inf" title="Info DTM">${ICON.info}</button>
      <button class="ib del" title="Hapus DTM">${ICON.trash}</button>`;
    $('.lname', row).ondblclick = () => A.renameDTM(d.id);
    $('.vis', row).onclick = () => { d.visible = !d.visible; S.dirty = true; T.invalidateZ(); emit('visual'); };
    $('.mode', row).onclick = () => { d.mode = d.mode === 'fill' ? 'wire' : d.mode === 'wire' ? 'both' : 'fill'; S.dirty = true; emit('visual'); };
    $('.inf', row).onclick = () => A.dtmInfo(d.id);
    $('.del', row).onclick = () => A.deleteDTM(d.id);
    D.appendChild(row);
  }
}

// ---------- panel kanan ----------
let digInfo = null, measure = null;
function renderRight() {
  const R = $('#props');
  let html = '';
  const sel = selected();
  if (S.tool === 'measure') {
    const m = T.getMeasure();
    html += `<h3>Ukur</h3>`;
    if (!m || !m.segs.length) html += `<p class="muted">Klik dua titik atau lebih di peta.</p>`;
    else {
      html += `<table class="rep"><tr><th>#</th><th>Jarak</th><th>Azimuth</th><th>ΔZ</th></tr>` +
        m.segs.map((s, i) => `<tr><td>${i + 1}</td><td>${fmt(s.d, 2)}</td><td>${s.azs}</td><td>${fmt(s.dz, 2)}</td></tr>`).join('') + `</table>
        <table class="rep"><tr><td>Total jarak datar</td><td>${fmt(m.total, 3)} m</td></tr><tr><td>Total jarak miring</td><td>${fmt(m.total3d, 3)} m</td></tr>
        <tr><td>Grade segmen terakhir</td><td>${fmt(m.segs[m.segs.length - 1].grade, 2)} %</td></tr></table>`;
    }
  } else if ((S.tool === 'line' || S.tool === 'points') && digInfo) {
    html += `<h3>Digitize</h3><table class="rep"><tr><td>Layer</td><td>${esc(activeLayer().name)}</td></tr><tr><td>Jumlah titik</td><td>${digInfo.n}</td></tr>
      <tr><td>Panjang</td><td>${fmt(digInfo.len, 2)} m</td></tr><tr><td>Titik terakhir</td><td>${fmt(digInfo.last[0], 3)}<br>${fmt(digInfo.last[1], 3)}<br>Z ${fmt(digInfo.last[2], 3)}</td></tr></table>
      <div class="btnrow"><button class="btn primary" id="digDone">Selesai</button><button class="btn" id="digClose">Tutup (C)</button><button class="btn" id="digUndo">Hapus titik</button></div>`;
  } else if (sel) {
    const rows = A.stringStatsRows(sel.layer, sel.item);
    html += `<h3>String terpilih</h3><table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>
      <div class="btnrow wrap">
        <button class="btn" data-a="sn">No. string</button><button class="btn" data-a="layer">Pindah layer</button>
        ${sel.item.type === 'line' ? `<button class="btn" data-a="close">${sel.item.closed ? 'Buka' : 'Tutup'}</button><button class="btn" data-a="rev">Balik arah</button><button class="btn" data-a="offset">Offset</button>` : ''}
        <button class="btn" data-a="type">Jadikan ${sel.item.type === 'line' ? 'titik' : 'garis'}</button>
        <button class="btn" data-a="z">Set Z</button><button class="btn danger" data-a="del">Hapus</button>
      </div>
      <h4>Titik (${sel.item.pts.length})</h4>
      <div class="vtable"><table class="rep small"><tr><th>#</th><th>X</th><th>Y</th><th>Z</th><th>Desk.</th></tr>
      ${sel.item.pts.slice(0, 500).map((p, i) => `<tr data-i="${i}" title="Klik untuk edit"><td>${i + 1}</td><td>${(+p[0]).toFixed(3)}</td><td>${(+p[1]).toFixed(3)}</td><td>${(+p[2]).toFixed(3)}</td><td>${esc(p[3] || '')}</td></tr>`).join('')}
      </table>${sel.item.pts.length > 500 ? '<p class="muted">Menampilkan 500 titik pertama</p>' : ''}</div>`;
  } else {
    html += `<h3>Properti</h3><p class="muted">Klik sebuah string di peta (alat Pilih) untuk melihat panjang, luas, elevasi dan daftar titiknya.</p>`;
  }
  if (S.report.length) {
    html += `<h3>Laporan terakhir</h3>` + S.report.slice(0, 3).map(r => `<details ${r === S.report[0] ? 'open' : ''}><summary>${esc(r.title)} <small>${esc(r.time)}</small></summary>
      <table class="rep">${r.rows.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table></details>`).join('');
  }
  R.innerHTML = html;
  const act = { sn: A.setSelSn, layer: A.moveSelToLayer, close: A.toggleClosed, rev: A.reverseSel, offset: A.offsetSel, type: A.toggleType, z: A.setSelZ, del: A.deleteSelected };
  $$('[data-a]', R).forEach(b => b.onclick = () => act[b.dataset.a]());
  $$('tr[data-i]', R).forEach(tr => tr.onclick = () => { const s = selected(); if (s) T.editVertex(s.item, +tr.dataset.i); });
  if ($('#digDone', R)) { $('#digDone').onclick = () => T.finishDigitize(true); $('#digClose').onclick = () => T.finishDigitize(true, true); $('#digUndo').onclick = () => T.undoLastPoint(); }
}

// ---------- penampang ----------
let sectionData = null;
function renderSection() {
  const p = $('#sectionPanel');
  if (!S.section) { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  const cs = getComputedStyle(document.documentElement);
  drawSection($('#secCanvas'), sectionData, { bg: cs.getPropertyValue('--canvas-bg').trim(), grid: cs.getPropertyValue('--grid').trim(), gridText: cs.getPropertyValue('--grid-text').trim(), text: cs.getPropertyValue('--text').trim() });
}
function refreshSection() { sectionData = S.section ? computeSection() : null; renderSection(); }

// ---------- judul & status ----------
function updateTitle() {
  $('#projName').textContent = S.project.name + (S.dirty ? ' •' : '');
  document.title = `MineGeo — ${S.project.name}${S.dirty ? ' *' : ''}`;
  const nL = S.project.layers.length, nD = S.project.dtms.length;
  $('#stCount').textContent = `${nL} layer • ${nD} DTM`;
}

// ---------- event ----------
on('changed', () => { S.dirty = true; T.invalidateZ(); v2d.draw(); v3d.markDirty(); renderLeft(); renderRight(); updateTitle(); if (S.section) refreshSection(); });
on('visual', () => { v2d.draw(); v3d.markDirty(); renderLeft(); updateTitle(); if (S.section) refreshSection(); });
on('imported', () => { S.dirty = true; renderLeft(); renderRight(); updateTitle(); v3d.needFit = true; v3d.markDirty(); v2d.fit(); T.invalidateZ(); });
on('project', () => { T.invalidateZ(); renderLeft(); renderRight(); updateTitle(); v3d.needFit = true; v3d.markDirty(); v2d.fit(); refreshSection(); $('#zVal').value = S.settings.defaultZ; });
on('selection', () => { renderRight(); v2d.draw(); });
on('title', updateTitle);
on('report', renderRight);
on('settings', () => { v2d.draw(); v3d.markDirty(); refreshSection(); $('#zVal').value = S.settings.defaultZ; });
on('section', () => { setTool('select'); refreshSection(); v2d.resize(); toast('Penampang dibuat. Garis A–B bisa dibuat ulang dengan alat Penampang.', 'ok'); });
on('dig', (d) => { digInfo = d; renderRight(); });
on('measure', () => renderRight());
on('cursor', (c) => {
  $('#stX').textContent = 'X ' + c.x.toFixed(3);
  $('#stY').textContent = 'Y ' + c.y.toFixed(3);
  $('#stZ').textContent = 'Z ' + (c.z == null ? '—' : c.z.toFixed(3));
  $('#stSnap').style.visibility = c.snap ? 'visible' : 'hidden';
});

// ---------- keyboard ----------
function onKey(e) {
  if (isModalOpen()) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (k === 's') { e.preventDefault(); run(e.shiftKey ? 'saveas' : 'save'); }
    else if (k === 'o') { e.preventDefault(); run('open'); }
    else if (k === 'z') { e.preventDefault(); run('undo'); }
    else if (k === 'y') { e.preventDefault(); run('redo'); }
    return;
  }
  const dig = S.tool === 'line' || S.tool === 'points';
  if (k === 'escape') { if (dig) T.finishDigitize(false); else if (S.tool !== 'select') { T.resetTemp(); if (S.tool === 'measure') renderRight(); else setTool('select'); } else { S.sel = null; emit('selection'); } return; }
  if (k === 'enter' && dig) { T.finishDigitize(true); return; }
  if (k === 'backspace' && dig) { e.preventDefault(); T.undoLastPoint(); return; }
  if (k === 'c' && S.tool === 'line') { T.finishDigitize(true, true); return; }
  if (k === 'k') { run('typecoord'); return; }
  if (k === 'delete') { run('del'); return; }
  if (k === 'tab') { e.preventDefault(); run('toggle-view'); return; }
  if (k === 'f1') { e.preventDefault(); run('help'); return; }
  const map = { v: 'select', l: 'line', p: 'points', m: 'measure', s: 'section' };
  if (map[k]) { setView('2d'); setTool(map[k]); return; }
  if (k === 'f') run('fit');
  if (k === 'g') run('goto');
}

// ---------- tutup aplikasi ----------
async function requestClose() {
  if (await A.confirmDiscard()) { if (api) api.forceClose(); else window.close(); }
}

// ---------- drag & drop file ----------
function setupDrop() {
  const ov = $('#dropOverlay');
  window.addEventListener('dragover', e => { e.preventDefault(); ov.classList.add('show'); });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) ov.classList.remove('show'); });
  window.addEventListener('drop', async e => {
    e.preventDefault(); ov.classList.remove('show');
    const files = [...e.dataTransfer.files];
    for (const f of files) {
      const ext = f.name.split('.').pop().toLowerCase();
      const obj = { name: f.name, path: null, text: await f.text() };
      if (ext === 'mgp') await A.openProject(null, obj);
      else if (ext === 'str') await A.importSTR([obj]);
      else if (ext === 'dxf') await A.importDXF([obj]);
      else if (ext === 'gpx') await A.importGPX([obj]);
      else if (['csv', 'txt', 'xyz', 'pts'].includes(ext)) await A.importCSV([obj]);
      else toast(`Format .${ext} belum didukung`, 'warn');
    }
  });
}

// ---------- resize panel penampang ----------
function setupSplitter() {
  const sp = $('#secSplit'), panel = $('#sectionPanel');
  let y0 = null, h0 = 0;
  sp.onmousedown = (e) => { y0 = e.clientY; h0 = panel.getBoundingClientRect().height; e.preventDefault(); };
  window.addEventListener('mousemove', (e) => { if (y0 == null) return; panel.style.height = Math.max(120, Math.min(window.innerHeight * 0.7, h0 - (e.clientY - y0))) + 'px'; renderSection(); });
  window.addEventListener('mouseup', () => { if (y0 != null) { y0 = null; v2d.resize(); } });
  $('#secClose').onclick = () => { S.section = null; renderSection(); v2d.resize(); };
  $('#secPng').onclick = () => A.exportPNG($('#secCanvas').toDataURL('image/png'), (S.project.name || 'minegeo') + '-penampang.png');
  $('#secVe').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.vexag = v > 0 ? v : 1; renderSection(); };
  new ResizeObserver(() => renderSection()).observe(panel);
}

// ---------- start ----------
function init() {
  let theme = 'dark'; try { theme = localStorage.getItem('mg-theme') || 'dark'; } catch { }
  document.documentElement.dataset.theme = theme; S.settings.theme = theme;
  buildMenus($('#menubar'), MENUS, run);
  buildToolbar();
  $('#btnTheme').onclick = () => run('theme');
  $('#btnAbout').onclick = () => run('about');
  $('#btnAbout').innerHTML = ICON.info;
  $('#addLayer').innerHTML = ICON.plus; $('#addLayer').onclick = () => A.newLayer();
  $('#addDTM').innerHTML = ICON.plus; $('#addDTM').onclick = () => A.createDTM();
  $('#projName').ondblclick = () => A.renameProject();
  v2d = new View2D($('#c2d'));
  v3d = new View3D($('#v3d'));
  T.initTools(v2d);
  applyTheme(theme);
  setView('2d'); setTool('select');
  renderLeft(); renderRight(); updateTitle();
  document.addEventListener('keydown', onKey);
  setupDrop(); setupSplitter();
  if (api) {
    api.onCloseRequest(requestClose);
    api.onOpenProject((p) => A.openProject(p));
    api.startupFile().then(p => { if (p) A.openProject(p); });
  } else {
    window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  }
  window.__mg = { S, v2d, v3d, run, emit, A }; // untuk uji / diagnosa
}

window.addEventListener('DOMContentLoaded', init);
