// MineGeo — Pengolah Foto Udara: pilihan proses (ala Workflow Agisoft) — proses yang dikerjakan, ketelitian tiap proses,
// resolusi dan beban komputer. Dipakai di "Proyek baru" dan dialog "Atur proses…" proyek yang sudah ada.
import OC from '../../photogram/odmcore.js';
import { esc } from './ui.js';
import { t as tr } from './i18n.js';

// isian pengguna (preset + ubahan) → nilai lengkap
export const procState = (o = {}) => ({ preset: OC.PRESETS[o.preset] ? o.preset : 'standar', threads: 0, ...OC.procOf(o), ...(+o.threads ? { threads: +o.threads } : {}) });
const QUICK = {
  align: ['Penyelarasan saja', { cloud: false, dsm: false, dtm: false, ortho: false, model3d: false }],
  cloud: ['Sampai awan titik', { cloud: true, dsm: false, dtm: false, ortho: false, model3d: false }],
  ortho: ['Ortofoto saja', { cloud: false, dsm: false, dtm: false, ortho: true, model3d: false }],
  all: ['Semua', { cloud: true, dsm: true, dtm: true, ortho: true }]
};
export function procHTML(v, { cpus = 4 } = {}) {
  const ck = (id, k, label, dis) => `<label class="ds-inl"><input type="checkbox" id="${id}" data-p="${k}" ${v[k] ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${esc(tr(label))}</label>`;
  const q = (id, k, list, dis) => `<select id="${id}" data-p="${k}" ${dis ? 'disabled' : ''}>${list.map(x => `<option value="${x}" ${v[k] === x ? 'selected' : ''}>${esc(tr(OC.QUALITY_LABEL[x]))}</option>`).join('')}</select>`;
  const notes = [];
  if (!v.cloud && v.ortho) notes.push('Tanpa awan titik rapat: ortofoto dibuat dari titik ikat — jauh lebih cepat & ringan, tetapi tepi lereng / bangunan kurang tepat.');
  if (!v.cloud && (v.dsm || v.dtm)) notes.push('Tanpa awan titik rapat: DSM / DTM dibuat dari titik ikat dan hanya kasar — jangan dipakai untuk volume.');
  if (v.ortho && v.orthoRes <= 0.5) notes.push('Ortofoto sedetail foto: resolusinya mengikuti ukuran piksel foto di tanah (GSD).');
  if (v.pc === 'ultra' || v.feature === 'ultra') notes.push('Kualitas sangat tinggi memakai foto ukuran penuh: bisa berkali-kali lebih lama daripada Sedang.');
  return `<div class="pg-form pg-proc">
      <label>Preset</label><select id="npPreset" data-p="preset">${Object.entries(OC.PRESETS).map(([k, x]) => `<option value="${k}" ${k === v.preset ? 'selected' : ''}>${esc(tr(x.label))}</option>`).join('')}</select>
      <label>${esc(tr('Proses yang dikerjakan'))}</label><div class="pg-steps">
        <label class="ds-inl"><input type="checkbox" checked disabled> ${esc(tr('Penyelarasan foto'))}</label>${ck('npCloud', 'cloud', 'Awan titik rapat')}${ck('npDsm', 'dsm', 'DSM (permukaan)')}${ck('npDtm', 'dtm', 'DTM (tanah)')}${ck('npOrthoOn', 'ortho', 'Ortofoto')}${ck('npModel', 'model3d', 'Model 3D bertekstur')}
        <div class="pg-quick">${Object.entries(QUICK).map(([k, x]) => `<button type="button" class="btn sm" data-pq="${k}">${esc(tr(x[0]))}</button>`).join('')}</div></div>
      <label>${esc(tr('Ketelitian penyelarasan'))}</label>${q('npFeature', 'feature', ['ultra', 'high', 'medium', 'low'])}
      <label>${esc(tr('Kualitas awan titik rapat'))}</label>${q('npPc', 'pc', OC.QUALITY, !v.cloud)}
      <label>Resolusi ortofoto (cm/piksel)</label><div class="pg-res"><input id="npOrtho" data-p="orthoRes" type="number" min="0.5" step="0.5" value="${v.orthoRes}" ${v.ortho ? '' : 'disabled'}><button type="button" class="btn sm" data-pq="max" ${v.ortho ? '' : 'disabled'} title="${esc(tr('0.5 cm = paling detail: ODM membatasinya sendiri ke ukuran piksel foto di tanah (GSD). Berkas lebih besar & proses lebih lama.'))}">${esc(tr('Sedetail foto'))}</button></div>
      <label>Resolusi DSM/DTM (cm/piksel)</label><input id="npDem" data-p="demRes" type="number" min="0.5" step="0.5" value="${v.demRes}" ${v.dsm || v.dtm ? '' : 'disabled'}>
      <label>${esc(tr('Beban komputer'))}</label><select id="npBeban" data-p="beban">${Object.entries(OC.BEBAN).map(([k, x]) => `<option value="${k}" ${k === v.beban ? 'selected' : ''}>${esc(tr(x.label))}</option>`).join('')}</select>
      <label>${esc(tr('Batas thread CPU'))}</label><div><input id="npThreads" data-p="threads" type="number" min="0" max="${cpus}" value="${v.threads || 0}"> <span class="muted small">${esc(tr('0 = otomatis · komputer ini {n} inti', { n: cpus }))}</span></div>
    </div>
    <p class="muted small">${esc(tr('Jumlah thread dihitung ulang untuk setiap tahap dari RAM yang sedang bebas. Bila RAM tetap habis, tahap itu diulang otomatis dengan beban lebih ringan — lebih lama, tetapi pengolahan tidak langsung gagal.'))}</p>
    ${notes.map(n => `<p class="small pg-pnote">ℹ ${esc(tr(n))}</p>`).join('')}`;
}
// perubahan sebuah isian / tombol cepat → nilai baru (preset mengisi ulang kualitas, resolusi & hasil)
export function procChange(v, el) {
  const k = el.dataset.p, n = { ...v };
  if (el.dataset.pq === 'max') return { ...n, orthoRes: 0.5 };
  if (el.dataset.pq) return { ...n, ...QUICK[el.dataset.pq][1] };
  if (!k) return n;
  if (k === 'preset') return { ...procState({ preset: el.value }), beban: v.beban, threads: v.threads };
  if (el.type === 'checkbox') n[k] = el.checked;
  else if (el.type === 'number') { const x = +el.value; if (isFinite(x)) n[k] = k === 'threads' ? Math.max(0, Math.round(x)) : Math.max(0.5, x); }
  else n[k] = el.value;
  return n;
}
// ringkasan satu baris
export function procText(o) {
  const v = OC.procOf(o), L = [tr('penyelarasan')];
  if (v.cloud) L.push(tr('awan titik')); if (v.dsm) L.push('DSM'); if (v.dtm) L.push('DTM'); if (v.ortho) L.push(tr('ortofoto')); if (v.model3d) L.push(tr('model 3D'));
  return L.join(' + ');
}
export const PROC_KEYS = ['preset', 'cloud', 'dsm', 'dtm', 'ortho', 'model3d', 'feature', 'pc', 'orthoRes', 'demRes', 'beban', 'threads'];
export const procOpts = (v) => Object.fromEntries(PROC_KEYS.map(k => [k, v[k]]));
