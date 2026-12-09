// MineGeo - OFFSET / EXPAND STRING interaktif (UI)
// Bar "Kunci desain" melayang di atas peta: mode (jenjang / berm / jarak / ke elevasi / ke DTM), kemiringan terkunci
// (° / % / H:V, konversi otomatis), preset tersimpan. Klik sisi string → langsung jadi; Enter = ulangi sisi yang sama;
// ketik h12 a65 b6 e120 g8% di baris perintah untuk mengubah nilai; U = batalkan langkah terakhir; Esc = selesai.
import { S, emit, addItem, checkpoint, undo, selItems, setSel, getDTM, isLocked } from './state.js';
import { floatPanel, toast, esc, form } from './ui.js';
import { tinIndexOf } from './view.js';
import * as X from './expand.js';

const LS_CFG = 'mg-expand', LS_PRE = 'mg-expand-presets';
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

export const EX = { open: false, cfg: { ...X.defaultCfg(), ...load(LS_CFG, {}) }, src: null, cursor: null, lastSide: null, steps: [], res: null, preset: '' };
export const HOOKS = { pickPoint: null, cancelPick: null, ensureSel: null, setPreview: null, clearPreview: null, sideOfPoint: null };

const f = (x, d = 3) => (+x).toFixed(d).replace('.', ',');
// sumber dipegang lewat objek; setelah undo / redo (state diganti salinan) dicari ulang lewat id layer & string
function srcOk() {
  const s = EX.src; if (!s || !s.layer || !s.item) return false;
  if (s.layer.items.includes(s.item) && S.project.layers.includes(s.layer)) return true;
  const L = S.project.layers.find(l => l.id === s.layer.id), it = L && L.items.find(i => i.id === s.item.id);
  if (L && it) { EX.src = { layer: L, item: it }; return true; }
  return false;
}
function zAtFor(dtmId) {
  const d = (dtmId !== '' && dtmId != null ? getDTM(+dtmId) : null) || S.project.dtms.find(x => x.visible && !x.solid) || S.project.dtms.find(x => !x.solid);
  if (!d || !d.tris || !d.tris.length) return null;
  const ix = tinIndexOf(d);
  return (x, y) => ix.zAt(x, y);
}
export const userPresets = () => load(LS_PRE, []);
export const allPresets = () => [...X.DEFAULT_PRESETS.map(p => ({ ...p, builtin: true })), ...userPresets()];

// ---------- hitung untuk satu sisi ----------
export function compute(side) {
  if (!srcOk()) return null;
  const c = EX.cfg, it = EX.src.item;
  const ctx = c.mode === 'dtm' ? { zAt: zAtFor(c.dtm) } : {};
  if (c.mode === 'dtm' && !ctx.zAt) return { lines: [], err: 'Belum ada DTM untuk mode "Ke DTM"' };
  const sides = c.both ? [1, -1] : [side];
  const out = { lines: [], err: '', parts: [] };
  for (const sd of sides) { const r = X.expandStep({ pts: it.pts, closed: it.closed }, c, sd, ctx); out.parts.push(r); if (r.err && !out.err) out.err = r.err; out.lines.push(...r.lines); }
  out.r = out.parts[0];
  return out;
}
function preview() {
  if (!EX.open) return;
  if (!srcOk()) { HOOKS.clearPreview?.(); renderInfo(); return; }
  const side = EX.cursor ? HOOKS.sideOfPoint(EX.src.item.pts, EX.src.item.closed, EX.cursor) : EX.lastSide;
  if (!side) { HOOKS.clearPreview?.(); EX.res = null; renderInfo(); return; }
  EX.res = compute(side);
  if (EX.res && EX.res.lines.length) HOOKS.setPreview(EX.res.lines.map(p => ({ type: 'line', closed: EX.src.item.closed, pts: p })), { info: X.describe(EX.cfg) });
  else HOOKS.clearPreview?.();
  renderInfo();
}

