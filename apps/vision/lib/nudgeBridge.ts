/**
 * ネイティブのモジュール（modules/vision-nudge。Android だけ）を呼ぶ口。中身は docs/vision-design.md の「RN との受け渡し」。
 * モジュールがない（web・jest・E2E、モジュールの前の APK）ときは VisionNudge が null で、呼ぶ側はそれぞれの代わりを使う。
 * 関数は ? にしてある（古い APK に EAS Update で新しい JS が届いたときに、ない関数を呼ばないため）
 */
import { requireOptionalNativeModule } from 'expo';
import type { NudgeMode } from './nudge';
import type { candidateOf } from './todayOne';

/** 今日のひとつを出すための許可の状態（getStatus） */
export type NudgeStatus = {
  /** ユーザー補助（AccessibilityService）がオンか */
  accessibility: boolean;
  /** 他のアプリの上に表示が許されているか */
  overlay: boolean;
  /** 制限付き設定を許可したか（Android の API では読めないので、いまは null） */
  restrictedAllowed: boolean | null;
  /** Android の版（API レベル） */
  sdk: number;
  /** サービスが動いているか（オンでも、電池の節約などで止まっていると false。E の「止まっています」） */
  serviceRunning?: boolean;
  /** 「20分見たら1回」の分（開発用の APK では 1） */
  watchMinutes?: number;
};

export type LaunchableApp = { packageName: string; label: string };

/** 許可のお願い（O2）で開く設定の画面 */
export type SettingsTarget = 'appDetails' | 'accessibility' | 'overlay';

/** setConfig に渡すもの（nudge_app と nudge_setting を写したもの） */
export type NudgeConfigInput = {
  apps: { packageName: string; label: string; mode: NudgeMode }[];
  /** 出さない時間（HH:MM。日をまたいでよい）。どちらかが null なら出さない時間なし */
  quietStart: string | null;
  quietEnd: string | null;
};

/** setCandidates に渡す候補（出さないでない場面。lib/todayOne.ts の candidateOf の結果） */
export type NudgeCandidateInput = NonNullable<ReturnType<typeof candidateOf>>;

/** 今日のひとつを起こした結果（showNow・最後の判定の launch） */
export type NudgeLaunchResult = 'SHOWN' | 'NO_CANDIDATES' | 'NO_PROPS' | 'START_FAILED';

/** 設定の「今日のひとつの状態」（getDiagnostics）。ネイティブが持っているもの */
export type NudgeDiagnostics = {
  /** RN から設定を受け取ったことがあるか */
  configSaved: boolean;
  /** 設定のアプリの数（出さないも含む）と、出すアプリの数 */
  appCount: number;
  activeAppCount: number;
  /** 候補の場面の数 */
  candidateCount: number;
  accessibility: boolean;
  /** サービスがつながっているか */
  serviceRunning: boolean;
  overlay: boolean;
  /** 今日（午前4時で区切る）の YYYY-MM-DD */
  today: string;
  /** 今日すでに出したアプリ（1日の最初の1回） */
  shownToday: { packageName: string; label: string }[];
  /** 登録したアプリの最後の判定。reason は NudgeReason の名前、launch は出そうとしたときの結果 */
  lastDecision: {
    reason: string; launch: NudgeLaunchResult | null; packageName: string; label: string; candidateCount: number; at: number;
  } | null;
};

export type VisionNudgeApi = {
  getStatus?(): Promise<NudgeStatus>;
  openSettings?(target: SettingsTarget): Promise<void>;
  listLaunchableApps?(): Promise<LaunchableApp[]>;
  /**
   * アプリのアイコン（ランチャーのアイコン）を sizePx の正方形の PNG に描いて、キャッシュのファイルの file:// の URI を返す。
   * アダプティブアイコンはマスクをかけない（角の丸みは components/AppIcon.tsx）。入っていないアプリは null
   */
  getAppIcon?(packageName: string, sizePx: number): Promise<string | null>;
  /** パッケージ名のアプリを開く（getLaunchIntentForPackage）。開けたら true */
  openApp?(packageName: string): Promise<boolean>;
  /** URL を開く。packageName があればそのアプリに絞る（Intent.setPackage。開けなければ絞らずに開く）。開けたら true */
  openUrl?(url: string, packageName: string | null): Promise<boolean>;
  /** 出すアプリ・出し方・出さない時間を渡す（保存・同期のあと） */
  setConfig?(config: NudgeConfigInput): Promise<void>;
  /**
   * 今日のひとつの候補を渡す（保存・同期のあと）。ネイティブが日替わりで1つ選ぶ。
   * NudgeCandidateInput[] を JSON の文字列にして渡す（配列のままだと、入れ子の null で Expo の変換が失敗する）
   */
  setCandidates?(candidatesJson: string): Promise<void>;
  /** 今日のひとつ（透過の Activity）を閉じる */
  closeTodayOne?(): void;
  /** 開発用：判定を通さずに、今の候補から今日のひとつを出す（出せたら true）。新しくは showNow */
  showTodayOneNow?(): Promise<boolean>;
  /** 設定の「今日のひとつを試す」：判定を飛ばしてすぐ出す。最後に出した日は残さない */
  showNow?(): Promise<{ shown: boolean; reason: NudgeLaunchResult }>;
  /** 設定の「今日のひとつの状態」 */
  getDiagnostics?(): Promise<NudgeDiagnostics>;
  /** 今日の記録（最後に出した日と最後に出した場面）を消す */
  clearToday?(): Promise<void>;
  /**
   * 届いた写真の画像を、この端末から読む（https だけ・内向きのアドレスは読まない・リダイレクトの先も確かめる・10MB・30秒まで）。
   * 長い辺 1600px の JPEG に描き直したキャッシュのファイル（EXIF は写さない）か、読めなければ error
   */
  downloadImage?(url: string): Promise<NativeImage>;
  /** 共有で受け取った画像（content:// だけ）を、同じ形に描き直して返す。受け取っていなければ null */
  takeSharedImage?(): Promise<NativeImage | null>;
  /** 共有で画像を受け取った（アプリが開いているとき） */
  addListener?(event: 'onSharedImage', listener: () => void): { remove(): void };
};

/** ネイティブが読んで描き直した画像（キャッシュの file://）。読めなければ error だけ */
export type NativeImage = { uri?: string; width?: number; height?: number; error?: string };

export const VisionNudge = requireOptionalNativeModule<VisionNudgeApi>('VisionNudge');
