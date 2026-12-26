import { parseReactNative, toReactNative } from './react-native';

describe('React Native (i18n) module interchange', () => {
  it('reads an exported module with nested objects and plural category objects', () => {
    const text = [
      'export default {',
      '  "key": "en translation",',
      '  "nested": { "key": "nested translation" },',
      '  "plural_key": { "one": "One user online.", "other": "%i users online." },',
      '};',
    ].join('\n');
    expect(parseReactNative(text)).toEqual({
      entries: {
        key: 'en translation',
        nested: { key: 'nested translation' },
        plural_key: { one: 'One user online.', other: '%i users online.' },
      },
      rejected: 0,
    });
  });

  it('reads comments, single quotes, bare keys, trailing commas and the CommonJS wrapper', () => {
    const text = "// header\nmodule.exports = {\n  /* block */ a: 'x',\n  'b.c': \"y\",\n}\n";
    expect(parseReactNative(text)).toEqual({ entries: { a: 'x', 'b.c': 'y' }, rejected: 0 });
    expect(parseReactNative('export default {};')).toEqual({ entries: {}, rejected: 0 });
  });

  it('rejects shapes outside the subset instead of dropping them', () => {
    const bad = [
      'var translations = { "a": "b" };',
      'export default { a: 1 };',
      'export default { a: true };',
      'export default { a: null };',
      'export default { a: ["b"] };',
      'export default { a: `template` };',
      'export default { a: "b" + "c" };',
      'export default { ...other };',
      'export default { a.b: "c" };',
      'export default { a: "b", a: "c" };',
      'export default { a: "bad\\qescape" };',
      'export default { a: "unterminated };',
      'export default { a: "b" } /* unterminated',
      'export default { a: "b" }; trailing',
      '',
    ];
    for (const text of bad) expect(parseReactNative(text).rejected).toBe(1);
    expect(parseReactNative('export default { a: { b: "c" }, };').rejected).toBe(0);
  });

  it('rejects nesting deeper than the JSON import allows', () => {
    const deep = 'export default ' + '{ a: '.repeat(120) + '"x"' + ' }'.repeat(120) + ';';
    expect(parseReactNative(deep).rejected).toBe(1);
    const ok = 'export default ' + '{ a: '.repeat(50) + '"x"' + ' }'.repeat(50) + ';';
    expect(parseReactNative(ok).rejected).toBe(0);
  });

  it('decodes the supported escapes and keeps unicode', () => {
    const text = "export default { \"q\": 'it\\'s', \"n\": \"one\\ntwo\\tthree\", \"u\": \"שלום ✓\" };";
    expect(parseReactNative(text).entries).toEqual({ q: "it's", n: 'one\ntwo\tthree', u: 'שלום ✓' });
  });

  it('writes a module its own reader imports unchanged', () => {
    const tree = { key: 'value', nested: { key: 'nested "value"' }, plural: { one: 'a', other: 'b' } };
    const text = toReactNative(tree);
    expect(text.startsWith('// open-locale export\nexport default {\n')).toBe(true);
    expect(parseReactNative(text)).toEqual({ entries: tree, rejected: 0 });
    expect(parseReactNative(toReactNative({}))).toEqual({ entries: {}, rejected: 0 });
  });
});
