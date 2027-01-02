// MineGeo - komponen UI: modal/form, toast, menu
import { t, NUM, PLAIN } from './i18n.js';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v, d = 3) => (v == null || !isFinite(v)) ? '-' : Number(v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });

let toastTimer = null;
export function toast(msg, kind = 'info') {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, kind === 'error' ? 5000 : 2600);
}

// Jendela melayang (dialog & panel alat) selalu utuh di layar: digeser ke atas / kiri bila isinya tumbuh melewati tepi bawah /
// kanan, supaya tombol di bagian bawah tidak pernah tak terjangkau. Ukuran yang sedang ditarik pengguna tidak diganggu.
export function keepInView(el) {
  const fix = () => {
    if (!el.isConnected || el.classList.contains('dragging') || el.matches(':active')) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    if (r.bottom > innerHeight - 4) el.style.top = Math.max(4, innerHeight - 4 - r.height) + 'px';
    if (r.right > innerWidth - 4 && r.left > 4) el.style.left = Math.max(4, innerWidth - 4 - r.width) + 'px';
  };
  if (typeof ResizeObserver !== 'undefined') { let h0 = 0, w0 = 0; const ro = new ResizeObserver(() => { if (!el.isConnected) return; const h = el.offsetHeight, w = el.offsetWidth; if (h > h0 || w > w0) fix(); h0 = h; w0 = w; }); ro.observe(el); }
  return fix;
}

// galat tak tertangani (mis. gagal menyimpan, file hilang) selalu diberitahukan — perintah tidak pernah gagal diam-diam
export function installErrorToast() {
  let last = '', at = 0;
  const show = (e) => {
    const m = String((e && e.message) || e || '').trim();
    if (!m || e?.name === 'AbortError' || /ResizeObserver loop|^Script error/.test(m)) return;
    if (m === last && Date.now() - at < 4000) return; last = m; at = Date.now();
    toast(`Perintah gagal: ${m}`, 'error');
  };
  addEventListener('error', (e) => { if (e.error || e.message) show(e.error || e.message); });
  addEventListener('unhandledrejection', (e) => show(e.reason));
}

// ---------- modal ----------
// Dialog MELAYANG: tidak menutupi layar, bisa digeser lewat judulnya, posisi terakhir diingat.
// Selama dialog terbuka, area gambar tetap bisa di-pan / zoom / orbit dan alat baca-saja (pilih, identifikasi,
// ukur, tampilan, visibilitas layer) tetap jalan; perintah yang mengubah data dikunci (lihat app.js: SAFE_WHILE_DIALOG).
// Status "dialog terbuka" dihitung dari DOM (dialog yang benar-benar ada) + penahan layar penuh (Data Studio,
// pencarian perintah) — tidak bisa "macet" walau sebuah dialog ditutup lewat jalur yang tidak biasa.
let holds = 0, dlgZ = 100;
const dlgCount = () => document.querySelectorAll('.modal-back').length;
export const isModalOpen = () => holds > 0 || dlgCount() > 0;
let dlgPos = (() => { try { return JSON.parse(localStorage.getItem('mg-dlg-pos') || 'null'); } catch { return null; } })();
export const syncDlgClass = () => document.body.classList.toggle('dlg-open', dlgCount() > 0);
// pengaman: setiap interaksi menyelaraskan kembali status kunci
if (typeof document !== 'undefined') { document.addEventListener('pointerdown', syncDlgClass, true); document.addEventListener('keydown', syncDlgClass, true); }

