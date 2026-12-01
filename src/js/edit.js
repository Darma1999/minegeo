// MineGeo - operasi edit string (seperti menu Edit Surpac)
import { S, addItem, newId, getLayer } from './state.js';
import { pointInPoly, segIntersect } from './geom.js';

const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs((+a[2] || 0) - (+b[2] || 0)) < 1e-6;
const cp = (p) => [p[0], p[1], +p[2] || 0, p[3] || ''];
function removeItem(layer, item) { layer.items = layer.items.filter(i => i !== item); }
function insertAfter(layer, ref, newItems) {
  const idx = layer.items.indexOf(ref);
  const made = newItems.map(it => ({ id: newId(), type: it.type, sn: it.sn, closed: !!it.closed, pts: it.pts.map(cp) }));
  layer.items.splice(idx < 0 ? layer.items.length : idx + 1, 0, ...made);
  return made;
}

// ---------- titik ----------
export function insertVertex(item, segIdx, p) { item.pts.splice(segIdx + 1, 0, cp(p)); }
export function deleteVertex(layer, item, idx) {
  item.pts.splice(idx, 1);
  if (item.type === 'line' && item.pts.length === 1) { addStandalone(layer, item.sn, item.pts, item); removeItem(layer, item); return 'point'; }   // sisa 1 titik → titik mandiri
  if (!item.pts.length) { removeItem(layer, item); return 'removed'; }
  if (item.closed && item.pts.length < 3) item.closed = false;
  return 'ok';
}

// ---------- segmen ----------
// hapus satu segmen (antara titik i dan i+1). String terbuka terpecah dua, string tertutup menjadi terbuka.
export function deleteSegment(layer, item, i) {
  const n = item.pts.length;
  if (item.closed) {
    item.pts = [...item.pts.slice(i + 1), ...item.pts.slice(0, i + 1)];
    item.closed = false;
    return [item];
  }
  const a = item.pts.slice(0, i + 1), b = item.pts.slice(i + 1);
  const out = [];
  if (a.length >= 2) { item.pts = a; out.push(item); }
  if (b.length >= 2) { const [nb] = insertAfter(layer, item, [{ ...item, pts: b, closed: false }]); out.push(nb); }
  if (a.length < 2) removeItem(layer, item);
  return out;
}
// pecah string di titik ke-idx (kedua bagian memakai titik tersebut)
export function breakAtVertex(layer, item, idx) {
  const n = item.pts.length;
  if (item.closed) {
    item.pts = [...item.pts.slice(idx), ...item.pts.slice(0, idx), item.pts[idx]].map(cp);
    item.closed = false;
    return [item];
  }
  if (idx <= 0 || idx >= n - 1) return null;
  const a = item.pts.slice(0, idx + 1), b = item.pts.slice(idx).map(cp);
  item.pts = a;
  const [nb] = insertAfter(layer, item, [{ ...item, pts: b, closed: false }]);
  return [item, nb];
}
// pecah string di posisi pada segmen
export function breakAtPoint(layer, item, segIdx, p) {
  insertVertex(item, segIdx, p);
  return breakAtVertex(layer, item, segIdx + 1);
}

// ---------- join ----------
// gabungkan ujung string A dengan ujung string B (boleh beda nomor string / layer).
// endA/endB: 'start' | 'end'. Hasil memakai layer & nomor string A.
export function joinStrings(la, a, endA, lb, b, endB) {
  if (a === b) { // menutup string sendiri
    if (a.pts.length > 2) { if (same(a.pts[0], a.pts[a.pts.length - 1])) a.pts.pop(); a.closed = true; }
    return a;
  }
  let pa = endA === 'end' ? a.pts.slice() : a.pts.slice().reverse();
  let pb = endB === 'start' ? b.pts.slice() : b.pts.slice().reverse();
  if (pa.length && pb.length && same(pa[pa.length - 1], pb[0])) pb = pb.slice(1);
  a.pts = [...pa, ...pb].map(cp);
  a.closed = false; a.type = 'line';
  removeItem(lb, b);
  return a;
}

// ---------- nomor string ----------
// scope: 'item' | 'layer' | 'all'
export function renumber(item, layer, newSn, scope) {
  const old = item.sn; let n = 0;
  if (scope === 'item') { item.sn = newSn; return 1; }
  const layers = scope === 'all' ? S.project.layers : [layer];
  for (const l of layers) for (const it of l.items) if (it.sn === old) { it.sn = newSn; n++; }
  return n;
}

