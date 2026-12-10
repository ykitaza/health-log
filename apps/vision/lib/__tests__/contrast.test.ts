import { colors } from '@/theme';
import { contrastRatio } from '../contrast';

type Key = keyof typeof colors;

// 文字は背景に対して 4.5:1 以上（WCAG 1.4.3）。文字でないもの（枠）は 3:1 以上（WCAG 1.4.11）。ことばの contrast.test.ts と同じ決まり
describe('文字の色の組は 4.5:1 以上', () => {
  const text: [Key, Key][] = [
    ['ink', 'paper'], ['ink', 'surface'], ['sub', 'paper'], ['sub', 'surface'],
    ['onInk', 'ink'], // 主ボタン・選んだチップ
    ['onInk', 'seal'], // 落款の字
    ['onInk', 'accent'], ['accent', 'surface'], ['accent', 'paper'], // 「閉じる」の字・閉じた日の輪の数（#36）
    ['ink', 'catWork'], ['ink', 'catFamily'], ['ink', 'catFriends'], ['ink', 'catSolo'], ['ink', 'catOther'], // 写真なしのプリントの短い名前
    ['sub', 'catWork'], ['sub', 'catFamily'], ['sub', 'catFriends'], ['sub', 'catSolo'], ['sub', 'catOther'], // 分野名
  ];
  test.each(text)('%s の文字 on %s', (fg, bg) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('枠は 3:1 以上', () => {
  test.each([['border', 'paper'], ['border', 'surface']] as [Key, Key][])('%s on %s', (fg, bg) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('朱は落款だけ', () => {
  test('seal は theme の中でほかの名前に使っていない', () => {
    const same = (Object.keys(colors) as Key[]).filter((k) => colors[k] === colors.seal);
    expect(same).toEqual(['seal']);
  });
});
