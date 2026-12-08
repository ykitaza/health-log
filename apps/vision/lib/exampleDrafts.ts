/**
 * 例のプリントから書く（D2ex）ときに入れる中身。場面の文と分野は lib/aspirations.ts の EXAMPLES、ここはそのためにすることと最初の一歩の見本
 */
import type { Example } from './aspirations';
import { emptyStep, PracticeInput } from './draft';

export const EXAMPLE_PRACTICES: Record<Example['key'], PracticeInput> = {
  morning_walk: {
    text: '朝の時間を少しずつ早める',
    step: { ...emptyStep(), text: '寝る前にアラームを15分早める', targetKind: 'app', targetPackage: 'com.google.android.deskclock', targetLabel: 'アラーム' },
  },
  reading_book: { text: '寝る前に本を開く', step: { ...emptyStep(), text: '読みかけの本を5ページだけ読む' } },
  desk_notes: { text: '考えを図にして話す', step: { ...emptyStep(), text: '説明したいことを1枚の図にしてみる' } },
};
