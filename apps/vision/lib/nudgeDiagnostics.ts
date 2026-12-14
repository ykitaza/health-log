/**
 * 設定の「今日のひとつの状態」と「今日のひとつを試す」の文（ネイティブの getDiagnostics・showNow の値を、画面の文にする）。
 * 理由の名前はネイティブの NudgeReason・LaunchResult（modules/vision-nudge の policy）
 */
import type { NudgeDiagnostics, NudgeLaunchResult } from './nudgeBridge';
import type { PushRecord } from './nudgePush';

/** 判定の理由（NudgeReason） */
export const REASON_LABEL: Record<string, string> = {
  SHOW_FIRST_OF_DAY: '出す（1日の最初の1回）',
  SHOW_AFTER_WATCH: '出す（20分見たら1回）',
  SHOW_EVERY_TIME: '出す（開くたびに）',
  SHOW_ON_OPEN: '出す（開いたとき）',
  SHOW_EVERY_WATCH: '出す（20分ごと）',
  IGNORED: 'このアプリ・通知など（数えない）',
  LEFT: '登録していないアプリ・ホームに移った',
  OFF: '出さないにしたアプリ',
  CONTINUING: '同じアプリの中で画面が変わっただけ',
  NOT_ACTIVITY: 'アプリの中の部品が変わっただけ（入ったとみなさない）',
  WATCHING: '登録したアプリに入った（20分を数えています）',
  ALREADY_SHOWN_TODAY: '今日はもうこのアプリで出した',
  ALREADY_FIRED: '続けて見ている間に、もう出した',
  QUIET: '出さない時間',
  NO_CANDIDATES: '出す場面がない',
  STALE_TIMER: '古いタイマー',
  SCREEN_OFF: '画面が消えた',
  CLOSED: '閉じた（ホームへ・一歩の開く先）',
};

/** 今日のひとつを起こした結果（LaunchResult） */
export const LAUNCH_LABEL: Record<NudgeLaunchResult, string> = {
  SHOWN: '出せました',
  NO_CANDIDATES: '出す場面がありません',
  NO_PROPS: '場面の中身を作れませんでした',
  START_FAILED: '画面を出せませんでした',
};

export const reasonLabel = (reason: string) => REASON_LABEL[reason] ?? reason;

/** 最後の判定の文（出そうとして出せなかったときは、その理由を足す） */
export function decisionLabel(d: NonNullable<NudgeDiagnostics['lastDecision']>): string {
  const base = `${d.label}：${reasonLabel(d.reason)}`;
  return d.launch && d.launch !== 'SHOWN' ? `${base}（${LAUNCH_LABEL[d.launch] ?? d.launch}）` : base;
}

/** 「今日のひとつの状態」の行の値（いちばん先に直すことを1つ） */
export function diagnosticsSummary(d: NudgeDiagnostics | null): string {
  if (!d) return '';
  if (!d.serviceRunning) return 'つながっていません';
  if (!d.configSaved || d.activeAppCount === 0) return '出すアプリが届いていません';
  if (d.candidateCount === 0) return '場面が届いていません';
  if (!d.lastDecision) return 'まだ判定していません';
  return reasonLabel(d.lastDecision.reason);
}

const pad = (n: number) => String(n).padStart(2, '0');
const timeOf = (ms: number) => {
  const t = new Date(ms);
  return `${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
};

/** 詳細の行（見出しと値） */
export function diagnosticsRows(d: NudgeDiagnostics, push: PushRecord | null): { title: string; value: string }[] {
  return [
    { title: 'サービス', value: d.serviceRunning ? 'つながっています' : d.accessibility ? 'オンですが、止まっています' : 'オフです' },
    { title: '他のアプリの上に表示', value: d.overlay ? '許可されています' : '許可されていません' },
    { title: '設定のアプリ', value: d.configSaved ? `${d.activeAppCount}件（出さないを含めて${d.appCount}件）` : 'まだ届いていません' },
    { title: '候補の場面', value: `${d.candidateCount}件` },
    { title: '今日すでに出したアプリ', value: d.shownToday.length ? d.shownToday.map((a) => a.label).join('、') : 'なし' },
    { title: '最後の判定', value: d.lastDecision ? `${decisionLabel(d.lastDecision)}（${timeOf(d.lastDecision.at)}）` : 'まだありません' },
    { title: '最後に写した結果', value: !push ? 'まだ写していません' : push.error ? `失敗：${push.error}` : `写せました（${timeOf(Date.parse(push.at))}）` },
  ];
}

/** 「今日のひとつを試す」で出せなかったときの文。出せたら null */
export function tryMessage(result: { shown: boolean; reason: NudgeLaunchResult } | null): string | null {
  if (!result) return '試せませんでした（このアプリの版では、まだ使えません）';
  if (result.shown) return null;
  switch (result.reason) {
    case 'NO_CANDIDATES': return '出す場面がありません。出さないにしていない場面があるか、アプリを開き直して確かめてください。';
    case 'NO_PROPS': return '場面の中身を作れませんでした。アプリを開き直してから、もう一度試してください。';
    case 'START_FAILED': return '画面を出せませんでした。「他のアプリの上に表示」の許可を確かめてください。';
    default: return `出せませんでした（${result.reason}）`;
  }
}
