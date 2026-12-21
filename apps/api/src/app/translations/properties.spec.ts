import { parseProperties, toProperties } from './properties';

describe('Java .properties interchange', () => {
  it('treats one initial BOM as a file marker and preserves literal markers elsewhere', () => {
    expect(parseProperties('\uFEFF# comment\nfirst=left\uFEFFright\n' + String.raw`\uFEFFkey=literal`))
      .toEqual({rows:[['first','left\uFEFFright'],['\uFEFFkey','literal']],rejected:0});
    expect(parseProperties('\uFEFFfirst=value')).toEqual({rows:[['first','value']],rejected:0});
  });

  it('supports CR LF and CRLF physical lines without changing escaped CR values', () => {
    for (const newline of ['\r', '\n', '\r\n']) expect(parseProperties(['one=first', 'two=second', 'three=escaped\\rvalue', ''].join(newline))).toEqual({ rows: [['one', 'first'], ['two', 'second'], ['three', 'escaped\rvalue']], rejected: 0 });
  });

  it('uses form-feed as separator whitespace while retaining escaped form-feed data', () => {
    expect(parseProperties('one\fvalue\ntwo\f=\fother\nthree=\fthird\nfour=\\ffourth\n')).toEqual({ rows: [['one', 'value'], ['two', 'other'], ['three', 'third'], ['four', '\ffourth']], rejected: 0 });
  });

  it('preserves Unicode whitespace in continuation value text', () => {
    expect(parseProperties('key=first' + '\\' + '\n  \u00a0second\n')).toEqual({ rows: [['key', 'first\u00a0second']], rejected: 0 });
    expect(parseProperties('key=first' + '\\' + '\n \t\fsecond\n')).toEqual({ rows: [['key', 'firstsecond']], rejected: 0 });
  });

  it('does not continue standalone comment lines but retains continuation hash text', () => {
    for (const marker of ['#', '!', '  #']) expect(parseProperties(marker + ' comment' + '\\' + '\nkey=value\n')).toEqual({ rows: [['key', 'value']], rejected: 0 });
    expect(parseProperties('key=first' + '\\' + '\n  # literal\n')).toEqual({ rows: [['key', 'first# literal']], rejected: 0 });
  });

  it('keeps the next entry after a comment reached from an empty continuation', () => {
    for (const newline of ['\r', '\n', '\r\n']) {
      for (const marker of ['#', '!']) {
        const text = [' \t\\', `  ${marker} comment\\`, 'after=kept', '\\', `\\${marker}literal=retained`].join(newline);
        expect(parseProperties(text)).toEqual({ rows: [['after', 'kept'], [`${marker}literal`, 'retained']], rejected: 0 });
      }
    }
  });

  it('uses trailing backslash parity for continuation', () => {
    for (const count of [1, 3, 5]) {
      expect(parseProperties('key=value' + '\\'.repeat(count) + '\n  joined\n')).toEqual({ rows: [['key', 'value' + '\\'.repeat((count - 1) / 2) + 'joined']], rejected: 0 });
    }
    for (const count of [2, 4]) {
      expect(parseProperties('key=value' + '\\'.repeat(count) + '\nother=next\n')).toEqual({ rows: [['key', 'value' + '\\'.repeat(count / 2)], ['other', 'next']], rejected: 0 });
    }
  });

  it('handles a trailing continuation marker at EOF like the Java reader', () => {
    for (const count of [1, 2, 3, 4]) {
      const input = 'key=value' + '\\'.repeat(count);
      expect(parseProperties(input)).toEqual({rows:[['key','value' + '\\'.repeat(Math.floor(count / 2))]],rejected:0});
      expect(parseProperties(input + '\n')).toEqual(parseProperties(input));
    }
  });
  it('ignores entry indentation while preserving escaped leading key spaces', () => {
    expect(parseProperties('  one=value\n\ttwo: other\n  \\ leading=literal\n')).toEqual({ rows: [['one', 'value'], ['two', 'other'], [' leading', 'literal']], rejected: 0 });
  });

  it('preserves escaped trailing and all-space key names', () => {
    const rows: [string, string][] = [['trailing ', 'one'], ['both  ', 'two'], [' ', 'space'], [' leading', 'lead']];
    expect(parseProperties(toProperties(rows))).toEqual({ rows, rejected: 0 });
  });

  it('preserves comment-marker names as escaped literal keys', () => {
    const rows: [string, string][] = [['#hash', 'hash'], ['!bang', 'bang'], ['mid#hash!bang', 'inside']];
    expect(parseProperties(toProperties(rows))).toEqual({ rows, rejected: 0 });
  });

  it('preserves leading value spaces without changing trailing padding', () => {
    const rows: [string, string][] = [['one', ' padded'], ['many', '   padded  '], ['spaces', '   '], ['tab', '\t padded'], ['empty', '']];
    expect(parseProperties(toProperties(rows))).toEqual({ rows, rejected: 0 });
  });

  it('roundtrips literal backslashes in names with separators and spaces', () => {
    const rows: [string, string][] = [['path\\name', 'slash'], ['mixed\\name=: part', 'mixed'], ['normal', 'plain']];
    expect(parseProperties(toProperties(rows))).toEqual({ rows, rejected: 0 });
  });

  it('can emit ASCII Java escapes for BMP and supplementary characters without changing values', () => {
    const rows: [string, string][] = [[' #שלום 🌍 ', ' café שלום 🌍 \\u05e9\n'], ['plain', 'already ASCII']];
    const escaped = toProperties(rows, 'ascii');
    expect(escaped).toMatch(/^[\x20-\x7e\n]+$/);
    expect(escaped).toContain('\\u05e9\\u05dc\\u05d5\\u05dd');
    expect(escaped).toContain('\\ud83c\\udf0d');
    expect(parseProperties(escaped)).toEqual({ rows, rejected: 0 });
    expect(toProperties(rows)).toContain('café שלום 🌍');
  });

  it('exports entries with escaped keys and values', () => {
    const out = toProperties([['app.title', 'My App'], ['a.b', 'x=1\ty']]);
    expect(out).toContain('app.title=My App');
    expect(out).toContain('a.b=x=1\\ty');
    expect(out.startsWith('#')).toBe(true);
  });

  it('escapes separators and spaces in keys', () => {
    const out = toProperties([['a=b:c d', 'v']]);
    expect(out).toContain('a\\=b\\:c\\ d=v');
  });

  it('roundtrips losslessly', () => {
    const rows: [string, string][] = [
      ['home.title', 'Welcome home'],
      ['msg.multi', 'line1\nline2'],
      ['msg.tab', 'a\tb'],
      ['msg.bs', 'c:\\path'],
      ['unicode', 'שלום 🌍'],
      ['empty', ''],
      ['key.with=dots:and spaces', 'v'],
    ];
    const back = parseProperties(toProperties(rows));
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual(rows);
  });

  it('parses colon and whitespace separators, comments and blank lines', () => {
    const text = '# comment\n! another\n\nkey1 : value1\nkey2 value2\nkey3=value3\n';
    const back = parseProperties(text);
    expect(back.rows).toEqual([['key1', 'value1'], ['key2', 'value2'], ['key3', 'value3']]);
    expect(back.rejected).toBe(0);
  });

  it('unescapes \\uXXXX and preserves escaped backslash + n', () => {
    const back = parseProperties('a=\\u05e9\nb=c:\\\\path\n');
    expect(back.rows).toEqual([['a', 'ש'], ['b', 'c:\\path']]);
  });

  it('joins continuation lines', () => {
    const back = parseProperties('long=line one \\\n  line two\n');
    expect(back.rows).toEqual([['long', 'line one line two']]);
  });

  it('treats keys without separators as explicit empty values', () => {
    expect(parseProperties('first\n  \\ leading\n\\#literal\nkey=nonempty')).toEqual({
      rows:[['first',''],[' leading',''],['#literal',''],['key','nonempty']],rejected:0,
    });
  });
  it('still rejects duplicate keys and bad unicode escapes', () => {
    expect(parseProperties('no separator here is wrong\n').rejected).toBe(0); // whitespace separator: key "no", value "separator here is wrong"
    const back = parseProperties('onlykey\na=1\na=2\nb=\\u12xz\n');
    expect(back.rows).toEqual([['onlykey',''],['a','1']]); // first occurrence stands
    expect(back.rejected).toBe(2);
  });
});
