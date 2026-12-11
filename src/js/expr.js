// MineGeo - mesin ekspresi kecil (tanpa eval, aman CSP) untuk "Ubah titik dengan ekspresi", tabel atribut, dll.
// Murni (tanpa DOM) → diuji di tests/accuracy.mjs.
// variabel titik: x y z d (deskripsi) i (no. titik) n (jumlah titik) sn jarak (kumulatif) x0 y0 z0 (titik awal) L (panjang string)
// layer (nama layer) xp yp zp (titik sebelumnya) xn yn zn (titik berikutnya) az (azimuth ke titik berikut, °) grade (% dari titik sebelumnya)
// no (nomor urut / increment: mulai + langkah × urutan titik yang diproses) ns (urutan objek 1, 2, …)
export const EXPR_VARS = ['x', 'y', 'z', 'd', 'i', 'n', 'sn', 'jarak', 'x0', 'y0', 'z0', 'L', 'layer', 'xp', 'yp', 'zp', 'xn', 'yn', 'zn', 'az', 'grade', 'no', 'ns'];
export const EXPR_FUN = {
  abs: Math.abs, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, pow: Math.pow, min: Math.min, max: Math.max, PI: Math.PI,
  round: (v, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; },
  sin: (a) => Math.sin(a * Math.PI / 180), cos: (a) => Math.cos(a * Math.PI / 180), tan: (a) => Math.tan(a * Math.PI / 180),
  atan2: (y, x) => Math.atan2(y, x) * 180 / Math.PI,
  upper: (t) => String(t ?? '').toUpperCase(), lower: (t) => String(t ?? '').toLowerCase(), trim: (t) => String(t ?? '').trim(),
  replace: (t, a, b) => String(t ?? '').split(String(a)).join(String(b ?? '')),
  num: (t) => { const v = parseFloat(String(t ?? '').replace(',', '.')); return isFinite(v) ? v : 0; },
  str: (v, d) => d === undefined ? String(v ?? '') : (+v).toFixed(d),
  pad: (v, w = 3) => String(Math.trunc(+v || 0)).padStart(w, '0'),
  // teks
  fmt: (v, d = 2) => (isFinite(+v) ? (+v).toFixed(Math.max(0, Math.min(10, d | 0))) : String(v ?? '')),
  len: (t) => String(t ?? '').length, left: (t, n = 1) => String(t ?? '').slice(0, Math.max(0, n | 0)),
  right: (t, n = 1) => { const s = String(t ?? ''); return (n | 0) > 0 ? s.slice(-(n | 0)) : ''; },
  mid: (t, a = 1, n) => { const s = String(t ?? ''), i = Math.max(0, (a | 0) - 1); return n === undefined ? s.slice(i) : s.slice(i, i + Math.max(0, n | 0)); },
  contains: (t, a) => String(t ?? '').includes(String(a ?? '')), starts: (t, a) => String(t ?? '').startsWith(String(a ?? '')), ends: (t, a) => String(t ?? '').endsWith(String(a ?? '')),
  concat: (...a) => a.map(v => String(v ?? '')).join(''),
  iff: (c, a, b) => (c ? a : b), if: (c, a, b) => (c ? a : b),
  int: (v) => Math.trunc(+v || 0),
  // tambah angka terakhir dalam teks, lebar nol di depan dipertahankan: incnum("P009", 1) → "P010", incnum("BM", 1) → "BM1"
  incnum: (t, k = 1) => { const s = String(t ?? ''), m = /(\d+)(?!.*\d)/.exec(s), a = Math.trunc(+k || 0); if (!m) return s + a; return s.slice(0, m.index) + String(Math.max(0, +m[1] + a)).padStart(m[1].length, '0') + s.slice(m.index + m[1].length); },
};
// parser ekspresi kecil (tanpa eval — aman & sesuai CSP): angka, "teks", variabel, fungsi(...), + - * / % ^,
// perbandingan < > <= >= == !=, && || !, kondisi a ? b : c, kurung
export function compileExpr(src, opt = {}) {
  const VARS = opt.vars || EXPR_VARS, FUN = opt.fn ? { ...EXPR_FUN, ...opt.fn } : EXPR_FUN;
  const FLD = new Map((opt.fields || []).map(f => [String(f).toUpperCase(), f]));
  const t = String(src ?? '').trim(); if (!t) return null;
  const tok = []; let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) { const m = t.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i); if (!m) throw new Error(`angka tidak valid di "${t.slice(i, i + 8)}"`); tok.push({ k: 'n', v: parseFloat(m[0]) }); i += m[0].length; if (/[A-Za-z_]/.test(t[i] || '')) throw new Error('akses ".nama" / angka bernama tidak diizinkan'); continue; }
    if (c === '"' || c === "'") { let j = i + 1, out = ''; while (j < t.length && t[j] !== c) { if (t[j] === '\\' && j + 1 < t.length) { out += t[j + 1]; j += 2; } else out += t[j++]; } if (j >= t.length) throw new Error('teks belum ditutup tanda kutip'); tok.push({ k: 's', v: out }); i = j + 1; continue; }
    if (c === '[' && FLD.size) { const j = t.indexOf(']', i); if (j < 0) throw new Error('nama kolom [..] belum ditutup'); const nm = t.slice(i + 1, j).trim(); if (!FLD.has(nm.toUpperCase())) throw new Error(`kolom "${nm}" tidak ada`); tok.push({ k: 'f', v: FLD.get(nm.toUpperCase()) }); i = j + 1; continue; }
    if (/[A-Za-z_$]/.test(c)) { const m = t.slice(i).match(/^[A-Za-z_$][\w$]*/)[0]; tok.push({ k: 'id', v: m }); i += m.length; continue; }
    const op = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||'].find(o => t.startsWith(o, i)) || ('+-*/%^<>!?:(),'.includes(c) ? c : null);
    if (!op) throw new Error(c === '.' ? 'akses ".nama" tidak diizinkan — pakai fungsi upper(d), replace(d,"a","b"), dll.' : c === '=' ? 'gunakan == untuk perbandingan (tanda = tunggal tidak diizinkan)' : `karakter "${c}" tidak diizinkan`);
    tok.push({ k: 'op', v: op === '===' ? '==' : op === '!==' ? '!=' : op }); i += op.length;
  }
  let p = 0;
  const peek = () => tok[p], isOp = (v) => tok[p] && tok[p].k === 'op' && tok[p].v === v;
  const need = (v) => { if (!isOp(v)) throw new Error(`diharapkan "${v}"${tok[p] ? ` sebelum "${tok[p].v}"` : ' di akhir'}`); p++; };
  const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 7 };
  const bin = (o, A, B) => {
    switch (o) {
      case '||': return (e) => A(e) || B(e); case '&&': return (e) => A(e) && B(e);
      case '==': return (e) => A(e) == B(e); case '!=': return (e) => A(e) != B(e); // eslint-disable-line eqeqeq
      case '<': return (e) => A(e) < B(e); case '>': return (e) => A(e) > B(e); case '<=': return (e) => A(e) <= B(e); case '>=': return (e) => A(e) >= B(e);
      case '+': return (e) => A(e) + B(e); case '-': return (e) => A(e) - B(e); case '*': return (e) => A(e) * B(e);
      case '/': return (e) => A(e) / B(e); case '%': return (e) => A(e) % B(e); case '^': return (e) => Math.pow(A(e), B(e));
    }
  };
  const primary = () => {
    const k = peek(); if (!k) throw new Error('ekspresi belum lengkap');
    if (k.k === 'n' || k.k === 's') { p++; const v = k.v; return () => v; }
    if (k.k === 'f') { p++; const nm = k.v; return (e) => (e.__f ? e.__f[nm] : undefined); }
    if (k.k === 'op' && k.v === '(') { p++; const e = expr(0); need(')'); return e; }
    if (k.k === 'op' && (k.v === '-' || k.v === '+' || k.v === '!')) { p++; const e = unary(); return k.v === '-' ? (x) => -e(x) : k.v === '!' ? (x) => !e(x) : (x) => +e(x); }
    if (k.k === 'id') {
      p++; const name = k.v;
      if (isOp('(')) {
        const fn = Object.hasOwn(FUN, name) ? FUN[name] : null; if (typeof fn !== 'function') throw new Error(`fungsi "${name}" tidak dikenal`);
        p++; const args = []; if (!isOp(')')) { args.push(expr(0)); while (isOp(',')) { p++; args.push(expr(0)); } } need(')');
        return (e) => fn(...args.map(a => a(e)));
      }
      if (VARS.includes(name)) return (e) => e[name];
      if (FLD.has(name.toUpperCase())) { const nm = FLD.get(name.toUpperCase()); return (e) => (e.__f ? e.__f[nm] : undefined); }
      if (name === 'true' || name === 'false') { const v = name === 'true'; return () => v; }
      if (name === 'null' || name === 'NULL') return () => null;
      if (Object.hasOwn(FUN, name) && typeof FUN[name] === 'number') { const v = FUN[name]; return () => v; }
      throw new Error(`nama "${name}" tidak dikenal`);
    }
    throw new Error(`"${k.v}" tidak terduga`);
  };
  const unary = () => primary();
  const expr = (minP) => {
    let L = unary();
    for (;;) {
      const k = peek();
      if (k && k.k === 'op' && k.v === '?' && minP === 0) { p++; const A = expr(0); need(':'); const B = expr(0); const C = L; L = (e) => (C(e) ? A(e) : B(e)); continue; }
      if (!k || k.k !== 'op' || !Object.hasOwn(BIN, k.v)) break;
      const pr = BIN[k.v]; if (pr < minP) break;
      p++; const R = expr(k.v === '^' ? pr : pr + 1); L = bin(k.v, L, R);
    }
    return L;
  };
  const root = expr(0);
  if (p < tok.length) throw new Error(`"${tok[p].v}" tidak terduga`);
  return root;
}

