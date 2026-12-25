import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { decodeXmlElementText, escapeXmlText, hasUnresolvableEntity } from './xml-entities';

// Apple property list (XML) interchange. Subset: one <plist version="1.0"> whose
// body is a single <dict> of <key>name</key><string>value</string> pairs. Keys are
// the key names; empty values are kept. Rejected, never silently dropped: nested
// <dict> or <array>, <data>, <date>, <integer>, <real>, <true/>/<false/> values,
// duplicate keys, keys without a following value, DTD entity declarations and
// unresolvable entities. The Apple DOCTYPE line is accepted and ignored; it names
// a DTD this parser never loads.

const DOCTYPE = /<!DOCTYPE[^>]*>/i;

export function toPlist(rows: [string, string][]): string {
  const sorted = [...rows].sort(([a], [b]) => a.localeCompare(b));
  const body = sorted.map(([key, value]) =>
    `\t<key>${escapeXmlText(key)}</key>\n\t<string>${escapeXmlText(value)}</string>`).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0">\n<dict>\n' + (body ? body + '\n' : '') + '</dict>\n</plist>\n';
}

export function parsePlist(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const input = text.replace(/^\uFEFF/, '');
  if (/<!ENTITY/i.test(input)) return { rows, rejected: 1 };
  const stripped = input.replace(/<!--[\s\S]*?-->/g, '').replace(DOCTYPE, '');
  const document = readXmlDocumentEnvelope(stripped, 'plist');
  if (!document) return { rows, rejected: 1 };
  for (const name of document.attributes.keys()) {
    if (name !== 'version') return { rows, rejected: 1 };
  }
  const dict = /^\s*<dict>\s*([\s\S]*?)\s*<\/dict>\s*$/.exec(document.body);
  if (!dict) return { rows, rejected: 1 };
  const inner = dict[1];
  let rejected = 0;
  const consumed = inner.replace(
    /<key>([\s\S]*?)<\/key[ \t\r\n]*>[ \t\r\n]*<string>([\s\S]*?)<\/string[ \t\r\n]*>/g,
    (_match, key: string, value: string) => {
      if (hasUnresolvableEntity(key) || hasUnresolvableEntity(value)) { rejected++; return ''; }
      const name = decodeXmlElementText(key);
      if (!name) { rejected++; return ''; }
      if (rows.some(([existing]) => existing === name)) { rejected++; return ''; }
      rows.push([name, decodeXmlElementText(value)]);
      return '';
    });
  if (consumed.replace(/\s+/g, '') !== '') return { rows: [], rejected: rejected + 1 };
  return { rows, rejected };
}
