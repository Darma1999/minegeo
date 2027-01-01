// Uji simpanan petak citra (src/js/imgtiles.js, pgtiles.js) — bagian 76
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fromArrayBuffer } from 'geotiff';
import * as M from '../src/js/imgtiles.js';
import { RasterTiles } from '../src/js/pgtiles.js';
import { tulisTiff } from './tiffbesar.mjs';
const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
export default async function ({ sec, check, checkTrue }) {
  sec('76. Citra & ortofoto: petak yang sudah dimuat tidak dibaca ulang');
  // jatah memori
  check('Jatah memori RAM 8 GB', 1638, M.tileBudget(8) / 1048576, 1, 'MB'); checkTrue('Jatah memori dibatasi 384 MB – 3 GB', M.tileBudget(1) === 384 * 1048576 && M.tileBudget(64) === 3072 * 1048576);
  { const P = new M.TilePool(30), freed = [], t = (k) => ({ bytes: 10, free: () => freed.push(k) }); P.set('a', t('a')); P.set('b', t('b')); P.set('c', t('c')); P.tick(); P.get('a'); P.set('d', t('d')); checkTrue('Memori penuh: yang paling lama tidak dipakai dilepas dulu', freed.join() === 'b' && P.has('a') && P.bytes === 30);
    P.tick(); for (const k of ['a', 'c', 'd']) P.get(k); P.set('e', t('e')); checkTrue('Yang sedang tampil tidak pernah dilepas', P.m.size === 4 && freed.length === 1); P.tick(); P.trim(); P.drop('a'); checkTrue('Citra dihapus: petaknya saja yang dilepas', !P.has('a') && P.bytes === 10 * P.m.size); }
  // piramida GeoTIFF & satelit: petak satu tingkat menutup seluruh citra tanpa celah / tumpang tindih
  for (const [W, H, ov] of [[16384, 12288, true], [9001, 7003, true], [9001, 7003, false]]) {
    const L = [{ w: W, h: H, tiled: true }]; if (ov) for (let k = 1; k < 5; k++) L.push({ w: Math.floor(W / 2 ** k), h: Math.floor(H / 2 ** k), tiled: true }); const P = M.tiffPyramid(W, H, L, W / 2048); let ok = true;
    for (let l = P.min; l <= P.max; l++) { const C = M.cellsIn(P, l, [0, 0, W, H]), a = C.reduce((s, c) => s + area(c.r), 0); if (Math.abs(a - W * H) > W * H * 1e-9) ok = false; if (l > P.min) { const c = C[0], k = M.kidCells(P, c).reduce((s, q) => s + area(q.r), 0); if (Math.abs(k - area(c.r)) / area(c.r) > 0.01) ok = false; } }
    checkTrue(`Petak GeoTIFF ${W}×${H} ${ov ? 'dengan' : 'tanpa'} overview menutup citra tepat sekali di ${P.max + 1} tingkat`, ok && P.max >= 1);
  }
  const Q = { z: 15, x0: 27001, y0: 16503 }, X = M.xyzPyramid(Q, 7 * 256, 5 * 256, 20); { let ok = true; for (let l = X.min; l <= X.max; l++) ok = ok && Math.abs(M.cellsIn(X, l, [0, 0, 1792, 1280]).reduce((s, c) => s + area(c.r), 0) - 1792 * 1280) < 1e-3; checkTrue('Petak satelit zoom 16–20 menutup citra tepat sekali (mulai dari petak ganjil)', ok && X.max === -16 && X.min === -20); }
  // yang digambar: petak sendiri → lebih tajam → lebih kasar; tidak saling menutupi
  { const W = 8192, L = [0, 1, 2, 3, 4].map(k => ({ w: W >> k, h: W >> k, tiled: true })), P = M.tiffPyramid(W, W, L, 8), have = new Set(), has = (k) => have.has(k), box = [0, 0, 4096, 4096]; const c1 = M.cellsIn(P, 1, box), tot = (r) => r.list.reduce((s, q) => s + area(q.c.r), 0);
    checkTrue('Belum ada yang dibaca: hanya tekstur dasar', M.cover(P, c1, has).list.length === 0); for (const c of M.cellsIn(P, 0, [0, 0, 4095, 4095])) have.add(c.key); const C = M.cellsIn(P, 1, [0, 0, 4095, 4095]), r = M.cover(P, C, has);
    checkTrue('Zoom out: petak tajam di memori langsung dipakai, menutup penuh', r.full && r.list.every(q => q.t.l === 0) && tot(r) === 4096 * 4096); checkTrue('Zoom out: tingkat kasar disusun dari memori tanpa membaca berkas', C.every(c => M.canMake(P, c, has)) && !M.canMake(P, P.cell(1, 7, 7), has));
    have.clear(); have.add(P.cell(2, 0, 0).key); have.add(P.cell(0, 1, 1).key); const z = M.cover(P, M.cellsIn(P, 0, [0, 0, 2047, 2047]), has); checkTrue('Zoom in: bagian petak kasar mengisi yang belum dibaca, tanpa tumpang tindih', z.full && tot(z) === 2048 * 2048 && z.list.filter(q => q.t.l === 0).length === 1 && z.list.filter(q => q.t.l === 2).length === 15); }
  // setengah resolusi: rata-rata berbobot alfa, tepi transparan tidak menggelapkan
  { const q = (dx, dy, c) => ({ dx, dy, w: 512, h: 512, data: new Uint8Array(512 * 512 * 4).map((_, i) => c[i & 3]) }), D = M.halve([q(0, 0, [10, 20, 30, 255]), q(512, 0, [200, 100, 50, 255]), q(0, 512, [9, 9, 9, 0]), { ...q(512, 512, [40, 50, 60, 255]), data: (() => { const d = new Uint8Array(512 * 512 * 4); for (let i = 0; i < d.length; i += 4) { const on = (i / 4) % 2 === 0; d.set(on ? [80, 60, 40, 255] : [0, 0, 0, 0], i); } return d; })() }], 512, 512), at = (x, y) => [...D.slice((y * 512 + x) * 4, (y * 512 + x) * 4 + 4)].join(); checkTrue('Penyusunan setengah resolusi', at(5, 5) === '10,20,30,255' && at(300, 5) === '200,100,50,255' && at(5, 300) === '0,0,0,0' && at(300, 300) === '80,60,40,128', at(300, 300)); }
  // segitiga DTM per kotak = penyisiran penuh
  { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pts = Array.from({ length: 900 }, () => [rnd() * 100, rnd() * 80, 0]), tris = []; for (let i = 0; i < 2000; i++) { const a = Math.floor(rnd() * 890); tris.push(a, a + 1 + Math.floor(rnd() * 4), a + 5 + Math.floor(rnd() * 4)); } const B = new M.TriBins({ pts, tris }); let ok = true;
    for (let n = 0; n < 40; n++) { const b = [rnd() * 90, rnd() * 70]; b.push(b[0] + rnd() * 15, b[1] + rnd() * 15); const e = []; for (let t = 0; t < 2000; t++) { const p = [0, 1, 2].map(k => pts[tris[3 * t + k]]), x = p.map(q => q[0]), y = p.map(q => q[1]); if (Math.max(...x) >= b[0] && Math.min(...x) <= b[2] && Math.max(...y) >= b[1] && Math.min(...y) <= b[3]) e.push(t); } if (B.query(b).sort((a, c) => a - c).join() !== e.join()) ok = false; } checkTrue('Segitiga DTM untuk petak citra: sama dengan penyisiran seluruh permukaan', ok); }
  // tab Ortho Pengolah Foto Udara: zoom in → out → in tanpa membaca lagi
  { const f = path.join(os.tmpdir(), `mg-ortho-${process.pid}.tif`), W = 6000, H = 4000; tulisTiff(f, W, H); const b = fs.readFileSync(f), old = [globalThis.createImageBitmap, globalThis.ImageData]; fs.unlinkSync(f);
    globalThis.ImageData = class { constructor(d, w, h) { Object.assign(this, { data: d, width: w, height: h }); } }; globalThis.createImageBitmap = async (i) => ({ width: i.width, height: i.height, data: i.data, close() { this.data = null; } });
    const R = new RasterTiles({ tiff: await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), W, H, affine: [0, 1, 0, 0, 0, -1], nodata: null }, 'ortho', { baseK: 4 }); await R.ready; const D = [], ctx = { drawImage: (q, x, y, w, h) => { if (!q.data) throw new Error('petak sudah dilepas'); D.push([x, y, w, h]); } };
    const go = async (nps, box) => { D.length = 0; const first = R.draw(ctx, nps, box), n = D.length; for (let i = 0; i < 400 && !R.draw(ctx, nps, box); i++) await new Promise(r => setTimeout(r, 5)); return { first, n }; }, A = [2000, 1500, 3400, 2300], Z = [0, 0, W, H];
    await go(1, A); await go(2, Z); const n = R.reads, a = await go(1, A), c = await go(2, Z), d = await go(1, [3400, 1500, 4800, 2300]), n2 = R.reads, e = await go(1, A); R.close(); [globalThis.createImageBitmap, globalThis.ImageData] = old;
    checkTrue('Tab Ortho: zoom in → zoom out → zoom in langsung lengkap dari memori', n > 0 && a.first && c.first && a.n > 0 && !d.first && e.first && R.reads === n2 && R.mine.size === 0, `${n} petak dibaca, lalu 0`); }
}
