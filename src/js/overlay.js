// MineGeo — jendela Foto Udara: overlay desain/situasi di atas foto drone sudut bebas.
// Data string diterima langsung dari jendela desain (selalu sinkron); jendela ini tidak mengubah data desain.
import './numinput.js';
import * as CAM from './camera.js';
import { latLonToUTM } from './io.js';
import { installErrorToast, toast, form, esc } from './ui.js';
import { startAutoTranslate, setLang, trDom, NUM, PLAIN, dateLoc } from './i18n.js';

const api = window.mg;
const $ = (s) => document.querySelector(s);
const cv = $('#cv'), ctx = cv.getContext('2d'), stage = $('#stage');
const st = {
  data: null, img: null, imgName: '', imgPath: null, w: 0, h: 0, exif: {},
  cam: null, gcps: [], pending: null, mode: 'nav', hidden: new Set(),
  view: { s: 1, ox: 0, oy: 0 }, proj: null, hover: null, lastSync: null,
  opts: { opLine: 0.95, lw: 2, opPhoto: 1, lblSn: false, showDtm: false }
};
const fmt = (v, d = 3) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });

// ---------------- tampilan ----------------
function resize() {
  const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr);
  cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  draw();
}
new ResizeObserver(resize).observe(stage);
function fit() {
  if (!st.img) return;
  const W = cv.width, H = cv.height, s = Math.min(W / st.w, H / st.h) * 0.98;
  st.view = { s, ox: (W - st.w * s) / 2, oy: (H - st.h * s) / 2 }; draw();
}
const toScr = (p) => [st.view.ox + p[0] * st.view.s, st.view.oy + p[1] * st.view.s];
const toImg = (x, y) => [(x - st.view.ox) / st.view.s, (y - st.view.oy) / st.view.s];

