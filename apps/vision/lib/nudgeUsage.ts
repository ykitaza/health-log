/**
 * 1日×登録アプリの記録（開いた・閉じた・使った時間・最後に離れた時刻）と「閉じる」（docs/vision-design.md の「ネイティブのモジュール」）。
 * 記録はネイティブ（modules/vision-nudge の NudgeStore）が端末の中だけに持つ。同期しない・送らない。
 * モジュールがない（web・jest・E2E・古い APK）ときは null を返し、数えない
 */
import { NudgeCloseResult, NudgeDayState, NudgeDayUsage, NudgeTodayUsage, NudgeWeekUsage, VisionNudge, VisionNudgeApi } from './nudgeBridge';
import type { TodayOneProps } from './todayOne';

type App = TodayOneProps['app'];

const DAY_STATES: NudgeDayState[] = ['not_opened', 'closed', 'opened', 'no_record', 'pending'];
const SINCE_KINDS = ['left', 'quiet_end', 'day_start'] as const;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
/** 知らない状態は「記録なし」（開かなかったと言い過ぎない） */
export const dayStateOf = (v: unknown): NudgeDayState => (DAY_STATES.includes(v as NudgeDayState) ? (v as NudgeDayState) : 'no_record');

function dayOf(raw: unknown): NudgeDayUsage {
  const d = obj(raw) ?? {};
  return { day: str(d.day), weekday: num(d.weekday), state: dayStateOf(d.state), opens: num(d.opens), closes: num(d.closes), usedMs: num(d.usedMs) };
}

/** ネイティブの週（getWeekUsage・recordClose の week）を、形をそろえて読む。形が違えば null */
export function weekUsageOf(raw: unknown): NudgeWeekUsage | null {
  const w = obj(raw);
  if (!w || !Array.isArray(w.days)) return null;
  const days = w.days.map(dayOf);
  return { start: str(w.start), days, closes: days.reduce((s, d) => s + d.closes, 0), usedMs: days.reduce((s, d) => s + d.usedMs, 0) };
}

/** ネイティブの今日の記録（getTodayUsage）を、形をそろえて読む。形が違えば null */
export function todayUsageOf(raw: unknown): NudgeTodayUsage | null {
  const t = obj(raw);
  if (!t) return null;
  const since = obj(t.since);
  const kind = SINCE_KINDS.find((k) => k === since?.kind);
  const remaining = obj(t.remaining) ?? {};
  return {
    day: str(t.day), usedMs: num(t.usedMs), opens: num(t.opens), closes: num(t.closes), closesAllApps: num(t.closesAllApps),
    lastLeftAt: typeof t.lastLeftAt === 'number' ? t.lastLeftAt : null,
    since: since && kind ? { ms: num(since.ms), from: num(since.from), kind } : null,
    remaining: { ms: num(remaining.ms), endsAt: str(remaining.endsAt) || '24:00' },
    yesterday: dayStateOf(t.yesterday),
    ...(typeof t.sessionMs === 'number' && Number.isFinite(t.sessionMs) ? { sessionMs: t.sessionMs } : {}),
  };
}

function closeResultOf(raw: unknown): NudgeCloseResult | null {
  const r = obj(raw);
  const week = weekUsageOf(r?.week);
  if (!r || !week) return null;
  return { counted: r.counted === true, closesToday: num(r.closesToday), closesThisWeek: num(r.closesThisWeek), week };
}

/** 今日のこのアプリの記録。読めなければ null */
export function readTodayUsage(packageName: string, api: VisionNudgeApi | null = VisionNudge): NudgeTodayUsage | null {
  try {
    return api?.getTodayUsage ? todayUsageOf(api.getTodayUsage(packageName)) : null;
  } catch {
    return null;
  }
}

/** 週の記録（packageName が null なら登録アプリをまたいだ合計）。読めなければ null */
export function readWeekUsage(packageName: string | null, weekOffset = 0, api: VisionNudgeApi | null = VisionNudge): NudgeWeekUsage | null {
  try {
    return api?.getWeekUsage ? weekUsageOf(api.getWeekUsage(packageName, weekOffset)) : null;
  } catch {
    return null;
  }
}

/**
 * 一歩の開く先を開いた：「閉じた」に1回数える（アプリを出たことに変わりはない）。ホームへは行かない（開く先が前に出ている）。
 * どのアプリの上で出たか分からない（設定の「試す」）・モジュールがないときは数えない
 */
export function countStepAsClose(app: App, api: VisionNudgeApi | null = VisionNudge): NudgeCloseResult | null {
  if (!app?.packageName || !api?.recordClose) return null;
  try {
    return closeResultOf(api.recordClose(app.packageName));
  } catch {
    return null;
  }
}

/**
 * 今日のひとつの「閉じる」（v8）：数えるだけ（閉じた瞬間 C1 を見せてから goHomeFrom でホームへ）。
 * 数えなかった（設定の「試す」・モジュールがない・古い APK で recordClose か goHome がない）ときは null
 */
export function recordCloseFrom(app: App, api: VisionNudgeApi | null = VisionNudge): NudgeCloseResult | null {
  if (!api?.goHome) return null;
  const r = countStepAsClose(app, api);
  return r?.counted ? r : null;
}

/** ホームへ戻す。goHome がない古い APK では、今までの closeToHome（数えてホームへ、なければ閉じるだけ） */
export function goHomeFrom(app: App, api: VisionNudgeApi | null = VisionNudge): void {
  if (api?.goHome) {
    try {
      api.goHome();
      return;
    } catch {
      api.closeTodayOne?.();
      return;
    }
  }
  closeToHome(app, api);
}

/**
 * 「閉じる」：数えてホームへ戻す。閉じたあとの回数を返す。
 * 古い APK（closeToHome がない）では、今日のひとつを閉じるだけにする（数えない）
 */
export function closeToHome(app: App, api: VisionNudgeApi | null = VisionNudge): NudgeCloseResult | null {
  if (!api) return null;
  if (!api.closeToHome) {
    api.closeTodayOne?.();
    return null;
  }
  try {
    return closeResultOf(api.closeToHome(app?.packageName ?? null));
  } catch {
    api.closeTodayOne?.();
    return null;
  }
}
