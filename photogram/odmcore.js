// MineGeo — inti Pengolah Foto Udara (OpenDroneMap / ODM).
// Murni: tanpa Electron, fs atau DOM → dipakai proses utama (photogram.js), jendela foto (src/js/photo.js) dan uji
// (tests/accuracy.mjs). Isi: paket ODM yang dipatok, preset → argumen ODM, skrip job (cmd / sh), pembaca log
// (tahap & progres), status job, diagnosa galat, berkas hasil, berkas GCP, header CRS dan DEM (raster) → TIN.
'use strict';

// ---------- paket ODM resmi (dipatok: versi + ukuran + SHA-256) ----------
// Installer resmi dari rilis GitHub OpenDroneMap (AGPL-3.0), dipasang per pengguna tanpa hak admin (Inno Setup).
const ODM_PKG = {
  version: '3.6.2',
  name: 'ODM_Setup_3.6.2.exe',
  url: 'https://github.com/OpenDroneMap/ODM/releases/download/v3.6.2/ODM_Setup_3.6.2.exe',
  size: 244864104,
  sha256: 'c9dbfabf0d066529a7b6c753fd45bf3366a0314266160cd677373bab4caff294',
  license: 'AGPL-3.0'
};

// ---------- tahap ODM (urutan = config.processopts) ----------
// w = bobot perkiraan lama tahap (untuk progres keseluruhan)
const STAGES = [
  ['dataset', 'Memuat foto', 2], ['split', 'Pembagian (split)', 0.5], ['merge', 'Penggabungan (merge)', 0.5],
  ['opensfm', 'Penyelarasan foto (OpenSfM)', 30], ['openmvs', 'Awan titik rapat (OpenMVS)', 28],
  ['odm_filterpoints', 'Penyaringan awan titik', 2], ['odm_meshing', 'Mesh', 6], ['mvs_texturing', 'Tekstur', 8],
  ['odm_georeferencing', 'Georeferensi', 4], ['odm_dem', 'DSM / DTM', 7], ['odm_orthophoto', 'Ortofoto', 8],
  ['odm_report', 'Laporan', 2], ['odm_postprocess', 'Penyelesaian', 1.5]
].map(([id, label, w], i) => ({ id, label, w, i }));
const STAGE_IDX = Object.fromEntries(STAGES.map(s => [s.id, s.i]));

// ---------- preset ----------
const PRESETS = {
  cepat: { label: 'Cepat (pratinjau)', fast: true, feature: 'medium', pc: 'low', ortho: 10, dem: 10, dsm: false, dtm: false },
  standar: { label: 'Standar', fast: false, feature: 'high', pc: 'medium', ortho: 5, dem: 5, dsm: true, dtm: true },
  tinggi: { label: 'Tinggi (detail)', fast: false, feature: 'high', pc: 'high', ortho: 2, dem: 3, dsm: true, dtm: true }
};
const QUALITY = ['ultra', 'high', 'medium', 'low', 'lowest'];

// nama proyek ODM = nama folder; hanya huruf/angka/_/- agar aman di semua alat ODM
function safeName(s) {
  const n = String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return n || 'proyek';
}
const num = (v, lo, hi, def) => { const x = +v; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def; };