function openModal(title, bodyEl, buttons, opts = {}) {
  return new Promise(resolve => {
    const root = document.createElement('div');
    root.className = 'modal-back' + (opts.block ? '' : ' float');
    root.style.zIndex = String(++dlgZ);
    root.innerHTML = `<div class="modal ${opts.xwide ? 'xwide' : opts.wide ? 'wide' : ''}" role="dialog">
      <div class="modal-head" title="Seret judul untuk memindah dialog"><span>${esc(title)}</span><button class="x" title="Tutup (Esc)">✕</button></div>
      <div class="modal-body"></div><div class="modal-foot"></div></div>`;
    $('.modal-body', root).appendChild(bodyEl);
    const dlg = $('.modal', root);
    const foot = $('.modal-foot', root);
    let closed = false;
    const close = (v) => { if (closed) return; closed = true; root.remove(); syncDlgClass(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.primary ? 'primary' : '');
      el.textContent = b.label;
      el.onclick = () => { if (b.onClick) { const v = b.onClick(); if (v !== undefined && v !== false) close(v); } else close(b.value ?? null); };
      foot.appendChild(el);
    });
    $('.x', root).onclick = () => close(null);
    // tombol keyboard hanya untuk dialog paling atas, dan tidak mengambil Enter dari baris perintah / input lain
    const onKey = (e) => {
      if (+root.style.zIndex !== dlgTop()) return;
      const inside = root.contains(e.target), free = e.target === document.body || e.target.tagName === 'CANVAS';
      if (e.key === 'Escape' && (inside || free || e.target.id === 'cmdIn')) { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && (inside || free) && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON' && !opts.noEnter) {
        e.stopPropagation(); e.preventDefault();
        const p = buttons.find(b => b.primary); if (p) { if (p.onClick) { const v = p.onClick(); if (v !== undefined && v !== false) close(v); } else close(p.value ?? null); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(root); syncDlgClass();
    if (!opts.block) {
      // posisi: terakhir dipakai, atau tengah agak ke atas
      const r = dlg.getBoundingClientRect();
      const place = (x, y) => { x = Math.max(4, Math.min(innerWidth - Math.min(r.width, innerWidth) - 4, x)); y = Math.max(4, Math.min(innerHeight - Math.min(r.height, innerHeight) - 4, y)); dlg.style.left = x + 'px'; dlg.style.top = y + 'px'; };
      if (dlgPos && !opts.center) place(dlgPos[0], dlgPos[1]); else place((innerWidth - r.width) / 2, Math.max(60, (innerHeight - r.height) / 2 - 60));
      keepInView(dlg);
      dlg.addEventListener('mousedown', () => { root.style.zIndex = String(++dlgZ); });
      $('.modal-head', root).addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        e.preventDefault(); const b = dlg.getBoundingClientRect(); const ox = e.clientX - b.left, oy = e.clientY - b.top;
        dlg.classList.add('dragging');
        const mv = (ev) => { const x = Math.max(-b.width + 80, Math.min(innerWidth - 80, ev.clientX - ox)), y = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)); dlg.style.left = x + 'px'; dlg.style.top = y + 'px'; dlgPos = [x, y]; };
        const up = () => { dlg.classList.remove('dragging'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); try { localStorage.setItem('mg-dlg-pos', JSON.stringify(dlgPos)); } catch { } };
        addEventListener('mousemove', mv); addEventListener('mouseup', up);
      });
    }
    const first = root.querySelector('input:not([type=checkbox]),select,textarea');
    if (first) setTimeout(() => { first.focus(); first.select?.(); }, 30);
  });
}
const dlgTop = () => Math.max(0, ...[...document.querySelectorAll('.modal-back')].map(e => +e.style.zIndex || 0));

export function message(title, html, opts = {}) {
  const body = opts.body || document.createElement('div'); if (!opts.body) body.innerHTML = html;
  const buttons = opts.buttons || [{ label: 'Tutup', primary: true, value: true }];
  return openModal(title, body, buttons, opts);
}

