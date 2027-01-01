// MineGeo - SOLID TAMBANG BAWAH TANAH: dialog terowongan dari centerline, solid dari hasil ukur total station, penampang, point cloud scanner,
// gabung bukaan, desain vs aktual (overbreak / underbreak), dan kemajuan per periode. Hitungannya di ug.js, ugcloud.js, pcread.js, dan boolean.js.
import { S, emit, getDTM, checkpoint, selItems, addLayer } from './state.js';
import * as UG from './ug.js';
import * as UC from './ugcloud.js';
import * as BO from './boolean.js';
import { readCloud, CLOUD_EXT } from './pcread.js';
import { addSolid, validHTML, solidOpts, pickedSolidIds, nextColor, solids } from './solidui.js';
import { toast, esc, form, message, fmt } from './ui.js';
import { NUM, PLAIN, dateLoc, trS, trHtml, t } from './i18n.js';

const api = typeof window !== 'undefined' ? window.mg || null : null;
const f1 = (x) => fmt(x, 1), f2 = (x) => fmt(x, 2), nInt = (x) => Math.round(x).toLocaleString(NUM, PLAIN);
const mem = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem('mg-ug-' + k) || '{}') }; } catch { return d; } };
const keep = (k, o) => { try { localStorage.setItem('mg-ug-' + k, JSON.stringify(o)); } catch { } };
const why = (e) => t(e.message, { ...(e.v || {}), h: e.h });
const help = (s) => ({ key: '_h' + s.length, type: 'html', html: `<p class="muted">${s}</p>` });
const report = (title, rows) => { S.report.unshift({ title, rows, time: new Date().toLocaleString(dateLoc()) }); emit('report'); };
const DENS = { key: 'density', label: 'Densitas batuan (t/m³)', type: 'number', step: 'any', min: 0, hint: 'Untuk tonase. Batuan ±2.6–2.8 • bijih bisa lebih berat.' };

// jendela kemajuan dengan tombol Batal; hitungan memberi jeda supaya aplikasi tetap menanggapi
class Cancelled extends Error { }
async function work(title, fn) {
  const el = document.createElement('div'); el.className = 'modal-back ug-work'; el.style.zIndex = '99990';
  el.innerHTML = `<div class="modal"><div class="modal-head"><span>${esc(trS(title))}</span></div><div class="modal-body"><div class="ug-step"></div><div class="ug-bar"><i></i></div></div><div class="modal-foot"><button class="btn">${esc(trS('Batal'))}</button></div></div>`;
  document.body.appendChild(el); const bar = el.querySelector('i'), st = el.querySelector('.ug-step'); let stop = false, last = performance.now(); el.querySelector('button').onclick = () => { stop = true; st.textContent = trS('Membatalkan…'); };
  const nap = () => new Promise(r => setTimeout(r, 0)), tick = async (f, label) => { if (stop) throw new Cancelled('batal'); if (label) st.textContent = trS(label); const now = performance.now(); if (!label && now - last < 60) return; if (f != null) bar.style.width = `${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%`; await nap(); last = performance.now(); if (stop) throw new Cancelled('batal'); };
  try { await tick(0, title); return await fn(tick); }
  catch (e) { if (e instanceof Cancelled) toast('Dibatalkan, tidak ada yang berubah', 'warn'); else { console.warn(e); toast(why(e), 'error'); } return null; }
  finally { el.remove(); }
}

// ---------- data terpilih ----------
const isPts = (it) => it.type === 'points' || it.pts.length === 1;
const lineLabel = (x) => `${x.layer.name} • ${trS('string')} ${x.item.sn} (${x.item.pts.length} ${trS('titik')}, ${f1(UG.pathLength(x.item.pts))} m)`;
const selLines = () => selItems().filter(x => !isPts(x.item) && x.item.pts.length >= 2);
const openLines = () => selLines().filter(x => !x.item.closed);
const ring = (it) => it.pts.slice(0, it.pts.length > 3 && it.pts[0].slice(0, 3).join() === it.pts[it.pts.length - 1].slice(0, 3).join() ? -1 : undefined).map(p => p.slice(0, 3));
const axisOpts = (none) => [{ value: 'auto', label: 'Otomatis (garis tengah dicari sendiri)' }, ...openLines().map(x => ({ value: String(x.item.id), label: lineLabel(x) })), ...(none ? [{ value: 'none', label: 'Tanpa centerline (hanya volume total)' }] : [])];
const lineById = (id) => openLines().find(x => String(x.item.id) === String(id))?.item.pts.map(p => p.slice(0, 3)) || null;

// simpan solid baru dan tampilkan ringkasannya
function commit(list) {
  checkpoint(); const made = list.map((m, k) => { const r = addSolid(m.name, m.so, m.color || nextColor(k), { density: +m.density > 0 ? +m.density : null, ...(m.path ? { axis: m.path.map(p => p.map(v => +v.toFixed(4))) } : {}) }); return { ...m, ...r }; });
  S.dirty = true; emit('changed'); return made;
}
const row = (a, b) => `<tr><td>${esc(trS(a))}</td><td>${b}</td></tr>`;
async function done(title, made, rows, notes = []) {
  const m = made[0], dens = +m.density || 0; report(title, [[m.d.name, `${f2(m.st.volume)} m³${dens ? ` / ${f2(m.st.volume * dens)} t` : ''}`], ...rows.filter(r => !/</.test(r[1])).slice(0, 4).map(r => [trS(r[0]), r[1]])]);
  const html = made.map(x => `<h4>${esc(x.d.name)}</h4><table class="rep">${row('Volume', `<b>${f2(x.st.volume)} m³</b>`)}${dens ? row('Tonase', `<b>${f2(x.st.volume * dens)} t</b>`) : ''}${(x.rows || (x === m ? rows : [])).map(r => row(r[0], r[1])).join('')}${row('Pemeriksaan', validHTML(x.st))}</table>`).join('') + (notes.length ? `<div class="ug-note">${notes.map(n => `<p>⚠ ${n}</p>`).join('')}</div>` : '');
  await message(title, html, { wide: true }); return made.map(x => x.d);
}

