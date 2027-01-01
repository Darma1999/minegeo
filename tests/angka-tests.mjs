// Format angka: titik desimal, tanpa pemisah ribuan, di bahasa Indonesia maupun Inggris (jendela utama, Survey, ODM, proses utama, skrip Python).
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { NUM, PLAIN, dateLoc, setLang, getLang } from '../src/js/i18n.js'; import { fmt } from '../src/js/ui.js'; import { describe, slopeText } from '../src/js/expand.js'; import { dotText } from '../src/js/numinput.js'; import EN from '../src/js/lang/en.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export default async function ({ sec, checkTrue }) {
  sec('85. Format angka: titik desimal tanpa pemisah ribuan'); const was = getLang();
  for (const l of ['id', 'en']) {
    setLang(l);
    checkTrue(`${l}: volume, koordinat, angka negatif`, fmt(2060.66, 2) === '2060.66' && fmt(9912345.1234, 3) === '9912345.123' && fmt(-1234.5, 1) === '-1234.5', fmt(2060.66, 2));
    checkTrue(`${l}: jumlah titik`, (12000000).toLocaleString(NUM, PLAIN) === '12000000' && (1234.5).toLocaleString(NUM, PLAIN) === '1234.5');
    checkTrue(`${l}: lereng & langkah perluas string`, !/\d,\d/.test(slopeText(37.5, 'deg') + describe({ mode: 'bench', h: 10.5, slope: 63.43, unit: 'deg', vdir: 'up' })), slopeText(37.5, 'deg'));
  }
  setLang('id'); checkTrue('Tanggal tetap mengikuti bahasa', dateLoc() === 'id-ID'); setLang(was);
  checkTrue('Tempel angka berkoma ke kotak isian: 0,5 · 1.234,56 · 1,234.56', dotText('0,5') === '0.5' && dotText(' 1.234,56 ') === '1234.56' && dotText('1,234.56') === '1234.56' && dotText('-,25') === '-.25' && dotText('12.5') === null && dotText('a,b') === null);
  // penjaga: kode baru tidak boleh membawa kembali angka berkoma
  const files = [...['src/js', 'photogram', 'survey'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => /\.(js|py)$/.test(f) && !/bundle/.test(f)).map(f => d + '/' + f)), ...fs.readdirSync(ROOT).filter(f => /\.js$/.test(f))];
  const bad = []; for (const f of files) fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((s, i) => { if (/toLocaleString\((\)|'id|'en-US'\)|undefined|dateLoc\(\), \{ m(in|ax)imumF|NUM\)|NUM, \{ m)|replace\((\/\\\.\/g?|'\.'), ','\)|numLoc/.test(s) || (/'id-ID'/.test(s) && !/dateLoc/.test(s))) bad.push(`${f}:${i + 1}`); });
  checkTrue('Semua berkas memakai pemformat titik', !bad.length, bad.slice(0, 5).join(' '));
  // "1,3,5-9" = daftar nomor string, bukan desimal
  const t = Object.entries(EN).flat().filter(s => typeof s === 'string' && /(^|[^\d,])\d+,\d+(?![\d,])/.test(s) && !/\d,\d+,\d/.test(s));
  checkTrue('Teks tetap Indonesia & Inggris tanpa desimal koma', !t.length, t.slice(0, 3).join(' | '));
}
