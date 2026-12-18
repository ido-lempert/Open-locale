import { parseStringsdict, toStringsdict } from './stringsdict';

describe('stringsdict comments', () => {
  const entry = '<key>ghost</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>disabled</string></dict>';
  it('does not parse disabled entries or a commented root', () => {
    expect(parseStringsdict('<plist><dict><!-- '+entry+' --></dict></plist>')).toEqual({ plurals: [], rejected: 0 });
    expect(parseStringsdict('<!-- <plist><dict>'+entry+'</dict></plist> -->').rejected).toBeGreaterThan(0);
  });
  it('preserves escaped literal comment text', () => {
    const plurals: [string, Record<string, string>][] = [['live', { other: '<!-- literal -->' }]];
    expect(parseStringsdict(toStringsdict(plurals))).toEqual({ plurals, rejected: 0 });
  });
  it('rejects invalid and unfinished comments', () => {
    for (const text of ['<plist><!-- unfinished', '<plist><!-- bad -- inner --></plist>']) expect(parseStringsdict(text).rejected).toBeGreaterThan(0);
  });
});

describe('stringsdict character references', () => {
  const document = (name: string, form: string) =>
    `<plist><dict><key>${name}</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>${form}</string></dict></dict></plist>`;
  it('decodes decimal, hex and supplementary references in key names and forms only once', () => {
    expect(parseStringsdict(document('caf&#233;.&#x1F680;', 'A&#32;B &#x1F680; &amp;#65;'))).toEqual({
      plurals: [['café.🚀', { other: 'A B 🚀 &#65;' }]], rejected: 0,
    });
  });
  it('rejects unresolved or invalid references in key names and forms', () => {
    for (const invalid of ['&unknown;', '&#0;', '&#xD800;', 'bare & sign']) {
      expect(parseStringsdict(document(invalid, 'valid'))).toEqual({ plurals: [], rejected: 1 });
      expect(parseStringsdict(document('valid', invalid))).toEqual({ plurals: [], rejected: 1 });
    }
  });
});

describe('stringsdict plural dictionary values', () => {
  const document = (content: string) => '<plist><dict><key>count</key><dict>' +
    '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>' +
    content + '</dict></dict></plist>';
  it('rejects a document with a non-string plural form rather than silently dropping the form', () => {
    expect(parseStringsdict(document('<key>one</key><integer>1</integer><key>other</key><string>items</string>')))
      .toEqual({ plurals: [], rejected: 1 });
  });
  it('reads a self-closing plural string as explicitly empty', () => {
    const xml = document('<key>one</key><string>single</string><key>other</key><string />');
    expect(parseStringsdict(xml)).toEqual({plurals:[['count',{one:'single',other:''}]],rejected:0});
  });
  it('does not confuse self-closing non-strings or a duplicate empty form with a valid string', () => {
    for (const fields of ['<key>other</key><dict/>', '<key>other</key><string/><key>other</key><string>duplicate</string>']) {
      expect(parseStringsdict(document(fields))).toEqual({plurals:[],rejected:1});
    }
  });
  it('keeps empty string forms and accepts the spec and forms in any order', () => {
    const input = '<plist><dict><key>count</key><dict><key>other</key><string></string>' +
      '<key>NSStringFormatValueTypeKey</key><string>ld</string>' +
      '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>' +
      '<key>one</key><string>single</string></dict></dict></plist>';
    expect(parseStringsdict(input)).toEqual({ plurals: [['count', { other: '', one: 'single' }]], rejected: 0 });
  });
});

