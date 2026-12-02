// MineGeo - alat gambar bentuk ala AutoCAD: persegi panjang, lingkaran, busur, poligon beraturan, elips.
// Titik ditentukan dengan klik (snap berlaku) atau diketik di baris perintah (x,y / @dx,dy / @jarak<sudut);
// parameter diatur di panel melayang yang tetap terbuka selama menggambar (bisa digeser, tidak menghalangi layar).
import { S, emit, activeLayer, addItem, checkpoint, setSel } from './state.js';
import { toast, esc } from './ui.js';

// ================= geometri murni (diuji di tests/accuracy.mjs) =================
const rad = (d) => d * Math.PI / 180;
// arah azimuth (° dari Utara searah jarum jam) → vektor satuan
export const dirAz = (az) => [Math.sin(rad(az)), Math.cos(rad(az))];
export const azOf = (a, b) => { let t = Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI; return t < 0 ? t + 360 : t; };

// persegi panjang: p1 = sudut pertama (atau pusat bila center), p2 = sudut berlawanan / kursor.
// az = azimuth sisi "lebar" (90 = sejajar sumbu X). W/H > 0 = ukuran dikunci (arah mengikuti kursor).
export function rectPts(p1, p2, o = {}) {
  const az = o.az ?? 90, z = p1[2] ?? 0;
  const [ux, uy] = dirAz(az), vx = -uy, vy = ux;   // v = 90° berlawanan jarum jam dari u
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
  let du = dx * ux + dy * uy, dv = dx * vx + dy * vy;
  if (o.W > 0) du = (du < 0 ? -1 : 1) * (o.center ? o.W / 2 : o.W);
  if (o.H > 0) dv = (dv < 0 ? -1 : 1) * (o.center ? o.H / 2 : o.H);
  let c;
  if (o.center) c = [[-du, -dv], [du, -dv], [du, dv], [-du, dv]];
  else c = [[0, 0], [du, 0], [du, dv], [0, dv]];
  // urutan berlawanan jarum jam agar arah string konsisten
  const area = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1]);
  if (area < 0) c = [c[0], c[3], c[2], c[1]];
  let pts = c.map(([a, b]) => [p1[0] + a * ux + b * vx, p1[1] + a * uy + b * vy, z]);
  const w = Math.abs(du) * (o.center ? 2 : 1), h = Math.abs(dv) * (o.center ? 2 : 1);
  if (o.fillet > 0 && w > 0 && h > 0) pts = filletPoly(pts, Math.min(o.fillet, w / 2 - 1e-9, h / 2 - 1e-9), o.fsegs || 8);
  return { pts, closed: true, w, h, area: w * h };
}
// bulatkan sudut polygon cembung dengan radius r
export function filletPoly(P, r, segs = 8) {
  if (!(r > 0)) return P;
  const out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
    const u = norm([a[0] - b[0], a[1] - b[1]]), v = norm([c[0] - b[0], c[1] - b[1]]);
    const ang = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
    const t = r / Math.tan(ang / 2);
    const s = [b[0] + u[0] * t, b[1] + u[1] * t], e = [b[0] + v[0] * t, b[1] + v[1] * t];
    const bis = norm([u[0] + v[0], u[1] + v[1]]); const dc = r / Math.sin(ang / 2);
    const cc = [b[0] + bis[0] * dc, b[1] + bis[1] * dc];
    let a0 = Math.atan2(s[1] - cc[1], s[0] - cc[0]), a1 = Math.atan2(e[1] - cc[1], e[0] - cc[0]);
    let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    for (let k = 0; k <= segs; k++) { const t2 = a0 + d * k / segs; out.push([cc[0] + r * Math.cos(t2), cc[1] + r * Math.sin(t2), b[2]]); }
  }
  return out;
}
const norm = (v) => { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; };
// lingkaran: pusat + jari-jari, n segmen (titik pertama di Utara, berlawanan jarum jam)
export function circlePts(c, r, n = 72) {
  n = Math.max(8, n | 0); const out = [];
  for (let k = 0; k < n; k++) { const t = Math.PI / 2 + 2 * Math.PI * k / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), c[2] ?? 0]); }
  return out;
}
// lingkaran melalui 3 titik
export function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a[0] * a[0] + a[1] * a[1], b2 = b[0] * b[0] + b[1] * b[1], c2 = c[0] * c[0] + c[1] * c[1];
  const x = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
  const y = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
  return { c: [x, y, a[2] ?? 0], r: Math.hypot(a[0] - x, a[1] - y) };
}
// busur dari pusat, sudut awal ke akhir (rad, matematis), ccw = berlawanan jarum jam; n segmen per lingkaran penuh
export function arcPts(c, r, a0, a1, ccw = true, n = 72) {
  let d = a1 - a0;
  if (ccw) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; }
  const k = Math.max(2, Math.ceil(Math.abs(d) / (2 * Math.PI) * Math.max(8, n)));
  const out = []; for (let i = 0; i <= k; i++) { const t = a0 + d * i / k; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), c[2] ?? 0]); }
  return { pts: out, sweep: d };
}
// busur 3 titik: awal, titik di busur, akhir
export function arc3(p1, p2, p3, n = 72) {
  const cc = circle3(p1, p2, p3); if (!cc) return null;
  const ang = (p) => Math.atan2(p[1] - cc.c[1], p[0] - cc.c[0]);
  const a1 = ang(p1), a2 = ang(p2), a3 = ang(p3);
  const norm2 = (x) => { while (x < 0) x += 2 * Math.PI; while (x >= 2 * Math.PI) x -= 2 * Math.PI; return x; };
  const ccw = norm2(a2 - a1) < norm2(a3 - a1);   // p2 dilewati saat berjalan berlawanan jarum jam dari p1 ke p3
  const r = arcPts([cc.c[0], cc.c[1], p1[2] ?? 0], cc.r, a1, a3, ccw, n);
  r.pts[0] = [p1[0], p1[1], p1[2] ?? 0]; r.pts[r.pts.length - 1] = [p3[0], p3[1], p1[2] ?? 0];
  return { ...r, c: cc.c, r: cc.r, ccw };
}
// poligon beraturan: pusat, titik arah (vertex pertama atau tengah sisi), n sisi, inscribed / circumscribed
export function ngonPts(c, p, n = 6, mode = 'I', R = 0) {
  n = Math.max(3, n | 0);
  const r0 = R > 0 ? R : Math.hypot(p[0] - c[0], p[1] - c[1]);
  const t0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
  const rv = mode === 'C' ? r0 / Math.cos(Math.PI / n) : r0;   // circumscribed: r = apotema
  const s0 = mode === 'C' ? t0 + Math.PI / n : t0;
  const out = []; for (let k = 0; k < n; k++) { const t = s0 + 2 * Math.PI * k / n; out.push([c[0] + rv * Math.cos(t), c[1] + rv * Math.sin(t), c[2] ?? 0]); }
  return { pts: out, rv, side: 2 * rv * Math.sin(Math.PI / n) };
}
// poligon beraturan dari satu sisi (a → b), poligon berada di kiri arah a→b
export function ngonEdge(a, b, n = 6) {
  n = Math.max(3, n | 0);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-12) return null;
  const out = [[a[0], a[1], a[2] ?? 0], [b[0], b[1], a[2] ?? 0]];
  let dir = Math.atan2(b[1] - a[1], b[0] - a[0]), cur = [b[0], b[1]];
  for (let k = 2; k < n; k++) { dir += 2 * Math.PI / n; cur = [cur[0] + L * Math.cos(dir), cur[1] + L * Math.sin(dir)]; out.push([cur[0], cur[1], a[2] ?? 0]); }
  return { pts: out, side: L };
}
// elips: pusat, ujung sumbu pertama (panjang & rotasi), setengah sumbu kedua b
export function ellipsePts(c, p, b, n = 72) {
  const a = Math.hypot(p[0] - c[0], p[1] - c[1]); const t0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
  n = Math.max(8, n | 0); const out = [];
  for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n; const x = a * Math.cos(t), y = b * Math.sin(t); out.push([c[0] + x * Math.cos(t0) - y * Math.sin(t0), c[1] + x * Math.sin(t0) + y * Math.cos(t0), c[2] ?? 0]); }
  return { pts: out, a, b };
}
// luas & keliling polyline tertutup
export const areaOf = (P) => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += (P[j][0] * P[i][1] - P[i][0] * P[j][1]); return Math.abs(s) / 2; };
export const perimOf = (P, closed = true) => { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (closed && P.length > 2) s += Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]); return s; };

