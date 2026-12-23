// Android strings.xml interchange. Subset: <string name="...">text</string> entries
// and direct <item type="string"> aliases, including self-closing empty values,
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
import { scanXmlRecords, trackXmlRecordBoundaries } from './xml-record-boundaries';
import { decodeXmlElementText, decodeXmlEntities, escapeXmlAttribute, escapeXmlText, isXmlChar } from './xml-entities';

// AAPT2's default check for plain translatable <string> values. This is
// narrower than runtime formatter validation (and does not apply to plurals).
export function hasAndroidNonPositionalSubstitutions(value: string): boolean {
  // The compiler treats %% and %n as non-arguments. It recognizes indexed
  // specifiers, width-only tokens ending at EOF, and some Time.format codes.
  const directives = /%(?:[%n]|([0-9]+\$|[0-9]+(?![\s\S]))|(?:<\$?)?[-#+ ,(0-9]*([\s\S]|$))/g;
  let count = 0, hasUnindexed = false;
  for (const token of value.matchAll(directives)) {
    if (token[0] === '%%' || token[0] === '%n' || token[0] === '%') continue;
    const [,indexed,conversion] = token;
    if (conversion && 'DFKMWZkmwyz'.includes(conversion)) return false;
    count++;
    if (!indexed) hasUnindexed = true;
  }
  return count > 1 && hasUnindexed;
}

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
// AAPT2 reads tokens such as item types and quantities after XML decoding,
// then strips enclosing XML whitespace. Keep other characters significant.
const trimXmlEdges = (value: string): string => value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
const decodeAndroidToken = (value: string | undefined): string => trimXmlEdges(xmlUnescape(value ?? ''));

// Android resource entries use XID_Start/XID_Continue, with underscore
// allowed initially and dot/dash after the first position. The verified
// AAPT2 build rejects supplementary characters and join controls in names.
export const isAndroidResourceName = (name: string): boolean =>
  !/[\u200c\u200d\u{10000}-\u{10ffff}]/u.test(name) && /^[\p{XID_Start}_][\p{XID_Continue}.\-]*$/u.test(name);
// AAPT2 accepts lower case, upper case and initial capitals, not arbitrary
// mixed case. A missing attribute defaults to true; a present blank is invalid.
function readAndroidBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return true;
  const flag = decodeAndroidToken(value);
  if (flag === 'true' || flag === 'TRUE' || flag === 'True') return true;
  if (flag === 'false' || flag === 'FALSE' || flag === 'False') return false;
  return undefined;
}
const TOOLS_NAMESPACE = 'http://schemas.android.com/tools';
const STRING_ATTRIBUTES = new Set(['name', 'translatable', 'formatted']);
const TYPED_STRING_ATTRIBUTES = new Set([...STRING_ATTRIBUTES, 'type']);
const PLURAL_ATTRIBUTES = new Set(['name', 'translatable']);
const ITEM_ATTRIBUTES = new Set(['quantity']);

function androidLintAnnotation(name: string, uri: string): string | undefined {
  const prefix = /^xmlns:([A-Za-z_][A-Za-z0-9._-]*)$/.exec(name)?.[1];
  if (prefix && prefix !== 'xml' && prefix !== 'xmlns' && xmlUnescape(uri) === TOOLS_NAMESPACE) {
    return `${prefix}:ignore`;
  }
  return undefined;
}

function hasValidLintAnnotation(attrs: ReadonlyMap<string, string>, annotations: ReadonlySet<string>): boolean {
  let count = 0;
  for (const name of attrs.keys()) {
    if (!name.startsWith('xmlns:') && name.endsWith(':ignore') && (!annotations.has(name) || ++count > 1)) return false;
  }
  return true;
}

function readResourceAttributes(tail: string, allowed: ReadonlySet<string>, annotations: ReadonlySet<string>) {
  const attrs = readXmlAttributes(tail);
  if (!attrs) return null;
  let local: Set<string> | undefined;
  for (const [name, uri] of attrs) {
    if (!name.startsWith('xmlns:')) continue;
    const annotation = androidLintAnnotation(name, uri);
    if (!annotation) return null;
    (local ??= new Set(annotations)).add(annotation);
  }
  const scope = local ?? annotations;
  if (!hasValidLintAnnotation(attrs, scope)) return null;
  for (const name of attrs.keys()) {
    if (!name.startsWith('xmlns:') && !allowed.has(name) && !scope.has(name)) return null;
  }
  return { attrs, annotations: scope };
}

// Protected rows are validated but not stored. For writable strings,
// formatted=false remains out of scope because the store cannot preserve it.
function readResource(tail: string, allowed: ReadonlySet<string>, annotations: ReadonlySet<string>) {
  const fields = readResourceAttributes(tail, allowed, annotations);
  if (!fields) return undefined;
  const name = decodeAndroidToken(fields.attrs.get('name'));
  if (!isAndroidResourceName(name)) return undefined;
  const translatable = readAndroidBoolean(fields.attrs.get('translatable'));
  const formatted = readAndroidBoolean(fields.attrs.get('formatted'));
  if (translatable === undefined || formatted === undefined || (translatable && !formatted)) return undefined;
  return { name, translatable, annotations: fields.annotations };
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
    if (s[i] === '\\') {
      // AAPT2 ignores a final unpaired backslash. Doubling it stores one.
      if (i + 1 === s.length) break;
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
      // All other escapes quote the following character literally, including
      // spaces and punctuation. Do not process that character a second time.
      out += c;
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
  nonTranslatableKeys?: string[]; rejectedReferences?: number; rejectedApostrophes?: number; rejectedNamespace?: true;
} {
  const rows: [string, string][] = [];
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  let rejectedReferences = 0;
  let rejectedApostrophes = 0;
  const nonTranslatableKeys: string[] = [];
  const withEscapedCdata = escapeXmlCdata(text, (path, tail) => path[0] === 'resources' &&
    ((path.length === 2 && (path[1] === 'string' ||
      (path[1] === 'item' && decodeAndroidToken(readXmlAttributes(tail)?.get('type')) === 'string'))) ||
      (path.length === 3 && path[1] === 'plurals' && path[2] === 'item')));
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
  // An inherited default namespace would qualify the root and all of its
  // unprefixed resource tags. AAPT2 requires an unqualified <resources> root.
  if (xmlUnescape(document.attributes.get('xmlns') ?? '') !== '') {
    return { rows, plurals, rejected: 1, rejectedNamespace: true };
  }
  const annotations = new Set<string>();
  for (const [name, uri] of document.attributes) {
    const annotation = androidLintAnnotation(name, uri);
    if (annotation) annotations.add(annotation);
  }
  if (!hasValidLintAnnotation(document.attributes, annotations)) return { rows, plurals, rejected: 1 };
  text = document.body;
  // Read direct <string> and <item type="string"> through the same plain-text rules.
  // Plural quantities belong to <plurals>. Reject typed plural resources:
  // AAPT2 emits an alias or styled string rather than a quantity map.
  const strings: { resource: ReturnType<typeof readResource>; value: string }[] = [];
  const validStructure = scanXmlRecords(text, ['string', 'plurals'], (tag, tail, depth, valueStart, valueEnd) => {
    if (tag === 'string') {
      strings.push({ resource: readResource(tail, STRING_ATTRIBUTES, annotations), value: text.slice(valueStart, valueEnd) });
    } else if (tag === 'item') {
      const attrs = readXmlAttributes(tail);
      const type = decodeAndroidToken(attrs?.get('type'));
      if (type === 'plurals' || (depth === 0 && !type)) return false;
      if (type === 'string') {
        if (depth !== 0) return false;
        const resource = readResource(tail, TYPED_STRING_ATTRIBUTES, annotations);
        strings.push({ resource, value: text.slice(valueStart, valueEnd) });
      }
    }
    return true;
  });
  for (const { resource, value } of strings) {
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
  if (!validStructure) return { rows: [], plurals: [], rejected: rejected + 1 };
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
      const rawQuantity = readResourceAttributes(im[1], ITEM_ATTRIBUTES, resource.annotations)?.attrs.get('quantity');
      // Validate and detect duplicates using the canonical category.
      const quantity = decodeAndroidToken(rawQuantity);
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
  if (!pluralBoundaries.allConsumed()) return { rows: [], plurals: [], rejected: rejected + 1 };
  // String arrays are outside this subset and must not be silently dropped.
  rejected += (text.match(/<string-array[ \t\r\n/>]/g) ?? []).length;
  return { rows, plurals, rejected, ...(nonTranslatableKeys.length ? { nonTranslatableKeys } : {}),
    ...(rejectedReferences ? { rejectedReferences } : {}), ...(rejectedApostrophes ? { rejectedApostrophes } : {}) };
}
