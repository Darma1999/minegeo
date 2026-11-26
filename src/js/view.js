// MineGeo - jendela grafis tunggal (plan & 3D digabung), kamera ORTOGRAFIK tanpa distorsi
import * as THREE from 'three';
import { S, extent, isSel, selItems } from './state.js';
import { effStyle, DASH } from './styles.js';
import { rampColor, bboxOf, TinIndex } from './geom.js';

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
    case 'cross': g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 58); g.moveTo(6, 32); g.lineTo(58, 32); g.stroke(); break;
    case 'x': g.beginPath(); g.moveTo(10, 10); g.lineTo(54, 54); g.moveTo(54, 10); g.lineTo(10, 54); g.stroke(); break;
    case 'triangle': g.beginPath(); g.moveTo(32, 6); g.lineTo(58, 54); g.lineTo(6, 54); g.closePath(); g.fill(); break;
    case 'dot': g.beginPath(); g.arc(32, 32, 20, 0, Math.PI * 2); g.fill(); break;
    default: g.fillRect(8, 8, 48, 48);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (texCache[kind] = t);
}
const tinCache = new WeakMap();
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
    this.ctx = this.ov.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1e6);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.62));
    const sun = new THREE.DirectionalLight(0xffffff, 1.05); sun.position.set(-1, 1.2, 2.2); this.scene.add(sun);
    this.data = new THREE.Group(); this.scene.add(this.data);
    this.dtmG = new THREE.Group(); this.strG = new THREE.Group(); this.data.add(this.dtmG, this.strG);
    this.frameId = 0; this.needsRebuild = false; this.needsStrings = false;
    this.O = null; this.C = [0, 0, 0]; this.az = 0; this.el = 90; this.upp = 1; this.pivot = null;
    this.dashMats = []; this.dtmMeshes = [];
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
    const D = this.depthD = Math.max(1e4, size * 6);
    const c = this.camera;
    c.left = -this.W / 2 * this.upp; c.right = this.W / 2 * this.upp; c.top = this.H / 2 * this.upp; c.bottom = -this.H / 2 * this.upp;
    c.near = 0; c.far = D * 2;
    c.position.set(this.C[0] - this.f[0] * D, this.C[1] - this.f[1] * D, this.C[2] - this.f[2] * D);
    c.up.set(...this.u);
    c.lookAt(this.C[0], this.C[1], this.C[2]);
    c.updateProjectionMatrix();
  }
  ensureOrigin() {
    if (this.O) return;
    const b = extent(false); if (!b) return;
    this.O = [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2), Math.floor(b[4])];
    this.needsRebuild = true;
  }
  resetOrigin() { this.O = null; this.pivot = null; this.ensureOrigin(); }
  fit(b) {
    this.ensureOrigin();
    b = b || extent(true);
    if (!b) { this.render(); return; }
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
  setAngles(az, el, keepPivotOnScreen = true) {
    const P = this.pivot || this.C;
    const ps = this.projL(P);
    this.az = ((az % 360) + 360) % 360; this.el = Math.max(-90, Math.min(90, el));
    this.computeBasis();
    if (keepPivotOnScreen && this.pivot) {
      const a = (ps[0] - this.W / 2) * this.upp, b = (this.H / 2 - ps[1]) * this.upp;
      this.C = [P[0] - this.r[0] * a - this.u[0] * b, P[1] - this.r[1] * a - this.u[1] * b, P[2] - this.r[2] * a - this.u[2] * b];
    }
    this.render();
  }
  rotate(dx, dy) { this.setAngles(this.az - dx * 0.35, this.el + dy * 0.35); }
  setView(name) {
    const v = { plan: [0, 90], n: [0, 0], s: [180, 0], e: [90, 0], w: [270, 0], iso: [35, 35], isoNE: [215, 35] }[name];
    if (!v) return;
    this.az = v[0]; this.el = v[1]; this.computeBasis();
    if (this.pivot) this.C = this.pivot.slice();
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
  setPivot(world) { this.pivot = world ? this.toLocal(world) : null; this.render(); }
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
        if (now - lastMid < 350) { lastMid = 0; this.handlers.pivotPick?.(sx, sy); return; }
        lastMid = now;
        nav = { kind: (e.shiftKey || e.ctrlKey) ? 'rot' : 'pan', x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button === 2) { nav = { kind: S.tool === 'orbit' ? 'zoom' : 'rot', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, sx, sy, moved: false, right: true }; return; }
      if (e.button === 0 && S.tool === 'orbit') { nav = { kind: 'rot', x: e.clientX, y: e.clientY }; return; }
      if (e.button === 0) this.handlers.down?.(e, sx, sy);
    });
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
    this.clearGroup(this.dtmG); this.dtmMeshes = [];
    if (!this.O) { this.clearGroup(this.strG); this.render(); return; }
    for (const d of S.project.dtms) {
      if (!d.visible) continue;
      const bb = bboxOf(d.pts); const zr = (bb[5] - bb[4]) || 1;
      const pos = new Float32Array(d.pts.length * 3), col = new Float32Array(d.pts.length * 3);
      const solid = new THREE.Color(d.color || '#94a3b8');
      d.pts.forEach((p, i) => {
        const q = this.toLocal(p); pos[i * 3] = q[0]; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2];
        if (d.mode === 'solid') { col[i * 3] = solid.r; col[i * 3 + 1] = solid.g; col[i * 3 + 2] = solid.b; }
        else { const c = rampColor((p[2] - bb[4]) / zr); col[i * 3] = c[0] / 255; col[i * 3 + 1] = c[1] / 255; col[i * 3 + 2] = c[2] / 255; }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(d.pts.length > 65535 ? new THREE.Uint32BufferAttribute(d.tris, 1) : new THREE.Uint16BufferAttribute(d.tris, 1));
      g.computeVertexNormals();
      const op = S.settings.dtmOpacity ?? 1;
      const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent: op < 1, opacity: op, depthWrite: op >= 1 }));
      mesh.visible = d.mode !== 'wire';
      mesh.userData.dtm = d;
      this.dtmG.add(mesh); this.dtmMeshes.push(mesh);
      if (d.mode === 'wire' || d.mode === 'shadewire') {
        const wcol = d.mode === 'wire' ? (d.color || '#22d3ee') : '#ffffff';
        this.dtmG.add(new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: wcol, transparent: true, opacity: d.mode === 'wire' ? 0.85 : 0.22 })));
      }
    }
    this.buildStrings();
  }
  buildStrings() {
    this.needsStrings = false;
    this.clearGroup(this.strG); this.dashMats = [];
    if (!this.O) { this.render(); return; }
    const onTop = S.settings.stringsOnTop;
    // string: kelompokkan per gaya
    const lineGroups = new Map(), markGroups = new Map();
    for (const ly of S.project.layers) {
      if (!ly.visible) continue;
      for (const it of ly.items) {
        const st = effStyle(ly, it); if (!st.visible) continue;
        const n = it.pts.length;
        if (it.type === 'line' && st.line !== 'none' && n > 1) {
          const key = st.color + '|' + st.line;
          let arr = lineGroups.get(key); if (!arr) lineGroups.set(key, arr = []);
          const m = n - 1 + (it.closed ? 1 : 0);
          for (let i = 0; i < m; i++) { const a = this.toLocal(it.pts[i]), b = this.toLocal(it.pts[(i + 1) % n]); arr.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
        }
        if (st.marker !== 'none') {
          const key = st.color + '|' + st.marker + '|' + st.msize;
          let arr = markGroups.get(key); if (!arr) markGroups.set(key, arr = []);
          for (const p of it.pts) { const a = this.toLocal(p); arr.push(a[0], a[1], a[2]); }
        }
      }
    }
    for (const [key, arr] of lineGroups) {
      const [color, line] = key.split('|');
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      let mat;
      if (DASH[line]) {
        mat = new THREE.LineDashedMaterial({ color, dashSize: 1, gapSize: 1, depthTest: !onTop });
        mat.userData.pat = DASH[line];
        this.dashMats.push(mat);
        const obj = new THREE.LineSegments(g, mat); obj.computeLineDistances(); obj.renderOrder = 2; this.strG.add(obj);
      } else {
        mat = new THREE.LineBasicMaterial({ color, depthTest: !onTop });
        const obj = new THREE.LineSegments(g, mat); obj.renderOrder = 2; this.strG.add(obj);
      }
    }
    for (const [key, arr] of markGroups) {
      const [color, marker, size] = key.split('|');
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({ color, size: +size || 5, sizeAttenuation: false, map: markerTex(marker), transparent: true, alphaTest: 0.35, depthTest: !onTop });
      const obj = new THREE.Points(g, mat); obj.renderOrder = 3; this.strG.add(obj);
    }
    this.render();
  }

  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const g = (n) => cs.getPropertyValue(n).trim();
    this.colors = { bg: g('--canvas-bg'), grid: g('--grid'), gridText: g('--grid-text'), sel: g('--sel'), text: g('--text'), accent: g('--accent'), overlay: g('--overlay'), muted: g('--muted') };
    this.scene.background = new THREE.Color(this.colors.bg || '#0a1020');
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
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
  }

  drawOverlay() {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.O) { this.drawEmpty(); return; }
    if (S.settings.grid) this.drawGrid();
    this.drawLabels();
    this.drawSelection();
    if (S.section) {
      const ext = extent(true); const z = ext ? ext[4] : 0;
      const a = this.project([...S.section.A, z]), b = this.project([...S.section.B, z]);
      ctx.save(); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#f43f5e'; ctx.font = 'bold 13px Segoe UI, sans-serif'; ctx.fillText('A', a[0] + 6, a[1] - 6); ctx.fillText('B', b[0] + 6, b[1] - 6);
      ctx.restore();
    }
    for (const fn of this.overlays) { ctx.save(); fn(ctx, this); ctx.restore(); }
    if (this.pivot) {
      const p = this.projL(this.pivot);
      ctx.save(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, Math.PI * 2); ctx.moveTo(p[0] - 15, p[1]); ctx.lineTo(p[0] + 15, p[1]); ctx.moveTo(p[0], p[1] - 15); ctx.lineTo(p[0], p[1] + 15); ctx.stroke();
      ctx.restore();
    }
    this.drawGizmo();
  }
  drawEmpty() {
    const ctx = this.ctx;
    ctx.fillStyle = this.colors.muted || '#8a9bb8'; ctx.font = '14px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Belum ada data — Impor file .str / .dxf / .csv atau seret file ke sini', this.W / 2, this.H / 2);
    ctx.textAlign = 'left';
  }
  // grid koordinat pada bidang Z terendah
  drawGrid() {
    if (this.el < 25) return;
    const ctx = this.ctx; const ext = extent(true); if (!ext) return;
    const zg = ext[4];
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
      for (const it of ly.items) {
        const st = effStyle(ly, it);
        if (!st.visible || !(st.lblSn || st.lblDesc || st.lblZ)) continue;
        ctx.fillStyle = st.color;
        for (let i = 0; i < it.pts.length; i++) {
          const p = it.pts[i]; if (this.slab && !this.inSlab(p)) continue; const s = this.project(p);
          if (s[0] < -20 || s[1] < 0 || s[0] > this.W + 20 || s[1] > this.H + 20) continue;
          const parts = [];
          if (st.lblSn && (i === 0 || it.type === 'points')) parts.push('[' + it.sn + ']');
          if (st.lblDesc && p[3]) parts.push(p[3]);
          if (st.lblZ) parts.push((+p[2]).toFixed(2));
          if (!parts.length) continue;
          if (--budget < 0) break;
          ctx.fillText(parts.join(' '), s[0] + 5, s[1] - 3);
        }
        if (budget < 0) break;
      }
    }
    ctx.restore();
  }
  drawSelection() {
    const sel = selItems(); if (!sel.length) return;
    const ctx = this.ctx; ctx.save();
    ctx.strokeStyle = this.colors.sel; ctx.fillStyle = this.colors.sel; ctx.lineWidth = 2.6;
    const many = sel.length > 1;
    for (const { item: it } of sel) {
      const P = it.pts.map(p => this.project(p));
      if (it.type === 'line' && P.length > 1) {
        ctx.beginPath(); P.forEach((s, i) => i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])); if (it.closed) ctx.closePath(); ctx.stroke();
      }
      if (!many || P.length < 400) { ctx.lineWidth = 1.5; for (const s of P) ctx.strokeRect(s[0] - 3.5, s[1] - 3.5, 7, 7); ctx.lineWidth = 2.6; }
      if (P.length) ctx.fillRect(P[0][0] - 4, P[0][1] - 4, 8, 8);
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
  png() { this.renderNow(); const c = document.createElement('canvas'); c.width = this.ov.width; c.height = this.ov.height; const g = c.getContext('2d'); g.drawImage(this.renderer.domElement, 0, 0, c.width, c.height); g.drawImage(this.ov, 0, 0); return c.toDataURL('image/png'); }
}
