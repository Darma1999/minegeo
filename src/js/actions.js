// MineGeo - perintah: file, impor/ekspor, DTM, kontur, volume, dsb.
import { parseSnRange } from './tsearch.js';
import { openUpdateCenter } from './updateui.js';
import { S, emit, addLayer, addItem, addDTM, getLayer, getDTM, activeLayer, checkpoint, serialize, loadProject, resetProject, selected, selItems, setSel, undo, redo, extent, newId, setLocked, isLocked } from './state.js';
import * as E from './edit.js';
import { parseSSI, newStyle, autoStyles, autoStylesFor, invalidateStyles, setStyleForSn, LINE_TYPES, MARKERS, effStyle, labelsFor, setStrLabel, styleForSn, layerStyleSrc, styleListOf, makeLayerStyles, STYLE_SRC, usesStyle } from './styles.js';
import { dtmStyle, PALETTES, DTM_DEFAULT, solidStyle } from './dtmstyle.js';
import { freeName, groupNames, assignGroup } from './layergrp.js';
import { getLang, setLang, LANGS, NUM, PLAIN, dateLoc, trHtml, trS } from './i18n.js';
import { fC, fD, fA } from './prec.js';
import { buildCDT, filterTris, compact, clipDTMExact } from './cdt.js';
import { layerSig, markClean, isDirty, dirtyLayers, FORMATS } from './layerfile.js';
import * as T from './tools.js';
import SB from '../../surpacbin.js';
import * as IO from './io.js';
import * as CAD from './cad.js';
import * as CV from './convert.js';
import * as GR from './georef.js';
import * as XS from './xsec.js';
import * as GO from './gisoverlay.js';
import polygonClipping from 'polygon-clipping';
import * as PL from './plot.js';
import { buildTIN, contours, smoothLine, simplifyLine, clipPolyline, lineLength, TinIndex, volumeExact, cutFillOutputs, meshVolume, tinStats, polyArea, polyLength, bboxOf } from './geom.js';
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
function dtmOptions() { return S.project.dtms.filter(d => !d.solid).map(d => ({ value: String(d.id), label: d.name })); }   // solid cut/fill bukan permukaan
function report(title, rows, extraHtml = '') {
  const html = `<table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>${extraHtml}`;
  S.report.unshift({ title, rows, time: new Date().toLocaleString(dateLoc()) });
  emit('report');
  return html;
}
async function saveText(defaultPath, filters, text) {
  if (!api) { // mode browser (uji)
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = defaultPath; a.click(); return defaultPath;
  }
  return api.saveFile({ defaultPath, filters, text });
}
// isi berkas dari peramban / seret-jatuh: STR & DTM biner Surpac ikut diterjemahkan → { text } atau { text:'', err }
export async function fileText(f) { try { return { text: SB.decode(await f.arrayBuffer(), f.name) }; } catch (e) { return { text: '', err: e.message }; } }
async function openText(filters, multi = true, title) {
  if (!api) {
    return new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = multi;
      inp.accept = filters.flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => res(await Promise.all([...inp.files].map(async f => ({ name: f.name, path: f.name, ...await fileText(f) }))));
      inp.click();
    });
  }
  return api.openFiles({ filters, multi, title });
}

function applyImport(res, fileName, file = null) {
  let nL = 0, nP = 0, nD = 0; const added = [];
  const single = res.layers.filter(l => l.items.length).length === 1;
  for (const l of res.layers) {
    if (!l.items.length) continue;
    const ly = addLayer(l.name, l.items); nL++; added.push(ly.id);
    if (l.fields && l.fields.length) ly.fields = l.fields.map(f => ({ ...f }));
    // layer terhubung ke file asal (hanya bila format bisa ditulis balik tanpa kehilangan data)
    ly.file = file && single && file.path ? { path: file.path, format: file.format, ...(file.kind ? { kind: file.kind } : {}) } : null;
    if (fileName) ly.src = String(fileName).split(/[\\/]/).pop();   // nama file sumber selalu tampil di panel layer
    markClean(ly);
    ly.items.forEach(i => nP += i.pts.length);
    S.activeLayerId = ly.id;
  }
  for (const d of res.dtms) { addDTM(d.name, d.pts, d.tris); nD++; }
  // satu file menjadi banyak layer (DXF / DWG / GeoPackage per layer) → dikumpulkan dalam satu grup bernama file itu
  if (added.length > 1) { const g = freeName(stripExt(String(fileName || '').split(/[\\/]/).pop()) || 'Impor', groupNames(S.project.layers)); S.project.layers = assignGroup(S.project.layers, added, g); }
  if (!nL && !nD) { toast(`Tidak ada data terbaca dari ${fileName}`, 'warn'); return false; }
  toast(`${fileName}: ${nL} layer, ${nP.toLocaleString(NUM, PLAIN)} titik${nD ? `, ${nD} DTM` : ''}`, 'ok');
  return true;
}

// ================= FILE / PROYEK =================
export async function confirmDiscard() {
  const dl = dirtyLayers();
  const dd = S.project.dtms.filter(isDtmDirty);
  if (dl.length || dd.length) {
    const fn = (f) => f ? esc(f.path.split(/[\\/]/).pop()) : '<i>belum ada file</i>';
    const r = await message('Data belum disimpan', `<p>Data berikut sudah diedit / dibuat tetapi belum disimpan ke file:</p>
      <table class="rep">${dl.map(l => `<tr><td>● Layer ${esc(l.name)}</td><td>${fn(l.file)}</td></tr>`).join('')}${dd.map(d => `<tr><td>● ${d.solid ? 'Solid' : 'DTM'} ${esc(d.name)}</td><td>${fn(d.file)}</td></tr>`).join('')}</table>`,
      { buttons: [{ label: 'Batal', value: 'cancel' }, { label: 'Jangan simpan', value: 'discard' }, { label: 'Simpan semua', primary: true, value: 'save' }] });
    if (!r || r === 'cancel') return false;
    if (r === 'save') {
      for (const l of dl) { const ok = await saveLayer(l.id); if (!ok) return false; }
      for (const d of dd) { const ok = await saveDTM(d.id); if (!ok) return false; }
    }
  }
  // tata letak peta hanya tersimpan di proyek .mgp: proyek yang belum punya file pun ditanyakan, supaya tata letak tidak hilang
  if (S.dirty && api && (S.path || (S.project.layouts || []).length)) {
    const r = await api.confirm({ message: 'Proyek MineGeo (.mgp) belum disimpan.', detail: 'Simpan proyek sebelum melanjutkan?', buttons: ['Simpan', 'Jangan simpan', 'Batal'], type: 'warning' });
    if (r === 0) return !!(await saveProject());
    return r === 1;
  }
  return true;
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
  try {
    const { twins } = loadProject(f.text); S.path = f.path; pushRecent(f.path, S.project.name); emit('project');
    toast(`Proyek "${S.project.name}" dibuka`, 'ok');
    if (twins.length) emit('log', `${twins.length} DTM / solid bernama sama diberi nomor supaya bisa dibedakan: ${twins.slice(0, 6).map(t => t.to).join(', ')}${twins.length > 6 ? ', …' : ''}`);
  }
  catch (e) { toast('Gagal membuka: ' + e.message, 'error'); }
}
// ================= PROYEK TERAKHIR =================
const RECENT_KEY = 'mg-recent';
export function recentList() { try { const l = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(l) ? l.filter(r => r && r.path) : []; } catch { return []; } }
const samePath = (a, b) => String(a || '').replace(/\\/g, '/').toLowerCase() === String(b || '').replace(/\\/g, '/').toLowerCase();
export function pushRecent(path, name) {
  if (!path) return;
  const l = recentList().filter(r => !samePath(r.path, path));
  l.unshift({ path, name: name || baseName(String(path).split(/[\\/]/).pop()), t: Date.now() });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(l.slice(0, 15))); } catch { }
  emit('recent');
}
export function removeRecent(path) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(recentList().filter(r => !samePath(r.path, path)))); } catch { } emit('recent'); }
export async function openRecent(path) {
  if (S.path && samePath(S.path, path)) { toast('Proyek ini sedang terbuka', 'info'); return false; }
  if (api) {
    const st = await api.statFile(path);
    if (!st) {
      const r = await message('Proyek tidak ditemukan', `<p>File proyek tidak ada lagi di lokasi ini (dipindah, diganti nama, atau dihapus):</p><p><code>${esc(path)}</code></p>`, { buttons: [{ label: 'Biarkan', value: null }, { label: 'Hapus dari daftar', primary: true, value: 'rm' }] });
      if (r === 'rm') removeRecent(path);
      return false;
    }
  }
  try { await openProject(path); return samePath(S.path, path); }
  catch (e) { toast('Gagal membuka proyek: ' + e.message, 'error'); return false; }
}
export async function recentDialog() {
  for (;;) {
    const l = recentList();
    if (!l.length) { await message('Proyek terakhir', '<p class="muted">Belum ada proyek yang dibuka / disimpan. Daftar terisi otomatis setiap kali proyek (.mgp) dibuka atau disimpan.</p>'); return; }
    const ex = api ? await Promise.all(l.map(r => api.statFile(r.path).then(x => !!x).catch(() => false))) : l.map(() => true);
    const body = document.createElement('div');
    body.innerHTML = `<div class="recent">${l.map((r, i) => `<label class="rrow${ex[i] ? '' : ' missing'}"><input type="radio" name="rp" value="${i}" ${i === 0 ? 'checked' : ''}><div><b>${esc(r.name)}</b>${S.path && samePath(S.path, r.path) ? ' <span class="ctag">terbuka</span>' : ''}${ex[i] ? '' : ' <span class="warnc">file tidak ditemukan</span>'}<br><small class="muted">${esc(r.path)} • ${new Date(r.t).toLocaleString(dateLoc())}</small></div></label>`).join('')}</div>`;
    body.addEventListener('dblclick', (e) => { const rr = e.target.closest('.rrow'); if (rr) body.closest('.modal')?.querySelector('.modal-foot .btn.primary')?.click(); });
    const act = await message('Proyek terakhir', '', { body, wide: true, buttons: [{ label: 'Tutup', value: null }, { label: 'Hapus dari daftar', value: 'rm' }, { label: 'Bersihkan yang hilang', value: 'clean' }, { label: 'Buka', primary: true, value: 'open' }] });
    const i = +(body.querySelector('input[name=rp]:checked')?.value ?? -1);
    if (act === 'rm' && l[i]) { removeRecent(l[i].path); continue; }
    if (act === 'clean') { l.forEach((r, k) => { if (!ex[k]) removeRecent(r.path); }); continue; }
    if (act === 'open' && l[i]) await openRecent(l[i].path);
    return;
  }
}
export async function saveProject(as = false) {
  const text = serialize();
  let p;
  if (api) p = await api.saveFile({ path: as ? null : S.path, defaultPath: (S.project.name || 'proyek') + '.mgp', filters: [{ name: 'Proyek MineGeo', extensions: ['mgp'] }], text });
  else p = await saveText((S.project.name || 'proyek') + '.mgp', [], text);
  if (!p) return null;
  S.path = p; S.dirty = false;
  if (api) S.project.name = baseName(p.split(/[\\/]/).pop());
  pushRecent(p, S.project.name);
  emit('title'); toast('Proyek tersimpan', 'ok');
  return p;
}
export async function renameProject() {
  const v = await form('Ganti nama proyek', [{ key: 'name', label: 'Nama', value: S.project.name }]);
  if (v && v.name) { S.project.name = v.name; S.dirty = true; emit('title'); }
}

// ================= IMPOR =================
// Impor terpadu: satu pintu seperti Ekspor — pilih format di dialog (atau Otomatis dari ekstensi file), lalu
// diteruskan ke pengimpor format masing-masing (opsi tiap format tetap sama seperti menu lamanya).
export const IMPORT_FORMATS = [
  { v: 'auto', l: 'Otomatis dari ekstensi file (boleh banyak file berbeda format)', ext: ['str', 'dxf', 'dwg', 'shp', 'csv', 'txt', 'xyz', 'pts', 'gpx', 'kml', 'geojson', 'json', 'xml', 'landxml', 'ssi', 'mgs', 'mgsv'] },   // .mgsv = proyek Survey, diteruskan ke jendela Survey
  { v: 'str', l: 'String Surpac (.str)', ext: ['str'] },
  { v: 'dtm', l: 'DTM Surpac (.dtm + .str)', ext: ['dtm'] },
  { v: 'dxf', l: 'AutoCAD DXF (.dxf) — juga dari QGIS / ArcGIS / Civil 3D', ext: ['dxf'] },
  { v: 'dwg', l: 'AutoCAD DWG (.dwg) — juga dari ArcGIS / Civil 3D', ext: ['dwg'] },
  { v: 'shp', l: 'ESRI Shapefile (.shp + .dbf + .prj)', ext: ['shp'] },
  { v: 'csv', l: 'Titik CSV / TXT / XYZ', ext: ['csv', 'txt', 'xyz', 'pts'] },
  { v: 'gpx', l: 'GPS GPX (→ UTM)', ext: ['gpx'] },
  { v: 'kml', l: 'Google Earth KML (→ UTM)', ext: ['kml'] },
  { v: 'geojson', l: 'GeoJSON (.geojson / .json)', ext: ['geojson', 'json'] },
  { v: 'landxml', l: 'LandXML TIN (.xml)', ext: ['xml', 'landxml'] },
  { v: 'ssi', l: 'Style string (.ssi / .mgs)', ext: ['ssi', 'mgs', 'mgsv'] }
];
export async function importAny(preFmt = null) {
  let last = 'auto'; try { last = localStorage.getItem('mg-imp-fmt') || 'auto'; } catch { }
  const v = await form('Impor data', [
    { key: 'p', type: 'html', html: '<p class="muted">Pilih format file yang akan diimpor. <b>Otomatis</b> mengenali format dari ekstensi file sehingga beberapa file berbeda format bisa diimpor sekaligus. Opsi khusus tiap format (layer CAD, kolom Shapefile, zona UTM, dll.) tetap ditanyakan setelah file dipilih.</p>' },
    { key: 'fmt', label: 'Format', type: 'select', value: preFmt || last, options: IMPORT_FORMATS.map(f => ({ value: f.v, label: f.l })) }
  ], { okText: 'Pilih file…' });
  if (!v) return;
  try { localStorage.setItem('mg-imp-fmt', v.fmt); } catch { }
  const direct = { str: importSTR, dtm: importSurpacDTM, dxf: importDXF, dwg: importDWG, shp: importSHP, csv: importCSV, gpx: importGPX, kml: importKML, geojson: importGeoJSON, landxml: importLandXML, ssi: importSSI };
  if (v.fmt !== 'auto') return direct[v.fmt]();
  // otomatis: pilih banyak file → kelompokkan per format → pengimpor masing-masing
  if (!api?.pickPaths) { toast('Impor otomatis hanya di aplikasi desktop — pilih format tertentu', 'warn'); return; }
  const F = IMPORT_FORMATS[0];
  const files = await api.pickPaths({ title: 'Impor data (format otomatis)', filters: [{ name: 'Semua format yang didukung', extensions: F.ext }, ...IMPORT_FORMATS.slice(1).filter(f => f.v !== 'dtm').map(f => ({ name: f.l, extensions: f.ext }))] });
  if (!files || !files.length) return;
  const groups = new Map();
  for (const f of files) {
    const ext = String(f.name).split('.').pop().toLowerCase();
    const fmt = IMPORT_FORMATS.slice(1).find(x => x.ext.includes(ext))?.v;
    if (!fmt) { toast(`${f.name}: format .${ext} tidak dikenal`, 'warn'); continue; }
    if (!groups.has(fmt)) groups.set(fmt, []); groups.get(fmt).push(f);
  }
  const text = async (f) => ({ name: f.name, path: f.path, text: await api.readFile(f.path).then(t => (t && typeof t === 'object' ? t.text : t)) });
  for (const [fmt, fs] of groups) {
    try {
      if (fmt === 'dwg') { await importDWG(fs); continue; }
      if (fmt === 'shp') { await importSHP(fs); continue; }
      const T = []; for (const f of fs) T.push(await text(f));
      if (fmt === 'csv') { for (const t of T) await (/\.txt$/i.test(t.name) ? fieldImport([t]) : importCSV([t])); continue; }
      await direct[fmt](T);
    } catch (e) { toast(`Gagal mengimpor ${fs.map(f => f.name).join(', ')}: ${e.message}`, 'error'); }
  }
}
export async function importSTR(given) {
  const files = given || await openText([{ name: 'Surpac string', extensions: ['str'] }], true, 'Impor string Surpac');
  if (!files.length) return;
  checkpoint();
  let ok = false;
  for (const f of files) { try { if (f.err) throw new Error(f.err); ok = applyImport(IO.parseSTR(f.text, baseName(f.name)), f.name, { path: f.path, format: 'str' }) || ok; } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
  if (ok) emit('imported');
}
// ---------- CAD: DXF & DWG (garis, polyline 2D/3D, busur, lingkaran, elips, spline, titik, teks, blok, 3DFACE) ----------
export async function importDXF(given) {
  const files = given || await openText([{ name: 'AutoCAD DXF', extensions: ['dxf'] }], true, 'Impor DXF');
  if (!files.length) return;
  for (const f of files) {
    try {
      const db = CAD.dxfToDb(f.text);
      if (!db.entities.length) { checkpoint(); if (applyImport(IO.parseDXF(f.text, baseName(f.name)), f.name)) emit('imported'); continue; }
      await importCadDb(db, f.name, 'DXF');
    } catch (e) {
      // cadangan: pembaca DXF lama
      try { checkpoint(); if (applyImport(IO.parseDXF(f.text, baseName(f.name)), f.name)) emit('imported'); } catch { toast(`${f.name}: ${e.message}`, 'error'); }
    }
  }
}
export async function importDWG(given) {
  if (!api?.cadRead) { toast('Impor DWG hanya di aplikasi desktop', 'warn'); return; }
  const files = given || await api.pickPaths({ title: 'Impor AutoCAD DWG', filters: [{ name: 'AutoCAD DWG / DXF', extensions: ['dwg', 'dxf'] }] });
  if (!files || !files.length) return;
  for (const f of files) {
    if (/\.dxf$/i.test(f.name)) { const t = await api.readFile(f.path); if (t) await importDXF([t]); continue; }
    toast(`Membaca ${f.name}…`); await new Promise(r => setTimeout(r, 30));
    let odaPath = null; try { odaPath = localStorage.getItem('mg-oda-path') || null; } catch { }
    const r = await api.cadRead(f.path, { odaPath });
    if (r.ok && r.db) { await importCadDb(r.db, f.name, 'DWG'); continue; }
    if (r.ok && r.dxfText) { toast(`${f.name} dibaca lewat ODA File Converter`, 'info'); await importCadDb(CAD.dxfToDb(r.dxfText), f.name, 'DWG (via ODA)'); continue; }
    if (r.cancelled) { toast(`${f.name}: ${r.error}`, 'warn'); continue; }
    const go = await message('DWG tidak dapat dibaca', `<p><b>${esc(f.name)}</b> tidak dapat dibaca oleh pembaca DWG bawaan (LibreDWG).</p><p class="muted">${esc(r.error || '')}</p>
      <p>Cadangan: <b>ODA File Converter</b> (gratis dari opendesign.com) — ${r.oda && /tidak ditemukan/.test(r.oda) ? 'belum terpasang / tidak ditemukan.' : esc(r.oda || '')}</p>
      <p class="muted">Setelah dipasang, MineGeo otomatis menemukannya di Program Files\\ODA. Bila dipasang di lokasi lain, pilih file ODAFileConverter.exe. Alternatif lain: simpan sebagai DXF di AutoCAD lalu impor DXF.</p>`,
      { buttons: [{ label: 'Tutup', value: null }, { label: 'Pilih ODAFileConverter.exe…', primary: true, value: 'pick' }] });
    if (go === 'pick') {
      const ex = await api.pickPath({ title: 'Pilih ODAFileConverter.exe', filters: [{ name: 'Program', extensions: ['exe'] }] });
      if (ex) { try { localStorage.setItem('mg-oda-path', ex.path); } catch { } const r2 = await api.cadRead(f.path, { odaPath: ex.path, forceOda: true }); if (r2.ok && r2.dxfText) await importCadDb(CAD.dxfToDb(r2.dxfText), f.name, 'DWG (via ODA)'); else toast('ODA File Converter gagal: ' + (r2.oda || r2.error || ''), 'error'); }
    }
  }
}
// dialog opsi impor CAD (DWG / DXF), lalu masukkan ke proyek
async function importCadDb(db, fileName, kind) {
  const sum = CAD.cadSummary(db);
  if (!sum.total) { toast(`${fileName}: tidak ada objek di model space`, 'warn'); return false; }
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('mg-cad-opts') || '{}'); } catch { }
  const o0 = { ...CAD.CAD_DEFAULTS, ...saved };
  const v = await form(`Impor ${kind} — ${fileName}`, [
    { key: 'p', type: 'html', html: `<p class="muted">${sum.total.toLocaleString(NUM, PLAIN)} objek di ${sum.layers.length} layer CAD. Garis, polyline 2D/3D, busur, lingkaran, elips, spline, titik, teks, blok, arsiran (HATCH) dan 3DFACE diimpor; dimensi & solid 3D dilewati. Cocok untuk DXF/DWG dari AutoCAD, QGIS, ArcGIS, Civil 3D, Global Mapper.</p>` },
    { key: 'layers', label: 'Layer CAD yang diimpor', type: 'checklist', value: sum.layers.map(l => l.name), options: sum.layers.map(l => ({ value: l.name, label: `${l.name} (${l.n})` })) },
    { key: 'split', label: 'Susunan layer', type: 'select', value: o0.split ? '1' : '0', options: [{ value: '1', label: 'Satu layer MineGeo per layer CAD' }, { value: '0', label: 'Gabung menjadi satu layer' }] },
    { key: 'snMode', label: 'Nomor string', type: 'select', value: o0.snMode, options: [{ value: 'layer', label: 'Per layer CAD (1, 2, 3, …)' }, { value: 'color', label: 'Dari warna objek (indeks warna AutoCAD)' }, { value: 'one', label: 'Semua string 1' }] },
    { key: 'text', label: 'Teks', type: 'select', value: o0.text, options: [{ value: 'desc', label: 'Titik dengan teks sebagai deskripsi' }, { value: 'elev', label: 'Teks angka → titik elevasi (Z = angka, mis. label spot height)' }, { value: 'skip', label: 'Abaikan teks' }] },
    { key: 'blocks', label: 'Blok (INSERT)', type: 'select', value: o0.blocks, options: [{ value: 'point', label: 'Titik di posisi blok (nama + atribut sebagai deskripsi)' }, { value: 'explode', label: 'Pecah isi blok menjadi garis / titik' }, { value: 'skip', label: 'Abaikan blok' }] },
    { key: 'hatch', label: 'Arsiran (HATCH) — polygon dari QGIS / ArcGIS sering ditulis sebagai HATCH', type: 'select', value: o0.hatch || 'line', options: [{ value: 'line', label: 'Batas arsiran → garis tertutup (polygon)' }, { value: 'skip', label: 'Abaikan arsiran' }] },
    { key: 'attrs', label: 'Atribut objek dari XDATA (ArcGIS) & atribut blok → tabel atribut', type: 'checkbox', value: o0.attrs !== false },
    { key: 'faces', label: '3DFACE / polyface menjadi DTM (permukaan)', type: 'checkbox', value: o0.faces },
    { key: 'segs', label: 'Segmen per lingkaran untuk busur / lingkaran / elips', type: 'number', value: o0.segs },
    { key: 'name', label: 'Nama dasar layer', value: baseName(fileName) }
  ], { okText: 'Impor', wide: true });
  if (!v) return false;
  const opts = { split: v.split === '1', snMode: v.snMode, text: v.text, blocks: v.blocks, faces: v.faces, hatch: v.hatch, attrs: v.attrs, segs: Math.max(8, v.segs | 0 || 72) };
  try { localStorage.setItem('mg-cad-opts', JSON.stringify(opts)); } catch { }
  const res = CAD.cadToLayers(db, v.name || baseName(fileName), { ...opts, layers: v.layers });
  checkpoint();
  const ok = applyImport({ layers: res.layers, dtms: res.dtms }, fileName);
  if (ok) {
    emit('imported');
    const sk = Object.entries(res.stats.skipped).map(([k, n]) => `${k} ${n}`).join(', ');
    emit('log', `${kind} ${fileName}: ${res.stats.lines} garis, ${res.stats.points} titik, ${res.stats.faces} 3DFACE${sk ? ' • dilewati: ' + sk : ''}`);
  }
  return ok;
}
// ---------- Shapefile (.shp + .dbf + .prj): titik, garis, polygon 2D / Z ----------
export async function importSHP(given) {
  if (!api) { toast('Impor Shapefile hanya di aplikasi desktop', 'warn'); return; }
  const files = given || await api.pickPaths({ title: 'Impor Shapefile', filters: [{ name: 'ESRI Shapefile', extensions: ['shp'] }] });
  if (!files || !files.length) return;
  for (const f of files) {
    try {
      const stem = f.path.replace(/\.shp$/i, '');
      const shp = await api.readBinary(f.path); if (!shp) throw new Error('File tidak ditemukan');
      const dbf = (await api.readBinary(stem + '.dbf')) || (await api.readBinary(stem + '.DBF'));
      const prj = (await api.readText(stem + '.prj').catch(() => null)) || (await api.readText(stem + '.PRJ').catch(() => null));
      const cpg = (await api.readText(stem + '.cpg').catch(() => null)) || '';
      const enc = /1252|latin/i.test(cpg) ? 'windows-1252' : /utf/i.test(cpg) || !cpg ? 'utf-8' : cpg.trim();
      const res = IO.parseSHP(new Uint8Array(shp.data), dbf ? new Uint8Array(dbf.data) : null, enc);
      if (!res.features.length) { toast(`${f.name}: tidak ada fitur`, 'warn'); continue; }
      const flds = res.fields.map(x => ({ value: x.name, label: `${x.name} (${x.type === 'N' || x.type === 'F' ? 'angka' : 'teks'})` }));
      const numF = res.fields.filter(x => x.type === 'N' || x.type === 'F');
      const guess = (re, list = res.fields) => (list.find(x => re.test(x.name)) || {}).name || '';
      const geo = IO.prjIsGeographic(prj);
      const utm = IO.prjUtmZone(prj);
      const hasZ = [11, 13, 15, 18].includes(res.type);
      const kinds = { point: 0, line: 0, poly: 0 }; res.features.forEach(x => kinds[x.kind]++);
      const crs = S.project.crs || {};
      const v = await form(`Impor Shapefile — ${f.name}`, [
        { key: 'p', type: 'html', html: `<p class="muted">${res.features.length.toLocaleString(NUM, PLAIN)} fitur: ${kinds.point} titik, ${kinds.line} garis, ${kinds.poly} polygon • ${hasZ ? 'ber-Z (3D)' : '2D'} • ${dbf ? res.fields.length + ' kolom atribut' : 'tanpa .dbf'}${prj ? ' • ' + (geo ? 'koordinat geografis (lintang/bujur)' : utm ? `UTM zona ${utm.zone}${utm.south ? 'S' : 'N'}` : 'koordinat proyeksi') : ''}</p>` },
        { key: 'snField', label: 'Nomor string dari kolom', type: 'select', value: guess(/^(string|str|sn|strno|string_no)$/i) || '', options: [{ value: '', label: '(nomor tetap di bawah)' }, ...flds] },
        { key: 'snConst', label: 'Nomor string tetap', type: 'number', value: 1, show: (x) => !x.snField },
        { key: 'descField', label: 'Deskripsi dari kolom', type: 'select', value: guess(/^(desc|description|deskripsi|name|nama|code|kode|label|text|layer)$/i) || '', options: [{ value: '', label: '(tidak ada)' }, ...flds] },
        { key: 'zMode', label: 'Elevasi (Z)', type: 'select', value: hasZ ? 'geom' : (guess(/^(z|elev|elevation|elevasi|rl|height|contour|kontur|level)$/i, numF) ? 'field' : 'const'), options: [{ value: 'geom', label: 'Dari geometri (Shapefile Z)' }, { value: 'field', label: 'Dari kolom atribut' }, { value: 'const', label: 'Nilai tetap' }] },
        { key: 'zField', label: 'Kolom elevasi', type: 'select', value: guess(/^(z|elev|elevation|elevasi|rl|height|contour|kontur|level)$/i, numF) || numF[0]?.name || '', options: numF.map(x => ({ value: x.name, label: x.name })), show: (x) => x.zMode === 'field' },
        { key: 'zConst', label: 'Elevasi tetap', type: 'number', value: 0, step: 'any', show: (x) => x.zMode === 'const' },
        ...(geo ? [{ key: 'zone', label: 'Konversi lintang/bujur ke UTM zona', type: 'number', value: crs.zone || Math.floor(((res.bbox[0] + res.bbox[2]) / 2 + 180) / 6) + 1 },
          { key: 'south', label: 'Belahan selatan', type: 'checkbox', value: crs.south ?? ((res.bbox[1] + res.bbox[3]) / 2 < 0) }] : []),
        { key: 'name', label: 'Nama layer', value: baseName(f.name) }
      ], { okText: 'Impor', wide: true });
      if (!v) continue;
      const toXY = geo ? (x, y) => { const u = IO.latLonToUTM(y, x, v.zone | 0); return [u[0], u[1]]; } : null;
      const r = IO.shpToItems(res, { snField: v.snField || null, snConst: v.snConst | 0 || 1, descField: v.descField || null, zMode: v.zMode, zField: v.zField, zConst: v.zConst, toXY });
      checkpoint();
      // layer terhubung ke file .shp asal (nama file tampil, Simpan menulis balik beserta tabel atribut) — kecuali bila koordinat dikonversi dari geografis
      if (applyImport({ layers: [{ name: v.name || baseName(f.name), items: r.items, fields: r.fields }], dtms: [] }, f.name, !geo && f.path ? { path: f.path, format: 'shp', kind: ['poly', 'line', 'point'].reduce((a, k) => kinds[k] > kinds[a] ? k : a, 'poly') } : null)) {
        if (geo && !S.project.crs) { S.project.crs = { zone: v.zone | 0, south: !!v.south }; }
        emit('imported');
        if (r.snMap.size) emit('log', `Shapefile ${f.name}: nilai kolom ${v.snField} → nomor string: ${[...r.snMap].slice(0, 8).map(([k, n]) => `${k || '(kosong)'}=${n}`).join(', ')}${r.snMap.size > 8 ? '…' : ''}`);
      }
    } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); }
  }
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
// ================= EKSPOR KE FORMAT LAIN (tanpa mengubah file layer) =================
const safeName = (n) => String(n || 'minegeo').replace(/[\\/:*?"<>|]/g, '_').trim() || 'minegeo';
const MULTI_LAYER = new Set(['dxf', 'dwg', 'kml', 'gpx', 'csv']);
const LAYER_FILE_FMT = { str: 'str', dxf: 'dxf', csv: 'csv', geojson: 'geojson', kml: 'kml', gpx: 'gpx', shp: 'shp', dwg: 'dwg' };
export async function exportLayersAs(preFmt = null, target = null, preIds = null) {
  const L0 = S.project.layers.filter(l => l.items.length);
  if (!L0.length) { toast('Belum ada layer berisi data', 'warn'); return false; }
  let v;
  if (target) v = { layers: target.layers || L0.map(l => String(l.id)), fmt: target.fmt, mode: target.mode || 'one', dtms: target.dtms || [], reopen: !!target.reopen };
  else {
    const act = activeLayer();
    v = await form('Ekspor layer ke format lain', [
      { key: 'p', type: 'html', html: '<p class="muted">Ekspor menulis salinan dalam format lain; layer tetap terhubung ke file aslinya (berbeda dengan <b>Simpan sebagai</b>).</p>' },
      { key: 'layers', label: 'Layer', type: 'checklist', value: preIds ? preIds.map(String) : [String((act && act.items.length ? act : L0[0]).id)], options: L0.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.length} string)` })) },
      { key: 'fmt', label: 'Format tujuan', type: 'select', value: preFmt || (() => { try { return localStorage.getItem('mg-exp-fmt') || 'dxf'; } catch { return 'dxf'; } })(), options: Object.entries(CV.LAYER_FORMATS).map(([value, f]) => ({ value, label: f.label })) },
      { key: 'mode', label: 'Bila lebih dari satu layer', type: 'select', value: 'one', options: [{ value: 'one', label: 'Satu file (DXF/DWG/KML/GPX/CSV: layer dipertahankan; format lain: digabung)' }, { value: 'each', label: 'Satu file per layer' }] },
      { key: 'dtms', label: 'Ikutkan DTM (DXF / DWG sebagai 3DFACE)', type: 'checklist', value: [], options: dtmOptions(), show: (x) => x.fmt === 'dxf' || x.fmt === 'dwg' },
      { key: 'reopen', label: 'Buka file hasil ekspor sebagai layer baru (layer asli tetap)', type: 'checkbox', value: (() => { try { return localStorage.getItem('mg-exp-reopen') === '1'; } catch { return false; } })() }
    ], { okText: 'Ekspor…', wide: true });
    try { localStorage.setItem('mg-exp-reopen', v.reopen ? '1' : '0'); } catch { }
    if (!v) return false;
    try { localStorage.setItem('mg-exp-fmt', v.fmt); } catch { }
  }
  const L = S.project.layers.filter(l => v.layers.includes(String(l.id)));
  if (!L.length) { toast('Tidak ada layer dipilih', 'warn'); return false; }
  const D = (v.fmt === 'dxf' || v.fmt === 'dwg') ? S.project.dtms.filter(d => (v.dtms || []).includes(String(d.id))) : [];
  const F = CV.LAYER_FORMATS[v.fmt];
  const groups = v.mode === 'each' && L.length > 1 ? L.map(l => [l]) : [L];
  let dir = target?.dir || null;
  if (groups.length > 1 && api && !dir) { dir = await api.pickDir({ title: 'Pilih folder untuk file hasil ekspor' }); if (!dir) return false; }
  const written = [];
  try {
    for (const g of groups) {
      const name = g.length === 1 ? g[0].name : (S.project.name || 'minegeo');
      let path;
      if (dir) path = dir.replace(/[\\/]$/, '') + (dir.includes('\\') ? '\\' : '/') + safeName(name) + '.' + F.ext;
      else if (target?.path) path = target.path;
      else if (api) { path = await api.saveFile({ defaultPath: safeName(name) + '.' + F.ext, filters: [{ name: F.label, extensions: [F.ext] }], pickOnly: true, title: 'Ekspor ' + F.label }); if (!path) return false; }
      else path = safeName(name) + '.' + F.ext;
      const data = MULTI_LAYER.has(v.fmt) || g.length === 1 ? { layers: g, dtms: D } : { layers: [{ name, color: g[0].color, items: g.flatMap(l => l.items) }], dtms: D };
      const res = CV.buildExport(v.fmt, data, await exportOpts(v.fmt, 'layer', name));
      written.push(await writeBuilt(res, path));
    }
  } catch (e) { if (e.message !== 'Dibatalkan') toast('Gagal mengekspor: ' + e.message, 'error'); return false; }
  if (v.reopen && api) {
    // impor ulang otomatis: nama layer = nama file hasil ekspor (path aktual), layer asli tidak diganti
    let nOpen = 0;
    for (const p of written) {
      try {
        const nm = String(p).split(/[\\/]/).pop();
        const data = await loadForConvert({ path: p, name: nm }, S.project.crs || {});
        const fmtR = (nm.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
        const link = LAYER_FILE_FMT[fmtR] ? { path: p, format: LAYER_FILE_FMT[fmtR] } : null;
        checkpoint(); if (applyImport(data, nm, link)) nOpen++;
      } catch (e) { toast(`Gagal membuka ${p}: ${e.message}`, 'warn'); }
    }
    if (nOpen) emit('imported');
  }
  toast(`Diekspor ${written.length} file ${F.label.split(' (')[0]}: ${written.map(p => String(p).split(/[\\/]/).pop()).join(', ')}${v.reopen ? ' — dibuka sebagai layer baru' : ''}`, 'ok');
  emit('log', 'Ekspor: ' + written.join(', '));
  return written;
}
export async function exportDTMAs(id = null, preFmt = null) {
  if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return false; }
  const v = await form('Ekspor DTM ke format lain', [
    { key: 'p', type: 'html', html: '<p class="muted">Menulis salinan DTM; DTM tetap terhubung ke file aslinya.</p>' },
    { key: 'd', label: 'DTM', type: 'select', value: String(id ?? S.project.dtms[0].id), options: dtmOptions() },
    { key: 'fmt', label: 'Format tujuan', type: 'select', value: preFmt || 'landxml', options: Object.entries(CV.DTM_FORMATS).map(([value, f]) => ({ value, label: f.label })) }
  ], { okText: 'Ekspor…' });
  if (!v) return false;
  const d = getDTM(+v.d); const F = CV.DTM_FORMATS[v.fmt];
  let path = safeName(d.name) + '.' + F.ext;
  if (api) { path = await api.saveFile({ defaultPath: path, filters: [{ name: F.label, extensions: [F.ext] }], pickOnly: true, title: 'Ekspor DTM' }); if (!path) return false; }
  try {
    const stem = String(path).replace(/\.[^.\\/]+$/, '').split(/[\\/]/).pop();
    const res = CV.buildExport(v.fmt, { dtms: [d] }, { ...(await exportOpts(v.fmt, 'dtm', d.name)), stem, strings: dtmSourceStrings(d) });
    const p = await writeBuilt(res, path);
    toast(`DTM "${d.name}" diekspor → ${String(p).split(/[\\/]/).pop()}`, 'ok');
    return p;
  } catch (e) { if (e.message !== 'Dibatalkan') toast('Gagal mengekspor DTM: ' + e.message, 'error'); return false; }
}

// ================= IMPOR KML / GeoJSON / LandXML =================
async function askZone(title, data, hint = '') {
  const az = CV.autoZone(data); const c = S.project.crs;
  const v = await form(title, [
    { key: 'p', type: 'html', html: `<p class="muted">Koordinat lintang/bujur WGS84 diubah ke UTM.${hint}</p>` },
    { key: 'zone', label: 'Zona UTM', type: 'number', value: c?.zone || az.zone, hint: `Otomatis dari data: zona ${az.zone}${az.south ? 'S' : 'N'}` }
  ], { okText: 'Impor' });
  if (!v) return null;
  return { zone: v.zone | 0 || az.zone, south: c ? c.south : az.south };
}
async function importGeoText(f, kind) {
  let data;
  if (kind === 'kml') data = CV.parseKML(f.text, baseName(f.name));
  else if (kind === 'geojson') data = CV.parseGeoJSON(f.text, baseName(f.name));
  else if (kind === 'landxml') data = CV.parseLandXML(f.text, baseName(f.name));
  if (!data.layers.length && !data.dtms.length) { toast(`${f.name}: tidak ada data terbaca`, 'warn'); return false; }
  if (kind === 'kml' || (kind === 'geojson' && CV.looksGeographic(data))) {
    const z = await askZone(`Impor ${kind === 'kml' ? 'KML' : 'GeoJSON'} — ${f.name}`, data);
    if (!z) return false;
    CV.toUTM(data, z.zone);
    if (!S.project.crs) { S.project.crs = z; S.dirty = true; }
  }
  checkpoint();
  const ok = applyImport(data, f.name, kind === 'geojson' && !CV.looksGeographic(data) && f.path ? { path: f.path, format: 'geojson' } : null);
  if (ok) emit('imported');
  return ok;
}
export async function importKML(given) {
  const files = given || await openText([{ name: 'Google Earth KML', extensions: ['kml'] }], true, 'Impor KML');
  for (const f of files || []) { try { await importGeoText(f, 'kml'); } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
}
export async function importGeoJSON(given) {
  const files = given || await openText([{ name: 'GeoJSON', extensions: ['geojson', 'json'] }], true, 'Impor GeoJSON');
  for (const f of files || []) { try { await importGeoText(f, 'geojson'); } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
}
export async function importLandXML(given) {
  const files = given || await openText([{ name: 'LandXML', extensions: ['xml', 'landxml'] }], true, 'Impor LandXML (TIN)');
  for (const f of files || []) { try { await importGeoText(f, 'landxml'); } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); } }
}

// ================= KONVERSI FORMAT FILE (BATCH) =================
// Membaca file tanpa dialog (opsi bawaan / opsi impor terakhir), lalu menulis ke format tujuan.
export const CONVERT_INPUTS = ['str', 'dtm', 'dxf', 'dwg', 'shp', 'csv', 'txt', 'xyz', 'pts', 'gpx', 'kml', 'geojson', 'json', 'xml'];
async function readTextAny(p) { const t = await api.readText(p); if (t == null) throw new Error('File tidak ditemukan'); return t; }
export async function loadForConvert(f, o = {}) {
  const ext = (f.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
  const nm = baseName(f.name);
  const geoFix = (data) => { if (CV.looksGeographic(data)) { const az = CV.autoZone(data); CV.toUTM(data, o.zone || az.zone); data.geo = true; } return data; };
  let cadOpts = { ...CAD.CAD_DEFAULTS }; try { cadOpts = { ...cadOpts, ...JSON.parse(localStorage.getItem('mg-cad-opts') || '{}') }; } catch { }
  if (ext === 'str') return IO.parseSTR(await readTextAny(f.path), nm);
  if (ext === 'dtm') {
    const dt = await readTextAny(f.path);
    const strName = (dt.split(/\r?\n/)[0] || '').split(',')[0].trim();
    const dir = f.path.replace(/[^\\/]+$/, '');
    let st = null; for (const c of [dir + strName, f.path.replace(/\.dtm$/i, '.str'), f.path.replace(/\.dtm$/i, '.STR')]) { st = await api.readText(c); if (st) break; }
    if (!st) throw new Error(`file string pasangan (${strName || '.str'}) tidak ditemukan`);
    const r = IO.parseSurpacDTM(st, dt); let srcStrings = null;
    try { srcStrings = IO.parseSTR(st, nm).layers.flatMap(l => l.items).map(i => ({ sn: i.sn, type: i.type, closed: i.closed, pts: i.pts })); } catch { }
    return { layers: [], dtms: [{ name: nm, pts: r.pts, tris: r.tris, srcStrings }] };
  }
  if (ext === 'dxf') { const t = await readTextAny(f.path); const db = CAD.dxfToDb(t); if (db.entities.length) return CAD.cadToLayers(db, nm, { ...cadOpts, layers: null }); return IO.parseDXF(t, nm); }
  if (ext === 'dwg') {
    let odaPath = null; try { odaPath = localStorage.getItem('mg-oda-path') || null; } catch { }
    const r = await api.cadRead(f.path, { odaPath });
    if (r.ok && r.db) return CAD.cadToLayers(r.db, nm, { ...cadOpts, layers: null });
    if (r.ok && r.dxfText) return CAD.cadToLayers(CAD.dxfToDb(r.dxfText), nm, { ...cadOpts, layers: null });
    throw new Error(r.error || 'DWG tidak dapat dibaca');
  }
  if (ext === 'shp') {
    const stem = f.path.replace(/\.shp$/i, '');
    const shp = await api.readBinary(f.path); if (!shp) throw new Error('File tidak ditemukan');
    const dbf = (await api.readBinary(stem + '.dbf')) || (await api.readBinary(stem + '.DBF'));
    const prj = (await api.readText(stem + '.prj').catch(() => null)) || '';
    const res = IO.parseSHP(new Uint8Array(shp.data), dbf ? new Uint8Array(dbf.data) : null);
    const hasZ = [11, 13, 15, 18].includes(res.type);
    const pick = (re, numOnly) => (res.fields.find(x => re.test(x.name) && (!numOnly || x.type === 'N' || x.type === 'F')) || {}).name || null;
    const zField = pick(/^(z|elev|elevation|elevasi|rl|height|contour|kontur|level)$/i, true);
    const geo = IO.prjIsGeographic(prj) || (!prj && Math.abs(res.bbox[0]) <= 180 && Math.abs(res.bbox[2]) <= 180 && Math.abs(res.bbox[1]) <= 90 && Math.abs(res.bbox[3]) <= 90);
    const zone = o.zone || Math.floor(((res.bbox[0] + res.bbox[2]) / 2 + 180) / 6) + 1;
    const toXY = geo ? (x, y) => { const u = IO.latLonToUTM(y, x, zone); return [u[0], u[1]]; } : null;
    const r = IO.shpToItems(res, { snField: pick(/^(string|str|sn|strno|string_no)$/i), snConst: 1, descField: pick(/^(desc|description|deskripsi|name|nama|code|kode|label|text)$/i), zMode: hasZ ? 'geom' : zField ? 'field' : 'const', zField, zConst: 0, toXY });
    return { layers: [{ name: nm, items: r.items, fields: r.fields }], dtms: [], geo };
  }
  if (['csv', 'txt', 'xyz', 'pts'].includes(ext)) {
    const t = await readTextAny(f.path);
    if (CV.isMineGeoCSV(t)) return CV.parseMineGeoCSV(t);
    const sn = IO.sniffCSV(t), n = sn.ncol;
    const hx = (re) => sn.header ? sn.preview[0].findIndex(h => re.test(String(h).trim())) : -1;
    let cx = hx(/(^|_)(x|easting|east|timur|e)($|_)/i), cy = hx(/(^|_)(y|northing|north|utara|n)($|_)/i), cz = hx(/(^|_)(z|elevasi|elevation|elev|height|tinggi|rl|h)($|_)/i), cd = hx(/^(deskripsi|description|desc|code|kode|name|nama|id|pt|point)/i);
    if (cx < 0 || cy < 0) { if (n >= 4) { cd = 0; cx = 1; cy = 2; cz = 3; } else { cx = 0; cy = 1; cz = n > 2 ? 2 : -1; cd = -1; } }
    return IO.parseCSV(t, { delim: sn.delim, header: sn.header, cx, cy, cz, cd, asLine: false }, nm);
  }
  if (ext === 'gpx') return geoFix(CV.parseGPX(await readTextAny(f.path), nm));
  if (ext === 'kml') return geoFix(CV.parseKML(await readTextAny(f.path), nm));
  if (ext === 'geojson' || ext === 'json') return geoFix(CV.parseGeoJSON(await readTextAny(f.path), nm));
  if (ext === 'xml' || ext === 'landxml') return CV.parseLandXML(await readTextAny(f.path), nm);
  throw new Error('Format masukan tidak didukung: .' + ext);
}
// ubah hasil baca ke bentuk yang cocok dengan format tujuan
export function convertData(data, fmt, kind, o = {}) {
  const layers = (data.layers || []).filter(l => l.items.length), dtms = data.dtms || [];
  if (kind === 'dtm') {
    if (dtms.length) return { dtms };
    // titik / garis → triangulasi (garis sebagai breakline)
    const points = [], lines = [];
    for (const l of layers) for (const it of l.items) { if (it.type === 'line' && it.pts.length > 1) lines.push({ pts: it.pts, closed: it.closed, hard: true }); else it.pts.forEach(p => points.push(p)); }
    if (points.length + lines.reduce((a, l) => a + l.pts.length, 0) < 3) throw new Error('Data terlalu sedikit untuk membentuk DTM');
    const r = buildCDT(points, lines, { ztol: 0.01 });
    if (!r.tris.length) throw new Error('Tidak ada segitiga terbentuk');
    return { dtms: [{ name: o.name || layers[0]?.name || 'DTM', pts: r.pts, tris: r.tris }] };
  }
  if (layers.length) return { layers, dtms: fmt === 'dxf' || fmt === 'dwg' || fmt === 'kml' ? dtms : [] };
  if (!dtms.length) throw new Error('Tidak ada data');
  // hanya DTM → layer
  if (fmt === 'dxf' || fmt === 'dwg') return { layers: [], dtms };
  const mode = ['str', 'csv', 'gpx'].includes(fmt) ? 'points' : 'tris';
  return { layers: dtms.map(d => ({ name: d.name, color: '#9aa4b0', items: CV.dtmToItems(d, mode) })), dtms: [] };
}
export async function convertFiles(given = null, preset = null) {
  if (!api?.pickPaths) { toast('Konversi file hanya di aplikasi desktop', 'warn'); return false; }
  const files = given || await api.pickPaths({ title: 'Pilih file yang akan dikonversi', filters: [{ name: 'Semua format MineGeo', extensions: CONVERT_INPUTS }, { name: 'Surpac (.str, .dtm)', extensions: ['str', 'dtm'] }, { name: 'CAD (.dxf, .dwg)', extensions: ['dxf', 'dwg'] }, { name: 'GIS (.shp, .kml, .geojson, .gpx)', extensions: ['shp', 'kml', 'geojson', 'json', 'gpx'] }, { name: 'Titik (.csv, .txt, .xyz)', extensions: ['csv', 'txt', 'xyz', 'pts'] }, { name: 'LandXML', extensions: ['xml'] }] });
  if (!files || !files.length) return false;
  const opts = [...Object.entries(CV.LAYER_FORMATS).map(([k, f]) => ({ value: 'L:' + k, label: trS('String / layer →') + ' ' + trS(f.label) })), ...Object.entries(CV.DTM_FORMATS).map(([k, f]) => ({ value: 'D:' + k, label: trS('DTM (permukaan) →') + ' ' + trS(f.label) }))];
  let last = 'L:dxf'; try { last = localStorage.getItem('mg-conv-fmt') || last; } catch { }
  const v = preset || await form(`Konversi ${files.length} file`, [
    { key: 'p', type: 'html', html: `<div class="preview" style="max-height:120px"><table>${files.map(f => `<tr><td>${esc(f.name)}</td></tr>`).join('')}</table></div><p class="muted">Masukan: STR, DTM Surpac, DXF, DWG, Shapefile, CSV/TXT/XYZ, GPX, KML, GeoJSON, LandXML. File dibaca dengan opsi bawaan (opsi impor CAD terakhir dipakai). Bila tujuan DTM tetapi masukan berupa titik / garis, MineGeo membentuk TIN (garis = breakline).</p>` },
    { key: 'fmt', label: 'Format tujuan', type: 'select', value: last, options: opts },
    { key: 'where', label: 'Simpan hasil di', type: 'select', value: 'same', options: [{ value: 'same', label: 'Folder yang sama dengan file asal' }, { value: 'pick', label: 'Pilih folder…' }] },
    { key: 'zone', label: 'Zona UTM (untuk KML / GPX / data lintang-bujur)', type: 'number', value: S.project.crs?.zone || 51 },
    { key: 'south', label: 'Belahan selatan', type: 'checkbox', value: S.project.crs ? !!S.project.crs.south : true },
    { key: 'open', label: 'Juga buka hasilnya di proyek', type: 'checkbox', value: false }
  ], { okText: 'Konversi', wide: true });
  if (!v) return false;
  try { localStorage.setItem('mg-conv-fmt', v.fmt); } catch { }
  const [kc, fmt] = v.fmt.split(':'); const kind = kc === 'D' ? 'dtm' : 'layer';
  const F = kind === 'dtm' ? CV.DTM_FORMATS[fmt] : CV.LAYER_FORMATS[fmt];
  let dir = v.dir || null;
  if (v.where === 'pick' && !dir) { dir = await api.pickDir({ title: 'Folder hasil konversi' }); if (!dir) return false; }
  const crs = { zone: v.zone | 0 || 51, south: !!v.south };
  const rows = []; let okN = 0;
  for (const f of files) {
    try {
      const data = await loadForConvert(f, crs);
      const out = convertData(data, fmt, kind, { name: baseName(f.name) });
      const srcDir = f.path.replace(/[^\\/]+$/, '');
      const sep = (dir || srcDir).includes('\\') ? '\\' : '/';
      const base = dir ? dir.replace(/[\\/]$/, '') + sep : srcDir;
      let path = base + safeName(baseName(f.name)) + '.' + F.ext;
      const sibExt = fmt === 'surpac' ? ['.dtm', '.str'] : fmt === 'shp' ? ['.shp', '.dbf', '.shx', '.prj', '_line.shp', '_poly.shp', '_point.shp'] : ['.' + F.ext];
      const collide = (pp) => { const st = pp.replace(/\.[^.\\/]+$/, '').toLowerCase(); return sibExt.some(e => st + e === f.path.toLowerCase()); };
      if (collide(path)) path = base + safeName(baseName(f.name)) + '_konversi.' + F.ext;
      const stem = path.replace(/\.[^.\\/]+$/, '').split(/[\\/]/).pop();
      const srcLayers = (data.layers || []).filter(l => l.items.length);
      const o = { kind, name: baseName(f.name), crs, stem, colorOf: (ly) => ly.color || '#ffffff', strings: out.dtms?.[0]?.srcStrings || (kind === 'dtm' && srcLayers.length ? srcLayers.flatMap(l => l.items) : null) };
      if (kind === 'layer') out.layers = out.layers.map((l, i) => ({ ...l, color: l.color || ['#ff5252', '#40c4ff', '#69f0ae', '#ffd740', '#e040fb', '#ff6e40'][i % 6] }));
      const res = CV.buildExport(fmt, out, o);
      const p = res.kind === 'dwg' ? await writeDwg(res.dxf, path, true) : await writeBuilt(res, path);
      const nPts = (out.layers || []).reduce((a, l) => a + l.items.reduce((b, it) => b + it.pts.length, 0), 0), nTri = (out.dtms || []).reduce((a, d) => a + d.tris.length / 3, 0);
      const shown = res.kind === 'siblings' && fmt === 'surpac' ? path : p;
      const info = [(out.layers || []).length ? `${out.layers.length} layer, ${nPts.toLocaleString(NUM, PLAIN)} titik` : '', nTri ? `${(out.dtms || []).length} DTM, ${nTri.toLocaleString(NUM, PLAIN)} segitiga` : '', data.geo ? 'lintang/bujur → UTM ' + crs.zone : ''].filter(Boolean).join(' • ');
      rows.push([f.name, '→ ' + String(shown).split(/[\\/]/).pop() + (fmt === 'dwg' && /\.dxf$/i.test(p) ? ' (DXF — ODA File Converter tidak ada)' : ''), info]);
      okN++;
      if (v.open) { checkpoint(); applyImport({ layers: out.layers || [], dtms: out.dtms || [] }, f.name); }
    } catch (e) { rows.push([f.name, '✗ gagal', e.message]); }
  }
  if (v.open && okN) emit('imported');
  emit('log', `Konversi ${okN}/${files.length} file → ${F.label}`);
  if (!preset) await message(`Konversi selesai — ${okN} dari ${files.length} berhasil`, `<table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="muted">${esc(r[2])}</td></tr>`).join('')}</table><p class="muted">Format tujuan: ${esc(F.label)}${dir ? ' • folder ' + esc(dir) : ''}</p>`, { buttons: [{ label: 'Tutup', primary: true, value: 1 }] });
  else toast(`Konversi ${okN}/${files.length} file selesai`, okN === files.length ? 'ok' : 'warn');
  return rows;
}
// geo: { A (affine gambar), crs } → world file, .prj, .aux.xml di samping gambar; geo.why = alasan tanpa georeferensi
export async function exportPNG(dataUrl, name, geo = null) {
  const b64 = dataUrl.split(',')[1];
  if (!api) { const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click(); return; }
  const p = await api.saveFile({ defaultPath: name, filters: [{ name: 'Gambar PNG', extensions: ['png'] }], base64: b64 });
  if (p && geo) { const side = geo.A ? GR.sidecars('png', geo.A, geo.crs) : [{ ext: '.pgw', text: null }, { ext: '.prj', text: null, prj: true }, { ext: '.aux.xml', full: true, text: null }]; await api.writeSiblings(p, side); }
  if (p) toast(trS('Gambar disimpan: ') + p + (geo ? ' — ' + trS(geo.A ? (geo.crs ? 'bergeoreferensi' : 'dengan world file; sistem koordinat proyek belum diatur') : geo.why) : ''), 'ok');
}

// ================= LAYER =================
export async function newLayer() {
  const withF = S.project.layers.filter(l => Array.isArray(l.fields) && l.fields.length);
  const act = activeLayer();
  const v = await form('Layer baru', [{ key: 'name', label: 'Nama layer', value: `Layer ${S.project.layers.length + 1}` },
    ...(withF.length ? [{ key: 'schema', label: 'Struktur tabel atribut (kolom)', type: 'select', value: act && withF.includes(act) ? String(act.id) : '', options: [{ value: '', label: '(tanpa tabel atribut)' }, ...withF.map(l => ({ value: String(l.id), label: `Ikuti "${l.name}" — ${l.fields.length} kolom` }))] }] : [])], { okText: 'Buat' });
  if (!v) return;
  checkpoint(); const l = addLayer(v.name || 'Layer'); S.activeLayerId = l.id;
  const src = v.schema ? getLayer(+v.schema) : null; if (src) l.fields = src.fields.map(f => ({ ...f }));
  emit('changed');
}
// ganti nama: nama yang sudah dipakai diberi nomor supaya tidak tertukar di daftar pilihan
function setName(o, name, list) {
  o.name = freeName(name, list, o);
  if (o.name !== name) toast(`Nama "${name}" sudah dipakai — dinamai "${o.name}"`, 'warn');
}
const kindName = (ds) => (ds.every(d => d.solid) ? 'solid' : 'DTM');
export async function renameLayer(id) {
  const l = getLayer(id); if (!l) return;
  const v = await form('Ganti nama layer', [{ key: 'name', label: 'Nama', value: l.name }]);
  if (v && v.name) { checkpoint(); setName(l, v.name, S.project.layers); emit('changed'); }
}
export async function deleteLayer(id) {
  const l = getLayer(id); if (!l) return;
  if (isLocked(l)) { toast(`Layer "${l.name}" terkunci — buka kunci dulu untuk menghapusnya`, 'warn'); return; }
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
  const ok = await message(d.solid ? 'Hapus solid' : 'Hapus DTM', `Hapus ${kindName([d])} <b>${esc(d.name)}</b>?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] });
  if (!ok) return;
  checkpoint(); S.project.dtms = S.project.dtms.filter(x => x.id !== id); emit('changed');
}
// hapus banyak sekaligus (pilih dengan Ctrl/Shift+klik di panel)
const nameList = (arr) => `<ul class="dellist">${arr.slice(0, 12).map(x => `<li>${esc(x)}</li>`).join('')}${arr.length > 12 ? `<li class="muted">… dan ${arr.length - 12} lainnya</li>` : ''}</ul>`;
export async function deleteLayers(ids) {
  const lk = S.project.layers.filter(l => ids.includes(l.id) && isLocked(l));
  if (lk.length) toast(`${lk.length} layer terkunci tidak dihapus: ${lk.map(l => l.name).join(', ')}`, 'warn');
  const ls = S.project.layers.filter(l => ids.includes(l.id) && !isLocked(l)); if (!ls.length) return false;
  if (ls.length === 1) { await deleteLayer(ls[0].id); return true; }
  const dirty = ls.filter(l => isDirty(l));
  const ok = await message('Hapus layer', `Hapus <b>${ls.length} layer</b> beserta ${ls.reduce((a, l) => a + l.items.length, 0).toLocaleString(NUM, PLAIN)} string?${nameList(ls.map(l => l.name))}${dirty.length ? `<p class="warnc">${dirty.length} layer belum disimpan ke file — perubahannya akan hilang.</p>` : ''}<p class="muted">Bisa dibatalkan dengan Undo (Ctrl+Z).</p>`, { buttons: [{ label: 'Batal', value: false }, { label: `Hapus ${ls.length} layer`, primary: true, value: true }] });
  if (!ok) return false;
  checkpoint();
  const set = new Set(ls.map(l => l.id));
  S.project.layers = S.project.layers.filter(x => !set.has(x.id));
  S.sel = S.sel.filter(r => !set.has(r.layerId));
  if (set.has(S.activeLayerId)) S.activeLayerId = S.project.layers[0]?.id ?? null;
  emit('changed'); toast(`${ls.length} layer dihapus`, 'ok');
  return true;
}
export async function deleteDTMs(ids) {
  const ds = S.project.dtms.filter(d => ids.includes(d.id)); if (!ds.length) return false;
  if (ds.length === 1) { await deleteDTM(ds[0].id); return true; }
  const kn = kindName(ds);
  const ok = await message(kn === 'solid' ? 'Hapus solid' : 'Hapus DTM', `Hapus <b>${ds.length} ${kn}</b>?${nameList(ds.map(d => d.name))}<p class="muted">Bisa dibatalkan dengan Undo (Ctrl+Z).</p>`, { buttons: [{ label: 'Batal', value: false }, { label: `Hapus ${ds.length} ${kn}`, primary: true, value: true }] });
  if (!ok) return false;
  checkpoint(); const set = new Set(ds.map(d => d.id));
  S.project.dtms = S.project.dtms.filter(x => !set.has(x.id)); emit('changed'); toast(`${ds.length} ${kn} dihapus`, 'ok');
  return true;
}
export async function removeImages(ids) {
  const im = S.images.filter(i => ids.includes(i.id)); if (!im.length) return false;
  const ok = await message('Hapus citra', `Hapus <b>${im.length} citra</b> dari proyek? File aslinya tidak dihapus.${nameList(im.map(i => i.name))}`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] });
  if (!ok) return false;
  for (const i of im) IMG.removeImage(i.id);
  S.dirty = true; emit('images'); return true;
}
export async function renameDTM(id) {
  const d = getDTM(id); if (!d) return;
  const v = await form(d.solid ? 'Ganti nama solid' : 'Ganti nama DTM', [{ key: 'name', label: 'Nama', value: d.name }]);
  if (v && v.name) { setName(d, v.name, S.project.dtms); S.dirty = true; emit('changed'); }
}

// ================= EDIT STRING =================
// ================= EDIT STRING =================
// objek terpilih; bila belum ada, minta pengguna memilih objek dulu (klik / kotak, Enter)
// objek pada layer terkunci tidak ikut operasi edit (disalin / dilihat tetap boleh)
function dropLocked(a) {
  const ok = a.filter(x => !isLocked(x.layer));
  if (ok.length < a.length) { const nm = [...new Set(a.filter(x => isLocked(x.layer)).map(x => x.layer.name))]; toast(`${a.length - ok.length} objek di layer terkunci (${nm.join(', ')}) tidak diubah`, 'warn'); }
  return ok;
}
export async function ensureSel(what, filter, forEdit = true) {
  let a = selItems().filter(x => !filter || filter(x.item)); if (a.length) return forEdit ? dropLocked(a) : a;
  const list = await T.pickStrings({ title: `${what} — pilih objek`, filter, objects: true, hint: 'klik objek atau seret kotak' });
  if (!list || !list.length) return [];
  setSel(list); emit('selection'); return forEdit ? dropLocked(selItems()) : selItems();
}
const selOrWarn = (forEdit = true) => { const a = selItems(); if (!a.length) { toast('Pilih string terlebih dulu (alat Pilih)', 'warn'); return a; } return forEdit ? dropLocked(a) : a; };
export function deleteSelected() {
  const a = selOrWarn(); if (!a.length) return;
  checkpoint(); a.forEach(({ layer, item }) => { layer.items = layer.items.filter(i => i !== item); });
  S.sel = []; emit('changed'); emit('selection'); toast(`${a.length} string dihapus`);
}
export function toggleClosed() { const a = selOrWarn().filter(x => x.item.type === 'line' && x.item.pts.length > 2); if (!a.length) return; checkpoint(); a.forEach(x => x.item.closed = !x.item.closed); emit('changed'); emit('selection'); }
export function reverseSel() { const a = selOrWarn(); if (!a.length) return; checkpoint(); a.forEach(x => x.item.pts.reverse()); emit('changed'); emit('selection'); }
export function toggleType() { const a = selOrWarn(); if (!a.length) return; checkpoint(); a.forEach(({ item }) => { item.type = item.type === 'line' ? 'points' : 'line'; if (item.type === 'points') item.closed = false; }); emit('changed'); emit('selection'); }
// Konversi objek terpilih (banyak sekaligus: garis, polygon, string) menjadi titik mandiri. Nomor string,
// deskripsi & Z dipertahankan; vertex penutup polygon tidak digandakan. Default: hasil ke layer baru
// sehingga layer asli tidak berubah (kecuali dipilih "ganti di tempat").
export async function convertToPoints(preset = null) {
  const a0 = selItems(); if (!a0.length) { toast('Pilih objek dulu (alat Pilih, kotak, atau Pilih berdasarkan deskripsi)', 'warn'); return false; }
  const lines = a0.filter(x => x.item.type === 'line');
  const v = preset || await form(`Konversi ${a0.length} objek menjadi titik`, [
    { key: 'p', type: 'html', html: `<p class="muted">${lines.length} garis/polygon • ${a0.length - lines.length} sudah berupa titik • ${a0.reduce((n, x) => n + x.item.pts.length, 0).toLocaleString(NUM, PLAIN)} titik. Nomor string, deskripsi & elevasi dipertahankan.</p>` },
    { key: 'out', label: 'Hasil', type: 'select', value: 'new', options: [{ value: 'new', label: 'Ke layer baru (layer asli tidak berubah)' }, { value: 'layer', label: 'Ke layer yang sudah ada (salinan)' }, { value: 'inplace', label: 'Ganti di tempat (objek asli menjadi titik)' }] },
    { key: 'nm', label: 'Nama layer baru', value: (a0[0].layer.name + ' titik'), show: x => x.out === 'new' },
    { key: 'l', label: 'Layer tujuan', type: 'select', value: String(activeLayer().id), options: S.project.layers.filter(l => !isLocked(l)).map(l => ({ value: String(l.id), label: l.name })), show: x => x.out === 'layer' }
  ], { okText: 'Konversi' });
  if (!v) return false;
  const a = v.out === 'inplace' ? dropLocked(a0) : a0;
  if (!a.length) return false;
  if (v.out === 'layer' && (!getLayer(+v.l) || isLocked(getLayer(+v.l)))) { toast('Layer tujuan tidak valid / terkunci', 'warn'); return false; }
  const toPts = (it) => it.pts.map(p => [p[0], p[1], +p[2] || 0, p[3] || '']);
  checkpoint();
  let made = [], to = null;
  if (v.out === 'inplace') { a.forEach(({ item }) => { item.type = 'points'; item.closed = false; }); made = a; }
  else {
    to = v.out === 'new' ? addLayer(v.nm || 'Titik') : getLayer(+v.l);
    if (!to || isLocked(to)) { toast('Layer tujuan tidak valid / terkunci', 'warn'); return false; }
    if (v.out === 'new') { const src = S.project.layers.indexOf(a[0].layer); S.project.layers.splice(S.project.layers.indexOf(to), 1); S.project.layers.splice(src + 1, 0, to); to.color = a[0].layer.color; }
    made = a.map(({ item }) => ({ layer: to, item: addItem(to, { type: 'points', sn: item.sn, closed: false, pts: toPts(item) }) }));
    S.activeLayerId = to.id;
  }
  setSel(made.map(x => ({ layer: x.layer, item: x.item })));
  emit('changed'); emit('selection');
  const n = made.reduce((k, x) => k + x.item.pts.length, 0);
  toast(`${a.length} objek → ${n.toLocaleString(NUM, PLAIN)} titik${to ? ` di layer "${to.name}"` : ' (di tempat)'}`, 'ok');
  return n;
}
export async function setSelZ(preset = null) {
  const a = selOrWarn(); if (!a.length) return;
  const v = preset || await form(`Set elevasi (${a.length} string)`, [
    { key: 'mode', label: 'Cara', type: 'select', options: [{ value: 'set', label: 'Ganti Z menjadi' }, { value: 'add', label: 'Tambah / kurangi Z sebesar' }, ...(S.project.dtms.length ? [{ value: 'dtm', label: 'Ambil Z dari DTM (drape)' }] : [])] },
    { key: 'z', label: 'Nilai (m)', type: 'number', value: a[0].item.pts[0]?.[2] ?? 0, step: 'any', show: v => v.mode !== 'dtm' },
    { key: 'd', label: 'DTM', type: 'select', options: dtmOptions(), show: v => v.mode === 'dtm' },
    { key: 'interp', label: 'Sisipkan titik baru (interpolate new points)', type: 'select', value: 'none', show: v => v.mode === 'dtm', options: [{ value: 'none', label: 'Tidak — hanya vertex yang ada' }, { value: 'tin', label: 'Di setiap perpotongan sisi segitiga DTM (mengikuti bentuk permukaan)' }, { value: 'step', label: 'Setiap jarak tertentu' }, { value: 'both', label: 'Perpotongan DTM + setiap jarak tertentu' }] },
    { key: 'step', label: 'Jarak antar titik sisipan (m)', type: 'number', value: 5, step: 'any', show: v => v.mode === 'dtm' && (v.interp === 'step' || v.interp === 'both') },
    { key: 'info', type: 'html', html: '<div class="muted" style="font-size:11px">Titik sisipan hanya untuk garis / polygon; vertex asli & deskripsinya tetap. Bagian garis di luar DTM tidak disisipi.</div>', show: v => v.mode === 'dtm' && v.interp !== 'none' }
  ]);
  if (!v) return;
  checkpoint();
  let miss = 0, added = 0; const dtm = v.mode === 'dtm' ? getDTM(+v.d) : null; const idx = dtm ? new TinIndex(dtm) : null;
  const interp = idx ? (v.interp || 'none') : 'none', step = +v.step > 0 ? +v.step : 0;
  for (const { item } of a) {
    if (interp !== 'none' && item.type === 'line' && item.pts.length > 1) {
      const P = item.pts, n = P.length, m = item.closed ? n : n - 1, out = [];
      for (let i = 0; i < m; i++) {
        const A = P[i], B = P[(i + 1) % n]; out.push(A);
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 1e-9) continue;
        const ts = new Set();
        if (interp === 'tin' || interp === 'both') for (const sg of XS.profileAlong(dtm, idx, [[A[0], A[1]], [B[0], B[1]]])) for (const q of sg) { const t = q[0] / L; if (t > 1e-6 && t < 1 - 1e-6) ts.add(+t.toFixed(9)); }
        if ((interp === 'step' || interp === 'both') && step > 0) for (let d = step; d < L - 1e-6; d += step) { const t = d / L; if (idx.zAt(A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])) != null) ts.add(+t.toFixed(9)); }
        for (const t of [...ts].sort((x, y) => x - y)) { out.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), (+A[2] || 0) + t * ((+B[2] || 0) - (+A[2] || 0)), '']); added++; }
      }
      if (!item.closed) out.push(P[n - 1]);
      item.pts = out;
    }
    item.pts.forEach(p => {
      if (idx) { const z = idx.zAt(p[0], p[1]); if (z == null) miss++; else p[2] = z; }
      else p[2] = v.mode === 'set' ? v.z : (+p[2] || 0) + v.z;
    });
  }
  if (miss) toast(`${miss} titik di luar DTM (Z tidak berubah)`, 'warn');
  else if (idx) toast(`Drape ke DTM selesai${added ? ` — ${added.toLocaleString(NUM, PLAIN)} titik baru disisipkan` : ''}`, 'ok');
  emit('changed'); emit('selection');
  return { added, miss };
}
export async function moveSelToLayer(copyOnly = false) {
  const a = selOrWarn(); if (!a.length) return;
  const v = await form(copyOnly ? 'Salin ke layer' : 'Pindah ke layer', [
    { key: 'l', label: 'Layer tujuan', type: 'select', value: String(a[0].layer.id), options: [...S.project.layers.filter(l => !isLocked(l)).map(l => ({ value: String(l.id), label: l.name })), { value: 'new', label: '+ Layer baru…' }] },
    { key: 'nm', label: 'Nama layer baru', value: 'Layer ' + (S.project.layers.length + 1), show: v => v.l === 'new' }
  ]);
  if (!v) return;
  // layer terkunci menolak objek baru: objek yang sudah keluar dari layer asal akan hilang
  if (v.l !== 'new' && (!getLayer(+v.l) || isLocked(getLayer(+v.l)))) { toast('Layer tujuan tidak valid / terkunci', 'warn'); return; }
  checkpoint();
  const to = v.l === 'new' ? addLayer(v.nm || 'Layer baru') : getLayer(+v.l);
  if (copyOnly) { const made = E.pasteItems(to, E.copyItems(a)); setSel(made.map(item => ({ layer: to, item }))); }
  else { a.forEach(({ layer, item }) => { if (layer === to) return; layer.items = layer.items.filter(i => i !== item); to.items.push(item); }); setSel(a.map(x => ({ layer: to, item: x.item }))); }
  S.activeLayerId = to.id;
  emit('changed'); emit('selection'); toast(`${a.length} string ${copyOnly ? 'disalin' : 'dipindah'} ke "${to.name}"`, 'ok');
}
// ---- target string berdasarkan nomor: "1,3,5-9" (kosong = tidak ada), lingkup layer ----
function snLayers(scope) {
  if (scope === 'active') { const l = activeLayer(); return l ? [l] : []; }
  if (scope === 'all') return S.project.layers.filter(l => l.visible);
  const id = +String(scope).replace('ly:', ''); return S.project.layers.filter(l => l.id === id);
}
const snScopeOpts = () => [{ value: 'active', label: `Layer aktif (${activeLayer()?.name || '-'})` }, { value: 'all', label: 'Semua layer terlihat' }, ...S.project.layers.map(l => ({ value: 'ly:' + l.id, label: 'Layer: ' + l.name }))];
export function stringsByNumber(txt, scope, kind = 'all') {
  const t = String(txt || '').trim(); if (!t) return [];
  const ok = XS.snFilter(t); const out = [];
  for (const l of snLayers(scope)) for (const it of l.items) {
    if (it.hidden || !ok(it.sn)) continue;
    if (kind === 'line' && it.type !== 'line') continue; if (kind === 'points' && it.type !== 'points') continue;
    out.push({ layer: l, item: it });
  }
  return out;
}
// Ganti nomor string: objek terpilih (berapa pun jumlahnya) ATAU nomor string yang diketik (mis. 3, 5-9).
// Nomor baru: satu nomor, digeser (+/−), atau berurutan mulai dari nomor tertentu. Layer tersembunyi / terkunci tidak ikut.
export async function renumberDialog(hit, preset = null) {
  const selA = selItems(); const s0 = hit || (selA.length ? selA[0] : null);
  const targetsSel = hit && !selA.some(x => x.item === hit.item) ? [hit] : selA;
  const sns = [...new Set(targetsSel.map(x => x.item.sn))].sort((a, b) => a - b);
  const snTxt = sns.length ? compactSn(sns) : '';
  const count = (v) => (v.src === 'sel' ? targetsSel : stringsByNumber(v.txt, v.scope)).filter(x => x.layer.visible && !isLocked(x.layer)).length;
  const v = preset || await form(targetsSel.length ? `Ganti nomor string (${targetsSel.length} objek terpilih)` : 'Ganti nomor string', [
    { key: 'src', label: 'String yang diubah', type: 'select', value: targetsSel.length ? 'sel' : 'num', options: [{ value: 'sel', label: `Objek terpilih (${targetsSel.length})${snTxt ? ' — string ' + snTxt : ''}` }, { value: 'num', label: 'Ketik nomor string (satu / beberapa / rentang)' }] },
    { key: 'txt', label: 'Nomor string lama (mis. 5 atau 1,3,7-12)', value: snTxt, show: x => x.src === 'num' },
    { key: 'scope', label: 'Di layer', type: 'select', value: 'active', options: snScopeOpts(), show: x => x.src === 'num' },
    { key: 'mode', label: 'Nomor baru', type: 'select', value: 'one', options: [{ value: 'one', label: 'Semua menjadi satu nomor' }, { value: 'seq', label: 'Berurutan mulai dari nomor (tiap nomor lama → nomor baru)' }, { value: 'obj', label: 'Berurutan per objek mulai dari nomor' }, { value: 'add', label: 'Geser nomor (tambah / kurangi)' }] },
    { key: 'sn', label: 'Nomor string baru / awal (1–32000)', type: 'number', value: s0 ? s0.item.sn : 1, show: x => x.mode !== 'add' },
    { key: 'add', label: 'Tambah / kurangi sebesar (mis. 100 atau -5)', type: 'number', value: 100, show: x => x.mode === 'add' },
    { key: 'info', type: 'html', html: '<div class="muted rn-info" style="font-size:12px"></div>' }
  ], { okText: 'Ganti', onChange: (x) => { const up = () => { const el = document.querySelector('.modal .rn-info'); if (el) el.textContent = `${count(x)} objek akan diubah.`; }; up(); setTimeout(up, 0); } });
  if (!v) return 0;
  const list = dropLocked((v.src === 'sel' ? targetsSel : stringsByNumber(v.txt, v.scope)).filter(x => x.layer.visible));
  if (!list.length) { toast(v.src === 'sel' ? 'Pilih string dulu' : 'Tidak ada string dengan nomor tersebut', 'warn'); return 0; }
  const clamp = (n) => Math.max(1, Math.min(32000, Math.round(n)));
  if (v.mode !== 'add' && !(v.sn >= 1)) { toast('Nomor string harus 1–32000', 'warn'); return 0; }
  checkpoint();
  if (v.mode === 'one') list.forEach(x => { x.item.sn = clamp(v.sn); });
  else if (v.mode === 'add') list.forEach(x => { x.item.sn = clamp(x.item.sn + (+v.add || 0)); });
  else if (v.mode === 'seq') { const old = [...new Set(list.map(x => x.item.sn))].sort((a, b) => a - b); const map = new Map(old.map((o, i) => [o, clamp(v.sn + i)])); list.forEach(x => { x.item.sn = map.get(x.item.sn); }); }
  else list.forEach((x, i) => { x.item.sn = clamp(v.sn + i); });
  const nn = [...new Set(list.map(x => x.item.sn))].sort((a, b) => a - b);
  emit('changed'); emit('selection'); toast(`${list.length} objek → string ${compactSn(nn)}`, 'ok');
  return list.length;
}
// [1,2,3,5,7,8] → "1-3, 5, 7-8"
export function compactSn(a) { const out = []; let i = 0; while (i < a.length) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j + 1; } return out.join(', '); }
// Hapus string berdasarkan nomor (satu nomor, beberapa, atau rentang) di layer tertentu
export async function deleteByNumber(preset = null) {
  const selA = selItems(); const sns = [...new Set(selA.map(x => x.item.sn))].sort((a, b) => a - b);
  const count = (v) => { const L = stringsByNumber(v.txt || (v.from > 0 && v.to > 0 ? `${Math.min(v.from, v.to)}-${Math.max(v.from, v.to)}` : ''), v.scope, v.kind); return { n: L.length, pts: L.reduce((s, x) => s + x.item.pts.length, 0), lk: L.filter(x => isLocked(x.layer)).length }; };
  const v = preset || await form('Hapus string berdasarkan nomor', [
    { key: 'how', label: 'Cara memilih nomor', type: 'select', value: 'txt', options: [{ value: 'txt', label: 'Ketik nomor (mis. 3 atau 1,4,10-20)' }, { value: 'range', label: 'Rentang dari – sampai' }] },
    { key: 'txt', label: 'Nomor string', value: sns.length ? compactSn(sns) : '', show: x => x.how === 'txt' },
    { key: 'from', label: 'Dari string', type: 'number', value: sns[0] || 1, show: x => x.how === 'range' },
    { key: 'to', label: 'Sampai string', type: 'number', value: sns[sns.length - 1] || 1, show: x => x.how === 'range' },
    { key: 'scope', label: 'Di layer', type: 'select', value: 'active', options: snScopeOpts() },
    { key: 'kind', label: 'Jenis objek', type: 'select', value: 'all', options: [{ value: 'all', label: 'Semua (garis & titik)' }, { value: 'line', label: 'Hanya garis / polygon' }, { value: 'points', label: 'Hanya titik' }] },
    { key: 'info', type: 'html', html: '<div class="muted dn-info" style="font-size:12px"></div>' }
  ], { okText: 'Hapus', onChange: (x) => { const up = () => { const el = document.querySelector('.modal .dn-info'); if (!el) return; const c = count({ ...x, txt: x.how === 'txt' ? x.txt : '' }); el.textContent = `${c.n} objek (${c.pts} titik) akan dihapus${c.lk ? ` — ${c.lk} di layer terkunci tidak ikut` : ''}.`; }; up(); setTimeout(up, 0); } });
  if (!v) return 0;
  const txt = v.how === 'range' ? (v.from > 0 && v.to > 0 ? `${Math.min(v.from, v.to)}-${Math.max(v.from, v.to)}` : '') : v.txt;
  const list = dropLocked(stringsByNumber(txt, v.scope, v.kind));
  if (!list.length) { toast('Tidak ada string dengan nomor tersebut', 'warn'); return 0; }
  checkpoint();
  const byL = new Map(); list.forEach(x => { if (!byL.has(x.layer)) byL.set(x.layer, new Set()); byL.get(x.layer).add(x.item); });
  for (const [l, set] of byL) { const keep = l.items.filter(it => !set.has(it)); l.items.splice(0, l.items.length, ...keep); }
  S.sel = S.sel.filter(r => !list.some(x => x.item.id === r.itemId));
  emit('changed'); emit('selection');
  toast(`${list.length} objek string ${txt} dihapus`, 'ok'); emit('log', `Hapus string ${txt}: ${list.length} objek`);
  return list.length;
}
// Edit properti titik secara bersamaan: semua titik pada objek terpilih, atau vertex tertentu (idxs) pada satu
// objek. Kolom kosong = tidak diubah (nilai campuran tetap per titik). Hanya titik yang dimaksud yang berubah.
export async function editPointsProps(targets = null, preset = null) {
  // targets: [{ layer, item, idxs? }]
  const T0 = targets || selItems().map(x => ({ layer: x.layer, item: x.item }));
  const tg = dropLocked(T0);
  if (!tg.length) { if (!T0.length) toast('Pilih objek / titik dulu', 'warn'); return false; }
  const P = []; tg.forEach(t => (t.idxs || t.item.pts.map((_, i) => i)).forEach(i => { if (t.item.pts[i]) P.push(t.item.pts[i]); }));
  if (!P.length) return false;
  const same = (k) => { const a = P.map(p => k === 3 ? (p[3] || '') : +p[k] || 0); return a.every(x => x === a[0]) ? a[0] : null; };
  const vx = same(0), vy = same(1), vz = same(2), vd = same(3);
  const v = preset || await form(`Edit ${P.length} titik (${tg.length} objek)`, [
    { key: 'p', type: 'html', html: '<p class="muted">Kolom kosong = tidak diubah (nilai tiap titik tetap). Kolom bertanda <i>campuran</i> berarti nilai titik-titiknya berbeda. Hanya titik terpilih yang berubah.</p>' },
    { key: 'x', label: 'X / Easting' + (vx === null ? ' (campuran)' : ''), type: 'number', step: 'any', value: vx === null ? '' : vx },
    { key: 'y', label: 'Y / Northing' + (vy === null ? ' (campuran)' : ''), type: 'number', step: 'any', value: vy === null ? '' : vy },
    { key: 'zm', label: 'Elevasi', type: 'select', value: 'set', options: [{ value: 'set', label: 'Ganti Z menjadi' }, { value: 'add', label: 'Tambah / kurangi Z sebesar' }] },
    { key: 'z', label: 'Z / Elevasi' + (vz === null ? ' (campuran)' : ''), type: 'number', step: 'any', value: vz === null ? '' : vz },
    { key: 'd', label: 'Deskripsi' + (vd === null ? ' (campuran)' : ''), value: vd === null ? '' : vd }
  ], { okText: 'Terapkan ke semua' });
  if (!v) return false;
  const num = (x) => x !== '' && x !== null && x !== undefined && isFinite(+x);
  // nilai yang tidak diubah pengguna (sama dengan nilai awal yang seragam) tidak ditulis ulang
  const chX = num(v.x) && (vx === null || +v.x !== vx), chY = num(v.y) && (vy === null || +v.y !== vy);
  const chZ = num(v.z) && (v.zm === 'add' ? +v.z !== 0 : (vz === null || +v.z !== vz));
  const chD = v.d !== undefined && String(v.d) !== '' ? (vd === null || String(v.d) !== vd) : (vd !== null && vd !== '' && String(v.d ?? '') === '');
  if (!chX && !chY && !chZ && !chD) { toast('Tidak ada yang diubah', 'info'); return false; }
  checkpoint();
  for (const p of P) {
    if (chX) p[0] = +v.x; if (chY) p[1] = +v.y;
    if (chZ) p[2] = v.zm === 'add' ? (+p[2] || 0) + +v.z : +v.z;
    if (chD) p[3] = String(v.d ?? '');
  }
  emit('changed'); emit('selection');
  toast(`${P.length} titik diperbarui${chZ ? ' (Z)' : ''}${chD ? ' (deskripsi)' : ''}${chX || chY ? ' (koordinat)' : ''}`, 'ok');
  return P.length;
}
// =====================================================================
// UBAH TITIK DENGAN EKSPRESI — deskripsi / X / Y / Z objek atau vertex terpilih (pratinjau langsung)
// Variabel: x y z d (deskripsi) i (no. vertex, 1..) n (jumlah titik string) sn (no. string) jarak (kumulatif)
//           x0 y0 z0 (titik pertama string)   Fungsi: abs round(v,des) floor ceil sqrt pow min max sin cos tan (derajat)
//           atan2 (derajat) PI  upper lower trim replace(d,"a","b") num(teks) str(v,des) pad(v,lebar)
// =====================================================================
import { compileExpr, evalPointEdits } from './expr.js';
export { compileExpr };
// buka folder file sumber layer / DTM di Explorer (Windows) — file disorot
export async function revealFile(obj, what = 'Layer') {
  const fp = obj && obj.file && obj.file.path;
  if (!fp) { toast(`${what} "${obj ? obj.name : ''}" belum terhubung ke file — simpan dulu (Simpan sebagai…)`, 'warn'); return false; }
  if (!api || !api.revealFile) { toast('Membuka folder hanya di aplikasi desktop', 'warn'); return false; }
  const r = await api.revealFile(fp);
  if (!r || !r.ok) { toast(`Folder tidak bisa dibuka: ${fp}${r && r.err ? ' (' + r.err + ')' : ''}`, 'error'); return false; }
  if (r.mode === 'folder') toast(`File tidak ditemukan lagi — folder dibuka: ${r.path}`, 'warn');
  return true;
}
export async function editPointsExpr(targets = null, preset = null) {
  let T0 = targets || selItems().map(x => ({ layer: x.layer, item: x.item }));
  if (!T0.length && !preset) { const a = await ensureSel('Ubah titik (ekspresi)'); T0 = a.map(x => ({ layer: x.layer, item: x.item })); }
  const tg = dropLocked(T0);
  if (!tg.length) { if (!T0.length) toast('Pilih objek / titik dulu', 'warn'); return false; }
  const nPts = tg.reduce((s, t) => s + (t.idxs ? t.idxs.length : t.item.pts.length), 0);
  // hitung perubahan tanpa menyentuh data asli (expr.js, diuji di sec 48)
  const evaluate = (v) => evalPointEdits(tg.map(t => ({ item: t.item, idxs: t.idxs, lname: t.layer ? t.layer.name : '' })), v);
  // ringkasan pratinjau juga ditulis di dalam dialog (teks di peta bisa tertutup dialog)
  const pvBox = (txt, bad) => { const el = [...document.querySelectorAll('.modal .pexinfo')].pop(); if (el) { el.textContent = txt; el.style.color = bad ? 'var(--danger)' : ''; } };
  const live = (v) => {
    try { const r = evaluate(v); const info = `${r.changed} dari ${nPts} titik akan berubah${r.sample != null ? ` • contoh deskripsi: "${r.sample}"` : ''}`; setPreview(r.out.map(o => ({ type: o.t.item.type, closed: o.t.item.closed, pts: o.np })), { info }); pvBox('Pratinjau: ' + info, false); return null; }
    catch (e) { setPreview(null, { info: 'Ekspresi: ' + e.message }); pvBox('Ekspresi: ' + e.message, true); return e.message; }
  };
  const help = `<div class="muted" style="font-size:12px;line-height:1.55">Kosongkan kolom yang tidak diubah. Variabel: <code>x y z d</code> (deskripsi) <code>i</code> (no. titik dalam string) <code>no</code> (nomor urut, lihat Mulai/Langkah) <code>ns</code> (urutan objek) <code>n sn layer</code> <code>jarak</code> (kumulatif) <code>L</code> (panjang string) <code>x0 y0 z0</code> <code>xp yp zp</code> / <code>xn yn zn</code> (titik sebelum / sesudah) <code>az</code> (°) <code>grade</code> (%).<br>
    Fungsi: <code>round(v,2) abs floor ceil int sqrt pow min max sin cos tan atan2</code> • teks <code>fmt(v,2) pad(no,3) incnum(d,1) upper lower trim len left right mid replace contains starts ends concat num str</code> • kondisi <code>a ? b : c</code> / <code>if(c,a,b)</code>.<br>
    Contoh deskripsi: templat <code>TOE_{pad(no,3)}</code> → TOE_001, TOE_002 … • <code>STA {jarak:1}</code> • rumus <code>incnum(d, 10)</code> (P009 → P019) • <code>z &gt; 600 ? "ATAS" : "BAWAH"</code>. Contoh Z: <code>z0 - jarak * 0.08</code>.</div>`;
  // pilihan nomor urut hanya tampil bila rumus/templat memakai variabel no
  const exprText = (v) => [v.c, v.x, v.y, v.z, ['set', 'pre', 'suf', 'rep'].includes(v.dm) ? v.dt : '', v.dm === 'expr' ? v.d : ''].join(' ');
  const usesNo = (v) => /\bno\b/.test(exprText(v));
  const fields = [
    { key: 'h', type: 'html', html: help },
    { key: 'c', label: 'Kondisi (opsional) — hanya titik yang memenuhi', value: '', placeholder: 'mis. z > 100 && d == "TOE"' },
    { key: 'x', label: 'X baru =', value: '', placeholder: 'mis. x + 10' },
    { key: 'y', label: 'Y baru =', value: '', placeholder: 'mis. y - 5' },
    { key: 'z', label: 'Z baru =', value: '', placeholder: 'mis. z + 1.5   atau   round(z, 2)' },
    { key: 'dm', label: 'Deskripsi', type: 'select', value: 'keep', options: [{ value: 'keep', label: 'Tidak diubah' }, { value: 'set', label: 'Ganti menjadi' }, { value: 'pre', label: 'Tambah awalan' }, { value: 'suf', label: 'Tambah akhiran' }, { value: 'rep', label: 'Cari & ganti' }, { value: 'expr', label: 'Ekspresi (rumus)' }] },
    { key: 'df', label: 'Cari teks', value: '', show: (v) => v.dm === 'rep' },
    { key: 'dt', label: 'Teks — boleh berisi {ekspresi}, mis. TOE_{pad(no,3)}', value: '', placeholder: 'mis. CREST  atau  P{no}  atau  STA {jarak:1}', show: (v) => ['set', 'pre', 'suf', 'rep'].includes(v.dm) },
    { key: 'd', label: 'Deskripsi baru =', value: '', placeholder: 'mis. "BENCH_" + pad(no,2)  atau  incnum(d,1)', show: (v) => v.dm === 'expr' },
    { key: 'no0', label: 'Nomor urut (no) — mulai', value: 1, type: 'number', step: 'any', show: usesNo },
    { key: 'nostep', label: 'Langkah (increment)', value: 1, type: 'number', step: 'any', show: usesNo },
    { key: 'order', label: 'Urutan objek', type: 'select', value: 'sn', options: [{ value: 'sn', label: 'Menurut nomor string' }, { value: 'sel', label: 'Menurut urutan pilih' }], show: (v) => usesNo(v) || /\bns\b/.test(exprText(v)) },
    { key: 'noreset', label: 'Mulai ulang nomor di tiap objek', type: 'checkbox', value: false, show: usesNo },
    { key: 'pv', type: 'html', html: '<div class="pexinfo muted" style="font-size:12px;min-height:16px"></div>' },
  ];
  let v;
  if (preset) v = preset;
  else {
    v = await form(`Ubah ${nPts.toLocaleString(NUM, PLAIN)} titik dengan ekspresi (${tg.length} objek)`, fields, { okText: 'Terapkan', wide: true, onChange: (vals) => { live(vals); }, onClose: () => clearPreview() });
    clearPreview();
  }
  if (!v) return false;
  let r;
  try { r = evaluate(v); } catch (e) { toast('Ekspresi salah: ' + e.message, 'err'); return false; }
  if (!r.changed) { toast('Tidak ada titik yang berubah', 'info'); return 0; }
  checkpoint();
  for (const o of r.out) o.t.item.pts.forEach((p, k) => { const q = o.np[k]; p.length = 0; p.push(...q); });
  emit('changed'); emit('selection');
  toast(`${r.changed} titik diubah dengan ekspresi`, 'ok');
  return r.changed;
}
export function selectBySn() {
  const s = selected(); if (!s) { toast('Pilih satu segmen dulu', 'warn'); return; }
  const list = s.layer.items.filter(i => i.sn === s.item.sn).map(item => ({ layer: s.layer, item }));
  setSel(list); emit('selection'); toast(`${list.length} segmen string ${s.item.sn} terpilih`);
}
export function selectLayerAll() {
  const ly = activeLayer(); if (!ly.visible) { toast(`Layer "${ly.name}" disembunyikan`, 'warn'); return; }
  const list = ly.items.filter(i => !i.hidden); setSel(list.map(item => ({ layer: ly, item }))); emit('selection'); toast(`${list.length} string di "${ly.name}" terpilih`);
}
// Invert selection (ala AutoCAD): dalam lingkup layer yang memiliki objek terpilih (atau layer aktif bila
// belum ada yang terpilih) — objek terpilih jadi tidak terpilih dan sebaliknya. Layer tersembunyi & objek
// tersembunyi tidak ikut; layer terkunci hanya bila opsi diizinkan. Geometri tidak diubah.
export function invertSelection(opts = {}) {
  const cur = selItems();
  const scope = opts.scope || 'layers';
  let layers;
  if (scope === 'all') layers = S.project.layers.filter(l => l.visible);
  else { const ids = new Set(cur.map(x => x.layer.id)); if (!ids.size) ids.add(activeLayer().id); layers = S.project.layers.filter(l => ids.has(l.id) && l.visible); }
  if (!opts.locked) layers = layers.filter(l => !isLocked(l));
  const selSet = new Set(cur.map(x => x.item.id));
  const out = [];
  for (const l of layers) for (const it of l.items) if (!it.hidden && !selSet.has(it.id)) out.push({ layer: l, item: it });
  pushSelHistory();
  setSel(out); emit('selection');
  toast(`Seleksi dibalik: ${out.length} objek terpilih (${layers.length} layer${scope === 'all' ? ', semua layer terlihat' : ''})`, 'ok');
  return out.length;
}
// riwayat seleksi kecil agar Invert / Select by Description bisa dibatalkan (perintah SELPREV)
const selHist = [];
function pushSelHistory() { selHist.push(S.sel.map(r => ({ ...r }))); if (selHist.length > 20) selHist.shift(); }
export function selectPrevious() {
  if (!selHist.length) { toast('Tidak ada seleksi sebelumnya', 'warn'); return false; }
  S.sel = selHist.pop(); emit('selection'); toast(`Seleksi sebelumnya dikembalikan (${S.sel.length} objek)`); return true;
}
// Select by Description: objek yang memiliki deskripsi (pada titik mana pun) sama / mengandung teks
export function descMatches(desc, q, mode, cs) {
  const a = cs ? String(desc ?? '') : String(desc ?? '').toLowerCase(), b = cs ? q : q.toLowerCase();
  if (mode === 'exact') return a === b;
  if (mode === 'starts') return a.startsWith(b);
  return a.includes(b);
}
// pilih objek menurut rentang nomor string, mis. "1-5, 8, 10..20, >100"
export async function selectBySnRange(preset = null) {
  const sns = new Map();
  for (const l of S.project.layers) if (l.visible) for (const it of l.items) if (!it.hidden) sns.set(it.sn, (sns.get(it.sn) || 0) + 1);
  const list = [...sns].sort((a, b) => a[0] - b[0]);
  let last = ''; try { last = localStorage.getItem('mg-snrange') || ''; } catch { }
  const s0 = selected();
  const v = preset || await form('Pilih menurut rentang nomor string', [
    { key: 'q', label: 'Nomor string', value: last || (s0 ? String(s0.item.sn) : ''), placeholder: '1-5, 8, 10..20, >100', hint: `Pisahkan dengan koma. Rentang: 1-5 atau 1..5; banding: >100, <=3. Ada: ${list.slice(0, 30).map(([k, n]) => `${k} (${n})`).join(', ')}${list.length > 30 ? ', …' : ''}` },
    { key: 'scope', label: 'Lingkup', type: 'select', value: 'all', options: [{ value: 'all', label: 'Semua layer terlihat' }, { value: 'active', label: `Layer aktif saja (${activeLayer()?.name || '-'})` }] },
    { key: 'kind', label: 'Jenis objek', type: 'select', value: 'any', options: [{ value: 'any', label: 'Semua (garis, polygon, titik)' }, { value: 'line', label: 'Garis terbuka saja' }, { value: 'poly', label: 'Polygon (garis tertutup) saja' }, { value: 'points', label: 'Titik saja' }] },
    { key: 'add', label: 'Tambahkan ke seleksi yang ada', type: 'checkbox', value: false },
    { key: 'zoom', label: 'Zoom ke hasil', type: 'checkbox', value: true }
  ], { okText: 'Pilih' });
  if (!v) return 0;
  const m = parseSnRange(v.q);
  if (!m) { toast(`Rentang "${v.q}" tidak valid — contoh: 1-5, 8, 10..20, >100`, 'warn'); return 0; }
  try { localStorage.setItem('mg-snrange', String(v.q)); } catch { }
  const okKind = (it) => v.kind === 'any' || (v.kind === 'points' ? it.type === 'points' : v.kind === 'poly' ? it.type === 'line' && it.closed : it.type === 'line' && !it.closed);
  const found = [];
  for (const l of S.project.layers) if (l.visible && (v.scope !== 'active' || l.id === activeLayer()?.id)) for (const it of l.items) if (!it.hidden && m(it.sn) && okKind(it)) found.push({ layer: l, item: it });
  if (!found.length) { toast(`Tidak ada objek dengan nomor string ${v.q}`, 'warn'); return 0; }
  const keep = v.add ? selItems() : [];
  const seen = new Set(keep.map(x => x.item.id));
  setSel([...keep, ...found.filter(x => !seen.has(x.item.id))]); emit('selection');
  if (v.zoom) emit('zoom-sel');
  const nSn = new Set(found.map(x => x.item.sn)).size;
  toast(`${found.length} objek dipilih (${nSn} nomor string: ${v.q})`, 'ok');
  return found.length;
}
export async function selectByDescription(preset = null) {
  const s0 = selected(); const d0 = s0 ? (s0.item.pts.find(p => p[3])?.[3] || '') : '';
  // daftar deskripsi yang ada (layer terlihat) beserta jumlahnya
  const cnt = new Map();
  for (const l of S.project.layers) if (l.visible) for (const it of l.items) if (!it.hidden) for (const p of it.pts) if (p[3]) cnt.set(p[3], (cnt.get(p[3]) || 0) + 1);
  const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 40);
  const v = preset || await form('Pilih berdasarkan deskripsi', [
    { key: 'q', label: 'Deskripsi', value: d0, hint: top.length ? 'Ada: ' + top.slice(0, 12).map(([k, n]) => `${k} (${n})`).join(', ') : '' },
    { key: 'mode', label: 'Pencocokan', type: 'select', value: 'exact', options: [{ value: 'exact', label: 'Sama persis' }, { value: 'contains', label: 'Mengandung teks' }, { value: 'starts', label: 'Diawali teks' }] },
    { key: 'cs', label: 'Bedakan huruf besar / kecil', type: 'checkbox', value: false },
    { key: 'scope', label: 'Lingkup', type: 'select', value: 'all', options: [{ value: 'all', label: 'Semua layer terlihat' }, { value: 'active', label: `Layer aktif saja (${activeLayer().name})` }] },
    { key: 'what', label: 'Pilih', type: 'select', value: 'point', options: [{ value: 'point', label: 'Hanya titik / vertex berdeskripsi itu (titik mandiri dipisah per titik)' }, { value: 'object', label: 'Seluruh objek yang memuat deskripsi itu' }] },
    { key: 'add', label: 'Tambahkan ke seleksi yang ada', type: 'checkbox', value: false }
  ], { okText: 'Pilih' });
  if (!v) return 0;
  const q = String(v.q ?? '').trim(); if (!q) { toast('Isi deskripsi', 'warn'); return 0; }
  const layers = S.project.layers.filter(l => l.visible && (v.scope !== 'active' || l.id === activeLayer().id));
  const found = []; let nPts = 0;
  for (const l of layers) for (const it of [...l.items]) {
    if (it.hidden) continue;
    const idx = []; it.pts.forEach((p, i) => { if (descMatches(p[3], q, v.mode, v.cs)) idx.push(i); });
    if (!idx.length) continue;
    nPts += idx.length;
    // titik mandiri: pisahkan titik yang cocok menjadi objek sendiri (seperti klik pada titik) kecuali layer terkunci
    if (v.what === 'point' && it.type === 'points' && idx.length < it.pts.length && !isLocked(l)) found.push({ layer: l, item: T.isolatePoints(l, it, idx) });
    else found.push({ layer: l, item: it });
  }
  pushSelHistory();
  if (v.add) { const have = new Set(S.sel.map(r => r.itemId)); setSel([...selItems(), ...found.filter(f => !have.has(f.item.id))]); }
  else setSel(found);
  emit('selection');
  toast(found.length ? `Deskripsi "${q}": ${nPts} titik pada ${found.length} objek terpilih (${new Set(found.map(f => f.layer.id)).size} layer)` : `Tidak ada objek dengan deskripsi "${q}"`, found.length ? 'ok' : 'warn');
  return found.length;
}

// ================= DUPLIKAT LAYER =================
// Salinan dalam (deep copy) yang benar-benar terpisah: ID layer & objek baru, tidak terhubung ke file
// sumber, ditempatkan tepat di bawah layer sumber. Geometri, deskripsi, Z, nomor string & atribut objek ikut.
export function copyName(base, taken) {
  const b = String(base).replace(/ Copy( \d+)?$/, '');
  let n = `${b} Copy`, k = 2;
  while (taken.has(n)) n = `${b} Copy ${k++}`;
  return n;
}
export function duplicateLayer(id) {
  const src = getLayer(id ?? S.activeLayerId); if (!src) { toast('Pilih layer dulu', 'warn'); return null; }
  checkpoint();
  const c = structuredClone(src);
  c.id = newId(); c.name = copyName(src.name, new Set(S.project.layers.map(l => l.name)));
  for (const it of c.items) it.id = newId();
  delete c.file; delete c.savedSig; delete c.savedAttr; delete c.locked; delete c.contour; delete c.pin;
  S.project.layers.splice(S.project.layers.indexOf(src) + 1, 0, c);
  S.activeLayerId = c.id;
  emit('changed');
  const nPts = c.items.reduce((a, i) => a + i.pts.length, 0);
  toast(`Layer "${src.name}" diduplikat → "${c.name}" (${c.items.length} objek, ${nPts.toLocaleString(NUM, PLAIN)} titik). Salinan tidak terhubung ke file sumber.`, 'ok');
  return c;
}
// label vertex per layer: hanya layer yang dipilih / aktif — layer lain tidak tersentuh
export async function vertexLabels(id = null, preset = null) {
  const ly = getLayer(id ?? S.activeLayerId); if (!ly) { toast('Pilih layer dulu', 'warn'); return false; }
  const o = ly.vlabels || {};
  const v = preset || await form(`Label vertex — layer "${ly.name}"`, [
    { key: 'num', label: 'Nomor titik (string.vertex; titik mandiri = urutan)', type: 'checkbox', value: !!o.num },
    { key: 'desc', label: 'Deskripsi', type: 'checkbox', value: !!o.desc },
    { key: 'z', label: 'Elevasi Z', type: 'checkbox', value: !!o.z },
    { key: 'zdec', label: 'Desimal Z', type: 'number', value: o.zdec ?? 3, min: 0, max: 4 },
    { key: 'p', type: 'html', html: '<p class="muted">Hanya berlaku untuk layer ini. Label yang akan bertumpuk otomatis dilewati (zoom in untuk melihat semua). Data titik tidak diubah.</p>' }
  ], { okText: 'Terapkan' });
  if (!v) return false;
  if (!v.num && !v.desc && !v.z) delete ly.vlabels; else ly.vlabels = { num: !!v.num, desc: !!v.desc, z: !!v.z, zdec: Math.max(0, Math.min(4, v.zdec | 0)) };
  S.dirty = true; emit('visual');
  toast(ly.vlabels ? `Label vertex aktif di layer "${ly.name}"` : `Label vertex layer "${ly.name}" dimatikan`, 'ok');
  return true;
}
export function toggleLock(id, on) {
  const l = getLayer(id ?? S.activeLayerId); if (!l) return;
  const want = on ?? !l.locked;
  setLocked(l, want); S.dirty = true;
  emit('visual'); emit('selection');
  toast(want ? `Layer "${l.name}" dikunci — objek tidak bisa diubah (tetap bisa dilihat, dipilih, disalin, di-snap)` : `Layer "${l.name}" dibuka kuncinya`, 'ok');
}
export function copySel() {
  const a = selOrWarn(false); if (!a.length) return;
  S.clip = E.copyItems(a); S.clipCut = null; emit('clipboard'); toast(`${a.length} string disalin (Ctrl+V untuk tempel)`, 'ok');
}
// Cut: objek TIDAK dihapus saat Ctrl+X. ID objek dicatat; saat Paste berhasil objek dipindah utuh (ID, atribut,
// koordinat, urutan vertex tetap) ke layer tujuan dan hilang dari layer asal — satu langkah Undo.
export function cutSel() {
  const a = selOrWarn(true); if (!a.length) return;
  S.clip = E.copyItems(a); S.clipCut = a.map(x => x.item.id);
  emit('clipboard');
  toast(`${a.length} objek siap dipindah (Cut) — pilih layer tujuan lalu Ctrl+V (layer aktif) atau Ctrl+Shift+V (pilih layer). Objek asli tetap ada sampai ditempel.`, 'ok');
}
export function isCutPending(itemId) { return !!(S.clipCut && S.clipCut.includes(itemId)); }
function findLive(id) { for (const l of S.project.layers) { const it = l.items.find(i => i.id === id); if (it) return { layer: l, item: it }; } return null; }
export function pasteCut(to) {
  if (!to) return false;
  if (isLocked(to)) { toast(`Layer tujuan "${to.name}" terkunci — objek tidak dipindah`, 'warn'); return false; }
  const live = S.clipCut.map(findLive).filter(Boolean);
  const gone = S.clipCut.length - live.length;
  const mv = live.filter(x => x.layer !== to && !isLocked(x.layer));
  const lockedSrc = live.filter(x => x.layer !== to && isLocked(x.layer)).length;
  if (!mv.length) { toast(live.length ? (lockedSrc ? 'Layer asal terkunci — objek tidak dipindah' : `Objek sudah berada di layer "${to.name}"`) : 'Objek yang di-Cut sudah tidak ada', 'warn'); return false; }
  checkpoint();
  const srcs = new Set();
  // sisipkan dulu di tujuan, baru keluarkan dari asal (objek tidak pernah hilang di tengah proses)
  for (const x of mv) to.items.push(x.item);
  for (const x of mv) { x.layer.items = x.layer.items.filter(i => i !== x.item); srcs.add(x.layer.name); }
  S.clip = E.copyItems(mv); S.clipCut = null;   // tempel berikutnya = salinan (seperti AutoCAD)
  S.activeLayerId = to.id; to.visible = true;
  setSel(mv.map(x => ({ layer: to, item: x.item })));
  emit('changed'); emit('selection'); emit('clipboard');
  toast(`${mv.length} objek dipindah dari ${[...srcs].join(', ')} ke "${to.name}"${gone ? ` • ${gone} objek sudah tidak ada` : ''}${lockedSrc ? ` • ${lockedSrc} di layer terkunci dilewati` : ''}`, 'ok');
  return true;
}
export async function pasteClip(withOptions = false) {
  if (!S.clip.length) { toast('Clipboard kosong — salin string dulu (Ctrl+C)', 'warn'); return; }
  let dx = 0, dy = 0, dz = 0, ly = activeLayer(), sn = null;
  if (S.clipCut && S.clipCut.length) {
    if (!withOptions) return pasteCut(ly);
    const v = await form(`Tempel ${S.clipCut.length} objek (pindah dari Cut)`, [
      { key: 'l', label: 'Layer tujuan', type: 'select', value: String(ly.id), options: [...S.project.layers.filter(l => !isLocked(l)).map(l => ({ value: String(l.id), label: l.name })), { value: 'new', label: '+ Layer baru…' }] },
      { key: 'nm', label: 'Nama layer baru', value: 'Layer ' + (S.project.layers.length + 1), show: v => v.l === 'new' },
      { key: 'p', type: 'html', html: '<p class="muted">Objek dipindah utuh di koordinat aslinya (tanpa geser / snap / pembulatan). Undo mengembalikannya ke layer asal.</p>' }
    ], { okText: 'Pindahkan' });
    if (!v) return;
    let to;
    if (v.l === 'new') { to = addLayer(v.nm || 'Layer baru'); const ok = pasteCut(to); if (!ok) S.project.layers = S.project.layers.filter(l => l !== to); return ok; }
    return pasteCut(getLayer(+v.l));
  }
  if (isLocked(ly) && !withOptions) { toast(`Layer aktif "${ly.name}" terkunci — pilih layer lain atau Ctrl+Shift+V`, 'warn'); return; }
  if (withOptions) {
    const v = await form('Tempel khusus', [
      { key: 'l', label: 'Tempel ke layer', type: 'select', value: String(ly.id), options: [...S.project.layers.filter(l => !isLocked(l)).map(l => ({ value: String(l.id), label: l.name })), { value: 'new', label: '+ Layer baru…' }] },
      { key: 'nm', label: 'Nama layer baru', value: 'Salinan', show: v => v.l === 'new' },
      { key: 'dx', label: 'Geser X (m)', type: 'number', value: 0, step: 'any' },
      { key: 'dy', label: 'Geser Y (m)', type: 'number', value: 0, step: 'any' },
      { key: 'dz', label: 'Geser Z (m)', type: 'number', value: 0, step: 'any' },
      { key: 'sn', label: 'Nomor string baru (kosong = tetap)', value: '' }
    ], { okText: 'Tempel' });
    if (!v) return;
    if (v.l !== 'new' && (!getLayer(+v.l) || isLocked(getLayer(+v.l)))) { toast('Layer tujuan tidak valid / terkunci', 'warn'); return; }
    dx = v.dx || 0; dy = v.dy || 0; dz = v.dz || 0; sn = v.sn ? (parseInt(v.sn, 10) || null) : null;
    checkpoint();
    ly = v.l === 'new' ? addLayer(v.nm || 'Salinan') : getLayer(+v.l);
  } else checkpoint();
  const made = E.pasteItems(ly, S.clip, dx, dy, dz, sn);
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection'); toast(`${made.length} string ditempel ke "${ly.name}"`, 'ok');
}
// ================= KLIP =================
export async function clipDialog(polyPts) {
  let polys = [];
  if (polyPts) polys = [polyPts];
  else {
    let sel = selItems().filter(x => x.item.type === 'line' && x.item.closed);
    if (!sel.length) { S.sel = []; sel = await ensureSel('Klip — pilih string batas tertutup', it => it.type === 'line' && it.closed && it.pts.length > 2); }
    if (!sel.length) return;
    polys = sel.map(x => x.item.pts);
  }
  const bndIds = polyPts ? [] : selItems().map(x => x.item.id);
  const v = await form('Klip data dengan batas', [
    { key: 'mode', label: 'Bagian yang diklip (dihapus)', type: 'select', value: 'outside', options: [{ value: 'outside', label: 'Bagian DALAM batas dihapus — data di luar tetap (bawaan)' }, { value: 'inside', label: 'Bagian LUAR batas dihapus — data di dalam tetap' }] },
    { key: 'layers', label: 'Layer yang diklip (layer tersembunyi / terkunci tidak tersedia)', type: 'checklist', value: activeLayer().visible && !activeLayer().locked ? [String(activeLayer().id)] : [], options: S.project.layers.filter(l => l.visible && !l.locked).map(l => ({ value: String(l.id), label: l.name })) },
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
  const act = activeLayer();
  const v = await form('Buat DTM (TIN) dengan breakline', [
    { key: 'layers', label: 'Layer sumber', type: 'checklist', value: [String(act.id)], options: S.project.layers.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.length} segmen, ${l.items.reduce((a, i) => a + i.pts.length, 0)} titik)` })) },
    { key: 'name', label: 'Nama DTM', value: freeName(/^dtm\b/i.test(act.name) ? act.name : `DTM ${act.name}`, S.project.dtms) },
    { key: 'brk', label: 'Gunakan semua string garis sebagai breakline (seperti Surpac)', type: 'checkbox', value: true, hint: 'Sisi segitiga tidak akan memotong garis crest, toe, jalan, dll.' },
    { key: 'ztol', label: 'Toleransi beda Z pada persilangan breakline (m)', type: 'number', value: 0.01, step: 'any', show: v => v.brk },
    { key: 'useBnd', label: 'Potong dengan batas — pilih polygon batas di layar dengan kursor setelah OK', type: 'checkbox', value: false },
    { key: 'bmode', label: 'Bagian yang disimpan', type: 'select', value: 'inside', options: [{ value: 'inside', label: 'Di dalam batas' }, { value: 'outside', label: 'Di luar batas' }], show: v => v.useBnd },
    { key: 'maxEdge', label: 'Panjang sisi segitiga maksimum (m), 0 = tanpa batas', type: 'number', value: 0, step: 'any' },
    { key: 'auto', label: 'Perbarui DTM otomatis bila string sumber / batas diedit', type: 'checkbox', value: true },
    { key: 'stop', label: 'Batalkan pembuatan DTM bila ada error breakline', type: 'checkbox', value: false, show: v => v.brk }
  ], { okText: 'Buat DTM', wide: true });
  if (!v) return;
  if (!v.layers.length) { toast('Pilih minimal satu layer sumber', 'warn'); return; }
  let bnd = [];
  if (v.useBnd) {
    const picked = await T.pickStrings({ title: 'Pilih polygon batas DTM', filter: it => it.type === 'line' && it.closed && it.pts.length > 2 });
    if (picked === null) { toast('Pembuatan DTM dibatalkan'); return; }
    bnd = picked;
  }
  const src = { layerIds: v.layers.map(Number), brk: v.brk, ztol: v.ztol, maxEdge: v.maxEdge, bmode: v.bmode, auto: v.auto,
    bndIds: bnd.map(x => x.item.id), bndPolys: bnd.map(x => x.item.pts.map(p => [p[0], p[1], +p[2] || 0])) };
  try {
    toast('Membuat DTM dengan breakline…');
    await new Promise(r => setTimeout(r, 30));
    const t0 = performance.now();
    const r = buildDTMFromSource(src);
    const errs = r.errors.filter(e => !e.warn), warns = r.errors.filter(e => e.warn);
    S.dtmErrors = r.errors.map((e, i) => ({ ...e, n: i + 1 }));
    emit('dtm-errors');
    if (errs.length && v.stop) { showDtmErrors(`DTM dibatalkan — ${errs.length} error breakline`); return; }
    if (!r.tris.length) throw new Error('Tidak ada segitiga terbentuk (cek batas / panjang sisi maksimum)');
    checkpoint();
    const d = addDTM(v.name || 'DTM', r.pts, r.tris);
    d.source = src; d.srcSig = sourceSig(src);
    const st = tinStats(d);
    const sec = ((performance.now() - t0) / 1000).toFixed(1);
    emit('changed');
    report(`DTM: ${d.name}`, [['Segitiga', st.nTris.toLocaleString(NUM, PLAIN)], ['Titik', st.nPts.toLocaleString(NUM, PLAIN)], ['Segmen breakline', r.stats.nBreak.toLocaleString(NUM, PLAIN)], ['Batas', bnd.length ? `${bnd.length} polygon (${v.bmode === 'inside' ? 'dalam' : 'luar'})` : 'tanpa batas'], ['Update otomatis', v.auto ? 'ya' : 'tidak'], ['Error breakline', errs.length], ['Peringatan', warns.length], ['Luas 2D', fA(st.area2d) + ' m²'], ['Waktu', sec + ' dtk']]);
    if (errs.length || warns.length) showDtmErrors(`DTM dibuat dengan ${errs.length} error dan ${warns.length} peringatan`);
    else toast(`DTM dibuat: ${st.nTris.toLocaleString(NUM, PLAIN)} segitiga, ${r.stats.nBreak.toLocaleString(NUM, PLAIN)} segmen breakline, tanpa error (${sec} dtk)`, 'ok');
  } catch (e) { toast(e.message, 'error'); }
}
export async function showDtmErrors(title) {
  const list = S.dtmErrors || [];
  if (!list.length) { toast('Tidak ada error breakline', 'ok'); return; }
  const rows = list.slice(0, 300).map(e => `<tr class="${e.warn ? 'warnrow' : 'errrow'}"><td>${e.n}</td><td>${e.warn ? 'Peringatan' : 'Error'}</td><td>${fC(e.x)}</td><td>${fC(e.y)}</td><td>${esc(e.msg)}</td><td><button class="btn" data-zoom="${e.n}">Zoom</button></td></tr>`).join('');
  const body = document.createElement('div');
  body.innerHTML = `<p>Lokasi bermasalah ditandai <b style="color:#f43f5e">lingkaran merah bernomor</b> di jendela grafis. Perbaiki stringnya (misalnya samakan Z di persilangan, pindah atau hapus vertex), lalu buat ulang DTM. Breakline yang error tidak dipakai sebagai constraint.</p>
    <div class="vtable" style="max-height:52vh"><table class="rep small"><tr><th>#</th><th>Jenis</th><th>X</th><th>Y</th><th>Keterangan</th><th></th></tr>${rows}</table></div>
    ${list.length > 300 ? `<p class="muted">Menampilkan 300 dari ${list.length}</p>` : ''}`;
  body.addEventListener('click', (ev) => { const n = ev.target.dataset.zoom; if (n) { emit('zoom-error', +n); } });
  await message(title || `Error breakline (${list.length})`, '', { xwide: true, body, buttons: [{ label: 'Hapus tanda error', value: 'clear' }, { label: 'Tutup', primary: true, value: true }] }).then(r => { if (r === 'clear') { S.dtmErrors = []; emit('dtm-errors'); } });
}
export async function clipDTMDialog() {
  if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return; }
  const v = await form('Potong DTM dengan polygon batas', [
    { key: 'd', label: 'DTM', type: 'select', options: dtmOptions() },
    { key: 'mode', label: 'Bagian yang diklip (dihapus)', type: 'select', value: 'outside', options: [{ value: 'outside', label: 'Bagian DALAM batas dihapus (bawaan)' }, { value: 'inside', label: 'Bagian LUAR batas dihapus' }] },
    { key: 'out', label: 'Hasil', type: 'select', value: 'new', options: [{ value: 'new', label: 'Buat DTM baru' }, { value: 'replace', label: 'Ganti DTM asli' }] },
    { key: 'p', type: 'html', html: '<p class="muted">Setelah OK, klik polygon batas di layar (boleh lebih dari satu), lalu tekan Enter / klik kanan.</p>' }
  ], { okText: 'Pilih batas…', wide: true });
  if (!v) return;
  const picked = await T.pickStrings({ title: 'Pilih polygon batas untuk memotong DTM', filter: it => it.type === 'line' && it.closed && it.pts.length > 2 });
  if (!picked || !picked.length) { toast('Tidak ada batas dipilih — dibatalkan'); return; }
  const d = getDTM(+v.d);
  try {
    toast('Memotong DTM secara eksak…'); await new Promise(r => setTimeout(r, 30));
    const c = clipDTMExact(d, picked.map(x => x.item.pts), v.mode);
    if (!c.tris.length) throw new Error('Hasil potongan kosong — batas tidak bertampalan dengan DTM');
    checkpoint();
    if (v.out === 'replace') { const i = S.project.dtms.indexOf(d); S.project.dtms[i] = { ...d, pts: c.pts, tris: c.tris, source: d.source ? { ...d.source, bndIds: picked.map(x => x.item.id), bndPolys: picked.map(x => x.item.pts.map(p => [p[0], p[1], +p[2] || 0])), bmode: v.mode } : undefined }; }
    else { const nd = addDTM(`${d.name} (${v.mode === 'inside' ? 'dalam' : 'luar'} batas)`, c.pts, c.tris); nd.style = d.style ? { ...d.style } : undefined; }
    emit('changed');
    toast(`DTM dipotong: ${(c.tris.length / 3).toLocaleString(NUM, PLAIN)} segitiga`, 'ok');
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
  const html = report(`${dd.solid ? 'Info solid' : 'Info DTM'}: ${dd.name}`, [
    ['Nama', dd.name], ['Jumlah titik', s.nPts.toLocaleString(NUM, PLAIN)], ['Jumlah segitiga', s.nTris.toLocaleString(NUM, PLAIN)],
    ['Luas 2D (plan)', fmt(s.area2d, 2) + ' m²'], ['Luas 3D (permukaan)', fmt(s.area3d, 2) + ' m²'], ['Luas (ha)', fmt(s.area2d / 10000, 4) + ' ha'],
    ['Z minimum', fmt(s.bbox[4], 3) + ' m'], ['Z maksimum', fmt(s.bbox[5], 3) + ' m'],
    ['X min – max', `${fmt(s.bbox[0], 2)} – ${fmt(s.bbox[2], 2)}`], ['Y min – max', `${fmt(s.bbox[1], 2)} – ${fmt(s.bbox[3], 2)}`]
  ]);
  message(`${dd.solid ? 'Info solid' : 'Info DTM'} – ${dd.name}`, html);
}
// ================= KONTUR =================
// Layer kontur menyimpan parameternya (ly.contour) → bisa diubah ulang & diperbarui otomatis saat DTM berubah.
const SM_NAMES = ['tidak', 'ringan', 'halus', 'sangat halus', 'ekstra', 'maksimum'];
export const smLabel = (x) => { x = +x || 0; if (x < 0.025) return 'tidak (sesuai TIN)'; return `${x.toFixed(2)} — ${SM_NAMES[Math.min(5, Math.round(x))]}`; };
// pratinjau kontur langsung di peta saat dialog "Buat kontur" terbuka (digambar app.js di lapisan overlay)
export const ctPreview = { items: null, p: null, info: '' };
const CT_DEFAULT = { iv: 1, mj: 5, base: 0, zMin: null, zMax: null, smooth: 1, simp: 0.02, minLen: 0, snMode: 'mm', snMinor: 1, snMajor: 2,
  cMinor: '#fb923c', cMajor: '#ea580c', wMajor: 2, wMinor: 1, lbl: 100, lblMajor: true, lblMinor: false, dec: 0, auto: true, bnd: null, bmode: 'inside', maxEdge: -1 };
// segitiga "tepi" yang terlalu panjang (jembatan ke titik jauh / area kosong) diabaikan agar kontur tidak keluar dari area DTM.
// maxEdge: -1 = otomatis, 0 = tanpa batas, > 0 = meter
export function autoMaxEdge(pts, tris) {
  const n = tris.length / 3; if (!n) return 0;
  const step = Math.max(1, Math.floor(n / 40000)); const L = [];
  for (let t = 0; t < n; t += step) {
    const a = pts[tris[3 * t]], b = pts[tris[3 * t + 1]], c = pts[tris[3 * t + 2]];
    L.push(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
  }
  L.sort((x, y) => x - y);
  const q = (f) => L[Math.min(L.length - 1, Math.floor(f * (L.length - 1)))];
  return Math.max(q(0.5) * 10, q(0.9) * 3);
}
// Segitiga dibuang dari TEPI ke dalam (seperti alpha shape): hanya segitiga yang menyentuh batas luar / lubang
// dan sisi terpanjangnya > batas. Segitiga besar di tengah data (area jarang tapi terukur) tetap dipakai.
export function filterLongTris(pts, tris, maxEdge) {
  if (!maxEdge) return { tris, thr: 0, removed: 0 };
  const thr = maxEdge < 0 ? autoMaxEdge(pts, tris) : maxEdge; const t2 = thr * thr;
  const nT = tris.length / 3, N = pts.length;
  const long = new Uint8Array(nT);
  let anyLong = false;
  for (let t = 0; t < nT; t++) {
    const a = pts[tris[3 * t]], b = pts[tris[3 * t + 1]], c = pts[tris[3 * t + 2]];
    const m = Math.max((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2, (b[0] - c[0]) ** 2 + (b[1] - c[1]) ** 2, (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2);
    if (m > t2) { long[t] = 1; anyLong = true; }
  }
  if (!anyLong) return { tris, thr, removed: 0 };
  // sisi → segitiga (maks. 2)
  const E = new Map(); const key = (i, j) => (i < j ? i * N + j : j * N + i);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
    const e = key(tris[3 * t + k], tris[3 * t + (k + 1) % 3]); const v = E.get(e);
    if (v === undefined) E.set(e, t); else if (typeof v === 'number') E.set(e, [v, t]); else v.push(t);
  }
  const dead = new Uint8Array(nT); const stack = [];
  const onBoundary = (t) => { for (let k = 0; k < 3; k++) { const v = E.get(key(tris[3 * t + k], tris[3 * t + (k + 1) % 3])); if (typeof v === 'number') return true; let alive = 0; for (const u of v) if (!dead[u]) alive++; if (alive < 2) return true; } return false; };
  for (let t = 0; t < nT; t++) if (long[t] && onBoundary(t)) stack.push(t);
  let removed = 0;
  while (stack.length) {
    const t = stack.pop(); if (dead[t]) continue;
    dead[t] = 1; removed++;
    for (let k = 0; k < 3; k++) {   // tetangga yang ikut menjadi tepi
      const v = E.get(key(tris[3 * t + k], tris[3 * t + (k + 1) % 3])); if (typeof v === 'number') continue;
      for (const u of v) if (!dead[u] && long[u]) stack.push(u);
    }
  }
  if (!removed) return { tris, thr, removed: 0 };
  const out = []; for (let t = 0; t < nT; t++) if (!dead[t]) out.push(tris[3 * t], tris[3 * t + 1], tris[3 * t + 2]);
  return { tris: out, thr, removed };
}
function contourSource(p) {
  let src;
  if (p.src === 'layers') {
    const r = buildDTMFromSource({ layerIds: p.layerIds, brk: p.brk !== false, ztol: 0.01, maxEdge: p.maxEdge > 0 ? p.maxEdge : 0, bndIds: [], bndPolys: [] });
    src = { pts: r.pts, tris: r.tris, name: 'TIN dari ' + S.project.layers.filter(l => p.layerIds.includes(l.id)).map(l => l.name).join(', ') };
  } else {
    const d = getDTM(+p.dtmId); if (!d) throw new Error('DTM sumber kontur tidak ditemukan (sudah dihapus?)');
    src = d;
  }
  const f = filterLongTris(src.pts, src.tris, p.maxEdge ?? 0);
  return f.removed ? { pts: src.pts, tris: f.tris, name: src.name, thr: f.thr, removed: f.removed } : { pts: src.pts, tris: src.tris, name: src.name, thr: f.thr, removed: 0 };
}
function contourSig(p) {
  if (p.src === 'layers') return sourceSig({ layerIds: p.layerIds, brk: p.brk !== false, bndIds: [] });
  const d = getDTM(+p.dtmId); if (!d) return 'x';
  let h = d.pts.length * 31 + d.tris.length; for (let i = 0; i < d.pts.length; i += Math.max(1, d.pts.length >> 9)) h = (h * 33 + Math.round(d.pts[i][2] * 1000) + Math.round(d.pts[i][0] * 10)) % 2147483647;
  return d.srcSig ? d.srcSig + ':' + h : String(h);
}
const isMajorZ = (z, p) => p.mj > 0 && Math.abs((z - (p.base || 0)) / p.mj - Math.round((z - (p.base || 0)) / p.mj)) < 1e-6;
// hasilkan item kontur dari parameter (tanpa mengubah proyek).
// Tahap berat (irisan TIN + batas) disimpan di cache per layer → gaya / penghalusan / label bisa diubah real time.
const ctCache = new Map();   // layerId -> { key, raw, srcName, thr, removed }
const rawKey = (p) => JSON.stringify([contourSig(p), p.iv, p.base || 0, p.zMin, p.zMax, p.bnd, p.bmode, p.maxEdge ?? 0, p.src, p.dtmId, p.layerIds, p.brk]);
function contourRaw(p, cacheId = null) {
  const key = cacheId != null ? rawKey(p) : null;
  if (cacheId != null) { const c = ctCache.get(cacheId); if (c && c.key === key) return c; }
  const dtm = contourSource(p);
  if (!dtm.tris.length) throw new Error(dtm.removed ? 'Semua segitiga melebihi panjang sisi maksimum — perbesar nilainya / isi 0' : 'Permukaan sumber tidak punya segitiga');
  const lines = contours(dtm, p.iv, { base: p.base || 0, zMin: isFinite(p.zMin) ? p.zMin : undefined, zMax: isFinite(p.zMax) ? p.zMax : undefined });
  const polys = p.bnd && p.bnd.length ? p.bnd : null;
  const raw = [];
  for (const c of lines) {
    const parts = polys ? clipPolyline(c.pts, c.closed, polys, p.bmode || 'inside') : [{ pts: c.pts, closed: c.closed }];
    for (const part of parts) raw.push({ z: c.z, pts: part.pts, closed: part.closed });
  }
  const r = { key, raw, srcName: dtm.name, thr: dtm.thr || 0, removed: dtm.removed || 0, levels: new Set(lines.map(c => c.z)).size };
  if (cacheId != null) ctCache.set(cacheId, r);
  return r;
}
function buildContourItems(R, p) {
  const items = []; let nMajor = 0;
  for (const part of R.raw) {
    let P = part.pts;
    if (p.simp > 0) P = simplifyLine(P, part.closed, p.simp);
    if (p.smooth > 0) P = smoothLine(P, part.closed, +p.smooth);
    if (P.length < 2) continue;
    const len = lineLength(P, part.closed);
    if (p.minLen > 0 && len < p.minLen) continue;
    const major = isMajorZ(part.z, p); if (major) nMajor++;
    const zs = part.z.toFixed(p.dec || 0);
    // label elevasi: setiap p.lbl meter sepanjang garis (titik dengan deskripsi = elevasi)
    const pts = P.map(q => [q[0], q[1], part.z, '']);
    const want = major ? p.lblMajor !== false : !!p.lblMinor;
    if (p.lbl > 0 && want) {
      const n = Math.max(1, Math.round(len / p.lbl));
      const step = len / n; let acc = 0, next = part.closed ? step / 2 : Math.min(step / 2, len / 2), placed = 0;
      for (let i = 1; i < pts.length && placed < n; i++) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        while (acc + d >= next && placed < n) {
          const t = d ? (next - acc) / d : 0;
          const q = [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]), part.z, zs];
          pts.splice(i, 0, q); placed++; next += step;
          acc += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]); i++;
          break;
        }
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      }
    }
    const sn = p.snMode === 'z' ? Math.max(1, Math.min(32000, Math.round(part.z))) : major ? p.snMajor : p.snMinor;
    items.push({ type: 'line', sn, closed: part.closed, pts, major, z: part.z });
  }
  return { items, nMajor, levels: R.levels, srcName: R.srcName, thr: R.thr, removed: R.removed };
}
export function generateContours(p, cacheId = null) { return buildContourItems(contourRaw(p, cacheId), p); }
function fillContourLayer(ly, p, g) {
  ly.items = [];
  for (const it of g.items) { const ni = addItem(ly, it); if (it.major) ni.major = true; }
  ly.contour = { ...p, sig: contourSig(p) };
  ly.color = p.cMinor;
}
export async function makeContours(editLayerId) {
  const edit = editLayerId ? getLayer(editLayerId) : null;
  const p0 = { ...CT_DEFAULT, ...(edit?.contour || {}) };
  if (!edit && !S.project.dtms.length && !S.project.layers.length) { toast('Buat / impor DTM atau data titik & string terlebih dulu', 'warn'); return; }
  const dOpts = S.project.dtms.filter(d => !d.solid).map(d => ({ value: 'dtm:' + d.id, label: 'DTM: ' + d.name }));
  const act0 = activeLayer();
  const act = act0 && !act0.contour ? act0 : S.project.layers.find(l => !l.contour);
  const srcOpts = [...dOpts, ...(S.project.layers.length ? [{ value: 'layers', label: 'Langsung dari layer titik & string (TIN dibuat otomatis)' }] : [])];
  // ---- pratinjau langsung ----
  let pvT = 0, pvRawKey = null;
  const pvParams = (v) => {
    if (!(v.iv > 0)) return null;
    const q = { ...p0, iv: v.iv, mj: v.mj > 0 ? v.mj : 0, base: 0, zMin: isFinite(v.zMin) ? v.zMin : null, zMax: isFinite(v.zMax) ? v.zMax : null, smooth: +v.smooth || 0, simp: v.simp > 0 ? v.simp : 0, minLen: v.minLen > 0 ? v.minLen : 0,
      cMinor: v.cMinor, cMajor: v.cMajor, wMajor: +v.wMajor, wMinor: +v.wMinor || 1, lbl: 0, bnd: edit && v.useBnd ? p0.bnd : null, bmode: v.bmode,
      maxEdge: v.meMode === 'auto' ? -1 : v.meMode === 'man' && v.maxEdge > 0 ? v.maxEdge : 0 };
    if (v.src === 'layers') { q.src = 'layers'; q.layerIds = (v.layers || []).map(Number); q.brk = v.brk; if (!q.layerIds.length) return null; } else { q.src = 'dtm'; q.dtmId = +String(v.src).split(':')[1]; }
    // batasi jumlah level agar pratinjau tetap ringan
    return q;
  };
  const runPv = (v) => {
    const box = document.querySelector('.modal .ct-pv');
    if (!v.preview) { ctPreview.items = null; if (edit && edit.__pvHidden) { edit.visible = true; delete edit.__pvHidden; emit('visual'); } emit('ct-preview'); if (box) box.textContent = 'Pratinjau dimatikan.'; return; }
    const q = pvParams(v); if (!q) { ctPreview.items = null; emit('ct-preview'); if (box) box.textContent = 'Lengkapi interval / layer sumber untuk melihat pratinjau.'; return; }
    try {
      const t0 = performance.now();
      const R = contourRaw(q, '__pv'); const g = buildContourItems(R, q);
      ctPreview.items = g.items; ctPreview.p = q;
      ctPreview.info = `${g.items.length.toLocaleString(NUM, PLAIN)} garis • ${g.levels} level • ${g.nMajor} mayor`;
      if (edit && edit.visible !== false) { edit.visible = false; edit.__pvHidden = true; emit('visual'); }
      emit('ct-preview');
      if (box) box.innerHTML = `<b>Pratinjau:</b> ${esc(ctPreview.info)} <span class="muted">(${Math.round(performance.now() - t0)} ms)</span>`;
    } catch (e) { ctPreview.items = null; emit('ct-preview'); if (box) box.textContent = 'Pratinjau: ' + e.message; }
  };
  const schedulePv = (v) => {
    clearTimeout(pvT);
    const q = v.iv > 0 ? pvParams(v) : null; const k = q ? rawKey(q) : null;
    const heavy = k !== pvRawKey; pvRawKey = k;   // interval / sumber berubah → hitung irisan TIN ulang (lebih berat)
    pvT = setTimeout(() => runPv(v), heavy ? 260 : 25);
  };
  const v = await form(edit ? `Ubah kontur — ${edit.name}` : 'Buat kontur', [
    { key: 'src', label: 'Sumber permukaan', type: 'select', value: p0.src === 'layers' ? 'layers' : (p0.dtmId ? 'dtm:' + p0.dtmId : srcOpts[0]?.value), options: srcOpts },
    { key: 'layers', label: 'Layer sumber', type: 'checklist', value: (p0.layerIds || [act?.id]).filter(Boolean).map(String), options: S.project.layers.filter(l => !l.contour).map(l => ({ value: String(l.id), label: `${l.name} (${l.items.reduce((a, i) => a + i.pts.length, 0).toLocaleString(NUM, PLAIN)} titik)` })), show: v => v.src === 'layers' },
    { key: 'brk', label: 'String garis sebagai breakline', type: 'checkbox', value: p0.brk !== false, show: v => v.src === 'layers' },
    { key: 'meMode', label: 'Batasi kontur ke area DTM (abaikan segitiga tepi yang terlalu panjang)', type: 'select', value: p0.maxEdge < 0 ? 'auto' : p0.maxEdge > 0 ? 'man' : 'none', options: [{ value: 'auto', label: 'Otomatis (disarankan) — kontur tidak keluar dari area data' }, { value: 'man', label: 'Panjang sisi maksimum ditentukan sendiri' }, { value: 'none', label: 'Tanpa batas (semua segitiga)' }] },
    { key: 'maxEdge', label: 'Panjang sisi segitiga maksimum (m)', type: 'number', value: p0.maxEdge > 0 ? p0.maxEdge : '', step: 'any', show: v => v.meMode === 'man', hint: 'Segitiga dengan sisi lebih panjang (jembatan ke titik jauh / area kosong) tidak dibuat kontur' },
    { key: 'h1', type: 'html', html: '<h4 class="fsec">Interval</h4>' },
    { key: 'iv', label: 'Interval kontur minor (m)', type: 'number', value: p0.iv, step: 'any' },
    { key: 'mj', label: 'Kontur mayor setiap (m), 0 = tanpa mayor', type: 'number', value: p0.mj, step: 'any' },
    { key: 'zMin', label: 'Elevasi awal (kosong = otomatis)', type: 'number', value: isFinite(p0.zMin) && p0.zMin !== null ? p0.zMin : '', step: 'any' },
    { key: 'zMax', label: 'Elevasi akhir (kosong = otomatis)', type: 'number', value: isFinite(p0.zMax) && p0.zMax !== null ? p0.zMax : '', step: 'any' },
    { key: 'h2', type: 'html', html: '<h4 class="fsec">Bentuk garis</h4>' },
    { key: 'smooth', label: 'Tingkat penghalusan (0 = sesuai TIN)', type: 'range', min: 0, max: 5, step: 0.05, value: p0.smooth, fmt: (x) => smLabel(x) },
    { key: 'simp', label: 'Sederhanakan — toleransi (m), 0 = tidak', type: 'number', value: p0.simp, step: 'any', hint: 'Membuang vertex yang tidak perlu tanpa mengubah bentuk lebih dari toleransi' },
    { key: 'minLen', label: 'Buang kontur lebih pendek dari (m)', type: 'number', value: p0.minLen, step: 'any', hint: 'Menghilangkan lingkaran kecil / noise' },
    { key: 'useBnd', label: 'Batasi dengan polygon — pilih di layar setelah OK', type: 'checkbox', value: !!(p0.bnd && p0.bnd.length) },
    { key: 'bmode', label: 'Bagian yang disimpan', type: 'select', value: p0.bmode, options: [{ value: 'inside', label: 'Di dalam batas' }, { value: 'outside', label: 'Di luar batas' }], show: v => v.useBnd },
    { key: 'h3', type: 'html', html: '<h4 class="fsec">Tampilan & string</h4>' },
    { key: 'cMinor', label: 'Warna kontur minor', type: 'color', value: p0.cMinor },
    { key: 'cMajor', label: 'Warna kontur mayor', type: 'color', value: p0.cMajor },
    { key: 'wMinor', label: 'Tebal kontur minor', type: 'range', min: 0.5, max: 6, step: 0.1, value: p0.wMinor ?? 1, fmt: (x) => x.toFixed(1) + ' px' },
    { key: 'wMajor', label: 'Tebal kontur mayor', type: 'range', min: 0.5, max: 8, step: 0.1, value: p0.wMajor, fmt: (x) => x.toFixed(1) + ' px' },
    { key: 'lbl', label: 'Jarak label elevasi sepanjang kontur (m), 0 = tanpa label', type: 'number', value: p0.lbl, step: 'any' },
    { key: 'lblMajor', label: 'Tampilkan label kontur mayor', type: 'checkbox', value: p0.lblMajor !== false },
    { key: 'lblMinor', label: 'Tampilkan label kontur minor', type: 'checkbox', value: p0.lblMinor },
    { key: 'dec', label: 'Desimal label', type: 'select', value: String(p0.dec), options: ['0', '1', '2'].map(x => ({ value: x, label: x })) },
    { key: 'snMode', label: 'Nomor string', type: 'select', value: p0.snMode, options: [{ value: 'mm', label: 'Minor & mayor (nomor di bawah)' }, { value: 'z', label: 'Nomor string = elevasi (dibulatkan)' }] },
    { key: 'snMinor', label: 'Nomor string kontur minor', type: 'number', value: p0.snMinor, show: v => v.snMode === 'mm' },
    { key: 'snMajor', label: 'Nomor string kontur mayor', type: 'number', value: p0.snMajor, show: v => v.snMode === 'mm' },
    { key: 'name', label: 'Nama layer hasil', value: edit ? edit.name : '' },
    { key: 'auto', label: 'Perbarui kontur otomatis bila DTM / data sumber berubah (edit manual pada garis kontur akan tertimpa)', type: 'checkbox', value: p0.auto },
    { key: 'preview', label: 'Pratinjau langsung di peta (setiap perubahan terlihat seketika)', type: 'checkbox', value: S.settings.ctPreview !== false },
    { key: 'pvinfo', type: 'html', html: '<div class="muted ct-pv" style="font-size:12px"></div>' }
  ], { okText: edit ? 'Perbarui kontur' : 'Buat kontur', wide: true, onChange: (vals) => schedulePv(vals) });
  // ---- akhir dialog: bersihkan pratinjau ----
  clearTimeout(pvT); ctCache.delete('__pv'); ctPreview.items = null; ctPreview.info = '';
  if (edit && edit.__pvHidden) { edit.visible = true; delete edit.__pvHidden; emit('visual'); } else emit('ct-preview');
  if (!v) return;
  S.settings.ctPreview = !!v.preview;
  if (!(v.iv > 0)) { toast('Interval harus lebih dari 0', 'warn'); return; }
  const p = { iv: v.iv, mj: v.mj > 0 ? v.mj : 0, base: 0, zMin: isFinite(v.zMin) ? v.zMin : null, zMax: isFinite(v.zMax) ? v.zMax : null,
    smooth: +v.smooth, simp: v.simp > 0 ? v.simp : 0, minLen: v.minLen > 0 ? v.minLen : 0, snMode: v.snMode, snMinor: v.snMinor | 0 || 1, snMajor: v.snMajor | 0 || 2,
    cMinor: v.cMinor, cMajor: v.cMajor, wMajor: +v.wMajor, wMinor: +v.wMinor || 1, lbl: v.lbl > 0 ? v.lbl : 0, lblMajor: v.lblMajor, lblMinor: v.lblMinor, dec: +v.dec, auto: v.auto, bmode: v.bmode, bnd: null,
    maxEdge: v.meMode === 'auto' ? -1 : v.meMode === 'man' && v.maxEdge > 0 ? v.maxEdge : 0 };
  if (v.src === 'layers') { p.src = 'layers'; p.layerIds = v.layers.map(Number); p.brk = v.brk; if (!p.layerIds.length) { toast('Pilih minimal satu layer sumber', 'warn'); return; } }
  else { p.src = 'dtm'; p.dtmId = +String(v.src).split(':')[1]; }
  if (v.useBnd) {
    if (edit && p0.bnd && p0.bnd.length) {
      const keep = await message('Batas kontur', 'Gunakan polygon batas yang sama seperti sebelumnya?', { buttons: [{ label: 'Pilih ulang', value: false }, { label: 'Pakai yang sama', primary: true, value: true }] });
      if (keep) p.bnd = p0.bnd;
    }
    if (!p.bnd) {
      const picked = await T.pickStrings({ title: 'Pilih polygon batas kontur', filter: it => it.type === 'line' && it.closed && it.pts.length > 2 });
      if (picked === null) { toast('Pembuatan kontur dibatalkan'); return; }
      p.bnd = picked.map(x => x.item.pts.map(q => [q[0], q[1]]));
    }
  }
  try {
    toast('Membuat kontur…'); await new Promise(r => setTimeout(r, 30));
    const t0 = performance.now();
    const R = contourRaw(p, edit ? edit.id : null);
    const g = buildContourItems(R, p);
    if (!g.items.length) { toast('Tidak ada kontur pada rentang / interval ini', 'warn'); return; }
    checkpoint();
    let ly = edit;
    const name = v.name || (edit ? edit.name : `Kontur ${g.srcName} ${v.iv} m`);
    if (!ly) ly = addLayer(name); else ly.name = name;
    fillContourLayer(ly, p, g);
    R.key = rawKey(ly.contour); ctCache.set(ly.id, R);
    S.activeLayerId = ly.id;
    emit('changed');
    const nPts = g.items.reduce((a, i) => a + i.pts.length, 0);
    toast(`${g.items.length.toLocaleString(NUM, PLAIN)} garis kontur (${g.levels} level, ${g.nMajor} mayor) dibuat dalam ${((performance.now() - t0) / 1000).toFixed(1)} dtk${g.removed ? ` — ${g.removed.toLocaleString(NUM, PLAIN)} segitiga tepi > ${fmt(g.thr, 1)} m diabaikan` : ''}`, 'ok');
    emit('log', `Kontur: ${g.items.length} garis, ${nPts.toLocaleString(NUM, PLAIN)} titik, interval ${p.iv} m, mayor ${p.mj || '-'} m — layer "${ly.name}"`);
  } catch (e) { toast(e.message, 'error'); }
}
// GAYA & LABEL KONTUR — real time: penghalusan, tebal garis, warna, label mayor / minor (tanpa menghitung ulang TIN)
export async function contourStyle(layerId = null) {
  const ly = layerId ? getLayer(layerId) : activeLayer();
  if (!ly || !ly.contour) { toast('Pilih layer kontur dulu (klik layer kontur di panel Layer)', 'warn'); return false; }
  const p0 = { ...CT_DEFAULT, maxEdge: 0, ...ly.contour };
  const before = { items: ly.items, contour: ly.contour, color: ly.color };
  let R;
  try { R = contourRaw(p0, ly.id); } catch (e) { toast(e.message, 'error'); return false; }
  let last = null, timer = 0, applied = null;
  const params = (v) => ({ ...p0, smooth: +v.smooth || 0, simp: v.simp > 0 ? v.simp : 0, minLen: v.minLen > 0 ? v.minLen : 0, wMinor: +v.wMinor || 1, wMajor: +v.wMajor || 2,
    cMinor: v.cMinor, cMajor: v.cMajor, lbl: v.lbl > 0 ? v.lbl : 0, lblMajor: !!v.lblMajor, lblMinor: !!v.lblMinor, dec: +v.dec || 0 });
  const apply = (v) => {
    const p = params(v); const k = JSON.stringify(p); if (k === last) return; last = k;
    const g = buildContourItems(R, p);
    fillContourLayer(ly, p, g); applied = p;
    emit('visual');
    const st = document.querySelector('.modal .ct-info'); if (st) st.textContent = `${g.items.length.toLocaleString(NUM, PLAIN)} garis • ${g.items.reduce((a, i) => a + i.pts.length, 0).toLocaleString(NUM, PLAIN)} titik`;
  };
  const v = await form(`Gaya & label kontur — ${ly.name}`, [
    { key: 'h', type: 'html', html: '<div class="muted" style="font-size:12px">Perubahan langsung terlihat di jendela peta. <b class="ct-info"></b></div>' },
    { key: 'smooth', label: 'Tingkat penghalusan', type: 'range', min: 0, max: 5, step: 0.05, value: +p0.smooth || 0, fmt: (x) => smLabel(x) },
    { key: 'simp', label: 'Sederhanakan — toleransi (m), 0 = tidak', type: 'number', value: p0.simp, step: 'any' },
    { key: 'minLen', label: 'Buang kontur lebih pendek dari (m)', type: 'number', value: p0.minLen, step: 'any' },
    { key: 'wMinor', label: 'Tebal kontur minor', type: 'range', min: 0.5, max: 6, step: 0.1, value: p0.wMinor ?? 1, fmt: (x) => x.toFixed(1) + ' px' },
    { key: 'wMajor', label: 'Tebal kontur mayor', type: 'range', min: 0.5, max: 8, step: 0.1, value: p0.wMajor ?? 2, fmt: (x) => x.toFixed(1) + ' px' },
    { key: 'cMinor', label: 'Warna kontur minor', type: 'color', value: p0.cMinor },
    { key: 'cMajor', label: 'Warna kontur mayor', type: 'color', value: p0.cMajor },
    { key: 'lblMajor', label: 'Tampilkan label kontur mayor', type: 'checkbox', value: p0.lblMajor !== false },
    { key: 'lblMinor', label: 'Tampilkan label kontur minor', type: 'checkbox', value: !!p0.lblMinor },
    { key: 'lbl', label: 'Jarak antar label sepanjang garis (m)', type: 'number', value: p0.lbl || 100, step: 'any' },
    { key: 'dec', label: 'Desimal label', type: 'select', value: String(p0.dec || 0), options: ['0', '1', '2'].map(x => ({ value: x, label: x })) },
  ], { okText: 'Simpan', wide: true, onChange: (vals) => { clearTimeout(timer); timer = setTimeout(() => apply(vals), R.raw.length > 4000 ? 160 : 40); } });
  clearTimeout(timer);
  if (!v) { ly.items = before.items; ly.contour = before.contour; ly.color = before.color; emit('changed'); return false; }
  apply(v); const fin = { items: ly.items, contour: ly.contour, color: ly.color };
  ly.items = before.items; ly.contour = before.contour; ly.color = before.color; checkpoint();
  ly.items = fin.items; ly.contour = fin.contour; ly.color = fin.color;
  emit('changed'); toast(`Gaya kontur "${ly.name}" disimpan`, 'ok');
  return true;
}
export function toggleContourLabels(layerId, which) {
  const ly = getLayer(layerId); if (!ly || !ly.contour) return;
  const p = { ...ly.contour }; const k = which === 'major' ? 'lblMajor' : 'lblMinor';
  p[k] = which === 'major' ? p.lblMajor === false : !p.lblMinor;
  if (!(p.lbl > 0)) p.lbl = 100;
  try { const g = buildContourItems(contourRaw(p, ly.id), p); checkpoint(); fillContourLayer(ly, p, g); emit('changed'); toast(`Label kontur ${which === 'major' ? 'mayor' : 'minor'} ${p[k] ? 'ditampilkan' : 'disembunyikan'}`, 'ok'); }
  catch (e) { toast(e.message, 'error'); }
}
// perbarui layer kontur yang sumbernya berubah (dipanggil setelah DTM diperbarui / data diedit)
export function refreshContours(force = false, onlyId = null) {
  let n = 0;
  for (const ly of S.project.layers) {
    const p = ly.contour; if (!p || (onlyId && ly.id !== onlyId)) continue;
    if (!force && !p.auto) continue;
    const sig = contourSig(p);
    if (!force && sig === p.sig) continue;
    try { const g = generateContours(p, ly.id); fillContourLayer(ly, p, g); n++; }
    catch (e) { if (force) toast(`Kontur "${ly.name}": ${e.message}`, 'error'); else p.sig = sig; }
  }
  return n;
}
export function updateContourLayer(id) {
  checkpoint();
  const n = refreshContours(true, id);
  if (n) { emit('changed'); toast('Kontur diperbarui dari permukaan sumber', 'ok'); }
}

// ================= VOLUME (EKSAK, METODE SEGITIGA TIN) =================
export function boundaryChoices() {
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
export function resolveBoundaries(key) {
  if (!key) return null;
  if (key === 'sel') return selItems().filter(x => x.item.type === 'line' && x.item.closed).map((x, k) => ({ name: `${x.layer.name} / str ${x.item.sn} seg ${x.layer.items.indexOf(x.item) + 1}`, pts: x.item.pts }));
  const [, l, sn] = key.split(':'); const ly = getLayer(+l);
  return ly.items.filter(it => it.type === 'line' && it.closed && it.sn === +sn).map((it, k) => ({ name: `${ly.name} / str ${sn} seg ${k + 1}`, pts: it.pts }));
}
export async function volume(stockpile = false, preset = null) {
  if (!S.project.dtms.length) { toast('Butuh minimal 1 DTM', 'warn'); return; }
  const bopts = boundaryChoices();
  const selKey = bopts.find(o => o.value === 'sel') ? 'sel' : '';
  if (stockpile && bopts.length < 2) { toast('Volume stockpile butuh string batas kaki yang tertutup', 'warn'); return; }
  const fields = stockpile ? [
    { key: 'top', label: 'DTM permukaan stockpile', type: 'select', options: dtmOptions() },
    { key: 'bnd', label: 'Batas kaki stockpile (string tertutup)', type: 'select', value: selKey || bopts[1].value, options: bopts.slice(1) },
    { key: 'drape', label: 'Ambil elevasi batas dari DTM (drape) — disarankan', type: 'checkbox', value: true },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' },
    { key: 'dec', label: 'Desimal hasil', type: 'number', value: S.settings.prec.vol ?? 3, min: 0, max: 6 },
    ...cfOutFields(), surpacBtnField()
  ] : [
    { key: 'top', label: 'Permukaan 1 (atas / terbaru, mis. topo aktual)', type: 'select', options: dtmOptions() },
    { key: 'mode', label: 'Dibandingkan dengan', type: 'select', value: S.project.dtms.length > 1 ? 'dtm' : 'elev', options: [{ value: 'dtm', label: 'DTM lain' }, { value: 'elev', label: 'Bidang elevasi datar' }] },
    { key: 'base', label: 'Permukaan 2 (acuan, mis. desain / topo awal)', type: 'select', value: S.project.dtms[1] ? String(S.project.dtms[1].id) : undefined, options: dtmOptions(), show: v => v.mode === 'dtm' },
    { key: 'elev', label: 'Elevasi acuan (m)', type: 'number', value: 0, step: 'any', show: v => v.mode === 'elev' },
    { key: 'bnd', label: 'Batas perhitungan', type: 'select', value: selKey, options: bopts, hint: 'Batas tertutup boleh cekung (non-convex). Setiap segmen batas dilaporkan terpisah.' },
    { key: 'dens', label: 'Densitas / SG (ton/m³), 0 = abaikan', type: 'number', value: 0, step: 'any' },
    { key: 'dec', label: 'Desimal hasil (tampilan & laporan; hitungan internal tanpa pembulatan)', type: 'number', value: S.settings.prec.vol ?? 3, min: 0, max: 6 },
    ...cfOutFields(), surpacBtnField()
  ];
  const v = preset || await form(stockpile ? 'Volume stockpile (eksak)' : 'Volume cut / fill antar permukaan (eksak)', fields, { okText: 'Hitung', wide: true });
  if (!v) return;
  const dec = Math.max(0, Math.min(6, Math.round(isFinite(v.dec) ? v.dec : 3)));
  S.settings.prec.vol = dec;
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
      const results = []; let pieces = null;
      for (const b of bnds) {
        let bp = b.pts.map(p => [p[0], p[1], +p[2] || 0]);
        if (v.drape) bp = bp.map(p => { const z = idx.zAt(p[0], p[1]); return z == null ? p : [p[0], p[1], z]; });
        const tin = buildTIN(bp, { boundary: bp });
        const r = volumeExact(topD, tin, [{ name: b.name, pts: bp }], { collect: true });
        results.push({ name: b.name, ...r.total });
        if (!pieces) pieces = r.pieces; else { for (const t of r.pieces.cut) pieces.cut.push(t); for (const t of r.pieces.fill) pieces.fill.push(t); }
      }
      base = 'Bidang dasar dari batas' + (v.drape ? ' (Z dari DTM)' : ' (Z string)');
      const tot = results.reduce((a, r) => { for (const k of ['cut', 'fill', 'net', 'area']) a[k] += r[k]; a.maxCut = Math.max(a.maxCut, r.maxCut); return a; }, { cut: 0, fill: 0, net: 0, area: 0, maxCut: 0 });
      const vr = { title: 'Volume stockpile', stockpile: true, top: topD.name, base, boundary: bnds.map(b => b.name).join(', '), tot, parts: results, dens: v.dens, dec, ms: performance.now() - t0, pieces };
      cfAutoOutputs(vr, v);
      return preset ? vr : showVolume(vr);
    } else {
      if (v.mode === 'dtm') { const bd = getDTM(+v.base); if (!bd) throw new Error('Pilih DTM acuan'); if (bd === topD) throw new Error('Permukaan 1 dan 2 tidak boleh sama'); base = bd; baseName = bd.name; }
      else { base = +v.elev; baseName = `Bidang elevasi ${fmt(base, 3)} m`; }
      const r = volumeExact(topD, base, bnds, { collect: true });
      const vr = { title: 'Volume cut / fill', stockpile: false, top: topD.name, base: baseName, boundary: bnds ? bnds.map(b => b.name).join(', ') : 'seluruh area tumpang tindih', tot: r.total, parts: r.parts, dens: v.dens, dec, ms: performance.now() - t0, pieces: r.pieces };
      cfAutoOutputs(vr, v);
      return preset ? vr : showVolume(vr);
    }
  } catch (e) { toast(e.message, 'error'); }
}
// ================= PLOT PETA KE PDF =================
const PLOT_TPL_KEY = 'mg-plot-templates';
export function plotTemplates() { try { return JSON.parse(localStorage.getItem(PLOT_TPL_KEY) || '{}'); } catch { return {}; } }
function plotData(o) {
  const dashOf = (line) => ({ dash: '2 1.2', dot: '0.4 1', dashdot: '2 1 0.4 1' })[line] || '';
  const layers = S.project.layers.filter(l => l.visible).map(l => ({ name: l.name, color: l.color, items: l.items.filter(i => !i.hidden).map(i => { let st = null; try { st = effStyle(l, i); } catch { } if (st && st.visible === false) return null; return { type: i.type, closed: i.closed, pts: i.pts, color: st?.color || l.color, width: st?.width || 1, dash: dashOf(st?.line) }; }).filter(Boolean) }));
  const legend = [];
  {
    // per layer: ikut style project / style layer sendiri / warna layer polos
    const stName = (st) => st.name || `String ${st.from}${st.to !== st.from ? '–' + st.to : ''}`;
    const projUsed = new Set(), rest = [];
    S.project.layers.filter(l => l.visible).forEach((Ly, k) => {
      const l = layers.find(x => x.name === Ly.name) || { items: [] }; const list = styleListOf(Ly);
      if (!usesStyle(Ly) || !list.length) { if (l.items.length) rest.push({ color: Ly.color, label: Ly.name, kind: l.items.every(i => i.type === 'points') ? 'point' : 'line' }); return; }
      const used = new Set(l.items.map(it => it.color));
      if (layerStyleSrc(Ly) === 'project') used.forEach(c => projUsed.add(c));
      else for (const st of list) if (st.visible !== false && used.has(st.color)) rest.push({ color: st.color, label: `${stName(st)} (${Ly.name})`, dash: dashOf(st.line) });
    });
    for (const st of S.project.styles) if (st.visible !== false && projUsed.has(st.color)) legend.push({ color: st.color, label: stName(st), dash: dashOf(st.line) });
    legend.push(...rest);
  }
  const crs = S.project.crs?.zone ? `WGS 84 / UTM zona ${S.project.crs.zone}${S.project.crs.south ? 'S' : 'N'} (EPSG:${(S.project.crs.south ? 32700 : 32600) + S.project.crs.zone})` : 'Koordinat proyek (m)';
  return { layers, legend, crs, dtms: S.project.dtms.filter(d => d.visible).map(d => ({ name: d.name, pts: d.pts, tris: d.tris, color: '#94a3b8' })) };
}
export async function plotMap(ctx = {}) {
  let o = { ...PL.PLOT_DEFAULTS, title: S.project.name || 'Peta Situasi', ...(S.settings.plot || {}) };
  const ext = extent(true);
  if (!ext) { toast('Tidak ada data yang tampil untuk diplot', 'warn'); return null; }
  let center = ctx.center ? ctx.center.slice(0, 2) : [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2];
  const settings = async () => {
    const tpls = plotTemplates();
    const v = ctx.preset || await form('Plot peta ke PDF', [
      { key: 'tpl', label: 'Template tata letak', type: 'select', value: '', options: [{ value: '', label: '— pengaturan saat ini —' }, ...Object.keys(tpls).map(k => ({ value: 'T:' + k, label: 'Template: ' + k })), { value: 'qpt', label: 'Impor template QGIS (.qpt)… (sebagian: ukuran kertas, judul, label, skala)' }] },
      { key: 'paper', label: 'Kertas', type: 'select', value: o.paper, options: Object.keys(PL.PAPERS).map(k => ({ value: k, label: `${k} (${PL.PAPERS[k][0]} × ${PL.PAPERS[k][1]} mm)` })) },
      { key: 'orient', label: 'Orientasi', type: 'select', value: o.orient, options: [{ value: 'landscape', label: 'Lanskap' }, { value: 'portrait', label: 'Potret' }] },
      { key: 'scale', label: 'Skala 1 :', type: 'number', value: o.scale },
      { key: 'where', label: 'Pusat peta', type: 'select', value: ctx.center ? 'view' : 'ext', options: [{ value: 'view', label: 'Tengah tampilan saat ini' }, { value: 'ext', label: 'Tengah seluruh data yang tampil' }] },
      { key: 'fit', label: 'Hitung skala agar semua data muat', type: 'checkbox', value: false },
      { key: 'margin', label: 'Margin (mm)', type: 'number', value: o.margin },
      { key: 'panel', label: 'Panel judul & legenda', type: 'select', value: o.panel, options: [{ value: 'right', label: 'Di kanan' }, { value: 'bottom', label: 'Di bawah' }, { value: 'none', label: 'Tanpa panel (peta penuh)' }] },
      { key: 'title', label: 'Judul', value: o.title }, { key: 'subtitle', label: 'Sub judul', value: o.subtitle },
      { key: 'company', label: 'Perusahaan / instansi', value: o.company }, { key: 'author', label: 'Dibuat oleh', value: o.author },
      { key: 'note', label: 'Catatan / anotasi (baris baru = baris baru)', type: 'textarea', value: o.note },
      { key: 'gridIv', label: 'Interval grid koordinat (m, 0 = otomatis)', type: 'number', value: o.gridIv, step: 'any' },
      { key: 'gridLines', label: 'Grid berupa garis (mati = tanda silang)', type: 'checkbox', value: o.gridLines },
      { key: 'gridLabels', label: 'Label koordinat grid di tepi bingkai', type: 'checkbox', value: o.gridLabels },
      { key: 'legend', label: 'Legenda otomatis (layer / style yang tampil)', type: 'checkbox', value: o.legend },
      { key: 'legendManual', label: 'Legenda manual (per baris: #rrggbb; keterangan)', type: 'textarea', value: o.legendManual },
      { key: 'scaleBar', label: 'Skala batang', type: 'checkbox', value: o.scaleBar }, { key: 'north', label: 'Panah utara', type: 'checkbox', value: o.north },
      { key: 'coordInfo', label: 'Informasi koordinat / sistem proyeksi', type: 'checkbox', value: o.coordInfo },
      { key: 'dtmWire', label: 'Tampilkan jaring DTM tipis', type: 'checkbox', value: o.dtmWire },
      { key: 'lineScale', label: 'Faktor tebal garis', type: 'number', value: o.lineScale, step: 'any' }, { key: 'fontScale', label: 'Faktor ukuran teks', type: 'number', value: o.fontScale, step: 'any' }
    ], { okText: 'Pratinjau', wide: true });
    if (!v) return false;
    if (v.tpl && v.tpl.startsWith('T:')) { o = { ...o, ...tpls[v.tpl.slice(2)] }; S.settings.plot = { ...o }; return 'again'; }
    if (v.tpl === 'qpt') {
      const f = await openText([{ name: 'Template tata letak QGIS', extensions: ['qpt', 'xml'] }], false, 'Impor template QGIS');
      if (f && f[0]) { const q = PL.parseQPT(f[0].text); o = { ...o, ...q }; S.settings.plot = { ...o }; toast(`Template QGIS dibaca (sebagian): ${Object.keys(q).join(', ') || 'tidak ada elemen yang dikenali'}`, Object.keys(q).length ? 'ok' : 'warn'); }
      return 'again';
    }
    const { tpl, where, fit, ...rest } = v;
    o = { ...o, ...rest, scale: v.scale > 0 ? Math.round(v.scale) : o.scale, margin: v.margin >= 0 ? v.margin : 10 };
    center = where === 'view' && ctx.center ? ctx.center.slice(0, 2) : [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2];
    if (fit) { const g = PL.pageGeom({ ...o, scale: 1000 }, center); const need = Math.max((ext[2] - ext[0]) / (g.map.w / 1000), (ext[3] - ext[1]) / (g.map.h / 1000)) * 1.05; o.scale = [100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000].find(s => s >= need) || Math.ceil(need / 1000) * 1000; center = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2]; }
    S.settings.plot = { ...o };
    return true;
  };
  for (;;) { const r = await settings(); if (r === false) return null; if (r === true) break; }
  const build = () => { const d = plotData(o); return PL.plotSVG(d.layers, o, center, { legend: d.legend, crs: d.crs, dtms: d.dtms, date: new Date().toLocaleDateString(dateLoc(), { day: '2-digit', month: 'long', year: 'numeric' }) }); };
  let res = build();
  if (ctx.out) { const p = await savePlotPDF(res.svg, o, ctx.out); return { ...res, path: p, o }; }
  for (;;) {
    const body = document.createElement('div'); body.className = 'plotprev'; body.innerHTML = res.svg;
    const svgEl = body.querySelector('svg'); svgEl.removeAttribute('width'); svgEl.removeAttribute('height'); svgEl.style.width = '100%'; svgEl.style.height = 'auto';
    const act = await message(`Pratinjau plot — ${o.paper} ${trS(o.orient === 'landscape' ? 'lanskap' : 'potret')}, skala 1:${o.scale.toLocaleString(NUM, PLAIN)}`, '', { body, xwide: true, buttons: [{ label: 'Pengaturan…', value: 'set' }, { label: 'Simpan sebagai template…', value: 'tpl' }, { label: 'Ekspor PDF', primary: true, value: 'pdf' }, { label: 'Tutup', value: null }] });
    if (act === 'set') { for (;;) { const r = await settings(); if (r === false) break; if (r === true) { res = build(); break; } } continue; }
    if (act === 'tpl') { const v = await form('Simpan template tata letak', [{ key: 'n', label: 'Nama template', value: o.title }]); if (v && v.n) { const t = plotTemplates(); const { title: _t, ...keep } = o; t[v.n] = { ...keep, title: o.title }; localStorage.setItem(PLOT_TPL_KEY, JSON.stringify(t)); toast(`Template "${v.n}" disimpan — bisa dipakai ulang di proyek lain`, 'ok'); } continue; }
    if (act === 'pdf') { await savePlotPDF(res.svg, o); continue; }
    return res;
  }
}
async function savePlotPDF(svg, o, outPath = null) {
  if (!api?.htmlToPdf) { toast('Ekspor PDF hanya di aplikasi desktop', 'warn'); return null; }
  const p = outPath || await api.saveFile({ defaultPath: safeName(o.title || 'peta') + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], pickOnly: true, title: 'Simpan plot PDF' });
  if (!p) return null;
  const r = await api.htmlToPdf(trHtml(PL.plotHTML(svg, o)), p, { cssPage: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  if (!r.ok) { toast('Gagal membuat PDF: ' + r.error, 'error'); return null; }
  toast(`Plot PDF ${o.paper} skala 1:${o.scale.toLocaleString(NUM, PLAIN)} disimpan: ${String(p).split(/[\\/]/).pop()}`, 'ok');
  return p;
}

// ================= PENAMPANG BANYAK DARI GARIS =================
// state untuk sinkronisasi dengan peta (dibaca overlay di app.js)
export const xsState = { lines: [], letters: [], cursor: null, pins: [] };
export async function crossSections(preset = null) {
  let lines; const lineItems = new Set();
  const pre = selItems().filter(x => x.item.type === 'line' && x.item.pts.length > 1);
  if (preset?.lines) lines = preset.lines;
  else {
    const list = pre.length ? pre : await T.pickStrings({ title: 'Penampang — pilih garis (urutan klik = urutan penampang)', filter: it => it.type === 'line' && it.pts.length > 1, objects: false, hint: 'klik garis satu per satu sesuai urutan yang diinginkan' });
    if (!list || !list.length) return null;
    list.forEach(x => lineItems.add(x.item));
    lines = list.map((x, i) => ({ name: `S${i + 1} (str ${x.item.sn})`, pts: x.item.pts.map(p => [p[0], p[1]]) }));
  }
  const dtmsAll = S.project.dtms;
  if (!dtmsAll.length && !S.project.layers.length) { toast('Butuh DTM atau string untuk penampang', 'warn'); return null; }
  let o = { ...XS.XS_DEFAULTS, ...(S.settings.xsec || {}) };
  o.styles = { ...(o.styles || {}) }; o.colors = { ...(o.colors || {}) };
  let picked = (preset?.picked || []).slice();   // string pilihan satu per satu dari peta [{ layer, item }]
  const pickSettings = async () => {
    const strOpts = [{ value: 'layers', label: 'Semua string di layer yang dicentang' }, { value: 'pick', label: 'Hanya string yang dipilih di peta' }, { value: 'both', label: 'Layer dicentang + string pilihan peta' }];
    const v = preset?.settings || await form(`Penampang — ${lines.length} garis (urutan sesuai pilihan)`, [
      { key: 'p', type: 'html', html: `<p class="muted">Urutan: ${lines.map(l => esc(l.name)).join(' → ')}</p>` },
      { key: 'h1', type: 'html', html: '<h4 class="fsec">Permukaan (DTM)</h4>' },
      { key: 'dtms', label: 'DTM yang diprofilkan & diplot', type: 'checklist', value: (o.dtms || dtmsAll.filter(d => d.visible).map(d => String(d.id))).filter(id => dtmsAll.some(d => String(d.id) === id)), options: dtmOptions() },
      ...dtmsAll.flatMap((d, i) => [
        { key: 'c' + d.id, label: `Warna profil ${d.name}`, type: 'color', value: o.colors[d.id] || XS.XS_COLORS[i % 6], show: x => (x.dtms || []).includes(String(d.id)) },
        { key: 's' + d.id, label: `Gaya garis ${d.name}`, type: 'select', value: o.styles[d.id] || o.lineStyle || 'solid', options: LINE_TYPES.filter(t => t.value !== 'none'), show: x => (x.dtms || []).includes(String(d.id)) }
      ]),
      { key: 'h2', type: 'html', html: '<h4 class="fsec">String yang dipotong penampang</h4>' },
      { key: 'strMode', label: 'Sumber string', type: 'select', value: o.strMode || 'layers', options: strOpts },
      { key: 'layers', label: 'Layer (titik potong ditandai)', type: 'checklist', value: (o.layers || []).filter(id => S.project.layers.some(l => String(l.id) === id)), options: S.project.layers.filter(l => l.visible).map(l => ({ value: String(l.id), label: l.name })), show: x => x.strMode !== 'pick' },
      { key: 'strFilter', label: 'Nomor string (mis. 1,3,5-9; kosong = semua)', value: o.strFilter || '', show: x => x.strMode !== 'pick' },
      { key: 'rePick', label: picked.length ? `Pilih ulang string di peta (saat ini ${picked.length})` : 'Pilih string di peta setelah OK', type: 'checkbox', value: !picked.length, show: x => x.strMode !== 'layers' },
      { key: 'hitZ', label: 'Tulis elevasi di titik potong', type: 'checkbox', value: o.hitZ !== false },
      { key: 'h3', type: 'html', html: '<h4 class="fsec">Rentang elevasi</h4>' },
      { key: 'zRange', label: 'Rentang elevasi', type: 'select', value: o.zRange || 'auto', options: [{ value: 'auto', label: 'Otomatis per penampang' }, { value: 'same', label: 'Otomatis, sama untuk semua penampang' }, { value: 'manual', label: 'Tetap (atur min / maks)' }] },
      { key: 'zMin', label: 'Elevasi minimum (m)', type: 'number', value: o.zMin, step: 'any', show: x => x.zRange === 'manual' },
      { key: 'zMax', label: 'Elevasi maksimum (m)', type: 'number', value: o.zMax, step: 'any', show: x => x.zRange === 'manual' },
      { key: 'zPad', label: 'Ruang tambahan atas / bawah (m)', type: 'number', value: o.zPad || 0, step: 'any', show: x => x.zRange !== 'manual' },
      { key: 'zStep', label: 'Interval grid elevasi (m, 0 = otomatis)', type: 'number', value: o.zStep, step: 'any' },
      { key: 'h4', type: 'html', html: '<h4 class="fsec">Skala & tata letak</h4>' },
      { key: 'vexag', label: 'Vertical exaggeration (×)', type: 'number', value: o.vexag, step: 'any' },
      { key: 'hscale', label: 'Skala horizontal plot (m peta per m penampang)', type: 'number', value: o.hscale, step: 'any' },
      { key: 'gap', label: 'Jarak antar penampang (m peta)', type: 'number', value: o.gap, step: 'any' },
      { key: 'layout', label: 'Tata letak', type: 'select', value: o.layout, options: [{ value: 'stack', label: 'Bertumpuk ke bawah' }, { value: 'row', label: 'Berjajar ke kanan' }, { value: 'grid', label: 'Grid (kolom)' }] },
      { key: 'cols', label: 'Jumlah kolom (grid)', type: 'number', value: o.cols, show: x => x.layout === 'grid' },
      { key: 'chStep', label: 'Interval grid chainage (m, 0 = otomatis)', type: 'number', value: o.chStep, step: 'any' },
      { key: 'h5', type: 'html', html: '<h4 class="fsec">Warna & label</h4>' },
      { key: 'lineWidth', label: 'Tebal garis profil (px)', type: 'number', value: o.lineWidth, step: 'any' },
      { key: 'frameColor', label: 'Warna bingkai penampang', type: 'color', value: o.frameColor },
      { key: 'gridColor', label: 'Warna grid', type: 'color', value: o.gridColor },
      { key: 'textColor', label: 'Warna teks', type: 'color', value: o.textColor },
      { key: 'hitLayerColor', label: 'Titik potong pakai warna layer', type: 'checkbox', value: !o.hitColor },
      { key: 'hitColor', label: 'Warna titik potong', type: 'color', value: o.hitColor || '#f59e0b', show: x => !x.hitLayerColor },
      { key: 'textSize', label: 'Ukuran label koordinat / elevasi / grid (px)', type: 'number', value: o.textSize },
      { key: 'titleSize', label: 'Ukuran judul & huruf arah penampang (px)', type: 'number', value: o.titleSize ?? 14 },
      { key: 'dirLabels', label: "Label arah penampang A – A', B – B', … (kiri / kanan)", type: 'checkbox', value: o.dirLabels !== false },
      { key: 'dirStart', label: 'Huruf awal', type: 'select', value: o.dirStart || 'A', options: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => ({ value: c, label: `${c} – ${c}'` })), show: x => x.dirLabels },
      { key: 'dirOnMap', label: 'Saat plot ke layer: tulis huruf arah & garis penampang di peta', type: 'checkbox', value: o.dirOnMap !== false, show: x => x.dirLabels },
      { key: 'showGrid', label: 'Tampilkan grid & label chainage / elevasi', type: 'checkbox', value: o.showGrid },
      { key: 'showEnds', label: 'Tampilkan koordinat X / Y dan Z di ujung penampang', type: 'checkbox', value: o.showEnds !== false },
      { key: 'endDec', label: 'Desimal label ujung', type: 'number', value: o.endDec ?? 3, show: x => x.showEnds },
      { key: 'showHits', label: 'Tampilkan titik potong string', type: 'checkbox', value: o.showHits },
      { key: 'showLabels', label: 'Tampilkan judul tiap penampang', type: 'checkbox', value: o.showLabels }
    ], { okText: 'Buat penampang', wide: true });
    if (!v) return false;
    const colors = { ...o.colors }, styles = { ...o.styles };
    for (const d of dtmsAll) { if (v['c' + d.id]) colors[d.id] = v['c' + d.id]; if (v['s' + d.id]) styles[d.id] = v['s' + d.id]; }
    o = { ...o, ...v, colors, styles, vexag: v.vexag > 0 ? v.vexag : 1, hscale: v.hscale > 0 ? v.hscale : 1, gap: v.gap >= 0 ? v.gap : 20 };
    if (v.hitLayerColor !== undefined) o.hitColor = v.hitLayerColor ? '' : (v.hitColor || '');
    if (o.zRange === 'manual' && !(+o.zMax > +o.zMin)) { toast('Elevasi maksimum harus lebih besar dari minimum — rentang otomatis dipakai', 'warn'); o.zRange = 'auto'; }
    for (const k of Object.keys(o)) if (/^[cs]\d+$/.test(k) || ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'rePick', 'hitLayerColor'].includes(k)) delete o[k];
    S.settings.xsec = { ...o };
    if ((o.strMode === 'pick' || o.strMode === 'both') && v.rePick && !preset?.settings) {
      const L = await T.pickStrings({ title: 'Penampang — pilih string yang dipotong', filter: it => it.type === 'line' && it.pts.length > 1 && !lineItems.has(it), objects: false, hint: 'klik string satu per satu (Shift = tambah)' });
      if (L) picked = L.filter(x => !lineItems.has(x.item));
    }
    return true;
  };
  if (!(await pickSettings())) return null;
  const compute = () => {
    const dsel = dtmsAll.filter(d => (o.dtms || []).includes(String(d.id)));
    const dt = dsel.map((d, i) => ({ d, index: new TinIndex(d), color: o.colors[d.id] || XS.XS_COLORS[i % 6], width: o.lineWidth, style: o.styles[d.id] || o.lineStyle }));
    const strs = []; const seen = new Set(); const okSn = XS.snFilter(o.strFilter);
    const add = (l, it) => { if (seen.has(it) || it.hidden || it.type !== 'line' || it.pts.length < 2) return; seen.add(it); strs.push({ pts: it.pts, closed: it.closed, color: l.color, label: `${l.name}/${it.sn}` }); };
    if (o.strMode !== 'pick') for (const l of S.project.layers) if ((o.layers || []).includes(String(l.id)) && l.visible) for (const it of l.items) if (okSn(it.sn)) add(l, it);
    if (o.strMode === 'pick' || o.strMode === 'both') for (const x of picked) if (x.layer && x.layer.items.includes(x.item)) add(x.layer, x.item);
    return XS.computeSections(lines, dt, strs, o);
  };
  let secs = compute();
  xsState.lines = lines.map(l => l.pts); xsState.letters = secs.map(s => s.letter || ''); xsState.cursor = null; xsState.pins = []; emit('xsec');
  if (preset?.noViewer) return { secs, o };
  return xsViewer(secs, o, lines, compute, pickSettings);
}
function xsDraw(cv, secs, o, hover) {
  const W = cv.clientWidth || 900, H = cv.clientHeight || 520, dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cs = getComputedStyle(document.documentElement);
  ctx.fillStyle = cs.getPropertyValue('--canvas-bg').trim() || '#0b1220'; ctx.fillRect(0, 0, W, H);
  const lay = XS.layoutSections(secs, o); if (!lay.length) return null;
  const hs = o.hscale, vs = hs * o.vexag;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  lay.forEach(b => { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y); y0 = Math.min(y0, b.y - b.h); });
  const padL = 60, padR = 20, padT = 30 + Math.max(0, (+o.titleSize || 14) - 12), padB = o.showEnds !== false ? 30 + 2 * o.textSize : 30;
  const k = Math.min((W - padL - padR) / Math.max(x1 - x0, 1e-6), (H - padT - padB) / Math.max(y1 - y0, 1e-6));
  const SX = (x) => padL + (x - x0) * k, SY = (y) => padT + (y1 - y) * k;
  const geo = [];
  ctx.font = `${o.textSize}px Segoe UI, sans-serif`;
  for (const b of lay) {
    const s = b.s; const X = (ch) => SX(b.x + ch * hs), Y = (z) => SY(b.y - (s.zmax - z) * vs);
    geo.push({ s, X, Y, x0: X(0), x1: X(s.L), y0: Y(s.zmax), y1: Y(s.zmin), ch: (px) => (px - X(0)) / (hs * k), z: (py) => s.zmax - (py - Y(s.zmax)) / (vs * k) });
    if (o.showGrid) {
      ctx.strokeStyle = o.gridColor; ctx.fillStyle = o.textColor; ctx.lineWidth = 1; ctx.globalAlpha = 0.9;
      const cst = o.chStep > 0 ? o.chStep : XS.niceStep(s.L / 8), zst = o.zStep > 0 ? o.zStep : XS.niceStep((s.zmax - s.zmin) / 5);
      ctx.beginPath();
      for (let c = 0; c <= s.L + 1e-9; c += cst) { const x = Math.round(X(c)) + 0.5; ctx.moveTo(x, Y(s.zmax)); ctx.lineTo(x, Y(s.zmin)); }
      for (let z = Math.ceil(s.zmin / zst) * zst; z <= s.zmax + 1e-9; z += zst) { const y = Math.round(Y(z)) + 0.5; ctx.moveTo(X(0), y); ctx.lineTo(X(s.L), y); }
      ctx.stroke(); ctx.globalAlpha = 1;
      ctx.textAlign = 'center'; for (let c = 0; c <= s.L + 1e-9; c += cst) ctx.fillText(+c.toFixed(2), X(c), Y(s.zmin) + o.textSize + 2);
      ctx.textAlign = 'right'; for (let z = Math.ceil(s.zmin / zst) * zst; z <= s.zmax + 1e-9; z += zst) ctx.fillText(+z.toFixed(2), X(0) - 4, Y(z) + 4);
      ctx.textAlign = 'left';
    }
    ctx.strokeStyle = o.frameColor; ctx.lineWidth = 1.2; ctx.strokeRect(X(0), Y(s.zmax), X(s.L) - X(0), Y(s.zmin) - Y(s.zmax));
    if (o.showHits) s.hits.forEach(h => { ctx.fillStyle = o.hitColor || h.color; ctx.beginPath(); ctx.arc(X(h.ch), Y(h.z), o.hitSize, 0, Math.PI * 2); ctx.fill(); if (o.hitZ !== false) { ctx.fillStyle = o.textColor; ctx.fillText((+h.z).toFixed(2), X(h.ch) + 5, Y(h.z) - 4); } });
    if (o.showEnds !== false && s.ends) {
      const d = o.endDec ?? 3;
      s.ends.forEach((e, j) => {
        const x = X(e.ch); ctx.textAlign = j ? 'right' : 'left'; ctx.fillStyle = o.textColor;
        ctx.fillText(`X ${(+e.x).toFixed(d)}  Y ${(+e.y).toFixed(d)}`, x, Y(s.zmin) + 2 * o.textSize + 6);
        e.zs.forEach(z => { if (z.z == null) return; ctx.fillStyle = z.color; ctx.beginPath(); ctx.arc(x, Y(z.z), 3, 0, Math.PI * 2); ctx.fill(); const up = z.z > (s.zmin + s.zmax) / 2; ctx.fillText((+z.z).toFixed(d), x + (j ? -6 : 6), Y(z.z) + (up ? o.textSize + 3 : -5)); });
        ctx.textAlign = 'left';
      });
    }
    s.prof.forEach(p => { const ls = p.style || o.lineStyle; ctx.strokeStyle = p.color; ctx.lineWidth = o.lineWidth; ctx.setLineDash(ls === 'dash' ? [8, 5] : ls === 'dot' ? [2, 4] : ls === 'dashdot' ? [8, 4, 2, 4] : []); p.segs.forEach(sg => { ctx.beginPath(); sg.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke(); }); });
    ctx.setLineDash([]);
    const dir = XS.secDir(s), tts = +o.titleSize > 0 ? +o.titleSize : 14;
    if (o.showLabels) { ctx.fillStyle = o.textColor; ctx.font = `600 ${tts}px Segoe UI, sans-serif`; ctx.textAlign = dir ? 'center' : 'left'; ctx.fillText(`${s.name}   L ${s.L.toFixed(2)} m   VE ${o.vexag}×`, dir ? (X(0) + X(s.L)) / 2 : X(0), Y(s.zmax) - 6); ctx.textAlign = 'left'; ctx.font = `${o.textSize}px Segoe UI, sans-serif`; }
    if (dir) { ctx.fillStyle = o.textColor; ctx.font = `bold ${tts}px Segoe UI, sans-serif`; ctx.textAlign = 'left'; ctx.fillText(dir[0], X(0), Y(s.zmax) - 6); ctx.textAlign = 'right'; ctx.fillText(dir[1], X(s.L), Y(s.zmax) - 6); ctx.textAlign = 'left'; ctx.font = `${o.textSize}px Segoe UI, sans-serif`; }
  }
  // legenda
  let lx = padL; ctx.font = `${o.textSize}px Segoe UI, sans-serif`;
  (secs[0]?.prof || []).forEach(p => { ctx.fillStyle = p.color; ctx.fillRect(lx, 10, 16, 3); ctx.fillStyle = o.textColor; ctx.fillText(p.name, lx + 20, 15); lx += ctx.measureText(p.name).width + 40; });
  if (hover) {
    const g = geo[hover.k]; ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    const x = g.X(hover.ch); ctx.beginPath(); ctx.moveTo(x, g.y0); ctx.lineTo(x, g.y1); ctx.stroke(); ctx.setLineDash([]);
    hover.zs.forEach(z => { if (z.z == null) return; ctx.fillStyle = z.color; ctx.beginPath(); ctx.arc(x, g.Y(z.z), 4, 0, Math.PI * 2); ctx.fill(); });
  }
  return geo;
}
async function xsViewer(secs, o, lines, compute, pickSettings) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="xsv"><canvas class="xscv"></canvas><div class="xsinfo muted">Gerakkan kursor di penampang: posisi yang sama ditandai di peta (kuning). Klik = pasang penanda.</div></div>`;
  const cv = body.querySelector('canvas'), info = body.querySelector('.xsinfo');
  let geo = null, hover = null;
  const redraw = () => { geo = xsDraw(cv, secs, o, hover); };
  const at = (e) => {
    const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (!geo) return null;
    for (const g of geo) if (mx >= g.x0 - 2 && mx <= g.x1 + 2 && my >= g.y0 - 10 && my <= g.y1 + 10) {
      const ch = Math.max(0, Math.min(g.s.L, g.ch(mx))); const xy = XS.pointAtCh(g.s.line, ch);
      const zs = g.s.prof.map(p => ({ name: p.name, color: p.color, z: XS.zAtCh(p.segs, ch) }));
      return { k: geo.indexOf(g), ch, xy, zs, zc: g.z(my) };
    }
    return null;
  };
  cv.addEventListener('mousemove', (e) => {
    hover = at(e); redraw();
    if (!hover) { xsState.cursor = null; emit('xsec'); return; }
    const s = secs[hover.k]; const z = hover.zs.filter(x => x.z != null);
    const diff = z.length >= 2 ? `  •  Δ ${esc(z[0].name)} − ${esc(z[1].name)} = <b>${fmt(z[0].z - z[1].z, 3)} m</b>` : '';
    info.innerHTML = `<b>${esc(s.name)}</b>  CH ${fmt(hover.ch, 3)} m  •  X ${fmt(hover.xy[0], 3)}  Y ${fmt(hover.xy[1], 3)}  •  ${z.map(x => `<span style="color:${x.color}">${esc(x.name)} Z ${fmt(x.z, 3)}</span>`).join('  ') || 'di luar DTM'}  •  elevasi kursor ${fmt(hover.zc, 3)}${diff}`;
    xsState.cursor = { x: hover.xy[0], y: hover.xy[1], z: z[0]?.z ?? hover.zc, label: `${s.name} CH ${hover.ch.toFixed(2)}${z[0] ? '  Z ' + z[0].z.toFixed(3) : ''}` };
    emit('xsec');
  });
  cv.addEventListener('mouseleave', () => { hover = null; redraw(); xsState.cursor = null; emit('xsec'); });
  cv.addEventListener('click', (e) => { const h = at(e); if (!h) return; const z = h.zs.find(x => x.z != null); xsState.pins.push({ x: h.xy[0], y: h.xy[1], z: z?.z ?? null, label: `${secs[h.k].name} CH ${h.ch.toFixed(2)}` }); emit('xsec'); });
  setTimeout(redraw, 30);
  const ro = new ResizeObserver(() => redraw()); ro.observe(body);
  for (;;) {
    const act = await message(`Penampang — ${secs.length} garis`, '', { body, xwide: true, buttons: [{ label: 'Pengaturan…', value: 'set' }, { label: 'PNG', value: 'png' }, { label: 'Plot ke layer…', value: 'plot' }, { label: 'Tutup', primary: true, value: null }] });
    if (act === 'set') { if (await pickSettings()) secs = compute(); continue; }
    if (act === 'png') { redraw(); await exportPNG(cv.toDataURL('image/png'), (S.project.name || 'minegeo') + '-penampang.png'); continue; }
    if (act === 'plot') { await plotSections(secs, o); continue; }
    break;
  }
  ro.disconnect(); xsState.cursor = null; xsState.pins = []; xsState.lines = []; emit('xsec');
  return { secs, o };
}
// tulis geometri penampang 2D ke layer (baru / yang ada); data sumber tidak diubah
export async function plotSections(secs, o, preset = null) {
  const ext = extent(true);
  const def = ext ? [Math.round(ext[2] + (ext[2] - ext[0]) * 0.1 + 20), Math.round(ext[3])] : [0, 0];
  const v = preset || await form('Plot penampang ke layer', [
    { key: 'l', label: 'Layer tujuan', type: 'select', value: 'new', options: [{ value: 'new', label: '+ Layer baru "Cross Section"' }, ...S.project.layers.filter(l => !isLocked(l)).map(l => ({ value: String(l.id), label: l.name }))] },
    { key: 'nm', label: 'Nama layer baru', value: 'Cross Section', show: x => x.l === 'new' },
    { key: 'x', label: 'Titik sisip X (kiri atas penampang pertama)', type: 'number', value: def[0], step: 'any' },
    { key: 'y', label: 'Titik sisip Y', type: 'number', value: def[1], step: 'any' },
    { key: 'p', type: 'html', html: `<p class="muted">Skala horizontal ${o.hscale} m peta / m, vertikal ×${o.vexag}, jarak antar penampang ${o.gap} m, tata letak ${o.layout}. Nomor string: 9000 bingkai & grid (label chainage / elevasi), 9001… profil per DTM, 9100 titik potong, 9200 judul, 9300 koordinat & Z ujung, 9400 huruf arah (A – A'), 9401 garis penampang di peta. Warna mengikuti pengaturan penampang. Default diletakkan di kanan data agar tidak menimpa peta.</p>` }
  ], { okText: 'Plot' });
  if (!v) return null;
  const items = XS.plotItems(secs, o, [v.x || 0, v.y || 0]);
  checkpoint();
  let ly;
  if (v.l === 'new') { const nm = S.project.layers.some(l => l.name === (v.nm || 'Cross Section')) ? copyName(v.nm || 'Cross Section', new Set(S.project.layers.map(l => l.name))) : (v.nm || 'Cross Section'); ly = addLayer(nm, items); }
  else { ly = getLayer(+v.l); if (!ly || isLocked(ly)) { toast('Layer tujuan tidak valid / terkunci', 'warn'); return null; } items.forEach(it => addItem(ly, it)); }
  S.activeLayerId = ly.id;
  emit('changed');
  toast(`${secs.length} penampang diplot ke layer "${ly.name}" (${items.length} objek)`, 'ok');
  return ly;
}

// ---------- laporan volume ----------
export const VOLUME_METHOD = 'Eksak TIN–TIN: segitiga kedua permukaan dipotong satu sama lain (overlay), tiap sel dipotong di garis nol (Z1 = Z2) sehingga cut & fill dipisah tepat; volume = Σ luas × tebal rata-rata (prisma), batas dipotong secara geometris.';
// Catatan perbandingan dengan Surpac (hasil audit data stockpile Des 2026: volume sama, luas berbeda karena aturan internal Surpac)
export const SURPAC_NOTE = 'Catatan perbandingan dengan Surpac: volume MineGeo dan Surpac sama (selisih hanya pembulatan); luas cut / fill bisa sedikit berbeda karena aturan internal Surpac — (1) titik batas yang saling berdekatan (beberapa cm) dirapatkan / dibuang sebelum dihitung; (2) potongan yang sangat tipis (≲ 1 mm) tidak dipisah tepat di garis nol, sebagian dimasukkan ke cut; (3) sebagian luas tanah tidak berubah (Common Area) ikut dimasukkan ke cut. MineGeo memakai batas apa adanya, memisah cut / fill tepat di garis nol (Z1 = Z2) dan melaporkan luas tidak berubah tersendiri, sehingga luas cut + fill + tidak berubah = luas total. Surpac menulis Net = fill − cut (tanda terbalik dari MineGeo).';
export function surpacInfoHTML() {
  return `<div class="surpac-info">
  <p><b>Kenapa angka MineGeo bisa sedikit berbeda dengan Surpac?</b> Pada data dan DTM yang sama, <b>volume</b> cut / fill MineGeo dan Surpac sama — selisihnya hanya pembulatan angka (contoh uji stockpile: 37876.185 vs 37876.244 m³ = 0.0002 %). Yang bisa berbeda adalah <b>luas</b>, karena Surpac memakai beberapa aturan internal yang tidak dipakai MineGeo:</p>
  <table class="rep"><tr><th>Aturan</th><th>Surpac</th><th>MineGeo</th></tr>
  <tr><td>Garis batas</td><td>Titik batas yang saling berdekatan (± 0.3–4.5 cm) dirapatkan / dibuang, sebagian bergeser beberapa mm, sebelum dihitung.</td><td>Batas dipakai apa adanya, dipotong geometris.</td></tr>
  <tr><td>Potongan sangat tipis</td><td>Potongan dengan tebal ≲ 1 mm tidak dipisah tepat di garis nol; sebagian dimasukkan ke cut walaupun permukaan 1 di bawah acuan. Garis cut / fill keluaran Surpac di tempat ini juga sering putus.</td><td>Dipisah tepat di garis nol Z1 = Z2 (fill tetap fill, cut tetap cut).</td></tr>
  <tr><td>Tanah tidak berubah</td><td>Dilaporkan sebagai <i>Common Area</i>, tetapi sebagian ikut masuk luas cut.</td><td>Dilaporkan tersendiri sebagai <b>luas tidak berubah</b> (Z1 = Z2): luas cut + fill + tidak berubah = luas total.</td></tr>
  <tr><td>Tanda volume bersih</td><td>Net = fill − cut.</td><td>Bersih = cut − fill (angka sama, tanda terbalik).</td></tr></table>
  <p class="muted small">Potongan yang selisihnya ditentukan aturan-aturan di atas tebalnya di bawah 1 mm, jauh di bawah ketelitian ukur lapangan, sehingga pengaruhnya pada volume praktis nol. Untuk membandingkan, pakai luas plan (proyeksi horizontal) dan batas yang sama.</p></div>`;
}
export function surpacInfo() { return message('Info selisih hasil dengan Surpac', surpacInfoHTML(), { wide: true }); }
if (typeof document !== 'undefined') document.addEventListener('click', (e) => { const b = e.target?.closest?.('[data-surpac-info]'); if (b) { e.preventDefault(); e.stopPropagation(); surpacInfo(); } }, true);
const surpacBtnField = () => ({ key: 'h_surpac', type: 'html', html: '<button type="button" class="btn small" data-surpac-info>ⓘ Info selisih hasil dengan Surpac</button>' });
export function volumeRows(vr) {
  const d = vr.dec ?? 3, t = vr.tot, n = (x) => fmt(x, d);
  const has3d = t.area3dTop !== undefined;
  const rows = [
    ['Proyek', S.project.name || '-'], ['Tanggal hitung', vr.date || new Date().toLocaleString(dateLoc())],
    ...(vr.author ? [['Dibuat oleh', vr.author]] : []), ...(vr.checker ? [['Diperiksa oleh', vr.checker]] : []),
    [vr.stockpile ? 'DTM stockpile' : 'Permukaan 1 (atas / terbaru)', vr.top], [vr.stockpile ? 'Dasar' : 'Permukaan 2 (acuan)', vr.base], ['Batas (BDY)', vr.boundary],
    ['Metode', vr.stockpile ? 'Eksak — dasar = TIN dari string batas' : 'Eksak — perpotongan segitiga TIN (overlay)'], ['Satuan', 'meter, m², m³'], ['Ketelitian tampilan', `${d} desimal (hitungan internal presisi ganda, tanpa pembulatan antara)`],
    [vr.stockpile ? 'Volume stockpile' : 'Volume CUT (P1 di atas acuan)', n(t.cut) + ' m³'],
    [vr.stockpile ? 'Volume di bawah dasar' : 'Volume FILL (P1 di bawah acuan)', n(t.fill) + ' m³'],
    ['Volume bersih (cut − fill)', n(t.net) + ' m³'],
    ...(vr.stockpile ? [] : [['Total volume (cut + fill)', n(t.cut + t.fill) + ' m³']]),
    ...(vr.dens > 0 ? [['Densitas', fmt(vr.dens, 3) + ' t/m³'], ['Tonase cut', n(t.cut * vr.dens) + ' t'], ['Tonase fill', n(t.fill * vr.dens) + ' t'], ['Tonase bersih', n(t.net * vr.dens) + ' t']] : []),
    ['Luas plan total', n(t.area) + ' m² (' + fmt(t.area / 10000, Math.max(4, d)) + ' ha)'],
    ...(t.areaCut !== undefined ? [['Luas plan CUT', n(t.areaCut) + ' m²'], ['Luas plan FILL', n(t.areaFill) + ' m²']] : []),
    ...(t.areaCommon !== undefined ? [['Luas plan tidak berubah (Z1 = Z2)', n(t.areaCommon) + ' m²']] : []),
    ...(has3d ? [['Luas permukaan miring CUT (pada P1 / P2)', `${n(t.areaCut3dTop)} / ${n(t.areaCut3dBase)} m²`], ['Luas permukaan miring FILL (pada P1 / P2)', `${n(t.areaFill3dTop)} / ${n(t.areaFill3dBase)} m²`], ...(t.areaCommon3dTop !== undefined ? [['Luas permukaan miring tidak berubah (P1 / P2)', `${n(t.areaCommon3dTop)} / ${n(t.areaCommon3dBase)} m²`]] : []), ['Luas permukaan miring total (P1 / P2)', `${n(t.area3dTop)} / ${n(t.area3dBase)} m²`]] : []),
    ['Tebal cut maks.', n(t.maxCut) + ' m'], ...(t.maxFill !== undefined ? [['Tebal fill maks.', n(t.maxFill) + ' m']] : [])
  ];
  // label & teks tetap ikut bahasa tampilan (laporan TXT / CSV / PDF); nama proyek, permukaan & penanda tangan tidak diterjemahkan
  const TRV = new Set(['Metode', 'Satuan', 'Ketelitian tampilan']);
  return rows.map(r => [trS(r[0]), TRV.has(r[0]) ? trS(r[1]) : r[1]]);
}
export function volumeCSV(vr) {
  const d = vr.dec ?? 3, q = (x) => `"${String(x).replace(/"/g, '""')}"`, t = vr.tot;
  const head = volumeRows(vr).map(r => `${q(r[0])},${q(r[1])}`).join('\r\n');
  const num = (x) => (x ?? 0).toFixed(d);
  const tab = ['', q(trS('Rincian (angka murni, desimal ' + d + ')')),
    ['Batas', 'Cut m3', 'Fill m3', 'Bersih m3', 'Luas plan m2', 'Luas plan cut m2', 'Luas plan fill m2', 'Luas plan tidak berubah m2', 'Luas miring cut P1 m2', 'Luas miring fill P1 m2'].map(x => q(trS(x))).join(','),
    ...(vr.parts && vr.parts.length ? vr.parts : []).map(p => [q(p.name), num(p.cut), num(p.fill), num(p.net), num(p.area), num(p.areaCut), num(p.areaFill), num(p.areaCommon), num(p.areaCut3dTop), num(p.areaFill3dTop)].join(',')),
    [q('TOTAL'), num(t.cut), num(t.fill), num(t.net), num(t.area), num(t.areaCut), num(t.areaFill), num(t.areaCommon), num(t.areaCut3dTop), num(t.areaFill3dTop)].join(',')];
  return '﻿' + head + '\r\n' + tab.join('\r\n') + '\r\n\r\n' + q(trS(SURPAC_NOTE)) + '\r\n';
}
export function volumeTXT(vr) {
  const rows = volumeRows(vr); const w = Math.max(...rows.map(r => r[0].length)) + 2;
  const line = '='.repeat(72);
  let t = `${line}\r\n  ${trS('LAPORAN ' + vr.title.toUpperCase() + ' — MineGeo')}\r\n${line}\r\n`;
  t += rows.map(r => '  ' + r[0].padEnd(w, '.') + ' ' + r[1]).join('\r\n') + '\r\n';
  if (vr.parts && vr.parts.length > 1) {
    const d = vr.dec ?? 3; t += `\r\n  ${trS('Per segmen batas')}\r\n  ${trS('Batas').padEnd(18)}${'Cut m3'.padStart(16)}${'Fill m3'.padStart(16)}${trS('Bersih m3').padStart(16)}${trS('Luas m2').padStart(16)}\r\n`;
    t += vr.parts.map(p => '  ' + String(p.name).slice(0, 17).padEnd(18) + [p.cut, p.fill, p.net, p.area].map(x => (x ?? 0).toFixed(d).padStart(16)).join('')).join('\r\n') + '\r\n';
  }
  t += `\r\n  ${trS('Metode')}: ${trS(VOLUME_METHOD)}\r\n\r\n  ${trS(SURPAC_NOTE)}\r\n${line}\r\n`;
  return t;
}
export function volumeHTML(vr) {
  const rows = volumeRows(vr); const d = vr.dec ?? 3;
  const big = (lbl, v, col) => `<div class="k"><div class="l">${esc(lbl)}</div><div class="v" style="color:${col}">${fmt(v, d)}<small> m³</small></div></div>`;
  const parts = vr.parts && vr.parts.length > 1 ? `<h2>Per segmen batas</h2><table class="g"><tr><th>Batas</th><th>Cut (m³)</th><th>Fill (m³)</th><th>Bersih (m³)</th><th>Luas plan (m²)</th><th>Luas cut (m²)</th><th>Luas fill (m²)</th><th>Luas tidak berubah (m²)</th></tr>${vr.parts.map(p => `<tr><td>${esc(p.name)}</td>${[p.cut, p.fill, p.net, p.area, p.areaCut, p.areaFill, p.areaCommon].map(x => `<td class="n">${x === undefined ? '-' : fmt(x, d)}</td>`).join('')}</tr>`).join('')}</table>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(vr.title)}</title><style>
  @page { size: A4; margin: 14mm; } body { font: 10.5pt 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
  .hd { display:flex; justify-content:space-between; align-items:flex-end; border-bottom: 2.5px solid #0e7490; padding-bottom: 6px; margin-bottom: 12px; }
  .hd h1 { font-size: 17pt; margin: 0; color: #0e7490; } .hd .m { text-align:right; font-size: 9pt; color:#475569; }
  .ks { display:flex; gap:8px; margin: 8px 0 14px; } .k { flex:1; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; } .k .l { font-size:8.5pt; color:#64748b; text-transform:uppercase; letter-spacing:.04em; } .k .v { font-size:15pt; font-weight:600; } .k small { font-size:9pt; color:#64748b; }
  table { border-collapse: collapse; width: 100%; } td, th { padding: 4px 8px; border-bottom: 1px solid #e2e8f0; text-align:left; vertical-align: top; } th { background:#f1f5f9; font-size:9pt; } .n { text-align:right; font-variant-numeric: tabular-nums; }
  table.kv td:first-child { width: 42%; color:#334155; } h2 { font-size: 11.5pt; color:#0e7490; margin: 16px 0 6px; } .note { font-size: 8.5pt; color:#475569; margin-top: 14px; border-top:1px solid #e2e8f0; padding-top: 6px; } .sig { display:flex; justify-content:space-between; margin-top: 36px; font-size: 9.5pt; } .sig div { width: 40%; border-top: 1px solid #94a3b8; padding-top: 4px; text-align:center; }
  .sig2 { display:flex; justify-content:space-between; margin-top: 18px; font-size: 9.5pt; } .sig2 > div { width: 40%; text-align:center; } .sig2 .nm { height: 46px; display:flex; align-items:flex-end; justify-content:center; font-weight:600; padding-bottom: 3px; } .sig2 .ln { border-top: 1px solid #94a3b8; padding-top: 4px; color:#334155; }
  .foot { font-size: 7pt; color:#64748b; margin-top: 22px; border-top:1px solid #e2e8f0; padding-top: 4px; line-height: 1.35; }
  </style></head><body>
  <div class="hd"><div><h1>Laporan ${esc(vr.title)}</h1><div>${esc(S.project.name || '')}</div></div><div class="m">${vr.author ? `Dibuat oleh: <b>${esc(vr.author)}</b><br>` : ''}Dibuat dengan MineGeo<br>${esc(vr.date || new Date().toLocaleString(dateLoc()))}</div></div>
  <div class="ks">${big(vr.stockpile ? 'Volume stockpile' : 'Cut', vr.tot.cut, '#b91c1c')}${big(vr.stockpile ? 'Di bawah dasar' : 'Fill', vr.tot.fill, '#1d4ed8')}${big('Bersih (cut − fill)', vr.tot.net, '#0f172a')}</div>
  <table class="kv">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>${parts}
  <div class="note"><b>Metode.</b> <span>${esc(VOLUME_METHOD)}</span> <span>Luas plan = proyeksi horizontal; luas miring = luas pada bidang segitiga permukaan. Angka ditampilkan ${d} desimal; pembulatan hanya pada tahap pelaporan.</span></div>
  <div class="sig2"><div><div class="nm">${esc(vr.author || '')}</div><div class="ln">Dihitung oleh</div></div><div><div class="nm">${esc(vr.checker || '')}</div><div class="ln">Diperiksa oleh</div></div></div>
  <div class="foot">${esc(SURPAC_NOTE)}</div>
  </body></html>`;
}
// ---- keluaran hasil cut / fill: polygon batas area & solid 3D ----
function cfOutFields() {
  return [
    { key: 'h_out', type: 'html', html: '<h4 class="fsec">Keluaran hasil</h4>' },
    { key: 'outPoly', label: 'Buat polygon batas area CUT & FILL (layer baru, atribut tipe & luas)', type: 'checkbox', value: !!S.settings.cfOutPoly },
    { key: 'outSolid', label: 'Buat solid CUT & FILL 3D (atas = permukaan 1, bawah = permukaan 2)', type: 'checkbox', value: !!S.settings.cfOutSolid }
  ];
}
function cfAutoOutputs(vr, v) {
  S.settings.cfOutPoly = !!v.outPoly; S.settings.cfOutSolid = !!v.outSolid;
  if (v.outPoly || v.outSolid) vr.made = makeCutFillOutputs(vr, { poly: !!v.outPoly, solid: !!v.outSolid });
}
export function makeCutFillOutputs(vr, o = { poly: true, solid: true }) {
  if (!vr.pieces) { toast('Data potongan cut / fill tidak tersedia — hitung ulang volume', 'warn'); return null; }
  const out = { layer: null, solids: [], rings: { cut: 0, fill: 0 }, vol: {} };
  const R = { cut: cutFillOutputs(vr.pieces, 'cut'), fill: cutFillOutputs(vr.pieces, 'fill') };
  checkpoint();
  const tag = `${vr.top} vs ${vr.base}`;
  if (o.poly && !vr.made?.layer) {
    const ly = addLayer(`Batas cut-fill — ${tag}`); ly.color = '#f43f5e';
    ly.fields = [{ name: 'TIPE', type: 'C', len: 8, dec: 0 }, { name: 'LUAS', type: 'F', len: 16, dec: 3 }, { name: 'LUBANG', type: 'C', len: 1, dec: 0 }];
    for (const [k, sn, col] of [['cut', 1, '#ef4444'], ['fill', 2, '#3b82f6']]) for (const ring of R[k].rings) {
      let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += (p[0] - ring[0][0]) * (q[1] - ring[0][1]) - (q[0] - ring[0][0]) * (p[1] - ring[0][1]); } a /= 2;
      const hole = a < 0;
      addItem(ly, { type: 'line', sn, closed: true, style: { color: col, width: hole ? 1 : 2, line: hole ? 'dash' : 'solid' }, pts: ring.map(p => [p[0], p[1], p[2], k.toUpperCase()]), attr: { TIPE: k.toUpperCase(), LUAS: Math.abs(a), LUBANG: hole ? 'Y' : 'T' } });
      out.rings[k]++;
    }
    out.layer = ly;
  }
  if (o.solid && !(vr.made?.solids?.length)) {
    for (const [k, col] of [['cut', '#ef4444'], ['fill', '#3b82f6']]) {
      const so = R[k].solid; if (!so.tris.length || Math.abs(meshVolume(so.pts, so.tris)) < 1e-6) continue;
      const d = addDTM(`Solid ${k.toUpperCase()} — ${tag}`, so.pts, so.tris);
      d.solid = k; d.style = solidStyle(col);
      out.vol[k] = Math.abs(meshVolume(so.pts, so.tris)); out.solids.push(d);
    }
  }
  vr.made = { layer: out.layer || vr.made?.layer || null, solids: out.solids.length ? out.solids : (vr.made?.solids || []) };
  emit('changed');
  const msg = [out.layer ? `polygon batas: ${out.rings.cut} area CUT, ${out.rings.fill} area FILL → layer "${out.layer.name}"` : '', out.solids.length ? `solid ${out.solids.map(d => d.solid.toUpperCase()).join(' & ')} (${Object.entries(out.vol).map(([k, v]) => `${k} ${fmt(v, 3)} m³`).join(', ')})` : ''].filter(Boolean).join(' • ');
  if (msg) toast(msg, 'ok');
  return vr.made;
}
async function showVolume(vr) {
  vr.date = vr.date || new Date().toLocaleString(dateLoc());
  const rows = volumeRows(vr);
  let extra = '';
  const d = vr.dec ?? 3;
  if (vr.parts && vr.parts.length > 1) {
    extra = `<h4>Per segmen batas</h4><table class="rep"><tr><th>Batas</th><th>Cut (m³)</th><th>Fill (m³)</th><th>Bersih (m³)</th><th>Luas plan (m²)</th><th>Luas cut (m²)</th><th>Luas fill (m²)</th><th>Luas tidak berubah (m²)</th></tr>` +
      vr.parts.map(p => `<tr><td>${esc(p.name)}</td><td>${fmt(p.cut, d)}</td><td>${fmt(p.fill, d)}</td><td>${fmt(p.net, d)}</td><td>${fmt(p.area, d)}</td><td>${p.areaCut === undefined ? '-' : fmt(p.areaCut, d)}</td><td>${p.areaFill === undefined ? '-' : fmt(p.areaFill, d)}</td><td>${p.areaCommon === undefined ? '-' : fmt(p.areaCommon, d)}</td></tr>`).join('') + '</table>';
  }
  extra += `<p class="muted small"><span>${esc(VOLUME_METHOD)}</span> <span>Waktu hitung ${(vr.ms / 1000).toFixed(2)} dtk.</span> <span>Bandingkan luas cut / fill dengan Surpac memakai baris <b>luas plan</b> maupun <b>luas permukaan miring</b> — keduanya dilaporkan agar jelas definisi luas mana yang dipakai. Luas tidak berubah (Z1 = Z2) dilaporkan terpisah: luas cut + fill + tidak berubah = luas total.</span></p><p class="muted small">Membandingkan dengan Surpac? Lihat tombol <b>Info Surpac</b>.</p>`;
  const html = report(vr.title, rows, extra);
  for (;;) {
    const outBtns = vr.pieces ? [...(!vr.made?.layer ? [{ label: 'Polygon batas cut/fill', value: 'opoly' }] : []), ...(!vr.made?.solids?.length ? [{ label: 'Solid cut/fill 3D', value: 'osolid' }] : [])] : [];
    const res = await message(vr.title, html, { wide: true, buttons: [...outBtns, { label: 'ⓘ Info Surpac', onClick: () => { surpacInfo(); } }, { label: 'CSV', value: 'csv' }, { label: 'TXT', value: 'txt' }, { label: 'PDF', value: 'pdf' }, { label: 'Tutup', primary: true, value: true }] });
    if (res === 'opoly') { makeCutFillOutputs(vr, { poly: true, solid: false }); continue; }
    if (res === 'osolid') { makeCutFillOutputs(vr, { poly: false, solid: true }); continue; }
    if ((res === 'csv' || res === 'txt' || res === 'pdf') && !(await askVolumeAuthor(vr))) continue;
    if (res === 'csv') await saveText('laporan_volume.csv', [{ name: 'CSV', extensions: ['csv'] }], volumeCSV(vr));
    else if (res === 'txt') await saveText('laporan_volume.txt', [{ name: 'Teks', extensions: ['txt'] }], volumeTXT(vr));
    else if (res === 'pdf') await exportVolumePDF(vr);
    else return vr;
  }
}
// nama pembuat (& pemeriksa) diketik sebelum ekspor laporan volume; diingat untuk ekspor berikutnya
export async function askVolumeAuthor(vr) {
  let last = {}; try { last = JSON.parse(localStorage.getItem('mg-vol-author') || '{}'); } catch { }
  let a = vr.author || last.author || S.settings.userName || '', c = vr.checker ?? last.checker ?? '';
  for (;;) {
    const v = await form('Nama pembuat laporan', [
      { key: 'a', label: 'Nama pembuat (dihitung oleh)', value: a, placeholder: 'mis. Budi Santoso' },
      { key: 'c', label: 'Diperiksa oleh (opsional)', value: c },
      { key: 'h', type: 'html', html: '<p class="muted small">Nama tampil di laporan (CSV, TXT, PDF) dan di kolom tanda tangan PDF. Nama diingat untuk ekspor berikutnya.</p>' }
    ], { okText: 'Lanjut ekspor' });
    if (!v) return false;
    a = String(v.a || '').trim(); c = String(v.c || '').trim();
    if (!a) { toast('Nama pembuat wajib diisi', 'warn'); continue; }
    vr.author = a; vr.checker = c; S.settings.userName = a;
    try { localStorage.setItem('mg-vol-author', JSON.stringify({ author: a, checker: c })); } catch { }
    return true;
  }
}
export async function exportVolumePDF(vr, outPath = null) {
  if (!api?.htmlToPdf) { toast('Ekspor PDF hanya di aplikasi desktop', 'warn'); return null; }
  const p = outPath || await api.saveFile({ defaultPath: 'laporan_volume.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], pickOnly: true, title: 'Simpan laporan PDF' });
  if (!p) return null;
  const r = await api.htmlToPdf(trHtml(volumeHTML(vr)), p, { pageSize: 'A4' });
  if (!r.ok) { toast('Gagal membuat PDF: ' + r.error, 'error'); return null; }
  toast('Laporan PDF disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok');
  return p;
}

// ================= STYLE =================
export async function styleEditor(target) {
  // salinan kerja: style project + style tiap layer (bisa berganti target tanpa kehilangan editan)
  const W = { project: structuredClone(S.project.styles), layers: new Map(S.project.layers.map(L => [L.id, { src: layerStyleSrc(L), rows: structuredClone(Array.isArray(L.styles) ? L.styles : []) }])) };
  let cm = S.settings.colorMode;
  let tgt = target != null && W.layers.has(target) ? target : 'project';
  const cur = () => (tgt === 'project' ? { src: 'project-edit', rows: W.project } : W.layers.get(tgt));
  const L = () => S.project.layers.find(l => l.id === tgt);
  const srcLbl = (v) => (STYLE_SRC.find(o => o.value === v) || {}).label;
  let rows = cur().rows;
  const editable = () => tgt === 'project' || cur().src === 'layer';
  const tableHtml = () => {
    rows = cur().rows;
    if (!editable()) return cur().src === 'color'
      ? `<div class="style-lock"><p>Layer <b>${esc(L().name)}</b> memakai <b>warna layer polos</b> — style tidak dipakai.</p><p class="muted">Pilih "Style layer sendiri" di atas untuk membuat style khusus layer ini.</p></div>`
      : `<div class="style-lock"><p>Layer <b>${esc(L().name)}</b> <b>ikut style project</b>. Untuk mengubah style project, pilih target "Project" di atas.</p><p class="muted">Pilih "Style layer sendiri" untuk membuat salinan yang bisa diedit hanya untuk layer ini — style project tidak berubah.</p></div>`;
    return `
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
`;
  };
  const head = () => {
    const opts = [`<option value="project" ${tgt === 'project' ? 'selected' : ''}>Project — semua layer yang ikut style project</option>`, ...S.project.layers.map(l => `<option value="${l.id}" ${tgt === l.id ? 'selected' : ''}>Layer: ${esc(l.name)} — ${srcLbl(W.layers.get(l.id).src)}</option>`)];
    let h = `<div class="style-target"><label class="stg"><span>Edit style untuk</span><select data-t="target">${opts.join('')}</select></label>`;
    if (tgt === 'project') {
      h += `<div class="stg"><span>Layer yang ikut style project diwarnai</span><div class="exseg"><label class="chip ${cm === 'style' ? 'on' : ''}"><input type="radio" name="cm" value="style" ${cm === 'style' ? 'checked' : ''}> menurut style nomor string</label><label class="chip ${cm !== 'style' ? 'on' : ''}"><input type="radio" name="cm" value="layer" ${cm !== 'style' ? 'checked' : ''}> menurut warna layer</label></div></div>`;
      const own = S.project.layers.filter(l => W.layers.get(l.id).src !== 'project');
      h += `<p class="muted small">Style project berlaku untuk semua layer yang memilih <b>Ikut style project</b>.${own.length ? ` Tidak berlaku untuk: ${own.map(l => `<b>${esc(l.name)}</b> (${srcLbl(W.layers.get(l.id).src).toLowerCase()})`).join(', ')}.` : ''}</p>`;
    } else {
      const w = W.layers.get(tgt);
      h += `<div class="stg"><span>Layer ini memakai</span><div class="exseg">${STYLE_SRC.map(o => `<button class="chip ${w.src === o.value ? 'on' : ''}" data-src="${o.value}" title="${esc(o.hint)}">${o.label}</button>`).join('')}</div></div>`;
      if (w.src === 'layer') h += `<div class="stg"><span>&nbsp;</span><div class="exseg"><button class="chip" data-x="fromproj" title="Ganti style layer ini dengan salinan style project">Salin ulang dari project</button><button class="chip" data-x="toproj" title="Jadikan style layer ini sebagai style project (dipakai semua layer yang ikut project)">Jadikan style project</button></div></div>
        <p class="muted small">Perubahan di sini <b>hanya untuk layer ${esc(L().name)}</b>. Style project tidak berubah.</p>`;
    }
    return h + '</div>';
  };
  const body = () => head() + tableHtml();
  const el = document.createElement('div'); el.className = 'style-editor';
  const read = () => {
    if (!editable()) return;
    el.querySelectorAll('tr[data-i]').forEach(tr => {
      const r = rows[+tr.dataset.i]; if (!r) return;
      tr.querySelectorAll('[data-k]').forEach(inp => {
        const k = inp.dataset.k;
        r[k] = inp.type === 'checkbox' ? inp.checked : (inp.type === 'number' ? (parseFloat(inp.value) || 0) : inp.value);
      });
    });
    const c = el.querySelector('input[name=cm]:checked'); if (c) cm = c.value;
  };
  const draw = () => { el.innerHTML = body(); };
  el.addEventListener('change', e => {
    if (e.target.dataset.t === 'target') { read(); tgt = e.target.value === 'project' ? 'project' : +e.target.value; draw(); return; }
    if (e.target.name === 'cm') { cm = e.target.value; draw(); }
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-x],[data-del],[data-src]'); if (!b) return;
    const x = b.dataset.x, del = b.dataset.del, src = b.dataset.src;
    read();
    if (src) { const w = W.layers.get(tgt); if (src === 'layer' && !w.rows.length) w.rows = W.project.length ? structuredClone(W.project) : autoStylesFor(L().items.map(i => i.sn), []); w.src = src; draw(); return; }
    if (x === 'fromproj') { const w = W.layers.get(tgt); w.rows = structuredClone(W.project); draw(); toast('Style layer diganti salinan style project'); return; }
    if (x === 'toproj') { W.project = structuredClone(cur().rows); draw(); toast('Style layer ini akan menjadi style project saat diterapkan'); return; }
    const list = cur().rows;
    if (x === 'add') { const mx = list.filter(r => !r.isDefault).reduce((m, r) => Math.max(m, r.from), 0); list.unshift(newStyle(mx + 1, mx + 1)); }
    if (x === 'auto') { const sns = tgt === 'project' ? S.project.layers.flatMap(l => l.items.map(i => i.sn)) : L().items.map(i => i.sn); list.push(...autoStylesFor(sns, list)); }
    if (x === 'clear') list.length = 0;
    if (del !== undefined) list.splice(+del, 1);
    draw();
  });
  draw();
  const ok = await message('Style string (seperti styles Surpac)', '', { wide: true, xwide: true, body: el, buttons: [{ label: 'Batal', value: false }, { label: 'Terapkan', primary: true, value: true }] });
  if (!ok) return;
  read();
  checkpoint();
  S.project.styles = W.project;
  for (const Ly of S.project.layers) { const w = W.layers.get(Ly.id); if (!w) continue; if (w.src === 'project') delete Ly.styleSrc; else Ly.styleSrc = w.src; if (w.rows.length) Ly.styles = w.rows; else delete Ly.styles; }
  S.settings.colorMode = cm;
  invalidateStyles(); emit('styles'); toast(tgt === 'project' ? 'Style project diterapkan' : `Style diterapkan (layer ${L().name})`, 'ok');
}
export async function importSSI(given) {
  const files = given || await openText([{ name: 'Styles Surpac', extensions: ['ssi'] }, { name: 'Style MineGeo', extensions: ['mgs', 'json'] }], false, 'Impor style');
  const f = files[0]; if (!f) return;
  try {
    let st;
    if (/\.(mgsv?|json)$/i.test(f.name)) {
      const o = JSON.parse(f.text); if (/^MineGeo Survey/.test(o?.app || '')) { emit('survey-file', f.path); return; }
      st = o.styles || o; if (!Array.isArray(st)) throw new Error('Berkas ini bukan berkas style MineGeo');
    }
    else st = parseSSI(f.text);
    const v = await form('Impor style', [
      { key: 'p', type: 'html', html: `<p>${st.length} style string terbaca dari <b>${esc(f.name)}</b>${st.some(x => x.isDefault) ? ' (termasuk style default)' : ''}${st.triStyles?.length ? `, ${st.triStyles.length} style DTM (TRIOBJECTS) diabaikan` : ''}.</p>` },
      { key: 'to', label: 'Terapkan ke', type: 'select', value: 'project', options: [{ value: 'project', label: 'Project — semua layer yang ikut style project' }, ...(activeLayer() ? [{ value: 'layer', label: `Layer aktif saja: ${activeLayer().name} (style project tidak berubah)` }] : [])] },
      { key: 'mode', label: 'Cara', type: 'select', options: [{ value: 'replace', label: 'Ganti semua style' }, { value: 'merge', label: 'Gabungkan (style baru diprioritaskan)' }] }
    ], { okText: 'Terapkan' });
    if (!v) return;
    checkpoint();
    const merge = (old) => (v.mode === 'replace' ? [...st] : [...st, ...old.filter(x => !(x.isDefault && st.some(y => y.isDefault)))]);
    if (v.to === 'layer' && activeLayer()) { const Ly = activeLayer(); Ly.styles = merge(Array.isArray(Ly.styles) ? Ly.styles : []); Ly.styleSrc = 'layer'; }
    else { S.project.styles = merge(S.project.styles); S.settings.colorMode = 'style'; }
    invalidateStyles(); emit('styles');
    toast(`${st.length} style diterapkan ke ${v.to === 'layer' ? 'layer ' + activeLayer().name : 'project'}`, 'ok');
  } catch (e) { message('Impor style', `<p>${esc(e.message)}</p>`); }
}
export async function exportStyles() {
  const AL = activeLayer(); let list = S.project.styles, nm = S.project.name || 'style';
  if (AL && layerStyleSrc(AL) === 'layer' && AL.styles?.length) {
    const v = await form('Ekspor style', [{ key: 'from', label: 'Style yang diekspor', type: 'select', value: 'project', options: [{ value: 'project', label: 'Style project' }, { value: 'layer', label: `Style layer: ${AL.name}` }] }], { okText: 'Ekspor' });
    if (!v) return; if (v.from === 'layer') { list = AL.styles; nm = AL.name; }
  }
  if (!list.length) { toast('Belum ada style', 'warn'); return; }
  const p = await saveText(nm + '.mgs', [{ name: 'Style MineGeo', extensions: ['mgs'] }], JSON.stringify({ app: 'MineGeo', styles: list }, null, 1));
  if (p) toast('Style disimpan', 'ok');
}
export function quickStyle(patch) {
  const a = selItems(); if (!a.length) return;
  checkpoint();
  // per layer: layer dengan style sendiri → daftar layer itu; lainnya → style project (sekali per nomor string)
  const done = new Set();
  for (const x of a) { const own = layerStyleSrc(x.layer) === 'layer'; const key = (own ? 'L' + x.layer.id : 'P') + ':' + x.item.sn; if (done.has(key)) continue; done.add(key); setStyleForSn(x.item.sn, patch, x.layer); }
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
    { key: 'lang', label: 'Bahasa / Language', type: 'select', value: getLang(), options: LANGS.map(l => ({ value: l.code, label: l.name })) },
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
  ], { okText: 'Terapkan', onMount: (body) => {
    const d = document.createElement('div'); d.className = 'frow updc-link';
    d.innerHTML = '<span>Pembaruan perangkat lunak</span><button class="btn" type="button">⬆ Software Update Center…</button>';
    d.querySelector('button').onclick = () => openUpdateCenter();
    d.style.borderTop = 'none'; d.style.borderBottom = '1px solid var(--border)'; d.style.paddingBottom = '8px';
    body.prepend(d);
  } });
  if (!v) return;
  if (v.lang && v.lang !== getLang()) { setLang(v.lang); emit('lang'); }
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
    ['Ctrl+K / CARI', 'Cari perintah apa saja berdasarkan nama, menu, atau singkatan'],
    ['Klik kanan', 'Menu cepat: pindah, putar, offset, sembunyikan string, hapus, gambar, tampilkan semua'],
    ['KEYS', 'Daftar lengkap pintasan keyboard (Alt+huruf untuk alat, F-key, Ctrl)'],
    ['UPDATE', 'Pembaruan Perangkat Lunak (File → Pengaturan): periksa versi baru, unduh di dalam aplikasi (jeda / lanjut / batal), verifikasi SHA-256, pasang & mulai ulang otomatis; rollback bila gagal'],
    ['F2 / K', 'Ketik koordinat: X,Y,Z, relatif ΔX ΔY, atau jarak & azimuth; jendela tetap terbuka untuk titik berikutnya'],
    ['NS / kolom Str di toolbar', 'Nomor string & deskripsi untuk titik / garis / polygon berikutnya'],
    ['LJ / Alt+C', 'Lanjutkan garis dari ujung / titik mandiri / cabang'],
    ['HS / F4', 'Tampil / sembunyi per nomor string'],
    ['FOTO', 'Jendela Foto Udara: desain/situasi tampil di foto drone sudut bebas, georeferensi dengan titik kontrol'],
    ['L / PL', 'Gambar garis (polyline)'], ['POL', 'Gambar polygon'], ['PO', 'Gambar titik'],
    ['E / Delete', 'Hapus objek terpilih'], ['SM1 / SM2', 'Mode pilih: per objek / per string'], ['Kotak pilih', 'Seret kiri → kanan = objek seluruhnya di dalam kotak; kanan → kiri = objek yang tersentuh'],
    ['M', 'Pindah 2 titik (dari → ke)'], ['C2', 'Salin 2 titik'], ['MXYZ', 'Geser ΔX ΔY ΔZ'], ['CO', 'Salin (tempel khusus)'],
    ['RO / SC / MI', 'Putar / skala / cermin'], ['O / EXPAND', 'Offset / Expand string: jenjang, berm, jarak, ke elevasi, ke DTM — kemiringan dikunci (° / % / H:V), preset, klik sisi, Enter = ulangi, ketik h12 a65 b6 e120, U = batal langkah'], ['OFD', 'Offset dialog lama (jarak + ΔZ / grade / sudut, berulang)'], ['ROAD', 'Desain jalan: pilih kendaraan & kecepatan → lebar, R min, superelevasi, tanggul diisi otomatis (bisa manual); tikungan busur halus, pelebaran, parit trapesium (lebar dasar), lereng berjenjang ke DTM (jenjang ikut elevasi jalan atau datar di elevasi tetap), profil ikut garis / optimal / seimbang / ikut tanah asli / tanpa timbunan, laporan penampang, hasil string + DTM. Analisa earthwork & geoteknik: kelas lereng samping → metode kerja (seimbang / galian penuh / wajib angkut), FK timbunan, neraca material tanpa alat angkut (dorong dozer, tempat buang stabil terdekat) atau mass haul, zona tidak sesuai, alternatif desain; perbaikan otomatis lereng hanya bila diizinkan, persetujuan sebelum membuat jalan. Rekomendasi lereng: sudut batter, berm & sudut keseluruhan ideal dari material (c, φ, γ), kondisi air dan FK target (Bishop / Culmann / lereng tak hingga, berm Modified Ritchie). Tinjauan desain: grade (12 % Kepmen / batas perusahaan), R tikungan & tikungan balik, lebar, tanggul, jarak antar kaki tikungan balik, jarak pandang henti, galian tinggi; rute ulang sesuai rekomendasi & nilai otomatis kendaraan (dengan persetujuan)'], ['ROUTE', 'Rute jalan otomatis: klik titik awal, akhir (+ titik lewat, Enter) — serpentin & switchback otomatis sesuai grade & R min, hasil dirapikan jadi tikungan busur; snap ke ujung jalan lama = menyambung (Z & arah ikut), snap ke tengah jalan = simpang. Bila ada garis terpilih: awal & akhir dari ujung garis, garis bisa jadi panduan koridor'], ['ROADS', 'Jalan sederhana (lebar & grade tetap dari satu garis)'], ['CUI / WS / TBLOCK', 'Atur tampilan: seret & lepas tombol toolbar (urutan, pindah kelompok, kelompok sendiri / Favorit, buang & kembalikan), posisi toolbar atas / kiri / kanan / bawah / melayang, ukuran ikon, ikon + tulisan, toolbar satu baris + », panel pindah sisi kiri / kanan (seret judul panel), ruang kerja (simpan / pakai / ekspor / impor), kunci tata letak'], ['GRADEJALAN', 'Laporan grade jalan: panjang per kelas grade (batas perusahaan / regulasi), ruas tangen & lengkung, PVI, tabel per interval, CSV / PDF; Tampilkan di Layout = grafik profil berwarna + tabel + ringkasan dengan teks proporsional (ikut ukuran kotak)'],
    ['REC / CI / ARC / NGON / EL (Alt+1…5)', 'Bentuk ala AutoCAD: persegi panjang (2 sudut / tengah, ukuran, rotasi, radius sudut), lingkaran (pusat-R / D / 2P / 3P), busur (3 titik / pusat-awal-akhir), poligon beraturan (inscribed / circumscribed / dari sisi), elips'],
    ['LL', 'Garis dengan panjang, azimuth & grade'], ['K', 'Ketik koordinat titik'],
    ['BR', 'Break (opsi di panel kanan)'], ['BRP / BRE', 'Break di titik / antar 2 vertex (bagian 1 titik → titik mandiri)'], ['BRSEG / BRSTR', 'Pecah segmen / seluruh string menjadi titik mandiri'], ['DUP / LJ / DPT / DSP', 'Duplikat vertex: tambah titik dari ujung / titik mandiri / cabang, gandakan di tempat, salin jadi titik mandiri'], ['J', 'Join ujung garis / titik mandiri, berantai'], ['JS / JD', 'Join string sama saja / antar string berbeda'], ['MV / IV / DV', 'Pindah / sisip / hapus titik'], ['DS', 'Hapus segmen'],
    ['SN', 'Ganti nomor string'], ['CLIP / CLIPSEL', 'Klip manual / dengan batas terpilih'], ['CL / REV', 'Tutup-buka / balik arah'],
    ['ID (LI, AREA, SLOPE)', 'Identifikasi koordinat, objek, panjang, luas, kemiringan % dan °'], ['DI', 'Ukur jarak, azimuth, kemiringan'],
    ['SEC', 'Penampang'], ['Z', 'Zoom semua'], ['P / T', 'Tampilan plan / top (huruf lalu Spasi)'], ['PAN', 'Pan'], ['Ctrl+H / Ctrl+Shift+H / Ctrl+G', 'Sembunyikan objek terpilih / isolasi / tampilkan semua'], ['BND', 'Boundary otomatis dari titik terluar atau tepi DTM'], ['CLIPB', 'Klip dengan string batas terpilih'], ['3DO', 'Orbit (pusat = tengah layar)'],
    ['PLAN, FRONT, BACK, LEFT, RIGHT, ISO', 'Arah pandang'], ['U / REDO', 'Undo / redo'], ['OS / F3', 'Object snap'],
    ['DTM, CONT (Alt+A), VOL, STOCK', 'DTM, kontur (mayor/minor, label, batas, auto-update), volume (luas cut / fill / tidak berubah; tombol ⓘ info selisih dengan Surpac), stockpile'], ['TD / LONGTRI', 'Hapus segitiga DTM (klik / kotak) / segitiga panjang di tepi'], ['TA / TF', 'Tambah segitiga (klik 3 titik solid / DTM, lanjut berurutan di sekeliling lubang) / balik arah segitiga'], ['SOLID2, SOLID, SOLIDA', 'Menu Solid: solid di antara 2 permukaan / 2 situasi atau DTM ke elevasi, solid dari polygon (ekstrusi / loft), laporan volume & tonase per jenjang'], ['SOLCHK, SOLFIX, SOLMERGE, SOLSPLIT', 'Periksa solid (tandai sisi terbuka di peta), perbaiki otomatis (titik kembar, arah normal, tutup lubang), gabung / pisah solid'], ['SOLINT, SOLSUB, SOLUNI', 'Boolean solid: irisan A ∩ B, kurangi A − B, gabung A ∪ B (mesin Manifold, uji volume otomatis)'], ['SOLCUT', 'Belah solid dengan permukaan DTM / elevasi: bagian di atas & di bawah'], ['SEC', 'Penampang: solid yang tampil ikut diiris (polygon berwarna + luas irisan)'], ['OVERKILL', 'Hapus objek duplikat: string kembar, titik mandiri yang menumpuk di vertex string, titik kembar, titik dobel'],
    ['DTMSAVE / DTMOPEN', 'Simpan / buka DTM Surpac (.dtm + .str)'], ['DTMX', 'Perpotongan 2 DTM → garis daylight & batas cut/fill'],
    ['DWG / DXFIN / SHP', 'Impor AutoCAD DWG / DXF (garis, polyline, busur, teks, blok, 3DFACE → DTM) dan Shapefile (atribut → nomor string, deskripsi, elevasi). File juga bisa diseret ke jendela'],
    ['KML / GEOJSON / LANDXML', 'Impor Google Earth KML & GeoJSON (lintang/bujur → UTM) dan permukaan LandXML (TIN)'],
    ['EXPORT / DWGOUT / KMLOUT', 'Ekspor layer ke format lain: DWG (lewat ODA File Converter), DXF, Shapefile + .prj, KML, GPX, GeoJSON, CSV, STR — tautan file layer tidak berubah'],
    ['DTMEXP / XMLOUT', 'Ekspor DTM: LandXML 1.2, DWG/DXF 3DFACE, XYZ, Shapefile segitiga, KML, Surpac .dtm + .str'],
    ['MID', 'Titik tengah: klik titik A lalu B (snap), titik baru di tengah (X, Y, Z rata-rata) di layer aktif'],
    ['TR (Alt+F) / EX', 'Trim / extend ala AutoCAD: klik bagian garis yang dibuang / dekat ujung yang diperpanjang sampai garis batas; seret = garis pagar (banyak sekaligus); Shift+klik = kebalikannya; Z ikut kemiringan / tetap / dari garis batas (ketik Z), batas semua garis / objek terpilih (ketik B)'],
    ['Snap Potong', 'Snap ke perpotongan dua garis (intersection) — tombol Snap ⊠ di toolbar / OS (F3); Z dari garis yang paling dekat ke kursor'],
    ['Ctrl+X / Ctrl+V / Ctrl+Shift+V', 'Cut objek terpilih lalu tempel = pindah ke layer aktif / layer pilihan (objek asli baru dihapus setelah tempel berhasil, 1 langkah undo)'],
    ['LDUP (Ctrl+Shift+D) / LOCK', 'Duplikat layer (salinan terpisah) / kunci layer — layer terkunci tidak bisa diubah alat apa pun'],
    ['SELINV (Ctrl+Shift+I) / SELDESC / SELPOLY / SELFREE', 'Balik seleksi / pilih berdasarkan deskripsi / seleksi polygon / seleksi bebas (lasso)'],
    ['PTEDIT / TOPTS / VLABEL', 'Edit X/Y/Z/deskripsi banyak titik sekaligus / konversi terpilih ke titik / label vertex per layer'],
    ['XSEC / PLOT (Ctrl+P) / RECENT (Ctrl+Shift+O)', 'Penampang banyak dari garis terpilih / plot peta ke PDF / proyek terakhir'],
    ['CONVERT', 'Konversi format banyak file sekaligus (STR, DTM, DXF, DWG, SHP, CSV, GPX, KML, GeoJSON, LandXML → format apa pun). Alt + seret file ke jendela = langsung konversi'],
    ['LSA / Ctrl+Shift+S', 'Simpan layer sebagai file baru: layer pindah ke file baru dan namanya ikut, file asli tidak diubah'],
    ['OV', 'Overlay polygon GIS dengan elevasi'], ['ORTHO / GEOREF / SAT', 'Orthophoto, georeferensi 2 titik, citra satelit online'], ['RASTER / IMGEDIT', 'Edit citra / raster: potong (kotak, poligon, tampilan, koordinat), warna, transparansi, resolusi, luruskan ke utara, gabung beberapa citra (mosaik), ekspor GeoTIFF / PNG / JPEG + world file + .prj'],
    ['TXT / PY / PYDS', 'Data Studio (edit TXT lapangan) / jalankan script Python / Surpac Data Studio Python'],
    ['STY', 'Style string (project & per layer)'], ['STL', 'Style layer aktif saja (tidak mengubah style project)'], ['GO / Ctrl+Shift+G', 'Pergi ke koordinat']
  ];
  message('Panduan singkat MineGeo', `
  <div class="help">
  <h4>Baris perintah (seperti AutoCAD)</h4>
  <p>Ketik perintah di mana saja lalu tekan <b>Enter</b> atau <b>Spasi</b>. Enter/Spasi kosong = ulangi perintah terakhir atau selesaikan gambar. <b>Esc</b> = batal.</p>
  <table class="rep">${cmdRows.map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td></tr>`).join('')}</table>
  <h4>Bentuk ala AutoCAD</h4>
  <p>Pilih alat <b>REC</b>, <b>CI</b>, <b>ARC</b>, <b>NGON</b> atau <b>EL</b> (toolbar Gambar / Alt+1…5). Panel parameter melayang muncul di area gambar dan tetap terbuka selama menggambar — bisa digeser, nilai yang diisi (lebar, tinggi, azimuth, jari-jari, jumlah sisi…) langsung terlihat di pratinjau. Kolom kosong = ukuran mengikuti kursor. Titik diklik (snap berlaku) atau diketik; opsi diketik seperti AutoCAD (<b>T</b> dari tengah, <b>D</b> dimensi, <b>R</b> rotasi, <b>F</b> radius sudut, <b>2P</b>, <b>3P</b>, <b>I</b>/<b>C</b>/<b>E</b>, angka = jumlah sisi / jari-jari). Klik kanan / Enter = ulangi, Backspace = mundur satu titik, Esc = selesai. Hasil masuk layer aktif dengan nomor string & deskripsi dari kolom Str di toolbar.</p>
  <h4>Dialog melayang</h4>
  <p>Semua dialog pengaturan tidak lagi menutupi layar: bisa digeser lewat judulnya (posisi terakhir diingat), dan selama dialog terbuka Anda tetap bisa zoom, geser (seret kiri / tombol tengah), orbit, ganti arah pandang, menyalakan / mematikan layer, memilih objek, identifikasi dan ukur. Perintah yang mengubah data dikunci sampai dialog ditutup supaya parameter yang sedang diatur tidak berubah di belakangnya.</p>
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
  <h4>Menyimpan per layer (seperti Surpac)</h4>
  <p>Setiap layer terhubung ke filenya sendiri. Layer yang sudah diedit tetapi belum disimpan ditandai <b style="color:#f59e0b">●</b> di daftar layer dan di status bar. <b>Ctrl+S / LS</b> menyimpan layer aktif ke filenya. <b>Ctrl+Shift+S / LSA</b> menyimpan sebagai format lain: STR Surpac, DXF, Shapefile 3D (SHP+SHX+DBF), CSV atau GeoJSON. <b>SAVEALL</b> menyimpan semua layer yang berubah. Ikon disket di setiap layer juga bisa dipakai (Shift+klik = simpan sebagai). Saat keluar, MineGeo menampilkan daftar layer yang belum disimpan.</p>
  <h4>DTM & breakline</h4>
  <p>DTM dibuat dengan <b>Constrained Delaunay</b>: setiap string garis menjadi breakline sehingga tidak ada sisi segitiga yang memotong crest, toe, jalan, dll. Persilangan breakline dengan beda Z di atas toleransi dilaporkan sebagai <b>error</b> (lingkaran merah bernomor di layar, daftar di panel kanan, klik untuk zoom). Breakline yang error tidak dipakai sebagai constraint. Perbaiki stringnya, lalu buat ulang DTM. <b>DTM → Potong DTM</b> memotong permukaan tepat di garis polygon tanpa mengubah bentuk permukaan. Batas dipilih langsung dengan <b>klik polygon di layar</b>, lalu Enter. DTM <b>diperbarui otomatis</b> setiap kali string sumber atau batasnya diedit (bisa dimatikan di pengaturan DTM). Tombol <b>Vertex</b> (VTX) menampilkan titik vertex pada semua string.</p>
  <p>Klik tombol gaya di daftar DTM (mis. "Per level") untuk mengatur warna: <b>per level elevasi</b> dengan interval, gradasi, <b>kemiringan</b> (kelas derajat), atau satu warna. Garis segitiga bisa dipertegas dan diberi warna, dan shading membantu membaca relief. Legenda tampil di kiri atas.</p>
  <h4>Mencari perintah</h4>
  <p>Menu tersusun per fungsi: <b>File</b> (proyek & layer), <b>Data</b> (impor, data lapangan, ekspor), <b>Edit</b>, <b>Gambar</b>, <b>Titik & String</b>, <b>Modifikasi</b>, <b>DTM</b>, <b>Analisis</b>, <b>GIS & Citra</b>, <b>Tampilan</b>. Tombol toolbar mengikuti urutan yang sama. Tekan <b>Ctrl+K</b> (atau tombol <i>Cari perintah</i> di kanan atas) lalu ketik sebagian nama, misalnya “offset”, “boundary”, “foto”, atau singkatannya seperti RO, BND.</p>
  <h4>Foto udara (overlay desain)</h4>
  <p>Menu <b>GIS & Citra → Foto udara</b> (FOTO) membuka jendela terpisah. Buka foto drone (sudut bebas); posisi & sudut kamera awal dibaca dari EXIF/XMP (GPS, ketinggian, gimbal). Tambah <b>titik kontrol</b>: klik fitur di foto lalu ambil koordinatnya dari jendela desain (snap), klik vertex desain di foto, atau ketik X,Y,Z. <b>Hitung kamera</b> menyelesaikan posisi, heading, pitch, roll dan panjang fokus (minimal 4 titik, ideal 6–10 yang menyebar); selisih tiap titik ditampilkan dalam piksel. Kamera juga bisa diatur bebas dengan angka atau Shift/Alt + seret. Semua yang digambar / diedit di jendela desain langsung tampil di foto; objek terpilih disorot kuning. Kamera, titik kontrol & lokasi foto ikut tersimpan di proyek. <b>Simpan PNG</b> menghasilkan foto + overlay resolusi penuh.</p>
  <h4>DTM ke / dari Surpac</h4>
  <p><b>DTMSAVE</b> menyimpan DTM menjadi pasangan <b>.dtm + .str</b> (object 1, trisolation 1, dengan tetangga segitiga) yang bisa langsung dibuka di Surpac. DTM yang dibuat atau diedit tetapi belum disimpan ditandai ● seperti layer, dan ikut ditanyakan saat keluar. <b>TD</b> menghapus segitiga dengan klik atau kotak; <b>LONGTRI</b> menghapus segitiga panjang / tipis dari tepi luar. <b>DTMX</b> membuat layer baru berisi garis perpotongan dua DTM (string 1), polygon cut (2), fill (3), dan batas area tumpang tindih (4).</p>
  <h4>Data lapangan (Data Studio)</h4>
  <p>Menu <b>Impor → Data lapangan TXT</b> membuka tabel ala Excel seperti script Surpac Data Studio: mapping kolom String / Northing / Easting / Elevasi / Deskripsi, klik ganda atau langsung ketik untuk edit (Enter ↓, Tab →), Fill Down, Undo/Redo, cari, sisip / duplikat / hapus / pindah baris, cut-copy-paste (juga ke Excel), sortir kolom. Sel yang bukan angka ditandai merah. Tombol <b>Periksa</b> mencari koordinat ganda, lonjakan elevasi, nilai no-data (−999) dan kolom N/E tertukar. Hasil bisa disimpan kembali ke TXT, diekspor ke STR Surpac / CSV, atau langsung diimpor menjadi layer.</p>
  <h4>Citra & GIS</h4>
  <p><b>Panel</b>: tombol pin di judul panel menyembunyikan panel secara otomatis menjadi tab di tepi layar (muncul melayang saat disentuh kursor). Layer, DTM, Citra dan Properti juga bisa disembunyikan (tombol × di judul panel, tampilkan lagi dengan <b>Ctrl+B</b> atau menu Tampilan → Panel), diciutkan (klik panah / klik ganda judul), dilebarkan (seret tepi panel; klik ganda = lebar semula) dan diatur tingginya (seret batas antar panel). Pilih banyak layer / DTM / citra dengan <b>Ctrl+klik</b> atau <b>Shift+klik</b>, lalu <b>Delete</b>, tombol Hapus di judul panel, atau klik kanan untuk tampilkan / sembunyikan / hapus sekaligus.</p>
  <p><b>Urutan citra</b> diatur seperti layer: tombol ▲ ▼, seret baris, <b>Alt+↑/↓</b>, atau klik kanan. Paling atas di daftar = paling atas di peta.</p>
  <p><b>ORTHO</b> memuat GeoTIFF atau JPG/PNG dengan world file (.jgw/.pgw/.tfw). Citra tanpa georeferensi ditempatkan menutupi area data, lalu diluruskan dengan <b>GEOREF</b> (2 titik: klik di citra lalu posisi sebenarnya). Citra bisa ditampilkan datar atau di-drape ke DTM. GeoTIFF berukuran besar (puluhan ribu piksel, beberapa GB) dibaca per tile langsung dari disk: tampilan awal memakai overview, lalu bagian yang sedang dilihat dimuat tajam pada resolusi layar saat diperbesar. Untuk file sangat besar, GeoTIFF tiled dengan overview (COG) paling cepat. <b>SAT</b> mengunduh citra satelit (perlu internet dan zona UTM proyek); tile tersimpan di cache disk dan tile zoom lebih tinggi diunduh otomatis untuk area yang diperbesar. <b>OV</b> membuka jendela overlay vektor ala QGIS: pilih algoritma <b>Intersection</b> (irisan, atribut kedua layer digabung), <b>Union</b> (seluruh area dipecah di batas irisan, semua atribut), <b>Clip</b> (input dipotong batas polygon overlay, atribut input saja — berlaku untuk titik, garis dan polygon), <b>Difference</b> (bagian input di luar overlay) atau <b>Symmetrical Difference</b> (bagian yang tidak beririsan dari kedua layer). Layer input dan overlay masing-masing bisa dibatasi ke <b>objek terpilih</b>; pratinjau langsung di peta, elevasi dari string asal / drape DTM / tetap. Jendela ini (juga tabel atribut, LL dan panel lain) bisa diseret ke luar area peta dan diubah ukurannya dari sudut kanan-bawah. <b>ATTR</b> membuka tabel atribut (mis. atribut Shapefile): mode edit → klik sekali sel untuk mengisi (Enter = turun, Tab = kolom berikut), tambah / ubah / hapus kolom, kalkulator kolom ($area, $length, $z, kondisi, teks), pilih dengan ekspresi, statistik, ekspor CSV — atribut ikut tersimpan ke proyek dan ke .shp. <b>SELIN</b> (tombol ⊡) memilih objek di dalam polygon terpilih.</p>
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
    <p>Author: Darma Setiawan<br>WA: 085706760859<br>Email: darma.setiawan@gorontalominerals.com</p>
    <p class="muted">Gratis • berjalan offline di Windows 10/11 • Lisensi GPL-3.0</p>
    <p class="muted small">Membaca DWG memakai LibreDWG (GPL-3.0, Free Software Foundation) melalui libredwg-web.</p>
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
      { value: 'elev', label: 'Gradasi elevasi' }, { value: 'slope', label: 'Kemiringan (slope, derajat)' }, { value: 'faces', label: 'Per sisi — atas / samping / bawah beda nada (untuk solid)' }] },
    { key: 'palette', label: 'Palet warna', type: 'select', value: st.palette, options: pal, show: v => v.color === 'band' || v.color === 'elev' },
    { key: 'interval', label: 'Interval level (m), 0 = otomatis', type: 'number', value: st.interval, step: 'any', show: v => v.color === 'band' },
    { key: 'slopeClasses', label: 'Batas kelas kemiringan (derajat, pisahkan koma)', value: (st.slopeClasses || DTM_DEFAULT.slopeClasses).join(', '), show: v => v.color === 'slope', hint: 'Contoh: 5, 10, 15, 20, 30, 45, 60' },
    { key: 'single', label: 'Warna permukaan', type: 'color', value: st.single, show: v => v.color === 'single' || v.color === 'faces' },
    { key: 'outline', label: 'Garis tepi bentuk (sudut antar segitiga > 25°)', type: 'checkbox', value: !!st.outline },
    { key: 'faces', label: 'Tampilkan permukaan (isi segitiga)', type: 'checkbox', value: st.faces !== false },
    { key: 'shading', label: 'Shading (bayangan cahaya)', type: 'select', value: !st.shade ? 'none' : st.flat === false ? 'smooth' : 'flat', options: [
      { value: 'flat', label: 'Faceted per segitiga — tegas seperti Surpac' }, { value: 'smooth', label: 'Halus' }, { value: 'none', label: 'Tanpa shading (warna rata)' }] },
    { key: 'opacity', label: 'Opasitas permukaan (0.05 – 1)', type: 'number', value: st.opacity ?? 1, step: 'any' },
    { key: 'edges', label: 'Tampilkan garis segitiga (TIN)', type: 'checkbox', value: st.edges },
    { key: 'edgeColor', label: 'Warna garis segitiga', type: 'color', value: st.edgeColor, show: v => v.edges },
    { key: 'edgeOpacity', label: 'Ketegasan garis segitiga (0.05 – 1)', type: 'number', value: st.edgeOpacity, step: 'any', show: v => v.edges },
    ...(d.source ? [{ key: 'auto', label: 'Perbarui otomatis bila string sumber / batas diedit', type: 'checkbox', value: d.source.auto !== false }] : []),
    { key: 'all', label: 'Terapkan juga ke semua DTM lain', type: 'checkbox', value: false }
  ], { okText: 'Terapkan', wide: true });
  if (!v) return;
  const classes = String(v.slopeClasses || '').split(/[,; ]+/).map(Number).filter(x => isFinite(x) && x > 0).sort((a, b) => a - b);
  const patch = { color: v.color, palette: v.palette || st.palette, interval: v.interval > 0 ? v.interval : 0, single: v.single || st.single,
    faces: v.faces, shade: v.shading !== 'none', flat: v.shading === 'flat', opacity: Math.max(0.05, Math.min(1, v.opacity || 1)), edges: v.edges, edgeColor: v.edgeColor || st.edgeColor,
    edgeOpacity: Math.max(0.05, Math.min(1, v.edgeOpacity || 0.55)), outline: !!v.outline, slopeClasses: classes.length ? classes : st.slopeClasses };
  if (d.source && v.auto !== undefined) d.source.auto = v.auto;
  const targets = v.all ? S.project.dtms : [d];
  targets.forEach(x => { x.style = { ...dtmStyle(x), ...patch }; });
  S.dirty = true; emit('visual');
}


// ================= SIMPAN PER LAYER (seperti Surpac) =================
// opsi umum penulis format (warna per string, sistem koordinat untuk KML / GPX / .prj)
async function exportOpts(fmt, kind, name) {
  const o = { kind, name, colorOf: (ly, it) => { try { return effStyle(ly, it).color; } catch { return ly.color; } }, crs: S.project.crs || null, version: S.appVersion || '' };
  if (CV.NEEDS_CRS.has(fmt) && !o.crs) {
    o.crs = await crsDialog();
    if (!o.crs) throw new Error('Zona UTM proyek belum diatur (dibutuhkan untuk KML / GPX)');
  }
  return o;
}
// tulis hasil buildExport ke disk; mengembalikan path yang benar-benar ditulis
async function writeBuilt(res, path) {
  if (!api) {
    const text = res.kind === 'text' ? res.text : res.kind === 'dwg' ? res.dxf : (res.files.find(f => f.text) || {}).text || '';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = String(path).split(/[\\/]/).pop(); a.click(); return path;
  }
  // .prj pendamping DXF / DWG (sistem koordinat untuk ArcGIS) — gagal menulis .prj tidak menggagalkan ekspor
  const prjSide = async (p) => { if (res.prj && p && api.saveFile) { try { await api.saveFile({ path: String(p).replace(/\.[^.\\/]+$/, '') + '.prj', text: res.prj }); } catch { } } return p; };
  if (res.kind === 'text') return prjSide(await api.saveFile({ path, text: res.text }));
  if (res.kind === 'siblings') { const w = await api.writeSiblings(path, res.files); return w[0] || path; }
  if (res.kind === 'dwg') return prjSide(await writeDwg(res.dxf, path));
  throw new Error('Jenis keluaran tidak dikenal');
}
// DWG: DXF dibuat MineGeo lalu diubah ODA File Converter (gratis) menjadi DWG AutoCAD 2018
async function writeDwg(dxf, path, quiet = false) {
  if (!api?.cadWriteDwg) throw new Error('Ekspor DWG hanya di aplikasi desktop');
  let odaPath = null; try { odaPath = localStorage.getItem('mg-oda-path') || null; } catch { }
  let ver = 'ACAD2018'; try { ver = localStorage.getItem('mg-dwg-ver') || ver; } catch { }
  let r = await api.cadWriteDwg(dxf, path, { odaPath, version: ver });
  if (r.ok) return r.path || path;
  const dxfPath = String(path).replace(/\.dwg$/i, '') + '.dxf';
  if (quiet) { await api.saveFile({ path: dxfPath, text: dxf }); return dxfPath; }
  const go = await message('Menulis DWG membutuhkan ODA File Converter', `<p>Format DWG adalah format tertutup milik Autodesk. MineGeo membuat gambar CAD lengkap lalu mengubahnya ke DWG memakai <b>ODA File Converter</b> (gratis dari opendesign.com).</p>
    <p class="muted">${r.noOda ? 'ODA File Converter belum terpasang / tidak ditemukan di Program Files\\ODA.' : esc(r.error || '')}</p>
    <p>Pilihan: pasang ODA File Converter lalu ulangi, pilih lokasi <code>ODAFileConverter.exe</code>, atau simpan sebagai <b>DXF</b> (dibuka langsung oleh AutoCAD, Civil 3D, Surpac, QGIS, Global Mapper).</p>`,
    { buttons: [{ label: 'Batal', value: null }, { label: 'Simpan DXF saja', value: 'dxf' }, { label: 'Pilih ODAFileConverter.exe…', primary: true, value: 'pick' }] });
  if (go === 'dxf') { await api.saveFile({ path: dxfPath, text: dxf }); toast('Disimpan sebagai DXF: ' + dxfPath.split(/[\\/]/).pop(), 'warn'); return dxfPath; }
  if (go !== 'pick') throw new Error('Dibatalkan');
  const ex = await api.pickPath({ title: 'Pilih ODAFileConverter.exe', filters: [{ name: 'Program', extensions: ['exe', '*'] }] });
  if (!ex) throw new Error('Dibatalkan');
  try { localStorage.setItem('mg-oda-path', ex.path); } catch { }
  r = await api.cadWriteDwg(dxf, path, { odaPath: ex.path, version: ver });
  if (!r.ok) throw new Error('ODA File Converter gagal: ' + (r.error || ''));
  return r.path || path;
}
async function writeLayer(ly, path, fmt) {
  const o = await exportOpts(fmt, 'layer', ly.name);
  // Shapefile asal: jenis geometri utama tetap ditulis ke file asal; jenis lain (mis. garis baru di layer polygon) ke file _line / _poly / _point
  if (fmt === 'shp' && ly.file?.kind && ly.file.path === path) o.shpMainKind = ly.file.kind;
  const res = CV.buildExport(fmt, { layers: [ly] }, o);
  if (fmt === 'shp' && res.files && res.files.some(f => /^_(line|poly|point)\./.test(f.ext))) toast(`Layer "${ly.name}" berisi beberapa jenis geometri — ${o.shpMainKind ? 'jenis asal tetap di file asal, jenis lain' : 'tiap jenis'} disimpan ke file terpisah (${[...new Set(res.files.map(f => (f.ext.match(/^_(line|poly|point)/) || [])[1]).filter(Boolean))].map(k => '_' + k).join(', ')})`, 'warn');
  return writeBuilt(res, path);
}
const stripExt = (n) => n.replace(/\.[^.]+$/, '');
export async function saveLayer(id, as = false, target = null) {
  const ly = getLayer(id ?? S.activeLayerId) || activeLayer();
  if (!ly) return false;
  let fmt = ly.file?.format, path = ly.file?.path, after = 'relink';
  if (target) { path = target.path; fmt = target.fmt || fmt || 'str'; after = target.after || 'relink'; }   // lokasi sudah ditentukan (mis. uji otomatis)
  else if (as || !path || !fmt || !api) {
    const v = await form(`Simpan layer "${ly.name}"`, [
      { key: 'fmt', label: 'Format file', type: 'select', value: fmt || 'str', options: Object.entries(FORMATS).map(([value, f]) => ({ value, label: f.label })) },
      ...(as && path ? [{ key: 'after', label: 'Setelah disimpan', type: 'select', value: (() => { try { return localStorage.getItem('mg-saveas-mode') || 'newlayer'; } catch { return 'newlayer'; } })(), options: [
        { value: 'newlayer', label: 'Buka file baru sebagai layer baru — layer & file asli tetap utuh' },
        { value: 'relink', label: 'Pindahkan layer ini ke file baru (nama layer ikut file baru)' }] }] : []),
      { key: 'p', type: 'html', html: '<p class="muted">File asli tidak pernah ditimpa oleh Simpan sebagai. Shapefile: garis, polygon tertutup dan titik ditulis sebagai file terpisah (_line, _poly, _point) bila layer berisi lebih dari satu jenis. KML / GPX memakai lintang-bujur WGS84 dari zona UTM proyek. DWG ditulis lewat ODA File Converter (gratis).</p>' }
    ], { okText: 'Pilih lokasi…' });
    if (!v) return false;
    fmt = v.fmt;
    if (v.after) { after = v.after; try { localStorage.setItem('mg-saveas-mode', after); } catch { } }
    const ext = FORMATS[fmt].ext;
    const def = (path ? stripExt(path.split(/[\\/]/).pop()) : ly.name.replace(/[\\/:*?"<>|]/g, '_')) + '.' + ext;
    if (api) {
      path = await api.saveFile({ defaultPath: def, filters: [{ name: FORMATS[fmt].label, extensions: [ext] }], pickOnly: true, title: 'Simpan layer' });
      if (!path) return false;
    } else path = def;
  }
  const oldPath = ly.file?.path || null, oldName = ly.name;
  try {
    if (as && oldPath && after === 'newlayer' && String(path).toLowerCase() === String(oldPath).toLowerCase()) { toast('Simpan sebagai: pilih nama file lain — file asli tidak ditimpa', 'warn'); return false; }
    const p = await writeLayer(ly, path, fmt);
    if (fmt === 'dwg' && /\.dxf$/i.test(p || '')) { path = p; fmt = 'dxf'; }
    if (as && oldPath && after === 'newlayer') {
      // layer asli & tautan file aslinya tidak disentuh; file baru menjadi layer baru yang terpisah
      const c = structuredClone(ly);
      c.id = newId(); for (const it of c.items) it.id = newId();
      delete c.locked; delete c.contour; delete c.savedSig; delete c.savedAttr;
      const stem = stripExt(String(path).split(/[\\/]/).pop()) || ly.name + ' (baru)';
      c.name = S.project.layers.some(l => l.name === stem) ? copyName(stem, new Set(S.project.layers.map(l => l.name))) : stem;
      c.file = { path, format: fmt };
      S.project.layers.splice(S.project.layers.indexOf(ly) + 1, 0, c);
      markClean(c); S.activeLayerId = c.id; S.sel = []; S.dirty = true;
      emit('changed'); emit('layers-saved'); emit('selection');
      const fname = (p || path).split(/[\\/]/).pop();
      toast(`Disimpan sebagai ${fname} — dibuka sebagai layer baru "${c.name}". Layer "${ly.name}" tetap terhubung ke ${String(oldPath).split(/[\\/]/).pop()}.`, 'ok');
      emit('log', `Simpan sebagai: ${path} → layer baru "${c.name}" (layer "${ly.name}" tetap ${oldPath})`);
      return true;
    }
    ly.file = { path, format: fmt };
    // Simpan sebagai: layer kini terhubung ke file baru dan namanya mengikuti nama file baru; file asli tidak diubah
    const renamed = (as || !oldPath) && path !== oldPath;
    if (renamed) { const stem = stripExt(String(path).split(/[\\/]/).pop()); if (stem) ly.name = freeName(stem, S.project.layers, ly); }
    markClean(ly);
    S.dirty = true;
    emit('layers-saved');
    const fname = (p || path).split(/[\\/]/).pop();
    toast(renamed && oldPath ? `Disimpan sebagai ${fname} — layer "${oldName}" sekarang bernama "${ly.name}" dan terhubung ke file baru. File asli tidak diubah.` : `Layer "${ly.name}" disimpan → ${fname}`, 'ok');
    emit('log', renamed && oldPath ? `Simpan sebagai: ${oldPath} → ${path} (layer "${oldName}" → "${ly.name}")` : `Layer disimpan: ${path}`);
    return true;
  } catch (e) { if (e.message !== 'Dibatalkan') toast('Gagal menyimpan: ' + e.message, 'error'); return false; }
}
export async function saveAllLayers() {
  const dl = dirtyLayers();
  if (!dl.length) { toast('Semua layer sudah tersimpan', 'ok'); return; }
  for (const l of dl) { if (!(await saveLayer(l.id))) return; }
}
export { isDirty, dirtyLayers, markClean };

// ================= DTM: bangun dari sumber + perbarui otomatis =================
function srcBoundaries(src) {
  const polys = [];
  (src.bndIds || []).forEach((id, k) => {
    let found = null;
    for (const l of S.project.layers) { const it = l.items.find(i => i.id === id); if (it) { found = it; break; } }
    if (found && found.closed && found.pts.length > 2) polys.push(found.pts.map(p => [p[0], p[1], +p[2] || 0]));
    else if (src.bndPolys && src.bndPolys[k]) polys.push(src.bndPolys[k]);
  });
  return polys;
}
// string sumber DTM (untuk .str Surpac yang mempertahankan struktur string): layer sumber DTM bila masih ada,
// atau string asli dari file .str saat DTM diimpor
export function dtmSourceStrings(d) {
  // sumber dari layer (DTM dibuat dari layer menyimpan layerIds; src 'dtm' = DTM turunan DTM lain)
  if (d.source && d.source.src !== 'dtm' && Array.isArray(d.source.layerIds)) {
    const out = [];
    // seluruh string layer sumber dengan urutan, nomor string, deskripsi & tertutup asli (termasuk yang disembunyikan /
    // layer yang tidak tampil) sehingga .str hasil Simpan DTM sama dengan file sumbernya
    for (const id of d.source.layerIds) { const l = getLayer(id); if (!l) continue; for (const it of l.items) if (it.pts.length) out.push({ sn: it.sn, type: it.type, closed: it.closed, pts: it.pts }); }
    if (out.length) return out;
  }
  return d.srcStrings || null;
}
export function sourceSig(src) {
  const parts = (src.layerIds || []).map(id => { const l = getLayer(id); return l ? layerSig(l) : 'x'; });
  const b = srcBoundaries(src).map(pl => layerSig({ items: [{ sn: 0, closed: true, type: 'line', pts: pl }] }));
  return parts.join('|') + '#' + b.join('|');
}
export function buildDTMFromSource(src) {
  const points = [], lines = [];
  for (const id of src.layerIds) getLayer(id)?.items.forEach(it => {
    if (src.bndIds && src.bndIds.includes(it.id)) return;   // batas tidak dijadikan data permukaan
    if (src.brk && it.type === 'line' && it.pts.length > 1) lines.push({ pts: it.pts, closed: it.closed, hard: true });
    else it.pts.forEach(p => points.push(p));
  });
  const r = buildCDT(points, lines, { ztol: src.ztol > 0 ? src.ztol : 0.01 });
  let res = compact(r.pts, filterTris(r.pts, r.tris, { maxEdge: src.maxEdge }));
  const polys = srcBoundaries(src);
  if (polys.length) { const c = clipDTMExact(res, polys, src.bmode || 'inside'); res = { pts: c.pts, tris: c.tris }; r.errors.push(...c.errors); }
  return { ...res, errors: r.errors, stats: r.stats };
}
let autoBusy = false;
export async function autoUpdateDTMs() {
  if (autoBusy) return; autoBusy = true;
  try {
    let n = 0;
    for (let i = 0; i < S.project.dtms.length; i++) {
      const d = S.project.dtms[i];
      if (!d.source || d.source.auto === false) continue;
      const sig = sourceSig(d.source);
      if (sig === d.srcSig) continue;
      // layer sumber sudah dihapus semua → DTM dipertahankan apa adanya (tanpa pesan galat berulang tiap perubahan)
      const ids = d.source.layerIds || []; if (ids.length && !ids.some(id => S.project.layers.some(l => l.id === id))) { d.srcSig = sig; continue; }
      try {
        const r = buildDTMFromSource(d.source);
        if (!r.tris.length) continue;
        const nd = { ...d, pts: r.pts, tris: r.tris, srcSig: sig };   // objek baru -> cache indeks ikut diperbarui
        S.project.dtms[i] = nd; n++;
        S.dtmErrors = r.errors.map((e, k) => ({ ...e, n: k + 1 }));
      } catch (e) { d.srcSig = sig; toast(`DTM "${d.name}": ${trS(e.message)}`, 'error'); }   // sekali per perubahan sumber
    }
    const nc = refreshContours();
    if (nc) emit('changed');
    if (n) { emit('visual'); emit('dtm-errors'); toast(`${n} DTM diperbarui otomatis mengikuti perubahan string${S.dtmErrors.filter(e => !e.warn).length ? ` — ${S.dtmErrors.filter(e => !e.warn).length} error breakline` : ''}`, 'ok'); }
  } finally { autoBusy = false; }
}

export const polyAreaOf = (pts) => polyArea(pts);

// =====================================================================
// MODIFIKASI (putar, skala, cermin, pindah 2 titik, offset ala Surpac)
// =====================================================================
import * as MOD from './modify.js';
import { dtmIntersection, polygonOverlay } from './dtmops.js';
import * as IMG from './imagery.js';
import * as DS from './datastudio.js';
import { openDataStudio } from './datastudio.js';

// ---------- pratinjau langsung (ghost) untuk perintah modifikasi: berubah setiap angka diketik / kursor bergerak ----------
export const preview = { items: null, base: null, line: null, info: '' };
export function setPreview(items, extra = {}) { preview.items = items; preview.base = extra.base || null; preview.line = extra.line || null; preview.ref = extra.ref || null; preview.info = extra.info || ''; emit('preview'); }
export function clearPreview() { preview.items = null; preview.base = null; preview.line = null; preview.ref = null; preview.info = ''; emit('preview'); }
const cloneGeo = (a) => a.map(({ item }) => ({ type: item.type, closed: item.closed, pts: item.pts.map(p => p.slice()) }));
async function basePointDialog(title, list) {
  const c = MOD.centroidOf(list.map(x => x.item || x));
  const v = await form(title, [
    { key: 'bp', label: 'Titik dasar', type: 'select', value: 'pick', options: [{ value: 'pick', label: 'Klik di layar (snap aktif)' }, { value: 'cent', label: 'Titik tengah objek terpilih' }, { value: 'type', label: 'Ketik koordinat' }] },
    { key: 'x', label: 'X', type: 'number', value: c[0].toFixed(3), step: 'any', show: v => v.bp === 'type' },
    { key: 'y', label: 'Y', type: 'number', value: c[1].toFixed(3), step: 'any', show: v => v.bp === 'type' },
    { key: 'z', label: 'Z', type: 'number', value: c[2].toFixed(3), step: 'any', show: v => v.bp === 'type' }
  ], { okText: 'Lanjut', onChange: (x) => setPreview(null, { base: x.bp === 'cent' ? c : x.bp === 'type' && isFinite(x.x) && isFinite(x.y) ? [x.x, x.y, x.z || 0] : null }) });
  clearPreview();
  if (!v) return null;
  if (v.bp === 'cent') return c;
  if (v.bp === 'type') return [v.x, v.y, v.z || 0];
  return await T.pickPoint('Klik titik dasar');
}
export async function moveSel(preset = null) {
  const a = await ensureSel('Geser ΔXYZ'); if (!a.length) return;
  const orig = cloneGeo(a);
  const show = (x) => { const dx = x.dx || 0, dy = x.dy || 0, dz = x.dz || 0; setPreview(orig.map(o => ({ ...o, pts: o.pts.map(p => [p[0] + dx, p[1] + dy, (+p[2] || 0) + dz]) })), { info: `Geser ΔX ${fD(dx)}  ΔY ${fD(dy)}  ΔZ ${fD(dz)}` }); };
  const v = preset || await form(`Geser ${a.length} string`, [
    { key: 'dx', label: 'ΔX (m)', type: 'number', value: 0, step: 'any' }, { key: 'dy', label: 'ΔY (m)', type: 'number', value: 0, step: 'any' }, { key: 'dz', label: 'ΔZ (m)', type: 'number', value: 0, step: 'any' }
  ], { okText: 'Geser', onChange: show });
  clearPreview();
  if (!v) return;
  checkpoint(); E.moveItems(a, v.dx || 0, v.dy || 0, v.dz || 0); emit('changed'); emit('selection');
}
// ---- PUTAR & SKALA interaktif ala AutoCAD: titik dasar diklik, lalu sudut / faktor mengikuti kursor (real time) atau
// diketik di baris perintah. Enter = pakai nilai saat ini. Opsi: C = salin, R = referensi, Shift = kelipatan.
const R2D = 180 / Math.PI;
const numOf = (t) => { const v = parseFloat(String(t).trim().replace(',', '.')); return /^[-+]?\d*[.,]?\d+(e[-+]?\d+)?$/i.test(String(t).trim()) && isFinite(v) ? v : null; };
async function pickBase(cmd, a) {
  const c = MOD.centroidOf(a.map(x => x.item));
  setPreview(null, { base: c, info: `${cmd}: klik titik dasar (snap) / ketik x,y[,z] / Enter = pusat objek terpilih` });
  const b = await T.pickPoint(`${cmd}  titik dasar — klik / ketik x,y / Enter = pusat objek`, null, { onEnter: () => c.slice() });
  if (!b) clearPreview(); else setPreview(null, { base: b, info: `${cmd}: titik dasar ${fC(b[0])}, ${fC(b[1])}` });
  return b;
}
export async function rotateSel(preset = null) {
  const a = await ensureSel('Putar'); if (!a.length) return;
  const base = preset?.base || await pickBase(preset?.refFirst ? 'ROTATE REFERENSI' : 'ROTATE', a); if (!base) return;
  const orig = cloneGeo(a);
  let copy = !!preset?.copy, ref = 0, refPt = null, last = 0, lastQ = null, lastShift = false;
  const norm = (g) => ((g % 360) + 540) % 360 - 180;
  const angOf = (q) => Math.atan2(q[1] - base[1], q[0] - base[0]) * R2D;
  const rot = (ang) => orig.map(o => { const g = { ...o, pts: o.pts.map(p => p.slice()) }; MOD.rotateItems([g], base, ang); return g; });
  const help = () => refPt ? `klik titik tujuan (snap) / ketik sudut arah baru • C salin • R referensi ulang` : `ketik sudut + Enter • C salin • R referensi (titik pusat + titik kedua) • Shift = kelipatan 15°`;
  const show = (ang, q) => {
    last = ang;
    const info = refPt
      ? `Referensi ${fD(norm(ref))}° → arah baru ${fD(norm(ref + ang))}°  =  putar ${fD(ang)}°${copy ? ' • SALIN' : ''}  —  ${help()}`
      : `Putar ${fD(ang)}° ${ang >= 0 ? 'berlawanan' : 'searah'} jarum jam${copy ? ' • SALIN' : ''}  —  ${help()}`;
    setPreview(rot(ang), { base, line: q ? [base, q] : null, ref: refPt ? [base, refPt] : null, info });
  };
  // R: titik pertama referensi = titik pusat, cukup klik titik kedua (mis. ujung tepi objek). P = dua titik bebas.
  const pickRef = async () => {
    const r2 = await T.pickPoint('ROTATE referensi — klik titik referensi kedua (arah awal, snap ke vertex objek); titik pertama = titik pusat [P = dua titik bebas]', (q) => setPreview(rot(0), { base, line: [base, q], info: `Arah referensi ${fD(norm(angOf(q)))}° — klik titik pada objek yang akan diputar` }), { onText: (t) => t.trim().toUpperCase() === 'P' ? { free: true } : undefined });
    if (!r2) return false;
    if (r2.free) {
      const p1 = await T.pickPoint('ROTATE referensi — klik titik pertama arah acuan'); if (!p1) return false;
      const p2 = await T.pickPoint('ROTATE referensi — klik titik kedua arah acuan', (q) => setPreview(rot(0), { base, line: [p1, q], info: `Arah acuan ${fD(norm(Math.atan2(q[1] - p1[1], q[0] - p1[0]) * R2D))}°` })); if (!p2) return false;
      ref = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * R2D; refPt = [base[0] + Math.cos(ref / R2D) * Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), base[1] + Math.sin(ref / R2D) * Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), base[2]];
      return true;
    }
    if (Math.hypot(r2[0] - base[0], r2[1] - base[1]) < 1e-9) { toast('Titik referensi tidak boleh sama dengan titik pusat', 'warn'); return pickRef(); }
    ref = angOf(r2); refPt = r2.slice(0, 3); return true;
  };
  if (preset?.refFirst && preset?.ang === undefined) { if (!(await pickRef())) { clearPreview(); return; } show(0); }
  let ang = preset?.ang;
  while (ang === undefined) {
    const r = await T.pickPoint(refPt
      ? `ROTATE  titik tujuan — klik titik arah baru (snap) / ketik sudut arah baru (°) [C = salin${copy ? ' ✓' : ''}, R = referensi ulang]`
      : `ROTATE  sudut putar — gerakkan kursor / ketik sudut (°, + = berlawanan jarum jam) [C = salin${copy ? ' ✓' : ''}, R = referensi]`, (q, e) => {
      let g = angOf(q) - ref; if (e.shiftKey) g = Math.round(g / 15) * 15;
      lastShift = !!e.shiftKey; lastQ = q; show(+norm(g).toFixed(9), q);
    }, { onText: (t) => { const u = t.trim().toUpperCase(); if (u === 'C') { copy = !copy; show(last, lastQ); return 'keep'; } if (u === 'R') return { refMode: true }; const n = numOf(t); return n === null ? undefined : { ang: refPt ? norm(n - ref) : n }; }, onEnter: () => ({ ang: last }) });
    if (!r) { clearPreview(); return; }
    if (r.refMode) { if (!(await pickRef())) { clearPreview(); return; } show(0); continue; }
    if (r.ang !== undefined) ang = r.ang;
    else if (lastShift && lastQ && Math.hypot(r[0] - lastQ[0], r[1] - lastQ[1]) < 1e-6) ang = last;   // snap Shift kelipatan 15°
    else if (Math.hypot(r[0] - base[0], r[1] - base[1]) < 1e-9) { toast('Titik tujuan sama dengan titik pusat — klik titik lain', 'warn'); continue; }
    else ang = norm(angOf(r) - ref);   // presisi penuh dari titik yang diklik / diketik (snap vertex)
  }
  clearPreview();
  if (!isFinite(ang)) return;
  checkpoint();
  if (copy) { const made = a.map(({ layer, item }) => { const g = { ...item, pts: item.pts.map(p => p.slice()) }; MOD.rotateItems([g], base, ang); return { layer, item: addItem(layer, { ...g }) }; }); setSel(made); }
  else MOD.rotateItems(a.map(x => x.item), base, ang);
  emit('changed'); emit('selection'); toast(`${a.length} objek ${copy ? 'disalin & ' : ''}diputar ${fD(Math.abs(ang))}° ${ang >= 0 ? 'berlawanan' : 'searah'} jarum jam${refPt ? ` (referensi ${fD(norm(ref))}° → ${fD(norm(ref + ang))}°)` : ''}`, 'ok');
  return ang;
}
export function rotateRef() { return rotateSel({ refFirst: true }); }
export async function scaleSel(preset = null) {
  const a = await ensureSel('Skala'); if (!a.length) return;
  const base = preset?.base || await pickBase('SCALE', a); if (!base) return;
  const orig = cloneGeo(a);
  // jarak acuan: kursor di vertex terjauh dari titik dasar = faktor 1 (seperti menarik pegangan di AutoCAD)
  let R0 = 0; for (const o of orig) for (const p of o.pts) R0 = Math.max(R0, Math.hypot(p[0] - base[0], p[1] - base[1]));
  if (!(R0 > 0)) R0 = 1;
  let copy = !!preset?.copy, sz = !!preset?.z, last = 1, refLen = null, lastQ = null;
  const sc = (f) => orig.map(o => { const g = { ...o, pts: o.pts.map(p => p.slice()) }; MOD.scaleItems([g], base, f, sz); return g; });
  const show = (f, q) => { last = f; setPreview(sc(f), { base, line: q ? [base, q] : null, info: `Skala × ${fD(f)}${sz ? ' (termasuk Z)' : ''}${copy ? ' • SALIN' : ''}${refLen ? ` • referensi ${fD(refLen)} m` : ''}  —  ketik ${refLen ? 'panjang baru' : 'faktor'} + Enter • C salin • Z elevasi • R referensi • Shift = kelipatan 0,1` }); };
  let f = preset?.f;
  while (f === undefined) {
    const r = await T.pickPoint(`SCALE  ${refLen ? 'panjang baru' : 'faktor skala'} — gerakkan kursor / ketik angka [C = salin${copy ? ' ✓' : ''}, Z = elevasi${sz ? ' ✓' : ''}, R = referensi]`, (q, e) => {
      const d = Math.hypot(q[0] - base[0], q[1] - base[1]); let k = refLen ? d / refLen : d / R0;
      if (e.shiftKey) k = Math.max(0.1, Math.round(k * 10) / 10);
      lastQ = q; show(+k.toFixed(6), q);
    }, { onText: (t) => { const u = t.trim().toUpperCase(); if (u === 'C') { copy = !copy; show(last); return 'keep'; } if (u === 'Z') { sz = !sz; show(last); return 'keep'; } if (u === 'R') return { refMode: true }; const n = numOf(t); return n === null || !(n > 0) ? undefined : { f: refLen ? n / refLen : n }; }, onEnter: () => ({ f: last }) });
    if (!r) { clearPreview(); return; }
    if (r.refMode) {
      const p1 = await T.pickPoint('SCALE referensi — klik titik pertama panjang acuan'); if (!p1) { clearPreview(); return; }
      const p2 = await T.pickPoint('SCALE referensi — klik titik kedua panjang acuan', (q) => setPreview(sc(1), { base, line: [p1, q], info: `Panjang acuan ${fD(Math.hypot(q[0] - p1[0], q[1] - p1[1]))} m` })); if (!p2) { clearPreview(); return; }
      refLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || null; continue;
    }
    if (r.f !== undefined) f = r.f;
    else if (lastQ && Math.hypot(r[0] - lastQ[0], r[1] - lastQ[1]) < 1e-6) f = last;
    else f = Math.hypot(r[0] - base[0], r[1] - base[1]) / (refLen || R0);
  }
  clearPreview();
  if (!(f > 0)) return;
  checkpoint();
  if (copy) { const made = a.map(({ layer, item }) => { const g = { ...item, pts: item.pts.map(p => p.slice()) }; MOD.scaleItems([g], base, f, sz); return { layer, item: addItem(layer, { ...g }) }; }); setSel(made); }
  else MOD.scaleItems(a.map(x => x.item), base, f, sz);
  emit('changed'); emit('selection'); toast(`${a.length} objek ${copy ? 'disalin & ' : ''}diskala × ${fD(f)}${sz ? ' (termasuk Z)' : ''}`, 'ok');
  return f;
}
export async function mirrorSel(preset = null) {
  const a = await ensureSel('Cermin'); if (!a.length) return;
  const v = preset || await form(`Cermin ${a.length} objek (MIRROR)`, [{ key: 'keep', label: 'Pertahankan objek asli (buat salinan cermin)', type: 'checkbox', value: true }], { okText: 'Pilih garis cermin…' });
  if (!v) return;
  const orig = cloneGeo(a);
  const A = v.A || await T.pickPoint('Klik titik pertama garis cermin'); if (!A) return;
  const B = v.B || await T.pickPoint('Klik titik kedua garis cermin — hasil cermin tampil mengikuti kursor', (q) => {
    if (Math.hypot(q[0] - A[0], q[1] - A[1]) < 1e-9) return;
    setPreview(orig.map(o => ({ ...o, pts: MOD.mirrorPoints(o.pts, A, q) })), { line: [A, q], info: 'Garis cermin' });
  });
  clearPreview();
  if (!B) return;
  checkpoint();
  if (v.keep) { const made = a.map(({ layer, item }) => { const it = addItem(layer, { ...item, pts: MOD.mirrorPoints(item.pts, A, B) }); return { layer, item: it }; }); setSel(made); }
  else a.forEach(({ item }) => { item.pts = MOD.mirrorPoints(item.pts, A, B); });
  emit('changed'); emit('selection');
}
export async function move2pt(copy = false, preset = null) {
  const a = await ensureSel(copy ? 'Salin' : 'Pindah'); if (!a.length) return;
  const orig = cloneGeo(a);
  const A = preset?.A || await T.pickPoint('Klik titik dasar (dari)'); if (!A) return;
  const B = preset?.B || await T.pickPoint('Klik titik tujuan (ke) — objek mengikuti kursor', (q) => {
    const dx = q[0] - A[0], dy = q[1] - A[1];
    setPreview(orig.map(o => ({ ...o, pts: o.pts.map(p => [p[0] + dx, p[1] + dy, p[2]]) })), { line: [A, q], info: `ΔX ${fD(dx)}  ΔY ${fD(dy)}` });
  });
  if (!B) { clearPreview(); return; }
  const show = (x) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = x.z ? B[2] - A[2] : 0; setPreview(orig.map(o => ({ ...o, pts: o.pts.map(p => [p[0] + dx, p[1] + dy, (+p[2] || 0) + dz]) })), { line: [A, B], info: `ΔX ${fD(dx)}  ΔY ${fD(dy)}${dz ? '  ΔZ ' + fD(dz) : ''}${x.copy ? ' (salin)' : ''}` }); };
  const v = preset || await form('Pindah dengan 2 titik', [{ key: 'z', label: 'Ikut pindahkan elevasi (ΔZ)', type: 'checkbox', value: false }, { key: 'copy', label: 'Salin (objek asli tetap)', type: 'checkbox', value: copy }], { okText: 'Pindah', onChange: show });
  clearPreview();
  if (!v) return;
  checkpoint();
  const dx = B[0] - A[0], dy = B[1] - A[1], dz = v.z ? B[2] - A[2] : 0;
  if (v.copy) { const made = a.map(({ layer, item }) => ({ layer, item: addItem(layer, { ...item, pts: item.pts.map(p => [p[0] + dx, p[1] + dy, (+p[2] || 0) + dz, p[3]]) }) })); setSel(made); }
  else E.moveItems(a, dx, dy, dz);
  emit('changed'); emit('selection'); toast(`Dipindah ΔX ${fD(dx)} ΔY ${fD(dy)}${dz ? ' ΔZ ' + fD(dz) : ''}`, 'ok');
}
// offset seperti Surpac: jarak + (ΔZ | grade | sudut), sisi dipilih dengan klik, bisa berulang (jenjang)
export async function offsetSel() {
  let s = selected();
  if (!s || s.item.type !== 'line' || s.item.pts.length < 2) { S.sel = []; const a = await ensureSel('Offset', it => it.type === 'line' && it.pts.length > 1); s = a[a.length - 1]; if (!s) return; }
  // pratinjau: garis offset dihitung ulang setiap nilai berubah (jarak, ΔZ / grade / sudut, jumlah, sisi)
  const offPrev = (x, sides) => {
    if (!(x.d > 0)) { setPreview(null); return; }
    const g = [];
    for (const side of sides) { let cur = s.item.pts; for (let k = 0; k < Math.max(1, Math.min(50, x.n | 0)); k++) { cur = MOD.offsetPolyline(cur, s.item.closed, x.d, side, x.vm, x.vv); g.push({ type: 'line', closed: s.item.closed, pts: cur }); } }
    setPreview(g, { info: `Offset ${fD(x.d)} m × ${Math.max(1, x.n | 0)}` });
  };
  const v = await form('Offset string (OFFSET)', [
    { key: 'd', label: 'Jarak offset horizontal (m)', type: 'number', value: 5, step: 'any' },
    { key: 'vm', label: 'Perubahan elevasi', type: 'select', value: 'dz', options: [{ value: 'dz', label: 'Beda tinggi tetap (ΔZ)' }, { value: 'grade', label: 'Grade (%) — mis. kemiringan jalan / lereng' }, { value: 'angle', label: 'Sudut lereng (derajat dari horizontal)' }] },
    { key: 'vv', label: 'Nilai (m / % / °), negatif = turun', type: 'number', value: 0, step: 'any' },
    { key: 'n', label: 'Jumlah offset berulang', type: 'number', value: 1, hint: 'Mis. 3 = membuat 3 garis berurutan (desain jenjang/berm)' },
    { key: 'side', label: 'Sisi offset', type: 'select', value: 'pick', options: [{ value: 'pick', label: 'Klik di sisi yang diinginkan (seperti Surpac)' }, { value: 'r', label: 'Kanan arah string' }, { value: 'l', label: 'Kiri arah string' }, { value: 'b', label: 'Kedua sisi' }] },
    { key: 'sn', label: 'Nomor string hasil (kosong = sama)', value: '' }
  ], { okText: 'Offset', wide: true, onChange: (x) => offPrev(x, x.side === 'r' ? [1] : x.side === 'l' ? [-1] : [1, -1]) });
  if (!v || !(v.d > 0)) { clearPreview(); return; }
  let sides = v.side === 'r' ? [1] : v.side === 'l' ? [-1] : v.side === 'b' ? [1, -1] : null;
  if (!sides) { const q = await T.pickPoint('Klik di sisi offset — hasil tampil di sisi kursor', (c) => offPrev(v, [MOD.sideOfPoint(s.item.pts, s.item.closed, c)])); if (!q) { clearPreview(); return; } sides = [MOD.sideOfPoint(s.item.pts, s.item.closed, q)]; }
  clearPreview();
  checkpoint();
  const made = []; const sn = v.sn ? (parseInt(v.sn, 10) || s.item.sn) : s.item.sn;
  for (const side of sides) {
    let cur = s.item.pts;
    for (let k = 0; k < Math.max(1, v.n | 0); k++) {
      cur = MOD.offsetPolyline(cur, s.item.closed, v.d, side, v.vm, v.vv);
      made.push({ layer: s.layer, item: addItem(s.layer, { type: 'line', sn, closed: s.item.closed, pts: cur }) });
    }
  }
  setSel(made); emit('changed'); emit('selection'); toast(`${made.length} garis offset dibuat`, 'ok');
}

// =====================================================================
// GAMBAR DENGAN UKURAN
// =====================================================================
async function startPoint(defZ) {
  const v = await form('Titik awal', [
    { key: 'm', label: 'Titik awal', type: 'select', value: 'pick', options: [{ value: 'pick', label: 'Klik di layar (snap aktif)' }, { value: 'type', label: 'Ketik koordinat' }] },
    { key: 'x', label: 'X', type: 'number', value: '', step: 'any', show: v => v.m === 'type' },
    { key: 'y', label: 'Y', type: 'number', value: '', step: 'any', show: v => v.m === 'type' },
    { key: 'z', label: 'Z', type: 'number', value: defZ ?? S.settings.defaultZ, step: 'any', show: v => v.m === 'type' }
  ], { okText: 'Lanjut' });
  if (!v) return null;
  if (v.m === 'type') return isFinite(v.x) && isFinite(v.y) ? [v.x, v.y, v.z || 0] : null;
  return await T.pickPoint('Klik titik awal / pusat');
}
export async function drawShape(kind) {
  const titles = { line: 'Garis dengan panjang & arah', rect: 'Persegi / persegi panjang', circle: 'Lingkaran', ngon: 'Poligon beraturan' };
  const fields = {
    line: [{ key: 'L', label: 'Panjang horizontal (m)', type: 'number', value: 50, step: 'any' }, { key: 'az', label: 'Azimuth (° dari Utara, searah jarum jam)', type: 'number', value: 0, step: 'any' },
      { key: 'vm', label: 'Elevasi ujung', type: 'select', value: 'grade', options: [{ value: 'dz', label: 'ΔZ (m)' }, { value: 'grade', label: 'Grade (%)' }, { value: 'angle', label: 'Sudut (°)' }] }, { key: 'vv', label: 'Nilai', type: 'number', value: 0, step: 'any' },
      { key: 'more', label: 'Lanjut menambah segmen dari ujung (polyline)', type: 'checkbox', value: false }],
    rect: [{ key: 'w', label: 'Lebar (m) — searah azimuth', type: 'number', value: 40, step: 'any' }, { key: 'h', label: 'Tinggi (m) — ke kiri', type: 'number', value: 20, step: 'any' }, { key: 'az', label: 'Azimuth sisi lebar (°)', type: 'number', value: 90, step: 'any' }],
    circle: [{ key: 'r', label: 'Jari-jari (m)', type: 'number', value: 10, step: 'any' }, { key: 'n', label: 'Jumlah segmen', type: 'number', value: 72 }],
    ngon: [{ key: 'r', label: 'Jari-jari luar (m)', type: 'number', value: 10, step: 'any' }, { key: 'n', label: 'Jumlah sisi', type: 'number', value: 6 }, { key: 'az', label: 'Rotasi titik pertama (azimuth °)', type: 'number', value: 0, step: 'any' }]
  };
  const v = await form(titles[kind], fields[kind], { okText: 'Pilih titik awal…' });
  if (!v) return;
  const p0 = await startPoint(); if (!p0) return;
  let pts, closed = false;
  if (kind === 'line') {
    pts = MOD.lineByLength(p0, v.L, v.az, v.vm, v.vv);
    while (v.more) {
      const w = await form('Segmen berikutnya', [{ key: 'L', label: 'Panjang (m)', type: 'number', value: v.L, step: 'any' }, { key: 'az', label: 'Azimuth (°)', type: 'number', value: v.az, step: 'any' }, { key: 'vm', label: 'Elevasi', type: 'select', value: v.vm, options: [{ value: 'dz', label: 'ΔZ (m)' }, { value: 'grade', label: 'Grade (%)' }, { value: 'angle', label: 'Sudut (°)' }] }, { key: 'vv', label: 'Nilai', type: 'number', value: v.vv, step: 'any' }], { okText: 'Tambah segmen' });
      if (!w) break;
      pts.push(MOD.lineByLength(pts[pts.length - 1], w.L, w.az, w.vm, w.vv)[1]);
    }
  } else if (kind === 'rect') { pts = MOD.rectangle(p0, v.w, v.h, v.az); closed = true; }
  else if (kind === 'circle') { pts = MOD.circle(p0, v.r, v.n); closed = true; }
  else { pts = MOD.regularPolygon(p0, v.r, Math.max(3, v.n | 0), v.az); closed = true; }
  checkpoint();
  const ly = activeLayer(); const sn = ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1;
  const it = addItem(ly, { type: 'line', sn, closed, pts });
  setSel([{ layer: ly, item: it }]); emit('changed'); emit('selection');
  toast(`${titles[kind]} dibuat: string ${sn}, ${pts.length} titik`, 'ok');
}

// =====================================================================
// HAPUS VERTEX TERPILIH / HAPUS SESUAI MODE SELEKSI
// =====================================================================
export function deleteBySelMode() {
  deleteSelected();
}

// =====================================================================
// DTM: hapus segitiga, segitiga panjang, simpan/impor Surpac, perpotongan
// =====================================================================
export function deleteTriangles(dtm, list) {
  const set = new Set(list);
  const i = S.project.dtms.indexOf(dtm); if (i < 0) return;
  checkpoint();
  const tris = []; for (let t = 0; t < dtm.tris.length / 3; t++) if (!set.has(t)) tris.push(dtm.tris[3 * t], dtm.tris[3 * t + 1], dtm.tris[3 * t + 2]);
  const nd = { ...dtm, tris };
  if (nd.source && nd.source.auto !== false) { nd.source = { ...nd.source, auto: false }; toast('Update otomatis DTM ini dimatikan karena segitiganya diedit manual', 'warn'); }
  S.project.dtms[i] = nd;
  emit('visual'); emit('dtm-changed');
  toast(`${set.size} segitiga dihapus dari "${dtm.name}" (Ctrl+Z untuk batal)`, 'ok');
}
export async function deleteLongTriangles() {
  if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return; }
  const medEdge = (d) => { const L = []; const step = Math.max(1, Math.floor(d.tris.length / 3 / 4000)); for (let t = 0; t < d.tris.length / 3; t += step) { const A = d.pts[d.tris[3 * t]], B = d.pts[d.tris[3 * t + 1]]; L.push(Math.hypot(B[0] - A[0], B[1] - A[1])); } L.sort((a, b) => a - b); return L[Math.floor(L.length / 2)] || 10; };
  const d0 = S.project.dtms.find(d => d.visible) || S.project.dtms[0]; const med = medEdge(d0);
  const v = await form('Hapus segitiga panjang / tipis', [
    { key: 'd', label: 'DTM', type: 'select', value: String(d0.id), options: dtmOptions() },
    { key: 'L', label: 'Panjang sisi maksimum (m), 0 = abaikan', type: 'number', value: Math.ceil(med * 3), step: 'any', hint: `Panjang sisi median DTM ini ≈ ${fD(med)} m. Nilai yang terlalu kecil bisa menghapus hampir semua segitiga.` },
    { key: 'ang', label: 'Sudut dalam minimum (°), 0 = abaikan', type: 'number', value: 0, step: 'any', hint: 'Menghapus segitiga sangat tipis (sliver), mis. 2°' },
    { key: 'edge', label: 'Hanya dari tepi luar DTM (berulang ke dalam)', type: 'checkbox', value: true }
  ], { okText: 'Hapus' });
  if (!v) return;
  const d = getDTM(+v.d); const P = d.pts; let T0 = d.tris.slice();
  const bad = (t) => {
    const A = P[T0[3 * t]], B = P[T0[3 * t + 1]], C = P[T0[3 * t + 2]];
    const a = Math.hypot(B[0] - C[0], B[1] - C[1]), b = Math.hypot(A[0] - C[0], A[1] - C[1]), c = Math.hypot(A[0] - B[0], A[1] - B[1]);
    if (v.L > 0 && Math.max(a, b, c) > v.L) return true;
    if (v.ang > 0) { const ang = (x, y, z) => Math.acos(Math.max(-1, Math.min(1, (y * y + z * z - x * x) / (2 * y * z)))) * 180 / Math.PI; if (Math.min(ang(a, b, c), ang(b, a, c), ang(c, a, b)) < v.ang) return true; }
    return false;
  };
  const del = new Set();
  if (!v.edge) { for (let t = 0; t < T0.length / 3; t++) if (bad(t)) del.add(t); }
  else {
    for (let it = 0; it < 1000; it++) {
      const cnt = new Map(); const key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
      for (let t = 0; t < T0.length / 3; t++) if (!del.has(t)) for (let e = 0; e < 3; e++) { const k = key(T0[3 * t + e], T0[3 * t + (e + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
      let n = 0;
      for (let t = 0; t < T0.length / 3; t++) {
        if (del.has(t)) continue;
        let onEdge = false; for (let e = 0; e < 3; e++) if (cnt.get(key(T0[3 * t + e], T0[3 * t + (e + 1) % 3])) === 1) onEdge = true;
        if (onEdge && bad(t)) { del.add(t); n++; }
      }
      if (!n) break;
    }
  }
  if (!del.size) { toast('Tidak ada segitiga yang memenuhi kriteria', 'ok'); return; }
  const tot = T0.length / 3;
  if (del.size > tot * 0.3) {
    const ok = await message('Periksa kriteria', `<p>Kriteria ini akan menghapus <b>${del.size.toLocaleString(NUM, PLAIN)}</b> dari ${tot.toLocaleString(NUM, PLAIN)} segitiga (<b>${Math.round(del.size / tot * 100)}%</b>). Panjang sisi median DTM ≈ ${fD(medEdge(d))} m.</p><p>Lanjutkan?</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Tetap hapus', primary: true, value: true }] });
    if (!ok) return;
  }
  deleteTriangles(d, [...del]);
}
// sidik jari DTM untuk status "belum disimpan"
const _dsig = new WeakMap();
export function dtmSig(d) { if (_dsig.has(d)) return _dsig.get(d); const s = _dtmSig(d); _dsig.set(d, s); return s; }
function _dtmSig(d) { return layerSig({ items: [{ sn: d.tris.length, closed: false, type: 'line', pts: d.pts.length < 200000 ? d.pts : d.pts.filter((_, i) => i % 7 === 0) }] }) + ':' + d.tris.length; }
export const isDtmDirty = (d) => d.savedSig !== dtmSig(d);
export async function saveDTM(id, as = false, target = null) {
  const d = getDTM(id); if (!d) return false;
  let fmt = d.file?.format, path = d.file?.path;
  if (target) { path = target.path; fmt = target.fmt || fmt || 'surpac'; }
  else if (as || !path || !api) {
    const v = await form(`Simpan DTM "${d.name}"`, [
      { key: 'fmt', label: 'Format', type: 'select', value: fmt || 'surpac', options: Object.entries(CV.DTM_FORMATS).map(([value, f]) => ({ value, label: f.label })) }
    ], { okText: 'Pilih lokasi…' });
    if (!v) return false; fmt = v.fmt;
    const ext = CV.DTM_FORMATS[fmt].ext;
    const def = d.name.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_') + '.' + ext;
    if (api) { path = await api.saveFile({ defaultPath: def, filters: [{ name: CV.DTM_FORMATS[fmt].label, extensions: [ext] }], pickOnly: true, title: 'Simpan DTM' }); if (!path) return false; }
    else path = def;
  }
  try {
    const stem = String(path).replace(/\.[^.\\/]+$/, '').split(/[\\/]/).pop();
    const res = CV.buildExport(fmt, { dtms: [d] }, { ...(await exportOpts(fmt, 'dtm', d.name)), stem, strings: dtmSourceStrings(d) });
    let p = path;
    if (!api && res.kind === 'siblings') { for (const f of res.files) await saveText(stem + f.ext, [], f.text); }
    else p = await writeBuilt(res, res.kind === 'siblings' && fmt === 'surpac' ? String(path).replace(/\.[^.\\/]+$/, '') + '.dtm' : path);
    if (fmt === 'dwg' && /\.dxf$/i.test(p || '')) { path = p; fmt = 'dxf'; }
    if ((as || target) && path !== d.file?.path) { const st = stripExt(String(path).split(/[\\/]/).pop()); if (st) d.name = freeName(st, S.project.dtms, d); }
    d.file = { path, format: fmt }; d.savedSig = dtmSig(d); S.dirty = true;
    emit('dtm-changed');
    toast(`DTM "${d.name}" disimpan${fmt === 'surpac' ? ' (.dtm + .str, object 1 trisolation 1)' : ' → ' + String(p || path).split(/[\\/]/).pop()}`, 'ok');
    return true;
  } catch (e) { if (e.message !== 'Dibatalkan') toast('Gagal menyimpan DTM: ' + e.message, 'error'); return false; }
}
export async function importSurpacDTM(given) {
  let dtmFile = given && given[0];
  if (!dtmFile) { const r = await openText([{ name: 'Surpac DTM', extensions: ['dtm'] }], false, 'Buka DTM Surpac'); dtmFile = r[0]; }
  if (!dtmFile) return;
  if (dtmFile.err) { toast(`${dtmFile.name}: ${dtmFile.err}`, 'error'); return; }
  const strName = (dtmFile.text.split(/\r?\n/)[0] || '').split(',')[0].trim();
  let strText = null;
  if (api && dtmFile.path) {
    const dir = dtmFile.path.replace(/[^\\/]+$/, '');
    for (const cand of [dir + strName, dtmFile.path.replace(/\.dtm$/i, '.str'), dtmFile.path.replace(/\.dtm$/i, '.STR')]) { let t = null; try { t = await api.readText(cand); } catch (e) { toast(`${cand.split(/[\\/]/).pop()}: ${e.message}`, 'error'); return; } if (t) { strText = t; break; } }
  }
  if (!strText) {
    toast(`File string "${strName || '(.str)'}" pasangan DTM tidak ditemukan — pilih manual`, 'warn');
    const r = await openText([{ name: 'Surpac string', extensions: ['str'] }], false, `Pilih ${strName || 'file .str'} untuk DTM ini`); if (!r[0]) return; if (r[0].err) { toast(`${r[0].name}: ${r[0].err}`, 'error'); return; } strText = r[0].text;
  }
  const res = IO.parseSurpacDTM(strText, dtmFile.text);
  if (!res.tris.length) { toast('Tidak ada segitiga terbaca dari DTM', 'error'); return; }
  checkpoint();
  const d = addDTM(baseName(dtmFile.name), res.pts, res.tris);
  // simpan struktur string asli .str (nomor string, deskripsi, urutan) agar Simpan DTM tidak meratakannya jadi satu string
  try { const st = IO.parseSTR(strText, baseName(dtmFile.name)); const its = st.layers.flatMap(l => l.items); if (its.length && its.reduce((a, i) => a + i.pts.length, 0) <= 400000) d.srcStrings = its.map(i => ({ sn: i.sn, type: i.type, closed: i.closed, pts: i.pts.map(p => [+p[0], +p[1], +p[2] || 0, p[3] || '']) })); } catch { }
  d.file = dtmFile.path ? { path: dtmFile.path, format: 'surpac' } : null; d.savedSig = dtmSig(d);
  emit('imported'); toast(`DTM Surpac dibaca: ${(res.tris.length / 3).toLocaleString(NUM, PLAIN)} segitiga`, 'ok');
}
// Garis perpotongan dua DTM (daylight / catch line: tempat permukaan A = B) + polygon cut / fill / tumpang tindih
export async function intersectDTMs(preset = null) {
  const dts = S.project.dtms.filter(d => !d.solid);
  if (dts.length < 2) { toast('Butuh minimal 2 DTM', 'warn'); return; }
  const bopts = boundaryChoices(); const selKey = bopts.find(o => o.value === 'sel') ? 'sel' : '';
  const al = activeLayer();
  const v = preset || await form('Garis perpotongan dua DTM', [
    { key: 'a', label: 'DTM A (mis. topo aktual)', type: 'select', value: String(dts[0].id), options: dtmOptions() },
    { key: 'b', label: 'DTM B (mis. desain pit / timbunan)', type: 'select', value: String(dts[1].id), options: dtmOptions() },
    { key: 'h1', type: 'html', html: '<h4 class="fsec">Garis perpotongan</h4>' },
    { key: 'lines', label: 'Buat garis perpotongan (daylight / catch line)', type: 'checkbox', value: true },
    { key: 'sn', label: 'Nomor string garis', type: 'number', value: 1, show: x => x.lines },
    { key: 'desc', label: 'Deskripsi titik', value: 'daylight', show: x => x.lines },
    { key: 'minLen', label: 'Abaikan garis lebih pendek dari (m), 0 = semua', type: 'number', value: 0, step: 'any', show: x => x.lines },
    { key: 'bnd', label: 'Batasi ke area (string tertutup)', type: 'select', value: selKey, options: bopts.map(o => o.value === '' ? { value: '', label: '(tanpa batas — seluruh area tumpang tindih)' } : o) },
    { key: 'h2', type: 'html', html: '<h4 class="fsec">Polygon (opsional)</h4>' },
    { key: 'cut', label: 'Polygon area A di atas B (cut) — string 2', type: 'checkbox', value: false },
    { key: 'fill', label: 'Polygon area A di bawah B (fill) — string 3', type: 'checkbox', value: false },
    { key: 'ov', label: 'Polygon batas area tumpang tindih kedua DTM — string 4', type: 'checkbox', value: false },
    { key: 'h3', type: 'html', html: '<h4 class="fsec">Hasil</h4>' },
    { key: 'out', label: 'Simpan ke', type: 'select', value: 'new', options: [{ value: 'new', label: 'Layer baru' }, ...(al ? [{ value: 'active', label: `Layer aktif (${al.name})` }] : [])] },
    { key: 'name', label: 'Nama layer baru', value: 'Perpotongan DTM', show: x => x.out === 'new' }
  ], { okText: 'Buat garis', wide: true });
  if (!v) return;
  const A = getDTM(+v.a), B = getDTM(+v.b);
  if (!A || !B || A === B) { toast('Pilih dua DTM berbeda', 'warn'); return; }
  if (!v.lines && !v.cut && !v.fill && !v.ov) { toast('Pilih minimal satu keluaran', 'warn'); return; }
  toast('Menghitung perpotongan…'); await new Promise(r => setTimeout(r, 30));
  try {
    const r = dtmIntersection(A, B);
    // batas area: potong garis & polygon ke dalam batas
    const bnds = resolveBoundaries(v.bnd);
    const mpB = bnds && bnds.length ? bnds.map(b => [[...b.pts.map(p => [p[0], p[1]]), [b.pts[0][0], b.pts[0][1]]]]) : null;
    const inB = (x, y) => !mpB || GO.inMP(mpB, x, y);
    let lines = r.lines;
    if (mpB) lines = lines.flatMap(l => { const P = l.closed ? [...l.pts, l.pts[0]] : l.pts; const parts = GO.clipLine(P.map(p => [p[0], p[1], p[2], '']), mpB, true); if (parts.length === 1 && l.closed && P.every(p => inB(p[0], p[1]))) return [l]; return parts.map(q => ({ pts: q.map(p => [p[0], p[1], p[2]]), closed: false })); });
    const len = (l) => { let s2 = 0; const P = l.pts; for (let i = 1; i < P.length; i++) s2 += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (l.closed && P.length > 2) s2 += Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]); return s2; };
    if (v.minLen > 0) lines = lines.filter(l => len(l) >= v.minLen);
    const clipPoly = (L) => { if (!mpB) return L; const out = []; for (const l of L) { const g = (() => { try { return polygonClipping.intersection([[[...l.pts.map(p => [p[0], p[1]]), [l.pts[0][0], l.pts[0][1]]]]], ...mpB); } catch { return []; } })(); for (const poly of g) poly.forEach(ring => { const ia = new TinIndex(A); out.push({ pts: ring.slice(0, -1).map(p => [p[0], p[1], ia.zAt(p[0], p[1]) ?? 0]), closed: true }); }); } return out; };
    const cut = v.cut ? clipPoly(r.cut) : [], fill = v.fill ? clipPoly(r.fill) : [], ov = v.ov ? clipPoly(r.overlap) : [];
    if (!(v.lines && lines.length) && !cut.length && !fill.length && !ov.length) { toast('Kedua DTM tidak berpotongan di area ini', 'warn'); return { lines: 0, length: 0, cut: 0, fill: 0, ov: 0, layer: null }; }
    let ly;
    if (v.out === 'active') { ly = activeLayer(); if (!ly || isLocked(ly)) { toast('Layer aktif terkunci / tidak ada', 'warn'); return; } }
    checkpoint();
    if (!ly) ly = addLayer(v.name || 'Perpotongan DTM');
    const sn = v.sn >= 1 ? Math.round(v.sn) : 1, desc = v.desc ?? 'daylight';
    const made = [];
    if (v.lines) lines.forEach(l => made.push(addItem(ly, { type: 'line', sn, closed: l.closed, pts: l.pts.map(p => [p[0], p[1], p[2], desc]) })));
    cut.forEach(l => made.push(addItem(ly, { type: 'line', sn: 2, closed: true, pts: l.pts.map(p => [p[0], p[1], p[2], 'cut']) })));
    fill.forEach(l => made.push(addItem(ly, { type: 'line', sn: 3, closed: true, pts: l.pts.map(p => [p[0], p[1], p[2], 'fill']) })));
    ov.forEach(l => made.push(addItem(ly, { type: 'line', sn: 4, closed: true, pts: l.pts.map(p => [p[0], p[1], p[2], 'overlap']) })));
    S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item })));
    emit('changed'); emit('selection');
    const tl = lines.reduce((s2, l) => s2 + len(l), 0);
    const aC = cut.reduce((s2, l) => s2 + polyArea(l.pts), 0), aF = fill.reduce((s2, l) => s2 + polyArea(l.pts), 0), aO = ov.reduce((s2, l) => s2 + polyArea(l.pts), 0);
    toast(`${v.lines ? `${lines.length} garis perpotongan (${fmt(tl, 2)} m)` : ''}${cut.length + fill.length + ov.length ? ` • ${cut.length + fill.length + ov.length} polygon` : ''} → layer "${ly.name}"`, 'ok');
    if (!preset) {
      const rows = [['DTM A × B', `${A.name} × ${B.name}`], ['Garis perpotongan', v.lines ? `${lines.length} string • panjang ${fmt(tl, 3)} m (string ${sn})` : '-']];
      if (v.cut) rows.push(['Polygon cut (A di atas B)', `${cut.length} • ${fA(aC)} m²`]); if (v.fill) rows.push(['Polygon fill (A di bawah B)', `${fill.length} • ${fA(aF)} m²`]); if (v.ov) rows.push(['Area tumpang tindih', `${ov.length} • ${fA(aO)} m²`]);
      if (bnds) rows.push(['Dibatasi ke', bnds.map(b => b.name).join(', ')]);
      message('Garis perpotongan dua DTM', report(`Perpotongan ${A.name} × ${B.name}`, rows));
    }
    return { lines: v.lines ? lines.length : 0, length: tl, cut: cut.length, fill: fill.length, ov: ov.length, layer: ly };
  } catch (e) { toast(e.message, 'error'); }
}

// =====================================================================
// OVERLAY GIS DENGAN ELEVASI
// =====================================================================
export async function overlayDialog() {
  const polysOf = (ids) => S.project.layers.filter(l => ids.includes(String(l.id))).flatMap(l => l.items.filter(i => i.type === 'line' && i.closed && i.pts.length > 2).map(i => i.pts));
  const lopts = S.project.layers.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.filter(i => i.type === 'line' && i.closed).length} polygon)` }));
  if (!lopts.length) { toast('Belum ada layer', 'warn'); return; }
  const v = await form('Overlay polygon (GIS) dengan elevasi', [
    { key: 'op', label: 'Operasi', type: 'select', value: 'intersection', options: [{ value: 'intersection', label: 'Irisan (Intersect) — area yang ada di A dan B' }, { value: 'union', label: 'Gabungan (Union) — A atau B' }, { value: 'difference', label: 'Selisih (Erase) — A dikurangi B' }, { value: 'xor', label: 'Beda simetris (XOR)' }] },
    { key: 'a', label: 'Layer A (polygon tertutup)', type: 'checklist', value: [lopts[0].value], options: lopts },
    { key: 'b', label: 'Layer B (polygon tertutup)', type: 'checklist', value: lopts[1] ? [lopts[1].value] : [], options: lopts },
    { key: 'z', label: 'Elevasi hasil', type: 'select', value: 'source', options: [{ value: 'source', label: 'Dari string asal (interpolasi sepanjang tepi)' }, ...(S.project.dtms.length ? [{ value: 'dtm', label: 'Drape ke DTM' }] : []), { value: 'const', label: 'Elevasi tetap' }] },
    { key: 'd', label: 'DTM (untuk drape & luas permukaan 3D)', type: 'select', value: S.project.dtms[0] ? String(S.project.dtms[0].id) : '', options: [{ value: '', label: '(tanpa)' }, ...dtmOptions()] },
    { key: 'zc', label: 'Elevasi tetap (m)', type: 'number', value: 0, step: 'any', show: v => v.z === 'const' },
    { key: 'name', label: 'Nama layer hasil', value: 'Overlay' }
  ], { okText: 'Proses', wide: true });
  if (!v) return;
  const A = polysOf(v.a), B = polysOf(v.b);
  if (!A.length || (v.op !== 'union' && !B.length)) { toast('Layer A/B tidak berisi polygon tertutup', 'warn'); return; }
  try {
    const dtm = v.d ? getDTM(+v.d) : null;
    const r = polygonOverlay(A, B, v.op, v.z, { dtm, z: v.zc });
    if (!r.polys.length) { toast('Hasil overlay kosong', 'warn'); return; }
    checkpoint();
    const ly = addLayer(v.name || 'Overlay');
    r.polys.forEach(p => addItem(ly, { type: 'line', sn: p.hole ? 2 : 1, closed: true, pts: p.pts.map(q => [q[0], q[1], q[2], p.hole ? 'lubang' : v.op]) }));
    S.activeLayerId = ly.id; emit('changed');
    const html = report(`Overlay ${v.op}`, [['Polygon hasil', r.polys.filter(p => !p.hole).length + (r.polys.some(p => p.hole) ? ` (+${r.polys.filter(p => p.hole).length} lubang, string 2)` : '')], ['Luas 2D (plan)', fA(r.area2d) + ' m² (' + fmt(r.area2d / 10000, 4) + ' ha)'], ...(r.area3d != null ? [['Luas permukaan 3D (di atas DTM)', fA(r.area3d) + ' m²']] : []), ['Elevasi', v.z === 'dtm' ? 'drape DTM' : v.z === 'const' ? 'tetap ' + v.zc : 'dari string asal']]);
    message('Hasil overlay', html);
  } catch (e) { toast('Overlay gagal: ' + e.message, 'error'); }
}

// =====================================================================
// CITRA: orthophoto, georeferensi, satelit online
// =====================================================================
export async function crsDialog() {
  const c = S.project.crs || {};
  const ext = extent(false);
  let guess = c.zone || 51;
  const v = await form('Sistem koordinat proyek (untuk satelit online & GPX)', [
    { key: 'zone', label: 'Zona UTM (WGS 84)', type: 'number', value: guess, hint: 'Indonesia: 46–54. Gorontalo / Sulawesi bagian tengah ≈ 51.' },
    { key: 'south', label: 'Belahan bumi', type: 'select', value: c.south === false ? 'n' : 's', options: [{ value: 's', label: 'Selatan (S) — Northing ±9000000' }, { value: 'n', label: 'Utara (N) — Northing kecil' }], hint: ext ? `Northing data Anda ≈ ${Math.round((ext[1] + ext[3]) / 2).toLocaleString(NUM, PLAIN)}` : '' }
  ], { okText: 'Simpan' });
  if (!v) return null;
  S.project.crs = { zone: v.zone | 0, south: v.south === 's' }; S.dirty = true;
  return S.project.crs;
}
const fmtBytes = (n) => n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + ' GB' : n >= 1024 ** 2 ? (n / 1024 ** 2).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
export async function loadOrtho() {
  if (!api) { toast('Fitur citra hanya di aplikasi desktop', 'warn'); return; }
  const filters = [{ name: 'Citra', extensions: ['tif', 'tiff', 'jpg', 'jpeg', 'png', 'bmp', 'webp'] }];
  // hanya path yang diambil: GeoTIFF dibaca per tile langsung dari disk (file GB aman)
  const f = api.pickPath ? await api.pickPath({ title: 'Buka orthophoto / citra', filters }) : await api.openBinary({ title: 'Buka orthophoto / citra', filters });
  if (!f) return;
  return loadOrthoFile(f).catch(() => null);   // galat sudah ditampilkan (toast)
}
// f: { path, name, size } (atau { data, name }) — juga dipakai impor ortofoto dari Pengolah Foto Udara (ODM)
export async function loadOrthoFile(f, { note = '' } = {}) {
  toast(`Membaca citra${f.size ? ' (' + fmtBytes(f.size) + ')' : ''}…`); await new Promise(r => setTimeout(r, 30));
  let lastPct = -1;
  try {
    const img = await IMG.loadImageFile(f, api, (p) => { const pc = Math.floor(p * 100); if (pc >= lastPct + 5) { lastPct = pc; toast(`Membaca citra… ${pc}%`); } });
    const lv = IMG.tiffLevels(img.id);
    const ovInfo = !lv.length ? '' : lv.length > 1
      ? `<p class="muted">GeoTIFF ${lv[0][2] ? 'tiled' : 'strip'} dengan ${lv.length - 1} level overview — detail tajam dimuat otomatis saat diperbesar.</p>`
      : `<p class="muted">GeoTIFF ${lv[0][2] ? 'tiled' : 'strip'} tanpa overview. Detail tetap dimuat saat diperbesar; untuk file sangat besar, buat overview (QGIS: Raster → Miscellaneous → Build Overviews, atau <code>gdaladdo</code>) agar pembukaan pertama lebih cepat. Hasil pembacaan disimpan di cache sehingga membuka ulang proyek cepat.</p>`;
    const dtm = S.project.dtms.find(d => d.visible && !d.solid), ci = GR.crsInfo(img.crs), pc = S.project.crs, pz = ci && ci.P && ci.P.zone ? { zone: ci.P.zone, south: !!ci.P.south } : null;
    const beda = ci && pc && pc.zone && !GR.sameGrid(ci, pc) && !note, crsTxt = ci ? `<p>${esc(trS('Sistem koordinat'))}: <b data-noi18n>${esc(trS(ci.name))}${ci.epsg && ci.name !== ci.code ? ` (${ci.code})` : ''}</b></p>${beda ? `<p class="warn">${esc(trS(ci.geographic ? 'Citra ini dalam derajat (lintang / bujur), bukan meter — tidak akan berimpit dengan data proyek. Proyeksikan dulu ke UTM.' : 'Sistem koordinat citra berbeda dengan proyek — data tidak akan berimpit.'))}</p>` : ''}` : '';
    const v = await form(`Citra "${f.name}"`, [
      { key: 'p', type: 'html', html: `<p>Ukuran ${img.w.toLocaleString(NUM, PLAIN)} × ${img.h.toLocaleString(NUM, PLAIN)} piksel${f.size ? ' · ' + fmtBytes(f.size) : ''}. Georeferensi: <b>${img.georef === 'geotiff' ? 'GeoTIFF' : img.georef === 'worldfile' ? 'world file' : 'TIDAK ADA — ditempatkan menutupi area data'}</b>.</p>${crsTxt}${ovInfo}${note}` },
      { key: 'mode', label: 'Tampilkan sebagai', type: 'select', value: dtm ? 'drape' : 'plane', options: [{ value: 'drape', label: 'Drape di atas DTM' }, { value: 'plane', label: 'Bidang datar' }] },
      { key: 'd', label: 'DTM', type: 'select', value: dtm ? String(dtm.id) : '', options: dtmOptions(), show: v => v.mode === 'drape' },
      { key: 'geo', label: 'Lanjut georeferensi 2 titik sekarang', type: 'checkbox', value: img.georef === 'none' }
    ], { okText: 'OK' });
    if (!v) { IMG.removeImage(img.id); emit('images'); toast('Citra tidak dimasukkan'); return null; }   // Batal = benar-benar batal
    img.mode = v.mode; img.dtmId = v.d ? +v.d : null;
    if (!pc && pz && ci.P.datum !== 'ID74') { S.project.crs = pz; toast(trS('Sistem koordinat proyek mengikuti citra: ') + `UTM ${pz.zone}${pz.south ? 'S' : 'N'}`, 'ok'); }
    S.dirty = true; emit('images');
    if (v.geo) await georef2(img.id);
    return img;
  } catch (e) { toast('Gagal membaca citra: ' + e.message, 'error'); throw e; }
}
export async function georef2(id) {
  const img = S.images.find(i => i.id === id) || S.images[S.images.length - 1]; if (!img) { toast('Belum ada citra', 'warn'); return; }
  if (img.kind === 'xyz') { toast('Citra satelit online sudah bergeoreferensi', 'warn'); return; }
  const pick = async (msg) => await T.pickPoint(msg);
  const a1 = await pick('1/4 — Klik titik 1 pada CITRA (mis. sudut bangunan / patok yang terlihat)'); if (!a1) return;
  const b1 = await pick('2/4 — Klik posisi SEBENARNYA titik 1 (snap ke titik survey) atau ketik x,y'); if (!b1) return;
  const a2 = await pick('3/4 — Klik titik 2 pada CITRA (sejauh mungkin dari titik 1)'); if (!a2) return;
  const b2 = await pick('4/4 — Klik posisi SEBENARNYA titik 2'); if (!b2) return;
  try {
    const p1 = IMG.pixelOf(img, a1[0], a1[1]), p2 = IMG.pixelOf(img, a2[0], a2[1]);
    img.affine = IMG.similarityFrom2(p1, p2, b1, b2); img.georef = '2titik'; delete img.crs; delete img.crsKeys;      // sekarang dalam koordinat proyek
    const sc = Math.hypot(img.affine[1], img.affine[2]);
    S.dirty = true; emit('images');
    toast(`Georeferensi 2 titik selesai: ukuran piksel ${fD(sc)} m, rotasi ${fmt(Math.atan2(img.affine[2], img.affine[1]) * 180 / Math.PI, 3)}°`, 'ok');
  } catch (e) { toast(e.message, 'error'); }
}
export async function georefNumeric(id) {
  const img = S.images.find(i => i.id === id); if (!img || img.kind !== 'file') return;
  const a = img.affine;
  const v = await form(`Georeferensi manual — ${img.name}`, [
    { key: 'x', label: 'X pojok kiri-atas', type: 'number', value: a[0].toFixed(3), step: 'any' },
    { key: 'y', label: 'Y pojok kiri-atas', type: 'number', value: a[3].toFixed(3), step: 'any' },
    { key: 'px', label: 'Ukuran piksel (m)', type: 'number', value: Math.hypot(a[1], a[4]).toFixed(5), step: 'any' },
    { key: 'rot', label: 'Rotasi (°, berlawanan jarum jam)', type: 'number', value: (Math.atan2(a[4], a[1]) * 180 / Math.PI).toFixed(4), step: 'any' }
  ], { okText: 'Terapkan' });
  if (!v) return;
  const r = v.rot * Math.PI / 180, s = v.px;
  img.affine = [v.x, s * Math.cos(r), s * Math.sin(r), v.y, s * Math.sin(r), -s * Math.cos(r)]; img.georef = 'manual'; delete img.crs; delete img.crsKeys;
  S.dirty = true; emit('images');
}
export async function loadSatellite(view) {
  if (!api) { toast('Fitur satelit hanya di aplikasi desktop', 'warn'); return; }
  let crs = S.project.crs; if (!crs) { crs = await crsDialog(); if (!crs) return; }
  const ext = extent(false); const dtm = S.project.dtms.find(d => d.visible);
  const vb = (() => { const c = [[0, 0], [view.W, 0], [view.W, view.H], [0, view.H]].map(([x, y]) => view.planePoint(x, y, ext ? ext[4] : 0)); return [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))]; })();
  const v = await form('Citra satelit online', [
    { key: 'preset', label: 'Sumber', type: 'select', value: 'esri', options: [...Object.entries(IMG.PRESETS).map(([value, p]) => ({ value, label: p.label })), { value: 'custom', label: 'URL XYZ sendiri…' }] },
    { key: 'url', label: 'URL template ({x} {y} {z})', value: 'https://', show: v => v.preset === 'custom' },
    { key: 'area', label: 'Area', type: 'select', value: ext ? 'data' : 'view', options: [{ value: 'data', label: 'Seluruh data' }, { value: 'view', label: 'Tampilan saat ini' }] },
    { key: 'z', label: 'Level zoom, 0 = otomatis (maks. 64 tile)', type: 'number', value: 0 },
    { key: 'mode', label: 'Tampilkan sebagai', type: 'select', value: dtm ? 'drape' : 'plane', options: [{ value: 'drape', label: 'Drape di atas DTM' }, { value: 'plane', label: 'Bidang datar' }] },
    { key: 'd', label: 'DTM', type: 'select', value: dtm ? String(dtm.id) : '', options: dtmOptions(), show: v => v.mode === 'drape' },
    { key: 'p', type: 'html', html: `<p class="muted">Zona UTM ${crs.zone}${crs.south ? 'S' : 'N'} (ubah di GIS & Citra → Sistem koordinat). Google Satellite tunduk pada ketentuan layanan Google; Esri World Imagery gratis dengan atribusi.</p>` }
  ], { okText: 'Unduh', wide: true });
  if (!v) return;
  const b = v.area === 'data' && ext ? [ext[0], ext[1], ext[2], ext[3]] : vb;
  const z = v.z > 0 ? Math.min(21, v.z | 0) : IMG.autoZoom(b, crs.zone, crs.south, 64, (IMG.PRESETS[v.preset] || {}).max || 19);
  try {
    toast(`Mengunduh tile zoom ${z}…`);
    const r = await IMG.loadXYZ({ b, zone: crs.zone, south: crs.south, z, preset: v.preset === 'custom' ? null : v.preset, url: v.preset === 'custom' ? v.url : null, api, onProgress: (d, n) => { if (d % 8 === 0 || d === n) toast(`Mengunduh tile ${d}/${n}…`); } });
    r.img.mode = v.mode; r.img.dtmId = v.d ? +v.d : null;
    S.dirty = true; emit('images');
    toast(`Citra satelit dimuat (${r.total - r.fail}/${r.total} tile, zoom ${z}) — perbesar tampilan untuk detail lebih tajam`, r.fail ? 'warn' : 'ok');
  } catch (e) { toast(e.message, 'error'); }
}
export function removeImage(id) { IMG.removeImage(id); S.dirty = true; emit('images'); }
export async function reloadImages() {
  IMG.pruneImages();
  const todo = S.images.filter(img => !IMG.hasPixels(img.id)); if (!todo.length) return;
  const failed = [];
  for (const img of todo) {
    let last = -1;
    try {
      toast(`Memuat citra "${img.name}"…`);
      const ok = await IMG.reloadImage(img, api, img.kind === 'xyz'
        ? (d, n) => { if (d === n || d - last >= 8) { last = d; toast(`Memuat citra "${img.name}" — tile ${d}/${n}`); } }
        : (p) => { const pc = Math.floor(p * 100); if (pc >= last + 10) { last = pc; toast(`Memuat citra "${img.name}"… ${pc}%`); } });
      if (!ok) failed.push(img.name);
    } catch (e) { failed.push(img.name); console.warn(e); }
    emit('images');
  }
  if (failed.length) toast(`Citra tidak dapat dimuat: ${failed.join(', ')} (file dipindah / offline?)`, 'warn');
}
export async function imageCacheDialog() {
  if (!api?.netCacheInfo) return;
  const i = await api.netCacheInfo();
  const r = await message('Cache citra', `<p>Tile satelit yang sudah diunduh dan tekstur dasar orthophoto besar disimpan di disk sehingga membuka ulang area / proyek yang sama jauh lebih cepat (tile disegarkan setelah 30 hari).</p><p>Tile tersimpan: <b>${i.n.toLocaleString(NUM, PLAIN)}</b> file · <b>${fmtBytes(i.size)}</b></p>`, { buttons: [{ label: 'Hapus cache', value: 'clear' }, { label: 'Tutup', primary: true, value: null }] });
  if (r === 'clear') { await api.netCacheClear(); toast('Cache citra dihapus', 'ok'); }
}

// =====================================================================
// IMPOR DATA LAPANGAN (TXT/CSV) DENGAN EDITOR + SCRIPT PYTHON
// =====================================================================
// Data Studio: editor tabel ala Excel (struktur sama dengan script Python "Surpac Data Studio")
export async function fieldImport(given) {
  let file = given && given[0];
  if (!file) { const r = await openText([{ name: 'Data lapangan', extensions: ['txt', 'csv', 'xyz', 'pts', 'dat', 'raw', 'asc'] }], false, 'Buka data lapangan'); file = r[0]; }
  if (!file) return;
  const res = await openDataStudio(file, { api });
  if (!res) return;
  importStudioResult(res);
}
export async function newDataStudio() {
  const res = await openDataStudio({ name: 'Data baru.txt', path: null, text: '' }, { api });
  if (res) importStudioResult(res);
}
function importStudioResult(res) {
  checkpoint();
  const ok = applyImport({ layers: [{ name: res.name, items: res.items }], dtms: [] }, res.fileName || res.name);
  if (!ok) return;
  emit('imported');
  const nP = res.items.reduce((s, i) => s + i.pts.length, 0);
  const extra = [res.skipped ? `${res.skipped} baris tidak valid dilewati` : '', res.codes.length ? `kode → string: ${res.codes.slice(0, 6).map(c => `${c.code}=${c.sn}`).join(', ')}${res.codes.length > 6 ? '…' : ''}` : ''].filter(Boolean).join(' • ');
  toast(`Impor ${nP.toLocaleString(NUM, PLAIN)} titik dalam ${res.items.length} string ke layer "${res.name}"${extra ? ' — ' + extra : ''}`, res.skipped ? 'warn' : 'ok');
}
// Surpac Data Studio Pro v3 (script Python pengguna, tema MineGeo) — dijalankan, lalu hasil "Kirim ke MineGeo" diimpor
export async function runPyStudio() {
  if (!api) { toast('Hanya di aplikasi desktop', 'warn'); return; }
  const script = await api.toolPath('surpac_data_studio_pro_v3.py');
  if (!script) { toast('Script surpac_data_studio_pro_v3.py tidak ditemukan di folder instalasi', 'error'); return; }
  let cfg = {}; try { cfg = JSON.parse(localStorage.getItem('mg-python') || '{}'); } catch { }
  const input = await api.pickFile({ title: 'Pilih TXT lapangan untuk dibuka (Batal = buka kosong)', filters: [{ name: 'Data lapangan', extensions: ['txt', 'csv', 'dat'] }] });
  toast('Surpac Data Studio (Python) dibuka — klik "Kirim ke MineGeo" bila selesai');
  const r = await api.runPython({ script, input: input || '', args: input ? ['{input}', '--minegeo', '{output}'] : ['--minegeo', '{output}'], outExt: '.csv', timeout: 86400, python: cfg.python || null });
  if (r.error) { message('Python', `<p style="color:#f43f5e">${esc(r.error)}</p><p class="muted">Data Studio bawaan MineGeo (menu Impor → Data lapangan) tidak memerlukan Python.</p>`); return; }
  if (!r.output) {
    if (r.code !== 0 && r.stderr) message('Python berhenti dengan error', `<pre class="pylog err">${esc(r.stderr.slice(-6000))}</pre>`, { wide: true });
    else toast('Jendela Python ditutup tanpa "Kirim ke MineGeo"', 'warn');
    return;
  }
  const rows = DS.parseText(r.output, ',');
  const res = DS.buildItems(rows, { sn: 0, n: 1, e: 2, z: 3, d: 4 }, 'lines');
  if (!res.items.length) { toast('Data dari Python tidak berisi koordinat valid', 'warn'); return; }
  importStudioResult({ ...res, name: input ? baseName(input.split(/[\\/]/).pop()) : 'Data Studio', fileName: 'python.csv' });
}
export async function runPython() {
  if (!api) { toast('Menjalankan Python hanya di aplikasi desktop', 'warn'); return; }
  let cfg = {}; try { cfg = JSON.parse(localStorage.getItem('mg-python') || '{}'); } catch { }
  const v = await form('Jalankan script Python', [
    { key: 'script', label: 'File script (.py)', value: cfg.script || '', placeholder: 'C:\\\\Survey\\\\olah_data.py' },
    { key: 'pickS', type: 'html', html: '<button class="btn" type="button" id="pyPickS">Pilih script…</button>' },
    { key: 'input', label: 'File input (TXT lapangan), opsional', value: cfg.input || '' },
    { key: 'pickI', type: 'html', html: '<button class="btn" type="button" id="pyPickI">Pilih file input…</button>' },
    { key: 'args', label: 'Argumen', value: cfg.args ?? '{input} {output}', hint: '{input} = file input, {output} = file hasil yang akan dibaca MineGeo, {tmp} = folder sementara' },
    { key: 'outExt', label: 'Format file hasil {output}', type: 'select', value: cfg.outExt || '.csv', options: [{ value: '.csv', label: 'CSV / TXT (dibuka di editor impor)' }, { value: '.str', label: 'String Surpac (.str)' }, { value: '.dxf', label: 'DXF' }] },
    { key: 'python', label: 'Lokasi python.exe (kosong = otomatis)', value: cfg.python || '' }
  ], { okText: 'Jalankan', wide: true, onMount: (b, inputs) => {
    b.querySelector('#pyPickS').onclick = async () => { const p = await api.pickFile({ title: 'Pilih script Python', filters: [{ name: 'Python', extensions: ['py', 'pyw'] }] }); if (p) inputs.script.value = p; };
    b.querySelector('#pyPickI').onclick = async () => { const p = await api.pickFile({ title: 'Pilih file input', filters: [{ name: 'Data', extensions: ['txt', 'csv', 'dat', 'raw', '*'] }] }); if (p) inputs.input.value = p; };
  } });
  if (!v || !v.script) return;
  try { localStorage.setItem('mg-python', JSON.stringify(v)); } catch { }
  toast('Menjalankan script Python…');
  const args = (v.args || '').match(/"[^"]*"|\S+/g)?.map(a => a.replace(/^"|"$/g, '')) || [];
  const r = await api.runPython({ script: v.script, input: v.input, args, outExt: v.outExt, python: v.python || null });
  if (r.error) { message('Python', `<p style="color:#f43f5e">${esc(r.error)}</p>`); return; }
  const log = `<p>Python: <b>${esc(r.exe)}</b> • kode keluar ${r.code}</p>${r.stdout ? `<h4>Output</h4><pre class="pylog">${esc(r.stdout.slice(-6000))}</pre>` : ''}${r.stderr ? `<h4>Pesan / error</h4><pre class="pylog err">${esc(r.stderr.slice(-6000))}</pre>` : ''}`;
  const text = r.output ?? (/^\s*[^\n]*[,;\t][^\n]*\n/.test(r.stdout || '') ? r.stdout : null);
  const next = await message('Hasil script Python', log + (text ? '<p>Script menghasilkan data — buka di Data Studio untuk diperiksa lalu diimpor?</p>' : '<p class="muted">Tidak ada file hasil {output} maupun data tabel di output.</p>'), { wide: true, buttons: text ? [{ label: 'Tutup', value: null }, { label: 'Buka di Data Studio', primary: true, value: true }] : [{ label: 'Tutup', primary: true, value: null }] });
  if (!next || !text) return;
  const nm = baseName((v.input || v.script).split(/[\\/]/).pop()) + '_py';
  if (v.outExt === '.str') { checkpoint(); if (applyImport(IO.parseSTR(text, nm), nm + '.str')) emit('imported'); }
  else if (v.outExt === '.dxf') { checkpoint(); if (applyImport(IO.parseDXF(text, nm), nm + '.dxf')) emit('imported'); }
  else await fieldImport([{ name: nm + '.csv', path: null, text }]);
}

// =====================================================================
// SEMBUNYIKAN / TAMPILKAN OBJEK (Ctrl+H / Ctrl+G)
// =====================================================================
export function hiddenCount(ly) { return ly ? ly.items.filter(i => i.hidden).length : S.project.layers.reduce((s, l) => s + l.items.filter(i => i.hidden).length, 0); }
export async function hideSel() {
  const a = await ensureSel('Sembunyikan'); if (!a.length) return;
  a.forEach(({ item }) => { item.hidden = true; });
  S.sel = []; S.dirty = true; emit('visual'); emit('selection');
  toast(`${a.length} objek disembunyikan — Ctrl+G untuk menampilkan semua`, 'ok');
}
export function unhideAll() {
  const n = hiddenCount(); if (!n) { toast('Tidak ada objek tersembunyi'); return; }
  S.project.layers.forEach(l => l.items.forEach(i => { delete i.hidden; }));
  S.dirty = true; emit('visual'); emit('selection'); toast(`${n} objek ditampilkan kembali`, 'ok');
}
export async function isolateSel() {
  const a = await ensureSel('Isolasi'); if (!a.length) return;
  const keep = new Set(a.map(x => x.item.id)); let n = 0;
  S.project.layers.forEach(l => { if (l.visible) l.items.forEach(i => { if (!keep.has(i.id)) { i.hidden = true; n++; } }); });
  S.dirty = true; emit('visual'); emit('selection'); toast(`Hanya ${a.length} objek terpilih yang tampil (${n} disembunyikan) — Ctrl+G untuk menampilkan semua`, 'ok');
}

// =====================================================================
// BOUNDARY OTOMATIS (dari DTM atau titik terluar objek)
// =====================================================================
import * as BND from './boundary.js';
export async function autoBoundary() {
  const sel = selItems();
  const lopts = S.project.layers.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.reduce((s, i) => s + i.pts.length, 0).toLocaleString(NUM, PLAIN)} titik)` }));
  if (!lopts.length && !S.project.dtms.length) { toast('Belum ada data', 'warn'); return; }
  const srcOpts = [...(lopts.length ? [{ value: 'layer', label: 'Titik terluar objek di layer' }] : []), ...(sel.length ? [{ value: 'sel', label: `Titik terluar ${sel.length} objek terpilih` }] : []), ...(S.project.dtms.length ? [{ value: 'dtm', label: 'Tepi luar DTM' }] : [])];
  const v = await form('Buat boundary otomatis', [
    { key: 'src', label: 'Sumber', type: 'select', value: sel.length ? 'sel' : (lopts.length ? 'layer' : 'dtm'), options: srcOpts },
    { key: 'layers', label: 'Layer', type: 'checklist', value: [String(activeLayer().id)], options: lopts, show: v => v.src === 'layer' },
    { key: 'dtm', label: 'DTM', type: 'select', options: dtmOptions(), show: v => v.src === 'dtm' },
    { key: 'mode', label: 'Bentuk', type: 'select', value: 'concave', options: [{ value: 'concave', label: 'Mengikuti titik terluar (concave)' }, { value: 'convex', label: 'Cembung (convex hull)' }], show: v => v.src !== 'dtm' },
    { key: 'L', label: 'Panjang sisi maks. boundary (m), 0 = otomatis', type: 'number', value: 0, step: 'any', show: v => v.src !== 'dtm' && v.mode === 'concave', hint: 'Semakin kecil semakin mengikuti lekukan data. Otomatis = 3 × jarak antar titik rata-rata.' },
    { key: 'buf', label: 'Perlebar keluar (m), 0 = tepat di titik terluar', type: 'number', value: 0, step: 'any' },
    { key: 'holes', label: 'Sertakan lubang DTM (string 2)', type: 'checkbox', value: false, show: v => v.src === 'dtm' },
    { key: 'out', label: 'Simpan ke', type: 'select', value: 'new', options: [{ value: 'new', label: 'Layer baru "Boundary"' }, { value: 'active', label: `Layer aktif (${activeLayer().name})` }] },
    { key: 'sn', label: 'Nomor string boundary', type: 'number', value: 1 },
    { key: 'clip', label: 'Lanjut klip data dengan boundary ini', type: 'checkbox', value: false }
  ], { okText: 'Buat boundary', wide: true });
  if (!v) return;
  let loops = [], info = '';
  try {
    if (v.src === 'dtm') {
      const d = getDTM(+v.dtm); const r = BND.dtmOutline(d);
      loops = r.filter(l => !l.hole || v.holes).map(l => ({ pts: l.pts, hole: l.hole }));
      info = `${r.filter(l => !l.hole).length} batas luar${r.some(l => l.hole) ? `, ${r.filter(l => l.hole).length} lubang` : ''} dari DTM "${d.name}"`;
    } else {
      const items = v.src === 'sel' ? sel.map(x => x.item) : S.project.layers.filter(l => v.layers.includes(String(l.id))).flatMap(l => l.items.filter(i => !i.hidden));
      const pts = items.flatMap(i => i.pts);
      let L = v.L;
      if (v.mode === 'concave' && !(L > 0)) { L = BND.medianEdge(pts) * 3; }
      const r = BND.hullFromPoints(pts, { mode: v.mode, maxEdge: L });
      loops = r.loops.map(p => ({ pts: p, hole: false }));
      info = `${pts.length.toLocaleString(NUM, PLAIN)} titik sumber • ${v.mode === 'convex' ? 'convex hull' : `concave, sisi maks ${fD(L)} m`}`;
    }
  } catch (e) { toast('Gagal membuat boundary: ' + e.message, 'error'); return; }
  if (!loops.length) { toast('Boundary tidak terbentuk', 'warn'); return; }
  if (v.buf) loops = loops.map(l => {
    const a0 = BND.polygonArea(l.pts);
    let o = MOD.offsetPolyline(l.pts, true, Math.abs(v.buf), 1, 'dz', 0);
    const grow = (BND.polygonArea(o) > a0) === (v.buf > 0) !== !!l.hole;
    if (!grow) o = MOD.offsetPolyline(l.pts, true, Math.abs(v.buf), -1, 'dz', 0);
    return { ...l, pts: o };
  });
  checkpoint();
  const ly = v.out === 'new' ? addLayer('Boundary') : activeLayer();
  const made = loops.map(l => ({ layer: ly, item: addItem(ly, { type: 'line', sn: l.hole ? 2 : (v.sn | 0 || 1), closed: true, pts: l.pts.map(p => [p[0], p[1], +p[2] || 0, l.hole ? 'lubang' : 'bdy']) }) }));
  S.activeLayerId = ly.id; setSel(made); emit('changed'); emit('selection');
  const A = loops.filter(l => !l.hole).reduce((s, l) => s + BND.polygonArea(l.pts), 0);
  toast(`Boundary dibuat: ${made.length} string, luas ${fA(A)} m² (${fmt(A / 10000, 4)} ha) — ${info}`, 'ok');
  if (v.clip) await clipDialog();
}

// =====================================================================
// TAMPIL / SEMBUNYI PER NOMOR STRING (F4)
// =====================================================================
export function hideStrings(sns, hide = true) {
  const set = new Set(sns.map(Number)); let n = 0;
  S.project.layers.forEach(l => { if (l.visible) l.items.forEach(i => { if (set.has(i.sn) && !!i.hidden !== hide) { if (hide) i.hidden = true; else delete i.hidden; n++; } }); });
  S.sel = S.sel.filter(r => { const f = findItemById(r.itemId); return f && !f.hidden; });
  S.dirty = true; emit('visual'); emit('selection'); return n;
}
export function showOnlyStrings(sns) {
  const set = new Set(sns.map(Number)); let n = 0;
  S.project.layers.forEach(l => { if (l.visible) l.items.forEach(i => { const h = !set.has(i.sn); if (h) { i.hidden = true; n++; } else delete i.hidden; }); });
  S.sel = S.sel.filter(r => { const f = findItemById(r.itemId); return f && !f.hidden; });
  S.dirty = true; emit('visual'); emit('selection'); return n;
}
function findItemById(id) { for (const l of S.project.layers) for (const i of l.items) if (i.id === id) return i; return null; }
// LABEL PER NOMOR STRING: label No./Desk/Z layer dapat dibatasi / dikecualikan per nomor string
export async function stringLabels(layerId = null) {
  const layer = layerId ? getLayer(layerId) : activeLayer();
  if (!layer) { toast('Pilih layer dulu', 'warn'); return; }
  if (layer.contour) { toast('Layer kontur memakai label kontur sendiri', 'warn'); return; }
  const rows = new Map();
  layer.items.forEach(i => { const r = rows.get(i.sn) || { sn: i.sn, n: 0, pts: 0, item: i }; r.n++; r.pts += i.pts.length; rows.set(i.sn, r); });
  const list = [...rows.values()].sort((a, b) => a.sn - b.sn);
  if (!list.length) { toast(`Layer "${layer.name}" belum berisi string`, 'warn'); return; }
  const K = ['sn', 'desc', 'z'], KN = { sn: 'No.', desc: 'Desk', z: 'Z' };
  const L = layer.labels || {};
  const body = document.createElement('div');
  body.innerHTML = `<div class="muted" style="margin-bottom:8px">Layer <b>${esc(layer.name)}</b> — pengaturan layer: ${K.filter(k => L[k]).map(k => KN[k]).join(' · ') || 'tanpa label'}. Centang label yang ditampilkan untuk tiap nomor string; string yang tidak diubah tetap mengikuti layer.</div>
    <div class="btnrow" style="margin-bottom:8px"><input class="sl-f" placeholder="Filter nomor string, mis. 1-5, 20" style="flex:1;min-width:160px"><button class="btn" data-q="only" title="Matikan semua label pada string yang tidak lolos filter">Matikan string lain</button><button class="btn" data-q="reset" title="Semua string kembali mengikuti pengaturan layer">Ikuti layer</button></div>
    <div class="sl-head sv-row" style="cursor:default"><b style="width:110px">String</b>${K.map(k => `<label class="sl-hk" title="Centang / hapus centang ${KN[k]} untuk semua string yang tampil"><input type="checkbox" data-hk="${k}"> ${KN[k]}</label>`).join('')}<span class="muted"></span></div>
    <div class="sv-list">${list.map(r => { const e = labelsFor(layer, r.item); const st = styleForSn(r.sn, layer); const col = (st && st.color) || layer.color || '#94a3b8';
      return `<div class="sv-row sl-row" data-sn="${r.sn}"><i style="background:${col}"></i><b style="width:92px">String ${r.sn}</b>${K.map(k => `<label class="sl-k"><input type="checkbox" data-k="${k}" ${e[k] ? 'checked' : ''}> ${KN[k]}</label>`).join('')}<span class="muted">${r.n} segmen • ${r.pts.toLocaleString(NUM, PLAIN)} titik</span></div>`; }).join('')}</div>`;
  const rowsEl = () => [...body.querySelectorAll('.sl-row')];
  const vis = () => rowsEl().filter(r => r.style.display !== 'none');
  const inRange = (sn, q) => q.split(/[,;\s]+/).filter(Boolean).some(t => { const m = t.match(/^(\d+)\s*-\s*(\d+)$/); return m ? sn >= +m[1] && sn <= +m[2] : +t === sn; });
  const syncHead = () => K.forEach(k => { const v = vis(); const hk = body.querySelector(`[data-hk="${k}"]`); const c = v.filter(r => r.querySelector(`[data-k="${k}"]`).checked).length; hk.checked = v.length > 0 && c === v.length; hk.indeterminate = c > 0 && c < v.length; });
  body.querySelector('.sl-f').oninput = (e) => { const q = e.target.value.trim(); rowsEl().forEach(r => { r.style.display = !q || inRange(+r.dataset.sn, q) ? '' : 'none'; }); syncHead(); };
  body.querySelectorAll('[data-hk]').forEach(h => h.onchange = () => { vis().forEach(r => { r.querySelector(`[data-k="${h.dataset.hk}"]`).checked = h.checked; }); syncHead(); });
  body.querySelectorAll('[data-k]').forEach(c => c.onchange = syncHead);
  body.querySelector('[data-q="only"]').onclick = () => { rowsEl().forEach(r => { if (r.style.display === 'none') r.querySelectorAll('[data-k]').forEach(c => { c.checked = false; }); }); syncHead(); };
  body.querySelector('[data-q="reset"]').onclick = () => { rowsEl().forEach(r => K.forEach(k => { r.querySelector(`[data-k="${k}"]`).checked = !!L[k]; })); syncHead(); };
  syncHead();
  const ok = await message('Label per nomor string', '', { body, wide: true, buttons: [{ label: 'Batal', value: null }, { label: 'Terapkan', primary: true, value: true }] });
  if (!ok) return false;
  checkpoint();
  rowsEl().forEach(r => K.forEach(k => setStrLabel(layer, +r.dataset.sn, k, r.querySelector(`[data-k="${k}"]`).checked)));
  S.dirty = true; emit('changed');
  const nOv = layer.lblStr ? Object.keys(layer.lblStr).length : 0;
  toast(nOv ? `Label layer "${layer.name}": ${nOv} nomor string diatur khusus, sisanya mengikuti layer` : `Label layer "${layer.name}" mengikuti pengaturan layer`, 'ok');
  return true;
}
export async function stringVisibility() {
  const L = S.project.layers.filter(l => l.visible);
  if (!L.length) { toast('Belum ada layer yang tampil', 'warn'); return; }
  const rows = new Map();
  L.forEach(l => l.items.forEach(i => { const r = rows.get(i.sn) || { sn: i.sn, n: 0, hid: 0, pts: 0, layers: new Set() }; r.n++; r.pts += i.pts.length; if (i.hidden) r.hid++; r.layers.add(l.name); rows.set(i.sn, r); }));
  const list = [...rows.values()].sort((a, b) => a.sn - b.sn);
  const { styleForSn } = await import('./styles.js');
  const body = document.createElement('div');
  body.innerHTML = `<div class="btnrow" style="margin-bottom:8px"><button class="btn" data-q="all">Tampilkan semua</button><button class="btn" data-q="none">Sembunyikan semua</button><button class="btn" data-q="inv">Balik</button><input class="sv-f" placeholder="Filter nomor, mis. 1-5, 20" style="flex:1;min-width:140px"></div>
    <div class="sv-list">${list.map(r => { const st = styleForSn(r.sn); const col = (st && st.color) || '#94a3b8'; return `<label class="sv-row" data-sn="${r.sn}"><input type="checkbox" ${r.hid < r.n ? 'checked' : ''}><i style="background:${col}"></i><b>String ${r.sn}</b><span class="muted">${r.n} segmen • ${r.pts.toLocaleString(NUM, PLAIN)} titik${r.hid ? ` • ${r.hid} tersembunyi` : ''} • ${esc([...r.layers].join(', '))}</span></label>`; }).join('')}</div>`;
  const boxes = () => [...body.querySelectorAll('.sv-row')];
  body.querySelectorAll('[data-q]').forEach(b => b.onclick = () => boxes().forEach(r => { if (r.style.display === 'none') return; const c = r.querySelector('input'); c.checked = b.dataset.q === 'all' ? true : b.dataset.q === 'none' ? false : !c.checked; }));
  const inRange = (sn, q) => q.split(/[,;\s]+/).filter(Boolean).some(t => { const m = t.match(/^(\d+)\s*-\s*(\d+)$/); return m ? sn >= +m[1] && sn <= +m[2] : +t === sn; });
  body.querySelector('.sv-f').oninput = (e) => { const q = e.target.value.trim(); boxes().forEach(r => { r.style.display = !q || inRange(+r.dataset.sn, q) ? '' : 'none'; }); };
  const ok = await message('Tampil / sembunyi per string', '', { body, wide: true, buttons: [{ label: 'Batal', value: null }, { label: 'Terapkan', primary: true, value: true }] });
  if (!ok) return;
  const show = boxes().filter(r => r.querySelector('input').checked).map(r => +r.dataset.sn);
  const hide = boxes().filter(r => !r.querySelector('input').checked).map(r => +r.dataset.sn);
  checkpoint(); hideStrings(show, false); hideStrings(hide, true);
  toast(`${show.length} string tampil, ${hide.length} string disembunyikan`, 'ok');
}

// =====================================================================
// GABUNG OBJEK TERPILIH (J dengan 2+ objek terpilih) — ujung terdekat disambung berurutan
// =====================================================================
export function joinSelected() {
  const all = dropLocked(selItems()).filter(x => x.item.type === 'line' ? !x.item.closed && x.item.pts.length > 1 : x.item.pts.length === 1);
  if (all.length < 2) { toast('Pilih minimal 2 garis terbuka / titik mandiri untuk digabung', 'warn'); return false; }
  checkpoint();
  const ends = (it) => [it.pts[0], it.pts[it.pts.length - 1]];
  let cur = all[0]; const rest = all.slice(1); let n = 1;
  while (rest.length) {
    // cari pasangan ujung terdekat antara rangkaian sekarang dan objek tersisa
    let best = null;
    const ce = ends(cur.item);
    rest.forEach((o, k) => {
      const oe = ends(o.item);
      [[0, 0], [0, 1], [1, 0], [1, 1]].forEach(([a, b]) => { const d = Math.hypot(ce[a][0] - oe[b][0], ce[a][1] - oe[b][1]); if (!best || d < best.d) best = { k, a, b, d }; });
    });
    const o = rest.splice(best.k, 1)[0];
    const A = { layer: cur.layer, item: cur.item, end: best.a ? 'end' : 'start' };
    const B = o.item.type === 'points' ? { layer: o.layer, item: o.item, idx: 0 } : { layer: o.layer, item: o.item, end: best.b ? 'end' : 'start' };
    if (cur.item.type === 'points') { A.idx = 0; delete A.end; }
    // joinAny menyambung A(ujung) → B; bila A di ujung awal, balik dulu agar arah terjaga
    if (A.end === 'start') { cur.item.pts.reverse(); A.end = 'end'; }
    const r = E.joinAny(A, B);
    cur = { layer: cur.layer, item: r.item }; n++;
  }
  setSel([cur]); emit('changed'); emit('selection');
  toast(`${n} objek digabung menjadi string ${cur.item.sn} (${cur.item.pts.length} titik)`, 'ok');
  return true;
}
