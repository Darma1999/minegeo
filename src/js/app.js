// MineGeo - aplikasi utama (renderer)
import './numinput.js';
import { S, on, emit, selected, selItems, activeLayer, undo, redo, extent, checkpoint, addLayer, getLayer, imagesTop, setImagesTop } from './state.js';
import { GView } from './view.js';
import * as T from './tools.js';
import * as A from './actions.js';
import { computeSection, drawSection, SV as SECV, infoText as secInfoText, resetView as secReset, setScaleH as secSetScaleH, zoomAt as secZoomAt, snapAt as secSnapAt, viewOf as secViewOf, secMode } from './section.js';
import { installErrorToast, $, $$, esc, fmt, toast, buildMenus, isModalOpen, form, commandPalette, contextMenu, message } from './ui.js';
import * as TH from './theme.js';
import * as OVP from './ovpanel.js';
import * as DSG from './design.js';
import * as EXU from './expandui.js';
import { sideOfPoint } from './modify.js';
import { CMD_ICON } from './cmdicons.js';
import * as AT from './attrtable.js';
import * as SOL from './solidui.js';
import * as TE from './triedit.js';
import './manifoldload.js';
import './lazload.js';
import * as UGI from './ugui.js';
import { t as tr, setLang, getLang, LANGS, startAutoTranslate, trDom, NUM, PLAIN } from './i18n.js';
import { cleanDuplicates } from './cleanupui.js';
import * as DUI from './designui.js';
import { tinIndexOf } from './view.js';
import { bboxOf } from './geom.js';
import { styleForSn, effStyle, invalidateStyles, LINE_TYPES, MARKERS, labelsFor, hasStringLabels, setStrLabel, layerStyleSrc, makeLayerStyles, STYLE_SRC } from './styles.js';
import { dtmStyle } from './dtmstyle.js';
import { fC, fD, fA, fAz, fDeg, fCraw } from './prec.js';
import { dist2, dist3, azimuth } from './geom.js';
import { isDirty, dirtyLayers, FORMATS } from './layerfile.js';
import * as IMG from './imagery.js';
import * as RXU from './rastereditui.js';
import * as LE from './layoutedit.js';
import * as LT from './layout.js';
import * as UPD from './updateui.js';
import * as ODMI from './odmimport.js';
import * as SVI from './svimport.js';
import * as UIC from './uicustom.js';
import * as RUI from './roadui.js';
import * as LG from './layergrp.js';

const api = window.mg || null;

