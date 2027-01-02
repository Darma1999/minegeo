// MineGeo - state aplikasi, event, undo/redo, seleksi, clipboard
import { freeName, fixTwins, gather } from './layergrp.js';
const PALETTE = ['#22d3ee', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#fb923c', '#f87171', '#2dd4bf', '#c084fc', '#4ade80'];

export const S = {
  project: { name: 'Proyek Baru', layers: [], dtms: [], styles: [], nextId: 1 },
  path: null,
  dirty: false,
  activeLayerId: null,
  sel: [],              // [{ layerId, itemId }]
  tool: 'select',
  section: null,        // { A:[x,y], B:[x,y] }
  report: [],
  clip: [],             // clipboard: [{type,sn,closed,pts}]
  dtmErrors: [],
  selMode: 'segment',   // 'segment' (per objek) | 'string' (semua segmen se-nomor)
  images: [],           // citra / orthophoto
  settings: {
    theme: 'dark', defaultZ: 0, zMode: 'const', gradeLock: 8,
    zExag: 1, grid: true, vexag: 1,
    snap: { point: true, int: true, line: true, surface: false },
    labels: { sn: false, desc: false, z: false },
    colorMode: 'layer',   // 'layer' | 'style'
    stringsOnTop: false, showVertices: false, pointSize: 5, dtmOpacity: 1,
    prec: { coord: 3, dist: 3, area: 2, angle: 'dms' },
    brkMode: 'point',     // 'point' | 'edge' | 'segment' | 'string'
    joinMode: 'same',     // 'same' (string sama saja) | 'any' (antar string berbeda)
    dupMode: 'extend',    // 'extend' | 'dup' | 'standalone'
    digSn: null,          // nomor string untuk digitasi berikutnya (null = otomatis)
    digDesc: '',         // deskripsi titik untuk digitasi berikutnya
    trimZ: 'follow',      // trim / extend: 'follow' (ikut kemiringan) | 'keep' (Z tetap) | 'edge' (Z dari garis batas)
    trimEdges: 'all'      // batas trim / extend: 'all' (semua garis tampil) | 'sel' (objek terpilih)
  }
};

const listeners = {};
export function on(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); }
export function emit(ev, data) {
  // penjaga pusat layer terkunci: perubahan apa pun (alat, perintah, operasi tidak langsung) pada layer
  // terkunci dikembalikan sebelum tampilan / panel diperbarui
  if (ev === 'changed') { const r = guardLocks(); if (r.length) (listeners['lock-reverted'] || []).forEach(f => f(r)); }
  (listeners[ev] || []).forEach(f => f(data));
}

export function newId() { return S.project.nextId++; }
export function colorFor(i) { return PALETTE[i % PALETTE.length]; }

export function getLayer(id) { return S.project.layers.find(l => l.id === id) || null; }
export function getDTM(id) { return S.project.dtms.find(d => d.id === id) || null; }
export function activeLayer() {
  let l = getLayer(S.activeLayerId);
  if (!l) {
    l = S.project.layers[0];
    if (!l) l = addLayer('Layer 1');
    S.activeLayerId = l.id;
  }
  return l;
}
export function addLayer(name, items = []) {
  const l = { id: newId(), name: freeName(name, S.project.layers), color: colorFor(S.project.layers.length), visible: true, items: [] };
  items.forEach(it => addItem(l, it));
  S.project.layers.push(l);
  return l;
}
// atribut kosong untuk objek baru di layer bertabel: semua kolom ada (kosong), kolom id / nomor string terisi otomatis
const ID_RE = /^(id|fid|objectid|object_id|obj_id|gid|no|nomor|no_urut)$/i, SN_RE = /^(string|str|sn|strno|string_no|no_string)$/i;
export function blankAttr(layer, item) {
  const a = {};
  for (const f of layer.fields) {
    if ((f.type === 'N' || f.type === 'F') && ID_RE.test(f.name)) a[f.name] = layer.items.reduce((m, i) => Math.max(m, +(i.attr?.[f.name]) || 0), 0) + 1;
    else if ((f.type === 'N' || f.type === 'F') && SN_RE.test(f.name)) a[f.name] = item.sn ?? null;
    else a[f.name] = null;
  }
  return a;
}
export function addItem(layer, it) {
  const item = { id: newId(), type: it.type || 'line', sn: it.sn || 1, closed: !!it.closed, pts: it.pts.map(p => [+p[0], +p[1], +p[2] || 0, p[3] || '']) };
  if (it.style && typeof it.style === 'object') item.style = { ...it.style };   // gaya khusus per objek
  if (it.attr && typeof it.attr === 'object') item.attr = { ...it.attr };   // atribut (tabel atribut, mis. dari Shapefile)
  else if (Array.isArray(layer.fields) && layer.fields.length) item.attr = blankAttr(layer, item);   // objek baru mengikuti kolom layer
  layer.items.push(item);
  return item;
}
export function addDTM(name, pts, tris) {
  const d = { id: newId(), name: freeName(name, S.project.dtms), visible: true, pts, tris };   // nama kembar membuat permukaan mudah tertukar saat menghitung volume
  S.project.dtms.push(d);
  return d;
}
export function findItem(itemId) {
  for (const l of S.project.layers) { const it = l.items.find(i => i.id === itemId); if (it) return { layer: l, item: it }; }
  return null;
}

