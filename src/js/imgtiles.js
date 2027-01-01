// MineGeo - simpanan petak citra resolusi tinggi (jendela utama & tab Ortho Pengolah Foto Udara).
// Yang sudah pernah dibaca TIDAK dibaca lagi: petak tetap di memori saat zoom out / digeser, dan baru dilepas bila jatah
// memori habis — dimulai dari yang paling lama tidak terlihat. Modul murni (tanpa DOM), diuji di tests/accuracy.mjs bagian 76.
export const T = 512;

// jatah memori petak: 20 % RAM, minimal 384 MB, maksimal 3 GB
export function tileBudget(ramGB) { const g = ramGB > 0 ? ramGB : 8; return Math.round(Math.max(384, Math.min(3072, g * 1024 * 0.2))) * 1048576; }

// simpanan bersama untuk semua citra. Nilai: { bytes, free?() }. tick() dipanggil tiap gambar ulang; yang dipakai pada tick ini tidak dibuang
export class TilePool {
  constructor(limit) { this.limit = limit; this.bytes = 0; this.m = new Map(); this.now = 0; }
  tick() { this.now++; }
  has(k) { return this.m.has(k); }
  peek(k) { return this.m.get(k); }
  // Map menjaga urutan sisip → yang baru dipakai dipindah ke belakang (terlama di depan)
  get(k) { const v = this.m.get(k); if (v) { if (v.t !== this.now) { v.t = this.now; this.m.delete(k); this.m.set(k, v); } } return v; }
  set(k, v) { this.delete(k); v.t = this.now; this.m.set(k, v); this.bytes += v.bytes; this.trim(); return v; }
  delete(k) { const v = this.m.get(k); if (!v) return; this.m.delete(k); this.bytes -= v.bytes; v.free && v.free(); }
  drop(prefix) { for (const k of [...this.m.keys()]) if (k.startsWith(prefix)) this.delete(k); }
  trim() { if (this.bytes <= this.limit) return; for (const [k, v] of this.m) { if (this.bytes <= this.limit || v.t === this.now) break; this.delete(k); } }
}

/* Susunan petak satu citra ("piramida"). Tingkat l: makin kecil makin tajam; petak (l, i, j) menutup 2×2 petak (l − 1).
   pyr = { min, max, cell(l, i, j) → null | { l, i, j, key, x, y, w, h (luas tekstur, piksel citra), r: [x0, y0, x1, y1] (bagian yang digambar) } } */
export const kids = (c) => [[c.i * 2, c.j * 2], [c.i * 2 + 1, c.j * 2], [c.i * 2, c.j * 2 + 1], [c.i * 2 + 1, c.j * 2 + 1]];
export function kidCells(pyr, c) { return c.l > pyr.min ? kids(c).map(([i, j]) => pyr.cell(c.l - 1, i, j)).filter(Boolean) : []; }
// petak bisa disusun dari anak-anaknya di memori (tanpa membaca berkas)?
export function canMake(pyr, c, has, depth = 3) {
  if (has(c.key)) return true; if (!depth) return false; const K = kidCells(pyr, c); return K.length > 0 && K.every(k => canMake(pyr, k, has, depth - 1));
}
// Apa yang digambar untuk petak-petak tujuan: petaknya sendiri; kalau belum ada, petak yang lebih tajam (sesudah zoom out);
// kalau belum ada juga, bagian dari petak yang lebih kasar. Hasil tidak pernah saling menutupi. → [{ t: petak tekstur, c: petak yang diisi }]
export function cover(pyr, cells, has) {
  const out = []; let full = true;
  const fine = (c, d, acc) => { if (has(c.key)) { acc.push({ t: c, c }); return true; } if (!d) return false; const K = kidCells(pyr, c); if (!K.length) return false; let all = true; for (const k of K) if (!fine(k, d - 1, acc)) all = false; return all; };
  for (const c of cells) {
    if (has(c.key)) { out.push({ t: c, c }); continue; }
    const f = []; if (fine(c, 2, f)) { out.push(...f); continue; }
    let a = null; for (let l = c.l + 1, i = c.i >> 1, j = c.j >> 1; l <= pyr.max; l++, i >>= 1, j >>= 1) { const q = pyr.cell(l, i, j); if (q && has(q.key)) { a = q; break; } }
    if (a) out.push({ t: a, c }); else { full = false; out.push(...f); }
  }
  return { list: out, full };
}
// petak tujuan dalam kotak [x0, y0, x1, y1] (piksel citra) pada tingkat l; urut dari tengah. m = tambahan petak di tepi (dibaca belakangan)
export function cellsIn(pyr, l, box, m = 0) {
  const [i0, j0, i1, j1] = pyr.range(l, box), out = [], cx = (i0 + i1) / 2, cy = (j0 + j1) / 2;
  for (let j = j0 - m; j <= j1 + m; j++) for (let i = i0 - m; i <= i1 + m; i++) { const c = pyr.cell(l, i, j); if (c) out.push({ ...c, edge: i < i0 || i > i1 || j < j0 || j > j1, d: Math.hypot(i - cx, j - cy) }); }
  return out.sort((a, b) => a.edge - b.edge || a.d - b.d);
}

