import { readXmlAttributes } from './xml-attributes';
import { hasUnresolvableEntity } from './xml-entities';
import { hasDirectXmlRecords } from './xml-record-boundaries';

// Undefined means truly absent; null means present but outside the lexical subset.
// Attributes are checked as lexical XML text; their values are not interpreted.
// A caller that accepts inline placeholders supplies the exact written forms it
// accepts; every '<' in the text must then belong to one of them.
// Scan '<' tokens left to right. Each must be one complete accepted placeholder
// and nothing else may look like markup.
function hasOnlyAcceptedInline(value: string, allowInline?: (token: string) => boolean): boolean {
  if (!allowInline) return false;
  let index = 0;
  for (;;) {
    const start = value.indexOf('<', index);
    if (start < 0) return true;
    const end = value.indexOf('>', start);
    if (end < 0 || !allowInline(value.slice(start, end + 1))) return false;
    index = end + 1;
  }
}

export function readXmlTextElement(body: string, name: 'source' | 'target' | 'value' | 'comment', allowed: ReadonlySet<string>, allowEmptyTag: boolean,
  allowInline?: (token: string) => boolean):
  { value: string; attributes: ReadonlyMap<string, string>; span: [number, number] } | null | undefined {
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
  if (selfClosing) return allowEmptyTag ? { value: '', attributes, span: [start.index, opening.lastIndex] } : null;
  const closing = new RegExp(`</${name}[ \\t\\r\\n]*>`, 'g');
  closing.lastIndex = opening.lastIndex;
  const close = closing.exec(body);
  if (!close) return null;
  const value = body.slice(opening.lastIndex, close.index);
  if (hasUnresolvableEntity(value)) return null;
  if (value.includes('<') && !hasOnlyAcceptedInline(value, allowInline)) return null;
  return { value, attributes, span: [start.index, close.index + close[0].length] };
}
