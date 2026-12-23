// RESX (.NET XML resources) interchange. Subset: one <root>, flat <data>
// entries with a name attribute and a <value> child. <resheader> rows are
// emitted on export for tool compatibility and ignored on import, as are
// plain <comment> children: neither survives a round trip.
// An allowlisted System.String declaration is treated exactly like an untyped
// string. Other types, any MIME declaration, <metadata>, assembly references
// and inner markup inside <value> are rejected, not silently dropped. CDATA in a direct string <value> or <comment> is literal text. The reader is a lexical scan, not an XML parser: it has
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
import { escapeXmlCdata } from './xml-cdata';
import { hasValidXmlWhitespaceMode, readXmlAttributes } from './xml-attributes';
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
const STRING_RESOURCE_ATTRIBUTES = new Set(['name', 'xml:space', 'type']);
// These literals describe ordinary text. Never resolve an assembly or use
// type conversion, file references, or deserialization to interpret them.
const STRING_TYPES = new Set([
  'System.String',
  'System.String, mscorlib',
  'System.String, mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089',
]);
const VALUE_ATTRIBUTES = new Set(['xml:space']);
const COMMENT_ATTRIBUTES: ReadonlySet<string> = new Set();
const XML_SCHEMA_NAMESPACE = 'http://www.w3.org/2001/XMLSchema';

function isValidResourceComment(body: string): boolean {
  const comment = readXmlTextElement(body, 'comment', COMMENT_ATTRIBUTES, true);
  if (comment === undefined) return true;
  if (comment === null) return false;
  for (const char of comment.value) if (!isXmlChar(char.codePointAt(0)!)) return false;
  return true;
}

const whitespaceModeRejected = () => ({rows: [], rejected: 1, invalidWhitespaceMode: true as const});

export function parseResx(text: string): { rows: [string, string][]; rejected: number; invalidWhitespaceMode?: true } {
  const rows: [string, string][] = [];
  let rejected = 0;
  const withEscapedCdata = escapeXmlCdata(text, path =>
    path.length === 3 && path[0] === 'root' && path[1] === 'data' && (path[2] === 'value' || path[2] === 'comment'));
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
  if (!document) return { rows, rejected: 1 };
  if (!hasValidXmlWhitespaceMode(document.attributes)) return whitespaceModeRejected();
  for (const [name, value] of document.attributes) {
    // Schema-only prefixes may be declared here instead of on the ignored
    // schema element. Never resolve a namespace URI or accept a default namespace.
    if (name === 'xmlns' || (name.startsWith('xmlns:') &&
        ((name !== 'xmlns:xsd' && name !== 'xmlns:xs') || xmlUnescape(value) !== XML_SCHEMA_NAMESPACE))) {
      return { rows, rejected: 1 };
    }
  }
  text = document.body;
  if (!hasDirectXmlRecords(text, 'data')) return { rows, rejected: 1 };
  if (/<(?:metadata|assembly)(?=[ \t\r\n/>])/.test(text)) {
    // <metadata> sections and assembly aliases are outside the subset.
    return { rows, rejected: 1 };
  }
  const boundaries = trackXmlRecordBoundaries(text, 'data');
  const seen = new Set<string>();
  for (const m of text.matchAll(DATA_RE)) {
    boundaries.consume(m[2] !== undefined);
    const attrs = m[1] ?? '';
    const body = m[2] ?? '';
    const attributes = readXmlAttributes(attrs, STRING_RESOURCE_ATTRIBUTES);
    if (!hasValidXmlWhitespaceMode(attributes)) return whitespaceModeRejected();
    const name = attributes?.get('name');
    const type = attributes?.get('type');
    if (!name || (type !== undefined && !STRING_TYPES.has(xmlUnescape(type)))) { rejected++; continue; }
    const key = xmlUnescape(name);
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    const value = readXmlTextElement(body, 'value', VALUE_ATTRIBUTES, true);
    if (value == null || !isValidResourceComment(body)) { rejected++; continue; }
    if (!hasValidXmlWhitespaceMode(value.attributes)) return whitespaceModeRejected();
    rows.push([key, decodeXmlElementText(value.value)]);
  }
  if (!boundaries.allConsumed()) return { rows: [], rejected: 1 };
  return { rows, rejected };
}
