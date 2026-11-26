// MineGeo - perintah: file, impor/ekspor, DTM, kontur, volume, dsb.
import { S, emit, addLayer, addItem, addDTM, getLayer, getDTM, activeLayer, checkpoint, serialize, loadProject, resetProject, selected, undo, redo, extent } from './state.js';
import * as IO from './io.js';
import { buildTIN, contours, TinIndex, volumeGrid, tinStats, polyArea, polyLength, bboxOf } from './geom.js';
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
  if (S.sel?.layerId === id) S.sel = null;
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
export function deleteSelected() {
  const s = selected(); if (!s) { toast('Tidak ada objek terpilih', 'warn'); return; }
  checkpoint(); s.layer.items = s.layer.items.filter(i => i !== s.item); S.sel = null; emit('changed'); emit('selection');
}
export function toggleClosed() { const s = selected(); if (!s || s.item.type !== 'line') return; checkpoint(); s.item.closed = !s.item.closed; emit('changed'); emit('selection'); }
export function reverseSel() { const s = selected(); if (!s) return; checkpoint(); s.item.pts.reverse(); emit('changed'); emit('selection'); }
export function toggleType() { const s = selected(); if (!s) return; checkpoint(); s.item.type = s.item.type === 'line' ? 'points' : 'line'; if (s.item.type === 'points') s.item.closed = false; emit('changed'); emit('selection'); }
export async function setSelZ() {
  const s = selected(); if (!s) return;
  const v = await form('Set elevasi semua titik', [
    { key: 'mode', label: 'Cara', type: 'select', options: [{ value: 'set', label: 'Ganti Z menjadi' }, { value: 'add', label: 'Tambah / kurangi Z sebesar' }, ...(S.project.dtms.length ? [{ value: 'dtm', label: 'Ambil Z dari DTM (drape)' }] : [])] },
    { key: 'z', label: 'Nilai (m)', type: 'number', value: s.item.pts[0]?.[2] ?? 0, step: 'any', show: v => v.mode !== 'dtm' },
    { key: 'd', label: 'DTM', type: 'select', options: dtmOptions(), show: v => v.mode === 'dtm' }
  ]);
  if (!v) return;
  checkpoint();
  if (v.mode === 'dtm') {
    const idx = new TinIndex(getDTM(+v.d)); let miss = 0;
    s.item.pts.forEach(p => { const z = idx.zAt(p[0], p[1]); if (z == null) miss++; else p[2] = z; });
    if (miss) toast(`${miss} titik di luar DTM (Z tidak berubah)`, 'warn');
  } else s.item.pts.forEach(p => { p[2] = v.mode === 'set' ? v.z : (+p[2] || 0) + v.z; });
  emit('changed'); emit('selection');
}
export async function moveSelToLayer() {
  const s = selected(); if (!s) return;
  const v = await form('Pindah ke layer', [{ key: 'l', label: 'Layer tujuan', type: 'select', value: String(s.layer.id), options: S.project.layers.map(l => ({ value: String(l.id), label: l.name })) }]);
  if (!v) return;
  const to = getLayer(+v.l); if (!to || to === s.layer) return;
  checkpoint(); s.layer.items = s.layer.items.filter(i => i !== s.item); to.items.push(s.item); S.sel = { layerId: to.id, itemId: s.item.id }; emit('changed'); emit('selection');
}
export async function setSelSn() {
  const s = selected(); if (!s) return;
  const v = await form('Nomor string', [{ key: 'sn', label: 'Nomor string (1–32000)', type: 'number', value: s.item.sn }]);
  if (!v || !(v.sn >= 1)) return;
  checkpoint(); s.item.sn = Math.min(32000, v.sn | 0); emit('changed'); emit('selection');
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
    // koreksi miter
    let k = 1;
    if (prev && next) { const dx = next[0] - P[i][0], dy = next[1] - P[i][1], Ls = Math.hypot(dx, dy) || 1; const c = Math.abs(nx * (dy / Ls) + ny * (-dx / Ls)); k = c > 0.2 ? 1 / c : 5; }
    normals.push([nx * k, ny * k]);
  }
  checkpoint();
  const it = addItem(s.layer, { type: 'line', sn: s.item.sn, closed, pts: P.map((p, i) => [p[0] + normals[i][0] * v.d, p[1] + normals[i][1] * v.d, (+p[2] || 0) + (v.dz || 0), p[3]]) });
  S.sel = { layerId: s.layer.id, itemId: it.id };
  emit('changed'); emit('selection');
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

