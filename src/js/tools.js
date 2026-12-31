// MineGeo - alat interaksi pada jendela grafis tunggal
import { S, emit, on, activeLayer, addItem, checkpoint, selected, selItems, setSel, toggleSel, isSel, findItem, newId } from './state.js';
import { distPointSeg, dist2, dist3, azimuth, toDMS, polyLength, polyArea } from './geom.js';
import { tinIndexOf } from './view.js';
import { planeSlope } from './dtmstyle.js';
import * as E from './edit.js';
import { effStyle } from './styles.js';
import { form, toast, fmt } from './ui.js';
import * as SH from './shapes.js';
import * as TR from './trim.js';
import * as TE from './triedit.js';
import { statsCached } from './solid.js';
import { trS } from './i18n.js';

let V = null;
let tmp = [];             // titik sementara (digitize / ukur / penampang / klip)
let drag = null;
let snapNow = null;       // hasil snap di posisi kursor
let box = null;           // kotak seleksi
let lasso = null;         // seleksi bebas / polygon: { mode:'lasso'|'poly', pts:[[sx,sy]], add, down, pending }
export const getLasso = () => lasso;
// seleksi polygon: titik dunia (bidang layar) ↔ layar
const lassoW = (sx, sy) => V.toWorld(V.screenL(sx, sy));
export const lassoPts = (l) => l ? (l.mode === 'poly' ? l.w.map(p => V.project(p).slice(0, 2)) : l.pts) : [];
export function cancelLasso() { if (!lasso) return false; lasso = null; V.render(); return true; }
let joinFirst = null;     // { layer, item, end, p }
let cursorS = null;
let idInfo = null;
let pick = null;   // { title, filter, list:[{layer,item}], resolve }
let ppick = null;  // { prompt, resolve, prevTool }
export const getIdentify = () => idInfo;

export const TOOL_INFO = {
  rect: 'Persegi panjang: klik sudut pertama lalu sudut berlawanan • ketik @dx,dy • opsi T=dari tengah, D=dimensi, R=rotasi, F=fillet • Esc = selesai',
  circle: 'Lingkaran: klik pusat lalu jari-jari (atau ketik angka) • opsi 2P, 3P, D=diameter • Esc = selesai',
  arc: 'Busur: 3 titik (awal, di busur, akhir) • opsi P=pusat-awal-akhir, A=arah • Esc = selesai',
  ll: 'Garis panjang & arah (LL): klik titik awal, gerakkan kursor • ketik 50, 50>135, >90, 5% • C tutup • Backspace mundur • Enter / klik kanan = selesai',
  ngon: 'Poligon beraturan: klik pusat lalu jari-jari • opsi I=inscribed, C=circumscribed, E=dari sisi, ketik angka sisi (mis. 8) sebelum klik',
  ellipse: 'Elips: klik pusat, ujung sumbu pertama, lalu jarak sumbu kedua (atau ketik angka)',
  select: 'Pilih: klik objek • Shift/Ctrl+klik tambah/kurang • Alt+klik = batal pilih • seret kiri→kanan = di dalam kotak, kanan→kiri = tersentuh • seret vertex = pindah titik, seret garis = pindah objek • Esc = kosongkan',
  orbit: 'Orbit: seret kiri = putar • seret kanan = zoom • tombol tengah = geser',
  point: 'Gambar titik: klik untuk menambah • K ketik koordinat • Enter / klik kanan = selesai',
  line: 'Gambar garis: klik menambah titik • Backspace hapus titik terakhir • K ketik koordinat • C tutup • Enter / klik kanan = selesai • Esc batal',
  poly: 'Gambar polygon: klik menambah titik • Enter / klik kanan = selesai (otomatis tertutup) • Esc batal',
  vmove: 'Pindah titik presisi (MV): seret / klik vertex lalu klik tujuan atau ketik koordinat • aturan Z & vertex bersambung di panel kanan • seret garis = pindah objek',
  vins: 'Sisip titik: klik pada segmen garis untuk menambah vertex • tahan & seret = titik baru langsung dipindah (snap)',
  vdel: 'Hapus titik: klik vertex yang akan dihapus',
  vdup: 'Lanjutkan garis / gandakan titik (LJ): klik vertex — pilihan di panel kanan: lanjut dari ujung, titik mandiri, cabang, atau gandakan titik',
  sdel: 'Hapus segmen: klik pada segmen (seperti GIS) — string terpecah / terbuka',
  brk: 'Break: pilih opsi di panel kanan (di titik / antar 2 vertex / segmen → titik / string → titik), lalu klik garis',
  join: 'Join: klik ujung garis / titik mandiri pertama, lalu berikutnya (berantai). Opsi string sama / antar string di panel kanan',
  renum: 'Ganti nomor string: klik string',
  measure: 'Ukur: klik titik-titik • jarak datar, miring, azimuth, ΔZ, grade • Esc ulang',
  section: 'Penampang: klik titik A lalu B',
  ppoint: 'Klik titik (snap titik/garis/permukaan berlaku) atau ketik koordinat di baris perintah • Esc = batal',
  tridel: 'Hapus segitiga DTM: klik segitiga, atau seret kotak untuk menghapus banyak segitiga • Ctrl+Z = undo',
  triadd: 'Tambah segitiga (TA): klik 3 vertex solid / DTM; klik berikutnya membentuk segitiga dengan titik pertama & terakhir (klik berurutan mengelilingi lubang) • Esc = selesai',
  triflip: 'Balik arah segitiga (TF): klik segitiga solid / DTM untuk membalik arah normalnya • Ctrl+Z = undo',
  pick: 'Klik polygon tertutup untuk dipilih / batal pilih • Enter / Spasi / klik kanan = selesai • Esc = batal',
  mid: 'Titik tengah (MID): klik titik A lalu B → titik baru di tengah A–B (X, Y, Z rata-rata) di layer aktif • Backspace = pilih ulang A • Esc = keluar',
  identify: 'Identifikasi (ID): klik objek / permukaan — koordinat, string, panjang, luas, kemiringan segmen & permukaan (% dan derajat)',
  pan: 'Geser (PAN): seret kiri untuk menggeser tampilan',
  clip: 'Klip manual: gambar polygon batas, Enter / klik kanan untuk selesai',
  trim: 'Trim (TR): klik bagian garis yang dibuang (dipotong di garis batas terdekat) • seret pagar = banyak sekaligus • Shift+klik = extend • aturan Z di panel kanan • Esc = selesai',
  extend: 'Extend (EX): klik dekat ujung garis → diperpanjang sampai garis batas • seret pagar = banyak sekaligus • Shift+klik = trim • aturan Z di panel kanan • Esc = selesai'
};
const DIG = new Set(['point', 'line', 'poly', 'clip', 'measure', 'section']);
let odrag = null;     // pindah objek: { list, set, base, sx0, sy0, d, moved, click }
export const getODrag = () => odrag;
let mvPick = null;    // MV presisi: vertex yang dipilih (mode klik → klik tujuan / ketik koordinat)
let hoverPin = null;  // vertex yang dipilih dari daftar bertumpuk (alat pindah titik)
let midA = null;   // alat titik tengah: { p:[x,y,z], ref } titik A terpilih
export const getMidA = () => midA;
let cont = null;   // lanjutkan garis dari vertex / titik mandiri (alat duplikat vertex)
// ---------- digitasi IKUTI GARIS (edge follow): klik titik awal & akhir pada garis yang ada → vertex di antaranya disalin ----------
let follow = null;   // { a: { layer, item, pos }, rev, prev: [[x,y,z]] }
export const followActive = () => !!follow;
export const getFollow = () => follow;
const posPt = (it, pos) => { const n = it.pts.length; const i = Math.floor(pos + 1e-9), f = pos - i; const a = it.pts[i % n], b = it.pts[(i + 1) % n]; if (!b || f < 1e-9) return [a[0], a[1], +a[2] || 0]; return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), (+a[2] || 0) + f * ((+b[2] || 0) - (+a[2] || 0))]; };
// jalur di sepanjang string dari posisi pa ke pb (posisi = indeks segmen + pecahan); garis tertutup: arah terpendek (rev = sebaliknya)
export function followPath(it, pa, pb, rev = false) {
  const n = it.pts.length, P = (q) => posPt(it, q);
  const walk = (dir) => {
    const out = [P(pa)]; if (Math.abs(pa - pb) < 1e-9) return out;
    if (!it.closed) { if (dir > 0) { for (let k = Math.floor(pa + 1e-9) + 1; k < pb - 1e-9; k++) out.push(P(k)); } else { for (let k = Math.ceil(pa - 1e-9) - 1; k > pb + 1e-9; k--) out.push(P(k)); } out.push(P(pb)); return out; }
    if (dir > 0) { let k = Math.floor(pa + 1e-9) + 1; let guard = 0; const target = pb >= pa ? pb : pb + n; while (k < target - 1e-9 && guard++ < n + 2) { out.push(P(k % n)); k++; } }
    else { let k = Math.ceil(pa - 1e-9) - 1; let guard = 0; const target = pb <= pa ? pb : pb - n; while (k > target + 1e-9 && guard++ < n + 2) { out.push(P(((k % n) + n) % n)); k--; } }
    out.push(P(pb)); return out;
  };
  const len = (Q) => { let L = 0; for (let i = 1; i < Q.length; i++) L += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); return L; };
  if (!it.closed) return walk(pb >= pa ? 1 : -1);
  const f = walk(1), b = walk(-1); const short = len(f) <= len(b) ? f : b, long = short === f ? b : f;
  return rev ? long : short;
}
function followTarget(sx, sy) {
  const v = findVertex(sx, sy, 10, null);
  if (v && v.item.type === 'line' && v.item.pts.length > 1) return { layer: v.layer, item: v.item, pos: v.idx };
  const sg = findSegment(sx, sy, 8);
  if (sg) { const a = sg.item.pts[sg.seg], b = sg.item.pts[(sg.seg + 1) % sg.item.pts.length]; const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2; const t = L2 ? Math.max(0, Math.min(1, ((sg.p[0] - a[0]) * (b[0] - a[0]) + (sg.p[1] - a[1]) * (b[1] - a[1])) / L2)) : 0; return { layer: sg.layer, item: sg.item, pos: sg.seg + t }; }
  return null;
}
export function toggleFollow(on) {
  const want = on === undefined ? !follow : !!on;
  if (want && !['line', 'point', 'poly'].includes(S.tool)) { toast('Ikuti garis hanya saat menggambar garis / titik / polygon', 'warn'); return false; }
  follow = want ? { a: null, rev: false, prev: null } : null;
  if (want) toast('Ikuti garis: klik titik AWAL pada garis yang diikuti, lalu titik AKHIR — vertex di antaranya ikut. R = arah sebaliknya (garis tertutup), Enter = selesai ikuti (digitasi lanjut)', 'info');
  emitDig(); V.render(); return true;
}
export function followEnd() { if (!follow) return false; follow = null; emitDig(); V.render(); toast('Ikuti garis selesai — lanjutkan digitasi (Enter lagi = simpan)', 'info'); return true; }
export function followReverse() { if (!follow) return false; follow.rev = !follow.rev; V.render(); return true; }
function followClick(sx, sy) {
  const tg = followTarget(sx, sy);
  if (!tg) { toast('Klik tepat pada garis / vertex yang ingin diikuti', 'warn'); return; }
  const P0 = posPt(tg.item, tg.pos);
  if (!follow.a || follow.a.item !== tg.item) {
    const last = tmp[tmp.length - 1];
    if (!last || Math.hypot(last[0] - P0[0], last[1] - P0[1]) > 1e-6) tmp.push(P0);
    follow.a = tg; toast(`Ikuti string ${tg.item.sn}: klik titik akhir pada garis yang sama`, 'info');
  } else {
    const path = followPath(tg.item, follow.a.pos, tg.pos, follow.rev);
    for (const q of path.slice(1)) { const l = tmp[tmp.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-9) tmp.push(q); }
    follow.a = tg; follow.rev = false; follow.prev = null;
    toast(`${path.length - 1} titik diikuti dari string ${tg.item.sn} — klik lagi untuk melanjutkan, Enter = selesai ikuti`, 'ok');
  }
  V.render(); emitDig();
}
export const getCont = () => cont;
export const isDigitizing = () => !!(tmp.length || SH.shapeCount() || drag || follow || box || fence || lasso || odrag || TE.hasTemp());   // impor dari jendela Survey menunggu gambar yang sedang dibuat selesai

export function initTools(view) {
  V = view;
  SH.initShapes({ render: () => { V.render(); emit('dig'); }, zOf: (p) => p[2] });
  V.handlers = { down: onDown, move: onMove, up: onUp, dbl: onDbl, right: onRight, navmove: () => {}, leave: () => { cursorS = null; snapNow = null; V.render(); } };
  V.overlays.push(drawOverlay);
}
export function setTool(t) {
  if (S.tool === 'pick' && pick && t !== 'pick') { finishPick(false); }
  if (S.tool === 'ppoint' && ppick && t !== 'ppoint') { const r = ppick; ppick = null; r.resolve(null); }
  if ((S.tool === 'line' || S.tool === 'point' || S.tool === 'poly') && tmp.length) finishDigitize(true);
  const wasShape = SH.isShapeTool(S.tool);
  if (cand) cancelCandidate(); hoverPin = null; odrag = null; mvPick = null;
  trimReset(); fence = null; trimHover = null;
  if (t !== 'triadd' && TE.hasTemp()) TE.cancel();
  S.tool = t; tmp = []; joinFirst = null; box = null; lasso = null; cont = null; stackPick = null; hoverV = null; midA = null; follow = null; if (t !== 'identify') idInfo = null;
  if (SH.isShapeTool(t)) SH.beginShape(t); else if (wasShape) SH.endShape();
  emit('tool', t); V.render();
}
export function resetTemp() { tmp = []; joinFirst = null; cont = null; midA = null; follow = null; V.render(); emitDig(); }

