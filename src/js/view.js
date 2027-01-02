// MineGeo - jendela grafis tunggal (plan & 3D digabung), kamera ORTOGRAFIK tanpa distorsi
import * as THREE from 'three';
import { S, extent, isSel, selItems, imageDraw } from './state.js';
import { i18nCanvas, NUM, PLAIN } from './i18n.js';
import { effStyle, DASH } from './styles.js';
import { rampColor, bboxOf, TinIndex } from './geom.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { dtmStyle, paletteColor, slopeDeg, faceColor, hexToRgb } from './dtmstyle.js';
import { getCanvas, uvOf, footprint, tileCover, tilesTick, pixelOf } from './imagery.js';
import { TriBins } from './imgtiles.js';
const fmtN = (v) => (+v.toFixed(3)).toLocaleString(NUM, PLAIN);
const pct = (deg) => Math.round(Math.tan(deg * Math.PI / 180) * 100) + '%';

const D2R = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const texCache = {};
function markerTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round';
  switch (kind) {
    case 'circle': g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.lineWidth = 8; g.stroke(); break;
    case 'circledot': g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.lineWidth = 7; g.stroke(); g.beginPath(); g.arc(32, 32, 7, 0, Math.PI * 2); g.fill(); break;
    case 'cross': g.lineWidth = 7; g.lineCap = 'butt'; g.beginPath(); g.moveTo(32, 2); g.lineTo(32, 62); g.moveTo(2, 32); g.lineTo(62, 32); g.stroke(); break;
    case 'x': g.beginPath(); g.moveTo(10, 10); g.lineTo(54, 54); g.moveTo(54, 10); g.lineTo(10, 54); g.stroke(); break;
    case 'triangle': g.beginPath(); g.moveTo(32, 6); g.lineTo(58, 54); g.lineTo(6, 54); g.closePath(); g.fill(); break;
    case 'dot': g.beginPath(); g.arc(32, 32, 20, 0, Math.PI * 2); g.fill(); break;
    default: g.fillRect(8, 8, 48, 48);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (texCache[kind] = t);
}
const tinCache = new WeakMap();
import { worldOfPixel as worldOfPixelSafe } from './imagery.js';
export function tinIndexOf(d) { let t = tinCache.get(d); if (!t) { t = new TinIndex(d); tinCache.set(d, t); } return t; }

