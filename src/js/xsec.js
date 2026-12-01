// MineGeo - penampang banyak (cross section) dari garis yang dipilih pengguna
// Urutan penampang = urutan garis dipilih (tidak diurutkan otomatis). Garis penampang boleh berupa polyline
// (chainage diukur sepanjang garis). Profil DTM diambil di setiap perpotongan dengan sisi segitiga TIN (eksak
// untuk TIN linear) + vertex garis; string lain yang memotong garis ditandai sebagai titik.
import { segIntersect } from './geom.js';

export const XS_DEFAULTS = {
  vexag: 2, hscale: 1, gap: 20, layout: 'stack', cols: 2, chStep: 0, zStep: 0,
  textColor: '#e2e8f0', textSize: 11, frameColor: '#64748b', gridColor: '#334155', hitSize: 3,
  lineWidth: 2, lineStyle: 'solid', showGrid: true, showHits: true, showLabels: true, title: 'Penampang'
};
export const XS_COLORS = ['#10b981', '#f97316', '#3b82f6', '#e11d48', '#a855f7', '#0ea5e9'];

// titik di sepanjang polyline pada chainage ch
export function pointAtCh(line, ch) {
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (ch <= acc + L || i === line.length - 1) { const t = L > 0 ? Math.max(0, Math.min(1, (ch - acc) / L)) : 0; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }
    acc += L;
  }
  return line[0] ? [line[0][0], line[0][1]] : [0, 0];
}
export function lineLen(line) { let L = 0; for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return L; }

// profil eksak sepanjang polyline: perpotongan dengan sisi TIN (index = TinIndex) + vertex garis
export function profileAlong(dtm, index, line) {
  const T = dtm.tris, P = dtm.pts;
  const segs = [];
  let acc = 0;
  const all = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L <= 0) continue;
    const ts = new Set([0, 1]);
    const bx0 = Math.min(a[0], b[0]), bx1 = Math.max(a[0], b[0]), by0 = Math.min(a[1], b[1]), by1 = Math.max(a[1], b[1]);
    for (let t = 0; t < T.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const p = P[T[t + e]], q = P[T[t + (e + 1) % 3]];
        if (Math.max(p[0], q[0]) < bx0 || Math.min(p[0], q[0]) > bx1 || Math.max(p[1], q[1]) < by0 || Math.min(p[1], q[1]) > by1) continue;
        const r = segIntersect(a, b, p, q); if (r) ts.add(r.t);
      }
    }
    const sorted = [...ts].sort((x, y) => x - y);
    for (const t of sorted) {
      const x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
      // sedikit ke dalam agar titik tepat di sisi tetap terbaca
      let z = index.zAt(x, y);
      if (z == null && (t === 0 || t === 1)) z = index.zAt(x + (b[0] - a[0]) * 1e-9 * (t === 0 ? 1 : -1), y + (b[1] - a[1]) * 1e-9 * (t === 0 ? 1 : -1));
      all.push([acc + t * L, z]);
    }
    acc += L;
  }
  let cur = [];
  for (const p of all) {
    if (p[1] == null) { if (cur.length > 1) segs.push(cur); cur = []; continue; }
    if (cur.length && Math.abs(cur[cur.length - 1][0] - p[0]) < 1e-9) continue;
    cur.push(p);
  }
  if (cur.length > 1) segs.push(cur);
  return segs;
}
// perpotongan string lain dengan polyline penampang
export function hitsAlong(line, pts, closed) {
  const out = []; let acc = 0;
  const n = pts.length, m = closed ? n : n - 1;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let k = 0; k < m; k++) {
      const p = pts[k], q = pts[(k + 1) % n];
      const r = segIntersect(a, b, p, q);
      if (r) out.push([acc + r.t * L, (+p[2] || 0) + r.u * ((+q[2] || 0) - (+p[2] || 0))]);
    }
    acc += L;
  }
  return out;
}
// elevasi profil pada chainage ch (interpolasi linear di antara titik profil = eksak pada TIN)
export function zAtCh(segs, ch) {
  for (const s of segs) {
    if (ch < s[0][0] - 1e-9 || ch > s[s.length - 1][0] + 1e-9) continue;
    for (let i = 1; i < s.length; i++) if (ch <= s[i][0] + 1e-12) { const a = s[i - 1], b = s[i]; const t = b[0] > a[0] ? (ch - a[0]) / (b[0] - a[0]) : 0; return a[1] + t * (b[1] - a[1]); }
  }
  return null;
}
// hitung semua penampang. lines: [{ name, pts }], dtms: [{ d, index, color, width, style }], layers: [{ ly, items }]
export function computeSections(lines, dtms, strings) {
  return lines.map((ln, k) => {
    const line = ln.pts.map(p => [p[0], p[1]]);
    const L = lineLen(line);
    const prof = dtms.map(x => ({ name: x.d.name, color: x.color, width: x.width, style: x.style, segs: profileAlong(x.d, x.index, line) }));
    const hits = [];
    for (const s of strings) for (const h of hitsAlong(line, s.pts, s.closed)) hits.push({ ch: h[0], z: h[1], color: s.color, label: s.label });
    let zmin = Infinity, zmax = -Infinity;
    prof.forEach(p => p.segs.forEach(sg => sg.forEach(q => { if (q[1] < zmin) zmin = q[1]; if (q[1] > zmax) zmax = q[1]; })));
    hits.forEach(h => { if (h.z < zmin) zmin = h.z; if (h.z > zmax) zmax = h.z; });
    if (!isFinite(zmin)) { zmin = 0; zmax = 1; }
    if (zmax - zmin < 1) { zmax += 0.5; zmin -= 0.5; }
    return { k, name: ln.name, line, L, prof, hits, zmin, zmax };
  });
}
export function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9)))); const m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }

