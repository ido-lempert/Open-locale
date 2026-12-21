import { hintsForTarget, termInText } from './glossary-match';

describe('termInText', () => {
  it('matches ASCII terms with word boundaries', () => {
    expect(termInText('Welcome', 'Welcome to the shop')).toBe(true);
    expect(termInText('come', 'Welcome to the shop')).toBe(false);
  });
  it('matches Hebrew terms without false partial matches', () => {
    expect(termInText('ברוכים', 'ברוכים הבאים לחנות')).toBe(true);
    expect(termInText('ברוכים', 'ברוכיםהבאים')).toBe(false);
    expect(termInText('ברו', 'ברוכים הבאים')).toBe(false);
  });
  it('matches Arabic terms without false partial matches', () => {
    expect(termInText('مرحبا', 'مرحبا بكم في المتجر')).toBe(true);
    expect(termInText('مرح', 'مرحبا بكم')).toBe(false);
  });
  it('matches canonically equivalent spellings without dropping accent distinctions', () => {
    expect(termInText('Café', 'Un Cafe\u0301 noir')).toBe(true);
    expect(termInText('Cafe\u0301', 'Un CAFÉ noir')).toBe(true);
    expect(termInText('Cafe', 'Un Cafe\u0301 noir')).toBe(false);
    expect(termInText('office', 'oﬃce')).toBe(false);
  });
  it('does not match prefixes before combining marks or script joiners', () => {
    expect(termInText('क', 'का')).toBe(false);
    expect(termInText('का', 'का')).toBe(true);
    expect(termInText('می', 'می\u200cروم')).toBe(false);
    expect(termInText('می\u200cروم', 'می\u200cروم')).toBe(true);
    expect(termInText('क', 'क्\u200dष')).toBe(false);
  });
  it('handles regex-special terms literally', () => {
    expect(termInText('C++', 'Ship with C++ support')).toBe(true);
    expect(termInText('price (USD)', 'Total price (USD) shown')).toBe(true);
    expect(termInText('a.b', 'literal a.b here')).toBe(true);
    expect(termInText('a.b', 'aXb should not match')).toBe(false);
  });
  it('is case-insensitive', () => {
    expect(termInText('checkout', 'Go to Checkout now')).toBe(true);
  });
});

describe('hintsForTarget', () => {
  const terms = [
    { term: 'Welcome', notes: '', doNotTranslate: false, translations: { he: 'ברוכים' } },
    { term: 'Open-locale', notes: 'brand', doNotTranslate: true, translations: {} },
  ];
  it('labels each hint with its target locale and translation', () => {
    const hints = hintsForTarget('Welcome to Open-locale', 'he', terms);
    expect(hints).toEqual([
      { term: 'Welcome', locale: 'he', value: 'ברוכים', notes: '' },
      { term: 'Open-locale', locale: 'he', value: 'keep as-is', notes: 'brand' },
    ]);
  });
  it('returns original term, note and target text for a canonically matched hint', () => {
    const term = 'Cafe\u0301';
    expect(hintsForTarget('Café', 'he', [{term,notes:'Verbatim note',doNotTranslate:false,translations:{he:'נוסח'}}]))
      .toEqual([{term,locale:'he',value:'נוסח',notes:'Verbatim note'}]);
  });
  it('reports missing translations per target locale', () => {
    const hints = hintsForTarget('Welcome to Open-locale', 'ar', terms);
    expect(hints[0]).toEqual({ term: 'Welcome', locale: 'ar', value: '(no translation)', notes: '' });
  });
  it('returns nothing when no term matches the source', () => {
    expect(hintsForTarget(' unrelated text ', 'he', terms)).toEqual([]);
  });
});

describe('glossary matching edge cases', () => {
  it('rejects empty term or text', () => {
    expect(termInText('', 'text')).toBe(false);
    expect(termInText('term', '')).toBe(false);
  });
  it('treats digits and underscores as word characters', () => {
    expect(termInText('item', 'item2 here')).toBe(false);
    expect(termInText('item', 'my_item here')).toBe(false);
    expect(termInText('item', 'an item, here')).toBe(true);
  });
  it('matches at the start, end and next to punctuation', () => {
    expect(termInText('Cart', 'Cart')).toBe(true);
    expect(termInText('Cart', '(Cart)')).toBe(true);
    expect(termInText('Cart', 'Empty cart.')).toBe(true);
  });
  it('matches accented and CJK terms', () => {
    expect(termInText('café', 'Un café noir')).toBe(true);
    expect(termInText('cafe', 'Un café noir')).toBe(false);
    expect(termInText('購物車', '你的 購物車 是空的')).toBe(true);
  });
  it('returns nothing for empty source text and an empty glossary', () => {
    expect(hintsForTarget('', 'he', [{ term: 'a', notes: '', doNotTranslate: false, translations: {} }])).toEqual([]);
    expect(hintsForTarget('some text', 'he', [])).toEqual([]);
  });
  it('doNotTranslate wins over a stored translation', () => {
    const t = [{ term: 'Brand', notes: 'n', doNotTranslate: true, translations: { he: 'מותג' } }];
    expect(hintsForTarget('Brand new', 'he', t)[0].value).toBe('keep as-is');
  });
  it('keeps an intentionally empty translation instead of the missing marker', () => {
    const t = [{ term: 'Brand', notes: '', doNotTranslate: false, translations: { he: '' } }];
    expect(hintsForTarget('Brand', 'he', t)[0].value).toBe('');
  });
  it('lists hints in glossary order', () => {
    const t = [
      { term: 'b', notes: '', doNotTranslate: false, translations: {} },
      { term: 'a', notes: '', doNotTranslate: false, translations: {} },
    ];
    expect(hintsForTarget('a b', 'he', t).map((h) => h.term)).toEqual(['b', 'a']);
  });
});
