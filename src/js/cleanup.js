// MineGeo - bersihkan objek duplikat / bertumpuk pada layer (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
//
// Kasus yang ditangani (masing-masing bisa dinyalakan / dimatikan):
//  • lines        string garis kembar: titik-titiknya sama (arah sama atau terbalik; polygon boleh mulai dari titik lain)
//  • ptsOnLines   titik mandiri yang menumpuk tepat di vertex sebuah garis (mis. sisa "Break string → titik mandiri")
//  • dupPts       titik mandiri kembar (koordinat sama) — yang pertama disimpan
//  • consecutive  vertex berurutan yang sama di dalam satu garis (titik dobel)
// "Sama" = jarak datar ≤ tol dan (bila useZ) beda Z ≤ ztol. Default per layer; crossLayer = bandingkan antar layer.
// findDuplicates(layers, o) → rencana (tanpa mengubah data); applyCleanup(layers, plan) → menerapkan rencana.

export const CLEAN_DEF = { tol: 0.001, ztol: 0.001, useZ: true, sameSn: false, crossLayer: false, lines: true, ptsOnLines: true, dupPts: true, consecutive: true };

class Grid {
  constructor(tol) { this.c = Math.max(tol, 1e-9); this.m = new Map(); }
  key(x, y) { return Math.floor(x / this.c) + ',' + Math.floor(y / this.c); }
  add(p, ref) { const k = this.key(p[0], p[1]); const L = this.m.get(k); if (L) L.push(ref); else this.m.set(k, [ref]); }
  near(p, fn) {
    const ix = Math.floor(p[0] / this.c), iy = Math.floor(p[1] / this.c);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const L = this.m.get((ix + dx) + ',' + (iy + dy)); if (L) for (const r of L) if (fn(r) === true) return true; }
    return false;
  }
}