// ---------------- hit-test & snap ----------------
// Cache proyeksi layar per objek. Hanya dikosongkan bila kamera / tampilan berubah (bukan setiap frame) atau data
// berubah (invalidateProj). Saat menyeret vertex hanya objek yang diseret yang dihitung ulang.
let projCam = []; const projCache = new Map();
function camChanged() {
  // dibandingkan langsung tiap panggilan (murah): tidak bergantung pada frame render, sehingga hasil hit-test tidak
  // pernah memakai proyeksi kamera lama (mis. setelah zoom / fit sebelum frame berikutnya digambar)
  const c = projCam, O = V.O || [0, 0, 0];
  if (c[0] === V.C[0] && c[1] === V.C[1] && c[2] === V.C[2] && c[3] === V.az && c[4] === V.el && c[5] === V.upp && c[6] === V.W && c[7] === V.H && c[8] === V.ex && c[9] === O[0] && c[10] === O[1] && c[11] === O[2]) return false;
  projCam = [V.C[0], V.C[1], V.C[2], V.az, V.el, V.upp, V.W, V.H, V.ex, O[0], O[1], O[2]];
  return true;
}
function proj(item) {
  if (camChanged()) projCache.clear();
  let a = projCache.get(item.id);
  if (!a) { a = item.pts.map(p => V.project(p)); projCache.set(item.id, a); }
  return a;
}
export function invalidateProj() { projCache.clear(); trimReset(); }
function visibleItems(fn) {
  for (const ly of S.project.layers) { if (!ly.visible) continue; for (const it of ly.items) { if (it.hidden) continue; if (V.slab && !it.pts.some(p => V.inSlab(p))) continue; fn(ly, it); } }
}
export function findVertex(sx, sy, r = 10, exclude) {
  let best = null, bd = r;
  visibleItems((ly, it) => {
    // exclude: item (seluruhnya), Set item (objek yang sedang dipindah) atau { item, idx } (vertex yang diseret)
    if (it === exclude || (exclude instanceof Set && exclude.has(it))) return;
    const skip = exclude && exclude.item === it ? exclude.idx : -1;
    const P = proj(it);
    for (let i = 0; i < P.length; i++) { if (i === skip) continue; const d = Math.hypot(P[i][0] - sx, P[i][1] - sy); if (d < bd) { bd = d; best = { layer: ly, item: it, idx: i, p: it.pts[i] }; } }
  });
  return best;
}
// semua vertex yang bertumpuk di lokasi yang sama di layar (beda string / layer / segmen, atau
// ujung awal & akhir string yang sama). Toleransi layar agar titik yang tampak menumpuk ikut terdeteksi.
export function verticesAt(v, px = 4, tol = 0.002) {
  const out = []; const [x, y] = v.p; const c = V.project(v.p);
  visibleItems((ly, it) => {
    const P = proj(it);
    it.pts.forEach((p, i) => { if ((Math.abs(p[0] - x) <= tol && Math.abs(p[1] - y) <= tol) || Math.hypot(P[i][0] - c[0], P[i][1] - c[1]) <= px) out.push({ layer: ly, item: it, idx: i, p }); });
  });
  return out;
}
// keterangan satu vertex: bagian dari objek apa (agar titik yang tampak "mandiri" karena style tetap jelas sambungannya)
export function describeVertex(s) {
  const it = s.item, n = it.pts.length;
  if (it.type === 'points') return { short: `Str ${it.sn} • mandiri`, long: `Layer ${s.layer.name} • String ${it.sn} • titik mandiri (tidak tersambung)`, end: null };
  const end = it.closed || n < 2 ? null : s.idx === 0 ? 'start' : s.idx === n - 1 ? 'end' : null;
  const hidden = effStyle(s.layer, it).line === 'none';
  return {
    short: `Str ${it.sn} • ${s.idx + 1}/${n}`,
    long: `Layer ${s.layer.name} • String ${it.sn} • vertex ke-${s.idx + 1} dari ${n} — tersambung dalam ${it.closed ? 'polygon' : 'garis'}${end ? (end === 'start' ? ' (ujung awal)' : ' (ujung akhir)') : ''}${hidden ? ' • garis disembunyikan oleh style' : ''}`,
    end
  };
}
// ---- pemilih titik bertumpuk: titik-titik "dikipas" di sekitar lokasi, pilih langsung dengan kursor ----
let stackPick = null;   // { stack, w (lokasi dunia), pos: [[x,y]], hover, chips: [{label, fn, r}] }
export const getStackPick = () => stackPick;
export function cancelStackPick() { if (!stackPick) return false; stackPick = null; V.render(); return true; }
function stackActions(stack) {
  const acts = [];
  // ujung awal & akhir string yang sama → tutup polygon; ujung-ujung string berbeda / titik mandiri → sambungkan
  const ends = stack.map(s => ({ s, d: describeVertex(s) })).filter(x => x.d.end || x.s.item.type === 'points');
  const byItem = new Map(); for (const x of ends) { if (x.s.item.type === 'points') continue; const a = byItem.get(x.s.item) || []; a.push(x); byItem.set(x.s.item, a); }
  for (const [it, a] of byItem) if (a.length >= 2 && it.pts.length > 2) {
    acts.push({ label: `Tutup polygon str ${it.sn}`, title: 'Ujung awal & akhir string ini berada di titik yang sama: jadikan polygon tertutup (titik ganda dibuang)', fn: () => { checkpoint(); it.pts.pop(); it.closed = it.pts.length >= 3; emit('changed'); toast(`String ${it.sn} ditutup menjadi polygon (${it.pts.length} titik)`, 'ok'); } });
  }
  const others = ends.filter(x => !(byItem.get(x.s.item)?.length >= 2) && !x.s.layer.locked);
  if (others.length >= 2 && others[0].s.item !== others[1].s.item) {
    const [A, B] = others;
    const ref = (x) => x.s.item.type === 'points' ? { layer: x.s.layer, item: x.s.item, idx: x.s.idx } : { layer: x.s.layer, item: x.s.item, end: x.d.end };
    acts.push({ label: `Sambungkan (str ${A.s.item.sn} + ${B.s.item.sn})`, title: 'Gabungkan kedua ujung yang bertemu di titik ini menjadi satu string (titik ganda dibuang)', fn: () => { checkpoint(); E.joinAny(ref(A), ref(B)); emit('changed'); toast('Ujung disambungkan menjadi satu string', 'ok'); } });
  }
  acts.push({ label: `Hapus semua (${stack.length})`, danger: true, title: 'Hapus semua titik bertumpuk di lokasi ini', fn: () => { checkpoint(); delStack(stack); emit('changed'); toast(`${stack.length} titik bertumpuk dihapus`, 'ok'); } });
  acts.push({ label: 'Batal', title: 'Esc / klik kanan', fn: () => { } });
  return acts;
}
function delStack(list) {
  // indeks terbesar dulu per item agar indeks lain tidak bergeser
  list.slice().sort((a, b) => (a.item.id - b.item.id) || (b.idx - a.idx)).forEach(s => { if (s.item.pts[s.idx] === s.p) E.deleteVertex(s.layer, s.item, s.idx); });
}
function openStackPick(stack) {
  stackPick = { stack, w: stack[0].p.slice(0, 3), hover: -1, chipHover: -1, acts: stackActions(stack), pos: [], chips: [] };
  toast(`${stack.length} titik bertumpuk: klik titik yang ingin dihapus (arahkan kursor untuk melihat sambungannya). Esc = batal`, 'info');
  V.render();
}
function layoutStackPick() {
  const sp = stackPick; const c = V.project(sp.w); const n = sp.stack.length;
  // nomor dikipas pada busur di ATAS lokasi; tombol aksi & keterangan di bawahnya
  const span = n === 1 ? 0 : Math.min(160, 50 * (n - 1)) * Math.PI / 180;
  const step = n > 1 ? span / (n - 1) : 0;
  const R = n > 1 ? Math.max(50, 19 / Math.sin(step / 2)) : 50;
  sp.c = c;
  sp.pos = sp.stack.map((_, k) => {
    const a = -Math.PI / 2 - span / 2 + k * step;
    return [Math.max(16, Math.min(V.W - 16, c[0] + R * Math.cos(a))), Math.max(16, Math.min(V.H - 16, c[1] + R * Math.sin(a)))];
  });
}
function stackHit(sx, sy) {
  const sp = stackPick; if (!sp) return null;
  for (let k = 0; k < sp.pos.length; k++) if (Math.hypot(sp.pos[k][0] - sx, sp.pos[k][1] - sy) <= 15) return { k };
  for (let k = 0; k < sp.chips.length; k++) { const r = sp.chips[k]; if (sx >= r[0] && sx <= r[0] + r[2] && sy >= r[1] && sy <= r[1] + r[3]) return { chip: k }; }
  return null;
}
function stackClick(sx, sy) {
  const sp = stackPick; const h = stackHit(sx, sy);
  stackPick = null;
  if (h && h.k !== undefined) {
    const s = sp.stack[h.k];
    if (lockedHit(s)) { V.render(); return; }
    if (s.item.pts[s.idx] !== s.p) { toast('Titik sudah berubah — klik lagi', 'warn'); V.render(); return; }
    checkpoint(); const r = E.deleteVertex(s.layer, s.item, s.idx); emit('changed');
    const d = describeVertex(s);
    toast(`Dihapus: ${d.short}${r === 'point' ? ' — sisa 1 titik menjadi titik mandiri' : ''}. ${sp.stack.length - 1} titik lain tetap.`, 'ok');
    return;
  }
  if (h && h.chip !== undefined) { sp.acts[h.chip].fn(); V.render(); return; }
  V.render();   // klik di luar = batal
}
function drawItemPath(ctx, v, it, col) {
  const P = it.pts.map(p => v.project(p));
  ctx.strokeStyle = col; ctx.fillStyle = col;
  if (it.type === 'line' && P.length > 1) {
    ctx.lineWidth = 3; ctx.setLineDash([7, 4]);
    ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (it.closed) ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const q of P) { ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, Math.PI * 2); ctx.fill(); }
}
function drawStackPick(ctx, v) {
  const sp = stackPick; if (!sp) return;
  layoutStackPick();
  const c = sp.c, accent = v.colors.accent, n = sp.stack.length;
  if (sp.hover >= 0) { const s = sp.stack[sp.hover]; drawItemPath(ctx, v, s.item, '#facc15'); }
  ctx.font = '11px Segoe UI, sans-serif'; ctx.textBaseline = 'middle';
  sp.stack.forEach((s, k) => {
    const [x, y] = sp.pos[k]; const on = sp.hover === k; const col = effStyle(s.layer, s.item).color;
    ctx.strokeStyle = on ? '#facc15' : 'rgba(148,163,184,.8)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.beginPath(); ctx.arc(x, y, on ? 15 : 13, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = on ? 3 : 2; ctx.strokeStyle = on ? '#facc15' : col; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.fillText(String(k + 1), x, y + 0.5);
    // label singkat di samping
    ctx.font = '11px Segoe UI, sans-serif'; const lab = describeVertex(s).short;
    const tw = ctx.measureText(lab).width;
    const up = Math.abs(x - c[0]) < 30 || n > 3;   // dekat sumbu tengah / banyak titik: label di atas nomor
    const right = x >= c[0];
    const lx = up ? x - tw / 2 : right ? x + 19 : x - 19 - tw, ly = up ? y - 26 : y;
    ctx.fillStyle = 'rgba(15,23,42,.85)'; ctx.fillRect(lx - 3, ly - 8, tw + 6, 16);
    ctx.fillStyle = on ? '#facc15' : '#e2e8f0'; ctx.textAlign = 'left'; ctx.fillText(lab, lx, ly);
  });
  ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(c[0], c[1], 3.5, 0, Math.PI * 2); ctx.fill();
  // tombol aksi di bawah lokasi
  ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'left';
  const ws = sp.acts.map(a => ctx.measureText(a.label).width + 16);
  const total = ws.reduce((a, b) => a + b, 0) + 6 * (ws.length - 1);
  let x = Math.max(6, Math.min(V.W - total - 6, c[0] - total / 2)); const y = Math.min(V.H - 30, c[1] + 22);
  sp.chips = sp.acts.map((a, k) => {
    const r = [x, y, ws[k], 22]; const on = sp.chipHover === k;
    ctx.fillStyle = on ? (a.danger ? '#be123c' : accent) : 'rgba(15,23,42,.92)'; ctx.strokeStyle = a.danger ? '#f43f5e' : accent; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(r[0], r[1], r[2], r[3], 6) : ctx.rect(r[0], r[1], r[2], r[3]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? '#0b1020' : (a.danger ? '#fda4af' : '#e2e8f0'); if (on && a.danger) ctx.fillStyle = '#fff';
    ctx.fillText(a.label, r[0] + 8, r[1] + 11.5);
    x += ws[k] + 6; return r;
  });
  // keterangan lengkap titik yang disorot
  const info = sp.hover >= 0 ? describeVertex(sp.stack[sp.hover]).long + ` • Z ${(+sp.stack[sp.hover].p[2] || 0).toFixed(3)}${sp.stack[sp.hover].p[3] ? ' • ' + sp.stack[sp.hover].p[3] : ''} — klik untuk HAPUS titik ini`
    : sp.chipHover >= 0 ? sp.acts[sp.chipHover].title : `${sp.stack.length} titik bertumpuk — arahkan kursor ke nomor untuk melihat objeknya, klik untuk menghapus`;
  const iw = ctx.measureText(info).width + 14; const ix = Math.max(6, Math.min(V.W - iw - 6, c[0] - iw / 2)); const iy = y + 28 > V.H - 22 ? c[1] - 140 : y + 28;
  ctx.fillStyle = 'rgba(15,23,42,.94)'; ctx.fillRect(ix, iy, iw, 20); ctx.fillStyle = '#e2e8f0'; ctx.fillText(info, ix + 7, iy + 10.5);
}
// pratinjau bentuk (persegi, lingkaran, busur, poligon, elips) + info ukuran di dekat kursor (ala dynamic input AutoCAD)
function drawShapePreview(ctx, v, accent) {
  const pv = SH.shapePreview(); if (!pv) return;
  ctx.strokeStyle = accent; ctx.fillStyle = accent;
  for (const p of pv.fixed) { const q = v.project(p); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, Math.PI * 2); ctx.fill(); }
  if (pv.fixed.length && pv.cursor) { const a = v.project(pv.fixed[pv.fixed.length - 1]), b = v.project(pv.cursor); ctx.globalAlpha = 0.45; ctx.setLineDash([2, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
  const g = pv.geom; if (!g) return;
  const P = g.pts.map(p => v.project(p));
  ctx.lineWidth = 1.6; ctx.setLineDash([7, 4]);
  ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (g.closed) ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  ctx.globalAlpha = 0.08; if (g.closed) ctx.fill(); ctx.globalAlpha = 1;
  if (cursorS && g.info) {
    ctx.font = '11px Segoe UI, sans-serif'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(g.info).width + 12; const x = Math.min(V.W - w - 4, cursorS[0] + 16), y = Math.max(12, cursorS[1] + 26);
    ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.fillRect(x, y - 10, w, 20); ctx.strokeStyle = accent; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y - 9.5, w - 1, 19);
    ctx.fillStyle = '#e2e8f0'; ctx.fillText(g.info, x + 6, y + 0.5);
  }
}
export { SH };
// sorotan sambungan saat kursor di atas vertex (alat hapus/pindah/duplikat vertex, break, join)
let hoverV = null;
export const getHover = () => hoverV && { n: hoverV.n, sn: hoverV.item.sn, idx: hoverV.idx };
const HOVER_TOOLS = new Set(['vdel', 'vmove', 'vdup', 'brk', 'join', 'vins']);
export function findSegment(sx, sy, r = 8, exclude, filter) {
  let best = null, bd = r;
  visibleItems((ly, it) => {
    if (it === exclude || (exclude instanceof Set && exclude.has(it)) || it.type !== 'line' || (filter && !filter(it))) return;
    const P = proj(it), n = P.length;
    const skip = exclude && exclude.item === it ? exclude.idx : -1;   // segmen yang menempel ke vertex yang diseret
    for (let i = 0; i < n - 1 + (it.closed ? 1 : 0); i++) {
      if (skip >= 0 && (i === skip || (i + 1) % n === skip)) continue;
      const a = P[i], b = P[(i + 1) % n];
      const q = distPointSeg(sx, sy, a, b);
      if (q.d < bd) {
        bd = q.d;
        const A = it.pts[i], B = it.pts[(i + 1) % n], t = q.t;
        best = { layer: ly, item: it, seg: i, t, p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), (+A[2] || 0) + t * ((+B[2] || 0) - (+A[2] || 0)), ''] };
      }
    }
  });
  return best;
}
// ujung garis terbuka atau titik mandiri terdekat (untuk join)
// semua ujung garis terbuka / titik mandiri dalam radius, terdekat dulu
export function findJoinEnds(sx, sy, first, r = 12) {
  const out = [];
  visibleItems((ly, it) => {
    const P = proj(it);
    if (it.type === 'points') { P.forEach((q, i) => { const d = Math.hypot(q[0] - sx, q[1] - sy); if (d < r) out.push({ layer: ly, item: it, idx: i, d }); }); return; }
    if (it.closed || P.length < 2) return;
    [[0, 'start'], [P.length - 1, 'end']].forEach(([i, end]) => {
      if (first && first.item === it && first.end === end) return;   // ujung yang sama tidak bisa dipilih lagi
      const d = Math.hypot(P[i][0] - sx, P[i][1] - sy); if (d < r) out.push({ layer: ly, item: it, end, d });
    });
  });
  return out.sort((a, b) => a.d - b.d);
}
export function findJoinEnd(sx, sy, first, r = 12) { return findJoinEnds(sx, sy, first, r)[0] || null; }
const endName = (c) => c.item.type === 'points' ? `titik mandiri #${c.idx + 1}` : c.end === 'start' ? 'ujung awal' : 'ujung akhir';
// pilih kandidat join: string yang cocok diutamakan; bila masih bertumpuk dan beda string, tanya
async function pickJoinCandidate(sx, sy, first) {
  let c = findJoinEnds(sx, sy, first);
  if (!c.length) return null;
  const near = c.filter(x => x.d <= c[0].d + 4);   // bertumpuk di posisi yang hampir sama
  let pool = near;
  if (first) {
    if (S.settings.joinMode !== 'any') { const same = c.filter(x => x.item.sn === first.item.sn); if (same.length) pool = same.filter(x => x.d <= same[0].d + 4); else return { reject: c[0] }; }
    else { const same = near.filter(x => x.item.sn === first.item.sn); if (same.length) pool = same; }
  } else {
    const sel = near.filter(x => isSel(x.item.id)); if (sel.length) pool = sel;
  }
  const uniq = []; for (const x of pool) if (!uniq.some(u => u.item === x.item && u.end === x.end && u.idx === x.idx)) uniq.push(x);
  if (uniq.length === 1 || new Set(uniq.map(x => x.item.id)).size === 1) return uniq[0];
  // pemilih kipas bernomor ala DV (sama dengan pilihan objek bertumpuk lainnya)
  const list = uniq.map(x => { const i = x.idx !== undefined ? x.idx : x.end === 'start' ? 0 : x.item.pts.length - 1; const p = x.item.pts[i];
    return { ...x, idx: i, p, src: x, short: `Str ${x.item.sn} • ${endName(x)}`, main: `${x.layer.name} • string ${x.item.sn} • ${endName(x)} • ${x.item.pts.length} titik`, sub: `${p[3] ? p[3] + ' • ' : ''}X ${fmt(p[0], 3)} Y ${fmt(p[1], 3)} Z ${fmt(p[2], 3)}` }; });
  const ch = await chooseCandidate(list, sx, sy, 'Ujung bertumpuk — pilih yang digabung');
  return ch ? ch.src : null;
}
export function findAnyItem(sx, sy, r = 8, filter) {
  const s = findSegment(sx, sy, r, null, filter); if (s) return s;
  let best = null, bd = r;
  visibleItems((ly, it) => {
    if (filter && !filter(it)) return;
    if (it.type !== 'points' && it.pts.length > 1) return;
    proj(it).forEach((P, i) => { const d = Math.hypot(P[0] - sx, P[1] - sy); if (d < bd) { bd = d; best = { layer: ly, item: it, idx: i }; } });
  });
  return best;
}
// snap: titik > garis > permukaan > bidang digitize
// snap ke titik yang sedang didigitasi (belum jadi objek): mis. kembali ke titik awal / titik sebelumnya
const TEMP_SNAP_TOOLS = new Set(['line', 'poly', 'clip', 'measure', 'section']);
function tempSnap(sx, sy, tol) {
  if (!tmp.length || !TEMP_SNAP_TOOLS.has(S.tool)) return null;
  let best = -1, bd = tol;
  for (let i = 0; i < tmp.length - 1; i++) {   // titik terakhir = awal garis karet, tidak perlu di-snap
    const q = V.project(tmp[i]); if (!q) continue;
    const d = Math.hypot(q[0] - sx, q[1] - sy); if (d < bd) { bd = d; best = i; }
  }
  return best < 0 ? null : { kind: 'point', p: tmp[best].slice(0, 3), temp: best, d: bd };
}
export function snapAt(sx, sy, exclude) {
  const sn = S.settings.snap;
  if (sn.point) {
    const t = tempSnap(sx, sy, 10);
    const v = findVertex(sx, sy, 10, exclude);
    if (t && v) { const q = V.project(v.p); if (q && Math.hypot(q[0] - sx, q[1] - sy) < t.d) return { kind: 'point', p: v.p.slice(0, 3), ref: v }; return t; }
    if (t) return t;
    if (v) return { kind: 'point', p: v.p.slice(0, 3), ref: v };
  }
  if (sn.int) { const x = intersectAt(sx, sy, 10, exclude); if (x) return x; }
  if (sn.line) { const s = findSegment(sx, sy, 7, exclude); if (s) return { kind: 'line', p: s.p.slice(0, 3), ref: s }; }
  if (sn.surface || S.settings.zMode === 'dtm') { const w = V.surfaceAt(sx, sy); if (w) return { kind: 'surface', p: w }; }
  return { kind: 'plane', p: V.planePoint(sx, sy, S.settings.defaultZ) };
}

