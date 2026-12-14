import type { NudgeCloseResult, NudgeWeekUsage, VisionNudgeApi } from '../nudgeBridge';
import { closeToHome, countStepAsClose, goHomeFrom, recordCloseFrom, dayStateOf, readTodayUsage, readWeekUsage, todayUsageOf, weekUsageOf } from '../nudgeUsage';

const day = (d: string, weekday: number, state: string, closes = 0, usedMs = 0) => ({ day: d, weekday, state, opens: closes, closes, usedMs });
const week = {
  start: '2026-12-07', closes: 3, usedMs: 600_000,
  days: [
    day('2026-12-07', 0, 'not_opened'), day('2026-12-08', 1, 'closed', 3, 600_000), day('2026-12-09', 2, 'no_record'),
    day('2026-12-10', 3, 'pending'), day('2026-12-11', 4, 'pending'), day('2026-12-12', 5, 'pending'), day('2026-12-13', 6, 'pending'),
  ],
};
const closed: NudgeCloseResult = { counted: true, closesToday: 3, closesThisWeek: 3, week: weekUsageOf(week)! };
const youtube = { packageName: 'com.google.android.youtube', label: 'YouTube' };

describe('nudgeUsage', () => {
  it('週と今日の記録を、形をそろえて読む。知らない状態は「記録なし」', () => {
    expect(dayStateOf('closed')).toBe('closed');
    expect(dayStateOf('someday')).toBe('no_record');
    expect(weekUsageOf(null)).toBeNull();
    expect(weekUsageOf({ start: '2026-12-07' })).toBeNull();
    const w = weekUsageOf({ ...week, days: [...week.days.slice(0, 6), { ...week.days[6], state: 'later', usedMs: 'x' }] })!;
    expect(w.days.map((d) => d.state)).toEqual(['not_opened', 'closed', 'no_record', 'pending', 'pending', 'pending', 'no_record']);
    expect(w.closes).toBe(3);
    expect(w.usedMs).toBe(600_000);

    expect(todayUsageOf({
      day: '2026-12-10', usedMs: 72 * 60_000, opens: 2, closes: 1, closesAllApps: 3, lastLeftAt: 1_765_340_400_000,
      since: { ms: 252 * 60_000, from: 1_765_340_400_000, kind: 'left' }, remaining: { ms: 340 * 60_000, endsAt: '23:00' }, yesterday: 'not_opened',
      sessionMs: 20 * 60_000,
    })).toEqual({
      day: '2026-12-10', usedMs: 72 * 60_000, opens: 2, closes: 1, closesAllApps: 3, lastLeftAt: 1_765_340_400_000,
      since: { ms: 252 * 60_000, from: 1_765_340_400_000, kind: 'left' }, remaining: { ms: 340 * 60_000, endsAt: '23:00' }, yesterday: 'not_opened',
      sessionMs: 20 * 60_000,
    });
    const t = todayUsageOf({ day: '2026-12-10', since: { ms: 1, from: 0, kind: 'other' }, remaining: null, lastLeftAt: null })!;
    expect(t.since).toBeNull();
    expect(t.remaining).toEqual({ ms: 0, endsAt: '24:00' });
    expect(t.yesterday).toBe('no_record');
    expect(t.sessionMs).toBeUndefined();
  });

  it('モジュールがない・古い APK・呼べないときは null', () => {
    expect(readTodayUsage('com.google.android.youtube', null)).toBeNull();
    expect(readWeekUsage(null, 0, {})).toBeNull();
    expect(readWeekUsage(null, 0, { getWeekUsage: () => { throw new Error('x'); } })).toBeNull();
    const api: VisionNudgeApi = { getWeekUsage: jest.fn(() => week as unknown as NudgeWeekUsage) };
    expect(readWeekUsage('com.google.android.youtube', -1, api)?.closes).toBe(3);
    expect(api.getWeekUsage).toHaveBeenCalledWith('com.google.android.youtube', -1);
  });

  it('一歩の開く先を開いたら「閉じた」に数える。どのアプリでもない（試す）ときは数えない', () => {
    const api: VisionNudgeApi = { recordClose: jest.fn(() => closed) };
    expect(countStepAsClose(youtube, api)).toEqual(closed);
    expect(api.recordClose).toHaveBeenCalledWith('com.google.android.youtube');
    expect(countStepAsClose(null, api)).toBeNull();
    expect(countStepAsClose(undefined, api)).toBeNull();
    expect(api.recordClose).toHaveBeenCalledTimes(1);
    expect(countStepAsClose(youtube, null)).toBeNull();
  });

  it('「閉じる」は数えてホームへ。古い APK では今日のひとつを閉じるだけ', () => {
    const api: VisionNudgeApi = { closeToHome: jest.fn(() => closed), closeTodayOne: jest.fn() };
    expect(closeToHome(youtube, api)).toEqual(closed);
    expect(api.closeToHome).toHaveBeenCalledWith('com.google.android.youtube');
    expect(closeToHome(null, api)).toEqual(closed);
    expect(api.closeToHome).toHaveBeenLastCalledWith(null);
    expect(api.closeTodayOne).not.toHaveBeenCalled();

    const old: VisionNudgeApi = { closeTodayOne: jest.fn() };
    expect(closeToHome(youtube, old)).toBeNull();
    expect(old.closeTodayOne).toHaveBeenCalledTimes(1);
    expect(closeToHome(youtube, null)).toBeNull();
  });

  it('今日のひとつの「閉じる」（v8）：数えるだけ（goHome があるときだけ）。数えなかったら null。ホームへは goHomeFrom', () => {
    const calls: string[] = [];
    const api: VisionNudgeApi = {
      recordClose: (p) => { calls.push(`record:${p}`); return p ? closed : { ...closed, counted: false }; },
      goHome: () => { calls.push('home'); return true; },
      closeTodayOne: () => { calls.push('close'); },
    };
    expect(recordCloseFrom(youtube, api)).toEqual(closed);
    expect(recordCloseFrom(null, api)).toBeNull();
    expect(recordCloseFrom(youtube, { recordClose: api.recordClose })).toBeNull();
    goHomeFrom(youtube, api);
    expect(calls).toEqual(['record:com.google.android.youtube', 'home']);
    // goHome のない古い APK は、今までの closeToHome（なければ閉じるだけ）
    const old: string[] = [];
    goHomeFrom(youtube, { closeTodayOne: () => { old.push('close'); } });
    expect(old).toEqual(['close']);
  });
});
