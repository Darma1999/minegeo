// MineGeo - TAMPILAN: kecerahan tema gelap / terang dan warna latar peta yang bisa diatur sendiri.
// Nilai disimpan di localStorage (per komputer), tidak di proyek.
const KEY = 'mg-appearance';
const T0 = (bright) => ({ bright, mapBg: '', mapBright: 50, panel: '', panelBright: 50, accent: '' });
export const APPEAR0 = () => ({ dark: T0(50), light: T0(100) });

// palet per tema: [paling redup, bawaan / tengah, paling cerah]
const PAL = {
  dark: {
    '--bg': ['#05080f', '#0b1220', '#1b2536'],
    '--panel': ['#080d18', '#111a2e', '#222e45'],
    '--panel-2': ['#0c1322', '#16213a', '#2a3752'],
    '--border': ['#172238', '#22304d', '#3b4b6a'],
    '--hover': ['#111c31', '#1c2a47', '#34456a'],
    '--canvas-bg': ['#03060c', '#0a1020', '#1c2639']
  },
  // terang: 0 = abu-abu lembut (tidak silau), 100 = putih bawaan
  light: {
    '--bg': ['#9fa8b5', '#c9d0da', '#eef2f7'],
    '--panel': ['#b5bdc8', '#dfe4eb', '#ffffff'],
    '--panel-2': ['#abb4c0', '#d6dce4', '#f6f8fb'],
    '--border': ['#8892a1', '#b7c0cc', '#dbe2ec'],
    '--hover': ['#a6c3c1', '#cfe3e1', '#eaf6f5'],
    '--canvas-bg': ['#a9b2be', '#d3d9e1', '#ffffff'],
    '--muted': ['#3f4b5c', '#536176', '#64748b']
  }
};
const hex = (h) => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
function at(stops, bright) { const t = Math.max(0, Math.min(100, +bright || 0)) / 100; return t <= 0.5 ? mix(stops[0], stops[1], t / 0.5) : mix(stops[1], stops[2], (t - 0.5) / 0.5); }
// kecerahan relatif: 50 = warna apa adanya, < 50 menuju hitam, > 50 menuju putih
export function adjust(c, b = 50) { const v = Math.max(0, Math.min(100, +b)); const base = toHex(hex(c)); if (!isFinite(v) || v === 50) return base; return v < 50 ? mix(base, '#000000', (50 - v) / 50 * 0.85) : mix(base, '#ffffff', (v - 50) / 50 * 0.85); }
export function luminance(c) { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export const isValidColor = (c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || ''));

export function loadAppearance() {
  const a = APPEAR0();
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o) for (const t of ['dark', 'light']) if (o[t]) Object.assign(a[t], o[t]); } catch { }
  return a;
}
export function saveAppearance(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { } }

const VARS = ['--bg', '--panel', '--panel-2', '--border', '--hover', '--canvas-bg', '--muted', '--text', '--accent', '--accent-ink', '--overlay', '--grid', '--grid-text', '--map-halo', '--map-text', '--map-muted'];
// tulis variabel CSS untuk tema aktif; latar peta sendiri → warna grid / teks grid / halo label menyesuaikan kontrasnya
export function applyAppearance(theme, a = loadAppearance()) {
  const st = document.documentElement.style; const P = PAL[theme] || PAL.dark; const o = a[theme] || {};
  for (const v of VARS) st.removeProperty(v);
  const vals = {};
  for (const [k, stops] of Object.entries(P)) vals[k] = at(stops, o.bright ?? (theme === 'dark' ? 50 : 100));
  // warna panel sendiri: seluruh panel, menu, dialog diturunkan dari satu warna (+ kecerahan), teks menyesuaikan kontras
  if (isValidColor(o.panel)) {
    const P = adjust(o.panel, o.panelBright ?? 50); const dk = luminance(P) < 0.3;
    vals['--panel'] = P;
    vals['--panel-2'] = mix(P, dk ? '#ffffff' : '#000000', dk ? 0.05 : 0.035);
    vals['--bg'] = mix(P, '#000000', dk ? 0.35 : 0.07);
    vals['--border'] = mix(P, dk ? '#ffffff' : '#000000', dk ? 0.13 : 0.14);
    vals['--hover'] = mix(P, dk ? '#ffffff' : '#000000', dk ? 0.09 : 0.06);
    vals['--text'] = dk ? '#e2e8f0' : '#0f172a';
    vals['--muted'] = mix(vals['--text'], P, 0.42);
  }
  if (isValidColor(o.mapBg)) vals['--canvas-bg'] = adjust(o.mapBg, o.mapBright ?? 50);
  if (isValidColor(o.accent)) { const A = toHex(hex(o.accent)); vals['--accent'] = A; vals['--accent-ink'] = luminance(A) > 0.35 ? '#0b1220' : '#ffffff'; }
  const bgL = luminance(vals['--canvas-bg']); const lightMap = bgL > 0.35;
  vals['--grid'] = lightMap ? 'rgba(15, 23, 42, 0.09)' : 'rgba(148, 163, 184, 0.12)';
  vals['--grid-text'] = lightMap ? 'rgba(30, 41, 59, 0.75)' : 'rgba(203, 213, 225, 0.70)';
  vals['--map-halo'] = vals['--canvas-bg'];
  // teks & kotak keterangan di atas peta (skala, kompas, legenda) mengikuti terang / gelapnya latar peta
  vals['--map-text'] = lightMap ? '#0f172a' : '#e2e8f0'; vals['--map-muted'] = lightMap ? '#475569' : '#94a3b8';
  const [r, g, b] = hex(vals['--canvas-bg']); const ov = hex(mix(vals['--canvas-bg'], lightMap ? '#ffffff' : '#000000', 0.25));
  vals['--overlay'] = `rgba(${ov[0]}, ${ov[1]}, ${ov[2]}, ${lightMap ? 0.86 : 0.8})`; void r; void g; void b;
  for (const [k, v] of Object.entries(vals)) st.setProperty(k, v);
  return vals;
}
export const PANEL_PRESETS = [
  ['#0b1220', 'Biru malam'], ['#111827', 'Arang'], ['#1f2937', 'Abu gelap'], ['#1e293b', 'Slate'], ['#0f2a24', 'Hijau tua'], ['#1d1b33', 'Ungu tua'],
  ['#334155', 'Abu batu'], ['#94a3b8', 'Abu sedang'], ['#cbd5e1', 'Abu muda'], ['#dde3ea', 'Abu lembut'], ['#d9e6ee', 'Biru pucat'], ['#dbe9e4', 'Hijau pucat']
];
export const ACCENT_PRESETS = [
  ['#2dd4bf', 'Toska'], ['#0d9488', 'Toska tua'], ['#06b6d4', 'Sian'], ['#3b82f6', 'Biru'], ['#6366f1', 'Indigo'], ['#a855f7', 'Ungu'],
  ['#ec4899', 'Merah muda'], ['#ef4444', 'Merah'], ['#f97316', 'Jingga'], ['#22c55e', 'Hijau']
];
export const PRESETS = [
  ['#000000', 'Hitam'], ['#0a1020', 'Biru malam'], ['#111827', 'Abu arang'], ['#1e293b', 'Slate'], ['#334155', 'Abu batu'],
  ['#64748b', 'Abu sedang'], ['#94a3b8', 'Abu muda'], ['#cbd5e1', 'Abu terang'], ['#e2e8f0', 'Kabut'], ['#ffffff', 'Putih'],
  ['#0f2a1f', 'Hijau tua'], ['#0c2333', 'Biru laut']
];
