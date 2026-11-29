import { parseIosStrings, toIosStrings } from './ios-strings';

describe('iOS strings comments', () => {
  it('ignores disabled entries and allows trailing comments', () => {
    expect(parseIosStrings('/* disabled\n"ghost" = "bad";\n*/\n"live" = "good"; // note')).toEqual({ rows: [['live', 'good']], rejected: 0 });
  });
  it('preserves comment-like text and escaped quotes inside quoted keys and values', () => {
    const rows: [string, string][] = [['key/*x*/', 'literal /* block */ // line and "quote"']];
    expect(parseIosStrings(toIosStrings(rows))).toEqual({ rows, rejected: 0 });
  });
  it('accepts indentation and prefix block comments without merging physical lines', () => {
    expect(parseIosStrings('  "a" = "b";\r\n/* context */ "c" = "d";')).toEqual({ rows: [['a', 'b'], ['c', 'd']], rejected: 0 });
    expect(parseIosStrings('"a"\n= "b";').rejected).toBeGreaterThan(0);
    expect(parseIosStrings('"a" = "line1\nline2";').rejected).toBeGreaterThan(0);
  });
  it('rejects unfinished block comment even if it masks a valid-looking entry', () => {
    expect(parseIosStrings('/*\n"ghost" = "bad";').rejected).toBeGreaterThan(0);
  });
});
