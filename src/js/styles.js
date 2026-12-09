// MineGeo - style per nomor string (berlaku global, kompatibel styles .ssi Surpac)
import { S } from './state.js';

export const LINE_TYPES = [
  { value: 'solid', label: 'Garis penuh' }, { value: 'dash', label: 'Putus-putus' },
  { value: 'dot', label: 'Titik-titik' }, { value: 'dashdot', label: 'Strip-titik' }, { value: 'none', label: 'Tanpa garis' }
];
export const MARKERS = [
  { value: 'none', label: 'Tanpa' }, { value: 'cross', label: 'Plus (+)' }, { value: 'x', label: 'Silang (x)' },
  { value: 'square', label: 'Kotak' }, { value: 'circle', label: 'Lingkaran' }, { value: 'circledot', label: 'Lingkaran titik' },
  { value: 'dot', label: 'Bulat penuh' }, { value: 'triangle', label: 'Segitiga' }
];
export const DASH = { solid: null, dash: [10, 6], dot: [2, 5], dashdot: [10, 4, 2, 4], none: null };

// nama warna HOOPS / Surpac (perkiraan RGB)
const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#00ff00', blue: '#0000ff', yellow: '#ffff00', cyan: '#00ffff',
  magenta: '#ff00ff', grey: '#808080', gray: '#808080', silver: '#c0c0c0', orange: '#ff8000', pink: '#ffb6c1', brown: '#8b4513',
  purple: '#800080', violet: '#8f00ff', fuchsia: '#ff00ff', gold: '#ffd700', peach: '#ffcba4', apricot: '#fbceb1',
  aquamarine: '#7fffd4', 'forest green': '#228b22', 'burnt sienna': '#e97451', 'raw sienna': '#d68a59', 'blue green': '#0d98ba',
  'red orange': '#ff5349', 'orange yellow': '#f8d568', 'yellow green': '#9acd32', 'olive': '#808000', navy: '#000080', maroon: '#800000',
  teal: '#008080', lime: '#00ff00', tan: '#d2b48c', khaki: '#c3b091', beige: '#f5f5dc', coral: '#ff7f50', salmon: '#fa8072',
  turquoise: '#40e0d0', indigo: '#4b0082', lavender: '#b57edc', crimson: '#dc143c', amber: '#ffbf00', ochre: '#cc7722', umber: '#635147',
  sienna: '#a0522d', 'sky blue': '#87ceeb', 'sea green': '#2e8b57', 'olive green': '#6b8e23'
};
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
const fromHex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export function parseColor(s) {
  if (!s) return null;
  s = s.trim().toLowerCase();
  const m = /r\s*=\s*([\d.]+)\s*g\s*=\s*([\d.]+)\s*b\s*=\s*([\d.]+)/.exec(s);
  if (m) return toHex(+m[1] * 255, +m[2] * 255, +m[3] * 255);
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (NAMED[s]) return NAMED[s];
  const w = s.split(/\s+/);
  let mod = null;
  if (w[0] === 'light' || w[0] === 'dark' || w[0] === 'medium') { mod = w.shift(); }
  let base = NAMED[w.join(' ')];
  if (!base && w.length === 2 && NAMED[w[0]] && NAMED[w[1]]) { const a = fromHex(NAMED[w[0]]), b = fromHex(NAMED[w[1]]); base = toHex((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); }
  if (!base && NAMED[w[w.length - 1]]) base = NAMED[w[w.length - 1]];
  if (!base) return null;
  if (mod === 'light') { const c = fromHex(base); return toHex(c[0] + (255 - c[0]) * 0.5, c[1] + (255 - c[1]) * 0.5, c[2] + (255 - c[2]) * 0.5); }
  if (mod === 'dark') { const c = fromHex(base); return toHex(c[0] * 0.55, c[1] * 0.55, c[2] * 0.55); }
  return base;
}

export function newStyle(from, to, color) {
  return { from, to, step: 1, name: from === to ? `String ${from}` : `String ${from}-${to}`, color: color || '#22d3ee', line: 'solid', marker: 'none', pointMarker: 'cross', msize: 7, width: 1, lblSn: false, lblDesc: false, lblZ: false, visible: true };
}

// ---------- sumber style per layer ----------
// 'project' (bawaan): ikut style project — mengikuti mode warna global (style / warna layer)
// 'layer'  : style layer sendiri (salinan, bisa diedit tanpa mempengaruhi project) — selalu diwarnai menurut style
// 'color'  : warna layer polos (abaikan style)
export const STYLE_SRC = [
  { value: 'project', label: 'Ikut style project', hint: 'Mengikuti style project; berubah bila style project diubah' },
  { value: 'layer', label: 'Style layer sendiri', hint: 'Salinan khusus layer ini — diedit tanpa mempengaruhi style project' },
  { value: 'color', label: 'Warna layer polos', hint: 'Semua string memakai warna layer, style diabaikan' }
];
export const layerStyleSrc = (layer) => (layer && (layer.styleSrc === 'layer' || layer.styleSrc === 'color') ? layer.styleSrc : 'project');
export function styleListOf(layer) {
  if (layerStyleSrc(layer) === 'layer') { if (!Array.isArray(layer.styles)) layer.styles = []; return layer.styles; }
  return S.project.styles;
}
let cache = null;
export function invalidateStyles() { cache = null; }
export function styleFromList(list, sn) {
  if (!cache) cache = new Map();
  let m = cache.get(list); if (!m) { m = new Map(); cache.set(list, m); }
  if (m.has(sn)) return m.get(sn);
  let st = list.find(s => !s.isDefault && sn >= s.from && sn <= s.to && ((sn - s.from) % (s.step || 1) === 0)) || null;
  if (!st) st = list.find(s => s.isDefault) || null;
  m.set(sn, st);
  return st;
}
// style untuk nomor string; dengan layer → memakai daftar style layer itu (bila style sendiri)
export function styleForSn(sn, layer) { return styleFromList(layer ? styleListOf(layer) : S.project.styles, sn); }
// apakah string di layer ini diwarnai menurut style (bukan warna layer)?
export function usesStyle(layer) { const src = layerStyleSrc(layer); return src === 'layer' || (src === 'project' && S.settings.colorMode === 'style'); }
// jadikan layer memakai style sendiri (salinan style project, atau dibuat otomatis dari nomor string layer bila project kosong)
export function makeLayerStyles(layer, fromList) {
  const base = fromList || S.project.styles;
  layer.styles = base.length ? structuredClone(base) : autoStylesFor(layer.items.map(i => i.sn), []);
  layer.styleSrc = 'layer'; invalidateStyles();
  return layer.styles;
}

const NO_LBL = Object.freeze({});
// label No./Desk/Z efektif sebuah string: pengaturan layer, lalu pengecualian per nomor string (layer.lblStr[sn])
export function labelsFor(layer, item) {
  const L = (layer && layer.labels) || NO_LBL, o = layer && layer.lblStr && layer.lblStr[item.sn];
  const pick = (k) => (o && o[k] !== undefined ? !!o[k] : !!L[k]);
  return { sn: pick('sn'), desc: pick('desc'), z: pick('z') };
}
// atur label k untuk nomor string sn di layer; disimpan hanya bila berbeda dari pengaturan layer
export function setStrLabel(layer, sn, k, on) {
  const def = !!(layer.labels && layer.labels[k]);
  const map = layer.lblStr || {}; const o = { ...(map[sn] || {}) };
  if (!!on === def) delete o[k]; else o[k] = !!on;
  if (Object.keys(o).length) map[sn] = o; else delete map[sn];
  if (Object.keys(map).length) layer.lblStr = map; else delete layer.lblStr;
}
export function hasStringLabels(layer) { return !!(layer && layer.lblStr && Object.keys(layer.lblStr).length); }
// gaya efektif untuk menggambar sebuah string
export function effStyle(layer, item) {
  // layer kontur: warna & tebal dari parameter kontur (tidak terpengaruh style nomor string data lain)
  if (layer && layer.contour && item.type === 'line' && item.pts.length > 1) {
    const c = layer.contour, mj = !!item.major;
    return { color: mj ? c.cMajor : c.cMinor, line: 'solid', marker: 'none', width: mj ? (+c.wMajor || 2) : (+c.wMinor || 1), msize: S.settings.pointSize, lblSn: false, lblDesc: false, lblZ: false, visible: true, contour: true };
  }
  const src = layerStyleSrc(layer);
  const st = src === 'color' ? null : styleForSn(item.sn, layer);
  const use = !!st && usesStyle(layer);
  const L = labelsFor(layer, item);   // label No./Desk/Z: per layer, dapat dibatasi / dikecualikan per string
  const isPts = item.type === 'points' || item.pts.length === 1;
  let line = 'solid', marker = 'none';
  if (isPts) { line = 'none'; marker = use ? (st.pointMarker && st.pointMarker !== 'none' ? st.pointMarker : (st.marker !== 'none' ? st.marker : 'cross')) : 'square'; }
  else if (use) { line = st.line; marker = st.marker; }
  const r = {
    color: use ? st.color : layer.color,
    line, marker,
    width: use ? Math.max(1, +st.width || 1) : 1,
    msize: use ? (+st.msize || S.settings.pointSize) : S.settings.pointSize,
    lblSn: L.sn || !!(use && st.lblSn),
    lblDesc: L.desc || !!(use && st.lblDesc),
    lblZ: L.z || !!(use && st.lblZ),
    visible: !(use && st.visible === false)
  };
  // gaya khusus per objek (mis. hasil plot penampang: warna bingkai / grid / profil / teks sendiri)
  if (item.style && typeof item.style === 'object') for (const k of ['color', 'line', 'marker', 'width', 'msize', 'lblDesc', 'lblZ', 'lblSn', 'lblSize', 'lblAlign', 'lblBase', 'lblBold', 'lblDy']) if (item.style[k] !== undefined) r[k] = item.style[k];
  return r;
}

// ubah style satu nomor string. layer dengan style sendiri → hanya daftar layer itu; selain itu → style project
export function setStyleForSn(sn, patch, layer) {
  const own = layer && layerStyleSrc(layer) === 'layer';
  const list = own ? styleListOf(layer) : S.project.styles;
  let st = list.find(s => !s.isDefault && s.from === sn && s.to === sn);
  if (!st) {
    const base = styleFromList(list, sn);
    st = { ...(base || newStyle(sn, sn)), from: sn, to: sn, step: 1, isDefault: false, name: `String ${sn}` };
    list.unshift(st);
  }
  Object.assign(st, patch);
  if (!own) { S.settings.colorMode = 'style'; if (layer && layerStyleSrc(layer) === 'color') layer.styleSrc = 'project'; }
  invalidateStyles();
  return st;
}

export function autoStyles() {
  const sns = [];
  S.project.layers.forEach(l => l.items.forEach(i => sns.push(i.sn)));
  return autoStylesFor(sns, S.project.styles);
}
// style otomatis untuk nomor string yang belum punya style di daftar `list`
export function autoStylesFor(snList, list = []) {
  const pal = ['#ef4444', '#22c55e', '#3b82f6', '#facc15', '#22d3ee', '#d946ef', '#f97316', '#a855f7', '#84cc16', '#14b8a6', '#f472b6', '#9ca3af'];
  const out = [];
  [...new Set(snList)].sort((a, b) => a - b).forEach((sn, k) => {
    if (list.some(s => !s.isDefault && sn >= s.from && sn <= s.to && ((sn - s.from) % (s.step || 1) === 0))) return;
    out.push(newStyle(sn, sn, pal[k % pal.length]));
  });
  return out;
}

// ---------------------------------------------------------------
// Pembaca file styles Surpac (.ssi) — format HOOPS (HGS_*):
//   STRINGS:
//   default=ssi_label=...,HGS_color=lines=text=edges=markers=yellow,HGS_line_pattern=|--->,...
//   1=...            (satu nomor string)
//   10, 99, 10=...   (rentang mulai, akhir, langkah)
// ---------------------------------------------------------------
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.length) out.push(cur);
  return out;
}
const TARGETS = new Set(['lines', 'text', 'edges', 'markers', 'faces', 'polylines', 'windows', 'cut', 'geometry', 'vertices']);
function linePattern(p) {
  p = (p || '').toLowerCase();
  if (/phantom|center|-\.\.|-\.-|-\.|dash.?dot/.test(p)) return 'dashdot';
  if (/\.\.\./.test(p) || /^[(|[]\.+[)>\]]$/.test(p)) return 'dot';
  if (/- -|--  |dash/.test(p)) return 'dash';
  return 'solid';
}
function markerSym(m) {
  m = (m || '').trim();
  if (m === '+' || m === '(+)') return 'cross';
  if (m === 'x' || m === 'X' || m === '*' || m === '(x)') return 'x';
  if (m === '@' || m === '(*)' || m === '.' || m === '(@)') return 'dot';
  if (m === '(.)') return 'circledot';
  if (m === '()' || m === 'o' || m === 'O' || m === '( )') return 'circle';
  if (/^\//.test(m) || m.includes('^')) return 'triangle';
  if (/^\[/.test(m)) return 'square';
  return 'cross';
}
function parseHoopsLine(key, rest) {
  const st = newStyle(0, 0);
  st.line = 'solid'; st.marker = 'none'; st.pointMarker = 'cross';
  let method = '';
  for (const a of splitTop(rest)) {
    const i = a.indexOf('='); if (i < 0) continue;
    const name = a.slice(0, i).trim(), val = a.slice(i + 1).trim();
    if (name === 'ssi_label') { if (val) st.name = val; }
    else if (name === 'ssi_method') method = val.toLowerCase();
    else if (name === 'HGS_color') {
      let parts = val.split('='); const targets = [];
      while (parts.length > 1 && TARGETS.has(parts[0].trim().toLowerCase())) targets.push(parts.shift().trim().toLowerCase());
      const colStr = parts.join('=');
      if (targets.includes('faces') && !targets.includes('lines')) {
        const d = /diffuse\s*=\s*([^,)]+(?:g\s*=\s*[\d.]+\s*b\s*=\s*[\d.]+)?)/i.exec(colStr);
        const fc = d ? parseColor(d[1]) : null; if (fc) st.faceColor = fc;
      } else { const c = parseColor(colStr); if (c && (targets.includes('lines') || targets.includes('markers') || !targets.length)) st.color = c; }
    }
    else if (name === 'HGS_line_pattern') st.line = linePattern(val);
    else if (name === 'HGS_line_weight') st.width = Math.max(1, Math.min(10, parseFloat(val) || 1));
    else if (name === 'HGS_marker_symbol') st.pointMarker = markerSym(val);
    else if (name === 'HGS_marker_size') { const v = parseFloat(val); if (v > 0) st.msize = Math.max(4, Math.min(22, Math.round(v * 16))); }
  }
  const mparts = method.split('|');
  const base = mparts[0];
  if (base === 'marker') { st.line = 'none'; st.marker = st.pointMarker; }
  if (/(^|\|)z\b|z\//.test(method) || mparts.some(p => p.startsWith('z'))) st.lblZ = true;
  if (method.includes('#string')) st.lblSn = true;
  if (/(^|\|)d\d/.test(method)) st.lblDesc = true;
  st.method = method || 'line';
  // kunci
  if (key.toLowerCase() === 'default') { st.isDefault = true; st.from = -1; st.to = -1; st.name = st.name || 'Default'; return st; }
  const nums = key.split(',').map(x => parseInt(x.trim(), 10)).filter(x => isFinite(x));
  if (!nums.length) return null;
  st.from = nums[0]; st.to = nums.length > 1 ? nums[1] : nums[0]; st.step = nums.length > 2 && nums[2] > 0 ? nums[2] : 1;
  if (!st.name || st.name === `String 0`) st.name = st.from === st.to ? `String ${st.from}` : `String ${st.from}-${st.to}${st.step > 1 ? ' /' + st.step : ''}`;
  return st;
}

export function parseSSI(text) {
  let bin = 0; for (let i = 0; i < Math.min(text.length, 4000); i++) { const c = text.charCodeAt(i); if (c < 9 || (c > 13 && c < 32)) bin++; }
  if (bin > 40) throw new Error('File .ssi ini berformat biner yang belum bisa dibaca. Kirimkan contoh filenya agar pembacanya bisa ditambahkan.');
  const lines = text.split(/\r?\n/);
  // format HOOPS (Surpac 6.x ke atas)
  if (/HGS_|ssi_method|ssi_label/.test(text)) {
    const out = []; let section = 'STRINGS'; const tri = [];
    for (const raw of lines) {
      const s = raw.trim(); if (!s) continue;
      const sec = /^([A-Z_]+):\s*$/.exec(s); if (sec) { section = sec[1]; continue; }
      const eq = s.indexOf('='); if (eq < 0) continue;
      const st = parseHoopsLine(s.slice(0, eq).trim(), s.slice(eq + 1));
      if (!st) continue;
      if (section === 'STRINGS') out.push(st); else if (section === 'TRIOBJECTS') tri.push(st);
    }
    if (!out.length) throw new Error('Bagian STRINGS: di file .ssi kosong.');
    out.triStyles = tri;
    return out;
  }
  // format lama / sederhana: "1,5,red,..."
  const out = [];
  for (const raw of lines) {
    const s = raw.trim(); if (!s || /^[#!;]/.test(s)) continue;
    const m = /^(\d{1,5})\s*(?:-|,|\s)\s*(\d{1,5})?/.exec(s); if (!m) continue;
    const st = newStyle(+m[1], m[2] ? +m[2] : +m[1]);
    const rgb = /(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(s.slice(m[0].length));
    const hex = /#[0-9a-f]{6}/i.exec(s);
    const word = s.toLowerCase().match(/[a-z]+(?: [a-z]+)?/g) || [];
    let c = hex ? hex[0].toLowerCase() : rgb ? toHex(+rgb[1], +rgb[2], +rgb[3]) : null;
    if (!c) for (const w of word) { c = parseColor(w); if (c) break; }
    if (!c) continue;
    st.color = c; st.line = linePattern(s);
    if (/marker|circle|triangle|square/i.test(s)) { st.marker = /circle/i.test(s) ? 'circle' : /triangle/i.test(s) ? 'triangle' : 'square'; st.pointMarker = st.marker; }
    if (/elev|\bz\b/i.test(s)) st.lblZ = true;
    out.push(st);
  }
  if (!out.length) throw new Error('Tidak ada definisi style yang dikenali di file .ssi ini.');
  return out;
}
