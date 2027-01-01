// MineGeo - SOLID: dialog buat solid (ekstrusi polygon / loft antar polygon) & analisa solid (volume, tonase,
// per jenjang, validasi). Perhitungan ada di solid.js (murni & teruji); di sini hanya UI.
import { S, emit, addDTM, getDTM, checkpoint, selItems, addLayer, addItem } from './state.js';
import { TinIndex } from './geom.js';
import { DTM_DEFAULT, solidStyle, dtmStyle } from './dtmstyle.js';
import { boundaryChoices, resolveBoundaries } from './actions.js';
import * as SO from './solid.js';
import * as BO from './boolean.js';
import { toast, esc, form, message, fmt } from './ui.js';
import { NUM, PLAIN, dateLoc, trS } from './i18n.js';

const api = typeof window !== 'undefined' ? window.mg : null;
const SURF = [
  { value: 'poly', label: 'Z polygon (elevasi titik-titik polygon)' },
  { value: 'elev', label: 'Elevasi tetap' },
  { value: 'offset', label: 'Z polygon + selisih (mis. −5 = 5 m di bawah polygon)' },
  { value: 'dtm', label: 'Permukaan DTM (topografi / desain)' }
];
const surfaces = () => S.project.dtms.filter(d => !d.solid && d.tris && d.tris.length);
const loadOpts = () => { try { return JSON.parse(localStorage.getItem('mg-solid-opts') || '{}'); } catch { return {}; } };
const saveOpts = (o) => { try { localStorage.setItem('mg-solid-opts', JSON.stringify(o)); } catch { } };
const SOLID_COLORS = ['#f59e0b', '#22c55e', '#a855f7', '#06b6d4', '#ef4444', '#3b82f6', '#eab308'];

export function addSolid(name, so, color, extra = {}) {
  const st = SO.solidStats(so.pts, so.tris);
  const tris = st.inverted ? SO.flipSolid(so.tris) : so.tris;
  const d = addDTM(name, so.pts, tris);
  d.solid = 'solid'; d.style = solidStyle(color);
  Object.assign(d, extra);
  return { d, st: st.inverted ? SO.solidStats(so.pts, tris) : st };
}

// ---------- BUAT SOLID ----------
export async function createSolid() {
  const sel = selItems().filter(x => x.item.type === 'line' && x.item.closed && x.item.pts.length >= 3);
  const dts = surfaces();
  const o0 = { method: sel.length >= 2 ? 'loft' : 'extrude', top: 'poly', topZ: '', topD: 0, topDtm: '', bot: 'elev', botZ: '', botD: -5, botDtm: '', step: 0, density: 2.5, ...loadOpts() };
  if (sel.length >= 2 && !loadOpts().method) o0.method = 'loft';
  const zs = sel.flatMap(x => x.item.pts.map(p => +p[2] || 0));
  const zmin = zs.length ? zs.reduce((a, b) => Math.min(a, b)) : 0, zmax = zs.length ? zs.reduce((a, b) => Math.max(a, b)) : 0;
  const dOpts = dts.map(d => ({ value: String(d.id), label: d.name }));
  const v = await form('Buat solid 3D', [
    { key: 'h', type: 'html', html: `<p class="muted">Solid = benda 3D tertutup (mis. badan bijih, blok tambang, timbunan, lapisan). ${sel.length ? `<b>${sel.length} polygon tertutup terpilih.</b>` : '<b>Pilih dulu polygon tertutup</b> di peta (garis tertutup).'} Hasilnya tampil di panel <b>Permukaan (DTM)</b> dan bisa dianalisa lewat <b>Analisa solid</b>.</p>` },
    { key: 'method', label: 'Cara membuat', type: 'select', value: o0.method, options: [
      { value: 'extrude', label: 'Ekstrusi polygon — tiap polygon menjadi solid dari permukaan atas ke bawah' },
      { value: 'loft', label: 'Loft — hubungkan beberapa polygon di elevasi berbeda menjadi satu solid' }] },
    { key: 'h2', type: 'html', html: '<p class="muted small">Loft: polygon diurutkan menurut elevasi rata-rata (mis. outline bijih per level / per penampang), lalu disambung dinding segitiga dan ditutup di ujung bawah & atas.</p>', show: (x) => x.method === 'loft' },
    { key: 'top', label: 'Permukaan ATAS', type: 'select', value: o0.top, options: SURF, show: (x) => x.method === 'extrude' },
    { key: 'topZ', label: 'Elevasi atas (m)', type: 'number', value: o0.topZ === '' ? zmax : o0.topZ, show: (x) => x.method === 'extrude' && x.top === 'elev' },
    { key: 'topD', label: 'Selisih atas dari Z polygon (m)', type: 'number', value: o0.topD, show: (x) => x.method === 'extrude' && x.top === 'offset' },
    { key: 'topDtm', label: 'DTM atas', type: 'select', value: o0.topDtm || dOpts[0]?.value || '', options: dOpts.length ? dOpts : [{ value: '', label: '(belum ada DTM)' }], show: (x) => x.method === 'extrude' && x.top === 'dtm' },
    { key: 'bot', label: 'Permukaan BAWAH', type: 'select', value: o0.bot, options: SURF, show: (x) => x.method === 'extrude' },
    { key: 'botZ', label: 'Elevasi bawah (m)', type: 'number', value: o0.botZ === '' ? zmin - 10 : o0.botZ, show: (x) => x.method === 'extrude' && x.bot === 'elev' },
    { key: 'botD', label: 'Selisih bawah dari Z polygon (m)', type: 'number', value: o0.botD, show: (x) => x.method === 'extrude' && x.bot === 'offset' },
    { key: 'botDtm', label: 'DTM bawah', type: 'select', value: o0.botDtm || dOpts[1]?.value || dOpts[0]?.value || '', options: dOpts.length ? dOpts : [{ value: '', label: '(belum ada DTM)' }], show: (x) => x.method === 'extrude' && x.bot === 'dtm' },
    { key: 'step', label: 'Jarak cuplik DTM (m, 0 = otomatis)', type: 'number', value: o0.step, hint: 'Makin kecil makin teliti mengikuti DTM, tetapi solid makin berat.', show: (x) => x.method === 'extrude' && (x.top === 'dtm' || x.bot === 'dtm') },
    { key: 'name', label: 'Nama solid', value: sel.length === 1 ? `Solid ${sel[0].item.sn}` : 'Solid' },
    { key: 'density', label: 'Densitas untuk tonase (t/m³)', type: 'number', value: o0.density, hint: 'Batuan / bijih ±2.3–2.8 • batubara ±1.3 • tanah ±1.8' }
  ], { okText: 'Buat solid', wide: true });
  if (!v) return null;
  saveOpts({ method: v.method, top: v.top, topZ: v.topZ, topD: v.topD, topDtm: v.topDtm, bot: v.bot, botZ: v.botZ, botD: v.botD, botDtm: v.botDtm, step: v.step, density: v.density });
  if (!sel.length) { toast('Pilih polygon tertutup terlebih dahulu', 'warn'); return null; }
  const made = [];
  try {
    if (v.method === 'loft') {
      if (sel.length < 2) { toast('Loft butuh minimal 2 polygon tertutup terpilih', 'warn'); return null; }
      const so = SO.loftSolid(sel.map(x => x.item.pts));
      checkpoint();
      made.push({ ...addSolid(v.name || 'Solid loft', so, SOLID_COLORS[S.project.dtms.filter(d => d.solid).length % SOLID_COLORS.length], { density: +v.density || null }), info: so.info });
    } else {
      const surf = (mode, z, d, dtmId) => {
        if (mode === 'elev') return { mode, z: +z };
        if (mode === 'offset') return { mode, d: +d };
        if (mode === 'dtm') { const dt = getDTM(+dtmId); if (!dt) throw new Error('Pilih DTM'); const ix = new TinIndex(dt); return { mode, zAt: (x, y) => ix.zAt(x, y) }; }
        return { mode: 'poly' };
      };
      const top = surf(v.top, v.topZ, v.topD, v.topDtm), bot = surf(v.bot, v.botZ, v.botD, v.botDtm);
      checkpoint();
      sel.forEach((x, k) => {
        const so = SO.extrudeSolid(x.item.pts, top, bot, { step: +v.step || 0 });
        const nm = sel.length > 1 ? `${v.name || 'Solid'} ${k + 1} (str ${x.item.sn})` : (v.name || 'Solid');
        made.push({ ...addSolid(nm, so, SOLID_COLORS[(S.project.dtms.filter(d => d.solid).length) % SOLID_COLORS.length], { density: +v.density || null }), info: so.info });
      });
    }
  } catch (e) { toast('Gagal membuat solid: ' + e.message, 'error'); return null; }
  S.dirty = true; emit('changed');
  const warn = made.flatMap(m => [m.info.clamped ? `${m.d.name}: ${m.info.clamped} titik bawah > atas dijepit (maks ${fmt(m.info.thinMax, 2)} m)` : '', m.info.missing ? `${m.d.name}: ${m.info.missing} titik di luar DTM (pakai permukaan lain)` : '', !m.st.closed ? `${m.d.name}: solid tidak tertutup sempurna` : '']).filter(Boolean);
  const dens = +v.density || 0;
  toast(made.map(m => `${m.d.name}: ${fmt(m.st.volume, 2)} m³${dens ? ` ≈ ${fmt(m.st.volume * dens, 1)} t` : ''}`).join(' • ') + (warn.length ? ' — ' + warn.join('; ') : ''), warn.length ? 'warn' : 'ok');
  return made.map(m => m.d);
}

