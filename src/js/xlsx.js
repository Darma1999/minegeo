// MineGeo — baca & tulis Excel (.xlsx) sederhana tanpa pustaka luar. Dipakai templat lapangan dan laporan survey.
// tulis: writeXlsx([{ name, rows: [[sel…]…], cols: [lebar…], merges: ['A1:C1'], freeze: 'A3', valid: [{ ref, list }] }]) → Uint8Array
//   sel = teks | angka | { v, s, f } — s: gaya (lihat STYLE), f: rumus
// baca: await readXlsx(bytes) → [{ name, rows: [[nilai…]…] }]
const X = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const enc = new TextEncoder(), dec = new TextDecoder();
export const colName = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const colIdx = (s) => { let n = 0; for (const c of s) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zipStore(files) {
  const P = [], C = []; let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = typeof text === 'string' ? enc.encode(text) : text, crc = crc32(d), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    P.push(new Uint8Array(h.buffer), n, d); C.push(new Uint8Array(c.buffer), n); off += 30 + n.length + d.length;
  }
  const cs = C.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  const all = [...P, ...C, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out;
}
async function inflate(b) { const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
export async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = -1; for (let i = b.length - 22; i >= 0 && i > b.length - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Berkas ini bukan Excel .xlsx yang utuh'); const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const out = {}; let tot = 0;
  for (let i = 0; i < n; i++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('Berkas ini bukan Excel .xlsx yang utuh'); const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!/\.(xml|rels)$/i.test(name)) continue; tot += us; if (tot > 4e8) throw new Error('Berkas Excel terlalu besar'); const st = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), d = b.subarray(st, st + cs); out[name.replace(/^\//, '')] = dec.decode(m === 0 ? d : await inflate(d));
  }
  return out;
}
// ---------- gaya ----------
const FMT = { d0: '0', d1: '0.0', d2: '0.00', d3: '0.000', d4: '0.0000', d5: '0.00000', d6: '0.000000' };
export const STYLE = ['def', 'title', 'sub', 'head', 'cell', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'in', 'in0', 'in3', 'calc', 'calc1', 'ok', 'warn', 'bad', 'bold', 'grey', 'note', 'calc6'];
const stylesXml = () => {
  const nf = Object.entries(FMT).map(([k, f], i) => [k, 164 + i, f]), id = (k) => (nf.find(x => x[0] === k) || [0, 0])[1];
  const fonts = ['<font><sz val="10"/><name val="Arial"/></font>', '<font><b/><sz val="14"/><color rgb="FF0F3D5E"/><name val="Arial"/></font>', '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>', '<font><b/><sz val="10"/><name val="Arial"/></font>', '<font><i/><sz val="9"/><color rgb="FF666666"/><name val="Arial"/></font>'];
  const fc = ['FF0F4C75', 'FFFFF8DC', 'FFEAF2F8', 'FFD5F5E3', 'FFFDEBD0', 'FFF5B7B1', 'FFEEEEEE'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', ...fc.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/></patternFill></fill>`)];
  const X1 = (n, f, fl, b, al = '') => `<xf numFmtId="${n}" fontId="${f}" fillId="${fl}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ` applyAlignment="1">${al}</xf>` : '/>'}`, mid = '<alignment horizontal="center" vertical="center" wrapText="1"/>';
  const S = { def: X1(0, 0, 0, 0), title: X1(0, 1, 0, 0), sub: X1(0, 4, 0, 0), head: X1(0, 2, 2, 1, mid), cell: X1(0, 0, 0, 1), in: X1(0, 0, 3, 1), in0: X1(id('d0'), 0, 3, 1), in3: X1(id('d3'), 0, 3, 1), calc: X1(id('d4'), 0, 4, 1), calc1: X1(id('d1'), 0, 4, 1), calc6: X1(id('d6'), 0, 4, 1), ok: X1(0, 3, 5, 1), warn: X1(0, 3, 6, 1), bad: X1(0, 3, 7, 1), bold: X1(0, 3, 0, 0), grey: X1(0, 0, 8, 1), note: X1(0, 0, 0, 0, '<alignment vertical="top" wrapText="1"/>') };
  for (const k in FMT) S[k] = X1(id(k), 0, 0, 1);
  const bd = ['left', 'right', 'top', 'bottom'].map(k => `<${k} style="thin"><color rgb="FF9AA5B1"/></${k}>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${nf.length}">${nf.map(([, i, f]) => `<numFmt numFmtId="${i}" formatCode="${f}"/>`).join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${bd}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${STYLE.length}">${STYLE.map(k => S[k]).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
};
const sheetXml = (sh) => {
  const R = sh.rows.map((row, r) => { const c = (row || []).map((q, i) => { if (q == null || q === '') return ''; const o = typeof q === 'object' ? q : { v: q }, s = Math.max(0, STYLE.indexOf(o.s || 'def')), ref = colName(i) + (r + 1), v = o.v; if (o.f) return `<c r="${ref}" s="${s}"${typeof v === 'string' && v ? ' t="str"' : ''}><f${o.arr ? ` t="array" ref="${o.arr}"` : ''}>${X(o.f)}</f>${v == null || v === '' ? '' : `<v>${X(v)}</v>`}</c>`;   /* v = nilai tersimpan, tampil sebelum Excel menghitung ulang */ if (v == null || v === '') return `<c r="${ref}" s="${s}"/>`; return typeof v === 'number' ? (isFinite(v) ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : `<c r="${ref}" s="${s}"/>`) : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`; }).join(''); const h = sh.heights && sh.heights[r]; return c || h ? `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${c}</row>` : ''; }).join('');
  const fz = sh.freeze ? /^([A-Z]+)(\d+)$/.exec(sh.freeze) : null, fx = fz ? colIdx(fz[1]) : 0, fy = fz ? fz[2] - 1 : 0;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${sh.grid === false ? ' showGridLines="0"' : ''}>${fz ? `<pane${fx ? ` xSplit="${fx}"` : ''}${fy ? ` ySplit="${fy}"` : ''} topLeftCell="${sh.freeze}" activePane="${fx && fy ? 'bottomRight' : fy ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/>${sh.cols ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${R}</sheetData>${sh.merges && sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${sh.valid && sh.valid.length ? `<dataValidations count="${sh.valid.length}">${sh.valid.map(d => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${d.ref}"><formula1>"${X(d.list.join(','))}"</formula1></dataValidation>`).join('')}</dataValidations>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.portrait ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
};
export function writeXlsx(sheets) {
  const used = new Set(), nm = (s) => { let t = String(s).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet', b = t, i = 2; while (used.has(t.toLowerCase())) t = b.slice(0, 28) + ' ' + i++; used.add(t.toLowerCase()); return t; }, names = sheets.map(s => nm(s.name)), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', T = 'http://schemas.openxmlformats.org/';
  return zipStore([['[Content_Types].xml', `${H}<Types xmlns="${T}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${T}package/2006/relationships"><Relationship Id="rId1" Type="${T}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="${T}spreadsheetml/2006/main" xmlns:r="${T}officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.some(q => q.freeze) ? `<definedNames>${sheets.map((q, i) => { const r = q.freeze ? +/\d+$/.exec(q.freeze)[0] - 1 : 0; return r ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${X(names[i].replace(/'/g, "''"))}'!$${Math.max(1, r)}:$${r}</definedName>` : ''; }).join('')}</definedNames>` : ''}<calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${T}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${T}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${T}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml()], ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])]);
}
// ---------- baca ----------
const U = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const texts = (s) => { let o = ''; for (const m of s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)) o += U(m[1] || ''); return o; };
const attr = (s, k) => { const m = new RegExp('(?:^|\\s)' + k + '="([^"]*)"').exec(s); return m ? U(m[1]) : null; };
export async function readXlsx(bytes) {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('Berkas Excel lama (.xls) atau berkata sandi — simpan ulang sebagai .xlsx'); const Z = await unzip(bytes), wb = Z['xl/workbook.xml']; if (!wb) throw new Error('Berkas ini bukan Excel .xlsx yang utuh');
  const rel = {}; for (const m of (Z['xl/_rels/workbook.xml.rels'] || '').matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)) rel[attr(m[1], 'Id')] = attr(m[1], 'Target');
  const ss = []; for (const m of (Z['xl/sharedStrings.xml'] || '').matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) ss.push(texts(m[1] || ''));
  const out = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)) {
    const name = attr(m[1], 'name'), id = attr(m[1], 'r:id') || attr(m[1], '\\w+:id'), t = rel[id]; if (!t) continue; const x = Z[t.startsWith('/') ? t.slice(1) : 'xl/' + t]; if (!x) continue; const rows = []; let ri = -1;
    for (const r of x.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const a = attr(r[1], 'r'); ri = a ? a - 1 : ri + 1; if (ri > 200000) break; const row = rows[ri] = []; let ci = -1;
      for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) { const ref = attr(c[1], 'r'); ci = ref ? colIdx(ref.replace(/\d+/g, '')) : ci + 1; const ty = attr(c[1], 't'), b = c[2] || ''; if (ty === 'inlineStr') { row[ci] = texts(b); continue; } const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(b); if (!v) continue; row[ci] = ty === 's' ? ss[+v[1]] ?? '' : ty === 'str' || ty === 'e' ? U(v[1]) : ty === 'b' ? v[1] === '1' : Number(v[1]); }
    }
    for (let i = 0; i < rows.length; i++) { rows[i] = Array.from(rows[i] || [], q => (q === undefined ? '' : q)); } out.push({ name, rows });
  }
  if (!out.length) throw new Error('Berkas Excel tidak berisi lembar data'); return out;
}
