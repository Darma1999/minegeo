// Model kamera foto udara (pinhole) + penyelesaian pose dari titik kontrol + pembaca EXIF/XMP drone.
// Kamera: posisi C (E, N, H), heading/yaw (° searah jarum jam dari Utara), pitch (° dari horizontal, negatif = menunduk),
// roll (°), panjang fokus f (piksel), titik pusat (cx, cy) = tengah foto.
const D2R = Math.PI / 180;

export function basis(cam) {
  const y = cam.yaw * D2R, p = cam.pitch * D2R, r = (cam.roll || 0) * D2R;
  const f = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  const r0 = [Math.cos(y), -Math.sin(y), 0];
  const u0 = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const c = Math.cos(r), s = Math.sin(r);
  return { f, r: r0.map((v, i) => v * c + u0[i] * s), u: u0.map((v, i) => -r0[i] * s + v * c) };
}
// titik dunia → koordinat kamera [xc (kanan), yc (bawah), zc (depan)]
export function toCam(cam, B, P) {
  const d = [P[0] - cam.x, P[1] - cam.y, (+P[2] || 0) - cam.z];
  return [d[0] * B.r[0] + d[1] * B.r[1] + d[2] * B.r[2], -(d[0] * B.u[0] + d[1] * B.u[1] + d[2] * B.u[2]), d[0] * B.f[0] + d[1] * B.f[1] + d[2] * B.f[2]];
}
export const camToPix = (cam, c) => [cam.cx + cam.f * c[0] / c[2], cam.cy + cam.f * c[1] / c[2]];
export function project(cam, P, B = basis(cam)) { const c = toCam(cam, B, P); return c[2] > 1e-6 ? camToPix(cam, c) : null; }

// proyeksi polyline dengan pemotongan bidang dekat (bagian di belakang kamera dibuang)
export function projectPolyline(cam, pts, closed, B = basis(cam), near = 0.5) {
  const C = pts.map(p => toCam(cam, B, p));
  const n = C.length, segs = []; let cur = null;
  const push = (c) => { const q = camToPix(cam, c); if (!cur) { cur = []; segs.push(cur); } cur.push(q); };
  const m = closed ? n : n - 1;
  if (n === 1) { if (C[0][2] > near) segs.push([camToPix(cam, C[0])]); return segs; }
  for (let i = 0; i < m; i++) {
    const a = C[i], b = C[(i + 1) % n];
    const ina = a[2] > near, inb = b[2] > near;
    if (!ina && !inb) { cur = null; continue; }
    const cut = () => { const t = (near - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]; };
    if (ina) { if (!cur) push(a); } else { cur = null; push(cut()); }
    if (inb) push(b); else { push(cut()); cur = null; }
  }
  return segs;
}

// ---------- penyelesaian pose (Levenberg–Marquardt) ----------
// gcps: [{u, v, X, Y, Z}]. Parameter: x y z yaw pitch roll f (f dikunci bila titik < 4 atau opts.fixF).
export function residuals(cam, gcps) {
  const B = basis(cam); const out = [];
  for (const g of gcps) {
    const c = toCam(cam, B, [g.X, g.Y, g.Z]);
    if (c[2] <= 1e-6) { out.push(1e4, 1e4); continue; }
    const q = camToPix(cam, c); out.push(q[0] - g.u, q[1] - g.v);
  }
  return out;
}
const rms = (r) => Math.sqrt(r.reduce((s, v) => s + v * v, 0) / Math.max(1, r.length / 2));
function solveLinear(A, b) {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-300) return null;
    for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}
