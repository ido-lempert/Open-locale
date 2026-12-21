import { parseIosStrings, toIosStrings } from './ios-strings';

describe('iOS strings Unicode escapes', () => {
  it('decodes uppercase Unicode escapes in keys and values, including surrogate pairs', () => {
    const input = String.raw`"app\U002Etitle" = "a\U20 \UD83D\UDE00 \U00F1";`;
    expect(parseIosStrings(input)).toEqual({rows:[['app.title','a  😀 ñ']],rejected:0});
  });
  it('decodes Apple named controls and ASCII octal escapes without interpreting escaped backslashes', () => {
    const input=String.raw`'ios\056title' = 'A\aB\bC\fD\vE\040F\1177\\a\\040'; key="a\11b\12c";`;
    const rows:[string,string][]=[['ios.title','A\x07B\bC\fD\vE FO7'+String.raw`\a\040`],['key','a\tb\nc']];
    expect(parseIosStrings(input)).toEqual({rows,rejected:0});
    const exported=toIosStrings(rows);
    expect(exported).not.toMatch(/[\x07\x08\x0b\x0c]/);
    expect(exported).toContain(String.raw`\aB\bC\fD\v`);
    expect(parseIosStrings(exported)).toEqual({rows,rejected:0});
  });
  it('rejects NUL and unsupported octal bytes instead of guessing a legacy encoding', () => {
    for(const val of [String.raw`\000`,String.raw`\200`,String.raw`\777`,String.raw`\U0000`]){
      expect(parseIosStrings(`kept=before; key="${val}";`)).toEqual({rows:[],rejected:1});
    }
  });
  it('preserves escaped backslashes and refuses malformed Unicode escapes', () => {
    expect(parseIosStrings(String.raw`"key" = "\\U0041 \u0041";`).rows).toEqual([['key',String.raw`\U0041 \u0041`]]);
    for (const text of [String.raw`"key" = "\U";`, String.raw`"\UD83D" = "value";`, String.raw`"key" = "\UDE00";`]) {
      expect(parseIosStrings(text)).toEqual({rows:[],rejected:1});
    }
  });
});

describe('iOS strings comments', () => {
  it('ignores disabled entries and allows trailing comments', () => {
    expect(parseIosStrings('/* disabled\n"ghost" = "bad";\n*/\n"live" = "good"; // note')).toEqual({ rows: [['live', 'good']], rejected: 0 });
  });
  it('preserves comment-like text and escaped quotes inside quoted keys and values', () => {
    const rows: [string, string][] = [['key/*x*/', 'literal /* block */ // line and "quote"']];
    expect(parseIosStrings(toIosStrings(rows))).toEqual({ rows, rejected: 0 });
  });
  it('accepts indentation, comments and line breaks between entry tokens', () => {
    expect(parseIosStrings('  "a" = "b";\r\n/* context */ "c" = "d";')).toEqual({ rows: [['a', 'b'], ['c', 'd']], rejected: 0 });
    expect(parseIosStrings('"a" /* note \n context */\r\n= \n"b"\n;')).toEqual({ rows:[['a','b']], rejected:0 });
    expect(parseIosStrings('"a" = "line1\nline2";').rejected).toBeGreaterThan(0);
  });
  it('accepts multiple complete entries on one line, including semicolons inside values', () => {
    expect(parseIosStrings('"a" = "a;b"; /* note */ "b" = "";"c" = "last"; // trailing'))
      .toEqual({ rows:[['a','a;b'],['b',''],['c','last']], rejected:0 });
  });
  it('does not accept a valid prefix of a malformed compact line', () => {
    expect(parseIosStrings('"ok" = "value"; "not finished" = "tail"'))
      .toEqual({ rows:[], rejected:1 });
  });
  it('uses the decoded key as the value for a quoted Apple shorthand entry', () => {
    const doc = String.raw`"short\U002Ekey"; "explicit" = ""; /* comment */ "tail";`;
    expect(parseIosStrings(doc)).toEqual({rows:[['short.key','short.key'],['explicit',''],['tail','tail']],rejected:0});
  });
  it('accepts bare Apple tokens, quoted pairs and shorthand without treating URL text as a comment', () => {
    const input='// header\napp.title = "Display title"; "app.url" = https://example.invalid/docs;\n' +
      '/path/item-2; $variant /* context */ = Escaped_free; blank = "";';
    expect(parseIosStrings(input)).toEqual({rows:[['app.title','Display title'],['app.url','https://example.invalid/docs'],
      ['/path/item-2','/path/item-2'],['$variant','Escaped_free'],['blank','']],rejected:0});
  });
  it('reads single-quoted strings with escapes, punctuation and shorthand', () => {
    const doc=String.raw`'ios\U002Etitle' = 'It\'s a "title"; // text'; plain='line\nnext'; 'short.key'; empty=''; double="keep \' literal";`;
    const rows:[string,string][]=[['ios.title',`It's a "title"; // text`],['plain','line\nnext'],['short.key','short.key'],['empty',''],['double',String.raw`keep \' literal`]];
    expect(parseIosStrings(doc)).toEqual({rows,rejected:0});
    expect(parseIosStrings(toIosStrings(rows))).toEqual({rows,rejected:0});
  });
  it('rejects an incomplete single-quoted catalog instead of keeping preceding rows', () => {
    for(const tail of ["'unfinished = value;", "key = 'line\nbreak';", String.raw`key = '\UD800';`, "key = 'malformed' 'suffix';"]){
      expect(parseIosStrings(`valid=one; ${tail}`)).toEqual({rows:[],rejected:1});
    }
  });
  it('starts comments only between tokens and never accepts malformed bare text or plist objects', () => {
    expect(parseIosStrings('link=https://example.invalid;/* comment */ day=Friday;')).toEqual({rows:[['link','https://example.invalid'],['day','Friday']],rejected:0});
    for (const doc of ['key = two words;', 'key = 非ASCII;', 'key = (list);', 'key = {nested = object;};',
      'okay=yes; bad = incomplete', 'key = word/*not separated*/;', 'key = unquoted\\nvalue;']) {
      expect(parseIosStrings(doc)).toEqual({rows:[],rejected:1});
    }
  });
  it('still rejects a missing terminator and an equals sign without a value', () => {
    for (const doc of ['key', '"key"', '"key" = ;']) expect(parseIosStrings(doc)).toEqual({rows:[],rejected:1});
  });
  it('rejects unfinished block comment even if it masks a valid-looking entry', () => {
    expect(parseIosStrings('/*\n"ghost" = "bad";').rejected).toBeGreaterThan(0);
  });
});
