// TMX (Translation Memory eXchange) export. Export-only subset: TMX 1.4,
// one <tu> per memory entry pairing the base-locale source text with the
// target-locale text. Entries with empty targets never reach memory and are
// excluded here too. There is no TMX import. The header claims only what we
// emit; no external TMX consumer acceptance is asserted.

import { escapeXmlAttribute, escapeXmlText } from './xml-entities';

export function toTmx(rows: [string, string][], srcLang: string, targetLang: string): string {
  const tus = rows
    .map(
      ([s, t]) =>
        `    <tu>\n` +
        `      <tuv xml:lang="${escapeXmlAttribute(srcLang)}"><seg>${escapeXmlText(s)}</seg></tuv>\n` +
        `      <tuv xml:lang="${escapeXmlAttribute(targetLang)}"><seg>${escapeXmlText(t)}</seg></tuv>\n` +
        `    </tu>`,
    )
    .join('\n');
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<tmx version="1.4">\n` +
    `  <header creationtool="Open-locale" creationtoolversion="1.0" segtype="sentence" adminlang="en" srclang="${escapeXmlAttribute(srcLang)}" datatype="PlainText"/>\n` +
    `  <body>\n${tus}\n  </body>\n</tmx>\n`
  );
}
