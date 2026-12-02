// MineGeo - OVERLAY POLYGON interaktif (OV): jendela melayang yang tetap terbuka, sumber A / B bisa dari
// OBJEK TERPILIH (beberapa polygon saja) atau dari LAYER, operasi dipilih sekali klik, pratinjau langsung di peta.
import { S, emit, addLayer, addItem, getDTM, activeLayer, checkpoint, selItems, setSel, getLayer } from './state.js';
import { polygonOverlay } from './dtmops.js';
import { polyArea } from './geom.js';
import { toast, esc, fmt } from './ui.js';

const OPS = [['intersection', 'Irisan A ∩ B', 'Area yang ada di A dan B'], ['union', 'Gabungan A ∪ B', 'Area A atau B (dilebur)'], ['difference', 'A − B', 'A dikurangi B (erase)'], ['bminusa', 'B − A', 'B dikurangi A'], ['xor', 'XOR', 'Area yang hanya ada di salah satu']];
const isPoly = (it) => it.type === 'line' && it.closed && it.pts.length > 2 && !it.hidden;
const st = {
  open: false, op: 'intersection', z: 'source', dtm: '', zc: 0, name: 'Overlay', out: 'new', preview: true,
  A: { mode: 'sel', refs: [], layers: [] }, B: { mode: 'sel', refs: [], layers: [] }, res: null, err: ''
};
export const ovState = () => st;
// polygon dari sumber: objek terpilih (referensi item) atau semua polygon di layer yang dicentang
function polysOf(src) {
  if (src.mode === 'sel') return src.refs.map(r => r.item).filter(it => it && isPoly(it)).map(it => it.pts);
  return S.project.layers.filter(l => src.layers.includes(l.id)).flatMap(l => l.items.filter(isPoly).map(i => i.pts));
}
function takeSel(src) {
  const sel = selItems().filter(x => isPoly(x.item));
  src.mode = 'sel'; src.refs = sel.map(x => ({ layerId: x.layer.id, item: x.item }));
  return sel.length;
}
export function compute() {
  st.res = null; st.err = '';
  const A = polysOf(st.A), B = polysOf(st.B);
  if (!A.length) { st.err = 'A belum berisi polygon'; return null; }
  if (st.op !== 'union' && !B.length) { st.err = 'B belum berisi polygon'; return null; }
  try {
    const dtm = st.dtm ? getDTM(+st.dtm) : null;
    const op = st.op === 'bminusa' ? 'difference' : st.op;
    st.res = st.op === 'bminusa' ? polygonOverlay(B, A, op, st.z, { dtm, z: st.zc }) : polygonOverlay(A, B, op, st.z, { dtm, z: st.zc });
    if (!st.res.polys.length) st.err = 'Hasil kosong (tidak ada area yang memenuhi operasi)';
  } catch (e) { st.err = 'Gagal: ' + e.message; st.res = null; }
  return st.res;
}
const area = (P) => P.reduce((s, p) => s + Math.abs(polyArea(p)), 0);
export function openOverlayPanel() {
  st.open = true;
  // isi awal: objek terpilih → A; bila terpilih dari 2 layer: layer pertama → A, sisanya → B
  const sel = selItems().filter(x => isPoly(x.item));
  if (sel.length) {
    const ids = [...new Set(sel.map(x => x.layer.id))];
    if (ids.length >= 2) { st.A = { mode: 'sel', refs: sel.filter(x => x.layer.id === ids[0]).map(x => ({ layerId: x.layer.id, item: x.item })), layers: [] }; st.B = { mode: 'sel', refs: sel.filter(x => x.layer.id !== ids[0]).map(x => ({ layerId: x.layer.id, item: x.item })), layers: [] }; }
    else { st.A = { mode: 'sel', refs: sel.map(x => ({ layerId: x.layer.id, item: x.item })), layers: [] }; st.B = { mode: 'sel', refs: [], layers: [] }; }
  } else {
    const L = S.project.layers.filter(l => l.items.some(isPoly));
    st.A = { mode: 'layers', refs: [], layers: L[0] ? [L[0].id] : [] }; st.B = { mode: 'layers', refs: [], layers: L[1] ? [L[1].id] : [] };
  }
  if (!st.dtm && S.project.dtms[0]) st.dtm = '';
  render(); emit('ov-preview');
}
export function closeOverlayPanel() { st.open = false; st.res = null; document.getElementById('ovPanel')?.remove(); emit('ov-preview'); }
export function runOverlay() {
  const r = compute(); if (!r || !r.polys.length) { toast(st.err || 'Hasil overlay kosong', 'warn'); render(); return null; }
  let ly;
  if (st.out === 'active') { ly = activeLayer(); if (ly.locked) { toast(`Layer aktif "${ly.name}" terkunci`, 'warn'); return null; } }
  checkpoint();
  if (st.out !== 'active') ly = addLayer(st.name || 'Overlay');
  const sn0 = st.out === 'active' ? ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1 : 1;
  const made = [];
  r.polys.forEach(p => made.push(addItem(ly, { type: 'line', sn: p.hole ? sn0 + 1 : sn0, closed: true, pts: p.pts.map(q => [q[0], q[1], q[2], p.hole ? 'lubang' : st.op]) })));
  S.activeLayerId = ly.id;
  setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection');
  const n = r.polys.filter(p => !p.hole).length;
  toast(`Overlay ${OPS.find(o => o[0] === st.op)[1]}: ${n} polygon${r.polys.length > n ? ` + ${r.polys.length - n} lubang` : ''} ke layer "${ly.name}" — luas ${fmt(r.area2d, 2)} m²${r.area3d != null ? `, 3D ${fmt(r.area3d, 2)} m²` : ''}`, 'ok');
  emit('log', `OV ${st.op} → ${ly.name}: ${n} polygon, ${fmt(r.area2d, 3)} m²`);
  st.res = null; render(); emit('ov-preview');
  return { layer: ly, items: made, res: r };
}

