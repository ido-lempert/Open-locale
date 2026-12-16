// iOS .strings interchange: quoted "key" = "value"; entries, C-style escaping.
// Keys with dots are quoted so mapping is 1:1.

const esc = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');

export function toIosStrings(rows: [string, string][]): string {
  return rows.map(([k, v]) => `"${esc(k)}" = "${esc(v)}";`).join('\n') + '\n';
}

// Sequential left-to-right scan: replace- chains get \\\\n (escaped backslash +
// 'n') wrong by turning it into a newline; the roundtrip must stay lossless.
const unesc = (v: string): string | null => {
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
      if (c === 'n') { out += '\n'; continue; }
      if (c === 'r') { out += '\r'; continue; }
      if (c === 't') { out += '\t'; continue; }
      if (c === '"') { out += '"'; continue; }
      if (c === '\\') { out += '\\'; continue; }
      out += '\\' + c; // unknown escape: keep both characters, never drop data
      continue;
    }
    out += v[i];
  }
  // In Unicode regex mode paired surrogates are one scalar, so this only
  // detects isolated code units that cannot be preserved in PostgreSQL text.
  return /[\uD800-\uDFFF]/u.test(out) ? null : out;
};

// Replace comments with whitespace, preserving line boundaries and quoted text.
function maskComments(text: string): { text: string; unfinished: boolean } {
  let out = '', quoted = false, block = false, line = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (block) {
      if (c === '*' && next === '/') { out += '  '; i++; block = false; }
      else out += c === '\n' || c === '\r' ? c : ' ';
    } else if (line) {
      if (c === '\n' || c === '\r') { line = false; out += c; }
      else out += ' ';
    } else if (quoted) {
      out += c;
      if (c === '\\' && next !== undefined) { out += next; i++; }
      else if (c === '"') quoted = false;
    } else if (c === '"') { quoted = true; out += c; }
    else if (c === '/' && next === '*') { block = true; out += '  '; i++; }
    else if (c === '/' && next === '/') { line = true; out += '  '; i++; }
    else out += c;
  }
  return { text: out, unfinished: block };
}

export function parseIosStrings(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const masked = maskComments(text);
  if (masked.unfinished) return { rows: [], rejected: 1 };
  const input = masked.text.trimEnd();
  // Line breaks can separate tokens, but not appear inside a quoted key
  // or value. A sticky cursor never skips malformed text between entries.
  const entry = /[ \t\r\n\ufeff]*"((?:[^"\\\r\n]|\\.)*)"[ \t\r\n]*(?:=[ \t\r\n]*"((?:[^"\\\r\n]|\\.)*)"[ \t\r\n]*)?;/y;
  while (entry.lastIndex < input.length) {
    const match = entry.exec(input);
    if (!match) return { rows: [], rejected: 1 };
    const key = unesc(match[1]);
    // Apple shorthand uses the decoded key as text, not an empty value.
    const value = match[2] === undefined ? key : unesc(match[2]);
    if (key === null || value === null) return { rows: [], rejected: 1 };
    rows.push([key, value]);
  }
  return { rows, rejected: 0 };
}
