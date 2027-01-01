// MineGeo - dialog "Hapus objek duplikat / bertumpuk" (OVERKILL). Perhitungan di cleanup.js (murni & teruji).
import { S, emit, checkpoint, activeLayer, selItems, setSel } from './state.js';
import * as CL from './cleanup.js';
import { toast, esc, form, message, fmt } from './ui.js';
import { NUM, PLAIN } from './i18n.js';

const KEY = 'mg-clean-dup';
const load = () => { try { return { ...CL.CLEAN_DEF, scope: 'active', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...CL.CLEAN_DEF, scope: 'active' }; } };

function scopeLayers(scope) {
  const L = S.project.layers.filter(l => !l.locked);
  if (scope === 'all') return L.filter(l => l.visible !== false);
  if (scope === 'sel') {
    const ids = new Set(selItems().map(x => x.item.id));
    // hanya objek terpilih (layer sementara berisi item terpilih; objek tetap objek asli)
    return L.map(l => ({ id: l.id, name: l.name, items: l.items.filter(it => ids.has(it.id)), _src: l })).filter(l => l.items.length);
  }
  const a = activeLayer(); return a && !a.locked ? [a] : [];
}

export async function cleanDuplicates() {
  const o0 = load();
  const nSel = selItems().length;
  const a = activeLayer();
  const v = await form('Hapus objek duplikat / bertumpuk', [
    { key: 'h', type: 'html', html: '<p class="muted">Mencari objek yang sama persis lalu menghapusnya — mis. string yang tertumpuk dua kali, atau <b>titik mandiri yang menumpuk di vertex string</b> (sisa "Break string → titik mandiri", hasil impor ganda). Objek pertama selalu disimpan. Jumlah yang ditemukan ditampilkan dulu sebelum dihapus; bisa dibatalkan dengan Ctrl+Z.</p>' },
    { key: 'scope', label: 'Cari di', type: 'select', value: o0.scope === 'sel' && !nSel ? 'active' : o0.scope, options: [
      { value: 'active', label: `Layer aktif${a ? ` — ${a.name}` : ''}` }, { value: 'all', label: 'Semua layer yang tampil' }, ...(nSel ? [{ value: 'sel', label: `Objek terpilih (${nSel})` }] : [])] },
    { key: 'h1', type: 'html', html: '<h4 class="fsec">Yang dicari</h4>' },
    { key: 'ptsOnLines', label: 'Titik mandiri yang menumpuk di vertex string', type: 'checkbox', value: o0.ptsOnLines },
    { key: 'dupPts', label: 'Titik mandiri kembar (koordinat sama)', type: 'checkbox', value: o0.dupPts },
    { key: 'lines', label: 'String kembar (titik sama; arah terbalik / polygon mulai dari titik lain tetap dianggap sama)', type: 'checkbox', value: o0.lines },
    { key: 'consecutive', label: 'Titik dobel berurutan di dalam satu string', type: 'checkbox', value: o0.consecutive },
    { key: 'h2', type: 'html', html: '<h4 class="fsec">Dianggap sama bila</h4>' },
    { key: 'tol', label: 'Jarak datar ≤ (m)', type: 'number', value: o0.tol, step: 'any' },
    { key: 'useZ', label: 'Elevasi Z juga harus sama', type: 'checkbox', value: o0.useZ },
    { key: 'ztol', label: 'Beda Z ≤ (m)', type: 'number', value: o0.ztol, step: 'any', show: x => x.useZ },
    { key: 'sameSn', label: 'Nomor string juga harus sama', type: 'checkbox', value: o0.sameSn },
    { key: 'crossLayer', label: 'Bandingkan antar layer (bukan hanya di dalam layer yang sama)', type: 'checkbox', value: o0.crossLayer, show: x => x.scope !== 'active' }
  ], { okText: 'Cari duplikat', wide: true });
  if (!v) return;
  const opt = { tol: Math.max(0, +v.tol || 0), ztol: Math.max(0, +v.ztol || 0), useZ: !!v.useZ, sameSn: !!v.sameSn, crossLayer: !!v.crossLayer && v.scope !== 'active', lines: !!v.lines, ptsOnLines: !!v.ptsOnLines, dupPts: !!v.dupPts, consecutive: !!v.consecutive };
  try { localStorage.setItem(KEY, JSON.stringify({ ...opt, scope: v.scope })); } catch { }
  const lys = scopeLayers(v.scope);
  if (!lys.length) { toast(v.scope === 'active' ? 'Layer aktif terkunci / tidak ada' : 'Tidak ada objek / layer yang bisa diperiksa', 'warn'); return; }
  const locked = S.project.layers.filter(l => l.locked).length;
  const plan = CL.findDuplicates(lys, opt);
  const c = plan.counts;
  if (!plan.total) { toast(`Tidak ada duplikat di ${lys.length} layer${locked ? ` (${locked} layer terkunci dilewati)` : ''}`, 'ok'); return; }
  const whole = CL.wholeRemovals(lys, plan);
  const row = (l, n, d) => n ? `<tr><td>${l}</td><td class="n"><b>${n.toLocaleString(NUM, PLAIN)}</b></td><td class="muted small">${d}</td></tr>` : '';
  const html = `<p>Ditemukan di ${lys.length === 1 ? `layer <b>${esc(lys[0].name)}</b>` : `${lys.length} layer`}:</p><table class="rep"><tr><th>Jenis</th><th>Jumlah</th><th></th></tr>
    ${row('Titik mandiri di vertex string', c.ptsOnLines, 'titik dihapus, string tetap')}${row('Titik mandiri kembar', c.dupPts, 'titik pertama disimpan')}${row('String kembar', c.lines, 'string pertama disimpan')}${row('Titik dobel di dalam string', c.vertices, 'bentuk string tidak berubah')}</table>
    <p class="muted small">${whole.length.toLocaleString(NUM, PLAIN)} objek akan hilang seluruhnya. Toleransi ${fmt(opt.tol, 4)} m${opt.useZ ? `, beda Z ≤ ${fmt(opt.ztol, 4)} m` : ', Z diabaikan'}${opt.sameSn ? ', nomor string harus sama' : ''}.${locked ? ` ${locked} layer terkunci dilewati.` : ''}</p>`;
  const act = await message('Hapus objek duplikat', html, { wide: true, buttons: [...(whole.length ? [{ label: 'Pilih saja (periksa dulu)', value: 'sel' }] : []), { label: 'Batal', value: null }, { label: `Hapus ${plan.total.toLocaleString(NUM, PLAIN)} duplikat`, primary: true, value: 'del' }] });
  if (act === 'sel') { setSel(whole.map(x => ({ layerId: x.layerId, itemId: x.itemId }))); emit('selection'); toast(`${whole.length} objek duplikat terpilih — tekan Delete untuk menghapus`, 'ok'); return; }
  if (act !== 'del') return;
  checkpoint();
  // layer sementara (lingkup "terpilih") menunjuk ke layer asli: terapkan di layer asli
  const real = lys.map(l => l._src || l);
  CL.applyCleanup(real, plan);
  S.sel = S.sel.filter(r => real.some(l => l.items.some(it => it.id === r.itemId)) || !real.some(l => l.id === r.layerId));
  emit('changed');
  toast(`${plan.total.toLocaleString(NUM, PLAIN)} duplikat dihapus (${[c.ptsOnLines && `${c.ptsOnLines} titik di vertex`, c.dupPts && `${c.dupPts} titik kembar`, c.lines && `${c.lines} string kembar`, c.vertices && `${c.vertices} titik dobel`].filter(Boolean).join(', ')}) — Ctrl+Z untuk batal`, 'ok');
}
