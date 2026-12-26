import { isStfWritableKey, parseStf, toStf } from './stf';

const fixture = [
  '# Use the Bilingual file to review translations.',
  '# Lines that begin with the # symbol are ignored during import.',
  'Language: German',
  'Language code: de',
  'Type: Bilingual',
  '------------------TRANSLATED-------------------',
  '# KEY\tLABEL\tTRANSLATION\tOUT OF DATE',
  'ButtonOrLink.Event.New_Event\tNew Event\tNeues Ereignis\t-',
  'CustomLabel.PKB2_Save\tSave & New\tSpeichern & Neu\t*',
  '# eyescream: skipped some',
  'CustomLabel.Multi\tOne\\ntwo\\tthree\tEins\\nzwei\\tdrei\t-',
  '------------------UNTRANSLATED-------------------',
  '# KEY\tLABEL',
  'CustomLabel.FAQ\tFAQ',
  'CustomLabel.Feedback\tFeedback',
  '',
].join('\n');

describe('Salesforce Translation (.stf) interchange', () => {
  it('reads translated rows, decodes escapes and counts untranslated rows', () => {
    expect(parseStf(fixture, 'de')).toEqual({
      rows: [
        ['ButtonOrLink.Event.New_Event', 'Neues Ereignis'],
        ['CustomLabel.PKB2_Save', 'Speichern & Neu'],
        ['CustomLabel.Multi', 'Eins\nzwei\tdrei'],
      ],
      rejected: 0,
      untranslatedSkipped: 2,
    });
  });

  it('rejects a language code that does not match the import locale', () => {
    expect(parseStf(fixture, 'fr')).toEqual({ rows: [], rejected: 0, untranslatedSkipped: 2, localeError: 'mismatch' });
    expect(parseStf(fixture, 'de-DE').localeError).toBe('mismatch');
    expect(parseStf(fixture, 'DE').localeError).toBeUndefined();
    expect(parseStf(fixture).localeError).toBeUndefined();
  });

  it('rejects rows outside the subset instead of dropping them', () => {
    expect(parseStf('Key\tLabel\tValue\t-\n').rejected).toBe(1);
    expect(parseStf('------------------TRANSLATED-------------------\nKey\tLabel\n').rejected).toBe(1);
    expect(parseStf('------------------UNTRANSLATED-------------------\nOnlyKey\n').rejected).toBe(1);
    expect(parseStf('------------------TRANSLATED-------------------\n\tLabel\tValue\t-\n').rejected).toBe(1);
  });

  it('rejects a duplicate key without keeping the second row', () => {
    const text = '------------------TRANSLATED-------------------\nA\tl\tfirst\t-\nA\tl\tsecond\t-\n';
    expect(parseStf(text, 'he')).toEqual({ rows: [['A', 'first']], rejected: 1, untranslatedSkipped: 0 });
  });

  it('counts a translated row with an empty translation as untranslated', () => {
    const text = '------------------TRANSLATED-------------------\nA\tl\t\t-\n';
    expect(parseStf(text, 'he')).toEqual({ rows: [], rejected: 0, untranslatedSkipped: 1 });
  });

  it('exports a bilingual file its own reader imports unchanged', () => {
    const text = toStf([
      { key: 'B', label: 'Two', value: 'zwei' },
      { key: 'A', label: 'One\ttab', value: 'eins\\zwei' },
    ], 'de');
    expect(text).toContain('Language code: de\n');
    expect(text).toContain('------------------TRANSLATED-------------------\n# KEY\tLABEL\tTRANSLATION\tOUT OF DATE\nA\tOne\\ttab\teins\\\\zwei\t-\nB\tTwo\tzwei\t-\n');
    expect(parseStf(text, 'de')).toEqual({
      rows: [['A', 'eins\\zwei'], ['B', 'zwei']],
      rejected: 0,
      untranslatedSkipped: 0,
    });
    expect(parseStf(toStf([], 'he'), 'he')).toEqual({ rows: [], rejected: 0, untranslatedSkipped: 0 });
  });

  it('recognizes keys a tab-separated file can carry', () => {
    expect(isStfWritableKey('CustomLabel.A')).toBe(true);
    expect(isStfWritableKey('')).toBe(false);
    expect(isStfWritableKey('a\tb')).toBe(false);
    expect(isStfWritableKey('a\nb')).toBe(false);
  });
});
