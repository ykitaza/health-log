/**
 * 言葉の版（Claude から届いた言葉 D5・言葉の移り変わり）の、画面に出す文を決める（React を使わずに jest で確かめる。lib/__tests__/versions.test.ts）。
 * 責めない：版の数や回数は出さない。日付と、だれと書いたかだけ
 */

import type { StepTarget, TargetKind } from './steps';

export type VersionKind = 'written' | 'rewritten' | 'claude_drafted' | 'claude_reviewed';
export type VersionStatus = 'proposed' | 'adopted' | 'kept';

export const VERSION_KIND_LABEL: Record<VersionKind, string> = {
  written: '自分で書いた', rewritten: '書き直した', claude_drafted: 'Claude と考えた', claude_reviewed: 'Claude と見直した',
};

export const isVersionKind = (v: unknown): v is VersionKind =>
  v === 'written' || v === 'rewritten' || v === 'claude_drafted' || v === 'claude_reviewed';

/** 場面の言葉の5つ（selfImage は そのときの自分） */
export type Words = { text: string; reaction: string; why: string; shortName: string; selfImage: string };
export const WORD_KEYS: (keyof Words)[] = ['text', 'selfImage', 'reaction', 'why', 'shortName'];
export const WORD_LABEL: Record<keyof Words, string> = {
  text: '場面の言葉', selfImage: 'そのときの自分', reaction: 'そのときの周りの反応', why: 'なぜ', shortName: '短い名前',
};

/** 版が持つ、そのためにすることの案（Claude の版だけ）。firstStep は最初の一歩の案 */
export type StepDraft = StepTarget & { text: string; minutes: number };
export type PracticeDraft = { text: string; firstStep: StepDraft | null };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const KINDS = new Set(['none', 'url', 'app']);

/** 版の practices（JSON の文字列）を読む。NULL・読めないものは null（することは変えない） */
export function parsePracticeDrafts(json: string | null): PracticeDraft[] | null {
  if (json == null) return null;
  let value: unknown;
  try { value = JSON.parse(json); } catch { return null; }
  if (!Array.isArray(value)) return null;
  return value.filter((p) => p && typeof p === 'object' && str(p.text).trim()).map((p): PracticeDraft => {
    const s = p.first_step && typeof p.first_step === 'object' ? p.first_step : null;
    return {
      text: str(p.text).trim(),
      firstStep: s && str(s.text).trim() ? {
        text: str(s.text).trim(), minutes: typeof s.minutes === 'number' ? s.minutes : 5,
        targetKind: (KINDS.has(s.target_kind) ? s.target_kind : 'none') as TargetKind,
        targetUrl: str(s.target_url), targetPackage: str(s.target_package), targetLabel: str(s.target_label),
      } : null,
    };
  });
}

/** することの案が、いまのすることと同じか（文と最初の一歩の文だけで比べる） */
export function samePractices(a: PracticeDraft[], b: PracticeDraft[]): boolean {
  return a.length === b.length && a.every((p, i) => p.text === b[i].text && (p.firstStep?.text ?? '') === (b[i].firstStep?.text ?? ''));
}

/** 時刻（ISO、UTC）を日本時間の「11/18」にする */
export function monthDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** 言葉の移り変わりの1行（「11/02 自分で書いた → 11/18 Claude と見直した」）。4つ以上なら最初と最後の2つだけ */
export function historyLine(items: { kind: VersionKind; at: string }[]): string {
  const parts = items.map((i) => `${monthDay(i.at)} ${VERSION_KIND_LABEL[i.kind]}`);
  return (parts.length > 3 ? [parts[0], '…', ...parts.slice(-2)] : parts).join(' → ');
}

/** D5 の1つの欄（いま／届いた言葉）。current が null なら「いま」を出さない（Claude が新しく作った場面） */
export type ProposalRow = { key: keyof Words; label: string; current: string | null; next: string };

/**
 * D5 に並べる欄。
 * 見直した版：場面の言葉はいつも、ほかは変わった欄だけ（短い名前や反応だけが変わっても見えるように）。
 * Claude と考えた版：届いた言葉のうち、空でない欄だけ（いまの言葉はない）
 */
export function proposalRows(p: { kind: VersionKind; words: Words; current: Words }): ProposalRow[] {
  const drafted = p.kind === 'claude_drafted';
  return WORD_KEYS.filter((k) => k === 'text' || (drafted ? p.words[k].trim() !== '' : p.words[k] !== p.current[k]))
    .map((k) => ({ key: k, label: WORD_LABEL[k], current: drafted ? null : p.current[k], next: p.words[k] }));
}

/**
 * D5 の「そのためにすること」の欄。案がない（null）か、見直した版でいまと同じなら null（欄を出さない）。
 * current が null なら「いま」を出さない（Claude と考えた場面）
 */
export function practiceRows(p: { kind: VersionKind; practices: PracticeDraft[] | null; currentPractices: PracticeDraft[] }):
  { current: PracticeDraft[] | null; next: PracticeDraft[] } | null {
  if (!p.practices) return null;
  if (p.kind === 'claude_drafted') return p.practices.length ? { current: null, next: p.practices } : null;
  if (samePractices(p.practices, p.currentPractices)) return null;
  return { current: p.currentPractices, next: p.practices };
}

/** D5 の見出し */
export const proposalTitle = (kind: VersionKind) => (kind === 'claude_drafted' ? 'Claude と考えた場面が届きました' : '見直した言葉が届きました');
