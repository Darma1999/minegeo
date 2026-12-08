// MineGeo - PENCARIAN TABEL (murni, tanpa DOM; dipakai tabel atribut & diuji di tests/accuracy.mjs).
// Sintaks kotak "Cari":
//   teks           → baris yang salah satu nilainya MENGANDUNG teks (huruf besar/kecil diabaikan)
//   "teks persis"  → nilai sama persis (tanpa tanda kutip)
//   >100  >=100  <5  <=5  =12  <>0 / !=0   → banding angka (pakai titik atau koma desimal)
//   100..200       → rentang angka (inklusif)
//   kolom:syarat   → hanya di kolom itu, mis. z:>550  desc:BM  sn:5..10  NAMA:"PIT A"
//   beberapa syarat dipisah spasi → semuanya harus terpenuhi (DAN); pisah dengan " | " → salah satu (ATAU)
const num = (s) => { const t = String(s).trim().replace(',', '.'); return t !== '' && isFinite(+t) ? +t : null; };
const asNum = (v) => typeof v === 'number' ? (isFinite(v) ? v : null) : v === null || v === undefined || v === '' ? null : num(v);

function parseCond(src) {
  let col = null, s = src.trim();
  const m = s.match(/^([A-Za-z_$][\w$]*)\s*:\s*(.+)$/);
  if (m) { col = m[1].toUpperCase(); s = m[2].trim(); }
  let r;
  if ((r = s.match(/^"(.*)"$/))) return { col, op: 'eq', v: r[1].toUpperCase() };
  if ((r = s.match(/^(-?[\d.,]+)\s*\.\.\s*(-?[\d.,]+)$/))) { const a = num(r[1]), b = num(r[2]); if (a !== null && b !== null) return { col, op: 'rng', a: Math.min(a, b), b: Math.max(a, b) }; }
  if ((r = s.match(/^(>=|<=|<>|!=|>|<|=)\s*(.+)$/))) {
    const v = num(r[2]); const op = r[1] === '!=' ? '<>' : r[1];
    if (v !== null) return { col, op, n: v };
    if (op === '=') return { col, op: 'eq', v: r[2].trim().toUpperCase() };
    if (op === '<>') return { col, op: 'neq', v: r[2].trim().toUpperCase() };
  }
  return { col, op: 'has', v: s.toUpperCase() };
}

// kompilasi kueri → fungsi (row) => boolean; row = { KOLOM_HURUF_BESAR: nilai, ... }
export function compileQuery(q) {
  const src = String(q ?? '').trim(); if (!src) return () => true;
  const ors = src.split(/\s+\|\s+/).map(part => (part.match(/(?:[^\s"]+:)?"[^"]*"|\S+/g) || []).map(parseCond));
  const test = (c, v) => {
    if (c.op === 'has') return String(v ?? '').toUpperCase().includes(c.v);
    if (c.op === 'eq') { const n = asNum(v), cv = num(c.v); return n !== null && cv !== null ? n === cv : String(v ?? '').toUpperCase() === c.v; }
    if (c.op === 'neq') return String(v ?? '').toUpperCase() !== c.v;
    const n = asNum(v); if (n === null) return false;
    if (c.op === 'rng') return n >= c.a - 1e-9 && n <= c.b + 1e-9;
    switch (c.op) { case '>': return n > c.n; case '>=': return n >= c.n - 1e-9; case '<': return n < c.n; case '<=': return n <= c.n + 1e-9; case '=': return Math.abs(n - c.n) < 1e-9; case '<>': return Math.abs(n - c.n) >= 1e-9; }
    return false;
  };
  const one = (c, row) => {
    if (c.col) { const k = Object.keys(row).find(x => x === c.col || x === '$' + c.col); return k !== undefined && test(c, row[k]); }
    // tanpa nama kolom: banding angka hanya pada kolom angka, teks pada semua kolom
    return Object.values(row).some(v => test(c, v));
  };
  return (row) => ors.some(and => and.every(c => one(c, row)));
}

// rentang nomor string: "1-5, 8, 10..20, >100, <=3" → fungsi (sn) => boolean (null bila teks tidak valid)
export function parseSnRange(src) {
  const parts = String(src ?? '').replace(/\s*(\.\.|–|-(?=\s*\d))\s*/g, (m, op, off, str) => (off > 0 && /\d\s*$/.test(str.slice(0, off)) ? op : m.trim())).replace(/(>=|<=|>|<)\s+/g, '$1').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  const T = [];
  for (const p of parts) {
    let m;
    if ((m = p.match(/^(-?\d+(?:\.\d+)?)\s*(?:-|\.\.|–|s\/d|sd)\s*(-?\d+(?:\.\d+)?)$/i))) { const a = +m[1], b = +m[2]; T.push(n => n >= Math.min(a, b) && n <= Math.max(a, b)); }
    else if ((m = p.match(/^(>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/))) { const v = +m[2], op = m[1]; T.push(n => op === '>' ? n > v : op === '<' ? n < v : op === '>=' ? n >= v : n <= v); }
    else if (/^-?\d+(?:\.\d+)?$/.test(p)) { const v = +p; T.push(n => n === v); }
    else return null;
  }
  return (sn) => { const n = +sn; return isFinite(n) && T.some(t => t(n)); };
}