// ---------- langkah ----------
function applyStep(side) {
  if (!srcOk()) { toast('String sumber tidak ada lagi — pilih string', 'warn'); return false; }
  const L = EX.src.layer;
  if (isLocked(L)) { toast(`Layer "${L.name}" terkunci`, 'warn'); return false; }
  const r = compute(side);
  if (!r || !r.lines.length) { toast(r?.err || 'Tidak ada hasil', 'warn'); return false; }
  checkpoint();
  const sn = parseInt(EX.cfg.sn, 10) > 0 ? parseInt(EX.cfg.sn, 10) : EX.src.item.sn;
  const made = r.lines.map(pts => ({ layer: L, item: addItem(L, { type: 'line', sn, closed: EX.src.item.closed, pts }) }));
  EX.steps.push({ src: EX.src, mode: EX.cfg.mode, side: EX.lastSide, n: made.length });
  EX.lastSide = side;
  const miss = r.parts.reduce((s, p) => s + (p.misses || 0), 0);
  EX.src = made[made.length - 1];
  const prevMode = EX.cfg.mode;
  EX.cfg.mode = X.nextMode(EX.cfg); saveCfg();
  setSel(made); emit('changed'); emit('selection');
  toast(`${modeLabel(prevMode)}: ${made.length} string dibuat${miss ? ` • ${miss} titik tidak mengenai DTM (dibatasi jarak maks)` : ''}${EX.cfg.mode !== prevMode ? ` • berikutnya: ${modeLabel(EX.cfg.mode)}` : ''}`, miss ? 'warn' : 'ok');
  render();
  return true;
}
function undoStep() {
  const st = EX.steps.pop(); if (!st) { toast('Belum ada langkah', 'warn'); return; }
  if (undo()) { EX.src = st.src; srcOk(); EX.cfg.mode = st.mode; EX.lastSide = st.side; emit('changed'); if (srcOk()) setSel([EX.src]); emit('selection'); render(); toast('Langkah terakhir dibatalkan'); }
}
const modeLabel = (k) => (X.MODES.find(m => m.k === k) || {}).label || k;

// ---------- sesi ----------
export async function start() {
  if (EX.running) { render(); return; }
  let a = selItems().filter(x => x.item.type === 'line' && x.item.pts.length > 1);
  if (!a.length && HOOKS.ensureSel) a = (await HOOKS.ensureSel('Offset / Expand', it => it.type === 'line' && it.pts.length > 1)) || [];
  const s = a[a.length - 1]; if (!s) return;
  EX.src = s; EX.steps = []; EX.lastSide = null; EX.cursor = null; EX.open = true; EX.running = true;
  render();
  try {
    for (;;) {
      if (!srcOk()) { const b = selItems().filter(x => x.item.type === 'line' && x.item.pts.length > 1); if (b.length) EX.src = b[b.length - 1]; else break; }
      const q = await HOOKS.pickPoint(promptText(), (c) => { EX.cursor = c; preview(); }, {
        onEnter: () => (EX.lastSide ? { repeat: true } : { finish: true }),
        onText: (t) => {
          const u = t.trim().toUpperCase();
          if (u === 'U') return { undo: true };
          if (u === 'S' || u === 'SUMBER') return { pickSrc: true };
          const p = X.parseTyped(t, EX.cfg); if (!p) return undefined;
          setCfg(p); return 'keep';
        }
      });
      if (!q || q.finish) break;
      if (q.undo) { undoStep(); continue; }
      if (q.pickSrc) { S.sel = []; const b = HOOKS.ensureSel ? await HOOKS.ensureSel('String sumber', it => it.type === 'line' && it.pts.length > 1) : null; if (b && b.length) { EX.src = b[b.length - 1]; EX.lastSide = null; } render(); continue; }
      const side = q.repeat ? EX.lastSide : (Array.isArray(q) ? HOOKS.sideOfPoint(EX.src.item.pts, EX.src.item.closed, q) : null);
      if (!side) continue;
      if (!q.repeat) EX.cursor = null;
      applyStep(side);
    }
  } finally { EX.running = false; close(); }
}
export function close() {
  EX.open = false; EX.res = null; HOOKS.clearPreview?.();
  document.getElementById('expBar')?.remove();
  if (EX.running) HOOKS.cancelPick?.();
}
function promptText() {
  return `OFFSET  ${modeLabel(EX.cfg.mode)} — klik sisi${EX.lastSide ? ' / Enter = ulangi' : ''} • ketik h12 a65 b6 e120 g8% • U = batal langkah • S = ganti sumber`;
}
function saveCfg() { save(LS_CFG, EX.cfg); }
export function setCfg(p) {
  if (p.unit && p.slope == null && p.unit !== EX.cfg.unit) p.slope = +X.convertSlope(EX.cfg.slope, EX.cfg.unit, p.unit).toFixed(4);
  Object.assign(EX.cfg, p); EX.preset = ''; saveCfg(); render();
}

