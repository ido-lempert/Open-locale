import { readXmlDocumentEnvelope } from './xml-document-envelope';
import { readXmlAttributes } from './xml-attributes';
import { decodeXmlElementText, escapeXmlText, hasUnresolvableEntity } from './xml-entities';

// Qt Linguist .ts interchange. Subset: a <TS> document whose <message>
// elements carry <source> and <translation> text. The key is the source text,
// which is what export writes, so a round trip is exact and no context name is
// invented on import. Rejected, never silently dropped: numerus plural forms
// (<numerusform>), messages with no <source>, duplicate sources, messages marked
// obsolete or vanished, unknown child elements, DTDs and unresolvable entities.
// <context><name> is metadata: it is ignored on import and written as the fixed
// name "Open-locale" on export, because keys, not contexts, are identity here.

const TS_ATTRIBUTES = new Set(['version', 'language', 'sourcelanguage']);
const MESSAGE_ATTRIBUTES = new Set(['id', 'numerus', 'obsolete', 'vanished']);
const TRANSLATION_ATTRIBUTES = new Set(['type']);

const MESSAGE_RE = /<message(?=[ \t\r\n/>])([^<>]*)>([\s\S]*?)<\/message[ \t\r\n]*>/g;
const NUMERUSFORM_RE = /<numerusform>([\s\S]*?)<\/numerusform[ \t\r\n]*>/g;
const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];

export function pluralCategories(locale: string): string[] | null {
  try {
    const rules = new Intl.PluralRules(locale.replace('_', '-'));
    const reachable = new Set<string>();
    for (let n = 0; n <= 200; n++) reachable.add(rules.select(n));
    if (!reachable.size) return null;
    return CLDR_ORDER.filter((c) => reachable.has(c));
  } catch {
    return null;
  }
}

export function toQtTs(rows: [string, string][], locale: string, plurals: [string, Record<string, string>][] = []): string {
  const language = escapeXmlText(locale);
  const pluralBody = plurals.map(([key, forms]) => {
    const categories = pluralCategories(locale) || Object.keys(forms);
    return '    <message numerus="yes">\n' +
      `        <source>${escapeXmlText(key)}</source>\n` +
      '        <translation>\n' +
      categories.map((c) => `            <numerusform>${escapeXmlText(forms[c] ?? '')}</numerusform>`).join('\n') + '\n' +
      '        </translation>\n' +
      '    </message>\n';
  }).join('');
  const body = rows
    .map(([key, value]) =>
      '    <message>\n' +
      `        <source>${escapeXmlText(key)}</source>\n` +
      `        <translation>${escapeXmlText(value)}</translation>\n` +
      '    </message>\n')
    .join('') + pluralBody;
  return '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<!DOCTYPE TS>\n' +
    `<TS version="2.1" language="${language}">\n` +
    '<context>\n' +
    '    <name>Open-locale</name>\n' +
    body +
    '</context>\n' +
    '</TS>\n';
}

export function parseQtTs(text: string): { rows: [string, string][]; plurals: [string, Record<string, string>][]; rejected: number } {
  const rows: [string, string][] = [];
  const plurals: [string, Record<string, string>][] = [];
  let rejected = 0;
  const input = text.replace(/^\uFEFF/, '');
  if (/<!ENTITY/i.test(input)) return { rows, plurals, rejected: 1 };
  if (/<!--/.test(input) && !/<!--[\s\S]*?-->/.test(input)) return { rows, plurals, rejected: 1 };
  const stripped = input.replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>\[\]]*>/i, '');
  const document = readXmlDocumentEnvelope(stripped, 'TS');
  if (!document) return { rows, plurals, rejected: 1 };
  const language = document.attributes.get('language') || '';
  for (const name of document.attributes.keys()) {
    if (!TS_ATTRIBUTES.has(name)) return { rows, plurals, rejected: 1 };
  }
  if (/<context(?=[ \t\r\n/>])/.test(document.body) === false && document.body.trim() !== '') {
    return { rows, plurals, rejected: 1 };
  }
  // Contexts are metadata only; their names must still be well formed.
  for (const context of document.body.matchAll(/<context(?=[ \t\r\n/>])([^<>]*)>([\s\S]*?)<\/context[ \t\r\n]*>/g)) {
    const attributes = readXmlAttributes(context[1]);
    if (!attributes || attributes.size !== 0) return { rows, plurals, rejected: 1 };
    const inner = context[2];
    const name = /<name>([\s\S]*?)<\/name[ \t\r\n]*>/.exec(inner);
    if (name && hasUnresolvableEntity(name[1])) return { rows, plurals, rejected: 1 };
    const rest = inner.replace(/<name>[\s\S]*?<\/name[ \t\r\n]*>/, '');
    if (rest.replace(new RegExp(MESSAGE_RE.source, 'g'), '').trim() !== '') return { rows, plurals, rejected: 1 };
    for (const message of inner.matchAll(MESSAGE_RE)) {
      const attributes = readXmlAttributes(message[1], MESSAGE_ATTRIBUTES);
      if (!attributes) return { rows, plurals, rejected: 1 };
      if (attributes.has('obsolete') || attributes.has('vanished')) { rejected++; continue; }
      const body = message[2];
      const source = /<source>([\s\S]*?)<\/source[ \t\r\n]*>/.exec(body);
      const translation = /<translation([^<>]*)>([\s\S]*?)<\/translation[ \t\r\n]*>/.exec(body);
      if (!source || hasUnresolvableEntity(source[1])) { rejected++; continue; }
      const key = decodeXmlElementText(source[1]);
      if (!key) { rejected++; continue; }
      if (attributes.has('numerus')) {
        const categories = pluralCategories(language);
        const forms = [...body.matchAll(new RegExp(NUMERUSFORM_RE.source, 'g'))].map((m) => decodeXmlElementText(m[1]));
        if (!categories || !forms.length || forms.length !== categories.length ||
            forms.some((form) => !form) || plurals.some(([existing]) => existing === key)) { rejected++; continue; }
        const record: Record<string, string> = {};
        categories.forEach((category, index) => { record[category] = forms[index]; });
        plurals.push([key, record]);
        continue;
      }
      if (!translation) { rejected++; continue; }
      const translationAttributes = readXmlAttributes(translation[1], TRANSLATION_ATTRIBUTES);
      if (!translationAttributes) { rejected++; continue; }
      if (hasUnresolvableEntity(translation[2])) { rejected++; continue; }
      const value = decodeXmlElementText(translation[2]);
      // <translation type="unfinished"/> or an empty body is an untranslated
      // message: it is skipped, not imported as an empty translation.
      if (!value) continue;
      // lupdate writes <location>, <comment>, <extracomment>, <translatorcomment>
      // and <oldsource> next to the pair. They are metadata: dropped here, and
      // the only thing a message may carry besides its source and translation.
      const metadata = body
        .replace(/<source>[\s\S]*?<\/source[ \t\r\n]*>/, '')
        .replace(/<translation([^<>]*)>[\s\S]*?<\/translation[ \t\r\n]*>/, '')
        .replace(/<(location|comment|extracomment|translatorcomment|oldsource)([ \t\r\n][^<>]*)?(\/>|>[\s\S]*?<\/\1[ \t\r\n]*>)/g, '');
      if (metadata.replace(/\s+/g, '') !== '') { rejected++; continue; }
      if (rows.some(([existing]) => existing === key)) { rejected++; continue; }
      rows.push([key, value]);
    }
  }
  return { rows, plurals, rejected };
}
