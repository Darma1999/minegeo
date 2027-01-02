// uicustom.js — toolbar & panel yang bisa diatur sendiri oleh pengguna (modul terpisah).
// Tidak ada tool yang dihapus: tombol hanya dipindah / disembunyikan, perintahnya tetap sama (runUI).
//  • urutan tombol & kelompok (seret & lepas), pindah tombol antar kelompok, kelompok buatan sendiri (Favorit)
//  • posisi kelompok: atas / kiri / kanan / bawah / melayang (tegak atau mendatar)
//  • ukuran ikon, ikon + tulisan, satu baris + tombol » (tidak melipat), kunci tata letak
//  • panel Layer / DTM / Citra / Properti: urutan & sisi kiri / kanan (seret judul panel)
//  • ruang kerja bernama: simpan / pakai / hapus / ekspor / impor
// Konfigurasi di localStorage (komputer pengguna), tidak masuk file proyek.
import { $, $$, esc, toast, contextMenu } from './ui.js';
import { t } from './i18n.js';

const KEY = 'mg-ui', WS_KEY = 'mg-workspaces', TB_VIS_KEY = 'mg-tb-vis';
const DOCKS = ['top', 'left', 'right', 'bottom'];
const DOCK_NAME = { top: 'Atas', left: 'Kiri', right: 'Kanan', bottom: 'Bawah', float: 'Melayang' };
const SIDE_PANELS = ['layers', 'dtm', 'solid', 'img', 'props'];
export const UI0 = () => ({ v: 1, groups: null, hidden: [], size: 'm', text: false, oneRow: false, lock: false, float: {} });
const clone = (o) => JSON.parse(JSON.stringify(o));
function load() { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); return o && o.v === 1 ? { ...UI0(), ...o, float: o.float || {}, hidden: o.hidden || [] } : UI0(); } catch { return UI0(); } }
let C = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch { } }
let H = {};          // kait dari app.js
let editing = false, selUid = null, ovf = null, DRAG = null, win = null, tab = 'cmd', seq = Date.now() % 100000;

export const config = () => C;
export const isEditing = () => editing;

// ---------- tempat (host) toolbar ----------
const HOST_ID = { top: '#toolbar', left: '#tbLeft', right: '#tbRight', bottom: '#tbBottom' };
const hostEl = (d) => $(HOST_ID[d] || HOST_ID.top);
const vertHost = (h) => h.id === 'tbLeft' || h.id === 'tbRight' || !!h.closest('.tbfloat.vert');
const dockOf = (g) => { const f = g.closest('.tbfloat'); if (f) return 'float'; const h = g.closest('.tbhost'); return (h && Object.keys(HOST_ID).find(d => HOST_ID[d] === '#' + h.id)) || 'top'; };
const groups = () => $$('.tbhost .tgroup[data-name]').filter(g => !g.closest('.tbovfpop'));
const groupEl = (n) => groups().find(g => g.dataset.name === n);
const itemsMap = () => { const m = new Map(); for (const e of $$('.tbhost [data-uid]')) if (!e.closest('.tbovfpop')) m.set(e.dataset.uid, e); return m; };
const gName = (g) => g.dataset.custom && !g.dataset.job ? g.dataset.name : t(g.dataset.name.replace(/^Semua: /, '')) + (g.dataset.all ? ' ' + t('(semua perintah)') : '');
function tbVis() { try { return JSON.parse(localStorage.getItem(TB_VIS_KEY) || '{}') || {}; } catch { return {}; } }
function setVis(name, on) { const v = tbVis(); v[name] = !!on; try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } }
const shownGroup = (g, v = tbVis()) => g.dataset.name in v ? !!v[g.dataset.name] : !g.dataset.all;

// buang semua isi toolbar (dipanggil buildToolbar sebelum membangun ulang, mis. ganti bahasa)
export function clear() {
  closeOvf();
  for (const d of DOCKS) { const h = hostEl(d); if (h) h.innerHTML = ''; }
  $$('.tbfloat').forEach(f => f.remove());
}
function makeGroup(name, job) {
  const g = document.createElement('div'); g.className = 'tgroup ucustom'; g.dataset.name = name; g.dataset.custom = '1';
  if (job) g.dataset.job = job;   // kelompok ruang kerja siap pakai: ikon + tulisan pendek, namanya ikut bahasa
  return g;
}
function makeItem(uid) {
  if (uid.startsWith('sep#')) { const s = document.createElement('span'); s.className = 'tbsep usep'; s.dataset.uid = uid; s.title = t('Pemisah'); return s; }
  if (uid.startsWith('c:')) { const cmd = uid.slice(2).replace(/#\d+$/, ''); const b = H.makeCmdBtn && H.makeCmdBtn(cmd); if (!b) return null; b.dataset.uid = uid; return b; }
  return null;
}
const newUid = (cmd) => cmd === '|' ? 'sep#' + (++seq) : 'c:' + cmd + '#' + (++seq);

// ---------- melayang ----------
function floatHost(name, pos) {
  let f = $$('.tbfloat').find(x => x.dataset.for === name);
  if (pos) C.float[name] = { ...(C.float[name] || {}), ...pos };
  if (!f) {
    f = document.createElement('div'); f.className = 'tbfloat'; f.dataset.for = name;
    f.innerHTML = `<div class="tbf-head" title="${esc(t('Seret untuk memindah toolbar'))}"><span class="tbf-grip">⋮⋮</span><span class="tbf-t"></span><button class="tbf-b" data-a="vert" title="${esc(t('Tegak / mendatar'))}">⇅</button><button class="tbf-b" data-a="dock" title="${esc(t('Tempelkan ke tepi…'))}">⤓</button><button class="tbf-b" data-a="close" title="${esc(t('Sembunyikan kelompok ini (tampilkan lagi: klik kanan toolbar)'))}">×</button></div><div class="tbf-body tbhost"></div>`;
    document.body.appendChild(f);
    const head = $('.tbf-head', f);
    head.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault(); const r = f.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => { f.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - ox)) + 'px'; f.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - oy)) + 'px'; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); const q = f.getBoundingClientRect(); C.float[name] = { ...(C.float[name] || {}), x: Math.round(q.left), y: Math.round(q.top) }; save(); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    });
    head.addEventListener('click', (e) => {
      const b = e.target.closest('.tbf-b'); if (!b) return;
      if (b.dataset.a === 'vert') { C.float[name] = { ...(C.float[name] || {}), vert: !(C.float[name] || {}).vert }; save(); f.classList.toggle('vert', !!C.float[name].vert); clampFloat(f); renderWin(); }
      else if (b.dataset.a === 'close') { setVis(name, false); H.applyTbVis(); renderWin(); }
      else { const r = b.getBoundingClientRect(); contextMenu(r.left, r.bottom + 2, DOCKS.map(d => ({ label: t('Tempel ke') + ' ' + t(DOCK_NAME[d]).toLowerCase(), fn: () => moveGroupTo(name, d) }))); }
    });
  }
  $('.tbf-t', f).textContent = t(name.replace(/^Semua: /, ''));
  const p = C.float[name] || {};
  f.classList.toggle('vert', !!p.vert);
  f.style.left = (isFinite(p.x) ? p.x : Math.round(innerWidth / 2 - 120)) + 'px';
  f.style.top = (isFinite(p.y) ? p.y : 140) + 'px';
  requestAnimationFrame(() => clampFloat(f));
  return $('.tbf-body', f);
}
function clampFloat(f) { const r = f.getBoundingClientRect(); f.style.left = Math.max(0, Math.min(innerWidth - Math.min(r.width, 120), r.left)) + 'px'; f.style.top = Math.max(0, Math.min(innerHeight - 30, r.top)) + 'px'; }
function cleanupFloats() { $$('.tbfloat').forEach(f => { if (!$('.tgroup[data-name]', f)) f.remove(); }); }

