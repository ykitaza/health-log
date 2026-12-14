/**
 * ネイティブのモジュール（modules/vision-nudge。Android だけ）を呼ぶ口。中身は docs/vision-design.md の「RN との受け渡し」。
 * モジュールがない（web・jest・E2E、モジュールの前の APK）ときは VisionNudge が null で、呼ぶ側はそれぞれの代わりを使う。
 * 関数は ? にしてある（古い APK に EAS Update で新しい JS が届いたときに、ない関数を呼ばないため）
 */
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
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

/**
 * 1日（午前4時で区切る）の状態（週の輪の列）。
 * not_opened：開かなかった（その日ずっと見守りが動いていて、登録アプリを開かなかった。過ぎた日だけ）・closed：閉じた（closes 回）・
 * opened：開いたが閉じなかった・no_record：記録なし（見守りが止まっていたことがある）・pending：まだ（先の日。今日は開くまで）
 */
export type NudgeDayState = 'not_opened' | 'closed' | 'opened' | 'no_record' | 'pending';

export type NudgeDayUsage = {
  /** YYYY-MM-DD（午前4時で区切る日） */
  day: string;
  /** 0 が月曜、6 が日曜 */
  weekday: number;
  state: NudgeDayState;
  opens: number;
  closes: number;
  /** 使った時間（ミリ秒。入ってから離れるまで。画面が消えたら止める。目安なので画面では「約」を付ける） */
  usedMs: number;
};

/** 週（月曜の午前4時から7日）。closes・usedMs は7日の合計 */
export type NudgeWeekUsage = { start: string; days: NudgeDayUsage[]; closes: number; usedMs: number };

/** 今日のこのアプリの記録（getTodayUsage） */
export type NudgeTodayUsage = {
  day: string;
  /** このアプリで今日使った時間（ミリ秒。見ている途中の分も入れる） */
  usedMs: number;
  /** このアプリを今日開いた回数（今入っている分も入れる。1 なら今日はじめて） */
  opens: number;
  /** このアプリで今日閉じた回数と、登録アプリをまたいだ合計 */
  closes: number;
  closesAllApps: number;
  /** このアプリから最後に離れた時刻（エポックのミリ秒。60日より前は残っていない） */
  lastLeftAt: number | null;
  /**
   * 〜ぶり：起点（from）から、このアプリに入った時刻（見ていなければ今）まで。
   * 起点は 最後に離れた時刻（left）と、今日の出さない時間の終わり（quiet_end。なければ今日の午前4時 day_start）の遅いほう。
   * 30分未満・起点から見守りが止まっていたことがあるときは null
   */
  since: { ms: number; from: number; kind: 'left' | 'quiet_end' | 'day_start' } | null;
  /** 今日の残り：出さない時間の始まり（endsAt）まで。なければ 24:00 まで。出さない時間の中では 0 */
  remaining: { ms: number; endsAt: string };
  /** このアプリのきのうの状態 */
  yesterday: NudgeDayState;
  /** いま見続けている時間（ミリ秒。このアプリを見ていなければ 0。古い APK では undefined） */
  sessionMs?: number;
};

/** 閉じたあとの回数（recordClose・closeToHome）。回数は登録アプリをまたいだ合計 */
export type NudgeCloseResult = {
  /** 数えたか（設定の「試す」から出したときは、どのアプリでもないので数えない） */
  counted: boolean;
  closesToday: number;
  closesThisWeek: number;
  week: NudgeWeekUsage;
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
  /** 通知の設定（開かなかった日の朝の通知・月曜の先週のまとめ）を渡し、次の朝の予約を置き直す */
  setNotificationPrefs?(morningNotOpened: boolean, mondaySummary: boolean): Promise<void>;
  /** 通知の許可があるか（Android 13 以降の POST_NOTIFICATIONS と、端末の通知設定） */
  getNotificationPermission?(): Promise<boolean>;
  /**
   * 今日のひとつの候補を渡す（保存・同期のあと）。ネイティブが日替わりで1つ選ぶ。
   * NudgeCandidateInput[] を JSON の文字列にして渡す（配列のままだと、入れ子の null で Expo の変換が失敗する）
   */
  setCandidates?(candidatesJson: string): Promise<void>;
  /** 今日のひとつ（透過の Activity）を閉じる（暗幕・戻る・「このまま見る」。数えない） */
  closeTodayOne?(): void;
  /**
   * 「閉じる」を1回数える（今日のひとつの「閉じる」・一歩の開く先を開いた）。packageName は今日のひとつを出した登録アプリ（TodayOneProps の app）。
   * 見ていたアプリを離れたことにする。ホームへは行かない（閉じた瞬間を見せてから goHome）
   */
  recordClose?(packageName: string | null): NudgeCloseResult;
  /** ホームへ戻す（ACTION_MAIN＋CATEGORY_HOME）。今日のひとつが前にあれば閉じる。ホームを開けたら true */
  goHome?(): boolean;
  /** 閉じた瞬間（C1）の触覚（Android 11 以降は CONFIRM、それより前は VIRTUAL_KEY。端末の触覚の設定に従う） */
  confirmHaptic?(): boolean;
  /** 「閉じる」：数えてホームへ戻す（recordClose＋goHome）。閉じたあとの回数を返す */
  closeToHome?(packageName: string | null): NudgeCloseResult;
  /** 今日のこのアプリの記録（使った時間・〜ぶり・今日の残り・きのうの状態） */
  getTodayUsage?(packageName: string): NudgeTodayUsage;
  /** 週の日ごとの状態・使った時間・閉じた回数。packageName が null なら登録アプリをまたいだ合計。weekOffset は 0 が今週、-1 が先週 */
  getWeekUsage?(packageName: string | null, weekOffset: number): NudgeWeekUsage;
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

/**
 * E2E 用：web で、テストが先に入れた偽のモジュール（window.__visionNudgeFake。e2e/timeClose.spec.ts）。
 * ネイティブのモジュールがあるとき・web でないとき・入れていないときは使わない
 */
const webFake = (): VisionNudgeApi | null =>
  Platform.OS === 'web' ? ((globalThis as { __visionNudgeFake?: VisionNudgeApi }).__visionNudgeFake ?? null) : null;

export const VisionNudge = requireOptionalNativeModule<VisionNudgeApi>('VisionNudge') ?? webFake();
