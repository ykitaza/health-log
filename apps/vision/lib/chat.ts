import { Linking } from 'react-native';

/**
 * AI と考える・見直す：設定で選んだ AI（Claude・ChatGPT）のアプリを、決まった頼みの文を入れて開く
 * （ことば・KARADA の lib/chat.ts と同じ作り。docs/vision-design.md の「AI と考える・見直すの往復」）。
 * 開くのは https の URL だけ（Android の App Links で、アプリが入っていればアプリ、なければブラウザ）。
 * URL に入れるのは、アプリが決めた文と場面の ID だけ（場面の言葉・なぜ・一言は入れない）。中身は AI が MCP で読む。
 * 頼みの文は AI の名前を出さない（どちらの AI にも同じ文を渡す）。
 * 渡すものを選ぶシートは components/claude/（考える D4c・見直す D4）
 */

/** 使う AI（設定の「使う AI」。端末だけに覚える。既定は Claude） */
export type ChatApp = 'claude' | 'chatgpt';
export const CHAT_APPS: ChatApp[] = ['claude', 'chatgpt'];
export const DEFAULT_CHAT_APP: ChatApp = 'claude';
export const CHAT_APP_NAMES: Record<ChatApp, string> = { claude: 'Claude', chatgpt: 'ChatGPT' };
export const isChatApp = (v: unknown): v is ChatApp => v === 'claude' || v === 'chatgpt';
const BASE: Record<ChatApp, string> = { claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/' };

/** URL の長さの上限 */
export const MAX_URL_LENGTH = 2000;

/** 頼みの文（考える）。readExisting が false なら今ある場面を読まない（D4c でチェックを外したとき） */
export function thinkPromptText(readExisting = true): string {
  return 'ひのめ（vision の MCP コネクタ）で、新しい場面を一緒に考えてください。'
    + (readExisting ? 'list_aspirations で今ある場面を読み、' : '今ある場面は読まずに、')
    + '1回に1つずつ聞いて、下書きを見せてから add_aspiration で保存してください。';
}

export function thinkUrl(readExisting = true, app: ChatApp = DEFAULT_CHAT_APP): string {
  return withPrompt(app, thinkPromptText(readExisting));
}

/** 見直すときに AI に渡すもの（MCP の get_aspiration の include と同じ名前） */
export type ReviewPart = 'words' | 'why' | 'steps' | 'moments';
export const REVIEW_PARTS: ReviewPart[] = ['words', 'why', 'steps', 'moments'];
export const REVIEW_PART_LABEL: Record<ReviewPart, string> = { words: '場面の言葉', why: 'なぜ', steps: 'すること・一歩', moments: '叶った瞬間' };

/** 場面の ID の形（UUID）。それ以外は URL に入れない */
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 頼みの文（見直す）。入れるのは場面の ID と、渡すものの名前だけ */
export function reviewPromptText(aspirationId: string, parts: ReviewPart[]): string {
  if (!ID_PATTERN.test(aspirationId)) throw new Error('場面の ID が UUID の形ではありません');
  const chosen = REVIEW_PARTS.filter((p) => parts.includes(p));
  if (chosen.length === 0) throw new Error('渡すものを1つ以上選んでください');
  return `ひのめ（vision の MCP コネクタ）で、場面 ${aspirationId} を一緒に見直してください。`
    + `get_aspiration（include: ${chosen.join(', ')}）で ${chosen.map((p) => REVIEW_PART_LABEL[p]).join('・')} だけを読んでください。`
    + '1回に1つずつ聞き、見直した言葉は、いまの言葉と並べて見せてから update_aspiration で届けてください。';
}

export function reviewUrl(aspirationId: string, parts: ReviewPart[], app: ChatApp = DEFAULT_CHAT_APP): string {
  return withPrompt(app, reviewPromptText(aspirationId, parts));
}

function withPrompt(app: ChatApp, text: string): string {
  const url = `${BASE[app]}?q=${encodeURIComponent(text)}`;
  // 決まった文だけなので上限に届かないが、届いたら文を入れずに開く
  return url.length <= MAX_URL_LENGTH ? url : BASE[app];
}

export const openFailedMessage = (app: ChatApp) => `${CHAT_APP_NAMES[app]} を開けませんでした。ブラウザで開けるか確かめてください。`;

/** シート・ボタンの文（{名} と考える など）。Claude のときは前と同じ文になる */
export function chatLabels(app: ChatApp) {
  const name = CHAT_APP_NAMES[app];
  return {
    think: `${name} と考える`,
    review: `${name} と見直す`,
    open: `${name} で開く`,
    openA11y: `${name} で開く（外のアプリ）`,
    pass: `${name} に渡すもの`,
    thinkNote: `${name} アプリが開きます。一緒に場面を考えて、まとまったらここに届きます`,
    reviewNote: `${name} アプリが開きます。話し終えたら、見直した言葉がここに届きます`,
    failed: openFailedMessage(app),
  };
}

type Open = (url: string) => Promise<unknown>;
const openWithLinking: Open = (u) => Linking.openURL(u);

/** 開けたら true。開けなかったら false（呼ぶ側で案内を出す） */
export async function openUrl(url: string, open: Open = openWithLinking): Promise<boolean> {
  try {
    await open(url);
    return true;
  } catch {
    return false;
  }
}

/** 考えるで開く（readExisting は D4c のチェック） */
export function openThink(open: Open = openWithLinking, readExisting = true, app: ChatApp = DEFAULT_CHAT_APP): Promise<boolean> {
  return openUrl(thinkUrl(readExisting, app), open);
}

/** 見直すで開く（D4） */
export function openReview(aspirationId: string, parts: ReviewPart[], open: Open = openWithLinking, app: ChatApp = DEFAULT_CHAT_APP): Promise<boolean> {
  return openUrl(reviewUrl(aspirationId, parts, app), open);
}
