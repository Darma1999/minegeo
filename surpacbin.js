// MineGeo - berkas Surpac biner (.str / .dtm) → teks Surpac setara. Murni (tanpa Electron), dipakai proses utama & jendela.
// Surpac 6.9+ menyimpan .str dan .dtm dalam bentuk BINER secara bawaan (ekstensi sama dengan versi teks).
// Tata letak (tidak dipublikasikan resmi; dirangkum dari pengamatan ratusan berkas asli & diuji sampai byte terakhir), big-endian:
//   STR : baris kepala 1 \n, baris kepala 2 \n, 5 byte NUL, rekaman titik …
//         rekaman titik = int32 nomor string, float64 Y, float64 X, float64 Z, deskripsi diakhiri NUL
//         string 0 = pemisah segmen; string 0 berdeskripsi "END" = akhir berkas
//   DTM : baris kepala \n, 5 byte NUL, rekaman titik (sering kosong) sampai END, lalu rekaman:
//         1 = OBJECT (int32 id, teks), 2 = TRISOLATION (int32 id, teks), 3 = segitiga (int32 no, v1..v3, n1..n3, teks), -1 = akhir
// Berkas yang tidak cocok seluruhnya DITOLAK dengan pesan jelas — tidak pernah ditebak, agar tidak muncul koordinat ngawur.
'use strict';

const MSG = 'berkas biner Surpac dengan susunan yang belum dikenal MineGeo. Buka di Surpac lalu simpan ulang sebagai teks (ASCII), atau kirim contoh berkasnya';

const u8 = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
// berkas teks tidak pernah memuat byte NUL (kecuali UTF-16, yang ditandai BOM)
const isUtf16 = (b) => b.length > 1 && ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff));
function isBinary(buf) {
  const b = u8(buf); if (isUtf16(b)) return false;
  const n = Math.min(b.length, 1 << 16); for (let i = 0; i < n; i++) if (b[i] === 0) return true;
  return false;
}

const latin = (b, a, e) => { let s = ''; for (let i = a; i < e; i++) s += String.fromCharCode(b[i]); return s; };
function lineEnd(b, p, max = 4096) { // → [akhir isi, awal baris berikut]
  for (let i = p; i < Math.min(b.length, p + max); i++) { if (b[i] === 0) break; if (b[i] === 10) return [i > p && b[i - 1] === 13 ? i - 1 : i, i + 1]; }
  return null;
}
const okNum = (v) => Number.isFinite(v) && Math.abs(v) < 1e12;
function cstr(b, p) { for (let i = p; i < b.length; i++) { const c = b[i]; if (c === 0) return i; if (c < 32 && c !== 9) return -1; } return -1; }

// rekaman titik mulai p sampai END → { next, n } atau null bila tidak cocok
function points(b, dv, p, out) {
  let n = 0;
  while (p + 28 <= b.length) {
    const sn = dv.getInt32(p), y = dv.getFloat64(p + 4), x = dv.getFloat64(p + 12), z = dv.getFloat64(p + 20);
    if (sn < 0 || !okNum(x) || !okNum(y) || !okNum(z)) return null;
    const e = cstr(b, p + 28); if (e < 0) return null;
    const d = latin(b, p + 28, e); p = e + 1;
    if (sn === 0) {
      if (d.trim().toUpperCase() === 'END') { if (out) out.push('0, 0.000, 0.000, 0.000, END'); return { next: p, n }; }
      if (x || y || z) return null;
      if (out) out.push('0, 0.000, 0.000, 0.000,');
    } else { n++; if (out) out.push(`${sn}, ${y}, ${x}, ${z}, ${d}`); }
  }
  return null;
}
const zeros = (b, p, n) => { for (let i = 0; i < n; i++) if (b[p + i] !== 0) return false; return p + n <= b.length; };

function strToText(buf) {
  const b = u8(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const h1 = lineEnd(b, 0), h2 = h1 && lineEnd(b, h1[1]);
  if (!h2 || !zeros(b, h2[1], 5)) throw new Error(MSG);
  const out = [latin(b, 0, h1[0]), latin(b, h1[1], h2[0])];
  const r = points(b, dv, h2[1] + 5, out);
  if (!r || r.next !== b.length) throw new Error(MSG);
  return out.join('\r\n') + '\r\n';
}

function dtmToText(buf) {
  const b = u8(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const h1 = lineEnd(b, 0); if (!h1 || !zeros(b, h1[1], 5)) throw new Error(MSG);
  const pt = points(b, dv, h1[1] + 5, null); if (!pt) throw new Error(MSG);
  const out = [latin(b, 0, h1[0]), '0, 0.000, 0.000, 0.000, END'];
  let p = pt.next, end = false;
  while (p + 4 <= b.length) {
    const t = dv.getInt32(p); p += 4;
    if (t === -1) { end = p === b.length || (p + 4 === b.length && dv.getInt32(p) === -1); break; }
    const m = t === 3 ? 7 : t === 1 || t === 2 ? 1 : 0;
    if (!m || p + 4 * m > b.length) break;
    const v = []; for (let i = 0; i < m; i++) v.push(dv.getInt32(p + 4 * i));
    const e = cstr(b, p + 4 * m); if (e < 0) break;
    const d = latin(b, p + 4 * m, e); p = e + 1;
    if (t === 3) { if (v[0] < 1 || v[1] < 1 || v[2] < 1 || v[3] < 1) break; out.push(v.join(', ') + ',' + (d ? ' ' + d : '')); }
    else out.push(`${t === 1 ? 'OBJECT' : 'TRISOLATION'}, ${v[0]},${d ? ' ' + d : ''}`);
  }
  if (!end) throw new Error(MSG);
  out.push('END');
  return out.join('\r\n') + '\r\n';
}

const dec = (b) => {
  if (isUtf16(b)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);
};
// isi berkas .str / .dtm (teks maupun biner) → teks. Selain dua ekstensi itu: teks apa adanya.
function decode(buf, name = '') {
  const b = u8(buf), ext = (String(name).match(/\.([^.\\/]+)$/) || [])[1]?.toLowerCase();
  if ((ext === 'str' || ext === 'dtm') && isBinary(b)) {
    try { return ext === 'str' ? strToText(b) : dtmToText(b); } catch (e) { throw new Error(e instanceof RangeError ? 'berkas biner Surpac terlalu besar untuk dibuka sekaligus' : e.message); }
  }
  return dec(b);
}

module.exports = { isBinary, strToText, dtmToText, decode, MSG };
