import { parseXcstrings, toXcstrings } from './xcstrings';

const catalog = (strings: string, extra = '') =>
  `{"sourceLanguage":"en","version":"1.0"${extra},"strings":{${strings}}}`;

describe('Apple .xcstrings interchange', () => {
  it('imports the selected language and reads state as metadata only', () => {
    const text = catalog('"Hello" : {"comment":"greeting","extractionState":"manual","localizations":{' +
      '"he" : {"stringUnit" : {"state" : "translated","value" : "שלום"}},' +
      '"de" : {"stringUnit" : {"state" : "new","value" : "Hallo"}}}}');
    expect(parseXcstrings(text, 'he')).toEqual({ rows: [['Hello', 'שלום']], plurals: [], rejected: 0, skipped: 0 });
    expect(parseXcstrings(text, 'de')).toEqual({ rows: [['Hello', 'Hallo']], plurals: [], rejected: 0, skipped: 0 });
  });

  it('imports a plural localization as one plural key with its forms', () => {
    const text = catalog('"%lld items" : {"localizations":{"he":{"variations":{"plural":{' +
      '"one":{"stringUnit":{"state":"translated","value":"פריט"}},' +
      '"other":{"stringUnit":{"state":"translated","value":"פריטים"}}}}}}}');
    expect(parseXcstrings(text, 'he')).toEqual({
      rows: [['%lld items', 'פריטים']],
      plurals: [['%lld items', { one: 'פריט', other: 'פריטים' }]],
      rejected: 0, skipped: 0,
    });
  });

  it('skips a language the catalog does not carry and a source-only string', () => {
    const text = catalog('"A" : {"localizations":{"de":{"stringUnit":{"value":"A de"}}}}');
    expect(parseXcstrings(text, 'he')).toEqual({ rows: [], plurals: [], rejected: 0, skipped: 1 });
    const sourceOnly = catalog('"B" : {"shouldTranslate":false,"localizations":{"he":{"stringUnit":{"value":"B"}}}}');
    expect(parseXcstrings(sourceOnly, 'he')).toEqual({
      rows: [], plurals: [], rejected: 0, skipped: 0, nonTranslatableSkipped: 1,
    });
  });

  it('rejects shapes outside the subset instead of dropping them', () => {
    const unit = (body: string) => catalog(`"K" : {${body}}`);
    const localize = (body: string) => unit(`"localizations":{"he":{${body}}}`);
    const cases = [
      '{"sourceLanguage":"en","version":"1.1","strings":{}}',
      '{"version":"1.0","strings":{}}',
      '{"sourceLanguage":"en","version":"1.0","strings":{},"extra":1}',
      '{"sourceLanguage":"en","version":"1.0","strings":[]}',
      unit('"substitutions":{"a":{"stringUnit":{"value":"x"}}}'),
      unit('"localizations":{"he":{"variations":{"device":{"iphone":{"stringUnit":{"value":"x"}}}}}}'),
      localize('"variations":{"plural":{"lots":{"stringUnit":{"value":"x"}}}}'),
      localize('"variations":{"plural":{}}'),
      localize('"stringUnit":{"value":"x"},"variations":{"plural":{"other":{"stringUnit":{"value":"y"}}}}'),
      localize('{}'),
      localize('"stringUnit":{"state":"rejected","value":"x"}'),
      localize('"stringUnit":{"value":1}'),
      localize('"stringUnit":{"value":"x","comment":"y"}'),
      unit('"comment":1'),
      unit('"extractionState":"unknown"'),
      unit('"shouldTranslate":"no"'),
      catalog('"K" : {"localizations":{"he":{"stringUnit":{"value":"x"}}}},"K" : {"localizations":{"he":{"stringUnit":{"value":"y"}}}}'),
      'not json',
      '[]',
    ];
    for (const text of cases) {
      expect(parseXcstrings(text, 'he')).toEqual({ rows: [], plurals: [], rejected: 1, skipped: 0 });
    }
  });

  it('exports a catalog its own reader imports unchanged', () => {
    const simple = toXcstrings([{ key: 'Hello', value: 'שלום' }], 'en', 'he');
    expect(parseXcstrings(simple, 'he')).toEqual({ rows: [['Hello', 'שלום']], plurals: [], rejected: 0, skipped: 0 });
    const plural = toXcstrings([{ key: 'items', value: 'items', forms: { other: 'items', one: 'item' } }], 'en', 'he');
    expect(parseXcstrings(plural, 'he')).toEqual({
      rows: [['items', 'items']], plurals: [['items', { one: 'item', other: 'items' }]], rejected: 0, skipped: 0,
    });
    expect(plural).toContain('"sourceLanguage" : "en"');
    expect(plural).toContain('"version" : "1.0"');
  });
});
