// Kotak isian angka memakai titik desimal (bahasa Chromium dikunci en-US di main.js). Koma yang diketik atau ditempel dibaca sebagai titik:
// tanpa ini Chromium membuang komanya, jadi "0,5" diam-diam menjadi "05".
const isNum = (e) => e && e.tagName === 'INPUT' && e.type === 'number' && !e.readOnly && !e.disabled;
export const dotText = (t) => { const s = String(t).trim(); return /^[-+]?\d*,\d+$/.test(s) ? s.replace(',', '.') : /^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(s) ? s.replace(/,/g, '') : null; };
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (e.key !== ',' || e.ctrlKey || e.metaKey || e.altKey || !isNum(e.target)) return; e.preventDefault(); document.execCommand('insertText', false, '.'); }, true);
  document.addEventListener('paste', (e) => { if (!isNum(e.target) || !e.clipboardData) return; const t = dotText(e.clipboardData.getData('text')); if (t == null) return; e.preventDefault(); document.execCommand('insertText', false, t); }, true);
}
