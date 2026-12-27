// ホームの「計器の盤」（刷新 A）の集計：LATEST（直近のトレーニング）・BIG3・LOAD・SLEEP・LOG（週ごとの方眼）・FUEL（今日の食事）。
// 画面（components/homeHud.tsx）から切り離し、jest で確かめる。フェーズ実施中は、BIG3 の Δ をフェーズの開始から、LOG の週の番号をフェーズの週にする
import { addDays, DateKey, daysBetween, MONTH_NAMES_EN, weekStart, yearMonth } from './date';
import type { Big3Role } from './exercises';
import { mealGoalReached, personalBestEvents, PersonalBestEvent } from './growth';
import { average } from './health';
import { thisWeekVolume } from './home';
import { DaySummary, DayType, pfcRatio } from './meals';
import { BALANCE_PARTS, balanceAxisOf } from './partBalance';
import { big3Totals, PhaseSnapshot } from './phases';
import type { PartRecovery } from './recoveryMap';
import { big3Trend, daysInMonth, focusByDate, setVolume, trainingDates, TrainingSetRow, volumeBetween } from './training';

/** BIG3 の差の基準（日前） */
export const BIG3_DELTA_DAYS = 28;
/** BIG3 の線の幅（週） */
export const BIG3_WEEKS = 16;
/** LOG の表示の週の数（スクロールの枠の高さに合わせる） */
export const LOG_WEEKS = 4;
/** LOG で最初にまとめて読む週の上限（記録がもっと古ければスクロールで追加読み込み） */
export const LOG_INITIAL_MAX_WEEKS = 24;
/** LOG の上端までスクロールしたときに追加で読み込む週の数 */
export const LOG_LOAD_MORE_WEEKS = 12;
/** LOG でさかのぼれる週の上限（約 2 年） */
export const LOG_MAX_WEEKS = 104;
/** SLEEP の目標の線（分） */
export const SLEEP_GOAL_MIN = 7 * 60;

// ---- LATEST ----

export type LatestSession = {
  date: DateKey;
  /** 種目の数・セットの数・合計負荷量（kg） */
  exercises: number;
  sets: number;
  volumeKg: number;
  /** その日に自己ベストを更新した種目（その種目の最初の日は数えない） */
  prs: PersonalBestEvent[];
};

/**
 * 直近のトレーニング：upTo（今日）までで、いちばん新しい記録の日のまとめ。記録がなければ null。
 * 負荷量は回数だけの種目も自重の負荷で足す（記録の画面のまとめと同じ）
 */
export function latestSession(rows: TrainingSetRow[], upTo: DateKey): LatestSession | null {
  let date: DateKey | null = null;
  for (const r of rows) if (r.date <= upTo && (date == null || r.date > date)) date = r.date;
  if (date == null) return null;
  const day = rows.filter((r) => r.date === date);
  return {
    date,
    exercises: new Set(day.map((r) => r.exerciseId)).size,
    sets: day.length,
    volumeKg: day.reduce((a, r) => a + setVolume(r), 0),
    prs: personalBestEvents(rows, date).filter((e) => e.date === date),
  };
}

// ---- BIG3 ----

export type Big3Gauge = {
  /** B・S・D の今の推定1RM（kg。記録がなければ null） */
  lifts: { role: Big3Role; kg: number | null }[];
  totalKg: number;
  /**
   * 差（kg）と、その基準：PHASE（フェーズの開始時の記録から）、28D（28 日前）か START（記録が 28 日に満たないので、16 週の中の最初の点）
   */
  deltaKg: number | null;
  deltaBase: 'PHASE' | '28D' | 'START';
  /** 16 週の線の点（x は 0〜1。合計はその日までの最高の推定1RM の和なので、右へ下がらない） */
  points: { x: number; kg: number }[];
  /** 線の始まり・自己ベスト・今の点の番号（points の中）。自己ベストは今と同じ点になることが多い */
  start: number;
  best: number;
  now: number;
};