// ================= 1. TEROWONGAN DARI CENTERLINE =================
export async function driveDialog() {
  const open = openLines(), closed = selLines().filter(x => x.item.closed); if (!open.length) { toast('Pilih dulu garis centerline di peta (garis terbuka, boleh beberapa)', 'warn'); return null; }
  const o = mem('drive', { kind: 'arch', w: 5, h: 5, rise: 1.5, plane: 'auto', r: 0, density: 2.7, join: true });
  const V = await form('Terowongan dari centerline', [
    help(`${t('{n} garis terpilih sebagai centerline.', { n: open.length })} ${esc(trS('Penampang didorong sepanjang garis, mengikuti belokan dan kemiringannya: drift, ramp, crosscut, raise, atau shaft. Garis = tengah lantai; untuk raise / shaft = sumbu tengah.'))}`),
    { key: 'kind', label: 'Bentuk penampang', type: 'select', value: o.kind === 'custom' && !closed.length ? 'arch' : o.kind, options: UG.PROFILES.map(([value, label]) => ({ value, label })) },
    { key: 'ring', label: 'Polygon bentuk penampang', type: 'select', value: '', options: closed.length ? closed.map(x => ({ value: String(x.item.id), label: lineLabel(x) })) : [{ value: '', label: '(pilih juga satu polygon tertutup)' }], show: v => v.kind === 'custom', hint: 'Gambar bentuk di bidang datar: X = lebar, Y = tinggi, dalam meter.' },
    { key: 'w', label: 'Lebar / diameter (m)', type: 'number', step: 'any', min: 0.1, value: o.w, show: v => v.kind !== 'custom' },
    { key: 'h', label: 'Tinggi total (m)', type: 'number', step: 'any', min: 0.1, value: o.h, show: v => v.kind === 'arch' || v.kind === 'rect' },
    { key: 'rise', label: 'Tinggi lengkung atap (m)', type: 'number', step: 'any', min: 0.05, value: o.rise, show: v => v.kind === 'arch', hint: 'Setengah lebar = atap setengah lingkaran.' },
    { key: 'r', label: 'Jari-jari belokan (m, 0 = patah)', type: 'number', step: 'any', min: 0, value: o.r, hint: 'Sudut garis dihaluskan menjadi busur. Belokan berubah, jadi panjangnya juga sedikit berubah.' },
    { key: 'plane', label: 'Arah penampang', type: 'select', value: o.plane, options: [{ value: 'auto', label: 'Otomatis (drift & ramp tegak, raise & shaft tegak lurus sumbu)' }, { value: 'vert', label: 'Selalu tegak' }, { value: 'perp', label: 'Selalu tegak lurus sumbu' }] },
    ...(open.length > 1 ? [{ key: 'join', label: 'Gabungkan di persimpangan (bagian tumpang dihitung sekali)', type: 'checkbox', value: o.join }] : []),
    { key: 'name', label: 'Nama solid', value: 'Desain drift' }, { ...DENS, value: o.density }
  ], { okText: 'Buat solid', wide: true, validate: v => v.kind === 'custom' ? (v.ring ? '' : 'Pilih juga satu polygon tertutup sebagai bentuk penampang') : !(v.w > 0) || (v.kind !== 'circle' && !(v.h > 0)) ? 'Lebar dan tinggi harus lebih dari 0' : v.kind === 'arch' && !(v.rise > 0 && v.rise < v.h) ? 'Tinggi lengkung atap harus di antara 0 dan tinggi total' : '' });
  if (!V) return null; keep('drive', { kind: V.kind, w: V.w, h: V.h, rise: V.rise, plane: V.plane, r: V.r || 0, density: V.density, join: V.join ?? o.join });
  const res = await work('Membuat terowongan…', async (tick) => {
    const prof = V.kind === 'custom' ? UG.profileFromRing(ring(closed.find(x => String(x.item.id) === V.ring).item)) : UG.profile(V.kind, V.w, V.kind === 'circle' ? V.w : V.h, { rise: V.rise }), T = [];
    for (const x of open) { const L = UG.filletPath(x.item.pts.map(p => p.slice(0, 3)), V.r || 0, 1); T.push({ x, path: L, so: UG.tunnelAlong(L, prof, { plane: V.plane }) }); await tick(T.length / open.length * 0.5); }
    if (T.length > 1 && V.join) { const u = await BO.uniteSolids(T.map((q, i) => ({ pts: q.so.pts, tris: q.so.tris, name: trS('centerline') + ' ' + (i + 1) }))); return { T, u }; } return { T };
  }); if (!res) return null;
  const len = res.T.reduce((s, q) => s + q.so.info.length, 0), A = res.T[0].so.info.area, sharp = res.T.reduce((s, q) => s + q.so.info.sharp, 0), rows = [['Panjang', `${f2(len)} m`], ['Luas penampang', `${f2(A)} m²`]]; if (res.u) rows.push(['Tumpang di persimpangan (dihitung sekali)', `${f2(res.u.overlap)} m³`]);
  const made = commit(res.u ? [{ name: V.name || 'Desain drift', so: res.u, density: V.density, path: res.T.length === 1 ? res.T[0].path : null }] : res.T.map((q, i) => ({ name: res.T.length > 1 ? `${V.name || 'Desain drift'} ${i + 1}` : V.name || 'Desain drift', so: q.so, density: V.density, path: q.path, rows: [['Panjang', `${f2(q.so.info.length)} m`], ['Luas penampang', `${f2(q.so.info.area)} m²`]] })));
  return done('Terowongan dari centerline', made, rows, sharp ? [esc(t('{n} belokan terlalu rapat untuk lebar ini, jadi sisi dalamnya bisa terlipat. Isi jari-jari belokan.', { n: sharp }))] : []);
}

