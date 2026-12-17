// SDK local message-rendering contract: ICU/simple placeholders and the same
// printf family QA recognizes, with explicit parameter validation. Synthetic
// maps only; no network, database or private data.
import assert from 'node:assert/strict';
import { createMessageFormatter, formatMessage, formatPluralMessage, OpenLocaleError } from '../src/index.mjs';

let count = 0;
const pass = (name) => { console.log(`PASS ${name}`); count++; };

// 1. Basic ICU/simple interpolation.
const messages = {
  greeting: 'Hello {name}',
  invite: '{actor} invited {count} people to {project}',
  plain: 'No placeholders',
  printf: 'Saved %s in %d ms',
  positional: '%2$s accepted %1$s',
  percent: 'Coverage is %d%% complete',
};
{
  const formatter = createMessageFormatter(messages);
  assert.equal(formatter.format('greeting', { name: 'Ronen' }), 'Hello Ronen');
  assert.equal(formatter.format('invite', { actor: 'A', count: 3, project: 'Open-locale' }), 'A invited 3 people to Open-locale');
  assert.equal(formatter.format('plain'), 'No placeholders');
  assert.equal(formatMessage(messages, 'plain'), 'No placeholders');
  assert.equal(formatter.format('printf', { 1: 'file', 2: 42 }), 'Saved file in 42 ms');
  assert.equal(formatter.format('positional', { 1: 'offer', 2: 'Ronen' }), 'Ronen accepted offer');
  pass('ICU/simple and printf interpolation resolve explicit values');
}

// A printf percent escape is literal and does not reserve a parameter.
{
  const formatter = createMessageFormatter({ ...messages, literal: 'Show %%s, then %s', odd: 'Triple %%%d and 50%.' });
  assert.equal(formatter.format('percent', { 1: 40 }), 'Coverage is 40% complete');
  assert.equal(formatter.format('literal', { 1: 'text' }), 'Show %s, then text');
  assert.equal(formatter.format('odd', { 1: 7 }), 'Triple %7 and 50%.');
  pass('printf percent escapes render literally without consuming a parameter');
}

// A substitution is data, even when it looks like another placeholder.
{
  const formatter = createMessageFormatter({ message: '%s: {name} (%2$d)', mixed: '%s {name}', repeat: '{name} {name}' });
  assert.equal(formatter.format('message', { 1: '{later}', 2: 7, name: '%3$s' }), '{later}: %3$s (7)');
  pass('substituted text is not reparsed');
  assert.equal(formatter.format('mixed', { name: 'tail', first: 'head' }), 'head tail');
  assert.deepEqual(formatter.parameterNames('repeat'), ['name']);
  pass('named parameters remain reserved and discovery is unique');
}

// Explicit references keep their arguments even when a bare token is first.
{
  const formatter = createMessageFormatter({
    first: '%s saved %1$d files for {team}',
    last: '%1$d files saved by %s for {team}',
    escaped: 'Literal %%1$d, then %s',
    repeated: '%s (%2$d, again %2$d), by %s',
  });
  const args = { 1: 7, 2: 'Rae', team: 'Studio' };
  assert.equal(formatter.format('first', args), 'Rae saved 7 files for Studio');
  assert.equal(formatter.format('last', args), '7 files saved by Rae for Studio');
  assert.equal(formatter.format('escaped', { 1: 'next' }), 'Literal %1$d, then next');
  assert.equal(formatter.format('repeated', { 1: 'Saved', 2: 7, 3: 'Rae' }), 'Saved (7, again 7), by Rae');
  assert.throws(() => formatter.format('first', { 1: 7, team: 'Studio' }), /no value for %s/);
  pass('mixed printf reserves explicit positions independent of token order');
}

// 2. Missing, unused or mistyped parameters reject; no placeholder is guessed.
{
  const formatter = createMessageFormatter(messages);
  for (const [label, run, message] of [
    ['missing ICU value', () => formatter.format('greeting'), 'formatMessage: missing value for {name} in greeting'],
    ['unused parameter', () => formatter.format('plain', { extra: 'x' }), 'formatMessage: unused parameter extra for plain'],
    ['object ICU value', () => formatter.format('greeting', { name: {} }), 'formatMessage: value for {name} in greeting must be a string, number or boolean'],
    ['missing printf value', () => formatter.format('printf', { 1: 'file' }), 'formatMessage: no value for %d in printf'],
    ['nonnumeric printf number', () => formatter.format('printf', { 1: 'file', 2: 'ms' }), 'formatMessage: value for %d in printf must be numeric'],
    ['unknown key', () => formatter.format('missing'), 'formatMessage: unknown key missing'],
    ['empty key', () => formatter.format(''), 'formatMessage: key must be a non-empty string'],
  ]) {
    let error; try { run(); } catch (e) { error = e; }
    assert(error instanceof OpenLocaleError);
    assert.equal(error.message, message);
    pass(`parameter validation ${label} rejects`);
  }
}

// 3. Numeric printf conversions: %d/%i truncate toward zero, %f keeps the
// decimal, and %s stringifies. Positional values never consume each other.
{
  const formatter = createMessageFormatter({ value: '%s|%d|%i|%f' });
  assert.equal(formatter.format('value', { 1: 'x', 2: 4.9, 3: -2.5, 4: 0.25 }), 'x|4|-2|0.25');
  pass('printf conversions preserve documented numeric behavior');
}

