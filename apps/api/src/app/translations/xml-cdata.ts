import { escapeXmlText, isXmlChar } from './xml-entities';

// Convert CDATA to equivalent escaped text only where the caller allows it.
// Tokenize first so comment text, tag-like CDATA content, and unsupported
// declarations cannot influence the later lexical resource scan. Validate
// bare closing tokens here, before comments are removed and neighboring text
// segments can be joined.
export function escapeXmlCdata(text: string, acceptsPath: (path: readonly string[], currentAttributes: string) => boolean): string | null {
  if (!text.includes('<![CDATA[') && !text.includes(']]>')) return text;
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[^<>]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)(?=[ \t\r\n/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
  const path: string[] = [];
  const tails: string[] = [];
  const chunks: string[] = [];
  let end = 0;
  for (const token of text.matchAll(tokens)) {
    const textBefore = text.slice(end, token.index);
    if (textBefore.includes('<') || textBefore.includes(']]>')) return null;
    chunks.push(textBefore);
    end = token.index + token[0].length;
    const [, cdata, close, tag, tail] = token;
    if (cdata !== undefined) {
      if (!acceptsPath(path, tails[tails.length - 1] ?? '')) return null;
      for (const char of cdata) if (!isXmlChar(char.codePointAt(0)!)) return null;
      chunks.push(escapeXmlText(cdata.replace(/\r\n?/g, '\n')));
      continue;
    }
    if (tag) {
      if (close) {
        if (!/^[ \t\r\n]*$/.test(tail) || path.pop() !== tag) return null;
        tails.pop();
      } else if (!tail.endsWith('/')) {
        path.push(tag);
        tails.push(tail);
      }
    }
    chunks.push(token[0]);
  }
  const rest = text.slice(end);
  if (path.length || rest.includes('<') || rest.includes(']]>')) return null;
  chunks.push(rest);
  return chunks.join('');
}
