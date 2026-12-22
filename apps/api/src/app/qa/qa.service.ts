import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BranchesService } from '../branches/branches.service';
import { ProjectsService } from '../projects/projects.service';
import { HTML_CHARACTER_REFERENCE_SOURCE, HTML_COMMENT_SOURCE, HTML_TAG_TAIL_SOURCE, hasBalancedInlineTags, isPairedInlineTag } from '../markup-tokens.cjs';
import { PRINTF_TOKEN_SOURCE, unnumberedPrintfArguments } from '../printf-tokens.cjs';

export interface QaIssue {
  keyId: string;
  key: string;
  locale: string;
  type: 'untranslated' | 'placeholder_mismatch' | 'max_length' | 'whitespace' | 'number_mismatch' | 'html_mismatch';
  detail: string;
  pluralCategory?: string;
}

// Placeholder families: ICU/simple {var} tokens and the shared printf subset.
const PRINTF_TOKEN = new RegExp(PRINTF_TOKEN_SOURCE, 'g');
const SIMPLE_BRACE_TOKEN = /\{[^{}]+\}/g;
export function placeholderInfo(text: string) {
  const braces = text.match(SIMPLE_BRACE_TOKEN) ?? [];
  // Consume literal percent pairs before looking for argument tokens.
  const printf = (text.match(PRINTF_TOKEN) ?? []).filter(token => token !== '%%');
  // Without a name or argument number, the formatter consumes values in
  // this order. Numbered, named and brace arguments stay order-independent.
  const unnumbered = unnumberedPrintfArguments(printf);
  return { all: [...braces, ...printf].sort(), unnumbered };
}

function sameTokens(a: string[], b: string[]) {
  return a.length === b.length && a.every((token, i) => token === b[i]);
}

// Check nesting only for common inline tags with explicit closing tags. This
// is a translation quality check, not a parser for all HTML or optional ends.
const HTML_TOKEN = new RegExp(String.raw`${HTML_COMMENT_SOURCE}|<(\/?)([a-z][a-z0-9]*)(?=[ \t\r\n/>])(${HTML_TAG_TAIL_SOURCE})>`, 'gi');

function htmlTagInfo(text: string) {
  const tags: string[] = [];
  const markup: string[] = [];
  for (const [token, close, rawName] of text.matchAll(HTML_TOKEN)) {
    if (!rawName) continue; // Comment.
    tags.push(close + rawName.toLowerCase());
    markup.push(token);
  }
  return { tags: tags.sort(), balanced: hasBalancedInlineTags(markup) };
}

export function htmlTags(text: string): string[] {
  return htmlTagInfo(text).tags;
}

const HTML_CHARACTER_REFERENCE = new RegExp(HTML_CHARACTER_REFERENCE_SOURCE, 'g');
const NAMED_NUMBER_MARKS = new Map([['&minus;', '\u2212'], ['&plus;', '+'], ['&period;', '.'],
  ['&lrm;', '\u200e'], ['&rlm;', '\u200f'], ['&percnt;', '%'], ['&nbsp;', '\u00a0']]);

