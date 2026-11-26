// MineGeo - style per nomor string (berlaku global, seperti styles Surpac)
import { S } from './state.js';

export const LINE_TYPES = [
  { value: 'solid', label: 'Garis penuh' }, { value: 'dash', label: 'Putus-putus' },
  { value: 'dot', label: 'Titik-titik' }, { value: 'dashdot', label: 'Strip-titik' }, { value: 'none', label: 'Tanpa garis' }
];
export const MARKERS = [
  { value: 'none', label: 'Tanpa' }, { value: 'square', label: 'Kotak' }, { value: 'circle', label: 'Lingkaran' },
  { value: 'cross', label: 'Silang (+)' }, { value: 'x', label: 'Silang (x)' }, { value: 'triangle', label: 'Segitiga' }, { value: 'dot', label: 'Titik' }
];
export const DASH = { solid: null, dash: [10, 6], dot: [2, 5], dashdot: [10, 4, 2, 4], none: null };

const NAMED = {
  red: '#ef4444', green: '#22c55e', blue: '#3b82f6', yellow: '#facc15', cyan: '#22d3ee', magenta: '#d946ef',
  white: '#ffffff', black: '#000000', orange: '#f97316', grey: '#9ca3af', gray: '#9ca3af', brown: '#a16207',
  pink: '#f472b6', purple: '#a855f7', violet: '#8b5cf6', lime: '#84cc16', navy: '#1e3a8a', olive: '#808000',
  maroon: '#7f1d1d', teal: '#14b8a6', gold: '#eab308', silver: '#cbd5e1', darkgreen: '#166534', darkblue: '#1e40af',
  darkred: '#991b1b', lightblue: '#7dd3fc', lightgreen: '#86efac', lightgrey: '#d1d5db', lightgray: '#d1d5db', darkgrey: '#4b5563', darkgray: '#4b5563'
};

export function newStyle(from, to, color) {
  return { from, to, name: from === to ? `String ${from}` : `String ${from}-${to}`, color: color || '#22d3ee', line: 'solid', marker: 'none', msize: 6, lblSn: false, lblDesc: false, lblZ: false, visible: true };
}

let cache = null;
export function invalidateStyles() { cache = null; }
export function styleForSn(sn) {
  if (!cache) cache = new Map();
  if (cache.has(sn)) return cache.get(sn);
  const st = S.project.styles.find(s => sn >= s.from && sn <= s.to) || null;
  cache.set(sn, st);
  return st;
}

// gaya efektif untuk menggambar sebuah string
export function effStyle(layer, item) {
  const st = styleForSn(item.sn);
  const useStyle = S.settings.colorMode === 'style' && st;
  const L = S.settings.labels;
  return {
    color: useStyle ? st.color : layer.color,
    line: item.type === 'points' ? 'none' : (st && S.settings.colorMode === 'style' ? st.line : 'solid'),
    marker: item.type === 'points' ? ((st && useStyle && st.marker !== 'none') ? st.marker : 'square') : (useStyle ? st.marker : 'none'),
    msize: (useStyle ? st.msize : 0) || S.settings.pointSize,
    lblSn: L.sn || !!(useStyle && st.lblSn),
    lblDesc: L.desc || !!(useStyle && st.lblDesc),
    lblZ: L.z || !!(useStyle && st.lblZ),
    visible: !(useStyle && st.visible === false)
  };
}

// set / buat style untuk satu nomor string (langsung berlaku untuk semua string bernomor sama)
export function setStyleForSn(sn, patch) {
  let st = S.project.styles.find(s => s.from === sn && s.to === sn);
  if (!st) {
    const base = styleForSn(sn);
    st = { ...(base || newStyle(sn, sn)), from: sn, to: sn, name: `String ${sn}` };
    S.project.styles.unshift(st);
  }
  Object.assign(st, patch);
  S.settings.colorMode = 'style';
  invalidateStyles();
  return st;
}

// buat style otomatis dari nomor string yang ada
export function autoStyles() {
  const sns = new Set();
  S.project.layers.forEach(l => l.items.forEach(i => sns.add(i.sn)));
  const pal = ['#ef4444', '#22c55e', '#3b82f6', '#facc15', '#22d3ee', '#d946ef', '#f97316', '#a855f7', '#84cc16', '#14b8a6', '#f472b6', '#9ca3af'];
  const out = [];
  [...sns].sort((a, b) => a - b).forEach((sn, k) => {
    if (S.project.styles.some(s => sn >= s.from && sn <= s.to)) return;
    out.push(newStyle(sn, sn, pal[k % pal.length]));
  });
  return out;
}

