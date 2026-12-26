// XLIFF 1.2 interchange. Subset: same-locale <file> sections with plain
// <trans-unit> entries and optional grouping in the <body>. The id is the key.
// Inline markup is limited to empty placeholders <x id="N"/>, <ph id="N"/>,
// isolated tags <it id="N"/> (optional pos), balanced wrappers <g id="N">...</g>
// (optional ctype token) and <mrk mtype="TOKEN">...</mrk>, and code elements
// <bpt id="N">CODE</bpt>, <ept id="N">CODE</ept> and <ph id="N">CODE</ph> (bpt and
// ept also accept the optional rid that links the two halves), whose code is
// kept as an escaped `equiv` attribute on the stored token, and paired
// replacement codes <bx id="N"/> and <ex id="N"/> (optional rid, ctype on bx
// only) kept exactly as written and matched by rid or, without one, by id, in
// <source> or <target>. Every supported element also keeps the annotations its
// own 1.2 schema allows (ctype, xid, clone, crc, rid, equiv-text) in any order
// and exactly as written. Their written form is stored as translation text and
// re-emitted as markup on export. Every other inline construct (<mrk>,
// <bpt>/<ept>, <it>, non-empty <ph>, extra attributes, unbalanced group tags)
// is rejected, never silently dropped. CDATA
// in direct source and target elements is plain text, not inline markup.
// Plain notes in groups and units are annotation metadata, not imported.
// Units without a <target> are untranslated and skipped (not rejected):
// importing a source-only file must not wipe stored values.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute, hasUnresolvableEntity, isXmlChar } from './xml-entities';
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
  const element = /^<(bpt|ept|ph)[ \t]+([^<>]*?)[ \t]*\/>$/.exec(token);
  if (!element) return token;
  const payload = /(?:^|[ \t]+)equiv="([^"<>]*)"/.exec(element[2]);
  if (!payload) return token;
  const rest = element[2].replace(/(?:^|[ \t]+)equiv="[^"<>]*"/, '').trim();
  if (rest === '') return token;
  return payload[1] === '' ? `<${element[1]} ${rest}/>` : `<${element[1]} ${rest}>${payload[1]}</${element[1]}>`;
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
  const units = rows
    .map(([k, source, target]) => {
      const codes = new Map<string, string>();
      const sourceText = escapeXliff20Text(source, codes);
      const targetText = target === undefined ? undefined : escapeXliff20Text(target, codes);
      const originalData = codes.size === 0 ? '' : '      <originalData>\n' +
        [...codes.entries()].map(([code, id]) => `        <data id="${id}">${code}</data>`).join('\n') +
        '\n      </originalData>\n';
      return `    <unit id="${escapeXmlAttribute(k)}">\n${originalData}      <segment>\n` +
        `        <source>${sourceText}</source>\n` +
        (targetText === undefined ? '' : `        <target>${targetText}</target>\n`) +
        `      </segment>\n    </unit>`;
    })
    .join('\n');
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<xliff xmlns="${XLIFF_20_NAMESPACE}" version="2.0" srcLang="${escapeXmlAttribute(sourceLanguage)}" trgLang="${escapeXmlAttribute(targetLanguage)}">\n` +
    `  <file id="open-locale">\n${units || '    <group id="empty"/>'}\n  </file>\n</xliff>\n`
  );
}
const XLIFF_20_NAMESPACE = 'urn:oasis:names:tc:xliff:document:2.0';
// XLIFF 2.0 is read as a second, equally strict subset: file/unit/segment with a
// single segment per unit, plain source and target text, and inline codes
// <pc id="name">...</pc>, <sc id="name"/>, <ec startRef="name"/>, <ph id="name"/>,
// <cp hex="XXXX"/> for a character XML cannot carry, the <sm id="name"/> /
// <em startRef="name"/> annotation markers and the <mrk id="name">...</mrk>
// spanning annotation. Supported data references are
// resolved against their owning unit and stored as escaped payloads on the
// existing translation tokens.
const XLIFF_20_ROOT_ATTRIBUTES = new Set(['version', 'srcLang', 'trgLang', 'xmlns', 'xml:space']);
const XLIFF_20_FILE_ATTRIBUTES = new Set(['id', 'original', 'xml:space', 'translate', 'canResegment', 'srcDir', 'trgDir']);
const XLIFF_20_UNIT_ATTRIBUTES = new Set(['id', 'name', 'xml:space', 'translate', 'canResegment', 'type', 'srcDir', 'trgDir']);
const XLIFF_20_SEGMENT_ATTRIBUTES = new Set(['id', 'state', 'subState', 'canResegment']);
// XML 1.0 NameChar repeated at least once (Nmtoken). A group or segment
// identifier is structural and never substitutes for a stored unit key.
const XML_NAME_TOKEN = /^[-.0-9:A-Z_a-z\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]+$/u;
// Unit IDs written as project keys must be valid without whitespace
// normalization; otherwise another reader could see a different key.
export const isXliff20UnitId = (key: string): boolean => XML_NAME_TOKEN.test(key);
const XLIFF_20_TEXT_ATTRIBUTES = new Set(['xml:space', 'xml:lang']);
const XLIFF_20_TARGET_ATTRIBUTES = new Set([...XLIFF_20_TEXT_ATTRIBUTES, 'order']);
// This subset never splits or merges segments. Validate the annotation but
// do not persist or infer a permission for future resegmentation.
function hasValidXliff20ResegmentMode(attrs: ReadonlyMap<string, string>): boolean {
  const mode = xmlUnescape(attrs.get('canResegment') ?? 'yes');
  return mode === 'yes' || mode === 'no';
}
function hasValidXliff20StructuralType(attrs: ReadonlyMap<string, string>): boolean {
  const value = attrs.get('type');
  if (value === undefined) return true;
  const type = xmlUnescape(value);
  // OASIS userDefinedValue permits two nonempty parts with no XML whitespace.
  return !type.startsWith('xlf:') && /^[^: \t\r\n]+:[^: \t\r\n]+$/.test(type);
}
function hasOnlyAutomaticXliff20Direction(attrs: ReadonlyMap<string, string>): boolean {
  // An explicit default on these scopes changes no direction setting across
  // the import/export boundary. Do not drop a forced direction override.
  return xmlUnescape(attrs.get('srcDir') ?? 'auto') === 'auto' &&
    xmlUnescape(attrs.get('trgDir') ?? 'auto') === 'auto';
}
const XLIFF_20_SEGMENT_STATES = new Set(['initial', 'translated', 'reviewed', 'final']);
const XLIFF_20_CODE_PAYLOAD = String.raw`(?:[ \t]+equiv="[^"<>]*")?`;
const XML_NAME_TOKEN_SOURCE = XML_NAME_TOKEN.source.slice(1, -1);
const XLIFF_20_CODE_ID = String.raw`id="${XML_NAME_TOKEN_SOURCE}"`;
// Annotation types are the three standard names or a user name that is not
// reserved to the specification namespace.
const XLIFF_20_ANNOTATION_TYPE = String.raw`(?:(?:generic|comment|term)|(?!xlf:)[A-Za-z0-9._-]+:[A-Za-z0-9._-]+)`;
const XLIFF_20_ANNOTATION_ATTRIBUTES = String.raw`(?:(?:[ \t]+type="${XLIFF_20_ANNOTATION_TYPE}")(?:[ \t]+translate="(?:yes|no)")?|(?:[ \t]+translate="(?:yes|no)")(?:[ \t]+type="${XLIFF_20_ANNOTATION_TYPE}")?)?`;
const XLIFF_20_INLINE_TOKEN_SOURCE = String.raw`<pc[ \t]+${XLIFF_20_CODE_ID}${XLIFF_20_CODE_PAYLOAD}(?:[ \t]+equivEnd="[^"<>]*")?[ \t]*>|<\/pc[ \t]*>|<sc[ \t]+${XLIFF_20_CODE_ID}${XLIFF_20_CODE_PAYLOAD}[ \t]*\/>|<ec[ \t]+startRef="${XML_NAME_TOKEN_SOURCE}"${XLIFF_20_CODE_PAYLOAD}[ \t]*\/>|<ph[ \t]+${XLIFF_20_CODE_ID}${XLIFF_20_CODE_PAYLOAD}[ \t]*\/>|<cp[ \t]+hex="[^"<>]*"[ \t]*\/>|<sm[ \t]+id="${XML_NAME_TOKEN_SOURCE}"${XLIFF_20_ANNOTATION_ATTRIBUTES}[ \t]*\/>|<em[ \t]+startRef="${XML_NAME_TOKEN_SOURCE}"[ \t]*\/>|<mrk[ \t]+id="${XML_NAME_TOKEN_SOURCE}"${XLIFF_20_ANNOTATION_ATTRIBUTES}[ \t]*>|<\/mrk[ \t]*>`;
const XLIFF_20_INLINE_TOKEN = new RegExp(`^(?:${XLIFF_20_INLINE_TOKEN_SOURCE})$`, 'u');
const XLIFF_20_INLINE_TOKEN_ALL = new RegExp(XLIFF_20_INLINE_TOKEN_SOURCE, 'gu');
// A code point stands for a character XML cannot carry: one UTF-16 code unit
// that is not a legal XML character. A legal character must be written as text.
function hasValidXliff20CodePoint(token: string): boolean {
  if (!token.startsWith('<cp')) return true;
  const hex = /^<cp[ \t]+hex="([0-9A-Fa-f]+)"[ \t]*\/>$/.exec(token)?.[1];
  return hex !== undefined && hex.length === 4 && !isXmlChar(Number.parseInt(hex, 16));
}
const isXliff20InlineToken = (token: string) => XLIFF_20_INLINE_TOKEN.test(token) && hasValidXliff20CodePoint(token);

