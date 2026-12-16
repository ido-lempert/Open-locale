import { hasUnresolvableEntity } from './xml-entities';

// Parse only the accepted start-tag attributes for the lexical XML formats.
// The caller supplies the tail after the element name, including whitespace.
// Quoted values remain encoded here: callers can decode them exactly once.
export function readXmlAttributes(tail: string, allowed: ReadonlySet<string>): Map<string, string> | null {
  const text = tail.replace(/[ \t\r\n]+$/, '');
  const fields = new Map<string, string>();
  const token = /[ \t\r\n]+([a-zA-Z][a-zA-Z0-9:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<>]*)"|'([^'<>]*)')/y;
  while (token.lastIndex < text.length) {
    const part = token.exec(text);
    if (!part || !allowed.has(part[1]) || fields.has(part[1])) return null;
    const value = part[2] ?? part[3];
    if (hasUnresolvableEntity(value)) return null;
    fields.set(part[1], value);
  }
  return fields;
}
