// MineGeo - OVERLAY VEKTOR ala QGIS (OV): jendela melayang, pilih algoritma (Intersection / Union / Clip /
// Difference / Symmetrical Difference), layer INPUT dan layer OVERLAY masing-masing bisa "hanya objek terpilih".
// Hasil per fitur dengan atribut (seperti QGIS) + pratinjau langsung di peta.
import { S, emit, addLayer, addItem, getDTM, activeLayer, checkpoint, selItems, setSel, getLayer } from './state.js';
import { overlay, ALGS, kindOf } from './gisoverlay.js';
import { toast, esc, fmt, floatPanel } from './ui.js';
import { getLang } from './i18n.js';

const st = {
  open: false, alg: 'intersection', z: 'source', dtm: '', zc: 0, name: '', out: 'new', preview: true,
  A: { layer: null, sel: false }, B: { layer: null, sel: false }, res: null, err: ''
};
export const ovState = () => st;
const usable = (it) => !it.hidden && it.pts && it.pts.length;
const fieldsOf = (ly) => (ly?.fields || []).map(f => ({ ...f }));
// fitur sumber: semua objek layer, atau hanya yang terpilih di layer tsb
export function featsOf(src) {
  const ly = getLayer(src.layer); if (!ly) return [];
  if (src.sel) { const set = new Set(selItems().filter(x => x.layer === ly).map(x => x.item)); return ly.items.filter(it => set.has(it) && usable(it)).map(it => ({ it, layer: ly })); }
  return ly.items.filter(usable).map(it => ({ it, layer: ly }));
}
const selCount = (lyId) => selItems().filter(x => x.layer.id === lyId).length;
const needPolyIn = () => st.alg !== 'clip' && st.alg !== 'difference';
export function compute() {
  st.res = null; st.err = '';
  const A = featsOf(st.A), B = featsOf(st.B);
  const pa = A.filter(f => kindOf(f.it) === 'poly').length, pb = B.filter(f => kindOf(f.it) === 'poly').length;
  if (!A.length) { st.err = st.A.sel ? 'Tidak ada objek terpilih di layer input' : 'Layer input kosong'; return null; }
  if (!pb) { st.err = st.B.sel ? 'Tidak ada polygon terpilih di layer overlay' : 'Layer overlay tidak berisi polygon (string tertutup)'; return null; }
  if (needPolyIn() && !pa) { st.err = `${ALGS[st.alg].name} memerlukan polygon pada layer input`; return null; }
  try {
    const dtm = st.dtm ? getDTM(+st.dtm) : null;
    st.res = overlay(st.alg, A, B, fieldsOf(getLayer(st.A.layer)), fieldsOf(getLayer(st.B.layer)), { zmode: st.z, dtm, z: st.zc });
    if (!st.res.feats.length) st.err = 'Hasil kosong (tidak ada bagian yang memenuhi operasi)';
  } catch (e) { st.err = 'Gagal: ' + e.message; st.res = null; }
  return st.res;
}
function defaults() {
  const L = S.project.layers.filter(l => l.items.some(it => usable(it)));
  const P = L.filter(l => l.items.some(it => kindOf(it) === 'poly'));
  const sel = selItems(); const sl = [...new Set(sel.map(x => x.layer.id))];
  if (sl.length >= 2) { st.A = { layer: sl[0], sel: true }; st.B = { layer: sl[1], sel: true }; }
  else if (sl.length === 1) { const other = P.find(l => l.id !== sl[0]); st.A = { layer: sl[0], sel: true }; st.B = { layer: other ? other.id : sl[0], sel: !other }; }
  else {
    // input = layer aktif (bila cocok untuk algoritma), overlay = layer polygon lain
    const act = activeLayer();
    const a = (act && (needPolyIn() ? P : L).includes(act)) ? act : (needPolyIn() ? P[0] : L[0]) || L[0];
    const b = P.find(l => l !== a) || P[0];
    st.A = { layer: a?.id ?? null, sel: false }; st.B = { layer: b?.id ?? null, sel: false };
  }
}
export function openOverlayPanel(alg) {
  st.open = true; if (alg && ALGS[alg]) st.alg = alg;
  if (!getLayer(st.A.layer) || !getLayer(st.B.layer) || selItems().length) defaults();
  render(); emit('ov-preview');
}
export function closeOverlayPanel() { st.open = false; st.res = null; document.getElementById('ovPanel')?.remove(); emit('ov-preview'); }
export function runOverlay() {
  const r = compute(); if (!r || !r.feats.length) { toast(st.err || 'Hasil overlay kosong', 'warn'); render(); return null; }
  let ly;
  if (st.out === 'active') { ly = activeLayer(); if (!ly || ly.locked) { toast(`Layer aktif "${ly?.name}" terkunci`, 'warn'); return null; } }
  checkpoint();
  const A = getLayer(st.A.layer), B = getLayer(st.B.layer);
  if (st.out !== 'active') { ly = addLayer(st.name || `${ALGS[st.alg].name} ${A?.name || ''}${['intersection', 'union', 'symdifference'].includes(st.alg) && B ? ' × ' + B.name : ''}`.trim()); ly.fields = r.fields.map(f => ({ ...f })); }
  else { ly.fields = ly.fields || []; const have = new Set(ly.fields.map(f => f.name.toUpperCase())); for (const f of r.fields) if (!have.has(f.name.toUpperCase())) { ly.fields.push({ ...f }); have.add(f.name.toUpperCase()); } }
  let sn = ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0);
  const made = []; const dsc = st.alg;
  for (const f of r.feats) {
    if (!(f.kind === 'poly' && f.hole)) sn++;
    const attr = Object.fromEntries(ly.fields.map(x => [x.name, f.attr[x.name] ?? null]));
    const pts = f.pts.map(q => [q[0], q[1], q[2] ?? 0, f.hole ? 'lubang' : (q[3] || dsc)]);
    const it = f.kind === 'point' ? { type: 'points', sn, pts, attr } : { type: 'line', sn, closed: f.kind === 'poly', pts, attr };
    made.push(addItem(ly, it));
  }
  S.activeLayerId = ly.id;
  setSel(made.map(item => ({ layer: ly, item })));
  emit('changed'); emit('selection');
  const np = r.feats.filter(f => f.kind === 'poly' && !f.hole).length, nl = r.feats.filter(f => f.kind === 'line').length, nt = r.feats.filter(f => f.kind === 'point').length;
  toast(`${ALGS[st.alg].name}: ${[np && np + ' polygon', nl && nl + ' garis', nt && nt + ' grup titik'].filter(Boolean).join(', ')} → layer "${ly.name}" (${ly.fields.length} kolom)${np ? ` — luas ${fmt(r.area, 2)} m²` : ''}`, 'ok');
  emit('log', `OV ${st.alg} → ${ly.name}: ${r.feats.length} fitur, ${fmt(r.area, 3)} m²`);
  st.res = null; render(); emit('ov-preview');
  return { layer: ly, items: made, res: r };
}

