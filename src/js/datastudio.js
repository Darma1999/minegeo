// MineGeo Data Studio — editor tabel ala Excel untuk data lapangan (TXT / CSV).
// Struktur & fitur mengikuti script Python "Surpac Data Studio Pro v2" milik pengguna
// (Load TXT, mapping String/Northing/Easting/Elevasi/Deskripsi, Fill Down, Undo/Redo, Cari,
// sisip/duplikat/hapus/pindah baris, Cut/Copy/Paste, sortir kolom, ekspor STR/CSV),
// ditambah validasi langsung, pemeriksaan anomali data, dan impor langsung ke layer MineGeo.
import { esc, toast, message, holdModal } from './ui.js';
import * as IO from './io.js';
import { dotText } from './numtext.js';
import { NUM, PLAIN } from './i18n.js';

const ROW_H = 26, HDR_H = 30, NO_W = 58, COL_W = 132, HIST_MAX = 200;
export const DS_FIELDS = [['sn', 'String'], ['n', 'Northing'], ['e', 'Easting'], ['z', 'Elevasi'], ['d', 'Deskripsi']];
const DELIMS = [[',', 'Koma ( , )'], [';', 'Titik koma ( ; )'], ['\t', 'Tab'], [' ', 'Spasi']];
const num = (s) => { const t = String(s ?? '').trim().replace(/\s/g, ''); return t ? Number(dotText(t) ?? t) : NaN; };

const dot = (c) => dotText(c) ?? c;

