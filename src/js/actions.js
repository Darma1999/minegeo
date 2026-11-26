// MineGeo - perintah: file, impor/ekspor, DTM, kontur, volume, dsb.
import { S, emit, addLayer, addItem, addDTM, getLayer, getDTM, activeLayer, checkpoint, serialize, loadProject, resetProject, selected, selItems, setSel, undo, redo, extent } from './state.js';
import * as E from './edit.js';
import { parseSSI, newStyle, autoStyles, invalidateStyles, setStyleForSn, LINE_TYPES, MARKERS } from './styles.js';
import { dtmStyle, PALETTES, DTM_DEFAULT } from './dtmstyle.js';
import { fC, fD, fA } from './prec.js';
import * as IO from './io.js';
import { buildTIN, contours, TinIndex, volumeExact, tinStats, polyArea, polyLength, bboxOf } from './geom.js';
import { form, message, toast, esc, fmt } from './ui.js';

const api = window.mg || null;
const baseName = (n) => n.replace(/\.[^.]+$/, '');

// ---------- helper ----------
function closedStrings() {
  const out = [];
  for (const ly of S.project.layers) for (const it of ly.items) if (it.type === 'line' && it.closed && it.pts.length > 2)
    out.push({ value: `${ly.id}:${it.id}`, label: `${ly.name} / string ${it.sn} (${it.pts.length} titik, luas ${fmt(polyArea(it.pts), 1)} m²)`, item: it });
  return out;
}
function itemByKey(key) {
  if (!key) return null;
  const [l, i] = key.split(':').map(Number);
  return getLayer(l)?.items.find(x => x.id === i) || null;
}
function dtmOptions() { return S.project.dtms.map(d => ({ value: String(d.id), label: d.name })); }
function report(title, rows, extraHtml = '') {
  const html = `<table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>${extraHtml}`;
  S.report.unshift({ title, rows, time: new Date().toLocaleString('id-ID') });
  emit('report');
  return html;
}
async function saveText(defaultPath, filters, text) {
  if (!api) { // mode browser (uji)
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = defaultPath; a.click(); return defaultPath;
  }
  return api.saveFile({ defaultPath, filters, text });
}
async function openText(filters, multi = true, title) {
  if (!api) {
    return new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = multi;
      inp.accept = filters.flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => res(await Promise.all([...inp.files].map(async f => ({ name: f.name, path: f.name, text: await f.text() }))));
      inp.click();
    });
  }
  return api.openFiles({ filters, multi, title });
}

function applyImport(res, fileName) {
  let nL = 0, nP = 0, nD = 0;
  for (const l of res.layers) {
    if (!l.items.length) continue;
    const ly = addLayer(l.name, l.items); nL++;
    ly.items.forEach(i => nP += i.pts.length);
    S.activeLayerId = ly.id;
  }
  for (const d of res.dtms) { addDTM(d.name, d.pts, d.tris); nD++; }
  if (!nL && !nD) { toast(`Tidak ada data terbaca dari ${fileName}`, 'warn'); return false; }
  toast(`${fileName}: ${nL} layer, ${nP.toLocaleString('id-ID')} titik${nD ? `, ${nD} DTM` : ''}`, 'ok');
  return true;
}

// ================= FILE / PROYEK =================
export async function confirmDiscard() {
  if (!S.dirty) return true;
  if (!api) return confirm('Perubahan belum disimpan. Lanjutkan?');
  const r = await api.confirm({ message: 'Proyek belum disimpan.', detail: 'Simpan perubahan sebelum melanjutkan?', buttons: ['Simpan', 'Jangan simpan', 'Batal'], type: 'warning' });
  if (r === 0) return !!(await saveProject());
  return r === 1;
}
export async function newProject() {
  if (!(await confirmDiscard())) return;
  const v = await form('Proyek baru', [{ key: 'name', label: 'Nama proyek', value: 'Proyek Baru' }], { okText: 'Buat' });
  if (!v) return;
  resetProject(); S.project.name = v.name || 'Proyek Baru';
  emit('project');
}
export async function openProject(path, given) {
  if (!(await confirmDiscard())) return;
  let f = given;
  if (f) { /* dari drag & drop */ }
  else if (path && api) f = await api.readFile(path);
  else { const r = await openText([{ name: 'Proyek MineGeo', extensions: ['mgp'] }], false, 'Buka proyek'); f = r[0]; }
  if (!f) return;
  try { loadProject(f.text); S.path = f.path; emit('project'); toast(`Proyek "${S.project.name}" dibuka`, 'ok'); }
  catch (e) { toast('Gagal membuka: ' + e.message, 'error'); }
}
export async function saveProject(as = false) {
  const text = serialize();
  let p;
  if (api) p = await api.saveFile({ path: as ? null : S.path, defaultPath: (S.project.name || 'proyek') + '.mgp', filters: [{ name: 'Proyek MineGeo', extensions: ['mgp'] }], text });
  else p = await saveText((S.project.name || 'proyek') + '.mgp', [], text);
  if (!p) return null;
  S.path = p; S.dirty = false;
  if (api) S.project.name = baseName(p.split(/[\\/]/).pop());
  emit('title'); toast('Proyek tersimpan', 'ok');
  return p;
}
export async function renameProject() {
  const v = await form('Ganti nama proyek', [{ key: 'name', label: 'Nama', value: S.project.name }]);
  if (v && v.name) { S.project.name = v.name; S.dirty = true; emit('title'); }
}

