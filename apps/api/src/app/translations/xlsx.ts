// XLSX (Office Open XML spreadsheet) import: one worksheet, two columns,
// 'Key' and 'Value'. The file is a store-only zip; only the parts needed to
// read the first sheet are touched. Cells may be shared strings (t="s" into
// xl/sharedStrings.xml, the encoding Excel itself writes) or inline strings
// (t="inlineStr", what most generators write); every other cell type is read
// as its literal text, so a numeric cell keeps the digits the file stored.
import { decodeXmlElementText } from './xml-entities';
import { readZip } from './zip';

const WORKSHEET_FALLBACK = 'xl/worksheets/sheet1.xml';

function firstWorksheetPath(files: Map<string, Buffer>): string | null {
  const workbook = files.get('xl/workbook.xml')?.toString('utf8');
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  const sheet = workbook ? /<sheet(?=[ \t\r\n/>])[^>]*>/.exec(workbook) : null;
  const rid = sheet ? /\br:id="([^"]+)"/.exec(sheet[0]) : null;
  if (rid && rels) {
    const id = rid[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const relationship = new RegExp(`<Relationship(?=[ \\t\\r\\n/>])[^>]*\\bId="${id}"[^>]*>`).exec(rels);
    const target = relationship ? /\bTarget="([^"]+)"/.exec(relationship[0]) : null;
    if (target) {
      const path = target[1].startsWith('/') ? target[1].slice(1) : `xl/${target[1]}`;
      if (files.has(path)) return path;
    }
  }
  return files.has(WORKSHEET_FALLBACK) ? WORKSHEET_FALLBACK : null;
}

const textRuns = (body: string): string =>
  [...body.matchAll(/<t(?=[ \t\r\n/>])[^>]*>([\s\S]*?)<\/t[ \t\r\n]*>/g)].map((run) => decodeXmlElementText(run[1])).join('');

function sharedStrings(files: Map<string, Buffer>): string[] {
  const xml = files.get('xl/sharedStrings.xml')?.toString('utf8');
  if (!xml) return [];
  return [...xml.matchAll(/<si(?=[ \t\r\n/>])[^>]*>([\s\S]*?)<\/si[ \t\r\n]*>/g)].map((item) => textRuns(item[1]));
}

// null means the cell points at a shared string that is not in the file: that
// row is rejected rather than imported as empty text.
function cellText(attributes: string, body: string, shared: string[]): string | null {
  const type = /\bt="([^"]*)"/.exec(attributes)?.[1];
  if (type === 'inlineStr') return textRuns(body);
  const raw = /<v(?=[ \t\r\n/>])[^>]*>([\s\S]*?)<\/v[ \t\r\n]*>/.exec(body)?.[1];
  if (raw === undefined) return '';
  if (type === 's') {
    const index = Number(raw);
    return Number.isInteger(index) && index >= 0 && index < shared.length ? shared[index] : null;
  }
  return decodeXmlElementText(raw);
}

export function parseXlsx(buf: Buffer): { rows: [string, string][]; rejected: number; duplicate: boolean; error?: 'zip' | 'workbook' | 'header' } {
  let entries: { name: string; data: Buffer }[];
  try {
    entries = readZip(buf);
  } catch {
    return { rows: [], rejected: 0, duplicate: false, error: 'zip' };
  }
  const files = new Map(entries.map((entry) => [entry.name, entry.data]));
  const path = firstWorksheetPath(files);
  if (!path) return { rows: [], rejected: 0, duplicate: false, error: 'workbook' };
  const shared = sharedStrings(files);
  const sheet = files.get(path)!.toString('utf8');
  const rows: [string, string][] = [];
  const names = new Set<string>();
  let rejected = 0;
  let duplicate = false;
  let header = false;
  for (const row of sheet.matchAll(/<row(?=[ \t\r\n/>])[^>]*>([\s\S]*?)<\/row[ \t\r\n]*>/g)) {
    let key = '';
    let value = '';
    let bad = false;
    for (const cell of row[1].matchAll(/<c(?=[ \t\r\n/>])([^>]*)>([\s\S]*?)<\/c[ \t\r\n]*>/g)) {
      const column = /\br="([A-Z]+)\d+"/.exec(cell[1])?.[1];
      if (column !== 'A' && column !== 'B') continue;
      const text = cellText(cell[1], cell[2], shared);
      if (text === null) {
        bad = true;
        continue;
      }
      if (column === 'A') key = text;
      else value = text;
    }
    if (!header) {
      header = true;
      if (bad || key.trim().toLowerCase() !== 'key' || value.trim().toLowerCase() !== 'value') {
        return { rows: [], rejected: 0, duplicate: false, error: 'header' };
      }
      continue;
    }
    if (bad || (key === '' && value !== '')) {
      rejected++;
      continue;
    }
    if (key === '') continue;
    if (names.has(key)) {
      duplicate = true;
      continue;
    }
    names.add(key);
    rows.push([key, value]);
  }
  if (!header) return { rows: [], rejected: 0, duplicate: false, error: 'header' };
  return { rows, rejected, duplicate };
}
