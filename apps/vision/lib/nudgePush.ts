/**
 * 端末の表（出すアプリ・出さない時間・場面）を、ネイティブのモジュールに写す（docs/vision-design.md の「RN との受け渡し」）。
 * ネイティブは SQLite を読まないので、起動のとき・書いたとき・同期で受け取ったときに呼ぶ（hooks/nudgePush.ts）
 */
import type { Repositories } from '@/db';
import { NudgeCandidateInput, NudgeConfigInput, VisionNudge, VisionNudgeApi } from './nudgeBridge';
import type { NudgeApp } from './nudge';
import { candidateOf } from './todayOne';

export function configOf(apps: NudgeApp[], quiet: { start: string | null; end: string | null }): NudgeConfigInput {
  return {
    apps: apps.map((a) => ({ packageName: a.packageName, label: a.label, mode: a.mode })),
    quietStart: quiet.start,
    quietEnd: quiet.end,
  };
}

/** 出さないでない場面の候補（一歩は、することの最初の一歩と、すぐできる一歩の並び順の先頭3つまで） */
export async function candidatesOf(repos: Pick<Repositories, 'aspirations'>): Promise<NudgeCandidateInput[]> {
  const items = (await repos.aspirations.list()).filter((a) => !a.hidden);
  const out: NudgeCandidateInput[] = [];
  for (const item of items) {
    const detail = await repos.aspirations.get(item.id);
    if (!detail) continue;
    const c = candidateOf(detail);
    if (c) out.push(c);
  }
  return out;
}

/**
 * 写す。モジュールがなければ何もしない（false）。
 * 設定と候補は別々に写す（片方で失敗しても、もう片方は写す）。失敗したら、両方の理由をまとめて投げる
 */
export async function pushNudge(
  repos: Pick<Repositories, 'aspirations' | 'nudge'> & Partial<Pick<Repositories, 'local'>>,
  nudge: VisionNudgeApi | null = VisionNudge,
): Promise<boolean> {
  if (!nudge?.setConfig || !nudge.setCandidates) return false;
  const [apps, quiet, candidates, timeSettings] = await Promise.all([
    repos.nudge.listApps(),
    repos.nudge.getQuiet(),
    candidatesOf(repos),
    repos.local?.timeSettings(),
  ]);
  const errors: string[] = [];
  try {
    await nudge.setConfig(configOf(apps, quiet));
  } catch (e) {
    errors.push(`setConfig: ${messageOf(e)}`);
  }
  try {
    await nudge.setCandidates(JSON.stringify(candidates));
  } catch (e) {
    errors.push(`setCandidates: ${messageOf(e)}`);
  }
  if (nudge.setNotificationPrefs && timeSettings) {
    try {
      await nudge.setNotificationPrefs(timeSettings.notify.morning, timeSettings.notify.monday);
    } catch (e) {
      errors.push(`setNotificationPrefs: ${messageOf(e)}`);
    }
  }
  if (errors.length) throw new Error(errors.join(' / '));
  return true;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 最後に写したとき（設定の「今日のひとつの状態」で見せる）。この起動の間だけ持つ */
export type PushRecord = { at: string; error: string | null };
let lastPush: PushRecord | null = null;

export const lastPushRecord = (): PushRecord | null => lastPush;

/** 写した結果を残す（error が null なら写せた） */
export function recordPush(error: unknown, now: Date = new Date()): PushRecord {
  lastPush = { at: now.toISOString(), error: error == null ? null : messageOf(error) };
  return lastPush;
}
