// MineGeo Survey — pembaca data lapangan: Leica GSI (total station & waterpass digital), Trimble JobXML, Trimble DiNi,
// CSV / TXT dan templat Excel. Semua pembaca menghasilkan bentuk sama: { kind, setups, obs, points, slags, inst, warn }. Modul murni.
import { parseAngle, num, setupNames, nid, slagCalc, dms } from './svcore.js';
import { colName } from './xlsx.js';

const blank = (kind) => ({ kind, setups: [], obs: [], points: [], slags: [], inst: {}, warn: [] });
const N0 = (s) => { const v = num(s); return isFinite(v) ? v : null; };
const strip0 = (s) => { const t = String(s).trim(); return /^0+$/.test(t) ? '0' : t.replace(/^0+(?=.)/, ''); };
export const hashText = (s) => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(16) + (b >>> 0).toString(16) + s.length.toString(16); };

// ---------- Leica GSI ----------
const UNIT = { 0: 1e-3, 1: 1e-3 * 0.3048, 6: 1e-4, 7: 1e-4 * 0.3048, 8: 1e-5 };
export function gsiWords(line) {
  const t = line.trim(), g16 = t[0] === '*', W = {}, rx = g16 ? /(\d{2}[\d.?]{1}[\d.?]{3}|\d{3}[\d.?]{3})([+-?])(.{16})(?:\s|$)/g : /(\d{2}[\d.?]{1}[\d.?]{3}|\d{3}[\d.?]{3})([+-?])(.{8})(?:\s|$)/g; let n = 0;
  for (const m of (g16 ? t.slice(1) : t).concat(' ').matchAll(rx)) { const h = m[1], wi3 = h.slice(0, 3), wi = /^(3[3][0-9]|5[0-9]{2}|3[79]\d)$/.test(wi3) && /^(33\d|37\d|39\d|53\d|56\d|57\d|59\d)$/.test(wi3) ? wi3 : h.slice(0, 2); n++; if (!(wi in W)) W[wi] = { h, sg: m[2] === '-' ? -1 : 1, d: m[3], u: h[5], neg: m[2] === '-' }; }
  return n ? W : null;
}
const gLen = (w) => { if (!w) return null; const f = UNIT[w.u] ?? 1e-3, v = Number(w.d.replace(/\s/g, '')); return isFinite(v) ? w.sg * v * f : null; };
const gAng = (w) => { if (!w) return null; const v = Number(w.d) / 1e5 * w.sg; if (!isFinite(v)) return null; if (w.u === '3') return v; if (w.u === '4') { const g = v < 0 ? -1 : 1, t = Math.round(Math.abs(v) * 1e5), d = Math.floor(t / 1e5), m = Math.floor(t % 1e5 / 1e3), s = (t % 1e3) / 10; return g * (d + m / 60 + s / 3600); } if (w.u === '5') return v * 360 / 6400; return v * 0.9; };
const gTxt = (w) => (w ? strip0(w.d.replace(/^\?+/, '')) : '');
export function parseGSI(text) {
  // sebagian alat menulis semua blok dalam satu baris: pecah di awal blok "11…/41…" bernomor urut
  let L = text.split(/\r?\n/).filter(l => l.trim()); if (L.length === 1 && L[0].length > 400) L = L[0].replace(/\s(?=\*?(?:11|41)\d{4}[+-])/g, '\n').split('\n');
  const W = L.map(gsiWords).filter(Boolean); if (!W.length) return null; const lev = W.some(w => w['331'] || w['332'] || w['335'] || w['336'] || w['330']); return lev ? gsiLevel(W) : gsiTps(W);
}
function gsiTps(W) {
  const R = blank('ts'); let s = null, hi = null, pend = '', code = ''; const open = (stn, h, w = {}) => { s = { stn, hi: h, free: false }; R.setups.push(s); const e = gLen(w['84']), n = gLen(w['85']), z = gLen(w['86']); if (stn && e != null && n != null && !R.points.some(p => p.name === stn)) R.points.push({ name: stn, e, n, z }); };
  for (const w of W) {
    if (w['41']) { const c = gTxt(w['41']), i1 = gTxt(w['42']); if (/^(STN|STA|ST|STATION|BERDIRI)$/i.test(c) && i1) { pend = i1; hi = N0(gTxt(w['43'])); s = null; } else { code = i1 || c; } continue; }
    const nm = gTxt(w['11']), h = gLen(w['88']), hz = gAng(w['21']), st = gTxt(w['16']);
    if (w['84'] && w['85'] && hz == null) { open(nm, h ?? hi, w); hi = h ?? hi; pend = ''; continue; }           // baris berdiri alat
    if (hz == null) { const e = gLen(w['81']), n = gLen(w['82']); if (nm && e != null && n != null) R.points.push({ name: nm, e, n, z: gLen(w['83']) }); else if (h != null) { pend = pend || nm; hi = h; s = null; } continue; }
    if (st && (!s || s.stn !== st)) open(st, h ?? hi, w); else if (!s || (h != null && s.hi != null && Math.abs(h - s.hi) > 5e-4)) open(pend, h ?? hi, w); if (h != null && s.hi == null) s.hi = h; pend = '';
    const sd = gLen(w['31']), hd = gLen(w['32']); let pc = null, ppm = null; if (w['51']) { const m = /^(\d+)([+-]\d+)$/.exec(w['51'].d.trim()); if (m) { ppm = +m[1] * w['51'].sg; pc = +m[2]; } } if (w['58']) pc = Math.round((gLen(w['58']) || 0) * 1e4) / 10;
    const v = gAng(w['22']); R.obs.push({ set: s, to: nm, hz, v, sd: sd > 0 ? sd : null, hd: sd > 0 ? null : hd > 0 ? hd : null, ht: gLen(w['87']), code: gTxt(w['71']) || code, info: pc != null ? { pc, ppm } : undefined });
  }
  if (R.setups.some(x => !x.stn)) R.warn.push('Nama titik berdiri alat tidak ada di berkas GSI — isi di tabel berdiri alat'); if (R.obs.some(o => o.info)) R.warn.push('Jarak GSI Leica sudah memuat konstanta prisma dan ppm alat — tidak dikoreksi lagi'); return R;
}
function gsiLevel(W) {
  const R = blank('lev'); let line = 1, B = null, Fw = null, first = true; const side = (w, k) => ({ bt: gLen(w[k]), d: gLen(w['32']) }), flush = () => { if (B && Fw) { const s = { line: String(line), from: B.p, to: Fw.p, b: B.r1, m: Fw.r1, b2: B.r2 ?? null, m2: Fw.r2 ?? null }; if (s.b2 == null || s.m2 == null) s.b2 = s.m2 = null; R.slags.push(s); B = null; Fw = null; } }; let lastSlag = null;
  for (const w of W) {
    if (w['41']) { flush(); if (!first && R.slags.length) line++; const i = gTxt(w['42']); if (i) line = i; B = Fw = null; continue; } first = false; const p = gTxt(w['11']);
    if (w['331']) { flush(); B = { p, r1: side(w, '331') }; Fw = null; } else if (w['332']) { if (Fw) flush(); Fw = { p, r1: side(w, '332') }; }
    else if (w['336']) { if (Fw) Fw.r2 = gLen(w['336']); } else if (w['335']) { if (B) B.r2 = gLen(w['335']); }
    else if (w['333']) { flush(); const h = R.slags[R.slags.length - 1]; R.slags.push({ kind: 'D', line: String(line), from: '', to: p, m: side(w, '333'), refB: B ? B.p : null, _ref: B ? null : h }); if (B) R.slags[R.slags.length - 1]._wait = B; }
    else if (w['83'] && !w['573'] && !w['574']) { const z = gLen(w['83']); if (z != null && !R.points.some(q => q.name === p)) R.points.push({ name: p, z, lev: true }); }
  }
  flush(); linkInter(R); return R;
}
// bacaan tengah memakai garis bidik slag tempatnya berada (backsight yang sama)
function linkInter(R) { let last = null; const S = R.slags; for (let i = 0; i < S.length; i++) { const s = S[i]; if (s.kind !== 'D') { last = s; continue; } if (s._wait) { const w = s._wait; s._ref = S.slice(i).find(q => q.kind !== 'D' && q.b === w.r1) || last; } else s._ref = s._ref || last; delete s._wait; delete s.refB; } }

