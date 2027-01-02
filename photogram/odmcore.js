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
// tingkat ketelitian ala Agisoft (Accuracy / Quality) → nilai ODM & skala foto yang dipakai
const QUALITY_LABEL = { ultra: 'Sangat tinggi', high: 'Tinggi', medium: 'Sedang', low: 'Rendah', lowest: 'Sangat rendah' };
// beban komputer: bagian CPU & RAM yang boleh dipakai (dihitung ulang per tahap oleh minegeo_odm.py)
const BEBAN = { hemat: { label: 'Hemat (komputer tetap ringan, paling lama)' }, seimbang: { label: 'Seimbang (disarankan)' }, penuh: { label: 'Penuh (tercepat)' } };

// ---------- pilihan proses (ala Workflow Agisoft) ----------
// opts: preset + pilihan pengguna → { cloud, dsm, dtm, ortho, model3d, feature, pc, orthoRes, demRes, beban }.
// Penyelarasan selalu dikerjakan. cloud = awan titik rapat; tanpa itu ortofoto / DEM dibuat dari titik ikat (--fast-orthophoto).
function procOf(o = {}) {
  const P = PRESETS[o.preset] || PRESETS.standar;
  return {
    cloud: o.cloud ?? !P.fast, dsm: !!(o.dsm ?? P.dsm), dtm: !!(o.dtm ?? P.dtm), ortho: o.ortho ?? true, model3d: !!o.model3d,
    feature: QUALITY.includes(o.feature) ? o.feature : P.feature, pc: QUALITY.includes(o.pc) ? o.pc : P.pc,
    orthoRes: num(o.orthoRes, 0.5, 500, P.ortho), demRes: num(o.demRes, 0.5, 500, P.dem), beban: BEBAN[o.beban] ? o.beban : 'seimbang'
  };
}
// tahap ODM yang dikerjakan untuk pilihan itu → { end: '' | tahap terakhir, skip: [dilewati penjalan MineGeo], off: [tidak dikerjakan sama sekali] }
function stagePlan(o = {}) {
  const c = procOf(o), off = new Set(['split', 'merge']);
  const dem = c.dsm || c.dtm, tex = c.ortho || c.model3d;
  if (!c.cloud) off.add('openmvs');
  if (!dem) off.add('odm_dem');
  if (!c.ortho) off.add('odm_orthophoto');
  const skip = tex ? [] : ['odm_meshing', 'mvs_texturing'];
  for (const s of skip) off.add(s);
  let end = '';
  if (!tex && !dem) end = c.cloud ? 'odm_georeferencing' : 'opensfm';
  if (end) STAGES.forEach(s => { if (s.i > STAGE_IDX[end]) off.add(s.id); });
  if (end === 'opensfm') skip.length = 0;
  return { end, skip, off: [...off] };
}

// nama proyek ODM = nama folder; hanya huruf/angka/_/- agar aman di semua alat ODM
function safeName(s) {
  const n = String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return n || 'proyek';
}
const num = (v, lo, hi, def) => { const x = +v; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def; };

// o: { name, projectRoot, preset, dsm, dtm, orthoRes, demRes, feature, pc, threads, gcpPath, model3d }
function buildArgs(o) {
  const c = procOf(o), plan = stagePlan(o);
  if (!o.projectRoot) throw new Error('Folder proyek belum ditentukan');
  const name = safeName(o.name);
  if (name !== o.name) throw new Error('Nama proyek tidak valid: ' + o.name);
  const a = ['--project-path', String(o.projectRoot).replace(/[\\/]+$/, '')];
  if (!c.cloud) a.push('--fast-orthophoto');
  a.push('--feature-quality', c.feature, '--pc-quality', c.pc);
  if (c.dsm) a.push('--dsm');
  if (c.dtm) a.push('--dtm');
  if (c.dsm || c.dtm) a.push('--dem-resolution', String(c.demRes));
  a.push('--orthophoto-resolution', String(c.orthoRes));
  if (!c.ortho) a.push('--skip-orthophoto');
  if (!c.model3d && c.cloud) a.push('--skip-3dmodel');   // model 3D bertekstur tidak dipakai MineGeo → lebih cepat
  if (plan.end) a.push('--end-with', plan.end);
  a.push('--cog');                                       // GeoTIFF dengan overview → cepat dibuka di MineGeo
  if (o.threads) a.push('--max-concurrency', String(Math.round(num(o.threads, 1, 256, 1))));
  if (o.gcpPath) a.push('--gcp', String(o.gcpPath));
  if (o.geoPath) a.push('--geo', String(o.geoPath));      // posisi foto hasil pengaturan referensi (WGS84 UTM, tinggi keluaran)
  if (o.forceGps) a.push('--force-gps');                  // RTK / PPK: posisi foto ikut perataan berkas walau ada GCP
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
// cfg = berkas pengaturan penjalan (run.json) → minegeo_odm.py (di folder job) menjalankan & mengawasi ODM; tanpa cfg: run.py langsung.
function jobScriptWin({ odmDir, args, pycache, cfg }) {
  const od = String(odmDir).replace(/[\\/]+$/, ''), prog = cfg ? `"%~dp0minegeo_odm.py" ${batArg(cfg)}` : batArg(od + '\\run.py');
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
    `start "" /b /wait /belownormal python -X utf8 ${prog} ${args.map(batArg).join(' ')} >>"odm.log" 2>&1`,
    'set "RC=%ERRORLEVEL%"',
    '>>"odm.log" echo [MineGeo] selesai kode %RC% %DATE% %TIME%',
    '>"exitcode.tmp" echo %RC%',
    'move /y "exitcode.tmp" "exitcode.txt" >nul',
    'endlocal',
    ''
  ].join('\r\n');
}
// Linux / macOS (ODM asli dari sumber, juga ODM tiruan untuk uji): python3 run.py, nice 10
function jobScriptSh({ odmDir, args, python = 'python3', cfg }) {
  const od = String(odmDir).replace(/\/+$/, ''), prog = cfg ? `-X utf8 ./minegeo_odm.py ${shArg(cfg)}` : shArg(od + '/run.py');
  return [
    '#!/bin/sh',
    'cd "$(dirname "$0")"',
    'rm -f exitcode.tmp',
    'export MPLBACKEND=Agg',
    'echo "[MineGeo] mulai $(date)" >> odm.log',
    `nice -n 10 ${shArg(python)} ${prog} ${args.map(shArg).join(' ')} >> odm.log 2>&1`,
    'RC=$?',
    'echo "[MineGeo] selesai kode $RC $(date)" >> odm.log',
    'echo $RC > exitcode.tmp && mv -f exitcode.tmp exitcode.txt',
    ''
  ].join('\n');
}

