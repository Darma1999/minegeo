// MineGeo — Pengolah Foto Udara: dialog PENGATURAN REFERENSI (gaya "Reference Settings" Metashape)
//   • sistem koordinat & jenis tinggi foto (EXIF WGS84 atau berkas koordinat foto PPK / RTK dalam CRS apa pun)
//   • sistem koordinat & jenis tinggi GCP / BM (BM biasanya tinggi ortometrik)
//   • sistem tinggi hasil (ortometrik / ellipsoid), model geoid (bawaan EGM2008 / EGM96 atau berkas sendiri dalam format
//     apa pun yang dikenal geoid.js + GeoTIFF), koreksi geoid dari BM yang punya dua jenis tinggi
//   • CRS hasil (proyeksi ulang otomatis sesudah ODM: TM-3, SRGI2013, …) dan koreksi hasil tanpa proses ulang
// Perhitungan dilakukan di proses utama (pg:ref-preview) agar sama persis dengan yang ditulis ke geo.txt / gcp_list.txt.
import CR from '../../photogram/crs.js';
import { fromArrayBuffer } from 'geotiff';
import { toast, message, esc } from './ui.js';
import { t as tr, trS, NUM, PLAIN } from './i18n.js';

const nf = (v, d = 2) => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const GROUPS = ['WGS84 UTM', 'SRGI2013 UTM', 'DGN95 UTM', 'DGN95 TM-3', 'ID74 UTM', 'Geografis'];

// <select> CRS dengan kelompok + "Lainnya" (proj4 / WKT / .prj). auto: opsi "otomatis (WGS84 UTM zona proses)".
export function crsSelectHTML(key, value, o = {}) {
  const inCat = CR.CATALOG.some(c => c.code === value);
  const custom = value && value !== 'auto' && !inCat;
  const sug = o.lat != null && isFinite(o.lat) ? CR.suggest(o.lat, o.lon) : [];
  const opt = (c) => `<option value="${esc(c.code)}" ${c.code === value ? 'selected' : ''}>${esc(trS(c.name))}</option>`;
  let h = `<select data-crs="${key}" class="pr-crs">`;
  if (o.auto) h += `<option value="auto" ${value === 'auto' || !value ? 'selected' : ''}>${esc(tr('Otomatis — WGS84 UTM zona proses (tanpa proyeksi ulang)'))}</option>`;
  if (sug.length) h += `<optgroup label="${esc(tr('Sesuai lokasi proyek'))}">${sug.map(c => opt({ code: c, name: CR.nameOf(c) })).join('')}</optgroup>`;
  for (const g of GROUPS) h += `<optgroup label="${esc(g)}">${CR.CATALOG.filter(c => c.group === g && !sug.includes(c.code)).map(opt).join('')}</optgroup>`;
  h += `<option value="__custom" ${custom ? 'selected' : ''}>${esc(tr('Lainnya: proj4 / WKT / berkas .prj…'))}</option></select>`;
  h += `<div class="pr-custom" data-crsc="${key}" ${custom ? '' : 'hidden'}><textarea data-crst="${key}" rows="2" placeholder="+proj=tmerc +lat_0=0 +lon_0=121.5 … | PROJCS[…] | EPSG:xxxx" data-noi18n>${custom ? esc(value) : ''}</textarea><button type="button" class="btn sm" data-prj="${key}">${esc(tr('Muat .prj…'))}</button><span class="muted small" data-crsn="${key}"></span></div>`;
  return h;
}
function crsValue(body, key) {
  const s = body.querySelector(`[data-crs="${key}"]`); if (!s) return '';
  if (s.value !== '__custom') return s.value;
  return (body.querySelector(`[data-crst="${key}"]`).value || '').trim();
}

