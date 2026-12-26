import { parseResx, toResx } from './resx';

describe('RESX (.NET) interchange', () => {
  it('rejects a bare CDATA closing token but preserves equivalent literal text', () => {
    const wrap = (value: string) => `<root><data name="k"><value>${value}</value></data></root>`;
    const malformed = parseResx(wrap('before]]>after'));
    expect(malformed.rejected).toBe(1);
    expect(malformed.rows).toEqual([]);
    for (const value of ['before]]&gt;after','before]]<!-- separator -->>after','before<![CDATA[]]]]>&gt;after']) {
      const parsed = parseResx(wrap(value));
      expect(parsed.rejected).toBe(0);
      expect(parsed.rows).toEqual([['k','before]]>after']]);
    }
  });
  it('accepts XML whitespace before closing brackets without trimming values', () => {
    const text = '<root><data name="k"><value>  saved  </value\t></data \r\n></root>';
    expect(parseResx(text)).toEqual({ rows: [['k', '  saved  ']], rejected: 0 });
  });

  it('normalizes literal line endings even when xml:space preserves spacing', () => {
    const text = '<root><data name="k" xml:space="preserve"><value>  a\r\nb\rc&#13;d&#xD;&#10;e  </value></data></root>';
    expect(parseResx(text)).toEqual({ rows: [['k', '  a\nb\nc\rd\r\ne  ']], rejected: 0 });
  });

  const withMode = (mode: string, scope: string) => {
    const open = (tag: string, attrs = '') => `<${tag}${attrs}${tag === scope ? ` xml:space="${mode}"` : ''}>`;
    return open('root')+'<data name="sibling"><value>Keep</value></data>'+open('data',' name="k"')+
      open('value')+'  Exact\n text  </value></data></root>';
  };
  it.each(['root','data','value'])('rejects an unsupported xml:space mode on %s without returning sibling rows', scope => {
    expect(parseResx(withMode('private-mode',scope))).toEqual({rows:[],rejected:1,invalidWhitespaceMode:true});
  });
  it.each(['root','data','value'])('accepts both XML whitespace modes on %s without trimming text', scope => {
    for (const mode of ['def&#97;ult','preserv&#101;']) {
      expect(parseResx(withMode(mode,scope))).toEqual({rows:[['sibling','Keep'],['k','  Exact\n text  ']],rejected:0});
    }
  });

  it('ignores XML comments instead of importing disabled resources', () => {
    expect(parseResx('<root><!-- <data name="disabled"><value>phantom</value></data> --><data name="real"><value>ok</value></data></root>')).toEqual({ rows: [['real', 'ok']], rejected: 0 });
  });

  it('rejects malformed XML comments', () => {
    for (const comment of ['<!-- unfinished', '<!-- bad -- body -->', '<!-- bad --->', '-->']) expect(parseResx(`<root><data name="real"><value>ok</value></data>${comment}</root>`).rejected).toBeGreaterThan(0);
  });

  it('reads CDATA in direct string values as literal text and normalizes literal line endings', () => {
    const xml = '<root><data name="k"><value>prefix &amp; <![CDATA[<&amp;\r\n</value><!-- literal -->]]><![CDATA[ &tail;]]> &#13;</value></data></root>';
    const result = parseResx(xml);
    expect(result).toEqual({ rows: [['k', 'prefix & <&amp;\n</value><!-- literal --> &tail; \r']], rejected: 0 });
    expect(parseResx(toResx(result.rows))).toEqual(result);
  });

  it('keeps the lexical scope closed for malformed or misplaced CDATA', () => {
    for (const text of [
      '<root><![CDATA[<data name="k"><value>no</value></data>]]></root>',
      '<root><data name="<![CDATA[key]]>"><value>no</value></data></root>',
      '<root><data name="k"><value><![CDATA[unfinished</value></data></root>',
      '<root><data name="k"><value><![CDATA[bad\u0000]]></value></data></root>',
      '<!DOCTYPE root><root><data name="k"><value><![CDATA[no]]></value></data></root>',
    ]) expect(parseResx(text)).toEqual({ rows: [], rejected: 1 });
    expect(parseResx('<root><!-- <![CDATA[ignored]]> --><data name="k"><value><![CDATA[<!DOCTYPE literal>]]></value></data></root>'))
      .toEqual({ rows: [['k', '<!DOCTYPE literal>']], rejected: 0 });
  });

  it('exports resheaders and xml:space-preserved data entries with escaping', () => {
    const out = toResx([['app.title', 'A & B <C>'], ['quote', 'say "hi"']]);
    expect(out).toContain('<resheader name="resmimetype"><value>text/microsoft-resx</value></resheader>');
    expect(out).toContain('<data name="app.title" xml:space="preserve">');
    expect(out).toContain('<value>A &amp; B &lt;C&gt;</value>');
    expect(out).toContain('<value>say "hi"</value>');
  });

  it('escapes quotes and ampersands in the name attribute', () => {
    const out = toResx([['a"b&c', 'v']]);
    expect(out).toContain('name="a&quot;b&amp;c"');
  });

  it('reads quoted resource names with XML whitespace around equals', () => {
    const doc = `<root><data name = 'cart.items' xml:space = "preserve"><value>  Items  </value></data></root>`;
    expect(parseResx(doc)).toEqual({ rows: [['cart.items', '  Items  ']], rejected: 0 });
  });

  it('reads explicitly declared CLR strings as plain resource text', () => {
    const rows: [string, string][] = [['plain', '  & exact  '], ['qualified', ''], ['framework', 'Versioned string']];
    const fixture = '<root>' +
      '<data name="plain" type="System.Str&#105;ng"><value>  &amp; exact  </value></data>' +
      '<data name="qualified" type="System.String, mscorlib"><value/></data>' +
      '<data name="framework" type="System.String, mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"><value>Versioned string</value></data>' +
      '</root>';
    expect(parseResx(fixture)).toEqual({rows, rejected:0});
    const plain = toResx(rows);
    expect(plain).not.toContain('type="System.String');
    expect(parseResx(plain)).toEqual({rows,rejected:0});
  });

  it('imports allowlisted CoreLib string declarations without treating MIME data as text', () => {
    const core = 'System.String, System.Private.CoreLib';
    const identity = ', Version=8.0.0.0, Culture=neutral, PublicKeyToken=7cec85d7bea7798e';
    const make = (name: string, type: string, attrs = '') => `<data name="${name}" type="${type}" ${attrs}><value>  Exact &amp; saved  </value></data>`;
    const rows: [string, string][] = [['short', '  Exact & saved  '], ['full', '  Exact & saved  ']];
    const doc = '<root>' + make('short', core) + make('full', core + identity) +
      make('mime', core, 'mimetype="text/plain"') + make('other-type', core.replace('String', 'Int32')) +
      make('other-assembly', core.replace('CoreLib', 'CoreLib.Example')) +
      make('other-token', core + identity.replace(/7cec85d7bea7798e/, '0000000000000000')) +
      make('other-culture', core + identity.replace('neutral', 'en')) + '</root>';
    expect(parseResx(doc)).toEqual({ rows, rejected: 0, nonTranslatableSkipped: 5 });
    expect(parseResx(toResx(rows))).toEqual({ rows, rejected: 0 });
  });

  it('accepts versioned Framework string declarations with the matching assembly identity', () => {
    const framework = 'System.String, mscorlib, Version=2.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089';
    const make = (name: string, type: string) => `<data name="${name}" type="${type}"><value>  Old catalog  </value></data>`;
    const crossFramework = framework.replace('b77a5c561934e089', '7cec85d7bea7798e');
    const crossCore = framework.replace('mscorlib', 'System.Private.CoreLib');
    const doc = '<root>' + make('framework2', framework) + make('framework4', framework.replace('2.0.0.0', '4.0.0.0')) +
      make('wrong-framework-identity', crossFramework) + make('wrong-modern-identity', crossCore) +
      make('extra-field', framework + ', Retargetable=Yes') + make('missing-field', framework.replace(', Culture=neutral', '')) + '</root>';
    expect(parseResx(doc)).toEqual({ rows: [['framework2', '  Old catalog  '], ['framework4', '  Old catalog  ']],
      rejected: 0, nonTranslatableSkipped: 4 });
  });

  it('skips every non-allowlisted type and MIME declaration instead of importing its text', () => {
    for (const attrs of ['type=""','type="System.Int32, mscorlib"','type="System.String, Example.Assembly"',
      'type="System.String" mimetype="text/plain"']) {
      expect(parseResx(`<root><data name="k" ${attrs}><value>123</value></data></root>`)).toEqual({rows:[],rejected:0,nonTranslatableSkipped:1});
    }
    // A repeated attribute is still a malformed element, not a skipped resource.
    expect(parseResx('<root><data name="k" type="System.String" type="System.String"><value>123</value></data></root>'))
      .toEqual({rows:[],rejected:1});
  });

  it('rejects ambiguous or unsupported resource attributes regardless of quoting', () => {
    for (const attrs of [`name="k" name='other'`, `other:name="k"`, `name="k" xml:space`]) {
      expect(parseResx(`<root><data ${attrs}><value>v</value></data></root>`)).toEqual({ rows: [], rejected: 1 });
    }
    // Quoted and spaced the same way, these two describe a non-string resource.
    expect(parseResx(`<root><data name="k" type = 'Unsupported'><value>v</value></data></root>`))
      .toEqual({ rows: [], rejected: 0, nonTranslatableSkipped: 1 });
    expect(parseResx(`<root><data name="k" mimetype = 'binary'><value>v</value></data></root>`))
      .toEqual({ rows: [], rejected: 0, nonTranslatableSkipped: 1 });
  });

  it('exports attribute whitespace and carriage returns as XML character references', () => {
    const rows: [string, string][] = [['key\twith\nwhitespace\r', 'a\r\nb\rc']];
    const text = toResx(rows);
    expect(text).toContain('key&#9;with&#10;whitespace&#13;');
    expect(text).toContain('a&#13;\nb&#13;c');
    expect(parseResx(text).rows).toEqual(rows);
  });

  it('roundtrips losslessly for flat string resources', () => {
    const rows: [string, string][] = [
      ['home.title', 'Welcome "home" & <all>'],
      ['msg.multi', 'line1\nline2'],
      ['unicode', 'שלום 🌍'],
      ['empty', ''],
      ['spaces', '  padded  '],
    ];
    const back = parseResx(toResx(rows));
    expect(back.rejected).toBe(0);
    expect(back.rows).toEqual(rows);
  });

  it('ignores resheader rows and comment children on import', () => {
    const back = parseResx(toResx([['k', 'v']]));
    expect(back.rows).toEqual([['k', 'v']]);
    const withComment = `<?xml version="1.0" encoding="utf-8"?>\n<root>\n  <data name="k" xml:space="preserve">\n    <value>v</value>\n    <comment>translator note</comment>\n  </data>\n</root>`;
    expect(parseResx(withComment).rows).toEqual([['k', 'v']]);
  });

  it('accepts CDATA in direct translator comments without storing the comment as a string', () => {
    const text = '<root><data name="title"><value>  Saved  </value><comment>note &amp; <![CDATA[Literal <value> & text]]></comment></data>' +
      '<data name="empty"><value/><comment/></data></root>';
    const parsed = parseResx(text);
    expect(parsed).toEqual({rows:[['title','  Saved  '],['empty','']],rejected:0});
    expect(toResx(parsed.rows)).not.toContain('<comment>');
  });

  it('rejects malformed resource comments instead of ignoring unrecognized XML', () => {
    for (const note of ['<comment><b>Not plain</b></comment>','<comment>&unrecognized;</comment>',
      '<comment/><comment>Duplicate</comment>','<comment lang="en">Attribute</comment>',
      '<extra><comment>Not direct</comment></extra>','<comment>bad ]]></comment>',
      '<comment>bad\u0000</comment>','<extra><comment><![CDATA[Not direct]]></comment></extra>']) {
      expect(parseResx(`<root><data name="title"><value>Do not save</value>${note}</data></root>`)).toEqual({rows:[],rejected:1});
    }
  });

  it('requires one complete top-level root before reading data entries', () => {
    const item = '<data name="k"><value>v</value></data>';
    for (const text of [`<root>${item}`, `<other><root>${item}</root></other>`,
      `<root>${item}</root>${item}`, `<root>${item}</root><root></root>`]) {
      expect(parseResx(text)).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx(`\uFEFF<?xml version="1.0"?>\n<!-- before --><root>${item}</root\t><?tool hint?><!-- after -->`))
      .toEqual({ rows: [['k', 'v']], rejected: 0 });
  });

  it('rejects a document without a root element', () => {
    expect(parseResx('<data name="k"><value>v</value></data>').rejected).toBe(1);
  });

  it('does not erase nested annotations before checking the root scope and value markup', () => {
    const valid = '<data name="sibling"><value>Keep</value></data>';
    for (const invalid of [
      '<data name="k"><value>Before<metadata/>After</value></data>',
      '<data name="k"><value>Before<assembly/>After</value></data>',
      '<data name="k"><value>Text</value><metadata/></data>',
      '<resheader name="version"><value>2.0</value><assembly/></resheader>',
      '<metadata name="annotation"><data name="nested"><value>Not a row</value></data></metadata>',
    ]) {
      expect(parseResx(`<root>${valid}${invalid}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx(`<root><metadata name="note"><value>Design note</value></metadata><assembly alias="System.Drawing" name="System.Drawing"/>${valid}</root>`))
      .toEqual({ rows: [['sibling','Keep']], rejected: 0 });
  });

  it('ignores metadata sections and assembly aliases as file annotation', () => {
    const row = '<data name="label"><value>Saved</value></data>';
    for (const section of ['<metadata/>','<assembly/>','<metadata />','<assembly></assembly>']) {
      expect(parseResx(`<root>${row}${section}</root>`)).toEqual({rows:[['label','Saved']],rejected:0});
    }
    expect(parseResx(`<root><assembly alias="System.Drawing" name="System.Drawing, Version=4.0.0.0"/>${row}</root>`))
      .toEqual({rows:[['label','Saved']],rejected:0});
    // Contents of a metadata section are never read as resources.
    expect(parseResx('<root><metadata><value name="$this.FileName">Form1.resx</value></metadata>' + row + '</root>'))
      .toEqual({rows:[['label','Saved']],rejected:0});
    // A malformed section is still refused.
    expect(parseResx(`<root>${row}<metadata><value name="x">y</value></root>`)).toEqual({rows:[],rejected:1});
    expect(parseResx(`<root>${row}<data name="literal"><value>&lt;assembly/&gt;</value></data></root>`))
      .toEqual({rows:[['label','Saved'],['literal','<assembly/>']],rejected:0});
  });
  it('ignores CDATA in a direct RESX header value without importing it as a string', () => {
    const row = '<data name="real"><value>  Saved  </value></data>';
    const literal = '<![CDATA[Format & version <draft>]]>';
    const header = `<resheader name="version"><value>${literal}</value></resheader>`;
    expect(parseResx(`<root>${header}${row}</root>`)).toEqual({ rows: [['real', '  Saved  ']], rejected: 0 });
    for (const invalid of [`<wrapper>${header}</wrapper>`, `<resheader name="version"><comment>${literal}</comment></resheader>`,
      `<resheader name="version">${literal}</resheader>`, '<resheader name="version"><value><![CDATA[unfinished</value></resheader>']) {
      expect(parseResx(`<root>${invalid}${row}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
  });

  it('ignores literal CDATA in direct RESX metadata values and comments', () => {
    const row = '<data name="real"><value>  Saved  </value></data>';
    const literal = '<![CDATA[Design <value>note</value> & detail]]>';
    const doc = `<root><metadata name="note"><value>${literal}</value><comment>${literal}</comment></metadata>${row}</root>`;
    expect(parseResx(doc)).toEqual({ rows: [['real', '  Saved  ']], rejected: 0 });
    for (const section of [`<metadata>${literal}</metadata>`, `<metadata><wrapper><value>${literal}</value></wrapper></metadata>`,
      `<assembly><value>${literal}</value></assembly>`, '<metadata><value><![CDATA[unfinished</value></metadata>']) {
      expect(parseResx(`<root>${row}${section}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
  });

  it('skips typed and binary resources without losing the strings beside them', () => {
    const doc = '<root><data name="label"><value>Saved</value></data>' +
      '<data name="img" type="System.Drawing.Bitmap, System.Drawing" mimetype="application/x-microsoft.net.object.bytearray.base64"><value>base64...</value></data>' +
      '<data name="icon" type="System.Resources.ResXFileRef, System.Windows.Forms"><value>icon.ico;System.Drawing.Icon</value></data></root>';
    expect(parseResx(doc)).toEqual({rows:[['label','Saved']],rejected:0,nonTranslatableSkipped:2});
  });

  it('rejects DOCTYPE and ENTITY declarations outright (no resolution, no literal passthrough)', () => {
    const xxe = `<?xml version="1.0"?>
<!DOCTYPE root [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
<root><data name="k"><value>&xxe;</value></data><data name="ok"><value>fine</value></data></root>`;
    expect(parseResx(xxe)).toEqual({ rows: [], rejected: 1 });
    const internal = `<!DOCTYPE root [ <!ENTITY brand "Acme"> ]><root><data name="k"><value>&brand;</value></data></root>`;
    expect(parseResx(internal)).toEqual({ rows: [], rejected: 1 });
    expect(parseResx('<!DOCTYPE root><root><data name="k"><value>v</value></data></root>')).toEqual({ rows: [], rejected: 1 });
  });

  it('rejects entity references beyond the five predefined ones, in names and values', () => {
    const badValue = `<root><data name="ok"><value>fine</value></data><data name="k"><value>a &foo; b</value></data></root>`;
    const vb = parseResx(badValue);
    expect(vb.rows).toEqual([['ok', 'fine']]);
    expect(vb.rejected).toBe(1);
    // Valid numeric references decode; forbidden/malformed ones are rejected, never left literal.
    expect(parseResx('<root><data name="k"><value>&#65;&#x20AC;&amp;#65;</value></data></root>')).toEqual({ rows: [['k', 'A\u20ac&#65;']], rejected: 0 });
    for (const bad of ['&#0;', '&#xD800;', '&#x110000;', '&#65', '&#;']) {
      expect(parseResx(`<root><data name="k"><value>${bad}</value></data></root>`).rejected).toBe(1);
    }
    expect(parseResx('<root><data name="a&bar;b"><value>v</value></data></root>').rejected).toBe(1);
    // The five predefined entities remain supported in both places.
    const ok = parseResx('<root><data name="a&amp;b"><value>x &lt;tag&gt; &quot;q&quot; &apos;a&apos;</value></data></root>');
    expect(ok.rows).toEqual([['a&b', 'x <tag> "q" \'a\'']]);
    expect(ok.rejected).toBe(0);
  });

  it('does not interpret an inherited property name as an XML entity', () => {
    expect(parseResx('<root><data name="&constructor;"><value>bad</value></data></root>')).toEqual({ rows: [], rejected: 1 });
    expect(parseResx('<root><data name="k"><value>&constructor;</value></data></root>')).toEqual({ rows: [], rejected: 1 });
    expect(parseResx('<root><data name="k"><value>&amp;constructor;</value></data></root>')).toEqual({ rows: [['k', '&constructor;']], rejected: 0 });
  });

  it('rejects namespaced roots in both prefix and default-xmlns forms', () => {
    expect(parseResx('<r:root xmlns:r="urn:x"><data name="k"><value>v</value></data></r:root>').rejected).toBe(1);
    expect(parseResx('<root xmlns="urn:x"><data name="k"><value>v</value></data></root>').rejected).toBe(1);
    expect(parseResx('<root xmlns = "urn:x"><data name="k"><value>v</value></data></root>').rejected).toBe(1);
    expect(parseResx('<r:root xmlns:r="urn:x"><data name="k"><value>v</value></data></r:root>').rows).toEqual([]);
  });

  it('treats an explicit empty RESX root namespace as unqualified', () => {
    const row = '<data name="key"><value>  Saved  </value></data>';
    for (const decl of ['xmlns=""', "xmlns = ''"]) {
      expect(parseResx(`<root ${decl}>${row}</root>`)).toEqual({ rows: [['key', '  Saved  ']], rejected: 0 });
    }
    for (const decl of ['xmlns=" "', 'xmlns="&#32;"', 'xmlns="urn:foreign"', 'xmlns="" xmlns=""']) {
      expect(parseResx(`<root ${decl}>${row}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx(`<root xmlns="">${row.replace('<data ', '<data xmlns="urn:foreign" ')}</root>`))
      .toEqual({ rows: [], rejected: 1 });
  });

  it('accepts an XML Schema prefix declared on the root without reading schema entries as strings', () => {
    const uri = 'http://www.w3.org/2001/XMLSchema';
    const row = '<data name="title"><value>  Account &amp; Billing  </value></data>';
    for (const prefix of ['xsd', 'xs']) {
      const schema = `<${prefix}:schema><${prefix}:element name="data"/></${prefix}:schema>`;
      expect(parseResx(`<root xmlns:${prefix}="${uri}">${schema}${row}</root>`)).toEqual({
        rows: [['title', '  Account & Billing  ']], rejected: 0,
      });
      expect(parseResx(`<root xmlns:${prefix}="${uri}"><${prefix}:schema>${row}</${prefix}:schema></root>`))
        .toEqual({ rows: [], rejected: 1 });
    }
    for (const declaration of [`xmlns="${uri}"`, `xmlns:unrelated="${uri}"`, 'xmlns:xsd="urn:other"']) {
      expect(parseResx(`<root ${declaration}>${row}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
  });

  it('allows the Microsoft schema annotation namespace on the RESX root only with its exact URI', () => {
    const schema = '<xsd:schema><xsd:element name="value" msdata:Ordinal="2"/></xsd:schema>';
    const row = '<data name="key"><value>  Saved  </value></data>';
    const doc = (uri: string) => `<root xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:msdata="${uri}">${schema}${row}</root>`;
    expect(parseResx(doc('urn:schemas-microsoft-com:xml-msdata'))).toEqual({ rows: [['key', '  Saved  ']], rejected: 0 });
    for (const uri of ['', 'urn:other', 'urn:schemas-microsoft-com:xml-msdata/']) {
      expect(parseResx(doc(uri))).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx(doc('urn:schemas-microsoft-com:xml-msdata').replace('<data name=', '<data msdata:Ordinal="1" name=')))
      .toEqual({ rows: [], rejected: 1 });
  });

  it('preserves value whitespace verbatim without xml:space, and empty values', () => {
    const noSpace = `<root><data name="p"><value>  padded  </value></data><data name="e"><value></value></data></root>`;
    expect(parseResx(noSpace).rows).toEqual([['p', '  padded  '], ['e', '']]);
  });

  it('rejects a later duplicate name even when the first entry was rejected', () => {
    const back = parseResx('<root><data name="a"><value>x<b/>y</value></data><data name="a"><value>ok</value></data></root>');
    expect(back.rows).toEqual([]);
    expect(back.rejected).toBe(2);
  });

  it('rejects ambiguous or malformed RESX values rather than choosing the first', () => {
    for (const value of ['<value>first</value><value>second</value>', '<value/><value>second</value>', '<value xml:space>first</value>', '<value>first', '<value><value>inner</value></value>']) {
      expect(parseResx(`<root><data name="k">${value}</data></root>`)).toEqual({ rows: [], rejected: 1 });
    }
  });

  it('does not read wrapped text as the resource value', () => {
    for (const wrapper of ['comment', 'extension']) {
      expect(parseResx(`<root><data name="k"><${wrapper}><value>Not a resource value</value></${wrapper}></data></root>`))
        .toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx('<root><data name="k"><comment>&lt;value&gt; is a note</comment><value> saved </value></data></root>'))
      .toEqual({ rows: [['k', ' saved ']], rejected: 0 });
  });

  it('rejects extra text and unsupported sibling elements in a RESX string resource', () => {
    const value = '<value>  Exact &amp; saved  </value>';
    for (const body of [`stray${value}`, `${value}&#32;`, `${value}<extra/>`, `<extra/>${value}<comment/>`,
      `<comment>Note</comment><extra>Other text</extra>${value}`]) {
      expect(parseResx(`<root><data name="key">${body}</data></root>`)).toEqual({ rows: [], rejected: 1 });
    }
    for (const body of [` \n${value}\t<comment>Note</comment> `, `<comment/>\t${value}`]) {
      expect(parseResx(`<root><data name="key">${body}</data></root>`))
        .toEqual({ rows: [['key', '  Exact & saved  ']], rejected: 0 });
    }
  });

  it('accepts a single attributed value or a self-closing empty value', () => {
    const text = `<root><data name="spaces"><value xml:space = 'preserve'>  padded  </value></data><data name="empty"><value /></data></root>`;
    expect(parseResx(text)).toEqual({ rows: [['spaces', '  padded  '], ['empty', '']], rejected: 0 });
  });

  it('rejects incomplete, nested and stray resource boundaries inside a complete root', () => {
    const good = '<data name="good"><value>Kept only when the file is valid</value></data>';
    for (const bad of ['<data name="x"><value>No closing data tag</value>', '</data>', '<data',
      '<data name="outer"><data name="inner"><value>x</value></data></data>']) {
      expect(parseResx(`<root>${good}${bad}</root>`)).toEqual({ rows: [], rejected: 1 });
    }
    const escaped = '<data name="literal"><value>&lt;/data&gt;</value></data>';
    expect(parseResx(`<root>${good}<!-- <data -->${escaped}</root>`)).toEqual({
      rows: [['good', 'Kept only when the file is valid'], ['literal', '</data>']], rejected: 0,
    });
  });

  it('does not harvest nested data as a flat RESX resource', () => {
    const good = '<data name="good"><value>Existing text</value></data>';
    const nested = '<data name="nested"><value>Not a root resource</value></data>';
    for (const wrapper of ['group', 'resheader', 'xsd:schema']) {
      expect(parseResx(`<root>${good}<${wrapper}>${nested}</${wrapper}></root>`)).toEqual({ rows: [], rejected: 1 });
    }
    expect(parseResx(`<root><xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema"><xsd:element name="data"/></xsd:schema>${good}</root>`))
      .toEqual({ rows: [['good', 'Existing text']], rejected: 0 });
  });

  it('rejects duplicate names, missing values and inner markup', () => {
    const dup = `<root><data name="k"><value>1</value></data><data name="k"><value>2</value></data></root>`;
    const dupBack = parseResx(dup);
    expect(dupBack.rows).toEqual([['k', '1']]);
    expect(dupBack.rejected).toBe(1);
    expect(parseResx('<root><data name="k"/></root>').rejected).toBe(1);
    expect(parseResx('<root><data name="k"><value>a<b>c</value></data></root>').rejected).toBe(1);
  });
});
