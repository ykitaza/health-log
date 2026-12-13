import type { NudgeDayUsage, NudgeTodayUsage, NudgeWeekUsage } from '../nudgeBridge';
import {
  approxDuration, closeMomentText, dailyAverage, dayBandOf, durationParts, formatClock, formatCount, formatDuration, headerLabel, headlineNote,
  headlineOf, lifeWeeksLeft, lifeYearDots, remainingText, stepRepeats, todayKey, weekDiff, weekPeriod,
} from '../timeClose';

const MIN = 60_000;
/** 日本時間の時刻（エポックのミリ秒） */
const jst = (iso: string) => Date.parse(`${iso}+09:00`);

const usage = (o: Partial<NudgeTodayUsage> = {}): NudgeTodayUsage => ({
  day: '2026-12-10', usedMs: 0, opens: 1, closes: 0, closesAllApps: 0, lastLeftAt: null, since: null,
  remaining: { ms: 340 * MIN, endsAt: '23:00' }, yesterday: 'opened', ...o,
});

const day = (i: number, o: Partial<NudgeDayUsage> = {}): NudgeDayUsage => ({
  day: `2026-12-${String(7 + i).padStart(2, '0')}`, weekday: i, state: 'pending', opens: 0, closes: 0, usedMs: 0, ...o,
});
const week = (days: Partial<NudgeDayUsage>[]): NudgeWeekUsage => {
  const ds = Array.from({ length: 7 }, (_, i) => day(i, days[i] ?? {}));
  return { start: '2026-12-07', days: ds, closes: ds.reduce((s, d) => s + d.closes, 0), usedMs: ds.reduce((s, d) => s + d.usedMs, 0) };
};

describe('時間の書き方', () => {
  test('時間と分。0分は書かない。1分未満は「1分未満」で「約」を付けない', () => {
    expect(formatDuration(72 * MIN)).toBe('1時間12分');
    expect(formatDuration(60 * MIN)).toBe('1時間');
    expect(formatDuration(45 * MIN + 59_000)).toBe('45分');
    expect(formatDuration(30_000)).toBe('1分未満');
    expect(approxDuration(72 * MIN)).toBe('約 1時間12分');
    expect(approxDuration(59_000)).toBe('1分未満');
    expect(durationParts(799 * MIN)).toEqual([{ num: '13', unit: '時間' }, { num: '19', unit: '分' }]);
    expect(durationParts(0)).toBeNull();
  });
  test('時刻は日本時間、数は3桁ごとにカンマ', () => {
    expect(formatClock(jst('2026-12-10T13:20:00'))).toBe('13:20');
    expect(formatClock(jst('2026-12-10T07:05:00'))).toBe('7:05');
    expect(formatCount(2260)).toBe('2,260');
    expect(formatCount(85)).toBe('85');
  });
});

describe('一歩への置き換え', () => {
  test('使った時間 ÷ 目安を切り捨て。目安がなければ 5分', () => {
    expect(stepRepeats(72 * MIN, 5)).toBe(14);
    expect(stepRepeats(4 * MIN, 5)).toBe(0);
    expect(stepRepeats(72 * MIN, 0)).toBe(14);
    expect(stepRepeats(72 * MIN, 30)).toBe(2);
  });
});