// lingkungan variabel titik ke-k pada string P (lihat EXPR_VARS)
export function pointEnv(P, k, item = {}, layerName = '', cum = null) {
  const n = P.length; if (!cum) { cum = [0]; for (let j = 1; j < n; j++) cum.push(cum[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1])); }
  const p = P[k], pv = P[k - 1], nx = P[k + 1], hd = pv ? Math.hypot(p[0] - pv[0], p[1] - pv[1]) : 0;
  const az = nx ? ((Math.atan2(nx[0] - p[0], nx[1] - p[1]) * 180 / Math.PI) + 360) % 360 : pv ? ((Math.atan2(p[0] - pv[0], p[1] - pv[1]) * 180 / Math.PI) + 360) % 360 : 0;
  return { x: +p[0], y: +p[1], z: +p[2] || 0, d: p[3] || '', i: k + 1, n, sn: item.sn, jarak: cum[k], x0: +P[0][0], y0: +P[0][1], z0: +P[0][2] || 0, L: cum[n - 1],
    layer: layerName || '', xp: pv ? +pv[0] : +p[0], yp: pv ? +pv[1] : +p[1], zp: pv ? +pv[2] || 0 : +p[2] || 0, xn: nx ? +nx[0] : +p[0], yn: nx ? +nx[1] : +p[1], zn: nx ? +nx[2] || 0 : +p[2] || 0,
    az, grade: hd > 1e-9 ? ((+p[2] || 0) - (+pv[2] || 0)) / hd * 100 : 0 };
}
// templat teks: {ekspresi} atau {ekspresi:n} (angka n desimal) diganti nilainya, {{ dan }} = kurung kurawal biasa.
// compile sekali → fungsi env → teks. Galat ekspresi dilempar dengan posisi templatnya.
export function descTemplate(src) {
  const s = String(src ?? ''); if (!/[{}]/.test(s)) return () => s;
  const parts = []; let i = 0, lit = '';
  while (i < s.length) {
    if (s.startsWith('{{', i)) { lit += '{'; i += 2; continue; }
    if (s.startsWith('}}', i)) { lit += '}'; i += 2; continue; }
    if (s[i] === '}') throw new Error('"}" tanpa pasangan "{" — tulis }} untuk kurung kurawal biasa');
    if (s[i] !== '{') { lit += s[i++]; continue; }
    const j = s.indexOf('}', i); if (j < 0) throw new Error('"{" belum ditutup "}"');
    let body = s.slice(i + 1, j), dec = null; const m = /^(.*):(\d+)\s*$/.exec(body); if (m && !/[?]/.test(m[1])) { body = m[1]; dec = +m[2]; }
    if (!body.trim()) throw new Error('isi {} kosong');
    let f; try { f = compileExpr(body); } catch (e) { throw new Error(`{${s.slice(i + 1, j)}}: ${e.message}`); }
    if (lit) { const L = lit; parts.push(() => L); lit = ''; }
    parts.push((e) => { const v = f(e); return dec != null && isFinite(+v) && v !== '' && v !== null ? (+v).toFixed(dec) : String(v ?? ''); });
    i = j + 1;
  }
  if (lit) { const L = lit; parts.push(() => L); }
  return (e) => parts.map(p => p(e)).join('');
}