// fields: {key,label,type,value,options,hint,step,min,show(vals)}
export function form(title, fields, opts = {}) {
  const body = document.createElement('div'); body.className = 'form';
  const inputs = {};
  const rows = {};
  for (const f of fields) {
    const row = document.createElement('label'); row.className = 'frow ' + (f.type === 'checkbox' ? 'check' : '');
    rows[f.key] = row;
    if (f.type === 'html') { row.innerHTML = f.html; body.appendChild(row); continue; }
    let inp;
    if (f.type === 'select') {
      inp = document.createElement('select');
      (f.options || []).forEach(o => { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label; inp.appendChild(op); });
      if (f.value !== undefined) inp.value = f.value;
      if (inp.selectedIndex < 0 && inp.options.length) inp.selectedIndex = 0;   // nilai awal tidak ada di pilihan (mis. layer aktif terkunci)
    } else if (f.type === 'checklist') {
      inp = document.createElement('div'); inp.className = 'checklist';
      (f.options || []).forEach(o => {
        const l = document.createElement('label');
        l.innerHTML = `<input type="checkbox" value="${esc(o.value)}" ${(f.value || []).includes(o.value) ? 'checked' : ''}> ${esc(o.label)}`;
        inp.appendChild(l);
      });
    } else if (f.type === 'textarea') {
      inp = document.createElement('textarea'); inp.value = f.value ?? ''; inp.rows = f.rows || 4;
    } else {
      inp = document.createElement('input');
      inp.type = f.type || 'text';
      if (f.type === 'checkbox') inp.checked = !!f.value; else inp.value = f.value ?? '';
      if (f.step) inp.step = f.step; if (f.min !== undefined) inp.min = f.min; if (f.max !== undefined) inp.max = f.max;
      if (f.placeholder) inp.placeholder = f.placeholder;
    }
    inputs[f.key] = inp;
    if (f.type === 'checkbox') { row.appendChild(inp); row.append(' ' + f.label); }
    else if (f.type === 'range') {   // penggeser dengan nilai yang terlihat (pratinjau langsung)
      const s = document.createElement('span'); s.textContent = f.label; const o = document.createElement('b'); o.className = 'rngv';
      const fmtv = () => { o.textContent = f.fmt ? f.fmt(+inp.value) : inp.value; }; fmtv(); inp.addEventListener('input', fmtv);
      const w = document.createElement('div'); w.className = 'rngrow'; w.append(inp, o); row.append(s, w);
    }
    else { const s = document.createElement('span'); s.textContent = f.label; row.appendChild(s); row.appendChild(inp); }
    if (f.hint) { const h = document.createElement('small'); h.textContent = f.hint; row.appendChild(h); }
    body.appendChild(row);
  }
  const read = () => {
    const v = {};
    for (const f of fields) {
      const i = inputs[f.key]; if (!i) continue;
      if (f.type === 'checkbox') v[f.key] = i.checked;
      else if (f.type === 'number' || f.type === 'range') v[f.key] = parseFloat(String(i.value).replace(',', '.'));
      else if (f.type === 'checklist') v[f.key] = $$('input:checked', i).map(c => c.value);
      else v[f.key] = i.value;
    }
    return v;
  };
  const refresh = () => {
    const v = read();
    for (const f of fields) if (f.show) rows[f.key].style.display = f.show(v) ? '' : 'none';
    if (opts.onChange) { try { opts.onChange(v); } catch (e) { console.warn(e); } }   // pratinjau langsung di jendela
  };
  body.addEventListener('input', refresh); body.addEventListener('change', refresh);
  refresh();
  if (opts.onMount) opts.onMount(body, inputs);
  return openModal(title, body, [
    { label: opts.cancelText || 'Batal', value: null, cancel: true },
    { label: opts.okText || 'OK', primary: true, onClick: () => { const v = read(); if (opts.validate) { const err = opts.validate(v); if (err) { toast(err, 'error'); return false; } } return v; } }
  ], opts).then(v => { if (opts.onClose) { try { opts.onClose(v); } catch { } } return v || null; });
}

