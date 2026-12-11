// MineGeo - ikon untuk SEMUA perintah menu (dipakai kelompok toolbar "Semua perintah")
// Gaya sama dengan ikon toolbar: garis 1.8, viewBox 24. Ikon tersusun dari gambar utama (kiri-atas)
// + lencana kecil di sudut kanan-bawah (impor, ekspor, tambah, hapus, kunci, edit, info, dst.)
const SVG = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const FILL = 'fill="currentColor" stroke="none"';

// ---- gambar utama kecil (muat di kotak ±2..15) ----
const G = {
  tin: '<path d="M2 15L6.5 5 11 10.5 15 4"/><path d="M2 15h9V10.5M6.5 5L11 15M11 10.5L15 4v6" opacity=".55"/>',
  layer: '<path d="M8.5 2.5l7 3.5-7 3.5-7-3.5z"/><path d="M1.5 10l7 3.5 5-2.5"/><path d="M1.5 13.5l7 3.5 2.5-1.2" opacity=".55"/>',
  table: '<rect x="2" y="3" width="13" height="12" rx="1.5"/><path d="M2 7h13M2 11h13M6.5 7v8M10.8 7v8"/>',
  globe: '<circle cx="8.5" cy="9" r="6.5"/><path d="M2 9h13M8.5 2.5c2.6 3.2 2.6 9.8 0 13M8.5 2.5c-2.6 3.2-2.6 9.8 0 13"/>',
  pin: '<path d="M8.5 16s5-4.6 5-8.6a5 5 0 00-10 0c0 4 5 8.6 5 8.6z"/><circle cx="8.5" cy="7.4" r="1.8"/>',
  vec: '<path d="M3 13L5.5 4l8 2.5-1.5 7.5z"/><circle cx="3" cy="13" r="1.3" ' + FILL + '/><circle cx="5.5" cy="4" r="1.3" ' + FILL + '/><circle cx="13.5" cy="6.5" r="1.3" ' + FILL + '/><circle cx="12" cy="14" r="1.3" ' + FILL + '/>',
  compass: '<circle cx="8.5" cy="3.6" r="1.6"/><path d="M7.6 5L3.5 15.5M9.4 5l4.1 10.5M5 12h7"/>',
  setsq: '<path d="M2.5 15.5V2.5l13 13z"/><path d="M5.5 12.5V9.2l3.3 3.3z"/>',
  braces: '<path d="M6 2.5c-2 0-2.5 1-2.5 3V7.5L2 9l1.5 1.5v2c0 2 .5 3 2.5 3M11 2.5c2 0 2.5 1 2.5 3v2L15 9l-1.5 1.5v2c0 2-.5 3-2.5 3"/><circle cx="8.5" cy="9" r="1.3" ' + FILL + '/>',
  xml: '<path d="M4.5 4L1.5 9l3 5M12.5 4l3 5-3 5"/><path d="M6 13l2.5-7 2.5 7z"/>',
  str: '<path d="M2 14l4-7 4 4 5-8"/><circle cx="2" cy="14" r="1.3" ' + FILL + '/><circle cx="6" cy="7" r="1.3" ' + FILL + '/><circle cx="10" cy="11" r="1.3" ' + FILL + '/><circle cx="15" cy="3" r="1.3" ' + FILL + '/>',
  dots: '<path d="M2.5 14L7 4l5 6 3.5-6.5" opacity=".35"/><circle cx="2.5" cy="14" r="1.6" ' + FILL + '/><circle cx="7" cy="4" r="1.6" ' + FILL + '/><circle cx="12" cy="10" r="1.6" ' + FILL + '/><circle cx="15.5" cy="3.5" r="1.6" ' + FILL + '/>',
  palette: '<path d="M8.5 2a6.8 6.8 0 100 13.6c.9 0 1.3-.8.9-1.5-.4-.8 0-1.6.9-1.6h1.6a3 3 0 003-3C14.9 5 12.2 2 8.5 2z"/><circle cx="5" cy="8.5" r="1" ' + FILL + '/><circle cx="7" cy="5.2" r="1" ' + FILL + '/><circle cx="10.8" cy="5.4" r="1" ' + FILL + '/>',
  cont: '<path d="M2 14c1.5-5 5-8 9-7s4.5 4 4.5 7"/><path d="M5.5 14c.8-3 2.6-4.4 4.6-4s2.4 2 2.4 4"/><path d="M9.3 14c.2-.9.6-1.4 1.1-1.4"/>',
  hash: '<path d="M6.5 2.5l-2 12M11.5 2.5l-2 12M3 6.5h11M2 10.5h11"/>',
  folder: '<path d="M2 15V4.5a1 1 0 011-1h4l2 2h5a1 1 0 011 1V10"/><path d="M2 15h9"/>',
  floppy: '<path d="M2.5 3.5a1 1 0 011-1h9l3 3v9a1 1 0 01-1 1H3.5a1 1 0 01-1-1z"/><path d="M5 2.5v4h6v-4M5 15.5v-5h7v5"/>',
  image: '<rect x="2" y="3" width="13" height="11" rx="1.5"/><circle cx="6" cy="6.8" r="1.3"/><path d="M15 11l-3.5-3.5L4 14"/>',
  tag: '<path d="M2 3.5h8.5L15 9l-4.5 5.5H2z"/>',
  sel: '<rect x="2.5" y="2.5" width="12" height="12" rx="1.5" stroke-dasharray="2.6 2.2"/>',
  pline: '<path d="M2 14l4-6 4 3 5-7"/>',
};
// ---- lencana sudut kanan-bawah ----
const B = {
  in: '<path d="M22 14l-7.5 7.5"/><path d="M14.5 15.5v6h6"/>',
  out: '<path d="M14.5 21.5L22 14"/><path d="M16 14h6v6"/>',
  plus: '<path d="M18.5 13.5v9M14 18h9"/>',
  x: '<path d="M15 14.5l7 7M22 14.5l-7 7"/>',
  pen: '<path d="M14 22.8l.9-3.4 5.8-5.8 2.5 2.5-5.8 5.8z"/><path d="M19.3 15l2.5 2.5"/>',
  lock: '<rect x="14" y="17" width="9" height="6" rx="1.2"/><path d="M16 17v-1.8a2.5 2.5 0 015 0V17"/>',
  clock: '<circle cx="18.3" cy="17.8" r="4.8"/><path d="M18.3 15.3v2.6l1.8 1.2"/>',
  cursor: '<path d="M13.5 12.5l9 3.6-3.9 1.3-1.3 3.9z"/>',
  copy: '<rect x="16.5" y="16.5" width="6.5" height="6.5" rx="1"/><path d="M14 20.5V15a1 1 0 011-1h5.5"/>',
  info: '<circle cx="18.3" cy="17.8" r="4.8"/><path d="M18.3 17.2v3M18.3 15.1v.1"/>',
  warn: '<path d="M18.5 12.6l5 9.2h-10z"/><path d="M18.5 16v2.6M18.5 20.3v.1"/>',
  disk: '<path d="M14 14.5a1 1 0 011-1h5.5l2.5 2.5v6a1 1 0 01-1 1h-7a1 1 0 01-1-1z"/><path d="M16 13.5v3h4v-3M16 23v-3h5v3"/>',
  code: '<path d="M16.3 14l-3 3.8 3 3.8M20.7 14l3 3.8-3 3.8"/>',
  right: '<path d="M13.5 18.5h9M19.5 15.5l3 3-3 3"/>',
  brush: '<path d="M22.5 12.8l-5.3 5.3"/><path d="M16.8 17.2c-1.7-.4-3 .6-3 2.3 0 1.3-.4 2.2-1.3 2.8 2.5.4 5.6-.4 5.6-3.2z"/>',
  check: '<path d="M14.5 18.5l2.8 2.8 5.5-6"/>',
  eraser: '<path d="M13.5 20.5l5.8-5.8 3.7 3.7-3.4 3.4h-4.4z"/><path d="M16.4 17.6l3.7 3.7"/>',
  poly: '<path d="M14 15.5l4.5-3 4.5 3.5-1.5 6h-6z" stroke-dasharray="2.2 1.8"/>',
};
const C = (...p) => SVG(p.join(''));
// panel (jendela aplikasi) dengan bagian yang ditandai
const WIN = '<rect x="2" y="3" width="20" height="18" rx="2"/>';
const SIDE_L = '<path d="M2 5a2 2 0 012-2h4v18H4a2 2 0 01-2-2z" fill="currentColor" opacity=".3"/><path d="M8 3v18"/>';
const SIDE_R = '<path d="M16 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4z" fill="currentColor" opacity=".3"/><path d="M16 3v18"/>';
const BAR_B = '<path d="M2 15h20v4a2 2 0 01-2 2H4a2 2 0 01-2-2z" fill="currentColor" opacity=".3"/><path d="M2 15h20"/>';
const TBSTRIP = (y) => `<rect x="2" y="${y}" width="20" height="5.5" rx="1.5"/><path d="M5.5 ${y + 2.75}h.01M9 ${y + 2.75}h.01M12.5 ${y + 2.75}h.01"/>`;
// lingkaran overlay (pusat 9 & 15, r 6) — irisan di x 12, y 6.8 / 17.2
const OV_A = '<circle cx="9" cy="12" r="6"/>', OV_B = '<circle cx="15" cy="12" r="6"/>';
const OV_FILL = (d) => `<path d="${d}" fill="currentColor" opacity=".5" stroke="none"/>`;
const LENS = 'M12 6.8A6 6 0 0 1 12 17.2A6 6 0 0 1 12 6.8z';
const CRES_A = 'M12 6.8A6 6 0 1 0 12 17.2A6 6 0 0 1 12 6.8z';
const CRES_B = 'M12 6.8A6 6 0 1 1 12 17.2A6 6 0 0 0 12 6.8z';
const UNION = 'M12 6.8A6 6 0 1 0 12 17.2A6 6 0 1 0 12 6.8z';
// arah pandang: kompas dengan jarum
const NEEDLE = (rot) => `<circle cx="12" cy="12" r="9"/><g transform="rotate(${rot} 12 12)"><path d="M12 4.5l3.2 8.5L12 11l-3.2 2z" fill="currentColor" stroke-width="1.2"/><path d="M12 19.5v-3"/></g>`;

