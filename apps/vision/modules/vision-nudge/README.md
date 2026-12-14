# vision-nudge（今日のひとつのネイティブのモジュール）

ひのめの「今日のひとつ」を出す、Android だけのローカルの Expo モジュール。ことばの `apps/words/modules/kotoba-tts` と同じ形。
設計は [docs/vision-design.md](../../../../docs/vision-design.md) の「ネイティブのモジュール」の節。

| ファイル | 中身 |
|---|---|
| `android/.../policy/NudgePolicy.kt` | 出す条件の判定（1日の最初の1回・20分見たら1回・開くたびに・開いたときと20分ごと・出さない時間）。Android に依存しない |
| `android/.../policy/UsageLog.kt`・`UsageReport.kt` | 1日×登録アプリの記録（開いた・閉じた・使った時間・最後に離れた時刻）と見守りの生存の記録を変える（`UsageRecorder`）・読む（`UsageReport`：日の状態・週・今日・〜ぶり・今日の残り）。Android に依存しない |
| `android/.../policy/TodayPicker.kt` | 日替わりの場面と一歩の選び方。`DayClock.kt` は日本時間の午前4時で区切る日 |
| `android/.../NudgeAccessibilityService.kt` | 前に出たアプリのパッケージ名（と窓が Activity か）だけを受け取り、判定して `TodayOneActivity` を起こす |
| `android/.../TodayOneActivity.kt` | 透過の ReactActivity。RN の部品 `TodayOne` を出す |
| `android/.../NudgeStore.kt` | SharedPreferences（RN から渡された設定と候補、最後に出した日と場面、1日×登録アプリの記録と生存の記録。同期しない） |
| `android/.../VisionNudgeModule.kt` | JS から呼ぶ口（RN の側は `apps/vision/lib/nudgeBridge.ts` の `VisionNudge`） |
| `android/.../AppIconFiles.kt` | アプリのアイコン（`getAppIcon`）のキャッシュのファイル名（パッケージ名・versionCode・大きさ）と、アダプティブアイコンをマスクなしで描く範囲。Android に依存しない |
| `android/src/main/AndroidManifest.xml`・`res/` | サービス・Activity・`SYSTEM_ALERT_WINDOW`・`<queries>` の宣言（アプリの manifest にまとめられる） |
| `android/.../photo/` | 写真（docs/vision-design.md の「届いた写真と、共有で受け取る画像」）。`PhotoUrl.kt`（URL の決まりと内向きのアドレス）・`ImageFetcher.kt`（届いた写真を端末から読む。OkHttp）・`SharedImage.kt`（共有で受け取った `content://` を写す）・`ImageNormalizer.kt`（長い辺 1600px の JPEG に描き直す。EXIF は写さない） |
| `app.plugin.js` | config plugin（`SYSTEM_ALERT_WINDOW` を消していないかの確認と、開発用の「20分」の分、`MainActivity` に画像の共有（`ACTION_SEND`・`image/*`）の intent-filter を1つ足す） |

## アプリとのつながり

1. `app.json` の `plugins` に `"./modules/vision-nudge/app.plugin.js"`。開発用（`APP_VARIANT=development`）は `app.config.ts` が `{ "watchMinutes": 1 }` を付ける
2. 入口（`apps/vision/index.ts`）で `TodayOne`（`features/todayOne/TodayOneRoot`）を AppRegistry に登録する。initialProps は `lib/todayOne.ts` の `TodayOneProps`
3. `hooks/nudgePush.ts` が、起動のとき・書いたとき・同期で受け取ったときに `setConfig`・`setCandidates` で写す（`lib/nudgePush.ts`）
4. モジュールを変えたら APK を作り直す（fingerprint が変わる。EAS Update では届かない）

## 1日×登録アプリの記録と「閉じる」

端末の中だけに置く（`NudgeStore` のキー `usage`。同期しない・送らない）。日は午前4時で区切り（`DayClock`）、60日より古い日と生存の記録は消す。

