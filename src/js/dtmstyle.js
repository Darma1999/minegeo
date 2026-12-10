// MineGeo - gaya tampilan DTM (warna elevasi gradasi / per level, satu warna, kemiringan)
export const PALETTES = {
  terrain: { label: 'Terrain (biru–hijau–cokelat–putih)', stops: ['#2c6e8f', '#3f9e7a', '#8cc56b', '#e3d98a', '#d4a15e', '#a46a4a', '#efeae2'] },
  spectral: { label: 'Spektral (biru → merah)', stops: ['#3b4cc0', '#4f9fd5', '#7fd1b9', '#e9f1a6', '#fbd17a', '#ef8a4a', '#c23b3b'] },
  coolwarm: { label: 'Sejuk–hangat', stops: ['#2c7bb6', '#abd9e9', '#f3f1d0', '#fdae61', '#d7191c'] },
  viridis: { label: 'Viridis (ramah mata & buta warna)', stops: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
  earth: { label: 'Tanah (cokelat lembut)', stops: ['#4a3b2f', '#7b5f47', '#a98b66', '#cfbf98', '#ece4cc'] },
  bluegreen: { label: 'Biru–hijau', stops: ['#08306b', '#2171b5', '#6baed6', '#74c476', '#238b45'] },
  grey: { label: 'Abu-abu', stops: ['#2b3038', '#e2e6eb'] },
  slope: { label: 'Kemiringan (hijau → merah)', stops: ['#1a9850', '#91cf60', '#d9ef8b', '#fee08b', '#fc8d59', '#d73027', '#7f0000'] }
};
const h2 = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const cacheP = {};
export function paletteColor(name, t) {
  const P = PALETTES[name] || PALETTES.terrain;
  const st = cacheP[name] || (cacheP[name] = P.stops.map(h2));
  t = Math.max(0, Math.min(1, isFinite(t) ? t : 0));
  const f = t * (st.length - 1), i = Math.min(st.length - 2, Math.floor(f)), u = f - i;
  if (st.length === 1) return st[0];
  return [0, 1, 2].map(k => Math.round(st[i][k] + (st[i + 1][k] - st[i][k]) * u));
}
export const DTM_DEFAULT = {
  color: 'single', palette: 'terrain', interval: 0, single: '#f0b46a',
  faces: true, shade: true, flat: true, opacity: 1,
  edges: false, edgeColor: '#1e293b', edgeOpacity: 0.7,
  slopeClasses: [5, 10, 15, 20, 30, 45, 60], slopePalette: 'slope'
};
// tampilan solid: padat, sisi atas / samping / bawah dibedakan nada warnanya + garis tepi tegas
export const SOLID_STYLE = { ...DTM_DEFAULT, color: 'faces', shade: true, flat: true, opacity: 1, edges: false, outline: true, outlineColor: '#0b1220' };
export const solidStyle = (color) => ({ ...SOLID_STYLE, single: color || '#f59e0b' });
// nada warna per arah normal segitiga (normal mengikuti urutan titik; solid = normal ke luar)
export const FACE_TONE = { top: 1, wall: 0.72, bottom: 0.46 };
export function faceColor(rgb, A, B, C) {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz) || 1, c = nz / L;
  const k = c > 0.35 ? FACE_TONE.top : c < -0.35 ? FACE_TONE.bottom : FACE_TONE.wall;
  // sisi bawah sedikit digeser ke biru-abu supaya beda jelas dari sisi atas walau terkena cahaya
  if (k === FACE_TONE.bottom) return [Math.round(rgb[0] * k * 0.9 + 18), Math.round(rgb[1] * k * 0.95 + 20), Math.round(rgb[2] * k + 34)];
  return [Math.round(rgb[0] * k), Math.round(rgb[1] * k), Math.round(rgb[2] * k)];
}
export const hexToRgb = (h) => { const x = String(h || '#8fa3b8').replace('#', ''); const v = x.length === 3 ? x.split('').map(c => c + c).join('') : x.padEnd(6, '0'); return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
export function dtmStyle(d) {
  if (!d.style) {
    const s = { ...DTM_DEFAULT };
    // kompatibel versi lama
    if (d.mode === 'wire') { s.faces = false; s.edges = true; s.edgeColor = '#22d3ee'; s.edgeOpacity = 0.9; }
    else if (d.mode === 'solid') { s.color = 'single'; }
    else if (d.mode === 'shade') { s.color = 'elev'; s.palette = 'spectral'; s.edges = false; }
    d.style = s;
  }
  return d.style;
}
// kemiringan segitiga (derajat)
export function slopeDeg(A, B, C) {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
  const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const h = Math.hypot(nx, ny);
  return Math.atan2(h, Math.abs(nz)) * 180 / Math.PI;
}
// gradien bidang segitiga: kemiringan (derajat & persen) dan arah turun (dip direction)
export function planeSlope(A, B, C) {
  const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
  if (Math.abs(det) < 1e-12) return null;
  const a = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / det;
  const b = ((C[2] - A[2]) * (B[0] - A[0]) - (B[2] - A[2]) * (C[0] - A[0])) / det;
  const g = Math.hypot(a, b);
  const dipDir = ((Math.atan2(-a, -b) * 180 / Math.PI) % 360 + 360) % 360 + 0;
  return { pct: g * 100, deg: Math.atan(g) * 180 / Math.PI, dipDir, flat: g < 1e-9 };
}