describe('今日のひとつの大きな数（1つだけ）', () => {
  test('きのう開かなかった（今日はじめて・開いた直後）がいちばん先', () => {
    const u = usage({ yesterday: 'not_opened', opens: 1, usedMs: 5_000, sessionMs: 5_000 });
    expect(headlineOf(u)).toEqual({ kind: 'yesterday' });
    expect(headerLabel(headlineOf(u), u, 'YouTube')).toBe('今日はじめての YouTube');
    expect(headlineNote(headlineOf(u), u, null)).toBeNull();
  });
  test('見ている途中（20分ごと・開発版の1分ごと）は「きのうは開かなかった」「〜ぶり」を出さず使った時間にする', () => {
    const from = jst('2026-12-10T13:20:00');
    expect(headlineOf(usage({ yesterday: 'not_opened', opens: 1, usedMs: 20 * MIN, sessionMs: 20 * MIN }))).toEqual({ kind: 'used', ms: 20 * MIN });
    expect(headlineOf(usage({ yesterday: 'not_opened', opens: 1, usedMs: MIN, sessionMs: MIN }))).toEqual({ kind: 'used', ms: MIN });
    expect(headlineOf(usage({ opens: 2, usedMs: 20 * MIN, sessionMs: 20 * MIN, since: { ms: 120 * MIN, from, kind: 'left' } }))).toEqual({ kind: 'used', ms: 20 * MIN });
    // 見ている途中でも1分未満なら今日の残り
    expect(headlineOf(usage({ yesterday: 'not_opened', opens: 1, usedMs: 30_000, sessionMs: 30_000 })).kind).toBe('remaining');
    // 古い APK（sessionMs がない）でも、今日1回目で5分以上使っていれば「きのうは開かなかった」にしない
    expect(headlineOf(usage({ yesterday: 'not_opened', opens: 1, usedMs: 10 * MIN }))).toEqual({ kind: 'used', ms: 10 * MIN });
  });
  test('きのう開かなかったが今日2回目なら、ほかの形', () => {
    expect(headlineOf(usage({ yesterday: 'not_opened', opens: 2 })).kind).toBe('remaining');
  });
  test('前に離れてから（起点が離れた時刻）なら「〜ぶり」。下に離れた時刻と今日の使った時間', () => {
    const from = jst('2026-12-10T13:20:00');
    const u = usage({ opens: 3, usedMs: 61 * MIN, since: { ms: 252 * MIN, from, kind: 'left' } });
    const h = headlineOf(u);
    expect(h).toEqual({ kind: 'since', ms: 252 * MIN, from });
    expect(headerLabel(h, u, 'YouTube')).toBe('YouTube');
    expect(headlineNote(h, u, null)).toBe('13:20 に閉じてから。今日は 約 1時間1分 使った');
    expect(headlineNote(h, usage({ since: { ms: 40 * MIN, from, kind: 'left' } }), null)).toBe('13:20 に閉じてから');
  });
  test('起点が出さない時間の終わり・4:00（今日はじめて）なら「ぶり」と言わない', () => {
    const u = usage({ since: { ms: 160 * MIN, from: jst('2026-12-10T07:00:00'), kind: 'quiet_end' } });
    expect(headlineOf(u).kind).toBe('remaining');
  });
  test('使った時間が 5分以上なら「今日 約 …」と一歩への置き換え（1回未満・一歩なしは出さない）', () => {
    const u = usage({ opens: 4, usedMs: 72 * MIN });
    const h = headlineOf(u);
    expect(h).toEqual({ kind: 'used', ms: 72 * MIN });
    expect(headerLabel(h, u, 'YouTube')).toBe('今日の YouTube');
    expect(headlineNote(h, u, { text: '気になった技術記事を1本読む', minutes: 5 })).toBe('この時間で、気になった技術記事を1本読む が 14回');
    expect(headlineNote(h, u, { text: '長い一歩', minutes: 90 })).toBeNull();
    expect(headlineNote(h, u, null)).toBeNull();
  });
  test('それ以外は今日の残り。下に使った時間（まだ 1分未満）', () => {
    const u = usage({ usedMs: 20_000, remaining: { ms: 799 * MIN, endsAt: '23:00' } });
    const h = headlineOf(u);
    expect(h).toEqual({ kind: 'remaining', ms: 799 * MIN });
    expect(headerLabel(h, u, 'YouTube')).toBe('今日はじめての YouTube');
    expect(headlineNote(h, u, null)).toBe('今日の残りの時間。使った時間は、まだ 1分未満');
    expect(headlineNote(h, usage({ usedMs: 3 * MIN }), null)).toBe('今日の残りの時間。使った時間は、まだ 約 3分');
  });
  test('右上の今日の残り', () => {
    expect(remainingText(usage())).toBe('23:00 まで あと 5時間40分');
  });
});

describe('1日の帯', () => {
  test('出さない時間の終わりから始まりまで。使った時間は終わりの時刻から前に伸ばす', () => {
    const now = jst('2026-12-10T15:00:00');
    const b = dayBandOf({ now, start: '07:00', endsAt: '23:00', usedMs: 60 * MIN, usedEndsAt: now })!;
    expect(b.past).toBeCloseTo(0.5);
    expect(b.used!.from).toBeCloseTo(7 / 16);
    expect(b.used!.to).toBeCloseTo(0.5);
  });
  test('出さない時間がなければ 4:00〜24:00。1分未満は使った区間なし', () => {
    const now = jst('2026-12-10T14:00:00');
    const b = dayBandOf({ now, start: null, endsAt: '24:00', usedMs: 10_000, usedEndsAt: now })!;
    expect(b.past).toBeCloseTo(0.5);
    expect(b.used).toBeNull();
  });
  test('〜ぶりは最後に離れた時刻で終わる区間', () => {
    const now = jst('2026-12-10T17:32:00');
    const left = jst('2026-12-10T13:20:00');
    const b = dayBandOf({ now, start: '07:00', endsAt: '23:00', usedMs: 60 * MIN, usedEndsAt: left })!;
    expect(b.used!.to).toBeCloseTo((13 * 60 + 20 - 420) / 960);
  });
  test('夜中（4:00 前）も前の日の続きとして数える。始まり ≥ 終わりなら帯なし', () => {
    const now = jst('2026-12-11T01:00:00');
    expect(dayBandOf({ now, start: null, endsAt: '24:00', usedMs: 0, usedEndsAt: now })!.past).toBe(1);
    expect(dayBandOf({ now, start: '23:00', endsAt: '07:00', usedMs: 0, usedEndsAt: now })).toBeNull();
  });
});

