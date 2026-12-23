import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasAndroidNonPositionalSubstitutions, parseAndroidXml, toAndroidXml } from './android-xml';

const compiler = process.env.AAPT2_BIN;
const compilerSuite = compiler ? describe : describe.skip;
compilerSuite('Android export compiled with AAPT2', () => {
  it('agrees with compiled string syntax on unescaped, quoted and escaped reference markers', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-references-'));
    try {
      const values=join(root,'res','values'),out=join(root,'compiled');
      mkdirSync(values,{recursive:true}); mkdirSync(out);
      const file=join(values,'strings.xml');
      const resources = [
        ['title', 'Title'], ['alias', ' &#64;string/title '], ['theme', '?android:attr/windowBackground'],
        ['quoted', '"@string/title"'], ['escaped', String.raw`\?title`], ['null_value', '@null'], ['empty_value', '@empty'],
      ];
      const xml='<resources>'+resources.map(([key,val])=>`<string name="${key}">${val}</string>`).join('')+'</resources>';
      writeFileSync(file,xml);
      execFileSync(compiler!,['compile',file,'-o',out],{timeout:10_000});
      const table=execFileSync(compiler!,['dump','apc',join(out,'values_strings.arsc.flat')],{encoding:'utf8',timeout:10_000});
      expect(table).toMatch(/string\/alias\s+\(\) @string\/title src=/);
      expect(table).toMatch(/string\/theme\s+\(\) \?android:attr\/windowBackground src=/);
      expect(table).toMatch(/string\/quoted\s+\(\) "@string\/title" src=/);
      expect(table).toMatch(/string\/escaped\s+\(\) "\?title" src=/);
      expect(table).toMatch(/string\/null_value\s+\(\) @null src=/);
      expect(table).toMatch(/string\/empty_value\s+\(\) @empty src=/);
      expect(parseAndroidXml(xml)).toEqual({rows:[['title','Title'],['quoted','@string/title'],['escaped','?title']],
        plurals:[],rejected:4,rejectedReferences:4});
    } finally {
      rmSync(root,{recursive:true,force:true});
    }
  });
  it('reads the same Android values with lint annotations as AAPT2', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-lint-'));
    try {
      const values=join(root,'res','values'),out=join(root,'compiled');
      mkdirSync(values,{recursive:true}); mkdirSync(out);
      const file=join(values,'strings.xml');
      const xml = '<resources xmlns:lint="http://schemas.android.com/tools">' +
        '<string name="label" lint:ignore="MissingTranslation">One label</string>' +
        '<plurals name="photos" lint:ignore="MissingTranslation"><item quantity="one" lint:ignore="MissingTranslation">One photo</item>' +
        '<item quantity="other">Many photos</item></plurals></resources>';
      writeFileSync(file,xml);
      execFileSync(compiler!,['compile',file,'-o',out],{timeout:10_000});
      const table=execFileSync(compiler!,['dump','apc',join(out,'values_strings.arsc.flat')],{encoding:'utf8',timeout:10_000});
      expect(table).toMatch(/string\/label\s+\(\) "One label" src=/);
      expect(table).toContain('one="One photo"');
      expect(table).not.toContain('MissingTranslation');
      expect(parseAndroidXml(xml)).toEqual({rows:[['label','One label']],plurals:[['photos',{one:'One photo',other:'Many photos'}]],rejected:0});
    } finally {
      rmSync(root,{recursive:true,force:true});
    }
  });
  it('matches AAPT2 for tools bindings on strings, typed strings and plural groups or items', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-local-tools-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const file = join(values, 'strings.xml'), uri = 'http://schemas.android.com/tools';
      const xml = `<resources><string name="label" xmlns:lint="${uri}" lint:ignore="Typos">Ready</string>` +
        `<item type="string" name="typed" xmlns:_local="${uri}" _local:ignore="Typos">Go</item>` +
        `<plurals name="count" xmlns:group="${uri}"><item quantity="one" group:ignore="Typos">Photo</item>` +
        `<item quantity="other" xmlns:cell="${uri}" cell:ignore="Typos">Photos</item></plurals></resources>`;
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        {encoding:'utf8', timeout:10_000});
      const parsed = parseAndroidXml(xml);
      expect(parsed).toEqual({rows:[['label','Ready'],['typed','Go']],plurals:[['count',{one:'Photo',other:'Photos'}]],rejected:0});
      for (const [name, value] of parsed.rows) {
        expect(table.split(`string/${name}\n`)[1]?.trimStart().startsWith(`() "${value}" src=`)).toBe(true);
      }
      for (const [quantity, value] of Object.entries(parsed.plurals[0][1])) expect(table).toContain(`${quantity}="${value}"`);
      expect(table).not.toContain('Typos');
    } finally {
      rmSync(root, {recursive:true, force:true});
    }
  });
  it('matches AAPT2 on zero-padded XML character references in names, quantities and text', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-padded-refs-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources><string name="&#000000000108;abel">&#000000000000065; &#x00000000001F600;</string>' +
        '<plurals name="count"><item quantity="&#x00000000006F;ther">&#000000000000077;any</item></plurals></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        {encoding:'utf8', timeout:10_000});
      expect(table).toMatch(/string\/label\s+\(\) "A 😀" src=/);
      expect(table).toContain('other="Many"');
      expect(parseAndroidXml(xml)).toEqual({rows:[['label','A 😀']],plurals:[['count',{other:'Many'}]],rejected:0});
    } finally {
      rmSync(root, {recursive:true, force:true});
    }
  });
  it('accepts nonformatted protected strings and typed strings that compile with AAPT2', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-protected-format-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources><string name="held" translatable="false" formatted="false">%s %d</string>' +
        '<item name="fixed" type="string" translatable="false" formatted="false">100% off 20% off</item>' +
        '<string name="active">Ready</string></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000, stdio:'pipe'});
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        {encoding:'utf8', timeout:10_000});
      expect(table).toMatch(/string\/held\s+\(\) "%s %d" src=/);
      expect(table).toMatch(/string\/fixed\s+\(\) "100% off 20% off" src=/);
      expect(parseAndroidXml(xml)).toEqual({rows:[['active','Ready']],plurals:[],rejected:0,
        nonTranslatableKeys:['held','fixed']});
    } finally {
      rmSync(root, {recursive:true, force:true});
    }
  });
  it('matches the default AAPT2 positional check on emitted strings, not plural items', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-positional-'));
    try {
      const values = join(root,'res','values'), out = join(root,'compiled');
      mkdirSync(values,{recursive:true}); mkdirSync(out);
      const file = join(values,'strings.xml');
      const compile = (xml:string) => {
        writeFileSync(file,xml);
        execFileSync(compiler!,['compile',file,'-o',out],{timeout:10_000,stdio:'pipe'});
      };
      for (const value of ['%s %d','%1$s %d','%1$s %<s','%s %02d','%s %1$D']) {
        expect(() => compile(toAndroidXml([['format_test',value]]))).toThrow(/multiple substitutions/);
        expect(hasAndroidNonPositionalSubstitutions(value)).toBe(true);
      }
      for (const value of ['%1$s %2$-5d','%s %% %n','%Y/%m/%d','%s %<D','%1$s %02','😀 %s %% %']) {
        expect(() => compile(toAndroidXml([['format_test',value]]))).not.toThrow();
        expect(hasAndroidNonPositionalSubstitutions(value)).toBe(false);
      }
      expect(() => compile(toAndroidXml([], [['count',{other:'%s %d'}]]))).not.toThrow();
    } finally {
      rmSync(root,{recursive:true,force:true});
    }
  });
  it('matches AAPT2 whitespace handling in plain text and plurals', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-whitespace-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive: true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources><string name="plain">  Account\n settings &#32; today  </string>' +
        String.raw`<string name="escaped">  \t  a\u0020\u0020b  </string>` +
        '<string name="unicode"> \u00a0Open\u2003\u2003locale\u00a0 </string>' +
        '<plurals name="results"><item quantity="other">  Many\t  results  </item></plurals></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout: 10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding: 'utf8', timeout: 10_000 });
      const parsed = parseAndroidXml(xml);
      expect(parsed).toEqual({ rows: [['plain', 'Account settings today'], ['escaped', '\t a  b'],
        ['unicode', '\u00a0Open\u2003\u2003locale\u00a0']], plurals: [['results', { other:'Many results' }]], rejected: 0 });
      for (const [name, value] of parsed.rows) {
        expect(table.split(`string/${name}\n`)[1]?.trimStart().startsWith(`() "${value}" src=`)).toBe(true);
      }
      expect(table).toContain(`other="${parsed.plurals[0][1].other}"`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it('matches AAPT2 quote transitions inside string and plural values', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-quote-transitions-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive: true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources><string name="mixed">  first &quot;  second  &quot; third  </string>' +
        '<string name="empty_segments">  ""   alpha   ""  </string>' +
        '<string name="unclosed">  alpha "  b  </string>' +
        '<plurals name="results"><item quantity="other">Many "  results  " today</item></plurals></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      const parsed = parseAndroidXml(xml);
      expect(parsed).toEqual({ rows:[['mixed','first   second   third'], ['empty_segments',' alpha '],
        ['unclosed','alpha   b']], plurals:[['results',{other:'Many   results   today'}]], rejected:0 });
      for (const [name, value] of parsed.rows) {
        expect(table.split(`string/${name}\n`)[1]?.trimStart().startsWith(`() "${value}" src=`)).toBe(true);
      }
      expect(table).toContain(`other="${parsed.plurals[0][1].other}"`);
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('agrees with AAPT2 about escaped and unescaped ASCII apostrophes', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-apostrophe-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const compile = (xml: string) => {
        writeFileSync(file, xml);
        execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000, stdio:'pipe' });
      };
      const valid = String.raw`<resources><string name="escaped">it\'s ready</string>` +
        `<plurals name="count"><item quantity="other">"many items' names"</item></plurals></resources>`;
      compile(valid);
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      const parsed = parseAndroidXml(valid);
      expect(table).toContain(`() "${parsed.rows[0][1]}" src=`);
      expect(table).toContain(`other="${parsed.plurals[0][1].other}"`);
      for (const row of ['<string name="title">it&apos;s ready</string>',
        `<plurals name="count"><item quantity="other">items' names</item></plurals>`]) {
        const invalid = `<resources>${row}</resources>`;
        expect(() => compile(invalid)).toThrow(/unescaped apostrophe/);
        expect(parseAndroidXml(invalid).rejectedApostrophes).toBe(1);
      }
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('matches AAPT2 literal escapes, dangling backslashes and doubled backslashes', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-literal-escapes-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = String.raw`<resources><string name="spacing">\ edge\  space</string>` +
        String.raw`<string name="punctuation">go\! \😀</string><string name="tail">literal\</string>` +
        String.raw`<string name="doubled">literal\\</string><plurals name="count"><item quantity="other">two\  results</item></plurals></resources>`;
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      const parsed = parseAndroidXml(xml);
      expect(parsed).toEqual({rows:[['spacing',' edge  space'],['punctuation','go! 😀'],
        ['tail','literal'],['doubled','literal\\']], plurals:[['count',{other:'two  results'}]], rejected:0});
      for (const [name, value] of parsed.rows) {
        expect(table.split(`string/${name}\n`)[1]?.trimStart().startsWith(`() "${value}" src=`)).toBe(true);
      }
      expect(table).toContain(`other="${parsed.plurals[0][1].other}"`);
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('matches AAPT2 for direct typed string items, including empty and CDATA values', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-typed-strings-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources><item type="string" name="title">Ready</item><item name="blank" type="string"/>' +
        '<item name="held" type="string" translatable="false">Internal</item>' +
        '<item type="string" name="example"><![CDATA[a < b]]></item>' +
        '<item type=" &#9;str&#105;ng&#13; " name="padded"><![CDATA[Save &amp; close]]></item>' +
        '<item type="color" name="accent">#000000</item></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      const parsed = parseAndroidXml(xml);
      expect(parsed).toEqual({rows:[['title','Ready'],['blank',''],['example','a < b'],['padded','Save &amp; close']],plurals:[],rejected:0,nonTranslatableKeys:['held']});
      for (const [name, value] of parsed.rows) {
        expect(table.split(`string/${name}\n`)[1]?.trimStart().startsWith(`() "${value}" src=`)).toBe(true);
      }
      expect(table).toContain('color/accent');
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('does not confuse compiled typed plural items with quantity maps', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-typed-plurals-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const ordinary = '<plurals name="ordinary"><item quantity="other">Many</item></plurals>';
      const alias = '<item name="alias" type=" &#9;plur&#97;ls&#13; ">@plurals/ordinary</item>';
      const styled = '<item name="styled" type="plurals"><item quantity="other">Many</item></item>';
      writeFileSync(file, `<resources>${ordinary}${alias}${styled}</resources>`);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      expect(table).toMatch(/plurals\/ordinary\s+.*\(plurals\)/);
      expect(table).toMatch(/plurals\/alias\s+\(\) @plurals\/ordinary src=/);
      expect(table).toMatch(/plurals\/styled\s+\(\) \(styled string\) "Many"/);
      expect(parseAndroidXml(`<resources>${ordinary}</resources>`).plurals).toEqual([['ordinary',{other:'Many'}]]);
      for (const item of [alias, styled]) {
        expect(parseAndroidXml(`<resources>${ordinary}${item}</resources>`)).toEqual({rows:[],plurals:[],rejected:1});
      }
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('agrees with AAPT2 on Android resources roots and default namespaces', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-namespace-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const compile = (xml: string) => {
        writeFileSync(file, xml);
        execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000, stdio:'pipe' });
      };
      const accepted = '<resources xmlns="" xmlns:ext="urn:other"><string name="title">Ready</string>' +
        '<ext:string name="ignored">Not Android</ext:string></resources>';
      compile(accepted);
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      expect(table).toMatch(/string\/title\s+\(\) "Ready" src=/);
      expect(table).not.toContain('string/ignored');
      expect(parseAndroidXml(accepted)).toEqual({rows:[['title','Ready']],plurals:[],rejected:0});
      const foreign = '<resources xmlns="urn:other"><string name="title">Not Android</string></resources>';
      expect(() => compile(foreign)).toThrow(/root element must be <resources>/);
      expect(parseAndroidXml(foreign)).toEqual({rows:[],plurals:[],rejected:1,rejectedNamespace:true});
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('agrees with AAPT2 on Android tools prefixes containing underscores and periods', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-tools-prefix-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled');
      mkdirSync(values, { recursive:true }); mkdirSync(out);
      const file = join(values, 'strings.xml');
      const xml = '<resources xmlns:_tooling="http://schemas.android.com/tools" xmlns:editor.lint="http://schemas.android.com/tools">' +
        '<string name="label" _tooling:ignore="MissingTranslation">Ready</string>' +
        '<plurals name="count" editor.lint:ignore="MissingQuantity"><item quantity="other">Many</item></plurals></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], { timeout:10_000 });
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')],
        { encoding:'utf8', timeout:10_000 });
      expect(table).toMatch(/string\/label\s+\(\) "Ready" src=/);
      expect(table).toContain('other="Many"');
      expect(table).not.toContain('MissingTranslation');
      expect(parseAndroidXml(xml)).toEqual({rows:[['label','Ready']],plurals:[['count',{other:'Many'}]],rejected:0});
    } finally {
      rmSync(root, { recursive:true, force:true });
    }
  });
  it('matches AAPT2 on escaped and edge-padded plural quantities', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-quantity-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled'), file = join(values, 'strings.xml');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const catalog = (other: string) => '<resources><plurals name="messages">' +
        '<item quantity=" &#9;o&#110;e&#13;&#10; ">Single</item>' +
        `<item quantity="${other}">Many</item></plurals></resources>`;
      const xml = catalog(' &#x6F;ther ');
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')], {encoding:'utf8', timeout:10_000});
      expect(table).toContain('one="Single"');
      expect(table).toContain('other="Many"');
      expect(parseAndroidXml(xml)).toEqual({rows:[],plurals:[['messages',{one:'Single',other:'Many'}]],rejected:0});
      for (const bad of ['&#111;ne', 'o&#32;ther', '\u00a0other\u00a0', '&amp;#111;ther']) {
        const invalid = catalog(bad);
        writeFileSync(file, invalid);
        expect(() => execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000,stdio:'pipe'})).toThrow();
        expect(parseAndroidXml(invalid)).toEqual({rows:[],plurals:[],rejected:1});
      }
    } finally {
      rmSync(root, {recursive:true,force:true});
    }
  });
  it('accepts AAPT2 boolean flag spellings without importing protected text', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-boolean-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled'), file = join(values, 'strings.xml');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const xml = '<resources><string name="label" formatted=" &#9;TR&#85;E&#13; " translatable="True">Label %1$s</string>' +
        '<string name="fixed" translatable=" &#9;Fals&#101; ">%s then %s</string>' +
        '<item type="string" name="held" translatable=" FALSE ">Internal</item></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000});
      expect(parseAndroidXml(xml)).toEqual({rows:[['label','Label %1$s']],plurals:[],rejected:0,nonTranslatableKeys:['fixed','held']});
      const bad = '<resources><string name="label" formatted=" tRuE ">Label</string></resources>';
      writeFileSync(file, bad);
      expect(() => execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000,stdio:'pipe'})).toThrow();
      expect(parseAndroidXml(bad)).toEqual({rows:[],plurals:[],rejected:1});
    } finally {
      rmSync(root, {recursive:true,force:true});
    }
  });
  it('uses the canonical names written by AAPT2 for padded resource attributes', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-resource-names-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled'), file = join(values, 'strings.xml');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const xml = '<resources><string name=" label ">Save</string>' +
        '<item name="&#9;capt&#105;on&#13;" type="string">Text</item>' +
        '<plurals name=" &#x63;ount "><item quantity="other">Many</item></plurals></resources>';
      writeFileSync(file, xml);
      execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(out, 'values_strings.arsc.flat')], {encoding:'utf8',timeout:10_000});
      for (const entry of ['string/label','string/caption','plurals/count']) expect(table).toContain(entry);
      expect(parseAndroidXml(xml)).toEqual({rows:[['label','Save'],['caption','Text']],plurals:[['count',{other:'Many'}]],rejected:0});
      for (const invalid of ['<string name=" label ">A</string><string name="label">B</string>', '<string name="&#9; ">Missing name</string>']) {
        writeFileSync(file, `<resources>${invalid}</resources>`);
        expect(() => execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000,stdio:'pipe'})).toThrow();
      }
    } finally {
      rmSync(root, {recursive:true,force:true});
    }
  });
  it('matches AAPT2 on Unicode identifiers and invalid resource punctuation', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-name-grammar-'));
    try {
      const values = join(root, 'res', 'values'), out = join(root, 'compiled'), file = join(values, 'strings.xml');
      mkdirSync(values, {recursive:true}); mkdirSync(out);
      const wrap = (name:string) => `<resources><string name="${name}">Value</string></resources>`;
      const valid = ['_name','Name9','a.b-c','étiquette','שלום','e\u0301','名前'];
      const invalid = ['9name','.name','-name','a/b','a:b','a&#32;b','a&quot;b','emoji😀','&amp;name','\u0301start','𐐀name','a\u200c'];
      for (const name of valid) {
        writeFileSync(file, wrap(name));
        execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000,stdio:'pipe'});
      }
      for (const name of invalid) {
        writeFileSync(file, wrap(name));
        expect(() => execFileSync(compiler!, ['compile', file, '-o', out], {timeout:10_000,stdio:'pipe'})).toThrow();
      }
      expect(valid.every(name=>parseAndroidXml(wrap(name)).rejected===0)).toBe(true);
      expect(invalid.every(name=>parseAndroidXml(wrap(name)).rejected===1)).toBe(true);
    } finally {
      rmSync(root, {recursive:true,force:true});
    }
  });
  it('keeps reference markers literal and preserves spaces in compiled text', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-compiler-'));
    try {
      const values = join(root, 'res', 'values');
      const output = join(root, 'compiled');
      mkdirSync(values, {recursive:true});
      mkdirSync(output);
      const file = join(values, 'strings.xml');
      const exported = toAndroidXml([
        ['saved_literal', '@string/label'], ['saved_theme', '?attr/title'], ['label', '  preserve  these  '],
        ['mixed_breaks', 'first\r\nsecond\rthird'],
      ], [['count', {one:'  one  ', other:'  many  '}]]);
      const escaped = String.raw`<string name="unicode_escape">\u00e9 \u263A \u0041B \\u263A</string>`;
      const defaults = '<string name="explicit_defaults" translatable="true" formatted="true">Hi %1$s</string>' +
        '<string name="implicit_defaults">Hi %1$s</string>' +
        '<plurals name="explicit_count" translatable="true"><item quantity="other">Many explicit</item></plurals>' +
        '<plurals name="implicit_count"><item quantity="other">Many implicit</item></plurals>';
      const indented = '<string name="indented_quote">\n   "  Account settings  "\n</string>' +
        '<plurals name="indented_count"><item quantity="other">  "  More results  "  </item></plurals>';
      const input = exported.replace('</resources>', `${escaped}${defaults}${indented}</resources>`);
      writeFileSync(file, input);
      expect(parseAndroidXml(input).rows).toContainEqual(['unicode_escape', String.raw`é ☺ AB \u263A`]);
      expect(parseAndroidXml(input).rows).toContainEqual(['indented_quote', '  Account settings  ']);
      expect(parseAndroidXml(input).plurals).toContainEqual(['indented_count', {other: '  More results  '}]);
      execFileSync(compiler!, ['compile', file, '-o', output], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(output, 'values_strings.arsc.flat')], {encoding:'utf8', timeout:10_000});
      expect(table).toMatch(/string\/saved_literal\s+\(\) "@string\/label" src=/);
      expect(table).toMatch(/string\/saved_theme\s+\(\) "\?attr\/title" src=/);
      expect(table).toMatch(/string\/label\s+\(\) "  preserve  these  " src=/);
      expect(table).toContain('one="  one  "');
      expect(table).toContain('other="  many  "');
      expect(table).toMatch(/string\/explicit_defaults\s+\(\) "Hi %1\$s" src=/);
      expect(table).toMatch(/string\/implicit_defaults\s+\(\) "Hi %1\$s" src=/);
      expect(table).toContain('other="Many explicit"');
      expect(table).toContain('other="Many implicit"');
      expect(table).toMatch(/string\/indented_quote\s+\(\) "  Account settings  " src=/);
      expect(table).toContain('other="  More results  "');
      expect(table).toMatch(/string\/unicode_escape\s+\(\) "é ☺ AB \\u263A" src=/);
      expect(table).toMatch(/string\/mixed_breaks\s+\(\) "first\r\n +second\rthird" src=/);
    } finally {
      rmSync(root, {recursive:true, force:true});
    }
  });
});