// ---------- pembaca log ODM (bertahap, per potongan teks) ----------
const ANSI = /\x1b\[[0-9;]*m/g;
function createLogParser() {
  const s = { stage: null, done: new Set(), skipped: new Set(), errors: [], warnings: 0, lines: 0, finished: false, started: false, images: null, rerunFrom: null, retry: 0, notes: [], tail: [] };
  let rest = '';
  function line(l) {
    l = l.replace(ANSI, '').replace(/\r$/, '');
    if (!l.trim()) return;
    s.lines++;
    s.tail.push(l); if (s.tail.length > 400) s.tail.splice(0, s.tail.length - 300);
    let m;
    if ((m = /\[INFO\]\s+Running (\S+) stage/.exec(l))) { s.stage = m[1]; s.started = true; return; }
    if ((m = /\[INFO\]\s+Finished (\S+) stage/.exec(l))) { if (!s.skipped.has(m[1])) s.done.add(m[1]); return; }
    if ((m = /\[INFO\]\s+Rerunning from: (\S+)/.exec(l))) { s.rerunFrom = m[1]; return; }
    if ((m = /\[MineGeo\] (.*)/.exec(l))) {
      const t = m[1];
      // proses baru / percobaan ulang otomatis: ODM mencetak lagi semua tahap dari awal → centang & galat lama tidak berlaku
      if (/^mulai/.test(t)) { s.finished = false; s.errors = []; s.done.clear(); s.skipped.clear(); s.stage = null; s.retry = 0; s.notes = []; }
      else if (/^RAM habis pada tahap/.test(t)) { s.errors = []; s.done.clear(); s.skipped.clear(); s.retry++; s.notes.push(t); }
      else if ((m = /^lewati (\S+)/.exec(t))) s.skipped.add(m[1]);
      else if (/^RAM (tidak cukup|tetap tidak cukup)|setengah resolusi|cara hemat RAM/.test(t)) s.notes.push(t);
      if (s.notes.length > 20) s.notes.shift();
      return;
    }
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
    state(opts) { return progressOf(s, opts); },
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
    done: [...s.done], retry: s.retry, notes: s.notes.slice(-4), errors: s.errors.slice(-12), warnings: s.warnings, finished: s.finished, started: s.started, images: s.images, lines: s.lines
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
  if (!s || !s.stage || !s.done || !(s.done.has('odm_orthophoto') || (s.skipped && s.skipped.has('odm_orthophoto')))) return false;
  const i = STAGE_IDX[s.stage];
  return i !== undefined && i > STAGE_IDX.odm_orthophoto && !s.done.has(s.stage);
}
const LATE_FAIL_NOTE = 'Laporan PDF ODM tidak dapat dibuat (galat di dalam ODM) — ortofoto, DSM/DTM dan awan titik lengkap dan bisa dipakai';
const STATUS_LABEL = { menyiapkan: 'Menyiapkan foto…', siap: 'Siap diproses', berjalan: 'Sedang diproses', selesai: 'Selesai', gagal: 'Gagal', dibatalkan: 'Dihentikan', terputus: 'Terputus' };
function parseExitCode(text) { const m = /-?\d+/.exec(String(text || '')); return m ? +m[0] : null; }

// ---------- diagnosa galat (saran perbaikan dari ekor log) ----------
const HINTS = [
  [/No space left on device|Errno 28|There is not enough space/i, 'Ruang disk habis — kosongkan disk tempat folder proyek lalu Lanjutkan.'],
  [/Not enough supported images|No images found|found 0 usable images|Not enough images/i, 'Foto tidak cukup / tidak didukung — minimal 5 foto JPG/TIF yang saling bertampalan.'],
  [/Reconstruction could not be generated|The program could not process this dataset|not enough overlap|Cannot find any reconstruction/i, 'Foto tidak dapat diselaraskan — periksa tampalan (overlap) foto (disarankan ≥ 70 % depan, ≥ 60 % samping) dan foto buram.'],
  [/gcp/i, 'Periksa berkas GCP (format gcp_list.txt, nama foto, sistem koordinat).'],
  [/3221225477|0xC0000005|Access violation|segmentation fault/i, 'Salah satu alat ODM berhenti mendadak (akses memori). Coba Lanjutkan; bila berulang, pilih preset lebih rendah.'],
  [/Permission denied|Access is denied|PermissionError/i, 'Akses berkas ditolak — pastikan folder proyek tidak terbuka di aplikasi lain / tidak diblokir antivirus.'],
  [/CUDA|cudaError|GPU/i, 'Masalah GPU — ODM otomatis memakai CPU bila GPU tidak tersedia; bila galat berulang, perbarui driver kartu grafis.']
];
const MEM_RE = /MemoryError|bad_alloc|bad allocation|Cannot allocate|Unable to allocate|out ?of ?memory|Insufficient memory|not enough memory|WinError 1455|paging file is too small|0xC0000017|3221225495|3221226505|Child returned 137|\[MineGeo\] RAM tetap tidak cukup/i;
const MEM_HINT = 'Memori (RAM) tidak cukup walau beban sudah diturunkan otomatis. Tutup aplikasi lain, buka "Atur proses…" lalu pilih beban Hemat, kualitas awan titik lebih rendah atau resolusi lebih kasar, kemudian Lanjutkan — tahap yang sudah selesai tidak diulang.';
function diagnose(lines) {
  // hanya proses TERAKHIR (log dilanjutkan di berkas yang sama), dan tanpa baris informasi: ODM selalu mencetak
  // semua opsinya ("[INFO] gcp: None", "[INFO] no_gpu: False") — itu bukan galat
  const all = (lines || []).map(l => String(l).replace(ANSI, ''));
  let from = 0; all.forEach((l, i) => { if (/\[MineGeo\] mulai/.test(l)) from = i; });
  const txt = all.slice(from).filter(l => !/^\s*\[INFO\]|\s(INFO|DEBUG): /.test(l)).join('\n');
  const out = [];
  // RAM habis menimbulkan galat ikutan (mis. "periksa tampalan foto" karena fitur sebagian foto hilang) → hanya sebab aslinya yang ditampilkan
  if (MEM_RE.test(txt)) return [MEM_HINT];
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
  out.far = farPhotos(out.pts);
  if (out.far.length) out.warnings.push(`${out.far.length} foto berada jauh dari yang lain (mis. ${out.far.slice(0, 3).join(', ')}) — sebaiknya tidak diikutkan: area hasil dan kebutuhan RAM membengkak.`);
  if (Object.keys(cams).length > 1) out.warnings.push('Foto dari lebih dari satu kamera — hasil bisa kurang baik.');
  return out;
}
// foto yang posisinya terpencil jauh dari kumpulan foto (salah folder / GPS ngawur): jarak ke tetangga ke-3 terdekat jauh di atas yang lazim
function farPhotos(pts) {
  const n = pts.length; if (n < 8) return [];
  const mx = [...pts].map(p => p[0]).sort((a, b) => a - b)[n >> 1], my = [...pts].map(p => p[1]).sort((a, b) => a - b)[n >> 1];
  const d = pts.map(p => Math.hypot(p[0] - mx, p[1] - my)), q = [...d].sort((a, b) => a - b)[Math.floor(n * 0.75)];
  const lim = Math.max(500, 5 * q);
  return pts.filter((_, i) => d[i] > lim).map(p => p[2]);
}
// kelompok foto per lokasi pemotretan: foto yang jaraknya ≤ gap dianggap satu lokasi (berantai). gap otomatis dari jarak antar-foto yang lazim.
// pts: [[x, y, nama], …] → [{ n, names, box: [x0, y0, x1, y1] }] terurut dari yang terbanyak
function photoAreas(pts, gap) {
  const n = (pts || []).length; if (!n) return [];
  const grid = (c) => { const G = new Map(); pts.forEach((p, i) => { const k = Math.floor(p[0] / c) + ',' + Math.floor(p[1] / c); (G.get(k) || G.set(k, []).get(k)).push(i); }); return G; };
  const near = (G, c, i) => { const x = Math.floor(pts[i][0] / c), y = Math.floor(pts[i][1] / c), o = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) o.push(...(G.get((x + a) + ',' + (y + b)) || [])); return o; };
  const d = (i, j) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
  if (!gap) {
    const G = grid(500), nn = pts.map((_, i) => { let m = 500; for (const j of near(G, 500, i)) if (j !== i) m = Math.min(m, d(i, j)); return m; }).filter(v => v < 500).sort((a, b) => a - b);
    gap = Math.max(120, Math.min(500, 8 * (nn[nn.length >> 1] || 0)));
  }
  const G = grid(gap), seen = new Uint8Array(n), out = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const q = [i], names = []; seen[i] = 1; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    while (q.length) {
      const k = q.pop(), p = pts[k]; names.push(p[2]); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
      for (const j of near(G, gap, k)) if (!seen[j] && d(k, j) <= gap) { seen[j] = 1; q.push(j); }
    }
    out.push({ n: names.length, names, box: [x0, y0, x1, y1] });
  }
  return out.sort((a, b) => b.n - a.n);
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
function estimateNeeds({ n, megapixels = 20, bytes = 0, preset = 'standar', ...o }) {
  const c = procOf({ preset, ...o }), P = { fast: !c.cloud };
  const q = { lowest: 0.25, low: 0.5, medium: 1, high: 2, ultra: 4 }[c.pc] || 1;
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
    const r = rows[j], y = g.ys ? g.ys[r] : y0 + (r + 0.5) * sy;   // xs / ys: letak tepat tiap kolom / baris (sampel tidak serentang)
    for (let i = 0; i < gw; i++) {
      const c = cols[i], z = +data[r * w + c];
      if (bad(z)) continue;
      idx[j * gw + i] = pts.length;
      pts.push([g.xs ? g.xs[c] : x0 + (c + 0.5) * sx, y, z]);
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


// ======================================================================
// Ruang kerja (tampilan bergaya Metashape): posisi foto, hasil OpenSfM, kualitas foto, GCP di foto
// ======================================================================

// ---------- geodesi: lintang/bujur/tinggi (WGS84) ↔ ECEF ↔ ENU (koordinat topocentric OpenSfM) ----------
const WA = 6378137, WF = 1 / 298.257223563, WE2 = WF * (2 - WF), D2R = Math.PI / 180;
function llaToEcef(lat, lon, alt = 0) {
  const p = lat * D2R, l = lon * D2R, N = WA / Math.sqrt(1 - WE2 * Math.sin(p) ** 2);
  return [(N + alt) * Math.cos(p) * Math.cos(l), (N + alt) * Math.cos(p) * Math.sin(l), (N * (1 - WE2) + alt) * Math.sin(p)];
}
function ecefToLla(x, y, z) {
  const l = Math.atan2(y, x), r = Math.hypot(x, y);
  let p = Math.atan2(z, r * (1 - WE2)), h = 0;
  for (let i = 0; i < 6; i++) { const N = WA / Math.sqrt(1 - WE2 * Math.sin(p) ** 2); h = r / Math.cos(p) - N; p = Math.atan2(z, r * (1 - WE2 * N / (N + h))); }
  return [p / D2R, l / D2R, h];
}
// ref: { lat, lon, alt } (reference_lla OpenSfM memakai latitude / longitude / altitude)
const refOf = (r) => r ? { lat: +(r.lat ?? r.latitude), lon: +(r.lon ?? r.longitude), alt: +(r.alt ?? r.altitude ?? 0) } : null;
function llaToEnu(lat, lon, alt, ref) {
  ref = refOf(ref);
  const o = llaToEcef(ref.lat, ref.lon, ref.alt), q = llaToEcef(lat, lon, alt || 0);
  const d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], p = ref.lat * D2R, l = ref.lon * D2R;
  const sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
  return [-sl * d[0] + cl * d[1], -sp * cl * d[0] - sp * sl * d[1] + cp * d[2], cp * cl * d[0] + cp * sl * d[1] + sp * d[2]];
}
function enuToLla(e, n, u, ref) {
  ref = refOf(ref);
  const o = llaToEcef(ref.lat, ref.lon, ref.alt), p = ref.lat * D2R, l = ref.lon * D2R;
  const sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
  return ecefToLla(o[0] - sl * e - sp * cl * n + cp * cl * u, o[1] + cl * e - sp * sl * n + cp * sl * u, o[2] + cp * n + sp * u);
}

// ---------- rekonstruksi OpenSfM (opensfm/reconstruction.json) ----------
// vektor rotasi (Rodrigues) → matriks 3×3 baris-utama (dunia → kamera)
function rotVec(r) {
  const [x, y, z] = r || [0, 0, 0], t = Math.hypot(x, y, z);
  if (t < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const k = [x / t, y / t, z / t], c = Math.cos(t), s = Math.sin(t), v = 1 - c;
  return [c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * s, k[0] * k[2] * v + k[1] * s,
    k[1] * k[0] * v + k[2] * s, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * s,
    k[2] * k[0] * v - k[1] * s, k[2] * k[1] * v + k[0] * s, c + k[2] * k[2] * v];
}
// pusat kamera C = −Rᵀ t; arah pandang = baris ke-3 R
function shotCenter(R, t) { return [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]), -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]), -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2])]; }
// data: isi reconstruction.json (array rekonstruksi); ref: isi reference_lla.json (bila ada)
// hasil: { ref, cameras, shots: { nama: { c, R, t, cam } }, points (Float32Array xyz), colors (Uint8Array rgb), nPts, nShots, parts }
function parseReconstruction(data, { ref = null, maxPts = 300000 } = {}) {
  const recs = Array.isArray(data) ? data : data ? [data] : [];
  const out = { ref: refOf(ref || (recs[0] && recs[0].reference_lla) || null), cameras: {}, shots: {}, points: null, colors: null, nPts: 0, nShots: 0, parts: recs.length };
  let total = 0;
  for (const r of recs) total += Object.keys(r.points || {}).length;
  const stride = Math.max(1, Math.ceil(total / Math.max(1, maxPts)));
  const P = [], C = [];
  let k = 0;
  recs.forEach((r, part) => {
    Object.assign(out.cameras, r.cameras || {});
    for (const [name, s] of Object.entries(r.shots || {})) {
      const R = rotVec(s.rotation), t = s.translation || [0, 0, 0];
      out.shots[name] = { c: shotCenter(R, t), R, t, cam: s.camera, part, gps: s.gps_position || null };
    }
    for (const pt of Object.values(r.points || {})) {
      if (k++ % stride) continue;
      const c = pt.coordinates; if (!c) continue;
      P.push(c[0], c[1], c[2]);
      const col = pt.color || [200, 200, 200]; C.push(col[0], col[1], col[2]);
    }
  });
  out.points = Float32Array.from(P); out.colors = Uint8Array.from(C);
  out.nPts = total; out.nShots = Object.keys(out.shots).length;
  return out;
}
// proyeksikan titik X (koordinat rekonstruksi) ke foto → [px, py] (piksel foto asli) atau null (di belakang kamera)
function projectPoint(X, shot, cam) {
  if (!shot || !cam) return null;
  const R = shot.R, t = shot.t;
  const xc = R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + t[0], yc = R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + t[1], zc = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
  if (zc <= 1e-9) return null;
  const x = xc / zc, y = yc / zc, r2 = x * x + y * y, w = +cam.width, h = +cam.height, S = Math.max(w, h);
  const type = cam.projection_type || 'perspective';
  let u, v;
  if (type === 'brown') {
    const rad = 1 + (cam.k1 || 0) * r2 + (cam.k2 || 0) * r2 * r2 + (cam.k3 || 0) * r2 ** 3, p1 = cam.p1 || 0, p2 = cam.p2 || 0;
    const xd = x * rad + 2 * p1 * x * y + p2 * (r2 + 2 * x * x), yd = y * rad + p1 * (r2 + 2 * y * y) + 2 * p2 * x * y;
    u = (cam.focal_x || cam.focal) * xd + (cam.c_x || 0); v = (cam.focal_y || cam.focal_x || cam.focal) * yd + (cam.c_y || 0);
  } else if (type === 'fisheye') {
    const r = Math.sqrt(r2), th = Math.atan(r), d = 1 + (cam.k1 || 0) * th * th + (cam.k2 || 0) * th ** 4, sc = r > 1e-12 ? th * d / r : 1;
    u = cam.focal * sc * x; v = cam.focal * sc * y;
  } else if (type === 'perspective' || type === 'simple_radial' || type === 'radial') {
    const d = 1 + (cam.k1 || 0) * r2 + (cam.k2 || 0) * r2 * r2;
    u = (cam.focal || cam.focal_x) * d * x; v = (cam.focal || cam.focal_y || cam.focal_x) * d * y;
  } else return null;
  const px = u * S + w / 2 - 0.5, py = v * S + h / 2 - 0.5;
  return [px, py, px >= 0 && py >= 0 && px < w && py < h];
}

