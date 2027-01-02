// MineGeo — Pengolah Foto Udara: raster resolusi asli di tab Ortho.
// Pratinjau (maks. ±2048 piksel) hanya alas; begitu diperbesar, petak 512 piksel dibaca langsung dari GeoTIFF pada tingkat resolusi
// yang sesuai layar sampai piksel ASLI berkas — jadi yang terlihat sama dengan hasil ODM, bukan gambar yang dikecilkan.
import { t as tr } from './i18n.js';
import { TilePool, tileBudget } from './imgtiles.js';

const T = 512, MAXLOAD = 4;
const RAMP = [[0, [43, 131, 186]], [0.25, [128, 191, 172]], [0.5, [199, 233, 173]], [0.75, [253, 174, 97]], [1, [215, 25, 28]]];
const col = (t) => { for (let j = 1; j < RAMP.length; j++) if (t <= RAMP[j][0]) { const [a, ca] = RAMP[j - 1], [b, cb] = RAMP[j], u = Math.max(0, (t - a) / (b - a || 1)); return [ca[0] + (cb[0] - ca[0]) * u, ca[1] + (cb[1] - ca[1]) * u, ca[2] + (cb[2] - ca[2]) * u]; } return RAMP[RAMP.length - 1][1]; };
const LUT = (() => { const a = new Float32Array(3 * 1025); for (let i = 0; i <= 1024; i++) a.set(col(i / 1024), 3 * i); return a; })();
export const demOk = (nd) => (v) => isFinite(v) && !(nd !== null && Math.abs(v - nd) < 1e-6) && v > -10000 && v < 100000;

// DEM → RGBA: warna ketinggian (biru → hijau → kuning → merah) × bayangan bukit (cahaya dari barat laut)
// win = [x, y, w, h] bagian yang ditulis (tepi di luarnya hanya untuk menghitung kemiringan)
export function shadeDem(z, w, h, px, py, zr, ok, win = [0, 0, w, h]) {
  const [x0, y0, ow, oh] = win, D = new Uint8ClampedArray(ow * oh * 4), [lo, hi] = zr, k = 1024 / (hi - lo || 1);
  const at = (x, y, d) => { if (x < 0 || y < 0 || x >= w || y >= h) return d; const v = z[y * w + x]; return ok(v) ? v : d; };
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const X = x + x0, Y = y + y0, v = z[Y * w + X]; if (!ok(v)) continue;
    const zx = (at(X + 1, Y, v) - at(X - 1, Y, v)) / (2 * px), zy = (at(X, Y + 1, v) - at(X, Y - 1, v)) / (2 * py);
    const sh = Math.max(0, (zx * 0.5 + zy * 0.5 + 0.7071) / Math.hypot(zx, zy, 1)), m = 0.45 + 0.55 * sh, c = 3 * Math.max(0, Math.min(1024, Math.round((v - lo) * k))), i = 4 * (y * ow + x);
    D[i] = LUT[c] * m; D[i + 1] = LUT[c + 1] * m; D[i + 2] = LUT[c + 2] * m; D[i + 3] = 255;
  }
  return D;
}
export const rgbSamples = (spp) => spp >= 4 ? [0, 1, 2, 3] : spp >= 3 ? [0, 1, 2] : [0];
export function rgbaOf(rs, n, spp) {
  const D = new Uint8ClampedArray(n * 4);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rs[0][i], g = spp >= 3 ? rs[1][i] : r, b = spp >= 3 ? rs[2][i] : r;
    D[j] = r; D[j + 1] = g; D[j + 2] = b; D[j + 3] = spp >= 4 ? rs[3][i] : (r || g || b ? 255 : 0);
  }
  return D;
}

