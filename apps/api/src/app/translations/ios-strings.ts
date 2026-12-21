// iOS .strings interchange: semicolon-terminated flat string entries. Import
// accepts quoted or bare Apple tokens; export always quotes keys and values.

const CONTROL_ESCAPES = new Map([
  ['a', '\x07'], ['b', '\b'], ['f', '\f'], ['n', '\n'], ['r', '\r'], ['t', '\t'], ['v', '\v'],
]);
const ESCAPED_CONTROLS = new Map([...CONTROL_ESCAPES].map(([escape, text]) => [text, `\\${escape}`]));

const esc = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    .replace(/[\x07-\x0d]/g, text => ESCAPED_CONTROLS.get(text)!);

export function toIosStrings(rows: [string, string][]): string {
  return rows.map(([k, v]) => `"${esc(k)}" = "${esc(v)}";`).join('\n') + '\n';
}

// Sequential left-to-right scan: replace- chains get \\\\n (escaped backslash +
// 'n') wrong by turning it into a newline; the roundtrip must stay lossless.
const unesc = (v: string, quote: string): string | null => {
  let out = '';
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\' && i + 1 < v.length) {
      const c = v[++i];
      if (c === 'U') {
        // Apple .strings uses an uppercase U and one to four hex digits.
        const hex = /^[0-9A-Fa-f]{1,4}/.exec(v.slice(i + 1, i + 5))?.[0];
        if (!hex) return null;
        out += String.fromCharCode(parseInt(hex, 16));
        i += hex.length;
        continue;
      }
      if (c >= '0' && c <= '7') {
        const octal = /^[0-7]{1,3}/.exec(v.slice(i, i + 3))![0];
        const byte = parseInt(octal, 8);
        // Apple interprets octal as legacy NextStep Latin bytes. Only ASCII
        // is portable here; use UTF-8 characters or \U escapes otherwise.
        if (byte === 0 || byte > 0x7f) return null;
        out += String.fromCharCode(byte);
        i += octal.length - 1;
        continue;
      }
      const control = CONTROL_ESCAPES.get(c);
      if (control !== undefined) { out += control; continue; }
      if (c === '"' || c === quote) { out += c; continue; }
      if (c === '\\') { out += '\\'; continue; }
      out += '\\' + c; // unknown escape: keep both characters, never drop data
      continue;
    }
    out += v[i];
  }
  // In Unicode regex mode paired surrogates are one scalar, so this only
  // detects isolated code units; PostgreSQL also cannot store NUL.
  return /[\u0000\uD800-\uDFFF]/u.test(out) ? null : out;
};

export function parseIosStrings(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const invalid = () => ({ rows: [], rejected: 1 });
  const input = text.trimEnd();
  // Sticky tokens start at the current cursor and never skip malformed text.
  const whitespace = /[ \t\r\n]*/y;
  const entryWhitespace = /[ \t\r\n\ufeff]*/y;
  const lineComment = /\/\/[^\r\n]*/y;
  const doubleQuoted = /"((?:[^"\\\r\n]|\\.)*)"/y;
  const singleQuoted = /'((?:[^'\\\r\n]|\\.)*)'/y;
  const bare = /[a-zA-Z0-9_$/.:\-]+/y;
  let cursor = 0;

  function skipTrivia(allowBom = false): boolean {
    const spacing = allowBom ? entryWhitespace : whitespace;
    while (true) {
      spacing.lastIndex = cursor;
      spacing.exec(input);
      cursor = spacing.lastIndex;
      if (input.startsWith('/*', cursor)) {
        const end = input.indexOf('*/', cursor + 2);
        if (end < 0) return false;
        cursor = end + 2;
      } else if (input.startsWith('//', cursor)) {
        lineComment.lastIndex = cursor;
        lineComment.exec(input);
        cursor = lineComment.lastIndex;
      } else return true;
    }
  }

  function readString(): string | null {
    // Consume the complete token before looking for inter-token comments.
    // For example, both slashes in a bare https:// value are part of the value.
    const quote = input[cursor];
    const token = quote === '"' ? doubleQuoted : quote === "'" ? singleQuoted : bare;
    token.lastIndex = cursor;
    const match = token.exec(input);
    if (!match) return null;
    cursor = token.lastIndex;
    return token === bare ? match[0] : unesc(match[1], quote);
  }

  while (true) {
    if (!skipTrivia(true)) return invalid();
    if (cursor === input.length) return { rows, rejected: 0 };
    const key = readString();
    if (key === null || !skipTrivia()) return invalid();
    // Apple shorthand uses the decoded key as text, not an empty value.
    let value = key;
    if (input[cursor] === '=') {
      cursor++;
      if (!skipTrivia()) return invalid();
      const parsed = readString();
      if (parsed === null || !skipTrivia()) return invalid();
      value = parsed;
    }
    if (input[cursor] !== ';') return invalid();
    cursor++;
    rows.push([key, value]);
  }
}
