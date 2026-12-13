/**
 * 「時間と閉じる」（#36・Figma「気」の v8）の数と時間の言い方。画面（今日のひとつ I1・閉じた瞬間 C1・週のふりかえり W1・人生の残りの週 E4）が使う。
 * 記録はネイティブ（lib/nudgeUsage.ts）が端末の中だけに持つ。ここは形を決めるだけで、どこにも送らない。
 * 時刻は日本時間（lib/date.ts と同じ）。時間は目安なので、使った時間には「約」を付け、1分未満は「1分未満」
 */
import { dayOf } from './date';
import type { NudgeDayState, NudgeDayUsage, NudgeTodayUsage, NudgeWeekUsage } from './nudgeBridge';

const MIN = 60_000;
const JST_MS = 9 * 3600_000;
/** 「〜ぶり」でない大きな数を「今日 約 …」にする、使った時間の下限 */
export const USED_HEADLINE_MIN = 5;
/** 一歩に目安の分がないときの分 */
export const DEFAULT_STEP_MINUTES = 5;
export const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'] as const;
export const LIFE_AGES = [80, 85, 90] as const;
export const DEFAULT_LIFE_AGE = 85;

/** 時間の部品（数と単位）。大きな数で数字だけを太くするため。1分未満は null */
export type DurationPart = { num: string; unit: string };

export function durationParts(ms: number): DurationPart[] | null {
  const m = Math.floor(Math.max(0, ms) / MIN);
  if (m < 1) return null;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return [{ num: String(r), unit: '分' }];
  return r === 0 ? [{ num: String(h), unit: '時間' }] : [{ num: String(h), unit: '時間' }, { num: String(r), unit: '分' }];
}

/** 「1時間12分」「45分」「1分未満」 */
export function formatDuration(ms: number): string {
  const parts = durationParts(ms);
  return parts ? parts.map((p) => p.num + p.unit).join('') : '1分未満';
}

/** 使った時間（目安）：「約 1時間12分」。1分未満は「1分未満」（「約」を付けない） */
export function approxDuration(ms: number): string {
  return durationParts(ms) ? `約 ${formatDuration(ms)}` : '1分未満';
}