// proyeksi seluruh data ke koordinat piksel foto (diulang hanya bila kamera / data berubah)
function reproject() {
  st.proj = null;
  if (!st.cam || !st.data) return;
  const B = CAM.basis(st.cam); const out = [], selId = new Set(st.data.sel);
  for (const L of st.data.layers) {
    if (!L.visible || st.hidden.has(L.id)) continue;
    for (const it of L.items) {
      out.push({ it, L, segs: CAM.projectPolyline(st.cam, it.pts, it.closed, B), sel: selId.has(it.id) });
    }
  }
  let dtm = [];
  if (st.opts.showDtm) for (const d of st.data.dtms || []) {
    if (!d.visible) continue;
    const P = d.pts.map(p => { const c = CAM.toCam(st.cam, B, p); return c[2] > 0.5 ? CAM.camToPix(st.cam, c) : null; });
    const step = Math.max(1, Math.floor(d.tris.length / 3 / 40000));
    for (let t = 0; t < d.tris.length; t += 3 * step) { const a = P[d.tris[t]], b = P[d.tris[t + 1]], c = P[d.tris[t + 2]]; if (a && b && c) dtm.push(a, b, c); }
  }
  st.proj = { items: out, dtm };
}
function draw() { render(ctx, cv.width, cv.height, st.view, devicePixelRatio || 1, false); }
function render(ctx, W, H, view, dpr, exporting) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#070b14'; ctx.fillRect(0, 0, W, H);
  if (!exporting) $('#empty').style.display = st.img ? 'none' : 'grid';
  if (!st.img) return;
  const { s, ox, oy } = view;
  const toS = (p) => [ox + p[0] * s, oy + p[1] * s];
  ctx.globalAlpha = st.opts.opPhoto; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(st.img, ox, oy, st.w * s, st.h * s); ctx.globalAlpha = 1;
  if (st.proj) {
    ctx.save(); ctx.setTransform(s, 0, 0, s, ox, oy);
    const px = 1 / s; // 1 piksel layar dalam satuan piksel foto
    if (st.proj.dtm.length) {
      ctx.strokeStyle = 'rgba(148,163,184,0.35)'; ctx.lineWidth = px * dpr * 0.7; ctx.beginPath();
      const D = st.proj.dtm; for (let i = 0; i < D.length; i += 3) { ctx.moveTo(D[i][0], D[i][1]); ctx.lineTo(D[i + 1][0], D[i + 1][1]); ctx.lineTo(D[i + 2][0], D[i + 2][1]); ctx.closePath(); }
      ctx.stroke();
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const lw = st.opts.lw * dpr * px;
    for (const pass of [0, 1]) {
      for (const o of st.proj.items) {
        const col = o.sel && !exporting ? '#facc15' : o.it.c;
        if (o.it.t === 'points') {
          if (pass === 0) continue;
          ctx.fillStyle = col; ctx.globalAlpha = st.opts.opLine;
          for (const sg of o.segs) for (const q of sg) { ctx.beginPath(); ctx.arc(q[0], q[1], lw * 1.6, 0, Math.PI * 2); ctx.fill(); }
          continue;
        }
        ctx.globalAlpha = pass === 0 ? 0.55 * st.opts.opLine : st.opts.opLine;
        ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.9)' : col;
        ctx.lineWidth = pass === 0 ? lw + 2.2 * dpr * px : (o.sel && !exporting ? lw * 1.6 : lw);
        ctx.setLineDash(pass === 1 && o.it.dash ? [6 * dpr * px, 4 * dpr * px] : []);
        ctx.beginPath();
        for (const sg of o.segs) { sg.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (st.opts.lblSn) {
      ctx.font = `${11 * dpr * px}px Segoe UI, sans-serif`; ctx.textBaseline = 'bottom';
      for (const o of st.proj.items) { const q = o.segs[0] && o.segs[0][0]; if (!q) continue; ctx.fillStyle = '#000'; ctx.fillText(o.it.sn, q[0] + 5 * px, q[1] - px); ctx.fillStyle = o.it.c; ctx.fillText(o.it.sn, q[0] + 4 * px, q[1] - 2 * px); }
    }
    ctx.restore();
  }
  if (exporting) return;
  // titik kontrol: + = posisi di foto, ○ = posisi koordinat dunia menurut kamera, garis = selisih
  const B = st.cam ? CAM.basis(st.cam) : null;
  st.gcps.forEach((g, i) => {
    const a = toS([g.u, g.v]);
    if (B && g.X !== undefined) { const q = CAM.project(st.cam, [g.X, g.Y, g.Z], B); if (q) { const b = toS(q); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.beginPath(); ctx.arc(b[0], b[1], 6 * dpr, 0, Math.PI * 2); ctx.stroke(); } }
    cross(ctx, dpr, a, g.on === false ? '#64748b' : '#2dd4bf', String(i + 1));
  });
  if (st.pending) cross(ctx, dpr, toS([st.pending.u, st.pending.v]), '#facc15', '?');
  if (st.hover) { const a = toS(st.hover.q); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(a[0], a[1], 8 * dpr, 0, Math.PI * 2); ctx.stroke(); }
}
function cross(ctx, dpr, a, col, label) {
  const r = 9 * dpr;
  ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.beginPath(); ctx.moveTo(a[0] - r, a[1]); ctx.lineTo(a[0] + r, a[1]); ctx.moveTo(a[0], a[1] - r); ctx.lineTo(a[0], a[1] + r); ctx.stroke();
  ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = col; ctx.stroke();
  ctx.font = `bold ${11 * dpr}px Segoe UI, sans-serif`; ctx.fillStyle = '#000'; ctx.fillText(label, a[0] + r + 1, a[1] - r + 1); ctx.fillStyle = col; ctx.fillText(label, a[0] + r, a[1] - r);
}
const redraw = () => { reproject(); draw(); };

// ---------------- foto & kamera ----------------
async function loadPhoto(f, keepCam) {
  const blob = new Blob([f.data]);
  let img; try { img = await createImageBitmap(blob); } catch { throw new Error('Foto tidak dapat dibaca (rusak / format tidak didukung) — simpan sebagai JPG atau PNG'); }
  st.img = img; st.w = img.width; st.h = img.height; st.imgName = f.name; st.imgPath = f.path || null;
  st.exif = CAM.readExif(f.data);
  if (!keepCam || !st.cam) camFromExif(); else { st.cam.cx = st.w / 2; st.cam.cy = st.h / 2; }
  fit(); renderSide(); redraw(); saveState();
}
function camFromExif() {
  const e = st.exif, w = st.w, h = st.h;
  const f = e.focal35 ? CAM.focalPx(e.focal35, w, h) : CAM.focalPx(24, w, h);
  const cam = { x: 0, y: 0, z: 100, yaw: e.GimbalYawDegree ?? e.FlightYawDegree ?? 0, pitch: e.GimbalPitchDegree ?? -45, roll: e.GimbalRollDegree ?? 0, f, cx: w / 2, cy: h / 2 };
  const crs = st.data && st.data.crs;
  if (e.lat !== undefined && e.lon !== undefined) {
    const u = latLonToUTM(e.lat, e.lon, crs && crs.zone);
    cam.x = u[0]; cam.y = u[1]; if (crs && crs.south === false && e.lat < 0) cam.y -= 10000000; else if (crs && crs.south && e.lat >= 0 && u[1] < 5e6) cam.y += 10000000;   // proyek zona S, foto sedikit di utara khatulistiwa
    cam.z = e.AbsoluteAltitude ?? e.alt ?? 100;
  } else lookAtData(cam);
  st.cam = cam;
}
function lookAtData(cam = st.cam) {
  const b = st.data && st.data.ext; if (!b || !cam) return;
  const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[4] + b[5]) / 2], size = Math.max(b[2] - b[0], b[3] - b[1], 20);
  const y = cam.yaw * Math.PI / 180, p = (cam.pitch > -5 ? -45 : cam.pitch) * Math.PI / 180, D = size * 0.5 / Math.tan(Math.atan(st.w / 2 / cam.f)) * 1.1;
  cam.pitch = p * 180 / Math.PI;
  cam.x = c[0] - Math.sin(y) * Math.cos(p) * D; cam.y = c[1] - Math.cos(y) * Math.cos(p) * D; cam.z = c[2] - Math.sin(p) * D;
}

