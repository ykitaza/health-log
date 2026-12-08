/**
 * 詳細（D1）に出す文（React を使わずに jest で確かめる）。責めない：回数・連続日数は出さない。「やった」は最後の日付だけ
 */
import type { VersionKind } from '@/db/repositories/aspirations';
import { monthDay } from './date';

export const VERSION_LABEL: Record<VersionKind, string> = {
  written: '自分で書いた', rewritten: '書き直した', claude_drafted: 'Claude と考えた', claude_reviewed: 'Claude と見直した',
};

/** 言葉の移り変わり（「11/02 自分で書いた → 11/18 Claude と見直した」）。版がなければ空 */
export function historyLine(history: { kind: VersionKind; at: string }[]): string {
  return history.map((h) => `${monthDay(h.at)} ${VERSION_LABEL[h.kind] ?? ''}`.trim()).join(' → ');
}

/** 「11/29 やった」。まだなら null */
export function doneLabel(lastDoneOn: string | null): string | null {
  return lastDoneOn ? `${monthDay(lastDoneOn)} やった` : null;
}
