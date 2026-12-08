import Constants from 'expo-constants';
import { AuthConfig } from './session';

/**
 * app.json の extra.kotoba。ログインは KARADA と同じ Cognito のクライアント（torelog-app）を使う（docs/words-design.md の「ログインとトークンの宛先」）。
 * clientId・cognitoDomain は KARADA の app.json と同じ値（秘密ではない）。
 * apiUrl はことばのアプリ用の API（cdk deploy の出力 WordsAppApiUrl。SSM /cognito-study/words/app/api-url）。
 * 空のときは EXPO_PUBLIC_KOTOBA_API_URL（書き出しのときに JS に入る。E2E が偽の API を指すのに使う）を読む。
 * app.json の mcpUrl（ことばだけの MCP の URL）は、その MCP を消したので読まない（app.json を変えると fingerprint が変わるので残している）
 */
type Extra = { clientId?: string; cognitoDomain?: string; apiUrl?: string };
const extra = (Constants.expoConfig?.extra?.kotoba ?? {}) as Extra;

export const authConfig: AuthConfig = {
  clientId: extra.clientId ?? '',
  cognitoDomain: extra.cognitoDomain ?? '',
};
export const apiBaseUrl = extra.apiUrl || process.env.EXPO_PUBLIC_KOTOBA_API_URL || '';
/**
 * チャットのコネクタに登録する MCP サーバーの URL。KARADA・ことば・ひのめの3つのアプリのツールを1つにまとめた MCP
 * （cdk deploy の出力 HubMcpServerUrl。SSM /cognito-study/hub/url の後ろに /mcp。秘密ではない）。
 * コネクタの案内（AI とつなぐ・アカウント）に出す。
 * app.json の extra に置くと runtimeVersion（fingerprint）が変わり、入っている APK に配信が届かなくなるので、ここに書く
 */
export const mcpServerUrl = 'https://4bfydiiaig.execute-api.ap-northeast-1.amazonaws.com/mcp';

/**
 * アプリの scheme（app.json の kotoba。開発用は kotoba-dev。app.config.ts）。
 * torelog:// は KARADA が使うので、ことばは自分の scheme で戻る（Cognito の torelog-app の戻り先に足す。cdk の変更）
 */
const scheme = typeof Constants.expoConfig?.scheme === 'string' ? Constants.expoConfig.scheme : 'kotoba';
export const NATIVE_REDIRECT_URI = `${scheme}://callback`;
/** Cookie を消したあとの戻り先（lib/auth/session.ts の logoutUrl に渡す） */
export const NATIVE_LOGOUT_URI = `${scheme}://signout`;