// ---------- penanda GCP ala Metashape: kamera EXIF, sinar piksel, triangulasi & galat penanda ----------
// distorsi lensa OpenSfM: koordinat ternormalisasi (x, y) = (X/Z, Y/Z) → (u, v) dalam satuan max(lebar, tinggi), terhadap pusat foto
function distortN(x, y, cam) {
  const r2 = x * x + y * y, type = cam.projection_type || 'perspective';
  if (type === 'brown') {
    const rad = 1 + (cam.k1 || 0) * r2 + (cam.k2 || 0) * r2 * r2 + (cam.k3 || 0) * r2 ** 3, p1 = cam.p1 || 0, p2 = cam.p2 || 0;
    const xd = x * rad + 2 * p1 * x * y + p2 * (r2 + 2 * x * x), yd = y * rad + p1 * (r2 + 2 * y * y) + 2 * p2 * x * y;
    return [(cam.focal_x || cam.focal) * xd + (cam.c_x || 0), (cam.focal_y || cam.focal_x || cam.focal) * yd + (cam.c_y || 0)];
  }
  if (type === 'fisheye') {
    const r = Math.sqrt(r2), th = Math.atan(r), d = 1 + (cam.k1 || 0) * th * th + (cam.k2 || 0) * th ** 4, sc = r > 1e-12 ? th * d / r : 1;
    return [cam.focal * sc * x, cam.focal * sc * y];
  }
  if (type === 'perspective' || type === 'simple_radial' || type === 'radial') {
    const d = 1 + (cam.k1 || 0) * r2 + (cam.k2 || 0) * r2 * r2;
    return [(cam.focal || cam.focal_x) * d * x, (cam.focal || cam.focal_y || cam.focal_x) * d * y];
  }
  return null;
}
// kebalikan distortN (Newton, Jacobian numerik) → (x, y) ternormalisasi
function undistortN(u, v, cam) {
  const f0 = cam.focal || cam.focal_x || 1;
  let x = (u - (cam.c_x || 0)) / f0, y = (v - (cam.c_y || 0)) / (cam.focal_y || f0);
  if (!distortN(x, y, cam)) return null;
  for (let it = 0; it < 30; it++) {
    const q = distortN(x, y, cam), ex = q[0] - u, ey = q[1] - v;
    if (Math.abs(ex) + Math.abs(ey) < 1e-15) break;
    const h = 1e-7 * (1 + Math.abs(x) + Math.abs(y));
    const qx = distortN(x + h, y, cam), qy = distortN(x, y + h, cam);
    const a = (qx[0] - q[0]) / h, b = (qy[0] - q[0]) / h, c = (qx[1] - q[1]) / h, d = (qy[1] - q[1]) / h, det = a * d - b * c;
    if (!isFinite(det) || Math.abs(det) < 1e-18) return null;
    let dx = (d * ex - b * ey) / det, dy = (a * ey - c * ex) / det;
    const st = Math.hypot(dx, dy); if (st > 0.5) { dx *= 0.5 / st; dy *= 0.5 / st; }
    x -= dx; y -= dy;
    if (st < 1e-14) break;
  }
  const q = distortN(x, y, cam);
  return q && Math.hypot(q[0] - u, q[1] - v) < 1e-9 ? [x, y] : null;
}
// piksel foto (konvensi projectPoint: pusat piksel 0 di 0) → sinar dunia { c: pusat kamera, d: arah satuan }
function pixelRay(px, py, shot, cam) {
  const w = +cam.width, h = +cam.height, S = Math.max(w, h);
  const n = undistortN((px + 0.5 - w / 2) / S, (py + 0.5 - h / 2) / S, cam); if (!n) return null;
  const R = shot.R, v = [n[0], n[1], 1];
  const d = [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  return { c: shot.c || shotCenter(R, shot.t), d: [d[0] / L, d[1] / L, d[2] / L] };
}
function solve3(A, b) {
  const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
  if (!isFinite(det) || Math.abs(det) < 1e-300) return null;
  const inv = [A[4] * A[8] - A[5] * A[7], A[2] * A[7] - A[1] * A[8], A[1] * A[5] - A[2] * A[4], A[5] * A[6] - A[3] * A[8], A[0] * A[8] - A[2] * A[6], A[2] * A[3] - A[0] * A[5], A[3] * A[7] - A[4] * A[6], A[1] * A[6] - A[0] * A[7], A[0] * A[4] - A[1] * A[3]];
  return [0, 1, 2].map(i => (inv[3 * i] * b[0] + inv[3 * i + 1] * b[1] + inv[3 * i + 2] * b[2]) / det);
}
// titik terdekat ke beberapa sinar (kuadrat terkecil jarak tegak lurus); null bila < 2 sinar atau sinar hampir sejajar
function triangulateRays(rays) {
  if (!rays || rays.length < 2) return null;
  const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], b = [0, 0, 0];
  let maxAng = 0;
  for (const r of rays) {
    const d = r.d;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const m = (i === j ? 1 : 0) - d[i] * d[j]; A[3 * i + j] += m; b[i] += m * r.c[j]; }
    for (const q of rays) maxAng = Math.max(maxAng, Math.acos(Math.max(-1, Math.min(1, d[0] * q.d[0] + d[1] * q.d[1] + d[2] * q.d[2]))));
  }
  if (maxAng < 0.2 * Math.PI / 180) return null;
  return solve3(A, b);
}
// posisi penanda dari penandaan di foto (seperti "estimated" Metashape): sinar → titik awal, lalu Gauss-Newton
// meminimalkan galat reproyeksi (piksel). marks: { foto: [px, py] }; shots / cameras dari parseReconstruction.
// hasil: { X, n, rms (px, RMS galat reproyeksi), per: { foto: px } } atau null (kurang dari 2 foto selaras)
// letak titik (ENU) untuk memperkirakan posisinya di foto lain: ≥ 2 foto → markerSolve; 1 foto → titik pada sinar penanda setinggi P0
// (koordinat yang diketik / perkiraan), atau yang terdekat dengan P0 bila sinarnya hampir mendatar
function markerWhere(marks, shots, cameras, P0) {
  const s = markerSolve(marks, shots, cameras); if (s) return s.X;
  if (!P0) return null;
  for (const [ph, xy] of Object.entries(marks || {})) {
    const h = shots[ph], cam = h && cameras[h.cam]; if (!xy || !cam) continue;
    const r = pixelRay(xy[0], xy[1], h, cam); if (!r) continue;
    const n = Math.hypot(...r.d), t = Math.abs(r.d[2]) > 0.2 * n ? (P0[2] - r.c[2]) / r.d[2] : [0, 1, 2].reduce((a, k) => a + (P0[k] - r.c[k]) * r.d[k], 0) / (n * n);
    if (t > 0) return [0, 1, 2].map(k => r.c[k] + t * r.d[k]);
  }
  return null;
}
function markerSolve(marks, shots, cameras) {
  const obs = [];
  for (const [ph, xy] of Object.entries(marks || {})) {
    const s = shots[ph]; if (!s || !xy) continue;
    const cam = cameras[s.cam]; if (!cam) continue;
    const r = pixelRay(xy[0], xy[1], s, cam); if (r) obs.push({ ph, xy, s, cam, r });
  }
  let X = triangulateRays(obs.map(o => o.r)); if (!X) return null;
  const res = (P) => { const out = []; for (const o of obs) { const q = projectPoint(P, o.s, o.cam); if (!q) return null; out.push(q[0] - o.xy[0], q[1] - o.xy[1]); } return out; };
  let r0 = res(X); if (!r0) return null;
  let e0 = r0.reduce((a, v) => a + v * v, 0), lam = 1e-3;
  for (let it = 0; it < 30; it++) {
    const h = 1e-4 * (1 + Math.abs(X[0]) + Math.abs(X[1]) + Math.abs(X[2])) * 1e-3;
    const J = [0, 1, 2].map(k => { const P = X.slice(); P[k] += h; const r = res(P); return r ? r.map((v, i) => (v - r0[i]) / h) : null; });
    if (J.some(j => !j)) break;
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], g = [0, 0, 0];
    for (let i = 0; i < r0.length; i++) for (let a = 0; a < 3; a++) { g[a] += J[a][i] * r0[i]; for (let b = 0; b < 3; b++) A[3 * a + b] += J[a][i] * J[b][i]; }
    let ok = false;
    for (let tr = 0; tr < 10; tr++) {
      const Ad = A.slice(); for (let a = 0; a < 3; a++) Ad[4 * a] *= 1 + lam;
      const dx = solve3(Ad, g); if (!dx) { lam *= 10; continue; }
      const P = [X[0] - dx[0], X[1] - dx[1], X[2] - dx[2]], r = res(P);
      const e = r ? r.reduce((a, v) => a + v * v, 0) : Infinity;
      if (e < e0) { const de = e0 - e; X = P; r0 = r; e0 = e; lam = Math.max(lam / 4, 1e-9); ok = de > 1e-14 * (1 + e); break; }
      lam *= 10;
    }
    if (!ok) break;
  }
  const per = {};
  obs.forEach((o, i) => { per[o.ph] = Math.hypot(r0[2 * i], r0[2 * i + 1]); });
  return { X, n: obs.length, rms: Math.sqrt(e0 / obs.length), per };
}
// kamera dari EXIF / XMP sebelum foto diselaraskan (perkiraan posisi GCP di foto, seperti Metashape sebelum Align):
// c = pusat kamera (ENU), yaw (° dari utara searah jarum jam), pitch (°; −90 = tegak ke bawah), roll (°), w × h piksel,
// f35 = panjang fokus ekuivalen 35 mm (diagonal 43,27 mm). Hasil { R, t, c, cam } dipakai langsung oleh projectPoint.
function exifCamera({ c, yaw = 0, pitch = -90, roll = 0, w, h, f35 }) {
  if (!c || !(w > 0) || !(h > 0) || !(f35 > 0)) return null;
  const ps = yaw * D2R, th = (isFinite(pitch) ? pitch : -90) * D2R, ph = (roll || 0) * D2R;
  const fw = [Math.cos(th) * Math.sin(ps), Math.cos(th) * Math.cos(ps), Math.sin(th)];
  let r = [Math.cos(ps), -Math.sin(ps), 0];
  let d = [fw[1] * r[2] - fw[2] * r[1], fw[2] * r[0] - fw[0] * r[2], fw[0] * r[1] - fw[1] * r[0]];
  if (ph) { const cr = Math.cos(ph), sr = Math.sin(ph); const r2 = r.map((v, i) => cr * v + sr * d[i]), d2 = d.map((v, i) => cr * v - sr * r[i]); r = r2; d = d2; }
  const R = [...r, ...d, ...fw];
  const t = [0, 1, 2].map(i => -(R[3 * i] * c[0] + R[3 * i + 1] * c[1] + R[3 * i + 2] * c[2]));
  const fpx = f35 * Math.hypot(w, h) / 43.2666;
  return { R, t, c: c.slice(), cam: { projection_type: 'perspective', width: w, height: h, focal: fpx / Math.max(w, h) } };
}

