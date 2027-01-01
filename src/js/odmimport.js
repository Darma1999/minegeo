// MineGeo — jendela utama: menerima hasil Pengolah Foto Udara (ODM) dari jendela foto (proses terpisah).
// Ortofoto: path GeoTIFF → jalur "Muat orthophoto" biasa (dibaca per tile). DSM/DTM: TIN yang sudah jadi
// (dihitung di jendela foto) → DTM baru (bisa di-undo). Jendela ini tidak pernah menjalankan ODM.
import { S, emit, addDTM, addLayer, checkpoint } from './state.js';
import { toast } from './ui.js';
import { loadOrthoFile } from './actions.js';
import { NUM, PLAIN, t as tr, getLang } from './i18n.js';
import { on } from './state.js';

const api = typeof window !== 'undefined' ? window.mg : null;
const crsText = (c) => c && c.zone ? `UTM ${c.zone}${c.south ? 'S' : 'N'}` : '';
function crsNote(c) {
  const p = S.project.crs;
  if (!c || !c.zone || !p || !p.zone) return '';
  if (p.zone === c.zone && !!p.south === !!c.south) return '';
  return tr('Sistem koordinat hasil ODM ({a}) berbeda dengan proyek ({b}) — data tidak akan berimpit.', { a: crsText(c), b: crsText(p) });
}

async function onImport(d) {
  const done = (ok, text) => { try { api.pg.importDone({ reqId: d.reqId, ok, text }); } catch { } };
  try {
    if (d.kind === 'ortho') {
      const warn = crsNote(d.crs);
      const img = await loadOrthoFile({ path: d.path, name: d.name, size: d.size }, { note: warn ? `<p class="warn">${warn}</p>` : '' });
      if (!img) { done(false, tr('Ortofoto tidak dimasukkan (dibatalkan)')); return; }
      if (d.label) img.name = d.label;
      emit('images');
      done(true, tr('Ortofoto dimasukkan ke MineGeo'));
    } else if (d.kind === 'dtm') {
      const xyz = d.xyz, n = xyz.length / 3;
      const pts = new Array(n);
      for (let i = 0; i < n; i++) pts[i] = [xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2]];
      const tris = Array.from(d.tris);
      checkpoint();
      const dtm = addDTM(d.name, pts, tris);
      emit('changed');
      const warn = crsNote(d.crs);
      toast(tr('DTM "{d}" dari ODM: {n} titik, {t} segitiga', { d: dtm.name, n: n.toLocaleString(NUM, PLAIN), t: (tris.length / 3).toLocaleString(NUM, PLAIN) }), 'ok');
      if (warn) toast(warn, 'warn');
      done(true, tr('DTM "{d}" dimasukkan ke MineGeo', { d: dtm.name }));
    } else if (d.kind === 'points') {
      // awan titik (sudah ditipiskan di jendela foto) → layer baru berisi titik STR; nomor string = kelas LAS bila per kelas
      const xyz = d.xyz, cls = d.cls, n = Math.floor(xyz.length / 3), by = new Map();
      for (let i = 0; i < n; i++) {
        const sn = d.byClass && cls ? (cls[i] || 1) : 1;
        let a = by.get(sn); if (!a) { a = []; by.set(sn, a); }
        a.push([xyz[3 * i], xyz[3 * i + 1], xyz[3 * i + 2], '']);
      }
      if (!n) { done(false, tr('Tidak ada titik untuk dimasukkan')); return; }
      checkpoint();
      const ly = addLayer(d.name || tr('Awan titik ODM'), [...by.keys()].sort((a, b) => a - b).map(sn => ({ type: 'points', sn, pts: by.get(sn) })));
      emit('changed');
      const warn = crsNote(d.crs);
      toast(tr('Layer "{l}" dari awan titik ODM: {n} titik{s}', { l: ly.name, n: n.toLocaleString(NUM, PLAIN), s: d.step ? ' · ' + tr('grid {g} m', { g: (+d.step).toLocaleString(NUM, PLAIN) }) : '' }), 'ok');
      if (warn) toast(warn, 'warn');
      done(true, tr('Awan titik "{l}" dimasukkan ke MineGeo ({n} titik)', { l: ly.name, n: n.toLocaleString(NUM, PLAIN) }));
    } else done(false, tr('Jenis data tidak dikenal'));
  } catch (e) {
    toast(tr('Gagal memasukkan hasil ODM') + ': ' + (e && e.message || e), 'error');
    done(false, String(e && e.message || e));
  }
}

export function initOdmImport() {
  if (!api || !api.pg) return;
  api.pg.onImport((d) => { onImport(d); });
  api.pg.onNotice((n) => toast(n.text, n.kind === 'ok' ? 'ok' : 'error'));
  // bahasa untuk dialog sistem proses utama (tutup MineGeo saat ODM berjalan, crash jendela)
  api.pg.setLang(getLang());
  on('lang', () => api.pg.setLang(getLang()));
}
