// MineGeo - DESAIN PIT / DISPOSAL DARI BATAS & TARGET VOLUME (fungsi murni; diuji di tests/accuracy.mjs)
//
// Pengguna cukup memberi: polygon batas, DTM topografi, parameter jenjang (tinggi, sudut, berm) dan volume yang
// diinginkan. Program mencari sendiri:
//   • PIT (galian)      : elevasi lantai pit — jenjang turun ke dalam dari batas (crest) pada elevasi crest,
//                          opsional jenjang naik keluar sampai menembus topografi (daylight). Volume = topografi di
//                          atas desain (cut).
//   • DISPOSAL (timbunan): elevasi puncak — jenjang naik ke dalam dari batas (toe). Volume = desain di atas
//                          topografi (fill).
// Volume dihitung tepat (volumeExact: perpotongan segitiga desain × topografi) dan dicari dengan bisection.
import { computeBench } from './design.js';
import { buildCDT } from './cdt.js';
import { volumeExact, TinIndex } from './geom.js';

const zMinOn = (idx, P) => { let m = Infinity; for (const p of P) { const z = idx.zAt(p[0], p[1]); if (z != null && z < m) m = z; } return m; };
const zMaxOn = (idx, P) => { let m = -Infinity; for (const p of P) { const z = idx.zAt(p[0], p[1]); if (z != null && z > m) m = z; } return m; };

// desain untuk satu elevasi (lantai pit / puncak timbunan) → { strings, tin, outer, zEnd }
export function designAt(o, z) {
  const ring = o.boundary.map(p => [p[0], p[1], o.baseZ, '']);
  const src = { item: { pts: ring, closed: true } };
  const B = { h: o.h, a: o.a, w: o.w, rows: o.rows || [], n: 60, useTarget: true, target: z, lastBerm: false };
  const strings = [];
  let main;
  if (o.type === 'pit') main = computeBench(src, { ...B, start: 'crest', vdir: 'down', hdir: 'in' });
  else main = computeBench(src, { ...B, start: 'toe', vdir: 'up', hdir: 'in' });
  main.strings.forEach(s => strings.push(s));
  let outer = ring;
  if (o.type === 'pit' && o.extendUp && o.topZ > o.baseZ) {
    // jenjang naik keluar dari batas sampai di atas topografi tertinggi (bagian di atas tanah diabaikan oleh volume cut)
    const up = computeBench(src, { ...B, rows: [], start: 'crest', vdir: 'up', hdir: 'out', target: o.topZ + o.h });
    up.strings.forEach(s => { if (!s.src) strings.push(s); });
    const last = up.strings[up.strings.length - 1]; if (last && !last.src) outer = last.pts;
  }
  const lines = strings.map(s => ({ pts: s.pts.map(p => [p[0], p[1], p[2]]), closed: true, hard: true }));
  const t = buildCDT([], lines, {});
  // buang segitiga di luar batas terluar (CDT menutup cembung)
  const inside = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const tris = []; for (let i = 0; i < t.tris.length; i += 3) { const a = t.pts[t.tris[i]], b = t.pts[t.tris[i + 1]], c = t.pts[t.tris[i + 2]]; if (inside((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, outer)) tris.push(t.tris[i], t.tris[i + 1], t.tris[i + 2]); }
  return { strings, tin: { pts: t.pts, tris }, outer, zEnd: main.zEnd };
}
export function volumeAt(o, z) {
  const d = designAt(o, z);
  if (!d.tin.tris.length) return { vol: 0, d };
  const bnd = [{ name: 'batas', pts: d.outer.map(p => [p[0], p[1]]) }];
  let r;
  try { r = o.type === 'pit' ? volumeExact(o.topo, d.tin, bnd) : volumeExact(d.tin, o.topo, bnd); } catch { return { vol: 0, d }; }
  return { vol: r.total.cut, other: r.total.fill, d };
}
// o: { type, boundary, topo (DTM), h, a, w, rows?, target (m³), baseZ? (crest pit / toe timbunan), extendUp, tol }
export function solveTargetVolume(o) {
  const idx = new TinIndex(o.topo);
  const zb = zMinOn(idx, o.boundary), zt = zMaxOn(idx, o.boundary);
  if (!isFinite(zb)) throw new Error('Batas berada di luar DTM topografi');
  const q = { ...o, h: +o.h || 10, a: +o.a || 60, w: +o.w || 0 };
  // pit: crest default = tanah terendah di batas bila jenjang dilanjutkan ke atas (daylight), selain itu tertinggi
  q.baseZ = o.baseZ != null && o.baseZ !== '' && isFinite(o.baseZ) ? +o.baseZ : (o.type === 'pit' ? (o.extendUp ? zb : zt) : zb);
  q.topZ = o.topo.pts.reduce((m, p) => Math.max(m, p[2]), -Infinity);
  const target = +o.target; if (!(target > 0)) throw new Error('Isi volume target (> 0)');
  // rentang pencarian: pit 0 … kedalaman maks (offset ke dalam habis), timbunan 0 … tinggi maks
  const far = q.type === 'pit' ? q.baseZ - 100 * q.h : q.baseZ + 100 * q.h;
  const lim = designAt(q, far).zEnd;   // elevasi terjauh yang masih mungkin (jenjang habis menyempit)
  const vMax = volumeAt(q, lim).vol;
  const res = { baseZ: q.baseZ, limitZ: lim, vMax, iterations: 0 };
  if (vMax < target * (1 - 1e-6)) {
    const r = volumeAt(q, lim);
    return { ...res, z: lim, volume: r.vol, design: r.d, reached: false, msg: `Volume maksimum dengan batas & jenjang ini hanya ${vMax.toFixed(1)} m³ (elevasi ${lim.toFixed(2)}) — perbesar batas atau perkecil sudut / berm` };
  }
  const tol = Math.max(1e-6, (o.tol ?? 0.002)) * target;
  // pit di lereng / bukit: galian di atas elevasi crest saja sudah melebihi target → naikkan elevasi dasar potongan
  // (lantai = crest, jenjang ke atas tetap sampai daylight) sampai volume = target
  const v0 = volumeAt(q, q.baseZ).vol;
  if (q.type === 'pit' && v0 > target + tol) {
    let a = q.baseZ, b = q.topZ, best = null;
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2; const qq = { ...q, baseZ: m }; const r = volumeAt(qq, m); res.iterations++;
      best = { z: m, baseZ: m, volume: r.vol, design: r.d };
      if (Math.abs(r.vol - target) <= tol) break;
      if (r.vol > target) a = m; else b = m;
      if (Math.abs(b - a) < 1e-4) break;
    }
    return { ...res, ...best, reached: true, raised: true, msg: `Galian di atas elevasi crest ${q.baseZ.toFixed(2)} m saja sudah ${v0.toFixed(1)} m³ (> target), jadi elevasi dasar potongan dinaikkan ke ${best.z.toFixed(2)} m (potong bukit berlantai datar).` };
  }
  let lo = q.baseZ, hi = lim, best = null;   // lo: volume kecil, hi: volume besar
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2; const r = volumeAt(q, m); res.iterations++;
    best = { z: m, volume: r.vol, design: r.d };
    if (Math.abs(r.vol - target) <= tol) break;
    if (r.vol < target) lo = m; else hi = m;
    if (Math.abs(hi - lo) < 1e-4) break;
  }
  return { ...res, ...best, reached: true };
}
