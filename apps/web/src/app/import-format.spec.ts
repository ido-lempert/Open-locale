import { detectImportFormat } from './import-format';

describe('detectImportFormat', () => {
  it('maps every supported extension', () => {
    expect(detectImportFormat('en.json')).toBe('json');
    expect(detectImportFormat('de.CSV')).toBe('csv');
    expect(detectImportFormat('strings.xml')).toBe('android');
    expect(detectImportFormat('Localizable.strings')).toBe('ios');
    expect(detectImportFormat('app.po')).toBe('po');
    expect(detectImportFormat('app.xlf')).toBe('xliff');
    expect(detectImportFormat('app.xliff')).toBe('xliff');
    expect(detectImportFormat('messages.properties')).toBe('properties');
    expect(detectImportFormat('app_en.arb')).toBe('arb');
    expect(detectImportFormat('en.yaml')).toBe('yaml');
    expect(detectImportFormat('en.yml')).toBe('yaml');
    expect(detectImportFormat('Strings.resx')).toBe('resx');
    expect(detectImportFormat('messages.pot')).toBe('pot');
    expect(detectImportFormat('Localizable.xcstrings')).toBe('xcstrings');
    expect(detectImportFormat('lang.ini')).toBe('ini');
    expect(detectImportFormat('messages.js')).toBe('js');
    expect(detectImportFormat('movie.en.srt')).toBe('srt');
    expect(detectImportFormat('labels_de.stf')).toBe('stf');
  });

  it('returns null for unknown or missing extensions', () => {
    expect(detectImportFormat('notes.txt')).toBeNull();
    expect(detectImportFormat('Makefile')).toBeNull();
    expect(detectImportFormat('.po')).toBeNull();
    expect(detectImportFormat('archive.')).toBeNull();
  });

  it('uses the basename only and is case-insensitive', () => {
    expect(detectImportFormat('/tmp/dir/sub/en.YAML')).toBe('yaml');
    expect(detectImportFormat('C:\\locales\\app.PO')).toBe('po');
  });
});

describe('detectImportFormat edge cases', () => {
  it('uses only the last extension of multi-dot names', () => {
    expect(detectImportFormat('app.en.json')).toBe('json');
    expect(detectImportFormat('backup.json.txt')).toBeNull();
  });
  it('maps stringsdict separately from strings', () => {
    expect(detectImportFormat('Localizable.stringsdict')).toBe('stringsdict');
    expect(detectImportFormat('Localizable.STRINGS')).toBe('ios');
  });
  it('does not sniff content-like names or similar extensions', () => {
    expect(detectImportFormat('xliff')).toBeNull();
    expect(detectImportFormat('en.jsonc')).toBeNull();
    expect(detectImportFormat('en.xliff2')).toBeNull();
  });
  it('only recognizes extensions explicitly listed as translation formats', () => {
    expect(detectImportFormat('export.constructor')).toBeNull();
    expect(detectImportFormat('export.__proto__')).toBeNull();
  });
  it('treats dotfiles and trailing-dot names as unknown', () => {
    expect(detectImportFormat('.json')).toBeNull();
    expect(detectImportFormat('dir.json/')).toBeNull();
    expect(detectImportFormat('')).toBeNull();
  });
  it('ignores dots in directory names', () => {
    expect(detectImportFormat('/a.b/c.d/Makefile')).toBeNull();
    expect(detectImportFormat('v1.2\\strings.xml')).toBe('android');
  });
});