// ================= IMPOR =================
export async function importSTR(given) {
  const files = given || await openText([{ name: 'Surpac string', extensions: ['str'] }], true, 'Impor string Surpac');
  if (!files.length) return;
  checkpoint();
  let ok = false;
  for (const f of files) { try { ok = applyImport(IO.parseSTR(f.text, baseName(f.name)), f.name) || ok; } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
  if (ok) emit('imported');
}
export async function importDXF(given) {
  const files = given || await openText([{ name: 'AutoCAD DXF', extensions: ['dxf'] }], true, 'Impor DXF');
  if (!files.length) return;
  checkpoint();
  let ok = false;
  for (const f of files) { try { ok = applyImport(IO.parseDXF(f.text, baseName(f.name)), f.name) || ok; } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
  if (ok) emit('imported');
}
export async function importCSV(given) {
  const files = given || await openText([{ name: 'Titik CSV/TXT', extensions: ['csv', 'txt', 'xyz', 'pts'] }], false, 'Impor titik CSV/TXT');
  const f = files[0]; if (!f) return;
  const sn = IO.sniffCSV(f.text);
  const n = sn.ncol;
  const cols = Array.from({ length: n }, (_, i) => ({ value: String(i), label: `Kolom ${i + 1}${sn.header && sn.preview[0] ? ' – ' + sn.preview[0][i] : ''}` }));
  const guess = (re, def) => { if (!sn.header) return def; const i = sn.preview[0].findIndex(h => re.test(h)); return i >= 0 ? i : def; };
  const gx = guess(/^(easting|east|timur|x|e)\b/i, n >= 4 ? 1 : 0);
  const gy = guess(/^(northing|north|utara|y|n)\b/i, n >= 4 ? 2 : 1);
  const gz = guess(/^(elevasi|elevation|elev|height|tinggi|rl|z|h)\b/i, n >= 4 ? 3 : 2);
  const gd = guess(/^(deskripsi|description|desc|code|kode|name|nama|id|pt|point)\b/i, n >= 4 ? 0 : -1);
  const prev = `<div class="preview"><table>${sn.preview.slice(0, 6).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const delimName = { ',': 'Koma (,)', ';': 'Titik koma (;)', '\t': 'Tab', ' ': 'Spasi' };
  const v = await form(`Impor ${f.name}`, [
    { key: 'p', type: 'html', html: prev },
    { key: 'delim', label: 'Pemisah', type: 'select', value: sn.delim, options: Object.entries(delimName).map(([value, label]) => ({ value, label })) },
    { key: 'header', label: 'Baris pertama adalah judul kolom', type: 'checkbox', value: sn.header },
    { key: 'cx', label: 'Kolom X / Easting', type: 'select', value: String(gx), options: cols },
    { key: 'cy', label: 'Kolom Y / Northing', type: 'select', value: String(gy), options: cols },
    { key: 'cz', label: 'Kolom Z / Elevasi', type: 'select', value: String(gz), options: [{ value: '-1', label: '(tidak ada, Z = 0)' }, ...cols] },
    { key: 'cd', label: 'Kolom deskripsi / kode', type: 'select', value: String(gd), options: [{ value: '-1', label: '(tidak ada)' }, ...cols] },
    { key: 'asLine', label: 'Hubungkan titik menjadi garis (string)', type: 'checkbox', value: false },
    { key: 'name', label: 'Nama layer', value: baseName(f.name) }
  ], { okText: 'Impor', wide: true });
  if (!v) return;
  checkpoint();
  const res = IO.parseCSV(f.text, { delim: v.delim, header: v.header, cx: +v.cx, cy: +v.cy, cz: +v.cz, cd: +v.cd, asLine: v.asLine }, v.name || baseName(f.name));
  if (applyImport(res, f.name)) emit('imported');
}
export async function importGPX(given) {
  const files = given || await openText([{ name: 'GPS GPX', extensions: ['gpx'] }], false, 'Impor GPX');
  const f = files[0]; if (!f) return;
  const ll = IO.parseGPXasLatLon(f.text);
  if (!ll.length) { toast('Tidak ada titik di GPX', 'warn'); return; }
  const autoZone = Math.floor((ll[0][0] + 180) / 6) + 1;
  const v = await form('Impor GPX → UTM', [
    { key: 'zone', label: 'Zona UTM', type: 'number', value: autoZone, hint: `Otomatis: zona ${autoZone}${ll[0][1] < 0 ? 'S' : 'N'} (WGS84). Sulawesi Gorontalo ≈ 51` },
    { key: 'asLine', label: 'Hubungkan sebagai garis (track)', type: 'checkbox', value: true }
  ], { okText: 'Impor' });
  if (!v) return;
  const pts = ll.map(p => { const u = IO.latLonToUTM(p[1], p[0], v.zone | 0); return [u[0], u[1], p[2], '']; });
  checkpoint();
  if (applyImport({ layers: [{ name: baseName(f.name), items: [{ type: v.asLine ? 'line' : 'points', sn: 1, pts }] }], dtms: [] }, f.name)) emit('imported');
}

// ================= EKSPOR =================
export async function exportSTRActive() {
  const ly = activeLayer();
  if (!ly.items.length) { toast('Layer aktif kosong', 'warn'); return; }
  const p = await saveText(ly.name.replace(/[\\/:*?"<>|]/g, '_') + '.str', [{ name: 'Surpac string', extensions: ['str'] }], IO.exportSTR(ly.items, ly.name));
  if (p) toast('Diekspor: ' + p, 'ok');
}
export async function exportDXFAll() {
  const v = await form('Ekspor DXF', [
    { key: 'layers', label: 'Layer yang diekspor', type: 'checklist', value: S.project.layers.filter(l => l.visible).map(l => String(l.id)), options: S.project.layers.map(l => ({ value: String(l.id), label: l.name })) },
    { key: 'dtms', label: 'DTM (sebagai 3DFACE)', type: 'checklist', value: [], options: dtmOptions() }
  ], { okText: 'Ekspor' });
  if (!v) return;
  const L = S.project.layers.filter(l => v.layers.includes(String(l.id)));
  const D = S.project.dtms.filter(d => v.dtms.includes(String(d.id)));
  if (!L.length && !D.length) { toast('Tidak ada yang dipilih', 'warn'); return; }
  const p = await saveText((S.project.name || 'minegeo') + '.dxf', [{ name: 'AutoCAD DXF', extensions: ['dxf'] }], IO.exportDXF(L, D));
  if (p) toast('Diekspor: ' + p, 'ok');
}
export async function exportCSVAll() {
  const L = S.project.layers.filter(l => l.visible);
  if (!L.length) { toast('Tidak ada layer tampil', 'warn'); return; }
  const p = await saveText((S.project.name || 'minegeo') + '.csv', [{ name: 'CSV', extensions: ['csv'] }], IO.exportCSV(L));
  if (p) toast('Diekspor: ' + p, 'ok');
}
export async function exportDTMasSTR() {
  if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return; }
  const v = await form('Ekspor titik DTM ke STR', [{ key: 'd', label: 'DTM', type: 'select', options: dtmOptions() }]);
  if (!v) return;
  const d = getDTM(+v.d);
  const txt = IO.exportSTR([{ type: 'points', sn: 1, pts: d.pts.map(p => [p[0], p[1], p[2], '']) }], d.name);
  const p = await saveText(d.name.replace(/[\\/:*?"<>|]/g, '_') + '.str', [{ name: 'Surpac string', extensions: ['str'] }], txt);
  if (p) toast('Diekspor: ' + p, 'ok');
}
export async function exportPNG(dataUrl, name) {
  const b64 = dataUrl.split(',')[1];
  if (!api) { const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click(); return; }
  const p = await api.saveFile({ defaultPath: name, filters: [{ name: 'Gambar PNG', extensions: ['png'] }], base64: b64 });
  if (p) toast('Gambar disimpan: ' + p, 'ok');
}

// ================= LAYER =================
export async function newLayer() {
  const v = await form('Layer baru', [{ key: 'name', label: 'Nama layer', value: `Layer ${S.project.layers.length + 1}` }], { okText: 'Buat' });
  if (!v) return;
  checkpoint(); const l = addLayer(v.name || 'Layer'); S.activeLayerId = l.id; emit('changed');
}
export async function renameLayer(id) {
  const l = getLayer(id); if (!l) return;
  const v = await form('Ganti nama layer', [{ key: 'name', label: 'Nama', value: l.name }]);
  if (v && v.name) { checkpoint(); l.name = v.name; emit('changed'); }
}
export async function deleteLayer(id) {
  const l = getLayer(id); if (!l) return;
  const ok = await message('Hapus layer', `Hapus layer <b>${esc(l.name)}</b> beserta ${l.items.length} string?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] });
  if (!ok) return;
  checkpoint();
  S.project.layers = S.project.layers.filter(x => x.id !== id);
  S.sel = S.sel.filter(r => r.layerId !== id);
  if (S.activeLayerId === id) S.activeLayerId = S.project.layers[0]?.id ?? null;
  emit('changed');
}
export async function deleteDTM(id) {
  const d = getDTM(id); if (!d) return;
  const ok = await message('Hapus DTM', `Hapus DTM <b>${esc(d.name)}</b>?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] });
  if (!ok) return;
  checkpoint(); S.project.dtms = S.project.dtms.filter(x => x.id !== id); emit('changed');
}
export async function renameDTM(id) {
  const d = getDTM(id); if (!d) return;
  const v = await form('Ganti nama DTM', [{ key: 'name', label: 'Nama', value: d.name }]);
  if (v && v.name) { d.name = v.name; S.dirty = true; emit('changed'); }
}

// ================= EDIT STRING =================
// ================= EDIT STRING =================
const selOrWarn = () => { const a = selItems(); if (!a.length) toast('Pilih string terlebih dulu (alat Pilih)', 'warn'); return a; };
export function deleteSelected() {
  const a = selOrWarn(); if (!a.length) return;
  checkpoint(); a.forEach(({ layer, item }) => { layer.items = layer.items.filter(i => i !== item); });
  S.sel = []; emit('changed'); emit('selection'); toast(`${a.length} string dihapus`);
}
export function toggleClosed() { const a = selOrWarn().filter(x => x.item.type === 'line' && x.item.pts.length > 2); if (!a.length) return; checkpoint(); a.forEach(x => x.item.closed = !x.item.closed); emit('changed'); emit('selection'); }
export function reverseSel() { const a = selOrWarn(); if (!a.length) return; checkpoint(); a.forEach(x => x.item.pts.reverse()); emit('changed'); emit('selection'); }
export function toggleType() { const a = selOrWarn(); if (!a.length) return; checkpoint(); a.forEach(({ item }) => { item.type = item.type === 'line' ? 'points' : 'line'; if (item.type === 'points') item.closed = false; }); emit('changed'); emit('selection'); }
export async function setSelZ() {
  const a = selOrWarn(); if (!a.length) return;
  const v = await form(`Set elevasi (${a.length} string)`, [
    { key: 'mode', label: 'Cara', type: 'select', options: [{ value: 'set', label: 'Ganti Z menjadi' }, { value: 'add', label: 'Tambah / kurangi Z sebesar' }, ...(S.project.dtms.length ? [{ value: 'dtm', label: 'Ambil Z dari DTM (drape)' }] : [])] },
    { key: 'z', label: 'Nilai (m)', type: 'number', value: a[0].item.pts[0]?.[2] ?? 0, step: 'any', show: v => v.mode !== 'dtm' },
    { key: 'd', label: 'DTM', type: 'select', options: dtmOptions(), show: v => v.mode === 'dtm' }
  ]);
  if (!v) return;
  checkpoint();
  let miss = 0; const idx = v.mode === 'dtm' ? new TinIndex(getDTM(+v.d)) : null;
  for (const { item } of a) item.pts.forEach(p => {
    if (idx) { const z = idx.zAt(p[0], p[1]); if (z == null) miss++; else p[2] = z; }
    else p[2] = v.mode === 'set' ? v.z : (+p[2] || 0) + v.z;
  });
  if (miss) toast(`${miss} titik di luar DTM (Z tidak berubah)`, 'warn');
  emit('changed'); emit('selection');
}
export async function moveSelToLayer(copyOnly = false) {
  const a = selOrWarn(); if (!a.length) return;
  const v = await form(copyOnly ? 'Salin ke layer' : 'Pindah ke layer', [
    { key: 'l', label: 'Layer tujuan', type: 'select', value: String(a[0].layer.id), options: [...S.project.layers.map(l => ({ value: String(l.id), label: l.name })), { value: 'new', label: '+ Layer baru…' }] },
    { key: 'nm', label: 'Nama layer baru', value: 'Layer ' + (S.project.layers.length + 1), show: v => v.l === 'new' }
  ]);
  if (!v) return;
  checkpoint();
  const to = v.l === 'new' ? addLayer(v.nm || 'Layer baru') : getLayer(+v.l);
  if (copyOnly) { const made = E.pasteItems(to, E.copyItems(a)); setSel(made.map(item => ({ layer: to, item }))); }
  else { a.forEach(({ layer, item }) => { if (layer === to) return; layer.items = layer.items.filter(i => i !== item); to.items.push(item); }); setSel(a.map(x => ({ layer: to, item: x.item }))); }
  S.activeLayerId = to.id;
  emit('changed'); emit('selection'); toast(`${a.length} string ${copyOnly ? 'disalin' : 'dipindah'} ke "${to.name}"`, 'ok');
}
export async function renumberDialog(hit) {
  const s = hit || selected(); if (!s) { toast('Pilih string dulu', 'warn'); return; }
  const cnt = (scope) => scope === 'item' ? 1 : (scope === 'layer' ? s.layer.items : S.project.layers.flatMap(l => l.items)).filter(i => i.sn === s.item.sn).length;
  const v = await form(`Ganti nomor string ${s.item.sn}`, [
    { key: 'sn', label: 'Nomor string baru (1–32000)', type: 'number', value: s.item.sn },
    { key: 'scope', label: 'Terapkan ke', type: 'select', value: 'layer', options: [
      { value: 'item', label: 'Hanya segmen ini (1)' },
      { value: 'layer', label: `Seluruh string ${s.item.sn} di layer ini (${cnt('layer')} segmen)` },
      { value: 'all', label: `Seluruh string ${s.item.sn} di semua layer (${cnt('all')} segmen)` }] },
    ...(selItems().length > 1 ? [{ key: 'multi', label: `Terapkan juga ke semua ${selItems().length} string terpilih`, type: 'checkbox', value: false }] : [])
  ], { okText: 'Ganti' });
  if (!v || !(v.sn >= 1)) return;
  checkpoint();
  const sn = Math.min(32000, v.sn | 0);
  let n = 0;
  if (v.multi) selItems().forEach(x => { x.item.sn = sn; n++; });
  else n = E.renumber(s.item, s.layer, sn, v.scope);
  emit('changed'); emit('selection'); toast(`${n} segmen menjadi string ${sn}`, 'ok');
}
export function selectBySn() {
  const s = selected(); if (!s) { toast('Pilih satu segmen dulu', 'warn'); return; }
  const list = s.layer.items.filter(i => i.sn === s.item.sn).map(item => ({ layer: s.layer, item }));
  setSel(list); emit('selection'); toast(`${list.length} segmen string ${s.item.sn} terpilih`);
}
export function selectLayerAll() {
  const ly = activeLayer(); setSel(ly.items.map(item => ({ layer: ly, item }))); emit('selection'); toast(`${ly.items.length} string di "${ly.name}" terpilih`);
}
export function copySel() {
  const a = selOrWarn(); if (!a.length) return;
  S.clip = E.copyItems(a); emit('clipboard'); toast(`${a.length} string disalin (Ctrl+V untuk tempel)`, 'ok');
}
export async function pasteClip(withOptions = false) {
  if (!S.clip.length) { toast('Clipboard kosong — salin string dulu (Ctrl+C)', 'warn'); return; }
  let dx = 0, dy = 0, dz = 0, ly = activeLayer(), sn = null;
  if (withOptions) {
    const v = await form('Tempel khusus', [
      { key: 'l', label: 'Tempel ke layer', type: 'select', value: String(ly.id), options: [...S.project.layers.map(l => ({ value: String(l.id), label: l.name })), { value: 'new', label: '+ Layer baru…' }] },
      { key: 'nm', label: 'Nama layer baru', value: 'Salinan', show: v => v.l === 'new' },
      { key: 'dx', label: 'Geser X (m)', type: 'number', value: 0, step: 'any' },
      { key: 'dy', label: 'Geser Y (m)', type: 'number', value: 0, step: 'any' },
      { key: 'dz', label: 'Geser Z (m)', type: 'number', value: 0, step: 'any' },
      { key: 'sn', label: 'Nomor string baru (kosong = tetap)', value: '' }
    ], { okText: 'Tempel' });
    if (!v) return;
    dx = v.dx || 0; dy = v.dy || 0; dz = v.dz || 0; sn = v.sn ? (parseInt(v.sn, 10) || null) : null;
    checkpoint();
    ly = v.l === 'new' ? addLayer(v.nm || 'Salinan') : getLayer(+v.l);
  } else checkpoint();
  const made = E.pasteItems(ly, S.clip, dx, dy, dz, sn);
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection'); toast(`${made.length} string ditempel ke "${ly.name}"`, 'ok');
}
export async function moveSel() {
  const a = selOrWarn(); if (!a.length) return;
  const v = await form(`Geser ${a.length} string`, [
    { key: 'dx', label: 'ΔX (m)', type: 'number', value: 0, step: 'any' }, { key: 'dy', label: 'ΔY (m)', type: 'number', value: 0, step: 'any' }, { key: 'dz', label: 'ΔZ (m)', type: 'number', value: 0, step: 'any' }
  ], { okText: 'Geser' });
  if (!v) return;
  checkpoint(); E.moveItems(a, v.dx || 0, v.dy || 0, v.dz || 0); emit('changed'); emit('selection');
}
export async function offsetSel() {
  const s = selected(); if (!s || s.item.type !== 'line' || s.item.pts.length < 2) { toast('Pilih string garis terlebih dulu', 'warn'); return; }
  const v = await form('Offset string (horizontal)', [
    { key: 'd', label: 'Jarak offset (m) — positif = kanan arah string', type: 'number', value: 5, step: 'any' },
    { key: 'dz', label: 'Beda tinggi (m) — misal tinggi jenjang', type: 'number', value: 0, step: 'any' }
  ], { okText: 'Buat offset' });
  if (!v || !isFinite(v.d)) return;
  const P = s.item.pts, n = P.length, closed = s.item.closed;
  const normals = [];
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? P[i - 1] : (closed ? P[n - 1] : null), next = i < n - 1 ? P[i + 1] : (closed ? P[0] : null);
    let nx = 0, ny = 0;
    const add = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; nx += dy / L; ny += -dx / L; };
    if (prev) add(prev, P[i]); if (next) add(P[i], next);
    const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    let k = 1;
    if (prev && next) { const dx = next[0] - P[i][0], dy = next[1] - P[i][1], Ls = Math.hypot(dx, dy) || 1; const c = Math.abs(nx * (dy / Ls) + ny * (-dx / Ls)); k = c > 0.2 ? 1 / c : 5; }
    normals.push([nx * k, ny * k]);
  }
  checkpoint();
  const it = addItem(s.layer, { type: 'line', sn: s.item.sn, closed, pts: P.map((p, i) => [p[0] + normals[i][0] * v.d, p[1] + normals[i][1] * v.d, (+p[2] || 0) + (v.dz || 0), p[3]]) });
  setSel([{ layer: s.layer, item: it }]);
  emit('changed'); emit('selection');
}

// ================= KLIP =================
export async function clipDialog(polyPts) {
  let polys = [];
  if (polyPts) polys = [polyPts];
  else {
    const sel = selItems().filter(x => x.item.type === 'line' && x.item.closed);
    if (!sel.length) { toast('Pilih string batas TERTUTUP dulu, atau gunakan Klip manual (digitize)', 'warn'); return; }
    polys = sel.map(x => x.item.pts);
  }
  const bndIds = polyPts ? [] : selItems().map(x => x.item.id);
  const v = await form('Klip data dengan batas', [
    { key: 'mode', label: 'Bagian yang DISIMPAN', type: 'select', value: 'inside', options: [{ value: 'inside', label: 'Di dalam batas (hapus yang di luar)' }, { value: 'outside', label: 'Di luar batas (hapus yang di dalam)' }] },
    { key: 'layers', label: 'Layer yang diklip', type: 'checklist', value: [String(activeLayer().id)], options: S.project.layers.map(l => ({ value: String(l.id), label: l.name })) },
    { key: 'dtms', label: 'DTM yang diklip (segitiga)', type: 'checklist', value: [], options: dtmOptions() },
    ...(polyPts ? [] : [{ key: 'keepB', label: 'Jangan klip string batas itu sendiri', type: 'checkbox', value: true }])
  ], { okText: 'Klip' });
  if (!v) return;
  checkpoint();
  let rem = 0, cre = 0;
  // simpan string batas agar tidak ikut terpotong
  const saved = [];
  if (v.keepB) for (const ly of S.project.layers) ly.items = ly.items.filter(it => { if (bndIds.includes(it.id)) { saved.push([ly, it]); return false; } return true; });
  for (const poly of polys) {
    const r = E.clipLayers(S.project.layers.filter(l => v.layers.includes(String(l.id))), poly, v.mode);
    rem += r.removed; cre += r.created;
    for (const id of v.dtms) { const d = getDTM(+id); if (d) { const nt = E.clipDTM(d, poly, v.mode); const nd = { ...d, id: d.id, tris: nt }; S.project.dtms = S.project.dtms.map(x => x === d ? nd : x); } }
  }
  saved.forEach(([ly, it]) => ly.items.push(it));
  S.sel = [];
  emit('changed'); emit('selection');
  toast(`Klip selesai: ${rem} string/titik terpotong atau terhapus, ${cre} potongan baru`, 'ok');
}


// ================= DTM =================
export async function createDTM() {
  if (!S.project.layers.length) { toast('Belum ada data. Impor titik/string dulu.', 'warn'); return; }
  const cs = closedStrings();
  const act = activeLayer();
  const v = await form('Buat DTM (TIN) dari layer', [
    { key: 'layers', label: 'Layer sumber (titik & vertex string dipakai)', type: 'checklist', value: [String(act.id)], options: S.project.layers.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.reduce((a, i) => a + i.pts.length, 0)} titik)` })) },
    { key: 'name', label: 'Nama DTM', value: `DTM ${act.name}` },
    { key: 'maxEdge', label: 'Panjang sisi segitiga maksimum (m), 0 = tanpa batas', type: 'number', value: 0, step: 'any', hint: 'Membuang segitiga panjang di tepi luar / area kosong' },
    { key: 'bnd', label: 'Batas (string tertutup)', type: 'select', value: '', options: [{ value: '', label: '(tanpa batas)' }, ...cs] }
  ], { okText: 'Buat DTM', wide: true });
  if (!v) return;
  const pts = [];
  for (const id of v.layers) getLayer(+id)?.items.forEach(it => it.pts.forEach(p => pts.push(p)));
  try {
    const bnd = itemByKey(v.bnd);
    const t0 = performance.now();
    const tin = buildTIN(pts, { maxEdge: v.maxEdge, boundary: bnd ? bnd.pts : null });
    checkpoint();
    const d = addDTM(v.name || 'DTM', tin.pts, tin.tris);
    const st = tinStats(d);
    toast(`DTM dibuat: ${st.nTris.toLocaleString('id-ID')} segitiga (${((performance.now() - t0) / 1000).toFixed(1)} dtk)`, 'ok');
    emit('changed');
  } catch (e) { toast(e.message, 'error'); }
}
export async function dtmInfo(id) {
  const d = id ? getDTM(id) : null;
  let dd = d;
  if (!dd) {
    if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return; }
    const v = await form('Info DTM', [{ key: 'd', label: 'DTM', type: 'select', options: dtmOptions() }]);
    if (!v) return; dd = getDTM(+v.d);
  }
  const s = tinStats(dd);
  const html = report(`Info DTM ${dd.name}`, [
    ['Nama', dd.name], ['Jumlah titik', s.nPts.toLocaleString('id-ID')], ['Jumlah segitiga', s.nTris.toLocaleString('id-ID')],
    ['Luas 2D (plan)', fmt(s.area2d, 2) + ' m²'], ['Luas 3D (permukaan)', fmt(s.area3d, 2) + ' m²'], ['Luas (ha)', fmt(s.area2d / 10000, 4) + ' ha'],
    ['Z minimum', fmt(s.bbox[4], 3) + ' m'], ['Z maksimum', fmt(s.bbox[5], 3) + ' m'],
    ['X min – max', `${fmt(s.bbox[0], 2)} – ${fmt(s.bbox[2], 2)}`], ['Y min – max', `${fmt(s.bbox[1], 2)} – ${fmt(s.bbox[3], 2)}`]
  ]);
  message(`Info DTM – ${dd.name}`, html);
}
export async function makeContours() {
  if (!S.project.dtms.length) { toast('Buat atau impor DTM terlebih dulu', 'warn'); return; }
  const v = await form('Buat kontur dari DTM', [
    { key: 'd', label: 'DTM', type: 'select', options: dtmOptions() },
    { key: 'iv', label: 'Interval kontur minor (m)', type: 'number', value: 1, step: 'any' },
    { key: 'mj', label: 'Kontur mayor setiap (kelipatan, m)', type: 'number', value: 5, step: 'any', hint: 'Kontur mayor diberi string 2, minor string 1' },
    { key: 'name', label: 'Nama layer hasil', value: '' }
  ], { okText: 'Buat kontur' });
  if (!v) return;
  const d = getDTM(+v.d);
  try {
    const cs = contours(d, v.iv);
    if (!cs.length) { toast('Tidak ada kontur pada interval ini', 'warn'); return; }
    checkpoint();
    const ly = addLayer(v.name || `Kontur ${d.name} (${v.iv} m)`);
    for (const c of cs) {
      if (c.pts.length < 2) continue;
      const major = v.mj > 0 && Math.abs(c.z / v.mj - Math.round(c.z / v.mj)) < 1e-6;
      addItem(ly, { type: 'line', sn: major ? 2 : 1, closed: c.closed, pts: c.pts.map(p => [p[0], p[1], p[2], String(c.z)]) });
    }
    S.activeLayerId = ly.id;
    toast(`${ly.items.length} garis kontur dibuat`, 'ok');
    emit('changed');
  } catch (e) { toast(e.message, 'error'); }
}

