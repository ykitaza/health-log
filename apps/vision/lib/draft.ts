/**
 * 書く（D2・D2f・D2ex）と書き直す（D2b）の入力と確かめ方。範囲はサーバー（services/vision の sync_entities.py）と同じ
 */
import type { Category } from '@/db/syncSpec';
import { DEFAULT_MINUTES, LIMITS, StepTarget, targetError } from './steps';

export type PhotoInput = {
  uri: string; width: number; height: number;
  /** URL から選んだ写真（届いた写真）のクレジットと元のページ。本人の写真にはない */
  credit?: string; sourceUrl?: string;
};

export type StepInput = StepTarget & {
  /** 今ある一歩なら ID（書き直す）。新しく足すものは undefined */
  id?: string;
  text: string;
  minutes: number;
};

/** そのためにすること（続ける練習・学ぶこと）と、任意の最初の一歩 */
export type PracticeInput = {
  /** 今あることなら ID（書き直す）。新しく足すものは undefined */
  id?: string;
  text: string;
  step: StepInput | null;
};

export type AspirationInput = {
  text: string;
  reaction: string;
  why: string;
  category: Category | null;
  shortName: string;
  /** そのときの自分（その場面でできること・どんな人か） */
  selfImage: string;
  /** undefined は変えない（書き直す）。null は写真なし */
  photo?: PhotoInput | null;
  /** そのためにすること（5つまで） */
  practices: PracticeInput[];
  /** すぐできる一歩（することに付けない一歩。前からある形。3つまで） */
  steps: StepInput[];
};

export const emptyStep = (): StepInput => ({
  text: '', minutes: DEFAULT_MINUTES, targetKind: 'none', targetUrl: '', targetPackage: '', targetLabel: '',
});

const len = (s: string) => [...s].length;

export const emptyPractice = (): PracticeInput => ({ text: '', step: null });

const trimStep = (s: StepInput): StepInput =>
  ({ ...s, text: s.text.trim(), targetUrl: s.targetUrl.trim(), targetLabel: s.targetLabel.trim(), targetPackage: s.targetPackage.trim() });
const filled = (s: StepInput) => !!(s.text || s.targetUrl || s.targetLabel || s.targetPackage);

/** 空の一歩（文も開く先もない行）・空のすること（文も一歩もない行）は除いて、前後の空白を落とす */
export function normalizeDraft(input: AspirationInput): AspirationInput {
  return {
    ...input,
    text: input.text.trim(),
    reaction: input.reaction.trim(),
    why: input.why.trim(),
    shortName: input.shortName.trim(),
    selfImage: input.selfImage.trim(),
    practices: input.practices
      .map((p) => {
        const step = p.step ? trimStep(p.step) : null;
        return { ...p, text: p.text.trim(), step: step && filled(step) ? step : null };
      })
      .filter((p) => p.text || p.step),
    steps: input.steps.map(trimStep).filter(filled),
  };
}

/** 画面に出す誤り。なければ null（normalizeDraft のあとに呼ぶ） */
export function draftError(input: AspirationInput): string | null {
  if (!input.text) return 'どんな場面かを書いてください';
  if (len(input.text) > LIMITS.text) return `場面の文は ${LIMITS.text} 文字までです`;
  if (len(input.reaction) > LIMITS.reaction) return `周りの反応は ${LIMITS.reaction} 文字までです`;
  if (len(input.why) > LIMITS.why) return `なぜは ${LIMITS.why} 文字までです`;
  if (len(input.shortName) > LIMITS.shortName) return `短い名前は ${LIMITS.shortName} 文字までです`;
  if (len(input.selfImage) > LIMITS.selfImage) return `そのときの自分は ${LIMITS.selfImage} 文字までです`;
  if (input.practices.length > LIMITS.practicesPerAspiration) return `そのためにすることは ${LIMITS.practicesPerAspiration} つまでです`;
  for (const p of input.practices) {
    if (!p.text) return 'そのためにすることの文を書いてください';
    if (len(p.text) > LIMITS.practiceText) return `そのためにすることは ${LIMITS.practiceText} 文字までです`;
    if (p.step) {
      const e = stepError(p.step, '最初の一歩');
      if (e) return e;
    }
  }
  if (input.steps.length > LIMITS.stepsPerAspiration) return `すぐできる一歩は ${LIMITS.stepsPerAspiration} つまでです`;
  for (const s of input.steps) {
    const e = stepError(s, '小さな一歩');
    if (e) return e;
  }
  return null;
}

function stepError(s: StepInput, name: string): string | null {
  if (!s.text) return `${name}の文を書いてください`;
  if (len(s.text) > LIMITS.stepText) return `${name}は ${LIMITS.stepText} 文字までです`;
  return targetError(s);
}
