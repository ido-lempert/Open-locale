// Lexical markup fragments shared by QA and the offline localizer. A quoted
// attribute may contain > without ending the tag. These are not validators.
exports.HTML_COMMENT_SOURCE = String.raw`<!--[\s\S]*?(?:-->|$)`;
exports.HTML_TAG_TAIL_SOURCE = String.raw`(?:[^<>"']|"(?:[^"<]|<(?![A-Za-z!/?]))*"|'(?:[^'<]|<(?![A-Za-z!/?]))*')*`;

// Match the written token only. Do not decode or validate named entities.
exports.HTML_CHARACTER_REFERENCE_SOURCE = String.raw`&(?:#(?:[0-9]+|[xX][0-9A-Fa-f]+)|[A-Za-z][A-Za-z0-9]*);`;

// Check only common inline tags with explicit closing forms. Callers supply
// complete tokens they have already scanned, not arbitrary markup.
const PAIRED_INLINE_TAGS = new Set(['a', 'b', 'code', 'em', 'i', 'mark', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u']);
const INLINE_TOKEN_HEAD = /^<(\/?)([A-Za-z][A-Za-z0-9]*)(?=[ \t\r\n/>])/;
exports.isPairedInlineTag = name => PAIRED_INLINE_TAGS.has(name);
exports.hasBalancedInlineTags = tokens => {
  const open = [];
  for (const token of tokens) {
    const head = INLINE_TOKEN_HEAD.exec(token);
    if (!head) continue;
    const name = head[2].toLowerCase();
    if (!PAIRED_INLINE_TAGS.has(name)) continue;
    if (head[1]) {
      if (open.pop() !== name) return false;
    } else if (!token.endsWith('/>')) open.push(name);
  }
  return open.length === 0;
};
