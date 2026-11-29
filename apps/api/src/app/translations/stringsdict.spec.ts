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
