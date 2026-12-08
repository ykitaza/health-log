// そのためにすること（practice）と、その最初の一歩（small_step の practice_id）を書く部品。
// 書く（D2）・書き直す（D2b）と、届いた版を選んだとき（Claude と見直した することの案）の両方から使う。
// することは続ける道で、済んだ・進み具合は持たない。することを消すときは、その一歩も一緒に消す（一歩だけが残って当てはめ待ちにならないように）
import type { StepInput } from '@/lib/draft';
import { DEFAULT_MINUTES, LIMITS, targetError, TargetKind } from '@/lib/steps';
import type { PracticeDraft } from '@/lib/versions';
import type { Db } from '../types';

export type StepRowDb = {
  id: string; text: string | null; target_kind: string | null; target_url: string | null; target_package: string | null; target_label: string | null;
  minutes: number | null; sort_order: number | null; last_done_on: string | null; practice_id?: string | null;
};

export const STEP_COLUMNS = 'id, text, target_kind, target_url, target_package, target_label, minutes, sort_order, last_done_on, practice_id';

/** 一歩の列の値。開く先の組はサーバーの決まりにそろえる（url は URL だけ必須、app はパッケージ、none はどちらも NULL） */
export function stepValues(s: StepInput) {
  const kind = s.targetKind;
  return {
    text: s.text,
    target_kind: kind,
    target_url: kind === 'url' ? s.targetUrl : null,
    target_package: kind === 'none' ? null : (s.targetPackage || null),
    target_label: kind === 'none' ? '' : s.targetLabel,
    minutes: Math.min(60, Math.max(1, Math.round(s.minutes || DEFAULT_MINUTES))),
  };
}

export function practiceWriter(db: Db, newId: () => string) {
  async function insertStep(aspirationId: string, s: StepInput, order: number, now: string, practiceId: string | null = null): Promise<string> {
    const v = stepValues(s);
    const id = newId();
    await db.runAsync(
      `INSERT INTO small_steps (id, aspiration_id, text, target_kind, target_url, target_package, target_label, minutes, sort_order, last_done_on, practice_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [id, aspirationId, v.text, v.target_kind, v.target_url, v.target_package, v.target_label, v.minutes, order, practiceId, now, now]);
    return id;
  }

  /** 今の一歩を、入力に合わせて書き直す（同じなら書かない。「やった」の日は残す） */
  async function updateStep(e: StepRowDb, s: StepInput, order: number, now: string) {
    const next = stepValues(s);
    const same = (e.text ?? '') === next.text && e.target_kind === next.target_kind && (e.target_url ?? null) === next.target_url
      && (e.target_package ?? null) === next.target_package && (e.target_label ?? '') === next.target_label
      && e.minutes === next.minutes && e.sort_order === order;
    if (same) return;
    await db.runAsync(
      `UPDATE small_steps SET text = ?, target_kind = ?, target_url = ?, target_package = ?, target_label = ?, minutes = ?, sort_order = ?, updated_at = ? WHERE id = ?`,
      [next.text, next.target_kind, next.target_url, next.target_package, next.target_label, next.minutes, order, now, e.id]);
  }

  const deleteStep = (id: string, now: string) =>
    db.runAsync('UPDATE small_steps SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, id]);

  async function insertPractice(aspirationId: string, text: string, order: number, now: string): Promise<string> {
    const id = newId();
    await db.runAsync('INSERT INTO practices (id, aspiration_id, text, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, aspirationId, text, order, now, now]);
    return id;
  }

  /** することを消す（その最初の一歩も一緒に） */
  async function deletePractice(id: string, now: string) {
    await db.runAsync('UPDATE small_steps SET deleted_at = ?, updated_at = ? WHERE practice_id = ? AND deleted_at IS NULL', [now, now, id]);
    await db.runAsync('UPDATE practices SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, id]);
  }

  /** することの最初の一歩を、入力（なければ null）に合わせる。することごとに1つだけ残す */
  async function writePracticeStep(aspirationId: string, practiceId: string, step: StepInput | null, now: string) {
    const existing = await db.getAllAsync<StepRowDb>(
      `SELECT ${STEP_COLUMNS} FROM small_steps WHERE practice_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at, id`, [practiceId]);
    // 同じ ID の一歩だけを書き直す。ID のない一歩（新しく書いた一歩）は足し、前の一歩は消す（「やった」の日を持ち越さない）
    const keep = step?.id ? existing.find((e) => e.id === step.id) : undefined;
    for (const e of existing) if (e !== keep) await deleteStep(e.id, now);
    if (!step) return;
    if (keep) await updateStep(keep, step, 0, now);
    else await insertStep(aspirationId, step, 0, now, practiceId);
  }

  return { insertStep, updateStep, deleteStep, insertPractice, deletePractice, writePracticeStep };
}

/** 版の することの案の最初の一歩を、書く形にする（開く先が決まりに合わなければ、開く先なしにする） */
export function draftStepInput(d: NonNullable<PracticeDraft['firstStep']>): StepInput {
  const s: StepInput = {
    text: [...d.text.trim()].slice(0, LIMITS.stepText).join(''), minutes: d.minutes,
    targetKind: d.targetKind, targetUrl: d.targetUrl, targetPackage: d.targetPackage, targetLabel: d.targetLabel,
  };
  return targetError(s) ? { ...s, targetKind: 'none' as TargetKind, targetUrl: '', targetPackage: '', targetLabel: '' } : s;
}
