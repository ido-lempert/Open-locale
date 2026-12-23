// Android strings.xml interchange. Subset: <string name="...">text</string> entries
// and self-closing named strings for explicitly empty values,
// plus <plurals name="..."><item quantity="...">text</item></plurals> where quantity
// is one of the six CLDR categories (zero/one/two/few/many/other). Keys with dots
// are legal Android names, so mapping is 1:1. No string-array, no inner markup, no
// xliff namespace annotations.
// Escaping follows Android conventions: XML entities plus backslash-escaped quotes,
// newlines written as the two-character sequence \n. Import also reads
// four-digit Android Unicode escapes for characters representable in XML. CDATA
// in direct strings and plural items still uses the same Android escapes.

import { escapeXmlCdata } from './xml-cdata';
import { readXmlAttributes } from './xml-attributes';
import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { hasDirectXmlRecords, trackXmlRecordBoundaries } from './xml-record-boundaries';
import { decodeXmlElementText, decodeXmlEntities, escapeXmlAttribute, escapeXmlText, isXmlChar } from './xml-entities';

// Canonical CLDR category order for deterministic output.
const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];

export function toAndroidXml(rows: [string, string][], plurals: [string, Record<string, string>][] = []): string {
  // Backslashes first: every later replacement introduces them, and a literal
  // backslash in the stored value must survive the roundtrip.
  const escValue = (v: string) => {
    const escaped = escapeXmlText(v.replace(/\\/g, '\\\\'))
      .replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t')
      // A stored literal like @string/title must not turn into an Android alias.
      .replace(/[@?]/g, '\\$&');
    // Android collapses unquoted space runs and carriage returns, and trims edge spaces.
    return /^ | $| {2}|\r/.test(v) ? `"${escaped}"` : escaped;
  };
  const body = rows
    .map(([k, v]) => `    <string name="${escapeXmlAttribute(k)}">${escValue(v)}</string>`)
    .concat(plurals.map(([k, forms]) => {
      const items = CLDR_ORDER.filter((c) => c in forms)
        .map((c) => `        <item quantity="${c}">${escValue(forms[c])}</item>`)
        .join('\n');
      return `    <plurals name="${escapeXmlAttribute(k)}">\n${items}\n    </plurals>`;
    }))
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${body}\n</resources>\n`;
}

const xmlUnescape = decodeXmlEntities;
const TOOLS_NAMESPACE = 'http://schemas.android.com/tools';
const STRING_ATTRIBUTES = new Set(['name', 'translatable', 'formatted']);
const PLURAL_ATTRIBUTES = new Set(['name', 'translatable']);
const ITEM_ATTRIBUTES = new Set(['quantity']);

function hasValidLintAnnotation(attrs: ReadonlyMap<string, string>, annotations: ReadonlySet<string>): boolean {
  let count = 0;
  for (const name of attrs.keys()) {
    if (!name.startsWith('xmlns:') && name.endsWith(':ignore') && (!annotations.has(name) || ++count > 1)) return false;
  }
  return true;
}

function readResourceAttributes(tail: string, allowed: ReadonlySet<string>, annotations: ReadonlySet<string>) {
  const attrs = readXmlAttributes(tail);
  if (!attrs || !hasValidLintAnnotation(attrs, annotations)) return null;
  for (const name of attrs.keys()) if (!allowed.has(name) && !annotations.has(name)) return null;
  return attrs;
}

// Protected rows are validated but not stored. For any supported string,
// formatted=false remains out of scope because the store cannot preserve it.
function readResource(tail: string, allowed: ReadonlySet<string>, annotations: ReadonlySet<string>) {
  const attrs = readResourceAttributes(tail, allowed, annotations);
  const name = attrs?.get('name');
  if (!name) return undefined;
  const translatable = xmlUnescape(attrs?.get('translatable') ?? 'true');
  const formatted = xmlUnescape(attrs?.get('formatted') ?? 'true');
  if ((translatable !== 'true' && translatable !== 'false') || formatted !== 'true') return undefined;
  return { name: xmlUnescape(name), translatable: translatable === 'true' };
}

// AAPT2 checks references on XML-decoded, edge-trimmed text before Android
// string quoting or backslash unescaping. An active reference is not plain
// text: exporting it as a literal would silently change the app's behavior.
const RESOURCE_TYPES = new Set([
  'anim', 'animator', 'array', 'attr', '^attr-private', 'bool', 'color', 'configVarying',
  'dimen', 'drawable', 'font', 'fraction', 'id', 'integer', 'interpolator', 'layout',
  'macro', 'menu', 'mipmap', 'navigation', 'plurals', 'raw', 'string', 'style',
  'styleable', 'transition', 'xml',
]);
function hasActiveReference(decoded: string): boolean {
  const ref = decoded.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
  if (ref === '@null' || ref === '@empty') return true;
  if (ref.startsWith('?')) return /^\?(?:[^:/]+:)?(?:attr\/)?[^/:]+$/.test(ref);
  const type = /^@[+*]?(?:[^:/]+:)?([^:/]+)\/[\s\S]+$/.exec(ref)?.[1];
  if (!type) return false;
  const dot = type.indexOf('.');
  return RESOURCE_TYPES.has(dot > 0 && dot < type.length - 1 ? type.slice(0, dot) : type);
}

const XML_WHITESPACE = /[ \t\r\n]/;
const UNESCAPED_APOSTROPHE = Symbol('unescaped Android apostrophe');

// Sequential left-to-right scan: replace- chains get \\\\n (escaped backslash +
// 'n') wrong by turning it into a newline; the roundtrip must stay lossless.
const unescapeValue = (decoded: string): string | null | typeof UNESCAPED_APOSTROPHE => {
  // AAPT2 trims raw surrounding XML whitespace before scanning. Unescaped
  // quotes toggle whitespace preservation anywhere in the value; escaped
  // quotes are consumed by the escape branch and stay literal.
  let start = 0, end = decoded.length;
  while (start < end && XML_WHITESPACE.test(decoded[start])) start++;
  while (end > start && XML_WHITESPACE.test(decoded[end - 1])) end--;
  const s = decoded.slice(start, end);
  let quoted = false;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const c = s[++i];
      if (c === 'n') { out += '\n'; continue; }
      if (c === 't') { out += '\t'; continue; }
      if (c === 'u') {
        const hex = s.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
        const cp = Number.parseInt(hex, 16);
        if (!isXmlChar(cp)) return null;
        out += String.fromCodePoint(cp);
        i += 4;
        continue;
      }
      if (c === "'") { out += "'"; continue; }
      if (c === '"') { out += '"'; continue; }
      if (c === '\\') { out += '\\'; continue; }
      if (c === '@' || c === '?') { out += c; continue; }
      out += '\\' + c; // unknown escape: keep both characters, never drop data
      continue;
    }
    if (s[i] === '"') {
      quoted = !quoted;
      continue;
    }
    if (!quoted && s[i] === "'") return UNESCAPED_APOSTROPHE;
    if (!quoted && XML_WHITESPACE.test(s[i])) {
      // Collapse only raw XML whitespace. Spaces produced by Android escapes
      // have already been appended and are never trimmed or collapsed.
      while (i + 1 < s.length && XML_WHITESPACE.test(s[i + 1])) i++;
      out += ' ';
      continue;
    }
    out += s[i];
  }
  return out;
};

export function parseAndroidXml(text: string): {
  rows: [string, string][]; plurals: [string, Record<string, string>][]; rejected: number;
  nonTranslatableKeys?: string[]; rejectedReferences?: number; rejectedApostrophes?: number;
} {
  const rows: [string, string][] = [];
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  let rejectedReferences = 0;
  let rejectedApostrophes = 0;
  const nonTranslatableKeys: string[] = [];
  const withEscapedCdata = escapeXmlCdata(text, path => path[0] === 'resources' &&
    ((path.length === 2 && path[1] === 'string') || (path.length === 3 && path[1] === 'plurals' && path[2] === 'item')));
  if (withEscapedCdata === null) return { rows, plurals, rejected: 1 };
  text = withEscapedCdata;
  // Comments are not resources, even when they contain valid-looking tags.
  // Remove complete comments before scanning, reject invalid/unfinished ones.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;

  if (rejected || /<!DOCTYPE|<!ENTITY/i.test(text)) return { rows, plurals, rejected: rejected || 1 };
  const document = readXmlDocumentEnvelope(text, 'resources', true);
  if (!document) return { rows, plurals, rejected: 1 };
  const annotations = new Set<string>();
  for (const [name, uri] of document.attributes) {
    const prefix = /^xmlns:([A-Za-z][A-Za-z0-9-]*)$/.exec(name)?.[1];
    if (prefix && prefix !== 'xml' && prefix !== 'xmlns' && xmlUnescape(uri) === TOOLS_NAMESPACE) {
      annotations.add(`${prefix}:ignore`);
    }
  }
  if (!hasValidLintAnnotation(document.attributes, annotations)) return { rows, plurals, rejected: 1 };
  text = document.body;
  // Only named plain strings are supported. A self-closing named tag has
  // the same explicit empty value as <string name="..."></string>.
  const re = /<string(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/string[ \t\r\n]*>)/g;
  const stringBoundaries = trackXmlRecordBoundaries(text, 'string');
  for (const m of text.matchAll(re)) {
    stringBoundaries.consume(m[2] !== undefined);
    const resource = readResource(m[1], STRING_ATTRIBUTES, annotations);
    const value = m[2] ?? '';
    if (!resource || /<[a-zA-Z/]/.test(value)) { rejected++; continue; }
    const xmlDecoded = decodeXmlElementText(value);
    if (resource.translatable && hasActiveReference(xmlDecoded)) { rejected++; rejectedReferences++; continue; }
    const decoded = unescapeValue(xmlDecoded);
    if (typeof decoded !== 'string') {
      if (decoded === UNESCAPED_APOSTROPHE) rejectedApostrophes++;
      rejected++;
      continue;
    }
    if (resource.translatable) rows.push([resource.name, decoded]);
    else nonTranslatableKeys.push(resource.name);
  }
  // <plurals name="..."><item quantity="cat">text</item>*</plurals>: quantity must
  // be a CLDR category, unique within the element; inner markup unsupported.
  const pre = /<plurals(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/plurals[ \t\r\n]*>)/g;
  const onlyXmlWhitespace = /^[ \t\r\n]*$/;
  const pluralBoundaries = trackXmlRecordBoundaries(text, 'plurals');
  for (const pm of text.matchAll(pre)) {
    pluralBoundaries.consume(pm[2] !== undefined);
    const resource = readResource(pm[1], PLURAL_ATTRIBUTES, annotations);
    if (!resource || pm[2] === undefined) { rejected++; continue; }
    const body = pm[2];
    const forms: Record<string, string> = {};
    let ok = true;
    let end = 0;
    const ire = /<item(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/item[ \t\r\n]*>)/g;
    let im: RegExpExecArray | null;
    while ((im = ire.exec(body)) !== null) {
      const quantity = readResourceAttributes(im[1], ITEM_ATTRIBUTES, annotations)?.get('quantity');
      const value = im[2] ?? '';
      if (!onlyXmlWhitespace.test(body.slice(end, im.index)) || !quantity || !CLDR_ORDER.includes(quantity) ||
          Object.prototype.hasOwnProperty.call(forms, quantity) || /<[a-zA-Z/]/.test(value)) { ok = false; break; }
      const xmlDecoded = decodeXmlElementText(value);
      if (resource.translatable && hasActiveReference(xmlDecoded)) { rejectedReferences++; ok = false; break; }
      const decoded = unescapeValue(xmlDecoded);
      if (typeof decoded !== 'string') {
        if (decoded === UNESCAPED_APOSTROPHE) rejectedApostrophes++;
        ok = false;
        break;
      }
      forms[quantity] = decoded;
      end = ire.lastIndex;
    }
    if (!ok || end === 0 || !onlyXmlWhitespace.test(body.slice(end))) { rejected++; continue; }
    if (resource.translatable) plurals.push([resource.name, forms]);
    else nonTranslatableKeys.push(resource.name);
  }
  const boundaryErrors = Number(!stringBoundaries.allConsumed()) + Number(!pluralBoundaries.allConsumed());
  if (boundaryErrors) return { rows: [], plurals: [], rejected: rejected + boundaryErrors };
  if (!hasDirectXmlRecords(text, 'string', 'plurals')) return { rows: [], plurals: [], rejected: rejected + 1 };
  // String arrays are outside this subset and must not be silently dropped.
  rejected += (text.match(/<string-array[ \t\r\n/>]/g) ?? []).length;
  return { rows, plurals, rejected, ...(nonTranslatableKeys.length ? { nonTranslatableKeys } : {}),
    ...(rejectedReferences ? { rejectedReferences } : {}), ...(rejectedApostrophes ? { rejectedApostrophes } : {}) };
}
