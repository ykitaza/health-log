# Claude・ChatGPT（MCP）で使う

MCP に対応したチャットに、カスタムコネクタとして登録して使います。写真の解析や栄養の推定は Claude・ChatGPT の AI が行い、サーバーは記録と、決まった式での計算（目標、週のまとめ、総負荷量、推定1RM など）だけを受け持ちます。サーバーはデータ（JSON）だけを返し、表やグラフはチャットの側が作ります。

食事のツールの設計は [meals-design.md](meals-design.md)、ログインからツールの呼び出しまでの流れは [シーケンス図](sequence.md) にあります。

## つなぎ方

コネクタは1つです。KARADA・ことば・ひのめのツールを1つにまとめた MCP サーバー（`services/hub`）の URL を登録します。
URL は `cdk deploy` の出力 `HubMcpServerUrl`（SSM `/cognito-study/hub/url` の後ろに `/mcp`）で、本番は `https://4bfydiiaig.execute-api.ap-northeast-1.amazonaws.com/mcp` です（3つのアプリの設定の画面にも出ます。デプロイの手順は [cd.md](cd.md#初めてのデプロイ)）。

- Claude（claude.ai・デスクトップ・スマホ）：「設定 → コネクタ → カスタムコネクタを追加」に URL を入れます。OAuth クライアントは「Claude の公開アイデンティティを使用」のままにします
- Claude Code：`claude mcp add --transport http --scope user hub <URL>` のあと、Claude Code の中で `/mcp` → hub → Authenticate でログインします
- ChatGPT：開発者モードでアプリを作成し、URL を入れて認証方式に OAuth を選びます
- Muse：接続ページの Client ID に、認可API の `/clients/muse.json` の URL（`cdk deploy` の出力 `AuthzUrl` の後ろに `/clients/muse.json`）を入れ、Client Secret は空にします。Muse は CIMD の文書を自分で公開しないので、認可API が代わりに公開しています（Muse に許す scope は KARADA の4つ）

登録すると認可API のログイン画面が開くので、本人のユーザーで「パスキーでサインイン」を選んでログインし、同意画面で「許可する」を押します（OAuth 2.1、PKCE）。
同意画面の見出しは「KARADA・ことば・ひのめ」で、3つのアプリの読み書き（8つの scope）が並びます。
アクセストークンはこの MCP サーバーだけに使え、5分で切れます（切れたらリフレッシュトークンで更新します）。

- ツールの名前の頭でアプリが分かります：`karada_`（食事・筋トレ・レポート）、`kotoba_`（ことば）、`hinome_`（ひのめ）。`logout` は1つだけで、この連携をまとめて終わらせます。下の表のツールの名前は頭を除いたものです（たとえば `record_meal` は `karada_record_meal`）
- サーバーの説明（instructions）は、先頭に頭の説明を置き、3つのアプリの説明をそのまま節にしたもの（ツールの名前だけ頭付き）です
- scope はツールごとに、そのアプリの分を確かめます（たとえば `vision:write` のないトークンでは `hinome_` のツールは使えません）
- ひのめのツール（`list_aspirations`・`get_aspiration`・`add_aspiration`・`update_aspiration`・`add_realized_moment`・`suggest_photo`）と頼み方は [vision-design.md](vision-design.md#mcp) にあります

### アプリごとの MCP（2026-12 に消した）

前は、KARADA（出力 `MealsMcpServerUrl`）・ことば（`WordsMcpServerUrl`）・ひのめ（`VisionMcpServerUrl`）に、別々の MCP サーバーと URL がありました。
まとめた MCP に移したので、3つとも消しました（URL は応答しません）。認可API もその3つ宛てのトークンは出さず、前の連携のリフレッシュトークンも断ります（`invalid_grant`）。
前の URL で登録したコネクタは、Claude・ChatGPT の設定から外し、まとめた MCP の URL を登録し直します。

### 同意のやり直し

前に同意したときの scope にない読み書きは、同意し直すまで使えません（「許可がありません」と返ります）。アクセストークンとリフレッシュトークンは、同意したときの scope のままだからです。
コネクタの連携を解除して（または `logout` を頼んで）つなぎ直し、同意画面に使いたいアプリの読み書きが出ていることを確かめて「許可する」を押します。URL は変わらないので、コネクタを登録し直す必要はありません。

## 食事の頼み方

| 頼み方 | 起きること |
|---|---|
| 写真を貼って「昼ごはん」 | AI が料理と量を推定して表で見せ、了承を得てから記録する |
| 「朝はいつもの」「昨日の夜と同じ」 | 保存した組み合わせや前の食事を、確認なしで記録する |
| 「今日あと何を食べればいい？」 | 今日の合計と、目標までの残り（kcal・PFC）を返す |
| 「今週の食事をふり返って」「10月の食事をふり返って」 | 日ごとの kcal の推移と、PFC の割合を、表やグラフで見せる（週は月曜〜日曜の `weekly_review`、月や前の週は期間で `meal_summary`） |
| 「目標を決めたい」 | 方針（増量・減量・維持）だけでも決められる。体重や身長を答えると、kcal と PFC の目標を計算する |
| 「体重 70kg」「目標まであとどれくらい？」 | 体重を記録し、最近のペースから目標体重までの週数を出す |
| 「さっきのご飯、量を半分に」 | 記録を直す（消すこともできる） |

写真は保存しません。保存するのは、AI が写真から読み取った説明文と栄養の推定値だけです。
その日に筋トレの記録があれば、食事の目標は自動で「筋トレの日」の目標になります（「今日は休みの日の目標にして」と言えば、そちらを優先します）。

## 筋トレの頼み方

| 頼み方 | 起きること（ツール） |
|---|---|
| 「今日のベンチプレス 80kg 8回を3セット、懸垂10回」 | その日に記録し、総負荷量と自己ベストを超えたかを返す（`record_workout`） |
| 「今日のトレーニングを見せて」「11月の記録」 | 1日の記録（`get_workout`）、期間の一覧（`list_workouts`） |
| 「2セット目は6回だった」「スクワットは消して」「昨日の分だった」 | 直す・消す・日を移す（`update_workout`、`delete_workout`） |
| 「ベンチプレスの伸びは？」 | 日ごとの総負荷量と推定1RM の推移、自己ベスト（`exercise_history`） |
| 「今週の筋トレをふり返って」 | 週の回数、総負荷量、部位ごとの割合（偏り）、前回からの日数、先週との比べ（`weekly_training_review`。週は月曜〜日曜） |
| 「ハンドスタンドプッシュアップを肩に足して。体重の9割」「膝つき腕立ての割合を40%に」 | 回数だけの種目の、体重に対する割合を決める・変える（`add_exercise`、`update_exercise` の `bodyweight_ratio`）。過去の記録の総負荷量も新しい割合で出る |
| 「種目の一覧」「ケトルベルスイングを脚に足して」 | 部位と種目（`list_exercises`、`add_exercise`） |
| 「ベンチプレスをバーベルベンチプレスに変えて」「懸垂はもう使わないので隠して」 | 種目の名前・部位・効く筋肉（主・補助）を変える、隠す・表示に戻す（`update_exercise`）。過去の記録は新しい名前で出る。種目は消さず、使わなくなったら隠す |
| 「体脂肪率 15%」「体組成の推移」 | 体組成の記録と推移（`record_body`、`body_progress`。期間は `days`（今日まで）か `start`・`end`） |
| 「最近よく眠れてる？」「今週の睡眠」 | 起きた日ごとの睡眠の時間と寝た・起きた時刻、期間の平均（`sleep_summary`。今日までの7〜90日か、`start`・`end` で90日まで） |
| 「安静時心拍の推移は？」「疲れがたまってる？」 | 日ごとの安静時・平均・最低・最高の心拍と、安静時心拍の平均（`heart_rate_summary`。今日までの7〜90日か、`start`・`end` で90日まで） |
| 「今週どれくらい歩いた？」「歩数の推移」 | 日ごとの歩数の合計と、記録がある日の平均（`step_summary`。今日までの7〜90日か、`start`・`end` で90日まで） |

- 回数だけの自重の種目（懸垂・腕立て伏せなど）も総負荷量に入ります：その日の体重 × 種目の割合 × 回数。体重はその日の体組成の記録（Health Connect の取り込みを含む）で、なければ30日以内のいちばん近い前の日の体重。それもなければ入れず、応答の `note` で知らせます。推定1RM と自己ベストは、自重の種目では出しません
- 計算（総負荷量、推定1RM、自己ベスト、体脂肪量など）はアプリと同じ式で、`testdata/training/*.json` で両方が同じ結果になることを確かめています
- 種目は名前で指します。「ベンチ」のように略すと、サーバーは推測で選ばず、候補（「ベンチプレス」など）を返します
- 睡眠・心拍・歩数は、アプリが Health Connect（ウォッチなど）から取り込んで同期したものを読むだけです（MCP からは書けない）。心拍と歩数は1日のまとめ（歩数は1日の合計）だけで、1回ごと・1件ごとの値はサーバーにありません。病気の診断はしません

## ケガの記録の頼み方

| 頼み方 | 起きること（ツール） |
|---|---|
| 「ベンチの3セット目で右肩の前を痛めた。肘が開いてたと思う。次は肘を45度にたたむ」 | ケガを記録する（`record_injury`。直している途中として）。部位はコード（`shoulder_front` など）、左右は `side` |
| 「ケガの記録を見せて」「まだ直していないケガは？」 | 一覧と振り返り（`list_injuries`。`status` で絞れる） |
| 「肘をたたんだら痛くなかった」「まだ少し痛む」 | その後の振り返りを足す（`add_injury_review`：直せた・まだ・痛んだ） |
| 「肩はもう直った」 | 直せたにする（`mark_injury_fixed`。直せた日を入れる） |
| 「直し方を変える」「やっぱりまだ直っていない」 | 書き直す、直している途中に戻す（`update_injury`） |
| 「さっきのケガの記録は消して」 | 消す（`delete_injury`。振り返りも一緒に消え、アプリからも消える） |

- 原因（`cause`）と直し方（`fix`）は、利用者の言葉をそのまま残します。言っていなければ空のままにし、AI が推測で埋めないようにツールの説明で頼んでいます（あとで `update_injury` で足せる）
- 痛みの強さ・体調・診断は持ちません。AI は聞かず、診断や治療の助言もしません
- 部位は筋肉17・関節8のコードです（`services/training/training/domain/injury.py` の `SITES`）。左右のある部位は `side`（`left`・`right`）で分け、左右のない部位（`abs`・`neck`・`waist`）は左右を持ちません。脊柱起立筋は背中上部（`upper_back`）と腰（`lower_back`）に分け、どちらも左右があります（`lower_back` は 2026-11 まで左右なしで、そのころの記録は左右なしのまま読めます）。左右を言っていないときは左右なしで記録します
- 種目は、筋トレの記録と同じく名前の完全一致で選びます（見つからなければ候補を返す）
- 振り返りで「直せた」にしても、ケガの状態は変わりません（直せたにするのは `mark_injury_fixed`）
- 1人200件まで、振り返りはケガ1件に100件まで。`list_injuries` は一度に50件まで、振り返りはケガ1件に新しい20件まで（全部の数は `review_count`）
- 記録したら、次にその種目を記録するときにアプリに直すことが出る、と AI が伝えます（アプリの画面は別の PR）

## フェーズ

フェーズは、増量（`bulk`）・減量（`cut`）・維持（`maintain`。リコンプ）の通常のフェーズと、療養（`rehab`）の期間です。本人がアプリで宣言します（自動では始まらない）。MCP は読むだけで、始める・変えるツールはありません（頼まれたら、アプリで宣言するよう AI が伝える）。

| 頼み方 | 起きること（ツール） |
|---|---|
| 「今のフェーズは？」「減量は順調？」 | 今のフェーズと一覧（`list_phases`）。何週目・残り・目標体重・予定の体重・ペース |
| 「今週のまとめを作って」 | 期間の材料（`period_overview`）の `phase` を見て、レポートの調子をフェーズの向きで決める |
| 「フェーズの振り返りを作って」 | `list_phases` のそのフェーズの振り返りの材料（`review_material`）と目標の変更の履歴を読み、振り返り（`save_report` の `kind` は `phase`）を保存する（下の「レポートの頼み方」） |

- 何週目・実際の終わり・ペースはサーバーが計算します（アプリの `lib/phases.ts` と同じ決まり。`testdata/training/phases.json` で両方を確かめる）
  - 療養に入ると、止めた通常のフェーズの時計が止まり、療養の日数だけ終わりが後ろにずれます（`effective_end_date`）
  - ペースは、直近7日の体重の平均と、同じ日の予定（開始時の体重から目標体重への直線。目標を変えたら変えた日から引き直す）の平均の差です。±0.3kg 以内なら `on_track`、外れたら増量・減量は `fast`・`slow`、維持は `over`・`under`
  - 7日に測った日が1日以下、療養中、療養から戻って14日は判定しません（`status` は null、理由は `not_judged_reason`）
- 目標体重は、フェーズ実施中（療養で止まっているときも）はフェーズの目標体重を使います（`period_overview` の `goals.goal_weight_kg`、どこからかは `goal_weight_source`）。フェーズがなければ今までどおり、アプリの設定の目標体重、なければ食事の目標の目標体重です。`suggest_goals`（食事の目標の自動計算）は、アプリの自動計算と同じ結果にするため、今のところ設定の目標体重のままです
- レポートの調子（`overall_tone`・`highlights` の `tone`・`delta_good`）は、フェーズの向きで決めるよう、ツールの説明で AI に頼んでいます（減量期なら体重が減ったのが良い）。療養中は体の目標で判定せず、筋トレができていないことを「気をつけたい」にしません。見るのは睡眠・たんぱく質・ケガの振り返りで、診断や治療の助言はしません

## レポートの頼み方

| 頼み方 | 起きること（ツール） |
|---|---|
| 「今週のまとめを作って」「10月をふり返ってレポートにして」 | AI が期間の材料（`period_overview`。週は月曜〜日曜、月は月の初日〜最後の日）を1回で読んで書き、保存する（`save_report`）。くわしく見たいときは記録のツール（`weekly_training_review`、`body_progress`、`sleep_summary` など）も読む。アプリのホームの「最新のレポート」と一覧に出る |
| 「今日のまとめを作って」「3日前のまとめを作って」 | AI がその日の材料（`period_overview` の `start`・`end` をその日に）を読み、短めのまとめ（日のまとめ。`kind` は `daily`、期間はその日だけ）を保存する |
| 「フェーズの振り返りを作って」 | AI が `list_phases` のそのフェーズの `review_material`（下の「フェーズの振り返り」）を読んで書き、`kind` を `phase`、`phase_id` をそのフェーズにして保存する（`save_report`）。フェーズは31日より長いので、`period_overview` は使わない |
| 「前のまとめと比べて」 | 保存したレポートを読む（`list_reports`、`get_report`） |
| 「さっきのレポートは消して」 | 消す（`delete_report`。アプリからも消える） |

- 種類（`kind`）は、日のまとめ（`daily`）・週のまとめ（`weekly`）・月のまとめ（`monthly`）・フェーズの振り返り（`phase`）の4つで、`save_report` では必須です。その他（`other`）はもう保存できません（前に保存した `other` のレポートは消さず、一覧・取得ではそのまま読めます）。日のまとめは期間の初日と最後の日（`period_start`・`period_end`）が同じ日でないと断ります。種類を知らない前の版のアプリは、その他として見せます
- レポートは、全体の調子（`overall_tone`：良い調子・いつもどおり・気をつけたい）、ひと言の要約（`headline`）、分野ごとの要点と数字（`highlights`。6件まで）、次の一歩（`next_steps`。3件まで）、つながり（`links`。分野をまたぐ気づき。3件まで）、目標の見直し（`review`）、くわしい本文（`body`。Markdown、20,000字まで）を持ちます。アプリは調子を色・アイコン・ラベルで、数字を前の期間からの変化と一緒に見せます
- 調子（`overall_tone`・`tone`・`delta_good`）は、`period_overview` の `phase` の向きで決めます（減量期なら体重が減ったのが良い）。療養中は体の目標で判定せず、筋トレができていないことを「気をつけたい」にしません（上の「フェーズ」）
- 種類ごとに書くこと（`save_report` の説明で AI に頼む）：日＝その日の目標に対する一言と、明日の一歩を1つ。週＝今週の目標の達成、つながり、来週の焦点に相当する一歩を3つまで（先に、前の週のまとめの次の一歩の結果 `previous_next_steps` を振り返ってから書く）。ケガは `period_overview` の `injuries`（`reviewed`・`fixing`）を見て、直し方を守れたかを振り返りに書く（`highlights` の分野には入れない）。月＝体の変化（体重の推移と目標までのペース）、BIG3、つながり、目標の見直しの提案、今月の課題に相当する一歩を3つまで。達成の数字そのもの（今日の達成、今週の目標、体の変化のグラフ）はアプリが記録から計算して見せるので、レポートには持たせません
- つながり（`links`）の1件は `from_area`・`to_area`（`training`・`meals`・`body`・`sleep`。違う分野）と `text`（120字まで）、任意で `basis`（「2日」「3週」のような根拠の短い言葉。20字まで）。目標の見直し（`review`）は `text`（200字まで）と、任意で `target`（いまは `meals_goal` だけ。アプリが食事の目標を開くボタンを出す）。どちらも省けて、ない前の形のレポートも読めます
- 数字は記録のツールが返した値だけを使うよう、ツールの説明で AI に頼んでいます。サーバーは値の種類・件数・長さを確かめ、1人200件までにしています。同じ種類・期間のレポートがすでにあるときは、新しい方で置き換えます（重複はできません。週・月のまとめは、期間の初日（`period_start`）が同じなら最後の日が違っても同じ期間とみなします。アプリの頼み方は最後の日を「今日」にするため。次の一歩のチェックは、文面が同じ一歩にだけ引き継ぎます）。期間のないレポートは置き換えの対象にしません
- **フェーズの振り返り**（`kind` が `phase`。イシュー #200）
  - どのフェーズかを `phase_id`（`list_phases` の値）に持ちます。ほかの種類は `phase_id` を持てません。同じ `phase_id` でもう一度保存すると置き換えます（延長で終わりの日が変わっても1件）
  - 期間はフェーズの開始日〜続いた最後の日（終えたものは終えた日の前の日、実施中なら今日）です。省けばサーバーが入れ、違う期間を渡すと正しい期間を示して断ります。ないフェーズ・療養の `phase_id` も断ります。期間の上限は、ほかの種類の366日ではなく3年（1,096日）です（フェーズは104週まで、療養で止まった日数だけ後ろにずれるため）
  - 材料は `list_phases` の通常のフェーズの `review_material`（レポートの目標の見直し `review` とは別）：`period_start`・`period_end`・`finished`（終えたか）、`rehab_spans`（療養で止まった期間。振り返りの対象から除く）、`start`（開始時の記録 `snapshot`：体重・体脂肪率・BIG3・成長スコア）と `end`（`period_end` の時点の、同じ出し方の値：体重と体脂肪率は7日の平均、7日に記録がなければ最新の値で `*_basis` が `latest`。BIG3 はフェーズの最後の28日（開始日より前は含めない）の最高の推定1RM で、28日に記録がない役は null。開始時の BIG3 はその日までの最高なので、減量で下がったときに分かる。成長スコアはアプリだけが計算するので null）、`big3_compared`（開始時と終わりの両方に値がある役だけの合計。アプリの `big3Totals` と同じ）。目標の変更の履歴は `target_history`、療養の日数は `rehab_days`
  - 書くこと（ツールの説明で AI に頼む）：達成の度合い（届いた・ほぼ届いた・届かなかった）、うまくいったこと・課題、申し送り（`next_steps`）、次のフェーズの提案。成功の指標は向きごと（増量：体重↑＋BIG3↑、減量：体重↓＋BIG3 を保つ（−3% 以内）、維持：体重がほぼ不変（±1kg）＋BIG3↑＋成長スコア↑）で、ウエストは使わず、体脂肪率は参考です。次のフェーズは、増量・減量のあとは維持 4 週をすすめ、減量の直後に増量なら間に維持を挟む案を出します（強制しない）。before／after の数字はアプリが計算して見せるので、文章で並べ直しません。療養の期間は対象から除き、診断や治療の助言はしません
  - アプリは今の日・週・月のタブ、ホームの「最新のレポート」、お知らせには出しません（フェーズの画面で見せる）。保存したあとの返事も「最新のレポート」に出るとは言わず、フェーズの画面で読めると伝えます
- 本文はモデルが書いた文なので、アプリは文字として表示するだけです（見出し・箇条書き・太字・段落だけを整え、HTML やリンクは開きません）
- アプリからは読むのと消すのだけで、書き換えはできません。筋トレの scope（`training:read`・`training:write`）を使うので、筋トレのツールを足す前につないだコネクタは、同意し直すまで使えません

食事を記録するとき、AI が kcal と PFC を推定したら、その根拠（例「ごはんは茶碗1杯 150g として」）も `record_meal` の `basis` に残し、アプリの食事の画面に出します。

## ツールの一覧

KARADA の分として、次の45個が並びます（まとめた MCP では、名前の頭に `karada_` が付きます。`logout` は頭なしの1つだけ）。

| 分類 | ツール | 説明 |
|---|---|---|
| 食事 | `record_meal` | 食事を1回分記録する（推定した内容を見せ、了承を得てから。推定の根拠も残せる） |
| 食事 | `record_meals` | 複数の食事を一度に記録する（写真をまとめて貼られたとき） |
| 食事 | `copy_meal` | 記録済みの食事を別の日時に複製する（「昨日と同じ」） |
| 食事 | `save_template` | 記録済みの食事に名前を付けて「いつもの」として保存する |
| 食事 | `record_template` | 「いつもの」を名前で記録する |
| 食事 | `get_meal` | 食事を1件、品目ごとに返す |
| 食事 | `list_meals` | 期間（366日まで）の食事を返す。区分で絞れる |
| 食事 | `update_meal` | 食事を直す（量、品目の追加・削除、日時と区分） |
| 食事 | `delete_meal` | 食事を消す |
| 食事 | `today_status` | その日の合計・目標・残り |
| 食事 | `weekly_review` | 週（月曜〜日曜。今週は今日まで）のふり返り |
| 食事 | `meal_summary` | 期間（31日まで）の食事のまとめ（月のふり返り、前の週のふり返り）。形は `weekly_review` と同じ |
| 食事 | `record_weight` | 体重を記録する（体組成の手入力の記録として残す） |
| 食事 | `goal_progress` | 直近90日の体重の推移と、目標体重までの週数 |
| 食事 | `suggest_goals` | 体組成の記録とアプリの設定から、アプリの自動計算と同じ式で目標の案を計算する（保存はしない。体脂肪率がないときだけ性別と生まれた年を引数で受け取る） |
| 食事 | `set_goals` | 目標を保存する |
| 食事 | `set_day_type` | その日を筋トレの日か休みの日にする |
| 筋トレ | `record_workout` | その日に種目とセット（重量・回数・メモ）を足す |
| 筋トレ | `get_workout` | その日の筋トレを、総負荷量・推定1RM・自己ベストを超えたかと一緒に返す |
| 筋トレ | `list_workouts` | 期間（366日まで）の筋トレをした日と、日ごとの種目・セット数・総負荷量 |
| 筋トレ | `update_workout` | セットの重量・回数・メモを変える、セットや種目を消す、日を移す |
| 筋トレ | `delete_workout` | その日の記録を、種目ごとか全部消す |
| 筋トレ | `exercise_history` | 種目ごとの総負荷量と推定1RM の推移、自己ベスト |
| 筋トレ | `weekly_training_review` | 週（月曜〜日曜）の筋トレのふり返り |
| 筋トレ | `list_exercises` | 部位と種目の一覧（アプリと同じもの）。BIG3 の役（`big3`：`bench`・`squat`・`deadlift`。割り当てがなければ名前で決めたもの）とフォームの動画のリンク（`form_video_url`）は、ある種目だけに付く（どちらもアプリで決める）。効く筋肉は全種目に `primary_muscles`（主。1セット）・`secondary_muscles`（補助。0.5セット）で筋肉の名前が付き、`muscles_saved` が false なら保存した筋肉がなく、初期の種目の筋肉か部位（と補助の部位）から決めたもの。補助で効く部位（`secondary_parts`・`secondary_saved`）は前の形で、筋肉を保存していない種目の補助の筋肉を決めるのに使う |
| 筋トレ | `add_exercise` | 種目を足す（アプリにも出る）。回数だけの種目は体重に対する割合（`bodyweight_ratio`、省くと名前から決める） |
| 筋トレ | `update_exercise` | 種目の名前・部位・効く筋肉（`primary_muscles`：主の筋肉。1つ以上、`secondary_muscles`：補助の筋肉。主と同じものは不可、`[]` で「なし」。筋肉の名前か code で指定し、片方だけ渡すともう片方は今のまま。主と補助は組で保存し、アプリへは同期で届く）・前の形の補助で効く部位（`secondary_parts`）・体重に対する割合を変える、隠す・表示に戻す（消すツールはなく、消す代わりに隠す） |
| 筋トレ | `record_body` | 体組成（体重・体脂肪率）を記録する |
| 筋トレ | `body_progress` | 体組成の推移と、体脂肪量・除脂肪量、体重の週あたりの変化（期間は `days` か `start`・`end`） |
| 筋トレ | `sleep_summary` | 睡眠のまとめ（起きた日ごとの眠っていた時間・寝た時刻と起きた時刻、期間の平均）。Health Connect の取り込み。期間は `days` か `start`・`end` |
| 筋トレ | `heart_rate_summary` | 心拍の1日のまとめ（安静時・平均・最低・最高）と、安静時心拍の平均。Health Connect の取り込み。期間は `days` か `start`・`end` |
| 筋トレ | `step_summary` | 歩数の1日の合計（`days`：`date`・`steps`）と、記録がある日の平均（`average_steps`。整数）。Health Connect の取り込み。期間は `days` か `start`・`end` |
| ケガ | `record_injury` | 痛めたことを記録する（日付・部位・左右・種目・場面・症状・原因・直し方。原因と直し方は利用者の言葉のまま） |
| ケガ | `list_injuries` | ケガの記録の一覧（新しい順、振り返りつき）。状態（直している途中・直せた）で絞れる |
| ケガ | `add_injury_review` | その後の振り返り（直せた・まだ・痛んだ、メモ、試した種目）を足す |
| ケガ | `mark_injury_fixed` | 直せたにする（直せた日を入れる） |
| ケガ | `update_injury` | 書き直す（原因・直し方など）、直している途中に戻す |
| ケガ | `delete_injury` | ケガの記録を消す（振り返りも一緒に消え、アプリからも消える） |
| フェーズ | `list_phases` | フェーズの一覧と今のフェーズ（療養中なら療養と、止めている通常のフェーズ）。何週目・実際の終わり・目標体重・予定の体重・ペース・食事の目標・開始時の記録・目標の変更の履歴と、振り返りの材料（`review_material`）。読むだけ |
| レポート | `period_overview` | 期間（31日まで）の材料を1回で読む：筋トレ・食事・体組成（体重・体脂肪率）・睡眠・心拍・歩数と目標（下の「期間の材料」） |
| レポート | `save_report` | まとめを保存し、アプリで読めるようにする（「今週のまとめを作って」「フェーズの振り返りを作って」）。つながり（`links`）と目標の見直し（`review`）も持てる |
| レポート | `list_reports` | 保存したレポートの一覧（新しい順。本文は含まない） |
| レポート | `get_report` | レポートを1件、本文と要点まで返す |
| レポート | `delete_report` | レポートを消す（アプリからも消える） |
| その他 | `logout` | ログアウトする（別のアカウントで入り直すとき、連携をやめるとき） |

食事のツールは `services/meals/meals/presentation/mcp_server.py`、筋トレとケガとフェーズのツールは `services/training/training/presentation/mcp_tools.py`、レポートのツールは `services/reports/reports/presentation/mcp_tools.py`、`logout` は `services/mcp/connector/tools.py`、`period_overview` は `services/mcp/connector/period_overview.py`（筋トレ・食事・設定をまたぐので、組み立ての場所）にあります。

### 期間の材料（`period_overview`）

レポートを書くチャットが何度もツールを呼ばずに済むよう、期間（`start`・`end`。両端を含む、31日まで。省くと両方とも今日）の材料を1回で返します。筋トレの scope（`training:read`）が要ります。

| 項目 | 中身 |
|---|---|
| `from`・`to`・`days` | 期間と日数 |
| `training` | `sessions`（筋トレをした日数）、`total_volume`、`days`（筋トレをした日ごとの `date`・`volume`・`sets`）、`exercises`（種目ごとの期間の最高の推定1RM：`exercise`・`body_part`・`max_estimated_1rm`・`weight_kg`・`reps`・`date`。大きい順に20件まで。自重の種目は出ない）、`exercises_omitted`（20件を超えた数）、体重がなくて総負荷量に入らなかった自重のセットがあれば `note`、`part_sets`（週の「部位の量」。下の「部位ごとのセット数」） |
| `meals` | `weekly_review` と同じ形から `from`・`to`・`goal` を除いたもの：`recorded_days`・`total_days`・`average_of_recorded_days`・`average_target`・`gap`・`days`（日ごとの `date`・`day_type`・`recorded`・`kcal`・`protein_g`・`fat_g`・`carbs_g`・`target_kcal`） |
| `body` | `days_recorded`、`average_weight_kg`、`average_body_fat_pct`、`weekly_weight_change_kg`（`end` までの28日）、`days`（体重か体脂肪率がある日の `date`・`weight_kg`・`body_fat_pct`） |
| `sleep` | `nights_recorded`、`average_asleep_min`、`nights`（起きた日ごとの `date`・`asleep_min`・`bedtime`・`wake_time`。日本時間） |
| `heart_rate` | `days_recorded`、`average_resting_bpm`、`days`（安静時心拍がある日の `date`・`resting_bpm`） |
| `steps` | `days_recorded`、`average_steps`（記録がある日の平均。整数）、`days`（記録がある日の `date`・`steps`。1日の合計） |
| `goals` | `meals`（食事の目標。`today_status` の `goal` と同じ形。なければ null）、`goal_weight_kg`（フェーズ実施中はフェーズの目標体重。なければアプリの設定の目標体重、それもなければ食事の目標の目標体重）、`goal_weight_source`（`phase`・`setting`・`meals_goal`・null）、`weekly`（今週の目標：`training_days`・`meal_days`・`sleep_days`。週の日数で 0〜7、0 は「切」、未設定は null） |
| `injuries` | ケガの記録（本人の言葉のまま。原因は推測しない）：`occurred`（期間に痛めたもの）、`reviewed`（期間に振り返りを書いたもの。`reviews` はその期間の振り返りだけで、`date`・`result`・`note`・`exercise`、新しい順に5件まで。`review_count` は期間の振り返りの数）、`fixing`（`to` の時点で直している途中のもの。`to` より後に直せたにしたものも含む）。各ケガは `injury_id`・`occurred_on`・`site_name`（左右つき）・`exercise`・`phase`・`symptom`・`cause`・`fix`・`status`・`fixed_on`。それぞれ新しい順に10件まで、全部の数は `occurred_total`・`reviewed_total`・`fixing_total`。ケガの読み出しは `list_injuries` と同じ `TrainingQueries.injuries`。レポートの `highlights` の分野には入れない |
| `phase` | フェーズ。`as_of`（`to` と今日の早いほう）の時点の（あとで終えたフェーズ・療養も、その日に続いていれば実施中として扱い、そのあとの日は数えない）`current`（今のフェーズ。療養中なら療養）、`paused`（療養で止まっている通常のフェーズ）、`in_period`（期間に重なるもの。中断したものも含む。新しい順に5件まで）、`rehab_in_period`（期間に療養が重なるか）。通常のフェーズは `phase_id`・`kind`・`label`（名前。なければ「増量 16週」）・`status`・`direction`・`start_date`・`end_date`・`effective_end_date`・`ended_on`・`week`・`weeks_total`・`remaining_days`・`paused_by_rehab`・`rehab_days`・`start_weight_kg`・`target_weight_kg`・`plan_weight_kg`・`pace`（`status`・`not_judged_reason`・`weigh_ins`・`week_avg_kg`・`plan_kg`・`diff_kg`）。療養は `rehab_days`・`paused_phase_id` |
| `previous_next_steps` | 前の週のまとめ（`start` の7日前〜前の日に終わる `weekly`。いくつかあればいちばん新しいもの）の次の一歩：`report_id`・`title`・`period_start`・`period_end`・`steps`（`text`・`done`。`done` は利用者がアプリでチェックしたか）・`done_count`・`note`。次の一歩のあるまとめがなければ null。食事の `weekly_review` も同じものを返す |
| `last_app_sync_at` | ほかのツールと同じ |

#### 部位ごとのセット数（`training.part_sets`）

週のレポートで AI が書く部位のセット数が、アプリのカードの数字と食い違わないよう、アプリの `apps/karada/lib/partBalance.ts` と同じ数え方でサーバーが数えます（`services/training/training/domain/part_sets.py`。`testdata/training/part_sets.json` で両方を確かめる）。AI は数え直さず、この値をそのまま使います。

```
"part_sets": {"from": "2026-11-09", "to": "2026-11-12", "previous_from": "2026-11-02", "previous_to": "2026-11-05",
  "band": {"min": 10, "max": 20},
  "parts": [{"part": "胸", "sets": 12, "previous": 9, "delta": 3, "short": 0, "over": 0, "trend": "toward"}, ...]}
```

- 数え方：1行が1セット。種目の筋肉（#376。主の筋肉は1つ以上、補助の筋肉は 0.5。`services/training/training/domain/muscles.py`・`testdata/training/muscles.json`）を、筋肉のまとまりの6軸（胸・肩・背中・腕・脚・腹。この順で、6つとも必ず出る）に寄せて数える：主の筋肉のまとまりに 1、補助の筋肉のまとまりに 0.5（1行で同じまとまりは1回だけ。主のまとまりが2つあれば両方に 1。補助の前腕は腕に足さない：デッドリフトの握りなどで上腕の量が増えて見えないように。主の前腕（ハンマーカールなど）は腕に 1）。筋肉は、保存した筋肉（`exercise.primary_muscles`・`secondary_muscles`）があればそれ、なければ初期の種目の筋肉（部位と補助の部位を変えていなければ）、ほかは部位の名前から決める（胸→大胸筋、背中→広背筋・僧帽筋・腰、上腕二頭筋→上腕二頭筋 など。下の補助の部位も補助の筋肉にする。今までの部位の数え方と同じ数になる）。名前の前後の空白は除く。ウォームアップの印（セットの `warmup`）のついたセットは数えない（印のない記録は本番セット）。筋肉を保存していない種目の補助で効く部位（`exercise.secondary_part_ids`。null なら初期の種目の既定。例：ベンチプレスは上腕三頭筋・肩）は、補助の筋肉にして同じく 0.5 セットずつ足す。そのため `sets`・`previous`・`delta`・`short`・`over` は 0.5 の倍数になることがある（整数のときは整数）。完了の印では絞らず、回数だけのセットも負荷量が 0 のセットも数える。非表示の部位も数える。軸にあたらない名前（首など）と、消えて名前が引けない部位は数えない
- 期間：`from`〜`to` が今の期間（`to` は `end` と今日の早いほう）。`previous_from`〜`previous_to` は、それを `7 × 切り上げ(日数 ÷ 7)` 日前にずらした期間（月曜〜日曜なら前の週、月曜〜今日なら前の週の同じ曜日まで）
- `delta` は `sets − previous`。`trend`（7日以下のときだけ）は目安（10〜20 セット）までの距離が前の期間より小さければ `toward`、大きければ `away`、同じなら `same`
- `band`（目安 `min` 10・`max` 20）、`trend`、`short`（足りない量。`max(0, 10 − sets)`）、`over`（多い量。`max(0, sets − 20)`）は、期間が7日以下のときだけ付く

今週の目標は、アプリの設定（同期の `setting`）から読みます。ID は `weekly_goal_training_days`・`weekly_goal_meal_days`・`weekly_goal_sleep_days`（ほかの設定と同じ snake_case。なければアプリの設定の名前 `weeklyGoalTrainingDays` などを読む）。値は整数の文字列で、0〜7 の整数でなければ null にします。

## アプリと MCP で同じデータを使う

アプリから送られた記録も MCP から書いた記録も、サーバーの同じ「変更の記録」を通り、同じ「今の状態」になります。同じ人かどうかは Cognito の `sub` で決まります。
アプリで記録した筋トレ・体組成（Health Connect から取り込んだ睡眠・心拍・歩数も）は、アプリが同期したあとに MCP から見えます（アプリはログインしているとき、起動・前面に戻ったとき・記録の保存のあとに同期する）。同期の前の記録は見えないので、MCP の筋トレのツールは、応答に `last_app_sync_at`（アプリから最後に同期で受け付けた時刻）を付けています。

同じ記録を両方で変えたときは、項目ごとに次の順で強い方が残ります（[同期の設計](sync-design.md#今の状態への当てはめ)）。

1. 手入力（アプリ・MCP）は、Health Connect などの取り込みより強い
2. 変えた時刻が新しい方（端末の時計が進んでいても、受け付けた時刻で切る）
3. 時刻が同じなら、あとに受け付けた方

違う項目を変えたときは両方が残ります。削除と変更がぶつかったときは削除が勝ちます。

体組成の1日の値（`body_progress`、食事の `goal_progress` の体重）は、項目ごとに、その日の手入力（アプリ・`record_body`・`record_weight`）のいちばん新しい記録を使い、手入力がない項目だけ Health Connect の取り込み（体重計など）を使います。アプリの体組成の画面と同じです（`testdata/training/body.json`）。
