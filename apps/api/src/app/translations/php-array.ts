// PHP array interchange (Laravel-style language files). Subset: one file of the
// shape `<?php return [ 'key' => 'value', ... ];` with single-quoted keys and
// values. Single quotes keep PHP from interpolating, so the text is literal and
// the only escapes are \\ and \'. Rejected, never silently dropped: double-quoted
// strings (interpolation), nested arrays, `array(` syntax, concatenation,
// variables, duplicate keys and any leftover text inside the array. Export
// writes sorted keys so its own output re-imports to the same rows.

const PAIR = /'((?:[^'\\]|\\.)*)'[ \t]*=>[ \t]*'((?:[^'\\]|\\.)*)'/g;

const unquote = (raw: string) => raw.replace(/\\([\\'])/g, '$1');
const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export function toPhpArray(rows: [string, string][]): string {
  const sorted = [...rows].sort(([a], [b]) => a.localeCompare(b));
  const body = sorted.map(([key, value]) => `    ${quote(key)} => ${quote(value)},`).join('\n');
  return '<?php\n\nreturn [\n' + (body ? body + '\n' : '') + '];\n';
}

export function parsePhpArray(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const input = text.replace(/^\uFEFF/, '');
  const open = /^\s*<\?php\s+return\s*\[\s*/.exec(input);
  if (!open) return { rows, rejected: 1 };
  const close = /\];\s*$/.exec(input);
  if (!close) return { rows, rejected: 1 };
  let body = input.slice(open[0].length, close.index);
  let rejected = 0;
  body = body.replace(PAIR, (_match, key: string, value: string) => {
    const name = unquote(key);
    const text = unquote(value);
    if (!name) { rejected++; return ''; }
    if (rows.some(([existing]) => existing === name)) { rejected++; return ''; }
    rows.push([name, text]);
    return '';
  });
  // Anything left inside the array is outside the subset: nested arrays,
  // double-quoted strings, concatenation or bare tokens.
  if (body.replace(/[\s,]/g, '') !== '') return { rows: [], rejected: rejected + 1 };
  return { rows, rejected };
}