export function findDuplicates(layers, opt = {}) {
  const o = { ...CLEAN_DEF, ...opt };
  const tol = Math.max(0, +o.tol || 0), ztol = Math.max(0, +o.ztol || 0);
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol + 1e-12 && (!o.useZ || Math.abs((+p[2] || 0) - (+q[2] || 0)) <= ztol + 1e-12);
  const plan = { lines: [], points: new Map(), vertices: new Map(), counts: { lines: 0, ptsOnLines: 0, dupPts: 0, vertices: 0, items: 0 } };
  const groups = o.crossLayer ? [layers] : layers.map(l => [l]);
  for (const G of groups) {
    // 1) vertex berurutan kembar di dalam garis → garis "bersih" (dipakai juga untuk membandingkan garis)
    const clean = new Map();   // item → [indeks vertex yang disimpan]
    for (const ly of G) for (const it of ly.items) {
      if (it.type !== 'line') continue;
      const P = it.pts, keep = [];
      for (let i = 0; i < P.length; i++) if (!keep.length || !same(P[keep[keep.length - 1]], P[i])) keep.push(i);
      if (it.closed && keep.length > 1 && same(P[keep[0]], P[keep[keep.length - 1]])) keep.pop();
      if (keep.length < 2) { clean.set(it, P.map((_, i) => i)); continue; }   // garis panjang nol: jangan diubah
      clean.set(it, keep);
      if (o.consecutive && keep.length < P.length) { const ks = new Set(keep); const rm = new Set(); P.forEach((_, i) => { if (!ks.has(i)) rm.add(i); }); plan.vertices.set(it.id, { layerId: ly.id, idx: rm }); plan.counts.vertices += rm.size; }
    }
    // indeks vertex garis
    const grid = new Grid(Math.max(tol, 1e-6));
    for (const ly of G) for (const it of ly.items) if (it.type === 'line') { const K = clean.get(it); K.forEach((i, j) => grid.add(it.pts[i], { ly, it, j, n: K.length })); }
    // 2) garis kembar
    const dead = new Set();
    if (o.lines) {
      const seq = (it) => clean.get(it).map(i => it.pts[i]);
      const eqFrom = (A, B, s, dir, closed) => { const n = A.length; for (let k = 0; k < n; k++) { const j = closed ? ((s + dir * k) % n + n) % n : (dir > 0 ? k : n - 1 - k); if (!same(A[k], B[j])) return false; } return true; };
      for (const ly of G) for (const it of ly.items) {
        if (it.type !== 'line' || dead.has(it)) continue;
        const A = seq(it), n = A.length; if (n < 2) continue;
        grid.near(A[0], (r) => {
          const M = r.it; if (M === it || dead.has(M) || r.n !== n || !!M.closed !== !!it.closed) return false;
          if (o.sameSn && M.sn !== it.sn) return false;
          if (!same(A[0], seq(M)[r.j])) return false;
          // hanya hapus objek yang muncul SETELAH objek pembanding (yang pertama disimpan)
          const B = seq(M); let hit = false;
          if (it.closed) hit = eqFrom(A, B, r.j, 1, true) || eqFrom(A, B, r.j, -1, true);
          else if (r.j === 0) hit = eqFrom(A, B, 0, 1, false); else if (r.j === n - 1) hit = eqFrom(A, B, 0, -1, false);
          if (hit) { dead.add(M); plan.lines.push({ layerId: r.ly.id, itemId: M.id, dupOf: it.id }); }
          return false;
        });
      }
      plan.counts.lines = plan.lines.length;
    }
    // 3) titik mandiri di vertex garis & 4) titik mandiri kembar
    const pg = new Grid(Math.max(tol, 1e-6));
    for (const ly of G) for (const it of ly.items) {
      if (it.type !== 'points') continue;
      const rm = new Set();
      it.pts.forEach((p, i) => {
        if (o.ptsOnLines && grid.near(p, (r) => !dead.has(r.it) && (!o.sameSn || r.it.sn === it.sn) && same(p, r.it.pts[clean.get(r.it)[r.j]]))) { rm.add(i); plan.counts.ptsOnLines++; return; }
        if (o.dupPts && pg.near(p, (q) => (!o.sameSn || q.sn === it.sn) && same(p, q.p))) { rm.add(i); plan.counts.dupPts++; return; }
        pg.add(p, { p, sn: it.sn });
      });
      if (rm.size) { plan.points.set(it.id, { layerId: ly.id, idx: rm }); if (rm.size === it.pts.length) plan.counts.items++; }
    }
  }
  plan.counts.items += plan.lines.length;
  plan.total = plan.counts.lines + plan.counts.ptsOnLines + plan.counts.dupPts + plan.counts.vertices;
  return plan;
}

// terapkan rencana (mengubah layer langsung; panggil checkpoint() sebelumnya)
export function applyCleanup(layers, plan) {
  const delLine = new Set(plan.lines.map(x => x.itemId));
  let removedItems = 0;
  for (const ly of layers) {
    const items = [];
    for (const it of ly.items) {
      if (delLine.has(it.id)) { removedItems++; continue; }
      const pp = plan.points.get(it.id), vv = plan.vertices.get(it.id);
      if (pp && it.type === 'points') { it.pts = it.pts.filter((_, i) => !pp.idx.has(i)); if (!it.pts.length) { removedItems++; continue; } }
      if (vv && it.type === 'line') { const np = it.pts.filter((_, i) => !vv.idx.has(i)); if (np.length >= 2) it.pts = np; }
      items.push(it);
    }
    ly.items = items;
  }
  return { removedItems };
}
// daftar objek yang akan terhapus seluruhnya (untuk "pilih saja")
export function wholeRemovals(layers, plan) {
  const out = plan.lines.map(x => ({ layerId: x.layerId, itemId: x.itemId }));
  for (const ly of layers) for (const it of ly.items) { const pp = plan.points.get(it.id); if (pp && pp.idx.size === it.pts.length) out.push({ layerId: ly.id, itemId: it.id }); }
  return out;
}
