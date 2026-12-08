/**
 * 日付の扱い（日本時間。'YYYY-MM-DD' の文字で持つ）。ことばの lib/date.ts から、なりたい自分で使うものだけを写した。
 * 「やった」の日は日本時間の午前4時で区切る（夜中は前の日。docs/vision-design.md の small_step.last_done_on、サーバーの vision/domain/day.py と同じ）
 */
export type DateKey = string;

const JST_MS = 9 * 3600_000;
const DAY_MS = 86_400_000;
/** 1日の始まり（日本時間の午前4時） */
export const DAY_START_HOUR = 4;

const pad = (n: number) => String(n).padStart(2, '0');

const keyOfUtc = (t: number): DateKey => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** 日本時間の暦の日付 */
export function jstDate(at: Date): DateKey {
  return keyOfUtc(at.getTime() + JST_MS);
}

/** 「やった」の日（日本時間の午前4時で区切る） */
export function dayOf(at: Date): DateKey {
  return keyOfUtc(at.getTime() + JST_MS - DAY_START_HOUR * 3600_000);
}

export function isDateKey(v: unknown): v is DateKey {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export function addDays(key: DateKey, days: number): DateKey {
  return keyOfUtc(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS);
}

/** 「11/29」（日付の文字。'YYYY-MM-DD' か ISO の時刻。時刻なら日本時間の暦の日） */
export function monthDay(v: string): string {
  const key = isDateKey(v) ? v : jstDate(new Date(v));
  const [, m, d] = key.split('-').map(Number);
  return `${m}/${d}`;
}