// ---------- Trimble DiNi (M5) ----------
export function parseDiNi(text) {
  const R = blank('lev'); let line = 0, meth = '', Q = []; const val = (f, k) => { const m = new RegExp('^' + k + '\\s+(-?[\\d.]+)\\s*(m|ft|\\S*)').exec(f); return m ? +m[1] * (m[2] === 'ft' ? 0.3048 : 1) : null; };
  const close = () => { if (!Q.length) return; const b = Q.filter(q => q.k === 'b'), f = Q.filter(q => q.k === 'f'); if (b.length && f.length) R.slags.push({ line: String(line || 1), from: b[0].p, to: f[0].p, b: { bt: b[0].r, d: b[0].d }, m: { bt: f[0].r, d: f[0].d }, b2: b.length > 1 && f.length > 1 ? b[1].r : null, m2: b.length > 1 && f.length > 1 ? f[1].r : null }); Q = []; };
  const dbl = () => /BFFB|BBFF|BFBF|FBBF/.test(meth) ? 2 : 1;
  for (const l of text.split(/\r?\n/)) {
    if (!/^For\s+\w+\|/.test(l)) continue; const c = l.split('|').map(s => s.trim()), id = c[2] || '', pt = (/^\w{2,3}\s+(\S+)/.exec(id) || [])[1] || '', F = c.slice(3), get = (k) => { for (const f of F) { const v = val(f, k); if (v != null) return v; } return null; };
    if (/Start-Line/i.test(id)) { close(); line++; meth = (/^TO\s+(\S+)/.exec(id) || [])[1] || ''; continue; } if (/#####|Measurement repeated|Reading/i.test(id)) continue;
    const rb = get('Rb'), rf = get('Rf'), rz = get('Rz'), hd = get('HD'), z = get('Z');
    if (rb != null || rf != null) { if (Q.filter(q => q.k === 'b').length >= dbl() && Q.filter(q => q.k === 'f').length >= dbl()) close(); Q.push({ k: rb != null ? 'b' : 'f', p: pt, r: rb ?? rf, d: hd }); if (Q.filter(q => q.k === 'b').length >= dbl() && Q.filter(q => q.k === 'f').length >= dbl()) close(); }
    else if (rz != null) R.slags.push({ kind: 'D', line: String(line || 1), from: '', to: pt, m: { bt: rz, d: hd } }); else if (z != null && pt && !R.slags.some(s => s.kind !== 'D' && (s.from === pt || s.to === pt)) && !R.points.some(q => q.name === pt)) R.points.push({ name: pt, z, lev: true });
  }
  close(); if (!R.slags.length) return null; linkInter(R); return R;
}

// ---------- Trimble JobXML ----------
const tag = (s, k) => { const m = new RegExp('<' + k + '\\b[^>]*>([^<]*)</' + k + '>').exec(s); return m ? m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim() : ''; };
const tn = (s, k) => { const t = tag(s, k); return t === '' || !isFinite(+t) ? null : +t; };
export function parseJXL(text) {
  if (!/<JOBFile/i.test(text)) return null; const R = blank('ts'), i0 = text.indexOf('<FieldBook'), fb = i0 < 0 ? '' : text.slice(i0, text.indexOf('</FieldBook>', i0) + 1 || undefined), T = {}, A = {}, St = {}, ins = {}, raw = [], mta = []; let corrG = tag(fb, 'Distances') === 'GridDistance';
  for (const m of fb.matchAll(/<(StationRecord|TargetRecord|AtmosphereRecord|InstrumentRecord|PointRecord|BackBearingRecord)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const id = (/\bID="([^"]*)"/.exec(m[2]) || [])[1], x = m[3];
    if (m[1] === 'TargetRecord') T[id] = { ht: tn(x, 'TargetHeight'), pc: (tn(x, 'PrismConstant') || 0) * 1000 };
    else if (m[1] === 'AtmosphereRecord') A[id] = { ppm: tag(x, 'ApplyPPMToRawDistances') === 'false' ? 0 : tn(x, 'PPM') || 0 };
    else if (m[1] === 'InstrumentRecord') { const q = (k) => tn(x, k); ins[id] = { model: tag(x, 'Model'), serial: tag(x, 'Serial'), sHz: q('HorizontalAnglePrecision') ? Math.round(q('HorizontalAnglePrecision') * 36000) / 10 : null, sV: q('VerticalAnglePrecision') ? Math.round(q('VerticalAnglePrecision') * 36000) / 10 : null, sD: q('EDMPrecision') ? q('EDMPrecision') * 1000 : null, ppm: q('EDMppm') }; R.inst = ins[id]; }
    else if (m[1] === 'StationRecord') { const ty = tag(x, 'StationType'), s = { stn: tag(x, 'StationName'), hi: tn(x, 'TheodoliteHeight'), free: /resection|helmert|refline|free/i.test(ty), date: (/TimeStamp="([^"]*)"/.exec(m[2]) || [])[1] || '', atm: tag(x, 'AtmosphereID'), sf: tn(x, 'ScaleFactor') }; St[id] = s; R.setups.push(s); }
    else if (m[1] === 'PointRecord') {
      if (tag(x, 'Deleted') === 'true') continue; const nm = tag(x, 'Name'), cl = tag(x, 'Classification'), c = /<(Circle|MTA)>([\s\S]*?)<\/\1>/.exec(x), g = /<Grid>([\s\S]*?)<\/Grid>/.exec(x);
      if (c) { const s = St[tag(x, 'StationID')]; if (!s) continue; const t = T[tag(x, 'TargetID')] || {}, o = { set: s, to: nm, hz: tn(c[2], 'HorizontalCircle'), v: tn(c[2], 'VerticalCircle'), sd: tn(c[2], 'EDMDistance'), ht: t.ht ?? null, pc: t.pc || 0, ppm: (A[s.atm] || {}).ppm || 0, code: tag(x, 'Code'), face: tag(c[2], 'Face') === 'Face2' ? 2 : tag(c[2], 'Face') === 'Face1' ? 1 : null, date: (/TimeStamp="([^"]*)"/.exec(m[2]) || [])[1] || '' }; if (c[1] === 'MTA' || /MeanTurnedAngle/.test(tag(x, 'Method')) || cl === 'MTA') mta.push(o); else raw.push(o); }
      else if (g && cl !== 'Averaged' && tag(x, 'Method') === 'Coordinates') { const e = tn(g[1], 'East'), n = tn(g[1], 'North'); if (nm && e != null && n != null && !R.points.some(p => p.name === nm)) R.points.push({ name: nm, e, n, z: tn(g[1], 'Elevation'), code: tag(x, 'Code') }); }
    }
  }
  const key = (o) => R.setups.indexOf(o.set) + '|' + o.to, have = new Set(raw.map(key)); R.obs = raw.concat(mta.filter(o => !have.has(key(o))));      // rata-rata hanya dipakai bila bacaan mentahnya tidak ada
  if (!R.obs.length) R.warn.push(R.points.length ? 'Berkas ini tidak memuat bacaan mentah total station (hanya koordinat). Ekspor JobXML langsung dari Trimble Access, bukan dari Trimble Business Center' : 'Tidak ada data yang bisa dipakai di berkas ini'); if (corrG) R.warn.push('Pekerjaan Trimble ini memakai jarak grid di layar; bacaan mentah tetap jarak lapangan — atur skala di Pengaturan'); return R;
}

// ---------- tabel (CSV / TXT / Excel) ----------
const HEAD = {
  stn: /^(stn|station|titik\s*(alat|berdiri)|instrument\s*point|berdiri\s*alat|tempat\s*alat|setup|from|dari|alat)$/i, hi: /^(hi|ih|ti|t\.?\s*alat|tinggi\s*alat|instrument\s*height)(\s*\(m\))?$/i, to: /^(to|target(\s*point)?|titik\s*(bidik|target|sasaran)|sasaran|bidik(an)?|ke)$/i, pt: /^(pt|point|titik|nama(\s*titik)?|name|id|no\.?\s*titik|bm)$/i,
  hz: /^(hz|ha|h\.?\s*angle|horizontal|sudut\s*(h|hz|horizontal|datar)|bacaan\s*(hz|horizontal))$/i, hd1: /^(hz|sudut\s*horizontal)\s*°$/i, hm1: /^(hz|sudut\s*horizontal)?\s*['′]\s*(hz)?$/i, v: /^(v|va|vz|zenith?|zenit|vertical|sudut\s*(v|vertikal|zenit)|bacaan\s*(v|vertikal))$/i,
  sd: /^(sd|slope(\s*dist(ance)?)?|jarak\s*miring|sdist)(\s*\(m\))?$/i, hd: /^(hd|hdist|horizontal\s*dist(ance)?|jarak(\s*(datar|horizontal))?|dist(ance)?)(\s*\(m\))?$/i, ht: /^(ht|hr|tr|prism\s*height|t\.?\s*(prisma|target|reflektor)|tinggi\s*(prisma|target|reflektor)|rod)(\s*\(m\))?$/i, dh: /^(height\s*difference|dh|δh|beda\s*tinggi|vd|vdist)(\s*\(m\))?$/i, face: /^(face|muka|b\s*\/\s*lb|posisi|b\/lb)$/i, code: /^(remarks?|code|kode|desc(ription)?|ket(erangan)?|deskripsi|remark|catatan)$/i, pc: /^(pc|prism(\s*const(ant)?)?|konstanta(\s*prisma)?)(\s*\(mm\))?$/i,
  e: /^(e|x|east(ing)?|timur)(\s*\(m\))?$/i, n: /^(n|y|north(ing)?|utara)(\s*\(m\))?$/i, z: /^(z|h|rl|el(ev(asi|ation)?)?|tinggi|height)(\s*\(m\))?$/i, ctl: /^(ikat|ctl|control|tetap|fix(ed)?|kontrol)$/i,
  line: /^(jalur|line|seksi|section)$/i, slag: /^(slag|setup\s*no\.?|no\.?|nomor)$/i, bp: /^(back\s*point|titik\s*belakang|belakang|bs\s*(point|titik)|dari\s*titik)$/i, mp: /^(fore\s*point|titik\s*muka|muka|fs\s*(point|titik)|ke\s*titik)$/i,
  bba: /^(ba\s*back|b(ll?a?k(ang)?)?[\s.]*ba|ba\s*b(elakang|lk)?)$/i, bbt: /^(bt\s*back|b(lk|elakang)?[\s.]*bt|bt\s*b(elakang|lk)?|bs|backsight|rb|baca(an)?\s*belakang)$/i, bbb: /^(bb\s*back|b(lk|elakang)?[\s.]*bb|bb\s*b(elakang|lk)?)$/i, mba: /^(ba\s*fore|m(uka|k)?[\s.]*ba|ba\s*m(uka|k)?)$/i, mbt: /^(bt\s*fore|m(uka|k)?[\s.]*bt|bt\s*m(uka|k)?|fs|foresight|rf|baca(an)?\s*muka)$/i, mbb: /^(bb\s*fore|m(uka|k)?[\s.]*bb|bb\s*m(uka|k)?)$/i, b2: /^(bt\s*back\s*2|bt\s*belakang\s*2|bs\s*2|b\s*bt\s*2)$/i, m2: /^(bt\s*fore\s*2|bt\s*muka\s*2|fs\s*2|m\s*bt\s*2)$/i, db: /^(back\s*distance|jarak\s*belakang|db|d\s*bs)(\s*\(m\))?$/i, dm: /^(fore\s*distance|jarak\s*muka|dm|d\s*fs)(\s*\(m\))?$/i, jenis: /^(jenis|type|tipe)$/i
};
export function mapHead(row) { const m = {}; row.forEach((c, i) => { const t = String(c ?? '').replace(/\s+/g, ' ').trim(); if (!t) return; for (const k in HEAD) if (m[k] === undefined && HEAD[k].test(t)) { m[k] = i; break; } }); return m; }
const headKind = (m) => ((m.bp != null || m.from != null || m.pt != null || m.stn != null) && m.bbt != null && m.mbt != null) || (m.bbt != null && m.mbt != null) ? 'lev' : m.hz != null && (m.to != null || m.pt != null) ? 'ts' : (m.pt != null || m.to != null) && ((m.e != null && m.n != null) || m.z != null) ? 'pts' : null;
export function tableRows(rows, fmt = 'dms') {   // satu lembar → data; kepala tabel dicari di 40 baris pertama
  let hi = -1, M = null, kind = null; for (let i = 0; i < Math.min(40, rows.length); i++) { const m = mapHead(rows[i] || []), k = headKind(m); if (k) { hi = i; M = m; kind = k; break; } } if (!kind) return null;
  const R = blank(kind), g = (r, k) => (M[k] == null ? '' : r[M[k]] ?? ''), G = (r, k) => N0(g(r, k)), S = (r, k) => String(g(r, k) ?? '').trim(); let cur = null, line = '1', last = null, bad = 0, gap = false; const key = (to, f) => to + '|' + f, seen = new Set(), rep = new Set();
  // gap: nama alat ditulis lagi sesudah baris kosong. Alat dianggap didirikan ulang hanya bila sasaran yang sama dibidik lagi;
  // bila sasarannya baru, itu nama alat yang ditulis di tiap sasaran (bila dipecah, sudut antar-sasaran hilang dan titik tidak terhitung)
  // sudut tiga kolom (° ' ″): kolom Hz / V diikuti dua kolom kepala ′ dan ″
  const H = (rows[hi] || []).map(c => String(c ?? '').trim()), tri = (k) => { const i = M[k]; return i != null && /^['′]|menit|^m$/i.test(H[i + 1] || '') && /^["″]|detik|^s$|^d$/i.test(H[i + 2] || ''); }, t3 = { hz: tri('hz'), v: tri('v') };
  const ang = (r, k) => { const i = M[k]; if (i == null) return null; if (t3[k]) { const a = N0(r[i]), b = N0(r[i + 1]) || 0, c = N0(r[i + 2]) || 0; if (a == null) return null; if (b >= 60 || c >= 60 || b < 0 || c < 0) return NaN; return Math.abs(a) + b / 60 + c / 3600; } const x = r[i]; if (x === '' || x == null) return null; if (isFinite(num(x)) && !R.numAng) R.numAng = String(x); return parseAngle(x, fmt); };
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || []; if (!r.some(c => String(c ?? '').trim() !== '')) continue;
    if (kind === 'pts') { const nm = S(r, M.pt != null ? 'pt' : 'to'); if (!nm || /^(contoh|catatan)/i.test(nm)) continue; const e = G(r, 'e'), n = G(r, 'n'), z = G(r, 'z'); if (e == null && z == null) { bad++; continue; } const c = S(r, 'ctl').toUpperCase().replace(/[^XYZ]/g, ''); R.points.push({ name: nm, e, n, z, code: S(r, 'code'), ...(M.ctl != null ? { ctl: c } : {}) }); }
    else if (kind === 'ts') {
      const st = S(r, 'stn'), h = G(r, 'hi'), to = S(r, M.to != null ? 'to' : 'pt'), hz = ang(r, 'hz'), fc = S(r, 'face'), fn = /^(2|lb|ii|f2|luar|l)/i.test(fc) ? 2 : /^(1|b|i|f1|r)/i.test(fc) ? 1 : null, again = h != null && gap && cur && st.replace(/^\*/, '') === cur.stn, ulang = again && (!to || seen.has(key(to, fn)));
      if (st && (!cur || st.replace(/^\*/, '') !== cur.stn || ulang || (h != null && cur.hi != null && Math.abs(h - cur.hi) > 5e-4))) { const f = /^(\*|bebas|free)/i.test(st); cur = { stn: st.replace(/^\*/, ''), hi: h, free: f }; R.setups.push(cur); seen.clear(); } else if (again) rep.add(cur.stn); gap = !st; if (!to) continue; seen.add(key(to, fn)); if (!cur) { cur = { stn: '', hi: h, free: false }; R.setups.push(cur); } if (cur.hi == null && h != null) cur.hi = h;
      const v = ang(r, 'v'); if (hz == null || Number.isNaN(hz) || Number.isNaN(v)) { bad++; continue; } R.obs.push({ set: cur, to, hz, v, sd: G(r, 'sd'), hd: G(r, 'sd') != null ? null : G(r, 'hd'), dh: v == null ? G(r, 'dh') : null, ht: G(r, 'ht'), pc: G(r, 'pc') || 0, code: S(r, 'code'), face: fn });
    } else {
      if (S(r, 'line')) line = S(r, 'line'); const bp = S(r, M.bp != null ? 'bp' : 'stn') || (last ? last.to : ''), mp = S(r, M.mp != null ? 'mp' : 'to'), b = { ba: G(r, 'bba'), bt: G(r, 'bbt'), bb: G(r, 'bbb'), d: G(r, 'bba') != null && G(r, 'bbb') != null ? null : G(r, 'db') || null }, m = { ba: G(r, 'mba'), bt: G(r, 'mbt'), bb: G(r, 'mbb'), d: G(r, 'mba') != null && G(r, 'mbb') != null ? null : G(r, 'dm') || null }; if (!mp || (m.bt == null && m.ba == null)) { if (mp || b.bt != null) bad++; continue; }
      const D = /^d/i.test(S(r, 'jenis')) || (M.jenis == null && b.bt == null && b.ba == null); if (D) { R.slags.push({ kind: 'D', line, from: '', to: mp, m, note: S(r, 'code'), _ref: last }); continue; } if (last && last.line !== line && !S(r, M.bp != null ? 'bp' : 'stn')) { bad++; continue; } last = { line, from: bp, to: mp, b, m, b2: G(r, 'b2'), m2: G(r, 'm2'), note: S(r, 'code') }; R.slags.push(last);
    }
  }
  if (bad) { R.bad = bad; R.warn.push('Ada baris yang dilewati karena kosong atau salah tulis'); } if (rep.size) R.warn.push('Nama titik alat ditulis ulang di tiap sasaran; dibaca sebagai satu kali berdiri alat'); return R;
}
export function splitCSV(text) { const L = text.replace(/^\uFEFF/, '').split(/\r?\n/), h = L.slice(0, 20).join('\n'), c = (d) => h.split(d).length, d = [';', '\t', ','].map(x => [x, c(x)]).sort((a, b) => b[1] - a[1])[0]; const sep = d[1] > 3 ? d[0] : ' '; return L.map(l => { if (sep === ' ') return l.trim().split(/\s+/); const o = []; let q = false, s = ''; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"' && (q || !s.trim())) { if (q && l[i + 1] === '"') { s += '"'; i++; } else q = !q; } else if (ch === sep && !q) { o.push(s); s = ''; } else s += ch; } o.push(s); return o.map(x => x.trim()); }); }
export function merge(list) { const R = blank(''); for (const x of list) if (x) { R.kind = R.kind || x.kind; for (const k of ['setups', 'obs', 'points', 'slags', 'warn']) R[k].push(...x[k]); Object.assign(R.inst, x.inst); R.numAng = R.numAng || x.numAng; R.bad = (R.bad || 0) + (x.bad || 0); } return R; }
export function parseText(name, text, fmt = 'dms') {
  const ext = (/\.(\w+)$/.exec(name || '') || [])[1]?.toLowerCase(); let R = null;
  if (/<JOBFile/i.test(text.slice(0, 4000))) R = parseJXL(text); else if (/^For\s+\w+\|/m.test(text.slice(0, 4000))) R = parseDiNi(text); else if (/^\s*\*?(11|41)\d{4}[+\-?]/.test(text)) R = parseGSI(text);
  if (!R) R = tableRows(splitCSV(text), fmt); if (!R) throw new Error(ext === 'job' ? 'Berkas .job Trimble tertutup — ekspor dulu ke JobXML (.jxl) dari Trimble Access' : 'Isi berkas tidak dikenali. Yang bisa dibaca: Leica GSI, Trimble JobXML (.jxl), Trimble DiNi (.dat), CSV/TXT berkepala kolom, dan format Excel MineGeo'); return R;
}
export function parseSheets(sheets, fmt = 'dms') { const L = sheets.map(s => (/petunjuk|contoh|instructions|example/i.test(s.name) ? null : tableRows(s.rows, fmt))).filter(Boolean); if (!L.length) throw new Error('Tabel di berkas Excel tidak dikenali — pakai templat dari MineGeo atau beri nama kolomnya'); return merge(L); }

// ---------- masukkan ke proyek ----------
export function addSource(P, name, text, R, o = {}) {
  const h = hashText(typeof text === 'string' ? text : JSON.stringify(text)), dup = P.sources.find(s => s.hash === h); if (dup && !o.force) return { dup: dup.name };
  const src = { id: nid(P), name, kind: R.kind, hash: h, inst: R.inst.model ? [R.inst.model, R.inst.serial].filter(Boolean).join(' · ') : '', pcAdd: 0, ppmAdd: 0, ...(R.inst.sHz ? { sHz: R.inst.sHz, sV: R.inst.sV, sD: R.inst.sD, ppm: R.inst.ppm } : {}) }; P.sources.push(src);
  const ids = new Map(), r = { src, setups: 0, obs: 0, points: 0, slags: 0, twin: 0, warn: R.warn, bad: R.bad || 0 }, sig = new Set(P.obs.map(b => { const s = P.setups.find(x => x.id === b.set); return [s && s.stn, b.to, (b.hz ?? 0).toFixed(5), (b.v ?? 0).toFixed(5), (b.sd ?? b.hd ?? 0).toFixed(3)].join('|'); }));
  for (const s of R.setups) { if (!R.obs.some(q => q.set === s)) continue; const id = nid(P); ids.set(s, id); P.setups.push({ id, src: src.id, stn: s.stn || '', hi: s.hi ?? null, free: !!s.free, date: s.date || '' }); r.setups++; }
  for (const q of R.obs) { const k = [q.set.stn, q.to, (q.hz ?? 0).toFixed(5), (q.v ?? 0).toFixed(5), (q.sd ?? q.hd ?? 0).toFixed(3)].join('|'), tw = q.set.stn && sig.has(k); if (tw) r.twin++; P.obs.push({ id: nid(P), src: src.id, set: ids.get(q.set), to: q.to, hz: q.hz, v: q.v ?? null, sd: q.sd ?? null, hd: q.hd ?? null, dh: q.dh ?? null, ht: q.ht ?? null, pc: q.pc || 0, ppm: q.ppm || 0, code: q.code || '', face: q.face || null, date: q.date || '', role: tw ? 'X' : 'S', ...(tw ? { man: true, why: 'Sama persis dengan data yang sudah ada' } : {}) }); r.obs++; }
  for (const p of R.points) { const x = P.points.find(q => q.name === p.name); if (!x) { P.points.push({ name: p.name, e: p.e ?? null, n: p.n ?? null, z: p.z ?? null, ctl: p.ctl !== undefined ? p.ctl : p.lev ? (p.z ? 'Z' : '') : R.kind === 'pts' && p.e != null ? 'XY' + (p.z != null ? 'Z' : '') : '', sxy: 0, sz: 0, note: p.code || '', src: src.id }); r.points++; } else if (p.e != null && x.e != null && Math.hypot(p.e - x.e, p.n - x.n) > 0.001) (r.clash || (r.clash = [])).push(p.name); else { if (x.e == null && p.e != null) { x.e = p.e; x.n = p.n; } if (x.z == null && p.z != null) x.z = p.z; } }
  const lm = new Map(), used = new Set(P.level.slags.map(s => String(s.line))), ren = {}; for (const s of R.slags) { let l = String(s.line || 1); if (!(l in ren)) { let n = l, i = 2; while (used.has(n)) n = `${l}-${i++}`; ren[l] = n; } const id = nid(P); lm.set(s, id); const { _ref, ...q } = s; P.level.slags.push({ ...q, id, src: src.id, line: ren[l], ...(_ref ? { ref: lm.get(_ref) ?? _ref } : {}) }); r.slags++; }
  for (const s of P.level.slags) if (s.ref && typeof s.ref === 'object') s.ref = lm.get(s.ref) ?? null; return r;
}

// ---------- templat Excel ----------
const h = (v) => ({ v, s: 'head' }), I = (s = 'in') => ({ v: '', s });
export function levelTemplate(n = 200, tr = (s) => s) {
  const H = ['Jalur', 'Slag', 'Jenis', 'Titik belakang', 'BA belakang', 'BT belakang', 'BB belakang', 'Titik muka', 'BA muka', 'BT muka', 'BB muka', 'BT belakang 2', 'BT muka 2', 'Keterangan', 'Jarak belakang (m)', 'Jarak muka (m)', 'Beda tinggi (m)', 'Cek BT belakang', 'Cek BT muka', 'Cek jarak'], rows = [[{ v: tr('FORMULIR UKUR WATERPASS'), s: 'title' }], [{ v: tr('Isi hanya kolom kuning. Kolom biru dihitung otomatis. Satuan bacaan: meter.'), s: 'sub' }], H.map(x => h(tr(x)))];
  for (let i = 0; i < n; i++) { const r = i + 4, full = (a, b) => `AND(ISNUMBER(${a}${r}),ISNUMBER(${b}${r}))`; rows.push([I(), I('in0'), I(), I(), I('in3'), I('in3'), I('in3'), I(), I('in3'), I('in3'), I('in3'), I('in3'), I('in3'), I(), { f: `IF(${full('E', 'G')},ROUND((E${r}-G${r})*100,2),"")`, s: 'calc1' }, { f: `IF(${full('I', 'K')},ROUND((I${r}-K${r})*100,2),"")`, s: 'calc1' }, { f: `IF(${full('F', 'J')},ROUND(IF(${full('L', 'M')},((F${r}-J${r})+(L${r}-M${r}))/2,F${r}-J${r}),5),"")`, s: 'calc' }, { f: `IF(${full('E', 'G')},IF(ABS((E${r}+G${r})/2-F${r})<=0.001001,"OK","CEK"),"")`, s: 'calc1' }, { f: `IF(${full('I', 'K')},IF(ABS((I${r}+K${r})/2-J${r})<=0.001001,"OK","CEK"),"")`, s: 'calc1' }, { f: `IF(${full('O', 'P')},IF(ABS(O${r}-P${r})<=5,"OK","CEK"),"")`, s: 'calc1' }]); }
  const pet = [tr('CARA MENGISI'), '', tr('1. Lembar "BM": isi titik yang tingginya sudah diketahui. Kolom Ikat diisi Z.'), tr('2. Lembar "Waterpass": satu baris = satu kali berdiri alat (slag).'), tr('3. Jalur: nomor atau nama jalur. Pergi dan pulang diberi jalur berbeda, misalnya 1 dan 2.'), tr('4. BA, BT, BB: benang atas, tengah, bawah dalam meter, misalnya 1.523.'), tr('5. Tanpa BA dan BB, tulis jarak langsung di kolom Jarak (timpa rumusnya).'), tr('6. BT belakang 2 dan BT muka 2: bacaan kedua setelah alat diangkat. Boleh kosong.'), tr('7. Titik bantu diberi nama TP1, TP2, … Nama TP boleh berulang di jalur lain.'), tr('8. Titik detail (tidak menjadi titik muka): isi Jenis dengan D, Titik belakang dikosongkan, bacaan di kolom muka. Letakkan di bawah slag tempat titik itu dibidik.'), tr('9. Kolom Cek bertuliskan CEK berarti bacaan perlu diulang di lapangan.'), '', tr('Setelah selesai: MineGeo → menu Survey → Waterpass → Impor.')];
  return [{ name: tr('Petunjuk'), rows: pet.map((t, i) => [{ v: t, s: i ? 'note' : 'title' }]), cols: [110], grid: false, portrait: true }, { name: tr('Waterpass'), rows, cols: [8, 6, 7, 14, 10, 10, 10, 14, 10, 10, 10, 11, 10, 18, 11, 11, 12, 10, 10, 9], freeze: 'E4', merges: ['A1:H1', 'A2:N2'], heights: { 2: 30 }, valid: [{ ref: `C4:C${n + 3}`, list: ['D'] }] },
    { name: 'BM', rows: [[{ v: tr('TITIK TINGGI TETAP (BM)'), s: 'title' }], [{ v: tr('Semua BM harus memakai sistem tinggi yang sama.'), s: 'sub' }], ['Titik', 'E', 'N', 'Z', 'Ikat', 'Keterangan'].map(x => h(tr(x))), ...Array.from({ length: 30 }, () => [I(), I('in3'), I('in3'), I('in3'), I(), I()])], cols: [16, 14, 14, 12, 8, 30], freeze: 'A4', merges: ['A1:F1', 'A2:F2'] }];
}
// selisih bacaan B (baris di atasnya) dan LB, dalam detik
export const faceCheck = (r) => { const p = r - 1, ok = `AND(D${r}="LB",D${p}="B",C${r}=C${p},`, dg = (a, b, c, q) => `(${a}${q}+${b}${q}/60+${c}${q}/3600)`; return [{ f: `IF(${ok}ISNUMBER(E${r}),ISNUMBER(E${p})),ROUND((MOD(${dg('E', 'F', 'G', r)}-${dg('E', 'F', 'G', p)}+360,360)-180)*3600,1),"")`, s: 'calc1' }, { f: `IF(${ok}ISNUMBER(H${r}),ISNUMBER(H${p})),ROUND((${dg('H', 'I', 'J', r)}+${dg('H', 'I', 'J', p)}-360)*3600,1),"")`, s: 'calc1' }]; };
export function traverseTemplate(n = 200, tr = (s) => s) {
  const H = ['Titik alat', 'Tinggi alat (m)', 'Titik bidik', 'B/LB', 'Hz', "'", '"', 'V', "'", '"', 'Jarak miring (m)', 'Tinggi prisma (m)', 'Konstanta prisma (mm)', 'Kode', 'Cek Hz (″)', 'Cek V (″)'], rows = [[{ v: tr('FORMULIR UKUR POLIGON'), s: 'title' }], [{ v: tr('Isi kolom kuning. Hz dan V: derajat, menit, detik. V = sudut zenit. Titik alat cukup ditulis di baris pertama tiap berdiri alat. Kolom biru: selisih B dan LB; bila melebihi 60″ ada angka yang salah tulis.'), s: 'sub' }], H.map(x => h(tr(x)))];
  for (let i = 0; i < n; i++) rows.push([I(), I('in3'), I(), I(), I('in0'), I('in0'), I(), I('in0'), I('in0'), I(), I('in3'), I('in3'), I(), I(), ...faceCheck(i + 4)]);
  const pet = [tr('CARA MENGISI'), '', tr('1. Lembar "Titik kontrol": isi koordinat yang sudah diketahui. Kolom Ikat: XYZ, XY atau Z.'), tr('2. Lembar "Data poligon": satu baris = satu bidikan.'), tr('3. B/LB: B untuk biasa, LB untuk luar biasa.'), tr('4. Alat bebas (resection): awali nama titik alat dengan tanda *, misalnya *FS1. Tinggi alat dikosongkan.'), tr('5. Prisma dinding: tinggi prisma diisi 0.'), tr('6. Titik di atap: tinggi alat dan tinggi prisma diberi tanda minus bila diukur ke bawah.'), tr('7. Konstanta prisma hanya diisi bila jarak dari alat BELUM memuatnya.'), tr('8. Bidikan situasi boleh ditulis di tabel yang sama.'), tr('9. Poligon 4 BM: alat di BM2 membidik BM1, alat di BM3 membidik BM4. Keempatnya diisi di lembar "Titik kontrol".'), tr('10. Poligon pergi–pulang: saat pulang alat didirikan ulang di titik yang sama. Tulis lagi nama titik alat DAN tinggi alatnya, berurutan sesuai lapangan, sampai kembali ke BM awal.'), '', tr('Setelah selesai: MineGeo → menu Survey → Data mentah → Impor.')];
  return [{ name: tr('Petunjuk'), rows: pet.map((t, i) => [{ v: t, s: i ? 'note' : 'title' }]), cols: [110], grid: false, portrait: true }, { name: tr('Data poligon'), rows, cols: [12, 10, 14, 6, 7, 5, 7, 7, 5, 7, 13, 11, 12, 14, 10, 10], freeze: 'A4', merges: ['A1:H1', 'A2:P2'], heights: { 2: 30 }, valid: [{ ref: `D4:D${n + 3}`, list: ['B', 'LB'] }] },
    { name: tr('Titik kontrol'), rows: [[{ v: tr('TITIK IKAT / KONTROL'), s: 'title' }], [{ v: tr('Ikat: XYZ = posisi dan tinggi tetap, XY = posisi saja, Z = tinggi saja.'), s: 'sub' }], ['Titik', 'E', 'N', 'Z', 'Ikat', 'Keterangan'].map(x => h(tr(x))), ...Array.from({ length: 30 }, () => [I(), I('in3'), I('in3'), I('in3'), I(), I()])], cols: [16, 14, 14, 12, 8, 30], freeze: 'A4', merges: ['A1:F1', 'A2:F2'], valid: [{ ref: 'E4:E33', list: ['XYZ', 'XY', 'Z'] }] }];
}