/** エポックのミリ秒を日本時間の「13:20」に */
export function formatClock(at: number): string {
  const d = new Date(at + JST_MS);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** 3桁ごとのカンマ（「2,260」。Intl に頼らない） */
export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 一歩への置き換え：使った時間 ÷ 一歩の目安（分）を切り捨て。目安がなければ 5分 */
export function stepRepeats(usedMs: number, minutes: number | null | undefined): number {
  const m = minutes && minutes > 0 ? minutes : DEFAULT_STEP_MINUTES;
  return Math.floor(Math.max(0, usedMs) / MIN / m);
}

/**
 * 今日のひとつの大きな数（1つだけ。v8 I1）。上から当てはまる1つ：
 * きのう開かなかった（今日はじめて）→ yesterday／前にこのアプリから離れてから 30分以上（ネイティブの since。起点が離れた時刻のときだけ）→ since／
 * 今日使った時間が 5分以上 → used／それ以外 → remaining（今日の残り）
 */
export type Headline =
  | { kind: 'yesterday' }
  | { kind: 'since'; ms: number; from: number }
  | { kind: 'used'; ms: number }
  | { kind: 'remaining'; ms: number };

/** 見ている途中（20分ごと・開発版の1分ごと）とみなす今のセッションの長さ */
const MID_SESSION_MS = 30_000;

export function headlineOf(u: NudgeTodayUsage): Headline {
  const midSession = (u.sessionMs ?? 0) >= MID_SESSION_MS;
  const oldApkMidSession = u.sessionMs == null && u.opens <= 1 && u.usedMs >= USED_HEADLINE_MIN * MIN;
  if (!midSession && !oldApkMidSession && u.yesterday === 'not_opened' && u.opens <= 1) return { kind: 'yesterday' };
  // 起点が出さない時間の終わり・4:00 のときは、今日はじめて開いたので「ぶり」と言わない（本当の前回はきのう）
  if (!midSession && u.since && u.since.kind === 'left') return { kind: 'since', ms: u.since.ms, from: u.since.from };
  if (u.usedMs >= (midSession ? MIN : USED_HEADLINE_MIN * MIN)) return { kind: 'used', ms: u.usedMs };
  return { kind: 'remaining', ms: u.remaining.ms };
}

/** 見出しの行の左（「今日の YouTube」「今日はじめての YouTube」「YouTube」） */
export function headerLabel(h: Headline, u: NudgeTodayUsage, label: string): string {
  if (h.kind === 'since') return label;
  return u.opens <= 1 ? `今日はじめての ${label}` : `今日の ${label}`;
}

/** 大きな数の下の1行。出さないときは null */
export function headlineNote(h: Headline, u: NudgeTodayUsage, step: { text: string; minutes: number } | null): string | null {
  switch (h.kind) {
    case 'since': {
      const used = durationParts(u.usedMs) ? `。今日は ${approxDuration(u.usedMs)} 使った` : '';
      return `${formatClock(h.from)} に閉じてから${used}`;
    }
    case 'used': {
      const n = step ? stepRepeats(u.usedMs, step.minutes) : 0;
      return step && n >= 1 ? `この時間で、${step.text} が ${n}回` : null;
    }
    case 'remaining':
      return `今日の残りの時間。使った時間は、まだ ${approxDuration(u.usedMs)}`;
    case 'yesterday':
      return null;
  }
}

/** 「23:00 まで あと 5時間40分」（右上の小さな残り） */
export function remainingText(u: NudgeTodayUsage): string {
  return `${u.remaining.endsAt} まで あと ${formatDuration(u.remaining.ms)}`;
}

/** 読み上げの文（大きな数） */
export function headlineSpeech(h: Headline): string {
  switch (h.kind) {
    case 'yesterday': return 'きのうは開かなかった';
    case 'since': return `${approxDuration(h.ms)}ぶり`;
    case 'used': return `今日 ${approxDuration(h.ms)}`;
    case 'remaining': return `あと ${formatDuration(h.ms)}`;
  }
}

const minutesOfHm = (hm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** 日の区切り（午前4時）からの分。4:00 より前は前の日の続き（+24時間） */
const dayMinute = (min: number) => (min < 240 ? min + 1440 : min);
const minuteOfEpoch = (at: number) => {
  const d = new Date(at + JST_MS);
  return dayMinute(d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60);
};

/** 1日の帯（0〜1 の割合）。past：過ぎた時間、used：このアプリを使った時間（まとめた1つの区間） */
export type DayBandShape = { past: number; used: { from: number; to: number } | null };

/**
 * 1日の帯：出さない時間の終わり（なければ 4:00）から、今日の残りの終わり（endsAt。出さない時間の始まりか 24:00）まで。
 * ネイティブは使った時間の合計しか持たないので、使った時間は usedEndsAt（ふだんは今、〜ぶりは最後に離れた時刻）で終わる1つの区間にする
 */
export function dayBandOf(o: { now: number; start: string | null; endsAt: string; usedMs: number; usedEndsAt: number }): DayBandShape | null {
  const s = dayMinute(minutesOfHm(o.start ?? '04:00') ?? 240);
  const endRaw = minutesOfHm(o.endsAt);
  if (endRaw == null) return null;
  const e = endRaw === 1440 ? 1440 : dayMinute(endRaw);
  if (e <= s) return null;
  const frac = (min: number) => Math.min(1, Math.max(0, (min - s) / (e - s)));
  const past = frac(minuteOfEpoch(o.now));
  if (o.usedMs < MIN) return { past, used: null };
  const end = Math.min(minuteOfEpoch(o.usedEndsAt), minuteOfEpoch(o.now));
  const to = frac(end);
  const from = frac(end - o.usedMs / MIN);
  return { past, used: to > from ? { from, to } : null };
}

/** 生まれた年月（'YYYY-MM'）を読む */
export function parseBirth(v: string | null | undefined): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(v ?? '');
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/** 人生の残りの週（おおよそ）：生まれた月の1日から age 歳までの残り。過ぎていれば 0。読めなければ null */
export function lifeWeeksLeft(birth: string | null | undefined, age: number, now: number): number | null {
  const b = parseBirth(birth);
  if (!b) return null;
  const end = Date.UTC(b.year + age, b.month - 1, 1) - JST_MS;
  return Math.max(0, Math.round((end - now) / (7 * 86_400_000)));
}

/** E4 の見本の点（1点＝1年）。past：過ぎた年、now：今の年、rest：残り */
export function lifeYearDots(birth: string | null | undefined, age: number, now: number): ('past' | 'now' | 'rest')[] {
  const b = parseBirth(birth);
  const d = new Date(now + JST_MS);
  const lived = b ? (d.getUTCFullYear() - b.year) - (d.getUTCMonth() + 1 < b.month ? 1 : 0) : -1;
  return Array.from({ length: age }, (_, i) => (i < lived ? 'past' : i === lived ? 'now' : 'rest'));
}

/** 閉じたあとに出すもの（C1） */
export type CloseMomentText = { sub: string; note: string | null; week: string; legend: boolean };

export function closeMomentText(r: { closesToday: number; closesThisWeek: number; week: NudgeWeekUsage }, first: boolean): CloseMomentText {
  const notOpened = notOpenedDays(r.week);
  return {
    sub: first ? 'はじめての 1回' : `今日 ${r.closesToday}回目`,
    note: first ? 'ここから、閉じた回数を数えます' : null,
    week: notOpened > 0 ? `今週は ${notOpened}日、開かなかった ・ 閉じた ${r.closesThisWeek}回` : `今週 ${r.closesThisWeek}回`,
    legend: notOpened > 0 || r.week.days.some((d) => d.state === 'no_record'),
  };
}

export const notOpenedDays = (w: NudgeWeekUsage) => w.days.filter((d) => d.state === 'not_opened').length;

/** 平均に入れる日（記録がある、過ぎた日と今日。まだの日・記録なしは入れない） */
const RECORDED: NudgeDayState[] = ['closed', 'opened', 'not_opened'];

/** 1日の平均の使った時間（ミリ秒）。記録のある日がなければ null */
export function dailyAverage(w: NudgeWeekUsage | null): number | null {
  const days = (w?.days ?? []).filter((d) => RECORDED.includes(d.state));
  if (days.length === 0) return null;
  return days.reduce((s, d) => s + d.usedMs, 0) / days.length;
}

/** 先週との差（「先週より 約 12分 少ない」）。色は付けない。比べられなければ null */
export function weekDiff(thisAvg: number | null, lastAvg: number | null): { dir: 'down' | 'up' | 'same'; text: string } | null {
  if (thisAvg == null || lastAvg == null) return null;
  const diff = Math.round((thisAvg - lastAvg) / MIN) * MIN;
  if (diff === 0) return { dir: 'same', text: '先週とほぼ同じ' };
  return diff < 0
    ? { dir: 'down', text: `先週より 約 ${formatDuration(-diff)} 少ない` }
    : { dir: 'up', text: `先週より 約 ${formatDuration(diff)} 多い` };
}

/** 週の期間（「12月8日（月）〜 14日（日）」。月をまたげば終わりにも月） */
export function weekPeriod(start: string): string {
  const s = Date.parse(`${start}T00:00:00Z`);
  if (Number.isNaN(s)) return '';
  const a = new Date(s);
  const b = new Date(s + 6 * 86_400_000);
  const head = `${a.getUTCMonth() + 1}月${a.getUTCDate()}日（月）`;
  const tail = a.getUTCMonth() === b.getUTCMonth() ? `${b.getUTCDate()}日（日）` : `${b.getUTCMonth() + 1}月${b.getUTCDate()}日（日）`;
  return `${head}〜 ${tail}`;
}

/** 今日（午前4時で区切る）の YYYY-MM-DD。週の列で今日を太くするため */
export const todayKey = (now: number) => dayOf(new Date(now));

/** 日の輪の読み上げ */
export function dayStateSpeech(d: Pick<NudgeDayUsage, 'state' | 'closes'>): string {
  switch (d.state) {
    case 'not_opened': return '開かなかった';
    case 'closed': return `閉じた ${d.closes}回`;
    case 'opened': return '開いた';
    case 'no_record': return '記録なし';
    case 'pending': return 'まだ';
  }
}
