import { numberTokens } from './qa.service';

describe('QA number tokens', () => {
  it('omits digits in attributes, comments and supported placeholders', () => {
    expect(numberTokens('<span title="row 900">12.5</span> <!-- 33 --> %1$02d %(name12)s {user7} 5'))
      .toEqual(['12.5', '5']);
  });
  it('keeps literal digits after an escaped percent and joins an inline-formatted decimal', () => {
    expect(numberTokens('1<strong>.</strong>25<br>%%7d')).toEqual(['1.25', '7']);
  });
  it('does not concatenate adjacent numbers across a line break or placeholder', () => {
    expect(numberTokens('1<br>2{name3}4')).toEqual(['1', '2', '4']);
  });
  it('normalizes Arabic-Indic and extended Arabic-Indic digits and decimal separators', () => {
    expect(numberTokens('١٢٫٥ / ۲۴٫۷۵ / ٠ / ۹ / 200')).toEqual(['0','12.5','200','24.75','9']);
    expect(numberTokens('<span title="١٣">۱<strong>٫</strong>۵</span>')).toEqual(['1.5']);
  });
  it('matches fullwidth decimal digits, decimal points and minus signs without folding other symbols', () => {
    expect(numberTokens('値：－１２．５／＋４／１２３４５６７８９０／①／²')).toEqual(['-12.5','1234567890','4']);
    expect(numberTokens('<span title="８８">１<strong>．</strong>２</span> &#xFF0D;&#xff13;')).toEqual(['-3','1.2']);
    expect(numberTokens('SKU－１０ ２０－３０')).toEqual(['10','20','30']);
  });
  it('reads Unicode decimal digits in other scripts and supplementary planes', () => {
    expect(numberTokens('१२.५ / −২৪.৭৫ / ๑๙ / 𝟎𝟡 / ① / ² / Ⅷ')).toEqual(['-24.75','09','12.5','19']);
    expect(numberTokens('<span title="৯">১<em>২</em>.&#x09EB;</span>')).toEqual(['12.5']);
    expect(numberTokens('A-१२ ১২-१३ १২３')).toEqual(['12','12','123','13']);
  });
  it('accepts well-formed Arabic thousands grouping without merging malformed or comma-separated numbers', () => {
    expect(numberTokens('−١٢٬٣٤٥٬٦٧٨٫٩ / ۲&#x66c;۵۰۰ / ١٬٢٣٤.')).toEqual(['-12345678.9','1234','2500']);
    expect(numberTokens('١٢٬٣٤ / ١٬٬٢٣٤ / ١٫٢٬٣٤٥ / ١,٢٣٤')).toEqual(['1','1','1.2','12','234','234','34','345']);
  });
  it('retains a negative sign and normalizes a typographic minus', () => {
    expect(numberTokens('Delta -12.5 / −١٢٫٥ vs 12.5 plus +2')).toEqual(['-12.5','-12.5','12.5','2']);
  });
  it('ignores direction marks around signs but not whitespace or unrelated number boundaries', () => {
    expect(numberTokens('−\u200f۱۲٫۵ / \u061c-\u200e٤ / &minus;&rlm;&#x0665; / -&#x061c;６')).toEqual(['-12.5','-4','-5','-6']);
    expect(numberTokens('SKU\u200e-\u200f18 20&lrm;−21 - \u200f22 1\u200f2')).toEqual(['1','18','2','20','21','22']);
  });
  it('keeps trailing percent signs without changing printf arguments or crossing line boundaries', () => {
    expect(numberTokens('−١٢٫٥٪ / ２４\u00a0％ / 25&#x202f;&percnt; / 26%% / 27%')).toEqual(['-12.5%','24%','25%','26%','27%']);
    expect(numberTokens('10%02d / 11<br>% / 12\n% / %13 / 14 <b>%</b>')).toEqual(['10','11','12','13','14%']);
  });
  it('recognizes the Turkish prefix percent and its decimal comma only for Turkish locales', () => {
    const value = '−%24 / %12,5 / %8 / %3d / %\n4';
    expect(numberTokens(value,'tr-TR')).toEqual(['-24%','12.5%','4','8%']);
    expect(numberTokens(value,'en')).toEqual(['12','24','4','5','8']);
    expect(numberTokens('10,25 / 5% / %\u00a06,25','tr')).toEqual(['10','25','5%','6.25%']);
  });
  it('normalizes French comma decimals and nonbreaking thousands groups, including percentages', () => {
    expect(numberTokens('−1\u202f234,5\u00a0% / 2&nbsp;345,75', 'fr-FR')).toEqual(['-1234.5%','2345.75']);
    expect(numberTokens('1\u00a0234\u00a0567,8 / 2<strong>,</strong>5', 'fr-CA')).toEqual(['1234567.8','2.5']);
    expect(numberTokens('1\u202f234,5','en')).toEqual(['1','234','5']);
    expect(numberTokens('10, 25 / 1 234 / 12\u202f34\u202f567 / 1,2\u00a0345 / 1,2,3','fr'))
      .toEqual(['1','1','1','10','12','2','2','234','25','3','34','345','567']);
  });
  it('keeps scientific exponents attached, without folding identifiers into numbers', () => {
    expect(numberTokens('-1.2E+5 / 4e−6 / ١e-٣ / 5e3%')).toEqual(['-1.2e5','1e-3','4e-6','5e3%']);
    expect(numberTokens('1e-3')).not.toEqual(numberTokens('1e3'));
    expect(numberTokens('SKU-1e3 / v1.2e3 / 12e3name / %1$02d / {id1e3}')).toEqual(['1','1.2','12','3','3','3']);
    expect(numberTokens('1e3.4 / 1e3.')).toEqual(['1','1e3','3.4']);
    expect(numberTokens('1,2e−3', 'fr')).toEqual(['1.2e-3']);
    expect(numberTokens('1e<br>-3')).toEqual(['-3','1']);
  });
  it('does not count attached hyphens as a sign in compact dates, ranges or identifiers', () => {
    expect(numberTokens('2026-04-01 10−12 SKU-18 Á-20')).toEqual(['01','04','10','12','18','20','2026']);
  });
  it('compares characters represented by references rather than digits in entity syntax', () => {
    expect(numberTokens('&#49;&#x32;&period;5 &minus;&#x0664; &frac12; &#x1F642;')).toEqual(['-4','12.5']);
    expect(numberTokens('SK&#85;-18 1&nbsp;2 &#0; &#x110000; &#xD800;')).toEqual(['1','18','2']);
  });
});