// ---------------- panel samping ----------------
const CAMF = [['x', 'X / Easting kamera', 0.5, 3], ['y', 'Y / Northing kamera', 0.5, 3], ['z', 'Z / tinggi kamera', 0.5, 3], ['yaw', 'Heading (°)', 0.1, 3], ['pitch', 'Pitch (° , − = menunduk)', 0.1, 3], ['roll', 'Roll (°)', 0.05, 3], ['f', 'Panjang fokus (px)', 5, 1]];
function renderSide() {
  const e = st.exif;
  $('#photoInfo').innerHTML = st.img ? `<b>${esc(st.imgName)}</b><br>${st.w} × ${st.h} px${e.model ? ` • ${esc(e.make || '')} ${esc(e.model)}` : ''}<br>
    ${e.lat !== undefined ? `GPS ${e.lat.toFixed(7)}, ${e.lon.toFixed(7)}` : 'Tanpa GPS'}${e.AbsoluteAltitude !== undefined ? ` • Alt ${fmt(e.AbsoluteAltitude, 1)} m` : e.alt !== undefined ? ` • Alt ${fmt(e.alt, 1)} m` : ''}${e.RelativeAltitude !== undefined ? ` (relatif ${fmt(e.RelativeAltitude, 1)} m)` : ''}<br>
    ${e.GimbalPitchDegree !== undefined ? `Gimbal: yaw ${fmt(e.GimbalYawDegree, 1)}°, pitch ${fmt(e.GimbalPitchDegree, 1)}°` : 'Sudut gimbal tidak ada di XMP'}${e.focal35 ? ` • ${e.focal35} mm (35 mm eq.)` : ''}` : '—';
  const c = st.cam;
  $('#camForm').innerHTML = c ? CAMF.map(([k, l, step, d]) => `<label class="ov-row"><span>${l}</span><input type="number" step="any" data-k="${k}" value="${(+c[k]).toFixed(d)}"><span class="nud"><button data-n="${k}" data-d="-${step}">−</button><button data-n="${k}" data-d="${step}">+</button></span></label>`).join('') +
    `<p class="muted small">FOV horizontal ${fmt(CAM.fovDeg(c.f, st.w), 1)}°. Seret di foto dengan <b>Shift</b> = putar heading/pitch, <b>Alt</b> = roll.</p>` : '<p class="muted">Buka foto dulu.</p>';
  $('#camForm').querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) { st.cam[i.dataset.k] = v; redraw(); renderGcps(); saveState(); } });
  $('#camForm').querySelectorAll('button[data-n]').forEach(b => {
    let tmr = null; const go = () => { st.cam[b.dataset.n] += +b.dataset.d; $(`#camForm input[data-k="${b.dataset.n}"]`).value = (+st.cam[b.dataset.n]).toFixed(3); redraw(); renderGcps(); };
    b.onmousedown = () => { go(); tmr = setInterval(go, 90); }; b.onmouseup = b.onmouseleave = () => { if (tmr) { clearInterval(tmr); tmr = null; saveState(); } };
  });
  renderGcps(); renderLayers();
}
function renderGcps() {
  const n = st.gcps.filter(g => g.on !== false && g.X !== undefined).length;
  $('#gcpStat').textContent = n ? `${n} aktif` : '';
  const B = st.cam ? CAM.basis(st.cam) : null;
  $('#gcpList').innerHTML = st.gcps.length ? `<table class="rep small ov-gcp"><tr><th></th><th>#</th><th>X</th><th>Y</th><th>Z</th><th>Selisih</th><th></th></tr>${st.gcps.map((g, i) => {
    const q = B ? CAM.project(st.cam, [g.X, g.Y, g.Z], B) : null; const r = q ? Math.hypot(q[0] - g.u, q[1] - g.v) : null;
    return `<tr><td><input type="checkbox" data-on="${i}" ${g.on !== false ? 'checked' : ''} title="Pakai dalam perhitungan"></td><td>${i + 1}</td><td>${fmt(g.X)}</td><td>${fmt(g.Y)}</td><td>${fmt(g.Z)}</td><td class="${r == null ? '' : r < 3 ? 'good' : r < 10 ? 'warnc' : 'bad'}">${r == null ? '—' : fmt(r, 1) + ' px'}</td><td><button class="ib" data-del="${i}" title="Hapus">✕</button></td></tr>`;
  }).join('')}</table>` : `<p class="muted small">Klik <b>+ Titik kontrol</b>, klik fitur di foto (sudut bangunan, patok, ujung jalan), lalu tentukan koordinatnya: ambil dari jendela desain, klik vertex desain di foto, atau ketik. Minimal 4 titik, ideal 6–10 yang menyebar.</p>`;
  $('#gcpList').querySelectorAll('[data-on]').forEach(c => c.onchange = () => { st.gcps[+c.dataset.on].on = c.checked; renderGcps(); saveState(); });
  $('#gcpList').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { st.gcps.splice(+b.dataset.del, 1); renderGcps(); draw(); saveState(); });
  const p = st.pending;
  $('#pending').innerHTML = p ? `<div class="ov-pend"><b>Titik kontrol baru</b> di piksel ${fmt(p.u, 1)}, ${fmt(p.v, 1)}<br>Tentukan koordinat dunianya:
    <div class="btnrow"><button class="btn primary" data-a="pickMain" title="Jendela desain aktif; klik titiknya di sana (snap berlaku)">Ambil dari jendela desain</button><button class="btn" data-a="pickVtx">Klik vertex desain di foto</button><button class="btn" data-a="typeXYZ">Ketik X,Y,Z</button><button class="btn" data-a="cancelPend">Batal</button></div>
    ${p.wait === 'vtx' ? '<p class="warnc small">Klik vertex garis desain yang terlihat di foto…</p>' : p.wait === 'main' ? '<p class="warnc small">Menunggu klik di jendela desain… (Esc di sana = batal)</p>' : ''}</div>` : '';
}
function renderLayers() {
  const L = st.data ? st.data.layers : [];
  $('#layerList').innerHTML = L.length ? L.map(l => `<label class="ov-lyr ${l.visible ? '' : 'off'}"><input type="checkbox" data-ly="${l.id}" ${!st.hidden.has(l.id) && l.visible ? 'checked' : ''} ${l.visible ? '' : 'disabled title="Disembunyikan di jendela desain"'}><i style="background:${esc(l.color)}"></i>${esc(l.name)} <small class="muted">${l.items.length}</small></label>`).join('') : '<p class="muted small">Belum ada layer.</p>';
  $('#layerList').querySelectorAll('[data-ly]').forEach(c => c.onchange = () => { const id = +c.dataset.ly; c.checked ? st.hidden.delete(id) : st.hidden.add(id); redraw(); });
}