// Hitung perubahan titik dari ekspresi tanpa menyentuh data asli (dipakai dialog "Ubah titik dengan ekspresi").
// tg: [{ item, idxs?, lname? }]; v: { c, x, y, z (rumus), dm: keep|set|pre|suf|rep|expr, dt (templat), df (cari), d (rumus),
// no0 (mulai, bawaan 1), nostep (langkah, bawaan 1), noreset (mulai ulang tiap objek), order: 'sn' | 'sel' }.
// Nomor urut `no` hanya bertambah untuk titik yang memenuhi kondisi, berurutan menurut objek lalu titik.
export function evalPointEdits(tg, v) {
  const f = {}; for (const k of ['c', 'x', 'y', 'z', 'd']) f[k] = compileExpr(v[k]);
  const dm = v.dm || 'keep'; if (dm !== 'expr') f.d = null;
  const tx = ['set', 'pre', 'suf', 'rep'].includes(dm) ? descTemplate(v.dt) : null;
  const n0 = isFinite(parseFloat(v.no0)) ? parseFloat(v.no0) : 1, st = isFinite(parseFloat(v.nostep)) ? parseFloat(v.nostep) : 1;
  const list = v.order === 'sel' ? tg.slice() : tg.map((t, j) => [t, j]).sort((a, b) => ((+a[0].item.sn || 0) - (+b[0].item.sn || 0)) || a[1] - b[1]).map(a => a[0]);
  const out = []; let changed = 0, sample = null, cnt = 0, used = 0;
  list.forEach((t, oi) => {
    const P = t.item.pts, n = P.length, cum = [0];
    for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    if (v.noreset) cnt = 0;
    const idxs = t.idxs || P.map((_, k) => k), np = P.map(p => p.slice());
    for (const k of idxs) {
      const p = P[k]; if (!p) continue;
      const env = pointEnv(P, k, t.item, t.lname || '', cum); env.no = +(n0 + cnt * st).toFixed(10); env.ns = oi + 1;
      if (f.c && !f.c(env)) continue;
      cnt++; used++;
      const q = np[k];
      for (const [key, j] of [['x', 0], ['y', 1], ['z', 2]]) if (f[key]) { const r = +f[key](env); if (!isFinite(r)) throw new Error(`${key.toUpperCase()} menghasilkan nilai tidak valid pada string ${t.item.sn} titik ${k + 1}`); q[j] = r; }
      let dsc = p[3] || '';
      if (dm === 'set') dsc = tx(env); else if (dm === 'pre') dsc = tx(env) + dsc; else if (dm === 'suf') dsc = dsc + tx(env);
      else if (dm === 'rep' && v.df) dsc = dsc.split(String(v.df)).join(tx(env));
      else if (dm === 'expr' && f.d) { const r = f.d(env); dsc = typeof r === 'number' ? (Number.isInteger(r) ? String(r) : String(+r.toFixed(6))) : String(r ?? ''); }
      if (dm !== 'keep') { q[3] = dsc; if (sample == null) sample = dsc; }
      if (q[0] !== p[0] || q[1] !== p[1] || (+q[2] || 0) !== (+p[2] || 0) || (q[3] || '') !== (p[3] || '')) changed++;
    }
    out.push({ t, np });
  });
  return { out, changed, sample, used };
}