// <pc> and <mrk> are XML nesting, so they must close in the order they opened.
// An sc/ec span or an sm/em annotation instead refers to an earlier start in the
// same text element and can close independently of another span.
function xliff20Balanced(value: string, segmentId?: string): boolean {
  const ids = new Set<string>(segmentId === undefined ? [] : [segmentId]);
  const open = new Set<string>();
  const nested: ('pc' | 'mrk')[] = [];
  for (const [token] of value.matchAll(XLIFF_20_INLINE_TOKEN_ALL)) {
    const closing = /^<\/(pc|mrk)[ \t]*>/.exec(token);
    if (closing) {
      if (nested.pop() !== closing[1]) return false;
      continue;
    }
    const marker = /^<(pc|mrk|sc|ec|ph|sm|em)[ \t]+(?:id|startRef)="([^"]+)"/.exec(token);
    if (!marker) continue;
    const [, tag, id] = marker;
    // Annotation end markers close one start marker, like split codes.
    if (tag === 'ec' || tag === 'em') {
      if (!open.delete(id)) return false;
      continue;
    }
    if (ids.has(id)) return false;
    ids.add(id);
    if (tag === 'sc' || tag === 'sm') open.add(id);
    if (tag === 'pc' || tag === 'mrk') nested.push(tag);
  }
  return nested.length === 0 && open.size === 0;
}

