// MineGeo - operasi boolean solid: irisan (A ∩ B), kurangi (A − B), gabung (A ∪ B), belah dengan DTM / elevasi.
//
// Mesin hitung: Manifold (manifold-3d, Apache-2.0) — pustaka boolean mesh yang juga dipakai OpenSCAD dan
// Blender ("Manifold" solver). Hasilnya selalu solid tertutup rapat; sisi yang berimpit persis (mis. dua solid
// dari DTM yang sama) ditangani dengan perturbasi simbolik, bukan toleransi. Koordinat UTM digeser ke titik asal
// lokal dan dikirim dalam presisi ganda (Mesh64) supaya tidak ada pembulatan.
//
// Modul ini tidak memuat manifold-3d sendiri: pemanggil memberikan fungsi pemuat (renderer: WASM ter-bundel,
// uji: paket node). Semua objek WASM dilepas (delete) setelah dipakai.
import { weldMesh, orientMesh, solidStats, solidBetween } from './solid.js';
import { TinIndex } from './geom.js';

let loader = null, M = null, loading = null;
export function setManifoldLoader(fn) { loader = fn; }
export async function manifold() {
  if (M) return M;
  if (!loading) {
    if (!loader) throw new Error('Mesin boolean belum tersedia');
    loading = (async () => { const m = await loader(); m.setup(); M = m; return m; })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

// ---- persiapan mesh: satukan titik kembar, samakan arah normal, lalu pisahkan bagian yang hanya bersinggungan pada
// satu sisi / satu titik (sisi bercabang, mis. dua bagian solid cut/fill yang bersentuhan di garis nol). Di sisi
// bercabang, segitiga diurutkan menurut sudutnya mengelilingi sisi dan dipasangkan dengan tetangga yang mengapit
// isi solid; titik digandakan per "kipas" segitiga. Syarat Manifold: tiap sisi tepat 2 segitiga berlawanan arah.
const ek = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
export function prepareMesh(pts, tris) {
  const w = weldMesh(pts, tris, 1e-6), P0 = w.pts;
  const T = orientMesh(P0, w.tris).tris;
  const nF = T.length / 3, E = new Map();
  for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) { const key = ek(T[3 * f + k], T[3 * f + (k + 1) % 3]); const L = E.get(key); if (L) L.push(f); else E.set(key, [f]); }
  // union-find atas sudut segitiga (corner = 3f + k)
  const par = new Int32Array(T.length).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const join = (x, y) => { x = find(x); y = find(y); if (x !== y) par[x] = y; };
  const corner = (f, v) => { for (let k = 0; k < 3; k++) if (T[3 * f + k] === v) return 3 * f + k; return -1; };
  const hasDir = (f, a, b) => { for (let k = 0; k < 3; k++) if (T[3 * f + k] === a && T[3 * f + (k + 1) % 3] === b) return true; return false; };
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const norm = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
  let open = 0, nonManifold = 0, unpaired = 0;
  const pair = (f, g, a, b) => { join(corner(f, a), corner(g, a)); join(corner(f, b), corner(g, b)); };
  for (const [key, L] of E) {
    if (L.length === 2) { const f = L[0], g = L[1]; let a = T[3 * f], b; for (let k = 0; k < 3; k++) { const x = T[3 * f + k], y = T[3 * f + (k + 1) % 3]; if (ek(x, y) === key) { a = x; b = y; } } pair(f, g, a, b); continue; }
    if (L.length === 1) { open++; continue; }
    nonManifold++;
    // sisi bercabang: urutkan segitiga mengelilingi sumbu a→b
    const f0 = L[0]; let a, b; for (let k = 0; k < 3; k++) { const x = T[3 * f0 + k], y = T[3 * f0 + (k + 1) % 3]; if (ek(x, y) === key) { a = x; b = y; } }
    const A = P0[a], e = norm(sub(P0[b], A));
    const third = (f) => { for (let k = 0; k < 3; k++) { const v = T[3 * f + k]; if (v !== a && v !== b) return v; } return a; };
    const perp = (f) => { const r = sub(P0[third(f)], A), d = dot(r, e); return norm([r[0] - d * e[0], r[1] - d * e[1], r[2] - d * e[2]]); };
    const u = perp(f0), v2 = cross(e, u);
    const items = L.map(f => { const r = perp(f); return { f, th: Math.atan2(dot(r, v2), dot(r, u)), n: cross(sub(P0[T[3 * f + 1]], P0[T[3 * f]]), sub(P0[T[3 * f + 2]], P0[T[3 * f]])) }; }).sort((x, y) => x.th - y.th);
    const m = items.length;
    const isMat = (i) => { const x = items[i], y = items[(i + 1) % m]; let t2 = y.th; if (t2 <= x.th) t2 += 2 * Math.PI; const t = (x.th + t2) / 2; const bis = [Math.cos(t) * u[0] + Math.sin(t) * v2[0], Math.cos(t) * u[1] + Math.sin(t) * v2[1], Math.cos(t) * u[2] + Math.sin(t) * v2[2]]; return dot(x.n, bis) < 0 && hasDir(x.f, a, b) !== hasDir(y.f, a, b); };
    if (m % 2) { unpaired++; continue; }
    const off = isMat(0) ? 0 : 1;
    for (let i = off; i < m + off; i += 2) pair(items[i % m].f, items[(i + 1) % m].f, a, b);
  }
  // satu titik baru per kelas sudut
  const vid = new Map(), P = [], O = new Array(T.length);
  for (let i = 0; i < T.length; i++) { const r = find(i); let j = vid.get(r); if (j === undefined) { j = P.length; P.push(P0[T[i]]); vid.set(r, j); } O[i] = j; }
  // periksa: setiap sisi tepat 2 segitiga berlawanan arah
  const D = new Map(); let bad = 0;
  for (let i = 0; i < O.length; i += 3) for (let k = 0; k < 3; k++) { const key = O[i + k] * 4294967296 + O[i + (k + 1) % 3]; D.set(key, (D.get(key) || 0) + 1); }
  for (const [key, n] of D) { const a = Math.floor(key / 4294967296), b = key - a * 4294967296; if (n !== 1 || D.get(b * 4294967296 + a) !== 1) bad++; }
  return { pts: P, tris: O, closed: bad === 0, badEdges: bad, open, nonManifold, unpaired };
}

function originOf(...meshes) {
  let x = Infinity, y = Infinity, z = Infinity;
  for (const m of meshes) for (const p of m.pts) { if (p[0] < x) x = p[0]; if (p[1] < y) y = p[1]; if (p[2] < z) z = p[2]; }
  return [isFinite(x) ? x : 0, isFinite(y) ? y : 0, isFinite(z) ? z : 0];
}
function toManifold(m, mesh, o) {
  const vp = new Float64Array(mesh.pts.length * 3);
  mesh.pts.forEach((p, i) => { vp[3 * i] = p[0] - o[0]; vp[3 * i + 1] = p[1] - o[1]; vp[3 * i + 2] = (+p[2] || 0) - o[2]; });
  const g = new m.Mesh64({ numProp: 3, vertProperties: vp, triVerts: Uint32Array.from(mesh.tris) });
  try {
    const man = new m.Manifold(g);
    const st = man.status(); if (st !== 'NoError') { man.delete(); throw new Error('Solid tidak valid untuk boolean (' + st + ')'); }
    return man;
  } catch (e) { throw new Error(/tidak valid/.test(e.message) ? e.message : 'Solid tidak valid untuk boolean — jalankan Perbaiki solid dulu'); }
  finally { g.delete && g.delete(); }
}
function fromManifold(man, o) {
  const g = man.getMesh64();
  try {
    const n = g.vertProperties.length / g.numProp, pts = new Array(n);
    for (let i = 0; i < n; i++) pts[i] = [g.vertProperties[i * g.numProp] + o[0], g.vertProperties[i * g.numProp + 1] + o[1], g.vertProperties[i * g.numProp + 2] + o[2]];
    const tris = Array.from(g.triVerts);
    // titik kembar (di sepanjang batas properti) disatukan kembali bila ada vektor merge
    if (g.mergeFromVert && g.mergeFromVert.length) {
      const to = new Int32Array(n).map((_, i) => i); for (let k = 0; k < g.mergeFromVert.length; k++) to[g.mergeFromVert[k]] = g.mergeToVert[k];
      for (let i = 0; i < tris.length; i++) tris[i] = to[tris[i]];
    }
    // buang titik yang tidak dipakai
    const used = new Int32Array(n).fill(-1), P = [];
    for (let i = 0; i < tris.length; i++) { const v = tris[i]; if (used[v] < 0) { used[v] = P.length; P.push(pts[v]); } tris[i] = used[v]; }
    return { pts: P, tris };
  } finally { g.delete && g.delete(); }
}
const OPS = { intersect: 'intersect', subtract: 'subtract', union: 'add' };

// A, B: { pts, tris } (solid tertutup). op: 'intersect' | 'subtract' | 'union'.
// Hasil: { pts, tris, stats, check } — check = uji volume V(A) + V(B) = V(A ∪ B) + V(A ∩ B).
export async function solidBoolean(A, B, op, o = {}) {
  if (!OPS[op]) throw new Error('Operasi tidak dikenal: ' + op);
  const m = await manifold();
  const pa = prepareMesh(A.pts, A.tris), pb = prepareMesh(B.pts, B.tris);
  if (!pa.closed) throw new Error(`Solid ${o.nameA || 'A'} belum tertutup rapat (${pa.badEdges} sisi bermasalah) — jalankan Perbaiki solid dulu`);
  if (!pb.closed) throw new Error(`Solid ${o.nameB || 'B'} belum tertutup rapat (${pb.badEdges} sisi bermasalah) — jalankan Perbaiki solid dulu`);
  const org = originOf(pa, pb);
  const ma = toManifold(m, pa, org); let mb = null; const tmp = [];
  try {
    mb = toManifold(m, pb, org);
    const R = ma[OPS[op]](mb); tmp.push(R);
    if (R.status() !== 'NoError') throw new Error('Boolean gagal (' + R.status() + ')');
    const out = fromManifold(R, org);
    const res = { ...out, stats: solidStats(out.pts, out.tris) };
    if (o.check !== false) {
      const U = op === 'union' ? R : ma.add(mb), I = op === 'intersect' ? R : ma.intersect(mb);
      if (U !== R) tmp.push(U); if (I !== R) tmp.push(I);
      const vA = Math.abs(ma.volume()), vB = Math.abs(mb.volume()), vU = Math.abs(U.volume()), vI = Math.abs(I.volume());
      const err = Math.abs(vA + vB - vU - vI), scale = Math.max(1, vA + vB);
      res.check = { vA, vB, vU, vI, vAminusB: vA - vI, err, ok: err <= 1e-6 * scale + 1e-6 };
    }
    return res;
  } finally { for (const x of tmp) x.delete(); ma.delete(); if (mb) mb.delete(); }
}

// belah solid dengan bidang elevasi z: { above, below } (salah satu bisa null bila kosong)
export async function splitByElevation(A, z) {
  const m = await manifold();
  const pa = prepareMesh(A.pts, A.tris); if (!pa.closed) throw new Error('Solid belum tertutup rapat — jalankan Perbaiki solid dulu');
  const org = originOf(pa), ma = toManifold(m, pa, org);
  let parts = null;
  try {
    parts = ma.splitByPlane([0, 0, 1], z - org[2]);
    const conv = (x) => { const r = fromManifold(x, org); return r.tris.length ? { ...r, stats: solidStats(r.pts, r.tris) } : null; };
    return { above: conv(parts[0]), below: conv(parts[1]) };
  } finally { if (parts) parts.forEach(x => x.delete()); ma.delete(); }
}

// belah solid dengan permukaan DTM: pemotong = ruang dari DTM ke atas (sampai di atas solid), dibatasi kotak solid.
// { above, below, outside } — outside = jumlah titik solid di luar jangkauan DTM (bagian itu dihitung "di bawah").
export async function splitByDTM(A, dtm) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of A.pts) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; if (p[2] > z1) z1 = p[2]; }
  let dz1 = -Infinity; for (const p of dtm.pts) if (p[2] > dz1) dz1 = p[2];
  const pad = Math.max(1, 0.01 * Math.max(x1 - x0, y1 - y0));
  const box = [[x0 - pad, y0 - pad], [x1 + pad, y0 - pad], [x1 + pad, y1 + pad], [x0 - pad, y1 + pad]];
  const top = Math.max(z1, dz1) + 10;
  const ix = new TinIndex(dtm); let outside = 0;
  for (const p of A.pts) if (ix.zAt(p[0], p[1]) == null) outside++;
  let cut;
  try { cut = solidBetween(dtm, top, { boundary: box }).below; } catch { cut = null; }
  if (!cut || !(cut.stats.volume > 0)) return { above: null, below: { pts: A.pts.map(p => p.slice(0, 3)), tris: A.tris.slice(), stats: solidStats(A.pts, A.tris) }, outside, noOverlap: true };
  const up = await solidBoolean(A, cut, 'intersect', { check: false, nameB: 'pemotong DTM' });
  const dn = await solidBoolean(A, cut, 'subtract', { check: false, nameB: 'pemotong DTM' });
  return { above: up.tris.length ? up : null, below: dn.tris.length ? dn : null, outside };
}