// ---------- terapkan konfigurasi ke DOM ----------
export function apply() {
  closeOvf();
  const items = itemsMap();
  const gmap = new Map(groups().map(g => [g.dataset.name, g]));
  for (const g of gmap.values()) $$(':scope > [data-uid]', g).forEach(e => { if (!e.dataset.home) e.dataset.home = g.dataset.name; });
  if (C.groups) {
    const placed = new Set(), seen = new Set();
    for (const G of C.groups) {
      if (seen.has(G.n)) continue; seen.add(G.n);
      let g = gmap.get(G.n);
      if (!g && G.c) { g = makeGroup(G.n, G.j); gmap.set(G.n, g); }
      if (!g) continue;
      (G.d === 'float' ? floatHost(G.n) : hostEl(G.d || 'top')).appendChild(g);
      for (const u of G.items || []) {
        if (placed.has(u)) continue;
        let e = items.get(u); if (!e) { e = makeItem(u); if (!e) continue; items.set(u, e); }
        g.appendChild(e); placed.add(u);
      }
    }
    // kelompok / tombol baru (versi aplikasi lebih baru) yang belum tercatat → di akhir tempat asalnya
    for (const [n, g] of gmap) if (!seen.has(n)) hostEl('top').appendChild(g);
    for (const [u, e] of items) if (!placed.has(u) && seen.has(e.dataset.home) && gmap.get(e.dataset.home)) gmap.get(e.dataset.home).appendChild(e);
  }
  cleanupFloats();
  decorate();
  H.applyTbVis && H.applyTbVis();
}
// grip seret kelompok, tulisan tombol, status tersembunyi / draggable, kelas tampilan
function decorate() {
  const hid = new Set(C.hidden || []);
  for (const g of groups()) {
    let gr = $(':scope > .tbgrip', g);
    if (!gr) { gr = document.createElement('span'); gr.className = 'tbgrip'; gr.textContent = '⋮⋮'; g.prepend(gr); }
    gr.title = t('Seret untuk memindah kelompok') + ' — ' + gName(g); gr.draggable = editing;
    if (g.dataset.custom) g.dataset.empty = t('seret tombol ke sini');
  }
  for (const e of $$('.tbhost [data-uid]')) {
    e.classList.toggle('tb-off', hid.has(e.dataset.uid)); e.draggable = editing; e.classList.toggle('tb-sel', editing && e.dataset.uid === selUid);
    const sh = e.dataset.uid.startsWith('c:') && e.closest('.tgroup[data-job]') && SHORT[e.dataset.cmd]; if (sh) e.dataset.short = t(sh);
    if (e.tagName === 'BUTTON' && e.dataset.short && e.querySelector('svg') && !$(':scope > .tbt', e)) { const s = document.createElement('span'); s.className = 'tbt'; s.textContent = e.dataset.short; e.appendChild(s); }
  }
  const b = document.body.classList;
  b.toggle('tbs-s', C.size === 's'); b.toggle('tbs-l', C.size === 'l'); b.toggle('tb-text', !!C.text); b.toggle('tb-edit', editing); b.toggle('tb-locked', !!C.lock);
}

// ---------- satu baris + tombol » ----------
let fitRaf = 0;
export function refit() { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitNow); }
function fitNow() {
  if (ovf) return;
  const vis = tbVis();
  for (const g of groups()) g.classList.toggle('tb-empty', !$(':scope > [data-uid]:not(.tb-off)', g) && (!g.dataset.custom || !editing));
  for (const d of DOCKS) {
    const h = hostEl(d); if (!h) continue;
    h.classList.toggle('tb-none', !groups().some(g => g.parentElement === h && shownGroup(g, vis) && !g.classList.contains('tb-empty')));
  }
  for (const d of ['top', 'bottom']) fitRow(hostEl(d));
  const tl = hostEl('left'), main = $('main');
  if (main && tl) main.style.setProperty('--tdlw', (tl.offsetWidth || 0) + 'px');
  const tr = hostEl('right'); if (main && tr) main.style.setProperty('--tdrw', (tr.offsetWidth || 0) + 'px');
}
function fitRow(h) {
  if (!h) return;
  h.querySelectorAll('.tb-ovf').forEach(e => e.classList.remove('tb-ovf'));
  let ob = $(':scope > .tbovf', h);
  const on = !!C.oneRow && !editing;
  h.classList.toggle('onerow', on);
  if (!on) { ob?.remove(); return; }
  if (!ob) { ob = document.createElement('button'); ob.className = 'tbovf'; ob.dataset.safe = '1'; ob.textContent = '»'; ob.onclick = (e) => { e.stopPropagation(); ovf ? closeOvf() : openOvf(h); }; h.appendChild(ob); }
  ob.title = t('Tombol lainnya (tidak muat di baris toolbar)');
  ob.hidden = true;
  if (h.scrollWidth <= h.clientWidth + 1) return;
  ob.hidden = false;
  const lim = ob.getBoundingClientRect().left - 4;
  let cut = false;
  for (const g of $$(':scope > .tgroup[data-name]', h)) {
    if (g.classList.contains('tb-hidden') || g.classList.contains('tb-empty')) continue;
    for (const e of $$(':scope > [data-uid]:not(.tb-off)', g)) { if (!cut && e.getBoundingClientRect().right > lim) cut = true; if (cut) e.classList.add('tb-ovf'); }
    if (cut && !$(':scope > [data-uid]:not(.tb-off):not(.tb-ovf)', g)) g.classList.add('tb-ovf');
  }
}
function openOvf(h) {
  closeOvf();
  const pop = document.createElement('div'); pop.className = 'tbovfpop tbhost';
  const moved = [];
  for (const g of $$(':scope > .tgroup[data-name]', h)) {
    const its = $$(':scope > [data-uid].tb-ovf', g); if (!its.length) continue;
    const pg = document.createElement('div'); pg.className = 'tgroup ' + [...g.classList].filter(c => /^(views|snaps|labels|zgroup|undogrp|allcmd)$/.test(c)).join(' ');
    const cap = document.createElement('span'); cap.className = 'lbl tbcap'; cap.textContent = gName(g); pg.appendChild(cap);
    for (const e of its) { const ph = document.createComment('ovf'); e.before(ph); moved.push([e, ph]); e.classList.remove('tb-ovf'); pg.appendChild(e); }
    pop.appendChild(pg);
  }
  document.body.appendChild(pop);
  const ob = $(':scope > .tbovf', h).getBoundingClientRect(), r = pop.getBoundingClientRect();
  pop.style.left = Math.max(4, Math.min(ob.right - r.width, innerWidth - r.width - 6)) + 'px';
  pop.style.top = (h.id === 'tbBottom' ? Math.max(4, ob.top - r.height - 4) : ob.bottom + 4) + 'px';
  const out = (e) => { if (!pop.contains(e.target) && !e.target.closest('.tbovf')) closeOvf(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeOvf(); } };
  const clk = (e) => { if (e.target.closest('button') && !e.target.closest('input,select')) setTimeout(closeOvf, 0); };
  pop.addEventListener('click', clk);
  setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); }, 0);
  ovf = { pop, moved, off: () => { document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); } };
}
export function closeOvf() {
  if (!ovf) return;
  const o = ovf; ovf = null;
  for (const [e, ph] of o.moved) { e.classList.add('tb-ovf'); if (ph.parentNode) ph.replaceWith(e); }
  o.off(); o.pop.remove(); refit();
}

// ---------- simpan DOM → konfigurasi ----------
function serialize() {
  closeOvf();
  const out = [];
  const hosts = [...DOCKS.map(d => [d, hostEl(d)]), ...$$('.tbfloat').map(f => ['float', $('.tbf-body', f)])];
  for (const [d, h] of hosts) if (h) for (const g of $$(':scope > .tgroup[data-name]', h)) out.push({ n: g.dataset.name, d, c: g.dataset.custom ? 1 : 0, ...(g.dataset.job ? { j: g.dataset.job } : {}), items: $$(':scope > [data-uid]', g).map(e => e.dataset.uid) });
  C.groups = out; save();
}
function changed() { serialize(); cleanupFloats(); decorate(); H.applyTbVis && H.applyTbVis(); renderWin(); }

