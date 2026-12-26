import { parseJsModule, toJsModule } from './js-module';

describe('JavaScript language-file interchange', () => {
  it('reads a CommonJS and an ES module export of quoted and bare keys', () => {
    const cjs = "module.exports = {\n  greeting: 'Hello',\n  \"title.name\": \"My App\",\n};\n";
    expect(parseJsModule(cjs)).toEqual({ rows: [['greeting', 'Hello'], ['title.name', 'My App']], rejected: 0 });
    const esm = "export default {\n  greeting: 'Hello',\n  \"title.name\": \"My App\"\n}\n";
    expect(parseJsModule(esm)).toEqual({ rows: [['greeting', 'Hello'], ['title.name', 'My App']], rejected: 0 });
  });

  it('ignores comments outside strings and keeps slashes inside them', () => {
    const text = [
      '// header comment',
      'export default {',
      '  /* block',
      '     comment */',
      '  url: "https://example.test/a",',
      '  note: "a // b", // trailing',
      '};',
    ].join('\n');
    expect(parseJsModule(text)).toEqual({ rows: [['url', 'https://example.test/a'], ['note', 'a // b']], rejected: 0 });
  });

  it('decodes the supported escapes', () => {
    const text = 'export default { "quote": "it\\"s", "apos": \'it\\\'s\', "lines": "one\\ntwo\\tthree", "unicode": "שלום ✓" };';
    expect(parseJsModule(text).rows).toEqual([
      ['quote', 'it"s'], ['apos', "it's"], ['lines', 'one\ntwo\tthree'], ['unicode', 'שלום ✓'],
    ]);
  });

  it('rejects shapes outside the subset instead of dropping them', () => {
    expect(parseJsModule('const messages = { a: "b" };').rejected).toBe(1);
    expect(parseJsModule('export default { nested: { a: "b" } };').rejected).toBe(1);
    expect(parseJsModule('export default { a: `template` };').rejected).toBe(1);
    expect(parseJsModule('export default { a: "b" + "c" };').rejected).toBe(1);
    expect(parseJsModule('export default { ...other };').rejected).toBe(1);
    expect(parseJsModule('export default { a: "bad\\qescape" };').rejected).toBe(1);
    expect(parseJsModule('export default { a: "b", a: "c" };').rejected).toBe(1);
    expect(parseJsModule('export default { a: "b" }; /* unterminated').rejected).toBe(1);
    expect(parseJsModule('export default { a: "unterminated };').rejected).toBe(1);
    // A bare key is a JavaScript identifier; a dotted bare key is not valid JS
    // and must be quoted, so it rejects instead of being read as text.
    expect(parseJsModule('export default { a.b: "c" };').rejected).toBe(1);
  });

  it('rejects a duplicate key without keeping the earlier row', () => {
    expect(parseJsModule('export default { a: "b", a: "c" };').rows).toEqual([['a', 'b']]);
  });

  it('exports sorted quoted rows that its own reader imports unchanged', () => {
    const text = toJsModule([['b', 'two'], ['a', 'one "quoted"'], ['c', 'line\nbreak']]);
    expect(text).toBe('// open-locale export\nexport default {\n  "a": "one \\"quoted\\"",\n  "b": "two",\n  "c": "line\\nbreak",\n};\n');
    expect(parseJsModule(text)).toEqual({ rows: [['a', 'one "quoted"'], ['b', 'two'], ['c', 'line\nbreak']], rejected: 0 });
    expect(parseJsModule(toJsModule([]))).toEqual({ rows: [], rejected: 0 });
  });
});
