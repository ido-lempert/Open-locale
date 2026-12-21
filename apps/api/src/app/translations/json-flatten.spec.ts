import { flattenJson, parseBundleJson, unflattenJson } from './json-flatten';

describe('bundle JSON text', () => {
  it('rejects duplicate decoded members within the same object', () => {
    for (const text of [String.raw`{"title":"one","titl\u0065":"two"}`,
      '{"outer":{"title":"one","title":"two"}}', '{"array":[{"title":"one","title":"two"}]}']) {
      expect(() => parseBundleJson(text)).toThrow('duplicate object names');
    }
  });
  it('keeps distinct object scopes and literal JSON syntax inside values', () => {
    const data = { a: { title: 'literal {"title":"value"}' }, b: { title: 'other' }, list: [{k: 'a'}, {k: 'b'}] };
    expect(parseBundleJson('\uFEFF'+JSON.stringify(data))).toEqual(data);
  });
});

describe('json-flatten', () => {
  it('flattens nested objects with dotted names', () => {
    expect(
      flattenJson({ checkout: { pay_button: 'Pay', cart: { title: 'Cart' } }, home: 'Home' }).flat,
    ).toEqual({
      'checkout.pay_button': 'Pay',
      'checkout.cart.title': 'Cart',
      home: 'Home',
    });
  });

  it('rejects duplicate flattened names in either order including invalid leaves', () => {
    for (const input of [
      { 'a.b': 'x', a: { b: 'y' } }, { a: { b: 'y' }, 'a.b': 'x' },
      { 'a.b': 'x', a: { b: 'x' } }, { 'a.b': null, a: { b: 'x' } },
    ]) expect(() => flattenJson(input)).toThrow('collision');
  });
  it('preserves dotted siblings when flattened names differ', () => {
    expect(flattenJson({ 'a.b': 'x', a: { c: 'y' } }).flat).toEqual({ 'a.b': 'x', 'a.c': 'y' });
  });

  it('returns the whole flat map for dot-prefix collisions in either order', () => {
    for (const flat of [
      { a: 'parent', 'a.b': 'child', 'z.x': 'sibling' },
      { 'a.b': 'child', a: 'parent', 'z.x': 'sibling' },
      { 'a.b': 'parent', 'a.b.c': 'child' },
      JSON.parse('{"__proto__":"parent","__proto__.x":"child"}'),
    ]) expect(unflattenJson(flat)).toEqual(flat);
  });

  it('bounds recursive object depth at100 without limiting literal dotted names', () => {
    let input: Record<string, unknown> = { leaf: 'ok' };
    for (let i = 0; i < 100; i++) input = { n: input };
    expect(Object.values(flattenJson(input).flat)).toEqual(['ok']);
    expect(() => flattenJson({ n: input })).toThrow('depth');
    let extreme: Record<string, unknown> = { leaf: 'ok' };
    for (let i = 0; i < 6000; i++) extreme = { n: extreme };
    expect(() => flattenJson(extreme)).toThrow('depth');
    expect(flattenJson({ ['n.'.repeat(101)+'leaf']: 'ok' }).rejected).toEqual([]);
  });

  it('preserves empty nested segments instead of treating them as root', () => {
    expect(flattenJson({ '': { child: 'nested' }, child: 'root' }).flat).toEqual({ '.child': 'nested', child: 'root' });
    expect(flattenJson({ '': { '': { child: 'deep' } } }).flat).toEqual({ '..child': 'deep' });
    const flat = { '.a': 'leading', 'b.': 'trailing', 'c..d': 'middle' };
    expect(flattenJson(unflattenJson(flat)).flat).toEqual(flat);
    expect(() => flattenJson({ '.a': 'literal', '': { a: 'nested' } })).toThrow('collision');
  });

  it('falls back flat when export nesting would exceed import depth', () => {
    const boundary = { ['n.'.repeat(100)+'leaf']: 'ok' };
    expect(flattenJson(unflattenJson(boundary)).flat).toEqual(boundary);
    expect(Object.keys(unflattenJson(boundary))).toEqual(['n']);
    const excessive = { ['n.'.repeat(101)+'leaf']: 'deep', 'other.child': 'ordinary' };
    expect(unflattenJson(excessive)).toEqual(excessive);
    expect(flattenJson(unflattenJson(excessive)).flat).toEqual(excessive);
  });

  it('round-trips through unflatten', () => {
    const flat = { 'a.b.c': 'x', 'a.b.d': 'y', e: 'z' };
    expect(flattenJson(unflattenJson(flat) as Record<string, unknown>).flat).toEqual(flat);
  });

  it('reports non-string leaves as rejected instead of dropping them silently', () => {
    const { flat, rejected } = flattenJson({ a: { b: 5, c: true, d: 'ok' }, e: [1, 2], f: null });
    expect(flat).toEqual({ 'a.d': 'ok' });
    expect(rejected.sort()).toEqual(['a.b', 'a.c', 'e', 'f']);
  });
});

// Regression must not leave global state dirty even when run against old code.
describe('JSON prototype isolation', () => {
  it('does not traverse Object.prototype when exporting dotted keys', () => {
    try {
      const result = unflattenJson({ '__proto__.openLocaleProbe': 'value', 'constructor.prototype.label': 'text' });
      expect((Object.prototype as Record<string, unknown>).openLocaleProbe).toBeUndefined();
      expect(JSON.parse(JSON.stringify(result))).toEqual(JSON.parse('{"__proto__":{"openLocaleProbe":"value"},"constructor":{"prototype":{"label":"text"}}}'));
    } finally { delete (Object.prototype as Record<string, unknown>).openLocaleProbe; }
  });
  it('preserves exact prototype-named string keys when flattening and round-tripping', () => {
    const input = JSON.parse('{"__proto__":"data","constructor":"ctor","toString":"string"}');
    const flat = flattenJson(input).flat;
    expect(Object.keys(flat).sort()).toEqual(['__proto__','constructor','toString'].sort());
    expect(JSON.parse(JSON.stringify(unflattenJson(flat)))).toEqual(input);
  });
});
