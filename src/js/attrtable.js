// MineGeo - TABEL ATRIBUT (seperti GIS): atribut per objek (mis. dari Shapefile .dbf), edit sel, tambah / hapus /
// ganti nama kolom, buat tabel untuk layer mana pun, kalkulator kolom (ekspresi), pilih dengan ekspresi, statistik,
// urutkan, cari, sinkron dengan seleksi di peta, hapus objek, ekspor CSV. Disimpan di proyek & ikut ekspor Shapefile.
import { S, emit, on, selItems, setSel, checkpoint, getLayer, activeLayer } from './state.js';
import { polyArea, polyLength } from './geom.js';
import { compileExpr } from './actions.js';
import { toast, esc, form, message, fmt, floatPanel } from './ui.js';
import { compileQuery } from './tsearch.js';

const api = typeof window !== 'undefined' ? window.mg : null;
const RH = 24;   // tinggi baris (px)
// mode: 'obj' = satu baris per objek, 'vtx' = satu baris per titik/vertex (X, Y, Z, deskripsi); mark = titik yang ditandai di peta
const T = { open: false, layerId: null, edit: false, sort: null, dir: 1, q: '', onlySel: false, rows: [], h: null, col: null, mode: 'obj', mark: null };
export const tableState = () => T;
const TYPES = { C: 'Teks', N: 'Angka', L: 'Ya/Tidak', D: 'Tanggal' };
const TYPE_LBL = { ...TYPES, F: 'Angka (float)' };
const isNum = (t) => t === 'N' || t === 'F';
const num = (s) => { const t = String(s).trim().replace(',', '.'); return t !== '' && isFinite(+t) ? +t : null; };

