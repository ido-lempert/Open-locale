// Java .properties interchange. Subset: key=value (or key: value) lines,
// '#'/'!' comments, backslash continuation lines, standard escapes
// (\t \n \r \f \\ \' \" \space \= \: \uXXXX). Keys and values escape the
// separators and leading whitespace on export. Non-ASCII is written as
// UTF-8 directly by default, or as ASCII with Java \uXXXX escapes on request. Consumers differ:
// PropertyResourceBundle (Java 9+) reads UTF-8 by default, but
// Properties.load(InputStream) assumes ISO-8859-1 at any Java version -
// such consumers must decode as UTF-8 explicitly.
// A key without a separator has an explicit empty value, like Java's reader.

const NEEDS_KEY_ESCAPE_RE = /([\\=:#!])/g;

function escapeKey(k: string): string {
  return k
    .replace(NEEDS_KEY_ESCAPE_RE, '\\$1')
    .replace(/ /g, '\\ ')
    .replace(/\t/g, '\\t')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\f/g, '\\f');
}

function escapeValue(v: string): string {
  return v
    .replace(/\\/g, '\\\\')
    .replace(/\t/g, '\\t')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\f/g, '\\f')
    .replace(/^ +/, spaces => spaces.replace(/ /g, '\\ '));
}

export function toProperties(rows: [string, string][], encoding: 'utf8' | 'ascii' = 'utf8'): string {
  const body = rows.map(([k, v]) => `${escapeKey(k)}=${escapeValue(v)}`).join('\n');
  if (encoding === 'ascii') {
    // Java Unicode escapes represent UTF-16 code units, so supplementary
    // characters need two escapes. Transform after escaping literal slashes.
    const escaped = body.replace(/[^\x20-\x7e\n]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return `# open-locale export, ASCII with Java Unicode escapes.\n${escaped}\n`;
  }
  return `# open-locale export, UTF-8 encoded. Java: PropertyResourceBundle (9+) reads UTF-8 by default;\n# Properties.load(InputStream) assumes ISO-8859-1 - decode as UTF-8 explicitly.\n${body}\n`;
}

// Sequential unescape: a replace-chain would turn the two-character sequence
// \\n (escaped backslash + n) into a newline and lose data.
function unescape(s: string): string | null {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') { out += s[i]; continue; }
    if (i + 1 >= s.length) return null; // trailing lone backslash
    const c = s[++i];
    if (c === 'n') { out += '\n'; continue; }
    if (c === 't') { out += '\t'; continue; }
    if (c === 'r') { out += '\r'; continue; }
    if (c === 'f') { out += '\f'; continue; }
    if (c === 'u') {
      const hex = s.slice(i + 1, i + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
      continue;
    }
    out += c; // \\, \=, \:, \space, \", \' and any other escaped char
  }
  return out;
}

export function parseProperties(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  let rejected = 0;
  const seen = new Set<string>();
  // Check leading comment markers before consuming trailing continuations.
  // Java treats a comment after a bare continuation marker as standalone:
  // nothing has been added to the logical line, so its slash is ignored.
  const logical: string[] = [];
  let parts: string[] = [];
  // One initial UTF-8 BOM is a file marker, not part of the first key.
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/^[ \t\f]+/, '');
    if (!parts.length && (line.startsWith('#') || line.startsWith('!'))) continue;
    let tail = line.length;
    while (tail > 0 && line[tail - 1] === '\\') tail--;
    const continues = (line.length - tail) % 2 === 1;
    const content = continues ? line.slice(0, -1) : line;
    if (content) parts.push(content);
    if (!continues && parts.length) {
      logical.push(parts.join(''));
      parts = [];
    }
  }
  // EOF counts as a line ending, including when the last physical line
  // had an unpaired continuation marker and no following text.
  if (parts.length) logical.push(parts.join(''));
  for (const line of logical) {
    // First unescaped = or : (or bare whitespace) separates key and value.
    let sep = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\') { i++; continue; }
      if (line[i] === '=' || line[i] === ':') { sep = i; break; }
      if (line[i] === ' ' || line[i] === '\t' || line[i] === '\f') { sep = i; break; }
    }
    const rawKey = line.slice(0, sep);
    let vi = sep;
    if (line[vi] === ' ' || line[vi] === '\t' || line[vi] === '\f') {
      while (vi < line.length && (line[vi] === ' ' || line[vi] === '\t' || line[vi] === '\f')) vi++;
      if (line[vi] === '=' || line[vi] === ':') vi++;
    } else if (vi < line.length) {
      vi++;
    }
    while (vi < line.length && (line[vi] === ' ' || line[vi] === '\t' || line[vi] === '\f')) vi++;
    // Separator scanning already stops at unescaped whitespace. Any trailing
    // whitespace still in rawKey is escaped key data, not padding to trim.
    const key = unescape(rawKey);
    const value = unescape(line.slice(vi));
    if (key === null || value === null || key === '') { rejected++; continue; }
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    rows.push([key, value]);
  }
  return { rows, rejected };
}
