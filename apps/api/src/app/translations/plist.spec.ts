import { parsePlist, toPlist } from './plist';

const wrap = (body: string) =>
  '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
  `<plist version="1.0">\n<dict>\n${body}</dict>\n</plist>\n`;

describe('Apple plist interchange', () => {
  it('reads key/string pairs, including empty values', () => {
    const { rows, rejected } = parsePlist(wrap('\t<key>greeting</key>\n\t<string>Hello</string>\n\t<key>empty</key>\n\t<string></string>\n'));
    expect(rejected).toBe(0);
    expect(rows).toEqual([['greeting', 'Hello'], ['empty', '']]);
  });

  it('decodes entities and keeps newlines', () => {
    const { rows } = parsePlist(wrap('\t<key>a &amp; b</key>\n\t<string>line one\nline two</string>\n'));
    expect(rows).toEqual([['a & b', 'line one\nline two']]);
  });

  it('rejects nested containers, typed values, duplicate keys and stray text', () => {
    expect(parsePlist(wrap('\t<key>a</key>\n\t<dict><key>b</key><string>c</string></dict>\n')).rejected).toBe(1);
    expect(parsePlist(wrap('\t<key>a</key>\n\t<array><string>b</string></array>\n')).rejected).toBe(1);
    expect(parsePlist(wrap('\t<key>a</key>\n\t<integer>3</integer>\n')).rejected).toBe(1);
    expect(parsePlist(wrap('\t<key>a</key>\n\t<true/>\n')).rejected).toBe(1);
    expect(parsePlist(wrap('\t<key>a</key>\n\t<string>1</string>\n\t<key>a</key>\n\t<string>2</string>\n')).rejected).toBe(1);
    expect(parsePlist(wrap('\t<key>a</key>\n')).rejected).toBe(1);
    expect(parsePlist('<!DOCTYPE plist [<!ENTITY x "y">]>\n<plist version="1.0"><dict></dict></plist>').rejected).toBe(1);
    expect(parsePlist('<plist version="1.0"><array></array></plist>').rejected).toBe(1);
  });

  it('round-trips its own export with sorted keys', () => {
    const rows: [string, string][] = [['b.key', 'two'], ['a.key', 'x < y & z']];
    const text = toPlist(rows);
    expect(text).toContain('<key>a.key</key>');
    expect(text).toContain('<string>x &lt; y &amp; z</string>');
    expect(parsePlist(text)).toEqual({ rows: [['a.key', 'x < y & z'], ['b.key', 'two']], rejected: 0 });
  });
});
