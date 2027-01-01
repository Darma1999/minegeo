// Penulis GeoTIFF RGB besar untuk uji: petak 512, deflate, dengan atau tanpa overview, atau berbentuk strip. Warna = fungsi posisi (bisa diperiksa).
import fs from 'fs';
import zlib from 'zlib';
export const warna = (x, y) => [(x >> 4) & 255, (y >> 4) & 255, ((x >> 6) ^ (y >> 6)) & 1 ? 220 : 60];
export function tulisTiff(file, W, H, o = {}) {
  const T = 512, x0 = o.x ?? 538000, y0 = o.y ?? 9935000, gsd = o.gsd || 0.05, fd = fs.openSync(file, 'w'), ifds = []; let pos = 8; fs.writeSync(fd, Buffer.alloc(8), 0, 8, 0);
  const put = (b) => { const p = pos; fs.writeSync(fd, b, 0, b.length, p); pos += b.length + (b.length & 1); return p; };
  for (let k = 0, w = W, h = H; k === 0 || (o.overview !== false && !o.strip && Math.max(w, h) > 256); k++, w = Math.max(1, Math.floor(W / 2 ** k)), h = Math.max(1, Math.floor(H / 2 ** k))) {
    const off = [], len = [], bw = o.strip ? w : T, bh = o.strip ? 64 : T, nx = o.strip ? 1 : Math.ceil(w / T), ny = Math.ceil(h / bh), s = 2 ** k;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const rows = o.strip ? Math.min(bh, h - j * bh) : bh, b = Buffer.alloc(bw * rows * 3); let q = 0;
      for (let y = 0; y < rows; y++) for (let x = 0; x < bw; x++) { const X = (i * bw + x) * s, Y = (j * bh + y) * s; b[q++] = (X >> 4) & 255; b[q++] = (Y >> 4) & 255; b[q++] = ((X >> 6) ^ (Y >> 6)) & 1 ? 220 : 60; }
      const z = zlib.deflateSync(b, { level: 1 }); off.push(put(z)); len.push(z.length);
    }
    ifds.push({ k, w, h, bw, bh, off, len });
  }
  let prev = 4; const patch = (at, v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); fs.writeSync(fd, b, 0, 4, at); };
  for (const I of ifds) {
    const arr = (v, sz) => { const b = Buffer.alloc(v.length * sz); v.forEach((x, i) => (sz === 2 ? b.writeUInt16LE(x, i * 2) : sz === 4 ? b.writeUInt32LE(x, i * 4) : b.writeDoubleLE(x, i * 8))); return b; };
    const tag = [[254, 4, [I.k ? 1 : 0]], [256, 4, [I.w]], [257, 4, [I.h]], [258, 3, [8, 8, 8]], [259, 3, [8]], [262, 3, [2]], ...(o.strip ? [[273, 4, I.off]] : []), [277, 3, [3]], ...(o.strip ? [[278, 4, [I.bh]], [279, 4, I.len]] : []), [284, 3, [1]], ...(o.strip ? [] : [[322, 4, [I.bw]], [323, 4, [I.bh]], [324, 4, I.off], [325, 4, I.len]]),
      ...(I.k ? [] : [[33550, 12, [gsd, gsd, 0]], [33922, 12, [0, 0, 0, x0, y0, 0]], [34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 32750]]])];
    const b = Buffer.alloc(2 + tag.length * 12 + 4); b.writeUInt16LE(tag.length, 0);
    tag.forEach(([id, ty, v], i) => { const p = 2 + i * 12, sz = { 3: 2, 4: 4, 12: 8 }[ty], d = arr(v, sz); b.writeUInt16LE(id, p); b.writeUInt16LE(ty, p + 2); b.writeUInt32LE(v.length, p + 4); if (d.length <= 4) d.copy(b, p + 8); else b.writeUInt32LE(put(d), p + 8); });
    const at = put(b); patch(prev, at); prev = at + 2 + tag.length * 12;
  }
  const h = Buffer.from([0x49, 0x49, 42, 0]); fs.writeSync(fd, h, 0, 4, 0); fs.closeSync(fd); return { W, H, x: x0, y: y0, gsd };
}