// simpanan bersama semua lapisan (ortofoto, DSM, DTM, versi potong): yang sudah dibaca tidak dibaca lagi selama jatah memori cukup
const POOL = new TilePool(tileBudget(typeof window !== 'undefined' && window.mg ? window.mg.ramGB : 0)); let NO = 0;
export const poolInfo = () => ({ tiles: POOL.m.size, mb: Math.round(POOL.bytes / 1048576), limitMB: Math.round(POOL.limit / 1048576) });
// I: demInfo · baseK: piksel asli per piksel pratinjau · zr: rentang Z (DEM) · onTile(): gambar ulang
export class RasterTiles {
  constructor(I, kind, { baseK, zr = null } = {}) {
    Object.assign(this, { I, kind, baseK, zr, onTile: null, pre: `${++NO}|`, reads: 0, mine: new Map(), want: [], load: new Set(), bad: new Set(), closed: false, levels: null, tick: 0, k: -1 });
    this.ready = this._levels().catch(e => { console.warn('petak ortho', e); this.levels = []; }).then(() => { if (this.onTile) this.onTile(); });
  }
  async _levels() {
    const { tiff, W, H } = this.I, n = await tiff.getImageCount(), L = [];
    for (let i = 0; i < n; i++) {
      const im = await tiff.getImage(i), w = im.getWidth(), h = im.getHeight();
      let st = 0; try { st = +(im.fileDirectory.getValue ? im.fileDirectory.getValue('NewSubfileType') : im.fileDirectory.NewSubfileType) || 0; } catch { }
      if (i && ((st & 4) || w > W || Math.abs(w / h - W / H) > 0.03 * (W / H))) continue;      // topeng / bukan overview
      L.push({ im, w, h, spp: im.getSamplesPerPixel() });
    }
    this.levels = L.sort((a, b) => b.w - a.w);
  }
  // tingkat 2^k (piksel asli per piksel petak) → overview terkecil yang masih cukup rapat
  _level(k) {
    const { W, H } = this.I, L0 = this.levels; if (!L0 || !L0.length) return null;
    let L = L0[0]; for (const q of L0) if (q.w >= W / 2 ** k * 0.98) L = q;
    const r = 2 ** Math.max(0, Math.round(Math.log2(L.w * 2 ** k / W)));
    return r > 4 ? null : { L, r, span: T * r, fx: W / L.w, fy: H / L.h };        // tanpa overview: terlalu banyak yang harus dibaca
  }
  // nps: piksel asli per piksel layar · box: [x0, y0, x1, y1] piksel asli yang terlihat → true bila semua petaknya sudah ada
  draw(ctx, nps, box) {
    const { W, H } = this.I; this.tick++; POOL.tick(); this.want = [];
    const k = Math.max(0, Math.floor(Math.log2(Math.max(1e-6, nps)) + 0.05)); this.k = k;
    if (this.closed || 2 ** k >= this.baseK * 0.99) return true;
    if (!this.levels) return false;      // tingkat resolusi masih dibaca: baru pratinjau yang tampil (onTile menggambar ulang begitu siap)
    const V = this._level(k); if (!V) return true;
    const sx = V.span * V.fx, sy = V.span * V.fy, nx = Math.ceil(V.L.w / V.span), ny = Math.ceil(V.L.h / V.span);
    const i0 = Math.max(0, Math.floor(box[0] / sx)), i1 = Math.min(nx - 1, Math.floor(box[2] / sx)), j0 = Math.max(0, Math.floor(box[1] / sy)), j1 = Math.min(ny - 1, Math.floor(box[3] / sy));
    if (i1 < i0 || j1 < j0 || box[2] < 0 || box[3] < 0 || box[0] > W || box[1] > H) return true;
    // petak dari tingkat lain (lebih kasar dulu) mengisi yang belum terbaca
    const seen = [...this.mine.values()].filter(q => q.k !== k && q.x < box[2] && q.y < box[3] && q.x + q.w > box[0] && q.y + q.h > box[1]).sort((a, b) => b.k - a.k);
    const now = [], cx = (box[0] + box[2]) / 2 / sx - 0.5, cy = (box[1] + box[3]) / 2 / sy - 0.5;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = `${k}/${i}/${j}`, q = POOL.get(this.pre + key);
      if (q) now.push(q); else if (!this.bad.has(key)) this.want.push({ key, k, i, j, V, d: Math.hypot(i - cx, j - cy) });
    }
    if (this.want.length) { for (const q of seen) if (q.k > k) ctx.drawImage(POOL.get(this.pre + q.key).bmp, q.x, q.y, q.w, q.h); for (const q of seen.reverse()) if (q.k < k && k - q.k <= 2) ctx.drawImage(POOL.get(this.pre + q.key).bmp, q.x, q.y, q.w, q.h); }      // zoom out: petak yang lebih tajam
    ctx.imageSmoothingEnabled = nps > 0.5 * 2 ** k;       // diperbesar ≥ 2×: piksel asli apa adanya, tidak dihaluskan
    for (const q of now) ctx.drawImage(q.bmp, q.x, q.y, q.w, q.h);
    this.want.sort((a, b) => a.d - b.d); this._pump();
    return !this.want.length;
  }
  _pump() {
    while (!this.closed && this.load.size < MAXLOAD) {
      const t = this.want.find(q => !this.load.has(q.key) && !this.mine.has(q.key) && !this.bad.has(q.key)); if (!t) return;
      this.load.add(t.key);
      this._read(t).then(q => {
        if (this.closed) { q.bmp.close(); return; }
        this.reads++; this.mine.set(t.key, q); POOL.set(this.pre + t.key, Object.assign(q, { key: t.key, bytes: q.bmp.width * q.bmp.height * 4, free: () => { q.bmp.close(); this.mine.delete(t.key); } }));
      }, (e) => { if (!this.closed) { this.bad.add(t.key); console.warn('petak ortho', t.key, e); } })
        .finally(() => { this.load.delete(t.key); if (this.closed) return; if (this.onTile) this.onTile(); this._pump(); });
    }
  }
  async _read({ k, i, j, V }) {
    const { L, r, span, fx, fy } = V, dem = this.kind !== 'ortho', m = dem ? r : 0;
    // satu piksel tumpang tindih ke petak kanan / bawah supaya tidak ada garis sambungan
    const x0 = i * span, y0 = j * span, x1 = Math.min(L.w, x0 + span + r), y1 = Math.min(L.h, y0 + span + r), ow = Math.ceil((x1 - x0) / r), oh = Math.ceil((y1 - y0) / r);
    const ax = Math.max(0, x0 - m), ay = Math.max(0, y0 - m), bx = Math.min(L.w, x1 + m), by = Math.min(L.h, y1 + m), w = Math.ceil((bx - ax) / r), h = Math.ceil((by - ay) / r);
    const o = { window: [ax, ay, bx, by], samples: dem ? [0] : rgbSamples(L.spp), interleave: false }; if (r > 1) Object.assign(o, { width: w, height: h, resampleMethod: 'nearest' });
    const rs = await L.im.readRasters(o);
    const D = dem ? shadeDem(rs[0], w, h, Math.abs(this.I.affine[1]) * fx * r, Math.abs(this.I.affine[5]) * fy * r, this.zr, demOk(this.I.nodata), [(x0 - ax) / r, (y0 - ay) / r, ow, oh]) : rgbaOf(rs, w * h, L.spp);
    const bmp = await createImageBitmap(new ImageData(D, ow, oh), { premultiplyAlpha: 'default' });
    return { bmp, k, x: x0 * fx, y: y0 * fy, w: ow * r * fx, h: oh * r * fy };
  }
  close() { this.closed = true; this.want = []; POOL.drop(this.pre); }
}
export const resText = (gsd, nf) => gsd >= 1 ? tr('{a} m/piksel', { a: nf(gsd, 2) }) : tr('{a} cm/piksel', { a: nf(gsd * 100, gsd < 0.1 ? 1 : 0) });