// ================= 2. HASIL UKUR TOTAL STATION =================
function surveyInput(v) {   // dari seleksi atau layer terpilih
  const src = v.src === 'sel' ? selItems() : S.project.layers.filter(l => (v.layers || []).includes(String(l.id))).flatMap(l => l.items.map(item => ({ layer: l, item }))), out = { pts: [], lines: [], rings: [] };
  for (const { item } of src) { if (String(item.id) === String(v.axis)) continue; if (isPts(item)) out.pts.push(...item.pts.map(p => p.slice(0, 3))); else { const L = item.pts.map(p => p.slice(0, 3)); out.lines.push(item.closed ? [...L, L[0]] : L); if (L.length >= 3) out.rings.push(ring(item)); } } return out;
}
export async function surveyDialog(method = 'pts') {
  const sel = selItems(), lay = S.project.layers.filter(l => l.items.length); if (!lay.length) { toast('Belum ada titik atau garis hasil ukur di peta', 'warn'); return null; }
  const o = mem('ts', { density: 2.7, order: 'auto' }), q = sel.length ? { src: 'sel' } : { src: 'layer' };
  const info = (() => { let p = 0, l = 0, r = 0; for (const { item } of sel) { if (isPts(item)) p += item.pts.length; else if (item.closed) r++; else l++; } return sel.length ? t('Terpilih: {p} titik, {l} garis terbuka, {r} garis tertutup.', { p, l, r }) : trS('Belum ada yang dipilih, jadi pilih layernya di bawah.'); })();
  const V = await form('Solid dari hasil ukur total station', [
    { key: 'info', type: 'html', html: `<p class="muted"><b>${esc(info)}</b> ${esc(trS('Hasil dari jendela Survey bisa langsung dipakai. Titik ukur menjadi sudut solid apa adanya, tanpa diratakan.'))}</p>` },
    { key: 'src', label: 'Data', type: 'select', value: q.src, options: [...(sel.length ? [{ value: 'sel', label: 'Objek yang terpilih di peta' }] : []), { value: 'layer', label: 'Semua isi layer yang dipilih' }] },
    { key: 'layers', label: 'Layer', type: 'checklist', value: [String(lay.some(l => l.id === S.activeLayerId) ? S.activeLayerId : lay[0].id)], options: lay.map(l => ({ value: String(l.id), label: `${l.name} (${l.items.length})` })), show: v => v.src === 'layer' },
    { key: 'method', label: 'Cara mengukur', type: 'select', value: method, options: [{ value: 'pts', label: 'Titik / garis di lantai, dinding, atap (sepanjang bukaan)' }, { value: 'sec', label: 'Penampang: tiap garis satu penampang (drift, raise, atau stope)' }] },
    { key: 'axis', label: 'Centerline', type: 'select', value: 'auto', options: axisOpts(), show: v => v.method === 'pts', hint: 'Otomatis cukup untuk satu lorong. Untuk ramp spiral yang rapat, pilih juga garis centerline lalu tunjuk di sini. Lorong bercabang: buat satu per satu, lalu gabungkan.' },
    { key: 'order', label: 'Urutan penampang', type: 'select', value: o.order, options: [{ value: 'auto', label: 'Otomatis (dari yang terdekat)' }, { value: 'given', label: 'Sesuai urutan di layer' }], show: v => v.method === 'sec', hint: 'Penampang boleh tegak, miring, atau mendatar per level (stope), dan jumlah titiknya boleh berbeda.' },
    { key: 'name', label: 'Nama solid', value: 'Aktual' }, { ...DENS, value: o.density }
  ], { okText: 'Buat solid', wide: true, validate: v => v.src === 'layer' && !v.layers.length ? 'Pilih minimal satu layer' : '' });
  if (!V) return null; keep('ts', { density: V.density, order: V.order });
  const D = surveyInput(V), res = await work('Membuat solid dari hasil ukur…', async (tick) => { await tick(0.3); return V.method === 'sec' ? UG.solidFromSections(D.rings, { order: V.order }) : UG.solidFromPoints(D.pts, lineById(V.axis), { lines: D.lines }); }); if (!res) return null;
  const I = res.info, notes = [], rows = [];
  if (V.method === 'sec') { rows.push(['Jumlah penampang', String(I.sections)], ['Luas penampang terkecil / terbesar', `${f2(Math.min(...I.areas))} / ${f2(Math.max(...I.areas))} m²`], ['Panjang sumbu', `${f2(I.length)} m`]); if (I.side) notes.push(esc(t('{n} penampang hampir sejajar dengan arah bukaan. Periksa bentuknya di tampilan 3D.', { n: I.side }))); }
  else {
    rows.push(['Panjang', `${f2(I.length)} m`], ['Luas rata-rata', `${f2(res.stats.volume / I.length)} m²`], ['Titik yang dipakai', nInt(I.used)]);
    for (const h of I.holes.slice(0, 6)) notes.push(esc(t('{sisi} tidak terukur dari {a} m sampai {b} m. Di sana solid dibuat datar.', { sisi: trS(h.side)[0].toUpperCase() + trS(h.side).slice(1), a: f1(h.from), b: f1(h.to) })));
    if (Math.max(...I.endGap) > 200) notes.push(esc(trS('Penampang di salah satu ujung tidak mengelilingi bukaan. Tambah titik atap, lantai, atau dinding di ujung itu.')));
  }
  if (!res.stats.watertight) notes.push(esc(trS('Solid belum tertutup rapat. Coba pilih centerline, atau jalankan Perbaiki solid.')));
  return done('Solid dari hasil ukur total station', commit([{ name: V.name || 'Aktual', so: res, density: V.density, path: res.path }]), rows, notes);
}