// ---------- copy / paste / pindah ----------
export function copyItems(list) { return list.map(({ item }) => ({ type: item.type, sn: item.sn, closed: item.closed, pts: item.pts.map(cp) })); }
export function pasteItems(layer, clip, dx = 0, dy = 0, dz = 0, snOverride = null) {
  return clip.map(c => addItem(layer, { ...c, sn: snOverride ?? c.sn, pts: c.pts.map(p => [p[0] + dx, p[1] + dy, (+p[2] || 0) + dz, p[3]]) }));
}
export function moveItems(list, dx, dy, dz) {
  for (const { item } of list) for (const p of item.pts) { p[0] += dx; p[1] += dy; p[2] = (+p[2] || 0) + dz; }
}

// ---------- klip dalam / luar poligon ----------
// mode: 'inside' = simpan bagian di dalam batas, 'outside' = simpan bagian di luar
function splitPolyline(pts, closed, poly, keepInside) {
  const P = closed ? [...pts, pts[0]] : pts;
  const pieces = []; let cur = null;
  const inside = (x, y) => pointInPoly(x, y, poly);
  const n = poly.length;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    // titik potong segmen a-b dengan semua tepi batas
    const ts = [0, 1];
    for (let k = 0; k < n; k++) {
      const r = segIntersect(a, b, poly[k], poly[(k + 1) % n]);
      if (r && r.t > 1e-9 && r.t < 1 - 1e-9) ts.push(r.t);
    }
    ts.sort((x, y) => x - y);
    for (let j = 0; j < ts.length - 1; j++) {
      const t0 = ts[j], t1 = ts[j + 1]; if (t1 - t0 < 1e-12) continue;
      const tm = (t0 + t1) / 2;
      const lerp = (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)), t === 0 ? a[3] : t === 1 ? b[3] : ''];
      const mid = lerp(tm);
      const keep = inside(mid[0], mid[1]) === keepInside;
      if (keep) {
        const p0 = lerp(t0), p1 = lerp(t1);
        if (!cur) { cur = [p0]; pieces.push(cur); }
        cur.push(p1);
      } else cur = null;
    }
  }
  // string tertutup yang seluruhnya dipertahankan tetap tertutup
  if (closed && pieces.length === 1 && pieces[0].length === P.length) return [{ pts: pieces[0].slice(0, -1), closed: true }];
  // sambungkan potongan pertama & terakhir bila string tertutup terpotong di titik awal
  if (closed && pieces.length > 1) {
    const f = pieces[0], l = pieces[pieces.length - 1];
    if (same(f[0], P[0]) && same(l[l.length - 1], P[P.length - 1])) { pieces[0] = [...l, ...f.slice(1)]; pieces.pop(); }
  }
  return pieces.filter(p => p.length >= 2).map(p => ({ pts: p, closed: false }));
}
export function clipLayers(layers, polyPts, mode) {
  const poly = polyPts.map(p => [p[0], p[1]]);
  const keepInside = mode === 'inside';
  let removed = 0, created = 0;
  for (const ly of layers) {
    if (ly.locked || !ly.visible) continue;   // layer terkunci / tersembunyi tidak ikut diklip
    const out = [];
    for (const it of ly.items) {
      if (it.hidden) { out.push(it); continue; }   // objek tersembunyi dilindungi
      if (it.type === 'points') {
        const before = it.pts.length;
        it.pts = it.pts.filter(p => pointInPoly(p[0], p[1], poly) === keepInside);
        removed += before - it.pts.length;
        if (it.pts.length) out.push(it);
        continue;
      }
      const pieces = splitPolyline(it.pts, it.closed, poly, keepInside);
      if (!pieces.length) { removed++; continue; }
      if (pieces.length === 1 && pieces[0].closed === it.closed && pieces[0].pts.length === it.pts.length && pieces[0].pts.every((p, k) => same(p, it.pts[k]))) { out.push(it); continue; }
      pieces.forEach(pc => { out.push({ id: newId(), type: 'line', sn: it.sn, closed: pc.closed, pts: pc.pts.map(cp) }); created++; });
      removed++;
    }
    ly.items = out;
  }
  return { removed, created };
}

