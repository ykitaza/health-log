/**
 * 今日のひとつ（I1・I1b）の受け渡しの形（docs/vision-design.md の「RN との受け渡し」）。
 * ネイティブのモジュール（#398）が、選んだ場面と一歩を、透過の Activity の起動の引数（initialProps）としてこの形で渡す。JSON にできる値だけ。
 * 仮：#398 で形が変わったら、ここと features/todayOne/TodayOne.tsx だけを合わせる
 */
import type { AspirationDetail, Practice, Step } from '@/db/repositories/aspirations';
import type { Category } from '@/db/syncSpec';
import type { TargetKind } from './steps';

export type TodayOneStep = {
  id: string;
  text: string;
  minutes: number;
  targetKind: TargetKind;
  targetUrl: string;
  targetPackage: string;
  targetLabel: string;
  /** そのためにすることの最初の一歩なら、することの文（すぐできる一歩は null） */
  practiceText?: string | null;
};

export type TodayOneProps = {
  aspiration: {
    id: string;
    text: string;
    shortName: string;
    category: Category | null;
    /** この端末の写真のファイル（file://…）。なければ null（写真なしのプリント） */
    photoUri: string | null;
    /** 叶った瞬間が1件以上あるか（落款を押す） */
    realized: boolean;
  };
  /** 出す一歩。なければ null（「この場面を見る」が主） */
  step: TodayOneStep | null;
  /**
   * 今日のひとつを出した登録アプリ（ネイティブが渡す。閉じた回数・今日の時間を読むため）。
   * 設定の「試す」から出したとき・古い APK・web の開発用の画面では null かない
   */
  app?: { packageName: string; label: string } | null;
};

/** 開く先があるか（I1：一歩が主ボタン、I1b：「この場面を見る」が主） */
export const hasTarget = (step: TodayOneStep | null) => !!step && step.targetKind !== 'none';

/**
 * 場面から、今日のひとつの候補を作る（setCandidates に渡す。ネイティブは日替わりで1つ選ぶ）。
 * 一歩は、そのためにすることの最初の一歩（することの並び順）と、すぐできる一歩（並び順の先頭3つ）を合わせ、
 * 開く先のあるものを先に、その順で並べる（designの「一歩は、開く先のあるものを先に、並び順で日ごとに回します」。ネイティブは渡した順を並び順にする）
 */
export function candidateOf(a: Pick<AspirationDetail, 'id' | 'text' | 'shortName' | 'category' | 'photoUri' | 'realized' | 'hidden' | 'steps'>
  & { practices?: Practice[] }) {
  if (a.hidden) return null;
  const loose = [...a.steps].sort((x, y) => x.sortOrder - y.sortOrder).slice(0, 3).map((s) => toTodayOneStep(s));
  const fromPractices = [...(a.practices ?? [])].sort((x, y) => x.sortOrder - y.sortOrder)
    .flatMap((p) => (p.step ? [toTodayOneStep(p.step, p.text)] : []));
  const all = [...fromPractices, ...loose];
  const steps = all.map((s, i) => ({ s, i }))
    .sort((x, y) => Number(y.s.targetKind !== 'none') - Number(x.s.targetKind !== 'none') || x.i - y.i).map((x) => x.s);
  return {
    aspiration: { id: a.id, text: a.text, shortName: a.shortName, category: a.category, photoUri: a.photoUri, realized: a.realized > 0 },
    steps,
  };
}

export function toTodayOneStep(s: Step, practiceText: string | null = null): TodayOneStep {
  return {
    id: s.id, text: s.text, minutes: s.minutes, targetKind: s.targetKind, targetUrl: s.targetUrl, targetPackage: s.targetPackage, targetLabel: s.targetLabel,
    practiceText,
  };
}
