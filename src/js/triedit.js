// MineGeo - edit segitiga solid / DTM secara interaktif:
//  triadd  : klik 3 titik (vertex) solid / DTM → segitiga baru; klik berikutnya membentuk segitiga dengan titik
//            PERTAMA dan titik terakhir (kipas) — klik berurutan di sekeliling lubang untuk menutupnya.
//            Arah segitiga otomatis mengikuti segitiga tetangga.
//  triflip : klik segitiga → balik arah normalnya.
// Objek DTM diganti (bukan diubah isinya) sehingga Ctrl+Z bisa membatalkan.
import { S, emit, checkpoint } from './state.js';
import { toast } from './ui.js';

let V = null;
let pick = [];   // [{ dtm, v, p }]
export function init(view) { V = view; }
export const picks = () => pick;
export const hasTemp = () => pick.length > 0;
export function cancel() { const had = pick.length > 0; pick = []; emit('triedit'); if (V) V.render(); return had; }

const R2 = 14 * 14;
function nearestOnTri(sx, sy, h) {
  let best = null, bd = R2;
  for (let k = 0; k < 3; k++) { const v = h.dtm.tris[3 * h.t + k], p = h.dtm.pts[v], q = V.project(p); const dd = (q[0] - sx) ** 2 + (q[1] - sy) ** 2; if (dd < bd) { bd = dd; best = { dtm: h.dtm, v, p }; } }
  return best;
}
function nearestVertex(sx, sy, only) {
  let best = null, bd = R2;
  const list = only ? [only] : S.project.dtms.filter(d => d.visible && d.tris && d.tris.length);
  for (const d of list) { const P = d.pts; for (let i = 0; i < P.length; i++) { const q = V.project(P[i]); const dd = (q[0] - sx) ** 2 + (q[1] - sy) ** 2; if (dd < bd) { bd = dd; best = { dtm: d, v: i, p: P[i] }; } } }
  return best;
}
function replace(d, tris) {
  const i = S.project.dtms.indexOf(d); if (i < 0) return null;
  const nd = { ...d, tris };
  if (nd.source && nd.source.auto !== false) nd.source = { ...nd.source, auto: false };
  S.project.dtms[i] = nd; return nd;
}

export function clickAdd(sx, sy) {
  if (pick.length && !S.project.dtms.includes(pick[0].dtm)) pick = [];   // DTM sudah berubah (undo / edit lain)
  const only = pick.length ? pick[0].dtm : null;
  const h = V.pickTriangle(sx, sy);
  let hit = h && (!only || h.dtm === only) ? nearestOnTri(sx, sy, h) : null;
  if (!hit) hit = nearestVertex(sx, sy, only);
  if (!hit) { toast(only ? `Klik dekat titik (vertex) milik "${only.name}"` : 'Klik dekat titik (vertex) solid / DTM yang tampil', 'warn'); return; }
  if (pick.some(x => x.v === hit.v)) { toast('Titik ini sudah dipilih — pilih titik lain', 'warn'); return; }
  pick.push(hit);
  if (pick.length === 3) addTriangle();
  emit('triedit'); V.render();
}

function addTriangle() {
  const d = pick[0].dtm; let [a, b, c] = pick.map(x => x.v);
  const T = d.tris;
  // segitiga kembar?
  const key = [a, b, c].sort((x, y) => x - y).join(',');
  for (let i = 0; i < T.length; i += 3) if ([T[i], T[i + 1], T[i + 2]].sort((x, y) => x - y).join(',') === key) { toast('Segitiga ini sudah ada', 'warn'); pick = pick.slice(0, 2); return; }
  // arah: sisi bersama dengan tetangga harus berlawanan arah
  const dir = new Set(); for (let i = 0; i < T.length; i += 3) for (let k = 0; k < 3; k++) dir.add(T[i + k] + '>' + T[i + (k + 1) % 3]);
  const same = [[a, b], [b, c], [c, a]].filter(([p, q]) => dir.has(p + '>' + q)).length, opp = [[a, b], [b, c], [c, a]].filter(([p, q]) => dir.has(q + '>' + p)).length;
  let flip = same > opp;
  if (!same && !opp && !d.solid) {   // permukaan tanpa tetangga: normal menghadap ke atas
    const P = d.pts, A = P[a], B = P[b], C = P[c];
    flip = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) < 0;
  }
  if (flip) { const x = b; b = c; c = x; }
  checkpoint();
  const nd = replace(d, T.concat([a, b, c]));
  if (!nd) { pick = []; return; }
  pick = [pick[0], pick[2]].map(x => ({ ...x, dtm: nd }));   // lanjut: kipas dari titik pertama
  emit('visual'); emit('dtm-changed');
  toast(`Segitiga ditambahkan ke "${nd.name}" — klik titik berikutnya di sekeliling lubang untuk lanjut, Esc / klik kanan = selesai`, 'ok');
}

export function clickFlip(sx, sy) {
  const h = V.pickTriangle(sx, sy);
  if (!h) { toast('Klik tepat pada segitiga solid / DTM', 'warn'); return; }
  const T = h.dtm.tris.slice(), i = 3 * h.t; const x = T[i + 1]; T[i + 1] = T[i + 2]; T[i + 2] = x;
  checkpoint(); const nd = replace(h.dtm, T);
  emit('visual'); emit('dtm-changed');
  if (nd) toast(`Arah segitiga dibalik pada "${nd.name}" (Ctrl+Z untuk batal)`, 'ok');
}

export function drawPreview(ctx, v) {
  if (!pick.length || (S.tool !== 'triadd')) return;
  const Q = pick.map(x => v.project(x.p));
  ctx.save(); ctx.strokeStyle = '#22d3ee'; ctx.fillStyle = 'rgba(34,211,238,.18)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  ctx.beginPath(); Q.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (Q.length > 2) { ctx.closePath(); ctx.fill(); } ctx.stroke();
  ctx.setLineDash([]); ctx.fillStyle = '#22d3ee';
  Q.forEach((q, i) => { ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, 7); ctx.fill(); ctx.fillStyle = '#0b1220'; ctx.font = 'bold 10px sans-serif'; ctx.fillText(String(i + 1), q[0] - 3, q[1] + 3.5); ctx.fillStyle = '#22d3ee'; });
  ctx.restore();
}