// ---------- operasi (dipakai seret & lepas, jendela Atur, dan uji) ----------
export function moveItem(uid, groupName, beforeUid) {
  const e = itemsMap().get(uid), g = groupEl(groupName); if (!e || !g) return false;
  const ref = beforeUid && itemsMap().get(beforeUid);
  if (ref && ref.parentElement === g) ref.before(e); else g.appendChild(e);
  changed(); return true;
}
export function addCommand(cmd, groupName, beforeUid) {
  const g = groupEl(groupName); if (!g) return null;
  const uid = newUid(cmd), e = makeItem(uid); if (!e) return null;
  const ref = beforeUid && itemsMap().get(beforeUid);
  if (ref && ref.parentElement === g) ref.before(e); else g.appendChild(e);
  changed(); return uid;
}
export function removeItem(uid) {
  const e = itemsMap().get(uid); if (!e) return false;
  if (uid.startsWith('c:') || uid.startsWith('sep#')) e.remove();
  else if (!C.hidden.includes(uid)) C.hidden.push(uid);
  if (selUid === uid) selUid = null;
  changed(); return true;
}
export function restoreItem(uid) { C.hidden = C.hidden.filter(u => u !== uid); save(); decorate(); H.applyTbVis(); renderWin(); }
export function stepItem(uid, dir) {
  const e = itemsMap().get(uid); if (!e) return;
  const sib = (x) => { let s = dir < 0 ? x.previousElementSibling : x.nextElementSibling; while (s && (!s.dataset.uid || s.classList.contains('tb-off'))) s = dir < 0 ? s.previousElementSibling : s.nextElementSibling; return s; };
  const s = sib(e); if (!s) return;
  if (dir < 0) s.before(e); else s.after(e);
  changed();
}
export function newGroup(name, dock = 'top') {
  let n = (name || '').trim() || t('Favorit'); const have = new Set(groups().map(g => g.dataset.name));
  if (have.has(n)) { let i = 2; while (have.has(n + ' ' + i)) i++; n = n + ' ' + i; }
  const g = makeGroup(n);
  (dock === 'float' ? floatHost(n) : hostEl(dock)).appendChild(g);
  setVis(n, true); changed(); return n;
}
export function renameGroup(old, name) {
  const g = groupEl(old); name = (name || '').trim(); if (!g || !g.dataset.custom || !name || name === old || groupEl(name)) return false;
  g.dataset.name = name; const v = tbVis(); if (old in v) { v[name] = v[old]; delete v[old]; try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } }
  if (C.float[old]) { C.float[name] = C.float[old]; delete C.float[old]; }
  const f = $$('.tbfloat').find(x => x.dataset.for === old); if (f) { f.dataset.for = name; $('.tbf-t', f).textContent = name; }
  changed(); return true;
}
export function deleteGroup(name) {
  const g = groupEl(name); if (!g || !g.dataset.custom) return false;
  // tombol bawaan kembali ke kelompok asalnya, tombol perintah tambahan dibuang
  for (const e of $$(':scope > [data-uid]', g)) { const home = e.dataset.home && groupEl(e.dataset.home); if (home && home !== g) home.appendChild(e); else e.remove(); }
  g.remove(); delete C.float[name]; changed(); return true;
}
export function moveGroupTo(name, dock, pos) {
  const g = groupEl(name); if (!g) return false;
  if (dock === 'float') floatHost(name, pos || null).appendChild(g); else hostEl(dock).appendChild(g);
  setVis(name, true); changed(); return true;
}
export function stepGroup(name, dir) {
  const g = groupEl(name); if (!g) return;
  let s = dir < 0 ? g.previousElementSibling : g.nextElementSibling;
  while (s && !(s.matches('.tgroup[data-name]') && shownGroup(s))) s = dir < 0 ? s.previousElementSibling : s.nextElementSibling;
  if (!s) return; if (dir < 0) s.before(g); else s.after(g); changed();
}
export function setOpt(k, v) {
  if (k === 'lock' && v && editing) setEdit(false, true);
  C[k] = v; save(); decorate(); H.applyTbVis(); renderWin();
  if (k === 'lock') toast(v ? t('Tata letak toolbar & panel dikunci') : t('Kunci tata letak dibuka'));
}
export function resetToolbar() {
  const keep = { size: C.size, text: C.text, oneRow: C.oneRow, lock: C.lock };
  C = { ...UI0(), ...keep }; save(); selUid = null;
  try { localStorage.removeItem(TB_VIS_KEY); } catch { }
  H.rebuildToolbar(); renderWin();
}