describe('stringsdict single wrapped plural rule', () => {
  const rule = '<dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>' +
    '<key>NSStringFormatValueTypeKey</key><string>d</string><key>one</key><string>%d item</string>' +
    '<key>other</key><string>%d items</string></dict>';
  const wrap = (format: string, name: string, extra = '') => '<plist><dict><key>items</key><dict>' +
    `<key>NSStringLocalizedFormatKey</key><string>${format}</string><key>${name}</key>${rule}${extra}</dict></dict></plist>`;
  it('reads one named plural rule from a localized format placeholder', () => {
    expect(parseStringsdict(wrap('%#@files@','files'))).toEqual({plurals:[['items',{one:'%d item',other:'%d items'}]],rejected:0});
  });
  it('accepts XML whitespace before the ends of dictionary and field tags', () => {
    const xml = wrap('%#@files@','files').replace(/<(\/?)(dict|key|string)>/g, '<$1$2 \t\r\n>')
      .replace('%d items', '  %d items  ');
    expect(parseStringsdict(xml)).toEqual({plurals:[['items',{one:'%d item',other:'  %d items  '}]],rejected:0});
    for (const malformed of [xml.replace('<string ', '<string unexpected="1" '), xml.replace('<key ', '<key\u00a0')]) {
      expect(parseStringsdict(malformed)).toEqual({plurals:[],rejected:1});
    }
  });
  it('exports the established flat forms in a usable Apple wrapper with a matching variable', () => {
    const plurals: [string, Record<string, string>][] = [['item.count', {one:'%d & file', other:'%d files'}]];
    const xml = toStringsdict(plurals);
    expect(xml).toMatch(/<key>NSStringLocalizedFormatKey<\/key>\s*<string>%#@count@<\/string>\s*<key>count<\/key>\s*<dict>/);
    expect(xml).toContain('<string>%d &amp; file</string>');
    expect(parseStringsdict(xml)).toEqual({plurals,rejected:0});
  });
  it('rejects surrounding text, missing variables and multiple rules instead of discarding them', () => {
    for (const xml of [wrap('Found %#@files@','files'), wrap('%#@files@','other'),
      wrap('%#@files@','files',`<key>another</key>${rule}`), wrap('%#@files@','files').replace('<string>d</string>','<string>ld</string>')]) {
      expect(parseStringsdict(xml)).toEqual({plurals:[],rejected:1});
    }
  });
});

describe('stringsdict document structure', () => {
  it('requires a complete plist-wrapped dictionary and rejects stray content', () => {
    for (const input of ['<plist><dict></dict>', '<plist></plist>', '<plist><array/></plist>',
      '<plist><dict></dict></plist> trailing text', '<plist><dict><integer>1</integer></dict></plist>']) {
      expect(parseStringsdict(input)).toEqual({ plurals: [], rejected: 1 });
    }
  });
  it('accepts an empty plist dictionary with or without an XML declaration', () => {
    for (const input of ['<plist><dict/></plist>', `\uFEFF<?xml version='1.0' encoding='UTF-8'?>\n<plist version='1.0'><dict></dict></plist>`]) {
      expect(parseStringsdict(input)).toEqual({ plurals: [], rejected: 0 });
    }
  });
});

describe('stringsdict Apple plist header', () => {
  const header = '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">';
  const body = '<plist version="1.0"><dict/></plist>';
  it('accepts the standard plist declaration ahead of the root', () => {
    const xml = '<?xml version="1.0"?>\n' + header + '\n' + body;
    expect(parseStringsdict(xml)).toEqual({plurals:[],rejected:0});
    expect(parseStringsdict(header.replace(/"/g,"'") + body)).toEqual({plurals:[],rejected:0});
  });
  it('rejects different, duplicate and misplaced declarations', () => {
    for (const text of [
      '<!DOCTYPE plist>' + body, header + header + body, body + header,
      header.replace('PropertyList-1.0.dtd','PropertyList-2.0.dtd') + body,
    ]) expect(parseStringsdict(text)).toEqual({plurals:[],rejected:1});
  });
});

describe('stringsdict line endings', () => {
  it('treats physical CRLF and CR as LF but preserves explicit carriage return references', () => {
    const input = '<plist><dict><key>lines</key><dict>' +
      '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>' +
      '<key>other</key><string>one\r\ntwo\rthree&#13;four</string></dict></dict></plist>';
    expect(parseStringsdict(input)).toEqual({ plurals: [['lines', { other: 'one\ntwo\nthree\rfour' }]], rejected: 0 });
  });
  it('exports stored carriage returns as references so a plist reader preserves them', () => {
    const plurals: [string, Record<string, string>][] = [['lines', { other: 'one\r\ntwo\rthree' }]];
    const output = toStringsdict(plurals);
    expect(output).toContain('<string>one&#13;\ntwo&#13;three</string>');
    expect(parseStringsdict(output)).toEqual({ plurals, rejected: 0 });
  });
});
