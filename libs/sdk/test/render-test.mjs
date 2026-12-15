// SDK local message-rendering contract: ICU/simple placeholders and the same
// printf family QA recognizes, with explicit parameter validation. Synthetic
// maps only; no network, database or private data.
import assert from 'node:assert/strict';
import { createMessageFormatter, formatMessage, OpenLocaleError } from '../src/index.mjs';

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

// 5. Literal braces and unknown ICU syntax stay text rather than becoming
// markup. QA treats every {token} as a placeholder, so this renderer rejects
// an unrecognized one instead of silently dropping or evaluating it.
{
  const formatter = createMessageFormatter({ icu: '{count, plural, one{# file} other{# files}}' });
  let error; try { formatter.format('icu', { count: 2 }); } catch (e) { error = e; }
  assert(error instanceof OpenLocaleError);
  assert.equal(error.message, 'formatMessage: missing value for {# file} in icu');
  pass('full ICU plural syntax rejects instead of evaluating');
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

console.log(`SDK message render contract ${count} checks passed`);