// ---------------- titik kontrol ----------------
function addGcp(X, Y, Z) {
  const p = st.pending; if (!p) return;
  st.gcps.push({ u: p.u, v: p.v, X: +X, Y: +Y, Z: +Z || 0, on: true });
  st.pending = null; renderGcps(); draw(); saveState();
  toast(`Titik kontrol ${st.gcps.length} ditambahkan${st.gcps.length >= 4 ? ' — klik Hitung kamera' : ` (perlu ${4 - st.gcps.length} lagi)`}`, 'ok');
}
function nearestVertex(sx, sy, r = 14) {
  if (!st.proj) return null; let best = null, bd = r * (devicePixelRatio || 1);
  for (const o of st.proj.items) {
    const B = CAM.basis(st.cam);
    o.it.pts.forEach(P => { const q = CAM.project(st.cam, P, B); if (!q) return; const s = toScr(q); const d = Math.hypot(s[0] - sx, s[1] - sy); if (d < bd) { bd = d; best = { P, q }; } });
  }
  return best;
}
function solve() {
  const g = st.gcps.filter(x => x.on !== false && x.X !== undefined);
  if (!st.cam) { toast('Buka foto dulu', 'warn'); return; }
  if (g.length < 3) { toast('Butuh minimal 3 titik kontrol (disarankan 6–10 yang menyebar)', 'warn'); return; }
  try {
    const r = CAM.solvePose(st.cam, g);
    st.cam = r.cam; redraw(); renderSide(); saveState();
    toast(`Kamera dihitung dari ${g.length} titik: RMS ${fmt(r.rms, 2)} px${r.fixF ? ' (panjang fokus dikunci — tambah titik ke-4 agar ikut dihitung)' : ''}`, r.rms < 5 ? 'ok' : 'warn');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------------- interaksi mouse ----------------
let drag = null;
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); const dpr = devicePixelRatio || 1, x = e.offsetX * dpr, y = e.offsetY * dpr;
  const k = Math.exp(-e.deltaY * 0.0015); const v = st.view;
  v.ox = x - (x - v.ox) * k; v.oy = y - (y - v.oy) * k; v.s *= k; draw();
}, { passive: false });
cv.addEventListener('mousedown', (e) => {
  const dpr = devicePixelRatio || 1, x = e.offsetX * dpr, y = e.offsetY * dpr;
  if (st.pending && st.pending.wait === 'vtx' && e.button === 0) {
    const h = nearestVertex(x, y); if (h) { addGcp(h.P[0], h.P[1], h.P[2]); st.hover = null; } else toast('Klik lebih dekat ke vertex garis desain', 'warn'); return;
  }
  if (st.mode === 'gcp' && e.button === 0 && !e.shiftKey && !e.altKey && st.img) {
    const q = toImg(x, y); if (q[0] < 0 || q[1] < 0 || q[0] > st.w || q[1] > st.h) return;
    st.pending = { u: q[0], v: q[1] }; renderGcps(); draw(); return;
  }
  drag = { x, y, ox: st.view.ox, oy: st.view.oy, cam: st.cam ? { ...st.cam } : null, rot: (e.shiftKey || e.altKey) && st.cam, roll: e.altKey };
});
window.addEventListener('mousemove', (e) => {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1, x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
  if (drag) {
    if (drag.rot) {
      const k = 0.05 / Math.max(0.2, st.view.s);
      if (drag.roll) st.cam.roll = drag.cam.roll + (x - drag.x) * 0.05;
      else { st.cam.yaw = drag.cam.yaw - (x - drag.x) * k * 0.2; st.cam.pitch = Math.max(-90, Math.min(30, drag.cam.pitch + (y - drag.y) * k * 0.2)); }
      redraw(); return;
    }
    st.view.ox = drag.ox + (x - drag.x); st.view.oy = drag.oy + (y - drag.y); draw(); return;
  }
  if (x >= 0 && y >= 0 && x <= cv.width && y <= cv.height && st.img) {
    const q = toImg(x, y); $('#cursor').textContent = `piksel ${q[0].toFixed(0)}, ${q[1].toFixed(0)}`;
    if (st.pending && st.pending.wait === 'vtx') { st.hover = nearestVertex(x, y); draw(); }
  }
});
window.addEventListener('mouseup', () => { if (drag && drag.rot) { renderSide(); saveState(); } drag = null; });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'f' || e.key === 'F') fit();
  if (e.key === 'Escape') { st.pending = null; st.hover = null; setMode('nav'); renderGcps(); draw(); }
});
function setMode(m) { st.mode = m; document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m)); cv.style.cursor = m === 'gcp' ? 'crosshair' : 'grab'; }
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));