// ---------------- snap perpotongan (intersection) ----------------
// Titik potong dua segmen garis di dekat kursor (seperti osnap Intersection AutoCAD). Dihitung pada proyeksi layar,
// sehingga di plan = perpotongan XY sebenarnya, di tampilan 3D = perpotongan semu (apparent). Proyeksi ortografik
// bersifat affine, jadi parameter t pada segmen sama dengan di dunia → koordinat XY presisi penuh (bukan piksel).
// Z = elevasi garis yang paling dekat ke kursor pada titik itu (ref.z2 = Z garis kedua).
export function intersectAt(sx, sy, r = 10, exclude) {
  const segs = [];
  visibleItems((ly, it) => {
    if (it.type !== 'line' || it.pts.length < 2) return;
    if (it === exclude || (exclude instanceof Set && exclude.has(it))) return;
    const skip = exclude && exclude.item === it ? exclude.idx : -1;
    const P = proj(it), n = P.length, m = n - 1 + (it.closed ? 1 : 0);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n;
      if (skip >= 0 && (i === skip || j === skip)) continue;
      const a = P[i], b = P[j]; if (!a || !b) continue;
      const q = distPointSeg(sx, sy, a, b);
      if (q.d <= r) segs.push({ ly, it, i, j, a, b, d: q.d, m });
    }
  });
  if (segs.length < 2) return null;
  segs.sort((p, q) => p.d - q.d);
  const L = segs.slice(0, 60);
  let best = null;
  for (let x = 0; x < L.length; x++) for (let y = x + 1; y < L.length; y++) {
    const A = L[x], B = L[y];
    if (A.it === B.it) { const d = Math.abs(A.i - B.i); if (d <= 1 || (A.it.closed && d === A.m - 1)) continue; }   // segmen bersebelahan bertemu di vertex
    const h = TR.screenX(A.a, A.b, B.a, B.b); if (!h) continue;
    const px = A.a[0] + h.t * (A.b[0] - A.a[0]), py = A.a[1] + h.t * (A.b[1] - A.a[1]);
    const dd = Math.hypot(px - sx, py - sy); if (dd > r || (best && dd >= best.dd)) continue;
    best = { A, B, t: h.t, u: h.u, dd };
  }
  if (!best) return null;
  const { A, B, t, u } = best;
  const pa = A.it.pts[A.i], pb = A.it.pts[A.j], qa = B.it.pts[B.i], qb = B.it.pts[B.j];
  const za = (+pa[2] || 0) + t * ((+pb[2] || 0) - (+pa[2] || 0)), zb = (+qa[2] || 0) + u * ((+qb[2] || 0) - (+qa[2] || 0));
  const p = [pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1]), za];
  return { kind: 'int', p, ref: { layer: A.ly, item: A.it, seg: A.i, t, other: { layer: B.ly, item: B.it, seg: B.i, t: u }, z2: zb } };
}

// ---------------- trim & extend (ala AutoCAD) ----------------
let fence = null;        // garis pagar: { x0, y0, x1, y1, pending, mode }
let trimHover = null;    // pratinjau: { key, mode, hit, plan }
let trimEdgeCache = null; const trimHits = new Map();
function trimReset() { trimEdgeCache = null; trimHits.clear(); trimHover = null; }
on('selection', () => { if (S.settings.trimEdges === 'sel') trimReset(); });
export const trimOpt = () => ({ z: S.settings.trimZ || 'follow', edges: S.settings.trimEdges === 'sel' ? 'sel' : 'all' });
const isTrimTool = (t) => t === 'trim' || t === 'extend';
function trimEdges() {
  if (trimEdgeCache) return trimEdgeCache;
  const items = [];
  if (trimOpt().edges === 'sel') for (const f of selItems()) items.push(f.item);
  else visibleItems((ly, it) => items.push(it));
  return (trimEdgeCache = TR.edgesOf(items));
}
const trimModeOf = (e) => { const base = S.tool === 'extend' ? 'extend' : 'trim'; return e && e.shiftKey ? (base === 'trim' ? 'extend' : 'trim') : base; };
function trimPlan(mode, item, s) {
  const E = trimEdges(), z = trimOpt().z;
  if (mode === 'trim') {
    let H = trimHits.get(item.id); if (!H) { H = TR.hitsOn(item, E); trimHits.set(item.id, H); }
    return TR.planTrim(item, s, E, z, H);
  }
  if (item.closed) return null;
  return TR.planExtend(item, TR.nearEnd(item, s), E, z);
}
// terapkan rencana trim: potongan pertama menggantikan objek, potongan lain jadi objek baru (nomor string, style & atribut ikut)
function applyTrim(layer, item, plan) {
  const [first, ...rest] = plan.pieces;
  if (!first) { layer.items = layer.items.filter(i => i !== item); return []; }
  item.pts = first; item.closed = false;
  const out = [item]; let at = layer.items.indexOf(item);
  for (const pts of rest) {
    const nb = { id: newId(), type: 'line', sn: item.sn, closed: false, pts };
    if (item.style) nb.style = { ...item.style };
    if (item.attr) nb.attr = { ...item.attr };
    layer.items.splice(++at, 0, nb); out.push(nb);
  }
  return out;
}
function doTrimOp(mode, layer, item, plan) {
  if (mode === 'trim') return applyTrim(layer, item, plan);
  TR.applyExtend(item, plan); return [item];
}
const trimFail = (mode, item) => mode === 'trim' ? 'Tidak ada garis batas yang memotong bagian ini' + (trimOpt().edges === 'sel' ? ' (batas = objek terpilih)' : '') + (item.closed ? ' — polygon perlu ≥ 2 titik potong' : '')
  : item.closed ? 'String tertutup tidak bisa diperpanjang' : 'Tidak ada garis batas di arah perpanjangan ujung ini' + (trimOpt().edges === 'sel' ? ' (batas = objek terpilih)' : '');
