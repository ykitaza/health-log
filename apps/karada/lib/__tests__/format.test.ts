import { formatSigned, isFlat } from '../format';

describe('formatSigned', () => {
  it('小数1桁で 0 になる値は ±0（-0 や -0.04 も）', () => {
    expect(formatSigned(0)).toBe('±0');
    expect(formatSigned(-0)).toBe('±0');
    expect(formatSigned(-0.04)).toBe('±0');
    expect(formatSigned(0.04)).toBe('±0');
  });

  it('0.05 は正負とも 0.1 に丸まるので符号がつく', () => {
    expect(formatSigned(0.05)).toBe('+0.1');
    expect(formatSigned(-0.05)).toBe('−0.1');
  });

  it('ふつうの値は符号つきの小数1桁（マイナスは全角の「−」）', () => {
    expect(formatSigned(1.23)).toBe('+1.2');
    expect(formatSigned(-1.23)).toBe('−1.2');
  });
});

describe('isFlat', () => {
  it('表示が ±0 になる値だけ true', () => {
    expect(isFlat(-0)).toBe(true);
    expect(isFlat(-0.04)).toBe(true);
    expect(isFlat(0.05)).toBe(false);
    expect(isFlat(-1)).toBe(false);
  });
});

describe('formatSigned：表示の桁に丸めて 0 なら ±0（桁を変えても同じ決まり）', () => {
  it('整数（digits=0）：0.5 未満は ±0、0.5 から ±1', () => {
    expect(formatSigned(0.49, 0)).toBe('±0');
    expect(formatSigned(-0.49, 0)).toBe('±0');
    expect(formatSigned(0.5, 0)).toBe('+1');
    expect(formatSigned(-3, 0)).toBe('−3');
    expect(formatSigned(1234, 0)).toBe('+1,234');
  });
  it('小数2桁：0.005 未満は ±0', () => {
    expect(formatSigned(0.004, 2)).toBe('±0');
    expect(formatSigned(-0.004, 2)).toBe('±0');
    expect(formatSigned(-0.4, 2)).toBe('−0.40');
    expect(isFlat(0.004, 2)).toBe(true);
    expect(isFlat(0.01, 2)).toBe(false);
  });
});
