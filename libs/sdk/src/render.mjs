// Deliberate local message renderer for SDK consumers. This is NOT ICU
// MessageFormat: it resolves only ICU/simple `{name}` placeholders and the
// same printf family the QA checks recognize (`%s`, `%d`, `%i`, `%f`,
// optional positional `%1$s`) and the literal-percent escape `%%`. Every
// parameter is supplied explicitly; an
// unresolved, unknown, extra or mistyped value rejects instead of guessing.
import { OpenLocaleError } from './index.mjs';

// Recognize the simple brace and printf families from QA.
const ICU_TOKEN = /\{([^{}]+)\}/g;
const TEMPLATE_TOKEN = /\{([^{}]+)\}|%%|%([0-9]*)\$?([sdif])/g;
const ICU_SELECTOR = /\{\s*[^\s{},]+\s*,\s*(?:plural|select|selectordinal)\s*,/;

function assertSupported(message, key) {
  if (ICU_SELECTOR.test(message)) {
    throw new OpenLocaleError(0, `Unsupported ICU selector syntax in ${key}`, '');
  }
}

const placeholderNames = (message) => [...message.matchAll(ICU_TOKEN)].map((match) => match[1]);
const hasOwnParam = (params, name) => Object.hasOwn(params, name);

// A renderer bound to one flat message map, as returned by
// translations.get() or a verified OTA bundle's `translations` field.
export function createMessageFormatter(translations) {
  if (!translations || typeof translations !== 'object' || Array.isArray(translations) ||
      !Object.values(translations).every((value) => typeof value === 'string')) {
    throw new OpenLocaleError(0, 'createMessageFormatter expects a flat key->string message map', '');
  }
  const format = (key, params = {}) => {
    if (typeof key !== 'string' || key === '') {
      throw new OpenLocaleError(0, 'formatMessage: key must be a non-empty string', '');
    }
    if (!Object.hasOwn(translations, key)) {
      throw new OpenLocaleError(0, `formatMessage: unknown key ${key}`, '');
    }
    if (params === null || typeof params !== 'object' || Array.isArray(params)) {
      throw new OpenLocaleError(0, 'formatMessage: params must be a plain object', '');
    }
    const message = translations[key];
    assertSupported(message, key);
    const used = new Set();
    // Named and numbered tokens reserve their arguments regardless of order.
    // Scan with the same parser as replacement so %% and brace contents do
    // not reserve printf slots. Inserted text is never scanned for tokens.
    const reserved = new Set();
    for (const [, named, position] of message.matchAll(TEMPLATE_TOKEN)) {
      if (named !== undefined) reserved.add(named);
      else if (position) reserved.add(position);
    }
    const entries = Object.keys(params);
    const sequential = entries.filter(name => !reserved.has(name));
    let next = 0;
    const text = message.replace(TEMPLATE_TOKEN, (whole, named, position, conversion) => {
      if (whole === '%%') return '%';
      if (named !== undefined) {
        const name = named;
        if (!hasOwnParam(params, name)) {
          throw new OpenLocaleError(0, `formatMessage: missing value for {${name}} in ${key}`, '');
        }
        const value = params[name];
        if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
          throw new OpenLocaleError(0, `formatMessage: value for {${name}} in ${key} must be a string, number or boolean`, '');
        }
        used.add(name);
        return String(value);
      }
      const name = position || sequential[next++];
      if (name === undefined || !hasOwnParam(params, name)) {
        throw new OpenLocaleError(0, `formatMessage: no value for ${whole} in ${key}`, '');
      }
      const value = params[name];
      used.add(name);
      if (conversion === 's') {
        if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
          throw new OpenLocaleError(0, `formatMessage: value for %${name}$s in ${key} must be printable`, '');
        }
        return String(value);
      }
      // Keep numeric strings for callers with text inputs, without silently
      // changing a boolean or a blank string into a number.
      const number = typeof value === 'number' ? value :
        typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
      if (!Number.isFinite(number)) {
        throw new OpenLocaleError(0, `formatMessage: value for ${whole} in ${key} must be numeric`, '');
      }
      return conversion === 'f' ? String(number) : String(Math.trunc(number));
    });
    for (const name of entries) {
      if (!used.has(name)) {
        throw new OpenLocaleError(0, `formatMessage: unused parameter ${name} for ${key}`, '');
      }
    }
    return text;
  };
  return { format, parameterNames: (key) => {
    if (typeof key !== 'string' || key === '') throw new OpenLocaleError(0, 'parameterNames: key must be a non-empty string', '');
    if (!Object.hasOwn(translations, key)) throw new OpenLocaleError(0, `parameterNames: unknown key ${key}`, '');
    const message = translations[key];
    assertSupported(message, key);
    return [...new Set(placeholderNames(message))].sort();
  } };
}

export const formatMessage = (translations, key, params) =>
  createMessageFormatter(translations).format(key, params);

const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const objectMap = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOtherForm = forms => objectMap(forms) && Object.hasOwn(forms, 'other') && typeof forms.other === 'string';
export const isPluralFormMap = forms => hasOtherForm(forms) &&
  Object.entries(forms).every(([category, value]) => PLURAL_CATEGORIES.has(category) && typeof value === 'string');

// Select one stored cardinal form. This deliberately does not interpret ICU
// selectors: the service returns a map that already separates the forms.
export function formatPluralMessage(forms, locale, count, params) {
  if (!hasOtherForm(forms)) {
    throw new OpenLocaleError(0, 'formatPluralMessage requires an other form with a string value', '');
  }
  if (!isPluralFormMap(forms)) {
    throw new OpenLocaleError(0, 'formatPluralMessage expects one string per plural category', '');
  }
  if (!Number.isFinite(count)) throw new OpenLocaleError(0, 'formatPluralMessage requires a finite number as count', '');
  let rules;
  try {
    if (typeof locale === 'string' && locale && Intl.PluralRules.supportedLocalesOf([locale]).length) {
      rules = new Intl.PluralRules(locale);
    }
  } catch { /* malformed or unavailable locale; do not guess a fallback language */ }
  if (!rules) throw new OpenLocaleError(0, 'formatPluralMessage: locale is not supported by this runtime', '');
  const category = rules.select(count);
  const chosen = Object.hasOwn(forms, category) ? category : 'other';
  return formatMessage(forms, chosen, params);
}
