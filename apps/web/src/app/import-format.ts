// Maps an import file's extension to an import/export format kind.
// Deterministic: extension only, never content sniffing. Returns null for an
// unknown or missing extension; callers keep the user's explicit selection.
// Ambiguity resolved by convention: .xml is Android strings XML (XLIFF uses
// .xlf/.xliff); .json is the flat/nested JSON format (Flutter ARB uses .arb).
export type IoFormat = 'json' | 'csv' | 'android' | 'ios' | 'stringsdict' | 'po' | 'pot' | 'xliff' | 'properties' | 'qt' | 'php' | 'plist' | 'arb' | 'yaml' | 'xcstrings' | 'ini' | 'js' | 'srt' | 'stf' | 'reactnative' | 'resx';

const BY_EXTENSION: Record<string, IoFormat> = {
  json: 'json',
  csv: 'csv',
  xml: 'android',
  strings: 'ios',
  stringsdict: 'stringsdict',
  po: 'po',
  pot: 'pot',
  xlf: 'xliff',
  xliff: 'xliff',
  properties: 'properties',
  ts: 'qt',
  php: 'php',
  plist: 'plist',
  arb: 'arb',
  yaml: 'yaml',
  yml: 'yaml',
  xcstrings: 'xcstrings',
  ini: 'ini',
  js: 'js',
  srt: 'srt',
  stf: 'stf',
  reactnative: 'reactnative',
  resx: 'resx',
};

export function detectImportFormat(filename: string): IoFormat | null {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return null;
  const extension = base.slice(dot + 1).toLowerCase();
  return Object.prototype.hasOwnProperty.call(BY_EXTENSION, extension) ? BY_EXTENSION[extension] : null;
}
