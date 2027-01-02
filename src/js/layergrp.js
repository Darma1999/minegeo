// Grup layer, pencarian layer, dan nama yang tidak kembar (murni: tanpa DOM, diuji di tests/run-tests.mjs).
// Grup hanya penanda di layer (`ly.grp` = nama grup). Anggota satu grup selalu berurutan di daftar layer, sehingga urutan
// di panel = urutan gambar di peta. Keadaan grup (dilipat, layer yang tadinya tampil) ada di S.project.lygrp.

// ---------- nama ----------
// nama yang belum dipakai di `list`: "DTM Topo" → "DTM Topo (2)" → "DTM Topo (3)"; self = objek itu sendiri (ganti nama)
export function freeName(name, list, self = null) {
  const b = String(name ?? ''), key = (s) => String(s ?? '').trim();
  const used = new Set(); for (const o of list || []) if (o !== self) used.add(key(typeof o === 'string' ? o : o.name));
  if (!used.has(key(b))) return b;
  const m = /^(.*\S) \((\d{1,2})\)$/.exec(key(b)), root = m ? m[1] : key(b);
  let k = 2; while (used.has(`${root} (${k})`)) k++;
  return `${root} (${k})`;
}
// beri nomor pada nama yang kembar (yang pertama tetap) → [{ o, from, to }]
export function fixTwins(list) {
  const out = [], seen = [];
  for (const o of list) {
    const from = o.name, rest = list.filter(x => x !== o);
    if (seen.some(s => String(s).trim() === String(from ?? '').trim())) { o.name = freeName(from, rest); out.push({ o, from, to: o.name }); }
    seen.push(o.name);
  }
  return out;
}

// ---------- susunan ----------
export const grpOf = (l) => (l && typeof l.grp === 'string' && l.grp.trim() ? l.grp : null);
export function groupNames(layers) { const s = new Set(); for (const l of layers) { const g = grpOf(l); if (g) s.add(g); } return [...s]; }
// unit teratas sesuai urutan: { g, ls } untuk grup, { ls: [layer] } untuk layer biasa
export function units(layers) {
  const out = [], by = new Map();
  for (const l of layers) {
    const g = grpOf(l); if (!g) { out.push({ g: null, ls: [l] }); continue; }
    let u = by.get(g); if (!u) { u = { g, ls: [] }; by.set(g, u); out.push(u); } u.ls.push(l);
  }
  return out;
}
const flat = (us) => us.flatMap(u => u.ls);
// anggota satu grup dikumpulkan di tempat anggota pertamanya (urutan lain tetap)
export const gather = (layers) => flat(units(layers));