export const CMD_ICON = {
  // ---------- File ----------
  'new': C('<path d="M13 21H5a1 1 0 01-1-1V3a1 1 0 011-1h8l4 4v6"/><path d="M13 2v4h4"/>', B.plus),
  recent: C(G.folder, B.clock),
  rename: C('<rect x="2" y="7" width="13" height="10" rx="2"/><path d="M5.5 12h5"/><path d="M19 4v16M17 4h4M17 20h4"/>'),
  'layer-new': C(G.layer, B.plus),
  'layer-dup': C(G.layer, B.copy),
  'layer-lock': C(G.layer, B.lock),
  lsaveall: C('<path d="M7 2.5h9l3 3v9" opacity=".55"/>', '<path d="M3 7a1 1 0 011-1h9l3 3v11a1 1 0 01-1 1H4a1 1 0 01-1-1z"/><path d="M6 6v4h6V6M6 21v-6h7v6"/>'),
  png: C(G.image, B.in),
  layout: C('<rect x="3" y="2.5" width="18" height="19" rx="1.5"/><rect x="5.5" y="5" width="9" height="9" rx=".5"/><path d="M17 6h1.5M17 9h1.5M17 12h1.5M5.5 17.5h13"/>'),
  plot: C('<path d="M6 9V3h12v6"/><rect x="2.5" y="9" width="19" height="8" rx="2"/><path d="M6 14h12v7H6z"/><path d="M18 12h.01"/>'),
  settings: C('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
  quit: C('<path d="M14 3H5a1 1 0 00-1 1v16a1 1 0 001 1h9"/><path d="M10 12h11M17 8l4 4-4 4"/>'),
  // ---------- Data: impor ----------
  'imp-dtm': C(G.tin, B.in),
  'imp-dxf': C(G.compass, B.in),
  'imp-dwg': C(G.setsq, B.in),
  'imp-shp': C(G.vec, B.in),
  'imp-csv': C(G.table, B.in),
  'imp-gpx': C(G.pin, B.in),
  'imp-kml': C(G.globe, B.in),
  'imp-geojson': C(G.braces, B.in),
  'imp-landxml': C(G.xml, B.in),
  'ds-new': C(G.table, B.plus),
  pystudio: C(G.table, B.code),
  py: C('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l3 3-3 3M11.5 15h6"/>'),
  // ---------- Data: ekspor ----------
  'exp-layer': C(G.layer, B.out),
  'exp-dtm': C(G.tin, B.out),
  convert: C('<path d="M4 11a8 8 0 0114-5.3M20 13a8 8 0 01-14 5.3"/><path d="M18.5 2v4h-4M5.5 22v-4h4"/><path d="M9.5 9.5h5v5h-5z"/>'),
  'exp-str': C(G.str, B.out),
  'exp-dxf': C(G.compass, B.out),
  'exp-dwg': C(G.setsq, B.out),
  'exp-kml': C(G.globe, B.out),
  'exp-csv': C(G.table, B.out),
  'exp-landxml': C(G.xml, B.out),
  'exp-dtmstr': C(G.dots, B.out),
  // ---------- Edit ----------
  'selm-segment': C('<path d="M2 15l4-6" opacity=".4"/><path d="M6 9l5 3" stroke-width="3"/><path d="M11 12l4-8" opacity=".4"/>', B.cursor),
  'selm-string': C('<path d="M2 15l4-6 5 3 4-8" stroke-width="3"/>', B.cursor),
  selsn: C('<path d="M2 9l4-5 4 3" stroke-width="2.6"/><path d="M3 16l4-3 5 2" stroke-width="2.6"/><path d="M10 7l2 8" stroke-dasharray="1.8 2" opacity=".55"/>', B.cursor),
  sellayer: C(G.layer, B.cursor),
  selinv: C('<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2.4"/><path d="M12 3v18H5a2 2 0 01-2-2V5a2 2 0 012-2z" fill="currentColor" opacity=".4" stroke="none"/><path d="M12 3v18"/>'),
  seldesc: C(G.tag, '<path d="M5 9h5"/>', B.cursor),
  'selm-inpoly': C('<path d="M3 7l8-4.5 10 5-2 12.5-14-2z" stroke-dasharray="2.8 2.2"/><circle cx="9" cy="10" r="1.5" ' + FILL + '/><circle cx="14.5" cy="12" r="1.5" ' + FILL + '/><circle cx="10.5" cy="15.5" r="1.5" ' + FILL + '/>'),
  selprev: C(G.sel, '<path d="M22.5 18a4.5 4.5 0 11-1.3-3.2"/><path d="M21.8 12v3h-3"/>'),
  cut: C('<circle cx="6" cy="6" r="2.8"/><circle cx="6" cy="18" r="2.8"/><path d="M8.2 7.6L20 17M8.2 16.4L20 7"/>'),
  copy: C('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3"/>'),
  paste: C('<rect x="5" y="4" width="14" height="17.5" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h4"/>'),
  paste2: C('<rect x="2.5" y="4" width="11" height="15" rx="2"/><rect x="5.5" y="2" width="5" height="3.5" rx="1"/>', B.right),
  copyto: C('<rect x="6" y="6" width="9" height="9" rx="1.5"/><path d="M11 6V4a1.5 1.5 0 00-1.5-1.5h-6A1.5 1.5 0 002 4v6a1.5 1.5 0 001.5 1.5H6"/>', B.right),
  moveto: C('<rect x="2" y="8" width="7" height="8" rx="1.2" stroke-dasharray="2.2 1.8"/><rect x="15" y="8" width="7" height="8" rx="1.2"/><path d="M10 12h4.2M12.4 9.8l2.2 2.2-2.2 2.2"/>'),
  // ---------- Gambar ----------
  digsn: C(G.hash, B.pen),
  // ---------- Titik & String ----------
  'brk-point': C('<path d="M3 20l6.5-6.5M14.5 9.5L21 3"/><circle cx="12" cy="12" r="2.2" ' + FILL + '/>'),
  'brk-edge': C('<path d="M2.5 20.5L7 16M17 8l4.5-4.5"/><path d="M8.5 14.5l7-5" stroke-dasharray="1.8 2.2" opacity=".55"/><circle cx="7.5" cy="15.5" r="2" ' + FILL + '/><circle cx="16.5" cy="8.5" r="2" ' + FILL + '/>'),
  'brk-segment': C('<path d="M5 18L19 6" stroke-dasharray="2 2.4" opacity=".5"/><circle cx="5" cy="18" r="2.4" ' + FILL + '/><circle cx="19" cy="6" r="2.4" ' + FILL + '/>'),
  'brk-string': C('<path d="M2.5 12l5-6 6 5 7.5-6" stroke-dasharray="2 2.2" opacity=".5"/><circle cx="2.5" cy="12" r="1.8" ' + FILL + '/><circle cx="7.5" cy="6" r="1.8" ' + FILL + '/><circle cx="13.5" cy="11" r="1.8" ' + FILL + '/><circle cx="21" cy="5" r="1.8" ' + FILL + '/><path d="M6 19h12M15 16.5l3 2.5-3 2.5"/>'),
  'join-sel': C('<path d="M2 14l4-5M13 7l3 4"/><path d="M6 9h7" stroke-dasharray="2 1.8"/><circle cx="6" cy="9" r="1.6" ' + FILL + '/><circle cx="13" cy="7" r="1.6" ' + FILL + '/>', B.cursor),
  'join-same': C('<path d="M9 19H6a3 3 0 01-3-3V8a3 3 0 013-3h12a3 3 0 013 3v8a3 3 0 01-3 3h-3"/><path d="M9 19h6" stroke-dasharray="1.8 1.8"/><circle cx="9" cy="19" r="1.7" ' + FILL + '/><circle cx="15" cy="19" r="1.7" ' + FILL + '/>'),
  'join-any': C('<path d="M2 17l6-6M16 13l6-6"/><path d="M8 11l8 2" stroke-dasharray="1.8 1.8"/><circle cx="8" cy="11" r="1.8" ' + FILL + '/><circle cx="16" cy="13" r="1.8" ' + FILL + '/>'),
  'brk-del': C('<path d="M2.5 13l4-4M12 6l3-3"/><path d="M6.5 9L12 6" stroke-dasharray="1.6 1.8" opacity=".55"/>', B.x),
  'del-sn': C(G.hash, B.x),
  reverse: C('<path d="M4 7h15M16 4l3 3-3 3"/><path d="M20 17H5M8 14l-3 3 3 3"/>'),
  type: C('<path d="M3 10l7-6"/><circle cx="15" cy="19" r="1.8" ' + FILL + '/><circle cx="20.5" cy="14.5" r="1.8" ' + FILL + '/><path d="M14 4.5h6M18 2.5l2 2-2 2M10 19.5H4M6 17.5l-2 2 2 2"/>'),
  topts: C('<path d="M3 6l8-3.5L21 6" stroke-dasharray="2 2.2" opacity=".5"/><path d="M12 8v5M9.8 11l2.2 2.2 2.2-2.2"/><circle cx="4" cy="18" r="2" ' + FILL + '/><circle cx="12" cy="20" r="2" ' + FILL + '/><circle cx="20" cy="17" r="2" ' + FILL + '/>'),
  setz: C('<path d="M2.5 20l5-4 5 2 9-7"/><path d="M7.5 3v9M5.3 9.8l2.2 2.2 2.2-2.2M15.5 3v7M13.3 7.8l2.2 2.2 2.2-2.2"/>'),
  ptexpr: C('<rect x="4" y="2" width="16" height="20" rx="2"/><rect x="7" y="5" width="10" height="4" rx=".8"/><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01" stroke-width="2.6"/>'),
  // ---------- Modifikasi ----------
  copy2: C('<rect x="9" y="3" width="8" height="8" rx="1.2"/><rect x="3" y="9" width="8" height="8" rx="1.2" stroke-dasharray="2 1.8"/><circle cx="7" cy="13" r="1.4" ' + FILL + '/><circle cx="13" cy="7" r="1.4" ' + FILL + '/>', B.copy),
  movexyz: C('<path d="M12 13V3M9.5 5.5L12 3l2.5 2.5"/><path d="M12 13l8.5 4.5M17.4 19l3.1-1.5-.5-3.3"/><path d="M12 13l-8.5 4.5M3.9 14.2l-.4 3.3 3.1 1.5"/>'),
  rotref: C('<circle cx="11" cy="13" r="1.8" ' + FILL + '/><path d="M11 13h10"/><path d="M11 13l6-6" stroke-dasharray="2 1.8"/><path d="M21 13a10 10 0 01-17.5 6.6"/><path d="M3 15.5v4.4h4.4"/>'),
  // ---------- DTM ----------
  'dtm-clip': C(G.tin, B.poly),
  'dtm-longtri': C('<path d="M2 19l19.5-4L4 15.5z"/><path d="M15 3l6 6M21 3l-6 6"/>'),
  'dtm-errors': C(G.tin, B.warn),
  'dtm-errclear': C(G.tin, B.eraser),
  'dtm-save': C(G.tin, B.disk),
  'dtm-saveas': C(G.floppy, B.pen),
  'contour-edit': C(G.cont, B.pen),
  'contour-style': C(G.cont, B.brush),
  'dtm-info': C(G.tin, B.info),
  // ---------- Analisis ----------
  'vol-sp': C('<path d="M2 19c3-.5 5-9 10-12.5 5 3.5 7 12 10 12.5z"/><path d="M2 19h20"/><path d="M7.5 15h9" stroke-dasharray="1.6 1.8" opacity=".6"/>'),
  'section-pick': C('<path d="M2 11l4-4 4 3 5-6"/><path d="M2 15h13" stroke-dasharray="2 1.8" opacity=".6"/>', B.cursor),
  goto: C('<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.8" ' + FILL + '/>'),
  // ---------- GIS & Citra ----------
  georef: C('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 7.5v5M4.5 10h5M17 11.5v5M14.5 14h5"/><path d="M8.5 11.5l6 3" stroke-dasharray="1.6 1.8" opacity=".55"/>'),
  sat: C('<path d="M13 6.5l4.5 4.5-6 6-4.5-4.5z"/><path d="M8.3 3.3L11 6 9 8 6.3 5.3zM18 13l2.7 2.7-2 2L16 15z"/><path d="M4.5 15.5a4 4 0 004 4M2.5 15.5a6 6 0 006 6"/>'),
  imgcache: C('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  'ov-intersection': C(OV_FILL(LENS), OV_A, OV_B),
  'ov-union': C(OV_FILL(UNION), OV_A, OV_B),
  'ov-clip': C(OV_FILL(LENS), OV_A, '<circle cx="15" cy="12" r="6" stroke-dasharray="2.2 2"/>'),
  'ov-difference': C(OV_FILL(CRES_A), OV_A, '<circle cx="15" cy="12" r="6" stroke-dasharray="2.2 2"/>'),
  'ov-symdifference': C(OV_FILL(CRES_A), OV_FILL(CRES_B), OV_A, OV_B),
  crs: C('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M4.5 7.5h15M4.5 16.5h15"/>'),
  // ---------- Tampilan ----------
  'v-plan': C('<path d="M3 16l9-4 9 4-9 4.5z"/><path d="M12 2v7.5M9.3 6.8L12 9.5l2.7-2.7"/>'),
  'v-n': C(NEEDLE(0)), 'v-e': C(NEEDLE(90)), 'v-s': C(NEEDLE(180)),
  'v-iso': C('<path d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path d="M12 12l8.5-4.7M12 12v9.5M12 12L3.5 7.3"/>'),
  'imp-ssi': C(G.palette, B.in),
  'exp-style': C(G.palette, B.out),
  colormode: C('<circle cx="9" cy="9" r="5.5"/><circle cx="15" cy="9" r="5.5"/><circle cx="12" cy="14.5" r="5.5"/>'),
  'lbl-sn': C('<path d="M2 6h13l5.5 6-5.5 6H2z"/><path d="M7 9l-1 6M10.5 9l-1 6M4.5 10.6h7.5M4 13.4h7.5"/>'),
  'lbl-desc': C('<path d="M2 6h13l5.5 6-5.5 6H2z"/><path d="M5 10h8M5 14h5.5"/>'),
  'lbl-z': C('<path d="M2 6h13l5.5 6-5.5 6H2z"/><path d="M8.5 15.5v-7M6.2 10.7L8.5 8.4l2.3 2.3M5 15.5h7"/>'),
  'lbl-str': C(G.tag, '<path d="M5.5 7l-.8 4.5M8.3 7l-.8 4.5M3.8 8.3h6M3.5 10.3h6"/>', '<path d="M13.5 22l3-4.5 3 2 3.5-5.5"/>'),
  vlabel: C('<path d="M3 19l6-8 6 4 6-8"/><rect x="7.6" y="9.6" width="2.8" height="2.8" ' + FILL + '/><rect x="13.6" y="13.6" width="2.8" height="2.8" ' + FILL + '/><path d="M5 5.5h6M17 18.5h4.5" opacity=".65"/>'),
  vtx: C('<path d="M3 19l6-8 6 4 6-8"/><rect x="1.5" y="17.5" width="3" height="3" ' + FILL + '/><rect x="7.5" y="9.5" width="3" height="3" ' + FILL + '/><rect x="13.5" y="13.5" width="3" height="3" ' + FILL + '/><rect x="19.5" y="5.5" width="3" height="3" ' + FILL + '/>'),
  'pnl-layers': C(WIN, SIDE_L, '<path d="M15 7.5l4.5 2.3-4.5 2.3-4.5-2.3zM10.5 14l4.5 2.3 4.5-2.3"/>'),
  'pnl-dtm': C(WIN, SIDE_L, '<path d="M10.5 17l3.3-7 2.7 3.5 3-5"/><path d="M10.5 17h6v-3.5" opacity=".55"/>'),
  'pnl-img': C(WIN, SIDE_L, '<circle cx="17.5" cy="8" r="1.4"/><path d="M10.5 17l3.5-4.5 2.5 2.5 2-2.5 2 2.5"/>'),
  'pnl-props': C(WIN, SIDE_R, '<path d="M5 8h7.5M5 12h5.5M5 16h7.5"/>'),
  'pnl-cmd': C(WIN, BAR_B, '<path d="M5.5 6.5l2.5 2.5-2.5 2.5M10 11.5h5"/>'),
  'cmd-col': C('<path d="M7 4l5 5 5-5M7 10l5 5 5-5M4 20h16"/>'),
  'pin-left': C('<path d="M3 3v18" stroke-width="3"/><path d="M13 3.5l7.5 7.5-2 .8-3 3 .5 3.7-1.5 1.5-7-7L9 11.5l3.7.5 3-3z"/><path d="M10.8 16.2L7 20"/>'),
  'pin-right': C('<path d="M21 3v18" stroke-width="3"/><path d="M11 3.5L3.5 11l2 .8 3 3-.5 3.7 1.5 1.5 7-7-1.5-1.5-3.7.5-3-3z"/><path d="M13.2 16.2L17 20"/>'),
  tbcfg: C(TBSTRIP(2.5), '<path d="M4 14l1.6 1.6L8.5 12.7M11 14h9M4 19.5l1.6 1.6 2.9-2.9M11 19.5h9"/>'),
  'tb-all': C(TBSTRIP(2), TBSTRIP(9.25), TBSTRIP(16.5)),
  'tb-reset': C(TBSTRIP(2.5), '<path d="M7.5 18.5a5 5 0 105-5H9"/><path d="M11 11l-2.2 2.5 2.2 2.5"/>'),
  grid: C('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>'),
  legend: C('<rect x="3" y="4" width="4.5" height="4" rx=".8" fill="currentColor"/><rect x="3" y="10" width="4.5" height="4" rx=".8" fill="currentColor" fill-opacity=".55"/><rect x="3" y="16" width="4.5" height="4" rx=".8"/><path d="M11 6h10M11 12h10M11 18h7"/>'),
  theme: C('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor"/>'),
  appearance: C('<path d="M12 3a9 9 0 100 18c1.2 0 1.8-1 1.2-2-.6-1 0-2 1.2-2H17a4 4 0 004-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11.5" r="1.3" ' + FILL + '/><circle cx="9.5" cy="7" r="1.3" ' + FILL + '/><circle cx="14.5" cy="7" r="1.3" ' + FILL + '/>'),
  // ---------- Bantuan ----------
  palette: C('<rect x="2" y="5" width="20" height="14" rx="3"/><circle cx="8.5" cy="11.5" r="3"/><path d="M10.7 13.7L13 16M15.5 10h3.5M15.5 13.5h2.5"/>'),
  keys: C('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" stroke-width="2.2"/>'),
  help: C('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 0c0 1.7-2.5 2-2.5 3.6"/><path d="M12 16.8v.1" stroke-width="2.4"/>'),
// ---------- perintah baru (v6.3.3 – v6.4.x) ----------
  update: C('<path d="M20 12a8 8 0 11-2.3-5.6"/><path d="M20 3v5h-5"/><path d="M12 8v5M9.8 10.8L12 13l2.2-2.2"/><path d="M8.5 16h7"/>'),
  import: C('<path d="M13 21H5a1 1 0 01-1-1V3a1 1 0 011-1h8l4 4v5"/><path d="M13 2v4h4"/>', B.in),
  selsnr: C(G.hash, '<path d="M14 19.5h8M14 15.5h3M19 15.5h3"/>'),
  'trimz-follow': C('<path d="M3 19L15 9"/><path d="M15 9l6-5" stroke-dasharray="2 2" opacity=".55"/><path d="M12 3v18" stroke-width="2.4"/>', '<path d="M17 21l4-3"/>'),
  'trimz-keep': C('<path d="M3 15h9"/><path d="M12 15h9" stroke-dasharray="2 2" opacity=".55"/><path d="M12 3v18" stroke-width="2.4"/><path d="M15 20h6"/>'),
  'trimz-edge': C('<path d="M3 18l9-6"/><path d="M12 3v18" stroke-width="2.4"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M14.5 12h6M18 9.5l2.5 2.5-2.5 2.5"/>'),
  'trime-all': C('<path d="M4 3v18M10 3v18M16 3v18" stroke-width="2.2"/><path d="M2 12h20" stroke-dasharray="2 2" opacity=".55"/>'),
  'trime-sel': C('<path d="M6 3v18" stroke-width="2.4"/><path d="M14 3v18" opacity=".35"/><path d="M2 12h12" stroke-dasharray="2 2" opacity=".55"/>', B.cursor),
  route: C('<path d="M2 19l5-4 5 2 9-7" opacity=".4"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="19" r="2"/><path d="M6 5h5a3 3 0 010 6H9a3 3 0 000 6h9"/>'),
  'design-road-simple': C('<path d="M8 21l2-18M16 21l-2-18"/><path d="M12 6v2M12 11v2M12 16v2" opacity=".6"/><path d="M3 21h18" opacity=".45"/>'),
  tvol: C('<path d="M2 8h20l-4 10H6z"/><path d="M6 13h12" stroke-dasharray="1.8 1.8" opacity=".6"/><path d="M12 2v4M10 4h4"/>'),
  'solid-new': C('<path d="M12 2.5l8 4.5v9l-8 4.5-8-4.5V7z"/><path d="M12 12l8-5M12 12v9.5M12 12L4 7"/>', B.plus),
  'solid-an': C('<path d="M10 2.5l7 4v8l-7 4-7-4v-8z"/><path d="M10 10.5l7-4M10 10.5v8M10 10.5L3 6.5"/>', B.info),
  'styles-layer': C(G.layer, B.brush),
  'solid-2dtm': C('<path d="M2 7l5-3 5 2 5-3 5 2" /><path d="M2 17l5-2 5 2 5-2 5 1"/><path d="M2 7v10M22 5v13" /><path d="M7 4v11M12 6v11M17 3v12" opacity=".45"/>'),
  'solid-check': C('<path d="M9 2.5l6.5 3.6v7.3L9 17l-6.5-3.6V6.1z"/><path d="M9 9.8l6.5-3.7M9 9.8V17M9 9.8L2.5 6.1"/>', B.check),
  'solid-repair': C('<path d="M9 2.5l6.5 3.6v7.3L9 17l-6.5-3.6V6.1z"/><path d="M9 9.8l6.5-3.7M9 9.8V17M9 9.8L2.5 6.1"/>', B.pen),
  'solid-merge': C('<rect x="2" y="6" width="8" height="8" rx="1"/><rect x="8" y="9" width="8" height="8" rx="1" opacity=".55"/>', B.plus),
  'solid-split': C('<rect x="2" y="3" width="7" height="7" rx="1"/><rect x="11" y="9" width="7" height="7" rx="1"/><path d="M9.5 10.5l1.5-1.5" stroke-dasharray="1.5 1.5"/>', B.x),
  'solid-look-solid': C('<path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2z" fill="currentColor" opacity=".35"/><path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2zM12 12l8.5-4.8M12 12v9.5M12 12L3.5 7.2"/>'),
  'solid-look-xray': C('<path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2z" stroke-dasharray="2.2 1.8"/><path d="M12 12l8.5-4.8M12 12v9.5M12 12L3.5 7.2" opacity=".45"/>'),
  'solid-bool-int': C('<circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5"/><path d="M12 6.4a6.5 6.5 0 010 11.2 6.5 6.5 0 010-11.2z" fill="currentColor" opacity=".55" stroke="none"/>'),
  'solid-bool-sub': C('<path d="M12 6.4a6.5 6.5 0 100 11.2 6.5 6.5 0 010-11.2z" fill="currentColor" opacity=".55" stroke="none"/><circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5" stroke-dasharray="2.2 1.8"/>'),
  'solid-bool-uni': C('<path d="M12 6.4A6.5 6.5 0 109 18.5a6.5 6.5 0 003 -.9 6.5 6.5 0 100-11.2z" fill="currentColor" opacity=".35" stroke="none"/><circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5"/>'),
  'solid-splitby': C('<path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2z"/><path d="M2 12.5c3-1.5 6 1 10-.5s7-1.5 10 0" stroke-width="2.2"/>'),
  'lang': C('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>'),
  'clean-dup': C('<path d="M3 15l4-7 4 4 4-7"/><path d="M5 17l4-7 4 4 4-7" opacity=".4"/><circle cx="7" cy="8" r="1.4" fill="currentColor" stroke="none"/><circle cx="11" cy="12" r="1.4" fill="currentColor" stroke="none"/>', B.eraser),

};