// ---------- awan titik PLY (odm_filterpoints/point_cloud.ply) ----------
const PLY_T = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
function parsePlyHeader(u8) {
  const txt = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 65536)));
  const end = txt.indexOf('end_header');
  if (!/^ply/.test(txt) || end < 0) throw new Error('Bukan berkas PLY');
  const lines = txt.slice(0, end).split(/\r?\n/);
  const h = { format: '', vertices: 0, props: [], stride: 0, headerLen: end + 'end_header'.length + (txt[end + 10] === '\r' ? 2 : 1) };
  let inV = false;
  for (const l of lines) {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'format') h.format = p[1];
    else if (p[0] === 'element') { inV = p[1] === 'vertex'; if (inV) h.vertices = +p[2]; }
    else if (p[0] === 'property' && inV) { if (p[1] === 'list') throw new Error('PLY: properti list pada vertex tidak didukung'); h.props.push({ name: p[2], type: p[1], off: h.stride }); h.stride += PLY_T[p[1]] || 4; }
  }
  return h;
}
// titik PLY biner little-endian → { points: Float32Array, colors: Uint8Array|null, n }; diambil tiap `step` titik
function plyPoints(u8, h, maxPts = 1e6) {
  if (h.format !== 'binary_little_endian') throw new Error('PLY: hanya format biner little-endian yang didukung');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const get = { float: (o) => dv.getFloat32(o, true), float32: (o) => dv.getFloat32(o, true), double: (o) => dv.getFloat64(o, true), float64: (o) => dv.getFloat64(o, true), uchar: (o) => dv.getUint8(o), uint8: (o) => dv.getUint8(o) };
  const P = (n) => h.props.find(p => p.name === n);
  const x = P('x'), y = P('y'), z = P('z'), r = P('red') || P('diffuse_red'), g = P('green') || P('diffuse_green'), b = P('blue') || P('diffuse_blue');
  if (!x || !y || !z) throw new Error('PLY: koordinat x y z tidak ada');
  const avail = Math.min(h.vertices, Math.floor((u8.length - h.headerLen) / h.stride));
  const step = Math.max(1, Math.ceil(avail / maxPts)), n = Math.ceil(avail / step);
  const pts = new Float32Array(n * 3), col = r && g && b ? new Uint8Array(n * 3) : null;
  let k = 0;
  for (let i = 0; i < avail && k < n; i += step, k++) {
    const o = h.headerLen + i * h.stride;
    pts[3 * k] = get[x.type](o + x.off); pts[3 * k + 1] = get[y.type](o + y.off); pts[3 * k + 2] = get[z.type](o + z.off);
    if (col) { col[3 * k] = get[r.type](o + r.off); col[3 * k + 1] = get[g.type](o + g.off); col[3 * k + 2] = get[b.type](o + b.off); }
  }
  return { points: k < n ? pts.subarray(0, 3 * k) : pts, colors: col && k < n ? col.subarray(0, 3 * k) : col, n: k, total: h.vertices };
}

