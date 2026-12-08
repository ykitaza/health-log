"""ブラウザに出す画面（同意画面、プライバシーポリシー、エラー画面）。外部の CSS や JS は読み込まない。

見た目はアプリ（apps/karada/theme）と Cognito のマネージドログインのブランディング（cdk/lib/infra-stack.ts）に合わせる。
CSS と JS はページに埋め込み、CSP（CONTENT_SECURITY_POLICY）でその中身のハッシュだけを許す。
"""

import base64
import hashlib
import html

# 同意画面に表示する scope の説明（できるようになること）
SCOPE_DESCRIPTIONS = {
    "meals:read": "食事の記録と目標を読む",
    "meals:write": "食事の記録と目標を書く（追加・修正・削除）",
    "training:read": "筋トレ（種目・重量・回数）と体組成の記録を読む",
    "training:write": "筋トレと体組成の記録を書く（追加・修正・削除）",
    "words:read": "ことば（集めた表現・出会い・振り返り）を読む",
    "words:write": "ことばを書く（拾う・補う・手札の入れ替え・削除）",
    "vision:read": "ひのめ（なりたい場面・小さな一歩・叶った瞬間・言葉の移り変わり）を読む",
    "vision:write": "ひのめに書く（新しい場面と見直した言葉を届ける・叶った瞬間を残す）",
}

# 色・余白・角はアプリ（apps/karada/theme/index.ts）と同じ値。ダークモードだけ（アプリとログイン画面と同じ）。
# 余白は 8px 刻み、画面の左右は 16px、押せるものは 48px 以上。文字は地に対して 4.5:1 以上
STYLE = """
:root {
  color-scheme: dark;
  --space-xs: 4px; --space-s: 8px; --space-m: 12px; --space-l: 16px; --space-xl: 24px; --space-xxl: 32px;
  --bg: #0E1013; --card: #181B20; --input: #22262D; --line: #2C313A; --outline: #6E7580;
  --text: #F3F5F7; --sub: #9AA1AD; --accent: #5BE49B; --on-accent: #08130D;
  --radius-s: 8px; --radius-card: 16px;
  --font: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 16px/24px var(--font); -webkit-text-size-adjust: 100%;
}
main { max-width: 560px; margin-inline: auto; padding: var(--space-l) var(--space-l) var(--space-xxl); }
.brand { display: flex; align-items: center; gap: var(--space-m); min-height: 64px; margin-bottom: var(--space-s); }
.brand svg { width: 40px; height: 40px; border-radius: var(--radius-s); flex: none; }
.logo { margin: 0; font-size: 24px; line-height: 32px; font-weight: 700; }
.brand-sub { margin: 0; font-size: 12px; line-height: 16px; color: var(--sub); }
h1 { margin: var(--space-s) 0 var(--space-l); font-size: 22px; line-height: 28px; font-weight: 700; }
h2 { margin: var(--space-l) 0 var(--space-s); font-size: 14px; line-height: 20px; font-weight: 700; color: var(--accent); }
p, ul { margin: 0 0 var(--space-l); }
ul { padding-left: var(--space-xl); }
li + li { margin-top: var(--space-xs); }
a { color: var(--accent); text-underline-offset: 3px; }
a:focus-visible, button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.card {
  background: var(--card); border-radius: var(--radius-card);
  padding: var(--space-l); margin-bottom: var(--space-l);
}
.card > :last-child { margin-bottom: 0; }
.client-name { margin: 0; font-size: 16px; line-height: 24px; font-weight: 700; overflow-wrap: anywhere; }
.client-host { margin: 0 0 var(--space-m); font: 14px/20px var(--mono); color: var(--sub); overflow-wrap: anywhere; }
.body-m { font-size: 14px; line-height: 20px; }
.card .body-m { margin-bottom: 0; }
.note { font-size: 14px; line-height: 20px; color: var(--sub); }
.switch { display: inline-flex; align-items: center; min-height: 48px; font-size: 14px; font-weight: 700; }
.scopes { list-style: none; padding: 0; margin: 0; }
.scopes li { display: flex; gap: var(--space-m); align-items: flex-start; padding: var(--space-m) 0; margin: 0; }
.scopes li + li { border-top: 1px solid var(--line); }
.scopes li:first-child { padding-top: 0; }
.scopes li:last-child { padding-bottom: 0; }
.scopes svg { width: 20px; height: 20px; flex: none; margin-top: 2px; }
.actions { display: flex; flex-direction: column; gap: var(--space-m); margin-top: var(--space-xl); }
button {
  min-height: 56px; padding: 0 var(--space-xl); border-radius: 999px; width: 100%;
  font: 700 16px/24px var(--font); cursor: pointer;
}
button:disabled { opacity: 0.6; cursor: default; }
.allow { background: var(--accent); color: var(--on-accent); border: 1px solid var(--accent); }
.deny { background: transparent; color: var(--accent); border: 1px solid var(--outline); }
a.button {
  display: flex; align-items: center; justify-content: center; min-height: 56px; padding: 0 var(--space-xl);
  border-radius: 999px; font: 700 16px/24px var(--font); text-decoration: none;
}
@media (min-width: 640px) {
  main { padding-top: var(--space-xxl); }
  .actions { flex-direction: row-reverse; }
  .actions button { width: auto; flex: 1; }
}
"""

