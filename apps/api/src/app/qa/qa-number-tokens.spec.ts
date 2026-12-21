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
  it('retains a negative sign and normalizes a typographic minus', () => {
    expect(numberTokens('Delta -12.5 / −١٢٫٥ vs 12.5 plus +2')).toEqual(['-12.5','-12.5','12.5','2']);
  });
  it('does not count attached hyphens as a sign in compact dates, ranges or identifiers', () => {
    expect(numberTokens('2026-04-01 10−12 SKU-18 Á-20')).toEqual(['01','04','10','12','18','20','2026']);
  });
});