export class GView {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.domElement.className = 'gl';
    host.appendChild(this.renderer.domElement);
    this.ov = document.createElement('canvas'); this.ov.className = 'ov'; this.ov.tabIndex = 0;
    host.appendChild(this.ov);
    this.ctx = i18nCanvas(this.ov.getContext('2d'));   // teks alat di kanvas ikut bahasa tampilan
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1e6);
    // pencahayaan ala Surpac: cahaya utama mengikuti arah pandang (kiri-atas penonton) + cahaya ambien rendah
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.24));
    this.sun = new THREE.DirectionalLight(0xffffff, 2.0); this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0xffffff, 0.25); this.scene.add(this.fill); this.scene.add(this.fill.target);
    this.data = new THREE.Group(); this.scene.add(this.data);
    this.dtmG = new THREE.Group(); this.strG = new THREE.Group(); this.imgG = new THREE.Group(); this.data.add(this.imgG, this.dtmG, this.strG);
    this.imgTex = new Map(); this.tileM = new Map(); this.tileT = new Map(); this.tileSig = new Map(); this.triB = new WeakMap(); this._viewSig = ''; this._settleT = 0; this.onSettled = null;
    this.frameId = 0; this.needsRebuild = false; this.needsStrings = false;
    this.O = null; this.C = [0, 0, 0]; this.az = 0; this.el = 90; this.upp = 1; this.pivot = null;
    this.dashMats = []; this.dtmMeshes = []; this.fatMats = []; this.legends = [];
    this.overlays = []; this.handlers = {};
    this.colors = {};
    this.computeBasis();
    this._raf = 0;
    new ResizeObserver(() => this.resize()).observe(host);
    this.bindNav();
    this.resize();
  }

  // ---------------- koordinat ----------------
  get ex() { return S.settings.zExag || 1; }
  toLocal(p) { const O = this.O || [0, 0, 0]; return [p[0] - O[0], p[1] - O[1], ((+p[2] || 0) - O[2]) * this.ex]; }
  toWorld(l) { const O = this.O || [0, 0, 0]; return [l[0] + O[0], l[1] + O[1], l[2] / this.ex + O[2]]; }
  computeBasis() {
    const a = this.az * D2R, e = this.el * D2R;
    this.f = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)];
    this.u = [Math.sin(a) * Math.sin(e), Math.cos(a) * Math.sin(e), Math.cos(e)];
    const f = this.f, u = this.u;
    this.r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  }
  projL(l) {
    const d = [l[0] - this.C[0], l[1] - this.C[1], l[2] - this.C[2]];
    return [this.W / 2 + dot(d, this.r) / this.upp, this.H / 2 - dot(d, this.u) / this.upp, dot(d, this.f)];
  }
  project(p) { return this.projL(this.toLocal(p)); }
  // titik di bidang layar (kedalaman = pusat) untuk posisi layar
  screenL(sx, sy) {
    const a = (sx - this.W / 2) * this.upp, b = (this.H / 2 - sy) * this.upp;
    return [this.C[0] + this.r[0] * a + this.u[0] * b, this.C[1] + this.r[1] * a + this.u[1] * b, this.C[2] + this.r[2] * a + this.u[2] * b];
  }
  // titik dunia pada bidang horizontal Z (atau bidang tampilan bila pandangan hampir datar)
  planePoint(sx, sy, zWorld) {
    const o = this.screenL(sx, sy);
    const zl = ((+zWorld || 0) - (this.O ? this.O[2] : 0)) * this.ex;
    if (Math.abs(this.f[2]) > 0.2) {
      const t = (zl - o[2]) / this.f[2];
      return this.toWorld([o[0] + this.f[0] * t, o[1] + this.f[1] * t, zl]);
    }
    return this.toWorld(o);
  }
  isPlan() { return this.el > 89.5; }
  // titik pada permukaan DTM di bawah kursor
  surfaceAt(sx, sy) {
    const dtms = S.project.dtms.filter(d => d.visible);
    if (!dtms.length) return null;
    if (this.el > 85) {
      const w = this.planePoint(sx, sy, 0);
      let best = null;
      for (const d of dtms) { const z = tinIndexOf(d).zAt(w[0], w[1]); if (z != null && (best == null || z > best)) best = z; }
      if (best == null) return null;
      // koreksi kecil untuk pandangan sedikit miring
      return this.el > 89.5 ? [w[0], w[1], best] : this.planePoint(sx, sy, best);
    }
    if (!this.dtmMeshes.length) return null;
    const o = this.screenL(sx, sy); const D = this.depthD || 1e5;
    const rc = new THREE.Raycaster(new THREE.Vector3(o[0] - this.f[0] * D, o[1] - this.f[1] * D, o[2] - this.f[2] * D), new THREE.Vector3(...this.f), 0, D * 2);
    const hit = rc.intersectObjects(this.dtmMeshes, false)[0];
    return hit ? this.toWorld([hit.point.x, hit.point.y, hit.point.z]) : null;
  }

  // segitiga DTM di bawah kursor -> { dtm, t }
  pickTriangle(sx, sy) {
    if (!this.dtmMeshes.length) return null;
    const o = this.screenL(sx, sy); const D = this.depthD || 1e5;
    const rc = new THREE.Raycaster(new THREE.Vector3(o[0] - this.f[0] * D, o[1] - this.f[1] * D, o[2] - this.f[2] * D), new THREE.Vector3(...this.f), 0, D * 2);
    const vis = this.dtmMeshes.filter(m => m.visible);
    const hit = rc.intersectObjects(vis, false)[0];
    if (!hit) return null;
    return { dtm: hit.object.userData.dtm, t: hit.faceIndex };
  }

  // ---------------- kamera ----------------
  resize() {
    const r = this.host.getBoundingClientRect();
    this.W = Math.max(2, r.width); this.H = Math.max(2, r.height);
    this.renderer.setSize(this.W, this.H);
    const dpr = window.devicePixelRatio || 1; this.dpr = dpr;
    this.ov.width = Math.round(this.W * dpr); this.ov.height = Math.round(this.H * dpr);
    this.ov.style.width = this.W + 'px'; this.ov.style.height = this.H + 'px';
    this.render();
  }
  updateCamera() {
    const ext = extent(true);
    const size = ext ? Math.max(ext[2] - ext[0], ext[3] - ext[1], (ext[5] - ext[4]) * this.ex, 10) : 1000;
    const D = this.depthD = Math.max(500, size * 3);
    const c = this.camera;
    c.left = -this.W / 2 * this.upp; c.right = this.W / 2 * this.upp; c.top = this.H / 2 * this.upp; c.bottom = -this.H / 2 * this.upp;
    c.near = 0; c.far = D * 2;
    c.position.set(this.C[0] - this.f[0] * D, this.C[1] - this.f[1] * D, this.C[2] - this.f[2] * D);
    c.up.set(...this.u);
    c.lookAt(this.C[0], this.C[1], this.C[2]);
    c.updateProjectionMatrix();
    // arah cahaya relatif terhadap pandangan: dari depan, sedikit atas-kiri layar
    const f = this.f, u = this.u, r = this.r;
    const L = [-f[0] * 0.45 + u[0] * 0.6 - r[0] * 1.0, -f[1] * 0.45 + u[1] * 0.6 - r[1] * 1.0, -f[2] * 0.45 + u[2] * 0.6 - r[2] * 1.0];
    this.sun.position.set(this.C[0] + L[0] * D, this.C[1] + L[1] * D, this.C[2] + L[2] * D); this.sun.target.position.set(...this.C);
    const F = [-f[0] - u[0] * 0.3 + r[0] * 0.8, -f[1] - u[1] * 0.3 + r[1] * 0.8, -f[2] - u[2] * 0.3 + r[2] * 0.8];
    this.fill.position.set(this.C[0] + F[0] * D, this.C[1] + F[1] * D, this.C[2] + F[2] * D); this.fill.target.position.set(...this.C);
  }
  // luasan citra (dipakai bila proyek belum berisi data, mis. hanya orthophoto / satelit)
  imagesExtent(onlyVisible = true) {
    let b = null;
    for (const img of S.images) {
      if (onlyVisible && img.visible === false) continue;
      for (const p of footprint(img)) { if (!b) b = [p[0], p[1], p[0], p[1], img.z ?? 0, img.z ?? 0]; else { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } }
    }
    return b && isFinite(b[0]) ? b : null;
  }
  ensureOrigin() {
    if (this.O) return;
    const b = extent(false) || this.imagesExtent(false);
    // proyek kosong: titik asal di (0,0,Z default) agar langsung siap menggambar (tanpa harus impor data)
    if (!b) { this.O = [0, 0, Math.floor(+S.settings.defaultZ || 0)]; this.needsRebuild = true; return; }
    this.O = [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2), Math.floor(b[4])];
    this.needsRebuild = true;
  }
  resetOrigin() { this.O = null; this.ensureOrigin(); }
  // Titik asal lokal (O) dipakai agar koordinat GPU (float32) kecil. Bila data baru jauh dari O (mis. data
  // proyek lama dihapus lalu data di lokasi lain dimuat), presisi float32 turun dan garis GPU bisa tampak
  // bergeser terhadap overlay / titik klik. Geser O ke tengah data tanpa mengubah tampilan.
  rebaseOrigin(limit = 20000) {
    if (!this.O) return false;
    // proyek yang hanya berisi citra: luas citra (dulu O tertinggal di 0,0 → citra tergambar bergeser s.d. ±0,5 m pada Northing jutaan)
    const b = extent(false) || this.imagesExtent(false); if (!b) return false;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    if (Math.abs(cx - this.O[0]) < limit && Math.abs(cy - this.O[1]) < limit && b[2] - this.O[0] < 4 * limit && this.O[0] - b[0] < 4 * limit && b[3] - this.O[1] < 4 * limit && this.O[1] - b[1] < 4 * limit) return false;
    const wC = this.toWorld(this.C);
    this.O = [Math.round(cx), Math.round(cy), Math.floor(b[4])];
    this.C = this.toLocal(wC);
    this.needsRebuild = true; this.render();
    return true;
  }
  fit(b) {
    this.ensureOrigin(); this.rebaseOrigin();
    b = b || extent(true) || this.imagesExtent();
    if (!b) { const z = +S.settings.defaultZ || 0; b = [-100, -60, 100, 60, z, z]; }   // tampilan awal ±100 m di sekitar (0,0)
    const corners = [];
    for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [b[4], b[5]]) corners.push(this.toLocal([x, y, z]));
    const cl = this.toLocal([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[4] + b[5]) / 2]);
    let w = 0, h = 0;
    for (const p of corners) { const d = [p[0] - cl[0], p[1] - cl[1], p[2] - cl[2]]; w = Math.max(w, Math.abs(dot(d, this.r))); h = Math.max(h, Math.abs(dot(d, this.u))); }
    this.C = cl;
    this.upp = Math.max((2 * w) / this.W, (2 * h) / this.H, 1e-3) * 1.12;
    this.render();
  }
  zoomAt(sx, sy, factor) {
    const q = this.screenL(sx, sy);
    this.upp = Math.min(1e5, Math.max(1e-4, this.upp / factor));
    const a = (sx - this.W / 2) * this.upp, b = (this.H / 2 - sy) * this.upp;
    this.C = [q[0] - this.r[0] * a - this.u[0] * b, q[1] - this.r[1] * a - this.u[1] * b, q[2] - this.r[2] * a - this.u[2] * b];
    this.render();
  }
  pan(dx, dy) {
    const k = this.upp;
    for (let i = 0; i < 3; i++) this.C[i] += -this.r[i] * dx * k + this.u[i] * dy * k;
    this.render();
  }
  setAngles(az, el) {
    this.az = ((az % 360) + 360) % 360; this.el = Math.max(-90, Math.min(90, el));
    this.computeBasis();
    this.render();
  }
  // pusat rotasi = titik data di tengah layar (geser kedalaman C sepanjang arah pandang; tampilan tidak berubah)
  recenterDepth() {
    if (!this.O) return;
    const hit = this.surfaceAt(this.W / 2, this.H / 2);
    let target = null;
    if (hit) target = this.toLocal(hit);
    else {
      // titik terdekat dari data string/titik ke sumbu tengah layar
      let best = null, bd = 40;
      for (const ly of S.project.layers) { if (!ly.visible) continue; for (const it of ly.items) if (!it.hidden) for (const p of it.pts) {
        const s = this.project(p); const d = Math.hypot(s[0] - this.W / 2, s[1] - this.H / 2); if (d < bd) { bd = d; best = p; } } }
      if (best) target = this.toLocal(best);
      else {
        // tidak ada data tepat di tengah: pakai kedalaman rata-rata data yang TERLIHAT di layar (bukan seluruh
        // extent), sehingga pusat putar berada di tengah data yang sedang dilihat pada tampilan apa pun (plan,
        // tampak samping, isometrik). Posisi di layar tidak berubah — hanya kedalaman pusat.
        let sx = 0, sy = 0, sz = 0, n = 0, step = 1, cnt = 0;
        for (const ly of S.project.layers) if (ly.visible) for (const it of ly.items) if (!it.hidden) cnt += it.pts.length;
        step = Math.max(1, Math.floor(cnt / 20000));
        let k = 0;
        for (const ly of S.project.layers) { if (!ly.visible) continue; for (const it of ly.items) { if (it.hidden) continue; for (const p of it.pts) { if ((k++ % step) !== 0) continue; const s = this.project(p); if (s[0] < 0 || s[1] < 0 || s[0] > this.W || s[1] > this.H) continue; const l = this.toLocal(p); sx += l[0]; sy += l[1]; sz += l[2]; n++; } } }
        if (n) target = [sx / n, sy / n, sz / n];
        else { const ext = extent(true); if (ext) target = this.toLocal([(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2, (ext[4] + ext[5]) / 2]); }
      }
    }
    if (!target) return;
    const d = dot([target[0] - this.C[0], target[1] - this.C[1], target[2] - this.C[2]], this.f);
    this.C = [this.C[0] + this.f[0] * d, this.C[1] + this.f[1] * d, this.C[2] + this.f[2] * d];
  }
  planeHit(zl) {
    if (Math.abs(this.f[2]) < 0.05) return null;
    const t = (zl - this.C[2]) / this.f[2];
    return [this.C[0] + this.f[0] * t, this.C[1] + this.f[1] * t, zl];
  }
  rotate(dx, dy) { this.setAngles(this.az + dx * 0.35, this.el + dy * 0.35); }
  setView(name) {
    const v = { plan: [0, 90], n: [0, 0], s: [180, 0], e: [90, 0], w: [270, 0], iso: [35, 35], isoNE: [215, 35] }[name];
    if (!v) return;
    this.recenterDepth();
    this.az = v[0]; this.el = v[1]; this.computeBasis();
    this.render();
  }
  viewSection(A, B, zMid) {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    this.az = ((Math.atan2(-dy, dx) / D2R) % 360 + 360) % 360; this.el = 0; this.computeBasis();
    this.C = this.toLocal([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, zMid]);
    const L = Math.hypot(dx, dy);
    this.upp = Math.max(L / (this.W * 0.85), 1e-3);
    this.render();
  }
  setPivot() { /* fitur pin dihapus: rotasi selalu di tengah layar */ }
  // irisan (slab) penampang: hanya tampilkan data dalam ±w meter dari garis A-B
  setSlab(A, B, w) {
    if (!A) { this.slab = null; this.renderer.clippingPlanes = []; this.render(); return; }
    this.ensureOrigin();
    const a = this.toLocal([A[0], A[1], 0]), b = this.toLocal([B[0], B[1], 0]);
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L; const c = nx * a[0] + ny * a[1];
    this.slab = { A, B, w };
    this.renderer.clippingPlanes = [
      new THREE.Plane(new THREE.Vector3(nx, ny, 0), -(c - w)),
      new THREE.Plane(new THREE.Vector3(-nx, -ny, 0), (c + w))
    ];
    this.render();
  }
  inSlab(p) {
    if (!this.slab) return true;
    const { A, B, w } = this.slab; const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
    return Math.abs(((p[0] - A[0]) * -dy + (p[1] - A[1]) * dx) / L) <= w;
  }

  // ---------------- navigasi mouse ----------------
  bindNav() {
    const ov = this.ov;
    let nav = null; let lastMid = 0;
    ov.addEventListener('contextmenu', e => e.preventDefault());
    ov.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
    ov.addEventListener('pointerdown', e => {
      ov.focus();
      ov.setPointerCapture(e.pointerId);
      const sx = e.offsetX, sy = e.offsetY;
      if (e.button === 1) {
        e.preventDefault();
        const now = performance.now();
        if (now - lastMid < 350) { lastMid = 0; this.fit(); return; }   // klik ganda tombol tengah = zoom semua (seperti CAD)
        lastMid = now;
        const rot = e.shiftKey || e.ctrlKey; if (rot) this.recenterDepth();
        nav = { kind: rot ? 'rot' : 'pan', x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button === 2) { if (S.tool !== 'orbit') this.recenterDepth(); nav = { kind: S.tool === 'orbit' ? 'zoom' : 'rot', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, sx, sy, moved: false, right: true }; return; }
      if (e.button === 0 && S.tool === 'orbit') { this.recenterDepth(); nav = { kind: 'rot', x: e.clientX, y: e.clientY }; return; }
      // dialog parameter terbuka & alat aktif bisa mengubah data → seret kiri = geser tampilan saja
      if (e.button === 0 && document.body.classList.contains('dlg-open') && !['select', 'pan', 'identify', 'measure'].includes(S.tool)) { nav = { kind: 'pan', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 0) this.handlers.down?.(e, sx, sy);
    });
    // navigasi tetap jalan walau kursor melewati dialog / panel melayang selama tombol ditahan
    const navMove = (e) => {
      const dx = e.clientX - nav.x, dy = e.clientY - nav.y;
      if (nav.right && !nav.moved && Math.abs(e.clientX - nav.x0) + Math.abs(e.clientY - nav.y0) < 4) return;
      if (nav.right) nav.moved = true;
      nav.x = e.clientX; nav.y = e.clientY;
      if (nav.kind === 'pan') this.pan(dx, dy);
      else if (nav.kind === 'rot') this.rotate(dx, dy);
      else if (nav.kind === 'zoom') this.zoomAt(this.W / 2, this.H / 2, Math.pow(1.01, -dy));
      this.handlers.navmove?.();
    };
    window.addEventListener('pointermove', e => { if (nav && e.target !== ov) navMove(e); }, true);
    window.addEventListener('pointerup', e => { if (nav && e.target !== ov) nav = null; }, true);
    ov.addEventListener('pointermove', e => {
      const sx = e.offsetX, sy = e.offsetY;
      if (nav) {
        const dx = e.clientX - nav.x, dy = e.clientY - nav.y;
        if (nav.right && !nav.moved && Math.abs(e.clientX - nav.x0) + Math.abs(e.clientY - nav.y0) < 4) return;
        if (nav.right) nav.moved = true;
        nav.x = e.clientX; nav.y = e.clientY;
        if (nav.kind === 'pan') this.pan(dx, dy);
        else if (nav.kind === 'rot') this.rotate(dx, dy);
        else if (nav.kind === 'zoom') this.zoomAt(this.W / 2, this.H / 2, Math.pow(1.01, -dy));
        this.handlers.navmove?.();
        return;
      }
      this.handlers.move?.(e, sx, sy);
    });
    ov.addEventListener('pointerup', e => {
      if (nav) {
        const n = nav; nav = null;
        if (n.right && !n.moved) this.handlers.right?.(e, e.offsetX, e.offsetY);
        return;
      }
      if (e.button === 0) this.handlers.up?.(e, e.offsetX, e.offsetY);
    });
    ov.addEventListener('dblclick', e => { if (e.button === 0) this.handlers.dbl?.(e, e.offsetX, e.offsetY); });
    ov.addEventListener('pointerleave', () => this.handlers.leave?.());
  }

  // ---------------- membangun geometri ----------------
  clearGroup(g) {
    g.traverse(o => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
    g.clear();
  }
  rebuild() {
    this.ensureOrigin();
    this.needsRebuild = false;
    this.clearGroup(this.dtmG); this.dtmMeshes = []; this.legends = [];
    if (!this.O) { this.clearGroup(this.strG); this.render(); return; }
    for (const d of S.project.dtms) {
      if (!d.visible) continue;
      const ds = dtmStyle(d);
      const bb = bboxOf(d.pts);
      const n = d.pts.length;
      const pos = new Float32Array(n * 3);
      d.pts.forEach((p, i) => { const q = this.toLocal(p); pos[i * 3] = q[0]; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2]; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(d.tris, 1) : new THREE.Uint16BufferAttribute(d.tris, 1));
      g.computeVertexNormals();
      const op = Math.max(0.05, Math.min(1, ds.opacity ?? 1));
      const matOpts = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, transparent: op < 1, opacity: op, depthWrite: op >= 1 };
      let geom = g, mat;
      const M = ds.shade ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
      const flat = ds.shade && ds.flat !== false;
      if (ds.color === 'elev' || ds.color === 'band') {
        let z0 = bb[4], z1 = bb[5]; if (z1 - z0 < 1e-6) z1 = z0 + 1;
        let tex, legend;
        if (ds.color === 'band') {
          const iv = ds.interval > 0 ? ds.interval : niceStep((z1 - z0) / 12);
          z0 = Math.floor(z0 / iv) * iv; let nb = Math.max(1, Math.ceil((z1 - z0) / iv - 1e-9)); if (nb > 256) nb = 256;
          z1 = z0 + nb * iv;
          const data = new Uint8Array(nb * 4);
          const items = [];
          for (let k = 0; k < nb; k++) { const c = paletteColor(ds.palette, nb === 1 ? 0.5 : k / (nb - 1)); data.set([c[0], c[1], c[2], 255], k * 4); items.push({ c: `rgb(${c[0]},${c[1]},${c[2]})`, label: `${fmtN(z0 + k * iv)} – ${fmtN(z0 + (k + 1) * iv)}` }); }
          tex = new THREE.DataTexture(data, nb, 1, THREE.RGBAFormat); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
          legend = { name: d.name, kind: 'band', items: items.reverse(), unit: 'Elevasi (m)' };
        } else {
          const N = 256, data = new Uint8Array(N * 4);
          for (let k = 0; k < N; k++) { const c = paletteColor(ds.palette, k / (N - 1)); data.set([c[0], c[1], c[2], 255], k * 4); }
          tex = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
          legend = { name: d.name, kind: 'grad', palette: ds.palette, min: z0, max: z1, unit: 'Elevasi (m)' };
        }
        tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.needsUpdate = true;
        const uv = new Float32Array(n * 2);
        d.pts.forEach((p, i) => { uv[i * 2] = Math.max(0.0005, Math.min(0.9995, (p[2] - z0) / (z1 - z0))); uv[i * 2 + 1] = 0.5; });
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        if (flat) { geom = g.toNonIndexed(); geom.computeVertexNormals(); }
        mat = new M({ ...matOpts, map: tex });
        this.legends.push(legend);
      } else if (ds.color === 'slope') {
        geom = g.toNonIndexed(); geom.computeVertexNormals();
        const cls = (ds.slopeClasses && ds.slopeClasses.length ? ds.slopeClasses : [5, 10, 15, 20, 30, 45, 60]).slice().sort((a, b) => a - b);
        const nc = cls.length + 1;
        const cols = Array.from({ length: nc }, (_, k) => paletteColor(ds.slopePalette || 'slope', nc === 1 ? 0 : k / (nc - 1)));
        const col = new Float32Array(geom.attributes.position.count * 3);
        for (let t = 0; t < d.tris.length; t += 3) {
          const A = d.pts[d.tris[t]], B = d.pts[d.tris[t + 1]], C = d.pts[d.tris[t + 2]];
          const sd = slopeDeg(A, B, C);
          let k = cls.findIndex(v => sd < v); if (k < 0) k = cls.length;
          const c = cols[k];
          for (let j = 0; j < 3; j++) col.set([c[0] / 255, c[1] / 255, c[2] / 255], (t + j) * 3);
        }
        const cAttr = new THREE.BufferAttribute(col, 3); geom.setAttribute('color', cAttr);
        mat = new M({ ...matOpts, vertexColors: true });
        // warna vertex di Three dianggap linear: konversi dari sRGB
        for (let i = 0; i < col.length; i += 3) { const c = new THREE.Color().setRGB(col[i], col[i + 1], col[i + 2], THREE.SRGBColorSpace); col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
        const items = []; for (let k = 0; k < nc; k++) { const c = cols[k]; items.push({ c: `rgb(${c[0]},${c[1]},${c[2]})`, label: k === 0 ? `< ${cls[0]}°  (${pct(cls[0])})` : k === cls.length ? `≥ ${cls[k - 1]}°  (${pct(cls[k - 1])})` : `${cls[k - 1]}° – ${cls[k]}°  (${pct(cls[k - 1])}–${pct(cls[k])})` }); }
        this.legends.push({ name: d.name, kind: 'band', items: items.reverse(), unit: 'Kemiringan' });
      } else if (ds.color === 'faces') {
        // per sisi: atas / samping / bawah beda nada (solid terlihat padat & jelas bentuknya)
        geom = g.toNonIndexed(); geom.computeVertexNormals();
        const base = hexToRgb(ds.single || '#f59e0b'), col = new Float32Array(geom.attributes.position.count * 3), tc = new THREE.Color();
        for (let t = 0; t < d.tris.length; t += 3) {
          const c = faceColor(base, d.pts[d.tris[t]], d.pts[d.tris[t + 1]], d.pts[d.tris[t + 2]]);
          tc.setRGB(Math.min(255, c[0]) / 255, Math.min(255, c[1]) / 255, Math.min(255, c[2]) / 255, THREE.SRGBColorSpace);
          for (let j = 0; j < 3; j++) col.set([tc.r, tc.g, tc.b], (t + j) * 3);
        }
        geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
        mat = new M({ ...matOpts, vertexColors: true });
      } else {
        if (flat) { geom = g.toNonIndexed(); geom.computeVertexNormals(); }
        mat = new M({ ...matOpts, color: new THREE.Color(ds.single || '#8fa3b8') });
      }
      const mesh = new THREE.Mesh(geom, mat);
      mesh.visible = ds.faces !== false;
      mesh.userData.dtm = d;
      this.dtmG.add(mesh); this.dtmMeshes.push(mesh);
      if (ds.outline && ds.faces !== false) {
        // garis tepi bentuk (sudut antar segitiga > 25°): batas atas / samping / bawah solid tegas terlihat
        const og = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: ds.outlineColor || '#0b1220', transparent: true, opacity: op < 1 ? 0.55 : 0.85, depthWrite: false }));
        og.renderOrder = 0.5; this.dtmG.add(og);
      }
      if (ds.edges) {
        const eo = Math.max(0.05, Math.min(1, ds.edgeOpacity ?? 0.6));
        this.dtmG.add(new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: ds.edgeColor || '#0b1220', transparent: eo < 1, opacity: eo })));
      }
    }
    this.buildImages();
    this.buildStrings();
  }
  // citra: bidang datar (pada Z) atau drape mengikuti DTM
  buildImages() {
    this.clearGroup(this.imgG);
    for (const [id, t] of this.imgTex) if (!S.images.some(i => i.id === id)) { t.dispose(); this.imgTex.delete(id); }
    this.tileM.clear(); this.tileSig.clear();      // petak dipasang lagi dari memori pada gambar berikutnya (tidak dibaca ulang)
    const ext = extent(true);
    for (const img of S.images) {
      if (!img.visible) continue;
      const cv = getCanvas(img.id); if (!cv) continue;
      let tex = this.imgTex.get(img.id);
      if (!tex || tex.image !== cv) { tex?.dispose(); tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; this.imgTex.set(img.id, tex); }
      const op = Math.max(0.05, Math.min(1, img.opacity ?? 1));
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: op, alphaTest: 0.02, side: THREE.DoubleSide, depthWrite: op >= 1, polygonOffset: true, polygonOffsetFactor: img.mode === 'drape' ? -2 : 2, polygonOffsetUnits: img.mode === 'drape' ? -4 : 4 });
      let geo;
      const dtm = img.mode === 'drape' ? S.project.dtms.find(d => d.id === img.dtmId && d.visible) : null;
      if (dtm) {
        const n = dtm.pts.length, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
        dtm.pts.forEach((p, i) => { const q = this.toLocal(p); pos.set(q, i * 3); const t = uvOf(img, p[0], p[1]); uv[i * 2] = t[0]; uv[i * 2 + 1] = t[1]; });
        geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(dtm.tris, 1) : new THREE.Uint16BufferAttribute(dtm.tris, 1));
      } else {
        // grid pada footprint citra (grid rapat agar proyeksi satelit tetap akurat)
        const fp = footprint(img); const N = img.kind === 'xyz' ? 48 : 1;
        const z = img.z ?? (ext ? ext[4] : 0);
        const pos = [], uv = [], idx = [];
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
          const u = i / N, v = j / N;
          let x, y;
          if (img.kind === 'xyz') { const w = fp[0], col = u * img.w, row = v * img.h; [x, y] = worldOfPixelSafe(img, col, row); }
          else { const a = img.affine; x = a[0] + a[1] * u * img.w + a[2] * v * img.h; y = a[3] + a[4] * u * img.w + a[5] * v * img.h; }
          const q = this.toLocal([x, y, z]); pos.push(...q); const t = uvOf(img, x, y); uv.push(t[0], t[1]);
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
        geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      }
      const mesh = new THREE.Mesh(geo, mat); mesh.userData.imgId = img.id; mesh.userData.drape = !!dtm;   // urutan gambar: orderImages()
      this.imgG.add(mesh);
    }
  }
  // petak resolusi tinggi untuk area yang sedang dilihat (imagery.js tileCover): dipasang langsung dari memori tiap bingkai
  updateTiles() {
    tilesTick(); let ch = false; const live = new Set();
    for (const img of S.images) {
      const base = img.visible && getCanvas(img.id) ? this.imgG.children.find(m => m.userData.imgId === img.id && !m.userData.detailOf) : null; if (!base) { if (this.tileSig.delete(img.id)) ch = true; continue; }
      const R = tileCover(img, this), L = R ? R.list : [], sig = L.map(q => q.key).join(), hide = base.material.opacity < 1 && this.isPlan() && !!R && R.full; live.add(img.id);
      base.visible = !hide;      // tembus pandang: dasar tidak ikut terlihat di bawah petak yang sudah lengkap
      if (this.tileSig.get(img.id) === sig) continue; this.tileSig.set(img.id, sig); ch = true; const need = new Set(L.map(q => q.key));
      for (const [k, m] of this.tileM) if (m.userData.detailOf === img.id && m.visible && !need.has(k)) m.visible = false;
      for (const q of L) { let m = this.tileM.get(q.key); if (m) { this.tileM.delete(q.key); m.visible = true; } else { m = this.tileMesh(img, q); if (!m) continue; this.imgG.add(m); } this.tileM.set(q.key, m); }
    }
    if (!ch) return; for (const m of this.tileM.values()) if (!live.has(m.userData.detailOf)) m.visible = false;
    // yang tidak terlihat dilepas dari GPU bila sudah banyak (terlama dulu); datanya tetap di memori
    const used = new Set(); for (const m of this.tileM.values()) if (m.visible) used.add(m.userData.tkey); let n = this.tileM.size;
    for (const [k, m] of this.tileM) { if (m.visible || (n <= 400 && !m.userData.tile.gone)) continue; this.tileM.delete(k); this.imgG.remove(m); m.geometry.dispose(); m.material.dispose(); n--; }
    let g = this.tileT.size; for (const [k, t] of this.tileT) if (!used.has(k) && (g > 256 || t.userData.tile.gone)) { t.dispose(); this.tileT.delete(k); g--; for (const [q, m] of this.tileM) if (m.userData.tkey === k) { this.tileM.delete(q); this.imgG.remove(m); m.geometry.dispose(); m.material.dispose(); } }
  }
  tileMesh(img, { tkey, tile, t, c }) {
    let tex = this.tileT.get(tkey);
    if (tex) this.tileT.delete(tkey); else { tex = new THREE.DataTexture(tile.data, tile.w, tile.h, THREE.RGBAFormat, THREE.UnsignedByteType); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.userData = { tile }; tex.needsUpdate = true; }
    this.tileT.set(tkey, tex);
    const op = Math.max(0.05, Math.min(1, img.opacity ?? 1)), dtm = img.mode === 'drape' ? S.project.dtms.find(d => d.id === img.dtmId && d.visible) : null, [x0, y0, x1, y1] = c.r;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: op, alphaTest: 0.02, side: THREE.DoubleSide, depthWrite: op >= 1, polygonOffset: true }), pos = [], uv = [], idx = [], U = (px) => uv.push((px[0] - t.x) / t.w, (px[1] - t.y) / t.h);
    if (dtm) {
      // segitiga DTM yang menyentuh petak; bagian di luar petak dibuang di shader supaya petak tidak saling menimpa
      let B = this.triB.get(dtm); if (!B || B.dtm.tris !== dtm.tris || B.dtm.pts !== dtm.pts || B.nT !== (dtm.tris.length / 3 | 0)) { B = new TriBins({ pts: dtm.pts, tris: dtm.tris }); this.triB.set(dtm, B); }
      const W = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].map(p => worldOfPixelSafe(img, p[0], p[1])), X = W.map(p => p[0]), Y = W.map(p => p[1]), map = new Map();
      const vid = (i) => { let k = map.get(i); if (k === undefined) { k = map.size; map.set(i, k); const p = dtm.pts[i]; pos.push(...this.toLocal(p)); U(pixelOf(img, p[0], p[1])); } return k; };
      for (const k of B.query([Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)])) idx.push(vid(dtm.tris[3 * k]), vid(dtm.tris[3 * k + 1]), vid(dtm.tris[3 * k + 2]));
      if (!idx.length) return null; const clip = new THREE.Vector4((x0 - t.x) / t.w, (y0 - t.y) / t.h, (x1 - t.x) / t.w, (y1 - t.y) / t.h);
      mat.onBeforeCompile = (s) => { s.uniforms.uClip = { value: clip }; s.fragmentShader = 'uniform vec4 uClip;\n' + s.fragmentShader.replace('#include <map_fragment>', 'if (vMapUv.x < uClip.x || vMapUv.y < uClip.y || vMapUv.x > uClip.z || vMapUv.y > uClip.w) discard;\n#include <map_fragment>'); }; mat.customProgramCacheKey = () => 'petak-drape';
    } else {
      const ext = extent(true), z = img.z ?? (ext ? ext[4] : 0), N = img.kind === 'xyz' ? 4 : 1;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const px = [x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N], [x, y] = worldOfPixelSafe(img, px[0], px[1]); pos.push(...this.toLocal([x, y, z])); U(px); }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat); Object.assign(mesh.userData, { imgId: img.id, drape: !!dtm, detailOf: img.id, tkey, tile }); return mesh;
  }
  buildStrings() {
    this.needsStrings = false;
    this.clearGroup(this.strG); this.dashMats = []; this.fatMats = [];
    if (!this.O) { this.render(); return; }
    const onTop = S.settings.stringsOnTop;
    const dpr = this.dpr || 1;
    // urutan gambar mengikuti urutan panel layer: layer paling atas digambar terakhir (tampil di atas)
    const lineGroups = new Map(), markGroups = new Map(); const nL = S.project.layers.length;
    for (let li = 0; li < nL; li++) {
      const ly = S.project.layers[li]; if (!ly.visible) continue; const rank = nL - 1 - li;
      for (const it of ly.items) {
        if (it.hidden) continue;
        const st = effStyle(ly, it); if (!st.visible) continue;
        const n = it.pts.length;
        if (it.type === 'line' && st.line !== 'none' && n > 1) {
          const key = rank + '|' + st.color + '|' + st.line + '|' + st.width;
          let arr = lineGroups.get(key); if (!arr) lineGroups.set(key, arr = []);
          const m = n - 1 + (it.closed ? 1 : 0);
          for (let i = 0; i < m; i++) { const a = this.toLocal(it.pts[i]), b = this.toLocal(it.pts[(i + 1) % n]); arr.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
        }
        const showV = st.marker === 'none' && S.settings.showVertices && it.type === 'line';
        if (st.marker !== 'none' || showV) {
          const key = rank + '|' + (showV ? st.color + '|square|4' : st.color + '|' + st.marker + '|' + st.msize);
          let arr = markGroups.get(key); if (!arr) markGroups.set(key, arr = []);
          for (const p of it.pts) { const a = this.toLocal(p); arr.push(a[0], a[1], a[2]); }
        }
      }
    }
    // string tidak saling menutupi lewat kedalaman (depthWrite mati) → urutan layer yang menentukan; tetap tertutup permukaan DTM
    for (const [key, arr] of lineGroups) {
      const [rk, color, line, width] = key.split('|'); const ro = 10 + 2 * +rk;
      const w = +width || 1;
      if (w <= 1 && !DASH[line]) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        const obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: !onTop, depthWrite: false, transparent: true })); obj.renderOrder = ro; this.strG.add(obj);
      } else {
        const g = new LineSegmentsGeometry(); g.setPositions(arr);
        const mat = new LineMaterial({ color, linewidth: w * 1.15, dashed: !!DASH[line], depthTest: !onTop, depthWrite: false, transparent: true, worldUnits: false });
        mat.resolution.set(this.W, this.H);
        if (DASH[line]) { mat.userData.pat = DASH[line]; this.dashMats.push(mat); }
        this.fatMats.push(mat);
        const obj = new LineSegments2(g, mat); if (DASH[line]) obj.computeLineDistances(); obj.renderOrder = ro; this.strG.add(obj);
      }
    }
    for (const [key, arr] of markGroups) {
      const [rk, color, marker, size] = key.split('|');
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({ color, size: (+size || 5) * dpr, sizeAttenuation: false, map: markerTex(marker), transparent: true, alphaTest: 0.3, depthTest: !onTop, depthWrite: false });
      const obj = new THREE.Points(g, mat); obj.renderOrder = 11 + 2 * +rk; this.strG.add(obj);
    }
    this.render();
  }

  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const g = (n) => cs.getPropertyValue(n).trim();
    this.colors = { bg: g('--canvas-bg'), grid: g('--grid'), gridText: g('--grid-text'), sel: g('--sel'), text: g('--map-text') || g('--text'), accent: g('--accent'), overlay: g('--overlay'), muted: g('--map-muted') || g('--muted') };
    this.scene.background = new THREE.Color(this.colors.bg || '#0a1020');
  }

  // urutan citra mengikuti panel Citra (paling atas di daftar digambar paling atas) — aturan: state.js imageDraw
  orderImages() {
    const G = this.imgG.children; if (!G.length) return;
    const info = new Map(); for (const m of G) if (!m.userData.detailOf) info.set(m.userData.imgId, m);
    const L = S.images.filter(i => info.has(i.id)), Q = L.map(i => ({ drape: info.get(i.id).userData.drape, dtmId: i.dtmId, opacity: info.get(i.id).material.opacity }));
    const at = new Map(L.map((i, k) => [i.id, k])), R = [imageDraw(Q, this.isPlan(), 0), imageDraw(Q, this.isPlan(), 1)];
    for (const m of G) {
      const k = at.get(m.userData.imgId), r = k === undefined ? null : R[m.userData.detailOf ? 1 : 0][k]; if (!r) continue;
      m.renderOrder = r.order; const t = m.material; t.depthTest = r.depthTest; t.depthWrite = r.depthWrite; t.polygonOffsetFactor = r.factor; t.polygonOffsetUnits = r.units;
    }
  }
  // ---------------- render ----------------
  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.renderNow(); });
  }
  renderNow() {
    if (!this.colors.bg) this.readTheme();
    if (this.needsRebuild) { this.rebuild(); return; }
    if (this.needsStrings) { this.buildStrings(); return; }
    this.frameId++;
    this.updateCamera();
    for (const m of this.dashMats) {
      const p = m.userData.pat;
      m.dashSize = p[0] * this.upp; m.gapSize = (p[1] + (p[3] ? p[2] + p[3] : 0)) * this.upp;
    }
    for (const m of (this.fatMats || [])) m.resolution.set(this.W, this.H);
    this.updateTiles(); this.orderImages();
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
    // beri tahu (sekali, setelah tampilan diam) agar detail citra bisa dimuat untuk area yang terlihat
    const sig = `${this.C.map(v => v.toFixed(3))}|${this.upp.toPrecision(5)}|${this.az.toFixed(2)}|${this.el.toFixed(2)}|${this.W}x${this.H}|${this.ex}`;
    if (sig !== this._viewSig) { this._viewSig = sig; clearTimeout(this._settleT); this._settleT = setTimeout(() => this.onSettled && this.onSettled(), 160); }
  }

  drawOverlay() {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.O) { this.drawEmpty(); return; }
    if (S.settings.grid) this.drawGrid();
    if (!extent(false) && !this.imagesExtent(false)) this.drawEmpty();
    this.drawLabels();
    this.drawSelection();
    if (S.section) {
      const ext = extent(true); const z = ext ? ext[4] : 0;
      const P = (S.section.pts && S.section.pts.length >= 2 ? S.section.pts : [S.section.A, S.section.B]).map(p => this.project([p[0], p[1], z]));
      const a = P[0], b = P[P.length - 1];
      ctx.save(); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#f43f5e'; ctx.font = 'bold 13px Segoe UI, sans-serif'; ctx.fillText('A', a[0] + 6, a[1] - 6); ctx.fillText('B', b[0] + 6, b[1] - 6);
      ctx.restore();
    }
    this.drawDtmErrors();
    for (const fn of this.overlays) { ctx.save(); fn(ctx, this); ctx.restore(); }
    this.drawLegend();
    this.drawGizmo();
  }
  drawDtmErrors() {
    const list = S.dtmErrors; if (!list || !list.length) return;
    const ctx = this.ctx; ctx.save(); ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    let n = 0;
    for (const e of list) {
      const s = this.project([e.x, e.y, e.z ?? 0]);
      if (s[0] < -20 || s[1] < -20 || s[0] > this.W + 20 || s[1] > this.H + 20) continue;
      if (++n > 1500) break;
      const col = e.warn ? '#f59e0b' : '#f43f5e', hl = this.hlError === e.n;
      ctx.strokeStyle = col; ctx.lineWidth = hl ? 3.5 : 2;
      ctx.beginPath(); ctx.arc(s[0], s[1], hl ? 16 : 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s[0] - 5, s[1] - 5); ctx.lineTo(s[0] + 5, s[1] + 5); ctx.moveTo(s[0] + 5, s[1] - 5); ctx.lineTo(s[0] - 5, s[1] + 5); ctx.stroke();
      const t = String(e.n); const w = ctx.measureText(t).width + 8;
      ctx.fillStyle = col; ctx.fillRect(s[0] + 10, s[1] - 18, w, 15); ctx.fillStyle = '#fff'; ctx.fillText(t, s[0] + 10 + w / 2, s[1] - 10.5);
    }
    ctx.restore();
  }
  setImageOpacity(img, op) {
    for (const m of this.imgG.children) if (m.userData.imgId === img.id) { m.material.opacity = op; m.material.depthWrite = op >= 1; m.material.needsUpdate = true; }
    this.render();
  }
  setDtmOpacity(d, op) {
    for (const m of this.dtmMeshes) if (m.userData.dtm === d) { m.material.opacity = op; m.material.transparent = op < 1; m.material.depthWrite = op >= 1; m.material.needsUpdate = true; }
    this.render();
  }
  drawLegend() {
    if (!this.legends || !this.legends.length || S.settings.legend === false) return;
    const ctx = this.ctx; let x = 12, y = 12;
    ctx.save(); ctx.font = '11px Segoe UI, sans-serif';
    for (const L of this.legends.slice(0, 3)) {
      const rows = L.kind === 'band' ? L.items.slice(0, 24) : null;
      const h = 34 + (rows ? rows.length * 15 : 120) + (L.kind === 'band' && L.items.length > 24 ? 14 : 0);
      const w = 168;
      ctx.fillStyle = this.colors.overlay; ctx.strokeStyle = this.colors.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 8) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = this.colors.text; ctx.font = 'bold 11px Segoe UI, sans-serif';
      ctx.fillText(L.name.length > 24 ? L.name.slice(0, 23) + '…' : L.name, x + 10, y + 16);
      ctx.font = '10px Segoe UI, sans-serif'; ctx.fillStyle = this.colors.muted; ctx.fillText(L.unit, x + 10, y + 28);
      ctx.font = '11px Segoe UI, sans-serif';
      if (rows) {
        rows.forEach((r, i) => { ctx.fillStyle = r.c; ctx.fillRect(x + 10, y + 34 + i * 15, 18, 11); ctx.fillStyle = this.colors.text; ctx.fillText(r.label, x + 34, y + 43 + i * 15); });
        if (L.items.length > 24) { ctx.fillStyle = this.colors.muted; ctx.fillText(`… ${L.items.length - 24} level lagi`, x + 10, y + 43 + rows.length * 15); }
      } else {
        const gh = 110, gx = x + 10, gy = y + 36;
        for (let k = 0; k < gh; k++) { const c = paletteColor(L.palette, 1 - k / (gh - 1)); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(gx, gy + k, 18, 1); }
        ctx.fillStyle = this.colors.text;
        for (let k = 0; k <= 4; k++) { const v = L.max - (L.max - L.min) * k / 4; ctx.fillText(fmtN(v), gx + 26, gy + 4 + k * (gh - 1) / 4); }
      }
      y += h + 8;
    }
    ctx.restore();
  }
  // proyek masih kosong: petunjuk kecil di bawah (kanvas tetap siap dipakai menggambar)
  drawEmpty() {
    const ctx = this.ctx;
    ctx.save(); ctx.globalAlpha = 0.75; ctx.fillStyle = this.colors.muted || '#8a9bb8'; ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Siap menggambar — ketik L / PL / PO atau pilih alat gambar • impor data: Ctrl+I atau seret file ke sini', this.W / 2, 26);
    ctx.restore();
  }
  // grid koordinat pada bidang Z terendah
  drawGrid() {
    if (this.el < 25) return;
    const ctx = this.ctx; const ext = extent(true);
    const zg = ext ? ext[4] : (+S.settings.defaultZ || 0);
    const cs = [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]].map(([x, y]) => this.planePoint(x, y, zg));
    const b = bboxOf(cs);
    const step = niceStep(110 * this.upp);
    if ((b[2] - b[0]) / step > 400 || (b[3] - b[1]) / step > 400) return;
    ctx.save(); ctx.strokeStyle = this.colors.grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = Math.ceil(b[0] / step) * step; x <= b[2]; x += step) { const p = this.project([x, b[1], zg]), q = this.project([x, b[3], zg]); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    for (let y = Math.ceil(b[1] / step) * step; y <= b[3]; y += step) { const p = this.project([b[0], y, zg]), q = this.project([b[2], y, zg]); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    if (this.el > 89.5 && (this.az < 0.01 || this.az > 359.99)) {
      ctx.fillStyle = this.colors.gridText; ctx.font = '10px Consolas, monospace';
      const dec = step < 1 ? Math.min(4, Math.ceil(-Math.log10(step))) : 0;
      for (let x = Math.ceil(b[0] / step) * step; x <= b[2]; x += step) { const p = this.project([x, 0, zg]); ctx.fillText('E ' + x.toFixed(dec), p[0] + 3, this.H - 6); }
      for (let y = Math.ceil(b[1] / step) * step; y <= b[3]; y += step) {
        const p = this.project([0, y, zg]);
        ctx.save(); ctx.translate(12, p[1] - 3); ctx.rotate(-Math.PI / 2); ctx.fillText('N ' + y.toFixed(dec), 0, 0); ctx.restore();
      }
    }
    ctx.restore();
  }
  drawLabels() {
    const ctx = this.ctx; let budget = 6000;
    ctx.save(); ctx.font = '11px Segoe UI, sans-serif'; ctx.textBaseline = 'bottom';
    for (const ly of S.project.layers) {
      if (!ly.visible) continue;
      if (ly.contour) { budget = this.drawContourLabels(ly, budget); continue; }
      if (ly.vlabels && (ly.vlabels.num || ly.vlabels.desc || ly.vlabels.z)) budget = this.drawVertexLabels(ly, budget);
      for (const it of ly.items) {
        if (it.hidden) continue;
        const st = effStyle(ly, it);
        if (!st.visible || !(st.lblSn || st.lblDesc || st.lblZ)) continue;
        ctx.fillStyle = st.color;
        // gaya label per objek (mis. hasil plot penampang): ukuran px, perataan & baseline teks
        const own = st.lblSize || st.lblAlign || st.lblBase || st.lblBold || st.lblDy;
        if (own) { ctx.font = `${st.lblBold ? 'bold ' : ''}${+st.lblSize > 0 ? +st.lblSize : 11}px Segoe UI, sans-serif`; ctx.textAlign = st.lblAlign || 'left'; ctx.textBaseline = st.lblBase || 'bottom'; }
        const dx = st.lblAlign === 'right' ? -5 : st.lblAlign === 'center' ? 0 : 5, dy = (st.lblBase === 'top' ? 3 : st.lblBase === 'middle' ? 0 : -3) + (+st.lblDy || 0);
        for (let i = 0; i < it.pts.length; i++) {
          const p = it.pts[i]; if (this.slab && !this.inSlab(p)) continue; const s = this.project(p);
          if (s[0] < -20 || s[1] < 0 || s[0] > this.W + 20 || s[1] > this.H + 20) continue;
          const parts = [];
          if (st.lblSn && (i === 0 || it.type === 'points')) parts.push('[' + it.sn + ']');
          if (st.lblDesc && p[3]) parts.push(p[3]);
          if (st.lblZ) parts.push((+p[2]).toFixed(2));
          if (!parts.length) continue;
          if (--budget < 0) break;
          ctx.fillText(parts.join(' '), s[0] + dx, s[1] + dy);
        }
        if (own) { ctx.font = '11px Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; }
        if (budget < 0) break;
      }
    }
    ctx.restore();
  }
  // label vertex per layer (nomor titik / deskripsi / Z) — hanya layer yang diaktifkan labelnya. Label yang
  // akan bertumpuk dengan label lain dilewati (sel grid layar), teks diberi halo agar terbaca; data tidak diubah.
  drawVertexLabels(ly, budget) {
    const ctx = this.ctx, o = ly.vlabels; const halo = getComputedStyle(document.documentElement).getPropertyValue('--map-halo').trim() || '#0b1020';
    const dz = o.zdec ?? 3; const occ = new Set();
    ctx.save(); ctx.font = '11px Consolas, Segoe UI, monospace'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = halo;
    let k = 0;
    for (const it of ly.items) {
      if (it.hidden) continue;
      const st = effStyle(ly, it); if (!st.visible) continue;
      for (let i = 0; i < it.pts.length; i++) {
        k++;
        const p = it.pts[i]; if (this.slab && !this.inSlab(p)) continue; const s = this.project(p);
        if (s[0] < -20 || s[1] < -10 || s[0] > this.W + 20 || s[1] > this.H + 10) continue;
        const parts = [];
        if (o.num) parts.push(it.type === 'points' ? String(k) : `${it.sn}.${i + 1}`);
        if (o.desc && p[3]) parts.push(p[3]);
        if (o.z) parts.push((+p[2] || 0).toFixed(dz));
        if (!parts.length) continue;
        const txt = parts.join(' │ '); const w = txt.length * 6.3 + 6;
        const cx0 = Math.floor((s[0] + 6) / 24), cx1 = Math.floor((s[0] + 6 + w) / 24), cy = Math.floor((s[1] - 7) / 13);
        let busy = false; for (let c = cx0; c <= cx1 && !busy; c++) if (occ.has(c + ',' + cy)) busy = true;
        if (busy) continue;
        if (--budget < 0) { ctx.restore(); return budget; }
        for (let c = cx0; c <= cx1; c++) occ.add(c + ',' + cy);
        ctx.strokeText(txt, s[0] + 6, s[1] - 7); ctx.fillStyle = st.color; ctx.fillText(txt, s[0] + 6, s[1] - 7);
      }
    }
    ctx.restore();
    return budget;
  }
  // label elevasi kontur: sejajar garis, selalu tegak terbaca, dengan halo gelap
  drawContourLabels(ly, budget) {
    const ctx = this.ctx; const halo = getComputedStyle(document.documentElement).getPropertyValue('--map-halo').trim() || '#0b1020';
    ctx.save(); ctx.font = '600 11px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const seen = [];
    for (const it of ly.items) {
      if (it.hidden || it.type !== 'line') continue;
      const st = effStyle(ly, it);
      for (let i = 0; i < it.pts.length; i++) {
        const p = it.pts[i]; if (!p[3]) continue;
        if (this.slab && !this.inSlab(p)) continue;
        const s = this.project(p);
        if (s[0] < -20 || s[1] < -20 || s[0] > this.W + 20 || s[1] > this.H + 20) continue;
        if (seen.some(q => Math.abs(q[0] - s[0]) < 40 && Math.abs(q[1] - s[1]) < 14)) continue;   // hindari label bertumpuk saat zoom jauh
        if (--budget < 0) { ctx.restore(); return budget; }
        seen.push(s);
        const a = this.project(it.pts[Math.max(0, i - 1)]), b = this.project(it.pts[Math.min(it.pts.length - 1, i + 1)]);
        let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(s[0], s[1]); ctx.rotate(ang);
        ctx.lineWidth = 4; ctx.strokeStyle = halo; ctx.strokeText(p[3], 0, 0);
        ctx.fillStyle = st.color; ctx.fillText(p[3], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
    return budget;
  }
  drawSelection() {
    // sorotan transparan di bawah/atas garis: style asli string (warna, jenis garis, marker) tetap terlihat
    const sel = selItems(); if (!sel.length) return;
    const ctx = this.ctx; ctx.save();
    const many = sel.length > 1;
    let budget = 60000;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const { item: it } of sel) {
      const P = it.pts.map(p => this.project(p));
      if (it.type === 'line' && P.length > 1) {
        ctx.beginPath(); P.forEach((s, i) => i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])); if (it.closed) ctx.closePath();
        ctx.globalAlpha = 0.28; ctx.strokeStyle = this.colors.sel; ctx.lineWidth = 9; ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.globalAlpha = 1; ctx.strokeStyle = this.colors.sel; ctx.fillStyle = this.colors.sel;
      if (it.type === 'points' || P.length === 1) {
        // titik mandiri: SEMUA titik terpilih ditandai (tidak ada garis untuk disorot)
        const r = budget > 4000 ? 4.5 : 3.5; ctx.lineWidth = 1.4;
        for (const s of P) { if (s[0] < -10 || s[1] < -10 || s[0] > this.W + 10 || s[1] > this.H + 10) continue; if (--budget < 0) break; ctx.strokeRect(s[0] - r, s[1] - r, 2 * r, 2 * r); }
        continue;
      }
      if (!many || P.length < 400) { ctx.lineWidth = 1.2; for (const s of P) ctx.strokeRect(s[0] - 5.5, s[1] - 5.5, 11, 11); }
      if (P.length) { ctx.lineWidth = 2; ctx.strokeRect(P[0][0] - 6.5, P[0][1] - 6.5, 13, 13); }
      // arah string
      if (it.type === 'line' && P.length > 1) {
        const a = P[0], b = P[1]; const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        ctx.beginPath(); ctx.moveTo(mx + Math.cos(ang) * 7, my + Math.sin(ang) * 7);
        ctx.lineTo(mx + Math.cos(ang + 2.5) * 7, my + Math.sin(ang + 2.5) * 7); ctx.lineTo(mx + Math.cos(ang - 2.5) * 7, my + Math.sin(ang - 2.5) * 7); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }
  drawGizmo() {
    const ctx = this.ctx; const cx = 58, cy = this.H - 62, L = 34;
    ctx.save();
    ctx.fillStyle = this.colors.overlay; ctx.beginPath(); ctx.arc(cx, cy, 48, 0, Math.PI * 2); ctx.fill();
    const ax = [[[1, 0, 0], '#ef4444', 'E'], [[0, 1, 0], '#22c55e', 'N'], [[0, 0, 1], '#3b82f6', 'Z']]
      .map(([v, c, t]) => ({ v, c, t, sx: dot(v, this.r), sy: -dot(v, this.u), d: dot(v, this.f) }))
      .sort((a, b) => b.d - a.d);
    ctx.lineWidth = 2.5; ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const a of ax) {
      ctx.strokeStyle = a.c; ctx.fillStyle = a.c;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a.sx * L, cy + a.sy * L); ctx.stroke();
      if (Math.hypot(a.sx, a.sy) > 0.15) ctx.fillText(a.t, cx + a.sx * (L + 9), cy + a.sy * (L + 9));
      else { ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillText(a.t, cx + 9, cy - 9); }
    }
    // info sudut & skala
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = this.colors.muted; ctx.font = '11px Segoe UI, sans-serif';
    const viewName = this.el > 89.5 ? 'Plan' : this.el < 0.5 && this.el > -0.5 ? 'Penampang' : '3D';
    ctx.fillText(`${viewName} • Az ${this.az.toFixed(1)}° • Dip ${this.el.toFixed(1)}°${this.ex !== 1 ? ' • Z×' + this.ex : ''}`, 118, this.H - 14);
    const st = niceStep(120 * this.upp); const px = st / this.upp; const x = 118, y = this.H - 34;
    ctx.strokeStyle = this.colors.text; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 5); ctx.stroke();
    ctx.fillStyle = this.colors.text; ctx.fillText(st >= 1000 ? (st / 1000) + ' km' : +st.toPrecision(6) + ' m', x + px + 6, y);
    ctx.restore();
  }
  // letak gambar tampilan (png) di dunia: [a, b, c, d, e, f] acuan pojok piksel; null bila bukan plan tegak lurus (3D / penampang tidak bisa bergeoreferensi)
  mapAffine() {
    if (!(this.el > 89.99)) return null; const w = this.ov.width, h = this.ov.height, o = this.planePoint(0, 0, 0), x = this.planePoint(this.W, 0, 0), y = this.planePoint(0, this.H, 0);
    return [o[0], (x[0] - o[0]) / w, (y[0] - o[0]) / h, o[1], (x[1] - o[1]) / w, (y[1] - o[1]) / h];
  }
  png() { this.renderNow(); const c = document.createElement('canvas'); c.width = this.ov.width; c.height = this.ov.height; const g = c.getContext('2d'); g.drawImage(this.renderer.domElement, 0, 0, c.width, c.height); g.drawImage(this.ov, 0, 0); return c.toDataURL('image/png'); }
}
