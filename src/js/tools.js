// MineGeo - alat interaksi di plan 2D: pilih/edit, digitize, ukur, penampang
import { S, emit, activeLayer, addItem, checkpoint, selected, getLayer } from './state.js';
import { distPointSeg, dist2, dist3, azimuth, toDMS, TinIndex } from './geom.js';
import { form, toast, fmt } from './ui.js';

let V = null;           // View2D
let tmp = [];           // titik sementara (digitize/ukur/penampang)
let drag = null;        // { kind:'pan'|'vertex', ... }
let hoverSnap = null;
let dtmIdx = null;      // cache indeks DTM untuk Z otomatis

export const HINTS = {
  select: 'Klik objek untuk memilih • seret vertex untuk memindah • klik ganda vertex untuk edit XYZ • seret area kosong untuk geser peta',
  line: 'Klik untuk menambah titik • Backspace hapus titik terakhir • K ketik koordinat • Enter/klik kanan selesai • C tutup string • Esc batal',
  points: 'Klik untuk menambah titik (spot height) • K ketik koordinat • Enter/Esc selesai',
  measure: 'Klik titik-titik untuk mengukur jarak, azimuth & beda tinggi • Esc ulang',
  section: 'Klik titik A lalu titik B untuk membuat penampang',
  boundary: 'Klik string tertutup untuk dipakai sebagai batas'
};

export function initTools(view) {
  V = view;
  const cv = V.cv;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); V.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
  cv.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  cv.addEventListener('dblclick', onDbl);
  V.overlay = drawOverlay;
}

export function setTool(t) {
  if (S.tool === 'line' || S.tool === 'points') finishDigitize(false);
  S.tool = t; tmp = [];
  if (t === 'boundary') { /* dipakai oleh pickBoundary */ }
  emit('tool', t);
  V.draw();
}
export function resetTemp() { tmp = []; V.draw(); }
export function invalidateZ() { dtmIdx = null; }

function zFromDTM(x, y) {
  const d = S.project.dtms.find(d => d.visible) || S.project.dtms[0];
  if (!d) return null;
  if (!dtmIdx || dtmIdx.d !== d) dtmIdx = { d, idx: new TinIndex(d) };
  return dtmIdx.idx.zAt(x, y);
}

// cari vertex terdekat (snap) dalam radius piksel
export function findVertex(px, py, radius = 9) {
  let best = null, bd = radius;
  for (const ly of S.project.layers) {
    if (!ly.visible) continue;
    for (const it of ly.items) {
      for (let i = 0; i < it.pts.length; i++) {
        const p = it.pts[i]; const [sx, sy] = V.w2s(p[0], p[1]);
        const d = Math.abs(sx - px) + Math.abs(sy - py);
        if (d < bd) { bd = d; best = { layer: ly, item: it, idx: i, p }; }
      }
    }
  }
  return best;
}
// cari string terdekat dari posisi layar
export function findItem(px, py, radius = 8, filter) {
  const [wx, wy] = V.s2w(px, py);
  const tol = radius / V.scale;
  let best = null, bd = tol;
  for (let li = S.project.layers.length - 1; li >= 0; li--) {
    const ly = S.project.layers[li];
    if (!ly.visible) continue;
    for (const it of ly.items) {
      if (filter && !filter(it)) continue;
      const n = it.pts.length;
      if (it.type === 'points' || n === 1) {
        for (const p of it.pts) { const d = Math.hypot(p[0] - wx, p[1] - wy); if (d < bd) { bd = d; best = { layer: ly, item: it }; } }
      } else {
        for (let i = 0; i < n - 1 + (it.closed ? 1 : 0); i++) {
          const r = distPointSeg(wx, wy, it.pts[i], it.pts[(i + 1) % n]);
          if (r.d < bd) { bd = r.d; best = { layer: ly, item: it, seg: i }; }
        }
      }
    }
  }
  return best;
}

function worldPoint(e) {
  // posisi dengan snap
  if (S.settings.snap) {
    const v = findVertex(e.offsetX, e.offsetY);
    if (v) return [v.p[0], v.p[1], v.p[2], true];
  }
  const [x, y] = V.s2w(e.offsetX, e.offsetY);
  let z = S.settings.defaultZ;
  if (S.settings.zMode === 'dtm') { const zz = zFromDTM(x, y); if (zz != null) z = zz; }
  return [x, y, z, false];
}

