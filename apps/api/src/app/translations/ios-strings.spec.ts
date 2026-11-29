import { parseIosStrings, toIosStrings } from './ios-strings';

describe('iOS strings comments', () => {
  it('ignores disabled entries and allows trailing comments', () => {
    expect(parseIosStrings('/* disabled\n"ghost" = "bad";\n*/\n"live" = "good"; // note')).toEqual({ rows: [['live', 'good']], rejected: 0 });
  });
  it('preserves comment-like text and escaped quotes inside quoted keys and values', () => {
    const rows: [string, string][] = [['key/*x*/', 'literal /* block */ // line and "quote"']];
    expect(parseIosStrings(toIosStrings(rows))).toEqual({ rows, rejected: 0 });
  });
  it('rejects unfinished block comment even if it masks a valid-looking entry', () => {
    expect(parseIosStrings('/*\n"ghost" = "bad";').rejected).toBeGreaterThan(0);
  });
});
