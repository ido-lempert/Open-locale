import { isXliff20UnitId, parseXliff, toXliff, toXliff20 } from './xliff';

describe('XLIFF 1.2 interchange', () => {
  it('rejects a bare CDATA closing token but preserves equivalent literal text', () => {
    const wrap = (value: string) => `<xliff><trans-unit id="k"><source>source</source><target>${value}</target></trans-unit></xliff>`;
    const malformed = parseXliff(wrap('before]]>after'));
    expect(malformed.rejected).toBe(1);
    expect(malformed.rows).toEqual([]);
    for (const value of ['before]]&gt;after','before]]<!-- separator -->>after','before<![CDATA[]]]]>&gt;after']) {
      const parsed = parseXliff(wrap(value));
      expect(parsed.rejected).toBe(0);
      expect(parsed.rows).toEqual([['k','before]]>after']]);
    }
  });
  it('accepts XML whitespace before closing brackets without trimming values', () => {
    const text = '<xliff><trans-unit id="k"><source>s</source \t><target>  saved  </target\n></trans-unit \r\n></xliff>';
    expect(parseXliff(text)).toEqual({ rows: [['k', '  saved  ']], rejected: 0, skipped: 0 });
  });

  it('normalizes raw XML line endings without changing referenced carriage returns', () => {
    const value = '  first\r\nsecond\rthird&#13;fourth&#xD;&#xA;last  ';
    const text = `<xliff><trans-unit id="k"><source>s</source><target>${value}</target></trans-unit></xliff>`;
    expect(parseXliff(text)).toEqual({ rows: [['k', '  first\nsecond\nthird\rfourth\r\nlast  ']], rejected: 0, skipped: 0 });
  });

  it('imports CDATA in direct source and target text without interpreting literal markup or entities', () => {
    const unit = '<trans-unit id="k"><source><![CDATA[Source <g>]]></source><target> &amp; <![CDATA[&amp;\r\n</target><group>]]> &#13;</target></trans-unit>';
    const expected = {rows:[['k',' & &amp;\n</target><group> \r']],rejected:0,skipped:0};
    expect(parseXliff(`<xliff>${unit}</xliff>`)).toEqual(expected);
    expect(parseXliff(`<xliff version="1.2"><file target-language="he"><body>${unit}</body></file></xliff>`,'he')).toEqual(expected);
    expect(parseXliff(toXliff(expected.rows.map(([key,value])=>[key,'source',value]),'en','he'),'he')).toEqual(expected);
  });

  it('keeps source-only units skipped and language checks and scope limits intact with CDATA', () => {
    const sourceOnly = '<trans-unit id="existing"><source><![CDATA[not a <target>]]></source></trans-unit>';
    expect(parseXliff(`<xliff>${sourceOnly}</xliff>`)).toEqual({rows:[],rejected:0,skipped:1});
    const unit = '<trans-unit id="k"><source>s</source><target xml:lang="en"><![CDATA[literal]]></target></trans-unit>';
    expect(parseXliff(`<xliff>${unit}</xliff>`,'he')).toEqual({rows:[],rejected:1,skipped:0,targetLanguageMismatch:'target'});
    for (const xml of [`<xliff><group>${unit}</group></xliff>`, `<xliff><![CDATA[ignored]]>${unit}</xliff>`,
      `<xliff><trans-unit id="k"><source>s</source><target><![CDATA[unfinished</target></trans-unit></xliff>`,
      `<!DOCTYPE xliff><xliff>${unit}</xliff>`]) {
      expect(parseXliff(xml)).toEqual({rows:[],rejected:1,skipped:0});
    }
  });

  it('imports empty inline placeholders as text and rejects every other inline construct', () => {
    const wrap = (source: string, target: string) => `<xliff><trans-unit id="k"><source>${source}</source><target>${target}</target></trans-unit></xliff>`;
    const value = 'Click <x id="1"/> then <ph id="2" ctype="image"/> now';
    expect(parseXliff(wrap('Click <x id="1"/>', value))).toEqual({rows:[['k', value]],rejected:0,skipped:0});
    expect(parseXliff(wrap('s','<x id="1" />')).rows).toEqual([['k','<x id="1" />']]);
    expect(parseXliff(wrap('s','a <g id="1">bold</g> b')).rows).toEqual([['k','a <g id="1">bold</g> b']]);
    expect(parseXliff(wrap('s','line <it id="3"/> break <it id="4" ctype="x" pos="close"/>')))
      .toEqual({rows:[['k','line <it id="3"/> break <it id="4" ctype="x" pos="close"/>']],rejected:0,skipped:0});
    for (const target of ['<it/>','<it id="3" pos="middle"/>','<it id="3">x</it>']) {
      expect(parseXliff(wrap('s', target))).toEqual({rows:[],rejected:1,skipped:0});
    }
    for (const target of ['<x id="1" crc="9"/>',
      '<x id="x"/>','<x id="1">content</x>','<bpt id="1" x="y">&lt;b&gt;</bpt>',
      '<mrk>no mtype</mrk>','<mrk mtype="x">open only','close only</mrk>',
      '<mrk mtype="x" comment="y">extra attribute</mrk>',
      '<g id="1">open only','close only</g>','<g ctype="x">no id</g>']) {
      expect(parseXliff(wrap('s', target))).toEqual({rows:[],rejected:1,skipped:0});
    }
    // Balanced <mrk> wrappers are translation text, and nest with <g>.
    const marked = 'A <mrk mtype="term">term</mrk> and <g id="1"><mrk mtype="x-qa">both</mrk></g> end';
    expect(parseXliff(wrap('s', marked))).toEqual({rows:[['k', marked]],rejected:0,skipped:0});
    expect(toXliff([['k', 's', marked]], 'en', 'he')).toContain(`<target>${marked}</target>`);
    // A placeholder outside source and target is not translation text.
    expect(parseXliff('<xliff><trans-unit id="k"><x id="1"/><source>s</source><target>t</target></trans-unit></xliff>'))
      .toEqual({rows:[],rejected:1,skipped:0});
  });

  it('keeps balanced group wrappers as text and escapes an unbalanced stored pair on export', () => {
    const stored = 'A <g id="1">bold <x id="1"/> inner</g> <g id="2"><g id="3">deep</g></g> end';
    expect(parseXliff(`<xliff><trans-unit id="k"><source>s</source><target>${stored}</target></trans-unit></xliff>`))
      .toEqual({rows:[['k',stored]],rejected:0,skipped:0});
    expect(parseXliff(toXliff([['k','s',stored]],'en','he'),'he')).toEqual({rows:[['k',stored]],rejected:0,skipped:0});
    const broken = 'A <g id="1">never closed <x id="2"/>';
    const out = toXliff([['k','s',broken]],'en','he');
    expect(out).toContain('<target>A &lt;g id="1"&gt;never closed <x id="2"/></target>');
    expect(parseXliff(out,'he')).toEqual({rows:[['k',broken]],rejected:0,skipped:0});
  });

  it('exports stored placeholders as markup and keeps other angle brackets escaped', () => {
    const stored = 'Tap <x id="1"/> <b>text</b> & more';
    const out = toXliff([['k','source <ph id="3"/>','Tap <x id="1"/> <b>text</b> & more']],'en','he');
    expect(out).toContain('<target>Tap <x id="1"/> &lt;b&gt;text&lt;/b&gt; &amp; more</target>');
    expect(out).toContain('<source>source <ph id="3"/></source>');
    expect(parseXliff(out,'he')).toEqual({rows:[['k',stored]],rejected:0,skipped:0});
  });

  it('declares whitespace preservation for saved pairs and source-only handoff text', () => {
    const source = ' \tBase\n line\r ';
    const target = '\t  Target\r\n line  ';
    const doc = toXliff([['pair', source, target], ['handoff', source, undefined]], 'en', 'fr');
    expect(doc).toMatch(/<file [^>]*\bxml:space="preserve"[^>]*>/);
    expect(doc).toContain('<source> \tBase\n line&#13; </source>');
    expect(doc).toContain('<target>\t  Target&#13;\n line  </target>');
    expect(parseXliff(doc, 'fr')).toEqual({rows:[['pair',target]],rejected:0,skipped:1});
  });

  it('omits missing targets but preserves explicitly empty targets', () => {
    const doc = toXliff([['missing', 'Base only', undefined], ['empty', 'Base for blank', '']], 'en', 'fr');
    expect(doc).toContain('<source>Base only</source>\n      </trans-unit>');
    expect(doc).toContain('<target></target>');
    expect(parseXliff(doc, 'fr')).toEqual({rows:[['empty','']], rejected:0, skipped:1});
  });

  it('reads only source and target from units with plain translator notes', () => {
    const text = '<xliff><file target-language="fr"><body>' +
      '<trans-unit id="k"><source>Source</source><target>  Bonjour  </target>' +
      '<note from="Translator &amp; reviewer" priority="2" xml:lang="en" annotates="target">Context &lt;title&gt; &#x2713;</note><note/>' +
      '</trans-unit><trans-unit id="missing"><source>s</source><note>Not a target</note></trans-unit>' +
      '<trans-unit id="protected" translate="no"><source>s</source><target>Ignore</target><note>Also ignored</note></trans-unit>' +
      '</body></file></xliff>';
    expect(parseXliff(text, 'fr')).toEqual({rows:[['k','  Bonjour  ']], rejected:0, skipped:1, nonTranslatableSkipped:1});
  });

  it('rejects unsupported content, attributes, or structure in notes instead of dropping it', () => {
    for (const note of [
      '<note><b>Formatting</b></note>', '<note>Not &defined;</note>', '<note from="a" from="b"/>',
      '<note xmlns="urn:other">Other dialect</note>', '<note>Unclosed', '</note>', '<note:annotation>Unsupported</note:annotation>',
      '<metadata><note>Not a direct note</note></metadata>', '<note><target>Not a translation</target></note>',
      '<note>Invalid ]]&gt; is literal, but ]]> is not XML text</note>',
    ]) {
      const doc = `<xliff><trans-unit id="k"><source>s</source><target>Do not write</target>${note}</trans-unit></xliff>`;
      expect(parseXliff(doc)).toEqual({rows:[], rejected:1, skipped:0});
    }
  });

  it('does not write units marked translate=no and counts them apart from missing targets', () => {
    const unit = (id: string, flag: string, target = '') => `<trans-unit id="${id}" ${flag}><source>s</source>${target}</trans-unit>`;
    const target = '<target>T</target>';
    const text = `<xliff>${unit('protect','translate="n&#111;"',target)}${unit('absent','translate="no"')}${unit('missing','translate="yes"')}${unit('apply','translate="yes"',target)}</xliff>`;
    expect(parseXliff(text)).toEqual({rows:[['apply','T']],rejected:0,skipped:1,nonTranslatableSkipped:2});
    expect(parseXliff(`<xliff>${unit('bad','translate="false"',target)}</xliff>`).rejected).toBe(1);
    expect(parseXliff(`<xliff>${unit('same','translate="no"',target)}${unit('same','',target)}</xliff>`).rejected).toBe(1);
  });

  it('decodes numeric character references in a single pass', () => {
    const doc = (id: string, t: string) => `<xliff><trans-unit id="${id}"><source>s</source><target>${t}</target></trans-unit></xliff>`;
    expect(parseXliff(doc('k&#x41;', 'a&#65;&#x20AC;&#10;b&#x1F600;'))).toEqual({ rows: [['kA', 'aA\u20ac\nb\u{1F600}']], rejected: 0, skipped: 0 });
    // &amp;#65; is the literal text "&#65;": no double decoding.
    expect(parseXliff(doc('k', '&amp;#65;')).rows).toEqual([['k', '&#65;']]);
  });

  it('rejects unsupported entities in unit ids source and target', () => {
    for (const raw of ['&custom;', '&#0;', '&#xD800;', '&#x110000;', '&#65', '&bare']) {
      for (const [id, source, target] of [[raw, 's', 't'], ['a', raw, 't'], ['a', 's', raw]]) expect(parseXliff(`<xliff><trans-unit id="${id}"><source>${source}</source><target>${target}</target></trans-unit></xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    const rows: [string, string][] = [['a&b', 'literal &custom; <ok>']];
    expect(parseXliff(toXliff(rows.map(([key, value]) => [key, value, value]), 'en', 'he'))).toEqual({ rows, rejected: 0, skipped: 0 });
  });

  it('rejects active DTD/entity declarations but ignores declarations in comments', () => {
    const doc = '<xliff><trans-unit id="real"><source>ok</source><target>ok</target></trans-unit></xliff>';
    for (const declaration of ['<!DOCTYPE xliff>', '<!ENTITY custom "value">', '<!doctype xliff>']) expect(parseXliff(declaration + doc)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    expect(parseXliff('<!-- <!DOCTYPE xliff> -->' + doc)).toEqual({ rows: [['real', 'ok']], rejected: 0, skipped: 0 });
  });

  it('ignores commented units and rejects malformed comments', () => {
    const real = '<trans-unit id="real"><source>ok</source><target>ok</target></trans-unit>';
    expect(parseXliff(`<xliff><!-- <trans-unit id="disabled"><source>phantom</source><target>phantom</target></trans-unit> -->${real}</xliff>`)).toEqual({ rows: [['real', 'ok']], rejected: 0, skipped: 0 });
    for (const comment of ['<!-- unfinished', '<!-- bad -- body -->', '<!-- bad --->', '-->']) expect(parseXliff(`<xliff>${real}${comment}</xliff>`).rejected).toBeGreaterThan(0);
  });

  it('confirms explicitly declared file target language against the import locale', () => {
    const document = (attrs: string) => `<xliff><file${attrs}><body><trans-unit id="k"><source>s</source><target>T</target></trans-unit></body></file></xliff>`;
    const good = { rows: [['k', 'T']], rejected: 0, skipped: 0 };
    expect(parseXliff(document(" target-language = 'PT&#45;br'"), 'pt-BR')).toEqual(good);
    expect(parseXliff(document(' source-language="en"'), 'pt-BR')).toEqual(good);
    expect(parseXliff(document(' target-language="pt"'), 'pt-BR')).toEqual({ rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'file' });
    expect(parseXliff(document(' target-language=""'), 'pt-BR')).toEqual({ rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'file' });
    expect(parseXliff(document(' target-language="pt-BR" target-language="fr"'), 'pt-BR').rejected).toBe(1);
  });

  it('confirms target xml:lang even when the file-level declaration matches', () => {
    const doc = (target: string, file = ' target-language="en"') => `<xliff><file${file}><body><trans-unit id="k"><source xml:lang="fr">S</source>${target}</trans-unit></body></file></xliff>`;
    const mismatch = { rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'target' };
    expect(parseXliff(doc('<target xml:lang="fr">T</target>'), 'en')).toEqual(mismatch);
    expect(parseXliff(doc('<target xml:lang="fr"/>', ''), 'en')).toEqual(mismatch);
    expect(parseXliff(doc('<target xml:lang="&#69;N">T</target>'), 'en').rows).toEqual([['k', 'T']]);
    expect(parseXliff(doc('<target xml:lang="">T</target>'), 'en').rows).toEqual([['k', 'T']]);
  });

  it('exports units with XML-escaped source and target', () => {
    const out = toXliff([['app.title', 'A & B <C>', 'say "hi"']], 'en', 'he');
    expect(out).toContain('<xliff version="1.2"');
    expect(out).toContain('source-language="en"');
    expect(out).toContain('target-language="he"');
    expect(out).toContain('<trans-unit id="app.title">');
    expect(out).toContain('<source>A &amp; B &lt;C&gt;</source>');
    expect(out).toContain('<target>say "hi"</target>');
  });

  it('escapes quotes and ampersands in the id attribute', () => {
    const out = toXliff([['a"b&c', '', 'v']], 'en', 'he');
    expect(out).toContain('id="a&quot;b&amp;c"');
  });

  it('exports attribute whitespace and carriage returns as XML character references', () => {
    const rows: [string, string][] = [['key\twith\nwhitespace\r', 'a\r\nb\rc']];
    const text = toXliff(rows.map(([key, value]) => [key, value, value]), 'en', 'he');
    expect(text).toContain('key&#9;with&#10;whitespace&#13;');
    expect(text).toContain('a&#13;\nb&#13;c');
    expect(parseXliff(text).rows).toEqual(rows);
  });

  it('roundtrips losslessly', () => {
    const rows: [string, string][] = [
      ['home.title', 'Welcome "home" & <all>'],
      ['msg.multi', 'line1\nline2'],
      ['unicode', 'שלום 🌍'],
      ['empty', ''],
    ];
    const back = parseXliff(toXliff(rows.map(([key, value]) => [key, value, value]), 'en', 'he'));
    expect(back.rejected).toBe(0);
    expect(back.skipped).toBe(0);
    expect(back.rows).toEqual(rows);
  });

  it('rejects inline markup outside the accepted inline subset', () => {
    const text = `<?xml version="1.0"?><xliff version="1.2"><file><body>
      <trans-unit id="a"><source>he<x id="1" crc="9"/>llo</source><target>x</target></trans-unit>
      <trans-unit id="b"><source>ok</source><target>va<x/>l</target></trans-unit>
    </body></file></xliff>`;
    const back = parseXliff(text);
    expect(back.rows).toEqual([]);
    expect(back.rejected).toBe(2);
  });

  it('reads nested groups with inherited translate settings and a unit override', () => {
    const unit = (id: string, flag = '') => `<trans-unit id="${id}" ${flag}><source>s</source><target><![CDATA[${id} <t>]]></target></trans-unit>`;
    const body = `<group id="outer" translate="no">${unit('blocked')}<group>${unit('override','translate="yes"')}${unit('still-blocked')}</group>` +
      `<group translate="yes">${unit('inner')}</group></group>${unit('outside')}`;
    expect(parseXliff(`<xliff><file><body>${body}</body></file></xliff>`)).toEqual({
      rows:[['override','override <t>'],['inner','inner <t>'],['outside','outside <t>']],rejected:0,skipped:0,nonTranslatableSkipped:2,
    });
  });
  it('accepts plain and CDATA notes before group children without changing inherited translation scope', () => {
    const unit = (key: string, flag = '') => `<trans-unit id="${key}" ${flag}><source>s</source><target>T</target>` +
      '<note><![CDATA[Unit remark: <target>not a target</target> & literal]]></note></trans-unit>';
    const xml = '<xliff><file><body><group id="menu" translate="no"><note>General &amp; plain</note>' +
      '<note from="Reviewer"><![CDATA[Group remark: <group> & literal]]></note>' +
      `${unit('protected')}<group translate="yes"><note/>${unit('editable')}</group></group></body></file></xliff>`;
    expect(parseXliff(xml)).toEqual({rows:[['editable','T']], rejected:0, skipped:0, nonTranslatableSkipped:1});
  });

  it('rejects group notes with real markup, invalid text, or unsupported placement', () => {
    const unit = '<trans-unit id="good"><source>s</source><target>Do not write</target></trans-unit>';
    for (const body of [
      `<group><note><b>Grouped note</b></note>${unit}</group>`,
      `<group><note>&unsupported;</note>${unit}</group>`,
      `<group>${unit}<note>After a child</note></group>`,
      `<group><group/><note>After a child group</note>${unit}</group>`,
      `<note>Not in a group</note><group>${unit}</group>`,
      `<group><other><note><![CDATA[Outside supported scope]]></note></other>${unit}</group>`,
    ]) {
      expect(parseXliff(`<xliff><file><body>${body}</body></file></xliff>`)).toEqual({rows:[],rejected:1,skipped:0});
    }
  });

  it('accepts group resource metadata without altering keys, whitespace, or inherited translation flags', () => {
    const unit = (id: string) => `<trans-unit id="${id}"><source>s</source><target>  Line one\n  Line two  </target></trans-unit>`;
    const text = '<xliff><file><body><group id="g" datatype="plaintext" xml:space="preserv&#101;" restype="menu" resname="Main &amp; settings" translate="no">' +
      `${unit('hold')}<group resname="Nested" xml:space="default" translate="yes">${unit('title')}</group></group></body></file></xliff>`;
    expect(parseXliff(text)).toEqual({rows:[['title','  Line one\n  Line two  ']],rejected:0,skipped:0,nonTranslatableSkipped:1});
  });

  const whitespaceScopes = ['xliff','file','body','group','trans-unit','source','target'];
  const withMode = (mode: string, scope: string) => {
    const open = (tag: string, attrs = '') => `<${tag}${attrs}${tag === scope ? ` xml:space="${mode}"` : ''}>`;
    return open('xliff')+open('file')+open('body')+open('group')+
      '<trans-unit id="sibling"><source>Base</source><target>Sibling</target></trans-unit>'+
      open('trans-unit',' id="k"')+open('source')+'Base</source>'+open('target')+'  Exact\n text  </target></trans-unit></group></body></file></xliff>';
  };
  it.each(whitespaceScopes)('validates xml:space on %s before accepting any sibling', scope => {
    expect(parseXliff(withMode('private-mode',scope))).toEqual({rows:[],rejected:1,skipped:0,invalidWhitespaceMode:true});
  });
  it.each(whitespaceScopes)('accepts both standard xml:space modes on %s without normalizing text', scope => {
    for (const mode of ['def&#97;ult','preserv&#101;']) {
      expect(parseXliff(withMode(mode,scope))).toEqual({rows:[['sibling','Sibling'],['k','  Exact\n text  ']],rejected:0,skipped:0});
    }
  });

  it('rejects malformed group resource metadata rather than partially accepting the document', () => {
    const unit = '<trans-unit id="title"><source>s</source><target>Do not save</target></trans-unit>';
    for (const attrs of ['resname="Broken &unknown;"','resname="first" resname="second"','maxbytes="40"']) {
      expect(parseXliff(`<xliff><file><body><group ${attrs}>${unit}</group></body></file></xliff>`)).toEqual({rows:[],rejected:1,skipped:0});
    }
  });

  it('rejects misplaced, unsupported or malformed groups without widening unit scope', () => {
    const unit = '<trans-unit id="k"><source>s</source><target>T</target></trans-unit>';
    for (const xml of [`<xliff><file><group>${unit}</group></file></xliff>`,
      `<xliff><file><body><group translate="maybe">${unit}</group></body></file></xliff>`,
      `<xliff><file><body><group><unknown>${unit}</unknown></group></body></file></xliff>`,
      `<xliff><file><body><group merged-trans="yes">${unit}</group></body></file></xliff>`,
      `<xliff><file><body><group xmlns="urn:foreign">${unit}</group></body></file></xliff>`,
      `<xliff><file><body>${unit}</body><group/></file></xliff>`,
      `<xliff><body><group>${unit}</group></body></xliff>`,
      `<xliff><file><body>${'<group>'.repeat(101)}${unit}${'</group>'.repeat(101)}</body></file></xliff>`,
      `<xliff><file><body><group>${unit}</body></file></xliff>`]) {
      expect(parseXliff(xml)).toEqual({rows:[],rejected:1,skipped:0});
    }
  });

  it('rejects alt-trans and duplicate or missing ids', () => {
    const alt = parseXliff('<xliff><file><body><trans-unit id="a"><source>s</source><target>t</target><alt-trans><target>u</target></alt-trans></trans-unit></body></file></xliff>');
    expect(alt.rows).toEqual([]);
    expect(alt.rejected).toBe(1);
    const dup = parseXliff('<xliff><file><body><trans-unit id="a"><source>s</source><target>1</target></trans-unit><trans-unit id="a"><source>s</source><target>2</target></trans-unit></body></file></xliff>');
    expect(dup.rows).toEqual([['a', '1']]);
    expect(dup.rejected).toBe(1);
    const noid = parseXliff('<xliff><file><body><trans-unit><source>s</source><target>t</target></trans-unit></body></file></xliff>');
    expect(noid.rows).toEqual([]);
    expect(noid.rejected).toBe(1);
  });

  it('rejects a later duplicate id even when the first unit had no target', () => {
    const back = parseXliff('<xliff><file><body><trans-unit id="a"><source>s</source></trans-unit><trans-unit id="a"><source>s</source><target>t</target></trans-unit></body></file></xliff>');
    expect(back.rows).toEqual([]);
    expect(back.skipped).toBe(1);
    expect(back.rejected).toBe(1);
  });

  it('skips units without a target instead of wiping the value', () => {
    const back = parseXliff('<xliff><file><body><trans-unit id="a"><source>only source</source></trans-unit><trans-unit id="b"><source>s</source><target>t</target></trans-unit></body></file></xliff>');
    expect(back.rows).toEqual([['b', 't']]);
    expect(back.skipped).toBe(1);
    expect(back.rejected).toBe(0);
  });

  it('reads text from a target with common XLIFF attributes without changing whitespace', () => {
    const doc = `<xliff><trans-unit id="term"><source xml:lang="en">Source</source><target state='translated' xml:lang="he" xml:space="preserve">  שלום &amp; ברוך  </target></trans-unit></xliff>`;
    expect(parseXliff(doc)).toEqual({ rows: [['term', '  שלום & ברוך  ']], rejected: 0, skipped: 0 });
  });

  it('imports exact plain target text when the target documents its last phase', () => {
    const text = '<xliff version="1.2"><file target-language="he"><header><phase-group><phase phase-name="copy&amp;review" process-name="review"/></phase-group></header><body>' +
      '<trans-unit id="term"><source>Source</source><target phase-name="copy&amp;review" xml:lang="he" state="final">  שלום &amp; ברוך  </target></trans-unit></body></file></xliff>';
    expect(parseXliff(text, 'he')).toEqual({ rows: [['term', '  שלום & ברוך  ']], rejected: 0, skipped: 0 });
  });

  it.each(['yes', 'no', '&#110;o'])('accepts the XLIFF equivalence annotation %s without changing target text', mode => {
    const doc = `<xliff><file target-language="he"><body><trans-unit id="term"><source>Source</source><target equiv-trans="${mode}">  Target &amp; exact  </target></trans-unit></body></file></xliff>`;
    expect(parseXliff(doc, 'he')).toEqual({ rows: [['term', '  Target & exact  ']], rejected: 0, skipped: 0 });
  });

  it.each(['', 'true', 'YES', ' no '])('rejects unsupported XLIFF equivalence annotation %j', mode => {
    const doc = `<xliff><trans-unit id="term"><source>Source</source><target equiv-trans="${mode}">Target</target></trans-unit></xliff>`;
    expect(parseXliff(doc)).toEqual({ rows: [], rejected: 1, skipped: 0, invalidEquivalenceMode: true });
  });

  it('uses unit IDs instead of target resource names, even when resource names repeat', () => {
    const doc = '<xliff><file target-language="he"><body>' +
      '<trans-unit id="menu.save"><source>S</source><target resname="Menu &amp; commands">  Save  </target></trans-unit>' +
      '<trans-unit id="menu.close"><source>S</source><target resname="Menu &amp; commands">  Close  </target></trans-unit>' +
      '</body></file></xliff>';
    expect(parseXliff(doc,'he')).toEqual({rows:[['menu.save','  Save  '],['menu.close','  Close  ']],rejected:0,skipped:0});
  });

  it('does not treat malformed, duplicate or unsupported targets as untranslated', () => {
    for (const target of ['<target state>t</target>', '<target state="translated">', '<target state="a" state="b">t</target>', '<target phase-name="copy" phase-name="review">t</target>', '<target resname="the-label" resname="other">t</target>', '<target custom="extra">t</target>', '<target>t</target><target>other</target>']) {
      expect(parseXliff(`<xliff><trans-unit id="term"><source>Source</source>${target}</trans-unit></xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('rejects wrapped source and target elements rather than lifting or skipping them', () => {
    for (const trans of ['<extension><source>Source</source></extension><target>Wrong</target>',
      '<source>Source</source><extension><target>Wrong</target></extension>', '<extension><source/></extension>']) {
      expect(parseXliff(`<xliff><trans-unit id="k">${trans}</trans-unit></xliff>`))
        .toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff('<xliff><trans-unit id="k"><source>s</source><target>&lt;extension&gt;</target></trans-unit></xliff>'))
      .toEqual({ rows: [['k', '<extension>']], rejected: 0, skipped: 0 });
  });

  it('uses the exact id attribute with either quote style and XML spacing', () => {
    const doc = `<xliff><trans-unit id = 'cart&#46;items' resname="ignored"><source>Source</source><target>Items</target></trans-unit></xliff>`;
    expect(parseXliff(doc)).toEqual({ rows: [['cart.items', 'Items']], rejected: 0, skipped: 0 });
  });

  it('rejects a missing, malformed or duplicate exact unit id', () => {
    for (const attrs of [`xml:id="missing"`, `id="first" id = 'second'`, `id="first" resname`]) {
      expect(parseXliff(`<xliff><trans-unit ${attrs}><source>Source</source><target>Items</target></trans-unit></xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('rejects an empty unit without consuming the next sibling', () => {
    const doc = '<xliff><trans-unit id="empty"/><trans-unit id="next"><source>s</source><target>t</target></trans-unit></xliff>';
    expect(parseXliff(doc)).toEqual({ rows: [['next', 't']], rejected: 1, skipped: 0 });
  });

  it('treats a self-closing source as explicit empty text, not as a missing source', () => {
    for (const source of ['<source></source>', '<source/>', '<source xml:lang="en" xml:space="preserve" />']) {
      const doc = `<xliff><trans-unit id="a">${source}<target>saved</target></trans-unit><trans-unit id="b">${source}</trans-unit></xliff>`;
      expect(parseXliff(doc)).toEqual({ rows: [['a', 'saved']], rejected: 0, skipped: 1 });
    }
    for (const source of ['', '<source unknown="extra"/>', '<source/ ><source/>']) {
      const doc = `<xliff><trans-unit id="a">${source}<target>saved</target></trans-unit></xliff>`;
      expect(parseXliff(doc)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts a self-closing target as an empty value', () => {
    const back = parseXliff('<xliff><file><body><trans-unit id="a"><source>s</source><target/></trans-unit></body></file></xliff>');
    expect(back.rows).toEqual([['a', '']]);
  });

  it('imports multiple direct file sections only when they can share one locale and key scope', () => {
    const file = (id: string, value: string, locale = 'en') => `<file target-language="${locale}"><body><trans-unit id="${id}"><source>s</source><target>${value}</target></trans-unit></body></file>`;
    const english = file('title','Welcome');
    const another = file('subtitle','Help','EN');
    const french = file('subtitle','Bonjour','fr');
    const wrap = (body: string) => `<xliff version="1.2">${body}</xliff>`;
    expect(parseXliff(wrap(english+another),'en')).toEqual({rows:[['title','Welcome'],['subtitle','Help']],rejected:0,skipped:0});
    expect(parseXliff(wrap(english+french),'en')).toEqual({rows:[],rejected:1,skipped:0,targetLanguageMismatch:'file'});
    expect(parseXliff(wrap(english+french))).toEqual({rows:[],rejected:1,skipped:0,targetLanguageMismatch:'file'});
    expect(parseXliff(wrap(`${english}<!-- ${french} -->`))).toEqual({ rows: [['title','Welcome']], rejected:0, skipped:0 });
    expect(parseXliff(wrap(english+file('titl&#101;','Duplicate')),'en').rejected).toBe(1);
    for(const body of [`${english}<wrapper>${another}</wrapper>`, `${english}<trans-unit id="stray"><source>s</source><target>no</target></trans-unit>${another}`, `${english}${another.slice(0,-7)}`]) {
      expect(parseXliff(wrap(body),'en')).toEqual({rows:[],rejected:1,skipped:0});
    }
  });

  it('exports XLIFF 2.0 in the shape its own reader accepts', () => {
    const rows: [string, string, string | undefined][] = [['a.title', 'Base & <text>', 'Target'], ['a.empty', 'Base', ''], ['a.handoff', 'Base only', undefined]];
    const out = toXliff20(rows, 'en', 'he');
    expect(out).toContain('<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">');
    expect(out).toContain('<unit id="a.title">');
    expect(out).toContain('<source>Base &amp; &lt;text&gt;</source>');
    expect(out).toContain('<target></target>');
    // A handoff unit keeps its source and no target, exactly like the 1.2 export.
    expect(out).toContain('<unit id="a.handoff">');
    expect(parseXliff(out, 'he')).toEqual({rows:[['a.title','Target'],['a.empty','']],rejected:0,skipped:1});
    const tagged = toXliff20([['a.tags','s','Tap <x id="1"/> here']], 'en', 'he');
    expect(tagged).toContain('<target>Tap &lt;x id="1"/&gt; here</target>');
    expect(parseXliff(tagged, 'he')).toEqual({rows:[['a.tags','Tap <x id="1"/> here']],rejected:0,skipped:0});
  });

  it('exports an empty XLIFF 2.0 catalog without synthetic translation units', () => {
    const text = toXliff20([], 'en', 'he');
    expect(text).toMatch(/<file id="open-locale">\s*<group id="empty"\/>\s*<\/file>/);
    expect(text).not.toContain('<unit');
    expect(parseXliff(text, 'he')).toEqual({ rows: [], rejected: 0, skipped: 0 });
  });

  it('does not treat a key that would change under XLIFF 2.0 ID normalization as a valid unit ID', () => {
    expect(['menu.title','תפריט.save','12','scope:key'].every(isXliff20UnitId)).toBe(true);
    expect(['', ' leading', 'two words', 'line\n', 'a/b', 'a&b'].some(isXliff20UnitId)).toBe(false);
  });

  it('imports the XLIFF 2.0 subset and refuses everything outside it', () => {
    const doc = (body: string, root = 'version="2.0" srcLang="en" trgLang="he"') =>
      `<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" ${root}><file id="f">${body}</file></xliff>`;
    const unit = (id: string, target = '<target>Target</target>', extra = '') =>
      `<unit id="${id}">${extra}<segment><source>Source</source>${target}</segment></unit>`;
    expect(parseXliff(doc(unit('a') + unit('b', '<target/>')), 'he')).toEqual({rows:[['a','Target'],['b','']],rejected:0,skipped:0});
    expect(parseXliff(doc(unit('a', '<target><![CDATA[cdata & text]]></target>')), 'he')).toEqual({rows:[['a','cdata & text']],rejected:0,skipped:0});
    expect(parseXliff(`<xliff version="2.0" srcLang="en"><file id="f">${unit('a')}</file></xliff>`,'he')).toEqual({rows:[['a','Target']],rejected:0,skipped:0});
    expect(parseXliff(doc(unit('a')), 'fr')).toEqual({rows:[],rejected:1,skipped:0,targetLanguageMismatch:'file'});
    expect(parseXliff(doc(unit('a') + '<unit id="b"><segment><source>Source</source></segment></unit>'), 'he'))
      .toEqual({rows:[['a','Target']],rejected:0,skipped:1});
    const refused = [
      doc(unit('a'), 'version="2.0" srcLang="en" trgLang="he" foo="1"'),
      doc(unit('a'), 'version="2.0" trgLang="he"'),
      `<xliff version="2.0" srcLang="en"><file>${unit('a')}</file></xliff>`,
      doc(`<unit><segment><source>Source</source><target>Target</target></segment></unit>`),
      doc(unit('a') + unit('a')),
      doc(`<unit id="a"><segment><source>Source</source><target>Target</target></segment><segment><source>Source</source><target>Other</target></segment></unit>`),
      doc(`<unit id="a"><notes><note><b>n</b></note></notes><segment><source>Source</source><target>Target</target></segment></unit>`),
      doc(`<unit id="a"><segment><source>Source</source><target>Target</target></segment><ignorable><source>i</source></ignorable></unit>`),
      doc(`<unit id="a" unknown="x"><segment><source>Source</source><target>Target</target></segment></unit>`),
      doc(`<unit id="a"><segment xml:space="preserve"><source>Source</source><target>Target</target></segment></unit>`),
      doc(unit('a', '<target>Tap <ph id="1" dataRef="d1"/> here</target>')),
      doc(unit('a', '<target>Tap <pc id="1" dataRef="d1">code</pc> here</target>')),
      doc(unit('a', '<target>Open <pc id="1">never closed</target>')),
      doc(unit('a', '<target>a <sc id="1"/> b</target>')),
      doc(unit('a', '<target>a <sc id="1"/> b <ec startRef="2"/></target>')),
      doc(unit('a', '<target>Target</target>') + '<notes><note>file note</note></notes>'),
      `<xliff version="2.0" srcLang="en"><file id="f">${unit('a')}<extra/></file></xliff>`,
    ];
    for (const text of refused) expect(parseXliff(text)).toEqual({rows:[],rejected:1,skipped:0});
    // Inline codes without a data reference are kept as markup and written back.
    const coded = 'Tap <ph id="1"/> <pc id="2">bold</pc> <sc id="3"/>here<ec startRef="3"/>';
    expect(parseXliff(doc(unit('a', `<target>${coded}</target>`)), 'he')).toEqual({rows:[['a', coded]], rejected:0, skipped:0});
    const exported20 = toXliff20([['a', 'Source', coded]], 'en', 'he');
    expect(exported20).toContain(`<target>${coded}</target>`);
    expect(parseXliff(exported20, 'he')).toEqual({rows:[['a', coded]], rejected:0, skipped:0});
  });

  const annotated20 = (location: string, attr: string, value: string) => {
    const text = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f"><unit id="earlier"><segment><source>a</source><target>first</target></segment></unit>' +
      '<unit id="key"><segment><source>source</source><target> \t kept\r\n &#13; </target></segment></unit></file></xliff>';
    const attribute = ` ${attr}="${value}"`;
    switch (location) {
      case 'root': return text.replace('<xliff ', `<xliff${attribute} `);
      case 'file': return text.replace('<file ', `<file${attribute} `);
      case 'unit': return text.replace('<unit id="key">', `<unit id="key"${attribute}>`);
      case 'source': return text.replace('<source>source', `<source${attribute}>source`);
      case 'target': return text.replace('<target> \t', `<target${attribute}> \t`);
      default: throw new Error(`Unsupported test location: ${location}`);
    }
  };

  it('accepts standard XLIFF 2.0 whitespace annotations without trimming text', () => {
    for (const location of ['root','file','unit','source','target']) {
      for (const mode of ['preserve','default','pre&#115;erve']) {
        expect(parseXliff(annotated20(location,'xml:space',mode), 'he')).toEqual({
          rows: [['earlier','first'],['key',' \t kept\n \r ']], rejected: 0, skipped: 0,
        });
      }
    }
  });

  it('rejects an unsupported XLIFF 2.0 whitespace mode without returning siblings', () => {
    for (const location of ['root','file','unit','source','target']) {
      expect(parseXliff(annotated20(location,'xml:space','strip'), 'he')).toEqual({
        rows: [], rejected: 1, skipped: 0, invalidWhitespaceMode: true,
      });
    }
  });

  it('confirms explicit 2.0 source and target languages without changing stored values', () => {
    const text = annotated20('target','xml:lang','h&#101;').replace('<source>source','<source xml:lang="EN">source');
    expect(parseXliff(text,'he')).toEqual({ rows: [['earlier','first'],['key',' \t kept\n \r ']], rejected: 0, skipped: 0 });
    expect(parseXliff(text.replace('xml:lang="EN"','xml:lang="fr"'),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    expect(parseXliff(text.replace(' trgLang="he"',''),'he').rejected).toBe(0); // legacy omitted trgLang
    const mismatch = text.replace('xml:lang="h&#101;"','xml:lang="fr"');
    for (const locale of ['he',undefined]) {
      expect(parseXliff(mismatch,locale)).toEqual({ rows: [], rejected: 1, skipped: 0, targetLanguageMismatch: 'target' });
    }
  });

  const protectedUnit20 = (id: string, mode = '', target = '<target>new text</target>') =>
    `<unit id="${id}"${mode ? ` translate="${mode}"` : ''}><segment><source>source</source>${target}</segment></unit>`;
  const protectedDoc20 = (files: string) =>
    `<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">${files}</xliff>`;

  it('honors inherited XLIFF 2.0 translation protection and explicit unit overrides', () => {
    const protectedFile = `<file id="protected" translate="n&#111;">${protectedUnit20('inherited')}${protectedUnit20('protected-source','','')}` +
      `${protectedUnit20('override','yes')}</file>`;
    const normalFile = `<file id="normal">${protectedUnit20('protected','no')}${protectedUnit20('normal')}${protectedUnit20('source-only','','')}</file>`;
    expect(parseXliff(protectedDoc20(protectedFile + normalFile), 'he')).toEqual({
      rows: [['override','new text'],['normal','new text']], rejected: 0, skipped: 1, nonTranslatableSkipped: 3,
    });
  });

  it('still validates protected XLIFF 2.0 units and rejects a malformed catalog without earlier siblings', () => {
    const okay = protectedUnit20('x');
    for (const bad of [
      `<file id="bad" translate="NO">${protectedUnit20('b')}</file>`,
      `<file id="bad">${protectedUnit20('b','sometimes')}</file>`,
      `<file id="bad" translate="no">${protectedUnit20('b','','<target><ph id="1" dataRef="missing"/></target>')}</file>`,
      `<file id="bad" translate="no">${protectedUnit20('x')}</file>`,
      `<file id="bad" translate="no">${protectedUnit20('b','','<target xml:lang="fr"/>')}</file>`,
    ]) {
      const found = parseXliff(protectedDoc20(`<file id="okay">${okay}</file>` + bad), 'he');
      expect(found).toMatchObject({ rows: [], rejected: 1, skipped: 0 });
      expect(found.nonTranslatableSkipped).toBeUndefined();
    }
  });

  it('reads nested XLIFF 2.0 groups without renaming keys and inherits the nearest translate mode', () => {
    const first = '<file id="f"><group id="outer" name="UI screens" translate="no" xml:space="preserve">' +
      protectedUnit20('hidden') + '<group id="same"/><group id="inner" translate="yes">' + protectedUnit20('same') +
      protectedUnit20('own-no','no') + '</group>' + protectedUnit20('also-hidden') + '</group>' +
      protectedUnit20('after') + '</file>';
    const second = '<file id="other"><group id="outer">' + protectedUnit20('other-file') + '</group></file>';
    expect(parseXliff(protectedDoc20(first + second),'he')).toEqual({
      rows: [['same','new text'],['after','new text'],['other-file','new text']], rejected: 0, skipped: 0, nonTranslatableSkipped: 3,
    });
  });

  it('recognizes direct XLIFF 2.0 original-data and target CDATA in a grouped unit', () => {
    const grouped = '<file id="f"><group id="one"><group id="two"><unit id="x">' +
      '<originalData><data id="d1"><![CDATA[<x>]]></data></originalData><segment><source>Tap</source>' +
      '<target><![CDATA[Before <x> ]]><ph id="1" dataRef="d1"/></target></segment></unit></group></group></file>';
    expect(parseXliff(protectedDoc20(grouped),'he')).toEqual({
      rows: [['x','Before <x> <ph id="1" equiv="&lt;x&gt;"/>']], rejected: 0, skipped: 0,
    });
  });

  it('rejects duplicate, hidden, invalid or overly deep XLIFF 2.0 groups before returning any unit', () => {
    const good = protectedUnit20('good');
    for (const bad of [
      '<group/>', '<group id=""/>', '<group id="x" translate="maybe"/>', '<group id="x" type="ignored"/>',
      '<group id="x"/><group id="&#120;"/>', '<group id="x"><notes/></group>',
      '<group id="x"><wrapper>' + protectedUnit20('hidden') + '</wrapper></group>',
      '<wrapper><group id="x">' + protectedUnit20('hidden') + '</group></wrapper>',
      '<group id="x">' + protectedUnit20('good') + '</group>',
      '<group id="x"><unit id="inner"><group id="inside"/></unit></group>',
      '<group id="x"><group id="y"></group>',
      Array.from({length:101},(_,n)=>`<group id="g${n}">`).join('') + '</group>'.repeat(101),
    ]) {
      expect(parseXliff(protectedDoc20(`<file id="f">${good}${bad}</file>`),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(protectedDoc20(`<file id="f">${good}<group id="x" xml:space="strip"/></file>`),'he')).toEqual({
      rows: [], rejected: 1, skipped: 0, invalidWhitespaceMode: true,
    });
  });

  it('accepts XLIFF 2.0 unit names and segment IDs without using either as a translation key', () => {
    const good = '<group id="ממשק"><unit id="settings.key" name="Open &amp; save">' +
      '<segment id="מקטע.1" state="translated"><source>Menu</source><target>  Keep me  </target></segment></unit></group>';
    expect(parseXliff(protectedDoc20(`<file id="f">${good}</file>`),'he')).toEqual({
      rows: [['settings.key','  Keep me  ']], rejected: 0, skipped: 0,
    });
  });

  it('rejects invalid XLIFF 2.0 segment identifiers before returning a valid sibling', () => {
    const good = protectedUnit20('sibling');
    for (const id of ['', 'two words', 'line&#10;', 'slash/id', 'quote&quot;', 'x&#x2000;']) {
      const bad = `<unit id="bad" translate="no"><segment id="${id}"><source>Tap</source><target>Ignore</target></segment></unit>`;
      expect(parseXliff(protectedDoc20(`<file id="f">${good}${bad}</file>`),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('ignores plain XLIFF 2.0 notes at file, group and unit scope without changing text or protection', () => {
    const file = '<file id="f"><notes><note id="common">File &amp; note</note></notes>' +
      '<group id="outer" translate="no"><notes><note id="common" appliesTo="source" priority="10" category="layout"/></notes>' +
      protectedUnit20('protected') + '<group id="inner" translate="yes"><unit id="kept">' +
      '<notes><note id="common" appliesTo="target" priority="+02"><![CDATA[Literal <target> is not a translation]]></note></notes>' +
      '<originalData><data id="d1">{0}</data></originalData><segment><source>Tap</source><target>  Keep <ph id="1" dataRef="d1"/>  </target></segment>' +
      '</unit></group></group></file>';
    expect(parseXliff(protectedDoc20(file),'he')).toEqual({
      rows: [['kept','  Keep <ph id="1" equiv="{0}"/>  ']], rejected: 0, skipped: 0, nonTranslatableSkipped: 1,
    });
  });

  it('rejects malformed and misplaced XLIFF 2.0 notes before reading sibling units', () => {
    const unit = protectedUnit20('good');
    const block = '<notes><note>Plain text</note></notes>';
    const invalid = [
      '<notes><note id="x"/><note id="&#120;"/></notes>' + unit,
      '<notes><note priority="11"/></notes>' + unit,
      '<notes><note appliesTo="both"/></notes>' + unit,
      '<notes><note other="unsupported"/></notes>' + unit,
      '<notes><note>&undefined;</note></notes>' + unit,
      '<notes>not a note<note/></notes>' + unit,
      '<notes/>' + unit, block + block + unit, unit + block,
      '<group id="g">' + unit + block + '</group>',
      '<group id="g">' + block + block + unit + '</group>',
      '<unit id="x" translate="no"><notes><note><target>Not a translation</target></note></notes><segment><source>Tap</source></segment></unit>' + unit,
    ];
    for (const text of invalid) expect(parseXliff(protectedDoc20(`<file id="f">${text}</file>`),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('preserves nested and overlapping XLIFF 2.0 split codes without reordering their markers', () => {
    for (const text of [
      '<sc id="1"/>A<sc id="2"/>B<ec startRef="2"/>C<ec startRef="1"/>',
      '<sc id="1"/>A<sc id="2"/>B<ec startRef="1"/>C<ec startRef="2"/>',
    ]) {
      const input = protectedDoc20(`<file id="f"><unit id="key"><segment><source>${text}</source><target>${text}</target></segment></unit></file>`);
      expect(parseXliff(input,'he')).toEqual({rows:[['key',text]],rejected:0,skipped:0});
      const exported = toXliff20([['key',text,text]],'en','he');
      expect(exported).toContain(`<target>${text}</target>`);
      expect(parseXliff(exported,'he')).toEqual({rows:[['key',text]],rejected:0,skipped:0});
    }
  });

  it('rejects invalid split code order and reuse on import and exports old invalid tokens as literal text', () => {
    for (const text of [
      '<ec startRef="1"/>before<sc id="1"/>',
      '<sc id="1"/>A<ec startRef="1"/><sc id="1"/>B<ec startRef="1"/>',
      '<sc id="1"/>A<ec startRef="1"/><ec startRef="1"/>',
      '<sc id="1"/>A<sc id="2"/>B<ec startRef="2"/>',
    ]) {
      const input = protectedDoc20(`<file id="f">${protectedUnit20('good')}<unit id="key"><segment><source>Text</source><target>${text}</target></segment></unit></file>`);
      expect(parseXliff(input,'he')).toEqual({rows:[],rejected:1,skipped:0});
      const exported = toXliff20([['key','Text',text]],'en','he');
      expect(exported).not.toMatch(/<target><(?:sc|ec)/);
      expect(parseXliff(exported,'he')).toEqual({rows:[['key',text]],rejected:0,skipped:0});
    }
  });

  it('rejects duplicate inline IDs in each XLIFF 2.0 value without rejecting corresponding source and target IDs', () => {
    const ph = '<ph id="a"/>';
    const doc = (source: string, target: string) => protectedDoc20(
      `<file id="f"><unit id="key"><segment><source>${source}</source><target>${target}</target></segment></unit></file>`);
    expect(parseXliff(doc(ph, ph), 'he')).toEqual({ rows: [['key', ph]], rejected: 0, skipped: 0 });
    for (const value of [ph + ph, `<pc id="a">Wrapped ${ph}</pc>`, `<sc id="a"/>Spanned ${ph}<ec startRef="a"/>`]) {
      for (const text of [doc(value, ph), doc(ph, value), doc(ph, value.replace('id="a"', "id='&#97;'"))]) {
        expect(parseXliff(text, 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
      }
      const output = toXliff20([['key', 'Text', value]], 'en', 'he');
      expect(output).toContain('<target>&lt;');
      expect(parseXliff(output, 'he')).toEqual({ rows: [['key', value]], rejected: 0, skipped: 0 });
    }
  });

  it('does not let a XLIFF 2.0 segment ID collide with an inline code ID', () => {
    const file = (segmentId: string, source: string, target: string, translate = 'yes') => protectedDoc20(
      `<file id="f"><unit id="key" translate="${translate}"><originalData><data id="seg">{x}</data></originalData>` +
      `<segment id="${segmentId}"><source>${source}</source><target>${target}</target></segment></unit></file>`);
    const valid = '<ph id="code" dataRef="seg"/>';
    expect(parseXliff(file('seg', valid, valid), 'he')).toEqual({
      rows: [['key', '<ph id="code" equiv="{x}"/>']], rejected: 0, skipped: 0,
    });
    const literal = '&lt;ph id="seg"/&gt;';
    expect(parseXliff(file('seg', literal, literal), 'he')).toEqual({ rows: [['key', '<ph id="seg"/>']], rejected: 0, skipped: 0 });
    for (const value of ["<ph id='s&#101;g'/>", '<pc id="seg">text</pc>', '<sc id="seg"/>text<ec startRef="seg"/>']) {
      for (const bad of [file('s&#101;g', value, valid), file('seg', valid, value, 'no')]) {
        expect(parseXliff(bad, 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
      }
    }
  });

  it('round-trips XML name tokens as XLIFF 2.0 inline IDs and resolves named data references', () => {
    const input = '<unit id="named"><originalData><data id="ד.1">{0}</data></originalData><segment><source>Tap</source>' +
      '<target><pc id="tag.1">שם</pc> <sc id="scope:spán"/>It<ec startRef="scope:spán"/> <ph id="&#x70;lace" dataRef="&#x5d3;.1"/></target></segment></unit>';
    const doc = protectedDoc20(`<file id="f">${input}</file>`);
    const text = '<pc id="tag.1">שם</pc> <sc id="scope:spán"/>It<ec startRef="scope:spán"/> <ph id="place" equiv="{0}"/>';
    expect(parseXliff(doc,'he')).toEqual({ rows: [['named',text]], rejected: 0, skipped: 0 });
    const xml = toXliff20([['named','Tap',text]],'en','he');
    expect(xml).toContain('<ph id="place" dataRef="d1"/>');
    expect(xml).toContain('<sc id="scope:spán"/>It<ec startRef="scope:spán"/>');
    expect(parseXliff(xml,'he')).toEqual({ rows: [['named',text]], rejected: 0, skipped: 0 });
  });

  it('rejects XLIFF 2.0 inline ids outside XML name tokens even when a data lookup succeeds', () => {
    for (const id of ['two words','bad/slash','bad&#x22;name','bad&#x2000;name']) {
      const input = `<unit id="bad"><originalData><data id="d1">{0}</data></originalData><segment><source>Tap</source><target><ph id="${id}" dataRef="d1"/></target></segment></unit>`;
      expect(parseXliff(protectedDoc20(`<file id="f">${protectedUnit20('valid')}${input}</file>`),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(protectedDoc20('<file id="f"><unit id="bad"><segment><source>Tap</source><target><sc id="span.x"/><ec startRef="span.y"/></target></segment></unit></file>'),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('reads a multi-file XLIFF 2.0 catalog with valid distinct file IDs without renaming its unit keys', () => {
    const text = protectedDoc20(`<file id="file.1">${protectedUnit20('first')}</file>` +
      `<file id="קובץ:2">${protectedUnit20('second')}</file>`);
    expect(parseXliff(text,'he')).toEqual({ rows: [['first','new text'],['second','new text']], rejected: 0, skipped: 0 });
    // Old empty Open-locale exports had a file but no group or unit; keep reading them.
    expect(parseXliff(protectedDoc20('<file id="open-locale"></file>'),'he')).toEqual({ rows: [], rejected: 0, skipped: 0 });
  });

  it('rejects duplicate, missing or invalid XLIFF 2.0 file IDs before returning any unit', () => {
    const first = `<file id="file.1">${protectedUnit20('first')}</file>`;
    for (const args of ['','id=""','id="file.1"','id="file.&#49;"','id="file 2"','id="bad/id"','id="bad&#x22;id"']) {
      const second = `<file ${args} translate="no">${protectedUnit20('second')}</file>`;
      expect(parseXliff(protectedDoc20(first + second),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(protectedDoc20('  '),'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('accepts standard XLIFF 2.0 segment state and explicit first-position targets without changing text', () => {
    const units = ['initial','transl&#97;ted','reviewed','final'].map((state,i)=>
      `<unit id="u.${i}"><segment state="${state}"><source>Source</source><target order=" +001 ">  text  </target></segment></unit>`).join('');
    expect(parseXliff(protectedDoc20(`<file id="f">${units}</file>`),'he')).toEqual({
      rows: Array.from({length:4},(_,i)=>[`u.${i}`,'  text  ']), rejected: 0, skipped: 0,
    });
  });

  it('rejects an invalid XLIFF 2.0 segment state or target position even on a protected unit', () => {
    const invalid = [
      '<segment state="approved"><source>Tap</source><target>Skip</target></segment>',
      '<segment state=""><source>Tap</source></segment>',
      '<segment><source order="1">Tap</source><target>Skip</target></segment>',
      ...['0','2','-1','1.0','', '1e0','&#x2000;1'].map(value=>`<segment><source>Tap</source><target order="${value}">Skip</target></segment>`),
    ];
    for (const body of invalid) expect(parseXliff(protectedDoc20(`<file id="f">${protectedUnit20('good')}<unit id="bad" translate="no">${body}</unit></file>`),'he'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('accepts an authority-qualified XLIFF 2.0 segment subState as an annotation', () => {
    const text = protectedDoc20('<file id="f"><unit id="u"><segment state="final" subState="team&#58;legal review:round 2">' +
      '<source>Save</source><target>  Saved  </target></segment></unit></file>');
    expect(parseXliff(text, 'he')).toEqual({ rows: [['u', '  Saved  ']], rejected: 0, skipped: 0 });
  });

  it('rejects malformed or unsupported XLIFF 2.0 segment subState before returning any rows', () => {
    for (const attrs of ['subState="team:done"', ...['team', ':done', 'team:', 'team:&#x20;', 'bad prefix:done', 'xlf:done']
      .map(value => `state="final" subState="${value}"`)]) {
      const text = protectedDoc20(`<file id="f">${protectedUnit20('good')}<unit id="bad" translate="no">` +
        `<segment ${attrs}><source>Save</source><target>Skip</target></segment></unit></file>`);
      expect(parseXliff(text, 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  const resegmentDoc = (file = '', group = '', unit = '', segment = '') => protectedDoc20(
    `<file id="f" ${file}><group id="g" ${group}><unit id="u" ${unit}><segment ${segment}>` +
    '<source>Source</source><target>  Saved  </target></segment></unit></group></file>');

  it('accepts XLIFF 2.0 canResegment at all supported scopes without changing the translation', () => {
    expect(parseXliff(resegmentDoc('canResegment="no"', 'canResegment="yes"', 'canResegment="n&#111;"',
      'canResegment="yes"'), 'he')).toEqual({ rows: [['u', '  Saved  ']], rejected: 0, skipped: 0 });
  });

  it.each([0, 1, 2, 3])('rejects invalid XLIFF 2.0 canResegment at scope %i', scope => {
    for (const invalid of ['', 'true', 'No', ' no ']) {
      const attrs = Array.from({length:4}, (_,i) => i === scope ? `canResegment="${invalid}"` : '');
      attrs[2] += ' translate="no"';
      expect(parseXliff(resegmentDoc(...attrs), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('rejects XLIFF 2.0 canResegment on root or target', () => {
    const text = resegmentDoc();
    for (const invalid of [text.replace('<xliff ', '<xliff canResegment="no" '),
      text.replace('<target>', '<target canResegment="no">')]) {
      expect(parseXliff(invalid, 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts qualified XLIFF 2.0 group and unit types without changing keys or values', () => {
    const text = resegmentDoc('', 'type="producer&#58;dialog"', 'type="כלי:פעולה"');
    expect(parseXliff(text, 'he')).toEqual({ rows: [['u', '  Saved  ']], rejected: 0, skipped: 0 });
  });

  it.each([1, 2])('rejects a malformed or reserved XLIFF 2.0 type at scope %i', scope => {
    for (const type of ['dialog', ':dialog', 'producer:', 'producer:two:parts', 'producer:two words', 'xlf:dialog']) {
      const attrs = Array.from({length:4}, (_,i) => i === scope ? `type="${type}"` : '');
      attrs[2] += ' translate="no"';
      expect(parseXliff(resegmentDoc(...attrs), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('does not extend qualified XLIFF 2.0 type annotations to the file or segment', () => {
    for (const text of [resegmentDoc('type="producer:dialog"'), resegmentDoc('', '', '', 'type="producer:dialog"')]) {
      expect(parseXliff(text, 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts explicit automatic XLIFF 2.0 direction at file, group and unit scope', () => {
    const attrs = 'srcDir="auto" trgDir="au&#116;o"';
    const text = resegmentDoc(attrs, attrs, attrs).replace('  Saved  ', '  שמור  ');
    expect(parseXliff(text, 'he')).toEqual({ rows: [['u', '  שמור  ']], rejected: 0, skipped: 0 });
  });

  it.each([0, 1, 2])('rejects XLIFF 2.0 direction overrides and invalid values at scope %i', scope => {
    for (const attr of ['srcDir', 'trgDir']) for (const value of ['ltr', 'rtl', '', 'Auto']) {
      const attrs = Array.from({length:3}, (_,i) => i === scope ? `${attr}="${value}"` : '');
      attrs[2] += ' translate="no"';
      expect(parseXliff(resegmentDoc(...attrs), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('rejects other declared dialects instead of reporting an empty import', () => {
    for (const text of [`<xliff version = '2.1'></xliff>`, `<xliff xmlns = 'urn:oasis:names:tc:xliff:document:2.0'></xliff>`, '<xliff version="1.2" version="2.0"></xliff>']) {
      expect(parseXliff(text)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('continues to accept declared 1.2 documents and unversioned legacy inputs', () => {
    const unit = '<trans-unit id="ok"><source>s</source><target>t</target></trans-unit>';
    for (const root of ['', ` version = '1.2' xmlns="urn:oasis:names:tc:xliff:document:1.2"`]) {
      expect(parseXliff(`<xliff${root}>${unit}</xliff>`)).toEqual({ rows: [['ok', 't']], rejected: 0, skipped: 0 });
    }
  });

  it('requires any file wrapper to close and contain all translation units', () => {
    const unit = '<trans-unit id="k"><source>s</source><target>T</target></trans-unit>';
    for (const body of [`<file><body>${unit}</body>`, `${unit}</file>`, `<file>${unit}</file></file>`,
      `<file/>${unit}`, `${unit}<file></file>`, `<file>${unit}<file/></file>`]) {
      expect(parseXliff(`<xliff>${body}</xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(`<xliff><file target-language="he"><body>${unit}</body></file \t></xliff>`, 'he'))
      .toEqual({ rows: [['k', 'T']], rejected: 0, skipped: 0 });
    expect(parseXliff(`<xliff>${unit}</xliff>`)).toEqual({ rows: [['k', 'T']], rejected: 0, skipped: 0 });
    expect(parseXliff('<xliff><file target-language="he"/></xliff>', 'he')).toEqual({ rows: [], rejected: 0, skipped: 0 });
  });

  it('requires any body wrapper to close and contain all translation units', () => {
    const unit = '<trans-unit id="k"><source>s</source><target>T</target></trans-unit>';
    for (const body of [`<body>${unit}`, `${unit}</body>`, `<body>${unit}</body></body>`,
      `<body>${unit}</body>${unit}`, `<header>${unit}</header><body/>`, `<body>${unit}<body/></body>`]) {
      expect(parseXliff(`<xliff><file>${body}</file></xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(`<xliff><file><header/><body>${unit}</body \t></file></xliff>`))
      .toEqual({ rows: [['k', 'T']], rejected: 0, skipped: 0 });
    expect(parseXliff(`<xliff><file>${unit}</file></xliff>`)).toEqual({ rows: [['k', 'T']], rejected: 0, skipped: 0 });
  });

  it('rejects hidden wrappers instead of flattening nested file, body or unit records', () => {
    const unit = '<trans-unit id="k"><source>s</source><target>T</target></trans-unit>';
    for (const body of [`<extension><file><body>${unit}</body></file></extension>`,
      `<file><extension><body>${unit}</body></extension></file>`, `<file><body><extension>${unit}</extension></body></file>`,
      `<extension>${unit}</extension>`]) {
      expect(parseXliff(`<xliff>${body}</xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(`<xliff><file><header><tool tool-id="id"/></header><body>${unit}</body></file></xliff>`))
      .toEqual({ rows: [['k', 'T']], rejected: 0, skipped: 0 });
  });

  it('requires one complete XLIFF root before reading translation units', () => {
    const unit = '<trans-unit id="k"><source>s</source><target>t</target></trans-unit>';
    for (const text of [`<xliff>${unit}`, `<xliff>${unit}</xliff>trailing text`,
      `<xliff>${unit}</xliff><xliff></xliff>`, `<other><xliff>${unit}</xliff></other>`]) {
      expect(parseXliff(text)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    const complete = `\uFEFF<?xml version="1.0"?>\n<!-- before --><?tool hint?><xliff>${unit}</xliff \r\n><?tool next?><!-- after -->`;
    expect(parseXliff(complete)).toEqual({ rows: [['k', 't']], rejected: 0, skipped: 0 });
  });

  it('rejects unclosed, nested and stray translation unit boundaries inside a complete root', () => {
    const good = '<trans-unit id="good"><source>Original</source><target>Translation</target></trans-unit>';
    for (const malformed of [
      '<trans-unit id="missing-end"><source>Source</source>',
      '<trans-unit id="parent"><trans-unit id="child"><source>s</source><target>t</target></trans-unit></trans-unit>',
      '</trans-unit>', '<trans-unit',
    ]) expect(parseXliff(`<xliff>${good}${malformed}</xliff>`)).toEqual({ rows: [], rejected: 1, skipped: 0 });
    const literal = '<trans-unit id="literal"><source>s</source><target>&lt;/trans-unit&gt;</target></trans-unit>';
    expect(parseXliff(`<xliff>${good}<!-- <trans-unit -->${literal}</xliff>`)).toEqual({
      rows: [['good', 'Translation'], ['literal', '</trans-unit>']], rejected: 0, skipped: 0,
    });
  });

  it('rejects a document with no <xliff> root instead of a silent zero-key import', () => {
    const res = parseXliff('<?xml version="1.0"?><resources><string name="a">x</string></resources>');
    expect(res.rows).toEqual([]);
    expect(res.rejected).toBe(1);
  });

  it('keeps paired code elements as canonical tokens and writes them back', () => {
    const wrap = (target: string) => `<xliff><trans-unit id="k"><source>s</source><target>${target}</target></trans-unit></xliff>`;
    const code = '<bpt id="1">&lt;b&gt;</bpt>bold<ept id="1">&lt;/b&gt;</ept>';
    const stored = '<bpt id="1" equiv="&lt;b&gt;"/>bold<ept id="1" equiv="&lt;/b&gt;"/>';
    expect(parseXliff(wrap(code))).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    expect(toXliff([['k', 's', stored]], 'en', 'he')).toContain(`<target>${code}</target>`);
    expect(parseXliff(wrap('a <ph id="2">&#8226;</ph> b <ph id="3"></ph>'))).toEqual({
      rows: [['k', 'a <ph id="2" equiv="&#8226;"/> b <ph id="3"/>']], rejected: 0, skipped: 0,
    });
    const exported = toXliff([['k', 's', stored]], 'en', 'he');
    expect(parseXliff(exported)).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    for (const bad of ['<bpt id="1">&lt;b&gt;</bpt>open', '<ept id="1">&lt;/b&gt;</ept>stray',
      '<bpt id="1">&lt;b&gt;</bpt><ept id="2">&lt;/b&gt;</ept>', '<ph id="1" x="y">t</ph>']) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    expect(parseXliff(wrap('<![CDATA[<bpt id="1">x</bpt>]]>')).rows).toEqual([['k', '<bpt id="1">x</bpt>']]);
  });

  it('accepts XLIFF 1.2 code annotations in any order and keeps them', () => {
    const wrap = (target: string) => `<xliff><trans-unit id="k"><source>s</source><target>${target}</target></trans-unit></xliff>`;
    for (const value of [
      '<x id="1" xid="9"/>',
      '<x id="1" clone="no" ctype="image"/>',
      '<x id="1" ctype="image" clone="no"/>',
      '<ph id="2" crc="3928171"/>',
      '<ph id="2" xid="u1" crc="3928171" equiv-text="{0}"/>',
      '<g id="1" clone="yes" xid="u2">a</g>',
      '<it id="3" rid="7" pos="open" crc="12"/>',
      '<bx id="4" rid="2" clone="no" xid="u4"/>t<ex id="5" rid="2" xid="u5"/>',
    ]) {
      const parsed = parseXliff(wrap(value));
      expect(parsed).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff([['k', 's', parsed.rows[0][1]]], 'en', 'he'))).toEqual(parsed);
    }
    // A code element keeps its code as a token; the annotations stay beside it.
    const code = '<bpt id="2" rid="1" xid="u3" crc="55">&lt;b&gt;</bpt>t<ept id="3" rid="1" crc="56">&lt;/b&gt;</ept>';
    const stored = '<bpt id="2" rid="1" xid="u3" crc="55" equiv="&lt;b&gt;"/>t<ept id="3" rid="1" crc="56" equiv="&lt;/b&gt;"/>';
    expect(parseXliff(wrap(code))).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    const exported = toXliff([['k', 's', stored]], 'en', 'he');
    expect(exported).toContain(`<target>${code}</target>`);
    expect(parseXliff(exported)).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    for (const bad of [
      '<x id="1" crc="9"/>', '<ph id="1" clone="no"/>', '<g id="1" crc="9">a</g>',
      '<ex id="1" clone="no"/>', '<x id="1" clone="true"/>', '<x id="1" xid="a b"/>',
      '<ph id="1" crc="x"/>', '<x id="1" ctype="image" ctype="image"/>',
      '<it id="1" rid="2" rid="3"/>',
    ]) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('keeps XLIFF 1.2 replacement text exactly as the file wrote it', () => {
    const wrap = (target: string) => `<xliff><trans-unit id="k"><source>s</source><target>${target}</target></trans-unit></xliff>`;
    for (const value of [
      'Click <x id="1" equiv-text="&lt;br/&gt;"/> now',
      'a <ph id="2" ctype="image" equiv-text="{0}"/> b',
      'a <x id="1" ctype="x-html-br" equiv-text=" "/> b',
      'A <g id="1" equiv-text="&lt;b&gt;">bold</g> B',
      'amp <ph id="3" equiv-text="a&amp;b"/> end',
    ]) {
      const parsed = parseXliff(wrap(value));
      expect(parsed).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff([['k', 's', parsed.rows[0][1]]], 'en', 'he'))).toEqual(parsed);
    }
    // A code element keeps its replacement text beside the escaped code.
    const code = '<bpt id="2" rid="1" equiv-text="&lt;b&gt;">&lt;b&gt;</bpt>bold<ept id="3" rid="1">&lt;/b&gt;</ept>';
    const stored = '<bpt id="2" rid="1" equiv-text="&lt;b&gt;" equiv="&lt;b&gt;"/>bold<ept id="3" rid="1" equiv="&lt;/b&gt;"/>';
    expect(parseXliff(wrap(code))).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    const exported = toXliff([['k', 's', stored]], 'en', 'he');
    expect(exported).toContain(`<target>${code}</target>`);
    expect(parseXliff(exported)).toEqual({ rows: [['k', stored]], rejected: 0, skipped: 0 });
    for (const bad of ['<x id="1" equiv-text="a<b"/>', '<x id="1" equiv-text="&unknown;"/>',
      '<x id="1" equiv-text="a" crc="9"/>', '<x id="1" equiv-text="a">content</x>']) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('keeps XLIFF 1.2 paired replacement codes that nest and agree on their reference', () => {
    const wrap = (target: string) => `<xliff><trans-unit id="k"><source>s</source><target>${target}</target></trans-unit></xliff>`;
    const values = [
      'Tap <bx id="4" rid="2"/>bold<ex id="5" rid="2"/> now',
      'Tap <bx id="4"/>bold<ex id="4"/> now',
      '<bx id="1" rid="1"/><bx id="2" rid="2"/>t<ex id="3" rid="2"/><ex id="4" rid="1"/>',
      '<bx id="4" rid="2" ctype="bold"/>t<ex id="5" rid="2"/>',
    ];
    for (const value of values) {
      expect(parseXliff(wrap(value))).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff([['k', 's', value]], 'en', 'he'))).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
    }
    for (const bad of [
      '<ex id="5" rid="2"/>stray',
      '<bx id="4" rid="2"/>open only',
      '<bx id="4" rid="2"/>t<ex id="5" rid="3"/>',
      '<bx id="4"/>t<ex id="5"/>',
      '<bx id="4" rid="2"/>t<ex id="4"/>',
      '<bx id="4"/>t<ex id="4" rid="2"/>',
      '<bx id="4" rid="2"/>t<ex id="5" rid="2" ctype="bold"/>',
      '<bx id="4" assoc="both"/>t<ex id="4"/>',
      '<bx id="4" crc="1"/>t<ex id="4"/>',
      '<bx id="4" rid="2" clone="true"/>t<ex id="5" rid="2"/>',
      '<bx id="4"/>',
    ]) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    // A replacement code is translation text only inside source or target.
    expect(parseXliff('<xliff><trans-unit id="k"><source>s</source><bx id="1"/><target>x</target></trans-unit></xliff>'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
    // XLIFF 2.0 has no bx/ex element, so the 2.0 reader still refuses them.
    expect(parseXliff('<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f"><unit id="k"><segment><source>s</source><target>t<bx id="1"/>x</target></segment></unit></file></xliff>'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  const root20 = (files: string) =>
    '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' + files + '</file></xliff>';
  const data20 = (items: string) => `<originalData>${items}</originalData>`;
  const unit20 = (id: string, data: string, target: string, source = 'Tap') =>
    `<unit id="${id}">${data}<segment><source>${source}</source><target>${target}</target></segment></unit>`;

  it('accepts XLIFF 1.2 paired code elements that carry a reference and nest', () => {
    const wrap = (target: string) => `<xliff><trans-unit id="k"><source>s</source><target>${target}</target></trans-unit></xliff>`;
    const referenced = '<bpt id="2" rid="1">&lt;b&gt;</bpt>bold<ept id="3" rid="1">&lt;/b&gt;</ept>';
    const referencedStored = '<bpt id="2" rid="1" equiv="&lt;b&gt;"/>bold<ept id="3" rid="1" equiv="&lt;/b&gt;"/>';
    expect(parseXliff(wrap(referenced))).toEqual({ rows: [['k', referencedStored]], rejected: 0, skipped: 0 });
    const exported = toXliff([['k', 's', referencedStored]], 'en', 'he');
    expect(exported).toContain(`<target>${referenced}</target>`);
    expect(parseXliff(exported)).toEqual({ rows: [['k', referencedStored]], rejected: 0, skipped: 0 });
    // Nested pairs are matched by reference, and by id when neither half has one.
    for (const nested of [
      '<bpt id="1" rid="1">&lt;b&gt;</bpt><bpt id="2" rid="2">&lt;i&gt;</bpt>t<ept id="3" rid="2">&lt;/i&gt;</ept><ept id="4" rid="1">&lt;/b&gt;</ept>',
      '<bpt id="1">&lt;b&gt;</bpt><bpt id="2">&lt;i&gt;</bpt>t<ept id="2">&lt;/i&gt;</ept><ept id="1">&lt;/b&gt;</ept>',
      '<bpt id="2" rid="1" ctype="bold">&lt;b&gt;</bpt>t<ept id="3" rid="1">&lt;/b&gt;</ept>',
    ]) {
      const parsed = parseXliff(wrap(nested));
      expect(parsed.rejected).toBe(0);
      expect(parseXliff(toXliff([['k', 's', parsed.rows[0][1]]], 'en', 'he'))).toEqual(parsed);
    }
    for (const bad of [
      '<bpt id="2" rid="1">&lt;b&gt;</bpt>t<ept id="3" rid="2">&lt;/b&gt;</ept>',
      '<bpt id="2" rid="1">&lt;b&gt;</bpt>t<ept id="3">&lt;/b&gt;</ept>',
      '<bpt id="2">&lt;b&gt;</bpt>t<ept id="3" rid="1">&lt;/b&gt;</ept>',
      '<bpt id="1">&lt;b&gt;</bpt><bpt id="2">&lt;i&gt;</bpt>t<ept id="1">&lt;/i&gt;</ept><ept id="2">&lt;/b&gt;</ept>',
      '<bpt id="2" rid="1">&lt;b&gt;</bpt>t<ex id="3" rid="1"/>',
      '<bpt id="2" rid="1">&lt;b&gt;</bpt>t',
      't<ept id="3" rid="1">&lt;/b&gt;</ept>',
    ]) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('resolves unit-local originalData, including both sides of paired codes', () => {
    const bold = data20('<data id="d1">&lt;b class="x"&gt;</data><data id="d2">&lt;/b&gt;</data><data id="d3">{0}</data>');
    const italic = data20('<data id="d1">&lt;i&gt;</data><data id="d2">&lt;/i&gt;</data>');
    const paired = 'Tap <pc dataRefEnd="d2" id="1" dataRefStart="d1">bold</pc> <ph id="2" dataRef="d3"/>';
    const split = 'Tap <sc id="1" dataRef="d1"/>here<ec dataRef="d2" startRef="1"/>';
    const storedBold = 'Tap <pc id="1" equiv="&lt;b class=&quot;x&quot;&gt;" equivEnd="&lt;/b&gt;">bold</pc> <ph id="2" equiv="{0}"/>';
    const storedItalic = 'Tap <sc id="1" equiv="&lt;i&gt;"/>here<ec startRef="1" equiv="&lt;/i&gt;"/>';
    const expected = { rows: [['a', storedBold], ['b', storedItalic]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', bold, paired, paired) + unit20('b', italic, split, split)), 'he')).toEqual(expected);
    const exported = toXliff20([['a', storedBold, storedBold], ['b', storedItalic, storedItalic]], 'en', 'he');
    expect(exported).toMatch(/<unit id="a">\s*<originalData>/);
    expect(exported).toMatch(/<unit id="b">\s*<originalData>/);
    expect(exported.match(/<data id="d1">/g)).toHaveLength(2); // reused in each unit, shared by source/target
    expect(exported).toContain('<data id="d1">&lt;b class=&quot;x&quot;&gt;</data>');
    expect(exported).toContain('<data id="d1">&lt;i&gt;</data>');
    expect(exported).toContain('<pc id="1" dataRefStart="d1" dataRefEnd="d2">bold</pc>');
    expect(exported).toContain('<ph id="2" dataRef="d3"/>');
    expect(exported).toContain('<sc id="1" dataRef="d1"/>here<ec startRef="1" dataRef="d2"/>');
    expect(parseXliff(exported, 'he')).toEqual(expected);
  });

  it('reads early Open-locale exports but re-exports legacy stored pc tokens using dataRefStart', () => {
    const data = data20('<data id="d1">&lt;b&gt;</data>');
    const legacyTarget = '<pc id="1" dataRef="d1">bold</pc>';
    const stored = '<pc id="1" equiv="&lt;b&gt;">bold</pc>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(data + unit20('a', '', legacyTarget)), 'he')).toEqual(expected);
    const exported = toXliff20([['a', 'Tap', stored]], 'en', 'he');
    expect(exported).toMatch(/<unit id="a">\s*<originalData>/);
    expect(exported).toContain('<pc id="1" dataRefStart="d1">bold</pc>');
    expect(parseXliff(exported, 'he')).toEqual(expected);
  });

  it('rejects out-of-unit, missing and malformed XLIFF 2.0 original data references', () => {
    const data = data20('<data id="d1">&lt;b&gt;</data>');
    for (const bad of [
      unit20('a', data, 'Tap') + unit20('b', '', '<ph id="1" dataRef="d1"/>'),
      unit20('a', data, '<pc id="1" dataRefStart="d1" dataRefEnd="missing">x</pc>'),
      unit20('a', data, '<pc id="1" dataRef="d1">x</pc>'),
      unit20('a', data, '<ph id="1" dataRefEnd="d1"/>'),
      unit20('a', data, '<ph id="1" dataRef="d1"/>', '<ph id="1" dataRef="missing"/>'),
      unit20('a', data20('<data id="d1">x</data><data id="d&#49;">y</data>'), 'Tap'),
      unit20('a', data20('<data id="d1">&unknown;</data>'), 'Tap'),
      unit20('a', data20('<data id="d1"><bad/></data>'), 'Tap'),
      unit20('a', data20(''), 'Tap'),
      unit20('a', data + data, 'Tap'),
      unit20('a', '', 'Tap') + data,
      data + unit20('a', data, 'Tap'),
    ]) {
      expect(parseXliff(root20(bad), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('keeps CDATA in unit-local original data as text with preserved whitespace', () => {
    const data = data20('<data id="d1" xml:space="preserve">before> <![CDATA[\r\n <code attr="x">&lt;x&gt;</code> \t]]>&#13; after </data>');
    const stored = '<ph id="1" equiv="before&gt; \n &lt;code attr=&quot;x&quot;&gt;&amp;lt;x&amp;gt;&lt;/code&gt; \t&#13; after "/>';
    const ph = '<ph id="1" dataRef="d1"/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', data, ph, ph)), 'he')).toEqual(expected);
    const output = toXliff20([['a', stored, stored]], 'en', 'he');
    expect(output).toContain('<data id="d1">before&gt; \n &lt;code attr=&quot;x&quot;&gt;&amp;lt;x&amp;gt;&lt;/code&gt; \t&#13; after </data>');
    expect(output).not.toContain('<code');
    expect(parseXliff(output, 'he')).toEqual(expected);
  });

  it('normalizes plain XLIFF 2.0 inline XML quotes, whitespace and numeric references', () => {
    const value = "Keep <pc\n id = 'wrap.1'>words</pc\n> <sc id='span.&#49;' />text<ec startRef = 'span.1'/> <ph\t id = 'p.1'/>";
    const stored = 'Keep <pc id="wrap.1">words</pc> <sc id="span.1"/>text<ec startRef="span.1"/> <ph id="p.1"/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', '', value, value)), 'he')).toEqual(expected);
    expect(parseXliff(toXliff20([['a', stored, stored]], 'en', 'he'), 'he')).toEqual(expected);
  });

  it('rejects malformed attributes or shape in noncanonical XLIFF 2.0 inline XML', () => {
    for (const value of ["<ph id='x' id='y'/>", "<ph id='two&#32;parts'/>", "<ph id='p' extra='note'/>",
      "<sc startRef='a'/>text<ec id='a'/>", "<pc id='p'/>", "<ph id='p'>wrong shape</ph>"]) {
      expect(parseXliff(root20(unit20('a', '', value)), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts XLIFF 2.0 code points only for characters XML cannot carry', () => {
    const wrap = (target: string) => root20(unit20('k', '', target, 'Ctrl+C'));
    for (const value of ['Ctrl+C=<cp hex="0003"/>', 'a<cp hex="d800"/>b', 'x<cp hex="FFFE"/>',
      'A<pc id="1">b<cp hex="0001"/></pc>']) {
      const parsed = parseXliff(wrap(value));
      expect(parsed).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff20([['k', 'Ctrl+C', value]], 'en', 'he'))).toEqual(parsed);
    }
    for (const bad of ['A<cp hex="0041"/>', 'x<cp hex="000A"/>', 'x<cp hex="003"/>', 'x<cp hex="0003FF"/>',
      'x<cp hex="zz"/>', 'x<cp/>', 'x<cp hex="0003" canCopy="yes"/>', 'x<cp hex="0003"></cp>',
      'x<cp hex="0003" dataRef="d1"/>']) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    // 1.2 has no code point element, so the 1.2 reader still refuses it.
    expect(parseXliff('<xliff><trans-unit id="k"><source>s</source><target>x<cp hex="0003"/></target></trans-unit></xliff>'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('accepts XLIFF 2.0 annotation markers without changing the translation', () => {
    const wrap = (target: string) => root20(unit20('k', '', target, 'Tap'));
    for (const value of [
      'Tap <sm id="m1" type="term"/>term<em startRef="m1"/> here',
      '<sm id="m1"/>a<em startRef="m1"/>',
      '<sm id="m1" type="comment" translate="no"/>a<em startRef="m1"/>',
      '<sm id="m1" type="mycorp:branding"/>a<em startRef="m1"/>',
      'A<pc id="1">b<sm id="m1" type="term"/>c<em startRef="m1"/></pc>',
      '<sc id="1"/>x<sm id="m1"/>y<em startRef="m1"/>z<ec startRef="1"/>',
    ]) {
      const parsed = parseXliff(wrap(value));
      expect(parsed).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff20([['k', 'Tap', value]], 'en', 'he'))).toEqual(parsed);
    }
    for (const bad of [
      '<em startRef="m1"/>stray', '<sm id="m1"/>unclosed', '<sm id="m1"/>a<em startRef="m2"/>',
      '<sm id="m1" type="xlf:future"/>a<em startRef="m1"/>',
      '<sm id="m1" ref="https://example.test/x"/>a<em startRef="m1"/>',
      '<sm id="m1" value="term"/>a<em startRef="m1"/>', '<sm type="term"/>a<em startRef="m1"/>',
      '<pc id="1">a</pc><sm id="1"/>b<em startRef="1"/>',
    ]) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    // 1.2 has no annotation markers.
    expect(parseXliff('<xliff><trans-unit id="k"><source>s</source><target>a<sm id="m1"/>b<em startRef="m1"/></target></trans-unit></xliff>'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('accepts XLIFF 2.0 spanning annotations that nest with codes', () => {
    const wrap = (target: string) => root20(unit20('k', '', target, 'Tap'));
    for (const value of [
      'Tap <mrk id="m1" type="term">term</mrk> here',
      '<mrk id="m1">a<mrk id="m2" type="comment">b</mrk>c</mrk>',
      'A<pc id="1">b<mrk id="m1" type="term">c</mrk></pc>',
      '<mrk id="m1" translate="no" type="mycorp:brand">x</mrk>',
      '<sm id="m1"/>a<em startRef="m1"/><mrk id="m2">b</mrk>',
    ]) {
      const parsed = parseXliff(wrap(value));
      expect(parsed).toEqual({ rows: [['k', value]], rejected: 0, skipped: 0 });
      expect(parseXliff(toXliff20([['k', 'Tap', value]], 'en', 'he'))).toEqual(parsed);
    }
    for (const bad of [
      '<mrk id="m1">open only', 'stray</mrk>', '<mrk>x</mrk>', '<mrk id="m1" ref="x">a</mrk>',
      '<mrk id="m1" appliesTo="source">a</mrk>', '<mrk id="m1" type="xlf:future">a</mrk>',
      '<pc id="1"><mrk id="m1">a</pc></mrk>', '<mrk id="1">a</mrk><ph id="1"/>',
    ]) {
      expect(parseXliff(wrap(bad))).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
    // 1.2 keeps its own <mrk mtype> wrapper, not the 2.0 shape.
    expect(parseXliff('<xliff><trans-unit id="k"><source>s</source><target>a<mrk id="m1">b</mrk></target></trans-unit></xliff>'))
      .toEqual({ rows: [], rejected: 1, skipped: 0 });
  });

  it('accepts XLIFF 2.0 automatic direction on paired and split inline codes', () => {
    const data = data20('<data id="d1">{open}</data>');
    const xml = "<pc dir = 'auto' id='wrap' dataRefStart='d1'>Words</pc> <sc id='span' dir='au&#116;o'/>text<ec dir='auto' startRef='span'/>";
    const stored = '<pc id="wrap" equiv="{open}">Words</pc> <sc id="span"/>text<ec startRef="span"/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', data, xml, xml)), 'he')).toEqual(expected);
    const out = toXliff20([['a', stored, stored]], 'en', 'he');
    expect(out).not.toContain(' dir=');
    expect(parseXliff(out, 'he')).toEqual(expected);
  });

  it('does not accept forced inline direction settings or a dir attribute on XLIFF 2.0 ph', () => {
    for (const xml of ['<pc id="wrap" dir="ltr">Words</pc>', '<sc id="span" dir="rtl"/>text<ec startRef="span"/>',
      '<sc id="span"/>text<ec startRef="span" dir="Auto"/>', '<ph id="ph" dir="auto"/>']) {
      expect(parseXliff(root20(unit20('a', '', xml)), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts explicit default XLIFF 2.0 copy, delete and reorder hints on supported codes', () => {
    const xml = '<pc id="wrap" canCopy="yes">Words</pc> <ph id="ph" canDelete="yes"/> ' +
      '<sc id="span" canReorder="y&#101;s"/>text<ec startRef="span" canCopy="yes" canDelete="yes" canReorder="yes"/>';
    const stored = '<pc id="wrap">Words</pc> <ph id="ph"/> <sc id="span"/>text<ec startRef="span"/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', '', xml, xml)), 'he')).toEqual(expected);
    const out = toXliff20([['a', stored, stored]], 'en', 'he');
    expect(out).not.toMatch(/can(?:Copy|Delete|Reorder)=/);
    expect(parseXliff(out, 'he')).toEqual(expected);
  });

  it('rejects non-default or malformed XLIFF 2.0 code editing hints before importing', () => {
    for (const attr of ['canCopy="no"', 'canDelete="no"', 'canReorder="no"', 'canReorder="firstNo"',
      'canDelete="true"', 'canCopy="Yes"', 'canReorder=""']) {
      expect(parseXliff(root20(unit20('a', '', `<ph id="ph" ${attr}/>`)), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('accepts explicit split-code overlap and isolation defaults in XLIFF 2.0', () => {
    const xml = '<sc id="a" isolated="no" canOverlap="yes"/>A<sc id="b" canOverlap="yes"/>B' +
      '<ec startRef="a" canOverlap="y&#101;s" isolated="n&#111;"/>C<ec startRef="b"/>';
    const stored = '<sc id="a"/>A<sc id="b"/>B<ec startRef="a"/>C<ec startRef="b"/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', '', xml, xml)), 'he')).toEqual(expected);
    const out = toXliff20([['a', stored, stored]], 'en', 'he');
    expect(out).not.toMatch(/(?:canOverlap|isolated)=/);
    expect(parseXliff(out, 'he')).toEqual(expected);
  });

  it('still rejects non-default XLIFF 2.0 split-code flags or flags outside split markers', () => {
    for (const value of ['<sc id="a" isolated="yes"/>A<ec startRef="a"/>',
      '<sc id="a"/>A<ec startRef="a" canOverlap="no"/>', '<sc id="a" canOverlap="true"/>A<ec startRef="a"/>',
      '<ph id="a" isolated="no"/>', '<pc id="a" canOverlap="yes">A</pc>']) {
      expect(parseXliff(root20(unit20('a', '', value)), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('round-trips XLIFF 2.0 originalData with explicit automatic direction', () => {
    const data = data20('<data id="d1" dir="au&#116;o" xml:space="preserve">  {value}  </data>');
    const ph = '<ph id="1" dataRef="d1"/>';
    const stored = '<ph id="1" equiv="  {value}  "/>';
    const expected = { rows: [['a', stored]], rejected: 0, skipped: 0 };
    expect(parseXliff(root20(unit20('a', data, ph, ph)), 'he')).toEqual(expected);
    const output = toXliff20([['a', stored, stored]], 'en', 'he');
    expect(output).toContain('<data id="d1">  {value}  </data>');
    expect(output).not.toContain(' dir=');
    expect(parseXliff(output, 'he')).toEqual(expected);
  });

  it('does not generalize originalData CDATA or whitespace metadata beyond the supported text item', () => {
    const ph = '<ph id="1" dataRef="d1"/>';
    for (const bad of [
      unit20('a', data20('<data id="d1" xml:space="default">x</data>'), ph),
      ...['rtl', 'ltr', '', 'Auto'].map(dir => unit20('a', data20(`<data id="d1" dir="${dir}">x</data>`), ph)),
      unit20('a', data20('<data id="d1"><cp hex="41"/></data>'), ph),
      unit20('a', data20('<data id="d1">before]]>after</data>'), ph),
      unit20('a', data20('<data id="d1"><![CDATA[bad\u0001text]]></data>'), ph),
      unit20('a', data20('<![CDATA[<data id="d1">x</data>]]>'), ph),
    ]) {
      expect(parseXliff(root20(bad), 'he')).toEqual({ rows: [], rejected: 1, skipped: 0 });
    }
  });

  it('escapes an invalid stored payload and its wrapper together on export', () => {
    const value = '<pc id="1" equiv="&unknown;">text</pc>';
    const exported = toXliff20([['a', 'Tap', value]], 'en', 'he');
    expect(exported).not.toContain('<originalData>');
    expect(parseXliff(exported, 'he')).toEqual({ rows: [['a', value]], rejected: 0, skipped: 0 });
  });
});