// ================= VOLUME =================
export async function volume(stockpile = false) {
  if (!S.project.dtms.length) { toast('Butuh minimal 1 DTM', 'warn'); return; }
  const cs = closedStrings();
  const sel = selected();
  const selKey = sel && sel.item.closed ? `${sel.layer.id}:${sel.item.id}` : '';
  if (stockpile && !cs.length) { toast('Volume stockpile butuh string batas tertutup (toe stockpile)', 'warn'); return; }
  const fields = stockpile ? [
    { key: 'top', label: 'DTM permukaan stockpile', type: 'select', options: dtmOptions() },
    { key: 'bnd', label: 'Batas kaki stockpile (string tertutup)', type: 'select', value: selKey || cs[0].value, options: cs, hint: 'Dasar dihitung dari bidang TIN yang dibentuk vertex batas' },
    { key: 'drape', label: 'Ambil elevasi batas dari DTM (drape) — disarankan', type: 'checkbox', value: true },
    { key: 'cell', label: 'Ukuran grid hitung (m), 0 = otomatis', type: 'number', value: 0, step: 'any' },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' }
  ] : [
    { key: 'top', label: 'Permukaan 1 (atas / terbaru, mis. topo aktual)', type: 'select', options: dtmOptions() },
    { key: 'mode', label: 'Dibandingkan dengan', type: 'select', value: S.project.dtms.length > 1 ? 'dtm' : 'elev', options: [{ value: 'dtm', label: 'DTM lain' }, { value: 'elev', label: 'Elevasi datar' }] },
    { key: 'base', label: 'Permukaan 2 (acuan, mis. desain / topo awal)', type: 'select', value: S.project.dtms[1] ? String(S.project.dtms[1].id) : undefined, options: dtmOptions(), show: v => v.mode === 'dtm' },
    { key: 'elev', label: 'Elevasi acuan (m)', type: 'number', value: 0, step: 'any', show: v => v.mode === 'elev' },
    { key: 'bnd', label: 'Batas perhitungan', type: 'select', value: selKey, options: [{ value: '', label: '(seluruh area tumpang)' }, ...cs] },
    { key: 'cell', label: 'Ukuran grid hitung (m), 0 = otomatis', type: 'number', value: 0, step: 'any', hint: 'Lebih kecil = lebih teliti tetapi lebih lama' },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' }
  ];
  const v = await form(stockpile ? 'Volume stockpile' : 'Hitung volume cut / fill', fields, { okText: 'Hitung', wide: true });
  if (!v) return;
  try {
    const topD = getDTM(+v.top);
    const top = new TinIndex(topD);
    const bndItem = itemByKey(v.bnd);
    let base, baseName = '';
    if (stockpile) {
      let bp = bndItem.pts.map(p => [p[0], p[1], +p[2] || 0]);
      if (v.drape) {
        let miss = 0;
        bp = bp.map(p => { const z = top.zAt(p[0], p[1]); if (z == null) { miss++; return p; } return [p[0], p[1], z]; });
        if (miss) toast(`${miss} vertex batas di luar DTM, memakai Z string`, 'warn');
      }
      const tin = buildTIN(bp, { boundary: bp });
      base = new TinIndex(tin); baseName = v.drape ? 'Bidang dasar dari batas (Z dari DTM)' : 'Bidang dasar dari batas (Z string)';
    } else if (v.mode === 'dtm') {
      const bd = getDTM(+v.base); if (!bd) throw new Error('Pilih DTM acuan');
      if (bd === topD) throw new Error('Permukaan 1 dan 2 tidak boleh sama');
      base = new TinIndex(bd); baseName = bd.name;
    } else { base = +v.elev; baseName = `Elevasi ${fmt(base, 2)} m`; }
    toast('Menghitung volume…');
    await new Promise(r => setTimeout(r, 30));
    const r = volumeGrid(top, base, { boundary: bndItem ? bndItem.pts : null, cell: v.cell });
    const rows = stockpile ? [
      ['DTM stockpile', topD.name], ['Batas', bndItem ? `string ${bndItem.sn}` : '-'], ['Dasar', baseName],
      ['Volume stockpile', fmt(r.cut, 2) + ' m³'], ['Volume di bawah dasar (cekungan)', fmt(r.fill, 2) + ' m³'],
      ['Volume bersih', fmt(r.net, 2) + ' m³'],
      ...(v.dens > 0 ? [['Tonase (bersih)', fmt(r.net * v.dens, 1) + ' ton']] : []),
      ['Luas dasar', fmt(r.area, 2) + ' m²'], ['Tinggi maksimum', fmt(r.maxUp, 2) + ' m'], ['Ukuran grid', fmt(r.cell, 3) + ' m (' + r.cells.toLocaleString('id-ID') + ' sel)']
    ] : [
      ['Permukaan 1 (atas)', topD.name], ['Permukaan 2 (acuan)', baseName], ['Batas', bndItem ? `string ${bndItem.sn}` : 'seluruh area tumpang'],
      ['CUT (P1 di atas acuan)', fmt(r.cut, 2) + ' m³'], ['FILL (P1 di bawah acuan)', fmt(r.fill, 2) + ' m³'], ['Bersih (cut − fill)', fmt(r.net, 2) + ' m³'],
      ...(v.dens > 0 ? [['Tonase cut', fmt(r.cut * v.dens, 1) + ' ton'], ['Tonase fill', fmt(r.fill * v.dens, 1) + ' ton']] : []),
      ['Luas dihitung', fmt(r.area, 2) + ' m² (' + fmt(r.area / 10000, 4) + ' ha)'], ['Luas area cut', fmt(r.areaCut, 2) + ' m²'], ['Luas area fill', fmt(r.areaFill, 2) + ' m²'],
      ['Tebal cut maks.', fmt(r.maxUp, 2) + ' m'], ['Tebal fill maks.', fmt(r.maxDown, 2) + ' m'],
      ['Ukuran grid', fmt(r.cell, 3) + ' m (' + r.cells.toLocaleString('id-ID') + ' sel)']
    ];
    const title = stockpile ? 'Volume stockpile' : 'Volume cut/fill';
    const html = report(title, rows);
    const res = await message(title, html, { wide: true, buttons: [{ label: 'Simpan CSV', value: 'csv' }, { label: 'Tutup', primary: true, value: true }] });
    if (res === 'csv') await saveText('volume.csv', [{ name: 'CSV', extensions: ['csv'] }], rows.map(r => `"${r[0]}","${r[1]}"`).join('\r\n'));
  } catch (e) { toast(e.message, 'error'); }
}