# 同意画面：送ったあとにボタンを押せなくする（2回押し対策）。押したボタンの値を送るため、無効にするのは送信の後
SCRIPT = """
for (const form of document.querySelectorAll("form[data-once]")) {
  form.addEventListener("submit", () => {
    for (const b of form.querySelectorAll("button")) setTimeout(() => { b.disabled = true; });
  });
}
"""


def _sha256(text: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode()).digest()).decode() + "'"


# 埋め込んだ CSS と JS だけを許し、ほかは読み込ませない。別のサイトへの埋め込みも断る（frame-ancestors）。
# form-action は付けない（/consent は許可のあと redirect_uri へ 303 で戻すので、ブラウザによっては行き先まで絞られて止まる）
CONTENT_SECURITY_POLICY = "; ".join([
    "default-src 'none'",
    f"style-src {_sha256(STYLE)}",
    f"script-src {_sha256(SCRIPT)}",
    "img-src 'self' data:",
    "base-uri 'none'",
    "frame-ancestors 'none'",
])

# アプリのアイコン（apps/karada/assets/icon-src/icon.svg の写し）。飾りなので読み上げない
ICON = """<svg viewBox="0 0 1024 1024" aria-hidden="true" focusable="false"><rect width="1024" height="1024" \
fill="#F5F2EA"/><g transform="translate(512 512) scale(1) translate(-512 -512)"><path d="M320.6 471.8C299.8 \
505.8 276.4 536.8 250.4 564.8L242 558.8C275.6 508.4 305.6 448.4 332 378.8C339.2 360 346 338 352.4 312.8C358.8 \
287.6 362.8 266.8 364.4 250.4C405.2 264 425.6 273.4 425.6 278.6C425.6 280.2 423.8 281.6 420.2 282.8L408.8 \
286.4C389.6 340 367.8 389 343.4 433.4C353.8 440.6 361.2 446.2 365.6 450.2C370 454.2 372.2 457.4 372.2 \
459.8C372.2 461.8 370.4 463.6 366.8 465.2L358.4 468.8V647C359.2 696.6 360.8 743.6 363.2 788C360 792 355 795.6 \
348.2 798.8C341.4 802.4 334.6 804.2 327.8 804.2C324.2 804.2 321 803 318.2 800.6C315.4 798.2 314 795.4 314 \
792.2C315.6 768.6 317 745.8 318.2 723.8C319.4 701.4 320.2 672.2 320.6 636.2V471.8ZM713.6 383.6C715.2 381.6 717 \
379 719 375.8C721.4 372.2 723.4 369.6 725 368C726.6 366.4 728.2 365.6 729.8 365.6C732.2 365.6 737.4 368.8 745.4 \
375.2C753.4 381.2 760.8 387.8 767.6 395C774.4 401.8 777.8 406.6 777.8 409.4C776.2 415.8 771.2 419 762.8 \
419H606.8C622.4 466.2 647 510.2 680.6 551C714.2 591.4 750.4 622.8 789.2 645.2L788 652.4C773.2 658.8 764 670.8 \
760.4 688.4C723.2 660.8 689.6 623 659.6 575C630 527 607.6 475 592.4 419H591.2V663.8H635L645.8 647.6C647 646 \
648.6 643.8 650.6 641C653 637.8 655 635.4 656.6 633.8C658.2 632.2 659.8 631.4 661.4 631.4C665 631.4 672.8 637.2 \
684.8 648.8C697.2 660 703.4 667.8 703.4 672.2C701.8 678.2 696.6 681.2 687.8 681.2H591.2V717.8L591.8 740C592.2 \
756.4 593 772.2 594.2 787.4C592.6 791.4 588.4 795.2 581.6 798.8C575.2 802.4 568.6 804.2 561.8 804.2C557.8 804.2 \
554.8 803 552.8 800.6C550.8 798.2 549.8 795.4 549.8 792.2C551.4 774.2 552.6 751 553.4 722.6V681.2H520.4C502.4 \
681.6 483.2 684.4 462.8 689.6L447.2 659C467.2 661.4 491.2 663 519.2 663.8H553.4V467.6C533.4 512 508.2 553.2 \
477.8 591.2C447.8 628.8 413.4 661.8 374.6 690.2L366.2 681.8C402.6 649 434.8 609.6 462.8 563.6C491.2 517.2 513.8 \
469 530.6 419H483.2C455.2 419.4 426 422.2 395.6 427.4L380.6 396.8C402.6 399.2 429.2 400.8 460.4 \
401.6H553.4V382.4C553.4 332 550.8 291 545.6 259.4C586 270.6 606.2 279.2 606.2 285.2C606.2 287.2 604.6 289.2 \
601.4 291.2L591.2 297.8V401.6H701.6L713.6 383.6Z" fill="#23211C"/><circle cx="806" cy="782" r="26" \
fill="#1E6B47"/></g></svg>"""

