# アイコン「ひのめ」

なりたい自分のアプリのアイコン（朱の落款に、日の出を彫ったもの）を描くスクリプト。
紙の地・朱の押し・かすれまで、手続きで描く（フォントや外の素材は使わない）。

| ファイル | 中身 |
|---|---|
| `seal.py` | 描くスクリプト。地（紙）と落款を 108dp のキャンバス（アダプティブアイコンの大きさ）に描く |
| `variants.json` | 形の候補。採用したのは `final`。ほかは検討したときの候補 |
| `check.py` | 確かめ用。マスター・前景＋背景・モノクロ・48px・32px を並べた `final-check.png` を作る |
| `requirements.txt` | 依存（`seal.py` の先頭の uv のスクリプトのヘッダーと同じ） |

## 描き直す

Python 3.9〜3.12（scipy 1.13.1 と numpy 2.0.2 が 3.13 に対応しないため）。Pillow 13 で `Image.fromarray` の mode が無くなるので、版は固定している。

```sh
cd apps/vision/design/icon
uv run seal.py variants.json 4608 final --assets
# または
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python seal.py variants.json 4608 final --assets
.venv/bin/python check.py .    # 並べて見る（final-check.png）
```

引数は `variants.json`・キャンバスの一辺の px（4608 で描いた）・描く候補の名前（カンマ区切り。省くと全部）・`--assets`（アプリ用の前景・背景・モノクロも出す）。
出力は `out/`（git に入れない）。

## アプリの画像との対応

| `out/` | `apps/vision/assets/images/` | app.json |
|---|---|---|
| `final-1024.png` | `icon.png` | `icon` |
| `final-fg-1024.png` | `android-icon-foreground.png` | `android.adaptiveIcon.foregroundImage` |
| `final-bg-1024.png` | `android-icon-background.png` | `android.adaptiveIcon.backgroundImage` |
| `final-mono-1024.png` | `android-icon-monochrome.png` | `android.adaptiveIcon.monochromeImage` |
| `final-fg-1024.png` | `splash-icon.png` | `expo-splash-screen` の `image`（地は #F7F6F2） |
| `final-48.png` | `favicon.png` | `web.favicon` |
| `final-play-512.png` | （入れない） | Google Play のストアのアイコン（512px）に使う |

前景・背景・モノクロは 108dp 全体、マスター（`final-*.png`）はその中央の 72dp を切り出したもの。
紙の地の基の色は #F3EDE2（`adaptiveIcon.backgroundColor` にも使う）。

入っている画像は持ち主が選んだときに描いたもの。描き直すと、かすれの細かい点がわずかに違う（見た目は同じ）。
アイコンはネイティブの資源なので、変えたら APK を作り直す（EAS Update では届かない）。