async function trimClick(sx, sy, mode) {
  const hit = await pickSeg(sx, sy, 9);
  if (!hit) { toast(mode === 'trim' ? 'Klik tepat pada bagian garis yang akan dibuang' : 'Klik garis dekat ujung yang akan diperpanjang', 'warn'); return; }
  if (lockedHit(hit)) return;
  const plan = trimPlan(mode, hit.item, hit.seg + hit.t);
  if (!plan) { toast(trimFail(mode, hit.item), 'warn'); return; }
  checkpoint();
  doTrimOp(mode, hit.layer, hit.item, plan);
  trimReset(); emit('changed');
  const zt = { follow: 'Z ikut kemiringan garis', keep: 'Z tetap', edge: 'Z dari garis batas' }[trimOpt().z];
  if (mode === 'trim') toast(`Trim string ${hit.item.sn}: ${fmt(polyLength(plan.removed, false, false), 3)} m dibuang • ${zt}`, 'ok');
  else toast(`Extend string ${hit.item.sn}: +${fmt(plan.dist, 3)} m sampai batas • Z ${fmt(plan.p[2], 3)} (${zt})`, 'ok');
}
// garis pagar (fence): semua garis yang dilintasi ikut di-trim / extend di titik lintasnya
function fenceOp(f) {
  const hits = [];
  visibleItems((ly, it) => {
    if (it.type !== 'line' || it.pts.length < 2 || ly.locked) return;
    const P = proj(it), n = P.length, m = n - 1 + (it.closed ? 1 : 0);
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[(i + 1) % n]; if (!a || !b) continue;
      const h = TR.screenX(a, b, [f.x0, f.y0], [f.x1, f.y1]); if (!h) continue;
      const A = it.pts[i], B = it.pts[(i + 1) % n];
      hits.push({ layer: ly, w: [A[0] + h.t * (B[0] - A[0]), A[1] + h.t * (B[1] - A[1])] });
    }
  });
  if (!hits.length) { toast('Garis pagar tidak melintasi garis apa pun', 'warn'); return; }
  let ok = 0, fail = 0;
  for (const h of hits) {
    // cari lagi objek & posisi di titik lintas (objek bisa sudah terpotong oleh langkah sebelumnya)
    let loc = null, bd = Infinity;
    for (const it of h.layer.items) {
      if (it.type !== 'line' || it.hidden || it.pts.length < 2) continue;
      const n = it.pts.length, m = n - 1 + (it.closed ? 1 : 0);
      for (let i = 0; i < m; i++) { const q = distPointSeg(h.w[0], h.w[1], it.pts[i], it.pts[(i + 1) % n]); if (q.d < bd) { bd = q.d; loc = { item: it, s: i + q.t }; } }
    }
    if (!loc || bd > 1e-6) continue;   // bagian ini sudah terbuang
    const plan = trimPlan(f.mode, loc.item, loc.s);
    if (!plan) { fail++; continue; }
    if (!ok) checkpoint();   // satu langkah undo untuk seluruh pagar, dibuat sebelum perubahan pertama
    doTrimOp(f.mode, h.layer, loc.item, plan); trimReset(); ok++;
  }
  if (!ok) { toast(`Tidak ada garis yang bisa di-${f.mode === 'trim' ? 'trim' : 'extend'} (tidak ada batas)`, 'warn'); return; }
  emit('changed');
  toast(`${f.mode === 'trim' ? 'Trim' : 'Extend'}: ${ok} bagian${fail ? ` • ${fail} dilewati (tidak ada batas)` : ''}`, 'ok');
}
function trimHoverAt(sx, sy, e) {
  const hit = segCandidates(sx, sy, 9)[0] || null;
  const mode = trimModeOf(e);
  if (!hit) { if (trimHover) { trimHover = null; V.render(); } return; }
  const plan = hit.layer.locked ? null : trimPlan(mode, hit.item, hit.seg + hit.t);
  const key = mode + ':' + hit.item.id + ':' + (plan ? JSON.stringify(plan.removed ? [plan.prev?.s, plan.next?.s] : plan.p) : 'x');
  if (trimHover && trimHover.key === key) return;
  trimHover = { key, mode, hit, plan }; V.render();
}
function drawTrim(ctx, v) {
  if (fence) {
    ctx.save(); ctx.strokeStyle = fence.mode === 'trim' ? '#f43f5e' : '#22c55e'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(fence.x0, fence.y0); ctx.lineTo(fence.x1, fence.y1); ctx.stroke(); ctx.restore();
  }
  const h = trimHover; if (!h || fence || !cursorS) return;
  ctx.save(); ctx.lineCap = 'round';
  if (!h.plan) { ctx.globalAlpha = 0.5; drawItemPath(ctx, v, h.hit.item, '#94a3b8'); ctx.restore(); return; }
  if (h.mode === 'trim') {
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 4; ctx.globalAlpha = 0.85; ctx.setLineDash([7, 5]);
    ctx.beginPath(); h.plan.removed.forEach((p, i) => { const q = v.project(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.fillStyle = '#facc15';
    for (const k of [0, h.plan.removed.length - 1]) { const q = v.project(h.plan.removed[k]); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, Math.PI * 2); ctx.fill(); }
  } else {
    const a = v.project(h.plan.from), b = v.project(h.plan.p);
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(b[0], b[1], 4, 0, Math.PI * 2); ctx.fill();
    const t = `+${fmt(h.plan.dist, 3)} m • Z ${fmt(h.plan.p[2], 3)}`; ctx.font = 'bold 11px Segoe UI, sans-serif'; const w = ctx.measureText(t).width + 10;
    ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.fillRect(b[0] + 9, b[1] - 22, w, 17); ctx.fillStyle = '#22c55e'; ctx.textBaseline = 'middle'; ctx.fillText(t, b[0] + 14, b[1] - 13.5);
  }
  ctx.restore();
}

// ---------------- titik tengah (MID) ----------------
// Snap khusus: vertex / titik selalu diutamakan (walau Osnap titik dimatikan), lalu titik terdekat pada garis
// bila snap garis aktif. Klik di ruang kosong tidak diterima: A dan B harus berasal dari objek yang ada.
export function midSnapAt(sx, sy) {
  const v = findVertex(sx, sy, 12);
  if (v) return { kind: 'point', p: v.p.slice(0, 3), ref: v };
  if (S.settings.snap.int) { const x = intersectAt(sx, sy, 10); if (x) return x; }
  if (S.settings.snap.line) { const g = findSegment(sx, sy, 8); if (g) return { kind: 'line', p: g.p.slice(0, 3), ref: g }; }
  return null;
}
// vertex bertumpuk dengan elevasi berbeda → pengguna memilih yang benar (posisi X/Y sama, Z bisa beda)
async function midResolve(s) {
  if (!s || s.kind !== 'point') return s;
  const st = verticesAt(s.ref, 4, 0.0005);
  const zs = [...new Set(st.map(x => (+x.p[2] || 0).toFixed(4)))];
  if (st.length < 2 || zs.length < 2) return s;
  const sp = V.project(s.p); const sx = sp ? sp[0] : V.W / 2, sy = sp ? sp[1] : V.H / 2;
  const list = st.map(x => ({ ...x, short: `Str ${x.item.sn} • Z ${fmt(+x.p[2] || 0, 3)}`, sub: `vertex ${x.idx + 1}/${x.item.pts.length}${x.p[3] ? ' • ' + x.p[3] : ''} • Z ${fmt(+x.p[2] || 0, 3)}` }));
  const x = await chooseCandidate(list, sx, sy, 'Vertex bertumpuk beda elevasi — pilih titik');
  if (!x) return null;
  return { kind: 'point', p: x.p.slice(0, 3), ref: x };
}
// deskripsi titik baru yang dibuat dari objek yang ada: ikut titik dasarnya, kecuali deskripsi di toolbar diisi
export const inheritDesc = (baseDesc) => (S.settings.digDesc || '').trim() || baseDesc || '';
export const midOf = (a, b) => [(+a[0] + +b[0]) / 2, (+a[1] + +b[1]) / 2, ((+a[2] || 0) + (+b[2] || 0)) / 2];
let midBusy = false;
export async function midPick(s) {
  if (midBusy) return false;
  midBusy = true;
  try {
    s = await midResolve(s);
    if (!s || S.tool !== 'mid') return false;
    if (!midA) { midA = s; emit('mid'); V.render(); toast(`Titik A: X ${fmt(s.p[0], 3)}  Y ${fmt(s.p[1], 3)}  Z ${fmt(s.p[2], 3)} — pilih titik kedua (B)`, 'info'); return true; }
    const A = midA.p, B = s.p;
    if (Math.abs(A[0] - B[0]) < 1e-9 && Math.abs(A[1] - B[1]) < 1e-9 && Math.abs((+A[2] || 0) - (+B[2] || 0)) < 1e-9) { toast('Titik B sama dengan titik A — pilih titik lain', 'warn'); return false; }
    const ly = activeLayer();
    if (ly.locked) { toast(`Layer aktif "${ly.name}" terkunci — buka kunci atau pilih layer lain`, 'warn'); return false; }
    if (!ly.visible) { toast(`Layer aktif "${ly.name}" disembunyikan — tampilkan dulu agar titik baru terlihat`, 'warn'); }
    const m = midOf(A, B);
    checkpoint();
    const want = S.settings.digSn > 0 ? Math.round(S.settings.digSn) : null;
    const sn = want || ly.items.find(i => i.type === 'points')?.sn || nextSn(ly);
    const it = addItem(ly, { type: 'points', sn, closed: false, pts: [[m[0], m[1], m[2], inheritDesc(midA.ref?.p?.[3] || s.ref?.p?.[3])]] });
    midA = null;
    setSel([{ layer: ly, item: it }]);
    emit('changed'); emit('selection'); emit('mid');
    toast(`Titik tengah dibuat di layer "${ly.name}" string ${sn}: X ${fmt(m[0], 3)}  Y ${fmt(m[1], 3)}  Z ${fmt(m[2], 3)} — pilih titik A berikutnya`, 'ok');
    return it;
  } finally { midBusy = false; }
}
export function midBack() { if (!midA) return false; midA = null; emit('mid'); V.render(); return true; }

// ---------------- pemilih objek / vertex bertumpuk (dipakai bersama semua alat) ----------------
// Bila beberapa objek berbeda berada dalam toleransi klik dengan jarak hampir sama, jangan langsung ambil yang
// pertama: tampilkan daftar kandidat (layer, string, jenis, vertex, deskripsi, koordinat) — arahkan = sorot di peta,
// klik = pilih, Esc / klik di luar = batal.
let cand = null;   // { list, hover, resolve, el }
export const getCandPick = () => cand;
function segCandidates(sx, sy, r = 8, filter) {
  const out = [];
  visibleItems((ly, it) => {
    if (it.type !== 'line' || (filter && !filter(it))) return;
    const P = proj(it), n = P.length; let best = null;
    for (let i = 0; i < n - 1 + (it.closed ? 1 : 0); i++) {
      const q = distPointSeg(sx, sy, P[i], P[(i + 1) % n]);
      if (q.d <= r && (!best || q.d < best.d)) { const A = it.pts[i], B = it.pts[(i + 1) % n], t = q.t; best = { d: q.d, layer: ly, item: it, seg: i, t, p: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), (+A[2] || 0) + t * ((+B[2] || 0) - (+A[2] || 0)), ''] }; }
    }
    if (best) out.push(best);
  });
  return out.sort((a, b) => a.d - b.d);
}
function vtxCandidates(sx, sy, r = 10, filter) {
  const out = [];
  visibleItems((ly, it) => {
    if (filter && !filter(it)) return;
    const P = proj(it); let best = null;
    for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - sx, P[i][1] - sy); if (d <= r && (!best || d < best.d)) best = { d, layer: ly, item: it, idx: i, p: it.pts[i] }; }
    if (best) out.push(best);
  });
  return out.sort((a, b) => a.d - b.d);
}
const ambiguous = (list, tol = 2.5) => list.length > 1 && list[1].d - list[0].d <= tol;
function candLabel(c) {
  const it = c.item, kind = it.type === 'points' ? 'titik mandiri' : it.closed ? 'polygon' : 'garis';
  const vi = c.idx !== undefined ? c.idx : c.seg;
  const p = c.idx !== undefined ? c.p : it.pts[c.seg];
  const desc = (c.idx !== undefined ? c.p[3] : it.pts.find(q => q[3])?.[3]) || '';
  if (c.main && c.sub) return { main: c.main, sub: c.sub };
  return { main: c.main || `${c.layer.name} • string ${it.sn} • ${kind}${c.layer.locked ? ' 🔒' : ''}`, sub: c.sub || `${c.idx !== undefined ? 'vertex' : 'segmen'} ${vi + 1}/${it.pts.length}${desc ? ' • ' + desc : ''} • X ${fmt(p[0], 3)} Y ${fmt(p[1], 3)} Z ${fmt(p[2], 3)}` };
}
// tampilan ala hapus titik (DV): nomor-nomor dikipas di sekitar lokasi klik, arahkan = sorot objek, klik nomor = pilih
export function chooseCandidate(list, sx, sy, title = 'Objek bertumpuk — pilih') {
  return new Promise(resolve => {
    if (cand) cand.resolve(null);
    list = list.slice(0, 12);
    const done = (v) => { if (!cand || cand.resolve !== resolve) return; cand = null; document.removeEventListener('keydown', onKey, true); V.ov.style.cursor = ''; V.render(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      else if (/^[1-9]$/.test(e.key) && list[+e.key - 1]) { e.preventDefault(); e.stopPropagation(); done(list[+e.key - 1]); }
    };
    cand = { list, c: [sx, sy], hover: -1, title, resolve, done, pos: [] };
    layoutCand();
    document.addEventListener('keydown', onKey, true);
    V.render();
  });
}
function layoutCand() {
  const n = cand.list.length, c = cand.c;
  const span = n === 1 ? 0 : Math.min(170, 46 * (n - 1)) * Math.PI / 180, step = n > 1 ? span / (n - 1) : 0;
  const R = n > 1 ? Math.max(48, 17 / Math.sin(step / 2)) : 48;
  const up = c[1] > 110;   // kipas di atas lokasi bila ada ruang, selain itu di bawah
  cand.pos = cand.list.map((_, k) => { const a = (up ? -Math.PI / 2 : Math.PI / 2) - span / 2 + k * step; return [Math.max(16, Math.min(V.W - 16, c[0] + R * Math.cos(a))), Math.max(16, Math.min(V.H - 16, c[1] + R * Math.sin(a)))]; });
}
function candHit(sx, sy) { if (!cand) return -1; for (let k = 0; k < cand.pos.length; k++) if (Math.hypot(cand.pos[k][0] - sx, cand.pos[k][1] - sy) <= 15) return k; return -1; }
function candShort(c) { if (c.short) return c.short; const it = c.item; return `Str ${it.sn} • ${it.type === 'points' ? 'titik' : it.closed ? 'polygon' : 'garis'}${c.layer.locked ? ' 🔒' : ''}`; }
function drawCand(ctx, v) {
  const cp = cand; const c = cp.c, n = cp.list.length;
  if (cp.hover >= 0) { const h = cp.list[cp.hover]; drawItemPath(ctx, v, h.item, '#facc15'); }
  ctx.textBaseline = 'middle';
  cp.list.forEach((x, k) => {
    const [px, py] = cp.pos[k]; const on = cp.hover === k; let col = '#94a3b8'; try { col = effStyle(x.layer, x.item).color; } catch { }
    ctx.strokeStyle = on ? '#facc15' : 'rgba(148,163,184,.8)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(px, py); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.beginPath(); ctx.arc(px, py, on ? 15 : 13, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = on ? 3 : 2; ctx.strokeStyle = on ? '#facc15' : col; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.fillText(String(k + 1), px, py + 0.5);
    if (n <= 4 || on) {
      ctx.font = '11px Segoe UI, sans-serif'; const lab = candShort(x); const tw = ctx.measureText(lab).width;
      const right = px >= c[0], lx = Math.abs(px - c[0]) < 25 ? px - tw / 2 : right ? px + 19 : px - 19 - tw, ly = Math.abs(px - c[0]) < 25 ? py + (py < c[1] ? -25 : 25) : py;
      ctx.fillStyle = 'rgba(15,23,42,.85)'; ctx.fillRect(lx - 3, ly - 8, tw + 6, 16); ctx.fillStyle = on ? '#facc15' : '#e2e8f0'; ctx.textAlign = 'left'; ctx.fillText(lab, lx, ly);
    }
  });
  ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(c[0], c[1], 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'left';
  let info = `${cp.title} (${n}) — arahkan ke nomor untuk melihat objeknya, klik nomor untuk memilih • Esc / klik di luar = batal`;
  if (cp.hover >= 0) { const l = candLabel(cp.list[cp.hover]); info = `${cp.hover + 1}. ${l.main} • ${l.sub}`; }
  const iw = ctx.measureText(info).width + 14; const ix = Math.max(6, Math.min(V.W - iw - 6, c[0] - iw / 2));
  const iy = c[1] > 110 ? Math.min(V.H - 24, c[1] + 22) : Math.max(4, c[1] - 44);
  ctx.fillStyle = 'rgba(15,23,42,.94)'; ctx.fillRect(ix, iy, iw, 20); ctx.fillStyle = '#e2e8f0'; ctx.fillText(info, ix + 7, iy + 10.5);
}
export function cancelCandidate() { if (!cand) return false; cand.done(null); return true; }
// segmen / vertex dengan pemilih bila ambigu
async function pickSeg(sx, sy, r = 8, filter) { const l = segCandidates(sx, sy, r, filter); if (!l.length) return null; return ambiguous(l) ? chooseCandidate(l, sx, sy, 'Garis bertumpuk — pilih') : l[0]; }
async function pickVtx(sx, sy, r = 10, filter) {
  const l = vtxCandidates(sx, sy, r, filter); if (!l.length) return null;
  // vertex pada posisi sama (beda objek) juga ambigu
  return ambiguous(l, 1.5) ? chooseCandidate(l, sx, sy, 'Vertex bertumpuk — pilih') : l[0];
}
async function pickAny(sx, sy, r = 8, filter) {
  const segs = segCandidates(sx, sy, r, filter);
  const pts = vtxCandidates(sx, sy, r, it => it.type === 'points' || it.pts.length === 1).filter(c => !filter || filter(c.item));
  const all = [...segs, ...pts].sort((a, b) => a.d - b.d);
  if (!all.length) return null;
  return ambiguous(all) ? chooseCandidate(all, sx, sy) : all[0];
}

function brkExplode(hit, mode) {
  if (!hit) { toast('Klik pada garis', 'warn'); return; }
  if (lockedHit(hit)) return;
  checkpoint();
  if (mode === 'segment') { const r = E.explodeToPoints(hit.layer, hit.item); setSel([]); emit('changed'); toast(`Segmen string ${hit.item.sn} dipecah menjadi ${r.n} titik mandiri`, 'ok'); }
  else { const r = E.explodeString(hit.layer, hit.item.sn); setSel([]); emit('changed'); toast(`String ${hit.item.sn}: ${r.segs} segmen dipecah menjadi ${r.n} titik mandiri`, 'ok'); }
}
function brkEdge(s) {
  if (!s) { toast('Klik pada garis di antara 2 vertex', 'warn'); return; }
  if (lockedHit(s)) return;
  checkpoint();
  const r = E.breakEdge(s.layer, s.item, s.seg);
  setSel(r.lines.map(item => ({ layer: s.layer, item }))); emit('changed');
  toast(r.lines.length ? `Garis diputus di antara vertex ${s.seg + 1}–${s.seg + 2}${r.points ? `, ${r.points} titik menjadi titik mandiri` : ''}` : `Garis 2 vertex dipecah menjadi ${r.points} titik mandiri`, 'ok');
}
async function brkPoint(v, sx, sy) {
  if (v && v.item.type === 'line') {
    if (lockedHit(v)) return;
    if (!v.item.closed && (v.idx <= 0 || v.idx >= v.item.pts.length - 1)) { toast('Tidak bisa break di ujung string terbuka — pakai opsi "Antar 2 vertex" untuk memisahkan titik ujung', 'warn'); return; }
    checkpoint(); const r = E.breakAtVertex(v.layer, v.item, v.idx); if (!r) return;
    setSel(r.map(item => ({ layer: v.layer, item }))); emit('changed'); toast('String dipecah di vertex', 'ok'); return;
  }
  const s = await pickSeg(sx, sy, 8);
  if (!s) { toast('Klik pada vertex atau segmen garis', 'warn'); return; }
  if (lockedHit(s)) return;
  checkpoint(); const r = E.breakAtPoint(s.layer, s.item, s.seg, s.p);
  setSel(r.map(item => ({ layer: s.layer, item }))); emit('changed'); toast('String dipecah', 'ok');
}
// ---------------- pindah objek (seret garis / badan objek; Shift+seret vertex = pindah objek dengan vertex sebagai titik dasar) ----------------
function moveTargets(item, layer) {
  // objek yang dipindah: seluruh seleksi bila objek yang diseret termasuk seleksi, selain itu objek itu saja
  const sel = selItems();
  const list = sel.some(x => x.item === item) ? sel : [{ layer, item }];
  return list.filter(x => !x.layer.locked);
}
function startObjDrag(list, base, sx, sy, click = null) {
  if (!list.length) return false;
  odrag = { list, set: new Set(list.map(x => x.item)), base: [base[0], base[1], +base[2] || 0], sx0: sx, sy0: sy, d: [0, 0], moved: false, click };
  return true;
}
function moveObjs(sx, sy) {
  const o = odrag;
  if (!o.moved) { if (Math.abs(sx - o.sx0) + Math.abs(sy - o.sy0) < 4) return; o.moved = true; }
  const s = snapAt(sx, sy, o.set);
  const q = s.kind === 'point' || s.kind === 'line' || s.kind === 'int' ? s.p : V.planePoint(sx, sy, o.base[2]);
  o.d = [q[0] - o.base[0], q[1] - o.base[1]].map(v => Math.abs(v) < 1e-9 ? 0 : v);
  snapNow = s.kind === 'point' || s.kind === 'line' || s.kind === 'int' ? s : null;
  emit('cursor', { x: q[0], y: q[1], z: null, snap: snapNow ? snapNow.kind : null, dx: o.d[0], dy: o.d[1] });
  V.render();
}
function endObjDrag() {
  const o = odrag; odrag = null; snapNow = null;
  if (!o.moved) { if (o.click) clickSelect(o.click.x, o.click.y, o.click.add, o.click.sub); else V.render(); return; }
  const [dx, dy] = o.d;
  if (!dx && !dy) { V.render(); return; }
  checkpoint();
  for (const { item } of o.list) for (const p of item.pts) { p[0] += dx; p[1] += dy; }
  projCache.clear(); V.needsStrings = true;
  emit('changed');
  toast(`${o.list.length} objek dipindah ΔX ${fmt(dx, 3)}  ΔY ${fmt(dy, 3)} (Z tetap)`, 'ok');
}
function drawObjDrag(ctx, v) {
  const o = odrag; if (!o.moved) return;
  const b0 = v.project(o.base), b1 = v.project([o.base[0] + o.d[0], o.base[1] + o.d[1], o.base[2]]);
  const ox = b1[0] - b0[0], oy = b1[1] - b0[1];
  ctx.save(); ctx.lineWidth = 1.8; ctx.setLineDash([6, 3]);
  let n = 0;
  for (const { layer, item } of o.list) {
    if (++n > 3000) break;
    let col = layer.color; try { col = effStyle(layer, item).color; } catch { }
    ctx.strokeStyle = col; ctx.fillStyle = col;
    const P = proj(item);
    if (item.type === 'points' || P.length === 1) { for (const q of P) ctx.fillRect(q[0] + ox - 2.5, q[1] + oy - 2.5, 5, 5); continue; }
    ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0] + ox, q[1] + oy) : ctx.moveTo(q[0] + ox, q[1] + oy)); if (item.closed) ctx.closePath(); ctx.stroke();
  }
  ctx.setLineDash([3, 3]); ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke(); ctx.setLineDash([]);
  const t = `ΔX ${fmt(o.d[0], 3)}  ΔY ${fmt(o.d[1], 3)}  (${o.list.length} objek)`;
  ctx.font = '12px Consolas, monospace'; const w = ctx.measureText(t).width + 10;
  ctx.fillStyle = v.colors.overlay; ctx.fillRect(b1[0] + 12, b1[1] + 8, w, 18); ctx.fillStyle = v.colors.text; ctx.fillText(t, b1[0] + 17, b1[1] + 21);
  ctx.restore();
}
// objek terpilih yang ditekan: vertex (indeks) atau badan (segmen / titik)
function selPress(sx, sy, sel) {
  for (const x of sel) { const P = proj(x.item); for (let i = 0; i < P.length; i++) if (Math.abs(P[i][0] - sx) < 7 && Math.abs(P[i][1] - sy) < 7) return { kind: 'vertex', layer: x.layer, item: x.item, idx: i, p: x.item.pts[i] }; }
  const ids = new Set(sel.map(x => x.item));
  const sg = segCandidates(sx, sy, 6, it => ids.has(it))[0];
  if (sg) return { kind: 'body', layer: sg.layer, item: sg.item, p: sg.p };
  return null;
}