CHECK = """<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" \
fill="none" stroke="#5BE49B" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>"""


def _page(title: str, body: str, product: str = "KARADA") -> str:
    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>{html.escape(title)} - {html.escape(product)}</title>
<style>{STYLE}</style>
</head>
<body>
<main>
<header class="brand">
{ICON}
<div><p class="logo" aria-label="{html.escape(product)}">{html.escape(product)}</p><p class="brand-sub">アカウント連携</p></div>
</header>
{body}
</main>
<script>{SCRIPT}</script>
</body>
</html>"""


def render_consent_page(client_name: str, client_host: str, email: str, scopes: list[str], product: str = "KARADA") -> str:
    """同意画面。product は宛先（リソースサーバー）の製品の名前（KARADA・ことば・ひのめ）で、見出しに出す。"""
    # client_name はクライアントが自由に書ける値なので、必ずエスケープする。偽の名前に備えてドメインも並べて出す
    items = "".join(f"<li>{CHECK}<span>{html.escape(SCOPE_DESCRIPTIONS.get(s, s))}</span></li>" for s in scopes)
    meals = any(s.startswith("meals:") for s in scopes)
    vision = any(s.startswith("vision:") for s in scopes)
    photo_note = (("食事の写真はこのサービスに送られず、保存もしません。" if meals else "")
                  + ("ひのめの写真は端末の中だけに置き、このサービスには送りません（連携アプリが写真を勧めたときは、その写真の URL とクレジットだけを保存します）。"
                     if vision else ""))
    return _page("連携の確認", f"""<h1>連携の確認</h1>
<section class="card">
<p class="client-name">{html.escape(client_name)}</p>
<p class="client-host">{html.escape(client_host)}</p>
<p class="body-m">このアプリが、{html.escape(email)} さんの記録について、次のことをできるようにしたいと求めています。</p>
<a class="switch" href="/switch-account">別のアカウントで入り直す</a>
</section>
<h2>できるようになること</h2>
<section class="card"><ul class="scopes">{items}</ul></section>
<p class="note">心当たりのないアプリなら、許可しないでください。{photo_note}詳しくは<a href="/privacy" target="_blank" rel="noopener">プライバシーポリシー</a>をご覧ください。</p>
<form method="post" action="/consent" class="actions" data-once>
<button name="decision" value="allow" class="allow">許可する</button>
<button name="decision" value="deny" class="deny">やめる</button>
</form>""", product)


def render_privacy_page() -> str:    return _page("プライバシーポリシー", """<h1>プライバシーポリシー</h1>
<p class="note">制定日：2026年10月12日　改定日：2026年12月2日</p>
<p>食事管理（以下「このサービス」）は、OAuth と MCP の仕組みを学ぶために個人が作った勉強用のアプリです。Claude や ChatGPT などのアプリ（以下「連携アプリ」）から、食事記録と筋トレの記録を扱えるようにします。同じログインで使う、言葉を覚えるアプリ「ことば」と、なりたい自分に近づくためのアプリ「ひのめ」（旧称「なりたい自分」）の記録も扱います。</p>