// GeoTIFF: tingkat 2^k (piksel asli per piksel petak) dari overview terkecil yang masih cukup rapat. L = [{ w, h, … }] urut dari terbesar
export function tiffPyramid(W, H, L, baseK) {
  const max = Math.max(-1, Math.ceil(Math.log2(Math.max(1, baseK * 0.99))) - 1), V = [];
  for (let k = 0; k <= max; k++) { let q = L[0]; for (const o of L) if (o.w >= W / 2 ** k * 0.98) q = o; const r = 2 ** Math.max(0, Math.round(Math.log2(q.w * 2 ** k / W))); V.push({ L: q, r, span: T * r, fx: W / q.w, fy: H / q.h, nx: Math.ceil(q.w / (T * r)), ny: Math.ceil(q.h / (T * r)) }); }
  return {
    min: 0, max, V,
    cell(l, i, j) {
      const v = V[l]; if (!v || i < 0 || j < 0 || i >= v.nx || j >= v.ny) return null; const x0 = i * v.span, y0 = j * v.span, x1 = Math.min(v.L.w, x0 + v.span), y1 = Math.min(v.L.h, y0 + v.span);
      const x = x0 * v.fx, y = y0 * v.fy, w = (x1 - x0) * v.fx, h = (y1 - y0) * v.fy; return { l, i, j, key: `${l}/${i}/${j}`, win: [x0, y0, x1, y1], tw: Math.ceil((x1 - x0) / v.r), th: Math.ceil((y1 - y0) / v.r), x, y, w, h, r: [x, y, Math.min(W, x + w), Math.min(H, y + h)] };
    },
    range(l, b) { const v = V[l], sx = v.span * v.fx, sy = v.span * v.fy; return [Math.max(0, Math.floor(b[0] / sx)), Math.max(0, Math.floor(b[1] / sy)), Math.min(v.nx - 1, Math.floor(b[2] / sx)), Math.min(v.ny - 1, Math.floor(b[3] / sy))]; },
    level(nps) { return Math.max(0, Math.floor(Math.log2(Math.max(1e-6, nps)) + 0.05)); },
    // piksel yang harus dibuka untuk satu petak (tanpa overview, tingkat kasar mahal; bentuk strip selalu selebar citra)
    cost(l) { const v = V[l]; return v.L.tiled === false ? v.L.w * v.span / Math.max(1, v.nx) : v.span * v.span; }
  };
}
// satelit (XYZ): petak 512 = 2×2 petak 256 pada zoom z; tingkat l = −z. Koordinat piksel = piksel citra dasar (zoom q.z, mulai petak q.x0, q.y0)
export function xyzPyramid(q, W, H, zmax) {
  const S = (l) => 2 ** (-l - q.z);
  return {
    min: -zmax, max: -(q.z + 1),
    cell(l, i, j) {
      if (l < -zmax || l > -(q.z + 1)) return null; const s = S(l), w = T / s, x = i * w - q.x0 * 256, y = j * w - q.y0 * 256, r = [Math.max(0, x), Math.max(0, y), Math.min(W, x + w), Math.min(H, y + w)];
      return r[2] - r[0] > 1e-6 && r[3] - r[1] > 1e-6 ? { l, i, j, key: `${l}/${i}/${j}`, tw: T, th: T, x, y, w, h: w, r } : null;
    },
    range(l, b) { const w = T / S(l), X = q.x0 * 256, Y = q.y0 * 256; return [Math.floor((Math.max(0, b[0]) + X) / w), Math.floor((Math.max(0, b[1]) + Y) / w), Math.floor((Math.min(W, b[2]) + X - 1e-6) / w), Math.floor((Math.min(H, b[3]) + Y - 1e-6) / w)]; },
    level(nps) { return Math.max(-zmax, -(q.z + Math.max(0, Math.ceil(-Math.log2(Math.max(1e-9, nps)) - 0.05)))); },
    cost() { return 0; }
  };
}

