import { parseAndroidXml, toAndroidXml } from './android-xml';

describe('Android plain string syntax', () => {
  it('rejects a bare CDATA closing token but preserves equivalent literal text', () => {
    const wrap = (value: string) => `<resources><string name="k">${value}</string></resources>`;
    const malformed = parseAndroidXml(wrap('before]]>after'));
    expect(malformed.rejected).toBe(1);
    expect(malformed.rows).toEqual([]);
    for (const value of ['before]]&gt;after','before]]<!-- separator -->>after','before<![CDATA[]]]]>&gt;after']) {
      const parsed = parseAndroidXml(wrap(value));
      expect(parsed.rejected).toBe(0);
      expect(parsed.rows).toEqual([['k','before]]>after']]);
    }
  });
  it('accepts explicit default flags without retaining format metadata', () => {
    const xml = '<resources><string name="plain" translatable="tr&#117;e" formatted="true">Hi %1$s</string>' +
      '<string name="empty" formatted="true"/><plurals name="count" translatable="true"><item quantity="other">Many</item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['plain', 'Hi %1$s'], ['empty', '']], plurals:[['count', {other:'Many'}]], rejected:0});
    const exported = toAndroidXml(parsed.rows, parsed.plurals);
    expect(exported).not.toMatch(/formatted=|translatable=/);
    expect(parseAndroidXml(exported)).toEqual(parsed);
  });
  it('keeps non-translatable plain strings and plurals out of writable rows', () => {
    const xml = '<resources><string name="saved" translatable="fal&#115;e">Ignored</string>' +
      '<string name="blank" translatable="false"/><plurals name="protected" translatable="false"><item quantity="other">Ignored</item></plurals>' +
      '<string name="active">Saved</string></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['active','Saved']], plurals:[], rejected:0,
      nonTranslatableKeys:['saved','blank','protected']});
  });
  it('accepts exactly the Android boolean spellings and XML edge whitespace', () => {
    const xml = '<resources><string name="label" translatable=" &#9;TR&#85;E " formatted=" True ">Label</string>' +
      '<string name="held" translatable=" &#9;Fals&#101;&#13; ">Not imported</string>' +
      '<item type="string" name="internal" translatable=" FALSE "/>' +
      '<plurals name="count" translatable=" True "><item quantity="other">Many</item></plurals>' +
      '<plurals name="fixed" translatable=" false "><item quantity="other">Internal</item></plurals></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['label','Label']],plurals:[['count',{other:'Many'}]],rejected:0,
      nonTranslatableKeys:['held','internal','fixed']});
  });
  it('counts nonformatted protected strings and typed strings without returning their values', () => {
    const xml = '<resources><string name="held" translatable="false" formatted="false">%s %d</string>' +
      '<item type="string" name="internal" translatable=" FALSE " formatted=" &#9;Fals&#101; "/>' +
      '<string name="active">Ready</string></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['active','Ready']],plurals:[],rejected:0,
      nonTranslatableKeys:['held','internal']});
  });
  it('validates protected content and preserves unsupported formatted mode errors', () => {
    for (const xml of [
      '<string name="k" translatable="false"><b>Unsupported</b></string>',
      '<string name="k" translatable="false" formatted="fAlSe">Invalid flag</string>',
      '<plurals name="p" translatable="false"><item quantity="other">A</item><item quantity="other">B</item></plurals>',
      '<string name="k" translatable="fAlSe"/>',
    ]) expect(parseAndroidXml(`<resources>${xml}</resources>`)).toEqual({rows:[], plurals:[], rejected:1});
  });
  it('rejects flags not faithfully expressible in a later export', () => {
    for (const xml of [
      '<string name="x" formatted="false"/>', '<string name="x" formatted=" Fals&#101; "/>',
      '<item type="string" name="x" translatable="true" formatted="false"/>',
      '<string name="x" formatted="tRuE"/>', '<string name="x" translatable="&#xA0;false&#xA0;"/>',
      '<string name="x" translatable="0"/>', '<string name="x" translatable=""/>',
      '<string name="x" translatable="true" translatable="true"/>',
    ]) expect(parseAndroidXml(`<resources>${xml}</resources>`)).toEqual({rows:[], plurals:[], rejected:1});
  });
  it('accepts Android tools:ignore on strings, plurals and items without changing their import semantics', () => {
    const xml='<resources xmlns:tools="http://schemas.android.com/tools" tools:ignore="MissingTranslation">' +
      '<string name="label" tools:ignore="MissingTranslation">Saved</string>' +
      '<plurals name="count" tools:ignore="MissingQuantity"><item quantity="one" tools:ignore="MissingTranslation">one</item>' +
      '<item quantity="other">many</item></plurals>' +
      '<string name="held" translatable="false" tools:ignore="MissingTranslation">Protected</string></resources>';
    const parsed=parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['label','Saved']], plurals:[['count',{one:'one',other:'many'}]], rejected:0,nonTranslatableKeys:['held']});
    expect(toAndroidXml(parsed.rows,parsed.plurals)).not.toContain('tools:');
  });
  it('rejects lint annotations without the Android tools binding and rejects other annotations', () => {
    const row='<string name="label">Saved</string>';
    const annotated='<string name="label" tools:ignore="MissingTranslation">Saved</string>';
    for (const text of [
      `<resources>${annotated}</resources>`,
      `<resources xmlns:tools="urn:unrelated">${annotated}</resources>`,
      `<resources tools:ignore="MissingTranslation">${row}</resources>`,
      `<resources xmlns:lint="urn:unrelated" lint:ignore="MissingTranslation">${row}</resources>`,
      `<resources xmlns:tools="http://schemas.android.com/tools">${annotated.replace('tools:ignore','tools:discard')}</resources>`,
      `<resources xmlns:tools="http://schemas.android.com/tools">${annotated.replace('tools:ignore','xmlns:tools="urn:unrelated" tools:ignore')}</resources>`,
    ]) expect(parseAndroidXml(text)).toEqual({rows:[],plurals:[],rejected:1});
  });
  it('recognizes a renamed Android tools prefix on every supported resource', () => {
    const xml='<resources xmlns:lint="http://schemas.android.com/tools" lint:ignore="MissingTranslation">' +
      '<string name="label" lint:ignore="MissingTranslation">Saved</string>' +
      '<plurals name="count" lint:ignore="MissingQuantity"><item quantity="other" lint:ignore="MissingTranslation">Many</item></plurals></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['label','Saved']],plurals:[['count',{other:'Many'}]],rejected:0});
  });
  it('accepts Android tools prefixes with an underscore or interior dot', () => {
    const xml = '<resources xmlns:_tooling="http://schemas.android.com/tools" ' +
      'xmlns:editor.lint="http://schemas.android.com/tools" _tooling:ignore="MissingTranslation">' +
      '<string name="label" _tooling:ignore="MissingTranslation">Ready</string>' +
      '<item name="typed" type="string" editor.lint:ignore="TypographyDashes">Go</item>' +
      '<plurals name="count" editor.lint:ignore="MissingQuantity"><item quantity="other" _tooling:ignore="TypographyDashes">Many</item></plurals></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['label','Ready'],['typed','Go']],plurals:[['count',{other:'Many'}]],rejected:0});
    for (const bad of [xml.replace('xmlns:_tooling="http://schemas.android.com/tools"','xmlns:_tooling="urn:other"'),
      xml.replace('_tooling:ignore="MissingTranslation">Ready','_tooling:discard="MissingTranslation">Ready'),
      xml.replace('_tooling:ignore="MissingTranslation">Ready','_tooling:ignore="MissingTranslation" editor.lint:ignore="TypographyDashes">Ready'),
    ]) expect(parseAndroidXml(bad).rejected).toBeGreaterThan(0);
  });
  it('honors tools bindings on individual resources and within one plural group', () => {
    const uri = 'http://schemas.android.com/tools';
    const group = `<plurals name="count" xmlns:group="${uri}" group:ignore="MissingQuantity">` +
      `<item quantity="one" group:ignore="Typos">One</item>` +
      `<item quantity="other" cell:ignore="Typos" xmlns:cell="${uri}">Many</item></plurals>`;
    const xml = `<resources xmlns:root="${uri}"><string name="label" here:ignore="Typos" xmlns:here="${uri}">Ready</string>` +
      `<item type="string" name="held" translatable="false" xmlns:local="${uri}" local:ignore="Typos"/>` +
      group + '<string name="next" root:ignore="Typos">Next</string></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['label','Ready'],['next','Next']],plurals:[['count',{one:'One',other:'Many'}]],
      rejected:0,nonTranslatableKeys:['held']});
    expect(toAndroidXml(parsed.rows,parsed.plurals)).not.toMatch(/xmlns|:ignore/);
    for (const invalid of [
      xml.replace('root:ignore="Typos">Next','here:ignore="Typos">Next'),
      xml.replace('root:ignore="Typos">Next','group:ignore="Typos">Next'),
      xml.replace('root:ignore="Typos">Next','cell:ignore="Typos">Next'),
      xml.replace('group:ignore="Typos">One','cell:ignore="Typos">One'),
      xml.replace(`xmlns:here="${uri}"`, 'xmlns:here="urn:other"'),
      xml.replace('here:ignore="Typos"', 'here:ignore="Typos" root:ignore="Typos"'),
      xml.replace('here:ignore="Typos"', 'here:ignore="Typos" xmlns="urn:other"'),
    ]) expect(parseAndroidXml(invalid).rejected).toBeGreaterThan(0);
  });
  it('normalizes XML plural quantities once, trimming only XML whitespace', () => {
    const catalog = (one: string, other: string) => `<resources><plurals name="count">` +
      `<item quantity="${one}">Single</item><item quantity="${other}">Many</item></plurals></resources>`;
    const parsed = parseAndroidXml(catalog(' &#9;o&#110;e&#13;&#10;', '&#x6F;ther '));
    expect(parsed).toEqual({ rows:[], plurals:[['count',{one:'Single',other:'Many'}]], rejected:0 });
    expect(toAndroidXml(parsed.rows, parsed.plurals)).toContain('<item quantity="one">Single</item>');
    for (const invalid of ['&#111;ne', '&amp;#111;ne', 'o&#32;ther', 'OTHER', '\u00a0other\u00a0', '\u2003other\u2003', '']) {
      expect(parseAndroidXml(catalog('one', invalid))).toEqual({ rows:[], plurals:[], rejected:1 });
    }
  });
  it('rejects duplicate lint annotations even when their prefixes differ', () => {
    const ns='xmlns:tools="http://schemas.android.com/tools" xmlns:lint="http://schemas.android.com/tools"';
    const duplicates='tools:ignore="MissingTranslation" lint:ignore="MissingQuantity"';
    const plain='<string name="label">Saved</string>';
    expect(parseAndroidXml(`<resources ${ns} ${duplicates}>${plain}</resources>`)).toEqual({rows:[],plurals:[],rejected:1});
    expect(parseAndroidXml(`<resources ${ns}><string name="label" ${duplicates}>Saved</string></resources>`))
      .toEqual({rows:[],plurals:[],rejected:1});
    expect(parseAndroidXml(`<resources ${ns}><string name="label" lint:discard="label">Saved</string></resources>`))
      .toEqual({rows:[],plurals:[],rejected:1});
  });
  it('accepts self-closing strings as explicit empty and parses quoted names', () => {
    const text = `<resources><string name='blank' /><string name = "quoted&#46;name">"  exact  "</string \t></resources>`;
    expect(parseAndroidXml(text)).toEqual({rows:[['blank', ''], ['quoted.name', '  exact  ']], plurals:[], rejected:0});
  });
  it('reads canonical Android resource names after decoding and trimming XML whitespace', () => {
    const xml = '<resources><string name="   settings.label  ">Ready</string>' +
      '<item type="string" name="&#9;label&#46;empty&#13;"/>' +
      '<item type="string" name=" &#9;label&#46;held " translatable="false">Internal</item>' +
      '<plurals name=" &#x63;ount "><item quantity="other">Many</item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['settings.label','Ready'],['label.empty','']],plurals:[['count',{other:'Many'}]],
      rejected:0,nonTranslatableKeys:['label.held']});
    for (const bad of [' ', '&#9;&#13;']) {
      expect(parseAndroidXml(`<resources><string name="${bad}">No key</string></resources>`))
        .toEqual({rows:[],plurals:[],rejected:1});
    }
  });
  it('accepts Android identifier characters but rejects names AAPT2 cannot compile', () => {
    const wrap = (name: string) => `<resources><string name="${name}">Value</string></resources>`;
    for (const good of ['_label','Name9','a.b-c','étiquette','שלום','e\u0301','名前']) {
      expect(parseAndroidXml(wrap(good))).toEqual({rows:[[good,'Value']],plurals:[],rejected:0});
    }
    for (const bad of ['9label','.label','-label','a/b','a:b','a&#32;b','a&quot;b','emoji😀','&amp;name','\u0301start','𐐀name','a\u200c']) {
      expect(parseAndroidXml(wrap(bad))).toEqual({rows:[],plurals:[],rejected:1});
    }
  });
  it('imports root item type=string shorthand as plain Android resources', () => {
    const xml = '<resources xmlns:lint="http://schemas.android.com/tools">' +
      '<item type="string" name="title" lint:ignore="Typography">Ready</item>' +
      '<string name="regular">Standard</string><item name="empty" type="str&#105;ng"/>' +
      '<item name="held" translatable="false" type="string">Internal</item>' +
      '<item name="snippet" type="string"><![CDATA[a < b]]></item>' +
      '<item type="color" name="accent">#000000</item></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['title','Ready'],['regular','Standard'],['empty',''],['snippet','a < b']],
      plurals:[], rejected:0, nonTranslatableKeys:['held']});
    expect(parseAndroidXml(toAndroidXml(parsed.rows)).rows).toEqual(parsed.rows);
  });
  it('imports whitespace-padded typed strings including protected, empty and CDATA items', () => {
    const xml = '<resources><item type=" string " name="label">Save</item>' +
      '<item type=" &#9;str&#105;ng&#13; " name="snippet"><![CDATA[Save &amp; close]]></item>' +
      '<item type="string\t" name="empty"/><item type=" string " name="held" translatable="false">Internal</item>' +
      '<item type="&#9;color " name="accent">#000000</item></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['label','Save'],['snippet','Save &amp; close'],['empty','']],plurals:[],
      rejected:0,nonTranslatableKeys:['held']});
  });
  it('rejects nested typed strings, ambiguous types and active references', () => {
    for (const row of ['<extension><item type="string" name="x">Not direct</item></extension>',
      '<item type="color" type="string" name="x">Ambiguous</item>', '<item type="string">Nameless</item>',
      '<item type="string" name="x"><b>Markup</b></item>', '<item name="x" type="string">@string/label</item>']) {
      const parsed = parseAndroidXml(`<resources>${row}</resources>`);
      expect(parsed.rows).toEqual([]);
      expect(parsed.rejected).toBe(1);
    }
  });
  it('fails closed rather than silently dropping Android typed plural resources', () => {
    const root = '<resources><string name="sibling">Ordinary</string>';
    for (const typed of ['<item type="plurals" name="p">@plurals/existing</item>',
      '<item type="plurals" name="p"><item quantity="other">Many</item></item>',
      '<item type="pl&#117;rals" name="p"/>',
      '<item type=" &#9;plur&#97;ls&#13; " name="p">@plurals/existing</item>',
      '<item name="p" translatable="false" type="plurals">@plurals/existing</item>']) {
      expect(parseAndroidXml(`${root}${typed}</resources>`)).toEqual({rows:[],plurals:[],rejected:1});
    }
    expect(parseAndroidXml(`${root}<item type="color" name="accent">#000000</item>` +
      '<plurals name="p"><item quantity="other">Many</item></plurals></resources>'))
      .toEqual({rows:[['sibling','Ordinary']],plurals:[['p',{other:'Many'}]],rejected:0});
  });
  it('escapes Android reference markers in plain and plural values without losing literal backslashes', () => {
    const rows: [string, string][] = [['alias', '@string/welcome'], ['theme', '?attr/title'], ['escaped', String.raw`\@literal \?literal`]];
    const plurals: [string, Record<string, string>][] = [['count', { other:'@string/count' }]];
    const xml = toAndroidXml(rows, plurals);
    expect(xml).toContain(String.raw`<string name="alias">\@string/welcome</string>`);
    expect(xml).toContain(String.raw`<string name="theme">\?attr/title</string>`);
    expect(xml).toContain(String.raw`<item quantity="other">\@string/count</item>`);
    expect(parseAndroidXml(xml)).toEqual({rows, plurals, rejected:0});
  });
  it('rejects active resource aliases, theme references and null markers instead of changing them to text', () => {
    for (const value of [' @string/title ', '@android:string/ok', '@*android:string/title', '@+id/title',
      '&#64;string/title', '?title', '?what now', '?android:attr/windowBackground', '@null', '@empty']) {
      expect(parseAndroidXml(`<resources><string name="alias">${value}</string></resources>`))
        .toEqual({rows:[],plurals:[],rejected:1,rejectedReferences:1});
      expect(parseAndroidXml(`<resources><plurals name="count"><item quantity="one">${value}</item></plurals></resources>`))
        .toEqual({rows:[],plurals:[],rejected:1,rejectedReferences:1});
    }
  });
  it('preserves literal markers and skips a resource alias already marked do not translate', () => {
    const xml=String.raw`<resources><string name="literal">"@string/title"</string><string name="theme">\?title</string>` +
      '<string name="handle">@hello</string><string name="separator">?</string><string name="mention">Hi @string/title</string>' +
      '<string name="protected" translatable="false">@string/title</string></resources>';
    expect(parseAndroidXml(xml)).toEqual({rows:[['literal','@string/title'],['theme','?title'],['handle','@hello'],
      ['separator','?'],['mention','Hi @string/title']], plurals:[], rejected:0, nonTranslatableKeys:['protected']});
  });
  it('roundtrips saved space padding and decodes full-value Android quoting', () => {
    const rows: [string, string][] = [['quote', '  she said "hi"  '], ['blank', '  '], ['normal', 'a b']];
    const xml = toAndroidXml(rows);
    expect(xml).toContain(String.raw`<string name="quote">"  she said \"hi\"  "</string>`);
    expect(xml).toContain('<string name="normal">a b</string>');
    expect(parseAndroidXml(xml).rows).toEqual(rows);
    expect(parseAndroidXml('<resources><string name="k">&quot;  exact  &quot;</string></resources>').rows).toEqual([['k', '  exact  ']]);
  });
  it('recognizes full-value Android quotes inside XML formatting whitespace', () => {
    const xml = '<resources><string name="padded">\n   "  Account settings  " \n</string>' +
      '<string name="reference">\t &quot;@string/padded&quot; \n</string>' +
      '<plurals name="results"><item quantity="one">\n  "  One result  "\t</item>' +
      '<item quantity="other">  "  More results  "  </item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({ rows: [['padded', '  Account settings  '], ['reference', '@string/padded']],
      plurals: [['results', { one:'  One result  ', other:'  More results  ' }]], rejected: 0 });
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
    expect(parseAndroidXml(String.raw`<resources><string name="quote"> \"literal\" </string></resources>`).rows)
      .toEqual([['quote', '"literal"']]);
  });

  it('collapses unquoted XML whitespace without collapsing Android escapes or Unicode spaces', () => {
    const xml = '<resources><string name="plain">  Account\n  settings &#32; today  </string>' +
      '<string name="escaped">  \\t  a\\u0020\\u0020b \\n  </string>' +
      '<string name="unicode"> \u00a0Open\u2003\u2003locale\u00a0 </string>' +
      '<string name="blank"> &#x20;\n\t </string>' +
      '<plurals name="results"><item quantity="other">  Many\t  results  </item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({ rows: [['plain', 'Account settings today'], ['escaped', '\t a  b \n'],
      ['unicode', '\u00a0Open\u2003\u2003locale\u00a0'], ['blank', '']],
      plurals: [['results', { other:'Many results' }]], rejected: 0 });
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });

  it('matches AAPT2 quote transitions inside text without discarding escaped quotes', () => {
    const xml = '<resources><string name="mixed">  first   &quot;  second  &quot;   third  </string>' +
      '<string name="empty_segments">  ""   alpha   ""  </string>' +
      '<string name="unclosed">  alpha "  b  </string>' +
      String.raw`<string name="escaped"> Word  "it's \"OK\""    today </string>` +
      '<plurals name="results"><item quantity="other">Many "  results  " today</item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({ rows: [['mixed','first   second   third'], ['empty_segments',' alpha '],
      ['unclosed','alpha   b'], ['escaped',`Word it's "OK" today`]],
      plurals:[['results',{other:'Many   results   today'}]], rejected:0 });
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });

  it('rejects unescaped ASCII apostrophes outside Android quotes after XML decoding', () => {
    for (const value of ["it's ready", 'it&apos;s ready', 'it&#39;s ready', `<![CDATA[it's ready]]>`, `"it"'s ready`]) {
      for (const row of [`<string name="title">${value}</string>`,
        `<string name="title" translatable="false">${value}</string>`,
        `<plurals name="count"><item quantity="other">${value}</item></plurals>`]) {
        expect(parseAndroidXml(`<resources>${row}</resources>`))
          .toEqual({rows:[], plurals:[], rejected:1, rejectedApostrophes:1});
      }
    }
    const valid = String.raw`<resources><string name="escaped">it\'s ready</string>` +
      String.raw`<string name="unicode">it\u0027s ready</string><string name="charset">it’s ready</string>` +
      `<plurals name="count"><item quantity="other">"many items' names"</item></plurals></resources>`;
    const parsed = parseAndroidXml(valid);
    expect(parsed).toEqual({rows:[['escaped',"it's ready"],['unicode',"it's ready"],['charset','it’s ready']],
      plurals:[['count',{other:"many items' names"}]], rejected:0});
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });

  it('matches Android literal escape fallback and preserves doubled literal backslashes', () => {
    const xml = String.raw`<resources><string name="spacing">\ edge\  space</string>` +
      String.raw`<string name="punctuation">go\! \😀</string><string name="tail">literal\</string>` +
      String.raw`<string name="doubled">literal\\</string><plurals name="count"><item quantity="other">two\  results</item></plurals></resources>`;
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['spacing',' edge  space'], ['punctuation','go! 😀'],
      ['tail','literal'], ['doubled','literal\\']], plurals:[['count',{other:'two  results'}]], rejected:0});
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });

  it('normalizes literal XML line endings before interpreting Android escapes', () => {
    const raw = '<resources><string name="k">"  a\r\nb\rc&#13;d\\nlast  "</string>' +
      '<plurals name="count"><item quantity="other">"a\rb&#xD;c"</item></plurals></resources>';
    const parsed = parseAndroidXml(raw);
    expect(parsed).toEqual({ rows: [['k', '  a\nb\nc\rd\nlast  ']], plurals: [['count', { other: 'a\nb\rc' }]], rejected: 0 });
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });
  it('decodes CDATA in plain strings and plural items as XML text before Android escapes', () => {
    const xml = '<resources><string name="k"><![CDATA[<&amp;\r\n</string>\\n]]>&#13;</string>' +
      '<plurals name="count"><item quantity="other"><![CDATA[&other; <item>]]></item></plurals></resources>';
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({rows:[['k','<&amp; </string>\n']],plurals:[['count',{other:'&other; <item>'}]],rejected:0});
    expect(parseAndroidXml(toAndroidXml(parsed.rows,parsed.plurals))).toEqual(parsed);
  });

  it('keeps CDATA scoped to direct resource text and does not permit unsupported structure', () => {
    for (const xml of ['<resources><![CDATA[<string name="x">no</string>]]></resources>',
      '<resources><string-array name="x"><item><![CDATA[no]]></item></string-array></resources>',
      '<resources><string name="x"><![CDATA[unfinished</string></resources>',
      '<!DOCTYPE resources><resources><string name="x"><![CDATA[no]]></string></resources>']) {
      expect(parseAndroidXml(xml)).toEqual({rows:[],plurals:[],rejected:1});
    }
    expect(parseAndroidXml('<resources><plurals name="x"><item quantity="unknown"><![CDATA[no]]></item></plurals></resources>'))
      .toEqual({rows:[],plurals:[],rejected:1});
  });

  it('preserves unknown named references as text rather than substituting an inherited property', () => {
    const xml = '<resources><string name="k">&constructor; &amp;</string>' +
      '<plurals name="c"><item quantity="other">&constructor;</item></plurals></resources>';
    expect(parseAndroidXml(xml)).toEqual({ rows: [['k', '&constructor; &']], plurals: [['c', {other:'&constructor;'}]], rejected: 0 });
  });
  it('decodes Android BMP Unicode escapes once in strings and plural forms', () => {
    const xml = String.raw`<resources><string name="plain">\u00e9 \u263A \u0041B \\u263A \u005cn</string><plurals name="count"><item quantity="other">\u03A9 items</item></plurals></resources>`;
    const parsed = parseAndroidXml(xml);
    expect(parsed).toEqual({ rows: [['plain', String.raw`é ☺ AB \u263A \n`]], plurals: [['count', { other: 'Ω items' }]], rejected: 0 });
    expect(parseAndroidXml(toAndroidXml(parsed.rows, parsed.plurals))).toEqual(parsed);
  });
  it('rejects malformed or unrepresentable Unicode escapes instead of writing replacement text', () => {
    for (const invalid of [String.raw`\uZZZZ`, String.raw`\u12`, String.raw`\u0000`, String.raw`\uD800`, String.raw`\uD83D\uDE00`]) {
      expect(parseAndroidXml(`<resources><string name="k">${invalid}</string></resources>`)).toEqual({ rows: [], plurals: [], rejected: 1 });
      expect(parseAndroidXml(`<resources><plurals name="k"><item quantity="other">${invalid}</item></plurals></resources>`)).toEqual({ rows: [], plurals: [], rejected: 1 });
    }
    expect(parseAndroidXml('<resources><string name="k">😀</string></resources>').rows).toEqual([['k', '😀']]);
  });
  it('exports carriage returns as references within quoted XML values', () => {
    const rows: [string, string][] = [['mixed', 'first\r\nsecond\rthird']];
    const plurals: [string, Record<string, string>][] = [['count', {other:'one\rtwo'}]];
    const xml = toAndroidXml(rows, plurals);
    expect(xml).toContain(String.raw`<string name="mixed">"first&#13;\nsecond&#13;third"</string>`);
    expect(xml).toContain('<item quantity="other">"one&#13;two"</item>');
    expect(xml).not.toContain('\r');
    expect(parseAndroidXml(xml)).toEqual({rows, plurals, rejected:0});
  });
  it('counts a nameless or unsupported self-closing string as rejected', () => {
    for (const node of ['<string/>', '<string name="k" name="other"/>', '<string name="k" translatable="unknown"/>']) {
      expect(parseAndroidXml(`<resources>${node}</resources>`)).toEqual({rows:[], plurals:[], rejected:1});
    }
  });
});

