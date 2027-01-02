// Format angka: titik desimal, tanpa pemisah ribuan, di bahasa Indonesia maupun Inggris (jendela utama, Survey, ODM, proses utama, skrip Python).
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { NUM, PLAIN, dateLoc, setLang, getLang } from '../src/js/i18n.js'; import { fmt } from '../src/js/ui.js'; import { describe, slopeText } from '../src/js/expand.js'; import { dotText } from '../src/js/numinput.js'; import { toNum, cleanNum, stepNum } from '../src/js/numtext.js'; import * as IO from '../src/js/io.js'; import { parseText } from '../src/js/datastudio.js'; import EN from '../src/js/lang/en.js';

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
  checkTrue('Nilai kotak angka: teks yang belum menjadi angka = kosong', ['5.', '+5', '-.5', '1e3', '-', '1.2.3', '12,5', 'abc', ''].map(cleanNum).join('|') === '5|5|-.5|1e3|||||');
  checkTrue('Langkah ▲▼: kelipatan langkah, min / maks, koordinat tidak kehilangan desimal', [['10', 1, { step: '0.5', min: '0' }], ['0', -1, { min: '0' }], ['539870.916', 1, { step: 'any' }], ['539870.916', -1, {}], ['0.3', -1, { step: '0.1' }], ['99', 1, { max: '99' }], ['', 1, { min: '3' }]].map(a => stepNum(...a)).join('|') === '10.5|0|539871.916|539870|0.2|99|3', [['10', 1, { step: '0.5', min: '0' }], ['0', -1, { min: '0' }], ['539870.916', 1, { step: 'any' }], ['539870.916', -1, {}], ['0.3', -1, { step: '0.1' }], ['99', 1, { max: '99' }], ['', 1, { min: '3' }]].map(a => stepNum(...a)).join('|'));
  checkTrue('Teks ke angka: koma desimal tidak memotong angka', toNum('539870,916') === 539870.916 && toNum('1.234,5') === 1234.5 && toNum(' 25.263 ') === 25.263 && Number.isNaN(toNum('')) && Number.isNaN(toNum('BM')));
  // berkas titik dari Excel / alat ukur ber-Region Indonesia: koma = desimal, bukan pemisah
  const want = '539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2';
  for (const [nm, d] of [['titik koma', ';'], ['tab', '\t'], ['spasi', ' ']]) for (const head of [0, 1]) {
    const txt = [...(head ? [['nama', 'x', 'y', 'z']] : []), ['BM1', '539870,916', '35181,510', '25,263'], ['BM2', '539880,1', '35190,2', '26,1']].map(r => r.join(d)).join('\n'), s = IO.sniffCSV(txt);
    const got = IO.parseCSV(txt, { ...s, cx: 1, cy: 2, cz: 3, cd: 0 }).layers[0].items[0].pts.map(p => p.join()).join('|');
    checkTrue(`Impor titik berkoma desimal, pemisah ${nm}${head ? ', berjudul kolom' : ''}`, s.delim === d && got === want, got);
    checkTrue(`Data Studio, pemisah ${nm}${head ? ', berjudul kolom' : ''}: isi tabel bertitik`, parseText(txt, s.delim).slice(head).map(r => r.join()).join('|') === 'BM1,539870.916,35181.510,25.263|BM2,539880.1,35190.2,26.1');
  }
  { const txt = 'BM1,539870.916,35181.510,25.263\nBM2,539880,35190,26\nBM3,539881,35191,27', s = IO.sniffCSV(txt), txt2 = '"BM 1","539870,916","35181,510","25,263"', s2 = IO.sniffCSV(txt2);
    checkTrue('Berkas berpemisah koma tetap dibaca seperti biasa, juga angka dalam tanda kutip', s.delim === ',' && s2.delim === ',' && IO.parseCSV(txt, { ...s, cx: 1, cy: 2, cz: 3, cd: 0 }).layers[0].items[0].pts[1].join() === '539880,35190,26,BM2' && IO.parseCSV(txt2, { ...s2, cx: 1, cy: 2, cz: 3, cd: 0 }).layers[0].items[0].pts[0].join() === '539870.916,35181.51,25.263,BM 1'); }
  // kotak angka tidak pernah memakai gambar bawaan Chromium (mengikuti Region Windows): semua jendela memuat numinput.js, gaya memakai [data-num]
  checkTrue('Semua jendela memuat numinput.js dan gaya kotak angka memakai [data-num]', ['app', 'overlay', 'photo', 'survey'].every(f => /import '\.\/numinput\.js'/.test(fs.readFileSync(path.join(ROOT, 'src/js', f + '.js'), 'utf8'))) && !/type="?number/.test(fs.readFileSync(path.join(ROOT, 'src/styles.css'), 'utf8')));
  // penjaga: kode baru tidak boleh membawa kembali angka berkoma
  const files = [...['src/js', 'photogram', 'survey'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => /\.(js|py)$/.test(f) && !/bundle/.test(f)).map(f => d + '/' + f)), ...fs.readdirSync(ROOT).filter(f => /\.js$/.test(f))];
  const bad = []; for (const f of files) fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((s, i) => { if (/toLocaleString\((\)|'id|'en-US'\)|undefined|dateLoc\(\), \{ m(in|ax)imumF|NUM\)|NUM, \{ m)|replace\((\/\\\.\/g?|'\.'), ','\)|numLoc/.test(s) || (/'id-ID'/.test(s) && !/dateLoc/.test(s))) bad.push(`${f}:${i + 1}`); });
  checkTrue('Semua berkas memakai pemformat titik', !bad.length, bad.slice(0, 5).join(' '));
  // "1,3,5-9" = daftar nomor string, bukan desimal
  const t = Object.entries(EN).flat().filter(s => typeof s === 'string' && /(^|[^\d,])\d+,\d+(?![\d,])/.test(s) && !/\d,\d+,\d/.test(s));
  checkTrue('Teks tetap Indonesia & Inggris tanpa desimal koma', !t.length, t.slice(0, 3).join(' | '));
}
