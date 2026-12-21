// Machine-translation provider drivers.
//
// The registry is the extension point: a driver translates a batch of source
// strings into a target locale. Only offline drivers are registered: pseudo
// and glossary. The unregistered DeepL adapter contract has no runtime client
// or credentials and cannot be selected by a project.

import { HTML_COMMENT_SOURCE, HTML_TAG_TAIL_SOURCE, hasBalancedInlineTags } from '../markup-tokens.cjs';
import { PRINTF_TOKEN_SOURCE, unnumberedPrintfArguments } from '../printf-tokens.cjs';

export interface MtDriver {
  type: string;
  translate(texts: string[], sourceLocale: string, targetLocale: string, config: Record<string, unknown>): Promise<string[]>;
  // Optional confidence 0-100 for one translated pair. The pseudo driver's
  // score checks structural token preservation only - it is a deterministic
  // plumbing fixture and says nothing about linguistic quality. Real engines
  // would return their own confidence here. null = not scored.
  score?(source: string, translated: string): number | null;
}

// Tokens that must survive translation untouched: ICU/printf placeholders,
// markup tags with complete attributes, and comments.
const MARKUP = String.raw`<\/?[A-Za-z][A-Za-z0-9_.:-]*(?=[ \t\r\n/>])${HTML_TAG_TAIL_SOURCE}>`;
const PRESERVE = new RegExp(String.raw`(\{[^}]*\}|${PRINTF_TOKEN_SOURCE}|${HTML_COMMENT_SOURCE}|${MARKUP})`, 'g');

const ACCENT: Record<string, string> = {
  a: 'à', b: 'ƀ', c: 'ç', d: 'ð', e: 'è', f: 'ƒ', g: 'ğ', h: 'ħ', i: 'ì',
  j: 'ĵ', k: 'ķ', l: 'ľ', m: 'ɱ', n: 'ñ', o: 'ò', p: 'þ', q: 'ʠ', r: 'ŕ',
  s: 'š', t: 'ţ', u: 'ù', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'À', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'È', F: 'Ƒ', G: 'Ğ', H: 'Ħ', I: 'Ì',
  J: 'Ĵ', K: 'Ķ', L: 'Ľ', M: 'Ṁ', N: 'Ñ', O: 'Ò', P: 'Þ', Q: 'Ǫ', R: 'Ŕ',
  S: 'Š', T: 'Ţ', U: 'Ù', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
};

// Pseudo-localization: deterministic, offline, and useful in its own right
// for spotting hard-coded strings and layout breakage. It wraps the text in
// brackets, accents ASCII letters, and pads to ~140% length; placeholders and
// tags pass through untouched.
function pseudoOne(text: string, targetLocale: string): string {
  const parts = text.split(PRESERVE);
  const out = parts.map((part, i) => {
    if (i % 2 === 1) return part; // preserved token
    return part.replace(/[A-Za-z]/g, (ch) => ACCENT[ch] ?? ch);
  }).join('');
  const pad = '~'.repeat(Math.max(1, Math.round(out.length * 0.2)));
  return `[${out} ${pad}·${targetLocale}]`;
}

// Structural preservation score: protected placeholders and tags must appear in
// the output exactly as often as in the source. 100 minus 20 per mismatching
// token, floored at 0. A reordered unnumbered argument sequence costs one
// additional step, as do crossed inline tags with an unchanged tag set.
// Literal percent pairs and comments are preserved but not scored.
function preservedTokens(text: string): string[] {
  return (text.match(PRESERVE) ?? []).filter(token => token !== '%%' && !token.startsWith('<!--'));
}
function pseudoScore(source: string, translated: string): number {
  const want = preservedTokens(source);
  const got = preservedTokens(translated);
  // Only apply an order penalty if the same unnumbered arguments are
  // present on both sides. A missing or changed argument is counted below.
  const originalOrder = unnumberedPrintfArguments(want);
  const resultOrder = unnumberedPrintfArguments(got);
  const reordered = originalOrder.length === resultOrder.length &&
    originalOrder.some((token, i) => token !== resultOrder[i]) &&
    JSON.stringify(originalOrder.sort()) === JSON.stringify(resultOrder.sort());
  const originalMarkup = want.filter(token => token.startsWith('<'));
  const translatedMarkup = got.filter(token => token.startsWith('<'));
  // Keep the tag-count penalty for missing or changed tags. Only add a
  // nesting penalty when the same raw tags are present on both sides.
  const crossed = originalMarkup.length === translatedMarkup.length &&
    hasBalancedInlineTags(originalMarkup) && !hasBalancedInlineTags(translatedMarkup) &&
    JSON.stringify(originalMarkup.sort()) === JSON.stringify(translatedMarkup.sort());
  const missing = want.filter((t) => {
    const i = got.indexOf(t);
    if (i === -1) return true;
    got.splice(i, 1);
    return false;
  });
  return Math.max(0, 100 - 20 * (missing.length + got.length + Number(reordered) + Number(crossed)));
}

