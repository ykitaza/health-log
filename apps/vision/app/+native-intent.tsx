/**
 * アプリに届いたリンクを、画面の道に変える前に見る（Android・iOS だけ）。
 * ログインの戻り（vision://callback?code=…）と、Cookie を消したあとの戻り（vision://signout）は
 * expo-web-browser が受け取るので、画面は動かさない（認可コードを画面の道に残さない）。開発用は vision-dev://。
 * 今日のひとつの「この場面を見る」（vision://aspiration/<id>）は、そのまま詳細（app/aspiration/[id].tsx）の道になる
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (/^(vision(?:-dev)?:\/\/|\/)?callback([/?#]|$)/.test(path)) return initial ? '/settings' : null;
  if (/^(vision(?:-dev)?:\/\/|\/)?signout([/?#]|$)/.test(path)) return initial ? '/' : null;
  return path;
}