// pencari objek untuk banyak id sekaligus: seleksi besar (ribuan objek) memakai indeks, bukan menelusuri semua layer per objek
function finder(n) {
  if (n < 24) return findItem;
  const m = new Map(); for (const layer of S.project.layers) for (const item of layer.items) m.set(item.id, { layer, item });
  return (id) => m.get(id) || null;
}

// ---------- kunci layer ----------
// Layer terkunci: tetap terlihat, bisa dipilih / disalin / di-snap, tetapi tidak bisa diubah.
const lockSnaps = new Map();   // layerId → { sig, items } salinan saat dikunci
function layerSig(ly) {
  let h = ly.items.length, n = 0;
  for (const it of ly.items) {
    h = (h * 31 + it.id + it.pts.length * 7 + (it.closed ? 3 : 0) + (it.sn | 0) * 13 + (it.hidden ? 5 : 0) + (it.type === 'points' ? 11 : 0)) % 2147483647;
    for (const p of it.pts) { n += p[0] * 1.000001 + p[1] * 0.999999 + (+p[2] || 0) * 1.37 + (p[3] ? String(p[3]).length : 0); }
  }
  return h + ':' + n.toPrecision(15);
}
export function isLocked(ly) { return !!(ly && ly.locked); }
export function setLocked(ly, on) {
  if (!ly) return;
  ly.locked = !!on;
  if (on) lockSnaps.set(ly.id, { sig: layerSig(ly), items: structuredClone(ly.items) }); else lockSnaps.delete(ly.id);
}
export function refreshLockSnaps() { lockSnaps.clear(); for (const l of S.project.layers) if (l.locked) setLocked(l, true); }
export function guardLocks() {
  const reverted = [];
  for (const ly of S.project.layers) {
    if (!ly.locked) continue;
    const sn = lockSnaps.get(ly.id);
    if (!sn) { setLocked(ly, true); continue; }
    if (layerSig(ly) !== sn.sig) { ly.items = structuredClone(sn.items); reverted.push(ly.name); }
  }
  // layer terkunci yang terhapus dikembalikan juga
  for (const [id, sn] of lockSnaps) if (!S.project.layers.some(l => l.id === id)) lockSnaps.delete(id);
  if (reverted.length) cleanSel();
  return reverted;
}

