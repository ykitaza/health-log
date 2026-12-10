# ひのめ（apps/vision）

旧称: なりたい自分。

だらだら過ごしてしまう時間を、なりたい自分に近づく時間に変えるためのアプリ（作業名 vision）。設計は [docs/vision-design.md](../../docs/vision-design.md)、
画面は Figma のファイル「気」のページ「v5」。KARADA（apps/karada）・ことば（apps/words）とは別の Expo のアプリで、ログイン（Cognito の torelog-app、パスキー）だけを共通にする。

## いまあるもの（#395・#396）

| 置き場所 | 中身 |
|---|---|
| `app/index.tsx` | 一覧（D）。場面のプリント（押すと詳細）、バランスの1行、「出さない中 N」（押すと開く）。場面が0件なら、はじめて（D0）の形。はじめて最初の場面を残したあと、出すアプリを選ぶ（O1）→ 許可のお願い（O2）のシート |
| `app/aspiration/[id].tsx` | 場面の詳細（D1・D1z）。`vision://aspiration/<id>` もここ。小さな一歩（開く先を開く・「やった」は最後の日付だけ）、なぜ、叶った瞬間、言葉の移り変わり。「Claude と見直す」（D4 ができるまでは頼みの文で Claude を開く）・「書き直す」・「出さない」 |
| `app/write.tsx` | 自分で書く（D2・D2f・D2ex）と書き直す（D2b。`?id=`）。写真（ギャラリーから選び、長い辺 1600px に縮めて端末だけに置く）、どんな場面（手がかりはプレースホルダーと欄の下の灰色の1行）、小さな一歩（3つまで・開く先）、もっと書く（なぜ・分野・短い名前）、この場面を消す |
| `app/settings.tsx` | 設定（E）。開いたときに出すもの（出すアプリ・出し方・出さない時間・許可）、アカウントと同期、コネクタ |
| `app/nudge-apps.tsx` | 出すアプリ（F）。アプリごとの出し方とトグル、「＋ アプリを追加」 |
| `app/dev/today-one.tsx` | 開発用：今日のひとつ（v8 の I1 と閉じた瞬間 C1）を web で見る（`?step=none` で開く先のない一歩、`?hold=ミリ秒` で閉じた瞬間を見せる時間）。時間の段は、ネイティブのモジュール（E2E では偽のモジュール `window.__visionNudgeFake`）があるときだけ |
| `app/week.tsx` | 週のふりかえり（v8 W1。#36）。使った時間の棒と平均の点線・週の輪・先週との差・アプリごと。記録はネイティブ（端末の中だけ） |
| `app/life-weeks.tsx` | 人生の残りの週（v7 E4。#36）。生まれた年月・何歳まで（80・85・90）。端末の中だけ |
| `features/todayOne/` | 今日のひとつの部品 `TodayOne`（時間の段 `TimeBlock`・閉じた瞬間 `CloseMoment`）と入口 `TodayOneRoot`（受け渡しの形は `lib/todayOne.ts`。透過の Activity と AppRegistry の登録は #398）。時間と閉じるの言い方は `lib/timeClose.ts` |
| `lib/nudgeBridge.ts` | ネイティブのモジュール（#398 の `VisionNudge`。仮の名前と関数）を呼ぶ口。ないとき（web・jest・#398 の前の APK）は null |
| `components/` | Print・Seal・Button（primary・secondary・text・accent）・Chip・SheetHeader・BottomSheet・TopBar・Row・Field・StepRow、時間と閉じるの DayRing（日の輪）・WeekRings（週の輪の列と凡例）・DayBand（1日の帯） |
| `theme/` | 色・余白・文字（Noto Sans JP・Klee One・Shippori Mincho B1） |
| `db/` | 端末の SQLite。同期の9つの種類（`db/syncSpec.ts`）と outbox のトリガー、場面（`repositories/aspirations.ts`）と出すアプリ（`repositories/nudge.ts`）の読み書き |
| `lib/auth`・`lib/sync`・`hooks/` | ことばから写したログインと同期 |
| `modules/` | ネイティブのモジュール（`vision-nudge`）の置き場所。#398。届いた写真を読む・共有で画像を受け取るのもここ |
| `features/photoProposal/`・`features/share/` | 届いた写真（MCP の `suggest_photo`。詳細のシートで今の写真と比べて選ぶ）と、共有で受け取った画像（「どの場面の写真にする？」） |

