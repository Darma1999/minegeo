// MineGeo - tampilan plan 2D (canvas)
import { S, extent } from './state.js';
import { rampColor, bboxOf } from './geom.js';

const dtmCache = new WeakMap();

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export class View2D {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.cx = 0; this.cy = 0; this.scale = 1;
    this.overlay = null;
    this.cursor = null;
    this.colors = {};
    this.pending = false;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }
  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const g = (n) => cs.getPropertyValue(n).trim();
    this.colors = {
      bg: g('--canvas-bg'), grid: g('--grid'), gridText: g('--grid-text'),
      sel: g('--sel'), text: g('--text'), accent: g('--accent'), overlay: g('--overlay')
    };
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height); this.dpr = dpr;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    this.draw();
  }
  w2s(x, y) { return [this.W / 2 + (x - this.cx) * this.scale, this.H / 2 - (y - this.cy) * this.scale]; }
  s2w(px, py) { return [this.cx + (px - this.W / 2) / this.scale, this.cy - (py - this.H / 2) / this.scale]; }
  fit(b) {
    b = b || extent(true);
    if (!b) { this.cx = 0; this.cy = 0; this.scale = 1; this.draw(); return; }
    const w = Math.max(b[2] - b[0], 1), h = Math.max(b[3] - b[1], 1);
    this.cx = (b[0] + b[2]) / 2; this.cy = (b[1] + b[3]) / 2;
    this.scale = Math.min(this.W / w, this.H / h) * 0.88;
    this.draw();
  }
  zoomAt(px, py, f) {
    const [wx, wy] = this.s2w(px, py);
    this.scale = Math.min(1e6, Math.max(1e-5, this.scale * f));
    this.cx = wx - (px - this.W / 2) / this.scale;
    this.cy = wy + (py - this.H / 2) / this.scale;
    this.draw();
  }
  pan(dx, dy) { this.cx -= dx / this.scale; this.cy += dy / this.scale; this.draw(); }
  invalidateDTM(d) { dtmCache.delete(d); }

  request() {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => { this.pending = false; this.draw(); });
  }

  dtmPaths(d) {
    let c = dtmCache.get(d);
    if (c) return c;
    const bb = bboxOf(d.pts); const ox = bb[0], oy = bb[1];
    const zr = (bb[5] - bb[4]) || 1;
    const BINS = 40;
    const bins = Array.from({ length: BINS }, () => new Path2D());
    const wire = new Path2D();
    const P = d.pts, T = d.tris;
    for (let i = 0; i < T.length; i += 3) {
      const A = P[T[i]], B = P[T[i + 1]], C = P[T[i + 2]];
      const t = ((A[2] + B[2] + C[2]) / 3 - bb[4]) / zr;
      const k = Math.min(BINS - 1, Math.floor(t * BINS));
      const p = bins[k];
      p.moveTo(A[0] - ox, A[1] - oy); p.lineTo(B[0] - ox, B[1] - oy); p.lineTo(C[0] - ox, C[1] - oy); p.closePath();
      wire.moveTo(A[0] - ox, A[1] - oy); wire.lineTo(B[0] - ox, B[1] - oy); wire.lineTo(C[0] - ox, C[1] - oy); wire.closePath();
    }
    const colors = bins.map((_, k) => { const c = rampColor((k + 0.5) / BINS); return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; });
    c = { ox, oy, bins, colors, wire, bb };
    dtmCache.set(d, c);
    return c;
  }

  draw() {
    const ctx = this.ctx, dpr = this.dpr;
    if (!this.colors.bg) this.readTheme();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.colors.bg; ctx.fillRect(0, 0, this.W, this.H);

    // ---- DTM ----
    for (const d of S.project.dtms) {
      if (!d.visible) continue;
      const c = this.dtmPaths(d);
      const [sx, sy] = this.w2s(c.ox, c.oy);
      ctx.setTransform(dpr * this.scale, 0, 0, -dpr * this.scale, dpr * sx, dpr * sy);
      if (d.mode !== 'wire') {
        ctx.globalAlpha = 0.55;
        c.bins.forEach((p, k) => { ctx.fillStyle = c.colors[k]; ctx.fill(p); });
        ctx.globalAlpha = 1;
      }
      if (d.mode !== 'fill') {
        ctx.lineWidth = 0.7 / this.scale;
        ctx.strokeStyle = d.mode === 'wire' ? this.colors.accent : 'rgba(255,255,255,0.35)';
        ctx.stroke(c.wire);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    if (S.settings.grid) this.drawGrid();

    // ---- layer & string ----
    const sel = S.sel;
    let labelBudget = 3000;
    for (const ly of S.project.layers) {
      if (!ly.visible) continue;
      ctx.strokeStyle = ly.color; ctx.fillStyle = ly.color; ctx.lineWidth = 1.4;
      for (const it of ly.items) {
        const isSel = sel && sel.itemId === it.id;
        if (it.type === 'points') {
          for (const p of it.pts) {
            const [x, y] = this.w2s(p[0], p[1]);
            if (x < -10 || y < -10 || x > this.W + 10 || y > this.H + 10) continue;
            ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
          }
        } else {
          ctx.beginPath();
          it.pts.forEach((p, i) => { const [x, y] = this.w2s(p[0], p[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
          if (it.closed) ctx.closePath();
          ctx.stroke();
        }
        if (isSel) {
          ctx.save();
          ctx.strokeStyle = this.colors.sel; ctx.fillStyle = this.colors.sel; ctx.lineWidth = 3;
          if (it.type !== 'points') {
            ctx.beginPath();
            it.pts.forEach((p, i) => { const [x, y] = this.w2s(p[0], p[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
            if (it.closed) ctx.closePath();
            ctx.stroke();
          }
          for (const p of it.pts) { const [x, y] = this.w2s(p[0], p[1]); ctx.strokeRect(x - 4, y - 4, 8, 8); }
          if (it.pts.length) { const [x, y] = this.w2s(it.pts[0][0], it.pts[0][1]); ctx.fillRect(x - 4, y - 4, 8, 8); }
          ctx.restore();
          ctx.strokeStyle = ly.color; ctx.fillStyle = ly.color; ctx.lineWidth = 1.4;
        }
        // label
        if (S.settings.labels && labelBudget > 0) {
          ctx.save();
          ctx.font = '11px Segoe UI, sans-serif'; ctx.fillStyle = this.colors.text;
          if (it.type === 'points') {
            for (const p of it.pts) {
              const [x, y] = this.w2s(p[0], p[1]);
              if (x < 0 || y < 0 || x > this.W || y > this.H) continue;
              if (--labelBudget < 0) break;
              ctx.fillText(`${p[3] ? p[3] + ' ' : ''}${(+p[2]).toFixed(2)}`, x + 5, y - 4);
            }
          } else if (it.pts.length) {
            const p = it.pts[Math.floor(it.pts.length / 2)];
            const [x, y] = this.w2s(p[0], p[1]);
            if (x > 0 && y > 0 && x < this.W && y < this.H) { labelBudget--; ctx.fillText((+p[2]).toFixed(1), x + 4, y - 4); }
          }
          ctx.restore();
        }
      }
    }

    // ---- section line ----
    if (S.section) {
      const [ax, ay] = this.w2s(...S.section.A), [bx, by] = this.w2s(...S.section.B);
      ctx.save(); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#f43f5e'; ctx.font = 'bold 13px Segoe UI, sans-serif';
      ctx.fillText('A', ax + 6, ay - 6); ctx.fillText('B', bx + 6, by - 6);
      ctx.restore();
    }

    if (this.overlay) { ctx.save(); this.overlay(ctx, this); ctx.restore(); }
    this.drawDecor();
  }

  drawGrid() {
    const ctx = this.ctx;
    const step = niceStep(110 / this.scale);
    const [x0, y1] = this.s2w(0, 0), [x1, y0] = this.s2w(this.W, this.H);
    ctx.save();
    ctx.strokeStyle = this.colors.grid; ctx.lineWidth = 1;
    ctx.fillStyle = this.colors.gridText; ctx.font = '10px Consolas, monospace';
    ctx.beginPath();
    const dec = step < 1 ? Math.min(4, Math.ceil(-Math.log10(step))) : 0;
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      const [sx] = this.w2s(x, 0); ctx.moveTo(Math.round(sx) + 0.5, 0); ctx.lineTo(Math.round(sx) + 0.5, this.H);
    }
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const [, sy] = this.w2s(0, y); ctx.moveTo(0, Math.round(sy) + 0.5); ctx.lineTo(this.W, Math.round(sy) + 0.5);
    }
    ctx.stroke();
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      const [sx] = this.w2s(x, 0); ctx.fillText('E ' + x.toFixed(dec), sx + 3, this.H - 6);
    }
    ctx.save();
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const [, sy] = this.w2s(0, y);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.translate(12, sy - 3); ctx.rotate(-Math.PI / 2); ctx.fillText('N ' + y.toFixed(dec), 0, 0);
    }
    ctx.restore();
    ctx.restore();
  }

  drawDecor() {
    const ctx = this.ctx;
    // panah utara
    ctx.save();
    const nx = this.W - 34, ny = 42;
    ctx.fillStyle = this.colors.accent; ctx.strokeStyle = this.colors.text; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(nx, ny - 20); ctx.lineTo(nx + 9, ny + 10); ctx.lineTo(nx, ny + 4); ctx.lineTo(nx - 9, ny + 10); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this.colors.text; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('U', nx, ny + 26);
    // skala
    const target = 120 / this.scale; const st = niceStep(target);
    const px = st * this.scale; const x = 18, y = this.H - 30;
    ctx.fillStyle = this.colors.overlay; ctx.fillRect(x - 6, y - 18, px + 12, 28);
    ctx.strokeStyle = this.colors.text; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 2); ctx.lineTo(x + px, y + 2); ctx.lineTo(x + px, y - 4); ctx.stroke();
    ctx.fillStyle = this.colors.text; ctx.font = '11px Segoe UI, sans-serif';
    ctx.fillText(st >= 1000 ? (st / 1000) + ' km' : st + ' m', x + px / 2, y - 7);
    ctx.restore();
  }
}
