// MineGeo — jendela Pengolah Foto Udara (ODM). Proses renderer TERPISAH dari jendela utama:
// membuat proyek dari folder foto drone, memantau ODM (proses sistem terpisah, dikelola photogram/photogram.js),
// lalu mengirim ortofoto / DSM / DTM ke jendela utama. Crash di jendela ini tidak mengenai jendela utama maupun ODM.
import './numinput.js';
import OC from '../../photogram/odmcore.js';
import { readExif, exifThumb } from './camera.js';
import { photoBitmap, isJpeg } from './pgimage.js';
import { procState, procHTML, procChange, procText, procOpts } from './pgproc.js';
import { latLonToUTM } from './io.js';
import { installErrorToast, toast, message, esc } from './ui.js';
import { startAutoTranslate, setLang, getLang, trDom, NUM, PLAIN, t as tr, trS } from './i18n.js';
import { demToTinFile } from './demread.js';
import { createWorkspace } from './pgws.js';
import { createPicker } from './pgpick.js';
import { openExportDialog } from './pgexport.js';
import CR from '../../photogram/crs.js';

const api = window.mg;
const pg = api && api.pg;
const $ = (s, r = document) => r.querySelector(s);
let D = { odm: null, projects: [], cpus: 4, ramGB: 8, lastRoot: '' };
let view = 'empty', sel = null, NP = null, lastKey = '', busyMsg = '', WS = null, PK = null;

const nf = (v, d = 0) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const fmtB = (n) => n == null ? '-' : n >= 1e9 ? nf(n / 1e9, 2) + ' GB' : n >= 1e6 ? nf(n / 1e6, 1) + ' MB' : nf(n / 1e3, 0) + ' KB';
const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? tr('{h} j {m} mnt', { h, m }) : m ? tr('{m} mnt {s} dtk', { m, s: s % 60 }) : tr('{s} dtk', { s }); };
const BADGE = { selesai: 'ok', gagal: 'bad', terputus: 'warn', dibatalkan: 'warn', berjalan: 'run', menyiapkan: 'run', siap: '', belumsiap: 'warn', hilang: 'bad', galat: 'bad' };
const cur = () => D.projects.find(p => p.id === sel) || null;

// ---------------- daftar proyek ----------------
function renderList() {
  const el = $('#list');
  if (!D.projects.length) { el.innerHTML = `<div class="pg-none muted">Belum ada proyek.<br>Klik <b>+ Proyek baru</b>.</div>`; return; }
  el.innerHTML = D.projects.map(p => {
    const pct = p.status === 'berjalan' ? p.progress.pct : p.status === 'menyiapkan' && p.prep ? Math.round(p.prep.done / Math.max(1, p.prep.total) * 100) : p.kind === 'awan' && p.status === 'menyiapkan' ? (p.pcRun && p.pcRun.pct) || 0 : p.kind !== 'awan' && p.status === 'selesai' ? 100 : null;
    return `<div class="pg-item${p.id === sel && view === 'proj' ? ' on' : ''}" data-a="sel" data-id="${esc(p.id)}">
      <div class="pg-iname" data-noi18n>${esc(p.name)}</div>
      <div class="pg-irow"><span class="pg-badge ${BADGE[p.status] || ''}">${esc(p.statusLabel || p.status)}</span><span class="muted small">${p.kind === 'awan' ? esc(tr('awan titik')) : p.photos ? tr('{n} foto', { n: nf(p.photos) }) : ''}</span></div>
      ${pct !== null ? `<div class="pg-bar sm"><i style="width:${pct}%"></i></div>` : ''}
    </div>`;
  }).join('');
}
function renderFoot() {
  const o = D.odm;
  const chip = $('#odmChip');
  if (o && o.installed) { chip.textContent = `ODM ${o.version || ''}`; chip.classList.remove('warn'); }
  else { chip.textContent = tr('ODM belum terpasang'); chip.classList.add('warn'); }
  const run = D.projects.filter(p => p.status === 'berjalan').length;
  $('#foot').textContent = tr('CPU {c} inti · RAM {r} GB · {n} proyek · {k} sedang diproses', { c: D.cpus, r: nf(D.ramGB, 1), n: D.projects.length, k: run });
}

// ---------------- komponen ODM ----------------
function odmView() {
  const o = D.odm || {}, I = o.inst || {}, K = o.pkg || OC.ODM_PKG;
  const win = o.platform === 'win32';
  let st = '';
  if (I.state === 'downloading' && I.progress) st = `<p>${esc(tr('Mengunduh ODM {v}…', { v: K.version }))} <b>${nf(I.progress.pct, 1)} %</b> <span class="muted">(${fmtB(I.progress.got)} / ${fmtB(I.progress.total)}${I.progress.speed ? ' · ' + fmtB(I.progress.speed) + '/s' : ''})</span></p><div class="pg-bar"><i style="width:${I.progress.pct}%"></i></div>`;
  else if (I.state === 'verifying') st = `<p>Memeriksa SHA-256 installer…</p><div class="pg-bar ind"><i></i></div>`;
  else if (I.state === 'installing') st = `<p>Memasang ODM (senyap, tanpa hak admin)… <span class="muted">${nf(I.files || 0)} berkas</span></p><p class="muted small">Biasanya 3–10 menit. Bila Windows meminta izin untuk Microsoft Visual C++ Runtime, setujui sekali.</p><div class="pg-bar ind"><i></i></div>`;
  else if (I.state === 'testing') st = `<p>Menguji ODM…</p><div class="pg-bar ind"><i></i></div>`;
  else if (I.state === 'failed') st = `<p class="pg-err">${esc(I.error)}</p>`;
  else if (I.detail) st = `<p class="muted">${esc(I.detail)}</p>`;
  const busy = ['downloading', 'verifying', 'installing', 'testing'].includes(I.state);
  return `<div class="pg-card">
    <h2>Komponen ODM (OpenDroneMap)</h2>
    ${o.installed
      ? `<p class="pg-ok">✓ ODM <b>${esc(o.version || '?')}</b> terpasang</p><p class="muted small" data-noi18n>${esc(o.dir)}</p>${o.testOut ? `<p class="muted small">Uji terakhir: <span data-noi18n>${esc(o.testOut)}</span></p>` : ''}`
      : `<p>ODM belum terpasang. ODM adalah mesin fotogrametri sumber terbuka yang mengolah foto drone menjadi ortofoto, DSM, DTM dan awan titik.</p>`}
    ${st}
    <div class="btnrow wrap">
      ${win && !o.installed ? `<button class="btn primary" data-a="odm-install" ${busy ? 'disabled' : ''}>${esc(tr('Unduh & pasang ODM {v} ({s})', { v: K.version, s: fmtB(K.size) }))}</button>` : ''}
      ${I.state === 'downloading' ? `<button class="btn" data-a="odm-pause">Jeda unduhan</button>` : ''}
      ${win ? `<button class="btn" data-a="odm-file" ${busy ? 'disabled' : ''}>Pasang dari file installer…</button>` : ''}
      <button class="btn" data-a="odm-use" ${busy ? 'disabled' : ''}>Gunakan ODM yang sudah terpasang…</button>
      ${o.installed ? `<button class="btn" data-a="odm-test" ${busy ? 'disabled' : ''}>Uji ODM</button><button class="btn danger" data-a="odm-forget" ${busy ? 'disabled' : ''}>${o.source === 'custom' ? 'Lepas ODM' : 'Copot ODM'}</button>` : ''}
    </div>
    <div class="pg-note muted small">
      <p>Unduhan diambil langsung dari rilis resmi OpenDroneMap (GitHub) dan diperiksa SHA-256 sebelum dipasang. ODM dipasang untuk pengguna ini saja di folder terpisah dari MineGeo — pembaruan MineGeo tidak mengubahnya, dan sebaliknya. Butuh ±3.5 GB ruang disk.</p>
      <p>Pengolahan memakai CPU (GPU NVIDIA dipakai otomatis bila tersedia) dengan prioritas di bawah normal, sehingga MineGeo dan aplikasi lain tetap lancar.</p>
      <p><span>Lisensi ODM:</span> <span data-noi18n>${esc(K.license || 'AGPL-3.0')} · OpenDroneMap Contributors</span></p>
    </div>
  </div>`;
}