あとで足すもの：叶った（D3・D3b・D1r。#397）、今日のひとつのネイティブ（#398）、Claude との往復（D4・D4c・D5。#399）。

- 小さな一歩の開く先：URL（https かアプリのリンク）は `Linking` で開く。アプリ（パッケージ名）を開く・URL をアプリに絞るのはネイティブのモジュール（#398）の `openApp`・`openUrl` で、ないあいだは開けない（案内を出す）
- 写真・画像のライブラリ（`expo-image-picker`・`expo-image-manipulator`・`expo-file-system`・`expo-asset`）はネイティブのコードを含むので、入れたあとは APK を作り直す（fingerprint が変わり、前の APK には EAS Update が届かない）。カメラ・マイク・ストレージの権限は使わない（`app.json` の plugins と blockedPermissions）

## 動かし方

```sh
cd apps/vision
npm ci
npx tsc --noEmit && npx expo lint . --max-warnings 0 && npx jest
# E2E 用の書き出し。同期の API はまだないので、偽の API を指す（e2e/helpers.ts が偽のサーバーにつなぐ）
EXPO_PUBLIC_VISION_API_URL=https://fake.execute-api.ap-northeast-1.amazonaws.com npx expo export --platform web --clear
npx playwright test
```

CI（.github/workflows/test.yml の vision-app と vision-app-e2e）も、同じ順で行う。Node は 24（`.node-version`）。

## 今日のひとつ（ネイティブのモジュール）

今日のひとつは `modules/vision-nudge`（Android だけ。ユーザー補助で前に出たアプリを知り、透過の Activity で `TodayOne` を出す）。
中身・テスト・実機での確かめ方（開発用の APK は「20分」が1分。`adb` でユーザー補助と他のアプリの上に表示を入れる）は [modules/vision-nudge/README.md](modules/vision-nudge/README.md)。
モジュールを変えたら APK を作り直す（EAS Update では届かない）。

## 同期の先とコネクタ

- 同期の API（`VisionAppApiUrl`）は、`app.json` の `extra.vision.apiUrl` に入れる。空のあいだは同期せず、端末だけで使える
- コネクタの URL は、KARADA・ことば・ひのめをまとめた MCP の URL（`HubMcpServerUrl`）で、`lib/auth/config.ts` に書いてある（app.json の `extra.vision.mcpUrl` は、消したひのめだけの MCP の URL で、読まない。app.json を変えると fingerprint が変わるので残している）
- Cognito の torelog-app の戻り先に `vision://callback`・`vision-dev://callback`（ログアウトは `vision://signout`・`vision-dev://signout`）を足してある（`cdk/lib/infra-stack.ts`）。効くのは `CognitoStudy` をデプロイしたあと

## ローカルでビルドする

この Mac で APK を作る（EAS のビルドの回数を使わない）。EAS の keystore で署名するので、実機に上書きでインストールできる。

用意するもの（1回だけ）：

- JDK 17：`brew install openjdk@17`（cask の zulu@17 は sudo が要る）。Android の command line tools：`brew install --cask android-commandlinetools`
- `~/.zshrc` に `JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home`、`ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`、`PATH`（`$JAVA_HOME/bin`・`$ANDROID_HOME/cmdline-tools/latest/bin`・`$ANDROID_HOME/platform-tools`）を足す
- SDK（React Native 0.88 が求める版だけ。エミュレーターは入れない）：
  `sdkmanager "platforms;android-36" "platforms;android-37.0" "build-tools;37.0.0" "ndk;27.1.12297006" "cmake;3.30.5"`（約 3.5GB）