// ---------- menu dropdown ----------
// label menu diterjemahkan lewat t() (bahasa tampilan); data MENUS tetap berbahasa Indonesia
export function buildMenus(host, menus, run) {
  host.innerHTML = '';
  let openEl = null, subEl = null, subT = 0;
  // anak menu: position fixed karena .dropdown bisa bergulir (isinya akan terpotong bila absolute)
  const closeSub = () => { clearTimeout(subT); if (subEl) { subEl.pop.classList.remove('open'); subEl.row.classList.remove('on'); subEl.row.setAttribute('aria-expanded', 'false'); subEl = null; } };
  const openSub = (row, pop) => { clearTimeout(subT); if (subEl && subEl.row === row) return; closeSub(); subEl = { row, pop }; row.classList.add('on'); row.setAttribute('aria-expanded', 'true'); pop.classList.add('open'); pop.style.left = pop.style.top = '0px'; placeSub(); };
  const placeSub = () => {
    if (!subEl) return; const { row, pop } = subEl;
    const r = row.getBoundingClientRect(), W = pop.offsetWidth, H = pop.offsetHeight, x = r.right + 2 + W <= innerWidth - 4 ? r.right + 2 : r.left - W - 2 >= 4 ? r.left - W - 2 : Math.max(4, innerWidth - W - 4);
    pop.style.left = x + 'px'; pop.style.top = Math.max(4, Math.min(r.top - 6, innerHeight - H - 6)) + 'px';
  };
  const closeAll = () => { closeSub(); if (openEl) { openEl.classList.remove('open'); openEl = null; } };
  for (const m of menus) {
    const wrap = document.createElement('div'); wrap.className = 'menu';
    const btn = document.createElement('button'); btn.className = 'menu-btn'; btn.textContent = t(m.label);
    const dd = document.createElement('div'); dd.className = 'dropdown';
    let into = dd;   // { h, sub: 1 }: isi kelompok masuk ke anak menu
    dd.addEventListener('scroll', placeSub);
    for (const it of m.items) {
      if (it === '-') { into = dd; const hr = document.createElement('div'); hr.className = 'sep'; dd.appendChild(hr); continue; }
      if (it.h && it.sub) {
        const row = document.createElement('button'), pop = document.createElement('div'); row.className = 'dd-item dd-sub'; row.setAttribute('aria-haspopup', 'true'); row.setAttribute('aria-expanded', 'false'); pop.className = 'dd-pop';
        row.innerHTML = `<span>${esc(t(it.h))}</span><i class="dd-ar" aria-hidden="true">›</i>`;
        row.onmouseenter = () => { clearTimeout(subT); subT = setTimeout(() => openSub(row, pop), subEl ? 160 : 60); };
        row.onclick = (e) => { e.stopPropagation(); openSub(row, pop); };
        row.onkeydown = (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); openSub(row, pop); pop.querySelector('button')?.focus(); } };
        pop.onmouseenter = () => clearTimeout(subT); pop.onclick = (e) => e.stopPropagation();
        pop.onkeydown = (e) => { if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSub(); row.focus(); } };
        dd.append(row); wrap.appendChild(pop); into = pop; continue;
      }
      if (it.h) { into = dd; const h = document.createElement('div'); h.className = 'dd-head'; h.textContent = t(it.h); dd.appendChild(h); continue; }
      const b = document.createElement('button'); b.className = 'dd-item';
      b.innerHTML = `<span>${esc(t(it.label))}</span><kbd>${esc(it.key || '')}</kbd>`;
      b.onclick = () => { closeAll(); run(it.cmd); };
      if (into === dd) b.onmouseenter = () => { clearTimeout(subT); if (subEl) subT = setTimeout(closeSub, 160); };   // jeda: kursor boleh melintas miring menuju anak menu
      into.appendChild(b);
    }
    btn.onclick = (e) => { e.stopPropagation(); const was = openEl === wrap; closeAll(); if (!was) { wrap.classList.add('open'); openEl = wrap; } };
    btn.onmouseenter = () => { if (openEl && openEl !== wrap) { closeAll(); wrap.classList.add('open'); openEl = wrap; } };
    wrap.append(btn, dd); host.appendChild(wrap);
  }
  // dibangun ulang saat ganti bahasa: pendengar klik lama dilepas dulu
  if (host._closeAll) document.removeEventListener('click', host._closeAll);
  host._closeAll = closeAll; document.addEventListener('click', closeAll);
}

