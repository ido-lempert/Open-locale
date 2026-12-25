// YAML interchange (Rails-style locale-file subset). Subset, stated plainly:
// - one document of nested string maps; keys with dots export as nested maps
// - locale root: export wraps the document in `<locale>:`; on import a single
//   top-level map equal to the target locale is stripped (Rails convention),
//   a single top-level map that is a DIFFERENT locale-shaped code is rejected
// - keys and values may be plain, 'single-quoted' or "double-quoted"
// - literal (|) and folded (>) block values support indentation and chomping
// - all leaf scalars are treated as strings (no YAML bool/int/null typing)
// Optional standalone --- and ... can delimit one explicit map. An optional
// %YAML 1.2 declaration is accepted only ahead of a required --- marker.
// Rejected, never silently dropped: multiple documents, other directives, lists
// (- item), flow collections ({a: b} / [a]), anchors/aliases/tags (& * !),
// tabs in indentation, duplicate flattened keys, and
// bare leaf keys with no value (YAML null).
// A standalone empty map, optionally wrapped in the selected locale, is a
// valid empty catalog. Other flow collections remain unsupported.
// Export always double-quotes translation keys and values: uniform and lossless.
// If one stored key is a dot-prefix of another (cannot nest), the whole
// file falls back to a flat map of quoted keys. Empty dotted segments and
// names beyond 100 nested map levels also use complete flat fallback.

const yamlEscapeDouble = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t').replace(/\r/g, '\\r')
    // Escape controls and line separators that readers can reject or fold.
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\ufffe\uffff]/g, c => {
      const point = c.charCodeAt(0);
      return point <= 0xff ? `\\x${point.toString(16).padStart(2, '0')}` : `\\u${point.toString(16)}`;
    });

const YAML_NAMED_ESCAPES = new Map([
  ['0', '\0'], ['a', '\x07'], ['b', '\b'], ['t', '\t'], ['\t', '\t'], ['n', '\n'],
  ['v', '\v'], ['f', '\f'], ['r', '\r'], ['e', '\x1b'], [' ', ' '], ['"', '"'],
  ['/', '/'], ['\\', '\\'], ['N', '\x85'], ['_', '\xa0'], ['L', '\u2028'], ['P', '\u2029'],
]);

export function toYaml(rows: [string, string][], localeRoot?: string): string {
  // YAML 1.1 readers otherwise interpret the Norwegian locale `no` and
  // other boolean-looking locale codes as non-string mapping keys.
  const rootKey = localeRoot && /^(?:yes|no|on|off)$/i.test(localeRoot) ? `"${localeRoot}"` : localeRoot;
  if (!rows.length) return `# open-locale export\n${rootKey ? `${rootKey}: ` : ''}{}\n`;
  const rootLine = rootKey ? `${rootKey}:\n` : '';
  const base = localeRoot ? 1 : 0;
  const pad1 = localeRoot ? '  ' : '';
  const keys = rows.map(([k]) => k);
  // Adding the separator before sorting makes a parent and its children
  // contiguous, even when a key such as menu-other sorts between menu and
  // menu.title. Compare neighboring candidates instead of every pair of keys.
  const dotted = keys.map(key => key + '.').sort();
  const collides = dotted.some((parent, i) => {
    const next = dotted[i + 1];
    return next !== undefined && next !== parent && next.startsWith(parent);
  });
  const emptySegment = keys.some(key => key.length > 0 && key.split('.').some(part => part === ''));
  const tooDeep = keys.some(key => key.split('.').length - 1 > 100);
  if (collides || emptySegment || tooDeep) {
    const body = rows.map(([k, v]) => `${pad1}"${yamlEscapeDouble(k)}": "${yamlEscapeDouble(v)}"`).join('\n');
    return `# open-locale export (flat: ${collides ? 'a key is a dot-prefix of another' : emptySegment ? 'a key contains an empty dot segment' : 'a key exceeds 100 nested map levels'})\n${rootLine}${body}\n`;
  }
  // Build a nested tree, then emit with 2-space indentation.
  const tree = new Map<string, unknown>();
  for (const [k, v] of rows) {
    const parts = k.split('.');
    let node = tree;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.has(parts[i])) node.set(parts[i], new Map<string, unknown>());
      node = node.get(parts[i]) as Map<string, unknown>;
    }
    node.set(parts[parts.length - 1], v);
  }
  const lines: string[] = [];
  const emit = (node: Map<string, unknown>, depth: number) => {
    for (const [k, v] of [...node.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const pad = '  '.repeat(depth);
      if (typeof v === 'string') {
        lines.push(`${pad}"${yamlEscapeDouble(k)}": "${yamlEscapeDouble(v)}"`);
      } else {
        lines.push(`${pad}"${yamlEscapeDouble(k)}":`);
        emit(v as Map<string, unknown>, depth + 1);
      }
    }
  };
  emit(tree, base);
  return `# open-locale export\n${rootLine}${lines.join('\n')}\n`;
}