- **開いた回数**：見ている登録アプリ（`NudgePolicy` の `watchingPackage`）が変わって、登録アプリに入ったとき。画面の消灯のあとにまた前に出たときも数える
- **使った時間**：入ってから、ホーム・別の登録アプリ・登録していないアプリ・画面の消灯・「閉じる」・一歩の開く先を開く までを、午前4時の区切りで日ごとに分けて足す。見ている途中の分は、読むときに今まで足す。サービスはホーム・登録アプリ・このアプリしか受け取らないので、通知から別のアプリへ移ったときは多めになる（画面では「約」を付ける）
- **閉じた回数**：今日のひとつの「閉じる」（`closeToHome`）と、一歩の開く先を開いたとき（`recordClose`）。暗幕・戻る・「このまま見る」（`closeTodayOne`）は数えない。数えたら、見ていたアプリを離れたことにする（`NudgePolicy.onClosed`。戻ってきたら入り直し）。設定の「試す」から出したとき（どのアプリの上でもない）は数えない
- **最後に離れた時刻**：アプリごと
- **生存の記録**：サービスがつながった（`onServiceConnected`）ときに1つ始め、画面の点灯・消灯・出入りのたびに「最後に動いていた時刻」を進める（保存は1分ごと）。過ぎた日 D は、1つの生存の記録が D の 4:00 から D+1 の 4:00 までを覆うときだけ「開かなかった」、覆わなければ「記録なし」（その日が終わり、次の日の 4:00 より後に何か動くまでは決まらない）。サービスが止まったまま残っていた「見ている途中」は、次につながったときに最後に動いていた時刻で閉じる

日の状態（週の輪の列）：先の日は `pending`。今日は 閉じた → `closed`、開いた → `opened`、まだ開いていない → `pending`。過ぎた日は 閉じた → `closed`、開いた → `opened`、覆った → `not_opened`、それ以外 → `no_record`。週は月曜の 4:00 から。

JS から呼ぶ口（`lib/nudgeBridge.ts` の型、`lib/nudgeUsage.ts` が形をそろえて読む）：

| 関数 | 中身 |
|---|---|
| `closeToHome(packageName)` | 「閉じる」：数えてホームへ（`ACTION_MAIN`＋`CATEGORY_HOME`）。閉じたあとの回数（今日の合計・今週の合計・今週の日ごとの状態）を返す |
| `recordClose(packageName)` | 数えるだけ（一歩の開く先を開いたとき。閉じた瞬間を見せてからホームへ行くときは、このあと `goHome`） |
| `goHome()` | ホームへ戻し、今日のひとつを閉じる |
| `confirmHaptic()` | 閉じた瞬間（C1）の触覚（Android 11 以降は `CONFIRM`、それより前は `VIRTUAL_KEY`。端末の触覚の設定に従う） |
| `getTodayUsage(packageName)` | 今日の使った時間・開いた回数・閉じた回数（このアプリと合計）・最後に離れた時刻・〜ぶり（起点は 最後に離れた時刻 と 今日の出さない時間の終わり〈なければ 4:00〉の遅いほう。30分未満・起点から見守りが止まっていたことがあれば null）・今日の残り（出さない時間の始まりまで。なければ 24:00）・きのうの状態 |
| `getWeekUsage(packageName, weekOffset)` | 週の日ごとの状態・使った時間・閉じた回数（packageName が null なら登録アプリをまたいだ合計。weekOffset -1 で先週） |

今日のひとつの起動の引数（`TodayOneProps`）に、出した登録アプリ `app`（パッケージ名と名前。試すときは null）を足した。

## テスト

判定の JUnit（`android/src/test`）は `testdata/vision/nudge_policy.json`・`today_pick.json`、記録の変え方と読み方は `policy/UsageTest.kt`、写真の URL の決まりは `photo_urls.json`（サーバー・アプリと同じ）を読む。`ImageFetcher` は MockWebServer で確かめる。
CI（`.github/workflows/test.yml` の `vision-nudge (kotlin)`）が、開発用の設定で apps/vision を prebuild し、Gradle で JUnit・コンパイル・manifest のまとめを確かめる。

## 実機で確かめる（開発用の APK）

```sh
PKG=com.ykitaza.vision.dev   # 開発用のパッケージ名（決まったものに合わせる）
adb shell settings put secure enabled_accessibility_services $PKG/expo.modules.visionnudge.NudgeAccessibilityService
adb shell settings put secure accessibility_enabled 1
adb shell appops set $PKG SYSTEM_ALERT_WINDOW allow
adb logcat -s VisionNudge
```

YouTube を開く・ホームに戻る・画面を消す・出さない時間の境目・日の境目（午前4時）を確かめる。
記録は `adb shell run-as $PKG cat shared_prefs/expo.modules.visionnudge.xml` の `usage` で見られる。
判定ごとに `判定 reason=… registered=… candidates=…` が出る（登録したアプリのときだけ `app=` を付ける）。
アプリの設定の「今日のひとつの状態」でも、ネイティブが持っている設定・候補の数・今日出したアプリ・最後の判定を見られ、今日の記録を消せる。
