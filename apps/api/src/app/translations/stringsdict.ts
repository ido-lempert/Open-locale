// iOS .stringsdict interchange. Subset: one-level plural rules only -
// <key>name</key><dict><key>NSStringFormatSpecTypeKey</key>
// <string>NSStringPluralRuleType</string> plus CLDR category
// <key>cat</key><string>text</string> pairs. No width variants, no nested
// dicts, no DOCTYPE/entity declarations (rejected, consistent with the
// other XML formats; the emitter therefore omits the plist DOCTYPE so its
// own output re-imports). NSStringFormatValueTypeKey is accepted and
// ignored; emitted as "d" by convention.

import { decodeXmlEntities, hasUnresolvableEntity } from './xml-entities';

const xmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Canonical CLDR category order for deterministic output.
const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
const SPEC_KEY = 'NSStringFormatSpecTypeKey';
const VALUE_TYPE_KEY = 'NSStringFormatValueTypeKey';

export function toStringsdict(plurals: [string, Record<string, string>][]): string {
  const entries = plurals.map(([name, forms]) => {
    const cats = CLDR_ORDER.filter((c) => c in forms)
      .map((c) => `      <key>${c}</key>\n      <string>${xmlEscape(forms[c])}</string>`)
      .join('\n');
    return `    <key>${xmlEscape(name)}</key>\n    <dict>\n` +
      `      <key>NSStringFormatSpecTypeKey</key>\n      <string>NSStringPluralRuleType</string>\n` +
      `      <key>NSStringFormatValueTypeKey</key>\n      <string>d</string>\n${cats}\n    </dict>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${entries}\n</dict>\n</plist>\n`;
}

export function parseStringsdict(text: string): { plurals: [string, Record<string, string>][]; rejected: number } {
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  // Disabled plist entries inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;

  if (!/<plist[\s>]/.test(text)) {
    // No <plist> root: not a stringsdict document. Reject instead of
    // silently importing zero keys (wrong-format file pick).
    return { plurals, rejected: 1 };
  }
  // DOCTYPE/entity declarations are unsupported (no XML parser is used, but
  // the rule stays consistent with the other XML formats).
  rejected += (text.match(/<!DOCTYPE/gi) ?? []).length + (text.match(/<!ENTITY/gi) ?? []).length;
  const spans: [number, number][] = [];
  const re = /<key>([^<]*)<\/key>\s*<dict>([\s\S]*?)<\/dict>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    spans.push([m.index, m.index + m[0].length]);
    if (hasUnresolvableEntity(m[1])) { rejected++; continue; }
    const inner = m[2].trim();
    // Consume the entire dictionary in consecutive key/string pairs. Finding
    // only the pairs we understand would silently drop non-string forms.
    const pair = /\s*<key>([^<]*)<\/key>\s*<string>([^<]*)<\/string>/y;
    const seen = new Set<string>();
    const forms: Record<string, string> = {};
    let validSpec = false;
    let bad = false;
    while (pair.lastIndex < inner.length) {
      const field = pair.exec(inner);
      if (!field) { bad = true; break; }
      const [, key, raw] = field;
      if (seen.has(key) || hasUnresolvableEntity(raw)) { bad = true; break; }
      seen.add(key);
      if (key === SPEC_KEY) validSpec = raw === 'NSStringPluralRuleType';
      else if (CLDR_ORDER.includes(key)) forms[key] = decodeXmlEntities(raw);
      else if (key !== VALUE_TYPE_KEY) { bad = true; break; }
    }
    if (bad || !validSpec || Object.keys(forms).length === 0) { rejected++; continue; }
    plurals.push([decodeXmlEntities(m[1]), forms]);
  }
  // Fail-closed on entries the pattern could not parse at all: any <key>
  // left outside a matched entry span is an unparseable entry.
  let residual = text;
  for (const [a, b] of spans) residual = residual.slice(0, a) + ' '.repeat(b - a) + residual.slice(b);
  rejected += (residual.match(/<key>/g) ?? []).length;
  return { plurals, rejected };
}