// ---------- mode atur (seret & lepas di toolbar) ----------
export function setEdit(on, quiet) {
  if (on && C.lock) { if (!quiet) toast(t('Tata letak terkunci — buka kunci dulu (Atur tampilan → Opsi)'), 'warn'); return false; }
  closeOvf(); editing = !!on; if (!on) selUid = null;
  decorate(); H.applyTbVis && H.applyTbVis();
  return true;
}
function select(uid) { selUid = uid; decorate(); renderWin(); }
const itemLabel = (e) => e ? (e.dataset.short || (e.title || '').split(/ — |\s{2,}|\[/)[0].trim() || e.dataset.uid) : '';

let ind = null;
function indicator(rect, vert) {
  if (!ind) { ind = document.createElement('div'); ind.className = 'uic-ind'; document.body.appendChild(ind); }
  if (!rect) { ind.style.display = 'none'; return; }
  ind.style.display = 'block'; ind.classList.toggle('box', vert === 'box');
  Object.assign(ind.style, vert === 'box' ? { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' }
    : vert ? { left: rect.left + 'px', top: rect.y + 'px', width: rect.width + 'px', height: '3px' } : { left: rect.x + 'px', top: rect.top + 'px', width: '3px', height: rect.height + 'px' });
}
function dropTarget(e) {
  const el = e.target instanceof Element ? e.target : null; if (!el || !DRAG) return null;
  if (el.closest('.uic-trash')) return DRAG.kind === 'new' ? null : { trash: true };
  const host = el.closest('.tbhost:not(.tbovfpop)');
  if (!host) return DRAG.kind === 'group' && el.closest('#views, #center') ? { float: true } : null;
  const vh = vertHost(host);
  if (DRAG.kind === 'group') {
    const g = el.closest('.tgroup[data-name]');
    if (g && g !== DRAG.el) { const r = g.getBoundingClientRect(); return { host, ref: g, after: vh ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2 }; }
    return g ? null : { host };
  }
  const it = el.closest('[data-uid]');
  if (it && it !== DRAG.el) { const r = it.getBoundingClientRect(); return { group: it.parentElement, ref: it, after: vh ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2 }; }
  const g = el.closest('.tgroup[data-name]'); if (g) return { group: g };
  if (!$(':scope > .tgroup[data-name]', host)) return { host, newGroup: true };
  return null;
}
function showDrop(T) {
  if (!T || T.trash) return indicator(null);
  if (T.float) return indicator(null);
  if (T.ref) { const r = T.ref.getBoundingClientRect(), vh = vertHost(T.ref.closest('.tbhost')); return vh ? indicator({ left: r.left, width: r.width, y: T.after ? r.bottom : r.top - 2 }, true) : indicator({ top: r.top, height: r.height, x: T.after ? r.right : r.left - 2 }, false); }
  return indicator((T.group || T.host).getBoundingClientRect(), 'box');
}
function doDrop(T, e) {
  if (!T || !DRAG) return;
  if (T.trash) { if (DRAG.kind === 'group') { const n = DRAG.el.dataset.name; if (DRAG.el.dataset.custom) deleteGroup(n); else { setVis(n, false); H.applyTbVis(); renderWin(); } } else removeItem(DRAG.el.dataset.uid); return; }
  if (DRAG.kind === 'group') {
    const n = DRAG.el.dataset.name;
    if (T.float) { floatHost(n, { x: Math.round(e.clientX - 20), y: Math.round(e.clientY - 12) }).appendChild(DRAG.el); }
    else if (T.ref) { if (T.after) T.ref.after(DRAG.el); else T.ref.before(DRAG.el); }
    else T.host.appendChild(DRAG.el);
    changed(); return;
  }
  let el = DRAG.el;
  if (DRAG.kind === 'new') { el = makeItem(newUid(DRAG.cmd)); if (!el) return; }
  let g = T.group;
  if (T.newGroup) { const n = newGroup(t('Kelompok baru'), Object.keys(HOST_ID).find(d => HOST_ID[d] === '#' + T.host.id) || 'top'); g = groupEl(n); }
  if (T.ref) { if (T.after) T.ref.after(el); else T.ref.before(el); } else g.appendChild(el);
  if (DRAG.kind === 'new') selUid = el.dataset.uid;
  changed();
}

// ---------- jendela "Atur tampilan" ----------
const TABS = [['cmd', 'Perintah'], ['grp', 'Kelompok'], ['opt', 'Opsi'], ['pnl', 'Panel'], ['ws', 'Ruang kerja']];
export function openWindow(which) {
  if (which) tab = which;
  if (!win) {
    win = document.createElement('div'); win.className = 'uicwin';
    win.innerHTML = `<div class="uic-head"><b>${esc(t('Atur tampilan'))}</b><span class="uic-sub">${esc(t('toolbar, panel & ruang kerja'))}</span><button class="ib uic-x" title="${esc(t('Selesai'))}">✕</button></div><div class="uic-tabs"></div><div class="uic-body"></div><div class="uic-foot"><span class="muted uic-hint"></span><button class="btn primary uic-done">${esc(t('Selesai'))}</button></div>`;
    document.body.appendChild(win);
    const r = $('#toolbar').getBoundingClientRect();
    win.style.left = Math.max(8, innerWidth - 440) + 'px'; win.style.top = Math.round(r.bottom + 10) + 'px';
    $('.uic-x', win).onclick = closeWindow; $('.uic-done', win).onclick = closeWindow;
    $('.uic-head', win).addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return; e.preventDefault();
      const q = win.getBoundingClientRect(), ox = e.clientX - q.left, oy = e.clientY - q.top;
      const mv = (ev) => { win.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + 'px'; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    });
    win.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeWindow(); } else e.stopPropagation(); });
  }
  setEdit(true, true);
  renderWin();
  return win;
}
export function closeWindow() { if (win) { win.remove(); win = null; } setEdit(false); indicator(null); }
function renderWin() {
  if (!win) return;
  $('.uic-tabs', win).innerHTML = TABS.map(([k, l]) => `<button class="uic-tab${k === tab ? ' on' : ''}" data-tab="${k}">${esc(t(l))}</button>`).join('');
  $$('.uic-tab', win).forEach(b => b.onclick = () => { tab = b.dataset.tab; renderWin(); });
  const body = $('.uic-body', win), keepScroll = body.scrollTop;
  const hint = $('.uic-hint', win);
  const lockNote = C.lock ? `<div class="uic-lock">🔒 ${esc(t('Tata letak terkunci — tombol & panel tidak bisa digeser.'))} <button class="chip" data-act="unlock">${esc(t('Buka kunci'))}</button></div>` : '';
  const gl = groups();
  if (tab === 'cmd') {
    hint.textContent = t('Seret perintah ke toolbar, atau pilih kelompok lalu klik ＋');
    const sel = selUid && itemsMap().get(selUid);
    const tgt = win.dataset.tgt && groupEl(win.dataset.tgt) ? win.dataset.tgt : (gl.find(g => g.dataset.custom) || gl[0] || {}).dataset?.name;
    const optsG = gl.map(g => `<option value="${esc(g.dataset.name)}"${g.dataset.name === tgt ? ' selected' : ''}>${esc(gName(g))}</option>`).join('');
    const hiddenRows = (C.hidden || []).map(u => ({ u, e: itemsMap().get(u) })).filter(x => x.e);
    body.innerHTML = lockNote + `
      <div class="uic-sel">${sel ? `<div class="uic-selrow"><span class="uic-ic">${sel.querySelector('svg') ? sel.querySelector('svg').outerHTML : ''}</span><b>${esc(itemLabel(sel))}</b><span class="muted">${esc(gName(sel.parentElement))}</span></div>
        <div class="uic-selbtns"><button class="chip" data-act="left" title="${esc(t('Geser ke kiri / atas'))}">◀</button><button class="chip" data-act="right" title="${esc(t('Geser ke kanan / bawah'))}">▶</button>
        <select class="uic-mvsel">${gl.map(g => `<option value="${esc(g.dataset.name)}"${g === sel.parentElement ? ' selected' : ''}>${esc(gName(g))}</option>`).join('')}</select><button class="chip" data-act="mv">${esc(t('Pindah'))}</button>
        <button class="chip danger" data-act="hide">${esc(t('Buang dari toolbar'))}</button></div>`
        : `<span class="muted">${esc(t('Klik tombol di toolbar untuk memilihnya, atau seret langsung ke posisi baru.'))}</span>`}</div>
      <div class="uic-row"><label>${esc(t('Tambah ke'))} <select class="uic-tgt">${optsG}</select></label><button class="chip" data-act="newgrp" title="${esc(t('Buat kelompok toolbar sendiri, mis. Favorit'))}">＋ ${esc(t('Kelompok baru'))}</button></div>
      <input class="uic-q" type="search" placeholder="${esc(t('Cari perintah…'))}" value="${esc(win.dataset.q || '')}">
      <div class="uic-list"></div>
      <div class="uic-trash">🗑 ${esc(t('Seret tombol / kelompok ke sini untuk membuangnya dari toolbar (perintahnya tetap ada di menu)'))}</div>
      ${hiddenRows.length ? `<div class="uic-h">${esc(t('Tombol yang dibuang'))} (${hiddenRows.length})</div><div class="uic-hid">${hiddenRows.map(x => `<span class="uic-hi">${x.e.querySelector('svg') ? x.e.querySelector('svg').outerHTML : ''}<span>${esc(itemLabel(x.e))}</span><button class="chip" data-restore="${esc(x.u)}">${esc(t('Kembalikan'))}</button></span>`).join('')}</div>` : ''}`;
    const list = $('.uic-list', body);
    const fill = () => {
      const q = ($('.uic-q', body).value || '').toLowerCase().trim(); win.dataset.q = q;
      const rows = [{ cmd: '|', label: t('Pemisah'), menu: '', icon: '<span class="uic-sepic"></span>' }, ...(H.cmdList ? H.cmdList() : [])]
        .filter(c => !q || (c.label + ' ' + c.menu + ' ' + (c.alias || '') + ' ' + c.cmd).toLowerCase().includes(q)).slice(0, 400);
      list.innerHTML = rows.map(c => `<div class="uic-cmd" draggable="${!C.lock}" data-cmd="${esc(c.cmd)}" title="${esc(c.menu ? c.menu + ' › ' + c.label : c.label)}"><span class="uic-ic">${c.icon || ''}</span><span class="uic-l">${esc(c.label)}</span><span class="uic-m">${esc(c.menu || '')}</span><button class="chip uic-add" title="${esc(t('Tambahkan ke kelompok terpilih'))}">＋</button></div>`).join('') || `<div class="muted">${esc(t('Tidak ada perintah yang cocok'))}</div>`;
    };
    fill();
    $('.uic-q', body).oninput = fill;
    $('.uic-tgt', body).onchange = (e) => { win.dataset.tgt = e.target.value; };
    list.onclick = (e) => { const b = e.target.closest('.uic-add'); if (!b || C.lock) return; const g = $('.uic-tgt', body).value; const u = addCommand(b.closest('.uic-cmd').dataset.cmd, g); if (u) { selUid = u; decorate(); toast(t('Ditambahkan ke kelompok') + ' ' + g); renderWin(); } };
  } else if (tab === 'grp') {
    hint.textContent = t('Seret ⋮⋮ di depan kelompok untuk memindahnya; lepas di area gambar = melayang');
    const v = tbVis();
    body.innerHTML = lockNote + `<div class="uic-row"><button class="chip" data-act="newgrp">＋ ${esc(t('Kelompok baru'))}</button><button class="chip" data-act="allon">${esc(t('Tampilkan semua'))}</button><button class="chip" data-act="resettb">${esc(t('Kembalikan toolbar bawaan'))}</button></div>
      <div class="uic-glist">${gl.map(g => { const n = g.dataset.name, d = dockOf(g); return `<div class="uic-g" data-g="${esc(n)}"><input type="checkbox" class="uic-gv" ${shownGroup(g, v) ? 'checked' : ''} title="${esc(t('Tampilkan kelompok'))}">
        ${g.dataset.custom && !g.dataset.job ? `<input class="uic-gn" value="${esc(n)}" title="${esc(t('Ganti nama kelompok'))}" data-noi18n>` : `<span class="uic-gl">${esc(gName(g))}</span>`}
        <small class="muted">${$$(':scope > [data-uid]:not(.tb-off)', g).length}</small>
        <select class="uic-gd" title="${esc(t('Posisi kelompok'))}">${[...DOCKS, 'float'].map(k => `<option value="${k}"${k === d ? ' selected' : ''}>${esc(t(DOCK_NAME[k]))}</option>`).join('')}</select>
        <button class="ib" data-gs="-1" title="${esc(t('Naik / ke kiri'))}">▲</button><button class="ib" data-gs="1" title="${esc(t('Turun / ke kanan'))}">▼</button>${g.dataset.custom ? `<button class="ib" data-gdel title="${esc(t('Hapus kelompok buatan sendiri'))}">🗑</button>` : '<span class="ib"></span>'}</div>`; }).join('')}</div>`;
    for (const row of $$('.uic-g', body)) {
      const n = row.dataset.g;
      $('.uic-gv', row).onchange = (e) => { setVis(n, e.target.checked); H.applyTbVis(); };
      $('.uic-gd', row).onchange = (e) => moveGroupTo(n, e.target.value);
      const gn = $('.uic-gn', row); if (gn) gn.onchange = (e) => { if (!renameGroup(n, e.target.value)) { e.target.value = n; toast(t('Nama kelompok kosong atau sudah dipakai'), 'warn'); } };
      $$('[data-gs]', row).forEach(b => b.onclick = () => stepGroup(n, +b.dataset.gs));
      const del = $('[data-gdel]', row); if (del) del.onclick = () => deleteGroup(n);
    }
  } else if (tab === 'opt') {
    hint.textContent = '';
    body.innerHTML = `<div class="uic-h">${esc(t('Ukuran ikon'))}</div><div class="uic-row seg">${[['s', 'Kecil'], ['m', 'Sedang'], ['l', 'Besar']].map(([k, l]) => `<button class="chip${C.size === k ? ' on' : ''}" data-size="${k}">${esc(t(l))}</button>`).join('')}</div>
      <label class="uic-chk"><input type="checkbox" data-opt="text" ${C.text ? 'checked' : ''}> ${esc(t('Tampilkan tulisan di samping ikon'))}</label>
      <label class="uic-chk"><input type="checkbox" data-opt="oneRow" ${C.oneRow ? 'checked' : ''}> ${esc(t('Toolbar satu baris — tombol yang tidak muat masuk ke tombol »'))}</label>
      <label class="uic-chk"><input type="checkbox" data-opt="lock" ${C.lock ? 'checked' : ''}> ${esc(t('Kunci tata letak (tombol & panel tidak bisa tergeser)'))}</label>
      <p class="muted">${esc(t('Pengaturan tersimpan di komputer ini dan tidak mengubah file proyek.'))}</p>
      <div class="uic-row"><button class="chip" data-act="resettb">${esc(t('Kembalikan toolbar bawaan'))}</button></div>`;
    $$('[data-size]', body).forEach(b => b.onclick = () => setOpt('size', b.dataset.size));
    $$('[data-opt]', body).forEach(c => c.onchange = () => setOpt(c.dataset.opt, c.checked));
  } else if (tab === 'pnl') {
    hint.textContent = t('Seret judul panel ke sisi kiri / kanan, atau atur di sini');
    const L = H.getLayout(); const order = panelOrder(L);
    body.innerHTML = lockNote + `<div class="uic-plist">${['left', 'right'].map(side => `<div class="uic-h">${esc(t(side === 'left' ? 'Sisi kiri' : 'Sisi kanan'))}</div>` + (order.filter(k => sideOf(L, k) === side).map(k => `<div class="uic-p" data-p="${k}"><input type="checkbox" class="uic-pv" ${L.hide[k] ? '' : 'checked'} title="${esc(t('Tampilkan panel'))}"><span class="uic-gl">${esc(t(H.panels[k]))}</span>
        <select class="uic-ps"><option value="left"${side === 'left' ? ' selected' : ''}>${esc(t('Kiri'))}</option><option value="right"${side === 'right' ? ' selected' : ''}>${esc(t('Kanan'))}</option></select>
        <button class="ib" data-ps="-1" title="${esc(t('Naik'))}">▲</button><button class="ib" data-ps="1" title="${esc(t('Turun'))}">▼</button></div>`).join('') || `<div class="muted uic-empty">${esc(t('(kosong)'))}</div>`)).join('')}</div>
      <label class="uic-chk"><input type="checkbox" data-pin="left" ${L.pin.left ? 'checked' : ''}> ${esc(t('Sematkan panel sisi kiri (tidak dicentang = sembunyi otomatis jadi tab)'))}</label>
      <label class="uic-chk"><input type="checkbox" data-pin="right" ${L.pin.right ? 'checked' : ''}> ${esc(t('Sematkan panel sisi kanan (tidak dicentang = sembunyi otomatis jadi tab)'))}</label>
      <label class="uic-chk"><input type="checkbox" data-pcmd ${L.hide.cmd ? '' : 'checked'}> ${esc(t('Tampilkan baris perintah'))}</label>
      <div class="uic-row"><button class="chip" data-act="resetpnl">${esc(t('Kembalikan panel bawaan'))}</button></div>`;
    for (const row of $$('.uic-p', body)) {
      const k = row.dataset.p;
      $('.uic-pv', row).onchange = (e) => { const LL = H.getLayout(); LL.hide[k] = !e.target.checked; if (e.target.checked) LL.col[k] = false; H.applyLayout(); renderWin(); };
      $('.uic-ps', row).onchange = (e) => movePanel(k, e.target.value, null);
      $$('[data-ps]', row).forEach(b => b.onclick = () => stepPanel(k, +b.dataset.ps));
    }
    $$('[data-pin]', body).forEach(c => c.onchange = () => { H.getLayout().pin[c.dataset.pin] = c.checked; H.applyLayout(); });
    $('[data-pcmd]', body).onchange = (e) => { const LL = H.getLayout(); LL.hide.cmd = !e.target.checked; H.applyLayout(); };
  } else if (tab === 'ws') {
    hint.textContent = t('Ruang kerja = susunan toolbar + panel yang bisa dipanggil kembali');
    const W = wsLoad(); const names = [...JOBS.map(j => JP + j.id), ...BUILTIN.map(b => b.n), ...Object.keys(W.list)];
    body.innerHTML = `<div class="uic-wlist">${names.map(n => { const jb = jobOf(n), bi = !!jb || BUILTIN.some(b => b.n === n); return `<div class="uic-w${W.cur === n ? ' on' : ''}" data-w="${esc(n)}"><span class="uic-wn"${bi ? '' : ' data-noi18n'}>${esc(wsName(n))}</span>${bi ? `<small class="muted">${esc(t(jb ? 'siap pakai' : 'bawaan'))}</small>` : ''}${W.cur === n ? `<small class="uic-cur">${esc(t('aktif'))}</small>` : ''}
        <button class="chip" data-wuse>${esc(t('Pakai'))}</button>${jb && W.pre[jb.id] ? `<button class="chip" data-wdef title="${esc(t('Buang perubahan Anda di ruang kerja ini'))}">${esc(t('Ke bawaan'))}</button>` : ''}${bi ? '' : `<button class="chip" data-wsave title="${esc(t('Timpa dengan tata letak sekarang'))}">${esc(t('Simpan'))}</button><button class="ib" data-wdel title="${esc(t('Hapus ruang kerja'))}">🗑</button>`}</div>`; }).join('')}</div>
      <p class="muted">${esc(t('Perubahan tombol & panel diingat per ruang kerja. Susunan yang belum bernama disimpan otomatis sebagai "Susunan saya" sebelum berpindah.'))}</p>
      <div class="uic-h">${esc(t('Simpan tata letak sekarang sebagai ruang kerja baru'))}</div>
      <div class="uic-row"><input class="uic-wnew" placeholder="${esc(t('mis. Survey, Desain, Layout cetak'))}"><button class="chip" data-act="wsnew">${esc(t('Simpan'))}</button></div>
      <div class="uic-row"><button class="chip" data-act="wsexp">${esc(t('Ekspor ke file…'))}</button><button class="chip" data-act="wsimp">${esc(t('Impor dari file…'))}</button></div>`;
    for (const row of $$('.uic-w', body)) {
      const n = row.dataset.w;
      $('[data-wuse]', row).onclick = () => useWorkspace(n);
      const df = $('[data-wdef]', row); if (df) df.onclick = () => resetJob(n.slice(JP.length));
      const s = $('[data-wsave]', row); if (s) s.onclick = () => saveWorkspace(n);
      const d = $('[data-wdel]', row); if (d) d.onclick = () => deleteWorkspace(n);
    }
  }
  body.onclick = (e) => {
    const a = e.target.closest('[data-act]'); const rs = e.target.closest('[data-restore]');
    if (rs) return restoreItem(rs.dataset.restore);
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'unlock') return setOpt('lock', false), setEdit(true, true), renderWin();
    if (act === 'newgrp') { if (C.lock) return; const n = newGroup(t('Favorit')); win.dataset.tgt = n; tab = tab === 'grp' ? 'grp' : 'cmd'; renderWin(); return toast(t('Kelompok baru') + ': ' + n); }
    if (act === 'allon') { const v = {}; groups().forEach(g => v[g.dataset.name] = true); try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } H.applyTbVis(); return renderWin(); }
    if (act === 'resettb') return resetToolbar();
    if (act === 'resetpnl') { H.resetLayout(); return renderWin(); }
    if (act === 'wsnew') { const n = ($('.uic-wnew', body).value || '').trim(); if (!n) return toast(t('Isi nama ruang kerja'), 'warn'); return saveWorkspace(n); }
    if (act === 'wsexp') return exportWorkspaces();
    if (act === 'wsimp') return importWorkspaces();
    if (!selUid) return;
    if (act === 'left' || act === 'right') return stepItem(selUid, act === 'left' ? -1 : 1);
    if (act === 'mv') return moveItem(selUid, $('.uic-mvsel', body).value);
    if (act === 'hide') return removeItem(selUid);
  };
  body.scrollTop = keepScroll;
}