// GeoTIFF geoid (mis. us_nga_egm08_25.tif dari PROJ-data, INAGEOID2020 .tif) → grid untuk pustaka
async function geotiffGrid(pg, file) {
  const bytes = await pg.readBin(file, 800e6);
  if (!bytes || bytes.error) throw new Error((bytes && bytes.error) || tr('Berkas tidak dapat dibaca'));
  const tiff = await fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const im = await tiff.getImage();
  const gk = im.getGeoKeys() || {};
  if (gk.GTModelTypeGeoKey && gk.GTModelTypeGeoKey !== 2) throw new Error(tr('GeoTIFF geoid harus dalam lintang / bujur (bukan proyeksi)'));
  const [ox, oy] = im.getOrigin(), [rx, ry] = im.getResolution();
  const w = im.getWidth(), h = im.getHeight();
  if (w * h > 60e6) throw new Error(tr('GeoTIFF geoid terlalu besar — potong dulu ke wilayah kerja'));
  const r = await im.readRasters({ samples: [0], interleave: true });
  let nodata = null; try { nodata = im.getGDALNoData(); } catch { }
  const name = file.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  return { name, src: file.split(/[\\/]/).pop(), width: w, height: h, values: r instanceof Float32Array ? r : Float32Array.from(r), west: ox, north: oy, resX: Math.abs(rx), resY: Math.abs(ry), pointIsNode: gk.GTRasterTypeGeoKey === 2, nodata, format: 'GeoTIFF' };
}
export async function importGeoid(pg) {
  const r = await pg.geoidImport();
  if (!r || r.canceled) return null;
  if (r.geotiff) {
    const g = await geotiffGrid(pg, r.path);
    const a = await pg.geoidAddGrid(g);
    if (!a || a.ok === false) throw new Error((a && a.error) || tr('Gagal menyimpan geoid'));
    return a.item;
  }
  if (r.ok === false) throw new Error(r.error || tr('Format geoid tidak dikenal'));
  return r.item;
}