// ---------- tampilan bar ----------
const chips = (g, cur, list) => `<div class="exseg" data-g="${g}">${list.map(([k, l, t]) => `<button class="chip${String(cur) === String(k) ? ' on' : ''}" data-v="${k}" title="${esc(t || l)}">${l}</button>`).join('')}</div>`;
const num = (k, lbl, v, unit = '', extra = '') => `<label class="exf"><span>${lbl}</span><span class="exin"><input type="number" step="any" data-k="${k}" value="${v ?? ''}" ${extra}>${unit ? `<i>${unit}</i>` : ''}</span></label>`;
function slopeField() {
  const c = EX.cfg;
  return `<label class="exf exslope"><span>Kemiringan lereng <b class="exlock" title="Nilai ini terkunci & dipakai semua langkah sampai diubah">🔒</b></span><span class="exin"><input type="number" step="any" data-k="slope" value="${c.slope}">${chips('unit', c.unit, X.UNITS.map(u => [u.k, u.label, u.k === 'deg' ? 'Derajat dari horizontal' : u.k === 'pct' ? 'Persen (grade) = tinggi / datar × 100' : 'Rasio datar : tegak (mis. 1,5 = 1,5 m datar per 1 m tinggi)']))}</span><small class="muted">= ${X.slopeText(c.slope, c.unit)}</small></label>`;
}
function fieldsHtml() {
  const c = EX.cfg, dtms = S.project.dtms.filter(d => !d.solid);
  const vdir = chips('vdir', c.vdir, [['up', '▲ Naik', 'Lereng naik (mis. dari toe ke crest / timbunan)'], ['down', '▼ Turun', 'Lereng turun (mis. dari crest ke toe / pit)']]);
  switch (c.mode) {
    case 'bench': return `${num('h', 'Tinggi jenjang', c.h, 'm')}${slopeField()}<div class="exf"><span>Arah</span>${vdir}</div>`;
    case 'berm': return `${num('w', 'Lebar berm', c.w, 'm')}<p class="muted small exnote">Berm datar: Z tetap, hanya bergeser horizontal.</p>`;
    case 'dist': return `${num('dist', 'Jarak horizontal', c.dist, 'm')}<div class="exf"><span>Elevasi</span>${chips('zmode', c.zmode, [['flat', 'Datar'], ['slope', 'Ikut lereng'], ['dz', 'ΔZ tetap']])}</div>${c.zmode === 'slope' ? slopeField() + `<div class="exf"><span>Arah</span>${vdir}</div>` : c.zmode === 'dz' ? num('dz', 'ΔZ (negatif = turun)', c.dz, 'm') : ''}`;
    case 'elev': return `${num('elev', 'Elevasi target', c.elev, 'm')}${slopeField()}<p class="muted small exnote">Naik / turun otomatis sesuai elevasi tiap titik.</p>`;
    case 'dtm': return `<label class="exf"><span>Permukaan (DTM)</span><select data-k="dtm"><option value="">${dtms.length ? 'DTM tampil pertama' : '— belum ada DTM —'}</option>${dtms.map(d => `<option value="${d.id}" ${String(c.dtm) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>${slopeField()}${num('maxD', 'Jarak maks', c.maxD, 'm')}`;
  }
  return '';
}
function presetHtml() {
  const list = allPresets();
  return `<div class="exrow expre"><label class="exf exgrow"><span>Preset</span><select data-k="preset"><option value="">— pilih preset —</option>${list.map((p, i) => `<option value="${i}" ${EX.preset === String(i) ? 'selected' : ''}>${esc(p.name)}${p.builtin ? '' : ' ★'}</option>`).join('')}</select></label>
    <button class="chip" data-a="psave" title="Simpan pengaturan sekarang sebagai preset">Simpan preset</button><button class="chip" data-a="pdel" title="Hapus preset buatan sendiri yang dipilih">Hapus</button></div>`;
}
function infoHtml() {
  const c = EX.cfg, r = EX.res;
  let res = '';
  if (r && r.err) res = `<span class="exerr">⚠ ${esc(r.err)}</span>`;
  else if (r && r.r) {
    const p = r.r;
    const dTxt = Math.abs(p.dMax - p.dMin) < 1e-6 ? `${f(p.d)} m` : `${f(p.dMin)} – ${f(p.dMax)} m`;
    const zTxt = Math.abs(p.dzMax - p.dzMin) < 1e-6 ? `${p.dz >= 0 ? '+' : ''}${f(p.dz)} m` : `${f(p.dzMin)} … ${f(p.dzMax)} m`;
    res = `Hasil: geser <b>${dTxt}</b> • ΔZ <b>${zTxt}</b>${p.desc ? ` • deskripsi <b>${p.desc}</b>` : ''}${p.misses ? ` • <span class="exerr">${p.misses} titik tak kena DTM</span>` : ''}`;
  } else res = '<span class="muted">Arahkan kursor ke sisi string untuk melihat pratinjau</span>';
  return `<div class="exdesc">${esc(X.describe(c))}</div><div class="exres">${res}</div>`;
}
function srcHtml() {
  if (!srcOk()) return '<span class="exerr">Belum ada string sumber</span>';
  const it = EX.src.item;
  return `Sumber: <b>string ${it.sn}</b> • ${it.closed ? 'tertutup' : 'terbuka'} • ${it.pts.length} titik • layer ${esc(EX.src.layer.name)}${EX.steps.length ? ` • <b>${EX.steps.length}</b> langkah` : ''}`;
}
function renderInfo() { const el = document.getElementById('expBar'); if (!el) return; const a = el.querySelector('.exinfo'); if (a) a.innerHTML = infoHtml(); const b = el.querySelector('.exsrc'); if (b) b.innerHTML = srcHtml(); }
export function render() {
  if (!EX.open) return;
  const host = document.getElementById('views'); if (!host) return;
  let el = document.getElementById('expBar');
  const fresh = !el;
  if (fresh) {
    el = document.createElement('div'); el.id = 'expBar'; el.className = 'shapepanel expbar';
    host.appendChild(el);
    floatPanel(el, 'expand', { handle: '.sphead', place: () => { const r = host.getBoundingClientRect(); return { x: r.left + Math.max(10, (r.width - 620) / 2), y: r.top + 10 }; } });
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } e.stopPropagation(); });
  }
  const c = EX.cfg, foc = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  el.innerHTML = `<div class="sphead"><b>Offset / Expand string</b><span class="exsrc">${srcHtml()}</span><button class="spx ib" data-a="close" title="Selesai (Esc)">✕</button></div>
  <div class="exbody">
    <div class="exrow">${chips('mode', c.mode, X.MODES.map(m => [m.k, m.short, `${m.label} — ketik ${m.key.toLowerCase()}…`]))}</div>
    <div class="exrow exfields">${fieldsHtml()}</div>
    <div class="exrow exopts">
      <label class="exc" title="Setelah jenjang otomatis lanjut berm, setelah berm lanjut jenjang"><input type="checkbox" data-k="alt" ${c.alt ? 'checked' : ''}> Selang-seling jenjang ⇄ berm</label>
      <label class="exc"><input type="checkbox" data-k="both" ${c.both ? 'checked' : ''}> Kedua sisi</label>
      <label class="exc" title="Jenjang naik → crest, berm → toe (turun: sebaliknya)"><input type="checkbox" data-k="autoDesc" ${c.autoDesc ? 'checked' : ''}> Deskripsi toe / crest otomatis</label>
      <label class="exf exsn"><span>No. string hasil</span><input type="number" data-k="sn" value="${esc(c.sn ?? '')}" placeholder="= sumber"></label>
    </div>
    ${presetHtml()}
    <div class="exinfo">${infoHtml()}</div>
    <div class="exhelp"><b>Klik</b> di sisi string = buat • <b>Enter</b> = ulangi sisi yang sama • ketik <code>h12</code> <code>a65</code> <code>8%</code> <code>1.5h</code> <code>b6</code> <code>e120</code> • <b>U</b> = batalkan langkah • <b>S</b> = ganti string sumber • <b>Esc</b> = selesai</div>
  </div>`;
  if (foc) { const i = el.querySelector(`[data-k="${foc}"]`); if (i) { i.focus(); try { const n = String(i.value).length; i.setSelectionRange?.(n, n); } catch { } } }
  preview();
}
async function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const g = b.closest('.exseg')?.dataset.g;
  if (g) { setCfg({ [g]: b.dataset.v }); return; }
  const a = b.dataset.a;
  if (a === 'close') { close(); return; }
  if (a === 'psave') {
    const v = await form('Simpan preset', [{ key: 'name', label: 'Nama preset', value: X.describe(EX.cfg).slice(0, 48) }], { okText: 'Simpan' });
    const name = v && String(v.name || '').trim(); if (!name) return;
    const { mode, vdir, slope, unit, h, w, dist, zmode, dz, elev, maxD, alt, both, autoDesc } = EX.cfg;
    const list = userPresets().filter(p => p.name !== name); list.push({ name, cfg: { mode, vdir, slope, unit, h, w, dist, zmode, dz, elev, maxD, alt, both, autoDesc } }); save(LS_PRE, list);
    EX.preset = String(allPresets().findIndex(p => p.name === name && !p.builtin)); render(); toast(`Preset "${name}" disimpan`, 'ok'); return;
  }
  if (a === 'pdel') {
    const p = allPresets()[+EX.preset]; if (!p || p.builtin) { toast('Pilih preset buatan sendiri (★) untuk dihapus', 'warn'); return; }
    save(LS_PRE, userPresets().filter(x => x.name !== p.name)); EX.preset = ''; render(); toast(`Preset "${p.name}" dihapus`); return;
  }
}
function val(t) { if (t.type === 'checkbox') return t.checked; if (t.type === 'number') { if (t.value === '') return t.dataset.k === 'sn' ? '' : null; const v = parseFloat(t.value); return isFinite(v) ? v : null; } return t.value; }
function onChange(e) {
  const t = e.target, k = t.dataset.k; if (!k) return;
  if (k === 'preset') { const p = allPresets()[+t.value]; if (p) { Object.assign(EX.cfg, p.cfg); saveCfg(); EX.preset = t.value; render(); toast(`Preset: ${p.name}`); } return; }
  const v = val(t); if (v === null) return;
  EX.cfg[k] = v; EX.preset = ''; saveCfg();
  if (t.type === 'checkbox' || t.tagName === 'SELECT') render(); else { preview(); const sm = t.closest('.exslope')?.querySelector('small'); if (sm) sm.textContent = '= ' + X.slopeText(EX.cfg.slope, EX.cfg.unit); }
}
function onInput(e) { const t = e.target, k = t.dataset.k; if (!k || t.type !== 'number') return; const v = val(t); if (v === null) return; EX.cfg[k] = v; EX.preset = ''; saveCfg(); preview(); const s = t.closest('.exslope')?.querySelector('small'); if (s) s.textContent = '= ' + X.slopeText(EX.cfg.slope, EX.cfg.unit); }
export function onSelection() { if (EX.open && !EX.running) render(); }
