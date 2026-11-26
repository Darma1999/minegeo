// MineGeo - tampilan 3D (Three.js)
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { S, extent } from './state.js';
import { rampColor, bboxOf } from './geom.js';

export class View3D {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e7);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.screenSpacePanning = true;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(1, -1, 2); this.scene.add(dl);
    this.origin = [0, 0, 0];
    this.dirty = true; this.active = false; this.needFit = true;
    new ResizeObserver(() => this.resize()).observe(host);
    const loop = () => {
      requestAnimationFrame(loop);
      if (!this.active) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }
  setTheme() {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--canvas-bg').trim() || '#0b1220';
    this.scene.background = new THREE.Color(bg);
  }
  resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.renderer.setSize(r.width, r.height);
    this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix();
  }
  show(on) {
    this.active = on;
    if (on) { this.resize(); if (this.dirty) this.rebuild(); }
  }
  markDirty() { this.dirty = true; if (this.active) this.rebuild(); }

  clear() {
    this.group.traverse(o => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
    this.group.clear();
  }
  rebuild() {
    this.dirty = false;
    this.setTheme();
    this.clear();
    const b = extent(true);
    if (!b) return;
    const ex = S.settings.zExag || 1;
    const o = this.origin = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[4]];
    const tx = (p) => [p[0] - o[0], p[1] - o[1], ((p[2] || 0) - o[2]) * ex];

    for (const d of S.project.dtms) {
      if (!d.visible) continue;
      const bb = bboxOf(d.pts); const zr = (bb[5] - bb[4]) || 1;
      const pos = new Float32Array(d.pts.length * 3), col = new Float32Array(d.pts.length * 3);
      d.pts.forEach((p, i) => {
        const q = tx(p); pos.set(q, i * 3);
        const c = rampColor((p[2] - bb[4]) / zr); col[i * 3] = c[0] / 255; col[i * 3 + 1] = c[1] / 255; col[i * 3 + 2] = c[2] / 255;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(d.pts.length > 65535 ? new THREE.Uint32BufferAttribute(d.tris, 1) : new THREE.Uint16BufferAttribute(d.tris, 1));
      g.computeVertexNormals();
      if (d.mode !== 'wire') {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0.0, flatShading: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        this.group.add(new THREE.Mesh(g, m));
      }
      if (d.mode !== 'fill') {
        const wg = new THREE.WireframeGeometry(g);
        this.group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: d.mode === 'wire' ? 0x22d3ee : 0xffffff, transparent: true, opacity: d.mode === 'wire' ? 0.9 : 0.25 })));
      }
    }
    for (const ly of S.project.layers) {
      if (!ly.visible) continue;
      const color = new THREE.Color(ly.color);
      const segs = [], pts = [];
      for (const it of ly.items) {
        if (it.type === 'points') { it.pts.forEach(p => pts.push(...tx(p))); continue; }
        const n = it.pts.length;
        for (let i = 0; i < n - 1 + (it.closed ? 1 : 0); i++) segs.push(...tx(it.pts[i]), ...tx(it.pts[(i + 1) % n]));
      }
      if (segs.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
        this.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })));
      }
      if (pts.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        this.group.add(new THREE.Points(g, new THREE.PointsMaterial({ color, size: 4, sizeAttenuation: false })));
      }
    }
    if (this.needFit) { this.fit(); this.needFit = false; }
  }
  fit() {
    const b = extent(true); if (!b) return;
    const ex = S.settings.zExag || 1;
    const R = Math.max(b[2] - b[0], b[3] - b[1], (b[5] - b[4]) * ex, 1);
    const cz = (b[5] - b[4]) * ex / 2;
    this.controls.target.set(0, 0, cz);
    this.camera.position.set(R * 0.2, -R * 1.1, cz + R * 0.8);
    this.camera.near = R / 1000; this.camera.far = R * 50; this.camera.updateProjectionMatrix();
    this.controls.update();
  }
  view(dir) {
    const b = extent(true); if (!b) return;
    const R = Math.max(b[2] - b[0], b[3] - b[1], 1) * 1.3;
    const t = this.controls.target;
    const v = { top: [0, -0.001, 1], south: [0, -1, 0.35], east: [1, 0, 0.35], iso: [0.7, -0.9, 0.8] }[dir] || [0, -1, 1];
    const L = Math.hypot(...v);
    this.camera.position.set(t.x + v[0] / L * R, t.y + v[1] / L * R, t.z + v[2] / L * R);
    this.controls.update();
  }
  png() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
}
