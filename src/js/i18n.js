// MineGeo - bahasa tampilan (i18n). Teks Indonesia = kunci; kamus bahasa lain di src/js/lang/<kode>.js.
// Teks yang belum diterjemahkan otomatis tampil dalam bahasa Indonesia (aplikasi tidak pernah rusak).
//   t('Hapus segitiga')            → 'Delete triangles' (bila bahasa = en)
//   t('{n} objek dipilih', { n })  → isian {nama} diganti nilai
// Menambah bahasa baru: buat src/js/lang/<kode>.js lalu daftarkan di LANGS & DICTS.
import EN, { PATTERNS as EN_PAT } from './lang/en.js';

const DICTS = { en: EN };
const PATS = { en: EN_PAT || [] };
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

// ---- terjemahan teks yang sudah tampil di layar (DOM) ----
// Panel, status bar, dialog: setiap teks node / atribut title & placeholder yang PERSIS sama dengan kunci kamus
// diterjemahkan otomatis (MutationObserver), jadi teks di template HTML tidak perlu dibungkus satu per satu.
// Teks campuran angka memakai pola (PATTERNS di kamus). Nama data pengguna (.lname, [data-noi18n]) tidak disentuh.
const ORIG = new WeakMap(), SET = new WeakMap(), AORIG = new WeakMap();
export function trText(core) {
  if (lang === 'id' || !core) return null;
  const D = DICTS[lang]; if (!D) return null;
  if (D[core] != null) return D[core];
  const m = /^(.*?)(\s*[:：])$/.exec(core); if (m && D[m[1]] != null) return D[m[1]] + m[2];
  for (const [re, rep, g, lit] of PATS[lang] || []) {
    if (lit && !core.includes(lit)) continue;   // saringan cepat sebelum regex
    const m = re.exec(core); if (!m) continue;
    // g = 1: isi grup yang persis kunci kamus ikut diterjemahkan (mis. "disalin & ", "• SALIN")
    return rep.replace(/\$(\d)/g, (_, i) => { const v = m[+i] ?? ''; if (!g) return v; const c = v.trim(); return c && D[c] != null ? v.replace(c, D[c]) : v; });
  }
  return null;
}
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'CANVAS', 'SVG', 'svg']);
function skipEl(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName) || e.isContentEditable || (e.classList && e.classList.contains('lname')) || (e.hasAttribute && e.hasAttribute('data-noi18n'))) return true;
  }
  return false;
}
function trNode(n) {
  const v = n.nodeValue; if (!v || !/[A-Za-z]/.test(v)) return;
  if (SET.get(n) !== v) ORIG.set(n, v);   // teks diubah aplikasi → jadi teks asli baru
  const o = ORIG.get(n); const core = o.trim(); if (!core) return;
  let out = o;
  if (lang !== 'id') { const r = trText(core); if (r != null) out = o.replace(core, r); }
  if (out !== v) { SET.set(n, out); n.nodeValue = out; } else SET.set(n, v);
}
const ATTRS = ['title', 'placeholder', 'aria-label'];
function trAttrs(el) {
  let o = AORIG.get(el); if (!o) { o = {}; AORIG.set(el, o); }
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const v = el.getAttribute(a); const k = '_' + a;
    if (o[k] !== v) o[a] = v;   // diubah aplikasi
    const src = o[a]; if (!src || !/[A-Za-z]/.test(src)) continue;
    const r = lang === 'id' ? null : trText(src.trim());
    const out = r != null ? r : src;
    o[k] = out; if (out !== v) el.setAttribute(a, out);
  }
}
export function trDom(root) {
  if (!root || typeof document === 'undefined') return;
  if (root.nodeType === 3) { if (root.parentElement && !skipEl(root.parentElement)) trNode(root); return; }
  if (root.nodeType !== 1 || skipEl(root)) return;
  trAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.nodeType === 1 ? (SKIP_TAGS.has(n.tagName) || n.isContentEditable || (n.classList && n.classList.contains('lname')) || n.hasAttribute('data-noi18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) : NodeFilter.FILTER_ACCEPT });
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) trNode(n); else trAttrs(n); }
}
let obs = null;
export function startAutoTranslate(root = document.body) {
  if (obs || typeof MutationObserver === 'undefined') return;
  obs = new MutationObserver((list) => {
    if (lang === 'id') return;   // teks asli Indonesia dikembalikan oleh trDom saat ganti bahasa
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(n => trDom(n));
      else if (m.type === 'characterData') { const n = m.target; if (n.parentElement && !skipEl(n.parentElement)) trNode(n); }
      else if (m.type === 'attributes') { const el = m.target; if (!skipEl(el)) trAttrs(el); }
    }
  });
  obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  trDom(root);
}
