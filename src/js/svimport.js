// MineGeo — jendela utama: penerima hasil jendela Survey. Hasil SELALU masuk sebagai layer baru dalam satu langkah undo;
// layer aktif, seleksi, alat yang sedang dipakai, dan objek yang sudah ada tidak disentuh.
import { S, emit, addLayer, checkpoint } from './state.js';
import { isDigitizing } from './tools.js';
import { toast } from './ui.js';
import { NUM, PLAIN, t as tr } from './i18n.js';
import { levelTemplate, traverseTemplate } from './svio.js';
import { calTemplate } from './svcal.js';
import { writeXlsx } from './xlsx.js';
import { assignGroup, groupNames, suggestGroup } from './layergrp.js';

const api = typeof window !== 'undefined' ? window.mg : null;
export async function openSurvey(cmd) {
  if (!api?.survey) { toast('Jendela Survey hanya di aplikasi desktop', 'warn'); return; }
  try { localStorage.setItem('mg-survey-tab', JSON.stringify({ tab: { survey: 'data', 'survey-poligon': 'poligon', 'survey-ls': 'ls', 'survey-level': 'level', 'survey-sim': 'sim', 'survey-kal': 'kal', 'survey-report': 'report' }[cmd], t: Date.now() })); } catch { }
  await api.survey.open();
}
export async function openSurveyFile(path) {
  if (!api?.survey || !path) { toast('Ini proyek Survey — buka lewat menu Survey', 'warn'); return; }
  try { localStorage.setItem('mg-survey-open', JSON.stringify({ path, t: Date.now() })); } catch { }
  await api.survey.open(); toast('Ini proyek Survey — dibuka di jendela Survey', 'info');
}
export async function saveTemplate(kind) {
  if (!api?.saveFile) { toast('Format Excel hanya di aplikasi desktop', 'warn'); return; }
  const b = writeXlsx(kind === 'level' ? levelTemplate(200, tr) : kind === 'kal' ? calTemplate(500, tr) : traverseTemplate(200, tr)); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
  const p = await api.saveFile({ title: tr('Simpan format Excel'), defaultPath: kind === 'level' ? 'Formulir Waterpass MineGeo.xlsx' : kind === 'kal' ? 'Formulir Kalibrasi Titik MineGeo.xlsx' : 'Formulir Poligon MineGeo.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }], base64: btoa(s) });
  if (p) { toast(tr('Format Excel tersimpan: {p}', { p }), 'ok'); api.revealFile?.(p); }
}
export function addSurveyLayers(d) {   // dipisah supaya bisa diuji tanpa Electron
  const act = S.activeLayerId, sel = S.sel, used = new Set(S.project.layers.map(l => l.name)), made = []; let n = 0; checkpoint();
  for (const L of d.layers) {
    let nm = L.name, i = 2; while (used.has(nm)) nm = `${L.name} (${i++})`; used.add(nm); const ly = addLayer(nm, []); if (L.color) ly.color = L.color; if (L.fields) ly.fields = L.fields.map(f => ({ ...f }));
    for (const it of L.items) { ly.items.push({ id: S.project.nextId++, type: it.type, sn: it.sn || 1, closed: !!it.closed, pts: it.pts.map(p => [+p[0], +p[1], +p[2] || 0, p[3] || '']), ...(it.style ? { style: it.style } : {}), ...(it.attr ? { attr: it.attr } : {}) }); n += it.type === 'points' ? it.pts.length : 0; } made.push(ly);
  }
  if (made.length > 1) { const g = suggestGroup(d.layers.map(L => L.name), groupNames(S.project.layers)); if (g) S.project.layers = assignGroup(S.project.layers, made.map(x => x.id ?? x), g); }   // satu kiriman = satu grup layer
  S.activeLayerId = act; S.sel = sel; emit('changed'); return { made, n };
}
function run(d, late) {
  try {
    const r = addSurveyLayers(d), c = S.project.crs, w = d.crs && d.crs.zone && c && c.zone && (d.crs.zone !== c.zone || !!d.crs.south !== !!c.south) ? tr('Zona UTM proyek Survey berbeda dengan proyek di peta — data tidak akan berimpit') : '';
    const text = tr('Hasil survey masuk sebagai {l} layer baru ({n} titik) — Ctrl+Z untuk membatalkan', { l: r.made.length, n: r.n.toLocaleString(NUM, PLAIN) }); toast(text, 'ok'); if (w) toast(w, 'warn'); api.survey.done({ reqId: d.reqId, ok: true, late, text, warn: w });
  } catch (e) { api.survey.done({ reqId: d.reqId, ok: false, late, text: String(e && e.message || e) }); }
}
export function initSurveyImport() {
  if (!api?.survey) return;
  api.survey.onImport((d) => {
    if (!isDigitizing()) return run(d, false);
    toast(tr('Hasil survey menunggu gambar yang sedang dibuat selesai'), 'info'); api.survey.done({ reqId: d.reqId, ok: false, later: true, text: tr('Menunggu: di peta sedang ada gambar yang belum selesai. Hasil masuk otomatis setelah itu.') }); const t = setInterval(() => { if (!isDigitizing()) { clearInterval(t); run(d, true); } }, 400);
  });
  api.survey.onAskPoints((d) => {
    const out = [], ids = new Set(S.sel.map(s => s.itemId)); for (const l of S.project.layers) for (const it of l.items) if (ids.has(it.id)) for (const p of it.pts) if (out.length < 500) out.push({ name: String(p[3] || '').trim(), e: p[0], n: p[1], z: p[2] }); api.survey.done({ reqId: d.reqId, points: out });
  });
}
