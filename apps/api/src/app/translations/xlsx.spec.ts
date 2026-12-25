import { buildZip } from './zip';
import { parseXlsx, toXlsx, xlsxSheetName, xlsxSheetXml } from './xlsx';

const workbook = (sheetXml: string, extra: { name: string; data: Buffer }[] = [], target = 'worksheets/sheet1.xml') =>
  buildZip([
    { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
    { name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>') },
    { name: `xl/${target}`, data: Buffer.from(sheetXml) },
    ...extra,
  ]);
const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
const inline = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
const HEADER = `<row r="1">${inline('A1', 'Key')}${inline('B1', 'Value')}</row>`;

describe('xlsx import', () => {
  it('reads inline strings, ignores extra columns and keeps empty values', () => {
    const buf = workbook(sheet(HEADER +
      `<row r="2">${inline('A2', 'app.title')}${inline('B2', 'My App')}</row>` +
      `<row r="3">${inline('A3', 'msg.quote')}${inline('B3', 'He said &quot;hi&quot;, loudly')}</row>` +
      `<row r="4">${inline('A4', 'msg.empty')}${inline('B4', '')}</row>` +
      `<row r="5">${inline('A5', 'msg.extra')}${inline('B5', 'kept')}${inline('C5', 'ignored')}</row>`));
    expect(parseXlsx(buf)).toEqual({
      rows: [['app.title', 'My App'], ['msg.quote', 'He said "hi", loudly'], ['msg.empty', ''], ['msg.extra', 'kept']],
      rejected: 0,
      duplicate: false,
    });
  });

  it('reads shared strings, including rich-text runs and literal numeric cells', () => {
    const shared = '<sst><si><t>app.title</t></si><si><r><t>Rich </t></r><r><t>text</t></r></si><si><t>msg.count</t></si></sst>';
    const buf = workbook(sheet(HEADER +
      '<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c></row>' +
      '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"><v>42</v></c></row>'),
      [{ name: 'xl/sharedStrings.xml', data: Buffer.from(shared) }]);
    expect(parseXlsx(buf)).toEqual({ rows: [['app.title', 'Rich text'], ['msg.count', '42']], rejected: 0, duplicate: false });
  });

  it('rejects a sheet without the Key,Value header and a body that is not a zip', () => {
    expect(parseXlsx(workbook(sheet(`<row r="1">${inline('A1', 'name')}${inline('B1', 'text')}</row>`))).error).toBe('header');
    expect(parseXlsx(Buffer.from('not a zip at all')).error).toBe('zip');
    expect(parseXlsx(workbook('<worksheet><sheetData/></worksheet>')).error).toBe('header');
  });

  it('reports a duplicate key and a cell pointing at a missing shared string', () => {
    const dup = workbook(sheet(HEADER +
      `<row r="2">${inline('A2', 'same')}${inline('B2', 'one')}</row>` +
      `<row r="3">${inline('A3', 'same')}${inline('B3', 'two')}</row>`));
    expect(parseXlsx(dup)).toEqual({ rows: [['same', 'one']], rejected: 0, duplicate: true });
    const missing = workbook(sheet(HEADER + '<row r="2"><c r="A2" t="s"><v>7</v></c><c r="B2" t="inlineStr"><is><t>x</t></is></c></row>'));
    expect(parseXlsx(missing)).toEqual({ rows: [], rejected: 1, duplicate: false });
    const noKey = workbook(sheet(HEADER + `<row r="2">${inline('B2', 'orphan')}</row>`));
    expect(parseXlsx(noKey)).toEqual({ rows: [], rejected: 1, duplicate: false });
  });

  it('falls back to the first worksheet path when the workbook rels are absent', () => {
    const buf = buildZip([
      { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet(HEADER + `<row r="2">${inline('A2', 'k')}${inline('B2', 'v')}</row>`)) },
    ]);
    expect(parseXlsx(buf)).toEqual({ rows: [['k', 'v']], rejected: 0, duplicate: false });
  });

  it('writes a workbook that reads back the same rows', () => {
    const rows: [string, string][] = [
      ['app.title', 'My App'],
      ['msg.quote', 'He said "hi", loudly'],
      ['msg.space', '  padded  '],
      ['msg.multi', 'line1\nline2'],
      ['msg.markup', 'A & B <tag>'],
      ['files[one]', 'קובץ'],
      ['files[other]', 'קבצים'],
    ];
    expect(parseXlsx(toXlsx(xlsxSheetXml(rows)))).toEqual({ rows, rejected: 0, duplicate: false });
    expect(xlsxSheetName('a/b:c*d?e[f]g')).toBe('a b c d e f g');
    expect(xlsxSheetName('')).toBe('Translations');
    expect(xlsxSheetName('x'.repeat(40))).toHaveLength(31);
  });
});