// ---------- penyuntingan awan titik (seperti seleksi "Dense Cloud" Metashape) ----------
// Bentuk seleksi = poligon di layar (NDC −1..1) + matriks proyeksi × tampilan kamera saat itu (16 angka, kolom-utama
// seperti three.js). Titik terpilih bila proyeksinya di dalam poligon dan di depan kamera — seluruh kedalaman ikut,
// seperti seleksi persegi / laso Metashape. Rumus yang SAMA ada di photogram/minegeo_pc.py (diterapkan ke LAZ penuh).
// sh: { m: [16], poly: [[x, y], …], mode: 'add' | 'sub' }; op: { t: 'del' | 'crop', sh: [bentuk…] }
function pcShapeIn(P, sh, out) {
  const n = Math.floor(P.length / 3), m = sh.m, q = sh.poly || [], k = q.length;
  out = out || new Uint8Array(n);
  if (k < 3 || !m || m.length !== 16) return out;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const v of q) { if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0]; if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1]; }
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (!(w > 1e-12)) { out[i] = 0; continue; }
    const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    if (u < x0 || u > x1 || v < y0 || v > y1) { out[i] = 0; continue; }
    let c = 0;
    for (let a = 0, b = k - 1; a < k; b = a++) {
      const ya = q[a][1], yb = q[b][1];
      if ((ya > v) !== (yb > v) && u < (q[b][0] - q[a][0]) * (v - ya) / (yb - ya) + q[a][0]) c ^= 1;
    }
    out[i] = c;
  }
  return out;
}
// gabungan bentuk berurutan: tambah (Shift) / kurangi (Ctrl) → 1 = terpilih
function pcSelMask(P, shapes) {
  const n = Math.floor(P.length / 3), sel = new Uint8Array(n), t = new Uint8Array(n);
  for (const sh of shapes || []) {
    pcShapeIn(P, sh, t);
    if (sh.mode === 'sub') { for (let i = 0; i < n; i++) if (t[i]) sel[i] = 0; }
    else for (let i = 0; i < n; i++) if (t[i]) sel[i] = 1;
  }
  return sel;
}
// titik terhapus oleh daftar operasi (urutan tidak berpengaruh: tiap operasi dinilai pada koordinat asli) → 1 = dihapus
function pcDelMask(P, ops) {
  const n = Math.floor(P.length / 3), del = new Uint8Array(n);
  for (const op of ops || []) {
    const s = pcSelMask(P, op.sh);
    if (op.t === 'crop') { for (let i = 0; i < n; i++) if (!s[i]) del[i] = 1; }
    else for (let i = 0; i < n; i++) if (s[i]) del[i] = 1;
  }
  return del;
}
// ---------- operasi umum: bentuk layar, objek, kelas, warna, ketinggian, intensitas, bidang (rumus SAMA di minegeo_pc.py) ----------
// D: { points (koordinat model), z (Z asli), cls, obj, hag (cm), int, colors } — bentuk tanpa datanya tidak memilih apa pun
// bentuk: { m, poly } (layar) | { k: 'cls', c } | { k: 'obj', o } | { k: 'z' | 'hag' | 'int', a, b } | { k: 'rgb', c, tol } |
//         { k: 'green', a } | { k: 'plane', p, n, a, b }; mode: add | sub | and (saring)
function pcCritIn(D, sh, out) {
  const P = D.points, n = Math.floor(P.length / 3);
  if (!sh.k) return pcShapeIn(P, sh, out);
  out = out || new Uint8Array(n);
  const a = sh.a == null ? -Infinity : +sh.a, b = sh.b == null ? Infinity : +sh.b;
  const rng = (V, f = 1) => { if (!V) { out.fill(0); return out; } for (let i = 0; i < n; i++) { const v = V[i] / f; out[i] = v >= a && v <= b ? 1 : 0; } return out; };
  const inSet = (V, l) => { if (!V) { out.fill(0); return out; } const s = new Set((l || []).map(Number)); if (s.size === 1) { const [q] = s; for (let i = 0; i < n; i++) out[i] = V[i] === q ? 1 : 0; } else for (let i = 0; i < n; i++) out[i] = s.has(V[i]) ? 1 : 0; return out; };
  if (sh.k === 'cls') return inSet(D.cls, sh.c);
  if (sh.k === 'obj') return inSet(D.obj, sh.o);
  if (sh.k === 'z') return rng(D.z);
  if (sh.k === 'hag') return rng(D.hag, 100);
  if (sh.k === 'int') return rng(D.int);
  const C = D.colors;
  if (sh.k === 'rgb' && C) { const [r, g, bl] = sh.c || [0, 0, 0], t = (+sh.tol || 0) ** 2; for (let i = 0; i < n; i++) out[i] = (C[3 * i] - r) ** 2 + (C[3 * i + 1] - g) ** 2 + (C[3 * i + 2] - bl) ** 2 <= t ? 1 : 0; return out; }
  if (sh.k === 'green' && C) { const t = +sh.a || 0; for (let i = 0; i < n; i++) { const r = C[3 * i], g = C[3 * i + 1], bl = C[3 * i + 2]; out[i] = (2 * g - r - bl) / Math.max(1, r + g + bl) >= t && g >= 0.97 * r ? 1 : 0; } return out; }
  if (sh.k === 'plane') { const [x, y, z] = sh.p, [u, v, w] = sh.n; for (let i = 0; i < n; i++) { const d = (P[3 * i] - x) * u + (P[3 * i + 1] - y) * v + (P[3 * i + 2] - z) * w; out[i] = d >= a && d <= b ? 1 : 0; } return out; }
  out.fill(0); return out;
}
function pcSelect(D, shapes) {
  const n = Math.floor(D.points.length / 3), sel = new Uint8Array(n), t = new Uint8Array(n);
  for (const sh of shapes || []) {
    pcCritIn(D, sh, t);
    if (sh.mode === 'sub') { for (let i = 0; i < n; i++) if (t[i]) sel[i] = 0; }
    else if (sh.mode === 'and') { for (let i = 0; i < n; i++) if (!t[i]) sel[i] = 0; }
    else for (let i = 0; i < n; i++) if (t[i]) sel[i] = 1;
  }
  return sel;
}
// penipisan: satu titik per sel (vox: terdekat pusat voxel; min / max: terendah / tertinggi per kolom) — menandai yang dibuang
function pcThin(P, cand, how, size, del) {
  const n = Math.floor(P.length / 3), M = new Map();
  const off = 2 ** 20;
  for (let i = 0; i < n; i++) {
    if (del[i] || (cand && !cand[i])) continue;
    const x = P[3 * i] / size, y = P[3 * i + 1] / size, z = P[3 * i + 2] / size, cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    // kunci: kolom 2 × 21 bit; tingkat Z sebagai Map bersarang agar tetap bilangan bulat tepat
    const k = (cx + off) * 2 ** 21 + (cy + off), kz = how === 'vox' ? cz : 0;
    const s = how === 'vox' ? (x - cx - 0.5) ** 2 + (y - cy - 0.5) ** 2 + (z - cz - 0.5) ** 2 : how === 'min' ? P[3 * i + 2] : -P[3 * i + 2];
    let m = M.get(k); if (!m) M.set(k, m = new Map());
    const e = m.get(kz);
    if (!e) m.set(kz, [i, s]); else if (s < e[1]) { del[e[0]] = 1; e[0] = i; e[1] = s; } else del[i] = 1;
  }
}
// operasi berurutan → { del, cls }; prev: hasil sebelumnya (dilanjutkan tanpa menghitung ulang dari awal)
function pcEval(D, ops, prev) {
  const n = Math.floor(D.points.length / 3);
  const del = prev ? prev.del : new Uint8Array(n), cls = prev ? prev.cls : D.cls ? Uint8Array.from(D.cls) : null;
  const B = { ...D, cls };
  for (const op of ops || []) {
    if (op.t === 'thin') { if (+op.s > 0) pcThin(D.points, op.sh && op.sh.length ? pcSelect(B, op.sh) : null, op.how || 'vox', +op.s, del); continue; }
    const s = pcSelect(B, op.sh);
    if (op.t === 'cls') { if (cls) for (let i = 0; i < n; i++) if (s[i] && !del[i]) cls[i] = op.to; }
    else if (op.t === 'crop') { for (let i = 0; i < n; i++) if (!s[i]) del[i] = 1; }
    else for (let i = 0; i < n; i++) if (s[i]) del[i] = 1;
  }
  return { del, cls };
}
// bentuk / operasi yang bergantung pada hasil analisa (tidak berlaku lagi bila analisa diulang)
const pcOpNeedsAnal = (op) => op.t === 'cls' || (op.sh || []).some(s => s.k === 'cls' || s.k === 'obj' || s.k === 'hag');
// bidang dari 3 titik: normal satuan menghadap ke atas; null bila segaris
function planeOf3(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const L = Math.hypot(...n); if (!(L > 1e-6 * Math.max(1e-9, Math.hypot(...u) * Math.hypot(...v)))) return null;
  const s = (n[2] < 0 || (n[2] === 0 && n[0] < 0) ? -1 : 1) / L; n = n.map(q => q * s);
  return { p: a.slice(0, 3), n };
}
// kelas titik (kode LAS baku) yang dibuat Analisa otomatis: warna & urutan tampil
const PC_CLASSES = [
  { c: 2, name: 'Tanah', col: [176, 137, 104] },
  { c: 6, name: 'Alat & bangunan', col: [250, 204, 21] },
  { c: 5, name: 'Vegetasi', col: [34, 197, 94] },
  { c: 7, name: 'Di bawah permukaan', col: [217, 70, 239] },
  { c: 18, name: 'Jauh / melayang', col: [56, 189, 248] },
  { c: 1, name: 'Belum pasti', col: [148, 163, 184] }
];
const PC_LAS = { 0: 'Belum diklasifikasi', 3: 'Vegetasi rendah', 4: 'Vegetasi sedang', 8: 'Titik kunci', 9: 'Air', 10: 'Rel', 11: 'Jalan', 12: 'Tumpang tindih', 13: 'Kawat pelindung', 14: 'Kawat penghantar', 15: 'Menara', 17: 'Jembatan' };
function pcClassInfo(c) {
  const k = PC_CLASSES.find(q => q.c === +c); if (k) return k;
  const h = (c * 47) % 360, f = (n) => { const q = (n + h / 30) % 12; return Math.round(255 * (0.55 - 0.35 * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); };
  return { c: +c, name: PC_LAS[c] || '', col: [f(0), f(8), f(4)] };
}
const PC_PRESETS = {
  tambang: { label: 'Tambang / bench terjal', slope: 0.15, win: 18, thr: 0.45, dist: 0.45, below: 0.6, hmax: 60 },
  landai: { label: 'Landai', slope: 0.10, win: 24, thr: 0.30, dist: 0.35, below: 0.5, hmax: 50 },
  vegetasi: { label: 'Vegetasi rapat', slope: 0.20, win: 40, thr: 0.35, dist: 0.40, below: 0.6, hmax: 60 }
};
// titik tampilan dari minegeo_pc.py write_view → D (lihat pcCritIn)
function pcViewParse(u8, info) {
  const n = info.n, h = info.has || {}, buf = u8.byteOffset % 4 ? u8.slice().buffer : u8.buffer; let o = u8.byteOffset % 4 ? 0 : u8.byteOffset;
  const need = n * (12 + 4 + (h.obj ? 4 : 0) + (h.hag ? 2 : 0) + (h.int ? 2 : 0) + 1 + (h.rgb ? 3 : 0));
  if (u8.byteLength !== need) throw new Error('Berkas titik tampilan tidak lengkap');
  const D = { n, total: info.total };
  D.points = new Float32Array(buf, o, 3 * n); o += 12 * n;
  D.z = new Float32Array(buf, o, n); o += 4 * n;
  D.obj = h.obj ? new Uint32Array(buf, o, n) : null; if (h.obj) o += 4 * n;
  D.hag = h.hag ? new Int16Array(buf, o, n) : null; if (h.hag) o += 2 * n;
  D.int = h.int ? new Uint16Array(buf, o, n) : null; if (h.int) o += 2 * n;
  D.cls = new Uint8Array(buf, o, n); o += n;
  D.colors = h.rgb ? new Uint8Array(buf, o, 3 * n) : null;
  return D;
}
// perkiraan jumlah titik LAZ per kelas sesudah operasi: tiap kelas asal punya bobot sendiri (titik tampilan = contoh)
function pcCounts(D, base, r) {
  const n = D.n, shown = new Float64Array(256), out = {}; let del = 0, exact = true;
  for (let i = 0; i < n; i++) shown[D.cls[i]]++;
  const w = new Float64Array(256);
  for (let c = 0; c < 256; c++) if (shown[c]) { w[c] = (base && base[c] || shown[c]) / shown[c]; }
  for (let i = 0; i < n; i++) { const b = D.cls[i], q = w[b]; if (r && r.del && r.del[i]) { del += q; if (q !== 1) exact = false; continue; } const c = r && r.cls ? r.cls[i] : b; out[c] = (out[c] || 0) + q; if (c !== b && q !== 1) exact = false; }
  for (const c in out) out[c] = Math.round(out[c]);
  return { cls: out, del: Math.round(del), exact };
}

// ---------- header LAS / LAZ dari luar: jumlah titik, batas, format, sistem koordinat ----------
const LAS_RGB = new Set([2, 3, 5, 7, 8, 10]);
function lasInfo(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), S = (a, l) => { let s = ''; for (let i = a; i < a + l && i < u8.length; i++) { if (!u8[i]) break; s += String.fromCharCode(u8[i]); } return s; };
  if (u8.length < 227 || S(0, 4) !== 'LASF') throw new Error('Bukan berkas LAS / LAZ');
  const minor = u8[25], hs = dv.getUint16(94, true), off = dv.getUint32(96, true), nv = dv.getUint32(100, true), f = u8[104];
  let n = dv.getUint32(107, true);
  if (minor >= 4 && hs >= 375 && u8.length >= 255) { const q = Number(dv.getBigUint64(247, true)); if (q) n = q; }
  const d = (o) => dv.getFloat64(o, true);
  const r = { version: '1.' + minor, format: f & 0x3f, compressed: !!(f & 0xc0), n, rgb: LAS_RGB.has(f & 0x3f), box: [d(187), d(203), d(219), d(179), d(195), d(211)], software: S(58, 32).trim(), epsg: null, wkt: '' };
  // VLR: WKT (2112) atau GeoKey GeoTIFF (34735)
  let o = hs;
  for (let i = 0; i < nv && o + 54 <= u8.length && o < off; i++) {
    const user = S(o + 2, 16), id = dv.getUint16(o + 18, true), len = dv.getUint16(o + 20, true), b = o + 54;
    if (user === 'LASF_Projection' && b + len <= u8.length) {
      if (id === 2112) r.wkt = S(b, len);
      else if (id === 34735) { const k = dv.getUint16(b + 6, true); for (let j = 0; j < k && b + 8 + 8 * j + 8 <= u8.length; j++) { const q = b + 8 + 8 * j; if (dv.getUint16(q, true) === 3072 && !dv.getUint16(q + 2, true)) { const e = dv.getUint16(q + 6, true); if (e && e < 32767) r.epsg = e; } } }
    }
    o = b + len;
  }
  if (!r.epsg && r.wkt) r.epsg = wktEpsg(r.wkt);
  return r;
}
// EPSG sistem proyeksi dari WKT: kode otoritas PROJCS / PROJCRS, atau parameter UTM WGS84 (ODM menulis nama "unknown")
function wktEpsg(w) {
  const h = /^\s*COMPD/i.test(w) ? w.slice(w.search(/PROJC(S|RS)\[/i)) : w;
  if (!/^\s*PROJC(S|RS)\[/i.test(h)) return null;
  let depth = 0, end = h.length; for (let i = h.indexOf('['); i < h.length; i++) { if (h[i] === '[') depth++; else if (h[i] === ']' && !--depth) { end = i + 1; break; } }
  const b = h.slice(0, end), m = /(?:AUTHORITY\["EPSG","(\d+)"\]|ID\["EPSG",(\d+)\])\s*\]$/i.exec(b);
  if (m) return +(m[1] || m[2]);
  const par = (k) => { const q = new RegExp(`PARAMETER\\["${k}",\\s*(-?[\\d.]+)`, 'i').exec(b); return q ? +q[1] : NaN; };
  const cm = par('central_meridian'), k0 = par('scale_factor'), fe = par('false_easting'), fn = par('false_northing');
  if (/WGS.?(19)?84/i.test(b) && k0 === 0.9996 && fe === 500000 && (fn === 0 || fn === 1e7) && Math.abs((cm + 183) / 6 - Math.round((cm + 183) / 6)) < 1e-9) return (fn ? 32700 : 32600) + Math.round((cm + 183) / 6);
  return null;
}

// poligon laso disederhanakan (Douglas–Peucker, toleransi dinaikkan sampai ≤ maxN titik)
function simplifyPoly(poly, maxN = 200, tol = 0.002) {
  let q = (poly || []).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  const dp = (pts, eps) => {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(), A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
      let im = -1, dm = eps;
      // tali busur hampir nol (ujung = pangkal) → jarak ke titik A
      for (let i = a + 1; i < b; i++) { const d = L > 1e-12 ? Math.abs(dy * (pts[i][0] - A[0]) - dx * (pts[i][1] - A[1])) / L : Math.hypot(pts[i][0] - A[0], pts[i][1] - A[1]); if (d > dm) { dm = d; im = i; } }
      if (im > 0) { keep[im] = 1; st.push([a, im], [im, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  // poligon tertutup (laso kembali ke titik awal): titik akhir = awal dibuang, cincin dibelah di titik terjauh dari awal
  while (q.length > 3 && q[q.length - 1][0] === q[0][0] && q[q.length - 1][1] === q[0][1]) q = q.slice(0, -1);
  const ring = (eps) => {
    if (q.length < 4) return q;
    let m = 1, dm = -1;
    for (let i = 1; i < q.length; i++) { const d = Math.hypot(q[i][0] - q[0][0], q[i][1] - q[0][1]); if (d > dm) { dm = d; m = i; } }
    const a = dp(q.slice(0, m + 1), eps), b = dp(q.slice(m).concat([q[0]]), eps);
    return a.concat(b.slice(1, -1));
  };
  let r = ring(tol);
  while (r.length > maxN) { tol *= 1.6; r = ring(tol); }
  return r;
}
const PC_KINDS = new Set(['cls', 'obj', 'z', 'hag', 'int', 'rgb', 'green', 'plane']);
// operasi berisi: penipisan boleh tanpa seleksi (seluruh awan titik)
const pcOpOk = (o) => o.sh.length > 0 || o.t === 'thin';
// rekaman operasi aman disimpan (angka dibulatkan, poligon disederhanakan)
function pcOpClean(op) {
  const R = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
  // z: 1 = poligon sudah disederhanakan (membersihkan dua kali tidak mengubah bentuk → tanda tangan tetap sama)
  const t = ['crop', 'cls', 'thin'].includes(op.t) ? op.t : 'del';
  const num = (v) => v == null || v === '' || !isFinite(+v) ? undefined : R(+v, 6);
  const crit = (s) => {
    const o = { k: s.k, mode: ['sub', 'and'].includes(s.mode) ? s.mode : 'add' };
    if (s.k === 'cls' || s.k === 'rgb') o.c = (s.c || []).map(Number).filter(isFinite);
    if (s.k === 'obj') o.o = (s.o || []).map(Number).filter(isFinite);
    if (s.k === 'rgb') o.tol = num(s.tol) || 0;
    if (s.k === 'plane') { o.p = (s.p || []).map(v => R(+v, 6)); o.n = (s.n || []).map(v => R(+v, 9)); if (o.p.length !== 3 || o.n.length !== 3 || ![...o.p, ...o.n].every(isFinite)) return null; }
    if (['z', 'hag', 'int', 'green', 'plane'].includes(s.k)) { const a = num(s.a), b = num(s.b); if (a !== undefined) o.a = a; if (b !== undefined) o.b = b; if (a === undefined && b === undefined) return null; }
    if ((o.c && !o.c.length) || (o.o && !o.o.length) || (s.k === 'rgb' && o.c.length !== 3)) return null;
    return PC_KINDS.has(s.k) ? o : null;
  };
  const ext = t === 'cls' ? { to: Math.max(0, Math.min(255, Math.round(+op.to) || 0)) } : t === 'thin' ? { how: ['min', 'max'].includes(op.how) ? op.how : 'vox', s: Math.max(0.001, num(op.s) || 0.1) } : {};
  if ((op.sh || []).some(s => s && s.k)) return { t, ...ext, sh: op.sh.map(s => !s ? null : s.k ? crit(s) : pcOpClean({ t: 'del', sh: [s] }).sh.map(q => (s.mode === 'and' ? { ...q, mode: 'and' } : q))[0]).filter(Boolean) };
  return { t, ...ext, sh: (op.sh || []).filter(s => s && Array.isArray(s.m) && s.m.length === 16 && s.poly && s.poly.length >= 3).map(s => ({ m: s.m.map(v => +v), poly: (s.z ? s.poly : simplifyPoly(s.poly)).map(p => [R(+p[0], 6), R(+p[1], 6)]), mode: s.mode === 'sub' ? 'sub' : 'add', z: 1 })).filter(s => s.poly.length >= 3) };
}
// tanda tangan daftar operasi (FNV-1a atas JSON bersih) — untuk tahu apakah suntingan di layar sudah diterapkan ke LAZ
function pcOpsSig(ops) {
  const s = JSON.stringify((ops || []).map(pcOpClean).filter(pcOpOk));
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return s === '[]' ? '' : h.toString(16).padStart(8, '0') + ':' + s.length;
}

// ---------- potong ortofoto: batas { m: 'in' (sisakan) | 'out' (buang), k: 'rect' | 'poly', r: [[E, N], …] } di CRS ortofoto ----------
function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[0][0]) * (r[i][1] - r[0][1]) - (r[i][0] - r[0][0]) * (r[j][1] - r[0][1]); return Math.abs(a) / 2; }
function cropClean(s) {
  if (!s || !Array.isArray(s.r)) return null;
  const r = [];
  for (const p of s.r) { if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) return null; const q = [Math.round(+p[0] * 1000) / 1000, Math.round(+p[1] * 1000) / 1000], l = r[r.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) r.push(q); }
  while (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  if (r.length < 3 || r.length > 20000 || !(ringArea(r) > 1e-4)) return null;
  return { m: s.m === 'out' ? 'out' : 'in', k: s.k === 'rect' && r.length === 4 ? 'rect' : 'poly', r };
}
const cropList = (L) => (Array.isArray(L) ? L : []).map(cropClean).filter(Boolean);
function cropSig(L) {
  const s = JSON.stringify(cropList(L).map(q => [q.m, q.r]));
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return s === '[]' ? '' : h.toString(16).padStart(8, '0') + ':' + s.length;
}
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
// titik disisakan? gabungan batas "sisakan" (tanpa batas sisakan = semua) dikurangi batas "buang"
const CROP_KINDS = ['ortho', 'dsm', 'dtm', 'laz'];     // hasil ODM yang punya versi potong
function cropKeeps(L, x, y) { const I = L.filter(s => s.m !== 'out'); return (!I.length || I.some(s => inRing(s.r, x, y))) && !L.some(s => s.m === 'out' && inRing(s.r, x, y)); }
// sudut ke-i persegi digeser ke w: sudut seberang tetap, bentuk tetap persegi tegak
function rectDrag(r, i, w) { const o = r[(i + 2) % 4], a = r[i].slice(), q = r.map(p => p.slice()), n = (i + 1) % 4, v = (i + 3) % 4; q[i] = [w[0], w[1]]; if (r[n][1] === a[1]) { q[n] = [o[0], w[1]]; q[v] = [w[0], o[1]]; } else { q[n] = [w[0], o[1]]; q[v] = [o[0], w[1]]; } return q; }

// ---------- kualitas foto (ketajaman & pencahayaan) ----------
// g: kecerahan 0..255 (w×h, foto diperkecil ±1000 px). Ketajaman = persentil 90 rata-rata |Laplacian| per blok
// (bagian foto yang paling tajam, seperti "Estimate Image Quality"): foto buram gerak / tidak fokus → kecil.
function imageQuality(g, w, h) {
  const B = 8, bw = Math.max(1, Math.floor((w - 2) / B)), bh = Math.max(1, Math.floor((h - 2) / B));
  const sum = new Float64Array(B * B), cnt = new Uint32Array(B * B);
  let tot = 0, dark = 0, bright = 0;
  for (let y = 1; y < h - 1; y++) {
    const by = Math.min(B - 1, Math.floor((y - 1) / bh));
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, c = g[i];
      const L = Math.abs(4 * c - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]);
      const k = by * B + Math.min(B - 1, Math.floor((x - 1) / bw));
      sum[k] += L; cnt[k]++;
    }
  }
  for (let i = 0; i < w * h; i++) { const c = g[i]; tot += c; if (c < 16) dark++; else if (c > 245) bright++; }
  const m = []; for (let k = 0; k < B * B; k++) if (cnt[k]) m.push(sum[k] / cnt[k]);
  m.sort((a, b) => a - b);
  const sharp = m.length ? m[Math.min(m.length - 1, Math.floor(m.length * 0.9))] : 0;
  const n = Math.max(1, w * h);
  return { sharp: Math.round(sharp * 1000) / 1000, mean: Math.round(tot / n * 10) / 10, dark: Math.round(dark / n * 1000) / 1000, bright: Math.round(bright / n * 1000) / 1000 };
}
// kualitas relatif 0..1 terhadap foto-foto tertajam di proyek (persentil 80); < 0,5 = disarankan dinonaktifkan
const QUALITY_MIN = 0.5;
function rateQuality(sharps) {
  const v = sharps.filter(x => isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return sharps.map(() => null);
  const ref = v[Math.min(v.length - 1, Math.floor(v.length * 0.8))];
  return sharps.map(x => isFinite(x) && ref > 0 ? Math.round(Math.min(1, x / ref) * 100) / 100 : null);
}
// catatan per foto (teks Indonesia = kunci terjemahan)
function photoFlags(p) {
  const f = [];
  if (p.q !== null && p.q !== undefined && p.q < QUALITY_MIN) f.push('buram');
  const s = p.stats;
  if (s && (s.mean < 40 || s.dark > 0.5)) f.push('terlalu gelap');
  if (s && (s.mean > 225 || s.bright > 0.3)) f.push('terlalu terang');
  if (!(isFinite(p.lat) && isFinite(p.lon)) || (p.lat === 0 && p.lon === 0)) f.push('tanpa GPS');
  return f;
}

// ---------- GCP: koordinat titik, penanda di foto, gcp_list.txt ----------
const isNum = (s) => s !== '' && s !== undefined && isFinite(+String(s).replace(',', '.')) && /\d/.test(s);
const toNum = (s) => +String(s).replace(',', '.');
// berkas koordinat GCP (CSV / TXT dari alat ukur): "nama, X, Y, Z" | "X Y Z nama" | P,N,E,Z (urutan utara dulu)
// order: 'auto' | 'PENZ' | 'PNEZ'. Baris pertama boleh sistem koordinat (WGS84 UTM 50S / EPSG:32750) atau judul kolom.
function parseGcpCoords(text, order = 'auto') {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  const points = [], errors = [];
  let crs = null, head = null;
  const rows = [];
  lines.forEach((raw, i) => {
    const l = raw.trim(); if (!l || l.startsWith('#')) return;
    // pemisah: ; atau tab (CSV Excel Indonesia, koma = desimal) → koma → spasi
    const t = (/[;\t]/.test(l) ? l.split(/[;\t]/) : l.includes(',') ? l.split(',') : l.split(/\s+/)).map(x => x.trim()).filter((x, k, a) => x !== '' || k < a.length - 1);
    const nums = t.filter(isNum).length;
    // sebelum baris data: baris sistem koordinat dan/atau judul kolom (urutan bebas)
    if (!rows.length && nums < 3) {
      if (!crs) { const c = parseSrsHeader(l); if (c && (c.zone || c.epsg)) { crs = c; return; } }
      if (!head) { head = t.map(x => x.toLowerCase()); return; }
    }
    rows.push({ t, line: i + 1 });
  });
  let ord = order;
  if (ord === 'auto' && head) { const iN = head.findIndex(x => /^(n|north|northing|utara|y)$/.test(x)), iE = head.findIndex(x => /^(e|east|easting|timur|x)$/.test(x)); if (iN >= 0 && iE >= 0) ord = iN < iE ? 'PNEZ' : 'PENZ'; }
  const parsed = [];
  for (const { t, line } of rows) {
    let name, a, b, z;
    if (!isNum(t[0]) && t.length >= 4 && isNum(t[1]) && isNum(t[2]) && isNum(t[3])) { name = t[0]; a = toNum(t[1]); b = toNum(t[2]); z = toNum(t[3]); }
    else if (isNum(t[0]) && isNum(t[1]) && isNum(t[2]) && t.length >= 4 && isNum(t[3])) { name = t[0]; a = toNum(t[1]); b = toNum(t[2]); z = toNum(t[3]); }
    else if (isNum(t[0]) && isNum(t[1]) && isNum(t[2])) { a = toNum(t[0]); b = toNum(t[1]); z = toNum(t[2]); name = t[3] || ''; }
    else { errors.push(`baris ${line}: perlu nama, X, Y, Z`); continue; }
    parsed.push({ name: String(name || `GCP${parsed.length + 1}`), a, b, z, line });
  }
  // otomatis: kolom pertama jauh lebih besar dari kolom kedua (Northing 9.9 juta vs Easting 500 ribu) → P,N,E,Z
  if (ord === 'auto') { const pn = parsed.filter(p => Math.abs(p.a) > 1e6 && Math.abs(p.b) < 1e6 && Math.abs(p.b) > 1e5).length; ord = parsed.length && pn > parsed.length / 2 ? 'PNEZ' : 'PENZ'; }
  const seen = new Set();
  for (const p of parsed) {
    let name = p.name.replace(/\s+/g, '_');
    if (seen.has(name)) { errors.push(`baris ${p.line}: nama ${name} ganda`); continue; }
    seen.add(name);
    points.push({ name, x: ord === 'PNEZ' ? p.b : p.a, y: ord === 'PNEZ' ? p.a : p.b, z: p.z, on: true });
  }
  return { crs, points, errors, order: ord };
}
// gcp_list.txt (parseGcp) → titik + penanda di foto
function gcpFromList(g) {
  const points = [], marks = {}, key = new Map();
  for (const r of g.rows || []) {
    const k = r.label || `${r.x},${r.y},${r.z}`;
    let name = key.get(k);
    if (!name) { name = String(r.label || `GCP${points.length + 1}`).replace(/\s+/g, '_'); key.set(k, name); points.push({ name, x: r.x, y: r.y, z: r.z, on: true }); }
    (marks[name] = marks[name] || {})[r.img] = [r.px, r.py];
  }
  return { crs: g.crs ? g.crs.text : '', points, marks };
}
// titik yang dibuat dengan menandai foto lebih dulu: koordinatnya masih perkiraan (p.est = komponen yang belum diketik) → belum boleh dipakai ODM
const gcpApprox = (p) => !!(p && Array.isArray(p.est) && p.est.length);
const estName = (p) => p.est.map(k => k.toUpperCase()).join(', ');
// ruang kerja GCP → isi gcp_list.txt (hanya titik aktif yang punya penanda dan koordinat hasil ukur)
function writeGcp(ws) {
  const out = [String(ws.crs || '').trim()];
  const f = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toString();
  for (const p of ws.points || []) {
    if (p.on === false || gcpApprox(p)) continue;
    const m = (ws.marks || {})[p.name] || {};
    for (const [img, xy] of Object.entries(m)) if (xy) out.push([f(p.x, 4), f(p.y, 4), f(p.z, 4), f(xy[0], 2), f(xy[1], 2), img, p.name.replace(/\s+/g, '_')].join(' '));
  }
  return out.join('\n') + '\n';
}
// pemeriksaan sebelum diproses (teks Indonesia; dipakai juga sebagai kunci terjemahan pola)
function gcpCheck(ws) {
  const warn = [];
  const on = (ws.points || []).filter(p => p.on !== false && !gcpApprox(p)), ap = (ws.points || []).filter(gcpApprox);
  for (const p of ap) warn.push(`${p.name}: koordinat ${estName(p)} masih perkiraan — ketik hasil ukur; titik ini belum dipakai ODM`);
  if (!on.length) return { ok: !warn.length, used: 0, warn };
  if (!ws.crs || !parseSrsHeader(ws.crs)) warn.push('Sistem koordinat GCP belum diisi (mis. WGS84 UTM 50S atau EPSG:32750)');
  let used = 0;
  for (const p of on) {
    const n = Object.values((ws.marks || {})[p.name] || {}).filter(Boolean).length;
    if (n >= 3) used++;
    else if (n > 0) warn.push(`${p.name}: baru ditandai di ${n} foto (disarankan ≥ 3)`);
    else warn.push(`${p.name}: belum ditandai di foto`);
  }
  if (used && used < 3) warn.push(`Hanya ${used} GCP dengan ≥ 3 foto — ODM butuh minimal 3 GCP (disarankan ≥ 5, tersebar merata)`);
  return { ok: !warn.length, used, warn };
}
// foto yang kemungkinan memuat titik (x, y, z) — urut jarak datar dari posisi GPS foto
// photos: [{ name, x, y, alt, f35 }] (x/y satu sistem dengan titik); radius jejak ≈ tinggi terbang × tan(½ FOV diagonal)
function gcpCandidates(pt, photos, o = {}) {
  const out = [];
  for (const p of photos) {
    if (!isFinite(p.x) || !isFinite(p.y)) continue;
    const d = Math.hypot(p.x - pt.x, p.y - pt.y);
    const hgt = isFinite(p.alt) && isFinite(pt.z) && p.alt - pt.z > 5 ? p.alt - pt.z : (o.height || 100);
    const r = hgt * 21.63 / (p.f35 > 5 ? p.f35 : 24) * 0.85;
    out.push({ name: p.name, d, likely: d <= r, r });
  }
  return out.sort((a, b) => a.d - b.d);
}

// ---------- ekspor hasil ke folder pilihan pengguna ----------
// op: copy = salin berkas apa adanya; dir = salin folder (model OBJ + tekstur); py = dibuat Python ODM (GDAL / PDAL)
const EXPORT_FORMATS = {
  ortho: [{ fmt: 'tif', label: 'GeoTIFF (.tif)', ext: '.tif', op: 'copy' }, { fmt: 'jpg', label: 'JPEG + world file (.jpg + .jgw + .prj + .aux.xml)', ext: '.jpg', op: 'py' }, { fmt: 'kmz', label: 'Google Earth (.kmz)', ext: '.kmz', op: 'py' }],
  dem: [{ fmt: 'tif', label: 'GeoTIFF (.tif)', ext: '.tif', op: 'copy' }, { fmt: 'asc', label: 'ESRI ASCII Grid (.asc + .prj)', ext: '.asc', op: 'py' }, { fmt: 'xyz', label: 'Titik X Y Z (.xyz, pemisah spasi)', ext: '.xyz', op: 'py' }, { fmt: 'csv', label: 'Titik CSV (X,Y,Z)', ext: '.csv', op: 'py' }],
  laz: [{ fmt: 'laz', label: 'LAZ (.laz)', ext: '.laz', op: 'copy' }, { fmt: 'las', label: 'LAS (.las)', ext: '.las', op: 'py' }, { fmt: 'xyz', label: 'Teks X Y Z R G B (.xyz)', ext: '.xyz', op: 'py' }, { fmt: 'csv', label: 'CSV (X,Y,Z,R,G,B)', ext: '.csv', op: 'py' }, { fmt: 'str', label: 'Surpac STR titik (.str, ditipiskan)', ext: '.str', op: 'py' }],
  report: [{ fmt: 'pdf', label: 'PDF (.pdf)', ext: '.pdf', op: 'copy' }],
  model: [{ fmt: 'obj', label: 'OBJ + tekstur (folder)', ext: '', op: 'dir' }]
};
const EXPORT_BASE = { ortho: 'ortofoto', dsm: 'dsm', dtm: 'dtm', laz: 'awan-titik', report: 'laporan', model: 'model3d' };
const CUT_SUFFIX = '_potong';     // nama berkas ekspor versi potong
const exportFormats = (kind) => EXPORT_FORMATS[kind === 'dsm' || kind === 'dtm' ? 'dem' : kind] || [];
// nama berkas aman di Windows (tanpa \ / : * ? " < > |, tanpa titik / spasi di akhir)
function exportName(s) { return String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/[. ]+$/, '').trim().slice(0, 80) || 'hasil'; }
// outputs: daftar dari listOutputs (kind / kind-odm, path, converted / original)
// o: { dir, prefix, sep ('\\' | '/'), side (tfw + prj untuk GeoTIFF), demStep (m, 0 = tiap piksel),
//      items: [{ kind, src: 'conv' | 'odm', fmt }] } → { ops: [{ kind, src, dst, op, fmt, side, step, label }], errors }
// berkas sebuah hasil: versi utuh / potong (o.cut) × hasil MineGeo (CRS hasil / koreksi tinggi) / asli ODM (o.src = 'odm'); bila hanya
// satu sumber ada, pakai yang ada. Versi potong yang tidak ada TIDAK diganti versi utuh.
function pickOutput(outputs, base, o = {}) {
  const L = outputs.filter(x => (x.base || x.kind.replace(/-odm$/, '')) === base && !!x.cut === !!o.cut), conv = L.find(x => x.converted), orig = L.find(x => !x.converted);
  return (o.src === 'odm' ? (orig || conv) : (conv || orig)) || null;
}
function exportPlan(outputs, o) {
  const sep = o.sep || '/', dir = String(o.dir || '').replace(/[\\/]+$/, ''), pre = exportName(o.prefix);
  const ops = [], errors = [], seen = new Set();
  for (const it of o.items || []) {
    const base = String(it.kind || '').replace(/-odm$/, '');
    const cut = !!it.cut, key = base + (cut ? '#potong' : '');
    if (!EXPORT_BASE[base] || seen.has(key)) continue;
    seen.add(key);
    const src = pickOutput(outputs, base, { cut, src: it.src });
    if (!src) { errors.push(`${base}: ${cut ? 'versi potong belum ada' : 'hasil belum ada'}`); continue; }
    const f = exportFormats(base).find(x => x.fmt === it.fmt) || exportFormats(base)[0];
    const name = `${pre}_${EXPORT_BASE[base]}${cut ? CUT_SUFFIX : ''}${f.ext}`;
    const isDem = base === 'dsm' || base === 'dtm';
    ops.push({
      kind: base, label: src.label, src: f.op === 'dir' ? src.path.replace(/[\\/][^\\/]+$/, '') : src.path, dst: dir + sep + name, name, op: f.op, fmt: f.fmt,
      converted: !!src.converted, cut, side: !!o.side && f.op === 'copy' && (base === 'ortho' || isDem),
      step: isDem && f.op === 'py' && +o.demStep > 0 ? +o.demStep : base === 'laz' && f.fmt === 'str' ? Math.max(0, +o.pcStep >= 0 && o.pcStep !== '' && o.pcStep != null ? +o.pcStep : 1) : 0,
      ...(base === 'laz' && f.fmt === 'str' ? { agg: ['min', 'max', 'mean', 'center'].includes(o.pcAgg) ? o.pcAgg : 'min', cls: ['all', 'ground', 'nonground'].includes(o.pcCls) ? o.pcCls : 'all' } : {})
    });
  }
  if (!ops.length && !errors.length) errors.push('Pilih minimal satu hasil untuk diekspor');
  return { ops, errors };
}

// ---------- posisi & ketelitian RTK di foto ----------
// ODM hanya membaca ketelitian RTK bertanda "drone-dji:" (DJI). Drone RTK lain (mis. Autel: "drone:RtkStdLon") dianggap GPS biasa
// (ketelitian 10 m) sehingga posisi teliti di foto nyaris tidak dipakai → MineGeo membaca sendiri dan menuliskannya ke geo.txt.
// head: isi awal berkas JPEG (Uint8Array). Kembalian { lat, lon, alt, hacc, vacc, dji } — alt seperti ODM (AbsoluteAltitude DJI, lalu
// GPSAltitude); hacc / vacc = 2 × simpangan baku di foto (cara ODM memperlakukan ketelitian foto).
function photoGeo(head) {
  const r = {};
  const b = Buffer.from(head.buffer, head.byteOffset, head.byteLength), s = b.toString('latin1');
  const i0 = s.indexOf('<x:xmpmeta'), i1 = s.indexOf('</x:xmpmeta>'), xmp = i0 >= 0 ? s.slice(i0, i1 > i0 ? i1 : undefined) : '';
  const xv = (ns, k) => { const m = xmp.match(new RegExp(`[\\s<](${ns}):${k}(?:\\s*=\\s*"([^"]*)"|>([^<]*)<)`)); const v = m ? parseFloat(m[2] !== undefined ? m[2] : m[3]) : NaN; return isFinite(v) ? { v, ns: m[1] } : null; };
  try { exifGps(b, r); } catch { }
  const da = xv('drone-dji', 'AbsoluteAltitude'); if (da) r.alt = da.v;
  const P = '[A-Za-z][\\w-]*', x = xv(P, 'RtkStdLon'), y = xv(P, 'RtkStdLat'), z = xv(P, 'RtkStdHgt');
  let h = x && y ? Math.max(x.v, y.v) : NaN, v = z ? z.v : NaN;
  if (!(h > 0)) { const a = xv('Camera', 'GPSXYAccuracy'), c = xv('Camera', 'GPSZAccuracy'); h = a ? a.v : NaN; v = c ? c.v : NaN; r.dji = !!a; }
  else r.dji = x.ns === 'drone-dji';     // sudah dibaca sendiri oleh ODM
  if (h > 0) { r.hacc = 2 * h; r.vacc = 2 * (v > 0 ? v : h); } else r.dji = false;
  return r;
}
function exifGps(b, r) {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xFF && b[i + 1] !== 0xDA) {
    if (b[i + 1] === 0xE1 && b.toString('latin1', i + 4, i + 8) === 'Exif') break;
    i += 2 + b.readUInt16BE(i + 2);
  }
  if (!(i + 10 < b.length) || b.toString('latin1', i + 4, i + 8) !== 'Exif') return;
  const t0 = i + 10, le = b[t0] === 0x49;
  const u16 = (o) => le ? b.readUInt16LE(t0 + o) : b.readUInt16BE(t0 + o), u32 = (o) => le ? b.readUInt32LE(t0 + o) : b.readUInt32BE(t0 + o);
  const ifd = (o) => { const t = {}; for (let k = 0, n = u16(o); k < n; k++) t[u16(o + 2 + k * 12)] = o + 2 + k * 12; return t; };
  const rat = (e, k) => { const o = u32(e + 8) + k * 8, d = u32(o + 4); return d ? u32(o) / d : NaN; };
  const g0 = ifd(u32(4))[0x8825]; if (g0 === undefined) return;
  const g = ifd(u32(g0 + 8)), ch = (e) => String.fromCharCode(b[t0 + e + 8]);
  const dms = (e) => rat(e, 0) + (rat(e, 1) || 0) / 60 + (rat(e, 2) || 0) / 3600;
  if (g[2] !== undefined && g[4] !== undefined) { r.lat = dms(g[2]) * (g[1] !== undefined && ch(g[1]) === 'S' ? -1 : 1); r.lon = dms(g[4]) * (g[3] !== undefined && ch(g[3]) === 'W' ? -1 : 1); }
  if (g[6] !== undefined) r.alt = rat(g[6], 0) * (g[5] !== undefined && b[t0 + g[5] + 8] === 1 ? -1 : 1);
}
// geo.txt otomatis (pengaturan Referensi mati): posisi foto apa adanya + ketelitian RTK. null bila tidak ada yang perlu dibantu
// (foto tanpa ketelitian, atau DJI yang sudah dibaca ODM). list: [{ name, lat, lon, alt, hacc, vacc, dji }]
function rtkGeoTxt(list) {
  const ok = (list || []).filter(p => isFinite(p.lat) && isFinite(p.lon) && isFinite(p.alt) && !(p.lat === 0 && p.lon === 0) && p.hacc > 0);
  if (!ok.some(p => !p.dji)) return null;
  return 'EPSG:4326\n' + ok.map(p => `${p.name} ${p.lon.toFixed(9)} ${p.lat.toFixed(9)} ${p.alt.toFixed(4)} nan nan nan ${p.hacc.toFixed(3)} ${p.vacc.toFixed(3)}`).join('\n') + '\n';
}