// ---------- ikon ----------
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  cont: I('<path d="M3 18l6-8 5 4"/><circle cx="14" cy="14" r="2"/><path d="M16 12l5-6" stroke-dasharray="2.5 2"/><path d="M18 6h3v3"/>'),
  strvis: I('<path d="M3 6h11M3 12h8M3 18h11"/><path d="M15 12s2-3 4-3 4 3 4 3-2 3-4 3-4-3-4-3z" transform="translate(-2 0)"/><circle cx="19" cy="12" r="1"/>'),
  camera: I('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/><path d="M17.5 4.5l2-1.5"/>'),
  contour: I('<path d="M4 15c2-5 6-8 10-7s6 4 6 7"/><path d="M8 15c1-3 3-4.5 5-4s3 2 3 4"/><path d="M12 15c.5-1 1-1.5 1.5-1.5"/><path d="M3 19h18" opacity=".55"/>'),
  dtm: I('<path d="M3 18l5-9 4 5 3-4 6 8z"/><path d="M8 9l4 9M12 14l3-4M15 10l-3 8" opacity=".55"/>'),
  vol: I('<path d="M3 17l5-6 4 3 3-5 6 8z"/><path d="M3 17v3h18v-3" /><path d="M7 20v-3M11 20v-3M15 20v-3" opacity=".5"/>'),
  ruler2: I('<path d="M4 18L18 4"/><path d="M4 18h5M18 4v5" opacity=".6"/><circle cx="4" cy="18" r="1.6"/><path d="M14 14a6 6 0 00-2.5-4.9" stroke-dasharray="2 2"/>'),
  search: I('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'),
  select: I('<path d="M5 3l14 8-6 2-3 6z"/>'),
  orbit: I('<ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  pivot: I('<circle cx="12" cy="10" r="3"/><path d="M12 13v9"/><path d="M12 2v2M5 10H3M21 10h-2"/><path d="M7 5l-1.4-1.4M17 5l1.4-1.4"/>'),
  point: I('<circle cx="6" cy="7" r="2"/><circle cx="17" cy="6" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="18" cy="16" r="2"/>'),
  line: I('<path d="M4 18l6-9 5 5 5-9"/><circle cx="4" cy="18" r="1.5"/><circle cx="10" cy="9" r="1.5"/><circle cx="15" cy="14" r="1.5"/><circle cx="20" cy="5" r="1.5"/>'),
  poly: I('<path d="M5 8l7-5 7 6-2 10H7z"/>'),
  vmove: I('<circle cx="12" cy="12" r="2.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M10 4l2-2 2 2M10 20l2 2 2-2M4 10l-2 2 2 2M20 10l2 2-2 2"/>'),
  vins: I('<path d="M3 18L10 8l4 6 7-9"/><circle cx="14" cy="14" r="2.2" fill="currentColor"/><path d="M18 19h4M20 17v4"/>'),
  vdup: I('<path d="M3 19l7-10 4 5"/><circle cx="10" cy="9" r="2.2"/><circle cx="17" cy="9" r="2.2" stroke-dasharray="2 1.5"/><path d="M17 15v6M14 18h6"/>'),
  mid: I('<circle cx="4.5" cy="18" r="2.2"/><circle cx="19.5" cy="6" r="2.2"/><path d="M6.4 16.6l3.4-2.7M14.2 10.1l3.4-2.7" stroke-dasharray="2.4 1.6"/><path d="M12 8.6l3.4 3.4-3.4 3.4-3.4-3.4z" fill="currentColor" fill-opacity=".35"/>'),
  vdel: I('<path d="M3 18L10 8l4 6 7-9"/><circle cx="10" cy="8" r="2.2"/><path d="M17 17l4 4M21 17l-4 4"/>'),
  sdel: I('<path d="M3 18l5-7"/><path d="M16 9l5-5"/><path d="M8 11l8-2" stroke-dasharray="2 2.5"/><path d="M10 17l4 4M14 17l-4 4"/>'),
  brk: I('<path d="M3 18l6-6"/><path d="M15 9l6-6"/><path d="M9 6l1 4M14 18l-1-4M6 9l4 1M18 14l-4-1"/>'),
  join: I('<path d="M3 17l5-5"/><path d="M16 12l5-5"/><path d="M8 12h8"/><circle cx="8" cy="12" r="1.8"/><circle cx="16" cy="12" r="1.8"/>'),
  renum: I('<path d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16"/>'),
  clip: I('<path d="M6 3v12a3 3 0 003 3h12"/><path d="M3 6h12a3 3 0 013 3v12"/>'),
  measure: I('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
  xsec: I('<path d="M3 7h18M3 13h18M3 19h18" opacity=".35"/><path d="M3 10l4-3 4 2 4-4 6 3M3 17l5-3 4 1 4-3 5 2"/>'),
  section: I('<path d="M3 20h18"/><path d="M3 16l4-6 4 3 4-7 6 6"/>'),
  identify: I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/><path d="M11 8v.01M11 11v3"/>'),
  pan: I('<path d="M18 11V6a2 2 0 00-4 0v5M14 10V4a2 2 0 00-4 0v6M10 10.5V6a2 2 0 00-4 0v8"/><path d="M18 8a2 2 0 014 0v6a8 8 0 01-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 012.8-2.8L6 15"/>'),
  fit: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
  redo: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
  eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeoff: I('<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.7M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 004.4-1"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  rowsS: I('<path d="M4 5h16M4 9.7h16M4 14.3h16M4 19h16"/>'),
  rowsL: I('<rect x="4" y="4" width="16" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="16" height="6.5" rx="1.5"/>'),
  grpAdd: I('<path d="M3 7h6l2 2h10v4"/><path d="M3 7v12h9"/><path d="M18 15v6M15 18h6"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  saveas: I('<path d="M5 4h10l4 4v7"/><path d="M5 4v16h7"/><path d="M8 4v5h7V4" opacity=".6"/><path d="M15 21l2-5 4 4-5 2z"/><path d="M17 16l2.5-2.5"/>'),
  lock: I('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'),
  unlock: I('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 017.5-2"/>'),
  pinOn: I('<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3z"/><path d="M12 14v6"/>'),
  unpin: I('<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3z" transform="rotate(45 12 12)"/><path d="M12 14v6" transform="rotate(45 12 12)"/>'),
  panels: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16" opacity=".6"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'),
  save: I('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h8V3M8 21v-7h8v7"/>'),
  open: I('<path d="M3 7h6l2 2h10v10H3z"/>'),
  key: I('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>'),
  hide: I('<path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.6 6.6C3.9 8.3 2 12 2 12s4 6 10 6a9.8 9.8 0 005.4-1.6"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>'),
  unhide: I('<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M19 3v4M17 5h4"/>'),
  isolate: I('<rect x="8" y="8" width="8" height="8" rx="1"/><path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4"/>'),
  boundary: I('<path d="M4 8l5-4 8 2 3 7-4 7-9-2z" stroke-dasharray="3 2"/><circle cx="9" cy="10" r="1"/><circle cx="14" cy="9" r="1"/><circle cx="12" cy="14" r="1"/><circle cx="15" cy="15" r="1"/>'),
  clipb: I('<path d="M4 7l6-4 9 3 1 9-7 6-8-3z"/><path d="M8 9l7 2-1 5-5-1z" fill="currentColor" fill-opacity=".25"/>'),
  rotate: I('<path d="M20 12a8 8 0 11-2.3-5.6"/><path d="M20 4v5h-5"/>'),
  scale: I('<rect x="3" y="11" width="10" height="10"/><path d="M13 11l8-8M15 3h6v6"/>'),
  mirror: I('<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L3 17h6zM15 7l6 10h-6z"/>'),
  offset: I('<path d="M3 15l6-8 5 4 7-8"/><path d="M3 21l6-8 5 4 7-8" opacity=".55"/>'),
  move2: I('<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>'),
  triadd: I('<path d="M3 20L12 4l9 16z" stroke-dasharray="2.6 2"/><circle cx="3" cy="20" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="4" r="1.6" fill="currentColor" stroke="none"/><circle cx="21" cy="20" r="1.6" fill="currentColor" stroke="none"/><path d="M12 11v6M9 14h6"/>'),
  triflip: I('<path d="M3 19L12 4l9 15z"/><path d="M8.5 13.5a4 4 0 017 0"/><path d="M15.5 13.5l.2-2.6-2.5.8"/>'),
  tridel: I('<path d="M3 20L12 4l9 16z"/><path d="M12 4v16M7.5 12h9" opacity=".5"/><path d="M16 15l5 5M21 15l-5 5"/>'),
  table: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>'),
  image: I('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>'),
  pin: I('<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'),
  rect: I('<rect x="4" y="6" width="16" height="12"/><path d="M4 21h16" opacity=".5"/>'),
  circle: I('<circle cx="12" cy="12" r="8"/><path d="M12 12h8"/>'),
  arc: I('<path d="M4 18a9 9 0 0 1 16 0"/><circle cx="4" cy="18" r="1.4"/><circle cx="20" cy="18" r="1.4"/><circle cx="12" cy="9.6" r="1.4"/>'),
  ngon: I('<path d="M12 3l8 5v8l-8 5-8-5V8z"/>'),
  ellipse: I('<ellipse cx="12" cy="12" rx="9" ry="5.5"/><path d="M12 12h9" opacity=".55"/>'),
  style: I('<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 000 20c1 0 2-1 2-2 0-1.5-1-1.5-1-3s1-2 2.5-2H18a4 4 0 004-4c0-5-4.5-9-10-9z"/>')
};

ICON.dtmx = I('<path d="M2 15l5-5 4 3 5-6 6 4"/><path d="M2 10l6 4 5-2 4 3 5-2" opacity=".55"/><circle cx="10.4" cy="12.6" r="1.6" fill="currentColor"/><circle cx="16.5" cy="13.4" r="1.6" fill="currentColor"/>');
ICON.bench = I('<path d="M2 20h5v-4h4v-4h4V8h4V4h3"/><path d="M2 20l5-4M11 16l4-4M15 12l4-4" opacity=".45"/>'); ICON.road = I('<path d="M7 21L10 3M17 21L14 3"/><path d="M12 5v2M12 10v3M12 16v3"/>'); ICON.route = I('<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h6a3.5 3.5 0 010 7h-2a3.5 3.5 0 000 7h6"/>');
ICON.trim = I('<path d="M4 20L20 4"/><path d="M3 9h7" /><path d="M14 9h7" stroke-dasharray="2 2.2" opacity=".5"/><path d="M17 12l3 3M20 12l-3 3"/>');
ICON.extend = I('<path d="M20 3v18"/><path d="M3 12h9"/><path d="M12 12h5" stroke-dasharray="2 2"/><path d="M14.5 9.5L17 12l-2.5 2.5"/><circle cx="3" cy="12" r="1.4" fill="currentColor"/>');
ICON.ll = ICON.ruler2; ICON.overlay = I('<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/><path d="M12 7.2a6 6 0 010 9.6" stroke-width="3" opacity=".5"/>'); ICON.attr = I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/>'); ICON.chevUp = I('<path d="M6 15l6-6 6 6"/>'); ICON.chevDown = I('<path d="M6 9l6 6 6-6"/>');
let V;

// dialog Tampilan: kecerahan & warna panel, latar peta, warna aksen — per tema, pratinjau langsung
async function appearanceDialog() {
  const before = TH.loadAppearance(), theme0 = S.settings.theme; const cur = structuredClone(before);
  const sws = (list, tgt) => `<div class="bgsws" data-t="${tgt}">${list.map(([c, n]) => `<button type="button" class="bgsw" data-c="${c}" title="${esc(n)} ${c}" style="background:${c}"></button>`).join('')}</div>`;
  const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const pct = (x) => x + '%'; const rel = (x) => (x === 50 ? 'asli' : (x > 50 ? '+' : '') + (x - 50) * 2 + '%');
  const sec = (t) => ({ key: 'h_' + t, type: 'html', html: `<div class="apsec">${t}</div>` });
  const o0 = cur[theme0];
  const v = await form('Tampilan: panel, latar peta & warna', [
    { key: 'theme', label: 'Tema', type: 'select', value: theme0, options: [{ value: 'dark', label: 'Gelap' }, { value: 'light', label: 'Terang' }] },
    sec('Panel, menu & dialog'),
    { key: 'bd', label: 'Kecerahan tema gelap', type: 'range', min: 0, max: 100, step: 1, value: cur.dark.bright, fmt: pct, show: (x) => x.theme === 'dark', hint: '0 = paling gelap, 50 = bawaan, 100 = abu-abu gelap lebih terang. Berlaku untuk panel & latar peta yang tidak memakai warna sendiri.' },
    { key: 'bl', label: 'Kecerahan tema terang', type: 'range', min: 0, max: 100, step: 1, value: cur.light.bright, fmt: pct, show: (x) => x.theme === 'light', hint: '100 = putih (bawaan), turunkan agar tidak silau (abu-abu lembut). Berlaku untuk panel & latar peta yang tidak memakai warna sendiri.' },
    { key: 'ownP', label: 'Warna panel sendiri', type: 'checkbox', value: !!o0.panel },
    { key: 'pc', label: 'Pilih warna panel', type: 'color', value: o0.panel || cssv('--panel') || '#111a2e', show: (x) => x.ownP },
    { key: 'pcs', type: 'html', html: sws(TH.PANEL_PRESETS, 'pc'), show: (x) => x.ownP },
    { key: 'pb', label: 'Kecerahan warna panel', type: 'range', min: 0, max: 100, step: 1, value: o0.panelBright ?? 50, fmt: rel, show: (x) => x.ownP, hint: 'Tengah = warna apa adanya; geser kiri lebih gelap, kanan lebih terang. Teks otomatis terang / gelap.' },
    sec('Latar peta'),
    { key: 'own', label: 'Warna latar peta sendiri', type: 'checkbox', value: !!o0.mapBg },
    { key: 'bg', label: 'Pilih warna latar', type: 'color', value: o0.mapBg || cssv('--canvas-bg') || '#0a1020', show: (x) => x.own },
    { key: 'sw', type: 'html', html: sws(TH.PRESETS, 'bg'), show: (x) => x.own },
    { key: 'mb', label: 'Kecerahan latar peta', type: 'range', min: 0, max: 100, step: 1, value: o0.mapBright ?? 50, fmt: rel, show: (x) => x.own, hint: 'Tengah = warna apa adanya. Grid, label, skala & kompas menyesuaikan kontras.' },
    sec('Warna aksen (tombol aktif, sorotan)'),
    { key: 'ownA', label: 'Warna aksen sendiri', type: 'checkbox', value: !!o0.accent },
    { key: 'ac', label: 'Pilih warna aksen', type: 'color', value: o0.accent || cssv('--accent') || '#2dd4bf', show: (x) => x.ownA },
    { key: 'acs', type: 'html', html: sws(TH.ACCENT_PRESETS, 'ac'), show: (x) => x.ownA },
    { key: 'n', type: 'html', html: '<p class="muted small">Berlaku langsung. Tema gelap & terang masing-masing menyimpan pengaturannya sendiri. <a href="#" class="bgreset">Kembalikan bawaan tema ini</a></p>' }
  ], {
    okText: 'Simpan',
    onMount: (body, inp) => {
      const fire = (i, ev = 'input') => i.dispatchEvent(new Event(ev, { bubbles: true }));
      body.addEventListener('click', (e) => {
        const b = e.target.closest('.bgsw'); if (b) { const i = inp[b.parentElement.dataset.t]; i.value = b.dataset.c; fire(i); return; }
        if (e.target.closest('.bgreset')) {
          e.preventDefault(); const t = inp.theme.value; cur[t] = TH.APPEAR0()[t]; loadT(t);
        }
      });
      // isi semua kotak dari pengaturan tema t
      const loadT = (t) => {
        const o = cur[t];
        inp.bd.value = cur.dark.bright; inp.bl.value = cur.light.bright;
        inp.ownP.checked = !!o.panel; inp.pc.value = o.panel || TH.applyAppearance(t, { ...cur, [t]: { ...o, panel: '' } })['--panel'];
        inp.pb.value = o.panelBright ?? 50;
        inp.own.checked = !!o.mapBg; inp.bg.value = o.mapBg || TH.applyAppearance(t, { ...cur, [t]: { ...o, mapBg: '' } })['--canvas-bg'];
        inp.mb.value = o.mapBright ?? 50;
        inp.ownA.checked = !!o.accent; inp.ac.value = o.accent || (t === 'dark' ? '#2dd4bf' : '#0f766e');
        [inp.bd, inp.bl, inp.pb, inp.mb].forEach(i => fire(i)); fire(inp.ownA, 'change');
      };
      inp.theme.addEventListener('change', () => loadT(inp.theme.value));
    },
    onChange: (x) => {
      const t = x.theme; if (!t) return; const o = cur[t];
      if (Number.isFinite(x.bd)) cur.dark.bright = x.bd; if (Number.isFinite(x.bl)) cur.light.bright = x.bl;
      o.panel = x.ownP && TH.isValidColor(x.pc) ? x.pc : ''; o.panelBright = Number.isFinite(x.pb) ? x.pb : 50;
      o.mapBg = x.own && TH.isValidColor(x.bg) ? x.bg : ''; o.mapBright = Number.isFinite(x.mb) ? x.mb : 50;
      o.accent = x.ownA && TH.isValidColor(x.ac) ? x.ac : '';
      TH.saveAppearance(cur); applyTheme(t);
    }
  });
  if (!v) { TH.saveAppearance(before); applyTheme(theme0); return null; }
  TH.saveAppearance(cur); applyTheme(v.theme);
  toast('Tampilan disimpan', 'ok');
  return cur;
}
function applyTheme(t) {
  S.settings.theme = t;
  document.documentElement.dataset.theme = t;
  TH.applyAppearance(t);
  try { localStorage.setItem('mg-theme', t); } catch { }
  $('#btnTheme').innerHTML = t === 'dark' ? ICON.sun : ICON.moon;
  if (V) { V.readTheme(); V.render(); }
  renderSection();
}

// Menu disusun per fungsi. { h: '...' } = judul kelompok di dalam menu; { h, sub: 1 } = kelompok itu digambar sebagai anak menu (sampai judul / '-' berikutnya).
// Daftarnya tetap datar: palet perintah, toolbar "Semua: …", dan susunan toolbar tersimpan membaca daftar yang sama.
const MENUS = [
  { label: 'File', items: [
    { h: 'Proyek' },
    { label: 'Proyek baru', cmd: 'new' }, { label: 'Buka proyek (.mgp)…', cmd: 'open', key: 'Ctrl+O' }, { label: 'Proyek terakhir…', cmd: 'recent', key: 'Ctrl+Shift+O' }, { label: 'Simpan proyek', cmd: 'save' }, { label: 'Simpan proyek sebagai…', cmd: 'saveas' }, { label: 'Ganti nama proyek…', cmd: 'rename' }, 
    { h: 'Simpan layer' },
    { label: 'Simpan layer aktif', cmd: 'lsave', key: 'Ctrl+S' }, { label: 'Simpan layer aktif sebagai… (file baru; file asli tetap)', cmd: 'lsaveas', key: 'Ctrl+Shift+S' }, { label: 'Simpan semua layer yang berubah', cmd: 'lsaveall' }, 
    { h: 'Kelola layer', sub: 1 },
    { label: 'Layer baru', cmd: 'layer-new' }, { label: 'Cari layer…', cmd: 'layer-find' }, { label: 'Kelompokkan layer terpilih…', cmd: 'layer-group' }, { label: 'Duplikat layer aktif', cmd: 'layer-dup', key: 'Ctrl+Shift+D' }, { label: 'Kunci / buka kunci layer aktif', cmd: 'layer-lock' }, { label: 'Tabel atribut layer aktif…', cmd: 'attr' }, 
    { h: 'Cetak & gambar' },
    { label: 'Tata letak peta (layout, seperti QGIS)…', cmd: 'layout', key: 'Ctrl+Shift+P' }, { label: 'Plot cepat ke PDF (skala, grid, legenda)…', cmd: 'plot', key: 'Ctrl+P' }, { label: 'Simpan gambar tampilan (PNG)', cmd: 'png' }, 
    { h: 'Aplikasi' },
    { label: 'Pengaturan…', cmd: 'settings' }, { label: 'Pembaruan Perangkat Lunak…', cmd: 'update' }, '-', { label: 'Keluar', cmd: 'quit' }] },
  { label: 'Data', items: [
    { h: 'Impor' },
    { label: 'Impor data… (pilih format / otomatis)', cmd: 'import' }, 
    { h: 'Impor per format', sub: 1 },
    { label: 'String Surpac (.str)…', cmd: 'imp-str' }, { label: 'DTM Surpac (.dtm + .str)…', cmd: 'imp-dtm' }, { label: 'AutoCAD DXF (.dxf)…', cmd: 'imp-dxf' }, { label: 'AutoCAD DWG (.dwg)…', cmd: 'imp-dwg' }, { label: 'Shapefile (.shp)…', cmd: 'imp-shp' }, { label: 'Titik CSV / TXT / XYZ (cepat)…', cmd: 'imp-csv' }, { label: 'GPS GPX (→ UTM)…', cmd: 'imp-gpx' }, { label: 'Google Earth KML (→ UTM)…', cmd: 'imp-kml' }, { label: 'GeoJSON…', cmd: 'imp-geojson' }, { label: 'LandXML TIN (.xml)…', cmd: 'imp-landxml' }, 
    { h: 'Data lapangan' },
    { label: 'Data Studio — buka & edit TXT ala Excel…', cmd: 'field' }, { label: 'Data Studio kosong (ketik koordinat)…', cmd: 'ds-new' }, 
    { h: 'Script Python', sub: 1 },
    { label: 'Surpac Data Studio (script Python)…', cmd: 'pystudio' }, { label: 'Jalankan script Python…', cmd: 'py' }, 
    { h: 'Ekspor' },
    { label: 'Layer → format lain (DWG, DXF, SHP, KML, GPX, GeoJSON, CSV, STR)…', cmd: 'exp-layer' }, { label: 'DTM → format lain (LandXML, DWG, DXF, XYZ, SHP, KML, Surpac)…', cmd: 'exp-dtm' }, { label: 'Konversi format file (banyak file sekaligus)…', cmd: 'convert' }, 
    { h: 'Ekspor cepat', sub: 1 },
    { label: 'Layer aktif → STR Surpac…', cmd: 'exp-str' }, { label: 'Layer & DTM → DXF…', cmd: 'exp-dxf' }, { label: 'Layer → DWG AutoCAD…', cmd: 'exp-dwg' }, { label: 'Layer → KML Google Earth…', cmd: 'exp-kml' }, { label: 'Semua layer tampil → CSV…', cmd: 'exp-csv' }, { label: 'DTM → LandXML…', cmd: 'exp-landxml' }, { label: 'Titik DTM → STR…', cmd: 'exp-dtmstr' }] },
  { label: 'Edit', items: [{ label: 'Undo', cmd: 'undo', key: 'Ctrl+Z' }, { label: 'Redo', cmd: 'redo', key: 'Ctrl+Y' }, 
    { h: 'Pilih' },
    { label: 'Mode pilih per objek (segmen)', cmd: 'selm-segment' }, { label: 'Mode pilih per string (semua segmen se-nomor)', cmd: 'selm-string' }, { label: 'Pilih semua di layer aktif', cmd: 'sellayer', key: 'Ctrl+A' }, { label: 'Balik seleksi (invert)', cmd: 'selinv', key: 'Ctrl+Shift+I' }, 
    { h: 'Pilih menurut nomor, deskripsi, atribut', sub: 1 },
    { label: 'Pilih semua segmen bernomor sama', cmd: 'selsn' }, { label: 'Pilih menurut rentang nomor string… (mis. 1-5, 8, >100)', cmd: 'selsnr' }, { label: 'Pilih berdasarkan deskripsi…', cmd: 'seldesc' }, { label: 'Pilih objek di dalam polygon terpilih (⊡)', cmd: 'selm-inpoly' }, { label: 'Pilih dengan ekspresi atribut (tabel atribut)…', cmd: 'attr' }, { label: 'Kembalikan seleksi sebelumnya', cmd: 'selprev' }, 
    { h: 'Salin & hapus' },
    { label: 'Potong objek terpilih (Cut — pindah ke layer lain)', cmd: 'cut', key: 'Ctrl+X' }, { label: 'Salin objek terpilih', cmd: 'copy', key: 'Ctrl+C' }, { label: 'Tempel ke layer aktif', cmd: 'paste', key: 'Ctrl+V' }, { label: 'Tempel ke layer… (pilih layer tujuan / geser / nomor)', cmd: 'paste2', key: 'Ctrl+Shift+V' }, { label: 'Salin ke layer…', cmd: 'copyto' }, { label: 'Pindah ke layer…', cmd: 'moveto' }, { label: 'Hapus objek terpilih', cmd: 'del', key: 'Del' }] },
  { label: 'Gambar', items: [
    { h: 'Digitize' },
    { label: 'Titik', cmd: 'tool-point' }, { label: 'Garis / polyline', cmd: 'tool-line' }, { label: 'Polygon', cmd: 'tool-poly' },
    { label: 'Lanjutkan garis / cabang dari vertex (LJ)', cmd: 'dup-extend' }, { label: 'Garis panjang, azimuth & grade — interaktif (LL)', cmd: 'tool-ll' }, { label: 'Ketik koordinat titik…', cmd: 'typecoord' }, { label: 'Nomor string & deskripsi digitasi…', cmd: 'digsn' },
    { h: 'Bentuk (ala AutoCAD — parameter di panel melayang)' },
    { label: 'Persegi panjang', cmd: 'tool-rect' }, { label: 'Lingkaran', cmd: 'tool-circle' }, { label: 'Busur', cmd: 'tool-arc' },
    { label: 'Poligon beraturan', cmd: 'tool-ngon' }, { label: 'Elips', cmd: 'tool-ellipse' }] },
  { label: 'Titik & String', items: [
    { h: 'Titik (vertex)' },
    { label: 'Pindah titik presisi (MV)', cmd: 'tool-vmove' }, { label: 'Sisip titik pada segmen', cmd: 'tool-vins' }, { label: 'Hapus titik (pilih bila bertumpuk)', cmd: 'tool-vdel' }, { label: 'Gandakan titik di tempat (XY sama — tepi tegak)', cmd: 'dup-dup' }, 
    { h: 'Garis & string' },
    { label: 'Trim — potong garis di garis batas', cmd: 'tool-trim' }, { label: 'Extend — perpanjang garis sampai garis batas', cmd: 'tool-extend' }, 
    { h: 'Opsi trim & extend', sub: 1 },
    { label: 'Trim / extend: Z ikut kemiringan garis', cmd: 'trimz-follow' }, { label: 'Trim / extend: Z tetap (tidak ikut kemiringan)', cmd: 'trimz-keep' }, { label: 'Trim / extend: Z dari garis batas', cmd: 'trimz-edge' }, { label: 'Batas trim / extend: semua garis tampil', cmd: 'trime-all' }, { label: 'Batas trim / extend: objek terpilih saja', cmd: 'trime-sel' }, 
    { h: 'Pecah & hapus segmen (Break)', sub: 1 },
    { label: 'Break di titik', cmd: 'brk-point' }, { label: 'Break antar 2 vertex (→ titik mandiri)', cmd: 'brk-edge' }, { label: 'Break segmen → titik mandiri', cmd: 'brk-segment' }, { label: 'Break string → titik mandiri', cmd: 'brk-string' }, { label: 'Hapus segmen (Break → Hapus segmen)', cmd: 'brk-del' }, { label: 'Hapus string berdasarkan nomor…', cmd: 'del-sn' }, 
    { h: 'Gabung string (Join)', sub: 1 },
    { label: 'Gabungkan objek terpilih (ujung terdekat)', cmd: 'join-sel' }, { label: 'Join string sama', cmd: 'join-same' }, { label: 'Join antar string berbeda', cmd: 'join-any' }, 
    { h: 'String' },
    { label: 'Ganti nomor string…', cmd: 'renum' }, { label: 'Tutup / buka string', cmd: 'close' }, { label: 'Balik arah string', cmd: 'reverse' }, { label: 'Set / drape elevasi…', cmd: 'setz' }, 
    { h: 'Ubah jenis & nilai titik', sub: 1 },
    { label: 'Ubah garis ↔ titik', cmd: 'type' }, { label: 'Konversi terpilih menjadi titik…', cmd: 'topts' }, { label: 'Ubah X / Y / Z / deskripsi dengan ekspresi…', cmd: 'ptexpr' }, 
    { h: 'Bersihkan' },
    { label: 'Hapus objek duplikat / titik bertumpuk (OVERKILL)…', cmd: 'clean-dup' }] },
  { label: 'Modifikasi', items: [
    { h: 'Objek terpilih' },
    { label: 'Pindah dengan 2 titik (dari → ke)', cmd: 'move2' }, { label: 'Salin dengan 2 titik', cmd: 'copy2' }, { label: 'Geser ΔX ΔY ΔZ…', cmd: 'movexyz' }, { label: 'Putar (sudut, titik pusat)…', cmd: 'rotate' }, { label: 'Putar dengan referensi (titik pusat + titik kedua → titik tujuan)…', cmd: 'rotref' }, { label: 'Skala (faktor, titik dasar)…', cmd: 'scale' }, { label: 'Cermin (garis 2 titik)…', cmd: 'mirror' }, { label: 'Offset / Expand string (jenjang, berm, ke elevasi, ke DTM)…', cmd: 'offset' }, 
    { h: 'Desain lereng & pit' },
    { label: 'Desain lereng berjenjang (pit / timbunan)…', cmd: 'design' }, { label: 'Pit / disposal dari batas & target volume…', cmd: 'tvol' }, 
    { h: 'Desain jalan' },
    { label: 'Desain jalan (kendaraan, tikungan, superelevasi, lereng berjenjang)…', cmd: 'design-road' }, { label: 'Rute jalan otomatis — klik titik awal & akhir…', cmd: 'route' }, { label: 'Laporan grade jalan (ke tata letak)…', cmd: 'road-grade' }, { label: 'Jalan sederhana (lebar & grade tetap)…', cmd: 'design-road-simple' }, 
    { h: 'Boundary & klip' },
    { label: 'Buat boundary otomatis (titik terluar / tepi DTM)…', cmd: 'bnd' }, { label: 'Klip dengan string batas terpilih…', cmd: 'clip-sel' }, { label: 'Klip manual (digitize batas)', cmd: 'tool-clip' }] },
  { label: 'DTM', items: [
    { h: 'Buat & edit' },
    { label: 'Buat DTM (TIN + breakline) dari layer…', cmd: 'dtm-new' }, { label: 'Potong DTM dengan polygon batas…', cmd: 'dtm-clip' }, 
    { h: 'Error breakline', sub: 1 },
    { label: 'Daftar error breakline…', cmd: 'dtm-errors' }, { label: 'Hapus tanda error breakline', cmd: 'dtm-errclear' }, 
    { h: 'Edit segitiga (DTM & solid)', sub: 1 },
    { label: 'Hapus segitiga (klik / kotak)', cmd: 'tool-tridel' }, { label: 'Tambah segitiga — klik 3 titik', cmd: 'tool-triadd' }, { label: 'Balik arah segitiga — klik', cmd: 'tool-triflip' }, { label: 'Hapus segitiga panjang / tipis…', cmd: 'dtm-longtri' }, 
    { h: 'File Surpac' },
    { label: 'Simpan DTM (.dtm + .str)', cmd: 'dtm-save' }, { label: 'Simpan DTM sebagai…', cmd: 'dtm-saveas' }, { label: 'Buka DTM Surpac…', cmd: 'imp-dtm' }, 
    { h: 'Turunan' },
    { label: 'Buat kontur…', cmd: 'contour' }, { label: 'Garis perpotongan 2 DTM (daylight)…', cmd: 'dtm-x' }, { label: 'Boundary dari tepi DTM…', cmd: 'bnd' }, { label: 'Info DTM', cmd: 'dtm-info' }, 
    { h: 'Ubah & atur kontur', sub: 1 },
    { label: 'Ubah / perbarui kontur (layer aktif)…', cmd: 'contour-edit' }, { label: 'Gaya & label kontur — real time (layer aktif)…', cmd: 'contour-style' }] },
  { label: 'Solid', items: [
    { h: 'Buat solid' },
    { label: 'Solid di antara 2 permukaan / 2 situasi (atau DTM ke elevasi)…', cmd: 'solid-2dtm' }, { label: 'Solid dari polygon — ekstrusi / loft antar polygon…', cmd: 'solid-new' }, 
    { h: 'Underground (tambang bawah tanah)', sub: 1 },
    { label: 'Terowongan dari centerline (kotak, tapal kuda, lingkaran, gambar sendiri)…', cmd: 'ug-drive' }, { label: 'Solid dari titik & garis total station…', cmd: 'ug-ts' }, { label: 'Solid dari penampang (drift, raise, stope)…', cmd: 'ug-sec' }, { label: 'Solid dari point cloud scanner (LAS, LAZ, E57, PLY, PTS, PTX, XYZ)…', cmd: 'ug-pc' }, { label: 'Gabung bukaan di persimpangan…', cmd: 'ug-join' }, { label: 'Desain vs aktual: overbreak & underbreak…', cmd: 'ug-ob' }, { label: 'Kemajuan per periode: meter maju, volume, tonase…', cmd: 'ug-adv' }, 
    { h: 'Laporan & identifikasi' },
    { label: 'Laporan volume solid (volume, tonase, per jenjang, validasi)…', cmd: 'solid-an' }, { label: 'Identifikasi solid — klik solid di peta', cmd: 'tool-identify' }, { label: 'Penampang — irisan solid & luasnya', cmd: 'tool-section' }, 
    { h: 'Periksa & perbaiki' },
    { label: 'Periksa solid & tandai tepi terbuka di peta…', cmd: 'solid-check' }, { label: 'Perbaiki solid otomatis (titik kembar, arah normal, tutup lubang)…', cmd: 'solid-repair' }, 
    { h: 'Edit segitiga', sub: 1 },
    { label: 'Tambah segitiga — klik 3 titik (tutup lubang manual)', cmd: 'tool-triadd' }, { label: 'Balik arah segitiga — klik', cmd: 'tool-triflip' }, { label: 'Hapus segitiga (klik / kotak)', cmd: 'tool-tridel' }, 
    { h: 'Ubah & tampilkan' },
    
    { h: 'Boolean (ala Surpac / Vulcan / Deswik)', sub: 1 },
    { label: 'Irisan solid (A ∩ B)…', cmd: 'solid-bool-int' }, { label: 'Kurangi solid (A − B)…', cmd: 'solid-bool-sub' }, { label: 'Gabung solid (A ∪ B) — bagian tumpang dihitung sekali…', cmd: 'solid-bool-uni' }, { label: 'Belah solid dengan permukaan DTM / elevasi…', cmd: 'solid-splitby' }, 
    { h: 'Satukan & pisah objek', sub: 1 },
    { label: 'Satukan beberapa solid sebagai satu objek…', cmd: 'solid-merge' }, { label: 'Pisah solid per bagian terpisah…', cmd: 'solid-split' }, 
    { h: 'Tampilan solid', sub: 1 },
    { label: 'Solid padat & jelas (atas / samping / bawah beda nada + garis tepi)', cmd: 'solid-look-solid' }, { label: 'Solid tembus pandang (x-ray)', cmd: 'solid-look-xray' }] },
  { label: 'Analisis', items: [
    { h: 'Volume' },
    { label: 'Volume cut / fill (eksak)…', cmd: 'vol' }, { label: 'Volume stockpile (eksak)…', cmd: 'vol-sp' },
    { h: 'Ukur & periksa' },
    { label: 'Identifikasi titik / objek', cmd: 'tool-identify' }, { label: 'Ukur jarak, azimuth & kemiringan', cmd: 'tool-measure' }, { label: 'Penampang (section)', cmd: 'tool-section' }, { label: 'Penampang dari garis / string di peta', cmd: 'section-pick' }, { label: 'Penampang dari garis terpilih (banyak, berurutan)…', cmd: 'xsec' },
    { label: 'Pergi ke koordinat…', cmd: 'goto', key: 'Ctrl+Shift+G' }] },
  { label: 'Survey', items: [
    { h: 'Unduh format Excel untuk data lapangan' },
    { label: 'Unduh format Excel waterpass…', cmd: 'survey-tpl-level' },
    { label: 'Unduh format Excel poligon (sudut & jarak)…', cmd: 'survey-tpl-trav' },
    { label: 'Unduh format Excel kalibrasi titik (koordinat)…', cmd: 'survey-tpl-kal' },
    { h: 'Poligon & titik kontrol' },
    { label: 'Data mentah lapangan: impor, periksa & sunting (jendela terpisah)…', cmd: 'survey' },
    { label: 'Perataan poligon — Bowditch, Bowditch berbobot, Transit…', cmd: 'survey-poligon' },
    { label: 'Least square 3D, resection & underground (X Y Z) + uji chi-square…', cmd: 'survey-ls' },
    { label: 'Kalibrasi titik koordinat (X Y Z) ke BM yang benar…', cmd: 'survey-kal' },
    { h: 'Waterpass' },
    { label: 'Perataan waterpass (sipat datar)…', cmd: 'survey-level' },
    { h: 'Rencana & laporan' },
    { label: 'Simulasi ketelitian sebelum mengukur / tembusan (breakthrough)…', cmd: 'survey-sim' },
    { label: 'Laporan survey: circular error, status titik, PDF / Excel…', cmd: 'survey-report' }] },
  { label: 'GIS & Citra', items: [
    { h: 'Foto & citra' },
    { label: 'Pengolah foto udara (ODM) — ortofoto, DSM & DTM dari foto drone (jendela terpisah)…', cmd: 'odm' }, { label: 'Foto udara — overlay desain di foto drone (jendela terpisah)', cmd: 'photo' }, { label: 'Muat orthophoto / citra (GeoTIFF, JPG + world file)…', cmd: 'ortho' }, { label: 'Citra satelit online (Esri / Google / OSM)…', cmd: 'sat' }, { label: 'Georeferensi citra dengan 2 titik', cmd: 'georef' }, { label: 'Edit citra / raster: potong, warna, gabung, ekspor…', cmd: 'imgedit' }, { label: 'Cache citra & tile satelit (lihat / hapus)…', cmd: 'imgcache' }, 
    { h: 'GIS' },
    { label: 'Tabel atribut layer aktif (ATTR)', cmd: 'attr' }, { label: 'Overlay vektor (OV)…', cmd: 'overlay' }, 
    { h: 'Overlay vektor langsung', sub: 1 },
    { label: '   Intersection (irisan + atribut)', cmd: 'ov-intersection' }, { label: '   Union (gabungan + atribut)', cmd: 'ov-union' }, { label: '   Clip (potong dengan polygon)', cmd: 'ov-clip' }, { label: '   Difference (selisih)', cmd: 'ov-difference' }, { label: '   Symmetrical Difference', cmd: 'ov-symdifference' }, { label: 'Pilih objek di dalam polygon terpilih (SELIN)', cmd: 'selm-inpoly' }, 
    { h: 'Koordinat' },
    { label: 'Sistem koordinat proyek (zona UTM)…', cmd: 'crs' }] },
  { label: 'Tampilan', items: [
    { h: 'Arah pandang' },
    { label: 'Zoom ke semua data', cmd: 'fit' }, 
    { h: 'Ganti arah pandang', sub: 1 },
    { label: 'Plan / Top (P atau T)', cmd: 'v-plan', key: 'Home' }, { label: 'Lihat ke Utara', cmd: 'v-n' }, { label: 'Lihat ke Timur', cmd: 'v-e' }, { label: 'Lihat ke Selatan', cmd: 'v-s' }, { label: 'Isometrik', cmd: 'v-iso' }, 
    { h: 'Tampil / sembunyi' },
    { label: 'Sembunyikan objek terpilih', cmd: 'hide' }, { label: 'Tampilkan hanya objek terpilih (isolasi)', cmd: 'isolate' }, { label: 'Tampilkan semua objek tersembunyi', cmd: 'unhide' }, { label: 'Tampil / sembunyi per nomor string…', cmd: 'strvis' }, 
    { h: 'Style & label' },
    { label: 'Kelola style string (project)…', cmd: 'styles' }, { label: 'Style layer aktif saja…', cmd: 'styles-layer' }, { label: 'Warna menurut style / layer', cmd: 'colormode' }, 
    { h: 'Label & vertex', sub: 1 },
    { label: 'Label nomor string', cmd: 'lbl-sn' }, { label: 'Label deskripsi', cmd: 'lbl-desc' }, { label: 'Label elevasi', cmd: 'lbl-z' }, { label: 'Label per nomor string (layer aktif)…', cmd: 'lbl-str' }, { label: 'Label vertex layer aktif…', cmd: 'vlabel' }, { label: 'Tampilkan vertex', cmd: 'vtx' }, 
    { h: 'Impor & ekspor style', sub: 1 },
    { label: 'Impor style .ssi / .mgs…', cmd: 'imp-ssi' }, { label: 'Ekspor style .mgs…', cmd: 'exp-style' }, 
    { h: 'Layar' },
    { label: 'Tema gelap / terang', cmd: 'theme' }, { label: 'Bahasa / Language…', cmd: 'lang' }, 
    { h: 'Grid, legenda & warna', sub: 1 },
    { label: 'Grid', cmd: 'grid' }, { label: 'Legenda DTM', cmd: 'legend' }, { label: 'Warna & kecerahan panel / peta…', cmd: 'appearance' }, 
    { h: 'Panel (tampil / sembunyi)', sub: 1 },
    { label: 'Panel Layer (tampil / sembunyi)', cmd: 'pnl-layers' }, { label: 'Panel DTM (tampil / sembunyi)', cmd: 'pnl-dtm' }, { label: 'Panel Solid (tampil / sembunyi)', cmd: 'pnl-solid' }, { label: 'Panel Citra (tampil / sembunyi)', cmd: 'pnl-img' }, { label: 'Panel Properti (tampil / sembunyi)', cmd: 'pnl-props' }, { label: 'Panel Baris perintah (tampil / sembunyi)', cmd: 'pnl-cmd' }, { label: 'Ciutkan riwayat baris perintah', cmd: 'cmd-col' }, { label: 'Sematkan / sembunyi otomatis panel kiri', cmd: 'pin-left' }, { label: 'Sematkan / sembunyi otomatis panel Properti', cmd: 'pin-right' }, 
    { h: 'Ruang kerja per pekerjaan', sub: 1 },
    { label: 'Ruang kerja: Survey', cmd: 'ws-survey' }, { label: 'Ruang kerja: DTM & Volume', cmd: 'ws-dtm' }, { label: 'Ruang kerja: Desain', cmd: 'ws-desain' }, { label: 'Ruang kerja: Underground', cmd: 'ws-ug' }, { label: 'Ruang kerja: Foto & GIS', cmd: 'ws-foto' }, { label: 'Ruang kerja: Cetak', cmd: 'ws-cetak' }, { label: 'Ruang kerja: Bawaan (semua alat)', cmd: 'ws-bawaan' },
    { h: 'Atur toolbar & panel', sub: 1 },
    { label: 'Atur tampilan — toolbar & panel (seret & lepas)…', cmd: 'uicustom' }, { label: 'Atur tata letak panel…', cmd: 'panels' }, { label: 'Atur toolbar — tampil / sembunyi kelompok…', cmd: 'tbcfg' }, { label: 'Kunci / buka kunci tata letak', cmd: 'tb-lock' }, { label: 'Toolbar: tampilkan semua perintah', cmd: 'tb-all' }, { label: 'Toolbar: kembalikan bawaan', cmd: 'tb-reset' }, { label: 'Ruang kerja (simpan / pakai tata letak)…', cmd: 'workspace' }] },
  { label: 'Bantuan', items: [{ label: 'Cari perintah…', cmd: 'palette' }, { label: 'Daftar pintasan keyboard', cmd: 'keys' }, { label: 'Panduan singkat', cmd: 'help', key: 'F1' }, { label: 'Periksa pembaruan…', cmd: 'update' }, { label: 'Tentang MineGeo', cmd: 'about' }] }
];

const BRK_NAMES = { point: 'Break di titik', edge: 'Break antar 2 vertex', del: 'Hapus segmen (DS)', segment: 'Break segmen → titik mandiri', string: 'Break string → titik mandiri' };
const DUP_NAMES = { extend: 'Duplikat vertex: tambah titik dari vertex', dup: 'Duplikat vertex di tempat (1 → 2 titik)', standalone: 'Salin vertex jadi titik mandiri' };
const JOIN_NAMES = { same: 'Join string sama', any: 'Join antar string berbeda' };
const TRIMZ_NAMES = { follow: 'Trim / extend: Z ikut kemiringan garis (diinterpolasi / grade diteruskan)', keep: 'Trim / extend: Z tetap — sama dengan titik ujung / vertex terdekat yang dipertahankan', edge: 'Trim / extend: Z diambil dari garis batas di titik potong' };
const TRIME_NAMES = { all: 'Batas trim / extend: semua garis yang tampil', sel: 'Batas trim / extend: hanya objek terpilih (pilih batas dulu dengan alat Pilih)' };
// daftar semua perintah untuk "Cari perintah": dari menu (dengan jalur menu) + alias baris perintah
function openPalette() {
  const seen = new Set(); const out = [];
  for (const m of MENUS) {
    let head = '';
    for (const it of m.items) {
      if (it === '-') continue; if (it.h) { head = it.h; continue; }
      const al = (CMDS.find(c => c[1] === it.cmd) || [[]])[0];
      const key = KEYS[it.cmd] || (it.key && !(al || []).includes(it.key) ? it.key : '');
      out.push({ label: tr(it.label), path: tr(m.label) + (head ? ' › ' + tr(head) : ''), key, aliases: al, cmd: it.cmd }); seen.add(it.cmd);
    }
  }
  for (const [al, cmd, desc] of CMDS) if (!seen.has(cmd)) { out.push({ label: desc, path: tr('Baris perintah'), key: KEYS[cmd] || '', aliases: al, cmd }); seen.add(cmd); }
  commandPalette(out, (cmd) => runUI(cmd));
}
// ---------- menu klik kanan di layar ----------
on('ctxmenu', ({ x, y, hit }) => {
  if (hit && !S.sel.some(r => r.itemId === hit.item.id)) { S.sel = [{ layerId: hit.layer.id, itemId: hit.item.id }]; S.activeLayerId = hit.layer.id; emit('selection'); }
  const sel = selItems(); const k = (c) => [KEYS[c], (CMDS.find(x => x[1] === c) || [[]])[0][0]].filter(Boolean).join(' · ');
  const it = (label, cmd) => ({ label, key: k(cmd), fn: () => runUI(cmd) });
  const items = [];
  if (sel.length) {
    const sns = [...new Set(sel.map(s => s.item.sn))]; const one = sel.length === 1 ? sel[0].item : null;
    items.push({ h: sel.length === 1 ? `String ${one.sn} • ${one.type === 'points' ? one.pts.length + ' titik mandiri' : one.pts.length + ' titik' + (one.closed ? ', tertutup' : '')}` : `${sel.length} objek terpilih` });
    items.push(it('Pindah (2 titik)', 'move2'), it('Salin (2 titik)', 'copy2'), it('Putar…', 'rotate'), it('Skala…', 'scale'), it('Cermin…', 'mirror'));
    if (one && one.type === 'line') items.push(it('Offset / Expand…', 'offset'), it('Desain lereng / jalan dari garis ini…', 'design'));
    items.push('-', it('Ganti nomor string…', 'renum'), it('Tutup / buka string', 'close'), it('Balik arah', 'reverse'), it('Set / drape elevasi…', 'setz'));
    items.push('-', it('Sembunyikan objek ini', 'hide'), it('Tampilkan hanya objek ini', 'isolate'),
      { label: `Sembunyikan string ${sns.join(', ')}`, key: '', fn: () => { checkpoint(); const n = A.hideStrings(sns, true); toast(`${n} segmen string ${sns.join(', ')} disembunyikan — Ctrl+G tampilkan semua`, 'ok'); } },
      { label: `Tampilkan hanya string ${sns.join(', ')}`, key: '', fn: () => { checkpoint(); const n = A.showOnlyStrings(sns); toast(`Hanya string ${sns.join(', ')} yang tampil (${n} segmen lain disembunyikan)`, 'ok'); } });
    if (sel.length >= 2) items.push('-', it('Gabungkan objek terpilih (join)', 'join-sel'));
    if (sel.some(s => s.item.type === 'line' && s.item.closed)) items.push('-', it('Klip data dengan batas ini…', 'clip-sel'), it('Pilih objek di dalam polygon ini (⊡)', 'selm-inpoly'), it('Overlay dengan polygon terpilih…', 'overlay'));
    items.push(it('Tabel atribut layer ini…', 'attr'));
    items.push('-', it('Salin', 'copy'), { label: 'Hapus', key: 'Delete', danger: true, fn: () => run('del') });
    items.push('-');
  }
  if (!sel.length) items.push({ h: 'Gambar' }, it('Garis', 'tool-line'), it('Polygon', 'tool-poly'), it('Titik', 'tool-point'), it('Lanjutkan garis', 'dup-extend'), it('Ketik koordinat…', 'typecoord'), it('Persegi panjang', 'tool-rect'), it('Lingkaran', 'tool-circle'), { h: 'Tampilan' });
  items.push(it('Tampilkan semua yang tersembunyi', 'unhide'), it('Tampil / sembunyi per string…', 'strvis'), it('Zoom ke semua data', 'fit'));
  if (!sel.length) items.push(it('Plan / Top', 'v-plan'), it('Cari perintah…', 'palette'));
  else items.push({ label: 'Batal pilih', key: 'Esc', fn: () => { S.sel = []; emit('selection'); } });
  contextMenu(x, y, items);
});
function showShortcuts() {
  const name = (c) => { for (const m of MENUS) for (const x of m.items) if (x.cmd === c) return x.label; const d = CMDS.find(x => x[1] === c); return d ? d[2] : c; };
  const groups = [['File & edit', /^Ctrl\+(N|O|I|S|Shift\+S|Alt\+S|Z|Y|Shift\+Z|C|V|Shift\+V|A|K|D)$|^Delete$/], ['Tampil / sembunyi & panel', /^Ctrl\+(H|Shift\+H|G|Shift\+G|B)$|^F4$/], ['Tombol fungsi', /^F\d|^Home$/], ['Bentuk ala AutoCAD (Alt + angka)', /^Alt\+\d$/], ['Alat (Alt + huruf)', /^Alt\+/]];
  const used = new Set();
  const html = groups.map(([t, rx]) => `<h4>${t}</h4><table class="rep keys">${SHORTCUTS.filter(([k]) => rx.test(k) && !used.has(k) && used.add(k)).map(([k, c]) => `<tr><td><kbd>${k}</kbd></td><td>${esc(name(c))}</td></tr>`).join('')}</table>`).join('') +
    `<h4>Baris perintah</h4><p class="muted">Ketik singkatan lalu <b>Spasi / Enter</b>, mis. <b>L</b> garis, <b>P</b> / <b>T</b> plan, <b>M</b> pindah, <b>RO</b> putar, <b>O</b> offset, <b>BND</b> boundary, <b>HS</b> tampil per string, <b>LJ</b> lanjutkan garis, <b>NS</b> nomor string, <b>REC</b> persegi, <b>CI</b> lingkaran, <b>ARC</b> busur, <b>NGON</b> poligon, <b>EL</b> elips, <b>CONT</b> kontur. Saat menggambar bentuk, opsi diketik seperti AutoCAD (mis. <b>T</b>, <b>D</b>, <b>2P</b>, <b>3P</b>) dan angka langsung menjadi jari-jari / panjang. <b>Ctrl+K</b> untuk mencari semua perintah. Klik kanan di layar untuk menu cepat.</p>`;
  message('Daftar pintasan keyboard', html, { wide: true });
}
function setToolOpt(tool, v) {
  if (tool === 'brk') { S.settings.brkMode = v; toast(BRK_NAMES[v]); }
  else if (tool === 'join') { S.settings.joinMode = v; toast(JOIN_NAMES[v]); }
  else if (tool === 'vdup') { S.settings.dupMode = v; toast(DUP_NAMES[v]); }
  else if (tool === 'trimz') { S.settings.trimZ = v; toast(TRIMZ_NAMES[v]); T.invalidateProj(); }
  else if (tool === 'trime') { S.settings.trimEdges = v; toast(TRIME_NAMES[v]); T.invalidateProj(); }
  try { localStorage.setItem('mg-edit-opts', JSON.stringify({ brkMode: S.settings.brkMode, joinMode: S.settings.joinMode, dupMode: S.settings.dupMode, trimZ: S.settings.trimZ, trimEdges: S.settings.trimEdges })); } catch { }
  renderRight();
}
function setSelShape(m) {
  S.settings.selShape = m; T.cancelLasso();
  if (S.tool !== 'select') setTool('select');
  $$('.selsh').forEach(b => { if (b.dataset.sh !== 'cross') b.classList.toggle('on', b.dataset.sh === m); });
  toast({ rect: 'Seleksi kotak', lasso: 'Seleksi bebas: seret untuk menggambar area (klik tanpa seret = pilih objek)', poly: 'Seleksi polygon: klik titik-titik area, Enter / klik kanan / klik ganda = selesai, Backspace = mundur, Esc = batal' }[m]);
}
function setSelMode(m) {
  S.selMode = m;
  if (S.tool !== 'select') setTool('select');
  $$('.selm').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  emit('selection');
  toast({ segment: 'Mode pilih: per objek (segmen)', string: 'Mode pilih: per string — semua segmen bernomor sama ikut terpilih', vertex: 'Mode pilih: per vertex — klik / seret kotak di titik, Delete untuk hapus' }[m]);
}
async function pickDTMId(title) {
  if (!S.project.dtms.length) { toast('Belum ada DTM', 'warn'); return null; }
  if (S.project.dtms.length === 1) return S.project.dtms[0].id;
  const v = await form(title, [{ key: 'd', label: 'DTM', type: 'select', options: S.project.dtms.map(d => ({ value: String(d.id), label: d.name + (A.isDtmDirty(d) ? '  ●' : '') })) }], { okText: 'Lanjut' });
  return v ? +v.d : null;
}

// Perintah yang aman dijalankan saat dialog parameter masih terbuka (tidak mengubah data / tidak membuka dialog lain)
const SAFE_TOOLS = new Set(['select', 'pan', 'orbit', 'identify', 'measure']);
const SAFE_WHILE_DIALOG = (c) => /^(v-|lbl-|pnl-|pin-|selm-)/.test(c) || ['fit', 'grid', 'vtx', 'hide', 'unhide', 'isolate', 'theme'].includes(c) || (c.startsWith('tool-') && SAFE_TOOLS.has(c.slice(5)));
export { SAFE_WHILE_DIALOG };
async function run(cmd) {
  if (typeof cmd === 'string' && cmd.startsWith('solid-an:')) return SOL.analyzeSolid(+cmd.slice(9));
  if (isModalOpen() && !SAFE_WHILE_DIALOG(cmd)) { toast('Selesaikan atau tutup dialog yang terbuka dulu — saat dialog terbuka hanya navigasi, tampilan, pilih, identifikasi & ukur yang bisa dipakai', 'warn'); return; }
  switch (cmd) {
    case 'new': return A.newProject();
    case 'open': return A.openProject();
    case 'save': return A.saveProject(false);
    case 'lsave': return A.saveLayer(S.activeLayerId, false);
    case 'lsaveas': return A.saveLayer(S.activeLayerId, true);
    case 'lsaveall': return A.saveAllLayers();
    case 'vtx': S.settings.showVertices = !S.settings.showVertices; syncLabelBtns(); V.needsStrings = true; V.render(); return;
    case 'saveas': return A.saveProject(true);
    case 'rename': return A.renameProject();
    case 'png': { const url = V.png(), A0 = V.mapAffine(); return A.exportPNG(url, (S.project.name || 'minegeo') + '.png', { A: A0, crs: S.project.crs, why: 'tanpa georeferensi (tampilan 3D / penampang) — pakai tampilan Plan supaya bergeoreferensi' }); }
    case 'quit': return requestClose();
    case 'import': return A.importAny();
    case 'solid-new': return SOL.createSolid();
    case 'solid-an': return SOL.analyzeSolid();
    case 'solid-2dtm': return SOL.solidBetweenDialog();
    case 'solid-check': return SOL.checkSolids();
    case 'solid-repair': return SOL.repairSolids();
    case 'solid-merge': return SOL.mergeSolids();
    case 'solid-split': return SOL.splitSolid();
    case 'solid-bool-int': return SOL.booleanDialog('intersect');
    case 'solid-bool-sub': return SOL.booleanDialog('subtract');
    case 'solid-bool-uni': return SOL.booleanDialog('union');
    case 'solid-splitby': return SOL.splitSolidDialog();
    case 'ug-drive': return UGI.driveDialog();
    case 'ug-ts': return UGI.surveyDialog('pts');
    case 'ug-sec': return UGI.surveyDialog('sec');
    case 'ug-pc': return UGI.cloudDialog();
    case 'ug-join': return UGI.joinDialog();
    case 'ug-ob': return UGI.overbreakDialog();
    case 'ug-adv': return UGI.advanceDialog();
    case 'solid-look-solid': return SOL.solidLook('solid');
    case 'solid-look-xray': return SOL.solidLook('xray');
    case 'clean-dup': return cleanDuplicates();
    case 'lang': return chooseLang();
    case 'imp-str': return A.importSTR(); case 'imp-dxf': return A.importDXF(); case 'imp-dwg': return A.importDWG(); case 'imp-shp': return A.importSHP();
    case 'imp-csv': return A.importCSV(); case 'imp-gpx': return A.importGPX(); case 'imp-ssi': return A.importSSI();
    case 'imp-kml': return A.importKML(); case 'imp-geojson': return A.importGeoJSON(); case 'imp-landxml': return A.importLandXML();
    case 'exp-layer': return A.exportLayersAs(); case 'exp-dwg': return A.exportLayersAs('dwg'); case 'exp-kml': return A.exportLayersAs('kml');
    case 'exp-dtm': return A.exportDTMAs(); case 'exp-landxml': return A.exportDTMAs(null, 'landxml'); case 'convert': return A.convertFiles();
    case 'exp-str': return A.exportSTRActive(); case 'exp-dxf': return A.exportDXFAll();
    case 'exp-csv': return A.exportCSVAll(); case 'exp-dtmstr': return A.exportDTMasSTR(); case 'exp-style': return A.exportStyles();
    case 'undo':
      // saat menggambar: Ctrl+Z mundur satu titik digitasi (proses menggambar tetap aktif); global undo bila belum ada titik
      if (S.tool === 'mid' && T.midBack()) { cmdLog('Undo — titik A dibatalkan'); return; }
      if (['line', 'point', 'poly', 'clip', 'measure'].includes(S.tool) && T.digCount() > (T.getCont() ? 1 : 0)) { T.undoLastPoint(); cmdLog(`Undo — titik digitasi terakhir dihapus (${T.digCount()} tersisa)`); return; }
      if (T.SH.isShapeTool(S.tool) && T.SH.shapeCount()) { T.SH.undoShapePoint(); return; }
      if (undo()) { T.resetTemp(); invalidateStyles(); emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-undo'); return;
    case 'redo': if (redo()) { T.resetTemp(); invalidateStyles(); emit('changed'); emit('selection'); } else toast('Tidak ada yang bisa di-redo'); return;
    case 'copy': return A.copySel(); case 'cut': return A.cutSel(); case 'paste': return A.pasteClip(false); case 'paste2': return A.pasteClip(true);
    case 'vlabel': return A.vertexLabels(S.activeLayerId);
    case 'layer-dup': return A.duplicateLayer(S.activeLayerId); case 'layer-lock': return A.toggleLock(S.activeLayerId);
    case 'selinv': return A.invertSelection(); case 'seldesc': return A.selectByDescription(); case 'selprev': return A.selectPrevious();
    case 'copyto': return A.moveSelToLayer(true); case 'moveto': return A.moveSelToLayer(false); case 'movexyz': return A.moveSel();
    case 'selsnr': return A.selectBySnRange();
    case 'selsn': return A.selectBySn(); case 'sellayer': return A.selectLayerAll();
    case 'renum': return A.renumberDialog(); case 'del-sn': return A.deleteByNumber(); case 'close': return A.toggleClosed(); case 'reverse': return A.reverseSel();
    case 'type': return A.toggleType(); case 'offset': return EXU.start(); case 'offset-dialog': return A.offsetSel(); case 'setz': return A.setSelZ();
    case 'clip-sel': return A.clipDialog();
    case 'del': return A.deleteBySelMode();
    case 'selm-segment': return setSelMode('segment'); case 'selm-string': return setSelMode('string');
    case 'selm-rect': case 'selm-lasso': case 'selm-poly': return setSelShape(cmd.slice(5));
    case 'selm-inpoly': return T.selectInsideSelected();
    case 'selm-cross': S.settings.selCross = !S.settings.selCross; $$('.selsh[data-sh="cross"]').forEach(b => b.classList.toggle('on', !!S.settings.selCross)); toast(S.settings.selCross ? 'Area bebas / polygon: objek yang tersentuh ikut terpilih' : 'Area bebas / polygon: hanya objek yang seluruhnya di dalam'); return; 
    case 'field': return A.fieldImport(); case 'ds-new': return A.newDataStudio(); case 'pystudio': return A.runPyStudio(); case 'py': return A.runPython();
    case 'imp-dtm': return A.importSurpacDTM();
    case 'dtm-save': { const id = await pickDTMId('Simpan DTM'); if (id != null) return A.saveDTM(id, false); return; }
    case 'dtm-saveas': { const id = await pickDTMId('Simpan DTM sebagai'); if (id != null) return A.saveDTM(id, true); return; }
    case 'dtm-longtri': return A.deleteLongTriangles(); case 'dtm-x': return A.intersectDTMs();
    case 'move2': return A.move2pt(false); case 'copy2': return A.move2pt(true);
    case 'rotref': return A.rotateRef();
    case 'ptexpr': { const s = selected(); const vs = s && vtxSel.itemId === s.item.id && selItems().length === 1 ? [...vtxSel.set] : []; return A.editPointsExpr(vs.length ? [{ layer: s.layer, item: s.item, idxs: vs.sort((a, b) => a - b) }] : null); }
    case 'rotate': return A.rotateSel(); case 'scale': return A.scaleSel(); case 'mirror': return A.mirrorSel();
    case 'draw-line': return setTool('ll'); case 'draw-rect': return A.drawShape('rect'); case 'draw-circle': return A.drawShape('circle'); case 'draw-ngon': return A.drawShape('ngon');
    case 'typecoord': return T.typeCoordinate();
    case 'brk-point': case 'brk-edge': case 'brk-del': case 'brk-segment': case 'brk-string': S.settings.brkMode = cmd.slice(4); if (S.tool !== 'brk') setTool('brk'); return setToolOpt('brk', S.settings.brkMode);
    case 'dup-extend': case 'dup-dup': S.settings.dupMode = cmd.slice(4); if (S.tool !== 'vdup') setTool('vdup'); return setToolOpt('vdup', S.settings.dupMode);
    case 'dup-standalone': S.settings.snap.point = true; syncSnapBtns(); setTool('point'); cmdLog('Salin vertex jadi titik mandiri = Gambar titik (PO) dengan snap Titik: klik vertex yang ingin disalin'); return;
    case 'join-sel': return A.joinSelected();
    case 'trimz-follow': case 'trimz-keep': case 'trimz-edge': return setToolOpt('trimz', cmd.slice(6));
    case 'trime-all': case 'trime-sel': return setToolOpt('trime', cmd.slice(6));
    case 'join-same': case 'join-any': S.settings.joinMode = cmd.slice(5); if (S.tool !== 'join') setTool('join'); return setToolOpt('join', S.settings.joinMode);
    case 'attr': return AT.openAttrTable(selItems()[0]?.layer?.id ?? S.activeLayerId);
    case 'uicustom': return UIC.openWindow('cmd');
    case 'workspace': return UIC.openWindow('ws');
    case 'ws-survey': case 'ws-dtm': case 'ws-desain': case 'ws-ug': case 'ws-foto': case 'ws-cetak': return UIC.useWorkspace('job:' + cmd.slice(3)); case 'ws-bawaan': return UIC.useWorkspace('Bawaan');
    case 'tb-lock': return UIC.setOpt('lock', !UIC.config().lock);
    case 'tbcfg': { const r = $('#toolbar').getBoundingClientRect(); return toolbarMenu(Math.max(10, r.right - 540), r.bottom + 4); }
    case 'tb-all': { const v = {}; $$('.tbhost:not(.tbovfpop) .tgroup[data-name]').forEach(g => v[g.dataset.name] = true); try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } applyTbVis(); return toast('Semua kelompok toolbar ditampilkan'); }
    case 'tb-reset': { try { localStorage.removeItem(TB_VIS_KEY); } catch { } applyTbVis(); return toast('Toolbar kembali ke bawaan'); }
    case 'route': return RUI.routeTool(); case 'route-old': return DUI.autoRouteDialog(); case 'tvol': return DUI.targetVolumeDialog();
    case 'design': return DSG.openDesign('bench'); case 'design-road': return RUI.open(); case 'road-grade': return RUI.gradeReport(); case 'design-road-simple': return DSG.openDesign('road');
    case 'dig-follow': { if (!['line', 'point', 'poly'].includes(S.tool)) setTool('line'); T.toggleFollow(true); renderRight(); return; }
    case 'section-pick': {
      let list = S.sel.length === 1 ? selItems().filter(x => x.item.type === 'line' && x.item.pts.length > 1) : [];
      if (!list.length) list = await T.pickStrings({ title: 'Penampang — klik garis / string yang dijadikan garis penampang', filter: it => it.type === 'line' && it.pts.length > 1, objects: false, hint: 'klik satu garis lalu Enter' });
      if (!list || !list.length) return;
      const it = list[0].item, P = it.pts.map(p => [p[0], p[1]]);
      S.section = { A: P[0], B: P[P.length - 1], pts: P, name: `${list[0].layer.name}/${it.sn}`, src: it }; emit('section'); return;
    }
    case 'overlay': return OVP.openOverlayPanel(); case 'ov-intersection': case 'ov-union': case 'ov-clip': case 'ov-difference': case 'ov-symdifference': return OVP.openOverlayPanel(cmd.slice(3)); case 'overlay-old': return A.overlayDialog(); case 'ortho': return A.loadOrtho(); case 'imgedit': return RXU.openRasterEdit(V); case 'georef': V.setView('plan'); return A.georef2(); case 'sat': return A.loadSatellite(V); case 'imgcache': return A.imageCacheDialog();
    case 'pnl-cmd': return togglePanel('cmd'); case 'cmd-col': LY.col.cmd = !LY.col.cmd; return applyLayout();
    case 'pnl-layers': return togglePanel('layers'); case 'pnl-dtm': return togglePanel('dtm'); case 'pnl-solid': return togglePanel('solid');
    case 'layer-find': if (LY.hide.layers) togglePanel('layers', true); if (LY.col.layers) { LY.col.layers = false; applyLayout(); } if (!LY.pin[pSide('layers')]) flyOpen(pSide('layers'), 'layers'); LY.find = true; saveLayout(); renderLeft(); $('#lyQ').focus(); return;
    case 'layer-group': return groupDialog(MS.layers.size ? [...MS.layers] : S.activeLayerId ? [S.activeLayerId] : []); case 'pnl-img': return togglePanel('img'); case 'pnl-props': return togglePanel('props'); case 'panels': return panelDialog(); case 'pin-left': return togglePin('left'); case 'pin-right': return togglePin('right'); case 'crs': return A.crsDialog();
    case 'layer-new': return A.newLayer();
    case 'recent': return A.recentDialog();
    case 'plot': return A.plotMap({ center: V.toWorld(V.C) });
    case 'layout': return LE.openLayoutManager();
    case 'topts': return A.convertToPoints();
    case 'ptedit': { const s = selected(); const vs = s && vtxSel.itemId === s.item.id && selItems().length === 1 ? [...vtxSel.set] : []; return A.editPointsProps(vs.length ? [{ layer: s.layer, item: s.item, idxs: vs.sort((a, b) => a - b) }] : null); }
    case 'styles': return A.styleEditor(); case 'styles-layer': { const L = activeLayer(); if (!L) { toast('Belum ada layer aktif', 'warn'); return; } return A.styleEditor(L.id); }
    case 'colormode': S.settings.colorMode = S.settings.colorMode === 'style' ? 'layer' : 'style'; if (S.settings.colorMode === 'style' && !S.project.styles.length) toast('Belum ada style — buka Tampilan → Style → Kelola style', 'warn'); emit('styles'); return;
    case 'lbl-sn': toggleLayerLabel('sn'); return;
    case 'lbl-desc': toggleLayerLabel('desc'); return;
    case 'lbl-str': return A.stringLabels();
    case 'lbl-z': toggleLayerLabel('z'); return;
    case 'dtm-clip': return A.clipDTMDialog();
    case 'dtm-errors': return A.showDtmErrors();
    case 'dtm-errclear': S.dtmErrors = []; emit('dtm-errors'); return;
    case 'dtm-new': return A.createDTM(); case 'contour': return A.makeContours();
    case 'contour-style': return A.contourStyle();
    case 'contour-edit': { const ly = S.project.layers.find(l => l.id === S.activeLayerId); if (!ly || !ly.contour) { toast('Layer aktif bukan layer kontur. Klik layer kontur di panel Layer dulu.', 'warn'); return; } return A.makeContours(ly.id); } case 'dtm-info': return A.dtmInfo();
    case 'xsec': return A.crossSections();
    case 'vol': return A.volume(false); case 'vol-sp': return A.volume(true);
    case 'goto': return A.gotoCoord(V);
    case 'hide': return A.hideSel(); case 'unhide': return A.unhideAll(); case 'isolate': return A.isolateSel();
    case 'bnd': return A.autoBoundary();
    case 'photo': if (!api) { toast('Jendela foto udara hanya di aplikasi desktop', 'warn'); return; } await api.overlay.open(); return;
    case 'survey': case 'survey-poligon': case 'survey-ls': case 'survey-level': case 'survey-sim': case 'survey-kal': case 'survey-report': return SVI.openSurvey(cmd);
    case 'survey-tpl-level': case 'survey-tpl-trav': case 'survey-tpl-kal': return SVI.saveTemplate(cmd.slice(11));
    case 'odm': if (!api?.pg) { toast('Pengolah foto udara hanya di aplikasi desktop', 'warn'); return; } await api.pg.open(); return;
    case 'fit': return V.fit();
    case 'v-plan': return V.setView('plan'); case 'v-n': return V.setView('n'); case 'v-e': return V.setView('e');
    case 'v-s': return V.setView('s'); case 'v-iso': return V.setView('iso'); case 'v-w': return V.setView('w');
    case 'grid': S.settings.grid = !S.settings.grid; V.render(); return;
    case 'legend': S.settings.legend = S.settings.legend === false; V.render(); return;
    case 'osnap': return osnapDialog();
    case 'regen': V.needsRebuild = true; V.render(); return;
    case 'theme': return applyTheme(S.settings.theme === 'dark' ? 'light' : 'dark');
    case 'appearance': return appearanceDialog();
    case 'settings': return A.settingsDialog();
    case 'help': return A.help();
    case 'palette': return openPalette();
    case 'strvis': return A.stringVisibility();
    case 'keys': return showShortcuts();
    case 'digsn': { const v = await form('Nomor string & deskripsi digitasi', [{ key: 'sn', label: 'Nomor string (kosong = otomatis)', type: 'number', value: S.settings.digSn || '' }, { key: 'd', label: 'Deskripsi', value: S.settings.digDesc || '' }]); if (v) { S.settings.digSn = v.sn > 0 ? Math.round(v.sn) : null; S.settings.digDesc = v.d || ''; emit('dig-opts'); renderRight(); } return; }
    case 'erase': return run('del');
    case 'copypaste': if (!selItems().length) { toast('Pilih objek dulu', 'warn'); return; } A.copySel(); return run('paste2');
    case 'about': return A.about();
    case 'update': return UPD.openUpdateCenter();
    default:
      if (cmd === 'tool-join' && S.tool !== 'join' && selItems().filter(x => x.item.type === 'line' ? !x.item.closed : x.item.pts.length === 1).length >= 2) return A.joinSelected();
      if (cmd === 'tool-sdel') return run('brk-del');   // alat DS digabung ke Break
      if (cmd === 'tool-renum' && selItems().length) return A.renumberDialog();   // ada seleksi → langsung dialog (semua objek terpilih)
      if (cmd.startsWith('tool-')) return setTool(cmd.slice(5));
  }
}

// Toolbar per kelompok fungsi. tool: alat interaktif (tetap aktif), cmd: perintah sekali jalan.
const TOOLBAR = [
  { name: 'File', items: [{ cmd: 'imp-str', icon: 'open', title: 'Impor string Surpac (.str)' }, { cmd: 'lsave', icon: 'save', title: 'Simpan layer aktif ke filenya (Ctrl+S)' }, { cmd: 'lsaveas', icon: 'saveas', title: 'Simpan layer aktif sebagai file baru (Ctrl+Shift+S) — file asli tidak diubah; file baru dibuka sebagai layer baru (atau layer dipindah ke file baru, bisa dipilih)' }, { cmd: 'field', icon: 'table', title: 'Data Studio: buka & edit data lapangan TXT (TXT)' }] },
  { name: 'Pilih & navigasi', items: [{ tool: 'select', title: 'Pilih / edit — klik objek, seret kotak kiri→kanan (window) atau kanan→kiri (crossing)' }, { selmodes: true }, { tool: 'pan', title: 'Geser tampilan (PAN)' }, { tool: 'orbit', title: 'Orbit 3D — seret kiri putar, kanan zoom (3DO)' }] },
  { name: 'Gambar', items: [{ tool: 'point', title: 'Gambar titik (PO)' }, { tool: 'line', title: 'Gambar garis (L / PL)' }, { tool: 'poly', title: 'Gambar polygon (POL)' }, { tool: 'll', title: 'Garis panjang, azimuth & grade — interaktif: ikuti kursor, kunci panjang / azimuth, ketik 50>135 (LL)' }, { cmd: 'dup-extend', icon: 'cont', title: 'Lanjutkan garis dari ujung / titik mandiri / cabang (LJ, Alt+C) — satu alat dengan Gandakan titik' }, { cmd: 'typecoord', icon: 'key', title: 'Ketik koordinat titik (K)' }, { tool: 'mid', title: 'Titik tengah — klik titik A lalu B, titik baru dibuat di tengahnya (MID)' }, { digopts: true }] },
  { name: 'Bentuk', items: [{ tool: 'rect', title: 'Persegi panjang ala AutoCAD — 2 sudut / dari tengah, ukuran & rotasi di panel (REC)' }, { tool: 'circle', title: 'Lingkaran — pusat & jari-jari / 2P / 3P (CIRCLE)' }, { tool: 'arc', title: 'Busur — 3 titik / pusat-awal-akhir (ARC)' }, { tool: 'ngon', title: 'Poligon beraturan n sisi (NGON)' }, { tool: 'ellipse', title: 'Elips (EL)' }] },
  { name: 'Edit titik', items: [{ tool: 'vmove', title: 'Pindah titik presisi (MV) — seret atau klik vertex → klik / ketik tujuan, aturan Z (snap / tetap / DTM), vertex bersambung ikut pindah' }, { tool: 'vins', title: 'Sisip titik (IV) — tahan & seret untuk langsung memindah titik baru' }, { cmd: 'dup-dup', icon: 'vdup', title: 'Gandakan titik di tempat (DPT, Alt+D) — XY sama, untuk tepi tegak; bagian dari alat LJ' }, { tool: 'vdel', title: 'Hapus titik — pilih bila bertumpuk (DV)' }] },
  { name: 'Pecah & gabung string', items: [{ tool: 'brk', title: 'Break: di titik / antar vertex / hapus segmen / segmen → titik / string → titik (BR, DS)' }, { tool: 'join', title: 'Join: string sama / antar string (J)' }, { tool: 'renum', title: 'Ganti nomor string (SN)' }] },
  { name: 'Trim & extend', items: [{ tool: 'trim', title: 'Trim ala AutoCAD — klik bagian garis yang dibuang, dipotong di garis batas; seret = pagar; Shift+klik = extend; Z ikut kemiringan / tetap / dari batas (TR)' }, { tool: 'extend', title: 'Extend ala AutoCAD — klik dekat ujung garis, diperpanjang sampai garis batas; seret = pagar; Shift+klik = trim; Z ikut kemiringan / tetap / dari batas (EX)' }] },
  { name: 'Modifikasi', items: [{ cmd: 'move2', icon: 'move2', title: 'Pindah 2 titik (M)' }, { cmd: 'rotate', icon: 'rotate', title: 'Putar (RO)' }, { cmd: 'scale', icon: 'scale', title: 'Skala (SC)' }, { cmd: 'mirror', icon: 'mirror', title: 'Cermin (MI)' }, { cmd: 'offset', icon: 'offset', title: 'Offset / Expand string — jenjang, berm, ke elevasi, ke DTM, kemiringan terkunci (O)' }] },
  { name: 'Desain', items: [{ cmd: 'design', icon: 'bench', title: 'Desain lereng berjenjang — tinggi jenjang, sudut lereng, berm (DSG)' }, { cmd: 'design-road', icon: 'road', title: 'Desain jalan — kendaraan & kecepatan, tikungan, superelevasi, tanggul, lereng berjenjang ke DTM (ROAD)' }, { cmd: 'route', icon: 'route', title: 'Rute jalan otomatis — klik titik awal & akhir (ROUTE)' }] },
  { name: 'Boundary & klip', items: [{ cmd: 'bnd', icon: 'boundary', title: 'Buat boundary otomatis dari titik terluar / DTM (BND)' }, { cmd: 'clip-sel', icon: 'clipb', title: 'Klip data dengan string batas terpilih (CLIPB)' }, { tool: 'clip', title: 'Klip manual — digitize batas (CLIP)' }] },
  { name: 'Tampil / sembunyi', items: [{ cmd: 'hide', icon: 'hide', title: 'Sembunyikan objek terpilih' }, { cmd: 'isolate', icon: 'isolate', title: 'Tampilkan hanya objek terpilih' }, { cmd: 'unhide', icon: 'unhide', title: 'Tampilkan semua objek tersembunyi' }, { cmd: 'strvis', icon: 'strvis', title: 'Tampil / sembunyi per nomor string (HS)' }] },
  { name: 'DTM', items: [{ cmd: 'dtm-new', icon: 'dtm', title: 'Buat DTM dari layer (DTM)' }, { cmd: 'contour', icon: 'contour', title: 'Buat kontur dari DTM / langsung dari layer (CONT, Alt+A)' }, { tool: 'tridel', title: 'Hapus segitiga DTM — klik / seret kotak (TD)' }, { cmd: 'dtm-x', icon: 'dtmx', title: 'Garis perpotongan 2 DTM — daylight / catch line (DTMX)' }] },
  { name: 'Solid', items: [{ cmd: 'solid-2dtm', title: 'Solid di antara 2 permukaan / 2 situasi (SOLID2) — Shift+klik = solid dari polygon (SOLID)', shift: 'solid-new' }, { tool: 'triadd', title: 'Tambah segitiga — klik 3 titik solid / DTM (TA)' }, { cmd: 'solid-repair', title: 'Periksa & perbaiki solid otomatis (SOLFIX) — Shift+klik = periksa & tandai tepi terbuka (SOLCHK)', shift: 'solid-check' }, { cmd: 'solid-bool-int', title: 'Boolean solid: irisan A ∩ B (SOLINT) — Shift+klik = kurangi A − B (SOLSUB)', shift: 'solid-bool-sub' }, { cmd: 'solid-an', title: 'Laporan volume solid (SOLIDA)' }] },
  { name: 'Analisis', items: [{ cmd: 'vol', icon: 'vol', title: 'Volume cut / fill (VOL)' }, { tool: 'identify', title: 'Identifikasi: koordinat, objek, panjang, luas, slope (ID)' }, { tool: 'measure', title: 'Ukur jarak, azimuth & kemiringan (DI)' }, { tool: 'section', title: 'Penampang (SEC)' }, { cmd: 'xsec', icon: 'xsec', title: 'Penampang dari garis terpilih — banyak penampang berurutan, gaya, sinkron peta, plot ke layer (XSEC)' }] },
  { name: 'GIS & citra', items: [{ cmd: 'overlay', icon: 'overlay', title: 'Overlay vektor ala QGIS — Intersection / Union / Clip / Difference / Symmetrical Difference (OV)' }, { cmd: 'attr', icon: 'attr', title: 'Tabel atribut layer aktif — edit, kolom, kalkulator, pilih ekspresi (ATTR)' }, { cmd: 'photo', icon: 'camera', title: 'Foto udara: overlay desain di foto drone, jendela terpisah (FOTO)' }, { cmd: 'ortho', icon: 'image', title: 'Muat orthophoto / citra (ORTHO)' }] }
];
const SEL_ICON = {
  rect: I('<rect x="3" y="5" width="18" height="14" rx="1.5" stroke-dasharray="3 2.4"/><path d="M14 12l7 2.8-3 1-1 3z" fill="currentColor" stroke-width="1.2"/>'),
  lasso: I('<path d="M7 16.5C3.5 15 2.5 10 6.5 7s11.5-3 13.5.5-1.5 8-6.5 8.5c-2.3.2-3.3 1-3.7 2.8" stroke-dasharray="3 2.4"/><circle cx="9.6" cy="19.6" r="1.5" fill="currentColor" stroke="none"/>'),
  poly: I('<path d="M4 9l7.5-5.5L20.5 9 17.5 20h-11z" stroke-dasharray="3 2.4"/><circle cx="4" cy="9" r="1.5" fill="currentColor" stroke="none"/><circle cx="11.5" cy="3.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="20.5" cy="9" r="1.5" fill="currentColor" stroke="none"/><circle cx="17.5" cy="20" r="1.5" fill="currentColor" stroke="none"/><circle cx="6.5" cy="20" r="1.5" fill="currentColor" stroke="none"/>'),
  inpoly: CMD_ICON['selm-inpoly'],
  cross: I('<rect x="2.5" y="4" width="12" height="12" rx="1.2" stroke-dasharray="3 2.4"/><circle cx="16" cy="15" r="5.5"/><path d="M14.5 10.7a5.5 5.5 0 00-4 4.8h4z" fill="currentColor" opacity=".55" stroke="none"/>')
};
const SNAP_ICON = {
  point: I('<path d="M2.5 20l6.5-8 6 4 6.5-9" opacity=".5"/><rect x="5.5" y="8.5" width="7" height="7" rx="1"/><circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none"/>'),
  line: I('<path d="M3 19L21 5"/><path d="M9.2 8.2l5.6 5.6M14.8 8.2l-5.6 5.6"/>'),
  int: I('<path d="M3 20L21 4M3 6l18 12" opacity=".6"/><rect x="8" y="7.5" width="8" height="8" rx="1"/><path d="M10 9.5l4 4M14 9.5l-4 4"/>'),
  surface: I('<path d="M2 19l5.5-10 5 6 4-7 5.5 11z"/><path d="M7.5 9l5 10M12.5 15l4-7" opacity=".5"/><circle cx="12.5" cy="15" r="2.6"/>')
};
// teks pendek tombol (opsi "ikon + tulisan"): dari judul toolbar / label menu, tanpa alias & keterangan
const shortTxt = (s) => tr(s || '').split(' — ')[0].replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').replace(/[….:\s]+$/, '').trim();
let ICON_OF = null;
const iconOfCmd = (cmd) => {
  if (!ICON_OF) { ICON_OF = {}; for (const G of TOOLBAR) for (const it of G.items) { if (it.tool) ICON_OF['tool-' + it.tool] = ICON[it.tool]; else if (it.cmd && it.icon) ICON_OF[it.cmd] = ICON[it.icon]; } }
  return ICON_OF[cmd] || CMD_ICON[cmd] || ICON[{ styles: 'style', del: 'trash', about: 'info' }[cmd] || cmd] || (cmd.startsWith('tool-') ? ICON[cmd.slice(5)] : null);
};
// tombol untuk satu perintah menu (kelompok "Semua: …" dan kelompok buatan pengguna)
function cmdButton(m, head, it) {
  const al = (CMDS.find(c => c[1] === it.cmd) || [[]])[0] || [];
  const sk = KEYS[it.cmd] || it.key || '';
  const ttl = `${tr(m.label)}${head ? ' › ' + tr(head) : ''} — ${tr(it.label)}${al.length ? '  (' + al.slice(0, 3).join(', ') + ')' : ''}${sk ? '   [' + sk + ']' : ''}`;
  const ic = iconOfCmd(it.cmd);
  const b = document.createElement('button'); b.className = 'tbtn' + (ic ? '' : ' tbtxt'); b.title = ttl; b.dataset.cmd = it.cmd; b.dataset.short = shortTxt(it.label);
  if (ic) b.innerHTML = ic;
  else { const ab = al.find(a => a.length <= 5 && /^[A-Z0-9]+$/.test(a)) || it.label.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4).toUpperCase() || '•'; b.textContent = ab; }
  if (it.cmd.startsWith('tool-')) { b.dataset.tool = it.cmd.slice(5); if (SAFE_TOOLS.has(it.cmd.slice(5))) b.dataset.safe = '1'; }
  b.onclick = () => runUI(it.cmd);
  return b;
}
function findMenuCmd(cmd) {
  for (const m of MENUS) { let head = ''; for (const it of m.items) { if (it === '-') continue; if (it.h) { head = it.h; continue; } if (it.cmd === cmd) return { m, head, it }; } }
  return null;
}
function makeCmdBtn(cmd) { const f = findMenuCmd(cmd); if (f) { const b = cmdButton(f.m, f.head, f.it); syncToolBtns(); return b; } return null; }
function cmdListForUI() {
  const out = [], seen = new Set();
  for (const m of MENUS) { let head = ''; for (const it of m.items) { if (it === '-') continue; if (it.h) { head = it.h; continue; } if (!it.cmd || seen.has(it.cmd)) continue; seen.add(it.cmd); const al = (CMDS.find(c => c[1] === it.cmd) || [[]])[0] || []; out.push({ cmd: it.cmd, label: tr(it.label).replace(/…$/, ''), menu: tr(m.label) + (head ? ' › ' + tr(head) : ''), alias: al.join(' '), icon: iconOfCmd(it.cmd) || '' }); } }
  return out;
}
function syncToolBtns() { setTimeout(() => $$('.tbtn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === S.tool)), 0); }
function buildToolbar() {
  UIC.clear();
  const tb = $('#toolbar'); tb.innerHTML = '';
  const grp = (cls, name) => { const g = document.createElement('div'); g.className = 'tgroup ' + (cls || ''); if (name) g.dataset.name = name; tb.appendChild(g); return g; };
  const btn = (g, icon, title, fn) => { const b = document.createElement('button'); b.className = 'tbtn'; b.title = title; b.innerHTML = icon || ICON.key; b.onclick = fn; g.appendChild(b); return b; };
  for (const G of TOOLBAR) {
    const g = grp('', G.name);
    for (const it of G.items) {
      if (it.selmodes) {
        const sm = document.createElement('div'); sm.className = 'selmodes';
        [['segment', 'Obj', tr('Pilih per objek / segmen (SM1)')], ['string', 'Str', tr('Pilih per string — semua segmen bernomor sama (SM2)')]].forEach(([m, l, t]) => {
          const b = document.createElement('button'); b.className = 'chip ichip selm' + (S.selMode === m ? ' on' : ''); b.dataset.m = m; b.dataset.safe = '1'; b.innerHTML = CMD_ICON['selm-' + m]; b.title = t; b.onclick = () => runUI('selm-' + m); sm.appendChild(b);
        });
        sm.dataset.uid = 'w-selm'; sm.dataset.short = tr('Mode pilih'); g.appendChild(sm);
        const sh = document.createElement('div'); sh.className = 'selmodes selshape';
        [['rect', '▭', tr('Seleksi kotak (SELRECT) — kiri→kanan = di dalam, kanan→kiri = tersentuh')], ['lasso', '✎', tr('Seleksi bebas / lasso (SELFREE) — seret menggambar area bebas')], ['poly', '⬠', tr('Seleksi polygon (SELPOLY) — klik titik-titik area, Enter / klik kanan = selesai, Backspace = mundur, Esc = batal')], ['inpoly', '⊡', tr('Pilih objek di DALAM polygon terpilih (SELIN) — pilih polygon (string tertutup) dulu, lalu klik ini')], ['cross', '∩', tr('Objek yang TERSENTUH ikut terpilih (untuk seleksi bebas, polygon & ⊡) — mati = hanya yang seluruhnya di dalam')]].forEach(([m, l, t]) => {
          const b = document.createElement('button'); b.className = 'chip selsh' + ((m === 'cross' ? S.settings.selCross : m === 'inpoly' ? false : (S.settings.selShape || 'rect') === m) ? ' on' : ''); b.dataset.sh = m; b.dataset.safe = '1'; b.innerHTML = SEL_ICON[m]; b.classList.add('ichip'); b.title = t; b.onclick = () => runUI('selm-' + m); sh.appendChild(b);
        });
        sh.dataset.uid = 'w-selshape'; g.appendChild(sh); continue;
      }
      if (it.digopts) {
        const d = document.createElement('div'); d.className = 'diggroup';
        d.dataset.uid = 'w-dig';
        d.innerHTML = `<span class="lbl" title="Nomor string & deskripsi untuk titik / garis / polygon berikutnya">Str</span><input id="digSn" type="number" min="1" max="32000" placeholder="auto" title="Nomor string untuk digitasi berikutnya (kosong = otomatis)"><input id="digDesc" placeholder="deskripsi" title="Deskripsi titik untuk digitasi berikutnya">`;
        g.appendChild(d); continue;
      }
      const sk = KEYS[it.tool ? 'tool-' + it.tool : it.cmd];
      const ttl = `${tr(G.name)} — ${tr(it.title)}${sk ? '   [' + sk + ']' : ''}`;
      if (it.tool) { const b = btn(g, ICON[it.tool], ttl, () => runUI('tool-' + it.tool)); b.dataset.tool = it.tool; b.dataset.uid = 'tool-' + it.tool; b.dataset.short = shortTxt(it.title); if (SAFE_TOOLS.has(it.tool)) b.dataset.safe = '1'; }
      else { const b = btn(g, ICON[it.icon] || CMD_ICON[it.cmd], ttl, (e) => runUI(e && e.shiftKey && it.shift ? it.shift : it.cmd)); b.dataset.uid = it.cmd; b.dataset.short = shortTxt(it.title); }
    }
  }
  const syncDig = () => { $('#digSn').value = S.settings.digSn || ''; $('#digDesc').value = S.settings.digDesc || ''; };
  $('#digSn').onchange = (e) => { const v = parseInt(e.target.value, 10); S.settings.digSn = v > 0 ? Math.min(32000, v) : null; e.target.value = S.settings.digSn || ''; renderRight(); };
  $('#digDesc').onchange = (e) => { S.settings.digDesc = e.target.value.trim(); renderRight(); };
  on('dig-opts', syncDig); syncDig();
  const gv = grp('views');
  [['plan', 'Plan', tr('Plan / Top — dari atas (P atau T lalu Spasi, atau Home)')], ['n', 'Utara', tr('Lihat ke Utara')], ['e', 'Timur', tr('Lihat ke Timur')], ['iso', 'Iso', tr('Isometrik')]].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'vbtn ivbtn'; b.innerHTML = CMD_ICON['v-' + k]; b.title = t + cmdHint('v-' + k); b.onclick = () => runUI('v-' + k); b.dataset.safe = '1'; b.dataset.uid = 'v-' + k; b.dataset.short = tr(l); gv.appendChild(b);
  });
  { const b = btn(gv, ICON.fit, tr('Zoom ke semua (Z)'), () => runUI('fit')); b.dataset.safe = '1'; b.dataset.uid = 'fit'; b.dataset.short = tr('Zoom semua'); }
  const gs = grp('snaps');
  gs.innerHTML = `<span class="lbl">${tr('Snap')}</span>`;
  [['point', tr('Titik'), tr('Snap ke vertex')], ['int', tr('Potong'), tr('Snap ke titik perpotongan dua garis (intersection)')], ['line', tr('Garis'), tr('Snap ke posisi pada segmen')], ['surface', tr('Permukaan'), tr('Snap ke permukaan DTM')]].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'chip ichip snapc'; b.innerHTML = SNAP_ICON[k]; b.title = tr('Snap') + ': ' + t + ' (' + l + ')'; b.dataset.snap = k; b.dataset.safe = '1'; b.dataset.uid = 'snap-' + k; b.dataset.short = l;
    b.onclick = () => { S.settings.snap[k] = !S.settings.snap[k]; syncSnapBtns(); };
    gs.appendChild(b);
  });
  const gl = grp('labels');
  gl.innerHTML = `<span class="lbl">${tr('Label')}</span>`;
  [['sn', 'No.', tr('Label nomor string')], ['desc', 'Desk', tr('Label deskripsi')], ['z', 'Z', tr('Label elevasi')]].forEach(([k, l, t]) => {
    const b = document.createElement('button'); b.className = 'chip ichip lblc'; b.innerHTML = CMD_ICON['lbl-' + k]; b.title = t; b.dataset.lbl = k; b.dataset.safe = '1'; b.dataset.uid = 'lbl-' + k; b.dataset.short = l;
    b.onclick = () => run('lbl-' + k); gl.appendChild(b);
  });
  { const b = document.createElement('button'); b.className = 'chip ichip lblc'; b.innerHTML = CMD_ICON.vtx; b.title = tr('Tampilkan titik vertex pada semua string (VTX)'); b.dataset.lbl = 'vtx'; b.dataset.safe = '1'; b.dataset.uid = 'vtx'; b.dataset.short = tr('Vertex'); b.onclick = () => runUI('vtx'); gl.appendChild(b); }
  { const b = btn(gl, ICON.style, tr('Kelola style string (STY)'), () => runUI('styles')); b.dataset.uid = 'styles'; b.dataset.short = tr('Style'); }
  const gu = grp();
  { const b = btn(gu, ICON.undo, tr('Undo (U / Ctrl+Z)'), () => runUI('undo')); b.dataset.uid = 'undo'; b.dataset.short = 'Undo'; }
  { const b = btn(gu, ICON.redo, tr('Redo (REDO / Ctrl+Y)'), () => runUI('redo')); b.dataset.uid = 'redo'; b.dataset.short = 'Redo'; }
  const gz = grp('zgroup');
  gz.innerHTML = `<div class="zwrap" data-uid="w-z"><span class="lbl">Z</span>
    <select id="zMode" title="${esc(tr('Sumber elevasi titik saat menggambar'))}"><option value="const">${tr('Konstan')}</option><option value="dtm">${tr('Dari DTM')}</option><option value="grade" title="${esc(tr('Z titik berikutnya = Z titik sebelumnya + grade × jarak datar (titik pertama dari snap / Z konstan)'))}">${tr('Grade terkunci')}</option></select>
    <input id="zVal" type="number" step="any" title="Z default digitize (titik pertama bila tidak ada snap)" value="${S.settings.defaultZ}">
    <span id="zGradeW" class="zgradew" title="Grade terkunci (%) — positif naik, negatif turun. Berlaku untuk alat garis & polygon; Z yang diketik tetap dipakai"><input id="zGrade" type="number" step="any" value="${S.settings.gradeLock}"><i>%</i></span></div>`;
  try { const zg = JSON.parse(localStorage.getItem('mg-zmode') || '{}'); if (isFinite(zg.gradeLock)) { S.settings.gradeLock = zg.gradeLock; $('#zGrade').value = zg.gradeLock; } } catch { }
  const syncZ = () => { const m = S.settings.zMode; $('#zMode').value = m; $('#zVal').disabled = m === 'dtm'; $('#zGradeW').style.display = m === 'grade' ? '' : 'none'; };
  $('#zMode').onchange = (e) => { S.settings.zMode = e.target.value; try { localStorage.setItem('mg-zmode', JSON.stringify({ zMode: S.settings.zMode, gradeLock: S.settings.gradeLock })); } catch { } syncZ(); if (e.target.value === 'grade') toast(`Grade terkunci ${S.settings.gradeLock} % — Z titik berikutnya mengikuti grade dari titik sebelumnya`); };
  $('#zGrade').onchange = (e) => { const v = parseFloat(String(e.target.value).replace(',', '.')); S.settings.gradeLock = isFinite(v) ? v : 0; try { localStorage.setItem('mg-zmode', JSON.stringify({ zMode: S.settings.zMode, gradeLock: S.settings.gradeLock })); } catch { } };
  syncZ();
  $('#zVal').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.defaultZ = isFinite(v) ? v : 0; };
  // kelompok tanpa nama → diberi nama agar bisa diatur tampil / sembunyi
  gv.dataset.name = 'Tampilan cepat'; gs.dataset.name = 'Snap'; gl.dataset.name = 'Label'; gu.dataset.name = 'Undo / redo'; gu.classList.add('undogrp'); gz.dataset.name = 'Elevasi Z';
  // toolbar untuk SEMUA perintah menu — satu kelompok per menu (tersembunyi bawaan; aktifkan lewat klik kanan toolbar)
  for (const m of MENUS) {
    const g = grp('allcmd', 'Semua: ' + m.label); g.dataset.all = '1';
    const cap = document.createElement('span'); cap.className = 'lbl tbcap'; cap.textContent = tr(m.label); g.appendChild(cap);
    let head = '', ns = 0;
    for (const it of m.items) {
      if (it === '-') continue; if (it.h) { head = it.h; if (g.querySelector('.tbtn')) { const sp = document.createElement('span'); sp.className = 'tbsep'; sp.dataset.uid = 'msep:' + m.label + ':' + (++ns); g.appendChild(sp); } continue; }
      if (!it.cmd) continue;
      const b = cmdButton(m, head, it); b.dataset.uid = 'm:' + m.label + ':' + it.cmd; g.appendChild(b);
    }
  }
  UIC.apply();   // susunan pengguna (urutan, kelompok sendiri, posisi, tombol dibuang) — juga memanggil applyTbVis
  if (!document.body.dataset.tbwired) {
    document.body.dataset.tbwired = '1';
    // hanya klik KANAN yang membuka menu atur toolbar (klik kiri tidak, agar tidak terbuka saat salah klik)
    document.addEventListener('contextmenu', (e) => { const h = e.target.closest('.tbhost, .tbfloat'); if (!h || h.classList.contains('tbovfpop') || e.target.closest('input,select,textarea')) return; e.preventDefault(); toolbarMenu(e.clientX, e.clientY); });
  }
  syncSnapBtns(); syncLabelBtns();
}
// ---- tampil / sembunyi kelompok toolbar (disimpan di localStorage) ----
const TB_VIS_KEY = 'mg-tb-vis';
function tbVis() { try { return JSON.parse(localStorage.getItem(TB_VIS_KEY) || '{}') || {}; } catch { return {}; } }
function tbDefault(g) { return !g.dataset.all; }
function tbShown(g, vis = tbVis()) { const n = g.dataset.name; return n in vis ? !!vis[n] : tbDefault(g); }
function applyTbVis() {
  const vis = tbVis();
  $$('.tbhost .tgroup[data-name]').forEach(g => g.classList.toggle('tb-hidden', !tbShown(g, vis)));
  // batas kanan kelompok terakhir yang tampil (per tempat toolbar)
  for (const h of $$('.tbhost')) { const shown = $$(':scope > .tgroup:not(.tb-hidden)', h); shown.forEach((g, i) => g.classList.toggle('tb-last', i === shown.length - 1)); }
  UIC.refit();
  setTimeout(() => { try { V.resize && V.resize(); } catch { } window.dispatchEvent(new Event('resize')); }, 0);
}
function setTbVis(name, on) { const v = tbVis(); v[name] = !!on; try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } applyTbVis(); }
function toolbarMenu(x, y) {
  document.querySelectorAll('.tbmenu').forEach(m => m.remove());
  const groups = $$('.tbhost:not(.tbovfpop) .tgroup[data-name]');
  const m = document.createElement('div'); m.className = 'tbmenu';
  const vis = tbVis();
  const row = (g) => {
    const l = document.createElement('label'); l.className = 'tbm-row';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = tbShown(g, vis); cb.dataset.name = g.dataset.name;
    cb.onchange = () => setTbVis(g.dataset.name, cb.checked);
    const n = g.querySelectorAll('.tbtn, .chip, .vbtn, input, select').length;
    l.append(cb, Object.assign(document.createElement('span'), { textContent: g.dataset.custom ? g.dataset.name : g.dataset.all ? tr(g.dataset.name.replace(/^Semua: /, '')) : tr(g.dataset.name) }), Object.assign(document.createElement('small'), { textContent: n }));
    return l;
  };
  const head = (t) => Object.assign(document.createElement('div'), { className: 'tbm-h', textContent: t });
  m.appendChild(head(tr('Kelompok toolbar')));
  { const tools = document.createElement('div'); tools.className = 'tbm-foot tbm-top';
    const tb2 = (txt, fn, ttl) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = txt; b.title = ttl || ''; b.onclick = () => { close(); fn(); }; tools.appendChild(b); };
    tb2(tr('Atur toolbar (seret & lepas)…'), () => UIC.openWindow('cmd'), tr('Ubah urutan tombol, pindah antar kelompok, buat kelompok sendiri, posisi kiri / kanan / bawah / melayang'));
    tb2(tr('Ruang kerja…'), () => UIC.openWindow('ws'), tr('Simpan / pakai susunan toolbar & panel'));
    tb2(UIC.config().lock ? tr('Buka kunci tata letak') : tr('Kunci tata letak'), () => UIC.setOpt('lock', !UIC.config().lock), tr('Kunci: tombol & panel tidak bisa tergeser'));
    m.appendChild(tools); }
  const c1 = document.createElement('div'); c1.className = 'tbm-col'; groups.filter(g => !g.dataset.all).forEach(g => c1.appendChild(row(g))); m.appendChild(c1);
  m.appendChild(head(tr('Semua perintah per menu')));
  const c2 = document.createElement('div'); c2.className = 'tbm-col'; groups.filter(g => g.dataset.all).forEach(g => c2.appendChild(row(g))); m.appendChild(c2);
  const foot = document.createElement('div'); foot.className = 'tbm-foot';
  const fb = (t, fn, ttl) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = t; b.title = ttl || ''; b.onclick = () => { fn(); toolbarMenu(x, y); }; foot.appendChild(b); };
  fb(tr('Tampilkan semua'), () => { const v = {}; groups.forEach(g => v[g.dataset.name] = true); try { localStorage.setItem(TB_VIS_KEY, JSON.stringify(v)); } catch { } applyTbVis(); }, tr('Tampilkan semua kelompok, termasuk semua perintah menu'));
  fb(tr('Kembalikan bawaan'), () => { try { localStorage.removeItem(TB_VIS_KEY); } catch { } applyTbVis(); }, tr('Kelompok alat utama tampil, kelompok "semua perintah" tersembunyi'));
  fb(tr('Tutup'), () => { }, '');
  foot.lastChild.onclick = () => close();
  m.appendChild(foot);
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
  const close = () => { m.remove(); document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', esc, true); };
  const out = (e) => { if (!m.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', esc, true); }, 0);
  return m;
}
function syncSnapBtns() { $$('.snapc').forEach(b => b.classList.toggle('on', !!S.settings.snap[b.dataset.snap])); }
// label No. / Desk / Z berlaku per layer: layer yang dipilih di panel (Ctrl/Shift+klik) atau layer aktif
// label No. / Desk / Z: per layer (layer aktif / layer terpilih di panel) — atau, bila ada objek terpilih,
// hanya untuk NOMOR STRING objek tersebut (pengecualian per string, layer.lblStr[sn]; layer lain tidak tersentuh)
const LBL_NAME = { sn: 'nomor string', desc: 'deskripsi', z: 'elevasi' };
function labelTargets() { const ids = MS.layers.size > 1 ? MS.layers : new Set([S.activeLayerId]); return S.project.layers.filter(l => ids.has(l.id)); }
function labelStrTargets() {   // [{layer, sn}] unik dari objek terpilih (layer kontur diabaikan)
  const m = new Map();
  for (const { layer, item } of selItems()) { if (!layer || layer.contour) continue; const k = layer.id + ':' + item.sn; if (!m.has(k)) m.set(k, { layer, sn: item.sn, item }); }
  return [...m.values()];
}
function toggleLayerLabel(k) {
  const st = labelStrTargets();
  if (st.length) {
    const on = !st.every(t => labelsFor(t.layer, t.item)[k]);
    for (const t of st) setStrLabel(t.layer, t.sn, k, on);
    S.dirty = true; V.needsStrings = true; V.render(); syncLabelBtns(); renderLeft(); updateTitle();
    const sns = [...new Set(st.map(t => t.sn))].sort((a, b) => a - b);
    cmdLog(`Label ${LBL_NAME[k]} ${on ? 'ditampilkan' : 'disembunyikan'} untuk string ${sns.join(', ')} (${[...new Set(st.map(t => '"' + t.layer.name + '"'))].join(', ')}) — string lain mengikuti pengaturan layer`);
    return;
  }
  const ls = labelTargets(); if (!ls.length) { toast('Belum ada layer — label berlaku per layer', 'warn'); return; }
  const on = !ls.every(l => l.labels && l.labels[k]);
  for (const l of ls) { const o = { ...(l.labels || {}), [k]: on }; if (!o.sn && !o.desc && !o.z) delete l.labels; else l.labels = o; }
  S.dirty = true; V.needsStrings = true; V.render(); syncLabelBtns(); renderLeft(); updateTitle();
  cmdLog(`Label ${LBL_NAME[k]} ${on ? 'ditampilkan' : 'disembunyikan'} di layer ${ls.map(l => '"' + l.name + '"').join(', ')}${ls.some(hasStringLabels) ? ' (pengecualian per string tetap berlaku)' : ''}`);
}
function syncLabelBtns() {
  const st = labelStrTargets(), ls = labelTargets();
  $$('.lblc').forEach(b => {
    const k = b.dataset.lbl;
    if (k === 'vtx') { b.classList.toggle('on', !!S.settings.showVertices); return; }
    const on = st.length ? st.every(t => labelsFor(t.layer, t.item)[k]) : ls.length > 0 && ls.every(l => l.labels && l.labels[k]);
    b.classList.toggle('on', on); b.classList.toggle('strmode', st.length > 0);
    const sns = [...new Set(st.map(t => t.sn))];
    b.title = b.title.replace(/ — (berlaku|applies to).*$/, '') + (st.length ? ` — berlaku untuk string terpilih (${sns.length > 6 ? sns.length + ' string' : 'string ' + sns.join(', ')})` : ` — berlaku untuk layer ${ls.length > 1 ? ls.length + ' layer terpilih' : ls[0] ? '"' + ls[0].name + '"' : 'aktif'} (pilih objek dulu untuk membatasi per string)`);
  });
}
function setTool(t) { T.setTool(t); }
on('tool', (t) => {
  $$('.tbtn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  $('#hint').textContent = T.TOOL_INFO[t] || '';
  setPrompt();
  V.ov.style.cursor = t === 'select' ? 'default' : t === 'orbit' ? 'grab' : 'crosshair';
  renderRight();
});

// ---------- tata letak panel: sembunyikan, ciutkan, ubah lebar & tinggi (disimpan) ----------
const LAYOUT_KEY = 'mg-layout';
const PANELS = { layers: 'Layer', dtm: 'Permukaan (DTM)', solid: 'Solid', img: 'Citra / Orthophoto', props: 'Properti', cmd: 'Baris perintah' };
// side / order: panel Layer, DTM, Citra & Properti bisa diletakkan di sisi kiri atau kanan dengan urutan bebas (uicustom.js)
const LAYOUT0 = () => ({ lw: 270, rw: 300, hide: {}, col: {}, w: { layers: 1.4, dtm: 1, solid: 1, img: 1 }, h: {}, hE: {}, pin: { left: true, right: true }, side: { layers: 'left', dtm: 'left', solid: 'left', img: 'left', props: 'right' }, order: ['layers', 'dtm', 'solid', 'img', 'props'] });
// tata letak lama belum mengenal panel Solid: ikut sisi & keadaan panel DTM, tempat solid dulu ditampilkan
const withSolid = (o) => (o.side && o.side.solid) || (o.order || []).includes('solid') ? o : { ...o, side: { ...(o.side || {}), solid: (o.side && o.side.dtm) || 'left' }, hide: { ...(o.hide || {}), ...(o.hide?.dtm ? { solid: true } : {}) } };
const mergeLayout = (o0) => { if (!o0) return LAYOUT0(); const o = withSolid(o0); return { ...LAYOUT0(), ...o, hide: { ...(o.hide || {}) }, col: { ...(o.col || {}) }, w: { ...LAYOUT0().w, ...(o.w || {}) }, h: { ...(o.h || {}) }, hE: { ...(o.hE || {}) }, pin: { ...LAYOUT0().pin, ...(o.pin || {}) }, side: { ...LAYOUT0().side, ...(o.side || {}) } }; };
let LY = (() => { try { return mergeLayout(JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null')); } catch { return LAYOUT0(); } })();
const SIDE_PANELS = ['layers', 'dtm', 'solid', 'img', 'props'];
const hasSolids = () => S.project.dtms.some(d => d.solid);
const pGone = (k) => k === 'solid' && !hasSolids();   // panel Solid muncul begitu ada solid, supaya tidak memakan tempat bila tidak dipakai
const pWt = (k) => (k === 'layers' && many() && LY.w.layers === 1.4 ? 3 : LY.w[k] ?? 1);   // banyak layer: panel Layer lebih tinggi, kecuali tingginya sudah diatur sendiri
const pHid = (k) => !!LY.hide[k] || pGone(k);
const pSide = (k) => (LY.side && LY.side[k] === 'right') || (k === 'props' && !(LY.side && LY.side[k] === 'left')) ? 'right' : 'left';
const sideCol = (side) => side === 'left' ? $('#left') : $('#right');
const autoHeight = (k) => { LY.h[k] = 0; LY.hE[k] = false; };
function saveLayout() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(LY)); } catch { } }
function applyLayout() {
  const main = $('main'); if (!main) return;
  main.style.setProperty('--lw', LY.lw + 'px'); main.style.setProperty('--rw', LY.rw + 'px');
  // panel ke sisi & urutan yang dipilih (DOM hanya dipindah bila urutannya berubah — memindah elemen mereset gulirannya)
  const order = UIC.panelOrder(LY), kL = order.filter(k => pSide(k) === 'left'), kR = order.filter(k => pSide(k) === 'right');
  for (const [col, ks] of [[$('#left'), kL], [$('#right'), kR]]) {
    const cur = $$(':scope > .panel', col).map(p => p.dataset.panel);
    if (cur.join() !== ks.join()) for (const k of ks) col.appendChild($(`main .panel[data-panel="${k}"]`));
    let prev = null, nVis = 0;
    for (const sec of $$(':scope > .panel', col)) {
      const k = sec.dataset.panel;
      sec.classList.toggle('phidden', pHid(k)); sec.classList.toggle('collapsed', !!LY.col[k]);
      sec.style.setProperty('--pw', pWt(k));
      // tinggi hasil seretan pengguna (LY.h, px) berlaku apa adanya, juga untuk panel kosong / yang isinya sedikit
      const hp = k !== 'props' && LY.h[k] > 0; sec.classList.toggle('hset', hp); if (hp) sec.style.setProperty('--ph', LY.h[k] + 'px');
      if (pHid(k)) continue;
      nVis++;
      const hs = $('.hsplit', sec); if (hs) hs.style.display = prev && !LY.col[prev.dataset.panel] && !LY.col[k] ? 'block' : 'none';
      prev = sec;
    }
    // Properti sendirian di satu sisi: tampil seperti biasa (tanpa judul panel, tombol sematkan / tutup di pojok)
    col.classList.toggle('many', many());
    col.classList.toggle('solo-props', nVis === 1 && !LY.hide.props && ks.includes('props'));
  }
  const noL = kL.every(pHid), noR = kR.every(pHid);
  const autoL = !noL && !LY.pin.left, autoR = !noR && !LY.pin.right;
  main.classList.toggle('noleft', noL); main.classList.toggle('noright', noR);
  main.classList.toggle('autoleft', autoL); main.classList.toggle('autoright', autoR);
  // panel yang ditutup tetap punya tab di tepi agar bisa dikembalikan dengan satu klik (seperti tab panel lain)
  const hidL = kL.filter(k => LY.hide[k] && !pGone(k)), hidR = kR.filter(k => LY.hide[k] && !pGone(k));
  const tabsL = autoL || hidL.length > 0, tabsR = autoR || hidR.length > 0;
  main.classList.toggle('tabsleft', tabsL); main.classList.toggle('tabsright', tabsR);
  const set = (k, v) => main.style.setProperty(k, v);
  set('--ltc', tabsL ? '30px' : '0px'); set('--lwc', noL || autoL ? '0px' : LY.lw + 'px'); set('--lsc', noL || autoL ? '0px' : '5px');
  set('--rtc', tabsR ? '30px' : '0px'); set('--rwc', noR || autoR ? '0px' : LY.rw + 'px'); set('--rsc', noR || autoR ? '0px' : '5px');
  // baris perintah (panel bawah): sembunyi / ciutkan riwayat; tombol kembali di status bar
  { const cb = $('#cmdbar'); if (cb) { cb.classList.toggle('cmdhide', !!LY.hide.cmd); cb.classList.toggle('cmdcol', !!LY.col.cmd); if (!LY.hide.cmd) cb.classList.remove('peek'); }
    $('#cmdRestore')?.classList.toggle('hidden', !LY.hide.cmd);
    const cc = $('#cmdCol'); if (cc) { cc.innerHTML = LY.col.cmd ? ICON.chevUp || '▴' : ICON.chevDown || '▾'; cc.title = LY.col.cmd ? 'Tampilkan riwayat perintah' : 'Ciutkan riwayat perintah (hanya baris ketik)'; } }
  if (!autoL) $('#left')?.classList.remove('open');
  if (!autoR) $('#right')?.classList.remove('open');
  // tab di strip samping untuk panel yang disembunyikan otomatis
  const lt = $('#leftTabs'), rt = $('#rightTabs');
  const short = (k) => PANELS[k].replace(' / Orthophoto', '').replace(' (DTM)', '');
  const restoreTab = (k) => `<button class="sidetab restore" data-restore="${k}" title="Panel ${PANELS[k]} ditutup — klik untuk menampilkan lagi">＋ ${short(k)}</button>`;
  const flyTab = (k) => `<button class="sidetab" data-tab="${k}" title="${PANELS[k]} — arahkan kursor / klik untuk membuka">${PANELS[k].replace(' / Orthophoto', '')}</button>`;
  if (lt) lt.innerHTML = (autoL ? kL.filter(k => !pHid(k)).map(flyTab).join('') : '') + hidL.map(restoreTab).join('');
  if (rt) rt.innerHTML = (autoR ? kR.filter(k => !pHid(k)).map(flyTab).join('') : '') + hidR.map(restoreTab).join('');
  for (const b of $$('.ppin')) { const side = b.closest('#right') ? 'right' : 'left'; b.innerHTML = LY.pin[side] ? ICON.pinOn : ICON.unpin; b.title = LY.pin[side] ? 'Sembunyikan otomatis ke samping (panel menjadi tab di tepi, muncul saat disentuh)' : 'Sematkan panel (tetap terbuka)'; }
  saveLayout();
}
// ---- panel melayang (tidak disematkan): buka saat tab disentuh, tutup saat kursor pergi ----
const fly = { left: { t: 0 }, right: { t: 0 } };
function flyOpen(side, tab) {
  const el = side === 'left' ? $('#left') : $('#right'); if (!el) return;
  clearTimeout(fly[side].t);
  el.classList.add('open');
  $$(`#${side}Tabs .sidetab`).forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab) {
    if (LY.col[tab]) { LY.col[tab] = false; applyLayout(); el.classList.add('open'); }
    { const pe = $(`main .panel[data-panel="${tab}"]`); if (pe && pe.parentElement === el) el.scrollTop = Math.max(0, pe.offsetTop - 4); }
  }
}
function flyCloseSoon(side, ms = 380) {
  clearTimeout(fly[side].t);
  fly[side].t = setTimeout(() => {
    const el = side === 'left' ? $('#left') : $('#right'); if (!el) return;
    // tetap terbuka selama ada dialog / menu klik kanan / sedang mengetik di dalamnya / kursor masih di atasnya
    if (document.querySelector('.modal, .ctxmenu') || el.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || el.matches(':hover') || $(`#${side}Tabs`)?.matches(':hover')) { flyCloseSoon(side, 500); return; }
    el.classList.remove('open'); $$(`#${side}Tabs .sidetab`).forEach(b => b.classList.remove('on'));
  }, ms);
}
function togglePin(side) {
  LY.pin[side] = !LY.pin[side]; applyLayout();
  cmdLog(`Panel ${side === 'left' ? 'kiri' : 'kanan'} ${LY.pin[side] ? 'disematkan' : 'disembunyikan otomatis ke samping (arahkan kursor ke tab untuk membuka)'}`);
}
function togglePanel(k, show) {
  LY.hide[k] = show === undefined ? !LY.hide[k] : !show;
  if (!LY.hide[k]) LY.col[k] = false;
  applyLayout();
  cmdLog(`Panel ${PANELS[k]} ${LY.hide[k] ? 'disembunyikan' : 'ditampilkan'}`);
  if (pGone(k) && !LY.hide[k]) toast('Panel Solid muncul begitu ada solid di proyek', 'info');
}
async function panelDialog() {
  const v = await form('Tata letak panel', [
    { key: 'h', type: 'html', html: '<p class="muted">Pilih panel yang ditampilkan. Panel juga bisa diciutkan (klik judulnya), diubah lebarnya (seret tepi panel) dan tingginya (seret batas antar panel). Klik ganda tepi panel = lebar semula.</p>' },
    ...Object.entries(PANELS).map(([k, label]) => ({ key: k, label: 'Tampilkan panel ' + label, type: 'checkbox', value: !LY.hide[k] })),
    { key: 'pinL', label: 'Sematkan panel kiri (tidak dicentang = sembunyi otomatis jadi tab di tepi kiri)', type: 'checkbox', value: LY.pin.left },
    { key: 'pinR', label: 'Sematkan panel Properti (tidak dicentang = sembunyi otomatis jadi tab di tepi kanan)', type: 'checkbox', value: LY.pin.right },
    { key: 'reset', label: 'Kembalikan ukuran & posisi panel ke semula', type: 'checkbox', value: false }
  ], { okText: 'Terapkan' });
  if (!v) return;
  if (v.reset) { const keep = LY.hide; LY = LAYOUT0(); LY.hide = keep; }
  for (const k of SIDE_PANELS) if (LY.hide[k] !== !v[k] && v[k]) LY.col[k] = false;
  for (const k of Object.keys(PANELS)) LY.hide[k] = !v[k];
  LY.pin.left = v.pinL; LY.pin.right = v.pinR;
  applyLayout();
}
function initLayout() {
  // jendela tidak boleh bergeser / 'bersembunyi' ke tepi: kerangka aplikasi tidak pernah digulir (mis. akibat fokus / scrollIntoView)
  const pinFrame = () => { for (const el of [document.scrollingElement, document.body, $('#app'), $('main')]) if (el && (el.scrollLeft || el.scrollTop)) { el.scrollLeft = 0; el.scrollTop = 0; } };
  document.addEventListener('scroll', pinFrame, true); addEventListener('resize', pinFrame); addEventListener('focus', pinFrame);
  window.__pinFrame = pinFrame;
  for (const sec of $$('main .panel[data-panel]')) {
    const k = sec.dataset.panel;
    $('.pcol', sec).onclick = () => { LY.col[k] = !LY.col[k]; applyLayout(); };
    $('.phead', sec).ondblclick = (e) => { if (e.target.closest('button')) return; LY.col[k] = !LY.col[k]; applyLayout(); };
    for (const ph of $$('.phide', sec)) { ph.innerHTML = ICON.close; ph.onclick = () => togglePanel(k, false); }
    // seret batas antara dua panel: garisnya mengikuti kursor (UIC.dragHeights); klik dua kali = tinggi otomatis lagi
    const hs = $('.hsplit', sec);
    if (hs) {
      const vis = () => $$(':scope > .panel', sec.parentElement).filter(x => !pHid(x.dataset.panel));
      hs.onmousedown = (e) => {
        const secs = vis().filter(x => !LY.col[x.dataset.panel]), i = secs.indexOf(sec); if (e.button || i < 1) return;
        e.preventDefault(); hs.classList.add('drag'); document.body.classList.add('hdrag');
        const H = secs.map(x => x.getBoundingClientRect().height), y0 = e.clientY;
        const free = Math.max(0, sec.parentElement.getBoundingClientRect().bottom - Math.max(...vis().map(x => x.getBoundingClientRect().bottom)));
        const h0 = { ...LY.h }, e0 = { ...LY.hE };
        const mv = (ev) => {
          LY.h = { ...h0 }; LY.hE = { ...e0 };
          UIC.dragHeights(H, i, ev.clientY - y0, free).forEach((v, n) => {
            const q = secs[n].dataset.panel; if (q === 'props' || Math.abs(v - H[n]) < .5) return;
            LY.h[q] = Math.round(v); LY.hE[q] = secs[n].classList.contains('isempty') && v < H[n];
          });
          applyLayout();
        };
        const up = () => { hs.classList.remove('drag'); document.body.classList.remove('hdrag'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
        addEventListener('mousemove', mv); addEventListener('mouseup', up);
      };
      hs.ondblclick = () => { const v = vis(); for (const x of [v[v.indexOf(sec) - 1], sec]) if (x) autoHeight(x.dataset.panel); applyLayout(); };
    }
  }
  { const ch = $('#cmdHide'); if (ch) { ch.innerHTML = ICON.close; ch.onclick = () => togglePanel('cmd', false); }
    const cc = $('#cmdCol'); if (cc) cc.onclick = () => { LY.col.cmd = !LY.col.cmd; applyLayout(); };
    const cr = $('#cmdRestore'); if (cr) cr.onclick = () => togglePanel('cmd', true);
    $('#cmdHist')?.addEventListener('dblclick', () => { LY.col.cmd = true; applyLayout(); }); }
  for (const b of $$('.ppin')) b.onclick = (e) => { e.stopPropagation(); togglePin(b.closest('#right') ? 'right' : 'left'); };
  for (const side of ['left', 'right']) {
    const tabs = $(`#${side}Tabs`), el = side === 'left' ? $('#left') : $('#right');
    tabs.addEventListener('mouseover', (e) => { const b = e.target.closest('.sidetab'); if (b && b.dataset.tab) flyOpen(side, b.dataset.tab); });
    tabs.addEventListener('click', (e) => { const b = e.target.closest('.sidetab'); if (!b) return; if (b.dataset.restore) { togglePanel(b.dataset.restore, true); if ($('main').classList.contains(side === 'left' ? 'autoleft' : 'autoright')) flyOpen(side, b.dataset.restore === 'props' ? 'props' : b.dataset.restore); return; } flyOpen(side, b.dataset.tab); });
    tabs.addEventListener('mouseleave', () => flyCloseSoon(side));
    el.addEventListener('mouseenter', () => { if ($('main').classList.contains(side === 'left' ? 'autoleft' : 'autoright')) clearTimeout(fly[side].t); });
    el.addEventListener('mouseleave', () => { if ($('main').classList.contains(side === 'left' ? 'autoleft' : 'autoright')) flyCloseSoon(side); });
  }
  // klik di area gambar menutup panel melayang
  $('#views').addEventListener('mousedown', () => { for (const side of ['left', 'right']) { const el = side === 'left' ? $('#left') : $('#right'); if (el.classList.contains('open')) { el.classList.remove('open'); $$(`#${side}Tabs .sidetab`).forEach(b => b.classList.remove('on')); } } }, true);
  const drag = (el, key, sign) => {
    el.onmousedown = (e) => {
      e.preventDefault(); el.classList.add('drag');
      const w0 = LY[key], x0 = e.clientX;
      const mv = (ev) => { LY[key] = Math.round(Math.max(180, Math.min(Math.min(760, innerWidth * 0.45), w0 + sign * (ev.clientX - x0)))); applyLayout(); };
      const up = () => { el.classList.remove('drag'); removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up);
    };
    el.ondblclick = () => { LY[key] = LAYOUT0()[key]; applyLayout(); };
  };
  drag($('#splitL'), 'lw', 1); drag($('#splitR'), 'rw', -1);
  // klik di luar panel kiri: tombol Delete kembali menghapus objek di layar
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('main .panel:not([data-panel="props"]), .ctxmenu')) panelFocus = null; }, true);
  applyLayout();
}

// ---------- pilih banyak layer / DTM / citra (Ctrl+klik, Shift+klik) ----------
const MS = { layers: new Set(), dtm: new Set(), solid: new Set(), img: new Set() };
const msLast = { layers: null, dtm: null, solid: null, img: null };
let panelFocus = null;   // panel kiri terakhir diklik → tombol Delete menghapus item terpilih di sana
const msArr = (k) => (k === 'layers' ? S.project.layers : k === 'dtm' ? S.project.dtms.filter(d => !d.solid) : k === 'solid' ? S.project.dtms.filter(d => d.solid) : imagesTop());
const msIds = (k) => msArr(k).map(x => x.id);
// baris layer yang terlihat di panel (hasil pencarian, tanpa isi grup yang dilipat) → rentang Shift+klik & Ctrl+A saat mencari
const msShown = (k) => (k === 'layers' ? LG.rows(S.project.layers, lyQ, S.project.lygrp).filter(r => r.l).map(r => r.l.id) : msIds(k));
const msAll = (k) => (k === 'layers' && lyQ.trim() ? msShown(k) : msIds(k));
function msClick(kind, id, e) {
  const set = MS[kind], ids = msShown(kind);
  if (e.shiftKey && msLast[kind] != null && ids.includes(msLast[kind])) {
    const a = ids.indexOf(msLast[kind]), b = ids.indexOf(id);
    if (!(e.ctrlKey || e.metaKey)) set.clear();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(ids[i]);
  } else if (e.ctrlKey || e.metaKey) { if (set.has(id)) set.delete(id); else set.add(id); msLast[kind] = id; }
  else { set.clear(); set.add(id); msLast[kind] = id; }
  panelFocus = kind;
}
function msPrune() { for (const k of Object.keys(MS)) { const ids = new Set(msIds(k)); for (const id of [...MS[k]]) if (!ids.has(id)) MS[k].delete(id); } }
const MS_NAME = { layers: 'layer', dtm: 'DTM', solid: 'solid', img: 'citra' };
async function msDelete(kind) {
  const ids = [...MS[kind]]; if (!ids.length) return;
  if (kind === 'layers') await A.deleteLayers(ids);
  else if (kind !== 'img') await A.deleteDTMs(ids);
  else await A.removeImages(ids);
  msPrune(); renderLeft();
}
function msSetVisible(kind, on) {
  const ids = MS[kind];
  if (kind === 'layers') S.project.layers.forEach(l => { if (ids.has(l.id)) l.visible = on; });
  else if (kind !== 'img') S.project.dtms.forEach(d => { if (ids.has(d.id)) d.visible = on; });
  else { S.images.forEach(i => { if (ids.has(i.id)) i.visible = on; }); S.dirty = true; emit('images'); return; }
  S.dirty = true; emit('visual');
}
function msHeader(kind) {
  const el = $(`[data-panel="${kind}"] .pmsel`); if (!el) return;
  const n = MS[kind].size, show = kind === 'layers' ? n > 1 : n > 0;
  el.innerHTML = show ? `${n} dipilih<button class="msdel" title="Hapus ${MS_NAME[kind]} terpilih (Delete)">Hapus</button>` : '';
  if (show) $('.msdel', el).onclick = (e) => { e.stopPropagation(); msDelete(kind); };
}
function msMenu(kind, id, e) {
  e.preventDefault();
  if (!MS[kind].has(id)) { MS[kind].clear(); MS[kind].add(id); msLast[kind] = id; }
  panelFocus = kind; renderLeft();
  const n = MS[kind].size, nm = MS_NAME[kind];
  contextMenu(e.clientX, e.clientY, [
    { h: `${n} ${nm} dipilih` },
    { label: 'Tampilkan', fn: () => msSetVisible(kind, true) },
    { label: 'Sembunyikan', fn: () => msSetVisible(kind, false) },
    { label: kind === 'layers' && lyQ.trim() ? 'Pilih semua hasil pencarian' : `Pilih semua ${nm}`, key: 'Ctrl+A', fn: () => { msAll(kind).forEach(i => MS[kind].add(i)); renderLeft(); } },
    { label: 'Batal pilih', key: 'Esc', fn: () => { MS[kind].clear(); renderLeft(); } },
    ...orderMenu(kind, [...MS[kind]]),
    ...(kind === 'layers' ? ['-', { label: n > 1 ? `Kelompokkan ${n} layer…` : 'Masukkan ke grup…', fn: () => groupDialog([...MS.layers]) }, ...([...MS.layers].some(i => LG.grpOf(getLayer(i))) ? [{ label: n > 1 ? `Keluarkan ${n} layer dari grup` : 'Keluarkan dari grup', fn: () => ungroup([...MS.layers]) }] : [])] : []),
    ...(kind === 'layers' && n === 1 ? ['-', { label: 'Duplikat layer', key: 'Ctrl+Shift+D', fn: () => A.duplicateLayer(id) }, { label: S.project.layers.find(l => l.id === id)?.locked ? 'Buka kunci layer' : 'Kunci layer', fn: () => A.toggleLock(id) }, { label: 'Tabel atribut…', fn: () => AT.openAttrTable(id) }, { label: 'Label vertex (nomor / deskripsi / Z)…', fn: () => A.vertexLabels(id) }, { label: 'Label string per nomor string…', fn: () => A.stringLabels(id) }, { label: S.clipCut ? 'Tempel ke layer ini (pindahkan objek Cut)' : 'Tempel ke layer ini', fn: () => { S.activeLayerId = id; A.pasteClip(false); } }, '-', { label: 'Simpan layer', key: 'Ctrl+S', fn: () => A.saveLayer(id) }, { label: 'Simpan layer sebagai… (file baru, file asli tetap)', key: 'Ctrl+Shift+S', fn: () => A.saveLayer(id, true) }, { label: 'Buka folder file di Explorer', title: 'Layer belum terhubung ke file — simpan dulu', disabled: !S.project.layers.find(l => l.id === id)?.file?.path, fn: () => A.revealFile(S.project.layers.find(l => l.id === id), 'Layer') }] : []),
    ...(kind === 'layers' ? (() => { const ls = [...MS.layers].map(i => S.project.layers.find(l => l.id === i)).filter(Boolean); const cur = ls.length ? layerStyleSrc(ls[0]) : 'project'; return ['-', { h: n > 1 ? `Style ${n} layer` : 'Style layer' }, ...STYLE_SRC.map(o => ({ label: `${ls.every(l => layerStyleSrc(l) === o.value) ? '✓ ' : ''}${o.label}`, fn: () => setLayersStyleSrc(ls, o.value) })), ...(n === 1 ? [{ label: 'Edit style layer ini…', fn: () => A.styleEditor(id) }] : [])]; })() : []),
    ...(kind === 'layers' && n > 1 ? ['-', { label: `Kunci ${n} layer`, fn: () => [...MS.layers].forEach(i => A.toggleLock(i, true)) }, { label: `Buka kunci ${n} layer`, fn: () => [...MS.layers].forEach(i => A.toggleLock(i, false)) }] : []),
    ...(kind === 'layers' ? [{ label: n > 1 ? `Ekspor ${n} layer ke format lain…` : 'Ekspor ke format lain (DWG, SHP, KML…)…', fn: () => A.exportLayersAs(null, null, [...MS.layers]) }] : []),
    ...(kind === 'solid' ? ['-', { label: 'Laporan volume solid…', fn: () => SOL.analyzeSolid([...MS.solid]) }] : []),
    ...((kind === 'dtm' || kind === 'solid') && n === 1 ? ['-', { label: kind === 'solid' ? 'Ganti nama solid…' : 'Ganti nama DTM…', fn: () => A.renameDTM(id) }, { label: kind === 'solid' ? 'Simpan solid' : 'Simpan DTM', fn: () => A.saveDTM(id) }, { label: kind === 'solid' ? 'Simpan solid sebagai…' : 'Simpan DTM sebagai…', fn: () => A.saveDTM(id, true) }, { label: kind === 'solid' ? 'Ekspor solid ke format lain (DXF, DWG…)…' : 'Ekspor DTM ke format lain (LandXML, DWG…)…', fn: () => A.exportDTMAs(id) }, { label: 'Buka folder file di Explorer', title: 'DTM belum terhubung ke file — simpan dulu', disabled: !S.project.dtms.find(d => d.id === id)?.file?.path, fn: () => A.revealFile(S.project.dtms.find(d => d.id === id), 'DTM') }] : []),
    ...(kind === 'layers' && n === 1 && S.project.layers.find(l => l.id === id)?.contour ? ['-', { label: 'Gaya & label kontur (real time)…', fn: () => A.contourStyle(id) }, { label: `${S.project.layers.find(l => l.id === id).contour.lblMajor === false ? 'Tampilkan' : 'Sembunyikan'} label kontur mayor`, fn: () => A.toggleContourLabels(id, 'major') }, { label: `${S.project.layers.find(l => l.id === id).contour.lblMinor ? 'Sembunyikan' : 'Tampilkan'} label kontur minor`, fn: () => A.toggleContourLabels(id, 'minor') }, { label: 'Ubah parameter kontur…', fn: () => A.makeContours(id) }, { label: 'Perbarui kontur dari permukaan sumber', fn: () => A.updateContourLayer(id) }] : []),
    '-',
    { label: `Hapus ${n > 1 ? n + ' ' + nm + ' terpilih' : nm + ' ini'}`, key: 'Delete', danger: true, fn: () => msDelete(kind) }
  ]);
}
// ---- urutan layer / DTM: naik, turun, paling atas, paling bawah, atau seret di daftar ----
const ORDER_ARR = { dtm: () => msArr('dtm'), solid: () => msArr('solid'), img: () => imagesTop() };
// urutan layer memperhatikan grup: layer bergerak di dalam grupnya, grup yang terpilih seluruhnya bergerak utuh,
// dan layer yang dijatuhkan di dalam grup menjadi anggotanya
function reorderLayers(ids, how, target = null, pos = 'before', asGroup = false) {
  const cur = S.project.layers, set = new Set(ids), mv = cur.filter(l => set.has(l.id)); if (!mv.length) return false;
  const r = how === 'to' ? LG.dropLayers(cur, ids, target, pos, asGroup) : { list: LG.shiftLayers(cur, ids, how), grp: undefined }; if (!r) return false;
  const regrp = r.grp !== undefined && mv.some(l => LG.grpOf(l) !== r.grp);
  if (!regrp && r.list.map(l => l.id).join(',') === cur.map(l => l.id).join(',')) return false;
  checkpoint();
  if (regrp) for (const l of mv) { if (r.grp) l.grp = r.grp; else delete l.grp; }
  cur.splice(0, cur.length, ...r.list);
  S.dirty = true; V.needsStrings = true; emit('visual');
  cmdLog(regrp ? (r.grp ? `${mv.length} layer dimasukkan ke grup "${r.grp}"` : `${mv.length} layer dikeluarkan dari grup`) : `Urutan layer diubah (${mv.length} dipindah ${HOW_TXT[how]})`);
  return true;
}
const HOW_TXT = { top: 'ke paling atas', bottom: 'ke paling bawah', up: 'naik', down: 'turun', to: 'dengan seret' };
function reorderList(kind, ids, how, targetId = null, after = false) {
  if (kind === 'layers') return reorderLayers(ids, how, { id: targetId }, after ? 'after' : 'before');
  const arr = ORDER_ARR[kind]?.(); if (!arr || !arr.length) return false;
  const set = new Set(ids); const moving = arr.filter(o => set.has(o.id)); if (!moving.length) return false;
  const before = arr.map(o => o.id).join(',');
  let res;
  if (how === 'top') res = [...moving, ...arr.filter(o => !set.has(o.id))];
  else if (how === 'bottom') res = [...arr.filter(o => !set.has(o.id)), ...moving];
  else if (how === 'up' || how === 'down') {
    res = arr.slice();
    const idx = res.map((o, i) => set.has(o.id) ? i : -1).filter(i => i >= 0);
    if (how === 'up') { for (const i of idx) if (i > 0 && !set.has(res[i - 1].id)) [res[i - 1], res[i]] = [res[i], res[i - 1]]; }
    else { for (const i of idx.reverse()) if (i < res.length - 1 && !set.has(res[i + 1].id)) [res[i + 1], res[i]] = [res[i], res[i + 1]]; }
  } else if (how === 'to') {
    if (set.has(targetId)) return false;
    const rest = arr.filter(o => !set.has(o.id)); let k = rest.findIndex(o => o.id === targetId); if (k < 0) return false;
    if (after) k++; res = [...rest.slice(0, k), ...moving, ...rest.slice(k)];
  } else return false;
  if (res.map(o => o.id).join(',') === before) return false;
  checkpoint(); if (kind === 'img') setImagesTop(res); else { const mine = new Set(res.map(o => o.id)); let k = 0; S.project.dtms = S.project.dtms.map(d => (mine.has(d.id) ? res[k++] : d)); }   // DTM & solid satu daftar di proyek: yang lain tetap di tempatnya
  S.dirty = true; V.needsStrings = true; if (kind === 'img') { emit('images'); renderLeft(); } else emit('visual');   // tampilan peta & tata letak ikut urutan baru
  cmdLog(`Urutan ${MS_NAME[kind]} diubah (${moving.length} dipindah ${HOW_TXT[how]})`);
  return true;
}
window.__reorder = reorderList;
// seret baris untuk mengubah urutan (tidak mengganggu tombol / slider / warna di dalam baris)
function rowDrag(row, kind, id, grp = null) {
  if (grp == null) row.dataset.oid = id;
  row.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button,input,select,textarea')) return;
    const y0 = e.clientY, list = row.parentElement; let on = false, tgt = null, pos = 'before';
    const clear = () => list.querySelectorAll('.drop-b,.drop-a,.drop-in').forEach(r => r.classList.remove('drop-b', 'drop-a', 'drop-in'));
    const mv = (ev) => {
      if (!on && Math.abs(ev.clientY - y0) < 6) return;
      if (!on) { on = true; row.classList.add('dragging'); document.body.classList.add('rowdrag'); }
      { const b = list.getBoundingClientRect(); if (ev.clientY < b.top + 22) list.scrollTop -= 14; else if (ev.clientY > b.bottom - 22) list.scrollTop += 14; }   // daftar pendek ikut bergulir
      clear(); const r = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.lrow,.lgrp');
      tgt = r && r.parentElement === list ? r : null;
      if (tgt) {
        const b = tgt.getBoundingClientRect(), f = (ev.clientY - b.top) / b.height, hd = tgt.classList.contains('lgrp');
        // judul grup: seperempat atas = taruh di atas grup, sisanya = masuk ke grup (grup yang diseret tidak masuk ke grup lain)
        pos = hd && grp == null ? (f < 0.28 ? 'before' : 'into') : f > 0.5 ? 'after' : 'before';
        tgt.classList.add(pos === 'into' ? 'drop-in' : pos === 'after' ? 'drop-a' : 'drop-b');
      }
    };
    const up = () => {
      removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
      if (!on) return;
      row.classList.remove('dragging'); document.body.classList.remove('rowdrag'); clear();
      row.__noClick = true; setTimeout(() => { row.__noClick = false; }, 0);
      if (!tgt || tgt === row) return;
      if (kind === 'layers') {
        const ids = grp != null ? S.project.layers.filter(l => LG.grpOf(l) === grp).map(l => l.id) : MS.layers.has(id) && MS.layers.size > 1 ? [...MS.layers] : [id];
        reorderLayers(ids, 'to', tgt.dataset.grp != null ? { g: tgt.dataset.grp } : { id: +tgt.dataset.oid }, pos, grp != null); return;
      }
      const ids = MS[kind].has(id) && MS[kind].size > 1 ? [...MS[kind]] : [id]; reorderList(kind, ids, 'to', +tgt.dataset.oid || tgt.dataset.oid, pos === 'after');
    };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
}
function orderMenu(kind, ids) {
  const n = ids.length, nm = n > 1 ? `${n} ${MS_NAME[kind]}` : MS_NAME[kind];
  return ['-', { label: `Naikkan ${nm}`, key: 'Alt+↑', fn: () => reorderList(kind, ids, 'up') }, { label: `Turunkan ${nm}`, key: 'Alt+↓', fn: () => reorderList(kind, ids, 'down') },
    { label: 'Pindah ke paling atas', fn: () => reorderList(kind, ids, 'top') }, { label: 'Pindah ke paling bawah', fn: () => reorderList(kind, ids, 'bottom') }];
}
function msRow(row, kind, id, onPlain) {
  rowDrag(row, kind, id);
  if (MS[kind].has(id) && (kind !== 'layers' || MS[kind].size > 1)) row.classList.add('msel');
  row.addEventListener('click', (e) => {
    if (e.target.closest('button,input') || row.__noClick) return;
    const multi = e.ctrlKey || e.metaKey || e.shiftKey;
    msClick(kind, id, e);
    if (!multi && onPlain) onPlain();
    renderLeft(); if (kind === 'layers') renderRight();
  });
  row.addEventListener('contextmenu', (e) => msMenu(kind, id, e));
}

// ganti sumber style beberapa layer (ikut project / style sendiri / warna polos) — style sendiri dibuat dari salinan project
function setLayersStyleSrc(ls, src) {
  checkpoint();
  for (const L of ls) { if (src === 'layer' && !(Array.isArray(L.styles) && L.styles.length)) makeLayerStyles(L); else if (src === 'project') delete L.styleSrc; else L.styleSrc = src; }
  invalidateStyles(); emit('styles'); renderLeft();
  toast(src === 'layer' ? `${ls.length > 1 ? ls.length + ' layer' : 'Layer "' + ls[0].name + '"'} memakai style sendiri — edit style-nya tidak mengubah style project` : src === 'color' ? 'Layer memakai warna layer polos' : 'Layer ikut style project', 'ok');
}
// ---------- grup, pencarian, dan baris ringkas di panel kiri ----------
let lyQ = '', lyLastAct = null, lySeek = false;   // teks pencarian; layer aktif terakhir yang sudah diperlihatkan; gulir ke layer aktif sesudah pencarian dibersihkan
const grpState = (g) => { const P = S.project.lygrp || (S.project.lygrp = {}); return P[g] || (P[g] = {}); };
const MANY = { layers: 8, dtm: 4, solid: 4, img: 4 };   // lebih dari ini: baris ringkas & kotak cari tampil sendiri
const many = () => S.project.layers.length > MANY.layers;
const isCompact = (k) => (LY.rows ? LY.rows === 'c' : many() || msIds(k).length > MANY[k]);
const findShown = () => !!lyQ || (LY.find ?? many());
function syncLyTools() {
  const box = $('#lyTools'); if (!box) return;
  const on = findShown(), c = isCompact('layers'); box.classList.toggle('hidden', !on); $('#lyFind').classList.toggle('on', on);
  const q = $('#lyQ'); if (document.activeElement !== q && q.value !== lyQ) q.value = lyQ;
  $('#lyN').textContent = lyQ.trim() ? `${S.project.layers.filter(l => LG.layerMatch(l, lyQ)).length} / ${S.project.layers.length}` : '';
  const b = $('#lyRows'); b.innerHTML = c ? ICON.rowsL : ICON.rowsS; b.title = c ? 'Tampilkan baris lengkap (jumlah titik, file, dan semua tombol)' : 'Tampilkan baris ringkas (lebih banyak layer terlihat)';
}
function initLyTools() {
  $('#lyFind').innerHTML = ICON.search; $('#lyGrp').innerHTML = ICON.grpAdd;
  $('#lyFind').onclick = () => { const on = !findShown(); LY.find = on; if (!on) lyQ = ''; saveLayout(); renderLeft(); if (on) $('#lyQ').focus(); };
  $('#lyRows').onclick = () => { LY.rows = isCompact('layers') ? 'f' : 'c'; saveLayout(); renderLeft(); };
  $('#lyGrp').onclick = () => groupDialog(MS.layers.size ? [...MS.layers] : S.activeLayerId ? [S.activeLayerId] : []);
  const q = $('#lyQ');
  q.oninput = () => { lySeek = !q.value && !!lyQ; lyQ = q.value; renderLeft(); };
  q.onkeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (lyQ) { lyQ = q.value = ''; lySeek = true; renderLeft(); } else q.blur(); }
    else if (e.key === 'Enter') { e.preventDefault(); const id = msShown('layers')[0]; if (lyQ.trim() && id != null) { S.activeLayerId = id; MS.layers.clear(); MS.layers.add(id); msLast.layers = id; renderLeft(); renderRight(); } }
  };
}
async function groupDialog(ids) {
  const ls = S.project.layers.filter(l => ids.includes(l.id)); if (!ls.length) { toast('Pilih layer dulu', 'warn'); return; }
  const names = LG.groupNames(S.project.layers), cur = LG.grpOf(ls[0]);
  const v = await form(ls.length > 1 ? 'Kelompokkan layer' : 'Masukkan layer ke grup', [
    { key: 'i', type: 'html', html: `<p class="muted">${ls.length > 1 ? `${ls.length} layer: ` : 'Layer: '}${esc(ls.slice(0, 4).map(l => l.name).join(', '))}${ls.length > 4 ? ', …' : ''}</p>` },
    ...(names.length ? [{ key: 'g', label: 'Grup', type: 'select', value: names.find(n => n !== cur) ?? '', options: [...names.map(n => ({ value: n, label: n })), { value: '', label: '+ Grup baru…' }] }] : []),
    { key: 'nm', label: 'Nama grup baru', value: LG.suggestGroup(ls.map(l => l.name), names) || LG.freeName('Grup 1', names), show: (x) => !x.g }
  ], { okText: 'Kelompokkan' });
  if (!v) return;
  const g = v.g || String(v.nm || '').trim(); if (!g) { toast('Nama grup belum diisi', 'warn'); return; }
  checkpoint(); S.project.layers = LG.assignGroup(S.project.layers, ls.map(l => l.id), g); delete grpState(g).closed;
  emit('visual'); S.dirty = true; updateTitle(); cmdLog(`${ls.length} layer dimasukkan ke grup "${g}"`);
}
function ungroup(ids) {
  const n = S.project.layers.filter(l => ids.includes(l.id) && LG.grpOf(l)).length; if (!n) return;
  checkpoint(); S.project.layers = LG.assignGroup(S.project.layers, ids, null); S.dirty = true; emit('visual'); cmdLog(`${n} layer dikeluarkan dari grup`);
}
async function renameGroup(g) {
  const v = await form('Ganti nama grup', [{ key: 'n', label: 'Nama', value: g }]); const nm = String(v?.n || '').trim(); if (!nm || nm === g) return;
  const to = LG.freeName(nm, LG.groupNames(S.project.layers)), P = S.project.lygrp || (S.project.lygrp = {}); if (to !== nm) toast(`Nama "${nm}" sudah dipakai — dinamai "${to}"`, 'warn');
  checkpoint(); for (const l of S.project.layers) if (LG.grpOf(l) === g) l.grp = to; if (P[g]) { P[to] = P[g]; delete P[g]; }
  S.dirty = true; renderLeft(); updateTitle();
}
function groupMenu(g, e) {
  e.preventDefault(); const ls = S.project.layers.filter(l => LG.grpOf(l) === g), ids = ls.map(l => l.id), st = grpState(g);
  const vis = (on) => { for (const l of ls) l.visible = on; delete st.vis; S.dirty = true; emit('visual'); };
  contextMenu(e.clientX, e.clientY, [
    { h: `Grup "${g}" • ${ls.length} layer` },
    { label: 'Pilih semua layer di grup ini', key: 'Ctrl+klik', fn: () => pickGroup(ids, false) },
    { label: 'Tampilkan semua', fn: () => vis(true) }, { label: 'Sembunyikan semua', fn: () => vis(false) },
    { label: 'Zoom ke grup', fn: () => { const pts = ls.flatMap(l => l.items.flatMap(i => i.pts)); if (pts.length) V.fit(bboxOf(pts)); } },
    '-', { label: 'Kunci semua', fn: () => ids.forEach(i => A.toggleLock(i, true)) }, { label: 'Buka kunci semua', fn: () => ids.forEach(i => A.toggleLock(i, false)) },
    ...orderMenu('layers', ids).map((m, i) => (i === 1 ? { ...m, label: 'Naikkan grup' } : i === 2 ? { ...m, label: 'Turunkan grup' } : m)),
    '-', { label: 'Ganti nama grup…', fn: () => renameGroup(g) }, { label: 'Bubarkan grup (layer tetap ada)', fn: () => { ungroup(ids); delete S.project.lygrp[g]; } }
  ]);
}
function pickGroup(ids, add) { if (!add) MS.layers.clear(); ids.forEach(i => MS.layers.add(i)); msLast.layers = ids[0]; panelFocus = 'layers'; renderLeft(); renderRight(); }
function groupRow(r) {
  const row = document.createElement('div'), nv = r.ls.filter(l => l.visible).length, nd = r.ls.filter(isDirty).length;
  row.className = 'lgrp' + (r.open ? ' open' : '') + (!r.open && r.ls.some(l => l.id === S.activeLayerId) ? ' hasact' : '') + (r.ls.every(l => MS.layers.has(l.id)) ? ' msel' : ''); row.dataset.grp = r.g;
  row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi semua layer di grup">${nv ? ICON.eye : ICON.eyeoff}</button><span class="gtog"></span>
    <span class="gname" data-noi18n title="${esc(r.g)}"></span>${nd ? '<b class="dot" title="Ada layer yang belum disimpan">●</b>' : ''}<small title="Layer yang tampil / semua layer di grup">${nv === r.ls.length ? r.ls.length : `${nv} / ${r.ls.length}`}</small>`;
  $('.gname', row).textContent = r.g;
  $('.vis', row).onclick = () => { LG.toggleGroup(r.ls, grpState(r.g)); S.dirty = true; emit('visual'); };
  row.addEventListener('click', (e) => {
    if (e.target.closest('button') || row.__noClick) return;
    if (e.ctrlKey || e.metaKey) { pickGroup(r.ls.map(l => l.id), true); return; }
    panelFocus = 'layers'; if (lyQ.trim()) return; const st = grpState(r.g); if (st.closed) delete st.closed; else st.closed = true; renderLeft();
  });
  row.addEventListener('contextmenu', (e) => groupMenu(r.g, e));
  rowDrag(row, 'layers', null, r.g);
  return row;
}
// layer aktif berganti (layer baru, impor, duplikat): pastikan barisnya terlihat
function revealActive() {
  if (S.activeLayerId === lyLastAct) return false; lyLastAct = S.activeLayerId;
  const a = getLayer(S.activeLayerId); if (!a) return false;
  if (lyQ && !LG.layerMatch(a, lyQ)) { lyQ = ''; $('#lyQ').value = ''; }
  const g = LG.grpOf(a); if (g && S.project.lygrp?.[g]?.closed) delete S.project.lygrp[g].closed;
  return true;
}
let solidsWere = null, manyWas = null;
function renderLeft() {
  msPrune();
  const seen = revealActive(), hs = hasSolids(), mn = many(); if (hs !== solidsWere || mn !== manyWas) { solidsWere = hs; manyWas = mn; applyLayout(); }
  for (const [k, id] of [['layers', 'layerList'], ['dtm', 'dtmList'], ['solid', 'solidList'], ['img', 'imgList']]) { const el = $('#' + id); el.classList.toggle('compact', isCompact(k)); el.closest('.panel').classList.toggle('isempty', !msIds(k).length); if (LY.hE[k] && msIds(k).length) { autoHeight(k); applyLayout(); } }   // dikecilkan saat kosong: begitu terisi, tingginya otomatis lagi
  syncLyTools();
  const L = $('#layerList');
  if (!L.__ct) { L.__ct = true; L.addEventListener('click', (e) => { const c = e.target.closest('.ctstyle'); if (c) { e.stopPropagation(); A.contourStyle(+c.dataset.ct); } const st = e.target.closest('.stag'); if (st) { e.stopPropagation(); A.styleEditor(+st.dataset.sty); } }, true); }
  const top = L.scrollTop, R0 = LG.rows(S.project.layers, lyQ, S.project.lygrp);
  L.innerHTML = !S.project.layers.length ? '<div class="empty">Belum ada layer.<br>Impor data atau klik + untuk membuat layer.</div>' : R0.length ? '' : '<div class="empty">Tidak ada layer yang cocok.</div>';
  for (const r of R0) {
    if (r.g) { L.appendChild(groupRow(r)); continue; }
    const ly = r.l;
    const n = ly.items.reduce((a, i) => a + i.pts.length, 0);
    const row = document.createElement('div');
    const dirty = isDirty(ly);
    const fname = ly.file ? ly.file.path.split(/[\\/]/).pop() : (ly.src || null);
    row.className = 'lrow' + (r.in ? ' ingrp' : '') + (ly.id === S.activeLayerId ? ' active' : '') + (dirty ? ' dirty' : '') + (ly.locked ? ' locked' : '');
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${ly.visible ? ICON.eye : ICON.eyeoff}</button>
      <input type="color" class="sw" value="${ly.color}" title="Warna layer (mode warna layer)">
      <div class="lname" title="${esc(ly.name)}${fname ? ' — file: ' + esc(ly.file ? ly.file.path : fname + ' ' + tr('(impor, tidak terhubung)')) : ''}${dirty ? ' ' + tr('— BELUM DISIMPAN') : ''} • ${tr('klik = layer aktif, Ctrl/Shift+klik = pilih banyak, klik ganda = ganti nama')}"><span>${ly.locked ? `<b class="lkb" title="Layer terkunci">${ICON.lock}</b>` : ''}${dirty ? '<b class="dot">●</b> ' : ''}${esc(ly.name)}</span></div>
      <div class="lmeta"><small>${layerStyleSrc(ly) !== 'project' ? `<span class="ctag stag" data-sty="${ly.id}" title="${layerStyleSrc(ly) === 'layer' ? 'Layer ini memakai style sendiri (tidak terpengaruh style project). Klik untuk edit' : 'Layer ini memakai warna layer polos. Klik untuk atur style'}">${layerStyleSrc(ly) === 'layer' ? 'Style layer' : 'Warna polos'}</span> ` : ''}${ly.labels && (ly.labels.sn || ly.labels.desc || ly.labels.z) ? `<span class="ctag" title="Label string aktif di layer ini (chip No./Desk/Z di toolbar)">${[ly.labels.sn && 'No', ly.labels.desc && tr('Desk'), ly.labels.z && 'Z'].filter(Boolean).join('·')}</span> ` : ''}${hasStringLabels(ly) ? `<span class="ctag" title="Label diatur per nomor string: ${esc(Object.keys(ly.lblStr).sort((a, b) => a - b).join(', '))} (klik kanan → Label string per nomor string)">label str ${Object.keys(ly.lblStr).length}</span> ` : ''}${ly.vlabels ? '<span class="ctag" title="Label vertex aktif (klik kanan → Label vertex)">label</span> ' : ''}${ly.contour ? `<span class="ctag ctstyle" data-ct="${ly.id}" title="Layer kontur — klik untuk gaya & label (real time), klik kanan untuk ubah / perbarui">kontur ${ly.contour.iv} m</span> ` : ''}${ly.items.length} segmen • ${n.toLocaleString(NUM, PLAIN)} titik${A.hiddenCount(ly) ? ` • <span class="warnc" title="Ctrl+G untuk menampilkan">${A.hiddenCount(ly)} disembunyikan</span>` : ''}${fname ? ` • <span class="lfile" title="File sumber">${esc(fname)}</span>` : ''}</small>
      <button class="ib lk ${ly.locked ? 'on' : ''}" title="${ly.locked ? 'Terkunci — klik untuk membuka kunci' : 'Kunci layer (objek tidak bisa diubah)'}">${ly.locked ? ICON.lock : ICON.unlock}</button>
      <button class="ib sv ${dirty ? 'need' : ''}" title="${dirty ? 'Belum disimpan — klik untuk simpan' : 'Tersimpan'} (Shift+klik = simpan sebagai format lain)">${ICON.save}</button>
      <button class="ib zm" title="Zoom ke layer">${ICON.fit}</button>
      <button class="ib del" title="Hapus layer">${ICON.trash}</button></div>`;
    msRow(row, 'layers', ly.id, () => { S.activeLayerId = ly.id; });
    $('.lname', row).ondblclick = () => A.renameLayer(ly.id);
    $('.vis', row).onclick = () => { ly.visible = !ly.visible; S.dirty = true; emit('visual'); };
    $('.sw', row).oninput = (e) => { ly.color = e.target.value; S.dirty = true; V.needsStrings = true; V.render(); };
    $('.zm', row).onclick = () => { const pts = ly.items.flatMap(i => i.pts); if (pts.length) V.fit(bboxOf(pts)); };
    $('.sv', row).onclick = (e) => { cmdLog(`_${e.shiftKey ? 'SAVEAS' : 'LSAVE'}  — simpan layer "${ly.name}"   [pintasan: ${e.shiftKey ? 'LSA, Ctrl+Shift+S' : 'LS, Ctrl+S'}]`, 'ok'); A.saveLayer(ly.id, e.shiftKey); };
    $('.del', row).onclick = () => A.deleteLayer(ly.id);
    $('.lk', row).onclick = (e) => { e.stopPropagation(); A.toggleLock(ly.id); };
    L.appendChild(row);
  }
  L.scrollTop = top;
  const D = $('#dtmList'), Ds = $('#solidList'), topD = D.scrollTop, topS = Ds.scrollTop; Ds.innerHTML = '';
  D.innerHTML = msIds('dtm').length ? '' : '<div class="empty">Belum ada DTM.<br>Menu DTM → Buat DTM.</div>';
  const modeName = { band: 'Per level', elev: 'Gradasi', slope: 'Slope', single: 'Polos' };
  for (const d of S.project.dtms) {
    const kd = d.solid ? 'solid' : 'dtm', row = document.createElement('div');
    row.className = 'lrow dtmrow' + (MS[kd].size === 1 && MS[kd].has(d.id) ? ' full' : '');
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${d.visible ? ICON.eye : ICON.eyeoff}</button>
      ${d.solid ? `<input type="color" class="sw" value="${esc(dtmStyle(d).single || '#f59e0b')}" title="Warna solid">` : '<div class="dtm-badge"></div>'}
      <div class="lname" title="${esc(d.name)} — ${tr('Ctrl/Shift+klik = pilih banyak, klik ganda = ganti nama')}"><span>${A.isDtmDirty(d) ? '<b class="dot">●</b> ' : ''}${esc(d.name)}</span></div>
      <div class="lmeta"><small>${(d.tris.length / 3).toLocaleString(NUM, PLAIN)} segitiga${d.file ? ' • ' + esc(d.file.path.split(/[\\/]/).pop()) : ''}</small>
      <button class="ib sv ${A.isDtmDirty(d) ? 'need' : ''}" title="${A.isDtmDirty(d) ? 'Belum disimpan' : 'Tersimpan'}${d.file ? ' — ' + esc(d.file.path) : ''} • klik = simpan Surpac .dtm + .str, Shift+klik = simpan sebagai">${ICON.save}</button>
      <button class="ib inf" title="${d.solid ? 'Info solid' : 'Info DTM'}">${ICON.info}</button>
      <button class="ib del" title="${d.solid ? 'Hapus solid' : 'Hapus DTM'}">${ICON.trash}</button></div>
      <div class="dline"><button class="chip mode" title="${d.solid ? 'Atur warna & garis segitiga solid' : 'Atur warna & garis segitiga DTM'}">${modeName[dtmStyle(d).color] || 'Style'}${dtmStyle(d).faces === false ? ' (garis)' : ''}</button><small>Opasitas</small><input type="range" class="op" min="0.1" max="1" step="0.05" value="${dtmStyle(d).opacity ?? 1}" title="${d.solid ? 'Opasitas solid' : 'Opasitas DTM — geser untuk melihat overlay di bawahnya'}"><small class="opv">${Math.round((dtmStyle(d).opacity ?? 1) * 100)}%</small></div>`;
    $('.lname', row).ondblclick = () => A.renameDTM(d.id);
    $('.vis', row).onclick = () => { d.visible = !d.visible; S.dirty = true; emit('visual'); };
    $('.mode', row).onclick = () => A.dtmStyleDialog(d.id);
    if (d.solid) { const sw = $('.sw', row); sw.oninput = (e) => { dtmStyle(d).single = e.target.value; dtmStyle(d).color = 'single'; S.dirty = true; V.needsRebuild = true; V.render(); }; sw.onchange = () => renderLeft(); }
    $('.op', row).oninput = (e) => { const op = +e.target.value; dtmStyle(d).opacity = op; S.dirty = true; V.setDtmOpacity(d, op); $('.opv', row).textContent = Math.round(op * 100) + '%'; };
    $('.op', row).onchange = () => { V.needsRebuild = true; V.render(); };
    row.ondblclick = (e) => { if (!e.target.closest('button,.lname')) A.dtmStyleDialog(d.id); };
    $('.inf', row).onclick = () => A.dtmInfo(d.id);
    $('.sv', row).onclick = (e) => { cmdLog(`_DTMSAVE  — simpan DTM "${d.name}"   [pintasan: DTMSAVE, SDTM]`, 'ok'); A.saveDTM(d.id, e.shiftKey); };
    $('.del', row).onclick = () => A.deleteDTM(d.id);
    msRow(row, kd, d.id);
    (d.solid ? Ds : D).appendChild(row);
  }
  D.scrollTop = topD; Ds.scrollTop = topS;
  renderImages();
  for (const k of Object.keys(MS)) msHeader(k);
  syncLabelBtns();
  // paling akhir: tinggi panel layer baru pasti sesudah daftar di bawahnya terisi
  if (seen || lySeek) { lySeek = false; const a = $('.lrow.active', L); if (a) { const b = L.getBoundingClientRect(), q = a.getBoundingClientRect(); if (q.bottom > b.bottom) L.scrollTop += q.bottom - b.bottom + 4; else if (q.top < b.top) L.scrollTop -= b.top - q.top + 4; } }
}
function renderImages() {
  const G = $('#imgList'); if (!G) return;
  msPrune(); setTimeout(() => msHeader('img'), 0);
  G.innerHTML = S.images.length ? '' : '<div class="empty">Belum ada citra.<br>Muat orthophoto atau citra satelit.</div>';
  const gname = { geotiff: 'GeoTIFF', worldfile: 'world file', '2titik': 'georef 2 titik', manual: 'georef manual', xyz: 'satelit online', none: 'TANPA georeferensi' };
  const many = S.images.length > 1;
  for (const img of imagesTop()) {   // paling atas di daftar = paling atas di peta
    const row = document.createElement('div'); row.className = 'lrow dtmrow imgrow';
    const gr = img.kind === 'xyz' ? 'xyz' : (img.georef || 'none');
    row.innerHTML = `<button class="ib vis" title="Tampil / sembunyi">${img.visible !== false ? ICON.eye : ICON.eyeoff}</button>
      <div class="dtm-badge img">${img.kind === 'xyz' ? ICON.globe : ICON.image}</div>
      <div class="lname" title="${esc(img.path || img.name)}${many ? ' — ' + tr('seret baris untuk mengubah urutan (paling atas di daftar = paling atas di peta)') : ''}"><span>${esc(img.name)}</span></div>${many ? '<button class="ib iup" title="Naikkan citra (Alt+↑)">▲</button><button class="ib idn" title="Turunkan citra (Alt+↓)">▼</button>' : ''}
      <div class="lmeta"><small class="${gr === 'none' ? 'warnc' : ''}">${img.w}×${img.h} px • ${gname[gr] || gr}</small>
      ${img.kind === 'file' ? `<button class="ib geo" title="Georeferensi 2 titik (klik titik di citra lalu posisi sebenarnya) — Shift+klik = isi angka">${ICON.pin}</button>` : ''}
      <button class="ib zm" title="Zoom ke citra">${ICON.fit}</button>
      <button class="ib ied" title="Edit citra: potong, warna, transparansi, gabung, ekspor">${ICON.clip}</button>
      <button class="ib del" title="Hapus citra">${ICON.trash}</button></div>
      <div class="dline"><button class="chip mode" title="Bidang datar / drape di atas DTM — klik untuk ganti">${img.mode === 'drape' ? 'Drape DTM' : 'Datar'}</button><small>Opasitas</small><input type="range" class="op" min="0.05" max="1" step="0.05" value="${img.opacity ?? 1}"><small class="opv">${Math.round((img.opacity ?? 1) * 100)}%</small></div>`;
    $('.vis', row).onclick = () => { img.visible = img.visible === false; S.dirty = true; emit('images'); };
    $('.mode', row).onclick = async () => {
      if (img.mode === 'drape') { img.mode = 'plane'; S.dirty = true; emit('images'); return; }
      const ds = S.project.dtms; if (!ds.length) { toast('Belum ada DTM untuk drape', 'warn'); return; }
      let id = ds.length === 1 ? ds[0].id : null;
      if (id == null) { const v = await form('Drape citra ke DTM', [{ key: 'd', label: 'DTM', type: 'select', options: ds.map(d => ({ value: String(d.id), label: d.name })) }]); if (!v) return; id = +v.d; }
      img.mode = 'drape'; img.dtmId = id; S.dirty = true; emit('images');
    };
    if ($('.geo', row)) $('.geo', row).onclick = (e) => { if (e.shiftKey) A.georefNumeric(img.id); else { V.setView('plan'); A.georef2(img.id); } };
    $('.zm', row).onclick = () => { const a = img.affine; if (!a || img.kind === 'xyz') { if (img.xyz && img.xyz.b) V.fit([...img.xyz.b, 0, 1]); return; } const c = [[0, 0], [img.w, 0], [img.w, img.h], [0, img.h]].map(([u, v]) => [a[0] + a[1] * u + a[2] * v, a[3] + a[4] * u + a[5] * v]); V.fit(bboxOf(c.map(p => [p[0], p[1], 0]))); };
    $('.del', row).onclick = () => A.removeImage(img.id);
    $('.ied', row).onclick = () => RXU.openRasterEdit(V, img.id);
    if (many) { $('.iup', row).onclick = () => reorderList('img', [img.id], 'up'); $('.idn', row).onclick = () => reorderList('img', [img.id], 'down'); }
    msRow(row, 'img', img.id);
    $('.op', row).oninput = (e) => { img.opacity = +e.target.value; $('.opv', row).textContent = Math.round(img.opacity * 100) + '%'; V.setImageOpacity(img, img.opacity); };
    $('.op', row).onchange = () => { S.dirty = true; V.needsRebuild = true; V.render(); };
    G.appendChild(row);
  }
}

let digInfo = null;
function styleBox(sel) {
  const sns = [...new Set(sel.map(x => x.item.sn))];
  const L0 = sel[0].layer, src = layerStyleSrc(L0), layersSel = [...new Set(sel.map(x => x.layer))];
  const st = src === 'color' ? null : styleForSn(sns[0], L0);
  const eff = effStyle(sel[0].layer, sel[0].item);
  const color = st ? st.color : eff.color;
  const isPts = sel.every(x => x.item.type === 'points' || x.item.pts.length === 1);
  const line = st ? st.line : 'solid', marker = st ? st.marker : 'none', pm = st ? (st.pointMarker || 'cross') : 'cross';
  const opt = (list, v) => list.map(o => `<option value="${o.value}" ${v === o.value ? 'selected' : ''}>${o.label}</option>`).join('');
  const W = [1, 2, 3, 4, 5, 6, 8, 10];
  const sz = [4, 5, 6, 7, 8, 10, 12, 14, 16, 20];
  const msize = +(st?.msize) || S.settings.pointSize || 7;
  const scopeNote = src === 'layer' ? `hanya layer <b>${esc(L0.name)}</b> — style project tidak berubah` : src === 'color' ? `layer <b>${esc(L0.name)}</b> memakai warna layer polos; mengubah style di sini membuat layer ikut style project` : `semua layer yang ikut style project (${S.project.layers.filter(l => layerStyleSrc(l) === 'project').length} layer)`;
  return `<h4>Style string ${esc(sns.slice(0, 12).join(', '))}${sns.length > 12 ? '…' : ''}</h4>
    <div class="qscope"><span>Berlaku untuk</span><div class="exseg"><button class="chip${src !== 'layer' ? ' on' : ''}" data-scope="project" title="Ubah style project — berlaku di semua layer yang ikut style project">Semua layer (project)</button><button class="chip${src === 'layer' ? ' on' : ''}" data-scope="layer" title="Buat / pakai style khusus layer ini — style project tidak berubah">Layer ini saja</button></div>${layersSel.length > 1 ? `<small class="muted">${layersSel.length} layer terpilih</small>` : ''}</div>
    <p class="muted small qscope-note">→ ${scopeNote}</p>
    <div class="qstyle">
      <label title="Warna garis & marker">Warna <input type="color" class="sw" data-q="color" value="${color}"></label>
      ${isPts ? '' : `<label title="Jenis garis. 'Tanpa garis' = hanya marker di setiap titik">Garis <select data-q="line">${opt(LINE_TYPES, line)}</select></label>
      <label title="Tebal garis (piksel)">Tebal <select data-q="width">${W.map(w => `<option value="${w}" ${(+(st?.width) || 1) === w ? 'selected' : ''}>${w} px</option>`).join('')}</select></label>
      <label title="Marker di setiap vertex garis">Marker <select data-q="marker">${opt(MARKERS, marker)}</select></label>`}
      <label title="Marker untuk titik mandiri (string titik)">${isPts ? 'Marker' : 'Marker titik'} <select data-q="pointMarker">${opt(MARKERS.filter(m => m.value !== 'none'), pm)}</select></label>
      <label title="Ukuran marker (piksel)">Ukuran <select data-q="msize">${sz.map(v => `<option value="${v}" ${msize === v ? 'selected' : ''}>${v}</option>`).join('')}${sz.includes(msize) ? '' : `<option value="${msize}" selected>${msize}</option>`}</select></label>
      <label class="ck"><input type="checkbox" data-q="lblSn" ${st?.lblSn ? 'checked' : ''}> No.</label>
      <label class="ck"><input type="checkbox" data-q="lblDesc" ${st?.lblDesc ? 'checked' : ''}> Desk</label>
      <label class="ck"><input type="checkbox" data-q="lblZ" ${st?.lblZ ? 'checked' : ''}> Z</label>
    </div>${src === 'project' && S.settings.colorMode !== 'style' ? '<p class="muted small">Mode warna saat ini: <b>layer</b>. Mengubah style project di sini otomatis beralih ke warna menurut style.</p>' : ''}`;
}
// vertex terpilih di tabel titik (untuk edit banyak titik sekaligus); otomatis kosong bila objek berganti
const vtxSel = { itemId: null, set: new Set(), last: null };
function vtxSelFor(item) { if (vtxSel.itemId !== item.id) { vtxSel.itemId = item.id; vtxSel.set = new Set(); vtxSel.last = null; } for (const i of [...vtxSel.set]) if (i >= item.pts.length) vtxSel.set.delete(i); return vtxSel.set; }
function getVtxSel() { const s = selected(); return s && vtxSel.itemId === s.item.id ? [...vtxSel.set] : []; }
function renderRight() {
  const R = $('#props');
  let html = '';
  const sel = selItems();
  if (T.SH.isShapeTool(S.tool)) {
    html += `<h3>${T.SH.SHAPE_TOOLS[S.tool].name}</h3><p class="muted">${esc(T.TOOL_INFO[S.tool] || '')}</p><p class="muted">Koordinat bisa diketik <b>x,y,z</b>, <b>@dx,dy</b> atau <b>@jarak&lt;azimuth</b>. Hasil masuk layer aktif dengan nomor string dari kolom Str (kosong = otomatis).</p>`;
    R.innerHTML = html; return;
  }
  if (S.tool === 'measure') {
    const m = T.getMeasure();
    html += `<h3>Ukur</h3>`;
    if (!m || !m.segs.length) html += `<p class="muted">Klik dua titik atau lebih. Snap titik/garis/permukaan berlaku.</p>`;
    else {
      html += `<table class="rep small"><tr><th>#</th><th>Datar</th><th>Azimuth</th><th>ΔZ</th><th>Slope %</th><th>Slope °</th></tr>` +
        m.segs.map((s, i) => `<tr><td>${i + 1}</td><td>${fD(s.d)}</td><td>${fAz(s.az)}</td><td>${fD(s.dz)}</td><td>${fmt(s.grade, 2)}</td><td>${fmt(s.deg, 2)}</td></tr>`).join('') + `</table>
        <table class="rep"><tr><td>Total jarak datar</td><td>${fD(m.total)} m</td></tr><tr><td>Total jarak miring</td><td>${fD(m.total3d)} m</td></tr></table>`;
    }
  } else if (S.tool === 'pick') {
    const p = T.getPick();
    if (p && p.objects) {
      html += `<h3>${esc(p.title)}</h3><p class="muted">Klik objek untuk memilih (klik lagi = batal pilih). Seret kotak <b>kiri → kanan</b> = objek yang seluruhnya di dalam kotak; <b>kanan → kiri</b> = objek yang tersentuh kotak. Selesai: <b>Enter</b> / klik kanan. Esc = batal.</p><p><b>${p.list.length}</b> objek dipilih</p><div class="btnrow"><button class="btn primary" id="pickOk">Lanjut</button><button class="btn" id="pickCancel">Batal</button></div>`;
    } else {
    html += `<h3>${esc(p ? p.title : 'Pilih string')}</h3><p class="muted">Klik garis polygon tertutup di layar untuk memilih (klik lagi untuk batal pilih). Bisa lebih dari satu.</p>`;
    if (p && p.list.length) html += `<table class="rep small"><tr><th>#</th><th>Layer</th><th>String</th><th>Luas</th></tr>${p.list.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.layer.name)}</td><td>${x.item.sn}</td><td>${fA(A.polyAreaOf(x.item.pts))} m²</td></tr>`).join('')}</table>`;
    else html += `<p><b>Belum ada polygon dipilih.</b></p>`;
    html += `<div class="btnrow"><button class="btn primary" id="pickOk">Selesai (Enter)</button><button class="btn" id="pickCancel">Batal (Esc)</button></div>`;
    }
  } else if (S.tool === 'identify') {
    const f = T.getIdentify();
    html += `<h3>Identifikasi</h3>`;
    if (!f) html += `<p class="muted">Klik objek atau permukaan. Snap titik/garis/permukaan berlaku. Bisa juga ketik koordinat di baris perintah (x,y).</p>`;
    else {
      const kindName = { point: 'vertex', line: 'pada garis', surface: 'permukaan DTM', plane: 'bidang' }[f.kind] || f.kind;
      html += `<table class="rep"><tr><td>X / Easting</td><td>${fC(f.p[0])}</td></tr><tr><td>Y / Northing</td><td>${fC(f.p[1])}</td></tr><tr><td>Z / Elevasi</td><td>${fC(f.p[2])}</td></tr><tr><td>Sumber posisi</td><td>${kindName}</td></tr></table>`;
      if (f.obj) {
        const o = f.obj;
        html += `<h4>Objek</h4><table class="rep"><tr><td>Layer</td><td>${esc(o.layer)}</td></tr><tr><td>String / segmen</td><td>${o.sn} / ${o.seg}</td></tr><tr><td>Tipe</td><td>${o.type}</td></tr><tr><td>Jumlah titik</td><td>${o.n}</td></tr>
          ${o.len2d != null ? `<tr><td>Panjang datar</td><td>${fD(o.len2d)} m</td></tr><tr><td>Panjang miring (3D)</td><td>${fD(o.len3d)} m</td></tr>` : ''}
          ${o.area != null ? `<tr><td>Luas</td><td>${fA(o.area)} m² (${fmt(o.area / 10000, 4)} ha)</td></tr><tr><td>Keliling</td><td>${fD(o.len2d)} m</td></tr>` : ''}
          <tr><td>Z min / maks</td><td>${fC(o.zmin)} / ${fC(o.zmax)}</td></tr></table>`;
        if (f.vertex) html += `<h4>Titik #${f.vertex.idx}</h4><table class="rep"><tr><td>X</td><td>${fC(f.vertex.p[0])}</td></tr><tr><td>Y</td><td>${fC(f.vertex.p[1])}</td></tr><tr><td>Z</td><td>${fC(f.vertex.p[2])}</td></tr>${f.vertex.desc ? `<tr><td>Deskripsi</td><td>${esc(f.vertex.desc)}</td></tr>` : ''}</table>`;
        if (f.seg) { const g = f.seg; html += `<h4>Segmen ${g.from} → ${g.to}</h4><table class="rep"><tr><td>Jarak datar</td><td>${fD(g.d)} m</td></tr><tr><td>Jarak miring</td><td>${fD(g.d3)} m</td></tr><tr><td>Beda tinggi ΔZ</td><td>${fD(g.dz)} m</td></tr><tr><td>Kemiringan</td><td><b>${fmt(g.pct, 2)} %</b> &nbsp; <b>${fmt(g.deg, 2)}°</b></td></tr><tr><td>Rasio (1 : n)</td><td>${Math.abs(g.dz) > 1e-9 ? '1 : ' + fmt(g.d / Math.abs(g.dz), 2) : '—'}</td></tr><tr><td>Azimuth</td><td>${fAz(g.az)}</td></tr></table>`; }
      }
      if (f.solid) {
        const so = f.solid, st = so.st, dn = so.density;
        html += `<h4>Solid</h4><table class="rep"><tr><td>Nama</td><td><b>${esc(so.name)}</b></td></tr><tr><td>Volume</td><td><b>${fmt(st.volume, 3)} m³</b></td></tr>${dn ? `<tr><td>Tonase (ρ ${fmt(dn, 2)})</td><td><b>${fmt(st.volume * dn, 2)} t</b></td></tr>` : ''}
          <tr><td>Luas permukaan / plan</td><td>${fA(st.surfaceArea)} / ${fA(st.planArea)} m²</td></tr><tr><td>Z min / maks</td><td>${fC(st.bbox[2])} / ${fC(st.bbox[5])} (tebal ${fD(st.bbox[5] - st.bbox[2])} m)</td></tr>
          ${so.between ? `<tr><td>Dibuat dari</td><td>${esc(so.between.a)} vs ${esc(so.between.b)}</td></tr>` : ''}<tr><td>Segitiga</td><td>${st.nTris.toLocaleString(NUM, PLAIN)}</td></tr><tr><td>Status</td><td>${SOL.validHTML(st)}</td></tr></table>
          <div class="btnrow"><button class="btn" data-a="solid-an:${so.id}">Laporan lengkap…</button></div>`;
      }
      if (f.dtms.length) {
        html += `<h4>Permukaan (DTM)</h4><table class="rep small"><tr><th>DTM</th><th>Z</th><th>Slope %</th><th>Slope °</th><th>Arah turun</th></tr>` +
          f.dtms.map(d => `<tr><td>${esc(d.name)}</td><td>${fD(d.z)}</td><td>${d.slope ? fmt(d.slope.pct, 2) : '—'}</td><td>${d.slope ? fmt(d.slope.deg, 2) : '—'}</td><td>${d.slope && !d.slope.flat ? fAz(d.slope.dipDir) : 'datar'}</td></tr>`).join('') + `</table>`;
        if (f.dtms.length > 1) html += `<p class="muted">Selisih ${esc(f.dtms[0].name)} − ${esc(f.dtms[1].name)}: <b>${fD(f.dtms[0].z - f.dtms[1].z)} m</b></p>`;
      } else if (!f.solid && S.project.dtms.some(d => d.visible && !d.solid)) html += `<p class="muted">Posisi di luar DTM.</p>`;
    }
  } else if (S.tool === 'vmove') {
    const o = T.mvOpt(), pk = T.getMvPick(); const P = pk ? pk.item.pts[pk.idx] : null;
    const ch = (k, v, l, t) => `<button class="chip ${o[k] === v ? 'on' : ''}" data-mv="${k}:${v}" title="${esc(t)}">${l}</button>`;
    html += `<h3>Pindah titik presisi (MV)</h3><p class="muted small">Memindah satu vertex dengan tepat tanpa memilih dulu; vertex bersambung ikut pindah.</p>
      <div class="optlist"><button class="optbtn ${o.mode === 'drag' ? 'on' : ''}" data-mv="mode:drag"><b>Seret</b><small>Tekan vertex lalu seret ke tujuan (snap berlaku). Seret garis / Shift+seret vertex = pindah objek.</small></button>
      <button class="optbtn ${o.mode === 'click' ? 'on' : ''}" data-mv="mode:click"><b>Klik → tujuan / ketik koordinat</b><small>Klik vertex, lalu klik titik tujuan, ketik x,y,z / @dx,dy,dz, atau isi X / Y / Z di bawah.</small></button></div>
      <div class="rpopt"><span>Elevasi (Z)</span><div class="chips">${ch('z', 'snap', 'Ikut snap', 'Z dari titik / garis / permukaan yang di-snap; tanpa snap Z tetap')}${ch('z', 'keep', 'Tetap', 'Hanya X,Y yang berubah')}${ch('z', 'dtm', 'Dari DTM', 'Z diambil dari permukaan DTM yang tampil')}</div></div>
      <label class="frow check"><input type="checkbox" data-mvtopo ${o.topo ? 'checked' : ''}> Vertex bersambung di posisi sama ikut pindah (topologi)</label>`;
    if (P) html += `<h3>Vertex terpilih — string ${pk.item.sn}, titik ${pk.idx + 1}</h3><div class="mvgrid">
      <label>X <input id="mvX" type="number" step="any" value="${(+P[0]).toFixed(3)}"></label><label>Y <input id="mvY" type="number" step="any" value="${(+P[1]).toFixed(3)}"></label><label>Z <input id="mvZ" type="number" step="any" value="${(+P[2] || 0).toFixed(3)}"></label></div>
      <div class="btnrow"><button class="btn primary" id="mvApply">Pindah ke X, Y, Z</button></div>
      <div class="mvgrid"><label>ΔX <input id="mvDX" type="number" step="any" value="0"></label><label>ΔY <input id="mvDY" type="number" step="any" value="0"></label><label>ΔZ <input id="mvDZ" type="number" step="any" value="0"></label></div>
      <div class="btnrow"><button class="btn" id="mvShift">Geser sebesar Δ</button></div><p class="muted small">Esc = batal pilih vertex.</p>`;
  } else if (S.tool === 'mid') {
    const a = T.getMidA(); const ly = activeLayer();
    html += `<h3>Titik tengah (MID)</h3><table class="rep"><tr><td>Langkah</td><td><b>${a ? 'Pilih titik kedua (B)' : 'Pilih titik pertama (A)'}</b></td></tr><tr><td>Titik A</td><td>${a ? `${fC(a.p[0])}<br>${fC(a.p[1])}<br>Z ${fC(a.p[2])}` : '—'}</td></tr><tr><td>Hasil ke layer</td><td>${esc(ly.name)}${ly.locked ? ' 🔒' : ''}</td></tr><tr><td>String</td><td><b>${S.settings.digSn || 'otomatis (string titik layer)'}</b>${S.settings.digDesc ? ' • ' + esc(S.settings.digDesc) : ''}</td></tr></table>
      <p class="muted">Titik tengah = rata-rata X, Y, Z titik A dan B hasil snap. Bisa juga mengetik <b>x,y,z</b> atau <b>@dx,dy</b> (relatif dari A).</p>
      <p class="muted">Backspace / klik kanan = pilih ulang A • Esc = batal • Enter = selesai • Ctrl+Z = batalkan titik terakhir yang dibuat.</p>`;
  } else if (S.tool === 'ppoint') {
    html += `<h3>Tentukan titik</h3><p class="muted">${esc(T.getPPick()?.prompt || 'Klik titik di layar')}</p><p class="muted">Snap titik / garis / permukaan berlaku. Bisa juga ketik koordinat <b>x,y,z</b> atau <b>@dx,dy</b> di baris perintah. Esc = batal.</p>`;
  } else if (S.tool === 'vdup') {
    const opts = [['extend', 'Lanjutkan garis (LJ)', 'Klik ujung garis → garis diperpanjang. Klik titik mandiri → menjadi garis. Klik vertex tengah → cabang garis baru (string sama). Lalu klik titik-titik baru, Enter selesai.'],
      ['dup', 'Gandakan titik di tempat (DPT)', 'Vertex digandakan pada string yang sama (XY sama). Dipakai untuk tepi tegak / beda Z di posisi sama (mis. crest–toe jenjang). Klik = 2 titik bertumpuk; klik lalu seret = salinan langsung dipindah.']];
    const cur = S.settings.dupMode === 'dup' ? 'dup' : 'extend';
    html += `<h3>Lanjutkan garis / gandakan titik</h3><p class="muted small">Satu alat untuk menambah titik dari vertex yang ada. Untuk menyalin vertex menjadi titik mandiri pakai <b>Gambar titik (PO)</b> dengan snap Titik.</p><div class="optlist">${opts.map(([v, l, d]) => `<button class="optbtn ${cur === v ? 'on' : ''}" data-opt="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
      <p class="muted">Snap titik / garis / permukaan berlaku. Saat menambah titik bisa juga mengetik koordinat, <b>@dx,dy</b>, atau <b>@jarak&lt;sudut</b>. Ketik <b>C</b> untuk menutup string. Ctrl+Z untuk membatalkan.</p>`;
  } else if (S.tool === 'brk' || S.tool === 'join') {
    const isB = S.tool === 'brk';
    const opts = isB ? [['point', 'Di titik', 'Pecah string di vertex / posisi yang diklik (kedua bagian memakai titik itu)'], ['edge', 'Antar 2 vertex', 'Putus garis di antara 2 vertex yang diklik; bagian 1 titik jadi titik mandiri (garis 2 vertex → 2 titik mandiri)'], ['del', 'Hapus segmen', 'Hapus segmen yang diklik; ujung yang tersisa sendiri ikut terhapus (dulu alat DS)'], ['segment', 'Segmen → titik', 'Segmen yang diklik dipecah menjadi titik-titik mandiri'], ['string', 'String → titik', 'Semua segmen bernomor string sama dipecah menjadi titik-titik mandiri']]
      : [['same', 'String sama', 'Hanya menggabungkan ujung / titik dengan nomor string yang sama (seperti join segmen Surpac)'], ['any', 'Antar string', 'Boleh menggabungkan string berbeda; hasil memakai nomor string yang diklik pertama']];
    const cur = isB ? (S.settings.brkMode || 'point') : (S.settings.joinMode || 'same');
    html += `<h3>${isB ? 'Break' : 'Join'} — opsi</h3><div class="optlist">${opts.map(([v, l, d]) => `<button class="optbtn ${cur === v ? 'on' : ''}" data-opt="${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
      <p class="muted">${isB ? 'Klik garis sesuai opsi. Ctrl+Z untuk membatalkan.' : 'Klik ujung garis terbuka atau titik mandiri, lalu klik berikutnya. Bila beberapa ujung bertumpuk, string yang sama diutamakan; bila masih ragu muncul pilihan. Join berlanjut berantai dari ujung hasil — Esc untuk selesai. Klik kedua ujung garis yang sama = menutup string.'}</p>${isB ? '' : '<div class="btnrow"><button class="btn" data-a="join-sel" title="Pilih 2+ objek dulu (alat Pilih), lalu klik ini atau tekan J">Gabungkan objek terpilih</button></div>'}`;
  } else if (S.tool === 'trim' || S.tool === 'extend') {
    const o = T.trimOpt(), isT = S.tool === 'trim';
    const zo = [['follow', 'Ikut kemiringan garis', isT ? 'Z titik potong diinterpolasi pada segmen yang dipotong (garis tetap lurus di 3D)' : 'Grade segmen ujung diteruskan; titik ujung dipindah (tanpa vertex baru), seperti AutoCAD'],
      ['keep', 'Tetap (tidak ikut kemiringan)', isT ? 'Z titik potong = Z vertex terdekat yang dipertahankan' : 'Vertex baru dengan Z sama seperti titik ujung (perpanjangan datar)'],
      ['edge', 'Dari garis batas', isT ? 'Z titik potong = Z garis batas di titik itu (menempel ke batas di 3D)' : 'Vertex baru dengan Z garis batas di titik perpanjangan']];
    const eo = [['all', 'Semua garis tampil', 'Setiap garis yang tampil bisa menjadi batas (mode Quick AutoCAD)'], ['sel', 'Objek terpilih saja', 'Pilih garis batas dulu (alat Pilih), lalu jalankan ' + (isT ? 'TR' : 'EX') + ' — hanya objek terpilih yang menjadi batas']];
    const nSel = sel.length;
    html += `<h3>${isT ? 'Trim (TR)' : 'Extend (EX)'}</h3><p class="muted small">${isT ? 'Klik bagian garis yang ingin <b>dibuang</b>: garis dipotong pada garis batas terdekat di kiri &amp; kanan titik klik (ujung garis dibuang bila hanya ada satu batas). Polygon tertutup perlu ≥ 2 titik potong dan menjadi garis terbuka.' : 'Klik garis <b>dekat ujung</b> yang ingin diperpanjang: ujung itu diperpanjang searah segmen terakhir sampai garis batas terdekat.'} Pratinjau tampil saat kursor di atas garis (merah = dibuang, hijau = perpanjangan).</p>
      <h4>Elevasi (Z) titik ${isT ? 'potong' : 'perpanjangan'}</h4><div class="optlist">${zo.map(([v, l, d]) => `<button class="optbtn ${o.z === v ? 'on' : ''}" data-trim="trimz-${v}"><b>${l}</b><small>${d}</small></button>`).join('')}</div>
      <h4>Garis batas</h4><div class="optlist">${eo.map(([v, l, d]) => `<button class="optbtn ${o.edges === v ? 'on' : ''}" data-trim="trime-${v}"><b>${l}</b><small>${d}${v === 'sel' ? ` — sekarang <b>${nSel}</b> objek terpilih` : ''}</small></button>`).join('')}</div>
      <div class="btnrow"><button class="btn ${isT ? 'primary' : ''}" data-a="tool-trim">Trim (TR)</button><button class="btn ${isT ? '' : 'primary'}" data-a="tool-extend">Extend (EX)</button></div>
      <p class="muted">Seret <b>garis pagar</b> melintasi beberapa garis = ${isT ? 'trim' : 'extend'} semuanya sekaligus • <b>Shift</b>+klik = ${isT ? 'extend' : 'trim'} • ketik <b>Z</b> = ganti aturan Z, <b>B</b> = ganti sumber batas • Ctrl+Z = undo • Esc / klik kanan = selesai. Perpotongan dihitung di bidang XY (plan).</p>`;
  } else if (S.tool === 'triadd') {
    const pk = TE.picks();
    html += `<h3>Tambah segitiga (TA)</h3><p class="muted">Arah segitiga baru otomatis mengikuti segitiga tetangga.</p>
      <table class="rep"><tr><td>Titik terpilih</td><td><b>${pk.length} / 3</b>${pk.length ? ` — ${esc(pk[0].dtm.name)}` : ''}</td></tr></table>
      <div class="btnrow"><button class="btn" data-a="solid-check">Periksa solid…</button><button class="btn" data-a="solid-repair">Perbaiki otomatis…</button></div><p class="muted small">Esc / klik kanan = selesai • Ctrl+Z = batal per segitiga.</p>`;
  } else if (S.tool === 'triflip') {
    html += `<h3>Balik arah segitiga (TF)</h3><p class="muted">Klik segitiga solid / DTM untuk membalik arah normalnya (sisi luar ↔ dalam). Untuk membetulkan semua sekaligus pakai <b>Perbaiki solid</b>.</p><div class="btnrow"><button class="btn" data-a="solid-repair">Perbaiki otomatis…</button></div>`;
  } else if (S.tool === 'tridel') {
    html += `<h3>Hapus segitiga DTM</h3><p class="muted">Klik segitiga untuk menghapus satu, atau seret kotak untuk menghapus semua segitiga yang titik beratnya di dalam kotak. Ctrl+Z untuk membatalkan.</p><div class="btnrow"><button class="btn" data-a="dtm-longtri">Hapus segitiga panjang / tipis…</button></div>`;
  } else if (['line', 'point', 'poly', 'clip'].includes(S.tool) && digInfo) {
    const cn = T.getCont();
    const cTitle = cn ? { end: `Tambah titik di ujung akhir string ${cn.item.sn}`, start: `Tambah titik di ujung awal string ${cn.item.sn}`, point: `Titik mandiri → garis string ${cn.item.sn}`, branch: `Cabang baru string ${cn.item.sn}` }[cn.kind] : null;
    html += `<h3>${cTitle || (S.tool === 'clip' ? 'Batas klip' : 'Menggambar')}</h3><table class="rep"><tr><td>Layer</td><td>${esc(cn ? cn.layer.name : activeLayer().name)}</td></tr>${cn || S.tool === 'clip' ? '' : `<tr><td>String</td><td><b>${S.settings.digSn || 'otomatis'}</b>${S.settings.digDesc ? ' • ' + esc(S.settings.digDesc) : ''}</td></tr>`}<tr><td>${cn ? 'Titik baru' : 'Jumlah titik'}</td><td>${cn ? digInfo.n - 1 : digInfo.n}</td></tr>
      <tr><td>Panjang</td><td>${fD(digInfo.len)} m</td></tr><tr><td>Titik terakhir</td><td>${fC(digInfo.last[0])}<br>${fC(digInfo.last[1])}<br>Z ${fC(digInfo.last[2])}</td></tr></table>
      <div class="btnrow"><button class="btn primary" id="digDone">Selesai</button>${S.tool === 'line' ? '<button class="btn" id="digClose">Tutup (C)</button>' : ''}<button class="btn" id="digUndo">Hapus titik</button><button class="btn" data-a="typecoord">Ketik koordinat (F2)</button></div>
      ${S.tool !== 'clip' && !cn ? `<div class="digopts"><button class="btn ${T.followActive() ? 'primary' : ''}" id="digFollow" title="Ikuti garis yang ada (F): klik titik awal & akhir pada garis — vertex di antaranya disalin otomatis">${T.followActive() ? 'Ikuti garis: AKTIF (Enter = selesai)' : 'Ikuti garis (F)'}</button>
      <label class="chk"><input type="checkbox" id="digChoose" ${S.settings.digChoose !== false ? 'checked' : ''}> Pilih objek bila titik bertumpuk</label>${S.tool === 'line' ? `<label class="chk"><input type="checkbox" id="digJoinChk" ${S.settings.digJoin ? 'checked' : ''}> Sambung ke ujung string yang di-snap</label>` : ''}</div>` : ''}`;
  } else if (['line', 'point', 'poly'].includes(S.tool)) {
    const nm = { line: 'Gambar garis', point: 'Gambar titik', poly: 'Gambar polygon' }[S.tool];
    html += `<h3>${nm}</h3><div class="form"><label class="frow"><span>Nomor string (kosong = otomatis)</span><input type="number" min="1" max="32000" id="rpSn" value="${S.settings.digSn || ''}" placeholder="otomatis"></label><label class="frow"><span>Deskripsi titik</span><input id="rpDesc" value="${esc(S.settings.digDesc || '')}" placeholder="mis. TOE, CREST, SPOT"></label></div>
      <p class="muted">Klik di layar untuk menambah titik (snap aktif), atau <b>F2</b> untuk mengetik koordinat / jarak & azimuth. <b>Enter</b> / klik kanan = selesai, <b>Backspace</b> = mundur 1 titik${S.tool === 'line' ? ', ketik <b>C</b> = tutup' : ''}.</p>
      <div class="btnrow"><button class="btn" data-a="typecoord">Ketik koordinat (F2)</button>${S.tool !== 'point' ? '<button class="btn" data-a="dup-extend">Lanjutkan garis yang ada (Alt+C)</button>' : ''}</div>
      <div class="digopts"><button class="btn ${T.followActive() ? 'primary' : ''}" id="digFollow" title="Ikuti garis yang ada (F): klik titik awal & akhir pada garis — vertex di antaranya disalin otomatis">${T.followActive() ? 'Ikuti garis: AKTIF (Enter = selesai)' : 'Ikuti garis (F)'}</button>
      <label class="chk"><input type="checkbox" id="digChoose" ${S.settings.digChoose !== false ? 'checked' : ''}> Pilih objek bila titik bertumpuk</label>${S.tool === 'line' ? `<label class="chk"><input type="checkbox" id="digJoinChk" ${S.settings.digJoin ? 'checked' : ''}> Sambung ke ujung string yang di-snap</label>` : ''}</div>`;
  } else if (sel.length === 1) {
    const s = sel[0];
    const rows = A.stringStatsRows(s.layer, s.item);
    html += `<h3>String terpilih</h3><table class="rep">${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>
      <div class="btnrow wrap">
        <button class="btn" data-a="renum">No. string</button><button class="btn" data-a="selsn">Pilih se-nomor</button><button class="btn" data-a="moveto">Pindah layer</button><button class="btn" data-a="copy">Salin</button>
        ${s.item.type === 'line' ? `<button class="btn" data-a="close">${s.item.closed ? 'Buka' : 'Tutup'}</button><button class="btn" data-a="reverse">Balik arah</button><button class="btn" data-a="offset">Offset</button>` : ''}
        <button class="btn" data-a="type">Jadikan ${s.item.type === 'line' ? 'titik' : 'garis'}</button>
        <button class="btn" data-a="setz">Set Z</button>${s.item.type === 'line' && s.item.closed ? '<button class="btn" data-a="clip-sel">Klip dgn batas ini</button>' : ''}<button class="btn danger" data-a="del">Hapus</button>
      </div>
      ${styleBox(sel)}
      <h4>Titik (${s.item.pts.length}) <small class="muted">— klik = edit 1 titik • Ctrl/Shift+klik = pilih banyak titik</small></h4>
      ${(() => { const vs = vtxSelFor(s.item); return `<div class="btnrow wrap"><button class="btn${vs.size ? ' primary' : ''}" id="vtxEditSel" ${vs.size ? '' : 'disabled'}>Edit ${vs.size || ''} titik terpilih</button><button class="btn" id="vtxEditAll">Edit semua ${s.item.pts.length} titik</button>${vs.size ? '<button class="btn" id="vtxSelClr">Batal pilih titik</button>' : ''}</div>`; })()}
      <div class="vtable"><table class="rep small"><tr><th>#</th><th>X</th><th>Y</th><th>Z</th><th>Desk.</th></tr>
      ${s.item.pts.slice(0, 500).map((p, i) => `<tr data-i="${i}" class="${vtxSelFor(s.item).has(i) ? 'vsel' : ''}"><td>${i + 1}</td><td>${fCraw(+p[0])}</td><td>${fCraw(+p[1])}</td><td>${fCraw(+p[2])}</td><td>${esc(p[3] || '')}</td></tr>`).join('')}
      </table>${s.item.pts.length > 500 ? '<p class="muted">Menampilkan 500 titik pertama</p>' : ''}</div>`;
  } else if (sel.length > 1) {
    const nPts = sel.reduce((a, x) => a + x.item.pts.length, 0);
    const sns = [...new Set(sel.map(x => x.item.sn))].sort((a, b) => a - b);
    html += `<h3>${sns.length === 1 ? `String ${sns[0]} terpilih <small class="muted">(${sel.length} segmen${sel.some(x => x.item.type === 'points') ? ' / kelompok titik' : ''})</small>` : `${sel.length} segmen terpilih <small class="muted">(${sns.length} nomor string)</small>`}</h3><table class="rep"><tr><td>Jumlah titik</td><td>${nPts.toLocaleString(NUM, PLAIN)}</td></tr><tr><td>Nomor string</td><td>${sns.slice(0, 20).join(', ')}${sns.length > 20 ? '…' : ''}</td></tr>
      <tr><td>Layer</td><td>${esc([...new Set(sel.map(x => x.layer.name))].join(', '))}</td></tr></table>
      <div class="btnrow wrap"><button class="btn" data-a="copy">Salin</button><button class="btn" data-a="copyto">Salin ke layer</button><button class="btn" data-a="moveto">Pindah layer</button>
      <button class="btn" data-a="movexyz">Geser XYZ</button><button class="btn" data-a="renum">No. string</button><button class="btn" data-a="setz">Set Z</button><button class="btn primary" data-a="ptedit" title="Ubah X / Y / Z / deskripsi semua titik objek terpilih sekaligus">Edit titik (${nPts})</button><button class="btn" data-a="ptexpr" title="Ubah X / Y / Z / deskripsi dengan ekspresi, mis. z + 1.5 atau &quot;TOE_&quot; + pad(i,3) (EXPR)">Ekspresi…</button><button class="btn" data-a="topts">Jadikan titik…</button><button class="btn" data-a="reverse">Balik arah</button>
      <button class="btn" data-a="clip-sel">Klip dgn batas tertutup ini</button><button class="btn danger" data-a="del">Hapus</button></div>
      ${styleBox(sel)}`;
  } else {
    html += `<h3>Properti</h3><p class="muted">Klik string (alat Pilih) untuk melihat panjang, luas, elevasi, style dan daftar titiknya. Seret area kosong untuk memilih banyak string.</p>`;
  }
  if (S.dtmErrors && S.dtmErrors.length) {
    const ne = S.dtmErrors.filter(e => !e.warn).length, nw = S.dtmErrors.length - ne;
    html += `<h3 class="errh">⚠ Breakline: ${ne} error, ${nw} peringatan</h3><div class="vtable" style="max-height:220px"><table class="rep small">` +
      S.dtmErrors.slice(0, 200).map(e => `<tr data-err="${e.n}" class="${e.warn ? 'warnrow' : 'errrow'}"><td>${e.n}</td><td>${esc(e.msg)}</td></tr>`).join('') + `</table></div>
      <div class="btnrow"><button class="btn" data-a="dtm-errors">Daftar lengkap</button><button class="btn" data-a="dtm-errclear">Hapus tanda</button></div>`;
  }
  if (S.clip.length) html += `<p class="muted">📋 Clipboard: ${S.clip.length} string (Ctrl+V)</p>`;
  if (S.report.length) {
    html += `<h3>Laporan terakhir</h3>` + S.report.slice(0, 3).map(r => `<details ${r === S.report[0] ? 'open' : ''}><summary>${esc(r.title)} <small>${esc(r.time)}</small></summary>
      <table class="rep">${r.rows.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table></details>`).join('');
  }
  R.innerHTML = html;
  $$('[data-a]', R).forEach(b => b.onclick = () => run(b.dataset.a));
  $$('[data-opt]', R).forEach(b => b.onclick = () => setToolOpt(S.tool, b.dataset.opt));
  $$('[data-trim]', R).forEach(b => b.onclick = () => run(b.dataset.trim));
  $$('[data-mv]', R).forEach(b => b.onclick = () => { const [k, v] = b.dataset.mv.split(':'); T.setMvOpt(k, v); renderRight(); });
  { const tp = $('[data-mvtopo]', R); if (tp) tp.onchange = () => { T.setMvOpt('topo', tp.checked); renderRight(); }; }
  if ($('#mvApply', R)) {
    const num = (id) => parseFloat(String($(id, R).value).replace(',', '.'));
    $('#mvApply', R).onclick = () => { const q = [num('#mvX'), num('#mvY'), num('#mvZ')]; if (q.every(Number.isFinite)) T.mvApplyTo(q, true, true); else toast('Isi X, Y, Z dengan angka', 'warn'); };
    $('#mvShift', R).onclick = () => { const pk = T.getMvPick(); if (!pk) return; const P = pk.item.pts[pk.idx]; const d = [num('#mvDX') || 0, num('#mvDY') || 0, num('#mvDZ') || 0]; T.mvApplyTo([P[0] + d[0], P[1] + d[1], (+P[2] || 0) + d[2]], true, true); };
  }
  if ($('#rpSn', R)) { $('#rpSn', R).onchange = (e) => { const v = parseInt(e.target.value, 10); S.settings.digSn = v > 0 ? Math.min(32000, v) : null; emit('dig-opts'); }; $('#rpDesc', R).onchange = (e) => { S.settings.digDesc = e.target.value.trim(); emit('dig-opts'); }; }
  $$('tr[data-err]', R).forEach(tr => tr.onclick = () => emit('zoom-error', +tr.dataset.err));
  $$('tr[data-i]', R).forEach(tr => tr.onclick = (e) => {
    const s = selected(); if (!s) return; const i = +tr.dataset.i; const vs = vtxSelFor(s.item);
    if (e.ctrlKey || e.metaKey) { vs.has(i) ? vs.delete(i) : vs.add(i); vtxSel.last = i; renderRight(); V.render(); return; }
    if (e.shiftKey) { const a = vtxSel.last ?? i; for (let k = Math.min(a, i); k <= Math.max(a, i); k++) vs.add(k); vtxSel.last = i; renderRight(); V.render(); return; }
    if (vs.size > 1 && vs.has(i)) { A.editPointsProps([{ layer: s.layer, item: s.item, idxs: [...vs].sort((a, b) => a - b) }]); return; }
    if (s.layer.locked) { toast(`Layer "${s.layer.name}" terkunci`, 'warn'); return; }
    T.editVertex(s.item, i);
  });
  if ($('#vtxEditSel', R)) $('#vtxEditSel', R).onclick = () => { const s = selected(); if (s) A.editPointsProps([{ layer: s.layer, item: s.item, idxs: [...vtxSelFor(s.item)].sort((a, b) => a - b) }]); };
  if ($('#vtxEditAll', R)) $('#vtxEditAll', R).onclick = () => { const s = selected(); if (s) A.editPointsProps([{ layer: s.layer, item: s.item }]); };
  if ($('#vtxSelClr', R)) $('#vtxSelClr', R).onclick = () => { vtxSel.set.clear(); renderRight(); V.render(); };
  $$('[data-scope]', R).forEach(b => b.onclick = () => {
    const ls = [...new Set(selItems().map(x => x.layer))]; if (!ls.length) return;
    checkpoint();
    if (b.dataset.scope === 'layer') { for (const L of ls) if (layerStyleSrc(L) !== 'layer') { if (Array.isArray(L.styles) && L.styles.length) { L.styleSrc = 'layer'; } else makeLayerStyles(L); } toast(ls.length > 1 ? `${ls.length} layer memakai style sendiri — edit di sini tidak mengubah style project` : `Layer "${ls[0].name}" memakai style sendiri — edit di sini tidak mengubah style project`, 'ok'); }
    else { for (const L of ls) L.styleSrc = 'project'; toast('Layer kembali ikut style project (style layer sendiri disimpan, bisa dipakai lagi)'); }
    invalidateStyles(); emit('styles');
  });
  $$('[data-q]', R).forEach(inp => inp.addEventListener('change', () => {
    const q = inp.dataset.q;
    const v = inp.type === 'checkbox' ? inp.checked : (q === 'width' || q === 'msize') ? +inp.value : inp.value;
    A.quickStyle({ [q]: v });
    cmdLog(`Style string diubah: ${q} = ${v}`);
  }));
  if ($('#pickOk', R)) { $('#pickOk').onclick = () => T.finishPick(true); $('#pickCancel').onclick = () => T.finishPick(false); }
  if ($('#digFollow', R)) $('#digFollow', R).onclick = () => { T.toggleFollow(); renderRight(); };
  if ($('#digChoose', R)) $('#digChoose', R).onchange = (e) => { S.settings.digChoose = e.target.checked; };
  if ($('#digJoinChk', R)) $('#digJoinChk', R).onchange = (e) => { S.settings.digJoin = e.target.checked; };
  if ($('#digDone', R)) { $('#digDone').onclick = () => T.finishDigitize(true); if ($('#digClose')) $('#digClose').onclick = () => T.finishDigitize(true, true); $('#digUndo').onclick = () => T.undoLastPoint(); }
}

let sectionData = null;
let secVW = null;
function renderSection() {
  const p = $('#sectionPanel');
  if (!S.section) { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  const cs = getComputedStyle(document.documentElement);
  secVW = drawSection($('#secCanvas'), sectionData, { bg: cs.getPropertyValue('--canvas-bg').trim(), grid: cs.getPropertyValue('--grid').trim(), gridText: cs.getPropertyValue('--grid-text').trim(), text: (cs.getPropertyValue('--map-text') || cs.getPropertyValue('--text')).trim() });
  $('#secInfo').innerHTML = secInfoText(sectionData);
  $('#secTitle').textContent = 'Penampang ' + (S.section.name || 'A–B');
  const ve = $('#secVe'), hs = $('#secHs');
  if (document.activeElement !== ve) ve.value = secVW ? +secVW.ve.toFixed(secVW.ve < 10 ? 2 : 1) : (S.settings.vexag || 1);
  ve.disabled = secMode() === 'dyn'; $('#secMode').value = secMode();
  if (secVW && document.activeElement !== hs) hs.value = Math.round(secVW.scaleH);
  document.querySelectorAll('#sectionPanel [data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === SECV.tool));
}
// posisi baca penampang ditandai di peta
function secCursorWorld() { if (!S.section || !sectionData || SECV.tool !== 'read' || SECV.cur == null || SECV.cur < 0 || SECV.cur > sectionData.L) return null; return sectionData.at(SECV.cur); }
function refreshSection() { sectionData = S.section ? computeSection() : null; renderSection(); }

function updateTitle() {
  $('#projName').textContent = S.project.name + (S.dirty ? ' •' : '');
  document.title = `MineGeo — ${S.project.name}${S.dirty ? ' *' : ''}`;
  const nd = dirtyLayers().length;
  $('#stCount').innerHTML = `${nd ? `<b class="unsaved">● ${nd} layer belum disimpan</b> • ` : ''}${S.project.layers.length} layer • ${msIds('dtm').length} DTM${hasSolids() ? ` • ${msIds('solid').length} solid` : ''} • warna: ${S.settings.colorMode === 'style' ? 'style' : 'layer'}`;
}

let autoTimer = null;
on('changed', () => { clearTimeout(autoTimer); autoTimer = setTimeout(() => A.autoUpdateDTMs(), 450); });
on('layers-saved', () => { renderLeft(); updateTitle(); });
on('pick', () => renderRight());
on('changed', () => { dropAutoLayers(); T.cancelStackPick(); S.dirty = true; T.invalidateProj(); V.needsRebuild = true; V.render(); renderLeft(); renderRight(); updateTitle(); if (S.section) refreshSection(); });
on('visual', () => { T.invalidateProj(); V.needsRebuild = true; V.render(); renderLeft(); updateTitle(); if (S.section) refreshSection(); });
on('styles', () => { S.dirty = true; invalidateStyles(); V.needsStrings = true; V.render(); renderRight(); renderLeft(); updateTitle(); });
// proyek kosong langsung siap menggambar: satu layer kosong otomatis (hilang sendiri bila data diimpor ke layer lain)
function ensureStartLayer() {
  if (S.project.layers.length || S.project.dtms.length) return;
  const l = addLayer('Layer 1'); l.auto = true; S.activeLayerId = l.id;
}
function dropAutoLayers() {
  const L = S.project.layers;
  for (const l of L.slice()) {
    if (!l.auto) continue;
    if (l.items.length) { delete l.auto; continue; }
    if (L.length > 1) { L.splice(L.indexOf(l), 1); if (S.activeLayerId === l.id) S.activeLayerId = (L.find(x => !x.contour) || L[0]).id; }
  }
}
on('imported', () => { dropAutoLayers(); T.invalidateProj(); S.dirty = true; V.ensureOrigin(); V.rebaseOrigin(); V.needsRebuild = true; renderLeft(); renderRight(); updateTitle(); V.fit(); });
on('project', () => { lyQ = ''; lyLastAct = S.activeLayerId; ensureStartLayer(); T.invalidateProj(); A.reloadImages(); invalidateStyles(); V.resetOrigin(); V.needsRebuild = true; renderLeft(); renderRight(); updateTitle(); V.setView('plan'); V.fit(); refreshSection(); $('#zVal').value = S.settings.defaultZ; syncLabelBtns(); syncSnapBtns(); });
on('selection', () => { renderRight(); V.render(); syncLabelBtns(); });
// ---------- sinkron ke jendela Foto Udara ----------
let ovOpen = false, ovTimer = null, ovSendState = false;
function overlayPayload() {
  const layers = S.project.layers.map(ly => ({ id: ly.id, name: ly.name, color: ly.color, visible: !!ly.visible,
    items: ly.visible ? ly.items.filter(it => !it.hidden).map(it => { const st = effStyle(ly, it); return { id: it.id, t: it.type === 'points' || it.pts.length === 1 ? 'points' : 'line', sn: it.sn, c: st.color, dash: st.line === 'dash' || st.line === 'dashed' || st.line === 'dot', closed: !!it.closed, pts: it.pts.map(p => [+p[0], +p[1], +p[2] || 0]) }; }) : [] }));
  const dtms = S.project.dtms.map(d => ({ id: d.id, name: d.name, visible: !!d.visible, pts: d.pts.map(p => [+p[0], +p[1], +p[2] || 0]), tris: Array.from(d.tris) }));
  return { layers, dtms, sel: S.sel.map(r => r.itemId), crs: S.project.crs || null, ext: extent(true), state: ovSendState ? (S.project.oblique || null) : undefined };
}
function syncOverlay(now) {
  if (!ovOpen || !api) return;
  clearTimeout(ovTimer);
  ovTimer = setTimeout(() => { api.overlay.send(overlayPayload()); ovSendState = false; }, now ? 0 : 250);
}
for (const ev of ['changed', 'visual', 'selection', 'imported', 'images']) on(ev, () => syncOverlay());
on('project', () => { ovSendState = true; syncOverlay(true); });
if (api && api.overlay) {
  api.overlay.onReady(() => { ovOpen = true; ovSendState = true; syncOverlay(true); });
  api.overlay.onClosed(() => { ovOpen = false; });
  api.overlay.onState((s) => { const j = JSON.stringify(s), old = JSON.stringify(S.project.oblique || null); if (j !== old) { S.project.oblique = s; if (old !== 'null' || s.photoPath) { S.dirty = true; updateTitle(); } } });
  api.overlay.onRequestPoint(async () => {
    toast('Klik titik untuk titik kontrol foto udara (snap aktif, Esc = batal)', 'info');
    const p = await T.pickPoint('Titik kontrol foto udara: klik titik (snap aktif)');
    api.overlay.sendPoint(p);
  });
}
on('clipboard', renderRight);
on('title', updateTitle);
on('report', renderRight);
on('settings', () => { V.needsRebuild = true; V.render(); refreshSection(); $('#zVal').value = S.settings.defaultZ; });
on('section', () => { setTool('select'); refreshSection(); V.render(); toast('Penampang dibuat. Klik "Lihat di jendela" untuk melihat tegak lurus garis A–B.', 'ok'); });
on('lock-reverted', (names) => toast(`Layer terkunci tidak diubah: ${names.join(', ')} — buka kunci dulu bila ingin mengedit`, 'warn'));
on('mid', () => { setPrompt(); renderRight(); if (S.tool === 'mid') $('#hint').textContent = T.getMidA() ? 'Titik tengah: pilih titik kedua (B) • Backspace = ulang A • Esc = batal' : 'Titik tengah: pilih titik pertama (A)'; });
on('dig', (d) => { digInfo = d; if (T.SH.isShapeTool(S.tool)) setPrompt(); else renderRight(); });
on('shape-exit', () => setTool('select'));
on('mvpick', () => renderRight());
on('shape-preview', () => V.render());
on('measure', () => renderRight());
on('identify', () => renderRight());
on('triedit', () => renderRight());
on('dtm-errors', () => { V.hlError = null; V.render(); renderRight(); });
on('zoom-error', (n) => {
  const e = (S.dtmErrors || []).find(x => x.n === n); if (!e) return;
  const r = 15; V.fit([e.x - r, e.y - r, e.x + r, e.y + r, (e.z ?? 0) - 1, (e.z ?? 0) + 1]); V.hlError = n; V.render();
});
on('clip-request', (poly) => A.clipDialog(poly));
on('tri-delete', ({ dtm, tris }) => A.deleteTriangles(dtm, tris));
on('dtm-changed', () => { renderLeft(); updateTitle(); });
let imgCount = 0;
on('images', () => {
  // proyek tanpa data: arahkan tampilan ke citra yang baru dimuat
  if (S.images.length > imgCount && !extent(false)) { V.ensureOrigin(); V.fit(V.imagesExtent()); }
  imgCount = S.images.length;
  V.ensureOrigin(); V.rebaseOrigin(); V.needsRebuild = true; V.render(); renderImages(); updateTitle(); clearTimeout(imgDetT); imgDetT = setTimeout(() => V.onSettled && V.onSettled(), 400); });
let imgDetT = 0;
on('renumber-request', (hit) => A.renumberDialog(hit));
on('cursor', (c) => {
  $('#stX').textContent = 'X ' + fCraw(c.x);
  $('#stY').textContent = 'Y ' + fCraw(c.y);
  $('#stZ').textContent = 'Z ' + (c.z == null ? '—' : fCraw(+c.z));
  const sb = $('#stSnap'); sb.textContent = c.snap ? ({ point: 'SNAP TITIK', int: 'SNAP POTONG', line: 'SNAP GARIS', surface: 'SNAP PERMUKAAN' }[c.snap] || '') : '';
  sb.style.visibility = c.snap && c.snap !== 'plane' ? 'visible' : 'hidden';
  // readout dinamis dari titik terakhir (seperti input dinamis CAD / software survey)
  const last = T.lastPoint(); const dyn = $('#stDyn');
  if (last && c.z != null) {
    const q = [c.x, c.y, +c.z]; const d = dist2(last, q), dz = q[2] - (+last[2] || 0);
    dyn.textContent = `Δ ${fD(d)} m  Az ${fAz(azimuth(last, q))}  ΔZ ${fD(dz)}  ${d > 1e-9 ? fmt(dz / d * 100, 2) + '% / ' + fmt(Math.atan2(dz, d) * 180 / Math.PI, 2) + '°' : ''}`;
  } else if (last) {
    const q = [c.x, c.y]; dyn.textContent = `Δ ${fD(dist2(last, q))} m  Az ${fAz(azimuth(last, q))}`;
  } else dyn.textContent = '';
});

// ================= COMMAND LINE (ala AutoCAD) =================
const CMDS = [
  [['TB', 'TOOLBAR', 'TBCFG'], 'tbcfg', 'Atur toolbar — tampil / sembunyi kelompok'], [['CUI', 'CUSTOMIZE', 'ATUR'], 'uicustom', 'Atur tampilan — toolbar & panel (seret & lepas)'], [['WS', 'WORKSPACE', 'RUANGKERJA'], 'workspace', 'Ruang kerja: simpan / pakai tata letak'], [['WS1'], 'ws-survey', 'Ruang kerja: Survey'], [['WS2'], 'ws-dtm', 'Ruang kerja: DTM & Volume'], [['WS3'], 'ws-desain', 'Ruang kerja: Desain'], [['WS4'], 'ws-ug', 'Ruang kerja: Underground'], [['WS5'], 'ws-foto', 'Ruang kerja: Foto & GIS'], [['WS6'], 'ws-cetak', 'Ruang kerja: Cetak'], [['WS0'], 'ws-bawaan', 'Ruang kerja: Bawaan (semua alat)'], [['TBLOCK', 'LOCKUI'], 'tb-lock', 'Kunci / buka kunci tata letak toolbar & panel'], [['TBALL'], 'tb-all', 'Toolbar: tampilkan semua perintah'], [['TBRESET', 'TBDEF'], 'tb-reset', 'Toolbar: kembalikan bawaan'],
  // [alias..., aksi, deskripsi]
  [['L', 'LINE', 'PL', 'PLINE', 'GARIS'], 'tool-line', 'Gambar garis / polyline'],
  [['POL', 'POLYGON', 'PG'], 'tool-poly', 'Gambar polygon (tertutup)'],
  [['PO', 'POINT', 'TITIK', 'SPOT'], 'tool-point', 'Gambar titik'],
  [['E', 'ERASE', 'DEL', 'DELETE', 'HAPUS'], 'erase', 'Hapus string terpilih'],
  [['M', 'MOVE', 'PINDAH'], 'move2', 'Pindah objek terpilih dengan 2 titik (dari → ke)'],
  [['MXYZ', 'GESER', 'DXYZ'], 'movexyz', 'Geser objek terpilih ΔX ΔY ΔZ'],
  [['C2', 'COPY2', 'SALIN2'], 'copy2', 'Salin objek terpilih dengan 2 titik'],
  [['RO', 'ROTATE', 'PUTAR'], 'rotate', 'Putar objek terpilih (sudut + titik pusat)'],
  [['ROR', 'ROTREF', 'PUTARREF'], 'rotref', 'Putar dengan referensi: titik pusat, titik referensi kedua, lalu titik tujuan'],
  [['SC', 'SCALE', 'SKALA'], 'scale', 'Skala objek terpilih'],
  [['MI', 'MIRROR', 'CERMIN'], 'mirror', 'Cermin objek terpilih terhadap garis 2 titik'],
  [['LL', 'LINELEN', 'GARISUKUR'], 'tool-ll', 'Garis panjang, azimuth & grade — interaktif (ikuti kursor, kunci panjang / azimuth, ketik 50>135)'],
  [['REC', 'RECTANG', 'RECTANGLE', 'KOTAK'], 'tool-rect', 'Persegi panjang (2 sudut / tengah, ukuran, rotasi, fillet)'],
  [['CIRCLE', 'CI', 'LINGKARAN'], 'tool-circle', 'Lingkaran (pusat-R / diameter / 2P / 3P)'],
  [['ARC', 'BUSUR'], 'tool-arc', 'Busur (3 titik / pusat-awal-akhir)'],
  [['NGON', 'SEGI', 'POLYN'], 'tool-ngon', 'Poligon beraturan n sisi (inscribed / circumscribed / dari sisi)'],
  [['EL', 'ELLIPSE', 'ELIPS'], 'tool-ellipse', 'Elips'],
  [['SM1', 'SELSEG', 'SELOBJ'], 'selm-segment', 'Mode pilih per objek (segmen)'],
  [['SM2', 'SELSTR'], 'selm-string', 'Mode pilih per string'],
  [['CO', 'CP', 'COPY'], 'copypaste', 'Salin string terpilih (tempel khusus)'],
  [['O', 'OFFSET', 'EXPAND', 'EXSTR', 'OE'], 'offset', 'Offset / Expand string: jenjang, berm, jarak, ke elevasi, ke DTM — kemiringan terkunci & preset'],
  [['OFD', 'OFFSETD'], 'offset-dialog', 'Offset (dialog lama: jarak + ΔZ / grade / sudut, berulang)'],
  [['BR', 'BREAK'], 'tool-brk', 'Break (opsi terakhir yang dipakai)'],
  [['BRP', 'BREAKPT'], 'brk-point', 'Break di titik / vertex'],
  [['BRE', 'BR2', 'BREAKEDGE'], 'brk-edge', 'Break antar 2 vertex (bagian 1 titik → titik mandiri)'],
  [['BRSEG', 'BRG'], 'brk-segment', 'Break segmen → titik mandiri'],
  [['BRSTR', 'BRS'], 'brk-string', 'Break string → titik mandiri'],
  [['JSEL', 'JOINSEL', 'GABUNG'], 'join-sel', 'Gabungkan objek terpilih (ujung terdekat)'],
  [['J', 'JOIN'], 'tool-join', 'Join ujung garis / titik mandiri (opsi terakhir)'],
  [['TR', 'TRIM', 'POTONG'], 'tool-trim', 'Trim ala AutoCAD: klik bagian garis yang dibuang (dipotong di garis batas), seret = pagar, Shift = extend'],
  [['EX', 'EXTEND', 'EXT', 'PERPANJANG'], 'tool-extend', 'Extend ala AutoCAD: perpanjang ujung garis sampai garis batas, seret = pagar, Shift = trim'],
  [['TRZ', 'TRIMZ'], 'trimz-follow', 'Trim / extend: Z ikut kemiringan garis'], [['TRZK', 'TRIMZK'], 'trimz-keep', 'Trim / extend: Z tetap'], [['TRZE', 'TRIMZE'], 'trimz-edge', 'Trim / extend: Z dari garis batas'],
  [['LJ', 'LANJUT', 'DUP', 'DUPV', 'VDUP'], 'dup-extend', 'Lanjutkan garis dari ujung / titik mandiri / cabang (satu alat dengan Gandakan titik)'],
  [['MID', 'MIDPT', 'MIDPOINT', 'TENGAH'], 'tool-mid', 'Titik tengah di antara 2 titik (X, Y, Z rata-rata)'],
  [['DPT', 'DUP2', 'GANDA'], 'dup-dup', 'Gandakan titik di tempat — XY sama (tepi tegak); opsi alat LJ'],
  [['DSP', 'DUPPT'], 'dup-standalone', 'Salin vertex jadi titik mandiri → Gambar titik (PO) dengan snap titik'],
  [['JS', 'JOINS'], 'join-same', 'Join hanya string yang sama'],
  [['JD', 'JOINANY', 'JA'], 'join-any', 'Join antar string berbeda'],
  [['MV', 'MOVEPT', 'MOVEVERTEX'], 'tool-vmove', 'Pindah titik presisi: seret / klik tujuan / ketik koordinat, aturan Z, vertex bersambung ikut'],
  [['IV', 'INSPT', 'ADDPT', 'INSERTPOINT'], 'tool-vins', 'Sisip titik pada segmen'],
  [['DV', 'DELPT', 'DELETEPOINT'], 'tool-vdel', 'Hapus titik (vertex)'],
  [['DSG', 'DESAIN', 'DESIGN', 'PITDESIGN', 'BENCH'], 'design', 'Desain lereng berjenjang (pit / timbunan): tinggi jenjang, sudut lereng, lebar berm — jendela interaktif'],
  [['ROUTE', 'RUTE', 'AUTOROAD'], 'route', 'Rute jalan otomatis: klik titik awal, akhir (+ titik lewat) — tikungan & switchback otomatis, bisa menyambung ke jalan lama'],
  [['ROADS', 'JALANS'], 'design-road-simple', 'Jalan sederhana: lebar, grade & lereng tetap dari satu garis'],
  [['TVOL', 'PITVOL', 'DUMPVOL', 'TARGETVOL'], 'tvol', 'Desain pit / disposal dari polygon batas + DTM + volume target (kedalaman / tinggi dicari otomatis)'],
  [['GRADEJALAN', 'RGRADE'], 'road-grade', 'Laporan grade jalan: ruas grade, panjang per kelas (batas perusahaan / regulasi), PVI, tabel per interval, CSV / PDF, tampil di tata letak dengan teks proporsional'],
  [['ROAD', 'JALAN', 'DSGR'], 'design-road', 'Desain jalan: kendaraan & kecepatan rencana → R min, superelevasi, pelebaran, tanggul, parit, lereng berjenjang, volume & penampang'],
  [['FL', 'FOLLOW', 'IKUTI'], 'dig-follow', 'Digitasi ikuti garis (edge follow) — saat menggambar garis / titik / polygon'],
  [['DS', 'DELSEG', 'DELETESEGMENT'], 'brk-del', 'Hapus segmen — opsi Break "Hapus segmen"'],
  [['DSN', 'DELSN', 'HAPUSSTR'], 'del-sn', 'Hapus string berdasarkan nomor (satu / beberapa / rentang)'],
  [['SN', 'REN', 'RENUM', 'RENUMBER'], 'tool-renum', 'Ganti nomor string'],
  [['CLIP', 'XC', 'TRIMAREA'], 'tool-clip', 'Klip manual (digitize batas)'],
  [['CLIPB', 'KLIPB', 'CLIPSEL', 'CLIPBDY'], 'clip-sel', 'Klip data dengan string batas terpilih'],
  [['CL', 'CLOSE', 'TUTUP'], 'close', 'Tutup / buka string terpilih'],
  [['REV', 'REVERSE'], 'reverse', 'Balik arah string terpilih'],
  [['SETZ', 'DRAPE', 'ELEV'], 'setz', 'Set / drape elevasi string'],
  [['ID', 'LI', 'LIST', 'AA', 'AREA', 'SL', 'SLOPE', 'IDENT'], 'tool-identify', 'Identifikasi: koordinat, objek, panjang, luas, slope'],
  [['DI', 'DIST', 'MEA', 'MEASURE', 'UKUR'], 'tool-measure', 'Ukur jarak, azimuth, kemiringan'],
  [['SEC', 'SECTION', 'XS'], 'tool-section', 'Penampang A–B'],
  [['SECP', 'SECL', 'SECTIONLINE'], 'section-pick', 'Penampang dari garis / string yang dipilih di peta (bisa berbelok)'],
  [['Z', 'ZE', 'ZOOM', 'ZOOMEXTENTS', 'RESET'], 'fit', 'Zoom ke semua data'],
  [['PAN', 'PN'], 'tool-pan', 'Geser tampilan (seret kiri)'],
  [['3DO', '3DORBIT', 'ORBIT', 'ROTATE3D'], 'tool-orbit', 'Orbit 3D'],
  [['P', 'T', 'PLAN', 'TOP'], 'v-plan', 'Tampilan plan / top (dari atas)'],
  [['HIDE', 'HI', 'SEMBUNYI'], 'hide', 'Sembunyikan objek terpilih'],
  [['UNHIDE', 'UH', 'SHOWALL'], 'unhide', 'Tampilkan semua objek tersembunyi'],
  [['ISO1', 'ISOLATE', 'ISOLASI'], 'isolate', 'Tampilkan hanya objek terpilih'],
  [['BND', 'BOUNDARY', 'BDY'], 'bnd', 'Buat boundary otomatis dari titik terluar / DTM'],
  [['FRONT', 'VN'], 'v-n', 'Lihat ke Utara'], [['BACK', 'VS'], 'v-s', 'Lihat ke Selatan'],
  [['LEFT', 'VE'], 'v-e', 'Lihat ke Timur'], [['RIGHT', 'VW'], 'v-w', 'Lihat ke Barat'],
  [['ISO', 'SWISO', 'SEISO', 'NEISO', 'NWISO'], 'v-iso', 'Tampilan isometrik'],
  [['SELIN', 'PILIHDALAM', 'INPOLY'], 'selm-inpoly', 'Pilih objek di dalam polygon terpilih (tombol ⊡)'],
  [['V', 'SEL', 'SELECT', 'PILIH'], 'tool-select', 'Pilih objek (klik / kotak / lasso / polygon / di dalam polygon); seret objek terpilih = pindah cepat'],
  [['K', 'KOORD', 'TYPEPT'], 'typecoord', 'Ketik koordinat titik'],
  [['SA', 'SELECTALL', 'ALL'], 'sellayer', 'Pilih semua di layer aktif'],
  [['SSN', 'SELSN'], 'selsn', 'Pilih semua segmen bernomor sama'],
  [['SNR', 'SELSNR', 'SNRANGE'], 'selsnr', 'Pilih menurut rentang nomor string (mis. 1-5, 8, 10..20, >100)'],
  [['U', 'UNDO'], 'undo', 'Undo'], [['REDO', 'MREDO'], 'redo', 'Redo'],
  [['OS', 'OSNAP', 'SNAP'], 'osnap', 'Pengaturan snap'],
  [['DTM', 'TIN', 'SURFACE'], 'dtm-new', 'Buat DTM dengan breakline'],
  [['DTMCLIP', 'CLIPDTM', 'TRIMDTM'], 'dtm-clip', 'Potong DTM dengan polygon batas'],
  [['DTMERR', 'CHECKDTM'], 'dtm-errors', 'Daftar error breakline'],
  [['CONT', 'CONTOUR', 'KONTUR', 'CTR'], 'contour', 'Buat kontur dari DTM / layer'],
  [['CONTE', 'EDITCONT'], 'contour-edit', 'Ubah / perbarui kontur layer aktif'],
  [['CONTS', 'CTSTYLE', 'GAYAKONTUR'], 'contour-style', 'Gaya & label kontur real time (penghalusan, tebal, label mayor/minor)'],
  [['TD', 'TRIDEL', 'DELTRI'], 'tool-tridel', 'Hapus segitiga DTM / solid (klik / kotak)'],
  [['TA', 'TRIADD', 'ADDTRI'], 'tool-triadd', 'Tambah segitiga: klik 3 titik solid / DTM (lanjut: klik berurutan di sekeliling lubang)'],
  [['TF', 'TRIFLIP', 'FLIPTRI'], 'tool-triflip', 'Balik arah segitiga solid / DTM (klik)'],
  [['SOLID2', 'SOL2', 'SOLDTM', 'SOLIDB'], 'solid-2dtm', 'Solid di antara 2 permukaan / 2 situasi (atau DTM ke elevasi)'],
  [['SOLCHK', 'CEKSOLID'], 'solid-check', 'Periksa solid: tertutup rapat?, tandai sisi terbuka / bercabang di peta'],
  [['SOLFIX', 'FIXSOLID'], 'solid-repair', 'Perbaiki solid: titik kembar, arah normal, tutup lubang'],
  [['SOLMERGE', 'SOLJOIN'], 'solid-merge', 'Satukan beberapa solid sebagai satu objek (tanpa boolean)'],
  [['SOLINT', 'SOLIRIS'], 'solid-bool-int', 'Boolean: irisan solid A ∩ B'],
  [['SOLSUB', 'SOLKURANG'], 'solid-bool-sub', 'Boolean: kurangi solid A − B'],
  [['SOLUNI', 'SOLUNION'], 'solid-bool-uni', 'Boolean: gabung solid A ∪ B (tumpang dihitung sekali)'],
  [['SOLCUT', 'SOLBELAH'], 'solid-splitby', 'Belah solid dengan permukaan DTM / elevasi (atas & bawah)'],
  [['SOLSPLIT'], 'solid-split', 'Pisah solid per bagian terpisah'],
  [['UGDRIVE', 'DRIFT', 'TEROWONGAN'], 'ug-drive', 'Underground: terowongan dari centerline (kotak, tapal kuda, lingkaran, gambar sendiri)'],
  [['UGTS', 'UGPTS'], 'ug-ts', 'Underground: solid dari titik & garis total station'],
  [['UGSEC', 'UGPENAMPANG'], 'ug-sec', 'Underground: solid dari penampang (drift, raise, stope)'],
  [['UGPC', 'UGSCAN', 'SCAN'], 'ug-pc', 'Underground: solid dari point cloud scanner (LAS, LAZ, E57, PLY, PTS, PTX, XYZ)'],
  [['UGJOIN', 'UGGABUNG'], 'ug-join', 'Underground: gabung bukaan di persimpangan'],
  [['UGOB', 'OVERBREAK'], 'ug-ob', 'Underground: desain vs aktual: overbreak & underbreak'],
  [['UGADV', 'KEMAJUAN'], 'ug-adv', 'Underground: kemajuan per periode: meter maju, volume, tonase'],
  [['LANG', 'BAHASA', 'LANGUAGE'], 'lang', 'Bahasa tampilan / display language (Indonesia, English)'],
  [['OVERKILL', 'DUPDEL', 'HAPUSDUP'], 'clean-dup', 'Hapus objek duplikat / titik mandiri yang menumpuk di string'],
  [['LONGTRI', 'TRILONG'], 'dtm-longtri', 'Hapus segitiga panjang / tipis di tepi DTM'],
  [['DTMSAVE', 'SDTM', 'SAVEDTM'], 'dtm-save', 'Simpan DTM ke Surpac (.dtm + .str)'],
  [['DTMOPEN', 'ODTM', 'LOADDTM'], 'imp-dtm', 'Buka DTM Surpac (.dtm + .str)'],
  [['SOLID', 'SOL', 'BUATSOLID'], 'solid-new', 'Buat solid 3D dari polygon terpilih (ekstrusi atas/bawah: Z polygon, elevasi, selisih, DTM; atau loft antar polygon)'],
  [['UPDATE', 'PEMBARUAN', 'UPD'], 'update', 'Software Update Center: periksa, unduh (jeda/lanjut), verifikasi & pasang versi baru MineGeo'],
  [['SOLIDA', 'ANSOLID', 'SOLVOL'], 'solid-an', 'Analisa solid: volume, tonase, luas, pusat massa, volume per jenjang, validasi tertutup'],
  [['IMPORT', 'IMPOR', 'IMP'], 'import', 'Impor data — satu dialog, pilih format (STR, DTM, DXF, DWG, SHP, CSV, GPX, KML, GeoJSON, LandXML) atau otomatis dari ekstensi'],
  [['DWG', 'DWGIN', 'IMPDWG'], 'imp-dwg', 'Impor AutoCAD DWG (garis, polyline, busur, teks, blok, 3DFACE)'],
  [['DXFIN', 'IMPDXF'], 'imp-dxf', 'Impor AutoCAD DXF'],
  [['SHP', 'SHPIN', 'IMPSHP'], 'imp-shp', 'Impor Shapefile (.shp + .dbf + .prj)'],
  [['KML', 'KMLIN', 'IMPKML'], 'imp-kml', 'Impor Google Earth KML (→ UTM)'],
  [['GEOJSON', 'JSONIN'], 'imp-geojson', 'Impor GeoJSON'],
  [['LANDXML', 'XMLIN'], 'imp-landxml', 'Impor permukaan LandXML (TIN)'],
  [['EXPORT', 'EXP', 'EKSPOR'], 'exp-layer', 'Ekspor layer ke format lain (DWG, DXF, SHP, KML, GPX, GeoJSON, CSV, STR)'],
  [['DWGOUT', 'EXPDWG'], 'exp-dwg', 'Ekspor layer ke DWG AutoCAD (lewat ODA File Converter)'],
  [['KMLOUT', 'EXPKML'], 'exp-kml', 'Ekspor layer ke KML Google Earth'],
  [['DTMEXP', 'EXPDTM'], 'exp-dtm', 'Ekspor DTM ke format lain (LandXML, DWG, DXF, XYZ, SHP, KML)'],
  [['XMLOUT', 'LANDXMLOUT'], 'exp-landxml', 'Ekspor DTM ke LandXML'],
  [['CONVERT', 'KONVERSI', 'CONV'], 'convert', 'Konversi format banyak file sekaligus'],
  [['DTMX', 'XDTM', 'DAYLIGHT', 'INTERSECT', 'IDTM', 'GARISPOTONG'], 'dtm-x', 'Garis perpotongan 2 DTM (daylight / catch line), opsional polygon cut / fill'],
  [['OV', 'OVERLAY', 'GIS'], 'overlay', 'Overlay vektor ala QGIS: Intersection / Union / Clip / Difference / Symmetrical Difference, layer input & overlay (bisa hanya objek terpilih), atribut ikut'],
  [['ATTR', 'TABEL', 'ATRIBUT', 'AT'], 'attr', 'Tabel atribut layer (lihat / edit / kolom / kalkulator / pilih ekspresi / statistik)'],
  [['ORTHO', 'IMG'], 'ortho', 'Muat orthophoto / citra'],
  [['RASTER', 'IMGEDIT', 'EDITCITRA'], 'imgedit', 'Edit citra / raster: potong (kotak / poligon / tampilan), warna, transparansi, resolusi, gabung (mosaik), ekspor GeoTIFF / PNG / JPEG + world file'],
  [['FOTO', 'PHOTO', 'FU', 'OBLIQUE'], 'photo', 'Jendela foto udara: overlay desain di foto drone sudut bebas'],
  [['ODM', 'FOTOUDARA'], 'odm', 'Pengolah foto udara (ODM): ortofoto, DSM & DTM dari foto drone'],
  [['SURVEY', 'POLIGON', 'TRAVERSE'], 'survey', 'Survey: perataan poligon, resection, waterpass & laporan ketelitian'],
  [['FORMATWATERPASS', 'FORMATLEVEL'], 'survey-tpl-level', 'Unduh format Excel waterpass'],
  [['FORMATPOLIGON', 'FORMATTRAVERSE'], 'survey-tpl-trav', 'Unduh format Excel poligon (sudut & jarak)'],
  [['FORMATKALIBRASI'], 'survey-tpl-kal', 'Unduh format Excel kalibrasi titik'],
  [['KALIBRASITITIK', 'KALTITIK'], 'survey-kal', 'Kalibrasi titik koordinat ke BM'],
  [['WATERPASS', 'LEVELING'], 'survey-level', 'Perataan waterpass (sipat datar)'],
  [['GEOREF', 'GR'], 'georef', 'Georeferensi citra dengan 2 titik'],
  [['SAT', 'SATELIT', 'BASEMAP'], 'sat', 'Citra satelit online'],
  [['CRS', 'UTM'], 'crs', 'Zona UTM proyek'],
  [['TXT', 'FIELD', 'DST', 'DATASTUDIO'], 'field', 'Data Studio: edit & impor data lapangan TXT'],
  [['PYDS', 'PYSTUDIO'], 'pystudio', 'Surpac Data Studio (Python, tema MineGeo)'],
  [['PY', 'PYTHON'], 'py', 'Jalankan script Python'],
  [['VOL', 'VOLUME', 'CUTFILL'], 'vol', 'Volume cut/fill (eksak)'],
  [['STOCK', 'STOCKPILE'], 'vol-sp', 'Volume stockpile'],
  [['STY', 'STYLE', 'STYLES'], 'styles', 'Kelola style string (project & per layer)'], [['STL', 'STYLEL', 'LSTYLE'], 'styles-layer', 'Style layer aktif saja (tidak mempengaruhi style project)'],
  [['PANEL', 'PNL'], 'panels', 'Atur tata letak panel (tampil / sembunyi)'],
  [['LA', 'LAYER'], 'layer-new', 'Layer baru'],
  [['LF', 'CARILAYER', 'FINDLAYER'], 'layer-find', 'Cari layer'],
  [['LG', 'GRUPLAYER', 'LAYERGROUP'], 'layer-group', 'Kelompokkan layer terpilih'],
  [['RECENT', 'TERAKHIR'], 'recent', 'Buka proyek terakhir'],
  [['TAMPILAN', 'KECERAHAN', 'LATAR', 'BGCOLOR', 'WARNA'], 'appearance', 'Kecerahan & warna panel, latar peta, warna aksen (per tema gelap / terang)'],
  [['LAYOUT', 'TATALETAK', 'LY'], 'layout', 'Tata letak peta seperti QGIS: muka peta, label dinamis, legenda, skala, panah utara, tabel, bentuk, templat, ekspor PDF/PNG/SVG'],
  [['PLOT', 'PDFPLOT', 'CETAK'], 'plot', 'Plot peta ke PDF (kertas, skala, grid koordinat, legenda, skala batang, panah utara)'],
  [['TOPTS', 'CONVPTS', 'TOPOINTS'], 'topts', 'Konversi objek terpilih menjadi titik (banyak sekaligus)'],
  [['PTEDIT', 'EDITPT', 'PROPS'], 'ptedit', 'Edit X/Y/Z/deskripsi banyak titik sekaligus'],
  [['EXPR', 'PTEXPR', 'UBAHXYZ'], 'ptexpr', 'Ubah X/Y/Z/deskripsi titik terpilih dengan ekspresi (mis. z + 1.5)'],
  [['LDUP', 'DUPLAYER', 'LAYDUP'], 'layer-dup', 'Duplikat layer aktif (salinan terpisah)'],
  [['XSEC', 'SECTIONS', 'PENAMPANG', 'MULTISEC'], 'xsec', 'Penampang dari garis terpilih (urutan pilihan, gaya, sinkron peta, plot ke layer)'],
  [['VLABEL', 'LABELV', 'PTLABEL'], 'vlabel', 'Label vertex layer aktif (nomor titik / deskripsi / Z)'],
  [['LOCK', 'LAYLCK', 'UNLOCK', 'LAYULK'], 'layer-lock', 'Kunci / buka kunci layer aktif'],
  [['CUT', 'CUTCLIP'], 'cut', 'Potong objek terpilih (pindah ke layer lain dengan Tempel)'],
  [['PASTETO', 'PASTELAYER'], 'paste2', 'Tempel ke layer yang dipilih'],
  [['SELINV', 'INVERT', 'INV'], 'selinv', 'Balik seleksi'],
  [['SELRECT', 'SELBOX'], 'selm-rect', 'Mode seleksi kotak'],
  [['SELFREE', 'LASSO', 'SELLASSO'], 'selm-lasso', 'Mode seleksi bebas (lasso)'],
  [['SELPOLY', 'WP', 'WPOLY'], 'selm-poly', 'Mode seleksi polygon'],
  [['SELDESC', 'SELECTDESC', 'SELD'], 'seldesc', 'Pilih berdasarkan deskripsi'],
  [['SELPREV', 'SELP'], 'selprev', 'Kembalikan seleksi sebelumnya'],
  [['RE', 'REGEN'], 'regen', 'Gambar ulang'],
  [['GO', 'GOTO'], 'goto', 'Pergi ke koordinat'],
  [['CARI', 'FIND', 'CMD'], 'palette', 'Cari perintah'],
  [['HS', 'STRVIS', 'TAMPILSTR'], 'strvis', 'Tampil / sembunyi per nomor string'],
  [['NS', 'STRNO', 'DIGSN'], 'digsn', 'Nomor string & deskripsi untuk digitasi berikutnya'],
  [['KEYS', 'PINTASAN'], 'keys', 'Daftar pintasan keyboard'],
  [['LBLZ'], 'lbl-z', 'Label elevasi on/off'], [['LBLSN'], 'lbl-sn', 'Label nomor string on/off'], [['LBLD'], 'lbl-desc', 'Label deskripsi on/off'], [['LBLSTR', 'LBS'], 'lbl-str', 'Label No./Desk/Z per nomor string'],
  [['LS', 'QSAVE', 'SAVE', 'LSAVE', 'SAVELAYER'], 'lsave', 'Simpan layer aktif ke filenya'],
  [['LSA', 'SAVEAS', 'LSAVEAS'], 'lsaveas', 'Simpan layer aktif sebagai (STR/DXF/DWG/SHP/CSV/GeoJSON/KML/GPX)'],
  [['SAVEALL', 'LSALL'], 'lsaveall', 'Simpan semua layer yang berubah'],
  [['PSAVE'], 'save', 'Simpan proyek (.mgp)'],
  [['VTX', 'VERTEX', 'MARKERS', 'PTS'], 'vtx', 'Tampilkan / sembunyikan vertex semua string'], [['OPEN'], 'open', 'Buka proyek'], [['NEW'], 'new', 'Proyek baru'],
  [['HELP', '?'], 'help', 'Panduan']
];
const ALIAS = new Map(); CMDS.forEach(c => c[0].forEach(a => ALIAS.set(a, c)));
const PROMPT = {
  select: 'Pilih objek:', pan: 'PAN  seret untuk menggeser:', orbit: '3DORBIT  seret kiri = putar, kanan = zoom:',
  point: 'POINT  tentukan titik (klik / x,y,z / @dx,dy):', line: 'LINE  tentukan titik berikut [C=tutup  U=batal titik]:', poly: 'POLYGON  tentukan titik berikut [U=batal titik]:',
  clip: 'CLIP  digitize batas, Enter untuk selesai:', pick: 'PILIH BATAS  klik polygon tertutup, Enter = selesai, Esc = batal:', measure: 'DIST  tentukan titik:', section: 'SECTION  tentukan titik A lalu B:', identify: 'ID  tentukan titik / objek:',
  ppoint: 'TITIK  klik / ketik x,y,z atau @dx,dy [Esc batal]:', tridel: 'TRIDEL  klik segitiga / seret kotak:', triadd: 'TRIADD  klik titik solid / DTM (3 titik = segitiga) [Esc selesai]:', triflip: 'TRIFLIP  klik segitiga yang dibalik:', vmove: 'MOVEPT  seret vertex:', vins: 'INSPT  klik pada segmen:', vdel: 'DELPT  klik vertex:', vdup: 'DUP  klik vertex:', mid: 'MIDPOINT  pilih titik pertama (A) [klik / x,y,z]:', sdel: 'DELSEG  klik segmen:', brk: 'BREAK  klik vertex / segmen:', join: 'JOIN  klik ujung string pertama lalu kedua:', renum: 'RENUM  klik string:',
  trim: 'TRIM  klik bagian garis yang dibuang / seret pagar [Shift = extend, Z = aturan Z, B = batas]:', extend: 'EXTEND  klik dekat ujung garis / seret pagar [Shift = trim, Z = aturan Z, B = batas]:'
};
let lastCmd = null;
on('log', (t) => cmdLog(t));
on('survey-file', (p) => SVI.openSurveyFile(p));
function cmdLog(t, kind = '') {
  const h = $('#cmdHist'); const d = document.createElement('div'); d.className = 'cl ' + kind; d.textContent = t; h.appendChild(d);
  while (h.children.length > 3) h.firstChild.remove();
}
function setPrompt() { $('#cmdPrompt').textContent = S.tool === 'mid' && T.getMidA() ? 'MIDPOINT  pilih titik kedua (B) [Backspace = ulang A, Esc = batal]:' : T.SH.isShapeTool(S.tool) ? T.SH.shapePrompt() : S.tool === 'ppoint' && T.getPPick() ? T.getPPick().prompt + ' [x,y,z / Esc]:' : (PROMPT[S.tool] || 'Perintah:'); }
// grade terkunci (Z = titik sebelumnya + grade × jarak datar) bila Z tidak diketik
function parsePoint(t) {
  const r = parsePoint0(t);
  if (r && r.p && S.settings.zMode === 'grade' && ['line', 'poly'].includes(S.tool)) {
    const last = T.lastPoint(), n = String(t).split(',').length;
    const explicitZ = /[<>]/.test(t) ? n >= 2 : n >= 3;
    if (last && !explicitZ) { r.p[2] = T.gradeZ(last, r.p); r.hasZ = true; }
  }
  return r;
}
function parsePoint0(t) {
  const last = T.lastPoint();
  const zDef = () => {
    if (last) return +last[2] || 0;
    return S.settings.defaultZ;
  };
  let m;
  if ((m = /^(@)?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)(?:\s*,\s*(-?[\d.]+))?$/.exec(t))) {
    const rel = !!m[1];
    if (rel) { if (!last) return { err: 'Belum ada titik sebelumnya untuk koordinat relatif (@)' }; return { p: [last[0] + +m[2], last[1] + +m[3], (+last[2] || 0) + (m[4] !== undefined ? +m[4] : 0)] }; }
    let z = m[4] !== undefined ? +m[4] : null;
    if (z == null && S.settings.zMode === 'dtm') { const d = S.project.dtms.find(x => x.visible && !x.solid); if (d) { const zz = tinIndexOf(d).zAt(+m[2], +m[3]); if (zz != null) z = zz; } }
    return { p: [+m[2], +m[3], z == null ? zDef() : z], hasZ: m[4] !== undefined || (z != null) || !!last };
  }
  if ((m = /^@\s*([\d.]+)\s*([<>])\s*(-?[\d.]+)(?:\s*,\s*(-?[\d.]+))?$/.exec(t))) {
    if (!last) return { err: 'Belum ada titik sebelumnya untuk koordinat polar' };
    const d = +m[1], a = +m[3] * Math.PI / 180;
    // '<' = sudut AutoCAD (dari Timur, berlawanan jarum jam); '>' = azimuth survey (dari Utara, searah jarum jam)
    const dx = m[2] === '<' ? d * Math.cos(a) : d * Math.sin(a), dy = m[2] === '<' ? d * Math.sin(a) : d * Math.cos(a);
    return { p: [last[0] + dx, last[1] + dy, (+last[2] || 0) + (m[4] !== undefined ? +m[4] : 0)] };
  }
  if ((m = /^(-?[\d.]+)$/.exec(t))) {
    if (!last) return null;
    const c = T.cursorWorld(); if (!c) return { err: 'Arahkan kursor untuk menentukan arah jarak' };
    const dx = c[0] - last[0], dy = c[1] - last[1], L = Math.hypot(dx, dy);
    if (L < 1e-9) return { err: 'Arahkan kursor menjauh dari titik terakhir' };
    const d = +m[1];
    return { p: [last[0] + dx / L * d, last[1] + dy / L * d, +last[2] || 0] };
  }
  return null;
}
// ---------- pintasan keyboard (satu sumber untuk menu, toolbar, Cari perintah & daftar pintasan) ----------
// Huruf tanpa modifier masuk ke baris perintah (alias ala AutoCAD); pintasan langsung memakai Ctrl / Alt / F.
const SHORTCUTS = [
  // file & edit
  ['Ctrl+N', 'new'], ['Ctrl+O', 'open'], ['Ctrl+I', 'imp-str'], ['Ctrl+S', 'lsave'], ['Ctrl+Shift+S', 'lsaveas'], ['Ctrl+Alt+S', 'save'],
  ['Ctrl+Z', 'undo'], ['Ctrl+Y', 'redo'], ['Ctrl+Shift+Z', 'redo'], ['Ctrl+C', 'copy'], ['Ctrl+X', 'cut'], ['Ctrl+P', 'plot'], ['Ctrl+Shift+P', 'layout'], ['Ctrl+Shift+O', 'recent'], ['Ctrl+Shift+D', 'layer-dup'], ['Ctrl+Shift+I', 'selinv'], ['Ctrl+V', 'paste'], ['Ctrl+Shift+V', 'paste2'],
  ['Ctrl+A', 'sellayer'], ['Delete', 'del'], ['Ctrl+K', 'palette'], ['Ctrl+D', 'field'],
  // tampil / sembunyi
  ['Ctrl+H', 'hide'], ['Ctrl+Shift+H', 'isolate'], ['Ctrl+G', 'unhide'], ['F4', 'strvis'], ['Ctrl+B', 'panels'], ['Alt+A', 'contour'], ['Ctrl+Shift+G', 'goto'],
  // tombol fungsi
  ['F1', 'help'], ['F2', 'typecoord'], ['F3', 'osnap'], ['F5', 'fit'], ['F6', 'v-plan'], ['F7', 'v-iso'], ['F8', 'grid'], ['F9', 'photo'], ['Home', 'v-plan'],
  // alat gambar & edit (Alt + huruf)
  ['Alt+V', 'tool-select'], ['Alt+P', 'tool-point'], ['Alt+L', 'tool-line'], ['Alt+G', 'tool-poly'], ['Alt+C', 'dup-extend'],
  ['Alt+W', 'tool-vmove'], ['Alt+N', 'tool-vins'], ['Alt+D', 'dup-dup'], ['Alt+X', 'tool-vdel'], ['Alt+B', 'tool-brk'], ['Alt+J', 'tool-join'], ['Alt+T', 'tool-renum'],
  ['Alt+M', 'move2'], ['Alt+R', 'rotate'], ['Alt+S', 'scale'], ['Alt+I', 'mirror'], ['Alt+O', 'offset'],
  ['Alt+1', 'tool-rect'], ['Alt+2', 'tool-circle'], ['Alt+3', 'tool-arc'], ['Alt+4', 'tool-ngon'], ['Alt+5', 'tool-ellipse'],
  ['Alt+Y', 'bnd'], ['Alt+K', 'clip-sel'], ['Alt+Q', 'tool-identify'], ['Alt+U', 'tool-measure'], ['Alt+E', 'tool-section'], ['Alt+H', 'strvis'], ['Alt+Z', 'fit'], ['Alt+F', 'tool-trim']
];
const SC_MAP = new Map(SHORTCUTS);
const KEYS = {}; for (const [k, c] of SHORTCUTS) if (!KEYS[c]) KEYS[c] = k;
function cmdHint(act) { const c = CMDS.find(c => c[1] === act); return c ? `  —  perintah: ${c[0].slice(0, 3).join(', ')}` : ''; }
// tombol toolbar / menu: tampilkan perintah & pintasannya di baris perintah (seperti AutoCAD menampilkan _LINE)
function runUI(act) {
  const c = CMDS.find(c => c[1] === act || (act === 'del' && c[1] === 'erase'));
  const keys = [c ? c[0].slice(0, 4).join(', ') : null, KEYS[act]].filter(Boolean).join('  |  ');
  if (c) { const nm = (c[0][1] && c[0][1].length > c[0][0].length) ? c[0][1] : c[0][0]; cmdLog(`_${nm}  — ${c[2]}   [pintasan: ${keys}]`, 'ok'); lastCmd = c[0][0]; }
  else cmdLog(`_${act.toUpperCase()}${keys ? '   [pintasan: ' + keys + ']' : ''}`, 'ok');
  return run(act);
}
async function execCmd(raw) {
  const t = raw.trim();
  const dig = ['line', 'point', 'poly', 'clip'].includes(S.tool);
  // perintah interaktif (putar / skala): angka atau opsi yang diketik saat menunggu titik
  if (S.tool === 'ppoint' && T.getPPick()) {
    const pk = T.getPPick();
    if (!t && pk.onEnter) { const r = pk.onEnter(); if (r !== undefined && r !== null) { cmdLog('↵'); T.feedPPickValue(r); } return; }
    if (t && pk.onText) { const r = pk.onText(t); if (r === 'keep') { cmdLog(t); setPrompt(); return; } if (r !== undefined && r !== null) { cmdLog(t); T.feedPPickValue(r); return; } }
  }
  if (!t && S.tool === 'pick') { cmdLog('↵ selesai memilih'); T.finishPick(true); return; }
  if (!t && S.tool === 'select' && T.finishPolySel()) { cmdLog('↵ seleksi polygon'); return; }
  if (!t && S.tool === 'mid') { cmdLog('↵ selesai'); setTool('select'); return; }
  if (!t && T.SH.isShapeTool(S.tool)) { const r = T.SH.shapeEnter(); if (r === 'exit') { cmdLog('↵ selesai'); setTool('select'); } else cmdLog(r === 'done' ? '↵ garis dibuat' : '↵ ulang'); return; }
  if (!t && T.followActive()) { T.followEnd(); cmdLog('↵ selesai ikuti garis — digitasi berlanjut'); return; }
  if (!t) {
    if (dig || S.tool === 'measure') { cmdLog('↵ selesai'); T.finishDigitize(true); return; }
    if (lastCmd) { cmdLog(`↺ ${lastCmd}`); return execCmd(lastCmd); }
    return;
  }
  const up = t.toUpperCase();
  if (T.SH.isShapeTool(S.tool)) {
    if (up === 'U' || up === 'UNDO') { cmdLog('U — batal titik'); T.SH.undoShapePoint(); return; }
    if (/^[+]?\d+(\.\d+)?$/.test(t) && T.SH.shapeNumber(parseFloat(t))) { cmdLog(`${t}`); return; }
    if (T.SH.shapeOption(up)) { cmdLog(`${up} — opsi ${T.SH.SHAPE_TOOLS[S.tool].cmd}`); setPrompt(); return; }
  }
  if ((S.tool === 'trim' || S.tool === 'extend') && (up === 'Z' || up === 'B')) {
    if (up === 'Z') { const order = ['follow', 'keep', 'edge'], nx = order[(order.indexOf(T.trimOpt().z) + 1) % 3]; cmdLog(`Z — ${TRIMZ_NAMES[nx]}`); setToolOpt('trimz', nx); }
    else { const nx = T.trimOpt().edges === 'sel' ? 'all' : 'sel'; cmdLog(`B — ${TRIME_NAMES[nx]}`); setToolOpt('trime', nx); }
    return;
  }
  if (T.acceptsPoint()) {
    if (['line', 'point', 'poly'].includes(S.tool) && (up === 'F' || up === 'FOLLOW' || up === 'IKUT' || up === 'IKUTI')) { cmdLog(`${up} — ikuti garis ${T.followActive() ? 'selesai' : 'aktif'}`); T.toggleFollow(); return; }
    if (T.followActive() && (up === 'R' || up === 'REV')) { cmdLog('R — arah ikuti dibalik'); T.followReverse(); return; }
    if (S.tool === 'line' && (up === 'C' || up === 'CLOSE')) { cmdLog('C — tutup'); T.finishDigitize(true, true); return; }
    if ((dig || S.tool === 'measure') && (up === 'U' || up === 'UNDO')) { cmdLog('U — batal titik'); T.undoLastPoint(); return; }
    const pp = parsePoint(t);
    if (pp && pp.err) { cmdLog(pp.err, 'err'); return; }
    if (pp) { cmdLog(`${t}  →  ${pp.p.map(v => (+v).toFixed(3)).join(', ')}`); T.addPointWorld(pp.p, pp.hasZ !== false); return; }
  }
  const word = up.split(/\s+/)[0];
  const c = ALIAS.get(word);
  if (!c) { cmdLog(`Perintah tidak dikenal: "${t}" — ketik HELP atau lihat saran`, 'err'); return; }
  cmdLog(`${word} — ${c[2]}`, 'ok');
  lastCmd = word;
  const act = c[1];
  if (act === 'erase') { if (!selItems().length) { setTool('select'); cmdLog('Pilih objek dulu, lalu ketik E', 'err'); return; } return run('del'); }
  if (act === 'copypaste') { if (!selItems().length) { setTool('select'); cmdLog('Pilih objek dulu, lalu ketik CO', 'err'); return; } A.copySel(); return run('paste2'); }
  if (act === 'v-w') return V.setView('w');
  return run(act);
}
function setupCmd() {
  const inp = $('#cmdIn'), sug = $('#cmdSug');
  let sel = -1, list = [];
  const showSug = () => {
    const q = inp.value.trim().toUpperCase();
    if (!q || /^[@\d.\-]/.test(q) || q.includes(',')) { sug.classList.remove('show'); list = []; return; }
    list = CMDS.filter(c => c[0].some(a => a.startsWith(q))).slice(0, 8);
    if (!list.length) { sug.classList.remove('show'); return; }
    sel = -1;
    sug.innerHTML = list.map((c, i) => `<div class="sg" data-i="${i}"><b>${esc(c[0].find(a => a.startsWith(q)))}</b><span>${esc(c[0].join(', '))}</span><em>${esc(c[2])}</em></div>`).join('');
    sug.classList.add('show');
    $$('.sg', sug).forEach(d => d.onmousedown = (e) => { e.preventDefault(); inp.value = list[+d.dataset.i][0][0]; sug.classList.remove('show'); doExec(); });
  };
  const doExec = () => { const v = inp.value; inp.value = ''; sug.classList.remove('show'); execCmd(v); };
  inp.addEventListener('input', showSug);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {   // Spasi = Enter (seperti AutoCAD)
      e.preventDefault(); e.stopPropagation();
      if (sel >= 0 && list[sel]) inp.value = list[sel][0][0];
      doExec(); return;
    }
    if (e.key === 'Escape') { e.preventDefault(); inp.value = ''; sug.classList.remove('show'); inp.blur(); escAction(); return; }
    if (e.key === 'Tab' && list.length) { e.preventDefault(); inp.value = list[Math.max(0, sel)][0][0]; sug.classList.remove('show'); return; }
    if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); sel = (sel + 1) % list.length; $$('.sg', sug).forEach((d, i) => d.classList.toggle('on', i === sel)); return; }
    if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); sel = (sel - 1 + list.length) % list.length; $$('.sg', sug).forEach((d, i) => d.classList.toggle('on', i === sel)); return; }
  });
  inp.addEventListener('blur', () => setTimeout(() => { sug.classList.remove('show'); if (document.activeElement !== inp) cmdPeek(false); }, 150));
  inp.addEventListener('focus', () => cmdPeek(true));
  setPrompt();
  cmdLog('Ketik perintah ala AutoCAD (mis. L, PL, PO, POL, E, BR, J, O, ID, DI, Z) lalu Enter / Spasi. HELP untuk daftar.');
}
// baris perintah disembunyikan: muncul sementara (melayang di atas status bar) saat mengetik
function cmdPeek(on) { const cb = $('#cmdbar'); if (!cb) return; if (on && LY.hide.cmd) cb.classList.add('peek'); else if (!on) cb.classList.remove('peek'); }
async function osnapDialog() {
  const v = await form('Object snap (OSNAP)', [
    { key: 'point', label: 'Titik / vertex (endpoint)', type: 'checkbox', value: S.settings.snap.point },
    { key: 'int', label: 'Perpotongan garis (intersection)', type: 'checkbox', value: !!S.settings.snap.int },
    { key: 'line', label: 'Pada garis (nearest)', type: 'checkbox', value: S.settings.snap.line },
    { key: 'surface', label: 'Permukaan DTM', type: 'checkbox', value: S.settings.snap.surface }
  ], { okText: 'Terapkan' });
  if (!v) return;
  Object.assign(S.settings.snap, v); syncSnapBtns();
}
// Esc ala AutoCAD: Esc pertama membatalkan operasi yang sedang berjalan (tetap di alat itu), Esc berikutnya kembali
// ke alat Pilih (alat bawaan); di alat Pilih Esc mengosongkan seleksi.
function escAction() {
  if (T.cancelCandidate()) { cmdLog('*Batal*'); return; }
  if (T.cancelStackPick()) { cmdLog('*Batal*'); return; }
  if (T.cancelLasso()) { cmdLog('*Batal seleksi area*'); return; }
  if (S.tool === 'pick') { T.finishPick(false); cmdLog('*Batal*'); return; }
  if (S.tool === 'ppoint') { T.cancelPPick(); cmdLog('*Batal*'); return; }
  if (S.tool === 'select') { if (T.hasTemp()) T.cancelOp(); else if (S.sel.length) { S.sel = []; emit('selection'); } cmdLog('*Batal*'); return; }
  if (S.tool === 'mid') { if (!T.midBack()) { setTool('select'); cmdLog('*Batal* — kembali ke Pilih'); } else cmdLog('*Batal*'); return; }
  if (T.followActive()) { T.followEnd(); cmdLog('*Ikuti garis selesai* — digitasi berlanjut'); return; }
  const dig = ['line', 'point', 'poly', 'clip'].includes(S.tool);
  if (dig && T.getCont()) { T.finishDigitize(true); cmdLog('*Selesai — titik yang sudah ditambahkan disimpan*'); return; }
  if (T.hasTemp()) { if (dig) T.finishDigitize(false); else T.cancelOp(); if (S.tool === 'measure') renderRight(); cmdLog('*Batal*  (Esc lagi = kembali ke Pilih)'); return; }
  setTool('select'); cmdLog('*Batal* — kembali ke Pilih');
}

