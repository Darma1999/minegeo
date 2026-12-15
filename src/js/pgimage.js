// MineGeo — Pengolah Foto Udara: gambar foto drone (thumbnail, kualitas, penampil foto dengan penanda GCP) dan
// penampil 2D ortofoto / DSM / DTM. Berjalan di jendela foto (proses renderer terpisah dari jendela utama).
import OC from '../../photogram/odmcore.js';
import { demInfo } from './demread.js';
import { t as tr, numLoc } from './i18n.js';

const nf = (v, d = 0) => (+v).toLocaleString(numLoc(), { minimumFractionDigits: d, maximumFractionDigits: d });
const isJpeg = (n) => /\.jpe?g$/i.test(n);

// ---------- foto → bitmap ----------
export async function photoBitmap(pg, path, resizeWidth) {
  const u8 = await pg.readBin(path, 300e6);
  if (!u8 || u8.ok === false) throw new Error((u8 && u8.error) || tr('Foto tidak dapat dibaca'));
  const blob = new Blob([u8], { type: 'image/jpeg' });
  return resizeWidth ? createImageBitmap(blob, { resizeWidth, resizeQuality: 'medium' }) : createImageBitmap(blob);
}
// thumbnail (JPEG ±192 px) + statistik kualitas (dari foto diperkecil 1024 px)
export async function analyzePhoto(pg, path) {
  const big = await photoBitmap(pg, path, 1024);
  const w = big.width, h = big.height;
  const cv = new OffscreenCanvas(w, h), ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(big, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  const stats = OC.imageQuality(g, w, h);
  const tw = 192, th = Math.max(1, Math.round(h * tw / w));
  const tc = new OffscreenCanvas(tw, th); tc.getContext('2d').drawImage(big, 0, 0, tw, th);
  big.close();
  const thumb = new Uint8Array(await (await tc.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
  return { stats, thumb };
}
export { isJpeg };

// ---------- kanvas dengan geser (seret) & zoom (roda) ----------
// draw(ctx, T) menggambar dengan transformasi T = { s, ox, oy } (layar = dunia·s + o); dunia = piksel gambar / meter
class PanZoom {
  constructor(el, { draw, onClick, onMove, flipY = false } = {}) {
    this.el = el; this.cv = document.createElement('canvas'); this.cv.className = 'ws-cv'; el.appendChild(this.cv);
    this.draw = draw; this.onClick = onClick; this.onMove = onMove; this.flipY = flipY;
    this.T = { s: 1, ox: 0, oy: 0 }; this.box = null;
    let drag = null;
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, k = Math.exp(-e.deltaY * 0.0015);
      this.T.ox = x - (x - this.T.ox) * k; this.T.oy = y - (y - this.T.oy) * k; this.T.s *= k; this.render();
    }, { passive: false });
    this.cv.addEventListener('pointerdown', (e) => { if (e.button === 1 || e.button === 0) { drag = { x: e.clientX, y: e.clientY, ox: this.T.ox, oy: this.T.oy, moved: false, b: e.button }; this.cv.setPointerCapture(e.pointerId); } });
    this.cv.addEventListener('pointermove', (e) => {
      const r = this.cv.getBoundingClientRect();
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; if (drag.moved) { this.T.ox = drag.ox + dx; this.T.oy = drag.oy + dy; this.render(); } }
      if (this.onMove) this.onMove(this.toWorld(e.clientX - r.left, e.clientY - r.top), e);
    });
    this.cv.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; if (!d || d.moved || d.b !== 0) return;
      const r = this.cv.getBoundingClientRect();
      if (this.onClick) this.onClick(this.toWorld(e.clientX - r.left, e.clientY - r.top), e, { x: e.clientX - r.left, y: e.clientY - r.top });
    });
    this.cv.addEventListener('dblclick', () => this.fit());
    this.ro = new ResizeObserver(() => this.render()); this.ro.observe(el);
  }
  toWorld(x, y) { return [(x - this.T.ox) / this.T.s, this.flipY ? -(y - this.T.oy) / this.T.s : (y - this.T.oy) / this.T.s]; }
  toScreen(wx, wy) { return [wx * this.T.s + this.T.ox, (this.flipY ? -wy : wy) * this.T.s + this.T.oy]; }
  // box: [x0, y0, x1, y1] dunia
  fit(box = this.box) {
    if (!box) return; this.box = box;
    const r = this.el.getBoundingClientRect(), W = Math.max(50, r.width), H = Math.max(50, r.height);
    const bw = Math.max(1e-9, box[2] - box[0]), bh = Math.max(1e-9, box[3] - box[1]);
    const s = Math.min((W - 30) / bw, (H - 30) / bh);
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
    this.T = { s, ox: W / 2 - cx * s, oy: H / 2 - (this.flipY ? -cy : cy) * s };
    this.render();
  }
  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      const r = this.el.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      if (!r.width || !r.height) return;
      if (this.cv.width !== Math.round(r.width * dpr) || this.cv.height !== Math.round(r.height * dpr)) { this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr); }
      const ctx = this.cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, r.width, r.height);
      try { this.draw(ctx, this.T, r.width, r.height); } catch (e) { console.error(e); }
    });
  }
  destroy() { this.ro.disconnect(); this.cv.remove(); }
}

