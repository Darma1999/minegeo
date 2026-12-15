// MineGeo — Pengolah Foto Udara: RUANG KERJA proyek, tata letak bergaya Metashape (Agisoft) yang akrab bagi juru ukur:
//   kiri  : status & progres, pohon Ruang kerja (Kamera, Penanda/GCP, Titik ikat, Awan titik, DSM/DTM, Ortofoto), hasil
//   tengah: tab Model (3D: posisi & arah kamera, titik ikat, awan titik rapat, GCP) · Ortho (ortofoto / DSM / DTM +
//           posisi foto) · Foto (foto penuh, penanda GCP: klik untuk menandai, perkiraan posisi dari hasil penyelarasan)
//   bawah : panel Foto (thumbnail, kualitas, aktif/nonaktif, status selaras) · Referensi (kamera + galat GPS, GCP) · Konsol
// Hasil antara ODM (penyelarasan, awan titik, ortofoto, DEM) dimuat otomatis begitu ditulis ODM, jadi hasil terlihat
// selama pengolahan, bukan hanya angka progres. Semua data dibaca dari folder proyek; ODM tidak disentuh.
import OC from '../../photogram/odmcore.js';
import CR from '../../photogram/crs.js';
import { openRefDialog } from './pgref.js';
import { readExif } from './camera.js';
import { latLonToUTM, utmToLatLon } from './io.js';
import { toast, message, esc } from './ui.js';
import { t as tr, trS, numLoc } from './i18n.js';
import { ModelView } from './pgmodel.js';
import { PhotoViewer, OrthoViewer, analyzePhoto, rasterPreview, isJpeg } from './pgimage.js';