// ================= VOLUME (EKSAK, METODE SEGITIGA TIN) =================
function boundaryChoices() {
  const opts = [{ value: '', label: '(tanpa batas — seluruh area tumpang)' }];
  const sel = selItems().filter(x => x.item.type === 'line' && x.item.closed);
  if (sel.length) opts.push({ value: 'sel', label: `String tertutup terpilih (${sel.length} batas)` });
  for (const ly of S.project.layers) {
    const bySn = new Map();
    ly.items.forEach(it => { if (it.type === 'line' && it.closed && it.pts.length > 2) bySn.set(it.sn, (bySn.get(it.sn) || 0) + 1); });
    for (const [sn, c] of bySn) opts.push({ value: `sn:${ly.id}:${sn}`, label: `${ly.name} — string ${sn} (${c} segmen tertutup)` });
  }
  return opts;
}
function resolveBoundaries(key) {
  if (!key) return null;
  if (key === 'sel') return selItems().filter(x => x.item.type === 'line' && x.item.closed).map((x, k) => ({ name: `${x.layer.name} / str ${x.item.sn} seg ${x.layer.items.indexOf(x.item) + 1}`, pts: x.item.pts }));
  const [, l, sn] = key.split(':'); const ly = getLayer(+l);
  return ly.items.filter(it => it.type === 'line' && it.closed && it.sn === +sn).map((it, k) => ({ name: `${ly.name} / str ${sn} seg ${k + 1}`, pts: it.pts }));
}
export async function volume(stockpile = false) {
  if (!S.project.dtms.length) { toast('Butuh minimal 1 DTM', 'warn'); return; }
  const bopts = boundaryChoices();
  const selKey = bopts.find(o => o.value === 'sel') ? 'sel' : '';
  if (stockpile && bopts.length < 2) { toast('Volume stockpile butuh string batas kaki yang tertutup', 'warn'); return; }
  const fields = stockpile ? [
    { key: 'top', label: 'DTM permukaan stockpile', type: 'select', options: dtmOptions() },
    { key: 'bnd', label: 'Batas kaki stockpile (string tertutup)', type: 'select', value: selKey || bopts[1].value, options: bopts.slice(1) },
    { key: 'drape', label: 'Ambil elevasi batas dari DTM (drape) — disarankan', type: 'checkbox', value: true },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' }
  ] : [
    { key: 'top', label: 'Permukaan 1 (atas / terbaru, mis. topo aktual)', type: 'select', options: dtmOptions() },
    { key: 'mode', label: 'Dibandingkan dengan', type: 'select', value: S.project.dtms.length > 1 ? 'dtm' : 'elev', options: [{ value: 'dtm', label: 'DTM lain' }, { value: 'elev', label: 'Bidang elevasi datar' }] },
    { key: 'base', label: 'Permukaan 2 (acuan, mis. desain / topo awal)', type: 'select', value: S.project.dtms[1] ? String(S.project.dtms[1].id) : undefined, options: dtmOptions(), show: v => v.mode === 'dtm' },
    { key: 'elev', label: 'Elevasi acuan (m)', type: 'number', value: 0, step: 'any', show: v => v.mode === 'elev' },
    { key: 'bnd', label: 'Batas perhitungan', type: 'select', value: selKey, options: bopts, hint: 'Batas tertutup boleh cekung (non-convex). Setiap segmen batas dilaporkan terpisah.' },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' }
  ];
  const v = await form(stockpile ? 'Volume stockpile (eksak)' : 'Volume cut / fill antar permukaan (eksak)', fields, { okText: 'Hitung', wide: true });
  if (!v) return;
  try {
    const topD = getDTM(+v.top);
    const bnds = resolveBoundaries(v.bnd);
    let base, baseName;
    toast('Menghitung volume (perpotongan segitiga)…');
    await new Promise(r => setTimeout(r, 30));
    const t0 = performance.now();
    if (stockpile) {
      // dasar stockpile = TIN dari vertex batas (per segmen batas)
      const idx = new TinIndex(topD);
      const results = [];
      for (const b of bnds) {
        let bp = b.pts.map(p => [p[0], p[1], +p[2] || 0]);
        if (v.drape) bp = bp.map(p => { const z = idx.zAt(p[0], p[1]); return z == null ? p : [p[0], p[1], z]; });
        const tin = buildTIN(bp, { boundary: bp });
        const r = volumeExact(topD, tin, [{ name: b.name, pts: bp }]);
        results.push({ name: b.name, ...r.total });
      }
      base = 'Bidang dasar dari batas' + (v.drape ? ' (Z dari DTM)' : ' (Z string)');
      const tot = results.reduce((a, r) => { for (const k of ['cut', 'fill', 'net', 'area']) a[k] += r[k]; a.maxCut = Math.max(a.maxCut, r.maxCut); return a; }, { cut: 0, fill: 0, net: 0, area: 0, maxCut: 0 });
      showVolume('Volume stockpile', [['DTM stockpile', topD.name], ['Dasar', base], ['Metode', 'Eksak — perpotongan segitiga TIN']], tot, results, v.dens, true, performance.now() - t0);
    } else {
      if (v.mode === 'dtm') { const bd = getDTM(+v.base); if (!bd) throw new Error('Pilih DTM acuan'); if (bd === topD) throw new Error('Permukaan 1 dan 2 tidak boleh sama'); base = bd; baseName = bd.name; }
      else { base = +v.elev; baseName = `Bidang elevasi ${fmt(base, 3)} m`; }
      const r = volumeExact(topD, base, bnds);
      showVolume('Volume cut / fill', [['Permukaan 1 (atas)', topD.name], ['Permukaan 2 (acuan)', baseName], ['Batas', bnds ? `${bnds.length} segmen batas` : 'seluruh area tumpang'], ['Metode', 'Eksak — perpotongan segitiga TIN']], r.total, r.parts, v.dens, false, performance.now() - t0);
    }
  } catch (e) { toast(e.message, 'error'); }
}
async function showVolume(title, head, tot, parts, dens, stockpile, ms) {
  const m3 = (x) => fA(x) + ' m³';
  const rows = [...head,
    [stockpile ? 'Volume stockpile' : 'CUT (P1 di atas acuan)', m3(tot.cut)],
    [stockpile ? 'Volume di bawah dasar' : 'FILL (P1 di bawah acuan)', m3(tot.fill)],
    ['Bersih (cut − fill)', m3(tot.net)],
    ...(dens > 0 ? [['Tonase cut', fmt(tot.cut * dens, 2) + ' ton'], ['Tonase fill', fmt(tot.fill * dens, 2) + ' ton'], ['Tonase bersih', fmt(tot.net * dens, 2) + ' ton']] : []),
    ['Luas plan dihitung', fmt(tot.area, 3) + ' m² (' + fmt(tot.area / 10000, 4) + ' ha)'],
    ...(tot.areaCut !== undefined ? [['Luas area cut', fmt(tot.areaCut, 3) + ' m²'], ['Luas area fill', fmt(tot.areaFill, 3) + ' m²']] : []),
    ['Tebal cut maks.', fmt(tot.maxCut, 3) + ' m'], ...(tot.maxFill !== undefined ? [['Tebal fill maks.', fmt(tot.maxFill, 3) + ' m']] : []),
    ['Waktu hitung', (ms / 1000).toFixed(2) + ' dtk']
  ];
  let extra = '';
  if (parts && parts.length > 1) {
    extra = `<h4>Per segmen batas</h4><table class="rep"><tr><th>Batas</th><th>Cut (m³)</th><th>Fill (m³)</th><th>Bersih (m³)</th><th>Luas (m²)</th></tr>` +
      parts.map(p => `<tr><td>${esc(p.name)}</td><td>${fmt(p.cut, 3)}</td><td>${fmt(p.fill, 3)}</td><td>${fmt(p.net, 3)}</td><td>${fmt(p.area, 2)}</td></tr>`).join('') + '</table>';
  }
  const html = report(title, rows, extra);
  const res = await message(title, html, { wide: true, buttons: [{ label: 'Simpan CSV', value: 'csv' }, { label: 'Tutup', primary: true, value: true }] });
  if (res === 'csv') {
    let csv = rows.map(r => `"${r[0]}","${r[1]}"`).join('\r\n');
    if (parts && parts.length > 1) csv += '\r\n\r\n"Batas","Cut m3","Fill m3","Bersih m3","Luas m2"\r\n' + parts.map(p => `"${p.name}",${p.cut.toFixed(3)},${p.fill.toFixed(3)},${p.net.toFixed(3)},${p.area.toFixed(3)}`).join('\r\n');
    await saveText('volume.csv', [{ name: 'CSV', extensions: ['csv'] }], csv);
  }
}

