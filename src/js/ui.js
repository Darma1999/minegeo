// MineGeo - komponen UI: modal/form, toast, menu
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v, d = 3) => (v == null || !isFinite(v)) ? '-' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

let toastTimer = null;
export function toast(msg, kind = 'info') {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, kind === 'error' ? 5000 : 2600);
}

// ---------- modal ----------
let modalOpen = 0;
export const isModalOpen = () => modalOpen > 0;

function openModal(title, bodyEl, buttons, opts = {}) {
  return new Promise(resolve => {
    modalOpen++;
    const root = document.createElement('div');
    root.className = 'modal-back';
    root.innerHTML = `<div class="modal ${opts.xwide ? 'xwide' : opts.wide ? 'wide' : ''}" role="dialog">
      <div class="modal-head"><span>${esc(title)}</span><button class="x" title="Tutup">✕</button></div>
      <div class="modal-body"></div><div class="modal-foot"></div></div>`;
    $('.modal-body', root).appendChild(bodyEl);
    const foot = $('.modal-foot', root);
    const close = (v) => { root.remove(); modalOpen--; document.removeEventListener('keydown', onKey, true); resolve(v); };
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.primary ? 'primary' : '');
      el.textContent = b.label;
      el.onclick = () => { if (b.onClick) { const v = b.onClick(); if (v !== undefined && v !== false) close(v); } else close(b.value ?? null); };
      foot.appendChild(el);
    });
    $('.x', root).onclick = () => close(null);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && !opts.noEnter) {
        e.stopPropagation(); e.preventDefault();
        const p = buttons.find(b => b.primary); if (p) { if (p.onClick) { const v = p.onClick(); if (v !== undefined && v !== false) close(v); } else close(p.value ?? null); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    const first = root.querySelector('input:not([type=checkbox]),select,textarea');
    if (first) setTimeout(() => { first.focus(); first.select?.(); }, 30);
  });
}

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
      if (f.step) inp.step = f.step; if (f.min !== undefined) inp.min = f.min;
      if (f.placeholder) inp.placeholder = f.placeholder;
    }
    inputs[f.key] = inp;
    if (f.type === 'checkbox') { row.appendChild(inp); row.append(' ' + f.label); }
    else { const s = document.createElement('span'); s.textContent = f.label; row.appendChild(s); row.appendChild(inp); }
    if (f.hint) { const h = document.createElement('small'); h.textContent = f.hint; row.appendChild(h); }
    body.appendChild(row);
  }
  const read = () => {
    const v = {};
    for (const f of fields) {
      const i = inputs[f.key]; if (!i) continue;
      if (f.type === 'checkbox') v[f.key] = i.checked;
      else if (f.type === 'number') v[f.key] = parseFloat(String(i.value).replace(',', '.'));
      else if (f.type === 'checklist') v[f.key] = $$('input:checked', i).map(c => c.value);
      else v[f.key] = i.value;
    }
    return v;
  };
  const refresh = () => {
    const v = read();
    for (const f of fields) if (f.show) rows[f.key].style.display = f.show(v) ? '' : 'none';
  };
  body.addEventListener('input', refresh); body.addEventListener('change', refresh);
  refresh();
  if (opts.onMount) opts.onMount(body, inputs);
  return openModal(title, body, [
    { label: 'Batal', value: null, onClick: () => null },
    { label: opts.okText || 'OK', primary: true, onClick: () => { const v = read(); if (opts.validate) { const err = opts.validate(v); if (err) { toast(err, 'error'); return false; } } return v; } }
  ].map(b => b.label === 'Batal' ? { ...b, onClick: undefined, value: null } : b), opts).then(v => v || null);
}

// ---------- menu dropdown ----------
export function buildMenus(host, menus, run) {
  host.innerHTML = '';
  let openEl = null;
  const closeAll = () => { if (openEl) { openEl.classList.remove('open'); openEl = null; } };
  for (const m of menus) {
    const wrap = document.createElement('div'); wrap.className = 'menu';
    const btn = document.createElement('button'); btn.className = 'menu-btn'; btn.textContent = m.label;
    const dd = document.createElement('div'); dd.className = 'dropdown';
    for (const it of m.items) {
      if (it === '-') { const hr = document.createElement('div'); hr.className = 'sep'; dd.appendChild(hr); continue; }
      const b = document.createElement('button'); b.className = 'dd-item';
      b.innerHTML = `<span>${esc(it.label)}</span><kbd>${esc(it.key || '')}</kbd>`;
      b.onclick = () => { closeAll(); run(it.cmd); };
      dd.appendChild(b);
    }
    btn.onclick = (e) => { e.stopPropagation(); const was = openEl === wrap; closeAll(); if (!was) { wrap.classList.add('open'); openEl = wrap; } };
    btn.onmouseenter = () => { if (openEl && openEl !== wrap) { closeAll(); wrap.classList.add('open'); openEl = wrap; } };
    wrap.append(btn, dd); host.appendChild(wrap);
  }
  document.addEventListener('click', closeAll);
}

// panel layar penuh (mis. Data Studio) memakai penanda modal agar shortcut utama tidak aktif
export function holdModal() { modalOpen++; let done = false; return () => { if (!done) { done = true; modalOpen--; } }; }
