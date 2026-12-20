// Flat lexical readers must account for every record boundary after callers
// remove comments. The extraction regex alone can skip a broken record.
export function trackXmlRecordBoundaries(text: string, name: 'trans-unit' | 'data' | 'string' | 'plurals' | 'file' | 'body' | 'note') {
  const pattern = new RegExp(String.raw`<(\/?)${name}(?=[ \t\r\n/>]|$)`, 'g');
  let starts = 0;
  let ends = 0;
  for (const boundary of text.matchAll(pattern)) {
    if (boundary[1]) ends++;
    else starts++;
  }
  return {
    consume(hasClosingTag: boolean) {
      starts--;
      if (hasClosingTag) ends--;
    },
    allConsumed: () => starts === 0 && ends === 0,
  };
}

// Check that a lexical extractor cannot pull named records out of a wrapper.
// This tracks delimiters only; it never reads schemas or resolves anything.
export function hasDirectXmlRecords(body: string, ...recordNames: string[]): boolean {
  const stack: string[] = [];
  const tokens = /<\?[^<>]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)(?=[ \t\r\n/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
  let end = 0;
  for (const token of body.matchAll(tokens)) {
    if (body.slice(end, token.index).includes('<')) return false;
    end = token.index + token[0].length;
    const [, close, name, tail] = token;
    if (!name) continue; // Processing instructions are not resource tags.
    if (close) {
      if (!/^[ \t\r\n]*$/.test(tail) || stack.pop() !== name) return false;
    } else {
      if (stack.length !== 0 && recordNames.includes(name)) return false;
      if (!tail.endsWith('/')) stack.push(name);
    }
  }
  return stack.length === 0 && !body.slice(end).includes('<');
}