// ================= 3. POINT CLOUD SCANNER =================
const fileSrc = (f) => ({ name: f.name, size: f.size, read: async (o, n) => { const r = await api.readRange(f.path, o, n); return r.data instanceof Uint8Array ? r.data : new Uint8Array(r.data); } });
export async function cloudDialog(given = null) {
  const sel = selItems(), np = sel.filter(x => isPts(x.item)).reduce((s, x) => s + x.item.pts.length, 0), o = mem('pc', { h: 0, reach: 0, cell: 0.05, tol: 0.01, density: 2.7, show: false, seed: true }); let files = given;
  const seedN = sel.filter(x => !isPts(x.item)).length; if (!files && np < 500) { if (!api) { toast('Membuka berkas hanya di aplikasi desktop', 'warn'); return null; } files = await api.pickPaths({ title: trS('Pilih hasil pemindaian (boleh beberapa)'), filters: [{ name: 'Point cloud', extensions: CLOUD_EXT }] }); if (!files.length) return null; }
  const mb = files ? files.reduce((s, f) => s + f.size, 0) / 1048576 : 0;
  const V = await form('Solid dari point cloud scanner', [
    { key: 'info', type: 'html', html: `<p class="muted"><b>${esc(files ? `${files.map(f => f.name).slice(0, 4).join(', ')}${files.length > 4 ? ' …' : ''} (${f1(mb)} MB)` : t('{n} titik terpilih di peta.', { n: nInt(np) }))}</b><br>${esc(trS('Bentuk bebas: drift, persimpangan, stope, raise, shaft. Semua berkas harus memakai koordinat tambang yang sama. Orang, alat, dan ventilasi yang menggantung di tengah bukaan tidak mengurangi volume.'))}</p>` },
    { key: 'reach', label: 'Lebar / tinggi bukaan terbesar (m, 0 = otomatis)', type: 'number', step: 'any', min: 0, value: o.reach, hint: 'Otomatis mencoba beberapa nilai dan memilih yang paling cocok. Isi sendiri bila hasilnya kurang penuh (stope besar) atau dua level yang berdekatan menyatu.' },
    { key: 'h', label: 'Ukuran kubus pencarian (m, 0 = otomatis)', type: 'number', step: 'any', min: 0, value: o.h, hint: 'Kecil = detail dan berat. Permukaan akhir tetap mengikuti titik, bukan kubusnya.' },
    { key: 'cell', label: 'Penipisan saat membaca (m)', type: 'number', step: 'any', min: 0.01, value: o.cell, hint: 'Titik di dalam kubus kecil ini dirata-ratakan, jadi noise ikut berkurang.' },
    { key: 'tol', label: 'Penyederhanaan segitiga (m, 0 = tidak)', type: 'number', step: 'any', min: 0, value: o.tol, hint: 'Permukaan tidak bergeser lebih dari nilai ini, tetapi solid jauh lebih ringan.' },
    ...(seedN || files ? [{ key: 'seed', label: seedN ? 'Hanya bukaan yang dilewati garis terpilih' : 'Hanya bukaan tempat scanner berdiri (bila tercatat di E57 / PTX)', type: 'checkbox', value: seedN ? true : o.seed }] : []),
    { key: 'show', label: 'Tampilkan contoh titiknya sebagai layer (maks 20000 titik)', type: 'checkbox', value: o.show },
    { key: 'name', label: 'Nama solid', value: files && files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'Aktual scan' }, { ...DENS, value: o.density }
  ], { okText: 'Buat solid', wide: true, validate: v => !(v.cell > 0) ? 'Penipisan harus lebih dari 0' : v.h && v.h < 0.05 ? 'Ukuran kubus minimal 0.05 m' : v.reach && v.reach < 1 ? 'Lebar bukaan minimal 1 m' : '' });
  if (!V) return null; keep('pc', { h: V.h || 0, reach: V.reach || 0, cell: V.cell, tol: V.tol || 0, density: V.density, show: V.show, seed: seedN ? o.seed : V.seed ?? o.seed });
  const res = await work('Membaca titik…', async (tick) => {
    const T = new UC.Thin(V.cell), scanners = []; let raw = 0, missing = 0;
    if (files) { let b = 0; for (const f of files) { const r = await readCloud(fileSrc(f), (x, y, z) => T.add(x, y, z), { tick: (p) => tick(0.35 * (b + p * f.size) / (mb * 1048576)) }); b += f.size; raw += r.count; missing += r.missing || 0; scanners.push(...r.scanners); } } else for (const { item } of sel) if (isPts(item)) for (const p of item.pts) { T.add(p[0], p[1], p[2]); raw++; }
    const C = T.done(); let seeds = null; if (V.seed && seedN) { seeds = []; for (const x of sel) if (!isPts(x.item)) { const L = x.item.pts.map(p => p.slice(0, 3)), F = UG.pathLength(L), n = Math.max(1, Math.ceil(F / 2)); for (let i = 0; i <= n; i++) { const p = UG.pointAt(L, F * i / n).p; for (const dz of [0, 1.5]) seeds.push([p[0], p[1], p[2] + dz]); } } } else if (V.seed && scanners.length) seeds = scanners.filter(s => inBox(s, C.bbox));
    if (seeds && !seeds.length) seeds = null; const sd = seeds; let reach = V.reach; if (!(reach > 0)) { await tick(0.36, 'Mencari ukuran bukaan…'); reach = (await UC.suggestReach(C, { seeds: sd, tick: () => tick(0.4) })).reach; }
    await tick(0.42, 'Membentuk solid…'); let s; const go = (seeds) => UC.solidFromCloud(C, { h: V.h || 0, reach, seeds, tick: (p) => tick(0.42 + 0.43 * p) }); try { s = await go(sd); } catch (e) { if (!sd || seedN || e instanceof Cancelled) throw e; s = await go(null); }   // posisi alat di luar data: dicari tanpa petunjuk
    const n0 = s.tris.length / 3; await tick(0.87, 'Merapikan segitiga…'); let so = s; try { so = await BO.simplifySolid(s, V.tol || 1e-4); } catch (e) { console.warn(e); } return { so, info: s.info, n0, raw, missing, C, reach, scanners: scanners.length };
  }); if (!res) return null;
  const I = res.info, notes = [], rows = [['Titik dibaca / dipakai', `${nInt(res.raw)} / ${nInt(res.C.n)}`], ['Bagian terpisah', String(I.parts)], ['Simpangan titik ke permukaan solid (RMS)', `${f1(I.rms * 1000)} mm`], ['Luas kulit tanpa titik', `${f1(I.bare)} m² (${f1(100 * I.bare / (I.area || 1))} %)`], ['Ukuran bukaan terbesar / kubus', `${f1(res.reach)} m / ${f2(I.h)} m`], ['Segitiga', `${nInt(res.so.tris.length / 3)} (${trS('semula')} ${nInt(res.n0)})`]];
  if (I.bare > 0.15 * I.area) notes.push(esc(trS('Cukup banyak bagian yang tidak terpindai. Di sana solid ditutup datar. Bila bentuknya kurang penuh, isi sendiri ukuran bukaan terbesar.')));
  if (res.missing > 0) notes.push(esc(t('Berkasnya terpotong: {n} titik yang seharusnya ada tidak ditemukan. Salin ulang dari scanner bila perlu.', { n: nInt(res.missing) })));
  if (res.C.far) notes.push(esc(t('{n} titik terlalu jauh dari yang lain dan dilewati.', { n: nInt(res.C.far) }))); const far = farFromMap(res.C); if (far) notes.push(esc(t('Letaknya {km} km dari data lain di peta. Periksa apakah pemindaiannya sudah memakai koordinat tambang.', { km: f1(far / 1000) })));
  const made = commit([{ name: V.name || 'Aktual scan', so: res.so, density: V.density }]); if (V.show) { const C = res.C, k = Math.max(1, C.n / 20000), P = []; for (let i = 0; i < C.n; i += k) { const j = Math.floor(i); P.push([C.xyz[3 * j] + C.origin[0], C.xyz[3 * j + 1] + C.origin[1], C.xyz[3 * j + 2] + C.origin[2]]); } addLayer(`${V.name || 'Aktual scan'} (${trS('titik')})`, [{ type: 'points', sn: 1, pts: P }]); emit('changed'); }
  return done('Solid dari point cloud scanner', made, rows, notes);
}
const inBox = (p, b) => p[0] > b[0] - 1 && p[0] < b[3] + 1 && p[1] > b[1] - 1 && p[1] < b[4] + 1 && p[2] > b[2] - 1 && p[2] < b[5] + 1;
function farFromMap(C) { let n = 0, d = Infinity; const c = [(C.bbox[0] + C.bbox[3]) / 2, (C.bbox[1] + C.bbox[4]) / 2]; const see = (p) => { n++; d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1])); }; for (const l of S.project.layers) for (const it of l.items) see(it.pts[0]); for (const t of S.project.dtms) if (t.pts.length) see(t.pts[0]); return n && d > 20000 ? d : 0; }

