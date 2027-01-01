// MineGeo — Pengolah Foto Udara: POTONG HASIL di tab Ortho (ala Draw Rectangle / Draw Polygon + batas ekspor Metashape).
// Batas digambar di atas ortofoto / DSM (persegi / poligon), masing-masing "sisakan di dalam" atau "buang di dalam"; bagian yang
// akan hilang digelapkan sebelum diterapkan. Hasilnya VERSI POTONG ortofoto, DSM, DTM & awan titik di samping versi utuh (asli ODM
// tidak diubah) — dibuat proses utama dengan GDAL / PDAL ODM (photogram.js cropApply → minegeo_potong.py).
import OC from '../../photogram/odmcore.js';
import { toast, esc } from './ui.js';
import { t as tr, trS, NUM, PLAIN } from './i18n.js';

const nf = (v, d = 0) => (+v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
const fmtArea = (a) => a >= 10000 ? nf(a / 10000, 2) + ' ha' : nf(a, a < 100 ? 1 : 0) + ' m²';
const KIND = { ortho: 'ortofoto', dsm: 'DSM', dtm: 'DTM', laz: 'awan titik' };
const COL = { in: '#22c55e', out: '#fb7185' };

// x: { W, pg, el(id), view() → OrthoViewer | null, hist, setTab(), layer(), setVer('full' | 'cut'), reload(), files(), refresh() }
export function createCrop(x) {
  const { W, pg } = x;
  const C = { on: false, tool: 'rect', m: 'in', L: [], off: [], draft: null, cur: null, hot: null, busy: '', html: '', runKey: '', saveT: 0 };
  const applied = () => (W.files.crop && Object.keys(W.files.crop.items).length ? W.files.crop : null);
  const stale = () => (W.files.crop && W.files.crop.stale) || [];
  const have = () => OC.CROP_KINDS.filter(k => W.files[k]), kinds = () => have().filter(k => !C.off.includes(k)), name = (k) => tr(KIND[k]);
  // perlu diterapkan: batas berubah, ada hasil terpilih yang belum punya versi potong, atau hasil ODM-nya sudah dibuat ulang
  const pending = () => OC.cropSig(C.L) !== (applied() ? applied().sig : '') || (C.L.length > 0 && kinds().some(k => !applied().items[k]));
  const draw = () => { const v = x.view(); if (v) v.render(); };
  const scr = (p) => { const q = x.view().pz.toScreen(p[0], p[1]); return { x: q[0], y: q[1] }; };
  const near = (p, s, d = 9) => { const q = scr(p); return Math.hypot(q.x - s.x, q.y - s.y) <= d; };
  const rectRing = (a, b) => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
  const save = () => { clearTimeout(C.saveT); const id = W.id; C.saveT = setTimeout(() => { if (id) pg.wsSave(id, { crop: { shapes: C.L, off: C.off } }).catch(() => { }); }, 250); };
  const put = (L) => { C.L = L; save(); draw(); render(); x.refresh(); };
  function set(L, label) { const a = C.L, b = OC.cropList(L); if (OC.cropSig(a) === OC.cropSig(b)) { put(b); return; } put(b); x.hist('crop', label, () => put(a), () => put(b)); }
  function add(r, k) {
    const s = OC.cropClean({ m: C.m, k, r }); C.draft = C.cur = null;
    if (!s) { toast(tr('Batas terlalu kecil'), 'warn'); draw(); render(); return; }
    set(C.L.concat([s]), 'tambah batas potong');
  }
  function closePoly() { if (C.draft && C.draft.length >= 3) add(C.draft, 'poly'); }
  function setOn(on) {
    if (on && !['ortho', 'dsm', 'dtm'].some(k => W.files[k])) return;
    C.on = !!on; C.draft = C.cur = null;
    if (on) { if (W.layer === 'none') W.layer = 'ortho'; x.setTab(); }
    const v = x.view(); if (v) v.pz.padR = on ? 350 : 0;
    // versi utuh dipaskan ke ruang di kiri panel; panel ditutup → versi yang dipilih
    Promise.resolve(x.reload()).then(() => { if (!W.closed && x.view()) x.view().fit(); });
    x.refresh(); draw(); render();
  }
  async function apply(restore) {
    if (C.busy) return false;
    restore = restore || !C.L.length;
    C.busy = restore ? tr('Menghapus versi potong…') : tr('Membuat versi potong…'); render();
    let r = null;
    try {
      if (!restore && !kinds().length) throw new Error(tr('Pilih minimal satu hasil untuk dipotong'));
      r = await pg.cropOrtho(W.id, { shapes: C.L, kinds: kinds(), restore });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'gagal');
      if (restore) { if (C.L.length) set([], 'hapus versi potong'); toast(tr('Versi potong dihapus — hasil utuh tidak berubah'), 'ok'); }
      else {
        toast(tr('Versi potong dibuat: {l}. Versi utuh tetap ada — pilih versinya di atas gambar, saat ekspor atau saat memasukkan ke MineGeo.', { l: Object.keys(r.items).map(name).join(', ') }), 'ok');
        if (r.errors && r.errors.length) toast(tr('Sebagian tidak bisa dipotong') + ': ' + r.errors.map(trS).join('; '), 'warn');
      }
    } catch (e) { r = null; toast(tr('Pemotongan gagal') + ': ' + trS(String(e.message || e)), 'error'); }
    C.busy = '';
    if (!W.closed) {
      await x.files();
      // hasilnya langsung diperlihatkan: panel ditutup & tampilan beralih ke versi potong
      if (r && !restore) { x.setVer('cut'); if (C.on) setOn(false); }
      render();
    }
    return !!r;
  }

  // ---------------- alat gambar (dipanggil OrthoViewer; w = E, N; s = piksel layar) ----------------
  const tool = {
    on: () => C.on && !W.isCloud,
    down(w, s) {
      if (C.busy) return null;
      if (C.draft) return null;
      for (let i = C.L.length - 1; i >= 0; i--) { const j = C.L[i].r.findIndex(p => near(p, s)); if (j >= 0) return { t: 'v', i, j, from: C.L }; }
      return C.tool === 'rect' ? { t: 'rect', a: w } : null;
    },
    drag(h, w) {
      if (h.t === 'rect') { C.cur = rectRing(h.a, w); }
      else {
        const s = h.from[h.i], r = s.k === 'rect' ? OC.rectDrag(s.r, h.j, w) : s.r.map((p, j) => j === h.j ? [w[0], w[1]] : p);
        C.L = h.from.map((q, i) => i === h.i ? { ...q, r } : q);
      }
      draw();
    },
    end(h, w, moved) {
      if (h.t === 'rect') { C.cur = null; if (moved) add(rectRing(h.a, w), 'rect'); return; }
      const L = C.L; C.L = h.from; if (moved && L.every(OC.cropClean)) set(L, 'geser batas potong'); else draw();
    },
    click(w, s) {
      if (C.busy || C.tool !== 'poly') return;
      if (!C.draft) C.draft = [];
      if (C.draft.length >= 3 && near(C.draft[0], s, 11)) { closePoly(); return; }
      const l = C.draft[C.draft.length - 1]; if (l && near(l, s, 4)) return;   // klik ganda tidak menambah titik kembar
      C.draft.push([w[0], w[1]]); draw(); render();
    },
    dbl() { closePoly(); },
    move(w) { if (C.draft) { C.cur = w; draw(); } },
    draw(ctx, S, W0, H0) {
      const path = (c, r) => { r.forEach((p, i) => { const q = S(p); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); };
      const live = C.L.concat(C.cur && !C.draft && Array.isArray(C.cur[0]) ? [{ m: C.m, r: C.cur }] : []);
      if (live.length) {
        // bagian yang dibuang digelapkan
        const o = document.createElement('canvas'); o.width = Math.max(1, Math.ceil(W0)); o.height = Math.max(1, Math.ceil(H0)); const c = o.getContext('2d');
        const inn = live.filter(s => s.m !== 'out');
        c.fillStyle = 'rgba(3,7,18,.68)';
        if (inn.length) { c.fillRect(0, 0, o.width, o.height); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; for (const s of inn) { c.beginPath(); path(c, s.r); c.fill('evenodd'); } }
        for (const s of live) if (s.m === 'out') { c.beginPath(); path(c, s.r); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fill('evenodd'); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(60,7,18,.72)'; c.fill('evenodd'); }
        ctx.drawImage(o, 0, 0, W0, H0);
      }
      ctx.save(); ctx.lineJoin = 'round'; ctx.font = 'bold 12px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      live.forEach((s, i) => {
        ctx.beginPath(); path(ctx, s.r); ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = COL[s.m]; ctx.lineWidth = 2; ctx.stroke();
        for (const p of s.r) { const q = S(p); ctx.fillStyle = '#fff'; ctx.strokeStyle = COL[s.m]; ctx.beginPath(); ctx.rect(q[0] - 4, q[1] - 4, 8, 8); ctx.fill(); ctx.stroke(); }
        const q = S(s.r[0]); ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(String(i + 1), q[0] - 11, q[1] - 8); ctx.fillStyle = COL[s.m]; ctx.fillText(String(i + 1), q[0] - 11, q[1] - 8);
      });
      if (C.draft) {
        const P = C.draft.concat(C.cur && !Array.isArray(C.cur[0]) ? [C.cur] : []);
        ctx.beginPath(); P.forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = COL[C.m]; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
        C.draft.forEach((p, i) => { const q = S(p); ctx.fillStyle = i ? '#fff' : '#facc15'; ctx.beginPath(); ctx.arc(q[0], q[1], i ? 4 : 6, 0, 7); ctx.fill(); ctx.stroke(); });
      }
      ctx.restore();
    }
  };

  // ---------------- panel ----------------
  function render() {
    const b = x.el('wsCropBar'); if (!b) return;
    if (!tool.on() || W.ctab !== 'ortho') { b.classList.remove('on'); b.innerHTML = ''; C.html = ''; return; }
    const a = applied(), run = W.p && W.p.cropRun && W.p.cropRun.state === 'berjalan' ? W.p.cropRun : null, busy = C.busy || (run ? tr('Membuat versi potong…') : '');
    const odm = W.p && ['berjalan', 'menyiapkan'].includes(W.p.status), pend = pending(), dis = (c) => c ? 'disabled' : '';
    const T = (k, l, i) => `<button class="btn sm ${C.tool === k ? 'primary' : ''}" data-w="croptool" data-t="${k}">${i} ${esc(l)}</button>`;
    const M = (k, l) => `<button class="${C.m === k ? 'on' : ''}" data-w="cropm" data-t="${k}">${esc(l)}</button>`;
    const it = (k) => { const q = a.items[k]; return q ? `✓ ${name(k)}: ${q.n != null ? tr('{n} titik', { n: nf(q.n) }) : tr('{w} × {h} piksel · {a}', { w: nf(q.w), h: nf(q.h), a: fmtArea(q.area) })}` : ''; };
    const st = [a ? OC.CROP_KINDS.map(it).filter(Boolean).map(esc).join('<br>') : stale().length ? '' : esc(tr('Belum ada versi potong')), stale().length ? '⚠ ' + esc(tr('ODM membuat hasil baru ({l}) — terapkan lagi potongannya', { l: stale().map(name).join(', ') })) : ''].filter(Boolean).join('<br>');
    const ks = have().map(k => `<label class="ws-ck"><input type="checkbox" data-w="cropkind" data-k="${k}" ${C.off.includes(k) ? '' : 'checked'} ${dis(busy)}> ${esc(name(k))}</label>`).join('');
    const hint = C.draft ? tr('Klik = tambah titik · klik titik pertama / klik ganda / Enter = tutup · Backspace = hapus titik terakhir · Esc = batal')
      : C.tool === 'rect' ? tr('Seret = gambar persegi · seret titik sudut = ubah · roda = zoom · tombol tengah = geser') : tr('Klik titik-titik batas · seret titik = ubah · seret peta = geser · roda = zoom');
    const html = `<div class="ws-pch"><b>✂ ${esc(tr('Potong hasil'))}</b><button class="ib" data-w="cropdone" title="${esc(tr('Selesai memotong'))}">✕</button></div>
      <div class="ws-pct">${M('in', tr('Sisakan di dalam'))}${M('out', tr('Buang di dalam'))}</div>
      <div class="ws-pcr">${T('rect', tr('Persegi'), '▭')}${T('poly', tr('Poligon'), '⬠')}${C.draft ? `<button class="btn sm" data-w="cropclose" ${dis(C.draft.length < 3)}>${esc(tr('Tutup poligon'))}</button>` : ''}</div>
      ${C.L.length ? `<div class="ws-crl">${C.L.map((s, i) => `<div><i style="background:${COL[s.m]}"></i><span>${i + 1}. ${esc(s.m === 'out' ? tr('Buang') : tr('Sisakan'))} · ${esc(fmtArea(OC.ringArea(s.r)))}</span><button class="ib" data-w="croprm" data-i="${i}" title="${esc(tr('Hapus batas ini'))}" ${dis(busy)}>✕</button></div>`).join('')}</div>` : `<div class="ws-pcs">${esc(tr('Belum ada batas — gambar persegi atau poligon di atas gambar'))}</div>`}
      <div class="ws-pcr ws-crk"><span>${esc(tr('Yang dipotong'))}:</span>${ks}</div>
      <div class="ws-pcs ${a && !pend ? 'ok' : pend && C.L.length ? 'warn' : ''}">${st}${pend && a && !stale().length ? '<br>⚠ ' + esc(tr('Perubahan belum diterapkan')) : ''}</div>
      <div class="ws-pcr"><button class="btn sm ${pend ? 'primary' : ''}" data-w="cropapply" ${dis(!pend || (!C.L.length && !a) || busy || odm || C.draft)}>${esc(tr('Buat versi potong'))}</button><button class="btn sm" data-w="croprestore" ${dis(!W.files.crop || busy || odm)}>${esc(tr('Hapus versi potong'))}</button></div>
      ${busy ? `<div class="ws-pcs busy">⏳ ${esc(busy)}</div>${run && run.pct ? `<div class="pg-bar sm"><i style="width:${+run.pct}%"></i></div>` : ''}` : odm ? `<div class="ws-pcs">${esc(tr('Tunggu pengolahan selesai'))}</div>` : ''}
      <div class="ws-pchint">${esc(hint)}<br>${esc(tr('Hasil utuh dari ODM tidak pernah diubah.'))}</div>`;
    b.classList.add('on');
    if (html !== C.html) { C.html = html; b.innerHTML = html; }
  }
  return {
    on: tool.on, tool, render, setOn, apply, set, state: () => ({ on: C.on, tool: C.tool, m: C.m, L: C.L, off: C.off, draft: C.draft ? C.draft.length : 0, busy: C.busy, applied: applied(), stale: stale().length > 0, pending: pending() }),
    load(d) { clearTimeout(C.saveT); Object.assign(C, { on: false, L: OC.cropList(d && d.shapes), off: (d && d.off) || [], draft: null, cur: null, busy: '', html: '', runKey: '' }); render(); },
    // pekerjaan selesai / berjalan (juga bila jendela foto dimuat ulang di tengah pemotongan)
    update(p) { const r = p.cropRun, k = r ? r.state + r.at : ''; if (k !== C.runKey) { const was = C.runKey; C.runKey = k; if (was && r && r.state !== 'berjalan' && !C.busy) x.files(); } render(); },
    treeNote(k) { const a = applied(); return a && a.items[k] ? ' · ✂ ' + esc(tr('utuh + potong')) : stale().includes(k) ? ' · ' + esc(tr('potongan perlu diterapkan lagi')) : ''; },
    setKind(k, on) { C.off = C.off.filter(q => q !== k).concat(on ? [] : [k]); save(); render(); },
    action(a, w) {
      if (a === 'crop') setOn(!C.on);
      else if (a === 'cropdone') setOn(false);
      else if (a === 'croptool') { C.tool = w.dataset.t; C.draft = C.cur = null; draw(); render(); }
      else if (a === 'cropm') { C.m = w.dataset.t; draw(); render(); }
      else if (a === 'cropclose') closePoly();
      else if (a === 'croprm') set(C.L.filter((_, i) => i !== +w.dataset.i), 'hapus batas potong');
      else if (a === 'cropapply') apply(false);
      else if (a === 'croprestore') apply(true);
      else return false;
      return true;
    },
    key(e) {
      if (!tool.on() || W.ctab !== 'ortho') return false;
      if (C.draft && e.key === 'Enter') { closePoly(); return true; }
      if (C.draft && (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')))) { C.draft.pop(); if (!C.draft.length) C.draft = null; draw(); render(); return true; }
      if (e.key === 'Escape') { if (C.draft) { C.draft = C.cur = null; draw(); render(); } else setOn(false); return true; }
      return false;
    }
  };
}
