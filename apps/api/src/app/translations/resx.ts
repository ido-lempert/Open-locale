// RESX (.NET XML resources) interchange. Subset: one <root>, flat <data>
// entries with a name attribute and a <value> child. <resheader> rows are
// emitted on export for tool compatibility and ignored on import, as are
// <comment> children: neither survives a round trip, and that is explicit.
// Typed or binary resources (type/mimetype attributes), <metadata> sections,
// assembly references and inner markup inside <value> are rejected, never
// silently dropped. CDATA in a direct string <value> is literal text. The reader is a lexical scan, not an XML parser: it has
// no DTD or entity processing at all, so anything that would require it is
// rejected fail-closed rather than resolved or left literal: any DOCTYPE or
// ENTITY declaration rejects the whole document, and any entity reference
// beyond the five predefined XML ones and valid numeric character references
// (e.g. &#65; &#x41;) rejects the entry, including numeric references to
// characters XML forbids (NUL, lone surrogates, out of range). No external resolution is possible.
// Literal line endings in values follow XML 1.0 normalization. Other
// whitespace is not trimmed; export uses xml:space="preserve" and refers to
// carriage returns numerically so they round-trip.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute, isXmlChar } from './xml-entities';
import { readXmlAttributes } from './xml-attributes';
import { readXmlTextElement } from './xml-text-element';
import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { hasDirectXmlRecords, trackXmlRecordBoundaries } from './xml-record-boundaries';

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

// Convert CDATA to equivalent escaped text only in a direct string value.
// Tokenize first so comment text, tag-like CDATA content, and unsupported
// declarations cannot influence the later lexical resource scan.
function escapeResourceCdata(text: string): string | null {
  if (!text.includes('<![CDATA[')) return text;
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[^<>]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)(?=[ \t\r\n/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
  const path: string[] = [];
  const chunks: string[] = [];
  let end = 0;
  for (const token of text.matchAll(tokens)) {
    const textBefore = text.slice(end, token.index);
    if (textBefore.includes('<')) return null;
    chunks.push(textBefore);
    end = token.index + token[0].length;
    const [, cdata, close, tag, tail] = token;
    if (cdata !== undefined) {
      if (path.length !== 3 || path[0] !== 'root' || path[1] !== 'data' || path[2] !== 'value') return null;
      for (const char of cdata) if (!isXmlChar(char.codePointAt(0)!)) return null;
      chunks.push(escapeXmlText(cdata.replace(/\r\n?/g, '\n')));
      continue;
    }
    if (tag) {
      if (close) {
        if (!/^[ \t\r\n]*$/.test(tail) || path.pop() !== tag) return null;
      } else if (!tail.endsWith('/')) path.push(tag);
    }
    chunks.push(token[0]);
  }
  const rest = text.slice(end);
  if (path.length || rest.includes('<')) return null;
  chunks.push(rest);
  return chunks.join('');
}

export function parseResx(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  let rejected = 0;
  const withEscapedCdata = escapeResourceCdata(text);
  if (withEscapedCdata === null) return { rows, rejected: 1 };
  text = withEscapedCdata;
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
  if (!hasDirectXmlRecords(text, 'data')) return { rows, rejected: 1 };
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