// Locate the end of the token without treating a literal quote or hash as
// syntax. Callers still validate the token's escapes with unquote.
function closingQuote(text: string): number {
  const quote = text[0];
  for (let i = 1; i < text.length; i++) {
    if (quote === '"' && text[i] === '\\') { i++; continue; }
    if (text[i] === quote) {
      if (quote === "'" && text[i + 1] === "'") { i++; continue; }
      return i;
    }
  }
  return -1;
}

function unquote(text: string): string | null {
  if (text.startsWith("'")) {
    if (text.length < 2 || !text.endsWith("'")) return null;
    const inner = text.slice(1, -1);
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] !== "'") { out += inner[i]; continue; }
      if (inner[i + 1] !== "'") return null;
      out += "'";
      i++;
    }
    return out;
  }
  if (text.startsWith('"')) {
    if (text.length < 2 || !text.endsWith('"')) return null;
    const inner = text.slice(1, -1);
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '"') return null;
      if (inner[i] !== '\\') { out += inner[i]; continue; }
      if (i + 1 >= inner.length) return null;
      const c = inner[++i];
      const named = YAML_NAMED_ESCAPES.get(c);
      if (named !== undefined) { out += named; continue; }
      const digits = c === 'x' ? 2 : c === 'u' ? 4 : c === 'U' ? 8 : 0;
      if (digits) {
        const hex = inner.slice(i + 1, i + 1 + digits);
        if (hex.length !== digits || !/^[0-9a-fA-F]+$/.test(hex)) return null;
        const point = parseInt(hex, 16);
        // Preserve existing paired UTF-16 \u escapes. \U always represents
        // a single Unicode scalar and cannot name a surrogate code unit.
        if (point > 0x10ffff || (c === 'U' && point >= 0xd800 && point <= 0xdfff)) return null;
        out += String.fromCodePoint(point);
        i += digits;
        continue;
      }
      return null; // unknown escape: reject rather than guess
    }
    return out;
  }
  return null; // not quoted
}