// o: { name, projectRoot, preset, dsm, dtm, orthoRes, demRes, feature, pc, threads, gcpPath, model3d }
function buildArgs(o) {
  const P = PRESETS[o.preset] || PRESETS.standar;
  if (!o.projectRoot) throw new Error('Folder proyek belum ditentukan');
  const name = safeName(o.name);
  if (name !== o.name) throw new Error('Nama proyek tidak valid: ' + o.name);
  const a = ['--project-path', String(o.projectRoot).replace(/[\\/]+$/, '')];
  if (P.fast) a.push('--fast-orthophoto');
  const fq = QUALITY.includes(o.feature) ? o.feature : P.feature, pq = QUALITY.includes(o.pc) ? o.pc : P.pc;
  a.push('--feature-quality', fq, '--pc-quality', pq);
  const dsm = o.dsm ?? P.dsm, dtm = o.dtm ?? P.dtm;
  if (dsm) a.push('--dsm');
  if (dtm) a.push('--dtm');
  if (dsm || dtm) a.push('--dem-resolution', String(num(o.demRes, 0.5, 500, P.dem)));
  a.push('--orthophoto-resolution', String(num(o.orthoRes, 0.5, 500, P.ortho)));
  if (!o.model3d && !P.fast) a.push('--skip-3dmodel');   // model 3D bertekstur tidak dipakai MineGeo → lebih cepat
  a.push('--cog');                                       // GeoTIFF dengan overview → cepat dibuka di MineGeo
  if (o.threads) a.push('--max-concurrency', String(Math.round(num(o.threads, 1, 256, 1))));
  if (o.gcpPath) a.push('--gcp', String(o.gcpPath));
  a.push(name);
  return a;
}

