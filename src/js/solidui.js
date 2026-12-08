// MineGeo - SOLID: dialog buat solid (ekstrusi polygon / loft antar polygon) & analisa solid (volume, tonase,
// per jenjang, validasi). Perhitungan ada di solid.js (murni & teruji); di sini hanya UI.
import { S, emit, addDTM, getDTM, checkpoint, selItems } from './state.js';
import { TinIndex } from './geom.js';
import { DTM_DEFAULT } from './dtmstyle.js';
import * as SO from './solid.js';
import { toast, esc, form, message, fmt } from './ui.js';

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

function addSolid(name, so, color, extra = {}) {
  const st = SO.solidStats(so.pts, so.tris);
  const tris = st.inverted ? SO.flipSolid(so.tris) : so.tris;
  const d = addDTM(name, so.pts, tris);
  d.solid = 'solid'; d.style = { ...DTM_DEFAULT, color: 'single', single: color, shade: true, flat: true, opacity: 0.75, edges: false };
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
  const zmin = zs.length ? Math.min(...zs) : 0;
  const dOpts = dts.map(d => ({ value: String(d.id), label: d.name }));
  const v = await form('Buat solid 3D', [
    { key: 'h', type: 'html', html: `<p class="muted">Solid = benda 3D tertutup (mis. badan bijih, blok tambang, timbunan, lapisan). ${sel.length ? `<b>${sel.length} polygon tertutup terpilih.</b>` : '<b>Pilih dulu polygon tertutup</b> di peta (garis tertutup).'} Hasilnya tampil di panel <b>Permukaan (DTM)</b> dan bisa dianalisa lewat <b>Analisa solid</b>.</p>` },
    { key: 'method', label: 'Cara membuat', type: 'select', value: o0.method, options: [
      { value: 'extrude', label: 'Ekstrusi polygon — tiap polygon menjadi solid dari permukaan atas ke bawah' },
      { value: 'loft', label: 'Loft — hubungkan beberapa polygon di elevasi berbeda menjadi satu solid' }] },
    { key: 'h2', type: 'html', html: '<p class="muted small">Loft: polygon diurutkan menurut elevasi rata-rata (mis. outline bijih per level / per penampang), lalu disambung dinding segitiga dan ditutup di ujung bawah & atas.</p>', show: (x) => x.method === 'loft' },
    { key: 'top', label: 'Permukaan ATAS', type: 'select', value: o0.top, options: SURF, show: (x) => x.method === 'extrude' },
    { key: 'topZ', label: 'Elevasi atas (m)', type: 'number', value: o0.topZ === '' ? (zs.length ? Math.max(...zs) : 0) : o0.topZ, show: (x) => x.method === 'extrude' && x.top === 'elev' },
    { key: 'topD', label: 'Selisih atas dari Z polygon (m)', type: 'number', value: o0.topD, show: (x) => x.method === 'extrude' && x.top === 'offset' },
    { key: 'topDtm', label: 'DTM atas', type: 'select', value: o0.topDtm || dOpts[0]?.value || '', options: dOpts.length ? dOpts : [{ value: '', label: '(belum ada DTM)' }], show: (x) => x.method === 'extrude' && x.top === 'dtm' },
    { key: 'bot', label: 'Permukaan BAWAH', type: 'select', value: o0.bot, options: SURF, show: (x) => x.method === 'extrude' },
    { key: 'botZ', label: 'Elevasi bawah (m)', type: 'number', value: o0.botZ === '' ? zmin - 10 : o0.botZ, show: (x) => x.method === 'extrude' && x.bot === 'elev' },
    { key: 'botD', label: 'Selisih bawah dari Z polygon (m)', type: 'number', value: o0.botD, show: (x) => x.method === 'extrude' && x.bot === 'offset' },
    { key: 'botDtm', label: 'DTM bawah', type: 'select', value: o0.botDtm || dOpts[1]?.value || dOpts[0]?.value || '', options: dOpts.length ? dOpts : [{ value: '', label: '(belum ada DTM)' }], show: (x) => x.method === 'extrude' && x.bot === 'dtm' },
    { key: 'step', label: 'Jarak cuplik DTM (m, 0 = otomatis)', type: 'number', value: o0.step, hint: 'Makin kecil makin teliti mengikuti DTM, tetapi solid makin berat.', show: (x) => x.method === 'extrude' && (x.top === 'dtm' || x.bot === 'dtm') },
    { key: 'name', label: 'Nama solid', value: sel.length === 1 ? `Solid ${sel[0].item.sn}` : 'Solid' },
    { key: 'density', label: 'Densitas untuk tonase (t/m³)', type: 'number', value: o0.density, hint: 'Batuan / bijih ±2,3–2,8 • batubara ±1,3 • tanah ±1,8' }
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
  const pick = id != null ? getDTM(id) : null;
  const o0 = { bench: 5, ref: '', density: '', ...(() => { try { return JSON.parse(localStorage.getItem('mg-solid-an') || '{}'); } catch { return {}; } })() };
  const v = await form('Analisa solid', [
    { key: 'h', type: 'html', html: '<p class="muted">Menghitung volume tepat (teorema divergensi), tonase, luas permukaan, pusat massa, volume per jenjang, dan memeriksa apakah solid tertutup rapat. Solid Surpac (.dtm) yang dibuka sebagai DTM juga bisa dianalisa.</p>' },
    { key: 'ids', label: 'Solid', type: 'checklist', value: pick ? [String(pick.id)] : (sols.length ? sols.map(d => String(d.id)) : [String(all[0].id)]), options: all.map(d => ({ value: String(d.id), label: `${d.name}${d.solid ? '' : ' (permukaan)'}` })) },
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
    const ok = s.closed ? '<span style="color:#22c55e">✔ tertutup rapat — volume valid</span>' : `<span style="color:#f59e0b">⚠ tidak tertutup: ${s.openEdges} sisi terbuka, ${s.nonManifold} sisi bercabang, ${s.flippedEdges} arah tidak konsisten — volume bisa tidak akurat</span>`;
    html += `<h4>${esc(r.d.name)}</h4><table class="rep">
      <tr><td>Volume</td><td><b>${f3(s.volume)} m³</b></td></tr>
      ${r.dens ? `<tr><td>Tonase (ρ ${f2(r.dens)} t/m³)</td><td><b>${f2(s.volume * r.dens)} t</b></td></tr>` : ''}
      <tr><td>Luas permukaan</td><td>${f2(s.surfaceArea)} m²</td></tr><tr><td>Luas proyeksi (plan)</td><td>${f2(s.planArea)} m²</td></tr>
      <tr><td>Elevasi min / maks (tebal)</td><td>${f2(b[2])} / ${f2(b[5])} (${f2(b[5] - b[2])} m)</td></tr>
      <tr><td>Kotak batas X / Y</td><td>${f2(b[0])} – ${f2(b[3])} / ${f2(b[1])} – ${f2(b[4])}</td></tr>
      <tr><td>Pusat massa X, Y, Z</td><td>${s.centroid.map(f2).join(', ')}</td></tr>
      <tr><td>Segitiga / titik</td><td>${s.nTris.toLocaleString('id-ID')} / ${s.nPts.toLocaleString('id-ID')}</td></tr>
      <tr><td>Validasi</td><td>${ok}${s.inverted ? '<br><span style="color:#f59e0b">Arah normal terbalik (diperbaiki otomatis dengan tombol Perbaiki)</span>' : ''}</td></tr></table>
      <table class="rep"><tr><th>Jenjang (m)</th><th>Volume (m³)</th>${r.dens ? '<th>Tonase (t)</th>' : ''}<th>%</th></tr>
      ${r.bt.rows.map(x => `<tr><td>${f2(x.from)} – ${f2(x.to)}</td><td>${f3(x.volume)}</td>${r.dens ? `<td>${f2(x.tonnes)}</td>` : ''}<td>${f2(100 * x.volume / (r.bt.total || 1))}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td><b>${f3(r.bt.total)}</b></td>${r.dens ? `<td><b>${f2(r.bt.tonnes)}</b></td>` : ''}<td>100</td></tr></table>`;
  }
  if (res.length > 1) {
    const tv = res.reduce((a, r) => a + r.st.volume, 0), tt = res.reduce((a, r) => a + (r.dens ? r.st.volume * r.dens : 0), 0);
    html = `<p><b>Total ${res.length} solid: ${f3(tv)} m³${tt ? ` • ${f2(tt)} t` : ''}</b></p>` + html;
  }
  S.report.unshift({ title: 'Analisa solid', rows: res.map(r => [r.d.name, `${f3(r.st.volume)} m³${r.dens ? ` / ${f2(r.st.volume * r.dens)} t` : ''}`]), time: new Date().toLocaleString('id-ID') }); emit('report');
  for (;;) {
    const inv = res.filter(r => r.st.inverted);
    const a = await message('Analisa solid', html, { wide: true, buttons: [...(inv.length ? [{ label: 'Perbaiki arah normal', value: 'fix' }] : []), ...(res.some(r => !r.d.solid && r.st.closed) ? [{ label: 'Tandai sebagai solid', value: 'mark' }] : []), { label: 'CSV', value: 'csv' }, { label: 'Tutup', primary: true, value: true }] });
    if (a === 'fix') { checkpoint(); for (const r of inv) { r.d.tris = SO.flipSolid(r.d.tris); r.st = SO.solidStats(r.d.pts, r.d.tris); } emit('changed'); toast('Arah normal diperbaiki', 'ok'); html = html.replace(/<br><span style="color:#f59e0b">Arah normal terbalik[^<]*<\/span>/g, ''); continue; }
    if (a === 'mark') { checkpoint(); for (const r of res) if (!r.d.solid && r.st.closed) { r.d.solid = 'solid'; r.d.style = { ...DTM_DEFAULT, ...(r.d.style || {}), color: 'single', single: '#f59e0b', shade: true, flat: true, opacity: 0.75 }; } emit('changed'); toast('Ditandai sebagai solid (tidak lagi dipakai sebagai permukaan)', 'ok'); continue; }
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