// ---------------- tombol ----------------
const ACT = {
  async open() {
    const f = await api.openBinary({ title: 'Buka foto udara / drone', filters: [{ name: 'Foto', extensions: ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp'] }] });
    if (!f) return;
    const keep = st.cam && st.gcps.length && confirm('Pertahankan kamera & titik kontrol sebelumnya?');
    await loadPhoto(f, keep);
    if (!keep) { st.gcps = []; st.pending = null; renderGcps(); draw(); saveState(); }
    toast(st.exif.lat !== undefined ? 'Posisi & sudut kamera awal diambil dari EXIF/XMP — tambahkan titik kontrol untuk ketelitian' : 'Foto tanpa GPS — atur kamera manual atau pakai titik kontrol', 'ok');
  },
  solve, fit,
  exif() { if (!st.img) return; camFromExif(); renderSide(); redraw(); saveState(); },
  lookdata() { if (!st.cam) return; lookAtData(); renderSide(); redraw(); saveState(); },
  pickMain() { if (!st.pending) return; st.pending.wait = 'main'; renderGcps(); api.overlay.requestPoint(); },
  pickVtx() { if (!st.pending) return; if (!st.proj) { toast('Kamera belum ada — pakai "Ambil dari jendela desain" atau ketik koordinat', 'warn'); return; } st.pending.wait = 'vtx'; renderGcps(); },
  async typeXYZ() {
    const v = await form('Koordinat titik kontrol', [{ key: 'x', label: 'X / Easting', type: 'number', step: 'any', value: '' }, { key: 'y', label: 'Y / Northing', type: 'number', step: 'any', value: '' }, { key: 'z', label: 'Z / Elevasi', type: 'number', step: 'any', value: '' }], { okText: 'Tambah' });
    if (v && isFinite(v.x) && isFinite(v.y)) addGcp(v.x, v.y, v.z || 0);
  },
  cancelPend() { st.pending = null; st.hover = null; renderGcps(); draw(); },
  async png() {
    if (!st.img) return;
    const c = document.createElement('canvas'); c.width = st.w; c.height = st.h;
    render(c.getContext('2d'), st.w, st.h, { s: 1, ox: 0, oy: 0 }, Math.max(1, st.w / 1800), true);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let b64 = ''; for (let i = 0; i < buf.length; i += 0x8000) b64 += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const p = await api.saveFile({ defaultPath: st.imgName.replace(/\.[^.]+$/, '') + '_overlay.png', filters: [{ name: 'PNG', extensions: ['png'] }], base64: btoa(b64) });
    if (p) toast('PNG resolusi penuh disimpan', 'ok');
  }
};
document.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => ACT[b.dataset.a] && ACT[b.dataset.a]()));
$('#pending').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && ACT[b.dataset.a]) ACT[b.dataset.a](); });
for (const id of ['opLine', 'lw', 'opPhoto']) $('#' + id).oninput = (e) => { st.opts[id] = +e.target.value; draw(); saveStateSoon(); };
for (const id of ['lblSn', 'showDtm']) $('#' + id).onchange = (e) => { st.opts[id] = e.target.checked; redraw(); saveStateSoon(); };