// ---------------- MV: pindah titik presisi ----------------
export const mvOpt = () => { const o = S.settings.mvOpts || (S.settings.mvOpts = {}); return { mode: o.mode || 'drag', z: o.z || 'snap', topo: o.topo !== false }; };
export function setMvOpt(k, v) { const o = S.settings.mvOpts || (S.settings.mvOpts = {}); o[k] = v; if (k === 'mode') mvPick = null; try { localStorage.setItem('mg-mv-opts', JSON.stringify(o)); } catch { } emit('tool', S.tool); V.render(); }
// vertex lain di posisi sama (ujung string yang bersambung, titik bertumpuk) — ikut dipindah bila opsi topologi aktif
function mvCoincident(layer, item, idx) {
  if (!mvOpt().topo) return [];
  const P = item.pts[idx], out = [];
  for (const ly of S.project.layers) { if (!ly.visible || ly.locked) continue; for (const it of ly.items) { if (it.hidden) continue; it.pts.forEach((q, i) => { if ((it !== item || i !== idx) && Math.abs(q[0] - P[0]) < 1e-6 && Math.abs(q[1] - P[1]) < 1e-6 && Math.abs((+q[2] || 0) - (+P[2] || 0)) < 1e-6) out.push({ layer: ly, item: it, idx: i }); }); } }
  return out;
}
// koordinat baru dengan aturan Z: snap = Z titik snap (bila ada), tetap = Z asal, dtm = Z permukaan DTM tampil
function mvSet(P, q, snapped, z0) {
  const zr = mvOpt().z;
  P[0] = q[0]; P[1] = q[1];
  if (zr === 'keep') P[2] = z0 ?? P[2];
  else if (zr === 'dtm') { let z = null; for (const d of S.project.dtms) { if (!d.visible || d.solid) continue; z = tinIndexOf(d).zAt(q[0], q[1]); if (z != null) break; } P[2] = z ?? (z0 ?? P[2]); }
  else if (snapped || q[2] !== undefined && zr === 'typed') P[2] = q[2];
}
export const getMvPick = () => mvPick;
// terapkan tujuan untuk vertex terpilih (klik tujuan / koordinat diketik / kolom X,Y,Z di panel)
export function mvApplyTo(q, useZ = true, exactZ = false) {
  if (!mvPick) return false;
  const { layer, item, idx } = mvPick; const P = item.pts[idx]; if (!P) { mvPick = null; return false; }
  if (layer.locked) { lockedHit({ layer }); return false; }
  const co = mvCoincident(layer, item, idx);
  checkpoint();
  const z0 = P[2];
  if (exactZ) { P[0] = q[0]; P[1] = q[1]; P[2] = q[2]; } else mvSet(P, q, useZ, z0);
  for (const c of co) { const Q = c.item.pts[c.idx]; Q[0] = P[0]; Q[1] = P[1]; Q[2] = P[2]; projCache.delete(c.item.id); }
  projCache.delete(item.id);
  mvPick = null; V.needsStrings = true; emit('changed'); emit('mvpick', null);
  toast(`Vertex dipindah ke ${(+P[0]).toFixed(3)}, ${(+P[1]).toFixed(3)}, Z ${(+P[2]).toFixed(3)}${co.length ? ` (+${co.length} vertex bersambung ikut)` : ''}`, 'ok');
  return true;
}
// layer terkunci: alat edit menolak dengan pesan jelas (penjaga pusat di state.js tetap jadi pengaman terakhir)
function lockedHit(h) {
  if (h && h.layer && h.layer.locked) { toast(`Layer "${h.layer.name}" terkunci — objek tidak bisa diubah (buka kunci di panel layer)`, 'warn'); return true; }
  return false;
}
// ---------------- event ----------------
function onDown(e, sx, sy) {
  if (cand) { const k = candHit(sx, sy); cand.done(k >= 0 ? cand.list[k] : null); return; }
  if (stackPick) { stackClick(sx, sy); return; }
  const t = S.tool;
  if (t === 'select') {
    const add = e.shiftKey || e.ctrlKey, sub = !!e.altKey;   // Shift/Ctrl = tambah/kurang, Alt = batalkan dari seleksi
    const shape = S.settings.selShape || 'rect';
    // objek terpilih: seret vertex = pindah vertex, seret garis / badan = pindah objek terpilih, Shift+seret vertex = pindah objek
    // dengan vertex itu sebagai titik dasar (snap). Klik tanpa seret tetap berfungsi sebagai klik pilih biasa.
    if (!sub && !lasso && !document.body.classList.contains('dlg-open')) {   // saat dialog terbuka objek tidak bisa diseret
      const sel = selItems().filter(x => !x.layer.locked);
      const h = sel.length ? selPress(sx, sy, sel) : null;
      if (h) {
        const click = { x: sx, y: sy, add, sub };
        if (h.kind === 'vertex' && !e.shiftKey) { drag = { kind: 'vertex', layer: h.layer, item: h.item, idx: h.idx, moved: false, x0: sx, y0: sy, click }; return; }
        startObjDrag(moveTargets(h.item, h.layer), h.p, sx, sy, click); return;
      }
    }
    if (shape === 'poly') {
      // polygon seleksi: tiap klik menambah titik; Enter / klik kanan / klik ganda = selesai, Backspace = mundur, Esc = batal
      // titik disimpan dalam koordinat dunia → tetap di tempatnya saat peta digeser / di-zoom
      if (!lasso) lasso = { mode: 'poly', w: [lassoW(sx, sy)], add, sub };
      else { const P = lassoPts(lasso), l = P[P.length - 1]; if (Math.hypot(l[0] - sx, l[1] - sy) > 2) lasso.w.push(lassoW(sx, sy)); }
      V.render(); return;
    }
    if (shape === 'lasso') { lasso = { mode: 'lasso', pts: [[sx, sy]], add, sub, down: true, pending: true }; return; }
    // klik = pilih objek, seret = kotak seleksi (di mana pun dimulai)
    box = { x0: sx, y0: sy, x1: sx, y1: sy, add, sub, pending: true };
    return;
  }
  if (t === 'vmove' && mvOpt().mode === 'click') {
    if (mvPick) {   // klik kedua = tujuan (snap berlaku)
      const s = snapAt(sx, sy, { item: mvPick.item, idx: mvPick.idx });
      const P = mvPick.item.pts[mvPick.idx];
      const q = s.kind === 'plane' ? V.planePoint(sx, sy, P[2]) : s.p;
      mvApplyTo(q, s.kind !== 'plane'); return;
    }
    const l = vtxCandidates(sx, sy, 10);
    if (!l.length) { toast('Klik tepat pada vertex yang akan dipindah', 'warn'); return; }
    const pickV = (v) => { if (!v || lockedHit(v)) return; mvPick = { layer: v.layer, item: v.item, idx: v.idx, p: v.item.pts[v.idx] }; emit('mvpick', mvPick); V.render(); toast(`Vertex ${v.idx + 1} string ${v.item.sn} dipilih — klik tujuan (snap), ketik koordinat x,y,z / @dx,dy,dz, atau isi X/Y/Z di panel kanan`, 'info'); };
    if (ambiguous(l, 1.5)) chooseCandidate(l, sx, sy, 'Vertex bertumpuk — pilih yang dipindah').then(pickV); else pickV(l[0]);
    return;
  }
  if (t === 'vmove') {
    if (hoverPin && Math.hypot(V.project(hoverPin.p)[0] - sx, V.project(hoverPin.p)[1] - sy) < 12 && hoverPin.item.pts[hoverPin.idx] === hoverPin.p) {
      const v = hoverPin; hoverPin = null; if (lockedHit(v)) return;
      drag = { kind: 'vertex', layer: v.layer, item: v.item, idx: v.idx, moved: false, x0: sx, y0: sy, mv: true, co: mvCoincident(v.layer, v.item, v.idx) }; return;
    }
    hoverPin = null;
    const l = vtxCandidates(sx, sy, 10);
    if (!l.length || e.shiftKey) {
      // tidak di vertex (atau Shift+vertex): seret garis = pindah objek (seluruh seleksi bila objek itu terpilih)
      const v0 = l[0];
      const g = v0 && e.shiftKey ? { layer: v0.layer, item: v0.item, p: v0.p } : segCandidates(sx, sy, 7)[0];
      if (!g) return;
      if (lockedHit(g)) return;
      startObjDrag(moveTargets(g.item, g.layer), g.p, sx, sy);
      return;
    }
    // vertex bertumpuk di posisi yang sama + topologi aktif: semuanya ikut pindah → tidak perlu memilih
    const allSame = l.length > 1 && l.every(c => Math.abs(c.p[0] - l[0].p[0]) < 1e-6 && Math.abs(c.p[1] - l[0].p[1]) < 1e-6 && Math.abs((+c.p[2] || 0) - (+l[0].p[2] || 0)) < 1e-6);
    if (ambiguous(l, 1.5) && !(allSame && mvOpt().topo)) { chooseCandidate(l, sx, sy, 'Vertex bertumpuk — pilih yang dipindah (lalu seret)').then(v => { if (!v || lockedHit(v)) return; hoverPin = v; toast(`Dipilih: string ${v.item.sn} vertex ${v.idx + 1} — seret dari titik itu untuk memindah`, 'info'); }); return; }
    const v = l[0];
    if (lockedHit(v)) return;
    drag = { kind: 'vertex', layer: v.layer, item: v.item, idx: v.idx, moved: false, x0: sx, y0: sy, mv: true, co: mvCoincident(v.layer, v.item, v.idx) };
    return;
  }
  if (isTrimTool(t)) { fence = { x0: sx, y0: sy, x1: sx, y1: sy, pending: true, mode: trimModeOf(e) }; return; }
  if (t === 'pan') { drag = { kind: 'pan', x: sx, y: sy }; return; }
  if (SH.isShapeTool(t)) { const s = snapAt(sx, sy); let p = s.p; if (s.kind === 'plane' && S.project.dtms.some(d => d.visible)) { const w = V.surfaceAt(sx, sy); if (w) p = [p[0], p[1], w[2]]; } SH.shapeClick(p); emitDig(); return; }
  if (t === 'ppoint' && ppick) { const s = snapAt(sx, sy); lastPickSnap = s; let p = s.p; if (s.kind === 'plane') { const w = V.surfaceAt(sx, sy); if (w) p = w; } const r = ppick; ppick = null; S.tool = r.prevTool || 'select'; emit('tool', S.tool); V.render(); r.resolve(p.slice(0, 3)); return; }
  if (t === 'tridel') { box = { x0: sx, y0: sy, x1: sx, y1: sy, pending: true, tri: true }; return; }
  if (t === 'triadd') { TE.clickAdd(sx, sy); return; }
  if (t === 'triflip') { TE.clickFlip(sx, sy); return; }
  if (t === 'pick' && pick && pick.objects) { box = { x0: sx, y0: sy, x1: sx, y1: sy, pending: true, pick: true }; return; }
  if (t === 'pick' && pick) {
    const hit = findAnyItem(sx, sy, 10, pick.filter);
    if (!hit) { toast('Klik tepat pada garis polygon tertutup', 'warn'); return; }
    const i = pick.list.findIndex(x => x.item === hit.item);
    if (i >= 0) pick.list.splice(i, 1); else pick.list.push({ layer: hit.layer, item: hit.item });
    emit('pick'); V.render(); return;
  }
  if (t === 'identify') { idInfo = identifyAt(sx, sy); emit('identify', idInfo); V.render(); return; }
  if (t === 'mid') { const s = midSnapAt(sx, sy); if (!s) { toast('Klik tepat pada vertex / titik' + (S.settings.snap.line ? ' atau garis' : '') + ' yang sudah ada', 'warn'); return; } midPick(s); return; }
  if (t === 'vins') {
    const ins = (s, dragIt) => {
      if (!s) { toast('Klik tepat pada segmen garis', 'warn'); return; }
      if (lockedHit(s)) return;
      checkpoint(); E.insertVertex(s.item, s.seg, [s.p[0], s.p[1], s.p[2], inheritDesc(s.item.pts[s.seg]?.[3])]); setSel([s]); emit('changed');
      // tahan & seret = titik baru langsung dipindah (satu langkah undo bersama penyisipan)
      if (dragIt) drag = { kind: 'vertex', layer: s.layer, item: s.item, idx: s.seg + 1, moved: false, x0: sx, y0: sy, dup: true };
    };
    const l = segCandidates(sx, sy, 8);
    if (!l.length) { toast('Klik tepat pada segmen garis', 'warn'); return; }
    if (ambiguous(l)) chooseCandidate(l, sx, sy, 'Garis bertumpuk — pilih').then(s => ins(s, false));
    else ins(l[0], true);
    return;
  }
  if (t === 'vdup') {
    const v0 = findVertex(sx, sy, 10);
    if (!v0) { toast('Klik tepat pada vertex / titik', 'warn'); return; }
    const mode = S.settings.dupMode === 'dup' ? 'dup' : 'extend';   // 'standalone' lama → sekarang lewat Gambar titik (PO) + snap
    const extendFrom = (v) => {
      if (lockedHit(v)) return;
      const it = v.item, n = it.pts.length;
      let kind = 'branch';
      if (it.type === 'points') kind = 'point';
      else if (!it.closed && v.idx === n - 1) kind = 'end';
      else if (!it.closed && v.idx === 0) kind = 'start';
      cont = { layer: v.layer, item: it, idx: v.idx, kind };
      S.tool = 'line'; tmp = [v.p.slice(0, 3)]; emit('tool', 'line'); emitDig(); V.render();
      toast({ end: 'Lanjutkan dari ujung akhir', start: 'Lanjutkan dari ujung awal', point: 'Titik mandiri → garis', branch: 'Cabang baru dari vertex ini (string sama)' }[kind] + ` string ${it.sn}: klik titik baru (snap / ketik @jarak<sudut), Enter / klik kanan = selesai, Backspace = mundur, Esc = batal`, 'info');
    };
    if (mode === 'extend') {
      // ujung beberapa string bertumpuk → pilih string yang dilanjutkan
      const st0 = S.settings.digChoose !== false ? verticesAt(v0, 4, 0.0005) : [];
      if (new Set(st0.map(x => x.item)).size >= 2) {
        const list = st0.slice(0, 12).map(x => { const d = describeVertex(x); return { ...x, short: `Str ${x.item.sn} • ${d.end ? (d.end === 'start' ? 'ujung awal' : 'ujung akhir') : x.item.type === 'points' ? 'titik' : 'vertex ' + (x.idx + 1)}`, main: d.long, sub: `X ${fmt(x.p[0], 3)} Y ${fmt(x.p[1], 3)} Z ${fmt(+x.p[2] || 0, 3)}` }; });
        chooseCandidate(list, sx, sy, 'Titik bertumpuk — pilih string yang dilanjutkan').then(x => { if (x) extendFrom(x); });
        return;
      }
      extendFrom(v0); return;
    }
    const v = v0;
    if (lockedHit(v)) return;
    checkpoint();
    let item = v.item, idx;
    const copy = v.p.slice(0, 3); copy[3] = inheritDesc(v.p[3]);
    if (v.item.type === 'points') { v.item.pts.splice(v.idx + 1, 0, copy); idx = v.idx + 1; }
    else { v.item.pts.splice(v.idx + 1, 0, copy); idx = v.idx + 1; }
    // langsung bisa diseret: salinan ikut kursor
    drag = { kind: 'vertex', layer: v.layer, item, idx, moved: false, x0: sx, y0: sy, dup: true };
    emit('changed');
    toast(`Titik digandakan: 2 titik di posisi sama pada string ${item.sn} — seret untuk memindah salinannya, atau ubah Z-nya (tepi tegak)`, 'ok');
    return;
  }
  if (t === 'vdel') {
    const v = findVertex(sx, sy, 10);
    if (!v) { toast('Klik tepat pada vertex', 'warn'); return; }
    const stack = verticesAt(v).filter(x => !x.layer.locked);
    if (!stack.length) { lockedHit(v); return; }
    if (stack.length === 1 && stack[0].item !== v.item) { checkpoint(); E.deleteVertex(stack[0].layer, stack[0].item, stack[0].idx); emit('changed'); return; }
    if (stack.length > 1) { openStackPick(stack); return; }
    checkpoint(); E.deleteVertex(v.layer, v.item, v.idx); emit('changed'); return;
  }
  if (t === 'sdel') {
    pickSeg(sx, sy, 8).then(s => {
      if (!s) { toast('Klik tepat pada segmen', 'warn'); return; }
      if (lockedHit(s)) return;
      checkpoint(); const r = E.deleteSegment(s.layer, s.item, s.seg); setSel(r.map(item => ({ layer: s.layer, item }))); emit('changed');
    });
    return;
  }
  if (t === 'brk') {
    const mode = S.settings.brkMode || 'point';
    if (mode === 'segment' || mode === 'string') {
      pickSeg(sx, sy, 9).then(hit => brkExplode(hit, mode)); return;
    }
    if (mode === 'edge') {
      pickSeg(sx, sy, 9).then(s => brkEdge(s)); return;
    }
    if (mode === 'del') {   // hapus segmen (dulu alat DS)
      pickSeg(sx, sy, 8).then(s => { if (!s) { toast('Klik tepat pada segmen', 'warn'); return; } if (lockedHit(s)) return; checkpoint(); const r = E.deleteSegment(s.layer, s.item, s.seg); setSel(r.map(item => ({ layer: s.layer, item }))); emit('changed'); toast('Segmen dihapus', 'ok'); }); return;
    }
    pickVtx(sx, sy, 9, it => it.type === 'line').then(v => brkPoint(v, sx, sy)); return;
  }
  if (t === 'join') { joinClick(sx, sy); return; }
  if (t === 'renum') {
    pickAny(sx, sy, 9).then(hit => {
    if (!hit) return;
    if (lockedHit(hit)) return;
    setSel([hit]); emit('selection'); emit('renumber-request', hit); });
    return;
  }
  if (DIG.has(t)) {
    if (follow && t !== 'section') { followClick(sx, sy); return; }
    const s = snapAt(sx, sy);
    const push = (s2) => {
      const p = s2.p.slice(0, 3);
      if (s2.kind === 'point' && s2.ref) Object.defineProperty(p, '__ref', { value: s2.ref, enumerable: false });   // asal titik (untuk sambung ke string)
      // grade terkunci: Z dari titik sebelumnya + grade × jarak datar (titik pertama tetap dari snap / Z konstan)
      if (S.settings.zMode === 'grade' && (t === 'line' || t === 'poly') && tmp.length) p[2] = gradeZ(tmp[tmp.length - 1], p);
      tmp.push(p);
      if (t === 'section' && tmp.length === 2) { S.section = { A: [tmp[0][0], tmp[0][1]], B: [tmp[1][0], tmp[1][1]] }; tmp = []; emit('section'); }
      V.render(); emitDig();
    };
    // titik bertumpuk dari beberapa objek → pilih objek yang dimaksud (Z / sambungan yang benar)
    if (t !== 'section' && s.kind === 'point' && s.ref && S.settings.digChoose !== false) {
      const st = verticesAt(s.ref, 4, 0.0005);
      // tanya hanya bila berbeda: Z tidak sama, atau (garis + opsi sambung) ada >1 ujung string yang bisa disambung
      const zDiff = new Set(st.map(x => (+x.p[2] || 0).toFixed(4))).size > 1;
      const ends = st.filter(x => x.item.type === 'line' && !x.item.closed && (x.idx === 0 || x.idx === x.item.pts.length - 1));
      const joinAmb = t === 'line' && S.settings.digJoin && new Set(ends.map(x => x.item)).size >= 2;
      if (new Set(st.map(x => x.item)).size >= 2 && (zDiff || joinAmb)) {
        const list = st.slice(0, 12).map(x => { const d = describeVertex(x); return { ...x, short: `Str ${x.item.sn} • ${d.end ? (d.end === 'start' ? 'ujung awal' : 'ujung akhir') : x.item.type === 'points' ? 'titik' : 'vertex ' + (x.idx + 1)}`, main: d.long, sub: `${x.p[3] ? x.p[3] + ' • ' : ''}X ${fmt(x.p[0], 3)} Y ${fmt(x.p[1], 3)} Z ${fmt(+x.p[2] || 0, 3)}` }; });
        chooseCandidate(list, sx, sy, 'Titik bertumpuk — pilih objek yang disambung').then(x => { if (x) push({ kind: 'point', p: x.p.slice(0, 3), ref: x }); });
        return;
      }
    }
    push(s);
  }
}
function onMove(e, sx, sy) {
  cursorS = [sx, sy];
  if (follow && follow.a && DIG.has(S.tool)) { const tg = followTarget(sx, sy); const pv = tg && tg.item === follow.a.item ? followPath(tg.item, follow.a.pos, tg.pos, follow.rev) : null; if (JSON.stringify(pv) !== JSON.stringify(follow.prev)) { follow.prev = pv; V.render(); } }
  if (cand) { const k = candHit(sx, sy); if (k !== cand.hover) { cand.hover = k; V.render(); } V.ov.style.cursor = k >= 0 ? 'pointer' : ''; return; }
  if (odrag) { moveObjs(sx, sy); return; }
  if (stackPick) {
    const h = stackHit(sx, sy); const hv = h && h.k !== undefined ? h.k : -1, hc = h && h.chip !== undefined ? h.chip : -1;
    if (hv !== stackPick.hover || hc !== stackPick.chipHover) { stackPick.hover = hv; stackPick.chipHover = hc; V.render(); }
    V.ov.style.cursor = h ? 'pointer' : '';
    return;
  }
  if (HOVER_TOOLS.has(S.tool) && !drag) {
    const v = findVertex(sx, sy, 10);
    const key = v ? v.item.id + ':' + v.idx : null;
    if (key !== (hoverV && hoverV.key)) { hoverV = v ? { ...v, key, n: verticesAt(v).length } : null; V.render(); }
  } else if (hoverV) { hoverV = null; }
  if (drag && drag.kind === 'pan') { V.pan(sx - drag.x, sy - drag.y); drag.x = sx; drag.y = sy; return; }
  if (drag && drag.kind === 'vertex') {
    if (!drag.moved) { if (Math.abs(sx - drag.x0) + Math.abs(sy - drag.y0) < 3) return; if (!drag.dup) checkpoint(); drag.moved = true; }
    const P = drag.item.pts[drag.idx];
    const s = snapAt(sx, sy, { item: drag.item, idx: drag.idx });
    const q = s.kind === 'point' || s.kind === 'line' || s.kind === 'int' || s.kind === 'surface' ? s.p : V.planePoint(sx, sy, P[2]);
    if (drag.mv) { if (!drag.z0) drag.z0 = P[2]; mvSet(P, q, s.kind !== 'plane', drag.z0); for (const c of drag.co || []) { const Q = c.item.pts[c.idx]; Q[0] = P[0]; Q[1] = P[1]; Q[2] = P[2]; projCache.delete(c.item.id); } }
    else { P[0] = q[0]; P[1] = q[1]; if (s.kind !== 'plane') P[2] = q[2]; }
    snapNow = s;
    projCache.delete(drag.item.id);
    // pratinjau ringan: geometri GPU semua string TIDAK dibangun ulang tiap gerakan mouse — segmen yang terdampak
    // digambar di overlay (garis karet), geometri penuh dibangun sekali saat tombol dilepas
    if (S.settings.fastDrag === false) V.needsStrings = true; else drag.preview = true;
    V.render();
    return;
  }
  if (box) { box.x1 = sx; box.y1 = sy; if (Math.abs(sx - box.x0) + Math.abs(sy - box.y0) > 4) box.pending = false; V.render(); return; }
  if (fence) { fence.x1 = sx; fence.y1 = sy; if (Math.abs(sx - fence.x0) + Math.abs(sy - fence.y0) > 4) fence.pending = false; V.render(); return; }
  if (isTrimTool(S.tool) && !drag) { trimHoverAt(sx, sy, e); V.render(); }
  if (lasso) {
    if (lasso.mode === 'lasso' && lasso.down) { const l = lasso.pts[lasso.pts.length - 1]; if (Math.hypot(l[0] - sx, l[1] - sy) >= 3) { lasso.pts.push([sx, sy]); if (lasso.pts.length > 2) lasso.pending = false; } }
    V.render(); return;
  }
  const wantSnap = DIG.has(S.tool) || S.tool === 'vmove' || S.tool === 'identify' || S.tool === 'ppoint' || SH.isShapeTool(S.tool);
  snapNow = S.tool === 'mid' ? midSnapAt(sx, sy) : wantSnap ? snapAt(sx, sy) : null;
  const w = snapNow ? snapNow.p : (S.project.dtms.some(d => d.visible) ? (V.surfaceAt(sx, sy) || V.planePoint(sx, sy, S.settings.defaultZ)) : V.planePoint(sx, sy, S.settings.defaultZ));
  const v = snapNow ? null : findVertex(sx, sy, 6);
  emit('cursor', { x: v ? v.p[0] : w[0], y: v ? v.p[1] : w[1], z: v ? v.p[2] : (snapNow && snapNow.kind !== 'plane') || S.project.dtms.length ? w[2] : null, snap: snapNow ? snapNow.kind : (v ? 'point' : null) });
  if (SH.isShapeTool(S.tool)) SH.setCursor(snapNow ? snapNow.p : V.planePoint(sx, sy, S.settings.defaultZ));
  if (S.tool === 'ppoint' && ppick && ppick.onMove) { try { ppick.onMove(snapNow && snapNow.kind !== 'plane' ? snapNow.p : (V.surfaceAt(sx, sy) || V.planePoint(sx, sy, S.settings.defaultZ)), e || {}); } catch (err) { console.warn(err); } }
  if (DIG.has(S.tool) || wantSnap || S.tool === 'join' || S.tool === 'mid') V.render();
}
function onUp() {
  if (lasso && lasso.mode === 'lasso' && lasso.down) {
    const l = lasso; lasso = null;
    if (l.pending) { clickSelect(l.pts[0][0], l.pts[0][1], l.add, l.sub); return; }
    finishShapeSel(l.pts, l.add, l.sub); return;
  }
  if (odrag) { endObjDrag(); return; }
  if (fence) { const f = fence; fence = null; trimHover = null; if (f.pending) trimClick(f.x0, f.y0, f.mode); else fenceOp(f); V.render(); return; }
  if (drag) { const d = drag; drag = null; snapNow = null; if (d.moved) { V.needsStrings = true; emit('changed'); } else { if (d.preview) { V.needsStrings = true; V.render(); } if (d.click) clickSelect(d.click.x, d.click.y, d.click.add, d.click.sub); } return; }
  if (box && box.tri) {
    const b = box; box = null;
    if (b.pending) { const h = V.pickTriangle(b.x0, b.y0); if (h) emit('tri-delete', { dtm: h.dtm, tris: [h.t] }); else toast('Klik tepat pada permukaan DTM', 'warn'); V.render(); return; }
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    for (const d of S.project.dtms) {
      if (!d.visible) continue; const list = [];
      for (let i = 0; i < d.tris.length; i += 3) {
        const A = d.pts[d.tris[i]], B = d.pts[d.tris[i + 1]], C = d.pts[d.tris[i + 2]];
        const s = V.project([(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3]);
        if (s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1) list.push(i / 3);
      }
      if (list.length) emit('tri-delete', { dtm: d, tris: list });
    }
    V.render(); return;
  }
  if (box) {
    const b = box; box = null;
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (b.pick && pick) {
      if (b.pending) {
        const hit = findAnyItem(b.x0, b.y0, 10, pick.filter);
        if (hit) { const i = pick.list.findIndex(x => x.item === hit.item); if (i >= 0) pick.list.splice(i, 1); else pick.list.push({ layer: hit.layer, item: hit.item }); }
      } else boxItems(b, x0, y0, x1, y1).forEach(f => { if ((!pick.filter || pick.filter(f.item)) && !pick.list.some(x => x.item === f.item)) pick.list.push(f); });
      emit('pick'); V.render(); return;
    }
    if (b.pending) { clickSelect(b.x0, b.y0, b.add, b.sub); return; }
    applyFound(boxItems(b, x0, y0, x1, y1), b.add, b.sub);
  }
}
function expandSel(list) {
  if ((S.selMode || 'segment') !== 'string') return list;
  const out = []; const seen = new Set();
  list.forEach(f => f.layer.items.forEach(it => { if (it.sn === f.item.sn && !it.hidden && !seen.has(it.id)) { seen.add(it.id); out.push({ layer: f.layer, item: it }); } }));
  return out;
}
async function clickSelect(x, y, add, sub = false) {
  const mode = S.selMode || 'segment';
  const hit = await pickAny(x, y, 8, sub ? (it => isSel(it.id) || it.type === 'points') : null);
  if (hit) {
    if (mode !== 'string' && hit.item.type === 'points' && hit.idx !== undefined) hit.item = isolatePoints(hit.layer, hit.item, [hit.idx]);
    const list = expandSel([hit]);
    if (sub) { const ids = new Set(list.map(f => f.item.id)); S.sel = S.sel.filter(r => !ids.has(r.itemId)); }
    else if (add) list.forEach(f => toggleSel(f.layer, f.item)); else setSel(list);
    if (!sub) S.activeLayerId = hit.layer.id;
  } else if (!add && !sub) S.sel = [];
  emit('selection'); V.render();
}
function applyFound(found, add, sub = false) {
  found = expandSel(found);
  if (sub) { const ids = new Set(found.map(f => f.item.id)); const n0 = S.sel.length; S.sel = S.sel.filter(r => !ids.has(r.itemId)); emit('selection'); toast(`${n0 - S.sel.length} objek dibatalkan dari seleksi • ${S.sel.length} tetap terpilih`); V.render(); return; }
  if (add) { const have = new Set(S.sel.map(r => r.itemId)); for (const f of found) if (!have.has(f.item.id)) S.sel.push({ layerId: f.layer.id, itemId: f.item.id }); } else setSel(found);
  emit('selection'); toast(`${S.sel.length} ${(S.selMode || 'segment') === 'string' ? 'segmen (per string)' : 'objek'} terpilih`); V.render();
}
// polygon layar: titik di dalam (ray casting)
function inPolyS(q, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if (((a[1] > q[1]) !== (b[1] > q[1])) && (q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0])) c = !c; }
  return c;
}
// objek di dalam polygon seleksi (bebas / klik). window = seluruh vertex di dalam; crossing = tersentuh
export function polyItems(P, crossing = false, projFn = proj, exclude = null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of P) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  const inside = (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1 && inPolyS(q, P);
  const cr = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const segX = (a, c) => { for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const p = P[j], q = P[i]; const d1 = cr(p, q, a), d2 = cr(p, q, c), d3 = cr(a, c, p), d4 = cr(a, c, q); if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true; } return false; };
  const found = [], split = []; const perObj = (S.selMode || 'segment') !== 'string';
  visibleItems((ly, it) => {
    if (exclude && exclude.has(it.id)) return;
    const Q = projFn(it); if (!Q.length) return;
    if (it.type === 'points') {
      const idx = []; Q.forEach((q, i) => { if (inside(q)) idx.push(i); });
      if (!idx.length) return;
      if (perObj && idx.length < Q.length) split.push({ layer: ly, item: it, idx }); else found.push({ layer: ly, item: it });
      return;
    }
    let ok;
    if (!crossing) ok = Q.every(inside);
    else { ok = Q.some(inside); for (let i = 0; !ok && i < Q.length - 1 + (it.closed ? 1 : 0); i++) ok = segX(Q[i], Q[(i + 1) % Q.length]); }
    if (ok) found.push({ layer: ly, item: it });
  });
  for (const x of split) found.push({ layer: x.layer, item: isolatePoints(x.layer, x.item, x.idx) });
  return found;
}
// pilih objek di dalam polygon (string tertutup) yang sedang terpilih — dihitung di koordinat dunia (X,Y), bukan layar
export function selectInsideSelected(crossing = !!S.settings.selCross) {
  const polys = selItems().filter(x => x.item.type === 'line' && x.item.closed && x.item.pts.length >= 3);
  if (!polys.length) { toast('Pilih dulu satu / beberapa polygon (string tertutup), lalu klik ⊡ untuk memilih objek di dalamnya', 'warn'); return null; }
  const excl = new Set(polys.map(x => x.item.id)); const seen = new Set(); const found = [];
  for (const pg of polys) for (const f of polyItems(pg.item.pts.map(p => [p[0], p[1]]), crossing, (it) => it.pts, excl)) if (!seen.has(f.item.id)) { seen.add(f.item.id); found.push(f); }
  if (!found.length) { toast(`Tidak ada objek ${crossing ? 'yang tersentuh / ' : ''}di dalam ${polys.length} polygon terpilih`, 'warn'); return []; }
  applyFound(found, false);
  toast(`${S.sel.length} objek ${crossing ? 'di dalam / tersentuh' : 'di dalam'} ${polys.length} polygon terpilih`, 'ok');
  return found;
}
function finishShapeSel(pts, add, sub) {
  if (pts.length < 3) { toast('Area seleksi butuh minimal 3 titik', 'warn'); V.render(); return; }
  applyFound(polyItems(pts, !!S.settings.selCross), add, sub);
}
export function finishPolySel() { if (!lasso || lasso.mode !== 'poly') return false; const l = lasso; lasso = null; finishShapeSel(lassoPts(l), l.add, l.sub); return true; }
export function undoPolySel() { if (!lasso || lasso.mode !== 'poly') return false; lasso.w.pop(); if (!lasso.w.length) lasso = null; V.render(); return true; }
// Titik mandiri disimpan per nomor string dalam satu item 'points' (bisa ribuan titik). Pada mode pilih
// per objek, titik yang diklik / dikotak dipisah menjadi item sendiri (nomor string & layer sama) sehingga
// hanya titik itu yang terpilih — seperti Surpac: tiap titik mandiri adalah segmen sendiri.
export function isolatePoints(layer, item, idxs) {
  if (layer.locked || item.type !== 'points' || !idxs.length || idxs.length >= item.pts.length) return item;
  const set = new Set(idxs);
  const pts = item.pts.filter((_, i) => set.has(i));
  item.pts = item.pts.filter((_, i) => !set.has(i));
  const ni = { ...item, id: newId(), pts };
  layer.items.splice(layer.items.indexOf(item) + 1, 0, ni);
  projCache.clear();
  return ni;
}
// seleksi kotak ala AutoCAD: seret kiri → kanan = WINDOW (objek harus seluruhnya di dalam kotak),
// seret kanan → kiri = CROSSING (objek yang tersentuh / terpotong kotak ikut terpilih)
function boxItems(b, x0, y0, x1, y1) {
  const windowMode = b.x1 >= b.x0;
  const inside = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  const segHit = (a, c) => {
    if (inside(a) || inside(c)) return true;
    const E = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
    const cr = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return E.some(([p, q]) => { const d1 = cr(p, q, a), d2 = cr(p, q, c), d3 = cr(a, c, p), d4 = cr(a, c, q); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); });
  };
  const found = [];
  const perObj = (S.selMode || 'segment') !== 'string';
  const split = [];
  visibleItems((ly, it) => {
    const P = proj(it); if (!P.length) return;
    let ok;
    if (it.type === 'points') {
      // titik mandiri: yang berada di dalam kotak saja (kotak kiri→kanan maupun kanan→kiri)
      const idx = []; P.forEach((q, i) => { if (inside(q)) idx.push(i); });
      if (!idx.length) return;
      if (perObj && idx.length < P.length) split.push({ layer: ly, item: it, idx }); else found.push({ layer: ly, item: it });
      return;
    }
    if (windowMode) ok = P.every(inside);
    else if (it.type === 'points') ok = P.some(inside);
    else { ok = P.some(inside); for (let i = 0; !ok && i < P.length - 1 + (it.closed ? 1 : 0); i++) ok = segHit(P[i], P[(i + 1) % P.length]); }
    if (ok) found.push({ layer: ly, item: it });
  });
  for (const x of split) found.push({ layer: x.layer, item: isolatePoints(x.layer, x.item, x.idx) });
  return found;
}
async function onDbl(e, sx, sy) {
  if (S.tool !== 'select') return;
  if (lasso && lasso.mode === 'poly') { finishPolySel(); return; }
  const s = selected(); if (!s) return;
  const P = proj(s.item);
  const hits = []; for (let i = 0; i < P.length; i++) if (Math.abs(P[i][0] - sx) < 8 && Math.abs(P[i][1] - sy) < 8) hits.push({ layer: s.layer, item: s.item, idx: i, p: s.item.pts[i], d: Math.hypot(P[i][0] - sx, P[i][1] - sy) });
  if (!hits.length) return;
  hits.sort((a, b) => a.d - b.d);
  const h = hits.length > 1 && hits[1].d - hits[0].d <= 1.5 ? await chooseCandidate(hits, sx, sy, 'Vertex bertumpuk — pilih yang diedit') : hits[0];
  if (h) await editVertex(s.item, h.idx);
}
function onRight(e, sx, sy) {
  if (cancelStackPick()) return;
  if (lasso && lasso.mode === 'poly') { finishPolySel(); return; }
  if (SH.isShapeTool(S.tool)) { if (SH.shapeEnter() === 'exit') setTool('select'); else emitDig(); return; }
  const t = S.tool;
  if (t === 'select' || t === 'pan' || t === 'orbit' || t === 'identify') { const hit = findAnyItem(sx, sy, 9); emit('ctxmenu', { x: e.clientX, y: e.clientY, hit }); return; }
  if (follow && (t === 'line' || t === 'point' || t === 'poly')) { followEnd(); return; }
  if (t === 'line' || t === 'point' || t === 'poly') { finishDigitize(true); return; }
  if (t === 'clip') { finishClip(); return; }
  if (t === 'pick') { finishPick(true); return; }
  if (t === 'measure') { resetTemp(); emit('measure'); return; }
  if (t === 'join') { joinFirst = null; V.render(); return; }
  if (t === 'mid') { if (!midBack()) setTool('select'); return; }
  if (isTrimTool(t)) { setTool('select'); return; }
  if (t === 'triadd') { if (!TE.cancel()) setTool('select'); return; }
  if (t === 'triflip' || t === 'tridel') { setTool('select'); return; }
}
async function joinClick(sx, sy) {
  const hit = await pickJoinCandidate(sx, sy, joinFirst);
  if (!hit) { toast('Klik dekat ujung garis terbuka atau titik mandiri', 'warn'); return; }
  if (lockedHit(hit)) return;
  if (hit.reject) { toast(`Tidak ada ujung string ${joinFirst.item.sn} di sini (yang terdekat string ${hit.reject.item.sn}). Mode "String sama" aktif — ganti ke "Antar string" bila ingin menggabung string berbeda`, 'warn'); return; }
  if (!joinFirst) { joinFirst = hit; setSel([{ layer: hit.layer, item: hit.item }]); emit('selection'); V.render(); toast(`String ${hit.item.sn} (${endName(hit)}) dipilih — klik ujung / titik berikutnya`, 'info'); return; }
  checkpoint();
  const res = E.joinAny(joinFirst, hit);
  if (!res) { toast('Titik yang sama diklik dua kali', 'warn'); return; }
  const layer = joinFirst.layer;
  setSel([{ layer, item: res.item }]);
  joinFirst = res.closed ? null : { layer, item: res.item, end: 'end' };
  emit('changed'); toast(res.closed ? 'String ditutup' : `Digabung menjadi string ${res.item.sn} (${res.item.pts.length} titik) — klik berikutnya untuk melanjutkan, Esc selesai`, 'ok');
}
export async function editVertex(item, i) {
  const p = item.pts[i];
  const v = await form(`Edit titik #${i + 1}`, [
    { key: 'x', label: 'X / Easting', type: 'number', value: (+p[0]).toFixed(3), step: 'any' },
    { key: 'y', label: 'Y / Northing', type: 'number', value: (+p[1]).toFixed(3), step: 'any' },
    { key: 'z', label: 'Z / Elevasi', type: 'number', value: (+p[2]).toFixed(3), step: 'any' },
    { key: 'd', label: 'Deskripsi', value: p[3] || '' }
  ], { okText: 'Simpan' });
  if (!v) return;
  if (![v.x, v.y, v.z].every(isFinite)) { toast('Koordinat tidak valid', 'error'); return; }
  checkpoint(); item.pts[i] = [v.x, v.y, v.z, v.d]; emit('changed');
}

