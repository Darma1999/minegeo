// Pemilih foto udara sebelum proyek dibuat: peta posisi foto (zum, geser, kotak pilihan), lokasi pemotretan, daftar foto.
// Satu elemen yang sama dipakai di halaman Proyek baru dan di layar penuh. Diperbarui di tempat supaya posisi gulir & zum peta
// tidak hilang setiap kali satu foto dipilih.
import { esc } from './ui.js';
import { NUM, PLAIN, t as tr } from './i18n.js';

const nf = (v, d = 0) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('mg-np-' + k)); localStorage.setItem('mg-np-' + k, JSON.stringify(v)); } catch { } return null; };
const MAXAREA = 12;
const hasGps = (f) => f.exif && isFinite(f.exif.lat) && isFinite(f.exif.lon) && !(f.exif.lat === 0 && f.exif.lon === 0);

// H: { np() → keadaan proyek baru, stats() → HTML ringkasan, pick(paths, on), set(paths) → hanya foto ini yang diproses }
export function createPicker(H) {
  const el = document.createElement('div'); el.id = 'npPhotos';
  let V = null, T = [], hover = '', mode = 'off', full = false, gridKey = '', nPts = 0, box = null, ro = null, idx = new Map();
  let size = ['s', 'm', 'l'].includes(LS('size')) ? LS('size') : 's', split = Math.min(0.8, Math.max(0.2, +LS('split') || 0.5));
  const q = (s) => el.querySelector(s), files = () => H.np().files;
  const areaName = (i) => tr('Area {n}', { n: i + 1 });

  function shown() {
    const n = H.np(), far = new Set(n.far || []), ar = /^area(\d+)$/.exec(n.filter), A = ar && n.areas[+ar[1]] ? new Set(n.areas[+ar[1]].names) : null;
    return n.files.filter(f => n.filter === 'on' ? f.on : n.filter === 'off' ? !f.on : n.filter === 'far' ? far.has(f.path) : n.filter === 'nogps' ? !hasGps(f) : A ? A.has(f.path) : true);
  }

  // ---------------- kerangka ----------------
  function render() {
    const n = H.np();
    if (n.scanning) { setFull(false); gridKey = ''; el.innerHTML = `<p class="muted">${esc(n.scanning)}</p>`; return; }
    if (!n.files.length) { setFull(false); gridKey = ''; el.innerHTML = ''; return; }
    if (!q('#npGrid')) {
      const hasMap = n.pts && n.pts.length;
      const mb = (m, i, l, t) => `<button class="btn sm" data-pk="mode" data-m="${m}" title="${esc(tr(t))}">${i} ${esc(tr(l))}</button>`;
      el.innerHTML = `<div class="np-head"><h3>${esc(tr('Pilih foto yang diproses'))}</h3><span class="ds-flex"></span><button class="btn" data-pk="full"></button></div><div class="np-stats"></div><div class="np-areas"></div>
        <div class="np-panes ${hasMap ? '' : 'nomap'}" style="--np-split:${split}">
          ${hasMap ? `<div class="np-left"><div class="np-tools">
              ${mb('off', '▭✕', 'Keluarkan', 'Seret kotak di peta: foto di dalamnya tidak diproses (Shift = sertakan)')}${mb('on', '▭✓', 'Sertakan', 'Seret kotak di peta: foto di dalamnya diproses (Shift = keluarkan)')}${mb('only', '▣', 'Hanya ini', 'Seret kotak di peta: hanya foto di dalamnya yang diproses, foto lain dikeluarkan')}${mb('pan', '✋', 'Geser', 'Seret untuk menggeser peta (bisa juga dengan tombol kanan / tengah tetikus)')}</div>
            <div class="np-mapw"><canvas id="npMap" class="pg-map"></canvas><div class="np-zoom"><button class="btn sm" data-pk="zin" title="${esc(tr('Perbesar (Ctrl + roda tetikus; di layar penuh cukup roda tetikus)'))}">+</button><button class="btn sm" data-pk="zout" title="${esc(tr('Perkecil (Ctrl + roda tetikus; di layar penuh cukup roda tetikus)'))}">−</button><button class="btn sm" data-pk="fit" title="${esc(tr('Tampilkan semua foto'))}">⤢</button></div><div class="np-tip" hidden></div><div class="np-hint" hidden>${esc(tr('Ctrl + roda tetikus untuk zum peta'))}</div></div></div>
          <div class="np-split" title="${esc(tr('Seret untuk mengatur lebar peta / daftar foto'))}"></div>` : ''}
          <div class="np-right"><div class="np-tools np-gt"></div><div class="ws-grid ws-${size} np-grid" id="npGrid"></div></div>
        </div>`;
      gridKey = ''; V = null;
      if (ro) ro.disconnect(); if (hasMap) { ro = new ResizeObserver(() => draw()); ro.observe(q('.np-mapw')); }
    }
    update();
  }
  function update() {
    const n = H.np(); if (!q('#npGrid')) return render();
    const on = n.files.filter(f => f.on).length, st = new Map(n.files.map(f => [f.path, f.on])), nFar = (n.far || []).length;
    q('.np-stats').innerHTML = H.stats();
    const fb = q('.np-head [data-pk="full"]'); fb.classList.toggle('primary', full); fb.textContent = full ? '✓ ' + tr('Selesai') : '⛶ ' + tr('Pilih foto di layar penuh'); fb.title = tr(full ? 'Kembali ke halaman proyek baru (Esc)' : 'Peta dan daftar foto memenuhi jendela');
    const A = n.areas || [];
    q('.np-areas').innerHTML = A.length < 2 ? '' : `<span class="small">${esc(tr('Foto berada di {n} lokasi terpisah:', { n: nf(A.length) }))}</span>` + A.slice(0, MAXAREA).map((a, i) => {
      const k = a.names.reduce((s, p) => s + (st.get(p) ? 1 : 0), 0), b = (w, l, t) => `<button class="btn sm" data-pk="${w}" data-i="${i}" title="${esc(tr(t))}">${l}</button>`;
      return `<div class="np-area ${k ? (k === a.n ? 'all' : 'some') : 'none'}"><b data-pk="azoom" data-i="${i}" title="${esc(tr('Perbesar peta ke lokasi ini'))}">${esc(areaName(i))}</b><span class="muted small">${nf(k)}/${nf(a.n)}</span>${b('aonly', esc(tr('Hanya ini')), 'Proses hanya foto di lokasi ini')}${k < a.n ? b('aon', '✓', 'Sertakan semua foto di lokasi ini') : ''}${k ? b('aoff', '✕', 'Keluarkan semua foto di lokasi ini') : ''}</div>`;
    }).join('') + (A.length > MAXAREA ? `<div class="np-area"><span class="muted small">${esc(tr('+ {n} lokasi kecil lain', { n: nf(A.length - MAXAREA) }))}</span><button class="btn sm" data-pk="arest" title="${esc(tr('Keluarkan semua foto di lokasi kecil lain'))}">✕</button></div>` : '');
    const o = (v, l) => `<option value="${v}" ${n.filter === v ? 'selected' : ''}>${esc(l)}</option>`;
    q('.np-gt').innerHTML = `<select id="npFilter">${o('all', tr('Semua foto'))}${o('on', tr('Diproses'))}${o('off', tr('Tidak diproses'))}${o('nogps', tr('Tanpa GPS'))}${nFar ? o('far', tr('Jauh dari yang lain')) : ''}${A.length > 1 ? A.slice(0, MAXAREA).map((_, i) => o('area' + i, areaName(i))).join('') : ''}</select>
      <button class="btn sm" data-a="np-all">${esc(tr('Pilih semua'))}</button><button class="btn sm" data-a="np-none">${esc(tr('Kosongkan pilihan'))}</button><button class="btn sm" data-a="np-inv">${esc(tr('Balik pilihan'))}</button>
      ${nFar ? `<button class="btn sm" data-a="np-far">${esc(tr('Keluarkan {n} foto yang jauh', { n: nFar }))}</button>` : ''}
      <button class="btn sm" data-a="np-undo" title="Ctrl+Z" ${n.undo.length ? '' : 'disabled'}>↶ ${esc(tr('Urung'))}</button><button class="btn sm" data-a="np-redo" title="Ctrl+Y" ${n.redo.length ? '' : 'disabled'}>↷ ${esc(tr('Ulangi'))}</button>
      <select data-pk="size" title="${esc(tr('Ukuran gambar'))}">${[['s', 'Kecil'], ['m', 'Sedang'], ['l', 'Besar']].map(([v, l]) => `<option value="${v}" ${v === size ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select>
      <span class="muted small">${esc(tr('{a} diproses · {b} tidak — klik foto untuk mengubah, Shift + klik untuk rentang', { a: nf(on), b: nf(n.files.length - on) }))}</span>`;
    // daftar foto: hanya dibangun ulang bila isinya berubah; selain itu cukup tanda ✓ / ✕ (posisi gulir tetap)
    const L = shown(), g = q('#npGrid'), key = L.map(f => f.path).join('\n');
    if (key !== gridKey || !g.firstChild) {
      const y = g.scrollTop; gridKey = key; idx = new Map(n.files.map((f, i) => [f, i]));
      g.innerHTML = L.map(f => `<div class="ws-tile ${f.on ? '' : 'off'}" data-np="${idx.get(f)}" title="${esc(f.path)}" data-noi18n><div class="ws-thumb">${f.thumb ? `<img src="${f.thumb}" alt="" loading="lazy">` : ''}<span class="np-ck">${f.on ? '✓' : '✕'}</span></div><div class="ws-tname">${esc(f.name)}</div></div>`).join('') || `<p class="muted small">${esc(tr('Tidak ada foto untuk saringan ini.'))}</p>`;
      g.scrollTop = y;
    } else for (const t of g.children) { const f = n.files[+t.dataset.np]; if (f && t.classList.contains('off') === !!f.on) { t.classList.toggle('off', !f.on); t.querySelector('.np-ck').textContent = f.on ? '✓' : '✕'; } }
    for (const b of el.querySelectorAll('[data-pk="mode"]')) b.classList.toggle('primary', b.dataset.m === mode);
    draw();
  }

  // ---------------- peta ----------------
  function extent(B, w, h) {
    const P = H.np().pts, b = B || P.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, s: Math.min((w - 40) / Math.max(20, b[2] - b[0]), (h - 48) / Math.max(20, b[3] - b[1])), auto: !B };
  }
  function draw() {
    const cv = q('#npMap'), n = H.np(); if (!cv || !n || !n.pts || !n.pts.length) return;
    const r = cv.getBoundingClientRect(); if (r.width < 20 || r.height < 20) return;
    const dpr = devicePixelRatio || 1, w = r.width, h = r.height;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); if (V && V.auto) V = null; }
    if (!V || nPts !== n.pts.length) V = extent(null, w, h); nPts = n.pts.length;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const on = new Map(n.files.map(f => [f.path, f.on])), X = (x) => w / 2 + (x - V.cx) * V.s, Y = (y) => h / 2 - (y - V.cy) * V.s;
    T = n.pts.map(p => [X(p[0]), Y(p[1]), p[2]]);
    const A = n.areas || [], where = new Map(); A.forEach((a, i) => a.names.forEach(p => where.set(p, i)));
    // jalur terbang: hanya di dalam satu lokasi (tidak ada garis panjang antar-lokasi)
    c.strokeStyle = 'rgba(45,212,191,.28)'; c.lineWidth = 1; c.beginPath();
    T.forEach((p, i) => { if (i && where.get(p[2]) === where.get(T[i - 1][2])) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.stroke();
    const rad = Math.max(2.6, Math.min(7, V.s * 6));
    for (const [x, y, id] of T) { if (x < -9 || y < -9 || x > w + 9 || y > h + 9) continue; c.fillStyle = on.get(id) ? '#2dd4bf' : '#ef4444'; c.beginPath(); c.arc(x, y, on.get(id) ? rad : rad * 0.8, 0, 7); c.fill(); }
    c.font = '600 12px Segoe UI, sans-serif'; c.textAlign = 'center';
    if (A.length > 1) A.slice(0, MAXAREA).forEach((a, i) => { const x = X((a.box[0] + a.box[2]) / 2), y = Math.max(14, Y(a.box[3]) - 10); c.lineWidth = 3; c.strokeStyle = '#070b14'; c.strokeText(areaName(i), x, y); c.fillStyle = '#fbbf24'; c.fillText(areaName(i), x, y); });
    const hv = hover && T.find(p => p[2] === hover);
    if (hv) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(hv[0], hv[1], rad + 4, 0, 7); c.stroke(); }
    if (box) { c.strokeStyle = '#f59e0b'; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); c.setLineDash([]); }
    // skala + ukuran seluruh lokasi
    let L = 1; for (const k of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]) if (k * V.s <= 140) L = k;
    c.strokeStyle = '#cbd5e1'; c.lineWidth = 2; c.beginPath(); c.moveTo(10, h - 14); c.lineTo(10, h - 10); c.lineTo(10 + L * V.s, h - 10); c.lineTo(10 + L * V.s, h - 14); c.stroke();
    c.font = '11px Segoe UI, sans-serif'; c.textAlign = 'left'; c.fillStyle = '#cbd5e1'; c.fillText(L >= 1000 ? nf(L / 1000) + ' km' : nf(L) + ' m', 14, h - 17);
    const e = n.pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    c.textAlign = 'right'; c.fillStyle = '#8a9bb8'; c.fillText(`${nf(e[2] - e[0], 0)} m × ${nf(e[3] - e[1], 0)} m`, w - 8, h - 8);
  }
  function zoom(k, x, y) {
    const cv = q('#npMap'); if (!cv || !V) return; const r = cv.getBoundingClientRect(); if (x === undefined) { x = r.width / 2; y = r.height / 2; }
    const wx = V.cx + (x - r.width / 2) / V.s, wy = V.cy - (y - r.height / 2) / V.s, s = Math.min(50, Math.max(1e-4, V.s * k));
    V = { s, cx: wx - (x - r.width / 2) / s, cy: wy + (y - r.height / 2) / s }; draw();
  }
  function zoomTo(B) { const r = q('#npMap').getBoundingClientRect(); V = extent(B, r.width, r.height); draw(); }
  // di halaman biasa roda tetikus tetap menggulir halaman (peta besar tidak boleh menahan gulir); zum peta = Ctrl + roda
  let hintT = 0;
  function hint() { const h = q('.np-hint'); if (!h) return; h.hidden = false; clearTimeout(hintT); hintT = setTimeout(() => { h.hidden = true; }, 1400); }
  const hit = (x, y) => { let b = null, bd = 10; for (const p of T) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; b = p; } } return b; };
  function boxPick(paths, m) {
    if (!paths.length) return;
    if (m === 'only') H.set(paths); else H.pick(paths, m === 'on');
  }
  function tip(p, x, y) {
    const t = q('.np-tip'); if (!t) return; if (!p) { t.hidden = true; return; }
    const f = files().find(k => k.path === p[2]); if (!f) return;
    if (t.dataset.p !== p[2]) { t.dataset.p = p[2]; t.innerHTML = `${f.thumb ? `<img src="${f.thumb}" alt="">` : ''}<div data-noi18n>${esc(f.name)}</div>`; }
    t.hidden = false; const w = q('.np-mapw').getBoundingClientRect(), b = t.getBoundingClientRect();
    t.style.left = Math.max(4, x + 14 + b.width > w.width ? x - 14 - b.width : x + 14) + 'px'; t.style.top = Math.max(4, Math.min(w.height - b.height - 4, y - b.height / 2)) + 'px';
  }
  el.addEventListener('pointerdown', (e) => {
    const sp = e.target.closest('.np-split');
    if (sp) {
      e.preventDefault(); const r = q('.np-panes').getBoundingClientRect();
      const mv = (ev) => { split = Math.min(0.8, Math.max(0.2, (ev.clientX - r.left) / r.width)); q('.np-panes').style.setProperty('--np-split', split); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); LS('split', split); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); return;
    }
    if (e.target.id !== 'npMap' || !V) return; e.preventDefault();
    const cv = e.target, at = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }, [x0, y0] = at(e), v0 = { ...V }, pan = e.button || mode === 'pan'; tip(null);
    const bx = (x, y) => [Math.min(x0, x), Math.min(y0, y), Math.max(x0, x), Math.max(y0, y)];
    const mv = (ev) => { const [x, y] = at(ev); if (pan) { if (Math.hypot(x - x0, y - y0) > 3) V = { s: v0.s, cx: v0.cx - (x - x0) / v0.s, cy: v0.cy + (y - y0) / v0.s }; } else box = bx(x, y); draw(); };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); box = null;
      const [x, y] = at(ev);
      if (Math.hypot(x - x0, y - y0) < 4) { const b = !e.button && hit(x, y); if (b) { H.pick([b[2]], null); reveal(b[2]); } else draw(); return; }
      if (pan) return;
      const a = bx(x, y), m = ev.shiftKey ? (mode === 'on' ? 'off' : 'on') : mode; draw();
      boxPick(T.filter(p => p[0] >= a[0] && p[0] <= a[2] && p[1] >= a[1] && p[1] <= a[3]).map(p => p[2]), m);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  el.addEventListener('contextmenu', (e) => { if (e.target.id === 'npMap') e.preventDefault(); });
  el.addEventListener('wheel', (e) => { if (e.target.id !== 'npMap') return; if (!full && !e.ctrlKey && !e.metaKey) { hint(); return; } e.preventDefault(); const r = e.target.getBoundingClientRect(); zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.5, Math.abs(e.deltaY) / 400)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  el.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    if (e.target.id === 'npMap') { const r = e.target.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = hit(x, y), h = p ? p[2] : ''; tip(p, x, y); if (h !== hover) { hover = h; draw(); } return; }
    const t = e.target.closest && e.target.closest('[data-np]'), f = t && files()[+t.dataset.np], h = f ? f.path : ''; tip(null); if (h !== hover) { hover = h; draw(); }
  });
  el.addEventListener('pointerleave', () => { tip(null); if (hover) { hover = ''; draw(); } });
  const reveal = (path) => { const i = files().findIndex(f => f.path === path), t = q(`#npGrid [data-np="${i}"]`), g = q('#npGrid'); if (t && g) g.scrollTop = t.offsetTop - g.offsetTop - g.clientHeight / 2 + t.offsetHeight / 2; };

  // ---------------- tombol ----------------
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pk]'); if (!b || b.tagName === 'SELECT') return; e.preventDefault(); e.stopPropagation();
    const n = H.np(), a = n.areas && n.areas[+b.dataset.i];
    switch (b.dataset.pk) {
      case 'mode': mode = b.dataset.m; return update();
      case 'zin': return zoom(1.5);
      case 'zout': return zoom(1 / 1.5);
      case 'fit': return zoomTo(null);
      case 'full': return setFull(!full);
      case 'azoom': return a && zoomTo(a.box);
      case 'aonly': return a && H.set(a.names);
      case 'aon': return a && H.pick(a.names, true);
      case 'aoff': return a && H.pick(a.names, false);
      case 'arest': return H.pick(n.areas.slice(MAXAREA).flatMap(x => x.names), false);
    }
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.pk !== 'size') return; e.stopPropagation(); size = e.target.value; LS('size', size); const g = q('#npGrid'); g.className = `ws-grid ws-${size} np-grid`; });
  function setFull(v) { if (full === !!v) return; full = !!v; el.classList.toggle('np-full', full); if (V) V.auto = true; if (q('#npGrid')) update(); }
  const key = (e) => { if (e.key === 'Escape' && full && !document.querySelector('.modal-back')) { e.preventDefault(); setFull(false); } };
  document.addEventListener('keydown', key);
  return {
    el, render, update, shown, draw, setFull, isFull: () => full,
    // elemen dilepas & dipasang lagi saat halaman digambar ulang: posisi gulir daftar foto dikembalikan
    scroll: () => (q('#npGrid') || {}).scrollTop || 0,
    attach(place, y) { place.replaceWith(el); render(); const g = q('#npGrid'); if (g) g.scrollTop = y || 0; },
    reset() { V = null; gridKey = ''; el.innerHTML = ''; hover = ''; },
    close() { document.removeEventListener('keydown', key); if (ro) ro.disconnect(); el.remove(); }
  };
}
