import { wordSize } from '../wordSize';

// 札の表現の大きさ。幅 118（360px の画面の札の中）
describe('wordSize', () => {
  test('20 で 1 行に入るなら 20', () => {
    expect(wordSize('腑に落ちる', 118, 1)).toBe(20);
  });
  test('20 では入らず 16 なら入る（身につまされる 7 字）なら 16', () => {
    expect(wordSize('身につまされる', 118, 1)).toBe(16);
  });
  test('16 でも入らないなら 20 のまま（折り返す）', () => {
    expect(wordSize('気に病むことはない', 118, 1)).toBe(20);
  });
  test('文字の大きさの設定（2.0 倍）を掛けて測る', () => {
    expect(wordSize('腑に落ちる', 118, 2)).toBe(20);
    expect(wordSize('身につまされる', 236, 2)).toBe(16);
  });
});
