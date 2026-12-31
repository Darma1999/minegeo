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

// ---------- kanvas dengan geser (seret), zoom (roda) & putar ----------
// draw(ctx, T) menggambar dengan transformasi T = { s, ox, oy, r } (layar = Rot(r)·(dunia·s) + o); dunia = piksel gambar / meter
// o.rotate: seret klik kanan memutar tampilan di sekitar pusat layar. o.onDown(dunia, e, layar) → pegangan (bukan null)
// mengambil alih seretan kiri: onDragMove(pegangan, dunia, e) / onDragEnd(pegangan, dunia, e, bergeser).
class PanZoom {
  constructor(el, { draw, onClick, onMove, flipY = false, rotate = false, onDown, onDragMove, onDragEnd, onContext } = {}) {
    this.el = el; this.cv = document.createElement('canvas'); this.cv.className = 'ws-cv'; el.appendChild(this.cv);
    Object.assign(this, { draw, onClick, onMove, flipY, canRotate: rotate, onDown, onDragMove, onDragEnd, onContext });
    this.T = { s: 1, ox: 0, oy: 0, r: 0 }; this.box = null;
    let drag = null;
    const loc = (e) => { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const { x, y } = loc(e), k = Math.exp(-e.deltaY * 0.0015);
      this.T.ox = x - (x - this.T.ox) * k; this.T.oy = y - (y - this.T.oy) * k; this.T.s *= k; this.render();
    }, { passive: false });
    this.cv.addEventListener('pointerdown', (e) => {
      const p = loc(e);
      if (e.button === 0 && this.onDown) { const h = this.onDown(this.toWorld(p.x, p.y), e, p); if (h) { drag = { custom: h, x: e.clientX, y: e.clientY, moved: false, b: 0 }; this.cv.setPointerCapture(e.pointerId); return; } }
      if (e.button === 2 && this.canRotate) { const r = this.cv.getBoundingClientRect(); drag = { rot: true, a: Math.atan2(p.y - r.height / 2, p.x - r.width / 2), x: e.clientX, y: e.clientY, moved: false, b: 2 }; this.cv.setPointerCapture(e.pointerId); return; }
      if (e.button === 1 || e.button === 0) { drag = { x: e.clientX, y: e.clientY, ox: this.T.ox, oy: this.T.oy, moved: false, b: e.button }; this.cv.setPointerCapture(e.pointerId); }
    });
    this.cv.addEventListener('pointermove', (e) => {
      const p = loc(e), w = this.toWorld(p.x, p.y);
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        if (drag.moved) {
          if (drag.custom) { if (this.onDragMove) this.onDragMove(drag.custom, w, e); }
          else if (drag.rot) { const r = this.cv.getBoundingClientRect(), a = Math.atan2(p.y - r.height / 2, p.x - r.width / 2); this.rotateBy(a - drag.a); drag.a = a; }
          else { this.T.ox = drag.ox + dx; this.T.oy = drag.oy + dy; this.render(); }
        }
      }
      if (this.onMove) this.onMove(w, e, p);
    });
    this.cv.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; if (!d) return;
      const p = loc(e), w = this.toWorld(p.x, p.y);
      if (d.custom) { if (this.onDragEnd) this.onDragEnd(d.custom, w, e, d.moved); return; }
      if (d.rot && d.moved) { this._noCtx = true; return; }
      if (d.moved || d.b !== 0) return;
      if (this.onClick) this.onClick(w, e, p);
    });
    this.cv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this._noCtx) { this._noCtx = false; return; }
      const p = loc(e); if (this.onContext) this.onContext(this.toWorld(p.x, p.y), e, p);
    });
    this.cv.addEventListener('dblclick', (e) => { if (!(this.onDbl && this.onDbl(e))) this.fit(); });
    this.ro = new ResizeObserver(() => this.render()); this.ro.observe(el);
  }
  toWorld(x, y) {
    const dx = x - this.T.ox, dy = y - this.T.oy, c = Math.cos(this.T.r), s = Math.sin(this.T.r);
    const a = (dx * c + dy * s) / this.T.s, b = (-dx * s + dy * c) / this.T.s;
    return [a, this.flipY ? -b : b];
  }
  toScreen(wx, wy) {
    const a = wx * this.T.s, b = (this.flipY ? -wy : wy) * this.T.s, c = Math.cos(this.T.r), s = Math.sin(this.T.r);
    return [a * c - b * s + this.T.ox, a * s + b * c + this.T.oy];
  }
  // putar tampilan sebesar da (radian, searah jarum jam di layar) di sekitar pusat layar
  rotateBy(da) {
    const r = this.el.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2, c = Math.cos(da), s = Math.sin(da);
    const dx = this.T.ox - cx, dy = this.T.oy - cy;
    this.T.ox = cx + dx * c - dy * s; this.T.oy = cy + dx * s + dy * c; this.T.r = ((this.T.r + da) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.render();
  }
  setRotation(r) { this.rotateBy(r - this.T.r); }
  // box: [x0, y0, x1, y1] dunia (sudut putar tetap)
  fit(box = this.box) {
    if (!box) return; this.box = box;
    const r = this.el.getBoundingClientRect(), W = Math.max(50, r.width), H = Math.max(50, r.height);
    const c = Math.cos(this.T.r), s = Math.sin(this.T.r), fy = this.flipY ? -1 : 1;
    const P = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [x * c - fy * y * s, x * s + fy * y * c]);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    const bw = Math.max(1e-9, Math.max(...xs) - Math.min(...xs)), bh = Math.max(1e-9, Math.max(...ys) - Math.min(...ys));
    const pr = this.padR && W > this.padR * 1.6 ? this.padR : 0;   // panel di kanan tidak menutupi gambar
    const sc = Math.min((W - pr - 30) / bw, (H - 30) / bh);
    const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
    this.T = { s: sc, ox: (W - pr) / 2 - mx * sc, oy: H / 2 - my * sc, r: this.T.r };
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
// o: { getMarks() → [{ name, xy, on, active }], getEstimates() → [{ name, xy, src }], onPlace(xy),
//      onMoveMark(nama, xy) (penanda diseret / lingkaran perkiraan diseret = dipasang), onContext(xy, e, hit), onInfo(text) }
// Seperti Metashape: bendera hijau (penanda terpasang) dan lingkaran biru (perkiraan) dapat diseret ke tengah tanda GCP.
export class PhotoViewer {
  constructor(el, o) {
    this.o = o; this.bmp = null; this.name = ''; this.err = ''; this.drag = null;
    const inside = (w) => this.bmp && w[0] >= 0 && w[1] >= 0 && w[0] < this.bmp.width && w[1] < this.bmp.height;
    this.pz = new PanZoom(el, {
      draw: (ctx, T, W, H) => this._draw(ctx, T, W, H),
      onClick: (w, e) => { if (inside(w) && this.o.onPlace) this.o.onPlace(w, e); },
      onMove: (w, e, p) => {
        if (!this.drag) this.pz.cv.style.cursor = this.bmp && this.hit(p) ? 'move' : '';
        if (this.bmp && this.o.onInfo) this.o.onInfo(inside(w) ? `x ${nf(w[0], 1)} · y ${nf(w[1], 1)} px` : '');
      },
      // pegangan menyimpan selisih kursor ↔ titik penanda: penanda bergeser sejauh geseran kursor (tidak melompat ke kursor)
      onDown: (w, e, p) => { const h = this.bmp ? this.hit(p) : null; if (h) { this.drag = { ...h, xy: null, off: [h.xy[0] - w[0], h.xy[1] - w[1]] }; this.pz.cv.style.cursor = 'grabbing'; } return h; },
      onDragMove: (h, w) => { if (!this.drag) return; const o = this.drag.off; this.drag.xy = [Math.max(0, Math.min(this.bmp.width - 0.01, w[0] + o[0])), Math.max(0, Math.min(this.bmp.height - 0.01, w[1] + o[1]))]; this.pz.render(); },
      onDragEnd: (h, w, e, moved) => {
        const d = this.drag; this.drag = null; this.pz.cv.style.cursor = '';
        if (moved && d && d.xy) { if (this.o.onMoveMark) this.o.onMoveMark(d.name, d.xy); }
        else if (!moved && inside(w) && this.o.onPlace) this.o.onPlace(w, e, h);
        this.pz.render();
      },
      onContext: (w, e, p) => { if (this.bmp && inside(w) && this.o.onContext) this.o.onContext(w, e, this.hit(p)); }
    });
  }
  // penanda / perkiraan di bawah kursor (layar): { kind: 'mark' | 'est', name }
  hit(p) {
    const T = this.pz.T;
    let best = null, bd = Infinity;
    for (const m of (this.o.getMarks ? this.o.getMarks() : [])) {
      const x = m.xy[0] * T.s + T.ox, y = m.xy[1] * T.s + T.oy;
      // silang (±9 px) atau bendera di atasnya
      const d = Math.hypot(p.x - x, p.y - y), onFlag = p.x >= x - 2 && p.x <= x + 15 && p.y >= y - 24 && p.y <= y;
      if ((d <= 9 || onFlag) && d < bd) { bd = d; best = { kind: 'mark', name: m.name, xy: m.xy }; }
    }
    if (best) return best;
    for (const e of (this.o.getEstimates ? this.o.getEstimates() : [])) {
      const x = e.xy[0] * T.s + T.ox, y = e.xy[1] * T.s + T.oy, d = Math.hypot(p.x - x, p.y - y);
      if (d <= 22 && d < bd) { bd = d; best = { kind: 'est', name: e.name, xy: e.xy }; }
    }
    return best;
  }
  async show(pg, photo) {
    const seq = (this._seq = (this._seq || 0) + 1);
    this.name = photo.name; this.err = ''; this.loading = true; this.drag = null; this.pz.render();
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
  zoomTo(xy, scale = 1) { const r = this.pz.el.getBoundingClientRect(); this.pz.T = { s: scale, ox: r.width / 2 - xy[0] * scale, oy: r.height / 2 - xy[1] * scale, r: 0 }; this.pz.render(); }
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
    const dg = this.drag && this.drag.xy ? this.drag : null;
    // perkiraan posisi GCP (proyeksi dari hasil penyelarasan / EXIF) — lingkaran putus-putus biru
    for (const e of (this.o.getEstimates ? this.o.getEstimates() : [])) {
      if (dg && dg.kind === 'est' && dg.name === e.name) continue;
      const x = e.xy[0] * T.s + T.ox, y = e.xy[1] * T.s + T.oy, col = e.src === 'exif' ? '#c4b5fd' : e.src === 'mark' ? '#34d399' : '#60a5fa';
      // halo gelap + garis putus-putus + tanda silang, supaya terlihat di atas tanah terang maupun gelap
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke();
      ctx.setLineDash([5, 3]); ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineWidth = 1.5; ctx.beginPath();
      for (const [a, b] of [[-26, -21], [21, 26]]) { ctx.moveTo(x + a, y); ctx.lineTo(x + b, y); ctx.moveTo(x, y + a); ctx.lineTo(x, y + b); }
      ctx.stroke();
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      const lb = e.name + (e.src === 'exif' ? ' (EXIF)' : ''), tw = ctx.measureText(lb).width;
      ctx.fillStyle = 'rgba(15,23,42,.8)'; ctx.fillRect(x + 21, y + 8, tw + 8, 16);
      ctx.fillStyle = col === '#60a5fa' ? '#93c5fd' : col; ctx.fillText(lb, x + 25, y + 20);
    }
    // penanda GCP — bendera hijau (aktif: oranye); yang sedang diseret mengikuti kursor
    for (const m of (this.o.getMarks ? this.o.getMarks() : [])) {
      if (dg && dg.name === m.name) continue;
      const x = m.xy[0] * T.s + T.ox, y = m.xy[1] * T.s + T.oy;
      flag(ctx, x, y, m.active ? '#f59e0b' : m.on === false ? '#64748b' : '#22c55e', m.name);
    }
    if (dg) {
      const x = dg.xy[0] * T.s + T.ox, y = dg.xy[1] * T.s + T.oy;
      ctx.strokeStyle = 'rgba(245,158,11,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke();
      flag(ctx, x, y, '#f59e0b', dg.name);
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

// ---------- DEM (DSM / DTM) untuk identifikasi ketinggian: grid ringkas (cepat, saat kursor bergerak) + baca tepat ----------
// hasil: { sample(x, y) → Z (bilinear grid ringkas) | null, exact(x, y) → Promise<Z | null> (bilinear resolusi penuh),
//          z (Float32Array, NaN = nodata), w, h, x0, y0, sx, sy (ukuran sel bertanda), px (ukuran piksel asli), box, zr, crs }
export async function demSampler(path, api, maxSize = 1024) {
  const I = await demInfo(path, api);
  const k = Math.max(1, Math.max(I.W, I.H) / maxSize), w = Math.max(2, Math.round(I.W / k)), h = Math.max(2, Math.round(I.H / k));
  const rs = await I.tiff.readRasters({ width: w, height: h, resampleMethod: 'nearest', samples: [0] });
  const nd = I.nodata, ok = (v) => isFinite(v) && !(nd !== null && Math.abs(v - nd) < 1e-6) && v > -10000 && v < 100000;
  const z = new Float32Array(w * h);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < z.length; i++) { const v = rs[0][i]; if (ok(v)) { z[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; } else z[i] = NaN; }
  if (lo > hi) throw new Error(tr('DEM tidak berisi data (semua nodata)'));
  const x0 = I.affine[0], y0 = I.affine[3], sx = I.affine[1] * I.W / w, sy = I.affine[5] * I.H / h, pxa = I.affine[1], pya = I.affine[5];
  // sel i memuat piksel asli ±i·k (pembulatan geotiff) → pusatnya di x0 + i·sx + ½ piksel asli
  const bil = (Z, gw, gh, fx, fy) => {
    if (fx < -0.5 || fy < -0.5 || fx > gw - 0.5 || fy > gh - 0.5) return null;
    const i = Math.max(0, Math.min(gw - 2, Math.floor(fx))), j = Math.max(0, Math.min(gh - 2, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j));
    const a = Z[j * gw + i], b = Z[j * gw + i + 1], c = Z[(j + 1) * gw + i], d = Z[(j + 1) * gw + i + 1];
    if (isFinite(a) && isFinite(b) && isFinite(c) && isFinite(d)) return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    const n = [[a, (1 - u) * (1 - v)], [b, u * (1 - v)], [c, (1 - u) * v], [d, u * v]].filter(q => isFinite(q[0])).sort((p, q) => q[1] - p[1]);
    return n.length && n[0][1] > 0.25 ? n[0][0] : null;
  };
  let img0 = null;
  return {
    w, h, z, x0, y0, sx, sy, px: Math.abs(pxa), crs: I.crs, zr: [lo, hi], W: I.W, H: I.H,
    box: [Math.min(x0, x0 + pxa * I.W), Math.min(y0, y0 + pya * I.H), Math.max(x0, x0 + pxa * I.W), Math.max(y0, y0 + pya * I.H)],
    cellX: (i) => x0 + i * sx + pxa / 2, cellY: (j) => y0 + j * sy + pya / 2,
    sample: (x, y) => bil(z, w, h, (x - x0 - pxa / 2) / sx, (y - y0 - pya / 2) / sy),
    async exact(x, y) {
      const fx = (x - x0) / pxa - 0.5, fy = (y - y0) / pya - 0.5;
      if (fx < -0.5 || fy < -0.5 || fx > I.W - 0.5 || fy > I.H - 0.5) return null;
      const i = Math.max(0, Math.min(I.W - 2, Math.floor(fx))), j = Math.max(0, Math.min(I.H - 2, Math.floor(fy)));
      img0 = img0 || await I.tiff.getImage(0);
      const r = await img0.readRasters({ window: [i, j, i + 2, j + 2], samples: [0] });
      const Z = Float32Array.from(r[0], v => ok(v) ? v : NaN);
      return bil(Z, 2, 2, fx - i, fy - j);
    }
  };
}

// ---------- penampil 2D: ortofoto / DSM / DTM + posisi foto + GCP (koordinat UTM; bisa diputar) ----------
// o: { getLayer() → rasterPreview | null, getPhotos() → [{ name, x, y, sel, on }], getGcps() → [{ name, x, y, on }],
//      getPin() → { x, y } | null, onPick(name), onIdentify([x, y]), onHover([x, y]) }
// Kiri-bawah: koordinat kursor (#wsInfo); kanan-bawah: skala & rentang Z; kanan-atas: panah utara.
export class OrthoViewer {
  // o.edit (opsional): alat gambar batas { on(), down, drag, end, click, move, dbl, draw } — dipakai "Potong ortofoto"
  constructor(el, o) {
    this.o = o;
    const E = o.edit && (() => o.edit.on() ? o.edit : null);
    this.pz = new PanZoom(el, {
      flipY: true, rotate: true,
      onDown: (w, e, s) => { const t = E && E(); return t ? t.down(w, s) : null; },
      onDragMove: (h, w) => o.edit.drag(h, w), onDragEnd: (h, w, e, moved) => o.edit.end(h, w, moved),
      draw: (ctx, T, W, H) => this._draw(ctx, T, W, H),
      onClick: (w, e, s) => {
        const t = E && E(); if (t) { t.click(w, s); return; }
        let best = null, bd = 12;
        for (const p of this.o.getPhotos()) { const q = this.pz.toScreen(p.x, p.y), d = Math.hypot(q[0] - s.x, q[1] - s.y); if (d < bd) { bd = d; best = p; } }
        if (best && this.o.onPick) this.o.onPick(best.name, e);
        else if (this.o.onIdentify) this.o.onIdentify(w, e);
      },
      onMove: (w) => { const t = E && E(); if (t) t.move(w); if (this.o.onHover) this.o.onHover(w); }
    });
    this.pz.onDbl = () => { const t = E && E(); if (!t) return false; t.dbl(); return true; };
  }
  fit() {
    const L = this.o.getLayer();
    let box = L ? L.box : null;
    if (!box) { const P = this.o.getPhotos(); if (P.length) { const xs = P.map(p => p.x), ys = P.map(p => p.y); box = [Math.min(...xs) - 20, Math.min(...ys) - 20, Math.max(...xs) + 20, Math.max(...ys) + 20]; } }
    if (box) this.pz.fit(box);
  }
  rotateBy(deg) { this.pz.rotateBy(deg * Math.PI / 180); }
  north() { this.pz.setRotation(0); }
  get rotation() { return this.pz.T.r * 180 / Math.PI; }
  render() { this.pz.render(); }
  _draw(ctx, T, W, H) {
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, W, H);
    const L = this.o.getLayer();
    if (L && L.bmp) {
      const a = this.pz.toScreen(L.box[0], L.box[3]);
      ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(T.r);
      ctx.imageSmoothingEnabled = true; ctx.drawImage(L.bmp, 0, 0, (L.box[2] - L.box[0]) * T.s, (L.box[3] - L.box[1]) * T.s);
      ctx.restore();
    }
    if (this.o.edit && this.o.edit.on()) this.o.edit.draw(ctx, (p) => this.pz.toScreen(p[0], p[1]), W, H, L);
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
    const pin = this.o.getPin ? this.o.getPin() : null;
    if (pin) {
      const [x, y] = this.pz.toScreen(pin.x, pin.y);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 13); ctx.lineTo(x, y + 13); ctx.stroke();
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 13); ctx.lineTo(x, y + 13); ctx.stroke();
    }
    if (!L && !P.length) { ctx.fillStyle = '#8a9bb8'; ctx.font = '13px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tr('Belum ada ortofoto / DEM'), W / 2, H / 2); ctx.textAlign = 'left'; }
    ctx.font = '11px Segoe UI, sans-serif';
    // skala (kanan-bawah, supaya tidak menutupi koordinat kursor di kiri-bawah)
    const m = niceLen(120 / T.s), px = m * T.s, lab = m >= 1 ? `${nf(m)} m` : `${nf(m * 100)} cm`, lw = ctx.measureText(lab).width;
    const bx = W - px - lw - 30;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(bx - 6, H - 30, px + lw + 24, 22);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, H - 18); ctx.lineTo(bx, H - 14); ctx.lineTo(bx + px, H - 14); ctx.lineTo(bx + px, H - 18); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(lab, bx + px + 6, H - 10);
    if (L && L.zr) { const zt = `Z ${nf(L.zr[0], 1)} – ${nf(L.zr[1], 1)} m`, zw = ctx.measureText(zt).width; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W - zw - 20, H - 56, zw + 12, 20); ctx.fillStyle = '#fff'; ctx.fillText(zt, W - zw - 14, H - 42); }
    // panah utara (kanan-atas, di bawah tulisan "memuat…")
    const nx = W - 28, ny = 62, a = this.pz.toScreen(0, 0), b = this.pz.toScreen(0, 1), ang = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    ctx.save(); ctx.translate(nx, ny);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.fill();
    ctx.rotate(ang);
    ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(6, 2); ctx.lineTo(0, -2); ctx.lineTo(-6, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(6, 2); ctx.lineTo(0, 5); ctx.lineTo(-6, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tr('Utara').charAt(0), 0, -18); ctx.textAlign = 'left';
    ctx.restore();
  }
  destroy() { this.pz.destroy(); }
}
function niceLen(v) { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; }