const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'f'];
// opts: { fixF, fixPos }. Mulai dari kamera sekarang + beberapa tebakan arah lain, ambil hasil terbaik.
export function solvePose(cam0, gcps, opts = {}) {
  const on = gcps.filter(g => g.on !== false);
  if (on.length < 3) throw new Error('Butuh minimal 3 titik kontrol (disarankan 5–8 yang menyebar)');
  const fixF = opts.fixF || on.length < 4;
  // bekerja dalam koordinat lokal (dikurangi titik tengah GCP) agar numerik stabil
  const o = [0, 1, 2].map(k => on.reduce((s, g) => s + [g.X, g.Y, g.Z][k], 0) / on.length);
  const G = on.map(g => ({ u: g.u, v: g.v, X: g.X - o[0], Y: g.Y - o[1], Z: g.Z - o[2] }));
  const toL = (c) => ({ ...c, x: c.x - o[0], y: c.y - o[1], z: c.z - o[2], yaw: c.yaw * D2R, pitch: c.pitch * D2R, roll: (c.roll || 0) * D2R });
  const fromL = (c) => ({ ...c, x: c.x + o[0], y: c.y + o[1], z: c.z + o[2], yaw: c.yaw / D2R, pitch: c.pitch / D2R, roll: c.roll / D2R });
  // residual memakai derajat di basis(); bungkus agar LM bekerja dalam radian
  const wrap = (fn) => (c, g) => fn({ ...c, yaw: c.yaw / D2R, pitch: c.pitch / D2R, roll: c.roll / D2R }, g);
  const resR = wrap(residuals);
  const free = KEYS.filter(k => !(k === 'f' && fixF) && !(opts.fixPos && (k === 'x' || k === 'y' || k === 'z')));
  const run = (c0) => lmR(c0, G, free, resR);
  const spread = Math.max(...G.map(g => Math.hypot(g.X, g.Y, g.Z)), 10);
  const starts = [toL(cam0)];
  for (const yaw of [0, 60, 120, 180, 240, 300]) for (const pitch of [-35, -65]) {
    const Dd = spread * 2.5; const yr = yaw * D2R, pr = pitch * D2R;
    starts.push({ ...toL(cam0), x: -Math.sin(yr) * Math.cos(pr) * Dd, y: -Math.cos(yr) * Math.cos(pr) * Dd, z: -Math.sin(pr) * Dd, yaw: yr, pitch: pr, roll: 0 });
  }
  let best = null;
  for (const s of starts) { const r = run(s); if (!best || r.err < best.err) best = r; if (best.rms < 0.05) break; }
  const cam = fromL(best.cam);
  cam.yaw = ((cam.yaw % 360) + 540) % 360 - 180;
  const res = residuals(cam, on);
  return { cam, rms: rms(res), per: on.map((g, i) => Math.hypot(res[2 * i], res[2 * i + 1])), fixF };
}
function lmR(cam0, gcps, free, resFn, iters = 300) {
  let cam = { ...cam0 }; let r = resFn(cam, gcps); let e = r.reduce((s, v) => s + v * v, 0); let lam = 1e-3;
  const step = { x: 1e-4, y: 1e-4, z: 1e-4, yaw: 1e-7, pitch: 1e-7, roll: 1e-7, f: 1e-3 };
  for (let it = 0; it < iters; it++) {
    const J = free.map(k => { const c2 = { ...cam, [k]: cam[k] + step[k] }; const r2 = resFn(c2, gcps); return r2.map((v, i) => (v - r[i]) / step[k]); });
    const n = free.length; const A = Array.from({ length: n }, () => Array(n).fill(0)); const g = Array(n).fill(0);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { let s = 0; for (let k = 0; k < r.length; k++) s += J[i][k] * J[j][k]; A[i][j] = s; } let s = 0; for (let k = 0; k < r.length; k++) s += J[i][k] * r[k]; g[i] = -s; }
    let improved = false;
    for (let tries = 0; tries < 14; tries++) {
      const Ad = A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-12 : v)));
      const dx = solveLinear(Ad, g); if (!dx) { lam *= 10; continue; }
      const c2 = { ...cam }; free.forEach((k, i) => { c2[k] += dx[i]; });
      if (c2.f <= 1) { lam *= 10; continue; }
      const r2 = resFn(c2, gcps); const e2 = r2.reduce((s, v) => s + v * v, 0);
      if (e2 < e) { const de = e - e2; cam = c2; r = r2; e = e2; lam = Math.max(lam / 3, 1e-12); improved = true; if (de < 1e-16 * (1 + e)) it = iters; break; }
      lam *= 8;
    }
    if (!improved) break;
  }
  return { cam, err: e, rms: rms(r) };
}