// ---------------- digitize ----------------
// ---------------- ketik koordinat (F2 / K) ----------------
// Bila belum menggambar: pilih dulu titik / garis / polygon + nomor string. Lalu jendela input tetap terbuka
// untuk titik berikutnya (absolut, relatif, atau jarak & azimuth) sampai ditutup.
const parseAz = (s) => {
  s = String(s ?? '').trim().replace(',', '.'); if (!s) return NaN;
  const m = s.match(/^(-?\d+(?:\.\d+)?)(?:[°\s:]+(\d+(?:\.\d+)?))?(?:['\s:]+(\d+(?:\.\d+)?))?"?$/);
  if (!m) return NaN; const d = +m[1], mi = +(m[2] || 0), se = +(m[3] || 0);
  return Math.sign(d || 1) * (Math.abs(d) + mi / 60 + se / 3600);
};
let typing = false;
export async function typeCoordinate() {
  if (typing) return;
  if (!DIG.has(S.tool)) {
    const v = await form('Ketik koordinat — buat objek baru', [
      { key: 'kind', label: 'Buat', type: 'select', value: S.settings.typeKind || 'line', options: [{ value: 'point', label: 'Titik' }, { value: 'line', label: 'Garis' }, { value: 'poly', label: 'Polygon' }] },
      { key: 'sn', label: 'Nomor string (kosong = otomatis)', type: 'number', value: S.settings.digSn || '' },
      { key: 'd', label: 'Deskripsi (opsional)', value: S.settings.digDesc || '' }
    ], { okText: 'Lanjut ketik koordinat' });
    if (!v) return;
    S.settings.typeKind = v.kind; S.settings.digSn = v.sn > 0 ? Math.round(v.sn) : null; S.settings.digDesc = v.d || '';
    setTool(v.kind); emit('dig-opts');
  }
  typing = true;
  try {
    for (;;) {
      const last = tmp[tmp.length - 1];
      const mode = S.settings.typeMode || 'abs';
      const n = tmp.length;
      const v = await form(`Ketik koordinat — titik ke-${n + 1}`, [
        { key: 'mode', label: 'Cara input', type: 'select', value: last ? mode : 'abs', options: [{ value: 'abs', label: 'Koordinat X, Y, Z' }, ...(last ? [{ value: 'rel', label: 'Relatif dari titik terakhir (ΔX, ΔY, ΔZ)' }, { value: 'pol', label: 'Jarak & azimuth dari titik terakhir' }] : [])] },
        { key: 'x', label: 'X / Easting', type: 'number', step: 'any', value: last ? (+last[0]).toFixed(3) : '', show: f => f.mode === 'abs' },
        { key: 'y', label: 'Y / Northing', type: 'number', step: 'any', value: last ? (+last[1]).toFixed(3) : '', show: f => f.mode === 'abs' },
        { key: 'z', label: 'Z / Elevasi', type: 'number', step: 'any', value: last ? (+last[2]).toFixed(3) : S.settings.defaultZ, show: f => f.mode === 'abs' },
        { key: 'dx', label: 'ΔX (m)', type: 'number', step: 'any', value: 0, show: f => f.mode === 'rel' },
        { key: 'dy', label: 'ΔY (m)', type: 'number', step: 'any', value: 0, show: f => f.mode === 'rel' },
        { key: 'dist', label: 'Jarak horizontal (m)', type: 'number', step: 'any', value: '', show: f => f.mode === 'pol' },
        { key: 'az', label: 'Azimuth (° dari Utara, mis. 45.5 atau 45 30 00)', value: '', show: f => f.mode === 'pol' },
        { key: 'zm', label: 'Elevasi', type: 'select', value: 'dz', options: [{ value: 'dz', label: 'ΔZ (m)' }, { value: 'grade', label: 'Grade (%)' }], show: f => f.mode === 'pol' || f.mode === 'rel' },
        { key: 'dz', label: 'Nilai ΔZ / grade', type: 'number', step: 'any', value: 0, show: f => f.mode === 'pol' || f.mode === 'rel' },
        { key: 'info', type: 'html', html: `<p class="muted small">${n ? `${n} titik sudah dimasukkan • terakhir X ${(+last[0]).toFixed(3)} Y ${(+last[1]).toFixed(3)} Z ${(+last[2]).toFixed(3)}` : 'Titik pertama'} • alat: <b>${({ point: 'Titik', line: 'Garis', poly: 'Polygon', clip: 'Batas klip', measure: 'Ukur', section: 'Penampang' })[S.tool] || S.tool}</b>. Enter = tambah, Esc = tutup (lanjutkan dengan mouse / Enter untuk selesai).</p>` },
        { key: 'done', label: 'Selesai & simpan setelah titik ini', type: 'checkbox', value: false }
      ], { okText: 'Tambah titik', cancelText: 'Tutup' });
      if (!v) break;
      let p = null;
      if (v.mode === 'abs') { if (!isFinite(v.x) || !isFinite(v.y)) { toast('X dan Y harus diisi', 'warn'); continue; } p = [v.x, v.y, isFinite(v.z) ? v.z : 0]; }
      else {
        let dx, dy;
        if (v.mode === 'rel') { dx = v.dx || 0; dy = v.dy || 0; }
        else { const az = parseAz(v.az); if (!(v.dist > 0) || !isFinite(az)) { toast('Isi jarak dan azimuth', 'warn'); continue; } dx = v.dist * Math.sin(az * Math.PI / 180); dy = v.dist * Math.cos(az * Math.PI / 180); }
        const dz = v.zm === 'grade' ? Math.hypot(dx, dy) * (v.dz || 0) / 100 : (v.dz || 0);
        p = [last[0] + dx, last[1] + dy, (+last[2] || 0) + dz];
      }
      S.settings.typeMode = v.mode;
      addPointWorld(p, true);
      const s = V.project(p); if (s[0] < 0 || s[1] < 0 || s[0] > V.W || s[1] > V.H) { V.ensureOrigin(); V.C = V.toLocal(p); V.render(); }
      if (v.done || !DIG.has(S.tool)) { if (v.done) finishDigitize(true); break; }
    }
  } finally { typing = false; }
}
export function undoLastPoint() { if (tmp.length) { tmp.pop(); if (follow) { follow.a = null; follow.prev = null; } V.render(); emitDig(); } }
export function finishDigitize(save, closeIt = false) {
  const t = S.tool;
  if (cont && t === 'line') {
    const c = cont; cont = null;
    const bi = c.kind === 'end' ? c.item.pts.length - 1 : c.kind === 'start' ? 0 : c.idx;
    const dsc = inheritDesc(c.item.pts[bi]?.[3]);
    const add = tmp.slice(1).map(p => [p[0], p[1], p[2], dsc]);
    tmp = [];
    if (save && add.length) {
      checkpoint();
      let res = c.item;
      if (c.kind === 'end') { c.item.pts.push(...add); if (closeIt && c.item.pts.length > 2) c.item.closed = true; }
      else if (c.kind === 'start') { c.item.pts.unshift(...add.reverse()); if (closeIt && c.item.pts.length > 2) c.item.closed = true; }
      else {
        const base = c.kind === 'point' ? E.removeStandalone(c.layer, c.item, c.idx) : c.item.pts[c.idx].slice();
        res = { id: undefined, type: 'line', sn: c.item.sn, closed: !!(closeIt && add.length > 1), pts: [base.slice(), ...add] };
        res = addItem(c.layer, res);
      }
      setSel([{ layer: c.layer, item: res }]);
      toast(`${add.length} titik ditambahkan — string ${res.sn} sekarang ${res.pts.length} titik`, 'ok');
      emit('changed'); emit('selection');
    }
    S.tool = 'vdup'; emit('tool', 'vdup'); emitDig(); V.render(); return;
  }
  if (t === 'clip') { finishClip(); return; }
  if (save && (t === 'line' || t === 'point' || t === 'poly')) {
    const need = t === 'point' ? 1 : t === 'poly' ? 3 : 2;
    if (tmp.length >= need && activeLayer().locked) { toast(`Layer aktif "${activeLayer().name}" terkunci — pilih / buka kunci layer lain lalu Enter (titik digitasi tetap ada)`, 'warn'); return; }
    if (tmp.length >= need) {
      checkpoint();
      const ly = activeLayer();
      const want = S.settings.digSn > 0 ? Math.round(S.settings.digSn) : null, desc = S.settings.digDesc || '';
      const sn = want || (t === 'point' ? (ly.items.find(i => i.type === 'points')?.sn || nextSn(ly)) : nextSn(ly));
      const it = addItem(ly, { type: t === 'point' ? 'points' : 'line', sn, closed: t === 'poly' || (closeIt && tmp.length > 2), pts: tmp.map(p => [p[0], p[1], p[2], desc]) });
      // sambung ke ujung string yang di-snap di awal / akhir garis (opsi "Sambung ke string")
      const jr = t === 'line' && !closeIt && S.settings.digJoin ? digJoin(ly, it, tmp[0], tmp[tmp.length - 1]) : null;
      const res = jr || { layer: ly, item: it };
      setSel([res]);
      toast(jr ? `Garis disambung ke string ${res.item.sn} (${res.item.pts.length} titik${res.item.closed ? ', tertutup' : ''})` : `${t === 'poly' ? 'Polygon' : t === 'point' ? 'Titik' : 'Garis'} disimpan: string ${sn}, layer "${ly.name}" (${tmp.length} titik)`, 'ok');
      tmp = []; follow = null; emit('changed'); emit('selection'); emitDig(); return;
    } else if (tmp.length) toast(t === 'poly' ? 'Polygon butuh minimal 3 titik' : t === 'line' ? 'Garis butuh minimal 2 titik' : 'Belum ada titik', 'warn');
  }
  tmp = []; emitDig(); V.render();
}
function finishClip() {
  if (tmp.length < 3) { toast('Batas klip butuh minimal 3 titik', 'warn'); return; }
  const poly = tmp.slice(); tmp = []; V.render();
  emit('clip-request', poly);
}
function nextSn(ly) { return ly.items.reduce((m, i) => Math.max(m, i.sn || 0), 0) + 1; }
// garis baru yang dimulai / diakhiri di UJUNG string lain → digabung (string lama tetap nomornya)
function digJoin(ly, it, first, last) {
  const endRef = (p) => { const r = p && p.__ref; if (!r || r.item.type !== 'line' || r.item.closed || r.item.pts.length < 2 || r.layer.locked || !r.layer.items.includes(r.item)) return null; const n = r.item.pts.length; if (r.idx !== 0 && r.idx !== n - 1) return null; return { layer: r.layer, item: r.item, end: r.idx === 0 ? 'start' : 'end' }; };
  const A0 = endRef(first), B0 = endRef(last);
  if (!A0 && !B0) return null;
  if (A0 && B0 && A0.item === B0.item && A0.end === B0.end) return null;
  let res, rl;
  if (A0) { const j = E.joinAny(A0, { layer: ly, item: it, end: 'start' }); res = j.item; rl = A0.layer; }
  if (B0) {
    if (A0 && B0.item === A0.item) { const P = res.pts; if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6) P.pop(); res.closed = P.length >= 3; }
    else if (A0) { const j = E.joinAny({ layer: rl, item: res, end: 'end' }, B0); res = j.item; }
    else { const j = E.joinAny(B0, { layer: ly, item: it, end: 'end' }); res = j.item; rl = B0.layer; }
  }
  return { layer: rl, item: res };
}
function emitDig() {
  if (!['line', 'point', 'poly', 'clip'].includes(S.tool) || !tmp.length) { emit('dig', null); if (S.tool === 'measure') emit('measure'); return; }
  let L = 0; for (let i = 1; i < tmp.length; i++) L += dist2(tmp[i - 1], tmp[i]);
  emit('dig', { n: tmp.length, len: L, last: tmp[tmp.length - 1] });
}

export function getMeasure() {
  if (S.tool !== 'measure' || tmp.length < 2) return tmp.length ? { segs: [], total: 0, total3d: 0 } : null;
  const segs = []; let total = 0, total3d = 0;
  for (let i = 1; i < tmp.length; i++) {
    const a = tmp[i - 1], b = tmp[i];
    const d = dist2(a, b), d3 = dist3(a, b), dz = (+b[2] || 0) - (+a[2] || 0), az = azimuth(a, b);
    segs.push({ d, d3, dz, az, azs: toDMS(az), grade: d ? dz / d * 100 : 0, deg: Math.atan2(dz, d) * 180 / Math.PI });
    total += d; total3d += d3;
  }
  return { segs, total, total3d };
}

// ---------------- pilih string dengan kursor (batas DTM, dll.) ----------------
export function pickStrings({ title = 'Pilih string', filter = null, hint = null, objects = false } = {}) {
  return new Promise(resolve => {
    if (pick) pick.resolve(null);
    const pre = selItems().filter(x => !filter || filter(x.item));
    pick = { title, filter, list: pre.slice(), resolve, hint, objects };
    tmp = []; S.tool = 'pick'; emit('tool', 'pick'); emit('pick'); V.render();
    toast(`${trS(title)}: ${trS(hint || 'klik polygon di layar')}, ${trS('lalu Enter / klik kanan')}`, 'info');   // per potongan: judul & petunjuk tiap perintah berbeda-beda
  });
}
// pilih satu titik (dengan snap) di layar
// opts.onText(teks) → nilai untuk diselesaikan (mis. { ang }) / 'keep' (sudah ditangani) / undefined (bukan untuknya)
// opts.onEnter() → nilai saat Enter tanpa teks
export function pickPoint(prompt = 'Klik titik di layar', onMove = null, opts = {}) {
  return new Promise(resolve => {
    if (ppick) ppick.resolve(null);
    ppick = { prompt, resolve, onMove, onText: opts.onText || null, onEnter: opts.onEnter || null, prevTool: S.tool === 'ppoint' ? 'select' : S.tool };
    S.tool = 'ppoint'; emit('tool', 'ppoint'); toast(prompt + ' (atau ketik koordinat x,y,z; Esc = batal)');
  });
}
export const getPPick = () => ppick;
// snap terakhir saat klik titik pada pickPoint (untuk tahu titik menempel ke ujung / segmen string mana)
let lastPickSnap = null;
export const getLastPickSnap = () => lastPickSnap;
export function clearLastPickSnap() { lastPickSnap = null; }
export function cancelPPick() { if (!ppick) return; const r = ppick; ppick = null; S.tool = r.prevTool || 'select'; emit('tool', S.tool); r.resolve(null); }
export function feedPPickValue(v) { return feedPPick(v); }
export function feedPPick(p) { lastPickSnap = null; if (!ppick) return false; const r = ppick; ppick = null; S.tool = r.prevTool || 'select'; emit('tool', S.tool); r.resolve(p); return true; }
export function finishPick(ok) {
  if (!pick) return;
  const p = pick; pick = null;
  S.tool = 'select'; emit('tool', 'select'); V.render();
  p.resolve(ok ? p.list : null);
}
export const getPick = () => pick;

// ---------------- identifikasi ----------------
function segInfo(A, B) {
  const d = dist2(A, B), d3 = dist3(A, B), dz = (+B[2] || 0) - (+A[2] || 0), az = azimuth(A, B);
  return { d, d3, dz, az, azs: toDMS(az), pct: d ? dz / d * 100 : 0, deg: Math.atan2(dz, d) * 180 / Math.PI };
}
export function identifyAt(sx, sy) {
  const s = snapAt(sx, sy);
  let p = s.p;
  if (s.kind === 'plane') { const w = V.surfaceAt(sx, sy); if (w) p = w; }
  const info = { p: p.slice(0, 3), kind: s.kind, obj: null, vertex: null, seg: null, dtms: [] };
  const v = findVertex(sx, sy, 10);
  const sg = findSegment(sx, sy, 8);
  const hit = v || sg || findAnyItem(sx, sy, 8);
  if (hit) {
    const it = hit.item, ly = hit.layer, n = it.pts.length;
    let zmin = Infinity, zmax = -Infinity; for (const q of it.pts) { const z = +q[2] || 0; if (z < zmin) zmin = z; if (z > zmax) zmax = z; }   // tanpa Math.min(...): objek titik bisa ratusan ribu
    info.obj = {
      layer: ly.name, sn: it.sn, seg: ly.items.filter(i => i.sn === it.sn).indexOf(it) + 1, type: it.type === 'points' ? 'Titik' : it.closed ? 'Garis tertutup (polygon)' : 'Garis terbuka',
      n, len2d: it.type === 'line' ? polyLength(it.pts, it.closed, false) : null, len3d: it.type === 'line' ? polyLength(it.pts, it.closed, true) : null,
      area: it.type === 'line' && it.closed && n > 2 ? polyArea(it.pts) : null, zmin, zmax
    };
    if (v) info.vertex = { idx: v.idx + 1, p: v.p.slice(0, 3), desc: v.p[3] || '' };
    const segHit = sg && sg.item === it ? sg : null;
    if (segHit) {
      const A = it.pts[segHit.seg], B = it.pts[(segHit.seg + 1) % n];
      info.seg = { from: segHit.seg + 1, to: (segHit.seg + 1) % n + 1, ...segInfo(A, B) };
    } else if (v && it.type === 'line' && n > 1) {
      const i = v.idx, j = i < n - 1 ? i + 1 : (it.closed ? 0 : i - 1);
      const A = it.pts[Math.min(i, j)], B = it.pts[Math.max(i, j)];
      info.seg = { from: Math.min(i, j) + 1, to: Math.max(i, j) + 1, ...segInfo(A, B) };
    }
  }
  { const h = V.pickTriangle(sx, sy); if (h && h.dtm.solid) { const st = statsCached(h.dtm); info.solid = { id: h.dtm.id, name: h.dtm.name, density: +h.dtm.density || 0, st, between: h.dtm.between || null }; } }
  for (const d of S.project.dtms) {
    if (!d.visible || d.solid) continue;
    const idx = tinIndexOf(d);
    const tri = idx.locate(p[0], p[1]);
    if (!tri) continue;
    const z = idx.zAt(p[0], p[1]);
    info.dtms.push({ name: d.name, z, slope: planeSlope(tri[0], tri[1], tri[2]) });
  }
  return info;
}

// ---------------- overlay ----------------
function drawOverlay(ctx, v) {
  const accent = v.colors.accent;
  if (isTrimTool(S.tool)) drawTrim(ctx, v);
  if (hoverV && HOVER_TOOLS.has(S.tool) && !stackPick && !drag) {
    ctx.save(); ctx.globalAlpha = 0.85; drawItemPath(ctx, v, hoverV.item, accent); ctx.restore();
    const q = v.project(hoverV.p);
    ctx.save(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 8, 0, Math.PI * 2); ctx.stroke();
    if (hoverV.n > 1) { const t = `${hoverV.n} titik bertumpuk`; ctx.font = 'bold 11px Segoe UI, sans-serif'; const w = ctx.measureText(t).width + 10; ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.fillRect(q[0] + 11, q[1] - 24, w, 17); ctx.fillStyle = '#facc15'; ctx.textBaseline = 'middle'; ctx.fillText(t, q[0] + 16, q[1] - 15.5); }
    ctx.restore();
  }
  if (mvPick && S.tool === 'vmove') {
    const P = mvPick.item.pts[mvPick.idx]; if (P) { const a = v.project(P); ctx.save(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a[0], a[1], 8, 0, Math.PI * 2); ctx.stroke();
      if (cursorS) { const b = snapNow && snapNow.kind !== 'plane' ? v.project(snapNow.p) : cursorS; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } ctx.restore(); }
  }
  if (drag && drag.kind === 'vertex' && drag.preview) {
    const it = drag.item, n = it.pts.length, i = drag.idx;
    const Q = (k) => v.project(it.pts[k]);
    const col = effStyle(drag.layer, it).color || accent;
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash([6, 3]);
    ctx.beginPath();
    if (it.type !== 'points' && n > 1) {
      const c = Q(i);
      if (i > 0 || it.closed) { const a = Q((i - 1 + n) % n); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); }
      if (i < n - 1 || it.closed) { const b = Q((i + 1) % n); ctx.moveTo(c[0], c[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
    }
    ctx.setLineDash([]); const c = Q(i); ctx.fillStyle = col; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(c[0], c[1], 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (odrag) drawObjDrag(ctx, v);
  if (stackPick) { ctx.save(); drawStackPick(ctx, v); ctx.restore(); }
  if (cand) { ctx.save(); layoutCand(); drawCand(ctx, v); ctx.restore(); }
  if (SH.isShapeTool(S.tool)) { ctx.save(); drawShapePreview(ctx, v, accent); ctx.restore(); }
  if (follow && DIG.has(S.tool)) {   // ikuti garis: string yang diikuti disorot, jalur pratinjau hijau
    if (follow.a) { const P = follow.a.item.pts.map(p => v.project(p)); ctx.save(); ctx.strokeStyle = 'rgba(34,211,238,.55)'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (follow.a.item.closed) ctx.closePath(); ctx.stroke(); const a = v.project(posPt(follow.a.item, follow.a.pos)); ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(a[0], a[1], 5, 0, 7); ctx.fill(); ctx.restore(); }
    if (follow.prev && follow.prev.length > 1) { const Q = follow.prev.map(p => v.project(p)); ctx.save(); ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3; ctx.setLineDash([7, 4]); ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#22c55e'; Q.forEach(q => { ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, 7); ctx.fill(); }); ctx.font = 'bold 11px Segoe UI, sans-serif'; const L = Q[Q.length - 1]; ctx.fillText(`ikuti ${follow.prev.length - 1} titik${follow.a.item.closed ? ' (R = arah lain)' : ''}`, L[0] + 10, L[1] - 10); ctx.restore(); }
    else if (cursorS) { ctx.save(); ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.fillStyle = '#22d3ee'; ctx.fillText(follow.a ? 'IKUTI: klik titik akhir di garis yang sama' : 'IKUTI: klik titik awal pada garis', cursorS[0] + 14, cursorS[1] + 22); ctx.restore(); }
  }
  if (tmp.length && DIG.has(S.tool)) {
    const col = S.tool === 'section' ? '#f43f5e' : S.tool === 'clip' ? '#f59e0b' : accent;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
    const P = tmp.map(p => v.project(p));
    if (S.tool !== 'point') {
      ctx.beginPath(); P.forEach((s, i) => i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]));
      if (cursorS) { ctx.setLineDash([5, 4]); const c = snapNow ? v.project(snapNow.p) : cursorS; ctx.lineTo(c[0], c[1]); if (S.tool === 'poly' || S.tool === 'clip') ctx.lineTo(P[0][0], P[0][1]); }
      ctx.stroke(); ctx.setLineDash([]);
      if ((S.tool === 'poly' || S.tool === 'clip') && P.length > 2) { ctx.globalAlpha = 0.12; ctx.beginPath(); P.forEach((s, i) => i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; }
    }
    P.forEach(s => ctx.fillRect(s[0] - 3, s[1] - 3, 6, 6));
    if (S.tool === 'measure' && P.length > 1) {
      ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      for (let i = 1; i < P.length; i++) {
        const txt = fmt(dist2(tmp[i - 1], tmp[i]), 2) + ' m';
        const mx = (P[i - 1][0] + P[i][0]) / 2, my = (P[i - 1][1] + P[i][1]) / 2;
        const w = ctx.measureText(txt).width + 8;
        ctx.fillStyle = v.colors.overlay; ctx.fillRect(mx - w / 2, my - 18, w, 18);
        ctx.fillStyle = v.colors.text; ctx.fillText(txt, mx, my - 5);
      }
      ctx.textAlign = 'left';
    }
  }

  if (S.tool === 'mid') {
    // A terpilih (lingkaran), calon B (kursor/snap), garis bantu A–B, dan tanda titik tengah (belah ketupat)
    const B = snapNow && snapNow.p;
    const hl = (p, col) => { const q = v.project(p); ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q[0], q[1], 8, 0, Math.PI * 2); ctx.stroke(); return q; };
    if (midA) {
      const qa = hl(midA.p, '#22d3ee');
      ctx.fillStyle = '#22d3ee'; ctx.font = 'bold 11px Segoe UI, sans-serif'; ctx.fillText('A', qa[0] + 10, qa[1] - 9);
      if (B) {
        const qb = hl(B, '#a78bfa'); ctx.fillStyle = '#a78bfa'; ctx.fillText('B', qb[0] + 10, qb[1] - 9);
        ctx.strokeStyle = '#e2e8f0'; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(qa[0], qa[1]); ctx.lineTo(qb[0], qb[1]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        const m = midOf(midA.p, B); const qm = v.project(m);
        ctx.fillStyle = '#f59e0b'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(qm[0], qm[1] - 8); ctx.lineTo(qm[0] + 8, qm[1]); ctx.lineTo(qm[0], qm[1] + 8); ctx.lineTo(qm[0] - 8, qm[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
        const t = `Tengah  X ${fmt(m[0], 3)}  Y ${fmt(m[1], 3)}  Z ${fmt(m[2], 3)}`;
        ctx.font = '12px Consolas, monospace'; const w = ctx.measureText(t).width + 10;
        ctx.fillStyle = v.colors.overlay; ctx.fillRect(qm[0] + 12, qm[1] + 6, w, 18); ctx.fillStyle = v.colors.text; ctx.fillText(t, qm[0] + 17, qm[1] + 19);
      }
    } else if (B) hl(B, '#22d3ee');
  }
  if (pick && pick.list.length) {
    ctx.strokeStyle = '#f59e0b'; ctx.fillStyle = 'rgba(245,158,11,0.13)'; ctx.lineWidth = 3.5;
    pick.list.forEach(({ item }, k) => {
      const P = item.pts.map(q => v.project(q));
      ctx.beginPath();
      if (item.type === 'points') { P.forEach(q => { ctx.moveTo(q[0] + 6, q[1]); ctx.arc(q[0], q[1], 6, 0, Math.PI * 2); }); ctx.stroke(); }
      else {
        P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
        if (item.closed) { ctx.closePath(); ctx.fill(); }
        ctx.stroke();
      }
      const c = P.reduce((a, q) => [a[0] + q[0] / P.length, a[1] + q[1] / P.length], [0, 0]);
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(c[0], c[1], 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(k + 1), c[0], c[1]); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(245,158,11,0.13)';
    });
  }
  if (idInfo && S.tool === 'identify') {
    const q = v.project(idInfo.p);
    ctx.strokeStyle = '#f59e0b'; ctx.fillStyle = '#f59e0b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(q[0] - 12, q[1]); ctx.lineTo(q[0] + 12, q[1]); ctx.moveTo(q[0], q[1] - 12); ctx.lineTo(q[0], q[1] + 12); ctx.stroke();
    const t = `X ${fmt(idInfo.p[0], 3)}  Y ${fmt(idInfo.p[1], 3)}  Z ${fmt(idInfo.p[2], 3)}`;
    ctx.font = '12px Consolas, monospace'; const w = ctx.measureText(t).width + 10;
    ctx.fillStyle = v.colors.overlay; ctx.fillRect(q[0] + 12, q[1] - 26, w, 18);
    ctx.fillStyle = v.colors.text; ctx.fillText(t, q[0] + 17, q[1] - 13);
  }
  if (joinFirst) {
    const it = joinFirst.item; const p = it.type === 'points' ? it.pts[joinFirst.idx] : (joinFirst.end === 'start' ? it.pts[0] : it.pts[it.pts.length - 1]);
    const s = v.project(p); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s[0], s[1], 10, 0, Math.PI * 2); ctx.stroke();
  }
  const LP = lassoPts(lasso);
  if (lasso && LP.length) {
    const P = LP.slice(); if (lasso.mode === 'poly' && cursorS) P.push(cursorS);
    const col = lasso.sub ? '#f43f5e' : S.settings.selCross ? '#22c55e' : '#3b82f6';
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5; if (S.settings.selCross) ctx.setLineDash([5, 4]);
    ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke();
    ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 1; ctx.setLineDash([]);
    if (lasso.mode === 'poly') LP.forEach(q => ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6));
    ctx.restore();
  }
  if (box && !box.pending) {
    if (box.tri) ctx.setLineDash([2, 2]);
    const crossing = !box.tri && box.x1 < box.x0;
    const col = box.tri ? accent : box.sub ? '#f43f5e' : crossing ? '#22c55e' : '#3b82f6';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1; ctx.setLineDash(crossing || box.tri ? [5, 4] : []);
    const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1), w = Math.abs(box.x1 - box.x0), h = Math.abs(box.y1 - box.y0);
    ctx.strokeRect(x, y, w, h); ctx.globalAlpha = 0.08; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1; ctx.setLineDash([]);
  }
  if (snapNow && cursorS && snapNow.kind !== 'plane') {
    const s = v.project(snapNow.p);
    ctx.lineWidth = 2;
    if (snapNow.kind === 'point') { ctx.strokeStyle = '#f43f5e'; ctx.strokeRect(s[0] - 7, s[1] - 7, 14, 14); }
    else if (snapNow.kind === 'int') { ctx.strokeStyle = '#38bdf8'; ctx.strokeRect(s[0] - 8, s[1] - 8, 16, 16); ctx.beginPath(); ctx.moveTo(s[0] - 6, s[1] - 6); ctx.lineTo(s[0] + 6, s[1] + 6); ctx.moveTo(s[0] + 6, s[1] - 6); ctx.lineTo(s[0] - 6, s[1] + 6); ctx.stroke(); }
    else if (snapNow.kind === 'line') { ctx.strokeStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(s[0] - 7, s[1] - 7); ctx.lineTo(s[0] + 7, s[1] + 7); ctx.moveTo(s[0] + 7, s[1] - 7); ctx.lineTo(s[0] - 7, s[1] + 7); ctx.stroke(); }
    else { ctx.strokeStyle = '#10b981'; ctx.beginPath(); ctx.arc(s[0], s[1], 7, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (cursorS && S.tool !== 'select' && S.tool !== 'orbit') {
    const [x, y] = cursorS;
    ctx.strokeStyle = v.colors.text; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x - 16, y); ctx.lineTo(x + 16, y); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 16); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
export { findItem };

// ---------------- API untuk command line ----------------
// Z dengan grade terkunci (S.settings.gradeLock %, negatif = turun) dari titik a ke posisi datar p
export function gradeZ(a, p) { return (+a[2] || 0) + Math.hypot(p[0] - a[0], p[1] - a[1]) * (+S.settings.gradeLock || 0) / 100; }
export function lastPoint() { if (S.tool === 'vmove' && mvPick) return mvPick.item.pts[mvPick.idx]; if (S.tool === 'mid') return midA ? midA.p : null; if (SH.isShapeTool(S.tool)) { const st = SH.shapeState(); return st.pts.length ? st.pts[st.pts.length - 1] : null; } return tmp.length ? tmp[tmp.length - 1] : null; }
export function cursorWorld() {
  if (!cursorS) return null;
  return snapNow ? snapNow.p : V.planePoint(cursorS[0], cursorS[1], lastPoint() ? lastPoint()[2] : S.settings.defaultZ);
}
export function acceptsPoint() { return (S.tool === 'vmove' && !!mvPick) || DIG.has(S.tool) || S.tool === 'identify' || S.tool === 'ppoint' || S.tool === 'mid' || SH.isShapeTool(S.tool); }
export function addPointWorld(p, hasZ = true) {
  const t = S.tool;
  if (t === 'ppoint') { if (!hasZ) { const d = S.project.dtms.find(x => x.visible && !x.solid); if (d) { const z = tinIndexOf(d).zAt(p[0], p[1]); if (z != null) p = [p[0], p[1], z]; } } feedPPick(p.slice(0, 3)); return; }
  if (!hasZ) { const d = S.project.dtms.find(x => x.visible && !x.solid); if (d) { const z = tinIndexOf(d).zAt(p[0], p[1]); if (z != null) p = [p[0], p[1], z]; } }
  if (t === 'identify') {
    const s = V.project(p); idInfo = identifyAt(s[0], s[1]);
    const vz = idInfo.vertex && Math.hypot(idInfo.vertex.p[0] - p[0], idInfo.vertex.p[1] - p[1]) < 1e-3 ? idInfo.vertex.p[2] : null;
    idInfo.p = [p[0], p[1], hasZ ? p[2] : (vz ?? p[2])];
    emit('identify', idInfo); V.render(); return;
  }
  if (SH.isShapeTool(t)) { SH.shapeClick(p.slice(0, 3), { typed: true }); emitDig(); return; }
  if (t === 'vmove' && mvPick) { mvApplyTo(p.slice(0, 3), true, hasZ); return; }
  if (t === 'mid') { midPick({ kind: 'typed', p: [p[0], p[1], +p[2] || 0] }); return; }
  if (!DIG.has(t)) return;
  tmp.push(p.slice(0, 3));
  if (t === 'section' && tmp.length === 2) { S.section = { A: [tmp[0][0], tmp[0][1]], B: [tmp[1][0], tmp[1][1]] }; tmp = []; emit('section'); }
  const s = V.project(p);
  if (s[0] < 0 || s[1] < 0 || s[0] > V.W || s[1] > V.H) { V.ensureOrigin(); V.C = V.toLocal(p); }
  V.render(); emitDig();
}
export function digCount() { return tmp.length; }
// ada operasi yang sedang berjalan pada alat aktif? (dipakai Esc: Esc pertama batalkan operasi, Esc berikutnya kembali ke Pilih)
export function hasTemp() { return !!(TE.hasTemp() || fence || mvPick || tmp.length || joinFirst || midA || cont || drag || odrag || box || lasso || (SH.isShapeTool(S.tool) && SH.shapeCount())); }
export function cancelOp() { const had = hasTemp(); TE.cancel(); if (drag && drag.moved) { /* seret vertex sedang berjalan: biarkan selesai saat dilepas */ } fence = null; trimHover = null; tmp = []; joinFirst = null; midA = null; cont = null; follow = null; odrag = null; box = null; lasso = null; if (mvPick) { mvPick = null; emit('mvpick', null); } if (SH.isShapeTool(S.tool)) SH.resetShape(); emitDig(); emit('mid'); V.render(); return had; }
