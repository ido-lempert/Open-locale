export interface GlossaryLike {
  term: string;
  notes: string;
  doNotTranslate: boolean;
  translations: Record<string, string>;
}

export interface GlossaryHint {
  term: string;
  locale: string;
  value: string;
  notes: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Letters, digits, combining marks and join controls can occur within a
// word. Check canonical equivalence without folding compatibility forms
// or altering the original term shown in the hint.
const WORD_CHARACTERS = String.raw`\p{L}\p{N}\p{M}_\u200c\u200d`;

function matchesNormalizedText(term: string, normalizedText: string): boolean {
  if (!term || !normalizedText) return false;
  const literal = escapeRe(term.normalize('NFC'));
  return new RegExp(`(^|[^${WORD_CHARACTERS}])${literal}([^${WORD_CHARACTERS}]|$)`, 'iu').test(normalizedText);
}

export function termInText(term: string, text: string): boolean {
  return matchesNormalizedText(term, text.normalize('NFC'));
}

export function hintsForTarget(
  sourceText: string,
  targetLocale: string,
  terms: GlossaryLike[],
): GlossaryHint[] {
  if (!sourceText) return [];
  const out: GlossaryHint[] = [];
  const normalizedSource = sourceText.normalize('NFC');
  for (const g of terms) {
    if (!matchesNormalizedText(g.term, normalizedSource)) continue;
    out.push({
      term: g.term,
      locale: targetLocale,
      value: g.doNotTranslate ? 'keep as-is' : (g.translations[targetLocale] ?? '(no translation)'),
      notes: g.notes,
    });
  }
  return out;
}
