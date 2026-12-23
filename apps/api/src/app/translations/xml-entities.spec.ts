import { decodeXmlEntities, hasUnresolvableEntity } from './xml-entities';

describe('XML numeric character references', () => {
  it('accepts zero-padded decimal and hexadecimal references and decodes once', () => {
    const text = '&#000000000000065; &#x00000000001F600; &amp;#000000000000065;';
    expect(hasUnresolvableEntity(text)).toBe(false);
    expect(decodeXmlEntities(text)).toBe('A 😀 &#000000000000065;');
    expect(decodeXmlEntities(`&#${'0'.repeat(512)}1114111;`)).toBe(String.fromCodePoint(0x10ffff));
  });

  it.each(['&#000000000000;', '&#x0000000000D800;', '&#x00000000110000;', '&#0000001114112;',
    `&#${'9'.repeat(512)};`, '&#00000065', '&#X00000041;'])('leaves invalid %s unresolvable', raw => {
    expect(hasUnresolvableEntity(raw)).toBe(true);
    expect(decodeXmlEntities(raw)).toBe(raw);
  });
});
