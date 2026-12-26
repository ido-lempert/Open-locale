// Salesforce Translation (.stf) interchange, the bilingual shape Salesforce
// Translation Workbench exports: comment lines starting with #, optional
// `Language`/`Language code`/`Type` metadata, then a TRANSLATED section of
// KEY<TAB>LABEL<TAB>TRANSLATION<TAB>OUT OF DATE rows and an UNTRANSLATED
// section of KEY<TAB>LABEL rows. A tab, newline or carriage return inside a
// label or translation is written as \t, \n or \r and decoded on import; any
// other backslash stays literal. The OUT OF DATE indicator is read and dropped
// (this project does not track it) and export always writes `-`, the current
// marker. Rejected, never silently dropped: a data row before any section
// marker, a translated row without four columns, an untranslated row without
// two, an empty key, a duplicate key, and a `Language code` that does not match
// the import locale. A translated row with an empty translation counts as
// untranslated, never as an empty saved value.

const SECTION = /^-+\s*(UNTRANSLATED|TRANSLATED)\s*-+$/;
const LANGUAGE_CODE = /^Language code:\s*(.+)$/i;

const decode = (value: string): string => value.replace(/\\([tnr\\])/g, (_m, c: string) =>
  c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : '\\');

const encode = (value: string): string => value.replace(/[\\\t\n\r]/g, (c) =>
  c === '\\' ? '\\\\' : c === '\t' ? '\\t' : c === '\n' ? '\\n' : '\\r');

export type StfExportRow = { key: string; label: string; value: string };

export function toStf(rows: StfExportRow[], locale: string): string {
  const sorted = [...rows].sort((a, b) => a.key.localeCompare(b.key));
  const body = sorted.map(({ key, label, value }) => `${key}\t${encode(label)}\t${encode(value)}\t-`);
  return [
    '# Salesforce Translation file written by Open-locale.',
    '# - The TRANSLATED section holds the saved translations for this language.',
    '# - The UNTRANSLATED section is left empty: keys with no saved value are not written.',
    `Language code: ${locale}`,
    'Type: Bilingual',
    '------------------TRANSLATED-------------------',
    '# KEY\tLABEL\tTRANSLATION\tOUT OF DATE',
    ...body,
    '------------------UNTRANSLATED-------------------',
    '# KEY\tLABEL',
    '',
  ].join('\n');
}

export function parseStf(text: string, targetLanguage?: string): {
  rows: [string, string][];
  rejected: number;
  untranslatedSkipped: number;
  localeError?: 'mismatch';
} {
  const rows: [string, string][] = [];
  const names = new Set<string>();
  let rejected = 0;
  let untranslatedSkipped = 0;
  let section: 'translated' | 'untranslated' | undefined;
  let declared: string | undefined;
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const marker = SECTION.exec(trimmed);
    if (marker) { section = marker[1] === 'UNTRANSLATED' ? 'untranslated' : 'translated'; continue; }
    const code = LANGUAGE_CODE.exec(trimmed);
    if (code) { declared = code[1].trim(); continue; }
    if (/^(Language|Type):/i.test(trimmed)) continue;
    const cells = line.split('\t');
    if (section === undefined) { rejected++; continue; }
    const key = (cells[0] ?? '').trim();
    if (key === '') { rejected++; continue; }
    if (section === 'untranslated') {
      if (cells.length < 2) { rejected++; continue; }
      untranslatedSkipped++;
      continue;
    }
    if (cells.length < 4) { rejected++; continue; }
    const value = decode(cells[2]);
    if (value.trim() === '') { untranslatedSkipped++; continue; }
    if (names.has(key)) { rejected++; continue; }
    names.add(key);
    rows.push([key, value]);
  }
  const locale = targetLanguage?.trim().toLowerCase().replace(/_/g, '-');
  const declaredCode = declared?.toLowerCase().replace(/_/g, '-');
  if (locale && declaredCode && declaredCode !== locale) {
    return { rows: [], rejected, untranslatedSkipped, localeError: 'mismatch' };
  }
  return { rows, rejected, untranslatedSkipped };
}

export const isStfWritableKey = (key: string): boolean => key !== '' && !/[\t\n\r]/.test(key);