describe('人生の残りの週', () => {
  const now = jst('2026-12-10T12:00:00');
  test('1985年4月生まれ・85歳で 約 2,260週（Figma の見本）', () => {
    expect(lifeWeeksLeft('1985-04', 85, now)).toBe(2260);
    expect(lifeWeeksLeft('1985-04', 80, now)).toBeLessThan(2260);
  });
  test('過ぎていれば 0、読めなければ null', () => {
    expect(lifeWeeksLeft('1930-01', 80, now)).toBe(0);
    expect(lifeWeeksLeft('1985-13', 85, now)).toBeNull();
    expect(lifeWeeksLeft(null, 85, now)).toBeNull();
  });
  test('年の点：過ぎた年・今の年・残り', () => {
    const dots = lifeYearDots('1985-04', 85, now);
    expect(dots).toHaveLength(85);
    expect(dots.filter((d) => d === 'past')).toHaveLength(41);
    expect(dots[41]).toBe('now');
    expect(lifeYearDots('1986-01', 85, now).filter((d) => d === 'past')).toHaveLength(40);
  });
});

describe('閉じた瞬間（C1）の言い方', () => {
  test('ふだんは「今日 3回目」と「今週 12回」', () => {
    const w = week([{ state: 'closed', closes: 2 }, { state: 'closed', closes: 4 }, { state: 'opened' }, { state: 'closed', closes: 1 }]);
    expect(closeMomentText({ closesToday: 3, closesThisWeek: 12, week: w }, false)).toEqual({ sub: '今日 3回目', note: null, week: '今週 12回', legend: false });
  });
  test('はじめての1回', () => {
    const t = closeMomentText({ closesToday: 1, closesThisWeek: 1, week: week([]) }, true);
    expect(t.sub).toBe('はじめての 1回');
    expect(t.note).toBe('ここから、閉じた回数を数えます');
  });
  test('開かなかった日がある週は1行足して凡例も出す', () => {
    const w = week([{ state: 'not_opened' }, { state: 'closed', closes: 4 }, { state: 'opened' }, { state: 'no_record' }, { state: 'not_opened' }]);
    const t = closeMomentText({ closesToday: 3, closesThisWeek: 7, week: w }, false);
    expect(t.week).toBe('今週は 2日、開かなかった ・ 閉じた 7回');
    expect(t.legend).toBe(true);
  });
});

describe('週のふりかえり（W1）', () => {
  test('1日の平均は記録のある日だけ（まだの日・記録なしは入れない）', () => {
    const w = week([{ state: 'not_opened' }, { state: 'closed', usedMs: 60 * MIN }, { state: 'opened', usedMs: 80 * MIN }, { state: 'no_record', usedMs: 99 * MIN }]);
    expect(dailyAverage(w)).toBe((140 * MIN) / 3);
    expect(dailyAverage(week([]))).toBeNull();
    expect(dailyAverage(null)).toBeNull();
  });
  test('先週との差は向きと量だけ（増えても同じ形）', () => {
    expect(weekDiff(48 * MIN, 60 * MIN)).toEqual({ dir: 'down', text: '先週より 約 12分 少ない' });
    expect(weekDiff(80 * MIN, 60 * MIN)).toEqual({ dir: 'up', text: '先週より 約 20分 多い' });
    expect(weekDiff(60 * MIN + 10_000, 60 * MIN)).toEqual({ dir: 'same', text: '先週とほぼ同じ' });
    expect(weekDiff(48 * MIN, null)).toBeNull();
  });
  test('期間', () => {
    expect(weekPeriod('2026-12-07')).toBe('12月7日（月）〜 13日（日）');
    expect(weekPeriod('2026-12-28')).toBe('12月28日（月）〜 1月3日（日）');
  });
  test('今日は午前4時で区切る', () => {
    expect(todayKey(jst('2026-12-11T03:59:00'))).toBe('2026-12-10');
    expect(todayKey(jst('2026-12-11T04:00:00'))).toBe('2026-12-11');
  });
});
