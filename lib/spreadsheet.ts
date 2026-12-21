/**
 * Reading spreadsheets in the browser: CSV (comma, semicolon or tab) and
 * Excel .xlsx. An .xlsx file is a zip of XML parts; the first worksheet is
 * read, shared strings and inline text resolved, and cells formatted as
 * dates written as YYYY-MM-DD. Nothing leaves the browser until the person
 * chooses to check the rows.
 */
import { unzipSync, strFromU8 } from 'fflate';

export interface Sheet { headers: string[]; rows: string[][] }

/** Split CSV text into rows of cells, honouring quotes. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const firstLine = text.slice(0, text.indexOf('\n') === -1 ? undefined : text.indexOf('\n'));
  const counts = [',', ';', '\t'].map(d => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const isDateCode = (code: string) => /[dmy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"|\\./g, '')) && !/^[#0.,%\s]+$/.test(code);
const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const serialToIso = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
const tidyNumber = (s: string) => { const n = Number(s); return Number.isFinite(n) ? String(parseFloat(n.toPrecision(15))) : s; };

/** Read the first worksheet of an .xlsx file into rows of text. */
export function parseXlsx(data: ArrayBuffer): string[][] {
  const files = unzipSync(new Uint8Array(data));
  const xml = (path: string) => (files[path] ? new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml') : null);
  const tags = (doc: Document | Element | null, name: string) => (doc ? Array.from(doc.getElementsByTagName(name)) : []);

  // Which file is the first sheet.
  const workbook = xml('xl/workbook.xml');
  const rels = xml('xl/_rels/workbook.xml.rels');
  const firstId = tags(workbook, 'sheet')[0]?.getAttribute('r:id');
  let target = tags(rels, 'Relationship').find(r => r.getAttribute('Id') === firstId)?.getAttribute('Target') || 'worksheets/sheet1.xml';
  target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
  const sheet = xml(`xl/${target}`);
  if (!sheet) throw new Error('This workbook has no sheet that can be read.');

  const shared = tags(xml('xl/sharedStrings.xml'), 'si').map(si => tags(si, 't').filter(t => t.parentElement?.tagName !== 'rPh').map(t => t.textContent || '').join(''));

  // Which cell styles are dates.
  const styles = xml('xl/styles.xml');
  const custom = new Map(tags(styles, 'numFmt').map(f => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || '']));
  const xfs = tags(tags(styles, 'cellXfs')[0] || null, 'xf');
  const dateStyle = xfs.map(xf => {
    const id = Number(xf.getAttribute('numFmtId') || 0);
    return BUILTIN_DATE_FORMATS.has(id) || (custom.has(id) && isDateCode(custom.get(id) || ''));
  });

  const out: string[][] = [];
  for (const row of tags(sheet, 'row')) {
    const r = Number(row.getAttribute('r') || out.length + 1) - 1;
    const cells: string[] = [];
    for (const c of tags(row, 'c')) {
      const at = c.getAttribute('r') ? colIndex(c.getAttribute('r') as string) : cells.length;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = tags(c, 't').map(t => t.textContent || '').join('');
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'str' || type === 'e') value = v;
      else if (v !== '') value = dateStyle[Number(c.getAttribute('s') || 0)] ? serialToIso(Number(v)) : tidyNumber(v);
      cells[at] = value;
    }
    out[r] = Array.from(cells, x => x ?? '');
  }
  return Array.from(out, x => x ?? []);
}

/** Read a chosen file. The first row with anything in it is taken as the headings. */
export async function readSheet(file: File): Promise<Sheet> {
  const name = file.name.toLowerCase();
  let grid: string[][];
  if (name.endsWith('.xlsx')) grid = parseXlsx(await file.arrayBuffer());
  else if (name.endsWith('.csv') || name.endsWith('.txt') || file.type.includes('csv')) grid = parseCsv(await file.text());
  else if (name.endsWith('.xls')) throw new Error('This is an old Excel file (.xls). Open it in Excel and save it as .xlsx or CSV.');
  else throw new Error('Choose an Excel (.xlsx) or CSV file.');
  const filled = grid.filter(r => r.some(c => String(c ?? '').trim() !== ''));
  if (!filled.length) throw new Error('The file is empty.');
  const width = Math.max(...filled.map(r => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => String(r[i] ?? '').trim());
  const headers = pad(filled[0]).map((h, i) => h || `Column ${i + 1}`);
  return { headers, rows: filled.slice(1).map(pad) };
}

/** A CSV file from rows, for templates and lists of problems. */
export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\r\n');
}

export function downloadText(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Headings compared loosely: "Selling Price (GHS)" matches "selling price". */
export const normalHeading = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