/**
 * BIG3 の計器：今の合計と B・S・D、差、16 週の線。1 種目も記録がなければ null（筋トレの推移と同じ big3Trend）。
 * 差は、フェーズ実施中で開始時の BIG3 があれば開始時から（Δ PHASE。開始時と今の両方に値がある役だけを足す。lib/phases.ts の big3Totals）、
 * なければ 28 日前から
 */
export function big3Gauge(
  rows: TrainingSetRow[], assignments: Partial<Record<Big3Role, string>>, today: DateKey, phaseStart: PhaseSnapshot['big3'] = null,
): Big3Gauge | null {
  const from = addDays(today, -BIG3_WEEKS * 7);
  const trend = big3Trend(rows, assignments, today, from);
  if (trend.total == null || trend.points.length === 0) return null;
  const span = daysBetween(from, today);
  const points = trend.points.map((p) => ({ x: daysBetween(from, p.date) / span, kg: p.total }));
  const baseDate = addDays(today, -BIG3_DELTA_DAYS);
  const base = trend.points.filter((p) => p.date <= baseDate).pop();
  const deltaBase = base ? '28D' : 'START';
  const ref = base ?? trend.points[0];
  let best = 0;
  points.forEach((p, i) => { if (p.kg >= points[best].kg) best = i; });
  const lifts = trend.lifts.map((l) => ({ role: l.role, kg: l.current }));
  const now = Object.fromEntries(lifts.map((l) => [l.role, l.kg])) as { bench: number | null; squat: number | null; deadlift: number | null };
  const phase = big3Totals(phaseStart, now);
  return {
    lifts,
    totalKg: trend.total,
    deltaKg: phase ? phase[1] - phase[0] : trend.points.length > 1 || base ? trend.total - ref.total : null,
    deltaBase: phase ? 'PHASE' : deltaBase,
    points,
    start: 0,
    best,
    now: points.length - 1,
  };
}

// ---- LOAD ----

export type LoadGauge = {
  /** 今週（月〜日）の日ごとの負荷量（kg）。今日より後は null */
  thisWeek: (number | null)[];
  /** 先週の日ごとの負荷量（kg） */
  lastWeek: number[];
  /** 今週の月曜から今日まで（ホームの今までの「合計負荷量／今週」と同じ） */
  totalKg: number;
  /** 先週の月曜から、今日と同じ曜日までの負荷量（kg）。先週比と、筋トレの推移の「先週より」の基準 */
  lastWeekToDateKg: number;
  /** 先週の同じ曜日まで（月曜〜今日と同じ曜日）と比べた増減（%）。先週のその分が 0 なら null */
  vsLastWeekPct: number | null;
};

export function loadGauge(rows: TrainingSetRow[], today: DateKey): LoadGauge {
  const mon = weekStart(today);
  const lastMon = addDays(mon, -7);
  const thisWeek = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(mon, i);
    return d > today ? null : volumeBetween(rows, d, d);
  });
  const lastWeek = Array.from({ length: 7 }, (_, i) => { const d = addDays(lastMon, i); return volumeBetween(rows, d, d); });
  const totalKg = thisWeekVolume(rows, today);
  const lastToDate = volumeBetween(rows, lastMon, addDays(today, -7));
  return { thisWeek, lastWeek, totalKg, lastWeekToDateKg: lastToDate, vsLastWeekPct: lastToDate > 0 ? Math.round((totalKg / lastToDate - 1) * 100) : null };
}

// ---- SLEEP ----

export type SleepGauge = {
  /** 昨夜（今日に起きた分。なければ null） */
  lastNightMin: number | null;
  /** 今日までの 7 日（古い順。記録がない日は null） */
  days: { date: DateKey; min: number | null }[];
  /** 記録のある日の平均（分。なければ null） */
  averageMin: number | null;
  goalMin: number;
};