const XLIFF_20_TRIVIA_RE = /^(?:[ \t\r\n]|<\?[^<>]*?\?>)*$/;
const XLIFF_20_ORIGINAL_DATA_RE = /^(?:[ \t\r\n]|<\?[^<>]*?\?>)*<originalData[ \t\r\n]*>([\s\S]*?)<\/originalData[ \t\r\n]*>/;
const XLIFF_20_DATA_ATTRIBUTES = new Set(['id', 'xml:space', 'dir']);
const XLIFF_20_DATA_ITEM_RE = /<data(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([^<]*)<\/data[ \t\r\n]*>)/g;
const XLIFF_20_CODE_ELEMENT_RE = /<\/(pc)[ \t\r\n]*>|<(pc|sc|ec|ph)(?=[ \t\r\n/>])([^<>]*)>/g;
const XLIFF_20_CODE_EDITING_HINTS = ['canCopy', 'canDelete', 'canReorder'] as const;
const XLIFF_20_REF_ATTRIBUTES = new Set(['id', 'startRef', 'dataRef', 'dataRefStart', 'dataRefEnd', 'dir', 'canOverlap', 'isolated', ...XLIFF_20_CODE_EDITING_HINTS]);
const XLIFF_20_REF_NAMES = ['dataRef', 'dataRefStart', 'dataRefEnd'] as const;

// Contents must be simple XML text. The stored payload is its lexical XML
// form, with raw quotes escaped so they cannot end a stored attribute.
function isXliff20DataText(value: string): boolean {
  if (/[<>]/.test(value) || hasUnresolvableEntity(value)) return false;
  for (const char of value) if (!isXmlChar(char.codePointAt(0)!)) return false;
  return true;
}

