import { WORD_SIZE, wordSize } from '@/lib/wordSize';

// 札の表現は小さくしても、本文の下限（14sp）を下回らない
describe('手札の札の表現の大きさ', () => {
  test('一番小さくしても 14 以上', () => {
    expect(wordSize('身につまされる', 118, 1)).toBeGreaterThanOrEqual(14);
    expect(WORD_SIZE).toBeGreaterThanOrEqual(14);
  });
});