// ================= alat interaktif =================
export const SHAPE_TOOLS = {
  ll: { name: 'Garis panjang & arah', cmd: 'LL' },
  rect: { name: 'Persegi panjang', cmd: 'RECTANG' },
  circle: { name: 'Lingkaran', cmd: 'CIRCLE' },
  arc: { name: 'Busur', cmd: 'ARC' },
  ngon: { name: 'Poligon beraturan', cmd: 'POLYGON' },
  ellipse: { name: 'Elips', cmd: 'ELLIPSE' }
};
export const isShapeTool = (t) => !!SHAPE_TOOLS[t];
const OPT_KEY = 'mg-shape-opts';
const DEF = {
  rect: { mode: 'corner', W: 0, H: 0, az: 90, fillet: 0 },
  circle: { mode: 'cr', R: 0, n: 72 },
  arc: { mode: '3p', R: 0, n: 72, ccw: true },
  ngon: { mode: 'I', sides: 6, R: 0 },
  ellipse: { A: 0, B: 0, n: 72 },
  ll: { Lmode: 'dyn', L: 0, azMode: 'dyn', az: null, zMode: 'fix', vm: 'grade', vv: 0, step: 0 },   // dyn = ikuti kursor, fix = nilai tetap
  common: { z: 'pick' }   // pick = Z titik pertama (snap / DTM), const = Z tetap (dari kolom Z)
};
let OPTS = (() => { try { const o = JSON.parse(localStorage.getItem(OPT_KEY) || 'null') || {}; const r = {}; for (const k of Object.keys(DEF)) r[k] = { ...DEF[k], ...(o[k] || {}) }; return r; } catch { return JSON.parse(JSON.stringify(DEF)); } })();
{ const o = OPTS.ll; if (o.vm === 'snap') { o.zMode = 'dyn'; o.vm = 'grade'; } if (!o.Lmode) o.Lmode = o.L > 0 ? 'fix' : 'dyn'; if (!o.azMode) o.azMode = o.az !== null && o.az !== undefined && o.az !== '' ? 'fix' : 'dyn'; }
const saveOpts = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(OPTS)); } catch { } };
export const shapeOpts = (t) => OPTS[t];
export function setShapeOpt(t, k, v) { OPTS[t][k] = v; saveOpts(); renderPanel(); emit('shape-preview'); }

const st = { tool: null, pts: [], cursor: null };
export const shapeState = () => ({ tool: st.tool, pts: st.pts.map(p => p.slice()), opts: st.tool ? { ...OPTS[st.tool] } : null });
let hooks = { render: () => { }, zOf: (p) => p[2] };
export function initShapes(h) { hooks = { ...hooks, ...h }; }

