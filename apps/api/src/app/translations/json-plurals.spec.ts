import { pluralJsonValue, readPluralJsonValue, splitJsonPluralObjects } from './json-plurals';

describe('JSON plural objects', () => {
  it('splits a category object into plural forms and keeps the other form as the value', () => {
    const { entries, plurals } = splitJsonPluralObjects({
      items: { one: 'item', other: 'items' },
      plain: 'text',
      nested: { section: { title: 'T' } },
    });
    expect(entries).toEqual({ items: 'items', plain: 'text', nested: { section: { title: 'T' } } });
    expect(plurals).toEqual({ items: { one: 'item', other: 'items' } });
  });

  it('leaves objects that are not category maps, including arrays and non-strings', () => {
    for (const value of [{ one: 'a' }, { one: 1, other: 'b' }, { other: ['x'] }, { a: 'b', other: 'c' },
      ['one', 'other'], null]) {
      const { entries, plurals } = splitJsonPluralObjects({ key: value });
      expect(entries).toEqual({ key: value });
      expect(plurals).toEqual({});
    }
  });

  it('carries plural forms as one JSON value and reads them back', () => {
    expect(pluralJsonValue({ other: 'items', one: 'item' })).toBe('{"one":"item","other":"items"}');
    expect(readPluralJsonValue('{"one":"item","other":"items"}')).toEqual({ one: 'item', other: 'items' });
    for (const text of ['items', '{"a":"b"}', '{not json}', '["one"]', '', '{one:"x"}']) {
      expect(readPluralJsonValue(text)).toBeNull();
    }
  });

  it('finds a category object under a dotted key name', () => {
    const { entries, plurals } = splitJsonPluralObjects({ group: { items: { one: 'a', other: 'b' }, plain: 'p' } });
    expect(entries).toEqual({ group: { items: 'b', plain: 'p' } });
    expect(plurals).toEqual({ 'group.items': { one: 'a', other: 'b' } });
  });

  it('takes every CLDR category so another locale export fails downstream instead of nesting', () => {
    const { entries, plurals } = splitJsonPluralObjects({ items: { one: 'a', few: 'b', many: 'c', other: 'd' } });
    expect(plurals).toEqual({ items: { one: 'a', few: 'b', many: 'c', other: 'd' } });
    expect(entries).toEqual({ items: 'd' });
  });
});
