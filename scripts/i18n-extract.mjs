// MineGeo - kumpulkan teks UI yang perlu terjemahan (dipakai uji akurasi & saat menambah kamus bahasa).
//  • isi data MENUS & TOOLBAR di app.js (label, h, title, name)
//  • semua pemanggilan t('…') / t("…") / t(`…` tanpa ${}) berisi teks literal di src/js/*.js
// node scripts/i18n-extract.mjs [en]  → cetak teks yang belum ada di kamus (JSON)
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS = path.join(ROOT, 'src', 'js');
function block(src, start) {
  const i = src.indexOf(start); if (i < 0) return '';
  let d = 0, j = src.indexOf('[', i);
  for (let k = j; k < src.length; k++) { const c = src[k]; if (c === "'" || c === '"' || c === '`') { const q = c; k++; while (k < src.length && src[k] !== q) { if (src[k] === '\\') k++; k++; } continue; } if (c === '[') d++; else if (c === ']') { d--; if (!d) return src.slice(j, k + 1); } }
  return '';
}
const unq = (s) => s.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\');
export function extractUI() {
  const out = new Set();
  const app = fs.readFileSync(path.join(JS, 'app.js'), 'utf8');
  for (const b of [block(app, 'const MENUS = ['), block(app, 'const TOOLBAR = [')]) {
    for (const m of b.matchAll(/\b(label|h|title|name):\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) out.add(unq(m[2]));
  }
  for (const m of app.matchAll(/dataset\.name = '([^']+)'/g)) out.add(m[1]);   // nama kelompok toolbar tanpa judul
  for (const f of fs.readdirSync(JS).filter(f => f.endsWith('.js') && f !== 'i18n.js')) {
    const s = fs.readFileSync(path.join(JS, f), 'utf8');
    for (const m of s.matchAll(/\b(?:t|tr)\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`$]*`)/g)) out.add(unq(m[1]));
  }
  return [...out].filter(x => /[A-Za-z]/.test(x));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const lang = process.argv[2] || 'en';
  const dict = (await import(pathToFileURL(path.join(JS, 'lang', lang + '.js')).href).catch(() => ({ default: {} }))).default;
  const miss = extractUI().filter(s => !(s in dict));
  console.log(JSON.stringify(miss, null, 1)); console.error(`${miss.length} teks belum ada di kamus ${lang}`);
}
