// XLIFF 1.2 interchange. Subset: same-locale <file> sections with plain
// <trans-unit> entries and optional grouping in the <body>. The id is the key.
// Inline markup is limited to empty placeholders <x id="N"/>, <ph id="N"/>,
// isolated tags <it id="N"/> (optional pos), balanced wrappers <g id="N">...</g>
// (optional ctype token) and <mrk mtype="TOKEN">...</mrk>, and code elements
// <bpt id="N">CODE</bpt>, <ept id="N">CODE</ept> and <ph id="N">CODE</ph>, whose
// code is kept as an escaped `equiv` attribute on the stored token, in <source>
// or <target>. Their written form is stored as translation text and
// re-emitted as markup on export. Every other inline construct (<mrk>,
// <bpt>/<ept>, <it>, non-empty <ph>, extra attributes, unbalanced group tags)
// is rejected, never silently dropped. CDATA
// in direct source and target elements is plain text, not inline markup.
// Plain notes in groups and units are annotation metadata, not imported.
// Units without a <target> are untranslated and skipped (not rejected):
// importing a source-only file must not wipe stored values.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute, hasUnresolvableEntity } from './xml-entities';
import { escapeXmlCdata } from './xml-cdata';
import { hasValidXmlWhitespaceMode, readXmlAttributes } from './xml-attributes';
import { readXmlTextElement } from './xml-text-element';
import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { hasDirectXmlRecords, trackXmlRecordBoundaries } from './xml-record-boundaries';

const xmlUnescape = decodeXmlEntities;
const INVALID_WHITESPACE_MODE = Symbol('invalid XLIFF whitespace mode');
const whitespaceModeRejected = () => ({rows: [], rejected: 1, skipped: 0, invalidWhitespaceMode: true as const});

export type XliffExportRow = [key: string, source: string, target: string | undefined];

// A stored code token carries its code as an escaped attribute; export writes
// it back as the paired element other tools expect.
function expandCodeToken(token: string): string {
  const m = /^<(bpt|ept|ph)[ \t]+(id="[0-9]+"(?:[ \t]+ctype="[A-Za-z][A-Za-z0-9_-]*")?)[ \t]+equiv="([^"<>]*)"[ \t]*\/>$/.exec(token);
  if (!m) return token;
  return m[3] === '' ? `<${m[1]} ${m[2]}/>` : `<${m[1]} ${m[2]}>${m[3]}</${m[1]}>`;
}

// Escape translation text, keeping accepted tokens as the markup they are. An
// unbalanced wrapper is escaped instead of exported as broken markup.
function escapeXliffText(value: string): string {
  const keepMarkup = inlineBalanced(value);
  let out = '';
  let last = 0;
  for (const token of value.matchAll(INLINE_TOKEN_ALL)) {
    const written = token[0];
    out += escapeXmlText(value.slice(last, token.index));
    out += !keepMarkup && /^<\/?(?:g|mrk)\b/.test(written) ? escapeXmlText(written) : expandCodeToken(written);
    last = token.index + written.length;
  }
  return out + escapeXmlText(value.slice(last));
}

export function toXliff(rows: XliffExportRow[], sourceLanguage: string, targetLanguage: string): string {
  const units = rows
    .map(
      ([k, source, target]) =>
        `      <trans-unit id="${escapeXmlAttribute(k)}">\n` +
        `        <source>${escapeXliffText(source)}</source>\n` +
        (target === undefined ? '' : `        <target>${escapeXliffText(target)}</target>\n`) +
        `      </trans-unit>`,
    )
    .join('\n');
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">\n` +
    `  <file source-language="${escapeXmlAttribute(sourceLanguage)}" target-language="${escapeXmlAttribute(targetLanguage)}" datatype="plaintext" original="open-locale" xml:space="preserve">\n` +
    `    <body>\n${units}\n    </body>\n  </file>\n</xliff>\n`
  );
}

const XLIFF_12_NAMESPACE = 'urn:oasis:names:tc:xliff:document:1.2';