// ---------- panel kiri / kanan ----------
const sideOf = (L, k) => (L.side && L.side[k]) || (k === 'props' ? 'right' : 'left');
export function panelOrder(L) { const o = (L.order || []).filter(k => SIDE_PANELS.includes(k)); for (const k of SIDE_PANELS) if (!o.includes(k)) { const i = k === 'solid' ? o.indexOf('dtm') : -1; if (i >= 0) o.splice(i + 1, 0, k); else o.push(k); } return o; }
export function movePanel(k, side, beforeK) {
  if (C.lock) { toast(t('Tata letak terkunci — buka kunci dulu (Atur tampilan → Opsi)'), 'warn'); return false; }
  const L = H.getLayout(); L.side = { ...(L.side || {}), [k]: side };
  const o = panelOrder(L).filter(x => x !== k);
  let i = beforeK ? o.indexOf(beforeK) : -1;
  if (i < 0) { i = o.length; for (let j = o.length - 1; j >= 0; j--) if (sideOf(L, o[j]) === side) { i = j + 1; break; } }
  o.splice(i, 0, k); L.order = o;
  if (L.hide[k]) L.hide[k] = false;
  H.applyLayout(); renderWin(); return true;
}
function stepPanel(k, dir) {
  const L = H.getLayout(), side = sideOf(L, k), same = panelOrder(L).filter(x => sideOf(L, x) === side);
  const i = same.indexOf(k), j = i + dir; if (j < 0 || j >= same.length) return;
  movePanel(k, side, dir < 0 ? same[j] : same[j + 1] || null);
}
function initPanelDrag() {
  let ghost = null, line = null;
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const ph = e.target.closest('main .panel > .phead'); if (!ph || e.target.closest('button,input,select')) return;
    if (C.lock) return;
    const sec = ph.parentElement, k = sec.dataset.panel, x0 = e.clientX, y0 = e.clientY;
    let on = false, T = null;
    const target = (ev) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY); if (!el) return null;
      let col = el.closest('#left, #right');
      if (!col) {
        const tabs = el.closest('#leftTabs, #rightTabs'); const c = $('#center').getBoundingClientRect();
        const side = tabs ? (tabs.id === 'leftTabs' ? 'left' : 'right') : el.closest('#center') ? (ev.clientX < c.left + 140 ? 'left' : ev.clientX > c.right - 140 ? 'right' : null) : null;
        if (!side) return null;
        return { side, before: null, rect: side === 'left' ? { left: c.left, top: c.top, width: 6, height: c.height } : { left: c.right - 6, top: c.top, width: 6, height: c.height } };
      }
      const side = col.id;
      const ps = $$(':scope > .panel', col).filter(p => !p.classList.contains('phidden') && p !== sec);
      let before = null, y = null; const cr = col.getBoundingClientRect();
      for (const p of ps) { const r = p.getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { before = p.dataset.panel; y = r.top; break; } }
      if (y == null) y = ps.length ? ps[ps.length - 1].getBoundingClientRect().bottom : cr.top + 4;
      return { side, before, rect: { left: cr.left, top: y - 2, width: cr.width, height: 4 } };
    };
    const mv = (ev) => {
      if (!on) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 7) return; on = true; ghost = document.createElement('div'); ghost.className = 'uic-pghost'; ghost.textContent = t(H.panels[k]); document.body.appendChild(ghost); line = document.createElement('div'); line.className = 'uic-pline'; document.body.appendChild(line); document.body.classList.add('pdragging'); }
      ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 8 + 'px';
      T = target(ev);
      if (T) Object.assign(line.style, { display: 'block', left: T.rect.left + 'px', top: T.rect.top + 'px', width: T.rect.width + 'px', height: T.rect.height + 'px' }); else line.style.display = 'none';
    };
    const up = () => {
      removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
      if (!on) return;
      ghost.remove(); line.remove(); document.body.classList.remove('pdragging');
      if (T && !(T.side === sideOf(H.getLayout(), k) && T.before === k)) movePanel(k, T.side, T.before);
    };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
}

