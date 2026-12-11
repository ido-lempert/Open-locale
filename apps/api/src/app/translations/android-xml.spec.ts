import { parseAndroidXml, toAndroidXml } from './android-xml';

describe('Android XML comments', () => {
  it('does not parse disabled resources or a commented root', () => {
    expect(parseAndroidXml('<resources><!-- <string name="ghost">bad</string> --><string name="live">good</string></resources>')).toEqual({ rows: [['live', 'good']], plurals: [], rejected: 0 });
    expect(parseAndroidXml('<!-- <resources><string name="ghost">bad</string></resources> -->').rejected).toBeGreaterThan(0);
  });
  it('preserves escaped comment-like values and joins text around real comments', () => {
    const rows: [string, string][] = [['k', '<!-- literal -->']];
    expect(parseAndroidXml(toAndroidXml(rows)).rows).toEqual(rows);
    expect(parseAndroidXml('<resources><string name="k">a<!-- note -->b</string></resources>').rows).toEqual([['k', 'ab']]);
  });
  it('rejects unfinished comments and invalid double hyphens', () => {
    for (const text of ['<resources><!-- unfinished', '<resources><!-- bad -- text --></resources>']) expect(parseAndroidXml(text).rejected).toBeGreaterThan(0);
  });

  it('decodes numeric character references without double decoding', () => {
    const r = parseAndroidXml('<resources><string name="k&#x41;">a&#65;&#x20AC;&amp;#65;</string></resources>');
    expect(r.rows).toEqual([['kA', 'aA\u20ac&#65;']]);
    expect(r.rejected).toBe(0);
  });
  it('keeps unresolvable numeric references literal', () => {
    const r = parseAndroidXml('<resources><string name="count">&#0; &#x110000;</string></resources>');
    expect(r).toEqual({ rows: [['count', '&#0; &#x110000;']], plurals: [], rejected: 0 });
  });
});