// ---------- skrip job ----------
// Argumen untuk berkas .cmd: % digandakan (cmd mengembangkan %VAR% di berkas batch), kutip bila perlu,
// garis miring terbalik di akhir digandakan (\" di dalam kutip = kutip yang di-escape menurut aturan MSVC).
function batArg(s) {
  s = String(s);
  if (/["\r\n]/.test(s)) throw new Error('Karakter tidak didukung pada argumen: ' + s);
  s = s.replace(/%/g, '%%');
  if (s && !/[\s&|<>^(),;=!']/.test(s)) return s;
  return '"' + s.replace(/(\\+)$/, '$1$1') + '"';
}
const shArg = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const JOB_FILES = { script: 'run-job', log: 'odm.log', exit: 'exitcode.txt', pid: 'pid.json', cancel: 'cancelled.json', job: 'job.json' };

// Windows: win32env.bat (lingkungan conda ODM) lalu python run.py pada prioritas di bawah normal; keluaran ke odm.log,
// kode keluar ditulis ke exitcode.txt (lewat berkas sementara + move agar tidak terbaca setengah jadi).
// run.bat milik ODM sengaja tidak dipakai: dengan ODM_NONINTERACTIVE ia memanggil "exit" yang menutup cmd induk.
function jobScriptWin({ odmDir, args, pycache }) {
  const od = String(odmDir).replace(/[\\/]+$/, '');
  return [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'set "ODMDONTSETPYCACHE=1"',
    // matplotlib tanpa layar: backend bawaan tkagg membuat "compute_statistics" OpenSfM gagal pada proses latar
    // (uji CI ODM 3.6.2) → statistik hilang → laporan PDF ODM gagal. Agg hanya menulis gambar ke berkas.
    'set "MPLBACKEND=Agg"',
    pycache ? `set "PYTHONPYCACHEPREFIX=${String(pycache).replace(/%/g, '%%')}"` : 'rem',
    'if exist "exitcode.tmp" del /q "exitcode.tmp"',
    '>>"odm.log" echo [MineGeo] mulai %DATE% %TIME%',
    `call ${batArg(od + '\\win32env.bat')}`,
    `start "" /b /wait /belownormal python -X utf8 ${batArg(od + '\\run.py')} ${args.map(batArg).join(' ')} >>"odm.log" 2>&1`,
    'set "RC=%ERRORLEVEL%"',
    '>>"odm.log" echo [MineGeo] selesai kode %RC% %DATE% %TIME%',
    '>"exitcode.tmp" echo %RC%',
    'move /y "exitcode.tmp" "exitcode.txt" >nul',
    'endlocal',
    ''
  ].join('\r\n');
}
// Linux / macOS (ODM asli dari sumber, juga ODM tiruan untuk uji): python3 run.py, nice 10
function jobScriptSh({ odmDir, args, python = 'python3' }) {
  const od = String(odmDir).replace(/\/+$/, '');
  return [
    '#!/bin/sh',
    'cd "$(dirname "$0")"',
    'rm -f exitcode.tmp',
    'export MPLBACKEND=Agg',
    'echo "[MineGeo] mulai $(date)" >> odm.log',
    `nice -n 10 ${shArg(python)} ${shArg(od + '/run.py')} ${args.map(shArg).join(' ')} >> odm.log 2>&1`,
    'RC=$?',
    'echo "[MineGeo] selesai kode $RC $(date)" >> odm.log',
    'echo $RC > exitcode.tmp && mv -f exitcode.tmp exitcode.txt',
    ''
  ].join('\n');
}

// ---------- pembaca log ODM (bertahap, per potongan teks) ----------
const ANSI = /\x1b\[[0-9;]*m/g;
function createLogParser() {
  const s = { stage: null, done: new Set(), skipped: new Set(), errors: [], warnings: 0, lines: 0, finished: false, started: false, images: null, rerunFrom: null, tail: [] };
  let rest = '';
  function line(l) {
    l = l.replace(ANSI, '').replace(/\r$/, '');
    if (!l.trim()) return;
    s.lines++;
    s.tail.push(l); if (s.tail.length > 400) s.tail.splice(0, s.tail.length - 300);
    let m;
    if ((m = /\[INFO\]\s+Running (\S+) stage/.exec(l))) { s.stage = m[1]; s.started = true; return; }
    if ((m = /\[INFO\]\s+Finished (\S+) stage/.exec(l))) { s.done.add(m[1]); return; }
    if ((m = /\[INFO\]\s+Rerunning from: (\S+)/.exec(l))) { s.rerunFrom = m[1]; return; }
    if (/\[MineGeo\] mulai/.test(l)) { s.finished = false; s.errors = []; return; }   // lanjutan: galat sebelumnya tidak berlaku
    if (/\[INFO\]\s+ODM app finished/.test(l)) { s.finished = true; return; }
    if ((m = /\[INFO\]\s+Found (\d+) usable images/.exec(l))) { s.images = +m[1]; return; }
    if (/\[ERROR\]|\[EXCEPTION\]|Traceback \(most recent call last\)|Child returned \d+/.test(l)) { s.errors.push(l.trim()); if (s.errors.length > 30) s.errors.shift(); return; }
    if (/\[WARNING\]/.test(l)) s.warnings++;
  }
  return {
    push(text) {
      const parts = (rest + text).split('\n');
      rest = parts.pop();
      for (const p of parts) line(p);
      return this;
    },
    end() { if (rest) { line(rest); rest = ''; } return this; },
    state() { return progressOf(s); },
    raw: s
  };
}
// progres keseluruhan 0..100 dari tahap yang sudah selesai (bobot) + setengah bobot tahap berjalan
function progressOf(s, opts = {}) {
  const skip = new Set(opts.skip || []);
  const act = STAGES.filter(t => !skip.has(t.id));
  const total = act.reduce((a, t) => a + t.w, 0);
  const cur = s.stage ? STAGE_IDX[s.stage] ?? -1 : -1;
  let got = 0;
  for (const t of act) {
    if (s.finished || s.done.has(t.id) || (cur >= 0 && t.i < cur)) got += t.w;
    else if (t.i === cur) got += t.w * 0.4;
  }
  const st = s.stage ? STAGES[STAGE_IDX[s.stage]] : null;
  return {
    stage: s.stage, stageLabel: st ? st.label : '', stageIdx: cur, pct: s.finished ? 100 : Math.min(99, Math.round(got / total * 1000) / 10),
    done: [...s.done], errors: s.errors.slice(-12), warnings: s.warnings, finished: s.finished, started: s.started, images: s.images, lines: s.lines
  };
}

// ---------- status job ----------
// f: { exitCode: null|number, cancelled: bool, pid: null|{pid}, alive: bool, preparing: bool }
// f.late: lateStageFailure(log) — kode keluar ≠ 0 hanya karena tahap sesudah ortofoto
function resolveStatus(f) {
  if (f.preparing) return 'menyiapkan';
  if (f.exitCode !== null && f.exitCode !== undefined && f.exitCode !== '') return +f.exitCode === 0 || f.late ? 'selesai' : 'gagal';
  if (f.cancelled) return 'dibatalkan';
  if (f.pid && f.alive) return 'berjalan';
  if (f.pid) return 'terputus';
  return 'siap';
}
// ODM berhenti dengan galat SETELAH tahap ortofoto selesai (tahap laporan PDF / penyelesaian) → ortofoto, DSM/DTM &
// awan titik sudah lengkap ditulis. Contoh nyata (ODM 3.6.2 Windows): odm_report gagal "OpenSfM stats are missing" →
// AttributeError. Hasil utama tetap sah: status selesai dengan peringatan, bukan gagal.
function lateStageFailure(s) {
  if (!s || !s.stage || !s.done || !s.done.has('odm_orthophoto')) return false;
  const i = STAGE_IDX[s.stage];
  return i !== undefined && i > STAGE_IDX.odm_orthophoto && !s.done.has(s.stage);
}
const LATE_FAIL_NOTE = 'Laporan PDF ODM tidak dapat dibuat (galat di dalam ODM) — ortofoto, DSM/DTM dan awan titik lengkap dan bisa dipakai';
const STATUS_LABEL = { menyiapkan: 'Menyiapkan foto…', siap: 'Siap diproses', berjalan: 'Sedang diproses', selesai: 'Selesai', gagal: 'Gagal', dibatalkan: 'Dihentikan', terputus: 'Terputus' };
function parseExitCode(text) { const m = /-?\d+/.exec(String(text || '')); return m ? +m[0] : null; }

// ---------- diagnosa galat (saran perbaikan dari ekor log) ----------
const HINTS = [
  [/MemoryError|std::bad_alloc|Cannot allocate memory|out of memory|0xC0000017|3221225495/i, 'Memori (RAM) habis — pilih preset lebih rendah, kurangi jumlah thread, atau tutup aplikasi lain.'],
  [/No space left on device|Errno 28|There is not enough space/i, 'Ruang disk habis — kosongkan disk tempat folder proyek lalu Lanjutkan.'],
  [/Not enough supported images|No images found|found 0 usable images|Not enough images/i, 'Foto tidak cukup / tidak didukung — minimal 5 foto JPG/TIF yang saling bertampalan.'],
  [/Reconstruction could not be generated|The program could not process this dataset|not enough overlap|Cannot find any reconstruction/i, 'Foto tidak dapat diselaraskan — periksa tampalan (overlap) foto (disarankan ≥ 70 % depan, ≥ 60 % samping) dan foto buram.'],
  [/gcp/i, 'Periksa berkas GCP (format gcp_list.txt, nama foto, sistem koordinat).'],
  [/3221225477|0xC0000005|Access violation|segmentation fault/i, 'Salah satu alat ODM berhenti mendadak (akses memori). Coba Lanjutkan; bila berulang, pilih preset lebih rendah.'],
  [/Permission denied|Access is denied|PermissionError/i, 'Akses berkas ditolak — pastikan folder proyek tidak terbuka di aplikasi lain / tidak diblokir antivirus.'],
  [/CUDA|cudaError|GPU/i, 'Masalah GPU — ODM otomatis memakai CPU bila GPU tidak tersedia; bila galat berulang, perbarui driver kartu grafis.']
];
function diagnose(lines) {
  const txt = (lines || []).join('\n');
  const out = [];
  for (const [re, msg] of HINTS) if (re.test(txt) && !out.includes(msg)) out.push(msg);
  return out;
}

// ---------- hasil ODM ----------
const OUTPUTS = [
  { kind: 'ortho', rel: 'odm_orthophoto/odm_orthophoto.tif', label: 'Ortofoto (GeoTIFF)' },
  { kind: 'dsm', rel: 'odm_dem/dsm.tif', label: 'DSM — permukaan (GeoTIFF)' },
  { kind: 'dtm', rel: 'odm_dem/dtm.tif', label: 'DTM — tanah (GeoTIFF)' },
  { kind: 'laz', rel: 'odm_georeferencing/odm_georeferenced_model.laz', label: 'Awan titik (LAZ)' },
  { kind: 'report', rel: 'odm_report/report.pdf', label: 'Laporan kualitas (PDF)' },
  { kind: 'model', rel: 'odm_texturing/odm_textured_model_geo.obj', label: 'Model 3D bertekstur (OBJ)' }
];
// exists(rel) → bool / { size }; hasil: daftar keluaran yang ada
function findOutputs(exists) {
  const out = [];
  for (const o of OUTPUTS) { const e = exists(o.rel); if (e) out.push({ ...o, size: typeof e === 'object' ? e.size : undefined }); }
  return out;
}

// ---------- CRS ----------
// "WGS84 UTM 50S" | "EPSG:32750" | "+proj=utm +zone=50 +south …" → { zone, south, epsg, text }
function parseSrsHeader(line) {
  const t = String(line || '').trim();
  let m;
  if ((m = /^WGS84\s+UTM\s+(\d{1,2})\s*([NS])/i.exec(t))) { const z = +m[1], s = m[2].toUpperCase() === 'S'; return { zone: z, south: s, epsg: (s ? 32700 : 32600) + z, text: t }; }
  if ((m = /^EPSG:(\d+)/i.exec(t))) { const e = +m[1]; if ((e > 32600 && e <= 32660) || (e > 32700 && e <= 32760)) return { zone: e % 100, south: e > 32700, epsg: e, text: t }; return { zone: null, south: null, epsg: e, text: t }; }
  if (/\+proj=utm/.test(t)) { const z = +((/\+zone=(\d+)/.exec(t) || [])[1]); const s = /\+south/.test(t); return { zone: z || null, south: z ? s : null, epsg: z && /WGS84|\+ellps=WGS84|\+datum=WGS84/i.test(t) ? (s ? 32700 : 32600) + z : null, text: t }; }
  return t ? { zone: null, south: null, epsg: null, text: t } : null;
}
// EPSG dari GeoKey GeoTIFF (ProjectedCSTypeGeoKey 3072)
function utmFromEpsg(e) { e = +e; return (e > 32600 && e <= 32660) || (e > 32700 && e <= 32760) ? { zone: e % 100, south: e > 32700, epsg: e } : null; }

// ---------- GCP (gcp_list.txt ODM) ----------
// baris 1: CRS; berikutnya: geo_x geo_y geo_z im_x im_y nama_foto [nama_gcp]
function parseGcp(text, photoNames) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  let i = 0; while (i < lines.length && (!lines[i].trim() || lines[i].trim().startsWith('#'))) i++;
  // baris pertama yang berupa data (angka di depan) berarti baris CRS tidak ada
  const first = (lines[i] || '').trim().split(/\s+/);
  const noHeader = first.length >= 6 && first.slice(0, 5).every(x => isFinite(+x));
  const crs = noHeader ? null : parseSrsHeader(lines[i] || '');
  if (noHeader) i--;
  const rows = [], errors = [];
  const names = photoNames ? new Set([...photoNames].map(n => String(n).toLowerCase())) : null;
  for (let k = i + 1; k < lines.length; k++) {
    const l = lines[k].trim(); if (!l || l.startsWith('#')) continue;
    const p = l.split(/\s+/);
    if (p.length < 6) { errors.push(`baris ${k + 1}: kolom kurang (perlu x y z px py foto)`); continue; }
    const v = p.slice(0, 5).map(Number);
    if (v.some(x => !isFinite(x))) { errors.push(`baris ${k + 1}: angka tidak valid`); continue; }
    const img = p[5];
    if (names && !names.has(img.toLowerCase())) errors.push(`baris ${k + 1}: foto ${img} tidak ada di folder foto`);
    rows.push({ x: v[0], y: v[1], z: v[2], px: v[3], py: v[4], img, label: p[6] || '' });
  }
  if (!crs || !crs.text) errors.unshift('baris pertama harus sistem koordinat (mis. "WGS84 UTM 50S" atau "EPSG:32750")');
  const gcps = new Set(rows.map(r => r.label || `${r.x},${r.y},${r.z}`));
  return { crs, rows, errors, points: gcps.size };
}

// ---------- ringkasan foto ----------
// list: [{ name, size, exif: { lat, lon, alt, make, model, w, h, focal35 } }], toUTM(lat, lon, zone?) → [x, y, zone]
function summarizePhotos(list, toUTM) {
  const n = list.length, bytes = list.reduce((a, p) => a + (p.size || 0), 0);
  const gps = list.filter(p => p.exif && isFinite(p.exif.lat) && isFinite(p.exif.lon) && !(p.exif.lat === 0 && p.exif.lon === 0));
  const cams = {};
  for (const p of list) { const k = [p.exif?.make, p.exif?.model].filter(Boolean).join(' ') || '?'; cams[k] = (cams[k] || 0) + 1; }
  const mp = list.map(p => p.exif && p.exif.w && p.exif.h ? p.exif.w * p.exif.h / 1e6 : 0).filter(Boolean);
  const out = { n, bytes, gps: gps.length, cameras: cams, megapixels: mp.length ? Math.round(mp.reduce((a, b) => a + b, 0) / mp.length * 10) / 10 : null, alt: null, area: null, pts: [], zone: null, warnings: [] };
  if (gps.length) {
    const alts = gps.map(p => p.exif.alt).filter(isFinite);
    if (alts.length) out.alt = [Math.min(...alts), Math.max(...alts)];
    if (toUTM) {
      const z0 = toUTM(gps[0].exif.lat, gps[0].exif.lon)[2];
      out.zone = { zone: z0, south: gps[0].exif.lat < 0 };
      out.pts = gps.map(p => { const u = toUTM(p.exif.lat, p.exif.lon, z0); return [u[0], u[1], p.name]; });
      out.area = hullArea(out.pts);
    }
  }
  if (n < 5) out.warnings.push('Minimal 5 foto; disarankan puluhan foto yang saling bertampalan.');
  if (gps.length === 0 && n) out.warnings.push('Foto tidak memiliki koordinat GPS — hasil tidak bergeoreferensi kecuali memakai berkas GCP.');
  else if (gps.length < n) out.warnings.push(`${n - gps.length} foto tanpa GPS.`);
  if (Object.keys(cams).length > 1) out.warnings.push('Foto dari lebih dari satu kamera — hasil bisa kurang baik.');
  return out;
}
function hullArea(P) {
  const p = P.map(q => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return 0;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1));
  let a = 0; for (let i = 0; i < h.length; i++) { const u = h[i], v = h[(i + 1) % h.length]; a += u[0] * v[1] - v[0] * u[1]; }
  return Math.abs(a) / 2;
}

// ---------- perkiraan kebutuhan ----------
// kasar (pengalaman ODM): RAM tumbuh dengan jumlah foto × megapiksel × kualitas awan titik
function estimateNeeds({ n, megapixels = 20, bytes = 0, preset = 'standar' }) {
  const P = PRESETS[preset] || PRESETS.standar;
  const q = { lowest: 0.25, low: 0.5, medium: 1, high: 2, ultra: 4 }[P.pc] || 1;
  const ram = Math.round((3 + n * (megapixels / 20) * 0.035 * q * (P.fast ? 0.4 : 1)) * 10) / 10;   // GB
  const disk = bytes * (P.fast ? 2.5 : 5) + 1.5e9;                                                // byte
  return { ramGB: ram, diskBytes: Math.round(disk) };
}

// ---------- DEM (grid) → TIN ----------
// g: { w, h, data (Float32Array/Array, baris dari atas), nodata, affine [x0, sx, 0, y0, 0, sy] (pojok piksel) }
// step: ambil tiap step piksel. Hasil { pts: [[x, y, z]], tris: [i, j, k …] (berlawanan jarum jam) }
function demToTin(g, step = 1) {
  const { w, h, data } = g, nd = g.nodata;
  const [x0, sx, , y0, , sy] = g.affine;
  step = Math.max(1, Math.floor(step));
  const cols = [], rows = [];
  for (let c = 0; c < w; c += step) cols.push(c); if (cols[cols.length - 1] !== w - 1 && w > 1) cols.push(w - 1);
  for (let r = 0; r < h; r += step) rows.push(r); if (rows[rows.length - 1] !== h - 1 && h > 1) rows.push(h - 1);
  const gw = cols.length, gh = rows.length;
  const idx = new Int32Array(gw * gh).fill(-1);
  const pts = [];
  const bad = (z) => !isFinite(z) || (nd !== null && nd !== undefined && Math.abs(z - nd) < 1e-6) || z < -10000 || z > 100000;
  for (let j = 0; j < gh; j++) {
    const r = rows[j], y = y0 + (r + 0.5) * sy;
    for (let i = 0; i < gw; i++) {
      const c = cols[i], z = +data[r * w + c];
      if (bad(z)) continue;
      idx[j * gw + i] = pts.length;
      pts.push([x0 + (c + 0.5) * sx, y, z]);
    }
  }
  const flip = sx * sy > 0;   // utara di bawah → balik urutan agar tetap berlawanan jarum jam
  const tris = [];
  const T = (a, b, c) => { if (flip) tris.push(a, c, b); else tris.push(a, b, c); };
  for (let j = 0; j + 1 < gh; j++) for (let i = 0; i + 1 < gw; i++) {
    // urutan berlawanan jarum jam (sy < 0): kiri-atas, kiri-bawah, kanan-bawah, kanan-atas
    const a = idx[j * gw + i], c = idx[(j + 1) * gw + i], d = idx[(j + 1) * gw + i + 1], b = idx[j * gw + i + 1];
    const ok = (a >= 0) + (b >= 0) + (c >= 0) + (d >= 0);
    if (ok === 4) {
      if (Math.abs(pts[a][2] - pts[d][2]) <= Math.abs(pts[b][2] - pts[c][2])) { T(a, c, d); T(a, d, b); }
      else { T(a, c, b); T(b, c, d); }
    } else if (ok === 3) {
      const q = [a, c, d, b].filter(v => v >= 0); T(q[0], q[1], q[2]);
    }
  }
  return { pts, tris, cols: gw, rows: gh, spacing: [Math.abs(sx) * step, Math.abs(sy) * step] };
}
// langkah sampel agar jumlah titik ≤ maxPts (perkiraan dari jumlah piksel bernilai)
function demStep(validPixels, maxPts) { return Math.max(1, Math.ceil(Math.sqrt(Math.max(1, validPixels) / Math.max(1000, maxPts)))); }

module.exports = {
  ODM_PKG, STAGES, PRESETS, QUALITY, safeName, buildArgs, batArg, shArg, JOB_FILES, jobScriptWin, jobScriptSh,
  createLogParser, progressOf, resolveStatus, lateStageFailure, LATE_FAIL_NOTE, STATUS_LABEL, parseExitCode, diagnose, OUTPUTS, findOutputs,
  parseSrsHeader, utmFromEpsg, parseGcp, summarizePhotos, hullArea, estimateNeeds, demToTin, demStep
};