// ---------- ruang kerja ----------
const BUILTIN = [
  { n: 'Bawaan', snap: () => ({ ui: UI0(), vis: {}, layout: H.layout0() }) },
  { n: 'Ringkas (laptop)', snap: () => ({ ui: { ...UI0(), size: 's', oneRow: true }, vis: {}, layout: { ...H.layout0(), lw: 240, rw: 270 } }) }
];
// ruang kerja siap pakai per pekerjaan: kelompok tombol bertulisan (cmds) + kelompok toolbar bawaan yang tetap tampil (show).
// Kelompok lain hanya disembunyikan; semua perintah tetap ada di menu, palet (Ctrl+K), dan baris perintah.
const JP = 'job:', ALWAYS = ['File', 'Pilih & navigasi', 'Tampilan cepat', 'Snap', 'Undo / redo'];
export const JOBS = [
  { id: 'survey', n: 'Survey', cmds: ['survey', 'survey-poligon', 'survey-ls', 'survey-level', 'survey-kal', 'survey-report', '|', 'imp-csv', 'typecoord'], show: ['Gambar', 'Edit titik', 'Tampil / sembunyi', 'Analisis', 'Label'], col: ['img'] },
  { id: 'dtm', n: 'DTM & Volume', cmds: ['dtm-new', 'dtm-clip', 'dtm-x', 'contour', 'tool-tridel', 'bnd', '|', 'vol', 'vol-sp', 'solid-2dtm'], show: ['Gambar', 'Edit titik', 'Pecah & gabung string', 'Tampil / sembunyi', 'Analisis', 'Elevasi Z'], col: ['img'] },
  { id: 'desain', n: 'Desain', cmds: ['design', 'design-road', 'route', 'road-grade', 'tvol', 'offset', '|', 'bnd', 'clip-sel', 'vol', 'tool-measure'], show: ['Gambar', 'Edit titik', 'Pecah & gabung string', 'Trim & extend', 'Modifikasi', 'Elevasi Z'], col: ['img'] },
  { id: 'ug', n: 'Underground', cmds: ['ug-drive', 'ug-ts', 'ug-sec', 'ug-pc', 'ug-join', '|', 'ug-ob', 'ug-adv', 'solid-an'], show: ['Gambar', 'Edit titik', 'Tampil / sembunyi', 'Solid', 'Analisis', 'Elevasi Z'], col: ['img'] },
  { id: 'foto', n: 'Foto & GIS', cmds: ['odm', 'photo', 'ortho', 'sat', 'imgedit', '|', 'overlay', 'attr', 'crs'], show: ['Gambar', 'Edit titik', 'Boundary & klip', 'Tampil / sembunyi', 'Analisis'], col: [], w: { img: 1.6 } },
  { id: 'cetak', n: 'Cetak', cmds: ['layout', 'plot', 'png', '|', 'styles', 'lbl-str', 'vlabel', 'legend', 'grid', 'appearance'], show: ['Gambar', 'Tampil / sembunyi', 'Analisis', 'Label'], col: [] }
];
const SHORT = { survey: 'Data mentah', 'survey-poligon': 'Hitung poligon', 'survey-ls': 'Least square', 'survey-level': 'Waterpass', 'survey-kal': 'Kalibrasi titik', 'survey-report': 'Laporan', 'imp-csv': 'Impor titik', typecoord: 'Ketik koordinat',
  'dtm-new': 'Buat DTM', 'dtm-clip': 'Potong DTM', 'dtm-x': 'Daylight', 'tool-tridel': 'Hapus segitiga', contour: 'Kontur', bnd: 'Boundary', vol: 'Cut / fill', 'vol-sp': 'Stockpile', 'tool-measure': 'Ukur', 'solid-2dtm': 'Solid 2 DTM',
  design: 'Lereng', 'design-road': 'Jalan', route: 'Cari rute', 'road-grade': 'Laporan grade', tvol: 'Target volume', offset: 'Offset', 'clip-sel': 'Klip',
  'ug-drive': 'Terowongan', 'ug-ts': 'Dari TS', 'ug-sec': 'Dari penampang', 'ug-pc': 'Dari scanner', 'ug-join': 'Gabung bukaan', 'ug-ob': 'Overbreak', 'ug-adv': 'Kemajuan', 'solid-an': 'Volume solid',
  odm: 'Olah foto (ODM)', photo: 'Overlay foto', ortho: 'Orthophoto', sat: 'Citra satelit', imgedit: 'Edit citra', overlay: 'Overlay vektor', attr: 'Tabel atribut', crs: 'Zona UTM',
  layout: 'Tata letak peta', plot: 'Plot PDF', png: 'Gambar PNG', styles: 'Style', 'lbl-str': 'Label string', vlabel: 'Label vertex', legend: 'Legenda', grid: 'Grid', appearance: 'Warna' };
