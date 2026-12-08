# vision-nudge（今日のひとつのネイティブのモジュール）

ひのめの「今日のひとつ」を出す、Android だけのローカルの Expo モジュール。ことばの `apps/words/modules/kotoba-tts` と同じ形。
設計は [docs/vision-design.md](../../../../docs/vision-design.md) の「ネイティブのモジュール」の節。

| ファイル | 中身 |
|---|---|
| `android/.../policy/NudgePolicy.kt` | 出す条件の判定（1日の最初の1回・20分見たら1回・出さない時間）。Android に依存しない |
| `android/.../policy/TodayPicker.kt` | 日替わりの場面と一歩の選び方。`DayClock.kt` は日本時間の午前4時で区切る日 |
| `android/.../NudgeAccessibilityService.kt` | 前に出たアプリのパッケージ名（と窓が Activity か）だけを受け取り、判定して `TodayOneActivity` を起こす |
| `android/.../TodayOneActivity.kt` | 透過の ReactActivity。RN の部品 `TodayOne` を出す |
| `android/.../NudgeStore.kt` | SharedPreferences（RN から渡された設定と候補、最後に出した日と場面。同期しない） |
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

## テスト

判定の JUnit（`android/src/test`）は `testdata/vision/nudge_policy.json`・`today_pick.json`、写真の URL の決まりは `photo_urls.json`（サーバー・アプリと同じ）を読む。`ImageFetcher` は MockWebServer で確かめる。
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
判定ごとに `判定 reason=… registered=… candidates=…` が出る（登録したアプリのときだけ `app=` を付ける）。
アプリの設定の「今日のひとつの状態」でも、ネイティブが持っている設定・候補の数・今日出したアプリ・最後の判定を見られ、今日の記録を消せる。