// XLIFF 2.0 export. Only shapes the 2.0 reader accepts are emitted, so an
// export re-imports unchanged. Inline 1.2 tokens are escaped as text because
// the 2.0 reader does not accept them.
export function toXliff20(rows: XliffExportRow[], sourceLanguage: string, targetLanguage: string): string {
  // Codes are collected across the file, then written once as <originalData>.
  const codes: string[] = [];
  const units = rows
    .map(([k, source, target]) => {
      const sourceText = escapeXliff20Text(source, codes);
      const targetText = target === undefined ? undefined : escapeXliff20Text(target, codes);
      return `    <unit id="${escapeXmlAttribute(k)}">\n      <segment>\n` +
        `        <source>${sourceText}</source>\n` +
        (targetText === undefined ? '' : `        <target>${targetText}</target>\n`) +
        `      </segment>\n    </unit>`;
    })
    .join('\n');
  const originalData = codes.length === 0 ? '' :
    '    <originalData>\n' + codes.map((code, index) => `      <data id="d${index + 1}">${code}</data>`).join('\n') + '\n    </originalData>\n';
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<xliff xmlns="${XLIFF_20_NAMESPACE}" version="2.0" srcLang="${escapeXmlAttribute(sourceLanguage)}" trgLang="${escapeXmlAttribute(targetLanguage)}">\n` +
    `  <file id="open-locale">\n${originalData}${units}\n  </file>\n</xliff>\n`
  );
}
const XLIFF_20_NAMESPACE = 'urn:oasis:names:tc:xliff:document:2.0';
// XLIFF 2.0 is read as a second, equally strict subset: file/unit/segment with a
// single segment per unit, plain source and target text, and inline codes
// <pc id="N">...</pc>, <sc id="N"/>, <ec startRef="N"/> and <ph id="N"/>. A code
// that carries a data reference is refused, because the original data it points
// at is not stored.
const XLIFF_20_ROOT_ATTRIBUTES = new Set(['version', 'srcLang', 'trgLang', 'xmlns']);
const XLIFF_20_FILE_ATTRIBUTES = new Set(['id', 'original']);
const XLIFF_20_UNIT_ATTRIBUTES = new Set(['id']);
const XLIFF_20_SEGMENT_ATTRIBUTES = new Set(['state']);
const XLIFF_20_TEXT_ATTRIBUTES = new Set<string>();
const XLIFF_20_CODE_ATTRIBUTES = String.raw`id="[0-9]+"(?:[ \t]+equiv="[^"<>]*")?`;
const XLIFF_20_INLINE_TOKEN_SOURCE = String.raw`<pc[ \t]+${XLIFF_20_CODE_ATTRIBUTES}[ \t]*>|<\/pc[ \t]*>|<sc[ \t]+${XLIFF_20_CODE_ATTRIBUTES}[ \t]*\/>|<ec[ \t]+startRef="[0-9]+"[ \t]*\/>|<ph[ \t]+${XLIFF_20_CODE_ATTRIBUTES}[ \t]*\/>`;
const XLIFF_20_INLINE_TOKEN = new RegExp(`^${XLIFF_20_INLINE_TOKEN_SOURCE}$`);
const XLIFF_20_INLINE_TOKEN_ALL = new RegExp(XLIFF_20_INLINE_TOKEN_SOURCE, 'g');
const isXliff20InlineToken = (token: string) => XLIFF_20_INLINE_TOKEN.test(token);

// <pc> wraps translation text and must close; a start code and its end code must
// name the same id, in order.
function xliff20Balanced(value: string): boolean {
  const starts = [...value.matchAll(/<sc[ \t]+id="([0-9]+)"/g)].map((m) => m[1]);
  const ends = [...value.matchAll(/<ec[ \t]+startRef="([0-9]+)"/g)].map((m) => m[1]);
  if (starts.join(',') !== ends.join(',')) return false;
  let depth = 0;
  for (const token of value.matchAll(XLIFF_20_INLINE_TOKEN_ALL)) {
    if (token[0].startsWith('</pc')) depth--;
    else if (token[0].startsWith('<pc')) depth++;
    if (depth < 0) return false;
  }
  return depth === 0;
}

// <originalData> holds the markup a code references. Pull it out of the file
// body and index it by id; anything malformed rejects the document.
const XLIFF_20_ORIGINAL_DATA_RE = /<originalData(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/originalData[ \t\r\n]*>)/;
const XLIFF_20_DATA_ITEM_RE = /<data(?=[ \t\r\n/>])([^<>]*?)>([\s\S]*?)<\/data[ \t\r\n]*>/g;
const XLIFF_20_CODE_ELEMENT_RE = /<(pc|sc|ph)([ \t]+[^<>]*?)?(\/?)>/g;

function readOriginalData(body: string): { rest: string; codes: Map<string, string> } | null {
  const match = XLIFF_20_ORIGINAL_DATA_RE.exec(body);
  if (!match) return { rest: body, codes: new Map() };
  if ((match[1] ?? '').trim() !== '') return null;
  const codes = new Map<string, string>();
  const inner = match[2] ?? '';
  for (const item of inner.matchAll(XLIFF_20_DATA_ITEM_RE)) {
    const attributes = readXmlAttributes(item[1]);
    const id = attributes?.get('id');
    if (!id || attributes.size !== 1 || codes.has(id) || /[<>]/.test(item[2])) return null;
    codes.set(id, item[2]);
  }
  if (inner.replace(XLIFF_20_DATA_ITEM_RE, '').trim() !== '') return null;
  return { rest: body.slice(0, match.index) + body.slice(match.index + match[0].length), codes };
}

// A code that names a data item keeps that item's markup the way 1.2 codes do:
// in an escaped `equiv` attribute on the stored token, so the stored text still
// carries no raw markup of its own.
function resolveXliff20Codes(body: string, codes: Map<string, string>): string | null {
  let out = '';
  let cursor = 0;
  for (const element of body.matchAll(XLIFF_20_CODE_ELEMENT_RE)) {
    const attributes = (element[2] ?? '').trim();
    const reference = /^id="([0-9]+)"[ \t]+dataRef="([^"]+)"$/.exec(attributes);
    if (!reference) continue;
    const code = codes.get(reference[2]);
    if (code === undefined) return null;
    out += body.slice(cursor, element.index);
    const selfClosing = element[3] === '/' ? '/' : '';
    out += `<${element[1]} id="${reference[1]}" equiv="${code.replace(/&/g, '&amp;')}"${selfClosing}>`;
    cursor = element.index! + element[0].length;
  }
  return cursor === 0 ? body : out + body.slice(cursor);
}