describe('Android plural syntax', () => {
  it('accepts a self-closing form and quoted names and quantities without trimming text', () => {
    const text = `<resources><plurals name = 'mail&#46;count'> <item quantity = 'one'>"  one  "</item \t><item quantity='other' /></plurals \n></resources>`;
    expect(parseAndroidXml(text)).toEqual({rows:[], plurals:[['mail.count', {one:'  one  ', other:''}]], rejected:0});
  });
  it('rejects empty groups, unknown or duplicate quantities and unsupported children', () => {
    for (const xml of [
      `<plurals name="count"/>`,
      `<plurals name="count"><item quantity="none"/></plurals>`,
      `<plurals name="count"><item quantity="other"/><item quantity="other">duplicate</item></plurals>`,
      `<plurals name="count"><note>unsupported</note><item quantity="other">value</item></plurals>`,
    ]) {
      expect(parseAndroidXml(`<resources>${xml}</resources>`)).toEqual({rows:[], plurals:[], rejected:1});
    }
  });
});

describe('Android resource document boundaries', () => {
  it('rejects stray, incomplete or nested string and plural boundaries', () => {
    const valid = '<string name="kept">Text</string><plurals name="count"><item quantity="other">Many</item></plurals>';
    for (const invalid of ['</string>', '</plurals>', '<string name="missing-end">Text',
      '<plurals name="missing-end"><item quantity="other">Many</item>',
      '<plurals name="nested"><plurals name="child"><item quantity="other">Many</item></plurals></plurals>']) {
      const result = parseAndroidXml(`<resources>${valid}${invalid}</resources>`);
      expect(result.rows).toEqual([]);
      expect(result.plurals).toEqual([]);
      expect(result.rejected).toBeGreaterThan(0);
    }
    const safe = '<string name="literal">&lt;/plurals&gt;</string><!-- </string> -->';
    expect(parseAndroidXml(`<resources>${valid}${safe}</resources>`)).toEqual({
      rows: [['kept', 'Text'], ['literal', '</plurals>']], plurals: [['count', {other: 'Many'}]], rejected: 0,
    });
  });

  it('does not read strings or plurals nested in a non-resource wrapper', () => {
    const valid = '<string name="kept">Text</string>';
    for (const nested of ['<string name="label">wrong</string>', '<plurals name="count"><item quantity="other">Many</item></plurals>']) {
      expect(parseAndroidXml(`<resources>${valid}<extension>${nested}</extension></resources>`))
        .toEqual({ rows: [], plurals: [], rejected: 1 });
    }
    expect(parseAndroidXml(`<resources><color name="ignored">#fff</color>${valid}</resources>`))
      .toEqual({ rows: [['kept', 'Text']], plurals: [], rejected: 0 });
  });

  it('reads only an unqualified Android resources envelope', () => {
    for (const ns of ['urn:other', 'urn&#58;other', 'http://schemas.android.com/tools']) {
      expect(parseAndroidXml(`<resources xmlns="${ns}"><string name="text">Not Android</string>` +
        '<item type="string" name="typed">Also not Android</item></resources>'))
        .toEqual({rows:[],plurals:[],rejected:1,rejectedNamespace:true});
    }
    expect(parseAndroidXml('<resources xmlns="urn:other"/>')).toEqual({rows:[],plurals:[],rejected:1,rejectedNamespace:true});
    expect(parseAndroidXml('<resources xmlns="" xmlns:ext="urn:other"><string name="text">Android</string>' +
      '<ext:string name="ignored">Not Android</ext:string></resources>'))
      .toEqual({rows:[['text','Android']],plurals:[],rejected:0});
  });
  it('requires a complete resources element before extracting strings or plurals', () => {
    const item = '<string name="label">text</string>';
    for (const xml of [`<resources>${item}`, `<other><resources>${item}</resources></other>`,
      `<resources>${item}</resources>${item}`, `<resources/>${item}`, `<resources>${item}<string-array/></resources>`]) {
      expect(parseAndroidXml(xml).rejected).toBe(1);
    }
    expect(parseAndroidXml(`<resources>${item}`).rows).toEqual([]);
    for (const xml of ['<resources/>', '<resources />', '<resources></resources>']) {
      expect(parseAndroidXml(xml)).toEqual({rows:[], plurals:[], rejected:0});
    }
    expect(parseAndroidXml(`\uFEFF<?xml version="1.0"?>\n<resources xmlns:tools="http://schemas.android.com/tools">${item}</resources>`))
      .toEqual({rows:[['label','text']], plurals:[], rejected:0});
  });
});