// panel layar penuh (mis. Data Studio) memakai penanda modal agar shortcut utama tidak aktif
export function holdModal() { holds++; let done = false; return () => { if (!done) { done = true; holds = Math.max(0, holds - 1); syncDlgClass(); } }; }

// ---------- Cari perintah (Ctrl+K) ----------
// entries: [{ label, path, key, aliases, cmd }]
let palOpen = false;
export function commandPalette(entries, run) {
  if (palOpen) return; palOpen = true;
  const release = holdModal();
  const back = document.createElement('div'); back.className = 'pal-back';
  back.innerHTML = `<div class="pal"><input class="pal-in" placeholder="${esc(t('Cari perintah… (nama, menu, atau singkatan seperti RO, BND, FOTO)'))}" spellcheck="false"><div class="pal-list"></div><div class="pal-foot">${esc(t('↑ ↓ pilih • Enter jalankan • Esc tutup'))}</div></div>`;
  document.body.appendChild(back);
  const inp = back.querySelector('.pal-in'), list = back.querySelector('.pal-list');
  let shown = [], cur = 0;
  const norm = (s) => String(s || '').toLowerCase();
  const score = (e, q) => {
    if (!q) return 1;
    const words = q.split(/\s+/).filter(Boolean); let s = 0;
    const hay = norm(e.label + ' ' + e.path), al = (e.aliases || []).map(norm);
    for (const w of words) {
      if (al.includes(w)) s += 50; else if (al.some(a => a.startsWith(w))) s += 20;
      if (hay.includes(w)) s += norm(e.label).startsWith(w) ? 15 : 8; else if (!al.some(a => a.startsWith(w))) return 0;
    }
    return s;
  };
  const render = () => {
    const q = norm(inp.value.trim());
    shown = entries.map(e => [score(e, q), e]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 60).map(x => x[1]);
    cur = Math.min(cur, Math.max(0, shown.length - 1));
    list.innerHTML = shown.length ? shown.map((e, i) => `<button class="pal-item ${i === cur ? 'on' : ''}" data-i="${i}"><span class="pl">${esc(e.label)}</span><span class="pp">${esc(e.path)}</span><span class="pa">${esc((e.aliases || []).slice(0, 3).join(' · '))}${e.key ? `${e.aliases && e.aliases.length ? ' · ' : ''}${esc(e.key)}` : ''}</span></button>`).join('') : `<div class="pal-none">${esc(t('Tidak ada perintah yang cocok'))}</div>`;
    const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const close = () => { back.remove(); release(); palOpen = false; };
  const go = (i) => { const e = shown[i]; close(); if (e) run(e.cmd); };
  inp.addEventListener('input', () => { cur = 0; render(); });
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') { e.preventDefault(); cur = Math.min(shown.length - 1, cur + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, cur - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(cur); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) go(+b.dataset.i); });
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  render(); setTimeout(() => inp.focus(), 10);
}

// ---------- menu klik kanan ----------
// items: { label, key, fn, danger } | '-' | { h: 'judul' }
let ctxEl = null, ctxOff = null;   // ctxOff: pelepas pendengar; tanpa ini satu tekanan Esc berikutnya tertelan
export function closeContextMenu() { if (ctxOff) { ctxOff(); ctxOff = null; } if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
export function contextMenu(x, y, items) {
  closeContextMenu();
  const m = document.createElement('div'); m.className = 'ctxmenu';
  for (const it of items) {
    if (it === '-') { const s = document.createElement('div'); s.className = 'sep'; m.appendChild(s); continue; }
    if (it.h) { const h = document.createElement('div'); h.className = 'dd-head'; h.textContent = it.h; m.appendChild(h); continue; }
    const b = document.createElement('button'); b.className = 'dd-item' + (it.danger ? ' danger' : '') + (it.on ? ' on' : '');
    b.innerHTML = `<span>${esc(it.label)}</span><kbd>${esc(it.key || '')}</kbd>`;
    if (it.disabled) { b.disabled = true; b.title = it.title || ''; } else b.onclick = () => { closeContextMenu(); it.fn(); };
    m.appendChild(b);
  }
  document.body.appendChild(m); ctxEl = m;
  const W = m.offsetWidth, H = m.offsetHeight;
  m.style.left = Math.max(4, Math.min(x, innerWidth - W - 6)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - H - 6)) + 'px';
  setTimeout(() => {
    if (ctxEl !== m) return; const off = (e) => { if (!m.contains(e.target)) closeContextMenu(); }, esc2 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeContextMenu(); } };
    document.addEventListener('mousedown', off, true); document.addEventListener('keydown', esc2, true); ctxOff = () => { document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', esc2, true); };
  }, 0);
}

