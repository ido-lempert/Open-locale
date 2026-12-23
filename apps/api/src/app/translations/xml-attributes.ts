import { decodeXmlEntities, hasUnresolvableEntity } from './xml-entities';

// Read quoted start-tag attributes for the lexical XML formats. Some elements
// restrict the names further with an explicit allowlist.
// The caller supplies the tail after the element name, including whitespace.
// Quoted values remain encoded here: callers can decode them exactly once.
export function readXmlAttributes(tail: string, allowed?: ReadonlySet<string>): Map<string, string> | null {
  const text = tail.replace(/[ \t\r\n]+$/, '');
  const fields = new Map<string, string>();
  const token = /[ \t\r\n]+([A-Za-z_][A-Za-z0-9._:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<>]*)"|'([^'<>]*)')/y;
  while (token.lastIndex < text.length) {
    const part = token.exec(text);
    if (!part || (allowed && !allowed.has(part[1])) || fields.has(part[1])) return null;
    const value = part[2] ?? part[3];
    if (hasUnresolvableEntity(value)) return null;
    fields.set(part[1], value);
  }
  return fields;
}

// Check the standard metadata values without using them to trim translation text.
export function hasValidXmlWhitespaceMode(attrs: ReadonlyMap<string, string> | null | undefined): boolean {
  const raw = attrs?.get('xml:space');
  if (raw === undefined) return true;
  const mode = decodeXmlEntities(raw);
  return mode === 'default' || mode === 'preserve';
}
