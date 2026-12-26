// JavaScript language-file interchange: one module that exports a flat object
// of key/string pairs. Accepted wrappers are `module.exports = { ... };` and
// `export default { ... };` with an optional trailing semicolon. Keys are bare
// identifiers or quoted strings, values are single- or double-quoted strings,
// and `//` and `/* */` comments outside strings are ignored. Rejected, never
// silently dropped: another wrapper (a variable, a function, an import), nested
// objects, template literals, concatenation, a trailing comment marker inside a
// value that is not part of a string, unknown escapes, duplicate keys and any
// text left inside the object that is not a pair. Export writes sorted keys
// with quoted keys and double-quoted values so its own output re-imports.

const OPEN = /^\s*(?:module\.exports\s*=\s*|export\s+default\s*)\{/;
const PAIR = /(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([A-Za-z_$][A-Za-z0-9_$]*))\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;

const ESCAPES: Record<string, string> = { '\\': '\\', '"': '"', "'": "'", n: '\n', t: '\t', r: '\r' };
const REVERSE: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\t': '\\t', '\r': '\\r' };

const quote = (value: string) => `"${value.replace(/[\\"\n\t\r]/g, (c) => REVERSE[c])}"`;

function unescape(raw: string): string | null {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (char !== '\\') { out += char; continue; }
    const next = raw[++i];
    if (next === undefined || !(next in ESCAPES)) return null;
    out += ESCAPES[next];
  }
  return out;
}

// Comments are only comments outside a string literal, so a value holding `//`
// survives. An unterminated block comment rejects the file.
function stripComments(text: string): string | null {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' || char === "'") {
      out += char;
      for (i++; i < text.length; i++) {
        out += text[i];
        if (text[i] === '\\') { out += text[i + 1] ?? ''; i++; continue; }
        if (text[i] === char) break;
      }
      if (i >= text.length) return null;
      continue;
    }
    if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (char === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      if (i >= text.length) return null;
      i++;
      continue;
    }
    out += char;
  }
  return out;
}

export function toJsModule(rows: [string, string][]): string {
  const sorted = [...rows].sort(([a], [b]) => a.localeCompare(b));
  const body = sorted.map(([key, value]) => `  ${quote(key)}: ${quote(value)},`).join('\n');
  return '// open-locale export\nexport default {\n' + (body ? body + '\n' : '') + '};\n';
}

export function parseJsModule(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const input = stripComments(text.replace(/^\uFEFF/, ''));
  if (input === null) return { rows, rejected: 1 };
  const open = OPEN.exec(input);
  if (!open) return { rows, rejected: 1 };
  const close = /\}\s*;?\s*$/.exec(input);
  if (!close || close.index < open[0].length) return { rows, rejected: 1 };
  let body = input.slice(open[0].length, close.index);
  let rejected = 0;
  const names = new Set<string>();
  body = body.replace(PAIR, (_match, dk: string, sk: string, bk: string, dv: string, sv: string) => {
    const rawKey = dk ?? sk ?? bk;
    const rawValue = dv ?? sv;
    const key = unescape(rawKey);
    const value = unescape(rawValue);
    if (!key || value === null || names.has(key)) { rejected++; return ''; }
    names.add(key);
    rows.push([key, value]);
    return '';
  });
  // Anything left inside the object is outside the subset: nested objects,
  // template literals, concatenation, spread or bare tokens.
  if (body.replace(/[\s,]/g, '') !== '') return { rows: [], rejected: rejected + 1 };
  return { rows, rejected };
}