// ---------- skema & nilai ----------
export function fieldsOf(ly) {
  if (Array.isArray(ly.fields)) return ly.fields;
  // layer tanpa skema tetapi objeknya beratribut → turunkan dari isi
  const names = new Map();
  for (const it of ly.items) if (it.attr) for (const [k, v] of Object.entries(it.attr)) if (!names.has(k)) names.set(k, typeof v === 'number' ? 'N' : typeof v === 'boolean' ? 'L' : 'C');
  return [...names].map(([name, type]) => ({ name, type, len: type === 'N' ? 18 : 80, dec: type === 'N' ? 3 : 0 }));
}
function ensureSchema(ly) { if (!Array.isArray(ly.fields)) ly.fields = fieldsOf(ly).map(f => ({ ...f })); return ly.fields; }
export function coerce(f, v) {
  if (v === undefined || v === null) return null;
  if (isNum(f.type)) { if (v === '' || v === null) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); if (!Number.isFinite(n)) return null; return f.dec > 0 ? Math.round(n * 10 ** f.dec) / 10 ** f.dec : (f.dec === 0 && f.int ? Math.round(n) : n); }
  if (f.type === 'L') { if (typeof v === 'boolean') return v; const t = String(v).trim().toUpperCase(); return ['Y', 'YA', 'T', 'TRUE', '1', 'BENAR'].includes(t) ? true : ['N', 'TIDAK', 'F', 'FALSE', '0', 'SALAH'].includes(t) ? false : null; }
  if (f.type === 'D') { const t = String(v).trim(); const m = t.match(/^(\d{4})-?(\d{2})-?(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : (t || null); }
  const s = String(v); return f.len ? s.slice(0, f.len) : s;
}
const show = (f, v) => v === null || v === undefined ? '' : f.type === 'L' ? (v ? 'Ya' : 'Tidak') : isNum(f.type) && typeof v === 'number' ? (f.dec > 0 ? v.toFixed(f.dec) : String(v)) : String(v);
// besaran geometri (dipakai kolom bawaan & kalkulator: $area, $length, ...)
export function geomVars(it, i = 0) {
  const P = it.pts; const n = P.length;
  const poly = it.type === 'line' && it.closed && n > 2;
  let cx = 0, cy = 0, cz = 0; for (const p of P) { cx += p[0]; cy += p[1]; cz += +p[2] || 0; } if (n) { cx /= n; cy /= n; cz /= n; }
  let zmin = Infinity, zmax = -Infinity; for (const p of P) { const z = +p[2] || 0; if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
  return {
    $id: i + 1, $sn: it.sn, $n: n, $type: it.type === 'points' ? 'titik' : poly ? 'polygon' : 'garis',
    $area: poly ? Math.abs(polyArea(P)) : 0, $length: it.type === 'line' ? polyLength(P, it.closed, false) : 0, $length3d: it.type === 'line' ? polyLength(P, it.closed, true) : 0,
    $perimeter: poly ? polyLength(P, true, false) : 0, $x: n === 1 ? P[0][0] : cx, $y: n === 1 ? P[0][1] : cy, $z: n === 1 ? (+P[0][2] || 0) : cz,
    $zmin: n ? zmin : 0, $zmax: n ? zmax : 0, $desc: P.find(p => p[3])?.[3] || ''
  };
}
// besaran geometri per objek selama satu tampilan tabel (mode Titik: ribuan baris berasal dari objek yang sama)
const GV = new Map();
const gvOf = (it, i) => { let g = GV.get(it); if (!g) GV.set(it, g = geomVars(it, i)); return g; };
const GVARS = ['$id', '$sn', '$n', '$type', '$area', '$length', '$length3d', '$perimeter', '$x', '$y', '$z', '$zmin', '$zmax', '$desc'];
const XFN = {
  concat: (...a) => a.map(x => (x ?? '')).join(''), len: (t) => String(t ?? '').length, left: (t, n) => String(t ?? '').slice(0, n), right: (t, n) => String(t ?? '').slice(-n),
  substr: (t, a, n) => String(t ?? '').substr(Math.max(0, a - 1), n), if: (c, a, b) => (c ? a : b), coalesce: (...a) => a.find(x => x !== null && x !== undefined && x !== ''),
  isnull: (v) => v === null || v === undefined || v === '', to_int: (v) => Math.trunc(parseFloat(v) || 0), to_real: (v) => parseFloat(String(v ?? '').replace(',', '.')) || 0,
  to_string: (v) => String(v ?? ''), contains: (t, s) => String(t ?? '').toUpperCase().includes(String(s ?? '').toUpperCase()), startswith: (t, s) => String(t ?? '').toUpperCase().startsWith(String(s ?? '').toUpperCase()),
  ha: (m2) => m2 / 10000, today: () => new Date().toISOString().slice(0, 10)
};
export function compileFor(ly, src) { return compileExpr(src, { vars: GVARS, fields: fieldsOf(ly).map(f => f.name), fn: XFN }); }
const envOf = (it, i) => ({ ...geomVars(it, i), __f: it.attr || {} });

// ---------- buka / tutup ----------
export function openAttrTable(layerId = null) {
  const ly = getLayer(layerId ?? S.activeLayerId) || activeLayer() || S.project.layers[0];
  if (!ly) { toast('Belum ada layer', 'warn'); return; }
  T.open = true; T.layerId = ly.id; T.sort = null; T.q = '';
  render();
}
export function closeAttrTable() { T.open = false; T.mark = null; document.getElementById('attrPanel')?.remove(); emit('attr-mark'); }
const layer = () => getLayer(T.layerId);
// nilai sel untuk pencarian / urutan (kunci kolom → nilai)
const VCOL = { $v: 'vertex', $vx: 'x', $vy: 'y', $vz: 'z', $vdesc: 'desc' };
function cellVal(r, k) {
  if (k === '$v') return r.v + 1;
  if (k === '$vx') return r.it.pts[r.v][0];
  if (k === '$vy') return r.it.pts[r.v][1];
  if (k === '$vz') { const z = r.it.pts[r.v][2]; return z === null || z === undefined || z === '' ? null : +z; }
  if (k === '$vdesc') return r.it.pts[r.v][3] ?? '';
  if (k.startsWith('$')) return gvOf(r.it, r.i)[k];
  return (r.it.attr || {})[k];
}
// baris → objek untuk compileQuery: nama kolom huruf besar (atribut + geometri: ID, SN, TYPE, X, Y, Z, DESC, VERTEX …)
function searchRow(r, F) {
  const o = {}; const g = gvOf(r.it, r.i);
  o.ID = g.$id; o.SN = g.$sn; o.TYPE = g.$type; o.TIPE = g.$type;
  if (r.v === undefined) { o.N = g.$n; o.LENGTH = g.$length; o.PANJANG = g.$length; o.AREA = g.$area; o.LUAS = g.$area; o.X = g.$x; o.Y = g.$y; o.Z = g.$z; o.ZMIN = g.$zmin; o.ZMAX = g.$zmax; o.DESC = r.it.pts.map(p => p[3] || '').filter(Boolean).join(' '); }
  else { for (const [k, n] of Object.entries(VCOL)) o[n.toUpperCase()] = cellVal(r, k); }
  for (const f of F) o[f.name.toUpperCase()] = (r.it.attr || {})[f.name];
  return o;
}
function rowsOf(ly) {
  let rows = T.mode === 'vtx' ? ly.items.flatMap((it, i) => it.pts.map((_, v) => ({ it, i, v }))) : ly.items.map((it, i) => ({ it, i }));
  if (T.onlySel) { const ids = new Set(S.sel.map(r => r.itemId)); rows = rows.filter(r => ids.has(r.it.id)); }
  if (T.q) { const F = fieldsOf(ly); let m; try { m = compileQuery(T.q); } catch { m = () => true; } rows = rows.filter(r => m(searchRow(r, F))); }
  if (T.sort) {
    const k = T.sort, d = T.dir;
    const val = (r) => cellVal(r, k);
    rows.sort((a, b) => { const x = val(a), y = val(b); if (x === y) return 0; if (x === null || x === undefined || x === '') return 1; if (y === null || y === undefined || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id', { numeric: true })) * d; });
  }
  return rows;
}
const QHELP = 'Cari: teks = mengandung • "teks" = persis • >100 <=5 =12 <>0 • 100..200 = rentang • kolom:syarat (mis. z:>550, desc:BM, sn:5..10, NAMA:"PIT A") • spasi = DAN • " | " = ATAU';
const isMark = (r) => T.mark && r.v !== undefined && r.it.pts[r.v] && r.it.pts[r.v][0] === T.mark[0] && r.it.pts[r.v][1] === T.mark[1];
function cntText(ly) {
  const nSel = S.sel.filter(r => r.layerId === ly.id).length, nF = fieldsOf(ly).length;
  if (T.mode === 'vtx') return `${T.rows.length}/${ly.items.reduce((a, it) => a + it.pts.length, 0)} titik • ${nSel} objek terpilih • ${nF} kolom`;
  return `${T.rows.length}/${ly.items.length} objek • ${nSel} terpilih • ${nF} kolom`;
}
// zoom & tandai baris: objek → bbox objek, vertex → sekitar titik itu (±radius m) + penanda berkedip
export function zoomRow(r) {
  if (!r) return;
  if (r.v !== undefined) { const p = r.it.pts[r.v]; T.mark = [p[0], p[1], +p[2] || 0]; emit('zoom-to', { pts: [p], mark: T.mark }); return; }
  T.mark = null; emit('zoom-to', { pts: r.it.pts });
}

// ---------- tampilan ----------
let H = (() => { try { return +localStorage.getItem('mg-attr-h') || 300; } catch { return 300; } })();
export function render() {
  let el = document.getElementById('attrPanel');
  if (!T.open) { el?.remove(); return; }
  const ly = layer(); if (!ly) { closeAttrTable(); return; }
  const host = document.getElementById('views'); if (!host) return;
  if (!el) {
    el = document.createElement('div'); el.id = 'attrPanel'; el.className = 'attrpanel';
    el.addEventListener('click', onClick); el.addEventListener('dblclick', onDbl); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.target.closest('.atcell-in')) { if (e.target.blur) e.target.blur(); } });
    floatPanel(el, 'attr', { handle: '.athead', onResize: () => drawRows(), place: () => { const r = host.getBoundingClientRect(); return { x: r.left + 6, y: Math.max(r.top + 40, r.bottom - H - 6), w: r.width - 12, h: H }; } });
  }
  const F = fieldsOf(ly);
  GV.clear();   // isi objek bisa berubah sejak tampilan terakhir
  const old = el.querySelector('.atbody'), keep = old && T.view === ly.id + T.mode ? [old.scrollLeft, old.scrollTop] : null; T.view = ly.id + T.mode;
  T.rows = rowsOf(ly);
  const nSel = S.sel.filter(r => r.layerId === ly.id).length;
  const vtx = T.mode === 'vtx';
  const fcols = F.map(f => ({ k: f.name, l: f.name, f, w: Math.max(80, Math.min(220, (f.len || 12) * 7)) }));
  const cols = [{ k: '$zoom', l: '◎', w: 26, geo: true, nosort: true }, { k: '$id', l: vtx ? 'Obj' : '#', w: 48, geo: true }, { k: '$type', l: 'Tipe', w: 64, geo: true }, { k: '$sn', l: 'Str', w: 50, geo: true },
    ...(vtx ? [{ k: '$v', l: 'Titik', w: 50, geo: true }, { k: '$vx', l: 'X', w: 110, vt: true }, { k: '$vy', l: 'Y', w: 110, vt: true }, { k: '$vz', l: 'Z', w: 84, vt: true }, { k: '$vdesc', l: 'Deskripsi', w: 120, vt: true }, ...fcols]
      : [...fcols, { k: '$length', l: 'Panjang (m)', w: 100, geo: true }, { k: '$area', l: 'Luas (m²)', w: 100, geo: true }])];
  T.cols = cols;
  const tw = cols.reduce((a, c) => a + c.w, 0);
  el.innerHTML = `<div class="athead" title="Seret bagian kosong judul untuk memindah • ubah ukuran di sudut kanan-bawah">
      <b>Tabel atribut</b><select class="atly" title="Layer">${S.project.layers.map(l => `<option value="${l.id}" ${l.id === ly.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
      <span class="atseg" title="Objek = satu baris per string/objek • Titik = satu baris per vertex (X, Y, Z, deskripsi)"><button class="btn ${vtx ? '' : 'on'}" data-at="mobj">Objek</button><button class="btn ${vtx ? 'on' : ''}" data-at="mvtx">Titik</button></span>
      <span class="muted atcnt">${cntText(ly)}</span>
      <label class="atchk"><input type="checkbox" data-at="edit" ${T.edit ? 'checked' : ''}> ✏ Mode edit</label>
      <span class="atsep"></span>
      <button class="btn" data-at="addcol" title="Tambah kolom (buat tabel)">＋ Kolom</button><button class="btn" data-at="rencol" title="Ganti nama / ubah kolom">Ubah kolom</button><button class="btn" data-at="delcol" title="Hapus kolom">− Kolom</button>
      <button class="btn" data-at="calc" title="Kalkulator kolom: isi kolom dengan ekspresi (luas, panjang, teks, kondisi)">∑ Kalkulator</button>
      <button class="btn" data-at="selexpr" title="Pilih objek dengan ekspresi">Pilih ekspresi</button><button class="btn" data-at="stats" title="Statistik kolom angka">Statistik</button>
      <span class="atsep"></span>
      <label class="atchk"><input type="checkbox" data-at="onlysel" ${T.onlySel ? 'checked' : ''}> Hanya terpilih</label>
      <input class="atq" data-at="q" placeholder="Cari… (mis. BM, z:>550, sn:5..10)" value="${esc(T.q)}" title="${esc(QHELP)}"><button class="ib atqx" data-at="qclr" title="Hapus pencarian">×</button>
      <button class="btn" data-at="selfound" title="Pilih semua objek hasil pencarian / filter">Pilih hasil</button>
      <button class="btn" data-at="zoom" title="Zoom ke objek terpilih (⌖ di tiap baris = zoom ke objek / titik itu)">Zoom</button><button class="btn" data-at="invsel" title="Balik seleksi di layer ini">Balik</button><button class="btn" data-at="clrsel">Kosongkan</button>
      <button class="btn danger" data-at="delrow" title="Hapus objek terpilih (baris)">Hapus baris</button><button class="btn" data-at="csv" title="Ekspor tabel ke CSV">CSV</button>
      <button class="ib atx" data-at="close" title="Tutup">✕</button>
    </div>
    <div class="atgrid"><div class="atcols" style="width:${tw}px">${cols.map(c => `<div class="atc ${c.geo ? 'geo' : ''} ${T.sort === c.k ? 'sorted' : ''}" ${c.nosort ? '' : `data-sort="${esc(c.k)}"`} style="width:${c.w}px" title="${c.f ? esc(`${c.l} — ${TYPE_LBL[c.f.type] || c.f.type}${c.f.len ? ' (' + c.f.len + (c.f.dec ? ',' + c.f.dec : '') + ')' : ''}`) : 'kolom geometri (otomatis, tidak bisa diedit)'} — klik = urutkan">${esc(c.l)}${T.sort === c.k ? (T.dir > 0 ? ' ▲' : ' ▼') : ''}</div>`).join('')}</div>
      <div class="atbody" data-noi18n><div class="atspace" style="height:${T.rows.length * RH}px;width:${tw}px"></div><div class="atrows"></div></div></div>
    ${!T.rows.length && T.q ? `<div class="atempty">Tidak ada ${vtx ? 'titik' : 'objek'} yang cocok dengan "<b>${esc(T.q)}</b>". ${esc(QHELP)}</div>` : ''}
    ${!F.length && !vtx ? `<div class="atempty">Layer ini belum punya tabel atribut. Klik <b>＋ Kolom</b> untuk membuat kolom (mis. NAMA teks, VOLUME angka), lalu isi dengan mengedit sel atau <b>∑ Kalkulator</b>.</div>` : ''}`;
  const body = el.querySelector('.atbody');
  body.addEventListener('scroll', () => { el.querySelector('.atcols').style.transform = `translateX(${-body.scrollLeft}px)`; drawRows(); });
  if (keep) { body.scrollTop = keep[1]; body.scrollLeft = keep[0]; }   // edit sel / urut tidak melompat kembali ke baris pertama
  drawRows();
}
function drawRows() {
  const el = document.getElementById('attrPanel'); if (!el) return;
  const body = el.querySelector('.atbody'), wrap = el.querySelector('.atrows'); if (!body || !wrap) return;
  const ly = layer(); const sel = new Set(S.sel.map(r => r.itemId));
  const a = Math.max(0, Math.floor(body.scrollTop / RH) - 5), b = Math.min(T.rows.length, a + Math.ceil(body.clientHeight / RH) + 10);
  let h = '';
  for (let k = a; k < b; k++) {
    const r = T.rows[k]; const g = gvOf(r.it, r.i); const at = r.it.attr || {};
    h += `<div class="atr ${sel.has(r.it.id) ? 'sel' : ''} ${isMark(r) ? 'mark' : ''}" data-row="${k}" style="top:${k * RH}px">` + T.cols.map(c => {
      let v, cls = 'atd';
      if (c.k === '$zoom') return `<div class="atd geo atzoom" data-at="zrow" title="Zoom ke ${r.v !== undefined ? 'titik' : 'objek'} ini" style="width:${c.w}px">◎</div>`;
      if (c.k === '$v') { v = r.v + 1; cls += ' geo num'; }
      else if (c.vt) { const x = cellVal(r, c.k); v = c.k === '$vdesc' ? x : x === null ? '' : x.toFixed(3); cls += c.k === '$vdesc' ? '' : ' num'; }
      else if (c.geo) { v = c.k === '$length' || c.k === '$area' ? (g[c.k] ? fmt(g[c.k], 2) : '') : g[c.k]; cls += ' geo'; }
      else { v = show(c.f, at[c.k]); if (isNum(c.f.type)) cls += ' num'; }
      return `<div class="${cls}" data-col="${esc(c.k)}" style="width:${c.w}px">${esc(v ?? '')}</div>`;
    }).join('') + '</div>';
  }
  wrap.innerHTML = h;
  void ly;
}
export function refresh() { if (T.open) render(); }
// seleksi berubah: cukup tandai baris (DOM tidak dibangun ulang → klik / edit sel tidak terputus)
function markSel() { const el = document.getElementById('attrPanel'); if (!el) return; const sel = new Set(S.sel.map(r => r.itemId)); el.querySelectorAll('.atr').forEach(r => { const x = T.rows[+r.dataset.row]; r.classList.toggle('sel', !!x && sel.has(x.it.id)); }); }
on('selection', () => { if (T.open) { if (T.onlySel) render(); else { markSel(); const c = document.querySelector('#attrPanel .atcnt'); const ly = layer(); if (c && ly) c.textContent = cntText(ly); } } });
on('changed', () => { if (T.open) render(); });
on('project', () => closeAttrTable());
export const markPoint = () => (T.open ? T.mark : null);

// ---------- interaksi ----------
let lastRow = null;
function onClick(e) {
  const ly = layer(); if (!ly) return;
  const s = e.target.closest('[data-sort]');
  if (s) { const k = s.dataset.sort; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = 1; } return render(); }
  const zr = e.target.closest('[data-at="zrow"]');
  if (zr) { const r = T.rows[+zr.closest('.atr').dataset.row]; if (r) { if (!S.sel.some(x => x.itemId === r.it.id)) { setSel([{ layer: ly, item: r.it }]); emit('selection'); } zoomRow(r); drawRows(); } return; }
  const row = e.target.closest('.atr');
  if (row && !e.target.closest('.atcell-in')) {
    const k = +row.dataset.row; const r = T.rows[k]; if (!r) return;
    const cur = S.sel.filter(x => x.layerId === ly.id).map(x => x.itemId);
    let ids;
    if (e.shiftKey && lastRow !== null) { const [a, b] = [Math.min(lastRow, k), Math.max(lastRow, k)]; ids = new Set([...cur, ...T.rows.slice(a, b + 1).map(x => x.it.id)]); }
    else if (e.ctrlKey || e.metaKey) { ids = new Set(cur); ids.has(r.it.id) ? ids.delete(r.it.id) : ids.add(r.it.id); }
    else ids = new Set([r.it.id]);
    lastRow = k;
    if (r.v !== undefined) { const p = r.it.pts[r.v]; T.mark = [p[0], p[1], +p[2] || 0]; emit('attr-mark'); drawRows(); }
    const cell = e.target.closest('.atd');
    const editNow = T.edit && cell && !cell.classList.contains('geo') && !e.shiftKey && !e.ctrlKey && !e.metaKey;
    if (!(editNow && cur.length === 1 && cur[0] === r.it.id)) { setSel(ly.items.filter(it => ids.has(it.id)).map(item => ({ layer: ly, item }))); emit('selection'); }
    if (editNow) startEdit(cell);   // mode edit: satu klik pada sel langsung mengedit
    return;
  }
  const b = e.target.closest('[data-at]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  const a = b.dataset.at;
  if (a === 'close') return closeAttrTable();
  if (a === 'mobj' || a === 'mvtx') { T.mode = a === 'mvtx' ? 'vtx' : 'obj'; T.mark = null; if (T.sort && (VCOL[T.sort] || T.sort === '$length' || T.sort === '$area')) T.sort = null; emit('attr-mark'); return render(); }
  if (a === 'qclr') { T.q = ''; return render(); }
  if (a === 'selfound') { const ids = new Set(T.rows.map(r => r.it.id)); if (!ids.size) { toast('Tidak ada hasil untuk dipilih', 'warn'); return; } setSel(ly.items.filter(it => ids.has(it.id) && !it.hidden).map(item => ({ layer: ly, item }))); emit('selection'); toast(`${ids.size} objek dipilih dari hasil ${T.q ? 'pencarian' : 'tabel'}`, 'ok'); return; }
  if (a === 'addcol') return addColumn(ly);
  if (a === 'delcol') return deleteColumn(ly);
  if (a === 'rencol') return editColumn(ly);
  if (a === 'calc') return fieldCalc(ly);
  if (a === 'selexpr') return selectByExpr(ly);
  if (a === 'stats') return stats(ly);
  if (a === 'zoom') return emit('zoom-sel');
  if (a === 'clrsel') { S.sel = S.sel.filter(r => r.layerId !== ly.id); emit('selection'); return; }
  if (a === 'invsel') { const cur = new Set(S.sel.map(r => r.itemId)); setSel(ly.items.filter(it => !cur.has(it.id) && !it.hidden).map(item => ({ layer: ly, item }))); emit('selection'); return; }
  if (a === 'delrow') return deleteRows(ly);
  if (a === 'csv') return exportCSV(ly);
}
function onChange(e) {
  const t = e.target;
  if (t.classList.contains('atly')) { T.layerId = +t.value; T.sort = null; return render(); }
  if (t.dataset.at === 'edit') { T.edit = t.checked; document.getElementById('attrPanel')?.classList.toggle('editing', T.edit); if (T.edit) toast('Mode edit: klik sel untuk mengubah • Enter simpan • Tab / Shift+Tab sel berikutnya • ↑↓ baris lain • Esc batal', 'info'); return; }
  if (t.dataset.at === 'onlysel') { T.onlySel = t.checked; return render(); }
}
function onInput(e) { if (e.target.dataset.at === 'q') { T.q = e.target.value.trim(); clearTimeout(onInput.t); onInput.t = setTimeout(() => { const pos = e.target.selectionStart; render(); const q = document.querySelector('#attrPanel .atq'); if (q) { q.focus(); q.selectionStart = q.selectionEnd = pos; } }, 250); } }
function onDbl(e) {
  const cell = e.target.closest('.atd'); if (!cell) return;
  // tanpa mode edit (atau sel geometri): klik ganda = zoom ke objek / titik baris itu
  if (!T.edit || cell.classList.contains('geo')) { const r = T.rows[+cell.closest('.atr').dataset.row]; zoomRow(r); drawRows(); return; }
  if (!cell.querySelector('.atcell-in')) startEdit(cell);
}
function startEdit(cell) {
  const ly = layer(); if (!ly) return;
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return; }
  const row = cell.closest('.atr'); const k = +row.dataset.row; const r = T.rows[k]; const name = cell.dataset.col;
  // kolom titik (mode Titik): X / Y / Z angka, Deskripsi teks → mengubah koordinat vertex itu sendiri
  const VI = { $vx: 0, $vy: 1, $vz: 2, $vdesc: 3 };
  const f = name in VI ? { name, type: name === '$vdesc' ? 'C' : 'F', vi: VI[name] } : fieldsOf(ly).find(x => x.name === name); if (!f || !r) return;
  const old = f.vi !== undefined ? r.it.pts[r.v][f.vi] : (r.it.attr || {})[name];
  let inp;
  if (f.type === 'L') { inp = document.createElement('select'); inp.innerHTML = `<option value="">(kosong)</option><option value="Y" ${old === true ? 'selected' : ''}>Ya</option><option value="N" ${old === false ? 'selected' : ''}>Tidak</option>`; }
  else { inp = document.createElement('input'); inp.type = f.type === 'D' ? 'date' : 'text'; inp.value = old === null || old === undefined ? '' : String(old); if (isNum(f.type)) inp.inputMode = 'decimal'; }
  inp.className = 'atcell-in'; cell.textContent = ''; cell.appendChild(inp); inp.focus(); inp.select?.();
  let done = false;
  const commit = (save, move = 0, down = 0) => {
    if (done) return; done = true;
    if (save) {
      const raw = inp.value; const v = f.vi !== undefined ? (f.vi === 3 ? raw : raw === '' ? (f.vi === 2 ? null : NaN) : num(raw)) : raw === '' ? null : coerce(f, raw);
      if (f.vi !== undefined) {
        if (f.vi < 3 && (v === null ? f.vi !== 2 : !isFinite(v))) toast(`"${raw}" bukan angka`, 'warn');
        else if (v !== old && !(f.vi === 3 && !raw && !old)) { checkpoint(); const p = r.it.pts[r.v]; if (f.vi === 3) { while (p.length < 4) p.push(p.length === 2 ? 0 : ''); } p[f.vi] = f.vi === 2 && v === null ? 0 : v; if (isMark(r) || T.mark) { T.mark = [p[0], p[1], +p[2] || 0]; } S.dirty = true; emit('changed'); }
      }
      else if (isNum(f.type) && raw !== '' && v === null) { toast(`"${raw}" bukan angka — kolom ${f.name} bertipe Angka`, 'warn'); }
      else if (v !== old) { checkpoint(); ensureSchema(ly); if (!r.it.attr) r.it.attr = {}; r.it.attr[name] = v; S.dirty = true; emit('changed'); }
    }
    drawRows();
    if (down) { const target = document.querySelector(`#attrPanel .atr[data-row="${k + down}"] .atd[data-col="${CSS.escape(name)}"]`); if (target) startEdit(target); return; }
    if (move) { const ci = T.cols.findIndex(c => c.k === name); let nc = null; for (let j = ci + move; j >= 0 && j < T.cols.length; j += move) if (!T.cols[j].geo) { nc = T.cols[j]; break; }
      const target = nc ? document.querySelector(`#attrPanel .atr[data-row="${k}"] .atd[data-col="${CSS.escape(nc.k)}"]`) : null; if (target) startEdit(target); }
  };
  inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && inp.tagName === 'INPUT') { ev.preventDefault(); commit(true, 0, ev.key === 'ArrowDown' ? 1 : -1); return; } if (ev.key === 'Enter') { ev.preventDefault(); commit(true, 0, 1); } else if (ev.key === 'Escape') { ev.preventDefault(); commit(false); } else if (ev.key === 'Tab') { ev.preventDefault(); commit(true, ev.shiftKey ? -1 : 1); } });
  inp.addEventListener('blur', () => commit(true));
}

