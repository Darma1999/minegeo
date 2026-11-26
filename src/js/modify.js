// MineGeo - modifikasi geometri: offset (gaya Surpac), putar, skala, cermin, bentuk dengan ukuran
const D2R = Math.PI / 180;

// ---------- offset horizontal dengan miter, Z: konstan / grade / sudut ----------
// side: +1 = kanan arah string, -1 = kiri. vmode: 'dz' | 'grade' | 'angle'
export function offsetPolyline(pts, closed, dist, side = 1, vmode = 'dz', vval = 0) {
  const P = pts, n = P.length;
  if (n < 2) return null;
  const d = Math.abs(dist) * side;
  // beda tinggi dari jarak horizontal
  let dz = 0;
  if (vmode === 'dz') dz = +vval || 0;
  else if (vmode === 'grade') dz = Math.abs(dist) * (+vval || 0) / 100;
  else if (vmode === 'angle') dz = Math.abs(dist) * Math.tan((+vval || 0) * D2R);
  const segN = [];
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    segN.push(L > 1e-12 ? [dy / L, -dx / L] : null); // normal kanan
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const nPrev = i > 0 ? segN[i - 1] : (closed ? segN[m - 1] : null);
    const nNext = i < m ? segN[i] : null;
    let nx, ny;
    if (nPrev && nNext) {
      // titik potong dua garis offset (miter) — jarak tegak lurus tepat = d pada kedua segmen
      const sx = nPrev[0] + nNext[0], sy = nPrev[1] + nNext[1];
      const dot = 1 + nPrev[0] * nNext[0] + nPrev[1] * nNext[1];
      if (dot < 1e-6) { nx = nNext[0]; ny = nNext[1]; }          // berbalik 180°
      else {
        let k = 1 / dot;                                            // = 1 / cos²(θ/2)
        if (k > 25) k = 25;                                         // batasi miter pada sudut sangat tajam
        nx = sx * k; ny = sy * k;
      }
    } else { const nn = nPrev || nNext || [0, 0]; nx = nn[0]; ny = nn[1]; }
    const p = P[i];
    out.push([p[0] + nx * d, p[1] + ny * d, (+p[2] || 0) + dz, p[3] || '']);
  }
  return out;
}
// tentukan sisi (kanan +1 / kiri -1) dari titik klik terhadap segmen terdekat
export function sideOfPoint(pts, closed, q) {
  let best = Infinity, side = 1; const n = pts.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    let t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]);
    if (d < best) { best = d; side = (dx * (q[1] - a[1]) - dy * (q[0] - a[0])) > 0 ? -1 : 1; }
  }
  return side;
}

// ---------- transformasi ----------
export function centroidOf(list) {
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (const it of list) for (const p of it.pts) { sx += p[0]; sy += p[1]; sz += +p[2] || 0; n++; }
  return n ? [sx / n, sy / n, sz / n] : [0, 0, 0];
}
// sudut dalam derajat, positif = berlawanan jarum jam (konvensi AutoCAD)
export function rotateItems(list, base, angleDeg) {
  const a = angleDeg * D2R, c = Math.cos(a), s = Math.sin(a);
  for (const it of list) for (const p of it.pts) {
    const x = p[0] - base[0], y = p[1] - base[1];
    p[0] = base[0] + x * c - y * s; p[1] = base[1] + x * s + y * c;
  }
}
export function scaleItems(list, base, f, scaleZ = false) {
  for (const it of list) for (const p of it.pts) {
    p[0] = base[0] + (p[0] - base[0]) * f; p[1] = base[1] + (p[1] - base[1]) * f;
    if (scaleZ) p[2] = base[2] + ((+p[2] || 0) - base[2]) * f;
  }
}
// cermin terhadap garis A-B (horizontal)
export function mirrorPoints(pts, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1;
  return pts.map(p => {
    const t = ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2;
    const fx = A[0] + t * dx, fy = A[1] + t * dy;
    return [2 * fx - p[0], 2 * fy - p[1], +p[2] || 0, p[3] || ''];
  });
}

// ---------- bentuk dengan ukuran ----------
// azimuth: derajat dari Utara searah jarum jam
export const dirAz = (az) => [Math.sin(az * D2R), Math.cos(az * D2R)];
export function lineByLength(start, length, az, vmode = 'dz', vval = 0) {
  const [ux, uy] = dirAz(az);
  let dz = 0;
  if (vmode === 'dz') dz = +vval || 0; else if (vmode === 'grade') dz = length * (+vval || 0) / 100; else if (vmode === 'angle') dz = length * Math.tan((+vval || 0) * D2R);
  return [[start[0], start[1], +start[2] || 0, ''], [start[0] + ux * length, start[1] + uy * length, (+start[2] || 0) + dz, '']];
}
// persegi panjang: titik sudut awal, lebar searah azimuth, tinggi ke kiri (berlawanan jarum jam)
export function rectangle(corner, width, height, az = 90) {
  const [ux, uy] = dirAz(az); const vx = -uy, vy = ux; // tegak lurus ke kiri
  const z = +corner[2] || 0;
  return [[corner[0], corner[1], z, ''], [corner[0] + ux * width, corner[1] + uy * width, z, ''],
    [corner[0] + ux * width + vx * height, corner[1] + uy * width + vy * height, z, ''], [corner[0] + vx * height, corner[1] + vy * height, z, '']];
}
export function regularPolygon(center, radius, n, rotAz = 0) {
  const z = +center[2] || 0; const out = [];
  for (let k = 0; k < n; k++) { const [ux, uy] = dirAz(rotAz + k * 360 / n); out.push([center[0] + ux * radius, center[1] + uy * radius, z, '']); }
  return out;
}
export function circle(center, radius, segs = 72) { return regularPolygon(center, radius, Math.max(8, segs | 0), 0); }
