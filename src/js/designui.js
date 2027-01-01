// MineGeo - dialog desain tambahan: RUTE JALAN OTOMATIS & PIT / DISPOSAL DARI BATAS + TARGET VOLUME.
// Perhitungan ada di roaddesign.js & pitdesign.js (murni & teruji); di sini hanya dialog dan pembuatan layer.
import { S, emit, addLayer, addItem, addDTM, getDTM, checkpoint, selItems, setSel } from './state.js';
import { TinIndex } from './geom.js';
import * as RD from './roaddesign.js';
import * as PD from './pitdesign.js';
import { DS, openDesign, render as renderDesign } from './design.js';
import { toast, esc, form, message, fmt } from './ui.js';
import { dateLoc, trS } from './i18n.js';

const surfaces = () => S.project.dtms.filter(d => !d.solid && d.tris && d.tris.length);
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

// ---------- rute jalan otomatis ----------
export async function autoRouteDialog() {
  const dts = surfaces();
  if (!dts.length) { toast('Butuh DTM topografi untuk rute otomatis', 'warn'); return null; }
  const ln = selItems().find(x => x.item.type === 'line' && !x.item.closed && x.item.pts.length >= 2);
  const o0 = { dtm: String(dts[0].id), maxGrade: DS.road.maxGrade || 10, cell: 0, avoid: 'mid', margin: 0, width: DS.road.width || 12, open: true, ...load('mg-route') };
  if (!dts.some(d => String(d.id) === String(o0.dtm))) o0.dtm = String(dts[0].id);
  const v = await form('Rute jalan otomatis', [
    { key: 'h', type: 'html', html: `<p class="muted">Program mencari jalur dari <b>titik awal</b> ke <b>titik akhir</b> di atas DTM dengan grade tidak melebihi batas — jalan dibuat berkelok (serpentin) bila lereng terlalu curam, sambil menghindari galian / timbunan dalam. Profil memanjang hasilnya dijamin ≤ grade maksimum.</p>
      <p>${ln ? `Titik awal & akhir dari garis terpilih (string ${ln.item.sn}): awal <b>${fmt(ln.item.pts[0][0], 2)}, ${fmt(ln.item.pts[0][1], 2)}</b> → akhir <b>${fmt(ln.item.pts.at(-1)[0], 2)}, ${fmt(ln.item.pts.at(-1)[1], 2)}</b>` : '<b>Gambar dulu garis dari titik awal ke titik akhir</b> (mis. perintah L, klik awal lalu akhir), pilih garis itu, lalu buka dialog ini.'}</p>` },
    { key: 'dtm', label: 'DTM topografi', type: 'select', value: o0.dtm, options: dts.map(d => ({ value: String(d.id), label: d.name })) },
    { key: 'maxGrade', label: 'Grade maksimum jalan (%)', type: 'number', value: o0.maxGrade, hint: 'Jalan angkut tambang umumnya 8–10 %' },
    { key: 'avoid', label: 'Hindari galian / timbunan', type: 'select', value: o0.avoid, options: [{ value: 'low', label: 'Sedikit — rute lebih pendek, galian/timbunan lebih banyak' }, { value: 'mid', label: 'Sedang (disarankan)' }, { value: 'high', label: 'Kuat — ikut kontur, rute lebih panjang' }] },
    { key: 'cell', label: 'Ukuran sel pencarian (m, 0 = otomatis)', type: 'number', value: o0.cell, hint: 'Lebih kecil = lebih detail tetapi lebih lama' },
    { key: 'margin', label: 'Lebar koridor pencarian di sekitar garis (m, 0 = otomatis)', type: 'number', value: o0.margin },
    { key: 'width', label: 'Lebar jalan (m) — untuk panel desain jalan', type: 'number', value: o0.width },
    { key: 'open', label: 'Lanjutkan di panel Desain jalan (lebar, lereng samping, neraca cut/fill)', type: 'checkbox', value: o0.open }
  ], { okText: 'Cari rute', wide: true });
  if (!v) return null;
  save('mg-route', v);
  if (!ln) { toast('Pilih garis titik awal → akhir terlebih dahulu', 'warn'); return null; }
  const d = getDTM(+v.dtm); const ix = new TinIndex(d); const zAt = (x, y) => ix.zAt(x, y);
  const A = ln.item.pts[0], B = ln.item.pts.at(-1);
  let r;
  try { r = RD.autoRoute(zAt, A, B, { maxGrade: +v.maxGrade || 10, cell: +v.cell || 0, margin: +v.margin > 0 ? +v.margin : undefined, cutW: v.avoid === 'low' ? 1 : v.avoid === 'high' ? 12 : 4, bbox: [ix.bb[0], ix.bb[1], ix.bb[2], ix.bb[3]] }); }
  catch (e) { toast('Rute otomatis gagal: ' + e.message, 'error'); return null; }
  checkpoint();
  const ly = addLayer(`Rute jalan ${fmt(+v.maxGrade, 0)}%`); ly.color = '#38bdf8';
  const it = addItem(ly, { type: 'line', sn: DS.out.snCl || 11, closed: false, pts: r.pts.map((p, i) => [p[0], p[1], p[2], i === 0 ? 'awal' : i === r.pts.length - 1 ? 'akhir' : '']) });
  S.activeLayerId = ly.id; setSel([{ layer: ly, item: it }]); emit('changed'); emit('selection');
  const msg = `Rute ${fmt(r.length, 1)} m (garis lurus ${fmt(r.straight, 1)} m) • Z ${fmt(r.zStart, 2)} → ${fmt(r.zEnd, 2)} • grade maks ${fmt(r.gradeMax, 2)} % • galian maks ${fmt(r.maxCut, 2)} m, timbunan maks ${fmt(r.maxFill, 2)} m${r.feasible ? '' : ` — ⚠ beda tinggi terlalu besar untuk grade ${v.maxGrade}% pada rute ini: elevasi akhir dibatasi grade (tidak mencapai titik akhir)`}${r.hard ? '' : ' — rute memakai galian/timbunan karena tidak ada jalur tanah ≤ grade maks'}`;
  toast(msg, r.feasible ? 'ok' : 'warn'); emit('log', 'Rute otomatis: ' + msg);
  if (v.open) {
    DS.src = { layer: ly, item: it }; DS.tab = 'road';
    Object.assign(DS.road, { width: +v.width || DS.road.width, pos: 'center', zmode: 'string', side: 'dtm', dtm: String(d.id), maxGrade: +v.maxGrade || DS.road.maxGrade, balance: true });
    openDesign('road'); renderDesign();
  }
  return { layer: ly, item: it, route: r };
}