// ================= LAIN-LAIN =================
export async function gotoCoord(view) {
  const v = await form('Pergi ke koordinat', [
    { key: 'x', label: 'X / Easting', type: 'number', value: view.cx.toFixed(2), step: 'any' },
    { key: 'y', label: 'Y / Northing', type: 'number', value: view.cy.toFixed(2), step: 'any' },
    { key: 'mark', label: 'Tambahkan titik di lokasi ini (layer aktif)', type: 'checkbox', value: false },
    { key: 'z', label: 'Z titik', type: 'number', value: S.settings.defaultZ, step: 'any', show: v => v.mark }
  ], { okText: 'Pergi' });
  if (!v || !isFinite(v.x) || !isFinite(v.y)) return;
  view.cx = v.x; view.cy = v.y; if (view.scale < 0.5) view.scale = 2;
  if (v.mark) { checkpoint(); const ly = activeLayer(); addItem(ly, { type: 'points', sn: 99, pts: [[v.x, v.y, isFinite(v.z) ? v.z : 0, 'GOTO']] }); emit('changed'); }
  view.draw();
}
export async function settingsDialog() {
  const v = await form('Pengaturan tampilan', [
    { key: 'zExag', label: 'Pembesaran vertikal 3D (Z exaggeration)', type: 'number', value: S.settings.zExag, step: 'any' },
    { key: 'vexag', label: 'Pembesaran vertikal penampang', type: 'number', value: S.settings.vexag, step: 'any' },
    { key: 'defaultZ', label: 'Z default untuk digitize', type: 'number', value: S.settings.defaultZ, step: 'any' },
    { key: 'grid', label: 'Tampilkan grid koordinat', type: 'checkbox', value: S.settings.grid },
    { key: 'labels', label: 'Tampilkan label titik/elevasi', type: 'checkbox', value: S.settings.labels }
  ], { okText: 'Terapkan' });
  if (!v) return;
  S.settings.zExag = v.zExag > 0 ? v.zExag : 1; S.settings.vexag = v.vexag > 0 ? v.vexag : 1;
  S.settings.defaultZ = isFinite(v.defaultZ) ? v.defaultZ : 0; S.settings.grid = v.grid; S.settings.labels = v.labels;
  emit('settings');
}
export function stringStatsRows(layer, it) {
  const rows = [['Layer', layer.name], ['Nomor string', it.sn], ['Tipe', it.type === 'line' ? (it.closed ? 'Garis tertutup (polygon)' : 'Garis terbuka') : 'Titik'], ['Jumlah titik', it.pts.length]];
  if (it.type === 'line' && it.pts.length > 1) {
    rows.push(['Panjang 2D', fmt(polyLength(it.pts, it.closed, false), 3) + ' m'], ['Panjang 3D', fmt(polyLength(it.pts, it.closed, true), 3) + ' m']);
    if (it.closed && it.pts.length > 2) rows.push(['Luas', fmt(polyArea(it.pts), 2) + ' m²'], ['Luas (ha)', fmt(polyArea(it.pts) / 10000, 4) + ' ha']);
  }
  const b = bboxOf(it.pts);
  rows.push(['Z min / maks', `${fmt(b[4], 3)} / ${fmt(b[5], 3)}`]);
  return rows;
}

