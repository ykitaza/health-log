/**
 * 今日のひとつを出すアプリと出し方（docs/vision-design.md の nudge_app・nudge_setting）。画面の文と、ID の決め方。
 * ネイティブへの受け渡し（setConfig）は lib/nudgePush.ts
 */
import { uuid5 } from './uuid5';

/** vision の名前空間（サーバーの vision/domain/catalog.py・testdata/vision/catalog.json と同じ） */
export const VISION_NAMESPACE = '5d2c8e1a-7b3f-4a9e-8c6d-1f0e2b4a6c8d';
export const NUDGE_SETTING_ID = 'current';

/** 出すアプリの ID（パッケージ名から決める。小文字） */
export const nudgeAppId = (packageName: string) => uuid5(VISION_NAMESPACE, packageName).toLowerCase();

/**
 * every_time（開くたびに）は、ほかのアプリ・ホームから入るたびに出す（試すとき用）。
 * open_and_every_20min（開いたときと、20分ごと）は、入ったときに出し、続けて見ている間は20分ごとに出す（新しく登録するアプリの既定）
 */
export type NudgeMode = 'open_and_every_20min' | 'first_of_day' | 'after_20min' | 'every_time' | 'off';
export const MODES: NudgeMode[] = ['open_and_every_20min', 'first_of_day', 'after_20min', 'every_time', 'off'];
export const MODE_LABEL: Record<NudgeMode, string> = {
  open_and_every_20min: '開いたときと、20分ごと', first_of_day: '1日の最初の1回', after_20min: '20分見たら1回', every_time: '開くたびに', off: 'オフ',
};
/** 出し方のシートで、選ぶものの下に出す一言（Figma v6 の F2） */
export const MODE_DESC: Record<Exclude<NudgeMode, 'off'>, string> = {
  open_and_every_20min: '開いたときに出し、続けて見ている間は20分ごとに',
  first_of_day: 'その日はじめて開いたときだけ',
  after_20min: '続けて20分見たときに、ひと区切りとして',
  every_time: '開くたびに出ます。試すとき向け',
};
/** 出し方のシートで選べるもの。「出さない」は置かない（オンとオフは行のトグルだけ。オフのアプリで選ぶとオンになる） */
export const CHOOSABLE_MODES: Exclude<NudgeMode, 'off'>[] = ['open_and_every_20min', 'first_of_day', 'after_20min', 'every_time'];
/** 新しく足したアプリ・オンにしたアプリの出し方（もう出しているアプリの出し方は変えない） */
export const DEFAULT_MODE: NudgeMode = 'open_and_every_20min';

/** ネイティブのモジュール（listLaunchableApps）がないときの候補（Figma の O1・F と同じ4つ） */
export const PRESET_APPS: { packageName: string; label: string }[] = [
  { packageName: 'com.google.android.youtube', label: 'YouTube' },
  { packageName: 'com.twitter.android', label: 'X' },
  { packageName: 'com.instagram.android', label: 'Instagram' },
  { packageName: 'com.zhiliaoapp.musically', label: 'TikTok' },
];

export type NudgeApp = { id: string; packageName: string; label: string; mode: NudgeMode; sortOrder: number };

/** 設定（E）の「出すアプリ」の値（「YouTube ほか2」）。出すアプリがなければ「なし」 */
export function appsSummary(apps: NudgeApp[]): string {
  const on = apps.filter((a) => a.mode !== 'off');
  if (on.length === 0) return 'なし';
  return on.length === 1 ? on[0].label : `${on[0].label} ほか${on.length - 1}`;
}

/** 設定（E）の「出し方」の値。出すアプリの出し方がそろっていればその名前、ばらばらなら「アプリごと」 */
export function modeSummary(apps: NudgeApp[]): string {
  const modes = [...new Set(apps.filter((a) => a.mode !== 'off').map((a) => a.mode))];
  if (modes.length === 0) return MODE_LABEL[DEFAULT_MODE];
  return modes.length === 1 ? MODE_LABEL[modes[0]] : 'アプリごと';
}

/** 「23:00–7:00」。なければ「なし」 */
export function quietSummary(start: string | null, end: string | null): string {
  return start && end ? `${start.replace(/^0/, '')}–${end.replace(/^0/, '')}` : 'なし';
}

/** HH:MM（00:00〜23:59）にする。「7:00」「700」「7」も受ける。読めなければ null */
export function parseHm(v: string): string | null {
  const t = v.trim().replace('：', ':');
  const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2] ?? '0');
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}