const nf = (v, d = 0) => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(numLoc(), { minimumFractionDigits: d, maximumFractionDigits: d });
const $ = (s, r = document) => r.querySelector(s);
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const LS = (k, d) => { try { const v = localStorage.getItem('mg-pgws-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('mg-pgws-' + k, JSON.stringify(v)); } catch { } };

// ctx: { pg, api, statusHTML(p), outputsHTML(p), stagesHTML(p) }
export function createWorkspace(host, ctx) {
  const pg = ctx.pg;
  const W = {
    id: null, p: null, photos: [], by: new Map(), ws: null, files: {}, recon: null, reconKey: '', denseKey: '', dense: null,
    ref: null, zone: null, sel: new Set(), cur: null, gcpAct: '', mark: true,
    ctab: LS('ctab', 'model'), btab: LS('btab', 'photos'), filter: 'all', sort: 'name', tsize: LS('tsize', 'm'),
    layer: LS('layer', 'ortho'), layers: {}, layerKey: {}, show: LS('show', { cams: true, sparse: true, dense: true, gcp: true, path: true, oPhotos: true, oGcp: true }),
    thumbs: new Map(), analyzing: null, closed: false, lastFiles: 0, gcpSaveT: 0, metaDirty: {}, logKey: ''
  };
  let model = null, photoV = null, orthoV = null;

  // ---------------- kerangka ----------------
  host.classList.add('ws-host');
  host.innerHTML = `<div class="ws">
    <aside class="ws-left">
      <div class="ws-lhead"><button class="ib" data-w="list" title="Daftar proyek">☰</button><b id="wsName" data-noi18n></b><span id="wsBadge" class="pg-badge"></span></div>
      <div id="wsStatus" class="ws-sec"></div>
      <div class="ws-sec"><h3>Ruang kerja proyek</h3><div id="wsTree" class="ws-tree"></div></div>
      <div id="wsOut"></div>
      <div id="wsStages" class="ws-sec"></div>
    </aside>
    <section class="ws-main">
      <div class="ws-tabs" id="wsCTabs">
        <button data-w="ctab" data-t="model">Model</button><button data-w="ctab" data-t="ortho">Ortho</button><button data-w="ctab" data-t="photo">Foto</button>
        <span class="ws-tools" id="wsCTools"></span>
      </div>
      <div class="ws-view">
        <div class="ws-pane" data-pane="model"></div><div class="ws-pane" data-pane="ortho"></div><div class="ws-pane" data-pane="photo"></div>
        <div class="ws-info" id="wsInfo"></div><div class="ws-busy" id="wsBusy"></div>
      </div>
      <div class="ws-split" id="wsSplit" title="Seret untuk mengubah tinggi panel"></div>
      <div class="ws-bottom" id="wsBottom">
        <div class="ws-tabs" id="wsBTabs">
          <button data-w="btab" data-t="photos">Foto</button><button data-w="btab" data-t="ref">Referensi</button><button data-w="btab" data-t="console">Konsol</button>
          <span class="ws-tools" id="wsBTools"></span>
        </div>
        <div class="ws-bbody" id="wsBBody"></div>
      </div>
    </section>
  </div>`;
  const el = (id) => host.querySelector('#' + id);
  el('wsBottom').style.height = LS('bh', 280) + 'px';

  // ---------------- data proyek ----------------
  async function open(id, p) {
    W.id = id; W.p = p;
    el('wsName').textContent = p.name;
    const d = await pg.wsGet(id);
    if (!d || d.ok === false) { toast((d && d.error) || tr('Ruang kerja proyek tidak dapat dibaca'), 'error'); return; }
    W.ws = d.ws; W.files = d.files || {}; W.dirty = d.dirty; W.runs = d.runs;
    W.photos = d.photos.map(x => ({ ...x, meta: d.ws.meta[x.name] || null }));
    W.by = new Map(W.photos.map(x => [x.name, x]));
    rateAll(); positions();
    renderAll();
    readExifAll().then(() => { flushMeta(); positions(); refreshViews(); renderBottom(); analyzeAll(); loadRefRes(); });
    loadArtifacts(true);
  }
  function update(p, force) {
    if (!p || p.id !== W.id) return;
    const prev = W.p; W.p = p;
    renderLeft();
    if (W.btab === 'console') renderConsole();
    const now = Date.now();
    const statusChanged = !prev || prev.status !== p.status || (prev.progress || {}).stage !== (p.progress || {}).stage;
    if (force || statusChanged || (p.status === 'berjalan' && now - W.lastFiles > 4000)) loadArtifacts(false);
    if (statusChanged) { renderTree(); renderBottom(); }
  }

  // EXIF (posisi GPS, kamera) — dibaca sekali lalu disimpan di workspace.json
  async function readExifAll() {
    const need = W.photos.filter(x => !x.meta || !x.meta.exif);
    let n = 0;
    const work = async (x) => {
      try { const h = await pg.head(x.path, 196608); const e = h && h.length ? readExif(h) : {}; x.meta = { ...(x.meta || {}), exif: pick(e) }; W.metaDirty[x.name] = x.meta; } catch { x.meta = { ...(x.meta || {}), exif: {} }; }
      if (++n % 25 === 0) { busy(tr('Membaca posisi GPS foto {a}/{b}…', { a: n, b: need.length })); }
    };
    const q = [...need]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length && !W.closed) await work(q.shift()); }));
    busy('');
    flushMeta();
  }
  const pick = (e) => { const o = {}; for (const k of ['lat', 'lon', 'alt', 'w', 'h', 'focal35', 'make', 'model', 'GimbalYawDegree', 'FlightYawDegree', 'AbsoluteAltitude', 'RelativeAltitude']) if (e[k] !== undefined) o[k] = e[k]; return o; };
  function flushMeta() {
    const m = W.metaDirty; if (!Object.keys(m).length || W.closed) return;
    W.metaDirty = {};
    pg.wsSave(W.id, { meta: m }).catch(() => { });
  }
  // kualitas foto + thumbnail: dikerjakan bertahap di latar (2 foto sekaligus), hasil disimpan di folder proyek
  async function analyzeAll() {
    if (W.analyzing) return;
    const id = W.id;
    const list = W.photos.filter(x => isJpeg(x.name));
    W.analyzing = { done: 0, total: list.length };
    let since = 0;
    const work = async (x) => {
      try {
        const cached = await pg.thumbGet(id, x.name);
        if (cached && cached.length && x.meta && x.meta.stats) setThumb(x, cached);
        else {
          const r = await analyzePhoto(pg, x.path);
          if (W.closed || W.id !== id) return;
          x.meta = { ...(x.meta || {}), stats: r.stats }; W.metaDirty[x.name] = x.meta;
          setThumb(x, r.thumb); pg.thumbPut(id, x.name, r.thumb).catch(() => { });
        }
      } catch { /* foto rusak / bukan JPG */ }
      W.analyzing.done++;
      if (++since >= 12) { since = 0; rateAll(); if (W.btab === 'photos') renderBottom(true); flushMeta(); }
      renderBTools();
    };
    const q = [...list]; await Promise.all(Array.from({ length: 2 }, async () => { while (q.length && !W.closed && W.id === id) await work(q.shift()); }));
    if (W.closed || W.id !== id) return;
    W.analyzing = null; rateAll(); flushMeta(); renderBottom(); renderTree();
  }
  function setThumb(x, bytes) {
    if (W.thumbs.has(x.name)) URL.revokeObjectURL(W.thumbs.get(x.name));
    W.thumbs.set(x.name, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })));
    const img = host.querySelector(`.ws-tile[data-ph="${cssq(x.name)}"] .ws-thumb`);
    if (img && !img.querySelector('img')) img.insertAdjacentHTML('afterbegin', `<img src="${W.thumbs.get(x.name)}" alt="">`);
  }
  function rateAll() {
    const q = OC.rateQuality(W.photos.map(x => x.meta && x.meta.stats ? x.meta.stats.sharp : NaN));
    W.photos.forEach((x, i) => { x.q = q[i]; const e = (x.meta && x.meta.exif) || {}; x.flags = OC.photoFlags({ q: x.q, stats: x.meta && x.meta.stats, lat: e.lat, lon: e.lon }); });
  }

  // ---------------- koordinat: ENU (model 3D) & UTM (ortho) ----------------
  function positions() {
    const gps = W.photos.filter(x => { const e = x.meta && x.meta.exif; return e && isFinite(e.lat) && isFinite(e.lon) && !(e.lat === 0 && e.lon === 0); });
    if (W.recon && W.recon.ref) W.ref = W.recon.ref;
    else if (gps.length) { const alts = gps.map(x => x.meta.exif.alt).filter(isFinite); W.ref = { lat: gps[0].meta.exif.lat, lon: gps[0].meta.exif.lon, alt: alts.length ? Math.min(...alts) - 100 : 0 }; }
    const crs = (W.files.crs && W.files.crs.zone) ? W.files.crs : gcpCrs();
    if (crs && crs.zone) W.zone = { zone: crs.zone, south: !!crs.south };
    else if (gps.length) { const u = latLonToUTM(gps[0].meta.exif.lat, gps[0].meta.exif.lon); W.zone = { zone: u[2], south: gps[0].meta.exif.lat < 0 }; }
    for (const x of W.photos) {
      const e = x.meta && x.meta.exif;
      x.enu = x.utm = null;
      if (!e || !isFinite(e.lat) || !isFinite(e.lon) || (e.lat === 0 && e.lon === 0)) continue;
      if (W.ref) x.enu = OC.llaToEnu(e.lat, e.lon, isFinite(e.alt) ? e.alt : W.ref.alt + 100, W.ref);
      if (W.zone) { const u = latLonToUTM(e.lat, e.lon, W.zone.zone); x.utm = [u[0], W.zone.south && u[1] < 5e6 && e.lat >= 0 ? u[1] + 1e7 : u[1]]; }
    }
  }
  const gcpCrs = () => W.ws && W.ws.gcp && W.ws.gcp.crs ? OC.parseSrsHeader(W.ws.gcp.crs) : null;
  // titik GCP → { utm: [x,y], enu: [e,n,u] } (bila sistem koordinat dikenal; CRS apa pun dari katalog / proj4 / WKT)
  // Tinggi: bila pengaturan referensi aktif dipakai tinggi yang dikirim ke ODM (sistem tinggi hasil), selain itu Z apa adanya.
  function gcpPos(g) {
    const c = gcpCrs(); if (!c) return null;
    let lat, lon;
    if (c.zone) { [lat, lon] = utmToLatLon(g.x, g.y, c.zone, c.south); }
    else { try { const ll = CR.toLatLon(W.ws.gcp.crs, g.x, g.y); lat = ll.lat; lon = ll.lon; } catch { return null; } }
    if (!isFinite(lat) || !isFinite(lon)) return null;
    const rz = W.refRes && W.refRes.gz.get(g.name);
    const z = rz != null && isFinite(rz) ? rz : g.z;
    const out = { lla: [lat, lon, z] };
    if (W.ref) out.enu = OC.llaToEnu(lat, lon, z, W.ref);
    if (W.zone) { if (c.zone === W.zone.zone) out.utm = [g.x, g.y]; else { const u = latLonToUTM(lat, lon, W.zone.zone); out.utm = [u[0], u[1]]; } }
    return out;
  }

  // ---------------- hasil antara ODM ----------------
  async function loadArtifacts(first) {
    if (!W.id) return;
    W.lastFiles = Date.now();
    const f = await pg.files(W.id); if (!f || f.ok === false || W.closed) return;
    W.files = f;
    const rf = f.topo || f.recon;
    const rk = rf ? rf.mtime + ':' + rf.size : '';
    if (rk !== W.reconKey) { W.reconKey = rk; if (rk) { W.reconP = loadRecon(); await W.reconP; } else { W.recon = null; positions(); refreshViews(); } }
    const dk = f.dense ? f.dense.mtime + ':' + f.dense.size : '';
    if (dk !== W.denseKey) { W.denseKey = dk; W.dense = null; if (dk && W.show.dense) loadDense(); else if (model) model.setPoints('dense', null); }
    for (const k of ['ortho', 'dsm', 'dtm']) { const key = f[k] ? f[k].mtime + ':' + f[k].size : ''; if (key !== W.layerKey[k]) { W.layerKey[k] = key; if (W.layers[k] && W.layers[k].bmp) W.layers[k].bmp.close(); W.layers[k] = null; } }
    if (W.ctab === 'ortho') loadLayer();
    renderTree();
    if (first) renderCTools();
  }
  async function loadRecon() {
    busy(tr('Memuat hasil penyelarasan foto (OpenSfM)…'));
    try {
      // ODM 3.x: versi ENU (topocentric) bila ada — model 3D memakai ENU terhadap reference_lla
      const u8 = await pg.readBin((W.files.topo || W.files.recon).path, 900e6);
      if (!u8 || u8.ok === false) throw new Error(u8 && u8.error);
      let ref = null;
      if (W.files.ref) { const r = await pg.readBin(W.files.ref.path, 1e6); try { ref = JSON.parse(new TextDecoder().decode(r)); } catch { } }
      await new Promise(r => setTimeout(r, 0));
      const data = JSON.parse(new TextDecoder().decode(u8));
      W.recon = OC.parseReconstruction(data, { ref, maxPts: 400000 });
    } catch (e) { W.recon = null; console.warn('recon', e); }
    busy('');
    positions(); refreshViews(); renderTree(); renderBottom();
  }
  async function loadDense() {
    if (!W.files.dense || W.denseLoading) return;
    W.denseLoading = true; busy(tr('Memuat awan titik rapat…'));
    try {
      // tunggu rekonstruksi selesai dimuat: W.ref (titik acuan ENU) baru benar sesudahnya — dulu Z awan titik bisa meleset ±50 m
      if (W.reconP) await W.reconP;
      const u8 = await pg.readBin(W.files.dense.path, 1.5e9);
      if (!u8 || u8.ok === false) throw new Error(u8 && u8.error);
      const h = OC.parsePlyHeader(u8), r = OC.plyPoints(u8, h, 1.5e6);
      // ODM 3.x menulis awan titik di sistem UTM − offset (coords.txt) bila rekonstruksi bergeoreferensi
      // (ada reconstruction.topocentric.json) → ubah ke ENU model. Versi lama / tanpa GPS: sudah ENU.
      if (W.ref && r.n && W.files.crs && W.files.crs.zone) {
        const cams = W.photos.filter(x => x.enu);
        const cx = cams.length ? cams.reduce((a, x) => a + x.enu[0], 0) / cams.length : 0;
        const off = W.files.offset || [0, 0];
        if (W.files.topo || Math.abs(r.points[0] - cx) > 50000) utmToEnuPts(r.points, Math.abs(r.points[0]) > 50000 ? [0, 0] : off, W.files.crs);
      }
      W.dense = r;
      if (model) model.setPoints('dense', r.points, r.colors);
    } catch (e) { console.warn('dense', e); W.dense = { error: String(e.message || e) }; }
    W.denseLoading = false; busy(''); renderTree();
  }
  // titik UTM(−offset) → ENU, dihitung tepat pada kisi 33×33 lalu interpolasi bilinear (cepat untuk jutaan titik, galat < 1 mm)
  function utmToEnuPts(P, off, crs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const N = 32, dx = (x1 - x0) / N || 1, dy = (y1 - y0) / N || 1, G = new Float64Array((N + 1) * (N + 1) * 3);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const [lat, lon] = utmToLatLon(x0 + i * dx + off[0], y0 + j * dy + off[1], crs.zone, crs.south);
      const e = OC.llaToEnu(lat, lon, 0, W.ref), k = 3 * (j * (N + 1) + i);
      G[k] = e[0]; G[k + 1] = e[1]; G[k + 2] = e[2];
    }
    for (let p = 0; p < P.length; p += 3) {
      const fx = Math.min(N - 1e-9, Math.max(0, (P[p] - x0) / dx)), fy = Math.min(N - 1e-9, Math.max(0, (P[p + 1] - y0) / dy));
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, z = P[p + 2];
      const a = 3 * (j * (N + 1) + i), b = a + 3, c = a + 3 * (N + 1), d = c + 3;
      for (let q = 0; q < 3; q++) {
        const g = (G[a + q] * (1 - u) + G[b + q] * u) * (1 - v) + (G[c + q] * (1 - u) + G[d + q] * u) * v;
        P[p + q] = q === 2 ? g + z : g;
      }
    }
  }
  async function loadLayer() {
    const k = W.layer; if (k === 'none' || !W.files[k] || W.layers[k] || W.layerLoading) { if (orthoV) orthoV.render(); return; }
    W.layerLoading = true; busy(tr('Memuat {k}…', { k: { ortho: tr('ortofoto'), dsm: 'DSM', dtm: 'DTM' }[k] }));
    try {
      W.layers[k] = await rasterPreview(W.files[k].path, ctx.api, k, 2048);
      if (W.layers[k].crs && W.layers[k].crs.zone && !(W.zone && W.zone.zone === W.layers[k].crs.zone)) { W.zone = { zone: W.layers[k].crs.zone, south: W.layers[k].crs.south }; positions(); }
      if (orthoV && !W.orthoFitted) { W.orthoFitted = true; orthoV.fit(); }
    } catch (e) { W.layers[k] = { error: String(e.message || e) }; toast(tr('Gagal membaca {k}', { k: k.toUpperCase() }) + ': ' + (e.message || e), 'error'); }
    W.layerLoading = false; busy('');
    if (orthoV) orthoV.render();
  }

  // ---------------- tampilan tengah ----------------
  function ensureView(t) {
    const pane = host.querySelector(`.ws-pane[data-pane="${t}"]`);
    if (t === 'model' && !model) {
      try {
        model = new ModelView(pane, { onPick: (n, e) => pickPhoto(n, e), onOpen: (n) => openPhoto(n) });
        for (const k of ['cams', 'sparse', 'dense', 'gcp', 'path']) model.setVisible(k, W.show[k] !== false);
      } catch (e) { pane.innerHTML = `<p class="pg-err" style="padding:20px">${esc(tr('Tampilan 3D tidak tersedia (WebGL)'))}: ${esc(e.message || e)}</p>`; model = null; }
      refreshModel(); if (W.dense && W.dense.points) model && model.setPoints('dense', W.dense.points, W.dense.colors); else if (W.show.dense) loadDense();
    }
    if (t === 'ortho' && !orthoV) {
      orthoV = new OrthoViewer(pane, {
        getLayer: () => W.layer !== 'none' && W.layers[W.layer] && W.layers[W.layer].bmp ? W.layers[W.layer] : null,
        getPhotos: () => W.show.oPhotos === false ? [] : W.photos.filter(x => x.utm).map(x => ({ name: x.name, x: x.utm[0], y: x.utm[1], sel: W.sel.has(x.name), on: x.on, aligned: aligned(x) })),
        getGcps: () => W.show.oGcp === false ? [] : gcpList().map(g => ({ ...g, ...(gcpPos(g) || {}) })).filter(g => g.utm).map(g => ({ name: g.name, x: g.utm[0], y: g.utm[1], on: g.on, active: g.name === W.gcpAct })),
        onPick: (n, e) => pickPhoto(n, e), onInfo: (s) => info(s)
      });
      setTimeout(() => { orthoV.fit(); }, 30);
    }
    if (t === 'photo' && !photoV) {
      photoV = new PhotoViewer(pane, {
        getMarks: () => { if (!W.cur) return []; const out = []; for (const g of gcpList()) { const xy = ((W.ws.gcp.marks || {})[g.name] || {})[W.cur]; if (xy) out.push({ name: g.name, xy, on: g.on, active: g.name === W.gcpAct }); } return out; },
        getEstimates: () => estimates(W.cur).filter(e => !(((W.ws.gcp.marks || {})[e.name] || {})[W.cur])),
        onPlace: (xy) => placeMark(xy),
        onInfo: (s) => info(s)
      });
    }
  }
  function setCTab(t) {
    W.ctab = t; LSset('ctab', t);
    host.querySelectorAll('#wsCTabs [data-w="ctab"]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    host.querySelectorAll('.ws-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
    ensureView(t);
    if (t === 'ortho') loadLayer();
    if (t === 'model' && model) model.resize();
    renderCTools(); info('');
  }
  const aligned = (x) => W.recon ? !!W.recon.shots[x.name] : null;
  const alignDone = () => !!(W.recon && W.p && W.p.progress && (W.p.progress.done || []).includes('opensfm'));
  function refreshModel() {
    if (!model) return;
    const cams = [];
    for (const x of W.photos) {
      const s = W.recon && W.recon.shots[x.name];
      const e = (x.meta && x.meta.exif) || {};
      if (s) { const cam = W.recon.cameras[s.cam] || {}; cams.push({ name: x.name, c: s.c, R: s.R, aligned: true, on: x.on, w: cam.width, h: cam.height, f: cam.focal || cam.focal_x }); }
      else if (x.enu) cams.push({ name: x.name, c: x.enu, R: null, yaw: e.FlightYawDegree ?? e.GimbalYawDegree ?? null, aligned: !W.recon, on: x.on, w: e.w, h: e.h, f: e.focal35 ? e.focal35 / 36 : 0.85 });
    }
    model.sel = new Set(W.sel);
    model.setCameras(cams);
    model.setPoints('sparse', W.recon ? W.recon.points : null, W.recon ? W.recon.colors : null);
    model.setGcps(gcpList().map(g => ({ g, p: gcpPos(g) })).filter(o => o.p && o.p.enu).map(o => ({ name: o.g.name, c: o.p.enu, on: o.g.on, active: o.g.name === W.gcpAct })));
  }
  function refreshViews() { refreshModel(); if (orthoV) orthoV.render(); if (photoV) photoV.render(); }

  // ---------------- foto terpilih / dibuka ----------------
  function pickPhoto(name, e) {
    if (!name) { W.sel.clear(); }
    else if (e && (e.ctrlKey || e.metaKey)) { if (W.sel.has(name)) W.sel.delete(name); else W.sel.add(name); }
    else if (e && e.shiftKey && W.anchor) { const L = visiblePhotos().map(x => x.name), a = L.indexOf(W.anchor), b = L.indexOf(name); if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) W.sel.add(L[i]); }
    else { W.sel = new Set([name]); }
    if (name) W.anchor = name;
    syncSel();
    if (name && W.btab === 'photos') { const t = host.querySelector(`.ws-tile[data-ph="${cssq(name)}"], tr[data-ph="${cssq(name)}"]`); if (t) t.scrollIntoView({ block: 'nearest' }); }
  }
  function syncSel() {
    host.querySelectorAll('[data-ph]').forEach(t => t.classList.toggle('sel', W.sel.has(t.dataset.ph)));
    if (model) model.setSelection([...W.sel]);
    if (orthoV) orthoV.render();
    renderBTools();
  }
  async function openPhoto(name) {
    const x = W.by.get(name); if (!x) return;
    W.cur = name; W.sel = new Set([name]); syncSel();
    setCTab('photo');
    await photoV.show(pg, x);
    // GCP aktif: arahkan ke penanda / perkiraan posisinya
    if (W.gcpAct && photoV.bmp) {
      const xy = ((W.ws.gcp.marks || {})[W.gcpAct] || {})[name] || (estimates(name).find(e => e.name === W.gcpAct) || {}).xy;
      if (xy) { const r = host.querySelector('.ws-pane[data-pane="photo"]').getBoundingClientRect(); photoV.zoomTo(xy, Math.max(0.25, Math.min(1, r.width / photoV.bmp.width * 3))); }
    }
    renderCTools();
  }
  function stepPhoto(d) {
    const L = visiblePhotos(); if (!L.length) return;
    let i = L.findIndex(x => x.name === W.cur); i = i < 0 ? 0 : (i + d + L.length) % L.length;
    openPhoto(L[i].name);
  }

  // ---------------- GCP ----------------
  const gcpList = () => (W.ws && W.ws.gcp && W.ws.gcp.points) || [];
  const markCount = (g) => Object.values((W.ws.gcp.marks || {})[g.name] || {}).filter(Boolean).length;
  // perkiraan posisi GCP di foto (proyeksi lewat kamera hasil penyelarasan)
  function estimates(name) {
    if (!name || !W.recon) return [];
    const s = W.recon.shots[name]; if (!s) return [];
    const cam = W.recon.cameras[s.cam];
    const out = [];
    for (const g of gcpList()) { if (g.on === false) continue; const p = gcpPos(g); if (!p || !p.enu) continue; const q = OC.projectPoint(p.enu, s, cam); if (q && q[2]) out.push({ name: g.name, xy: [q[0], q[1]] }); }
    return out;
  }
  // foto yang kemungkinan memuat GCP: proyeksi kamera (bila sudah selaras) atau jarak posisi GPS foto
  function gcpPhotos(gname) {
    const g = gcpList().find(x => x.name === gname); if (!g) return [];
    const p = gcpPos(g);
    const marked = Object.keys((W.ws.gcp.marks || {})[gname] || {});
    const set = new Map(marked.map(n => [n, -1]));
    if (p && p.enu && W.recon) {
      for (const x of W.photos) { const s = W.recon.shots[x.name]; if (!s) continue; const q = OC.projectPoint(p.enu, s, W.recon.cameras[s.cam]); if (q && q[2]) { const cam = W.recon.cameras[s.cam]; const d = Math.hypot(q[0] - cam.width / 2, q[1] - cam.height / 2); if (!set.has(x.name)) set.set(x.name, d); } }
    } else if (p && p.utm) {
      const c = OC.gcpCandidates({ x: p.utm[0], y: p.utm[1], z: g.z }, W.photos.filter(x => x.utm).map(x => ({ name: x.name, x: x.utm[0], y: x.utm[1], alt: x.meta.exif.alt, f35: x.meta.exif.focal35 })));
      for (const k of c) if (k.likely && !set.has(k.name)) set.set(k.name, k.d);
    }
    return [...set.entries()].sort((a, b) => a[1] - b[1]).map(e => e[0]);
  }
  function placeMark(xy) {
    if (!W.cur) return;
    if (!W.gcpAct) { toast(tr('Pilih GCP di kotak "Tandai GCP" (atau di tab Referensi) lalu klik posisinya di foto'), 'warn'); return; }
    const m = W.ws.gcp.marks || (W.ws.gcp.marks = {});
    (m[W.gcpAct] = m[W.gcpAct] || {})[W.cur] = [Math.round(xy[0] * 100) / 100, Math.round(xy[1] * 100) / 100];
    saveGcp(); photoV.render(); renderBottomSoft();
  }
  function unmark(gname, photo) {
    const m = (W.ws.gcp.marks || {})[gname]; if (!m || !m[photo]) return;
    delete m[photo]; saveGcp(); if (photoV) photoV.render(); renderBottomSoft();
  }
  function saveGcp() {
    clearTimeout(W.gcpSaveT);
    W.gcpSaveT = setTimeout(async () => {
      const r = await pg.wsSave(W.id, { gcp: W.ws.gcp });
      if (r && r.ok === false) toast(r.error, 'error');
      else if (r && r.dirty) W.dirty = true;
      renderTree(); renderLeft();
      loadRefRes();
    }, 400);
    refreshModel(); if (orthoV) orthoV.render();
  }
  async function importGcp() {
    const f = await pg.pickFile(tr('Pilih berkas koordinat GCP (CSV / TXT: nama, X, Y, Z) atau gcp_list.txt'), [{ name: 'GCP', extensions: ['csv', 'txt'] }]); if (!f) return;
    const t = await pg.readText(f); if (typeof t !== 'string') { toast((t && t.error) || tr('Berkas tidak dapat dibaca'), 'error'); return; }
    let points, marks = {}, crs = null, errors = [];
    const first = t.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'));
    const looksList = first.length > 1 && first[1].trim().split(/\s+/).length >= 6 && first[1].trim().split(/\s+/).slice(0, 5).every(v => isFinite(+v));
    if (looksList) { const g = OC.parseGcp(t, W.photos.map(x => x.name)); const r = OC.gcpFromList(g); points = r.points; marks = r.marks; crs = g.crs; errors = g.errors; }
    else { const r = OC.parseGcpCoords(t); points = r.points; crs = r.crs; errors = r.errors; }
    if (!points.length) { toast(tr('Tidak ada titik GCP di berkas ini') + (errors[0] ? ': ' + tr(errors[0]) : ''), 'error'); return; }
    let crsText = crs ? crs.text : (W.ws.gcp.crs || '');
    if (!crsText) {
      const def = W.zone ? `WGS84 UTM ${W.zone.zone}${W.zone.south ? 'S' : 'N'}` : 'WGS84 UTM 50S';
      const body = document.createElement('div');
      body.innerHTML = `<p>${esc(tr('Berkas tidak menyebut sistem koordinat. Koordinat GCP memakai sistem apa?'))}</p><input id="gcpCrsIn" list="gcpCrsList" style="width:100%" value="${esc(def)}" data-noi18n><datalist id="gcpCrsList">${CR.CATALOG.map(c => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</datalist><p class="muted small">${esc(tr('Contoh: WGS84 UTM 50S · EPSG:32750 · EPSG:23839 (DGN95 TM-3 51.1) · EPSG:9491 (SRGI2013 UTM 51S) · EPSG:4326 (lintang/bujur) · string proj4.'))}</p>`;
      const ok = await message(tr('Sistem koordinat GCP'), '', { body, buttons: [{ label: 'Batal', value: null }, { label: 'OK', primary: true, value: 1 }] });
      if (!ok) return;
      crsText = (body.querySelector('#gcpCrsIn').value || '').trim();
    }
    // gabung: titik dengan nama sama diperbarui, penanda lama dipertahankan
    const cur = W.ws.gcp;
    for (const p of points) { const i = cur.points.findIndex(q => q.name === p.name); if (i >= 0) cur.points[i] = { ...cur.points[i], ...p }; else cur.points.push(p); }
    for (const [g, m] of Object.entries(marks)) cur.marks[g] = { ...(cur.marks[g] || {}), ...m };
    cur.crs = crsText;
    positions(); saveGcp(); renderBottom(); renderTree();
    toast(tr('{n} titik GCP diimpor', { n: points.length }) + (errors.length ? ' · ' + tr('{n} baris dilewati', { n: errors.length }) : ''), errors.length ? 'warn' : 'ok');
    if (!W.gcpAct && cur.points.length) setGcpAct(cur.points[0].name, false);
  }
  function setGcpAct(name, go = true) {
    W.gcpAct = name || '';
    if (W.gcpAct) { W.filter = 'gcp'; }
    else if (W.filter === 'gcp') W.filter = 'all';
    refreshModel(); if (orthoV) orthoV.render(); if (photoV) photoV.render();
    renderBottom(); renderCTools();
    if (go && W.gcpAct) { const L = gcpPhotos(W.gcpAct); if (L.length) openPhoto(L[0]); else toast(tr('Belum ada foto yang diperkirakan memuat {g} — periksa koordinat & sistem koordinat GCP', { g: W.gcpAct }), 'warn'); }
  }

  // ---------------- daftar foto (filter / urut) ----------------
  function visiblePhotos() {
    let L = W.photos;
    const f = W.filter;
    if (f === 'on') L = L.filter(x => x.on);
    else if (f === 'off') L = L.filter(x => !x.on);
    else if (f === 'bad') L = L.filter(x => x.flags && x.flags.length);
    else if (f === 'na') L = L.filter(x => alignDone() && !aligned(x));
    else if (f === 'sel') L = L.filter(x => W.sel.has(x.name));
    else if (f === 'gcp') { if (W.gcpAct) { const ord = gcpPhotos(W.gcpAct); const r = new Map(ord.map((n, i) => [n, i])); L = L.filter(x => r.has(x.name)).sort((a, b) => r.get(a.name) - r.get(b.name)); return L; } }
    L = [...L];
    if (W.sort === 'q') L.sort((a, b) => (a.q ?? 2) - (b.q ?? 2) || natural(a.name, b.name));
    else if (W.sort === 'err') L.sort((a, b) => (camErr(b) ?? -1) - (camErr(a) ?? -1));
    else L.sort((a, b) => natural(a.name, b.name));
    return L;
  }
  // galat posisi kamera: hasil penyelarasan vs GPS foto (m)
  function camErrV(x) { const s = W.recon && W.recon.shots[x.name]; if (!s || !x.enu) return null; return [s.c[0] - x.enu[0], s.c[1] - x.enu[1], s.c[2] - x.enu[2]]; }
  function camErr(x) { const v = camErrV(x); return v ? Math.hypot(v[0], v[1], v[2]) : null; }

  // ---------------- render ----------------
  function renderAll() { renderLeft(); renderTree(); setCTab(W.ctab); setBTab(W.btab); }
  function renderLeft() {
    const p = W.p; if (!p) return;
    const b = el('wsBadge'); b.textContent = tr(p.statusLabel || p.status); b.className = 'pg-badge ' + (ctx.badge[p.status] || '');
    el('wsStatus').innerHTML = ctx.statusHTML(p) + (W.dirty && p.status !== 'berjalan' && W.runs ? `<div class="pg-warn"><div>⚠ ${esc(tr('Foto / GCP diubah sesudah diproses — perubahan dipakai saat diproses ulang dari awal.'))}</div><div><button class="btn primary" data-a="start">${esc(tr('Proses ulang dengan perubahan'))}</button></div></div>` : '');
    const ok = el('wsOut'), spc = $('#spc', host) ? $('#spc', host).value : null;
    ok.innerHTML = ctx.outputsHTML(p);
    if (spc !== null && $('#spc', host)) $('#spc', host).value = spc;
    el('wsStages').innerHTML = p.status !== 'siap' && p.status !== 'menyiapkan' && p.status !== 'belumsiap' ? `<details ${LS('stg', true) ? 'open' : ''} data-w="stg"><summary>${esc(tr('Tahap ODM'))}</summary>${ctx.stagesHTML(p)}</details>` : '';
  }
  function treeItem(icon, label, info, state, act, extra = '') {
    return `<div class="ws-ti ${state}" ${act ? `data-w="tree" data-t="${act}"` : ''}><span class="ws-tic">${icon}</span><span class="ws-til">${esc(label)}</span><span class="ws-tin">${info}</span>${extra}</div>`;
  }
  function renderTree() {
    const p = W.p; if (!p || !W.ws) return;
    const pr = p.progress || {}, done = new Set(pr.done || []), cur = p.status === 'berjalan' ? pr.stage : null;
    const st = (stages, have) => have ? 'done' : stages.includes(cur) ? 'run' : 'wait';
    const nOn = W.photos.filter(x => x.on).length, nAl = W.recon ? W.recon.nShots : 0;
    const waitT = (stages) => stages.includes(cur) ? esc(tr('sedang dibuat…')) : esc(tr('menunggu'));
    const gc = gcpList(), used = gc.filter(g => g.on !== false && markCount(g) >= 3).length;
    const bad = W.photos.filter(x => x.flags && x.flags.includes('buram')).length;
    const f = W.files;
    el('wsTree').innerHTML = [
      treeItem('📷', tr('Kamera'), esc(tr('{a}/{b} aktif', { a: nOn, b: W.photos.length })) + (W.recon ? ' · ' + esc(tr('{n} selaras', { n: nAl })) : '') + (bad ? ` · <b class="q-bad">${esc(tr('{n} buram', { n: bad }))}</b>` : ''), 'done', 'cams'),
      treeItem('⚑', tr('Penanda (GCP)'), gc.length ? esc(tr('{a} titik · {b} siap', { a: gc.length, b: used })) : esc(tr('belum ada')), gc.length ? 'done' : 'wait', 'gcp'),
      treeItem('∴', tr('Titik ikat'), W.recon ? esc(tr('{n} titik', { n: nf(W.recon.nPts) })) : waitT(['opensfm']), st(['dataset', 'opensfm'], !!W.recon), 'sparse'),
      treeItem('⁘', tr('Awan titik rapat'), f.dense ? (W.dense && W.dense.n ? esc(tr('{n} titik', { n: nf(W.dense.total) })) : esc(tr('ada'))) : waitT(['openmvs', 'odm_filterpoints']), st(['openmvs', 'odm_filterpoints'], !!f.dense), 'dense'),
      treeItem('▦', 'DSM', f.dsm ? esc(tr('ada')) : (p.opts && p.opts.dsm === false ? esc(tr('tidak dibuat')) : waitT(['odm_dem'])), st(['odm_dem'], !!f.dsm), 'dsm'),
      treeItem('▦', 'DTM', f.dtm ? esc(tr('ada')) : (p.opts && p.opts.dtm === false ? esc(tr('tidak dibuat')) : waitT(['odm_dem'])), st(['odm_dem'], !!f.dtm), 'dtm'),
      treeItem('🗺', tr('Ortofoto'), f.ortho ? esc(tr('ada')) : waitT(['odm_orthophoto']), st(['odm_orthophoto'], !!f.ortho), 'ortho'),
      treeItem('📄', tr('Laporan'), f.report ? esc(tr('ada')) : waitT(['odm_report']), st(['odm_report'], !!f.report), f.report ? 'report' : '')
    ].join('');
  }
  function renderCTools() {
    const t = W.ctab, s = W.show;
    const ck = (k, label) => `<label class="ws-ck"><input type="checkbox" data-w="show" data-k="${k}" ${s[k] !== false ? 'checked' : ''}> ${esc(label)}</label>`;
    let h = '';
    if (t === 'model') h = ck('cams', tr('Kamera')) + ck('sparse', tr('Titik ikat')) + ck('dense', tr('Awan rapat')) + ck('gcp', 'GCP') + ck('path', tr('Jalur terbang')) + `<button class="btn sm" data-w="top">${esc(tr('Pandangan atas'))}</button><button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button>`;
    else if (t === 'ortho') {
      const opt = (k, l) => `<option value="${k}" ${W.layer === k ? 'selected' : ''} ${k !== 'none' && !W.files[k] ? 'disabled' : ''}>${esc(l)}</option>`;
      h = `<select data-w="layer">${opt('ortho', tr('Ortofoto'))}${opt('dsm', 'DSM')}${opt('dtm', 'DTM')}${opt('none', tr('Tanpa latar'))}</select>` + ck('oPhotos', tr('Posisi foto')) + ck('oGcp', 'GCP') + `<button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button>`;
    } else {
      const x = W.cur && W.by.get(W.cur);
      const gopt = gcpList().map(g => `<option value="${esc(g.name)}" ${g.name === W.gcpAct ? 'selected' : ''} data-noi18n>${esc(g.name)} (${markCount(g)})</option>`).join('');
      h = `<button class="btn sm" data-w="prev" title="Foto sebelumnya (←)">◀</button><button class="btn sm" data-w="next" title="Foto berikutnya (→)">▶</button>`
        + (x ? `<b class="ws-pn" data-noi18n>${esc(x.name)}</b>${x.q != null ? `<span class="ws-q ${qcls(x.q)}">${nf(x.q, 2)}</span>` : ''}<label class="ws-ck"><input type="checkbox" data-w="phon" ${x.on ? 'checked' : ''}> ${esc(tr('Aktif'))}</label>` : '')
        + `<span class="ws-sep"></span><label class="ws-ck">${esc(tr('Tandai GCP'))} <select data-w="gcpact"><option value="">—</option>${gopt}</select></label>`
        + (W.gcpAct && x && ((W.ws.gcp.marks || {})[W.gcpAct] || {})[x.name] ? `<button class="btn sm" data-w="unmark">${esc(tr('Hapus penanda'))}</button>` : '')
        + `<button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button>`;
    }
    el('wsCTools').innerHTML = h;
  }
  const qcls = (q) => q == null ? '' : q < OC.QUALITY_MIN ? 'q-bad' : q < 0.7 ? 'q-mid' : 'q-good';
  function setBTab(t) {
    W.btab = t; LSset('btab', t);
    host.querySelectorAll('#wsBTabs [data-w="btab"]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    renderBottom();
  }
  function renderBTools() {
    const t = W.btab;
    let h = '';
    if (t === 'photos') {
      const o = (v, l) => `<option value="${v}" ${W.filter === v ? 'selected' : ''}>${esc(l)}</option>`;
      const so = (v, l) => `<option value="${v}" ${W.sort === v ? 'selected' : ''}>${esc(l)}</option>`;
      const z = (v, l) => `<option value="${v}" ${W.tsize === v ? 'selected' : ''}>${esc(l)}</option>`;
      h = `<select data-w="filter">${o('all', tr('Semua foto'))}${o('on', tr('Aktif'))}${o('off', tr('Nonaktif'))}${o('bad', tr('Bermasalah (buram / gelap / tanpa GPS)'))}${o('na', tr('Tidak selaras'))}${o('sel', tr('Terpilih'))}${W.gcpAct ? o('gcp', tr('Foto yang memuat {g}', { g: W.gcpAct })) : ''}</select>`
        + `<select data-w="sort">${so('name', tr('Urut nama'))}${so('q', tr('Urut kualitas'))}${so('err', tr('Urut galat posisi'))}</select>`
        + `<select data-w="tsize">${z('s', tr('Kecil'))}${z('m', tr('Sedang'))}${z('l', tr('Besar'))}${z('list', tr('Rincian'))}</select>`
        + `<span class="ws-sep"></span><button class="btn sm" data-w="selbad">${esc(tr('Pilih foto buram'))}</button>`
        + `<button class="btn sm" data-w="off" ${W.sel.size ? '' : 'disabled'}>${esc(tr('Nonaktifkan'))}</button><button class="btn sm" data-w="on" ${W.sel.size ? '' : 'disabled'}>${esc(tr('Aktifkan'))}</button>`
        + `<span class="muted small">${W.sel.size ? esc(tr('{n} terpilih', { n: W.sel.size })) : ''}${W.analyzing ? ' · ' + esc(tr('menilai kualitas {a}/{b}', { a: W.analyzing.done, b: W.analyzing.total })) : ''}</span>`;
    } else if (t === 'ref') {
      const rf = W.ws.ref && W.ws.ref.on ? W.ws.ref : null;
      h = `<button class="btn sm ${rf ? 'primary' : ''}" data-w="refset" title="${esc(tr('Sistem koordinat foto / GCP / hasil, sistem tinggi & geoid'))}">⚙ ${esc(tr('Pengaturan referensi…'))}</button>`
        + `<span class="muted small ws-refsum">${rf ? esc(refSummary(rf)) : esc(tr('bawaan: EXIF & GCP apa adanya'))}</span><span class="ws-sep"></span>`
        + `<button class="btn sm" data-w="gcpimp">${esc(tr('Impor koordinat GCP…'))}</button><button class="btn sm" data-w="gcpadd">${esc(tr('Tambah GCP'))}</button><button class="btn sm" data-w="gcpexp" ${gcpList().length ? '' : 'disabled'}>${esc(tr('Ekspor gcp_list.txt…'))}</button>`
        + `<label class="ws-ck">${esc(tr('Sistem koordinat'))} <input data-w="gcpcrs" list="wsCrsList" value="${esc(W.ws.gcp.crs || '')}" placeholder="${esc(tr('mis. WGS84 UTM 50S'))}" title="${esc(CR.nameOf(W.ws.gcp.crs || ''))}" style="width:150px" data-noi18n></label>`
        + `<datalist id="wsCrsList">${CR.CATALOG.map(c => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</datalist>`;
    } else if (t === 'console') {
      h = `<button class="btn sm" data-a="log">${esc(tr('Log lengkap'))}</button>`;
    }
    el('wsBTools').innerHTML = h;
  }
  function renderBottom(soft) {
    if (!soft) renderBTools(); else { const s = host.querySelector('#wsBTools .muted.small'); if (s) renderBTools(); }
    if (W.btab === 'photos') renderPhotos();
    else if (W.btab === 'ref') renderRef();
    else renderConsole();
    const b = host.querySelector('#wsBTabs [data-t="photos"]'); if (b) b.textContent = tr('Foto ({n})', { n: W.photos.length });
  }
  const renderBottomSoft = () => { if (W.btab === 'ref') renderRef(); else if (W.btab === 'photos') renderPhotos(); renderCTools(); renderTree(); };
  function stLabel(x) {
    const a = aligned(x);
    if (a === true) return ['al', tr('Selaras')];
    if (a === false && alignDone()) return ['na', tr('Tidak selaras')];
    if ((W.files.matches || []).includes(x.name)) return ['mt', tr('Dicocokkan')];
    if ((W.files.features || []).includes(x.name)) return ['ft', tr('Fitur diekstrak')];
    return ['', ''];
  }
  function renderPhotos() {
    const L = visiblePhotos(), body = el('wsBBody');
    const gm = (x) => { let n = 0; for (const g of gcpList()) if (((W.ws.gcp.marks || {})[g.name] || {})[x.name]) n++; return n; };
    if (W.tsize === 'list') {
      body.innerHTML = `<table class="ws-tbl"><thead><tr><th>${esc(tr('Foto'))}</th><th>${esc(tr('Aktif'))}</th><th>${esc(tr('Kualitas'))}</th><th>${esc(tr('Ketajaman'))}</th><th>${esc(tr('Kecerahan'))}</th><th>${esc(tr('Lintang'))}</th><th>${esc(tr('Bujur'))}</th><th>${esc(tr('Tinggi (m)'))}</th><th>${esc(tr('Status'))}</th><th>${esc(tr('Galat (m)'))}</th><th>GCP</th><th>${esc(tr('Catatan'))}</th></tr></thead><tbody>${L.map(x => {
        const e = (x.meta && x.meta.exif) || {}, s = (x.meta && x.meta.stats) || {}, [sc, sl] = stLabel(x), ce = camErr(x), n = gm(x);
        return `<tr data-ph="${esc(x.name)}" class="${W.sel.has(x.name) ? 'sel' : ''} ${x.on ? '' : 'off'}"><td data-noi18n>${esc(x.name)}</td><td><input type="checkbox" data-w="phon1" ${x.on ? 'checked' : ''}></td><td class="${qcls(x.q)}">${x.q != null ? nf(x.q, 2) : '…'}</td><td>${nf(s.sharp, 1)}</td><td>${nf(s.mean, 0)}</td><td>${nf(e.lat, 6)}</td><td>${nf(e.lon, 6)}</td><td>${nf(e.alt, 1)}</td><td class="st-${sc}">${esc(sl)}</td><td>${nf(ce, 2)}</td><td>${n || ''}</td><td>${esc((x.flags || []).map(f => tr(f)).join(', '))}</td></tr>`;
      }).join('')}</tbody></table>`;
    } else {
      body.innerHTML = `<div class="ws-grid ws-${W.tsize}">${L.map(x => {
        const [sc, sl] = stLabel(x), n = gm(x), u = W.thumbs.get(x.name);
        return `<div class="ws-tile ${W.sel.has(x.name) ? 'sel' : ''} ${x.on ? '' : 'off'}" data-ph="${esc(x.name)}" title="${esc(x.name + (x.flags && x.flags.length ? ' — ' + x.flags.map(f => tr(f)).join(', ') : ''))}" data-noi18n>
          <div class="ws-thumb">${u ? `<img src="${u}" alt="">` : ''}${x.q != null ? `<span class="ws-q ${qcls(x.q)}">${nf(x.q, 2)}</span>` : ''}${sc ? `<span class="ws-st st-${sc}" title="${esc(sl)}"></span>` : ''}${n ? `<span class="ws-gm">⚑${n}</span>` : ''}${x.on ? '' : `<span class="ws-offl">${esc(tr('nonaktif'))}</span>`}</div>
          <div class="ws-tname">${esc(x.name)}</div></div>`;
      }).join('')}${L.length ? '' : `<p class="muted" style="padding:12px">${esc(tr('Tidak ada foto untuk saringan ini.'))}</p>`}</div>`;
    }
  }
  function renderRef() {
    const body = el('wsBBody');
    const errs = W.photos.map(camErrV).filter(Boolean);
    const rmse = (k) => errs.length ? Math.sqrt(errs.reduce((a, v) => a + (k === 'xy' ? v[0] ** 2 + v[1] ** 2 : v[2] ** 2), 0) / errs.length) : null;
    const cams = W.photos.slice(0, 5000);   // tabel kamera selalu semua foto (seperti panel Reference Metashape)
    const c = gcpCheck();
    const RR = W.refRes;                       // pengaturan referensi aktif: tinggi ellipsoid h, geoid N, ortometrik H, nilai ke ODM
    const hdrH = RR ? `<th>h (m)</th><th>N (m)</th><th>H (m)</th><th>${esc(tr('Ke ODM (m)'))}</th>` : '';
    const colH = (r) => RR ? (r ? `<td>${nf(r.h, 3)}</td><td>${nf(r.N, 3)}</td><td>${nf(r.H, 3)}</td><td><b>${nf(r.z, 3)}</b></td>` : '<td></td><td></td><td></td><td></td>') : '';
    body.innerHTML = `<div class="ws-ref">
      <div class="ws-refc"><h4>${esc(tr('Kamera'))} <span class="muted small">${errs.length ? esc(tr('RMSE posisi vs GPS: datar {a} m · tinggi {b} m', { a: nf(rmse('xy'), 2), b: nf(rmse('z'), 2) })) : esc(tr('galat tampil setelah penyelarasan foto'))}</span></h4>
        <div class="ws-scroll"><table class="ws-tbl"><thead><tr><th></th><th>${esc(tr('Foto'))}</th><th>${esc(tr('Bujur'))}</th><th>${esc(tr('Lintang'))}</th><th>${esc(tr('Tinggi (m)'))}</th>${hdrH}<th>${esc(tr('Galat X (m)'))}</th><th>${esc(tr('Galat Y (m)'))}</th><th>${esc(tr('Galat Z (m)'))}</th><th>${esc(tr('Galat (m)'))}</th></tr></thead><tbody>${cams.map(x => {
          const e = (x.meta && x.meta.exif) || {}, v = camErrV(x);
          return `<tr data-ph="${esc(x.name)}" class="${W.sel.has(x.name) ? 'sel' : ''} ${x.on ? '' : 'off'}"><td><input type="checkbox" data-w="phon1" ${x.on ? 'checked' : ''}></td><td data-noi18n>${esc(x.name)}</td><td>${nf(e.lon, 7)}</td><td>${nf(e.lat, 7)}</td><td>${nf(isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt, 2)}</td>${colH(RR && RR.p.get(x.name))}<td>${v ? nf(v[0], 2) : ''}</td><td>${v ? nf(v[1], 2) : ''}</td><td>${v ? nf(v[2], 2) : ''}</td><td class="${v && Math.hypot(...v) > 10 ? 'q-bad' : ''}">${v ? nf(Math.hypot(...v), 2) : ''}</td></tr>`;
        }).join('')}</tbody></table></div></div>
      <div class="ws-refc"><h4>${esc(tr('Penanda (GCP)'))} <span class="muted small" data-noi18n>${esc(W.ws.gcp.crs || '')}</span><span class="ws-help" title="${esc(tr('Cara menandai: pilih GCP → foto yang kemungkinan memuatnya dibuka satu per satu di tab Foto → klik tepat di tengah tanda GCP. Setelah foto diselaraskan, perkiraan posisi GCP tampil sebagai lingkaran biru.'))}">ⓘ ${esc(tr('Cara menandai'))}</span></h4>
        <div class="ws-scroll"><table class="ws-tbl ws-gcp"><thead><tr><th></th><th>${esc(tr('Nama'))}</th><th>X / ${esc(tr('Timur'))}</th><th>Y / ${esc(tr('Utara'))}</th><th>Z${RR ? ` (${esc(RR.gh === 'ellipsoid' ? 'h' : 'H')})` : ''}</th>${RR ? `<th title="${esc(tr('Tinggi jenis lainnya (h GNSS bila Z = H BM, atau sebaliknya) — untuk koreksi geoid dari BM'))}">${esc(tr('Z lain'))} (${RR.gh === 'ellipsoid' ? 'H' : 'h'})</th><th>N (m)</th><th>${esc(tr('Ke ODM (m)'))}</th>` : ''}<th>${esc(tr('Foto ditandai'))}</th><th>${esc(tr('Perkiraan foto'))}</th><th></th></tr></thead><tbody>${gcpList().map((g, i) => {
          const n = markCount(g), cand = gcpPhotos(g.name).length;
          return `<tr class="${g.name === W.gcpAct ? 'sel' : ''} ${g.on === false ? 'off' : ''}" data-g="${i}"><td><input type="checkbox" data-w="gon" ${g.on !== false ? 'checked' : ''}></td><td><input data-w="gedit" data-k="name" value="${esc(g.name)}" data-noi18n></td><td><input data-w="gedit" data-k="x" value="${g.x}" data-noi18n></td><td><input data-w="gedit" data-k="y" value="${g.y}" data-noi18n></td><td><input data-w="gedit" data-k="z" value="${g.z}" data-noi18n class="sm"></td>${RR ? (() => { const r = RR.g.get(g.name); return `<td><input data-w="gedit" data-k="z2" value="${g.z2 ?? ''}" data-noi18n class="sm"></td><td>${nf(r && r.N, 3)}</td><td><b>${nf(r && r.z, 3)}</b></td>`; })() : ''}<td class="${n >= 3 ? 'q-good' : n ? 'q-mid' : 'q-bad'}">${n}</td><td>${cand}</td><td class="ws-nowrap"><button class="btn sm ${g.name === W.gcpAct ? 'primary' : ''}" data-w="gmark">${esc(tr('Tandai di foto'))}</button><button class="ib" data-w="gdel" title="Hapus GCP">✕</button></td></tr>`;
        }).join('') || `<tr><td colspan="${RR ? 11 : 8}" class="muted">${esc(tr('Belum ada GCP. Klik "Impor koordinat GCP…" (CSV / TXT: nama, X, Y, Z) atau "Tambah GCP", lalu tandai setiap GCP di minimal 3 foto.'))}</td></tr>`}</tbody></table></div>
        ${c.warn.length || (RR && RR.warn.length) ? `<div class="pg-warn ws-gwarn">${[...c.warn, ...(RR ? RR.warn : [])].slice(0, 14).map(w => `<div>⚠ ${esc(tr(w))}</div>`).join('')}</div>` : ''}
      </div></div>`;
  }
  function gcpCheck() { return OC.gcpCheck(W.ws.gcp); }
  // ringkasan pengaturan referensi (bilah alat tab Referensi)
  function refSummary(r) {
    const hl = { ellipsoid: tr('ellipsoid'), ortho: tr('ortometrik') };
    const parts = [tr('tinggi hasil {h}', { h: hl[r.out.height] || r.out.height })];
    if (W.refRes && W.refRes.geoidName && (r.out.height === 'ortho' || r.gcp.height !== r.out.height)) parts.push(W.refRes.geoidName);
    if (r.geoid.bm !== 'off') parts.push(tr('koreksi BM'));
    if (r.out.crs && r.out.crs !== 'auto') parts.push('→ ' + trS(CR.nameOf(r.out.crs)));
    if (r.cam.src === 'csv') parts.push(tr('koordinat foto dari berkas'));
    return parts.join(' · ');
  }
  // tabel h / N / H dari proses utama (sama persis dengan isi geo.txt / gcp_list.txt)
  let refT = 0;
  function loadRefRes() {
    clearTimeout(refT);
    if (!W.ws || !W.ws.ref || !W.ws.ref.on) { if (W.refRes) { W.refRes = null; if (W.btab === 'ref') renderRef(); } return; }
    refT = setTimeout(async () => {
      const r = await pg.refPreview(W.id, {});
      if (!r || r.ok === false || W.closed) return;
      W.refRes = { p: new Map(r.photos.map(x => [x.name, x])), g: new Map(r.gcps.map(x => [x.name, x])), gz: new Map(r.gcps.map(x => [x.name, x.z])), warn: r.warn || [], geoidName: r.geoidName, gh: W.ws.ref.gcp.height, header: r.header };
      if (W.btab === 'ref') { renderBTools(); renderRef(); }
      refreshModel(); if (orthoV) orthoV.render();
    }, 300);
  }
  async function refSettings() {
    const gps = W.photos.map(x => x.meta && x.meta.exif).filter(e => e && isFinite(e.lat) && isFinite(e.lon) && !(e.lat === 0 && e.lon === 0));
    const center = gps.length ? { lat: gps.reduce((a, e) => a + e.lat, 0) / gps.length, lon: gps.reduce((a, e) => a + e.lon, 0) / gps.length } : null;
    flushMeta();
    const r = await openRefDialog({ pg, id: W.id, ws: W.ws, center, outputs: !!(W.files.ortho || W.files.dsm || W.files.dtm) });
    if (!r) return;
    W.ws.ref = r.ref; W.ws.gcp.crs = r.gcpCrs;
    const res = await pg.wsSave(W.id, { ref: r.ref, gcp: W.ws.gcp });
    if (res && res.ok === false) { toast(res.error, 'error'); return; }
    if (res && res.dirty) W.dirty = true;
    toast(r.ref.on ? tr('Pengaturan referensi diterapkan — geo.txt & gcp_list.txt diperbarui') : tr('Pengaturan referensi dimatikan — EXIF & GCP dipakai apa adanya'), 'ok');
    positions(); loadRefRes(); renderBottom(); renderLeft(); renderTree(); refreshViews();
  }
  function renderConsole() {
    const p = W.p; const lines = (p && p.tail) || [];
    const key = lines.length + ':' + (lines[lines.length - 1] || '');
    if (key === W.logKey && el('wsBBody').querySelector('#wsLog')) return;
    W.logKey = key;
    const old = el('wsBBody').querySelector('#wsLog'), atEnd = !old || old.scrollTop + old.clientHeight >= old.scrollHeight - 30;
    el('wsBBody').innerHTML = `<pre class="pg-log ws-log" id="wsLog" data-noi18n>${esc(lines.join('\n') || tr('Log ODM tampil di sini saat pengolahan berjalan.'))}</pre>`;
    const n = el('wsBBody').querySelector('#wsLog'); if (n && atEnd) n.scrollTop = n.scrollHeight;
  }

  // ---------------- info & sibuk ----------------
  function info(s) { el('wsInfo').textContent = s || ''; }
  function busy(s) { const b = el('wsBusy'); b.textContent = s || ''; b.classList.toggle('on', !!s); }

  // ---------------- aksi ----------------
  async function enable(names, on) {
    if (!names.length) return;
    const r = await pg.photoEnable(W.id, names, on);
    if (!r || r.ok === false) { toast((r && r.error) || tr('Gagal'), 'error'); return; }
    for (const n of names) { const x = W.by.get(n); if (x) x.on = on; }
    if (r.dirty) W.dirty = true;
    refreshViews(); renderBottom(); renderTree(); renderCTools(); renderLeft();
    toast(on ? tr('{n} foto diaktifkan', { n: r.changed }) : tr('{n} foto dinonaktifkan — tidak ikut diproses', { n: r.changed }), 'ok');
  }
  async function exportGcp() {
    const r = await pg.saveText(tr('Simpan gcp_list.txt'), 'gcp_list.txt', OC.writeGcp(W.ws.gcp));
    if (r && r.ok) toast(tr('Tersimpan: {f}', { f: r.path }), 'ok');
  }
  function onClick(e) {
    const tile = e.target.closest('[data-ph]');
    const w = e.target.closest('[data-w]');
    if (w && w.tagName !== 'INPUT' && w.tagName !== 'SELECT' && w.tagName !== 'DETAILS') {
      const a = w.dataset.w;
      if (a === 'list') { document.getElementById('pgApp').classList.toggle('wslist'); setTimeout(() => { if (model) model.resize(); if (orthoV) orthoV.render(); if (photoV) photoV.render(); }, 30); return; }
      if (a === 'ctab') return setCTab(w.dataset.t);
      if (a === 'btab') return setBTab(w.dataset.t);
      if (a === 'top') return model && model.top();
      if (a === 'fit') { if (W.ctab === 'model' && model) model.refit(); else if (W.ctab === 'ortho' && orthoV) orthoV.fit(); else if (photoV) photoV.pz.fit(); return; }
      if (a === 'prev') return stepPhoto(-1);
      if (a === 'next') return stepPhoto(1);
      if (a === 'unmark') return unmark(W.gcpAct, W.cur);
      if (a === 'selbad') { W.sel = new Set(W.photos.filter(x => x.flags && x.flags.includes('buram')).map(x => x.name)); if (!W.sel.size) toast(tr('Tidak ada foto dengan kualitas < 0,5'), 'ok'); W.filter = W.sel.size ? 'sel' : W.filter; renderBottom(); syncSel(); return; }
      if (a === 'off') return enable([...W.sel], false);
      if (a === 'on') return enable([...W.sel], true);
      if (a === 'gcpimp') return importGcp();
      if (a === 'refset') return refSettings();
      if (a === 'gcpexp') return exportGcp();
      if (a === 'gcpadd') {
        let k = gcpList().length + 1; while (gcpList().some(g => g.name === 'GCP' + k)) k++;
        const c = W.photos.find(x => x.utm);
        W.ws.gcp.points.push({ name: 'GCP' + k, x: c ? Math.round(c.utm[0] * 1000) / 1000 : 0, y: c ? Math.round(c.utm[1] * 1000) / 1000 : 0, z: 0, on: true });
        if (!W.ws.gcp.crs && W.zone) W.ws.gcp.crs = `WGS84 UTM ${W.zone.zone}${W.zone.south ? 'S' : 'N'}`;
        saveGcp(); renderBottom(); renderTree(); return;
      }
      if (a === 'gmark') { const i = +w.closest('[data-g]').dataset.g; return setGcpAct(gcpList()[i].name, true); }
      if (a === 'gdel') {
        const i = +w.closest('[data-g]').dataset.g, g = gcpList()[i];
        message(tr('Hapus GCP'), `<p>${esc(tr('Hapus {g} beserta penandanya di foto?', { g: g.name }))}</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Hapus', primary: true, value: 1 }] }).then(ok => {
          if (!ok) return; W.ws.gcp.points.splice(i, 1); delete W.ws.gcp.marks[g.name]; if (W.gcpAct === g.name) W.gcpAct = ''; saveGcp(); renderBottom(); renderTree(); renderCTools();
        });
        return;
      }
      if (a === 'tree') {
        const t = w.dataset.t;
        if (t === 'cams') { setBTab('photos'); setCTab('model'); }
        else if (t === 'gcp') setBTab('ref');
        else if (t === 'sparse' || t === 'dense') { W.show[t] = true; LSset('show', W.show); setCTab('model'); if (model) model.setVisible(t, true); if (t === 'dense' && !W.dense) loadDense(); }
        else if (t === 'dsm' || t === 'dtm' || t === 'ortho') { if (W.files[t]) { W.layer = t; LSset('layer', t); } setCTab('ortho'); }
        else if (t === 'report' && W.files.report) pg.openPath(W.files.report.path);
        return;
      }
      return;
    }
    if (tile && host.querySelector('#wsBBody').contains(tile) && !e.target.closest('input')) pickPhoto(tile.dataset.ph, e);
  }
  function onDbl(e) { const tile = e.target.closest('[data-ph]'); if (tile && !e.target.closest('input')) openPhoto(tile.dataset.ph); }
  function onChange(e) {
    const w = e.target.closest('[data-w]'); if (!w) return;
    const a = w.dataset.w;
    if (a === 'show') { W.show[w.dataset.k] = w.checked; LSset('show', W.show); if (model && ['cams', 'sparse', 'dense', 'gcp', 'path'].includes(w.dataset.k)) model.setVisible(w.dataset.k, w.checked); if (w.dataset.k === 'dense' && w.checked && !W.dense) loadDense(); if (orthoV) orthoV.render(); return; }
    if (a === 'layer') { W.layer = w.value; LSset('layer', W.layer); loadLayer(); return; }
    if (a === 'filter') { W.filter = w.value; return renderPhotos(); }
    if (a === 'sort') { W.sort = w.value; return renderPhotos(); }
    if (a === 'tsize') { W.tsize = w.value; LSset('tsize', W.tsize); return renderPhotos(); }
    if (a === 'phon') { if (W.cur) enable([W.cur], w.checked); return; }
    if (a === 'phon1') { const n = w.closest('[data-ph]').dataset.ph; enable([n], w.checked); return; }
    if (a === 'gcpact') return setGcpAct(w.value, !!w.value);
    if (a === 'gcpcrs') { W.ws.gcp.crs = w.value.trim(); positions(); saveGcp(); renderRef(); return; }
    if (a === 'gon') { const i = +w.closest('[data-g]').dataset.g; gcpList()[i].on = w.checked; saveGcp(); renderRef(); renderTree(); return; }
    if (a === 'gedit') {
      const i = +w.closest('[data-g]').dataset.g, g = gcpList()[i], k = w.dataset.k;
      if (k === 'name') {
        const nn = w.value.trim().replace(/\s+/g, '_'); if (!nn || gcpList().some((q, j) => j !== i && q.name === nn)) { toast(tr('Nama GCP kosong / sudah dipakai'), 'warn'); w.value = g.name; return; }
        if (W.ws.gcp.marks[g.name]) { W.ws.gcp.marks[nn] = W.ws.gcp.marks[g.name]; delete W.ws.gcp.marks[g.name]; }
        if (W.gcpAct === g.name) W.gcpAct = nn; g.name = nn;
      } else if (k === 'z2' && !String(w.value).trim()) { delete g.z2; }
      else { const v = +String(w.value).replace(',', '.'); if (!isFinite(v)) { toast(tr('Angka tidak valid'), 'warn'); w.value = g[k] ?? ''; return; } g[k] = v; }
      saveGcp(); renderCTools(); return;
    }
  }
  function onKey(e) {
    if (W.ctab !== 'photo' || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepPhoto(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepPhoto(-1); }
    else if (e.key === 'Delete' && W.gcpAct && W.cur) unmark(W.gcpAct, W.cur);
  }
  function onToggle(e) { if (e.target.matches && e.target.matches('details[data-w="stg"]')) LSset('stg', e.target.open); }
  host.addEventListener('click', onClick);
  host.addEventListener('dblclick', onDbl);
  host.addEventListener('change', onChange);
  host.addEventListener('toggle', onToggle, true);
  document.addEventListener('keydown', onKey);
  // pemisah panel bawah (seret)
  el('wsSplit').addEventListener('pointerdown', (e) => {
    const b = el('wsBottom'), y0 = e.clientY, h0 = b.getBoundingClientRect().height;
    const mv = (ev) => { const h = Math.max(120, Math.min(window.innerHeight - 220, h0 - (ev.clientY - y0))); b.style.height = h + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); LSset('bh', Math.round(b.getBoundingClientRect().height)); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });

  function close() {
    W.closed = true; flushMeta();
    host.removeEventListener('click', onClick); host.removeEventListener('dblclick', onDbl); host.removeEventListener('change', onChange); host.removeEventListener('toggle', onToggle, true);
    document.removeEventListener('keydown', onKey);
    if (model) model.destroy(); if (photoV) photoV.destroy(); if (orthoV) orthoV.destroy();
    for (const k in W.layers) if (W.layers[k] && W.layers[k].bmp) W.layers[k].bmp.close();
    for (const u of W.thumbs.values()) URL.revokeObjectURL(u);
    host.classList.remove('ws-host'); host.innerHTML = '';
  }
  // untuk uji otomatis
  const debug = () => ({ id: W.id, photos: W.photos.length, aligned: W.recon ? W.recon.nShots : 0, sparse: W.recon ? W.recon.nPts : 0, dense: W.dense && W.dense.n || 0, denseMean: W.dense && W.dense.n ? [0, 1, 2].map(k => { let a = 0; for (let i = k; i < W.dense.points.length; i += 3) a += W.dense.points[i]; return a / W.dense.n; }) : null, gcpEst: W.cur ? estimates(W.cur) : [], analyzed: W.photos.filter(x => x.meta && x.meta.stats).length, thumbs: W.thumbs.size, gcp: W.ws && W.ws.gcp, layers: Object.fromEntries(Object.entries(W.layers).map(([k, v]) => [k, !!(v && v.bmp)])), ctab: W.ctab, btab: W.btab, cur: W.cur, sel: [...W.sel], est: W.cur ? estimates(W.cur) : [], q: Object.fromEntries(W.photos.map(x => [x.name, x.q])), on: W.photos.filter(x => x.on).length, ref: W.ws && W.ws.ref, refRes: W.refRes ? { header: W.refRes.header, warn: W.refRes.warn, g: [...W.refRes.g.values()], p: [...W.refRes.p.values()].slice(0, 3) } : null });
  return { open, update, close, get id() { return W.id; }, debug, refSettings, openPhoto, setCTab, setBTab, setGcpAct, placeMark: (xy) => placeMark(xy), pickPhoto, enable, loadArtifacts: () => loadArtifacts(false) };
}
const cssq = (s) => String(s).replace(/["\\]/g, '\\$&');
