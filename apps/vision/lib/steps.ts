/**
 * 小さな一歩の開く先（docs/vision-design.md の small_step）。確かめ方はサーバー（services/vision の sync_entities.py）と同じにする
 * （断られた変更は送れずに残るため）。開くのは、URL なら Linking（アプリに絞るときはネイティブのモジュール）、アプリならネイティブのモジュール。
 */
import { Linking } from 'react-native';
import { VisionNudge, VisionNudgeApi } from './nudgeBridge';

export type TargetKind = 'none' | 'url' | 'app';

export type StepTarget = {
  targetKind: TargetKind;
  targetUrl: string;
  targetPackage: string;
  targetLabel: string;
};

export const LIMITS = {
  text: 300, reaction: 300, why: 1000, shortName: 40,
  stepText: 100, targetUrl: 2000, targetPackage: 200, targetLabel: 60,
  selfImage: 200, practiceText: 100,
  /** すぐできる一歩（することに付けない一歩）の数。することの最初の一歩は、することごとに1つ */
  stepsPerAspiration: 3, practicesPerAspiration: 5, aspirations: 100,
} as const;

export const DEFAULT_MINUTES = 5;

/** 開く先の URL に使えないスキーム（サーバーと同じ。端末の中のものやスクリプトになるもの。http も断る） */
const BLOCKED_SCHEMES = new Set(['http', 'javascript', 'data', 'file', 'content', 'intent', 'vbscript', 'blob', 'about']);

/** https か、アプリのリンク（kindle: など）なら true */
export function urlAllowed(url: string): boolean {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\S+$/.exec(url);
  return !!m && !BLOCKED_SCHEMES.has(m[1].toLowerCase());
}

/** よく使うアプリの表示名（開く先のアプリ名の表示と、出すアプリの候補） */
export const KNOWN_APPS: Record<string, string> = {
  'com.android.chrome': 'Chrome',
  'com.google.android.keep': 'Keep',
  'com.amazon.kindle': 'Kindle',
  'com.google.android.deskclock': '時計',
  'com.google.android.youtube': 'YouTube',
  'com.twitter.android': 'X',
  'com.instagram.android': 'Instagram',
  'com.zhiliaoapp.musically': 'TikTok',
};

export const appLabel = (pkg: string) => KNOWN_APPS[pkg] ?? pkg;

/** 入力（表示名と URL）から開く先を決める。URL があれば url、なければ none（アプリはパッケージを選んだときだけ） */
export function targetFrom(label: string, url: string, pkg = ''): StepTarget {
  // 入力の途中の空白は残す（前後の空白は残すときに normalizeDraft で落とす）。種類は空白を除いて決める
  if (url.trim()) return { targetKind: 'url', targetUrl: url, targetPackage: pkg.trim(), targetLabel: label };
  if (pkg.trim()) return { targetKind: 'app', targetUrl: '', targetPackage: pkg.trim(), targetLabel: label };
  return { targetKind: 'none', targetUrl: '', targetPackage: '', targetLabel: label };
}

/** 開く先の誤り（画面に出す文）。なければ null */
export function targetError(t: StepTarget): string | null {
  if (t.targetKind === 'url') {
    if (!t.targetUrl) return 'URL を入れてください';
    if (t.targetUrl.length > LIMITS.targetUrl) return 'URL が長すぎます';
    if (!urlAllowed(t.targetUrl)) return 'URL は https:// で始まるもの（かアプリのリンク）にしてください';
  }
  if (t.targetKind === 'app' && !t.targetPackage) return 'アプリを選んでください';
  if (t.targetLabel.length > LIMITS.targetLabel) return `開く先の名前は ${LIMITS.targetLabel} 文字までです`;
  return null;
}

/** 一歩の右に出す開く先の名前（「Zenn のトレンド ・ Chrome」）。開く先がなければ null */
export function targetText(t: Pick<StepTarget, 'targetKind' | 'targetPackage' | 'targetLabel' | 'targetUrl'>): string | null {
  if (t.targetKind === 'none') return null;
  const app = t.targetPackage ? appLabel(t.targetPackage) : null;
  const label = t.targetLabel || (t.targetKind === 'url' ? hostOf(t.targetUrl) : '');
  return [label, app].filter((x, i, a) => x && a.indexOf(x) === i).join(' ・ ') || null;
}

function hostOf(url: string): string {
  const m = /^https:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1] : 'リンク';
}

type OpenDeps = { openURL: (url: string) => Promise<unknown>; nudge: VisionNudgeApi | null };
const defaultDeps: OpenDeps = { openURL: (u) => Linking.openURL(u), nudge: VisionNudge };

/**
 * 開く先を開く。開けたら true。
 * url：target_package があり、ネイティブのモジュールがあればそのアプリに絞る。なければ Linking で開く（アプリは Android が選ぶ）。
 * app：ネイティブのモジュールの openApp（getLaunchIntentForPackage）。モジュールがなければ開けない（false）
 */
export async function openTarget(t: StepTarget, deps: OpenDeps = defaultDeps): Promise<boolean> {
  try {
    if (t.targetKind === 'url') {
      if (!urlAllowed(t.targetUrl)) return false;
      if (t.targetPackage && deps.nudge?.openUrl) {
        if (await deps.nudge.openUrl(t.targetUrl, t.targetPackage)) return true;
      }
      await deps.openURL(t.targetUrl);
      return true;
    }
    if (t.targetKind === 'app' && t.targetPackage && deps.nudge?.openApp) return await deps.nudge.openApp(t.targetPackage);
  } catch {
    // 開けなかった
  }
  return false;
}

export const OPEN_TARGET_FAILED = '開く先を開けませんでした。';
