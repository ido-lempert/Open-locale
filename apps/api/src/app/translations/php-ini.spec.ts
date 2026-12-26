import { parseIni, toIni } from './php-ini';

describe('PHP .ini interchange', () => {
  it('reads quoted and bare values, comments and blank lines', () => {
    const text = '; header\n\napp.name = "My App"\napp.version = 1.2.0\n\nempty = ""\nbare = hello world\n';
    expect(parseIni(text)).toEqual({
      rows: [['app.name', 'My App'], ['app.version', '1.2.0'], ['empty', ''], ['bare', 'hello world']],
      rejected: 0,
    });
  });

  it('decodes the supported escapes and keeps other characters literal', () => {
    const text = 'quote = "it\\"s"\nslash = "a\\\\b"\nlines = "one\\ntwo\\tthree"\nunicode = "שלום ✓"\n';
    expect(parseIni(text).rows).toEqual([
      ['quote', 'it"s'], ['slash', 'a\\b'], ['lines', 'one\ntwo\tthree'], ['unicode', 'שלום ✓'],
    ]);
  });

  it('rejects shapes outside the subset instead of dropping them', () => {
    expect(parseIni('[section]\nkey = "value"\n').rejected).toBe(1);
    expect(parseIni('list[] = "value"\n').rejected).toBe(1);
    expect(parseIni('key = "value\n').rejected).toBe(1);
    expect(parseIni('key = "bad\\qescape"\n').rejected).toBe(1);
    expect(parseIni('key = "value" ; trailing comment\n').rejected).toBe(1);
    expect(parseIni('no equals sign\n').rejected).toBe(1);
    expect(parseIni('key = it"s\n').rejected).toBe(1);
    expect(parseIni('key = one; two\n').rejected).toBe(1);
    expect(parseIni('key = "a"\nkey = "b"\n').rejected).toBe(1);
  });

  it('rejects a duplicate key without keeping the earlier row', () => {
    expect(parseIni('key = "a"\nkey = "b"\n').rows).toEqual([['key', 'a']]);
  });

  it('exports sorted quoted rows that its own reader imports unchanged', () => {
    const text = toIni([['b', 'two'], ['a', 'one "quoted"'], ['c', 'line\nbreak']]);
    expect(text).toBe('; open-locale export\na = "one \\"quoted\\""\nb = "two"\nc = "line\\nbreak"\n');
    expect(parseIni(text)).toEqual({ rows: [['a', 'one "quoted"'], ['b', 'two'], ['c', 'line\nbreak']], rejected: 0 });
  });

  it('round-trips an empty catalog and a value with a backslash', () => {
    expect(toIni([])).toBe('; open-locale export\n');
    expect(parseIni(toIni([]))).toEqual({ rows: [], rejected: 0 });
    const one = toIni([['path', 'C:\\temp']]);
    expect(parseIni(one).rows).toEqual([['path', 'C:\\temp']]);
  });
});
