/** 札の表現の大きさ。20 では 1 行に入らないが、16（8 割）なら入る長さだけ 16 にする（かなの途中で折り返さない）。16 でも入らないものは 20 のまま折り返す */
export const WORD_SIZE = 20;
const WORD_SIZE_MIN = WORD_SIZE * 0.8;

export function wordSize(text: string, width: number, fontScale: number): number {
  const chars = [...text].length; // 明朝は全角 1 字 = 1em（字間なし）
  const fits = (size: number) => chars * size * fontScale <= width;
  return !fits(WORD_SIZE) && fits(WORD_SIZE_MIN) ? WORD_SIZE_MIN : WORD_SIZE;
}