const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------
// Pembaca file styles Surpac (.ssi) — toleran.
// Mengenali baris yang berisi rentang nomor string beserta warna
// (nama warna, R,G,B 0-255 / 0-1, atau hex) dan kata kunci gaya
// garis / marker / label. Format internal .ssi tidak dipublikasikan,
// sehingga baris yang tidak dikenali diabaikan.
// ---------------------------------------------------------------
export function parseSSI(text) {
  let bin = 0; for (let i = 0; i < Math.min(text.length, 4000); i++) { const c = text.charCodeAt(i); if (c < 9 || (c > 13 && c < 32)) bin++; }
  if (bin > 40) throw new Error('File .ssi ini berformat biner yang belum bisa dibaca. Kirimkan contoh filenya agar pembacanya bisa ditambahkan.');
  const out = [];
  const lines = text.split(/\r?\n/);
  let pending = null; // blok bertingkat: rentang di satu baris, atribut di baris berikut
  const parseAttrs = (s, st) => {
    const low = s.toLowerCase();
    let color = null;
    const hex = /#([0-9a-f]{6})\b/i.exec(s); if (hex) color = '#' + hex[1].toLowerCase();
    if (!color) {
      const rgb = /(?:rgb|colou?r)?\s*[(=:]?\s*(\d{1,3}(?:\.\d+)?)\s*[, ]\s*(\d{1,3}(?:\.\d+)?)\s*[, ]\s*(\d{1,3}(?:\.\d+)?)\s*\)?/i.exec(s.replace(/^\s*\d+\s*[-,:]\s*\d+\s*[,;]?/, ''));
      if (rgb && /colou?r|rgb/i.test(s)) {
        let [r, g, b] = [+rgb[1], +rgb[2], +rgb[3]];
        if (r <= 1 && g <= 1 && b <= 1) { r *= 255; g *= 255; b *= 255; }
        color = toHex(r, g, b);
      }
    }
    if (!color) { for (const name of Object.keys(NAMED).sort((a, b) => b.length - a.length)) { if (new RegExp('\\b' + name + '\\b').test(low)) { color = NAMED[name]; break; } } }
    if (color) st.color = color;
    if (/dash.?dot|dot.?dash/.test(low)) st.line = 'dashdot'; else if (/dash/.test(low)) st.line = 'dash'; else if (/dotted|\bdot\b/.test(low)) st.line = 'dot';
    if (/no.?line|marker.?only|points.?only/.test(low)) st.line = 'none';
    if (/circle/.test(low)) st.marker = 'circle'; else if (/triangle/.test(low)) st.marker = 'triangle'; else if (/square|box/.test(low)) st.marker = 'square';
    else if (/\bcross|plus/.test(low)) st.marker = 'cross'; else if (/marker|symbol/.test(low)) st.marker = 'square';
    if (/z.?value|elevation|\brl\b|label.?z/.test(low)) st.lblZ = true;
    if (/desc/.test(low)) st.lblDesc = true;
    if (/string.?(no|number|num)/.test(low)) st.lblSn = true;
    const nm = /(?:label|name|legend)\s*[=:]\s*"?([^",;]+)"?/i.exec(s); if (nm) st.name = nm[1].trim();
    return !!color;
  };
  for (const raw of lines) {
    const s = raw.trim(); if (!s || /^[#!;]/.test(s)) continue;
    const m = /(?:^|\b(?:string|range|str)\b\s*[=:]?\s*)(\d{1,5})\s*(?:-|to|,|\s)\s*(\d{1,5})\b/i.exec(s) || /^(\d{1,5})\b/.exec(s);
    if (m) {
      const from = +m[1], to = m[2] !== undefined ? +m[2] : +m[1];
      if (from >= 0 && to >= from && to <= 99999) {
        const st = newStyle(from, to);
        if (parseAttrs(s, st)) { out.push(st); pending = null; continue; }
        pending = st; continue;
      }
    }
    if (pending && parseAttrs(s, pending)) { out.push(pending); pending = null; }
  }
  if (!out.length) throw new Error('Tidak ada definisi style (rentang string + warna) yang dikenali di file .ssi ini. Kirimkan contoh filenya agar formatnya bisa didukung penuh.');
  return out;
}