- keystore：`npx eas-cli credentials -p android` → preview → 「credentials.json: Upload/Download」→「Download credentials from EAS」。できた `credentials.json` と `credentials/` は、リポジトリの外の `~/.android-keys/vision/` に移す（秘密なので置かない・コミットしない）

ビルド（`android/` は .gitignore 済みで、prebuild のたびに作り直される）：

```sh
cd apps/vision
npx expo prebuild --platform android --no-install   # package.json の "android" スクリプトが書き換わるので、git checkout package.json で戻す
cd android
./gradlew -I ../scripts/eas-signing.init.gradle assembleRelease -PreactNativeArchitectures=arm64-v8a -PversionCode=<N>
```

- `-PversionCode=<N>`：実機に入っている versionCode（`adb shell dumpsys package com.ykitaza.vision | grep versionCode`）と同じ N にする。prebuild の android/ は 1 のままで、EAS で入れた APK（versionCode は EAS の remote で数える）より小さいと `adb install -r` が `INSTALL_FAILED_VERSION_DOWNGRADE` で止まる。大きくしすぎると、次の EAS の APK が入らなくなる

- できる APK：`apps/vision/android/app/build/outputs/apk/release/app-release.apk`（約 58MB。arm64-v8a だけ。`adb install -r` で入れる）
- 時間：最初は約 5 分（C++ を含む）。2回目からは Gradle のキャッシュで、JS だけ変えたときは 1〜2 分（変えていなければ十数秒）
- 署名：`scripts/eas-signing.init.gradle` が `~/.android-keys/vision/credentials.json` の EAS の keystore で署名する（SHA-256 は `78:00:AA:43:…:D3:C5:5C`。`apksigner verify --print-certs` で確かめられる）
- キャッシュ：`~/.gradle` が約 3GB まで増える。ネイティブのモジュールや依存を変えたら、前の APK には EAS Update が届かないので、この手順か EAS で作り直す

## EAS（ビルドと配信）

EAS のプロジェクトは、まだ作っていない（持ち主の Expo のアカウントで作る）。作るまでは、`eas-build`（app に vision を選んだとき）と `eas-update` の `update-vision` は、理由を出して飛ばす。

```sh
cd apps/vision
npx eas-cli login          # ponchulove のアカウント
npx eas-cli init           # 新しいプロジェクト @ponchulove/vision を作り、app.json に extra.eas.projectId を書く
npx eas-cli update:configure   # app.json に updates.url を書く
```

- 書き込まれた `extra.eas.projectId` と `updates.url` を PR で main に入れる（秘密ではない）
- APK は Actions の `eas-build` で app に vision を選ぶか、`npx eas-cli build --profile preview --platform android`。preview は内部配布の APK、チャンネルは preview
- JS の変更は、main への push（test が通ったあと）で `eas-update` の `update-vision` が preview チャンネルに配信する
- EXPO_TOKEN（GitHub の environment `expo`）は KARADA・ことばと同じもの。トークンでこのプロジェクトも配信できる必要がある
- アイコン（`assets/images`）は「ひのめ」（朱の落款に日の出を彫ったもの）。描き直し方と画像の対応は `design/icon/README.md`

## 写真のクレジット

はじめて（D0）の例のプリントの写真（`assets/examples/`。仮の素材）。どれも Unsplash License（https://unsplash.com/license）。

| ファイル | 撮った人 | 元のページ |
|---|---|---|
| `morning_walk.jpg` | Annie Spratt | https://unsplash.com/photos/a-person-walking-down-a-path-next-to-a-river-NiTlld3xoqc |
| `reading_book.jpg` | Inka Kapturewska | https://unsplash.com/photos/a-cup-of-coffee-and-a-book-on-a-window-sill-YcbkFEPdOJ0 |
| `desk_notes.jpg` | Kelly Sikkema | https://unsplash.com/photos/lFtttcsx5Vk |

フォント（Noto Sans JP・Klee One・Shippori Mincho B1）は SIL Open Font License 1.1。