export function beginShape(tool) { st.tool = tool; st.pts = []; st.cursor = null; renderPanel(); }
export function endShape() { st.tool = null; st.pts = []; st.cursor = null; renderPanel(); }
export function resetShape() { st.pts = []; renderPanel(); hooks.render(); }
export const shapeCount = () => st.pts.length;
export function setCursor(p) { st.cursor = p; if (st.tool === 'll') llLive(); }
// nilai panjang / azimuth / grade saat ini ditampilkan langsung di panel (kolom dinamis, tidak sedang diketik)
function llLive() {
  const el = document.getElementById('shapePanel'); if (!el || !st.pts.length || !st.cursor) return;
  const c = llNext(st.pts[st.pts.length - 1], st.cursor); if (!c) return; const o = OPTS.ll;
  const put = (k, v) => { const i = el.querySelector(`[data-k="${k}"]`); if (i && document.activeElement !== i) i.value = v; };
  if (o.Lmode !== 'fix') put('L', c.L.toFixed(3));
  if (o.azMode !== 'fix') put('az', azDMS(c.az).replace(/[°'"]/g, ' ').trim());
  if (o.zMode !== 'fix') put('vv', (o.vm === 'dz' ? c.dz : o.vm === 'angle' ? Math.atan2(c.dz, c.L) * 180 / Math.PI : c.grade).toFixed(o.vm === 'grade' ? 2 : 3));
  const lv = el.querySelector('.lllive'); if (lv) lv.textContent = `L ${c.L.toFixed(3)} m • Az ${azDMS(c.az)} • ${c.grade.toFixed(2)}% • ΔZ ${c.dz.toFixed(3)} m`;
}
export function undoShapePoint() { if (st.pts.length) { st.pts.pop(); renderPanel(); hooks.render(); return true; } return false; }

// langkah yang dibutuhkan per alat
function need() {
  const t = st.tool, o = OPTS[t];
  if (t === 'll') return Infinity;
  if (t === 'rect') return (o.W > 0 && o.H > 0 && o.mode === 'corner') ? 2 : 2;
  if (t === 'circle') return o.mode === '3p' ? 3 : o.mode === '2p' ? 2 : (o.R > 0 ? 1 : 2);
  if (t === 'arc') return o.mode === 'cse' ? 3 : 3;
  if (t === 'ngon') return o.mode === 'E' ? 2 : (o.R > 0 ? 1 : 2);
  if (t === 'ellipse') return (o.A > 0 && o.B > 0) ? 2 : (o.B > 0 ? 2 : 3);
  return 2;
}
export function shapePrompt() {
  const t = st.tool; if (!t) return '';
  const o = OPTS[t], n = st.pts.length, N = SHAPE_TOOLS[t].cmd;
  if (t === 'll') return n === 0 ? 'LL  titik awal (klik / snap / ketik x,y,z):' : `LL  titik berikutnya — klik, ketik panjang (arah kursor), panjang>azimuth, >azimuth = kunci arah [C tutup / U mundur / Enter selesai]:`;
  if (t === 'rect') return n === 0 ? `${N}  ${o.mode === 'center' ? 'titik tengah' : 'sudut pertama'} [Tengah/Sudut/Dimensi/Rotasi/Fillet]:` : `${N}  ${o.W > 0 && o.H > 0 ? 'klik arah (kuadran)' : 'sudut berlawanan atau @dx,dy'} [Dimensi/Rotasi]:`;
  if (t === 'circle') {
    if (o.mode === '3p') return `${N}  titik ${['pertama', 'kedua', 'ketiga'][n]} pada lingkaran [2P/3P/Pusat]:`;
    if (o.mode === '2p') return `${N}  ujung diameter ${n ? 'kedua' : 'pertama'} [2P/3P/Pusat]:`;
    return n === 0 ? `${N}  titik pusat [2P/3P/Diameter]:` : `${N}  ${o.mode === 'cd' ? 'diameter' : 'jari-jari'} (klik atau ketik angka) [Diameter/Radius]:`;
  }
  if (t === 'arc') return o.mode === 'cse' ? `ARC  ${['titik pusat', 'titik awal', 'titik akhir (arah ' + (o.ccw ? 'berlawanan' : 'searah') + ' jarum jam)'][n]} [3P/Pusat/Arah]:` : `ARC  ${['titik awal', 'titik kedua (pada busur)', 'titik akhir'][n]} [3P/Pusat]:`;
  if (t === 'ngon') return o.mode === 'E' ? `POLYGON  ${n ? 'ujung sisi kedua' : 'ujung sisi pertama'} (${o.sides} sisi) [Sisi/Inscribed/Circumscribed]:` : n === 0 ? `POLYGON  titik pusat (${o.sides} sisi) [Sisi/Edge/Inscribed/Circumscribed]:` : `POLYGON  jari-jari ${o.mode === 'C' ? 'ke tengah sisi' : 'ke vertex'} (klik / ketik angka):`;
  if (t === 'ellipse') return n === 0 ? 'ELLIPSE  titik pusat:' : n === 1 ? 'ELLIPSE  ujung sumbu pertama (klik / ketik panjang setengah sumbu):' : 'ELLIPSE  jarak setengah sumbu kedua (klik / ketik angka):';
  return '';
}
// bentuk hasil dari titik-titik yang ada (+ kursor bila belum lengkap)
export function shapeGeom(pts, tool = st.tool, o = OPTS[tool]) {
  const p = pts;
  if (tool === 'rect') { if (p.length < 2) return null; const r = rectPts(p[0], p[1], { az: o.az, W: o.W, H: o.H, center: o.mode === 'center', fillet: o.fillet }); return { ...r, info: `L ${f3(r.w)} × T ${f3(r.h)}  •  luas ${f2(areaOf(r.pts))} m²` }; }
  if (tool === 'circle') {
    let c, r;
    if (o.mode === '3p') { if (p.length < 3) return null; const cc = circle3(p[0], p[1], p[2]); if (!cc) return null; c = cc.c; r = cc.r; c[2] = p[0][2]; }
    else if (o.mode === '2p') { if (p.length < 2) return null; c = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, p[0][2]]; r = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) / 2; }
    else { if (p.length < 1) return null; c = p[0]; r = o.R > 0 ? o.R : (p[1] ? Math.hypot(p[1][0] - c[0], p[1][1] - c[1]) * (o.mode === 'cd' ? 0.5 : 1) : 0); }
    if (!(r > 0)) return null;
    return { pts: circlePts(c, r, o.n), closed: true, c, r, info: `R ${f3(r)}  •  D ${f3(2 * r)}  •  luas ${f2(Math.PI * r * r)} m²` };
  }
  if (tool === 'arc') {
    if (o.mode === 'cse') {
      if (p.length < 3) return null; const c = p[0]; const r = Math.hypot(p[1][0] - c[0], p[1][1] - c[1]); if (!(r > 0)) return null;
      const a0 = Math.atan2(p[1][1] - c[1], p[1][0] - c[0]), a1 = Math.atan2(p[2][1] - c[1], p[2][0] - c[0]);
      const g = arcPts([c[0], c[1], c[2]], r, a0, a1, o.ccw, o.n);
      return { pts: g.pts, closed: false, info: `R ${f3(r)}  •  sudut ${f2(Math.abs(g.sweep) * 180 / Math.PI)}°  •  panjang ${f3(r * Math.abs(g.sweep))} m` };
    }
    if (p.length < 3) return null; const g = arc3(p[0], p[1], p[2], o.n); if (!g) return null;
    return { pts: g.pts, closed: false, info: `R ${f3(g.r)}  •  sudut ${f2(Math.abs(g.sweep) * 180 / Math.PI)}°  •  panjang ${f3(g.r * Math.abs(g.sweep))} m` };
  }
  if (tool === 'ngon') {
    if (o.mode === 'E') { if (p.length < 2) return null; const g = ngonEdge(p[0], p[1], o.sides); if (!g) return null; return { pts: g.pts, closed: true, info: `${o.sides} sisi  •  sisi ${f3(g.side)}  •  luas ${f2(areaOf(g.pts))} m²` }; }
    if (p.length < 1) return null;
    const dirP = p[1] || [p[0][0], p[0][1] + 1, p[0][2]];
    if (!(o.R > 0) && !p[1]) return null;
    const g = ngonPts(p[0], dirP, o.sides, o.mode === 'C' ? 'C' : 'I', o.R);
    if (!(g.rv > 0)) return null;
    return { pts: g.pts, closed: true, info: `${o.sides} sisi  •  R vertex ${f3(g.rv)}  •  sisi ${f3(g.side)}  •  luas ${f2(areaOf(g.pts))} m²` };
  }
  if (tool === 'ellipse') {
    if (p.length < 1) return null;
    let ax = p[1];
    if (o.A > 0) { const t = p[1] ? Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) : 0; ax = [p[0][0] + o.A * Math.cos(t), p[0][1] + o.A * Math.sin(t), p[0][2]]; }
    if (!ax) return null;
    let b = o.B > 0 ? o.B : 0;
    if (!b && p[2]) { const a = Math.hypot(ax[0] - p[0][0], ax[1] - p[0][1]) || 1; const ux = (ax[0] - p[0][0]) / a, uy = (ax[1] - p[0][1]) / a; b = Math.abs(-(p[2][0] - p[0][0]) * uy + (p[2][1] - p[0][1]) * ux); }
    if (!(b > 0)) b = Math.hypot(ax[0] - p[0][0], ax[1] - p[0][1]) * 0.5;
    const g = ellipsePts(p[0], ax, b, o.n);
    return { pts: g.pts, closed: true, info: `a ${f3(g.a)}  •  b ${f3(g.b)}  •  luas ${f2(Math.PI * g.a * g.b)} m²` };
  }
  return null;
}
const f3 = (v) => (+v).toFixed(3), f2 = (v) => (+v).toLocaleString('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
// ---- LL: garis dengan panjang, azimuth & kemiringan (titik berikutnya dari titik terakhir) ----
export function parseAz(t) {   // "30.5", "30 15 20", "30°15'20\"", "N30E" tidak didukung
  if (t === null || t === undefined) return null; const s = String(t).trim(); if (!s) return null;
  const n = s.replace(',', '.').match(/-?\d+(?:\.\d+)?/g); if (!n) return null;
  const sg = s.trim().startsWith('-') ? -1 : 1; const d = Math.abs(+n[0]) + (n[1] ? +n[1] / 60 : 0) + (n[2] ? +n[2] / 3600 : 0);
  let a = sg * d % 360; if (a < 0) a += 360; return a;
}
export function azDMS(a) { a = ((a % 360) + 360) % 360; let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60); if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; d++; } return `${d % 360}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"`; }
// o: { L, az, vm, vv, step }; p = titik kursor / klik (arah & panjang bila tidak dikunci; Z bila vm = 'snap')
export const llFixL = (o) => o.Lmode === 'fix' && +o.L > 0;
export const llFixAz = (o) => o.azMode === 'fix' && o.az !== null && o.az !== undefined && o.az !== '' && isFinite(+o.az);
export function llNext(last, p, o = OPTS.ll, typed = false) {
  if (!last || !p) return null;
  let az = (!typed && llFixAz(o)) ? +o.az : azOf(last, p);
  if (!typed && !llFixAz(o) && o.step > 0) az = Math.round(az / o.step) * o.step % 360;
  const L = (!typed && llFixL(o)) ? +o.L : Math.hypot(p[0] - last[0], p[1] - last[1]);
  if (!(L > 1e-9)) return null;
  const v = +o.vv || 0; const z0 = +last[2] || 0;
  let dz = 0;
  if (o.zMode === 'dyn' || o.vm === 'snap') dz = (+p[2] || 0) - z0;   // dinamis: Z dari titik kursor / snap / DTM
  else if (o.vm === 'grade') dz = L * v / 100; else if (o.vm === 'dz') dz = v; else if (o.vm === 'angle') dz = L * Math.tan(v * Math.PI / 180);
  const [ux, uy] = dirAz(az);
  return { p: [last[0] + ux * L, last[1] + uy * L, z0 + dz], L, az, dz, grade: dz / L * 100 };
}
const llInfo = (pts, c) => { let tot = 0; for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return c ? `L ${f3(c.L)} m  •  Az ${azDMS(c.az)}  •  ${f2(c.grade)}%  •  ΔZ ${f3(c.dz)}  •  total ${f3(tot + c.L)} m` : `${pts.length} titik  •  total ${f3(tot)} m`; };
// pratinjau: titik tetap + kursor
export function shapePreview() {
  if (!st.tool) return null;
  if (st.tool === 'll') {
    const last = st.pts[st.pts.length - 1]; const c = last && st.cursor ? llNext(last, st.cursor) : null;
    const pts = c ? [...st.pts, c.p] : st.pts.slice();
    return { fixed: st.pts, geom: pts.length >= 2 ? { pts, closed: false, info: llInfo(st.pts, c) } : null, cursor: st.cursor };
  }
  const pts = st.pts.slice(); if (st.cursor && pts.length < need()) pts.push(st.cursor);
  // elips dengan B dikunci / lingkaran dengan R dikunci: kursor = arah
  return { fixed: st.pts, geom: shapeGeom(pts), cursor: st.cursor };
}
// tambah satu titik (klik / ketikan); bentuk selesai otomatis bila titiknya cukup
export function shapeClick(p, opt = {}) {
  if (!st.tool) return null;
  if (st.tool === 'll' && st.pts.length) {
    const c = llNext(st.pts[st.pts.length - 1], p, OPTS.ll, !!opt.typed);
    if (!c) { toast('Titik berimpit dengan titik terakhir', 'warn'); return null; }
    st.pts.push(c.p); renderPanel(); hooks.render(); return null;
  }
  const z = OPTS.common.z === 'const' ? S.settings.defaultZ : (st.pts.length ? st.pts[0][2] : (hooks.zOf(p) ?? p[2] ?? S.settings.defaultZ));
  st.pts.push([p[0], p[1], st.pts.length ? st.pts[0][2] : z]);
  if (st.pts.length >= need()) return finish();
  renderPanel(); hooks.render();
  return null;
}
// angka saja di baris perintah: jari-jari / panjang sumbu
export function shapeNumber(v) {
  const t = st.tool; if (!t || !(v > 0)) return false;
  const o = OPTS[t], n = st.pts.length;
  if (t === 'll') {   // panjang diketik: arah dari azimuth terkunci / kursor
    if (!n) return false; const last = st.pts[n - 1];
    let dirP = st.cursor; if (!llFixAz(o)) { if (!dirP || Math.hypot(dirP[0] - last[0], dirP[1] - last[1]) < 1e-9) { toast('Arahkan kursor untuk menentukan arah, atau tetapkan azimuth', 'warn'); return true; } }
    else dirP = dirP || [last[0] + 1, last[1] + 1, last[2]];
    const c = llNext(last, dirP, { ...o, Lmode: 'fix', L: v }); if (!c) return true;
    st.pts.push(c.p); renderPanel(); hooks.render(); return true;
  }
  if (t === 'circle' && (o.mode === 'cr' || o.mode === 'cd') && n === 1) { const c = st.pts[0]; const r = o.mode === 'cd' ? v / 2 : v; st.pts.push([c[0] + r, c[1], c[2]]); return finish(true); }
  if (t === 'ngon' && o.mode !== 'E' && n === 1) { const c = st.pts[0]; const dir = st.cursor ? Math.atan2(st.cursor[1] - c[1], st.cursor[0] - c[0]) : Math.PI / 2; st.pts.push([c[0] + v * Math.cos(dir), c[1] + v * Math.sin(dir), c[2]]); return finish(true); }
  if (t === 'ellipse' && n === 1) { const c = st.pts[0]; const dir = st.cursor ? Math.atan2(st.cursor[1] - c[1], st.cursor[0] - c[0]) : 0; st.pts.push([c[0] + v * Math.cos(dir), c[1] + v * Math.sin(dir), c[2]]); if (st.pts.length >= need()) return finish(true); renderPanel(); hooks.render(); return true; }
  if (t === 'ellipse' && n === 2) { const c = st.pts[0], a = st.pts[1]; const L = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1; st.pts.push([c[0] - (a[1] - c[1]) / L * v, c[1] + (a[0] - c[0]) / L * v, c[2]]); return finish(true); }
  return false;
}
// opsi huruf ala AutoCAD
export function shapeOption(word) {
  const t = st.tool; if (!t) return false;
  const w = word.toUpperCase(), o = OPTS[t];
  if (t === 'll') {
    let m;
    if (w === 'C' || w === 'CLOSE' || w === 'TUTUP') { finishLL(true); return true; }
    if (w === 'S' || w === 'SELESAI') { finishLL(false); return true; }
    if ((m = /^([\d.]+)\s*([<>])\s*(-?[\d.]+(?:\s+[\d.]+){0,2})$/.exec(w)) && st.pts.length) {   // panjang>azimuth / panjang<sudut AutoCAD
      const L = +m[1]; let az = parseAz(m[3]); if (m[2] === '<') az = (90 - az + 360) % 360;
      const last = st.pts[st.pts.length - 1]; const [ux, uy] = dirAz(az);
      const c = llNext(last, [last[0] + ux, last[1] + uy, last[2]], { ...o, Lmode: 'fix', L, azMode: 'fix', az }); if (c) { st.pts.push(c.p); renderPanel(); hooks.render(); }
      return true;
    }
    if ((m = /^([<>])\s*(-?[\d.]+(?:\s+[\d.]+){0,2})$/.exec(w))) { let az = parseAz(m[2]); if (m[1] === '<') az = (90 - az + 360) % 360; o.azMode = 'fix'; o.az = az; saveOpts(); renderPanel(); hooks.render(); toast(`Azimuth tetap ${azDMS(az)} — ketik panjang atau klik`, 'info'); return true; }
    if (w === 'B' || w === 'BEBAS' || w === 'FREE' || w === 'D' || w === 'DINAMIS') { o.azMode = 'dyn'; o.Lmode = 'dyn'; o.zMode = 'dyn'; saveOpts(); renderPanel(); hooks.render(); toast('Panjang, azimuth & elevasi dinamis (ikuti kursor / snap)', 'info'); return true; }
    if ((m = /^(?:L|P)\s*=?\s*([\d.]+)$/.exec(w))) { o.Lmode = 'fix'; o.L = +m[1]; saveOpts(); renderPanel(); hooks.render(); toast(`Panjang datar tetap ${m[1]} m`, 'info'); return true; }
    if ((m = /^(?:G|GRADE)\s*=?\s*(-?[\d.]+)%?$/.exec(w)) || (m = /^(-?[\d.]+)%$/.exec(w))) { o.zMode = 'fix'; o.vm = 'grade'; o.vv = +m[1]; saveOpts(); renderPanel(); hooks.render(); toast(`Grade ${m[1]}%`, 'info'); return true; }
    if ((m = /^DZ\s*=?\s*(-?[\d.]+)$/.exec(w))) { o.zMode = 'fix'; o.vm = 'dz'; o.vv = +m[1]; saveOpts(); renderPanel(); hooks.render(); toast(`ΔZ ${m[1]} m per segmen`, 'info'); return true; }
    return false;
  }
  const set = (k, v, msg) => { o[k] = v; saveOpts(); st.pts = []; renderPanel(); hooks.render(); toast(msg, 'info'); return true; };
  const focus = (k) => { renderPanel(); setTimeout(() => { const i = document.querySelector(`#shapePanel [data-k="${k}"]`); if (i) { i.focus(); i.select?.(); } }, 20); return true; };
  if (t === 'rect') {
    if (w === 'T' || w === 'C' || w === 'TENGAH' || w === 'CENTER') return set('mode', 'center', 'Persegi panjang dari titik tengah');
    if (w === 'S' || w === 'SUDUT' || w === 'CORNER') return set('mode', 'corner', 'Persegi panjang dari sudut');
    if (w === 'D' || w === 'DIMENSI' || w === 'DIMENSIONS') return focus('W');
    if (w === 'R' || w === 'ROTASI' || w === 'ROTATION') return focus('az');
    if (w === 'F' || w === 'FILLET') return focus('fillet');
  }
  if (t === 'circle') {
    if (w === '2P') return set('mode', '2p', 'Lingkaran dari 2 ujung diameter');
    if (w === '3P') return set('mode', '3p', 'Lingkaran melalui 3 titik');
    if (w === 'P' || w === 'PUSAT' || w === 'CR' || w === 'R' || w === 'RADIUS') return set('mode', 'cr', 'Lingkaran pusat & jari-jari');
    if (w === 'D' || w === 'DIAMETER') return set('mode', 'cd', 'Lingkaran pusat & diameter');
  }
  if (t === 'arc') {
    if (w === '3P') return set('mode', '3p', 'Busur 3 titik');
    if (w === 'P' || w === 'C' || w === 'PUSAT' || w === 'CENTER') return set('mode', 'cse', 'Busur dari pusat, awal, akhir');
    if (w === 'A' || w === 'ARAH' || w === 'DIRECTION') { o.ccw = !o.ccw; saveOpts(); renderPanel(); hooks.render(); toast(o.ccw ? 'Arah busur: berlawanan jarum jam' : 'Arah busur: searah jarum jam', 'info'); return true; }
  }
  if (t === 'ngon') {
    if (w === 'I' || w === 'INSCRIBED') return set('mode', 'I', 'Poligon di dalam lingkaran (jari-jari ke vertex)');
    if (w === 'C' || w === 'CIRCUMSCRIBED') return set('mode', 'C', 'Poligon di luar lingkaran (jari-jari ke tengah sisi)');
    if (w === 'E' || w === 'EDGE') return set('mode', 'E', 'Poligon dari panjang satu sisi');
    if (w === 'S' || w === 'SISI' || w === 'SIDES') return focus('sides');
    const m = /^(\d+)$/.exec(w); if (m && st.pts.length === 0 && +m[1] >= 3) return set('sides', +m[1], `${m[1]} sisi`);
  }
  return false;
}
// Enter / klik kanan: LL selesai bila ≥ 2 titik; bentuk lain mengulang; tanpa titik = keluar alat
export function shapeEnter() {
  if (st.tool === 'll' && st.pts.length >= 2) { finishLL(false); return 'done'; }
  if (st.pts.length) { resetShape(); return 'reset'; }
  return 'exit';
}
function finishLL(closed) {
  if (st.pts.length < (closed ? 3 : 2)) { toast(closed ? 'Butuh minimal 3 titik untuk menutup garis' : 'Butuh minimal 2 titik', 'warn'); return null; }
  if (activeLayer().locked) { toast(`Layer aktif "${activeLayer().name}" terkunci — pilih layer lain atau buka kuncinya`, 'warn'); return null; }
  checkpoint();
  const ly = activeLayer();
  const sn = S.settings.digSn || (ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1);
  const desc = S.settings.digDesc || '';
  const it = addItem(ly, { type: 'line', sn, closed, pts: st.pts.map((q, i) => [q[0], q[1], q[2] ?? 0, i === 0 ? desc : '']) });
  setSel([{ layer: ly, item: it }]);
  emit('changed'); emit('selection');
  const info = llInfo(closed ? [...st.pts, st.pts[0]] : st.pts).replace(/^\d+ titik/, st.pts.length + ' titik');
  toast(`Garis LL dibuat — string ${sn}, ${info}${closed ? ' (tertutup)' : ''}`, 'ok');
  emit('log', `LL → string ${sn} • ${info}`);
  st.pts = []; renderPanel(); hooks.render();
  return it;
}
function finish(fromNumber) {
  const g = shapeGeom(st.pts);
  if (!g || g.pts.length < 2) { toast('Bentuk tidak valid (titik berimpit / segaris) — ulangi', 'warn'); st.pts = []; renderPanel(); hooks.render(); return fromNumber ? true : null; }
  if (activeLayer().locked) { toast(`Layer aktif "${activeLayer().name}" terkunci — pilih layer lain atau buka kuncinya (bentuk belum dibuat)`, 'warn'); return fromNumber ? true : null; }
  checkpoint();
  const ly = activeLayer();
  const sn = S.settings.digSn || (ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1);
  const desc = S.settings.digDesc || '';
  const it = addItem(ly, { type: 'line', sn, closed: g.closed, pts: g.pts.map((q, i) => [q[0], q[1], q[2] ?? 0, i === 0 ? desc : '']) });
  setSel([{ layer: ly, item: it }]);
  emit('changed'); emit('selection');
  toast(`${SHAPE_TOOLS[st.tool].name} dibuat — string ${sn}, ${g.pts.length} titik. ${g.info}`, 'ok');
  emit('log', `${SHAPE_TOOLS[st.tool].cmd} → string ${sn} (${g.pts.length} titik) • ${g.info}`);
  st.pts = []; renderPanel(); hooks.render();
  return fromNumber ? true : it;
}

