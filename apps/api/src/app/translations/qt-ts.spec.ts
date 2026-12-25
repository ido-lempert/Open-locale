import { parseQtTs, toQtTs } from './qt-ts';

describe('Qt Linguist .ts interchange', () => {
  const doc = (messages: string, attributes = ' version="2.1" language="fr"') =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE TS>\n<TS${attributes}>\n<context>\n    <name>MainWindow</name>\n${messages}</context>\n</TS>\n`;

  it('reads source/translation pairs, using the source as the key', () => {
    const { rows, rejected } = parseQtTs(doc(
      '    <message>\n        <source>Hello</source>\n        <translation>Bonjour</translation>\n    </message>\n'));
    expect(rejected).toBe(0);
    expect(rows).toEqual([['Hello', 'Bonjour']]);
  });

  it('decodes entities and keeps multi-line translations', () => {
    const { rows } = parseQtTs(doc(
      '    <message>\n        <source>Fish &amp; chips</source>\n        <translation>Poisson\n&amp; frites</translation>\n    </message>\n'));
    expect(rows).toEqual([['Fish & chips', 'Poisson\n& frites']]);
  });

  it('skips unfinished messages instead of importing an empty translation', () => {
    const { rows, rejected } = parseQtTs(doc(
      '    <message>\n        <source>A</source>\n        <translation type="unfinished"></translation>\n    </message>\n' +
      '    <message>\n        <source>B</source>\n        <translation>Bee</translation>\n    </message>\n'));
    expect(rejected).toBe(0);
    expect(rows).toEqual([['B', 'Bee']]);
  });

  it('counts duplicate sources and obsolete or vanished messages as rejected', () => {
    const { rows, rejected } = parseQtTs(doc(
      '    <message>\n        <source>A</source>\n        <translation>One</translation>\n    </message>\n' +
      '    <message>\n        <source>A</source>\n        <translation>Two</translation>\n    </message>\n' +
      '    <message obsolete="true">\n        <source>B</source>\n        <translation>Bee</translation>\n    </message>\n' +
      '    <message vanished="true">\n        <source>C</source>\n        <translation>Cee</translation>\n    </message>\n'));
    expect(rows).toEqual([['A', 'One']]);
    expect(rejected).toBe(3);
  });

  it('accepts and ignores lupdate metadata inside a message', () => {
    const { rows, rejected } = parseQtTs(doc(
      '    <message>\n        <location filename="main.cpp" line="42"/>\n        <source>Hello</source>\n' +
      '        <comment>Shown on the start screen</comment>\n        <extracomment>Translator note</extracomment>\n' +
      '        <translatorcomment>keep it short</translatorcomment>\n        <oldsource>Hi</oldsource>\n' +
      '        <translation>Bonjour</translation>\n    </message>\n'));
    expect(rejected).toBe(0);
    expect(rows).toEqual([['Hello', 'Bonjour']]);
  });

  it('rejects a message that carries an element outside the known set', () => {
    const { rows, rejected } = parseQtTs(doc(
      '    <message>\n        <source>A</source>\n        <weird/>\n        <translation>One</translation>\n    </message>\n'));
    expect(rows).toEqual([]);
    expect(rejected).toBe(1);
  });

  it('rejects a numerus form count that does not match the locale, unknown attributes and DTD entities', () => {
    const fr = parseQtTs(doc(
      '    <message numerus="yes">\n        <source>files</source>\n        <translation>\n            <numerusform>fichier</numerusform>\n            <numerusform>fichiers</numerusform>\n        </translation>\n    </message>\n'));
    expect(fr).toEqual({ rows: [], plurals: [['files', { one: 'fichier', other: 'fichiers' }]], rejected: 0 });
    expect(parseQtTs(doc(
      '    <message numerus="yes">\n        <source>files</source>\n        <translation><numerusform>only one</numerusform></translation>\n    </message>\n')).rejected).toBe(1);
    expect(parseQtTs(doc(
      '    <message>\n        <source>A</source>\n        <translation>One</translation>\n    </message>\n', ' version="2.1" bogus="1"')).rejected).toBe(1);
    expect(parseQtTs('<!DOCTYPE TS [<!ENTITY x "y">]>\n<TS version="2.1"></TS>').rejected).toBe(1);
    expect(parseQtTs('<TS version="2.1"><context><name>X</name><message><source>A</source><translation>One</translation></message><extra/></context></TS>').rejected).toBe(1);
  });

  it('round-trips its own export', () => {
    const rows: [string, string][] = [['home.welcome', 'Bienvenue'], ['a & b', 'x < y']];
    const text = toQtTs(rows, 'fr');
    expect(text).toContain('<TS version="2.1" language="fr">');
    expect(text).toContain('<source>a &amp; b</source>');
    expect(parseQtTs(text)).toEqual({ rows, plurals: [], rejected: 0 });
  });
});
