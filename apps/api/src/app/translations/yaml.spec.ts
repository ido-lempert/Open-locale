import { parseYaml, toYaml } from './yaml';

describe('YAML interchange (Rails-style subset)', () => {
  it('does not count the initial file BOM as indentation or strip a marker inside quoted text', () => {
    const text='\uFEFFfirst: "left\uFEFFright"\nsecond: another\n';
    expect(parseYaml(text)).toEqual({rows:[['first','left\uFEFFright'],['second','another']],rejected:0});
    expect(parseYaml('\uFEFF'+text)).toEqual({rows:[],rejected:1});
  });
  it('reads standard YAML Unicode and named escapes in double-quoted keys and values', () => {
    const doc = String.raw`"key\x2E\U0001F642": "\a\b\v\f\e\N\_\L\P\/escaped\ space \\x7F"`;
    expect(parseYaml(doc)).toEqual({rows:[['key.🙂', '\x07\b\v\f\x1b\x85\xa0\u2028\u2029/escaped space \\x7F']],rejected:0});
  });
  it('rejects incomplete or out-of-range numeric escapes', () => {
    for (const value of [String.raw`\x7`,String.raw`\U0001F64`,String.raw`\U00110000`,String.raw`\U0000D800`]) {
      expect(parseYaml(`k: "${value}"`)).toEqual({rows:[],rejected:1});
    }
  });
  it('escapes stored control and line separator characters while retaining valid Unicode', () => {
    const rows: [string,string][] = [['key\x07', 'one\x1btwo\x85three\u2028four\u2029five\x7f🙂']];
    const yaml = toYaml(rows, 'en');
    expect(yaml).not.toMatch(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028\u2029]/);
    expect(yaml).toContain('🙂');
    expect(parseYaml(yaml,'en')).toEqual({rows,rejected:0});
  });

  it('exports empty catalogs as explicit maps and imports them as no translations', () => {
    expect(toYaml([], 'en')).toBe('# open-locale export\nen: {}\n');
    expect(toYaml([])).toBe('# open-locale export\n{}\n');
    for (const doc of [toYaml([], 'en'), toYaml([]), '\uFEFF# catalog\n"en": { }  # empty\n']) {
      expect(parseYaml(doc, 'en')).toEqual({rows:[],rejected:0});
    }
  });
  it('quotes locale wrappers that legacy YAML readers would mistake for booleans', () => {
    for (const locale of ['no', 'on', 'off', 'yes']) {
      const rows: [string, string][] = [['navigation.save', 'Lagre']];
      const empty = toYaml([], locale);
      const populated = toYaml(rows, locale);
      const flat = toYaml([['navigation', 'Menu'], ...rows], locale);
      expect(empty).toContain(`\n"${locale}": {}\n`);
      expect(populated).toContain(`\n"${locale}":\n`);
      expect(flat).toContain(`\n"${locale}":\n`);
      expect(parseYaml(empty, locale)).toEqual({ rows: [], rejected: 0 });
      expect(parseYaml(populated, locale)).toEqual({ rows, rejected: 0 });
      expect(parseYaml(flat, locale)).toEqual({ rows: [['navigation', 'Menu'], ...rows], rejected: 0 });
      expect(parseYaml(populated, 'en').rejected).toBeGreaterThan(0);
    }
    expect(toYaml([], 'no-NO')).toContain('\nno-NO: {}\n');
    expect(parseYaml('no:\n  save: Lagre\n', 'no')).toEqual({ rows: [['save', 'Lagre']], rejected: 0 });
  });

  it('does not extend empty-catalog acceptance to other locale wrappers or mixed maps', () => {
    for (const doc of ['he: {}', 'catalog: {}', 'en: {title: text}', 'en: {}\ntitle: text', 'title: text\nen: {}',
      '{}\ntitle: text', 'en:\n  title: {}', 'en: {}#unseparated', 'en:']) {
      expect(parseYaml(doc, 'en').rejected).toBeGreaterThan(0);
    }
  });

  it('exports nested maps with quoted keys and values', () => {
    const out = toYaml([['app.title', 'My "App"'], ['app.subtitle', 'hi']]);
    expect(out).toContain('"app":');
    expect(out).toContain('  "title": "My \\"App\\""');
    expect(out).toContain('  "subtitle": "hi"');
  });

  it('falls back to a flat map when a key is a dot-prefix of another', () => {
    const out = toYaml([['a', 'leaf'], ['a.b', 'child']]);
    expect(out).toContain('"a": "leaf"');
    expect(out).toContain('"a.b": "child"');
    expect(out).not.toContain('"a":\n');
  });

  it('checks at most one dotted-prefix candidate per key in a large ordinary catalog', () => {
    const rows: [string, string][] = Array.from({ length: 1200 }, (_, i) => [`screen_${i}.title`, `Title ${i}`]);
    const original = String.prototype.startsWith;
    let prefixChecks = 0;
    // Measure comparisons rather than elapsed time so the assertion does not
    // depend on how fast the test runner is.
    const probe = jest.spyOn(String.prototype, 'startsWith').mockImplementation(function(this: string, prefix, position) {
      if (/^screen_\d+\.title\.$/.test(prefix)) prefixChecks++;
      return original.call(this, prefix, position);
    });
    let document: string;
    try { document = toYaml(rows, 'en'); } finally { probe.mockRestore(); }
    expect(prefixChecks).toBeLessThanOrEqual(rows.length);
    expect(document).not.toContain('(flat:');
    const parsed = parseYaml(document, 'en');
    expect(parsed.rejected).toBe(0);
    expect(parsed.rows).toHaveLength(rows.length);
    expect(Object.fromEntries(parsed.rows)).toEqual(Object.fromEntries(rows));
  });

  it('keeps all rows when punctuation sorts between a parent and its dotted child', () => {
    const rows: [string, string][] = [['menu.title', 'Title'], ['menu-other', 'Other'], ['menu', 'Menu'], ['menu-title', 'Label']];
    for (const order of [rows, [...rows].reverse()]) {
      const doc = toYaml(order, 'en');
      expect(doc.startsWith('# open-locale export (flat: a key is a dot-prefix of another)')).toBe(true);
      expect(parseYaml(doc, 'en')).toEqual({ rows: order, rejected: 0 });
    }
    const withoutParent = rows.filter(([key]) => key !== 'menu');
    expect(toYaml(withoutParent, 'en')).not.toContain('(flat:');
  });

  it('exports nonempty names with empty dotted segments as a complete flat map', () => {
    const rows: [string, string][] = [['.a', 'lead'], ['b.', 'trail'], ['c..d', 'middle'], ['normal.child', 'normal']];
    const out = toYaml(rows, 'en');
    expect(out).toContain('flat: a key contains an empty dot segment');
    expect(out).toContain('"normal.child": "normal"');
    expect(parseYaml(out, 'en')).toEqual({ rows, rejected: 0 });
  });

  it('preserves quoted syntax-like text rather than treating it as YAML structure', () => {
    const rows: [string, string][] = [['anchor', 'use &name here'], ['alias', 'use *name here'], ['tag', 'use !name here'], ['list', '- item'], ['flow', '{a: b}']];
    expect(parseYaml(toYaml(rows, 'en'), 'en')).toEqual({ rows: [...rows].sort(([a], [b]) => a.localeCompare(b)), rejected: 0 });
    expect(parseYaml("a: 'use &name here'\nb: 'use *name here'\nc: 'use !name here'\n")).toEqual({ rows: [['a', 'use &name here'], ['b', 'use *name here'], ['c', 'use !name here']], rejected: 0 });
    expect(parseYaml('a: use &name here\nb: use *name here\nc: use !name here\n').rejected).toBe(3);
  });

  it('accepts separated trailing comments after complete quoted values', () => {
    const text = [String.raw`a: "say \"hi\" # literal"  # note " ignored`,
      "b: 'it''s # literal'\t# note ' ignored", 'c: "  padded  "  ', 'd: "" # empty'].join('\n');
    expect(parseYaml(text)).toEqual({rows:[['a','say "hi" # literal'],['b',"it's # literal"],['c','  padded  '],['d','']],rejected:0});
  });
  it('accepts horizontal separators and never saves plain comments or trailing padding', () => {
    const input = [
      'en:\t  # locale wrapper',
      '  title:\t\tHello\t # translator only',
      '  spacing: Mixed\twords   \t',
      '  hash:\tpart#literal',
      '  padded:\t"  keep these spaces  "\t# comment',
      '  "quoted":\t\'keep#this\'\t# comment',
      '  multiline:\t|-\t# block hint',
      '    # literal block text',
      '',
    ].join('\n');
    expect(parseYaml(input, 'en')).toEqual({ rows: [
      ['title', 'Hello'], ['spacing', 'Mixed\twords'], ['hash', 'part#literal'],
      ['padded', '  keep these spaces  '], ['quoted', 'keep#this'], ['multiline', '# literal block text'],
    ], rejected: 0 });
    expect(parseYaml('en:\n\tbad:\ttext\n', 'en').rejected).toBeGreaterThan(0);
    expect(parseYaml('a:\t# no value\n').rejected).toBe(1);
  });

  it('still rejects non-comment suffixes following a quoted value', () => {
    for (const scalar of ['"x"#no separator', "'x' suffix # note", '"x" "second token" # note', '"unfinished # note']) {
      expect(parseYaml(`a: ${scalar}\n`)).toEqual({rows:[],rejected:1});
    }
  });

  it('rejects unescaped interior quotes in quoted scalars', () => {
    for (const scalar of ['"one" "two"', "'one' 'two'", '"one"junk"', "'one'junk'"]) {
      expect(parseYaml(`a: ${scalar}\n`)).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseYaml(`a: 'it''s good'\nb: "say \\"hi\\""\n`).rows).toEqual([['a', "it's good"], ['b', 'say "hi"']]);
  });

  it('ignores separator spaces before scalars without losing quoted interior spaces', () => {
    expect(parseYaml(`a:   "  padded  "\n"b":   'it''s'\nc:   plain\nroot:   \n  child:   value\n`)).toEqual({ rows: [['a', '  padded  '], ['b', "it's"], ['c', 'plain'], ['root.child', 'value']], rejected: 0 });
    for (const scalar of ['!tag value', '{a: b}', '[a]', '>0', '- item', '"bad\\q"']) {
      expect(parseYaml(`a:   ${scalar}\n`).rejected).toBe(1);
      expect(parseYaml(`"a":   ${scalar}\n`).rejected).toBe(1);
    }
  });

  it('rejects every tab in indentation but preserves quoted scalar tabs', () => {
    for (const indent of ['\t', ' \t', '  \t', ' \t  ', ' \t\t']) {
      expect(parseYaml(`${indent}a: value\n`).rejected).toBe(1);
    }
    expect(parseYaml('a: "left\tright"\n')).toEqual({ rows: [['a', 'left\tright']], rejected: 0 });
    expect(parseYaml(toYaml([['a', 'left\tright']]))).toEqual({ rows: [['a', 'left\tright']], rejected: 0 });
  });

  it('keeps non-ASCII whitespace in plain YAML keys rather than treating it as indentation or padding', () => {
    const text = [
      'en:',
      '  \u00a0title: leading',
      '  title: ordinary',
      '  title\u00a0: trailing',
      '  \u2003wide: em space',
      '  \u00a0#label: literal hash',
      '  ---\u00a0: literal marker',
      '  ascii\t: separator',
    ].join('\n');
    expect(parseYaml(text, 'en')).toEqual({ rows: [
      ['\u00a0title', 'leading'], ['title', 'ordinary'], ['title\u00a0', 'trailing'], ['\u2003wide', 'em space'],
      ['\u00a0#label', 'literal hash'], ['---\u00a0', 'literal marker'], ['ascii', 'separator'],
    ], rejected: 0 });
    expect(parseYaml('\u00a0: literal key')).toEqual({ rows: [['\u00a0', 'literal key']], rejected: 0 });
    expect(parseYaml('\u00a0')).toEqual({ rows: [], rejected: 1 });
    expect(parseYaml('en:\n \t\u00a0invalid: tab\n', 'en').rejected).toBeGreaterThan(0);
  });

  it('rejects indented children of scalar leaves', () => {
    expect(parseYaml('a: leaf\n  b: child\n').rejected).toBe(1);
    expect(parseYaml('root:\n  a: leaf\n    b: child\n').rejected).toBe(1);
    expect(parseYaml('root:\n  a: first\n  b: second\noutside: third\n')).toEqual({ rows: [['root.a', 'first'], ['root.b', 'second'], ['outside', 'third']], rejected: 0 });
  });

  it('rejects duplicate sibling mapping names before merging distinct children', () => {
    for (const text of ['a:\n  x: first\na:\n  y: second\n', 'a: leaf\na:\n  x: child\n', 'a:\n  x: child\na: leaf\n', 'root:\n  a:\n    x: first\n  "a":\n    y: second\n']) {
      expect(parseYaml(text).rejected).toBeGreaterThan(0);
    }
    expect(parseYaml('a:\n  x: first\nb:\n  x: second\n')).toEqual({ rows: [['a.x', 'first'], ['b.x', 'second']], rejected: 0 });
  });

  it('rejects inconsistent sibling indentation without requiring two-space widths', () => {
    for (const text of ['root:\n    a: first\n  b: second\n', 'root:\n  nested:\n    a: first\n   b: second\n', '  a: first\nb: second\n']) {
      expect(parseYaml(text).rejected).toBeGreaterThan(0);
    }
    expect(parseYaml(' root:\n    a: first\n    b: second\n outside: third\n')).toEqual({ rows: [['root.a', 'first'], ['root.b', 'second'], ['outside', 'third']], rejected: 0 });
  });

  it('bounds nested export depth with complete flat fallback for deep dotted names', () => {
    const key = Array(102).fill('part').join('.');
    const rows: [string, string][] = [[key, 'deep'], ['normal.child', 'normal']];
    const out = toYaml(rows, 'en');
    expect(out).toContain('flat: a key exceeds 100 nested map levels');
    expect(out.split('\n').length).toBe(5);
    expect(parseYaml(out, 'en')).toEqual({ rows, rejected: 0 });
    expect(toYaml([[Array(101).fill('part').join('.'), 'boundary']], 'en')).not.toContain('(flat:');
  });

  it('rejects unsupported plain key tokens but preserves their quoted literal names', () => {
    for (const key of ['&anchor', '*alias', '!tag', '[a]', '{a}', '? complex']) {
      expect(parseYaml(`${key}: value\n`).rejected).toBeGreaterThan(0);
      expect(parseYaml(`${JSON.stringify(key)}: "value"\n`)).toEqual({ rows: [[key, 'value']], rejected: 0 });
    }
  });

  it('distinguishes document markers from ordinary key prefixes', () => {
    expect(parseYaml('---name: first\n...name: second\n---: third\n...: fourth\n')).toEqual({ rows: [['---name', 'first'], ['...name', 'second'], ['---', 'third'], ['...', 'fourth']], rejected: 0 });
    for (const marker of ['---', '...', '--- # comment', '... # comment', '--- value']) expect(parseYaml(`${marker}\n`).rejected).toBe(1);
  });

  it('accepts one explicitly delimited map and preserves literal marker text', () => {
    const rows = [['title', '  Padded  '], ['literal', '---']];
    const doc = '\uFEFF# catalog\r\n--- # start\r\nen:\r\n  title: "  Padded  "\r\n  literal: "---"\r\n...\t# end\r\n# trailing comment\r\n';
    expect(parseYaml(doc, 'en')).toEqual({ rows, rejected: 0 });
    expect(parseYaml('a: b\n... # end\n')).toEqual({ rows: [['a', 'b']], rejected: 0 });
    expect(parseYaml('---\nen: {}\n...\n', 'en')).toEqual({ rows: [], rejected: 0 });
  });

  it('accepts an explicit YAML 1.2 declaration before a single marked map', () => {
    const doc = '\uFEFF# comment\r\n%YAML 1.2 # version\r\n# preamble\r\n\r\n--- # begin\r\nen:\r\n  title: "  Exact  "\r\n  literal: |-\r\n    %YAML 1.2\r\n...\r\n';
    expect(parseYaml(doc,'en')).toEqual({rows:[['title','  Exact  '],['literal','%YAML 1.2']],rejected:0});
    expect(parseYaml('%YAML 1.2\n---\nen: {}\n...\n','en')).toEqual({rows:[],rejected:0});
  });

  it('rejects missing markers, repeated or misplaced declarations, and unsupported YAML directives atomically', () => {
    const files=['%YAML 1.2\na: b\n','%YAML 1.2\n','%YAML 1.2\n%YAML 1.2\n---\na: b\n',
      '%YAML 1.1\n---\na: b\n','%YAML 2.0\n---\na: b\n','%TAG !example! tag:example.invalid,2020:translations/\n---\na: b\n',
      '---\n%YAML 1.2\na: b\n','a: b\n%YAML 1.2\n---\nc: d\n','  %YAML 1.2\n---\na: b\n','%YAML 1.2#unseparated\n---\na: b\n'];
    for (const doc of files) expect(parseYaml(doc)).toEqual({rows:[],rejected:1,invalidDirective:true});
    expect(parseYaml('"%YAML 1.2": "directive-looking key"\n')).toEqual({rows:[['%YAML 1.2','directive-looking key']],rejected:0});
  });

  it('rejects misplaced, repeated, indented and inline document markers', () => {
    const badDocuments = ['a: b\n---\nc: d\n', '---\n---\na: b\n', 'a: b\n...\nc: d\n',
      'a: b\n...\n...\n', '...\na: b\n', '---\n...\n', '  ---\na: b\n', 'a: b\n  ...\n',
      '--- a: b\n', 'a: b\n... trailing\n', '---\n%YAML 1.2\na: b\n'];
    for (const doc of badDocuments) expect(parseYaml(doc).rejected).toBeGreaterThan(0);
  });

  it('ignores unsupported-looking tokens inside plain scalar comments only', () => {
    expect(parseYaml('a: first # &anchor\nb: second # *alias\nc: third # !tag\n')).toEqual({ rows: [['a', 'first'], ['b', 'second'], ['c', 'third']], rejected: 0 });
    expect(parseYaml('a: &anchor value # comment\n').rejected).toBe(1);
    expect(parseYaml('a: "literal # &anchor"\n')).toEqual({ rows: [['a', 'literal # &anchor']], rejected: 0 });
  });

  it('rejects mapping-like plain values but preserves literal quoted colons and URLs', () => {
    for (const value of ['inner: value', 'trailing:', 'inner:\tvalue']) expect(parseYaml(`a: ${value}\n`).rejected).toBe(1);
    expect(parseYaml('a: https://example.invalid/path\nb: a:b\nc: "inner: value"\nd: plain # comment: text\n')).toEqual({ rows: [['a', 'https://example.invalid/path'], ['b', 'a:b'], ['c', 'inner: value'], ['d', 'plain']], rejected: 0 });
  });

  it('keeps colons followed by non-ASCII typographic spaces inside plain YAML values', () => {
    const text = 'fr:\n  hour: Heure :\u00a012 h\n  stock: Disponibilité :\u202fen stock\n  morning: Heure :\u2003matin # translator note\n';
    expect(parseYaml(text,'fr')).toEqual({rows:[['hour','Heure :\u00a012 h'],['stock','Disponibilité :\u202fen stock'],['morning','Heure :\u2003matin']],rejected:0});
    expect(parseYaml('a: label:\u000bbad').rejected).toBe(1);
  });

  it('keeps literal colons in plain keys and requires a real mapping separator', () => {
    const text = [
      'en:',
      '  dialog:open:\tOpen dialog',
      '  https://example.invalid/help: Help',
      '  area:menu:',
      '    detail: Details',
      '  topic#tag: Literal hash',
      '  "quoted # tag: hint": Literal punctuation',
    ].join('\n');
    expect(parseYaml(text, 'en')).toEqual({ rows: [
      ['dialog:open', 'Open dialog'], ['https://example.invalid/help', 'Help'], ['area:menu.detail', 'Details'],
      ['topic#tag', 'Literal hash'], ['quoted # tag: hint', 'Literal punctuation'],
    ], rejected: 0 });
    expect(parseYaml('dialog:open').rejected).toBe(1);
    expect(parseYaml('dialog:open: first\n"dialog:open": duplicate').rejected).toBe(1);
  });

  it('accepts horizontal space before the separator after a quoted YAML key', () => {
    const text = '\"en\" :\n  \'button:save\' \t :   \"  Save  \"\n  \"  padded  \"\t: |-\n    exact line\n  \"parent\"  : # context\n    child: text\n';
    expect(parseYaml(text,'en')).toEqual({rows:[['button:save','  Save  '],['  padded  ','exact line'],['parent.child','text']],rejected:0});
  });

  it('does not accept comments or non-ASCII padding between a quoted YAML key and its colon', () => {
    for (const text of ['"ghost" # not a mapping: text', '"ghost"\u00a0: text', '"ghost" other: text', '"ghost" :text']) {
      expect(parseYaml(text)).toEqual({rows:[],rejected:1});
    }
    expect(parseYaml('same: first\n"same"    : duplicate').rejected).toBe(1);
  });

  it('does not mistake a colon in a YAML comment for a mapping separator', () => {
    for (const gap of [' ', '  ', '\t']) {
      expect(parseYaml(`dialog${gap}# translator note: allowed text`)).toEqual({ rows: [], rejected: 1 });
      expect(parseYaml(`dialog${gap}# translator note:\n  child: value`).rejected).toBeGreaterThan(0);
    }
    expect(parseYaml('dialog#label: value')).toEqual({ rows: [['dialog#label', 'value']], rejected: 0 });
  });

  it('treats comment-only values as map openings or rejected null leaves', () => {
    expect(parseYaml('root: # context\n  child: value\n')).toEqual({ rows: [['root.child', 'value']], rejected: 0 });
    expect(parseYaml('a: # no value\n').rejected).toBe(1);
    expect(parseYaml('a: "# literal"\n')).toEqual({ rows: [['a', '# literal']], rejected: 0 });
  });

  it('roundtrips losslessly', () => {
    const rows: [string, string][] = [
      ['home.title', 'Welcome "home"'],
      ['msg.multi', 'line1\nline2'],
      ['unicode', 'שלום 🌍'],
      ['empty', ''],
      ['deep.nested.key', 'v'],
    ];
    const back = parseYaml(toYaml(rows));
    expect(back.rejected).toBe(0);
    // Export sorts keys within each map level; compare order-insensitively.
    expect([...back.rows].sort()).toEqual([...rows].sort());
  });

  it('parses plain and single-quoted scalars, strips trailing comments', () => {
    const text = [
      '# comment',
      'plain: hello world # trailing',
      "single: 'it''s'",
      'c#tag: keeps the hash',
      '',
    ].join('\n');
    const back = parseYaml(text);
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual([['plain', 'hello world'], ['single', "it's"], ['c#tag', 'keeps the hash']]);
  });

  it('flattens nested maps with dot keys', () => {
    const back = parseYaml('en:\n  home:\n    title: Welcome\n');
    expect(back.rows).toEqual([['en.home.title', 'Welcome']]);
    expect(back.rejected).toBe(0);
  });

  it('reads literal block translations, preserving line breaks, padding and literal syntax', () => {
    const doc = ['---', 'en:', '  message: |+ # keep blanks', '', '    first  ', '      indented',
      '    # this is text', '    ---', '    &literal', '', '  next: sibling', '...'].join('\r\n');
    expect(parseYaml(doc,'en')).toEqual({rows:[['message','\nfirst  \n  indented\n# this is text\n---\n&literal\n\n'],['next','sibling']],rejected:0});
    expect(parseYaml('clip: |\r  one\r\rstrip: |-\r  two\r\rempty: |\r')).toEqual({rows:[['clip','one\n'],['strip','two'],['empty','']],rejected:0});
    expect(parseYaml('a: |\n  no newline')).toEqual({rows:[['a','no newline']],rejected:0});
  });

  it.each([['|',''],['|-',''],['|+','\n\n'],['>',''],['>-',''],['>+','\n\n']])(
    'ends a blank-only YAML %s block at a less indented comment', (mode,value) => {
      const doc=['en:', `  empty: ${mode}`, '', '      ', '    # separate comment', '  next: stable', ''].join('\n');
      expect(parseYaml(doc,'en')).toEqual({rows:[['empty',value],['next','stable']],rejected:0});
    },
  );

  it('keeps a hash at the inferred content indent and still rejects under-indented plain content', () => {
    const head='en:\n  empty: |+\n\n      \n';
    expect(parseYaml(head+'      # translation\n  next: stable\n','en')).toEqual({rows:[['empty','\n\n# translation\n'],['next','stable']],rejected:0});
    expect(parseYaml(head+'    not a comment\n  next: stable\n','en').rejected).toBeGreaterThan(0);
  });

  it('honors explicit literal block indentation and rejects ambiguous or unsupported blocks', () => {
    expect(parseYaml('a: |2-\n   leading\n  \ttab\nb: |+2\n   \n  last\n\n')).toEqual({rows:[['a',' leading\n\ttab'],['b',' \nlast\n\n']],rejected:0});
    for (const document of ['a: |\n    first\n   uncertain\n', 'a: |\n   \n  text\n', 'a: |2\n text\n',
      'a: |0\n  bad\n', 'a: |>\n  bad\n', 'a: |#unseparated\n  bad\n', 'a: |\n\tbad\n', '"a":|\n  bad\n']) {
      expect(parseYaml(document).rejected).toBeGreaterThan(0);
    }
  });

  it('folds only ordinary adjacent lines and keeps paragraph and indented-line breaks', () => {
    const body = ['en:', '  message: >-', '', '    First  ', '    line.', '', '    Paragraph.', '',
      '      in code  ', '    \talso in code', '', '    # literal line', '    ...', '  sibling: stays'].join('\r\n');
    expect(parseYaml(body,'en')).toEqual({ rows: [
      ['message','\nFirst   line.\nParagraph.\n\n  in code  \n\talso in code\n\n# literal line ...'], ['sibling','stays'],
    ], rejected: 0 });
  });

  it('uses folded block indentation and trailing-break rules without folding literal or quoted strings', () => {
    const body = 'strip: >2-\n  one\n  two\n\nclip: >\n  one\n  two\n\nkeep: >+2\n  one\n  two\n\nempty: >+\n\n' +
      'literal: |-\n  one\n  two\nquoted: "> not a block"\nfinal: >\n  no final\n  break';
    expect(parseYaml(body)).toEqual({rows: [['strip','one two'],['clip','one two\n'],['keep','one two\n\n'],['empty','\n'],
      ['literal','one\ntwo'],['quoted','> not a block'],['final','no final break']],rejected:0});
    expect(parseYaml('a: >2\n too little\n').rejected).toBeGreaterThan(0);
  });

  it('rejects lists, flow collections, anchors, aliases, tags and malformed block headers', () => {
    expect(parseYaml('a:\n  - item\n').rejected).toBe(2); // the list item AND the null leaf it orphaned
    expect(parseYaml('a: {b: c}\n').rejected).toBe(1);
    expect(parseYaml('a: &anc v\nb: *anc\n').rejected).toBe(2);
    expect(parseYaml('a: !!str v\n').rejected).toBe(1);
    expect(parseYaml('a: >0\n  block\n').rejected).toBe(2); // the block-scalar marker AND its orphan content line
  });

  it('rejects bare null leaves, duplicate keys and bad escapes', () => {
    expect(parseYaml('a:\nb: 1\n').rejected).toBe(1); // a is a null leaf
    expect(parseYaml('endnull:\n').rejected).toBe(1); // trailing bare key
    expect(parseYaml('a: 1\na: 2\n').rejected).toBe(1);
    expect(parseYaml('a: "bad \\q escape"\n').rejected).toBe(1);
    expect(parseYaml('a: "unterminated\n').rejected).toBe(1);
  });

  it('treats all leaf scalars as strings (no YAML typing)', () => {
    const back = parseYaml('t: true\nn: 123\nword: null\n');
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual([['t', 'true'], ['n', '123'], ['word', 'null']]);
  });

  it('strips a single locale root matching the target locale', () => {
    const { rows, rejected } = parseYaml('en:\n  hello: "Hi"\n  "a.b": dot\n', 'en');
    expect(rejected).toBe(0);
    expect(rows).toEqual([['hello', 'Hi'], ['a.b', 'dot']]);
  });

  it('rejects a single root naming a different locale (fail closed)', () => {
    const { rejected } = parseYaml('fr:\n  hello: "Bonjour"\n', 'en');
    expect(rejected).toBe(1);
  });

  it('keeps keys when a top-level leaf shares the file with the locale-shaped root', () => {
    const { rows, rejected } = parseYaml('en:\n  hello: "Hi"\ntop: leaf\n', 'en');
    expect(rejected).toBe(0);
    expect(rows).toEqual([['en.hello', 'Hi'], ['top', 'leaf']]);
  });

  it('keeps a quoted literal dotted key at top level (not a locale wrapper)', () => {
    const { rows, rejected } = parseYaml('"en.foo": literal\n', 'en');
    expect(rejected).toBe(0);
    expect(rows).toEqual([['en.foo', 'literal']]);
  });

  it('export wraps nested output in the locale root and roundtrips', () => {
    const out = toYaml([['yaml.title', 'My App']], 'he');
    expect(out).toBe('# open-locale export\nhe:\n  "yaml":\n    "title": "My App"\n');
    expect(parseYaml(out, 'he').rows).toEqual([['yaml.title', 'My App']]);
  });

  it('flat fallback with locale root roundtrips prefix-collision keys', () => {
    const rows: [string, string][] = [['a', 'x'], ['a.b', 'y']];
    const out = toYaml(rows, 'he');
    expect(out.startsWith('# open-locale export (flat: a key is a dot-prefix of another)\nhe:\n')).toBe(true);
    const back = parseYaml(out, 'he');
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual(rows);
  });
});