const jobOf = (n) => (String(n || '').startsWith(JP) ? JOBS.find(j => JP + j.id === n) : null);
const wsName = (n) => { const j = jobOf(n); return j ? t(j.n) : BUILTIN.some(b => b.n === n) ? t(n) : n; };
function jobSnap(j) {
  const L0 = H.layout0(), L = H.getLayout(), groupName = 'Alat ' + j.n, vis = { [groupName]: true };
  for (const g of groups()) if (!g.dataset.all && !g.dataset.custom) vis[g.dataset.name] = ALWAYS.includes(g.dataset.name) || j.show.includes(g.dataset.name);
  // tombol yang sudah ada di kelompok pekerjaan tidak diulang di kelompok lain (bisa dikembalikan lewat "Tombol yang dibuang")
  const all = itemsMap(), hidden = j.cmds.filter(c => all.has(c));
  return {
    ui: { ...UI0(), size: C.size, text: C.text, oneRow: C.oneRow, lock: C.lock, hidden, groups: [...['File', 'Pilih & navigasi', 'Undo / redo'].map(n => ({ n, d: 'top', c: 0, items: [] })), { n: groupName, d: 'top', c: 1, j: j.id, items: j.cmds.map((c, i) => (c === '|' ? 'sep#' + j.id + i : 'c:' + c + '#' + (900 + i))) }] }, vis,
    layout: { ...L0, lw: L.lw, rw: L.rw, pin: { ...L.pin }, ...(L.rows ? { rows: L.rows } : {}), ...(L.find != null ? { find: L.find } : {}), col: Object.fromEntries(j.col.map(k => [k, true])), w: { ...L0.w, ...(j.w || {}) } }
  };
}
function wsLoad() { try { const o = JSON.parse(localStorage.getItem(WS_KEY) || 'null'); return o && o.list ? { pre: {}, ...o } : { cur: null, list: {}, pre: {} }; } catch { return { cur: null, list: {}, pre: {} }; } }
function wsSave(W) { try { localStorage.setItem(WS_KEY, JSON.stringify(W)); } catch { } }
export function snapshot() { serialize(); return clone({ ui: C, vis: tbVis(), layout: H.getLayout() }); }
// sidik jari susunan: dipakai untuk tahu apakah pengguna mengubah sesuatu sejak ruang kerja dipakai
const keyed = (o) => JSON.stringify(Object.entries(o || {}).filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : 1)));
function sign() {
  const s = snapshot(), L = s.layout, hid = [...(s.ui.hidden || [])].sort();
  return JSON.stringify([s.ui.groups, hid, s.ui.size, !!s.ui.text, !!s.ui.oneRow, s.ui.float, keyed(Object.fromEntries(groups().map(g => [g.dataset.name, shownGroup(g, s.vis)]))), L.lw, L.rw, keyed(L.hide), keyed(L.col), L.w, L.pin, L.side, L.order]);
}
export function saveWorkspace(name) {
  name = String(name || '').trim(); if (!name) return false;
  if (BUILTIN.some(b => b.n === name) || name.startsWith(JP)) { toast(t('Nama ruang kerja bawaan tidak bisa ditimpa'), 'warn'); return false; }
  const W = wsLoad(); W.list[name] = snapshot(); W.cur = name; W.sig = sign(); wsSave(W); H.onWs && H.onWs();
  toast(t('Ruang kerja disimpan') + ': ' + name, 'ok'); renderWin(); return true;
}
// sebelum berpindah: perubahan pengguna tidak boleh hilang
function keepCurrent(W) {
  const sig = sign();
  if (W.cur && W.sig === sig) return null;
  const j = jobOf(W.cur);
  if (j) { W.pre[j.id] = snapshot(); return null; }
  if (W.cur && W.list[W.cur] && W.sig) { W.list[W.cur] = snapshot(); return null; }
  if (!W.cur && sig === W.sig0) return null;
  let n = t('Susunan saya'), i = 2; const same = (x) => JSON.stringify(W.list[x]) === JSON.stringify(snapshot());
  while (W.list[n] && !same(n)) n = t('Susunan saya') + ' (' + i++ + ')';
  W.list[n] = snapshot(); return n;
}
export function useWorkspace(name) {
  const W = wsLoad(), b = BUILTIN.find(x => x.n === name), j = jobOf(name);
  if (!b && !j && !W.list[name]) return false;
  const kept = name === W.cur && !j ? null : keepCurrent(W);
  applySnapshot(b ? b.snap() : j ? W.pre[j.id] || jobSnap(j) : W.list[name], !!j);
  W.cur = name; W.sig = sign(); wsSave(W); H.onWs && H.onWs();
  toast(t('Ruang kerja') + ': ' + wsName(name) + (kept ? ' • ' + t('susunan sebelumnya disimpan sebagai') + ' "' + kept + '"' : ''), 'ok'); renderWin(); return true;
}
export function resetJob(id) { const W = wsLoad(), j = JOBS.find(x => x.id === id); if (!j) return false; delete W.pre[id]; W.cur = JP + id; applySnapshot(jobSnap(j), true); W.sig = sign(); wsSave(W); H.onWs && H.onWs(); renderWin(); return true; }
function applySnapshot(s, keepPref) {
  const wasEdit = editing, pref = { size: C.size, text: C.text, oneRow: C.oneRow, lock: C.lock };   // ukuran ikon & kunci = selera pengguna, ikut ke setiap ruang kerja pekerjaan
  C = { ...UI0(), ...clone(s.ui || {}), ...(keepPref ? pref : {}) }; if (C.v !== 1) C.v = 1; save(); selUid = null;
  try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(s.vis || {})); } catch { }
  if (s.layout) H.setLayout(clone(s.layout));
  if (C.lock) editing = false; else editing = wasEdit;
  H.rebuildToolbar();
}
// pemilih di bilah atas
export const currentName = () => { const c = wsLoad().cur; return c ? wsName(c) : ''; };
export function pickMenu(x, y) {
  const W = wsLoad(), it = (n) => ({ label: wsName(n), on: W.cur === n, fn: () => useWorkspace(n) }), mine = Object.keys(W.list);
  contextMenu(x, y, [{ h: t('Ruang kerja per pekerjaan') }, ...JOBS.map(j => it(JP + j.id)), { h: t('Bawaan') }, ...BUILTIN.map(b => it(b.n)), ...(mine.length ? [{ h: t('Susunan sendiri') }, ...mine.map(it)] : []), '-', { label: t('Simpan / atur ruang kerja…'), fn: () => openWindow('ws') }]);
}
export function deleteWorkspace(name) { const W = wsLoad(); if (!W.list[name]) return false; delete W.list[name]; if (W.cur === name) { W.cur = null; delete W.sig; } wsSave(W); H.onWs && H.onWs(); renderWin(); return true; }
export function exportJSON() { const W = wsLoad(); return JSON.stringify({ minegeoWorkspaces: 1, current: snapshot(), list: W.list }, null, 1); }
async function exportWorkspaces() {
  const p = await H.saveText('minegeo-ruang-kerja.json', [{ name: 'JSON', extensions: ['json'] }], exportJSON());
  if (p) toast(t('Ruang kerja diekspor'), 'ok');
}
export function importJSON(text) {
  let o; try { o = JSON.parse(text); } catch { toast(t('File ruang kerja tidak valid'), 'err'); return 0; }
  if (!o || o.minegeoWorkspaces !== 1 || typeof o.list !== 'object') { toast(t('File ruang kerja tidak valid'), 'err'); return 0; }
  const W = wsLoad(); let n = 0;
  for (const [k, v] of Object.entries(o.list)) if (v && v.ui && !BUILTIN.some(b => b.n === k)) { W.list[k] = v; n++; }
  wsSave(W); renderWin();
  toast(t('Ruang kerja diimpor') + ': ' + n, 'ok'); return n;
}
function importWorkspaces() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (f) importJSON(await f.text()); };
  inp.click();
}