// ---------- seleksi ----------
// hanya objek pada layer yang terlihat & tidak disembunyikan yang ikut operasi (seleksi lama pada layer
// yang kemudian disembunyikan tidak ikut terhapus / terubah)
export function selItems() {
  const out = [];
  const look = finder(S.sel.length);
  for (const r of S.sel) { const f = look(r.itemId); if (f && f.layer.visible && !f.item.hidden) out.push(f); }
  return out;
}
export function selected() { const a = selItems(); return a.length ? a[a.length - 1] : null; }
export function isSel(itemId) { return S.sel.some(r => r.itemId === itemId); }
export function setSel(list) { S.sel = list.map(x => ({ layerId: x.layer ? x.layer.id : x.layerId, itemId: x.item ? x.item.id : x.itemId })); }
export function toggleSel(layer, item) {
  const i = S.sel.findIndex(r => r.itemId === item.id);
  if (i >= 0) S.sel.splice(i, 1); else S.sel.push({ layerId: layer.id, itemId: item.id });
}
export function cleanSel() { const look = finder(S.sel.length); S.sel = S.sel.filter(r => look(r.itemId)); }

// ---------- urutan citra ----------
// S.images disimpan dari yang digambar pertama (paling bawah) ke terakhir (paling atas) — sama dengan proyek lama & tata letak.
// Panel dan daftar pilihan memakai urutan sebaliknya: paling atas di daftar = paling atas di peta, seperti layer.
export const imagesTop = () => S.images.slice().reverse();
export function setImagesTop(list) { S.images = list.slice().reverse(); }
// aturan gambar citra di tampilan peta. L: citra yang tergambar, dari paling bawah: [{ drape, dtmId, opacity }]
// → [{ order, depthTest, depthWrite, factor, units }] (det = lapisan detail citra itu, sedikit di atas dasarnya).
// Tampilan atas (plan): urutan daftar selalu menang, juga antara citra datar dan drape / beda Z. Tampilan 3D: kedalaman
// sebenarnya tetap berlaku; urutan daftar menentukan citra yang sebidang (datar pada Z sama / drape ke DTM yang sama).
export function imageDraw(L, plan, det = 0) {
  const n = L.length;
  return L.map((q, k) => {
    const below = L.slice(0, k), over = plan && below.some(b => b.drape && (!q.drape || b.dtmId !== q.dtmId)), t = n - 1 - k;
    const front = q.drape || (plan && below.some(b => b.drape));
    return {
      order: (front ? 1 : -1) + 0.9 * (k + det / 2) / n,
      depthTest: !over, depthWrite: q.opacity >= 1 && (!plan || k === n - 1),
      factor: q.drape ? -2 - 2 * k - det : 2 + 2 * t - det, units: q.drape ? -4 - 8 * k - 2 * det : 4 + 8 * t - 2 * det
    };
  });
}

// ---------- undo/redo ----------
const undoStack = [], redoStack = [];
function snap() {
  return { layers: structuredClone(S.project.layers), dtms: S.project.dtms.slice(), styles: structuredClone(S.project.styles), nextId: S.project.nextId, imgs: S.images.map(i => i.id) };
}
function restore(s) {
  // status kunci bukan bagian riwayat undo: pertahankan kondisi kunci saat ini
  const lk = new Set(S.project.layers.filter(l => l.locked).map(l => l.id));
  s.layers.forEach(l => { if (lk.has(l.id)) l.locked = true; else delete l.locked; });
  S.project.layers = s.layers; S.project.dtms = s.dtms; S.project.styles = s.styles; S.project.nextId = Math.max(S.project.nextId, s.nextId);
  // urutan citra ikut riwayat; citra yang ditambah sesudahnya tetap di atas
  if (s.imgs) { const at = new Map(s.imgs.map((id, i) => [id, i])), k = (m) => at.has(m.id) ? at.get(m.id) : 1e9; S.images = S.images.map((m, i) => [m, i]).sort((a, b) => (k(a[0]) - k(b[0])) || (a[1] - b[1])).map(q => q[0]); }
  cleanSel();
}
export function checkpoint() {
  undoStack.push(snap()); if (undoStack.length > 50) undoStack.shift();
  redoStack.length = 0; S.dirty = true;
}
export function undo() { if (!undoStack.length) return false; redoStack.push(snap()); restore(undoStack.pop()); S.dirty = true; return true; }
export function redo() { if (!redoStack.length) return false; undoStack.push(snap()); restore(redoStack.pop()); S.dirty = true; return true; }
export function clearHistory() { undoStack.length = 0; redoStack.length = 0; }

