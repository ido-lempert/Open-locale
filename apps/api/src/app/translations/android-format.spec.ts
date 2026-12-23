import { hasAndroidNonPositionalSubstitutions } from './android-xml';

describe('Android plain string positional check', () => {
  it.each(['%s %d','%1$s %d','%s %2$d','%s %02d','%1$s %<s','%s %2','50% off 20% off','%tY %tm','%s %1$D'])('rejects default AAPT2 case %s', value => {
    expect(hasAndroidNonPositionalSubstitutions(value)).toBe(true);
  });
  it.each(['','100%','%s','%s %% %n','%1$s %2$-5d','%Y/%m/%d','%s %<D','%1$s %02','%1$s %2$tm','😀 %s %% %'])('accepts default AAPT2 case %s', value => {
    expect(hasAndroidNonPositionalSubstitutions(value)).toBe(false);
  });
});
