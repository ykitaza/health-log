# ひのめ（vision）の設計メモ

だらだら過ごしてしまう時間を、なりたい自分に近づく時間に変えるための新しいアプリ「ひのめ」（旧称: なりたい自分。英語の作業名は vision）の設計です。アプリの名前はいつもひらがなで「ひのめ」と書き、ローマ字にしません。
KARADA・ことばと同じリポジトリに置き、ログイン・同期・CI/CD・監視を共有します。MCP のサーバーとコネクタは、ことばと同じく KARADA と分けます。

サーバー（`services/vision`・`VisionStack`・認可API の宛先。#394）はできています。アプリ（`apps/vision`）はまだです。
この文書は、作り始める前に決めたことと、決めていないことをまとめたものです。作ってから実装に合わせて直したところは、そのつど書き直しています。
KARADA の全体の設計は [design.md](design.md)、同期は [sync-design.md](sync-design.md)、MCP は [mcp.md](mcp.md)、デプロイは [cd.md](cd.md)、置き方のお手本は [words-design.md](words-design.md)（ことば）にあります。
画面は Figma のファイル「気」のページ「v6」が正です（v5 からの見直しと理由は [vision-uiux-review.md](vision-uiux-review.md)。v6 にない画面は v5 のまま）。

## 背景

本人は自信がなく、「だらだらして何も積み上がっていない」と感じがちです。人前で話すこと、置いていかれることにも不安があります。
やる気が続くのは、次の2つがあるときです。

- 積み上がった証拠が見える
- 達成したあとの具体的な場面（頼られる、面白がられる）を想像できる

手間（本人いわく「カロリー」）が高いと三日坊主になります。そこで、記録をつける道具ではなく、場面を思い出させる道具にします。

今の範囲は2つだけです。

1. **なりたい自分**：なりたい場面を写真つきで書き溜め、Claude と見直し、叶ったら「叶った瞬間」を残す。各場面に「小さな一歩」（5分でできる行動）を付ける
2. **今日のひとつ**：YouTube など登録したアプリを開いたとき、下から小さく、場面を1つとその小さな一歩を出す。押せばその一歩に移れ、押さなければ何も起きない

### 原則

- **手間は最小**：必須は場面の文だけ。目的を聞く画面は作らない
- **責めない**：数の比較、連続日数、残り日数、期限、進み具合の % は出さない。少ない分野を責めない
- **画面をふさがない**：今日のひとつは画面の下 45% 以下。「このまま見る」で何も起きない
- **具体例に寄せない**：例や Claude の聞き方を、飲み会など1つの場面に寄せない。仕事・家族・友人・ひとりにばらけさせる

## 決めたこと

2026-11-30〜12-01 の会話で決めたことです。

- 範囲は「なりたい自分」と「今日のひとつ」だけ。記録（楽しかった・知ったことの一言）、勉強時間の計測、本棚、人に話すなら、月のふりかえりは後にする（v3 の Figma に案がある）。手間を増やさず、まず続く形を確かめるため
- なりたい自分は、具体的な場面を写真つきで書く。書き方は2つ：
  - **自分で書く**（フォーム。必須は場面の文だけ。場面の欄には書く手がかりを、プレースホルダー（「いつ・どこで・だれと。周りはどんな顔で、何と言われる？」）と、欄の下の押せない灰色の1行（「無理そうでも、大げさでも、そのまま書いて大丈夫。」）で出す。押せるチップにはしない。「もっと書く」の中に なぜ・分野・短い名前）
  - **Claude と考える**（Claude アプリで話し、MCP で保存する。設定の「使う AI」で ChatGPT にもできる。下の「使う AI」）
- 自分で書いたものは、あとで **Claude と見直す**：渡すものを選んで Claude アプリを開く → 見直した言葉が MCP で届く → いまの言葉と比べて選ぶ。言葉の移り変わりを残す（言葉が育つことも「積み上がった証拠」になるため）
- 分野は 仕事・家族・友人・ひとり・その他。一覧の上にバランスを1行だけ出す（比較や不足の言葉は出さない）
- **叶った瞬間**は日付＋一言（＋任意の写真）。叶ったら、場面の写真に朱の落款「叶」を押す。これがアプリの見せ場で、朱を使うのは落款だけ
- **小さな一歩**は各場面に3つまで。文＋開く先（URL やアプリ、任意）＋目安5分。押すと開く先を開く。「やった」は押せるが、回数・連続日数・時間は数えない・出さない（日付の文字だけ）
- **今日のひとつ**は、登録したアプリを開いたときに下から小さく出す。主ボタンは小さな一歩。場面の行（写真と文）を押すと場面へ、閉じるのは「このまま見る」だけ。開く先がない一歩のときは主ボタンを置かない（v6）。出し方はアプリごと（1日の最初の1回／20分見たら1回／開くたびに）で、オンとオフはアプリの行のトグルで切り替える。出さない時間帯もある。中身は場面の日替わりで、叶った0件の場面をやや多めにする
- **はじめて**：場面0件の画面（例のプリント3枚から書ける）→ 最初に残したら「出すアプリを選ぶ」→「許可のお願い」
- **見た目**は「未来のスナップ」。場面は白フチの写真プリント、本人の言葉は Klee One、UI は Noto Sans JP、落款は Shippori Mincho B1。色を持つのは写真と落款だけ。ことばのテーマにそろえる必要はない
- **置き方はことばと同じ**：`apps/vision`（別の Expo アプリ、別の EAS プロジェクト、内部配布の APK）、`services/vision`（コンテキストと MCP のツール。MCP の Lambda とコネクタは KARADA と分ける）、`cdk` に `VisionStack`。共有は Cognito・認可API・同期・CI/CD・監視。作業名 vision、表示名「ひのめ」
- **ネイティブを使う**（本人が了承）。前面のアプリの検知は AccessibilityService（アプリが前に出たらすぐ分かり、常駐のポーリングが要らない）。他のアプリの上に出す許可（`SYSTEM_ALERT_WINDOW`）を取り、透過の Activity で RN の下部シートを出す。出す条件の判定はネイティブ側。ローカルの Expo モジュール（ことばの `apps/words/modules/kotoba-tts` と同じ形）
- Android 13 以降の内部配布のアプリは、ユーザー補助をオンにする前に「制限付き設定を許可」が要る。許可のお願いの画面で案内する
- MCP のツールは `add_aspiration`・`update_aspiration`・`add_realized_moment`・`suggest_photo` と読み取りの `list_aspirations`・`get_aspiration`。Claude が保存し、アプリは同期で受け取る（KARADA の `save_report` と同じ形）
- 写真は端末のギャラリーから選び、**端末だけ**に置きます（下の「写真の保存と同期」の (A)）。S3 での同期は「後で」にします。同期するのは `photo` の大きさと `storage: device`（URL から選んだ写真は、そのクレジットと元のページの URL）だけです
- 写真の入れ方はほかに2つ（下の「届いた写真と、共有で受け取る画像」）：Claude・ChatGPT が自由に使えるライセンスの写真を探して `suggest_photo` で届ける（サーバーには URL とクレジットだけ。画像は端末が読む）、ほかのアプリから「共有」→「ひのめ」で渡す（生成した画像など）。どちらも写真は端末の中だけに置きます
- **短い名前**：サーバーは AI を呼びません（KARADA・ことばと同じ）。空のときは、アプリが場面の文の冒頭を出します。Claude と話したとき（MCP の `update_aspiration` など）に Claude が付けます。D2 の補足文は「空けておくと、Claude と話したときに付きます」です
- Claude が新しく作った場面を、D5 で「今のままにする」にしたときは、消さずに「しまってある場面」に入れます（`hidden` を true にし、版は `kept`）

## 使い方

| 場面 | 操作 | 起きること |
|---|---|---|
| はじめて開く | 場面0件の画面（D0）で「自分で書く」か、例のプリントを押す | 書く画面（D2f。例からなら写真と文が入った D2ex）。残すと「出すアプリを選ぶ」（O1）→「許可のお願い」（O2）。許可は「あとで」でもよい |
| 自分で書く | 一覧（D）の主ボタン「自分で書く」 | 写真・どんな場面・小さな一歩を書いて「残す」。なぜ・分野・短い名前は「もっと書く」の中（任意。短い名前の補足は「空けておくと、Claude と話したときに付きます」）。端末に保存し、同期で MCP にも見える |
| Claude と考える | 一覧の「Claude と考える」→ シート（D4c）で渡すもの（今ある場面）を選ぶ →「Claude で開く」 | 決まった頼みの文が入った Claude アプリが開く。Claude が1つずつ聞いて場面をまとめ、了承を得て `add_aspiration` で「届いた」として保存。アプリに戻ると D5 で届いた場面を見て、「この言葉にする」か「今のままにする」 |
| Claude と見直す | 場面の詳細（D1）の「Claude と見直す」→ シート（D4）で渡すもの（場面の言葉・なぜ・小さな一歩・叶った瞬間）を選ぶ →「Claude で開く」 | Claude が `get_aspiration` で選んだものを読み、話しながら言葉を見直す。了承を得て `update_aspiration` で「届いた」として保存。アプリに戻ると「見直した言葉が届きました」（D5）で、いまの言葉と比べて「この言葉にする」か「今のままにする」 |
| YouTube を開いたとき | 何もしない | 決めた出し方で、下から今日のひとつ（I1）。主ボタン「気になった技術記事を1本読む／5分・Zenn のトレンドを開く」で開く先へ（I2。何も重ねない）。場面の行を押すとアプリの場面の詳細、「このまま見る」か暗幕で閉じる |
| 開く先のない一歩のとき | 同上 | 今日のひとつ（I1b）。主ボタンは置かない。一歩の右に静かな「やった」 |
| 小さな一歩 | 場面の詳細の一歩の行を押す | 開く先（URL・アプリ）を開く。「やった」を押すと「11/29 やった」と日付だけが出る |
| 叶ったとき | 場面の詳細の「＋ 残す」→ シート（D3）で日付・一言・写真（任意）→「残す」 | 写真に大きな落款が押される（D3b、1.5秒）→ 叶った瞬間の先頭に今日の行がある詳細（D1r）。または Claude に「今日、朝会で質問された。あれ叶ったかも」と言うと `add_realized_moment` |
| 出したくない場面 | 場面の詳細の「しまう」 | 今日のひとつに出なくなり、一覧の下の「しまってある場面」にたたまれる（消さない） |

## データ

### 種類

