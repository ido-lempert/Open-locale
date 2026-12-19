// RESX (.NET XML resources) interchange. Subset: one <root>, flat <data>
// entries with a name attribute and a <value> child. <resheader> rows are
// emitted on export for tool compatibility and ignored on import, as are
// <comment> children: neither survives a round trip, and that is explicit.
// Typed or binary resources (type/mimetype attributes), <metadata> sections,
// assembly references and inner markup inside <value> are rejected, never
// silently dropped. The reader is a lexical scan, not an XML parser: it has
// no DTD or entity processing at all, so anything that would require it is
// rejected fail-closed rather than resolved or left literal: any DOCTYPE or
// ENTITY declaration rejects the whole document, and any entity reference
// beyond the five predefined XML ones and valid numeric character references
// (e.g. &#65; &#x41;) rejects the entry, including numeric references to
// characters XML forbids (NUL, lone surrogates, out of range). No external resolution is possible.
// Literal line endings in values follow XML 1.0 normalization. Other
// whitespace is not trimmed; export uses xml:space="preserve" and refers to
// carriage returns numerically so they round-trip.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute } from './xml-entities';
import { readXmlAttributes } from './xml-attributes';
import { readXmlTextElement } from './xml-text-element';
import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { trackXmlRecordBoundaries } from './xml-record-boundaries';

const xmlUnescape = decodeXmlEntities;

export function toResx(rows: [string, string][]): string {
  const data = rows
    .map(
      ([k, v]) =>
        `  <data name="${escapeXmlAttribute(k)}" xml:space="preserve">\n` +
        `    <value>${escapeXmlText(v)}</value>\n  </data>`,
    )
    .join('\n');
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n<root>\n` +
    `  <resheader name="resmimetype"><value>text/microsoft-resx</value></resheader>\n` +
    `  <resheader name="version"><value>2.0</value></resheader>\n` +
    `  <resheader name="reader"><value>System.Resources.ResXResourceReader, System.Windows.Forms</value></resheader>\n` +
    `  <resheader name="writer"><value>System.Resources.ResXResourceWriter, System.Windows.Forms</value></resheader>\n` +
    `${data}\n</root>\n`
  );
}

const DATA_RE = /<data(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/data[ \t\r\n]*>)/g;
const STRING_RESOURCE_ATTRIBUTES = new Set(['name', 'xml:space']);
const VALUE_ATTRIBUTES = new Set(['xml:space']);

// The extractor recognizes only flat string records. A separate lexical walk
// checks that none of its possible matches live inside an ignored wrapper.
// This tracks delimiters only; it never reads schemas or resolves anything.
function hasFlatResourceScope(body: string): boolean {
  const stack: string[] = [];
  const tokens = /<\?[^<>]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)(?=[ \t\r\n/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
  let end = 0;
  for (const token of body.matchAll(tokens)) {
    if (body.slice(end, token.index).includes('<')) return false;
    end = token.index + token[0].length;
    const [, close, name, tail] = token;
    if (!name) continue; // Processing instructions are not resource tags.
    if (close) {
      if (!/^[ \t\r\n]*$/.test(tail) || stack.pop() !== name) return false;
    } else {
      if (name === 'data' && stack.length !== 0) return false;
      if (!tail.endsWith('/')) stack.push(name);
    }
  }
  return stack.length === 0 && !body.slice(end).includes('<');
}

export function parseResx(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  let rejected = 0;
  // Disabled resources inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;
  if (rejected > 0) return { rows, rejected };
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    // DTDs are outside the subset and would change parsing semantics (entity
    // expansion, external resolution): reject the document outright.
    return { rows, rejected: 1 };
  }
  const document = readXmlDocumentEnvelope(text, 'root');
  if (!document || [...document.attributes.keys()].some(name => name === 'xmlns' || name.startsWith('xmlns:'))) {
    // Missing or incomplete roots and namespace declarations are outside the subset.
    return { rows, rejected: 1 };
  }
  text = document.body;
  if (!hasFlatResourceScope(text)) return { rows, rejected: 1 };
  if (/<metadata[\s>]|<assembly[\s>]/.test(text)) {
    // <metadata> sections and assembly aliases are outside the subset.
    return { rows, rejected: 1 };
  }
  const boundaries = trackXmlRecordBoundaries(text, 'data');
  const seen = new Set<string>();
  for (const m of text.matchAll(DATA_RE)) {
    boundaries.consume(m[2] !== undefined);
    const attrs = m[1] ?? '';
    const body = m[2] ?? '';
    const name = readXmlAttributes(attrs, STRING_RESOURCE_ATTRIBUTES)?.get('name');
    if (!name) { rejected++; continue; }
    const key = xmlUnescape(name);
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    const value = readXmlTextElement(body, 'value', VALUE_ATTRIBUTES, true);
    if (value == null) { rejected++; continue; }
    rows.push([key, decodeXmlElementText(value.value)]);
  }
  if (!boundaries.allConsumed()) return { rows: [], rejected: 1 };
  return { rows, rejected };
}
