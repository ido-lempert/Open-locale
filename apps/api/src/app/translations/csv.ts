// Minimal, correct CSV for translation interchange: RFC-4180 quoting,
// \r\n row endings, header row 'key,value'.

// Spreadsheet formula-injection guard (OWASP): values that a spreadsheet app would
// execute get a leading apostrophe. Safe mode is for opening exports in Excel/Sheets;
// use mode=raw for a lossless roundtrip export.
const FORMULA_PREFIX = /^[\s\p{C}]*[=+\-@]/u; // whitespace/control chars before a formula char still execute in common spreadsheets
const shield = (v: string) => (FORMULA_PREFIX.test(v) ? `'${v}` : v);

export function toCsv(rows: [string, string][], opts: { spreadsheetSafe?: boolean } = {}): string {
  const guard = opts.spreadsheetSafe ? shield : (v: string) => v;
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return ['key,value', ...rows.map(([k, v]) => `${esc(guard(k))},${esc(guard(v))}`)].join('\r\n') + '\r\n';
}

export function parseCsv(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  let rejected = 0;
  // A single leading BOM is a file marker, not part of the first CSV field.
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, field = '', record: string[] = [], inQuotes = false, closedQuote = false, malformed = false;
  const endField = () => { record.push(field); field = ''; closedQuote = false; };
  const endRecord = () => {
    // An empty physical line is not a one-column translation. A quoted empty
    // field is still a field and requires its explicit value-column separator.
    const blankLine = !record.length && !field.length && !closedQuote && !malformed;
    endField();
    if (!blankLine) {
      rows.push([record[0] ?? '', record[1] ?? '']);
      if (record.length !== 2 || malformed) rejected++;
    }
    record = []; malformed = false;
  };
  while (i < text.length) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; closedQuote = true; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') {
      if (field.length || closedQuote) malformed = true;
      inQuotes = true; i++; continue;
    }
    if (c === ',') { endField(); i++; continue; }
    if (c === '\r') { endRecord(); i += text[i + 1] === '\n' ? 2 : 1; continue; }
    if (c === '\n') { endRecord(); i++; continue; }
    if (closedQuote) malformed = true;
    field += c; i++;
  }
  if (inQuotes) malformed = true;
  if (field.length || record.length || closedQuote || malformed) endRecord();
  // Drop a header row if present
  if (rows.length && rows[0][0] === 'key' && rows[0][1] === 'value') rows.shift();
  return { rows, rejected };
}