// On export the stored codes become an <originalData> block again and each
// token points at it, which is the shape other tools write and read.
function escapeXliff20Text(value: string, codes: string[]): string {
  const keepMarkup = xliff20Balanced(value);
  let out = '';
  let last = 0;
  for (const token of value.matchAll(XLIFF_20_INLINE_TOKEN_ALL)) {
    const written = token[0];
    let emitted = written;
    if (!keepMarkup && /^<\/?pc\b/.test(written)) {
      emitted = escapeXmlText(written);
    } else if (keepMarkup) {
      const code = /^<(pc|sc|ph)[ \t]+id="([0-9]+)"[ \t]+equiv="([^"<>]*)"[ \t]*(\/?)>$/.exec(written);
      if (code) {
        codes.push(code[3]);
        emitted = `<${code[1]} id="${code[2]}" dataRef="d${codes.length}"${code[4] ? '/' : ''}>`;
      }
    }
    out += escapeXmlText(value.slice(last, token.index));
    out += emitted;
    last = token.index + written.length;
  }
  return out + escapeXmlText(value.slice(last));
}
const UNIT_RE = /<trans-unit(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/trans-unit[ \t\r\n]*>)/g;
const GROUP_BOUNDARY = /<\/?group(?=[ \t\r\n/>]|$)/;
const MAX_GROUP_DEPTH = 100;
const SOURCE_ATTRIBUTES = new Set(['xml:lang', 'xml:space']);
// Target annotations are metadata; neither the workflow nor the unit key changes.
const TARGET_ATTRIBUTES = new Set([...SOURCE_ATTRIBUTES, 'state', 'state-qualifier', 'phase-name', 'equiv-trans', 'resname']);
const NOTE_ATTRIBUTES = new Set(['xml:lang', 'from', 'priority', 'annotates']);
const NOTE_RE = /<note(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([^<]*)<\/note[ \t\r\n]*>)/g;
// One inline token as it may be written: an empty placeholder, an isolated tag,
// a group opening tag, or a group closing tag. The id is numeric and ctype a
// bare token, so a stored token can never carry markup or an attribute of its own.
const INLINE_ID_SOURCE = String.raw`id="[0-9]+"(?:[ \t]+ctype="[A-Za-z][A-Za-z0-9_-]*")?(?:[ \t]+equiv="[^"<>]*")?`;
const MRK_SOURCE = String.raw`<mrk[ \t]+mtype="[A-Za-z][A-Za-z0-9_.-]*"[ \t]*>|<\/mrk[ \t]*>`;
const INLINE_TOKEN_SOURCE = String.raw`<(?:x|ph|bpt|ept)[ \t]+${INLINE_ID_SOURCE}[ \t]*\/>|<it[ \t]+${INLINE_ID_SOURCE}(?:[ \t]+pos="(?:open|close)")?[ \t]*\/>|<g[ \t]+${INLINE_ID_SOURCE}[ \t]*>|<\/g[ \t]*>|${MRK_SOURCE}`;
const INLINE_TOKEN = new RegExp(`^${INLINE_TOKEN_SOURCE}$`);
const INLINE_TOKEN_ALL = new RegExp(INLINE_TOKEN_SOURCE, 'g');
const isInlineToken = (token: string) => INLINE_TOKEN.test(token);