function readOriginalData(body: string): { rest: string; codes?: Map<string, string> } | null {
  const match = XLIFF_20_ORIGINAL_DATA_RE.exec(body);
  if (!match) return { rest: body };
  const codes = new Map<string, string>();
  const inner = match[1];
  for (const item of inner.matchAll(XLIFF_20_DATA_ITEM_RE)) {
    const attributes = readXmlAttributes(item[1], XLIFF_20_DATA_ATTRIBUTES);
    const id = xmlUnescape(attributes?.get('id') ?? '');
    const space = attributes?.get('xml:space');
    // Normalize raw XML line ends, quotes and legal literal greater-than signs
    // before storing the lexical XML text inside a token attribute.
    const data = (item[2] ?? '').replace(/\r\n?/g, '\n').replace(/"/g, '&quot;').replace(/>/g, '&gt;');
    if (!XML_NAME_TOKEN.test(id) || !attributes || (space !== undefined && xmlUnescape(space) !== 'preserve') ||
        xmlUnescape(attributes.get('dir') ?? 'auto') !== 'auto' || codes.has(id) || !isXliff20DataText(data)) return null;
    codes.set(id, data);
  }
  if (codes.size === 0 || !XLIFF_20_TRIVIA_RE.test(inner.replace(XLIFF_20_DATA_ITEM_RE, ''))) return null;
  return { rest: body.slice(match[0].length), codes };
}

function resolveXliff20Codes(body: string, codes: ReadonlyMap<string, string> | undefined, legacy: boolean): string | null {
  let out = '';
  let cursor = 0;
  for (const element of body.matchAll(XLIFF_20_CODE_ELEMENT_RE)) {
    const [, closing, name, tail] = element;
    if (closing) {
      out += body.slice(cursor, element.index) + '</pc>';
      cursor = element.index! + element[0].length;
      continue;
    }
    const selfClosing = tail.endsWith('/');
    const attributes = readXmlAttributes(selfClosing ? tail.slice(0, -1) : tail, XLIFF_20_REF_ATTRIBUTES);
    // Leave the existing stored-token fallback alone. For supported plain
    // XML tokens, canonicalize quoting and whitespace even without a dataRef.
    if (!attributes) continue;
    // Only omit hints whose meaning is unchanged by writing the schema default.
    if (XLIFF_20_CODE_EDITING_HINTS.some(hint => xmlUnescape(attributes.get(hint) ?? 'yes') !== 'yes')) return null;
    const split = name === 'sc' || name === 'ec';
    const overlap = attributes.get('canOverlap');
    const isolated = attributes.get('isolated');
    if ((overlap !== undefined && (!split || xmlUnescape(overlap) !== 'yes')) ||
        (isolated !== undefined && (!split || xmlUnescape(isolated) !== 'no'))) return null;
    const direction = attributes.get('dir');
    if (direction !== undefined && (name === 'ph' || xmlUnescape(direction) !== 'auto')) return null;
    const idAttr = name === 'ec' ? 'startRef' : 'id';
    const id = xmlUnescape(attributes.get(idAttr) ?? '');
    if (!XML_NAME_TOKEN.test(id) || attributes.has(name === 'ec' ? 'id' : 'startRef') || selfClosing === (name === 'pc')) return null;
    const allowedRefs = name === 'pc' && !legacy ? ['dataRefStart', 'dataRefEnd'] : ['dataRef'];
    let token = `<${name} ${idAttr}="${id}"`;
    for (const attr of XLIFF_20_REF_NAMES) {
      const ref = attributes.get(attr);
      if (ref === undefined) continue;
      if (!allowedRefs.includes(attr)) return null;
      const data = codes?.get(xmlUnescape(ref));
      if (data === undefined) return null;
      token += ` ${attr === 'dataRefEnd' ? 'equivEnd' : 'equiv'}="${data.replace(/&/g, '&amp;')}"`;
    }
    out += body.slice(cursor, element.index) + token + (selfClosing ? '/>' : '>');
    cursor = element.index! + element[0].length;
  }
  return cursor === 0 ? body : out + body.slice(cursor);
}

// Share identical payloads within a unit (including source and target), never
// across units. A legacy pc `equiv` now exports as the standard start reference.
const XLIFF_20_STORED_CODE_RE = new RegExp(String.raw`^<(pc|sc|ec|ph)[ \t]+((?:id|startRef)="${XML_NAME_TOKEN_SOURCE}")((?:[ \t]+equiv(?:End)?="[^"<>]*")*)[ \t]*(\/?)>$`, 'u');
const XLIFF_20_STORED_PAYLOAD_RE = /[ \t]+(equiv(?:End)?)="([^"]*)"/g;

function readStoredXliff20Code(token: string) {
  const code = XLIFF_20_STORED_CODE_RE.exec(token);
  return code?.[3] ? { name: code[1], id: code[2], end: code[4], payloads: [...code[3].matchAll(XLIFF_20_STORED_PAYLOAD_RE)] } : undefined;
}

