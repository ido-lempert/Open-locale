// Flat lexical readers must account for every record boundary after callers
// remove comments. The extraction regex alone can skip a broken record.
export function trackXmlRecordBoundaries(text: string, name: 'trans-unit' | 'data' | 'string' | 'plurals' | 'file' | 'body') {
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