// ---------------- sinkron dengan jendela desain ----------------
let saveT = null;
function saveStateSoon() { clearTimeout(saveT); saveT = setTimeout(saveState, 400); }
function saveState() {
  api.overlay.sendState({ photoPath: st.imgPath, photoName: st.imgName, cam: st.cam, gcps: st.gcps, opts: st.opts, hidden: [...st.hidden] });
}
api.overlay.onData(async (d) => {
  const first = !st.data;
  st.data = d; st.lastSync = new Date();
  $('#sync').innerHTML = `<span class="good">●</span> Tersinkron dengan jendela desain • ${d.layers.length} layer • ${d.layers.reduce((s, l) => s + l.items.length, 0).toLocaleString(NUM, PLAIN)} string • ${st.lastSync.toLocaleTimeString(dateLoc())}`;
  if (first && d.state) {
    const s = d.state; st.gcps = s.gcps || []; Object.assign(st.opts, s.opts || {}); st.hidden = new Set(s.hidden || []);
    for (const id of ['opLine', 'lw', 'opPhoto']) $('#' + id).value = st.opts[id];
    for (const id of ['lblSn', 'showDtm']) $('#' + id).checked = !!st.opts[id];
    if (s.photoPath) {
      const f = await api.readBinary(s.photoPath);
      if (f) { st.cam = s.cam; await loadPhoto(f, true); if (s.cam) st.cam = { ...s.cam, cx: st.w / 2, cy: st.h / 2 }; }
      else toast('Foto ' + (s.photoName || '') + ' tidak ditemukan di lokasi semula — buka ulang fotonya', 'warn');
    }
  }
  renderLayers(); redraw();
});
api.overlay.onPoint((p) => {
  if (!st.pending) return;
  if (!p) { st.pending.wait = null; renderGcps(); toast('Pengambilan titik dibatalkan', 'warn'); return; }
  addGcp(p[0], p[1], p[2]);
});
api.overlay.ready();
setMode('nav'); renderSide(); resize();
window.__ov = { st, ACT, redraw, solve, CAM, addGcp, setMode, toImg, toScr };

// bahasa tampilan: sama dengan jendela utama (localStorage 'mg-lang'); ikut berganti bila diganti di jendela utama
installErrorToast();
startAutoTranslate(document.body);
window.addEventListener('storage', (e) => { if (e.key === 'mg-lang') { setLang(e.newValue || 'id'); trDom(document.body); } });