module.exports = {
  photoGeo, rtkGeoTxt,
  ODM_PKG, STAGES, PRESETS, QUALITY, QUALITY_LABEL, BEBAN, procOf, stagePlan, farPhotos, photoAreas, safeName, buildArgs, batArg, shArg, JOB_FILES, jobScriptWin, jobScriptSh,
  createLogParser, progressOf, resolveStatus, lateStageFailure, LATE_FAIL_NOTE, STATUS_LABEL, parseExitCode, diagnose, MEM_HINT, OUTPUTS, findOutputs,
  parseSrsHeader, utmFromEpsg, parseGcp, summarizePhotos, hullArea, estimateNeeds, demToTin, demStep,
  llaToEcef, ecefToLla, llaToEnu, enuToLla, rotVec, shotCenter, parseReconstruction, projectPoint, distortN, undistortN, pixelRay, triangulateRays, markerSolve, markerWhere, exifCamera, parsePlyHeader, plyPoints, pcShapeIn, pcSelMask, pcDelMask, simplifyPoly, pcOpClean, pcOpsSig, pcOpOk, ringArea, cropClean, cropList, cropSig, cropKeeps, rectDrag, pcCritIn, pcSelect, pcThin, pcEval, pcOpNeedsAnal, planeOf3, PC_CLASSES, pcClassInfo, PC_PRESETS, pcViewParse, pcCounts, lasInfo, wktEpsg,
  imageQuality, rateQuality, QUALITY_MIN, photoFlags, parseGcpCoords, gcpFromList, gcpApprox, writeGcp, gcpCheck, gcpCandidates,
  EXPORT_FORMATS, EXPORT_BASE, CUT_SUFFIX, pickOutput, CROP_KINDS, exportFormats, exportName, exportPlan
};
