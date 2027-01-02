// Membaca angka yang ditulis orang (murni, tanpa DOM): titik atau koma desimal, dengan atau tanpa pemisah ribuan.
// dotText: teks angka berkoma → teks bertitik; null bila teksnya bukan angka berkoma (biarkan apa adanya).
export const dotText = (t) => {
  const s = String(t ?? '').trim();
  return /^[-+]?\d*,\d+$/.test(s) ? s.replace(',', '.')                                 // 0,5
    : /^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(s) ? s.replace(/\./g, '').replace(',', '.')   // 1.234,56
      : /^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(s) ? s.replace(/,/g, '')                    // 1,234.56
        : /^[-+]?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, '') : null;            // 1,234,567
};
// angka dari isian / kolom berkas; NaN bila bukan angka. Jangan memakai parseFloat langsung: parseFloat('539870,916') = 539870.
export const toNum = (t) => { const s = String(t ?? '').trim(); return s ? parseFloat(dotText(s) ?? s) : NaN; };
// nilai kotak angka, aturannya sama dengan <input type="number">: teks yang belum menjadi angka = ''
export const cleanNum = (t) => { const s = String(t ?? '').trim(); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? s.replace(/^\+/, '').replace(/\.(?=e|$)/i, '') : ''; };
// satu langkah naik (+1) / turun (−1) seperti kotak angka bawaan: menuju kelipatan langkah berikutnya, dibatasi min / maks
export function stepNum(v, dir, { step = '', min = '', max = '', base = '' } = {}) {
  const f = (x) => (x === '' || x == null || !isFinite(+x) ? null : +x), dec = (x) => { const m = /(?:\.(\d+))?(?:e([-+]?\d+))?$/i.exec(String(x)); return Math.max(0, (m[1] || '').length - (+m[2] || 0)); };
  const any = /^any$/i.test(step), st = f(step) > 0 ? +step : 1, lo = f(min), hi = f(max), b = lo ?? f(base) ?? 0, cur = f(v) ?? 0, d = Math.min(12, Math.max(dec(st), dec(b), any ? dec(cur) : 0));
  const k = (cur - b) / st, near = Math.abs(k - Math.round(k)) < 1e-7 * Math.max(1, Math.abs(k) * 1e-6);
  let n = any || near ? cur + dir * st : b + (dir > 0 ? Math.ceil(k) : Math.floor(k)) * st;
  if (lo != null && n < lo) { if (dir < 0 && cur <= lo) return String(v); n = lo; }
  if (hi != null && n > hi) { if (dir > 0 && cur >= hi) return String(v); n = any ? hi : b + Math.floor((hi - b) / st + 1e-9) * st; }
  return String(+n.toFixed(d));
}