const pseudoDriver: MtDriver = {
  type: 'pseudo',
  async translate(texts, _sourceLocale, targetLocale) {
    return texts.map((t) => pseudoOne(t, targetLocale));
  },
  score(source, translated) {
    return pseudoScore(source, translated);
  },
};

// Offline glossary / translation-memory driver. Config shape:
//   { glossary: { "<target locale>": { "<source text>": "<translation>" } } }
// Lookup is exact after canonical normalization, trim and lowercasing.
// Keep compatibility characters distinct and do not normalize target text.
// An unchanged result is not scored. No network, no keys.
const glossaryKey = (text: string): string => text.trim().normalize('NFC').toLowerCase().normalize('NFC');

function glossaryMap(config: Record<string, unknown>): Record<string, unknown> | null {
  const all = config?.glossary;
  return all && typeof all === 'object' && !Array.isArray(all) ? all as Record<string, unknown> : null;
}

function glossaryEntries(entries: unknown): Map<string, string> | null {
  const out = new Map<string, string>();
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return out;
  for (const [source, target] of Object.entries(entries)) {
    if (typeof target !== 'string') continue;
    const key = glossaryKey(source);
    if (out.has(key) && out.get(key) !== target) return null;
    out.set(key, target);
  }
  return out;
}

export function hasConflictingGlossarySources(config: Record<string, unknown>, locale?: string): boolean {
  const all = glossaryMap(config);
  if (!all) return false;
  const locales = locale === undefined ? Object.keys(all) : [locale];
  return locales.some(code => Object.prototype.hasOwnProperty.call(all, code) && glossaryEntries(all[code]) === null);
}

export function hasBlankGlossaryTargets(config: Record<string, unknown>, locale?: string): boolean {
  const all = glossaryMap(config);
  if (!all) return false;
  const locales = locale === undefined ? Object.keys(all) : [locale];
  return locales.some(code => {
    if (!Object.prototype.hasOwnProperty.call(all, code)) return false;
    const entries = all[code];
    return !!entries && typeof entries === 'object' && !Array.isArray(entries) &&
      Object.values(entries).some(target => typeof target === 'string' && target.trim() === '');
  });
}

function glossaryForLocale(config: Record<string, unknown>, locale: string) {
  const all = glossaryMap(config);
  return all && Object.prototype.hasOwnProperty.call(all, locale) ? glossaryEntries(all[locale]) : null;
}

export function hasGlossaryMatches(sourceTexts: string[], locale: string, config: Record<string, unknown>): boolean[] {
  const entries = glossaryForLocale(config, locale);
  return sourceTexts.map(text => entries?.has(glossaryKey(text)) === true);
}

const glossaryDriver: MtDriver = {
  type: 'glossary',
  async translate(texts, _sourceLocale, targetLocale, config) {
    const g = glossaryForLocale(config, targetLocale);
    return texts.map(t => g?.get(glossaryKey(t)) ?? t);
  },
  score(source, translated) {
    // An unchanged result can be a pass-through or an identical glossary
    // value. Neither is scored. Copying placeholders is not translation.
    if (source === translated) return null;
    return pseudoScore(source, translated);
  },
};

const DRIVERS: Record<string, MtDriver> = {
  [pseudoDriver.type]: pseudoDriver,
  [glossaryDriver.type]: glossaryDriver,
};

export function driverFor(type: string): MtDriver | null {
  return DRIVERS[type] ?? null;
}

export function supportedTypes(): string[] {
  return Object.keys(DRIVERS);
}
