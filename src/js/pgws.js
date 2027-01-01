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
import { toast, message, esc, contextMenu } from './ui.js';
import { resText } from './pgtiles.js';
import { t as tr, trS, NUM, PLAIN } from './i18n.js';
import { ModelView } from './pgmodel.js';
import { createCrop } from './pgcrop.js';
import { PhotoViewer, OrthoViewer, analyzePhoto, rasterPreview, closeLayer, demSampler, isJpeg } from './pgimage.js';

const nf = (v, d = 0) => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const $ = (s, r = document) => r.querySelector(s);
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const LS = (k, d) => { try { const v = localStorage.getItem('mg-pgws-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('mg-pgws-' + k, JSON.stringify(v)); } catch { } };

// ctx: { pg, api, statusHTML(p), outputsHTML(p), stagesHTML(p) }
const OPT_TIP = 'Posisi kamera dihitung ulang memakai GCP terbaru tanpa mengulang ekstraksi dan pencocokan fitur (seperti Optimize Cameras di Metashape)';
export function createWorkspace(host, ctx) {
  const pg = ctx.pg;
  const W = {
    id: null, p: null, photos: [], by: new Map(), ws: null, files: {}, recon: null, reconKey: '', denseKey: '', dense: null,
    ref: null, zone: null, sel: new Set(), cur: null, gcpAct: '', mark: true,
    ctab: LS('ctab', 'model'), btab: LS('btab', 'photos'), filter: 'all', sort: 'name', tsize: LS('tsize', 'm'),
    layer: LS('layer', 'ortho') === 'none' ? 'ortho' : LS('layer', 'ortho'), ver: LS('ver', 'cut'), layers: {}, layerKey: {}, show: LS('show', { cams: true, sparse: true, dense: true, gcp: true, path: true, oPhotos: true, oGcp: true }),
    thumbs: new Map(), analyzing: null, closed: false, lastFiles: 0, gcpSaveT: 0, metaDirty: {}, logKey: '',
    dem: {}, demReady: {}, demWait: new Set(), pin: null, camCrs: LS('camcrs', 'utm'), surf: LS('surf', 'none'), surfTex: LS('stex', true), surfKey: '', mErr: null,
    // sunting awan titik (ala Metashape): sel = bentuk seleksi aktif, ops = operasi hapus / potong (disimpan di workspace.json)
    pc: { on: false, tool: LS('pctool', 'rect'), sel: [], ops: [], undo: [], st: null, del: null, selM: null, nSel: 0, nDel: 0, busy: '',
      // filter ala RiSCAN: tab panel, kelas yang disembunyikan, warna titik, pengaturan analisa & filter manual
      tab: LS('pctab', 'sel'), hide: new Set(), color: '', ev: null, map: null, auto: LS('pcauto', { preset: 'tambang' }), adv: false, to: 2,
      f: { kind: 'rgb', rgb: { c: null, tol: 40 }, green: { a: 0.06 }, z: { a: null, b: null }, hag: { a: 0.5, b: null }, int: { a: null, b: null }, plane: { pts: [], a: -0.2, b: 0.2 }, thin: { how: 'vox', s: 0.1 } } }
  };
  let model = null, photoV = null, orthoV = null;
  // riwayat urung / ulangi SEMUA suntingan proyek: foto (aktif, hapus, tambah), GCP & penanda, referensi, awan titik
  // tiap langkah { kind, label, undo, redo }; undo / redo mengembalikan false bila gagal (langkah tetap di tempatnya)
  W.hist = { u: [], r: [], busy: false }; W.gcpSnap = '';
  function hist(kind, label, undo, redo) { const h = W.hist; h.u.push({ kind, label, undo, redo }); if (h.u.length > 100) h.u.shift(); h.r = []; renderHist(); }
  async function doHist(redo) {
    const h = W.hist, a = redo ? h.r : h.u, b = redo ? h.u : h.r;
    if (h.busy || !a.length) return false;
    const e = a.pop(); h.busy = true; renderHist();
    let ok = false;
    try { ok = (await (redo ? e.redo() : e.undo())) !== false; } catch (x) { toast(trS(String(x && x.message || x)), 'error'); }
    h.busy = false; (ok ? b : a).push(e); renderHist();
    if (ok) toast((redo ? tr('Diulangi') : tr('Diurungkan')) + ': ' + trS(e.label), 'ok');
    return ok;
  }
  function renderHist() {
    const h = W.hist, set = (id, L, t) => { const b = host.querySelector(id); if (b) { b.disabled = h.busy || !L.length; b.title = t + (L.length ? ': ' + trS(L[L.length - 1].label) : ''); } };
    set('[data-w="undo"]', h.u, tr('Urung (Ctrl+Z)')); set('[data-w="redo"]', h.r, tr('Ulangi (Ctrl+Y)'));
  }

  // ---------------- kerangka ----------------
  host.classList.add('ws-host');
  host.innerHTML = `<div class="ws">
    <aside class="ws-left">
      <div class="ws-lhead"><button class="ib" data-w="list" title="Daftar proyek">☰</button><b id="wsName" data-noi18n></b><button class="ib" data-w="undo" disabled>↶</button><button class="ib" data-w="redo" disabled>↷</button><span id="wsBadge" class="pg-badge"></span></div>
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
        <div class="ws-info" id="wsInfo"></div><div class="ws-busy" id="wsBusy"></div><div class="ws-pin" id="wsPin"></div><div class="ws-pcbar" id="wsPcBar"></div><div class="ws-pcbar" id="wsCropBar"></div>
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
  // potong ortofoto (tab Ortho) — pgcrop.js
  const CROP = createCrop({ W, pg, el, hist, view: () => orthoV, setTab: () => setCTab('ortho'), layer: () => layerNow(), setVer: (v) => setVer(v), reload: () => loadLayer(), files: () => loadArtifacts(false), refresh: () => { renderTree(); renderCTools(); } });
  el('wsBottom').style.height = LS('bh', 280) + 'px';
  const bhKey = () => W.isCloud ? 'bhc' : 'bh';

  // ---------------- data proyek ----------------
  async function open(id, p) {
    W.id = id; W.p = p; W.isCloud = p.kind === 'awan'; host.classList.toggle('ws-cloud', W.isCloud); if (W.isCloud) el('wsBottom').style.height = LS('bhc', 130) + 'px';
    if (W.isCloud) { W.ctab = W.ctab === 'photo' ? 'model' : W.ctab; W.btab = 'console'; W.surf = 'none'; if (W.layer === 'ortho') W.layer = 'dsm'; W.show.dense = true; }
    el('wsName').textContent = p.name;
    const d = await pg.wsGet(id);
    if (!d || d.ok === false) { toast((d && d.error) || tr('Ruang kerja proyek tidak dapat dibaca'), 'error'); return; }
    W.ws = d.ws; W.files = d.files || {}; W.dirty = d.dirty; W.runs = d.runs;
    W.pc.ops = ((d.ws.pcEdit && d.ws.pcEdit.ops) || []).map(OC.pcOpClean).filter(OC.pcOpOk); W.pc.sel = []; W.pc.del = W.pc.selM = null;
    pcLoadState();
    W.hist.u = []; W.hist.r = []; W.gcpSnap = JSON.stringify(W.ws.gcp); W.removed = d.removed || []; renderHist();
    W.photos = d.photos.map(x => ({ ...x, meta: d.ws.meta[x.name] || null }));
    W.by = new Map(W.photos.map(x => [x.name, x]));
    CROP.load(d.ws.crop);
    rateAll(); positions();
    renderAll();
    if (!W.isCloud) readExifAll().then(() => { flushMeta(); positions(); refreshViews(); renderBottom(); analyzeAll(); loadRefRes(); });
    loadArtifacts(true);
  }
  function update(p, force) {
    if (!p || p.id !== W.id) return;
    const prev = W.p; W.p = p;
    // keadaan terbaru dari proses utama (proyek bisa diproses pertama kali / diproses ulang selagi ruang kerja terbuka)
    if (p.runs !== undefined) { W.runs = p.runs; W.dirty = !!p.dirty; }
    renderLeft();
    if (W.btab === 'ref' && prev && (prev.canOpt !== p.canOpt || prev.dirty !== p.dirty)) renderRefTools();
    if (W.btab === 'console') renderConsole();
    const now = Date.now();
    const statusChanged = !prev || prev.status !== p.status || (prev.progress || {}).stage !== (p.progress || {}).stage;
    // hasil yang ditulis ulang di antara dua pemeriksaan (proses selesai cepat: status tetap 'selesai') juga harus dibaca lagi
    const ok = (p.runs || 0) + '|' + (p.outputs || []).map(x => [x.kind, x.size, x.mtime || 0].join(':')).join(), outCh = ok !== W.outKey; W.outKey = ok;
    if (force || statusChanged || outCh || (p.status === 'berjalan' && now - W.lastFiles > 4000)) loadArtifacts(false);
    if (statusChanged) { renderTree(); renderBottom(); }
    const pk = JSON.stringify([p.pcRun && p.pcRun.state, p.pcRun && p.pcRun.at, p.pc, p.status]);
    CROP.update(p);
    if (pk !== W.pcKey) { W.pcKey = pk; pcLoadState(); } else if (p.pcRun && p.pcRun.state === 'berjalan') renderPcBar();
  }

  // EXIF (posisi GPS, kamera) — dibaca sekali lalu disimpan di workspace.json
  async function readExifAll() {
    // v2: + sudut gimbal pitch / roll (perkiraan posisi GCP di foto sebelum penyelarasan)
    const need = W.photos.filter(x => !x.meta || !x.meta.exif || (isJpeg(x.name) && x.meta.exif.v !== 2));
    let n = 0;
    const work = async (x) => {
      try { const h = await pg.head(x.path, 196608); const e = h && h.length ? readExif(h) : {}; x.meta = { ...(x.meta || {}), exif: pick(e) }; W.metaDirty[x.name] = x.meta; } catch { x.meta = { ...(x.meta || {}), exif: {} }; }
      if (++n % 25 === 0) { busy(tr('Membaca posisi GPS foto {a}/{b}…', { a: n, b: need.length })); }
    };
    const q = [...need]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length && !W.closed) await work(q.shift()); }));
    busy('');
    flushMeta();
  }
  const pick = (e) => { const o = { v: 2 }; for (const k of ['lat', 'lon', 'alt', 'w', 'h', 'focal', 'focal35', 'make', 'model', 'GimbalYawDegree', 'GimbalPitchDegree', 'GimbalRollDegree', 'FlightYawDegree', 'FlightPitchDegree', 'AbsoluteAltitude', 'RelativeAltitude']) if (e[k] !== undefined) o[k] = e[k]; return o; };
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
    if (W.isCloud) {
      const c = W.files.cloud || (W.p && W.p.cloud) || null, code = c && c.crs && c.crs.code;
      W.local = c ? { origin: c.origin, crs: c.crs || null } : null; W.ref = null;
      const z = code ? OC.parseSrsHeader(code) : null; W.zone = z && z.zone ? { zone: z.zone, south: !!z.south } : null;
      return;
    }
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
    W.lastFiles = Date.now(); const seq = W.fSeq = (W.fSeq || 0) + 1;
    const f = await pg.files(W.id); if (!f || f.ok === false || W.closed || seq < (W.fDone || 0)) return;      // jawaban lama tidak menimpa yang lebih baru
    W.fDone = seq; W.files = f;
    const rf = f.topo || f.recon;
    const rk = rf ? rf.mtime + ':' + rf.size : '';
    if (rk !== W.reconKey) { W.reconKey = rk; if (rk) { W.reconP = loadRecon(); await W.reconP; } else { W.recon = null; positions(); refreshViews(); } }
    const dk = f.dense ? f.dense.mtime + ':' + f.dense.size : '';
    if (dk !== W.denseKey) { W.denseKey = dk; W.dense = null; if (dk && W.show.dense) loadDense(); else if (model) model.setPoints('dense', null); }
    let surfCh = false;
    for (const k of LAYERS) { const key = fkey(k); if (key !== W.layerKey[k]) { W.layerKey[k] = key; closeLayer(W.layers[k]); W.layers[k] = null; W.demReady[k] = null; surfCh = true; } else if (W.layers[k] && W.layers[k].error && W.layers[k].n < 4) W.layers[k] = { ...W.layers[k], retry: true }; }
    const ck = f.crop && f.crop.items.laz ? f.crop.at : ''; if (ck !== W.cutKey) { W.cutKey = ck; W.cutM = null; if (W.dense && W.dense.points) pcRefresh(true); }
    if (W.ctab === 'ortho') { loadLayer(); loadDems(); }
    if (surfCh && model && W.surf !== 'none') { W.surfKey = ''; loadSurface(); }
    renderTree(); CROP.render();
    const have = LAYERS.filter(k => f[k]).join(); if (first || have !== W.hadLayers) renderCTools();
    W.hadLayers = have;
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
    W.mErr = null; W.gWhere = null;      // selagi berkas dimuat, galat GCP bisa terhitung dari kamera lama dengan kunci hasil baru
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
      let r; const bin = W.files.dense.bin;
      if (bin) r = { ...OC.pcViewParse(u8, bin), info: bin, anal: W.files.dense.anal || null };
      else r = OC.plyPoints(u8, OC.parsePlyHeader(u8), 1.5e6);
      // ODM 3.x menulis awan titik di sistem UTM − offset (coords.txt) bila rekonstruksi bergeoreferensi
      // (ada reconstruction.topocentric.json) → ubah ke ENU model. Versi lama / tanpa GPS: sudah ENU.
      if (!bin && W.ref && r.n && W.files.crs && W.files.crs.zone) {
        const cams = W.photos.filter(x => x.enu);
        const cx = cams.length ? cams.reduce((a, x) => a + x.enu[0], 0) / cams.length : 0;
        const off = W.files.offset || [0, 0];
        if (W.files.topo || Math.abs(r.points[0] - cx) > 50000) utmToEnuPts(r.points, Math.abs(r.points[0]) > 50000 ? [0, 0] : off, W.files.crs);
      }
      W.dense = r; W.pc.del = W.pc.selM = W.pc.ev = null; W.pc.colC = null;
      // seleksi / warna yang memakai data analisa lama tidak berlaku untuk titik yang baru dimuat
      W.pc.sel = W.pc.sel.filter(s => s.k !== 'obj' && s.k !== 'cls');
      if (!bin && !['', 'rgb'].includes(W.pc.color)) W.pc.color = '';
      if (model) model.setPoints('dense', r.points, r.colors);
      if (W.pc.ops.length || W.pc.sel.length || bin || cutMask()) pcRefresh(true);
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
  const LAYERS = ['ortho', 'dsm', 'dtm', 'cut_ortho', 'cut_dsm', 'cut_dtm'];
  const fkey = (k) => W.files[k] ? W.files[k].mtime + ':' + W.files[k].size : '';
  // lapisan yang tampil: pilihan pengguna; bila hasil itu tidak ada di proyek ini (mis. DSM pada "Ortofoto saja") → hasil lain yang ada
  const layerNow = () => W.layer === 'none' || W.files[W.layer] ? W.layer : ['ortho', 'dsm', 'dtm'].find(k => W.files[k]) || W.layer;
  // versi potong dipakai bila ada; saat batas potong diubah selalu versi utuh supaya batas bisa diperluas lagi
  const verKey = (k) => W.ver === 'cut' && W.files['cut_' + k] ? 'cut_' + k : k;
  const layerKeyNow = () => { const k = layerNow(); return CROP.on() ? k : verKey(k); };
  const layerName = (k) => ({ ortho: tr('ortofoto'), dsm: 'DSM', dtm: 'DTM' })[k.replace('cut_', '')] || k;
  async function loadLayer(k = layerKeyNow()) {
    while (W.layerLoading) await W.layerLoading;
    if (W.closed) return;
    const old = W.layers[k];
    if (k === 'none' || !W.files[k] || (old && !old.retry)) { if (orthoV) orthoV.render(); return; }
    let done; W.layerLoading = new Promise(r => { done = r; }); busy(tr('Memuat {k}…', { k: layerName(k) }));
    const key = fkey(k); let L, again = false;
    try { L = await rasterPreview(W.files[k].path, ctx.api, k.replace('cut_', ''), 2048); }
    catch (e) { L = { error: String(e && e.message || e), n: (old && old.n || 0) + 1 }; }
    // berkas diganti ODM / dipotong ulang selagi dibaca → hasil bacaan lama dibuang, berkas yang baru dibaca
    if (W.closed) { closeLayer(L); return; }
    if (fkey(k) !== key) { closeLayer(L); again = !!W.files[k]; }
    else {
      W.layers[k] = L;
      if (L.error) {
        // berkas yang sedang ditulis / dikunci sebentar: dicoba lagi sendiri; baru diberitahukan bila tetap gagal
        if (L.n < 4) setTimeout(() => { if (!W.closed && W.layers[k] === L) { L.retry = true; if (W.ctab === 'ortho') loadLayer(); } }, 1500 * L.n);
        else toast(tr('Gagal membaca {k}', { k: layerName(k) }) + ': ' + L.error, 'error');
      } else {
        if (L.crs && L.crs.zone && !(W.zone && W.zone.zone === L.crs.zone)) { W.zone = { zone: L.crs.zone, south: L.crs.south }; positions(); }
        if (orthoV && !W.orthoFitted) { W.orthoFitted = true; orthoV.fit(); }
      }
    }
    W.layerLoading = null; done(); busy('');
    if (again) return loadLayer(k);
    if (orthoV) orthoV.render(); renderResHint();
  }
  // versi utuh ⇄ potong: tab Ortho, permukaan 3D dan awan titik rapat
  function setVer(v) {
    W.ver = v === 'cut' ? 'cut' : 'full'; LSset('ver', W.ver);
    if (W.ctab === 'ortho') loadLayer(); W.surfKey = ''; loadSurface();
    if (W.dense && W.dense.points) pcRefresh(true); else showSparse(true);
    renderCTools();
  }
  // titik awan rapat di dalam batas potong yang diterapkan (tampilan 3D versi potong); null = semua
  function cutMask() {
    const at = cutAt(), D = W.dense; if (!at) return null;
    if (W.cutM && W.cutM.D === D && W.cutM.at === at) return W.cutM.m;
    const m = maskOf(D.points); W.cutM = { D, at, m }; return m;
  }
  const cutAt = () => { const c = W.files.crop; return W.ver !== 'cut' || W.pc.on || W.isCloud || !c || !c.items.laz || !c.shapes || !c.shapes.length || !W.ref || !W.zone ? '' : c.at; };
  // titik ikat ikut disaring supaya bagian yang dibuang benar-benar kosong di tampilan 3D (datanya tidak diubah)
  function showSparse(keep) {
    if (!model) return; const R = W.recon, at = R && R.points ? cutAt() : ''; if (keep && W.spKey === at) return; W.spKey = at;
    if (!at) return model.setPoints('sparse', R ? R.points : null, R ? R.colors : null, keep);
    const m = maskOf(R.points), P = [], C = []; for (let i = 0; i < m.length; i++) if (m[i]) for (let k = 0; k < 3; k++) { P.push(R.points[3 * i + k]); if (R.colors) C.push(R.colors[3 * i + k]); }
    model.setPoints('sparse', new Float32Array(P), R.colors ? new R.colors.constructor(C) : null, keep);
  }
  function maskOf(pts) {
    const c = W.files.crop;
    const S = c.shapes.map(q => { const P = new Float64Array(q.r.length * 3); q.r.forEach((p, i) => { P[3 * i] = p[0]; P[3 * i + 1] = p[1]; }); utmToEnuPts(P, [0, 0], W.files.crs && W.files.crs.zone ? W.files.crs : W.zone); return { ...q, r: q.r.map((_, i) => [P[3 * i], P[3 * i + 1]]) }; });
    const n = Math.floor(pts.length / 3), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = OC.cropKeeps(S, pts[3 * i], pts[3 * i + 1]) ? 1 : 0;
    return m;
  }
  // ukuran piksel foto di tanah (GSD, m): jarak kamera ke titik ikat / panjang fokus; null bila belum selaras
  function photoGsd() {
    const R = W.recon; if (!R || !R.points || !R.points.length) return null;
    if (W.gsdP && W.gsdP.R === R) return W.gsdP.v;
    const med = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; }, z = []; for (let i = 2; i < R.points.length; i += 3 * Math.max(1, Math.floor(R.points.length / 60000))) z.push(R.points[i]);
    const zg = med(z), g = Object.values(R.shots).map(q => { const c = R.cameras[q.cam] || {}, f = c.focal || c.focal_x; return f && c.width ? (q.c[2] - zg) / (f * Math.max(c.width, c.height)) : NaN; }).filter(v => v > 0);
    W.gsdP = { R, v: g.length ? med(g) : null }; return W.gsdP.v;
  }
  // ortofoto dibuat jauh lebih kasar daripada fotonya → beri tahu & tawarkan resolusi yang lebih tajam
  function renderResHint() {
    const h = host.querySelector('#wsResHint'); if (!h) return;
    const L = W.layers[layerKeyNow()], g = photoGsd(), show = L && L.bmp && layerNow() === 'ortho' && g && L.gsd > 1.5 * g && !CROP.on() && !(W.p && W.p.status === 'berjalan');
    h.innerHTML = show ? `<button class="btn sm" data-a="proc" title="${esc(tr('Ortofoto ini dibuat {a}, padahal foto aslinya ±{b}. Turunkan "Resolusi ortofoto" di Atur proses, lalu lanjutkan — hanya tahap yang perlu yang diulang.', { a: resText(L.gsd, nf), b: resText(g, nf) }))}">🔍 ${esc(tr('Perjelas ortofoto…'))}</button>` : '';
  }

  // ---------------- DEM: identifikasi ketinggian (grid ringkas untuk kursor & tabel, baca tepat saat diklik) ----------------
  function dem(kind, size = 1024) {
    const f = W.files[kind]; if (!f) return null;
    const key = `${kind}:${size}:${f.mtime}:${f.size}`;
    if (!W.dem[key]) W.dem[key] = demSampler(f.path, ctx.api, size).catch(e => { delete W.dem[key]; throw e; });
    return W.dem[key];
  }
  // sampler siap pakai (sinkron) untuk DSM / DTM; dimuat di latar sekali per berkas
  function loadDems() {
    for (const k of ['dsm', 'dtm']) {
      const tag = k + ':' + (W.files[k] ? W.files[k].path + W.files[k].mtime : '');
      if (!W.files[k] || W.demReady[k] || W.demWait.has(tag)) continue;
      const pr = dem(k, 1024); if (!pr) continue;
      W.demWait.add(tag);
      pr.then(S => { W.demWait.delete(tag); if (W.closed) return; W.demReady[k] = S; if (W.btab === 'ref') renderRef(); }).catch(e => { W.demWait.delete(tag); console.warn('dem', k, e); });
    }
  }
  const zAt = (k, x, y) => { const S = W.demReady[k]; if (!S) return null; const v = S.sample(x, y); return v == null || !isFinite(v) ? null : v; };
  // sistem tinggi Z hasil (DSM / DTM / model): H ortometrik atau h ellipsoid bila pengaturan referensi aktif
  const outH = () => W.ws && W.ws.ref && W.ws.ref.on ? (W.ws.ref.out && W.ws.ref.out.height === 'ellipsoid' ? 'h' : 'H') : '';
  // undulasi geoid di titik: interpolasi jarak terbalik dari foto / GCP terdekat (nilai yang sama dengan tabel Referensi, termasuk koreksi BM)
  function nAt(lat, lon) {
    const R = W.refRes; if (!R) return null;
    const P = [...R.p.values(), ...R.g.values()].filter(q => isFinite(q.N) && isFinite(q.lat) && isFinite(q.lon));
    if (!P.length) return null;
    const c = Math.cos(lat * Math.PI / 180);
    const d = P.map(q => [q.N, Math.hypot(q.lat - lat, (q.lon - lon) * c) * 111320]).sort((a, b) => a[1] - b[1]).slice(0, 6);
    if (d[0][1] < 0.5) return d[0][0];
    let a = 0, b = 0; for (const [N, r] of d) { a += N / (r * r); b += 1 / (r * r); }
    return a / b;
  }
  const utmOf = (lat, lon) => { if (!W.zone) return null; const u = latLonToUTM(lat, lon, W.zone.zone); return [u[0], W.zone.south && u[1] < 5e6 && lat >= 0 ? u[1] + 1e7 : u[1]]; };
  const llOfUtm = (x, y) => W.zone ? utmToLatLon(x, y, W.zone.zone, W.zone.south) : null;
  // CRS hasil (Pengaturan referensi) bila bukan WGS84 UTM otomatis
  const outCrs = () => { const r = W.ws && W.ws.ref; return r && r.on && r.out && r.out.crs && r.out.crs !== 'auto' ? r.out.crs : null; };
  // koordinat dalam sistem koordinat GCP
  function toGcpCrs(lat, lon) {
    const c = gcpCrs(); if (!c) return null;
    if (c.zone) { const u = latLonToUTM(lat, lon, c.zone); return [u[0], c.south && u[1] < 5e6 && lat >= 0 ? u[1] + 1e7 : u[1]]; }
    try { return CR.fromLatLon(W.ws.gcp.crs, lat, lon); } catch { return null; }
  }

  // ---------------- identifikasi titik (Ortho & Model) ----------------
  // awan titik luar: koordinat model = selisih terhadap titik asal; lintang / bujur hanya bila CRS diketahui
  const localLL = (E, N) => { const c = W.local && W.local.crs; if (!c) return [NaN, NaN]; try { const q = CR.toLatLon(c.code, E, N); return [q.lat, q.lon]; } catch { return [NaN, NaN]; } };
  // src: { utm: [E, N] } (ortho) atau { enu: [e, n, u], kind } (model 3D)
  async function identify(src) {
    const seq = (W.pinSeq = (W.pinSeq || 0) + 1);
    let lat, lon, E, N, zPt = null, enu = src.enu || null;
    if (W.local) { const o = W.local.origin; if (enu) { E = enu[0] + o[0]; N = enu[1] + o[1]; zPt = enu[2] + (o[2] || 0); } else [E, N] = src.utm; [lat, lon] = localLL(E, N); }
    else if (enu) { if (!W.ref) return; const l = OC.enuToLla(enu[0], enu[1], enu[2], W.ref); [lat, lon, zPt] = l; const u = utmOf(lat, lon); if (!u) return; [E, N] = u; }
    else { [E, N] = src.utm; const l = llOfUtm(E, N); if (!l) return; [lat, lon] = l; }
    const pin = { E, N, lat, lon, zPt, kind: src.kind || '', zDsm: zAt('dsm', E, N), zDtm: zAt('dtm', E, N), exact: false };
    W.pin = pin; renderPin(); if (orthoV) orthoV.render();
    // nilai tepat dari resolusi penuh DSM / DTM
    for (const k of ['dsm', 'dtm']) {
      const pr = dem(k); if (!pr) continue;
      try { const S = await pr; const v = await S.exact(E, N); if (seq !== W.pinSeq) return; pin['z' + (k === 'dsm' ? 'Dsm' : 'Dtm')] = v; } catch { }
    }
    pin.exact = true;
    if (!enu && W.local) { const z = pin.zDsm ?? pin.zDtm; if (z != null) enu = [E - W.local.origin[0], N - W.local.origin[1], z - (W.local.origin[2] || 0)]; }
    if (!enu && W.ref) { const z = pin.zDsm ?? pin.zDtm; if (z != null) enu = OC.llaToEnu(lat, lon, z, W.ref); }
    pin.enu = enu;
    if (seq !== W.pinSeq) return;
    renderPin(); if (orthoV) orthoV.render();
  }
  function clearPin() { W.pin = null; W.pinSeq = (W.pinSeq || 0) + 1; renderPin(); if (orthoV) orthoV.render(); }
  function renderPin() {
    const b = el('wsPin'), p = W.pin;
    if (model) model.setPin(p && p.enu ? p.enu : null, p ? tr('Titik') : '');
    if (!p || (W.ctab !== 'ortho' && W.ctab !== 'model')) { b.innerHTML = ''; b.classList.remove('on'); return; }
    const hs = outH(), Nn = nAt(p.lat, p.lon), m = (v) => v != null && isFinite(v) ? nf(v, 3) : null;
    // nilai utama: titik yang diklik (3D) atau permukaan DSM (ortho); sumbernya tampil sebagai lencana
    const zMain = p.zPt ?? p.zDsm ?? p.zDtm, mainL = tr('Titik');
    const kindL = { surf: tr('permukaan'), dsm: tr('permukaan DSM'), dtm: tr('permukaan DTM'), dense: tr('awan titik rapat'), sparse: tr('titik ikat') }[p.kind] || (p.zPt == null && zMain != null ? (p.zDsm != null ? tr('permukaan DSM') : tr('permukaan DTM')) : '');
    const wait = p.exact ? '–' : '…';
    const cell = (k, v, t = '') => `<div class="pc"${t ? ` title="${esc(t)}"` : ''}><span>${esc(k)}</span><b data-noi18n>${v ?? wait}</b></div>`;
    const kv = (k, v) => `<span class="pk">${esc(k)}</span><span class="pv" data-noi18n>${v}</span>`;
    const hsName = hs === 'H' ? tr('ortometrik') + (W.refRes && W.refRes.geoidName ? ` (${W.refRes.geoidName})` : '') : hs === 'h' ? tr('ellipsoid') : W.isCloud ? tr('sesuai berkas') : tr('tinggi foto / GCP apa adanya');
    const zn = W.local ? (W.local.crs ? trS(W.local.crs.name) : tr('Koordinat lokal')) : W.zone ? `WGS84 UTM ${W.zone.zone}${W.zone.south ? 'S' : 'N'}` : 'UTM';
    let oc = '';
    const oc0 = outCrs(); if (oc0) { try { const q = CR.fromLatLon(oc0, p.lat, p.lon); oc = `<div class="ws-pins"><i>${esc(trS(CR.nameOf(oc0)))}</i></div><div class="ws-pinkv">${kv('X', nf(q[0], 3))}${kv('Y', nf(q[1], 3))}</div>`; } catch { } }
    let hh = '';
    if (hs && zMain != null && Nn != null) {
      const h = hs === 'H' ? zMain + Nn : zMain, H = hs === 'H' ? zMain : zMain - Nn;
      hh = `<div class="ws-pins"><i>${esc(tr('Sistem tinggi'))}</i></div><div class="ws-pinc">${cell('h ' + tr('ellipsoid'), m(h), tr('Tinggi ellipsoid'))}${cell('N geoid', m(Nn), tr('Undulasi geoid'))}${cell('H ' + tr('ortometrik'), m(H), tr('Tinggi ortometrik'))}</div>`;
    }
    b.innerHTML = `<div class="ws-pinh"><b>${esc(tr('Identifikasi titik'))}</b><button class="ib" data-w="pincopy" title="${esc(tr('Salin'))}">⧉</button><button class="ib" data-w="pinx" title="${esc(tr('Tutup'))}">✕</button></div>
      <div class="ws-pins"><i>${esc(tr('Ketinggian'))}</i><em>${esc(hsName)}</em></div>
      <div class="ws-pinz"><span>${esc(mainL)}${kindL ? `<small>${esc(kindL)}</small>` : ''}</span><b data-noi18n>${zMain != null ? nf(zMain, 3) + ' m' : wait}</b></div>
      <div class="ws-pinc">${cell('Z DSM', W.files.dsm ? m(p.zDsm) : tr('belum ada'))}${cell('Z DTM', W.files.dtm ? m(p.zDtm) : tr('belum ada'))}${cell('DSM − DTM', p.zDsm != null && p.zDtm != null ? m(p.zDsm - p.zDtm) : '–', tr('Tinggi objek di atas tanah'))}</div>
      <div class="ws-pins"><i>${esc(tr('Koordinat'))}</i><em data-noi18n>${esc(zn)}</em></div>
      <div class="ws-pinkv">${kv('E', nf(p.E, 3))}${kv('N', nf(p.N, 3))}${isFinite(p.lat) ? kv(tr('Lintang'), nf(p.lat, 8) + '°') + kv(tr('Bujur'), nf(p.lon, 8) + '°') : ''}</div>
      ${oc}${hh}${p.exact ? '' : `<div class="muted small">${esc(tr('membaca nilai tepat…'))}</div>`}`;
    b.classList.add('on');
  }
  function pinText() {
    const p = W.pin; if (!p) return '';
    const hs = outH(), Nn = nAt(p.lat, p.lon), z = p.zPt ?? p.zDsm ?? p.zDtm;
    const hh = hs && z != null && Nn != null ? [`h\t${(hs === 'H' ? z + Nn : z).toFixed(3)}`, `N geoid\t${Nn.toFixed(3)}`, `H\t${(hs === 'H' ? z : z - Nn).toFixed(3)}`] : [];
    return [`E\t${p.E.toFixed(3)}`, `N\t${p.N.toFixed(3)}`, isFinite(p.lat) ? `Lat\t${p.lat.toFixed(9)}` : '', isFinite(p.lat) ? `Lon\t${p.lon.toFixed(9)}` : '', p.zPt != null ? `Z\t${p.zPt.toFixed(3)}` : '', p.zDsm != null ? `Z DSM\t${p.zDsm.toFixed(3)}` : '', p.zDtm != null ? `Z DTM\t${p.zDtm.toFixed(3)}` : '', ...hh].filter(Boolean).join('\n');
  }

  // ---------------- permukaan DSM / DTM di tampilan 3D ----------------
  async function loadSurface() {
    if (!model) return;
    const k = W.surf, fk = verKey(k), f = k !== 'none' ? W.files[fk] : null, ok = verKey('ortho');
    if (!f) { W.surfKey = ''; model.setSurface(null); return; }
    const key = `${fk}:${f.mtime}:${f.size}:${W.surfTex}:${fkey(ok)}`;
    if (key === W.surfKey) return; W.surfKey = key;
    busy(tr('Membuat permukaan 3D {k}…', { k: k.toUpperCase() }));
    try {
      if (W.reconP) await W.reconP;
      if (!W.ref && !W.local) throw new Error(tr('Titik acuan model belum ada (foto tanpa GPS)'));
      const S = await dem(fk, 420);
      const crs = S.crs && S.crs.zone ? S.crs : (W.files.crs && W.files.crs.zone ? W.files.crs : W.zone);
      if (!W.local && (!crs || !crs.zone)) throw new Error(tr('Sistem koordinat DEM tidak dikenal'));
      let L = null;
      if (W.surfTex && W.files[ok]) {
        // tekstur 3D lebih rapat daripada pratinjau 2D (maks. 4096 piksel)
        const tk = ok + ':' + fkey(ok); if (!W.tex || W.tex.key !== tk) { closeLayer(W.tex && W.tex.L); W.tex = null; W.tex = { key: tk, L: await rasterPreview(W.files[ok].path, ctx.api, 'ortho', 4096, false) }; }
        L = W.tex.L;
      }
      const w = S.w, h = S.h, n = w * h, pos = new Float32Array(n * 3), xy = new Float64Array(n * 3);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = j * w + i, z = S.z[q]; xy[3 * q] = S.cellX(i); xy[3 * q + 1] = S.cellY(j); xy[3 * q + 2] = isFinite(z) ? z : S.zr[0]; }
      const uvx = Float64Array.from(xy);
      if (W.local) { const [ox, oy, oz = 0] = W.local.origin; for (let q = 0; q < xy.length; q += 3) { xy[q] -= ox; xy[q + 1] -= oy; xy[q + 2] -= oz; } }
      else utmToEnuPts(xy, [0, 0], crs);
      pos.set(xy);
      const idx = [];
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
        if (isFinite(S.z[a]) && isFinite(S.z[b]) && isFinite(S.z[c]) && isFinite(S.z[d])) idx.push(a, c, b, b, c, d);
      }
      let uv = null, col = null;
      if (L) {
        uv = new Float32Array(n * 2); const bw = L.box[2] - L.box[0], bh = L.box[3] - L.box[1];
        for (let q = 0; q < n; q++) { uv[2 * q] = (uvx[3 * q] - L.box[0]) / bw; uv[2 * q + 1] = (L.box[3] - uvx[3 * q + 1]) / bh; }
      } else col = demColors(S);
      if (W.surf !== k || W.closed || verKey(k) !== fk) return;
      model.setSurface({ pos, idx: Uint32Array.from(idx), uv, col, tex: L ? L.bmp : null }, k);
    } catch (e) { W.surfKey = ''; toast(tr('Permukaan 3D gagal dibuat') + ': ' + (e.message || e), 'error'); }
    busy('');
  }
  // warna ketinggian × bayangan bukit (sama dengan pratinjau DEM di tab Ortho)
  function demColors(S) {
    const { w, h, z, zr } = S, out = new Uint8Array(w * h * 3), px = Math.abs(S.sx), py = Math.abs(S.sy);
    const ramp = [[0, [43, 131, 186]], [0.25, [128, 191, 172]], [0.5, [199, 233, 173]], [0.75, [253, 174, 97]], [1, [215, 25, 28]]];
    const colr = (t) => { for (let j = 1; j < ramp.length; j++) if (t <= ramp[j][0]) { const [a, ca] = ramp[j - 1], [b, cb] = ramp[j], u = (t - a) / (b - a || 1); return ca.map((c, q) => c + (cb[q] - c) * u); } return ramp[ramp.length - 1][1]; };
    const at = (x, y, d) => { if (x < 0 || y < 0 || x >= w || y >= h) return d; const v = z[y * w + x]; return isFinite(v) ? v : d; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = z[i]; if (!isFinite(v)) continue;
      const zx = (at(x + 1, y, v) - at(x - 1, y, v)) / (2 * px), zy = (at(x, y + 1, v) - at(x, y - 1, v)) / (2 * py);
      const L = Math.hypot(zx, zy, 1), sh = Math.max(0, (-zx * -0.5 + zy * 0.5 + 0.7071) / L);
      const c = colr((v - zr[0]) / (zr[1] - zr[0] || 1)), m = 0.45 + 0.55 * sh;
      out[3 * i] = c[0] * m; out[3 * i + 1] = c[1] * m; out[3 * i + 2] = c[2] * m;
    }
    return out;
  }

  // ---------------- tampilan tengah ----------------
  function ensureView(t) {
    const pane = host.querySelector(`.ws-pane[data-pane="${t}"]`);
    if (t === 'model' && !model) {
      try {
        model = new ModelView(pane, { onPick: (n, e) => pickPhoto(n, e), onOpen: (n) => openPhoto(n), onIdentify: (h) => identify({ enu: h.p, kind: h.kind }), onSelect: (sh, e) => pcOnSelect(sh, e), onPickPt: (h, e) => pcPickPt(h, e) });
        for (const k of ['cams', 'sparse', 'dense', 'gcp', 'path']) model.setVisible(k, W.show[k] !== false);
        loadSurface();
      } catch (e) { pane.innerHTML = `<p class="pg-err" style="padding:20px">${esc(tr('Tampilan 3D tidak tersedia (WebGL)'))}: ${esc(e.message || e)}</p>`; model = null; }
      refreshModel(); if (W.dense && W.dense.points) { if (model) { model.setPoints('dense', W.dense.points, W.dense.colors); if (W.pc.ops.length || W.pc.sel.length || W.dense.info || cutMask()) pcRefresh(true); } } else if (W.show.dense) loadDense();
      if (model && W.pc.on) model.setSelectTool(W.pc.tool);
    }
    if (t === 'ortho' && !orthoV) {
      orthoV = new OrthoViewer(pane, {
        edit: CROP.tool,
        getLayer: () => { const L = W.layers[layerKeyNow()]; return L && L.bmp ? L : null; },
        getMsg: () => { const k = layerKeyNow(), L = W.layers[k]; return k === 'none' ? '' : W.files[k] ? (L && L.error && L.n >= 4 ? tr('Gagal membaca {k}', { k: layerName(k) }) : tr('Memuat {k}…', { k: layerName(k) })) : W.p && W.p.status === 'berjalan' ? tr('Ortofoto / DEM belum selesai dibuat') : ''; },
        getPhotos: () => W.show.oPhotos === false || CROP.on() ? [] : W.photos.filter(x => x.utm).map(x => ({ name: x.name, x: x.utm[0], y: x.utm[1], sel: W.sel.has(x.name), on: x.on, aligned: aligned(x) })),
        getGcps: () => W.show.oGcp === false ? [] : gcpList().map(g => ({ ...g, ...(gcpPos(g) || {}) })).filter(g => g.utm).map(g => ({ name: g.name, x: g.utm[0], y: g.utm[1], on: g.on, active: g.name === W.gcpAct })),
        getPin: () => W.pin ? { x: W.pin.E, y: W.pin.N } : null,
        onPick: (n, e) => pickPhoto(n, e),
        onIdentify: (w) => identify({ utm: w }),
        onHover: (w) => {
          const zs = [['DSM', zAt('dsm', w[0], w[1])], ['DTM', zAt('dtm', w[0], w[1])]].filter(q => q[1] != null).map(q => `Z ${q[0]} ${nf(q[1], 2)}`);
          info([`E ${nf(w[0], 2)}`, `N ${nf(w[1], 2)}`, ...zs].join(' · '));
        }
      });
      setTimeout(() => { orthoV.fit(); }, 30);
    }
    if (t === 'photo' && !photoV) {
      photoV = new PhotoViewer(pane, {
        getMarks: () => { if (!W.cur) return []; const out = []; for (const g of gcpList()) { const xy = ((W.ws.gcp.marks || {})[g.name] || {})[W.cur]; if (xy) out.push({ name: g.name, xy, on: g.on, active: g.name === W.gcpAct }); } return out; },
        getEstimates: () => estimates(W.cur).filter(e => !(((W.ws.gcp.marks || {})[e.name] || {})[W.cur])),
        onPlace: (xy) => placeMark(xy),
        onMoveMark: (name, xy) => setMark(name, W.cur, xy, true),
        onContext: (xy, e, hit) => photoMenu(xy, e, hit),
        onInfo: (s) => info(s)
      });
    }
  }
  function setCTab(t) {
    W.ctab = t; LSset('ctab', t);
    host.querySelectorAll('#wsCTabs [data-w="ctab"]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    host.querySelectorAll('.ws-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
    ensureView(t);
    if (t === 'ortho') { for (const q in W.layers) if (W.layers[q] && W.layers[q].error) W.layers[q].retry = true; loadLayer(); loadDems(); }      // tab dibuka lagi = coba baca lagi
    if (t === 'model' && model) model.resize();
    renderCTools(); info(''); renderPin(); renderPcBar(); CROP.render();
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
    showSparse();
    model.setGcps(gcpList().map(g => ({ g, p: gcpPos(g) })).filter(o => o.p && o.p.enu).map(o => ({ name: o.g.name, c: o.p.enu, on: o.g.on, active: o.g.name === W.gcpAct })));
  }
  function refreshViews() { refreshModel(); if (orthoV) orthoV.render(); if (photoV) photoV.render(); }

  // ---------------- sunting awan titik (ala Metashape: seleksi persegi / laso, hapus, potong) ----------------
  // Seleksi dinilai pada awan titik tampilan (PLY ODM, ENU). Operasi disimpan sebagai bentuk layar + matriks kamera,
  // jadi skrip Python menerapkannya tepat sama pada SEMUA titik LAZ ODM (bukan hanya titik yang tampil).
  async function pcLoadState() {
    if (!W.id) return;
    try { const r = await pg.pcState(W.id); if (W.closed) return; W.pc.st = r && r.ok !== false ? r : null; } catch { W.pc.st = null; }
    renderPcBar(); renderTree();
  }
  const pcAnal = () => (W.pc.st && W.pc.st.anal) || null;
  const pcSig = () => { const a = pcAnal(); return OC.pcOpsSig(W.pc.ops) + (a ? '#' + a.id : ''); };
  // suntingan di layar belum sama dengan yang diterapkan ke LAZ
  const pcPending = () => { const st = W.pc.st, a = st && st.applied; return pcSig() !== (a && a.sig || ''); };
  function pcSave() {
    clearTimeout(W.pcSaveT);
    W.pcSaveT = setTimeout(() => { if (W.id) pg.wsSave(W.id, { pcEdit: { ops: W.pc.ops } }).catch(() => { }); }, 300);
  }
  // hasil operasi (terhapus + kelas akhir) untuk titik tampilan; operasi baru di ujung daftar dilanjutkan dari hasil sebelumnya
  function pcEvalNow() {
    const D = W.dense, O = W.pc.ops, e = W.pc.ev;
    if (!O.length && !D.cls) { W.pc.ev = null; return { del: null, cls: null }; }
    if (e && e.D === D && e.ops.length <= O.length && e.ops.every((o, i) => o === O[i])) { if (e.ops.length < O.length) { OC.pcEval(D, O.slice(e.ops.length), e.r); e.ops = O.slice(); e.cnt = null; } return e.r; }
    const r = OC.pcEval(D, O);
    W.pc.ev = { D, ops: O.slice(), r, cnt: null };
    return r;
  }
  const pcCnt = () => { const e = W.pc.ev, D = W.dense; if (!e || !D || !D.cls || e.D !== D) return null; return e.cnt || (e.cnt = OC.pcCounts(D, D.info && D.info.classes, e.r)); };
  const pcColorMode = () => { const D = W.dense || {}; const c = W.pc.color || (D.anal ? 'cls' : D.colors ? 'rgb' : D.z ? 'z' : 'rgb'); return (c === 'rgb' && !D.colors && D.z) ? 'z' : (c === 'int' && !D.int) || (c === 'hag' && !D.hag) || (c === 'cls' && !D.cls) ? 'rgb' : c; };
  // rentang 2–98 % (contoh) supaya noise jauh tidak menghabiskan rentang warna
  const pcRange = (V, n) => { const q = []; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 20000))) q.push(V[i]); q.sort((x, y) => x - y); return [q[Math.floor(q.length * 0.02)], q[Math.floor(q.length * 0.98)]]; };
  // terang-gelap menurut ketinggian (62–110 %) supaya bench & lereng tetap terbaca saat diwarnai per kelas
  function pcShade() { const D = W.dense; if (D.shade) return D.shade; const n = D.n, V = D.z, s = new Uint8Array(n), [lo, hi] = pcRange(V, n); for (let i = 0; i < n; i++) s[i] = 124 + 96 * Math.max(0, Math.min(1, (V[i] - lo) / (hi - lo || 1))); return (D.shade = s); }
  // warna titik: asli · kelas · ketinggian · tinggi di atas tanah · intensitas
  function pcColors(cls) {
    const D = W.dense, m = pcColorMode(), n = D.n;
    if (m === 'rgb') return D.colors;
    if (m !== 'cls' && W.pc.colC && W.pc.colC.m === m && W.pc.colC.D === D) return W.pc.colC.c;
    const c = new Uint8Array(3 * n);
    if (m === 'cls') { const L = new Uint8Array(768); for (let k = 0; k < 256; k++) L.set(OC.pcClassInfo(k).col, 3 * k); const s = pcShade(); for (let i = 0; i < n; i++) { const k = 3 * cls[i], f = s[i] / 200; c[3 * i] = Math.min(255, L[k] * f); c[3 * i + 1] = Math.min(255, L[k + 1] * f); c[3 * i + 2] = Math.min(255, L[k + 2] * f); } return c; }
    const V = m === 'z' ? D.z : m === 'hag' ? D.hag : D.int;
    const [lo, hi] = pcRange(V, n), ramp = [[43, 131, 186], [128, 191, 172], [199, 233, 173], [253, 174, 97], [215, 25, 28]];
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, Math.min(1, (V[i] - lo) / (hi - lo || 1)));
      if (m === 'int') { c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = 40 + 215 * t; continue; }
      const u = Math.min(3.9999, t * 4), j = Math.floor(u), f = u - j; for (let k = 0; k < 3; k++) c[3 * i + k] = ramp[j][k] + (ramp[j + 1][k] - ramp[j][k]) * f;
    }
    W.pc.colC = { m, D, c };
    return c;
  }
  // hitung ulang topeng (masks) & gambar ulang awan rapat: titik terhapus / kelas tersembunyi tidak digambar, terpilih merah
  function pcRefresh(delToo) {
    showSparse(true);
    const D = W.dense; if (!D || !D.points) { renderPcBar(); return; }
    const P = D.points, n = D.n || Math.floor(P.length / 3);
    if (!D.n) D.n = n;
    const r = pcEvalNow(); W.pc.del = r.del;
    W.pc.selM = W.pc.sel.length ? OC.pcSelect({ ...D, cls: r.cls }, W.pc.sel) : null;
    const del = r.del, sel = W.pc.selM, cls = r.cls, hid = cls && W.pc.hide.size ? W.pc.hide : null, C = pcColors(cls);
    let nd = 0, ns = 0, m = 0;
    const map = new Int32Array(n), cut = cutMask();
    for (let i = 0; i < n; i++) { if (del && del[i]) { nd++; continue; } if (sel && sel[i]) ns++; if ((hid && hid.has(cls[i])) || (cut && !cut[i])) continue; map[m++] = i; }
    W.pc.nDel = nd; W.pc.nSel = ns;
    if (model) {
      if (m === n && !sel) { W.pc.map = null; model.setPoints('dense', P, C, true); }
      else {
        const pos = new Float32Array(3 * m), col = new Uint8Array(3 * m);
        for (let k = 0; k < m; k++) {
          const i = map[k];
          pos[3 * k] = P[3 * i]; pos[3 * k + 1] = P[3 * i + 1]; pos[3 * k + 2] = P[3 * i + 2];
          if (sel && sel[i]) { col[3 * k] = 239; col[3 * k + 1] = 68; col[3 * k + 2] = 68; }
          else if (C) { col[3 * k] = C[3 * i]; col[3 * k + 1] = C[3 * i + 1]; col[3 * k + 2] = C[3 * i + 2]; }
          else { col[3 * k] = col[3 * k + 1] = col[3 * k + 2] = 203; }
        }
        W.pc.map = map.subarray(0, m);
        model.setPoints('dense', pos, col, true);
      }
    }
    renderPcBar();
  }
  // tambahkan bentuk ke seleksi; kelas yang disembunyikan tidak pernah ikut terpilih
  function pcAdd(sh, mode) {
    const s = { ...sh, mode: mode === 'sub' || mode === 'and' ? mode : 'add' };
    if (mode === 'new') W.pc.sel = [s];
    else if ((mode === 'sub' || mode === 'and') && !W.pc.sel.length) return;
    else W.pc.sel.push(s);
    const c = pcCnt();
    if (W.pc.hide.size && c && s.mode === 'add') W.pc.sel.push({ k: 'cls', c: Object.keys(c.cls).map(Number).filter(k => !W.pc.hide.has(k)), mode: 'and', auto: 1 });
    pcRefresh();
  }
  function pcOnSelect(sh, e) {
    if (!W.pc.on) { if (W.phSel) phOnSelect(sh, e); return; }
    if (!sh) { if (!(e && (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)) && W.pc.sel.length) { W.pc.sel = []; pcRefresh(); } return; }
    pcAdd({ m: sh.m, poly: OC.simplifyPoly(sh.poly) }, sh.mode);
  }
  const evMode = (e) => !e ? 'new' : e.shiftKey ? 'add' : (e.ctrlKey || e.altKey || e.metaKey) ? 'sub' : 'new';
  // klik titik awan: pilih objek utuh, ambil contoh warna, atau titik bidang
  function pcPickPt(h, e) {
    if (!W.pc.on) return;
    const D = W.dense, i = h && h.index != null ? (W.pc.map ? W.pc.map[h.index] : h.index) : -1;
    if (W.pc.pick) {
      if (i < 0) { toast(tr('Klik tepat di titik awan'), 'warn'); return; }
      const f = W.pc.f;
      if (W.pc.pick === 'rgb') { if (D.colors) f.rgb.c = [D.colors[3 * i], D.colors[3 * i + 1], D.colors[3 * i + 2]]; pcSetPick(''); return; }
      f.plane.pts.push([D.points[3 * i], D.points[3 * i + 1], D.points[3 * i + 2]]);
      if (f.plane.pts.length < 3) { renderPcBar(); return; }
      f.plane.pts = f.plane.pts.slice(0, 3);
      if (!OC.planeOf3(...f.plane.pts)) { f.plane.pts = []; toast(tr('Tiga titik itu segaris — ulangi'), 'warn'); renderPcBar(); return; }
      pcSetPick(''); return;
    }
    if (W.pc.tool !== 'obj') return;
    if (i < 0) { if (evMode(e) === 'new' && W.pc.sel.length) { W.pc.sel = []; pcRefresh(); } return; }
    if (!D.obj) { toast(tr('Jalankan Analisa otomatis dulu supaya objek dikenali'), 'warn'); return; }
    if (!D.obj[i]) { toast(tr('Titik itu bagian tanah — klik objeknya, atau pakai persegi / laso'), 'warn'); return; }
    pcAdd({ k: 'obj', o: [D.obj[i]] }, evMode(e));
  }
  function pcSetPick(k) { W.pc.pick = k; if (k === 'plane') W.pc.f.plane.pts = []; if (model) model.setSelectTool(k ? 'pick' : W.pc.tool); renderPcBar(); }
  // titik tampilan dari LAZ (Z asli, intensitas, kelas) — proyek ODM memuat PLY dulu; dibuat saat filter pertama kali dipakai
  async function pcNeedView() {
    if (W.dense && W.dense.z) return true;
    const st = W.pc.st || {}; if (!st.laz) { toast(tr('LAZ ODM belum ada — suntingan baru dapat diterapkan sesudah tahap georeferensi'), 'warn'); return false; }
    return pcRunTask(tr('Menyiapkan titik LAZ untuk filter…'), () => pg.pcView(W.id, pcFrame()));
  }
  const pcFrame = () => { const c = W.files.crs || {}; return W.isCloud ? {} : { zone: c.zone, south: !!c.south, ref: pcRefLla() }; };
  async function pcRunTask(msg, fn) {
    if (W.pc.busy) return false;
    W.pc.busy = msg; renderPcBar();
    let r = null;
    try { r = await fn(); if (!r || r.ok === false) throw new Error((r && r.error) || 'gagal'); }
    catch (e) { r = null; toast(tr('Pengolahan awan titik gagal') + ': ' + trS(String(e.message || e)), 'error'); }
    await pcReload(!!r);
    return r || false;
  }
  // muat ulang status + titik tampilan; panel tetap 'sibuk' sampai titiknya siap (tombol tidak boleh aktif saat W.dense masih kosong)
  async function pcReload(need) {
    try { if (!W.closed) { await pcLoadState(); await loadArtifacts(false); while (W.denseLoading) await new Promise(q => setTimeout(q, 60)); if (need && W.files.dense && !W.dense) await loadDense(); } }
    catch (e) { console.warn('awan titik', e); }
    W.pc.busy = ''; if (!W.closed) renderPcBar();
  }
  async function pcAnalyze() {
    const st = W.pc.st || {}; if (!st.laz) { toast(tr('Awan titik LAZ belum ada'), 'warn'); return false; }
    const dep = W.pc.ops.filter(OC.pcOpNeedsAnal).length;
    if (dep) {
      const ok = await message(tr('Analisa otomatis'), `<p>${esc(tr('{n} suntingan yang memakai kelas / objek dari analisa lama akan dibuang. Suntingan persegi, laso, ketinggian dan warna tetap. Lanjutkan?', { n: dep }))}</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Lanjutkan', primary: true, value: 1 }] });
      if (!ok) return false;
    }
    const P = OC.PC_PRESETS[W.pc.auto.preset] ? W.pc.auto.preset : 'tambang';
    const r = await pcRunTask(tr('Analisa otomatis berjalan…'), () => pg.pcClassify(W.id, { ...pcFrame(), params: { ...W.pc.auto, preset: P } }));
    if (!r) return false;
    if (dep) { W.pc.ops = W.pc.ops.filter(o => !OC.pcOpNeedsAnal(o)); W.hist.u = W.hist.u.filter(e => e.kind !== 'pc'); W.hist.r = W.hist.r.filter(e => e.kind !== 'pc'); renderHist(); pcSave(); }
    W.pc.sel = []; W.pc.hide.clear(); W.pc.color = 'cls'; pcRefresh(true);
    const c = r.info.classes; toast(tr('Analisa selesai: {n} titik dikelompokkan, {k} titik bukan tanah', { n: nf(r.total), k: nf(r.total - (c[2] || 0)) }), 'ok');
    return r;
  }
  // filter manual → bentuk seleksi
  function pcFilterShape() {
    const f = W.pc.f, v = f[f.kind];
    if (f.kind === 'rgb') return v.c ? { k: 'rgb', c: v.c, tol: v.tol } : null;
    if (f.kind === 'plane') { const p = v.pts.length === 3 ? OC.planeOf3(...v.pts) : null; return p ? { k: 'plane', ...p, a: v.a, b: v.b } : null; }
    return v.a == null && v.b == null ? null : { k: f.kind, a: v.a, b: v.b };
  }
  async function pcFilter(mode) {
    const kind = W.pc.f.kind;
    if (!(await pcNeedView())) return;
    if (kind === 'hag' && !W.dense.hag) { toast(tr('Tinggi di atas tanah tersedia sesudah Analisa otomatis'), 'warn'); return; }
    if (kind === 'int' && !W.dense.int) { toast(tr('Awan titik ini tidak punya nilai intensitas'), 'warn'); return; }
    if ((kind === 'rgb' || kind === 'green') && !W.dense.colors) { toast(tr('Awan titik ini tidak punya warna'), 'warn'); return; }
    const sh = pcFilterShape();
    if (!sh) { toast(kind === 'rgb' ? tr('Ambil contoh warna dulu') : kind === 'plane' ? tr('Klik 3 titik pada bidang dulu') : tr('Isi batas bawah atau batas atas'), 'warn'); return; }
    pcAdd(sh, mode);
    if (!W.pc.nSel) toast(tr('Tidak ada titik yang cocok'), 'warn');
  }
  async function pcThinOp() {
    const t = W.pc.f.thin; if (!(t.s > 0)) { toast(tr('Isi jarak antar titik'), 'warn'); return; }
    if (!(await pcNeedView())) return;
    pcPush({ t: 'thin', how: t.how, s: t.s, sh: W.pc.sel });
  }
  function pcSetClass() {
    if (!W.pc.nSel) { toast(tr('Belum ada titik terpilih'), 'warn'); return; }
    if (!W.dense.cls) { toast(tr('Jalankan Analisa otomatis dulu'), 'warn'); return; }
    pcPush({ t: 'cls', to: W.pc.to, sh: W.pc.sel });
  }
  function pcPush(o) {
    const op = OC.pcOpClean(o); if (!OC.pcOpOk(op)) return;
    pcOpsTo(W.pc.ops.concat([op]), { del: 'hapus titik awan', crop: 'potong awan titik', cls: 'ubah kelas titik', thin: 'tipiskan awan titik' }[op.t] || 'sunting awan titik');
  }
  // ganti daftar suntingan awan titik sebagai satu langkah riwayat
  function pcOpsTo(ops, label) {
    const before = W.pc.ops, set = (L) => { W.pc.ops = L; W.pc.sel = []; pcSave(); pcRefresh(true); };
    set(ops); hist('pc', label, () => set(before), () => set(ops));
  }
  function pcOp(t) {
    if (!W.pc.sel.length || !W.pc.nSel) { toast(tr('Belum ada titik terpilih — seret persegi / laso di atas awan titik'), 'warn'); return; }
    // potong: kelas yang disembunyikan ikut dipertahankan (yang tidak terlihat tidak boleh terhapus diam-diam)
    pcPush({ t, sh: t === 'crop' && W.pc.hide.size ? W.pc.sel.concat([{ k: 'cls', c: [...W.pc.hide], mode: 'add' }]) : W.pc.sel });
  }
  function pcUndo() {
    if (W.pc.sel.length) { if (W.pc.sel.pop().auto) W.pc.sel.pop(); pcRefresh(); return; }
    const u = W.hist.u;
    if (u.length && u[u.length - 1].kind === 'pc') return doHist(false);
    if (W.pc.ops.length) pcOpsTo(W.pc.ops.slice(0, -1), 'batalkan suntingan awan titik terakhir');   // suntingan dari sesi sebelumnya
  }
  function pcSetOn(on) {
    W.pc.on = !!on;
    if (on && W.ctab !== 'model') setCTab('model');
    if (on && !W.show.dense) { W.show.dense = true; LSset('show', W.show); if (model) model.setVisible('dense', true); }
    if (on && W.files.dense && !W.dense) loadDense();
    if (!on && W.pc.sel.length) { W.pc.sel = []; pcRefresh(); }
    // permukaan DSM / DTM menutupi titik: disembunyikan selama menyunting (pilihan pengguna tidak diubah)
    if (on && W.surf !== 'none' && !W.pc.surfPrev) { W.pc.surfPrev = W.surf; W.surf = 'none'; loadSurface(); }
    if (!on && W.pc.surfPrev) { W.surf = W.pc.surfPrev; W.pc.surfPrev = ''; loadSurface(); }
    W.pc.pick = '';
    W.phSel = false;
    if (W.files.crop && W.ver === 'cut' && W.dense && W.dense.points) pcRefresh();      // menyunting selalu pada awan titik utuh
    if (model) model.setSelectTool(on ? W.pc.tool : null);
    if (on) pcLoadState();
    renderCTools(); renderPcBar();
  }
  const pcRefLla = () => { const r = W.ref || {}; return { lat: r.lat ?? r.latitude, lon: r.lon ?? r.longitude, alt: r.alt ?? r.altitude ?? 0 }; };
  async function pcApplyNow(restore) {
    if (W.pc.busy) return;
    const crs = W.files.crs || {};
    if (!restore && !W.isCloud && !(crs.zone && W.ref)) { toast(tr('Zona UTM / titik acuan model belum diketahui — tunggu hasil penyelarasan dimuat'), 'warn'); return; }
    if (restore) {
      const ok = await message(tr('Kembalikan awan titik asli'), `<p>${esc(tr('Semua titik yang dihapus dikembalikan ke awan titik LAZ dan daftar suntingan dikosongkan. Lanjutkan?'))}${pcAnal() ? ' ' + esc(tr('Hasil analisa otomatis juga dibuang.')) : ''}</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Kembalikan', primary: true, value: 1 }] });
      if (!ok) return;
    }
    const ops = restore ? [] : W.pc.ops;
    W.pc.busy = restore ? tr('Mengembalikan awan titik asli…') : tr('Menerapkan suntingan ke awan titik LAZ…'); renderPcBar();
    try {
      const r = await pg.pcApply(W.id, { ops, restore: !!restore, ...pcFrame() });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'gagal');
      if (restore) { W.pc.hide.clear(); W.pc.color = ''; pcOpsTo([], 'kembalikan awan titik asli'); toast(tr('Awan titik asli dikembalikan'), 'ok'); }
      else if (!r.deleted) toast(tr('Kelas titik ditulis ke awan titik LAZ. Bangun ulang DSM/DTM agar DTM memakai kelas tanah yang baru.'), 'ok');
      else toast(tr('{d} dari {n} titik dihapus dari awan titik LAZ. Bangun ulang DSM/DTM agar permukaan ikut bersih.', { d: nf(r.deleted), n: nf(r.total) }), 'ok');
    } catch (e) { toast(tr('Sunting awan titik gagal') + ': ' + (e.message || e), 'error'); }
    await pcReload(false);
  }
  async function pcRebuildDem() {
    const st = W.pc.st;
    if (pcPending()) { toast(tr('Terapkan suntingan ke awan titik dulu'), 'warn'); return; }
    if (W.isCloud) return pcCloudDem();
    if (W.p && W.p.status === 'berjalan') { toast(tr('Tunggu pengolahan ODM selesai'), 'warn'); return; }
    const extra = W.dirty ? `<p class="pg-warn">⚠ ${esc(tr('Foto / GCP juga diubah: perubahan itu TIDAK dipakai di sini (hanya DSM/DTM yang dibangun ulang). Proses ulang dari awal akan membuat awan titik baru dan suntingan harus diterapkan lagi.'))}</p>` : '';
    const ok = await message(tr('Bangun ulang DSM/DTM'), `<p>${esc(tr('ODM mengulang mulai tahap DSM/DTM (odm_dem) memakai awan titik LAZ {s}. Ortofoto, laporan & hasil proyeksi ulang ikut diperbarui.', { s: st && st.applied ? tr('yang sudah disunting') : tr('asli') }))}</p>${extra}`, { buttons: [{ label: 'Batal', value: null }, { label: 'Bangun ulang', primary: true, value: 1 }] });
    if (!ok) return;
    try { const r = await pg.start(W.id, { from: 'odm_dem' }); if (r && r.ok === false) throw new Error(r.error); toast(tr('ODM membangun ulang DSM/DTM…'), 'ok'); }
    catch (e) { toast(tr('Tidak dapat memulai') + ': ' + (e.message || e), 'error'); }
    pcLoadState();
  }
  // DSM / DTM proyek awan titik luar (dibuat MineGeo dari kelas titik; ODM tidak dipakai karena tidak ada foto)
  async function pcCloudDem() {
    const c = (W.pc.st && W.pc.st.applied && W.pc.st.applied.classes) || (W.dense && W.dense.info && W.dense.info.classes) || {}, g = c[2] || 0;
    const body = document.createElement('div'); body.className = 'pr-dlg';
    const d = LS('demres', 0);
    body.innerHTML = `<label class="pr-row"><span>${esc(tr('Ukuran piksel'))}</span><div><select data-k="res">${[[0, 'Otomatis (sesuai kerapatan titik)'], [0.05, '0.05 m'], [0.1, '0.1 m'], [0.2, '0.2 m'], [0.5, '0.5 m'], [1, '1 m'], [2, '2 m']].map(([v, l]) => `<option value="${v}" ${+d === v ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></div></label>
      <label class="pr-ck"><input type="checkbox" data-k="dsm" checked> ${esc(tr('DSM (titik tertinggi, tanpa noise)'))}</label>
      <label class="pr-ck"><input type="checkbox" data-k="dtm" ${g ? 'checked' : 'disabled'}> ${esc(tr('DTM (titik kelas tanah saja)'))}</label>
      ${g ? '' : `<div class="pg-warn"><div>⚠ ${esc(tr('Belum ada titik berkelas tanah — jalankan Analisa otomatis lalu Terapkan untuk membuat DTM.'))}</div></div>`}
      <p class="muted small">${esc(tr('Lubang bekas objek yang dihapus diisi interpolasi dari tanah di sekelilingnya.'))}</p>`;
    const ok = await message(tr('Buat DSM/DTM'), '', { body, buttons: [{ label: 'Batal', value: null }, { label: 'Buat', primary: true, value: 1 }] });
    if (!ok) return;
    const q = (k) => body.querySelector(`[data-k="${k}"]`), o = { res: +q('res').value, dsm: q('dsm').checked, dtm: q('dtm').checked };
    if (!o.dsm && !o.dtm) return;
    LSset('demres', o.res);
    const r = await pcRunTask(tr('Membuat DSM/DTM…'), () => pg.pcDem(W.id, o));
    if (r) toast(tr('DSM/DTM selesai: {w} × {h} piksel, {s} m', { w: nf(r.w), h: nf(r.h), s: nf(r.res, 2) }), 'ok');
  }
  const PC_STEP = { baca: 'membaca titik', voxel: 'meringkas titik', gugus: 'mencari titik terpisah', tanah: 'mencari permukaan tanah', jarak: 'mengukur jarak ke tanah', terpisah: 'menilai titik terpisah', objek: 'mengenali objek', 'semua titik': 'menerapkan ke semua titik', tampil: 'menyiapkan tampilan', salin: 'menyalin berkas', dem: 'membuat grid', tulis: 'menulis berkas', selesai: 'selesai' };
  function pcTabAuto(dis) {
    const a = pcAnal(), A = W.pc.auto, P = OC.PC_PRESETS[A.preset] || OC.PC_PRESETS.tambang;
    const num = (k, l, t) => `<label title="${esc(tr(t))}">${esc(tr(l))}<input type="number" step="any" min="0" data-w="pcau" data-k="${k}" value="${A[k] ?? ''}" placeholder="${P[k]}"></label>`;
    return `<div class="ws-pcr"><label class="ws-pcl">${esc(tr('Preset'))} <select data-w="pcpreset">${Object.entries(OC.PC_PRESETS).map(([k, v]) => `<option value="${k}" ${k === (A.preset || 'tambang') ? 'selected' : ''}>${esc(tr(v.label))}</option>`).join('')}</select></label><button class="btn sm" data-w="pcadv">${W.pc.adv ? '▾' : '▸'} ${esc(tr('Batas analisa'))}</button></div>
      ${W.pc.adv ? `<div class="ws-pcg">${num('dist', 'Jarak objek dari tanah (m)', 'Titik yang lebih dekat dari ini ke permukaan dianggap tanah')}${num('below', 'Di bawah permukaan (m)', 'Titik lebih rendah dari ini di bawah tanah dianggap salah')}${num('hmax', 'Batas melayang (m)', 'Titik lebih tinggi dari ini di atas tanah dianggap melayang')}${num('win', 'Radius objek terbesar (m)', 'Setengah lebar objek terbesar yang boleh dianggap bukan tanah')}${num('slope', 'Kelandaian (m/m)', 'Lebih kecil = lebih banyak titik dianggap objek')}${num('cell', 'Grid tanah (m)', 'Kosong = otomatis')}</div>` : ''}
      <div class="ws-pcr"><button class="btn sm ${a ? '' : 'primary'}" data-w="pcanal" ${dis}>✦ ${esc(a ? tr('Analisa ulang') : tr('Analisa otomatis'))}</button><button class="btn sm" data-w="pcng" ${a ? '' : 'disabled'} title="${esc(tr('Pilih semua titik selain kelas Tanah'))}">${esc(tr('Pilih semua bukan tanah'))}</button></div>
      <div class="ws-pcs">${a ? esc(tr('Objek dikenali: {a} alat & bangunan · {v} vegetasi · {u} belum pasti', { a: nf((a.objects || {}).alat), v: nf((a.objects || {})['5']), u: nf((a.objects || {})['1']) })) : esc(tr('Setiap titik diberi kelas: tanah, alat & bangunan, vegetasi, di bawah permukaan, jauh / melayang, atau belum pasti. Tidak ada yang dihapus sebelum Anda memilihnya.'))}</div>`;
  }
  function pcTabSel() {
    const t = W.pc.tool, b = (k, ic, l, h) => `<button class="btn sm ${t === k ? 'on' : ''}" data-w="pctool" data-t="${k}" title="${esc(tr(h))}">${ic} ${esc(tr(l))}</button>`;
    return `<div class="ws-pcr"><span class="seg">${b('rect', '▭', 'Persegi', 'Seleksi persegi')}${b('lasso', '◌', 'Laso', 'Seleksi laso (bebas)')}${b('obj', '◎', 'Objek', 'Klik satu objek: semua titik yang tersambung ikut terpilih (sesudah Analisa otomatis)')}</span>
        <span class="seg"><button class="btn sm" data-w="top" title="${esc(tr('Pandangan atas'))}">${esc(tr('Atas'))}</button><button class="btn sm" data-w="pcview" data-t="front" title="${esc(tr('Tampak depan (dari selatan)'))}">${esc(tr('Depan'))}</button><button class="btn sm" data-w="pcview" data-t="side" title="${esc(tr('Tampak samping (dari barat)'))}">${esc(tr('Samping'))}</button></span></div>`;
  }
  function pcTabFilter() {
    const f = W.pc.f, k = f.kind, v = f[k], D = W.dense || {}, o = (q, l) => `<option value="${q}" ${q === k ? 'selected' : ''}>${esc(tr(l))}</option>`;
    const inp = (key, l, ph = '') => `<label>${esc(tr(l))}<input type="number" step="any" data-w="pcf" data-k="${key}" value="${v[key] ?? ''}" placeholder="${esc(ph)}"></label>`;
    let h = '', note = '';
    if (k === 'rgb') { h = `<label>${esc(tr('Contoh warna'))}<span class="ws-pcr" style="margin:0"><i class="ws-sw big" style="background:${v.c ? `rgb(${v.c.join(',')})` : 'transparent'}"></i><button class="btn sm ${W.pc.pick === 'rgb' ? 'on' : ''}" data-w="pcpick" data-t="rgb">${esc(tr('Ambil dari titik'))}</button></span></label>${inp('tol', 'Toleransi (0–441)')}`; }
    else if (k === 'green') { h = inp('a', 'Kehijauan minimum'); note = 'Titik yang lebih hijau dari batas ini; 0.06 cocok untuk kebanyakan tumbuhan.'; }
    else if (k === 'plane') { h = `<label>${esc(tr('Bidang (3 titik)'))}<button class="btn sm ${W.pc.pick === 'plane' ? 'on' : ''}" data-w="pcpick" data-t="plane">${esc(W.pc.pick === 'plane' ? tr('Klik titik {i} dari 3', { i: v.pts.length + 1 }) : v.pts.length === 3 ? tr('✓ Ambil ulang') : tr('Klik 3 titik'))}</button></label><span></span>${inp('a', 'Dari jarak (m)', tr('tidak dibatasi'))}${inp('b', 'Sampai jarak (m)', tr('tidak dibatasi'))}`; note = 'Jarak tegak lurus bidang: minus = di bawah bidang, plus = di atas bidang.'; }
    else if (k === 'thin') { h = `<label>${esc(tr('Cara'))}<select data-w="pcf" data-k="how">${[['vox', 'Jarak merata 3D (oktree)'], ['min', 'Titik terendah per sel'], ['max', 'Titik tertinggi per sel']].map(([q, l]) => `<option value="${q}" ${q === v.how ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></label>${inp('s', 'Ukuran sel (m)')}`; note = 'Berlaku untuk titik terpilih; tanpa pilihan berlaku untuk seluruh awan titik.'; }
    else {
      const R = k === 'z' && D.info ? [D.info.box[2], D.info.box[5]] : k === 'int' && D.info && D.info.intRange ? [D.info.intRange[0], D.info.intRange[3]] : null;
      h = inp('a', 'Dari', R ? nf(R[0], k === 'z' ? 1 : 0) : tr('tidak dibatasi')) + inp('b', 'Sampai', R ? nf(R[1], k === 'z' ? 1 : 0) : tr('tidak dibatasi'));
      if (k === 'hag') note = 'Tinggi titik di atas permukaan tanah hasil Analisa otomatis.'; if (k === 'int') note = 'Pantulan / reflectance pemindai laser yang tersimpan di berkas LAS.';
    }
    const B = (m, l, dis) => `<button class="btn sm ${m === 'new' ? 'primary' : ''}" data-w="pcfil" data-t="${m}" ${dis ? 'disabled' : ''}>${esc(tr(l))}</button>`;
    return `<div class="ws-pcr"><label class="ws-pcl">${esc(tr('Filter'))} <select data-w="pcfk">${o('rgb', 'Warna')}${o('green', 'Kehijauan (tumbuhan)')}${o('z', 'Ketinggian (Z)')}${o('hag', 'Tinggi di atas tanah')}${o('plane', 'Bidang')}${o('int', 'Intensitas / reflectance')}${o('thin', 'Penipisan')}</select></label></div>
      <div class="ws-pcg">${h}</div>${note ? `<div class="ws-pcs">${esc(tr(note))}</div>` : ''}
      <div class="ws-pcr">${k === 'thin' ? `<button class="btn sm primary" data-w="pcthin">${esc(W.pc.sel.length ? tr('Tipiskan titik terpilih') : tr('Tipiskan semua'))}</button>` : B('new', 'Pilih') + B('add', 'Tambah', !W.pc.sel.length) + B('sub', 'Kurangi', !W.pc.sel.length) + B('and', 'Saring pilihan', !W.pc.sel.length)}</div>`;
  }
  // daftar kelas: tampil / sembunyi, jumlah titik, klik nama = pilih semua titik kelas itu
  function pcClassList() {
    const c = pcCnt(); if (!c || !(W.dense.anal || Object.keys(c.cls).length > 1)) return '';
    const ord = OC.PC_CLASSES.map(q => q.c), k = Object.keys(c.cls).map(Number).sort((a, b) => ((ord.indexOf(a) + 1) || 99 + a) - ((ord.indexOf(b) + 1) || 99 + b));
    const D = W.dense, md = pcColorMode(), co = (v, l, ok) => ok ? `<option value="${v}" ${v === md ? 'selected' : ''}>${esc(tr(l))}</option>` : '';
    return `<div class="ws-pcc">${k.map(q => { const i = OC.pcClassInfo(q); return `<div class="ws-pcci"><input type="checkbox" data-w="pcvis" data-c="${q}" ${W.pc.hide.has(q) ? '' : 'checked'} title="${esc(tr('Tampilkan / sembunyikan'))}"><i class="ws-sw" style="background:rgb(${i.col.join(',')})"></i><button data-w="pccls" data-c="${q}" title="${esc(tr('Pilih semua titik kelas ini'))}">${esc(i.name ? tr(i.name) : tr('Kelas {n}', { n: q }))}</button><span>${c.exact ? '' : '±'}${nf(c.cls[q])}</span></div>`; }).join('')}
      <div class="ws-pcr"><label class="ws-pcl">${esc(tr('Warna titik'))} <select data-w="pccol">${co('rgb', 'Warna asli', D.colors)}${co('cls', 'Kelas', D.cls)}${co('z', 'Ketinggian', D.z)}${co('hag', 'Tinggi di atas tanah', D.hag)}${co('int', 'Intensitas', D.int)}</select></label></div></div>`;
  }
  function renderPcBar() {
    const b = el('wsPcBar'); if (!b) return;
    if (!W.pc.on || W.ctab !== 'model') { b.classList.remove('on'); b.innerHTML = ''; W.pc.html = ''; return; }
    const st = W.pc.st || {}, a = st.applied, an = pcAnal(), run = st.run && st.run.state === 'berjalan' ? st.run : W.p && W.p.pcRun && W.p.pcRun.state === 'berjalan' ? W.p.pcRun : null;
    const n = W.dense && W.dense.n || 0, pend = pcPending(), odmRun = W.p && W.p.status === 'berjalan';
    let busyNow = W.pc.busy || (run ? tr('Awan titik sedang diproses…') : '');
    if (busyNow && run && run.step) busyNow += ` ${nf(run.pct)} % · ${tr(PC_STEP[run.step] || run.step)}`;
    let stat;
    if (!W.files.dense) stat = tr('Awan titik rapat belum ada');
    else if (!W.dense || !W.dense.points) stat = tr('Memuat awan titik rapat…');
    else stat = tr('{s} terpilih · {d} dihapus dari {n} titik tampilan', { s: nf(W.pc.nSel), d: nf(W.pc.nDel), n: nf(n) });
    let st2 = '';
    const demL = W.isCloud ? (!st.dem ? tr('DSM/DTM belum dibuat') : st.demSame ? tr('DSM/DTM sudah dibangun ulang') : tr('DSM/DTM belum dibangun ulang')) : st.demAfter && !odmRun ? tr('DSM/DTM sudah dibangun ulang') : tr('DSM/DTM belum dibangun ulang');
    if (!st.laz) st2 = tr('LAZ ODM belum ada — suntingan baru dapat diterapkan sesudah tahap georeferensi');
    else if (pend) st2 = '⚠ ' + (W.pc.ops.length ? tr('{k} operasi belum diterapkan ke LAZ', { k: W.pc.ops.length }) : an ? tr('Kelas hasil analisa belum ditulis ke LAZ') : tr('Daftar suntingan kosong — terapkan untuk mengembalikan LAZ asli'));
    else if (a) st2 = '✓ ' + (a.deleted ? tr('Diterapkan: {d} dari {n} titik LAZ dihapus', { d: nf(a.deleted), n: nf(a.total) }) : tr('Diterapkan: kelas titik ditulis ke LAZ')) + ' · ' + demL;
    else st2 = tr('LAZ asli: {n} titik', { n: nf(st.n) });
    if (st.stale) st2 += ' · ' + tr('ODM menulis awan titik baru: suntingan perlu diterapkan lagi');
    const dis = (c) => c ? 'disabled' : '', tab = W.pc.tab, T = (k, l) => `<button class="${tab === k ? 'on' : ''}" data-w="pctab" data-t="${k}">${esc(tr(l))}</button>`;
    const cl = pcClassList(), to = OC.PC_CLASSES.map(q => `<option value="${q.c}" ${q.c === W.pc.to ? 'selected' : ''}>${esc(tr(q.name))}</option>`).join('');
    const demDone = W.isCloud ? st.demSame : st.demAfter;
    const html = `<div class="ws-pch"><b>✂ ${esc(tr('Sunting awan titik'))}</b><button class="ib" data-w="pcdone" title="${esc(tr('Selesai menyunting'))}">✕</button></div>
      <div class="ws-pct">${T('auto', 'Otomatis')}${T('sel', 'Pilih')}${T('filter', 'Filter')}</div>
      ${tab === 'auto' ? pcTabAuto(dis(!st.laz || busyNow || odmRun)) : tab === 'filter' ? pcTabFilter() : pcTabSel()}
      ${cl}
      <div class="ws-pcr"><button class="btn sm danger" data-w="pcdel" ${dis(!W.pc.nSel)} title="Delete">🗑 ${esc(tr('Hapus terpilih'))}</button><button class="btn sm" data-w="pccrop" ${dis(!W.pc.nSel)} title="${esc(tr('Hapus semua titik DI LUAR pilihan'))}">⛶ ${esc(tr('Potong ke pilihan'))}</button><button class="btn sm" data-w="pcclear" ${dis(!W.pc.sel.length)} title="Esc">${esc(tr('Batal pilih'))}</button><button class="btn sm" data-w="pcundo" ${dis(!W.pc.sel.length && !W.pc.ops.length)} title="Ctrl+Z">↶ ${esc(tr('Urungkan'))}</button></div>
      ${cl ? `<div class="ws-pcr"><label class="ws-pcl">${esc(tr('Ubah kelas ke'))} <select data-w="pcto">${to}</select></label><button class="btn sm" data-w="pcsetcls" ${dis(!W.pc.nSel)}>${esc(tr('Ubah'))}</button></div>` : ''}
      <div class="ws-pcs">${esc(stat)}</div><div class="ws-pcs ${pend ? 'warn' : a ? 'ok' : ''}">${esc(st2)}</div>
      <div class="ws-pcr"><button class="btn sm ${pend ? 'primary' : ''}" data-w="pcapply" ${dis(!pend || !st.laz || busyNow || odmRun)}>${esc(tr('Terapkan ke awan titik'))}</button><button class="btn sm ${!pend && (a || W.isCloud) && !demDone ? 'primary' : ''}" data-w="pcdem" ${dis(!st.laz || busyNow || odmRun)}>${esc(W.isCloud ? tr('Buat DSM/DTM') : tr('Bangun ulang DSM/DTM'))}</button><button class="btn sm" data-w="pcrestore" ${dis(!(a || st.backup || an) || busyNow || odmRun)}>${esc(tr('Kembalikan asli'))}</button></div>
      ${busyNow ? `<div class="ws-pcs busy">⏳ ${esc(busyNow)}</div>${run && run.pct ? `<div class="pg-bar sm"><i style="width:${run.pct}%"></i></div>` : ''}` : ''}
      <div class="ws-pchint">${esc(W.pc.pick || (tab === 'sel' && W.pc.tool === 'obj') ? tr('Klik titik = pilih · Shift = tambah · Ctrl = kurangi · seret kiri = putar · seret kanan = geser · roda = zoom') : tr('Seret kiri = pilih · Shift = tambah · Ctrl = kurangi · seret kanan = putar · roda = zoom · Del = hapus · Esc = batal · Ctrl+Z = urungkan'))}</div>`;
    b.classList.add('on');
    if (html === W.pc.html) return;
    W.pc.html = html;
    // isian yang sedang diketik tidak kehilangan fokus saat panel digambar ulang
    const f = document.activeElement, fk = f && b.contains(f) && f.dataset.k ? [f.dataset.w, f.dataset.k, f.value] : null, sc = b.scrollTop;
    b.innerHTML = html; b.scrollTop = sc;
    if (fk) { const e = b.querySelector(`[data-w="${fk[0]}"][data-k="${fk[1]}"]`); if (e) { e.focus(); if (e.tagName === 'INPUT') e.value = fk[2]; } }
  }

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
  // kamera foto: hasil penyelarasan (OpenSfM) atau — sebelum diselaraskan — perkiraan dari EXIF / XMP
  // (posisi GPS + tinggi, arah & kemiringan gimbal DJI, fokus ekuivalen 35 mm), seperti Metashape sebelum "Align Photos"
  function photoCam(name) {
    const s = W.recon && W.recon.shots[name];
    if (s) { const cam = W.recon.cameras[s.cam]; return cam ? { shot: s, cam, src: 'recon' } : null; }
    if (W.recon && alignDone()) return null;
    const x = W.by.get(name), e = x && x.meta && x.meta.exif;
    if (!e || !W.ref || !isFinite(e.lat) || !isFinite(e.lon) || (e.lat === 0 && e.lon === 0)) return null;
    const yaw = isFinite(e.GimbalYawDegree) ? e.GimbalYawDegree : e.FlightYawDegree; if (!isFinite(yaw)) return null;
    const rr = W.refRes && W.refRes.p.get(name);
    const z = rr && isFinite(rr.z) ? rr.z : isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt; if (!isFinite(z)) return null;
    const k = OC.exifCamera({ c: OC.llaToEnu(e.lat, e.lon, z, W.ref), yaw, pitch: isFinite(e.GimbalPitchDegree) ? e.GimbalPitchDegree : -90, roll: e.GimbalRollDegree || 0, w: e.w, h: e.h, f35: e.focal35 });
    return k ? { shot: k, cam: k.cam, src: 'exif' } : null;
  }
  // perkiraan posisi GCP di foto: proyeksi lewat kamera hasil penyelarasan, atau kamera EXIF sebelum diselaraskan
  function estimates(name) {
    if (!name) return [];
    const pc = photoCam(name); if (!pc) return [];
    const out = [];
    for (const g of gcpList()) { if (g.on === false && pc.src === 'exif') continue; const p = gcpWhere(g, pc.src); if (!p) continue; const q = OC.projectPoint(p.X, pc.shot, pc.cam); if (q && q[2]) out.push({ name: g.name, xy: [q[0], q[1]], src: p.src || pc.src }); }
    return out;
  }
  // posisi GCP terbaik yang diketahui (ENU) untuk memperkirakan letaknya di foto lain. Begitu ditandai di foto yang sudah selaras, letaknya
  // dihitung dari penanda itu sendiri — bukan dari koordinat yang diketik / perkiraan, yang bisa meleset sebesar galat GPS foto.
  //   ≥ 2 foto: perpotongan sinar penanda (galat reproyeksi terkecil); 1 foto: titik pada sinar penanda setinggi koordinat GCP
  function gcpWhere(g, src) {
    const p = gcpPos(g), typed = p && p.enu ? { X: p.enu, src: '' } : null;
    if (src !== 'recon' || !W.recon) return typed;
    const m = (W.ws.gcp.marks || {})[g.name]; if (!m) return typed;
    const key = W.reconKey + '|' + JSON.stringify(m) + '|' + (typed ? typed.X.map(v => v.toFixed(3)).join() : ''), c = W.gWhere || (W.gWhere = new Map()), o = c.get(g.name);
    if (o && o.key === key) return o.v;
    const X = OC.markerWhere(m, W.recon.shots, W.recon.cameras, typed && typed.X), v = X ? { X, src: 'mark' } : typed;
    c.set(g.name, { key, v }); return v;
  }
  // foto yang kemungkinan memuat GCP: proyeksi kamera (selaras / EXIF) atau jarak posisi GPS foto
  function gcpPhotos(gname) {
    const g = gcpList().find(x => x.name === gname); if (!g) return [];
    const p = gcpPos(g), wh = gcpWhere(g, 'recon');
    const marked = Object.keys((W.ws.gcp.marks || {})[gname] || {});
    const set = new Map(marked.map(n => [n, -1]));
    const rest = [];
    for (const x of W.photos) {
      const pc = (p && p.enu) || wh ? photoCam(x.name) : null;
      if (!pc) { if (!W.recon) rest.push(x); continue; }
      const q = pc.src === 'recon' && wh ? OC.projectPoint(wh.X, pc.shot, pc.cam) : p && p.enu ? OC.projectPoint(p.enu, pc.shot, pc.cam) : null;
      if (q && q[2] && !set.has(x.name)) set.set(x.name, Math.hypot(q[0] - pc.cam.width / 2, q[1] - pc.cam.height / 2));
    }
    if (p && p.utm && rest.length) {
      const c = OC.gcpCandidates({ x: p.utm[0], y: p.utm[1], z: g.z }, rest.filter(x => x.utm).map(x => ({ name: x.name, x: x.utm[0], y: x.utm[1], alt: x.meta.exif.alt, f35: x.meta.exif.focal35 })));
      for (const k of c) if (k.likely && !set.has(k.name)) set.set(k.name, 1e6 + k.d);
    }
    return [...set.entries()].sort((a, b) => a[1] - b[1]).map(e => e[0]);
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  // pasang / pindahkan penanda GCP di foto (piksel, 0,01 px). Koordinat GCP yang diketik tidak pernah berubah.
  function setMark(gname, photo, xy, activate) {
    if (!photo || !gname || !gcpList().some(g => g.name === gname)) return;
    const m = W.ws.gcp.marks || (W.ws.gcp.marks = {});
    (m[gname] = m[gname] || {})[photo] = [r2(xy[0]), r2(xy[1])];
    refineEst(gcpList().find(g => g.name === gname));
    if (activate && W.gcpAct !== gname) W.gcpAct = gname;
    saveGcp(); if (photoV) photoV.render(); renderBottomSoft();
  }
  // koordinat yang masih perkiraan ikut diperbaiki dari penanda di ≥ 2 foto selaras. Komponen yang sudah diketik tidak disentuh.
  function refineEst(g) {
    if (!OC.gcpApprox(g) || !W.recon || !W.ref) return;
    const ms = OC.markerSolve((W.ws.gcp.marks || {})[g.name], W.recon.shots, W.recon.cameras); if (!ms) return;
    const l = OC.enuToLla(ms.X[0], ms.X[1], ms.X[2], W.ref), c = toGcpCrs(l[0], l[1]); if (!c) return;
    const v = { x: c[0], y: c[1], z: l[2] };
    for (const k of g.est) if (isFinite(v[k])) g[k] = Math.round(v[k] * 1000) / 1000;
  }
  function placeMark(xy) {
    if (!W.cur) return;
    if (!W.gcpAct) { toast(tr('Pilih GCP di kotak "Tandai GCP" (atau di tab Referensi) lalu klik posisinya di foto — atau klik kanan di foto'), 'warn'); return; }
    setMark(W.gcpAct, W.cur, xy);
  }
  // menu klik kanan di foto (seperti Metashape: Place Marker / Remove Marker / Create Marker)
  function photoMenu(xy, e, hit) {
    if (!W.cur) return;
    const items = [], marks = W.ws.gcp.marks || {};
    if (hit && hit.kind === 'mark') {
      items.push({ label: tr('Hapus penanda {g}', { g: hit.name }), danger: true, key: 'Del', fn: () => unmark(hit.name, W.cur) });
      if (W.gcpAct !== hit.name) items.push({ label: tr('Jadikan {g} GCP aktif', { g: hit.name }), fn: () => setGcpAct(hit.name, false) });
      items.push('-');
    } else if (hit && hit.kind === 'est') {
      const est = estimates(W.cur).find(q => q.name === hit.name);
      if (est) items.push({ label: tr('Pasang penanda {g} di posisi perkiraan', { g: hit.name }), fn: () => setMark(hit.name, W.cur, est.xy, true) }, '-');
    }
    if (gcpList().length) {
      items.push({ h: tr('Pasang penanda di sini') });
      for (const g of gcpList().slice(0, 40)) items.push({ label: g.name, key: (marks[g.name] || {})[W.cur] ? tr('pindahkan') : '', fn: () => setMark(g.name, W.cur, xy, true) });
      items.push('-');
    }
    items.push({ label: tr('GCP baru di sini…'), fn: () => newGcpAt(xy) });
    contextMenu(e.clientX, e.clientY, items);
  }
  // GCP baru dari piksel foto: koordinat awal = perpotongan sinar dengan permukaan (DSM bila ada); ketik koordinat ukur di tab Referensi
  function newGcpAt(xy) {
    let k = gcpList().length + 1; while (gcpList().some(g => g.name === 'GCP' + k)) k++;
    const name = 'GCP' + k;
    if (!W.ws.gcp.crs && W.zone) W.ws.gcp.crs = `WGS84 UTM ${W.zone.zone}${W.zone.south ? 'S' : 'N'}`;
    const pc = photoCam(W.cur), x = W.by.get(W.cur);
    let pt = null;
    if (pc && W.ref) {
      const r = OC.pixelRay(xy[0], xy[1], pc.shot, pc.cam);
      if (r && r.d[2] < -1e-3) {
        const gz = gcpList().map(g => gcpPos(g)).filter(q => q && q.enu).map(q => q.enu[2]);
        let u = gz.length ? gz.reduce((a, b) => a + b, 0) / gz.length : r.c[2] - ((x.meta.exif || {}).RelativeAltitude || 100);
        let lla = null;
        for (let it = 0; it < 6; it++) {
          const t = (u - r.c[2]) / r.d[2]; if (!(t > 0)) break;
          const P = [r.c[0] + t * r.d[0], r.c[1] + t * r.d[1], u];
          lla = OC.enuToLla(P[0], P[1], P[2], W.ref);
          const ut = utmOf(lla[0], lla[1]), zs = ut ? zAt('dsm', ut[0], ut[1]) ?? zAt('dtm', ut[0], ut[1]) : null;
          if (zs == null) break;
          const nu = OC.llaToEnu(lla[0], lla[1], zs, W.ref)[2]; if (Math.abs(nu - u) < 0.01) { u = nu; lla = [lla[0], lla[1], zs]; break; } u = nu;
        }
        if (lla) { const c = toGcpCrs(lla[0], lla[1]); if (c) pt = { x: c[0], y: c[1], z: lla[2] }; }
      }
    }
    if (!pt && x && x.meta && x.meta.exif && isFinite(x.meta.exif.lat)) { const c = toGcpCrs(x.meta.exif.lat, x.meta.exif.lon); if (c) pt = { x: c[0], y: c[1], z: 0 }; }
    const r3 = (v) => Math.round(v * 1000) / 1000;
    W.ws.gcp.points.push({ name, x: pt ? r3(pt.x) : 0, y: pt ? r3(pt.y) : 0, z: pt ? r3(pt.z) : 0, on: true, est: ['x', 'y', 'z'] });
    setMark(name, W.cur, xy, true);
    positions(); renderBottom(); renderTree(); renderCTools();
    toast(tr('{g} dibuat dengan koordinat perkiraan — belum dipakai ODM sampai X, Y, Z hasil ukur diketik di tab Referensi', { g: name }), 'ok');
  }
  function unmark(gname, photo) {
    const m = (W.ws.gcp.marks || {})[gname]; if (!m || !m[photo]) return;
    delete m[photo]; saveGcp(); if (photoV) photoV.render(); renderBottomSoft();
  }
  // galat penanda seperti panel Reference Metashape: posisi penanda dari penandaan di foto selaras (triangulasi +
  // minimum galat reproyeksi) dibandingkan dengan koordinat GCP yang diketik, dalam sistem koordinat GCP
  function markerErrors() {
    const key = W.reconKey + '|' + JSON.stringify(W.ws.gcp) + '|' + (W.refRes ? [...W.refRes.gz.values()].join(',') : '');
    if (W.mErr && W.mErr.key === key) return W.mErr.v;
    const v = new Map();
    if (W.recon && W.ref) for (const g of gcpList()) {
      const ms = OC.markerSolve((W.ws.gcp.marks || {})[g.name], W.recon.shots, W.recon.cameras); if (!ms) continue;
      const lla = OC.enuToLla(ms.X[0], ms.X[1], ms.X[2], W.ref), xy = toGcpCrs(lla[0], lla[1]); if (!xy) continue;
      const rz = W.refRes && W.refRes.gz.get(g.name), z0 = rz != null && isFinite(rz) ? rz : g.z;
      const d = [xy[0] - g.x, xy[1] - g.y, lla[2] - z0];
      if (OC.gcpApprox(g)) { v.set(g.name, { est: [xy[0], xy[1], lla[2]], approx: true, px: ms.rms, n: ms.n, per: ms.per, ctl: false }); continue; }      // belum ada koordinat ukur untuk dibandingkan
      v.set(g.name, { est: [xy[0], xy[1], lla[2]], d, tot: Math.hypot(...d), px: ms.rms, n: ms.n, per: ms.per, ctl: g.on !== false });
    }
    W.mErr = { key, v };
    return v;
  }
  // keadaan GCP + penanda (teks JSON) → layar & berkas
  function setGcpState(js, skipSave) {
    W.ws.gcp = JSON.parse(js); W.gcpSnap = js;
    if (W.gcpAct && !gcpList().some(g => g.name === W.gcpAct)) { W.gcpAct = ''; if (W.filter === 'gcp') W.filter = 'all'; }
    positions(); if (!skipSave) saveGcp(); else { refreshModel(); if (orthoV) orthoV.render(); }
    if (photoV) photoV.render(); renderBottom(); renderTree(); renderCTools();
  }
  let gcpSaving = null;
  const saveGcpNow = () => (gcpSaving = (async () => {
    clearTimeout(W.gcpSaveT); W.gcpSaveT = 0;
    const r = await pg.wsSave(W.id, { gcp: W.ws.gcp });
    if (r && r.ok === false) toast(r.error, 'error');
    else if (r && r.dirty) W.dirty = true;
    if (W.closed) return;
    renderTree(); renderLeft();
    loadRefRes();
  })());
  // simpanan yang masih menunggu diselesaikan dulu (sebelum pengolahan dimulai)
  const flushGcp = async () => { if (W.gcpSaveT) await saveGcpNow(); else if (gcpSaving) await gcpSaving; };
  function saveGcp() {
    const js = JSON.stringify(W.ws.gcp), old = W.gcpSnap;
    if (js !== old) { W.gcpSnap = js; if (old) hist('gcp', 'ubah GCP / penanda', () => setGcpState(old), () => setGcpState(js)); }
    clearTimeout(W.gcpSaveT);
    W.gcpSaveT = setTimeout(saveGcpNow, 400);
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
    for (const p of points) { const i = cur.points.findIndex(q => q.name === p.name); if (i >= 0) { cur.points[i] = { ...cur.points[i], ...p }; delete cur.points[i].est; } else cur.points.push(p); }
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
    el('wsStatus').innerHTML = ctx.statusHTML(p) + (W.dirty && p.status !== 'berjalan' && W.runs ? `<div class="pg-warn"><div>⚠ ${esc(tr('Foto / GCP diubah sesudah diproses — perubahan dipakai saat diproses ulang dari awal.'))}</div><div class="btnrow wrap">${p.canOpt ? `<button class="btn primary" data-a="optimal" title="${esc(tr(OPT_TIP))}">${esc(tr('Optimalkan dengan GCP…'))}</button>` : ''}<button class="btn ${p.canOpt ? '' : 'primary'}" data-a="start">${esc(tr('Proses ulang dengan perubahan'))}</button></div></div>` : '');
    const ok = el('wsOut'), spc = $('#spc', host) ? $('#spc', host).value : null;
    ok.innerHTML = ctx.outputsHTML(p);
    if (spc !== null && $('#spc', host)) $('#spc', host).value = spc;
    el('wsStages').innerHTML = !W.isCloud && p.status !== 'siap' && p.status !== 'menyiapkan' && p.status !== 'belumsiap' ? `<details ${LS('stg', true) ? 'open' : ''} data-w="stg"><summary>${esc(tr('Tahap ODM'))}</summary>${ctx.stagesHTML(p)}</details>` : '';
  }
  function treeItem(icon, label, info, state, act, extra = '') {
    return `<div class="ws-ti ${state}" ${act ? `data-w="tree" data-t="${act}"` : ''}><span class="ws-tic">${icon}</span><span class="ws-til">${esc(label)}</span><span class="ws-tin">${info}</span>${extra}</div>`;
  }
  function renderTree() {
    const p = W.p; if (!p || !W.ws) return;
    const pr = p.progress || {}, done = new Set(pr.done || []), cur = p.status === 'berjalan' ? pr.stage : null;
    const st = (stages, have) => have ? 'done' : stages.includes(cur) ? 'run' : 'wait';
    const nOn = W.photos.filter(x => x.on).length, nAl = W.recon ? W.recon.nShots : 0;
    const off = new Set(OC.stagePlan(p.opts || {}).off);     // tahap yang tidak dipilih pengguna
    const waitT = (stages) => stages.every(x => off.has(x)) ? esc(tr('tidak dibuat')) : stages.includes(cur) ? esc(tr('sedang dibuat…')) : esc(tr('menunggu'));
    const gc = gcpList(), used = gc.filter(g => g.on !== false && !OC.gcpApprox(g) && markCount(g) >= 3).length;
    const bad = W.photos.filter(x => x.flags && x.flags.includes('buram')).length;
    const f = W.files;
    const denseInfo = f.dense ? (W.dense && W.dense.n ? esc(tr('{n} titik', { n: nf(W.dense.total) })) : esc(tr('ada'))) + (W.pc.st && W.pc.st.applied ? ' · ' + esc(tr('disunting')) : '') + (W.pc.ops.length && pcPending() ? ' · ' + esc(tr('suntingan belum diterapkan')) : '') : '';
    if (W.isCloud) {
      el('wsTree').innerHTML = treeItem('⁘', tr('Awan titik'), denseInfo || esc(tr('menunggu')), f.dense ? 'done' : 'wait', 'dense') + ['dsm', 'dtm'].map(k => treeItem('▦', k.toUpperCase(), f[k] ? esc(tr('ada')) : esc(tr('belum dibuat')), f[k] ? 'done' : 'wait', k)).join('');
      return;
    }
    el('wsTree').innerHTML = [
      treeItem('📷', tr('Kamera'), esc(tr('{a}/{b} aktif', { a: nOn, b: W.photos.length })) + (W.recon ? ' · ' + esc(tr('{n} selaras', { n: nAl })) : '') + (bad ? ` · <b class="q-bad">${esc(tr('{n} buram', { n: bad }))}</b>` : ''), 'done', 'cams'),
      treeItem('⚑', tr('Penanda (GCP)'), gc.length ? esc(tr('{a} titik · {b} siap', { a: gc.length, b: used })) : esc(tr('belum ada')), gc.length ? 'done' : 'wait', 'gcp'),
      treeItem('∴', tr('Titik ikat'), W.recon ? esc(tr('{n} titik', { n: nf(W.recon.nPts) })) : waitT(['opensfm']), st(['dataset', 'opensfm'], !!W.recon), 'sparse'),
      treeItem('⁘', tr('Awan titik rapat'), f.dense ? denseInfo + CROP.treeNote('laz') : waitT(['openmvs']), st(['openmvs', 'odm_filterpoints'], !!f.dense), 'dense'),
      treeItem('▦', 'DSM', f.dsm ? esc(tr('ada')) + CROP.treeNote('dsm') : (p.opts && p.opts.dsm === false ? esc(tr('tidak dibuat')) : waitT(['odm_dem'])), st(['odm_dem'], !!f.dsm), 'dsm'),
      treeItem('▦', 'DTM', f.dtm ? esc(tr('ada')) + CROP.treeNote('dtm') : (p.opts && p.opts.dtm === false ? esc(tr('tidak dibuat')) : waitT(['odm_dem'])), st(['odm_dem'], !!f.dtm), 'dtm'),
      treeItem('🗺', tr('Ortofoto'), f.ortho ? esc(tr('ada')) + CROP.treeNote('ortho') : waitT(['odm_orthophoto']), st(['odm_orthophoto'], !!f.ortho), 'ortho'),
      treeItem('📄', tr('Laporan'), f.report ? esc(tr('ada')) : waitT(['odm_report']), st(['odm_report'], !!f.report), f.report ? 'report' : '')
    ].join('');
  }
  function renderCTools() {
    const t = W.ctab, s = W.show;
    const ck = (k, label) => `<label class="ws-ck"><input type="checkbox" data-w="show" data-k="${k}" ${s[k] !== false ? 'checked' : ''}> ${esc(label)}</label>`;
    const CV = W.files.crop ? W.files.crop.items : {}, ver = (show) => show ? `<select data-w="ver" title="${esc(tr('Versi hasil: utuh (asli ODM) atau potong'))}"><option value="full" ${W.ver === 'cut' ? '' : 'selected'}>${esc(tr('Versi utuh'))}</option><option value="cut" ${W.ver === 'cut' ? 'selected' : ''}>✂ ${esc(tr('Versi potong'))}</option></select>` : '';
    let h = '';
    if (t === 'model') {
      const so = (k, l) => `<option value="${k}" ${W.surf === k ? 'selected' : ''} ${k !== 'none' && !W.files[k] ? 'disabled' : ''}>${esc(l)}</option>`;
      h = (W.isCloud ? ck('dense', tr('Awan titik')) : ck('cams', tr('Kamera')) + ck('sparse', tr('Titik ikat')) + ck('dense', tr('Awan rapat')) + ck('gcp', 'GCP') + ck('path', tr('Jalur terbang')) + `<button class="btn sm ${W.phSel ? 'primary' : ''}" data-w="phsel" title="${esc(tr('Seret kotak di tampilan 3D untuk memilih foto (Shift = tambah, Ctrl = kurangi, klik kanan = putar), lalu Del / Nonaktifkan'))}">▭ ${esc(tr('Pilih foto'))}</button>`)
        + `<span class="ws-sep"></span><select data-w="surf" title="${esc(tr('Permukaan DSM / DTM 3D — klik permukaan / awan titik untuk melihat koordinat & ketinggian'))}">${so('none', tr('Tanpa permukaan'))}${so('dsm', tr('Permukaan DSM'))}${so('dtm', tr('Permukaan DTM'))}</select>`
        + (W.surf !== 'none' ? `<label class="ws-ck"><input type="checkbox" data-w="stex" ${W.surfTex ? 'checked' : ''} ${W.files.ortho ? '' : 'disabled'}> ${esc(tr('Tekstur ortofoto'))}</label>` : '')
        + ver(CV.laz || CV.dsm || CV.dtm) + `<span class="ws-sep"></span><button class="btn sm" data-w="top">${esc(tr('Pandangan atas'))}</button><button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button>`
        + `<span class="ws-sep"></span><button class="btn sm ${W.pc.on ? 'primary' : ''}" data-w="pcedit" ${W.files.dense ? '' : 'disabled'} title="${esc(tr('Analisa otomatis (tanah, alat, vegetasi, noise), pilih objek, filter, lalu hapus — seperti filter RiSCAN / Metashape'))}">✂ ${esc(tr('Sunting awan titik'))}</button>`;
    } else if (t === 'ortho') {
      const ln = layerNow(), opt = (k, l) => `<option value="${k}" ${ln === k ? 'selected' : ''} ${k !== 'none' && !W.files[k] ? 'disabled' : ''}>${esc(l)}</option>`;
      h = `<select data-w="layer">${W.isCloud ? '' : opt('ortho', tr('Ortofoto'))}${opt('dsm', 'DSM')}${opt('dtm', 'DTM')}${opt('none', tr('Tanpa latar'))}</select>` + ver(!CROP.on() && CV[ln]) + (W.isCloud ? '' : ck('oPhotos', tr('Posisi foto')) + ck('oGcp', 'GCP'))
        + `<span class="ws-sep"></span><button class="btn sm" data-w="rotl" title="${esc(tr('Putar 15° berlawanan jarum jam (atau klik kanan + seret)'))}">⟲</button><button class="btn sm" data-w="rotr" title="${esc(tr('Putar 15° searah jarum jam (atau klik kanan + seret)'))}">⟳</button><button class="btn sm" data-w="north" title="${esc(tr('Utara ke atas'))}">${esc(tr('Utara ↑'))}</button>`
        + `<span class="ws-sep"></span><button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button><span class="muted small">${esc(tr('klik peta: identifikasi E, N, Z'))}</span>`
        + (W.isCloud ? '' : `<span class="ws-sep"></span><button class="btn sm ${CROP.on() ? 'primary' : ''}" data-w="crop" ${W.files.ortho || W.files.dsm || W.files.dtm ? '' : 'disabled'} title="${esc(tr('Buat versi potong ortofoto, DSM, DTM & awan titik dengan persegi / poligon; versi utuh tidak berubah'))}">✂ ${esc(tr('Potong hasil'))}</button><span id="wsResHint"></span>`);
    } else {
      const x = W.cur && W.by.get(W.cur);
      const gopt = gcpList().map(g => `<option value="${esc(g.name)}" ${g.name === W.gcpAct ? 'selected' : ''} data-noi18n>${esc(g.name)} (${markCount(g)})</option>`).join('');
      h = `<button class="btn sm" data-w="prev" title="Foto sebelumnya (←)">◀</button><button class="btn sm" data-w="next" title="Foto berikutnya (→)">▶</button>`
        + (x ? `<b class="ws-pn" data-noi18n>${esc(x.name)}</b>${x.q != null ? `<span class="ws-q ${qcls(x.q)}">${nf(x.q, 2)}</span>` : ''}<label class="ws-ck"><input type="checkbox" data-w="phon" ${x.on ? 'checked' : ''}> ${esc(tr('Aktif'))}</label>` : '')
        + `<span class="ws-sep"></span><label class="ws-ck">${esc(tr('Tandai GCP'))} <select data-w="gcpact"><option value="">—</option>${gopt}</select></label>`
        + (W.gcpAct && x && ((W.ws.gcp.marks || {})[W.gcpAct] || {})[x.name] ? `<button class="btn sm" data-w="unmark">${esc(tr('Hapus penanda'))}</button>` : '')
        + `<button class="btn sm" data-w="fit">${esc(tr('Pas layar'))}</button>`;
    }
    el('wsCTools').innerHTML = h; renderResHint();
  }
  const qcls = (q) => q == null ? '' : q < OC.QUALITY_MIN ? 'q-bad' : q < 0.7 ? 'q-mid' : 'q-good';
  function setBTab(t) {
    W.btab = t; LSset('btab', t);
    host.querySelectorAll('#wsBTabs [data-w="btab"]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    if (W.ws) renderBottom();      // proyek masih dimuat: digambar oleh open()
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
        + `<button class="btn sm" data-w="off" ${W.sel.size ? '' : 'disabled'}>${esc(tr('Nonaktifkan'))}</button><button class="btn sm" data-w="on" ${W.sel.size ? '' : 'disabled'}>${esc(tr('Aktifkan'))}</button><button class="btn sm danger" data-w="phdel" title="${esc(tr('Hapus foto terpilih dari proyek (Del) — foto asli di folder sumber tidak dihapus'))}" ${W.sel.size ? '' : 'disabled'}>${esc(tr('Hapus foto'))}</button>`
        + `<span class="ws-sep"></span><button class="btn sm" data-w="phadd">${esc(tr('Tambah foto…'))}</button><button class="btn sm" data-w="phaddd">${esc(tr('Tambah folder…'))}</button>`
        + (W.removed && W.removed.length ? `<button class="btn sm" data-w="phback">${esc(tr('Kembalikan {n} foto terhapus', { n: W.removed.length }))}</button>` : '')
        + `<span class="muted small">${W.sel.size ? esc(tr('{n} terpilih', { n: W.sel.size })) : ''}${W.analyzing ? ' · ' + esc(tr('menilai kualitas {a}/{b}', { a: W.analyzing.done, b: W.analyzing.total })) : ''}</span>`;
    } else if (t === 'ref') {
      const rf = W.ws.ref && W.ws.ref.on ? W.ws.ref : null;
      h = `<button class="btn sm ${rf ? 'primary' : ''}" data-w="refset" title="${esc(tr('Sistem koordinat foto / GCP / hasil, sistem tinggi & geoid'))}">⚙ ${esc(tr('Pengaturan referensi…'))}</button>`
        + `<span class="muted small ws-refsum">${rf ? esc(refSummary(rf)) : esc(tr('bawaan: EXIF & GCP apa adanya'))}</span><span class="ws-sep"></span>`
        + `<button class="btn sm" data-w="gcpimp">${esc(tr('Impor koordinat GCP…'))}</button><button class="btn sm" data-w="gcpadd">${esc(tr('Tambah GCP'))}</button><button class="btn sm" data-w="gcpexp" ${gcpList().length ? '' : 'disabled'}>${esc(tr('Ekspor gcp_list.txt…'))}</button>`
        + (W.p && W.p.canOpt ? `<button class="btn sm ${W.dirty ? 'primary' : ''}" data-a="optimal" title="${esc(tr(OPT_TIP))}">${esc(tr('Optimalkan dengan GCP…'))}</button>` : '')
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
  // bilah alat tab Referensi digambar ulang kecuali kotak sistem koordinatnya sedang diisi
  function renderRefTools() { if (W.ws && W.btab === 'ref' && !el('wsBTools').contains(document.activeElement)) renderBTools(); }
  // tabel Referensi digambar ulang (sesudah satu isian selesai, data baru datang) tanpa memindahkan kursor / gulir.
  // Selagi angka sedang diketik, ditunda sampai sel itu selesai diisi.
  function renderRef() {
    const f = document.activeElement, row = f && f.closest && host.contains(f) && f.closest('.ws-gcp [data-g]'), k = row && f.dataset.k;
    if (k && f.dataset.typed && f.value !== f.defaultValue) { W.refLater = true; return; }
    const g = row && row.dataset.g, sel = k ? [f.selectionStart, f.selectionEnd] : null, sc = [...host.querySelectorAll('.ws-ref .ws-scroll')].map(q => q.scrollTop); W.refLater = false;
    drawRef();
    if (sc.length) [...host.querySelectorAll('.ws-ref .ws-scroll')].forEach((q, i) => { q.scrollTop = sc[i] || 0; });
    const n = k && host.querySelector(`.ws-gcp [data-g="${g}"] [data-k="${k}"]`); if (n) { n.focus({ preventScroll: true }); n.setSelectionRange(...sel); }
  }
  const renderRefKeep = () => setTimeout(() => { if (!W.closed && W.btab === 'ref') renderRef(); }, 0);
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
  function drawRef() {
    const body = el('wsBBody');
    const errs = W.photos.map(camErrV).filter(Boolean);
    const rmse = (k) => errs.length ? Math.sqrt(errs.reduce((a, v) => a + (k === 'xy' ? v[0] ** 2 + v[1] ** 2 : v[2] ** 2), 0) / errs.length) : null;
    const cams = W.photos.slice(0, 5000);   // tabel kamera selalu semua foto (seperti panel Reference Metashape)
    const c = gcpCheck();
    const RR = W.refRes;                       // pengaturan referensi aktif: tinggi ellipsoid h, geoid N, ortometrik H, nilai ke ODM
    if (W.files.dsm || W.files.dtm) loadDems();
    // koordinat kamera: UTM (zona hasil ODM) · lintang/bujur · CRS hasil (bila diatur)
    const oc = outCrs();
    if (W.camCrs === 'out' && !oc) W.camCrs = 'utm';
    if (W.camCrs === 'utm' && !W.zone) W.camCrs = 'll';
    const zoneName = W.zone ? `WGS84 UTM ${W.zone.zone}${W.zone.south ? 'S' : 'N'}` : '';
    const cOpt = (v, l, dis) => `<option value="${v}" ${W.camCrs === v ? 'selected' : ''} ${dis ? 'disabled' : ''}>${esc(l)}</option>`;
    const crsSel = `<select data-w="camcrs" title="${esc(tr('Sistem koordinat kolom posisi kamera'))}">${cOpt('utm', zoneName || 'UTM', !W.zone)}${cOpt('ll', tr('Lintang / bujur'))}${oc ? cOpt('out', trS(CR.nameOf(oc))) : ''}</select>`;
    const hdrXY = W.camCrs === 'll' ? `<th>${esc(tr('Bujur'))}</th><th>${esc(tr('Lintang'))}</th>` : W.camCrs === 'utm' ? `<th>E (m)</th><th>N (m)</th>` : `<th>X (m)</th><th>Y (m)</th>`;
    const ground = W.files.dsm ? 'dsm' : W.files.dtm ? 'dtm' : null, gL = ground ? ground.toUpperCase() : '';
    const hdrH = RR ? `<th title="${esc(tr('Tinggi ellipsoid'))}">h (m)</th><th title="${esc(tr('Undulasi geoid'))}">N (m)</th><th title="${esc(tr('Tinggi ortometrik'))}">H (m)</th><th>${esc(tr('Ke ODM (m)'))}</th>` : '';
    const hdrG = ground ? `<th title="${esc(tr('Z permukaan {d} tepat di bawah kamera', { d: gL }))}">Z ${gL} (m)</th><th title="${esc(tr('Tinggi kamera di atas permukaan {d} (ortofoto) — dari posisi hasil penyelarasan bila ada', { d: gL }))}">${esc(tr('Di atas {d} (m)', { d: gL }))}</th>` : '';
    const colH = (r) => RR ? (r ? `<td>${nf(r.h, 3)}</td><td>${nf(r.N, 3)}</td><td>${nf(r.H, 3)}</td><td><b>${nf(r.z, 3)}</b></td>` : '<td></td><td></td><td></td><td></td>') : '';
    const camXY = (x, e) => {
      if (W.camCrs === 'll') return `<td>${nf(e.lon, 8)}</td><td>${nf(e.lat, 8)}</td>`;
      if (W.camCrs === 'utm') return x.utm ? `<td>${nf(x.utm[0], 3)}</td><td>${nf(x.utm[1], 3)}</td>` : '<td></td><td></td>';
      try { const q = isFinite(e.lat) ? CR.fromLatLon(oc, e.lat, e.lon) : null; return q ? `<td>${nf(q[0], 3)}</td><td>${nf(q[1], 3)}</td>` : '<td></td><td></td>'; } catch { return '<td></td><td></td>'; }
    };
    // tinggi kamera di atas permukaan: posisi hasil penyelarasan (bila ada) atau EXIF / nilai ke ODM
    const colG = (x, e, r) => {
      if (!ground) return '';
      let E, N, zc;
      const s = W.recon && W.recon.shots[x.name];
      if (s && W.ref) { const l = OC.enuToLla(s.c[0], s.c[1], s.c[2], W.ref), u = utmOf(l[0], l[1]); if (u) { [E, N] = u; zc = l[2]; } }
      if (E === undefined && x.utm) { [E, N] = x.utm; zc = r && isFinite(r.z) ? r.z : isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt; }
      if (E === undefined) return '<td></td><td></td>';
      const zg = zAt(ground, E, N);
      return zg == null ? `<td class="muted">${W.demReady[ground] ? '–' : '…'}</td><td></td>` : `<td>${nf(zg, 2)}</td><td><b>${nf(zc - zg, 2)}</b></td>`;
    };
    // galat penanda (GCP) ala Metashape
    const ME = markerErrors();
    const rm = (L, f) => L.length ? Math.sqrt(L.reduce((a, q) => a + f(q), 0) / L.length) : null;
    const ctl = [...ME.values()].filter(q => q.ctl), chk = [...ME.values()].filter(q => !q.ctl && !q.approx);
    const sumE = (L, lab) => L.length ? tr('{l}: XY {a} m · Z {b} m · total {c} m · {d} px', { l: lab, a: nf(rm(L, q => q.d[0] ** 2 + q.d[1] ** 2), 3), b: nf(rm(L, q => q.d[2] ** 2), 3), c: nf(rm(L, q => q.tot ** 2), 3), d: nf(rm(L, q => q.px ** 2), 2) }) : '';
    const gSum = [sumE(ctl, tr('RMSE titik kontrol')), sumE(chk, tr('RMSE titik cek'))].filter(Boolean).join(' · ');
    const eCls = (v) => v == null ? '' : Math.abs(v) > 0.1 ? 'q-bad' : Math.abs(v) > 0.05 ? 'q-mid' : 'q-good';
    const gcols = RR ? 16 : 13;
    body.innerHTML = `<div class="ws-ref">
      <div class="ws-refc"><h4>${esc(tr('Kamera'))} ${crsSel} <span class="muted small">${errs.length ? esc(tr('RMSE posisi vs GPS: datar {a} m · tinggi {b} m', { a: nf(rmse('xy'), 2), b: nf(rmse('z'), 2) })) : esc(tr('galat tampil setelah penyelarasan foto'))}${RR ? '' : ' · ' + esc(tr('h / N / H tampil bila Pengaturan referensi aktif'))}</span></h4>
        <div class="ws-scroll"><table class="ws-tbl"><thead><tr><th></th><th>${esc(tr('Foto'))}</th>${hdrXY}<th title="${esc(tr('Tinggi dari EXIF / XMP foto'))}">${esc(tr('Tinggi (m)'))}</th>${hdrH}${hdrG}<th>${esc(tr('Galat X (m)'))}</th><th>${esc(tr('Galat Y (m)'))}</th><th>${esc(tr('Galat Z (m)'))}</th><th>${esc(tr('Galat (m)'))}</th></tr></thead><tbody>${cams.map(x => {
          const e = (x.meta && x.meta.exif) || {}, v = camErrV(x), r = RR && RR.p.get(x.name);
          return `<tr data-ph="${esc(x.name)}" class="${W.sel.has(x.name) ? 'sel' : ''} ${x.on ? '' : 'off'}"><td><input type="checkbox" data-w="phon1" ${x.on ? 'checked' : ''}></td><td data-noi18n>${esc(x.name)}</td>${camXY(x, e)}<td>${nf(isFinite(e.AbsoluteAltitude) ? e.AbsoluteAltitude : e.alt, 2)}</td>${colH(r)}${colG(x, e, r)}<td>${v ? nf(v[0], 2) : ''}</td><td>${v ? nf(v[1], 2) : ''}</td><td>${v ? nf(v[2], 2) : ''}</td><td class="${v && Math.hypot(...v) > 10 ? 'q-bad' : ''}">${v ? nf(Math.hypot(...v), 2) : ''}</td></tr>`;
        }).join('')}</tbody></table></div></div>
      <div class="ws-refc"><h4>${esc(tr('Penanda (GCP)'))} <span class="muted small" data-noi18n>${esc(W.ws.gcp.crs || '')}</span><span class="ws-help" title="${esc(tr('Cara menandai (seperti Metashape): pilih GCP → foto yang kemungkinan memuatnya dibuka satu per satu di tab Foto → klik tepat di tengah tanda GCP, atau seret lingkaran perkiraan (biru: hasil penyelarasan, ungu: dari EXIF sebelum diproses) ke tengah tanda. Bendera bisa diseret untuk membetulkan posisi; klik kanan untuk memasang / menghapus / membuat GCP baru. Koordinat GCP yang diketik tidak pernah diubah aplikasi. Centang = titik kontrol (dipakai ODM), tanpa centang = titik cek.'))}">ⓘ ${esc(tr('Cara menandai'))}</span> <span class="muted small">${esc(gSum || (W.recon ? tr('galat penanda tampil setelah GCP ditandai di ≥ 2 foto selaras') : tr('galat penanda tampil setelah penyelarasan foto')))}</span></h4>
        <div class="ws-scroll"><table class="ws-tbl ws-gcp"><thead><tr><th title="${esc(tr('Centang = titik kontrol (dipakai ODM); tanpa centang = titik cek (tidak dipakai, galat tetap dihitung)'))}"></th><th>${esc(tr('Nama'))}</th><th>X / ${esc(tr('Timur'))}</th><th>Y / ${esc(tr('Utara'))}</th><th>Z${RR ? ` (${esc(RR.gh === 'ellipsoid' ? 'h' : 'H')})` : ''}</th>${RR ? `<th title="${esc(tr('Tinggi jenis lainnya (h GNSS bila Z = H BM, atau sebaliknya) — untuk koreksi geoid dari BM'))}">${esc(tr('Z lain'))} (${RR.gh === 'ellipsoid' ? 'H' : 'h'})</th><th>N (m)</th><th>${esc(tr('Ke ODM (m)'))}</th>` : ''}<th>${esc(tr('Foto ditandai'))}</th><th>${esc(tr('Perkiraan foto'))}</th><th title="${esc(tr('Posisi penanda hasil triangulasi dari foto selaras − koordinat GCP'))}">${esc(tr('Galat X (m)'))}</th><th>${esc(tr('Galat Y (m)'))}</th><th>${esc(tr('Galat Z (m)'))}</th><th>${esc(tr('Galat (m)'))}</th><th title="${esc(tr('Galat reproyeksi RMS penanda di foto (piksel)'))}">${esc(tr('Galat (px)'))}</th><th></th></tr></thead><tbody>${gcpList().map((g, i) => {
          const n = markCount(g), cand = gcpPhotos(g.name).length, me = ME.get(g.name);
          const pxTd = me ? `<td class="${me.px > 2 ? 'q-bad' : me.px > 1 ? 'q-mid' : 'q-good'}" title="${esc(Object.entries(me.per).map(([k, v]) => `${k}: ${nf(v, 2)} px`).join('\n'))}">${nf(me.px, 2)}</td>` : '';
          const ec = OC.gcpApprox(g) ? `<td colspan="4" class="ws-aprx">${esc(tr('ketik koordinat hasil ukur'))}</td>${pxTd || '<td></td>'}` : me ? `<td class="${eCls(me.d[0])}">${nf(me.d[0], 3)}</td><td class="${eCls(me.d[1])}">${nf(me.d[1], 3)}</td><td class="${eCls(me.d[2])}">${nf(me.d[2], 3)}</td><td class="${eCls(me.tot)}"><b>${nf(me.tot, 3)}</b></td>${pxTd}` : '<td></td><td></td><td></td><td></td><td></td>';
          const xc = (k) => (g.est || []).includes(k) ? `class="${k === 'z' ? 'sm ' : ''}ws-aprx" title="${esc(tr('Masih perkiraan aplikasi — ketik angka hasil ukur'))}"` : k === 'z' ? 'class="sm"' : '';
          return `<tr class="${g.name === W.gcpAct ? 'sel' : ''} ${g.on === false ? 'off' : ''} ${OC.gcpApprox(g) ? 'aprx' : ''}" data-g="${i}"><td><input type="checkbox" data-w="gon" ${g.on !== false ? 'checked' : ''}></td><td><input data-w="gedit" data-k="name" value="${esc(g.name)}" data-noi18n></td><td><input data-w="gedit" data-k="x" value="${g.x}" data-noi18n ${xc('x')}></td><td><input data-w="gedit" data-k="y" value="${g.y}" data-noi18n ${xc('y')}></td><td><input data-w="gedit" data-k="z" value="${g.z}" data-noi18n ${xc('z')}></td>${RR ? (() => { const r = RR.g.get(g.name); return `<td><input data-w="gedit" data-k="z2" value="${g.z2 ?? ''}" data-noi18n class="sm"></td><td>${nf(r && r.N, 3)}</td><td><b>${nf(r && r.z, 3)}</b></td>`; })() : ''}<td class="${n >= 3 ? 'q-good' : n ? 'q-mid' : 'q-bad'}">${n}</td><td>${cand}</td>${ec}<td class="ws-nowrap"><button class="btn sm ${g.name === W.gcpAct ? 'primary' : ''}" data-w="gmark">${esc(tr('Tandai di foto'))}</button><button class="ib" data-w="gdel" title="Hapus GCP">✕</button></td></tr>`;
        }).join('') || `<tr><td colspan="${gcols}" class="muted">${esc(tr('Belum ada GCP. Klik "Impor koordinat GCP…" (CSV / TXT: nama, X, Y, Z) atau "Tambah GCP", lalu tandai setiap GCP di minimal 3 foto.'))}</td></tr>`}</tbody></table></div>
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
      if (W.btab === 'ref') { renderBTools(); renderRefKeep(); }
      refreshModel(); if (orthoV) orthoV.render();
    }, 300);
  }
  async function refSettings() {
    const gps = W.photos.map(x => x.meta && x.meta.exif).filter(e => e && isFinite(e.lat) && isFinite(e.lon) && !(e.lat === 0 && e.lon === 0));
    const center = gps.length ? { lat: gps.reduce((a, e) => a + e.lat, 0) / gps.length, lon: gps.reduce((a, e) => a + e.lon, 0) / gps.length } : null;
    flushMeta();
    const r = await openRefDialog({ pg, id: W.id, ws: W.ws, center, outputs: !!(W.files.ortho || W.files.dsm || W.files.dtm) });
    if (!r) return;
    const old = { ref: W.ws.ref ? JSON.parse(JSON.stringify(W.ws.ref)) : { on: false }, crs: W.ws.gcp.crs }, neu = { ref: r.ref, crs: r.gcpCrs };
    if (!await setRef(neu)) return;
    hist('ref', 'pengaturan referensi', () => setRef(old), () => setRef(neu));
    toast(r.ref.on ? tr('Pengaturan referensi diterapkan — geo.txt & gcp_list.txt diperbarui') : tr('Pengaturan referensi dimatikan — EXIF & GCP dipakai apa adanya'), 'ok');
  }
  async function setRef(o) {
    clearTimeout(W.gcpSaveT);
    const gcp = { ...W.ws.gcp, crs: o.crs }, res = await pg.wsSave(W.id, { ref: o.ref, gcp });
    if (res && res.ok === false) { toast(res.error, 'error'); return false; }
    W.ws.ref = o.ref; W.ws.gcp = gcp; W.gcpSnap = JSON.stringify(gcp);
    if (res && res.dirty) W.dirty = true;
    positions(); loadRefRes(); renderBottom(); renderLeft(); renderTree(); refreshViews();
    return true;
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
    const ch = names.filter(n => W.by.get(n) && W.by.get(n).on !== on); if (!ch.length) return;
    if (await applyEnable(ch, on)) hist('photo', on ? `aktifkan ${ch.length} foto` : `nonaktifkan ${ch.length} foto`, () => applyEnable(ch, !on), () => applyEnable(ch, on));
  }
  async function applyEnable(names, on) {
    const r = await pg.photoEnable(W.id, names, on);
    if (!r || r.ok === false) { toast(trS((r && r.error) || 'Gagal'), 'error'); renderBottom(); renderCTools(); return false; }
    for (const n of names) { const x = W.by.get(n); if (x) x.on = on; }
    W.dirty = !!r.dirty;
    refreshViews(); renderBottom(); renderTree(); renderCTools(); renderLeft();
    toast(on ? tr('{n} foto diaktifkan', { n: r.changed }) : tr('{n} foto dinonaktifkan — tidak ikut diproses', { n: r.changed }), 'ok');
    return true;
  }
  // daftar foto dibaca ulang sesudah foto ditambah / dihapus / dikembalikan
  async function reloadPhotos(r) {
    const d = await pg.wsGet(W.id); if (!d || d.ok === false || W.closed) return;
    const old = W.by; W.dirty = !!d.dirty || !!(r && r.dirty); W.removed = d.removed || [];
    W.photos = d.photos.map(x => { const o = old.get(x.name); return o ? Object.assign(o, x) : { ...x, meta: d.ws.meta[x.name] || null }; });
    W.by = new Map(W.photos.map(x => [x.name, x]));
    W.sel = new Set([...W.sel].filter(n => W.by.has(n)));
    if (W.cur && !W.by.has(W.cur)) { W.cur = null; if (W.ctab === 'photo') setCTab('model'); }
    rateAll(); positions(); refreshViews(); renderBottom(); renderTree(); renderCTools(); renderLeft(); syncSel();
    readExifAll().then(() => { if (W.closed) return; positions(); refreshViews(); renderBottom(); analyzeAll(); loadRefRes(); });
  }
  const pathsOf = (names) => names.map(n => (W.by.get(n) || {}).path).filter(Boolean);
  // hapus foto dari proyek (berkas asli di folder sumber tidak disentuh); penanda GCP di foto itu ikut dihapus
  async function removePhotos(names) {
    names = names.filter(n => W.by.has(n)); if (!names.length) return;
    const g0 = JSON.stringify(W.ws.gcp), del = new Set(names), g = JSON.parse(g0);
    for (const m of Object.values(g.marks || {})) for (const n of del) delete m[n];
    const g1 = JSON.stringify(g);
    const run = async () => {
      const r = await pg.photoRemove(W.id, names);
      if (!r || r.ok === false) { toast(trS((r && r.error) || 'Gagal'), 'error'); return false; }
      if (g1 !== g0) setGcpState(g1);
      await reloadPhotos(r); return true;
    };
    const back = async () => {
      const r = await pg.photoRestore(W.id, names);
      if (!r || r.ok === false) { toast(trS((r && r.error) || 'Gagal'), 'error'); return false; }
      if (r.missing && r.missing.length) toast(tr('{n} foto tidak bisa dikembalikan — berkas aslinya sudah tidak ada', { n: r.missing.length }), 'warn');
      if (g1 !== g0) setGcpState(g0);
      await reloadPhotos(r); return true;
    };
    if (await run()) { hist('photo', `hapus ${names.length} foto`, back, run); toast(tr('{n} foto dihapus dari proyek (foto asli tidak dihapus) — Ctrl+Z untuk mengembalikan', { n: names.length }), 'ok'); }
  }
  async function addPhotos(dirMode) {
    if (W.p && ['berjalan', 'menyiapkan'].includes(W.p.status)) { toast(tr('Tunggu pengolahan selesai'), 'warn'); return; }
    let files;
    if (dirMode) { const d = await pg.pickDir(tr('Pilih folder foto drone')); if (!d) return; files = await pg.scan(d); } else files = await pg.pickPhotos(tr('Pilih foto drone (bisa banyak sekaligus)'));
    if (!Array.isArray(files) || !files.length) { if (files && files.error) toast(trS(files.error), 'error'); else if (dirMode) toast(tr('Tidak ada foto JPG/TIF di folder ini'), 'warn'); return; }
    return addPaths(files.map(f => f.path));
  }
  async function addPaths(paths) {
    busy(tr('Menambahkan foto…'));
    let r; try { r = await pg.photoAdd(W.id, paths); } finally { busy(''); }
    if (!r || r.ok === false) { toast(trS((r && r.error) || 'Gagal'), 'error'); return; }
    await reloadPhotos(r);
    if (!r.added.length) { toast(tr('Semua foto itu sudah ada di daftar'), 'ok'); return; }
    const names = r.added;
    const rm = async () => { const q = await pg.photoRemove(W.id, names); if (!q || q.ok === false) { toast(trS((q && q.error) || 'Gagal'), 'error'); return false; } await reloadPhotos(q); return true; };
    const ad = async () => { const q = await pg.photoRestore(W.id, names); if (!q || q.ok === false) { toast(trS((q && q.error) || 'Gagal'), 'error'); return false; } await reloadPhotos(q); return true; };
    hist('photo', `tambah ${names.length} foto`, rm, ad);
    toast(tr('{n} foto ditambahkan ke proyek', { n: names.length }), 'ok');
  }
  async function restoreAll() {
    const names = [...(W.removed || [])]; if (!names.length) return;
    const r = await pg.photoRestore(W.id, names);
    if (!r || r.ok === false) { toast(trS((r && r.error) || 'Gagal'), 'error'); return; }
    await reloadPhotos(r);
    const L = r.restored || [];
    if (L.length) hist('photo', `kembalikan ${L.length} foto`, async () => { const q = await pg.photoRemove(W.id, L); if (!q || q.ok === false) { toast(trS((q && q.error) || 'Gagal'), 'error'); return false; } await reloadPhotos(q); return true; }, async () => { const q = await pg.photoRestore(W.id, L); if (!q || q.ok === false) return false; await reloadPhotos(q); return true; });
    toast(r.missing && r.missing.length ? tr('{n} foto tidak bisa dikembalikan — berkas aslinya sudah tidak ada', { n: r.missing.length }) : tr('{n} foto dikembalikan', { n: L.length }), r.missing && r.missing.length ? 'warn' : 'ok');
  }
  // seleksi foto dengan kotak / laso di tampilan Model
  function setPhSel(on) { W.phSel = !!on; if (model && !W.pc.on) model.setSelectTool(on ? 'rect' : null); renderCTools(); }
  function phOnSelect(sh, e) {
    if (!sh) { if (!e || !(e.shiftKey || e.ctrlKey || e.metaKey)) { W.sel.clear(); syncSel(); } return; }
    const L = W.photos.map(x => { const q = W.recon && W.recon.shots[x.name]; return [x.name, q ? q.c : x.enu]; }).filter(q => q[1]);
    const P = new Float32Array(L.length * 3); L.forEach((q, i) => P.set(q[1], i * 3));
    const M = OC.pcShapeIn(P, { m: sh.m, poly: OC.simplifyPoly(sh.poly) });
    if (sh.mode === 'new') W.sel.clear();
    L.forEach((q, i) => { if (M[i]) { if (sh.mode === 'sub') W.sel.delete(q[0]); else W.sel.add(q[0]); } });
    syncSel();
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
      if (a === 'pcedit') return pcSetOn(!W.pc.on);
      if (a === 'pcdone') return pcSetOn(false);
      if (a === 'pctool') { W.pc.tool = w.dataset.t; W.pc.pick = ''; LSset('pctool', W.pc.tool); if (model && W.pc.on) model.setSelectTool(W.pc.tool); return renderPcBar(); }
      if (a === 'pctab') { W.pc.tab = w.dataset.t; LSset('pctab', W.pc.tab); if (W.pc.pick) return pcSetPick(''); return renderPcBar(); }
      if (a === 'pcanal') return pcAnalyze();
      if (a === 'pcadv') { W.pc.adv = !W.pc.adv; return renderPcBar(); }
      if (a === 'pcng') { const c = pcCnt(); if (c) pcAdd({ k: 'cls', c: Object.keys(c.cls).map(Number).filter(k => k !== 2) }, 'new'); return; }
      if (a === 'pccls') return pcAdd({ k: 'cls', c: [+w.dataset.c] }, evMode(e));
      if (a === 'pcsetcls') return pcSetClass();
      if (a === 'pcpick') { const t = w.dataset.t; if (W.pc.pick === t) return pcSetPick(''); pcNeedView().then(ok => { if (ok) pcSetPick(t); }); return; }
      if (a === 'pcfil') return pcFilter(w.dataset.t);
      if (a === 'pcthin') return pcThinOp();
      if (a === 'pcview') return model && model.sideView(w.dataset.t);
      if (a === 'pcdel') return pcOp('del');
      if (a === 'pccrop') return pcOp('crop');
      if (a === 'pcclear') { W.pc.sel = []; return pcRefresh(); }
      if (a === 'pcundo') return pcUndo();
      if (a === 'pcapply') return pcApplyNow(false);
      if (a === 'pcrestore') return pcApplyNow(true);
      if (a === 'pcdem') return pcRebuildDem();
      if (a === 'rotl' || a === 'rotr' || a === 'north') { if (!orthoV) return; if (a === 'north') orthoV.north(); else orthoV.rotateBy(a === 'rotl' ? -15 : 15); return; }
      if (a === 'pinx') return clearPin();
      if (a === 'pincopy') { const tx = pinText(); if (tx) { (navigator.clipboard ? navigator.clipboard.writeText(tx) : Promise.reject()).then(() => toast(tr('Koordinat disalin'), 'ok'), () => { }); } return; }
      if (a === 'camcrs') return;
      if (a === 'fit') { if (W.ctab === 'model' && model) model.refit(); else if (W.ctab === 'ortho' && orthoV) orthoV.fit(); else if (photoV) photoV.pz.fit(); return; }
      if (a === 'prev') return stepPhoto(-1);
      if (a === 'next') return stepPhoto(1);
      if (a === 'unmark') return unmark(W.gcpAct, W.cur);
      if (a === 'selbad') { W.sel = new Set(W.photos.filter(x => x.flags && x.flags.includes('buram')).map(x => x.name)); if (!W.sel.size) toast(tr('Tidak ada foto dengan kualitas < 0.5'), 'ok'); W.filter = W.sel.size ? 'sel' : W.filter; renderBottom(); syncSel(); return; }
      if (a === 'undo') return doHist(false);
      if (a === 'redo') return doHist(true);
      if (a === 'phdel') return removePhotos([...W.sel]);
      if (a === 'phadd') return addPhotos(false);
      if (a === 'phaddd') return addPhotos(true);
      if (a === 'phback') return restoreAll();
      if (a === 'phsel') return setPhSel(!W.phSel);
      if (a === 'off') return enable([...W.sel], false);
      if (a === 'on') return enable([...W.sel], true);
      if (a === 'gcpimp') return importGcp();
      if (CROP.action(a, w)) return;
      if (a === 'refset') return refSettings();
      if (a === 'gcpexp') return exportGcp();
      if (a === 'gcpadd') {
        let k = gcpList().length + 1; while (gcpList().some(g => g.name === 'GCP' + k)) k++;
        const c = W.photos.find(x => x.utm);
        W.ws.gcp.points.push({ name: 'GCP' + k, x: c ? Math.round(c.utm[0] * 1000) / 1000 : 0, y: c ? Math.round(c.utm[1] * 1000) / 1000 : 0, z: 0, on: true, est: ['x', 'y', 'z'] });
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
    if (a === 'pcpreset') { W.pc.auto = { preset: w.value }; LSset('pcauto', W.pc.auto); return renderPcBar(); }
    if (a === 'pcau') { const v = w.value === '' ? NaN : +w.value; if (isFinite(v) && v >= 0) W.pc.auto[w.dataset.k] = v; else delete W.pc.auto[w.dataset.k]; LSset('pcauto', W.pc.auto); return; }
    if (a === 'pcvis') { const c = +w.dataset.c; if (w.checked) W.pc.hide.delete(c); else W.pc.hide.add(c); return pcRefresh(); }
    if (a === 'pccol') { W.pc.color = w.value; return pcRefresh(); }
    if (a === 'pcto') { W.pc.to = +w.value; return; }
    if (a === 'pcfk') { W.pc.f.kind = w.value; if (W.pc.pick) return pcSetPick(''); return renderPcBar(); }
    if (a === 'pcf') { const f = W.pc.f[W.pc.f.kind], k = w.dataset.k; f[k] = k === 'how' ? w.value : w.value === '' || !isFinite(+w.value) ? null : +w.value; return; }
    if (a === 'layer') { W.layer = w.value; if (W.layer !== 'none') LSset('layer', W.layer); loadLayer(); renderCTools(); return; }
    if (a === 'ver') return setVer(w.value);
    if (a === 'cropkind') return CROP.setKind(w.dataset.k, w.checked);
    if (a === 'surf') { W.pc.surfPrev = ''; W.surf = w.value; LSset('surf', W.surf); loadSurface(); renderCTools(); return; }
    if (a === 'stex') { W.surfTex = w.checked; LSset('stex', W.surfTex); loadSurface(); return; }
    if (a === 'camcrs') { W.camCrs = w.value; LSset('camcrs', W.camCrs); renderRef(); return; }
    if (a === 'filter') { W.filter = w.value; return renderPhotos(); }
    if (a === 'sort') { W.sort = w.value; return renderPhotos(); }
    if (a === 'tsize') { W.tsize = w.value; LSset('tsize', W.tsize); return renderPhotos(); }
    if (a === 'phon') { if (W.cur) enable([W.cur], w.checked); return; }
    if (a === 'phon1') { const n = w.closest('[data-ph]').dataset.ph; enable([n], w.checked); return; }
    if (a === 'gcpact') return setGcpAct(w.value, !!w.value);
    if (a === 'gcpcrs') { W.ws.gcp.crs = w.value.trim(); positions(); saveGcp(); renderRef(); return; }
    if (a === 'gon') { const i = +w.closest('[data-g]').dataset.g; gcpList()[i].on = w.checked; saveGcp(); renderRef(); renderTree(); return; }
    if (a === 'gedit') return gedit(w);
  }
  // isian tabel GCP. Komponen perkiraan yang diketik — walau angkanya kebetulan sama — menjadi koordinat hasil ukur
  function gedit(w) {
    const i = +w.closest('[data-g]').dataset.g, g = gcpList()[i], k = w.dataset.k;
    if (k === 'name') {
      const nn = w.value.trim().replace(/\s+/g, '_'); if (!nn || gcpList().some((q, j) => j !== i && q.name === nn)) { toast(tr('Nama GCP kosong / sudah dipakai'), 'warn'); w.value = g.name; return; }
      if (W.ws.gcp.marks[g.name]) { W.ws.gcp.marks[nn] = W.ws.gcp.marks[g.name]; delete W.ws.gcp.marks[g.name]; }
      if (W.gcpAct === g.name) W.gcpAct = nn; g.name = nn;
    } else if (k === 'z2' && !String(w.value).trim()) { delete g.z2; }
    else { const v = +String(w.value).replace(',', '.'); if (!String(w.value).trim() || !isFinite(v)) { toast(tr('Angka tidak valid'), 'warn'); w.value = g[k] ?? ''; return; } g[k] = v; if (g.est) { g.est = g.est.filter(q => q !== k); if (!g.est.length) { delete g.est; toast(tr('{g}: koordinat lengkap — sekarang dipakai ODM saat diproses', { g: g.name }), 'ok'); } } }
    saveGcp(); renderCTools(); if (photoV) photoV.render(); renderRefKeep();
  }
  function onRegion(e) { W.region = el('wsBottom') && el('wsBottom').contains(e.target) ? 'bottom' : host.contains(e.target) ? 'view' : ''; }
  function onKey(e) {
    const typing = /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '') && !/checkbox|button/.test((document.activeElement || {}).type || ''), dlg = !!document.querySelector('.modal, .dlg-back'), ctrl = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
    if (!typing && !dlg && ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doHist(true); return; }
    if (!typing && !dlg && CROP.key(e)) { e.preventDefault(); return; }
    if (!typing && !dlg && !W.isCloud) {
      if (ctrl && k === 'a' && W.region === 'bottom' && W.btab === 'photos') { e.preventDefault(); W.sel = new Set(visiblePhotos().map(x => x.name)); syncSel(); return; }
      if (e.key === 'Delete' && W.sel.size && ((W.region === 'bottom' && W.btab === 'photos') || (W.region === 'view' && W.ctab !== 'photo' && !W.pc.on))) { e.preventDefault(); removePhotos([...W.sel]); return; }
      if (e.key === 'Escape' && W.phSel) { e.preventDefault(); setPhSel(false); return; }
    }
    if (W.pc.on && W.ctab === 'model' && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '') && !document.querySelector('.modal, .dlg-back')) {
      if (e.key === 'Delete') { e.preventDefault(); pcOp('del'); return; }
      if (e.key === 'Escape' && W.pc.pick) { e.preventDefault(); pcSetPick(''); return; }
      if (e.key === 'Escape' && W.pc.sel.length) { e.preventDefault(); W.pc.sel = []; pcRefresh(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); pcUndo(); return; }
    }
    if (!typing && !dlg && ctrl && k === 'z') { e.preventDefault(); doHist(false); return; }
    if (W.ctab !== 'photo' || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepPhoto(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepPhoto(-1); }
    else if (e.key === 'Delete' && W.gcpAct && W.cur) unmark(W.gcpAct, W.cur);
  }
  function onToggle(e) { if (e.target.matches && e.target.matches('details[data-w="stg"]')) LSset('stg', e.target.open); }
  host.addEventListener('click', onClick);
  host.addEventListener('dblclick', onDbl);
  host.addEventListener('change', onChange);
  // angka yang diketik sama persis dengan perkiraan (mis. Z = 0) tidak memicu 'change' → tetap dianggap diketik
  const onType = (e) => { if (e.target.dataset && e.target.dataset.w === 'gedit') e.target.dataset.typed = '1'; };
  const onTyped = (e) => { const w = e.target; if (W.refLater) renderRefKeep(); if (!w.dataset || !w.dataset.typed || w.value !== w.defaultValue || !w.closest('[data-g]')) return; delete w.dataset.typed; const g = gcpList()[+w.closest('[data-g]').dataset.g]; if (g && (g.est || []).includes(w.dataset.k)) gedit(w); };
  host.addEventListener('input', onType); host.addEventListener('focusout', onTyped);
  host.addEventListener('toggle', onToggle, true);
  document.addEventListener('keydown', onKey); document.addEventListener('pointerdown', onRegion, true);
  // pemisah panel bawah (seret)
  el('wsSplit').addEventListener('pointerdown', (e) => {
    const b = el('wsBottom'), y0 = e.clientY, h0 = b.getBoundingClientRect().height;
    const mv = (ev) => { const h = Math.max(120, Math.min(window.innerHeight - 220, h0 - (ev.clientY - y0))); b.style.height = h + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); LSset(bhKey(), Math.round(b.getBoundingClientRect().height)); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });

  function close() {
    W.closed = true; flushMeta();
    host.removeEventListener('click', onClick); host.removeEventListener('dblclick', onDbl); host.removeEventListener('change', onChange); host.removeEventListener('toggle', onToggle, true);
    document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onRegion, true);
    if (model) model.destroy(); if (photoV) photoV.destroy(); if (orthoV) orthoV.destroy();
    for (const k in W.layers) closeLayer(W.layers[k]);
    closeLayer(W.tex && W.tex.L);
    for (const u of W.thumbs.values()) URL.revokeObjectURL(u);
    host.classList.remove('ws-host'); host.innerHTML = '';
  }
  // untuk uji otomatis
  const debug = () => ({ id: W.id, photos: W.photos.length, aligned: W.recon ? W.recon.nShots : 0, sparse: W.recon ? W.recon.nPts : 0, dense: W.dense && W.dense.n || 0, denseMean: W.dense && W.dense.n ? [0, 1, 2].map(k => { let a = 0; for (let i = k; i < W.dense.points.length; i += 3) a += W.dense.points[i]; return a / W.dense.n; }) : null, gcpEst: W.cur ? estimates(W.cur) : [], analyzed: W.photos.filter(x => x.meta && x.meta.stats).length, thumbs: W.thumbs.size, gcp: W.ws && W.ws.gcp, layers: Object.fromEntries(Object.entries(W.layers).map(([k, v]) => [k, !!(v && v.bmp)])), ctab: W.ctab, btab: W.btab, cur: W.cur, sel: [...W.sel], est: W.cur ? estimates(W.cur) : [], q: Object.fromEntries(W.photos.map(x => [x.name, x.q])), on: W.photos.filter(x => x.on).length, ref: W.ws && W.ws.ref, pin: W.pin, photoT: photoV ? { ...photoV.pz.T } : null, orthoT: orthoV ? { ...orthoV.pz.T } : null, rot: orthoV ? orthoV.rotation : null, surf: model && model.groups.surf.children.length ? { kind: W.surf, tris: model.groups.surf.children[0].geometry.index.count / 3, tex: !!model._tex } : null, dem: Object.fromEntries(['dsm', 'dtm'].map(k => [k, !!W.demReady[k]])), mErr: W.recon ? Object.fromEntries([...markerErrors()].map(([k, v]) => [k, { d: v.d, tot: v.tot, px: v.px, n: v.n, est: v.est }])) : null, hist: { u: W.hist.u.map(e => e.label), r: W.hist.r.map(e => e.label) }, removed: (W.removed || []).slice(), estSrc: W.cur ? estimates(W.cur).map(e => e.src) : [], refRes: W.refRes ? { header: W.refRes.header, warn: W.refRes.warn, g: [...W.refRes.g.values()], p: [...W.refRes.p.values()].slice(0, 3) } : null, pc: { on: W.pc.on, tool: W.pc.tool, sel: W.pc.sel.length, ops: W.pc.ops.length, nSel: W.pc.nSel, nDel: W.pc.nDel, pending: pcPending(), st: W.pc.st, busy: W.pc.busy } });
  // proyek awan titik: buka panel sunting di tab Otomatis (atau tab terakhir bila sudah dianalisa)
  const editCloud = () => { setCTab('model'); if (!pcAnal()) W.pc.tab = 'auto'; if (!W.pc.on) pcSetOn(true); else renderPcBar(); };
  return { open, update, close, editCloud, get id() { return W.id; }, debug, estimates: (n) => estimates(n), markers: () => [...markerErrors().entries()].map(([name, v]) => ({ name, ...v })), flushGcp, gcp: () => W.ws && W.ws.gcp, refSettings, openPhoto, setCTab, setBTab, setGcpAct, placeMark: (xy) => placeMark(xy), setMark: (g, ph, xy) => setMark(g, ph, xy, true), identify: (o) => identify(o), photoMenu: (xy, hit) => photoMenu(xy, { clientX: 200, clientY: 200 }, hit), newGcpAt: (xy) => newGcpAt(xy), pickPhoto,
    pcSetOn, pcOp, pcUndo, pcAnalyze, pcAdd, pcFilter, pcThinOp, pcSetClass, pcPickPt, pcCounts: () => pcCnt(), pcDem: () => pcRebuildDem(),
    pcSet: (o) => { if (o.f) { Object.assign(W.pc.f[o.f.kind], o.f); W.pc.f.kind = o.f.kind; } for (const k of ['to', 'tab', 'tool', 'color', 'auto']) if (o[k] !== undefined) W.pc[k] = o[k]; if (o.hide) { W.pc.hide = new Set(o.hide); pcRefresh(); } if (o.tool && model) model.setSelectTool(o.tool); renderPcBar(); },
    pcData: () => W.dense, pcApply: () => pcApplyNow(false), pcRestore: () => pcApplyNow(true), pcLoadState, crop: CROP, ortho: () => orthoV, sparseShown: () => { const o = model && model.groups.sparse.children[0]; return o ? o.geometry.attributes.position.count : 0; }, denseShown: () => W.dense && W.dense.n ? (W.pc.map ? W.pc.map.length : W.dense.n) : 0,
    // uji: seleksi bentuk layar (NDC) dengan kamera saat ini / pandangan tertentu
    pcSelect: (poly, mode = 'new') => { if (!model) return false; pcOnSelect({ poly, m: model.viewProj(), mode }); return W.pc.nSel; },
    pcView: (v) => { if (!model) return; if (v === 'top') model.top(); else model.sideView(v); },
    pcProject: (enu) => { if (!model) return null; const m = model.viewProj(), [x, y, z] = enu, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; },
    removeGcp: (n) => { const i = gcpList().findIndex(g => g.name === n); if (i < 0) return; W.ws.gcp.points.splice(i, 1); delete W.ws.gcp.marks[n]; if (W.gcpAct === n) W.gcpAct = ''; saveGcp(); renderBottom(); renderTree(); renderCTools(); }, enable, removePhotos, addPaths, restoreAll, setPhSel, doHist, select: (L) => { W.sel = new Set(L); syncSel(); }, loadArtifacts: () => loadArtifacts(false) };
}
const cssq = (s) => String(s).replace(/["\\]/g, '\\$&');