/** 睡眠は起きた日でまとめてある（Health Connect の取り込み）。今日の分が昨夜 */
export function sleepGauge(sleep: { date: DateKey; asleepMin: number }[], today: DateKey): SleepGauge {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, min: sleep.find((s) => s.date === date)?.asleepMin ?? null };
  });
  return {
    lastNightMin: days[6].min,
    days,
    averageMin: average(days.flatMap((d) => (d.min == null ? [] : [d.min]))),
    goalMin: SLEEP_GOAL_MIN,
  };
}

// ---- LOG ----

/** 部位の頭文字（方眼のマスの右下）。レーダーの軸に当たれば軸の 1 文字目（背中 → 背、上腕三頭筋 → 腕）、なければ名前の 1 文字目 */
export function partInitial(part: string): string {
  const axis = balanceAxisOf(part);
  return (axis ?? part.trim()).slice(0, 1);
}

export type LogCell = {
  date: DateKey;
  day: number;
  /** 今日より後（中身を出さない） */
  future: boolean;
  today: boolean;
  /** 負荷量（kg）と、塗りの濃さの段（0 は記録なし、1〜3） */
  volumeKg: number;
  level: 0 | 1 | 2 | 3;
  /** その日の主な部位（なければ null）と頭文字。今日がまだなら、おすすめの部位（suggested） */
  part: string | null;
  initial: string | null;
  suggested: boolean;
  /** 食事の目標を達成した（カロリーとたんぱく質が目標の 90% 以上。成長スコアと同じ） */
  mealGoal: boolean;
  /** 体重を測った */
  weighed: boolean;
  /** ケガをした日 */
  injury: boolean;
};

export type LogWeek = { label: string; current: boolean; cells: LogCell[] };

/**
 * LOG の週の名前。phaseWeek（今週のフェーズの週。フェーズがなければ null）があれば、今週の行をその週にし、上の行を 1 ずつ戻す
 * （行は月曜始まりの暦の週で、フェーズの週は開始日の曜日から数えるため、今週の行に合わせる）。1 より前（フェーズの前）の行は「—」。
 * フェーズがなければ、直近 4 週は W1〜W4、それより前の週は空文字（月の区切りは画面側で出す）
 */
export function logWeekLabels(phaseWeek: number | null, count = LOG_WEEKS): string[] {
  return Array.from({ length: count }, (_, w) => {
    if (phaseWeek != null) {
      const n = phaseWeek - (count - 1 - w);
      return n >= 1 ? `W${n}` : '—';
    }
    const recentOffset = w - (count - LOG_WEEKS);
    return recentOffset >= 0 ? `W${recentOffset + 1}` : '';
  });
}

/** LOG の見出しの週の範囲（「W3-W6」）。フェーズの前の行（「—」）は除く */
export function logWeekRange(labels: string[]): string {
  const ws = labels.filter((l) => l.startsWith('W'));
  return ws.length === 0 ? '' : ws.length === 1 ? ws[0] : `${ws[0]}-${ws[ws.length - 1]}`;
}

export type LogInput = {
  rows: TrainingSetRow[];
  partName: (bodyPartId: string) => string;
  /** 方眼の期間の食事のまとめ（日ごと） */
  meals: Pick<DaySummary, 'date' | 'meals' | 'total' | 'target'>[];
  /** 体重を測った日 */
  weighed: Set<DateKey>;
  /** ケガをした日 */
  injured: Set<DateKey>;
  /** 今日がまだのときのおすすめの部位 */
  suggest: string | null;
  /** 今週のフェーズの週（フェーズ実施中だけ。週の名前に使う） */
  phaseWeek?: number | null;
};

/** 方眼の最初の日（weeks 週分の月曜。既定は直近 4 週） */
export const logFrom = (today: DateKey, weeks = LOG_WEEKS) => addDays(weekStart(today), -7 * (weeks - 1));