function onDown(e) {
  if (e.button === 1 || (e.button === 0 && e.shiftKey && S.tool !== 'select')) {
    drag = { kind: 'pan', x: e.clientX, y: e.clientY }; e.preventDefault(); return;
  }
  if (e.button === 2) {
    if (S.tool === 'line') finishDigitize(true);
    else if (S.tool === 'points') finishDigitize(true);
    else drag = { kind: 'pan', x: e.clientX, y: e.clientY };
    return;
  }
  if (e.button !== 0) return;
  const t = S.tool;
  if (t === 'select') {
    const sel = selected();
    if (sel) {
      // seret vertex dari objek terpilih
      for (let i = 0; i < sel.item.pts.length; i++) {
        const [sx, sy] = V.w2s(sel.item.pts[i][0], sel.item.pts[i][1]);
        if (Math.abs(sx - e.offsetX) < 7 && Math.abs(sy - e.offsetY) < 7) {
          drag = { kind: 'vertex', item: sel.item, idx: i, moved: false, sx: e.clientX, sy: e.clientY };
          return;
        }
      }
    }
    const hit = findItem(e.offsetX, e.offsetY);
    if (hit) { S.sel = { layerId: hit.layer.id, itemId: hit.item.id }; S.activeLayerId = hit.layer.id; emit('selection'); V.draw(); }
    else { drag = { kind: 'pan', x: e.clientX, y: e.clientY, click: true }; }
    return;
  }
  if (t === 'boundary') {
    const hit = findItem(e.offsetX, e.offsetY, 8, it => it.type === 'line' && it.closed);
    if (hit) { emit('boundary-picked', hit); }
    else toast('Klik pada string TERTUTUP (polygon)', 'warn');
    return;
  }
  const p = worldPoint(e);
  if (t === 'line' || t === 'points') { tmp.push(p); emit('measure', null); V.draw(); updateDigInfo(); }
  else if (t === 'measure') { tmp.push(p); V.draw(); emit('measure', measureInfo()); }
  else if (t === 'section') {
    tmp.push(p);
    if (tmp.length === 2) { S.section = { A: [tmp[0][0], tmp[0][1]], B: [tmp[1][0], tmp[1][1]] }; tmp = []; emit('section'); }
    V.draw();
  }
}

function onMove(e) {
  if (e.target !== V.cv && !drag) return;
  const r = V.cv.getBoundingClientRect();
  const ox = e.clientX - r.left, oy = e.clientY - r.top;
  if (drag?.kind === 'pan') {
    V.pan(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; drag.click = false;
  } else if (drag?.kind === 'vertex') {
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 3) return;
      checkpoint(); drag.moved = true;
    }
    const [x, y] = V.s2w(ox, oy);
    drag.item.pts[drag.idx][0] = x; drag.item.pts[drag.idx][1] = y;
    V.request();
  }
  const [wx, wy] = V.s2w(ox, oy);
  V.cursor = [ox, oy];
  hoverSnap = (S.settings.snap && S.tool !== 'select') ? findVertex(ox, oy) : null;
  let z = null;
  const v = findVertex(ox, oy, 6);
  if (v) z = v.p[2]; else if (S.project.dtms.length) z = zFromDTM(wx, wy);
  emit('cursor', { x: v ? v.p[0] : wx, y: v ? v.p[1] : wy, z, snap: !!v });
  if (S.tool !== 'select' || drag) V.request();
}

function onUp() {
  if (drag?.kind === 'vertex' && drag.moved) emit('changed');
  if (drag?.kind === 'pan' && drag.click && S.tool === 'select') { S.sel = null; emit('selection'); V.draw(); }
  drag = null;
}

async function onDbl(e) {
  if (S.tool !== 'select') return;
  const sel = selected(); if (!sel) return;
  for (let i = 0; i < sel.item.pts.length; i++) {
    const p = sel.item.pts[i]; const [sx, sy] = V.w2s(p[0], p[1]);
    if (Math.abs(sx - e.offsetX) < 8 && Math.abs(sy - e.offsetY) < 8) { await editVertex(sel.item, i); return; }
  }
}

export async function editVertex(item, i) {
  const p = item.pts[i];
  const v = await form(`Edit titik #${i + 1}`, [
    { key: 'x', label: 'X / Easting', type: 'number', value: p[0].toFixed(3), step: 'any' },
    { key: 'y', label: 'Y / Northing', type: 'number', value: p[1].toFixed(3), step: 'any' },
    { key: 'z', label: 'Z / Elevasi', type: 'number', value: (+p[2]).toFixed(3), step: 'any' },
    { key: 'd', label: 'Deskripsi', value: p[3] || '' }
  ], { okText: 'Simpan' });
  if (!v) return;
  if (![v.x, v.y, v.z].every(isFinite)) { toast('Koordinat tidak valid', 'error'); return; }
  checkpoint(); item.pts[i] = [v.x, v.y, v.z, v.d]; emit('changed');
}