// ================= panel parameter melayang =================
let panelPos = (() => { try { return JSON.parse(localStorage.getItem('mg-shape-panel') || 'null'); } catch { return null; } })();
function field(k, label, v, attrs = '', ph = 'kursor') { return `<label class="spf"><span>${label}</span><input data-k="${k}" type="number" step="any" value="${v > 0 || v === 0 && k === 'az' ? v : ''}" placeholder="${ph}" ${attrs}></label>`; }
function chips(k, list, cur) { return `<div class="spchips">${list.map(([v, l, t]) => `<button class="chip ${cur === v ? 'on' : ''}" data-ck="${k}" data-cv="${v}" title="${esc(t || l)}">${l}</button>`).join('')}</div>`; }
export function renderPanel() {
  let el = document.getElementById('shapePanel');
  if (!st.tool) { if (el) el.remove(); return; }
  const host = document.getElementById('views'); if (!host) return;
  if (!el) {
    el = document.createElement('div'); el.id = 'shapePanel'; el.className = 'shapepanel';
    host.appendChild(el);
    if (panelPos) { el.style.left = panelPos[0] + 'px'; el.style.top = panelPos[1] + 'px'; }
    el.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.sphead') || e.target.closest('button')) return;
      e.preventDefault(); const r = el.getBoundingClientRect(), hr = host.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => { const x = Math.max(0, Math.min(hr.width - 60, ev.clientX - hr.left - ox)), y = Math.max(0, Math.min(hr.height - 30, ev.clientY - hr.top - oy)); el.style.left = x + 'px'; el.style.top = y + 'px'; panelPos = [x, y]; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); try { localStorage.setItem('mg-shape-panel', JSON.stringify(panelPos)); } catch { } };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    });
    el.addEventListener('input', (e) => {
      const i = e.target.closest('[data-k]'); if (!i) return;
      const v = parseFloat(String(i.value).replace(',', '.'));
      const k = i.dataset.k;
      if (st.tool === 'll' && (k === 'az' || k === 'L' || k === 'vv')) {   // mengetik di kolom = nilai TETAP
        const o = OPTS.ll;
        if (k === 'az') { o.az = parseAz(i.value); o.azMode = o.az === null ? 'dyn' : 'fix'; }
        if (k === 'L') { o.L = isFinite(v) && v > 0 ? v : 0; o.Lmode = o.L > 0 ? 'fix' : 'dyn'; }
        if (k === 'vv') { o.vv = isFinite(v) ? v : 0; o.zMode = 'fix'; }
        saveOpts(); hooks.render();
        for (const [mk, md] of [['Lmode', o.Lmode], ['azMode', o.azMode], ['zMode', o.zMode]]) el.querySelectorAll(`[data-ck="${mk}"]`).forEach(b => b.classList.toggle('on', b.dataset.cv === md));
        return;
      }
      OPTS[st.tool][k] = isFinite(v) ? (k === 'sides' ? Math.max(3, Math.round(v)) : k === 'n' ? Math.max(8, Math.round(v)) : v) : (DEF[st.tool][k] ?? 0); saveOpts(); hooks.render();
      const pr = el.querySelector('.spprompt'); if (pr) pr.textContent = shapePrompt();
    });
    el.addEventListener('change', (e) => { const s = e.target.closest('[data-sk]'); if (s) { OPTS[st.tool][s.dataset.sk] = s.type === 'checkbox' ? s.checked : s.value; if (s.dataset.sk === 'z') { OPTS.common.z = s.value; } saveOpts(); renderPanel(); hooks.render(); } });
    el.addEventListener('click', (e) => {
      const c = e.target.closest('[data-ck]');
      if (c && st.tool === 'll' && c.dataset.cv === 'fix' && ['Lmode', 'azMode', 'zMode'].includes(c.dataset.ck)) {   // Tetap: ambil nilai saat ini dari kursor
        const o = OPTS.ll; const cur = st.pts.length && st.cursor ? llNext(st.pts[st.pts.length - 1], st.cursor, { ...o, Lmode: 'dyn', azMode: 'dyn', zMode: 'dyn' }) : null;
        if (c.dataset.ck === 'Lmode' && !(o.L > 0)) o.L = cur ? +cur.L.toFixed(3) : 10;
        if (c.dataset.ck === 'azMode' && (o.az === null || o.az === undefined)) o.az = cur ? +cur.az.toFixed(6) : 0;
        if (c.dataset.ck === 'zMode' && cur && o.zMode !== 'fix') o.vv = +(o.vm === 'dz' ? cur.dz : o.vm === 'angle' ? Math.atan2(cur.dz, cur.L) * 180 / Math.PI : cur.grade).toFixed(3);
      }
      if (c) { const k = c.dataset.ck, v = c.dataset.cv; const o = k === 'zmode' ? OPTS.common : OPTS[st.tool]; o[k === 'zmode' ? 'z' : k] = k === 'ccw' ? v === '1' : (k === 'sides' || k === 'step' ? +v : v); saveOpts(); st.pts = k === 'ccw' || k === 'zmode' || st.tool === 'll' ? st.pts : []; renderPanel(); hooks.render(); return; }
      if (e.target.closest('.spx')) emit('shape-exit');
      const a = e.target.closest('[data-lla]'); if (a) { const x = a.dataset.lla; if (x === 'done') finishLL(false); if (x === 'close') finishLL(true); if (x === 'free') { Object.assign(OPTS.ll, { Lmode: 'dyn', azMode: 'dyn', zMode: 'dyn' }); saveOpts(); renderPanel(); hooks.render(); } if (x === 'undo') undoShapePoint(); return; }
      if (e.target.closest('.spundo')) undoShapePoint();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur?.(); document.getElementById('views')?.querySelector('canvas.ov')?.focus(); } e.stopPropagation(); });
  }
  const t = st.tool, o = OPTS[t];
  let body = '';
  if (t === 'll') {
    const md = (k, cur, tipD, tipF) => `<span class="llmd">${chips(k, [['dyn', 'Dinamis', tipD], ['fix', 'Tetap', tipF]], cur)}</span>`;
    const azv = o.azMode === 'fix' && o.az !== null && o.az !== undefined ? azDMS(+o.az).replace(/[°'"]/g, ' ').trim() : '';
    body = `<div class="llrow"><span class="lllab">Panjang datar (m)</span>${md('Lmode', o.Lmode, 'Ikuti jarak kursor', 'Panjang tetap — klik hanya menentukan arah')}<input data-k="L" type="text" inputmode="decimal" value="${o.Lmode === 'fix' && o.L > 0 ? o.L : ''}" placeholder="kursor"></div>
      <div class="llrow"><span class="lllab">Azimuth (° atau D M S)</span>${md('azMode', o.azMode, 'Ikuti arah kursor', 'Azimuth tetap — klik hanya menentukan panjang')}<input data-k="az" type="text" value="${azv}" placeholder="kursor"></div>
      <div class="llrow"><span class="lllab">Elevasi</span>${md('zMode', o.zMode, 'Z dari kursor / snap / DTM (grade mengikuti)', 'Grade / ΔZ / sudut tetap')}<input data-k="vv" type="text" inputmode="decimal" value="${o.zMode === 'fix' ? (o.vv ?? 0) : ''}" placeholder="0"></div>
      <div class="llunit">${chips('vm', [['grade', 'Grade %', 'Kemiringan dalam persen'], ['dz', 'ΔZ m', 'Beda tinggi tiap segmen'], ['angle', 'Sudut °', 'Sudut vertikal (derajat)']], o.vm === 'snap' ? 'grade' : o.vm)}</div>
      <div class="lllive">${st.pts.length ? 'gerakkan kursor…' : 'klik titik awal'}</div>
      <p class="sphint" style="margin:4px 10px 2px">Arah dinamis dibulatkan ke</p>` + chips('step', [['0', 'Bebas'], ['5', '5°'], ['15', '15°'], ['45', '45°'], ['90', '90°']], String(o.step || 0)) +
      `<div class="spbtns"><button class="btn" data-lla="undo" title="Hapus titik terakhir (Backspace / U)">↶ Mundur</button><button class="btn" data-lla="free" title="Semua dinamis (ikuti kursor)">Semua dinamis</button><button class="btn" data-lla="close" title="Tutup garis (C)">Tutup</button><button class="btn primary" data-lla="done" title="Selesai (Enter / klik kanan)">Selesai</button></div>` +
      `<p class="sphint">Dinamis = nilai mengikuti kursor dan tampil langsung di kolom. Ketik di kolom = otomatis <b>Tetap</b>. Baris perintah: <b>50</b> (panjang ke arah kursor), <b>50&gt;135</b>, <b>&gt;90</b> azimuth tetap, <b>L=25</b> panjang tetap, <b>5%</b> grade tetap, <b>D</b> semua dinamis, <b>C</b> tutup, Enter selesai.</p>`;
  }
  if (t === 'rect') body = chips('mode', [['corner', 'Dari sudut', 'Klik sudut pertama lalu sudut berlawanan (S)'], ['center', 'Dari tengah', 'Klik titik tengah lalu sudut (T)']], o.mode) +
    `<div class="spgrid">${field('W', 'Lebar (m)', o.W)}${field('H', 'Tinggi (m)', o.H)}${field('az', 'Azimuth sisi lebar (°)', o.az)}${field('fillet', 'Radius sudut (m)', o.fillet, '', '0 = tajam')}</div><p class="sphint">Kosongkan lebar / tinggi untuk mengikuti kursor. Isi keduanya → klik sudut pertama lalu klik kuadran arahnya.</p>`;
  if (t === 'circle') body = chips('mode', [['cr', 'Pusat, R', 'Pusat lalu jari-jari'], ['cd', 'Pusat, D', 'Pusat lalu diameter'], ['2p', '2P', 'Dua ujung diameter'], ['3p', '3P', 'Melalui 3 titik']], o.mode) +
    `<div class="spgrid">${o.mode === 'cr' || o.mode === 'cd' ? field('R', 'Jari-jari tetap (m)', o.R) : ''}${field('n', 'Jumlah segmen', o.n, 'min="8"', '72')}</div>`;
  if (t === 'arc') body = chips('mode', [['3p', '3 titik', 'Awal, titik di busur, akhir'], ['cse', 'Pusat, awal, akhir', 'Pusat, titik awal, titik akhir']], o.mode) +
    (o.mode === 'cse' ? chips('ccw', [['1', '↺ Berlawanan', 'Berlawanan jarum jam'], ['0', '↻ Searah', 'Searah jarum jam']], o.ccw ? '1' : '0') : '') + `<div class="spgrid">${field('n', 'Segmen / 360°', o.n, 'min="8"', '72')}</div>`;
  if (t === 'ngon') body = chips('mode', [['I', 'Inscribed', 'Jari-jari ke vertex (I)'], ['C', 'Circumscribed', 'Jari-jari ke tengah sisi (C)'], ['E', 'Dari sisi', 'Klik dua ujung satu sisi (E)']], o.mode) +
    chips('sides', [['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['8', '8'], ['12', '12']].map(([v, l]) => [v, l, v + ' sisi']), String(o.sides)) +
    `<div class="spgrid">${field('sides', 'Jumlah sisi', o.sides, 'min="3"', '6')}${o.mode !== 'E' ? field('R', 'Jari-jari tetap (m)', o.R) : ''}</div>`;
  if (t === 'ellipse') body = `<div class="spgrid">${field('A', 'Setengah sumbu 1 (m)', o.A)}${field('B', 'Setengah sumbu 2 (m)', o.B)}${field('n', 'Jumlah segmen', o.n, 'min="8"', '72')}</div><p class="sphint">Klik pusat, ujung sumbu pertama, lalu jarak sumbu kedua. Kolom yang diisi mengunci ukurannya.</p>`;
  const zc = chips('zmode', [['pick', 'Z titik pertama', 'Elevasi dari titik pertama (snap / DTM)'], ['const', `Z tetap ${S.settings.defaultZ ?? 0}`, 'Elevasi dari kolom Z di toolbar']], OPTS.common.z);
  el.innerHTML = `<div class="sphead" title="Seret untuk memindah panel"><b>${SHAPE_TOOLS[t].name}</b><span class="spcmd">${SHAPE_TOOLS[t].cmd}</span><button class="spundo ib" title="Batalkan titik terakhir (Backspace)">↶</button><button class="spx ib" title="Selesai / tutup alat (Esc)">✕</button></div>
    <div class="spprompt">${esc(shapePrompt())}</div>${body}<div class="spz">${zc}</div>
    <div class="spfoot">Str ${S.settings.digSn || 'otomatis'}${S.settings.digDesc ? ' • ' + esc(S.settings.digDesc) : ''} • layer ${esc(activeLayer()?.name || '-')} • titik ${st.tool === 'll' ? st.pts.length : st.pts.length + '/' + need()}</div>`;
}
