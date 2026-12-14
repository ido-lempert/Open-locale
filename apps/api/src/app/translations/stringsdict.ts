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
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');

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
  // XML normalizes physical line endings before resolving character references.
  text = text.replace(/\r\n?/g, '\n');
  // Disabled plist entries inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;

  // Match the supported document envelope, not just the presence of a plist tag.
  // DOCTYPE/entity declarations remain unsupported; no general XML parser runs.
  if (rejected || /<!(?:DOCTYPE|ENTITY)/i.test(text)) return { plurals, rejected: Math.max(1, rejected) };
  const root = /^\s*(?:<\?xml\s+[^<>?]*\?>\s*)?<plist(?:\s+version\s*=\s*(?:"1\.0"|'1\.0'))?\s*>\s*(?:<dict\s*\/>|<dict\s*>([\s\S]*)<\/dict\s*>)\s*<\/plist\s*>\s*$/.exec(text);
  if (!root) return { plurals, rejected: 1 };
  const entries = (root[1] ?? '').trim();
  const re = /\s*<key>([^<]*)<\/key>\s*<dict>([\s\S]*?)<\/dict>/y;
  while (re.lastIndex < entries.length) {
    const m = re.exec(entries);
    if (!m) { rejected++; break; }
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
  return { plurals, rejected };
}
