// Apple String Catalog (.xcstrings) interchange. Subset: one JSON document with
// sourceLanguage, version "1.0" and a strings map. Each entry may carry the
// annotations comment, extractionState and shouldTranslate, plus a
// localizations map keyed by language code. The selected language's
// localization holds either one stringUnit (state and value) or
// variations.plural with one stringUnit per CLDR category; a plural key is one
// key with forms, exactly like the .stringsdict import.
//
// Rejected, never silently dropped: another catalog version, a missing or
// non-string sourceLanguage, duplicate object names, entry keys outside the
// subset (substitutions), device variations, non-CLDR plural categories, a
// localization that holds both or neither shape, and non-string values. A
// shouldTranslate false entry and a language the catalog does not carry are
// skipped, never treated as an empty translation. state is read as metadata:
// it never sets the local review status.

const CLDR_ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
const EXTRACTION_STATES = new Set(['extracted_with_value', 'manual', 'migrated', 'stale']);
const UNIT_STATES = new Set(['new', 'translated', 'needs_review']);
const ENTRY_KEYS = new Set(['comment', 'extractionState', 'shouldTranslate', 'localizations']);
const LOCALIZATION_KEYS = new Set(['stringUnit', 'variations']);
const PLURAL_CATEGORIES = new Set<string>(CLDR_ORDER);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// JSON.parse keeps only the last of two equal names. Scan the text so a
// duplicated key cannot silently win.
function hasDuplicateObjectNames(json: string): boolean {
  const scopes: (Set<string> | undefined)[] = [];
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (char === '{' || char === '[') scopes.push(undefined);
    else if (char === '}' || char === ']') scopes.pop();
    else if (char === '"') {
      const start = i++;
      while (json[i] !== '"') i += json[i] === '\\' ? 2 : 1;
      let next = i + 1;
      while (json[next] === ' ' || json[next] === '\t' || json[next] === '\r' || json[next] === '\n') next++;
      if (json[next] !== ':') continue;
      const name = JSON.parse(json.slice(start, i + 1)) as string;
      const names = scopes[scopes.length - 1] ??= new Set<string>();
      if (names.has(name)) return true;
      names.add(name);
    }
  }
  return false;
}

function readStringUnit(value: unknown): { value: string } | null {
  if (!isObject(value)) return null;
  for (const key of Object.keys(value)) if (key !== 'state' && key !== 'value') return null;
  if (typeof value.value !== 'string') return null;
  if (value.state !== undefined && (typeof value.state !== 'string' || !UNIT_STATES.has(value.state))) return null;
  return { value: value.value };
}

function readLocalization(value: unknown): { unit?: string; forms?: Record<string, string> } | null {
  if (!isObject(value)) return null;
  for (const key of Object.keys(value)) if (!LOCALIZATION_KEYS.has(key)) return null;
  const hasUnit = value.stringUnit !== undefined;
  const hasVariations = value.variations !== undefined;
  if (hasUnit === hasVariations) return null;
  if (hasUnit) {
    const unit = readStringUnit(value.stringUnit);
    return unit ? { unit: unit.value } : null;
  }
  const variations = value.variations;
  if (!isObject(variations) || Object.keys(variations).length !== 1 || variations.plural === undefined) return null;
  if (!isObject(variations.plural)) return null;
  const forms: Record<string, string> = Object.create(null);
  for (const [category, entry] of Object.entries(variations.plural)) {
    if (!PLURAL_CATEGORIES.has(category)) return null;
    // Each category is a localization in its own right: a stringUnit, never
    // another variations map.
    const unit = readLocalization(entry);
    if (!unit || unit.unit === undefined) return null;
    forms[category] = unit.unit;
  }
  return Object.keys(forms).length > 0 ? { forms } : null;
}