// ctx: { pg, id, ws, center: { lat, lon }, outputs: bool, onApplied(ref) }
export async function openRefDialog(ctx) {
  const { pg, id } = ctx;
  let ref = CR.normRef(ctx.ws.ref);
  const wasOn = ref.on;
  if (!wasOn) ref = CR.normRef({ ...ref, on: true });
  let gcpCrs = ctx.ws.gcp.crs || '';
  let lib = await pg.geoidList();
  if (Array.isArray(lib) === false) lib = [];
  // geoid bawaan pertama yang mencakup lokasi proyek
  if (!wasOn && ctx.center && isFinite(ctx.center.lat)) {
    const cov = lib.find(g => g.info && ctx.center.lat >= g.info.south && ctx.center.lat <= g.info.north && (g.info.wrap || (ctx.center.lon >= g.info.west && ctx.center.lon <= g.info.east)));
    if (cov) ref.geoid.id = cov.id;
  }
  const C = ctx.center || {};
  const body = document.createElement('div');
  body.className = 'pr-dlg';
  const hOpt = (v, l, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`;
  const geoOpts = () => lib.map(g => hOpt(g.id, g.name + (g.builtin ? '' : ` (${g.format || ''})`), ref.geoid.id)).join('') + hOpt('none', tr('Tanpa berkas geoid'), ref.geoid.id);
  body.innerHTML = `
    <div class="pr-grid">
      <section><h4>1. ${esc(tr('Foto (kamera)'))}</h4>
        <label class="pr-row"><span>${esc(tr('Sumber posisi'))}</span><select data-k="cam.src">${hOpt('exif', tr('EXIF foto (WGS 84)'), ref.cam.src)}${hOpt('csv', tr('Berkas koordinat foto (PPK / RTK, CSV / TXT)'), ref.cam.src)}</select></label>
        <div class="pr-csv" ${ref.cam.src === 'csv' ? '' : 'hidden'}>
          <label class="pr-row"><span>${esc(tr('CRS berkas'))}</span><div>${crsSelectHTML('cam', ref.cam.crs, { lat: C.lat, lon: C.lon })}</div></label>
          <div class="pr-row"><span></span><div><button type="button" class="btn sm" data-a="camcsv">${esc(tr('Impor koordinat foto…'))}</button> <span class="muted small" data-n="camn"></span></div></div>
        </div>
        <label class="pr-row"><span>${esc(tr('Jenis tinggi foto'))}</span><select data-k="cam.height">${hOpt('msl', tr('MSL / EGM96 (umumnya drone tanpa RTK)'), ref.cam.height)}${hOpt('ellipsoid', tr('Ellipsoid (RTK / PPK, GNSS mentah)'), ref.cam.height)}${hOpt('ortho', tr('Ortometrik (sudah dalam geoid proyek)'), ref.cam.height)}</select></label>
        <div class="pr-hint muted small" data-n="hint"></div>
        <label class="pr-row"><span>${esc(tr('Ketelitian (m)'))}</span><div class="pr-acc">${esc(tr('datar'))} <input data-k="cam.hacc" value="${ref.cam.hacc ?? ''}" placeholder="${esc(tr('EXIF'))}"> ${esc(tr('tinggi'))} <input data-k="cam.vacc" value="${ref.cam.vacc ?? ''}" placeholder="${esc(tr('EXIF'))}"></div></label>
        <div class="pr-hint muted small" data-n="rtk"></div>
        <label class="pr-ck"><input type="checkbox" data-k="cam.forceGps" ${ref.cam.forceGps ? 'checked' : ''}> ${esc(tr('Posisi foto ikut perataan walau ada GCP (drone RTK / PPK)'))}</label>
      </section>
      <section><h4>2. ${esc(tr('GCP / BM'))}</h4>
        <label class="pr-row"><span>${esc(tr('Sistem koordinat'))}</span><div>${crsSelectHTML('gcp', gcpCrs, { lat: C.lat, lon: C.lon })}</div></label>
        <label class="pr-row"><span>${esc(tr('Jenis tinggi Z'))}</span><select data-k="gcp.height">${hOpt('ortho', tr('Ortometrik (tinggi BM / waterpass)'), ref.gcp.height)}${hOpt('ellipsoid', tr('Ellipsoid (GNSS)'), ref.gcp.height)}</select></label>
        <p class="muted small">${esc(tr('Kolom "Z lain" di tabel GCP: isi tinggi jenis lainnya bila BM punya keduanya (h GNSS dan H BM) — dipakai untuk koreksi geoid lokal.'))}</p>
      </section>
      <section><h4>3. ${esc(tr('Sistem tinggi & geoid'))}</h4>
        <label class="pr-row"><span>${esc(tr('Tinggi hasil'))}</span><select data-k="out.height">${hOpt('ortho', tr('Ortometrik (H = h − N) — DSM / DTM di atas geoid'), ref.out.height)}${hOpt('ellipsoid', tr('Ellipsoid (h)'), ref.out.height)}</select></label>
        <label class="pr-row"><span>${esc(tr('Model geoid'))}</span><div class="pr-geo"><select data-k="geoid.id">${geoOpts()}</select><button type="button" class="btn sm" data-a="geoimp">${esc(tr('Impor geoid…'))}</button><button type="button" class="ib" data-a="geodel" title="${esc(tr('Hapus dari pustaka'))}">✕</button></div></label>
        <div class="pr-hint muted small" data-n="geoinfo"></div>
        <label class="pr-row"><span>${esc(tr('Koreksi dari BM'))}</span><select data-k="geoid.bm">${hOpt('off', tr('Tidak'), ref.geoid.bm)}${hOpt('const', tr('Konstan (≥ 1 BM dengan h dan H)'), ref.geoid.bm)}${hOpt('plane', tr('Bidang miring (≥ 3 BM)'), ref.geoid.bm)}</select></label>
        <div class="pr-hint small" data-n="fit"></div>
      </section>
      <section><h4>4. ${esc(tr('Sistem koordinat hasil'))}</h4>
        <label class="pr-row"><span>${esc(tr('CRS hasil'))}</span><div>${crsSelectHTML('out', ref.out.crs, { auto: true, lat: C.lat, lon: C.lon })}</div></label>
        <p class="muted small">${esc(tr('ODM selalu mengolah dalam WGS84 UTM. CRS lain (mis. TM-3) dibuat otomatis sesudah ODM selesai dengan GDAL / PDAL bawaan ODM; berkas asli ODM tetap ada. SRGI2013 / DGN95 UTM zona yang sama identik secara angka (cukup diberi label).'))}</p>
        ${ctx.outputs ? `<div class="pr-post"><b>${esc(tr('Hasil yang sudah ada (tanpa proses ulang)'))}</b>
          <div class="pr-row"><span>${esc(tr('Koreksi tinggi DSM / DTM'))}</span><div><select data-n="vdir">${hOpt('h2H', tr('ellipsoid → ortometrik'), 'h2H')}${hOpt('H2h', tr('ortometrik → ellipsoid'), '')}</select> <button type="button" class="btn sm" data-a="vshift">${esc(tr('Koreksi sekarang'))}</button></div></div>
          <div class="pr-row"><span></span><div><button type="button" class="btn sm" data-a="reproj">${esc(tr('Proyeksikan ulang hasil ke CRS hasil'))}</button></div></div></div>` : ''}
      </section>
    </div>
    <div class="pr-prev"><h4>${esc(tr('Pratinjau'))} <span class="muted small" data-n="hdr"></span></h4><div data-n="prev" class="pr-prevb muted small">${esc(tr('Menghitung…'))}</div></div>`;
  const q = (s) => body.querySelector(s);
  const get = (k) => k.split('.').reduce((o, p) => o[p], ref);
  const set = (k, v) => { const p = k.split('.'); p.slice(0, -1).reduce((o, x) => o[x], ref)[p[p.length - 1]] = v; };

  let pT = 0, seq = 0;
  const refresh = () => { clearTimeout(pT); pT = setTimeout(preview, 250); };
  async function preview() {
    const my = ++seq;
    ref.cam.crs = crsValue(body, 'cam') || ref.cam.crs;
    ref.out.crs = crsValue(body, 'out') || 'auto';
    gcpCrs = crsValue(body, 'gcp') || gcpCrs;
    for (const k of ['cam', 'gcp', 'out']) { const n = q(`[data-crsn="${k}"]`); if (n) { const v = crsValue(body, k); n.textContent = v ? (CR.isValid(v) ? '✓ ' + trS(CR.nameOf(v)) : '✗ ' + tr('tidak dikenal')) : ''; } }
    const r = await pg.refPreview(id, { ref, gcp: { ...ctx.ws.gcp, crs: gcpCrs } });
    if (my !== seq) return;
    if (!r || r.ok === false) { q('[data-n="prev"]').textContent = (r && r.error) || '?'; return; }
    q('[data-n="hdr"]').textContent = r.header ? tr('zona proses {z}', { z: r.header }) : '';
    // petunjuk jenis tinggi EXIF
    const hn = q('[data-n="hint"]');
    if (r.hint && r.hint.guess) {
      const lbl = r.hint.guess === 'ellipsoid' ? tr('ellipsoid') : tr('MSL / EGM96');
      hn.innerHTML = `${esc(tr('Dari tinggi lepas landas (DJI): titik terbang {a} m, tanah (GCP) {b} m, N {c} m → tinggi EXIF kemungkinan {d}.', { a: nf(r.hint.takeoff, 1), b: nf(r.hint.groundH, 1), c: nf(r.hint.N, 1), d: lbl }))}${r.hint.guess !== ref.cam.height ? ` <button type="button" class="btn sm" data-a="useguess" data-v="${r.hint.guess}">${esc(tr('Pakai'))}</button>` : ' ✓'}`;
    } else hn.textContent = '';
    q('[data-n="rtk"]').textContent = r.rtk && !ref.cam.hacc && !ref.cam.vacc ? tr('Ketelitian RTK terbaca di {n} foto: datar {h} m, tinggi {v} m — dipakai bila isian ketelitian kosong.', { n: r.rtk.n, h: nf(r.rtk.h, 3), v: nf(r.rtk.v, 3) }) : '';
    // info geoid
    const g = lib.find(x => x.id === ref.geoid.id), ph = r.photos.filter(x => x.ok);
    const mid = ph[ph.length >> 1];
    q('[data-n="geoinfo"]').textContent = g ? `${g.note ? tr(g.note) + ' ' : ''}${g.info ? tr('Cakupan {s}…{n}°, {w}…{e}°, grid {d}′.', { s: nf(g.info.south, 1), n: nf(g.info.north, 1), w: nf(g.info.west, 1), e: nf(g.info.east, 1), d: nf(g.info.dlat * 60, 1) }) : ''}${mid && isFinite(mid.N) ? ' ' + tr('N di proyek ≈ {n} m.', { n: nf(mid.N, 3) }) : ''}` : (ref.geoid.id === 'none' ? tr('Tanpa berkas geoid: N hanya dari koreksi BM (bila diisi).') : '');
    // koreksi BM
    const f = r.fit;
    q('[data-n="fit"]').innerHTML = f ? `${esc(tr('{n} BM · {m} · koreksi {a} m · sisa RMS {r} m', { n: f.n, m: f.mode === 'plane' ? tr('bidang') : tr('konstan'), a: nf(f.a, 3), r: nf(f.rms, 3) }))}${f.mode === 'plane' ? ' · ' + esc(tr('miring {t} mm/km', { t: nf(f.tilt, 0) })) : ''}<br>${f.resid.map(x => `<span data-noi18n>${esc(x.name)}</span> ${nf(x.d, 3)}`).join(' · ')}` : '';
    // tabel ringkas
    const rows = (L, kind) => L.slice(0, 6).map(x => `<tr><td data-noi18n>${esc(x.name)}</td><td>${kind === 'g' ? nf(x.zin, 3) : nf(x.alt, 2)}</td><td>${nf(x.h, 3)}</td><td>${nf(x.N, 3)}</td><td>${nf(x.H, 3)}</td><td><b>${nf(x.z, 3)}</b></td><td>${nf(x.E, 3)}</td><td>${nf(x.Nn, 3)}</td></tr>`).join('');
    q('[data-n="prev"]').innerHTML = `<table class="ws-tbl pr-tbl"><thead><tr><th></th><th>${esc(tr('Masukan'))}</th><th>h</th><th>N</th><th>H</th><th>${esc(tr('Ke ODM'))}</th><th>${esc(tr('Timur'))}</th><th>${esc(tr('Utara'))}</th></tr></thead>
      <tbody>${r.gcps.length ? `<tr class="pr-sub"><td colspan="8">${esc(tr('GCP ({n})', { n: r.gcps.length }))}</td></tr>${rows(r.gcps, 'g')}` : ''}<tr class="pr-sub"><td colspan="8">${esc(tr('Foto ({n})', { n: ph.length }))}</td></tr>${rows(ph, 'p')}</tbody></table>
      ${r.outCrs ? `<div>${esc(r.reproject ? tr('Hasil diproyeksikan ulang ke {c} sesudah ODM selesai.', { c: trS(r.outCrs.name) }) : tr('Hasil diberi label {c} (identik dengan zona proses).', { c: trS(r.outCrs.name) }))}</div>` : ''}
      ${r.warn.length ? `<div class="pg-warn">${r.warn.map(w => `<div>⚠ ${esc(tr(w))}</div>`).join('')}</div>` : ''}`;
  }

  body.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.k) {
      const k = t.dataset.k;
      set(k, t.type === 'checkbox' ? t.checked : t.value);
      if (k === 'cam.src') q('.pr-csv').hidden = t.value !== 'csv';
    }
    if (t.dataset.crs) { const c = q(`[data-crsc="${t.dataset.crs}"]`); if (c) c.hidden = t.value !== '__custom'; }
    refresh();
  });
  body.addEventListener('input', (e) => { if (e.target.dataset.crst || (e.target.dataset.k || '').endsWith('acc')) { if (e.target.dataset.k) set(e.target.dataset.k, e.target.value); refresh(); } });
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a],[data-prj]'); if (!b) return;
    try {
      if (b.dataset.prj) {
        const f = await pg.pickFile(tr('Pilih berkas .prj / WKT'), [{ name: 'PRJ / WKT', extensions: ['prj', 'wkt', 'txt'] }]); if (!f) return;
        const t = await pg.readText(f); if (typeof t !== 'string') throw new Error(tr('Berkas tidak dapat dibaca'));
        q(`[data-crst="${b.dataset.prj}"]`).value = t.trim(); refresh(); return;
      }
      const a = b.dataset.a;
      if (a === 'useguess') { ref.cam.height = b.dataset.v; q('[data-k="cam.height"]').value = b.dataset.v; refresh(); }
      else if (a === 'camcsv') {
        const f = await pg.pickFile(tr('Pilih berkas koordinat foto (nama foto, X, Y, Z)'), [{ name: 'CSV / TXT', extensions: ['csv', 'txt', 'pos'] }]); if (!f) return;
        const t = await pg.readText(f); if (typeof t !== 'string') throw new Error(tr('Berkas tidak dapat dibaca'));
        const cv = crsValue(body, 'cam'); let geo = false; try { geo = CR.resolve(cv).geographic; } catch { }
        const r = CR.parseCamCsv(t, { geographic: geo });
        if (!r.points.length) throw new Error(tr('Tidak ada koordinat foto di berkas ini') + (r.errors[0] ? ': ' + tr(r.errors[0]) : ''));
        ref.cam.points = r.points;
        q('[data-n="camn"]').textContent = tr('{n} foto', { n: r.points.length }) + (r.errors.length ? ' · ' + tr('{n} baris dilewati', { n: r.errors.length }) : '');
        refresh();
      } else if (a === 'geoimp') {
        b.disabled = true;
        const it = await importGeoid(pg).finally(() => { b.disabled = false; });
        if (!it) return;
        lib = await pg.geoidList(); ref.geoid.id = it.id;
        q('[data-k="geoid.id"]').innerHTML = geoOpts();
        toast(tr('Geoid ditambahkan: {n}', { n: it.name }), 'ok'); refresh();
      } else if (a === 'geodel') {
        const g = lib.find(x => x.id === ref.geoid.id); if (!g || g.builtin) { toast(tr('Geoid bawaan tidak dapat dihapus'), 'warn'); return; }
        await pg.geoidRemove(g.id); lib = await pg.geoidList(); ref.geoid.id = lib[0] ? lib[0].id : 'none';
        q('[data-k="geoid.id"]').innerHTML = geoOpts(); refresh();
      } else if (a === 'vshift' || a === 'reproj') {
        const o = a === 'vshift' ? { vshift: { geoid: ref.geoid.id, dir: q('[data-n="vdir"]').value } } : { crs: crsValue(body, 'out') };
        if (a === 'reproj' && (!o.crs || o.crs === 'auto')) { toast(tr('Pilih CRS hasil selain otomatis'), 'warn'); return; }
        if (a === 'reproj' && o.crs) {
          // CRS keluaran yang identik dengan zona proses: tidak perlu dikerjakan
          let same = false; try { same = CR.sameAsUtm(CR.resolve(o.crs), CR.utmInfo(...(() => { const u = CR.utmZone(C.lat, C.lon); return [u.zone, u.south]; })())); } catch { }
          if (same) { toast(tr('CRS hasil identik dengan zona proses — tidak perlu proyeksi ulang'), 'ok'); return; }
        }
        b.disabled = true; toast(tr('Memproses hasil dengan GDAL / PDAL ODM…'), 'ok');
        const r = await pg.postRun(id, o).finally(() => { b.disabled = false; });
        if (r && r.ok) toast(tr('Selesai — hasil tersimpan di folder minegeo-crs'), 'ok');
        else toast((r && (r.error || r.msg)) || tr('Gagal'), 'error');
      }
    } catch (err) { toast(err.message || String(err), 'error'); }
  });
  preview();
  const buttons = [{ label: 'Batal', value: null }];
  if (wasOn) buttons.push({ label: 'Matikan (perilaku bawaan)', value: 'off' });
  buttons.push({ label: 'Terapkan', primary: true, value: 'on' });
  const ans = await message(tr('Pengaturan referensi'), '', { body, buttons, xwide: true });
  if (!ans) return null;
  ref.cam.crs = crsValue(body, 'cam') || ref.cam.crs;
  ref.out.crs = crsValue(body, 'out') || 'auto';
  gcpCrs = crsValue(body, 'gcp') || gcpCrs;
  for (const [k, v] of [['cam', ref.cam.src === 'csv' ? ref.cam.crs : ''], ['gcp', ctx.ws.gcp.points.length ? gcpCrs : ''], ['out', ref.out.crs === 'auto' ? '' : ref.out.crs]]) {
    if (v && !CR.isValid(v)) { toast(tr('Sistem koordinat tidak dikenal') + ` (${k})`, 'error'); return openRefDialog({ ...ctx, ws: { ...ctx.ws, ref: { ...ref, on: wasOn }, gcp: { ...ctx.ws.gcp, crs: gcpCrs } } }); }
  }
  ref.on = ans === 'on';
  return { ref: CR.normRef(ref), gcpCrs };
}