export function help() {
  message('Panduan singkat MineGeo', `
  <div class="help">
  <h4>Alur kerja umum</h4>
  <ol>
    <li><b>Impor data</b> lewat menu <i>Impor</i>: string Surpac (.str), DXF, titik CSV/TXT, atau GPX.</li>
    <li><b>Buat DTM</b> (menu DTM → Buat DTM). Gunakan batas tertutup atau panjang sisi maksimum agar tepi rapi.</li>
    <li><b>Kontur</b>: DTM → Buat kontur. <b>Volume</b>: Analisis → Volume cut/fill atau Volume stockpile.</li>
    <li><b>Penampang</b>: pilih alat Penampang (S), klik A lalu B di peta.</li>
    <li>Simpan proyek (.mgp) dengan Ctrl+S. Ekspor kembali ke STR / DXF / CSV.</li>
  </ol>
  <h4>Pintasan keyboard</h4>
  <table class="rep">
   <tr><td>V</td><td>Pilih / edit</td></tr><tr><td>L</td><td>Digitize garis</td></tr><tr><td>P</td><td>Digitize titik</td></tr>
   <tr><td>M</td><td>Ukur jarak & azimuth</td></tr><tr><td>S</td><td>Penampang</td></tr><tr><td>F</td><td>Zoom ke semua data</td></tr>
   <tr><td>K</td><td>Ketik koordinat saat digitize</td></tr><tr><td>C</td><td>Tutup string saat digitize</td></tr>
   <tr><td>Enter / klik kanan</td><td>Selesai digitize</td></tr><tr><td>Backspace</td><td>Hapus titik terakhir saat digitize</td></tr>
   <tr><td>Delete</td><td>Hapus objek terpilih</td></tr><tr><td>Ctrl+Z / Ctrl+Y</td><td>Undo / Redo</td></tr>
   <tr><td>Ctrl+S / Ctrl+O</td><td>Simpan / Buka proyek</td></tr><tr><td>Tab</td><td>Ganti tampilan 2D ↔ 3D</td></tr>
   <tr><td>Roda mouse</td><td>Zoom • tombol tengah/kanan seret = geser peta</td></tr>
  </table>
  <h4>Catatan koordinat</h4>
  <p>MineGeo memakai koordinat proyeksi (UTM / lokal) dalam meter. Format .str mengikuti Surpac: kolom Y (Northing) lalu X (Easting).</p>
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