function onKey(e) {
  if (isModalOpen()) {
    // dialog terbuka: hanya pintasan navigasi / tampilan yang aman
    const tg = e.target.tagName; if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
    const cd = e.code || ''; const bs = /^F\d{1,2}$/.test(cd) ? cd : /^Key[A-Z]$/.test(cd) ? cd.slice(3) : null;
    const combo = bs && [(e.ctrlKey || e.metaKey) ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', bs].filter(Boolean).join('+');
    const act = combo && SC_MAP.get(combo) || (e.key === 'Home' ? 'v-plan' : null);
    if (act && SAFE_WHILE_DIALOG(act)) { e.preventDefault(); runUI(act); }
    return;
  }
  const tag = e.target.tagName;
  const k = e.key.toLowerCase();
  // pintasan Ctrl tetap berlaku saat kursor di baris perintah (kecuali edit teks bila ada isinya)
  const inCmd = e.target.id === 'cmdIn' && (e.ctrlKey || e.metaKey) && !(e.target.value && 'cvxazy'.includes(k));
  if ((tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') && !inCmd) return;
  // panel kiri aktif: Ctrl+A = pilih semua, Esc = batal pilih
  const code = e.code || '';
  if (panelFocus && (e.ctrlKey || e.metaKey) && code === 'KeyA' && !e.shiftKey && !e.altKey && tag !== 'INPUT') { e.preventDefault(); msAll(panelFocus).forEach(i => MS[panelFocus].add(i)); renderLeft(); return; }
  if (panelFocus && k === 'escape' && MS[panelFocus].size) { MS[panelFocus].clear(); renderLeft(); return; }
  // kombinasi tombol → perintah (Ctrl / Alt / F-key)
  const base = /^Key[A-Z]$/.test(code) ? code.slice(3) : /^Digit\d$/.test(code) ? code.slice(5) : /^F\d{1,2}$/.test(code) ? code : null;
  if (base && (e.ctrlKey || e.metaKey || e.altKey || /^F/.test(base))) {
    const combo = [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', base].filter(Boolean).join('+');
    const cmd = SC_MAP.get(combo);
    if (cmd) { e.preventDefault(); if (cmd === 'osnap') { const on = !(S.settings.snap.point || S.settings.snap.line || S.settings.snap.int); S.settings.snap.point = on; S.settings.snap.line = on; S.settings.snap.int = on; syncSnapBtns(); cmdLog(on ? '<Osnap aktif>' : '<Osnap mati>'); return; } if (/^(undo|redo|copy|cut|paste|del)$/.test(cmd)) run(cmd); else runUI(cmd); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) { if (e.altKey) e.preventDefault(); return; }
  }
  if (e.altKey && !e.ctrlKey && (k === 'arrowup' || k === 'arrowdown') && panelFocus) {
    e.preventDefault(); const ids = MS[panelFocus].size ? [...MS[panelFocus]] : panelFocus === 'layers' && S.activeLayerId ? [S.activeLayerId] : [];
    if (ids.length) reorderList(panelFocus, ids, k === 'arrowup' ? 'up' : 'down'); return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const dig = ['line', 'point', 'poly', 'clip'].includes(S.tool);
  if (k === 'escape') { escAction(); return; }
  if (k === 'enter' || k === ' ') { e.preventDefault(); execCmd(''); return; }
  if (k === 'backspace' && (dig || S.tool === 'measure')) { e.preventDefault(); T.undoLastPoint(); return; }
  if (k === 'backspace' && S.tool === 'select' && T.undoPolySel()) { e.preventDefault(); return; }
  if (k === 'backspace' && S.tool === 'mid') { e.preventDefault(); if (T.midBack()) cmdLog('Pilih ulang titik A'); return; }
  if (k === 'backspace' && T.SH.isShapeTool(S.tool)) { e.preventDefault(); T.SH.undoShapePoint(); return; }
  if (k === 'delete') { if (panelFocus && MS[panelFocus].size) { msDelete(panelFocus); return; } run('del'); return; }
  if (k === 'home') { V.setView('plan'); return; }
  if (k === 'arrowleft') { e.preventDefault(); V.setAngles(V.az - 5, V.el); return; }
  if (k === 'arrowright') { e.preventDefault(); V.setAngles(V.az + 5, V.el); return; }
  if (k === 'arrowup') { e.preventDefault(); V.setAngles(V.az, V.el - 5); return; }
  if (k === 'arrowdown') { e.preventDefault(); V.setAngles(V.az, V.el + 5); return; }
  if (k === 'pageup') { V.zoomAt(V.W / 2, V.H / 2, 1.25); return; }
  if (k === 'pagedown') { V.zoomAt(V.W / 2, V.H / 2, 0.8); return; }
  // karakter biasa -> baris perintah (seperti AutoCAD)
  if (e.key.length === 1) {
    e.preventDefault();
    const inp = $('#cmdIn'); cmdPeek(true); inp.focus(); inp.value += e.key; inp.dispatchEvent(new Event('input'));
  }
}

async function requestClose() { if (await A.confirmDiscard()) { if (api) api.forceClose(); else window.close(); } }

const CONVERT_EXT = ['str', 'dtm', 'dxf', 'dwg', 'shp', 'csv', 'txt', 'xyz', 'pts', 'gpx', 'kml', 'geojson', 'json', 'xml'];
function setupDrop() {
  const ov = $('#dropOverlay');
  // hanya seret FILE dari luar (bukan seret tombol toolbar / baris di dalam aplikasi)
  const isFileDrag = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragover', e => { if (!isFileDrag(e)) return; e.preventDefault(); ov.classList.add('show'); });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) ov.classList.remove('show'); });
  window.addEventListener('drop', async e => {
    e.preventDefault(); ov.classList.remove('show');
    const convList = [];   // Alt + jatuhkan file = langsung konversi format
    for (const f of [...e.dataTransfer.files]) {
      const ext = f.name.split('.').pop().toLowerCase();
      const fp = api?.pathForFile ? api.pathForFile(f) : null;
      if (ext === 'dwg') { if (fp) await A.importDWG([{ path: fp, name: f.name }]); else toast('Buka DWG lewat menu Data → Impor → AutoCAD DWG', 'warn'); continue; }
      if (ext === 'shp') { if (fp) await A.importSHP([{ path: fp, name: f.name }]); else toast('Buka Shapefile lewat menu Data → Impor → Shapefile', 'warn'); continue; }
      if (['dbf', 'shx', 'prj', 'cpg'].includes(ext)) continue;
      if (e.altKey && fp && CONVERT_EXT.includes(ext)) { convList.push({ path: fp, name: f.name }); continue; }
      const obj = { name: f.name, path: fp, ...await A.fileText(f) };
      if (ext === 'mgp') await A.openProject(null, obj);
      else if (ext === 'str') await A.importSTR([obj]);
      else if (ext === 'dxf') await A.importDXF([obj]);
      else if (ext === 'gpx') await A.importGPX([obj]);
      else if (ext === 'kml') await A.importKML([obj]);
      else if (ext === 'geojson' || ext === 'json') await A.importGeoJSON([obj]);
      else if (ext === 'xml' || ext === 'landxml') await A.importLandXML([obj]);
      else if (ext === 'ssi' || ext === 'mgs' || ext === 'mgsv') await A.importSSI([obj]);   // proyek Survey diteruskan ke jendela Survey
      else if (ext === 'txt') await A.fieldImport([obj]);
      else if (ext === 'dtm') await A.importSurpacDTM([obj]);
      else if (['csv', 'xyz', 'pts'].includes(ext)) await A.importCSV([obj]);
      else toast(`Format .${ext} belum didukung lewat drag & drop`, 'warn');
    }
    if (convList.length) await A.convertFiles(convList);
  });
}
function setupSection() {
  const sp = $('#secSplit'), panel = $('#sectionPanel');
  let y0 = null, h0 = 0;
  sp.onmousedown = (e) => { y0 = e.clientY; h0 = panel.getBoundingClientRect().height; e.preventDefault(); };
  window.addEventListener('mousemove', (e) => { if (y0 == null) return; panel.style.height = Math.max(120, Math.min(window.innerHeight * 0.7, h0 - (e.clientY - y0))) + 'px'; renderSection(); });
  window.addEventListener('mouseup', () => { y0 = null; });
  const applySlab = () => { if (S.section && $('#secSlab').checked) V.setSlab(S.section.A, S.section.B, Math.max(0.1, parseFloat($('#secSlabW').value) || 25)); else V.setSlab(null); T.invalidateProj(); };
  $('#secSlab').onchange = applySlab; $('#secSlabW').onchange = applySlab;
  on('section', () => { if ($('#secSlab').checked) applySlab(); });
  $('#secClose').onclick = () => { S.section = null; SECV.meas = []; SECV.draft = null; SECV.cur = null; $('#secSlab').checked = false; V.setSlab(null); renderSection(); V.render(); };
  $('#secPng').onclick = () => A.exportPNG($('#secCanvas').toDataURL('image/png'), (S.project.name || 'minegeo') + '-penampang.png');
  $('#secVe').onchange = (e) => { const v = parseFloat(e.target.value); S.settings.vexag = v > 0 ? v : 1; e.target.blur(); renderSection(); };
  $('#secMode').onchange = (e) => { S.settings.secMode = e.target.value; renderSection(); };
  $('#secHs').onchange = (e) => { const N = parseFloat(e.target.value); const cv = $('#secCanvas'); if (N > 0) { secSetScaleH(N, cv.getBoundingClientRect().width); e.target.blur(); renderSection(); } };
  $('#secFit').onclick = () => { secReset(sectionData); renderSection(); };
  $('#secPick').onclick = () => run('section-pick');
  document.querySelectorAll('#sectionPanel [data-st]').forEach(b => b.onclick = () => {
    const t = b.dataset.st; if (t === 'clear') { SECV.meas = []; SECV.draft = null; renderSection(); return; }
    SECV.tool = t; SECV.draft = null; SECV.hover = null; if (t !== 'read') { SECV.cur = null; V.render(); } renderSection(); $('#secCanvas').focus();
  });
  // ---- interaksi grafik penampang ----
  const scv = $('#secCanvas'); let spDrag = null;
  const secXY = (e) => { const r = scv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  scv.addEventListener('wheel', (e) => { if (!secVW || !sectionData) return; e.preventDefault(); const [x] = secXY(e);
    if (e.shiftKey && secMode() === 'lock') { S.settings.vexag = Math.max(0.01, (S.settings.vexag || 1) * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }
    else secZoomAt(x, e.deltaY < 0 ? 1.2 : 1 / 1.2, secVW);
    renderSection(); }, { passive: false });
  scv.addEventListener('mousedown', (e) => {
    if (!secVW || !sectionData) return; scv.focus(); const [x, y] = secXY(e);
    const pan = e.button === 1 || e.button === 2 || (e.button === 0 && SECV.tool === 'read');
    if (pan) { e.preventDefault(); spDrag = { x, y, v: { ...SECV.view }, vw: secVW, moved: false }; return; }
    if (e.button !== 0) return;
    const sn = secSnapAt(sectionData, secVW, x, y, e.altKey);
    if (SECV.tool === 'dist') {
      if (!SECV.draft) SECV.draft = { type: 'dist', a: sn.p };
      else { SECV.meas.push({ type: 'dist', a: SECV.draft.a, b: sn.p }); SECV.draft = null; }
    } else if (SECV.tool === 'area') {
      if (!SECV.draft) SECV.draft = { type: 'area', pts: [] };
      const P = SECV.draft.pts; const first = P[0];
      if (P.length >= 3 && first && Math.hypot(secVW.X(first[0]) - x, secVW.Y(first[1]) - y) < 8) { SECV.meas.push({ type: 'area', pts: P.slice() }); SECV.draft = null; }
      else if (e.detail >= 2 && P.length >= 3) { SECV.meas.push({ type: 'area', pts: P.slice() }); SECV.draft = null; }
      else P.push(sn.p);
    }
    renderSection();
  });
  scv.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mousemove', (e) => {
    if (spDrag) { const [x, y] = secXY(e); const vw = spDrag.vw; const dch = (x - spDrag.x) / vw.sx, dz = (y - spDrag.y) / vw.sz;
      if (Math.abs(x - spDrag.x) + Math.abs(y - spDrag.y) > 2) spDrag.moved = true;
      SECV.view.ch0 = spDrag.v.ch0 - dch; SECV.view.ch1 = spDrag.v.ch1 - dch; SECV.view.zc = spDrag.v.zc + dz; renderSection(); return; }
  });
  window.addEventListener('mouseup', () => { spDrag = null; });
  scv.addEventListener('mousemove', (e) => {
    if (!secVW || !sectionData || spDrag) return; const [x, y] = secXY(e);
    if (SECV.tool === 'read') { SECV.cur = secVW.ch(x); V.render(); } else SECV.hover = secSnapAt(sectionData, secVW, x, y, e.altKey);
    renderSection();
  });
  scv.addEventListener('mouseleave', () => { if (SECV.tool === 'read') { SECV.cur = null; V.render(); } SECV.hover = null; renderSection(); });
  scv.addEventListener('dblclick', () => { if (SECV.tool === 'read') { secReset(sectionData); renderSection(); } });
  scv.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { if (SECV.draft) SECV.draft = null; else SECV.tool = 'read'; renderSection(); }
    else if (e.key === 'Enter' && SECV.draft && SECV.draft.type === 'area' && SECV.draft.pts.length >= 3) { SECV.meas.push({ type: 'area', pts: SECV.draft.pts.slice() }); SECV.draft = null; renderSection(); }
    else if (e.key === 'Backspace') { e.preventDefault(); if (SECV.draft?.type === 'area') { SECV.draft.pts.pop(); if (!SECV.draft.pts.length) SECV.draft = null; } else if (SECV.draft) SECV.draft = null; else SECV.meas.pop(); renderSection(); }
    else if (e.key === 'f' || e.key === 'F') { secReset(sectionData); renderSection(); }
  });
  V.overlays.push((ctx, v) => { const w = secCursorWorld(); if (!w) return; const ext = extent(true); const q = v.project([w[0], w[1], ext ? ext[4] : 0]); ctx.strokeStyle = '#facc15'; ctx.fillStyle = '#facc15'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, 7); ctx.fill(); });
  $('#secView').onclick = () => { if (!S.section) return; $('#secSlab').checked = true; applySlab(); const ext = extent(true); V.viewSection(S.section.A, S.section.B, ext ? (ext[4] + ext[5]) / 2 : 0); };
  new ResizeObserver(() => renderSection()).observe(panel);
}

// ---------- bahasa tampilan ----------
async function chooseLang() {
  const v = await form(tr('Bahasa / Language'), [
    { key: 'h', type: 'html', html: `<p class="muted">${esc(tr('Pilih bahasa tampilan. Menu dan toolbar langsung berganti; bagian lain diterjemahkan bertahap — yang belum diterjemahkan tetap tampil dalam bahasa Indonesia.'))}</p>` },
    { key: 'lang', label: tr('Bahasa'), type: 'select', value: getLang(), options: LANGS.map(l => ({ value: l.code, label: l.name })) }
  ], { okText: tr('Terapkan') });
  if (!v || v.lang === getLang()) return;
  setLang(v.lang); emit('lang');
}
function syncWsBtn() { const b = $('#btnWs'); if (b) b.innerHTML = `${CMD_ICON.workspace || ICON.rowsL}<span data-noi18n>${esc(UIC.currentName() || tr('Ruang kerja'))}</span>`; }
function rebuildLangUI() {
  syncWsBtn();
  buildMenus($('#menubar'), MENUS, runUI);
  buildToolbar();
  $('#btnFind').innerHTML = `${ICON.search}<span>${tr('Cari perintah…')}</span><kbd>Ctrl+K</kbd>`;
  $('#btnTheme').title = tr('Tema gelap / terang (klik kanan: warna & kecerahan panel / peta)');
  emit('tool', S.tool); renderLeft(); renderRight(); trDom(document.body);
  toast(getLang() === 'en' ? 'Display language: English' : 'Bahasa tampilan: Indonesia', 'ok');
}
on('lang', rebuildLangUI);
function init() {
  document.documentElement.lang = getLang();
  startAutoTranslate(document.body);
  let theme = 'dark'; try { theme = localStorage.getItem('mg-theme') || 'dark'; } catch { }
  try { const va = JSON.parse(localStorage.getItem('mg-vol-author') || '{}'); if (va.author) S.settings.userName = va.author; } catch { }
  try { const mo = JSON.parse(localStorage.getItem('mg-mv-opts') || 'null'); if (mo) S.settings.mvOpts = mo; } catch { }
  try { const eo = JSON.parse(localStorage.getItem('mg-edit-opts') || '{}'); if (eo.brkMode) S.settings.brkMode = eo.brkMode; if (eo.joinMode) S.settings.joinMode = eo.joinMode; if (eo.dupMode) S.settings.dupMode = eo.dupMode; if (['follow', 'keep', 'edge'].includes(eo.trimZ)) S.settings.trimZ = eo.trimZ; if (['all', 'sel'].includes(eo.trimEdges)) S.settings.trimEdges = eo.trimEdges; } catch { }
  document.documentElement.dataset.theme = theme; S.settings.theme = theme;
  MENUS.forEach(m => m.items.forEach(it => { if (it === '-' || it.h) return; const c = CMDS.find(c => c[1] === it.cmd); it.key = [KEYS[it.cmd], c && c[0][0]].filter(Boolean).join('  ·  '); }));
  buildMenus($('#menubar'), MENUS, runUI);
  V = new GView($('#views'));
  // citra besar: tekstur dasar dibatasi GPU, detail resolusi layar dimuat untuk area yang dilihat
  IMG.setMaxTexture(V.renderer.capabilities.maxTextureSize);
  UIC.init({
    makeCmdBtn, cmdList: cmdListForUI, applyTbVis, panels: PANELS, layout0: LAYOUT0,
    rebuildToolbar: () => { buildToolbar(); emit('tool', S.tool); }, onWs: syncWsBtn,
    getLayout: () => LY, setLayout: (o) => { LY = mergeLayout(o); applyLayout(); }, applyLayout,
    resetLayout: () => { LY = LAYOUT0(); applyLayout(); },
    saveText: async (name, filters, text) => { if (api) return api.saveFile({ defaultPath: name, filters, text }); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click(); return name; }
  });
  V.onSettled = () => IMG.refreshDetails(V, api, () => V.render(), (b) => { const el = $('#stImg'), t = b ? 'Memuat detail citra…' : ''; if (el && el.textContent !== t) el.textContent = t; });
  buildToolbar(); syncWsBtn();
  $('#btnWs').onclick = (e) => { e.stopPropagation(); const r = $('#btnWs').getBoundingClientRect(); UIC.pickMenu(r.left, r.bottom + 4); };
  $('#btnTheme').onclick = () => run('theme');
  $('#btnTheme').oncontextmenu = (e) => { e.preventDefault(); run('appearance'); };
  $('#btnTheme').title = tr('Tema gelap / terang (klik kanan: warna & kecerahan panel / peta)');
  $('#btnAbout').onclick = () => run('about'); $('#btnAbout').innerHTML = ICON.info;
  $('#addLayer').innerHTML = ICON.plus; $('#addLayer').onclick = () => A.newLayer();
  $('#btnFind').innerHTML = `${ICON.search}<span>${tr('Cari perintah…')}</span><kbd>Ctrl+K</kbd>`; $('#btnFind').onclick = () => runUI('palette');
  $('#addDTM').innerHTML = ICON.plus; $('#addDTM').onclick = () => A.createDTM();
  $('#addSolid').innerHTML = ICON.plus; $('#addSolid').onclick = () => runUI('solid-2dtm');
  initLyTools();
  $('#addImg').innerHTML = ICON.image; $('#addImg').onclick = () => runUI('ortho');
  $('#addSat').innerHTML = ICON.globe; $('#addSat').onclick = () => runUI('sat');
  $('#projName').ondblclick = () => A.renameProject();
  initLayout();
  // progres membaca DWG besar (dikirim dari worker di proses utama)
  if (api?.onCadProgress) api.onCadProgress((d) => {
    let el = document.getElementById('cadProg');
    if (!el) { el = document.createElement('div'); el.id = 'cadProg'; el.className = 'cadprog'; el.innerHTML = '<div class="t"></div><div class="bar"><i></i></div><button class="btn small">Batalkan</button>'; el.querySelector('button').onclick = () => { api.cadCancel(); el.remove(); toast('Pembacaan DWG dibatalkan', 'warn'); }; document.body.appendChild(el); }
    el.querySelector('.t').textContent = `${d.file}: ${d.stage}`; el.querySelector('i').style.width = Math.max(2, Math.min(100, d.pct || 0)) + '%';
    clearTimeout(el._t); if ((d.pct || 0) >= 100) el._t = setTimeout(() => el.remove(), 900); else el._t = setTimeout(() => el.remove(), 120000);
  });
  T.initTools(V); TE.init(V);
  // pratinjau langsung perintah modifikasi (geser, putar, skala, cermin, pindah 2 titik, offset)
  on('preview', () => V.render());
  on('ov-preview', () => V.render());
  on('zoom-sel', () => { const L = selItems(); if (!L.length) { toast('Belum ada objek terpilih', 'warn'); return; } const b = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity]; for (const { item } of L) for (const p of item.pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); b[4] = Math.min(b[4], +p[2] || 0); b[5] = Math.max(b[5], +p[2] || 0); } const pad = Math.max(5, (b[2] - b[0] + b[3] - b[1]) * 0.08); V.fit([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad, b[4], b[5]]); }); on('changed', () => { if (OVP.ovState().open) OVP.render(); }); let ovSelT = 0; on('selection', () => { if (!OVP.ovState().open) return; clearTimeout(ovSelT); ovSelT = setTimeout(() => OVP.onSelection(), 120); });
  V.overlays.push((ctx, v) => OVP.drawPreview(ctx, v));
  // tabel atribut: zoom ke objek / titik dari baris tabel + penanda titik (mode Titik)
  on('zoom-to', ({ pts, mark } = {}) => {
    if (!pts || !pts.length) return;
    const b = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
    for (const p of pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); b[4] = Math.min(b[4], +p[2] || 0); b[5] = Math.max(b[5], +p[2] || 0); }
    const pad = mark || pts.length === 1 ? 15 : Math.max(5, (b[2] - b[0] + b[3] - b[1]) * 0.08);   // titik: ±15 m di sekitarnya
    V.fit([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad, b[4], b[5]]);
    if (mark) { zoomFlash = performance.now(); const tick = () => { V.render(); if (performance.now() - zoomFlash < 1600) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  });
  on('attr-mark', () => V.render());
  let zoomFlash = 0;
  V.overlays.push((ctx, v) => {
    const m = AT.markPoint(); if (!m) return;
    const q = v.project(m), t = performance.now() - zoomFlash, pulse = t < 1600 ? 1 + 1.6 * (1 - t / 1600) * Math.abs(Math.sin(t / 130)) : 1;
    ctx.save(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(q[0], q[1], 9 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(q[0] - 15, q[1]); ctx.lineTo(q[0] - 5, q[1]); ctx.moveTo(q[0] + 5, q[1]); ctx.lineTo(q[0] + 15, q[1]); ctx.moveTo(q[0], q[1] - 15); ctx.lineTo(q[0], q[1] - 5); ctx.moveTo(q[0], q[1] + 5); ctx.lineTo(q[0], q[1] + 15); ctx.stroke();
    ctx.restore();
  });
  // desain lereng & jalan (DSG)
  DSG.DESIGN_HOOKS.autoRoute = () => RUI.routeTool(); DSG.DESIGN_HOOKS.fullRoad = () => RUI.open(); DSG.DESIGN_HOOKS.targetVol = DUI.targetVolumeDialog;
  DSG.DESIGN_HOOKS.buildDTM = A.buildDTMFromSource; DSG.DESIGN_HOOKS.sourceSig = A.sourceSig;
  DSG.DESIGN_HOOKS.pick = async () => { const l = await T.pickStrings({ title: 'Desain — klik garis sumber (toe / crest / as jalan)', filter: it => it.type === 'line' && it.pts.length > 1, objects: false, hint: 'klik satu garis lalu Enter' }); return l && l.length ? l[l.length - 1] : null; };
  V.overlays.push((ctx, v) => DSG.drawPreview(ctx, v));
  // desain jalan lengkap (RUI) + rute otomatis
  Object.assign(RUI.HOOKS, { pickPoint: T.pickPoint, lastSnap: T.getLastPickSnap, cancelPick: T.cancelPPick });
  V.overlays.push((ctx, v) => RUI.drawPreview(ctx, v));
  V.overlays.push((ctx, v) => TE.drawPreview(ctx, v));
  let ruT = 0; on('selection', () => { if (!RUI.RW.open) return; clearTimeout(ruT); ruT = setTimeout(() => RUI.onSelection(), 120); });
  on('changed', () => { if (RUI.RW.open) { clearTimeout(ruT); ruT = setTimeout(() => RUI.render(), 200); } });
  // offset / expand string interaktif
  Object.assign(EXU.HOOKS, { pickPoint: T.pickPoint, cancelPick: T.cancelPPick, ensureSel: A.ensureSel, setPreview: A.setPreview, clearPreview: A.clearPreview, sideOfPoint });
  on('changed', () => { if (EXU.EX.open) setTimeout(() => EXU.render(), 0); });
  on('design-preview', () => V.render());
  let dsT = 0; on('selection', () => { if (!DSG.DS.open) return; clearTimeout(dsT); dsT = setTimeout(() => DSG.onSelection(), 120); });
  on('changed', () => { if (DSG.DS.open) { clearTimeout(dsT); dsT = setTimeout(() => DSG.render(), 150); } });
  V.overlays.push((ctx, v) => {
    const P = A.preview; if (!P.items && !P.base && !P.line) return;
    ctx.save();
    if (P.items) {
      ctx.strokeStyle = '#f59e0b'; ctx.fillStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.setLineDash([7, 4]);
      let n = 0;
      for (const it of P.items) {
        if (++n > 4000) break;
        const Q = it.pts.map(p => v.project(p));
        if (it.type === 'points' || Q.length === 1) { Q.forEach(q => ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6)); continue; }
        ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (it.closed) ctx.closePath(); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (P.ref) { const a = v.project(P.ref[0]), b = v.project(P.ref[1]); ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(b[0], b[1], 4.5, 0, Math.PI * 2); ctx.fill(); ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.fillText('REF', b[0] + 8, b[1] - 6); }
    if (P.line) { const a = v.project(P.line[0]), b = v.project(P.line[1]); ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); }
    if (P.base) { const q = v.project(P.base); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, Math.PI * 2); ctx.moveTo(q[0] - 11, q[1]); ctx.lineTo(q[0] + 11, q[1]); ctx.moveTo(q[0], q[1] - 11); ctx.lineTo(q[0], q[1] + 11); ctx.stroke(); }
    if (P.info) { ctx.font = '12px Consolas, monospace'; const t = 'Pratinjau: ' + P.info; const w = ctx.measureText(t).width + 12; ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.fillRect(12, 12, w, 22); ctx.fillStyle = '#f59e0b'; ctx.fillText(t, 18, 27); }
    ctx.restore();
  });
  // penampang banyak: garis penampang bernomor, posisi kursor penampang & penanda di peta
  on('xsec', () => V.render());
  // pratinjau kontur (dialog Buat / Ubah kontur)
  on('ct-preview', () => V.render());
  V.overlays.push((ctx, v) => {
    const P = A.ctPreview; if (!P.items || !P.items.length) return;
    const p = P.p || {}; ctx.save(); ctx.lineJoin = 'round';
    for (const major of [false, true]) {
      ctx.strokeStyle = major ? (p.cMajor || '#ea580c') : (p.cMinor || '#fb923c'); ctx.lineWidth = major ? (+p.wMajor || 2) : (+p.wMinor || 1);
      ctx.beginPath();
      for (const it of P.items) {
        if (!!it.major !== major) continue;
        it.pts.forEach((q, i) => { const s = v.project(q); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
        if (it.closed) ctx.closePath();
      }
      ctx.stroke();
    }
    if (P.info) { ctx.font = '12px Consolas, monospace'; const t = 'Pratinjau kontur: ' + P.info; const w = ctx.measureText(t).width + 12; ctx.fillStyle = 'rgba(15,23,42,.9)'; ctx.fillRect(12, 12, w, 22); ctx.fillStyle = '#fb923c'; ctx.fillText(t, 18, 27); }
    ctx.restore();
  });
  V.overlays.push((ctx, v) => {
    const X = A.xsState; if (!X.lines.length && !X.cursor && !X.pins.length) return;
    ctx.save(); ctx.font = 'bold 12px Segoe UI, sans-serif';
    X.lines.forEach((ln, i) => {
      const P = ln.map(p => v.project([p[0], p[1], 0]));
      ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2; ctx.setLineDash([8, 4]); ctx.beginPath(); P.forEach((q, j) => j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#f43f5e'; ctx.beginPath(); ctx.arc(P[0][0], P[0][1], 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), P[0][0], P[0][1]); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const lt = (X.letters || [])[i];   // huruf arah A – A' di ujung garis penampang
      if (lt) { ctx.font = 'bold 15px Segoe UI, sans-serif'; ctx.fillStyle = '#f43f5e'; const e = P[P.length - 1]; ctx.textAlign = 'right'; ctx.fillText(lt, P[0][0] - 12, P[0][1] - 8); ctx.textAlign = 'left'; ctx.fillText(lt + "'", e[0] + 8, e[1] - 8); ctx.font = 'bold 12px Segoe UI, sans-serif'; }
    });
    const mark = (m, col, r) => { const q = v.project([m.x, m.y, m.z ?? 0]); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.moveTo(q[0] - r - 5, q[1]); ctx.lineTo(q[0] + r + 5, q[1]); ctx.moveTo(q[0], q[1] - r - 5); ctx.lineTo(q[0], q[1] + r + 5); ctx.stroke(); return q; };
    X.pins.forEach(p => { const q = mark(p, '#22d3ee', 6); ctx.fillStyle = '#22d3ee'; ctx.fillText(p.label, q[0] + 10, q[1] - 8); });
    if (X.cursor) { const q = mark(X.cursor, '#f59e0b', 8); const t = X.cursor.label; ctx.font = '12px Consolas, monospace'; const w = ctx.measureText(t).width + 10; ctx.fillStyle = 'rgba(15,23,42,.9)'; ctx.fillRect(q[0] + 12, q[1] + 6, w, 18); ctx.fillStyle = '#f59e0b'; ctx.fillText(t, q[0] + 17, q[1] + 19); }
    ctx.restore();
  });
  // vertex yang dipilih di tabel titik ditandai di layar
  V.overlays.push((ctx, v) => {
    const s = selected(); if (!s || vtxSel.itemId !== s.item.id || !vtxSel.set.size) return;
    ctx.save(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
    for (const i of vtxSel.set) { const p = s.item.pts[i]; if (!p) continue; const q = v.project(p); ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  });
  applyTheme(theme);
  setTool('select');
  ensureStartLayer(); V.ensureOrigin(); V.fit();
  renderLeft(); renderRight(); updateTitle();
  document.addEventListener('keydown', onKey);
  setupDrop(); setupSection(); setupCmd();
  if (api) {
    api.onCloseRequest(requestClose);
    UPD.initUpdates({ confirmSave: () => A.confirmDiscard() });
    ODMI.initOdmImport();
    SVI.initSurveyImport();
    api.onOpenProject((p) => A.openProject(p));
    api.startupFile().then(p => { if (p) A.openProject(p); }).catch(() => { });
  } else window.addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  LE.setViewCenterFn(() => V.toWorld(V.C));
  LE.setViewAngleFn(() => ({ az: V.az, el: V.el, ex: V.ex }));
  window.__mg = { S, V, run, emit, A, T, EXU, IMG, LE, LT, AT, OVP, DSG, RUI, UIC, toolbarMenu, layout: () => LY, togglePanel, reorder: reorderList, effStyle, SEC: { SV: SECV, vw: () => secVW, data: () => sectionData, render: () => renderSection() } };
}
installErrorToast();
window.addEventListener('DOMContentLoaded', init);
