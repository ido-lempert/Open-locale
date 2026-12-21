import { placeholderInfo } from './qa.service';

describe('QA printf argument order', () => {
  it('only orders positional arguments that do not name or number their value', () => {
    expect(placeholderInfo('%%d %02d %2$s %(name)s %s {count} %%%f')).toEqual({
      all: ['%02d','%2$s','%(name)s','%s','{count}','%f'].sort(),
      unnumbered: ['%02d','%s','%f'],
    });
  });
  it('keeps the relative order of identical and differently typed unnumbered arguments', () => {
    expect(placeholderInfo('%s %%f %s %03d').unnumbered).toEqual(['%s','%s','%03d']);
  });
});