// ---------- pasang ----------
export function init(hooks) {
  H = hooks;
  // mode atur: klik = pilih tombol (perintah tidak dijalankan)
  document.addEventListener('click', (e) => {
    if (!editing || !(e.target instanceof Element)) return;
    const h = e.target.closest('.tbhost'); if (!h || h.classList.contains('tbovfpop') || e.target.closest('.tbf-head')) return;
    e.preventDefault(); e.stopPropagation();
    const it = e.target.closest('[data-uid]'); if (it) { select(it.dataset.uid); if (!win) openWindow('cmd'); else if (tab !== 'cmd') { tab = 'cmd'; renderWin(); } }
  }, true);
  document.addEventListener('dragstart', (e) => {
    if (!(e.target instanceof Element)) return;
    const nw = e.target.closest('.uic-cmd');
    if (nw) { if (C.lock) { e.preventDefault(); return; } if (!editing) setEdit(true, true); DRAG = { kind: 'new', cmd: nw.dataset.cmd }; }
    else if (editing && e.target.closest('.tbgrip')) DRAG = { kind: 'group', el: e.target.closest('.tgroup[data-name]') };
    else if (editing && e.target.closest('.tbhost [data-uid]')) DRAG = { kind: 'item', el: e.target.closest('[data-uid]') };
    else return;
    try { e.dataTransfer.setData('text/plain', 'minegeo-ui'); e.dataTransfer.effectAllowed = 'copyMove'; } catch { }
    document.body.classList.add('uic-dragging');
  });
  document.addEventListener('dragover', (e) => { if (!DRAG) return; const T = dropTarget(e); showDrop(T); if (T) { e.preventDefault(); try { e.dataTransfer.dropEffect = DRAG.kind === 'new' ? 'copy' : 'move'; } catch { } } });
  document.addEventListener('drop', (e) => { if (!DRAG) return; const T = dropTarget(e); if (T) { e.preventDefault(); e.stopPropagation(); doDrop(T, e); } indicator(null); DRAG = null; document.body.classList.remove('uic-dragging'); }, true);
  document.addEventListener('dragend', () => { $('#dropOverlay')?.classList.remove('show'); indicator(null); DRAG = null; document.body.classList.remove('uic-dragging'); });
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => refit()); requestAnimationFrame(() => DOCKS.forEach(d => hostEl(d) && ro.observe(hostEl(d)))); }
  addEventListener('resize', () => { refit(); $$('.tbfloat').forEach(clampFloat); });
  initPanelDrag();
}

// Seret batas antara panel i−1 dan i (murni, uji sec 97). H = tinggi panel terlihat yang tidak diciutkan, dy = gerak kursor, free = ruang kosong di bawah panel terakhir.
// Ke bawah: panel atas membesar; ruang kosong dipakai dulu, lalu panel di bawahnya mengecil berurutan. Ke atas: panel atas mengecil berurutan, panel i membesar.
export function dragHeights(H, i, dy, free = 0, min = 70) {
  const h = [...H], take = (n, want) => { const a = Math.min(want, Math.max(0, h[n] - min)); h[n] -= a; return a; };
  let left = Math.abs(dy), got = 0;
  if (dy < 0) { for (let n = i - 1; n >= 0 && left > 0; n--) { const a = take(n, left); got += a; left -= a; } h[i] += got; return h; }
  got = Math.min(left, free); left -= got;
  for (let n = i; n < h.length && left > 0; n++) { const a = take(n, left); got += a; left -= a; }
  h[i - 1] += got; return h;
}
