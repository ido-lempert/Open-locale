// RESX (.NET XML resources) interchange. Subset: one <root>, flat <data>
// entries with a name attribute and a <value> child. <resheader> rows are
// emitted on export for tool compatibility and ignored on import, as are
// plain <comment> children: neither survives a round trip.
// An allowlisted System.String declaration is treated exactly like an untyped
// string. An entry with any other type or a MIME declaration is not a
// translation (a bitmap, an icon, a file reference): it is skipped and counted
// apart, the way other formats count non-translatable entries. <metadata>
// sections and <assembly> aliases describe the resource file, not a
// translation: they are ignored on import and never emitted. Inner markup
// inside <value> is rejected, not silently dropped. CDATA in a direct <value> or <comment> of a string or metadata entry is literal text. The reader is a lexical scan, not an XML parser: it has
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
const STRING_RESOURCE_ATTRIBUTES = new Set(['name', 'xml:space', 'type', 'mimetype']);
const DOCUMENT_METADATA_RE = /<(metadata|assembly)(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/\1[ \t\r\n]*>)/g;
// These literals describe ordinary text. Never resolve an assembly or use
// type conversion, file references, or deserialization to interpret them.
const STRING_TYPES = new Set([
  'System.String',
  'System.String, mscorlib',
  'System.String, System.Private.CoreLib',
]);
const STRING_DISPLAY_NAME = /^System\.String, (mscorlib|System\.Private\.CoreLib), Version=[0-9]{1,5}(?:\.[0-9]{1,5}){3}, Culture=neutral, PublicKeyToken=([0-9a-f]{16})$/;
const STRING_ASSEMBLY_NAMES: ReadonlyMap<string, string> = new Map([
  ['mscorlib', 'b77a5c561934e089'],
  ['System.Private.CoreLib', '7cec85d7bea7798e'],
]);

function isDeclaredString(rawType: string): boolean {
  const type = xmlUnescape(rawType);
  if (STRING_TYPES.has(type)) return true;
  const display = STRING_DISPLAY_NAME.exec(type);
  return display !== null && STRING_ASSEMBLY_NAMES.get(display[1]) === display[2];
}

const VALUE_ATTRIBUTES = new Set(['xml:space']);
const COMMENT_ATTRIBUTES: ReadonlySet<string> = new Set();
const ROOT_SCHEMA_PREFIXES: ReadonlyMap<string, string> = new Map([
  ['xmlns:xsd', 'http://www.w3.org/2001/XMLSchema'],
  ['xmlns:xs', 'http://www.w3.org/2001/XMLSchema'],
  ['xmlns:msdata', 'urn:schemas-microsoft-com:xml-msdata'],
]);

function hasOnlyXmlCharacters(text: string): boolean {
  for (const char of text) if (!isXmlChar(char.codePointAt(0)!)) return false;
  return true;
}

const XML_WHITESPACE = /^[ \t\r\n]*$/;

function hasOnlyStringChildren(body: string, value: [number, number], comment?: [number, number]): boolean {
  const spans = comment ? [value, comment].sort((a, b) => a[0] - b[0]) : [value];
  let end = 0;
  for (const [start, next] of spans) {
    if (!XML_WHITESPACE.test(body.slice(end, start))) return false;
    end = next;
  }
  return XML_WHITESPACE.test(body.slice(end));
}

const whitespaceModeRejected = () => ({rows: [], rejected: 1, invalidWhitespaceMode: true as const});

export function parseResx(text: string): { rows: [string, string][]; rejected: number; nonTranslatableSkipped?: number; invalidWhitespaceMode?: true } {
  const rows: [string, string][] = [];
  let rejected = 0;
  let nonTranslatableSkipped = 0;
  const withEscapedCdata = escapeXmlCdata(text, path =>
    path.length === 3 && path[0] === 'root' && (
      ((path[1] === 'data' || path[1] === 'metadata') && (path[2] === 'value' || path[2] === 'comment')) ||
      (path[1] === 'resheader' && path[2] === 'value')));
  if (withEscapedCdata === null) return { rows, rejected: 1, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  text = withEscapedCdata;
  // Disabled resources inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;
  if (rejected > 0) return { rows, rejected, nonTranslatableSkipped };
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    // DTDs are outside the subset and would change parsing semantics (entity
    // expansion, external resolution): reject the document outright.
    return { rows, rejected: 1, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  }
  const document = readXmlDocumentEnvelope(text, 'root');
  if (!document) return { rows, rejected: 1, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  if (!hasValidXmlWhitespaceMode(document.attributes)) return whitespaceModeRejected();
  for (const [name, value] of document.attributes) {
    // Schema-only prefixes may be declared here instead of on the ignored
    // schema element. An empty default binding keeps resource names unqualified.
    if (name.startsWith('xmlns:') ? ROOT_SCHEMA_PREFIXES.get(name) !== xmlUnescape(value) : name === 'xmlns' && value !== '') {
      return { rows, rejected: 1, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
    }
  }
  text = document.body;
  // Verify scope on the intact tree: stripping an annotation first could
  // erase markup inside a resource value, or hide an invalid nested record.
  if (!hasDirectXmlRecords(text, 'data', 'metadata', 'assembly')) return { rows, rejected: 1 };
  // Only direct root annotations reach this point. Keep their contents out
  // of the translation scan.
  text = text.replace(DOCUMENT_METADATA_RE, '');
  if (/<(?:metadata|assembly)(?=[ \t\r\n/>])/.test(text)) return { rows, rejected: 1 };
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
    if (!name) { rejected++; continue; }
    if (attributes?.get('mimetype') !== undefined || (type !== undefined && !isDeclaredString(type))) {
      nonTranslatableSkipped++;
      continue;
    }
    const key = xmlUnescape(name);
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    const value = readXmlTextElement(body, 'value', VALUE_ATTRIBUTES, true);
    const comment = readXmlTextElement(body, 'comment', COMMENT_ATTRIBUTES, true);
    if (value == null || comment === null || !hasOnlyStringChildren(body, value.span, comment?.span) ||
        (comment && !hasOnlyXmlCharacters(comment.value))) { rejected++; continue; }
    if (!hasValidXmlWhitespaceMode(value.attributes)) return whitespaceModeRejected();
    rows.push([key, decodeXmlElementText(value.value)]);
  }
  if (!boundaries.allConsumed()) return { rows: [], rejected: 1, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  return { rows, rejected, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
}
