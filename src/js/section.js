// MineGeo - panel penampang (cross section)
import { S } from './state.js';
import { TinIndex, profileDTM, sectionHits, dist2, azimuth, toDMS } from './geom.js';

const DTM_COLORS = ['#10b981', '#f97316', '#3b82f6', '#e11d48', '#a855f7', '#0ea5e9'];
const idxCache = new WeakMap();
const getIdx = (d) => { let i = idxCache.get(d); if (!i) { i = new TinIndex(d); idxCache.set(d, i); } return i; };

function nice(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export function computeSection() {
  const sec = S.section; if (!sec) return null;
  const L = dist2(sec.A, sec.B);
  const dtms = S.project.dtms.filter(d => d.visible).map((d, k) => ({ name: d.name, color: DTM_COLORS[k % DTM_COLORS.length], lines: profileDTM(getIdx(d), sec.A, sec.B, 800) }));
  const hits = [];
  for (const ly of S.project.layers) {
    if (!ly.visible) continue;
    for (const it of ly.items) {
      if (it.type !== 'line') continue;
      for (const h of sectionHits(sec.A, sec.B, it.pts, it.closed)) hits.push({ ch: h[0], z: h[1], color: ly.color, label: `${ly.name}/${it.sn}` });
    }
  }
  return { L, dtms, hits, az: azimuth(sec.A, sec.B) };
}

export function drawSection(canvas, data, colors) {
  const r = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(50, r.width), H = Math.max(50, r.height);
  canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, W, H);
  ctx.font = '11px Segoe UI, sans-serif';
  if (!data) { ctx.fillStyle = colors.text; ctx.fillText('Belum ada garis penampang. Pilih alat Penampang lalu klik titik A dan B di peta.', 16, 24); return; }
  let zmin = Infinity, zmax = -Infinity;
  data.dtms.forEach(d => d.lines.forEach(l => l.forEach(p => { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); })));
  data.hits.forEach(h => { zmin = Math.min(zmin, h.z); zmax = Math.max(zmax, h.z); });
  if (!isFinite(zmin)) { ctx.fillStyle = colors.text; ctx.fillText('Garis penampang tidak memotong DTM atau string yang tampil.', 16, 24); return; }
  if (zmax - zmin < 1) { zmax += 0.5; zmin -= 0.5; }
  const padL = 64, padR = 16, padT = 26, padB = 30;
  const pw = W - padL - padR, ph = H - padT - padB;
  const vex = S.settings.vexag || 1;
  // skala: horizontal = pw/L ; vertikal = sx*vex, tapi dibatasi agar muat
  let sx = pw / data.L, sz = sx * vex;
  const zr = zmax - zmin;
  if (zr * sz > ph) sz = ph / zr;
  const zmid = (zmin + zmax) / 2;
  const X = (ch) => padL + ch * sx;
  const Y = (z) => padT + ph / 2 - (z - zmid) * sz;
  // grid
  ctx.strokeStyle = colors.grid; ctx.fillStyle = colors.gridText; ctx.lineWidth = 1;
  const zs = nice(40 / sz), cs = nice(80 / sx);
  ctx.beginPath();
  const zTop = zmid + (ph / 2) / sz, zBot = zmid - (ph / 2) / sz;
  for (let z = Math.ceil(zBot / zs) * zs; z <= zTop; z += zs) { const y = Math.round(Y(z)) + 0.5; ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.fillText(z.toFixed(zs < 1 ? 1 : 0), 6, y + 4); }
  for (let c = 0; c <= data.L; c += cs) { const x = Math.round(X(c)) + 0.5; ctx.moveTo(x, padT); ctx.lineTo(x, H - padB); ctx.fillText(c.toFixed(0), x - 8, H - 12); }
  ctx.stroke();
  // titik potong string
  ctx.globalAlpha = 0.8;
  data.hits.forEach(h => { ctx.fillStyle = h.color; ctx.beginPath(); ctx.arc(X(h.ch), Y(h.z), 2.5, 0, Math.PI * 2); ctx.fill(); });
  ctx.globalAlpha = 1;
  // profil DTM (di atas titik agar tetap terlihat)
  data.dtms.forEach(d => {
    ctx.strokeStyle = d.color; ctx.lineWidth = 2.2;
    d.lines.forEach(l => { ctx.beginPath(); l.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke(); });
  });
  // legenda
  ctx.font = '11px Segoe UI, sans-serif';
  let lx = padL;
  ctx.fillStyle = colors.text;
  ctx.fillText(`A → B  ${data.L.toFixed(1)} m   Az ${toDMS(data.az)}   VE ${(sz / sx).toFixed(2)}×`, lx, 16);
  lx += 330;
  data.dtms.forEach(d => { ctx.fillStyle = d.color; ctx.fillRect(lx, 8, 14, 3); ctx.fillStyle = colors.text; ctx.fillText(d.name, lx + 18, 16); lx += ctx.measureText(d.name).width + 34; });
  ctx.fillStyle = colors.text; ctx.fillText('A', padL - 4, H - 2); ctx.fillText('B', X(data.L) - 4, H - 2);
}