// ---------- penampil foto + penanda GCP ----------
// o: { getMarks() → [{ name, xy, on, active }], getEstimates() → [{ name, xy }], onPlace(xy), onInfo(text) }
export class PhotoViewer {
  constructor(el, o) {
    this.o = o; this.bmp = null; this.name = ''; this.err = '';
    this.pz = new PanZoom(el, {
      draw: (ctx, T, W, H) => this._draw(ctx, T, W, H),
      onClick: (w, e) => { if (this.bmp && this.o.onPlace && w[0] >= 0 && w[1] >= 0 && w[0] < this.bmp.width && w[1] < this.bmp.height) this.o.onPlace(w, e); },
      onMove: (w) => { if (this.bmp && this.o.onInfo) this.o.onInfo(w[0] >= 0 && w[1] >= 0 && w[0] < this.bmp.width && w[1] < this.bmp.height ? `x ${nf(w[0], 1)} · y ${nf(w[1], 1)} px` : ''); }
    });
  }
  async show(pg, photo) {
    const seq = (this._seq = (this._seq || 0) + 1);
    this.name = photo.name; this.err = ''; this.loading = true; this.pz.render();
    try {
      if (!isJpeg(photo.name)) throw new Error(tr('Pratinjau hanya untuk foto JPG'));
      const b = await photoBitmap(pg, photo.path);
      if (seq !== this._seq) { b.close(); return; }
      if (this.bmp) this.bmp.close();
      this.bmp = b; this.loading = false;
      if (!this._keep) this.pz.fit([0, 0, b.width, b.height]); else { this.pz.box = [0, 0, b.width, b.height]; this.pz.render(); }
    } catch (e) { if (seq === this._seq) { this.err = String(e.message || e); this.loading = false; if (this.bmp) { this.bmp.close(); this.bmp = null; } this.pz.render(); } }
  }
  // zoom ke titik piksel (mis. penanda GCP) dengan skala tetap
  zoomTo(xy, scale = 1) { const r = this.pz.el.getBoundingClientRect(); this.pz.T = { s: scale, ox: r.width / 2 - xy[0] * scale, oy: r.height / 2 - xy[1] * scale }; this.pz.render(); }
  render() { this.pz.render(); }
  _draw(ctx, T, W, H) {
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, W, H);
    if (!this.bmp) {
      ctx.fillStyle = '#8a9bb8'; ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(this.err || (this.loading ? tr('Memuat foto…') : tr('Pilih foto di panel Foto (klik dua kali)')), W / 2, H / 2);
      ctx.textAlign = 'left'; return;
    }
    ctx.imageSmoothingEnabled = T.s < 2;
    ctx.drawImage(this.bmp, T.ox, T.oy, this.bmp.width * T.s, this.bmp.height * T.s);
    // perkiraan posisi GCP (proyeksi dari hasil penyelarasan) — lingkaran putus-putus biru
    for (const e of (this.o.getEstimates ? this.o.getEstimates() : [])) {
      const x = e.xy[0] * T.s + T.ox, y = e.xy[1] * T.s + T.oy;
      // halo gelap + garis biru putus-putus + tanda silang, supaya terlihat di atas tanah terang maupun gelap
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke();
      ctx.setLineDash([5, 3]); ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineWidth = 1.5; ctx.beginPath();
      for (const [a, b] of [[-26, -21], [21, 26]]) { ctx.moveTo(x + a, y); ctx.lineTo(x + b, y); ctx.moveTo(x, y + a); ctx.lineTo(x, y + b); }
      ctx.stroke();
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      const tw = ctx.measureText(e.name).width;
      ctx.fillStyle = 'rgba(15,23,42,.8)'; ctx.fillRect(x + 21, y + 8, tw + 8, 16);
      ctx.fillStyle = '#93c5fd'; ctx.fillText(e.name, x + 25, y + 20);
    }
    // penanda GCP — bendera hijau (aktif: oranye)
    for (const m of (this.o.getMarks ? this.o.getMarks() : [])) {
      const x = m.xy[0] * T.s + T.ox, y = m.xy[1] * T.s + T.oy;
      flag(ctx, x, y, m.active ? '#f59e0b' : m.on === false ? '#64748b' : '#22c55e', m.name);
    }
  }
  destroy() { if (this.bmp) this.bmp.close(); this.pz.destroy(); }
}
function flag(ctx, x, y, col, label) {
  ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 22); ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 13, y - 18); ctx.lineTo(x, y - 14); ctx.closePath(); ctx.fill();
  if (label) {
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    const w = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x + 15, y - 30, w + 8, 17);
    ctx.fillStyle = col; ctx.fillText(label, x + 19, y - 17);
  }
}

