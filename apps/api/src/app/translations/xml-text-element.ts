import { readXmlAttributes } from './xml-attributes';
import { hasUnresolvableEntity } from './xml-entities';
import { hasDirectXmlRecords } from './xml-record-boundaries';

// Undefined means truly absent; null means present but outside the lexical subset.
// Attributes are checked as lexical XML text; their values are not interpreted.
export function readXmlTextElement(body: string, name: 'source' | 'target' | 'value' | 'comment', allowed: ReadonlySet<string>, allowEmptyTag: boolean):
  { value: string; attributes: ReadonlyMap<string, string> } | null | undefined {
  const starts = body.matchAll(new RegExp(`<${name}(?=[ \\t\\r\\n/>]|$)`, 'g'));
  const start = starts.next().value;
  if (!start) return undefined;
  if (!starts.next().done || !hasDirectXmlRecords(body, name)) return null;
  const opening = new RegExp(`<${name}([^<>]*)>`, 'y');
  opening.lastIndex = start.index;
  const match = opening.exec(body);
  if (!match) return null;
  const selfClosing = match[1].endsWith('/');
  const attributes = readXmlAttributes(selfClosing ? match[1].slice(0, -1) : match[1], allowed);
  if (!attributes) return null;
  if (selfClosing) return allowEmptyTag ? { value: '', attributes } : null;
  const closing = new RegExp(`</${name}[ \\t\\r\\n]*>`, 'g');
  closing.lastIndex = opening.lastIndex;
  const close = closing.exec(body);
  if (!close) return null;
  const value = body.slice(opening.lastIndex, close.index);
  return value.includes('<') || hasUnresolvableEntity(value) ? null : { value, attributes };
}