// ---------- operasi kolom ----------
const validName = (n) => /^[A-Za-z_][A-Za-z0-9_]{0,9}$/.test(n);
export async function addColumn(ly, preset = null) {
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return null; }
  const v = preset || await form(`Tambah kolom — ${ly.name}`, [
    { key: 'name', label: 'Nama kolom (maks. 10 huruf/angka/_ — kompatibel Shapefile)', value: '' },
    { key: 'type', label: 'Tipe', type: 'select', value: 'C', options: Object.entries(TYPES).map(([k, l]) => ({ value: k, label: l })) },
    { key: 'len', label: 'Panjang (karakter / digit)', type: 'number', value: 40, show: (x) => x.type === 'C' || x.type === 'N' },
    { key: 'dec', label: 'Desimal', type: 'number', value: 2, show: (x) => x.type === 'N' },
    { key: 'expr', label: 'Isi awal (ekspresi, opsional) — mis. $area, $length, round($z,2), "TAMBANG"', type: 'text', value: '' }
  ], { okText: 'Tambah' });
  if (!v) return null;
  const name = String(v.name || '').trim().toUpperCase();
  if (!validName(name)) { toast('Nama kolom: huruf / angka / _, diawali huruf, maks. 10 karakter', 'warn'); return null; }
  const F = fieldsOf(ly); if (F.some(f => f.name.toUpperCase() === name)) { toast(`Kolom ${name} sudah ada`, 'warn'); return null; }
  const f = { name, type: v.type || 'C', len: v.type === 'N' ? Math.max(1, Math.min(20, +v.len || 18)) : v.type === 'C' ? Math.max(1, Math.min(254, +v.len || 40)) : v.type === 'D' ? 8 : 1, dec: v.type === 'N' ? Math.max(0, Math.min(15, +v.dec || 0)) : 0 };
  let fn = null; if (v.expr && String(v.expr).trim()) { try { fn = compileExpr(String(v.expr), { vars: GVARS, fields: F.map(x => x.name), fn: XFN }); } catch (e) { toast('Ekspresi: ' + e.message, 'error'); return null; } }
  checkpoint();
  ensureSchema(ly).push(f);
  ly.items.forEach((it, i) => { if (!it.attr) it.attr = {}; it.attr[name] = fn ? coerce(f, safe(fn, envOf(it, i))) : null; });
  S.dirty = true; emit('changed');
  toast(`Kolom ${name} (${TYPES[f.type]}) ditambahkan ke "${ly.name}"`, 'ok');
  return f;
}
const safe = (fn, env) => { try { const v = fn(env); return typeof v === 'number' && !Number.isFinite(v) ? null : v; } catch { return null; } };
async function pickColumn(ly, title, ok) {
  const F = fieldsOf(ly); if (!F.length) { toast('Belum ada kolom', 'warn'); return null; }
  const v = await form(title, [{ key: 'c', label: 'Kolom', type: 'select', value: F[0].name, options: F.map(f => ({ value: f.name, label: `${f.name} (${TYPE_LBL[f.type] || f.type})` })) }], { okText: ok });
  return v ? F.find(f => f.name === v.c) : null;
}
export async function deleteColumn(ly, name = null) {
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return false; }
  const f = name ? fieldsOf(ly).find(x => x.name === name) : await pickColumn(ly, `Hapus kolom — ${ly.name}`, 'Hapus');
  if (!f) return false;
  if (!name) { const ok = await message('Hapus kolom', `Hapus kolom <b>${esc(f.name)}</b> beserta isinya dari ${ly.items.length} objek?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] }); if (!ok) return false; }
  checkpoint();
  ly.fields = ensureSchema(ly).filter(x => x.name !== f.name);
  ly.items.forEach(it => { if (it.attr) delete it.attr[f.name]; });
  if (T.sort === f.name) T.sort = null;
  S.dirty = true; emit('changed'); toast(`Kolom ${f.name} dihapus`, 'ok');
  return true;
}
export async function editColumn(ly, name = null, preset = null) {
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return false; }
  const f = name ? fieldsOf(ly).find(x => x.name === name) : await pickColumn(ly, `Ubah kolom — ${ly.name}`, 'Pilih');
  if (!f) return false;
  const v = preset || await form(`Ubah kolom ${f.name}`, [
    { key: 'name', label: 'Nama baru', value: f.name },
    { key: 'type', label: 'Tipe (nilai dikonversi)', type: 'select', value: f.type, options: Object.entries(f.type === 'F' ? TYPE_LBL : TYPES).map(([k, l]) => ({ value: k, label: l })) },
    { key: 'len', label: 'Panjang', type: 'number', value: f.len, show: (x) => x.type === 'C' || isNum(x.type) },
    { key: 'dec', label: 'Desimal', type: 'number', value: f.dec || 0, show: (x) => isNum(x.type) }
  ], { okText: 'Simpan' });
  if (!v) return false;
  const nn = String(v.name || '').trim().toUpperCase();
  if (!validName(nn)) { toast('Nama kolom tidak valid', 'warn'); return false; }
  if (nn !== f.name && fieldsOf(ly).some(x => x.name === nn)) { toast(`Kolom ${nn} sudah ada`, 'warn'); return false; }
  checkpoint();
  const old = f.name; const F = ensureSchema(ly); const tgt = F.find(x => x.name === old);
  const nf = { name: nn, type: v.type || f.type, len: +v.len || f.len, dec: isNum(v.type || f.type) ? (+v.dec || 0) : 0 };
  Object.assign(tgt, nf);
  ly.items.forEach(it => { if (!it.attr) return; const val = it.attr[old]; if (nn !== old) delete it.attr[old]; it.attr[nn] = coerce(nf, val); });
  if (T.sort === old) T.sort = nn;
  S.dirty = true; emit('changed'); toast(`Kolom ${old}${nn !== old ? ' → ' + nn : ''} diperbarui`, 'ok');
  return true;
}
const HELP = `<details class="athelp"><summary>Bantuan ekspresi</summary><p>Kolom: <code>NAMA</code> atau <code>[NAMA]</code>. Geometri: <code>$area</code> (m²), <code>$length</code>, <code>$length3d</code>, <code>$perimeter</code>, <code>$x $y $z</code> (titik / pusat), <code>$zmin $zmax</code>, <code>$n</code> jumlah vertex, <code>$sn</code> nomor string, <code>$id</code> nomor baris, <code>$desc</code>, <code>$type</code>.
  Operator: <code>+ - * / % ^</code>, <code>== != &lt; &gt; &lt;= &gt;=</code>, <code>&amp;&amp; ||</code>, <code>kondisi ? a : b</code>. Fungsi: round(v,d), abs, min, max, sqrt, upper, lower, trim, replace(t,a,b), concat(a,b,…), len, left(t,n), right(t,n), substr(t,mulai,n), if(k,a,b), coalesce(a,b), isnull(v), to_int, to_real, to_string, contains(t,s), startswith(t,s), ha(m2), today().
  Contoh: <code>round($area,2)</code> • <code>ha($area)</code> • <code>concat("BLOK-", $sn)</code> • <code>$z &gt; 120 ? "ATAS" : "BAWAH"</code> • <code>VOLUME * 2.5</code></p></details>`;
export async function fieldCalc(ly, preset = null) {
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return false; }
  const F = fieldsOf(ly);
  const nSel = S.sel.filter(r => r.layerId === ly.id).length;
  const v = preset || await form(`Kalkulator kolom — ${ly.name}`, [
    { key: 'tgt', label: 'Kolom hasil', type: 'select', value: F[0]?.name || '__new', options: [...F.map(f => ({ value: f.name, label: `${f.name} (${TYPE_LBL[f.type] || f.type})` })), { value: '__new', label: '＋ Kolom baru…' }] },
    { key: 'nn', label: 'Nama kolom baru', value: 'HASIL', show: (x) => x.tgt === '__new' },
    { key: 'nt', label: 'Tipe kolom baru', type: 'select', value: 'N', options: Object.entries(TYPES).map(([k, l]) => ({ value: k, label: l })), show: (x) => x.tgt === '__new' },
    { key: 'nd', label: 'Desimal', type: 'number', value: 3, show: (x) => x.tgt === '__new' && x.nt === 'N' },
    { key: 'expr', label: 'Ekspresi', type: 'textarea', rows: 3, value: '' },
    { key: 'only', label: `Hanya objek terpilih (${nSel})`, type: 'checkbox', value: nSel > 0 },
    { key: 'pv', type: 'html', html: `<div class="atpv muted">Pratinjau muncul saat ekspresi diketik</div>${HELP}` }
  ], {
    okText: 'Hitung', wide: true,
    onChange: (x) => { const el = document.querySelector('.modal .atpv'); if (!el) return; if (!x.expr || !String(x.expr).trim()) { el.textContent = 'Pratinjau muncul saat ekspresi diketik'; return; }
      try { const fn = compileExpr(x.expr, { vars: GVARS, fields: F.map(f => f.name), fn: XFN }); el.innerHTML = 'Pratinjau: ' + ly.items.slice(0, 4).map((it, i) => `<code>${esc(String(safe(fn, envOf(it, i)) ?? '(kosong)'))}</code>`).join(' • '); el.classList.remove('err'); }
      catch (e) { el.textContent = '⚠ ' + e.message; el.classList.add('err'); } }
  });
  if (!v) return false;
  let fn; try { fn = compileExpr(v.expr, { vars: GVARS, fields: F.map(f => f.name), fn: XFN }); } catch (e) { toast('Ekspresi: ' + e.message, 'error'); return false; }
  if (!fn) { toast('Ekspresi kosong', 'warn'); return false; }
  let f;
  if (v.tgt === '__new') { f = await addColumn(ly, { name: v.nn, type: v.nt, len: v.nt === 'C' ? 80 : 18, dec: v.nd ?? 3, expr: '' }); if (!f) return false; }
  else { f = fieldsOf(ly).find(x => x.name === v.tgt); ensureSchema(ly); }
  const ids = v.only ? new Set(S.sel.filter(r => r.layerId === ly.id).map(r => r.itemId)) : null;
  checkpoint();
  let n = 0, bad = 0;
  ly.items.forEach((it, i) => { if (ids && !ids.has(it.id)) return; const r = safe(fn, envOf(it, i)); const c = coerce(f, r); if (r !== null && r !== undefined && c === null) bad++; if (!it.attr) it.attr = {}; it.attr[f.name] = c; n++; });
  S.dirty = true; emit('changed');
  toast(`Kolom ${f.name} dihitung untuk ${n} objek${bad ? ` (${bad} hasil tidak cocok dengan tipe → kosong)` : ''}`, bad ? 'warn' : 'ok');
  return { n, bad };
}
export async function selectByExpr(ly, preset = null) {
  const F = fieldsOf(ly);
  const v = preset || await form(`Pilih dengan ekspresi — ${ly.name}`, [
    { key: 'expr', label: 'Ekspresi (benar = dipilih)', type: 'textarea', rows: 3, value: '' },
    { key: 'mode', label: 'Seleksi', type: 'select', value: 'new', options: [{ value: 'new', label: 'Seleksi baru' }, { value: 'add', label: 'Tambah ke seleksi' }, { value: 'sub', label: 'Kurangi dari seleksi' }, { value: 'in', label: 'Saring dari seleksi saat ini' }] },
    { key: 'pv', type: 'html', html: `<div class="atpv muted">Contoh: <code>$area &gt; 500</code> • <code>JENIS == "OB"</code> • <code>contains(NAMA, "pit")</code></div>${HELP}` }
  ], {
    okText: 'Pilih', wide: true,
    onChange: (x) => { const el = document.querySelector('.modal .atpv'); if (!el || !x.expr || !String(x.expr).trim()) return; try { const fn = compileExpr(x.expr, { vars: GVARS, fields: F.map(f => f.name), fn: XFN }); const n = ly.items.filter((it, i) => !!safe(fn, envOf(it, i))).length; el.textContent = `${n} objek memenuhi`; el.classList.remove('err'); } catch (e) { el.textContent = '⚠ ' + e.message; el.classList.add('err'); } }
  });
  if (!v) return null;
  let fn; try { fn = compileExpr(v.expr, { vars: GVARS, fields: F.map(f => f.name), fn: XFN }); } catch (e) { toast('Ekspresi: ' + e.message, 'error'); return null; }
  if (!fn) return null;
  const hit = new Set(ly.items.filter((it, i) => !it.hidden && !!safe(fn, envOf(it, i))).map(it => it.id));
  const cur = new Set(S.sel.filter(r => r.layerId === ly.id).map(r => r.itemId));
  let ids;
  if (v.mode === 'add') ids = new Set([...cur, ...hit]); else if (v.mode === 'sub') ids = new Set([...cur].filter(x => !hit.has(x))); else if (v.mode === 'in') ids = new Set([...cur].filter(x => hit.has(x))); else ids = hit;
  setSel(ly.items.filter(it => ids.has(it.id)).map(item => ({ layer: ly, item }))); emit('selection');
  toast(`${ids.size} objek terpilih (${hit.size} memenuhi ekspresi)`, 'ok');
  return ids.size;
}
export function columnStats(ly, name) {
  const ids = new Set(S.sel.filter(r => r.layerId === ly.id).map(r => r.itemId));
  const src = ids.size ? ly.items.filter(it => ids.has(it.id)) : ly.items;
  const vals = src.map((it, i) => name.startsWith('$') ? geomVars(it, i)[name] : (it.attr || {})[name]).filter(v => typeof v === 'number' && Number.isFinite(v));
  const n = vals.length; if (!n) return { n: 0, of: src.length, sel: ids.size > 0 };
  const sum = vals.reduce((a, b) => a + b, 0), mean = sum / n; const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const s = [...vals].sort((a, b) => a - b); const med = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  return { n, of: src.length, sel: ids.size > 0, sum, mean, min: s[0], max: s[n - 1], sd, med };
}
async function stats(ly) {
  const F = fieldsOf(ly).filter(f => isNum(f.type));
  const opts = [...F.map(f => ({ value: f.name, label: f.name })), { value: '$area', label: 'Luas ($area)' }, { value: '$length', label: 'Panjang ($length)' }, { value: '$z', label: 'Elevasi ($z)' }];
  const v = await form(`Statistik — ${ly.name}`, [{ key: 'c', label: 'Kolom angka', type: 'select', value: opts[0].value, options: opts }], { okText: 'Hitung' });
  if (!v) return;
  const r = columnStats(ly, v.c);
  if (!r.n) { toast('Tidak ada nilai angka', 'warn'); return; }
  const f3 = (x) => fmt(x, 3);
  message(`Statistik ${v.c}`, `<table class="rep"><tr><td>Objek</td><td>${r.n} bernilai dari ${r.of}${r.sel ? ' (objek terpilih)' : ''}</td></tr><tr><td>Jumlah</td><td>${f3(r.sum)}</td></tr><tr><td>Rata-rata</td><td>${f3(r.mean)}</td></tr><tr><td>Median</td><td>${f3(r.med)}</td></tr><tr><td>Minimum</td><td>${f3(r.min)}</td></tr><tr><td>Maksimum</td><td>${f3(r.max)}</td></tr><tr><td>Simpangan baku</td><td>${f3(r.sd)}</td></tr></table>`);
}
async function deleteRows(ly) {
  const ids = new Set(S.sel.filter(r => r.layerId === ly.id).map(r => r.itemId));
  if (!ids.size) { toast('Pilih baris / objek dulu', 'warn'); return; }
  if (ly.locked) { toast(`Layer "${ly.name}" terkunci`, 'warn'); return; }
  const ok = await message('Hapus baris', `Hapus <b>${ids.size}</b> objek (baris) beserta geometrinya dari layer "${esc(ly.name)}"?`, { buttons: [{ label: 'Batal', value: false }, { label: 'Hapus', primary: true, value: true }] });
  if (!ok) return;
  checkpoint(); ly.items = ly.items.filter(it => !ids.has(it.id)); S.sel = S.sel.filter(r => !ids.has(r.itemId));
  emit('changed'); emit('selection'); toast(`${ids.size} objek dihapus (Ctrl+Z untuk batal)`, 'ok');
}
export function tableCSV(ly) {
  const F = fieldsOf(ly); const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const head = ['NO', 'TIPE', 'STRING', ...F.map(f => f.name), 'PANJANG_M', 'LUAS_M2', 'X', 'Y', 'Z'];
  const lines = [head.map(q).join(',')];
  ly.items.forEach((it, i) => { const g = geomVars(it, i); lines.push([i + 1, g.$type, it.sn, ...F.map(f => show(f, (it.attr || {})[f.name])), g.$length.toFixed(3), g.$area.toFixed(3), g.$x.toFixed(3), g.$y.toFixed(3), g.$z.toFixed(3)].map(q).join(',')); });
  return '﻿' + lines.join('\r\n') + '\r\n';
}
async function exportCSV(ly) {
  const text = tableCSV(ly);
  if (!api?.saveFile) return text;
  const p = await api.saveFile({ defaultPath: ly.name.replace(/[\\/:*?"<>|]+/g, '_') + '_atribut.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], text, title: 'Ekspor tabel atribut' });
  if (p) toast('Tabel atribut disimpan: ' + String(p).split(/[\\/]/).pop(), 'ok');
  return p;
}
export { GVARS, XFN };