// ---------- raster (ortofoto / DSM / DTM) → gambar pratinjau ----------
// hasil: { bmp, box: [x0, y0, x1, y1] (UTM), crs, kind, zr: [zmin, zmax] }
export async function rasterPreview(path, api, kind, maxSize = 2048) {
  const I = await demInfo(path, api);
  const k = Math.max(1, Math.max(I.W, I.H) / maxSize), w = Math.max(1, Math.round(I.W / k)), h = Math.max(1, Math.round(I.H / k));
  const im = await I.tiff.getImage(0), spp = im.getSamplesPerPixel();
  const img = new ImageData(w, h);
  const D = img.data;
  let zr = null;
  if (kind === 'ortho') {
    const rs = await I.tiff.readRasters({ width: w, height: h, resampleMethod: 'nearest', samples: spp >= 4 ? [0, 1, 2, 3] : spp >= 3 ? [0, 1, 2] : [0], interleave: false });
    for (let i = 0; i < w * h; i++) {
      const r = rs[0][i], g = spp >= 3 ? rs[1][i] : r, b = spp >= 3 ? rs[2][i] : r, a = spp >= 4 ? rs[3][i] : (r || g || b ? 255 : 0);
      D[4 * i] = r; D[4 * i + 1] = g; D[4 * i + 2] = b; D[4 * i + 3] = a;
    }
  } else {
    const rs = await I.tiff.readRasters({ width: w, height: h, resampleMethod: 'nearest', samples: [0] });
    const z = rs[0], nd = I.nodata, ok = (v) => isFinite(v) && !(nd !== null && Math.abs(v - nd) < 1e-6) && v > -10000 && v < 100000;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < z.length; i++) if (ok(z[i])) { if (z[i] < lo) lo = z[i]; if (z[i] > hi) hi = z[i]; }
    if (lo > hi) throw new Error(tr('DEM tidak berisi data (semua nodata)'));
    zr = [lo, hi];
    // warna ketinggian (biru → hijau → kuning → merah) × bayangan bukit (cahaya dari barat laut)
    const px = Math.abs(I.affine[1]) * I.W / w, py = Math.abs(I.affine[5]) * I.H / h;
    const ramp = [[0, [43, 131, 186]], [0.25, [128, 191, 172]], [0.5, [199, 233, 173]], [0.75, [253, 174, 97]], [1, [215, 25, 28]]];
    const col = (t) => { for (let j = 1; j < ramp.length; j++) if (t <= ramp[j][0]) { const [a, ca] = ramp[j - 1], [b, cb] = ramp[j], u = (t - a) / (b - a || 1); return ca.map((c, q) => c + (cb[q] - c) * u); } return ramp[ramp.length - 1][1]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = z[i]; if (!ok(v)) continue;
      const zx = (at(z, w, h, x + 1, y, v, ok) - at(z, w, h, x - 1, y, v, ok)) / (2 * px), zy = (at(z, w, h, x, y + 1, v, ok) - at(z, w, h, x, y - 1, v, ok)) / (2 * py);
      const nx = -zx, ny = zy, nz = 1, L = Math.hypot(nx, ny, nz), sh = Math.max(0, (nx * -0.5 + ny * 0.5 + nz * 0.7071) / L / 1.0);
      const c = col((v - lo) / (hi - lo || 1)), m = 0.45 + 0.55 * sh;
      D[4 * i] = c[0] * m; D[4 * i + 1] = c[1] * m; D[4 * i + 2] = c[2] * m; D[4 * i + 3] = 255;
    }
  }
  const bmp = await createImageBitmap(img);
  const x0 = I.affine[0], y0 = I.affine[3], x1 = x0 + I.affine[1] * I.W, y1 = y0 + I.affine[5] * I.H;
  return { bmp, box: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], crs: I.crs, kind, zr, W: I.W, H: I.H, gsd: Math.abs(I.affine[1]) };
}
const at = (z, w, h, x, y, def, ok) => { if (x < 0 || y < 0 || x >= w || y >= h) return def; const v = z[y * w + x]; return ok(v) ? v : def; };