// petak setengah resolusi dari anak-anaknya. kid = [{ dx, dy (letak di kanvas 2× petak), w, h, data }]; rata-rata berbobot alfa
export function halve(kid, tw, th) {
  const D = new Uint8Array(tw * th * 4), at = (q, x, y) => { x -= q.dx; y -= q.dy; return x < 0 || y < 0 || x >= q.w || y >= q.h ? -1 : (y * q.w + x) * 4; };
  for (const q of kid) {
    const x0 = q.dx >> 1, y0 = q.dy >> 1, x1 = Math.min(tw, (q.dx + q.w + 1) >> 1), y1 = Math.min(th, (q.dy + q.h + 1) >> 1), S = q.data;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0; for (let k = 0; k < 4; k++) { const p = at(q, 2 * x + (k & 1), 2 * y + (k >> 1)); if (p < 0) continue; const w = S[p + 3]; r += S[p] * w; g += S[p + 1] * w; b += S[p + 2] * w; a += w; n++; }
      const o = (y * tw + x) * 4; if (a) { D[o] = r / a + 0.5; D[o + 1] = g / a + 0.5; D[o + 2] = b / a + 0.5; D[o + 3] = a / n + 0.5; }
    }
  }
  return D;
}

// segitiga DTM per kotak, supaya petak drape tidak menyisir seluruh permukaan
export class TriBins {
  constructor(dtm) {
    const P = dtm.pts, F = dtm.tris, nT = F.length / 3 | 0; this.nT = nT; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const n = this.n = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(nT / 8)))); this.x0 = x0; this.y0 = y0; this.sx = (x1 - x0) / n || 1; this.sy = (y1 - y0) / n || 1;
    const c = (v, o, s) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / s))), box = new Uint16Array(nT * 4), cnt = new Uint32Array(n * n + 1);
    for (let t = 0; t < nT; t++) { const a = P[F[3 * t]], b = P[F[3 * t + 1]], d = P[F[3 * t + 2]], o = 4 * t; box[o] = c(Math.min(a[0], b[0], d[0]), x0, this.sx); box[o + 1] = c(Math.min(a[1], b[1], d[1]), y0, this.sy); box[o + 2] = c(Math.max(a[0], b[0], d[0]), x0, this.sx); box[o + 3] = c(Math.max(a[1], b[1], d[1]), y0, this.sy); for (let j = box[o + 1]; j <= box[o + 3]; j++) for (let i = box[o]; i <= box[o + 2]; i++) cnt[j * n + i + 1]++; }
    for (let i = 0; i < n * n; i++) cnt[i + 1] += cnt[i]; const at = cnt.slice(), L = new Uint32Array(cnt[n * n]);
    for (let t = 0; t < nT; t++) { const o = 4 * t; for (let j = box[o + 1]; j <= box[o + 3]; j++) for (let i = box[o]; i <= box[o + 2]; i++) L[at[j * n + i]++] = t; }
    this.start = cnt; this.L = L; this.mark = new Uint32Array(nT); this.stamp = 0; this.dtm = dtm;
  }
  // segitiga yang kotaknya bersinggungan dengan b = [x0, y0, x1, y1]
  query(b) {
    const { n, dtm: { pts: P, tris: F } } = this, out = [], s = ++this.stamp, c = (v, o, d) => Math.floor((v - o) / d), i0 = Math.max(0, c(b[0], this.x0, this.sx)), i1 = Math.min(n - 1, c(b[2], this.x0, this.sx)), j0 = Math.max(0, c(b[1], this.y0, this.sy)), j1 = Math.min(n - 1, c(b[3], this.y0, this.sy));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = this.start[j * n + i]; k < this.start[j * n + i + 1]; k++) {
      const t = this.L[k]; if (this.mark[t] === s) continue; this.mark[t] = s; const p = P[F[3 * t]], q = P[F[3 * t + 1]], r = P[F[3 * t + 2]];
      if (Math.max(p[0], q[0], r[0]) < b[0] || Math.min(p[0], q[0], r[0]) > b[2] || Math.max(p[1], q[1], r[1]) < b[1] || Math.min(p[1], q[1], r[1]) > b[3]) continue; out.push(t);
    }
    return out;
  }
}