// ---------------- jendela ----------------
function lyOpts(cur, polyOnly) {
  return S.project.layers.map(l => {
    const n = l.items.filter(usable).length, np = l.items.filter(it => usable(it) && kindOf(it) === 'poly').length;
    if (!n || (polyOnly && !np)) return '';
    return `<option value="${l.id}" ${l.id === cur ? 'selected' : ''}>${esc(l.name)} (${np} polygon${n > np ? `, ${n - np} lain` : ''})</option>`;
  }).join('');
}
function srcHtml(key, title, hint, polyOnly) {
  const s = st[key]; const n = s.layer != null ? selCount(s.layer) : 0; const F = featsOf(s);
  const ly = getLayer(s.layer);
  return `<div class="ovsrc ov${key}"><div class="ovsh"><b class="ovtag">${key === 'A' ? '▣' : '◩'}</b><b>${title}</b><span class="muted">${esc(hint)}</span></div>
    <select data-ov="layer" data-src="${key}" class="ovlysel">${lyOpts(s.layer, polyOnly) || '<option value="">(tidak ada layer)</option>'}</select>
    <div class="ovsel"><label class="ovchk"><input type="checkbox" data-ov="sel" data-src="${key}" ${s.sel ? 'checked' : ''}> Hanya objek terpilih <small class="muted">(${n} terpilih)</small></label>${s.sel ? `<button class="btn" data-ov="show" data-src="${key}" title="Sorot objek yang dipakai">Sorot</button>` : ''}</div>
    <div class="ovinfo">${F.length} fitur dipakai${ly?.fields?.length ? ` • ${ly.fields.length} kolom atribut` : ' • tanpa atribut'}</div></div>`;
}
export function render() {
  let el = document.getElementById('ovPanel');
  if (!st.open) { el?.remove(); return; }
  const host = document.getElementById('views'); if (!host) return;
  if (!el) {
    el = document.createElement('div'); el.id = 'ovPanel'; el.className = 'shapepanel ovpanel';
    floatPanel(el, 'overlay', { handle: '.sphead', place: () => { const r = host.getBoundingClientRect(); return { x: r.right - 440, y: r.top + 14 }; } });
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closeOverlayPanel(); });
  }
  const sc = el.querySelector('.ovbody')?.scrollTop || 0;
  compute();
  const r = st.res, a = ALGS[st.alg];
  let res = `<span class="muted">${esc(st.err || '—')}</span>`;
  if (r && r.feats.length) {
    const np = r.feats.filter(f => f.kind === 'poly' && !f.hole).length, nh = r.feats.filter(f => f.hole).length, nl = r.feats.filter(f => f.kind === 'line').length, nt = r.feats.filter(f => f.kind === 'point').length;
    res = [np && `<b>${np}</b> polygon${nh ? ` + ${nh} lubang` : ''} • luas <b>${fmt(r.area, 2)}</b> m² (${fmt(r.area / 10000, 4)} ha)`, nl && `<b>${nl}</b> garis`, nt && `<b>${r.feats.filter(f => f.kind === 'point').reduce((s, f) => s + f.pts.length, 0)}</b> titik`].filter(Boolean).join(' • ') + `<br><span class="muted">Kolom hasil: ${r.fields.length ? esc(r.fields.map(f => f.name).join(', ')) : '(tidak ada)'}</span>`;
    if (r.skipped.line || r.skipped.point) res += `<br><span class="muted">${r.skipped.line + r.skipped.point} fitur garis/titik input dilewati (${a.name} hanya untuk polygon)</span>`;
  }
  const dt = S.project.dtms;
  const ovTitle = st.alg === 'clip' ? 'Layer pemotong (overlay)' : st.alg === 'difference' ? 'Layer penghapus (overlay)' : 'Layer overlay';
  el.innerHTML = `<div class="sphead" title="Seret untuk memindah (bisa keluar jendela peta), tarik sudut kanan-bawah untuk ubah ukuran"><b>Overlay vektor</b><span class="spcmd">OV</span><button class="spx ib" data-ov="close" title="Tutup (Esc)">✕</button></div>
    <div class="ovbody">
    <div class="ovlab">Algoritma</div><div class="spchips ovops">${Object.entries(ALGS).map(([k, v]) => `<button class="chip ${st.alg === k ? 'on' : ''}" data-ov="alg" data-v="${k}" title="${esc(v.desc)}">${v.name}</button>`).join('')}</div>
    <div class="ovdesc"><b>${a.name}</b>${getLang() === 'id' ? ` <span class="muted">(${a.id})</span>` : ''} — ${esc(a.desc)} <span class="muted">Input: ${a.kinds}.</span></div>
    ${srcHtml('A', 'Layer input', needPolyIn() ? 'polygon' : 'titik / garis / polygon', needPolyIn())}
    <div class="ovswap"><button class="btn" data-ov="swap" title="Tukar input dan overlay">⇅ Tukar</button></div>
    ${srcHtml('B', ovTitle, 'polygon', true)}
    <div class="ovgrid"><label>Elevasi hasil<select data-ov="z"><option value="source" ${st.z === 'source' ? 'selected' : ''}>Dari string asal</option>${dt.length ? `<option value="dtm" ${st.z === 'dtm' ? 'selected' : ''}>Drape ke DTM</option>` : ''}<option value="const" ${st.z === 'const' ? 'selected' : ''}>Elevasi tetap</option></select></label>
      ${st.z === 'const' ? `<label>Z tetap (m)<input data-ov="zc" type="number" step="any" value="${st.zc}"></label>` : st.z === 'dtm' ? `<label>DTM<select data-ov="dtm"><option value="">(pilih)</option>${dt.map(d => `<option value="${d.id}" ${String(st.dtm) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : '<span></span>'}
      <label>Hasil ke<select data-ov="out"><option value="new" ${st.out === 'new' ? 'selected' : ''}>Layer baru</option><option value="active" ${st.out === 'active' ? 'selected' : ''}>Layer aktif (${esc(activeLayer()?.name || '-')})</option></select></label>
      ${st.out === 'new' ? `<label>Nama layer baru<input data-ov="name" value="${esc(st.name)}" placeholder="otomatis"></label>` : '<span></span>'}</div>
    <div class="ovres">${res}</div>
    <label class="ovchk"><input type="checkbox" data-ov="preview" ${st.preview ? 'checked' : ''}> Pratinjau di peta (input biru, overlay jingga, hasil hijau)</label>
    <div class="spbtns"><button class="btn" data-ov="close">Tutup</button><button class="btn primary" data-ov="run" ${r && r.feats.length ? '' : 'disabled'}>Jalankan ${a.name}</button></div></div>`;
  const b = el.querySelector('.ovbody'); if (b) b.scrollTop = sc;
  emit('ov-preview');
}
function onClick(e) {
  const b = e.target.closest('[data-ov]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  const a = b.dataset.ov, src = b.dataset.src && st[b.dataset.src];
  if (a === 'close') return closeOverlayPanel();
  if (a === 'run') return runOverlay();
  if (a === 'swap') { [st.A, st.B] = [st.B, st.A]; return render(); }
  if (a === 'alg') { st.alg = b.dataset.v; return render(); }
  if (a === 'show') { setSel(featsOf(src).map(f => ({ layer: f.layer, item: f.it }))); emit('selection'); return; }
}
function onChange(e) {
  const t = e.target, a = t.dataset.ov; if (!a) return;
  if (a === 'layer') { st[t.dataset.src].layer = t.value === '' ? null : +t.value; return render(); }
  if (a === 'sel') { st[t.dataset.src].sel = t.checked; return render(); }
  if (a === 'z' || a === 'dtm' || a === 'out') { st[a] = t.value; if (a === 'z' && t.value === 'dtm' && !st.dtm && S.project.dtms[0]) st.dtm = String(S.project.dtms[0].id); return render(); }
  if (a === 'preview') { st.preview = t.checked; emit('ov-preview'); return; }
}
function onInput(e) {
  const t = e.target, a = t.dataset.ov;
  if (a === 'name') st.name = t.value;
  if (a === 'zc') { st.zc = parseFloat(t.value) || 0; clearTimeout(onInput.t); onInput.t = setTimeout(render, 300); }
}
// seleksi berubah → angka "terpilih" & hasil ikut diperbarui
export function onSelection() { if (st.open && (st.A.sel || st.B.sel || document.getElementById('ovPanel'))) render(); }
// gambar pratinjau (dipanggil dari app.js di overlay kanvas)
export function drawPreview(ctx, v) {
  if (!st.open || !st.preview) return;
  const draw = (P, closed, col, w, fill) => { const Q = P.map(p => v.project([p[0], p[1], p[2] ?? 0])); ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (closed) ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
  const dots = (P, col) => { ctx.fillStyle = col; for (const p of P) { const q = v.project([p[0], p[1], p[2] ?? 0]); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, 7); ctx.fill(); } };
  ctx.save(); ctx.setLineDash([6, 4]);
  for (const f of featsOf(st.A)) { const k = kindOf(f.it); k === 'point' ? dots(f.it.pts, '#3b82f6') : draw(f.it.pts, k === 'poly', '#3b82f6', 1.6); }
  for (const f of featsOf(st.B)) if (kindOf(f.it) === 'poly') draw(f.it.pts, true, '#f59e0b', 1.6);
  ctx.setLineDash([]);
  if (st.res) for (const f of st.res.feats) {
    if (f.kind === 'point') dots(f.pts, '#22c55e');
    else draw(f.pts, f.kind === 'poly', f.hole ? '#f43f5e' : '#22c55e', 2.4, f.kind === 'poly' && !f.hole ? 'rgba(34,197,94,.18)' : null);
  }
  ctx.restore();
}
