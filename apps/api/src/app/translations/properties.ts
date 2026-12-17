// Java .properties interchange. Subset: key=value (or key: value) lines,
// '#'/'!' comments, backslash continuation lines, standard escapes
// (\t \n \r \f \\ \' \" \space \= \: \uXXXX). Keys and values escape the
// separators and leading whitespace on export. Non-ASCII is written as
// UTF-8 directly; no native2ascii \uXXXX emission. Consumers differ:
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

export function toProperties(rows: [string, string][]): string {
  const body = rows.map(([k, v]) => `${escapeKey(k)}=${escapeValue(v)}`).join('\n');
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
  // Join continuation lines (odd number of trailing backslashes).
  const logical: string[] = [];
  const naturalLines = text.split(/\r\n|\r|\n/);
  // Java ends the final natural line at EOF even without a newline. A
  // pending continuation there appends empty text, not a literal slash.
  if (!/[\r\n]$/.test(text)) naturalLines.push('');
  for (const line of naturalLines) {
    const trailingSlashes = logical.length > 0 ? logical[logical.length - 1].match(/\\+$/)?.[0].length ?? 0 : 0;
    if (trailingSlashes % 2 === 1) {
      logical[logical.length - 1] = logical[logical.length - 1].slice(0, -1) + line.replace(/^[ \t\f]+/, '');
    } else if (!/^[ \t\f]*[#!]/.test(line)) {
      // Comments never continue; comment-like text on a continuation is data.
      logical.push(line);
    }
  }
  for (const rawLine of logical) {
    const line = rawLine.replace(/^[ \t\f]+/, '');
    if (line === '' || line.startsWith('#') || line.startsWith('!')) continue;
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