/** 記録のある最も古い日付から今日までに必要な週の数（minWeeks〜cap の範囲に収める） */
export function logWeekCount(dates: Iterable<DateKey>, today: DateKey, minWeeks = LOG_WEEKS, cap = LOG_INITIAL_MAX_WEEKS): number {
  let earliest: DateKey | null = null;
  for (const d of dates) {
    if (d <= today && (earliest == null || d < earliest)) earliest = d;
  }
  if (earliest == null) return Math.min(cap, Math.max(LOG_WEEKS, minWeeks));
  const span = Math.floor(daysBetween(weekStart(earliest), weekStart(today)) / 7) + 1;
  return Math.min(cap, Math.max(LOG_WEEKS, minWeeks, span));
}

/** 塗りの段：方眼の中でいちばん多い日を 3 として、3 等分 */
export function volumeLevel(volumeKg: number, maxKg: number): 0 | 1 | 2 | 3 {
  if (volumeKg <= 0 || maxKg <= 0) return 0;
  const r = volumeKg / maxKg;
  return r <= 1 / 3 ? 1 : r <= 2 / 3 ? 2 : 3;
}

/** 週ごとの方眼（月曜始まり、古い週が上。既定は直近 4 週）。週の名前は logWeekLabels */
export function logGrid(input: LogInput, today: DateKey, weeks = LOG_WEEKS): LogWeek[] {
  const count = Math.max(LOG_WEEKS, weeks);
  const from = logFrom(today, count);
  const dates = Array.from({ length: count * 7 }, (_, i) => addDays(from, i));
  const inRange = input.rows.filter((r) => r.date >= from && r.date <= today);
  const volumes = new Map<DateKey, number>();
  for (const r of inRange) volumes.set(r.date, (volumes.get(r.date) ?? 0) + setVolume(r));
  const max = Math.max(0, ...volumes.values());
  const focus = new Map(focusByDate(inRange, input.partName).map((d) => [d.date, d.parts[0]]));
  const meals = new Map(input.meals.map((m) => [m.date, m]));
  const cells = dates.map((date): LogCell => {
    const future = date > today;
    const isToday = date === today;
    const trained = inRange.some((r) => r.date === date);
    const own = focus.get(date) ?? null;
    const suggested = isToday && !trained && input.suggest != null;
    const part = future ? null : own ?? (suggested ? input.suggest : null);
    const meal = meals.get(date);
    const volumeKg = volumes.get(date) ?? 0;
    return {
      date, day: Number(date.slice(8)), future, today: isToday,
      volumeKg, level: future ? 0 : trained ? Math.max(1, volumeLevel(volumeKg, max)) as 1 | 2 | 3 : 0,
      part, initial: part ? partInitial(part) : null, suggested,
      mealGoal: !future && meal != null && mealGoalReached(meal),
      weighed: !future && input.weighed.has(date),
      injury: !future && input.injured.has(date),
    };
  });
  const labels = logWeekLabels(input.phaseWeek ?? null, count);
  return Array.from({ length: count }, (_, w) => ({
    label: labels[w], current: w === count - 1, cells: cells.slice(w * 7, w * 7 + 7),
  }));
}

export type MonthSummary = { month: string; monthJa: string; days: number; volumeKg: number };

/** 指定した年月の筋トレ日数と合計負荷量（kg）。今日より後は数えない */
export function monthSummaryFor(rows: TrainingSetRow[], year: number, month: number, today: DateKey): MonthSummary {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastOfMonth = addDays(nextMonth, -1);
  const upTo = lastOfMonth < today ? lastOfMonth : today;
  const dates = trainingDates(rows.filter((r) => r.date <= upTo));
  const volumeKg = upTo >= first ? volumeBetween(rows, first, upTo) : 0;
  return { month: MONTH_NAMES_EN[month - 1].slice(0, 3).toUpperCase(), monthJa: `${month}月`, days: daysInMonth(dates, year, month), volumeKg };
}

/** 方眼の右上：今月の英字（NOV）と日本語（11月。クラシック）、今月の筋トレの日数、今月の合計負荷量（kg） */
export function monthSummary(rows: TrainingSetRow[], today: DateKey): MonthSummary {
  const { year, month } = yearMonth(today);
  return monthSummaryFor(rows, year, month, today);
}