export function parseXcstrings(text: string, targetLanguage?: string): {
  rows: [string, string][];
  plurals: [string, Record<string, string>][];
  rejected: number;
  skipped: number;
  nonTranslatableSkipped?: number;
} {
  const json = text.replace(/^\uFEFF/, '');
  const reject = { rows: [], plurals: [], rejected: 1, skipped: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return reject;
  }
  if (!isObject(parsed)) return reject;
  if (hasDuplicateObjectNames(json)) return reject;
  for (const key of Object.keys(parsed)) if (key !== 'sourceLanguage' && key !== 'strings' && key !== 'version') return reject;
  if (parsed.version !== '1.0') return reject;
  if (typeof parsed.sourceLanguage !== 'string' || parsed.sourceLanguage.trim() === '') return reject;
  if (!isObject(parsed.strings)) return reject;
  const locale = targetLanguage?.trim();
  if (!locale) return reject;

  const rows: [string, string][] = [];
  const plurals: [string, Record<string, string>][] = [];
  let skipped = 0;
  let nonTranslatableSkipped = 0;
  for (const [key, entry] of Object.entries(parsed.strings)) {
    if (key.trim() === '' || !isObject(entry)) return reject;
    for (const name of Object.keys(entry)) if (!ENTRY_KEYS.has(name)) return reject;
    if (entry.comment !== undefined && typeof entry.comment !== 'string') return reject;
    if (entry.extractionState !== undefined &&
        (typeof entry.extractionState !== 'string' || !EXTRACTION_STATES.has(entry.extractionState))) return reject;
    if (entry.shouldTranslate !== undefined && typeof entry.shouldTranslate !== 'boolean') return reject;
    // A source-only string is not a translation for any language.
    if (entry.shouldTranslate === false) {
      nonTranslatableSkipped++;
      continue;
    }
    if (entry.localizations === undefined) {
      skipped++;
      continue;
    }
    if (!isObject(entry.localizations)) return reject;
    for (const code of Object.keys(entry.localizations)) if (code.trim() === '') return reject;
    const localization = entry.localizations[locale];
    if (localization === undefined) {
      skipped++;
      continue;
    }
    const read = readLocalization(localization);
    if (!read) return reject;
    if (read.forms) {
      plurals.push([key, read.forms]);
      rows.push([key, read.forms.other ?? '']);
    } else {
      rows.push([key, read.unit!]);
    }
  }
  return { rows, plurals, rejected: 0, skipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
}

export type XcstringsExportRow = { key: string; value?: string; forms?: Record<string, string> };

function stringUnit(value: string, indent: string): string {
  return `${indent}{\n${indent}  "state" : "translated",\n${indent}  "value" : ${JSON.stringify(value)}\n${indent}}`;
}

// One catalog for every language in Xcode; this export writes the one target
// language, so a re-import of the same file restores exactly these rows.
export function toXcstrings(rows: XcstringsExportRow[], sourceLanguage: string, targetLanguage: string): string {
  const entries = [...rows].sort((a, b) => a.key.localeCompare(b.key)).map(({ key, value, forms }) => {
    let localization: string;
    if (forms) {
      const categories = CLDR_ORDER.filter((category) => typeof forms[category] === 'string');
      const blocks = categories.map((category) =>
        `              ${JSON.stringify(category)} : {\n                "stringUnit" : ${stringUnit(forms[category], '                ')}\n              }`);
      localization = `      "localizations" : {\n        ${JSON.stringify(targetLanguage)} : {\n          "variations" : {\n            "plural" : {\n${blocks.join(',\n')}\n            }\n          }\n        }\n      }`;
    } else {
      localization = `      "localizations" : {\n        ${JSON.stringify(targetLanguage)} : {\n          "stringUnit" : ${stringUnit(value ?? '', '          ')}\n        }\n      }`;
    }
    return `    ${JSON.stringify(key)} : {\n${localization}\n    }`;
  });
  return `{\n  "sourceLanguage" : ${JSON.stringify(sourceLanguage)},\n  "strings" : {\n${entries.join(',\n')}\n  },\n  "version" : "1.0"\n}\n`;
}
