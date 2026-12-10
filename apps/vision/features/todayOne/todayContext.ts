import type { Repositories } from '@/db';
import { VisionNudge, VisionNudgeApi } from '@/lib/nudgeBridge';
import { readTodayUsage, recordCloseFrom, readWeekUsage } from '@/lib/nudgeUsage';
import { lifeWeeksLeft } from '@/lib/timeClose';
import type { TodayOneProps } from '@/lib/todayOne';
import type { CloseOutcome } from './CloseMoment';
import type { TodayTime } from './TimeBlock';

type App = TodayOneProps['app'];

/** 今日のひとつを出す前に読むもの（端末の設定と、ネイティブの今日の記録） */
export type TodayContext = { time: TodayTime | null; closeShown: boolean };

/**
 * 時間の段（TodayTime）と、閉じた瞬間を見せたことがあるかを読む。
 * 「使った時間を出す」がオフ・どのアプリの上でもない（試す）・記録が読めない（モジュールがない・古い APK）ときは time を null にする。
 * 端末の設定（DB）が読めなければ既定（使った時間を出す・人生の残りの週はオフ）
 */
export async function loadTodayContext(repos: Repositories | null, app: App, api: VisionNudgeApi | null = VisionNudge, now = Date.now()): Promise<TodayContext> {
  let settings = { showUsed: true, life: { on: false, birth: null as string | null, age: 85 } };
  let quietEnd: string | null = null;
  let closeShown = false;
  if (repos) {
    try {
      const [s, quiet, shown] = await Promise.all([repos.local.timeSettings(), repos.nudge.getQuiet(), repos.local.closeShown()]);
      settings = s;
      quietEnd = quiet.start && quiet.end ? quiet.end : null;
      closeShown = shown;
    } catch {
      // 既定のまま
    }
  }
  const usage = app?.packageName && settings.showUsed ? readTodayUsage(app.packageName, api) : null;
  const time: TodayTime | null = usage
    ? { usage, quietEnd, now, lifeWeeks: settings.life.on ? lifeWeeksLeft(settings.life.birth, settings.life.age, now) : null }
    : null;
  return { time, closeShown };
}

/**
 * 「閉じる」を数えて、閉じた瞬間に見せるもの。はじめての1回は、閉じた瞬間をまだ見せたことがなく、今週も先週も閉じていないとき
 * （一歩を開いて数えた分は C1 を出さないので、見せたかどうかを端末に残して数える）
 */
export function closeOutcome(app: App, closeShown: boolean, api: VisionNudgeApi | null = VisionNudge): CloseOutcome | null {
  const result = recordCloseFrom(app, api);
  if (!result) return null;
  const first = !closeShown && result.closesThisWeek === 1 && (readWeekUsage(null, -1, api)?.closes ?? 0) === 0;
  return { result, first };
}