// ---------- ANALISA SOLID ----------
export async function analyzeSolid(id = null) {
  const all = S.project.dtms.filter(d => d.tris && d.tris.length);
  if (!all.length) { toast('Belum ada solid / DTM. Buat dengan DTM → Buat solid 3D…', 'warn'); return; }
  const sols = all.filter(d => d.solid);
  const pickIds = id == null ? null : [].concat(id).map(Number);
  const o0 = { bench: 5, ref: '', density: '', ...(() => { try { return JSON.parse(localStorage.getItem('mg-solid-an') || '{}'); } catch { return {}; } })() };
  const v = await form('Analisa solid', [
    { key: 'h', type: 'html', html: '<p class="muted">Menghitung volume tepat (teorema divergensi), tonase, luas permukaan, pusat massa, volume per jenjang, dan memeriksa apakah solid tertutup rapat. Solid Surpac (.dtm) yang dibuka sebagai DTM juga bisa dianalisa.</p>' },
    { key: 'ids', label: 'Solid', type: 'checklist', value: pickIds ? pickIds.map(String) : (sols.length ? sols.map(d => String(d.id)) : [String(all[0].id)]), options: all.map(d => ({ value: String(d.id), label: `${d.name}${d.solid ? '' : ' (permukaan)'}` })) },
    { key: 'density', label: 'Densitas (t/m³) — kosong = pakai densitas solid', type: 'number', value: o0.density },
    { key: 'bench', label: 'Tinggi jenjang untuk tabel per jenjang (m)', type: 'number', value: o0.bench },
    { key: 'ref', label: 'Elevasi acuan jenjang (m, kosong = otomatis)', type: 'number', value: o0.ref, hint: 'Mis. lantai jenjang 100 dengan tinggi 5 → batas 95, 100, 105, …' }
  ], { okText: 'Analisa', wide: true });
  if (!v) return;
  try { localStorage.setItem('mg-solid-an', JSON.stringify({ bench: v.bench, ref: v.ref, density: v.density })); } catch { }
  const list = all.filter(d => v.ids.includes(String(d.id)));
  if (!list.length) return;
  const res = list.map(d => {
    const st = SO.solidStats(d.pts, d.tris); const dens = +v.density > 0 ? +v.density : (+d.density > 0 ? +d.density : 0);
    const bt = SO.benchTable(d.pts, d.tris, { stats: st, bench: +v.bench || 5, ref: v.ref === '' || v.ref == null ? null : +v.ref, density: dens });
    return { d, st, dens, bt };
  });
  const f2 = (x) => fmt(x, 2), f3 = (x) => fmt(x, 3);
  let html = '';
  for (const r of res) {
    const s = r.st, b = s.bbox;
    const ok = validHTML(s);
    html += `<h4>${esc(r.d.name)}</h4><table class="rep">
      <tr><td>Volume</td><td><b>${f3(s.volume)} m³</b></td></tr>
      ${r.dens ? `<tr><td>Tonase (ρ ${f2(r.dens)} t/m³)</td><td><b>${f2(s.volume * r.dens)} t</b></td></tr>` : ''}
      <tr><td>Luas permukaan</td><td>${f2(s.surfaceArea)} m²</td></tr><tr><td>Luas proyeksi (plan)</td><td>${f2(s.planArea)} m²</td></tr>
      <tr><td>Elevasi min / maks (tebal)</td><td>${f2(b[2])} / ${f2(b[5])} (${f2(b[5] - b[2])} m)</td></tr>
      <tr><td>Kotak batas X / Y</td><td>${f2(b[0])} – ${f2(b[3])} / ${f2(b[1])} – ${f2(b[4])}</td></tr>
      <tr><td>Pusat massa X, Y, Z</td><td>${s.centroid.map(f2).join(', ')}</td></tr>
      <tr><td>Segitiga / titik</td><td>${s.nTris.toLocaleString(NUM, PLAIN)} / ${s.nPts.toLocaleString(NUM, PLAIN)}</td></tr>
      <tr><td>Validasi</td><td>${ok}${s.inverted ? '<br><span style="color:#f59e0b">Arah normal terbalik (diperbaiki otomatis dengan tombol Perbaiki)</span>' : ''}</td></tr></table>
      <table class="rep"><tr><th>Jenjang (m)</th><th>Volume (m³)</th>${r.dens ? '<th>Tonase (t)</th>' : ''}<th>%</th></tr>
      ${r.bt.rows.map(x => `<tr><td>${f2(x.from)} – ${f2(x.to)}</td><td>${f3(x.volume)}</td>${r.dens ? `<td>${f2(x.tonnes)}</td>` : ''}<td>${f2(100 * x.volume / (r.bt.total || 1))}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td><b>${f3(r.bt.total)}</b></td>${r.dens ? `<td><b>${f2(r.bt.tonnes)}</b></td>` : ''}<td>100</td></tr></table>`;
  }
  if (res.length > 1) {
    const tv = res.reduce((a, r) => a + r.st.volume, 0), tt = res.reduce((a, r) => a + (r.dens ? r.st.volume * r.dens : 0), 0);
    html = `<p><b>Total ${res.length} solid: ${f3(tv)} m³${tt ? ` • ${f2(tt)} t` : ''}</b></p>` + html;
  }
  S.report.unshift({ title: 'Analisa solid', rows: res.map(r => [r.d.name, `${f3(r.st.volume)} m³${r.dens ? ` / ${f2(r.st.volume * r.dens)} t` : ''}`]), time: new Date().toLocaleString(dateLoc()) }); emit('report');
  for (;;) {
    const inv = res.filter(r => r.st.inverted);
    const a = await message('Analisa solid', html, { wide: true, buttons: [...(inv.length ? [{ label: 'Perbaiki arah normal', value: 'fix' }] : []), ...(res.some(r => !r.d.solid && r.st.watertight) ? [{ label: 'Tandai sebagai solid', value: 'mark' }] : []), { label: 'Periksa & tandai tepi', value: 'check' }, ...(res.some(r => !r.st.closed) ? [{ label: 'Perbaiki solid…', value: 'repair' }] : []), { label: 'CSV', value: 'csv' }, { label: 'Tutup', primary: true, value: true }] });
    if (a === 'fix') { checkpoint(); for (const r of inv) { r.d = replaceDTM(r.d, { tris: SO.flipSolid(r.d.tris) }); r.st = SO.solidStats(r.d.pts, r.d.tris); } emit('changed'); toast('Arah normal diperbaiki', 'ok'); html = html.replace(/<br><span style="color:#f59e0b">Arah normal terbalik[^<]*<\/span>/g, ''); continue; }
    if (a === 'mark') { checkpoint(); for (const r of res) if (!r.d.solid && r.st.watertight) r.d = replaceDTM(r.d, { solid: 'solid', style: solidStyle((r.d.style && r.d.style.single) || '#f59e0b') }); emit('changed'); toast('Ditandai sebagai solid (tidak lagi dipakai sebagai permukaan)', 'ok'); continue; }
    if (a === 'check') return checkSolids(res.map(r => r.d.id));
    if (a === 'repair') return repairSolids(res.map(r => r.d.id));
    if (a === 'csv') {
      const q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
      const L = [['Solid', 'Dari', 'Sampai', 'Volume_m3', 'Tonase_t'].map(q).join(',')];
      for (const r of res) { for (const x of r.bt.rows) L.push([r.d.name, x.from.toFixed(3), x.to.toFixed(3), x.volume.toFixed(3), x.tonnes == null ? '' : x.tonnes.toFixed(2)].map(q).join(',')); L.push([r.d.name, 'TOTAL', '', r.st.volume.toFixed(3), r.dens ? (r.st.volume * r.dens).toFixed(2) : ''].map(q).join(',')); }
      const text = L.join('\r\n') + '\r\n';
      if (api) await api.saveFile({ defaultPath: 'analisa_solid.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], text });
      else { const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([text])); el.download = 'analisa_solid.csv'; el.click(); }
      continue;
    }
    return res;
  }
}

// ================= HELPER =================
export const solids = () => S.project.dtms.filter(d => d.solid && d.tris && d.tris.length);
const meshes = () => S.project.dtms.filter(d => d.tris && d.tris.length);
export const nextColor = (k = 0) => SOLID_COLORS[(solids().length + k) % SOLID_COLORS.length];
const f2 = (x) => fmt(x, 2), f3 = (x) => fmt(x, 3);
// ganti objek DTM (bukan mengubah isinya) supaya Ctrl+Z bisa mengembalikan
function replaceDTM(d, patch) {
  const i = S.project.dtms.indexOf(d); const nd = { ...d, ...patch };
  if (nd.source && nd.source.auto !== false && (patch.tris || patch.pts)) nd.source = { ...nd.source, auto: false };
  if (i >= 0) S.project.dtms[i] = nd; return nd;
}
export function validHTML(s) {
  if (s.closed) return '<span style="color:#22c55e">✔ tertutup rapat — volume valid</span>';
  if (s.watertight) return `<span style="color:#22c55e">✔ tertutup rapat — volume valid</span><br><span class="muted small">${s.nonManifold} sisi bersinggungan (dua bagian solid bersentuhan pada satu garis, mis. di garis nol cut/fill)</span>`;
  return `<span style="color:#f59e0b">⚠ belum tertutup: ${s.openEdges} sisi terbuka${s.nonManifold ? `, ${s.nonManifold} sisi bercabang` : ''}${s.flippedEdges ? `, ${s.flippedEdges} arah tidak konsisten` : ''} — volume hanya perkiraan. Gunakan <b>Perbaiki solid</b>.</span>`;
}
const statusText = (s) => s.closed || s.watertight ? 'tertutup' : `terbuka (${s.openEdges} sisi)`;
export const solidOpts = (list) => list.map(d => ({ value: String(d.id), label: `${d.name}${d.solid ? '' : ' (permukaan)'}` }));
export const pickedSolidIds = () => { const vis = solids().filter(d => d.visible); return (vis.length ? vis : solids()).map(d => String(d.id)); };
const tick = () => new Promise(r => setTimeout(r, 30));

// ================= SOLID DI ANTARA 2 PERMUKAAN (2 SITUASI) =================
export async function solidBetweenDialog() {
  const dts = surfaces();
  if (!dts.length) { toast('Butuh minimal 1 DTM permukaan (topo / desain)', 'warn'); return null; }
  const o0 = { a: String(dts[0].id), b: String((dts[1] || dts[0]).id), mode: dts.length > 1 ? 'dtm' : 'elev', elev: 0, out: 'both', ca: '#ef4444', cb: '#3b82f6', density: '', ...(() => { try { return JSON.parse(localStorage.getItem('mg-solid-2dtm') || '{}'); } catch { return {}; } })() };
  if (!getDTM(+o0.a) || getDTM(+o0.a).solid) o0.a = String(dts[0].id);
  if (!getDTM(+o0.b) || getDTM(+o0.b).solid || o0.b === o0.a) o0.b = String((dts.find(d => String(d.id) !== o0.a) || dts[0]).id);
  const dOpts = dts.map(d => ({ value: String(d.id), label: d.name }));
  const bopts = boundaryChoices(); const selKey = bopts.find(x => x.value === 'sel') ? 'sel' : '';
  const v = await form('Solid di antara 2 permukaan (2 situasi)', [
    { key: 'h', type: 'html', html: '<p class="muted">Membuat solid tertutup dari ruang di antara dua permukaan — mis. <b>topo lama vs topo baru</b> (galian & timbunan antar periode), <b>topo vs desain pit</b>, <b>DTM stockpile vs dasar</b>, atau satu DTM ke <b>elevasi datar</b>. Sisi atas solid = permukaan yang lebih tinggi, sisi bawah = yang lebih rendah, dinding tegak di batas. Volume solid sama persis dengan hitungan volume eksak.</p>' },
    { key: 'a', label: 'Permukaan 1 (situasi 1)', type: 'select', value: o0.a, options: dOpts },
    { key: 'mode', label: 'Dibandingkan dengan', type: 'select', value: o0.mode, options: [{ value: 'dtm', label: 'Permukaan 2 (DTM lain / situasi 2)' }, { value: 'elev', label: 'Elevasi datar' }] },
    { key: 'b', label: 'Permukaan 2 (situasi 2)', type: 'select', value: o0.b, options: dOpts, show: x => x.mode === 'dtm' },
    { key: 'elev', label: 'Elevasi (m)', type: 'number', value: o0.elev, step: 'any', show: x => x.mode === 'elev' },
    { key: 'bnd', label: 'Batas', type: 'select', value: selKey, options: bopts, hint: 'Tanpa batas = seluruh area tempat kedua permukaan saling tumpang. Tiap segmen batas menjadi solid sendiri.' },
    { key: 'out', label: 'Solid yang dibuat', type: 'select', value: o0.out, options: [
      { value: 'both', label: 'Keduanya, terpisah: bagian P1 di atas P2 dan bagian P1 di bawah P2' },
      { value: 'above', label: 'Hanya bagian P1 di atas P2 (mis. galian bila P1 = topo lama)' },
      { value: 'below', label: 'Hanya bagian P1 di bawah P2 (mis. timbunan bila P1 = topo lama)' }] },
    { key: 'ca', label: 'Warna solid "P1 di atas P2"', type: 'color', value: o0.ca, show: x => x.out !== 'below' },
    { key: 'cb', label: 'Warna solid "P1 di bawah P2"', type: 'color', value: o0.cb, show: x => x.out !== 'above' },
    { key: 'name', label: 'Nama dasar solid', value: '' , hint: 'Kosong = otomatis dari nama permukaan.' },
    { key: 'density', label: 'Densitas untuk tonase (t/m³, kosong = tanpa)', type: 'number', value: o0.density, step: 'any' }
  ], { okText: 'Buat solid', wide: true });
  if (!v) return null;
  try { localStorage.setItem('mg-solid-2dtm', JSON.stringify({ a: v.a, b: v.b, mode: v.mode, elev: v.elev, out: v.out, ca: v.ca, cb: v.cb, density: v.density })); } catch { }
  const A = getDTM(+v.a); if (!A) { toast('Pilih permukaan 1', 'warn'); return null; }
  let B, bName;
  if (v.mode === 'elev') { if (!isFinite(+v.elev)) { toast('Isi elevasi', 'warn'); return null; } B = +v.elev; bName = trS(`elevasi ${fmt(B, 2)}`); }
  else { B = getDTM(+v.b); if (!B) { toast('Pilih permukaan 2', 'warn'); return null; } if (B === A) { toast('Permukaan 1 dan 2 tidak boleh sama', 'warn'); return null; } bName = B.name; }
  const bnds = resolveBoundaries(v.bnd) || [null];
  toast('Membuat solid (perpotongan segitiga kedua permukaan)…'); await tick();
  const base = v.name || `${A.name} vs ${bName}`, dens = +v.density > 0 ? +v.density : null;
  const made = []; let empty = 0;
  try {
    const results = bnds.map(b => ({ b, r: SO.solidBetween(A, B, { boundary: b ? b.pts : null }) }));
    checkpoint();
    results.forEach(({ b, r }, k) => {
      const suf = bnds.length > 1 ? ` (${trS(`batas ${k + 1}`)})` : '';
      for (const [key, lbl, col] of [['above', 'P1 di atas P2', v.ca], ['below', 'P1 di bawah P2', v.cb]]) {
        if (v.out !== 'both' && v.out !== key) continue;
        const so = r[key]; if (!so || !(so.stats.volume > 1e-9)) { empty++; continue; }
        const d = addDTM(`${base} — ${trS(lbl)}${suf}`, so.pts, so.tris);
        d.solid = 'solid'; d.style = solidStyle(col); if (dens) d.density = dens;
        d.between = { a: A.name, b: bName, part: key };
        made.push({ d, st: so.stats, exact: key === 'above' ? r.volume.cut : r.volume.fill });
      }
    });
  } catch (e) { toast('Gagal membuat solid: ' + e.message, 'error'); return null; }
  if (!made.length) { toast(empty ? 'Tidak ada bagian dengan ketebalan — kedua permukaan berimpit / tidak tumpang di batas ini' : 'Tidak ada solid yang dibuat', 'warn'); return null; }
  S.dirty = true; emit('changed');
  const rows = made.map(m => `<tr><td>${esc(m.d.name)}</td><td class="n"><b>${f3(m.st.volume)}</b></td>${dens ? `<td class="n">${f2(m.st.volume * dens)}</td>` : ''}<td class="n">${f2(m.st.planArea)}</td><td class="n">${f2(m.st.bbox[5] - m.st.bbox[2])}</td><td>${validHTML(m.st)}</td></tr>`).join('');
  const html = `<p>Permukaan 1: <b>${esc(A.name)}</b> • Permukaan 2: <b>${esc(bName)}</b></p><table class="rep"><tr><th>Solid</th><th>Volume (m³)</th>${dens ? '<th>Tonase (t)</th>' : ''}<th>Luas plan (m²)</th><th>Tebal maks (m)</th><th>Status</th></tr>${rows}</table>
    <p class="muted small">Volume solid dihitung dari mesh tertutup (teorema divergensi) dan sama dengan volume eksak cut / fill antar permukaan (${made.map(m => `${f3(m.exact)} m³`).join(' / ')}). Solid tampil di daftar Permukaan; klik dengan alat Identifikasi untuk melihat volumenya.</p>`;
  S.report.unshift({ title: 'Solid antara 2 permukaan', rows: made.map(m => [m.d.name, `${f3(m.st.volume)} m³${dens ? ` / ${f2(m.st.volume * dens)} t` : ''}`]), time: new Date().toLocaleString(dateLoc()) }); emit('report');
  const a = await message('Solid dibuat', html, { wide: true, buttons: [{ label: 'Laporan lengkap (per jenjang)…', value: 'an' }, { label: 'Tutup', primary: true, value: true }] });
  if (a === 'an') await analyzeSolid(made.map(m => m.d.id));
  return made.map(m => m.d);
}

// ================= PERIKSA & TANDAI TEPI =================
export async function checkSolids(ids = null) {
  const all = meshes(); if (!all.length) { toast('Belum ada solid / DTM', 'warn'); return; }
  let list;
  if (ids) list = all.filter(d => ids.map(Number).includes(d.id));
  else {
    const v = await form('Periksa solid', [
      { key: 'h', type: 'html', html: '<p class="muted">Memeriksa apakah solid tertutup rapat (syarat volume valid): sisi terbuka (lubang), sisi bercabang, arah normal tidak konsisten, segitiga merosot. Sisi bermasalah bisa ditandai sebagai string di layer analisa untuk diperiksa / diedit.</p>' },
      { key: 'ids', label: 'Solid', type: 'checklist', value: solids().length ? pickedSolidIds() : [String(all[0].id)], options: solidOpts(all) }
    ], { okText: 'Periksa', wide: true });
    if (!v) return; list = all.filter(d => v.ids.includes(String(d.id)));
  }
  if (!list.length) return;
  const res = list.map(d => ({ d, st: SO.solidStats(d.pts, d.tris), open: SO.openEdgeLoops(d.pts, d.tris, 'open'), nm: SO.openEdgeLoops(d.pts, d.tris, 'nonmanifold') }));
  const html = `<table class="rep"><tr><th>Solid</th><th>Segitiga</th><th>Sisi terbuka</th><th>Sisi bercabang</th><th>Arah tidak konsisten</th><th>Segitiga merosot</th><th>Volume (m³)</th><th>Status</th></tr>${res.map(r => `<tr><td>${esc(r.d.name)}</td><td class="n">${r.st.nTris.toLocaleString(NUM, PLAIN)}</td><td class="n">${r.st.openEdges}</td><td class="n">${r.st.nonManifold}</td><td class="n">${r.st.flippedEdges}</td><td class="n">${r.st.degenerate}</td><td class="n">${f3(r.st.volume)}</td><td>${validHTML(r.st)}</td></tr>`).join('')}</table>
    <p class="muted small">Tandai di peta: sisi terbuka = string 1 (merah), sisi bercabang = string 2 (oranye) di layer baru "Analisa — tepi solid".</p>`;
  const bad = res.some(r => r.open.length || r.nm.length), notClosed = res.some(r => !r.st.closed);
  const a = await message('Periksa solid', html, { wide: true, buttons: [...(bad ? [{ label: 'Tandai di peta', value: 'mark' }] : []), ...(notClosed ? [{ label: 'Perbaiki solid…', value: 'fix' }] : []), { label: 'Tutup', primary: true, value: true }] });
  if (a === 'mark') {
    checkpoint();
    const ly = addLayer('Analisa — tepi solid'); ly.color = '#f43f5e';
    let n = 0;
    for (const r of res) {
      for (const L of r.open) { addItem(ly, { type: 'line', sn: 1, closed: L.closed, style: { color: '#ef4444', width: 3 }, pts: L.pts.map(p => [p[0], p[1], p[2], 'TERBUKA ' + r.d.name]) }); n++; }
      for (const L of r.nm) { addItem(ly, { type: 'line', sn: 2, closed: L.closed, style: { color: '#f59e0b', width: 3 }, pts: L.pts.map(p => [p[0], p[1], p[2], 'BERCABANG ' + r.d.name]) }); n++; }
    }
    emit('changed'); toast(`${n} rangkaian sisi ditandai di layer "${ly.name}"`, 'ok');
  }
  if (a === 'fix') return repairSolids(list.map(d => d.id));
  return res;
}

// ================= PERBAIKI =================
export async function repairSolids(ids = null) {
  const all = meshes(); if (!all.length) { toast('Belum ada solid / DTM', 'warn'); return; }
  const v = await form('Perbaiki solid', [
    { key: 'h', type: 'html', html: '<p class="muted">Perbaikan otomatis (bisa dibatalkan dengan Ctrl+Z): <b>1)</b> satukan titik kembar (≤ toleransi), <b>2)</b> buang segitiga merosot & kembar, segitiga dinding dalam yang berhadapan, <b>3)</b> samakan arah normal antar segitiga & arahkan ke luar, <b>4)</b> tutup lubang (sisi terbuka) dengan segitiga baru. Bentuk solid tidak digeser.</p>' },
    { key: 'ids', label: 'Solid', type: 'checklist', value: ids ? ids.map(String) : (solids().length ? pickedSolidIds() : [String(all[0].id)]), options: solidOpts(all) },
    { key: 'tol', label: 'Toleransi titik kembar (m)', type: 'number', value: 0.0001, step: 'any', hint: 'Titik yang jaraknya ≤ toleransi dianggap satu titik. Solid yang sudah tertutup rapat tidak diubah.' },
    { key: 'fill', label: 'Tutup lubang (sisi terbuka)', type: 'checkbox', value: true },
    { key: 'maxEdges', label: 'Lubang maksimal (jumlah sisi, 0 = semua)', type: 'number', value: 0, show: x => x.fill, hint: 'Batasi bila hanya lubang kecil yang ingin ditutup; lubang besar biasanya tanda solid belum lengkap.' }
  ], { okText: 'Perbaiki', wide: true });
  if (!v) return;
  const list = all.filter(d => v.ids.includes(String(d.id))); if (!list.length) return;
  toast('Memperbaiki solid…'); await tick();
  checkpoint();
  const rows = [];
  for (const d of list) {
    const before = SO.solidStats(d.pts, d.tris);
    if (before.watertight && !before.inverted) { rows.push({ d, before, after: before, log: null }); continue; }   // sudah tertutup: tidak diubah
    const r = SO.repairSolid(d.pts, d.tris, { tol: +v.tol > 0 ? +v.tol : 1e-6, fill: !!v.fill, maxEdges: +v.maxEdges || 0 });
    const nd = replaceDTM(d, { pts: r.pts, tris: r.tris });
    if (r.stats.watertight && !nd.solid) { nd.solid = 'solid'; nd.style = solidStyle((d.style && d.style.single) || nextColor()); }
    rows.push({ d: nd, before, after: r.stats, log: r.log });
  }
  emit('changed');
  const html = `<table class="rep"><tr><th>Solid</th><th>Titik disatukan</th><th>Segitiga dibuang</th><th>Lubang ditutup</th><th>Volume sebelum → sesudah (m³)</th><th>Status</th></tr>${rows.map(x => !x.log ? `<tr><td>${esc(x.d.name)}</td><td colspan="3" class="muted">sudah tertutup rapat — tidak diubah</td><td class="n">${f3(x.before.volume)}</td><td>${validHTML(x.after)}</td></tr>` : `<tr><td>${esc(x.d.name)}</td><td class="n">${x.log.merged}</td><td class="n">${x.log.degenerate + x.log.duplicate + x.log.internal}</td><td class="n">${x.log.holes}${x.log.holesSkipped ? ` (+${x.log.holesSkipped} dilewati)` : ''}</td><td class="n">${f3(x.before.volume)} → <b>${f3(x.after.volume)}</b></td><td>${validHTML(x.after)}</td></tr>`).join('')}</table>`;
  await message('Hasil perbaikan solid', html, { wide: true });
  return rows;
}

// ================= GABUNG & PISAH =================
export async function mergeSolids() {
  const all = solids(); if (all.length < 2) { toast('Butuh minimal 2 solid', 'warn'); return; }
  const v = await form('Gabung solid', [
    { key: 'h', type: 'html', html: '<p class="muted">Beberapa solid digabung menjadi satu objek (mis. badan bijih per blok → satu solid). Sisi yang saling berhimpit di antara solid yang bersentuhan dibuang sehingga hasilnya tetap tertutup.</p>' },
    { key: 'ids', label: 'Solid yang digabung', type: 'checklist', value: pickedSolidIds(), options: solidOpts(all) },
    { key: 'name', label: 'Nama solid gabungan', value: 'Solid gabungan' },
    { key: 'del', label: 'Hapus solid asal setelah digabung', type: 'checkbox', value: true }
  ], { okText: 'Gabung', wide: true });
  if (!v) return;
  const list = all.filter(d => v.ids.includes(String(d.id))); if (list.length < 2) { toast('Pilih minimal 2 solid', 'warn'); return; }
  const m = SO.mergeMeshes(list); const w = SO.weldMesh(m.pts, m.tris, 1e-6); const o = SO.orientMesh(w.pts, w.tris);
  checkpoint();
  if (v.del) S.project.dtms = S.project.dtms.filter(d => !list.includes(d));
  const d = addDTM(v.name || 'Solid gabungan', w.pts, o.tris); d.solid = 'solid'; d.style = solidStyle(dtmStyle(list[0]).single); const dens = list.find(x => +x.density > 0); if (dens) d.density = dens.density;
  emit('changed');
  const st = SO.solidStats(d.pts, d.tris), sum = list.reduce((a, x) => a + SO.solidStats(x.pts, x.tris).volume, 0);
  toast(`"${d.name}": ${f3(st.volume)} m³ (jumlah asal ${f3(sum)} m³)${st.watertight ? '' : ' — belum tertutup, gunakan Perbaiki solid'}`, st.watertight ? 'ok' : 'warn');
  return d;
}
export async function splitSolid() {
  const all = meshes(); if (!all.length) { toast('Belum ada solid', 'warn'); return; }
  const v = await form('Pisah solid per bagian', [
    { key: 'h', type: 'html', html: '<p class="muted">Solid yang terdiri dari beberapa bagian terpisah (tidak saling bersambung) dipecah menjadi solid sendiri-sendiri, mis. hasil solid cut/fill yang berupa banyak "pulau", supaya volume tiap bagian bisa dilihat.</p>' },
    { key: 'id', label: 'Solid', type: 'select', value: pickedSolidIds()[0] || String(all[0].id), options: solidOpts(all) },
    { key: 'min', label: 'Abaikan bagian dengan volume < (m³)', type: 'number', value: 0, step: 'any' },
    { key: 'del', label: 'Hapus solid asal', type: 'checkbox', value: true }
  ], { okText: 'Pisah', wide: true });
  if (!v) return;
  const d = getDTM(+v.id); if (!d) return;
  const parts = SO.meshComponents(d.pts, d.tris).map(p => ({ ...p, st: SO.solidStats(p.pts, p.tris) })).filter(p => p.st.volume >= (+v.min || 0)).sort((a, b) => b.st.volume - a.st.volume);
  if (parts.length < 2) { toast(parts.length ? 'Solid ini hanya satu bagian' : 'Tidak ada bagian di atas batas volume', 'warn'); return; }
  checkpoint();
  if (v.del) S.project.dtms = S.project.dtms.filter(x => x !== d);
  const col = dtmStyle(d).single;
  parts.forEach((p, k) => { const nd = addDTM(`${d.name} — ${trS(`bagian ${k + 1}`)}`, p.pts, p.tris); nd.solid = d.solid || 'solid'; nd.style = solidStyle(k === 0 ? col : SOLID_COLORS[k % SOLID_COLORS.length]); if (d.density) nd.density = d.density; });
  emit('changed');
  toast(`${parts.length} bagian: ${parts.slice(0, 6).map((p, k) => `#${k + 1} ${f2(p.st.volume)} m³`).join(', ')}${parts.length > 6 ? ', …' : ''}`, 'ok');
}

// ================= TAMPILAN =================
export function solidLook(mode) {
  const list = solids(); if (!list.length) { toast('Belum ada solid', 'warn'); return; }
  for (const d of list) {
    const st = dtmStyle(d);
    d.style = mode === 'xray' ? { ...st, color: 'faces', opacity: 0.35, outline: true, faces: true } : { ...solidStyle(st.single), edges: st.edges, edgeColor: st.edgeColor, edgeOpacity: st.edgeOpacity };
  }
  S.dirty = true; emit('visual');
  toast(mode === 'xray' ? 'Solid tembus pandang (x-ray) — garis tepi tetap tampil' : 'Solid padat: sisi atas terang, samping sedang, bawah gelap + garis tepi', 'ok');
}

// ================= BOOLEAN =================
const OPINFO = {
  intersect: { title: 'Irisan solid (A ∩ B)', sym: '∩', verb: 'Iris', desc: 'Bagian yang berada di dalam A <b>dan</b> di dalam B. Contoh: solid bijih ∩ solid desain pit = bijih yang tertambang oleh desain.', name: (a, b) => `${a} ∩ ${b}` },
  subtract: { title: 'Kurangi solid (A − B)', sym: '−', verb: 'Kurangi', desc: 'A dikurangi bagian yang masuk ke B. Contoh: bijih − solid sudah ditambang = sisa cadangan; desain disposal − timbunan yang sudah ada = sisa kapasitas.', name: (a, b) => `${a} − ${b}` },
  union: { title: 'Gabung solid (A ∪ B)', sym: '∪', verb: 'Gabung', desc: 'A dan B menjadi satu solid; bagian yang saling tumpang dihitung sekali (beda dengan "Gabung beberapa solid" yang hanya menyatukan objek).', name: (a, b) => `${a} ∪ ${b}` }
};
const BOOL_COLOR = { intersect: '#a855f7', subtract: '#14b8a6', union: '#f59e0b' };
const sols2 = () => meshes().filter(d => d.solid || SO.statsCached(d).watertight);
export async function booleanDialog(op = 'intersect') {
  const list = sols2(); if (list.length < 2) { toast('Butuh minimal 2 solid tertutup (buat lewat menu Solid)', 'warn'); return null; }
  const info = OPINFO[op]; const o0 = (() => { try { return JSON.parse(localStorage.getItem('mg-solid-bool') || '{}'); } catch { return {}; } })();
  const ids = list.map(d => String(d.id)), vis = pickedSolidIds().filter(x => ids.includes(x));
  const aId = ids.includes(o0.a) ? o0.a : (vis[0] || ids[0]), bId = ids.includes(o0.b) && o0.b !== aId ? o0.b : (ids.find(x => x !== aId));
  const opts = list.map(d => ({ value: String(d.id), label: `${d.name} — ${f2(SO.statsCached(d).volume)} m³` }));
  const v = await form(info.title, [
    { key: 'h', type: 'html', html: `<p class="muted">${info.desc} Hasilnya solid baru yang tertutup rapat; solid asal tidak diubah (kecuali dipilih untuk disembunyikan). Dihitung dengan mesin boolean Manifold (juga dipakai OpenSCAD & Blender) — sisi yang berimpit persis ditangani tanpa toleransi.</p>` },
    { key: 'op', label: 'Operasi', type: 'select', value: op, options: Object.entries(OPINFO).map(([k, x]) => ({ value: k, label: `${x.verb}: A ${x.sym} B` })) },
    { key: 'a', label: 'Solid A', type: 'select', value: aId, options: opts },
    { key: 'b', label: 'Solid B', type: 'select', value: bId, options: opts },
    { key: 'name', label: 'Nama solid hasil (kosong = otomatis)', value: '' },
    { key: 'color', label: 'Warna solid hasil', type: 'color', value: o0['color_' + op] || BOOL_COLOR[op] },
    { key: 'density', label: 'Densitas untuk tonase (t/m³, kosong = dari solid A)', type: 'number', value: '', step: 'any' },
    { key: 'hide', label: 'Sembunyikan solid A & B setelah selesai', type: 'checkbox', value: o0.hide !== false }
  ], { okText: 'Hitung', wide: true });
  if (!v) return null;
  try { localStorage.setItem('mg-solid-bool', JSON.stringify({ ...o0, a: v.a, b: v.b, ['color_' + v.op]: v.color, hide: v.hide })); } catch { }
  const A = getDTM(+v.a), B = getDTM(+v.b), I = OPINFO[v.op];
  if (!A || !B) return null; if (A === B) { toast('Solid A dan B harus berbeda', 'warn'); return null; }
  toast(`${I.verb} solid… (mesin boolean)`); await tick();
  let r;
  try { r = await BO.solidBoolean(A, B, v.op, { nameA: `"${A.name}"`, nameB: `"${B.name}"` }); }
  catch (e) { const a2 = await message('Boolean gagal', `<p>${esc(e.message)}</p><p class="muted">Solid yang belum tertutup rapat bisa diperbaiki dengan <b>Perbaiki solid</b>, atau periksa dulu dengan <b>Periksa solid</b>.</p>`, { buttons: [{ label: 'Perbaiki solid…', value: 'fix' }, { label: 'Tutup', primary: true, value: true }] }); if (a2 === 'fix') return repairSolids([A.id, B.id]); return null; }
  const dens = +v.density > 0 ? +v.density : (+A.density > 0 ? +A.density : null);
  const empty = !(r.stats.volume > 1e-9);
  let d = null;
  if (!empty) {
    checkpoint();
    d = addDTM(v.name || I.name(A.name, B.name), r.pts, r.tris); d.solid = 'solid'; d.style = solidStyle(v.color); if (dens) d.density = dens;
    d.boolean = { op: v.op, a: A.name, b: B.name };
    if (v.hide) { A.visible = false; B.visible = false; }
    S.dirty = true; emit('changed');
  }
  const c = r.check;
  const html = `<table class="rep"><tr><td>Solid A</td><td>${esc(A.name)}</td><td class="n">${f3(c.vA)} m³</td></tr><tr><td>Solid B</td><td>${esc(B.name)}</td><td class="n">${f3(c.vB)} m³</td></tr>
    <tr><td><b>Hasil A ${I.sym} B</b></td><td>${empty ? '<i>kosong — kedua solid tidak beririsan</i>' : esc(d.name)}</td><td class="n"><b>${f3(r.stats.volume)} m³</b>${dens && !empty ? `<br>${f2(r.stats.volume * dens)} t` : ''}</td></tr>
    <tr><td>Irisan A ∩ B</td><td></td><td class="n">${f3(c.vI)} m³</td></tr><tr><td>A − B</td><td></td><td class="n">${f3(c.vAminusB)} m³</td></tr><tr><td>Gabungan A ∪ B</td><td></td><td class="n">${f3(c.vU)} m³</td></tr>
    <tr><td>Uji volume</td><td colspan="2">${c.ok ? '<span style="color:#22c55e">✔</span>' : '<span style="color:#f59e0b">⚠</span>'} V(A) + V(B) = V(A ∪ B) + V(A ∩ B) — selisih ${fmt(c.err, 6)} m³</td></tr>
    ${empty ? '' : `<tr><td>Status hasil</td><td colspan="2">${validHTML(r.stats)}</td></tr>`}</table>`;
  S.report.unshift({ title: I.title, rows: [[`A: ${A.name}`, `${f3(c.vA)} m³`], [`B: ${B.name}`, `${f3(c.vB)} m³`], [`Hasil A ${I.sym} B`, `${f3(r.stats.volume)} m³`]], time: new Date().toLocaleString(dateLoc()) }); emit('report');
  await message(I.title, html, { wide: true });
  return d;
}

// ================= BELAH SOLID DENGAN DTM / ELEVASI =================
export async function splitSolidDialog() {
  const list = sols2(); if (!list.length) { toast('Belum ada solid tertutup', 'warn'); return null; }
  const dts = surfaces();
  const o0 = (() => { try { return JSON.parse(localStorage.getItem('mg-solid-splitby') || '{}'); } catch { return {}; } })();
  const ids = list.map(d => String(d.id)), vis = pickedSolidIds().filter(x => ids.includes(x));
  const v = await form('Belah solid dengan permukaan / elevasi', [
    { key: 'h', type: 'html', html: '<p class="muted">Solid dibelah menjadi bagian <b>di atas</b> dan <b>di bawah</b> sebuah permukaan DTM (mis. bijih di atas / di bawah topo terbaru = sudah / belum tertambang) atau sebuah elevasi datar (mis. per lantai jenjang). Volume kedua bagian = volume solid asal.</p>' },
    { key: 'id', label: 'Solid', type: 'select', value: vis[0] || ids[0], options: list.map(d => ({ value: String(d.id), label: `${d.name} — ${f2(SO.statsCached(d).volume)} m³` })) },
    { key: 'by', label: 'Dibelah dengan', type: 'select', value: dts.length ? (o0.by || 'dtm') : 'elev', options: [...(dts.length ? [{ value: 'dtm', label: 'Permukaan DTM' }] : []), { value: 'elev', label: 'Elevasi datar' }] },
    { key: 'dtm', label: 'Permukaan', type: 'select', value: dts.some(d => String(d.id) === o0.dtm) ? o0.dtm : String(dts[0]?.id || ''), options: dts.map(d => ({ value: String(d.id), label: d.name })), show: x => x.by === 'dtm' },
    { key: 'z', label: 'Elevasi (m)', type: 'number', value: o0.z ?? '', step: 'any', show: x => x.by === 'elev' },
    { key: 'out', label: 'Bagian yang dibuat', type: 'select', value: o0.out || 'both', options: [{ value: 'both', label: 'Keduanya (di atas & di bawah)' }, { value: 'above', label: 'Hanya bagian di atas' }, { value: 'below', label: 'Hanya bagian di bawah' }] },
    { key: 'ca', label: 'Warna bagian atas', type: 'color', value: o0.ca || '#f97316', show: x => x.out !== 'below' },
    { key: 'cb', label: 'Warna bagian bawah', type: 'color', value: o0.cb || '#22c55e', show: x => x.out !== 'above' },
    { key: 'hide', label: 'Sembunyikan solid asal', type: 'checkbox', value: o0.hide !== false }
  ], { okText: 'Belah', wide: true });
  if (!v) return null;
  try { localStorage.setItem('mg-solid-splitby', JSON.stringify({ by: v.by, dtm: v.dtm, z: v.z, out: v.out, ca: v.ca, cb: v.cb, hide: v.hide })); } catch { }
  const A = getDTM(+v.id); if (!A) return null;
  let r, label;
  toast('Membelah solid…'); await tick();
  try {
    if (v.by === 'elev') { if (v.z === '' || !isFinite(+v.z)) { toast('Isi elevasi', 'warn'); return null; } r = await BO.splitByElevation(A, +v.z); label = trS(`elevasi ${fmt(+v.z, 2)}`); }
    else { const D = getDTM(+v.dtm); if (!D) { toast('Pilih permukaan', 'warn'); return null; } r = await BO.splitByDTM(A, D); label = D.name; }
  } catch (e) { toast('Gagal membelah: ' + e.message, 'error'); return null; }
  const st0 = SO.statsCached(A), made = [];
  const okPart = (x) => x && x.stats.volume > 1e-9;
  checkpoint();
  for (const [k, lbl, col] of [['above', 'di atas', v.ca], ['below', 'di bawah', v.cb]]) {
    if (v.out !== 'both' && v.out !== k) continue; const x = r[k]; if (!okPart(x)) continue;
    const d = addDTM(`${A.name} — ${trS(lbl)} ${label}`, x.pts, x.tris); d.solid = 'solid'; d.style = solidStyle(col); if (A.density) d.density = A.density; made.push({ d, st: x.stats, k });
  }
  if (made.length && v.hide) A.visible = false;
  if (made.length) { S.dirty = true; emit('changed'); }
  const va = okPart(r.above) ? r.above.stats.volume : 0, vb = okPart(r.below) ? r.below.stats.volume : 0, dn = +A.density > 0 ? +A.density : 0;
  const html = `<p>Solid <b>${esc(A.name)}</b> dibelah dengan <b>${esc(label)}</b>.</p><table class="rep"><tr><th>Bagian</th><th>Volume (m³)</th>${dn ? '<th>Tonase (t)</th>' : ''}<th>%</th></tr>
    <tr><td>Di atas</td><td class="n"><b>${f3(va)}</b></td>${dn ? `<td class="n">${f2(va * dn)}</td>` : ''}<td class="n">${f2(100 * va / (st0.volume || 1))}</td></tr>
    <tr><td>Di bawah</td><td class="n"><b>${f3(vb)}</b></td>${dn ? `<td class="n">${f2(vb * dn)}</td>` : ''}<td class="n">${f2(100 * vb / (st0.volume || 1))}</td></tr>
    <tr><td>Jumlah / solid asal</td><td class="n">${f3(va + vb)} / ${f3(st0.volume)}</td>${dn ? '<td></td>' : ''}<td class="n">${Math.abs(va + vb - st0.volume) <= 1e-6 * Math.max(1, st0.volume) ? '<span style="color:#22c55e">✔</span>' : '<span style="color:#f59e0b">⚠</span>'}</td></tr></table>
    ${r.outside ? `<p class="muted small" style="color:#f59e0b">⚠ ${r.outside} titik solid berada di luar jangkauan permukaan "${esc(label)}" — bagian itu dihitung sebagai "di bawah".</p>` : ''}${r.noOverlap ? '<p class="muted small">Permukaan tidak tumpang dengan solid — seluruh solid dihitung di bawah.</p>' : ''}`;
  S.report.unshift({ title: 'Belah solid', rows: [[`${A.name} di atas ${label}`, `${f3(va)} m³`], [`${A.name} di bawah ${label}`, `${f3(vb)} m³`]], time: new Date().toLocaleString(dateLoc()) }); emit('report');
  await message('Belah solid', html, { wide: true });
  return made.map(m => m.d);
}