// Numeric slots accept finite numbers and nonblank numeric strings, not
// arbitrary values that JavaScript happens to coerce to a number.
{
  const formatter = createMessageFormatter({ integer: '%d', positional: '%1$i', fraction: '%f', printable: '%s' });
  assert.equal(formatter.format('integer', { 1: ' 4.9 ' }), '4');
  assert.equal(formatter.format('fraction', { 1: '-0.25' }), '-0.25');
  assert.equal(formatter.format('printable', { 1: false }), 'false');
  for (const [key, token] of [['integer', '%d'], ['positional', '%1$i'], ['fraction', '%f']]) {
    for (const value of [false, true, '', ' \t', null, [], [4], 1n, Symbol('value'), Infinity, NaN, '1e999']) {
      assert.throws(() => formatter.format(key, { 1: value }), {
        name: 'OpenLocaleError', message: `formatMessage: value for ${token} in ${key} must be numeric`,
      });
    }
  }
  let coerced = false;
  const object = { valueOf() { coerced = true; return 5; } };
  assert.throws(() => formatter.format('integer', { 1: object }), /must be numeric/);
  assert.equal(coerced, false);
  pass('printf numeric slots reject nonnumeric types without coercing objects');
}

// 4. Map validation: createMessageFormatter never accepts a bundle-shaped
// object, arrays, or non-string values as a message map.
for (const [label, value] of [
  ['null', null], ['array', []], ['bundle', { version: 1, branch: 'main', translations: {} }],
  ['number value', { key: 1 }], ['object value', { key: {} }],
]) {
  const error = (() => { try { createMessageFormatter(value); return null; } catch (e) { return e; } })();
  assert(error instanceof OpenLocaleError);
  assert.equal(error.message, 'createMessageFormatter expects a flat key->string message map');
  pass(`message map ${label} rejects`);
}

// Selector syntax must reject even if every inner brace has a supplied value.
for (const [kind, text, params] of [
  ['plural', '{count, plural, one{single} other{many}}', { single: '1', many: '2' }],
  ['select', 'Hi {gender, select, female{one} other{two}}', { one: 'A', two: 'B' }],
  ['selectordinal', '{ count , selectordinal , one{first} other{later}}', { first: '1st', later: '4th' }],
]) {
  const formatter = createMessageFormatter({ message: text });
  const unsupported = { name: 'OpenLocaleError', message: 'Unsupported ICU selector syntax in message' };
  assert.throws(() => formatter.format('message', params), unsupported);
  assert.throws(() => formatter.parameterNames('message'), unsupported);
  pass(`unsupported ICU ${kind} rejects in both entry points`);
}

// 6. Convenience helper matches a bound formatter and does not mutate the map.
{
  const frozen = Object.freeze({ greeting: 'Hi {name}', plain: 'No placeholders' });
  assert.equal(formatMessage(frozen, 'greeting', { name: 'Ronen' }), 'Hi Ronen');
  assert.equal(formatMessage(frozen, 'plain'), 'No placeholders');
  const noDefault = Object.freeze({ plain: 'No placeholders', other: 'x' });
  assert.equal(formatMessage(noDefault, 'plain'), 'No placeholders');
  pass('formatMessage omitted params render a placeholder-free message');
  pass('formatMessage helper renders without mutating the source map');
}

// 7. parameterNames reports recognized placeholders, never values.
{
  const formatter = createMessageFormatter(messages);
  assert.deepEqual(formatter.parameterNames('invite'), ['actor', 'count', 'project']);
  assert.deepEqual(formatter.parameterNames('printf'), []);
  assert.deepEqual(formatter.parameterNames('plain'), []);
  const error = (() => { try { return formatter.parameterNames('missing'); } catch (e) { return e; } })();
  assert(error instanceof OpenLocaleError && error.message === 'parameterNames: unknown key missing');
  pass('parameterNames lists ICU placeholders and rejects unknown keys');
}

// Stored plural maps are selected by locale before their text is rendered.
{
  const forms = { one: 'One item', few: '{count} items (few)', other: '{count} items' };
  assert.equal(formatPluralMessage(forms, 'en', 1), 'One item');
  assert.equal(formatPluralMessage(forms, 'ru', 2, { count: 2 }), '2 items (few)');
  assert.equal(formatPluralMessage(forms, 'ru', 5, { count: 5 }), '5 items');
  assert.equal(formatPluralMessage({ one: '', other: 'Fallback' }, 'en', 1), '');
  assert.equal(formatPluralMessage({ other: 'Only fallback' }, 'en', 1), 'Only fallback');
  assert.throws(() => formatPluralMessage(forms, 'en', 2), /missing value for \{count\}/);
  assert.throws(() => formatPluralMessage(forms, 'en', '2'), /finite number/);
  assert.throws(() => formatPluralMessage(forms, 'zxx', 1), /not supported/);
  assert.throws(() => formatPluralMessage(forms, 'bad_locale', 1), /not supported/);
  assert.throws(() => formatPluralMessage({ one: 'missing fallback' }, 'en', 1), /other/);
  assert.throws(() => formatPluralMessage({ other: 'fallback', unknown: 'x' }, 'en', 1), /category/);
  pass('stored plural forms select by locale, preserve empties and require explicit values');
}

console.log(`SDK message render contract ${count} checks passed`);