function referenceForNumberComparison(reference: string): string {
  if (reference[1] !== '#') return NAMED_NUMBER_MARKS.get(reference) ?? '\n';
  const hex = reference[2]?.toLowerCase() === 'x';
  const value = parseInt(reference.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
  return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
    ? String.fromCodePoint(value) : '\n';
}

const DECIMAL_DIGIT = /^\p{Nd}$/u;
const NON_ASCII_DECIMAL = /(?![\x00-\x7f])\p{Nd}/gu;
const decimalDigitCache = new Map<string, string>();

function decimalValueForComparison(digit: string): string {
  const cached = decimalDigitCache.get(digit);
  if (cached !== undefined) return cached;
  const point = digit.codePointAt(0)!;
  let start = point;
  // Unicode decimal digits are encoded in ordered sets of ten starting at
  // zero. Neighboring sets can be contiguous (e.g. the mathematical styles).
  while (start > 0 && DECIMAL_DIGIT.test(String.fromCodePoint(start - 1))) start--;
  const value = String((point - start) % 10);
  decimalDigitCache.set(digit, value);
  return value;
}

// A minus attached to a preceding word or number is punctuation, not a sign.
const LEADING_MINUS = String.raw`(?:(?<![\p{L}\p{M}\p{N}\u2212+-])[-\u2212])?`;
// A percent sign allows horizontal spacing, not a line or markup boundary.
const PERCENT_SPACE = String.raw`[ \t\u00a0\u202f]*`;
const DECIMAL_NUMBER = String.raw`\d+(?:\.\d+)?`;
// Treat an exponent as part of a standalone number, not part of a word,
// version component, or identifier such as SKU-1e3.
const SCIENTIFIC_NUMBER = String.raw`(?<![\p{L}\p{M}\p{N}_+\u2212-])(?<!\d[.,])[-+\u2212]?${DECIMAL_NUMBER}[eE][-+\u2212]?\d+(?![\p{L}\p{M}\p{N}_]|[.,]\d)`;
const SUFFIX_NUMBER = String.raw`(?:${SCIENTIFIC_NUMBER}|${LEADING_MINUS}${DECIMAL_NUMBER})(?:${PERCENT_SPACE}%)?`;
const STANDARD_NUMBER = new RegExp(SUFFIX_NUMBER, 'gu');
// Only a Turkish prefix percentage interprets a comma as a decimal mark.
const TURKISH_NUMBER = new RegExp(String.raw`${LEADING_MINUS}%${PERCENT_SPACE}\d+(?:[.,]\d+)?|${SUFFIX_NUMBER}`, 'gu');

// Compare literal number tokens, not digits used by tags and placeholders.
// Inline formatting can split the same visible number across text fragments;
// other element boundaries separate numbers rather than joining them.
export function numberTokens(text: string, locale = ''): string[] {
  const literal = text.replace(HTML_TOKEN, (_token, _close, name?: string) =>
    !name || isPairedInlineTag(name.toLowerCase()) ? '' : '\n')
    .replace(SIMPLE_BRACE_TOKEN, '\n')
    .replace(PRINTF_TOKEN, token => token === '%%' ? '%' : '\n')
    // Decode once, after recognizing markup and placeholders. Decoded text
    // is scanned for numbers only, never treated as markup or formatting.
    .replace(HTML_CHARACTER_REFERENCE, referenceForNumberComparison)
    // Normalize script-specific decimal digits, not circled digits, fractions,
    // Roman numerals or other symbols with numeric values.
    .replace(NON_ASCII_DECIMAL, decimalValueForComparison)
    // Retain the supported Arabic decimal mark and fullwidth punctuation.
    .replace(/\u066b/g, '.')
    .replace(/[\u066a\uff05]/g, '%')
    .replace(/[\uff0b\uff0d\uff0e]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    // Direction marks next to a sign are presentation only. Preserve them
    // elsewhere so they cannot silently concatenate unrelated digit strings.
    .replace(/[\u061c\u200e\u200f]*([-+\u2212])[\u061c\u200e\u200f]*(?=[0-9])|[\u061c\u200e\u200f]+/g,
      (marks, sign?: string) => sign ?? marks)
    // Only the dedicated Arabic grouping mark is unambiguous here. Match the
    // entire candidate so malformed grouping never loses a valid-looking suffix.
    .replace(/[0-9\u066c]+(?:\.[0-9\u066c]+)*/g, candidate =>
      /^[0-9]{1,3}(?:\u066c[0-9]{3})+(?:\.[0-9]+)?$/.test(candidate)
        ? candidate.replace(/\u066c/g, '') : candidate);
  // French uses a decimal comma and nonbreaking spaces for grouping.
  // Normalize only a whole, well-formed candidate; keep spaced lists and
  // malformed groups as separate numbers for the existing tokenizer.
  const localized = /^fr(?:-|$)/i.test(locale)
    ? literal.replace(/\d+(?:[.,\u00a0\u202f]+\d+)*/g, candidate =>
        /^(?:\d{1,3}(?:[\u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?$/.test(candidate)
          ? candidate.replace(/[\u00a0\u202f]/g, '').replace(',', '.') : candidate)
    : literal;
  const tokens = localized.match(/^tr(?:-|$)/i.test(locale) ? TURKISH_NUMBER : STANDARD_NUMBER) ?? [];
  return tokens.map(token => {
    const normalized = token.replace(/^[+\u2212]/, sign => sign === '+' ? '' : '-')
      .replace(/[eE]([+\u2212]?)/, (_exponent, sign) => sign === '\u2212' ? 'e-' : 'e');
    return /^-?%/.test(normalized)
      ? normalized.replace(/^(-?)%[ \t\u00a0\u202f]*/, '$1').replace(',', '.') + '%'
      : normalized.replace(/[ \t\u00a0\u202f]+%$/, '%');
  }).sort();
}

function targetPluralCategories(locale: string): ReadonlySet<string> | null {
  try {
    // Do not use Intl's fallback locale to suppress findings for an unknown code.
    if (!Intl.PluralRules.supportedLocalesOf(locale).length) return null;
    return new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
  } catch { return null; }
}

@Injectable()
export class QaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly branches: BranchesService,
  ) {}

  async run(userId: string, projectId: string, locale?: unknown, branch?: unknown): Promise<{ issues: QaIssue[] }> {
    const project = await this.projects.getFor(userId, projectId);
    if (locale !== undefined && typeof locale !== 'string') {
      throw new BadRequestException('locale must be a single string');
    }
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const base = project.baseLocale;
    const targets = project.locales
      .map((l) => l.code)
      .filter((c) => c !== base && (!locale || c === locale))
      .map(code => ({ code, categories: targetPluralCategories(code) }));
    const keys = await this.prisma.key.findMany({
      where: { projectId, branchId: b.id },
      include: { translations: true },
      orderBy: { name: 'asc' },
    });
    const issues: QaIssue[] = [];
    for (const key of keys) {
      const byLocale = new Map(key.translations.map((t) => [t.localeCode, t]));
      const srcRow = byLocale.get(base);
      const source = srcRow?.value ?? '';
      const srcForms = (srcRow?.pluralForms ?? null) as Record<string, string> | null;
      for (const { code: target, categories } of targets) {
        const tRow = byLocale.get(target);
        const value = tRow?.value ?? '';
        // Plural keys with source forms are checked per category, anchored
        // on source forms applicable to the target locale. A missing or
        // empty applicable form is untranslated. Paired checks compare
        // matching forms; the scalar fallback would double-report `other`.
        // Categories the target locale needs beyond the source set (e.g.
        // Arabic zero/two on an English source) are NOT derived here -
        // documented limitation.
        // A blank flat value can represent only an empty "other" form.
        // If target categories were saved, check them independently. With
        // a blank flat source, inspect its categories even if the target has
        // no translation yet. Keep the aggregate finding for a nonempty
        // flat source against an empty target with no saved forms.
        const savedForms = tRow?.pluralForms;
        const tgtForms = key.isPlural && savedForms && typeof savedForms === 'object' && !Array.isArray(savedForms)
          ? savedForms as Record<string, string> : null;
        // A key's length limit applies to saved target forms independently
        // of whether there is corresponding source text for comparison.
        if (tgtForms && key.maxLength != null) {
          for (const [cat, text] of Object.entries(tgtForms)) {
            if (typeof text === 'string' && (!categories || categories.has(cat))) {
              this.checkLength(issues, key, target, text, cat);
            }
          }
        }
        if (key.isPlural && srcForms && (value || tgtForms || !source)) {
          for (const [cat, sv] of Object.entries(srcForms)) {
            if (!sv || (categories && !categories.has(cat))) continue;
            const tv = tgtForms?.[cat] ?? '';
            if (!tv) {
              issues.push({ keyId: key.id, key: key.name, locale: target, type: 'untranslated', pluralCategory: cat, detail: `no ${target} translation for category "${cat}" of non-empty ${base} source` });
              continue;
            }
            this.checkPair(issues, key, base, target, sv, tv, cat);
          }
          continue;
        }
        if (source && !value) {
          issues.push({ keyId: key.id, key: key.name, locale: target, type: 'untranslated', detail: `no ${target} translation for non-empty ${base} source` });
          continue;
        }
        if (!value) continue;
        if (!tgtForms) this.checkLength(issues, key, target, value);
        this.checkPair(issues, key, base, target, source, value);
      }
    }
    return { issues };
  }

  private checkLength(
    issues: QaIssue[], key: { id: string; name: string; maxLength: number | null },
    locale: string, value: string, pluralCategory?: string,
  ) {
    if (key.maxLength == null || value.length <= key.maxLength) return;
    const prefix = pluralCategory === undefined ? '' : `category "${pluralCategory}": `;
    issues.push({
      keyId: key.id, key: key.name, locale, type: 'max_length',
      ...(pluralCategory === undefined ? {} : { pluralCategory }),
      detail: `${prefix}${value.length} chars exceeds maxLength ${key.maxLength}`,
    });
  }

  // Keep category metadata structured as well as in human-readable detail.
  private checkPair(
    issues: QaIssue[],
    key: { id: string; name: string },
    base: string, target: string, source: string, value: string, pluralCategory?: string,
  ) {
    const prefix = pluralCategory === undefined ? '' : `category "${pluralCategory}": `;
    const scope = { keyId: key.id, key: key.name, locale: target, ...(pluralCategory === undefined ? {} : { pluralCategory }) };
    const srcPh = placeholderInfo(source);
    const tgtPh = placeholderInfo(value);
    if (!sameTokens(srcPh.all, tgtPh.all)) {
      issues.push({
        ...scope, type: 'placeholder_mismatch',
        detail: `${prefix}${base} has [${srcPh.all.join(', ') || 'none'}], ${target} has [${tgtPh.all.join(', ') || 'none'}]`,
      });
    } else if (!sameTokens(srcPh.unnumbered, tgtPh.unnumbered)) {
      issues.push({
        ...scope, type: 'placeholder_mismatch',
        detail: `${prefix}${target} has reordered unnumbered printf placeholders. Keep their original order: ${srcPh.unnumbered.join(', ')}.`,
      });
    }
    const srcLead = /^\s/.test(source);
    const tgtLead = /^\s/.test(value);
    const srcTrail = /\s$/.test(source);
    const tgtTrail = /\s$/.test(value);
    if (srcLead !== tgtLead || srcTrail !== tgtTrail) {
      const parts: string[] = [];
      if (srcLead !== tgtLead) parts.push(`leading whitespace: ${base} ${srcLead ? 'yes' : 'no'}, ${target} ${tgtLead ? 'yes' : 'no'}`);
      if (srcTrail !== tgtTrail) parts.push(`trailing whitespace: ${base} ${srcTrail ? 'yes' : 'no'}, ${target} ${tgtTrail ? 'yes' : 'no'}`);
      issues.push({ ...scope, type: 'whitespace', detail: prefix + parts.join('; ') });
    }
    const srcNums = numberTokens(source, base);
    const tgtNums = numberTokens(value, target);
    if (srcNums.join('|') !== tgtNums.join('|')) {
      issues.push({
        ...scope, type: 'number_mismatch',
        detail: `${prefix}${base} has [${srcNums.join(', ') || 'none'}], ${target} has [${tgtNums.join(', ') || 'none'}]`,
      });
    }
    const srcMarkup = htmlTagInfo(source);
    const tgtMarkup = htmlTagInfo(value);
    if (srcMarkup.tags.join('|') !== tgtMarkup.tags.join('|')) {
      issues.push({
        ...scope, type: 'html_mismatch',
        detail: `${prefix}${base} has [${srcMarkup.tags.join(', ') || 'none'}], ${target} has [${tgtMarkup.tags.join(', ') || 'none'}]`,
      });
    } else if (srcMarkup.balanced && !tgtMarkup.balanced) {
      issues.push({
        ...scope, type: 'html_mismatch',
        detail: `${prefix}${target} has out-of-order inline HTML tags. Close the innermost tag first.`,
      });
    }
  }
}
