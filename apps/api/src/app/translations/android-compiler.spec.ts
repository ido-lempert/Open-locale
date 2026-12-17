import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAndroidXml, toAndroidXml } from './android-xml';

const compiler = process.env.AAPT2_BIN;
const compilerSuite = compiler ? describe : describe.skip;
compilerSuite('Android export compiled with AAPT2', () => {
  it('keeps reference markers literal and preserves spaces in compiled text', () => {
    const root = mkdtempSync(join(tmpdir(), 'ol-android-compiler-'));
    try {
      const values = join(root, 'res', 'values');
      const output = join(root, 'compiled');
      mkdirSync(values, {recursive:true});
      mkdirSync(output);
      const file = join(values, 'strings.xml');
      const exported = toAndroidXml([
        ['saved_literal', '@string/label'], ['saved_theme', '?attr/title'], ['label', '  preserve  these  '],
        ['mixed_breaks', 'first\r\nsecond\rthird'],
      ], [['count', {one:'  one  ', other:'  many  '}]]);
      const escaped = String.raw`<string name="unicode_escape">\u00e9 \u263A \u0041B \\u263A</string>`;
      const input = exported.replace('</resources>', `${escaped}</resources>`);
      writeFileSync(file, input);
      expect(parseAndroidXml(input).rows).toContainEqual(['unicode_escape', String.raw`é ☺ AB \u263A`]);
      execFileSync(compiler!, ['compile', file, '-o', output], {timeout:10_000});
      const table = execFileSync(compiler!, ['dump', 'apc', join(output, 'values_strings.arsc.flat')], {encoding:'utf8', timeout:10_000});
      expect(table).toMatch(/string\/saved_literal\s+\(\) "@string\/label" src=/);
      expect(table).toMatch(/string\/saved_theme\s+\(\) "\?attr\/title" src=/);
      expect(table).toMatch(/string\/label\s+\(\) "  preserve  these  " src=/);
      expect(table).toContain('one="  one  "');
      expect(table).toContain('other="  many  "');
      expect(table).toMatch(/string\/unicode_escape\s+\(\) "é ☺ AB \\u263A" src=/);
      expect(table).toMatch(/string\/mixed_breaks\s+\(\) "first\r\n +second\rthird" src=/);
    } finally {
      rmSync(root, {recursive:true, force:true});
    }
  });
});