// ---------------- jendela ----------------
let pos = (() => { try { return JSON.parse(localStorage.getItem('mg-ov-panel') || 'null'); } catch { return null; } })();
function srcHtml(key) {
  const s = st[key]; const P = polysOf(s);
  const lys = S.project.layers.map(l => ({ l, n: l.items.filter(isPoly).length })).filter(x => x.n);
  const tab = (m, l) => `<button class="chip ${s.mode === m ? 'on' : ''}" data-ov="mode" data-src="${key}" data-v="${m}">${l}</button>`;
  let body = '';
  if (s.mode === 'sel') {
    const nl = [...new Set(s.refs.map(r => getLayer(r.layerId)?.name).filter(Boolean))];
    body = `<div class="ovsel"><button class="btn" data-ov="take" data-src="${key}" title="Pilih polygon di peta (klik / kotak / Shift+klik), lalu klik ini">⤓ Ambil dari seleksi</button>${s.refs.length ? `<button class="btn" data-ov="show" data-src="${key}" title="Sorot objek ${key} di peta">Sorot</button><button class="btn" data-ov="clear" data-src="${key}">Kosongkan</button>` : ''}</div>
      <div class="ovinfo">${s.refs.length ? `${P.length} polygon dari ${esc(nl.join(', '))}` : '<span class="muted">belum ada — pilih polygon di peta lalu “Ambil dari seleksi”</span>'}</div>`;
  } else {
    body = `<div class="ovlys">${lys.map(x => `<label><input type="checkbox" data-ov="ly" data-src="${key}" value="${x.l.id}" ${s.layers.includes(x.l.id) ? 'checked' : ''}><span class="sw" style="background:${esc(x.l.color)}"></span>${esc(x.l.name)} <small class="muted">(${x.n})</small></label>`).join('') || '<span class="muted">Tidak ada layer berisi polygon tertutup</span>'}</div>
      <div class="ovinfo">${P.length} polygon</div>`;
  }
  return `<div class="ovsrc ov${key}"><div class="ovsh"><b class="ovtag">${key}</b><span class="muted">luas ${fmt(area(P), 2)} m²</span><span class="spacer"></span>${tab('sel', 'Objek terpilih')}${tab('layers', 'Layer')}</div>${body}</div>`;
}
export function render() {
  let el = document.getElementById('ovPanel');
  if (!st.open) { el?.remove(); return; }
  const host = document.getElementById('views'); if (!host) return;
  if (!el) {
    el = document.createElement('div'); el.id = 'ovPanel'; el.className = 'shapepanel ovpanel'; host.appendChild(el);
    if (pos) { el.style.left = pos[0] + 'px'; el.style.top = pos[1] + 'px'; } else { el.style.left = 'auto'; el.style.right = '14px'; el.style.top = '14px'; }
    el.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.sphead') || e.target.closest('button')) return;
      e.preventDefault(); const r = el.getBoundingClientRect(), hr = host.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => { const x = Math.max(0, Math.min(hr.width - 80, ev.clientX - hr.left - ox)), y = Math.max(0, Math.min(hr.height - 40, ev.clientY - hr.top - oy)); el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto'; pos = [x, y]; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); try { localStorage.setItem('mg-ov-panel', JSON.stringify(pos)); } catch { } };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    });
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeOverlayPanel(); });
  }
  compute();
  const r = st.res; const n = r ? r.polys.filter(p => !p.hole).length : 0;
  const res = r && r.polys.length ? `<b>${n}</b> polygon${r.polys.length > n ? ` + ${r.polys.length - n} lubang` : ''} • luas <b>${fmt(r.area2d, 2)}</b> m² (${fmt(r.area2d / 10000, 4)} ha)${r.area3d != null ? ` • 3D ${fmt(r.area3d, 2)} m²` : ''}` : `<span class="muted">${esc(st.err || '—')}</span>`;
  const dt = S.project.dtms;
  el.innerHTML = `<div class="sphead" title="Seret untuk memindah"><b>Overlay polygon</b><span class="spcmd">OV</span><button class="spx ib" data-ov="close" title="Tutup (Esc)">✕</button></div>
    <div class="ovbody">${srcHtml('A')}<div class="ovswap"><button class="btn" data-ov="swap" title="Tukar A dan B">⇅ Tukar A / B</button></div>${srcHtml('B')}
    <div class="ovlab">Operasi</div><div class="spchips ovops">${OPS.map(([v, l, t]) => `<button class="chip ${st.op === v ? 'on' : ''}" data-ov="op" data-v="${v}" title="${esc(t)}">${l}</button>`).join('')}</div>
    <div class="ovgrid"><label>Elevasi hasil<select data-ov="z"><option value="source" ${st.z === 'source' ? 'selected' : ''}>Dari string asal</option>${dt.length ? `<option value="dtm" ${st.z === 'dtm' ? 'selected' : ''}>Drape ke DTM</option>` : ''}<option value="const" ${st.z === 'const' ? 'selected' : ''}>Elevasi tetap</option></select></label>
      ${st.z === 'const' ? `<label>Z tetap (m)<input data-ov="zc" type="number" step="any" value="${st.zc}"></label>` : `<label>DTM (luas 3D)<select data-ov="dtm"><option value="">(tanpa)</option>${dt.map(d => `<option value="${d.id}" ${String(st.dtm) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>`}
      <label>Hasil ke<select data-ov="out"><option value="new" ${st.out === 'new' ? 'selected' : ''}>Layer baru</option><option value="active" ${st.out === 'active' ? 'selected' : ''}>Layer aktif (${esc(activeLayer()?.name || '-')})</option></select></label>
      ${st.out === 'new' ? `<label>Nama layer baru<input data-ov="name" value="${esc(st.name)}"></label>` : '<span></span>'}</div>
    <div class="ovres">${res}</div>
    <label class="ovchk"><input type="checkbox" data-ov="preview" ${st.preview ? 'checked' : ''}> Pratinjau di peta (A biru, B jingga, hasil hijau)</label>
    <div class="spbtns"><button class="btn" data-ov="close">Tutup</button><button class="btn primary" data-ov="run" ${r && r.polys.length ? '' : 'disabled'}>Proses overlay</button></div></div>`;
  emit('ov-preview');
}
function onClick(e) {
  const b = e.target.closest('[data-ov]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  const a = b.dataset.ov, src = b.dataset.src && st[b.dataset.src];
  if (a === 'close') return closeOverlayPanel();
  if (a === 'run') return runOverlay();
  if (a === 'swap') { [st.A, st.B] = [st.B, st.A]; return render(); }
  if (a === 'op') { st.op = b.dataset.v; return render(); }
  if (a === 'mode') { src.mode = b.dataset.v; if (src.mode === 'sel' && !src.refs.length) takeSel(src); return render(); }
  if (a === 'take') { const n = takeSel(src); if (!n) toast('Belum ada polygon (string tertutup) terpilih di peta', 'warn'); else toast(`${n} polygon → ${b.dataset.src}`, 'ok'); return render(); }
  if (a === 'clear') { src.refs = []; return render(); }
  if (a === 'show') { const L = src.refs.map(r => ({ layer: getLayer(r.layerId), item: r.item })).filter(x => x.layer && x.layer.items.includes(x.item)); setSel(L); emit('selection'); return; }
}
function onChange(e) {
  const t = e.target, a = t.dataset.ov; if (!a) return;
  if (a === 'ly') { const src = st[t.dataset.src]; const id = +t.value; src.layers = t.checked ? [...new Set([...src.layers, id])] : src.layers.filter(x => x !== id); return render(); }
  if (a === 'z' || a === 'dtm' || a === 'out') { st[a] = t.value; return render(); }
  if (a === 'preview') { st.preview = t.checked; emit('ov-preview'); return; }
}
function onInput(e) {
  const t = e.target, a = t.dataset.ov;
  if (a === 'name') st.name = t.value;
  if (a === 'zc') { st.zc = parseFloat(t.value) || 0; clearTimeout(onInput.t); onInput.t = setTimeout(render, 300); }
}
// gambar pratinjau (dipanggil dari app.js di overlay kanvas)
export function drawPreview(ctx, v) {
  if (!st.open || !st.preview) return;
  const line = (P, col, w, fill) => { const Q = P.map(p => v.project([p[0], p[1], p[2] ?? 0])); ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
  ctx.save(); ctx.setLineDash([6, 4]);
  for (const P of polysOf(st.A)) line(P, '#3b82f6', 1.6);
  for (const P of polysOf(st.B)) line(P, '#f59e0b', 1.6);
  ctx.setLineDash([]);
  if (st.res) for (const p of st.res.polys) line(p.pts, p.hole ? '#f43f5e' : '#22c55e', 2.2, p.hole ? null : 'rgba(34,197,94,.18)');
  ctx.restore();
}
