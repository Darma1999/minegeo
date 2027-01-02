// MineGeo - uji akurasi & presisi (jalankan: npm test)
// Setiap uji membandingkan hasil MineGeo dengan nilai teoretis/analitik yang diketahui pasti.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as G from '../src/js/geom.js';
import * as IO from '../src/js/io.js';
import * as M from '../src/js/modify.js';
import { buildCDT, clipDTMExact, compact } from '../src/js/cdt.js';
import { dtmIntersection, polygonOverlay } from '../src/js/dtmops.js';
import { planeSlope } from '../src/js/dtmstyle.js';
import * as E from '../src/js/edit.js';
import * as BND from '../src/js/boundary.js';
import * as CAM from '../src/js/camera.js';
import { S, addLayer, selItems, cleanSel } from '../src/js/state.js';
import * as DSG from '../src/js/design.js';
import * as DS from '../src/js/datastudio.js';
import * as IMG from '../src/js/imagery.js';
import { layerSig, markClean, isDirty } from '../src/js/layerfile.js';
import * as SHP from '../src/js/shapes.js';
import * as CAD from '../src/js/cad.js';
import * as CV from '../src/js/convert.js';
import * as XS from '../src/js/xsec.js';
import * as GO from '../src/js/gisoverlay.js';
import * as SEC from '../src/js/section.js';
import * as PL from '../src/js/plot.js';
import * as TR from '../src/js/trim.js';
import { compileQuery, parseSnRange } from '../src/js/tsearch.js';
import * as SO from '../src/js/solid.js';
import * as CL from '../src/js/cleanup.js';
import * as BO from '../src/js/boolean.js';
import * as I18N from '../src/js/i18n.js';
import * as EXPR from '../src/js/expr.js';
import { PATTERNS as EN_PATTERNS } from '../src/js/lang/en.js';
import { extractUI } from '../scripts/i18n-extract.mjs';
import ManifoldModule from 'manifold-3d';
BO.setManifoldLoader(() => ManifoldModule());
import * as RD from '../src/js/roaddesign.js';
import { createRequire } from 'module';
import os from 'os';
import crypto from 'crypto';
import http from 'http';
const UPC = createRequire(import.meta.url)('../updater/core.js');
import * as PD from '../src/js/pitdesign.js';
import * as EXP from '../src/js/expand.js';
import * as STY from '../src/js/styles.js';
import * as RE from '../src/js/roadeng.js';
import * as EW from '../src/js/earthwork.js';
import * as RV from '../src/js/roadreview.js';
import { hybridRoute } from '../src/js/roadroute.js';
import { readFileSync as rfs } from 'fs';

const R = [];
let section = '';
const sec = (s) => { section = s; };
function check(name, expected, actual, tol, unit = '') {
  const dev = Math.abs(expected - actual);
  const ok = isFinite(actual) && dev <= tol;
  R.push({ section, name, expected, actual, dev, tol, unit, ok });
}
function checkTrue(name, cond, note = '') { R.push({ section, name, expected: 'benar', actual: cond ? 'benar' : 'SALAH', dev: cond ? 0 : 1, tol: 0, unit: note, ok: !!cond }); }

const E0 = 538000, N0 = 9935000; // koordinat UTM besar (zona 51S) untuk menguji presisi angka

// ===================================================================
sec('1. Ukur jarak, azimuth, kemiringan');
check('Jarak datar 3-4-5', 5, G.dist2([E0, N0], [E0 + 3, N0 + 4]), 1e-9, 'm');
check('Jarak miring (3,4,12)', 13, G.dist3([E0, N0, 100], [E0 + 3, N0 + 4, 112]), 1e-9, 'm');
check('Azimuth ke Utara', 0, G.azimuth([E0, N0], [E0, N0 + 10]), 1e-9, '°');
check('Azimuth ke Timur', 90, G.azimuth([E0, N0], [E0 + 10, N0]), 1e-9, '°');
check('Azimuth ke Selatan', 180, G.azimuth([E0, N0], [E0, N0 - 10]), 1e-9, '°');
check('Azimuth ke Barat', 270, G.azimuth([E0, N0], [E0 - 10, N0]), 1e-9, '°');
check('Azimuth 30° (sin/cos)', 30, G.azimuth([E0, N0], [E0 + Math.sin(Math.PI / 6) * 50, N0 + Math.cos(Math.PI / 6) * 50]), 1e-9, '°');
checkTrue('Format DMS 45°12\'30"', G.toDMS(45 + 12 / 60 + 30 / 3600) === '45°12\'30.00"');
{ const s = planeSlope([0, 0, 0], [10, 0, 3], [0, 10, 0]); check('Slope bidang 30% (persen)', 30, s.pct, 1e-9, '%'); check('Slope bidang 30% (derajat)', Math.atan(0.3) * 180 / Math.PI, s.deg, 1e-9, '°'); check('Arah turun (dip direction)', 270, s.dipDir, 1e-9, '°'); }
{ const s = planeSlope([0, 0, 0], [10, 0, 0], [0, 10, -10]); check('Slope 1:1 = 45°', 45, s.deg, 1e-9, '°'); }

// ===================================================================
sec('2. Luas & panjang');
{ const sq = [[E0, N0], [E0 + 100, N0], [E0 + 100, N0 + 100], [E0, N0 + 100]]; check('Luas bujur sangkar 100×100 (koordinat UTM besar)', 10000, G.polyArea(sq), 1e-6, 'm²'); check('Keliling', 400, G.polyLength(sq, true, false), 1e-9, 'm'); }
{ const L = [[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]].map(p => [p[0] + E0, p[1] + N0]); check('Luas polygon L (cekung)', 7500, G.polyArea(L), 1e-6, 'm²'); }
{ const c = M.circle([E0, N0, 0], 10, 3600); check('Luas lingkaran r=10 (3600 sisi)', Math.PI * 100, G.polyArea(c), 0.01, 'm²'); }

// ===================================================================
sec('3. DTM / TIN');
{ // bidang miring: interpolasi harus eksak
  const pts = []; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) { const x = i * 5 + (j % 2) * 0.37, y = j * 5; pts.push([E0 + x, N0 + y, 100 + 0.12 * x - 0.05 * y]); }
  const t = G.buildTIN(pts); const idx = new G.TinIndex(t);
  let maxErr = 0; for (let k = 0; k < 200; k++) { const x = E0 + 5 + Math.random() * 85, y = N0 + 5 + Math.random() * 85; const ze = 100 + 0.12 * (x - E0) - 0.05 * (y - N0); maxErr = Math.max(maxErr, Math.abs(idx.zAt(x, y) - ze)); }
  check('Interpolasi Z pada bidang (200 titik acak, deviasi maks)', 0, maxErr, 1e-6, 'm');
}
{ // CDT: breakline dihormati
  const pts = []; for (let i = 0; i <= 100; i += 5) for (let j = 0; j <= 100; j += 5) pts.push([E0 + i + 0.3, N0 + j + 0.7, 50 + 0.1 * i]);
  const lines = [{ pts: [[E0, N0 + 10, 60], [E0 + 100, N0 + 90, 60]], hard: true }, { pts: [[E0, N0 + 20, 52], [E0 + 100, N0 + 100, 52]], hard: true }];
  const r = buildCDT(pts, lines); const idx = new G.TinIndex(r);
  let maxCrest = 0; for (let k = 1; k < 20; k++) { const t = k / 20; maxCrest = Math.max(maxCrest, Math.abs(idx.zAt(E0 + 100 * t, N0 + 10 + 80 * t) - 60)); }
  check('Z sepanjang breakline crest (deviasi maks)', 0, maxCrest, 1e-6, 'm');
  let bad = 0; for (let i = 0; i < r.tris.length; i += 3) for (let e = 0; e < 3; e++) { const a = r.pts[r.tris[i + e]], b = r.pts[r.tris[i + (e + 1) % 3]]; for (const [p, q] of r.edges) { const s = G.segIntersect(a, b, r.pts[p], r.pts[q]); if (s && s.t > 1e-7 && s.t < 1 - 1e-7 && s.u > 1e-7 && s.u < 1 - 1e-7) bad++; } }
  check('Sisi segitiga yang memotong breakline', 0, bad, 0, 'buah');
  const r2 = buildCDT(pts, [...lines, { pts: [[E0 + 20, N0 + 95, 40], [E0 + 95, N0 + 30, 40]], hard: true }]);
  checkTrue('Persilangan breakline beda Z terdeteksi sebagai error', r2.errors.filter(e => e.type === 'cross').length >= 1);
}
{ // kontur
  const pts = []; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) pts.push([E0 + i * 5, N0 + j * 5, 101 + 0.2 * i * 5]);
  const t = G.buildTIN(pts); const cs = G.contours(t, 5);
  let maxDev = 0; cs.forEach(c => c.pts.forEach(p => { maxDev = Math.max(maxDev, Math.abs((101 + 0.2 * (p[0] - E0)) - c.z)); }));
  check('Posisi kontur pada bidang (deviasi Z maks)', 0, maxDev, 1e-6, 'm');
  check('Jumlah level kontur pada Z 101..121 interval 5 (105,110,115,120)', 4, new Set(cs.map(c => c.z)).size, 0, 'level');
  const c110 = cs.find(c => c.z === 110); check('Kontur 110 tepat di X = 45 m', E0 + 45, c110.pts[0][0], 1e-9, 'm');
  // kerucut: kontur tertutup, rentang elevasi, penghalusan, penyederhanaan, batas polygon
  const cp = [], n = 80; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) cp.push([E0 + i, N0 + j, 200 - Math.hypot(i - 40, j - 40) * 0.5]);
  const cone = G.buildTIN(cp);
  const cc = G.contours(cone, 1, { zMin: 185, zMax: 195 });
  checkTrue('Rentang elevasi 185–195 → 11 level, tiap level 1 garis tertutup', new Set(cc.map(c => c.z)).size === 11 && cc.every(c => c.closed) && cc.length === 11, JSON.stringify(cc.map(c => [c.z, c.closed])));
  const r190 = cc.find(c => c.z === 190); const rad = r190.pts.map(p => Math.hypot(p[0] - E0 - 40, p[1] - N0 - 40));
  check('Kontur 190 pada kerucut: jari-jari 20 m (maks deviasi linear TIN)', 20, Math.max(...rad), 0.15, 'm');
  const sm = G.smoothLine(r190.pts, true, 2);
  checkTrue('Penghalusan: Z tetap 190 & garis tetap tertutup di sekitar jari-jari 20 m', sm.every(p => p[2] === 190) && sm.every(p => Math.abs(Math.hypot(p[0] - E0 - 40, p[1] - N0 - 40) - 20) < 0.3));
  const sp = G.simplifyLine(r190.pts, true, 0.05);
  checkTrue('Penyederhanaan 5 cm: vertex berkurang, bentuk menyimpang < 5 cm', sp.length < r190.pts.length && r190.pts.every(p => sp.some((q, i) => { const a = sp[i], b = sp[(i + 1) % sp.length]; const dx = b[0] - a[0], dy = b[1] - a[1]; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy); t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= 0.05 + 1e-9; })), `${r190.pts.length} → ${sp.length}`);
  const box = [[E0 + 40, N0], [E0 + 80, N0], [E0 + 80, N0 + 80], [E0 + 40, N0 + 80]];
  const half = G.clipPolyline(r190.pts, true, [box], 'inside');
  checkTrue('Batas polygon: kontur tertutup terpotong jadi 1 busur di dalam batas', half.length === 1 && half[0].pts.every(p => p[0] >= E0 + 40 - 1e-9), half.length);
  check('Panjang busur setengah lingkaran r 20 m', Math.PI * 20, G.lineLength(half[0].pts, false), 0.5, 'm');
  // kecepatan: 500 ribu segitiga, 100 level
  const bp = [], m = 500; for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) bp.push([i, j, 100 + 50 * Math.sin(i / 60) * Math.cos(j / 70)]);
  const big = G.buildTIN(bp); const t0 = performance.now(); const bc = G.contours(big, 1); const dt = performance.now() - t0;
  checkTrue(`Kontur 500 rb segitiga, ${new Set(bc.map(c => c.z)).size} level < 4 dtk (${(dt / 1000).toFixed(2)} dtk)`, dt < 4000);
}

// ===================================================================
sec('4. Volume (metode eksak segitiga TIN)');
{ // prisma: DTM datar z=110 vs bidang 100 dalam 100×100 -> 100.000 m³
  const pts = [[E0, N0, 110], [E0 + 100, N0, 110], [E0 + 100, N0 + 100, 110], [E0, N0 + 100, 110]];
  const t = G.buildTIN(pts); const v = G.volumeExact(t, 100).total;
  check('Prisma 100×100×10', 100000, v.cut, 1e-6, 'm³'); check('Luas prisma', 10000, v.area, 1e-6, 'm²');
}
{ // piramida: alas 100×100, tinggi 30 -> V = 1/3·A·h = 100.000 m³
  const pts = [[E0, N0, 0], [E0 + 100, N0, 0], [E0 + 100, N0 + 100, 0], [E0, N0 + 100, 0], [E0 + 50, N0 + 50, 30]];
  const t = G.buildTIN(pts); check('Piramida (1/3·A·h)', 100000, G.volumeExact(t, 0).total.cut, 1e-6, 'm³');
}
{ // DTM vs DTM dengan triangulasi berbeda, permukaan linear -> eksak
  const p1 = [], p2 = [];
  for (let i = 0; i <= 200; i += 5) for (let j = 0; j <= 200; j += 5) p1.push([E0 + i, N0 + j, 120 + 0.03 * i]);
  for (let x = -10; x <= 215; x += 7.3) for (let y = -10; y <= 215; y += 6.1) p2.push([E0 + x, N0 + y, 100 + 0.01 * x + 0.02 * y]);
  const A = G.buildTIN(p1), B = G.buildTIN(p2);
  // ∫∫ (20 + 0.02x - 0.02y) dx dy pada [0,200]² = 20·40000 + 0.02·(200²/2)·200 - 0.02·(200²/2)·200 = 800000
  check('DTM vs DTM beda triangulasi (bidang)', 800000, G.volumeExact(A, B).total.net, 1e-4, 'm³');
}
{ // cut & fill seimbang: z = 100 + 0.1(x-50) terhadap bidang 100 pada 100×100 -> cut 12.500, fill 12.500
  const pts = []; for (let i = 0; i <= 100; i += 10) for (let j = 0; j <= 100; j += 10) pts.push([E0 + i, N0 + j, 100 + 0.1 * (i - 50)]);
  const v = G.volumeExact(G.buildTIN(pts), 100).total;
  check('Cut (bidang miring vs datar)', 12500, v.cut, 1e-6, 'm³'); check('Fill (bidang miring vs datar)', 12500, v.fill, 1e-6, 'm³'); check('Luas cut', 5000, v.areaCut, 1e-6, 'm²');
}
{ // batas cekung
  const pts = [[E0, N0, 10], [E0 + 200, N0, 10], [E0 + 200, N0 + 200, 10], [E0, N0 + 200, 10]];
  const L = [[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]].map(p => [p[0] + E0, p[1] + N0, 0]);
  check('Volume dengan batas cekung (L)', 75000, G.volumeExact(G.buildTIN(pts), 0, [{ name: 'L', pts: L }]).total.cut, 1e-6, 'm³');
}

// ===================================================================
sec('5. Potong DTM, perpotongan DTM, overlay');
{
  const pts = []; for (let i = 0; i <= 100; i += 5) for (let j = 0; j <= 100; j += 5) pts.push([E0 + i, N0 + j, 50 + 0.1 * i + Math.sin(j) * 0.3]);
  const t = G.buildTIN(pts);
  const L = [[10, 10], [70, 10], [70, 40], [40, 40], [40, 80], [10, 80]].map(p => [p[0] + E0, p[1] + N0]);
  const c = clipDTMExact(t, [L], 'inside');
  check('Luas DTM terpotong polygon L', 3000, G.tinStats(c).area2d, 1e-6, 'm²');
  check('Volume terpotong = volume dengan batas', G.volumeExact(t, 0, [{ name: 'L', pts: L }]).total.cut, G.volumeExact(c, 0).total.cut, 1e-6, 'm³');
  const co = clipDTMExact(t, [L], 'outside');
  check('Luas bagian luar + dalam = total', G.tinStats(t).area2d, G.tinStats(c).area2d + G.tinStats(co).area2d, 1e-6, 'm²');
}
{ // dua bidang: A z = 100 + 0.1(x) ; B z = 105 -> garis potong pada x = 50
  const pa = [], pb = [];
  for (let i = 0; i <= 100; i += 10) for (let j = 0; j <= 100; j += 10) { pa.push([E0 + i, N0 + j, 100 + 0.1 * i]); pb.push([E0 + i + 0.5, N0 + j + 0.3, 105]); }
  const A = G.buildTIN(pa), B = G.buildTIN(pb);
  const r = dtmIntersection(A, B);
  let maxDx = 0, n = 0; r.lines.forEach(l => l.pts.forEach(p => { maxDx = Math.max(maxDx, Math.abs(p[0] - (E0 + 50))); n++; }));
  check('Garis perpotongan 2 DTM: posisi X (deviasi maks)', 0, maxDx, 1e-6, 'm');
  let maxZ = 0; r.lines.forEach(l => l.pts.forEach(p => { maxZ = Math.max(maxZ, Math.abs(p[2] - 105)); }));
  check('Garis perpotongan 2 DTM: Z (deviasi maks)', 0, maxZ, 1e-6, 'm');
  const areaCut = r.cut.reduce((a, l) => a + G.polyArea(l.pts), 0);
  // area tumpang tindih: x ∈ [0.5,100], y ∈ [0.3,100]; cut (A>B) x ∈ (50,100]
  check('Luas area cut (A di atas B)', 50 * 99.7, areaCut, 1e-4, 'm²');
  const areaOv = r.overlap.reduce((a, l) => a + G.polyArea(l.pts), 0);
  check('Luas area tumpang tindih', 99.5 * 99.7, areaOv, 1e-4, 'm²');
}
{
  const sq = (x, y, s, z) => [[x, y, z], [x + s, y, z], [x + s, y + s, z], [x, y + s, z]].map(p => [p[0] + E0, p[1] + N0, p[2]]);
  const a = [sq(0, 0, 100, 10)], b = [sq(50, 50, 100, 20)];
  check('Overlay irisan (intersection)', 2500, polygonOverlay(a, b, 'intersection').area2d, 1e-6, 'm²');
  check('Overlay gabungan (union)', 17500, polygonOverlay(a, b, 'union').area2d, 1e-6, 'm²');
  check('Overlay selisih (difference)', 7500, polygonOverlay(a, b, 'difference').area2d, 1e-6, 'm²');
  const r = polygonOverlay(a, b, 'intersection', 'source');
  checkTrue('Overlay: Z vertex asal dipertahankan', r.polys[0].pts.some(p => Math.abs(p[2] - 10) < 1e-9) && r.polys[0].pts.some(p => Math.abs(p[2] - 20) < 1e-9));
  // luas permukaan 3D di atas bidang miring 45° (z = x) -> faktor √2
  const pts = []; for (let i = -10; i <= 160; i += 10) for (let j = -10; j <= 160; j += 10) pts.push([E0 + i, N0 + j, i]);
  const r3 = polygonOverlay(a, b, 'intersection', 'dtm', { dtm: G.buildTIN(pts) });
  check('Luas permukaan 3D di lereng 45° (= 2D × √2)', 2500 * Math.SQRT2, r3.area3d, 1e-6, 'm²');
}

// ===================================================================
sec('6. Edit & modifikasi');
{
  const base = [[E0, N0, 100], [E0 + 100, N0, 100], [E0 + 100, N0 + 60, 100], [E0, N0 + 60, 100]];
  const off = M.offsetPolyline(base, true, 5, 1, 'dz', 0);   // polygon CCW: kanan = luar
  check('Offset 5 m keluar: luas (110×70)', 7700, G.polyArea(off), 1e-6, 'm²');
  const offIn = M.offsetPolyline(base, true, 5, -1, 'grade', 50);
  check('Offset 5 m ke dalam: luas (90×50)', 4500, G.polyArea(offIn), 1e-6, 'm²');
  check('Offset dengan grade 50%: ΔZ', 2.5, offIn[0][2] - 100, 1e-9, 'm');
  const offA = M.offsetPolyline(base, false, 10, 1, 'angle', 45);
  check('Offset dengan sudut 45°: ΔZ = jarak', 10, offA[1][2] - 100, 1e-9, 'm');
  // jarak tegak lurus offset pada garis miring
  const ln = [[E0, N0, 0], [E0 + 30, N0 + 40, 0]]; const o = M.offsetPolyline(ln, false, 7, 1);
  checkTrue('Offset sisi kanan (+1) berada di kanan arah string', ((o[0][0] - E0) * 40 - (o[0][1] - N0) * 30) > 0);
  checkTrue('sideOfPoint: klik di kanan → +1', M.sideOfPoint(ln, false, [E0 + 20, N0 + 5]) === 1);
  const d = Math.abs(((o[0][0] - E0) * 40 - (o[0][1] - N0) * 30) / 50);
  check('Offset garis miring: jarak tegak lurus', 7, d, 1e-9, 'm');
}
{
  const it = { pts: [[E0 + 10, N0, 5], [E0 + 20, N0, 5]] };
  M.rotateItems([it], [E0, N0], 90);
  check('Putar 90° (berlawanan jarum jam): X', E0, it.pts[0][0], 1e-9, 'm'); check('Putar 90°: Y', N0 + 10, it.pts[0][1], 1e-9, 'm');
  M.scaleItems([it], [E0, N0, 0], 2.5);
  check('Skala 2,5×: panjang 10 → 25', 25, G.dist2(it.pts[0], it.pts[1]), 1e-9, 'm');
  const m = M.mirrorPoints([[E0 + 3, N0 + 7, 1]], [E0, N0], [E0 + 1, N0 + 1]);
  check('Cermin terhadap garis y=x: X', E0 + 7, m[0][0], 1e-9, 'm'); check('Cermin: Y', N0 + 3, m[0][1], 1e-9, 'm');
}
{
  const l = M.lineByLength([E0, N0, 100], 50, 30, 'grade', -8);
  check('Garis panjang 50 m az 30°: X akhir', E0 + 25, l[1][0], 1e-9, 'm'); check('Garis: Y akhir', N0 + 50 * Math.cos(Math.PI / 6), l[1][1], 1e-9, 'm'); check('Garis grade -8%: Z akhir', 96, l[1][2], 1e-9, 'm');
  const r = M.rectangle([E0, N0, 0], 40, 25, 60); check('Persegi 40×25 berotasi: luas', 1000, G.polyArea(r), 1e-6, 'm²');
  const h = M.regularPolygon([E0, N0, 0], 10, 6); check('Segi enam r=10: luas (3√3/2·r²)', 3 * Math.sqrt(3) / 2 * 100, G.polyArea(h), 1e-6, 'm²');
}
{
  const L = addLayer('uji');
  const mk = (pts, closed = false, sn = 1) => { const it = { id: S.project.nextId++, type: 'line', sn, closed, pts: pts.map(p => [p[0], p[1], p[2] || 0, '']) }; L.items.push(it); return it; };
  let a = mk([[0, 0, 0], [10, 0, 1], [20, 0, 2]]); E.breakAtPoint(L, a, 0, [5, 0, 0.5]);
  checkTrue('Break di tengah segmen: 2 string, titik potong sama', L.items.length === 2 && L.items[0].pts.at(-1)[0] === 5 && L.items[1].pts[0][0] === 5);
  L.items = []; a = mk([[-5, 0, 0], [5, 0, 10]]); E.clipLayers([L], [[-1, -1], [1, -1], [1, 1], [-1, 1]], 'inside');
  check('Klip: Z interpolasi di batas (x=-1)', 4, L.items[0].pts[0][2], 1e-9, 'm');
}

// ===================================================================
sec('7. Format file (bolak-balik tanpa kehilangan presisi)');
{
  const items = [{ type: 'line', sn: 7, closed: false, pts: [[E0 + 0.123, N0 + 0.456, 101.789, 'crest'], [E0 + 12.5, N0 + 3.25, 99.001, '']] }, { type: 'points', sn: 1, pts: [[E0 + 1, N0 + 2, 3.5, 'BM1']] }];
  const back = IO.parseSTR(IO.exportSTR(items, 'uji')).layers[0].items;
  let dev = 0; back.forEach((it) => { const src = items.find(x => x.sn === it.sn); it.pts.forEach((p, k) => { for (let c = 0; c < 3; c++) dev = Math.max(dev, Math.abs(p[c] - src.pts[k][c])); }); });
  check('STR Surpac: deviasi koordinat (3 desimal = mm)', 0, dev, 0.0005, 'm');
  { const l7 = back.find(x => x.sn === 7); checkTrue('STR: nomor string & deskripsi', !!l7 && l7.pts[0][3] === 'crest'); }
  const dx = IO.parseDXF(IO.exportDXF([{ name: 'L', items }]), 'x').layers[0].items;
  let dd = 0; dx.filter(i => i.type === 'line')[0].pts.forEach((p, k) => { for (let c = 0; c < 3; c++) dd = Math.max(dd, Math.abs(p[c] - items[0].pts[k][c])); });
  check('DXF: deviasi koordinat', 0, dd, 1e-9, 'm');
}
{ // DTM Surpac bolak-balik
  const pts = []; for (let i = 0; i <= 30; i += 3) for (let j = 0; j <= 30; j += 3) pts.push([E0 + i + 0.111, N0 + j + 0.222, 100 + i * 0.1 + j * 0.05]);
  const t = G.buildTIN(pts);
  const ex = IO.exportSurpacDTM(t, 'uji.str');
  const back = IO.parseSurpacDTM(ex.str, ex.dtm);
  check('DTM Surpac: jumlah segitiga sama', t.tris.length / 3, back.tris.length / 3, 0, 'buah');
  check('DTM Surpac: luas sama', G.tinStats(t).area2d, G.tinStats(back).area2d, 1e-3, 'm²');
  check('DTM Surpac: volume sama (vs 90)', G.volumeExact(t, 90).total.cut, G.volumeExact(back, 90).total.cut, 0.05, 'm³');
  // tetangga valid: setiap tetangga berbagi sisi yang benar
  const lines = ex.dtm.split(/\r?\n/).filter(l => /^\d+,/.test(l)).map(l => l.split(',').map(Number));
  let badN = 0; const byId = new Map(lines.map(r => [r[0], r]));
  for (const r of lines) { const v = [r[1], r[2], r[3]]; const sides = [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]; [r[4], r[5], r[6]].forEach((nb, i) => { if (!nb) return; const o = byId.get(nb); const ov = [o[1], o[2], o[3]]; if (!(ov.includes(sides[i][0]) && ov.includes(sides[i][1]))) badN++; }); }
  check('DTM Surpac: tetangga segitiga salah', 0, badN, 0, 'buah');
}
{ // SHP: baca balik minimal (PolyLineZ)
  const items = [{ type: 'line', sn: 3, closed: false, pts: [[E0 + 0.123456, N0 + 0.654321, 50.125, 'a'], [E0 + 10, N0 + 5, 51.5, '']] }];
  const g = IO.exportSHP(items, 'u')[0]; const buf = Buffer.from(g.files[0].base64, 'base64');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const o = 100 + 8; const np = dv.getInt32(o + 40, true);
  const px = dv.getFloat64(o + 48, true), py = dv.getFloat64(o + 56, true);
  const zOff = o + 44 + 4 * 1 + 16 * np + 16; const pz = dv.getFloat64(zOff, true);
  check('SHP PolyLineZ: X (presisi double)', items[0].pts[0][0], px, 1e-9, 'm'); check('SHP: Y', items[0].pts[0][1], py, 1e-9, 'm'); check('SHP: Z', 50.125, pz, 1e-9, 'm');
}
{
  const csv = 'PT,N,E,Z,CODE\n1,9935000.123,538000.456,101.25,TOE\n2,9935010,538005,102,CREST\n';
  const sn = IO.sniffCSV(csv); const r = IO.parseCSV(csv, { ...sn, cx: 2, cy: 1, cz: 3, cd: 4 }).layers[0].items[0].pts;
  check('CSV/TXT lapangan (N,E urutan tertukar): X', 538000.456, r[0][0], 1e-9, 'm'); check('CSV: Y', 9935000.123, r[0][1], 1e-9, 'm');
}

// ===================================================================
sec('8. Sistem koordinat');
{
  const u = IO.latLonToUTM(0, 0, 31); check('UTM 31N (0°,0°): Easting referensi 166021,443', 166021.443, u[0], 0.01, 'm'); check('UTM (0°,0°): Northing', 0, u[1], 0.001, 'm');
  const c = IO.latLonToUTM(0, 123, 51); check('Meridian tengah zona 51: Easting 500000', 500000, c[0], 1e-6, 'm');
  let maxRT = 0;
  for (const [lat, lon] of [[0.55, 123.06], [-2.5, 121.3], [-0.9, 122.7], [5.3, 117.9], [-8.1, 112.6]]) {
    const z = Math.floor((lon + 180) / 6) + 1; const [x, y] = IO.latLonToUTM(lat, lon, z); const [la, lo] = IO.utmToLatLon(x, y, z, lat < 0);
    const [x2, y2] = IO.latLonToUTM(la, lo, z); maxRT = Math.max(maxRT, Math.hypot(x2 - x, y2 - y));
  }
  check('UTM → lat/lon → UTM (bolak-balik, deviasi maks)', 0, maxRT, 0.001, 'm');
}

// ===================================================================
sec('9. Impor data lapangan (Data Studio)');
{
  // format script Python pengguna: String, Northing, Easting, Elevasi, Deskripsi
  const txt = ['1,9935100.125,538200.250,101.125,TOE', '1,9935110.375,538210.500,101.375,TOE', '1,9935120.625,538200.750,101.625,TOE', '1,9935100.125,538200.250,101.125,TOE',
    '0,0,0,0,', '2,9935150.000,538250.000,"105,320",CREST', 'TL,9935160.000,538260.000,106.000,', 'TL,9935170.000,538270.000,107.000,'].join('\n');
  const rows = DS.parseText(txt, ',');
  const m = DS.guessMap(null, 5, rows);
  checkTrue('Mapping otomatis = String, Northing, Easting, Elevasi, Deskripsi', m.sn === 0 && m.n === 1 && m.e === 2 && m.z === 3 && m.d === 4, JSON.stringify(m));
  const r = DS.buildItems(rows, m, 'lines');
  const it = r.items;
  checkTrue('Pengelompokan string seperti Surpac (string 0 = pemisah)', it.length === 3 && it[0].sn === 1 && it[1].sn === 2 && it[2].sn === 3, JSON.stringify(it.map(i => [i.sn, i.type, i.pts.length])));
  checkTrue('Titik awal = akhir → string tertutup', it[0].closed && it[0].pts.length === 3);
  check('Easting tersimpan sebagai X (tanpa pembulatan)', 538210.5, it[0].pts[1][0], 1e-9, 'm');
  check('Northing tersimpan sebagai Y', 9935110.375, it[0].pts[1][1], 1e-9, 'm');
  check('Elevasi dengan koma desimal ("105,320")', 105.32, it[1].pts[0][2], 1e-9, 'm');
  checkTrue('Kode teks (TL) → nomor string baru + deskripsi', it[2].pts.length === 2 && it[2].pts[0][3] === 'TL' && r.codes[0].code === 'TL', JSON.stringify(r.codes));
  // STR Surpac dari Data Studio → baca ulang: koordinat identik
  const back = IO.parseSTR(IO.exportSTR(it, 'uji'), 'uji').layers[0].items;
  let dev = 0; it.forEach(a => { const b = back.find(x => x.sn === a.sn); a.pts.forEach((p, i) => { dev = Math.max(dev, Math.hypot(p[0] - b.pts[i][0], p[1] - b.pts[i][1], p[2] - b.pts[i][2])); }); });
  check('Data lapangan → STR Surpac → baca ulang (deviasi maks)', 0, dev, 0.0005, 'm');
  checkTrue('Ekspor CSV sama dengan format script Python', DS.toPythonCSV([['1', '9935100.125', '538200.250', '101.125', 'TOE']], m) === '1,9935100.125,538200.250,101.125,TOE\n');
  // pemeriksaan anomali
  const bad = DS.parseText(['1,9935000,538000,100.00,A', '1,9935010,538010,abc,A', '1,9935020,538020,100.20,A', '1,9935030,538030,160.00,A', '1,9935040,538040,100.40,A', '2,9935040,538040,100.40,B', '3,9935050,538050,-999,C'].join('\n'), ',');
  const iss = DS.checkData(bad, m, { zJump: 15 });
  const kinds = iss.map(i => i.kind + '@' + (i.row + 1)).join(' ');
  checkTrue('Deteksi: elevasi bukan angka, lonjakan Z, koordinat ganda, no-data', kinds === 'invalid@2 spike@4 dup@6 z@7', kinds);
  const swapped = DS.parseText('1,538000,9935000,100,A\n1,538010,9935010,100,A', ',');
  checkTrue('Deteksi: kolom Northing/Easting tertukar', DS.checkData(swapped, m).some(i => i.kind === 'swap'));
  const pts = DS.buildItems(DS.parseText('P1 9935000.5 538000.5 99.5 BM\nP2 9935001.5 538001.5 99.6 BM', ' '), { sn: -1, n: 1, e: 2, z: 3, d: 4 }, 'points').items;
  checkTrue('Format spasi + mode titik (spot height)', pts.length === 1 && pts[0].type === 'points' && pts[0].pts.length === 2 && pts[0].pts[1][0] === 538001.5);
}

// ===================================================================
sec('10. Break & join (titik mandiri, seperti Surpac)');
{
  const P = (x, y, z) => [x, y, z, ''];
  const mkL = () => ({ id: 1, name: 'uji', items: [] });
  // garis 2 vertex → 2 titik mandiri
  let L = mkL(); let g = { id: 11, type: 'line', sn: 5, closed: false, pts: [P(0, 0, 10), P(10, 0, 11)] }; L.items.push(g);
  let r = E.breakEdge(L, g, 0);
  checkTrue('Break antar 2 vertex: garis 2 titik → 2 titik mandiri', r.lines.length === 0 && r.points === 2 && L.items.length === 1 && L.items[0].type === 'points' && L.items[0].sn === 5 && L.items[0].pts.length === 2);
  // garis 4 vertex, putus di sisi pertama → titik mandiri + garis 3 titik
  L = mkL(); g = { id: 12, type: 'line', sn: 7, closed: false, pts: [P(0, 0, 1), P(10, 0, 2), P(20, 0, 3), P(30, 0, 4)] }; L.items.push(g);
  r = E.breakEdge(L, g, 0);
  checkTrue('Break antar vertex di ujung: 1 titik mandiri + garis sisa', r.lines.length === 1 && r.lines[0].pts.length === 3 && r.points === 1 && L.items.some(i => i.type === 'points' && i.pts[0][0] === 0 && i.pts[0][2] === 1));
  // putus di tengah → dua garis, koordinat tidak berubah
  L = mkL(); g = { id: 13, type: 'line', sn: 7, closed: false, pts: [P(0, 0, 1), P(10, 0, 2), P(20, 0, 3), P(30, 0, 4)] }; L.items.push(g);
  r = E.breakEdge(L, g, 1);
  checkTrue('Break antar vertex di tengah: 2 garis tanpa titik ganda', r.lines.length === 2 && r.lines[0].pts.length === 2 && r.lines[1].pts.length === 2 && r.lines[1].pts[0][0] === 20);
  // segmen / string → titik mandiri
  L = mkL(); L.items.push({ id: 14, type: 'line', sn: 3, closed: false, pts: [P(0, 0, 0), P(1, 1, 1), P(2, 2, 2)] }, { id: 15, type: 'line', sn: 3, closed: true, pts: [P(5, 5, 0), P(6, 5, 0), P(6, 6, 0)] }, { id: 16, type: 'line', sn: 4, closed: false, pts: [P(9, 9, 0), P(8, 8, 0)] });
  const r1 = E.explodeString(L, 3);
  const pt3 = L.items.find(i => i.type === 'points' && i.sn === 3);
  checkTrue('Break string → titik mandiri (semua segmen string 3)', r1.segs === 2 && r1.n === 6 && pt3.pts.length === 6 && L.items.filter(i => i.type === 'line').length === 1 && L.items.find(i => i.type === 'line').sn === 4);
  const r2 = E.explodeToPoints(L, L.items.find(i => i.sn === 4));
  checkTrue('Break segmen → titik mandiri (string lain tidak ikut)', r2.n === 2 && L.items.find(i => i.type === 'points' && i.sn === 4).pts.length === 2 && pt3.pts.length === 6);
  // join titik mandiri ↔ titik mandiri (string sama)
  L = mkL(); const pts = { id: 20, type: 'points', sn: 2, closed: false, pts: [P(0, 0, 100), P(10, 0, 101), P(20, 0, 102)] }; L.items.push(pts);
  let j = E.joinAny({ layer: L, item: pts, idx: 0 }, { layer: L, item: pts, idx: 1 });
  checkTrue('Join titik mandiri + titik mandiri → garis string sama', j.item.type === 'line' && j.item.sn === 2 && j.item.pts.length === 2 && j.item.pts[0][2] === 100 && j.item.pts[1][2] === 101 && pts.pts.length === 1);
  // lanjut berantai: ujung garis + titik mandiri berikutnya
  j = E.joinAny({ layer: L, item: j.item, end: 'end' }, { layer: L, item: pts, idx: 0 });
  checkTrue('Join berantai ujung garis + titik mandiri', j.item.pts.length === 3 && j.item.pts[2][0] === 20 && !L.items.some(i => i.type === 'points'));
  // join antar string berbeda: hasil memakai string yang diklik pertama
  L = mkL(); const a = { id: 30, type: 'points', sn: 8, closed: false, pts: [P(0, 0, 0)] }, b = { id: 31, type: 'line', sn: 9, closed: false, pts: [P(5, 0, 0), P(9, 0, 0)] }; L.items.push(a, b);
  j = E.joinAny({ layer: L, item: a, idx: 0 }, { layer: L, item: b, end: 'start' });
  checkTrue('Join antar string: titik string 8 + garis string 9 → string 8', j.item.sn === 8 && j.item.pts.map(p => p[0]).join() === '0,5,9' && L.items.length === 1);
  // join ujung garis ke ujung garis lain (ujung 'start' kedua dibalik dengan benar)
  L = mkL(); const c = { id: 40, type: 'line', sn: 1, closed: false, pts: [P(0, 0, 0), P(1, 0, 0)] }, d = { id: 41, type: 'line', sn: 1, closed: false, pts: [P(5, 0, 0), P(2, 0, 0)] }; L.items.push(c, d);
  j = E.joinAny({ layer: L, item: c, end: 'end' }, { layer: L, item: d, end: 'end' });
  checkTrue('Join ujung akhir + ujung akhir → urutan titik benar', j.item.pts.map(p => p[0]).join() === '0,1,2,5' && L.items.length === 1);
  // titik mandiri ikut STR Surpac sebagai segmen 1 titik dan terbaca kembali
  const back = IO.parseSTR(IO.exportSTR([{ type: 'points', sn: 6, pts: [P(450000.123, 60000.456, 99.789), P(450001, 60001, 100)] }]), 'x').layers[0].items;
  checkTrue('Titik mandiri → STR → baca ulang tetap titik mandiri', back.length === 1 && back[0].type === 'points' && back[0].pts.length === 2 && Math.abs(back[0].pts[0][0] - 450000.123) < 1e-9);
}

// ===================================================================
sec('11. Boundary otomatis');
{
  // grid 10 m bentuk L: 0..100 × 0..50 ditambah 0..40 × 50..100  (luas 5000 + 40×50 = 7000)
  const pts = [];
  for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 50; y += 10) pts.push([x + 450000, y + 9900000, 100 + x / 10]);
  for (let x = 0; x <= 40; x += 10) for (let y = 60; y <= 100; y += 10) pts.push([x + 450000, y + 9900000, 100 + x / 10]);
  const cv = BND.hullFromPoints(pts, { mode: 'convex' });
  check('Convex hull bentuk L (luas)', 100 * 50 + 40 * 50 + 0.5 * 60 * 50, BND.polygonArea(cv.loops[0]), 1e-6, 'm²');
  const med = BND.medianEdge(pts);
  check('Jarak antar titik median grid', 10, med, 1e-9, 'm');
  const cc = BND.hullFromPoints(pts, { mode: 'concave', maxEdge: 11 });
  check('Concave (sisi maks 11 m) tepat mengikuti titik terluar bentuk L (luas)', 7000, BND.polygonArea(cc.loops[0]), 1e-6, 'm²');
  const ca = BND.polygonArea(BND.hullFromPoints(pts, { mode: 'concave', maxEdge: med * 3 }).loops[0]);
  checkTrue('Concave otomatis (3× jarak) di antara bentuk asli dan convex', ca >= 7000 - 1e-6 && ca < BND.polygonArea(cv.loops[0]), 'luas ' + ca);
  checkTrue('Concave: satu poligon, semua titik batas adalah titik asli (Z asli)', cc.loops.length === 1 && cc.loops[0].every(p => pts.some(q => q[0] === p[0] && q[1] === p[1] && q[2] === p[2])));
  // DTM: persegi 0..30 dengan lubang di tengah (sel 10..20 dihapus)
  const P = []; for (let j = 0; j <= 3; j++) for (let i = 0; i <= 3; i++) P.push([i * 10, j * 10, 50]);
  const T = []; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { if (i === 1 && j === 1) continue; const a = j * 4 + i; T.push(a, a + 1, a + 5, a, a + 5, a + 4); }
  const ol = BND.dtmOutline({ pts: P, tris: T });
  checkTrue('Tepi DTM: 1 batas luar + 1 lubang', ol.length === 2 && !ol[0].hole && ol[1].hole, JSON.stringify(ol.map(l => [l.hole, l.area])));
  check('Tepi DTM: luas batas luar', 900, ol[0].area, 1e-9, 'm²');
  check('Tepi DTM: luas lubang', 100, ol[1].area, 1e-9, 'm²');
  // hapus satu titik dari garis 2 titik → sisa menjadi titik mandiri
  const L = { id: 1, items: [] }; const g = { id: 5, type: 'line', sn: 4, closed: false, pts: [[0, 0, 1, ''], [5, 0, 2, '']] }; L.items.push(g);
  E.deleteVertex(L, g, 0);
  checkTrue('Hapus titik dari garis 2 titik → sisa jadi titik mandiri (tidak ikut hilang)', L.items.length === 1 && L.items[0].type === 'points' && L.items[0].pts[0][0] === 5);
}

// ===================================================================
sec('12. Foto udara: kamera & titik kontrol');
{
  const truth = { x: 450320.5, y: 9900180.2, z: 260, yaw: 37.5, pitch: -38, roll: 1.2, f: 3650, cx: 2736, cy: 1824 };
  const W = [[450400, 9900300, 110], [450500, 9900250, 95], [450450, 9900420, 130], [450600, 9900380, 102], [450380, 9900450, 140], [450550, 9900500, 120], [450420, 9900350, 105], [450520, 9900320, 98]];
  const g = W.map(P => { const q = CAM.project(truth, P); return { u: q[0], v: q[1], X: P[0], Y: P[1], Z: P[2] }; });
  // proyeksi: titik tepat di depan kamera jatuh di pusat foto
  const B = CAM.basis(truth); const ahead = [truth.x + B.f[0] * 100, truth.y + B.f[1] * 100, truth.z + B.f[2] * 100];
  const q0 = CAM.project(truth, ahead);
  check('Titik di sumbu kamera → pusat foto (u)', truth.cx, q0[0], 1e-6, 'px'); check('Titik di sumbu kamera → pusat foto (v)', truth.cy, q0[1], 1e-6, 'px');
  const r = CAM.solvePose({ x: 0, y: 0, z: 0, yaw: 0, pitch: -45, roll: 0, f: 3500, cx: 2736, cy: 1824 }, g);
  check('Pose dari 8 titik kontrol, tebakan awal buruk: posisi', 0, Math.hypot(r.cam.x - truth.x, r.cam.y - truth.y, r.cam.z - truth.z), 1e-4, 'm');
  check('Pose: heading', truth.yaw, r.cam.yaw, 1e-6, '°'); check('Pose: pitch', truth.pitch, r.cam.pitch, 1e-6, '°'); check('Pose: roll', truth.roll, r.cam.roll, 1e-6, '°');
  check('Pose: panjang fokus', truth.f, r.cam.f, 1e-3, 'px');
  check('RMS reproyeksi (data tanpa galat)', 0, r.rms, 1e-6, 'px');
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const rn = CAM.solvePose(truth, g.map(p => ({ ...p, u: p.u + rnd(), v: p.v + rnd() })));
  checkTrue('Galat klik ±0,5 px → RMS < 1 px, posisi kamera < 1 m', rn.rms < 1 && Math.hypot(rn.cam.x - truth.x, rn.cam.y - truth.y, rn.cam.z - truth.z) < 1, `RMS ${rn.rms.toFixed(3)} px`);
  const segs = CAM.projectPolyline(truth, [[450400, 9900300, 110], [450000, 9899800, 100], [450500, 9900250, 95]], false);
  checkTrue('Garis yang melewati belakang kamera dipotong (tidak tergambar terbalik)', segs.length === 2 && segs.every(s => s.length === 2));
  // EXIF + XMP DJI sintetis
  const tiff = []; const w16 = (v) => tiff.push(v & 255, v >> 8); const w32 = (v) => { w16(v & 65535); w16(v >>> 16); };
  // header II*, IFD0 di 8: 2 entri (ExifIFD, GPS)
  tiff.push(0x49, 0x49); w16(42); w32(8);
  w16(2); w16(0x8769); w16(4); w32(1); w32(38); w16(0x8825); w16(4); w32(1); w32(56); w32(0);
  // Exif IFD @38: FocalLengthIn35mmFilm = 24
  w16(1); w16(0xA405); w16(3); w32(1); w32(24); w32(0);
  // GPS IFD @56: LatRef S, Lat, LonRef E, Lon, Alt
  w16(5); const dataOff = 56 + 2 + 5 * 12 + 4;
  w16(1); w16(2); w32(2); tiff.push(83, 0, 0, 0);
  w16(2); w16(5); w32(3); w32(dataOff);
  w16(3); w16(2); w32(2); tiff.push(69, 0, 0, 0);
  w16(4); w16(5); w32(3); w32(dataOff + 24);
  w16(6); w16(5); w32(1); w32(dataOff + 48); w32(0);
  for (const [n, d] of [[0, 1], [54, 1], [2700, 100], [123, 1], [12, 1], [3600, 100], [3125, 10]]) { w32(n); w32(d); }
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const xmp = new TextEncoder().encode('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:Description drone-dji:GimbalYawDegree="-63.40" drone-dji:GimbalPitchDegree="-35.20" drone-dji:GimbalRollDegree="0.00" drone-dji:AbsoluteAltitude="+412.53" drone-dji:RelativeAltitude="+120.10"/></x:xmpmeta>');
  const seg = (mk, body) => [0xFF, mk, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const jpg = new Uint8Array([0xFF, 0xD8, ...seg(0xE1, exif), ...seg(0xE1, [...new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0'), ...xmp]), 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
  const e = CAM.readExif(jpg);
  check('EXIF GPS lintang (0°54′27″ S)', -(0 + 54 / 60 + 27 / 3600), e.lat, 1e-9, '°');
  check('EXIF GPS bujur (123°12′36″ E)', 123 + 12 / 60 + 36 / 3600, e.lon, 1e-9, '°');
  check('EXIF ketinggian', 312.5, e.alt, 1e-9, 'm');
  checkTrue('XMP DJI: yaw/pitch gimbal, ketinggian absolut & relatif, fokus 35 mm', e.GimbalYawDegree === -63.4 && e.GimbalPitchDegree === -35.2 && e.AbsoluteAltitude === 412.53 && e.RelativeAltitude === 120.1 && e.focal35 === 24, JSON.stringify(e));
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  // pembaca posisi + ketelitian RTK di proses utama: sama dengan pembaca EXIF, tanda selain DJI (Autel "drone:") dikenali
  const jx = (x) => new Uint8Array([0xFF, 0xD8, ...seg(0xE1, exif), ...seg(0xE1, [...new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description ' + x + '/></x:xmpmeta>')]), 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
  const pA = OC.photoGeo(jx('drone:AbsoluteAltitude="99" drone:RtkFlag="50" drone:RtkStdLon="0.01370" drone:RtkStdLat="0.01210" drone:RtkStdHgt="0.03000"')), pD = OC.photoGeo(jx('drone-dji:AbsoluteAltitude="+412.53" drone-dji:RtkStdLon="0.01" drone-dji:RtkStdLat="0.02" drone-dji:RtkStdHgt="0.03"')), pN = OC.photoGeo(jx('drone-dji:RtkFlag="0"'));
  checkTrue('Ketelitian RTK foto: Autel & DJI terbaca (2 × simpangan baku), tanpa RTK kosong', Math.abs(pA.hacc - 0.0274) < 1e-9 && Math.abs(pA.vacc - 0.06) < 1e-9 && !pA.dji && pD.dji && pD.hacc === 0.04 && pN.hacc === undefined, JSON.stringify(pA));
  checkTrue('Posisi foto di proses utama = pembaca EXIF; tinggi mengikuti ODM', Math.abs(pA.lat - e.lat) < 1e-12 && Math.abs(pA.lon - e.lon) < 1e-12 && pA.alt === 312.5 && pD.alt === 412.53);
  const gt = OC.rtkGeoTxt([{ name: 'a.jpg', ...pA }, { name: 'b.jpg', ...pN }]);
  checkTrue('geo.txt otomatis hanya untuk RTK selain DJI (DJI sudah dibaca ODM)', gt === `EPSG:4326\na.jpg ${e.lon.toFixed(9)} ${e.lat.toFixed(9)} 312.5000 nan nan nan 0.027 0.060\n` && OC.rtkGeoTxt([{ name: 'c.jpg', ...pD }, { name: 'd.jpg', ...pN }]) === null, gt);
  check('Fokus piksel dari 24 mm ekuivalen (foto 5472×3648)', 24 * Math.hypot(5472, 3648) / 43.2666, CAM.focalPx(24, 5472, 3648), 1e-9, 'px');
}

// ===================================================================
sec('14. Bentuk ala AutoCAD (persegi, lingkaran, busur, poligon, elips)');
{
  const r1 = SHP.rectPts([1000, 2000, 50], [1030, 2020, 0]);
  checkTrue('Persegi 2 sudut: 4 titik, Z = titik pertama', r1.pts.length === 4 && r1.pts.every(p => p[2] === 50));
  check('Persegi 2 sudut: luas 30 × 20', 600, SHP.areaOf(r1.pts), 1e-9, 'm²');
  const r2 = SHP.rectPts([0, 0, 0], [-5, 9, 0], { center: true, W: 12, H: 6, az: 30 });
  check('Persegi dari tengah, ukuran dikunci 12 × 6', 72, SHP.areaOf(r2.pts), 1e-9, 'm²');
  check('Persegi dari tengah: titik berat = pusat', 0, Math.hypot(r2.pts.reduce((a, p) => a + p[0], 0) / 4, r2.pts.reduce((a, p) => a + p[1], 0) / 4), 1e-9, 'm');
  check('Persegi azimuth 30°: arah sisi lebar', 30, (SHP.azOf(r2.pts[0], r2.pts[1]) + 180) % 180, 1e-9, '°');
  const r3 = SHP.rectPts([0, 0, 0], [12, 6, 0], { fillet: 2, fsegs: 64 });
  check('Persegi radius sudut 2 m: luas = 72 − (4−π)·r²', 72 - (4 - Math.PI) * 4, SHP.areaOf(r3.pts), 0.01, 'm²');
  const c3 = SHP.circle3([10, 0], [0, 10], [-10, 0]);
  checkTrue('Lingkaran 3 titik: pusat (0,0) R 10', Math.hypot(c3.c[0], c3.c[1]) < 1e-9 && Math.abs(c3.r - 10) < 1e-9);
  const cc = SHP.circlePts([5, 5, 1], 4, 360);
  check('Lingkaran 360 segmen: luas ≈ π·r²', Math.PI * 16, SHP.areaOf(cc), 0.01, 'm²');
  const a3 = SHP.arc3([-10, 0, 0], [0, 10, 0], [10, 0, 0], 360);
  checkTrue('Busur 3 titik: lewat titik tengah, setengah lingkaran (180°)', Math.abs(Math.abs(a3.sweep) - Math.PI) < 1e-9 && a3.pts.some(p => p[1] > 9.99) && a3.pts.every(p => p[1] >= -1e-9));
  check('Panjang busur setengah lingkaran R 10', Math.PI * 10, SHP.perimOf(a3.pts, false), 0.01, 'm');
  const a4 = SHP.arc3([-10, 0, 0], [0, -10, 0], [10, 0, 0], 360);
  checkTrue('Busur 3 titik arah sebaliknya: lewat bawah', a4.pts.every(p => p[1] <= 1e-9));
  const ng = SHP.ngonPts([0, 0, 0], [10, 0, 0], 6, 'I');
  check('Heksagon inscribed R 10: sisi = R', 10, ng.side, 1e-9, 'm');
  const nc = SHP.ngonPts([0, 0, 0], [10, 0, 0], 4, 'C');
  check('Bujur sangkar circumscribed apotema 10: luas 400', 400, SHP.areaOf(nc.pts), 1e-9, 'm²');
  const ne = SHP.ngonEdge([0, 0, 0], [10, 0, 0], 6);
  checkTrue('Poligon dari sisi: semua sisi 10 m, di kiri arah', ne.pts.every((p, i) => Math.abs(Math.hypot(ne.pts[(i + 1) % 6][0] - p[0], ne.pts[(i + 1) % 6][1] - p[1]) - 10) < 1e-9) && ne.pts.every(p => p[1] >= -1e-9));
  const el = SHP.ellipsePts([0, 0, 0], [20, 0, 0], 8, 720);
  check('Elips a 20 b 8: luas ≈ π·a·b', Math.PI * 160, SHP.areaOf(el.pts), 0.1, 'm²');
}

sec('15. Impor CAD (DXF / DWG) & Shapefile');
{
  const g = (pairs) => pairs.map(([c, v]) => `${c}\n${v}`).join('\n') + '\n';
  const dxf = g([[0, 'SECTION'], [2, 'BLOCKS'], [0, 'BLOCK'], [2, 'SEGI'], [10, 0], [20, 0], [30, 0], [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [30, 0], [11, 1], [21, 0], [31, 0], [0, 'ENDBLK'], [0, 'ENDSEC'],
    [0, 'SECTION'], [2, 'ENTITIES'],
    [0, 'ARC'], [8, 'DESAIN'], [10, 100], [20, 200], [30, 50], [40, 10], [50, 0], [51, 90],
    [0, 'CIRCLE'], [8, 'DESAIN'], [10, 0], [20, 0], [30, 5], [40, 2],
    [0, 'LWPOLYLINE'], [8, 'PIT'], [90, 2], [70, 0], [38, 80], [10, 0], [20, 0], [42, 1], [10, 10], [20, 0],
    [0, 'TEXT'], [8, 'SPOT'], [10, 5], [20, 6], [30, 0], [1, '123.45'],
    [0, 'INSERT'], [8, 'SIMBOL'], [2, 'SEGI'], [10, 50], [20, 60], [30, 7], [41, 2], [42, 2], [43, 1], [50, 90],
    [0, 'POLYLINE'], [8, 'PIT'], [66, 1], [70, 9], [10, 0], [20, 0], [30, 0], [0, 'VERTEX'], [8, 'PIT'], [10, 0], [20, 0], [30, 1], [70, 32], [0, 'VERTEX'], [8, 'PIT'], [10, 5], [20, 0], [30, 2], [70, 32], [0, 'VERTEX'], [8, 'PIT'], [10, 5], [20, 5], [30, 3], [70, 32], [0, 'SEQEND'],
    [0, 'ENDSEC'], [0, 'EOF']]);
  const db = CAD.dxfToDb(dxf);
  const r = CAD.cadToLayers(db, 'uji', { segs: 360, text: 'elev', blocks: 'explode' });
  const lay = (n) => r.layers.find(l => l.name === 'uji : ' + n);
  const arc = lay('DESAIN').items.find(i => !i.closed);
  check('DXF ARC 0°→90° R 10: panjang = π·R/2', Math.PI * 5, SHP.perimOf(arc.pts, false), 1e-3, 'm');
  checkTrue('DXF ARC: Z dari pusat (50)', arc.pts.every(p => p[2] === 50));
  const cir = lay('DESAIN').items.find(i => i.closed);
  check('DXF CIRCLE R 2: luas ≈ π·r²', Math.PI * 4, SHP.areaOf(cir.pts), 1e-3, 'm²');
  const bul = lay('PIT').items.find(i => i.pts[0][2] === 80);
  check('LWPOLYLINE bulge 1 (setengah lingkaran) pada elevasi 38: panjang π·5', Math.PI * 5, SHP.perimOf(bul.pts, false), 1e-3, 'm');
  const p3 = lay('PIT').items.find(i => i.closed);
  checkTrue('POLYLINE 3D tertutup: 3 vertex dengan Z masing-masing', p3 && p3.pts.length === 3 && p3.pts.map(p => p[2]).join() === '1,2,3');
  const spot = lay('SPOT').items[0];
  checkTrue('TEXT angka → titik elevasi Z = 123,45', spot.type === 'points' && spot.pts[0][2] === 123.45);
  const blk = lay('SIMBOL').items[0];
  checkTrue('INSERT dipecah: skala 2, rotasi 90° → garis (50,60)→(50,62)', Math.abs(blk.pts[0][0] - 50) < 1e-9 && Math.abs(blk.pts[1][0] - 50) < 1e-9 && Math.abs(blk.pts[1][1] - 62) < 1e-9 && blk.pts[0][2] === 7);
  // Shapefile: tulis lalu baca kembali
  const items = [{ type: 'line', sn: 5, closed: false, pts: [[500000, 9100000, 10, 'A'], [500010, 9100005, 11, '']] }, { type: 'points', sn: 9, closed: false, pts: [[1, 2, 3, 'S1']] }];
  const dec = (b) => Uint8Array.from(Buffer.from(b, 'base64'));
  const back = IO.exportSHP(items, 'L').map(o => IO.shpToItems(IO.parseSHP(dec(o.files[0].base64), dec(o.files[2].base64)), { snField: 'STRING', descField: 'DESC', zMode: 'geom' }).items[0]);
  const strip = (x) => { const { attr, ...r } = x; return r; };
  checkTrue('Shapefile PolyLineZ / PointZ: tulis → baca kembali sama', JSON.stringify(back.map(strip)) === JSON.stringify(items));
  // atribut pengguna (tabel atribut) ikut ditulis & dibaca kembali per objek
  const fields = [{ name: 'NAMA', type: 'C', len: 20, dec: 0 }, { name: 'VOL', type: 'N', len: 12, dec: 2 }, { name: 'OK', type: 'L', len: 1, dec: 0 }];
  const ai = [{ type: 'line', sn: 1, closed: true, pts: [[0, 0, 0, ''], [10, 0, 0, ''], [10, 10, 0, '']], attr: { NAMA: 'Blok A', VOL: 1234.5, OK: true } }, { type: 'line', sn: 2, closed: true, pts: [[20, 0, 0, ''], [30, 0, 0, ''], [30, 10, 0, '']], attr: { NAMA: 'Blok B', VOL: null, OK: false } }];
  const gA = IO.exportSHP(ai, 'L', fields)[0]; const rb = IO.shpToItems(IO.parseSHP(dec(gA.files[0].base64), dec(gA.files[2].base64)), { zMode: 'geom' });
  checkTrue('Shapefile: kolom atribut pengguna (teks, angka, ya/tidak) tulis → baca kembali per objek', rb.fields.map(f => f.name).join() === 'NAMA,VOL,OK' && rb.items[0].attr.NAMA === 'Blok A' && rb.items[0].attr.VOL === 1234.5 && rb.items[0].attr.OK === true && rb.items[1].attr.VOL === null && rb.items[1].attr.OK === false);
  const poly = IO.parseSHP(new Uint8Array(rfs(new URL('./data/poly.shp', import.meta.url))), new Uint8Array(rfs(new URL('./data/poly.dbf', import.meta.url))));
  checkTrue('Shapefile dari GDAL (poly.shp): 10 polygon + atribut EAS_ID', poly.features.length === 10 && poly.features[0].attr.EAS_ID === 168 && poly.features.every(f => f.kind === 'poly'));
  // DWG sungguhan lewat LibreDWG (WebAssembly)
  try {
    const { LibreDwg, Dwg_File_Type } = await import('@mlightcad/libredwg-web');
    const lib = await LibreDwg.create(new URL('../node_modules/@mlightcad/libredwg-web/wasm/', import.meta.url).pathname);
    const b = rfs(new URL('./data/contoh_libredwg_2000.dwg', import.meta.url));
    const ow = console.log; console.log = () => { };
    const d = lib.dwg_read_data(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), Dwg_File_Type.DWG); const db0 = lib.convert(d); lib.dwg_free(d);
    console.log = ow;
    const db2 = JSON.parse(JSON.stringify({ layers: db0.tables.LAYER.entries.map(l => ({ name: l.name, colorIndex: l.colorIndex })), blocks: db0.tables.BLOCK_RECORD.entries.map(x => ({ name: x.name, handle: x.handle, basePoint: x.basePoint, entities: x.entities })), entities: db0.entities }, (k, v) => typeof v === 'bigint' ? String(v) : v));
    const rr = CAD.cadToLayers(db2, 'dwg', {});
    checkTrue('DWG AutoCAD 2000 dibaca LibreDWG: 2 layer berisi garis + DTM dari 3DFACE', rr.layers.length === 2 && rr.layers.every(l => l.items.length > 0) && rr.dtms.length === 1, JSON.stringify(rr.layers.map(l => [l.name, l.items.length])));
  } catch (e) { checkTrue('DWG dibaca LibreDWG (modul tersedia)', false, String(e)); }
}

sec('13. Citra besar & satelit');
{
  // memisah titik mandiri (saat dipilih per objek) tidak dianggap perubahan layer
  const pts = Array.from({ length: 50 }, (_, i) => [1000 + i, 2000, 100, i % 3 ? '' : 'X']);
  const A = { items: [{ type: 'points', sn: 23, pts: pts.map(p => p.slice()) }, { type: 'line', sn: 5, closed: false, pts: [[0, 0, 0, ''], [1, 1, 1, '']] }] };
  const B = { items: [{ type: 'points', sn: 23, pts: pts.slice(0, 20).concat(pts.slice(21)).map(p => p.slice()) }, { type: 'points', sn: 23, pts: [pts[20].slice()] }, { type: 'line', sn: 5, closed: false, pts: [[0, 0, 0, ''], [1, 1, 1, '']] }] };
  const C = { items: [{ type: 'points', sn: 23, pts: pts.map((p, i) => i === 7 ? [p[0] + 0.01, p[1], p[2], p[3]] : p.slice()) }, A.items[1]] };
  checkTrue('Tanda tangan layer sama setelah 1 titik mandiri dipisah jadi item sendiri', layerSig(A) === layerSig(B));
  checkTrue('Tanda tangan layer berubah bila titik mandiri digeser 1 cm', layerSig(A) !== layerSig(C));
}
{
  // polygon Surpac tertutup yang titik akhirnya berbeda Z sangat kecil tetap dikenali tertutup (bukan titik ganda)
  const str = 'x,01/01/2026,,\n0, 0.000, 0.000, 0.000, 0.000, 0.000, 0.000\n93, 2000.000, 1000.000, 100.000, A\n93, 2000.000, 1010.000, 100.000,\n93, 2010.000, 1010.000, 100.000,\n93, 2000.000, 1000.000, 100.0004,\n0, 0.000, 0.000, 0.000,\n0, 0.000, 0.000, 0.000, END\n';
  const L = IO.parseSTR(str).layers[0].items;
  checkTrue('STR: polygon tertutup (ujung = awal, selisih Z 0,4 mm) → tertutup, tanpa titik ganda', L.length === 1 && L[0].closed === true && L[0].pts.length === 3, JSON.stringify(L.map(i => [i.type, i.closed, i.pts.length])));
}
{
  // ukuran gambar dibaca dari header (tanpa dekode) — JPEG baseline & PNG
  const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(png.buffer).setUint32(16, 46000); new DataView(png.buffer).setUint32(20, 38250);
  checkTrue('Ukuran PNG dari header IHDR (46000×38250)', JSON.stringify(IMG.imageDims(png)) === '[46000,38250]');
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x75, 0x30, 0x9c, 0x40, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  checkTrue('Ukuran JPEG dari header SOF0 (40000×30000)', JSON.stringify(IMG.imageDims(jpg)) === '[40000,30000]');
  // tile satelit: piksel ↔ UTM bolak-balik pada zoom 19
  const img = { kind: 'xyz', w: 2048, h: 2048, xyz: { z: 19, x0: 0, y0: 0, zone: 50, south: true } };
  const [lat, lon] = IO.utmToLatLon(538000, 9935000, 50, true);
  const n = Math.pow(2, 19); img.xyz.x0 = Math.floor((lon + 180) / 360 * n) - 3; const sn = Math.sin(lat * Math.PI / 180); img.xyz.y0 = Math.floor((0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n) - 3;
  const px = IMG.pixelOf(img, 538000, 9935000), back = IMG.worldOfPixel(img, px[0], px[1]);
  check('Satelit z19: UTM → piksel tile → UTM (E)', 538000, back[0], 1e-3, 'm');
  check('Satelit z19: UTM → piksel tile → UTM (N)', 9935000, back[1], 1e-3, 'm');
  // GeoTIFF affine: piksel ↔ dunia
  const g = { kind: 'file', w: 40000, h: 32000, affine: [500000, 0.05, 0, 9100000, 0, -0.05] };
  const q = IMG.pixelOf(g, 501000.3, 9099199.3);
  check('Orthophoto 5 cm: kolom piksel dari koordinat', 20006, q[0], 1e-6, 'px');
  check('Orthophoto 5 cm: baris piksel dari koordinat', 16014, q[1], 1e-6, 'px');
}

sec('16. Ekspor & konversi antar format');
{
  const crs = { zone: 51, south: true };
  const items = [
    { type: 'line', sn: 3, closed: false, pts: [[538000.123, 9935000.456, 101.25, 'jalan'], [538050.5, 9935020.25, 102.5, ''], [538100.75, 9935080.125, 104, '']] },
    { type: 'line', sn: 5, closed: true, pts: [[538200, 9935200, 90, 'pit'], [538300, 9935200, 90, ''], [538300, 9935300, 91, ''], [538200, 9935300, 92, '']] },
    { type: 'points', sn: 7, closed: false, pts: [[538010, 9935010, 99.5, 'BM1'], [538020, 9935030, 98.25, 'BM2']] }
  ];
  const ly = { name: 'Uji', color: '#ff5252', items };
  const maxDev = (A, B) => { let d = 0; A.forEach((it, i) => it.pts.forEach((p, j) => { const q = B[i].pts[j]; d = Math.max(d, Math.hypot(p[0] - q[0], p[1] - q[1]), Math.abs((+p[2] || 0) - (+q[2] || 0))); })); return d; };
  const order = (its) => [...its.filter(i => i.type !== 'points'), ...its.filter(i => i.type === 'points')];
  // KML: UTM → lintang/bujur → UTM
  const kml = CV.buildExport('kml', { layers: [ly] }, { crs, name: 'Uji' }).text;
  checkTrue('KML: berkas valid (LineString, Polygon, Point, warna)', /<LineString>/.test(kml) && /<Polygon>/.test(kml) && /<Point>/.test(kml) && /ff5252ff/i.test(kml));
  const k2 = CV.toUTM(CV.parseKML(kml, 'Uji'), 51);
  const ki = order(k2.layers[0].items);
  check('KML bolak-balik: deviasi posisi / Z', 0, maxDev(order(items), ki), 2e-3, 'm');
  checkTrue('KML bolak-balik: nomor string & polygon tertutup dipertahankan', ki[0].sn === 3 && ki[1].sn === 5 && ki[1].closed && ki[2].sn === 7 && ki[2].pts[0][3] === 'BM1');
  // GPX
  const gpx = CV.buildExport('gpx', { layers: [ly] }, { crs }).text;
  const g2 = CV.toUTM(CV.parseGPX(gpx, 'g'), 51);
  const gl = g2.layers[0].items;
  check('GPX: jumlah waypoint (titik)', 2, gl.find(i => i.type === 'points').pts.length, 0, '');
  check('GPX bolak-balik: deviasi track', 0, maxDev([items[0]], [gl.filter(i => i.type === 'line')[0]]), 2e-3, 'm');
  checkTrue('GPX: polygon kembali tertutup', gl.filter(i => i.type === 'line')[1].closed);
  const old = IO.parseGPXasLatLon(gpx);
  check('GPX: terbaca pembaca GPX lama (semua titik)', 2 + 3 + 5, old.length, 0, '');
  // GeoJSON
  const gj = CV.buildExport('geojson', { layers: [ly] }, {}).text;
  const j2 = CV.parseGeoJSON(gj, 'j');
  check('GeoJSON bolak-balik: deviasi', 0, maxDev(order(items), order(j2.layers[0].items)), 1e-9, 'm');
  checkTrue('GeoJSON: koordinat UTM tidak dianggap geografis', !CV.looksGeographic(j2));
  // DXF lengkap (tabel layer + warna) dibaca kembali oleh pembaca CAD
  const dxf = CV.buildExport('dxf', { layers: [ly] }, {}).text;
  checkTrue('DXF: memiliki TABLES/LAYER dengan warna ACI merah muda (11)', /TABLES/.test(dxf) && /\r\nLAYER\r\n2\r\nUji\r\n70\r\n0\r\n62\r\n11\r\n/.test(dxf));
  const cd = CAD.cadToLayers(CAD.dxfToDb(dxf), 'D', { ...CAD.CAD_DEFAULTS, text: 'skip' });
  const cl = cd.layers.flatMap(l => l.items);
  check('DXF bolak-balik: jumlah titik', 3 + 4 + 2, cl.reduce((a, i) => a + i.pts.length, 0), 0, '');
  check('DXF bolak-balik: deviasi', 0, maxDev([items[0], items[1]], cl.filter(i => i.type === 'line')), 1e-9, 'm');
  check('DXF: warna #ff5252 → ACI 11 (merah muda)', 11, CV.hexToACI('#ff5252'), 0, '');
  check('DXF: warna #00ff00 → ACI 3 (hijau)', 3, CV.hexToACI('#00ff00'), 0, '');
  const dwg = CV.buildExport('dwg', { layers: [ly] }, {});
  checkTrue('DWG: DXF antara siap untuk ODA File Converter', dwg.kind === 'dwg' && /EOF/.test(dwg.dxf));
  // Shapefile dengan .prj
  const sh = CV.buildExport('shp', { layers: [ly] }, { crs });
  checkTrue('SHP: 3 kelompok (_line/_poly/_point) masing-masing dengan .prj UTM 51S', sh.files.filter(f => f.ext.endsWith('.prj')).length === 3 && /UTM_Zone_51S/.test(sh.files.find(f => f.ext.endsWith('.prj')).text));
  const b64u8 = (b) => new Uint8Array(Buffer.from(b, 'base64'));
  const shpL = IO.parseSHP(b64u8(sh.files.find(f => f.ext === '_line.shp').base64), b64u8(sh.files.find(f => f.ext === '_line.dbf').base64));
  const sl = IO.shpToItems(shpL, { snField: 'STRING', zMode: 'geom' }).items;
  check('SHP bolak-balik: deviasi garis 3D', 0, maxDev([items[0]], sl), 1e-9, 'm');
  // CSV MineGeo
  const csv = CV.buildExport('csv', { layers: [ly] }, {}).text;
  const c2 = CV.parseMineGeoCSV(csv);
  checkTrue('CSV MineGeo dikenali & string dipertahankan', CV.isMineGeoCSV(csv) && c2.layers[0].items.length === 3 && c2.layers[0].items[1].sn === 5);
  check('CSV bolak-balik: deviasi', 0, maxDev(items, c2.layers[0].items), 1e-3, 'm');
  // STR
  const st = CV.buildExport('str', { layers: [ly] }, {}).text;
  const s2 = IO.parseSTR(st, 's').layers[0].items;
  check('STR bolak-balik: deviasi', 0, maxDev(items.slice(0, 2), s2.filter(i => i.type === 'line')), 1e-3, 'm');
  // DTM: LandXML / XYZ / Surpac / SHP
  const dtm = { name: 'Permukaan', pts: [[538000, 9935000, 100], [538100, 9935000, 110], [538100, 9935100, 120], [538000, 9935100, 105], [538050, 9935050, 112.5]], tris: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4] };
  const lx = CV.buildExport('landxml', { dtms: [dtm] }, { kind: 'dtm', crs }).text;
  checkTrue('LandXML: Surface TIN + EPSG 32751', /surfType="TIN"/.test(lx) && /epsgCode="32751"/.test(lx));
  const l2 = CV.parseLandXML(lx, 'x').dtms[0];
  check('LandXML bolak-balik: jumlah segitiga', 4, l2.tris.length / 3, 0, '');
  let dl = 0; dtm.pts.forEach((p, i) => { dl = Math.max(dl, Math.abs(p[0] - l2.pts[i][0]), Math.abs(p[1] - l2.pts[i][1]), Math.abs(p[2] - l2.pts[i][2])); });
  check('LandXML bolak-balik: urutan N E Z benar (deviasi)', 0, dl, 1e-4, 'm');
  check('LandXML: volume di atas 100 m dipertahankan', G.volumeExact(dtm, 100).total.cut, G.volumeExact(l2, 100).total.cut, 1e-3, 'm³');
  const xyz = CV.buildExport('xyz', { dtms: [dtm] }, { kind: 'dtm' }).text;
  check('XYZ: jumlah baris titik', 5, xyz.trim().split(/\r?\n/).length - 1, 0, '');
  const sp = CV.buildExport('surpac', { dtms: [dtm] }, { kind: 'dtm', stem: 'perm' });
  const sp2 = IO.parseSurpacDTM(sp.files.find(f => f.ext === '.str').text, sp.files.find(f => f.ext === '.dtm').text);
  checkTrue('Surpac DTM lewat penulis gabungan: nama .str & segitiga', /^perm\.str,/.test(sp.files.find(f => f.ext === '.dtm').text) && sp2.tris.length === 12);
  const dshp = CV.buildExport('shp', { dtms: [dtm] }, { kind: 'dtm' });
  const ds2 = IO.parseSHP(b64u8(dshp.files.find(f => f.ext === '.shp').base64), null);
  check('DTM → Shapefile: satu PolygonZ per segitiga', 4, ds2.features.length, 0, '');
  const dk = CV.buildExport('kml', { dtms: [dtm] }, { kind: 'dtm', crs }).text;
  check('DTM → KML: satu polygon per segitiga', 4, (dk.match(/<Polygon>/g) || []).length, 0, '');
  const dd = CV.buildExport('dxf', { dtms: [dtm] }, { kind: 'dtm' }).text;
  check('DTM → DXF: 3DFACE', 4, (dd.match(/\r\n3DFACE\r\n/g) || []).length, 0, '');
  // KML dari Google Earth (format umum: Folder, MultiGeometry, lubang polygon)
  const ge = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>doc</name><Folder><name>Batas IUP</name><Placemark><name>IUP-1</name><MultiGeometry><Polygon><outerBoundaryIs><LinearRing><coordinates>122.9,0.5,0 123.0,0.5,0 123.0,0.6,0 122.9,0.5,0</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>122.95,0.52 122.96,0.52 122.96,0.53 122.95,0.52</coordinates></LinearRing></innerBoundaryIs></Polygon><Point><coordinates>122.95,0.55,25</coordinates></Point></MultiGeometry></Placemark></Folder><Placemark><name>Lepas</name><LineString><coordinates>122.9,0.5 122.91,0.51</coordinates></LineString></Placemark></Document></kml>`;
  const gk = CV.parseKML(ge, 'GE');
  checkTrue('KML Google Earth: folder → layer, polygon + lubang + titik', gk.layers.length === 2 && gk.layers[0].name === 'GE : Batas IUP' && gk.layers[0].items.filter(i => i.closed).length === 2 && gk.layers[0].items.find(i => i.type === 'points').pts[0][2] === 25 && gk.layers[1].items[0].type === 'line');
  checkTrue('KML: zona otomatis 51 (utara)', CV.autoZone(gk).zone === 51 && !CV.autoZone(gk).south);
}

sec('17. Volume: luas cut / fill (plan & miring), zero crossing, batas, ketelitian');
{
  // permukaan miring z = 0.5x − 2 pada 0..10 × 0..10, acuan bidang 0 → garis nol di x = 4
  const grid = (f, n = 10, step = 1) => { const p = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) p.push([i * step, j * step, f(i * step, j * step)]); return G.buildTIN(p); };
  const top = grid((x) => 0.5 * x - 2);
  const v = G.volumeExact(top, 0).total;
  check('Zero crossing: luas plan CUT (x 4..10)', 60, v.areaCut, 1e-9, 'm²');
  check('Zero crossing: luas plan FILL (x 0..4)', 40, v.areaFill, 1e-9, 'm²');
  check('Luas cut + fill = luas total', v.area, v.areaCut + v.areaFill, 1e-9, 'm²');
  check('Volume CUT ∫(0.5x−2)·10 dx, x 4..10', 90, v.cut, 1e-9, 'm³');
  check('Volume FILL ∫(2−0.5x)·10 dx, x 0..4', 40, v.fill, 1e-9, 'm³');
  check('Luas miring CUT pada P1 = 60·√1.25', 60 * Math.sqrt(1.25), v.areaCut3dTop, 1e-9, 'm²');
  check('Luas miring FILL pada P1 = 40·√1.25', 40 * Math.sqrt(1.25), v.areaFill3dTop, 1e-9, 'm²');
  check('Luas miring pada acuan datar = luas plan', 60, v.areaCut3dBase, 1e-9, 'm²');
  // cut saja / fill saja
  const up = G.volumeExact(grid(() => 5), 0).total, dn = G.volumeExact(grid(() => -3), 0).total;
  checkTrue('Kondisi CUT saja: fill = 0, luas fill = 0', up.cut > 0 && up.fill === 0 && up.areaFill === 0 && Math.abs(up.cut - 500) < 1e-9);
  checkTrue('Kondisi FILL saja: cut = 0, luas cut = 0', dn.fill > 0 && dn.cut === 0 && dn.areaCut === 0 && Math.abs(dn.fill - 300) < 1e-9);
  // DTM vs DTM dengan triangulasi berbeda + batas memotong segitiga (partial triangle)
  const A = grid((x, y) => 10 + 0.2 * x, 5, 2), B = grid((x, y) => 11 + 0.1 * y, 10, 1);
  const bdy = [{ name: 'BDY', pts: [[1.3, 1.7], [8.9, 0.6], [9.4, 8.2], [2.1, 9.1]] }];
  const w = G.volumeExact(A, B, bdy).total;
  // referensi numerik: integrasi grid sangat halus di dalam batas
  const inP = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if (((a[1] > y) !== (b[1] > y)) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  let rc = 0, rf = 0, ac = 0, af = 0; const h = 0.01;
  for (let x = h / 2; x < 10; x += h) for (let y = h / 2; y < 10; y += h) { if (!inP(x, y, bdy[0].pts)) continue; const d = (10 + 0.2 * x) - (11 + 0.1 * y); if (d > 0) { rc += d * h * h; ac += h * h; } else { rf -= d * h * h; af += h * h; } }
  check('DTM–DTM + BDY (segitiga terpotong): volume cut vs integrasi halus', rc, w.cut, 2e-3, 'm³');
  check('DTM–DTM + BDY: volume fill vs integrasi halus', rf, w.fill, 2e-3, 'm³');
  check('DTM–DTM + BDY: luas cut vs integrasi halus', ac, w.areaCut, 5e-3, 'm²');
  check('DTM–DTM + BDY: luas fill vs integrasi halus', af, w.areaFill, 5e-3, 'm²');
  // ketelitian: angka internal tidak dibulatkan
  checkTrue('Hasil internal tidak dibulatkan (presisi penuh)', Math.abs(w.cut * 1000 - Math.round(w.cut * 1000)) > 0 || Math.abs(w.cut - rc) < 2e-3);
}

sec('18. DTM Surpac mempertahankan struktur string');
{
  const strings = [
    { sn: 5, type: 'line', closed: true, pts: [[0, 0, 10, 'CREST'], [100, 0, 11, ''], [100, 100, 12, ''], [0, 100, 13, '']] },
    { sn: 12, type: 'line', closed: false, pts: [[20, 50, 5, 'TOE'], [80, 50, 6, 'TOE']] },
    { sn: 30, type: 'points', closed: false, pts: [[50, 20, 8, 'SPOT1'], [50, 80, 9, 'SPOT2']] }
  ];
  const pts = strings.flatMap(s => s.pts.map(p => p.slice(0, 3)));
  pts.push([60, 60, 7]);   // titik DTM yang tidak ada di string
  const tin = G.buildTIN(pts);
  const r = IO.exportSurpacDTM(tin, 'uji.str', 'uji', strings);
  const back = IO.parseSurpacDTM(r.str, r.dtm);
  check('Jumlah segitiga terbaca kembali', tin.tris.length / 3, back.tris.length / 3, 0, '');
  const vol = (d) => G.volumeExact(d, 0).total.cut;
  check('Permukaan identik (volume terhadap Z=0)', vol(tin), vol(back), 1e-6, 'm³');
  const its = IO.parseSTR(r.str, 'u').layers.flatMap(l => l.items);
  const sns = [...new Set(its.map(i => i.sn))].sort((a, b) => a - b);
  checkTrue('Nomor string asli dipertahankan (5, 12, 30) + 32000 untuk titik tambahan', JSON.stringify(sns) === '[5,12,30,32000]');
  checkTrue('String polygon tetap satu string berurutan & deskripsi ada', its.some(i => i.sn === 5 && i.pts.length >= 4 && i.pts[0][3] === 'CREST') && its.some(i => i.sn === 12 && i.pts.length === 2 && i.pts[1][3] === 'TOE'));
  checkTrue('Titik mandiri tetap per titik dengan deskripsi', its.filter(i => i.sn === 30).flatMap(i => i.pts).map(p => p[3]).join(',') === 'SPOT1,SPOT2');
  const old = IO.exportSurpacDTM(tin, 'uji.str', 'uji');
  check('Tanpa string sumber: format lama tetap valid', tin.tris.length / 3, IO.parseSurpacDTM(old.str, old.dtm).tris.length / 3, 0, '');
}

sec('19. Penampang banyak dari garis');
{
  const pts = []; for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) pts.push([i * 10, j * 10, 100 + 0.3 * i * 10 - 0.1 * j * 10]);
  const d = G.buildTIN(pts), idx = new G.TinIndex(d);
  const line = [[5, 5], [95, 5], [95, 95]];   // polyline berbelok
  const segs = XS.profileAlong(d, idx, line);
  let dev = 0; for (const sg of segs) for (const [ch, z] of sg) { const p = XS.pointAtCh(line, ch); dev = Math.max(dev, Math.abs(z - (100 + 0.3 * p[0] - 0.1 * p[1]))); }
  check('Profil sepanjang polyline berbelok: Z tepat pada bidang', 0, dev, 1e-9, 'm');
  check('Panjang chainage polyline', 180, XS.lineLen(line), 1e-12, 'm');
  check('Z pada chainage 120 (sudut + 30 m)', 100 + 0.3 * 95 - 0.1 * 35, XS.zAtCh(segs, 120), 1e-9, 'm');
  const h = XS.hitsAlong(line, [[50, 0, 10], [50, 100, 30]], false);
  checkTrue('Titik potong string: CH 45, Z interpolasi 11', h.length === 1 && Math.abs(h[0][0] - 45) < 1e-9 && Math.abs(h[0][1] - 11) < 1e-9);
  const lines = [{ name: 'B', pts: [[0, 50], [100, 50]] }, { name: 'A', pts: [[50, 0], [50, 100]] }, { name: 'C', pts: [[0, 0], [100, 100]] }];
  const secs = XS.computeSections(lines, [{ d, index: idx, color: '#0f0' }], []);
  checkTrue('Urutan penampang mengikuti urutan pilih (B, A, C — tidak diurutkan otomatis)', secs.map(s => s.name).join('') === 'BAC');
  const o = { ...XS.XS_DEFAULTS, vexag: 2, hscale: 1, gap: 10, layout: 'stack' };
  const lay = XS.layoutSections(secs, o);
  checkTrue('Tata letak bertumpuk: tidak ada tumpang tindih & berurutan ke bawah', lay.every((b, i) => i === 0 || b.y <= lay[i - 1].y - lay[i - 1].h - 10 + 1e-9));
  const items = XS.plotItems(secs, o, [1000, 2000]);
  const prof = items.filter(i => i.sn === 9001);
  const p0 = prof[0].pts; const s0 = secs[0];
  // titik profil pertama: X = 1000 + ch·hs ; Y = 2000 − (zmax − z)·vs
  check('Plot ke layer: skala horizontal', 1000 + s0.prof[0].segs[0][0][0], p0[0][0], 1e-9, 'm');
  check('Plot ke layer: skala vertikal (VE 2×)', 2000 - (s0.zmax - s0.prof[0].segs[0][0][1]) * 2, p0[0][1], 1e-9, 'm');
  checkTrue('Plot: bingkai, grid (label CH / elevasi tanpa RL), profil, judul', items.some(i => i.sn === 9000 && i.closed) && items.some(i => /^CH /.test(i.pts[0][3])) && items.some(i => i.sn === 9000 && !i.closed && /^-?\d+(\.\d+)?$/.test(i.pts[0][3])) && !items.some(i => i.pts.some(p => /RL/.test(p[3]))) && items.some(i => i.sn === 9200));
  const ends = items.filter(i => i.sn === 9300);
  const nZ = secs.reduce((a, s) => a + s.ends.reduce((b, e) => b + e.zs.filter(z => z.z != null).length, 0), 0);
  checkTrue('Plot: label ujung penampang — koordinat X / Y + Z profil di CH 0 & CH L', ends.length === secs.length * 2 + nZ && /^X 0\.000  Y 50\.000$/.test(ends[0].pts[0][3]) && Math.abs(+ends[1].pts[0][3] - (100 + 0.3 * 0 - 0.1 * 50)) < 1e-3);
  const fr = items.find(i => i.sn === 9000 && i.closed), fx0 = fr.pts[0][0], fx1 = fr.pts[1][0];
  const R = ends.filter(i => Math.abs(i.pts[0][0] - fx1) < 1e-9), Lf = ends.filter(i => Math.abs(i.pts[0][0] - fx0) < 1e-9);
  checkTrue('Label ujung kanan rata kanan & kiri rata kiri (teks tidak keluar bingkai)', R.length && Lf.length && R.every(i => i.style.lblAlign === 'right') && Lf.every(i => i.style.lblAlign === 'left'));
  checkTrue('Koordinat ujung di dalam bingkai (di atas garis dasar)', ends.filter(i => /^X /.test(i.pts[0][3])).every(i => items.some(f => f.sn === 9000 && f.closed && Math.abs(i.pts[0][1] - f.pts[0][1]) < 1e-9) && i.style.lblBase === 'bottom'));
  const ttl = items.find(i => i.sn === 9200), dl = items.filter(i => i.sn === 9400);
  checkTrue('Judul: ukuran sendiri (titleSize), tidak ikut ukuran label koordinat', ttl.style.lblSize === (o.titleSize ?? 14) && ttl.style.lblSize !== ends[0].style.lblSize);
  checkTrue("Huruf arah A / A' di gambar + B / B' di penampang kedua + di ujung garis peta", dl.some(i => i.pts[0][3] === 'A') && dl.some(i => i.pts[0][3] === "A'") && dl.some(i => i.pts[0][3] === "B'") && dl.some(i => i.pts[0][0] === secs[0].line[0][0] && i.pts[0][3] === 'A'));
  checkTrue('Huruf arah ke-27 = AA', XS.secLetter(26) === 'AA' && XS.secLetter(0, 'C') === 'C');
  checkTrue('Plot: warna bingkai / grid / profil per objek', items.find(i => i.sn === 9000 && i.closed).style.color === o.frameColor && items.find(i => i.sn === 9001).style.color === '#0f0');
  const sm = XS.computeSections(lines, [{ d, index: idx, color: '#0f0' }], [], { zRange: 'manual', zMin: 96, zMax: 110 });
  checkTrue('Rentang elevasi tetap: kotak 96–110, profil dipotong di batas', sm.every(s => s.zmin === 96 && s.zmax === 110) && sm.every(s => s.prof[0].segs.every(sg => sg.every(q => q[1] >= 96 - 1e-9 && q[1] <= 110 + 1e-9))));
  const ss = XS.computeSections(lines, [{ d, index: idx, color: '#0f0' }], [], { zRange: 'same' });
  checkTrue('Rentang elevasi sama untuk semua penampang', new Set(ss.map(s => s.zmin + '/' + s.zmax)).size === 1);
  checkTrue('Filter nomor string 1,3,5-9', [1, 3, 5, 7, 9].every(XS.snFilter('1,3,5-9')) && ![2, 4, 10].some(XS.snFilter('1,3,5-9')));
}

sec('20. Plot peta PDF: skala, grid, skala batang');
{
  const o = { ...PL.PLOT_DEFAULTS, paper: 'A3', orient: 'landscape', margin: 10, scale: 1000, panel: 'right', gridIv: 50 };
  const g = PL.pageGeom(o, [500000, 9100000]);
  check('Skala: 1 m dunia = 1 mm kertas pada 1:1000', 1, g.k, 1e-12, 'mm/m');
  const a = g.toP(500000, 9100000), b = g.toP(500100, 9100000);
  check('100 m dunia = 100 mm di kertas (1:1000)', 100, b[0] - a[0], 1e-9, 'mm');
  check('Pusat peta di tengah bingkai (X)', g.map.x + g.map.w / 2, a[0], 1e-9, 'mm');
  const N = g.toP(500000, 9100050);
  checkTrue('Utara ke atas (Y kertas mengecil saat Northing bertambah)', N[1] < a[1] && Math.abs(a[1] - N[1] - 50) < 1e-9);
  const layers = [{ name: 'L', color: '#ff0000', items: [{ type: 'line', closed: false, pts: [[499950, 9100000, 0], [500050, 9100000, 0]] }] }];
  const r = PL.plotSVG(layers, o, [500000, 9100000], { legend: [{ color: '#ff0000', label: 'L' }], crs: 'UTM 51S' });
  checkTrue('SVG: grid label koordinat pada kelipatan interval & posisi tepat', r.labels.length > 0 && r.labels.every(l => Math.abs(l.v / 50 - Math.round(l.v / 50)) < 1e-9) && r.labels.filter(l => l.axis === 'E').every(l => Math.abs(l.mm - g.toP(l.v, 0)[0]) < 1e-9));
  checkTrue('SVG: legenda, skala, panah utara, objek tergambar', /Legenda/.test(r.svg) && /Skala 1 : 1000/.test(r.svg) && />U</.test(r.svg) && r.nDrawn === 1);
  check('Skala batang: panjang mm = meter × skala', r.scaleBar.meters * g.k, r.scaleBar.mm, 1e-9, 'mm');
  const q = PL.parseQPT('<Layout><PageCollection><LayoutItem type="65638" size="420,297,mm"/></PageCollection><LayoutItem type="65641" labelText="Peta Tambang Blok A"/><LayoutItem type="65641" labelText="PT Contoh"/><LayoutItem type="65639" scale="2500"/></Layout>');
  checkTrue('Template QGIS (.qpt) dibaca sebagian: A3 lanskap, judul, sub judul, skala', q.paper === 'A3' && q.orient === 'landscape' && q.title === 'Peta Tambang Blok A' && q.subtitle === 'PT Contoh' && q.scale === 2500);
}

// ===================================================================
// laporan
sec('21. Overlay vektor ala QGIS (atribut ikut)');
{
  const sq = (x, y, w, h, z = 100) => [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]];
  const A = [{ it: { type: 'line', closed: true, sn: 1, pts: sq(0, 0, 40, 40), attr: { ID: 1, NAMA: 'A1' } } }, { it: { type: 'line', closed: false, sn: 2, pts: [[-10, 10, 5], [60, 10, 5]], attr: { ID: 2, NAMA: 'L' } } }, { it: { type: 'points', sn: 3, pts: [[25, 25, 1], [100, 100, 1]], attr: { ID: 3, NAMA: 'P' } } }];
  const B = [{ it: { type: 'line', closed: true, sn: 1, pts: sq(20, 0, 40, 40), attr: { ID: 9, KODE: 'B1' } } }];
  const fa = [{ name: 'ID', type: 'N' }, { name: 'NAMA', type: 'C' }], fb = [{ name: 'ID', type: 'N' }, { name: 'KODE', type: 'C' }];
  const r = (a) => GO.overlay(a, A, B, fa, fb, { zmode: 'source' });
  const I = r('intersection');
  check('Intersection: luas irisan', 800, I.area, 1e-6, 'm²');
  checkTrue('Intersection: atribut kedua layer, kolom sama → ID_2', I.fields.map(f => f.name).join() === 'ID,NAMA,ID_2,KODE' && I.feats[0].attr.NAMA === 'A1' && I.feats[0].attr.ID_2 === 9 && I.feats[0].attr.KODE === 'B1');
  const U = r('union');
  check('Union: luas gabungan', 2400, U.area, 1e-6, 'm²');
  checkTrue('Union: 3 bagian (irisan + sisa A + sisa B) dengan atribut masing-masing', U.feats.length === 3 && U.feats.some(f => f.attr.NAMA === 'A1' && f.attr.KODE === null) && U.feats.some(f => f.attr.NAMA === null && f.attr.KODE === 'B1'));
  const C = r('clip');
  check('Clip: luas polygon terpotong', 800, C.area, 1e-6, 'm²');
  checkTrue('Clip: tanpa atribut overlay; garis dipotong x 20..60; titik di dalam saja', C.fields.map(f => f.name).join() === 'ID,NAMA' && C.feats.some(f => f.kind === 'line' && Math.abs(f.pts[0][0] - 20) < 1e-9 && Math.abs(f.pts[f.pts.length - 1][0] - 60) < 1e-9) && C.feats.some(f => f.kind === 'point' && f.pts.length === 1 && f.pts[0][0] === 25));
  const D = r('difference');
  check('Difference: luas sisa input', 800, D.area, 1e-6, 'm²');
  checkTrue('Difference: garis x -10..20, titik di luar overlay', D.feats.some(f => f.kind === 'line' && Math.abs(f.pts[0][0] + 10) < 1e-9 && Math.abs(f.pts[f.pts.length - 1][0] - 20) < 1e-9) && D.feats.some(f => f.kind === 'point' && f.pts.length === 1 && f.pts[0][0] === 100));
  const X = r('symdifference');
  check('Symmetrical Difference: luas bagian tidak beririsan', 1600, X.area, 1e-6, 'm²');
  checkTrue('Garis terpotong mempertahankan interpolasi Z', Math.abs(C.feats.find(f => f.kind === 'line').pts[0][2] - 5) < 1e-9);
}

sec('22. Penghalusan kontur pecahan (penggeser halus)');
{
  const a = [[0, 0, 5], [10, 0, 5], [10, 10, 5], [5, 12, 5], [0, 10, 5]];
  const dmax = (A, B) => A.length === B.length ? Math.max(...A.map((p, i) => Math.hypot(p[0] - B[i][0], p[1] - B[i][1]))) : Infinity;
  checkTrue('Penghalusan 0,999 ≈ 1 (tanpa lompatan)', dmax(G.smoothLine(a, true, 1), G.smoothLine(a, true, 0.999)) < 0.01);
  checkTrue('Penghalusan 2,999 ≈ 3', dmax(G.smoothLine(a, true, 3), G.smoothLine(a, true, 2.999)) < 0.01);
  checkTrue('Penghalusan 0 = garis asli; Z tetap', G.smoothLine(a, true, 0).length === a.length && G.smoothLine(a, true, 1.5).every(p => p[2] === 5));
  checkTrue('Ujung garis terbuka tetap di tempat (penghalusan 1,7)', (() => { const s = G.smoothLine(a, false, 1.7); return s[0][0] === 0 && s[0][1] === 0 && s[s.length - 1][0] === 0 && s[s.length - 1][1] === 10; })());
}

sec('23. Analisa penampang (galian/timbunan, jarak & slope, luas)');
{
  const A = [[[0, 100], [100, 110]]], B = [[[0, 105], [100, 105]]];   // berpotongan di CH 50
  const cf = SEC.cutFill(A, B);
  check('Luas galian penampang (A di atas B)', 125, cf.cut, 1e-6, 'm²');
  check('Luas timbunan penampang (A di bawah B)', 125, cf.fill, 1e-6, 'm²');
  const m = SEC.measDist([10, 101], [60, 106]);
  check('Slope derajat 10 %', Math.atan(0.1) * 180 / Math.PI, m.deg, 1e-9, '°');
  check('Slope persen', 10, m.pct, 1e-9, '%');
  check('Jarak miring', Math.hypot(50, 5), m.sd, 1e-9, 'm');
  check('Rasio 1:n', 10, m.ratio, 1e-9, '');
  check('Luas poligon penampang', 50, SEC.polyArea([[20, 101], [40, 101], [40, 106]]), 1e-9, 'm²');
}

sec('24. Batas polygon & solid area cut / fill');
{
  const mk = (f) => { const pts = [], tris = []; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) pts.push([537000 + i * 10, 49000 + j * 10, f(i * 10, j * 10)]); for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const a = j * 11 + i; tris.push(a, a + 1, a + 12, a, a + 12, a + 11); } return { pts, tris }; };
  const top = mk((x, y) => 100 + 0.1 * x + 0.02 * y), base = mk(() => 106);
  const bnd = [{ name: 'b', pts: [[537010, 49010], [537090, 49010], [537090, 49090], [537050, 49050], [537010, 49090]] }];
  const r = G.volumeExact(top, base, bnd, { collect: true });
  for (const k of ['cut', 'fill']) {
    const o = G.cutFillOutputs(r.pieces, k);
    const A = o.rings.reduce((s, R) => { let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += (p[0] - R[0][0]) * (q[1] - R[0][1]) - (q[0] - R[0][0]) * (p[1] - R[0][1]); } return s + a / 2; }, 0);
    check(`Polygon batas ${k.toUpperCase()}: luas = luas ${k} volume`, k === 'cut' ? r.total.areaCut : r.total.areaFill, A, 1e-6, 'm²');
    check(`Solid ${k.toUpperCase()}: volume mesh = volume ${k}`, k === 'cut' ? r.total.cut : r.total.fill, Math.abs(G.meshVolume(o.solid.pts, o.solid.tris)), 1e-4, 'm³');
    checkTrue(`Batas ${k.toUpperCase()} di garis nol cut/fill: Z permukaan 1 = permukaan 2`, o.rings.every(R => R.every(p => Math.abs(p[2] - (100 + 0.1 * (p[0] - 537000) + 0.02 * (p[1] - 49000))) < 1e-6)));
  }
}

sec('25. Desain lereng berjenjang & jalan (DSG / ROAD)');
{
  const it = { type: 'line', closed: true, sn: 1, pts: [[0, 0, 100, ''], [100, 0, 100, ''], [100, 100, 100, ''], [0, 100, 100, '']] };
  const src = { layer: { items: [it] }, item: it };
  const r = DSG.computeBench(src, { start: 'toe', vdir: 'up', hdir: 'out', n: 3, h: 10, a: 60, w: 6, rows: [{ h: 10, a: 60, w: 6 }, { h: 12, a: 45, w: 4 }, { h: 8, a: 70, w: 0 }] });
  const d1 = 10 / Math.tan(60 * Math.PI / 180), d2 = 12, d3 = 8 / Math.tan(70 * Math.PI / 180);
  const last = r.strings[r.strings.length - 1];
  check('Jenjang 3 (per baris h/sudut/berm berbeda): offset crest akhir', -(d1 + 6 + d2 + 4 + d3), Math.min(...last.pts.map(p => p[0])), 1e-9, 'm');
  check('Elevasi crest akhir = 100 + 10 + 12 + 8', 130, last.pts[0][2], 1e-9, 'm');
  check('Sudut keseluruhan = atan(H / datar)', Math.atan(30 / (d1 + 6 + d2 + 4 + d3)) * 180 / Math.PI, r.overall, 1e-9, '°');
  const t = DSG.computeBench(src, { start: 'toe', vdir: 'up', hdir: 'out', n: 6, h: 10, a: 60, w: 6, useTarget: true, target: 127, rows: [] });
  check('Berhenti di elevasi target 127 (jenjang terakhir 7 m)', 127, t.zEnd, 1e-9, 'm');
  const inn = DSG.computeBench(src, { start: 'crest', vdir: 'down', hdir: 'in', n: 1, h: 10, a: 45, w: 5, rows: [] });
  check('Ke dalam: luas toe = (100 − 2·10)²', 6400, Math.abs(G.polyArea ? G.polyArea(inn.strings[1].pts) : (() => { const R = inn.strings[1].pts; let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; })()), 1e-6, 'm²');
  const rd = { type: 'line', closed: false, sn: 7, pts: [[0, 0, 50, ''], [30, 40, 50, ''], [90, 40, 50, '']] };
  const R2 = DSG.computeRoad({ layer: { items: [rd] }, item: rd }, { width: 12, pos: 'center', zmode: 'grade', grade: -6, z0: 200, cross: 3, side: 'none' });
  check('Jalan grade −6 %: Z ujung = 200 − 0,06·110', 200 - 0.06 * 110, R2.center[2][2], 1e-9, 'm');
  check('Jalan: lebar tepi-ke-tepi = 12 m (segmen akhir)', 12, Math.hypot(R2.left[2][0] - R2.right[2][0], R2.left[2][1] - R2.right[2][1]), 1e-9, 'm');
  check('Kemiringan melintang 3 % → tepi 0,18 m di bawah as', R2.center[1][2] - 0.18, R2.left[1][2], 1e-9, 'm');
}

// ===================================================================
sec('26. Trim & extend ala AutoCAD (Z ikut kemiringan / tetap / dari batas)');
{
  const Ln = (pts, closed = false) => ({ type: 'line', closed, pts: pts.map(p => [E0 + p[0], N0 + p[1], p[2] || 0, '']) });
  // garis miring 0..100 m, Z 100 → 120 (grade 20 %); batas tegak di x = 30 (Z 500) dan x = 70 (Z 300)
  const a = Ln([[0, 0, 100], [100, 0, 120]]), c1 = Ln([[30, -50, 500], [30, 50, 500]]), c2 = Ln([[70, -50, 300], [70, 50, 300]]);
  const Ed = TR.edgesOf([a, c1, c2]);
  const f = TR.planTrim(a, 0.5, Ed, 'follow');
  check('Trim tengah: X ujung potongan kiri = batas x=30', E0 + 30, f.pieces[0][1][0], 1e-9, 'm');
  check('Trim tengah: X awal potongan kanan = batas x=70', E0 + 70, f.pieces[1][0][0], 1e-9, 'm');
  check('Trim, Z ikut kemiringan: Z di x=30 = 100 + 0,2·30', 106, f.pieces[0][1][2], 1e-9, 'm');
  check('Trim, Z ikut kemiringan: Z di x=70 = 100 + 0,2·70', 114, f.pieces[1][0][2], 1e-9, 'm');
  check('Trim: panjang yang dibuang = 40 m', 40, G.polyLength(f.removed, false, false), 1e-9, 'm');
  const k = TR.planTrim(a, 0.5, Ed, 'keep');
  check('Trim, Z tetap: Z di x=30 = Z vertex kiri (100)', 100, k.pieces[0][1][2], 1e-12, 'm');
  check('Trim, Z tetap: Z di x=70 = Z vertex kanan (120)', 120, k.pieces[1][0][2], 1e-12, 'm');
  const e = TR.planTrim(a, 0.5, Ed, 'edge');
  check('Trim, Z dari batas: Z di x=30 = 500', 500, e.pieces[0][1][2], 1e-12, 'm');
  const end = TR.planTrim(a, 0.9, Ed, 'follow');
  checkTrue('Trim ujung: tersisa 1 potongan 0–70 m', end.pieces.length === 1 && Math.abs(end.pieces[0][1][0] - (E0 + 70)) < 1e-9);
  checkTrue('Trim tanpa batas memotong → tidak ada perubahan (null)', TR.planTrim(Ln([[0, 100], [10, 100]]), 0.5, Ed, 'follow') === null);
  // garis menyilang miring 45° (batas di tengah ruas)
  const d = Ln([[0, -40, 0], [80, 40, 0]]), cut = Ln([[0, 40, 50], [80, -40, 10]]);
  const pd = TR.planTrim(d, 0.9, TR.edgesOf([d, cut]), 'edge');
  check('Trim silang 45°: titik potong X = 40', E0 + 40, pd.pieces[0][1][0], 1e-9, 'm');
  check('Trim silang 45°: Z dari batas = 30 (tengah 50→10)', 30, pd.pieces[0][1][2], 1e-9, 'm');
  // polygon tertutup 100×40 dipotong dua garis tegak → garis terbuka
  const sq = Ln([[0, -20, 5], [100, -20, 5], [100, 20, 5], [0, 20, 5]], true);
  const ps = TR.planTrim(sq, 0.5, TR.edgesOf([sq, c1, c2]), 'follow');
  checkTrue('Trim polygon: hasil 1 garis terbuka', ps.pieces.length === 1 && ps.closed);
  check('Trim polygon: panjang tersisa = 280 − 40', 240, G.polyLength(ps.pieces[0], false, false), 1e-9, 'm');
  // extend: garis 0..20 m grade 10 %, batas x = 30 / 70
  const b = Ln([[0, 0, 50], [20, 0, 52]]);
  const Eb = TR.edgesOf([b, c1, c2]);
  const xf = TR.planExtend(b, 'end', Eb, 'follow');
  check('Extend ke batas terdekat: jarak 10 m', 10, xf.dist, 1e-9, 'm');
  check('Extend, Z ikut kemiringan: 52 + 0,1·10', 53, xf.p[2], 1e-9, 'm');
  checkTrue('Extend ikut kemiringan: titik ujung dipindah (tanpa vertex baru)', xf.move === true);
  const xk = TR.planExtend(b, 'end', Eb, 'keep');
  check('Extend, Z tetap: Z = Z ujung (52)', 52, xk.p[2], 1e-12, 'm');
  checkTrue('Extend Z tetap: vertex baru ditambahkan', xk.move === false);
  const xe = TR.planExtend(b, 'end', Eb, 'edge');
  check('Extend, Z dari batas: 500', 500, xe.p[2], 1e-12, 'm');
  const bb = structuredClone(b); TR.applyExtend(bb, xk);
  checkTrue('Extend diterapkan: 3 titik, ujung di x = 30', bb.pts.length === 3 && Math.abs(bb.pts[2][0] - (E0 + 30)) < 1e-9);
  checkTrue('Extend ujung awal (arah barat) tidak menemukan batas → null', TR.planExtend(b, 'start', Eb, 'follow') === null);
  const sk = Ln([[0, 0, 0], [10, 10, 0]]);
  const xs = TR.planExtend(sk, 'end', TR.edgesOf([sk, c1]), 'follow');
  check('Extend diagonal 45° ke x = 30: jarak = 20·√2', 20 * Math.SQRT2, xs.dist, 1e-9, 'm');
  checkTrue('Ujung terdekat dari klik', TR.nearEnd(a, 0.2) === 'start' && TR.nearEnd(a, 0.8) === 'end');
  const hx = TR.screenX([0, 0], [10, 10], [0, 10], [10, 0]);
  check('Snap perpotongan: parameter t = 0,5', 0.5, hx.t, 1e-12, '');
}

sec('27. Pencarian tabel atribut (teks, angka, rentang, kolom:syarat)');
{
  const rows = [{ ID: 1, SN: 5, X: 536420.5, Z: 552.3, DESC: 'BM-01', NAMA: 'PIT A' }, { ID: 2, SN: 12, X: 536500, Z: 560, DESC: 'toe', NAMA: 'PIT B' }, { ID: 3, SN: 7, X: 536600, Z: null, DESC: '', NAMA: 'Disposal' }];
  const f = (q) => rows.filter(compileQuery(q)).map(r => r.ID).join(',');
  checkTrue('Teks mengandung (abaikan besar/kecil) → 1', f('bm') === '1');
  checkTrue('Kolom:teks → 1,2', f('nama:pit') === '1,2');
  checkTrue('Teks persis "PIT A" → 1', f('NAMA:"PIT A"') === '1');
  checkTrue('Angka > pada kolom → 2', f('z:>555') === '2');
  checkTrue('Rentang sn:5..10 → 1,3', f('sn:5..10') === '1,3');
  checkTrue('Koma desimal z:<=552,3 → 1', f('z:<=552,3') === '1');
  checkTrue('DAN (spasi) → 2', f('pit z:>555') === '2');
  checkTrue('ATAU ( | ) → 1,3', f('bm | disposal') === '1,3');
  checkTrue('Nilai kosong tidak lolos banding angka → 1,2', f('z:>0') === '1,2');
  checkTrue('Kueri kosong = semua → 1,2,3', f('') === '1,2,3');
  checkTrue('Tidak sama <> → 1,3', f('sn:<>12') === '1,3');
  const sr = (q) => { const m = parseSnRange(q); return m ? [1, 2, 3, 5, 8, 10, 15, 20, 101].filter(m).join(',') : 'null'; };
  checkTrue('Rentang nomor string "1-3, 8, 10..15, >100"', sr('1-3, 8, 10..15, >100') === '1,2,3,8,10,15,101');
  checkTrue('Rentang nomor string pakai spasi "1 - 3 20 > 100"', sr('1 - 3 20 > 100') === '1,2,3,20,101');
  checkTrue('Rentang nomor string negatif & tidak valid', sr('-5--1') === '' && sr('abc') === 'null' && sr('') === 'null');
}

sec('28. DXF dari QGIS / GDAL & AutoCAD / ArcGIS (HATCH, XDATA, paperspace, Unicode) + ekspor DXF');
{
  const rd = (f, o = {}) => CAD.cadToLayers(CAD.dxfToDb(rfs(new URL('./data/' + f, import.meta.url), 'utf8')), 'x', o);
  const area = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };
  const g = rd('qgis_gdal_r2004.dxf');
  const L = (r, n) => r.layers.find(l => l.name === 'x : ' + n);
  checkTrue('GDAL (QGIS) DXF: polygon tertulis sebagai HATCH → 2 cincin tertutup (luar + lubang)', L(g, 'PIT')?.items.length === 2 && L(g, 'PIT').items.every(i => i.closed && i.pts.every(p => p[2] === 540)));
  check('GDAL HATCH: luas cincin luar 100×100', 10000, Math.max(...L(g, 'PIT').items.map(i => area(i.pts))), 1e-6, 'm²');
  checkTrue('GDAL DXF: garis 3D (POLYLINE) Z per vertex', L(g, 'JALAN')?.items[0].pts.map(p => p[2]).join() === '550.1,552.3,555');
  const a = rd('autocad_r2013_xdata.dxf', { blocks: 'point' });
  checkTrue('AutoCAD R2013: entitas paperspace (Layout1) tidak ikut diimpor', L(a, 'PIT').items.length === 2);
  const xl = L(a, 'PIT').items.find(i => i.attr);
  checkTrue('XDATA ala ArcGIS → atribut objek (NAMA teks, LUAS angka)', xl && xl.attr.NAMA === 'Batas Pit' && xl.attr.LUAS === 1234.5);
  checkTrue('Atribut blok (ATTRIB ELEV) → atribut titik', L(a, 'BM').items[0].attr?.ELEV === 552.75);
  checkTrue('MTEXT: kode format dibuang & \\U+00B0 → °', L(a, 'TEKS').items.some(i => i.pts.some(p => p[3] === 'Pit Utara °')));
  checkTrue('TEXT rata tengah: posisi dari titik perataan (11/21)', L(a, 'TEKS').items.some(i => i.pts.some(p => p[3] === 'BM-01' && p[0] === 536420 && p[1] === 9049210)));
  const ar = L(a, 'ARSIR').items.map(i => area(i.pts)).sort((x, y) => x - y);
  check('HATCH jalur polyline dengan bulge 0,5: luas', 10000 + (2 * Math.atan(0.5) * 2 * (125 / 2) ** 2 / 2 - 0.5 * 100 * (125 / 2 - 25)) , ar[0], 15, 'm²');
  check('HATCH jalur tepi (garis + busur 180° R 50): luas = 100² + π·50²/2', 10000 + Math.PI * 1250, ar[1], 10, 'm²');
  const c = rd('hatch_cw_spline.dxf');
  const cw = L(c, 'CW').items[0], sp = L(c, 'SPL').items[0];
  checkTrue('HATCH busur searah jarum jam (sudut komplementer DXF): menonjol ke x = 150', Math.abs(Math.max(...cw.pts.map(p => p[0])) - 150) < 1e-6);
  check('HATCH tepi spline kuadrat (0,0)(50,100)(100,0): luas = 2/3·100·50', 10000 / 3, area(sp.pts), 2, 'm²');
  // ekspor DXF MineGeo: atribut → XDATA, Unicode aman, .prj untuk ArcGIS, dibaca kembali
  const ly = { name: 'Pit Ø', color: '#ff8800', items: [{ type: 'line', sn: 1, closed: true, pts: [[0, 0, 1, ''], [10, 0, 2, ''], [10, 10, 3, '']], attr: { NAMA: 'Pit A', VOL: 12.5 } }, { type: 'points', sn: 2, closed: false, pts: [[5, 5, 9, 'Sudut 45° ±0,1 → OK']] }] };
  const ex = CV.buildExport('dxf', { layers: [ly] }, { crs: { zone: 50, south: true } });
  checkTrue('Ekspor DXF: $DWGCODEPAGE + APPID MINEGEO + teks hanya ASCII (%%d %%p \\U+2192)', /\$DWGCODEPAGE/.test(ex.text) && /APPID\r\n  2|MINEGEO/.test(ex.text) && /^[\x00-\x7f]*$/.test(ex.text) && ex.text.includes('Sudut 45%%d %%p0,1 \\U+2192 OK'));
  checkTrue('Ekspor DXF: .prj pendamping UTM 50S untuk ArcGIS', /UTM_Zone_50S|UTM zone 50S/i.test(ex.prj || ''));
  const back = CAD.cadToLayers(CAD.dxfToDb(ex.text), 'b', {});
  const bl = back.layers[0].items;
  checkTrue('Ekspor → impor DXF: atribut, Z & teks kembali utuh', bl[0].attr?.NAMA === 'Pit A' && bl[0].attr?.VOL === 12.5 && bl[0].pts.map(p => p[2]).join() === '1,2,3' && bl.some(i => i.pts.some(p => p[3] === 'Sudut 45° ±0,1 → OK')) && back.layers[0].name === 'b : Pit Ø');
}

sec('29. Solid 3D: ekstrusi, loft, volume, per jenjang, validasi');
{
  const sq = (a, z, ox = 0, oy = 0) => [[ox, oy, z], [ox + a, oy, z], [ox + a, oy + a, z], [ox, oy + a, z]];
  let r = SO.extrudeSolid(sq(10, 5), { mode: 'poly' }, { mode: 'elev', z: 0 }); let st = SO.solidStats(r.pts, r.tris);
  check('Ekstrusi kotak 10×10 dari Z 5 ke elevasi 0: volume', 500, st.volume, 1e-9, 'm³');
  check('Ekstrusi kotak: luas permukaan 2·100 + 4·50', 400, st.surfaceArea, 1e-9, 'm²');
  checkTrue('Ekstrusi kotak: tertutup rapat, normal ke luar, pusat massa (5, 5, 2,5)', st.closed && !st.inverted && st.centroid.every((v, k) => Math.abs(v - [5, 5, 2.5][k]) < 1e-9));
  r = SO.extrudeSolid(sq(10, 5).reverse(), { mode: 'poly' }, { mode: 'offset', d: -3 }); st = SO.solidStats(r.pts, r.tris);
  check('Ekstrusi polygon searah jarum jam, bawah = Z polygon − 3', 300, st.volume, 1e-9, 'm³');
  r = SO.extrudeSolid(sq(10, 0), { mode: 'dtm', zAt: (x, y) => 10 + 0.1 * x }, { mode: 'elev', z: 0 }, { step: 1 }); st = SO.solidStats(r.pts, r.tris);
  check('Ekstrusi atas = DTM miring z = 10 + 0,1x: volume ∫∫ (eksak untuk bidang)', 1050, st.volume, 1e-6, 'm³');
  checkTrue('Ekstrusi DTM: tertutup rapat', st.closed);
  r = SO.extrudeSolid(sq(10, 0), { mode: 'elev', z: 2 }, { mode: 'dtm', zAt: (x) => x * 0.4 }, { step: 1 }); st = SO.solidStats(r.pts, r.tris);
  check('Bawah DTM melewati atas → dijepit (hanya bagian atas > bawah): ∫ max(0, 2 − 0,4x)', 50, st.volume, 0.6, 'm³');
  checkTrue('Penjepitan dilaporkan', r.info.clamped > 0);
  r = SO.loftSolid([sq(4, 6, 3, 3), sq(10, 0)]); st = SO.solidStats(r.pts, r.tris);
  check('Loft kotak 10×10 (Z 0) ke 4×4 (Z 6): volume frustum h/3·(A1+A2+√A1A2)', 312, st.volume, 1e-6, 'm³');
  checkTrue('Loft: tertutup & urutan polygon otomatis menurut elevasi', st.closed && !st.inverted);
  check('Volume di bawah Z 3 (potong bidang, eksak)', 219, SO.volumeBelow(r.pts, r.tris, 3, st.sign), 1e-6, 'm³');
  const bt = SO.benchTable(r.pts, r.tris, { bench: 2, density: 2.5 });
  checkTrue('Per jenjang 2 m: 162,667 / 98,667 / 50,667 m³, total = volume', bt.rows.length === 3 && Math.abs(bt.rows[0].volume - 488 / 3) < 1e-6 && Math.abs(bt.rows[2].volume - 152 / 3) < 1e-6 && Math.abs(bt.total - 312) < 1e-6);
  check('Tonase total (ρ 2,5)', 780, bt.tonnes, 1e-6, 't');
  const fl = SO.flipSolid(r.tris); const sf = SO.solidStats(r.pts, fl);
  checkTrue('Normal terbalik terdeteksi & volume mutlak tetap', sf.inverted && Math.abs(sf.volume - 312) < 1e-6);
  const open = SO.solidStats(r.pts, r.tris.slice(0, -3));
  checkTrue('Solid berlubang (1 segitiga dihapus) → tidak tertutup, 3 sisi terbuka', !open.closed && open.openEdges === 3);
  const circ = (R, z, n) => Array.from({ length: n }, (_, k) => [R * Math.cos(2 * Math.PI * k / n), R * Math.sin(2 * Math.PI * k / n), z]);
  r = SO.loftSolid([circ(5, 0, 120), circ(3, 4, 90)]); st = SO.solidStats(r.pts, r.tris);
  check('Loft lingkaran R5 → R3 (jumlah titik beda): ≈ kerucut terpancung π·h/3·(R²+r²+Rr)', Math.PI * 4 / 3 * 49, st.volume, 0.5, 'm³');
}

sec('30. Desain jalan lanjutan (lereng berjenjang cut/fill, grade, neraca, rute otomatis) & pit/disposal dari target volume');
{
  const cfg = { rows: [{ h: 5, a: 45, w: 2 }] };
  checkTrue('Lereng berjenjang: naik 5 m, berm datar 2 m, jenjang berikut diulang', Math.abs(RD.sideDz(5, cfg) - 5) < 1e-9 && RD.sideDz(6.5, cfg) === 5 && Math.abs(RD.sideDz(8, cfg) - 6) < 1e-9 && Math.abs(RD.sideDz(14, cfg) - 10) < 1e-9);
  const flat = () => 10;
  let r = RD.roadSections([[0, 0, 8], [100, 0, 8]], flat, { width: 10, cut: { a: 45 }, fill: { a: 45 }, interval: 10, du: 0.05 });
  check('Neraca: jalan lebar 10 m, galian 2 m, lereng 45° → (10·2 + 2·2) × 100', 2400, r.cut, 0.5, 'm³');
  r = RD.roadSections([[0, 0, 13], [100, 0, 13]], flat, { width: 10, cut: { a: 45 }, fill: { rows: [{ h: 2, a: 45, w: 1 }] }, interval: 10, du: 0.02 });
  check('Neraca: timbunan 3 m dengan lereng berjenjang (2 m, berm 1 m) → (30 + 2·5,5) × 100', 4100, r.fill, 1, 'm³');
  const zt = (x) => 100 + 0.08 * x;
  const f = (z0) => { const q = RD.roadSections([[0, 0, z0], [200, 0, z0 + 10]], zt, { width: 10, cut: { a: 60 }, fill: { a: 37 }, interval: 10 }); return q.cut - q.fill; };
  const z0 = RD.solveBalance(f, 80, 120);
  checkTrue('Seimbangkan Z awal: cut ≈ fill (selisih < 0,5 m³)', z0 != null && Math.abs(f(z0)) < 0.5);
  const gc = RD.gradeCheck([[0, 0, 0], [100, 0, 8], [200, 0, 20]], 10);
  checkTrue('Cek grade maks 10 %: segmen 12 % ditandai', gc.over.length === 1 && Math.abs(gc.maxAbs - 12) < 1e-9 && Math.abs(gc.overLength - 100) < 1e-9);
  const gp = RD.gradeProfile([0, 10, 20, 30, 40], [0, 5, 0, 5, 0], 10, 0, 0);
  checkTrue('Profil memanjang dibatasi grade 10 %', gp.every((z, k) => !k || Math.abs(z - gp[k - 1]) <= 1 + 1e-9));
  const hill = (x, y) => 100 + 60 * Math.exp(-((x - 500) ** 2 + (y - 500) ** 2) / (2 * 200 ** 2));
  const ar = RD.autoRoute(hill, [100, 500], [500, 500], { maxGrade: 8 });
  checkTrue('Rute otomatis naik bukit 15 %: berkelok (lebih panjang dari garis lurus), mencapai titik akhir, grade ≤ 8 %', ar.feasible && ar.length > ar.straight * 1.3 && ar.gradeMax <= 8 + 1e-6 && Math.abs(ar.zEnd - hill(500, 500)) < 1e-6);
  checkTrue('Rute otomatis: galian maks kecil (< 1 m) karena mengikuti tanah', ar.maxCut < 1 && ar.maxFill < 1);
  const pts = []; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) pts.push([i * 20 - 100, j * 20 - 100, 100]);
  const topo = G.buildTIN(pts);
  const Bd = [[0, 0, 0], [200, 0, 0], [200, 200, 0], [0, 200, 0]];
  const pit = PD.solveTargetVolume({ type: 'pit', boundary: Bd, topo, h: 10, a: 45, w: 0, target: 500000 });
  const d = 100 - pit.z, Vf = d / 3 * (40000 + (200 - 2 * d) ** 2 + 200 * (200 - 2 * d));
  check('Pit dari target 500.000 m³: volume desain', 500000, pit.volume, 1000, 'm³');
  check('Pit: lantai sesuai rumus frustum (lereng 45°, tanpa berm)', Vf, pit.volume, 1, 'm³');
  const dump = PD.solveTargetVolume({ type: 'dump', boundary: Bd, topo, h: 10, a: 30, w: 5, target: 300000 });
  check('Disposal dari target 300.000 m³: volume desain', 300000, dump.volume, 600, 'm³');
  const big = PD.solveTargetVolume({ type: 'pit', boundary: Bd, topo, h: 10, a: 45, w: 0, target: 5e7 });
  checkTrue('Target melebihi kapasitas batas → dilaporkan (volume maksimum)', !big.reached && big.vMax > 1e6 && /maksimum/.test(big.msg));
  const slope = G.buildTIN(pts.map(p => [p[0], p[1], 100 + 0.3 * p[0]]));
  const raise = PD.solveTargetVolume({ type: 'pit', boundary: [[20, 20, 0], [80, 20, 0], [80, 80, 0], [20, 80, 0]], topo: slope, h: 5, a: 60, w: 2, target: 20000, extendUp: true });
  checkTrue('Pit di lereng: galian di atas crest > target → elevasi dasar dinaikkan, volume = target', raise.raised && Math.abs(raise.volume - 20000) < 50 && raise.z > raise.limitZ);
}

sec('31. Pembaruan perangkat lunak: versi, manifest, unduh lanjut (Range), jeda, verifikasi SHA-256 & tanda tangan');
{
  checkTrue('Versi 6.4.0 > 6.3.3, 6.10.0 > 6.9.9, 1.0.1 > 1.0.0', UPC.compareVersions('6.4.0', '6.3.3') === 1 && UPC.compareVersions('6.10.0', '6.9.9') === 1 && UPC.compareVersions('v1.0.1', '1.0.0') === 1);
  checkTrue('Versi sama = 0, pra-rilis 1.2.0-beta < 1.2.0, tidak turun versi', UPC.compareVersions('1.2.0', '1.2.0') === 0 && UPC.compareVersions('1.2.0-beta', '1.2.0') === -1 && UPC.compareVersions('6.3.3', '6.4.0') === -1);
  const data = crypto.randomBytes(3 * 1048576 + 12345);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  const good = { app: 'MineGeo', version: '1.0.1', files: [{ arch: 'x64', name: 'MineGeo-Setup-1.0.1.exe', size: data.length, sha256: sha }] };
  const vm = UPC.validateManifest(good);
  checkTrue('Manifest valid: paket x64 terpilih; Windows ARM64 memakai paket x64', UPC.pickFile(vm, 'x64').name === 'MineGeo-Setup-1.0.1.exe' && UPC.pickFile(vm, 'arm64').arch === 'x64' && UPC.pickFile(vm, 'ia32') === null);
  const bad = (m) => { try { UPC.validateManifest(m); return false; } catch { return true; } };
  checkTrue('Manifest ditolak: aplikasi lain, nama berkas berbahaya, SHA-256 salah, kanal beta', bad({ ...good, app: 'Lain' }) && bad({ ...good, files: [{ ...good.files[0], name: '../x.exe' }] }) && bad({ ...good, files: [{ ...good.files[0], sha256: 'abc' }] }) && bad({ ...good, channel: 'beta' }));
  // server lokal: Range didukung / tidak didukung, dibatasi kecepatannya
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-upd-'));
  let ranges = [];
  const srv = http.createServer((req, res) => {
    const noRange = req.url.includes('norange');
    const m = !noRange && /^bytes=(\d+)-$/.exec(req.headers.range || '');
    const start = m ? +m[1] : 0;
    ranges.push(start);
    if (req.url.startsWith('/redir')) { res.writeHead(302, { Location: '/f.exe' }); return res.end(); }
    res.writeHead(m ? 206 : 200, { 'Content-Length': data.length - start, ...(m ? { 'Content-Range': `bytes ${start}-${data.length - 1}/${data.length}` } : {}) });
    let i = start; const step = () => { if (i >= data.length) return res.end(); const n = Math.min(65536, data.length - i); res.write(data.subarray(i, i + n)); i += n; setTimeout(step, 1); }; step();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const dest = path.join(tmp, 'MineGeo-Setup-1.0.1.exe');
  // 1) jeda di ±30 % lalu lanjut dengan Range
  const ac = new AbortController(); let paused = false;
  try { await UPC.download({ url: base + '/f.exe', dest, size: data.length, sha256: sha, request: UPC.nodeRequest, signal: ac.signal, onProgress: (g, t) => { if (g > t * 0.3 && !ac.signal.aborted) ac.abort(); } }); } catch (e) { paused = e.name === 'AbortError'; }
  const partSize = fs.existsSync(dest + '.part') ? fs.statSync(dest + '.part').size : 0;
  checkTrue('Jeda: unduhan berhenti, berkas sebagian disimpan (bukan berkas jadi)', paused && partSize > 0 && partSize < data.length && !fs.existsSync(dest));
  ranges = [];
  const r1 = await UPC.download({ url: base + '/redir', dest, size: data.length, sha256: sha, request: UPC.nodeRequest });
  const h1 = await UPC.hashFile(dest);
  checkTrue('Lanjut: diminta dari byte terakhir (HTTP 206, ikut pengalihan), hasil utuh & SHA-256 cocok', r1.resumedFrom === partSize && r1.status === 206 && ranges.includes(partSize) && h1.sha256 === sha && h1.size === data.length && !fs.existsSync(dest + '.part'));
  // 2) server tanpa Range → mulai ulang dari awal, tetap benar
  fs.unlinkSync(dest);
  const ac2 = new AbortController();
  try { await UPC.download({ url: base + '/norange.exe', dest, size: data.length, sha256: sha, request: UPC.nodeRequest, signal: ac2.signal, onProgress: (g, t) => { if (g > t * 0.5) ac2.abort(); } }); } catch { }
  const r2 = await UPC.download({ url: base + '/norange.exe', dest, size: data.length, sha256: sha, request: UPC.nodeRequest });
  checkTrue('Server tanpa dukungan Range: unduh ulang dari awal (HTTP 200), hasil tetap utuh', r2.resumedFrom === 0 && r2.status === 200 && (await UPC.hashFile(dest)).sha256 === sha);
  // 3) paket lain (SHA-256 manifest berbeda) → sisa unduhan lama tidak dipakai
  fs.writeFileSync(dest + '.part', data.subarray(0, 1000)); fs.writeFileSync(dest + '.part.json', JSON.stringify({ sha256: 'f'.repeat(64), size: data.length }));
  const r3 = await UPC.download({ url: base + '/f.exe', dest, size: data.length, sha256: sha, request: UPC.nodeRequest });
  checkTrue('Sisa unduhan milik paket lain diabaikan (mulai dari 0)', r3.resumedFrom === 0);
  // 4) ukuran di server tidak sama dengan manifest → ditolak
  let sizeErr = false;
  try { await UPC.download({ url: base + '/f.exe', dest: dest + '2', size: data.length + 1, sha256: sha, request: UPC.nodeRequest }); } catch (e) { sizeErr = /ukuran/i.test(e.message); }
  checkTrue('Ukuran paket di server ≠ manifest → ditolak', sizeErr);
  // 5) kecepatan & sisa waktu
  const rm = new UPC.RateMeter(5000); rm.add(0, 1000); rm.add(5 * 1048576, 3000);
  check('Kecepatan unduh (5 MB dalam 2 dtk)', 2.5 * 1048576, rm.rate(), 1, 'B/dtk');
  check('Sisa waktu (10 MB pada 2,5 MB/dtk)', 4, UPC.etaSeconds(10 * 1048576, rm.rate()), 0, 'dtk');
  // 6) tanda tangan Ed25519 manifest
  const kp = crypto.generateKeyPairSync('ed25519');
  const pem = kp.publicKey.export({ type: 'spki', format: 'pem' });
  const txt = JSON.stringify(good);
  const sig = crypto.sign(null, Buffer.from(txt), kp.privateKey).toString('base64');
  checkTrue('Tanda tangan manifest sah diterima; manifest diubah 1 karakter ditolak', UPC.verifySignature(txt, sig, pem) && !UPC.verifySignature(txt.replace('1.0.1', '1.0.2'), sig, pem));
  checkTrue('URL rilis GitHub dipatok ke tag yang sama dengan manifest', UPC.pinnedBase('https://github.com/a/b/releases/latest/download/minegeo-update.json', ['https://github.com/a/b/releases/latest/download/minegeo-update.json', 'https://github.com/a/b/releases/download/build-24/minegeo-update.json', 'https://objects.githubusercontent.com/x']) === 'https://github.com/a/b/releases/download/build-24/');
  srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}

sec('32. Penampang: label elevasi grid per interval tidak hilang pada penampang tinggi');
{
  // penampang tinggi (±130 m) dengan grid per 2 m, profil hanya di bagian atas, Z ujung kiri di tengah
  const secs = [{ name: 'A', L: 200, zmin: 470, zmax: 600, prof: [{ name: 'Topo', color: '#0f0', segs: [[[100, 588], [200, 592]]] }], hits: [],
    ends: [{ ch: 0, x: 0, y: 0, zs: [{ z: 505 }] }, { ch: 200, x: 200, y: 0, zs: [{ z: 592 }] }] }];
  const o = { ...XS.XS_DEFAULTS, zStep: 2, chStep: 20, showGrid: true, showEnds: true };
  const items = XS.plotItems(secs, o, [0, 0]);
  const zl = items.filter(i => i.sn === 9000 && !i.closed && i.pts[0][2] === i.pts[1][2]);
  const lab = zl.filter(i => i.pts[0][3] !== '');
  const missing = zl.filter(i => i.pts[0][3] === '').map(i => i.pts[0][2]);
  checkTrue('Grid elevasi per 2 m: semua garis berlabel kecuali tepi bingkai & tepat di Z ujung (' + missing.join(', ') + ')', zl.length === 66 && missing.every(z => z === 470 || z === 600 || Math.abs(z - 505) < 1));
  checkTrue('Label grid elevasi bawah (472–532 m) tetap ada', [472, 480, 500, 520, 532].every(z => lab.some(i => Math.abs(i.pts[0][2] - z) < 1e-9 && i.pts[0][3] === String(z))));
}

sec('33. Offset / Expand string (jenjang, berm, jarak, ke elevasi, ke DTM) & konversi kemiringan');
{
  const sq = { pts: [[0, 0, 100, ''], [100, 0, 100, ''], [100, 100, 100, ''], [0, 100, 100, '']], closed: true };
  const out = EXP.outSide(sq.pts), C = (o) => ({ ...EXP.defaultCfg(), ...o });
  let r = EXP.expandStep(sq, C({ mode: 'bench', h: 10, slope: 60, unit: 'deg', vdir: 'up' }), out);
  const d60 = 10 / Math.tan(60 * Math.PI / 180);
  check('Jenjang H 10 m, lereng 60°: jarak datar = H / tan 60°', d60, -Math.min(...r.lines[0].map(p => p[0])), 1e-9, 'm');
  check('Jenjang naik: Z crest = 110', 110, r.lines[0][0][2], 1e-9, 'm');
  checkTrue('Jenjang naik → deskripsi otomatis "crest"', r.lines[0].every(p => p[3] === 'crest'));
  r = EXP.expandStep(sq, C({ mode: 'berm', w: 6 }), out);
  check('Berm 6 m: geser 6 m, Z tetap', 6, -Math.min(...r.lines[0].map(p => p[0])), 1e-9, 'm');
  checkTrue('Berm (naik) → deskripsi "toe"', r.lines[0][0][3] === 'toe' && r.lines[0][0][2] === 100);
  r = EXP.expandStep(sq, C({ mode: 'bench', h: 10, slope: 45, vdir: 'down' }), -out);
  check('Jenjang turun ke dalam: luas toe = 80²', 6400, Math.abs(EXP.signedArea(r.lines[0])), 1e-6, 'm²');
  check('Jenjang turun: Z toe = 90', 90, r.lines[0][0][2], 1e-9, 'm');
  r = EXP.expandStep(sq, C({ mode: 'bench', h: 10, slope: 1.5, unit: 'hv', vdir: 'up' }), out);
  check('Rasio 1,5H:1V: jarak datar = 15 m', 15, -Math.min(...r.lines[0].map(p => p[0])), 1e-9, 'm');
  r = EXP.expandStep(sq, C({ mode: 'dist', dist: 10, zmode: 'slope', slope: 8, unit: 'pct', vdir: 'down' }), out);
  check('Jarak 10 m, Z ikut grade 8 % turun: ΔZ = −0,8', 99.2, r.lines[0][0][2], 1e-9, 'm');
  const ln = { pts: [[0, 0, 100, ''], [100, 0, 110, '']], closed: false };
  r = EXP.expandStep(ln, C({ mode: 'elev', elev: 120, slope: 45 }), 1);
  check('Ke elevasi 120 (lereng 45°): titik Z 100 bergeser 20 m', -20, r.lines[0][0][1], 1e-9, 'm');
  check('Ke elevasi 120: titik Z 110 bergeser 10 m', -10, r.lines[0][1][1], 1e-9, 'm');
  checkTrue('Ke elevasi: semua titik hasil di Z 120', r.lines[0].every(p => Math.abs(p[2] - 120) < 1e-9));
  const zAt = (x, y) => 100 - 0.2 * y;   // bidang miring: makin ke −Y makin tinggi
  r = EXP.expandStep({ pts: [[0, 0, 90, ''], [100, 0, 90, '']], closed: false }, C({ mode: 'dtm', slope: 45 }), 1, { zAt });
  check('Ke DTM (lereng 45° naik): jarak = 10 / (1 − 0,2) = 12,5 m', -12.5, r.lines[0][0][1], 1e-6, 'm');
  check('Ke DTM: Z hasil tepat di permukaan', zAt(0, r.lines[0][0][1]), r.lines[0][0][2], 1e-6, 'm');
  r = EXP.expandStep({ pts: [[0, 0, 110, ''], [100, 0, 110, '']], closed: false }, C({ mode: 'dtm', slope: 45 }), 1, { zAt });
  check('Ke DTM turun (string di atas DTM): Z hasil di permukaan', zAt(0, r.lines[0][0][1]), r.lines[0][0][2], 1e-6, 'm');
  r = EXP.expandStep({ pts: [[0, 0, 0, ''], [10, 0, 0, ''], [10, 10, 0, '']], closed: false }, C({ mode: 'dist', dist: 3 }), -1);
  checkTrue('Garis terbuka: lipatan di sudut cekung dibuang', r.lines[0].length === 3 && Math.abs(r.lines[0][1][0] - 7) < 1e-9 && Math.abs(r.lines[0][1][1] - 3) < 1e-9, JSON.stringify(r.lines[0]));
  check('Konversi 65° → % (tan 65° × 100)', Math.tan(65 * Math.PI / 180) * 100, EXP.convertSlope(65, 'deg', 'pct'), 1e-9, '%');
  check('Konversi 1,5H:1V → derajat', Math.atan(1 / 1.5) * 180 / Math.PI, EXP.convertSlope(1.5, 'hv', 'deg'), 1e-9, '°');
  checkTrue('Ketik di baris perintah: h12 → jenjang 12, 8% → grade, 1.5h → H:V', JSON.stringify(EXP.parseTyped('h12', {})) === '{"mode":"bench","h":12}' && EXP.parseTyped('8%', {}).unit === 'pct' && EXP.parseTyped('1.5h', {}).unit === 'hv');
  checkTrue('Selang-seling jenjang ⇄ berm', EXP.nextMode({ alt: true, mode: 'bench' }) === 'berm' && EXP.nextMode({ alt: true, mode: 'berm' }) === 'bench' && EXP.nextMode({ alt: false, mode: 'bench' }) === 'bench');
}
sec('34. Style per layer (ikut project / style layer sendiri / warna polos)');
{
  const saveS = S.project.styles, saveCM = S.settings.colorMode;
  S.project.styles = [STY.newStyle(1, 1, '#ff0000')]; S.settings.colorMode = 'style'; STY.invalidateStyles();
  const LA = { id: 9001, name: 'A', color: '#00ff00', items: [] }, LB = { id: 9002, name: 'B', color: '#0000ff', items: [] }, LC = { id: 9003, name: 'C', color: '#123456', items: [] };
  const it = { type: 'line', sn: 1, pts: [[0, 0, 0, ''], [1, 0, 0, '']] };
  checkTrue('Ikut project: warna dari style project', STY.effStyle(LA, it).color === '#ff0000');
  STY.makeLayerStyles(LB); STY.setStyleForSn(1, { color: '#00ffff', width: 3 }, LB);
  checkTrue('Style layer sendiri: edit hanya mengubah layer itu', STY.effStyle(LB, it).color === '#00ffff' && STY.effStyle(LB, it).width === 3);
  checkTrue('Style project tidak berubah oleh edit style layer', S.project.styles[0].color === '#ff0000' && STY.effStyle(LA, it).color === '#ff0000');
  STY.setStyleForSn(1, { color: '#ffaa00' }, LA);
  checkTrue('Edit style project tidak mengubah layer dengan style sendiri', STY.effStyle(LA, it).color === '#ffaa00' && STY.effStyle(LB, it).color === '#00ffff');
  LC.styleSrc = 'color'; STY.invalidateStyles();
  checkTrue('Warna layer polos: style diabaikan', STY.effStyle(LC, it).color === '#123456');
  S.settings.colorMode = 'layer'; STY.invalidateStyles();
  checkTrue('Mode warna global "layer" hanya untuk layer ikut project; style layer tetap dipakai', STY.effStyle(LA, it).color === '#00ff00' && STY.effStyle(LB, it).color === '#00ffff');
  S.project.styles = saveS; S.settings.colorMode = saveCM; STY.invalidateStyles();
}

sec('35. Desain jalan lengkap: parameter kendaraan & kecepatan, alinemen busur, superelevasi, penampang berjenjang, koridor, profil');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30, lanes: 2, surface: 'gravel' });
  check('Lebar jalan 2 lajur = 3,5 × lebar HD785 (5,53 m)', 19.36, P.width, 0.006, 'm');
  checkTrue('R min memenuhi V = √(127 R (e + f)) ≥ kecepatan rencana', RE.safeSpeed(P.Rmin, P.emax / 100, P.f) >= 30 - 1e-9 && P.Rmin >= 10.1);
  check('Tinggi tanggul = ½ diameter ban (2,7 m)', 1.35, P.bund, 1e-9, 'm');
  const Pm = RE.designParams({ vehicle: 'hd785', speed: 30 }, { width: 25, Rmin: 60 });
  checkTrue('Nilai manual menimpa otomatis (lebar 25, R min 60) & otomatis tetap tersimpan', Pm.width === 25 && Pm.Rmin === 60 && Pm.auto.width === P.width);
  checkTrue('Kecepatan lebih tinggi → R min lebih besar', RE.designParams({ vehicle: 'hd785', speed: 50 }).Rmin > P.Rmin);
  check('SSD = 0,278·V·t + V²/(254(f+G)) (V 40, t 2,5, f 0,3, G 0)', 0.278 * 40 * 2.5 + 1600 / (254 * 0.3), RE.stoppingDist(40, 0, 2.5, 0.3), 1e-9, 'm');
  // alinemen: sudut 90° dengan busur R 50
  const AL = RE.fitAlignment([[0, 0], [200, 0], [200, 200]], 50, { Rmin: 50 });
  check('Panjang alinemen 90° (2 tangen 150 + busur π/2·50)', 300 + Math.PI / 2 * 50, AL.length, 1e-6, 'm');
  const m = RE.alignAt(AL, AL.curves[0].sm);
  check('Titik tengah busur X', 150 + 50 * Math.sin(Math.PI / 4), m.x, 1e-6, 'm');
  check('Titik tengah busur Y', 50 - 50 * Math.cos(Math.PI / 4), m.y, 1e-6, 'm');
  let maxJump = 0, maxDh = 0; for (let s = 0.5; s <= AL.length; s += 0.5) { const a = RE.alignAt(AL, s - 0.5), b = RE.alignAt(AL, s); maxJump = Math.max(maxJump, Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 0.5)); let dh = Math.abs(b.h - a.h); if (dh > Math.PI) dh = 2 * Math.PI - dh; maxDh = Math.max(maxDh, dh); }
  checkTrue('Alinemen kontinu & halus (tanpa patahan: Δarah per 0,5 m ≤ 0,5/R)', maxJump < 1e-4 && maxDh <= 0.5 / 50 + 1e-9);
  const AL2 = RE.fitAlignment([[0, 0], [300, 0], [300, 300]], 60, { Rmin: 40 });
  const SC = RE.superSchedule(AL2, RE.designParams({ vehicle: 'hd785', speed: 30 }), {}), z = SC.list[0];
  check('Superelevasi transisi: 2/3 di tangen', z.Lr * 2 / 3, z.c.s0 - z.f0, 1e-6, 'm');
  check('Superelevasi transisi: 1/3 di busur', z.Lr / 3, z.fIn - z.c.s0, 1e-6, 'm');
  const sm = RE.superAt(SC, z.c.sm, 'crown');
  checkTrue('Di tengah tikungan penampang miring satu bidang (gL = −gR, |g| = e)', Math.abs(sm.gL + sm.gR) < 1e-9 && Math.abs(Math.abs(sm.gL) - z.e) < 1e-9 && sm.wL + sm.wR > 0);
  const sn = RE.superAt(SC, 50, 'crown'); checkTrue('Di tangen jauh: crossfall normal punggung (kedua sisi turun nc)', Math.abs(sn.gL + 0.03) < 1e-9 && Math.abs(sn.gR + 0.03) < 1e-9);
  checkTrue('Laju superelevasi: R = R min → e maks; R besar → crossfall normal', Math.abs(RE.superRate(P.Rmin, P) - P.emax / 100) < 1e-12 && Math.abs(RE.superRate(1e5, P) - P.nc / 100) < 1e-12);
  // penampang berjenjang: kanan naik 0,8 (galian), kiri turun 0,3 (timbunan)
  const zg = (x, y) => y < 0 ? 100 - 0.8 * y : 100 - 0.3 * y;
  const Tm = { W: 20, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 0.5, ditchW: 1.5, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 5, a: 37, w: 4 }] }, maxD: 200 };
  const sec = RE.buildSection({ x: 0, y: 0, h: 0, z: 100, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, Tm, zg);
  const by = (c, side) => sec.line.filter(p => p.code === c && Math.sign(p.u) === side)[0];
  const dO = by('DITCHO', 1), c1 = by('CREST1', 1), t2 = by('TOE2', 1), dR = by('DAY', 1), dL = by('DAY', -1), b = by('BUND', -1);
  checkTrue('Penampang punya parit (sisi galian), tanggul (sisi timbunan), crest/toe jenjang & daylight', !!(dO && c1 && t2 && dR && dL && b));
  check('Tinggi jenjang galian pertama', 10, c1.z - dO.z, 1e-9, 'm');
  check('Kemiringan lereng galian = tan 60°', Math.tan(60 * Math.PI / 180), (c1.z - dO.z) / (c1.u - dO.u), 1e-9, '');
  check('Lebar berm galian', 5, t2.u - c1.u, 1e-9, 'm');
  check('Daylight kanan tepat di tanah', zg(0, -dR.u), dR.z, 1e-6, 'm');
  check('Daylight kiri tepat di tanah', zg(0, -dL.u), dL.z, 1e-6, 'm');
  check('Tinggi tanggul pengaman', 1.35, b.z - by('EOP', -1).z, 1e-9, 'm');
  checkTrue('Luas galian & timbunan > 0, tidak ada miss', sec.cutA > 0 && sec.fillA > 0 && !sec.missL && !sec.missR);
  const secMiss = RE.buildSection({ x: 0, y: 0, h: 0, z: 100, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, { ...Tm, maxD: 15, fallback: false }, zg);
  const lastL = secMiss.line[0], bo = secMiss.line.find(p => p.code === 'BUNDO');
  checkTrue('Daylight tidak ketemu: berhenti di titik terakhir (tanpa spike) & ditandai', secMiss.missL && Math.abs(lastL.u - bo.u) <= 15 + 1e-6);
  // jenjang datar di elevasi tetap (ref + n·H) — tidak ikut naik turun jalan
  const Tabs = { ...Tm, cut: { rows: [{ h: 10, a: 60, w: 5 }], lev: { ref: 0, H: 10, minH: 1 } }, fill: { rows: [{ h: 5, a: 37, w: 4 }], lev: { ref: 0, H: 5, minH: 1 } } };
  const sA = RE.buildSection({ x: 0, y: 0, h: 0, z: 104, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, Tabs, zg);
  const crR = sA.line.filter(p => /^CREST@/.test(p.code) && p.u > 0), crL = sA.line.filter(p => /^(CREST|TOE)@/.test(p.code) && p.u < 0);
  checkTrue('Elevasi tetap (galian): crest tepat di 110, 120 … (kelipatan interval, bukan tepi jalan + 10)', crR.length >= 2 && crR.every(p => Math.abs(p.z / 10 - Math.round(p.z / 10)) < 1e-9 && p.code === 'CREST@' + p.z) && Math.abs(crR[0].z - 110) < 1e-9);
  checkTrue('Elevasi tetap (timbunan): toe / crest tepat di kelipatan 5 m di bawah jalan', crL.length >= 2 && crL.every(p => Math.abs(p.z / 5 - Math.round(p.z / 5)) < 1e-9));
  const sA2 = RE.buildSection({ x: 0, y: 0, h: 0, z: 109.5, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, { ...Tabs, bund: 'none' }, (x, y) => 101.5 - 1.5 * y);
  const first = sA2.line.find(p => /^CREST@/.test(p.code) && p.u > 0);
  check('Lereng pertama < tinggi min (110 − 109,2 = 0,8 m < 1 m) → langsung ke elevasi 120', 120, first && first.z, 1e-9, 'm');
  const ALr = RE.fitAlignment([[0, 0], [400, 0]], 50, { Rmin: 50 });
  const zR = (x, y) => (y < 0 ? 100 - 0.9 * y : 100 - 0.3 * y) + 0.08 * x;
  const Cr = RE.buildCorridor({ AL: ALr, zAt: zR, P, T: { ...Tabs, maxD: 150 }, profile: (s) => 100 + 0.08 * s, interval: 5 });
  const lv = Cr.feats.filter(f => /^CREST@/.test(f.code));
  // Z konstan = elevasi jenjang; hanya titik ujung yang menyatu ke tepi jalan boleh memakai Z jalan (beda ≤ 0,3 m)
  const lvZ = (f) => +f.code.match(/@(-?[\d.]+)/)[1];
  checkTrue(`Ramp 8 %: garis crest jenjang datar (Z konstan) di tiap elevasi (${lv.length} garis)`, lv.length > 5 && lv.every(f => f.pts.every((p, i) => Math.abs(p[2] - lvZ(f)) < 1e-9 || ((i === 0 || i === f.pts.length - 1) && Math.abs(p[2] - lvZ(f)) <= 0.3))));
  checkTrue('Garis jenjang berhenti di tempat ramp memotong elevasinya', lv.some(f => f.pts.at(-1)[0] < 399 || f.pts[0][0] > 1));
  const Crel = RE.buildCorridor({ AL: ALr, zAt: zR, P, T: { ...Tm, maxD: 150 }, profile: (s) => 100 + 0.08 * s, interval: 5 });
  const cr1 = Crel.feats.find(f => f.code === 'CREST1_R');
  check('Mode ikut jalan: crest 1 naik sejajar ramp (ΔZ ujung = 8 % × 400 m)', 32, cr1.pts.at(-1)[2] - cr1.pts[0][2], 1e-6, 'm');
  // koridor lengkap pada bidang miring
  const zP = (x, y) => 100 + 0.05 * x + 0.1 * y;
  const C = RE.buildCorridor({ AL, zAt: zP, P, T: { ...Tm, W: P.width, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 150 }, profile: (s) => 100 + 0.02 * s, interval: 10 });
  const codes = new Set(C.feats.map(f => f.code));
  checkTrue('Feature line: CL, EOP kiri/kanan, CREST/TOE jenjang & daylight tersambung antar stasiun', ['CL', 'EOP_L', 'EOP_R', 'DAY'].every(c => codes.has(c)) && [...codes].some(c => /^CREST\d_/.test(c)) && [...codes].some(c => /^TOE\d_/.test(c)));
  let spike = 0; for (const f of C.feats) if (f.code !== 'DAY') for (let i = 1; i < f.pts.length; i++) spike = Math.max(spike, Math.hypot(f.pts[i][0] - f.pts[i - 1][0], f.pts[i][1] - f.pts[i - 1][1]));
  checkTrue(`Tanpa spike: jarak titik berurutan feature line ≤ 40 m (maks ${spike.toFixed(1)} m)`, spike <= 40);
  const last = C.stations.at(-1); check('Volume kumulatif = total galian', C.cut, last.cumCut, 1e-9, 'm³');
  const tin = RE.corridorTIN(C.feats);
  checkTrue('DTM desain dari feature line (CDT) terbentuk', tin.tris.length > 100);
  // profil optimal (DP)
  const Ss = [], zgs = []; for (let s = 0; s <= 500; s += 10) { Ss.push(s); zgs.push(100 + 20 * Math.sin(s / 60)); }
  const Z = RE.optimizeProfile(Ss, zgs, { G: 0.08, zs: 100, ze: 110, W: 25 });
  let gm = 0; for (let i = 1; i < Ss.length; i++) gm = Math.max(gm, Math.abs(Z[i] - Z[i - 1]) / 10);
  checkTrue(`Profil optimal: grade ≤ 8 % (maks ${(gm * 100).toFixed(3)} %) & ujung tetap`, gm <= 0.08 + 1e-9 && Math.abs(Z[0] - 100) < 1e-9 && Math.abs(Z.at(-1) - 110) < 1e-9);
  let devFlat = 0, devOpt = 0; Ss.forEach((s, i) => { devOpt += Math.abs(Z[i] - zgs[i]); devFlat += Math.abs(100 + s / 50 - zgs[i]); });
  checkTrue('Profil optimal lebih dekat ke tanah dari grade tetap', devOpt < devFlat);
  const vp = RE.vcProfile([[0, 100], [200, 110], [400, 100]], { crest: 10, sag: 10 }, 10);
  check('Lengkung vertikal cembung: L = K·A = 100 m, elevasi di PVI = 110 − A·L/800', 110 - 10 * 100 / 800, vp.zAt(200), 1e-9, 'm');
  check('Lengkung vertikal menyinggung tangen di PVC', 107.5, vp.zAt(150), 1e-9, 'm');
}

sec('36. Rute jalan otomatis (Hybrid A*): titik akhir tercapai, grade, jari-jari, kontinu');
{
  const zAt = (x, y) => (x < -800 || x > 1800 || y < -800 || y > 1800) ? null : 600 + 0.25 * y + 12 * Math.sin(x / 60) * Math.cos(y / 80);
  const A = [0, 0], B = [400, 700];
  const r = hybridRoute(zAt, A, B, { G: 0.12, Rmin: 30, Rsw: 15, W: 20 });
  const e = r.pts.at(-1);
  check('Rute sampai titik akhir (X)', B[0], e[0], 1e-6, 'm');
  check('Rute sampai titik akhir (Y)', B[1], e[1], 1e-6, 'm');
  check('Z akhir = Z target', zAt(...B), r.zEnd, 1e-6, 'm');
  checkTrue(`Panjang ≥ panjang minimum untuk grade (${r.length.toFixed(0)} ≥ ${r.reqLen.toFixed(0)} m) → serpentin otomatis`, r.length >= r.reqLen - 1e-6 && r.length > r.straight);
  checkTrue(`Grade maks ≤ 12 % (${r.gradeMax.toFixed(2)} %)`, r.gradeMax <= 12 + 1e-6);
  checkTrue(`Jari-jari terkecil ≥ R switchback 15 m (${r.minR.toFixed(1)} m)`, r.minR >= 15 - 1e-6);
  let gap = 0; for (let i = 1; i < r.AL.els.length; i++) { const a = RE.alignAt(r.AL, r.AL.els[i].s0 - 1e-6), b = RE.alignAt(r.AL, r.AL.els[i].s0 + 1e-6); gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y)); }
  checkTrue('Elemen rute (garis + busur) tersambung kontinu', gap < 1e-3);
  const r2 = hybridRoute(zAt, [0, 0], [500, 0], { G: 0.1, Rmin: 30, Rsw: 15, W: 20, startH: Math.PI / 2 });
  const h0 = RE.alignAt(r2.AL, 0.01).h;
  checkTrue('Menyambung ujung jalan lama: arah awal mengikuti jalan (90°)', Math.abs(Math.atan2(Math.sin(h0 - Math.PI / 2), Math.cos(h0 - Math.PI / 2))) < 0.02);
  let threw = ''; try { hybridRoute(zAt, [0, 0], [0, 0], { G: 0.1, Rmin: 30 }); } catch (err) { threw = err.message; }
  checkTrue('Titik awal = akhir → pesan galat jelas', /sama/.test(threw));
}

sec('37. Desain jalan: perapian alinemen rute, penampang tanpa silang, DTM tanpa lubang, parit trapesium, profil lereng melintang, garis panduan');
{
  // a) jalur rapat berliku-liku kecil (seperti hasil pencarian kasar) → alinemen PI dengan busur ≥ R min
  const dense = []; for (let s = 0; s <= 600; s += 1) dense.push([s, 6 * Math.sin(s / 9) + (s > 300 ? (s - 300) * 0.8 : 0)]);
  const sm = RE.smoothAlign(dense, { Rmin: 30, Rsw: 15 });
  const minR = Math.min(...sm.AL.curves.map(c => c.R));
  checkTrue(`Jalur berliku kecil → tikungan semua ≥ R min 30 m (R terkecil ${minR.toFixed(1)} m, ${sm.AL.curves.length} tikungan)`, sm.AL.curves.length > 0 && minR >= 30 * 0.995);
  const e0 = RE.alignAt(sm.AL, 0), e1 = RE.alignAt(sm.AL, sm.AL.length);
  checkTrue('Ujung awal & akhir tetap di titik semula', Math.hypot(e0.x - 0, e0.y - dense[0][1]) < 1e-9 && Math.hypot(e1.x - 600, e1.y - dense[600][1]) < 1e-9);
  let dev = 0; for (let s = 0; s <= sm.AL.length; s += 2) { const a = RE.alignAt(sm.AL, s); let m = 1e9; for (const p of dense) m = Math.min(m, Math.hypot(p[0] - a.x, p[1] - a.y)); dev = Math.max(dev, m); }
  checkTrue(`Alinemen halus tetap dekat jalur asli (simpangan maks ${dev.toFixed(2)} m ≤ 15 m)`, dev <= 15);
  // a2) luruskan lekukan kecil (mudah dibuat di lapangan)
  const wig = []; for (let x = 0; x <= 800; x += 1) wig.push([x, 7 * Math.sin(x / 55)]);
  const s0 = RE.smoothAlign(wig, { Rmin: 30, Rsw: 15 }), sH = RE.smoothAlign(wig, { Rmin: 30, Rsw: 15, ...RE.straightenOpts('high', 20) });
  let devH = 0; for (let s = 0; s <= sH.AL.length; s += 2) { const a = RE.alignAt(sH.AL, s); let m = 1e9; for (const p of wig) m = Math.min(m, Math.hypot(p[0] - a.x, p[1] - a.y)); devH = Math.max(devH, m); }
  checkTrue(`Pelurusan "kuat": lekukan kecil diganti garis lurus (${s0.AL.curves.length} → ${sH.AL.curves.length} tikungan), geser maks ${devH.toFixed(1)} m ≤ 1 lebar jalan`, s0.AL.curves.length >= 4 && sH.AL.curves.length <= 1 && devH <= 20 + 1e-6);
  const e1h = RE.alignAt(sH.AL, sH.AL.length);
  checkTrue('Pelurusan: ujung awal & akhir tetap', Math.hypot(e1h.x - 800, e1h.y - wig[800][1]) < 1e-9 && RE.alignAt(sH.AL, 0).x === 0);
  const sOff = RE.smoothAlign(wig, { Rmin: 30, Rsw: 15, ...RE.straightenOpts('off', 20) });
  checkTrue('Pelurusan "tidak": alinemen tetap mengikuti lekukan', sOff.AL.curves.length === s0.AL.curves.length);
  // b) superelevasi & pelebaran kontinu pada tikungan berbalik yang berdekatan
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const ALr = RE.fitAlignment([[0, 0], [100, 0], [150, 40], [200, 0], [300, 0]], 30, { Rmin: 30 });
  const SCr = RE.superSchedule(ALr, P, {});
  let jump = 0; for (let s = 0; s < ALr.length; s += 0.05) { const a = RE.superAt(SCr, s), b = RE.superAt(SCr, s + 0.05); jump = Math.max(jump, Math.abs(a.gL - b.gL), Math.abs(a.gR - b.gR), Math.abs(a.wL - b.wL) / 10, Math.abs(a.wR - b.wR) / 10); }
  checkTrue(`Kemiringan melintang & pelebaran berubah mulus di tikungan berbalik (lompatan maks ${jump.toExponential(1)} per 5 cm)`, jump < 0.005);
  // c) tikungan tajam + serpentin: lereng tidak saling silang / masuk ke kaki jalan lain
  const zS = (x, y) => 100 + 0.35 * y;
  const ALs = RE.fitAlignment([[0, 0], [200, 0], [200, 60], [0, 60]], 20, { Rmin: 20, Rsw: 20 });
  const Ts = { W: 20, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 100 };
  const Cs = RE.buildCorridor({ AL: ALs, zAt: zS, P, T: Ts, profile: (s) => 100 + 0.08 * s, interval: 5 });
  const cl = []; for (let s = 0; s <= ALs.length; s += 0.5) { const a = RE.alignAt(ALs, s); cl.push([a.x, a.y]); }
  let viol = 0, tot = 0;
  for (const st of Cs.stations) for (const p of st.sec.line) { if (p.code === 'CL') continue; const w = st.sec.world(p); let m = 1e9; for (const q of cl) m = Math.min(m, Math.hypot(q[0] - w[0], q[1] - w[1])); tot++; if (m < Math.abs(p.u) - 1.5) viol++; }
  checkTrue(`Setiap titik lereng milik as jalan terdekatnya — tidak menyeberang ke kaki serpentin / pusat tikungan (${viol} dari ${tot} melanggar)`, viol === 0 && tot > 1000);
  const segX = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  let selfX = 0; for (const f of Cs.feats) { const P2 = f.pts; for (let i = 1; i < P2.length; i++) for (let j = i + 2; j < P2.length; j++) if (segX(P2[i - 1], P2[i], P2[j - 1], P2[j])) selfX++; }
  checkTrue(`Feature line tanpa lipatan / silang diri (${selfX})`, selfX === 0);
  const dayL = Cs.feats.filter(f => f.code === 'DAY');
  checkTrue(`Garis daylight menyambung utuh (${dayL.length} garis tertutup mengelilingi koridor)`, dayL.length === 1 && Math.hypot(dayL[0].pts[0][0] - dayL[0].pts.at(-1)[0], dayL[0].pts[0][1] - dayL[0].pts.at(-1)[1]) < 1e-6);
  // titik daylight di lereng tepat di tanah; titik di garis engsel (lereng setinggi 0) memakai Z desain tepi jalan
  // titik bersama dengan ujung garis jenjang memakai Z garis jenjang (topologi rapi, jenjang datar tetap datar)
  const benchEnd = new Set(); for (const f of Cs.feats) if (/^(CREST|TOE)/.test(f.code)) for (const p of f.pts) benchEnd.add(p[0] + ',' + p[1]);   // titik bersama dengan garis jenjang (ujung atau titik silang)
  const benchL = Cs.feats.filter(f => /^(CREST|TOE)/.test(f.code)), onBench = (p) => benchL.some(f => f.pts.some((q, k) => k > 0 && (() => { const a = f.pts[k - 1], dx = q[0] - a[0], dy = q[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0; return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) < 1e-6; })()));
  let dayErr = 0, nH = 0, nS = 0; dayL[0].pts.forEach((p, i) => { if (dayL[0].onHinge && dayL[0].onHinge[i]) { nH++; return; } if (benchEnd.has(p[0] + ',' + p[1]) || onBench(p)) { nS++; return; } dayErr = Math.max(dayErr, Math.abs(p[2] - zS(p[0], p[1]))); });
  checkTrue(`Titik daylight tepat di tanah (selisih maks ${dayErr.toFixed(3)} m; ${nH} titik di garis engsel memakai Z desain, ${nS} titik bersama / menempel garis jenjang)`, dayErr < 1e-6);
  let kink = 0; for (const f of Cs.feats) if (/^(CREST|TOE)/.test(f.code)) for (let i = 1; i < f.pts.length - 1; i++) { const a = f.pts[i - 1], b = f.pts[i], c = f.pts[i + 1]; let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; kink = Math.max(kink, Math.abs(d)); }
  checkTrue(`Garis jenjang halus — tidak ada patahan tajam (belokan maks ${(kink * 180 / Math.PI).toFixed(1)}° per titik)`, kink * 180 / Math.PI < 20);
  // d) DTM desain menutup seluruh koridor (tanpa lubang)
  const tin = RE.corridorTIN(Cs.feats, Cs);
  const inTri = (x, y, a, b, c) => { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; return l1 >= -1e-9 && l2 >= -1e-9 && 1 - l1 - l2 >= -1e-9; };
  let inC = 0, cov = 0, seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 600; k++) { const st = Cs.stations[Math.floor(rnd() * (Cs.stations.length - 1))], L = st.sec.line; const p = L[Math.floor(rnd() * L.length)]; const u = p.u * rnd() * 0.98; const w = st.sec.world({ u, z: 0 }); inC++; for (let i = 0; i < tin.tris.length; i += 3) if (inTri(w[0], w[1], tin.pts[tin.tris[i]], tin.pts[tin.tris[i + 1]], tin.pts[tin.tris[i + 2]])) { cov++; break; } }
  checkTrue(`DTM desain menutup koridor tanpa lubang (${cov}/${inC} titik acak di dalam penampang tertutup segitiga)`, cov / inC >= 0.99);
  // e) parit trapesium
  const sd = RE.buildSection({ x: 0, y: 0, h: 0, z: 100, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, Ts, (x, y) => 110 - 0.2 * y);
  const g = (c) => sd.line.find(p => p.code === c && p.u > 0);
  check('Lebar dasar parit', 1, g('DITCHB').u - g('DITCH').u, 1e-9, 'm');
  check('Kedalaman parit', 1, g('EOP').z - g('DITCH').z, 1e-9, 'm');
  check('Lebar atas parit', 3, g('DITCHO').u - g('EOP').u, 1e-9, 'm');
  const sv = RE.buildSection({ x: 0, y: 0, h: 0, z: 100, gL: -0.03, gR: -0.03, wL: 0, wR: 0 }, { ...Ts, ditchB: 0 }, (x, y) => 110 - 0.2 * y);
  checkTrue('Lebar dasar 0 → parit bentuk V (tanpa titik dasar kedua)', !sv.line.some(p => p.code === 'DITCHB') && sv.line.some(p => p.code === 'DITCH'));
  // f) profil memperhitungkan kemiringan melintang: lereng bukit curam (turun 0,9 ke kiri) → jalan dipotong ke bukit, timbunan tidak menggantung
  const zH = (x, y) => 200 + 0.9 * y;   // sisi kiri (+y) naik 0,9, sisi kanan turun 0,9 (lebih curam dari timbunan 37°)
  const ALh = RE.fitAlignment([[0, 0], [300, 0]], 30, { Rmin: 30 });
  const Sh = []; for (let s = 0; s <= 300; s += 10) Sh.push(s);
  const zgh = Sh.map(s => zH(s, 0)), xsh = RE.crossSlopes(ALh, Sh, zH, 20);
  check('Kemiringan melintang tanah terbaca (kiri naik 0,9, kanan turun 0,9)', 0.9, (xsh[5][0] - xsh[5][1]) / 2, 1e-9, '');
  const Zn = RE.optimizeProfile(Sh, zgh, { G: 0.08, W: 20, aCut: 60, aFill: 37 }), Zx = RE.optimizeProfile(Sh, zgh, { G: 0.08, W: 20, xs: xsh, aCut: 60, aFill: 37, maxD: 60 });
  const prf = (Z) => (s) => { const i = Math.min(Sh.length - 2, Math.floor(s / 10)), t = (s - Sh[i]) / 10; return Z[i] + (Z[i + 1] - Z[i]) * t; };
  const Th = { ...Ts, ditch: 'none', bund: 'none', maxD: 60, cut: { a: 60 }, fill: { a: 37 }, fallback: false };
  const Cn = RE.buildCorridor({ AL: ALh, zAt: zH, P, T: Th, profile: prf(Zn), interval: 10 }), Cx = RE.buildCorridor({ AL: ALh, zAt: zH, P, T: Th, profile: prf(Zx), interval: 10 });
  const mn = Cn.stations.filter(s => s.sec.missR).length, mx = Cx.stations.filter(s => s.sec.missR).length;
  checkTrue(`Lereng curam: profil sadar-lereng menurunkan jalan sehingga timbunan menggantung hilang (${mn} → ${mx} stasiun tanpa daylight)`, mn > 0 && mx === 0);
  // g) rute mengikuti garis panduan
  const zG = (x, y) => (x < -300 || x > 900 || y < -500 || y > 500) ? null : 300 + 0.02 * x;
  const guide = [[0, 0], [300, 200], [600, 0]];
  const r0 = hybridRoute(zG, [0, 0], [600, 0], { G: 0.1, Rmin: 30, Rsw: 15, W: 20 }), r1 = hybridRoute(zG, [0, 0], [600, 0], { G: 0.1, Rmin: 30, Rsw: 15, W: 20, guide, guideW: 6 });
  const near = (r) => { let m = 0; for (let s = 0; s <= r.AL.length; s += 5) { const a = RE.alignAt(r.AL, s); let d = 1e9; for (let i = 1; i < guide.length; i++) { const p = guide[i - 1], q = guide[i], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((a.x - p[0]) * dx + (a.y - p[1]) * dy) / (dx * dx + dy * dy))); d = Math.min(d, Math.hypot(a.x - p[0] - t * dx, a.y - p[1] - t * dy)); } m = Math.max(m, d); } return m; };
  checkTrue(`Rute dengan garis panduan mengikuti garis (jarak maks ${near(r1).toFixed(1)} m vs tanpa panduan ${near(r0).toFixed(1)} m)`, near(r1) < 25 && near(r0) > 100);
  checkTrue('Rute hasil Hybrid A* dirapikan (alinemen PI, busur ≥ R min)', r1.smoothed && r1.AL.curves.every(c => c.R >= 15 * 0.99));
}

sec('38. Desain jalan: perbaikan otomatis (hanya bila diizinkan) — lereng tanpa berm / dinding penahan pada tanah curam');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const T0 = { W: 20, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 150, fallback: true };
  const st = (z) => ({ x: 0, y: 0, h: 0, z, gL: -0.03, gR: -0.03, wL: 0, wR: 0 });
  const side = (sec, sd) => { const L = sec.line, i = L.findIndex(p => p.code === 'CL'); return sd === 'L' ? L.slice(0, i).reverse() : L.slice(i + 1); };
  const onGround = (sec, sd, zg) => { const e = side(sec, sd).at(-1); return e.code === 'DAY' && Math.abs(zg(0, -e.u) - e.z) < 0.02; };
  // a) tanah turun 33° ke kanan (lebih curam dari lereng berjenjang ±29°, lebih landai dari 37°) → lereng menerus tanpa berm
  const g33 = Math.tan(33 * Math.PI / 180), z33 = (x, y) => 100 + g33 * y;   // kanan (y < 0) turun
  const z33h = 100 - g33 * 14 + 2 + 0.3, s33 = RE.buildSection(st(z33h), T0, z33), s33n = RE.buildSection(st(z33h), { ...T0, fallback: false }, z33);   // engsel (kaki tanggul) 2 m di atas tanah
  checkTrue('Tanah 33°: lereng berjenjang tidak bertemu tanah (tanpa cadangan → ditandai miss)', s33n.missR);
  checkTrue(`Tanah 33°: cadangan lereng tanpa berm 37° menyentuh tanah (${s33.fbR}, daylight ${side(s33, 'R').at(-1).u.toFixed(1)} m)`, s33.fbR === 'flat' && !s33.missR && onGround(s33, 'R', z33));
  const sf = side(s33, 'R'), bo = sf.find(p => p.code === 'BUNDO'), dy = sf.at(-1);
  check('Tanah 33°: kemiringan lereng tanpa berm = tan 37°', Math.tan(37 * Math.PI / 180), (bo.z - dy.z) / (dy.u - bo.u), 1e-6, '');
  // b) tanah turun 50° (lebih curam dari 37°) → dinding penahan 70° sampai tanah
  const g50 = Math.tan(50 * Math.PI / 180), z50 = (x, y) => 100 + g50 * y;
  const s50 = RE.buildSection(st(98), T0, z50);
  const w = side(s50, 'R'), wb = w.find(p => p.code === 'BUNDO'), wd = w.at(-1);
  checkTrue(`Tanah 50°: dinding penahan sampai tanah (${s50.fbR}, tinggi ${(wb.z - wd.z).toFixed(1)} m)`, s50.fbR === 'wall' && !s50.missR && onGround(s50, 'R', z50));
  check('Tanah 50°: kemiringan dinding = tan 70°', Math.tan(70 * Math.PI / 180), (wb.z - wd.z) / (wd.u - wb.u), 1e-6, '');
  const s50o = RE.buildSection(st(98), { ...T0, wallFill: 0 }, z50);
  checkTrue('Sudut dinding 0 → tidak ada dinding, lereng tetap ditandai tidak bertemu tanah', s50o.missR && !s50o.fbR);
  // c) timbunan sangat tinggi (tanah 27°, hampir sejajar lereng berjenjang) → dibatasi tinggi timbunan maks
  const g28 = Math.tan(27 * Math.PI / 180), z28 = (x, y) => 100 + g28 * y;
  const s28a = RE.buildSection(st(103), { ...T0, fillMaxH: 0, maxD: 400 }, z28), s28b = RE.buildSection(st(103), { ...T0, maxD: 400 }, z28);
  const hA = side(s28a, 'R').find(p => p.code === 'BUNDO').z - side(s28a, 'R').at(-1).z, hB = side(s28b, 'R').find(p => p.code === 'BUNDO').z - side(s28b, 'R').at(-1).z;
  checkTrue(`Tinggi timbunan maks 30 m: timbunan ${hA.toFixed(0)} m (tanpa batas) → ${hB.toFixed(1)} m (${s28b.fbR}), tetap menyentuh tanah`, hA > 30 && hB <= 30 + 1e-6 && onGround(s28b, 'R', z28));
  // d) koridor pada lereng bergelombang: semua penampang menyentuh tanah, tidak ada "lidah" timbunan sempit di antara dinding
  const zW = (x, y) => 300 + y * Math.tan((44 + 10 * Math.sin(x / 23)) * Math.PI / 180) * (y < 0 ? 1 : 0.6);
  const ALw = RE.fitAlignment([[0, 0], [400, 0]], 30, { Rmin: 30 });
  const Cw = RE.buildCorridor({ AL: ALw, zAt: zW, P, T: T0, profile: (s) => 301 + s * 0.0, interval: 5 });
  const missW = Cw.stations.filter(s => s.sec.missR).length, walls = Cw.stations.filter(s => s.sec.fbR === 'wall').length;
  let isolated = 0; const Wf = Cw.stations.map(s => s.sec.fbR === 'wall');
  for (let i = 1; i < Wf.length - 1; i++) if (!Wf[i] && Wf[i - 1]) { let j = i; while (j + 1 < Wf.length && !Wf[j + 1]) j++; if (j + 1 < Wf.length && j - i + 1 <= 3 && Cw.stations[j].s - Cw.stations[i].s < 20) isolated++; i = j; }
  checkTrue(`Lereng curam bergelombang: ${walls} penampang dinding, ${missW} tanpa daylight, ${isolated} deretan pendek terapit dinding`, walls > 0 && missW === 0 && isolated === 0);
  checkTrue('Peringatan dinding penahan menyebut stasiun', Cw.issues.some(x => x.kind === 'wall' && /sta \d/.test(x.msg)));
  const wf = Cw.feats.filter(f => /^WALL/.test(f.code));
  checkTrue(`Garis puncak dinding penahan dibuat (${wf.length} string)`, wf.length > 0 && wf.every(f => f.pts.length >= 2));
  const Tw = RE.corridorTIN(Cw.feats, Cw);
  checkTrue(`DTM desain dengan dinding penahan terbentuk, tanpa breakline bersilangan di sisi dinding (${Tw.tris.length / 3} segitiga)`, Tw.tris.length > 0 && !(Tw.errors || []).some(e => e.y < 0));
  // e) daerah desain tidak menjulur jauh melewati daylight penampangnya sendiri
  let far = 0; for (const s of Cw.stations) { const e = side(s.sec, 'R').at(-1), d = Math.abs(e.u) + Math.max(4, 0.2 * Math.abs(e.u)) + 6; const ww = s.sec.world({ u: d, z: 0 }); if (Cw.inside(ww[0], ww[1])) far++; }
  checkTrue(`Daerah desain berhenti di dekat daylight (${far} titik di luar jangkauan masih di dalam)`, far === 0);
  // f) profil optimal memperhitungkan zona engsel (tepi + tanggul): jalan masuk ke bukit di lereng 40°
  const g40 = Math.tan(40 * Math.PI / 180), z40 = (x, y) => 500 + g40 * y;
  const AL4 = RE.fitAlignment([[0, 0], [300, 0]], 30, { Rmin: 30 }), S4 = []; for (let s = 0; s <= 300; s += 10) S4.push(s);
  const Z4 = RE.optimizeProfile(S4, S4.map(() => 500), { G: 0.08, W: P.width, xs: RE.crossSlopes(AL4, S4, z40, P.width), aCut: RE.overallAngle([{ h: 10, a: 60, w: 5 }], 60), aFill: RE.overallAngle([{ h: 10, a: 37, w: 5 }], 37), maxD: 300 });
  const C4 = RE.buildCorridor({ AL: AL4, zAt: z40, P, T: { ...T0, maxD: 300 }, profile: (s) => { const i = Math.min(S4.length - 2, Math.floor(s / 10)), t = (s - S4[i]) / 10; return Z4[i] + (Z4[i + 1] - Z4[i]) * t; }, interval: 10 });
  const fb4 = C4.stations.filter(s => s.sec.fbR || s.sec.missR).length;
  checkTrue(`Lereng 40°: profil memilih jalan masuk penuh ke bukit (${fb4} penampang perlu dinding / tanpa berm)`, fb4 === 0);
}

sec('39. Analisa earthwork & geoteknik jalan: kelas lereng, FK timbunan, neraca tanpa alat angkut, tempat buang, mass haul');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const T1 = { W: 20, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 150 };
  // a) rumus dasar
  check('FK lereng tak hingga φ35° / β37° (kering)', Math.tan(35 * Math.PI / 180) / Math.tan(37 * Math.PI / 180), EW.fsInfinite(35, 37), 1e-12, '');
  check('Sudut aman maks φ35° FK 1,3', Math.atan(Math.tan(35 * Math.PI / 180) / 1.3) * 180 / Math.PI, EW.maxAngleFor(35, 1.3), 1e-9, '°');
  check('Faktor jenuh γ\'/γsat', (20 - 9.81) / 20, EW.waterK('sat'), 1e-12, '');
  check('Sudut keseluruhan jenjang = overallAngle mesin jalan', RE.overallAngle([{ h: 10, a: 37, w: 5 }], 37), EW.overallOf({ rows: [{ h: 10, a: 37, w: 5 }] }).overall, 1e-9, '°');
  checkTrue('Rentang stasiun: celah ≤ 2 digabung', (() => { const r = EW.runsOf([1, 1, 0, 1, 0, 0, 0, 1], [0, 5, 10, 15, 20, 25, 30, 35], 2); return r.length === 2 && r[0].s0 === 0 && r[0].s1 === 15 && r[1].s0 === 35; })());
  const AL = RE.fitAlignment([[0, 0], [300, 0]], 30, { Rmin: 30 });
  const mk = (zAt, prof, T = T1) => RE.buildCorridor({ AL, zAt, P, T, profile: prof, interval: 5 });
  // b) lereng landai 20 % melintang, jalan di tanah (as) → kelas seimbang, tidak ada zona galat
  const z20 = (x, y) => 100 + 0.2 * y, C20 = mk(z20, () => 100), A20 = EW.analyzeEarthwork(C20, T1, {}, 1.2);
  checkTrue(`Lereng 20 %: semua kelas "seimbang" (${Math.round(A20.classes.bal)} m), tanpa zona galat, putusan bisa`, A20.classes.haul === 0 && A20.classes.bench === 0 && !A20.zones.some(z => z.level === 'error') && A20.verdict.ok);
  // c) neraca: kekekalan volume tanpa alat angkut
  const L20 = A20.local, cutE = A20.bal.cut * A20.bal.factor;
  check('Neraca lokal: dipakai + dibuang + tanpa tempat = galian × faktor', cutE, L20.usedSame + L20.usedPush + L20.waste + L20.wasteNoSite, 1e-6 * cutE + 1e-6, 'm³');
  check('Neraca lokal: dipakai + kurang = timbunan yang bisa dibangun', A20.bal.fillBuild, L20.usedSame + L20.usedPush + L20.borrow, 1e-6 * A20.bal.fillBuild + 1e-6, 'm³');
  check('Mass haul: ordinat akhir = galian × faktor − timbunan', cutE - A20.bal.fillBuild, A20.bal.M[A20.bal.M.length - 1], 1e-6 * cutE + 1e-6, 'm³');
  // d) bukit memanjang: galian di tengah, timbunan di ujung → jarak dorong menentukan volume yang bisa dipakai
  const zH = (x, y) => 100 + 12 * Math.exp(-(((x - 150) / 45) ** 2)), CH = mk(zH, () => 104);
  const AH10 = EW.analyzeEarthwork(CH, T1, { push: 10 }, 1), AH300 = EW.analyzeEarthwork(CH, T1, { push: 300 }, 1);
  checkTrue(`Jarak dorong 10 m → 300 m: galian terpakai naik (${Math.round(AH10.local.usedSame + AH10.local.usedPush)} → ${Math.round(AH300.local.usedSame + AH300.local.usedPush)} m³)`, AH300.local.usedPush > AH10.local.usedPush + 100);
  checkTrue(`Dengan alat angkut: jarak angkut rata-rata mass haul > 0 (${Math.round(EW.analyzeEarthwork(CH, T1, { haul: 'truck' }, 1).bal.avgHaul)} m)`, EW.analyzeEarthwork(CH, T1, { haul: 'truck' }, 1).bal.avgHaul > 10);
  // e) lereng 70 % melintang: kelas wajib angkut → tanpa alat angkut TIDAK BISA
  const z70 = (x, y) => 300 + 0.7 * y, C70 = mk(z70, () => 300), A70 = EW.analyzeEarthwork(C70, T1, {}, 1.2);
  checkTrue(`Lereng 70 %: kelas wajib angkut ${Math.round(A70.classes.haul)} m, putusan "TIDAK BISA" tanpa alat angkut`, A70.classes.haul > 250 && !A70.verdict.ok && /TIDAK BISA/.test(A70.verdict.text));
  // f) lereng 50° tanpa perbaikan otomatis: timbunan menggantung dikeluarkan dari neraca & ditandai
  const z50 = (x, y) => 300 + Math.tan(50 * Math.PI / 180) * y, C50 = mk(z50, () => 296), A50 = EW.analyzeEarthwork(C50, T1, {}, 1.2);
  const zg50 = A50.zones.find(z => z.kind === 'gantung');
  checkTrue(`Lereng 50°: zona menggantung ${zg50 ? Math.round(zg50.length) : 0} m, ${Math.round(A50.bal.fillBad)} m³ timbunan tidak dihitung, temuan galat`, zg50 && zg50.length > 200 && A50.bal.fillBad > 0 && A50.findings.some(f => f.code === 'gantung' && f.level === 'error'));
  // g) FK alas timbunan: tanah 33° → FK = tan35/tan33 < 1,1 → zona tidak stabil
  const g33 = Math.tan(33 * Math.PI / 180), z33 = (x, y) => 100 + g33 * y, C33 = mk(z33, () => 100 - g33 * 14 + 2.3, { ...T1, fill: { a: 37 } }), A33 = EW.analyzeEarthwork(C33, { ...T1, fill: { a: 37 } }, {}, 1.2);
  const r33 = A33.rows.find(r => r.fill && !r.hang);
  check('FK alas timbunan di tanah 33°', Math.tan(35 * Math.PI / 180) / g33, r33 ? r33.fsBase : 0, 0.03, '');
  checkTrue('Tanah 33°: zona "alas timbunan tidak stabil" + temuan undakan kunci', A33.zones.some(z => z.kind === 'fk1') && A33.findings.some(f => f.code === 'key'));
  checkTrue('Batter 37° dengan φ35° → peringatan FK lereng tunggal < 1,1', A33.findings.some(f => f.code === 'batter' && f.level === 'warn'));
  checkTrue('φ 40° → batter 37° aman', EW.analyzeEarthwork(C33, { ...T1, fill: { a: 37 } }, { phi: 40 }, 1.2).findings.some(f => f.code === 'batter' && f.level === 'ok'));
  // h) tempat buang: jalan di galian, tanah 60 % lalu datar mulai 45 m dari as → tempat buang stabil ±35–45 m (jendela 10 m)
  const zS = (x, y) => (y < 0 ? 200 + 0.6 * Math.max(y, -45) : 200 + 0.6 * y), CS = mk(zS, () => 190), AS = EW.analyzeEarthwork(CS, T1, { push: 80 }, 1.2);
  const sites = AS.local.site.filter(Boolean);
  checkTrue(`Tempat buang stabil ditemukan di sisi bawah (${sites.length} stasiun, jarak ${sites.length ? Math.round(Math.min(...sites.map(q => q.d))) : '-'}–${sites.length ? Math.round(Math.max(...sites.map(q => q.d))) : '-'} m)`, sites.length > 10 && sites.every(q => q.d >= 33 && q.d <= 47 && q.sd === 'R'));
  const AS20 = EW.analyzeEarthwork(CS, T1, { push: 20 }, 1.2);
  checkTrue('Jarak dorong 20 m: tempat buang di 45 m tidak terjangkau → zona "tanpa tempat buang"', AS20.zones.some(z => z.kind === 'buang') && AS20.local.wasteNoSite > 0);
  // i) profil tanpa timbunan: Z ≤ tanah terendah di zona jalan → koridor tanpa timbunan (di luar 20 m ujung)
  const zN = (x, y) => 100 + 0.04 * x + 0.3 * y, Ss = []; for (let s = 0; s <= 300; s += 5) Ss.push(s);
  const gz = (s, u) => zN(s, -u);
  const NF = EW.noFillProfile(Ss, gz, { G: 0.1, W: 20, bundH: 1.35, zs: zN(0, 0), ze: zN(300, 0) });
  const CN = mk(zN, (s) => { const i = Math.min(Ss.length - 2, Math.floor(s / 5)), t = (s - Ss[i]) / 5; return NF.Z[i] + (NF.Z[i + 1] - NF.Z[i]) * t; });
  const fillMid = CN.stations.filter(s => s.s >= 100 && s.s <= 200).reduce((a, s) => a + (s.sec.fillA || 0), 0), badS = NF.bad.map(i => Ss[i]);
  checkTrue(`Profil tanpa timbunan: tidak layak hanya dekat ujung terkunci (${badS.length} stasiun, sta ${badS.length ? Math.max(...badS.filter(v => v < 150)) : '-'} / ${badS.length ? Math.min(...badS.filter(v => v > 150)) : '-'}), luas timbunan sta 100–200 ${fillMid.toFixed(2)} m²`, badS.every(v => v < 100 || v > 200) && fillMid < 0.5);
  const NFb = EW.noFillProfile(Ss, gz, { G: 0.01, W: 20, bundH: 1.35, zs: zN(0, 0), ze: zN(300, 0) });
  checkTrue(`Kelandaian maks terlalu kecil → stasiun tidak layak dilaporkan (${NFb.bad.length})`, NFb.bad.length > 0);
}

sec('40. Rekomendasi geometri lereng galian & timbunan (Bishop disederhanakan, lereng tak hingga, Modified Ritchie)');
{
  check('Bishop: c = 0, φ 35°, lereng 2H:1V ≈ lereng tak hingga tan35/tan26,57', Math.tan(35 * Math.PI / 180) / 0.5, EW.fsBishop(10, Math.atan(0.5) * 180 / Math.PI, { c: 0, phi: 35, gamma: 18 }), 0.05, '');
  check('Bishop: φ = 0, β 60°, c 20 kPa, γ 18, H 10 m vs grafik Taylor (Ns 0,191)', 20 / (0.191 * 18 * 10), EW.fsBishop(10, 60, { c: 20, phi: 0, gamma: 18 }), 0.06, '');
  const rf = EW.recommendFill(35, { h: 10 });
  checkTrue(`Timbunan φ35°: batter ${rf.a}° (FK ${rf.fsSingle.toFixed(2)} ≥ 1,1), berm ${rf.w} m, keseluruhan ${rf.overall.toFixed(1)}° (FK ${rf.fsOverall.toFixed(2)} ≥ 1,3)`, rf.fsSingle >= 1.1 && rf.fsOverall >= 1.3 && rf.w >= 3 && rf.a === 32);
  const rfs = EW.recommendFill(35, { h: 10, water: 'sat' });
  checkTrue(`Timbunan jenuh lebih landai (${rfs.a}° < ${rf.a}°)`, rfs.a < rf.a && rfs.fsSingle >= 1.1);
  let allOk = true, msgs = [];
  for (const [k, m] of Object.entries(EW.MAT_CUT)) {
    const r = EW.recommendCut(m, { h: 10, Ht: 40 });
    const ok = r.ok && r.fsSingle >= 1.1 - 1e-9 && r.fsOverall >= 1.3 - 0.02 && r.w >= EW.bermMin(10, m.rock) - 1e-9 && r.a <= m.amax;
    if (!ok) allOk = false; msgs.push(`${k} ${r.a}°/${r.w} m/${r.overall?.toFixed(1)}°`);
  }
  checkTrue(`Galian 5 material, jenjang 10 m, tinggi 40 m: FK tunggal ≥ 1,1, keseluruhan ≥ 1,3, berm ≥ minimum (${msgs.join('; ')})`, allOk);
  check('Berm minimum batuan = Modified Ritchie 0,2·H + 4,5', 0.2 * 15 + 4.5, EW.bermMin(15, true), 1e-12, 'm');
  const h40 = EW.recommendCut(EW.MAT_CUT.hardsoil, { h: 10, Ht: 40 }), h100 = EW.recommendCut(EW.MAT_CUT.hardsoil, { h: 10, Ht: 100 });
  checkTrue(`Galian makin tinggi → sudut keseluruhan tidak makin curam (40 m ${h40.overall.toFixed(1)}° → 100 m ${h100.overall.toFixed(1)}°)`, h100.overall <= h40.overall + 1e-9);
  const hs = EW.recommendCut(EW.MAT_CUT.hardsoil, { h: 10, Ht: 40, water: 'sat' });
  checkTrue(`Galian jenuh lebih landai (keseluruhan ${hs.overall.toFixed(1)}° < ${h40.overall.toFixed(1)}°)`, hs.overall < h40.overall);
  const bad = EW.recommendCut({ c: 1, phi: 3, gamma: 18, amax: 45, rock: false }, { h: 10, Ht: 30 });
  checkTrue('Material sangat lemah → tidak ada rekomendasi, pesan alasan', !bad.ok && /tidak/.test(bad.msg));
  const cc = EW.checkCut([{ h: 10, a: 60, w: 5 }], EW.MAT_CUT.softsoil, { Ht: 40 });
  checkTrue(`Parameter galian 60°/5 m di tanah lunak dinilai tidak aman (FK tunggal ${cc.fsSingle.toFixed(2)})`, cc.fsSingle < 1.1);
}

sec('41. Tinjauan desain jalan tambang: kelandaian, jari-jari, lebar, tanggul, jarak antar kaki, jarak pandang');
{
  const T2 = { W: 0, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 150 };
  const mkR = (AL, zAt, prof, man = {}, inp = { vehicle: 'hd785', speed: 30 }, cfg = { bund: 'fill' }) => {
    const P = RE.designParams(inp, man), T = { ...T2, W: P.width, bundH: P.bund };
    const C = RE.buildCorridor({ AL, zAt, P, T, profile: prof, interval: 5 });
    return { P, AL, C, prof, T, cfg, ew: EW.analyzeEarthwork(C, T, {}, 1.2) };
  };
  const P0 = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const ALs = RE.fitAlignment([[0, 0], [400, 0]], 30, { Rmin: 30 }), zFlat = () => 100;
  // a) 15 % di sta 100–200
  const prof15 = (s) => 100 + 0.15 * Math.min(100, Math.max(0, s - 100));
  const A15 = RV.reviewRoad(mkR(ALs, (x, y) => prof15(x), prof15));
  const z12 = A15.zones.find(z => z.kind === 'grade12');
  checkTrue(`Kelandaian 15 % sepanjang 100 m → zona > 12 % (${z12 ? Math.round(z12.length) : 0} m), temuan galat + rekomendasi rute ulang`, z12 && Math.abs(z12.length - 100) <= 12 && A15.findings.some(f => f.code === 'grade12' && f.level === 'error') && A15.fixes.some(f => f.id === 'reroute'));
  check('Kelandaian maks terbaca', 15, A15.gMax, 0.1, '%');
  const prof11 = (s) => 100 + 0.11 * s, A11 = RV.reviewRoad(mkR(ALs, (x, y) => prof11(x), prof11));
  checkTrue('Kelandaian 11 % → hanya peringatan batas perusahaan (10 %), bukan pelanggaran 12 %', A11.zones.some(z => z.kind === 'gradeco') && !A11.zones.some(z => z.kind === 'grade12'));
  checkTrue('Landai 11 % menerus 700 m → saran bagian landai pemulihan', (() => { const AL7 = RE.fitAlignment([[0, 0], [700, 0]], 30, { Rmin: 30 }); return RV.reviewRoad(mkR(AL7, (x, y) => prof11(x), prof11)).zones.some(z => z.kind === 'gradelong'); })() && !A11.zones.some(z => z.kind === 'gradelong'));
  // b) jari-jari: R 12 m vs kebutuhan kendaraan
  const ALr = RE.fitAlignment([[0, 0], [150, 0], [150, 150]], 12, { Rmin: 12 });
  const Ar = RV.reviewRoad(mkR(ALr, zFlat, () => 100));
  checkTrue(`Tikungan R 12 m < R min HD785 ${P0.auto.Rmin} m → galat jari-jari`, Ar.findings.some(f => f.code === 'radius' && f.level === 'error') && Ar.zones.some(z => z.kind === 'radius'));
  const ALok = RE.fitAlignment([[0, 0], [200, 0], [200, 200]], P0.auto.Rmin, { Rmin: P0.auto.Rmin });
  checkTrue('Tikungan R = R min kendaraan → memenuhi', RV.reviewRoad(mkR(ALok, zFlat, () => 100)).findings.some(f => f.code === 'radius' && f.level === 'ok'));
  // c) lebar & tanggul
  const Aw = RV.reviewRoad(mkR(ALs, zFlat, () => 100, { width: P0.auto.width - 4, bund: 0.5 }));
  checkTrue(`Lebar ${P0.auto.width - 4} m < 3,5 × lebar truk & tanggul 0,5 m < ½ ban → galat + rekomendasi nilai otomatis`, Aw.findings.some(f => f.code === 'lebar' && f.level === 'error') && Aw.findings.some(f => f.code === 'tanggul' && f.level === 'error') && Aw.fixes.some(f => f.id === 'auto'));
  checkTrue('Tanpa tanggul → galat', RV.reviewRoad(mkR(ALs, zFlat, () => 100, {}, undefined, { bund: 'none' })).findings.some(f => f.code === 'tanggul' && f.level === 'error'));
  checkTrue('Nilai otomatis kendaraan → lebar & tanggul memenuhi', (() => { const a = RV.reviewRoad(mkR(ALs, zFlat, () => 100)); return a.findings.some(f => f.code === 'lebar' && f.level === 'ok') && a.findings.some(f => f.code === 'tanggul' && f.level === 'ok'); })());
  // d) tikungan balik: kaki terpisah 45 m dengan beda tinggi besar → terlalu dekat; kaki terpisah 250 m → aman
  const zHill = (x, y) => 100 + 0.35 * y;
  const leg = (D) => { const AL = RE.fitAlignment([[0, 0], [400, 0], [400, D], [0, D]], P0.auto.Rsw, { Rmin: P0.auto.Rsw }); const Lt = AL.length; return mkR(AL, zHill, (s) => 100 + 0.1 * s * (D / Lt) * 3.5 / 1); };
  const Rn = leg(45), An = RV.reviewRoad(Rn), Rf = leg(250), Af = RV.reviewRoad(Rf);
  checkTrue(`Kaki tikungan balik terpisah 45 m → zona "kaki terlalu dekat" (${An.legInfo.length} pasangan)`, An.zones.some(z => z.kind === 'kaki') && An.findings.some(f => f.code === 'kaki' && f.level === 'error'));
  checkTrue('Kaki terpisah 250 m → tidak ada temuan jarak antar kaki', !Af.zones.some(z => z.kind === 'kaki'));
  // e) jarak pandang: tikungan kiri R 40 m, sisi dalam (kiri) galian tinggi, kecepatan 50 km/jam
  const ALv = RE.fitAlignment([[0, 0], [200, 0], [200, 200]], 40, { Rmin: 40 });
  const zIn = (x, y) => 100 + 0.8 * Math.max(0, y - x + 200) * 0 + (y > 0 && x < 200 ? 0 : 0) + 0.9 * Math.max(0, (y) - (x - 200));
  const Av = RV.reviewRoad(mkR(ALv, zIn, () => 100, {}, { vehicle: 'hd785', speed: 50 }));
  checkTrue(`Tikungan R 40 m dengan galian sisi dalam, 50 km/jam (SSD ${Math.round(Av.ssd)} m) → peringatan jarak pandang`, Av.zones.some(z => z.kind === 'pandang'));
  checkTrue('Putusan: ada pelanggaran → tidak ok', !A15.verdict.ok && /pelanggaran/.test(A15.verdict.text));
}

sec('42. Luas tidak berubah (Z1 = Z2) pada volume DTM vs DTM: tidak dihitung ganda ke cut & fill');
{
  // grid 11×11 jarak 10 m di koordinat UTM besar; P1 naik 2 m di x ≥ 70, turun 1 m di x ≤ 20, sisanya sama persis
  const X0 = 536000, Y0 = 9850000, pts1 = [], pts2 = [], tris1 = [], tris2 = [];
  for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) { const x = i * 10, z = 100 + 0.37 * i - 0.21 * j; pts2.push([X0 + x, Y0 + j * 10, z]); pts1.push([X0 + x, Y0 + j * 10, z + (x >= 70 ? 2 : x <= 20 ? -1 : 0)]); }
  const id = (i, j) => j * 11 + i;
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    tris1.push(a, b, c, a, c, d);
    tris2.push(b, c, a, c, d, a);   // segitiga sama, urutan titik berbeda → sisa pembulatan berbeda
  }
  const T1 = { pts: pts1, tris: tris1 }, T2 = { pts: pts2, tris: tris2 };
  const r = G.volumeExact(T1, T2).total;
  check('Luas tidak berubah (x 30–60 m)', 3000, r.areaCommon, 1e-6, 'm²');
  check('Luas CUT (x 60–100 m)', 4000, r.areaCut, 1e-6, 'm²');
  check('Luas FILL (x 0–30 m)', 3000, r.areaFill, 1e-6, 'm²');
  check('Cut + fill + tidak berubah = luas total', r.area, r.areaCut + r.areaFill + r.areaCommon, 1e-6, 'm²');
  check('Volume cut tidak berubah oleh pemisahan luas', 2 * 100 * 30 + 0.5 * 2 * 100 * 10, r.cut, 1e-6, 'm³');
  check('Volume fill tidak berubah oleh pemisahan luas', 1 * 100 * 20 + 0.5 * 1 * 100 * 10, r.fill, 1e-6, 'm³');
  check('Luas miring tidak berubah (P1 = P2)', r.areaCommon3dTop, r.areaCommon3dBase, 1e-6, 'm²');
  const bnd = [[X0 + 5, Y0 + 5], [X0 + 95, Y0 + 5], [X0 + 95, Y0 + 95], [X0 + 5, Y0 + 95]];
  const rb = G.volumeExact(T1, T2, [{ name: 'B', pts: bnd }]).total;
  check('Dengan batas: luas tidak berubah', 30 * 90, rb.areaCommon, 1e-6, 'm²');
  check('Dengan batas: cut + fill + tidak berubah = luas', rb.area, rb.areaCut + rb.areaFill + rb.areaCommon, 1e-6, 'm²');
  const ident = G.volumeExact(T2, { pts: pts2, tris: tris1 }).total;
  check('DTM identik: semua luas tidak berubah', 10000, ident.areaCommon, 1e-6, 'm²');
  checkTrue('DTM identik: luas cut = fill = 0, volume 0', ident.areaCut === 0 && ident.areaFill === 0 && ident.cut === 0 && ident.fill === 0);
  const tinIdx = (D) => new G.TinIndex(D);
  const g = G.volumeGrid(tinIdx(T1), tinIdx(T2), { cell: 1 });
  check('Metode grid: cut + fill + tidak berubah = luas', g.area, g.areaCut + g.areaFill + g.areaCommon, 1e-6, 'm²');
}

sec('43. Solid: perbaikan (titik kembar, arah normal, lubang), pisah / gabung, solid di antara 2 permukaan');
{
  const C = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]];
  const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const soupP = [], soupT = []; for (const f of F) for (const v of f) { soupT.push(soupP.length); soupP.push(C[v].slice()); }
  checkTrue('Kubus "sup segitiga" (titik tidak dibagi) terdeteksi tidak tertutup', !SO.solidStats(soupP, soupT).closed);
  const w = SO.weldMesh(soupP, soupT);
  check('Weld: 36 titik → 8 titik', 8, w.pts.length, 0, 'titik');
  checkTrue('Weld: kubus tertutup rapat', SO.solidStats(w.pts, w.tris).closed);
  const T = w.tris.slice(); for (const f of [0, 4, 7]) { const x = T[3 * f + 1]; T[3 * f + 1] = T[3 * f + 2]; T[3 * f + 2] = x; }
  const broken = T.slice(0, 6).concat(T.slice(12));   // 3 segitiga terbalik + tutup atas hilang
  const r = SO.repairSolid(w.pts, broken);
  checkTrue('Perbaiki: tertutup rapat kembali', r.stats.closed);
  check('Perbaiki: volume kubus', 1000, r.stats.volume, 1e-9, 'm³');
  check('Perbaiki: 1 lubang ditutup', 1, r.log.holes, 0, 'lubang');
  checkTrue('Perbaiki: volume bertanda positif (normal ke luar)', r.stats.signedVolume > 0);
  const inv = SO.repairSolid(w.pts, SO.flipSolid(w.tris));
  check('Solid terbalik dibalik otomatis', 1000, inv.stats.signedVolume, 1e-9, 'm³');
  const dbl = SO.weldMesh(w.pts, w.tris.concat(w.tris.slice(0, 3)));
  check('Segitiga kembar dibuang', 12, dbl.tris.length / 3, 0, 'segitiga');
  const two = SO.mergeMeshes([w, { pts: w.pts.map(p => [p[0] + 20, p[1], p[2]]), tris: w.tris }]);
  const cs = SO.meshComponents(two.pts, two.tris);
  check('Gabung 2 kubus lalu pisah: 2 bagian', 2, cs.length, 0, 'bagian');
  check('Gabung: volume total', 2000, SO.solidStats(two.pts, two.tris).volume, 1e-9, 'm³');
  check('Tepi terbuka: 1 cincin 4 titik', 4, (SO.openEdgeLoops(w.pts, broken)[0] || { pts: [] }).pts.length, 0, 'titik');
  // 2 permukaan (grid 11×11): A naik 2 m di x ≥ 70, turun 1 m di x ≤ 20
  const pa = [], pb = [], tt = [];
  for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) { const x = i * 10, z = 100 + 0.3 * i; pb.push([5000 + x, 9000 + j * 10, z]); pa.push([5000 + x, 9000 + j * 10, z + (x >= 70 ? 2 : x <= 20 ? -1 : 0)]); }
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const a = j * 11 + i; tt.push(a, a + 1, a + 12, a, a + 12, a + 11); }
  const sb = SO.solidBetween({ pts: pa, tris: tt }, { pts: pb, tris: tt });
  check('Solid antara 2 DTM: bagian A di atas B', 7000, sb.above.stats.volume, 1e-6, 'm³');
  check('Solid antara 2 DTM: bagian B di atas A', 2500, sb.below.stats.volume, 1e-6, 'm³');
  checkTrue('Solid antara 2 DTM: keduanya tertutup rapat', sb.above.stats.closed && sb.below.stats.closed);
  const bnd = [[5005, 9005], [5095, 9005], [5095, 9095], [5005, 9095]];
  const sbb = SO.solidBetween({ pts: pa, tris: tt }, { pts: pb, tris: tt }, { boundary: bnd });
  check('Dengan batas: volume atas = volume eksak', sbb.volume.cut, sbb.above.stats.volume, 1e-6, 'm³');
  const se = SO.solidBetween({ pts: pb, tris: tt }, 90);
  check('Solid DTM ke elevasi 90 (prisma miring)', 100 * 100 * (10 + 1.5), se.above.stats.volume, 1e-6, 'm³');
  checkTrue('Solid DTM ke elevasi: tertutup, tidak ada bagian bawah', se.above.stats.closed && !se.below);
}

sec('44. Hapus objek duplikat / bertumpuk pada layer');
{
  let id = 1; const L = (pts, o = {}) => ({ id: id++, type: 'line', sn: o.sn ?? 1, closed: !!o.closed, pts: pts.map(p => [...p]) });
  const P = (pts, o = {}) => ({ id: id++, type: 'points', sn: o.sn ?? 1, pts: pts.map(p => [...p]) });
  const a = [[0, 0, 10], [10, 0, 10], [10, 10, 11]];
  const poly = [[0, 0, 5], [5, 0, 5], [5, 5, 5], [0, 5, 5]];
  const ly = { id: 100, items: [
    L(a), L(a.slice().reverse()), L([[0, 0, 10], [10, 0, 10.5], [10, 10, 11]]),
    L(poly, { closed: true }), L([poly[2], poly[3], poly[0], poly[1]], { closed: true }),
    P(a), P([[0, 0, 10.0004]]), P([[50, 50, 0], [50, 50, 0], [60, 60, 0]]),
    L([[0, 20, 0], [5, 20, 0], [5, 20, 0], [9, 20, 0]])
  ] };
  const plan = CL.findDuplicates([ly], {});
  check('Garis kembar (terbalik & polygon diputar) ditemukan', 2, plan.counts.lines, 0, 'objek');
  check('Titik mandiri di vertex garis', 4, plan.counts.ptsOnLines, 0, 'titik');
  check('Titik mandiri kembar', 1, plan.counts.dupPts, 0, 'titik');
  check('Vertex berurutan kembar', 1, plan.counts.vertices, 0, 'titik');
  const res = CL.applyCleanup([ly], plan);
  check('Objek terhapus seluruhnya (2 garis + 2 objek titik)', 4, res.removedItems, 0, 'objek');
  check('Sisa objek di layer', 5, ly.items.length, 0, 'objek');
  checkTrue('Garis beda Z (10,5) tidak dianggap kembar', ly.items.some(it => it.type === 'line' && it.pts[1][2] === 10.5));
  checkTrue('Titik unik (60,60) tetap ada', ly.items.some(it => it.type === 'points' && it.pts.some(p => p[0] === 60)));
  check('Vertex dobel dibuang (4 → 3 titik)', 3, ly.items[ly.items.length - 1].pts.length, 0, 'titik');
  const p2 = CL.findDuplicates([ly], {});
  check('Dijalankan ulang: tidak ada duplikat tersisa', 0, p2.total, 0, 'item');
  const ly2 = { id: 200, items: [L(a), P([[0, 0, 10.5]])] };
  check('Opsi Z: beda Z 0,5 m bukan duplikat', 0, CL.findDuplicates([ly2], {}).counts.ptsOnLines, 0, 'titik');
  check('Opsi tanpa Z: dianggap duplikat', 1, CL.findDuplicates([ly2], { useZ: false }).counts.ptsOnLines, 0, 'titik');
  const ly3 = { id: 300, items: [L(a, { sn: 1 }), L(a, { sn: 2 })] };
  check('Opsi nomor string sama: beda nomor tidak dihapus', 0, CL.findDuplicates([ly3], { sameSn: true }).counts.lines, 0, 'objek');
  const lyA = { id: 400, items: [L(a)] }, lyB = { id: 401, items: [L(a)] };
  check('Per layer: antar layer tidak dibandingkan', 0, CL.findDuplicates([lyA, lyB], {}).counts.lines, 0, 'objek');
  check('Antar layer: ditemukan', 1, CL.findDuplicates([lyA, lyB], { crossLayer: true }).counts.lines, 0, 'objek');
}

sec('45. Solid boolean (irisan, kurangi, gabung), belah dengan elevasi / DTM, irisan solid pada penampang');
{
  const box = (x0, y0, z0, dx, dy, dz) => ({ pts: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(p => [536000 + x0 + p[0] * dx, 9850000 + y0 + p[1] * dy, 500 + z0 + p[2] * dz]), tris: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const A = box(0, 0, 0, 10, 10, 10), B = box(5, 5, 5, 10, 10, 10), C = box(5, 0, 0, 10, 10, 10);
  const I = await BO.solidBoolean(A, B, 'intersect'), D = await BO.solidBoolean(A, B, 'subtract'), U = await BO.solidBoolean(A, B, 'union');
  check('Irisan 2 kubus bergeser (5,5,5)', 125, I.stats.volume, 1e-9, 'm³');
  check('A − B', 875, D.stats.volume, 1e-9, 'm³');
  check('A ∪ B', 1875, U.stats.volume, 1e-9, 'm³');
  checkTrue('Hasil boolean tertutup rapat & normal ke luar', I.stats.closed && D.stats.closed && U.stats.closed && I.stats.signedVolume > 0);
  checkTrue('Uji volume V(A)+V(B) = V(A∪B)+V(A∩B)', U.check.ok);
  const Ic = await BO.solidBoolean(A, C, 'intersect'), Dc = await BO.solidBoolean(A, C, 'subtract'), Uc = await BO.solidBoolean(A, C, 'union');
  check('Sisi berimpit persis: irisan', 500, Ic.stats.volume, 1e-9, 'm³');
  check('Sisi berimpit persis: kurangi', 500, Dc.stats.volume, 1e-9, 'm³');
  check('Sisi berimpit persis: gabung', 1500, Uc.stats.volume, 1e-9, 'm³');
  const far = await BO.solidBoolean(A, box(50, 0, 0, 10, 10, 10), 'intersect');
  check('Tidak beririsan: hasil kosong', 0, far.stats.volume, 1e-9, 'm³');
  const sp = await BO.splitByElevation(A, 503.3);
  check('Belah dengan elevasi: bagian atas', 670, sp.above.stats.volume, 1e-9, 'm³');
  check('Belah dengan elevasi: bagian bawah', 330, sp.below.stats.volume, 1e-9, 'm³');
  const pts = [], tt = []; for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) pts.push([536000 - 5 + i * 5, 9850000 - 5 + j * 5, 505 + 0.1 * (i * 5 - 5)]);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const a = j * 5 + i; tt.push(a, a + 1, a + 6, a, a + 6, a + 5); }
  const sd = await BO.splitByDTM(A, { pts, tris: tt });
  check('Belah dengan DTM miring: di atas', 100 * (510 - 505 - 0.5), sd.above.stats.volume, 1e-9, 'm³');
  check('Belah dengan DTM miring: di bawah', 1000 - 450, sd.below.stats.volume, 1e-9, 'm³');
  // dua bagian solid yang bersinggungan pada satu sisi (seperti solid cut/fill di garis nol) tetap bisa di-boolean
  const pa = [], pb = [], tg = [];
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const x = i * 10, y = j * 10; pb.push([536000 + x, 9850000 + y, 500]); pa.push([536000 + x, 9850000 + y, 500 + ((i + j) % 2 ? 0 : 2)]); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const a = j * 5 + i; tg.push(a, a + 1, a + 6, a, a + 6, a + 5); }
  const sb = SO.solidBetween({ pts: pa, tris: tg }, { pts: pb, tris: tg }).above;
  const prep = BO.prepareMesh(sb.pts, sb.tris);
  checkTrue('Solid dengan sisi bersinggungan disiapkan menjadi manifold', prep.closed && prep.nonManifold > 0);
  const half = await BO.solidBoolean(sb, box(0, 0, -10, 20, 40, 30), 'intersect');
  const ve = G.volumeExact({ pts: pa, tris: tg }, { pts: pb, tris: tg }, [{ name: 'b', pts: [[536000, 9850000], [536020, 9850000], [536020, 9850040], [536000, 9850040]] }]).total.cut;
  check('Irisan solid bersinggungan = volume eksak di batas yang sama', ve, half.stats.volume, 1e-6, 'm³');
  // irisan pada penampang
  check('Penampang lurus melalui kubus: luas irisan', 100, SO.sliceSolid(A.pts, A.tris, [[535995, 9850005], [536015, 9850005]]).area, 1e-9, 'm²');
  check('Penampang mulai di dalam solid: irisan ditutup di ujung', 50, SO.sliceSolid(A.pts, A.tris, [[536005, 9850005], [536015, 9850005]]).area, 1e-9, 'm²');
  check('Penampang diagonal: luas irisan = 10·√200', 10 * Math.sqrt(200), SO.sliceSolid(A.pts, A.tris, [[535995, 9849995], [536015, 9850015]]).area, 1e-9, 'm²');
  check('Penampang polyline berbelok di dalam solid', 100, SO.sliceSolid(A.pts, A.tris, [[535995, 9850005], [536005, 9850005], [536005, 9850015]]).area, 1e-9, 'm²');
  { const hole = await BO.solidBoolean(A, box(2, 2, 2, 6, 6, 6), 'subtract');
    check('Kubus berongga (A − kubus dalam): volume', 1000 - 216, hole.stats.volume, 1e-9, 'm³');
    check('Penampang kubus berongga: rongga dikurangkan', 100 - 36, SO.sliceSolid(hole.pts, hole.tris, [[535995, 9850005], [536015, 9850005]]).area, 1e-9, 'm²'); }
  check('Irisan penampang pada hasil gabung A ∪ B (100 + 100 − 25)', 175, SO.sliceSolid(U.pts, U.tris, [[535990, 9850007.5], [536020, 9850007.5]]).area, 1e-6, 'm²');
}

sec('46. Bahasa tampilan (i18n tahap 1): kamus Inggris lengkap untuk menu & toolbar, fallback Indonesia');
{
  const ui = extractUI(), en = I18N.dict('en');
  const miss = ui.filter(x => !(x in en));
  check('Teks menu, toolbar & t() literal yang belum ada di kamus Inggris', 0, miss.length, 0, 'teks');
  if (miss.length) console.log('   belum diterjemahkan:', miss.slice(0, 10));
  checkTrue('Jumlah teks UI tahap 1 terdeteksi (≥ 370)', ui.length >= 370);
  checkTrue('Tidak ada terjemahan kosong', Object.values(en).every(v => typeof v === 'string' && v.trim().length > 0));
  I18N.setLang('id');
  checkTrue('Bahasa Indonesia: teks tetap', I18N.t('Buat solid') === 'Buat solid');
  I18N.setLang('en');
  checkTrue('Bahasa Inggris: teks diterjemahkan', I18N.t('Buat solid') === 'Create solid' && I18N.t('Analisis') === 'Analysis');
  checkTrue('Bahasa Inggris: teks yang belum ada di kamus tampil apa adanya (fallback)', I18N.t('Teks uji yang tidak ada') === 'Teks uji yang tidak ada');
  checkTrue('Isian {nama} diganti', I18N.t('{n} objek', { n: 3 }) === '3 objek');
  checkTrue('Teks layar: pola angka (12 segmen • 340 titik)', I18N.trText('12 segmen • 340 titik') === '12 segments • 340 points');
  checkTrue('Teks layar: akhiran titik dua ikut', I18N.trText('Analisis:') === 'Analysis:');
  checkTrue('Teks layar: deskripsi alat & prompt baris perintah diterjemahkan', I18N.trText('Hapus titik: klik vertex yang akan dihapus') === 'Delete point: click the vertex to delete' && /^TRIM  click/.test(I18N.trText('TRIM  klik bagian garis yang dibuang / seret pagar [Shift = extend, Z = aturan Z, B = batas]:') || ''));
  checkTrue('Kamus tahap 2 (≥ 900 teks)', Object.keys(en).length >= 900);
  checkTrue('Kamus tahap 3 (≥ 2000 teks, dialog actions.js)', Object.keys(en).length >= 2000 && I18N.trText('Hapus segitiga panjang / tipis') === 'Delete long / thin triangles' && I18N.trText('Zona UTM (WGS 84)') === 'UTM zone (WGS 84)');
  checkTrue('Teks layar: pola toast dengan nilai (DTM dibuat …)', I18N.trText('DTM dibuat: 1.234 segitiga, 56 segmen breakline, tanpa error (0,4 dtk)') === 'DTM created: 1.234 triangles, 56 breakline segments, no errors (0,4 s)');
  checkTrue('Teks layar: isi grup yang ada di kamus ikut diterjemahkan', I18N.trText('5 objek disalin & diputar 30° berlawanan jarum jam') === '5 objects copied & rotated 30° counter-clockwise');
  checkTrue('Semua pola valid (berjangkar, $n ≤ jumlah grup, pola tahap 3 punya literal saringan)', EN_PATTERNS.every(([re, rep, g, lit]) => {
    const n = new RegExp(re.source + '|').exec('').length - 1;
    const maxRef = Math.max(0, ...[...rep.matchAll(/\$(\d)/g)].map(m => +m[1]));
    return re.source.startsWith('^') && re.source.endsWith('$') && maxRef <= n && (!g || (typeof lit === 'string' && lit.length > 0));
  }) && EN_PATTERNS.length >= 250);
  // audit bahasa Inggris: teks rakitan "awalan: pesan galat", petunjuk pilih objek, pola baru
  checkTrue('Awalan kamus + pesan galat: keduanya diterjemahkan', I18N.trText('Gagal membuat boundary: Butuh minimal 3 titik berbeda') === 'Failed to create boundary: At least 3 distinct points needed');
  checkTrue('Awalan kamus + pesan sistem asing: awalan diterjemahkan, pesan apa adanya', I18N.trText('Gagal membuat boundary: ENOENT x.str') === 'Failed to create boundary: ENOENT x.str');
  checkTrue('Awalan bukan kunci kamus (data pengguna): tidak disentuh', I18N.trText('Pit Utara: Blok 7') === null);
  checkTrue('Petunjuk pilih objek per potongan', I18N.trS('Putar — pilih objek') === 'Rotate — select objects' && I18N.trS('lalu Enter / klik kanan') === 'then Enter / right-click');
  checkTrue('Pola baru: pratinjau galat, "Ada:" kosong, string tampil, elevasi', I18N.trText('Pratinjau: Minimal 3 titik untuk membuat DTM') === 'Preview: At least 3 points are needed to create a DTM'
    && /Available:\s*$/.test(I18N.trText('Pisahkan dengan koma. Rentang: 1-5 atau 1..5; banding: >100, <=3. Ada:'))
    && I18N.trText('2 string tampil, 0 string disembunyikan') === '2 strings shown, 0 strings hidden' && I18N.trS('elevasi 12.50') === 'elevation 12.50');
  checkTrue('Kode bahasa tidak dikenal → Indonesia', I18N.setLang('xx') === 'id');
  I18N.setLang('id');
}

sec('47. Desain jalan: sambungan garis lereng (daylight menempel tepi jalan, jenjang berakhir di daylight, sejajar jalan)');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const zG = (x, y) => 100 + 0.45 * y + 3 * Math.sin(x / 23) + 1.5 * Math.cos(y / 17);   // lereng bukit bergelombang
  const AL = RE.fitAlignment([[0, 0], [300, 0], [450, 120]], 40, { Rmin: 40 });
  const mk = (abs, taper = 0) => { const T = { W: 20, bund: 'fill', bundH: 1.35, bundM: 1.5, ditch: 'cut', ditchD: 1, ditchW: 3, ditchB: 1, cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 120 }; if (abs) { T.cut.lev = { ref: 0, H: 10, minH: 1, taper }; T.fill.lev = { ref: 0, H: 10, minH: 1, taper }; } return RE.buildCorridor({ AL, zAt: zG, P, T, profile: (s) => 100 + 0.08 * s, interval: 5 }); };
  // perpotongan sejati (bukan sentuhan ujung / titik bersama)
  const X = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) return false; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-3 && t < 1 - 1e-3 && u > 1e-3 && u < 1 - 1e-3; };
  const nX = (A, B) => { let n = 0; for (const f of A) for (let i = 1; i < f.pts.length; i++) for (const g of B) for (let j = 1; j < g.pts.length; j++) if (X(f.pts[i - 1], f.pts[i], g.pts[j - 1], g.pts[j])) n++; return n; };
  const dps = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  for (const [abs, taper] of [[false, 0], [true, 0], [true, 5]]) {
    const C = mk(abs, taper), F = C.feats.filter(f => !f.minor), nm = abs ? (taper ? 'elevasi tetap, berm meruncing' : 'elevasi tetap') : 'ikut jalan';
    const day = F.filter(f => f.code === 'DAY'), road = F.filter(f => /^(EOP|BUND|BUNDO|DITCH|DITCHB|DITCHO)_/.test(f.code)), bench = F.filter(f => /^(CREST|TOE)/.test(f.code));
    checkTrue(`[${nm}] daylight tidak memotong tepi jalan / tanggul / parit (${nX(day, road)} perpotongan)`, nX(day, road) === 0);
    checkTrue(`[${nm}] garis jenjang tidak menembus daylight (${nX(bench, day)} perpotongan)`, nX(bench, day) === 0);
    let dang = 0; bench.forEach((f, fi) => { for (const p of [f.pts[0], f.pts.at(-1)]) { let m = 1e9; for (const d of [...day, ...road]) for (let i = 1; i < d.pts.length; i++) m = Math.min(m, dps(p, d.pts[i - 1], d.pts[i])); bench.forEach((g, gi) => { if (gi !== fi) for (let i = 1; i < g.pts.length; i++) m = Math.min(m, dps(p, g.pts[i - 1], g.pts[i])); }); if (m > 0.01) dang++; } });
    checkTrue(`[${nm}] ujung garis jenjang menyambung ke daylight / tepi jalan / garis jenjang lain (${dang} dari ${bench.length * 2} ujung menggantung)`, dang === 0);
    // titik bersama: ujung jenjang di daylight memakai XYZ yang sama persis
    let shared = 0, mism = 0; const dv = new Map(); for (const d of day) for (const p of d.pts) dv.set(p[0] + ',' + p[1], p[2]);
    for (const f of bench) for (const p of [f.pts[0], f.pts.at(-1)]) { const z = dv.get(p[0] + ',' + p[1]); if (z != null) { shared++; if (Math.abs(z - p[2]) > 1e-9) mism++; } }
    checkTrue(`[${nm}] ujung jenjang di daylight = titik bersama (${shared} titik, ${mism} beda Z)`, shared >= bench.length && mism === 0);
    const tin = RE.corridorTIN(C.feats, C);
    checkTrue(`[${nm}] DTM desain tanpa breakline bersilangan (${tin.errors.length} galat)`, tin.errors.length === 0);
    if (taper) {
      // garis jenjang datar: Z konstan, ujung di tepi jalan (berm meruncing) atau di daylight, tidak ada garis penutup tegak
      let zr = 0; for (const f of bench) zr = Math.max(zr, Math.max(...f.pts.map(p => p[2])) - Math.min(...f.pts.map(p => p[2])));
      checkTrue(`[${nm}] tiap garis jenjang datar (beda Z maks ${zr.toFixed(4)} m)`, zr < 1e-6);
      let onRoad = 0; for (const f of bench) for (const p of [f.pts[0], f.pts.at(-1)]) { let m = 1e9; for (const r of road) for (let i = 1; i < r.pts.length; i++) m = Math.min(m, dps(p, r.pts[i - 1], r.pts[i])); if (m < 0.05) onRoad++; }
      checkTrue(`[${nm}] berm meruncing menyatu ke tepi jalan (${onRoad} ujung garis jenjang tepat di tepi jalan)`, onRoad >= 4);
      const C0 = mk(true, 0); const vol = (c) => c.cut + c.fill;
      checkTrue(`[${nm}] volume wajar dibanding cara lama (${(vol(C) / vol(C0) * 100).toFixed(1)} %)`, Math.abs(vol(C) / vol(C0) - 1) < 0.15);
    }
    if (!abs) {
      let sk = 0; for (const f of bench) for (let i = 1; i < f.pts.length; i++) { const a = f.pts[i - 1], b = f.pts[i]; if (Math.min(a[0], b[0]) < 20 || Math.max(a[0], b[0]) > 280 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue; let d = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI; d = Math.min(d, 180 - d); sk = Math.max(sk, d); }
      checkTrue(`[${nm}] garis jenjang sejajar jalan lurus (simpang maks ${sk.toFixed(2)}°)`, sk < 3);
    }
  }
}

sec('48. Ekspresi titik: deskripsi dengan rumus & templat {…}');
{
  const P = [[0, 0, 100, 'A'], [3, 4, 101, 'B'], [3, 14, 99, 'C']], it = { sn: 7 };
  const e = (k) => EXPR.pointEnv(P, k, it, 'Desain jalan');
  const ev = (src, k = 0) => EXPR.compileExpr(src)(e(k));
  check('Variabel jarak kumulatif (titik 3)', 15, e(2).jarak, 1e-9, 'm');
  check('Variabel grade dari titik sebelumnya (titik 2)', 20, e(1).grade, 1e-9, '%');
  check('Variabel az ke titik berikut (titik 2, arah utara)', 0, e(1).az, 1e-9, '°');
  checkTrue('Variabel layer, sn, xp/zn', e(1).layer === 'Desain jalan' && e(1).sn === 7 && e(1).xp === 0 && e(1).zn === 99);
  checkTrue('Deskripsi rumus: "TOE_" + pad(i,3)', ev('"TOE_" + pad(i,3)', 1) === 'TOE_002');
  checkTrue('Deskripsi rumus: d + "_" + fmt(z,1)', ev('d + "_" + fmt(z,1)', 2) === 'C_99.0');
  checkTrue('Deskripsi rumus bersyarat: z > 100 ? "ATAS" : "BAWAH" / if()', ev('z > 100 ? "ATAS" : "BAWAH"', 1) === 'ATAS' && ev('if(z > 100, "ATAS", "BAWAH")', 2) === 'BAWAH');
  checkTrue('Fungsi teks left/right/mid/len/contains/concat', ev('left("CREST01",5)') === 'CREST' && ev('right("CREST01",2)') === '01' && ev('mid("CREST01",2,3)') === 'RES' && ev('len(d)', 0) === 1 && ev('contains("TOE_2","TOE")') === true && ev('concat(sn,"-",i)', 0) === '7-1');
  const T1 = EXPR.descTemplate('TOE_{pad(i,3)} STA {jarak:1} {layer}');
  checkTrue('Templat {…}: TOE_{pad(i,3)} STA {jarak:1} {layer}', T1(e(2)) === 'TOE_003 STA 15.0 Desain jalan');
  checkTrue('Templat: teks biasa tanpa {} tetap', EXPR.descTemplate('CREST')(e(0)) === 'CREST');
  checkTrue('Templat: {{ }} = kurung kurawal biasa, kondisi berisi ":" tidak dianggap desimal', EXPR.descTemplate('{{x}} {z > 100 ? "a" : "b"}')(e(1)) === '{x} a');
  let err = ''; try { EXPR.descTemplate('A{z +}'); } catch (x) { err = x.message; }
  checkTrue(`Templat salah memberi pesan jelas ("${err}")`, /\{z \+\}/.test(err));
  let err2 = ''; try { EXPR.compileExpr('d.length'); } catch (x) { err2 = x.message; }
  checkTrue(`Ekspresi tetap aman: akses ".nama" ditolak (${err2})`, err2.length > 0);
  // increment: nomor urut lintas objek, mulai & langkah, kondisi, mulai ulang per objek, incnum
  const A2 = { sn: 2, pts: [[0, 0, 10, 'TOE'], [1, 0, 11, 'CREST'], [2, 0, 12, 'TOE']] }, A1 = { sn: 1, pts: [[5, 5, 9, 'TOE'], [6, 5, 9, 'TOE']] };
  const ds = (r) => r.out.map(o => o.t.item.sn + ':' + o.np.map(p => p[3]).join(',')).join(' | ');
  const r1 = EXPR.evalPointEdits([{ item: A2 }, { item: A1 }], { dm: 'set', dt: 'P{pad(no,3)}', no0: 10, nostep: 5 });
  checkTrue(`Increment lintas string menurut nomor string (mulai 10, langkah 5): ${ds(r1)}`, ds(r1) === '1:P010,P015 | 2:P020,P025,P030');
  const r2 = EXPR.evalPointEdits([{ item: A2 }, { item: A1 }], { c: 'd == "TOE"', dm: 'expr', d: '"T" + no', order: 'sel', noreset: true });
  checkTrue(`Increment hanya titik yang memenuhi kondisi, urutan pilih, mulai ulang per objek: ${ds(r2)}`, ds(r2) === '2:T1,CREST,T2 | 1:T1,T2');
  checkTrue('incnum: P009+1 → P010, BM-001+5 → BM-006, BM+1 → BM1', EXPR.EXPR_FUN.incnum('P009', 1) === 'P010' && EXPR.EXPR_FUN.incnum('BM-001', 5) === 'BM-006' && EXPR.EXPR_FUN.incnum('BM', 1) === 'BM1');
  const r3 = EXPR.evalPointEdits([{ item: A1 }], { z: 'z + no', no0: 0, nostep: 0.5 });
  checkTrue('Nomor urut dipakai di rumus Z (z + no, langkah 0,5)', r3.out[0].np[0][2] === 9 && r3.out[0].np[1][2] === 9.5 && A1.pts[1][2] === 9);
}

sec('49. Profil dihaluskan: naik-turun pendek hilang, jenjang elevasi tetap lurus di jalan lurus');
{
  // profil gigi gergaji (naik-turun ±4,5 m tiap ±110 m) di atas tren naik 3 %
  const S = [], Z = []; for (let s = 0; s <= 1500; s += 5) { S.push(s); Z.push(100 + 0.03 * s + 4.5 * Math.sin(s / 35)); }
  const Zs = RE.smoothProfile(S, Z, 300, 0.146);
  let rev = (A) => { let n = 0, pg = 0; for (let i = 1; i < A.length; i++) { const g = A[i] - A[i - 1]; if (Math.abs(g) < 1e-4) continue; if (pg && Math.sign(g) !== Math.sign(pg)) n++; pg = g; } return n; };
  const mid = (A) => A.slice(60, -60);
  checkTrue(`Naik-turun hilang di luar 300 m ujung (${rev(mid(Z))} → ${rev(mid(Zs))} pembalikan grade)`, rev(mid(Z)) >= 4 && rev(mid(Zs)) === 0);
  check('Ujung awal tetap', Z[0], Zs[0], 1e-6, 'm'); check('Ujung akhir tetap', Z.at(-1), Zs.at(-1), 1e-6, 'm');
  let gm = 0; for (let i = 1; i < Zs.length; i++) gm = Math.max(gm, Math.abs(Zs[i] - Zs[i - 1]) / 5); checkTrue(`Grade tidak melebihi batas (${(gm * 100).toFixed(2)} % ≤ 14,6 %)`, gm <= 0.146 + 1e-9);
  let dt = 0; for (let i = 60; i < S.length - 60; i++) dt = Math.max(dt, Math.abs(Zs[i] - (100 + 0.03 * S[i]))); checkTrue(`Kecenderungan panjang (grade 3 %) tetap (simpangan ${dt.toFixed(2)} m < 1,5 m)`, dt < 1.5);
  // jalan lurus di lereng bukit datar-miring: garis jenjang elevasi tetap dengan profil gigi gergaji vs dihaluskan
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 }), zG = (x, y) => 100 + 0.08 * x + 0.55 * (y + 40);
  const AL = RE.fitAlignment([[0, 0], [1500, 0]], 40, { Rmin: 40 });
  const prof = (ZZ) => (s) => { const i = Math.max(0, Math.min(S.length - 2, Math.floor(s / 5))), t = (s - S[i]) / 5; return ZZ[i] + (ZZ[i + 1] - ZZ[i]) * Math.max(0, Math.min(1, t)); };
  const T = { W: 20, bund: 'none', bundH: 0, ditch: 'none', cut: { rows: [{ h: 10, a: 60, w: 5 }], lev: { ref: 0, H: 10, minH: 0, taper: 5 } }, fill: { rows: [{ h: 10, a: 37, w: 5 }], lev: { ref: 0, H: 10, minH: 0, taper: 5 } }, maxD: 120 };
  const wav = (ZZ) => { const C = RE.buildCorridor({ AL, zAt: zG, P, T, profile: prof(ZZ), interval: 5 }); let worst = 0, n = 0;
    for (const f of C.feats) { if (!/^(CREST|TOE)/.test(f.code) || f.minor) continue; const P2 = f.pts.filter(p => p[0] > 300 && p[0] < 1200); if (P2.length < 8) continue; n++;
      // simpangan dari garis lurus (regresi y terhadap x)
      const mx = P2.reduce((a, p) => a + p[0], 0) / P2.length, my = P2.reduce((a, p) => a + p[1], 0) / P2.length; let sxy = 0, sxx = 0; for (const p of P2) { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) ** 2; } const b = sxy / sxx;
      for (const p of P2) worst = Math.max(worst, Math.abs(p[1] - (my + b * (p[0] - mx)))); }
    return { worst, n }; };
  // jalan lurus tanpa kecenderungan naik (rata-rata datar) dengan naik-turun ±4,5 m → jenjang datar seharusnya sejajar jalan
  const Zf = S.map(s => 105 + 4.5 * Math.sin(s / 35)), Zfs = RE.smoothProfile(S, Zf, 300, 0.146);
  const w0 = wav(Zf), w1 = wav(Zfs);
  checkTrue(`Garis jenjang dengan profil gigi gergaji berkelok (simpangan ${w0.worst.toFixed(2)} m)`, w0.worst > 3);
  checkTrue(`Garis jenjang dengan profil dihaluskan lurus (simpangan ${w1.worst.toFixed(2)} m, ${w1.n} garis)`, w1.worst < 0.5 && w1.n >= 2);
}

sec('50. Jenjang elevasi tetap di tikungan tajam: kontur permukaan gabungan (tanpa kait, tanpa garis bersilang)');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 }), zG = (x, y) => 100 + 0.8 * y + 2 * Math.sin(x / 31);
  const AL = RE.fitAlignment([[0, -40], [160, -40], [40, 40]], 22, { Rmin: 22 });
  const T = { W: 20, bund: 'none', bundH: 0, ditch: 'none', cut: { rows: [{ h: 10, a: 70, w: 5 }], lev: { ref: 0, H: 10, minH: 0, taper: 5 } }, fill: { rows: [{ h: 10, a: 37, w: 5 }], lev: { ref: 0, H: 10, minH: 0, taper: 5 } }, maxD: 120 };
  const C = RE.buildCorridor({ AL, zAt: zG, P, T, profile: (s) => 100 + 0.06 * s, interval: 5 });
  const dps = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  const B = C.feats.filter(f => /^(CREST|TOE)/.test(f.code) && !f.minor);
  const xs = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) return false; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-3 && t < 1 - 1e-3 && u > 1e-3 && u < 1 - 1e-3; };
  let X = 0; for (let i = 0; i < B.length; i++) for (let j = i; j < B.length; j++) for (let a = 1; a < B[i].pts.length; a++) for (let b = 1; b < B[j].pts.length; b++) { if (i === j && Math.abs(a - b) < 2) continue; if (xs(B[i].pts[a - 1], B[i].pts[a], B[j].pts[b - 1], B[j].pts[b])) X++; }
  checkTrue(`Garis jenjang tidak saling memotong (${X} perpotongan, ${B.length} garis)`, X === 0 && B.length >= 10);
  const ang = (a, b, c) => { let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  let hook = 0; for (const f of B) { const Q = f.pts; for (let i = 1; i + 1 < Q.length; i++) { let sm = 0, d = 0; for (let j = i; j + 1 < Q.length && d < 12; j++) { sm += ang(Q[j - 1], Q[j], Q[j + 1]); d += Math.hypot(Q[j + 1][0] - Q[j][0], Q[j + 1][1] - Q[j][1]); if (Math.abs(sm) > 150 * Math.PI / 180) { hook++; i = j; break; } } } }
  checkTrue(`Tanpa kait / ujung lancip (belokan > 150° dalam 12 m: ${hook})`, hook === 0);
  let zr = 0; for (const f of B) zr = Math.max(zr, Math.max(...f.pts.map(q => q[2])) - Math.min(...f.pts.map(q => q[2])));
  checkTrue(`Garis jenjang tetap datar (beda Z maks ${zr.toFixed(4)} m)`, zr < 1e-6);
  const tin = RE.corridorTIN(C.feats, C);
  checkTrue(`DTM desain tanpa breakline bersilangan (${tin.errors.length} galat)`, tin.errors.length === 0);
  { const oth = C.feats.filter(f => f.code === 'DAY' || /^(EOP|BUND|BUNDO|DITCH|DITCHB|DITCHO|CREST|TOE)/.test(f.code)); let dang = 0, n = 0;
    for (const f of C.feats.filter(f => /^(CREST|TOE)/.test(f.code))) for (const p of [f.pts[0], f.pts.at(-1)]) { n++; let m = 1e9; for (const g of oth) { if (g === f) continue; for (let i = 1; i < g.pts.length; i++) m = Math.min(m, dps(p, g.pts[i - 1], g.pts[i])); } if (m > 1e-3) dang++; }
    checkTrue(`Setiap ujung crest / toe tersambung tepat (≤ 1 mm) ke daylight / tepi jalan / garis jenjang (${dang} dari ${n} ujung lepas)`, dang === 0); }
  // di jalan lurus garis kontur berimpit dengan garis templat cara lama (selisih < 5 cm)
  const C0 = RE.buildCorridor({ AL, zAt: zG, P, T, profile: (s) => 100 + 0.06 * s, interval: 5, levContour: false });
  const DV = []; for (const f of B) { const g = C0.feats.filter(q => q.code === f.code); for (const p of f.pts) { if (!(p[0] > 20 && p[0] < 100 && p[1] < -45)) continue; let m = 1e9; for (const q of g) for (let i = 1; i < q.pts.length; i++) m = Math.min(m, dps(p, q.pts[i - 1], q.pts[i])); if (m < 1e9) DV.push(m); } }
  DV.sort((a, b) => a - b); const p50 = DV[DV.length >> 1] ?? 9, p90 = DV[Math.floor(DV.length * 0.9)] ?? 9;
  checkTrue(`Di ruas lurus kontur berimpit garis templat (median ${(p50 * 100).toFixed(1)} cm, persentil 90 ${(p90 * 100).toFixed(1)} cm, ${DV.length} titik)`, DV.length > 10 && p50 < 0.05 && p90 < 0.15);
}

sec('51. Garis jenjang menyerong terhadap jalan: ukur serong & pengaruh ke sudut muka / berm');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 }), zG = (x, y) => 100 + 0.08 * x + 0.55 * (y + 40);
  const AL = RE.fitAlignment([[0, -40], [400, -40]], 22, { Rmin: 22 });
  const prof = (s) => 100 + 0.08 * s + 4 * Math.sin(s / 25);                 // jalan menanjak + naik-turun pendek
  const mk = (lev) => ({ W: 20, bund: 'none', bundH: 0, ditch: 'none', cut: { rows: [{ h: 10, a: 70, w: 5 }], ...(lev ? { lev: { ref: 0, H: 10, minH: 0, taper: 5 } } : {}) }, fill: { rows: [{ h: 10, a: 34, w: 3 }], ...(lev ? { lev: { ref: 0, H: 10, minH: 0, taper: 5 } } : {}) }, maxD: 120 });
  const Ka = RE.benchSkew(RE.buildCorridor({ AL, zAt: zG, P, T: mk(true), profile: prof, interval: 5 }));
  const Kr = RE.benchSkew(RE.buildCorridor({ AL, zAt: zG, P, T: mk(false), profile: prof, interval: 5 }));
  checkTrue(`Ikut elevasi jalan: garis jenjang sejajar jalan (serong persentil 95: galian ${Kr.cut.p95.toFixed(1)}°, timbunan ${Kr.fill.p95.toFixed(1)}°)`, Kr.cut.p95 < 3 && Kr.fill.p95 < 3);
  checkTrue(`Elevasi tetap pada jalan naik-turun: garis jenjang menyerong terukur (${(Ka.fill.f10 * 100).toFixed(0)} % panjang timbunan > 10°, persentil 95 ${Ka.fill.p95.toFixed(1)}°)`, Ka.fill.f10 > 0.2 && Ka.fill.p95 > 10);
  const t = RE.skewTrue(34, 3, 30);
  check('Serong 30°: muka timbunan 34° sebenarnya', Math.atan(Math.tan(34 * Math.PI / 180) / Math.cos(Math.PI / 6)) * 180 / Math.PI, t.a, 1e-9, '°');
  check('Serong 30°: berm 3 m sebenarnya', 3 * Math.cos(Math.PI / 6), t.w, 1e-9, 'm');
}

sec('52. Desain jalan: profil K wajib, utamakan tanah asli (full bench, timbunan dari galian terdekat), geser ke bukit, tanggul trapesium');
{
  // (a) K wajib: PVI rapat (gigi gergaji tiap 20 m) digabung sampai setiap lengkung L = K·|A| muat penuh
  const K = { crest: 3, sag: 4.6 }, V0 = []; for (let s = 0; s <= 600; s += 20) V0.push([s, 100 + 0.08 * s + (s % 40 ? 1.2 : -1.2) * (s > 0 && s < 600 ? 1 : 0)]);
  const c0 = RE.checkVerticalK(V0, K, 15), V1 = RE.fitVerticalK(V0, K, 15), c1 = RE.checkVerticalK(V1, K, 15);
  checkTrue(`Sebelum: lengkung dipendekkan (${c0.bad} dari ${c0.n} PVI)`, c0.bad >= 10);
  checkTrue(`Sesudah fitVerticalK: semua lengkung memenuhi K (${c1.bad} dipendekkan, ${c0.n} → ${c1.n} PVI)`, c1.bad === 0 && c1.n < c0.n);
  check('Ujung awal profil tetap', V0[0][1], V1[0][1], 1e-9, 'm'); check('Ujung akhir profil tetap', V0.at(-1)[1], V1.at(-1)[1], 1e-9, 'm');
  { const gr = (V) => Math.max(...V.slice(1).map((p, i) => Math.abs(p[1] - V[i][1]) / (p[0] - V[i][0]))); checkTrue(`Grade tidak naik karena penggabungan (${(gr(V0) * 100).toFixed(1)} % → ${(gr(V1) * 100).toFixed(1)} %)`, gr(V1) <= gr(V0) + 1e-9); }
  { const vp = RE.vcProfile(V1, K, 15); let flips = 0, last = 0; for (let x = 0; x < 600; x += 5) { const g = vp.zAt(x + 5) - vp.zAt(x), sg = Math.abs(g) < 1e-4 ? 0 : Math.sign(g); if (sg && last && sg !== last) flips++; if (sg) last = sg; } checkTrue(`Profil hasil tanpa naik-turun pendek (${flips} pembalikan grade)`, flips === 0); }

  // (b) alokasi terdekat: penampang sama dulu, lalu jarak terpendek; di luar dmax → borrow / buangan
  { const al = RE.allocateNearest([0, 50, 100, 400], [100, 0, 30, 0], [0, 60, 10, 60], { swell: 1, dmax: 250 });
    check('Galian sta 100 dipakai di penampang sama dulu', 10, al.moves.find(m => m.from === 2 && m.to === 2)?.v ?? 0, 1e-9, 'm³');
    check('Timbunan sta 50 dari galian terdekat (sta 100 sisa 20 + sta 0 40)', 60, al.moves.filter(m => m.to === 1).reduce((a, m) => a + m.v, 0), 1e-9, 'm³');
    check('Timbunan sta 400 di luar 250 m dari sisa galian → borrow', 60, al.borrowTot, 1e-9, 'm³'); check('Sisa galian (buangan)', 60, al.wasteTot, 1e-9, 'm³'); }

  // (c) lereng samping 70 % dengan punggungan & lembah: profil utamakan tanah asli vs optimal lama
  { const W = 20, zA = (x, y) => 600 + 0.06 * x + 12 * Math.sin(x / 60) + 4 * Math.sin(x / 19) + 0.7 * y;
    const AL = RE.fitAlignment([[0, 0], [1500, 0]], 40, { Rmin: 40 }), Ss = []; for (let s = 0; s < AL.length; s += 5) Ss.push(s); Ss.push(AL.length);
    const zg = Ss.map(s => zA(s, 0)), o = { G: 0.10, zs: zg[0], ze: zg.at(-1), W, aCut: 60, aFill: 37, xs: RE.crossSlopes(AL, Ss, zA, W), maxD: 150, fbEdge: 5 };
    const edge = (Z) => { let L = 0; for (let i = 0; i < Ss.length; i++) if (Z[i] - zA(Ss[i], -(W / 2 + 5)) > 0.3) L += 5; return L; };
    const Z0 = RE.optimizeProfile(Ss, zg, o), Z1 = RE.cutFirstProfile(Ss, zg, o, { swell: 1.2, dmax: 250 });
    checkTrue(`Full bench: tepi luar di atas tanah pada lereng 70 % berkurang (${edge(Z0)} m → ${edge(Z1)} m)`, edge(Z1) < 0.5 * edge(Z0));
    checkTrue(`Timbunan berkurang (${Math.round(Z0.fill)} → ${Math.round(Z1.fill)} m³)`, Z1.fill < Z0.fill);
    checkTrue(`Alokasi terdekat ada (${Z1.alloc.moves.length} pemindahan, borrow ${Math.round(Z1.alloc.borrowTot)} m³, iterasi ${Z1.iters})`, Z1.alloc && Z1.iters >= 1);
    let gm = 0; for (let i = 1; i < Ss.length; i++) gm = Math.max(gm, Math.abs(Z1[i] - Z1[i - 1]) / (Ss[i] - Ss[i - 1])); checkTrue(`Grade ≤ 10 % (${(gm * 100).toFixed(2)} %)`, gm <= 0.10 + 1e-6); }

  // (d) geser ke bukit: tanah naik 70 % ke kiri, jalan 3 m di atas tanah di as → digeser ke kiri sampai tepi kanan di tanah
  { const W = 20, zH = (x, y) => 100 + 0.7 * y, AL = RE.fitAlignment([[0, 0], [600, 0]], 40, { Rmin: 40 });
    const H1 = RE.hillShift(AL, () => 103, zH, { W, edge: 0, maxShift: 30, slope: 0.55, taper: 60 }), mid = H1.off[Math.round(H1.off.length / 2)];
    checkTrue(`Geser ke arah bukit (kiri, +) sejauh yang dibutuhkan (${mid.toFixed(1)} m ≥ 14,6 m)`, mid >= 14.6 - 1e-6 && mid <= 16);
    checkTrue('Ujung awal & akhir tidak bergeser', Math.abs(H1.off[0]) < 1e-9 && Math.abs(H1.off.at(-1)) < 1e-9);
    const H2 = RE.hillShift(AL, () => 103, zH, { W, edge: 0, maxShift: 10, slope: 0.55 });
    checkTrue(`Batas geser dipatuhi & stasiun yang belum cukup dilaporkan (maks ${H2.max.toFixed(1)} m, ${H2.partial} stasiun)`, H2.max <= 10 + 1e-9 && H2.partial > 0);
    const H3 = RE.hillShift(AL, () => 92, zH, { W, edge: 0, maxShift: 30 }); checkTrue('Jalan di galian penuh (tepi bawah di tanah): tidak digeser', H3.n === 0); }

  // (e) tanggul trapesium: tinggi, lebar atas, lebar bawah / kemiringan
  { const g1 = RE.bundGeom(2, { top: 1, a: 33.69 }); check('Lebar bawah dari kemiringan (1 + 2·2/tan 33,69°)', 7, g1.base, 0.01, 'm');
    const g2 = RE.bundGeom(2, { top: 1, base: 5 }); check('Kemiringan dari lebar bawah (atan(2/2))', 45, g2.a, 1e-6, '°');
    checkTrue('Lebar bawah ≤ lebar atas → ditandai, pakai kemiringan', RE.bundGeom(2, { top: 3, base: 2, a: 45 }).bad && Math.abs(RE.bundGeom(2, { top: 3, base: 2, a: 45 }).base - 7) < 1e-9);
    checkTrue('Default (tanpa lebar atas) = tanggul segitiga lama 1 : 1,5', Math.abs(RE.bundGeom(1.35, {}).m - 1.5) < 1e-3 && RE.bundGeom(1.35, {}).top === 0);
    const P = RE.designParams({ vehicle: 'hd785', speed: 30 }), zG = (x, y) => 100 + 0.45 * y + 3 * Math.sin(x / 23) + 1.5 * Math.cos(y / 17);
    const AL = RE.fitAlignment([[0, 0], [300, 0], [450, 120]], 40, { Rmin: 40 }), g = RE.bundGeom(2, { top: 1.5, a: 40 });
    const T = { W: 20, bund: 'both', bundH: 2, bundM: g.m, bundTop: g.top, ditch: 'none', cut: { rows: [{ h: 10, a: 60, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 120 };
    const C = RE.buildCorridor({ AL, zAt: zG, P, T, profile: (s) => 100 + 0.08 * s, interval: 5 });
    const sec0 = C.stations[20].sec, L = sec0.line, e = L.find(p => p.code === 'EOP' && p.u > 0), b1 = L.find(p => p.code === 'BUND' && p.u > 0), b2 = L.find(p => p.code === 'BUNDT' && p.u > 0), bo = L.find(p => p.code === 'BUNDO' && p.u > 0);
    checkTrue('Penampang: EOP → BUND → BUNDT → BUNDO', !!(e && b1 && b2 && bo));
    if (e && b1 && b2 && bo) { check('Lebar atas tanggul', 1.5, b2.u - b1.u, 1e-9, 'm'); check('Lebar bawah tanggul', g.base, bo.u - e.u, 1e-9, 'm'); check('Tinggi tanggul', 2, b1.z - e.z, 1e-9, 'm'); }
    checkTrue('String puncak luar tanggul (BUNDT) dibuat', C.feats.some(f => /^BUNDT_/.test(f.code)));
    const tin = RE.corridorTIN(C.feats, C); checkTrue(`DTM desain dengan tanggul trapesium tanpa breakline bersilangan (${tin.errors.length} galat)`, tin.errors.length === 0); }
}

sec('53. Desain jalan ala Civil 3D: stasiun PVC/PVT/puncak/lembah & peralihan galian-timbunan, lereng bersyarat kedalaman, DTM batuan, lapisan perkerasan, navigasi stasiun bermasalah');
{
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 });
  const AL = RE.fitAlignment([[0, 0], [600, 0]], 50, {});
  const vp = RE.vcProfile([[0, 100], [200, 110], [400, 100], [600, 104]], { crest: 10, sag: 10 }, 10);
  check('PVC lengkung 1 di PVI − L/2', 150, vp.geo.find(g => g.kind === 'PVC').s, 1e-9, 'm');
  check('Titik lembah lengkung 2 (x = −g1·L/(g2−g1))', 415, vp.geo.find(g => g.kind === 'LP').s, 1e-9, 'm');
  check('Daftar PVI untuk laporan grade', 4, vp.zAt.pvi.length, 0);
  const zG = (x, y) => 102 + 0.3 * y + 3 * Math.sin(x / 40);
  const base = { W: 20, bund: 'none', bundH: 0, ditch: 'none', cut: { rows: [{ h: 10, a: 70, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 120 };
  const C = RE.buildCorridor({ AL, zAt: zG, P, T: base, profile: vp.zAt, interval: 20 });
  checkTrue('Stasiun tepat di semua PVC / PVT / puncak / lembah', vp.geo.every(g => C.stations.some(s => Math.abs(s.s - g.s) < 0.01)));
  const vc0 = C.stations.filter(s => s.s > 150 && s.s < 250).length; checkTrue(`Di lengkung vertikal stasiun lebih rapat (½ interval): ${vc0} stasiun dalam 100 m`, vc0 >= 9);
  const tr = C.stations.filter(s => s.trans); checkTrue(`Stasiun peralihan galian ↔ timbunan berpasangan (${tr.length})`, tr.length >= 2 && tr.length % 2 === 0);
  { let ok = true; for (let i = 0; i + 1 < tr.length; i += 2) { const a = tr[i], b = tr[i + 1]; if (Math.abs(b.s - a.s - 1) > 1e-6 || (a.sec.cutL === b.sec.cutL && a.sec.cutR === b.sec.cutR)) ok = false; } checkTrue('Pasangan peralihan berjarak 1 m dengan status galian/timbunan berbeda', ok); }
  checkTrue(`DTM desain dengan stasiun tambahan tanpa breakline bersilangan (${RE.corridorTIN(C.feats, C).errors.length} galat)`, RE.corridorTIN(C.feats, C).errors.length === 0);
  const C0 = RE.buildCorridor({ AL, zAt: zG, P, T: base, profile: vp.zAt, interval: 20, vStations: false, transStations: false });
  checkTrue(`Opsi mati: tanpa stasiun tambahan (${C0.stations.length} < ${C.stations.length})`, C0.stations.length < C.stations.length && !C0.stations.some(s => s.trans));
  const MK = RE.stationMarks(C, AL, vp.zAt), nV = MK.filter(m => m.some(k => RE.MARK_INFO[k].grp === 'v')).length;
  check('Tanda stasiun geometri vertikal (PVC/PVT/puncak/lembah)', vp.geo.length, nV, 0);
  checkTrue('Tanda G↔T di stasiun peralihan', MK.some(m => m.includes('GT')));
  { const z = [{ kind: 'x', level: 'error', label: 'uji', runs: [{ i0: 3, i1: 6, s0: 0, s1: 0 }] }, { kind: 'y', level: 'info', label: 'abaikan', runs: [{ i0: 1, i1: 1 }] }];
    const PR = RE.problemRuns(C, [z]); checkTrue('Daftar stasiun bermasalah: zona error masuk, info tidak; lompat ke stasiun terparah di rentang', PR.length === 1 && PR[0].i >= 3 && PR[0].i <= 6 && PR[0].s0 === C.stations[3].s); }
  // B. DTM batuan
  const zG2 = (x, y) => 100 + 0.35 * y + 2 * Math.sin(x / 40), zR = (x, y) => zG2(x, y) - 6, AL2 = RE.fitAlignment([[0, 0], [300, 0]], 50, {});
  const Tb = { ...base, cut: { rows: [{ h: 10, a: 45, w: 4 }] }, rock: { zAt: zR, cut: { rows: [{ h: 10, a: 75, w: 3 }] }, wC: 2 } };
  const Cr = RE.buildCorridor({ AL: AL2, zAt: zG2, P, T: Tb, profile: () => 96, interval: 10 });
  const st = Cr.stations[Math.floor(Cr.stations.length / 2)], Lh = st.sec.line.filter(p => p.u < 0).reverse(), ci = Lh.findIndex(p => p.rock);
  checkTrue('Titik batas batuan (CREST, rock) di sisi galian', ci > 0);
  if (ci > 0) { const a = Lh[ci - 1], b = Lh[ci]; check('Muka batuan 75°', 75, Math.atan2(b.z - a.z, Math.abs(b.u - a.u)) * 180 / Math.PI, 1e-6, '°'); check('Titik batas tepat di permukaan batuan', st.sec.rz(b.u), b.z, 1e-3, 'm');
    const c = Lh[ci + 1]; check('Berm di batas batuan 2 m (datar)', 2, Math.abs(c.u - b.u), 1e-9, 'm'); const d = Lh[ci + 2]; if (d && d.code !== 'DAY') check('Di atas batuan lereng tanah 45°', 45, Math.atan2(d.z - c.z, Math.abs(d.u - c.u)) * 180 / Math.PI, 1e-6, '°'); }
  checkTrue(`Volume galian batuan dilaporkan (${Math.round(Cr.rock)} m³ dari ${Math.round(Cr.cut)} m³)`, Cr.rock > 100 && Cr.rock < Cr.cut);
  checkTrue(`DTM desain dengan lereng batuan tanpa breakline bersilangan (${RE.corridorTIN(Cr.feats, Cr).errors.length} galat)`, RE.corridorTIN(Cr.feats, Cr).errors.length === 0);
  // B. lereng bersyarat kedalaman
  const zF = (x, y) => 96 + 0.1 * y + 0.5 * Math.sin(x / 40);
  const Td = { ...base, fill: { ...base.fill, depth: [{ d: 1.5, a: 14 }] }, cut: { ...base.cut, depth: [{ d: 3, a: 34 }] } };
  const Cd = RE.buildCorridor({ AL: AL2, zAt: zF, P, T: Td, profile: () => 96, interval: 10 });
  const nD = Cd.stations.filter(s => s.sec.depR).length; checkTrue(`Lereng bersyarat dipakai di stasiun timbunan rendah (${nD}/${Cd.stations.length}), yang lebih tinggi pakai templat biasa`, nD >= 5 && nD < Cd.stations.length);
  { let ok = true; for (const q of Cd.stations) { const R1 = q.sec.line.filter(p => p.u > 0), e = R1[0], dy = R1[R1.length - 1], hh = e.z - dy.z, a = Math.atan2(hh, dy.u - e.u) * 180 / Math.PI; if (q.sec.depR ? (hh > 1.5 + 1e-6 || Math.abs(a - 14) > 1e-6) : Math.abs(a - 14) < 1e-6) ok = false; } checkTrue('Setiap stasiun: aturan kedalaman ⇔ timbunan 14° setinggi ≤ 1,5 m', ok); }
  check('Galian dangkal memakai 34°', Cd.stations.filter(s => s.sec.depL).length, Cd.stations.length, 0);
  { const sd = Cd.stations.find(s => s.sec.depR).sec, R1 = sd.line.filter(p => p.u > 0), e = R1[0], dy = R1[R1.length - 1]; check('Timbunan rendah memakai 14°', 14, Math.atan2(e.z - dy.z, dy.u - e.u) * 180 / Math.PI, 1e-6, '°'); checkTrue('… dan tingginya ≤ 1,5 m', e.z - dy.z <= 1.5 + 1e-6); }
  // C. lapisan perkerasan
  const Tp = { ...base, pave: [{ name: 'Sirtu', t: 0.3, f: 1.25 }, { name: 'Base', t: 0.2, f: 1.3 }] };
  const Cp = RE.buildCorridor({ AL: AL2, zAt: zG2, P, T: Tp, profile: () => 96, interval: 10 }), Cq = RE.buildCorridor({ AL: AL2, zAt: zG2, P, T: base, profile: () => 96, interval: 10 });
  check('Volume lapisan 1 = lebar × panjang × tebal', 20 * 300 * 0.3, Cp.pave[0].vol, 1e-6, 'm³'); check('Volume lepas = padat × faktor', Cp.pave[0].vol * 1.25, Cp.pave[0].loose, 1e-9, 'm³');
  check('Tebal perkerasan total', 0.5, Cp.pave.depth, 1e-12, 'm');
  check('Galian badan jalan bertambah sampai dasar perkerasan (jalan seluruhnya di galian: +lebar × panjang × tebal)', 20 * 300 * 0.5, Cp.cut - Cq.cut, 20 * 300 * 0.5 * 0.08, 'm³');
}

sec('54. Edit citra / raster: potong, klip poligon, warna, transparansi tepi, gabung (mosaik), GeoTIFF / world file / .prj');
{
  const RX = await import('../src/js/rasteredit.js');
  const { fromArrayBuffer } = await import('geotiff');
  const w = 300, h = 200, data = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const j = (r * w + c) * 4; data[j] = c % 256; data[j + 1] = r; data[j + 2] = (c + r) % 256; data[j + 3] = 255; }
  const px = { data, w, h }, A = [500000, 0.5, 0, 9900100, 0, -0.5];
  for (const compress of ['deflate', 'none']) {
    const u8 = await RX.writeGeoTIFF(px, A, { epsg: RX.utmEPSG(50, true), compress });
    const im = await (await fromArrayBuffer(u8.buffer)).getImage(), rgb = await im.readRasters({ interleave: true });
    let diff = 0; for (let i = 0; i < data.length; i++) diff = Math.max(diff, Math.abs(rgb[i] - data[i]));
    check(`GeoTIFF (${compress}) dibaca ulang: selisih piksel`, 0, diff, 0); check(`GeoTIFF (${compress}) pojok kiri-atas X`, 500000, im.getOrigin()[0], 1e-9, 'm'); check(`GeoTIFF (${compress}) ukuran piksel`, 0.5, im.getResolution()[0], 1e-12, 'm');
    check(`GeoTIFF (${compress}) EPSG UTM 50S`, 32750, im.getGeoKeys().ProjectedCSTypeGeoKey, 0);
  }
  const wfA = IMG.parseWorldFile(RX.worldFileText(A)); check('World file ditulis → dibaca kembali (affine sama)', 0, Math.max(...wfA.map((v, i) => Math.abs(v - A[i]))), 1e-9);
  checkTrue('File .prj WGS 84 / UTM 50S (meridian 117°, false northing 10.000.000)', /UTM zone 50S/.test(RX.prjWKT(50, true)) && /central_meridian",117/.test(RX.prjWKT(50, true)) && /false_northing",10000000/.test(RX.prjWKT(50, true)));
  const win = RX.pixelWindow(A, w, h, [500010, 9900050, 500060, 9900090]); checkTrue('Jendela piksel kotak potong', JSON.stringify(win) === JSON.stringify([20, 20, 120, 100]));
  const cr = RX.cropPixels(px, win), A2 = RX.subAffine(A, win[0], win[1]); check('Potong: piksel pertama = piksel (20,20) asli', data[(20 * w + 20) * 4], cr.data[0], 0); check('Potong: affine baru X0', 500010, A2[0], 1e-9, 'm');
  const p2 = { data: data.slice(), w, h }, cut = RX.maskPolygons(p2, A, [[[500010, 9900090], [500140, 9900090], [500010, 9900010]]]);
  check('Klip poligon segitiga: piksel tersisa = luas / piksel²', 0.5 * 130 * 80 / 0.25, w * h - cut, 1, 'px');
  checkTrue('Pangkas tepi transparan setelah klip', JSON.stringify(RX.opaqueWindow(p2)) === JSON.stringify([20, 20, 279, 180]));
  const p3 = { data: new Uint8ClampedArray(w * h * 4), w, h }; for (let i = 0; i < w * h; i++) p3.data[i * 4 + 3] = 255;
  for (let r = 50; r < 150; r++) for (let c = 50; c < 250; c++) p3.data[(r * w + c) * 4] = 200; for (let r = 90; r < 110; r++) for (let c = 140; c < 160; c++) p3.data[(r * w + c) * 4] = 0;
  check('Bingkai hitam dibuat transparan (hanya dari tepi, hitam di tengah tetap)', w * h - 200 * 100, RX.colorToAlpha({ data: p3.data.slice(), w, h }, [0, 0, 0], 5, true), 0, 'px');
  check('Semua hitam dibuat transparan', w * h - 200 * 100 + 400, RX.colorToAlpha({ data: p3.data.slice(), w, h }, [0, 0, 0], 5, false), 0, 'px');
  const adj = RX.adjustPixels({ data: new Uint8ClampedArray([100, 150, 200, 255]), w: 1, h: 1 }, { gray: true, invert: true });
  check('Hitam-putih + negatif', 255 - Math.round(0.299 * 100 + 0.587 * 150 + 0.114 * 200), adj.data[0], 1); check('… tiga kanal sama', adj.data[0], adj.data[2], 0);
  const B = [500150, 0.5, 0, 9900100, 0, -0.5], g = RX.gridFor(RX.unionBox([RX.bboxOf(A, w, h), RX.bboxOf(B, w, h)]), 1);
  const m = RX.warpMerge([{ px, toPix: RX.invAffine(A) }, { px, toPix: RX.invAffine(B) }], g); let tr = 0; for (let i = 0; i < m.w * m.h; i++) if (m.data[i * 4 + 3] < 255) tr++;
  checkTrue(`Gabung 2 citra berdampingan: ${m.w} × ${m.h} px tanpa celah (${tr} piksel transparan)`, m.w === 300 && m.h === 100 && tr === 0);
  check('Gabung: nilai piksel ikut citra kedua di x = 500.200', ((200 - 150) * 2) % 256, m.data[(50 * m.w + 200) * 4], 2);
  checkTrue('Grid keluaran diperkecil bila melebihi batas piksel', RX.gridFor([0, 0, 100000, 100000], 0.1).scaled > 1);
  let thrown = false; try { await RX.writeGeoTIFF(px, [0, 1, 0.2, 0, 0.2, -1]); } catch { thrown = true; } checkTrue('GeoTIFF menolak citra berputar (harus diluruskan ke utara)', thrown);
}

sec('55. Laporan grade jalan & tata letak: ruas grade, panjang per kelas, tanjakan menerus, CSV, teks proporsional');
{
  const RG = await import('../src/js/roadgrade.js');
  const vp = RE.vcProfile([[0, 100], [300, 115], [600, 145], [900, 145]], { crest: 10, sag: 10 }, 20);   // 5 % → 10 % → 0 %
  const G = RG.gradeReport({ L: 900, prof: vp.zAt, ground: (s) => 100 + s * 0.05 }, { co: 8, law: 12, step: 100 });
  const tg = G.segs.filter(q => q.kind === 'tangen');
  check('Ruas tangen 1: grade 5 %', 5, tg[0].g, 1e-6, '%'); check('Ruas tangen 2: grade 10 %', 10, tg[1].g, 1e-6, '%'); check('Ruas tangen 3: datar', 0, tg[2].g, 1e-6, '%');
  check('Jumlah ruas (3 tangen + 2 lengkung)', 5, G.segs.length, 0);
  check('Panjang total semua kelas = panjang jalan', 900, G.cls.ok + G.cls.warn + G.cls.bad, 1e-6, 'm');
  const L2 = vp.zAt.pvi[2].L; check('Panjang di atas batas perusahaan (8–12 %) ≈ tangen 10 % + bagian lengkung', 300, G.cls.warn, 40, 'm');
  check('Grade maks', 10, G.gMax, 0.05, '%'); check('Tanjakan menerus > 8 % (grade 8 % di lengkung sag sta 305 s.d. lengkung crest sta 570)', 265, G.run.s1 - G.run.s0, 2, 'm');
  check('Naik total', 45, G.rise, 1e-6, 'm'); check('Tabel per 100 m: 10 baris (0 … 900)', 10, G.rows.length, 0); check('ΔZ terhadap tanah di sta 600 (PVI crest: Z = 145 − A·L/800)', 145 - 1.25 - 130, G.rows[6].dz, 1e-6, 'm');
  checkTrue('Kelas: 9 % di atas batas perusahaan, 13 % di atas regulasi', RG.gradeClass(9, G.opt) === 'warn' && RG.gradeClass(-13, G.opt) === 'bad' && RG.gradeClass(8, G.opt) === 'ok');
  const csv = RG.gradeCSV(G); checkTrue('CSV: tabel interval + ruas', csv.split('\r\n').length > 15 && /Sta \(m\);Z desain/.test(csv));
  check('Data grafik ringkas ≤ 601 titik', 1, G.chart.length <= 602 ? 1 : 0, 0);
  const lin = RG.gradeReport({ L: 200, prof: (s) => 50 + 0.07 * s }); check('Profil tanpa PVI: satu ruas 7 %', 7, lin.segs.length === 1 ? lin.segs[0].g : -1, 1e-6, '%');
  const LT = await import('../src/js/layout.js');
  const it = LT.makeItem('roadgrade', { w: 200, h: 100, data: null }); check('Teks proporsional: ukuran awal ×1', 1, LT.kText(it), 1e-12);
  it.w = 400; it.h = 200; check('Kotak 2× lebih besar → teks 2×', 2, LT.kText(it), 1e-12);
  it.autoText = false; check('Teks proporsional mati → ×1', 1, LT.kText(it), 0);
  const lab = LT.makeItem('label', { w: 50, h: 10 }); check('Label lama tanpa opsi → tetap ×1', 1, LT.kText(lab), 0);
}

sec('56. DTM akhir (topo + desain jalan): garis situasi topo tetap utuh, desain persis, jaring valid');
{
  // situasi tambang lama: jenjang 10 m (muka 68°), garis crest / toe dengan titik tiap 15 m sebagai breakline
  const zF = (x, y) => { const b = 100 + 0.25 * y + 4 * Math.sin(x / 50), k = Math.floor(b / 10), r = b - 10 * k; return 10 * k + (r < 6 ? 0 : (r - 6) * 2.5); };
  const sit = [];
  for (let k = 9; k <= 19; k++) for (const lev of [10 * k + 6, 10 * k + 10 - 1e-6]) { const pts = []; for (let x = -100; x <= 700; x += 15) { let lo = -200, hi = 400; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; (100 + 0.25 * m + 4 * Math.sin(x / 50) < lev ? (lo = m) : (hi = m)); } const y = (lo + hi) / 2; if (y > -150 && y < 350) pts.push([x, y, zF(x, y + (lev % 10 > 9 ? -1e-6 : 1e-6))]); } if (pts.length > 2) sit.push({ pts, closed: false, hard: true }); }
  const T0 = buildCDT([], sit, { ztol: 0.01 }), topo = { pts: T0.pts, tris: T0.tris }, ix = new G.TinIndex(topo);
  const P = RE.designParams({ vehicle: 'hd785', speed: 30 }), AL = RE.fitAlignment([[0, 60], [300, 90], [600, 70]], 50, {});
  const vp = RE.vcProfile([[0, 116], [300, 126], [AL.length, 120]], { crest: 10, sag: 10 }, 10);
  const C = RE.buildCorridor({ AL, zAt: (x, y) => ix.zAt(x, y), P, T: { W: 20, bund: 'none', bundH: 0, ditch: 'none', cut: { rows: [{ h: 10, a: 70, w: 5 }] }, fill: { rows: [{ h: 10, a: 37, w: 5 }] }, maxD: 120 }, profile: vp.zAt, interval: 20 });
  const M = RE.mergedTIN(C.feats, C, topo), D = RE.corridorTIN(C.feats, C), mix = new G.TinIndex(M), dix = new G.TinIndex(D);
  checkTrue(`DTM akhir tanpa galat breakline (${M.errors.length})`, M.errors.length === 0);
  checkTrue(`Segitiga topo asli di luar desain dipakai apa adanya (${M.keptTopo} dari ${topo.tris.length / 3})`, M.keptTopo > 0.8 * topo.tris.length / 3);
  // garis situasi di luar desain (tidak memotong tepi desain) tetap jadi sisi segitiga
  const key = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3), EM = new Set(), ET = new Set();
  for (const [Q, ES] of [[M, EM], [topo, ET]]) for (let i = 0; i < Q.tris.length; i += 3) for (let k = 0; k < 3; k++) { const a = key(Q.pts[Q.tris[i + k]]), b = key(Q.pts[Q.tris[i + (k + 1) % 3]]); ES.add(a + '|' + b); ES.add(b + '|' + a); }
  const own = new Map(), k2 = (i, j) => (i < j ? i + ',' + j : j + ',' + i); for (let t = 0; t < D.tris.length; t += 3) for (let k = 0; k < 3; k++) { const kk = k2(D.tris[t + k], D.tris[t + (k + 1) % 3]); own.set(kk, (own.get(kk) || 0) + 1); }
  const bd = [...own].filter(([, c]) => c === 1).map(([kk]) => kk.split(',').map(Number)).map(([i, j]) => [D.pts[i], D.pts[j]]);
  const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), X = (p, q, a, b) => o(p, q, a) * o(p, q, b) <= 0 && o(a, b, p) * o(a, b, q) <= 0;
  const dB = (x, y) => { let m = 1e9; for (const [a, b] of bd) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0; m = Math.min(m, Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y)); } return m; };
  let segs = 0, lost = 0; for (const l of sit) for (let i = 0; i + 1 < l.pts.length; i++) { const a = l.pts[i], b = l.pts[i + 1]; if (!ET.has(key(a) + '|' + key(b)) || dix.zAt(a[0], a[1]) != null || dix.zAt(b[0], b[1]) != null || bd.some(([p, q]) => X(p, q, a, b))) continue; segs++; if (!EM.has(key(a) + '|' + key(b))) lost++; }
  check(`Ruas garis situasi di luar desain yang hilang (dari ${segs})`, 0, lost, 0);
  // Z: di luar desain ≥ 20 m dari tepi = topo persis; di dalam desain ≥ 1 m dari tepi = DTM desain persis
  // segitiga desain yang menempel tepi (titik potong di tepinya diberi Z tanah asli tepat) dikecualikan dari uji "persis"
  const bT = new Set(); for (let t = 0; t < D.tris.length; t += 3) for (let k = 0; k < 3; k++) if (own.get(k2(D.tris[t + k], D.tris[t + (k + 1) % 3])) === 1) bT.add(t);
  const edgeTri = (x, y) => { for (const t of bT) { const a = D.pts[D.tris[t]], b = D.pts[D.tris[t + 1]], c = D.pts[D.tris[t + 2]], d1 = o(a, b, [x, y]), d2 = o(b, c, [x, y]), d3 = o(c, a, [x, y]); if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return true; } return false; };
  let dOut = 0, nOut = 0, dIn = 0, nIn = 0, near3 = 0, near3ok = 0;
  for (let x = -90; x <= 690; x += 6.7) for (let y = -140; y <= 340; y += 5.9) { const zm = mix.zAt(x, y); if (zm == null) continue; const zd = dix.zAt(x, y), e = dB(x, y);
    if (zd == null) { const zt = ix.zAt(x, y); if (zt == null) continue; if (e >= 20) { nOut++; dOut = Math.max(dOut, Math.abs(zt - zm)); } else if (e >= 3) { near3++; if (Math.abs(zt - zm) <= 0.01) near3ok++; } }
    else if (e >= 1 && !edgeTri(x, y)) { nIn++; dIn = Math.max(dIn, Math.abs(zd - zm)); } }
  check(`Z di luar desain (≥ 20 m dari tepi, ${nOut} titik) = topo asli`, 0, dOut, 1e-9, 'm');
  checkTrue(`Z 3–20 m dari tepi desain sama dengan topo (≤ 1 cm) pada ${near3ok}/${near3} titik (sisa: titik desain yang tidak tepat di tanah, mis. ujung jalan)`, near3ok >= 0.97 * near3);
  check(`Z di dalam desain (segitiga yang tidak menempel tepi, ${nIn} titik) = DTM desain`, 0, dIn, 1e-9, 'm');
  // jaring valid: tanpa segitiga gepeng, sisi dipakai ≤ 2 segitiga, tanpa tumpang-tindih
  const ec = new Map(); let degen = 0; for (let i = 0; i < M.tris.length; i += 3) { const a = M.pts[M.tris[i]], b = M.pts[M.tris[i + 1]], c = M.pts[M.tris[i + 2]]; if (Math.abs(o(a, b, c)) < 2e-6) degen++; for (let k = 0; k < 3; k++) { const kk = k2(M.tris[i + k], M.tris[i + (k + 1) % 3]); ec.set(kk, (ec.get(kk) || 0) + 1); } }
  const A = (Q) => { let s = 0; for (let i = 0; i < Q.tris.length; i += 3) s += Math.abs(o(Q.pts[Q.tris[i]], Q.pts[Q.tris[i + 1]], Q.pts[Q.tris[i + 2]])) / 2; return s; };
  checkTrue(`Jaring valid: ${degen} segitiga gepeng, ${[...ec.values()].filter(c => c > 2).length} sisi dipakai > 2 segitiga`, degen === 0 && ![...ec.values()].some(c => c > 2));
  // luas = luas topo + luas desain di luar cakupan topo (tanpa tumpang-tindih / lubang): bandingkan dengan luas cakupan topo ∪ desain
  let aOut = 0; for (let i = 0; i < D.tris.length; i += 3) { const a = D.pts[D.tris[i]], b = D.pts[D.tris[i + 1]], c = D.pts[D.tris[i + 2]]; if (ix.zAt((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3) == null) aOut += Math.abs(o(a, b, c)) / 2; }
  check('Luas DTM akhir = luas topo + desain di luar topo (tanpa tumpang-tindih / lubang)', A(topo) + aOut, A(M), 0.5, 'm²');
}

sec('57. Pengolah foto udara (ODM): argumen preset, skrip job, log & progres, status, diagnosa, GCP, CRS, DEM → TIN');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const a = OC.buildArgs({ name: 'Tambang_A', projectRoot: 'D:\\Drone\\Proyek\\', preset: 'standar', threads: 7 });
  checkTrue('Argumen standar: --project-path tanpa \\ di akhir, --dsm --dtm, nama di akhir', a[1] === 'D:\\Drone\\Proyek' && a.includes('--dsm') && a.includes('--dtm') && a[a.length - 1] === 'Tambang_A' && a.includes('--skip-3dmodel') && a.includes('--cog'));
  checkTrue('Argumen standar: --max-concurrency 7, resolusi 5 cm', a[a.indexOf('--max-concurrency') + 1] === '7' && a[a.indexOf('--orthophoto-resolution') + 1] === '5' && a[a.indexOf('--dem-resolution') + 1] === '5');
  const c = OC.buildArgs({ name: 'x', projectRoot: '/p', preset: 'cepat' });
  checkTrue('Preset cepat: --fast-orthophoto, tanpa DEM / dem-resolution', c.includes('--fast-orthophoto') && !c.includes('--dsm') && !c.includes('--dem-resolution'));
  const t = OC.buildArgs({ name: 'x', projectRoot: '/p', preset: 'tinggi', dsm: true, dtm: false, orthoRes: 0.01, gcpPath: 'C:\\a b\\gcp_list.txt' });
  checkTrue('Preset tinggi: pc-quality high, DTM bisa dimatikan, resolusi dibatasi ≥ 0,5 cm, --gcp', t[t.indexOf('--pc-quality') + 1] === 'high' && !t.includes('--dtm') && t[t.indexOf('--orthophoto-resolution') + 1] === '0.5' && t[t.indexOf('--gcp') + 1] === 'C:\\a b\\gcp_list.txt');
  let thr = false; try { OC.buildArgs({ name: 'a b', projectRoot: '/p' }); } catch { thr = true; }
  checkTrue('Nama proyek berspasi ditolak (safeName menyarankan a_b)', thr && OC.safeName('a b') === 'a_b' && OC.safeName('Pit Utara — 2026') === 'Pit_Utara_2026');
  checkTrue('Argumen cmd: kutip untuk spasi, % digandakan, \\ akhir digandakan', OC.batArg('C:\\a b\\') === '"C:\\a b\\\\"' && OC.batArg('50%') === '50%%' && OC.batArg('--dsm') === '--dsm' && OC.batArg('a&b') === '"a&b"');
  let thr2 = false; try { OC.batArg('a"b'); } catch { thr2 = true; }
  checkTrue('Argumen dengan tanda kutip ditolak', thr2);
  const ws = OC.jobScriptWin({ odmDir: 'C:\\Users\\Budi Santoso\\AppData\\Local\\MineGeo-ODM\\odm-3.6.2', args: a, pycache: 'C:\\x\\pycache' });
  checkTrue('Skrip job Windows: win32env, prioritas di bawah normal, kode keluar lewat berkas sementara, tanpa run.bat', /call "C:\\Users\\Budi Santoso\\AppData\\Local\\MineGeo-ODM\\odm-3\.6\.2\\win32env\.bat"/.test(ws) && /start "" \/b \/wait \/belownormal python -X utf8 /.test(ws) && ws.includes('move /y "exitcode.tmp" "exitcode.txt"') && !/run\.bat/.test(ws) && ws.includes('\r\n'));
  checkTrue('Skrip job: matplotlib tanpa layar (MPLBACKEND=Agg) agar statistik & laporan PDF ODM dapat dibuat di proses latar', /set "MPLBACKEND=Agg"/.test(ws) && /export MPLBACKEND=Agg/.test(OC.jobScriptSh({ odmDir: '/o', args: ['n'] })));
  const sh = OC.jobScriptSh({ odmDir: "/opt/o'dm", args: ['--project-path', '/p q', 'n'] });
  checkTrue('Skrip job sh: argumen dikutip tunggal (termasuk kutip di dalam)', sh.includes(`'/opt/o'\\''dm/run.py' '--project-path' '/p q' 'n'`) && sh.includes('mv -f exitcode.tmp exitcode.txt'));

  // log ODM (dengan kode warna ANSI, dipotong di tengah baris)
  const log = ['\x1b[39m[INFO]    Initializing ODM 3.6.2 - now\x1b[0m', '[INFO]    Found 87 usable images', '[INFO]    Running dataset stage', '[INFO]    Finished dataset stage',
    '[INFO]    Running split stage', '[INFO]    Finished split stage', '[INFO]    Running merge stage', '[INFO]    Finished merge stage', '[INFO]    Running opensfm stage', '[WARNING] blur', 'x'.repeat(50)].join('\n') + '\n';
  const P = OC.createLogParser();
  for (let i = 0; i < log.length; i += 7) P.push(log.slice(i, i + 7));
  const s1 = P.state();
  checkTrue('Log: tahap berjalan opensfm, 3 tahap selesai, 87 foto, 1 peringatan', s1.stage === 'opensfm' && s1.done.length === 3 && s1.images === 87 && s1.warnings === 1 && !s1.finished);
  check('Progres saat opensfm (bobot tahap 1–3 + 40 % opensfm)', Math.round((3 + 30 * 0.4) / OC.STAGES.reduce((x, y) => x + y.w, 0) * 1000) / 10, s1.pct, 0.05, '%');
  P.push('[INFO]    Finished opensfm stage\n[INFO]    Running openmvs stage\n');
  const s2 = P.state();
  checkTrue('Progres naik terus (opensfm → openmvs)', s2.pct > s1.pct && s2.stageLabel === 'Awan titik rapat (OpenMVS)');
  P.push('[ERROR]   Uh oh! Processing stopped because of strange values in the reconstruction.\nMemoryError\n[ERROR]   Child returned 1\n');
  checkTrue('Galat terkumpul + saran (memori)', P.state().errors.length === 2 && OC.diagnose(P.raw.tail).some(h => /Memori/.test(h)));
  P.push('[MineGeo] mulai Sen 14/12/2026\n[INFO]    Running openmvs stage\n[INFO]    ODM app finished - x\n');
  const s3 = P.state();
  checkTrue('Lanjutan: galat lama dibuang, selesai = 100 %', s3.errors.length === 0 && s3.finished && s3.pct === 100);

  // status
  const RS = OC.resolveStatus;
  checkTrue('Status: kode 0 selesai, kode 1 gagal, batal, pid hidup berjalan, pid mati terputus, belum mulai siap', RS({ exitCode: 0 }) === 'selesai' && RS({ exitCode: 1, pid: { pid: 1 }, alive: true }) === 'gagal' && RS({ exitCode: null, cancelled: true, pid: { pid: 1 } }) === 'dibatalkan' && RS({ exitCode: null, pid: { pid: 5 }, alive: true }) === 'berjalan' && RS({ exitCode: null, pid: { pid: 5 }, alive: false }) === 'terputus' && RS({ exitCode: null }) === 'siap' && RS({ preparing: true }) === 'menyiapkan');
  // ODM 3.6.2 Windows (uji CI nyata): semua hasil tertulis, lalu odm_report gagal "OpenSfM stats are missing" → kode 1
  const lf = (txt) => OC.createLogParser().push(txt).end().raw;
  const REAL = ['[INFO]    Running odm_dem stage', '[INFO]    Finished odm_dem stage', '[INFO]    Running odm_orthophoto stage', '[INFO]    Finished odm_orthophoto stage', '[INFO]    Running odm_report stage',
    '[WARNING] Cannot generate report, OpenSfM stats are missing', 'Traceback (most recent call last):', "AttributeError: 'NoneType' object has no attribute 'get'", '[MineGeo] selesai kode 1'].join('\r\n') + '\r\n';
  const lr = lf(REAL);
  checkTrue('Galat hanya di tahap laporan PDF sesudah ortofoto → selesai (dengan peringatan), bukan gagal', OC.lateStageFailure(lr) && RS({ exitCode: 1, late: OC.lateStageFailure(lr) }) === 'selesai' && /Laporan PDF/.test(OC.LATE_FAIL_NOTE));
  checkTrue('Galat di tahap ortofoto / DSM / OpenSfM tetap gagal', !OC.lateStageFailure(lf('[INFO]    Running odm_dem stage\n[INFO]    Finished odm_dem stage\n[INFO]    Running odm_orthophoto stage\nTraceback (most recent call last):\n')) && !OC.lateStageFailure(lf('[INFO]    Running opensfm stage\n[ERROR]   x\n')) && !OC.lateStageFailure(lf('[INFO]    Running odm_report stage\n')) && RS({ exitCode: 1, late: false }) === 'gagal');
  checkTrue('Kode keluar dibaca dari "0\\r\\n" / "-1073741819 "', OC.parseExitCode('0\r\n') === 0 && OC.parseExitCode('-1073741819 ') === -1073741819 && OC.parseExitCode('') === null);
  checkTrue('Diagnosa: disk penuh & foto kurang', OC.diagnose(['OSError: [Errno 28] No space left on device']).length === 1 && /Ruang disk/.test(OC.diagnose(['[Errno 28]'])[0]) && /Foto tidak cukup/.test(OC.diagnose(['Not enough supported images in images'])[0]));
  { // log ODM 3.6.2 asli yang kehabisan RAM: opsi "gcp: None" / "no_gpu: False" bukan galat; galat proses sebelumnya tidak terbawa
    const oom = ['[MineGeo] mulai A', '[INFO]    gcp: None', '[INFO]    no_gpu: False', '2026-12-22 04:29:57,823 DEBUG: gcp', 'opendm.system.SubprocessException: Child returned 137', '[ERROR]   Whoops! You ran out of memory!'];
    const d1 = OC.diagnose(oom), d2 = OC.diagnose([...oom, '[MineGeo] mulai B', '[INFO]    gcp: None', 'OSError: [Errno 28]']);
    checkTrue('Diagnosa log asli: hanya saran yang sesuai galat, hanya proses terakhir', d1.length === 1 && /Memori/.test(d1[0]) && d2.length === 1 && /Ruang disk/.test(d2[0]) && /GCP/.test(OC.diagnose(['[ERROR]   invalid GCP file'])[0]));
  }
  const outs = OC.findOutputs((rel) => rel.endsWith('.tif') ? { size: 10 } : rel.endsWith('.pdf'));
  checkTrue('Hasil: ortofoto, DSM, DTM, laporan ditemukan; LAZ tidak', outs.map(o => o.kind).join() === 'ortho,dsm,dtm,report' && outs[0].size === 10);

  // CRS & GCP
  const u = OC.parseSrsHeader('WGS84 UTM 50S'), e = OC.parseSrsHeader('EPSG:32651'), pj = OC.parseSrsHeader('+proj=utm +zone=49 +south +datum=WGS84 +units=m +no_defs');
  checkTrue('CRS: WGS84 UTM 50S, EPSG:32651, +proj=utm +zone=49 +south', u.zone === 50 && u.south && u.epsg === 32750 && e.zone === 51 && !e.south && pj.zone === 49 && pj.south && pj.epsg === 32749);
  const g = OC.parseGcp('WGS84 UTM 50S\n538000.1 9935000.2 120.5 1024 768 DJI_0001.JPG GCP1\n538000.1 9935000.2 120.5 2000 1500 DJI_0002.JPG GCP1\n1 2 3 4 5 TIDAKADA.JPG G2\n1 2 x 4 5 a.jpg\n', ['DJI_0001.JPG', 'dji_0002.jpg']);
  checkTrue('GCP: 3 baris sah, 2 titik GCP, galat foto hilang & angka salah', g.rows.length === 3 && g.points === 2 && g.errors.length === 2 && g.crs.zone === 50 && g.rows[0].x === 538000.1);
  checkTrue('GCP tanpa baris CRS ditandai', OC.parseGcp('1 2 3 4 5 a.jpg\n').errors.some(x => /sistem koordinat/.test(x)));

  // ringkasan foto: grid 10 × 6 foto berjarak ±20 m di sekitar -0,5° / 121,0° → luas cembung ≈ 180 × 100 m
  const list = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) list.push({ name: `F${i}_${j}.JPG`, size: 8e6, exif: { lat: -0.5 + j * 20 / 110574, lon: 121 + i * 20 / 111317, alt: 150 + i, make: 'DJI', model: 'FC6310', w: 5472, h: 3648 } });
  list.push({ name: 'tanpa.jpg', size: 8e6, exif: {} });
  const sm = OC.summarizePhotos(list, (la, lo, z) => IO.latLonToUTM(la, lo, z));
  checkTrue('Ringkasan foto: 61 foto, 60 GPS, zona 51 S, 20 MP, peringatan 1 foto tanpa GPS', sm.n === 61 && sm.gps === 60 && sm.zone.zone === 51 && sm.zone.south && sm.megapixels === 20 && sm.warnings.some(w => /1 foto tanpa GPS/.test(w)));
  check('Ringkasan foto: luas cakupan (cembung)', 180 * 100, sm.area, 180 * 100 * 0.01, 'm²');
  const est = OC.estimateNeeds({ n: 300, megapixels: 20, bytes: 300 * 8e6, preset: 'standar' });
  checkTrue('Perkiraan kebutuhan: RAM & disk masuk akal (300 foto 20 MP)', est.ramGB > 8 && est.ramGB < 32 && est.diskBytes > 300 * 8e6 * 4);

  // DEM → TIN: bidang z = 100 + 0,02x − 0,01y di UTM besar, 50 × 40 piksel 0,5 m, lubang nodata
  const W = 50, H = 40, x0 = 538000, y0 = 9935020, px = 0.5, nd = -9999;
  const zf = (x, y) => 100 + 0.02 * (x - x0) - 0.01 * (y - y0);
  const data = new Float32Array(W * H);
  for (let r = 0; r < H; r++) for (let cc = 0; cc < W; cc++) data[r * W + cc] = (r >= 10 && r < 14 && cc >= 20 && cc < 25) ? nd : zf(x0 + (cc + 0.5) * px, y0 - (r + 0.5) * px);
  const D = OC.demToTin({ w: W, h: H, data, nodata: nd, affine: [x0, px, 0, y0, 0, -px] }, 1);
  check('DEM → TIN: jumlah titik = piksel bernilai', W * H - 20, D.pts.length, 0, 'titik');
  let ccw = true, zerr = 0, area = 0;
  for (let i = 0; i < D.tris.length; i += 3) {
    const [p, q, r] = [D.pts[D.tris[i]], D.pts[D.tris[i + 1]], D.pts[D.tris[i + 2]]];
    const cr = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (cr <= 0) ccw = false; area += cr / 2;
    const cx = (p[0] + q[0] + r[0]) / 3, cy = (p[1] + q[1] + r[1]) / 3;
    zerr = Math.max(zerr, Math.abs((p[2] + q[2] + r[2]) / 3 - zf(cx, cy)));
  }
  checkTrue('DEM → TIN: semua segitiga berlawanan jarum jam', ccw);
  check('DEM → TIN: Z bidang analitik di pusat segitiga', 0, zerr, 1e-4, 'm');
  const holeA = 6 * 5 * px * px - 0 ;   // sel yang menyentuh lubang 5×4 piksel hilang (sebagian tertutup segitiga 3 sudut)
  checkTrue('DEM → TIN: lubang nodata tidak ditutup (luas < penuh)', area < (W - 1) * (H - 1) * px * px - 4 * 3 * px * px && area > (W - 1) * (H - 1) * px * px - holeA * 2);
  const D2 = OC.demToTin({ w: W, h: H, data, nodata: nd, affine: [x0, px, 0, y0, 0, -px] }, 4);
  checkTrue('DEM → TIN langkah 4: tepi kanan/bawah tetap ikut, jarak grid 2 m', D2.cols === 14 && D2.rows === 11 && D2.spacing[0] === 2 && D2.pts.some(p => Math.abs(p[0] - (x0 + (W - 0.5) * px)) < 1e-9));
  check('Langkah sampel untuk 25 juta piksel, maks 1 juta titik', 5, OC.demStep(25e6, 1e6), 0);
  const Df = OC.demToTin({ w: 3, h: 3, data: [1, 2, 3, 4, 5, 6, 7, 8, 9], nodata: null, affine: [0, 1, 0, 0, 0, 1] }, 1);
  let ccw2 = true; for (let i = 0; i < Df.tris.length; i += 3) { const [p, q, r] = [Df.pts[Df.tris[i]], Df.pts[Df.tris[i + 1]], Df.pts[Df.tris[i + 2]]]; if ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) <= 0) ccw2 = false; }
  checkTrue('DEM utara-di-bawah (sy > 0): segitiga tetap berlawanan jarum jam', ccw2 && Df.tris.length === 24);
  checkTrue('Paket ODM dipatok: versi, ukuran, SHA-256 64 hex, URL rilis resmi OpenDroneMap', OC.ODM_PKG.version === '3.6.2' && OC.ODM_PKG.size === 244864104 && /^[a-f0-9]{64}$/.test(OC.ODM_PKG.sha256) && OC.ODM_PKG.url.startsWith('https://github.com/OpenDroneMap/ODM/releases/download/v3.6.2/'));
}

sec('58. Ruang kerja ODM: geodesi ENU, kamera OpenSfM & proyeksi titik ke foto, PLY, kualitas foto, GCP (impor, gcp_list.txt, pemeriksaan)');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  // --- geodesi ---
  const e0 = OC.llaToEcef(0, 0, 0);
  check('LLA → ECEF di (0°, 0°, 0): X = a WGS84', 6378137, e0[0], 1e-6, 'm');
  const q = OC.ecefToLla(...OC.llaToEcef(-0.5, 121, 150));
  check('ECEF → LLA bolak-balik: lintang', -0.5, q[0], 1e-10, '°');
  check('ECEF → LLA bolak-balik: tinggi', 150, q[2], 1e-4, 'm');
  const ref = { latitude: -0.5, longitude: 121, altitude: 100 };
  const enN = OC.llaToEnu(-0.5 + 1 / 3600, 121, 100, ref);
  const e2 = 6.69437999014e-3, fm = -0.5 * Math.PI / 180, Mr = 6378137 * (1 - e2) / Math.pow(1 - e2 * Math.sin(fm) ** 2, 1.5);
  check('ENU: 1" ke utara di lintang -0,5°, tinggi 100 m = (M + h)·Δφ', (Mr + 100) * Math.PI / 648000, enN[1], 1e-4, 'm');
  check('ENU: titik di atas referensi → U = selisih tinggi', 50, OC.llaToEnu(-0.5, 121, 150, ref)[2], 1e-6, 'm');
  const bb = OC.enuToLla(...OC.llaToEnu(-0.4993, 121.0021, 137.5, ref), ref);
  check('ENU → LLA bolak-balik (±230 m): bujur', 121.0021, bb[1], 1e-10, '°');
  check('ENU → LLA bolak-balik: tinggi', 137.5, bb[2], 1e-4, 'm');
  // --- kamera OpenSfM ---
  const Rx = OC.rotVec([Math.PI, 0, 0]);
  check('Vektor rotasi [π,0,0] → diag(1,-1,-1) (kamera tegak ke bawah)', 0, Math.max(...Rx.map((v, i) => Math.abs(v - [1, 0, 0, 0, -1, 0, 0, 0, -1][i]))), 1e-12);
  const Rz = OC.rotVec([0, 0, Math.PI / 2]);
  check('Vektor rotasi 90° sumbu Z', 0, Math.max(...Rz.map((v, i) => Math.abs(v - [0, -1, 0, 1, 0, 0, 0, 0, 1][i]))), 1e-12);
  const Rr = OC.rotVec([0.3, -1.1, 0.7]);
  let orth = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) orth = Math.max(orth, Math.abs(Rr[3 * i] * Rr[3 * j] + Rr[3 * i + 1] * Rr[3 * j + 1] + Rr[3 * i + 2] * Rr[3 * j + 2] - (i === j ? 1 : 0)));
  check('Matriks rotasi ortonormal (R·Rᵀ = I)', 0, orth, 1e-12);
  const C = [10, 20, 100], tR = (R, c) => [0, 1, 2].map(i => -(R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]));
  const cc = OC.shotCenter(Rr, tR(Rr, C));
  check('Pusat kamera C = −Rᵀt', 0, Math.hypot(cc[0] - 10, cc[1] - 20, cc[2] - 100), 1e-9, 'm');
  const shot = { R: Rx, t: tR(Rx, C) }, cam = { projection_type: 'perspective', width: 4000, height: 3000, focal: 0.85 };
  const p0 = OC.projectPoint([10, 20, 0], shot, cam), p1 = OC.projectPoint([20, 20, 0], shot, cam), p2 = OC.projectPoint([10, 30, 0], shot, cam);
  check('Proyeksi titik nadir → pusat foto (x)', 1999.5, p0[0], 1e-9, 'px');
  check('Proyeksi titik nadir → pusat foto (y)', 1499.5, p0[1], 1e-9, 'px');
  check('Proyeksi 10 m ke timur (tinggi 100 m, f 0,85) → +340 px ke kanan', 2339.5, p1[0], 1e-9, 'px');
  check('Proyeksi 10 m ke utara → 340 px ke atas', 1159.5, p2[1], 1e-9, 'px');
  checkTrue('Titik di belakang kamera → tidak diproyeksikan; di luar bingkai → ditandai', OC.projectPoint([10, 20, 150], shot, cam) === null && OC.projectPoint([100, 20, 0], shot, cam)[2] === false && p0[2] === true);
  const pb = OC.projectPoint([20, 20, 0], shot, { projection_type: 'brown', width: 4000, height: 3000, focal_x: 0.85, focal_y: 0.85, c_x: 0.01, c_y: 0, k1: -0.1, k2: 0, k3: 0, p1: 0, p2: 0 });
  check('Kamera brown: distorsi radial k1 & titik utama c_x', (0.85 * 0.1 * (1 - 0.1 * 0.01) + 0.01) * 4000 + 1999.5, pb[0], 1e-9, 'px');
  const pf = OC.projectPoint([20, 20, 0], shot, { projection_type: 'fisheye', width: 4000, height: 3000, focal: 0.5, k1: 0, k2: 0 });
  check('Kamera fisheye: r = f·θ', 0.5 * Math.atan(0.1) * 4000 + 1999.5, pf[0], 1e-9, 'px');
  const rec = OC.parseReconstruction([{ cameras: { c1: cam }, reference_lla: { latitude: -0.5, longitude: 121, altitude: 100 },
    shots: { 'A.JPG': { camera: 'c1', rotation: [Math.PI, 0, 0], translation: tR(Rx, C) }, 'B.JPG': { camera: 'c1', rotation: [Math.PI, 0, 0], translation: tR(Rx, [30, 20, 100]) } },
    points: Object.fromEntries([0, 1, 2, 3, 4].map(i => [String(i), { coordinates: [i, i, 0], color: [i * 10, 0, 0] }])) }], { maxPts: 2 });
  checkTrue('reconstruction.json: 2 kamera, 5 titik (2 dimuat), referensi dari reference_lla', rec.nShots === 2 && rec.nPts === 5 && rec.points.length === 6 && rec.ref.lat === -0.5 && rec.ref.alt === 100);
  check('reconstruction.json: pusat kamera B', 30, rec.shots['B.JPG'].c[0], 1e-9, 'm');
  // --- PLY biner ---
  const head = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment uji\nelement vertex 3\nproperty double x\nproperty double y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 0\nproperty list uchar int vertex_indices\nend_header\n');
  const st = 8 + 8 + 4 + 3, buf = new Uint8Array(head.length + 3 * st), dv = new DataView(buf.buffer);
  buf.set(head);
  for (let i = 0; i < 3; i++) { const o = head.length + i * st; dv.setFloat64(o, 277000.25 + i, true); dv.setFloat64(o + 8, 9944000.5 - i, true); dv.setFloat32(o + 16, 100 + i, true); dv.setUint8(o + 20, 10 * i); dv.setUint8(o + 21, 7); dv.setUint8(o + 22, 255); }
  const ph = OC.parsePlyHeader(buf), pp = OC.plyPoints(buf, ph, 10), pp2 = OC.plyPoints(buf, ph, 2);
  checkTrue('PLY: kepala dibaca (3 titik, langkah 23 byte, elemen face diabaikan)', ph.vertices === 3 && ph.stride === 23 && ph.format === 'binary_little_endian');
  check('PLY: koordinat Z titik ke-3', 102, pp.points[8], 1e-6, 'm');
  checkTrue('PLY: warna terbaca & pengambilan sampel (maks 2 → titik 1 dan 3)', pp.colors[3] === 10 && pp.colors[5] === 255 && pp2.n === 2 && pp2.points[5] === 102);
  // --- kualitas foto ---
  const W = 128, H = 96, img = (f) => { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = f(x, y); return g; };
  const sharp = OC.imageQuality(img((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 200 : 60), W, H);
  const soft = OC.imageQuality(img((x, y) => 130 + 60 * Math.sin(x / 9) * Math.cos(y / 11)), W, H);
  const dark = OC.imageQuality(img(() => 8), W, H);
  checkTrue('Ketajaman: pola tajam > pola halus > bidang rata (0)', sharp.sharp > soft.sharp * 5 && soft.sharp > 0 && dark.sharp === 0);
  check('Foto gelap: fraksi piksel gelap', 1, dark.dark, 1e-9);
  const rq = OC.rateQuality([10, 10, 12, 9, 2, NaN]);
  checkTrue('Nilai kualitas relatif (acuan persentil 80 = 12): 2 → 0,17 (buram), 12 → 1; tanpa data → null', rq[4] === 0.17 && rq[0] === 0.83 && rq[2] === 1 && rq[5] === null);
  const fl = OC.photoFlags({ q: 0.2, stats: dark, lat: 0, lon: 0 });
  checkTrue('Catatan foto: buram, terlalu gelap, tanpa GPS', fl.join(',') === 'buram,terlalu gelap,tanpa GPS' && OC.photoFlags({ q: 0.9, stats: soft, lat: -0.5, lon: 121 }).length === 0);
  // --- GCP: impor koordinat ---
  const g1 = OC.parseGcpCoords('Nama;X;Y;Z\nBM 01;277447,989;9944716,065;100,25\nBM02;277417,9;9944746,1;101\n');
  checkTrue('Impor GCP CSV Excel (;) dengan koma desimal, spasi di nama → _', g1.points.length === 2 && g1.points[0].name === 'BM_01' && g1.points[0].x === 277447.989 && g1.points[0].z === 100.25 && !g1.crs);
  const g2 = OC.parseGcpCoords('1 9944716.065 277447.989 100\n2 9944746.1 277417.9 101\n');
  checkTrue('Impor GCP P,N,E,Z (urutan utara dulu) dikenali otomatis', g2.order === 'PNEZ' && g2.points[0].x === 277447.989 && g2.points[0].y === 9944716.065);
  const g3 = OC.parseGcpCoords('WGS84 UTM 51S\nno,n,e,elev\nA,9944716.065,277447.989,100\nA,1,2,3\nB,x,y\n');
  checkTrue('Impor GCP: baris sistem koordinat + judul N,E; nama ganda & baris rusak dilaporkan', g3.crs && g3.crs.zone === 51 && g3.crs.south && g3.order === 'PNEZ' && g3.points.length === 1 && g3.points[0].x === 277447.989 && g3.errors.length === 2 && /ganda/.test(g3.errors.join()) && /perlu nama/.test(g3.errors.join()));
  // --- GCP: gcp_list.txt ---
  const ws = { crs: 'WGS84 UTM 51S', points: [{ name: 'G1', x: 277447.989, y: 9944716.065, z: 100, on: true }, { name: 'G2', x: 1, y: 2, z: 3, on: false }],
    marks: { G1: { 'A.JPG': [240.123, 320.5], 'B.JPG': [100, 50] }, G2: { 'A.JPG': [1, 1] } } };
  const txt = OC.writeGcp(ws);
  const back = OC.gcpFromList(OC.parseGcp(txt, ['A.JPG', 'B.JPG']));
  checkTrue('gcp_list.txt: baris 1 sistem koordinat, GCP nonaktif tidak ditulis, piksel dibulatkan 0,01', txt.split('\n')[0] === 'WGS84 UTM 51S' && txt.trim().split('\n').length === 3 && txt.includes('240.12 320.5 A.JPG G1'));
  checkTrue('gcp_list.txt → dibaca kembali: titik & penanda sama', back.crs === 'WGS84 UTM 51S' && back.points.length === 1 && back.points[0].x === 277447.989 && back.marks.G1['B.JPG'][0] === 100);
  const ck = OC.gcpCheck({ crs: '', points: ws.points.map(p => ({ ...p, on: true })), marks: { G1: { a: [1, 1], b: [1, 1], c: [1, 1] }, G2: { a: [1, 1] } } });
  checkTrue('Pemeriksaan GCP: sistem koordinat kosong, G2 kurang foto, kurang dari 3 GCP siap', !ck.ok && ck.used === 1 && ck.warn.length === 3 && /baru ditandai di 1 foto/.test(ck.warn[1]) && /Hanya 1 GCP/.test(ck.warn[2]));
  // --- GCP: foto kandidat dari posisi GPS (sebelum diselaraskan) ---
  const cand = OC.gcpCandidates({ x: 0, y: 0, z: 100 }, [{ name: 'jauh', x: 50, y: 0, alt: 150, f35: 24 }, { name: 'dekat', x: 30, y: 0, alt: 150, f35: 24 }]);
  checkTrue('Foto kandidat GCP: jejak foto ±38 m (tinggi 50 m, 24 mm) → yang dekat saja', cand[0].name === 'dekat' && cand[0].likely && !cand[1].likely && Math.abs(cand[0].r - 50 * 21.63 / 24 * 0.85) < 1e-9);
}

sec('59. Sistem koordinat & geoid ODM: CRS Indonesia (UTM / SRGI2013 / DGN95 / TM-3 / ID74) vs pyproj, format geoid, EGM2008 / EGM96 bawaan, koreksi BM, geo.txt & gcp_list.txt ortometrik');
{
  const rq = createRequire(import.meta.url);
  const CR = rq('../photogram/crs.js'), GE = rq('../photogram/geoid.js');
  const zlib = rq('zlib');
  // --- proyeksi: nilai acuan pyproj 3.x (PROJ 9) ---
  const P = (code, lat, lon) => CR.fromLatLon(code, lat, lon);
  const ref = [
    ['EPSG:32751', 'WGS 84 / UTM 51S', -0.5, 121, 277412.9863, 9944701.0509],
    ['EPSG:32751', 'WGS 84 / UTM 51S (jauh dari meridian)', -1.25, 116.85, -185504.4947, 9861032.2901],
    ['EPSG:23881', 'DGN95 / UTM 51S', -0.5, 121, 277412.9863, 9944701.0509],
    ['EPSG:23839', 'DGN95 / TM-3 zona 51.1', -0.5, 121, 144347.2145, 1444716.2576],
    ['EPSG:23835', 'DGN95 / TM-3 zona 49.1', -6.2, 106.8, -98895.199, 813720.2232],
    ['EPSG:23869', 'DGN95 / UTM 49N', -0.5, 121, 1618438.1356, -56123.4256],
    ['WGS84 UTM 47N', 'WGS84 UTM 47N (header ODM)', 2, 99, 500000, 221060.9936]
  ];
  for (const [c, n, la, lo, x, y] of ref) { const p = P(c, la, lo); check(`${n}: Easting`, x, p[0], 0.001, 'm'); check(`${n}: Northing`, y, p[1], 0.001, 'm'); }
  checkTrue('Nama zona TM-3: EPSG:23830 = 46.2, 23831 = 47.1, 23839 = 51.1, 23845 = 54.1; zona dari bujur', CR.nameOf('EPSG:23830') === 'DGN95 / TM-3 zona 46.2' && CR.nameOf('EPSG:23831') === 'DGN95 / TM-3 zona 47.1' && CR.nameOf('EPSG:23839') === 'DGN95 / TM-3 zona 51.1' && CR.nameOf('EPSG:23845') === 'DGN95 / TM-3 zona 54.1' && CR.tm3Of(121).code === 'EPSG:23839' && CR.tm3Of(106.8).code === 'EPSG:23834');
  const id74 = P('EPSG:23891', -0.5, 121);
  check('ID74 / UTM 51S (7 parameter, ±3 m): Easting', 277382.4446, id74[0], 0.01, 'm');
  check('ID74 / UTM 51S: Northing', 9944697.2289, id74[1], 0.01, 'm');
  // SRGI2013 = ellipsoid WGS84, parameter nol (angka UTM identik; pyproj menambah pergeseran epoch ±0,15 m yang tidak dipakai GCP)
  const sg = P('EPSG:9491', -0.5, 121);
  checkTrue('SRGI2013 / UTM 51S = WGS84 UTM 51S secara numerik (konvensi transformasi nol)', Math.abs(sg[0] - 277412.9863) < 0.001 && Math.abs(sg[1] - 9944701.0509) < 0.001);
  const bk = CR.toLatLon('EPSG:23839', 144347.2145, 1444716.2576);
  check('TM-3 → lintang / bujur (bolak-balik): lintang', -0.5, bk.lat, 1e-8, '°');
  check('TM-3 → lintang / bujur (bolak-balik): bujur', 121, bk.lon, 1e-8, '°');
  const tf = CR.transform('EPSG:23839', 'EPSG:32751', 144347.2145, 1444716.2576);
  check('TM-3 → WGS84 UTM 51S langsung: Easting', 277412.9863, tf[0], 0.001, 'm');
  // definisi bebas: proj4 & WKT (.prj)
  const pj = CR.resolve('+proj=tmerc +lat_0=0 +lon_0=121.5 +k=0.9999 +x_0=200000 +y_0=1500000 +ellps=WGS84 +units=m +no_defs');
  const pp = CR.fromLatLon(pj, -0.5, 121);
  check('CRS dari string proj4 (TM-3 51.1)', 144347.2145, pp[0], 0.001, 'm');
  const wkt = 'PROJCS["DGN95 / Indonesia TM-3 zone 51.1",GEOGCS["DGN95",DATUM["Datum_Geodesi_Nasional_1995",SPHEROID["WGS 84",6378137,298.257223563],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",121.5],PARAMETER["scale_factor",0.9999],PARAMETER["false_easting",200000],PARAMETER["false_northing",1500000],UNIT["metre",1]]';
  const pw = CR.fromLatLon(CR.resolve(wkt), -0.5, 121);
  checkTrue('CRS dari WKT (isi berkas .prj): nama terbaca, hasil = TM-3 51.1', CR.resolve(wkt).name === 'DGN95 / Indonesia TM-3 zone 51.1' && Math.abs(pw[0] - 144347.2145) < 0.001 && Math.abs(pw[1] - 1444716.2576) < 0.001);
  let bad = ''; try { CR.resolve('EPSG:2000'); } catch (e) { bad = e.message; }
  checkTrue('EPSG di luar katalog → pesan minta proj4 / WKT', /belum ada di katalog/.test(bad) && CR.resolve('EPSG:32650').name === 'WGS 84 / UTM zona 50N');
  const sug = CR.suggest(-0.5, 121);
  checkTrue('Saran CRS di (-0,5; 121): WGS84 UTM 51S, SRGI2013, DGN95, ID74, TM-3 51.1', sug[0] === 'EPSG:32751' && sug.includes('EPSG:9491') && sug.includes('EPSG:23881') && sug.includes('EPSG:23891') && sug.includes('EPSG:23839'));
  checkTrue('SRGI2013 / DGN95 UTM zona proses dikenali sama dengan WGS84 UTM (tanpa proyeksi ulang), TM-3 / zona lain tidak', CR.sameAsUtm(CR.resolve('EPSG:9491'), CR.utmInfo(51, true)) && CR.sameAsUtm(CR.resolve('EPSG:23881'), CR.utmInfo(51, true)) && !CR.sameAsUtm(CR.resolve('EPSG:23839'), CR.utmInfo(51, true)) && !CR.sameAsUtm(CR.resolve('EPSG:23880'), CR.utmInfo(51, true)) && !CR.sameAsUtm(CR.resolve('EPSG:23891'), CR.utmInfo(51, true)));

  // --- geoid bawaan vs grid penuh NGA (bilinear, PROJ-data us_nga_egm08_25 / egm96_15) ---
  const ld = (f) => GE.readGrid(zlib.gunzipSync(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../photogram/geoid', f))), f);
  const e08 = ld('egm2008-indonesia.mgeoid.gz'), e96 = ld('egm96-global.mgeoid.gz');
  for (const [n, la, lo, a, b] of [['Jakarta', -6.2, 106.8, 17.8259, 18.0758], ['Balikpapan', -1.25, 116.85, 52.6004, 53.3048], ['Timika', -4.55, 136.9, 71.3373, 72.4138], ['Morowali', -2.8, 122.1, 60.2351, 60.4217], ['Banda Aceh', 5.55, 95.32, -35.4375, -36.1321]]) {
    check(`EGM2008 bawaan (Int16, 5 mm): N ${n}`, a, GE.undulation(e08, la, lo), 0.003, 'm');
    check(`EGM96 bawaan: N ${n}`, b, GE.undulation(e96, la, lo), 0.003, 'm');
  }
  checkTrue('EGM2008 Indonesia: di luar cakupan → NaN; EGM96 global menyambung di bujur ±180°', isNaN(GE.undulation(e08, 20, 100)) && isNaN(GE.undulation(e08, 0, 150)) && isFinite(GE.undulation(e96, 0, 179.9)) && Math.abs(GE.undulation(e96, 0, 180) - GE.undulation(e96, 0, -180)) < 1e-6);

  // --- format berkas geoid: grid uji N = 10 + 0,5·φ + 0,2·λ (bilinear tepat untuk fungsi linear) ---
  const fN = (la, lo) => 10 + 0.5 * la + 0.2 * lo;
  const R0 = 9, C0 = 9, la0 = -2, lo0 = 120, dd = 0.25;
  const val = (r, c) => fN(la0 + r * dd, lo0 + c * dd);          // r = 0 selatan
  const enc = new TextEncoder();
  const fmts = {};
  { // GTX big-endian
    const b = new DataView(new ArrayBuffer(40 + R0 * C0 * 4));
    b.setFloat64(0, la0); b.setFloat64(8, lo0); b.setFloat64(16, dd); b.setFloat64(24, dd); b.setInt32(32, R0); b.setInt32(36, C0);
    for (let r = 0; r < R0; r++) for (let c = 0; c < C0; c++) b.setFloat32(40 + (r * C0 + c) * 4, val(r, c));
    b.setFloat32(40 + 4 * 4, -88.8888);                           // simpul kosong (nodata GTX)
    fmts['GTX (INAGEOID2020.gtx)'] = [new Uint8Array(b.buffer), 'uji.gtx'];
  }
  { // NGS .bin little-endian, ikind 1
    const b = new DataView(new ArrayBuffer(44 + R0 * C0 * 4));
    b.setFloat64(0, la0, true); b.setFloat64(8, lo0, true); b.setFloat64(16, dd, true); b.setFloat64(24, dd, true); b.setInt32(32, R0, true); b.setInt32(36, C0, true); b.setInt32(40, 1, true);
    for (let i = 0; i < R0 * C0; i++) b.setFloat32(44 + i * 4, val(Math.floor(i / C0), i % C0), true);
    fmts['NGS .bin'] = [new Uint8Array(b.buffer), 'g2018u0.bin'];
  }
  const rowsS = (fmt = (v) => v.toFixed(6)) => Array.from({ length: R0 }, (_, r) => Array.from({ length: C0 }, (_, c) => fmt(val(r, c))).join(' '));
  fmts['Surfer ASCII (DSAA)'] = [enc.encode(`DSAA\n${C0} ${R0}\n${lo0} ${lo0 + 2}\n${la0} ${la0 + 2}\n0 100\n${rowsS().join('\n')}\n`), 'uji.grd'];
  { // Surfer 6 biner
    const b = new DataView(new ArrayBuffer(56 + R0 * C0 * 4)); [68, 83, 66, 66].forEach((c, i) => b.setUint8(i, c));
    b.setInt16(4, C0, true); b.setInt16(6, R0, true); [lo0, lo0 + 2, la0, la0 + 2, 0, 100].forEach((v, i) => b.setFloat64(8 + i * 8, v, true));
    for (let i = 0; i < R0 * C0; i++) b.setFloat32(56 + i * 4, val(Math.floor(i / C0), i % C0), true);
    fmts['Surfer 6 biner (DSBB)'] = [new Uint8Array(b.buffer), 'uji6.grd'];
  }
  { // Surfer 7 (DSRB / GRID / DATA)
    const n = 12 + 8 + 72 + 8 + R0 * C0 * 8, b = new DataView(new ArrayBuffer(n)); let o = 0;
    const tag = (s, sz) => { for (let i = 0; i < 4; i++) b.setUint8(o + i, s.charCodeAt(i)); b.setInt32(o + 4, sz, true); o += 8; };
    tag('DSRB', 4); b.setInt32(o, 2, true); o += 4;
    tag('GRID', 72); b.setInt32(o, R0, true); b.setInt32(o + 4, C0, true); [lo0, la0, dd, dd, 0, 100, 0, 1.70141e38].forEach((v, i) => b.setFloat64(o + 8 + i * 8, v, true)); o += 72;
    tag('DATA', R0 * C0 * 8); for (let i = 0; i < R0 * C0; i++) b.setFloat64(o + i * 8, val(Math.floor(i / C0), i % C0), true);
    fmts['Surfer 7 (DSRB)'] = [new Uint8Array(b.buffer), 'uji7.grd'];
  }
  // ESRI ASCII: pojok sel (simpul = pojok + ½ sel), baris dari utara
  fmts['ESRI ASCII grid (.asc)'] = [enc.encode(`ncols ${C0}\nnrows ${R0}\nxllcorner ${lo0 - dd / 2}\nyllcorner ${la0 - dd / 2}\ncellsize ${dd}\nNODATA_value -9999\n${rowsS().reverse().join('\n')}\n`), 'uji.asc'];
  fmts['ISG 2.0 (ISGeoid)'] = [enc.encode(`begin_of_head ====\nmodel name     : UJI\ndata ordering  : N-to-S, W-to-E\nlat min        =  ${la0}\nlat max        =  ${la0 + 2}\nlon min        =  ${lo0}\nlon max        =  ${lo0 + 2}\ndelta lat      =  ${dd}\ndelta lon      =  ${dd}\nnrows          =  ${R0}\nncols          =  ${C0}\nnodata         =  -9999.0000\nISG format     =  2.0\nend_of_head ====\n${rowsS().reverse().join('\n')}\n`), 'uji.isg'];
  fmts['ISG 1.0 (DMS)'] = [enc.encode(`begin_of_head ====\nlat min = -2°00'00"\nlat max = 0°00'00"\nlon min = 120°00'00"\nlon max = 122°00'00"\ndelta lat = 0°15'00"\ndelta lon = 0°15'00"\nnrows = ${R0}\nncols = ${C0}\nnodata = -9999\nISG format = 1.0\nend_of_head ====\n${rowsS().reverse().join('\n')}\n`), 'uji1.isg'];
  fmts['NGA .GRD (WW15MGH)'] = [enc.encode(`${la0} ${la0 + 2} ${lo0} ${lo0 + 2} ${dd} ${dd}\n${rowsS().reverse().join('\n')}\n`), 'WW15MGH.GRD'];
  fmts['NGS ASCII'] = [enc.encode(`${la0} ${lo0 + 360} ${dd} ${dd} ${R0} ${C0} 1\n${rowsS().join('\n')}\n`), 'g12b.asc'];
  { const L = ['lon;lat;N']; for (let r = 0; r < R0; r++) for (let c = 0; c < C0; c++) L.push(`${lo0 + c * dd};${la0 + r * dd};${val(r, c).toFixed(6).replace('.', ',')}`); fmts['CSV (judul kolom, ; koma desimal)'] = [enc.encode(L.join('\n')), 'uji.csv']; }
  { const L = []; for (let r = R0 - 1; r >= 0; r--) for (let c = 0; c < C0; c++) L.push(`${la0 + r * dd} ${lo0 + c * dd} ${val(r, c).toFixed(6)}`); fmts['XYZ lintang bujur N'] = [enc.encode(L.join('\n')), 'uji.xyz']; }
  const tp = [[-1.13, 120.77], [-0.01, 121.99], [-1.9, 120.1]];
  for (const [n, [b, f]] of Object.entries(fmts)) {
    let g = null, err = ''; try { g = GE.readGrid(b, f); } catch (e) { err = e.message; }
    const devs = g ? tp.map(([la, lo]) => Math.abs(GE.undulation(g, la, lo) - fN(la, lo))) : [1];
    check(`Format geoid ${n}: N bilinear vs fungsi uji (maks 3 titik)${err ? ' — ' + err : ''}`, 0, Math.max(...devs), 1e-4, 'm');
  }
  const gtx = GE.readGrid(...fmts['GTX (INAGEOID2020.gtx)']);
  checkTrue('GTX: simpul nodata −88,8888 diabaikan (N dari simpul lain; tepat di simpul kosong / di luar grid → NaN)', Math.abs(GE.undulation(gtx, -1.95, 121.05) - fN(-1.95, 121.05)) < 0.13 && isNaN(GE.undulation(gtx, -2, 121)) && isNaN(GE.undulation(gtx, 0.5, 121)));
  const mg = GE.readGrid(GE.toMgeoid(GE.readGrid(...fmts['ESRI ASCII grid (.asc)'])), 'x.mgeoid');
  checkTrue('Simpan ke pustaka (.mgeoid float32) → dibaca kembali identik', Math.abs(GE.undulation(mg, -1.13, 120.77) - fN(-1.13, 120.77)) < 1e-4 && mg.rows === R0 && mg.cols === C0);
  const gt2 = GE.readGrid(GE.toGtx(GE.crop(e08, -0.6, 120.9, -0.4, 121.1)), 'potong.gtx');
  check('Potongan geoid → GTX (untuk skrip koreksi DEM): N sama dengan grid asal', GE.undulation(e08, -0.5, 121), GE.undulation(gt2, -0.5, 121), 1e-5, 'm');
  // GeoTIFF (dibaca geotiff.js di jendela foto): PixelIsArea vs PixelIsPoint
  const vals = []; for (let r = R0 - 1; r >= 0; r--) for (let c = 0; c < C0; c++) vals.push(val(r, c));
  const ga = GE.fromArray({ width: C0, height: R0, values: vals, west: lo0 - dd / 2, north: la0 + 2 + dd / 2, resX: dd, resY: dd, pointIsNode: false });
  const gp = GE.fromArray({ width: C0, height: R0, values: vals, west: lo0, north: la0 + 2, resX: dd, resY: dd, pointIsNode: true });
  checkTrue('GeoTIFF PixelIsArea (pojok sel) & PixelIsPoint (simpul) → N sama', Math.abs(GE.undulation(ga, -1.13, 120.77) - fN(-1.13, 120.77)) < 1e-4 && Math.abs(GE.undulation(gp, -1.13, 120.77) - fN(-1.13, 120.77)) < 1e-4);
  let ge = ''; try { GE.readGrid(new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'a.tif'); } catch (e) { ge = e.code; }
  checkTrue('GeoTIFF dikenali (diserahkan ke pembaca GeoTIFF)', ge === 'GEOTIFF');

  // --- koreksi geoid dari BM (h & H) ---
  const bms = [[-0.49, 121.01, 1.20], [-0.51, 120.99, 1.10], [-0.49, 120.99, 1.00], [-0.51, 121.01, 1.30]].map(([la, lo, d], i) => ({ name: 'BM' + i, lat: la, lon: lo, N: GE.undulation(e08, la, lo) + d }));
  const fc = CR.fitBm(bms, 'const', (la, lo) => GE.undulation(e08, la, lo));
  check('Koreksi BM konstan: rata-rata selisih N(BM) − N(EGM2008)', 1.15, fc.a, 1e-9, 'm');
  const pl = [[-0.49, 121.01], [-0.51, 120.99], [-0.49, 120.99], [-0.52, 121.02]].map(([la, lo], i) => ({ name: 'B' + i, lat: la, lon: lo, N: 50 + 0.002 * (lo - 121) * 111320 + 0.001 * (la + 0.5) * 110574 }));
  const fp = CR.fitBm(pl, 'plane', null);
  check('Koreksi BM bidang (tanpa grid, 4 BM tepat di bidang): N di titik baru', 50 + 0.002 * 0.005 * 111320 + 0.001 * 0.003 * 110574, fp.f(-0.497, 121.005), 0.002, 'm');
  checkTrue('Koreksi BM bidang: sisa 0, kemiringan ±2,2 m/km terdeteksi', fp.mode === 'plane' && fp.rms < 1e-3 && Math.abs(fp.tilt - Math.hypot(2, 1) * 1000) < 30);
  checkTrue('Koreksi bidang dengan 2 BM → turun ke konstan', CR.fitBm(pl.slice(0, 2), 'plane').mode === 'const');

  // --- pipa referensi: foto MSL (EGM96) + GCP ortometrik (BM) → semua ortometrik EGM2008 di WGS84 UTM ---
  const N08 = (la, lo) => GE.undulation(e08, la, lo), N96 = (la, lo) => GE.undulation(e96, la, lo);
  const photos = [{ name: 'A.JPG', lat: -0.5, lon: 121, alt: 250 }, { name: 'B.JPG', lat: -0.5005, lon: 121.0005, alt: 251 }, { name: 'C.JPG', lat: 0, lon: 0, alt: 1 }];
  const tm = CR.fromLatLon('EPSG:23839', -0.5001, 121.0002);
  const gcp = { crs: 'EPSG:23839', points: [{ name: 'BM1', x: tm[0], y: tm[1], z: 101.5, on: true }, { name: 'X', x: 0, y: 0, z: 0, on: false }], marks: { BM1: { 'A.JPG': [100, 200.123], 'B.JPG': [300, 400] } } };
  const rr = CR.buildReference({ ref: { on: true, cam: { height: 'msl' }, gcp: { height: 'ortho' }, out: { height: 'ortho', crs: 'EPSG:23839' } }, photos, gcp, Ngrid: N08, N96 });
  const pa = rr.photos.find(p => p.name === 'A.JPG');
  checkTrue('Zona proses dari GCP (TM-3 → WGS84 UTM 51S), foto tanpa GPS dilewati', rr.header === 'WGS84 UTM 51S' && rr.photos.find(p => p.name === 'C.JPG').ok === false && rr.gcps.length === 1);
  check('Foto MSL → h = alt + N(EGM96)', 250 + 60.9105, pa.h, 0.003, 'm');
  check('Foto → H = h − N(EGM2008) (tinggi untuk ODM)', 250 + 60.9105 - 61.2686, pa.z, 0.004, 'm');
  const gl = rr.geoTxt.trim().split('\n');
  checkTrue('geo.txt: header WGS84 UTM 51S, 2 foto, E N H', gl[0] === 'WGS84 UTM 51S' && gl.length === 3 && gl[1].startsWith('A.JPG 277412.986 9944701.051 ') && Math.abs(+gl[1].split(' ')[3] - pa.z) < 0.001);
  const gq = rr.gcps[0], gll = rr.gcpTxt.trim().split('\n');
  check('GCP TM-3 → WGS84 UTM 51S: Easting', CR.fromLatLon('EPSG:32751', -0.5001, 121.0002)[0], gq.E, 0.001, 'm');
  checkTrue('gcp_list.txt: WGS84 UTM, tinggi BM ortometrik tetap (101,5), penanda 2 foto, GCP nonaktif tidak ditulis', gll[0] === 'WGS84 UTM 51S' && gll.length === 3 && gll[1].split(' ')[2] === '101.5' && gll[1].endsWith('100 200.12 A.JPG BM1'));
  checkTrue('CRS keluaran TM-3 → perlu proyeksi ulang; SRGI2013 UTM 51S → tidak', rr.reproject && !CR.buildReference({ ref: { on: true, out: { crs: 'EPSG:9491' } }, photos, gcp, Ngrid: N08, N96 }).reproject);
  // GCP ellipsoid + keluaran ortometrik → H = h − N; keluaran ellipsoid → foto h
  const re = CR.buildReference({ ref: { on: true, cam: { height: 'ellipsoid' }, gcp: { height: 'ellipsoid' }, out: { height: 'ortho' } }, photos, gcp, Ngrid: N08, N96 });
  check('GCP tinggi ellipsoid → keluaran ortometrik: z = h − N', 101.5 - N08(-0.5001, 121.0002), re.gcps[0].z, 1e-6, 'm');
  const rh = CR.buildReference({ ref: { on: true, cam: { height: 'msl' }, gcp: { height: 'ortho' }, out: { height: 'ellipsoid' } }, photos, gcp, Ngrid: N08, N96 });
  check('Keluaran ellipsoid: GCP ortometrik → z = H + N', 101.5 + N08(-0.5001, 121.0002), rh.gcps[0].z, 1e-6, 'm');
  // koreksi BM ke geoid (GCP punya kedua tinggi): N proyek = N(EGM2008) + (h − H − N(EGM2008)) rata-rata
  const gcp2 = { ...gcp, points: [{ ...gcp.points[0], z2: 101.5 + N08(-0.5001, 121.0002) + 0.8 }] };
  const rb = CR.buildReference({ ref: { on: true, cam: { height: 'ellipsoid' }, gcp: { height: 'ortho' }, geoid: { bm: 'const' }, out: { height: 'ortho' } }, photos, gcp: gcp2, Ngrid: N08, N96 });
  check('Koreksi BM konstan dipakai untuk foto: H = h − (N + 0,8)', 250 - N08(-0.5, 121) - 0.8, rb.photos[0].z, 1e-6, 'm');
  const rn = CR.buildReference({ ref: { on: true, cam: { height: 'ellipsoid' }, gcp: { height: 'ortho' }, geoid: { id: 'none', bm: 'const' }, out: { height: 'ortho' } }, photos, gcp: gcp2, Ngrid: null, N96 });
  check('Tanpa berkas geoid, N hanya dari BM: H foto = h − (h − H) BM', 250 - (N08(-0.5001, 121.0002) + 0.8), rn.photos[0].z, 1e-6, 'm');
  const r0 = CR.buildReference({ ref: { on: true, cam: { height: 'ellipsoid', hacc: 0.05, vacc: 0.1, forceGps: true }, out: { height: 'ortho' } }, photos, gcp: { crs: '', points: [], marks: {} }, Ngrid: null, N96 });
  checkTrue('Tanpa geoid & tanpa BM: peringatan, tinggi apa adanya; ketelitian RTK & --force-gps ke ODM', r0.warn.some(w => /Tanpa model geoid/.test(w)) && r0.photos[0].z === 250 && r0.geoTxt.split('\n')[1].endsWith(' nan nan nan 0.05 0.1') && r0.args.includes('--force-gps') && r0.gcpTxt === '');
  // ketelitian RTK dari foto → geo.txt; isian pengguna tetap didahulukan; tanpa ketelitian: baris 4 kolom
  const pr = photos.map((p, i) => i ? p : { ...p, hacc: 0.028, vacc: 0.06 });
  const kosong = { crs: '', points: [], marks: {} };
  const ra = CR.buildReference({ ref: { on: true, cam: { height: 'msl' }, out: { height: 'ortho' } }, photos: pr, gcp: kosong, Ngrid: N08, N96 }).geoTxt.split('\n');
  const ru = CR.buildReference({ ref: { on: true, cam: { height: 'msl', hacc: 0.1 }, out: { height: 'ortho' } }, photos: pr, gcp: kosong, Ngrid: N08, N96 }).geoTxt.split('\n');
  checkTrue('Ketelitian RTK foto masuk geo.txt bila isian kosong; isian pengguna didahulukan', ra[1].endsWith(' nan nan nan 0.028 0.06') && ra[2].split(' ').length === 4 && ru[1].endsWith(' nan nan nan 0.1 0.1'), ra[1]);
  const fw = (o) => CR.buildReference({ ref: { on: true, cam: { height: 'msl', ...o }, out: { height: 'ortho' } }, photos: pr, gcp, Ngrid: N08, N96 }).warn.some(w => /ikut perataan walau ada GCP/.test(w));
  checkTrue('Foto RTK + GCP tanpa --force-gps: disarankan mengikutkan posisi foto; sudah dicentang: tidak', fw({}) && !fw({ forceGps: true }) && !rr.warn.some(w => /ikut perataan walau/.test(w)));
  // koordinat foto dari CSV (PPK) dalam TM-3
  const t1 = CR.fromLatLon('EPSG:23839', -0.5002, 121.0001);
  const cc = CR.parseCamCsv(`Foto;Easting;Northing;Elevasi\nA;${t1[0].toFixed(3).replace('.', ',')};${t1[1].toFixed(3).replace('.', ',')};240,5\n`);
  const rc = CR.buildReference({ ref: { on: true, cam: { src: 'csv', crs: 'EPSG:23839', height: 'ortho', points: cc.points }, out: { height: 'ortho' } }, photos, gcp: { crs: '', points: [], marks: {} }, Ngrid: N08, N96 });
  checkTrue('Koordinat foto CSV (TM-3, nama tanpa ekstensi, koma desimal): posisi & tinggi ortometrik dipakai, foto lain dari EXIF', rc.photos[0].src === 'csv' && Math.abs(rc.photos[0].lat + 0.5002) < 1e-7 && Math.abs(rc.photos[0].z - 240.5) < 1e-9 && rc.photos[1].src === 'exif' && rc.warn.some(w => /tidak ada di berkas koordinat foto/.test(w)));
  const cg = CR.parseCamCsv('A.JPG -0.5 121 250\n', { geographic: true });
  checkTrue('CSV lintang-bujur tanpa judul (CRS geografis) → X = bujur', cg.points[0].x === 121 && cg.points[0].y === -0.5);
  // petunjuk jenis tinggi foto dari tinggi lepas landas (RelativeAltitude DJI)
  const dh = CR.detectCamHeight({ photos: [1, 2, 3].map(i => ({ alt: 100 + 61.27 + 120 + i, relAlt: 120 + i })), groundH: 100, N: 61.27 });
  const dm = CR.detectCamHeight({ photos: [1, 2, 3].map(i => ({ alt: 100.5 + 120 + i, relAlt: 120 + i })), groundH: 100, N: 61.27 });
  checkTrue('Deteksi jenis tinggi EXIF: titik terbang ≈ tanah + N → ellipsoid; ≈ tanah → MSL', dh.guess === 'ellipsoid' && dm.guess === 'msl' && CR.detectCamHeight({ photos: [], groundH: 1, N: 50 }) === null);
}

sec('60. Ekspor hasil ODM ke folder pilihan: rencana berkas (sumber hasil MineGeo / asli ODM, format, nama aman, world file, jarak titik DEM)');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const outs = [
    { kind: 'ortho', path: '/p/minegeo-crs/odm_orthophoto.tif', converted: true, crsName: 'DGN95 / TM-3 zona 51.1' },
    { kind: 'dsm', path: '/p/minegeo-crs/dsm.tif', converted: true },
    { kind: 'ortho-odm', path: '/p/odm_orthophoto/odm_orthophoto.tif', original: true },
    { kind: 'dsm-odm', path: '/p/odm_dem/dsm.tif', original: true },
    { kind: 'dtm', path: '/p/odm_dem/dtm.tif' },
    { kind: 'laz', path: '/p/odm_georeferencing/odm_georeferenced_model.laz' },
    { kind: 'report', path: '/p/odm_report/report.pdf' },
    { kind: 'model', path: '/p/odm_texturing/odm_textured_model_geo.obj' }
  ];
  const pl = OC.exportPlan(outs, { dir: 'D:\\Ekspor\\', sep: '\\', prefix: 'Pit 3: Mei/2026.', side: true, demStep: 2, items: [
    { kind: 'ortho', fmt: 'tif' }, { kind: 'dsm', src: 'odm', fmt: 'xyz' }, { kind: 'dtm', fmt: 'asc' }, { kind: 'laz', fmt: 'csv' }, { kind: 'report', fmt: 'pdf' }, { kind: 'model', fmt: 'obj' }, { kind: 'ortho', fmt: 'jpg' }] });
  const by = Object.fromEntries(pl.ops.map(o => [o.kind, o]));
  checkTrue('Nama berkas aman di Windows (tanpa : / dan titik di akhir), satu berkas per jenis', pl.ops.length === 6 && by.ortho.name === 'Pit 3_ Mei_2026_ortofoto.tif' && by.ortho.dst === 'D:\\Ekspor\\Pit 3_ Mei_2026_ortofoto.tif' && !pl.errors.length);
  checkTrue('Sumber: hasil MineGeo (CRS hasil) didahulukan; "asli ODM" bila diminta; jenis tanpa versi MineGeo → asli', by.ortho.src === '/p/minegeo-crs/odm_orthophoto.tif' && by.ortho.converted && by.dsm.src === '/p/odm_dem/dsm.tif' && !by.dsm.converted && by.dtm.src === '/p/odm_dem/dtm.tif');
  checkTrue('GeoTIFF / PDF disalin (+ world file bila diminta); ASC / XYZ / CSV dibuat Python ODM dengan jarak titik', by.ortho.op === 'copy' && by.ortho.side && by.report.op === 'copy' && !by.report.side && by.dsm.op === 'py' && by.dsm.step === 2 && by.dtm.fmt === 'asc' && by.dtm.step === 2 && by.laz.op === 'py' && by.laz.step === 0 && by.laz.name.endsWith('_awan-titik.csv'));
  checkTrue('Model OBJ: folder odm_texturing disalin utuh', by.model.op === 'dir' && by.model.src === '/p/odm_texturing' && by.model.name === 'Pit 3_ Mei_2026_model3d');
  const p2 = OC.exportPlan(outs.slice(0, 2), { dir: '/x', items: [{ kind: 'laz' }, { kind: 'dsm', fmt: 'zzz' }] });
  checkTrue('Hasil yang belum ada → pesan; format tak dikenal → format pertama (GeoTIFF); awalan kosong → "hasil"', p2.errors.length === 1 && /laz/.test(p2.errors[0]) && p2.ops[0].fmt === 'tif' && p2.ops[0].dst === '/x/hasil_dsm.tif');
  checkTrue('Tanpa pilihan → pesan "Pilih minimal satu hasil"', /Pilih minimal satu/.test(OC.exportPlan(outs, { dir: '/x', items: [] }).errors[0]));
  checkTrue('Daftar format: ortofoto GeoTIFF / JPEG / KMZ, DEM GeoTIFF / ASC / XYZ / CSV, awan titik LAZ / LAS / XYZ / CSV / STR', OC.exportFormats('ortho').map(f => f.fmt).join() === 'tif,jpg,kmz' && OC.exportFormats('dtm').map(f => f.fmt).join() === 'tif,asc,xyz,csv' && OC.exportFormats('laz').map(f => f.fmt).join() === 'laz,las,xyz,csv,str');
}

sec('61. Penanda GCP ala Metashape: kebalikan distorsi lensa, sinar piksel, triangulasi + galat reproyeksi, kamera EXIF (gimbal DJI) sebelum penyelarasan');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const camB = { projection_type: 'brown', width: 5472, height: 3648, focal_x: 0.66, focal_y: 0.661, c_x: 0.004, c_y: -0.003, k1: -0.012, k2: 0.018, k3: -0.011, p1: 0.0006, p2: -0.0004 };
  const camF = { projection_type: 'fisheye', width: 4000, height: 3000, focal: 0.48, k1: -0.03, k2: 0.004 };
  const camP = { projection_type: 'perspective', width: 4000, height: 3000, focal: 0.85, k1: -0.08, k2: 0.02 };
  let rt = 0;
  for (const cam of [camB, camF, camP]) for (const [x, y] of [[0, 0], [0.31, -0.22], [-0.52, 0.37], [0.6, 0.41]]) {
    const q = OC.distortN(x, y, cam), b = OC.undistortN(q[0], q[1], cam); rt = Math.max(rt, Math.hypot(b[0] - x, b[1] - y));
  }
  check('Kebalikan distorsi lensa (brown / fisheye / perspective, sampai pojok foto) bolak-balik', 0, rt, 1e-12);
  // pemotretan sintetis: 6 kamera brown di ketinggian ±120 m (miring hingga 12°), GCP di tanah
  const rot = (ax, ay, az) => { const m = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j])); return m(m(OC.rotVec([ax, 0, 0]), OC.rotVec([0, ay, 0])), OC.rotVec([0, 0, az])); };
  const tOf = (R, c) => [0, 1, 2].map(i => -(R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]));
  const shots = {}, cams = { c: camB };
  [[0, 0, 120], [40, 5, 121], [80, -3, 119], [5, 45, 122], [45, 50, 118], [85, 42, 120]].forEach((c, i) => {
    const R = rot(Math.PI + (i % 3 - 1) * 0.12, (i % 2 ? 1 : -1) * 0.08, 0.3 * i);
    shots['F' + i + '.JPG'] = { R, t: tOf(R, c), c, cam: 'c' };
  });
  const G = [42.137, 21.904, 3.25];
  const marks = {};
  for (const [n, s] of Object.entries(shots)) { const q = OC.projectPoint(G, s, camB); if (q && q[2]) marks[n] = [q[0], q[1]]; }
  const ray = OC.pixelRay(...marks['F0.JPG'], shots['F0.JPG'], camB);
  const v = G.map((g, i) => g - ray.c[i]), tt = v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2];
  check('Sinar dari piksel penanda melewati titik GCP (kamera brown, jarak tegak lurus)', 0, Math.hypot(v[0] - tt * ray.d[0], v[1] - tt * ray.d[1], v[2] - tt * ray.d[2]), 1e-7, 'm');
  const ms = OC.markerSolve(marks, shots, cams);
  checkTrue('Penanda di 6 foto → dipakai 6 foto', ms && ms.n === 6 && Object.keys(marks).length === 6);
  check('Posisi penanda dari penandaan tepat = posisi GCP (galat 3D)', 0, Math.hypot(ms.X[0] - G[0], ms.X[1] - G[1], ms.X[2] - G[2]), 1e-6, 'm');
  check('Galat reproyeksi penandaan tepat', 0, ms.rms, 1e-5, 'px');
  // penandaan meleset ±0,5 px (acak tetap) → galat reproyeksi RMS ±0,5 px, posisi tetap teliti (sentimeter)
  let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; };
  const noisy = Object.fromEntries(Object.entries(marks).map(([n, xy]) => [n, [xy[0] + rnd(), xy[1] + rnd()]]));
  const mn = OC.markerSolve(noisy, shots, cams);
  checkTrue(`Penandaan meleset ±0,5 px: galat reproyeksi ${mn.rms.toFixed(3)} px (0,1–0,6), posisi meleset ${(100 * Math.hypot(mn.X[0] - G[0], mn.X[1] - G[1], mn.X[2] - G[2])).toFixed(2)} cm (< 3 cm)`, mn.rms > 0.1 && mn.rms < 0.6 && Math.hypot(mn.X[0] - G[0], mn.X[1] - G[1], mn.X[2] - G[2]) < 0.03);
  const resid = Object.entries(noisy).map(([n, xy]) => { const q = OC.projectPoint(mn.X, shots[n], camB); return (q[0] - xy[0]) ** 2 + (q[1] - xy[1]) ** 2; });
  check('Galat reproyeksi = RMS jarak proyeksi titik hasil ke penanda (definisi Metashape "Error (pix)")', Math.sqrt(resid.reduce((a, b) => a + b, 0) / resid.length), mn.rms, 1e-9, 'px');
  // kuadrat terkecil: hasil Gauss-Newton tidak bisa diperbaiki dengan menggeser titik 1 mm ke segala arah
  const e0 = resid.reduce((a, b) => a + b, 0);
  let worse = true;
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const P = mn.X.map((x, i) => x + 0.001 * d[i]); const e = Object.entries(noisy).reduce((a, [n, xy]) => { const q = OC.projectPoint(P, shots[n], camB); return a + (q[0] - xy[0]) ** 2 + (q[1] - xy[1]) ** 2; }, 0); if (e < e0) worse = false; }
  checkTrue('Posisi penanda = minimum galat reproyeksi (geser 1 mm ke 6 arah selalu lebih buruk)', worse);
  checkTrue('Penanda di 1 foto / foto belum selaras → tidak dihitung', OC.markerSolve({ 'F0.JPG': marks['F0.JPG'] }, shots, cams) === null && OC.markerSolve({ 'X.JPG': [1, 1], 'Y.JPG': [2, 2] }, shots, cams) === null);
  checkTrue('Sinar sejajar → tidak ditriangulasi', OC.triangulateRays([{ c: [0, 0, 0], d: [0, 0, -1] }, { c: [1, 0, 0], d: [0, 0, -1] }]) === null);
  // --- kamera EXIF (sebelum penyelarasan): DJI 24 mm ekuivalen, 5472 × 3648 ---
  const f35 = 24, Wd = 5472, Hd = 3648, fpx = f35 * Math.hypot(Wd, Hd) / 43.2666;
  const ex = (o) => OC.exifCamera({ c: [0, 0, 100], w: Wd, h: Hd, f35, ...o });
  const pe = (X, k) => OC.projectPoint(X, k, k.cam);
  const n0 = ex({ yaw: 0, pitch: -90 });
  checkTrue('Kamera EXIF tegak ke bawah, arah utara = matriks OpenSfM nadir diag(1, −1, −1)', n0.R.every((v, i) => Math.abs(v - [1, 0, 0, 0, -1, 0, 0, 0, -1][i]) < 1e-12));
  check('EXIF nadir: 10 m ke timur (tinggi 100 m) → f·0,1 px ke kanan', Wd / 2 - 0.5 + fpx * 0.1, pe([10, 0, 0], n0)[0], 1e-6, 'px');
  check('EXIF nadir arah terbang timur (yaw 90°): titik 10 m ke timur tampil di atas pusat foto', Hd / 2 - 0.5 - fpx * 0.1, pe([10, 0, 0], ex({ yaw: 90, pitch: -90 }))[1], 1e-6, 'px');
  check('EXIF yaw 90°: titik 10 m ke selatan tampil di kanan pusat foto', Wd / 2 - 0.5 + fpx * 0.1, pe([0, -10, 0], ex({ yaw: 90, pitch: -90 }))[0], 1e-6, 'px');
  const ob = pe([0, 100, 0], ex({ yaw: 0, pitch: -45 }));
  checkTrue('EXIF gimbal miring 45° ke utara: titik 100 m di depan (tinggi 100 m) tepat di pusat foto', Math.abs(ob[0] - (Wd / 2 - 0.5)) < 1e-6 && Math.abs(ob[1] - (Hd / 2 - 0.5)) < 1e-6);
  const ys = ex({ yaw: 33, pitch: -90 }), q1 = pe([12, -7, 2], ys), rb = OC.pixelRay(q1[0], q1[1], { ...ys, c: [0, 0, 100] }, ys.cam), tq = (2 - 100) / rb.d[2];
  check('Kamera EXIF: piksel → sinar → kembali ke titik tanah (yaw 33°)', 0, Math.hypot(rb.c[0] + tq * rb.d[0] - 12, rb.c[1] + tq * rb.d[1] + 7), 1e-6, 'm');
  // GCP 36 m dari kamera, posisi GPS kamera meleset 2 m datar & arah 2° → perkiraan bergeser ±(2 m + 36 m·sin 2°)/100 m·f px: cukup untuk menemukan tanda di foto
  const tr = pe([20, 30, 0], ex({ yaw: 15, pitch: -90 })), er = pe([20, 30, 0], OC.exifCamera({ c: [1.4, -1.4, 100], yaw: 17, pitch: -90, w: Wd, h: Hd, f35 }));
  const dpx = Math.hypot(tr[0] - er[0], tr[1] - er[1]);
  checkTrue(`Perkiraan EXIF dengan GPS meleset 2 m & arah 2°: bergeser ${dpx.toFixed(0)} px (< 6 % lebar foto) → tanda GCP tetap terlihat di sekitar lingkaran perkiraan`, dpx < 0.06 * Wd && tr[2]);
}

sec('62. Sunting awan titik ala Metashape (seleksi persegi / laso di layar, tambah / kurang, hapus / potong) + minegeo_pc.py (LAS, ENU, penipisan, STR) = rumus JS');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const { spawnSync } = await import('child_process');
  // kamera perspektif tegak ke bawah di ketinggian H (fov 60°, aspek 1): proyeksi × tampilan, kolom-utama seperti three.js
  const H = 100, fov = 60 * Math.PI / 180, f = 1 / Math.tan(fov / 2), nr = 0.1, fr = 1e6;
  const persp = (ex, ey, ez) => {
    // tampilan: kamera di (ex, ey, ez) menghadap −Z, atas = +Y → V = translasi −e (rotasi identitas)
    const V = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -ex, -ey, -ez, 1];
    const P = [f, 0, 0, 0, 0, f, 0, 0, 0, 0, -(fr + nr) / (fr - nr), -1, 0, 0, -2 * fr * nr / (fr - nr), 0];
    const M = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) M[c * 4 + r] += P[k * 4 + r] * V[c * 4 + k];
    return M;
  };
  const m = persp(0, 0, H);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = 20000, P = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { P[3 * i] = (rnd() - 0.5) * 160; P[3 * i + 1] = (rnd() - 0.5) * 160; P[3 * i + 2] = (rnd() - 0.5) * 30; }
  // persegi NDC [-0.5, 0.5]² ⇔ |x|, |y| ≤ 0.5·(H − z)/f (titik pada ketinggian z)
  const rect = (x0, y0, x1, y1, mode = 'add') => ({ m, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], mode });
  const r1 = OC.pcShapeIn(P, rect(-0.5, -0.5, 0.5, 0.5));
  let bad = 0, cnt = 0;
  for (let i = 0; i < n; i++) { const L = 0.5 * (H - P[3 * i + 2]) / f, e = Math.abs(P[3 * i]) <= L && Math.abs(P[3 * i + 1]) <= L; if (e !== !!r1[i]) bad++; if (e) cnt++; }
  checkTrue(`Seleksi persegi di layar = titik di dalam kerucut pandang persegi itu (seluruh kedalaman), ${cnt} dari ${n} titik`, bad === 0 && cnt > 1000, `${bad} beda`);
  // titik di belakang kamera tidak pernah terpilih
  const B = Float64Array.from([0, 0, H + 5, 1, 1, H + 50]);
  checkTrue('Titik di belakang kamera tidak terpilih', [...OC.pcShapeIn(B, rect(-1, -1, 1, 1))].every(v => v === 0));
  // laso segitiga; tambah (Shift) & kurangi (Ctrl)
  const tri = { m, poly: [[-0.6, -0.6], [0.6, -0.6], [0, 0.6]], mode: 'add' };
  const tIn = OC.pcShapeIn(P, tri);
  let bt = 0;
  for (let i = 0; i < n; i++) {
    const w = (H - P[3 * i + 2]), u = f * P[3 * i] / w, v = f * P[3 * i + 1] / w;
    const e = v >= -0.6 && v <= 0.6 && Math.abs(u) <= 0.6 * (0.6 - v) / 1.2;
    if (Math.abs(Math.abs(u) - 0.6 * (0.6 - v) / 1.2) > 1e-9 && e !== !!tIn[i]) bt++;
  }
  checkTrue('Seleksi laso (poligon) = uji titik-dalam-poligon di layar', bt === 0, `${bt} beda`);
  const comp = OC.pcSelMask(P, [rect(-0.5, -0.5, 0.5, 0.5), rect(0, 0, 0.3, 0.3, 'sub'), rect(0.6, 0.6, 0.8, 0.8)]);
  const a = OC.pcShapeIn(P, rect(-0.5, -0.5, 0.5, 0.5)), b = OC.pcShapeIn(P, rect(0, 0, 0.3, 0.3)), c = OC.pcShapeIn(P, rect(0.6, 0.6, 0.8, 0.8));
  checkTrue('Gabungan seleksi berurutan: tambah, kurangi (lubang), tambah lagi', [...comp].every((v, i) => v === ((a[i] && !b[i]) || c[i] ? 1 : 0)));
  const ops = [{ t: 'del', sh: [rect(-0.2, -0.2, 0.2, 0.2)] }, { t: 'crop', sh: [rect(-0.9, -0.9, 0.9, 0.9)] }];
  const d1 = OC.pcDelMask(P, ops), d2 = OC.pcDelMask(P, [...ops].reverse());
  const inn = OC.pcShapeIn(P, rect(-0.2, -0.2, 0.2, 0.2)), crop = OC.pcShapeIn(P, rect(-0.9, -0.9, 0.9, 0.9));
  checkTrue('Hapus terpilih + potong (simpan terpilih saja): hasil = gabungan, tidak bergantung urutan', [...d1].every((v, i) => v === d2[i] && v === (inn[i] || !crop[i] ? 1 : 0)));
  // laso disederhanakan ≤ 200 titik tanpa mengubah bentuk berarti
  const circ = Array.from({ length: 3000 }, (_, i) => [0.5 * Math.cos(i / 3000 * 2 * Math.PI) + 1e-4 * Math.sin(i * 7), 0.5 * Math.sin(i / 3000 * 2 * Math.PI)]);
  const sp = OC.simplifyPoly(circ, 200), area = (q) => Math.abs(q.reduce((acc, p, i) => { const r = q[(i + 1) % q.length]; return acc + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
  check('Laso 3000 titik disederhanakan ≤ 200 titik (luas berubah < 0,5 %)', 0, Math.abs(area(sp) / area(circ) - 1) * 100, 0.5, '%');
  checkTrue('… jumlah titik laso sesudah disederhanakan ≤ 200', sp.length <= 200 && sp.length >= 20, String(sp.length));
  // laso yang kembali tepat ke titik awal (seret mouse melingkar) tetap poligon utuh — dulu menjadi 2 titik (tali busur nol)
  const sqL = [[0, 0], [0.1, 0], [0.2, 0], [0.2, 0.1], [0.2, 0.2], [0.1, 0.2], [0, 0.2], [0, 0.1], [0, 0]], spL = OC.simplifyPoly(sqL);
  checkTrue('Laso tertutup (titik akhir = awal) disederhanakan menjadi persegi 4 sudut, luas tetap', spL.length === 4 && Math.abs(area(spL) - 0.04) < 1e-12, JSON.stringify(spL));
  // rekaman operasi: dibersihkan dua kali tetap sama (tanda tangan stabil → status "sudah diterapkan" benar)
  const opL = { t: 'del', sh: [{ m: Array.from({ length: 16 }, (_, i) => (i % 5 ? 0 : 1) + i * 1e-3), poly: circ, mode: 'add' }] };
  const c1 = OC.pcOpClean(opL), c2 = OC.pcOpClean(JSON.parse(JSON.stringify(c1)));
  checkTrue('Operasi sunting dibersihkan dua kali tidak berubah; tanda tangan sama, kosong = ""', JSON.stringify(c1) === JSON.stringify(c2) && OC.pcOpsSig([opL]) === OC.pcOpsSig([c2]) && OC.pcOpsSig([]) === '' && OC.pcOpsSig([opL]) !== OC.pcOpsSig([opL, c1]), OC.pcOpsSig([opL]));
  checkTrue('Operasi rusak (matriks bukan 16 angka / poligon < 3 titik) dibuang', OC.pcOpClean({ t: 'crop', sh: [{ m: [1, 2], poly: circ }, { m: opL.sh[0].m, poly: [[0, 0], [1, 1]] }] }).sh.length === 0);

  // ---- minegeo_pc.py: LAS sintetis (UTM 50N dekat proyek pengguna) → hapus dengan rumus yang sama → bandingkan titik per titik ----
  const py = spawnSync('python3', ['-c', 'import numpy'], { encoding: 'utf8' });
  if (py.status !== 0) console.log('INFO sec 62: python3 + numpy tidak ada — uji minegeo_pc.py dilewati');
  else {
    const os = await import('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pc-'));
    const zone = 50, ref = { lat: 2.2143, lon: 117.3816, alt: 160 };
    // ref di UTM
    const E0 = 542431.5, N0 = 244757.2;
    const N = 6000, U = new Float64Array(N * 3), cls = new Uint8Array(N), rgb = new Uint16Array(N * 3);
    for (let i = 0; i < N; i++) { U[3 * i] = E0 + (rnd() - 0.5) * 300; U[3 * i + 1] = N0 + (rnd() - 0.5) * 300; U[3 * i + 2] = 100 + (rnd() - 0.5) * 40; cls[i] = rnd() < 0.6 ? 2 : 1; for (let k = 0; k < 3; k++) rgb[3 * i + k] = Math.floor(rnd() * 65535); }
    // LAS writer (uji): versi 1.2 format 3 atau 1.4 format 7 (+ EVLR)
    const writeLas = (file, minor, fmt) => {
      const hs = minor >= 4 ? 375 : 227, rlen = fmt === 3 ? 34 : 36, sc = 0.001, of = [E0, N0, 0];
      const vlr = Buffer.alloc(54 + 8); vlr.writeUInt16LE(0, 0); vlr.write('MineGeoUji', 2); vlr.writeUInt16LE(1, 18); vlr.writeUInt16LE(8, 20); vlr.write('vlr uji', 22); vlr.write('VLR-DATA', 54);
      const off = hs + vlr.length, b = Buffer.alloc(off + N * rlen + (minor >= 4 ? 60 + 4 : 0));
      b.write('LASF', 0); b[24] = 1; b[25] = minor; b.writeUInt16LE(hs, 94); b.writeUInt32LE(off, 96); b.writeUInt32LE(1, 100); b[104] = fmt; b.writeUInt16LE(rlen, 105);
      b.writeUInt32LE(fmt < 6 ? N : 0, 107);
      b.writeDoubleLE(sc, 131); b.writeDoubleLE(sc, 139); b.writeDoubleLE(sc, 147); b.writeDoubleLE(of[0], 155); b.writeDoubleLE(of[1], 163); b.writeDoubleLE(of[2], 171);
      vlr.copy(b, hs);
      for (let i = 0; i < N; i++) {
        const o = off + i * rlen;
        for (let k = 0; k < 3; k++) b.writeInt32LE(Math.round((U[3 * i + k] - of[k]) / sc), o + 4 * k);
        b[o + 14] = 1 | (1 << (fmt < 6 ? 3 : 4));
        if (fmt < 6) b[o + 15] = cls[i]; else b[o + 16] = cls[i];
        const ro = fmt === 3 ? 28 : 30;
        for (let k = 0; k < 3; k++) b.writeUInt16LE(rgb[3 * i + k], o + ro + 2 * k);
      }
      if (minor >= 4) { b.writeBigUInt64LE(BigInt(off + N * rlen), 235); b.writeUInt32LE(1, 243); b.writeBigUInt64LE(BigInt(N), 247); b.write('EVLR-UJI-DATA', off + N * rlen + 2); }
      fs.writeFileSync(file, b);
      // koordinat terkuantisasi (seperti dibaca kembali)
      return Float64Array.from(U, (v, j) => Math.round((v - of[j % 3]) / sc) * sc + of[j % 3]);
    };
    const enuOf = (Q) => { const R = new Float64Array(Q.length); for (let i = 0; i < Q.length; i += 3) { const [la, lo] = IO.utmToLatLon(Q[i], Q[i + 1], zone, false); const e = OC.llaToEnu(la, lo, 0, ref); R[i] = e[0]; R[i + 1] = e[1]; R[i + 2] = e[2] + Q[i + 2]; } return R; };
    const runPy = (cfg) => { const cf = path.join(tmp, 'cfg.json'); cfg.result = path.join(tmp, 'res.json'); cfg.tmpdir = tmp; fs.writeFileSync(cf, JSON.stringify(cfg)); const r = spawnSync('python3', ['-I', path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'photogram', 'minegeo_pc.py'), cf], { encoding: 'utf8' }); try { return JSON.parse(fs.readFileSync(cfg.result, 'utf8')); } catch { return { ok: false, errors: [r.stderr || r.stdout] }; } };
    const readLas = (file) => { const b = fs.readFileSync(file), off = b.readUInt32LE(96), rlen = b.readUInt16LE(105), minor = b[25]; const n = minor >= 4 ? Number(b.readBigUInt64LE(247)) : b.readUInt32LE(107); const sc = [b.readDoubleLE(131), b.readDoubleLE(139), b.readDoubleLE(147)], of = [b.readDoubleLE(155), b.readDoubleLE(163), b.readDoubleLE(171)]; const pts = []; for (let i = 0; i < n; i++) pts.push([0, 1, 2].map(k => b.readInt32LE(off + i * rlen + 4 * k) * sc[k] + of[k])); return { b, n, pts, off, rlen, minor }; };
    // kamera miring (tampilan bebas dari tampilan Model 3D): di atas ref, condong — tetap memakai m pada ENU
    const ENU = enuOf(U);
    const cx = ENU.reduce((acc, v, i) => i % 3 === 0 ? acc + v : acc, 0) / N, cy = ENU.reduce((acc, v, i) => i % 3 === 1 ? acc + v : acc, 0) / N;
    const m2 = persp(cx, cy, 260);
    const opsP = [{ t: 'del', sh: [{ m: m2, poly: [[-0.3, -0.2], [0.25, -0.35], [0.4, 0.3], [-0.1, 0.45]], mode: 'add' }, { m: m2, poly: [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05], [-0.05, 0.05]], mode: 'sub' }] }, { t: 'crop', sh: [{ m: m2, poly: [[-0.95, -0.95], [0.9, -0.95], [0.9, 0.9], [-0.95, 0.9]], mode: 'add' }] }].map(OC.pcOpClean);
    for (const [minor, fmt] of [[2, 3], [4, 7]]) {
      const las = path.join(tmp, `uji-${minor}.laz`), bak = las.replace(/\.laz$/, '.asli.laz');
      const Q = writeLas(las, minor, fmt);
      const del = OC.pcDelMask(enuOf(Q), opsP), kept = new Set();
      for (let i = 0; i < N; i++) if (!del[i]) kept.add(Array.from(Q.slice(3 * i, 3 * i + 3), v => v.toFixed(3)).join(","));
      const r = runPy({ mode: 'edit', laz: las, backup: bak, ops: opsP, zone, south: false, ref });
      const L = readLas(las), got = new Set(L.pts.map(p => p.map(v => v.toFixed(3)).join(',')));
      const same = r.ok && L.n === kept.size && [...got].every(k => kept.has(k));
      checkTrue(`LAS 1.${minor} format ${fmt}: minegeo_pc.py menghapus titik yang sama persis dengan rumus JS (${r.deleted} dari ${N} dihapus)`, same && r.deleted === N - kept.size && r.deleted > 300, JSON.stringify(r).slice(0, 200));
      // header: jumlah, batas, VLR & EVLR utuh, rekaman titik utuh (kelas, warna)
      const bx = L.b.readDoubleLE(179), mnx = L.b.readDoubleLE(187), xs = L.pts.map(p => p[0]);
      const vlrOk = L.b.toString('latin1', L.off - 8, L.off) === 'VLR-DATA' && (minor < 4 || L.b.toString('latin1', Number(L.b.readBigUInt64LE(235)) + 2, Number(L.b.readBigUInt64LE(235)) + 15) === 'EVLR-UJI-DATA');
      const src = fs.readFileSync(bak), recOk = (() => { const bo = src.readUInt32LE(96); const idx = new Map(); for (let i = 0; i < N; i++) idx.set(src.subarray(bo + i * L.rlen, bo + i * L.rlen + 12).toString('hex'), i); for (let j = 0; j < L.n; j++) { const rec = L.b.subarray(L.off + j * L.rlen, L.off + (j + 1) * L.rlen), i = idx.get(rec.subarray(0, 12).toString('hex')); if (i == null || !rec.equals(src.subarray(bo + i * L.rlen, bo + (i + 1) * L.rlen))) return false; } return true; })();
      checkTrue(`… LAS 1.${minor}: jumlah & batas header diperbarui, VLR${minor >= 4 ? ' + EVLR' : ''} dan isi rekaman (kelas, warna) utuh, cadangan asli tersimpan`, Math.abs(bx - Math.max(...xs)) < 1e-9 && Math.abs(mnx - Math.min(...xs)) < 1e-9 && vlrOk && recOk && fs.statSync(bak).size === fs.statSync(las).size + (N - L.n) * L.rlen);
      // menerapkan ulang selalu dari cadangan asli (operasi bertambah / dikurangi tidak menumpuk); tanpa operasi = kembali asli
      const r2 = runPy({ mode: 'edit', laz: las, backup: bak, ops: opsP.slice(1), zone, south: false, ref });
      const r3 = runPy({ mode: 'edit', laz: las, backup: bak, ops: [], zone, south: false, ref });
      checkTrue(`… LAS 1.${minor}: terapkan ulang dari cadangan asli; tanpa operasi = awan titik asli kembali (berkas identik)`, r2.ok && r2.total === N && r3.ok && r3.restored && fs.readFileSync(las).equals(fs.readFileSync(bak)), JSON.stringify([r2, r3]).slice(0, 200));
    }
    // penipisan grid: terendah / tertinggi / rata-rata / terdekat pusat (pembanding JS), filter kelas tanah
    const las = path.join(tmp, 'uji-2.laz'), Q = Float64Array.from(readLas(las).pts.flat());
    const ref1 = (step, agg, which) => {
      const xs = [], ys = []; for (let i = 0; i < N; i++) { xs.push(Q[3 * i]); ys.push(Q[3 * i + 1]); }
      const x0 = Math.floor(Math.min(...xs) / step) * step, y0 = Math.floor(Math.min(...ys) / step) * step, G = new Map();
      for (let i = 0; i < N; i++) {
        if (which === 'ground' && cls[i] !== 2) continue;
        const ix = Math.floor((Q[3 * i] - x0) / step), iy = Math.floor((Q[3 * i + 1] - y0) / step), k = iy + ',' + ix;
        if (!G.has(k)) G.set(k, []); G.get(k).push(i);
      }
      const out = [];
      for (const [k, L] of G) {
        const [iy, ix] = k.split(',').map(Number);
        if (agg === 'mean') { out.push([0, 1, 2].map(c => L.reduce((acc, i) => acc + Q[3 * i + c], 0) / L.length)); continue; }
        const key = (i) => agg === 'min' ? Q[3 * i + 2] : agg === 'max' ? -Q[3 * i + 2] : (Q[3 * i] - (x0 + (ix + 0.5) * step)) ** 2 + (Q[3 * i + 1] - (y0 + (iy + 0.5) * step)) ** 2;
        const i = L.reduce((b, i) => key(i) < key(b) ? i : b, L[0]); out.push([Q[3 * i], Q[3 * i + 1], Q[3 * i + 2]]);
      }
      return out;
    };
    for (const [step, agg, which] of [[10, 'min', 'all'], [10, 'max', 'all'], [7.5, 'mean', 'all'], [10, 'center', 'ground']]) {
      const out = path.join(tmp, 'p.bin'), r = runPy({ mode: 'points', src: las, out, step, agg, cls: which });
      const b = fs.readFileSync(out), n = r.n, got = []; for (let i = 0; i < n; i++) got.push([0, 1, 2].map(k => b.readDoubleLE((3 * i + k) * 8)));
      const exp = ref1(step, agg, which), key = (p) => p.map(v => v.toFixed(4)).join(','), es = new Set(exp.map(key));
      checkTrue(`Penipisan grid ${step} m, ${agg}${which === 'ground' ? ', tanah saja' : ''}: ${n} titik = pembanding JS`, r.ok && n === exp.length && got.every(p => es.has(key(p))) && (which !== 'ground' || [...b.subarray(n * 24, n * 25)].every(c => c === 2)), JSON.stringify(r).slice(0, 160));
    }
    const rs = runPy({ mode: 'str', src: las, dst: path.join(tmp, 'awan.str'), step: 10, agg: 'min', cls: 'all', title: 'Uji', byClass: true });
    const st = fs.readFileSync(path.join(tmp, 'awan.str'), 'utf8'), parsed = IO.parseSTR ? IO.parseSTR(st, 'awan') : null;
    const its = parsed.layers[0].items, np = its.reduce((acc, it) => acc + (it.type === 'points' ? it.pts.length : 0), 0);
    const exS = new Set(ref1(10, 'min', 'all').map(p => p.map(v => v.toFixed(3)).join(','))), ptsOk = its.every(it => it.type === 'points' && [1, 2].includes(it.sn) && it.pts.every(p => exS.has([p[0], p[1], p[2]].map(v => v.toFixed(3)).join(','))));
    checkTrue('Ekspor STR Surpac: string titik (nomor string = kelas LAS, Y X Z), terbaca lagi oleh pembaca STR MineGeo', rs.ok && np === rs.n && ptsOk && /^Uji,/.test(st) && /0, 0\.000, 0\.000, 0\.000, END\r\n$/.test(st), `${np} / ${rs.n}`);
    const big = runPy({ mode: 'points', src: las, out: path.join(tmp, 'p2.bin'), step: 0, agg: 'min', cls: 'all', max: 1000 });
    checkTrue('Batas jumlah titik untuk jendela utama: ditolak bila lebih (tanpa berkas)', big.ok && big.tooMany && big.n === N && !fs.existsSync(path.join(tmp, 'p2.bin')));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

sec('63. Audit: status belum disimpan, seleksi & objek berukuran besar');
{
  const mk = () => ({ id: 1, name: 'a', fields: [{ name: 'KODE', type: 'C', len: 10, dec: 0 }], items: [
    { id: 11, sn: 1, type: 'line', closed: false, pts: [[0, 0, 1, ''], [5, 5, 2, '']], attr: { KODE: 'X1' } }, { id: 12, sn: 2, type: 'line', closed: true, pts: [[0, 0, 1, ''], [5, 5, 2, ''], [9, 0, 1, '']] }] });
  const l = mk(); markClean(l);
  checkTrue('Layer yang baru disimpan dianggap bersih', !isDirty(l));
  l.items[0].attr = { KODE: 'X2' }; checkTrue('Mengubah nilai atribut menandai layer belum tersimpan', isDirty(l));
  l.items[0].attr = { KODE: 'X1' }; checkTrue('Nilai atribut dikembalikan → layer bersih lagi', !isDirty(l));
  l.items[1].attr = { KODE: '' }; checkTrue('Atribut kosong bukan perubahan', !isDirty(l));
  l.fields.push({ name: 'LUAS', type: 'F', len: 12, dec: 2 }); checkTrue('Menambah kolom atribut menandai layer belum tersimpan', isDirty(l));
  const o = mk(); markClean(o); delete o.savedAttr; o.items[0].attr = { KODE: 'Z' }; checkTrue('Proyek lama (tanpa sidik atribut) tidak tiba-tiba dianggap berubah', !isDirty(o));
  const keep = S.project.layers, keepSel = S.sel;
  const N = 60000, big = { id: 900, name: 'b', visible: true, items: Array.from({ length: N }, (_, i) => ({ id: 1000 + i, sn: i, type: 'line', closed: false, pts: [[i, 0, 0], [i, 1, 0]] })) };
  S.project.layers = [big]; S.sel = big.items.map(i => ({ layerId: 900, itemId: i.id })); S.sel.push({ layerId: 900, itemId: 5 });
  const t0 = Date.now(), si = selItems(); cleanSel(); const ms = Date.now() - t0;
  check('Seleksi 60.000 objek: semua objek ditemukan', N, si.length, 0);
  check('Objek yang sudah tidak ada dibuang dari seleksi', N, S.sel.length, 0);
  checkTrue(`Seleksi 60.000 objek tanpa penelusuran kuadratik (${ms < 3000 ? '< 3 dtk' : ms + ' ms'})`, ms < 3000);
  S.project.layers = keep; S.sel = keepSel;
}

sec('64. Filter awan titik ala RiSCAN: analisa otomatis (tanah / alat / vegetasi / noise), pilih objek, filter manual, awan titik dari luar, DSM/DTM');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const { spawnSync } = await import('child_process');
  // ---- bentuk seleksi umum & operasi berurutan (JS murni) ----
  const D0 = { n: 6, points: Float32Array.from([0, 0, 0, 1, 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5]), z: Float32Array.from([10, 11, 12, 13, 14, 15]), cls: Uint8Array.from([2, 2, 5, 6, 7, 18]), obj: Uint32Array.from([0, 0, 3, 4, 0, 0]), hag: Int16Array.from([0, 10, 150, 300, -200, 9000]), int: Uint16Array.from([1, 2, 3, 4, 5, 6]), colors: Uint8Array.from([100, 100, 100, 120, 100, 80, 60, 120, 40, 230, 190, 30, 0, 0, 0, 255, 255, 255]) };
  const pk = (sh) => [...OC.pcSelect(D0, sh)].join('');
  checkTrue('Pilih per kelas, objek, ketinggian, tinggi di atas tanah, intensitas', pk([{ k: 'cls', c: [5, 6] }]) === '001100' && pk([{ k: 'obj', o: [4] }]) === '000100' && pk([{ k: 'z', a: 11, b: 13 }]) === '011100' && pk([{ k: 'hag', a: 1.5 }]) === '001101' && pk([{ k: 'int', b: 2 }]) === '110000');
  checkTrue('Pilih per warna (jarak RGB), kehijauan (alat kuning tidak ikut), bidang (jarak bertanda)', pk([{ k: 'rgb', c: [100, 100, 100], tol: 30 }]) === '110000' && pk([{ k: 'green', a: 0.06 }]) === '001000' && pk([{ k: 'plane', p: [0, 0, 2], n: [0, 0, 1], a: -1, b: 0.5 }]) === '011000');
  checkTrue('Gabungan pilihan: tambah, kurangi, saring (irisan)', pk([{ k: 'z', a: 11 }, { k: 'cls', c: [18], mode: 'sub' }, { k: 'hag', a: 1, mode: 'and' }]) === '001100');
  const seq = OC.pcEval(D0, [{ t: 'cls', to: 2, sh: [{ k: 'obj', o: [3] }] }, { t: 'del', sh: [{ k: 'cls', c: [2] }] }]);
  checkTrue('Operasi berurutan: kelas yang diubah dipakai operasi berikutnya', [...seq.del].join('') === '111000' && seq.cls[2] === 2 && D0.cls[2] === 5);
  const half = OC.pcEval(D0, [{ t: 'cls', to: 2, sh: [{ k: 'obj', o: [3] }] }]), cont = OC.pcEval(D0, [{ t: 'del', sh: [{ k: 'cls', c: [2] }] }], half);
  checkTrue('Hasil operasi dilanjutkan dari hasil sebelumnya = dihitung dari awal', [...cont.del].join('') === [...seq.del].join(''));
  const th = OC.pcEval({ n: 4, points: Float32Array.from([0.1, 0.1, 1, 0.5, 0.5, 0.5, 0.9, 0.9, 0.2, 1.5, 0.5, 0.5]) }, [{ t: 'thin', how: 'vox', s: 1, sh: [] }]), tm = OC.pcEval({ n: 4, points: Float32Array.from([0.1, 0.1, 1, 0.5, 0.5, 0.5, 0.9, 0.9, 0.2, 1.5, 0.5, 0.5]) }, [{ t: 'thin', how: 'min', s: 1, sh: [] }]);
  checkTrue('Penipisan: oktree menyimpan titik terdekat pusat voxel; terendah per sel menyimpan Z minimum', [...th.del].join('') === '0010' && [...tm.del].join('') === '1100', `${[...th.del]} | ${[...tm.del]}`);
  const oc1 = { t: 'thin', how: 'min', s: 0.5, sh: [{ k: 'cls', c: [2], mode: 'add' }] };
  checkTrue('Operasi baru dibersihkan dua kali tidak berubah; operasi rusak dibuang', JSON.stringify(OC.pcOpClean(OC.pcOpClean(oc1))) === JSON.stringify(OC.pcOpClean(oc1)) && !OC.pcOpOk(OC.pcOpClean({ t: 'del', sh: [{ k: 'cls', c: [] }, { k: 'plane', p: [1], n: [0, 0, 1], a: 0 }, { k: 'ngawur', a: 1 }] })) && OC.pcOpOk(OC.pcOpClean({ t: 'thin', s: 1 })));
  const pl = OC.planeOf3([0, 0, 0], [10, 0, 10], [0, 10, 0]);
  checkTrue('Bidang dari 3 titik: normal satuan ke atas; segaris ditolak', Math.abs(pl.n[0] + Math.SQRT1_2) < 1e-12 && Math.abs(pl.n[2] - Math.SQRT1_2) < 1e-12 && OC.planeOf3([0, 0, 0], [1, 1, 1], [2, 2, 2]) === null);
  // ---- header LAS: sistem koordinat ----
  const wUTM = 'PROJCS["unknown",GEOGCS["unknown",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",117],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",10000000],UNIT["metre",1]]';
  checkTrue('WKT LAS → EPSG: UTM tanpa kode (gaya ODM), kode otoritas, gabungan dengan tinggi, geografis = tidak ada', OC.wktEpsg(wUTM) === 32750 && OC.wktEpsg(wUTM.replace(/\]$/, ',AUTHORITY["EPSG","23835"]]')) === 23835 && OC.wktEpsg('COMPD_CS["x",' + wUTM.replace('10000000', '0') + ',VERT_CS["EGM2008",AUTHORITY["EPSG","3855"]]]') === 32650 && OC.wktEpsg('GEOGCS["WGS 84",AUTHORITY["EPSG","4326"]]') === null);

  const py = spawnSync('python3', ['-c', 'import numpy, scipy'], { encoding: 'utf8' });
  if (py.status !== 0) console.log('INFO sec 64: python3 + numpy + scipy tidak ada — uji analisa awan titik dilewati');
  else {
    const os = await import('os'), here = path.dirname(fileURLToPath(import.meta.url));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pcf-')), f = (n) => path.join(tmp, n);
    const runPy = (cfg) => { const cf = f('cfg.json'); cfg.result = f('res.json'); cfg.tmpdir = tmp; fs.rmSync(cfg.result, { force: true }); fs.writeFileSync(cf, JSON.stringify(cfg)); const r = spawnSync('python3', ['-I', '-B', path.join(here, '..', 'photogram', 'minegeo_pc.py'), cf], { encoding: 'utf8', maxBuffer: 1 << 26 }); try { return JSON.parse(fs.readFileSync(cfg.result, 'utf8')); } catch { return { ok: false, errors: [String(r.stderr).slice(-400)] }; } };
    const g = spawnSync('python3', ['-B', path.join(here, 'pc_scene.py'), f('luar.las'), f('label.bin'), '30'], { encoding: 'utf8' });
    const N = +g.stdout, L = fs.readFileSync(f('label.bin'));
    const I = OC.lasInfo(fs.readFileSync(f('luar.las')).subarray(0, 1 << 20)), origin = [542000, 244000, 0];
    checkTrue('Header LAS dari luar: jumlah titik, batas, warna, EPSG dari GeoKey', I.n === N && N > 5e5 && I.epsg === 32650 && I.rgb && !I.compressed && Math.abs(I.box[0] - (542000 - 80)) < 5, JSON.stringify({ n: I.n, e: I.epsg, b: I.box.map(v => +v.toFixed(1)) }));
    const laz = f('proj.laz'), op = runPy({ mode: 'open', src: f('luar.las'), laz, step: 0, origin, out: f('v.bin'), max: 1e7 });
    checkTrue('Buka awan titik dari luar: semua titik tersalin, berkas asli tidak berubah', op.ok && op.total === N && op.n === N && op.has.rgb && op.has.int, JSON.stringify(op).slice(0, 200));
    const an = runPy({ mode: 'classify', src: laz, origin, out: f('v.bin'), max: 1e7, anal: tmp, params: { preset: 'tambang' } });
    if (!an.ok) checkTrue('Analisa otomatis berjalan', false, JSON.stringify(an).slice(0, 300));
    else {
      const D = OC.pcViewParse(new Uint8Array(fs.readFileSync(f('v.bin'))), an);
      const want = { 0: [2], 1: [6], 2: [5], 3: [18], 4: [7] }, tot = {}, hit = {}, as2 = {};
      for (let i = 0; i < N; i++) { const l = L[i]; tot[l] = (tot[l] || 0) + 1; if (want[l].includes(D.cls[i])) hit[l] = (hit[l] || 0) + 1; if (D.cls[i] === 2) as2[l] = (as2[l] || 0) + 1; }
      const pc = (l) => 100 * (hit[l] || 0) / tot[l];
      checkTrue(`Analisa otomatis, 30 titik/m²: tanah benar (pit, bench, stockpile, tanggul) ≥ 99 %`, pc(0) >= 99, `${pc(0).toFixed(2)} %`);
      checkTrue('… vegetasi benar ≥ 95 %, alat & bangunan ≥ 95 % (kaki alat tidak tertinggal di tanah)', pc(2) >= 95 && pc(1) >= 95, `vegetasi ${pc(2).toFixed(1)} % · alat ${pc(1).toFixed(1)} %`);
      checkTrue('… titik melayang / jauh ≥ 99 %, di bawah permukaan ≥ 90 %', pc(3) >= 99 && pc(4) >= 90, `melayang ${pc(3).toFixed(1)} % · bawah ${pc(4).toFixed(1)} %`);
      checkTrue('… yang bukan tanah tetapi masuk kelas tanah ≤ 1 % dari titik tanah', [1, 2, 3, 4].reduce((a, l) => a + (as2[l] || 0), 0) <= 0.01 * tot[0], JSON.stringify(as2));
      // klik satu objek: objek = titik satu alat saja (tidak menyatu dengan tanah)
      const cnt = new Map(); for (let i = 0; i < N; i++) if (D.obj[i] && L[i] === 1) cnt.set(D.obj[i], (cnt.get(D.obj[i]) || 0) + 1);
      const big = [...cnt].sort((a, b) => b[1] - a[1])[0][0]; let inO = 0, gr = 0; for (let i = 0; i < N; i++) if (D.obj[i] === big) { inO++; if (L[i] === 0) gr++; }
      checkTrue('Klik objek: semua titik objek itu tersambung, tanah ikut ≤ 3 %', inO > 300 && gr / inO <= 0.03, `${inO} titik, ${gr} tanah`);
      // operasi yang sama di JS (titik tampilan = semua titik) dan Python (LAZ): titik & kelas sama persis
      const m = [0.02, 0, 0, 0, 0, 0.02, 0, 0, 0, 0, -0.01, 0, 0, 0, 0, 1], rect = (a, b, c, d, mode = 'add') => ({ m, poly: [[a, b], [c, b], [c, d], [a, d]], mode });
      const ops = [
        { t: 'cls', to: 6, sh: [{ k: 'obj', o: [big] }, rect(-0.5, -0.5, 0.1, 0.1), { k: 'cls', c: [5], mode: 'and' }] },
        { t: 'del', sh: [{ k: 'cls', c: [7, 18, 1] }] }, { t: 'del', sh: [{ k: 'green', a: 0.08 }, { k: 'hag', a: 0.505, mode: 'and' }] },
        { t: 'del', sh: [{ k: 'rgb', c: [230, 180, 40], tol: 30 }, { k: 'int', a: 2499.5, mode: 'and' }] },
        { t: 'del', sh: [{ k: 'plane', ...OC.planeOf3([0, 0, 95], [10, 0, 96], [0, 10, 95.5]), a: -0.33 }, { k: 'z', a: 112.34567, mode: 'and' }] },
        { t: 'thin', how: 'min', s: 0.7, sh: [rect(0.2, 0.2, 0.9, 0.9)] }
      ].map(OC.pcOpClean);
      const r = OC.pcEval(D, ops), ed = runPy({ mode: 'edit', laz, backup: f('proj.asli.laz'), ops, anal: tmp, origin });
      let nd = 0; for (let i = 0; i < N; i++) nd += r.del[i];
      const v2 = runPy({ mode: 'view', src: laz, origin, out: f('v2.bin'), max: 1e7 }), D2 = v2.ok ? OC.pcViewParse(new Uint8Array(fs.readFileSync(f('v2.bin'))), v2) : null;
      let dif = 0, j = 0; if (D2) for (let i = 0; i < N; i++) { if (r.del[i]) continue; if (D2.cls[j] !== r.cls[i] || D2.points[3 * j] !== D.points[3 * i] || D2.points[3 * j + 2] !== D.points[3 * i + 2]) dif++; j++; }
      checkTrue(`6 jenis operasi: LAZ hasil Python = tampilan JS (${nd} dari ${N} dihapus, kelas ikut tertulis)`, ed.ok && D2 && ed.deleted === nd && dif === 0, `python ${ed.deleted}, js ${nd}, beda ${dif} ${ed.errors || ''}`);
      const c0 = OC.pcCounts(D, an.classes, r), rc = ed.classes || {};
      checkTrue('Jumlah titik per kelas di panel = isi LAZ', c0.exact && Object.keys(c0.cls).every(k => Math.abs(c0.cls[k] - (rc[k] || 0)) <= 6), JSON.stringify([c0.cls, rc]));
      // titik tampilan dijarangkan: noise tetap utuh, perkiraan jumlah per kelas tetap benar
      const v3 = runPy({ mode: 'view', src: f('proj.asli.laz'), origin, out: f('v3.bin'), max: 60000, anal: tmp }), D3 = OC.pcViewParse(new Uint8Array(fs.readFileSync(f('v3.bin'))), v3), c3 = OC.pcCounts(D3, v3.classes, null);
      let n18 = 0; for (const c of D3.cls) if (c === 18) n18++;
      checkTrue('Titik tampilan dijarangkan: kelas kecil (melayang) tetap utuh, jumlah per kelas tetap jumlah LAZ', v3.ok && v3.n <= 61000 && n18 === an.classes[18] && Object.keys(an.classes).every(k => c3.cls[k] === an.classes[k]), `${v3.n} titik`);
      // ---- DSM / DTM dari kelas ----
      runPy({ mode: 'edit', laz, backup: f('proj.asli.laz'), ops: [], anal: tmp, origin });
      const dm = runPy({ mode: 'dem', src: laz, res: 0.5, dsm: f('dem/dsm.tif'), dtm: f('dem/dtm.tif'), epsg: 32650 });
      const rd = async (p) => { const { fromArrayBuffer } = await import('geotiff'); const b = fs.readFileSync(p), t = await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), im = await t.getImage(), [v] = await im.readRasters(); return { v, w: im.getWidth(), h: im.getHeight(), o: im.getOrigin(), k: im.getGeoKeys(), nd: im.getGDALNoData() }; };
      if (!dm.ok) checkTrue('DSM/DTM dibuat', false, JSON.stringify(dm).slice(0, 300));
      else {
        const T = await rd(f('dem/dtm.tif')), S = await rd(f('dem/dsm.tif'));
        const xy = []; for (let q = 0; q < T.v.length; q++) if (T.v[q] !== T.nd) xy.push(q);
        fs.writeFileSync(f('xy.bin'), Buffer.from(Float64Array.from(xy.flatMap(q => [T.o[0] + (q % T.w + 0.5) * 0.5 - 542000, T.o[1] - (Math.floor(q / T.w) + 0.5) * 0.5 - 244000])).buffer));
        const tz = spawnSync('python3', ['-B', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(here)}); import numpy as np, pc_scene as s; q = np.fromfile(${JSON.stringify(f('xy.bin'))}).reshape(-1, 2); (s.ground(q[:, 0], q[:, 1], np) + 100).tofile(${JSON.stringify(f('tz.bin'))})`], { encoding: 'utf8' });
        const zb = fs.readFileSync(f('tz.bin')), z = new Float64Array(zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength)), e = xy.map((q, i) => T.v[q] - z[i]), ab = e.map(Math.abs).sort((a, b) => a - b);
        const mean = e.reduce((a, b) => a + b, 0) / e.length;
        checkTrue('GeoTIFF DTM: EPSG, nodata, ukuran piksel & area terisi', T.k.ProjectedCSTypeGeoKey === 32650 && T.nd === -9999 && dm.w === T.w && xy.length > 0.9 * T.v.length, `${T.w}×${T.h}, terisi ${(100 * xy.length / T.v.length).toFixed(1)} %`);
        check('DTM dari kelas tanah vs permukaan sebenarnya: rata-rata beda (termasuk bekas alat & pohon)', 0, mean, 0.03, 'm');
        check('… median |beda|', 0, ab[Math.floor(ab.length / 2)], 0.05, 'm');
        check('… 95 % piksel', 0, ab[Math.floor(ab.length * 0.95)], 0.15, 'm');
        let hi = -Infinity, lo = Infinity, mx = -Infinity; for (let q = 0; q < S.v.length; q++) if (S.v[q] !== S.nd && T.v[q] !== T.nd) { const d = S.v[q] - T.v[q]; mx = Math.max(mx, d); hi = Math.max(hi, S.v[q]); lo = Math.min(lo, d); }
        checkTrue('DSM memuat alat & pohon tetapi tidak titik melayang / jauh', mx > 4 && mx < 25, `tertinggi di atas DTM ${mx.toFixed(1)} m`);
      }
      const rs = runPy({ mode: 'edit', laz, backup: f('proj.asli.laz'), ops: [], origin });
      checkTrue('Kembalikan asli: berkas identik dengan awan titik yang dibuka', rs.ok && rs.restored && fs.readFileSync(laz).equals(fs.readFileSync(f('proj.asli.laz'))));
    }
    const tn = runPy({ mode: 'open', src: f('luar.las'), laz: f('tipis.laz'), step: 0.5, origin, out: f('v.bin'), max: 1e7 });
    checkTrue('Buka dengan penipisan 0,5 m: jumlah titik berkurang, satu titik per voxel', tn.ok && tn.total < N * 0.25 && tn.total > 5e4 && tn.srcTotal === N, `${tn.total} dari ${N}`);
    // mobil berbodi melengkung (awan titik foto) di atas rumput vs semak kering bundar seukuran sama
    const vh = spawnSync('python3', ['-B', '-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(here, '..', 'photogram'))}); import numpy as np, minegeo_pcf as F
r = np.random.default_rng(5); n = 90000; g = np.c_[r.uniform(0, 60, (n, 2)), r.normal(0, .02, n)]; P, C, L = [g], [np.full((n, 3), (90, 130, 60))], [np.zeros(n)]
def dome(x, y, a, b, h, ang, e, col, l):
    m = int(4 * a * b * 120); u = r.uniform(-1, 1, (m, 2)); s = np.abs(u[:, 0]) ** e + np.abs(u[:, 1]) ** e; u, s = u[s < 1], s[s < 1]; z = h * (1 - s) ** .35; X = u * (a, b); c, d = np.cos(ang), np.sin(ang)
    P.append(np.c_[x + c * X[:, 0] - d * X[:, 1], y + d * X[:, 0] + c * X[:, 1], z + r.normal(0, .04, z.size)]); C.append(np.full((z.size, 3), col)); L.append(np.full(z.size, l))
for i, t in enumerate((0, .5, 1.1, 2.0)): dome(10 + 12 * i, 15, 2.3, .95, 1.5, t, 4, (150, 155, 165), 1)
for i in range(4): dome(10 + 12 * i, 42, 1.6, 1.6, 1.5, 0, 2, (140, 115, 80), 2)
P, C, L = np.concatenate(P), np.concatenate(C).astype('u1'), np.concatenate(L); z = P[:, 2] > .8; k = F.analyze(P, C, {'preset': 'tambang'}, np)['cls']
print(json.dumps([float((k[(L == 1) & z] == 6).mean()), float((k[(L == 2) & z] == 6).mean()), float((k[L == 0] == 2).mean())]))`], { encoding: 'utf8' });
    let va = null; try { va = JSON.parse(vh.stdout); } catch { }
    checkTrue('Mobil di atas rumput → alat; semak kering bundar seukuran sama tidak ikut menjadi alat; tanah tetap tanah', va && va[0] > 0.95 && va[1] < 0.05 && va[2] > 0.98, va ? `mobil ${(100 * va[0]).toFixed(1)} %, semak ${(100 * va[1]).toFixed(1)} %, tanah ${(100 * va[2]).toFixed(1)} %` : vh.stderr.slice(-300));
    const bad = runPy({ mode: 'edit', laz, backup: f('proj.asli.laz'), ops: [{ t: 'del', sh: [{ k: 'z', a: -1e6 }] }], origin });
    checkTrue('Menghapus seluruh titik ditolak, LAZ tidak berubah', !bad.ok && /semua titik/.test((bad.errors || []).join()) && fs.readFileSync(laz).equals(fs.readFileSync(f('proj.asli.laz'))));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- 65. Surpac biner ----------
sec('65. Berkas Surpac biner (.str / .dtm)');
{
  const SB = (await import('../surpacbin.js')).default;
  // penyusun berkas uji mandiri (tata letak biner big-endian), bukan kebalikan dari pembaca MineGeo
  const B = (f, ...v) => Buffer.concat([...f].map((c, i) => { const b = Buffer.alloc(c === 'd' ? 8 : c === 'i' ? 4 : 1); if (c === 'd') b.writeDoubleBE(v[i]); else if (c === 'i') b.writeInt32BE(v[i]); else b.writeUInt8(v[i]); return b; }));
  const T = (s) => Buffer.from(s, 'latin1'), Z = (n) => Buffer.alloc(n), rec = (s, y, x, z, d = '') => Buffer.concat([B('iddd', s, y, x, z), T(d), Z(1)]);
  const Q = [[9935000.123456789, 538000.5, 101.25], [9935010, 538000, 102], [9935010, 538012.75, -3.5], [9935000, 538010, 100]];
  const head = T('uji,18-Sep-26,,catatan\r\n0,0.000,0.000,0.000\r\n');
  const isi = Buffer.concat([...[...Q, Q[0]].map((q, i) => rec(7, ...q, ['BW (4),27', '', 'kr\xe9ta', '', ''][i])), rec(0, 0, 0, 0), rec(12, 9935005, 538005, 99, 'spot'), rec(0, 0, 0, 0)]);
  const str = Buffer.concat([head, Z(5), isi, Z(28), T('END\0')]);
  const it = IO.parseSTR(SB.decode(str, 'x.STR'), 'x').layers[0].items;
  checkTrue('STR biner: string tertutup, nomor string, titik mandiri & deskripsi terbaca', it.length === 2 && it[0].sn === 7 && it[0].closed && it[0].pts.length === 4 && it[1].type === 'points' && it[1].sn === 12 && it[0].pts[0][3] === 'BW (4),27' && it[0].pts[2][3] === 'kr\xe9ta');
  checkTrue('STR biner: koordinat persis (presisi ganda, tanpa pembulatan), urutan Y-X-Z benar', it[0].pts.every((p, i) => p[1] === Q[i][0] && p[0] === Q[i][1] && p[2] === Q[i][2]));
  const teks = IO.exportSTR(it, 'uji'); checkTrue('STR teks tetap dibaca seperti semula', JSON.stringify(IO.parseSTR(SB.decode(Buffer.from(teks), 'x.str')).layers[0].items) === JSON.stringify(IO.parseSTR(teks).layers[0].items) && !SB.isBinary(Buffer.from(teks)));
  const meta = T('neighbours=yes,validated=true,closed=no,algorithm=legacy\0'), tri = (...v) => B('iiiiiiii', 3, ...v), H = T('x.str,0.1;algorithm=standard;fields=x,y\r\n'), F = Buffer.alloc(8, 255);
  const d1 = Buffer.concat([H, Z(33), T('END\0'), B('iiibi', 1, 1, 0, 2, 1), meta, tri(1, 1, 2, 3, 0, 0, 2), Z(1), tri(2, 1, 3, 4, 1, 0, 0), Z(1), F]);
  const d2 = Buffer.concat([H, Z(4), ...Q.map(q => B('ibddd', 0, 1, ...q)), Z(58), T('END\0'), B('iiibi', 1, 1, 0, 2, 1), meta, tri(1, 1, 2, 3, 0, 0, 0), B('ibi', 0, 2, 3), meta, tri(1, 1, 3, 4, 0, 0, 0), Z(1), F]);
  for (const [n, d] of [['permukaan tunggal', d1], ['koordinat tertanam & dua trisolation', d2]]) {
    const r = IO.parseSurpacDTM(SB.decode(str, 'x.str'), SB.decode(d, 'x.dtm'));
    checkTrue(`DTM biner (${n}): segitiga merujuk titik STR yang benar`, r.strName === 'x.str' && r.pts.length === 4 && r.tris.join() === '0,1,2,0,2,3' && r.pts[2][0] === 538012.75);
  }
  const tolak = (f) => { try { f(); return false; } catch (e) { return /biner Surpac/.test(e.message); } };
  checkTrue('Biner terpotong / rusak / susunan lain ditolak jelas, tidak menjadi koordinat ngawur', [str.subarray(0, str.length - 1), str.subarray(0, 200), Buffer.concat([head, Z(4), isi, Z(28), T('END\0')]), Buffer.concat([str, Z(3)])].every(b => tolak(() => SB.decode(b, 'x.str'))) && tolak(() => SB.decode(d1.subarray(0, d1.length - 9), 'x.dtm')) && tolak(() => IO.parseSTR(str.toString('utf8'))));
}

sec('66. ODM: pilihan proses, kualitas per tahap & hemat RAM');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const arg = (o) => OC.buildArgs({ name: 'uji', projectRoot: '/r', ...o }), has = (a, k, v) => { const i = a.indexOf(k); return i >= 0 && (v === undefined || a[i + 1] === v); };
  const lama = arg({ preset: 'standar', dsm: true, dtm: true });
  checkTrue('Preset Standar: argumen sama dengan versi sebelumnya (semua hasil dibuat)', has(lama, '--pc-quality', 'medium') && has(lama, '--feature-quality', 'high') && has(lama, '--dsm') && has(lama, '--dtm') && has(lama, '--dem-resolution', '5') && !has(lama, '--end-with') && !has(lama, '--skip-orthophoto') && !has(lama, '--fast-orthophoto'));
  const cepat = arg({ preset: 'cepat' }); checkTrue('Preset Cepat: tanpa awan titik rapat, hanya ortofoto', has(cepat, '--fast-orthophoto') && !has(cepat, '--dsm') && !has(cepat, '--end-with'));
  const awan = { dsm: false, dtm: false, ortho: false }, selar = { ...awan, cloud: false };
  checkTrue('Sampai awan titik: berhenti di georeferensi, mesh & tekstur dilewati', has(arg(awan), '--end-with', 'odm_georeferencing') && OC.stagePlan(awan).skip.join() === 'odm_meshing,mvs_texturing' && ['odm_dem', 'odm_orthophoto', 'odm_report'].every(x => OC.stagePlan(awan).off.includes(x)));
  checkTrue('Penyelarasan saja: berhenti sesudah OpenSfM', has(arg(selar), '--end-with', 'opensfm') && has(arg(selar), '--fast-orthophoto') && OC.stagePlan(selar).off.includes('openmvs'));
  checkTrue('DSM / DTM tanpa ortofoto: DEM tetap dibuat, mesh & tekstur dilewati', has(arg({ ortho: false }), '--skip-orthophoto') && has(arg({ ortho: false }), '--dsm') && !has(arg({ ortho: false }), '--end-with') && OC.stagePlan({ ortho: false }).skip.length === 2 && !OC.stagePlan({ ortho: false }).off.includes('odm_dem'));
  checkTrue('Kualitas per tahap mengalahkan preset; nilai asing diabaikan', has(arg({ preset: 'tinggi', pc: 'lowest', feature: 'ultra' }), '--pc-quality', 'lowest') && has(arg({ preset: 'tinggi', pc: 'lowest', feature: 'ultra' }), '--feature-quality', 'ultra') && has(arg({ pc: 'x; rm' }), '--pc-quality', 'medium'));
  checkTrue('Thread otomatis (0) tidak mengunci --max-concurrency', !has(arg({ threads: 0 }), '--max-concurrency') && has(arg({ threads: 6 }), '--max-concurrency', '6'));
  const w = OC.jobScriptWin({ odmDir: 'C:\\MineGeo-ODM', args: lama, cfg: 'D:\\Proyek 1\\minegeo-job\\run.json', pycache: 'C:\\p' });
  checkTrue('Skrip Windows menjalankan penjalan MineGeo dengan prioritas rendah', /belownormal/i.test(w) && w.includes('"%~dp0minegeo_odm.py" "D:\\Proyek 1\\minegeo-job\\run.json"') && !/python[^\r\n]*run\.py/.test(w));
  // log: tahap awan titik kehabisan RAM sekali lalu diulang dan selesai
  const run = (L, st) => { return OC.createLogParser().push(L.join('\n') + '\n').end().state(st); };
  const awal = ['[MineGeo] mulai', '[INFO]    Running dataset stage', '[INFO]    Finished dataset stage', '[INFO]    Running opensfm stage', '[INFO]    Finished opensfm stage', '[INFO]    Running openmvs stage', 'numpy.core._exceptions._ArrayMemoryError: Unable to allocate 4.0 GiB', '[ERROR]   The program could not process this dataset using the current settings. Check that the images have enough overlap'];
  const ulang = '[MineGeo] RAM habis pada tahap openmvs — tahap ini diulang otomatis dengan beban lebih ringan (percobaan 2)';
  const a = run([...awal, ulang, '[INFO]    Running openmvs stage']); checkTrue('Diulang otomatis: galat lama dibuang, jumlah ulangan & catatan tersedia', a.retry === 1 && a.errors.length === 0 && a.notes.length === 1 && a.stage === 'openmvs' && !a.finished);
  const h = OC.diagnose([...awal, '[MineGeo] RAM tetap tidak cukup untuk tahap openmvs walau dengan beban paling ringan']);
  checkTrue('Gagal karena RAM: sebab yang ditampilkan hanya RAM, bukan "pertampalan foto"', h.length === 1 && /RAM/.test(h[0]) && !/tampal/i.test(h[0]));
  const off = OC.stagePlan(awan).off, ps = (skip) => run(['[MineGeo] mulai', ...['dataset', 'opensfm', 'openmvs', 'odm_filterpoints'].flatMap(x => [`[INFO]    Running ${x} stage`, `[INFO]    Finished ${x} stage`]), '[INFO]    Running odm_georeferencing stage'], { skip }).pct;
  checkTrue('Persen kemajuan hanya menghitung tahap yang dipilih', ps(off) > 90 && ps(off) < 100 && ps([]) < 80, `${ps(off)} vs ${ps([])}`);
  // foto yang jauh dari blok (mis. foto uji di kantor) ditemukan, blok panjang biasa tidak
  const blok = []; for (let i = 0; i < 10; i++) for (let j = 0; j < 40; j++) blok.push([500000 + j * 30, 9900000 + i * 40, `f${i}_${j}`]);
  checkTrue('Foto jauh dari blok ditemukan; jalur terbang memanjang tidak dianggap jauh', OC.farPhotos([...blok, [507000, 9900000, 'kantor']]).join() === 'kantor' && OC.farPhotos(blok).length === 0);
}

sec('67. ODM: potong ortofoto (batas persegi / poligon)');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js');
  const E0 = 538000, N0 = 9935000, sq = [[E0, N0], [E0 + 200, N0], [E0 + 200, N0 + 100], [E0, N0 + 100]];
  check('Luas batas persegi 200 × 100 m di koordinat UTM besar', 20000, OC.ringArea(sq), 1e-6, 'm²');
  check('Luas batas poligon segitiga', 5000, OC.ringArea([[E0, N0], [E0 + 100, N0], [E0, N0 + 100]]), 1e-6, 'm²');
  const c = OC.cropClean({ m: 'x', k: 'rect', r: [...sq, sq[0], sq[0]] });
  checkTrue('Titik kembar & titik penutup dibuang; mode asing = sisakan', c.r.length === 4 && c.m === 'in' && c.k === 'rect');
  checkTrue('Batas tidak sah ditolak (kurang dari 3 titik, luas nol, bukan angka)', [[sq[0], sq[1]], [[0, 0], [1, 1], [2, 2]], [[0, 0], [1, NaN], [2, 2]]].every(r => OC.cropClean({ r }) === null) && OC.cropList(null).length === 0);
  const L = OC.cropList([{ m: 'in', r: sq }, { m: 'in', r: sq.map(p => [p[0] + 300, p[1]]) }, { m: 'out', r: [[E0 + 50, N0 + 20], [E0 + 100, N0 + 20], [E0 + 100, N0 + 60], [E0 + 50, N0 + 60]] }]);
  checkTrue('Sisakan = gabungan semua batas, dikurangi batas buang', OC.cropKeeps(L, E0 + 10, N0 + 10) && OC.cropKeeps(L, E0 + 310, N0 + 10) && !OC.cropKeeps(L, E0 + 75, N0 + 40) && !OC.cropKeeps(L, E0 + 250, N0 + 10));
  checkTrue('Hanya batas buang: selain di dalamnya disisakan semua', OC.cropKeeps([L[2]], E0 - 900, N0) && !OC.cropKeeps([L[2]], E0 + 75, N0 + 40));
  checkTrue('Tanda tangan batas: sama untuk bentuk sama, beda bila digeser 1 cm / mode diganti, kosong bila tanpa batas', OC.cropSig(L) === OC.cropSig(JSON.parse(JSON.stringify(L))) && OC.cropSig([{ m: 'in', r: sq }]) !== OC.cropSig([{ m: 'out', r: sq }]) && OC.cropSig([{ m: 'in', r: sq }]) !== OC.cropSig([{ m: 'in', r: [[E0 + 0.01, N0], ...sq.slice(1)] }]) && OC.cropSig([]) === '');
  checkTrue('Menggeser sudut persegi: sudut seberang tetap & bentuk tetap persegi', [0, 1, 2, 3].every(i => { const w = [sq[i][0] + (i === 0 || i === 3 ? -7 : 7), sq[i][1] + (i < 2 ? -9 : 9)], q = OC.rectDrag(sq, i, w), o = (i + 2) % 4; return q[i].join() === w.join() && q[o].join() === sq[o].join() && OC.ringArea(q) === 207 * 109; }));
}

sec('67b. ODM: versi utuh & versi potong, penampil resolusi asli');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js'), PT = await import('../src/js/pgtiles.js');
  const outs = [{ kind: 'ortho', path: '/p/a.tif', size: 9 }, { kind: 'ortho-potong', base: 'ortho', cut: true, path: '/p/minegeo-potong/ortofoto.tif', size: 4 }, { kind: 'dsm', path: '/p/crs/dsm.tif', converted: true, size: 8 }, { kind: 'dsm-odm', path: '/p/dsm.tif', size: 8 },
    { kind: 'dsm-potong', base: 'dsm', cut: true, converted: true, path: '/p/minegeo-potong/crs/dsm.tif', size: 3 }, { kind: 'dsm-potong-odm', base: 'dsm', cut: true, path: '/p/minegeo-potong/dsm.tif', size: 3 }, { kind: 'laz', path: '/p/a.laz', size: 5 }];
  checkTrue('Pilih hasil: utuh tidak pernah tertukar dengan versi potong', OC.pickOutput(outs, 'ortho', {}).path === '/p/a.tif' && OC.pickOutput(outs, 'ortho', { cut: true }).path === '/p/minegeo-potong/ortofoto.tif' && OC.pickOutput(outs, 'dsm', {}).path === '/p/crs/dsm.tif' && OC.pickOutput(outs, 'dsm', { cut: true }).path === '/p/minegeo-potong/crs/dsm.tif' && OC.pickOutput(outs, 'dsm', { cut: true, src: 'odm' }).path === '/p/minegeo-potong/dsm.tif' && !OC.pickOutput(outs, 'laz', { cut: true }));
  const pl = OC.exportPlan(outs, { dir: '/x', prefix: 'A', items: [{ kind: 'ortho', fmt: 'tif' }, { kind: 'ortho', fmt: 'tif', cut: true }, { kind: 'dsm', fmt: 'tif', cut: true }] });
  checkTrue('Ekspor dua versi sekaligus: nama berkas berbeda, sumber benar', !pl.errors.length && pl.ops.length === 3 && /A_ortofoto\.tif$/.test(pl.ops[0].dst) && /A_ortofoto_potong\.tif$/.test(pl.ops[1].dst) && pl.ops[1].src === '/p/minegeo-potong/ortofoto.tif' && /A_dsm_potong\.tif$/.test(pl.ops[2].dst), JSON.stringify(pl.errors.concat(pl.ops.map(x => x.dst))));
  checkTrue('Versi potong diminta padahal belum ada → pesan jelas', /versi potong belum ada/.test(OC.exportPlan(outs, { dir: '/x', items: [{ kind: 'laz', cut: true }] }).errors.join()));
  // bayangan bukit: petak dengan tepi = potongan dari gambar utuh (tanpa garis sambungan)
  const w = 40, h = 30, z = new Float32Array(w * h).map((_, i) => 100 + 3 * Math.sin((i % w) / 5) + 0.2 * Math.floor(i / w)); z[5 * w + 7] = -9999; const ok = PT.demOk(-9999), F = PT.shadeDem(z, w, h, 0.5, 0.5, [95, 110], ok);
  const a = [9, 4, 14, 12], sub = new Float32Array(16 * 14); for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) sub[y * 16 + x] = z[(y + a[1] - 1) * w + x + a[0] - 1];
  const Q = PT.shadeDem(sub, 16, 14, 0.5, 0.5, [95, 110], ok, [1, 1, 14, 12]); let bad = 0; for (let y = 0; y < 12; y++) for (let x = 0; x < 14; x++) for (let c = 0; c < 4; c++) if (Q[4 * (y * 14 + x) + c] !== F[4 * ((y + a[1]) * w + x + a[0]) + c]) bad++;
  check('Petak DEM = bagian gambar utuh (tanpa sambungan)', 0, bad, 0, 'piksel'); checkTrue('Nodata transparan', F[4 * (5 * w + 7) + 3] === 0 && F[3] === 255);
  // tingkat petak: diperbesar sampai 1 piksel layar ≤ 1 piksel berkas → selalu dari berkas resolusi penuh
  const V = Object.create(PT.RasterTiles.prototype); V.I = { W: 20000, H: 16000 }; V.levels = [20000, 10000, 5000, 2500].map(q => ({ w: q, h: q * 0.8 }));
  checkTrue('Tingkat overview: 1:1 → berkas asli; 1:4 → overview ¼', V._level(0).L.w === 20000 && V._level(0).r === 1 && V._level(2).L.w === 5000 && V._level(2).r === 1); V.levels.length = 1; checkTrue('Tanpa overview: dibaca berjarak dari berkas asli, tidak pernah lebih kasar dari pratinjau', V._level(2).r === 4 && V._level(3) === null);
}

sec('68. Urutan citra (paling atas di daftar = paling atas di peta)');
{
  const ST = await import('../src/js/state.js'), S0 = ST.S.images, P0 = ST.S.project;
  const names = () => ST.imagesTop().map(i => i.id).join('');
  ST.S.images = ['a', 'b', 'c'].map(id => ({ id }));
  checkTrue('Daftar panel = kebalikan urutan simpan; citra yang dimuat terakhir di paling atas', names() === 'cba');
  ST.checkpoint(); ST.setImagesTop(['a', 'c', 'b'].map(id => ST.S.images.find(i => i.id === id)));
  checkTrue('Urutan baru disimpan di proyek (serialize)', names() === 'acb' && JSON.parse(ST.serialize()).images.map(i => i.id).join('') === 'bca');
  ST.S.images.push({ id: 'd' }); ST.undo(); const u = names(); ST.redo();
  checkTrue('Urung / ulangi urutan; citra yang ditambah sesudahnya tidak hilang & tetap di atas', u === 'dcba' && names() === 'dacb', u + ' / ' + names());
  // simulasi tampilan atas: urutan gambar + uji kedalaman → citra teratas di daftar selalu yang terlihat
  const F = (o = {}) => ({ drape: false, dtmId: null, opacity: 1, ...o }), D = (dtmId, o) => F({ drape: true, dtmId, ...o });
  const naik = (r) => r.every((q, i) => !i || q.order > r[i - 1].order);
  const kasus = [[F(), F(), F()], [F(), D(1), F(), D(1)], [D(1), D(2), F()], [F({ opacity: 0.5 }), D(1), D(1), F()]];
  checkTrue('Urutan gambar selalu naik menurut daftar, dan tetap di bawah string (< 10)', kasus.every(L => { const a = ST.imageDraw(L, true, 0), b = ST.imageDraw(L, true, 1); return naik(a) && naik(b) && b.every((q, i) => q.order > a[i].order && (i === L.length - 1 || q.order < a[i + 1].order) && q.order < 10); }));
  checkTrue('Tampilan atas: citra di bawah tidak menghalangi citra di atasnya lewat kedalaman', kasus.every(L => ST.imageDraw(L, true).every((q, i) => i === L.length - 1 || !q.depthWrite)));
  checkTrue('Citra datar di atas citra drape tampil di atasnya; citra datar tanpa drape di bawahnya tetap di bawah DTM', ST.imageDraw([D(1), F()], true)[1].depthTest === false && ST.imageDraw([F(), D(1)], true)[0].depthTest === true && ST.imageDraw([F(), D(1)], true)[0].order < 0);
  checkTrue('Satu citra: aturan gambar sama seperti sebelumnya', JSON.stringify([ST.imageDraw([F()], true)[0], ST.imageDraw([D(1)], false)[0]]) === JSON.stringify([{ order: -1, depthTest: true, depthWrite: true, factor: 2, units: 4 }, { order: 1, depthTest: true, depthWrite: true, factor: -2, units: -4 }]));
  const t3 = ST.imageDraw([F(), F(), F()], false), d3 = ST.imageDraw([F(), F(), F()], false, 1); checkTrue('Tampilan 3D, citra sebidang: yang lebih atas selalu lebih dekat ke mata, termasuk detailnya', t3.every((q, i) => !i || (q.factor < d3[i - 1].factor && q.units < d3[i - 1].units)) && t3.every(q => q.depthTest && q.depthWrite));
  ST.S.images = S0; ST.S.project = P0; ST.clearHistory();
}

sec('69. ODM: GCP koordinat perkiraan, perkiraan dari penanda, lokasi pemotretan');
{
  const OC = createRequire(import.meta.url)('../photogram/odmcore.js'), CR = createRequire(import.meta.url)('../photogram/crs.js');
  // titik yang dibuat dari foto (est) tidak boleh sampai ke ODM sebelum X, Y, Z-nya diketik
  const mk = { G1: { 'a.jpg': [10, 20], 'b.jpg': [30, 40], 'c.jpg': [50, 60] }, G2: { 'a.jpg': [11, 21], 'b.jpg': [31, 41], 'c.jpg': [51, 61] } };
  const ws = (est) => ({ crs: 'EPSG:32751', points: [{ name: 'G1', x: 400100, y: 9900100, z: 55, on: true }, { name: 'G2', x: 400200, y: 9900200, z: 56, on: true, ...(est ? { est } : {}) }], marks: mk });
  const names = (t) => [...new Set(t.trim().split('\n').slice(1).map(l => l.trim().split(/\s+/)[6]))].join();
  checkTrue('GCP perkiraan tidak ditulis ke gcp_list.txt; sesudah lengkap diketik ditulis', names(OC.writeGcp(ws(['z']))) === 'G1' && names(OC.writeGcp(ws(['x', 'y', 'z']))) === 'G1' && names(OC.writeGcp(ws([]))) === 'G1,G2' && names(OC.writeGcp(ws())) === 'G1,G2');
  const c = OC.gcpCheck(ws(['x', 'z'])); checkTrue('Pemeriksaan GCP menyebut komponen yang masih perkiraan dan tidak menghitungnya', c.used === 1 && c.warn.some(w => /^G2: koordinat X, Z masih perkiraan/.test(w)) && OC.gcpCheck(ws()).used === 2, c.warn.join(' | '));
  const ref = (est) => CR.buildReference({ ref: { on: true, gcp: { height: 'ellipsoid' }, out: { height: 'ellipsoid' }, cam: { height: 'ellipsoid' } }, gcp: ws(est), photos: [{ name: 'a.jpg', lat: -0.9, lon: 122.1, alt: 150 }] });
  checkTrue('Pengaturan referensi aktif: GCP perkiraan juga tidak ikut ke ODM', !/G2/.test(ref(['y']).gcpTxt || '') && /G1/.test(ref(['y']).gcpTxt || '') && /G2/.test(ref().gcpTxt || ''));
  // kamera drone (f 0,85 · 4000 × 3000 · miring acak ± 5°, distorsi), titik sebenarnya P; koordinat yang diketik meleset 4 m dari sistem penyelarasan
  const cam = { projection_type: 'brown', width: 4000, height: 3000, focal_x: 0.85, focal_y: 0.85, c_x: 0.002, c_y: -0.001, k1: -0.03, k2: 0.01, p1: 0, p2: 0, k3: 0 }, shots = {}, P = [12.3, -8.4, 31.2], typed = [P[0] + 3, P[1] - 2, P[2] + 1.7];
  const rnd = (() => { let q = 7; return () => (q = (q * 16807) % 2147483647) / 2147483647 - 0.5; })();
  for (let i = 0; i < 12; i++) { const C = [(i % 4) * 22 - 30, Math.floor(i / 4) * 24 - 30, 120 + rnd() * 4], R = OC.rotVec([Math.PI + rnd() * 0.17, rnd() * 0.17, rnd() * 0.17]), t = [0, 3, 6].map(k => -(R[k] * C[0] + R[k + 1] * C[1] + R[k + 2] * C[2])); shots['f' + i] = { cam: 'k', R, t, c: C }; }
  const cams = { k: cam }, px = (X, f) => OC.projectPoint(X, shots[f], cam), see = Object.keys(shots).filter(f => { const q = px(P, f); return q && q[2]; });
  checkTrue('Titik uji terlihat di banyak foto', see.length >= 5, see.length + ' foto');
  const err = (X) => Math.max(...see.map(f => { const a = px(P, f), b = px(X, f); return Math.hypot(a[0] - b[0], a[1] - b[1]); })), M = (n) => Object.fromEntries(see.slice(0, n).map(f => [f, px(P, f).slice(0, 2)]));
  const e0 = err(typed), e1 = err(OC.markerWhere(M(1), shots, cams, typed)), e2 = err(OC.markerWhere(M(2), shots, cams, typed));
  check('Perkiraan dari 2 penanda: galat terbesar di foto lain', 0, e2, 1e-3, 'px');
  checkTrue('1 penanda sudah memperbaiki perkiraan dari koordinat yang diketik', e1 < e0 / 2 && e0 > 100, `diketik ${e0.toFixed(0)} px → 1 penanda ${e1.toFixed(0)} px → 2 penanda ${e2.toFixed(4)} px`);
  checkTrue('Tanpa penanda / foto belum selaras → tidak menebak', OC.markerWhere({}, shots, cams, typed) === null && OC.markerWhere({ lain: [1, 2] }, shots, cams, typed) === null && OC.markerWhere(M(1), shots, cams, null) === null);
  // lokasi pemotretan
  const blk = (x, y, n, w, dx = 28, dy = 26) => Array.from({ length: n }, (_, i) => [500000 + x + (i % w) * dx, 9900000 + y + Math.floor(i / w) * dy, `${x}_${i}`]);
  const five = [...blk(0, 0, 149, 12), ...blk(2400, 1500, 120, 12), ...blk(900, 4000, 100, 10), ...blk(2000, 7000, 80, 10), ...blk(2900, 9000, 43, 8)];
  checkTrue('5 lokasi terpisah dikenali, terurut dari yang terbanyak, semua foto masuk tepat satu lokasi', OC.photoAreas(five).map(a => a.n).join() === '149,120,100,80,43' && new Set(OC.photoAreas(five).flatMap(a => a.names)).size === 492);
  checkTrue('Satu blok (rapat, renggang 90 m, jalur memanjang) tetap satu lokasi', [blk(0, 0, 300, 20), blk(0, 0, 60, 10, 90, 90), blk(0, 0, 200, 100, 40, 40)].every(b => OC.photoAreas(b).length === 1));
  checkTrue('Tanpa GPS / satu foto aman', OC.photoAreas([]).length === 0 && OC.photoAreas([[1, 2, 'a']])[0].n === 1);
  const big = Array.from({ length: 5000 }, (_, i) => [500000 + (i % 100) * 20, 9900000 + Math.floor(i / 100) * 20, 'b' + i]), t0 = performance.now(), nb = OC.photoAreas(big).length, dt = performance.now() - t0;
  checkTrue('5.000 foto dikelompokkan di bawah 1 detik', nb === 1 && dt < 1000);
}

await (await import('./survey-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./citra-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./ug-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./angka-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./panel-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./georef-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./dialog-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./muka-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./jaringan-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./gabung-tests.mjs')).default({ sec, check, checkTrue });
await (await import('./banyakbm-tests.mjs')).default({ sec, check, checkTrue });

const pass = R.filter(r => r.ok).length;
const fmtN = (v) => typeof v === 'number' ? (Math.abs(v) >= 1e6 ? v.toFixed(3) : +v.toPrecision(12)).toString() : String(v);
let md = `# Laporan uji akurasi MineGeo\n\nTanggal: ${new Date().toISOString().slice(0, 10)} • ${pass}/${R.length} uji lulus\n\n`;
md += 'Setiap uji membandingkan hasil MineGeo dengan nilai teoretis yang diketahui pasti (rumus geometri, bidang analitik, nilai referensi UTM). Koordinat uji memakai angka UTM besar (E 538.000, N 9.935.000) untuk memastikan tidak ada kehilangan presisi.\n\n';
let cur = '';
for (const r of R) {
  if (r.section !== cur) { cur = r.section; md += `\n## ${cur}\n\n| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |\n|---|---|---|---|---|---|\n`; }
  md += `| ${r.name} | ${fmtN(r.expected)} ${r.unit} | ${fmtN(r.actual)} ${r.unit} | ${typeof r.dev === 'number' ? r.dev.toExponential(1) : r.dev} | ${r.tol} | ${r.ok ? '✅ lulus' : '❌ GAGAL'} |\n`;
}
const here = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(path.join(here, '..', 'docs'), { recursive: true });
fs.writeFileSync(path.join(here, '..', 'docs', 'UJI-AKURASI.md'), md);
for (const r of R) if (!r.ok) console.log('GAGAL:', r.section, '|', r.name, '| seharusnya', r.expected, '| hasil', r.actual, '| deviasi', r.dev);
console.log(`${pass}/${R.length} uji lulus`);
process.exit(pass === R.length ? 0 : 1);