同期の対象の種類（`entity_type`）を7つ足します。ID は UUID（アプリも MCP も v4。`nudge_app` はパッケージ名から、`nudge_setting` は `current` だけ）で、同期の決まり（作成・更新の時刻、論理削除 `deleted_at`、項目ごとの後勝ち）は KARADA・ことばと同じです（[sync-design.md](sync-design.md#対象)）。
scope の対象（`EntitySpec.area`）は `training` です。ログインの情報を KARADA と共通にし、新しい scope を作らないためです（ことばと同じ）。vision の種類は `VisionTable` 用の別の `Registry` に登録するので、KARADA・ことばの API と同期の流れには入りません。

| 種類 | 中身 | 親 | 書く人 |
|---|---|---|---|
| `aspiration` | なりたい場面1つ。いまの言葉・分野・写真・出さないか | なし | アプリと MCP |
| `aspiration_version` | 言葉の版。自分で書いた・書き直した・Claude と考えた・Claude と見直した、のたびに1件。Claude の版は「届いた」から始まる | `aspiration_id`（場面を消すと一緒に消す） | アプリと MCP |
| `practice` | そのためにすること（場面に5つまで。続ける練習・学ぶこと）。文と並び順だけ | `aspiration_id`（同上） | アプリと MCP（MCP は `add_aspiration` のときだけ） |
| `small_step` | 小さな一歩。することの最初の一歩（`practice_id`。することごとに1つ）か、すぐできる一歩（`practice_id` が null。場面に3つまで。版3より前の形）。文・開く先・目安・最後に「やった」日 | `aspiration_id`（同上） | アプリと MCP（MCP は `add_aspiration` のときだけ） |
| `realized_moment` | 叶った瞬間1回。日付・一言・写真 | `aspiration_id`（同上） | アプリと MCP |
| `nudge_app` | 出すアプリ1つと出し方 | なし | アプリだけ |
| `nudge_setting` | 出さない時間（1人に1つ。KARADA の `nutrition_goal` と同じ形） | なし | アプリだけ |
| `photo` | 写真の情報（大きさ・どこにあるか、URL から選んだ写真はクレジットと元のページ）。写真そのものは入れない | なし（場面か叶った瞬間から `photo_id` で指す） | アプリだけ |
| `photo_proposal` | 届いた写真（画像の URL・クレジット・元のページ・一言・選んだか）。画像そのものは入れない | `aspiration_id`（場面を消すと一緒に消す） | MCP が作り、アプリは `status`・`decided_at` だけ |

- どれも `parent_type`（親の項目の中に入れる）は使わず、別に保存します（ことばの `encounter`・`usage` と同じ）。一歩や叶った瞬間を1件足すたびに、場面の項目を書き換えないためです
- 場面を消すときは、書く側（アプリのリポジトリと MCP）が、場面の delete と一緒に版・一歩・叶った瞬間の delete を書きます（KARADA の `delete_injury` と同じ）。読む側は、消えた場面の子を読みません。`owner` は、大量の削除の数え方（`BulkDeletes`）で子を親ごとに1つに数えるためだけに付けます
- 並びのキー（`EntitySpec.index_key`。LSI `by_day` に入れる値）は、v1 ではどの種類も使いません。件数が少なく（場面は1人100件まで）、全部を読んでから並べるためです
- 今日のひとつを出した記録（アプリごとの最後に出した日、20分の数え始め）と、今日の場面の候補は、端末の中だけに置き、同期しません（端末ごとの状態のため。ことばの通知の記録と同じ）
- 消すのは本人が消したときだけです（論理削除。版・すること・一歩・叶った瞬間・届いた写真も一緒に消す）。アプリは場面の詳細の最後の行「消す」から、1回だけ確かめて消します。場面と叶った瞬間の写真の情報（`photo`）も消し、この端末の写真のファイル（場面・叶った瞬間・読んだ届いた写真）も消します（ほかの端末のファイルは、その端末が同期で受け取っても残る。写真は端末だけに置いていて、ファイルの場所は同期しないため）
- 叶った瞬間は1件ずつ直せます（日付・一言・写真。`realized_moment` の update）し、消せます（delete。写真の情報とファイルも）。アプリは今日より先の日を選べません（サーバーは日付の形だけを確かめる）

### なりたい場面（`aspiration`）

| 項目 | 型・範囲 | 中身 | 書く人 |
|---|---|---|---|
| `text` | 文字。1〜300 | 場面の文（いまの言葉）。「職場で新しく知ったことを話したら、『それ詳しく』と頼られている」 | 本人・Claude（Claude は新しく作るときだけ。見直しは版で届ける） |
| `reaction` | 文字。0〜300 | そのとき周りの反応（任意） | 同上 |
| `why` | 文字。0〜1000 | なぜ（任意） | 同上 |
| `category` | `work`・`family`・`friends`・`solo`・`other`・null | 分野（仕事・家族・友人・ひとり・その他）。null は分けていない | 本人・Claude |
| `short_name` | 文字。0〜40 | 短い名前。空なら、アプリは場面の文の冒頭を出す。Claude と話したときに Claude が付ける | 本人・Claude |
| `self_image` | 文字。0〜200・null | そのときの自分。その場面でできること・どんな人か（「読んだ本を自分の言葉で話せる」。任意。版3）。null は空と同じ（版3より前の場面の言葉を直すと、アプリは組で null を送る） | 本人・Claude |
| `photo_id` | 参照・null | 場面の写真（`photo`） | 本人（アプリ） |
| `hidden` | 真偽 | 出さない（今日のひとつに出さず、一覧では「しまってある場面」にたたむ） | 本人（アプリ） |
| `origin` | `user`・`claude` | 最初にだれが書いたか（自分で書いた・Claude と考えた） | 書く側 |
| `created_at`・`updated_at`・`deleted_at` | 時刻 | 同期の決まりどおり | 書く側 |

- 言葉（`text`・`reaction`・`why`・`short_name`・`self_image`）を変えるときは、版を1件足し、同じ値を場面に写します。Claude は場面の言葉を直接書き換えず、版を「届いた」で足すだけです（本人が選ぶため）
- 言葉の5つは組（`syncSpec.ts` の `together`）で送ります。2つの端末で別々に直したとき、版と場面の言葉が混ざらないようにするためです
- 一覧の「叶った N」「Claude と見直した 11/18」は、叶った瞬間と版から読む側が求めます（場面に数を持たない）
- 1人100件まで（書く側が確かめる）

### 言葉の版（`aspiration_version`）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `aspiration_id` | 参照 | どの場面か |
| `kind` | `written`・`rewritten`・`claude_drafted`・`claude_reviewed` | 自分で書いた・書き直した・Claude と考えた・Claude と見直した |
| `text`・`reaction`・`why`・`short_name`・`self_image` | 場面と同じ | その版の言葉（全部を持つ。変わっていない項目も写す） |
| `practices` | JSON・null | そのためにすることの案（Claude の版だけ。5つまで。`[{text, first_step: {text, minutes, target_kind, target_url, target_package, target_label} \| null}]`）。null は「することは変えない」。最初の一歩の案は `small_step` と同じ決まりで確かめる |
| `note` | 文字。0〜300 | Claude の一言（どこをなぜ変えたか。任意） |
| `status` | `proposed`・`adopted`・`kept` | 届いた・この言葉にした・今のままにした。本人が書いた版は `adopted`、Claude の版（考えた・見直した）は `proposed` で作る |
| `decided_at` | 時刻・null | 選んだ時刻 |

- 「言葉の移り変わり」は、`adopted` の版を古い順に並べたものです（「11/02 自分で書いた → 11/18 Claude と見直した」）。`kept` の版も消さずに残します
- 届いた版（`proposed`）が2つ以上あれば、新しいものを D5 で見せます。古いものは自動では `kept` にしません（本人が選ぶまで残す）
- Claude と考えた新しい場面は、場面の項目に届いた言葉を入れて作り、版（`claude_drafted`・`proposed`）が選ばれるまで、一覧で「Claude から届いた」と静かに出します。D5 で「今のままにする」を選んだときは、版を `kept` にし、場面は消さずに `hidden` を true にして「しまってある場面」に入れます
- アプリは自分で書いた版を作り、Claude の版は `status`・`decided_at` だけを変えます。`EntitySpec.app_fields` は create にも効くので使わず、この決まりはアプリのリポジトリで守ります
- Claude と見直した版に `practices` があれば、D5 で いま のすることと並べて見せます。「この言葉にする」を選ぶと、アプリが場面のすることに写します。文の同じすることは残し（最初の一歩の「やった」日も残す）、案にないすることは一歩ごと消し、新しいものは足します。案の最初の一歩がないすることは、今の一歩を残します（本人の一歩を消さない）。すぐできる一歩は変えません
- Claude と考えた版（`claude_drafted`）の `practices` は、D5 で案を見せるためだけのものです（することは `add_aspiration` が場面と一緒に作ってある）
- 1つの場面に50件まで

### そのためにすること（`practice`。版3）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `aspiration_id` | 参照 | どの場面か |
| `text` | 文字。1〜100 | 続けること・学ぶこと（「月に2冊読む」「読んだら3行メモを残す」） |
| `sort_order` | 整数 | 並び順 |

- 続ける道で、終わらせるタスクではありません。済んだ・回数・期限・進み具合（%）は持ちません。「やった」は最初の一歩の最後の日だけです
- 最初の一歩は `small_step` の `practice_id` で指します（することごとに1つ。読む側は並び順の先頭1つ）。することを消すときは、書く側がその一歩も一緒に消します（一歩だけが残って、端末で当てはめ待ちにならないように）
- 1つの場面に5つまで（読む側は並び順の先頭5つ）。考えるときの目安は3つまで

### 小さな一歩（`small_step`）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `aspiration_id` | 参照 | どの場面か |
| `text` | 文字。1〜100 | 一歩の文（「気になった技術記事を1本読む」） |
| `target_kind` | `none`・`url`・`app` | 開く先の種類 |
| `target_url` | 文字。0〜2000 | `url` のとき。https か、アプリのリンク（Kindle の本など）。`http`・`javascript`・`data`・`file`・`content`・`intent`・`vbscript`・`blob`・`about` のスキームは断る（どのリンクで開けるかは下の「決めていないこと」） |
| `target_package` | 文字。0〜200 | `app` のときのパッケージ名（`com.google.android.keep` など）。`url` を開くアプリを決めたいときにも使う |
| `target_label` | 文字。0〜60 | 開く先の表示名（「Zenn のトレンド」「Kindle『〇〇』」） |
| `minutes` | 整数。1〜60 | 目安（既定5） |
| `sort_order` | 整数 | 並び順 |
| `last_done_on` | 日付・null | 最後に「やった」を押した日（日本時間の午前4時で区切る） |
| `practice_id` | 参照・null | そのためにすることの最初の一歩なら、その `practice`。null は すぐできる一歩（版3より前に書いた一歩はこれ。書き換えない） |

- 開く先のない側の `target_url`・`target_package` は、アプリは null で送ります（空と同じに受け付ける。版2までのサーバーはこれを断っていたので、版3のアプリは断られた一歩の変更を送り直す）
- すぐできる一歩は1つの場面に3つまで（書く側が確かめる。2つの端末から同時に足して4つになったら、読む側は並び順の先頭3つを出す）。することの最初の一歩は、することごとに1つ。することが見つからない一歩（消えたすること・ほかの場面のすること）は読みません
- 今日のひとつの一歩は、することの最初の一歩（することの並び順）と、すぐできる一歩を合わせて、開く先のあるものを先に選びます（選び方は変えない）
- 「やった」は最後の日だけを持ち、日の一覧や回数は持ちません。数えられる形にしないためです

### 叶った瞬間（`realized_moment`）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `aspiration_id` | 参照 | どの場面か |
| `happened_on` | 日付 | 叶った日 |
| `note` | 文字。0〜300 | 一言（本人の言葉） |
| `photo_id` | 参照・null | 写真（任意。アプリだけ） |

1つの場面に200件まで。落款は「1件以上あるか」だけで決め、回数ぶん押しません。

### 出すアプリ（`nudge_app`・`nudge_setting`）

| 項目（`nudge_app`） | 型・範囲 | 中身 |
|---|---|---|
| `id` | UUID | パッケージ名から決める（`uuid5(<vision の名前空間>, package_name)`）。同じアプリを2つの端末で足しても1つになる（ことばの `expression_tag` と同じ考え方） |
| `package_name` | 文字。1〜200 | `com.google.android.youtube` など |
| `label` | 文字。1〜60 | 表示名 |
| `mode` | `first_of_day`・`after_20min`・`every_time`・`off` | 1日の最初の1回・20分見たら1回・開くたびに・出さない |
| `sort_order` | 整数 | 並び順 |

| 項目（`nudge_setting`、ID `current`） | 型・範囲 | 中身 |
|---|---|---|
| `quiet_start`・`quiet_end` | `HH:MM`・null | 出さない時間（日をまたいでよい）。null なら出さない時間なし |

ネイティブのモジュールは端末の表を読まないので、アプリが変わるたびに（保存・同期のあと）写して渡します（下の「RN との受け渡し」）。

### 写真（`photo`）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `width`・`height` | 整数 | 縮めたあとの大きさ |
| `storage` | `device`（v1）・`s3`（あとで） | どこにあるか |
| `object_key` | 文字・null | `s3` のときの鍵 |
| `credit` | 文字・null（200 文字まで、1行） | URL から選んだ写真（届いた写真）のクレジット。詳細の写真の下に小さく文字だけで出す（リンクにしない） |
| `source_url` | 文字・null（https） | その元のページ |

端末の中のファイルの場所は同期せず、端末の表だけに持ちます。写真が手元にない端末では、写真なしのプリント（分野の淡い地に短い名前）で出します。

### 届いた写真（`photo_proposal`）

| 項目 | 型・範囲 | 中身 |
|---|---|---|
| `aspiration_id` | 参照 | 場面 |
| `image_url` | 文字（https、2000 文字まで） | 画像そのものの URL。決まりは `services/vision/vision/domain/photo_url.py`（下の「届いた写真と、共有で受け取る画像」） |
| `credit` | 文字（1〜200、1行） | 撮った人と出どころ |
| `source_page_url` | 文字・null（https） | 写真のページ |
| `note` | 文字（300 まで） | Claude の一言 |
| `status` | `proposed`（届いた）・`adopted`（この写真にした）・`kept`（今のままにした） | 本人が選ぶ |
| `decided_at` | 時刻・null | 選んだ時刻 |

- MCP の `suggest_photo` が `proposed` で作ります。アプリからは `update`（`status`・`decided_at` だけ。`app_fields`）と、場面と一緒に消す `delete` だけを受け付けます（URL を書き換えられない）
- 1つの場面に 50 件まで（選んだもの・見送ったものも数える）
- アプリは、読んだ画像の場所（`local_uri`・`local_width`・`local_height`）を端末の表だけに持ちます（同期しない）。本人が「この写真にする」を押したら、その画像で `photo` を作り（`credit`・`source_url` を写す）、場面の `photo_id` を変えます。同じ場面のほかの届いた写真は `kept` にします

### 同期への登録

`services/vision/vision/infrastructure/sync_entities.py`（新規）に、ことばの `services/words/words/infrastructure/sync_entities.py` と同じ形で登録します（`services/sync/sync/registry.py` の `EntitySpec`）。

| 種類 | `required`（create） | 親（`owner`） | `app_ops` | 確かめ方（`check`・書く側） |
|---|---|---|---|---|
| `aspiration` | `text`・`origin` | なし | 全部 | 件数（1人100件）は書く側 |
| `aspiration_version` | `aspiration_id`・`kind`・`text`・`status` | (`aspiration`, `aspiration_id`) | 全部 | `kind` が `written`・`rewritten` なら `status` は `adopted`（同じ変更に両方あるときだけ） |
| `small_step` | `aspiration_id`・`text`・`target_kind` | (`aspiration`, `aspiration_id`) | 全部 | `target_kind` と `target_url`・`target_package` の組（同じ変更に両方あるときだけ。`url` なら URL、`app` ならパッケージ名、`none` ならどちらも空）。URL のスキーム（上）。3つまでは書く側 |
| `realized_moment` | `aspiration_id`・`happened_on` | (`aspiration`, `aspiration_id`) | 全部 | なし |
| `nudge_app` | `package_name`・`label`・`mode` | なし | 全部 | ID がパッケージ名から決めたものか（違えば断る） |
| `nudge_setting` | なし | なし | `create`・`update`・`restore` | ID が `current` か（`valid_id`）。`quiet_start`・`quiet_end` は両方あるか両方 null（同じ変更に両方あるときだけ） |
| `photo` | `width`・`height`・`storage` | なし | 全部 | `object_key` は `storage` が `s3` のときだけ（同じ変更に両方あるときだけ） |

- 項目ごとに後勝ちで当てはめるので、項目の組み合わせは、同じ変更に両方の項目があるときだけ確かめます（ことば・ケガと同じ）。読む側は食い違った状態でも読みます
- 受け付ける変更と断る変更の例は `testdata/vision/changes.json`、名前空間と `nudge_app` の ID は `testdata/vision/catalog.json`、上限と日付の区切りは `testdata/vision/rules.json` にあります（サーバーは `services/vision/tests/test_shared_testdata.py` で確かめる。アプリの jest も同じものを読む）。アプリ用の API の仕様は `docs/api/vision-app-api.yaml`（`services/vision/scripts/gen_openapi.py` で作る）
- MCP からの書き込みは、KARADA と同じく変更の記録を通します（`origin` は `mcp`）。`add_aspiration` は、場面・版・一歩（3つまで）を1回のトランザクション（30件まで）で書きます
- アプリの端末の表と `db/syncSpec.ts` は、ことばの `apps/words/db/syncSpec.ts` を写して vision の種類だけにします。同じ項目と範囲を `testdata/vision/` で、pytest と jest の両方から確かめます（ことばの `testdata/words/` と同じ）

### テーブル

**新しい DynamoDB のテーブル `VisionTable` に置き、同期の部品（`services/sync`）はそのまま使います。** ことばが `WordsTable` を分けた理由（[words-design.md](words-design.md#データの置き場所)）が、そのまま当てはまるためです。

- 権限：vision の Lambda は `VisionTable` だけに届く。IAM は pk までしか絞れないので、`MealsTable`・`WordsTable` に足すと、ほかの記録まで読めてしまう
- 変更の番号（`SYNC#HEAD`）と、アプリの最後の同期の時刻（`SYNC#APP`）が、KARADA・ことばと混ざらない（MCP の `last_app_sync_at` がずれない）
- ポイントインタイムリカバリで、vision だけを戻せる。やめるときはスタックごと片付けられる（テーブルは RETAIN なので、消すのは手で）

キーと LSI は `WordsTable` と同じ形（pk `EATER#<sub>`、sk `SYNC#…`、LSI `by_day`・`day_key`）にします。`services/sync/sync/store.py` が名前を決め打ちしていて、LSI はテーブルを作るときにしか足せないためです。設定も同じ（オンデマンド、削除の保護、ポイントインタイムリカバリ、AWS マネージドキー、RETAIN）です。

## MCP

### つなぎ方

vision の MCP サーバーは、KARADA・ことばと別の URL（`cdk deploy` の出力 `VisionMcpServerUrl`、末尾が `/mcp`）で、別のカスタムコネクタとして登録します。ログインは同じ認可API・同じパスキーで、同意画面で「ひのめ」の読み書きを許します。
（2026-12：ひのめだけの MCP は、KARADA・ことばと1つにまとめた MCP（`services/hub`、ツールの名前の頭は `hinome_`）に移して消しました。今のつなぎ方は [mcp.md](mcp.md#つなぎ方)。この節の URL・Lambda（`VisionMcpFunction`・`VisionMcpApi`）は前の形です）
コネクタを分けるのは、ことばと同じ理由です（チャットごとにオン・オフできる、サーバーの説明を閉じられる、片方の不具合が広がらない。[words-design.md](words-design.md#agentcore-gateway-を使わない理由)）。

認可API には、ことばのときと同じ変更をします（`services/authorization/main.py` の `WORDS_SCOPES` と `resource_servers`、`services/authorization/infrastructure/settings.py` の `words_resource`、`services/authorization/presentation/pages.py` の scope の説明にならう）。

- リソースサーバーを足す：vision の MCP の URL（SSM `/cognito-study/vision/url`。ないときは足さずに起動する）と、scope `vision:read`・`vision:write`（案）
- 同意画面の見出しを「ひのめ」に、scope の説明を足す
- プライバシーのページ（`/privacy`）に「ひのめで集める情報」を足す（下の「プライバシー」）

### ツール

scope は `vision:read`・`vision:write` で、ことばと同じく接続のところで両方を必須にします。サーバーの名前は `vision`、表示名は「ひのめ」、PC で動かすときは `http://localhost:8003/mcp` です。

| ツール | 入力 | 出力 | 確認 | scope |
|---|---|---|---|---|
| `list_aspirations` | `include_hidden`（既定 false） | 場面の一覧（ID・短い名前・場面の文・分野・写真があるか・叶った瞬間があるか・そのときの自分・することの文・すぐできる一歩の文・最後の版の種類と日・届いた版があるか）、分野ごとの件数、`last_app_sync_at` | 読むだけ | `vision:read` |
| `get_aspiration` | `id`、`include`（`words`・`why`・`steps`・`moments`・`history` の一覧。既定は全部） | 選んだものだけ（場面の言葉とそのときの自分、なぜ、することと最初の一歩・すぐできる一歩、叶った瞬間（新しい20件）、言葉の移り変わり） | 読むだけ | `vision:read` |
| `add_aspiration` | `text`（必須）、`reaction`・`why`・`category`・`short_name`・`self_image`、`practices`（5つまで：`text`・`first_step`（`text`・`target_url`・`target_package`・`target_label`・`minutes`））、`steps`（すぐできる一歩。3つまで。ふつうは使わない） | 作った場面（ID）。版を `claude_drafted`・`proposed`（届いた）で1件。することと最初の一歩も作る。アプリの D5 で本人が選ぶ | **了承を得てから**（下書きを見せ、「これで残しますか」） | `vision:write` |
| `update_aspiration` | `id`、`text`・`reaction`・`why`・`short_name`・`self_image`（見直した言葉。省いた項目はいまのまま写す）、`practices`（見直したすること。全部を並べる。省くと変えない）、`note` | 足した版（`claude_reviewed`・`proposed`。することの案は版の `practices`）。場面の言葉とすることは変えない | **了承を得てから**（いま → 見直したもの を並べて見せる） | `vision:write` |
| `add_realized_moment` | `aspiration_id`、`happened_on`（既定は今日）、`note` | 足した叶った瞬間 | なし（本人が言ったとおりに。どの場面か迷うときだけ聞く） | `vision:write` |
| `suggest_photo` | `aspiration_id`、`image_url`（https の画像の URL）、`credit`（撮った人と出どころ）、`source_page_url`、`note` | 足した届いた写真（`photo_proposal`・`proposed`）。場面の写真は変えない。サーバーは URL を取りに行かない | **了承を得てから**（候補の画像とクレジットを見せる） | `vision:write` |
| `logout` | なし | 連携を解除する | KARADA・ことばと同じ（`services/mcp_connector` の部品） | |

- 作ってから決めた細かいところ（#394）：
  - `list_aspirations` は新しい順。叶った瞬間は回数ではなく、あるかどうか（`realized`）だけを返す。`last_version` は最後に「この言葉にした」（`adopted`）版で、届いた版は `has_proposed` で分かる。分野ごとの件数は出さない場面を除き、分けていない場面は `none` に数える
  - `get_aspiration` の `history` は `adopted` の版を古い順、まだ選んでいない届いた版は `proposed` に別に返す。叶った瞬間は新しい20件で、それより多ければ `more_moments` が true
  - `add_aspiration` の一歩の開く先の種類は、URL があれば `url`、パッケージ名だけなら `app`、どちらもなければ `none`。返す `status` は `proposed`
  - `update_aspiration` は、見直した言葉とすることが、いまとまったく同じなら届けない（誤りを返す）。することだけの見直しも届けられる
  - `add_realized_moment` は、未来の日付を断る。その場面で初めての叶った瞬間なら `first_moment` が true（アプリで落款が押される）
  - `get_aspiration`・`update_aspiration` は、作る順番では #399 だったが、サーバーの説明（下）がこの2つを前提にしていて、版を書く部品も `add_aspiration` と同じなので、#394 で入れた。アプリで選べるのは #399 から
- 写真そのものは MCP では扱いません。扱うのは、自由に使えるライセンスのサイトの写真の URL とクレジット（`suggest_photo`）だけです（下の「届いた写真」）。生成した画像や手元の画像は、Android の共有（「共有」→「ひのめ」）でアプリに渡します
- 消す・出さない・一歩を直すツールは作りません（アプリでする）。とくに消すツール（場面・叶った瞬間）は、AI が言い回しの取り違えや思い込みで、本人の積み上げた記録を消してしまうのを防ぐため、わざと置きません。消すのはアプリで本人が押して、1回確かめてからだけです
- 時刻は日本時間、日付は `YYYY-MM-DD` で返します

### サーバーの説明（instructions）

方針は、責めない、数で評価しない、1回に1つずつ聞く、例を1つの場面に寄せない、本人の言葉を残す、の5つです。下書きは次のとおりです（`services/vision/vision/presentation/mcp_tools.py` の `INSTRUCTIONS` に置く）。

```
ひのめ（vision）：本人の「なりたい場面」を、写真つきの具体的な場面として書き溜めるアプリのサーバー。
場面ごとに、そのときの自分（その場面でできること・どんな人か）、そのためにすること（続ける練習や学ぶこと。それぞれに5分でできる最初の一歩）、
叶った瞬間を持つ。アプリは場面を「まだ撮っていない写真」として見せる。

# 聞き方
1回に1つだけ聞く。質問を並べない。答えが短くても、そのまま受け取る。
場面は、いつ・どこで・だれと・どんな言葉をかけられるか、が目に浮かぶように一緒に言葉にする。
例は、仕事・家族・友人・ひとりにばらけさせる。飲み会など1つの場面に寄せない。
「無理そう」「大げさかも」と言われても、否定も決まり文句の励ましもせず、その場面のまま受け取る。

# 考える（add_aspiration）
先に list_aspirations で今ある場面を読む（頼みの文で渡さないとあれば読まない）。
場面がまとまったら、そのときの自分（「読んだ本を自分の言葉で話せる」のように、その場面でできること）と、
そのためにすること（3つまでが目安。「月に2冊読む」「読んだら3行メモを残す」のように続けること。大きさは問わない）を一緒に考え、
することごとに最初の一歩（5分でできること、開く先があれば）を添える。
場面の文・なぜ・そのときの自分・そのためにすることと最初の一歩を下書きとして見せ、了承を得てから add_aspiration で保存する。
することは続ける道で、終わらせるタスクではない。回数・期限・進み具合を付けない。
保存した場面は、アプリで本人が選ぶまで「届いた」のまま。保存したら「アプリに戻ると、この場面にするか選べます」と伝える。
分野と短い名前は、本人が言わなければ案を付けてよい（下書きで見せる）。

# 見直す（update_aspiration）
頼みの文に場面の ID と渡すものがあれば、get_aspiration でそれだけを読む。
本人の言葉を言い換えすぎない。言い回しを整えるより、場面がもっと目に浮かぶようにする。
そのときの自分やそのためにすることを見直すときも、いまのものと見直したものを並べて見せる。
いまの言葉と見直した言葉を並べて見せ、了承を得てから update_aspiration で届ける。
届けたら「アプリに戻ると、いまの言葉と比べて選べます」と伝える。アプリの言葉は、本人が選ぶまで変わらない。

# 写真を探す（suggest_photo）
「別の写真にしたい」「合う写真を探して」と言われたら、場面に合う写真を、自由に使えるライセンスのサイト（Unsplash・Pexels・Openverse・Wikimedia Commons）で探す。
画像そのものの URL（https。images.unsplash.com・images.pexels.com・upload.wikimedia.org など。ページの URL ではなく）を選び、撮った人と出どころのクレジットを必ず付ける。
候補（画像とクレジット）を見せて、了承を得てから suggest_photo で届ける。届けたら「アプリに戻ると、この写真にするか選べます」と伝える。場面の写真は、本人が選ぶまで変わらない。
生成した画像や、手元の画像は MCP では渡せない。画像を長押しして「共有」→「ひのめ」で渡すよう伝える。

# 叶った瞬間（add_realized_moment）
「叶った」「言われた」と聞いたら、どの場面かを list_aspirations で確かめ、確認せずに add_realized_moment で残す。迷うときだけ聞く。
大げさに祝わず、一言で喜ぶ。

# しないこと
件数・回数・連続日数・残り日数・期限・進み具合（%）で評価しない。少ない分野、叶っていない場面、やっていない一歩を責めない。
ほかの人と比べない。期限を決めさせない。

結果の last_app_sync_at は、アプリ（ひのめ）から最後に同期で受け付けた時刻（日本時間）。
アプリで書いた分は同期するまで見えない。見当たらないと言われたら、アプリを開いて同期してもらうよう伝える。
```

### Claude と考える・見直すの往復

KARADA の「AI で記録」・ことばの「AI で拾う」と同じく、https の URL（`https://claude.ai/new?q=<頼みの文>`）で Claude アプリを開きます（ことばの `apps/words/lib/chat.ts` を写す）。
**URL に入れるのは、アプリが決めた文と ID だけ**です。場面の言葉・なぜ・叶った瞬間の一言は入れません（本人が書いた文字を URL に載せない、ことばと同じ決まり。長さも2,000文字までに収まる）。中身は Claude が MCP で読みます。

```mermaid
sequenceDiagram
    participant App as アプリ（D1・D4）
    participant Claude as Claude アプリ
    participant MCP as vision の MCP
    participant DB as VisionTable
    App->>App: 渡すものを選ぶ（場面の言葉・なぜ・一歩・叶った瞬間）
    App->>Claude: claude.ai/new?q=頼みの文（場面の ID と渡すものの名前だけ）
    Claude->>MCP: get_aspiration(id, include)
    MCP->>DB: 今の状態を読む
    Claude->>Claude: 本人と話す（1回に1つずつ）
    Claude->>MCP: update_aspiration(id, 見直した言葉)（了承のあと）
    MCP->>DB: 版を「届いた」（proposed）で書く
    App->>DB: 前面に戻ったときの同期で受け取る
    App->>App: D5「見直した言葉が届きました」：この言葉にする／今のままにする
    App->>DB: 版の status と、選んだときは場面の言葉を同期で送る
```

頼みの文（見直す。`{…}` はアプリが入れる。チェックを外したものは除く）：

```
ひのめ（vision の MCP コネクタ）で、場面 {aspiration_id} を一緒に見直してください。
get_aspiration で {場面の言葉・なぜ・小さな一歩・叶った瞬間} だけを読んでください。
1回に1つずつ聞き、見直した言葉は、いまの言葉と並べて見せてから update_aspiration で届けてください。
```

頼みの文（考える）は「list_aspirations で今ある場面を読み（チェックを外したときは読まない）、1回に1つずつ聞いて新しい場面を一緒に考え、下書きを見せてから add_aspiration で保存してください」です。

- アプリは前面に戻ったときに同期し、届いた版があれば、その場面の詳細の上に D5 を出します（詳細を開いていないときは、一覧のその場面のメタに「見直した言葉が届いています」）
- Claude と考えた場面（`add_aspiration`）も、届いた状態で同期されます。D4c から戻ったときは D5 で届いた言葉だけ（「いま」の欄なし）を見せ、「この言葉にする」で版を `adopted` にします（Figma の D4c → D5）
- チャットの返事に、アプリへ戻るリンクは v1 では付けません（認可API の `/open/` が KARADA の画面しか知らないため。ことばと同じ）

#### 使う AI（Claude・ChatGPT）

設定（E）の「コネクタ」の「使う AI」で、考える・見直すで開く AI を Claude か ChatGPT から選びます（既定は Claude）。

- 端末だけに覚えます（`sync_meta` の `chat.app`。同期しない。ことばの「最後に選んだアプリ」と同じ置き方）。`db/repositories/local.ts`
- 開く URL：Claude は `https://claude.ai/new?q=<頼みの文>`、ChatGPT は `https://chatgpt.com/?q=<頼みの文>`（KARADA・ことばと同じ）。どちらも https で、アプリが入っていれば App Links でアプリが開く
- 頼みの文は AI の名前を出さず、どちらにも同じ文を渡します（「ひのめ（vision の MCP コネクタ）で…」）
- 変わるのは、一覧の「{AI} と考える」、詳細の「{AI} と見直す」、D4・D4c の見出し・「{AI} で開く」・「{AI} に渡すもの」・説明1行・開けなかったときの案内、設定のコネクタの説明です（`lib/chat.ts` の `chatLabels`）。Claude のときは前と同じ文です
- 変えないもの：データの名前（`origin: 'claude'`、版の `claude_drafted`・`claude_reviewed`。同期とサーバーの約束）と、過去の出来事の表示（「Claude と考えた」「Claude から届いた」「Claude から：」、D5 の見出し、D2 の短い名前の補足）。設定を変えると過去の版の書き手まで書き換わって見えるため、今は Claude のままにしています（AI を問わない言葉にするかは「決めていないこと」）
- ChatGPT でも MCP のコネクタの登録が要ります。認可API は CIMD（`chatgpt.com` を許可済み）・PKCE（S256）・RFC 9728 の文書に対応していて、DCR は持ちません。ChatGPT の側の条件（web でだけ登録できる、書き込みのツールが使えるプラン）は、OpenAI のヘルプ「Developer mode and MCP apps in ChatGPT」で確かめます

## アプリ（`apps/vision`）

KARADA・ことばとは別の Expo のアプリで、EAS のプロジェクトも別です（APK・EAS Update のチャンネル・`runtimeVersion` の fingerprint も別）。端末の SQLite に先に保存し、ログインしたら同期します。
ログインと同期のコードは、ことばと同じく今のアプリから写します（ことばの `apps/words/lib/sync/`・`apps/words/lib/auth/`・`apps/words/hooks/auth.tsx`・`apps/words/hooks/sync.tsx`。words-design.md で計画した `packages/` はまだないため）。`app.json`・`app.config.ts`・`eas.json` も、ことばのもの（開発用は `APP_VARIANT=development` で名前・パッケージ名・スキームを変える、preview は内部配布の APK）を写します。

### 画面と Figma のフレーム

| 画面 | Figma（v6。ないものは v5） | 中身 |
|---|---|---|
| はじめて | D0 | 見出し「ひのめ」＋歯車。空のプリントに「最初の場面を書いてみましょう」。主「自分で書く」、副「Claude と考える」。「たとえば」に例のプリント3枚 |
| 一覧 | D | 場面のプリント（叶った場面は右下に落款1つ）とメタ（分野・Claude から届いた。件数は出さない）、最下部に「しまってある場面」（数なし）。下に固定で主「自分で書く」・副「Claude と考える」。並びは最近見直した順 |
| 場面の詳細 | D1・D1z（叶った0件）・D1r（叶った瞬間を残したあと） | プリント、短い名前、場面の文、そのときの自分、そのためにすること（それぞれの最初の一歩。開く先と「やった」）、すぐできる一歩（前からある一歩があるときだけ）、叶った瞬間（行を押すと「直す」「消す」のシート）（「＋ 残す」。0件は「叶ったら、日付と一言をここに残せます」）、なぜ、言葉の移り変わり（たたむ）。最後の行に「Claude と見直す」「書き直す」「しまう」「消す」（固定のボタンは置かない。消すは1回だけ確かめるシート） |
| 自分で書く | D2・D2f（はじめて）・D2ex（例から） | どんな場面？（必須。プレースホルダーは日替わりの具体例、欄の下に消えない1行）、写真（任意。小さな枠）、そのときの自分（任意）、そのためにすること（任意・5つまで。それぞれに「＋ 最初の一歩（任意・5分でできること）」と「＋ 開く先（任意）」）、「もっと書く」。主「残す」。はじめては残すと O1 へ。Figma より先に作った（v6 の見た目の決まりに合わせた） |
| 書き直す | D2b | D2 に今の内容。前からある一歩（することに付けない一歩）は「すぐできる一歩」として出す。「もっと書く」を開いた状態（なぜ・分野・短い名前）。主「保存」（消すは詳細の最後の行だけに置く） |
| 叶った瞬間を残す | D3（シート） | 日付（今日・昨日・ほかの日）、一言、写真（任意）。主「残す」 |
| 押した瞬間 | D3b | 写真に落款 72 を押す。1.5秒で D1r |
| Claude と見直す | D4（シート） | 渡すもののチェック、説明1行、主「Claude で開く」（Claude は設定の「使う AI」の名前。ChatGPT なら「ChatGPT で開く」） |
| Claude と考える | D4c（シート） | 説明1行、渡すもの「今ある場面」（件数なし）、主「Claude で開く」（同上） |
| 届いた言葉 | D5（シート） | いま／見直した言葉（場面の言葉・なぜ。新しい場面は届いた言葉だけ）。主「この言葉にする」、テキスト「今のままにする」（Claude が新しく作った場面では、押すと「しまってある場面」に入る） |
| 出すアプリを選ぶ | O1（シート） | 「1日1回、下から小さく出ます。あとで設定から変えられます」。アプリを選ぶ（トグル）。主「次へ」 |
| 許可のお願い | O2（シート） | 下の「権限の取り方」の順に案内。説明は今の手順だけ、済みは ✓。主は行き先の名前（「アプリ情報を開く」「ユーザー補助の設定を開く」「表示の許可を開く」）、テキスト「あとで（設定からいつでも）」 |
| 設定 | E | 今日のひとつ（出すアプリ・出さない時間・そろっていないときの許可。止まっていれば「もう一度オンにする」）、アカウントと同期、AI と話す（使う AI・コネクタの URL）、詳しく（状態・試す・同期の中身）。出し方は F だけ |
| 出すアプリ | F・F2（出し方のシート） | アプリごとの出し方とトグル（オフは「オフ」）、「＋ アプリを追加」。行を押すと出し方のシート：1日の最初の1回・20分見たら1回・開くたびに（一言の説明つき）（「出さない」は置かず、オフはトグルだけ。オフのアプリで出し方を選ぶとオンになり、トグルでオンに戻すと 1日の最初の1回） |
| 今日のひとつ | I1・I1b（開く先なし） | 透過の Activity の下部シート（下の「ネイティブのモジュール」）。場面の行を押すと場面へ、主は開く先のある一歩、閉じるのは「このまま見る」だけ |
| 開いたあと | I2・5 | アプリの画面ではない（開く先のアプリ・元の動画アプリ）。何も重ねない |

Figma の直し（decisions.md と食い違っていたもの）は、直しました（2026-12-01）：

- O2 は、「制限付き設定 → ユーザー補助 → 他のアプリの上に表示」の案内にしました（使用状況へのアクセスは使いません）
- E は「アカウントと同期」「コネクタ」にしました（前の「保存」は、health-log に置くと決める前の案でした）
- Z は、今の設計に合わせました

### ナビゲーション

expo-router の Stack だけにします（タブは作らない。画面が少なく、一覧が入口のため）。

- 入口は一覧（`app/index.tsx`）。場面が0件なら D0 の形で出す
- 深い画面（詳細・書く・設定）は右から、シート（D3・D4・D4c・D5・O1・O2）は下から、0.25秒
- 今日のひとつは expo-router の画面ではなく、別に登録した部品（`AppRegistry.registerComponent('TodayOne', …)`）を透過の Activity が出します。expo-router の入口（`expo-router/entry`）と並べて登録できるかは要確認です
- アプリのリンク：`vision://aspiration/<id>`（スキームは仮。今日のひとつの場面の行から開く）

### 部品

v5 の仕様の部品を `components/` に作ります：`Print`（写真あり／なし、落款なし／あり、S・M・L）、`Seal`（18・28・72）、`Button`（primary・secondary・text）、`Chip`、`SheetHeader`、`TopBar`、`Row`、`Field`、`StepRow`。
シートは、ことばの `apps/words/components/ChatSheet.tsx` と同じく Reanimated で作ります。押せるものは 48px 以上にし、ことばの `apps/words/components/__tests__/touch.test.tsx` と同じテストを写します。
落款を押す動き（D3b）は、ことばの「使えた」の落款（大きさ 1.25 → 1.0、不透明度 0 → 1）と同じ作りで、-6° 傾けます。動きを減らす設定ではフェードにします。

### フォント

`expo-font` と `@expo-google-fonts` でアプリに入れます（ことばの `apps/words/app/_layout.tsx` と同じ。どれも SIL Open Font License 1.1）。

| 用途 | パッケージ | 読むウェイト |
|---|---|---|
| UI | `@expo-google-fonts/noto-sans-jp` | `400Regular`・`500Medium`・`700Bold` |
| 本人の言葉（場面の文・なぜ・叶った瞬間・一歩の文） | `@expo-google-fonts/klee-one` | `400Regular`・`600SemiBold` |
| 落款の「叶」 | `@expo-google-fonts/shippori-mincho-b1` | `800ExtraBold` |

- ウェイトごとのパス（例 `@expo-google-fonts/klee-one/400Regular`）から読みます。3つのパッケージに、上のウェイトのフォルダがあることは確かめました（2026-12-01、npm）。書き出す名前は入れるときに確かめます
- 落款は1字だけなので、フォントを丸ごと入れる代わりに、「叶」の字形を SVG のパスに書き出して `react-native-svg` で描く案もあります（APK が小さくなる）。フォントの大きさを見て決めます（要確認）
- 複数行の本人の言葉は字間を足さず、かなの途中で1字だけ落ちる行を避けます（ことばと同じ。レビューでも指摘があった）

### 色の値

`theme/index.ts` に置きます。ことばの色には合わせません。

| 名前 | 値 | 使うところ |
|---|---|---|
| `paper` | #F7F6F2 | 地 |
| `surface` | #FFFFFF | 入力欄・シート |
| `ink` | #1E1E1B | 文字、主ボタンの地、選んだチップの地 |
| `sub` | #66655F | 補足の文字（地の上で約 5.4:1） |
| `line` | #E6E3DC | 罫線（区切りの飾りだけ） |
| `border` | #8C887F | 入力欄・副ボタンの枠（地の上で約 3.3:1、白の上で約 3.5:1） |
| `seal` | #C4432D | **落款だけ**（ほかに使わないことを値の横に書く） |
| `scrim` | rgba(20,20,18,0.40) | 暗幕 |
| `catWork`・`catFamily`・`catFriends`・`catSolo`・`catOther` | #E9EDF0・#F2EADF・#ECEFE4・#EDEAF1・#EFEDE7 | 写真なしのプリントの地 |

- 余白は 8 の倍数、左右 20、ボタンは高さ 48・角丸 10、写真は 4:3・白フチ 8
- `border` は、ことばのテスト（`apps/words/lib/__tests__/contrast.test.ts`、枠は 3:1 以上）を満たします。地 #F7F6F2 の上で 3.27:1、白 #FFFFFF の上で 3.53:1 です（WCAG の相対輝度。前の #B9B5AC は約 1.9:1 でした）

### 足すライブラリ

ことばと同じもの（`expo-sqlite`・`expo-secure-store`・`expo-auth-session`・`expo-web-browser`・`react-native-reanimated`・`react-native-svg`・`expo-font`・`expo-updates`）に、写真のための `expo-image-picker`（Android の写真の選択ツール。ストレージの権限は要らない）・`expo-image-manipulator`（縮める）・`expo-file-system` を足します。カメラ・マイク・通知は使いません。届いた写真の読み込みと共有の受け取りは、新しいライブラリを足さず、`vision-nudge` のモジュールに書きました（OkHttp は react-android に入っているものを使う。権限も足さない）。

## ネイティブのモジュール（`apps/vision/modules/vision-nudge`、名前は仮）

ことばの `apps/words/modules/kotoba-tts` と同じ形のローカルの Expo モジュールです（`expo-module.config.json` で Android だけ、`index.ts` は `requireOptionalNativeModule` で、web・jest・E2E では null）。

| ファイル | 中身 |
|---|---|
| `VisionNudgeModule.kt` | JS から呼ぶ口（状態を読む、設定と候補を受け取る、設定の画面を開く、アプリの一覧） |
| `NudgeAccessibilityService.kt` | 前に出たアプリのパッケージ名を受け取り、`NudgePolicy` に聞いて、出すなら `TodayOneActivity` を起こす |
| `NudgePolicy.kt` | 出す条件の判定と日替わりの選び方（Android に依存しない Kotlin。単体テストする） |
| `NudgeStore.kt` | SharedPreferences：出すアプリと出し方、出さない時間、今日の候補、アプリごとの最後に出した日 |
| `TodayOneActivity.kt` | 透過の `ReactActivity`。部品 `TodayOne` を出す |
| `AndroidManifest.xml`・`res/xml/vision_nudge_accessibility.xml` | サービス（`BIND_ACCESSIBILITY_SERVICE`）・Activity・`SYSTEM_ALERT_WINDOW`・`<queries>` の宣言。モジュールの manifest は、kotoba-tts の `<queries>` と同じくアプリの manifest にまとめられる |

### 前面のアプリの検知（AccessibilityService）

```xml
<!-- res/xml/vision_nudge_accessibility.xml（案） -->
<accessibility-service
    android:accessibilityEventTypes="typeWindowStateChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:canRetrieveWindowContent="false"
    android:notificationTimeout="0"
    android:description="@string/vision_nudge_accessibility_description" />
```

- 受け取るのは `typeWindowStateChanged`（画面が切り替わった）だけで、使うのは `event.packageName` と、窓が Activity かを見るための `event.className` だけです。`canRetrieveWindowContent="false"` で、画面の中身（文字・ボタン）は読めない設定にします
- 登録アプリに「入った」とみなすのは、窓が そのアプリの Activity のときだけです（`PackageManager.getActivityInfo` で調べる）。YouTube はホームに戻った約1秒後にも `FrameLayout` の切り替わりを出すので、これを入ったとみなすと、ホームの上に今日のひとつが出て、次に開いたときは「続けて見ている」になって出ません。離れたこと（ホーム・登録していないアプリ）は、窓の種類によらず数えます
- `notificationTimeout` は 0 にします。まとめると最後の1つだけが届くので、入ったときの Activity の切り替わりが、そのあとの部品の切り替わりで消えることがあるためです
- `packageNames` は XML に書かず、サービスがつながったとき（`onServiceConnected`）と設定が変わったときに、`setServiceInfo()` で **登録したアプリ・ホームアプリ・このアプリ** に絞ります。登録するアプリは本人が選ぶので、XML に決め打ちできないためです
- 絞ると、登録したアプリから別のアプリへ直接移ったこと（通知から開いた、など）が分かりません。「20分見たら1回」は、登録アプリに入った時刻から、ホームアプリ・別の登録アプリ・画面の消灯（`ACTION_SCREEN_OFF`）のどれかまでを、見ていた時間とみなします。別のアプリの上で出てしまうことが多ければ、絞らずに全部のアプリのパッケージ名だけを受け取る形に変えます（下の「決めていないこと」）
- `android:description` に「どのアプリを開いたかだけを使います。画面の中身は読みません。記録も送りません」と書きます（端末のユーザー補助の画面に出る）

### 今日のひとつを出す

- 出すと決めたら、サービスが `TodayOneActivity` を `FLAG_ACTIVITY_NEW_TASK` で起こします。Activity は透過のテーマ、`excludeFromRecents`、別の `taskAffinity`（アプリの本体のタスクを YouTube の上に持ってこないため）にし、閉じたら `finish()` します
- 中身は RN の部品 `TodayOne`（I1・I1b）で、下 45% 以下のシートと暗幕を描きます。暗幕・戻る・「このまま見る」は閉じるだけです
- 他のアプリの上に出すため `SYSTEM_ALERT_WINDOW` を取ります（バックグラウンドからの Activity の起動の制限の例外にするため）。システムが結び付けた AccessibilityService もこの例外に入るかもしれないので、許可なしでも出せるかを実機で確かめ、結果を書き足します（要確認）
- アプリのプロセスが止まっているときは RN の起動から待つので、出るまでに時間がかかります。どれくらいかを実機で測ります（要確認）。シートに要るもの（場面の文・短い名前・写真のファイル・一歩の文と開く先）は、DB を読まずに Activity の起動の引数（`initialProps`）で渡します
- `ReactActivity` の子をモジュールの中に置けるか、config plugin でアプリの側に足すかは、作るときに確かめます（要確認）

### 出す条件の判定（`NudgePolicy`）

日付は日本時間の午前4時で区切ります（ことばの `apps/words/lib/date.ts` の `DAY_START_HOUR` と同じ。夜中は前の日）。

| 条件 | 出すか |
|---|---|
| 登録していないアプリ、`off`、このアプリ自身 | 出さない |
| 出さない時間（例 23:00–7:00。日をまたぐ範囲も） | 出さない |
| 候補が0件（場面がない、全部「出さない」） | 出さない |
| `first_of_day`：そのアプリを、その日に初めて前に出した | 出す（アプリごとに1日1回） |
| `after_20min`：そのアプリを続けて20分見た | 出す（続けて見ている間に1回。離れたら数え直す） |
| `every_time`：そのアプリに、ほかのアプリ・ホームから入った（画面の消灯のあとも） | 出す（入るたびに。試すとき用。最後に出した日は見ない・残さない） |
| 今日のひとつを閉じて、同じアプリに戻った | 出さない（閉じたことで前面が変わっても、入り直しとみなさない） |

- 20分の数えは、登録アプリに入ったときに `Handler.postDelayed` を置き、離れたら消すだけです。常駐のポーリングはしません
- アプリの最後に出した日は、今日のひとつを実際に起こせたときだけ残します（場面がない・中身を作れない・起こせなかったときは残さず、次に開いたときにまた出す。#398）
- 判定の理由は logcat（タグ `VisionNudge`）に出します。出すのは理由・登録したアプリか・候補の数だけで、パッケージ名は登録したアプリのときだけです。設定の「今日のひとつの状態」で、ネイティブが持っている設定と候補の数・サービスのつながり・今日出したアプリ・最後の判定を見られ、「今日のひとつを試す」で判定を飛ばして出せます
- 判定の入力（パッケージ名・今の時刻・設定・最後に出した日・入った時刻）と結果を `testdata/vision/nudge_policy.json`（新規）に書き、Kotlin の単体テストで確かめます

中身の選び方（日替わり）：候補（出さないでない場面）から、その日の日付で決まる乱数で1つ選びます。叶った瞬間が0件の場面は重みを2、ほかは1にし、前の日と同じ場面は避けます。一歩は、開く先のあるものを先に、並び順で日ごとに回します。同じ日は、どのアプリで出ても同じ場面です。

### RN との受け渡し

| 向き | いつ | 中身 |
|---|---|---|
| RN → ネイティブ `setConfig` | 出すアプリ・出し方・出さない時間を保存・同期したあと | `nudge_app` と `nudge_setting` を写したもの。サービスは `setServiceInfo()` で絞り直す |
| RN → ネイティブ `setCandidates` | 場面・一歩・叶った瞬間を保存・同期したあと、アプリの起動のとき | 候補の一覧：場面の ID・場面の文・短い名前・写真のファイルの場所・叶った瞬間があるか、一歩（ID・文・目安・開く先）。ネイティブはこの中から日替わりで選ぶ |
| ネイティブ → `TodayOne` | 出すとき | 選んだ場面と一歩（起動の引数） |
| `TodayOne` の主ボタン | 押したとき | 開く先：`url` なら `Intent.ACTION_VIEW`（`target_package` があればそのアプリに絞る）、`app` なら `getLaunchIntentForPackage`。開けなければ場面の行と同じにする。開いたら閉じる |
| 場面の行（写真と文） | 押したとき | `vision://aspiration/<id>` でアプリの場面の詳細を開く |
| 「やった」（I1b） | 押したとき | `TodayOne` が同じプロセスの SQLite に `last_done_on` を書き、次の同期で送る |
| RN → ネイティブ `getStatus` | 設定・許可のお願いを開いたとき、前面に戻ったとき | ユーザー補助がオンか、他のアプリの上に表示が許されているか、Android の版 |

F の「＋ アプリを追加」は、ランチャーに出るアプリの一覧（パッケージ名・名前）を `listLaunchableApps` で読みます。Android 11 以降は、manifest の `<queries>` に `MAIN`・`LAUNCHER` の intent を書かないと一覧が空になるので、モジュールの manifest に足します。一歩の開く先のアプリ（Kindle・Keep など）を開くためにも要ります。

アプリのアイコン（出すアプリの行・アプリの候補・一歩の開く先のアプリ・今日のひとつの主ボタン）は `getAppIcon(packageName, sizePx)` で読みます。同じ `<queries>` で見えるアプリの `getApplicationIcon` を PNG に描いて `cacheDir/app-icons/` に置き（パッケージ名・versionCode・大きさで1つ）、`file://` の URI を返します。アダプティブアイコンは端末のマスクをかけずに背景と前景を全面に描き、角の丸みは RN の `components/AppIcon.tsx` で付けます。読めない（web・iOS・入っていない・古い APK）ときは頭文字のタイルです。

### 権限の取り方

はじめての流れ：D0 → 書く → 残す → O1（出すアプリを選ぶ）→ O2（許可のお願い）→ 一覧。O2 は「あとで」でもよく、設定（E）からいつでも続きができます。
O2 は `getStatus` を見て、残っている手順だけを1つずつ出します（前面に戻るたびに見直す）。

1. **制限付き設定を許可**（Android 13 以降で、ユーザー補助がまだ選べないとき）：「アプリ情報を開きます。右上の︙から『制限付き設定を許可』を押してください」→ アプリ情報（`Settings.ACTION_APPLICATION_DETAILS_SETTINGS`）。内部配布の APK はストアから入れていないので、この手順が要ります
2. **ユーザー補助をオン**：「どのアプリを開いたかを知るためだけに使います。画面の中身は読みません」→ ユーザー補助の設定（`Settings.ACTION_ACCESSIBILITY_SETTINGS`）
3. **他のアプリの上に表示**：→ `Settings.ACTION_MANAGE_OVERLAY_PERMISSION`（このアプリの画面）

他のアプリの上に表示の許可にも制限付き設定が効く Android の版があるかは、要確認です。

### 電池と端末メーカーの制約

- イベントで動くので、ポーリングに比べて電池はほとんど使いません。20分のタイマーは、登録アプリを見ている間だけ置きます
- メーカーによっては、電池の節約でサービスを止めることがあります（主に Pixel 以外）。本人の端末の機種は要確認です。止まったら、設定（E）に「止まっています。もう一度オンにする」を出します（`getStatus` で分かる）
- アプリを強制停止すると、ユーザー補助がオフになることがあります。APK を入れ直したときに保たれるかも、実機で確かめます（要確認）
- EAS Update（JS だけの変更）では、サービスは止まりません。モジュールを変えたら APK を作り直します（fingerprint が変わる）

### テストのしかた

- `NudgePolicy` と日替わりの選び方：JUnit（モジュールの `src/test`）で、`testdata/vision/nudge_policy.json`・`today_pick.json` を読む。今の CI はアプリの Gradle を動かしていないので、GitHub Actions で動かすかは決めていません
- RN の側：jest でモジュールを null にして、受け渡しの組み立て（候補の一覧、開く先）を確かめる。E2E（Playwright、web）は、ことばと同じく画面だけ（`TodayOne` は開発用の画面として web にも出し、見た目を確かめる）
- 実機：開発用の APK で、20分を1分にする開発用の設定を置く。`adb` でユーザー補助（`settings put secure enabled_accessibility_services …`）と他のアプリの上に表示（`appops set <パッケージ> SYSTEM_ALERT_WINDOW allow`）を入れ、YouTube を開く・ホームに戻る・画面を消す・出さない時間の境目・日の境目（午前4時）を確かめる。手順は `apps/vision/README.md` に書く

### プライバシー

- 受け取るのは、前に出たアプリのパッケージ名と、窓が Activity かを見るためのクラス名だけです。画面の中身は読みません（`canRetrieveWindowContent="false"`）
- パッケージ名・クラス名は判定に使ったら捨てます。残すのは、登録したアプリごとの最後に出した日と、見始めた時刻だけで、端末の外へ送りません（同期しない）
- 認可API のプライバシーのページに、このことと、場面・写真の扱い（写真は端末の中。届いた写真は URL とクレジットだけをサーバーに置き、画像は端末が写真のサイトから読む。下）を書きます

## 写真の保存と同期

写真は、Android の写真の選択ツール（`expo-image-picker`）で選び、長い辺を 1600px 程度の JPEG に縮めて、アプリのフォルダに写します（元の写真はギャラリーに残る）。叶った瞬間の写真も同じです。

| 案 | 中身 | よい点 | 気になる点 |
|---|---|---|---|
| (A) 端末だけ | ファイルは端末だけ。同期するのは `photo` の大きさと `storage: device` だけ | 足すものがない。サーバーに本人の写真を置かない | 端末をなくすと、場面とのつながりが消える（元の写真はギャラリーに残る）。別の端末では写真なしのプリントになる |
| (B) S3 に置く | アプリ用の API に署名付き URL を出す口（例 `POST /v1/photos`）を足し、アプリが S3 に上げ、`object_key` を同期する | 端末を替えても写真が戻る | S3 のバケット（暗号化・削除の保護・期限）と口が増える。本人の写真をサーバーに置く |
| (C) DynamoDB に入れる | 縮めた写真を base64 で項目に入れる | 同期の仕組みだけで済む | 1項目 400KB の上限があり、変更の記録には項目と今の状態の両方が入るので、ごく小さな写真しか入らない。勧めない |

**v1 は (A) 端末だけに決めました。** 使う端末は1つで、MCP（Claude）も写真を扱わないためです。S3 での同期（B）は「後で」です。`photo` の種類と `storage`・`object_key` の項目を最初から持ち、(B) に移れるようにしておきます。

## 届いた写真と、共有で受け取る画像

「この場面に合う写真がほしい」ときの道を2つ足しました（費用はほぼ 0。S3 は使いません）。どちらも、写真は端末の中だけに置きます。

### Claude・ChatGPT から届く写真（`suggest_photo`）

1. 本人が「別の写真にしたい」と言う → Claude が Unsplash・Pexels・Openverse・Wikimedia Commons で探し、画像の URL とクレジットを見せる
2. 了承を得て `suggest_photo` → サーバーは `photo_proposal` を1件書くだけ（**URL を取りに行かない。HEAD も送らない**。SSRF を避け、費用を 0 にするため）
3. アプリは同期で受け取ったら（と場面の詳細でシートを出すとき）、**端末から**画像を読む（`modules/vision-nudge` の `ImageFetcher`）。詳細に「届いた写真」のシート（今の写真と届いた写真を並べる。「この写真にする」「今のままにする」）を出す。本人が選ぶまで場面の写真は変えない
4. 読めなかったときは、シートに「写真を読み込めませんでした」と「もう一度」だけを出す（理由で責めない。同期のたびには取りに行かない）

URL の決まり（サーバー `domain/photo_url.py`・アプリ `lib/photoUrl.ts`・ネイティブ `PhotoUrl.kt` が同じ。ケースは `testdata/vision/photo_urls.json`）：

- `https://` だけ。2000 文字まで。空白・制御文字・`\` は断る
- ユーザー情報（`user:pass@`）、443 以外のポートは断る
- ホストは名前だけ（IP アドレスは 10 進・16 進・8 進・IPv6 の書き方も断る）。`localhost`・`.local`・`.internal`・`.home.arpa` などの内向きの名前は断る

端末が読むときの決まり（`ImageFetcher`・`ImageNormalizer`）：

- リダイレクトは自分でたどり（5回まで）、先ごとに上の決まりを確かめる（http への格下げもしない）
- 名前を引いた先が内向きのアドレス（ループバック・プライベート・リンクローカル・CGNAT・ULA・IPv4 を埋めた形）なら読まない（`PublicDns`）
- `Content-Type` は `image/jpeg`・`image/png`・`image/webp` だけ、先頭のバイトも JPEG・PNG・WebP であること。10MB まで、全体で 30 秒まで。Cookie・認証は送らない（User-Agent はアプリの名前だけ）
- 大きさを先に読み、1 億画素を超えるものは読まない。長い辺 1600px の JPEG に描き直す（EXIF の位置情報などは写さない。向きだけ合わせる）
- ログに URL を出さない（読めなかった理由のコードだけ）

### 共有で受け取る（「共有」→「ひのめ」）

- 今ある `MainActivity` に `ACTION_SEND`・`image/*` の intent-filter を1つだけ足す（`app.plugin.js`。新しい exported な Activity は作らない。複数枚は受けない）
- 起動のとき（cold start）は Activity の intent を、開いているとき（warm start）は `OnNewIntent` で受け取り、読んだら消す（作り直しで二重に受け取らない）
- 読むのは `content://` だけ（`file://` などのパスは読まない）。このアプリ自身の provider を指す URI も読まない。20MB まで。先頭のバイトで JPEG・PNG・WebP を確かめ、上と同じく描き直す（EXIF は写さない）
- 「どの場面の写真にする？」のシート：場面（写真の小さな絵と短い名前）と「新しい場面として書く」。場面を選ぶと、本人が選んだので確かめずにその場面の写真にし、下に「元に戻す」を 6 秒出す。「新しい場面として書く」は書く画面に写真を入れて開く（写真は道の引数では渡さない。リンクから任意のファイルを指させないため）
- ChatGPT で作った画像・フォト・Chrome の画像などから渡せる

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| サーバーに内部の URL を読ませる（SSRF） | サーバーは URL を取りに行かない（HEAD も送らない） |
| 端末に家の中の機器・メタデータの URL を読ませる | https だけ・IP アドレスと内向きの名前を断る・名前を引いた先の IP も確かめる・リダイレクトの先ごとに確かめる |
| URL に入った認証情報が残る・漏れる | ユーザー情報入りの URL を断る。ログに URL を出さない |
| 画像でないもの（HTML・SVG のスクリプト）・偽の Content-Type | Content-Type と先頭のバイトの両方を確かめ、描き直したものだけを置く |
| とても大きい画像・解凍爆弾 | 10MB（共有は 20MB）・1 億画素・30 秒まで。間引いて読む |
| 写真の位置情報（EXIF）が残る | 描き直して EXIF を写さない |
| ほかの人の場面に写真を届ける | MCP はトークンの持ち主の場面だけを読む（ほかの人の ID は「見つかりません」。テストあり） |
| アプリから URL を書き換える | `photo_proposal` はアプリからは `status`・`decided_at` だけ（`app_fields`）。作れない |
| クレジット・一言にスクリプトやリンク | 長さの上限・1行のプレーンテキスト。アプリは文字のまま出し、リンクにしない |
| 共有でアプリの中のファイルを読ませる | `content://` だけ・自分の provider は読まない・`file://` は読まない。受けるのは今の Activity の intent-filter 1つだけ |
| 勝手に写真が変わる | 届いた写真は本人が選ぶまで今の写真を置き換えない。共有は本人が場面を選んだときだけ変え、「元に戻す」がある |

## インフラ

ことばの `cdk/lib/words-stack.ts` と同じ形で、`cdk/lib/vision-stack.ts`（新規）に `VisionStack` を作ります。CloudFormation のスタックの名前は `CognitoStudyVision`（今の名前の並びに合わせる。仮）です。

| もの | 中身 |
|---|---|
| Lambda `VisionMcpFunction` | MCP サーバー（Lambda Web Adapter、Python 3.12、arm64、512MB、15秒。`WordsMcpFunction` と同じ） |
| Lambda `VisionAppApiFunction` | アプリ用の同期（`POST /v1/sync/changes`・`GET /v1/sync/changes`・`GET /v1/sync/snapshot`）。Polly は使わない |
| HTTP API `VisionMcpApi`・`VisionAppApi` | 流量の制限（`THROTTLE`・`APP_THROTTLE`）とアクセスログ（30日）。アプリ用は JWT のオーソライザー（issuer は Cognito、audience は `torelog-app`）と scope `torelog-api/training.read`・`training.write` |
| DynamoDB `VisionTable` | 上の「テーブル」 |
| SSM パラメータ | `/cognito-study/vision/url`（認可API が読む）、`/cognito-study/vision/app/api-url`、`/cognito-study-monitoring/Vision*/…`（監視が読む） |

共有の資源は SSM パラメータの名前で読み、スタックをまたぐ Export は作りません（ことばと同じ）。今のスタック `CognitoStudy` への変更は、置き換えのない更新だけです。

- `cdk/lib/infra-stack.ts`：`VISION_URL_PARAM` を足し、`AuthzFunction` の環境と `ssm:GetParameter` の許可に足す（#394 で済み）。`torelog-app` の `callbackUrls`・`logoutUrls` に vision のスキーム（仮 `vision://callback`・`vision-dev://callback`、`vision://signout`・`vision-dev://signout`）を足す（ことばの `kotoba://` と同じ。`torelog://` を共有すると、Android がどちらで開くかを聞くため）。スキームを決めるアプリの骨組み（#395）で足す
- `services/authorization/`：上の「つなぎ方」
- コードの置き場所：`services/vision/`（パッケージ `vision`。`domain`・`application`・`infrastructure`（`sync_entities.py`・リポジトリ）・`presentation`（`mcp_tools.py`）と、組み立ての `mcp_main.py`・`app_api.py`）、`testdata/vision/`、`docs/api/vision-app-api.yaml`。依存の向きはことばと同じで、vision・ことば・KARADA のコンテキストは互いを import しません

### 監視

ことばのときと同じく、新しいアラームは作らず、今のアラームとメトリクスに足します（[monitoring.md](monitoring.md#ことばの分)）。

- `cdk/bin/infra.ts` で、`VisionStack` の `accessLogGroupParams`・`functionNameParams`・`tableNameParams` を `MonitoringStack` に渡し、アプリ用の API の Lambda のロググループは `extraAppApiLogGroupParams` に `VisionAppApiFunction` として足す（ことばの `WordsAppApiFunction` と同じ。KARADA・ことばの後ろに並べ、式のメトリクスの ID を変えない）
- `LambdaErrorsAlarm` の式に関数2つ、`DynamoDbWritesAlarm` の式にテーブル1つを足す。メトリクスフィルター（アクセスログ2つ分と `BulkDeletes`）も足す
- `cdk/lib/monitoring-stack.ts` の `OWN_STACK_NAMES` に `CognitoStudyVision` を足す（足さないと、デプロイのたびに通知が来る）

### CI/CD

- `cdk/bin/infra.ts` の `CognitoStudyCiCd` の `targetStacks` に足し、CiCd を手でデプロイする（[cd.md](cd.md)）
- `.github/workflows/deploy.yml`：テストのサービスの一覧に `vision` を足し、差分とデプロイに `CognitoStudyVision` を足す（順番は `CognitoStudy` → `CognitoStudyWords` → `CognitoStudyVision` → 監視）
- `cdk/build-lambda.sh` に `vision` を足す（`sync` と `mcp_connector` を載せる。`words` と同じ）
- `.github/workflows/test.yml`：変更の絞り込みに `vision`（`services/vision/**`・`testdata/vision/**`）を足し、サーバーの一覧に足す（#394 で済み）。`vision_app`（`apps/vision/**`・`testdata/vision/**`）と、アプリの型・lint・jest・E2E のジョブ（`vision-app`・`vision-app-e2e`）は、ことばのものから写した（#395 で済み）
- `.github/workflows/eas-update.yml` にジョブ `update-vision`（`eas-update-words.yml` と同じ手順）を、`.github/workflows/eas-build.yml` に作るアプリの選択（`karada`・`vision`）を足した（#395。設計の初めの案は別のファイル `eas-update-vision.yml` だった）。`.github/workflows/build-apk.yml` の作るアプリの選択肢に `vision` を足すのは、EAS のプロジェクトができてから
- EAS のプロジェクトを新しく作り、`app.json` の `extra.eas.projectId` と `updates.url` に入れる（持ち主の操作。手順は `apps/vision/README.md` の「EAS」）
- `docs/development.md` のテストのコマンド、`docs/cd.md` のデプロイの順番、README のできることに vision を足す

## 作る順番

1つずつ issue にし、PR に `Refs #<issue>` を書きます（今までの PR と同じ）。小さく動くものから順に、どの段階で止めても使えるようにします。

1. **設計**（#393）：この文書。Figma の直し（O2・E・Z）は直した（2026-12-01）
2. **サーバーの種類と MCP**（#394）：`services/vision`（種類の登録・リポジトリ、MCP の `list_aspirations`・`add_aspiration`・`add_realized_moment`・`logout` と説明。`get_aspiration`・`update_aspiration` もここで入れた）、`testdata/vision`、`VisionStack`（アプリ用の同期の API も）、認可API のリソースサーバーと同意画面・プライバシーのページ、監視・CI/CD。Claude から場面を作れるところまで
3. **アプリの骨組みとログイン・同期**（#395）：`apps/vision`（Expo、EAS のプロジェクト、スキーム、色・フォント・部品）、ことばから写したログインと同期。Claude と作った場面が一覧に出る
4. **一覧・詳細・書く**（#396）：D0・D・D1・D1z・D2・D2f・D2ex・D2b、写真（端末だけ）、小さな一歩と開く先、「やった」、出さない
5. **叶った**（#397）：D3・D3b・D1r（落款の動き）、`add_realized_moment` で届いたものの表示
6. **ネイティブの検知と今日のひとつ**（#398）：`modules/vision-nudge`（サービス・判定・透過の Activity・`TodayOne`）、O1・O2・E・F。まず「1日の最初の1回」だけで出し、次に「20分見たら1回」と出さない時間
7. **Claude との往復**（#399）：D4・D4c・D5、頼みの文、言葉の移り変わり（サーバーの `get_aspiration`・`update_aspiration` は #394 でできている）
8. **使ってみて直す**（#400）：今日のひとつの出る速さ・出し方・日替わりの重み、写真の同期（(B) にするか）

## 決めていないこと

- 今日のひとつに `SYSTEM_ALERT_WINDOW` が本当に要るか（システムが結び付けた AccessibilityService だけで起動できるなら、許可の手順を1つ減らせる。実機で確かめる）
- `packageNames` を絞るか、全部のアプリのパッケージ名だけを受け取るか（絞ると、通知から別のアプリへ移ったときに「20分見たら1回」の数えが外れる）
- 「20分見たら1回」は、続けて見ている間に1回でよいか、1日の上限（例 2回）を置くか。アプリをまたいで、短い間に2回出ないようにするか
- 透過の Activity で RN を出すまでの時間（プロセスが止まっているとき）と、`ReactActivity` の子をモジュールに置けるか、expo-router の入口と並べて部品を登録できるか
- 他のアプリの上に表示の許可にも制限付き設定が効くか（Android の版ごと）、APK を入れ直したときにユーザー補助が保たれるか、本人の端末の機種
- `NudgePolicy` の Kotlin のテストを GitHub Actions で動かすか（Gradle の準備が要る）
- 日替わりの重み（叶った0件を2倍）と、前の日と同じ場面を避けるか
- 写真を縮める大きさ（長い辺 1600px）
- 今ある場面の小さな一歩を、Claude が足す・直すツールを作るか（v1 はアプリだけ）
- Claude に渡す方法を、URL の頼みの文と MCP での読み取り（今の設計）にするか、Android の共有で本文ごと渡すか（共有なら MCP で読まずに済むが、本人の言葉がチャットの入力にそのまま入る）
- チャットの返事に、アプリへ戻るリンクを付けるか（認可API の `/open/` に vision のスキームと画面を足す）
- 過去の出来事の表示（「Claude と考えた」「Claude から届いた」など）を、AI を問わない言葉にするか（ChatGPT で書いた版も今は「Claude と…」と出る。版にどの AI かを残すならサーバーの項目が要る）
- ChatGPT の Android アプリで `chatgpt.com/?q=` の文が入るか、ChatGPT のコネクタがアプリから使えるか（実機で要確認）
- 開く先：Kindle の本や Keep のメモを、どんなリンクで開けるか（要確認）と、開く先を選ぶ画面（URL を貼る、アプリを選ぶ）
- 「やった」を押した日を、最後の1日だけでなく並べて見せるか（レビューの案。並べると数えられる形になる）
- 落款の「叶」をフォントで入れるか、SVG のパスにするか（Shippori Mincho B1 の `800ExtraBold` の大きさを見て）
- 名前：Android のパッケージ名（仮 `com.ykitaza.vision`）、スキーム（仮 `vision://`）、モジュール（仮 `vision-nudge`）、アイコン、EAS のプロジェクト名（スタック `CognitoStudyVision` と scope `vision:read`・`vision:write` は #394 で決めた）
- 上限（場面は1人100件、版は場面に50件、叶った瞬間は場面に200件）で足りるか

## 後で

v3 の Figma に案があるものです。今の範囲では作らず、画面にも語を出しません。

| もの | 中身 | 足すときに考えること |
|---|---|---|
| 記録 | 楽しかったこと・知ったことの一言 | 手間を増やさない入口（今日のひとつから一言だけ、など）。書かない日を数えない |
| 勉強時間 | 一歩のあとの時間を測る | 「時間を数えない」原則との関係。測るなら本人だけが見る |
| 本棚 | 読んでいる本と、一歩の開く先（Kindle）のつながり | 本の情報をどこから取るか |
| 人に話すなら | 知ったことを、人に話す一言にする | ことば（`apps/words`）との分け方 |
| 月のふりかえり | 叶った瞬間と言葉の移り変わりを、月ごとに Claude とふりかえる | KARADA のレポート（`save_report`）と同じ形で保存するか |
| 写真の同期 | 上の (B)（S3 に置く） | S3 と口を足す |
