// MineGeo - dialog EDIT CITRA / RASTER: potong (kotak / poligon / tampilan / koordinat), warna, transparansi, resolusi &
// luruskan ke utara, gabung (mosaik), simpan sebagai citra baru + ekspor GeoTIFF / PNG / JPEG (+ world file, .prj).
// Citra asli tidak diubah: hasil selalu citra baru.
import { S, emit, selItems, imagesTop } from './state.js';
import { message, toast, esc, fmt } from './ui.js';
import * as IMG from './imagery.js';
import * as RX from './rasteredit.js';
import * as T from './tools.js';
import { trS, NUM, PLAIN } from './i18n.js';

const api = typeof window !== 'undefined' ? window.mg || null : null;
const ST = { ids: [], area: 'all', box: null, invert: false, adj: { brightness: 0, contrast: 0, gamma: 1, saturation: 0, gray: false, invert: false },
  alpha: { on: false, color: '#000000', tol: 12, edge: true }, ps: '', north: false, method: 'bilinear', name: '', add: true, hideSrc: true, fmt: 'tif', jq: 90, prj: true };
let VIEW = null;

const fPs = (v) => fmt(v, v < 0.1 ? 4 : v < 1 ? 3 : 2);
// ukuran piksel tanah citra (m): affine, atau lebar jejak / lebar piksel untuk citra satelit online
function groundPs(img) { if (img.kind !== 'xyz' && img.affine) return RX.pixelSize(img.affine); const b = footBox(img); return (b[2] - b[0]) / img.w; }
function footBox(img) { const F = IMG.footprint(img); return [Math.min(...F.map(p => p[0])), Math.min(...F.map(p => p[1])), Math.max(...F.map(p => p[0])), Math.max(...F.map(p => p[1]))]; }
const polysSel = () => selItems().filter(x => x.item.type === 'line' && x.item.closed && x.item.pts.length >= 3).map(x => x.item.pts.map(p => [p[0], p[1]]));
function viewBox() {
  const v = VIEW; if (!v) return null;
  const c = [[0, 0], [v.W, 0], [v.W, v.H], [0, v.H]].map(([x, y]) => v.planePoint(x, y, 0));
  return [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))];
}
// area kerja (kotak dunia) + poligon klip
function areaOf(srcs) {
  const U = RX.unionBox(srcs.map(footBox));
  let box = U, polys = null;
  if (ST.area === 'rect' || ST.area === 'coords') box = ST.box ? RX.interBox(U, ST.box) : null;
  else if (ST.area === 'view') { const v = viewBox(); box = v ? RX.interBox(U, v) : null; }
  else if (ST.area === 'poly') { polys = polysSel(); if (!polys.length) throw new Error('Pilih string tertutup (poligon) untuk memotong'); box = ST.invert ? U : RX.interBox(U, RX.unionBox(polys.map(pl => [Math.min(...pl.map(p => p[0])), Math.min(...pl.map(p => p[1])), Math.max(...pl.map(p => p[0])), Math.max(...pl.map(p => p[1]))]))); }
  if (!box) throw new Error('Area potong tidak bertampalan dengan citra');
  return { box, polys };
}
// JALANKAN: maxSide = batas sisi untuk pratinjau (null = resolusi penuh)
const sortIds = () => { const T = imagesTop().map(m => m.id); ST.ids.sort((a, b) => T.indexOf(a) - T.indexOf(b)); };   // urutan panel: yang lebih atas menutupi
async function runEdit(maxSide, onProgress) {
  const srcs = ST.ids.map(id => S.images.find(i => i.id === id)).filter(Boolean);
  if (!srcs.length) throw new Error('Pilih minimal satu citra sumber');
  for (const s of srcs) if (!IMG.hasPixels(s.id)) throw new Error(`Piksel citra "${s.name}" belum dimuat`);
  const { box, polys } = areaOf(srcs);
  const one = srcs.length === 1 ? srcs[0] : null;
  const needWarp = !one || one.kind === 'xyz' || ST.north || (ST.fmt === 'tif' && !RX.isNorthUp(one.affine)) || (+ST.ps > 0 && Math.abs(+ST.ps - groundPs(one)) > 1e-9);
  let px, A;
  if (!needWarp) {
    // potong di grid piksel asli (tanpa resample)
    const win = RX.pixelWindow(one.affine, one.w, one.h, box); if (!win) throw new Error('Area potong tidak bertampalan dengan citra');
    const ww = win[2] - win[0], wh = win[3] - win[1], lim = maxSide || 16384, sc = Math.min(1, IMG.pixelScale(one), lim / Math.max(ww, wh), Math.sqrt(120e6 / (ww * wh)));
    const tw = Math.max(1, Math.round(ww * sc)), th = Math.max(1, Math.round(wh * sc));
    px = await IMG.readPixels(one, win, tw, th, onProgress); A = RX.subAffine(one.affine, win[0], win[1], ww / tw);
  } else {
    // grid utara-atas baru (resample / luruskan / gabung): ukuran piksel isian atau yang tertajam dari sumber
    let ps = +ST.ps > 0 ? +ST.ps : Math.min(...srcs.map(s => groundPs(s) / Math.min(1, IMG.pixelScale(s))));
    if (maxSide) ps = Math.max(ps, Math.max(box[2] - box[0], box[3] - box[1]) / maxSide);
    const g = RX.gridFor(box, ps);
    const S2 = [];
    for (const s of srcs) {
      const sb = RX.interBox(footBox(s), box); if (!sb) continue;
      // jendela piksel sumber yang menutupi area (citra online: dari titik-titik tepi kotak)
      const P = []; for (let k = 0; k <= 8; k++) { const t = k / 8; for (const [x, y] of [[sb[0] + (sb[2] - sb[0]) * t, sb[1]], [sb[0] + (sb[2] - sb[0]) * t, sb[3]], [sb[0], sb[1] + (sb[3] - sb[1]) * t], [sb[2], sb[1] + (sb[3] - sb[1]) * t]]) P.push(IMG.pixelOf(s, x, y)); }
      const win = [RX.clamp(Math.floor(Math.min(...P.map(p => p[0]))) - 1, 0, s.w), RX.clamp(Math.floor(Math.min(...P.map(p => p[1]))) - 1, 0, s.h), RX.clamp(Math.ceil(Math.max(...P.map(p => p[0]))) + 1, 0, s.w), RX.clamp(Math.ceil(Math.max(...P.map(p => p[1]))) + 1, 0, s.h)];
      const ww = win[2] - win[0], wh = win[3] - win[1]; if (ww < 1 || wh < 1) continue;
      const sc = Math.min(1, IMG.pixelScale(s), groundPs(s) / g.ps * 1.5, Math.sqrt(60e6 / (ww * wh))), tw = Math.max(1, Math.round(ww * sc)), th = Math.max(1, Math.round(wh * sc));
      const spx = await IMG.readPixels(s, win, tw, th);
      S2.push({ px: spx, toPix: (x, y) => { const q = IMG.pixelOf(s, x, y); return [(q[0] - win[0]) * tw / ww, (q[1] - win[1]) * th / wh]; } });
    }
    if (!S2.length) throw new Error('Area potong tidak bertampalan dengan citra');
    px = RX.warpMerge(S2, g, { method: ST.method }); A = g.A;
  }
  let clipped = 0;
  if (polys) { clipped = RX.maskPolygons(px, A, polys, !ST.invert); if (!ST.invert) { const w = RX.opaqueWindow(px); if (w && (w[2] - w[0] < px.w || w[3] - w[1] < px.h)) { px = RX.cropPixels(px, w); A = RX.subAffine(A, w[0], w[1]); } } }
  const a = ST.adj; if (a.brightness || a.contrast || +a.gamma !== 1 || a.saturation || a.gray || a.invert) px = RX.adjustPixels(px, a);
  let trans = 0; if (ST.alpha.on) { const h = ST.alpha.color.replace('#', ''), rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); trans = RX.colorToAlpha(px, rgb, +ST.alpha.tol || 0, ST.alpha.edge); }
  return { px, A, srcs, clipped, trans, warped: needWarp };
}

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const canvasOf = (px) => { const c = document.createElement('canvas'); c.width = px.w; c.height = px.h; c.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0); return c; };
const blobOf = (c, type, q) => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Gambar terlalu besar untuk disimpan sebagai ' + type))), type, q));
// simpan ke file → path (null bila batal)
async function saveFile(r, name) {
  const crs = S.project.crs, stem = name.replace(/[\\/:*?"<>|]+/g, '_');
  if (ST.fmt === 'tif') {
    const u8 = await RX.writeGeoTIFF(r.px, r.A, { epsg: crs ? RX.utmEPSG(crs.zone, crs.south) : null });
    const p = await api.saveFile({ title: 'Simpan citra (GeoTIFF)', defaultPath: stem + '.tif', filters: [{ name: 'GeoTIFF', extensions: ['tif'] }], base64: b64(u8) });
    if (p && ST.prj && crs) await api.writeSiblings(p, [{ ext: '.prj', text: RX.prjWKT(crs.zone, crs.south) }]);
    return p;
  }
  const jpg = ST.fmt === 'jpg', c = canvasOf(r.px);
  if (jpg) { const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height; const g = c2.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0); }
  const blob = await blobOf(c, jpg ? 'image/jpeg' : 'image/png', (+ST.jq || 90) / 100);
  const p = await api.saveFile({ title: jpg ? 'Simpan citra (JPEG + world file)' : 'Simpan citra (PNG + world file)', defaultPath: stem + (jpg ? '.jpg' : '.png'), filters: [{ name: jpg ? 'JPEG' : 'PNG', extensions: [jpg ? 'jpg' : 'png'] }], base64: b64(new Uint8Array(await blob.arrayBuffer())) });
  if (p) { const sib = [{ ext: jpg ? '.jgw' : '.pgw', text: RX.worldFileText(r.A) }]; if (ST.prj && crs) sib.push({ ext: '.prj', text: RX.prjWKT(crs.zone, crs.south) }); await api.writeSiblings(p, sib); }
  return p;
}

// ---------- dialog ----------
export async function openRasterEdit(view, id) {
  VIEW = view || VIEW;
  if (!S.images.length) { toast('Belum ada citra. Muat orthophoto atau citra satelit dulu.', 'warn'); return; }
  if (id != null) ST.ids = [id];
  ST.ids = ST.ids.filter(i => S.images.some(m => m.id === i)); sortIds(); if (!ST.ids.length) ST.ids = [S.images[S.images.length - 1].id];
  for (;;) {
    const act = await dialog();
    if (act === 'pickRect') {
      view?.setView?.('plan');
      const a = await T.pickPoint(trS('Potong citra — klik pojok pertama kotak')); if (!a) continue;
      const b = await T.pickPoint(trS('Potong citra — klik pojok berlawanan')); if (!b) continue;
      ST.box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; ST.area = 'rect'; continue;
    }
    return act;
  }
}
async function dialog() {
  const el = document.createElement('div'); el.className = 'rasted';
  const one = ST.ids.length === 1 ? S.images.find(i => i.id === ST.ids[0]) : null;
  const autoName = () => { const o = ST.ids.length === 1 ? S.images.find(i => i.id === ST.ids[0]) : null; return (o ? o.name.replace(/\.[^.]+$/, '') : trS('Mosaik')) + ' (edit)'; };
  if (!ST.name || ST.nameAuto !== false) { ST.name = autoName(); ST.nameAuto = true; }
  const nPoly = polysSel().length, bx = ST.box || [0, 0, 0, 0];
  const rng = (k, min, max, step, v) => `<label class="rf">${{ brightness: 'Kecerahan', contrast: 'Kontras', gamma: 'Gamma', saturation: 'Saturasi' }[k]} <span class="rv">${v}</span><input type="range" data-adj="${k}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
  el.innerHTML = `<div class="rasted-main"><div class="rasted-side">
    <section><h4>1. Citra sumber</h4><div class="rlist">${imagesTop().map(m => `<label class="chkrow"><input type="checkbox" data-src="${m.id}" ${ST.ids.includes(m.id) ? 'checked' : ''}> <span class="lname">${esc(m.name)}</span> <small class="muted">${m.w}×${m.h} • ${fPs(groundPs(m))} m</small></label>`).join('')}</div>
      <small class="muted">Pilih lebih dari satu = <b>digabung (mosaik)</b>; citra yang lebih atas di daftar menutupi yang di bawahnya.</small></section>
    <section><h4>2. Potong</h4>
      <label class="rf">Area <select data-k="area">${[['all', 'Seluruh citra'], ['rect', 'Kotak — gambar di layar'], ['poly', `Poligon terpilih (${nPoly} string tertutup)`], ['view', 'Tampilan layar saat ini'], ['coords', 'Koordinat (X / Y min–maks)']].map(([v, l]) => `<option value="${v}" ${ST.area === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${ST.area === 'rect' || ST.area === 'coords' ? `<div class="rgrid r4"><label class="rf">X min <input type="number" step="any" data-box="0" value="${bx[0]}"></label><label class="rf">Y min <input type="number" step="any" data-box="1" value="${bx[1]}"></label><label class="rf">X maks <input type="number" step="any" data-box="2" value="${bx[2]}"></label><label class="rf">Y maks <input type="number" step="any" data-box="3" value="${bx[3]}"></label></div>` : ''}
      ${ST.area === 'rect' ? '<button class="btn" data-act="pickRect">Gambar kotak di layar…</button>' : ''}
      ${ST.area === 'poly' ? `<label class="chkrow"><input type="checkbox" data-k="invert" ${ST.invert ? 'checked' : ''}> Balik: hapus bagian DALAM poligon</label>${nPoly ? '' : '<div class="small rwarn">⚠ Pilih dulu string tertutup (poligon) di layar, lalu buka dialog ini lagi.</div>'}` : ''}</section>
    <section><h4>3. Warna</h4><div class="rgrid">${rng('brightness', -100, 100, 1, ST.adj.brightness)}${rng('contrast', -100, 100, 1, ST.adj.contrast)}${rng('gamma', 0.2, 3, 0.05, ST.adj.gamma)}${rng('saturation', -100, 100, 1, ST.adj.saturation)}</div>
      <label class="chkrow"><input type="checkbox" data-adjb="gray" ${ST.adj.gray ? 'checked' : ''}> Hitam-putih</label> <label class="chkrow"><input type="checkbox" data-adjb="invert" ${ST.adj.invert ? 'checked' : ''}> Negatif</label> <button class="chip" data-act="resetAdj">Reset warna</button></section>
    <section><h4>4. Transparansi</h4><label class="chkrow"><input type="checkbox" data-al="on" ${ST.alpha.on ? 'checked' : ''}> Jadikan transparan warna</label> <input type="color" data-al="color" value="${ST.alpha.color}">
      <label class="rf">Toleransi <input type="number" min="0" max="255" data-al="tol" value="${ST.alpha.tol}"></label>
      <label class="chkrow"><input type="checkbox" data-al="edge" ${ST.alpha.edge ? 'checked' : ''}> Hanya yang tersambung ke tepi (bingkai hitam / putih nodata)</label></section>
    <section><h4>5. Resolusi</h4><label class="rf" title="Kosong = resolusi asli. Lebih besar = file lebih kecil">Ukuran piksel (m) <input type="number" step="any" min="0" data-k="ps" value="${ST.ps}" placeholder="${one ? fPs(groundPs(one)) + ' (asli)' : 'tertajam'}"></label>
      <label class="chkrow"><input type="checkbox" data-k="north" ${ST.north ? 'checked' : ''}> Luruskan ke utara (resample citra yang diputar)</label>
      <label class="rf">Metode resample <select data-k="method"><option value="bilinear" ${ST.method === 'bilinear' ? 'selected' : ''}>Bilinear (halus)</option><option value="nearest" ${ST.method === 'nearest' ? 'selected' : ''}>Tetangga terdekat (tajam)</option></select></label></section>
    <section><h4>6. Hasil</h4><label class="rf">Nama citra baru <input type="text" data-k="name" value="${esc(ST.name)}" data-noi18n></label>
      <label class="chkrow"><input type="checkbox" data-k="hideSrc" ${ST.hideSrc ? 'checked' : ''}> Sembunyikan citra sumber</label>
      <label class="rf">Simpan ke file <select data-k="fmt">${[['tif', 'GeoTIFF (.tif) — disarankan'], ['png', 'PNG + world file (.pgw)'], ['jpg', 'JPEG + world file (.jgw)'], ['none', 'Tidak disimpan (hanya di sesi ini)']].map(([v, l]) => `<option value="${v}" ${ST.fmt === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${ST.fmt === 'jpg' ? `<label class="rf">Kualitas JPEG (%) <input type="number" min="30" max="100" data-k="jq" value="${ST.jq}"></label>` : ''}
      ${ST.fmt !== 'none' ? `<label class="chkrow"><input type="checkbox" data-k="prj" ${ST.prj ? 'checked' : ''}> Tulis file proyeksi .prj (${S.project.crs ? `UTM ${S.project.crs.zone}${S.project.crs.south ? 'S' : 'N'}` : 'sistem koordinat belum diatur'})</label>` : '<div class="small rwarn">⚠ Citra yang tidak disimpan ke file hilang saat proyek dibuka ulang.</div>'}</section>
  </div><div class="rasted-prev"><div class="rprevbox"><canvas></canvas></div><div class="rprevinfo small muted">Pratinjau…</div></div></div>`;
  const cv = el.querySelector('canvas'), info = el.querySelector('.rprevinfo');
  let tm = 0, seq = 0;
  const preview = () => { clearTimeout(tm); tm = setTimeout(async () => {
    const my = ++seq;
    try {
      const r = await runEdit(720); if (my !== seq) return;
      cv.width = r.px.w; cv.height = r.px.h; cv.getContext('2d').putImageData(new ImageData(r.px.data, r.px.w, r.px.h), 0, 0);
      const full = await estimate();
      info.innerHTML = `${esc(trS('Hasil'))}: ${full}${r.warped ? ' • ' + esc(trS('resample utara-atas')) : ' • ' + esc(trS('grid piksel asli'))}${r.trans ? ' • ' + esc(trS('transparan')) + ' ' + r.trans.toLocaleString(NUM, PLAIN) + ' px (' + esc(trS('pratinjau')) + ')' : ''}`;
    } catch (e) { if (my === seq) { cv.width = 1; cv.height = 1; info.innerHTML = `<span class="rwarn">⚠ ${esc(trS(e.message))}</span>`; } }
  }, 120); };
  const estimate = async () => {
    const srcs = ST.ids.map(id => S.images.find(i => i.id === id)).filter(Boolean); const { box } = areaOf(srcs);
    const ps = +ST.ps > 0 ? +ST.ps : Math.min(...srcs.map(s => groundPs(s))), g = RX.gridFor(box, ps);
    return `${g.w.toLocaleString(NUM, PLAIN)} × ${g.h.toLocaleString(NUM, PLAIN)} px • ${fPs(g.ps)} m/px • ±${fmt(g.w * g.h * 4 / 1048576, 1)} MB${g.scaled > 1 ? ' • ' + trS('diperkecil agar muat') : ''}`;
  };
  let act = null;
  const rerender = () => { act = 're'; el.closest('.modal-back')?.querySelector('.modal-foot .btn:not(.primary)')?.click(); };
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.adj) { ST.adj[t.dataset.adj] = +t.value; t.parentElement.querySelector('.rv').textContent = t.value; preview(); }
    else if (t.dataset.k === 'name') { ST.name = t.value; ST.nameAuto = !t.value; }
  });
  el.addEventListener('change', (e) => {
    const t = e.target, k = t.dataset.k;
    if (t.dataset.src) { const id = +t.dataset.src; ST.ids = t.checked ? [...new Set([...ST.ids, id])] : ST.ids.filter(i => i !== id); sortIds(); if (ST.nameAuto !== false) { ST.name = autoName(); const n = el.querySelector('[data-k="name"]'); if (n) n.value = ST.name; } preview(); return; }
    if (t.dataset.adjb) { ST.adj[t.dataset.adjb] = t.checked; preview(); return; }
    if (t.dataset.al) { const f = t.dataset.al; ST.alpha[f] = t.type === 'checkbox' ? t.checked : f === 'tol' ? +t.value : t.value; preview(); return; }
    if (t.dataset.box != null) { ST.box = ST.box || [0, 0, 0, 0]; ST.box[+t.dataset.box] = +t.value; preview(); return; }
    if (!k || k === 'name') return;
    ST[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value;
    if (k === 'area' && (ST.area === 'coords' || ST.area === 'rect') && !ST.box) { const srcs = ST.ids.map(id => S.images.find(i => i.id === id)).filter(Boolean); if (srcs.length) ST.box = RX.unionBox(srcs.map(footBox)); }
    if (['area', 'fmt'].includes(k)) rerender(); else preview();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'resetAdj') { ST.adj = { brightness: 0, contrast: 0, gamma: 1, saturation: 0, gray: false, invert: false }; rerender(); }
    else if (b.dataset.act === 'pickRect') { act = 'pickRect'; el.closest('.modal-back')?.querySelector('.modal-foot .btn:not(.primary)')?.click(); }
  });
  preview();
  const ok = await message('Edit citra / raster', '', { wide: true, xwide: true, noEnter: true, body: el, buttons: [{ label: 'Batal', value: false }, { label: 'Terapkan', primary: true, value: true }] });
  if (act === 're') return dialog();
  if (act) return act;
  if (!ok) return null;
  return apply();
}

async function apply() {
  toast(trS('Memproses citra…'));
  try {
    const r = await runEdit(null, null);
    let path = null;
    if (ST.fmt !== 'none') {
      if (!api) toast('Simpan ke file hanya di aplikasi desktop — citra ditambahkan tanpa file', 'warn');
      else { path = await saveFile(r, ST.name || 'citra'); if (!path) { toast('Penyimpanan dibatalkan — citra tidak dibuat', 'warn'); return null; } }
    }
    const src0 = r.srcs[0];
    const img = IMG.addRasterImage({ name: path ? path.split(/[\\/]/).pop() : (ST.name || 'citra (edit)'), px: r.px, affine: r.A, path, georef: path ? (ST.fmt === 'tif' ? 'geotiff' : 'worldfile') : 'manual', mode: src0.mode, dtmId: src0.dtmId });
    if (ST.hideSrc) for (const s of r.srcs) s.visible = false;
    S.dirty = true; emit('images');
    toast(`Citra baru "${img.name}": ${r.px.w.toLocaleString(NUM, PLAIN)} × ${r.px.h.toLocaleString(NUM, PLAIN)} px, ${fPs(RX.pixelSize(r.A))} m/px${path ? ' — ' + trS('tersimpan') : ''}`, 'ok');
    ST.name = ''; ST.nameAuto = true;
    return img;
  } catch (e) { toast('Edit citra gagal: ' + trS(e.message), 'error'); return null; }
}
// ekspor langsung satu citra (tanpa edit) — dipakai tombol ekspor di daftar citra
export async function exportImage(view, id) { ST.ids = [id]; ST.area = 'all'; ST.adj = { brightness: 0, contrast: 0, gamma: 1, saturation: 0, gray: false, invert: false }; ST.alpha.on = false; ST.ps = ''; ST.name = ''; return openRasterEdit(view, id); }