<h2>集める情報</h2>
<ul>
<li>ログインに使うメールアドレスと、利用者を見分ける ID（Amazon Cognito が発行するもの）</li>
<li>連携アプリの名前と URL、許可した操作の種類</li>
<li>食事記録：食べた日・区分・時刻、品目・量・カロリーと栄養素、食事の説明文</li>
<li>目標：方針（増量・減量・維持）、体重、目標体重、1日の目標、食事の傾向、筋トレの日かどうか</li>
<li>体重の記録：日付と体重</li>
<li>筋トレの記録：日付、種目と部位、セットごとの重量・回数・メモ</li>
<li>体組成の記録：日付と測った時刻、体重・体脂肪率、メモ</li>
<li>目標の計算に使う情報：性別、年齢、身長、普段の活動量、筋トレ1回の時間（計算にだけ使い、保存しません）</li>
</ul>

<h2>ことばで集める情報</h2>
<p>「ことば」のアプリと、連携アプリ（Claude・ChatGPT のコネクタ）のどちらから入れたものも、同じ記録として保存します。</p>
<ul>
<li>表現：表現そのもの、読み、出どころ、意味とニュアンス、メモ、使い方、手札に入れたかどうかと、覚える段階・次に聞く日</li>
<li>例文：本人が書いたものと、連携アプリが提案したもの（確かめたか、断ったか）</li>
<li>出会った場所：Audible・紙の本・会話など、本人が足す名前とアイコン</li>
<li>出会い：どこで・いつ出会ったか、前後の文、本や人の名前</li>
<li>タグ：使う場面や気持ちの名前と、表現に付けたタグ（本人が付けたか、連携アプリが付けたか）</li>
<li>使えた記録：実際の会話で使えた日・場面・メモ</li>
<li>聞いた記録：アプリで聞いた日・時間・流した数と、表現ごとの聞いた回数・最後に聞いた時刻</li>
</ul>
<p>連携アプリから入るのは、チャットで本人が言った言葉と、連携アプリがそれをもとに補った内容（意味・例文・タグの案など）です。連携アプリでの扱いは、それぞれのアプリのプライバシーポリシーに従います。</p>

<h2>ひのめで集める情報</h2>
<p>「ひのめ」のアプリと、連携アプリ（Claude・ChatGPT のコネクタ）のどちらから入れたものも、同じ記録として保存します。</p>
<ul>
<li>なりたい場面：場面の文、そのときの周りの反応、なぜ、分野、短い名前、今日のひとつに出さないかどうか</li>
<li>言葉の版：場面の言葉を書いた・書き直した・連携アプリと考えた・見直したときの言葉と、連携アプリの一言、選んだかどうかと選んだ時刻</li>
<li>小さな一歩：一歩の文、開く先（URL・アプリの名前とパッケージ名）、目安の分、最後に「やった」を押した日（回数は残しません）</li>
<li>叶った瞬間：日付と一言</li>
<li>今日のひとつを出すアプリ：アプリの名前とパッケージ名、出し方、出さない時間</li>
<li>写真の情報：大きさと、端末に置いてあること（写真そのものではありません）。インターネットの写真を選んだときは、そのクレジット（撮った人と出どころ）と元のページの URL</li>
<li>届いた写真：連携アプリが場面に合う写真を勧めたときの、画像の URL・クレジット・元のページの URL・一言と、選んだかどうか（画像そのものではありません）</li>
</ul>
<p>場面や叶った瞬間の写真は、端末の中だけに置き、このサービスには送りません。連携アプリにも渡しません。ほかのアプリから「共有」で受け取った画像も、端末の中で縮めて置くだけで、このサービスには送りません。</p>
<p>連携アプリが勧めた写真は、このサービスには URL とクレジットだけを保存し、画像は取りに行きません。画像は、アプリが本人の端末から直接その URL（Unsplash・Wikimedia Commons などの写真のサイト）に取りに行き、端末の中で縮めて置きます。そのため、写真のサイトには、端末の IP アドレスなど、ふつうにウェブの画像を開いたときと同じ情報が届きます。勧められた写真は、本人がアプリで選ぶまで場面の写真を変えません。</p>
<p>今日のひとつを出すために、端末のユーザー補助の機能で、前に出たアプリのパッケージ名だけを受け取ります。画面の中身は読みません。パッケージ名は判定に使ったら捨て、登録したアプリごとの最後に出した日と見始めた時刻だけを端末に残します。これらは端末の外へ送りません。</p>
<p>連携アプリから入るのは、チャットで本人が言った言葉と、連携アプリがそれをもとにまとめた場面の言葉の案です。連携アプリの案は、本人がアプリで選ぶまで場面の言葉を変えません。</p>