// ---------- jendela melayang (panel alat): bisa diseret ke mana saja di jendela aplikasi & di-resize ----------
// el: elemen panel; key: nama untuk mengingat posisi & ukuran; opt.handle: selektor area seret; opt.place(): posisi awal {x,y}
const FLOAT_Z = { z: 60 };
export function floatPanel(el, key, opt = {}) {
  el.classList.add('floatwin');
  if (el.parentElement !== document.body) document.body.appendChild(el);
  let st = null; try { st = JSON.parse(localStorage.getItem('mg-float-' + key) || 'null'); } catch { }
  const save = () => { const r = el.getBoundingClientRect(); try { localStorage.setItem('mg-float-' + key, JSON.stringify({ x: r.left, y: r.top, w: el.style.width ? r.width : null, h: el.style.height ? r.height : null })); } catch { } };
  const clamp = () => { const r = el.getBoundingClientRect(); let x = r.left, y = r.top; x = Math.max(-r.width + 90, Math.min(innerWidth - 90, x)); y = Math.max(0, Math.min(innerHeight - 36, y)); el.style.left = x + 'px'; el.style.top = y + 'px'; };
  el.style.position = 'fixed'; el.style.right = 'auto'; el.style.bottom = 'auto';
  if (st && isFinite(st.x)) { el.style.left = st.x + 'px'; el.style.top = st.y + 'px'; if (st.w) el.style.width = st.w + 'px'; if (st.h) el.style.height = st.h + 'px'; }
  else { const p = opt.place ? opt.place(el) : { x: 80, y: 120 }; el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; if (p.w) el.style.width = p.w + 'px'; if (p.h) el.style.height = p.h + 'px'; }
  const fit = keepInView(el);
  requestAnimationFrame(() => { clamp(); fit(); });
  el.addEventListener('mousedown', (e) => {
    el.style.zIndex = String(++FLOAT_Z.z);
    const h = e.target.closest(opt.handle || '.sphead');
    if (!h || e.target.closest('button,input,select,textarea,label,a')) return;
    e.preventDefault(); const r = el.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
    el.classList.add('dragging');
    const mv = (ev) => { el.style.left = Math.max(-r.width + 90, Math.min(innerWidth - 90, ev.clientX - ox)) + 'px'; el.style.top = Math.max(0, Math.min(innerHeight - 36, ev.clientY - oy)) + 'px'; };
    const up = () => { el.classList.remove('dragging'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); save(); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
  // ukuran: pegangan sudut kanan-bawah (CSS resize) — simpan saat berubah
  if (typeof ResizeObserver !== 'undefined' && !el.__ro) { let t = 0; el.__ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (el.isConnected && (el.style.width || el.style.height)) save(); opt.onResize?.(); }, 120); }); el.__ro.observe(el); }
  if (!floatPanel.__win) { floatPanel.__win = true; addEventListener('resize', () => document.querySelectorAll('.floatwin').forEach(w => { const r = w.getBoundingClientRect(); w.style.left = Math.max(-r.width + 90, Math.min(innerWidth - 90, r.left)) + 'px'; w.style.top = Math.max(0, Math.min(innerHeight - 36, r.top)) + 'px'; })); }
  return el;
}