// Wrapper tags must nest and close inside one value; a stray or crossed tag is
// not translation text and is refused before any write.
function inlineBalanced(value: string): boolean {
  // A paired code is stored as two tokens; their ids must pair up in order, or
  // the stored text would describe a tag that never closes.
  const bptIds = [...value.matchAll(/<bpt[ \t]+id="([0-9]+)"/g)].map((m) => m[1]);
  const eptIds = [...value.matchAll(/<ept[ \t]+id="([0-9]+)"/g)].map((m) => m[1]);
  if (bptIds.join(',') !== eptIds.join(',')) return false;
  const stack: string[] = [];
  for (const token of value.matchAll(INLINE_TOKEN_ALL)) {
    const close = /^<\/(g|mrk)\b/.exec(token[0]);
    if (close) {
      if (stack.pop() !== close[1]) return false;
      continue;
    }
    const open = /^<(g|mrk)\b/.exec(token[0]);
    if (open) stack.push(open[1]);
  }
  return stack.length === 0;
}

// Unsupported constructs that must never be dropped silently.
const UNSUPPORTED_UNIT_RE = /<(group|alt-trans|seg-source|bin-source|bin-target|sub|prop|context-group|count-group)\b|<note[-.:]/;

// A code element carries escaped code as its content. The reader decodes XML
// entities before it checks inline markup, so <bpt id="1">&lt;b&gt;</bpt> would
// arrive looking like markup. Rewrite those elements into the canonical stored
// token first: id (and ctype) stay attributes and the code moves into an
// `equiv` attribute, escaped one level so a single decode pass yields exactly
// the escaped code. CDATA and comments are literal text and are left alone.
const CODE_ELEMENT_RE = /<(bpt|ept|ph)([ \t]+[^<>]*?)?>([^<>]*)<\/\1[ \t\r\n]*>/g;
const CODE_ELEMENT_ATTRIBUTES = /^id="[0-9]+"(?:[ \t]+ctype="[A-Za-z][A-Za-z0-9_-]*")?$/;

