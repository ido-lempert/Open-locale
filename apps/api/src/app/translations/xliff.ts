// XLIFF 1.2 interchange. Subset: one <file>, flat <trans-unit> entries with
// <source> and <target>; the trans-unit id is the key. No <group> nesting,
// no inline markup (<g>, <x/>, <mrk>, <bpt>/<ept>), no <alt-trans> or
// <seg-source>: those constructs are rejected, never silently dropped.
// Units without a <target> are untranslated and skipped (not rejected):
// importing a source-only file must not wipe stored values.

import { decodeXmlEntities, hasUnresolvableEntity } from './xml-entities';

const xmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlAttrEscape = (v: string) =>
  xmlEscape(v).replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const xmlUnescape = decodeXmlEntities;

export function toXliff(rows: [string, string][], sourceLanguage: string, targetLanguage: string): string {
  const units = rows
    .map(
      ([k, v]) =>
        `      <trans-unit id="${xmlAttrEscape(k)}">\n` +
        `        <source>${xmlEscape(v)}</source>\n` +
        `        <target>${xmlEscape(v)}</target>\n` +
        `      </trans-unit>`,
    )
    .join('\n');
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">\n` +
    `  <file source-language="${xmlAttrEscape(sourceLanguage)}" target-language="${xmlAttrEscape(targetLanguage)}" datatype="plaintext" original="open-locale">\n` +
    `    <body>\n${units}\n    </body>\n  </file>\n</xliff>\n`
  );
}

const UNIT_RE = /<trans-unit(?:\s+([^>]*))?>([\s\S]*?)<\/trans-unit>/g;
const ID_RE = /\bid="([^"]*)"/;
const SOURCE_ATTRIBUTES = new Set(['xml:lang', 'xml:space']);
const TARGET_ATTRIBUTES = new Set([...SOURCE_ATTRIBUTES, 'state', 'state-qualifier']);

// Undefined means truly absent; null means present but outside the lexical subset.
// Attribute metadata is checked as XML text but does not change project review status.
function readTextElement(body: string, name: 'source' | 'target'): string | null | undefined {
  const starts = body.matchAll(new RegExp(`<${name}(?=[ \\t\\r\\n/>]|$)`, 'g'));
  const start = starts.next().value;
  if (!start) return undefined;
  if (!starts.next().done) return null;
  const opening = new RegExp(`<${name}([^<>]*)>`, 'y');
  opening.lastIndex = start.index;
  const match = opening.exec(body);
  if (!match) return null;
  const selfClosing = match[1].endsWith('/');
  let attributes = selfClosing ? match[1].slice(0, -1) : match[1];
  attributes = attributes.replace(/[ \t\r\n]+$/, '');
  const allowed = name === 'source' ? SOURCE_ATTRIBUTES : TARGET_ATTRIBUTES;
  const seen = new Set<string>();
  const attribute = /[ \t\r\n]+([a-zA-Z][a-zA-Z0-9:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/y;
  while (attribute.lastIndex < attributes.length) {
    const part = attribute.exec(attributes);
    if (!part || !allowed.has(part[1]) || seen.has(part[1]) || hasUnresolvableEntity(part[2] ?? part[3])) return null;
    seen.add(part[1]);
  }
  if (selfClosing) return name === 'target' ? '' : null;
  const close = body.indexOf(`</${name}>`, opening.lastIndex);
  if (close < 0) return null;
  const value = body.slice(opening.lastIndex, close);
  return value.includes('<') || hasUnresolvableEntity(value) ? null : value;
}
// Unsupported constructs that must never be dropped silently.
const UNSUPPORTED_UNIT_RE = /<(group|alt-trans|seg-source|bin-source|bin-target|mrk|g|x|bpt|ept|ph|it|sub|prop|note|context-group|count-group)\b/;

export function parseXliff(text: string): { rows: [string, string][]; rejected: number; skipped: number } {
  const rows: [string, string][] = [];
  let rejected = 0;
  let skipped = 0;
  // Disabled units inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;
  if (rejected > 0) return { rows, rejected, skipped };
  // No DTD/entity processing: reject declarations instead of guessing semantics.
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return { rows, rejected: 1, skipped };
  if (!/<xliff[\s>]/.test(text)) {
    // No XLIFF root element: this is not an XLIFF document at all. Reject
    // instead of silently importing zero keys (wrong-format file pick).
    return { rows, rejected: 1, skipped: 0 };
  }
  if (/<group[\s>]/.test(text)) {
    // Nested group structure anywhere in the file is unsupported.
    return { rows, rejected: 1, skipped: 0 };
  }
  const unknownEntity = hasUnresolvableEntity;
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = UNIT_RE.exec(text)) !== null) {
    const attrs = m[1] ?? '';
    const body = m[2];
    const idMatch = ID_RE.exec(attrs);
    if (!idMatch || idMatch[1] === '') { rejected++; continue; }
    if (unknownEntity(idMatch[1])) { rejected++; continue; }
    const key = xmlUnescape(idMatch[1]);
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    if (UNSUPPORTED_UNIT_RE.test(body)) { rejected++; continue; }
    if (readTextElement(body, 'source') == null) { rejected++; continue; }
    const target = readTextElement(body, 'target');
    if (target === undefined) { skipped++; continue; } // untranslated unit
    if (target === null) { rejected++; continue; }
    rows.push([key, xmlUnescape(target)]);
  }
  return { rows, rejected, skipped };
}
