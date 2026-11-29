import { parseCsv, toCsv } from './csv';

describe('csv', () => {
  it('round-trips plain and special values', () => {
    const rows: [string, string][] = [
      ['app.title', 'My App'],
      ['msg.quote', 'He said "hi", loudly'],
      ['msg.multi', 'line1\nline2'],
      ['msg.crlf', 'a\r\nb'],
    ];
    const parsed = parseCsv(toCsv(rows));
    expect(parsed.rows).toEqual(rows);
    expect(parsed.rejected).toBe(0);
  });
  it('rejects unterminated quotes, bare quotes and text after a closing quote', () => {
    for (const text of ['a,"unfinished', 'a,un"quoted"', 'a,"closed"tail', '"']) {
      expect(parseCsv(text).rejected).toBeGreaterThan(0);
    }
  });
  it('accepts quoted empty fields and escaped quotes at EOF', () => {
    expect(parseCsv('"a",""').rows).toEqual([['a', '']]);
    expect(parseCsv('"a","b""c"')).toEqual({ rows: [['a', 'b"c']], rejected: 0 });
  });

  it('accepts standalone CR and mixed row endings without dropping quoted CR', () => {
    expect(parseCsv('key,value\ra,one\rb,two\r')).toEqual({ rows: [['a', 'one'], ['b', 'two']], rejected: 0 });
    expect(parseCsv('key,value\r\na,"x\ry"\rb,two\nc,three\r\n')).toEqual({ rows: [['a', 'x\ry'], ['b', 'two'], ['c', 'three']], rejected: 0 });
  });

  it('rejects missing columns but accepts explicit blank values and skips empty lines', () => {
    for (const text of ['a', '"a"\n', '""']) expect(parseCsv(text).rejected).toBe(1);
    expect(parseCsv('key,value\n\na,\r\n\r')).toEqual({ rows: [['a', '']], rejected: 0 });
  });

  it('consumes only a leading BOM and preserves BOM characters inside fields', () => {
    for (const header of ['key,value', '"key","value"']) {
      expect(parseCsv('\ufeff'+header+'\na,"x\ufeffy"')).toEqual({ rows: [['a', 'x\ufeffy']], rejected: 0 });
    }
    expect(parseCsv('\ufeff"a",b')).toEqual({ rows: [['a', 'b']], rejected: 0 });
    expect(parseCsv('key,value\n\ufeffa,b')).toEqual({ rows: [['\ufeffa', 'b']], rejected: 0 });
  });

  it('drops a key,value header', () => {
    expect(parseCsv('key,value\na,b\n').rows).toEqual([['a', 'b']]);
  });
  it('accepts LF and CRLF endings', () => {
    expect(parseCsv('a,1\r\nb,2\n').rows).toEqual([['a', '1'], ['b', '2']]);
  });
  it('handles empty values and unicode', () => {
    expect(parseCsv('a,\nb,שלום\n').rows).toEqual([['a', ''], ['b', 'שלום']]);
  });
  it('safe mode shields formula prefixes, raw mode preserves them', () => {
    const rows: [string, string][] = [
      ['k1', '=HYPERLINK("http://evil")'],
      ['k2', '+cmd'],
      ['k3', '-2+3'],
      ['k4', '@mention'],
      ['k5', '\tleading-tab'],
      ['k6', 'plain'],
      ['k7', '  =padded()'],
      ['k8', '\n=lf-prefixed'],
      ['k9', '  plain-padded'],
    ];
    const safe = toCsv(rows, { spreadsheetSafe: true });
    for (const p of ["'=HYPERLINK", "'+cmd", "'-2+3", "'@mention", "'  =padded()", "'\n=lf-prefixed"]) expect(safe).toContain(p);
    expect(safe).toContain('k6,plain');
    expect(safe).toContain('k9,  plain-padded'); // leading space alone is harmless
    const raw = toCsv(rows);
    expect(raw).toContain('=HYPERLINK'); // CSV-escaped but unprefixed
    expect(raw).not.toContain("'=HYPERLINK");
    expect(raw).toContain('+cmd');
    expect(parseCsv(raw).rows).toEqual(rows); // raw roundtrip is lossless
    // delimiter/quote/newline breakout stays one field through roundtrip
    const nasty: [string, string][] = [['k,nasty', 'x,"y\n=d']];
    expect(parseCsv(toCsv(nasty)).rows).toEqual(nasty);
  });
});