// ---------- penampil 2D: ortofoto / DSM / DTM + posisi foto + GCP (koordinat UTM, utara ke atas) ----------
// o: { getLayer() → rasterPreview | null, getPhotos() → [{ name, x, y, sel, on }], getGcps() → [{ name, x, y, on }], onPick(name), onInfo(text) }
export class OrthoViewer {
  constructor(el, o) {
    this.o = o;
    this.pz = new PanZoom(el, {
      flipY: true,
      draw: (ctx, T, W, H) => this._draw(ctx, T, W, H),
      onClick: (w, e, s) => {
        let best = null, bd = 12;
        for (const p of this.o.getPhotos()) { const q = this.pz.toScreen(p.x, p.y), d = Math.hypot(q[0] - s.x, q[1] - s.y); if (d < bd) { bd = d; best = p; } }
        if (best && this.o.onPick) this.o.onPick(best.name, e);
      },
      onMove: (w) => { if (this.o.onInfo) this.o.onInfo(`E ${nf(w[0], 2)} · N ${nf(w[1], 2)}`); }
    });
  }
  fit() {
    const L = this.o.getLayer();
    let box = L ? L.box : null;
    if (!box) { const P = this.o.getPhotos(); if (P.length) { const xs = P.map(p => p.x), ys = P.map(p => p.y); box = [Math.min(...xs) - 20, Math.min(...ys) - 20, Math.max(...xs) + 20, Math.max(...ys) + 20]; } }
    if (box) this.pz.fit(box);
  }
  render() { this.pz.render(); }
  _draw(ctx, T, W, H) {
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, W, H);
    const L = this.o.getLayer();
    if (L && L.bmp) {
      const a = this.pz.toScreen(L.box[0], L.box[3]), b = this.pz.toScreen(L.box[2], L.box[1]);
      ctx.imageSmoothingEnabled = true; ctx.drawImage(L.bmp, a[0], a[1], b[0] - a[0], b[1] - a[1]);
    }
    const P = this.o.getPhotos();
    ctx.lineWidth = 1;
    for (const p of P) {
      const [x, y] = this.pz.toScreen(p.x, p.y);
      ctx.fillStyle = p.sel ? '#f59e0b' : p.on === false ? '#64748b' : p.aligned === false ? '#fb7185' : '#3b82f6';
      ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.rect(x - 4, y - 3, 8, 6); ctx.fill(); ctx.stroke();
    }
    for (const g of this.o.getGcps()) {
      const [x, y] = this.pz.toScreen(g.x, g.y);
      flag(ctx, x, y, g.on === false ? '#64748b' : g.active ? '#f59e0b' : '#22c55e', g.name);
    }
    if (!L && !P.length) { ctx.fillStyle = '#8a9bb8'; ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tr('Belum ada ortofoto / DEM'), W / 2, H / 2); ctx.textAlign = 'left'; }
    // skala
    const m = niceLen(120 / T.s), px = m * T.s;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(10, H - 30, px + 70, 22);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(16, H - 14); ctx.lineTo(16 + px, H - 14); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '11px Segoe UI, sans-serif'; ctx.fillText(m >= 1 ? `${nf(m)} m` : `${nf(m * 100)} cm`, 22 + px, H - 10);
    if (L && L.zr) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W - 150, 8, 142, 20); ctx.fillStyle = '#fff'; ctx.fillText(`Z ${nf(L.zr[0], 1)} – ${nf(L.zr[1], 1)} m`, W - 144, 22); }
  }
  destroy() { this.pz.destroy(); }
}
function niceLen(v) { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; }
