// XLIFF 1.2 interchange. Subset: same-locale <file> sections and flat <trans-unit> entries with
// <source> and <target>; the trans-unit id is the key. No <group> nesting,
// no inline markup (<g>, <x/>, <mrk>, <bpt>/<ept>), no <alt-trans> or
// <seg-source>: those constructs are rejected, never silently dropped. CDATA
// in direct source and target elements is plain text, not inline markup.
// Units without a <target> are untranslated and skipped (not rejected):
// importing a source-only file must not wipe stored values.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute } from './xml-entities';
import { escapeXmlCdata } from './xml-cdata';
import { readXmlAttributes } from './xml-attributes';
import { readXmlTextElement } from './xml-text-element';
import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { hasDirectXmlRecords, trackXmlRecordBoundaries } from './xml-record-boundaries';

const xmlUnescape = decodeXmlEntities;

export function toXliff(rows: Array<[key: string, source: string, target: string]>, sourceLanguage: string, targetLanguage: string): string {
  const units = rows
    .map(
      ([k, source, target]) =>
        `      <trans-unit id="${escapeXmlAttribute(k)}">\n` +
        `        <source>${escapeXmlText(source)}</source>\n` +
        `        <target>${escapeXmlText(target)}</target>\n` +
        `      </trans-unit>`,
    )
    .join('\n');
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">\n` +
    `  <file source-language="${escapeXmlAttribute(sourceLanguage)}" target-language="${escapeXmlAttribute(targetLanguage)}" datatype="plaintext" original="open-locale">\n` +
    `    <body>\n${units}\n    </body>\n  </file>\n</xliff>\n`
  );
}

const XLIFF_12_NAMESPACE = 'urn:oasis:names:tc:xliff:document:1.2';
const UNIT_RE = /<trans-unit(?=[ \t\r\n/>])([^<>]*?)(?:\/>|>([\s\S]*?)<\/trans-unit[ \t\r\n]*>)/g;
const SOURCE_ATTRIBUTES = new Set(['xml:lang', 'xml:space']);
const TARGET_ATTRIBUTES = new Set([...SOURCE_ATTRIBUTES, 'state', 'state-qualifier']);

// Unsupported constructs that must never be dropped silently.
const UNSUPPORTED_UNIT_RE = /<(group|alt-trans|seg-source|bin-source|bin-target|mrk|g|x|bpt|ept|ph|it|sub|prop|note|context-group|count-group)\b/;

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
      !trackXmlRecordBoundaries(text.slice(match.lastIndex), 'trans-unit').allConsumed()) return null;
  const attrs = readXmlAttributes(wrapper[1]);
  return attrs ? { text: wrapper[2] ?? '', attrs } : null;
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

export function parseXliff(text: string, expectedTargetLanguage?: string): {
  rows: [string, string][]; rejected: number; skipped: number; nonTranslatableSkipped?: number; targetLanguageMismatch?: 'file' | 'target';
} {
  const rows: [string, string][] = [];
  let rejected = 0;
  let skipped = 0;
  let nonTranslatableSkipped = 0;
  const withEscapedCdata = escapeXmlCdata(text, path => {
    let unit = 1;
    if (path[unit] === 'file') unit++;
    if (path[unit] === 'body') unit++;
    return path[0] === 'xliff' && path.length === unit + 2 && path[unit] === 'trans-unit' &&
      (path[unit + 1] === 'source' || path[unit + 1] === 'target');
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
  // Keep unversioned legacy inputs, but never report success for a declared
  // dialect whose units cannot be interpreted (e.g. XLIFF 2.x).
  if ((version !== undefined && xmlUnescape(version) !== '1.2') ||
      (namespace && xmlUnescape(namespace) !== XLIFF_12_NAMESPACE)) {
    return { rows, rejected: 1, skipped: 0 };
  }
  if (/<group[\s>]/.test(text)) {
    // Nested group structure anywhere in the file is unsupported.
    return { rows, rejected: 1, skipped: 0 };
  }
  const files = readFileSections(text);
  if (!files) return { rows, rejected: 1, skipped: 0 };
  let targetLocale = expectedTargetLanguage?.toLowerCase();
  for (const file of files) {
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
    if (!unitBody || !hasDirectXmlRecords(unitBody.text, 'trans-unit')) return { rows: [], rejected: 1, skipped: 0 };
    text = unitBody.text;
    const boundaries = trackXmlRecordBoundaries(text, 'trans-unit');
    for (const m of text.matchAll(UNIT_RE)) {
      boundaries.consume(m[2] !== undefined);
      const body = m[2] ?? '';
      const attrs = readXmlAttributes(m[1]);
      const id = attrs?.get('id');
      if (!id) { rejected++; continue; }
      const translate = xmlUnescape(attrs?.get('translate') ?? 'yes');
      if (translate !== 'yes' && translate !== 'no') { rejected++; continue; }
      const key = xmlUnescape(id);
      if (seen.has(key)) { rejected++; continue; }
      seen.add(key);
      if (UNSUPPORTED_UNIT_RE.test(body)) { rejected++; continue; }
      // Both <source/> and <source></source> are present, empty XML elements.
      if (readXmlTextElement(body, 'source', SOURCE_ATTRIBUTES, true) == null) { rejected++; continue; }
      const target = readXmlTextElement(body, 'target', TARGET_ATTRIBUTES, true);
      if (target === undefined) {
        if (translate === 'no') nonTranslatableSkipped++;
        else skipped++;
        continue;
      }
      if (target === null) { rejected++; continue; }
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
    if (!boundaries.allConsumed()) return { rows: [], rejected: 1, skipped: 0 };
  }
  return { rows, rejected, skipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
}
