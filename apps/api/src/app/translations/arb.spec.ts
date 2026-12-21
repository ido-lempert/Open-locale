import { parseArb, toArb } from './arb';

describe('Flutter ARB interchange', () => {
  it('consumes an initial BOM without weakening key, locale, or string checks', () => {
    expect(parseArb('\uFEFF'+JSON.stringify({'@@locale':'he',title:'left\uFEFFright'}),'he'))
      .toEqual({rows:[['title','left\uFEFFright']],plurals:[],rejected:0});
    expect(parseArb('\uFEFF'+String.raw`{"title":"first","titl\u0065":"second"}`)).toMatchObject({rejected:1,duplicateTopLevelNames:true});
    expect(parseArb('\uFEFF{"@@locale":"en","title":"x"}','he')).toMatchObject({rejected:1,localeError:'mismatch'});
    expect(parseArb('\uFEFF\uFEFF{"title":"x"}')).toEqual({rows:[],plurals:[],rejected:1});
  });
  it('rejects duplicate decoded top-level names without treating metadata content as entries', () => {
    for (const text of [String.raw`{"title":"First","titl\u0065":"Last"}`,
      '{"@@locale":"en","@@locale":"fr","title":"Text"}',
      '{"title":"Text","@title":{},"@title":{}}',
      '{"title":"Text","title":{"description":"not a translation"}}']) {
      expect(parseArb(text)).toEqual({rows:[],plurals:[],rejected:1,duplicateTopLevelNames:true});
    }
    const valid=JSON.stringify({title:'Quoted text: "a", [b] and {c}', '@title':{title:'nested',examples:['title','@title']}});
    expect(parseArb(valid)).toEqual({rows:[['title','Quoted text: "a", [b] and {c}']],plurals:[],rejected:0});
  });

  it('preserves prototype-named plain entries as own literal data', () => {
    const rows: [string, string][] = [['__proto__', 'literal'], ['constructor', 'ctor'], ['toString', 'string']];
    const out = toArb(rows, [], 'en');
    const parsed = JSON.parse(out);
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(true);
    expect(parsed.__proto__).toBe('literal');
    expect(parseArb(out)).toEqual({ rows, plurals: [], rejected: 0 });
  });

  it('preserves prototype-named plural entries through ICU roundtrip', () => {
    const plurals: [string, Record<string, string>][] = [['__proto__', { one: 'one', other: 'many' }]];
    const out = toArb([], plurals, 'en');
    expect(Object.prototype.hasOwnProperty.call(JSON.parse(out), '__proto__')).toBe(true);
    expect(parseArb(out)).toEqual({ rows: [['__proto__', 'many']], plurals, rejected: 0 });
  });

  it('exports a JSON object with @@locale', () => {
    const out = toArb([['app.title', 'My App']], [], 'he');
    const parsed = JSON.parse(out);
    expect(parsed['@@locale']).toBe('he');
    expect(parsed['app.title']).toBe('My App');
  });

  it('roundtrips losslessly', () => {
    const rows: [string, string][] = [
      ['home.title', 'Welcome "home"'],
      ['msg.multi', 'line1\nline2'],
      ['unicode', 'שלום 🌍'],
      ['empty', ''],
      ['icu.simple', 'Total: {amount}'],
    ];
    const back = parseArb(toArb(rows, [], 'he'));
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual(rows);
  });

  it('exports plural keys as ICU messages and roundtrips them', () => {
    const plurals: [string, Record<string, string>][] = [
      ['apples', { one: '# apple', other: '# apples' }],
      ['braces', { one: "literal '{' brace", other: "it's fine" }],
    ];
    const out = toArb([], plurals, 'he');
    const parsed = JSON.parse(out);
    expect(parsed['apples']).toBe('{count, plural, one {# apple} other {# apples}}');
    const back = parseArb(out);
    expect(back.rejected).toBe(0);
    expect(back.plurals).toEqual(plurals);
    expect(back.rows).toEqual([['apples', '# apples'], ['braces', "it's fine"]]);
  });

  it('treats an explicit locale as a guard without changing the selected locale', () => {
    const text=(locale:unknown)=>JSON.stringify({'@@locale':locale,title:'Saved'});
    expect(parseArb(text('zh_Hant_TW'),'zh-hant-TW')).toEqual({rows:[['title','Saved']],plurals:[],rejected:0});
    expect(parseArb(text('es_419'),'es-419')).toEqual({rows:[['title','Saved']],plurals:[],rejected:0});
    expect(parseArb(text('en-US'),'en')).toEqual({rows:[],plurals:[],rejected:1,localeError:'mismatch'});
    for (const locale of [null,45,'','en__US',' en ']) {
      expect(parseArb(text(locale),'en')).toEqual({rows:[],plurals:[],rejected:1,localeError:'invalid'});
    }
  });

  it('does not store @@locale or @key metadata', () => {
    const back = parseArb(JSON.stringify({
      '@@locale': 'he',
      'app.title': 'My App',
      '@app.title': { description: 'Title shown on home', placeholders: { amount: { type: 'int' } } },
    }));
    expect(back.rows).toEqual([['app.title', 'My App']]);
    expect(back.rejected).toBe(0);
  });

  it('rejects non-string and nested entry values', () => {
    const back = parseArb(JSON.stringify({
      'ok': 'fine',
      'num': 3,
      'flag': true,
      'nothing': null,
      'nested': { a: 'b' },
      'list': ['x'],
    }));
    expect(back.rows).toEqual([['ok', 'fine']]);
    expect(back.rejected).toBe(5);
  });

  it('parses in-subset ICU plural messages into plurals', () => {
    const back = parseArb(JSON.stringify({
      'apples': '{count, plural, one {# apple} other {# apples}}',
      'quoted': "{n, plural, other {literal '{ and ''quote''}}",
      'ok': 'fine',
    }));
    expect(back.rows).toEqual([['apples', '# apples'], ['quoted', "literal { and 'quote'"], ['ok', 'fine']]);
    expect(back.plurals).toEqual([
      ['apples', { one: '# apple', other: '# apples' }],
      ['quoted', { other: "literal { and 'quote'" }],
    ]);
    expect(back.rejected).toBe(0);
  });

  it('rejects out-of-subset ICU messages', () => {
    const back = parseArb(JSON.stringify({
      'gender': '{g, select, male {he} other {they}}',
      'ord': '{n, selectordinal, one {#st} other {#th}}',
      'offset': '{n, plural, offset:1 one {# apple} other {# apples}}',
      'exact': '{n, plural, =0 {none} other {# apples}}',
      'nested': '{n, plural, other {{g, select, male {he} other {they}} apples}}',
      'mixed': 'You have {count, plural, one {# apple} other {# apples}}',
      'dup': '{n, plural, other {a} other {b}}',
      'badquote': "{n, plural, other {has '# quoted}}",
      'ok': 'fine',
    }));
    expect(back.rows).toEqual([['ok', 'fine']]);
    expect(back.rejected).toBe(8);
  });

  it('rejects malformed JSON and non-object documents', () => {
    expect(parseArb('not json').rejected).toBe(1);
    expect(parseArb('[1,2]').rejected).toBe(1);
    expect(parseArb('"str"').rejected).toBe(1);
  });
});
