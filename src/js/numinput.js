// Kotak isian angka: selalu titik desimal, apa pun Region Windows-nya.
// <input type="number"> digambar Chromium memakai format Region Windows bila bahasanya sama dengan bahasa aplikasi ("English (Indonesia)" = koma),
// dan --lang tidak bisa mencegahnya. Karena itu setiap kotak angka dijadikan kotak teks biasa yang bersikap seperti kotak angka:
// el.type tetap terbaca 'number', el.value tetap angka bertitik atau '', panah / roda / tombol ▲▼ tetap jalan. Penanda untuk CSS: [data-num].
// Koma yang diketik atau ditempel dibaca sebagai titik.
import { dotText, cleanNum, stepNum } from './numtext.js';
export { dotText };

if (typeof document !== 'undefined') {
  const I = HTMLInputElement.prototype, V = Object.getOwnPropertyDescriptor(I, 'value'), T = Object.getOwnPropertyDescriptor(I, 'type');
  const done = new WeakSet(), SP = 14;   // SP = lebar tombol ▲▼ (px)
  const live = (e) => !e.readOnly && !e.disabled;
  const raw = (e) => V.get.call(e), put = (e, s) => V.set.call(e, s);
  const mark = (e) => { const s = raw(e); e.toggleAttribute('data-bad', !!s.trim() && !cleanNum(s) && !/^[-+]?\.?$/.test(s.trim())); };
  // tombol ▲▼ hanya tampil bila tidak menutupi angkanya
  let cx = null;
  const fit = (e) => {
    const c = getComputedStyle(e); cx ||= document.createElement('canvas').getContext('2d'); cx.font = c.font;
    const w = e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
    e.toggleAttribute('data-sp', live(e) && !/right|center|end/.test(c.textAlign) && w > SP + 8 && cx.measureText(raw(e) || e.placeholder).width + SP + 3 <= w);
  };
  const inSpin = (e, x) => { if (!e.hasAttribute('data-sp')) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e), R = r.right - parseFloat(c.borderRightWidth) - parseFloat(c.paddingRight); return x >= R - SP && x <= r.right; };
  const step = (e, dir, chg = true) => {
    const a = (k) => e.getAttribute(k) ?? '', was = e.value, n = stepNum(was, dir, { step: a('step'), min: a('min'), max: a('max'), base: a('value') });
    if (n === was) return; put(e, n); mark(e); fit(e); e.dispatchEvent(new Event('input', { bubbles: true })); if (chg) e.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const onWheel = (ev) => { const e = ev.currentTarget; if (ev.ctrlKey || !ev.deltaY || !live(e) || document.activeElement !== e) return; ev.preventDefault(); step(e, ev.deltaY < 0 ? 1 : -1, false); };
  // lebar bawaan kotak angka mengikuti min / maks / langkah; kotak teks memakai size
  const sizeOf = (e) => { const g = ['min', 'max', 'step'].map(k => e.getAttribute(k)); return g.every(x => x && isFinite(+x)) ? Math.max(...g.map(x => x.split('.')[0].length)) + Math.max(...g.map(x => (x.split('.')[1] || '').length + (x.includes('.') ? 1 : 0))) + 2 : 0; };

  const upgrade = (e) => {
    if (done.has(e)) return; done.add(e);
    const s = raw(e), z = !e.hasAttribute('size') && sizeOf(e); T.set.call(e, 'text'); if (raw(e) !== s) put(e, s);
    e.setAttribute('data-num', ''); e.setAttribute('inputmode', 'decimal'); e.setAttribute('autocomplete', 'off'); e.spellcheck = false; if (z) e.size = z;
    Object.defineProperties(e, {
      type: { configurable: true, get: () => 'number', set: (t) => { if (String(t).toLowerCase() === 'number') return; delete e.type; delete e.value; delete e.valueAsNumber; e.removeAttribute('data-num'); done.delete(e); T.set.call(e, t); } },
      // nilai yang sama tidak menulis ulang teks yang sedang diketik ("5." tetap "5.")
      value: { configurable: true, get: () => cleanNum(raw(e)), set: (v) => { const n = cleanNum(v); if (n && n === cleanNum(raw(e)) && document.activeElement === e) return; put(e, n); e.removeAttribute('data-bad'); } },
      valueAsNumber: { configurable: true, get: () => { const t = cleanNum(raw(e)); return t ? +t : NaN; }, set: (v) => { e.value = isFinite(v) ? String(v) : ''; } }
    });
    e.stepUp = (n = 1) => { for (let i = 0; i < n; i++) e.value = stepNum(e.value, 1, { step: e.step, min: e.min, max: e.max, base: e.defaultValue }); };
    e.stepDown = (n = 1) => { for (let i = 0; i < n; i++) e.value = stepNum(e.value, -1, { step: e.step, min: e.min, max: e.max, base: e.defaultValue }); };
    e.addEventListener('beforeinput', (ev) => {
      if (!ev.inputType.startsWith('insert') || ev.isComposing) return; const t = ev.data ?? ev.dataTransfer?.getData('text/plain'); if (t == null) return;
      const u = t.replace(/[\s\u00a0\u2009\u202f]/g, '').replace(/\u2212/g, '-').replace(/(\d)(?:m|mm|cm|%|°)$/i, '$1'), k = u === ',' ? '.' : (dotText(u) ?? u);
      if (k === t) { if (!/^[-+\d.eE]*$/.test(t)) ev.preventDefault(); return; }
      ev.preventDefault(); if (k && /^[-+\d.eE]+$/.test(k)) document.execCommand('insertText', false, k);
    });
    e.addEventListener('input', () => { mark(e); fit(e); });
    e.addEventListener('keydown', (ev) => { if ((ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || !live(e)) return; ev.preventDefault(); step(e, ev.key === 'ArrowUp' ? 1 : -1); });
    e.addEventListener('focus', () => { fit(e); e.addEventListener('wheel', onWheel, { passive: false }); });
    e.addEventListener('blur', () => { e.removeEventListener('wheel', onWheel); const n = cleanNum(raw(e)); if (n && n !== raw(e)) put(e, n); });
    e.addEventListener('pointerenter', () => fit(e));
    e.addEventListener('pointermove', (ev) => { e.style.cursor = inSpin(e, ev.clientX) ? 'default' : ''; });
    e.addEventListener('pointerdown', (ev) => {
      if (ev.button || !live(e) || !inSpin(e, ev.clientX)) return; const r = e.getBoundingClientRect(), dir = ev.clientY < r.top + r.height / 2 ? 1 : -1;
      const no = (m) => m.preventDefault(); e.addEventListener('mousedown', no, { once: true, capture: true }); e.focus();   // jangan memindahkan kursor teks
      let t = 0; const go = (ms) => { t = setTimeout(() => { if (!e.isConnected || !live(e)) return; step(e, dir); go(60); }, ms); }, end = () => { clearTimeout(t); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); removeEventListener('blur', end); };
      addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true); addEventListener('blur', end); step(e, dir); go(450);
    });
  };
  const isRaw = (e) => T.get.call(e) === 'number' || (e.hasAttribute('data-num') && !done.has(e));   // data-num tanpa penanda = salinan (cloneNode / innerHTML)
  const scan = (n) => { if (n.nodeType !== 1) return; if (n.tagName === 'INPUT') { if (isRaw(n)) upgrade(n); } else n.querySelectorAll('input[type=number],input[data-num]').forEach(e => { if (isRaw(e)) upgrade(e); }); };
  // kode yang langsung memfokuskan / memilih isi kotak baru, sebelum pengamat di bawah sempat bekerja
  for (const k of ['focus', 'select', 'setSelectionRange']) { const f = I[k]; I[k] = function (...a) { if (isRaw(this)) upgrade(this); return f.apply(this, a); }; }
  new MutationObserver((L) => { for (const m of L) { if (m.type === 'attributes') scan(m.target); else m.addedNodes.forEach(scan); } }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
  scan(document.documentElement);
}
