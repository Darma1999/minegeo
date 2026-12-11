// MineGeo — cari teks UI yang belum ada di kamus bahasa Inggris (src/js/lang/en.js).
// Pakai: node scripts/i18n-scan.mjs [file.js …]   (tanpa argumen = semua src/js/*.js)
// Parser TypeScript (ikut terpasang lewat electron-builder) membaca string & template literal; teks dipecah per tag HTML,
// ${…} menjadi {}. Template dicek dengan contoh angka / teks terhadap PATTERNS. Hasil: daftar file:baris + teks.
// Hasil bisa berisi kode (nama class CSS, selektor, nama font) — abaikan yang bukan teks tampilan.
import fs from 'fs';
import { createRequire } from 'module';
const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const require = createRequire(ROOT + 'package.json');
const ts = require('typescript');
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(ROOT + 'src/js').filter(f => f.endsWith('.js') && f !== 'i18n.js').map(f => ROOT + 'src/js/' + f);
const EN = await import(new URL('../src/js/lang/en.js', import.meta.url).href);
const D = EN.default, PAT = EN.PATTERNS;
const trText = (core) => { core = core.replace(/\s+/g, ' ').trim(); if (D[core] != null) return D[core]; const m = /^(.*?)(\s*[:：])$/.exec(core); if (m && D[m[1]] != null) return 1; for (const [re, , , lit] of PAT) { if (lit && !core.includes(lit)) continue; if (re.test(core)) return 1; } return null; };
const out = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const lits = [];
  const visit = (n) => {
    const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      // lewati kunci import / properti objek
      if (!(n.parent && ts.isImportDeclaration(n.parent))) lits.push({ v: n.text, line });
    } else if (ts.isTemplateExpression(n)) {
      let v = n.head.text; for (const sp of n.templateSpans) v += '\u0001' + sp.literal.text; lits.push({ v, line });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (const L of lits) {
    const parts = L.v.split(/<[^>]*>/);
    for (const m of L.v.matchAll(/\b(?:title|placeholder|aria-label)="([^"\u0001]*)"/g)) parts.push(m[1]);
    for (let p of parts) {
      p = p.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
      if (!p || !/[A-Za-z]{3}/.test(p)) continue;
      if (/[<>]/.test(p.replace(/\u0001/g, '')) && /[<>]\s*$|^\s*[^<]*>/.test(p)) continue;  // sisa tag terpotong
      const plain = p.replace(/\u0001/g, '').trim(); if (!/[A-Za-z]{3}/.test(plain)) continue;
      if (!/\s/.test(plain) && /^[\w.#:\-\[\]()=@$*%,/>+'"]+$/.test(plain) && !/^[A-Z][a-z]+$/.test(plain)) continue;
      if (/^[a-z-]+:\s*[^;\s]+;/.test(plain) || /(\d(px|em|rem)\b|rgba?\(|var\(--|display:|font-size:|grid-template|flex:)/.test(plain)) continue;
      if (/^[\w-]+(\s+[\w-]+)*$/.test(plain) && /[a-z]-[a-z]|^[a-z]+(\s+[a-z]+-[a-z-]+)+$/.test(plain)) continue;  // nama class css
      if (/^[a-z]+="/.test(plain)) continue;
      const has = p.includes('\u0001');
      const key = p.replace(/\u0001/g, '{}').replace(/\s+/g, ' ');
      const done = has ? (trText(p.replace(/\u0001/g, '12')) ?? trText(p.replace(/\u0001/g, 'abc'))) : trText(p);
      out.push({ f: f.split('/').pop(), line: L.line, tpl: has, key, done: done != null });
    }
  }
}
const miss = out.filter(o => !o.done);
const uniq = new Map(); for (const o of miss) if (!uniq.has(o.key)) uniq.set(o.key, o);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify([...uniq.values()], null, 1));
for (const o of uniq.values()) console.log(`${o.f}:${o.line}  ${o.tpl ? '[pola] ' : ''}${o.key}`);
console.log('\ntotal', out.length, 'belum', uniq.size, 'statis', [...uniq.values()].filter(o => !o.tpl).length, 'pola', [...uniq.values()].filter(o => o.tpl).length);