describe('Android XML comments', () => {
  it('does not parse disabled resources or a commented root', () => {
    expect(parseAndroidXml('<resources><!-- <string name="ghost">bad</string> --><string name="live">good</string></resources>')).toEqual({ rows: [['live', 'good']], plurals: [], rejected: 0 });
    expect(parseAndroidXml('<!-- <resources><string name="ghost">bad</string></resources> -->').rejected).toBeGreaterThan(0);
  });
  it('preserves escaped comment-like values and joins text around real comments', () => {
    const rows: [string, string][] = [['k', '<!-- literal -->']];
    expect(parseAndroidXml(toAndroidXml(rows)).rows).toEqual(rows);
    expect(parseAndroidXml('<resources><string name="k">a<!-- note -->b</string></resources>').rows).toEqual([['k', 'ab']]);
  });
  it('rejects unfinished comments and invalid double hyphens', () => {
    for (const text of ['<resources><!-- unfinished', '<resources><!-- bad -- text --></resources>']) expect(parseAndroidXml(text).rejected).toBeGreaterThan(0);
  });

  it('decodes numeric character references without double decoding', () => {
    const r = parseAndroidXml('<resources><string name="k&#x41;">a&#65;&#x20AC;&amp;#65;</string></resources>');
    expect(r.rows).toEqual([['kA', 'aA\u20ac&#65;']]);
    expect(r.rejected).toBe(0);
  });
  it('keeps unresolvable numeric references literal', () => {
    const r = parseAndroidXml('<resources><string name="count">&#0; &#x110000;</string></resources>');
    expect(r).toEqual({ rows: [['count', '&#0; &#x110000;']], plurals: [], rejected: 0 });
  });
});
