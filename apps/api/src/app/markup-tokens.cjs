// Lexical markup fragments shared by QA and the offline localizer. A quoted
// attribute may contain > without ending the tag. These are not validators.
exports.HTML_COMMENT_SOURCE = String.raw`<!--[\s\S]*?(?:-->|$)`;
exports.HTML_TAG_TAIL_SOURCE = String.raw`(?:[^<>"']|"(?:[^"<]|<(?![A-Za-z!/?]))*"|'(?:[^'<]|<(?![A-Za-z!/?]))*')*`;
