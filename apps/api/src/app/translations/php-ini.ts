// PHP .ini interchange (the language-file shape php.ini and parse_ini_file use).
// Subset: flat `key = value` lines. A value is a double-quoted string whose
// only escapes are \\ \" \n \t and \r, or a bare token taken literally. Lines
// that start with ; are comments, and blank lines are ignored. Rejected, never
// silently dropped: sections ([name]), array syntax (key[] = ...), constants
// and other bare values PHP would resolve instead of reading as text, unknown
// escapes, duplicate keys and any line outside the subset. Export writes sorted
// keys with quoted values so its own output re-imports to the same rows.

const KEY = /^[A-Za-z0-9_.-]+$/;
const PAIR = /^([^=]+?)[ \t]*=[ \t]*(.*)$/;

const ESCAPES: Record<string, string> = { '\\': '\\', '"': '"', n: '\n', t: '\t', r: '\r' };
const REVERSE: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\t': '\\t', '\r': '\\r' };

const quote = (value: string) => `"${value.replace(/[\\"\n\t\r]/g, (c) => REVERSE[c])}"`;

export function toIni(rows: [string, string][]): string {
  const sorted = [...rows].sort(([a], [b]) => a.localeCompare(b));
  const body = sorted.map(([key, value]) => `${key} = ${quote(value)}`).join('\n');
  return '; open-locale export\n' + (body ? body + '\n' : '');
}

function readValue(raw: string): string | null {
  const text = raw.trim();
  if (text === '') return '';
  if (!text.startsWith('"')) {
    // A bare value is literal text to the end of the line. INI has no quoting
    // for it, so a stray quote or a comment marker inside it is not text.
    if (text.includes('"') || text.includes(';')) return null;
    return text;
  }
  if (text.length < 2 || !text.endsWith('"')) return null;
  const inner = text.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const char = inner[i];
    if (char !== '\\') { out += char; continue; }
    const next = inner[++i];
    if (next === undefined || !(next in ESCAPES)) return null;
    out += ESCAPES[next];
  }
  return out;
}

export function parseIni(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const names = new Set<string>();
  let rejected = 0;
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith(';')) continue;
    const match = PAIR.exec(trimmed);
    if (!match) { rejected++; continue; }
    const key = match[1].trim();
    if (!KEY.test(key) || names.has(key)) { rejected++; continue; }
    const value = readValue(match[2]);
    if (value === null) { rejected++; continue; }
    names.add(key);
    rows.push([key, value]);
  }
  return { rows, rejected };
}
