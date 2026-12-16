// Android strings.xml interchange. Subset: <string name="...">text</string> entries
// and self-closing named strings for explicitly empty values,
// plus <plurals name="..."><item quantity="...">text</item></plurals> where quantity
// is one of the six CLDR categories (zero/one/two/few/many/other). Keys with dots
// are legal Android names, so mapping is 1:1. No string-array, no inner markup, no
// xliff namespace annotations.
// Escaping follows Android conventions: XML entities plus backslash-escaped quotes,
// newlines written as the two-character sequence \n.

import { readXmlAttributes } from './xml-attributes';
import { decodeXmlEntities } from './xml-entities';

const xmlEscape = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Attribute values additionally need quotes escaped, or a key containing '"'
// would break out of the attribute and produce malformed XML on export.
const xmlAttrEscape = (v: string) =>
  xmlEscape(v).replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// Canonical CLDR category order for deterministic output.
const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];

export function toAndroidXml(rows: [string, string][], plurals: [string, Record<string, string>][] = []): string {
  // Backslashes first: every later replacement introduces them, and a literal
  // backslash in the stored value must survive the roundtrip.
  const escValue = (v: string) => {
    const escaped = xmlEscape(v.replace(/\\/g, '\\\\'))
      .replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t')
      // A stored literal like @string/title must not turn into an Android alias.
      .replace(/[@?]/g, '\\$&');
    // Android collapses unquoted space runs and trims edge spaces.
    return /^ | $| {2}/.test(v) ? `"${escaped}"` : escaped;
  };
  const body = rows
    .map(([k, v]) => `    <string name="${xmlAttrEscape(k)}">${escValue(v)}</string>`)
    .concat(plurals.map(([k, forms]) => {
      const items = CLDR_ORDER.filter((c) => c in forms)
        .map((c) => `        <item quantity="${c}">${escValue(forms[c])}</item>`)
        .join('\n');
      return `    <plurals name="${xmlAttrEscape(k)}">\n${items}\n    </plurals>`;
    }))
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${body}\n</resources>\n`;
}

const xmlUnescape = decodeXmlEntities;

// Sequential left-to-right scan: replace- chains get \\\\n (escaped backslash +
// 'n') wrong by turning it into a newline; the roundtrip must stay lossless.
const unescapeValue = (v: string) => {
  const decoded = xmlUnescape(v);
  // A single full-value quote pair is Android syntax, not literal text.
  // Do not peel escaped quotes or try to parse mixed quoted segments.
  const s = /^"((?:\\[\s\S]|[^"\\])*)"$/.exec(decoded)?.[1] ?? decoded;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      const c = s[++i];
      if (c === 'n') { out += '\n'; continue; }
      if (c === 't') { out += '\t'; continue; }
      if (c === "'") { out += "'"; continue; }
      if (c === '"') { out += '"'; continue; }
      if (c === '\\') { out += '\\'; continue; }
      if (c === '@' || c === '?') { out += c; continue; }
      out += '\\' + c; // unknown escape: keep both characters, never drop data
      continue;
    }
    out += s[i];
  }
  return out;
};

export function parseAndroidXml(text: string): { rows: [string, string][]; plurals: [string, Record<string, string>][]; rejected: number } {
  const rows: [string, string][] = [];
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  // Comments are not resources, even when they contain valid-looking tags.
  // Remove complete comments before scanning, reject invalid/unfinished ones.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;

  if (!/<resources[\s>]/.test(text)) {
    // No <resources> root: not an Android strings document. Reject instead
    // of silently importing zero keys (wrong-format file pick).
    return { rows, plurals, rejected: 1 };
  }
  // Only named plain strings are supported. A self-closing named tag has
  // the same explicit empty value as <string name="..."></string>.
  const re = /<string(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/string[ \t\r\n]*>)/g;
  const nameAttributes = new Set(['name']);
  let m: RegExpExecArray | null;
  let matched = 0;
  while ((m = re.exec(text)) !== null) {
    matched++;
    const name = readXmlAttributes(m[1], nameAttributes)?.get('name');
    const value = m[2] ?? '';
    if (name === undefined || /<[a-zA-Z/]/.test(value)) { rejected++; continue; }
    rows.push([xmlUnescape(name), unescapeValue(value)]);
  }
  // Count malformed and nameless tags instead of silently dropping them.
  const attempted = (text.match(/<string(?=[ \t\r\n/>]|$)/g) ?? []).length;
  rejected += Math.max(0, attempted - matched);
  // <plurals name="..."><item quantity="cat">text</item>*</plurals>: quantity must
  // be a CLDR category, unique within the element; inner markup unsupported.
  const pre = /<plurals(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/plurals[ \t\r\n]*>)/g;
  const itemAttributes = new Set(['quantity']);
  const onlyXmlWhitespace = /^[ \t\r\n]*$/;
  let pm: RegExpExecArray | null;
  let pluralsMatched = 0;
  while ((pm = pre.exec(text)) !== null) {
    pluralsMatched++;
    const name = readXmlAttributes(pm[1], nameAttributes)?.get('name');
    if (name === undefined || pm[2] === undefined) { rejected++; continue; }
    const body = pm[2];
    const forms: Record<string, string> = {};
    let ok = true;
    let end = 0;
    const ire = /<item(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/item[ \t\r\n]*>)/g;
    let im: RegExpExecArray | null;
    while ((im = ire.exec(body)) !== null) {
      const quantity = readXmlAttributes(im[1], itemAttributes)?.get('quantity');
      const value = im[2] ?? '';
      if (!onlyXmlWhitespace.test(body.slice(end, im.index)) || !quantity || !CLDR_ORDER.includes(quantity) ||
          Object.prototype.hasOwnProperty.call(forms, quantity) || /<[a-zA-Z/]/.test(value)) { ok = false; break; }
      forms[quantity] = unescapeValue(value);
      end = ire.lastIndex;
    }
    if (!ok || end === 0 || !onlyXmlWhitespace.test(body.slice(end))) { rejected++; continue; }
    plurals.push([xmlUnescape(name), forms]);
  }
  const attemptedPlurals = (text.match(/<plurals(?=[ \t\r\n/>]|$)/g) ?? []).length;
  rejected += Math.max(0, attemptedPlurals - pluralsMatched);
  // Unsupported constructs must never be silently dropped: string arrays and
  // DOCTYPE/entity declarations are counted so the caller rejects the import
  // instead of reporting a false full success.
  for (const pat of [/<string-array[\s>]/g, /<!DOCTYPE/gi, /<!ENTITY/gi]) {
    rejected += (text.match(pat) ?? []).length;
  }
  return { rows, plurals, rejected };
}