function normalizeCodeElements(body: string): string {
  const literals: [number, number][] = [];
  for (const literal of body.matchAll(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g)) {
    literals.push([literal.index!, literal.index! + literal[0].length]);
  }
  const inLiteral = (index: number) => literals.some(([start, end]) => index >= start && index < end);
  let out = '';
  let cursor = 0;
  for (const element of body.matchAll(CODE_ELEMENT_RE)) {
    if (inLiteral(element.index!)) continue;
    const attributes = (element[2] ?? '').trim();
    const code = element[3];
    // Anything else on a code element is left as written so the unit rejects
    // instead of being silently rewritten.
    if (!CODE_ELEMENT_ATTRIBUTES.test(attributes) || /[<>"]/.test(code)) continue;
    const escaped = code.replace(/&/g, '&amp;');
    out += body.slice(cursor, element.index);
    out += escaped === '' ? `<${element[1]} ${attributes}/>` : `<${element[1]} ${attributes} equiv="${escaped}"/>`;
    cursor = element.index! + element[0].length;
  }
  return cursor === 0 ? body : out + body.slice(cursor);
}

// Accept only complete, direct, plain-text notes. A note is annotation
// metadata, never a source, translation, or instruction for the importer.
function isPlainNote(attributes: string, value?: string): boolean {
  return readXmlAttributes(attributes, NOTE_ATTRIBUTES) !== null &&
    (value === undefined || !hasUnresolvableEntity(value));
}

function hasValidUnitNotes(body: string): boolean {
  const boundaries = trackXmlRecordBoundaries(body, 'note');
  if (boundaries.allConsumed()) return true;
  if (!hasDirectXmlRecords(body, 'note')) return false;
  for (const note of body.matchAll(NOTE_RE)) {
    if (!isPlainNote(note[1], note[2])) return false;
    boundaries.consume(note[2] !== undefined);
  }
  return boundaries.allConsumed();
}

// A legacy unit list may omit wrappers. When present, a wrapper must be
// unique and complete and may not leave translation units outside it.
function unwrapUnitContainer(text: string, tag: 'file' | 'body') {
  const name = String.raw`<${tag}(?=[ \t\r\n/>]|$)`;
  const starts = text.matchAll(new RegExp(name, 'g'));
  const first = starts.next().value;
  if (!starts.next().done) return null;
  const boundaries = trackXmlRecordBoundaries(text, tag);
  if (!first) return boundaries.allConsumed() ? { text, attrs: null } : null;
  if (!hasDirectXmlRecords(text, tag)) return null;
  const match = new RegExp(String.raw`${name}([^<>]*?)(?:\/>|>([\s\S]*?)<\/${tag}[ \t\r\n]*>)`, 'y');
  match.lastIndex = first.index;
  const wrapper = match.exec(text);
  if (!wrapper) return null;
  boundaries.consume(wrapper[2] !== undefined);
  if (!boundaries.allConsumed() ||
      !trackXmlRecordBoundaries(text.slice(0, wrapper.index), 'trans-unit').allConsumed() ||
      !trackXmlRecordBoundaries(text.slice(match.lastIndex), 'trans-unit').allConsumed() ||
      GROUP_BOUNDARY.test(text.slice(0, wrapper.index)) || GROUP_BOUNDARY.test(text.slice(match.lastIndex))) return null;
  const attrs = readXmlAttributes(wrapper[1]);
  return attrs ? { text: wrapper[2] ?? '', attrs } : null;
}

// True when an inline tag appears anywhere in the unit body except inside the
// already validated source and target text.
function hasInlineOutside(body: string, spans: [number, number][]): boolean {
  let masked = body;
  for (const [start, end] of [...spans].sort((a, b) => b[0] - a[0])) masked = masked.slice(0, start) + masked.slice(end);
  return /<(?:\/?g|x|ph|it|\/?mrk|\/?bpt|\/?ept)\b/.test(masked);
}

function readFileSections(text: string) {
  const start = /<file(?=[ \t\r\n/>]|$)/g;
  if (!start.exec(text) || !start.exec(text)) {
    const legacy = unwrapUnitContainer(text, 'file');
    return legacy ? [legacy] : null;
  }
  if (!hasDirectXmlRecords(text, 'file')) return null;
  const boundaries = trackXmlRecordBoundaries(text, 'file');
  const sections: { text: string; attrs: ReadonlyMap<string, string> }[] = [];
  const betweenFiles = /^(?:[ \t\r\n]|<\?[^<>]*?\?>)*$/;
  let end = 0;
  for (const match of text.matchAll(/<file(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/file[ \t\r\n]*>)/g)) {
    if (!betweenFiles.test(text.slice(end, match.index))) return null;
    const attrs = readXmlAttributes(match[1]);
    if (!attrs) return null;
    boundaries.consume(match[2] !== undefined);
    sections.push({text: match[2] ?? '', attrs});
    end = match.index + match[0].length;
  }
  return sections.length > 1 && boundaries.allConsumed() && betweenFiles.test(text.slice(end)) ? sections : null;
}

type XliffUnit = { attributes: string; body?: string; inheritedTranslate: string };
// The plain-text import honors translate only. The other supported group
// attributes describe a resource but never change its key, text, or scope.
const GROUP_ATTRIBUTES = new Set(['id', 'translate', 'datatype', 'restype', 'resname', 'xml:space']);

function readUnits(text: string, explicitBody: boolean): XliffUnit[] | typeof INVALID_WHITESPACE_MODE | null {
  if (!GROUP_BOUNDARY.test(text)) {
    if (!hasDirectXmlRecords(text, 'trans-unit')) return null;
    const boundaries = trackXmlRecordBoundaries(text, 'trans-unit');
    const units = Array.from(text.matchAll(UNIT_RE), m => {
      boundaries.consume(m[2] !== undefined);
      return {attributes: m[1], body: m[2], inheritedTranslate: 'yes'};
    });
    return boundaries.allConsumed() ? units : null;
  }
  if (!explicitBody || !hasDirectXmlRecords(text)) return null;
  const units: XliffUnit[] = [];
  const groups: { translate: string; startedChildren: boolean }[] = [{ translate: 'yes', startedChildren: false }];
  const unit = new RegExp(UNIT_RE.source, 'y');
  const note = new RegExp(NOTE_RE.source, 'y');
  const group = /<(\/?)group(?=[ \t\r\n/>])([^<>]*?)>/y;
  const spacing = /(?:[ \t\r\n]|<\?[^<>]*?\?>)+/y;
  let cursor = 0;
  while (cursor < text.length) {
    spacing.lastIndex = cursor;
    if (spacing.exec(text)) { cursor = spacing.lastIndex; continue; }
    const parent = groups[groups.length - 1];
    unit.lastIndex = cursor;
    const next = unit.exec(text);
    if (next) {
      parent.startedChildren = true;
      units.push({attributes: next[1], body: next[2], inheritedTranslate: parent.translate});
      cursor = unit.lastIndex;
      continue;
    }
    note.lastIndex = cursor;
    const annotation = note.exec(text);
    if (annotation) {
      // Group notes annotate following children. Do not accept stray body
      // notes or move an annotation after children into the group preamble.
      if (groups.length === 1 || parent.startedChildren || !isPlainNote(annotation[1], annotation[2])) return null;
      cursor = note.lastIndex;
      continue;
    }
    group.lastIndex = cursor;
    const match = group.exec(text);
    if (!match) return null;
    const [, close, tail] = match;
    if (close) {
      if (groups.length === 1 || !/^[ \t\r\n]*$/.test(tail)) return null;
      groups.pop();
    } else {
      const empty = tail.endsWith('/');
      const attrs = readXmlAttributes(empty ? tail.slice(0, -1) : tail, GROUP_ATTRIBUTES);
      if (!attrs || groups.length > MAX_GROUP_DEPTH) return null;
      if (!hasValidXmlWhitespaceMode(attrs)) return INVALID_WHITESPACE_MODE;
      const translate = xmlUnescape(attrs.get('translate') ?? parent.translate);
      if (translate !== 'yes' && translate !== 'no') return null;
      parent.startedChildren = true;
      if (!empty) groups.push({ translate, startedChildren: false });
    }
    cursor = group.lastIndex;
  }
  return groups.length === 1 ? units : null;
}

// XLIFF 2.0 subset reader. Every construct outside the subset rejects the
// document instead of being dropped: notes, ignorable content, metadata,
// originalData, several segments per unit, inline markup and unknown
// attributes all fail closed. An empty target still counts as a translation.
function parseXliff20(text: string, rootAttrs: ReadonlyMap<string, string>, expectedTargetLanguage?: string): {
  rows: [string, string][]; rejected: number; skipped: number; targetLanguageMismatch?: 'file' | 'target';
} {
  const rows: [string, string][] = [];
  let skipped = 0;
  for (const name of rootAttrs.keys()) if (!XLIFF_20_ROOT_ATTRIBUTES.has(name)) return { rows, rejected: 1, skipped: 0 };
  const srcLang = rootAttrs.get('srcLang');
  if (!srcLang || !xmlUnescape(srcLang).trim()) return { rows, rejected: 1, skipped: 0 };
  const trgLang = rootAttrs.get('trgLang');
  if (trgLang !== undefined) {
    const declared = xmlUnescape(trgLang).toLowerCase();
    const expected = expectedTargetLanguage?.toLowerCase();
    if (expected !== undefined && declared !== expected) return { rows, rejected: 1, skipped: 0, targetLanguageMismatch: 'file' };
  }
  if (!hasDirectXmlRecords(text, 'file')) return { rows, rejected: 1, skipped: 0 };
  const fileBoundaries = trackXmlRecordBoundaries(text, 'file');
  const between = /^(?:[ \t\r\n]|<\?[^<>]*?\?>)*$/;
  const seen = new Set<string>();
  let end = 0;
  for (const file of text.matchAll(/<file(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/file[ \t\r\n]*>)/g)) {
    if (!between.test(text.slice(end, file.index))) return { rows: [], rejected: 1, skipped: 0 };
    end = file.index + file[0].length;
    fileBoundaries.consume(file[2] !== undefined);
    const fileAttrs = readXmlAttributes(file[1].endsWith('/') ? file[1].slice(0, -1) : file[1], XLIFF_20_FILE_ATTRIBUTES);
    if (!fileAttrs || !fileAttrs.get('id')) return { rows: [], rejected: 1, skipped: 0 };
    const original = readOriginalData(file[2] ?? '');
    if (!original) return { rows: [], rejected: 1, skipped: 0 };
    const fileBody = original.rest;
    if (!hasDirectXmlRecords(fileBody, 'unit')) return { rows: [], rejected: 1, skipped: 0 };
    const unitBoundaries = trackXmlRecordBoundaries(fileBody, 'unit');
    let unitEnd = 0;
    for (const unit of fileBody.matchAll(/<unit(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/unit[ \t\r\n]*>)/g)) {
      if (!between.test(fileBody.slice(unitEnd, unit.index))) return { rows: [], rejected: 1, skipped: 0 };
      unitEnd = unit.index + unit[0].length;
      unitBoundaries.consume(unit[2] !== undefined);
      const unitAttrs = readXmlAttributes(unit[1].endsWith('/') ? unit[1].slice(0, -1) : unit[1], XLIFF_20_UNIT_ATTRIBUTES);
      const id = unitAttrs?.get('id');
      if (!unitAttrs || !id) return { rows: [], rejected: 1, skipped: 0 };
      const key = xmlUnescape(id);
      if (seen.has(key)) return { rows: [], rejected: 1, skipped: 0 };
      seen.add(key);
      const unitBody = unit[2] ?? '';
      const segments = [...unitBody.matchAll(/<segment(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/segment[ \t\r\n]*>)/g)];
      if (segments.length !== 1 || !hasDirectXmlRecords(unitBody, 'segment')) return { rows: [], rejected: 1, skipped: 0 };
      const segment = segments[0];
      if (!between.test(unitBody.slice(0, segment.index)) ||
          !between.test(unitBody.slice(segment.index + segment[0].length))) return { rows: [], rejected: 1, skipped: 0 };
      const segmentAttrs = readXmlAttributes(segment[1].endsWith('/') ? segment[1].slice(0, -1) : segment[1], XLIFF_20_SEGMENT_ATTRIBUTES);
      if (!segmentAttrs) return { rows: [], rejected: 1, skipped: 0 };
      const resolved = resolveXliff20Codes(segment[2] ?? '', original.codes);
      if (resolved === null) return { rows: [], rejected: 1, skipped: 0 };
      const segmentBody = resolved;
      if (!hasDirectXmlRecords(segmentBody, 'source', 'target')) return { rows: [], rejected: 1, skipped: 0 };
      const source = readXmlTextElement(segmentBody, 'source', XLIFF_20_TEXT_ATTRIBUTES, true, isXliff20InlineToken);
      const target = readXmlTextElement(segmentBody, 'target', XLIFF_20_TEXT_ATTRIBUTES, true, isXliff20InlineToken);
      if (source == null) return { rows: [], rejected: 1, skipped: 0 };
      if (!xliff20Balanced(source.value)) return { rows: [], rejected: 1, skipped: 0 };
      if (target === undefined) { skipped++; continue; }
      if (target === null) return { rows: [], rejected: 1, skipped: 0 };
      if (!xliff20Balanced(target.value)) return { rows: [], rejected: 1, skipped: 0 };
      // Anything else beside source and target inside the segment is unsupported.
      if (!between.test(segmentBody.slice(0, source.span[0])) ||
          !between.test(segmentBody.slice(source.span[1], target.span[0])) ||
          !between.test(segmentBody.slice(target.span[1]))) return { rows: [], rejected: 1, skipped: 0 };
      rows.push([key, decodeXmlElementText(target.value)]);
    }
    if (!unitBoundaries.allConsumed() || !between.test(fileBody.slice(unitEnd))) return { rows: [], rejected: 1, skipped: 0 };
  }
  if (!fileBoundaries.allConsumed() || !between.test(text.slice(end))) return { rows: [], rejected: 1, skipped: 0 };
  return { rows, rejected: 0, skipped };
}

export function parseXliff(text: string, expectedTargetLanguage?: string): {
  rows: [string, string][]; rejected: number; skipped: number; nonTranslatableSkipped?: number; targetLanguageMismatch?: 'file' | 'target'; invalidWhitespaceMode?: true; invalidEquivalenceMode?: true;
} {
  const rows: [string, string][] = [];
  let rejected = 0;
  let skipped = 0;
  let nonTranslatableSkipped = 0;
  const withEscapedCdata = escapeXmlCdata(text, path => {
    if (path[0] !== 'xliff') return false;
    let unit = 1;
    const hasFile = path[unit] === 'file';
    if (hasFile) unit++;
    if (path[unit] === 'body') {
      const firstChild = ++unit;
      while (path[unit] === 'group') unit++;
      if (hasFile && unit > firstChild && path.length === unit + 1 && path[unit] === 'note') return true;
    }
    if (hasFile && path[unit] === 'unit') {
      return path.length === unit + 3 && path[unit + 1] === 'segment' &&
        (path[unit + 2] === 'source' || path[unit + 2] === 'target');
    }
    return path.length === unit + 2 && path[unit] === 'trans-unit' &&
      (path[unit + 1] === 'source' || path[unit + 1] === 'target' || path[unit + 1] === 'note');
  });
  if (withEscapedCdata === null) return { rows, rejected: 1, skipped };
  text = withEscapedCdata;
  // Disabled units inside XML comments are not translations.
  text = text.replace(/<!--([\s\S]*?)-->/g, (_comment, body: string) => {
    if (body.includes('--') || body.endsWith('-')) rejected++;
    return '';
  });
  if (text.includes('<!--') || text.includes('-->')) rejected++;
  if (rejected > 0) return { rows, rejected, skipped };
  // No DTD/entity processing: reject declarations instead of guessing semantics.
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return { rows, rejected: 1, skipped };
  const document = readXmlDocumentEnvelope(text, 'xliff');
  if (!document) return { rows, rejected: 1, skipped };
  const { attributes: rootAttrs, body } = document;
  text = body;
  const version = rootAttrs.get('version');
  const namespace = rootAttrs.get('xmlns');
  if (version !== undefined && xmlUnescape(version) === '2.0') {
    if (namespace !== undefined && xmlUnescape(namespace) !== XLIFF_20_NAMESPACE) return { rows, rejected: 1, skipped: 0 };
    return parseXliff20(text, rootAttrs, expectedTargetLanguage);
  }
  // Keep unversioned legacy inputs, but never report success for a declared
  // dialect whose units cannot be interpreted (e.g. another XLIFF 2.x).
  if ((version !== undefined && xmlUnescape(version) !== '1.2') ||
      (namespace && xmlUnescape(namespace) !== XLIFF_12_NAMESPACE)) {
    return { rows, rejected: 1, skipped: 0 };
  }
  if (!hasValidXmlWhitespaceMode(rootAttrs)) return whitespaceModeRejected();
  const files = readFileSections(text);
  if (!files) return { rows, rejected: 1, skipped: 0 };
  let targetLocale = expectedTargetLanguage?.toLowerCase();
  for (const file of files) {
    if (!hasValidXmlWhitespaceMode(file.attrs)) return whitespaceModeRejected();
    const targetLanguage = file.attrs?.get('target-language');
    if (targetLanguage === undefined) continue;
    const declaredLocale = xmlUnescape(targetLanguage).toLowerCase();
    if (targetLocale !== undefined && targetLocale !== declaredLocale) {
      return { rows, rejected: 1, skipped: 0, targetLanguageMismatch: 'file' };
    }
    if (files.length > 1) targetLocale ??= declaredLocale;
  }
  const seen = new Set<string>();
  for (const file of files) {
    const unitBody = unwrapUnitContainer(file.text, 'body');
    if (!hasValidXmlWhitespaceMode(unitBody?.attrs)) return whitespaceModeRejected();
    const units = unitBody && readUnits(unitBody.text, file.attrs !== null && unitBody.attrs !== null);
    if (units === INVALID_WHITESPACE_MODE) return whitespaceModeRejected();
    if (!units) return { rows: [], rejected: 1, skipped: 0 };
    for (const unit of units) {
      const body = unit.body ?? '';
      const attrs = readXmlAttributes(unit.attributes);
      if (!hasValidXmlWhitespaceMode(attrs)) return whitespaceModeRejected();
      const id = attrs?.get('id');
      if (!id) { rejected++; continue; }
      const translate = xmlUnescape(attrs?.get('translate') ?? unit.inheritedTranslate);
      if (translate !== 'yes' && translate !== 'no') { rejected++; continue; }
      const key = xmlUnescape(id);
      if (seen.has(key)) { rejected++; continue; }
      seen.add(key);
      const unitBody = normalizeCodeElements(body);
      if (UNSUPPORTED_UNIT_RE.test(unitBody) || !trackXmlRecordBoundaries(unitBody, 'trans-unit').allConsumed() ||
          !hasValidUnitNotes(unitBody)) { rejected++; continue; }
      // Both <source/> and <source></source> are present, empty XML elements.
      const source = readXmlTextElement(unitBody, 'source', SOURCE_ATTRIBUTES, true, isInlineToken);
      if (source == null) { rejected++; continue; }
      if (!hasValidXmlWhitespaceMode(source.attributes)) return whitespaceModeRejected();
      if (!inlineBalanced(source.value)) { rejected++; continue; }
      const target = readXmlTextElement(unitBody, 'target', TARGET_ATTRIBUTES, true, isInlineToken);
      if (target === undefined) {
        if (translate === 'no') nonTranslatableSkipped++;
        else skipped++;
        continue;
      }
      if (target === null) { rejected++; continue; }
      // A placeholder is translation text only inside <source> or <target>.
      if (hasInlineOutside(unitBody, [source.span, ...(target ? [target.span] : [])])) { rejected++; continue; }
      if (!hasValidXmlWhitespaceMode(target.attributes)) return whitespaceModeRejected();
      if (!inlineBalanced(target.value)) { rejected++; continue; }
      const equivalence = target.attributes.get('equiv-trans');
      if (equivalence !== undefined && !['yes', 'no'].includes(xmlUnescape(equivalence))) {
        return { rows: [], rejected: 1, skipped: 0, invalidEquivalenceMode: true };
      }
      // Empty xml:lang makes no language assertion. Nonempty values must
      // agree with the import locale, even if a file declaration also agrees.
      const targetLang = target.attributes.get('xml:lang');
      if (targetLang) {
        const declaredTarget = xmlUnescape(targetLang).toLowerCase();
        if (targetLocale !== undefined && targetLocale !== declaredTarget) {
          return { rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'target' };
        }
        if (files.length > 1) targetLocale ??= declaredTarget;
      }
      if (translate === 'no') nonTranslatableSkipped++;
      else rows.push([key, decodeXmlElementText(target.value)]);
    }
  }
  return { rows, rejected, skipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
}
