// MineGeo — Pengolah Foto Udara: ekspor hasil ke folder pilihan pengguna (seperti File → Export di Metashape).
// Salin GeoTIFF / LAZ / PDF apa adanya, atau ubah format (JPEG + world file, KMZ, ASCII Grid, XYZ / CSV, LAS)
// dengan GDAL / PDAL bawaan ODM. Pekerjaan berkas ada di proses utama (pg:export).
import OC from '../../photogram/odmcore.js';
import { toast, message, esc } from './ui.js';
import { t as tr, trS, NUM, PLAIN } from './i18n.js';

const LS = 'mg-pg-export';
const KIND_LABEL = { ortho: 'Ortofoto', dsm: 'DSM — permukaan', dtm: 'DTM — tanah', laz: 'Awan titik', report: 'Laporan kualitas', model: 'Model 3D bertekstur' };
const nf = (v, d = 0) => (+v).toLocaleString(NUM, { ...PLAIN, maximumFractionDigits: d, minimumFractionDigits: d });
const fmtB = (n) => n == null ? '' : n >= 1e9 ? nf(n / 1e9, 2) + ' GB' : n >= 1e6 ? nf(n / 1e6, 1) + ' MB' : nf(n / 1e3, 0) + ' KB';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } };

// hasil yang ada per jenis: { kind, conv, orig, cut (ada versi potong), cutOut }
export function exportKinds(outputs) {
  const out = [];
  for (const k of Object.keys(OC.EXPORT_BASE)) {
    const L = outputs.filter(x => (x.base || x.kind.replace(/-odm$/, '')) === k && !x.cut), conv = L.find(x => x.converted), orig = L.find(x => !x.converted), cutOut = OC.pickOutput(outputs, k, { cut: true });
    if (conv || orig) out.push({ kind: k, conv, orig, cut: !!cutOut, cutOut });
  }
  return out;
}