// ---------- pit / disposal dari batas & target volume ----------
export async function targetVolumeDialog() {
  const dts = surfaces();
  if (!dts.length) { toast('Butuh DTM topografi', 'warn'); return null; }
  const poly = selItems().find(x => x.item.type === 'line' && x.item.closed && x.item.pts.length >= 3);
  const b = DS.bench;
  const o0 = { type: 'pit', dtm: String(dts[0].id), target: 100000, h: b.h || 10, a: b.a || 60, w: b.w ?? 5, baseZ: '', extendUp: true, makeDtm: true, ...load('mg-tvol') };
  if (!dts.some(d => String(d.id) === String(o0.dtm))) o0.dtm = String(dts[0].id);
  const v = await form('Pit / disposal dari batas & target volume', [
    { key: 'h0', type: 'html', html: `<p class="muted">Cukup tentukan <b>batas</b> (polygon tertutup), <b>DTM topografi</b>, <b>jenjang</b>, dan <b>volume yang diinginkan</b>. Program mencari sendiri kedalaman lantai pit atau tinggi puncak timbunan sampai volumenya sesuai, lalu membuat string toe / crest${poly ? '' : ''}.</p>
      <p>${poly ? `Batas: <b>${esc(poly.layer.name)} / string ${poly.item.sn}</b> (${poly.item.pts.length} titik)` : '<b>Pilih dulu polygon batas</b> (garis tertutup) di peta.'}</p>` },
    { key: 'type', label: 'Jenis desain', type: 'select', value: o0.type, options: [{ value: 'pit', label: 'PIT (galian) — jenjang turun ke dalam dari batas' }, { value: 'dump', label: 'DISPOSAL / timbunan — jenjang naik ke dalam dari batas' }] },
    { key: 'dtm', label: 'DTM topografi', type: 'select', value: o0.dtm, options: dts.map(d => ({ value: String(d.id), label: d.name })) },
    { key: 'target', label: 'Volume target (m³)', type: 'number', value: o0.target },
    { key: 'h', label: 'Tinggi jenjang (m)', type: 'number', value: o0.h },
    { key: 'a', label: 'Sudut lereng jenjang (°)', type: 'number', value: o0.a },
    { key: 'w', label: 'Lebar berm (m)', type: 'number', value: o0.w },
    { key: 'baseZ', label: 'Elevasi batas (m) — kosong = otomatis', type: 'number', value: o0.baseZ, hint: 'Pit: elevasi crest (otomatis = tanah terendah di batas bila jenjang dilanjutkan ke atas). Disposal: elevasi toe (otomatis = tanah terendah di batas).' },
    { key: 'extendUp', label: 'Pit: lanjutkan jenjang ke atas sampai menembus topografi (daylight)', type: 'checkbox', value: o0.extendUp, show: (x) => x.type === 'pit' },
    { key: 'makeDtm', label: 'Buat DTM desain', type: 'checkbox', value: o0.makeDtm }
  ], { okText: 'Hitung desain', wide: true });
  if (!v) return null;
  save('mg-tvol', v);
  if (!poly) { toast('Pilih polygon batas terlebih dahulu', 'warn'); return null; }
  const topo = getDTM(+v.dtm);
  let r;
  toast('Mencari desain yang sesuai volume target…', 'info'); await new Promise(res => setTimeout(res, 30));
  try { r = PD.solveTargetVolume({ type: v.type, boundary: poly.item.pts, topo, h: +v.h, a: +v.a, w: +v.w, target: +v.target, baseZ: v.baseZ === '' || v.baseZ == null ? null : +v.baseZ, extendUp: v.type === 'pit' && v.extendUp }); }
  catch (e) { toast('Gagal: ' + e.message, 'error'); return null; }
  const isPit = v.type === 'pit';
  const html = `<table class="rep">
    <tr><td>Jenis</td><td>${isPit ? 'Pit (galian)' : 'Disposal (timbunan)'}</td></tr>
    <tr><td>Volume target</td><td>${fmt(+v.target, 1)} m³</td></tr>
    <tr><td>Volume desain</td><td><b>${fmt(r.volume, 1)} m³</b> (${fmt(100 * r.volume / (+v.target || 1), 2)} %)</td></tr>
    <tr><td>${isPit ? 'Elevasi crest batas' : 'Elevasi toe batas'}</td><td>${fmt(r.baseZ, 2)} m</td></tr>
    <tr><td>${isPit ? 'Elevasi lantai pit' : 'Elevasi puncak timbunan'}</td><td><b>${fmt(r.z, 2)} m</b> (${isPit ? 'kedalaman' : 'tinggi'} ${fmt(Math.abs(r.baseZ - r.z), 2)} m)</td></tr>
    <tr><td>Volume maksimum yang mungkin</td><td>${fmt(r.vMax, 1)} m³</td></tr>
    <tr><td>Jenjang</td><td>tinggi ${fmt(+v.h, 2)} m • sudut ${fmt(+v.a, 1)}° • berm ${fmt(+v.w, 2)} m</td></tr>
    <tr><td>String hasil</td><td>${r.design.strings.length} (toe / crest)</td></tr></table>
    ${r.reached ? (r.raised ? `<p style="color:#38bdf8">ℹ ${esc(r.msg)}</p>` : '') : `<p style="color:#f59e0b">⚠ ${esc(r.msg)}</p>`}
    <p class="muted small">Volume dihitung tepat antara topografi dan permukaan desain di dalam batas terluar desain (${isPit ? 'topografi di atas desain' : 'desain di atas topografi'}).</p>`;
  const go = await message('Hasil desain dari target volume', html, { wide: true, buttons: [{ label: 'Batal', value: null }, { label: 'Buat desain', primary: true, value: 'ok' }] });
  if (go !== 'ok') return null;
  checkpoint();
  const ly = addLayer(`${isPit ? 'Pit' : 'Disposal'} ${fmt(+v.target, 0)} m3`); ly.color = isPit ? '#f97316' : '#22c55e';
  const made = r.design.strings.map(s => addItem(ly, { type: 'line', sn: s.kind === 'toe' ? DS.out.snToe : DS.out.snCrest, closed: true, pts: s.pts.map(p => [p[0], p[1], p[2], s.kind]) }));
  let dtm = null;
  if (v.makeDtm && r.design.tin.tris.length) { dtm = addDTM(`DTM ${ly.name}`, r.design.tin.pts, r.design.tin.tris); }
  S.activeLayerId = ly.id; setSel(made.map(item => ({ layer: ly, item }))); emit('changed'); emit('selection');
  toast(`${isPit ? 'Pit' : 'Disposal'}: ${fmt(r.volume, 1)} m³, ${isPit ? 'lantai' : 'puncak'} ${fmt(r.z, 2)} m → layer "${ly.name}"${dtm ? trS(' + DTM desain') : ''}`, 'ok');
  S.report.unshift({ title: `Desain ${isPit ? 'pit' : 'disposal'} dari target volume`, rows: [['Volume', `${fmt(r.volume, 1)} m³`], [isPit ? 'Lantai' : 'Puncak', `${fmt(r.z, 2)} m`]], time: new Date().toLocaleString(dateLoc()) }); emit('report');
  return { layer: ly, dtm, res: r };
}