// ---------- digitize ----------
export async function typeCoordinate() {
  if (S.tool !== 'line' && S.tool !== 'points') return;
  const last = tmp[tmp.length - 1];
  const v = await form('Ketik koordinat titik', [
    { key: 'x', label: 'X / Easting', type: 'number', value: last ? last[0].toFixed(3) : '', step: 'any' },
    { key: 'y', label: 'Y / Northing', type: 'number', value: last ? last[1].toFixed(3) : '', step: 'any' },
    { key: 'z', label: 'Z / Elevasi', type: 'number', value: last ? (+last[2]).toFixed(3) : S.settings.defaultZ, step: 'any' }
  ], { okText: 'Tambah' });
  if (!v || !isFinite(v.x) || !isFinite(v.y)) return;
  tmp.push([v.x, v.y, isFinite(v.z) ? v.z : 0, false]);
  // pastikan titik terlihat
  const [sx, sy] = V.w2s(v.x, v.y);
  if (sx < 0 || sy < 0 || sx > V.W || sy > V.H) { V.cx = v.x; V.cy = v.y; }
  V.draw(); updateDigInfo();
}
export function undoLastPoint() {
  if (tmp.length) { tmp.pop(); V.draw(); updateDigInfo(); }
}
export function finishDigitize(save, closeIt = false) {
  if ((S.tool === 'line' || S.tool === 'points') && save) {
    const need = S.tool === 'line' ? 2 : 1;
    if (tmp.length >= need) {
      checkpoint();
      const ly = activeLayer();
      const sn = S.tool === 'line' ? nextSn(ly) : (ly.items.find(i => i.type === 'points')?.sn || nextSn(ly));
      const it = addItem(ly, { type: S.tool === 'line' ? 'line' : 'points', sn, closed: closeIt && tmp.length > 2, pts: tmp.map(p => [p[0], p[1], p[2], '']) });
      S.sel = { layerId: ly.id, itemId: it.id };
      toast(`String ${sn} disimpan ke layer "${ly.name}" (${tmp.length} titik)`, 'ok');
      emit('changed'); emit('selection');
    } else if (tmp.length) toast(S.tool === 'line' ? 'Garis butuh minimal 2 titik' : 'Belum ada titik', 'warn');
  }
  tmp = []; updateDigInfo(); V.draw();
}
function nextSn(ly) { return ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1; }
function updateDigInfo() {
  if (S.tool !== 'line' && S.tool !== 'points') { emit('dig', null); return; }
  if (!tmp.length) { emit('dig', null); return; }
  const last = tmp[tmp.length - 1];
  let L = 0; for (let i = 1; i < tmp.length; i++) L += dist2(tmp[i - 1], tmp[i]);
  emit('dig', { n: tmp.length, len: L, last });
}

// ---------- ukur ----------
function measureInfo() {
  if (tmp.length < 2) return tmp.length ? { segs: [], total: 0, total3d: 0 } : null;
  const segs = []; let total = 0, total3d = 0;
  for (let i = 1; i < tmp.length; i++) {
    const a = tmp[i - 1], b = tmp[i];
    const d = dist2(a, b), d3 = dist3(a, b), dz = (b[2] || 0) - (a[2] || 0);
    const az = azimuth(a, b);
    segs.push({ d, d3, dz, az, azs: toDMS(az), grade: d ? dz / d * 100 : 0 });
    total += d; total3d += d3;
  }
  return { segs, total, total3d };
}

// ---------- overlay ----------
function drawOverlay(ctx, v) {
  const accent = v.colors.accent;
  if (tmp.length && ['line', 'points', 'measure', 'section'].includes(S.tool)) {
    ctx.strokeStyle = S.tool === 'section' ? '#f43f5e' : accent; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2;
    if (S.tool !== 'points') {
      ctx.beginPath();
      tmp.forEach((p, i) => { const [x, y] = v.w2s(p[0], p[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      if (v.cursor) { ctx.setLineDash([5, 4]); ctx.lineTo(v.cursor[0], v.cursor[1]); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    tmp.forEach(p => { const [x, y] = v.w2s(p[0], p[1]); ctx.fillRect(x - 3, y - 3, 6, 6); });
    if (S.tool === 'measure' && tmp.length > 1) {
      ctx.font = '12px Segoe UI, sans-serif';
      for (let i = 1; i < tmp.length; i++) {
        const a = v.w2s(tmp[i - 1][0], tmp[i - 1][1]), b = v.w2s(tmp[i][0], tmp[i][1]);
        const txt = fmt(dist2(tmp[i - 1], tmp[i]), 2) + ' m';
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        const w = ctx.measureText(txt).width + 8;
        ctx.fillStyle = v.colors.overlay; ctx.fillRect(mx - w / 2, my - 18, w, 18);
        ctx.fillStyle = v.colors.text; ctx.textAlign = 'center'; ctx.fillText(txt, mx, my - 5); ctx.textAlign = 'left';
      }
    }
  }
  if (hoverSnap && S.tool !== 'select') {
    const [x, y] = v.w2s(hoverSnap.p[0], hoverSnap.p[1]);
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
  }
  if (v.cursor && S.tool !== 'select') {
    const [x, y] = v.cursor;
    ctx.strokeStyle = v.colors.text; ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x - 14, y); ctx.lineTo(x + 14, y); ctx.moveTo(x, y - 14); ctx.lineTo(x, y + 14); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

export function getMeasure() { return measureInfo(); }
export { getLayer };
