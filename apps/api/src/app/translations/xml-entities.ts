// Shared XML entity handling for the lexical XML formats (XLIFF, RESX, Android).
// Supports the five predefined entities plus numeric character references
// (&#65; and &#x41;). A numeric reference is only valid when it names a legal
// XML 1.0 Char; anything else (NUL, lone surrogates, out of range, huge digit
// strings) is treated as unresolvable so callers can reject it fail-closed.
// Decoding is a single left-to-right pass, so "&amp;#65;" stays the literal
// text "&#65;" and never double-decodes.

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const ENTITY_RE = /&(?:([a-z]+)|#([0-9]{1,8})|#x([0-9a-fA-F]{1,6}));/g;

export const isXmlChar = (cp: number) =>
  cp === 0x9 || cp === 0xa || cp === 0xd ||
  (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);

function resolve(name?: string, dec?: string, hex?: string): string | null {
  if (name !== undefined) return name in NAMED ? NAMED[name] : null;
  const cp = dec !== undefined ? parseInt(dec, 10) : parseInt(hex as string, 16);
  return isXmlChar(cp) ? String.fromCodePoint(cp) : null;
}

/** Decode predefined + valid numeric entities in one pass. Unresolvable ones stay literal. */
export function decodeXmlEntities(v: string): string {
  return v.replace(ENTITY_RE, (whole, name, dec, hex) => resolve(name, dec, hex) ?? whole);
}

/** Decode validated element text, folding literal XML line ends before references. */
export function decodeXmlElementText(raw: string): string {
  return decodeXmlEntities(raw.replace(/\r\n?/g, '\n'));
}

/** True when the text contains an '&' that is not part of a resolvable entity. */
export function hasUnresolvableEntity(raw: string): boolean {
  return /&/.test(raw.replace(ENTITY_RE, (whole, name, dec, hex) => (resolve(name, dec, hex) === null ? whole : '')));
}

/** Preserve carriage returns when an XML reader normalizes literal line ends. */
export const escapeXmlText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');

/** XML also normalizes literal tabs and newlines in attributes. */
export const escapeXmlAttribute = (value: string): string =>
  escapeXmlText(value).replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;');