// ================= 4. GABUNG BUKAAN =================
export async function joinDialog() {
  const all = solids(); if (all.length < 2) { toast('Butuh minimal 2 solid bukaan', 'warn'); return null; }
  const V = await form('Gabung bukaan (persimpangan)', [help(esc(trS('Beberapa bukaan disatukan menjadi satu solid. Bagian yang tumpang tindih di persimpangan hanya dihitung sekali.'))), { key: 'ids', label: 'Solid yang digabung', type: 'checklist', value: pickedSolidIds(), options: solidOpts(all) }, { key: 'name', label: 'Nama solid', value: 'Bukaan gabungan' }, { key: 'del', label: 'Sembunyikan solid asalnya', type: 'checkbox', value: true }], { okText: 'Gabung', wide: true, validate: v => v.ids.length < 2 ? 'Pilih minimal 2 solid' : '' }); if (!V) return null;
  const L = V.ids.map(i => getDTM(+i)), res = await work('Menggabungkan bukaan…', async (tick) => { await tick(0.3); return BO.uniteSolids(L); }); if (!res) return null; const dens = L.map(d => +d.density).find(x => x > 0) || null, made = commit([{ name: V.name || 'Bukaan gabungan', so: res, density: dens }]); if (V.del) { for (const d of L) d.visible = false; emit('changed'); }
  return done('Gabung bukaan (persimpangan)', made, [['Jumlah volume sebelum digabung', `${f2(res.sum)} m³`], ['Tumpang tindih (dihitung sekali)', `${f2(res.overlap)} m³`]]);
}