// ---------- proyek ----------
export function serialize() {
  const st = S.settings;
  return JSON.stringify({
    app: 'MineGeo', format: 2, name: S.project.name, nextId: S.project.nextId,
    layers: S.project.layers, dtms: S.project.dtms, styles: S.project.styles, images: S.images, crs: S.project.crs, oblique: S.project.oblique || null, layouts: S.project.layouts || [], lygrp: S.project.lygrp || {},
    settings: { zExag: st.zExag, defaultZ: st.defaultZ, colorMode: st.colorMode, snap: st.snap, pointSize: st.pointSize, prec: st.prec, stringsOnTop: st.stringsOnTop, brkMode: st.brkMode, joinMode: st.joinMode, dupMode: st.dupMode }
  });
}
export function loadProject(json) {
  const o = JSON.parse(json);
  if (o.app !== 'MineGeo') throw new Error('Bukan file proyek MineGeo');
  S.project = { name: o.name || 'Proyek', layers: o.layers || [], dtms: o.dtms || [], styles: o.styles || [], nextId: o.nextId || 1, crs: o.crs || null, oblique: o.oblique || null, layouts: Array.isArray(o.layouts) ? o.layouts : [], lygrp: o.lygrp && typeof o.lygrp === 'object' && !Array.isArray(o.lygrp) ? o.lygrp : {} };
  S.images = o.images || [];
  let maxId = 0;
  for (const l of S.project.layers) { maxId = Math.max(maxId, l.id); for (const i of l.items) maxId = Math.max(maxId, i.id); }
  for (const d of S.project.dtms) { maxId = Math.max(maxId, d.id); if (d.mode === 'fill') d.mode = 'shade'; if (d.mode === 'both') d.mode = 'shadewire'; }
  S.project.nextId = Math.max(S.project.nextId, maxId + 1);
  S.project.layers = gather(S.project.layers);
  const twins = fixTwins(S.project.dtms);   // proyek lama: DTM / solid bernama sama diberi nomor supaya bisa dibedakan
  if (o.settings) {
    const s = o.settings;
    for (const k of ['zExag', 'defaultZ', 'colorMode', 'pointSize', 'stringsOnTop']) if (s[k] !== undefined) S.settings[k] = s[k];
    if (s.prec) S.settings.prec = { ...S.settings.prec, ...s.prec };
    // label No./Desk/Z kini per layer; proyek lama (label global) → diterapkan ke semua layer yang belum punya pengaturan sendiri
    if (s.labels && typeof s.labels === 'object' && (s.labels.sn || s.labels.desc || s.labels.z)) for (const l of S.project.layers) if (!l.labels) l.labels = { sn: !!s.labels.sn, desc: !!s.labels.desc, z: !!s.labels.z };
    if (s.snap && typeof s.snap === 'object') S.settings.snap = { ...S.settings.snap, ...s.snap };
  }
  S.activeLayerId = S.project.layers[0]?.id ?? null;
  S.sel = []; S.section = null; S.dirty = false;
  clearHistory(); refreshLockSnaps();
  return { twins: twins.map(t => ({ from: t.from, to: t.to })) };
}
export function resetProject() {
  S.project = { name: 'Proyek Baru', layers: [], dtms: [], styles: [], nextId: 1, crs: null, layouts: [], lygrp: {} };
  S.images = [];
  S.path = null; S.dirty = false; S.sel = []; S.section = null; S.activeLayerId = null;
  clearHistory(); lockSnaps.clear();
}

export function extent(onlyVisible = true) {
  const b = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
  const add = (p) => {
    if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1];
    if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
    const z = +p[2] || 0; if (z < b[4]) b[4] = z; if (z > b[5]) b[5] = z;
  };
  for (const l of S.project.layers) if (!onlyVisible || l.visible) for (const it of l.items) { if (onlyVisible && it.hidden) continue; it.pts.forEach(add); }
  for (const d of S.project.dtms) if (!onlyVisible || d.visible) d.pts.forEach(add);
  return isFinite(b[0]) ? b : null;
}