const FORBIDDEN_PLAIN_START = /^(?:!|&|\*|\{|\[|\||>|@|`|-\s)/;
const FORBIDDEN_ANYWHERE_RE = /(^|\s)(?:&\w+|\*\w+|![\w!])|^\s*\.\.\.\s*$/;

const INVALID_RAW_SCALAR_CHAR = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ufffe\uffff]/u;
const EMPTY_MAP = /^\{[ \t]*\}(?:[ \t]+(?:#[\s\S]*)?)?$/;

// Optional explicit indent and chomping indicator, in either YAML order.
const BLOCK_HEADER = /^([|>])([1-9][+-]?|[+-][1-9]?)?(?:[ \t]+(?:#.*)?)?$/;

function foldBlockLines(lines: string[]): string {
  const pieces: string[] = [];
  let previous = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].length) continue;
    if (previous < 0) {
      pieces.push('\n'.repeat(i));
    } else {
      const gap = i - previous;
      // More-indented (including tab-leading) lines keep the original breaks.
      // Two ordinary lines use a space, or one newline per empty line between.
      const spaced = /^[ \t]/.test(lines[previous]) || /^[ \t]/.test(lines[i]);
      pieces.push(spaced ? '\n'.repeat(gap) : gap === 1 ? ' ' : '\n'.repeat(gap - 1));
    }
    pieces.push(lines[i]);
    previous = i;
  }
  return pieces.join('');
}

function readBlockScalar(lines: string[], start: number, limit: number, parentIndent: number,
  indicator: string, folded: boolean): { next: number; value: string | null } {
  const explicit = /[1-9]/.exec(indicator)?.[0];
  const chomp = /[+-]/.exec(indicator)?.[0];
  let indent = explicit ? parentIndent + Number(explicit) : undefined;
  let widestLeadingBlank = 0;
  let end = start;
  for (; end < limit; end++) {
    const line = lines[end];
    const spaces = /^ */.exec(line)![0].length;
    if (spaces === line.length) {
      if (indent === undefined) widestLeadingBlank = Math.max(widestLeadingBlank, spaces);
      continue;
    }
    if (spaces <= parentIndent) break;
    // A blank-only block infers its indent from the widest blank line.
    // A less indented comment ends it, rather than becoming its first text.
    if (line[spaces] === '#' && spaces < (indent ?? widestLeadingBlank)) break;
    if (indent === undefined) {
      if (widestLeadingBlank > spaces) return { next: end + 1, value: null };
      indent = spaces;
    }
    if (spaces < indent) return { next: end + 1, value: null };
  }
  const content: string[] = [];
  let lastTextEnd = 0;
  for (let i = start; i < end; i++) {
    const text = lines[i].slice(indent ?? widestLeadingBlank);
    if (INVALID_RAW_SCALAR_CHAR.test(text)) return { next: end, value: null };
    content.push(text);
    if (text.length) lastTextEnd = content.length;
  }
  const hasLineBreak = (line: number) => line < lines.length - 1;
  const text = content.slice(0, lastTextEnd);
  const body = folded ? foldBlockLines(text) : text.join('\n');
  // Chomping operates on the original trailing breaks, not on folded text.
  let trailingBreaks = 0;
  if (chomp === '+' && content.length) {
    trailingBreaks = content.length - Math.max(1, lastTextEnd) + Number(hasLineBreak(end - 1));
  } else if (chomp !== '-' && lastTextEnd > 0 && hasLineBreak(start + lastTextEnd - 1)) {
    trailingBreaks = 1;
  }
  return { next: end, value: body + '\n'.repeat(trailingBreaks) };
}

const LOCALE_SHAPE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

const directiveRejected = () => ({ rows: [], rejected: 1, invalidDirective: true as const });

export function parseYaml(text: string, localeRoot?: string): { rows: [string, string][]; rejected: number; invalidDirective?: true } {
  let rows: [string, string][] = [];
  let rejected = 0;
  const seen = new Set<string>();
  let topMapRoots = 0;
  let topRoot: string | null = null;
  let topLeaf = false;
  let scalarIndent: number | null = null;
  const rootKeys = new Set<string>();
  let rootIndent: number | null = null;
  let sawContent = false;
  let yamlVersionDeclared = false;
  let documentStarted = false;
  let documentEnded = false;
  let emptyCatalog = false;
  const stack: { indent: number; prefix: string; children: number; childIndent: number | null; keys: Set<string> }[] = [];
  // A file marker is not part of the first YAML line's indentation.
  const input = text.replace(/^\uFEFF/, '');
  if (input.startsWith('\uFEFF')) return { rows, rejected: 1 };
  const lines = input.split(/\r\n|\r|\n/);
  // The empty split element after a final line break is not a physical line.
  const limit = lines.length - (lines.at(-1) === '' ? 1 : 0);
  for (let lineIndex = 0; lineIndex < limit; lineIndex++) {
    const line = lines[lineIndex];
    const indentation = /^[ \t]*/.exec(line)![0];
    const content = line.slice(indentation.length);
    if (content === '' || content.startsWith('#')) continue;
    if (content.startsWith('%')) {
      if (indentation || yamlVersionDeclared || documentStarted || sawContent || documentEnded ||
          !/^%YAML[ \t]+1\.2(?:[ \t]+(?:#.*)?)?$/.test(line)) return directiveRejected();
      // This exact directive only describes the input; never change scalar typing.
      yamlVersionDeclared = true;
      continue;
    }
    const marker = /^(---|\.\.\.)(?:[ \t]+(?:#.*)?)?$/.exec(line)?.[1];
    if (marker === '---' && !documentStarted && !sawContent && !documentEnded) {
      documentStarted = true;
      continue;
    }
    if (yamlVersionDeclared && !documentStarted) return directiveRejected();
    if (marker === '...' && sawContent && !documentEnded) {
      documentEnded = true;
      continue;
    }
    if (documentEnded || emptyCatalog) { rejected++; continue; }
    const first = !sawContent;
    sawContent = true;
    if (/^(---|\.\.\.)(?:[ \t]|$)/.test(content)) { rejected++; continue; }
    const indent = indentation.length;
    if (indentation.includes('\t')) { rejected++; continue; }
    if (scalarIndent !== null && indent > scalarIndent) { rejected++; continue; }
    scalarIndent = null;
    if (first && indent === 0 && EMPTY_MAP.test(content)) { emptyCatalog = true; continue; }
    if (content.startsWith('- ') || content === '-') { rejected++; continue; } // list item
    // Split key from value at a colon followed by horizontal whitespace or end of line.
    let keyText = '';
    let rest = '';
    let separated = true;
    if (content.startsWith('"') || content.startsWith("'")) {
      const end = closingQuote(content);
      if (end === -1) { rejected++; continue; }
      const gap = /^[ \t]*/.exec(content.slice(end + 1))![0].length;
      const colon = end + 1 + gap;
      if (content[colon] !== ':') { rejected++; continue; }
      keyText = content.slice(0, end + 1);
      rest = content.slice(colon + 1);
      separated = /^[ \t]/.test(rest);
      // With alignment padding, require a block-mapping separator. Keep the
      // legacy adjacent-value behavior for already accepted unpadded keys.
      if (gap && rest && !separated) { rejected++; continue; }
    } else {
      const colon = content.search(/:(?=[ \t]|$)/);
      if (colon < 0) { rejected++; continue; }
      let keyEnd = colon;
      while (keyEnd > 0 && (content[keyEnd - 1] === ' ' || content[keyEnd - 1] === '\t')) keyEnd--;
      keyText = content.slice(0, keyEnd);
      rest = content.slice(colon + 1);
      // The line would be a bare scalar if a comment starts before its colon.
      // An unseparated hash, like the earlier unseparated colons, is key text.
      if (keyText === '' || /[ \t]#/.test(keyText) || FORBIDDEN_PLAIN_START.test(keyText) || /^(?:\?|:)($|\s)/.test(keyText)) { rejected++; continue; }
    }
    // Separator spaces and tabs are syntax, not part of the scalar. Quoted interior
    // spaces remain untouched, and syntax checks see the actual first token.
    rest = rest.replace(/^[ \t]+/, '');
    if (rest.startsWith('#')) rest = ''; // comment-only value opens a map, never a string
    const key = keyText.startsWith('"') || keyText.startsWith("'") ? unquote(keyText) : keyText;
    if (key === null || key === '') { rejected++; continue; }
    if (first && indent === 0 && key === localeRoot && EMPTY_MAP.test(rest)) { emptyCatalog = true; continue; }
    // Popped frames with no children were bare `key:` null leaves: reject.
    while (stack.length > 0 && indent <= stack[stack.length - 1].indent) {
      const frame = stack.pop()!;
      if (frame.children === 0) rejected++;
    }
    const parent = stack[stack.length - 1];
    if (parent) {
      if (parent.childIndent === null) parent.childIndent = indent;
      else if (parent.childIndent !== indent) { rejected++; continue; }
    } else {
      if (rootIndent === null) rootIndent = indent;
      else if (rootIndent !== indent) { rejected++; continue; }
    }
    const siblingKeys = stack.length > 0 ? stack[stack.length - 1].keys : rootKeys;
    if (siblingKeys.has(key)) { rejected++; continue; }
    siblingKeys.add(key);
    if (stack.length > 0) stack[stack.length - 1].children++;
    const prefix = stack.length > 0 ? stack[stack.length - 1].prefix + '.' : '';
    const flat = prefix + key;
    if (rest === '') {
      // Map node opens (children follow at greater indent).
      if (stack.length === 0) { topMapRoots++; topRoot = key; }
      stack.push({ indent, prefix: flat, children: 0, childIndent: null, keys: new Set<string>() });
      continue;
    }
    let value: string | null;
    const blockHeader = separated ? BLOCK_HEADER.exec(rest) : null;
    if (blockHeader) {
      const block = readBlockScalar(lines, lineIndex + 1, limit, indent, blockHeader[2] ?? '', blockHeader[1] === '>');
      lineIndex = block.next - 1;
      value = block.value;
      if (value === null) { rejected++; continue; }
    } else if (rest.startsWith('"') || rest.startsWith("'")) {
      const end = closingQuote(rest);
      // A comment may follow the closing quote only after separation space.
      // Do not accept extra scalar tokens or trim inside the quotes.
      if (end < 0 || !/^(?:[ \t]+(?:#[\s\S]*)?)?$/.test(rest.slice(end + 1))) { rejected++; continue; }
      value = unquote(rest.slice(0, end + 1));
      if (value === null) { rejected++; continue; }
    } else {
      // Plain scalar comments are not value syntax. No scalar typing.
      const comment = rest.search(/[ \t]#/);
      let end = comment < 0 ? rest.length : comment;
      while (end > 0 && (rest[end - 1] === ' ' || rest[end - 1] === '\t')) end--;
      value = rest.slice(0, end);
      // Only YAML separator space can make the colon a mapping token.
      if (INVALID_RAW_SCALAR_CHAR.test(value) || FORBIDDEN_PLAIN_START.test(value) ||
          FORBIDDEN_ANYWHERE_RE.test(value) || /:(?:[ \t]|$)/.test(value)) { rejected++; continue; }
    }
    if (seen.has(flat)) { rejected++; continue; }
    seen.add(flat);
    if (stack.length === 0) topLeaf = true;
    rows.push([flat, value]);
    scalarIndent = indent;
  }
  if (yamlVersionDeclared && !documentStarted) return directiveRejected();
  if (documentStarted && !sawContent) rejected++;
  while (stack.length > 0) {
    const frame = stack.pop()!;
    if (frame.children === 0) rejected++;
  }
  // Locale-root handling (Rails locale-file convention). Only a single
  // top-level map with no top-level leaves counts as a locale wrapper.
  if (localeRoot && rows.length > 0 && topMapRoots === 1 && !topLeaf && topRoot !== null) {
    if (topRoot === localeRoot) {
      rows = rows.map(([k, v]) => [k.slice(topRoot.length + 1), v] as [string, string]);
    } else if (LOCALE_SHAPE.test(topRoot)) {
      // A file rooted at a different locale is the wrong file: fail closed.
      rejected += rows.length;
    }
  }
  return { rows, rejected };
}