// klip DTM: buang segitiga di dalam / luar batas (berdasarkan titik berat)
export function clipDTM(dtm, polyPts, mode) {
  const poly = polyPts.map(p => [p[0], p[1]]);
  const keepInside = mode === 'inside';
  const tris = [];
  for (let i = 0; i < dtm.tris.length; i += 3) {
    const A = dtm.pts[dtm.tris[i]], B = dtm.pts[dtm.tris[i + 1]], C = dtm.pts[dtm.tris[i + 2]];
    if (pointInPoly((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, poly) === keepInside) tris.push(dtm.tris[i], dtm.tris[i + 1], dtm.tris[i + 2]);
  }
  return tris;
}

export { getLayer };

// ---------- titik mandiri (segmen 1 titik, seperti Surpac) ----------
// Titik mandiri disimpan dalam item 'points' per nomor string (sama dengan pembaca STR).
export function addStandalone(layer, sn, pts, ref) {
  let it = layer.items.find(i => i.type === 'points' && i.sn === sn);
  if (!it) {
    it = { id: newId(), type: 'points', sn, closed: false, pts: [] };
    const k = ref ? layer.items.indexOf(ref) : -1;
    layer.items.splice(k < 0 ? layer.items.length : k + 1, 0, it);
  }
  pts.forEach(p => it.pts.push(cp(p)));
  return it;
}
export function removeStandalone(layer, item, idx) {
  const [p] = item.pts.splice(idx, 1);
  if (!item.pts.length) removeItem(layer, item);
  return p;
}
// pecah satu segmen garis menjadi titik-titik mandiri (string tetap)
export function explodeToPoints(layer, item) {
  if (item.type === 'points') return { item, n: 0 };
  const pts = item.pts.slice();
  const pi = addStandalone(layer, item.sn, pts, item);
  removeItem(layer, item);
  return { item: pi, n: pts.length };
}
// pecah semua segmen bernomor string sama (dalam layer) menjadi titik mandiri
export function explodeString(layer, sn) {
  const segs = layer.items.filter(i => i.sn === sn && i.type === 'line');
  let n = 0, pi = null;
  for (const it of segs) { const r = explodeToPoints(layer, it); n += r.n; pi = r.item; }
  return { item: pi, n, segs: segs.length };
}
// putus garis di antara 2 vertex (sisi ke-i). Bagian yang tinggal 1 titik menjadi titik mandiri.
export function breakEdge(layer, item, i) {
  const n = item.pts.length;
  if (item.closed) {
    item.pts = [...item.pts.slice(i + 1), ...item.pts.slice(0, i + 1)];
    item.closed = false;
    return { lines: [item], points: 0 };
  }
  const a = item.pts.slice(0, i + 1), b = item.pts.slice(i + 1);
  const lines = []; let points = 0;
  if (a.length >= 2) { item.pts = a; lines.push(item); }
  if (b.length >= 2) { const [nb] = insertAfter(layer, item, [{ ...item, pts: b, closed: false }]); lines.push(nb); }
  if (a.length === 1) { addStandalone(layer, item.sn, a, item); points++; }
  if (b.length === 1) { addStandalone(layer, item.sn, b, item); points++; }
  if (a.length < 2) removeItem(layer, item);
  return { lines, points };
}
// ---------- join umum: ujung garis / titik mandiri ----------
// A, B: { layer, item, end: 'start'|'end' } untuk garis, atau { layer, item, idx } untuk titik mandiri.
// Hasil memakai nomor string & layer dari A (yang diklik pertama). Ujung baru hasil = 'end'.
export function joinAny(A, B) {
  const isPt = (X) => X.item.type === 'points';
  if (!isPt(A) && !isPt(B) && A.item === B.item) return { item: joinStrings(A.layer, A.item, A.end, B.layer, B.item, B.end), closed: true };
  if (isPt(A) && isPt(B) && A.item === B.item && A.idx === B.idx) return null;
  const seqA = isPt(A) ? [A.item.pts[A.idx]] : (A.end === 'end' ? A.item.pts.slice() : A.item.pts.slice().reverse());
  let seqB = isPt(B) ? [B.item.pts[B.idx]] : (B.end === 'start' ? B.item.pts.slice() : B.item.pts.slice().reverse());
  if (same(seqA[seqA.length - 1], seqB[0])) seqB = seqB.slice(1);
  const pts = [...seqA, ...seqB].map(cp);
  const sn = A.item.sn;
  // hapus sumber (titik mandiri: indeks besar dulu bila satu item)
  const ptsDel = [A, B].filter(isPt).sort((x, y) => (x.item === y.item ? y.idx - x.idx : 0));
  let res;
  if (!isPt(A)) { res = A.item; res.pts = pts; res.closed = false; res.type = 'line'; }
  else {
    res = { id: newId(), type: 'line', sn, closed: false, pts };
    const k = A.layer.items.indexOf(A.item);
    A.layer.items.splice(k < 0 ? A.layer.items.length : k + 1, 0, res);
  }
  if (!isPt(B)) removeItem(B.layer, B.item);
  for (const X of ptsDel) removeStandalone(X.layer, X.item, X.idx);
  return { item: res, closed: false };
}