<h2>声の読み上げ</h2>
<p>ことばの「聞く」は、表現・読み・説明・使い方・例文を声で読み上げます。</p>
<ul>
<li>既定は、端末の読み上げ機能です。読み上げは端末の中で行い、読み上げる内容はこのサービスにも外にも送られません</li>
<li>設定の「自然な声」をオンにしたときだけ、読み上げる台本（表現・読み・説明・使い方・例文）を、このサービスから Amazon Web Services の音声合成サービス Amazon Polly（東京リージョン）に送り、できた音声を端末に返します。台本と音声は、このサービスには保存しません。端末でも、流している間だけ一時のファイルに置き、流し終えたら消します。オフにすれば送りません</li>
</ul>

<h2>写真の扱い</h2>
<p>食事の写真は、このサービスには送られず、保存もしません。写真の解析は連携アプリが行い、このサービスには解析の結果（品目・量・栄養素・説明文）だけが届きます。連携アプリでの写真の扱いは、それぞれのアプリのプライバシーポリシーに従います。</p>

<h2>使い道</h2>
<p>集めた情報は、本人に記録と集計（1日の合計、目標との差、週のふり返り）を返すためだけに使います。広告には使わず、第三者に提供しません。</p>

<h2>保存する場所と期間</h2>
<ul>
<li>保存する場所：Amazon Web Services の東京リージョン</li>
<li>食事記録・目標・体重・筋トレ・体組成の記録、ことばとひのめの記録：本人が消すまで</li>
<li>ことばのアプリの端末の中の記録：端末に先に保存し、ログインすると同期します。アプリを消すと、端末の分は消えます</li>
<li>連携の途中の情報：最大10分（認可コードは60秒）</li>
<li>連携アプリに渡すアクセストークンの有効期間：5分</li>
<li>連携アプリに渡すリフレッシュトークン（ログインし直さずに連携を続けるためのもの）の有効期間：最後に使ってから30日</li>
</ul>

<h2>記録の削除と連携の解除</h2>
<p>食事記録は、連携アプリから1件ずつ消せます。すべての記録をまとめて消す方法は、今は用意していません。ことばの表現は、アプリの言葉の詳細の「消す」か、連携アプリへの頼みで消せます（消すものを確かめてから消します）。表現を消すと、その出会いと使えた記録も一緒に消えます。出会った場所とタグは、消さずに隠せます。聞いた記録は、表現を消しても残ります。ひのめの場面は、アプリで消せます。場面を消すと、その言葉の版・小さな一歩・叶った瞬間も一緒に消えます。消したくないだけなら「出さない」にできます。連携をやめるときは、連携アプリでログアウトを頼むか、連携アプリの設定からこのサービスを外してください。</p>

<h2>改定</h2>
<p>このポリシーを変えるときは、このページで知らせます。</p>""")


# アプリ（KARADA）の Android のパッケージ名と、独自の URL（apps/karada/app.json の android.package と scheme）
APP_PACKAGE = "com.ykitaza.torelog"
APP_SCHEME = "torelog"


def render_open_app_page(target: str, title: str) -> str:
    """チャット（ChatGPT・Claude）の返事のリンクから、アプリへ戻るための案内（/open/...）。

    チャットのアプリの中のブラウザは torelog:// を開けないので、https のこのページを経由し、
    押したときに Android へ「KARADA を開いて」と頼む（intent://。人が押したときだけ通ることが多いので、自動では飛ばさない）。
    target は呼ぶ側で決まった値（画面の名前と日付）だけにしたもの。記録は読まない
    """
    href = f"intent://{target}#Intent;scheme={APP_SCHEME};package={APP_PACKAGE};end"
    return _page(title, f"""<h1>KARADA に戻る</h1>
<section class="card"><p class="body-m">{html.escape(title)}を、KARADA のアプリで開きます。</p></section>
<div class="actions"><a class="button allow" href="{html.escape(href)}">KARADA で開く</a></div>
<p class="note">押しても開かないときは、このページを Chrome で開いてから押してください。</p>""")


def render_logged_out_page() -> str:
    return _page("ログアウトしました", """<h1>ログアウトしました</h1>
<section class="card"><p>このブラウザのログインを終了しました。
連携アプリ（Claude・ChatGPT）でもう一度使うと、ログイン画面が表示されます。このページは閉じて構いません。</p></section>""")


def render_error_page(description: str) -> str:
    return _page("エラー", f"""<h1>連携を続けられません</h1>
<section class="card"><p>{html.escape(description)}</p></section>""")