// tata letak kertas dunia (satuan meter peta) — dipakai untuk plot ke layer DAN untuk pratinjau
export function layoutSections(secs, o) {
  const hs = o.hscale || 1, vs = hs * (o.vexag || 1);
  const boxes = secs.map(s => ({ w: s.L * hs, h: (s.zmax - s.zmin) * vs, s }));
  const out = []; const gap = o.gap ?? 20; const pad = gap * 0.6;
  if (o.layout === 'row') { let x = 0; for (const b of boxes) { out.push({ ...b, x, y: 0 }); x += b.w + gap + pad * 2; } }
  else if (o.layout === 'grid') {
    const cols = Math.max(1, o.cols | 0 || 2); const cw = Math.max(...boxes.map(b => b.w)) + gap + pad * 2;
    let top = 0;
    for (let r = 0; r * cols < boxes.length; r++) { const row = boxes.slice(r * cols, (r + 1) * cols); const rh = Math.max(...row.map(b => b.h)); row.forEach((b, c) => out.push({ ...b, x: c * cw, y: top })); top -= rh + gap + pad * 2; }
  } else { let y = 0; for (const b of boxes) { out.push({ ...b, x: 0, y }); y -= b.h + gap + pad * 2; } }
  return out;
}
// geometri 2D untuk ditulis ke layer: item MineGeo (koordinat peta) — bingkai, grid, profil, titik potong, label (deskripsi)
// sn: 9000 bingkai & grid, 9001.. profil per DTM, 9100 titik potong, 9200 label
export function plotItems(secs, o, origin) {
  const hs = o.hscale || 1, vs = hs * (o.vexag || 1);
  const lay = layoutSections(secs, o);
  const items = []; const [ox, oy] = origin;
  for (const b of lay) {
    const s = b.s; const x0 = ox + b.x, yTop = oy + b.y;   // sudut kiri atas kotak
    const X = (ch) => x0 + ch * hs, Y = (z) => yTop - (s.zmax - z) * vs;
    const zt = s.zmax, zb = s.zmin;
    items.push({ type: 'line', sn: 9000, closed: true, pts: [[X(0), Y(zb), zb, `${s.name}`], [X(s.L), Y(zb), zb, ''], [X(s.L), Y(zt), zt, ''], [X(0), Y(zt), zt, '']] });
    if (o.showGrid !== false) {
      const cs = o.chStep > 0 ? o.chStep : niceStep(s.L / 8), zs = o.zStep > 0 ? o.zStep : niceStep((zt - zb) / 5);
      for (let c = cs; c < s.L - 1e-9; c += cs) items.push({ type: 'line', sn: 9000, closed: false, pts: [[X(c), Y(zb), zb, `CH ${+c.toFixed(3)}`], [X(c), Y(zt), zt, '']] });
      for (let z = Math.ceil(zb / zs) * zs; z <= zt + 1e-9; z += zs) items.push({ type: 'line', sn: 9000, closed: false, pts: [[X(0), Y(z), z, `RL ${+z.toFixed(3)}`], [X(s.L), Y(z), z, '']] });
    }
    s.prof.forEach((p, i) => p.segs.forEach(sg => items.push({ type: 'line', sn: 9001 + i, closed: false, pts: sg.map((q, j) => [X(q[0]), Y(q[1]), q[1], j === 0 ? p.name : '']) })));
    if (o.showHits !== false && s.hits.length) items.push({ type: 'points', sn: 9100, closed: false, pts: s.hits.map(h => [X(h.ch), Y(h.z), h.z, h.label || '']) });
    if (o.showLabels !== false) items.push({ type: 'points', sn: 9200, closed: false, pts: [[X(0), Y(zt) + 2 * vs / (o.vexag || 1), zt, `${s.name}  L=${s.L.toFixed(3)} m  VE ${o.vexag}×`]] });
  }
  return items;
}
