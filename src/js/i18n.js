// MineGeo - bahasa tampilan (i18n). Teks Indonesia = kunci; kamus bahasa lain di src/js/lang/<kode>.js.
// Teks yang belum diterjemahkan otomatis tampil dalam bahasa Indonesia (aplikasi tidak pernah rusak).
//   t('Hapus segitiga')            → 'Delete triangles' (bila bahasa = en)
//   t('{n} objek dipilih', { n })  → isian {nama} diganti nilai
// Menambah bahasa baru: buat src/js/lang/<kode>.js lalu daftarkan di LANGS & DICTS.
import EN from './lang/en.js';

const DICTS = { en: EN };
export const LANGS = [{ code: 'id', name: 'Bahasa Indonesia' }, { code: 'en', name: 'English' }];
const KEY = 'mg-lang';
let lang = 'id';
try { const v = typeof localStorage !== 'undefined' && localStorage.getItem(KEY); if (v && (v === 'id' || DICTS[v])) lang = v; } catch { }

export const getLang = () => lang;
export function setLang(code) {
  lang = code === 'id' || DICTS[code] ? code : 'id';
  try { localStorage.setItem(KEY, lang); } catch { }
  try { document.documentElement.lang = lang; } catch { }
  return lang;
}
export function t(s, vars) {
  if (s == null || s === '') return s;
  let r = lang === 'id' ? s : (DICTS[lang] && DICTS[lang][s]) || s;
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return r;
}
// kamus mentah (untuk uji kelengkapan)
export const dict = (code) => DICTS[code] || {};
