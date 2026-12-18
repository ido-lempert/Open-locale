// XLIFF 1.2 interchange. Subset: one <file>, flat <trans-unit> entries with
// <source> and <target>; the trans-unit id is the key. No <group> nesting,
// no inline markup (<g>, <x/>, <mrk>, <bpt>/<ept>), no <alt-trans> or
// <seg-source>: those constructs are rejected, never silently dropped.
// Units without a <target> are untranslated and skipped (not rejected):
// importing a source-only file must not wipe stored values.

import { decodeXmlElementText, decodeXmlEntities, escapeXmlText, escapeXmlAttribute } from './xml-entities';
import { readXmlAttributes } from './xml-attributes';
import { readXmlTextElement } from './xml-text-element';
import { readXmlDocumentEnvelope } from './xml-document-envelope';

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

export function parseXliff(text: string, expectedTargetLanguage?: string): {
  rows: [string, string][]; rejected: number; skipped: number; targetLanguageMismatch?: 'file' | 'target';
} {
  const rows: [string, string][] = [];
  let rejected = 0;
  let skipped = 0;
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
  // The route has only one target locale and the flat store has no file
  // identity. Do not silently merge units across distinct file sections.
  const files = text.matchAll(/<file(?=[ \t\r\n/>]|$)/g);
  const file = files.next().value;
  if (file) {
    if (!files.next().done) return { rows, rejected: 1, skipped: 0 };
    const opening = /<file([^<>]*)>/y;
    opening.lastIndex = file.index;
    const tail = opening.exec(text)?.[1];
    const attrs = tail === undefined ? null : readXmlAttributes(tail.endsWith('/') ? tail.slice(0, -1) : tail);
    if (!attrs) return { rows, rejected: 1, skipped: 0 };
    const targetLanguage = attrs.get('target-language');
    if (targetLanguage !== undefined && expectedTargetLanguage !== undefined &&
        xmlUnescape(targetLanguage).toLowerCase() !== expectedTargetLanguage.toLowerCase()) {
      return { rows, rejected: 1, skipped: 0, targetLanguageMismatch: 'file' };
    }
  }
  if (/<group[\s>]/.test(text)) {
    // Nested group structure anywhere in the file is unsupported.
    return { rows, rejected: 1, skipped: 0 };
  }
  // Catch incomplete, nested or stray unit boundaries even when the outer
  // XML root is closed. The extraction regex alone can skip a broken unit.
  let unaccountedStarts = 0;
  let unaccountedEnds = 0;
  for (const boundary of text.matchAll(/<(\/?)trans-unit(?=[ \t\r\n/>]|$)/g)) {
    if (boundary[1]) unaccountedEnds++;
    else unaccountedStarts++;
  }
  const seen = new Set<string>();
  for (const m of text.matchAll(UNIT_RE)) {
    unaccountedStarts--;
    if (m[2] !== undefined) unaccountedEnds--;
    const body = m[2] ?? '';
    const id = readXmlAttributes(m[1])?.get('id');
    if (!id) { rejected++; continue; }
    const key = xmlUnescape(id);
    if (seen.has(key)) { rejected++; continue; }
    seen.add(key);
    if (UNSUPPORTED_UNIT_RE.test(body)) { rejected++; continue; }
    // Both <source/> and <source></source> are present, empty XML elements.
    if (readXmlTextElement(body, 'source', SOURCE_ATTRIBUTES, true) == null) { rejected++; continue; }
    const target = readXmlTextElement(body, 'target', TARGET_ATTRIBUTES, true);
    if (target === undefined) { skipped++; continue; } // untranslated unit
    if (target === null) { rejected++; continue; }
    // Empty xml:lang makes no language assertion. Nonempty values must
    // agree with the import locale, even if a file declaration also agrees.
    const targetLang = target.attributes.get('xml:lang');
    if (targetLang && expectedTargetLanguage !== undefined &&
        xmlUnescape(targetLang).toLowerCase() !== expectedTargetLanguage.toLowerCase()) {
      return { rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'target' };
    }
    rows.push([key, decodeXmlElementText(target.value)]);
  }
  if (unaccountedStarts !== 0 || unaccountedEnds !== 0) return { rows: [], rejected: 1, skipped: 0 };
  return { rows, rejected, skipped };
}
