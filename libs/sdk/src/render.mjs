// Deliberate local message renderer for SDK consumers. This is NOT ICU
// MessageFormat: it resolves only ICU/simple `{name}` placeholders and the
// same printf family the QA checks recognize (`%s`, `%d`, `%i`, `%f`,
// optional positional `%1$s`). Every parameter is supplied explicitly; an
// unresolved, unknown, extra or mistyped value rejects instead of guessing.
import { OpenLocaleError } from './index.mjs';

// Match the QA service's recognized families exactly (qa.service.ts).
const ICU_TOKEN = /\{([^{}]+)\}/g;
const PRINTF_TOKEN = /%([0-9]*)\$?([sdif])/g;

// Sequential printf placeholders are positional: the first bare %s/%d/%i/%f
// consumes the first parameter that has not already supplied another token,
// matching the QA family without claiming C printf's full conversion rules.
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
    const used = new Set();
    const text = message
      .replace(ICU_TOKEN, (_whole, rawName) => {
        const name = rawName;
        if (!hasOwnParam(params, name)) {
          throw new OpenLocaleError(0, `formatMessage: missing value for {${name}} in ${key}`, '');
        }
        const value = params[name];
        if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
          throw new OpenLocaleError(0, `formatMessage: value for {${name}} in ${key} must be a string, number or boolean`, '');
        }
        used.add(name);
        return String(value);
      })
      .replace(PRINTF_TOKEN, (whole, position, conversion) => {
        const entries = Object.keys(params);
        const name = position ? position : entries.find((candidate) => !used.has(candidate)) ?? null;
        if (name === null || !hasOwnParam(params, name)) {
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
        const number = typeof value === 'number' ? value : Number(value);
        if (!Number.isFinite(number)) {
          throw new OpenLocaleError(0, `formatMessage: value for ${whole} in ${key} must be numeric`, '');
        }
        return conversion === 'f' ? String(number) : String(Math.trunc(number));
      });
    for (const name of Object.keys(params)) {
      if (!used.has(name)) {
        throw new OpenLocaleError(0, `formatMessage: unused parameter ${name} for ${key}`, '');
      }
    }
    return text;
  };
  return { format, parameterNames: (key) => {
    if (typeof key !== 'string' || key === '') throw new OpenLocaleError(0, 'parameterNames: key must be a non-empty string', '');
    if (!Object.hasOwn(translations, key)) throw new OpenLocaleError(0, `parameterNames: unknown key ${key}`, '');
    return placeholderNames(translations[key]).sort();
  } };
}

export const formatMessage = (translations, key, params) =>
  createMessageFormatter(translations).format(key, params);