// ---------------- proyek baru ----------------
function newState() {
  return { name: '', photosDir: '', root: D.lastRoot || '', files: [], sum: null, gcp: null, gcpInfo: null, proc: procState({ preset: 'standar' }), scanning: '', free: null, filter: 'all', undo: [], redo: [], anchor: null, areas: [] };
}
// perkiraan kebutuhan + peringatan (ikut berubah saat foto dipilih)
function estHTML() {
  const n = NP, sum = n.sum;
  const est = sum ? OC.estimateNeeds({ n: sum.n, megapixels: sum.megapixels || 20, bytes: sum.bytes, ...n.proc }) : null;
  const warn = [];
  if (sum) warn.push(...sum.warnings);
  if (est && est.ramGB > D.ramGB * 0.85) warn.push(tr('Perkiraan kebutuhan RAM ±{a} GB mendekati / melebihi RAM komputer ({b} GB) — beban diturunkan otomatis sehingga pengolahan lebih lama. Lebih cepat bila kualitas awan titik diturunkan.', { a: nf(est.ramGB, 1), b: nf(D.ramGB, 1) }));
  if (est && n.free !== null && est.diskBytes > n.free) warn.push(tr('Ruang disk folder hasil mungkin kurang (perlu ±{a}, tersedia {b}).', { a: fmtB(est.diskBytes), b: fmtB(n.free) }));
  if (n.gcpInfo && n.gcpInfo.errors.length) warn.push(...n.gcpInfo.errors.slice(0, 5).map(e => 'GCP: ' + e));
  if (sum && n.areas.length > 1) {
    const on = new Set(n.files.filter(f => f.on).map(f => f.path)), k = n.areas.filter(a => a.names.some(p => on.has(p))).length;
    if (k > 1) warn.push(tr('Foto yang diproses berasal dari {n} lokasi terpisah. ODM tidak bisa menyambungkan foto yang tidak bertampalan — buat satu proyek untuk tiap lokasi (tombol "Hanya ini" pada lokasi yang diolah).', { n: nf(k) }));
  }
  return `${est ? `<p class="small">${esc(tr('Perkiraan kebutuhan: RAM ±{a} GB (komputer {b} GB) · disk ±{c}', { a: nf(est.ramGB, 1), b: nf(D.ramGB, 1), c: fmtB(est.diskBytes) }))}</p>` : ''}
    ${warn.length ? `<div class="pg-warn">${warn.map(w => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : ''}`;
}
const odmOk = () => !!(D.odm && D.odm.installed);
function footHTML() {
  const n = NP, k = n.files.filter(f => f.on).length, ready = n.sum && n.sum.n >= 3 && !n.scanning;
  return `<span class="muted small">${n.files.length ? esc(tr('{a} dari {b} foto diproses', { a: nf(k), b: nf(n.files.length) })) : ''}</span><span class="ds-flex"></span><button class="btn" data-a="np-cancel">Batal</button>${odmOk() ? `<button class="btn" data-a="np-align" title="${esc(tr('Berhenti sesudah penyelarasan: periksa posisi kamera dan tandai GCP dulu, lalu lanjutkan'))}" ${ready ? '' : 'disabled'}>${esc(tr('Buat & selaraskan foto dulu'))}</button>` : ''}<button class="btn primary" data-a="np-create" ${ready ? '' : 'disabled'}>${odmOk() ? 'Buat &amp; mulai proses' : 'Buat proyek'}</button>`;
}
function newView() {
  const n = NP;
  return `<div class="pg-card np-card">
    <h2>Proyek baru</h2>
    <div class="pg-form">
      <label>Nama proyek</label><input id="npName" value="${esc(n.name)}" placeholder="${esc(tr('mis. Pit_Utara_Des2026'))}" data-noi18n>
      <label>${esc(tr('Foto drone'))}</label><div class="pg-path"><span data-noi18n>${esc(n.photosDir || '—')}</span><button class="btn" data-a="np-photos">${esc(tr('Tambah folder…'))}</button><button class="btn" data-a="np-files" title="${esc(tr('Pilih foto satu per satu (Ctrl / Shift untuk banyak foto)'))}">${esc(tr('Tambah foto…'))}</button>${n.files.length ? `<button class="btn" data-a="np-clear">${esc(tr('Kosongkan'))}</button>` : ''}</div>
      <label>Folder hasil (induk)</label><div class="pg-path"><span data-noi18n>${esc(n.root || '—')}</span><button class="btn" data-a="np-root">Pilih…</button></div>
      <label></label><div class="muted small">${n.root && n.name ? `<span>Hasil disimpan di</span> <span data-noi18n>${esc(n.root.replace(/[\\/]+$/, '') + (n.root.includes('\\') ? '\\' : '/') + OC.safeName(n.name))}</span>` : ''}${n.free !== null ? ` · <span>ruang kosong</span> ${fmtB(n.free)}` : ''}</div>
    </div>
    <div id="npHere"></div>
    <h3>Pengaturan</h3>
    ${procHTML(n.proc, { cpus: D.cpus })}
    <div class="pg-form">
      <label>Titik kontrol (GCP)</label><div class="pg-path"><span data-noi18n>${esc(n.gcp || '—')}</span><button class="btn" data-a="np-gcp">Pilih gcp_list.txt…</button>${n.gcp ? '<button class="btn" data-a="np-gcp-clear">Hapus</button>' : ''}</div>
      ${n.gcpInfo ? `<label></label><div class="muted small">${esc(tr('{a} titik GCP · {b} pengamatan', { a: nf(n.gcpInfo.points), b: nf(n.gcpInfo.rows.length) }))} · <span data-noi18n>${esc(n.gcpInfo.crs ? n.gcpInfo.crs.text : '?')}</span></div>` : ''}
    </div>
    <p class="muted small">Resolusi dibatasi otomatis oleh ODM sesuai GSD foto.</p>
    <div id="npEst">${estHTML()}</div>
    ${!odmOk() ? `<div class="pg-warn"><div>⚠ <span>Komponen ODM belum terpasang — foto tetap disiapkan, proses dimulai setelah ODM dipasang.</span> <a href="#" data-a="odm">Pasang ODM</a></div></div>` : ''}
    <div class="np-foot" id="npFoot">${footHTML()}</div>
  </div>`;
}
function photoStats() {
  const n = NP;
  const s = n.sum || { n: 0, bytes: 0, gps: 0, cameras: {}, pts: [] };
  const cams = Object.entries(s.cameras).map(([k, v]) => `${esc(k)} (${v})`).join(', ');
  return `<div class="pg-stats">
      <div><b>${nf(s.n)}${s.n < n.files.length ? ' / ' + nf(n.files.length) : ''}</b><span>${esc(tr('foto diproses'))}</span></div><div><b>${fmtB(s.bytes)}</b><span>ukuran</span></div>
      <div><b>${nf(s.gps)}</b><span>dengan GPS</span></div><div><b>${s.megapixels ? nf(s.megapixels, 1) + ' MP' : '-'}</b><span>resolusi</span></div>
      <div><b>${s.alt ? nf(s.alt[0], 0) + '–' + nf(s.alt[1], 0) + ' m' : '-'}</b><span>ketinggian GPS</span></div>
      <div><b>${s.area ? nf(s.area / 10000, 2) + ' ha' : '-'}</b><span>cakupan</span></div>
      <div><b>${s.zone ? 'UTM ' + s.zone.zone + (s.zone.south ? 'S' : 'N') : '-'}</b><span>zona</span></div>
    </div>
    <div class="muted small">Kamera: <span data-noi18n>${cams}</span></div>`;
}
// ---------------- pilih foto yang diproses (sebelum proyek dibuat) — tampilannya di pgpick.js ----------------
const picker = () => PK || (PK = createPicker({ np: () => NP, stats: photoStats, pick: npPick, set: npSet }));
const shown = () => picker().shown();
function npSummarize() {
  const n = NP, L = n.files.filter(f => f.on);
  const all = OC.summarizePhotos(n.files.map(f => ({ ...f, name: f.path })), latLonToUTM);
  n.pts = all.pts; n.far = all.far || []; n.areas = OC.photoAreas(all.pts);
  n.sum = L.length ? OC.summarizePhotos(L, latLonToUTM) : null;
}
// ubah pilihan: paths → on (true / false / null = balik); satu langkah urung
function npPick(paths, on, keep) {
  const set = new Set(paths), before = NP.files.filter(f => !f.on).map(f => f.path);
  for (const f of NP.files) if (set.has(f.path)) f.on = on === null ? !f.on : on;
  if (!keep && JSON.stringify(before) !== JSON.stringify(NP.files.filter(f => !f.on).map(f => f.path))) { NP.undo.push(before); NP.redo = []; }
  npRefresh();
}
// hanya foto ini yang diproses (satu langkah urung)
function npSet(paths) {
  const set = new Set(paths), before = NP.files.filter(f => !f.on).map(f => f.path); let ch = false;
  for (const f of NP.files) { const v = set.has(f.path); if (v !== f.on) { f.on = v; ch = true; } }
  if (ch) { NP.undo.push(before); NP.redo = []; }
  npRefresh();
}
function npUndo(redo) {
  const a = redo ? NP.redo : NP.undo, b = redo ? NP.undo : NP.redo; if (!a.length) return;
  b.push(NP.files.filter(f => !f.on).map(f => f.path));
  const off = new Set(a.pop()); for (const f of NP.files) f.on = !off.has(f.path);
  npRefresh();
}
// pilihan foto berubah: hanya bagian yang terkait diperbarui (isian, posisi gulir & zum peta tetap)
function npRefresh() {
  npSummarize(); picker().update();
  const e = $('#npEst'), f = $('#npFoot'); if (e) e.innerHTML = estHTML(); if (f) f.innerHTML = footHTML();
}
function readNPInputs() {
  if (view !== 'new' || !NP) return;
  const v = (id) => { const e = $(id); return e ? e.value : undefined; };
  NP.name = v('#npName') ?? NP.name;
  for (const e of document.querySelectorAll('#detail [data-p]')) if (e.dataset.p !== 'preset' && !e.disabled) NP.proc = procChange(NP.proc, e);
}
function renderNew() {
  const d = $('#detail'), y = d.scrollTop, g = picker().scroll();
  d.innerHTML = newView(); PK.attach($('#npHere'), g); d.scrollTop = y;
}
async function pickPhotos(asFiles) {
  if (NP.scanning) return;
  readNPInputs();
  let files, dir = '';
  try {
    if (asFiles) files = await pg.pickPhotos(tr('Pilih foto drone (bisa banyak sekaligus)'));
    else { dir = await pg.pickDir(tr('Pilih folder foto drone'), NP.photosDir || undefined); if (!dir) return; files = await pg.scan(dir); }
    if (!Array.isArray(files)) throw new Error((files && files.error) || tr('Folder tidak dapat dibaca'));
  } catch (e) { toast(trS(String(e.message || e)), 'error'); return; }
  if (!files.length) { if (dir) toast(tr('Tidak ada foto JPG/TIF di folder ini'), 'warn'); return; }
  await addFiles(files);
}
// tambahkan ke daftar (folder / pilihan foto bisa digabung; foto yang sama tidak masuk dua kali)
async function addFiles(files) {
  const n = NP, have = new Set(n.files.map(f => f.path.toLowerCase()));
  const list = files.filter(f => !have.has(f.path.toLowerCase())).map(f => ({ name: f.name, size: f.size, path: f.path, exif: {}, on: true, thumb: '' }));
  if (!list.length) { toast(tr('Semua foto itu sudah ada di daftar'), 'ok'); return; }
  const dirOf = (p) => p.replace(/[\\/][^\\/]*$/, '');
  n.files.push(...list);
  const dirs = [...new Set(n.files.map(f => dirOf(f.path)))];
  n.photosDir = dirs.length > 1 ? tr('{d} + {n} folder lain', { d: dirs[0], n: dirs.length - 1 }) : dirs[0];
  if (!n.name) n.name = OC.safeName(dirs[0].split(/[\\/]/).filter(Boolean).pop());
  n.scanning = tr('Membaca daftar foto…'); renderNew();
  let done = 0;
  const work = async (f) => {
    try { const h = await pg.head(f.path, 196608); if (h && h.length) { f.exif = readExif(h); const t = isJpeg(f.name) && exifThumb(h); if (t) f.thumb = URL.createObjectURL(new Blob([t], { type: 'image/jpeg' })); } } catch { }
    done++;
    if (done % 10 === 0 || done === list.length) { n.scanning = tr('Membaca EXIF/GPS foto {a}/{b}…', { a: done, b: list.length }); if (NP === n && view === 'new') picker().render(); }
  };
  const q = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length && NP === n) await work(q.shift()); }));
  n.scanning = ''; if (NP !== n) return;
  npSummarize(); if (view === 'new') renderNew(); lazyThumbs(n);
}
// foto tanpa gambar kecil di EXIF: dibuat bertahap (satu per satu, tidak membebani)
async function lazyThumbs(n) {
  if (n.lazy) return; n.lazy = true;
  for (const f of n.files) {
    if (NP !== n) break; if (f.thumb || !isJpeg(f.name)) continue;
    try {
      const b = await photoBitmap(pg, f.path, 192), c = new OffscreenCanvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close();
      f.thumb = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
      const t = $(`#npGrid [data-np="${n.files.indexOf(f)}"] .ws-thumb`); if (t && !t.querySelector('img')) t.insertAdjacentHTML('afterbegin', `<img src="${f.thumb}" alt="">`);
    } catch { }
  }
  n.lazy = false;
}
function npDrop() { if (PK) PK.reset(); for (const f of (NP && NP.files) || []) if (f.thumb) URL.revokeObjectURL(f.thumb); }
async function pickRoot() {
  const dir = await pg.pickDir('Pilih folder induk untuk hasil pengolahan', NP.root || undefined); if (!dir) return;
  readNPInputs(); NP.root = dir;
  const d = await pg.disk(dir); NP.free = d && d.free != null ? d.free : null;
  renderNew();
}
async function pickGcp() {
  const f = await pg.pickFile('Pilih berkas GCP (gcp_list.txt format ODM)', [{ name: 'GCP ODM', extensions: ['txt'] }]); if (!f) return;
  readNPInputs();
  try { const t = await pg.readText(f); if (typeof t !== 'string') throw new Error(t && t.error || 'tidak dapat dibaca'); NP.gcp = f; NP.gcpInfo = OC.parseGcp(t, NP.files.filter(x => x.on).map(x => x.name)); }
  catch (e) { toast('GCP: ' + (e.message || e), 'error'); }
  renderNew();
}
async function createProject(align) {
  readNPInputs();
  const n = NP;
  if (!n.sum || n.sum.n < 3) { toast(tr('Pilih minimal 3 foto'), 'warn'); return; }
  if (!n.root) { toast(tr('Pilih folder hasil'), 'warn'); return; }
  const name = OC.safeName(n.name || 'proyek');
  if (n.gcpInfo && n.gcpInfo.errors.length) {
    const go = await message('Berkas GCP bermasalah', `${n.gcpInfo.errors.slice(0, 6).map(e => `<div>${esc(e)}</div>`).join('')}<p>Lanjutkan tetap memakai GCP ini?</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Lanjutkan', primary: true, value: 1 }] });
    if (!go) return;
  }
  const btn = $('#npFoot'); if (btn) for (const b of btn.querySelectorAll('button')) b.disabled = true;
  const r = await pg.create({ name, root: n.root, files: n.files.filter(f => f.on).map(f => f.path), gcp: n.gcp, opts: procOpts(n.proc), align: align === true });
  if (!r || !r.ok) { if (btn) btn.innerHTML = footHTML(); toast(r && r.error || tr('Gagal membuat proyek'), 'error'); return; }
  toast(tr('Proyek {n} dibuat — foto sedang disiapkan', { n: name }), 'ok');
  npDrop(); NP = null; sel = r.id; view = 'proj'; lastKey = '';
  await refreshAll();
}

// ---------------- buka awan titik LAS / LAZ dari luar ----------------
async function openCloud() {
  if (!D.odm || !D.odm.installed) { toast(tr('Pasang komponen ODM dulu — awan titik dibaca dengan Python + PDAL milik ODM'), 'warn'); view = 'odm'; sel = null; renderList(); renderDetail(); return; }
  const file = await pg.pickFile(tr('Pilih berkas awan titik'), [{ name: 'LAS / LAZ', extensions: ['las', 'laz'] }]); if (!file) return;
  let I; try { const h = await pg.head(file, 1 << 20); if (!h || !h.length) throw new Error((h && h.error) || tr('Berkas tidak dapat dibaca')); I = OC.lasInfo(h); } catch (e) { toast(trS(String(e.message || e)), 'error'); return; }
  const st = (() => { try { return JSON.parse(localStorage.getItem('mg-pg-cloud') || '{}') || {}; } catch { return {}; } })();
  let root = st.root || D.lastRoot || '';
  const det = I.epsg ? 'EPSG:' + I.epsg : '', known = det && CR.CATALOG.some(c => c.code === det), cur0 = det || st.crs || '';
  const opt = (v, l) => `<option value="${esc(v)}" ${v === cur0 ? 'selected' : ''}>${esc(l)}</option>`;
  const groups = [...new Set(CR.CATALOG.filter(c => !c.geographic && c.group !== 'Geografis').map(c => c.group))];
  const heavy = I.n * 220 > D.ramGB * 1e9 * 0.9;
  const body = document.createElement('div'); body.className = 'pr-dlg';
  body.innerHTML = `<p class="small" style="margin:0"><b data-noi18n>${esc(file.split(/[\\/]/).pop())}</b><br><span class="muted">${esc(tr('{n} titik · {w} × {h} m · Z {a} – {b} · format {f}', { n: nf(I.n), w: nf(I.box[3] - I.box[0]), h: nf(I.box[4] - I.box[1]), a: nf(I.box[2], 1), b: nf(I.box[5], 1), f: I.format }))}${I.rgb ? ' · ' + esc(tr('berwarna')) : ' · ' + esc(tr('tanpa warna'))}</span></p>
    <label class="pr-row"><span>${esc(tr('Nama proyek'))}</span><div><input data-k="name" value="${esc(OC.safeName(file.split(/[\\/]/).pop().replace(/\.[^.]+$/, '')))}" data-noi18n></div></label>
    <label class="pr-row"><span>${esc(tr('Folder hasil'))}</span><div style="display:flex;gap:6px"><input data-k="root" value="${esc(root)}" readonly data-noi18n><button type="button" class="btn sm" data-k="pick">${esc(tr('Pilih…'))}</button></div></label>
    <label class="pr-row"><span>${esc(tr('Sistem koordinat'))}</span><div><select data-k="crs" class="pr-crs">${opt('', tr('Lokal / tidak diketahui'))}${det && !known ? opt(det, det) : ''}${groups.map(g => `<optgroup label="${esc(g)}">${CR.CATALOG.filter(c => c.group === g).map(c => opt(c.code, trS(c.name))).join('')}</optgroup>`).join('')}</select><div class="muted small">${esc(det ? tr('Terbaca dari berkas: {c}', { c: det }) : tr('Berkas tidak menyebut sistem koordinat — pilih sesuai data Anda.'))}</div></div></label>
    <label class="pr-row"><span>${esc(tr('Penipisan'))}</span><div><select data-k="step">${[[0, 'Semua titik (tanpa penipisan)'], [0.05, '0.05 m'], [0.1, '0.1 m'], [0.2, '0.2 m'], [0.5, '0.5 m']].map(([v, l]) => `<option value="${v}" ${v === (heavy ? 0.1 : 0) ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></div></label>
    ${heavy ? `<div class="pg-warn"><div>⚠ ${esc(tr('Berkas besar untuk RAM {r} GB — disarankan ditipiskan.', { r: nf(D.ramGB) }))}</div></div>` : ''}
    <p class="muted small">${esc(tr('Berkas asli tidak diubah; MineGeo bekerja pada salinannya di folder hasil.'))}</p>`;
  const q = (k) => body.querySelector(`[data-k="${k}"]`);
  q('pick').onclick = async (e) => { e.preventDefault(); const d = await pg.pickDir(tr('Pilih folder induk untuk hasil pengolahan'), root || undefined); if (d) { root = d; q('root').value = d; } };
  for (;;) {
    const ok = await message(tr('Buka awan titik'), '', { body, buttons: [{ label: 'Batal', value: null }, { label: 'Buka', primary: true, value: 1 }] });
    if (!ok) return;
    if (!root) { toast(tr('Pilih folder hasil'), 'warn'); continue; }
    const v = { name: q('name').value.trim() || 'awan-titik', root, file, crs: q('crs').value, step: +q('step').value };
    const r = await pg.cloudCreate(v);
    if (!r || !r.ok) { toast(trS((r && r.error) || 'gagal'), 'error'); continue; }
    try { localStorage.setItem('mg-pg-cloud', JSON.stringify({ root, crs: v.crs })); } catch { }
    sel = r.id; view = 'proj'; lastKey = ''; await refreshAll(); renderDetail(); return;
  }
}

// ---------------- detail proyek ----------------
function stageList(p) {
  const pr = p.progress || {};
  const skip = new Set(OC.stagePlan(p.opts || {}).off);     // tahap yang tidak dipilih pengguna
  const doneSet = new Set(pr.done || []);
  return `<ol class="pg-stages">${OC.STAGES.filter(s => !skip.has(s.id)).map(s => {
    const st = doneSet.has(s.id) ? 'done' : pr.stage === s.id ? (p.status === 'berjalan' ? 'cur' : 'stop') : '';
    return `<li class="${st}"><i></i><span>${esc(s.label)}</span></li>`;
  }).join('')}</ol>`;
}
function outputsView(p) {
  const o = p.outputs || [];
  if (!o.length) return '';
  const crs = p.crs;
  const row = (x) => {
    let act = '';
    const cut = x.cut ? 'data-cut="1"' : '', k = x.cut ? x.kind.replace('-potong', '') : x.kind;
    if (k === 'ortho') act = `<button class="btn primary" data-a="imp-ortho" ${cut}>Masukkan ke MineGeo</button>`;
    else if (k === 'dsm' || k === 'dtm') act = `<button class="btn primary" data-a="imp-dem" data-kind="${k}" ${cut}>Masukkan sebagai DTM</button>`;
    else if (k === 'laz' || k === 'laz-odm') act = `<button class="btn primary" data-a="imp-pc" ${cut} data-src="${x.converted ? 'conv' : 'odm'}" title="${esc(tr('Awan titik sebagai titik STR di layer baru (ditipiskan per grid)'))}">${esc(tr('Masukkan ke MineGeo…'))}</button>`;
    else if (x.kind === 'report') act = `<button class="btn" data-a="open" data-path="${esc(x.path)}">Buka</button>`;
    else act = `<button class="btn" data-a="reveal" data-path="${esc(x.path)}">Tampilkan di folder</button>`;
    // hasil langkah MineGeo (CRS hasil / koreksi tinggi) dan hasil asli ODM (WGS84 UTM) dibedakan
    const tag = x.converted ? `<div class="muted small" data-noi18n>${esc(trS(x.crsName || ''))}</div>` : x.original ? `<div class="muted small">asli ODM (WGS84 UTM)</div>` : '';
    const vt = x.cut ? `<div class="small pg-cut">✂ ${esc(tr('versi potong'))}${x.area ? ' · ' + esc(x.area >= 1e4 ? nf(x.area / 1e4, 2) + ' ha' : nf(x.area) + ' m²') : x.n ? ' · ' + esc(tr('{n} titik', { n: nf(x.n) })) : ''}</div>` : '';
    return `<tr class="${x.original ? 'pg-orig' : ''}"><td>${esc(x.label)}${vt}${tag}</td><td class="muted">${fmtB(x.size)}</td><td class="pg-act">${act}</td></tr>`;
  };
  const rf = p.ref, po = p.post;
  const hl = { ortho: 'ortometrik', ellipsoid: 'ellipsoid' };
  const refLine = rf && rf.on ? `<p class="muted small">${esc(tr('Sistem tinggi hasil: {h}', { h: tr(hl[p.outHeight || rf.outHeight] || '') }))}${rf.geoidName && (p.outHeight || rf.outHeight) === 'ortho' ? ` · <span data-noi18n>${esc(rf.geoidName)}</span>` : ''}${rf.bm ? ' · ' + esc(tr('koreksi BM {a} m', { a: nf(rf.bm.a, 3) })) : ''}</p>` : (p.outHeight ? `<p class="muted small">${esc(tr('Sistem tinggi hasil: {h}', { h: tr(hl[p.outHeight] || '') }))}</p>` : '');
  const postLine = po && po.state === 'berjalan' ? `<p class="pg-busy">${esc(tr('Memproses hasil ke CRS hasil / koreksi tinggi (GDAL / PDAL ODM)…'))}</p>`
    : po && po.state === 'gagal' ? `<p class="pg-err">${esc(tr('Proyeksi ulang hasil gagal'))}: <span data-noi18n>${esc(po.msg || '')}</span></p>` : '';
  const hasDem = o.some(x => x.kind === 'dsm' || x.kind === 'dtm');
  return `<div class="pg-card"><h3 class="pg-outh"><span>Hasil</span><button class="btn sm" data-a="export" title="Salin / ubah format hasil ke folder pilihan (GeoTIFF, JPEG, KMZ, ASCII Grid, XYZ, CSV, LAS, PDF, OBJ)">Ekspor hasil…</button></h3>
    <table class="pg-out">${o.map(row).join('')}</table>
    ${hasDem ? `<div class="pg-form"><label>Jarak grid DTM</label><select id="spc"><option value="0">Otomatis (≤ 1 juta titik)</option><option value="0.5">0.5 m</option><option value="1">1 m</option><option value="2">2 m</option><option value="5">5 m</option><option value="10">10 m</option></select></div>` : ''}
    ${crs ? `<p class="muted small">Sistem koordinat hasil: <span data-noi18n>${esc(trS(crs.text || ''))}${crs.epsg && !String(crs.text || '').includes('EPSG:') ? ' (EPSG:' + crs.epsg + ')' : ''}</span></p>` : ''}
    ${refLine}${postLine}
    ${busyMsg ? `<p class="pg-busy">${esc(busyMsg)}</p>` : ''}
  </div>`;
}
// status, progres & tombol aksi proyek (panel kiri ruang kerja)
function cloudStatusHTML(p) {
  const c = p.cloud || {}, i = c.info || {}, run = p.pcRun, crs = c.crs ? trS(c.crs.name) : tr('Koordinat lokal');
  let info = '', actions = '';
  if (p.status === 'menyiapkan') info = `<p>${esc(tr('Membuka awan titik…'))} <b>${nf((run && run.pct) || 0)} %</b></p><div class="pg-bar"><i style="width:${(run && run.pct) || 0}%"></i></div>`;
  else if (p.status === 'belumsiap') { info = run && run.state === 'gagal' ? `<p class="pg-err">${esc(trS(run.msg))}</p>` : `<p>${esc(tr('Pembukaan awan titik belum selesai.'))}</p>`; actions = `<button class="btn primary" data-a="prepare">${esc(tr('Lanjutkan'))}</button>`; }
  else { info = `<p class="pg-ok">✓ ${esc(tr('Awan titik siap disunting.'))}</p>`; actions = `<button class="btn primary" data-a="cloud-edit">✂ ${esc(tr('Analisa & sunting…'))}</button>`; }
  return `<p class="muted small"><span data-noi18n>${esc(p.dir)}</span> · <a href="#" data-a="reveal" data-path="${esc(p.dir)}">buka folder</a></p>
    <p class="small">${esc(tr('{n} titik ({b}) · LAS {v}', { n: nf(i.n || 0), b: fmtB(p.bytes), v: i.version || '-' }))}${c.step ? ' · ' + esc(tr('ditipiskan {s} m', { s: nf(c.step, 2) })) : ''}<br>${esc(crs)}</p>
    <p class="muted small">${esc(tr('Sumber'))}: <span data-noi18n>${esc(c.src || '')}</span></p>
    ${info}
    <div class="btnrow wrap">${actions}<span class="ds-flex"></span>${p.status !== 'menyiapkan' ? '<button class="btn danger" data-a="remove">Hapus…</button>' : ''}</div>`;
}
// tindakan otomatis penjalan ODM karena RAM (diulang dengan thread lebih sedikit, cara hemat RAM, …)
const stageName = (x) => String(x).replace(/(tahap )([a-z_]+)(?= (?:—|walau))/, (m, a, id) => { const s = OC.STAGES.find(q => q.id === id); return s ? a + tr(s.label) : m; });
const notesHTML = (pr) => pr.notes && pr.notes.length ? `<div class="pg-warn">${pr.notes.slice(-3).map(x => `<div>⚠ ${esc(trS(stageName(x)))}</div>`).join('')}</div>` : '';
function statusHTML(p) {
  if (p.kind === 'awan') return cloudStatusHTML(p);
  const pr = p.progress || {};
  const run = p.status === 'berjalan', prep = p.status === 'menyiapkan';
  const elapsed = run && p.startedAt ? Date.now() - Date.parse(p.startedAt) : null;
  let actions = '', info = '';
  if (prep && p.prep) { info = `<p>Menyiapkan foto… <b>${nf(p.prep.done)}/${nf(p.prep.total)}</b></p><div class="pg-bar"><i style="width:${Math.round(p.prep.done / Math.max(1, p.prep.total) * 100)}%"></i></div>`; actions = `<button class="btn" data-a="cancel">Batalkan</button>`; }
  else if (p.status === 'belumsiap') { info = p.prep && p.prep.error ? `<p class="pg-err">${esc(p.prep.error)}</p>` : `<p>Penyiapan foto belum selesai.</p>`; actions = `<button class="btn primary" data-a="prepare">Lanjutkan penyiapan foto</button>`; }
  else if (p.status === 'siap') { actions = `<button class="btn primary" data-a="start">Mulai proses</button><button class="btn" data-a="align" title="${esc(tr('Berhenti sesudah penyelarasan: periksa posisi kamera dan tandai GCP dulu, lalu lanjutkan'))}">${esc(tr('Selaraskan foto dulu'))}</button><button class="btn" data-a="proc">${esc(tr('Atur proses…'))}</button>`; info = `<p class="muted small">Sebelum mulai: periksa foto di panel Foto (nonaktifkan foto buram) dan tandai GCP di tab Referensi bila ada.</p>`; if (p.startError) info += `<p class="pg-err">${esc(p.startError)}</p>`; }
  else if (run) {
    info = `<p><b>${esc(pr.stageLabel || 'Memulai ODM…')}</b> · ${nf(pr.pct || 0, 1)} %${elapsed !== null ? ` · <span class="muted">${esc(dur(elapsed))}</span>` : ''}</p><div class="pg-bar"><i style="width:${pr.pct || 0}%"></i></div>
      ${p.ram ? `<p class="small pg-ram">${esc(tr('RAM terpakai {a} dari {b} GB', { a: nf((p.ram.total - p.ram.avail) / 2 ** 30, 1), b: nf(p.ram.total / 2 ** 30, 1) }))}${p.ram.threads ? ' · ' + esc(tr('{t} thread', { t: p.ram.threads })) : ''}</p><div class="pg-bar sm"><i style="width:${Math.round((1 - p.ram.avail / p.ram.total) * 100)}%"></i></div>` : ''}
      ${notesHTML(pr)}
      <p class="muted small">ODM berjalan sebagai proses terpisah dengan prioritas rendah. Jendela ini atau MineGeo boleh ditutup — pengolahan tetap berjalan dan bisa dipantau lagi saat dibuka.</p>`;
    actions = `<button class="btn danger" data-a="cancel">Hentikan</button>`;
  } else if (['gagal', 'terputus', 'dibatalkan'].includes(p.status)) {
    const why = p.status === 'terputus' ? tr('Proses ODM berhenti tanpa laporan (komputer dimatikan / proses dihentikan paksa).') : p.status === 'dibatalkan' ? tr('Pengolahan dihentikan.') : tr('ODM berhenti dengan galat.');
    // bila sebabnya RAM, kalimat umum ODM ("Check that the images have enough overlap") menyesatkan → tidak ditampilkan (tetap ada di Konsol)
    const errs = (pr.errors || []).filter(x => !(/enough overlap/i.test(x) && (p.hints || []).includes(OC.MEM_HINT)));
    info = `<p class="${p.status === 'gagal' ? 'pg-err' : ''}">${esc(why)}${pr.stageLabel ? ` <span class="muted">— ${esc(tr('tahap'))}: ${esc(pr.stageLabel)}</span>` : ''}</p>
      ${p.hints && p.hints.length ? `<div class="pg-warn">${p.hints.map(h => `<div>💡 ${esc(h)}</div>`).join('')}</div>` : ''}
      ${p.status !== 'gagal' ? '' : notesHTML(pr)}
      ${errs.length && p.status === 'gagal' ? `<pre class="pg-errlog" data-noi18n>${esc(errs.slice(-6).join('\n'))}</pre>` : ''}`;
    actions = `<button class="btn primary" data-a="start">Lanjutkan dari tahap terakhir</button><button class="btn" data-a="proc">${esc(tr('Atur proses…'))}</button><button class="btn" data-a="fresh">Ulang dari awal</button>`;
  } else if (p.status === 'selesai') {
    info = `<p class="pg-ok">✓ ${esc(p.progress && p.progress.images ? tr('Selesai — {n} foto terpakai.', { n: nf(p.progress.images) }) : tr('Selesai.'))}</p>${p.warn ? `<div class="pg-warn"><div>⚠ ${esc(tr(p.warn))}</div></div>` : ''}`;
    if (p.alignOnly) {
      info = `<p class="pg-ok">✓ ${esc(tr('Penyelarasan foto selesai.'))}</p><p class="muted small">${esc(tr('Periksa posisi kamera di tab Model. Bila memakai GCP: tandai titiknya di foto, ketik koordinat hasil ukur di tab Referensi, lalu klik Optimalkan dengan GCP. Setelah galatnya sesuai, lanjutkan pengolahan.'))}</p>`;
      actions = `${p.dirty ? '' : `<button class="btn primary" data-a="start">${esc(tr('Lanjutkan pengolahan'))}</button>`}`;
    }
    actions += `<button class="btn" data-a="proc">${esc(tr('Atur proses…'))}</button><button class="btn" data-a="fresh">Proses ulang</button>`;
  } else if (p.status === 'hilang') info = `<p class="pg-err">Folder proyek tidak ditemukan (dipindah / dihapus / drive tidak terhubung).</p>`;
  const o = p.opts || {};
  return `<p class="muted small"><span data-noi18n>${esc(p.dir)}</span> · <a href="#" data-a="reveal" data-path="${esc(p.dir)}">buka folder</a></p>
    <p class="small">${esc([tr('{n} foto ({b})', { n: nf(p.photos || 0), b: fmtB(p.bytes) }), tr('preset {p}', { p: tr((OC.PRESETS[o.preset] || {}).label || o.preset || '-') }), tr(o.threads ? 'maks. {t} thread' : 'thread otomatis', { t: o.threads })].join(' · '))}${p.gcp ? ' · GCP' : ''}<br><span class="muted">${esc(procText(o))}</span></p>
    ${info}
    <div class="btnrow wrap">${actions}<span class="ds-flex"></span>${!run && !prep ? '<button class="btn danger" data-a="remove">Hapus…</button>' : ''}</div>`;
}
function stagesHTML(p) { return stageList(p); }
function setWsMode(on) { const a = document.getElementById('pgApp'); a.classList.toggle('wsmode', on); if (!on) a.classList.remove('wslist'); }
function closeWs() { if (WS) { WS.close(); WS = null; } setWsMode(false); }
function renderProj(force) {
  const p = cur(); if (!p) { view = 'empty'; return renderDetail(); }
  if (!WS || WS.id !== p.id) {
    closeWs(); setWsMode(true);
    WS = createWorkspace($('#detail'), { pg, api, statusHTML, outputsHTML: outputsView, stagesHTML, badge: BADGE });
    lastKey = JSON.stringify([p, busyMsg]);
    WS.open(p.id, p);
    return;
  }
  const key = JSON.stringify([p, busyMsg, Math.floor(Date.now() / 5000)]);
  if (!force && key === lastKey) return;
  lastKey = key;
  WS.update(p, force);
}
function renderDetail() {
  const el = $('#detail');
  if (view !== 'proj') closeWs();
  if (view === 'odm') el.innerHTML = odmView();
  else if (view === 'new') renderNew();
  else if (view === 'proj') renderProj(true);
  else el.innerHTML = `<div class="pg-card pg-welcome"><h2>Pengolah Foto Udara</h2>
    <p>Ubah foto drone (JPG dengan GPS) menjadi <b>ortofoto</b>, <b>DSM</b> dan <b>DTM</b> memakai OpenDroneMap, lalu masukkan hasilnya ke jendela utama MineGeo sebagai citra dan DTM.</p>
    <ol><li>Pasang komponen ODM (sekali saja).</li><li>Buat proyek baru: pilih folder foto & folder hasil.</li><li>Periksa posisi & kualitas foto, tandai GCP (opsional) di ruang kerja proyek.</li><li>Pantau hasil yang muncul selama proses: posisi kamera, titik ikat, awan titik, ortofoto, DSM/DTM.</li><li>Klik <b>Masukkan ke MineGeo</b>.</li></ol>
    <div class="btnrow"><button class="btn primary" data-a="new">+ Proyek baru</button><button class="btn" data-a="cloud">Buka awan titik…</button><button class="btn" data-a="odm">Komponen ODM</button></div>
    <p class="muted small">Sudah punya awan titik LAS / LAZ dari pemindai laser atau perangkat lunak lain? Klik <b>Buka awan titik…</b> untuk memisahkan tanah, alat, vegetasi dan noise secara otomatis, lalu membuat DSM/DTM.</p></div>`;
}

// ---------------- atur proses proyek yang sudah ada (ala menu Workflow Agisoft) ----------------
const FROM = [['', 'Otomatis — hanya yang belum selesai / berubah'], ['opensfm', 'Penyelarasan foto'], ['openmvs', 'Awan titik rapat'], ['odm_meshing', 'Mesh & tekstur'], ['odm_dem', 'DSM / DTM'], ['odm_orthophoto', 'Ortofoto']];
async function openProc(p) {
  if (['berjalan', 'menyiapkan'].includes(p.status)) { toast(tr('Tunggu pengolahan selesai'), 'warn'); return; }
  let v = procState(p.opts || {}), from = '';
  const body = document.createElement('div'); body.className = 'pr-dlg pg-procdlg';
  const draw = () => {
    body.innerHTML = procHTML(v, { cpus: D.cpus }) + `<div class="pg-form"><label>${esc(tr('Ulangi mulai dari'))}</label><select data-from ${p.runs && !p.dirty ? '' : 'disabled'}>${FROM.map(([k, l]) => `<option value="${k}" ${k === from ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></div>`
      + (p.dirty ? `<div class="pg-warn"><div>⚠ ${esc(tr('Foto / GCP diubah sesudah diproses — perubahan dipakai saat diproses ulang dari awal.'))}</div></div>` : '')
      + (p.pc && p.pc.applied && p.pc.applied.sig ? `<div class="pg-warn"><div>⚠ ${esc(tr('Awan titik proyek ini sudah disunting. Bila kualitas penyelarasan / awan titik diubah, ODM membuat awan titik baru dan suntingan perlu diterapkan lagi.'))}</div></div>` : '');
  };
  draw();
  body.addEventListener('change', (e) => { if (e.target.dataset.from !== undefined) { from = e.target.value; return; } if (e.target.dataset.p) { v = procChange(v, e.target); draw(); } });
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-pq]'); if (b) { e.preventDefault(); v = procChange(v, b); draw(); } });
  const go = await message(tr('Atur proses — {n}', { n: p.name }), '', { body, wide: true, buttons: [{ label: 'Batal', value: null }, { label: 'Simpan', value: 'save' }, { label: 'Simpan & proses', primary: true, value: 'run' }] });
  if (!go) return;
  const r = await pg.setOpts(p.id, procOpts(v));
  if (!r || r.ok === false) { toast(trS((r && r.error) || 'gagal'), 'error'); return; }
  if (go === 'run') { const q = await pg.start(p.id, from ? { from, manual: true } : {}); if (q && q.ok === false) toast(trS(q.error), 'error'); }
  else toast(tr('Pilihan proses disimpan'), 'ok');
  await refreshAll();
}

// ---------------- optimalkan kamera dengan GCP (seperti Optimize Cameras Metashape) ----------------
async function optimize(p, R) {
  if (!p || !p.canOpt) return;
  if (WS) await WS.flushGcp();
  const g = WS && WS.gcp(), c = OC.gcpCheck(g || {}), hasOut = !p.alignOnly && (p.outputs || []).length > 0;
  const body = document.createElement('div'); body.className = 'pr-dlg';
  body.innerHTML = `<p style="margin-top:0">${esc(tr('Posisi kamera dihitung ulang memakai GCP dan pengaturan terbaru. Fitur dan pasangan foto dari penyelarasan sebelumnya dipakai lagi, jadi jauh lebih cepat daripada memproses ulang dari awal.'))}</p>
    <p>${esc(c.used ? tr('{n} GCP dengan ≥ 3 foto dipakai.', { n: nf(c.used) }) : tr('Belum ada GCP yang siap dipakai — kamera hanya disesuaikan ke GPS foto.'))}</p>
    ${c.warn.length ? `<div class="pg-warn">${c.warn.slice(0, 8).map(w => `<div>⚠ ${esc(tr(w))}</div>`).join('')}</div>` : ''}
    ${hasOut ? `<p>${esc(tr('Awan titik, DSM / DTM dan ortofoto yang ada dibuat dari posisi kamera lama, jadi dihapus dan dibuat lagi.'))}</p>` : ''}
    ${p.pc && p.pc.applied && p.pc.applied.sig ? `<div class="pg-warn"><div>⚠ ${esc(tr('Awan titik proyek ini sudah disunting. Awan titik akan dibuat baru dan suntingan perlu diterapkan lagi.'))}</div></div>` : ''}`;
  const go = await message(tr('Optimalkan dengan GCP'), '', { body, wide: true, buttons: [{ label: 'Batal', value: null }, { label: 'Kamera saja, periksa galat dulu', value: 'cam', primary: !hasOut }, { label: 'Optimalkan & lanjutkan semua', value: 'all', primary: hasOut }] });
  if (go) return R(pg.start(p.id, { optimal: true, align: go === 'cam' }));
}

// ---------------- impor ke jendela utama ----------------
let reqN = 0;
async function importOrtho(p, cut) {
  const o = OC.pickOutput(p.outputs || [], 'ortho', { cut }); if (!o) return;
  const r = await pg.toMain({ kind: 'ortho', reqId: ++reqN, path: o.path, name: o.path.split(/[\\/]/).pop(), label: `Ortofoto ${p.name}${cut ? ' (' + tr('potong') + ')' : ''}`, size: o.size, crs: p.crs || null });
  if (!r || !r.ok) toast(r && r.error || tr('Jendela utama tidak tersedia'), 'error');
  else toast(tr('Dikirim ke jendela utama MineGeo — lanjutkan di sana'), 'ok');
}
async function importDem(p, kind, cut) {
  const o = OC.pickOutput(p.outputs || [], kind, { cut }); if (!o) return;
  if (busyMsg) return;
  const spacing = +($('#spc') ? $('#spc').value : 0);
  const set = (m) => { busyMsg = m; renderProj(true); };
  try {
    set(tr('Menyiapkan {k}…', { k: kind.toUpperCase() }));
    const r = await demToTinFile(o.path, api, { spacing, maxPts: 1.5e6 }, set);
    set(tr('Mengirim {n} titik ke jendela utama…', { n: nf(r.n) }));
    const res = await pg.toMain({ kind: 'dtm', reqId: ++reqN, name: `${kind.toUpperCase()} ${p.name}${cut ? ' (' + tr('potong') + ')' : ''}`, xyz: r.xyz, tris: r.tris, crs: r.crs || p.crs || null, spacing: r.spacing });
    if (!res || !res.ok) throw new Error(res && res.error || tr('Jendela utama tidak tersedia'));
    toast(tr('{k} dikirim: {n} titik, grid {s} m', { k: kind.toUpperCase(), n: nf(r.n), s: nf(r.spacing, 2) }), 'ok');
  } catch (e) { toast(tr('Gagal membaca DEM') + ': ' + (e.message || e), 'error'); }
  busyMsg = ''; renderProj(true);
}

// awan titik LAZ → ditipiskan (Python ODM) → layer titik STR di jendela utama
async function importPoints(p, src, cut) {
  if (busyMsg) return;
  let st = {}; try { st = JSON.parse(localStorage.getItem('mg-pg-pcimp') || '{}') || {}; } catch { }
  const o = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(tr(l))}</option>`;
  const body = document.createElement('div'); body.className = 'pr-dlg';
  body.innerHTML = `<label class="pr-row"><span>${esc(tr('Nama layer'))}</span><div><input data-k="name" value="${esc(tr('Awan titik {p}', { p: p.name }) + (cut ? ' (' + tr('potong') + ')' : ''))}" style="width:240px" data-noi18n></div></label>
    <label class="pr-row"><span>${esc(tr('Jarak titik (grid)'))}</span><div><select data-k="step">${[[0, 'Semua titik (tanpa penipisan)'], [0.25, '0.25 m'], [0.5, '0.5 m'], [1, '1 m'], [2, '2 m'], [5, '5 m'], [10, '10 m']].map(([v, l]) => o(v, l, st.step ?? 1)).join('')}</select></div></label>
    <label class="pr-row"><span>${esc(tr('Titik per sel'))}</span><div><select data-k="agg">${[['min', 'Titik terendah per sel'], ['max', 'Titik tertinggi per sel'], ['mean', 'Rata-rata per sel'], ['center', 'Terdekat ke pusat sel']].map(([v, l]) => o(v, l, st.agg || 'min')).join('')}</select></div></label>
    <label class="pr-row"><span>${esc(tr('Kelas titik'))}</span><div><select data-k="cls">${[['all', 'Semua kelas'], ['ground', 'Tanah saja (kelas 2)'], ['nonground', 'Selain tanah']].map(([v, l]) => o(v, l, st.cls || 'all')).join('')}</select></div></label>
    <label class="pr-ck"><input type="checkbox" data-k="byClass" ${st.byClass === false ? '' : 'checked'}> ${esc(tr('Nomor string = kelas LAS (2 = tanah, 1 = belum diklasifikasi)'))}</label>
    <p class="muted small">${esc(tr('Maksimal 3 juta titik. Untuk area luas pakai grid 0.5 – 1 m; titik terendah per sel paling cocok untuk permukaan tanah.'))}</p>`;
  const ok = await message(tr('Masukkan awan titik ke MineGeo'), '', { body, buttons: [{ label: 'Batal', value: null }, { label: 'Masukkan', primary: true, value: 1 }] });
  if (!ok) return;
  const q = (k) => body.querySelector(`[data-k="${k}"]`);
  const v = { step: +q('step').value, agg: q('agg').value, cls: q('cls').value, byClass: q('byClass').checked };
  try { localStorage.setItem('mg-pg-pcimp', JSON.stringify(v)); } catch { }
  busyMsg = tr('Menipiskan awan titik…'); renderProj(true);
  try {
    const r = await pg.pcImport(p.id, { ...v, src, cut: !!cut, name: q('name').value.trim() || tr('Awan titik {p}', { p: p.name }), reqId: ++reqN, crs: p.crs || null });
    if (r && r.tooMany) toast(r.error, 'warn');
    else if (!r || r.ok === false) throw new Error(r && r.error || 'gagal');
    else toast(tr('{n} dari {t} titik dikirim ke jendela utama MineGeo', { n: nf(r.n), t: nf(r.total) }), 'ok');
  } catch (e) { toast(tr('Gagal memasukkan awan titik') + ': ' + (e.message || e), 'error'); }
  busyMsg = ''; renderProj(true);
}

// ---------------- aksi ----------------
async function act(a, el) {
  const p = cur();
  const R = async (pr) => { const r = await pr; if (r && r.ok === false && r.error) toast(r.error, 'error'); await refreshAll(); return r; };
  switch (a) {
    case 'sel': sel = el.dataset.id; view = 'proj'; lastKey = ''; renderList(); renderProj(true); return;
    case 'new': npDrop(); NP = newState(); view = 'new'; sel = null; renderList(); renderDetail(); $('#detail').scrollTop = 0; if (NP.root) { const n = NP, d = await pg.disk(n.root); n.free = d && d.free != null ? d.free : null; if (NP === n && view === 'new') { readNPInputs(); renderNew(); } } return;
    case 'odm': view = 'odm'; sel = null; renderList(); renderDetail(); return;
    case 'cloud': return openCloud();
    case 'cloud-edit': if (WS && WS.editCloud) WS.editCloud(); return;
    case 'add-existing': { const r = await R(pg.addExisting()); if (r && r.id) { sel = r.id; view = 'proj'; renderDetail(); } return; }
    case 'np-photos': return pickPhotos(false);
    case 'np-files': return pickPhotos(true);
    case 'np-clear': readNPInputs(); npDrop(); Object.assign(NP, { files: [], sum: null, pts: [], far: [], areas: [], photosDir: '', undo: [], redo: [], filter: 'all' }); return renderNew();
    case 'np-all': return npPick(shown().map(f => f.path), true);
    case 'np-none': return npPick(shown().map(f => f.path), false);
    case 'np-inv': return npPick(shown().map(f => f.path), null);
    case 'np-far': return npPick(NP.far, false);
    case 'np-undo': return npUndo(false);
    case 'np-redo': return npUndo(true);
    case 'proc': if (p) return openProc(p); return;
    case 'np-root': return pickRoot();
    case 'np-gcp': return pickGcp();
    case 'np-gcp-clear': readNPInputs(); NP.gcp = null; NP.gcpInfo = null; return renderNew();
    case 'np-cancel': npDrop(); NP = null; view = 'empty'; return renderDetail();
    case 'np-create': return createProject();
    case 'np-align': return createProject(true);
    case 'odm-install': return R(pg.odmInstall());
    case 'odm-pause': return R(pg.odmPause());
    case 'odm-file': {
      let r = await pg.odmFromFile();
      if (r && r.needConfirm) {
        const go = await message('Installer ODM', `<p>${esc(tr('Installer ini bukan versi teruji ODM {v} (SHA-256 berbeda).', { v: OC.ODM_PKG.version }))}</p><p class="muted small" data-noi18n>${esc(r.sha256)}</p><p>Pasang tetap?</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Pasang', primary: true, value: 1 }] });
        if (!go) return; r = await pg.odmFromFile(r.file, true);
      }
      if (r && r.ok === false && r.error) toast(r.error, 'error');
      return refreshAll();
    }
    case 'odm-use': return R(pg.odmUse());
    case 'odm-test': return R(pg.odmTest());
    case 'odm-forget': {
      const go = await message('Komponen ODM', D.odm.source === 'custom' ? '<p>Lepas ODM dari MineGeo? Folder ODM tidak dihapus.</p>' : '<p>Copot ODM dari komputer ini? Proyek & hasil tidak dihapus.</p>', { buttons: [{ label: 'Batal', value: null }, { label: 'Ya', primary: true, value: 1 }] });
      if (go) return R(pg.odmForget(D.odm.source !== 'custom'));
      return;
    }
    case 'start': if (p) { if (WS) await WS.flushGcp(); return R(pg.start(p.id, p.alignOnly ? { align: false } : {})); } return;
    case 'align': if (p) { if (WS) await WS.flushGcp(); return R(pg.start(p.id, { align: true })); } return;
    case 'optimal': return optimize(p, R);
    case 'fresh': {
      if (!p) return;
      const go = await message('Ulang dari awal', '<p>Semua hasil proyek ini dihapus dan ODM memproses ulang dari tahap pertama. Lanjutkan?</p>', { buttons: [{ label: 'Batal', value: null }, { label: 'Ulang dari awal', primary: true, value: 1 }] });
      if (go) return R(pg.start(p.id, { fresh: true }));
      return;
    }
    case 'cancel': {
      if (!p) return;
      const go = await message('Hentikan pengolahan', '<p>Hentikan ODM untuk proyek ini? Pengolahan bisa dilanjutkan nanti dari tahap terakhir.</p>', { buttons: [{ label: 'Batal', value: null }, { label: 'Hentikan', primary: true, value: 1 }] });
      if (go) return R(pg.cancel(p.id));
      return;
    }
    case 'prepare': if (p) return R(pg.prepare(p.id)); return;
    case 'remove': {
      if (!p) return;
      const go = await message('Hapus proyek', `<p>${esc(tr('Hapus proyek {n} dari daftar?', { n: p.name }))}</p><p class="muted small">"Hapus beserta berkas" menghapus folder proyek (foto salinan & semua hasil). Foto asli di folder sumber tidak disentuh.</p>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Hapus beserta berkas', value: 'files' }, { label: 'Hapus dari daftar', primary: true, value: 'list' }] });
      if (!go) return;
      await R(pg.remove(p.id, go === 'files')); sel = null; view = 'empty'; renderDetail(); return;
    }
    case 'log': if (p) { const f = await pg.logPath(p.id); if (f) pg.openPath(f); else toast(tr('Log belum ada'), 'warn'); } return;
    case 'open': return pg.openPath(el.dataset.path);
    case 'reveal': return pg.openPath(el.dataset.path, true);
    case 'export': if (p) { if (['berjalan', 'menyiapkan'].includes(p.status)) { toast(tr('Tunggu pengolahan selesai'), 'warn'); return; } await openExportDialog({ pg, p }); } return;
    case 'imp-ortho': if (p) return importOrtho(p, !!el.dataset.cut); return;
    case 'imp-dem': if (p) return importDem(p, el.dataset.kind, !!el.dataset.cut); return;
    case 'imp-pc': if (p) return importPoints(p, el.dataset.src, !!el.dataset.cut); return;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  e.preventDefault();
  Promise.resolve(act(b.dataset.a, b)).catch(err => toast(String(err && err.message || err), 'error'));
});
document.addEventListener('change', (e) => {
  if (view !== 'new' || !NP || !e.target.closest('#detail')) return;
  if (e.target.id === 'npFilter') { NP.filter = e.target.value; npRefresh(); return; }
  if (e.target.dataset.p) { const old = NP.proc; readNPInputs(); NP.proc = procChange(e.target.dataset.p === 'preset' ? old : NP.proc, e.target); renderNew(); }
});
// pilih foto di daftar (Shift = rentang); peta: pgpick.js
document.addEventListener('click', (e) => {
  if (view !== 'new' || !NP) return;
  const b = e.target.closest('#detail [data-pq]'); if (b) { e.preventDefault(); readNPInputs(); NP.proc = procChange(NP.proc, b); renderNew(); return; }
  const t = e.target.closest('[data-np]'); if (!t || NP.scanning) return;
  const f = NP.files[+t.dataset.np], L = shown();
  if (e.shiftKey && NP.anchor && L.includes(NP.anchor)) { const a = L.indexOf(NP.anchor), z = L.indexOf(f); npPick(L.slice(Math.min(a, z), Math.max(a, z) + 1).map(x => x.path), NP.anchor.on); }
  else { NP.anchor = f; npPick([f.path], null); }
});
document.addEventListener('keydown', (e) => {
  if (view !== 'new' || !NP || !(e.ctrlKey || e.metaKey) || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
  const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); npUndo(k === 'y' || e.shiftKey); }
});
window.addEventListener('resize', () => { if (view === 'new') picker().draw(); });

// ---------------- data dari proses utama ----------------
function onState(s) {
  if (!s) return;
  D.odm = s.odm; D.projects = (s.projects || []).map(p => ({ ...p, crs: p.crs || (p.outputs && p.outputs.crs) }));
  renderList(); renderFoot();
  if (view === 'odm') renderDetail();
  else if (view === 'proj') renderProj(false);
}
async function refreshAll() {
  const s = await pg.get();
  if (s && !s.error) { D = { ...D, ...s }; onState(s); }
}

async function boot() {
  if (!pg) { document.body.innerHTML = '<p style="padding:20px">Pengolah foto udara hanya di aplikasi desktop.</p>'; return; }
  pg.setLang(getLang());
  pg.onState(onState);
  pg.onImportResult((r) => toast(r && r.text ? r.text : '', r && r.ok ? 'ok' : 'error'));
  await refreshAll();
  const run = D.projects.find(p => p.status === 'berjalan' || p.status === 'menyiapkan');
  if (!D.odm || !D.odm.installed) view = 'odm';
  else if (run) { sel = run.id; view = 'proj'; }
  renderList(); renderDetail();
  window.__pg = { act, addFiles, npPick, np: () => NP, state: () => D, view: () => view, sel: async (id) => { if (!(D.projects || []).some(p => p.id === id)) await refreshAll(); sel = id; view = 'proj'; renderProj(true); }, get ws() { return WS; } };   // untuk uji otomatis
}
installErrorToast();
startAutoTranslate(document.body);
window.addEventListener('storage', (e) => { if (e.key === 'mg-lang') { setLang(e.newValue || 'id'); trDom(document.body); if (pg) pg.setLang(e.newValue || 'id'); lastKey = ''; renderList(); renderDetail(); } });
boot();