function escapeXliff20Text(value: string, codes: Map<string, string>): string {
  const tokens = [...value.matchAll(XLIFF_20_INLINE_TOKEN_ALL)].map(token => ({ token, code: readStoredXliff20Code(token[0]) }));
  const keepMarkup = xliff20Balanced(value) && tokens.every(({ code }) => code?.payloads.every(payload => isXliff20DataText(payload[2])) ?? true);
  if (!keepMarkup) return escapeXmlText(value);
  let out = '';
  let last = 0;
  for (const { token, code } of tokens) {
    const written = token[0];
    let emitted = written;
    if (code) {
      const refs = code.payloads.map(([, attr, data]) => {
        let id = codes.get(data);
        if (id === undefined) {
          id = `d${codes.size + 1}`;
          codes.set(data, id);
        }
        const name = code.name !== 'pc' ? 'dataRef' : attr === 'equivEnd' ? 'dataRefEnd' : 'dataRefStart';
        return ` ${name}="${id}"`;
      });
      emitted = `<${code.name} ${code.id}${refs.join('')}${code.end}>`;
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
// XML does not fix an attribute order, so each element lists the annotations
// its own 1.2 schema allows and the tail accepts them in any order. Repeated
// attribute names are refused by the token predicate below.
const X12_CTYPE = String.raw`ctype="[A-Za-z][A-Za-z0-9_-]*"`;
const X12_XID = String.raw`xid="[A-Za-z0-9._-]+"`;
const X12_CLONE = String.raw`clone="(?:yes|no)"`;
const X12_CRC = String.raw`crc="[0-9]+"`;
const X12_RID = String.raw`rid="[0-9]+"`;
const X12_EQUIV_TEXT = String.raw`equiv-text="[^"<>]*"`;
const X12_EQUIV = String.raw`equiv="[^"<>]*"`;
const X12_TAILS = {
  x: [X12_CTYPE, X12_XID, X12_CLONE, X12_EQUIV_TEXT],
  ph: [X12_CTYPE, X12_XID, X12_CRC, X12_EQUIV_TEXT, X12_EQUIV],
  g: [X12_CTYPE, X12_XID, X12_CLONE, X12_EQUIV_TEXT],
  it: [X12_CTYPE, X12_XID, X12_CRC, X12_RID, X12_EQUIV_TEXT, String.raw`pos="(?:open|close)"`],
  bpt: [X12_CTYPE, X12_XID, X12_CRC, X12_RID, X12_EQUIV_TEXT, X12_EQUIV],
  bx: [X12_CTYPE, X12_XID, X12_CLONE, X12_RID, X12_EQUIV_TEXT],
  ex: [X12_XID, X12_RID, X12_EQUIV_TEXT],
} as const;
const x12Tail = (element: keyof typeof X12_TAILS) =>
  String.raw`(?:[ \t]+(?:${X12_TAILS[element].join('|')}))*`;
const MRK_SOURCE = String.raw`<mrk[ \t]+mtype="[A-Za-z][A-Za-z0-9_.-]*"[ \t]*>|<\/mrk[ \t]*>`;
// Paired replacement codes keep no code text, so their written form is the
// stored form. The optional rid links the two halves; bx also allows a
// delimiter type and ex does not (XLIFF 1.2 inline element schema).
const BX_SOURCE = String.raw`<bx[ \t]+id="[0-9]+"${x12Tail('bx')}[ \t]*\/>`;
const EX_SOURCE = String.raw`<ex[ \t]+id="[0-9]+"${x12Tail('ex')}[ \t]*\/>`;
const INLINE_TOKEN_SOURCE = String.raw`<x[ \t]+id="[0-9]+"${x12Tail('x')}[ \t]*\/>|<ph[ \t]+id="[0-9]+"${x12Tail('ph')}[ \t]*\/>|<(?:bpt|ept)[ \t]+id="[0-9]+"${x12Tail('bpt')}[ \t]*\/>|<it[ \t]+id="[0-9]+"${x12Tail('it')}[ \t]*\/>|<g[ \t]+id="[0-9]+"${x12Tail('g')}[ \t]*>|<\/g[ \t]*>|${MRK_SOURCE}|${BX_SOURCE}|${EX_SOURCE}`;
const INLINE_TOKEN = new RegExp(`^${INLINE_TOKEN_SOURCE}$`);
const INLINE_TOKEN_ALL = new RegExp(INLINE_TOKEN_SOURCE, 'g');
// A repeated attribute is not well-formed XML.
const INLINE_ATTRIBUTE_NAME_RE = /[ \t]+([A-Za-z][A-Za-z0-9:_-]*)=/g;
const isInlineToken = (token: string): boolean => {
  if (!INLINE_TOKEN.test(token)) return false;
  const names = [...token.matchAll(INLINE_ATTRIBUTE_NAME_RE)].map(match => match[1]);
  return new Set(names).size === names.length;
};

// Wrapper tags must nest and close inside one value; a stray or crossed tag is
// not translation text and is refused before any write.
function inlineBalanced(value: string): boolean {
  // Paired code elements and replacement codes keep two halves that must nest
  // inside one value and agree: by rid when both halves carry one and by id
  // when neither does, the XLIFF 1.2 matching rule. Each kind closes its own.
  const pairs: { id: string; rid?: string; closes: 'ept' | 'ex' }[] = [];
  const stack: string[] = [];
  for (const token of value.matchAll(INLINE_TOKEN_ALL)) {
    const written = token[0];
    const paired = /^<(bpt|ept|bx|ex)[ \t]+([^<>]*?)[ \t]*\/>$/.exec(written);
    if (paired) {
      const id = /^id="([0-9]+)"/.exec(paired[2])![1];
      const rid = /[ \t]rid="([0-9]+)"/.exec(paired[2])?.[1];
      if (paired[1] === 'bpt' || paired[1] === 'bx') {
        pairs.push({ id, rid, closes: paired[1] === 'bpt' ? 'ept' : 'ex' });
        continue;
      }
      const started = pairs.pop();
      if (!started || started.closes !== paired[1]) return false;
      if ((started.rid === undefined) !== (rid === undefined)) return false;
      if (started.rid !== undefined ? started.rid !== rid : started.id !== id) return false;
      continue;
    }
    const close = /^<\/(g|mrk)\b/.exec(written);
    if (close) {
      if (stack.pop() !== close[1]) return false;
      continue;
    }
    const open = /^<(g|mrk)\b/.exec(written);
    if (open) stack.push(open[1]);
  }
  return stack.length === 0 && pairs.length === 0;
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
const CODE_ELEMENT_ATTRIBUTES = new RegExp(String.raw`^id="[0-9]+"${x12Tail('bpt')}$`);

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

// A stored token keeps the replacement text exactly as the file wrote it, so the
// one entity decode on the way to storage must not consume its references.
function escapeReplacementTextReferences(value: string): string {
  return value.replace(/<[^<>]*>/g, token =>
    token.replace(/([ \t]equiv-text=")([^"]*)(")/g, (_all, head: string, text: string, tail: string) =>
      head + text.replace(/&/g, '&amp;') + tail));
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
  return /<(?:\/?g|x|ph|it|\/?mrk|\/?bpt|\/?ept|bx|ex)\b/.test(masked);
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

const XLIFF_20_NOTE_ATTRIBUTES = new Set(['id', 'appliesTo', 'category', 'priority']);

// Read at most one leading notes block. The caller still checks all remaining
// children, so a second or misplaced block cannot disappear as trivia.
function readXliff20NotesEnd(text: string, start = 0): number | null {
  const block = /(?:[ \t\r\n]|<\?[^<>]*?\?>)*<notes[ \t\r\n]*>([\s\S]*?)<\/notes[ \t\r\n]*>/y;
  block.lastIndex = start;
  const matched = block.exec(text);
  if (!matched) return start;
  const inner = matched[1];
  const ids = new Set<string>();
  let end = 0;
  for (const note of inner.matchAll(NOTE_RE)) {
    if (!XLIFF_20_TRIVIA_RE.test(inner.slice(end, note.index))) return null;
    const attrs = readXmlAttributes(note[1], XLIFF_20_NOTE_ATTRIBUTES);
    if (!attrs) return null;
    const id = attrs.get('id');
    if (id !== undefined) {
      const decoded = xmlUnescape(id);
      if (!XML_NAME_TOKEN.test(decoded) || ids.has(decoded)) return null;
      ids.add(decoded);
    }
    const appliesTo = attrs.get('appliesTo');
    if (appliesTo !== undefined && !/^(?:source|target)$/.test(xmlUnescape(appliesTo))) return null;
    const priority = attrs.get('priority');
    if (priority !== undefined && !/^[ \t\r\n]*\+?0*(?:[1-9]|10)[ \t\r\n]*$/.test(xmlUnescape(priority))) return null;
    const value = note[2] ?? '';
    if (hasUnresolvableEntity(value)) return null;
    for (const char of value) if (!isXmlChar(char.codePointAt(0)!)) return null;
    end = note.index + note[0].length;
  }
  return end > 0 && XLIFF_20_TRIVIA_RE.test(inner.slice(end)) ? block.lastIndex : null;
}

const XLIFF_20_GROUP_ATTRIBUTES = new Set(['id', 'name', 'translate', 'xml:space', 'canResegment', 'type', 'srcDir', 'trgDir']);

// Accept only units and plain structural groups at each level. The lexical
// balance check also catches crossed boundaries inside a group or unit.
function readXliff20Units(text: string, fileTranslate: string): XliffUnit[] | typeof INVALID_WHITESPACE_MODE | null {
  if (!hasDirectXmlRecords(text)) return null;
  const units: XliffUnit[] = [];
  const groupIds = new Set<string>();
  const translationScopes = [fileTranslate];
  const unit = /<unit(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/unit[ \t\r\n]*>)/y;
  const group = /<(\/?)group(?=[ \t\r\n/>])([^<>]*?)>/y;
  const spacing = /(?:[ \t\r\n]|<\?[^<>]*?\?>)+/y;
  let cursor = 0;
  while (cursor < text.length) {
    spacing.lastIndex = cursor;
    if (spacing.exec(text)) { cursor = spacing.lastIndex; continue; }
    const inheritedTranslate = translationScopes[translationScopes.length - 1];
    unit.lastIndex = cursor;
    const next = unit.exec(text);
    if (next) {
      units.push({ attributes: next[1], body: next[2], inheritedTranslate });
      cursor = unit.lastIndex;
      continue;
    }
    group.lastIndex = cursor;
    const matched = group.exec(text);
    if (!matched) return null;
    const [, close, tail] = matched;
    if (close) {
      if (translationScopes.length === 1 || tail.trim() !== '') return null;
      translationScopes.pop();
    } else {
      const empty = tail.endsWith('/');
      const attrs = readXmlAttributes(empty ? tail.slice(0, -1) : tail, XLIFF_20_GROUP_ATTRIBUTES);
      if (!attrs || !hasValidXliff20ResegmentMode(attrs) ||
          !hasValidXliff20StructuralType(attrs) || !hasOnlyAutomaticXliff20Direction(attrs) ||
          translationScopes.length > MAX_GROUP_DEPTH) return null;
      if (!hasValidXmlWhitespaceMode(attrs)) return INVALID_WHITESPACE_MODE;
      const id = xmlUnescape(attrs.get('id') ?? '');
      if (!XML_NAME_TOKEN.test(id) || groupIds.has(id)) return null;
      groupIds.add(id);
      const translate = xmlUnescape(attrs.get('translate') ?? inheritedTranslate);
      if (translate !== 'yes' && translate !== 'no') return null;
      if (!empty) {
        translationScopes.push(translate);
        const notesEnd = readXliff20NotesEnd(text, group.lastIndex);
        if (notesEnd === null) return null;
        cursor = notesEnd;
        continue;
      }
    }
    cursor = group.lastIndex;
  }
  return translationScopes.length === 1 ? units : null;
}

// XLIFF 2.0 subset reader. Every construct outside the subset rejects the
// document instead of being dropped: ignorable content, extension metadata,
// several segments per unit, and unsupported markup and attributes fail closed. An empty target still counts as a translation.
function parseXliff20(text: string, rootAttrs: ReadonlyMap<string, string>, expectedTargetLanguage?: string): {
  rows: [string, string][]; rejected: number; skipped: number; nonTranslatableSkipped?: number; targetLanguageMismatch?: 'file' | 'target'; invalidWhitespaceMode?: true;
} {
  const rows: [string, string][] = [];
  let skipped = 0;
  let nonTranslatableSkipped = 0;
  for (const name of rootAttrs.keys()) if (!XLIFF_20_ROOT_ATTRIBUTES.has(name)) return { rows, rejected: 1, skipped: 0 };
  if (!hasValidXmlWhitespaceMode(rootAttrs)) return whitespaceModeRejected();
  const srcLang = xmlUnescape(rootAttrs.get('srcLang') ?? '').toLowerCase();
  if (!srcLang.trim()) return { rows, rejected: 1, skipped: 0 };
  const trgLang = rootAttrs.get('trgLang');
  const declared = trgLang === undefined ? undefined : xmlUnescape(trgLang).toLowerCase();
  const expected = expectedTargetLanguage?.toLowerCase();
  if (declared !== undefined && expected !== undefined && declared !== expected) {
    return { rows, rejected: 1, skipped: 0, targetLanguageMismatch: 'file' };
  }
  if (!hasDirectXmlRecords(text, 'file')) return { rows, rejected: 1, skipped: 0 };
  const fileBoundaries = trackXmlRecordBoundaries(text, 'file');
  const between = XLIFF_20_TRIVIA_RE;
  const seenFiles = new Set<string>();
  const seen = new Set<string>();
  let end = 0;
  for (const file of text.matchAll(/<file(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/file[ \t\r\n]*>)/g)) {
    if (!between.test(text.slice(end, file.index))) return { rows: [], rejected: 1, skipped: 0 };
    end = file.index + file[0].length;
    fileBoundaries.consume(file[2] !== undefined);
    const fileAttrs = readXmlAttributes(file[1].endsWith('/') ? file[1].slice(0, -1) : file[1], XLIFF_20_FILE_ATTRIBUTES);
    const fileId = xmlUnescape(fileAttrs?.get('id') ?? '');
    if (!fileAttrs || !hasValidXliff20ResegmentMode(fileAttrs) || !hasOnlyAutomaticXliff20Direction(fileAttrs) ||
        !XML_NAME_TOKEN.test(fileId) || seenFiles.has(fileId)) return { rows: [], rejected: 1, skipped: 0 };
    seenFiles.add(fileId);
    if (!hasValidXmlWhitespaceMode(fileAttrs)) return whitespaceModeRejected();
    const fileTranslate = xmlUnescape(fileAttrs.get('translate') ?? 'yes');
    if (fileTranslate !== 'yes' && fileTranslate !== 'no') return { rows: [], rejected: 1, skipped: 0 };
    // Early Open-locale exports put this block on the file. Read those for
    // backward compatibility, but never merge legacy and unit-local tables.
    const fileBody = file[2] ?? '';
    const fileNotes = readXliff20NotesEnd(fileBody);
    if (fileNotes === null) return { rows: [], rejected: 1, skipped: 0 };
    const legacy = readOriginalData(fileBody.slice(fileNotes));
    if (!legacy) return { rows: [], rejected: 1, skipped: 0 };
    const units = readXliff20Units(legacy.rest, fileTranslate);
    if (units === INVALID_WHITESPACE_MODE) return whitespaceModeRejected();
    if (!units) return { rows: [], rejected: 1, skipped: 0 };
    for (const unit of units) {
      const tail = unit.attributes;
      const unitAttrs = readXmlAttributes(tail.endsWith('/') ? tail.slice(0, -1) : tail, XLIFF_20_UNIT_ATTRIBUTES);
      const id = unitAttrs?.get('id');
      if (!unitAttrs || !hasValidXliff20ResegmentMode(unitAttrs) ||
          !hasValidXliff20StructuralType(unitAttrs) || !hasOnlyAutomaticXliff20Direction(unitAttrs) || !id) return { rows: [], rejected: 1, skipped: 0 };
      if (!hasValidXmlWhitespaceMode(unitAttrs)) return whitespaceModeRejected();
      const translate = xmlUnescape(unitAttrs.get('translate') ?? unit.inheritedTranslate);
      if (translate !== 'yes' && translate !== 'no') return { rows: [], rejected: 1, skipped: 0 };
      const key = xmlUnescape(id);
      if (seen.has(key)) return { rows: [], rejected: 1, skipped: 0 };
      seen.add(key);
      const body = unit.body ?? '';
      const unitNotes = readXliff20NotesEnd(body);
      if (unitNotes === null) return { rows: [], rejected: 1, skipped: 0 };
      const original = readOriginalData(body.slice(unitNotes));
      if (!original || (legacy.codes && original.codes)) return { rows: [], rejected: 1, skipped: 0 };
      const unitBody = original.rest;
      const segments = [...unitBody.matchAll(/<segment(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/segment[ \t\r\n]*>)/g)];
      if (segments.length !== 1 || !hasDirectXmlRecords(unitBody, 'segment')) return { rows: [], rejected: 1, skipped: 0 };
      const segment = segments[0];
      if (!between.test(unitBody.slice(0, segment.index)) ||
          !between.test(unitBody.slice(segment.index + segment[0].length))) return { rows: [], rejected: 1, skipped: 0 };
      const segmentAttrs = readXmlAttributes(segment[1].endsWith('/') ? segment[1].slice(0, -1) : segment[1], XLIFF_20_SEGMENT_ATTRIBUTES);
      if (!segmentAttrs || !hasValidXliff20ResegmentMode(segmentAttrs)) return { rows: [], rejected: 1, skipped: 0 };
      const rawSegmentId = segmentAttrs.get('id');
      const segmentId = rawSegmentId === undefined ? undefined : xmlUnescape(rawSegmentId);
      if (segmentId !== undefined && !XML_NAME_TOKEN.test(segmentId)) return { rows: [], rejected: 1, skipped: 0 };
      const state = segmentAttrs.get('state');
      if (state !== undefined && !XLIFF_20_SEGMENT_STATES.has(xmlUnescape(state))) return { rows: [], rejected: 1, skipped: 0 };
      const subState = segmentAttrs.get('subState');
      if (subState !== undefined) {
        // Read external workflow metadata without treating it as local approval.
        // Split once: the authority's sub-value can itself contain colons.
        const decoded = xmlUnescape(subState);
        const separator = decoded.indexOf(':');
        const prefix = decoded.slice(0, separator);
        if (state === undefined || separator <= 0 || prefix === 'xlf' ||
            !XML_NAME_TOKEN.test(prefix) || !decoded.slice(separator + 1).trim()) return { rows: [], rejected: 1, skipped: 0 };
      }
      const resolved = resolveXliff20Codes(segment[2] ?? '', original.codes ?? legacy.codes, legacy.codes !== undefined);
      if (resolved === null) return { rows: [], rejected: 1, skipped: 0 };
      const segmentBody = resolved;
      if (!hasDirectXmlRecords(segmentBody, 'source', 'target')) return { rows: [], rejected: 1, skipped: 0 };
      const source = readXmlTextElement(segmentBody, 'source', XLIFF_20_TEXT_ATTRIBUTES, true, isXliff20InlineToken);
      const target = readXmlTextElement(segmentBody, 'target', XLIFF_20_TARGET_ATTRIBUTES, true, isXliff20InlineToken);
      if (source == null || target === null || !xliff20Balanced(source.value, segmentId)) return { rows: [], rejected: 1, skipped: 0 };
      // Whitespace is allowed around source and optional target, no other content.
      if (!between.test(segmentBody.slice(0, source.span[0])) ||
          !between.test(segmentBody.slice(source.span[1], target?.span[0])) ||
          (target && (!between.test(segmentBody.slice(target.span[1])) || !xliff20Balanced(target.value, segmentId)))) {
        return { rows: [], rejected: 1, skipped: 0 };
      }
      if (!hasValidXmlWhitespaceMode(source.attributes) || !hasValidXmlWhitespaceMode(target?.attributes)) return whitespaceModeRejected();
      const sourceLang = source.attributes.get('xml:lang');
      if (sourceLang !== undefined && xmlUnescape(sourceLang).toLowerCase() !== srcLang) return { rows: [], rejected: 1, skipped: 0 };
      // One segment and no ignorable content means the target's only position
      // is 1. Accept the XML Schema integer spelling without changing text.
      const order = target?.attributes.get('order');
      if (order !== undefined && !/^[ \t\r\n]*\+?0*1[ \t\r\n]*$/.test(xmlUnescape(order))) return { rows: [], rejected: 1, skipped: 0 };
      const targetLang = target?.attributes.get('xml:lang');
      // Keep accepting older files without trgLang if they do not make a
      // conflicting explicit per-target language declaration.
      if (targetLang !== undefined && xmlUnescape(targetLang).toLowerCase() !== (declared ?? expected)) {
        return { rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'target' };
      }
      // Keep counting protected units separately even when no target was supplied.
      if (translate === 'no') nonTranslatableSkipped++;
      else if (target === undefined) skipped++;
      else rows.push([key, decodeXmlElementText(target.value)]);
    }
  }
  if (seenFiles.size === 0 || !fileBoundaries.allConsumed() || !between.test(text.slice(end))) return { rows: [], rejected: 1, skipped: 0 };
  return { rows, rejected: 0, skipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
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
    let unit20 = 2;
    while (path[unit20] === 'group') unit20++;
    if (hasFile) {
      const note20 = path[unit20] === 'unit' ? unit20 + 1 : unit20;
      if (path.length === note20 + 2 && path[note20] === 'notes' && path[note20 + 1] === 'note') return true;
    }
    if (hasFile && path[unit20] === 'unit' && path.length === unit20 + 3) {
      return (path[unit20 + 1] === 'segment' && (path[unit20 + 2] === 'source' || path[unit20 + 2] === 'target')) ||
        (path[unit20 + 1] === 'originalData' && path[unit20 + 2] === 'data');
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
      else rows.push([key, decodeXmlElementText(escapeReplacementTextReferences(target.value))]);
    }
  }
  return { rows, rejected, skipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
}