/** スクロール中の表示範囲（topIndex から windowSize 週）で最も日数の多い年月（同数なら新しい月） */
export function visibleLogMonth(weeks: LogWeek[], topIndex: number, windowSize = LOG_WEEKS): { year: number; month: number } | null {
  const slice = weeks.slice(Math.max(0, topIndex), Math.max(0, topIndex) + windowSize);
  const counts = new Map<string, { year: number; month: number; n: number }>();
  for (const w of slice) {
    for (const c of w.cells) {
      const { year, month } = yearMonth(c.date);
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const cur = counts.get(key);
      if (cur) cur.n++;
      else counts.set(key, { year, month, n: 1 });
    }
  }
  let best: { key: string; year: number; month: number; n: number } | null = null;
  for (const [key, v] of counts) {
    if (!best || v.n > best.n || (v.n === best.n && key > best.key)) best = { key, ...v };
  }
  return best ? { year: best.year, month: best.month } : null;
}

/** 週の左に出す月の名（1 日を含む週、または先頭の週だけ返す。フェーズ名などがある週は呼ばない） */
export function weekMonthTag(week: LogWeek, index: number): { en: string; ja: string } | null {
  const firstDay = week.cells.find((c) => c.day === 1) ?? (index === 0 ? week.cells[0] : null);
  if (!firstDay) return null;
  const { month } = yearMonth(firstDay.date);
  return { en: MONTH_NAMES_EN[month - 1].slice(0, 3).toUpperCase(), ja: `${month}月` };
}

/** マスの読み上げ：「11月6日 金曜、筋トレ 2.4トン 胸、食事の目標を達成、体重を測った、ケガ」 */
export function logCellLabel(c: LogCell, dateText: string, volumeText: string): string {
  if (c.future) return `${dateText}、これから`;
  return [
    dateText + (c.today ? ' 今日' : ''),
    c.level > 0 ? `筋トレ ${volumeText}${c.part ? ` ${c.part}` : ''}` : c.suggested && c.part ? `おすすめ ${c.part}` : '筋トレなし',
    c.mealGoal ? '食事の目標を達成' : '',
    c.weighed ? '体重を測った' : '',
    c.injury ? 'ケガ' : '',
  ].filter(Boolean).join('、');
}

// ---- 部位の状態（今週の部位のカードのケガの印） ----

export type PartState = 'injury' | 'recovering' | null;

/** 軸ごとの状態：ケガ（直している途中）があれば injury、回復中なら recovering。部位の名前を軸に寄せる（上腕二頭筋・三頭筋 → 腕） */
export function partStates(list: PartRecovery[], hurt: (p: PartRecovery) => boolean): PartState[] {
  return BALANCE_PARTS.map((axis) => {
    const own = list.filter((p) => balanceAxisOf(p.name) === axis);
    if (own.some(hurt)) return 'injury';
    return own.some((p) => p.level > 0) ? 'recovering' : null;
  });
}

// ---- FUEL ----

export type FuelGauge = {
  kcal: number;
  kcalTarget: number | null;
  dayType: DayType;
  /** PFC の kcal の割合（%）。何も食べていなければ null */
  ratio: { p: number; f: number; c: number } | null;
  grams: { key: 'P' | 'F' | 'C'; g: number; target: number | null }[];
};

export function fuelGauge(d: Pick<DaySummary, 'dayType' | 'total' | 'target'>): FuelGauge {
  return {
    kcal: d.total.kcal,
    kcalTarget: d.target?.kcal ?? null,
    dayType: d.dayType,
    ratio: pfcRatio(d.total),
    grams: [
      { key: 'P', g: d.total.protein_g, target: d.target?.protein_g ?? null },
      { key: 'F', g: d.total.fat_g, target: d.target?.fat_g ?? null },
      { key: 'C', g: d.total.carbs_g, target: d.target?.carbs_g ?? null },
    ],
  };
}
