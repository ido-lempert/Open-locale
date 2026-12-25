import { readXmlAttributes } from './xml-attributes';

// Check the envelope before extracting rows. Callers strip comments and reject
// DTDs first. This does not validate the inner XML or apply an XML schema.
export function readXmlDocumentEnvelope(text: string, name: 'xliff' | 'root' | 'resources' | 'TS' | 'plist', allowEmptyRoot = false) {
  const prefix = String.raw`^\uFEFF?[ \t\r\n]*(?:<\?[^<>]*?\?>[ \t\r\n]*)*`;
  const root = new RegExp(`${prefix}<${name}(?=[ \\t\\r\\n/>])([^<>]*)>`).exec(text);
  if (!root) return null;
  const selfClosing = root[1].endsWith('/');
  if (selfClosing && !allowEmptyRoot) return null;
  const attributes = readXmlAttributes(selfClosing ? root[1].slice(0, -1) : root[1]);
  if (!attributes) return null;
  const suffix = /^[ \t\r\n]*(?:<\?[^<>]*?\?>[ \t\r\n]*)*$/;
  if (selfClosing) return suffix.test(text.slice(root[0].length)) ? { attributes, body: '' } : null;
  const closing = new RegExp(`</${name}[ \\t\\r\\n]*>`, 'g');
  closing.lastIndex = root[0].length;
  const close = closing.exec(text);
  if (!close || !suffix.test(text.slice(closing.lastIndex))) return null;
  const body = text.slice(root[0].length, close.index);
  if (new RegExp(`<${name}(?=[ \\t\\r\\n/>])`).test(body)) return null;
  return { attributes, body };
}
