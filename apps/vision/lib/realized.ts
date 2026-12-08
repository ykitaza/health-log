/**
 * 叶った瞬間（D3・D3b・D1r）の、画面に出す文と日付を決める（React を使わずに jest で確かめる。lib/__tests__/realized.test.ts）。
 * 日付は lib/date の「日」（日本時間の午前4時で区切る。サーバーの add_realized_moment の「今日」と同じ）。
 * 責めない：数・連続日数・比べる言葉は出さない。日付は「11/30」の形だけ
 */
import { addDays, dayOf, DateKey, monthDay } from './date';

/** 叶った瞬間の一言の長さ（サーバーの MAX_NOTE と同じ） */
export const NOTE_MAX = 300;
/** 1つの場面に残せる叶った瞬間（サーバーの MAX_MOMENTS と同じ） */
export const MOMENTS_MAX = 200;
/** 押した瞬間（D3b）を出しておく時間。過ぎたら詳細（D1r）に戻る */
export const PRESSED_MS = 1500;
/** 「ほかの日」で選べる日（今日・昨日の前の、この日数ぶん） */
export const OTHER_DAYS = 12;
/** 「＋ 残す」は見た目 24 の文字。押せる範囲を縦 48 に（components/__tests__/touch.test.tsx） */
export const ADD_SLOP = { top: 12, bottom: 12, left: 8, right: 8 } as const;

export type DayChoice = { day: DateKey; label: string };

/** 日付のチップ（D3）：「11/30 今日」「11/29」。ほかの日は otherDayChoices */
export function dayChoices(now: Date): DayChoice[] {
  const today = dayOf(now);
  const yesterday = addDays(today, -1);
  return [{ day: today, label: `${monthDay(today)} 今日` }, { day: yesterday, label: monthDay(yesterday) }];
}

/** 「ほかの日」を押したときに出す日（おとといから OTHER_DAYS 日ぶん。先の日は出さない） */
export function otherDayChoices(now: Date, n = OTHER_DAYS): DayChoice[] {
  const today = dayOf(now);
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, -(i + 2));
    return { day, label: monthDay(day) };
  });
}

/** 押した瞬間（D3b）の下に出す文 */
export function pressedCaption(day: DateKey): string {
  return `${monthDay(day)} 叶った瞬間を残しました`;
}

/** 一言を保存する形にする（前後の空白を落とし、空なら null、長すぎれば切る） */
export function cleanNote(note: string): string | null {
  const t = note.trim();
  if (!t) return null;
  return [...t].slice(0, NOTE_MAX).join('');
}
