# modules（ローカルの Expo モジュールの置き場所）

- `vision-nudge`：前面のアプリの検知と今日のひとつ（#398。[vision-nudge/README.md](vision-nudge/README.md)）

形はことばの `apps/words/modules/kotoba-tts` と同じ（`expo-module.config.json` で Android だけ、`index.ts` は `requireOptionalNativeModule` で、web・jest・E2E では null）。
中身の設計は docs/vision-design.md の「ネイティブのモジュール」。