// ================= 5 & 6. DESAIN VS AKTUAL, KEMAJUAN PER PERIODE =================
const axisFrom = (v, A, B) => v === 'none' ? null : v !== 'auto' ? lineById(v) : A.axis && A.axis.length > 1 ? A.axis : B.axis && B.axis.length > 1 ? B.axis : UG.pathOfSolid(A);
const pick2 = (all, o) => { const has = (i) => all.some(d => String(d.id) === String(i)), vis = all.filter(d => d.visible), b = (vis.length > 1 ? vis : all); return { a: has(o.a) ? o.a : String(b[0].id), b: has(o.b) && o.b !== o.a ? o.b : String((b.find(d => String(d.id) !== String(has(o.a) ? o.a : b[0].id)) || all[1]).id) }; };
async function rowsOf(D, A, axis, step, tick) {
  if (!axis) return { r: await BO.compareSolids(D, A), st: null };
  const w = UG.reachOf(axis, D, A), path = UG.axisFor(axis, w); let s0 = Infinity, s1 = -Infinity; const F = UG.pathLength(path); for (const X of [D, A]) for (const p of UG.surfacePoints(X, 1, 3000)) { const s = UG.chainageOf(path, p); if (s < s0) s0 = s; if (s > s1) s1 = s; } s0 = s0 < -0.05 ? Math.max(s0 - 0.05, -2 * w) : 0; s1 = s1 > F + 0.05 ? Math.min(s1 + 0.05, F + 2 * w) : F; await tick(0.3, 'Menghitung per ruas…');
  const st = UG.stations(path, s0, s1, step); return { r: await BO.compareSolids(D, A, st, w), st, w, path };
}
function sectionSVG(items, w, size = 190) {   // items: [{segs, col}]
  const all = items.flatMap(i => i.segs); if (!all.length) return ''; let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const s of all) { a = Math.min(a, s[0], s[2]); b = Math.max(b, s[0], s[2]); c = Math.min(c, s[1], s[3]); d = Math.max(d, s[1], s[3]); } const m = Math.max(b - a, d - c, 1) * 1.24, cx = (a + b) / 2, cy = (c + d) / 2, X = (x) => ((x - cx) / m + 0.5) * size, Y = (y) => (0.5 - (y - cy) / m) * size, f = (v) => v.toFixed(1);
  const g = m > 24 ? 5 : m > 9 ? 2 : 1; let grid = ''; for (let v = Math.ceil((cx - m / 2) / g) * g; v < cx + m / 2; v += g) grid += `M${f(X(v))} 0V${size}`; for (let v = Math.ceil((cy - m / 2) / g) * g; v < cy + m / 2; v += g) grid += `M0 ${f(Y(v))}H${size}`;
  return `<svg viewBox="0 0 ${size} ${size}"><path d="${grid}" stroke="#e2e8f0" stroke-width=".6" fill="none"/>${items.map(i => `<path d="${i.segs.map(s => `M${f(X(s[0]))} ${f(Y(s[1]))}L${f(X(s[2]))} ${f(Y(s[3]))}`).join('')}" stroke="${i.col}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`).join('')}<text x="${size - 4}" y="${size - 5}" text-anchor="end" font-size="9" fill="#64748b">${esc(trS('kotak'))} ${g} m</text></svg>`;
}
// penampang di tengah tiap ruas; bila terlalu banyak, yang ditampilkan ruas dengan selisih terbesar
function sections(rows, path, w, list, score, max = 24) {
  const R = rows.map((r, i) => ({ r, i })).sort((a, b) => score(b.r) - score(a.r)).slice(0, max).sort((a, b) => a.i - b.i);
  return R.map(({ r, i }) => { const s = (r.from + r.to) / 2, q = UG.stations(path, s - 0.1, s + 0.1, 1e9)[0]; q.p = UG.pointAt(path, s).p; return { i, s, svg: sectionSVG(list.map(x => ({ col: x.col, segs: UG.slicePlane(x.solid, q, w) })), w) }; }).filter(x => x.svg);
}
const kpi = (L) => `<div class="ug-kpi">${L.map(([a, b, c, k]) => `<div${k ? ` class="${k}"` : ''}><small>${esc(trS(a))}</small><b>${b}</b>${c ? `<small>${c}</small>` : ''}</div>`).join('')}</div>`;
const legend = (L) => `<div class="ug-leg">${L.map(([c, n]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('')}</div>`;
async function show(title, file, body, csv) {
  const el = document.createElement('div'); el.className = 'ug-rep'; el.innerHTML = body + `<div class="rbtns"><button class="btn" data-a="csv">${esc(trS('Simpan CSV…'))}</button><button class="btn" data-a="pdf">${esc(trS('Simpan PDF…'))}</button></div>`;
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; if (!api) { toast('Ekspor hanya di aplikasi desktop', 'warn'); return; }
    if (a === 'csv') { const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`, p = await api.saveFile({ title: trS('Simpan laporan CSV'), defaultPath: file + '.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], text: '﻿' + csv.map(r => r.map(x => typeof x === 'number' ? x.toFixed(3) : q(trS(String(x ?? '')))).join(',')).join('\r\n') + '\r\n' }); if (p) toast(t('Disimpan: {f}', { f: String(p).split(/[\\/]/).pop() }), 'ok'); return; }
    const p = await api.saveFile({ defaultPath: file + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], pickOnly: true, title: trS('Simpan laporan PDF') }); if (!p) return;
    const css = `body{font:10px 'Segoe UI',Arial,sans-serif;color:#111;margin:12mm}h2{margin:0 0 4px;font-size:16px}h4{margin:12px 0 4px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:2px 5px;text-align:right}th{background:#eee}tr{break-inside:avoid}.ug-kpi{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.ug-kpi>div{border:1px solid #bbb;border-radius:4px;padding:5px 8px;display:flex;flex-direction:column;min-width:110px}.ug-kpi b{font-size:13px}.over b{color:#b91c1c}.under b{color:#1d4ed8}.ug-sec{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.ug-sec figure{margin:0;border:1px solid #ccc;break-inside:avoid}.ug-sec figcaption{padding:3px 5px;font-size:9px}.ug-leg span{margin-right:12px}.ug-leg i{display:inline-block;width:14px;height:3px;vertical-align:middle;margin-right:4px}svg{width:100%;display:block}.hb{width:90px}.hb span{display:block;height:6px}.muted{color:#555}.ug-wrap{overflow:visible}`;
    const r = await api.htmlToPdf(trHtml(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body><h2>${esc(trS(title))}</h2><div class="muted">${esc(S.project.name || '')} • ${new Date().toLocaleString(dateLoc())}</div>${body}</body></html>`), p, { pageSize: 'A4' }); toast(r && r.ok ? t('Disimpan: {f}', { f: String(p).split(/[\\/]/).pop() }) : trS('Gagal membuat PDF') + ': ' + (r && r.error), r && r.ok ? 'ok' : 'error');
  });
  await message(title, '', { wide: true, xwide: true, noEnter: true, body: el });
}
const secHTML = (L, cap) => L.length ? `<div class="ug-sec">${L.map(x => `<figure>${x.svg}<figcaption>${cap(x)}</figcaption></figure>`).join('')}</div>` : '';

export async function overbreakDialog() {
  const all = solids(); if (all.length < 2) { toast('Butuh 2 solid: desain dan aktual', 'warn'); return null; }
  const o = mem('ob', { step: 5, density: 2.7, mk: true }), p = pick2(all, o), opts = solidOpts(all);
  const V = await form('Desain vs aktual (overbreak / underbreak)', [
    help(esc(trS('Overbreak = terbongkar di luar desain. Underbreak = desain yang belum terbongkar. Dihitung tepat dari kedua solid, lalu dibagi per jarak sepanjang centerline.'))),
    { key: 'a', label: 'Solid desain', type: 'select', value: p.a, options: opts }, { key: 'b', label: 'Solid aktual', type: 'select', value: p.b, options: opts },
    { key: 'axis', label: 'Centerline untuk tabel per jarak', type: 'select', value: openLines().length === 1 ? String(openLines()[0].item.id) : 'auto', options: axisOpts(true) },
    { key: 'step', label: 'Jarak ruas (m)', type: 'number', step: 'any', min: 0.5, value: o.step, show: v => v.axis !== 'none' },
    { key: 'mk', label: 'Buat juga solid overbreak (merah) & underbreak (biru)', type: 'checkbox', value: o.mk }, { ...DENS, value: o.density }
  ], { okText: 'Hitung', wide: true, validate: v => v.a === v.b ? 'Solid desain dan aktual harus berbeda' : v.axis !== 'none' && !(v.step >= 0.5) ? 'Jarak ruas minimal 0.5 m' : '' });
  if (!V) return null; keep('ob', { a: V.a, b: V.b, step: V.step, density: V.density, mk: V.mk }); const D = getDTM(+V.a), A = getDTM(+V.b), dens = +V.density || 0;
  const res = await work('Membandingkan desain dan aktual…', async (tick) => { await tick(0.1); const q = await rowsOf(D, A, axisFrom(V.axis, D, A), V.step, tick); await tick(0.8, 'Menggambar penampang…'); q.sec = q.st ? sections(q.r.rows.filter(r => r.design + r.actual > 1e-3), q.path, q.w, [{ solid: D, col: '#16a34a' }, { solid: A, col: '#dc2626' }], x => x.over + x.under) : []; return q; }); if (!res) return null;
  const R = res.r, pc = (x) => R.vD > 0 ? `${f1(100 * x / R.vD)} %` : '', rows = R.rows.filter(r => r.design + r.actual > 1e-3);
  if (V.mk) { const L = [{ name: `Overbreak ${A.name}`, so: R.over, color: '#ef4444' }, { name: `Underbreak ${A.name}`, so: R.under, color: '#3b82f6' }].filter(x => x.so.tris.length && x.so.stats.volume > 1e-3); if (L.length) commit(L.map(x => ({ ...x, density: dens }))); }
  const mx = Math.max(1e-9, ...rows.map(r => Math.max(r.over, r.under))), rest = R.rest && Math.max(Math.abs(R.rest.over), Math.abs(R.rest.under)), tr = (r) => `<tr><td>${f1(r.from)} – ${f1(r.to)}</td><td>${f2(r.design)}</td><td>${f2(r.actual)}</td><td>${f2(r.over)}</td><td>${r.design > 0 ? f1(100 * r.over / r.design) : '—'}</td><td>${f2(r.under)}</td><td>${r.design > 0 ? f1(100 * r.under / r.design) : '—'}</td><td class="hb"><span style="width:${(100 * r.over / mx).toFixed(1)}%;background:#dc2626"></span><span style="width:${(100 * r.under / mx).toFixed(1)}%;background:#2563eb"></span></td></tr>`;
  const ton = (x) => dens ? `${f1(x * dens)} t` : '', leg = legend([['#16a34a', `${trS('Desain')}: ${D.name}`], ['#dc2626', `${trS('Aktual')}: ${A.name}`]]);
  const body = kpi([['Volume desain', `${f2(R.vD)} m³`, ton(R.vD)], ['Volume aktual', `${f2(R.vA)} m³`, ton(R.vA)], ['Overbreak', `${f2(R.vOver)} m³`, [pc(R.vOver), ton(R.vOver)].filter(Boolean).join(' • '), 'over'], ['Underbreak', `${f2(R.vUnder)} m³`, [pc(R.vUnder), ton(R.vUnder)].filter(Boolean).join(' • '), 'under']]) + leg
    + (rows.length ? `<h4>${esc(trS('Per jarak sepanjang centerline'))}</h4><div class="ug-wrap"><table class="rtab"><tr><th>Jarak (m)</th><th>Desain (m³)</th><th>Aktual (m³)</th><th>Overbreak (m³)</th><th>%</th><th>Underbreak (m³)</th><th>%</th><th></th></tr>${rows.map(tr).join('')}</table></div>${rest > Math.max(0.5, 0.005 * R.vD) ? `<p class="muted">${esc(t('{v} m³ selisih berada di luar jangkauan centerline ini (misalnya cabang), jadi hanya masuk di jumlah total.', { v: f2(rest) }))}</p>` : ''}<h4>${esc(trS('Penampang tengah ruas'))}</h4>${secHTML(res.sec, x => { const r = rows[x.i]; return `${f1(x.s)} m • <b style="color:#b91c1c">+${f2(r.over)}</b> / <b style="color:#1d4ed8">−${f2(r.under)}</b> m³`; })}` : '');
  report('Desain vs aktual', [[trS('Overbreak'), `${f2(R.vOver)} m³ (${pc(R.vOver)})`], [trS('Underbreak'), `${f2(R.vUnder)} m³ (${pc(R.vUnder)})`]]);
  await show('Desain vs aktual (overbreak / underbreak)', 'desain_vs_aktual', body, [['Dari_m', 'Sampai_m', 'Desain_m3', 'Aktual_m3', 'Overbreak_m3', 'Overbreak_persen', 'Underbreak_m3', 'Underbreak_persen'], ...rows.map(r => [r.from, r.to, r.design, r.actual, r.over, r.design > 0 ? 100 * r.over / r.design : '', r.under, r.design > 0 ? 100 * r.under / r.design : '']), ['TOTAL', '', R.vD, R.vA, R.vOver, R.vD ? 100 * R.vOver / R.vD : '', R.vUnder, R.vD ? 100 * R.vUnder / R.vD : '']]);
  return R;
}

export async function advanceDialog() {
  const all = solids(); if (all.length < 2) { toast('Butuh 2 solid: periode lama dan periode baru', 'warn'); return null; }
  const o = mem('adv', { density: 2.7, mk: true }), p = pick2(all, o), opts = solidOpts(all);
  const V = await form('Kemajuan per periode', [
    help(esc(trS('Yang dihitung: bagian solid periode baru yang belum ada di periode lama. Solid baru boleh berisi seluruh bukaan, atau hanya bagian yang baru diukur.'))),
    { key: 'a', label: 'Periode lama', type: 'select', value: p.a, options: opts }, { key: 'b', label: 'Periode baru', type: 'select', value: p.b, options: opts },
    { key: 'axis', label: 'Centerline untuk meter maju', type: 'select', value: openLines().length === 1 ? String(openLines()[0].item.id) : 'auto', options: axisOpts(true), hint: 'Garisnya harus melewati bagian yang baru. Stope: pilih tanpa centerline.' },
    { key: 'mk', label: 'Buat juga solid kemajuannya', type: 'checkbox', value: o.mk }, { key: 'name', label: 'Nama solid kemajuan', value: 'Kemajuan', show: v => v.mk }, { ...DENS, value: o.density }
  ], { okText: 'Hitung', wide: true, validate: v => v.a === v.b ? 'Kedua periode harus memakai solid yang berbeda' : '' });
  if (!V) return null; keep('adv', { a: V.a, b: V.b, density: V.density, mk: V.mk }); const A = getDTM(+V.a), B = getDTM(+V.b), dens = +V.density || 0;
  const res = await work('Menghitung kemajuan…', async (tick) => { await tick(0.1); const ax = axisFrom(V.axis, B, A), step = ax ? Math.max(2, UG.pathLength(ax) / 150) : 2; return rowsOf(A, B, ax, step, tick); }); if (!res) return null;
  const R = res.r, M = res.st ? UG.advanceMeters(R.rows) : null, made = V.mk && R.over.tris.length ? commit([{ name: V.name || 'Kemajuan', so: R.over, density: dens, color: '#22c55e' }]) : [], rows = M ? R.rows.map((r, i) => ({ ...r, m: M.rows[i] })).filter(r => r.m > 0) : [];
  const sec = res.st && rows.length ? sections(rows, res.path, res.w, [{ solid: A, col: '#64748b' }, { solid: B, col: '#16a34a' }], x => x.over, 12) : [], back = R.vUnder > Math.max(1, 0.02 * R.vD) && R.vBoth > 0.05 * R.vD, ton = (x) => dens ? `${f1(x * dens)} t` : '';
  const body = kpi([...(M ? [['Meter maju', `${f2(M.meters)} m`, '', 'adv']] : []), ['Volume kemajuan', `${f2(R.vOver)} m³`, '', 'adv'], ...(dens ? [['Tonase kemajuan', ton(R.vOver), '', 'adv']] : []), ['Volume periode lama', `${f2(R.vD)} m³`, esc(A.name)], ['Volume periode baru', `${f2(R.vA)} m³`, esc(B.name)], ...(M && M.meters > 0 ? [['Luas rata-rata kemajuan', `${f2(rows.reduce((s, r) => s + r.over, 0) / M.meters)} m²`]] : [])])
    + (back ? `<p class="muted">⚠ ${esc(t('{v} m³ periode lama tidak ada di periode baru (bisa karena diisi kembali, atau beda pengukuran). Angka ini tidak dikurangkan dari kemajuan.', { v: f2(R.vUnder) }))}</p>` : '') + (R.rest && R.rest.over > Math.max(1, 0.01 * R.vOver) ? `<p class="muted">${esc(t('{v} m³ kemajuan berada di luar centerline ini, jadi belum masuk meter maju.', { v: f2(R.rest.over) }))}</p>` : '')
    + (rows.length ? `<h4>${esc(trS('Ruas yang maju'))}</h4><div class="ug-wrap"><table class="rtab"><tr><th>Jarak (m)</th><th>Maju (m)</th><th>Volume (m³)</th>${dens ? '<th>Tonase (t)</th>' : ''}</tr>${rows.map(r => `<tr><td>${f1(r.from)} – ${f1(r.to)}</td><td>${f2(r.m)}</td><td>${f2(r.over)}</td>${dens ? `<td>${f1(r.over * dens)}</td>` : ''}</tr>`).join('')}</table></div><h4>${esc(trS('Penampang tengah ruas'))}</h4>${legend([['#64748b', A.name], ['#16a34a', B.name]])}${secHTML(sec, x => `${f1(x.s)} m • <b>+${f2(rows[x.i].over)}</b> m³`)}` : '');
  report('Kemajuan per periode', [...(M ? [[trS('Meter maju'), `${f2(M.meters)} m`]] : []), [trS('Volume kemajuan'), `${f2(R.vOver)} m³${dens ? ` / ${ton(R.vOver)}` : ''}`]]);
  await show('Kemajuan per periode', 'kemajuan_periode', body, [['Dari_m', 'Sampai_m', 'Maju_m', 'Volume_m3', 'Tonase_t'], ...rows.map(r => [r.from, r.to, r.m, r.over, dens ? r.over * dens : '']), ['TOTAL', '', M ? M.meters : '', R.vOver, dens ? R.vOver * dens : '']]);
  return { ...R, meters: M && M.meters, made };
}