// ---------- EXIF / XMP (JPEG drone) ----------
export function readExif(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const out = {};
  // XMP (teks) — DJI menyimpan sudut gimbal & ketinggian di sini
  const head = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 400000)));
  const xmp = head.indexOf('<x:xmpmeta') >= 0 ? head.slice(head.indexOf('<x:xmpmeta'), head.indexOf('</x:xmpmeta>') + 12) : '';
  const xv = (name) => { const m = xmp.match(new RegExp(`(?:drone-dji|Camera|crs|tiff|exif):${name}="([^"]+)"`, 'i')) || xmp.match(new RegExp(`<(?:drone-dji|Camera):${name}>([^<]+)<`, 'i')); return m ? parseFloat(m[1]) : undefined; };
  for (const k of ['GimbalYawDegree', 'GimbalPitchDegree', 'GimbalRollDegree', 'FlightYawDegree', 'FlightPitchDegree', 'FlightRollDegree', 'AbsoluteAltitude', 'RelativeAltitude', 'GpsLatitude', 'GpsLongitude', 'GpsLongtitude']) { const v = xv(k); if (v !== undefined && isFinite(v)) out[k] = v; }
  // EXIF (TIFF di segmen APP1)
  let i = 2;
  while (i + 4 < u8.length && u8[i] === 0xFF) {
    const mk = u8[i + 1], len = (u8[i + 2] << 8) | u8[i + 3];
    if (mk === 0xE1 && u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66) { try { parseTiff(u8, i + 10, out); } catch { } break; }
    if (mk === 0xDA) break;
    i += 2 + len;
  }
  if (out.lat === undefined && out.GpsLatitude !== undefined) { out.lat = out.GpsLatitude; out.lon = out.GpsLongitude ?? out.GpsLongtitude; }
  return out;
}
// gambar kecil yang tertanam di EXIF (IFD1) dari potongan awal berkas JPEG → byte JPEG atau null
export function exifThumb(u8) {
  try {
    let i = 2;
    while (i + 4 < u8.length && u8[i] === 0xFF) {
      const mk = u8[i + 1], len = (u8[i + 2] << 8) | u8[i + 3];
      if (mk === 0xDA) return null;
      if (mk === 0xE1 && u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66) {
        const t = i + 10, le = u8[t] === 0x49, dv = new DataView(u8.buffer, u8.byteOffset), U16 = (o) => dv.getUint16(t + o, le), U32 = (o) => dv.getUint32(t + o, le);
        const i0 = U32(4), i1 = U32(i0 + 2 + U16(i0) * 12); if (!i1) return null;
        let off = 0, n = 0;
        for (let k = 0, c = U16(i1); k < c; k++) { const e = i1 + 2 + k * 12, tag = U16(e); if (tag === 0x0201) off = U32(e + 8); if (tag === 0x0202) n = U32(e + 8); }
        const a = t + off; if (!off || n < 100 || a + n > u8.length || u8[a] !== 0xFF || u8[a + 1] !== 0xD8) return null;
        return u8.slice(a, a + n);
      }
      i += 2 + len;
    }
  } catch { }
  return null;
}
function parseTiff(u8, t0, out) {
  const le = u8[t0] === 0x49;
  const dv = new DataView(u8.buffer, u8.byteOffset);
  const U16 = (o) => dv.getUint16(t0 + o, le), U32 = (o) => dv.getUint32(t0 + o, le);
  const rat = (o) => { const a = U32(o), b = U32(o + 4); return b ? a / b : 0; };
  const ifd = (off) => {
    const n = U16(off); const tags = {};
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12, tag = U16(e), type = U16(e + 2), cnt = U32(e + 4);
      const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
      const vo = size * cnt > 4 ? U32(e + 8) : e + 8;
      let v;
      if (type === 2) { v = ''; for (let j = 0; j < cnt - 1; j++) v += String.fromCharCode(u8[t0 + vo + j]); }
      else if (type === 5 || type === 10) { v = []; for (let j = 0; j < cnt; j++) v.push(rat(vo + j * 8)); if (cnt === 1) v = v[0]; }
      else if (type === 3) v = U16(vo); else if (type === 4) v = U32(vo); else v = u8[t0 + vo];
      tags[tag] = v;
    }
    return tags;
  };
  const t = ifd(U32(4));
  if (t[0x010F]) out.make = t[0x010F]; if (t[0x0110]) out.model = t[0x0110];
  if (t[0x8769]) { const x = ifd(t[0x8769]); if (x[0x920A]) out.focal = x[0x920A]; if (x[0xA405]) out.focal35 = x[0xA405]; if (x[0xA002]) out.w = x[0xA002]; if (x[0xA003]) out.h = x[0xA003]; }
  if (t[0x8825]) {
    const g = ifd(t[0x8825]); const dms = (a) => Array.isArray(a) ? a[0] + a[1] / 60 + a[2] / 3600 : a;
    if (g[2] && g[4]) { out.lat = dms(g[2]) * (g[1] === 'S' ? -1 : 1); out.lon = dms(g[4]) * (g[3] === 'W' ? -1 : 1); }
    if (g[6] !== undefined) out.alt = g[6] * (g[5] === 1 ? -1 : 1);
  }
}
// panjang fokus piksel dari fokus ekuivalen 35 mm (diagonal 43,27 mm)
export const focalPx = (f35, w, h) => f35 * Math.hypot(w, h) / 43.2666;
export const fovDeg = (f, w) => 2 * Math.atan(w / 2 / f) / D2R;
