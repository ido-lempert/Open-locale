import { parsePhpArray, toPhpArray } from './php-array';

describe('PHP array interchange', () => {
  it('reads single-quoted key/value pairs and unescapes quotes and backslashes', () => {
    const { rows, rejected } = parsePhpArray("<?php\n\nreturn [\n    'greeting' => 'Hello',\n    'quote' => 'it\\'s here',\n    'path' => 'a\\\\b',\n];\n");
    expect(rejected).toBe(0);
    expect(rows).toEqual([['greeting', 'Hello'], ['quote', "it's here"], ['path', 'a\\b']]);
  });

  it('keeps empty values and rejects duplicate keys', () => {
    const { rows, rejected } = parsePhpArray("<?php return [ 'a' => '', 'a' => 'second', 'b' => 'bee' ];");
    expect(rows).toEqual([['a', ''], ['b', 'bee']]);
    expect(rejected).toBe(1);
  });

  it('rejects anything outside the subset', () => {
    expect(parsePhpArray("<?php return [ 'a' => \"interpolated $x\" ];").rejected).toBe(1);
    expect(parsePhpArray("<?php return [ 'a' => ['nested'] ];").rejected).toBe(1);
    expect(parsePhpArray("<?php return array( 'a' => 'b' );").rejected).toBe(1);
    expect(parsePhpArray("<?php return [ 'a' => 'b' . 'c' ];").rejected).toBe(1);
    expect(parsePhpArray("<?php return [ 'a' => 'b' ]; // trailing").rejected).toBe(1);
    expect(parsePhpArray('not php at all').rejected).toBe(1);
  });

  it('round-trips its own export with sorted keys', () => {
    const rows: [string, string][] = [['b.key', "it's"], ['a.key', 'back\\slash']];
    const text = toPhpArray(rows);
    expect(text).toContain("    'a.key' => 'back\\\\slash',");
    expect(text).toContain("    'b.key' => 'it\\'s',");
    expect(parsePhpArray(text)).toEqual({ rows: [['a.key', 'back\\slash'], ['b.key', "it's"]], rejected: 0 });
  });
});
