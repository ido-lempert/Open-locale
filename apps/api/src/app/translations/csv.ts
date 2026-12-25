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

// Plural keys travel as one row per CLDR category the locale can reach:
// 'name[one]', 'name[two]', 'name[other]'. The suffix only marks a category
// when the target locale can reach it, so a key that genuinely ends in
// brackets stays a plain key. A key with no stored form exports as a plain row
// from its value, so every exported file re-imports.
export function csvPluralRows(
  plurals: Map<string, Record<string, string>>,
  categories: string[],
): { rows: [string, string][]; names: Set<string> } {
  const rows: [string, string][] = [];
  const names = new Set<string>();
  for (const [key, forms] of plurals) {
    // A group without a stored "other" form cannot be read back: import needs
    // that row for the value. Such a key exports as a plain row instead, so
    // every exported file re-imports.
    if (typeof forms.other !== 'string' || forms.other === '') continue;
    names.add(key);
    for (const c of categories) {
      if (typeof forms[c] === 'string' && forms[c] !== '') rows.push([`${key}[${c}]`, forms[c]]);
    }
  }
  return { rows, names };
}

export function splitCsvPlurals(
  rows: [string, string][],
  categories: string[],
): { entries: [string, string][]; plurals: Record<string, Record<string, string>>; ambiguous: string[]; incomplete: string[] } {
  const entries: [string, string][] = [];
  const plurals: Record<string, Record<string, string>> = {};
  for (const [key, value] of rows) {
    const marked = /^(.+)\[([a-z]+)\]$/.exec(key);
    if (marked && categories.includes(marked[2])) {
      const record = Object.prototype.hasOwnProperty.call(plurals, marked[1]) ? plurals[marked[1]] : (plurals[marked[1]] = {});
      record[marked[2]] = value;
      continue;
    }
    entries.push([key, value]);
  }
  const plain = new Set(entries.map(([key]) => key));
  const names = Object.keys(plurals);
  return {
    entries,
    plurals,
    ambiguous: names.filter((name) => plain.has(name)),
    incomplete: names.filter((name) => !plurals[name].other),
  };
}