// p: proyek dari pg:get (outputs, name) → hasil ekspor atau null bila dibatalkan
export async function openExportDialog({ pg, p }) {
  const kinds = exportKinds(p.outputs || []);
  if (!kinds.length) { toast(tr('Belum ada hasil untuk diekspor'), 'warn'); return null; }
  const st = load();
  let dir = st.dir || (await pg.exportDir()) || '';
  const sel = st.sel || {};
  const body = document.createElement('div');
  body.className = 'pr-dlg pe-dlg';
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(tr(l))}</option>`;
  const rows = kinds.map(k => {
    const s = sel[k.kind] || {};
    const on = s.on !== undefined ? s.on : ['ortho', 'dsm', 'dtm'].includes(k.kind);
    const fmts = OC.exportFormats(k.kind);
    const convTxt = tr('CRS hasil') + ' — ' + trS(k.conv ? k.conv.crsName || '' : '');
    const srcSel = k.conv && k.orig
      ? `<select data-k="src"><option value="conv" ${s.src === 'odm' ? '' : 'selected'}>${esc(convTxt)}</option>${opt('odm', 'Asli ODM (WGS84 UTM)', s.src === 'odm' ? 'odm' : '')}</select>`
      : `<span class="muted small">${esc(k.conv ? convTxt : tr('Asli ODM (WGS84 UTM)'))}</span>`;
    // versi: utuh / potong / keduanya (bila sudah dipotong di tab Ortho); bawaan = versi potong
    const ver = ['full', 'cut', 'both'].includes(s.ver) ? s.ver : 'cut';
    const verSel = k.cut ? `<select data-k="ver">${opt('full', 'Utuh', ver)}${opt('cut', 'Terpotong', ver)}${opt('both', 'Keduanya (2 berkas)', ver)}</select>` : `<span class="muted small">${k.kind === 'report' ? '—' : esc(tr('Utuh'))}</span>`;
    return `<tr data-kind="${k.kind}"><td><label class="pr-ck"><input type="checkbox" data-k="on" ${on ? 'checked' : ''}> ${esc(tr(KIND_LABEL[k.kind]))}</label><div class="muted small pe-size"></div></td>
      <td>${verSel}</td>
      <td>${srcSel}</td>
      <td><select data-k="fmt">${fmts.map(f => opt(f.fmt, f.label, s.fmt && fmts.some(x => x.fmt === s.fmt) ? s.fmt : fmts[0].fmt)).join('')}</select></td>
      <td class="muted small pe-name" data-noi18n></td></tr>`;
  }).join('');
  body.innerHTML = `
    <div class="pr-row"><span>${esc(tr('Folder tujuan'))}</span><div class="pe-dir"><input data-k="dir" readonly value="${esc(dir)}" data-noi18n><button type="button" class="btn sm" data-a="dir">${esc(tr('Pilih folder…'))}</button></div></div>
    <label class="pr-row"><span>${esc(tr('Awalan nama berkas'))}</span><input data-k="prefix" value="${esc(st.prefixSame === false && st.prefix ? st.prefix : p.name)}" data-noi18n></label>
    <table class="pg-out pe-tab"><thead><tr><th>${esc(tr('Hasil'))}</th><th>${esc(tr('Versi'))}</th><th>${esc(tr('Sumber'))}</th><th>${esc(tr('Format'))}</th><th>${esc(tr('Nama berkas'))}</th></tr></thead><tbody>${rows}</tbody></table>
    <label class="pr-ck"><input type="checkbox" data-k="side" ${st.side || !st.side2 ? 'checked' : ''}> ${esc(tr('World file (.tfw) + .prj untuk GeoTIFF (untuk perangkat lunak lama / CAD)'))}</label>
    <label class="pr-row"><span>${esc(tr('Jarak titik DEM (m)'))}</span><div><input data-k="step" value="${st.step ?? 0}" style="width:80px"> <span class="muted small">${esc(tr('untuk ASCII Grid / XYZ / CSV; 0 = setiap piksel'))}</span></div></label>
    <label class="pr-row" data-n="pcrow"><span>${esc(tr('Awan titik STR: jarak titik (m)'))}</span><div><input data-k="pcstep" value="${st.pcStep ?? 1}" style="width:80px"> <select data-k="pcagg">${[['min', 'Titik terendah per sel'], ['max', 'Titik tertinggi per sel'], ['mean', 'Rata-rata per sel'], ['center', 'Terdekat ke pusat sel']].map(([v, l]) => opt(v, l, st.pcAgg || 'min')).join('')}</select> <select data-k="pccls">${[['all', 'Semua kelas'], ['ground', 'Tanah saja (kelas 2)'], ['nonground', 'Selain tanah']].map(([v, l]) => opt(v, l, st.pcCls || 'all')).join('')}</select></div></label>
    <label class="pr-ck"><input type="checkbox" data-k="info" ${st.info === false ? '' : 'checked'}> ${esc(tr('Tulis berkas info (sistem koordinat, sistem tinggi, sumber)'))}</label>
    <p class="muted small">${esc(tr('GeoTIFF, LAZ dan PDF disalin apa adanya. Format lain dibuat dengan GDAL / PDAL bawaan ODM.'))}</p>
    <div class="pg-err small" data-n="err"></div>`;
  const q = (s) => body.querySelector(s);
  const read = () => {
    const items = [], selNow = {};
    for (const tr_ of body.querySelectorAll('tr[data-kind]')) {
      const kind = tr_.dataset.kind, on = tr_.querySelector('[data-k="on"]').checked;
      const src = tr_.querySelector('[data-k="src"]') ? tr_.querySelector('[data-k="src"]').value : '';
      const fmt = tr_.querySelector('[data-k="fmt"]').value;
      const vs = tr_.querySelector('[data-k="ver"]'), ver = vs ? vs.value : (sel[kind] || {}).ver;      // pilihan versi diingat walau proyek ini belum dipotong
      selNow[kind] = { on, src, fmt, ver };
      if (on) for (const cut of !vs || ver === 'full' ? [false] : ver === 'cut' ? [true] : [false, true]) items.push({ kind, src: src || 'conv', fmt, cut });
    }
    return { dir, prefix: q('[data-k="prefix"]').value.trim() || p.name, items, side: q('[data-k="side"]').checked, demStep: Math.max(0, +String(q('[data-k="step"]').value).replace(',', '.') || 0), pcStep: Math.max(0, +String(q('[data-k="pcstep"]').value).replace(',', '.') || 0), pcAgg: q('[data-k="pcagg"]').value, pcCls: q('[data-k="pccls"]').value, info: q('[data-k="info"]').checked, sel: selNow };
  };
  const upd = () => {
    const o = read();
    const pre = OC.exportName(o.prefix);
    for (const tr_ of body.querySelectorAll('tr[data-kind]')) {
      const s = o.sel[tr_.dataset.kind], f = OC.exportFormats(tr_.dataset.kind).find(x => x.fmt === s.fmt);
      const its = o.items.filter(x => x.kind === tr_.dataset.kind), nm = (cut) => `${pre}_${OC.EXPORT_BASE[tr_.dataset.kind]}${cut ? OC.CUT_SUFFIX : ''}${f ? f.ext : ''}${f && f.op === 'dir' ? '/' : ''}`;
      tr_.querySelector('.pe-name').innerHTML = its.map(x => `<div>${esc(nm(x.cut))}</div>`).join('');
      const vs = tr_.querySelector('[data-k="ver"]'), sz = (cut) => (OC.pickOutput(p.outputs, tr_.dataset.kind, { cut, src: s.src }) || {}).size;
      tr_.querySelector('.pe-size').textContent = (!vs || vs.value === 'full' ? [false] : vs.value === 'cut' ? [true] : [false, true]).map(c => fmtB(sz(c))).join(' + ');
      tr_.classList.toggle('pe-off', !s.on);
    }
    q('[data-n="pcrow"]').style.display = o.items.some(x => x.kind === 'laz' && x.fmt === 'str') ? '' : 'none';
    q('[data-n="err"]').textContent = !dir ? tr('Pilih folder tujuan') : !o.items.length ? tr('Pilih minimal satu hasil untuk diekspor') : '';
  };
  body.addEventListener('input', upd); body.addEventListener('change', upd);
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a="dir"]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const d = await pg.pickDir(tr('Pilih folder tujuan ekspor'), dir || undefined);
    if (d) { dir = d; q('[data-k="dir"]').value = d; upd(); }
  });
  upd();
  const ans = await message(tr('Ekspor hasil'), '', {
    body, xwide: true,
    buttons: [{ label: 'Batal', value: null }, { label: 'Ekspor', primary: true, onClick: () => { upd(); return dir && read().items.length ? 1 : false; } }]
  });
  if (!ans) return null;
  const o = read();
  localStorage.setItem(LS, JSON.stringify({ dir, sel: o.sel, side: o.side, side2: 1, step: o.demStep, pcStep: o.pcStep, pcAgg: o.pcAgg, pcCls: o.pcCls, info: o.info, prefix: o.prefix, prefixSame: o.prefix === p.name }));
  return runExport(pg, p, o);
}

async function runExport(pg, p, o) {
  const call = (overwrite) => pg.exportResults(p.id, { dir: o.dir, prefix: o.prefix, items: o.items, side: o.side, demStep: o.demStep, pcStep: o.pcStep, pcAgg: o.pcAgg, pcCls: o.pcCls, info: o.info, overwrite });
  toast(tr('Mengekspor hasil…'), 'info');
  let r = await call(false);
  if (r && r.conflicts) {
    const go = await message(tr('Berkas sudah ada'), `<p>${esc(tr('Berkas berikut sudah ada di folder tujuan dan akan ditimpa:'))}</p><ul data-noi18n>${r.conflicts.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`, { buttons: [{ label: 'Batal', value: null }, { label: 'Timpa', primary: true, value: 1 }] });
    if (!go) return null;
    r = await call(true);
  }
  if (!r || (r.ok === false && r.error)) { toast(trS((r && r.error) || 'Ekspor gagal'), 'error'); return r; }
  const list = r.files.map(f => `<li><span data-noi18n>${esc(f.name)}</span>${f.size ? ` <span class="muted">· ${esc(fmtB(f.size))}</span>` : ''}${f.points ? ` <span class="muted">· ${esc(tr('{n} titik', { n: nf(f.points) }))}</span>` : ''}</li>`).join('');
  const errs = r.errors && r.errors.length ? `<div class="pg-err"><b>${esc(tr('Tidak berhasil'))}:</b><ul data-noi18n>${r.errors.map(e => `<li>${esc(trS(e))}</li>`).join('')}</ul></div>` : '';
  const main = r.files.filter(f => !f.side).length;
  const go = await message(tr('Ekspor hasil'), `<p>${esc(tr('{n} hasil diekspor ke', { n: main }))} <b data-noi18n>${esc(r.dir)}</b></p><ul class="pe-files">${list}</ul>${errs}`,
    { buttons: [{ label: 'Tutup', value: null }, { label: 'Buka folder', primary: true, value: 1 }] });
  if (go) pg.openPath(r.dir);
  return r;
}
