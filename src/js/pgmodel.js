// MineGeo — Pengolah Foto Udara: tampilan Model 3D (posisi & arah kamera, titik ikat OpenSfM, awan titik rapat, GCP).
// Koordinat = sistem lokal ENU (timur, utara, atas) terhadap titik acuan proyek, seperti hasil OpenSfM.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const COL = { cam: 0x3b82f6, camNA: 0x94a3b8, sel: 0xf59e0b, off: 0x475569, path: 0x2dd4bf, gcp: 0x22c55e };

export class ModelView {
  // o: { onPick(name, ev), onOpen(name) }
  constructor(el, o = {}) {
    this.el = el; this.o = o;
    this.show = { cams: true, sparse: true, dense: true, gcp: true, path: true, surf: true };
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(devicePixelRatio || 1);
    this.renderer.setClearColor(0x05080f);
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'ws-cv';
    this.labels = document.createElement('div'); this.labels.className = 'ws-labels'; el.appendChild(this.labels);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e6);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => this.render());
    this.groups = {};
    for (const k of ['cams', 'sparse', 'dense', 'gcp', 'path', 'surf', 'pin']) { this.groups[k] = new THREE.Group(); this.scene.add(this.groups[k]); }
    this.pin = null;
    this.items = [];   // { name, c: [x,y,z] }
    this.gcps = [];
    this.sel = new Set();
    let down = null;
    const cv = this.renderer.domElement;
    // alat seleksi awan titik (persegi / laso): seret kiri = pilih, Shift = tambah, Ctrl = kurangi; seret kanan = putar
    this.selTool = null; this.selDrag = null;
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'ws-selsvg'); el.appendChild(this.svg);
    cv.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY };
      if (this._area() && e.button === 0) {
        e.preventDefault(); cv.setPointerCapture(e.pointerId);
        this.selDrag = { pts: [this._ndc(e)], px: [[e.clientX, e.clientY]], mode: e.shiftKey ? 'add' : (e.ctrlKey || e.altKey || e.metaKey) ? 'sub' : 'new' };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const d = this.selDrag; if (!d) return;
      if (this.selTool === 'rect') { d.pts[1] = this._ndc(e); d.px[1] = [e.clientX, e.clientY]; }
      else { const l = d.px[d.px.length - 1]; if (Math.hypot(e.clientX - l[0], e.clientY - l[1]) >= 3) { d.pts.push(this._ndc(e)); d.px.push([e.clientX, e.clientY]); } }
      this._drawSel();
    });
    const endSel = (e) => {
      const d = this.selDrag; if (!d) return; this.selDrag = null; this._drawSel();
      let poly = null;
      if (this.selTool === 'rect' && d.pts[1] && Math.hypot(d.px[1][0] - d.px[0][0], d.px[1][1] - d.px[0][1]) >= 4) {
        const [a, b] = d.pts; poly = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
      } else if (this.selTool === 'lasso' && d.pts.length >= 3) poly = d.pts;
      if (this.o.onSelect) this.o.onSelect(poly ? { poly, m: this.viewProj(), mode: d.mode } : null, e);
    };
    cv.addEventListener('pointerup', endSel); cv.addEventListener('pointercancel', endSel);
    // klik: kamera terdekat (≤ 14 px) → pilih foto; selain itu titik di permukaan DSM / DTM atau awan titik → identifikasi
    cv.addEventListener('pointerup', (e) => {
      if (this._area() && e.button === 0) { down = null; return; }
      // alat klik: pilih objek / ambil titik pada awan rapat (seret kiri tetap memutar)
      if (this.selTool && e.button === 0) { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4 && this.o.onPickPt) this.o.onPickPt(this.pickPoint(e, ['dense']), e); down = null; return; }
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) {
        const n = this.pick(e);
        if (n) { if (this.o.onPick) this.o.onPick(n, e); }
        else { const h = this.pickPoint(e); if (h) { if (this.o.onIdentify) this.o.onIdentify(h, e); } else if (n !== undefined && this.o.onPick) this.o.onPick(null, e); }
      }
      down = null;
    });
    cv.addEventListener('dblclick', (e) => { const n = this.pick(e); if (n && this.o.onOpen) this.o.onOpen(n); });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el);
    this.extent = 100; this.fitted = false; this.userMoved = false; this.ptSample = {};
    // tampilan menyesuaikan data baru (kamera, titik ikat, awan rapat) sampai pengguna memutar / menggeser sendiri
    this.controls.addEventListener('start', () => { this.userMoved = true; });
  }
  resize() {
    const r = this.el.getBoundingClientRect(); if (!r.width || !r.height) return;
    this.renderer.setSize(r.width, r.height, false);
    this.renderer.domElement.style.width = r.width + 'px'; this.renderer.domElement.style.height = r.height + 'px';
    this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix();
    this.render();
  }
  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.renderer.render(this.scene, this.camera); this._labels(); });
  }
  _clear(k) { const g = this.groups[k]; while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); } }
  setVisible(k, v) { this.show[k] = v; this.groups[k].visible = v; this.render(); }

  // kamera: [{ name, c: [x,y,z], R (9, dunia→kamera) | null, yaw (derajat, dari XMP) | null, aligned, on, w, h, f }]
  setCameras(list) {
    this.items = list;
    this._clear('cams'); this._clear('path');
    if (!list.length) { this.render(); return; }
    const P = list.map(c => c.c);
    const ext = extentOf(P); this.extent = Math.max(10, ext.size);
    const s = this.extent * 0.03;   // ukuran simbol kamera (bidang gambar), sebanding luas area
    const pos = [], col = [];
    const push = (a, b, c3) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); col.push(...c3, ...c3); };
    for (const c of list) {
      const cc = new THREE.Color(this.sel.has(c.name) ? COL.sel : c.on === false ? COL.off : c.aligned ? COL.cam : COL.camNA).toArray();
      const w = c.w || 4, h = c.h || 3, f = c.f || 0.85, k = Math.max(w, h);
      const hw = w / k / 2 * s / f * 0.9, hh = h / k / 2 * s / f * 0.9, d = s * 0.9;
      // sudut bidang gambar di koordinat kamera (x kanan, y bawah, z depan)
      const cornersCam = [[-hw, -hh, d], [hw, -hh, d], [hw, hh, d], [-hw, hh, d]];
      let toW;
      if (c.R) { const R = c.R; toW = (v) => [c.c[0] + R[0] * v[0] + R[3] * v[1] + R[6] * v[2], c.c[1] + R[1] * v[0] + R[4] * v[1] + R[7] * v[2], c.c[2] + R[2] * v[0] + R[5] * v[1] + R[8] * v[2]]; }
      else {
        // tanpa hasil penyelarasan: kamera menghadap ke bawah, diputar sesuai arah terbang (yaw) bila ada
        const y = (c.yaw || 0) * Math.PI / 180, cy = Math.cos(y), sy = Math.sin(y);
        toW = (v) => { const ex = v[0], ny = -v[1]; return [c.c[0] + ex * cy + ny * sy, c.c[1] - ex * sy + ny * cy, c.c[2] - v[2]]; };
      }
      const q = cornersCam.map(toW);
      for (let i = 0; i < 4; i++) { push(q[i], q[(i + 1) % 4], cc); }
      if (c.R) for (let i = 0; i < 4; i++) push(c.c, q[i], cc.map(x => x * 0.6));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.groups.cams.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true })));
    // jalur terbang (urutan nama foto)
    const ord = [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const pg = new THREE.BufferGeometry().setFromPoints(ord.map(c => new THREE.Vector3(...c.c)));
    this.groups.path.add(new THREE.Line(pg, new THREE.LineBasicMaterial({ color: COL.path, transparent: true, opacity: 0.35 })));
    if (!this.userMoved) this.fit();
    this.render();
  }
  _area() { return this.selTool === 'rect' || this.selTool === 'lasso'; }
  // alat klik: 'obj' (pilih objek) | 'pick' (ambil titik); alat seleksi: null | 'rect' | 'lasso' — kiri = pilih; kanan = putar (Ctrl + kanan = geser), roda = zoom
  setSelectTool(t) {
    this.selTool = t || null; this.selDrag = null; this._drawSel();
    const M = THREE.MOUSE;
    this.controls.mouseButtons = this._area() ? { LEFT: null, MIDDLE: M.DOLLY, RIGHT: M.ROTATE } : { LEFT: M.ROTATE, MIDDLE: M.DOLLY, RIGHT: M.PAN };
    this.renderer.domElement.style.cursor = this._area() ? 'crosshair' : t ? 'pointer' : '';
  }
  // matriks proyeksi × tampilan kamera (16 angka kolom-utama) — dunia ENU → ruang klip
  viewProj() {
    this.camera.updateMatrixWorld(); this.camera.updateProjectionMatrix();
    return Array.from(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements);
  }
  _ndc(e) { const r = this.renderer.domElement.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; }
  _drawSel() {
    const d = this.selDrag, r = this.renderer.domElement.getBoundingClientRect();
    if (!d || d.px.length < 2) { this.svg.innerHTML = ''; return; }
    const q = (this.selTool === 'rect' ? [d.px[0], [d.px[1][0], d.px[0][1]], d.px[1], [d.px[0][0], d.px[1][1]]] : d.px).map(p => `${(p[0] - r.left).toFixed(1)},${(p[1] - r.top).toFixed(1)}`).join(' ');
    this.svg.innerHTML = `<polygon points="${q}" class="${d.mode}"/>`;
  }
  // pandangan mendatar: 'front' (dari selatan, menghadap utara) / 'side' (dari barat, menghadap timur)
  sideView(which = 'front') {
    let P = this.items.map(c => c.c); for (const k of ['sparse', 'dense', 'surf']) if (this.ptSample[k]) P = P.concat(this.ptSample[k]);
    if (!P.length) return;
    const e = extentOf(P), b = bboxOf(P), r = Math.max(5, 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0));
    const z = (b.z0 + b.z1) / 2, dist = r / Math.tan(this.camera.fov * Math.PI / 360) * 1.05;
    this.controls.target.set(e.cx, e.cy, z);
    if (which === 'side') this.camera.position.set(e.cx - dist, e.cy, z + 0.001); else this.camera.position.set(e.cx, e.cy - dist, z + 0.001);
    this.userMoved = true; this.controls.update(); this.render();
  }
  setSelection(names) { this.sel = new Set(names); if (this.items.length) this.setCameras(this.items); }
  // titik ikat (sparse) / awan titik rapat: Float32Array xyz + Uint8Array rgb
  setPoints(kind, pts, cols, keepView = false) {
    this._clear(kind);
    if (pts && pts.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      if (cols) g.setAttribute('color', new THREE.Uint8BufferAttribute(cols, 3, true));
      const m = new THREE.PointsMaterial({ size: kind === 'dense' ? 1.5 : 2.5, sizeAttenuation: false, vertexColors: !!cols, color: cols ? 0xffffff : 0xcbd5e1 });
      const pts3 = new THREE.Points(g, m); pts3.userData.kind = kind; this.groups[kind].add(pts3);
      const P = [], st = 3 * Math.max(1, Math.floor(pts.length / 3 / 3000));
      for (let i = 0; i < pts.length; i += st) P.push([pts[i], pts[i + 1], pts[i + 2]]);
      this.ptSample[kind] = P;
      if (!this.items.length) this.extent = extentOf(P).size;
    } else delete this.ptSample[kind];
    if (!this.userMoved && !keepView) this.fit();
    this.render();
  }
  // GCP: [{ name, c: [x,y,z], on, active }]
  setGcps(list) {
    this.gcps = list; this._clear('gcp');
    const s = this.extent * 0.03;
    for (const g of list) {
      const col = g.active ? COL.sel : g.on === false ? COL.off : COL.gcp;
      const m = new THREE.Mesh(new THREE.ConeGeometry(s * 0.5, s * 1.4, 4), new THREE.MeshBasicMaterial({ color: col }));
      m.rotation.x = -Math.PI / 2; m.position.set(g.c[0], g.c[1], g.c[2] + s * 0.7);
      this.groups.gcp.add(m);
    }
    this.render();
  }
  // pas layar: kamera + titik (sampel) masuk pandangan, dilihat miring dari barat daya (seperti tampilan awal Metashape)
  fit(P) {
    if (!P) { P = this.items.map(c => c.c); for (const k of ['sparse', 'dense', 'surf']) if (this.ptSample[k]) P = P.concat(this.ptSample[k]); }
    if (!P.length) return;
    const e = extentOf(P), b = bboxOf(P);
    const ctr = new THREE.Vector3(e.cx, e.cy, (b.z0 + b.z1) / 2);
    const r = Math.max(5, 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0));
    const dist = r / Math.sin(this.camera.fov * Math.PI / 360) * 0.9;
    const dir = new THREE.Vector3(-0.35, -0.75, 0.75).normalize();
    this.controls.target.copy(ctr);
    this.camera.position.copy(ctr).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.05, r / 2000); this.camera.far = r * 400; this.camera.updateProjectionMatrix();
    this.controls.update(); this.fitted = true; this.render();
  }
  // tombol "Pas layar": juga mengembalikan penyesuaian otomatis
  refit() { this.userMoved = false; this.fit(); }
  top() {
    let P = this.items.map(c => c.c); for (const k of ['sparse', 'dense', 'surf']) if (this.ptSample[k]) P = P.concat(this.ptSample[k]);
    if (!P.length) return;
    const e = extentOf(P), b = bboxOf(P), r = Math.max(5, 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0));
    this.controls.target.set(e.cx, e.cy, b.z0);
    this.camera.position.set(e.cx, e.cy - 0.001, b.z0 + r / Math.tan(this.camera.fov * Math.PI / 360) * 1.05);
    this.controls.update(); this.render();
  }
  focus(name) {
    const c = this.items.find(x => x.name === name); if (!c) return;
    const d = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.set(c.c[0], c.c[1], c.c[2] - this.extent * 0.05);
    this.camera.position.copy(this.controls.target).add(d.setLength(this.extent * 0.35));
    this.controls.update(); this.render();
  }
  _screen(p) {
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera);
    if (v.z > 1) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
  }
  // titik 3D di bawah kursor: permukaan (segitiga) atau titik awan terdekat dari kamera → { p: [x,y,z], kind }
  pickPoint(e, kinds = ['surf', 'dense', 'sparse']) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera);
    const dist = this.camera.position.distanceTo(this.controls.target);
    rc.params.Points.threshold = 5 * dist * 2 * Math.tan(this.camera.fov * Math.PI / 360) / Math.max(1, r.height);
    const objs = [];
    for (const k of kinds) if (this.show[k] !== false && this.groups[k].visible) objs.push(...this.groups[k].children);
    if (!objs.length) return null;
    const hits = rc.intersectObjects(objs, false);
    if (!hits.length) return null;
    // permukaan: titik potong sinar; awan titik: posisi titik itu sendiri (yang paling dekat ke sinar di antara yang terdepan)
    const h0 = hits[0];
    if (h0.object.isMesh) return { p: [h0.point.x, h0.point.y, h0.point.z], kind: h0.object.userData.kind || 'surf' };
    const near = hits.filter(h => h.object.isPoints && h.distance < h0.distance + Math.max(0.5, rc.params.Points.threshold * 4));
    near.sort((a, b) => a.distanceToRay - b.distanceToRay);
    const h = near[0] || h0, pa = h.object.geometry.attributes.position;
    return { p: [pa.getX(h.index), pa.getY(h.index), pa.getZ(h.index)], kind: h.object.userData.kind || 'dense', index: h.index };
  }
  // permukaan DSM / DTM (grid ENU): { pos: Float32Array, idx: Uint32Array, uv?, col? (Uint8 rgb), tex? (ImageBitmap) } | null
  setSurface(m, kind = 'dsm') {
    this._clear('surf');
    if (this._tex) { this._tex.dispose(); this._tex = null; }
    if (m && m.idx && m.idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
      g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      let mat;
      if (m.tex && m.uv) {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
        const t = new THREE.Texture(m.tex); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this._tex = t;
        mat = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
      } else {
        g.setAttribute('color', new THREE.Uint8BufferAttribute(m.col, 3, true));
        mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      }
      const mesh = new THREE.Mesh(g, mat); mesh.userData.kind = kind;
      this.groups.surf.add(mesh);
      if (!this.items.length && !Object.keys(this.ptSample).length) {
        const P = []; for (let i = 0; i < m.pos.length; i += 3 * Math.max(1, Math.floor(m.pos.length / 3 / 3000))) P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]]);
        this.ptSample.surf = P; this.extent = extentOf(P).size;
      }
    } else delete this.ptSample.surf;
    if (!this.userMoved) this.fit();
    this.render();
  }
  // titik identifikasi (penanda merah muda + garis tegak) — null = hapus
  setPin(p, label) {
    this._clear('pin'); this.pin = p ? { p, label } : null;
    if (p) {
      const s = this.extent * 0.012;
      const m = new THREE.Mesh(new THREE.SphereGeometry(s * 0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf472b6, depthTest: false }));
      m.position.set(p[0], p[1], p[2]); m.renderOrder = 10; this.groups.pin.add(m);
      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p[0], p[1], p[2]), new THREE.Vector3(p[0], p[1], p[2] + s * 6)]);
      const l = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf472b6, depthTest: false })); l.renderOrder = 10; this.groups.pin.add(l);
    }
    this.render();
  }
  pick(e) {
    if (!this.show.cams) return undefined;
    const r = this.renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 14;
    for (const c of this.items) { const s = this._screen(c.c); if (!s) continue; const d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = c.name; } }
    return best;
  }
  _labels() {
    const out = [];
    if (this.show.gcp) for (const g of this.gcps) { const s = this._screen([g.c[0], g.c[1], g.c[2] + this.extent * 0.025]); if (s) out.push(`<span class="ws-lbl gcp${g.active ? ' on' : ''}" style="left:${s[0]}px;top:${s[1]}px">${esc(g.name)}</span>`); }
    if (this.pin && this.pin.label) { const s = this._screen([this.pin.p[0], this.pin.p[1], this.pin.p[2] + this.extent * 0.012 * 6]); if (s) out.push(`<span class="ws-lbl pin" style="left:${s[0]}px;top:${s[1]}px">${esc(this.pin.label)}</span>`); }
    for (const n of this.sel) { const c = this.items.find(x => x.name === n); if (!c || this.sel.size > 3) continue; const s = this._screen(c.c); if (s) out.push(`<span class="ws-lbl cam" style="left:${s[0]}px;top:${s[1]}px">${esc(n)}</span>`); }
    this.labels.innerHTML = out.join('');
  }
  destroy() { if (this._tex) this._tex.dispose(); this.ro.disconnect(); this.controls.dispose(); for (const k in this.groups) this._clear(k); this.renderer.dispose(); this.renderer.domElement.remove(); this.labels.remove(); this.svg.remove(); }
}
function bboxOf(P) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of P) { if (!p || !isFinite(p[0])) continue; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2]; }
  return isFinite(x0) ? { x0, y0, z0, x1, y1, z1 } : { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
}
function extentOf(P) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of P) { if (!p || !isFinite(p[0])) continue; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  if (!isFinite(x0)) return { cx: 0, cy: 0, minz: 0, maxz: 0, size: 100 };
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, minz: z0, maxz: z1, size: Math.max(10, x1 - x0, y1 - y0, (z1 - z0) * 2) };
}
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