// ---------- logika murni (juga dipakai uji akurasi) ----------
export function parseText(text, delim) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.map(l => (delim === ' ' ? (l.trim() ? l.trim().split(/\s+/) : ['']) : IO.splitRow(l, delim)).map(dot));   // tabel selalu bertitik: 539870,916 → 539870.916
}
export function guessMap(header, ncol, rows = []) {
  const m = {}; const used = new Set();
  if (header) {
    const rx = { sn: /^(str(ing)?|no\.?\s*str|sn)$/i, n: /^(n|y|north(ing)?|utara|koord.*y)$/i, e: /^(e|x|east(ing)?|timur|koord.*x)$/i, z: /^(z|rl|el(ev(asi|ation)?)?|h|height|tinggi)$/i, d: /^(d|desc(ription)?|deskripsi|ket(erangan)?|kode|code|remark|feature)$/i };
    for (const [k] of DS_FIELDS) { const i = header.findIndex((h, j) => !used.has(j) && rx[k].test(String(h).trim())); if (i >= 0) { m[k] = i; used.add(i); } }
    if (m.n !== undefined && m.e !== undefined) { for (const k of ['sn', 'z', 'd']) if (m[k] === undefined) m[k] = -1; return m; }
  }
  // tebak dari isi data: kolom koordinat (nilai besar), elevasi (angka kecil), nomor string (bulat), deskripsi (teks)
  const sample = rows.slice(0, 400);
  if (sample.length >= 2 && ncol >= 3) {
    const st = Array.from({ length: ncol }, (_, j) => {
      const v = sample.map(r => num(r[j])).filter(isFinite);
      const s = v.map(Math.abs).sort((a, b) => a - b);
      const raw = sample.map(r => String(r[j] ?? '').trim()).filter(Boolean);
      const intOrCode = raw.filter(t => { const n = num(t); return isFinite(n) ? Number.isInteger(n) : t.length <= 12; }).length / Math.max(1, raw.length);
      return { j, numeric: v.length / sample.length, med: s[Math.floor(s.length / 2)] || 0, intOrCode, uniq: new Set(raw).size / Math.max(1, raw.length) };
    });
    const coord = st.filter(c => c.numeric > 0.8 && c.med > 1e4).map(c => c.j);
    if (coord.length >= 2) {
      const g = { n: coord[0], e: coord[1] };
      const zc = st.find(c => c.numeric > 0.8 && c.j > g.e && c.med <= 1e4) || st.find(c => c.numeric > 0.8 && !coord.includes(c.j) && c.j > g.n);
      g.z = zc ? zc.j : -1;
      const snc = st.find(c => c.j < g.n && c.intOrCode > 0.9);
      // kolom bulat yang hampir semua unik = nomor titik, bukan nomor string
      g.sn = snc && !(snc.uniq > 0.9 && sample.length > 10) ? snc.j : -1;
      const dc = st.find(c => c.numeric < 0.5 && ![g.n, g.e, g.z, g.sn].includes(c.j)) || st.find(c => c.j > Math.max(g.n, g.e, g.z) && ![g.sn].includes(c.j));
      g.d = dc ? dc.j : -1;
      return g;
    }
  }
  // default sama dengan script Python: String, Northing, Easting, Elevasi, Deskripsi = kolom 1..5
  DS_FIELDS.forEach(([k], i) => { if (m[k] === undefined) m[k] = i < ncol ? i : (k === 'sn' || k === 'd' ? -1 : Math.min(i, ncol - 1)); });
  return m;
}
export function rowCheck(r, m) {
  const bad = [];
  const n = num(r[m.n]), e = num(r[m.e]);
  if (!isFinite(n)) bad.push(m.n); if (!isFinite(e)) bad.push(m.e);
  if (m.z >= 0 && String(r[m.z] ?? '').trim() !== '' && !isFinite(num(r[m.z]))) bad.push(m.z);
  return bad;
}
// baris → item MineGeo. mode 'lines' = seperti Surpac: baris berurutan dengan nomor string sama = satu string; string 0 = pemisah
export function buildItems(rows, m, mode = 'lines') {
  const codes = new Map(); let maxNum = 0;
  rows.forEach(r => { const v = m.sn >= 0 ? String(r[m.sn] ?? '').trim() : '1'; const k = num(v); if (Number.isInteger(k)) maxNum = Math.max(maxNum, k); });
  let skipped = 0; const items = [];
  const snOf = (r) => {
    const v = m.sn >= 0 ? String(r[m.sn] ?? '').trim() : '1';
    if (v === '') return 1;
    const k = num(v); if (Number.isInteger(k) && k >= 0) return Math.min(k, 32000);
    if (!codes.has(v)) codes.set(v, Math.min(32000, maxNum + codes.size + 1));
    return codes.get(v);
  };
  const recs = [];
  for (const r of rows) {
    if (rowCheck(r, m).length) { skipped++; continue; }
    const sn = snOf(r); const z = m.z >= 0 ? num(r[m.z]) : 0;
    let d = m.d >= 0 ? String(r[m.d] ?? '').trim() : '';
    const raw = m.sn >= 0 ? String(r[m.sn] ?? '').trim() : '';
    if (!d && raw && !Number.isInteger(num(raw))) d = raw;
    recs.push({ sn, p: [num(r[m.e]), num(r[m.n]), isFinite(z) ? z : 0, d] });
  }
  if (mode === 'points') {
    const g = new Map();
    recs.forEach(o => { if (o.sn === 0) return; (g.get(o.sn) || g.set(o.sn, []).get(o.sn)).push(o.p); });
    for (const [sn, pts] of g) items.push({ type: 'points', sn, pts });
  } else {
    let cur = null;
    for (const o of recs) {
      if (o.sn === 0) { cur = null; continue; }
      if (!cur || cur.sn !== o.sn) { cur = { type: 'line', sn: o.sn, closed: false, pts: [] }; items.push(cur); }
      cur.pts.push(o.p);
    }
    for (const it of items) {
      const P = it.pts;
      if (P.length >= 4 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.0005 && Math.abs(P[0][2] - P[P.length - 1][2]) < 0.0005) { P.pop(); it.closed = true; }
      if (P.length === 1) it.type = 'points';
    }
  }
  return { items, skipped, codes: [...codes].map(([code, sn]) => ({ code, sn })) };
}
// pemeriksaan anomali data lapangan
export function checkData(rows, m, o = {}) {
  const zJump = o.zJump ?? 15, gap = o.gap ?? 0, dupTol = o.dupTol ?? 0.001;
  const out = [];
  const rec = [];
  rows.forEach((r, i) => {
    const bad = rowCheck(r, m);
    if (bad.length) { out.push({ row: i, kind: 'invalid', msg: 'Northing/Easting/Elevasi bukan angka' }); return; }
    const z = m.z >= 0 ? num(r[m.z]) : 0;
    rec.push({ i, sn: m.sn >= 0 ? String(r[m.sn] ?? '').trim() : '1', x: num(r[m.e]), y: num(r[m.n]), z: isFinite(z) ? z : 0, zEmpty: m.z >= 0 && String(r[m.z] ?? '').trim() === '' });
  });
  // elevasi kosong / nilai penanda (-999, 9999, 0)
  rec.forEach(p => {
    if (p.zEmpty) out.push({ row: p.i, kind: 'z', msg: 'Elevasi kosong (dianggap 0)' });
    else if ([-999, -9999, 9999, 99999, -99999].includes(p.z)) out.push({ row: p.i, kind: 'z', msg: `Elevasi ${p.z} — nilai penanda/no-data` });
  });
  // koordinat ganda
  const cell = new Map(); const key = (x, y) => Math.round(x / dupTol) + '_' + Math.round(y / dupTol);
  rec.forEach(p => {
    const k = key(p.x, p.y); const prev = cell.get(k);
    if (prev) out.push({ row: p.i, kind: 'dup', msg: `Koordinat sama dengan baris ${prev.i + 1}${Math.abs(prev.z - p.z) > 0.001 ? ` (ΔZ ${(p.z - prev.z).toFixed(3)} m)` : ''}` });
    else cell.set(k, p);
  });
  // lonjakan elevasi & jarak antar titik dalam string yang sama (berurutan)
  for (let j = 0; j < rec.length; j++) {
    const a = rec[j - 1], p = rec[j], b = rec[j + 1];
    const same = (q) => q && q.sn === p.sn && q.sn !== '0';
    if (zJump > 0 && same(a) && same(b)) {
      const d1 = p.z - a.z, d2 = p.z - b.z;
      if (Math.abs(d1) > zJump && Math.abs(d2) > zJump && Math.sign(d1) === Math.sign(d2)) out.push({ row: p.i, kind: 'spike', msg: `Lonjakan elevasi ${d1 > 0 ? '+' : ''}${d1.toFixed(2)} m terhadap titik sebelum/sesudah` });
    }
    if (gap > 0 && same(a)) { const L = Math.hypot(p.x - a.x, p.y - a.y); if (L > gap) out.push({ row: p.i, kind: 'gap', msg: `Jarak dari titik sebelumnya ${L.toFixed(2)} m (> ${gap} m)` }); }
  }
  // Northing/Easting tertukar? (UTM: Northing 7 digit, Easting 6 digit)
  if (rec.length) {
    const med = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const my = med(rec.map(p => p.y)), mx = med(rec.map(p => p.x));
    if (mx > 1e6 && my < 1e6 && my > 1e5) out.unshift({ row: rec[0].i, kind: 'swap', msg: `Northing (${Math.round(my)}) lebih kecil dari Easting (${Math.round(mx)}) — kemungkinan kolom N/E tertukar di mapping` });
  }
  out.sort((a, b) => a.row - b.row || 0);
  return out;
}
export function toText(rows, header, delim) {
  const q = (v) => { v = String(v ?? ''); return delim !== ' ' && (v.includes(delim) || v.includes('"')) ? '"' + v.replace(/"/g, '') + '"' : (delim === ' ' && /\s/.test(v) ? v.replace(/\s+/g, '_') : v); };
  const out = []; if (header) out.push(header.map(q).join(delim));
  rows.forEach(r => out.push(r.map(q).join(delim)));
  return out.join('\r\n') + '\r\n';
}
// format ekspor CSV seperti script Python: String,Northing,Easting,Elevasi,Deskripsi per baris
export function toPythonCSV(rows, m) {
  const g = (r, i) => i >= 0 ? String(r[i] ?? '').trim().replace(/,/g, '_') : '';
  return rows.map(r => [g(r, m.sn), g(r, m.n), g(r, m.e), g(r, m.z), g(r, m.d)].join(',')).join('\n') + '\n';
}

// ---------- antarmuka ----------
export function openDataStudio(file, opts = {}) {
  const { api } = opts;
  return new Promise((resolve) => {
    const release = holdModal();
    const st = {
      name: file.name || 'data.txt', path: file.path || null,
      rows: [], header: null, delim: ',', map: {}, mode: 'lines', layer: (file.name || 'Data').replace(/\.[^.]+$/, ''),
      sel: new Set(), anchor: 0, cur: { r: 0, c: 0 }, edit: null, undo: [], redo: [], clip: [], sort: {},
      issues: [], issueRows: new Map(), dirty: false, chk: { zJump: 15, gap: 0 }
    };
    const root = document.createElement('div'); root.className = 'ds-root';
    root.innerHTML = `
<div class="ds-win" role="dialog" aria-label="Data Studio">
  <div class="ds-head">
    <svg viewBox="0 0 24 24" width="20" height="20"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 9h18M9 9v12M15 9v12" stroke="currentColor" stroke-width="1.6"/></svg>
    <b>Data Studio</b><span class="ds-file"></span><span class="ds-dot" title="Ada perubahan TXT yang belum disimpan">●</span>
    <span class="ds-flex"></span><span class="muted ds-hint">Klik dua kali / ketik untuk edit • Enter ↓ • Tab → • Esc batal</span>
    <button class="x" data-a="close" title="Tutup (Esc)">✕</button>
  </div>
  <div class="ds-tb">
    <button class="btn" data-a="open" title="Buka file TXT/CSV lain">Buka TXT</button>
    <button class="btn" data-a="save" title="Simpan perubahan ke file TXT asal (Ctrl+S)">Simpan TXT</button>
    <button class="btn" data-a="saveas">Simpan sebagai…</button>
    <span class="ds-sep"></span>
    <button class="btn" data-a="exstr" title="String Surpac standar (header, pemisah 0, END)">Ekspor STR</button>
    <button class="btn" data-a="excsv" title="String,Northing,Easting,Elevasi,Deskripsi — sama dengan ekspor script Python">Ekspor CSV</button>
    <span class="ds-sep"></span>
    <button class="btn" data-a="filldown" title="Isi nilai baris pertama terpilih ke seluruh baris terpilih pada kolom aktif (Ctrl+D)">Fill Down Range</button>
    <button class="btn" data-a="fillfull" title="Isi nilai baris terpilih ke semua baris di bawahnya pada kolom aktif">Fill Down Full</button>
    <span class="ds-sep"></span>
    <button class="btn" data-a="undo" title="Ctrl+Z">↶ Undo</button><button class="btn" data-a="redo" title="Ctrl+Y">↷ Redo</button>
    <span class="ds-sep"></span>
    <input class="ds-find" placeholder="Cari… (Ctrl+F)" spellcheck="false"><button class="btn" data-a="find">Cari berikutnya</button>
  </div>
  <div class="ds-tb">
    <span class="ds-lbl">Baris</span>
    <button class="btn" data-a="insA">+ Sisip di atas</button><button class="btn" data-a="insB">+ Sisip di bawah</button>
    <button class="btn" data-a="dup">Duplikat</button><button class="btn danger" data-a="del" title="Delete">Hapus baris</button>
    <span class="ds-sep"></span>
    <button class="btn" data-a="up">▲ Naik</button><button class="btn" data-a="down">▼ Turun</button>
    <span class="ds-sep"></span>
    <button class="btn" data-a="cut" title="Ctrl+X">Cut</button><button class="btn" data-a="copy" title="Ctrl+C (juga ke clipboard Windows/Excel)">Copy</button><button class="btn" data-a="paste" title="Ctrl+V">Paste</button>
    <span class="ds-sep"></span>
    <span class="ds-lbl">Kolom</span>
    <button class="btn" data-a="colAdd">+ Tambah</button><button class="btn danger" data-a="colDel">Hapus kolom aktif</button>
    <span class="ds-sep"></span>
    <label class="ds-inl">Pemisah <select class="ds-delim">${DELIMS.map(([v, l]) => `<option value="${esc(v)}">${l}</option>`).join('')}</select></label>
    <label class="ds-inl"><input type="checkbox" class="ds-hdrchk"> Baris 1 = judul</label>
  </div>
  <div class="ds-map"><span class="ds-maptitle">Mapping kolom (field Surpac)</span><div class="ds-mapf"></div>
    <span class="ds-sep"></span>
    <label class="ds-inl">Bentuk <select class="ds-mode"><option value="lines">Garis per nomor string (seperti Surpac)</option><option value="points">Titik / spot height per nomor string</option></select></label>
    <label class="ds-inl">Layer <input class="ds-layer" style="width:150px"></label>
  </div>
  <div class="ds-body">
    <div class="ds-scroll" tabindex="0"><div class="ds-hdr"></div><div class="ds-canvas"></div></div>
    <div class="ds-side">
      <div class="ds-sidehead"><b>Periksa data</b><button class="btn" data-a="check">Periksa</button></div>
      <label class="ds-inl">Lonjakan Z &gt; <input type="number" class="ds-zj" step="any" style="width:64px"> m</label>
      <label class="ds-inl">Jarak antar titik &gt; <input type="number" class="ds-gap" step="any" style="width:64px"> m <small class="muted">(0 = abaikan)</small></label>
      <div class="ds-issues"><p class="muted">Klik <b>Periksa</b> untuk mencari baris tidak valid, koordinat ganda, lonjakan elevasi, nilai no-data, dan kolom N/E tertukar.</p></div>
    </div>
  </div>
  <div class="ds-foot"><span class="ds-status"></span><span class="ds-flex"></span>
    <button class="btn" data-a="close">Tutup</button><button class="btn primary" data-a="import">Impor ke MineGeo</button></div>
</div>
<div class="ds-menu"></div>`;
    document.body.appendChild(root);
    // jendela Data Studio bisa diseret (judul) & diubah ukurannya (sudut kanan-bawah)
    { const win = root.querySelector('.ds-win'), head = root.querySelector('.ds-head');
      head.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('button,input,select,textarea,label,a')) return;
        e.preventDefault(); const b = win.getBoundingClientRect(); const ox = e.clientX - b.left, oy = e.clientY - b.top;
        win.style.position = 'fixed'; win.style.width = b.width + 'px'; win.style.height = b.height + 'px'; win.style.margin = '0';
        const mv = (ev) => { win.style.left = Math.max(-b.width + 100, Math.min(innerWidth - 100, ev.clientX - ox)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px'; };
        const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
        mv(e); addEventListener('mousemove', mv); addEventListener('mouseup', up);
      }); }
    const $ = (s) => root.querySelector(s);
    const scroll = $('.ds-scroll'), hdr = $('.ds-hdr'), canvas = $('.ds-canvas'), menu = $('.ds-menu');
    $('.ds-zj').value = st.chk.zJump; $('.ds-gap').value = st.chk.gap; $('.ds-layer').value = st.layer;

    // ----- data -----
    const ncol = () => Math.max(1, st.header ? st.header.length : 0, ...st.rows.slice(0, 5000).map(r => r.length));
    let NC = 1;
    const colName = (j) => (st.header && st.header[j]) ? st.header[j] : `COL_${j + 1}`;
    function load(text, keepMap) {
      const sn = IO.sniffCSV(text);
      st.delim = sn.delim;
      const all = parseText(text, st.delim);
      st.header = sn.header && all.length > 1 ? all.shift() : null;
      st.rows = all; NC = ncol();
      if (!keepMap) st.map = guessMap(st.header, NC, st.rows);
      st.sel = new Set(st.rows.length ? [0] : []); st.anchor = 0; st.cur = { r: 0, c: Math.max(0, st.map.n) };
      st.undo = []; st.redo = []; st.sort = {}; st.issues = []; st.issueRows = new Map(); st.dirty = false;
      $('.ds-delim').value = st.delim; $('.ds-hdrchk').checked = !!st.header;
      $('.ds-file').textContent = ' — ' + st.name;
      buildMap(); validate(); layout(); renderIssues();
    }
    function reparse(delim, header) {
      const text = toText(st.rows, st.header, st.delim);
      snapshot();
      const all = parseText(text, delim);
      st.delim = delim;
      st.header = header && all.length ? all.shift() : null;
      st.rows = all; NC = ncol(); st.map = guessMap(st.header, NC, st.rows); buildMap(); changed();
    }
    // ----- riwayat -----
    const clone = () => ({ rows: st.rows.map(r => r.slice()), header: st.header ? st.header.slice() : null });
    function snapshot() { st.undo.push(clone()); if (st.undo.length > HIST_MAX) st.undo.shift(); st.redo = []; }
    function restore(s) { st.rows = s.rows; st.header = s.header; NC = ncol(); buildMap(); changed(); }
    function undo() { if (!st.undo.length) return; st.redo.push(clone()); restore(st.undo.pop()); status('Undo'); }
    function redo() { if (!st.redo.length) return; st.undo.push(clone()); restore(st.redo.pop()); status('Redo'); }
    function changed() { st.dirty = true; clampSel(); validate(); layout(); }
    function clampSel() {
      const n = st.rows.length;
      st.sel = new Set([...st.sel].filter(i => i < n));
      st.cur.r = Math.max(0, Math.min(n - 1, st.cur.r)); st.cur.c = Math.max(0, Math.min(NC - 1, st.cur.c));
      if (!st.sel.size && n) st.sel.add(st.cur.r);
    }
    // ----- validasi langsung -----
    let badRows = new Map();
    function validate() {
      badRows = new Map();
      st.rows.forEach((r, i) => { const b = rowCheck(r, st.map); if (b.length) badRows.set(i, new Set(b)); });
      $('.ds-dot').style.visibility = st.dirty ? 'visible' : 'hidden';
      status();
    }
    function status(extra = '') {
      const inv = badRows.size;
      $('.ds-status').innerHTML = `Baris: <b>${st.rows.length.toLocaleString(NUM, PLAIN)}</b> | Kolom: <b>${NC}</b> | Terpilih: <b>${st.sel.size}</b> | Sel aktif: <b>${colName(st.cur.c)}</b> baris ${st.cur.r + 1}` +
        (inv ? ` | <span class="bad">Tidak valid: ${inv.toLocaleString(NUM, PLAIN)} baris</span>` : ' | <span class="good">Semua baris valid</span>') + (extra ? `  |  ${esc(extra)}` : '');
    }
    // ----- mapping -----
    function buildMap() {
      const opt = (k) => `${(k === 'sn' || k === 'd' || k === 'z') ? `<option value="-1">(tidak ada)</option>` : ''}${Array.from({ length: NC }, (_, j) => `<option value="${j}">${esc(colName(j))}</option>`).join('')}`;
      $('.ds-mapf').innerHTML = DS_FIELDS.map(([k, l]) => `<label class="ds-inl"><span>${l}</span><select data-m="${k}">${opt(k)}</select></label>`).join('');
      root.querySelectorAll('[data-m]').forEach(s => { s.value = String(st.map[s.dataset.m] ?? -1); s.onchange = () => { st.map[s.dataset.m] = +s.value; validate(); layout(); }; });
    }
    // ----- tabel virtual -----
    const fieldOfCol = (j) => DS_FIELDS.filter(([k]) => st.map[k] === j).map(([, l]) => l);
    function layout() {
      const W = NO_W + NC * COL_W;
      hdr.style.width = canvas.style.width = W + 'px';
      canvas.style.height = (st.rows.length * ROW_H) + 'px';
      hdr.innerHTML = `<div class="c no">No</div>` + Array.from({ length: NC }, (_, j) => {
        const f = fieldOfCol(j); const s = st.sort[j];
        return `<div class="c h${j === st.cur.c ? ' act' : ''}${f.length ? ' mapped' : ''}" data-h="${j}" title="Klik untuk mengurutkan">${esc(colName(j))}${f.length ? `<small>${f.join('/')}</small>` : ''}${s ? `<i>${s === 'asc' ? '▲' : '▼'}</i>` : ''}</div>`;
      }).join('');
      draw();
    }
    let raf = 0;
    function draw() {
      raf = 0;
      const top = scroll.scrollTop, h = scroll.clientHeight || 600;
      const a = Math.max(0, Math.floor(top / ROW_H) - 6), b = Math.min(st.rows.length, Math.ceil((top + h) / ROW_H) + 6);
      let html = '';
      for (let i = a; i < b; i++) {
        const r = st.rows[i]; const bad = badRows.get(i); const iss = st.issueRows.get(i);
        html += `<div class="r${st.sel.has(i) ? ' sel' : ''}${bad ? ' inv' : ''}" style="top:${i * ROW_H}px" data-r="${i}"><div class="c no${iss ? ' warn' : ''}"${iss ? ` title="${esc(iss)}"` : ''}>${i + 1}</div>`;
        for (let j = 0; j < NC; j++) {
          const cls = (i === st.cur.r && j === st.cur.c ? ' cur' : '') + (bad && bad.has(j) ? ' bad' : '');
          html += `<div class="c${cls}" data-c="${j}">${esc(r[j] ?? '')}</div>`;
        }
        html += '</div>';
      }
      canvas.innerHTML = html;
      if (st.edit) placeEditor();
    }
    const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
    scroll.addEventListener('scroll', redraw);
    const ro = new ResizeObserver(redraw); ro.observe(scroll);
    function ensureVisible(r, c) {
      const top = r * ROW_H, hh = HDR_H;
      if (top < scroll.scrollTop) scroll.scrollTop = top;
      else if (top + ROW_H > scroll.scrollTop + scroll.clientHeight - hh) scroll.scrollTop = top + ROW_H - scroll.clientHeight + hh;
      if (c != null) {
        const left = NO_W + c * COL_W;
        if (left - NO_W < scroll.scrollLeft) scroll.scrollLeft = left - NO_W;
        else if (left + COL_W > scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = left + COL_W - scroll.clientWidth;
      }
    }
    // ----- seleksi -----
    function selectRows(list, focus = true) { st.sel = new Set(list); if (list.length && focus) { st.cur.r = list[0]; st.anchor = list[0]; ensureVisible(list[0], st.cur.c); } redraw(); status(); }
    const selSorted = () => [...st.sel].sort((a, b) => a - b);
    function setCur(r, c, how = '') {
      if (!st.rows.length) return;
      r = Math.max(0, Math.min(st.rows.length - 1, r)); c = Math.max(0, Math.min(NC - 1, c));
      const colChanged = c !== st.cur.c;
      st.cur = { r, c };
      if (how === 'toggle') { st.sel.has(r) ? st.sel.delete(r) : st.sel.add(r); st.anchor = r; }
      else if (how === 'range') { st.sel = new Set(); const [a, b] = [Math.min(st.anchor, r), Math.max(st.anchor, r)]; for (let i = a; i <= b; i++) st.sel.add(i); }
      else { st.sel = new Set([r]); st.anchor = r; }
      ensureVisible(r, c); if (colChanged) layout(); else redraw(); status();
    }
    // ----- edit sel -----
    const editor = document.createElement('input'); editor.className = 'ds-editor'; editor.spellcheck = false;
    function beginEdit(initial) {
      if (!st.rows.length) return;
      st.edit = { r: st.cur.r, c: st.cur.c };
      editor.value = initial != null ? initial : (st.rows[st.cur.r][st.cur.c] ?? '');
      canvas.appendChild(editor); placeEditor(); editor.focus();
      if (initial == null) editor.select(); else editor.setSelectionRange(editor.value.length, editor.value.length);
    }
    function placeEditor() {
      if (!st.edit) return;
      if (editor.parentNode !== canvas) canvas.appendChild(editor);
      editor.style.top = (st.edit.r * ROW_H) + 'px'; editor.style.left = (NO_W + st.edit.c * COL_W) + 'px';
      editor.style.width = COL_W + 'px'; editor.style.height = ROW_H + 'px';
    }
    function commitEdit(move) {
      if (!st.edit) return;
      const { r, c } = st.edit; const v = dot(editor.value.trim()); st.edit = null; editor.remove();
      const old = st.rows[r]?.[c] ?? '';
      if (v !== old) { snapshot(); while (st.rows[r].length <= c) st.rows[r].push(''); st.rows[r][c] = v; if (c >= NC) NC = ncol(); st.dirty = true; validate(); }
      if (move === 'down') setCur(r + 1, c);
      else if (move === 'right') { if (c + 1 >= NC) setCur(r + 1, 0); else setCur(r, c + 1); }
      else if (move === 'left') { if (c === 0) setCur(r - 1, NC - 1); else setCur(r, c - 1); }
      else redraw();
      scroll.focus({ preventScroll: true });
    }
    function cancelEdit() { st.edit = null; editor.remove(); redraw(); scroll.focus({ preventScroll: true }); }
    editor.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(e.shiftKey ? null : 'down'); }
      else if (e.key === 'Tab') { e.preventDefault(); commitEdit(e.shiftKey ? 'left' : 'right'); }
      else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    });
    editor.addEventListener('blur', () => { if (st.edit) commitEdit(null); });
    editor.addEventListener('mousedown', e => e.stopPropagation());

    // ----- operasi baris (sama dengan script Python) -----
    function insertRow(pos) {
      snapshot();
      const s = selSorted(); const at = s.length ? (pos === 'below' ? s[s.length - 1] + 1 : s[0]) : st.rows.length;
      st.rows.splice(at, 0, Array(NC).fill('')); changed(); selectRows([at]);
    }
    function duplicateRows() {
      const s = selSorted(); if (!s.length) { toast('Pilih baris yang ingin diduplikasi dulu', 'warn'); return; }
      snapshot(); let off = 0; const made = [];
      for (const i of s) { const p = i + off; st.rows.splice(p + 1, 0, st.rows[p].slice()); made.push(p + 1); off++; }
      changed(); selectRows(made);
    }
    async function deleteRows() {
      const s = selSorted(); if (!s.length) { toast('Pilih baris yang ingin dihapus dulu', 'warn'); return; }
      const ok = await message('Konfirmasi', `<p>Hapus <b>${s.length}</b> baris terpilih? Aksi ini bisa di-Undo (Ctrl+Z).</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Hapus', primary: true, value: true }] });
      if (!ok) { scroll.focus(); return; }
      snapshot(); for (const i of s.reverse()) st.rows.splice(i, 1);
      st.sel = new Set([Math.min(s[s.length - 1], st.rows.length - 1)].filter(i => i >= 0)); st.cur.r = [...st.sel][0] ?? 0;
      changed(); status(`${s.length} baris dihapus`); scroll.focus();
    }
    function moveRows(dir) {
      const s = selSorted(); if (!s.length) { toast('Pilih baris dulu', 'warn'); return; }
      if (dir === 'up' && s[0] === 0) return; if (dir === 'down' && s[s.length - 1] === st.rows.length - 1) return;
      snapshot();
      if (dir === 'up') s.forEach(i => { [st.rows[i - 1], st.rows[i]] = [st.rows[i], st.rows[i - 1]]; });
      else [...s].reverse().forEach(i => { [st.rows[i + 1], st.rows[i]] = [st.rows[i], st.rows[i + 1]]; });
      const ns = s.map(i => i + (dir === 'up' ? -1 : 1)); changed(); selectRows(ns); st.cur.r = dir === 'up' ? ns[0] : ns[ns.length - 1];
    }
    function copyRows(cut) {
      const s = selSorted(); if (!s.length) return;
      st.clip = s.map(i => st.rows[i].slice());
      try { navigator.clipboard?.writeText(st.clip.map(r => r.join('\t')).join('\r\n')); } catch { }
      if (cut) { snapshot(); for (const i of [...s].reverse()) st.rows.splice(i, 1); changed(); }
      status(`${s.length} baris ${cut ? 'dipotong (cut)' : 'disalin (copy) — juga bisa ditempel di Excel'}`);
    }
    async function pasteRows() {
      let rows = st.clip;
      if (!rows.length) {
        try { const t = await navigator.clipboard?.readText(); if (t && t.trim()) rows = parseText(t, t.includes('\t') ? '\t' : IO.sniffCSV(t).delim); } catch { }
      }
      if (!rows || !rows.length) { toast('Clipboard kosong, copy/cut baris dulu', 'warn'); return; }
      snapshot();
      const s = selSorted(); const at = s.length ? s[s.length - 1] + 1 : st.rows.length;
      st.rows.splice(at, 0, ...rows.map(r => { const c = r.slice(); while (c.length < NC) c.push(''); return c; }));
      NC = ncol(); buildMap(); changed(); selectRows(rows.map((_, k) => at + k));
    }
    function fillDown(full) {
      const s = selSorted(); const c = st.cur.c;
      if (!s.length) { toast('Pilih baris & kolom dulu', 'warn'); return; }
      if (!full && s.length < 2) { toast('Pilih beberapa baris (Shift+klik) lalu Fill Down Range', 'warn'); return; }
      snapshot();
      const start = s[0], end = full ? st.rows.length - 1 : s[s.length - 1];
      const v = st.rows[start][c] ?? '';
      for (let i = start; i <= end; i++) { while (st.rows[i].length <= c) st.rows[i].push(''); st.rows[i][c] = v; }
      changed(); status(`Kolom ${colName(c)}: baris ${start + 1}–${end + 1} diisi "${v}"`);
    }
    function sortCol(j) {
      const dir = st.sort[j] === 'asc' ? 'desc' : 'asc';
      const key = (v) => { v = String(v ?? '').trim(); if (v === '') return [2, 0]; const n = num(v); return isFinite(n) ? [0, n] : [1, v.toLowerCase()]; };
      snapshot();
      const idx = st.rows.map((r, i) => [key(r[j]), i]);
      idx.sort((a, b) => { const A = a[0], B = b[0]; if (A[0] !== B[0]) return A[0] - B[0]; const c = A[1] < B[1] ? -1 : A[1] > B[1] ? 1 : 0; return (dir === 'asc' ? c : -c) || a[1] - b[1]; });
      st.rows = idx.map(([, i]) => st.rows[i]); st.sort = { [j]: dir }; st.cur.c = j;
      changed(); status(`Diurutkan berdasarkan ${colName(j)} (${dir === 'asc' ? 'naik' : 'turun'})`);
    }
    function addCol() { snapshot(); const at = st.cur.c + 1; st.rows.forEach(r => { while (r.length < NC) r.push(''); r.splice(at, 0, ''); }); if (st.header) st.header.splice(at, 0, 'BARU'); NC++; for (const k in st.map) if (st.map[k] >= at) st.map[k]++; buildMap(); st.cur.c = at; changed(); }
    async function delCol() {
      if (NC <= 1) return; const c = st.cur.c;
      const ok = await message('Konfirmasi', `<p>Hapus kolom <b>${esc(colName(c))}</b>?</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Hapus', primary: true, value: true }] });
      if (!ok) return;
      snapshot(); st.rows.forEach(r => r.splice(c, 1)); if (st.header) st.header.splice(c, 1); NC = Math.max(1, NC - 1);
      for (const k in st.map) { if (st.map[k] === c) st.map[k] = -1; else if (st.map[k] > c) st.map[k]--; }
      buildMap(); changed(); scroll.focus();
    }
    function findNext() {
      const q = $('.ds-find').value.trim().toLowerCase(); if (!q || !st.rows.length) return;
      const s = selSorted(); const start = s.length ? s[s.length - 1] + 1 : 0; const n = st.rows.length;
      for (let k = 0; k < n; k++) {
        const i = (start + k) % n; const j = st.rows[i].findIndex(v => String(v).toLowerCase().includes(q));
        if (j >= 0) { st.cur.c = j; setCur(i, j); status(`Ditemukan di baris ${i + 1}`); return; }
      }
      toast('Tidak ditemukan', 'warn');
    }
    // ----- periksa data -----
    function runCheck() {
      st.chk.zJump = parseFloat($('.ds-zj').value) || 0; st.chk.gap = parseFloat($('.ds-gap').value) || 0;
      st.issues = checkData(st.rows, st.map, st.chk);
      st.issueRows = new Map(); st.issues.forEach(i => st.issueRows.set(i.row, (st.issueRows.get(i.row) ? st.issueRows.get(i.row) + '; ' : '') + i.msg));
      renderIssues(); redraw();
    }
    function renderIssues() {
      const box = $('.ds-issues');
      if (!st.issues.length) { if (st.issueRows.size === 0 && box.dataset.ran) box.innerHTML = '<p class="good">✓ Tidak ditemukan anomali.</p>'; return; }
      const label = { invalid: 'Tidak valid', dup: 'Ganda', spike: 'Lonjakan Z', gap: 'Jarak jauh', z: 'Elevasi', swap: 'N/E' };
      const counts = {}; st.issues.forEach(i => counts[i.kind] = (counts[i.kind] || 0) + 1);
      box.innerHTML = `<div class="ds-chips">${Object.entries(counts).map(([k, n]) => `<span class="chip k-${k}">${label[k]} ${n}</span>`).join('')}</div>` +
        st.issues.slice(0, 500).map((i, n) => `<div class="ds-iss k-${i.kind}" data-i="${n}"><b>Baris ${i.row + 1}</b> ${esc(i.msg)}</div>`).join('') + (st.issues.length > 500 ? `<p class="muted">… ${st.issues.length - 500} lainnya</p>` : '');
    }
    $('.ds-issues').addEventListener('click', (e) => { const d = e.target.closest('[data-i]'); if (!d) return; const it = st.issues[+d.dataset.i]; setCur(it.row, st.map.z >= 0 && it.kind === 'spike' ? st.map.z : st.cur.c); });
    $('[data-a="check"]').addEventListener('click', () => { $('.ds-issues').dataset.ran = 1; });

    // ----- simpan / ekspor -----
    const stem = () => st.name.replace(/\.[^.]+$/, '');
    async function writeText(path, text, defName, filters) {
      if (!api) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = defName; a.click(); return defName; }
      return await api.saveFile(path ? { path, text } : { defaultPath: defName, filters, text });
    }
    async function saveTxt(as) {
      if (st.edit) commitEdit(null);
      const text = toText(st.rows, st.header, st.delim);
      const p = await writeText(as ? null : st.path, text, st.name, [{ name: 'Teks', extensions: ['txt', 'csv'] }]);
      if (!p) return false;
      if (as) { st.path = p; st.name = String(p).split(/[\\/]/).pop(); $('.ds-file').textContent = ' — ' + st.name; }
      st.dirty = false; validate(); toast('TXT disimpan: ' + st.name, 'ok'); return true;
    }
    async function exportSTR() {
      const { items, skipped } = buildItems(st.rows, st.map, st.mode);
      if (!items.length) { toast('Tidak ada baris valid untuk diekspor', 'warn'); return; }
      const p = await writeText(null, IO.exportSTR(items, stem()), stem() + '.str', [{ name: 'Surpac string', extensions: ['str'] }]);
      if (p) toast(`STR Surpac disimpan (${items.length} segmen${skipped ? `, ${skipped} baris tidak valid dilewati` : ''})`, 'ok');
    }
    async function exportCSV() {
      const p = await writeText(null, toPythonCSV(st.rows, st.map), stem() + '_export.csv', [{ name: 'CSV', extensions: ['csv', 'txt'] }]);
      if (p) toast('CSV disimpan (String, Northing, Easting, Elevasi, Deskripsi)', 'ok');
    }
    async function openOther() {
      if (st.dirty && !(await askSave())) return;
      let f = null;
      if (api) { const r = await api.openFiles({ filters: [{ name: 'Data lapangan', extensions: ['txt', 'csv', 'dat', 'xyz', 'pts', 'raw', 'asc'] }], multi: false, title: 'Buka data lapangan' }); f = r && r[0]; }
      else f = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.onchange = async () => res(i.files[0] ? { name: i.files[0].name, path: null, text: await i.files[0].text() } : null); i.click(); });
      if (!f) return;
      st.name = f.name; st.path = f.path || null; st.layer = f.name.replace(/\.[^.]+$/, ''); $('.ds-layer').value = st.layer; load(f.text);
    }
    async function askSave() {
      const r = await message('Perubahan belum disimpan', `<p>File <b>${esc(st.name)}</b> sudah diedit tetapi belum disimpan.</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Jangan simpan', value: 'no' }, { label: 'Simpan TXT', primary: true, value: 'save' }] });
      if (!r) return false; if (r === 'save') return await saveTxt(false); return true;
    }
    // ----- tutup / impor -----
    function finish(v) { ro.disconnect(); root.remove(); document.removeEventListener('mousedown', closeMenu, true); release(); resolve(v); }
    async function close() { if (st.edit) commitEdit(null); if (st.dirty && !(await askSave())) return; finish(null); }
    async function doImport() {
      if (st.edit) commitEdit(null);
      const res = buildItems(st.rows, st.map, st.mode);
      if (!res.items.length) { toast('Tidak ada baris valid — periksa mapping kolom', 'warn'); return; }
      if (res.skipped) {
        const ok = await message('Baris tidak valid', `<p><b>${res.skipped}</b> baris memiliki Northing/Easting/Elevasi yang bukan angka dan akan <b>dilewati</b>. Lanjut impor?</p>`, { buttons: [{ label: 'Periksa dulu', value: null }, { label: 'Lanjut impor', primary: true, value: true }] });
        if (!ok) { $('.ds-issues').dataset.ran = 1; runCheck(); return; }
      }
      if (st.dirty && st.path) {
        const r = await message('Simpan perubahan TXT?', `<p>Simpan juga hasil edit ke <b>${esc(st.name)}</b> sebelum impor?</p>`, { buttons: [{ label: 'Tidak', value: 'no' }, { label: 'Simpan TXT', primary: true, value: 'save' }] });
        if (r === 'save') await saveTxt(false);
      }
      finish({ name: $('.ds-layer').value.trim() || stem(), items: res.items, skipped: res.skipped, codes: res.codes, fileName: st.name, path: st.path });
    }

    // ----- menu konteks -----
    const MENU = [['insA', 'Sisip baris di atas'], ['insB', 'Sisip baris di bawah'], ['dup', 'Duplikat baris'], '-', ['cut', 'Cut', 'Ctrl+X'], ['copy', 'Copy', 'Ctrl+C'], ['paste', 'Paste', 'Ctrl+V'], '-', ['up', 'Pindah ke atas'], ['down', 'Pindah ke bawah'], '-', ['del', 'Hapus baris', 'Del'], '-', ['filldown', 'Fill Down (Range)', 'Ctrl+D'], ['fillfull', 'Fill Down (Full)']];
    function showMenu(x, y) {
      menu.innerHTML = MENU.map(m => m === '-' ? '<div class="sep"></div>' : `<button class="dd-item" data-a="${m[0]}"><span>${m[1]}</span><kbd>${m[2] || ''}</kbd></button>`).join('');
      menu.style.display = 'block';
      const W = menu.offsetWidth, H = menu.offsetHeight;
      menu.style.left = Math.min(x, innerWidth - W - 8) + 'px'; menu.style.top = Math.min(y, innerHeight - H - 8) + 'px';
    }
    function closeMenu(e) { if (e && menu.contains(e.target)) return; menu.style.display = 'none'; }
    document.addEventListener('mousedown', closeMenu, true);

    const ACT = {
      close, open: openOther, save: () => saveTxt(false), saveas: () => saveTxt(true), exstr: exportSTR, excsv: exportCSV,
      filldown: () => fillDown(false), fillfull: () => fillDown(true), undo, redo, find: findNext,
      insA: () => insertRow('above'), insB: () => insertRow('below'), dup: duplicateRows, del: deleteRows, up: () => moveRows('up'), down: () => moveRows('down'),
      cut: () => copyRows(true), copy: () => copyRows(false), paste: pasteRows, colAdd: addCol, colDel: delCol, check: runCheck, import: doImport
    };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.closest('.ds-menu')) menu.style.display = 'none';
      const f = ACT[b.dataset.a]; if (f) { if (st.edit) commitEdit(null); f(); }
    });
    $('.ds-delim').onchange = () => reparse($('.ds-delim').value, $('.ds-hdrchk').checked);
    $('.ds-hdrchk').onchange = () => reparse(st.delim, $('.ds-hdrchk').checked);
    $('.ds-mode').onchange = () => { st.mode = $('.ds-mode').value; };
    $('.ds-find').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); findNext(); } if (e.key === 'Escape') scroll.focus(); });

    // ----- mouse pada tabel -----
    // posisi sel dihitung dari koordinat mouse (bukan elemen), karena baris digambar ulang saat seleksi berubah
    function cellAt(e) {
      const rc = canvas.getBoundingClientRect();
      const r = Math.floor((e.clientY - rc.top) / ROW_H);
      if (r < 0 || r >= st.rows.length) return null;
      const onNo = e.clientX - scroll.getBoundingClientRect().left < NO_W;
      const c = onNo ? -1 : Math.floor((e.clientX - rc.left - NO_W) / COL_W);
      return { r, c: Math.min(NC - 1, c) };
    }
    let lastDown = null;
    canvas.addEventListener('mousedown', (e) => {
      if (e.target === editor) return;
      const hit = cellAt(e); if (!hit) return;
      if (st.edit) commitEdit(null);
      const c = hit.c < 0 ? st.cur.c : hit.c;
      if (e.button === 2) { if (!st.sel.has(hit.r)) setCur(hit.r, c); else { st.cur = { r: hit.r, c }; redraw(); } return; }
      // klik ganda dideteksi dari jumlah klik pada mousedown (elemen baris bisa digambar ulang di antara dua klik)
      if (e.detail >= 2 && hit.c >= 0 && !e.shiftKey && !e.ctrlKey && lastDown && lastDown.r === hit.r && lastDown.c === hit.c) { e.preventDefault(); st.cur = { r: hit.r, c: hit.c }; beginEdit(); lastDown = null; return; }
      lastDown = hit;
      setCur(hit.r, c, e.shiftKey ? 'range' : (e.ctrlKey || e.metaKey) ? 'toggle' : '');
      e.preventDefault(); scroll.focus({ preventScroll: true });
    });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); if (cellAt(e)) showMenu(e.clientX, e.clientY); });
    hdr.addEventListener('click', (e) => { const h = e.target.closest('[data-h]'); if (h) sortCol(+h.dataset.h); });

    // ----- keyboard -----
    root.addEventListener('keydown', (e) => {
      const tag = e.target.tagName;
      if (e.target === editor) return;
      const k = e.key; const ctrl = e.ctrlKey || e.metaKey;
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (menu.style.display === 'block') { menu.style.display = 'none'; return; } close(); return; }
      if (ctrl && k.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); saveTxt(e.shiftKey); return; }
      if (ctrl && k.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); $('.ds-find').focus(); $('.ds-find').select(); return; }
      if ((tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') && e.target !== scroll) { e.stopPropagation(); return; }
      e.stopPropagation();
      if (ctrl) {
        const m = { z: e.shiftKey ? redo : undo, y: redo, c: () => copyRows(false), x: () => copyRows(true), v: pasteRows, d: () => fillDown(false), a: () => selectRows(st.rows.map((_, i) => i), false) }[k.toLowerCase()];
        if (m) { e.preventDefault(); m(); }
        return;
      }
      const mv = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageDown: [Math.floor(scroll.clientHeight / ROW_H) - 1, 0], PageUp: [-(Math.floor(scroll.clientHeight / ROW_H) - 1), 0] }[k];
      if (mv) { e.preventDefault(); setCur(st.cur.r + mv[0], st.cur.c + mv[1], e.shiftKey && mv[0] ? 'range' : ''); return; }
      if (k === 'Home') { e.preventDefault(); ctrl ? setCur(0, 0) : setCur(st.cur.r, 0); return; }
      if (k === 'End') { e.preventDefault(); setCur(st.cur.r, NC - 1); return; }
      if (k === 'Tab') { e.preventDefault(); setCur(st.cur.r, st.cur.c + (e.shiftKey ? -1 : 1)); return; }
      if (k === 'Enter' || k === 'F2') { e.preventDefault(); beginEdit(); return; }
      if (k === 'Delete') { e.preventDefault(); deleteRows(); return; }
      if (k === 'Backspace') { e.preventDefault(); beginEdit(''); return; }
      if (k.length === 1 && !e.altKey) { e.preventDefault(); beginEdit(k); }
    });

    load(file.text || '');
    setTimeout(() => scroll.focus({ preventScroll: true }), 30);
    // untuk pengujian otomatis
    root.__ds = { st, ACT, setCur, beginEdit, commitEdit, editor, runCheck, get NC() { return NC; } };
  });
}
