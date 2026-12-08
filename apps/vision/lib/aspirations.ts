/**
 * 一覧（D）とはじめて（D0）の、画面に出す文を決める（React を使わずに jest で確かめる。lib/__tests__/aspirations.test.ts）。
 * 責めない：件数・数の比較・不足の言葉は出さない（分野の件数の行と「叶った N」は v6 でやめた。叶ったは落款だけ）
 */
import type { AspirationItem } from '@/db/repositories/aspirations';
import type { Category } from '@/db/syncSpec';

export const CATEGORY_LABEL: Record<Category, string> = { work: '仕事', family: '家族', friends: '友人', solo: 'ひとり', other: 'その他' };

/**
 * 場面の欄の手がかり（書く D2・書き直す D2b。Figma v6）。押せる形にはしない。
 * - 欄の下の1行（SCENE_NOTE）：書いている間も消えない。問いと安心を1行に
 * - プレースホルダー（scenePlaceholder）：「こう書けばいい」の具体例。書き始めると消える。
 *   日替わりで、仕事・家族・友人・ひとりを回す（1つの場面に寄せない）
 */
export const SCENE_NOTE = 'いつ・どこで・だれと。大げさでも大丈夫';
export const SCENE_EXAMPLES = [
  '例：後輩に図で説明して「助かった」と言われている',
  '例：母に本の話をして、面白がられている',
  '例：友だちに勧めた映画を「よかった」と言われている',
  '例：少し早く起きて、川沿いを歩いている',
] as const;
/** その日のプレースホルダー（日付で決める。同じ日は同じ例） */
export function scenePlaceholder(now: Date): string {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return SCENE_EXAMPLES[((day % SCENE_EXAMPLES.length) + SCENE_EXAMPLES.length) % SCENE_EXAMPLES.length];
}

/** 短い名前。空なら場面の文の冒頭（20 文字まで） */
export function displayName(a: Pick<AspirationItem, 'shortName' | 'text'>, max = 20): string {
  const name = a.shortName.trim();
  if (name) return name;
  const text = a.text.trim();
  return [...text].length > max ? `${[...text].slice(0, max).join('')}…` : text;
}

/** プリントの下のメタ（分野 ・ Claude から届いた）。叶ったは数を出さず、プリントの落款で見せる（v6） */
export function metaLine(a: Pick<AspirationItem, 'category' | 'proposed'>): string {
  return [
    a.category ? CATEGORY_LABEL[a.category] : null,
    a.proposed ? 'Claude から届いた' : null,
  ].filter(Boolean).join(' ・ ');
}

/** 一覧に出すものと、「出さない中」の数 */
export function splitHidden<T extends Pick<AspirationItem, 'hidden'>>(items: T[]): { shown: T[]; hidden: number } {
  return { shown: items.filter((a) => !a.hidden), hidden: items.filter((a) => a.hidden).length };
}

/** はじめて（D0）の「たとえば」の例のプリント（写真はアプリに入れた3枚。クレジットは apps/vision/README.md） */
export type Example = { key: 'morning_walk' | 'reading_book' | 'desk_notes'; text: string; category: Category; lines: string[] };
/** lines はプリントの下に出すときの行（かなの途中で1字だけ落ちないよう、句読点で分ける。Figma の D0 と同じ） */
export const EXAMPLES: Example[] = [
  { key: 'morning_walk', text: '少し早く起きて、川沿いを歩いている', category: 'solo', lines: ['少し早く起きて、', '川沿いを歩いている'] },
  { key: 'reading_book', text: '窓ぎわで本を読み終えている', category: 'solo', lines: ['窓ぎわで', '本を読み終えている'] },
  { key: 'desk_notes', text: '後輩に図で説明できている', category: 'work', lines: ['後輩に図で', '説明できている'] },
];
