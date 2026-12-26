// React Native (i18n, .js) interchange: the module shape react-native-i18n
// projects keep per language, `export default { ... };` (or module.exports),
// where a key may hold a string or a nested object and a plural key is an
// object of CLDR categories. Nested objects flatten to dotted keys through the
// shared JSON import path, exactly like the JSON format, so a nested export
// re-imports to the same keys. Rejected, never silently dropped: another
// wrapper (a variable, an import, a function), arrays, numbers, booleans,
// null, template literals, concatenation, spread, a dotted bare key (not valid
// JavaScript, so it must be quoted), duplicate names in one object, an unknown
// escape, an unterminated string or block comment, more than 100 nesting
// levels, and any text after the exported object.

type Json = string | { [key: string]: Json };

const MAX_DEPTH = 100;
const ESCAPES: Record<string, string> = { '\\': '\\', '"': '"', "'": "'", n: '\n', t: '\t', r: '\r' };
const IDENTIFIER = /[A-Za-z_$][A-Za-z0-9_$]*/y;

class Reject extends Error {}

export function parseReactNative(text: string): { entries: Record<string, Json> | null; rejected: number } {
  const src = text.replace(/^\uFEFF/, '');
  let i = 0;
  const reject = (): never => { throw new Reject(); };

  const skip = () => {
    for (;;) {
      const char = src[i];
      if (char === ' ' || char === '\t' || char === '\n' || char === '\r') { i++; continue; }
      if (char === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (char === '/' && src[i + 1] === '*') {
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
        if (i >= src.length) reject();
        i += 2;
        continue;
      }
      return;
    }
  };

  const parseString = (): string => {
    const quote = src[i++];
    let out = '';
    for (;;) {
      if (i >= src.length) reject();
      const char = src[i];
      if (char === '\n' || char === '\r') reject();
      if (char === quote) { i++; return out; }
      if (char !== '\\') { out += char; i++; continue; }
      const next = src[++i];
      if (next === undefined || !(next in ESCAPES)) reject();
      out += ESCAPES[next];
      i++;
    }
  };

  const parseKey = (): string => {
    const char = src[i];
    if (char === '"' || char === "'") return parseString();
    IDENTIFIER.lastIndex = i;
    const match = IDENTIFIER.exec(src);
    if (!match) reject();
    i += match![0].length;
    return match![0];
  };

  const parseObject = (depth: number): Record<string, Json> => {
    if (depth > MAX_DEPTH) reject();
    i++;
    const out: Record<string, Json> = Object.create(null);
    const names = new Set<string>();
    skip();
    if (src[i] === '}') { i++; return out; }
    for (;;) {
      skip();
      const key = parseKey();
      skip();
      if (src[i] !== ':') reject();
      i++;
      skip();
      const value = parseValue(depth + 1);
      if (names.has(key)) reject();
      names.add(key);
      out[key] = value;
      skip();
      if (src[i] === '}') { i++; return out; }
      if (src[i] !== ',') reject();
      i++;
      skip();
      if (src[i] === '}') { i++; return out; }
    }
  };

  const parseValue = (depth: number): Json => {
    const char = src[i];
    if (char === '{') return parseObject(depth);
    if (char === '"' || char === "'") return parseString();
    return reject();
  };

  try {
    skip();
    const wrapper = /^(?:export\s+default\s*|module\.exports\s*=\s*)/.exec(src.slice(i));
    if (!wrapper) return { entries: null, rejected: 1 };
    i += wrapper[0].length;
    skip();
    if (src[i] !== '{') return { entries: null, rejected: 1 };
    const entries = parseObject(0);
    skip();
    if (src[i] === ';') { i++; skip(); }
    if (i !== src.length) return { entries: null, rejected: 1 };
    return { entries, rejected: 0 };
  } catch {
    return { entries: null, rejected: 1 };
  }
}

// The nested tree the nested JSON export already builds (dotted keys
// unflattened, plural keys as CLDR category objects) is exactly the module
// body, so one JSON serialization is the whole writer.
export function toReactNative(entries: Record<string, unknown>): string {
  return `// open-locale export\nexport default ${JSON.stringify(entries, null, 2)};\n`;
}
