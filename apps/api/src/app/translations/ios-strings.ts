// iOS .strings interchange: "key" = "value"; lines, C-style escaping.
// Keys with dots are quoted so mapping is 1:1.

const esc = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');

export function toIosStrings(rows: [string, string][]): string {
  return rows.map(([k, v]) => `"${esc(k)}" = "${esc(v)}";`).join('\n') + '\n';
}

// Sequential left-to-right scan: replace- chains get \\\\n (escaped backslash +
// 'n') wrong by turning it into a newline; the roundtrip must stay lossless.
const unesc = (v: string) => {
  let out = '';
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\' && i + 1 < v.length) {
      const c = v[++i];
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
  return out;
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
  let rejected = 0;
  const masked = maskComments(text);
  // Match each physical line separately: whitespace must never join entries
  // across line boundaries. Masked comments can precede the opening quote.
  const re = /^[ \t\ufeff]*"((?:[^"\\]|\\.)*)"[ \t]*=[ \t]*"((?:[^"\\]|\\.)*)"[ \t]*;[ \t]*$/;
  for (const line of masked.text.split(/\r\n|\r|\n/)) {
    if (!line.trim()) continue;
    const match = re.exec(line);
    if (!match) { rejected++; continue; }
    rows.push([unesc(match[1]), unesc(match[2])]);
  }
  rejected += Number(masked.unfinished);
  return { rows, rejected };
}
