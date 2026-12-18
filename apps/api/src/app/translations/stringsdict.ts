// iOS .stringsdict interchange. Subset: one-level plural rules only -
// <key>name</key><dict><key>NSStringFormatSpecTypeKey</key>
// <string>NSStringPluralRuleType</string> plus CLDR category
// <key>cat</key><string>text</string> pairs, optionally wrapped in one Apple
// localized format placeholder and its matching plural-rule dictionary. No
// width variants or general DOCTYPE/entity processing. One canonical Apple
// plist declaration is accepted as inert text. Wrapped rules require "d".
// Legacy flat rules still accept and ignore the type; export emits "d".

import { decodeXmlEntities, hasUnresolvableEntity } from './xml-entities';

const xmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');

// Canonical CLDR category order for deterministic output.
const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
const SPEC_KEY = 'NSStringFormatSpecTypeKey';
const VALUE_TYPE_KEY = 'NSStringFormatValueTypeKey';

export function toStringsdict(plurals: [string, Record<string, string>][]): string {
  const entries = plurals.map(([name, forms]) => {
    const cats = CLDR_ORDER.filter((c) => c in forms)
      .map((c) => `        <key>${c}</key>\n        <string>${xmlEscape(forms[c])}</string>`)
      .join('\n');
    return `    <key>${xmlEscape(name)}</key>\n    <dict>\n` +
      `      <key>NSStringLocalizedFormatKey</key>\n      <string>%#@count@</string>\n` +
      `      <key>count</key>\n      <dict>\n` +
      `        <key>NSStringFormatSpecTypeKey</key>\n        <string>NSStringPluralRuleType</string>\n` +
      `        <key>NSStringFormatValueTypeKey</key>\n        <string>d</string>\n${cats}\n      </dict>\n    </dict>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${entries}\n</dict>\n</plist>\n`;
}

type Dictionary = Map<string, string | Dictionary>;

// Read a bounded dictionary, consuming every field. Only the outer entry
// may contain a nested dictionary; unknown XML types are never skipped.
function readDictionary(text: string, offset: number, allowNested: boolean): { fields: Dictionary; end: number } | null {
  const fields: Dictionary = new Map();
  const next = /\s*(?:<\/dict[ \t\n]*>|<key[ \t\n]*>([^<]*)<\/key[ \t\n]*>)/y;
  const value = /\s*(?:<string[ \t\n]*>([^<]*)<\/string[ \t\n]*>|(<string[ \t\n]*\/>)|<dict[ \t\n]*>)/y;
  next.lastIndex = offset;
  while (next.lastIndex < text.length) {
    const token = next.exec(text);
    if (!token) return null;
    if (token[1] === undefined) return { fields, end: next.lastIndex };
    if (hasUnresolvableEntity(token[1])) return null;
    const key = decodeXmlEntities(token[1]);
    if (fields.has(key)) return null;
    value.lastIndex = next.lastIndex;
    const field = value.exec(text);
    if (!field) return null;
    if (field[1] !== undefined || field[2] !== undefined) {
      // A self-closing string is explicitly empty, not a missing field.
      const raw = field[1] ?? '';
      if (hasUnresolvableEntity(raw)) return null;
      fields.set(key, decodeXmlEntities(raw));
      next.lastIndex = value.lastIndex;
    } else {
      if (!allowNested) return null;
      const child = readDictionary(text, value.lastIndex, false);
      if (!child) return null;
      fields.set(key, child.fields);
      next.lastIndex = child.end;
    }
  }
  return null;
}

function readForms(fields: Dictionary): Record<string, string> | null {
  const format = fields.get('NSStringLocalizedFormatKey');
  let rule = fields;
  if (format !== undefined) {
    const variable = typeof format === 'string' ? /^%#@([A-Za-z_][A-Za-z0-9_]*)@$/.exec(format)?.[1] : undefined;
    const nested = variable ? fields.get(variable) : undefined;
    // A single integer rule can be flattened without throwing away text,
    // another parameter, or a value type the exporter does not preserve.
    if (fields.size !== 2 || !(nested instanceof Map) || nested.get(VALUE_TYPE_KEY) !== 'd') return null;
    rule = nested;
  }
  if (rule.get(SPEC_KEY) !== 'NSStringPluralRuleType') return null;
  const forms: Record<string, string> = {};
  for (const [key, value] of rule) {
    if (typeof value !== 'string') return null;
    if (CLDR_ORDER.includes(key)) forms[key] = value;
    else if (key !== SPEC_KEY && key !== VALUE_TYPE_KEY) return null;
  }
  return Object.keys(forms).length > 0 ? forms : null;
}

export function parseStringsdict(text: string): { plurals: [string, Record<string, string>][]; rejected: number } {
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  // XML normalizes physical line endings before resolving character references.
  text = text.replace(/\r\n?/g, '\n');
  // Disabled plist entries inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;

  // Match the supported document envelope, not just the presence of a plist tag.
  // Ignore only the documented Apple plist header in its prolog position.
  // This is literal matching: there is no DTD parser or resource resolver.
  const appleHeader = /^(\s*(?:<\?xml\s+[^<>?]*\?>\s*)?)<!DOCTYPE[ \t\n]+plist[ \t\n]+PUBLIC[ \t\n]+(["'])-\/\/Apple\/\/DTD PLIST 1\.0\/\/EN\2[ \t\n]+(["'])http:\/\/www\.apple\.com\/DTDs\/PropertyList-1\.0\.dtd\3[ \t\n]*>(?=\s*<plist[\s>])/;
  text = text.replace(appleHeader, '$1');
  if (rejected || /<!(?:DOCTYPE|ENTITY)/i.test(text)) return { plurals, rejected: Math.max(1, rejected) };
  const root = /^\s*(?:<\?xml\s+[^<>?]*\?>\s*)?<plist(?:\s+version\s*=\s*(?:"1\.0"|'1\.0'))?\s*>\s*(?:<dict\s*\/>|<dict\s*>([\s\S]*)<\/dict\s*>)\s*<\/plist\s*>\s*$/.exec(text);
  if (!root) return { plurals, rejected: 1 };
  const entries = (root[1] ?? '').trim();
  const re = /\s*<key[ \t\n]*>([^<]*)<\/key[ \t\n]*>\s*<dict[ \t\n]*>/y;
  while (re.lastIndex < entries.length) {
    const m = re.exec(entries);
    if (!m) { rejected++; break; }
    const dict = readDictionary(entries, re.lastIndex, true);
    if (!dict) { rejected++; break; }
    re.lastIndex = dict.end;
    const forms = readForms(dict.fields);
    if (hasUnresolvableEntity(m[1]) || !forms) { rejected++; continue; }
    plurals.push([decodeXmlEntities(m[1]), forms]);
  }
  return { plurals, rejected };
}