// ================= STYLE =================
export async function styleEditor() {
  const rows = structuredClone(S.project.styles);
  const body = () => `
    <div class="style-top">
      <label class="frow check"><input type="radio" name="cm" value="style" ${S.settings.colorMode === 'style' ? 'checked' : ''}> Warnai menurut style nomor string</label>
      <label class="frow check"><input type="radio" name="cm" value="layer" ${S.settings.colorMode !== 'style' ? 'checked' : ''}> Warnai menurut layer</label>
    </div>
    <div class="style-tools"><button class="btn" data-x="add">+ Tambah style</button><button class="btn" data-x="auto">Buat otomatis dari string yang ada</button><button class="btn" data-x="clear">Hapus semua</button></div>
    <div class="style-table"><table class="rep"><tr><th>Dari</th><th>Sampai</th><th title="Langkah rentang (mis. 10, 99, 10)">Langkah</th><th>Nama</th><th>Warna</th><th>Garis</th><th title="Tebal garis">Tebal</th><th title="Marker di vertex garis">Marker</th><th title="Simbol untuk titik tunggal (spot height)">Simbol titik</th><th>Ukuran</th><th title="Label nomor string">No.</th><th title="Label deskripsi">Desk</th><th title="Label elevasi">Z</th><th title="Tampil">👁</th><th></th></tr>
    ${rows.map((r, i) => `<tr data-i="${i}">
      ${r.isDefault ? '<td colspan="3"><b>Default</b> <small class="muted">(string lain)</small></td>' : `<td><input type="number" data-k="from" value="${r.from}" style="width:62px"></td><td><input type="number" data-k="to" value="${r.to}" style="width:62px"></td><td><input type="number" data-k="step" value="${r.step || 1}" style="width:48px"></td>`}
      <td><input data-k="name" value="${esc(r.name)}" style="width:110px"></td><td><input type="color" data-k="color" value="${r.color}" class="sw"></td>
      <td><select data-k="line">${LINE_TYPES.map(o => `<option value="${o.value}" ${o.value === r.line ? 'selected' : ''}>${o.label}</option>`).join('')}</select></td>
      <td><input type="number" data-k="width" value="${r.width || 1}" min="1" max="10" style="width:44px"></td>
      <td><select data-k="marker">${MARKERS.map(o => `<option value="${o.value}" ${o.value === r.marker ? 'selected' : ''}>${o.label}</option>`).join('')}</select></td>
      <td><select data-k="pointMarker">${MARKERS.filter(o => o.value !== 'none').map(o => `<option value="${o.value}" ${o.value === (r.pointMarker || 'cross') ? 'selected' : ''}>${o.label}</option>`).join('')}</select></td>
      <td><input type="number" data-k="msize" value="${r.msize}" style="width:52px"></td>
      <td><input type="checkbox" data-k="lblSn" ${r.lblSn ? 'checked' : ''}></td><td><input type="checkbox" data-k="lblDesc" ${r.lblDesc ? 'checked' : ''}></td><td><input type="checkbox" data-k="lblZ" ${r.lblZ ? 'checked' : ''}></td>
      <td><input type="checkbox" data-k="visible" ${r.visible !== false ? 'checked' : ''}></td>
      <td><button class="ib" data-del="${i}" title="Hapus">✕</button></td></tr>`).join('')}</table>
      ${rows.length ? '' : '<p class="muted">Belum ada style. Klik "Buat otomatis" atau impor file .ssi Surpac.</p>'}</div>
    <p class="muted">Style berlaku global per nomor string: semua string bernomor sama di semua layer langsung mengikuti.</p>`;
  const el = document.createElement('div'); el.className = 'style-editor';
  const read = () => {
    el.querySelectorAll('tr[data-i]').forEach(tr => {
      const r = rows[+tr.dataset.i];
      tr.querySelectorAll('[data-k]').forEach(inp => {
        const k = inp.dataset.k;
        r[k] = inp.type === 'checkbox' ? inp.checked : (inp.type === 'number' ? (parseFloat(inp.value) || 0) : inp.value);
      });
    });
  };
  const draw = () => { el.innerHTML = body(); };
  el.addEventListener('click', e => {
    const x = e.target.dataset.x, del = e.target.dataset.del;
    if (!x && del === undefined) return;
    read();
    if (x === 'add') { const mx = rows.filter(r => !r.isDefault).reduce((m, r) => Math.max(m, r.from), 0); rows.unshift(newStyle(mx + 1, mx + 1)); }
    if (x === 'auto') { const cur = S.project.styles; S.project.styles = rows; rows.push(...autoStyles()); S.project.styles = cur; }
    if (x === 'clear') rows.length = 0;
    if (del !== undefined) rows.splice(+del, 1);
    draw();
  });
  draw();
  const ok = await message('Style string (seperti styles Surpac)', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Batal', value: false }, { label: 'Terapkan ke semua', primary: true, value: true }] });
  if (!ok) return;
  read();
  checkpoint();
  S.project.styles = rows;
  const cm = el.querySelector('input[name=cm]:checked'); if (cm) S.settings.colorMode = cm.value;
  invalidateStyles(); emit('styles'); toast('Style diterapkan ke semua string', 'ok');
}
export async function importSSI(given) {
  const files = given || await openText([{ name: 'Styles Surpac', extensions: ['ssi'] }, { name: 'Style MineGeo', extensions: ['mgs', 'json'] }], false, 'Impor style');
  const f = files[0]; if (!f) return;
  try {
    let st;
    if (/\.(mgs|json)$/i.test(f.name)) { const o = JSON.parse(f.text); st = o.styles || o; }
    else st = parseSSI(f.text);
    const v = await form('Impor style', [
      { key: 'p', type: 'html', html: `<p>${st.length} style string terbaca dari <b>${esc(f.name)}</b>${st.some(x => x.isDefault) ? ' (termasuk style default)' : ''}${st.triStyles?.length ? `, ${st.triStyles.length} style DTM (TRIOBJECTS) diabaikan` : ''}.</p>` },
      { key: 'mode', label: 'Cara', type: 'select', options: [{ value: 'replace', label: 'Ganti semua style' }, { value: 'merge', label: 'Gabungkan (style baru diprioritaskan)' }] }
    ], { okText: 'Terapkan' });
    if (!v) return;
    checkpoint();
    S.project.styles = v.mode === 'replace' ? [...st] : [...st, ...S.project.styles.filter(x => !(x.isDefault && st.some(y => y.isDefault)))];
    S.settings.colorMode = 'style'; invalidateStyles(); emit('styles');
    toast(`${st.length} style diterapkan`, 'ok');
  } catch (e) { message('Impor style', `<p>${esc(e.message)}</p>`); }
}
export async function exportStyles() {
  if (!S.project.styles.length) { toast('Belum ada style', 'warn'); return; }
  const p = await saveText((S.project.name || 'style') + '.mgs', [{ name: 'Style MineGeo', extensions: ['mgs'] }], JSON.stringify({ app: 'MineGeo', styles: S.project.styles }, null, 1));
  if (p) toast('Style disimpan', 'ok');
}
export function quickStyle(patch) {
  const a = selItems(); if (!a.length) return;
  checkpoint();
  const sns = [...new Set(a.map(x => x.item.sn))];
  sns.forEach(sn => setStyleForSn(sn, patch));
  emit('styles');
}

// ================= LAIN-LAIN =================
export async function gotoCoord(view) {
  const c = view.toWorld(view.C);
  const v = await form('Pergi ke koordinat', [
    { key: 'x', label: 'X / Easting', type: 'number', value: c[0].toFixed(2), step: 'any' },
    { key: 'y', label: 'Y / Northing', type: 'number', value: c[1].toFixed(2), step: 'any' },
    { key: 'z', label: 'Z', type: 'number', value: c[2].toFixed(2), step: 'any' },
    { key: 'mark', label: 'Tambahkan titik di lokasi ini (layer aktif)', type: 'checkbox', value: false }
  ], { okText: 'Pergi' });
  if (!v || !isFinite(v.x) || !isFinite(v.y)) return;
  const z = isFinite(v.z) ? v.z : 0;
  view.ensureOrigin();
  view.C = view.toLocal([v.x, v.y, z]);
  if (v.mark) { checkpoint(); const ly = activeLayer(); addItem(ly, { type: 'points', sn: 99, pts: [[v.x, v.y, z, 'GOTO']] }); emit('changed'); }
  view.render();
}
export async function settingsDialog() {
  const st = S.settings;
  const v = await form('Pengaturan tampilan', [
    { key: 'zExag', label: 'Pembesaran vertikal (Z exaggeration)', type: 'number', value: st.zExag, step: 'any' },
    { key: 'vexag', label: 'Pembesaran vertikal panel penampang', type: 'number', value: st.vexag, step: 'any' },
    { key: 'defaultZ', label: 'Z default untuk digitize', type: 'number', value: st.defaultZ, step: 'any' },
    { key: 'pointSize', label: 'Ukuran marker titik (piksel)', type: 'number', value: st.pointSize },
    { key: 'dtmOpacity', label: 'Opasitas DTM (0.1 – 1)', type: 'number', value: st.dtmOpacity, step: 'any' },
    { key: 'stringsOnTop', label: 'String tembus pandang di atas DTM (mati = tertutup permukaan seperti Surpac)', type: 'checkbox', value: st.stringsOnTop },
    { key: 'pc', label: 'Desimal koordinat (X, Y, Z)', type: 'select', value: String(st.prec.coord), options: [0, 1, 2, 3, 4].map(n => ({ value: String(n), label: n + ' (' + (0).toFixed(n) + ')' })) },
    { key: 'pd', label: 'Desimal jarak', type: 'select', value: String(st.prec.dist), options: [0, 1, 2, 3, 4].map(n => ({ value: String(n), label: String(n) })) },
    { key: 'pa', label: 'Desimal luas & volume', type: 'select', value: String(st.prec.area), options: [0, 1, 2, 3].map(n => ({ value: String(n), label: String(n) })) },
    { key: 'pang', label: 'Format sudut / azimuth', type: 'select', value: st.prec.angle, options: [{ value: 'dms', label: 'Derajat-menit-detik (45°12\'30.00")' }, { value: 'deg', label: 'Derajat desimal (45.2083°)' }] },
    { key: 'grid', label: 'Tampilkan grid koordinat', type: 'checkbox', value: st.grid }
  ], { okText: 'Terapkan' });
  if (!v) return;
  st.zExag = v.zExag > 0 ? v.zExag : 1; st.vexag = v.vexag > 0 ? v.vexag : 1;
  st.defaultZ = isFinite(v.defaultZ) ? v.defaultZ : 0; st.grid = v.grid;
  st.prec = { coord: +v.pc, dist: +v.pd, area: +v.pa, angle: v.pang };
  st.pointSize = v.pointSize > 0 ? v.pointSize : 5; st.dtmOpacity = Math.max(0.1, Math.min(1, v.dtmOpacity || 1)); st.stringsOnTop = v.stringsOnTop;
  emit('settings');
}


export function stringStatsRows(layer, it) {
  const rows = [['Layer', layer.name], ['Nomor string', it.sn], ['Tipe', it.type === 'line' ? (it.closed ? 'Garis tertutup (polygon)' : 'Garis terbuka') : 'Titik'], ['Jumlah titik', it.pts.length]];
  if (it.type === 'line' && it.pts.length > 1) {
    rows.push(['Panjang 2D', fD(polyLength(it.pts, it.closed, false)) + ' m'], ['Panjang 3D', fD(polyLength(it.pts, it.closed, true)) + ' m']);
    if (it.closed && it.pts.length > 2) rows.push(['Luas', fA(polyArea(it.pts)) + ' m²'], ['Luas (ha)', fmt(polyArea(it.pts) / 10000, 4) + ' ha']);
  }
  const b = bboxOf(it.pts);
  rows.push(['Z min / maks', `${fC(b[4])} / ${fC(b[5])}`]);
  return rows;
}

export function help() {
  const cmdRows = [
    ['L / PL', 'Gambar garis (polyline)'], ['POL', 'Gambar polygon'], ['PO', 'Gambar titik'],
    ['E', 'Hapus objek terpilih'], ['M', 'Geser ΔX ΔY ΔZ'], ['CO', 'Salin (tempel khusus)'], ['O', 'Offset'],
    ['BR', 'Break string'], ['J', 'Join string (boleh beda nomor)'], ['MV / IV / DV', 'Pindah / sisip / hapus titik'], ['DS', 'Hapus segmen'],
    ['SN', 'Ganti nomor string'], ['CLIP / CLIPSEL', 'Klip manual / dengan batas terpilih'], ['CL / REV', 'Tutup-buka / balik arah'],
    ['ID (LI, AREA, SLOPE)', 'Identifikasi koordinat, objek, panjang, luas, kemiringan % dan °'], ['DI', 'Ukur jarak, azimuth, kemiringan'],
    ['SEC', 'Penampang'], ['Z', 'Zoom semua'], ['P', 'Pan'], ['3DO', 'Orbit (pusat = tengah layar)'],
    ['PLAN, FRONT, BACK, LEFT, RIGHT, ISO', 'Arah pandang'], ['U / REDO', 'Undo / redo'], ['OS / F3', 'Object snap'],
    ['DTM, CONT, VOL, STOCK', 'DTM, kontur, volume, stockpile'], ['STY', 'Style string'], ['GO', 'Pergi ke koordinat']
  ];
  message('Panduan singkat MineGeo', `
  <div class="help">
  <h4>Baris perintah (seperti AutoCAD)</h4>
  <p>Ketik perintah di mana saja lalu tekan <b>Enter</b> atau <b>Spasi</b>. Enter/Spasi kosong = ulangi perintah terakhir atau selesaikan gambar. <b>Esc</b> = batal.</p>
  <table class="rep">${cmdRows.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td></tr>`).join('')}</table>
  <h4>Input koordinat saat menggambar / ID</h4>
  <table class="rep">
   <tr><td><b>x,y</b> atau <b>x,y,z</b></td><td>Koordinat absolut (Easting, Northing, Elevasi)</td></tr>
   <tr><td><b>@dx,dy[,dz]</b></td><td>Relatif terhadap titik terakhir</td></tr>
   <tr><td><b>@jarak&lt;sudut</b></td><td>Polar AutoCAD (sudut dari Timur, berlawanan jarum jam)</td></tr>
   <tr><td><b>@jarak&gt;azimuth</b></td><td>Polar survey (azimuth dari Utara, searah jarum jam)</td></tr>
   <tr><td><b>angka saja</b></td><td>Jarak langsung ke arah kursor</td></tr>
   <tr><td><b>C</b> / <b>U</b></td><td>Tutup string / batalkan titik terakhir</td></tr>
  </table>
  <h4>Navigasi mouse</h4>
  <table class="rep">
   <tr><td>Roda mouse</td><td>Zoom di kursor</td></tr><tr><td>Tombol tengah seret</td><td>Geser</td></tr>
   <tr><td>Tombol kanan seret</td><td>Putar — pusat putaran selalu titik data di tengah layar</td></tr>
   <tr><td>Klik ganda tombol tengah</td><td>Zoom ke semua data</td></tr>
   <tr><td>Home • panah • PageUp/Down</td><td>Plan • putar 5° • zoom</td></tr>
  </table>
  <h4>DTM</h4>
  <p>Klik tombol gaya di daftar DTM (mis. "Per level") untuk mengatur warna: <b>per level elevasi</b> dengan interval, gradasi, <b>kemiringan</b> (kelas derajat), atau satu warna. Garis segitiga bisa dipertegas dan diberi warna, dan shading membantu membaca relief. Legenda tampil di kiri atas.</p>
  <h4>Volume</h4>
  <p>Volume dihitung eksak dengan perpotongan segitiga TIN (metode prisma segitiga seperti Surpac) dan dilaporkan per segmen batas.</p>
  <h4>Style</h4>
  <p>Impor file <b>.ssi</b> Surpac (menu Style / seret file ke jendela). Warna, pola garis, tebal, simbol marker, metode (garis/marker/label Z) dan rentang <i>mulai, akhir, langkah</i> dibaca otomatis.</p>
  </div>`, { wide: true });
}
export async function about() {
  let ver = 'dev'; try { if (api) ver = await api.version(); } catch { }
  message('Tentang MineGeo', `
  <div class="about">
    <div class="about-logo"></div>
    <h3>MineGeo <small>v${esc(ver)}</small></h3>
    <p>Aplikasi desktop survey &amp; perencanaan tambang: string, DTM, kontur, volume, penampang dan 3D.</p>
    <p>Author: Darma Setiawan<br>WA: 081249272083<br>Email: darma.setiawan@gorontalominerals.com</p>
    <p class="muted">Gratis • berjalan offline di Windows 10/11</p>
  </div>`);
}

export { undo, redo, extent };


// ================= STYLE DTM =================
export async function dtmStyleDialog(id) {
  const d = getDTM(id); if (!d) return;
  const st = dtmStyle(d);
  const pal = Object.entries(PALETTES).filter(([k]) => k !== 'slope').map(([value, p]) => ({ value, label: p.label }));
  const v = await form(`Tampilan DTM — ${d.name}`, [
    { key: 'color', label: 'Pewarnaan permukaan', type: 'select', value: st.color, options: [
      { value: 'single', label: 'Satu warna (padat seperti Surpac)' }, { value: 'band', label: 'Per level elevasi (band / interval)' },
      { value: 'elev', label: 'Gradasi elevasi' }, { value: 'slope', label: 'Kemiringan (slope, derajat)' }] },
    { key: 'palette', label: 'Palet warna', type: 'select', value: st.palette, options: pal, show: v => v.color === 'band' || v.color === 'elev' },
    { key: 'interval', label: 'Interval level (m), 0 = otomatis', type: 'number', value: st.interval, step: 'any', show: v => v.color === 'band' },
    { key: 'slopeClasses', label: 'Batas kelas kemiringan (derajat, pisahkan koma)', value: (st.slopeClasses || DTM_DEFAULT.slopeClasses).join(', '), show: v => v.color === 'slope', hint: 'Contoh: 5, 10, 15, 20, 30, 45, 60' },
    { key: 'single', label: 'Warna permukaan', type: 'color', value: st.single, show: v => v.color === 'single' },
    { key: 'faces', label: 'Tampilkan permukaan (isi segitiga)', type: 'checkbox', value: st.faces !== false },
    { key: 'shading', label: 'Shading (bayangan cahaya)', type: 'select', value: !st.shade ? 'none' : st.flat === false ? 'smooth' : 'flat', options: [
      { value: 'flat', label: 'Faceted per segitiga — tegas seperti Surpac' }, { value: 'smooth', label: 'Halus' }, { value: 'none', label: 'Tanpa shading (warna rata)' }] },
    { key: 'opacity', label: 'Opasitas permukaan (0.05 – 1)', type: 'number', value: st.opacity ?? 1, step: 'any' },
    { key: 'edges', label: 'Tampilkan garis segitiga (TIN)', type: 'checkbox', value: st.edges },
    { key: 'edgeColor', label: 'Warna garis segitiga', type: 'color', value: st.edgeColor, show: v => v.edges },
    { key: 'edgeOpacity', label: 'Ketegasan garis segitiga (0.05 – 1)', type: 'number', value: st.edgeOpacity, step: 'any', show: v => v.edges },
    { key: 'all', label: 'Terapkan juga ke semua DTM lain', type: 'checkbox', value: false }
  ], { okText: 'Terapkan', wide: true });
  if (!v) return;
  const classes = String(v.slopeClasses || '').split(/[,; ]+/).map(Number).filter(x => isFinite(x) && x > 0).sort((a, b) => a - b);
  const patch = { color: v.color, palette: v.palette || st.palette, interval: v.interval > 0 ? v.interval : 0, single: v.single || st.single,
    faces: v.faces, shade: v.shading !== 'none', flat: v.shading === 'flat', opacity: Math.max(0.05, Math.min(1, v.opacity || 1)), edges: v.edges, edgeColor: v.edgeColor || st.edgeColor,
    edgeOpacity: Math.max(0.05, Math.min(1, v.edgeOpacity || 0.55)), slopeClasses: classes.length ? classes : st.slopeClasses };
  const targets = v.all ? S.project.dtms : [d];
  targets.forEach(x => { x.style = { ...dtmStyle(x), ...patch }; });
  S.dirty = true; emit('visual');
}