const shift = (arr, on, how) => {
  const mv = arr.filter(on), rest = arr.filter(x => !on(x)); if (!mv.length) return arr.slice();
  if (how === 'top') return [...mv, ...rest];
  if (how === 'bottom') return [...rest, ...mv];
  const r = arr.slice();
  if (how === 'up') { for (let i = 1; i < r.length; i++) if (on(r[i]) && !on(r[i - 1])) [r[i - 1], r[i]] = [r[i], r[i - 1]]; }
  else if (how === 'down') { for (let i = r.length - 2; i >= 0; i--) if (on(r[i]) && !on(r[i + 1])) [r[i + 1], r[i]] = [r[i], r[i + 1]]; }
  return r;
};
// naik / turun / paling atas / paling bawah: layer di dalam grup bergerak di dalam grupnya; grup yang terpilih seluruhnya bergerak utuh
export function shiftLayers(layers, ids, how) {
  const set = new Set(ids), us = units(layers), whole = (u) => u.ls.every(l => set.has(l.id));
  for (const u of us) if (u.g && !whole(u)) u.ls = shift(u.ls, l => set.has(l.id), how);
  return flat(shift(us, whole, how));
}
// seret: target = { id } atau { g }; pos = 'before' | 'after' | 'into'. Hasil: { list, grp } — grp = grup baru layer yang dipindah
// (undefined = grupnya tetap, yaitu saat seluruh grup dipindah lewat judulnya)
export function dropLayers(layers, ids, target, pos, asGroup = false) {
  const set = new Set(ids), mv = gather(layers).filter(l => set.has(l.id)), rest = gather(layers).filter(l => !set.has(l.id));
  if (!mv.length) return null;
  if (asGroup) {
    const us = units(rest), k = us.findIndex(u => (target.g ? u.g === target.g : u.ls.some(l => l.id === target.id))); if (k < 0) return null;
    us.splice(pos === 'before' ? k : k + 1, 0, { g: null, ls: mv });
    return { list: flat(us), grp: undefined };
  }
  if (target.g) {
    const i = rest.findIndex(l => grpOf(l) === target.g);
    if (pos === 'before') { const us = units(rest), k = us.findIndex(u => u.g === target.g); if (k < 0) return null; us.splice(k, 0, { g: null, ls: mv }); return { list: flat(us), grp: null }; }
    const at = i < 0 ? rest.length : i; return { list: [...rest.slice(0, at), ...mv, ...rest.slice(at)], grp: target.g };
  }
  const i = rest.findIndex(l => l.id === target.id); if (i < 0) return null;
  const at = pos === 'before' ? i : i + 1;
  return { list: [...rest.slice(0, at), ...mv, ...rest.slice(at)], grp: grpOf(rest[i]) };
}
// masukkan ke grup (g) atau keluarkan (g = null) → urutan baru. Grup baru muncul di tempat layer pertama yang dimasukkan;
// layer yang dikeluarkan diletakkan tepat setelah grup asalnya.
export function assignGroup(layers, ids, g) {
  const set = new Set(ids);
  if (g) {
    const had = layers.some(l => grpOf(l) === g && !set.has(l.id));
    for (const l of layers) if (set.has(l.id)) l.grp = g;
    if (!had) return gather(layers);
    const us = units(layers), u = us.find(x => x.g === g); u.ls = [...u.ls.filter(l => !set.has(l.id)), ...u.ls.filter(l => set.has(l.id))];   // anggota baru di bawah anggota lama
    return flat(us);
  }
  const out = [];
  for (const u of units(layers)) { if (!u.g) { out.push(...u.ls); continue; } const o = u.ls.filter(l => set.has(l.id)); for (const l of o) delete l.grp; out.push(...u.ls.filter(l => !set.has(l.id)), ...o); }
  return out;
}
// usulan nama grup dari awalan nama yang sama: PIT_W51, PIT_W52 → "PIT"
export function suggestGroup(names, taken = []) {
  const ns = names.map(n => String(n || '').trim()).filter(Boolean); let p = ns[0] || '';
  for (const n of ns) { let i = 0; while (i < p.length && i < n.length && p[i].toLowerCase() === n[i].toLowerCase()) i++; p = p.slice(0, i); }
  const whole = ns.every(n => n.length === p.length || !/[\p{L}\p{N}]/u.test(n[p.length]) || !/[\p{L}\p{N}]$/u.test(p));
  if (!whole) p = p.replace(/[\p{L}\p{N}]+$/u, '');
  p = p.replace(/[\s_\-–—:.,(]+$/u, '');
  return p.length >= 2 && ns.length > 1 ? freeName(p, taken) : '';
}

// ---------- pencarian ----------
// semua kata harus cocok di nama layer, nama grup, atau nama file (tanpa membedakan huruf besar / kecil, _ dan - dianggap spasi)
const norm = (s) => String(s ?? '').toLowerCase().replace(/[_\-]+/g, ' ');
export function layerMatch(l, q) {
  const ws = norm(q).split(/\s+/).filter(Boolean); if (!ws.length) return true;
  const hay = norm(`${l.name} ${grpOf(l) || ''} ${l.file?.path ? String(l.file.path).split(/[\\/]/).pop() : l.src || ''}`);
  return ws.every(w => hay.includes(w));
}
// baris yang ditampilkan di panel: { g, ls, open, n } judul grup + { l } layer
export function rows(layers, q = '', state = {}) {
  const out = [], find = !!String(q).trim();
  for (const u of units(layers)) {
    const ls = find ? u.ls.filter(l => layerMatch(l, q)) : u.ls; if (!ls.length) continue;
    if (!u.g) { out.push({ l: ls[0] }); continue; }
    const open = find || !state[u.g]?.closed;
    out.push({ g: u.g, ls: u.ls, open, n: ls.length }); if (open) for (const l of ls) out.push({ l, in: u.g });
  }
  return out;
}
// mata grup: sembunyikan semua (ingat yang tadinya tampil) atau tampilkan lagi yang tadinya tampil
export function toggleGroup(ls, st) {
  const vis = ls.filter(l => l.visible);
  if (vis.length) { st.vis = vis.map(l => l.id); for (const l of ls) l.visible = false; return false; }
  const back = ls.filter(l => (st.vis || []).includes(l.id)); delete st.vis;
  for (const l of back.length ? back : ls) l.visible = true;
  return true;
}
