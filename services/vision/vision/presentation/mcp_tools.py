"""MCP の入口（なりたい自分のツール）。ツールの説明文は Claude（ChatGPT）への指示を兼ねる。

ここはツールを登録するだけで、サーバー（MCPServer）と認証は作らない（組み立ては3つのアプリをまとめた MCP の services/hub）。
scope は vision:read・vision:write。まとめた MCP は、ひのめのツールを呼ぶたびに両方があるかを確かめ（hub/aggregate.py）、ツールでももう一度確かめる。
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import date
from typing import Literal

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import ToolAnnotations
from pydantic import BaseModel, Field

from vision.application import service as svc
from vision.application.service import VisionService
from vision.domain import model as m
from vision.domain.errors import VisionError
from vision.domain.photo_url import MAX_URL
from vision.infrastructure.sync_entities import url_allowed

READ_SCOPE, WRITE_SCOPE = "vision:read", "vision:write"

# サーバーの説明（docs/vision-design.md の「サーバーの説明（instructions）」のまま）
INSTRUCTIONS = """ひのめ（vision）：本人の「なりたい場面」を、写真つきの具体的な場面として書き溜めるアプリのサーバー。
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
アプリで書いた分は同期するまで見えない。見当たらないと言われたら、アプリを開いて同期してもらうよう伝える。"""

READ = ToolAnnotations(read_only_hint=True)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False)

OWN_WORDS = "本人の言葉をなるべくそのまま。言っていなければ省く（推測で埋めない）"
Category = Literal["work", "family", "friends", "solo", "other"]
Include = Literal["words", "why", "steps", "moments", "history"]
PRACTICE_NOTE = ("そのためにすること（続ける練習や学ぶこと。3つまでが目安、5つまで）。それぞれに最初の一歩（5分でできること）を付けられる。"
                 "回数・期限・進み具合は付けない")


# --- 入力の型。SDK がここから JSON Schema を作り、AI に見せる ---


class StepItem(BaseModel):
    text: str = Field(min_length=1, max_length=m.MAX_STEP_TEXT,
                      description="5分でできる小さな一歩（「気になった技術記事を1本読む」）")
    target_url: str = Field("", max_length=m.MAX_URL,
                            description="開く先の URL（https か、アプリのリンク）。なければ省く")
    target_package: str = Field("", max_length=m.MAX_PACKAGE,
                                description="開く先の Android のアプリのパッケージ名（com.google.android.keep など）。分かるときだけ")
    target_label: str = Field("", max_length=m.MAX_TARGET_LABEL, description="開く先の表示名（「Zenn のトレンド」）")
    minutes: int = Field(m.DEFAULT_MINUTES, ge=m.MIN_MINUTES, le=m.MAX_MINUTES, description="目安の分（既定5）")


class PracticeItem(BaseModel):
    text: str = Field(min_length=1, max_length=m.MAX_PRACTICE_TEXT,
                      description="そのためにすること（「月に2冊読む」「読んだら3行メモを残す」）。続けることで、終わらせるタスクではない")
    first_step: StepItem | None = Field(None, description="最初の一歩（5分でできること）。なければ省く")


def _step_input(item: StepItem) -> svc.StepInput:
    if item.target_url and not url_allowed(item.target_url):
        raise ToolError("開く先の URL は https か、アプリのリンクにしてください")
    if not item.text.strip():
        raise ToolError("一歩の文を空白だけにはできません")
    return svc.StepInput(item.text, item.target_url, item.target_package, item.target_label, item.minutes)


def _practice_input(item: PracticeItem) -> svc.PracticeInput:
    if not item.text.strip():
        raise ToolError("そのためにすることの文を空白だけにはできません")
    return svc.PracticeInput(item.text, _step_input(item.first_step) if item.first_step else None)


@contextmanager
def vision_errors():
    try:
        yield
    except VisionError as e:
        raise ToolError(str(e)) from e


def register_vision_tools(mcp: MCPServer, service: VisionService) -> None:
    """ひのめのツールを mcp に登録する。"""

    def subject(scope: str) -> str:
        token = get_access_token()
        if token is None or scope not in token.scopes:
            what = "読む" if scope == READ_SCOPE else "書く"
            raise ToolError(f"ひのめの記録を{what}許可（{scope}）がありません。コネクタの連携をいったん解除してつなぎ直し、"
                            "同意画面で許可するよう利用者に伝えてください。")
        return token.subject

    async def synced(sub: str, view: dict) -> dict:
        return {**view, "last_app_sync_at": await service.last_app_sync_at(sub)}

    @mcp.tool(annotations=READ)
    async def list_aspirations(
        include_hidden: bool = Field(False, description="「出さない」にした場面も入れるとき true"),
    ) -> dict:
        """なりたい場面の一覧（新しい順）と、分野ごとの件数を読む。

        場面ごとに ID・短い名前・場面の文・分野・写真があるか・叶った瞬間があるか（realized）・そのときの自分（self_image）・
        そのためにすることの文（practices）・すぐできる一歩の文（steps。することに付けない、前からある一歩）・
        最後にこの言葉にした版の種類と日（last_version）・本人がまだ選んでいない届いた版があるか（has_proposed）・
        まだ選んでいない届いた写真があるか（has_photo_proposal）を返す。
        件数や回数で評価しない（返事でも数えて比べない）。
        """
        sub = subject(READ_SCOPE)
        return await synced(sub, await service.list_aspirations(sub, include_hidden))

    @mcp.tool(annotations=READ)
    async def get_aspiration(
        id: str = Field(description="場面の ID（list_aspirations か、頼みの文にあるもの）"),
        include: list[Include] = Field(list(svc.INCLUDE_ALL), min_length=1,
                                       description="読むもの。words（場面の言葉・反応・短い名前・そのときの自分）・why（なぜ）・"
                                                   "steps（そのためにすることと最初の一歩・すぐできる一歩）・"
                                                   "moments（叶った瞬間。新しい20件）・history（言葉の移り変わりと届いた版）。"
                                                   "頼みの文で渡すものが決まっていれば、それだけにする"),
    ) -> dict:
        """場面を1つ、選んだものだけ読む（見直すとき）。"""
        sub = subject(READ_SCOPE)
        with vision_errors():
            return await synced(sub, await service.get_aspiration(sub, id, tuple(dict.fromkeys(include))))

    @mcp.tool(annotations=WRITE)
    async def add_aspiration(
        text: str = Field(min_length=1, max_length=m.MAX_TEXT,
                          description="場面の文。いつ・どこで・だれと・どんな言葉をかけられるかが目に浮かぶように"),
        reaction: str = Field("", max_length=m.MAX_REACTION, description="そのときの周りの反応。" + OWN_WORDS),
        why: str = Field("", max_length=m.MAX_WHY, description="なぜそうなりたいか。" + OWN_WORDS),
        category: Category | None = Field(None, description="分野（work 仕事・family 家族・friends 友人・solo ひとり・other その他）。"
                                                            "本人が言わなければ案を付けてよい（下書きで見せる）"),
        short_name: str = Field("", max_length=m.MAX_SHORT_NAME,
                                description="短い名前（一覧に出る。本人が言わなければ案を付けてよい）"),
        self_image: str = Field("", max_length=m.MAX_SELF_IMAGE,
                                description="そのときの自分。その場面でできること・どんな人か（「読んだ本を自分の言葉で話せる」）"),
        practices: list[PracticeItem] = Field([], max_length=m.MAX_PRACTICES, description=PRACTICE_NOTE),
        steps: list[StepItem] = Field([], max_length=m.MAX_STEPS,
                                      description="すぐできる一歩（することに付けない一歩。3つまで）。ふつうは practices の first_step を使い、省く"),
    ) -> dict:
        """新しい場面を「届いた」として保存する。下書き（場面の文・なぜ・そのときの自分・そのためにすることと最初の一歩・分野・短い名前）を見せ、了承を得てから呼ぶ。

        場面と、Claude と考えた版（届いた）を一緒に作る。アプリで本人が「この言葉にする」か「今のままにする」を選ぶ。
        保存したら「アプリに戻ると、この場面にするか選べます」と伝える。写真はここでは付けない（保存したあと suggest_photo で届けられる）。
        """
        sub = subject(WRITE_SCOPE)
        item = svc.AspirationInput(m.Words(text, reaction, why, short_name, self_image),
                                   m.Category(category) if category else None,
                                   tuple(_step_input(s) for s in steps), tuple(_practice_input(p) for p in practices))
        with vision_errors():
            return await synced(sub, await service.add_aspiration(sub, item))

    @mcp.tool(annotations=WRITE)
    async def update_aspiration(
        id: str = Field(description="見直す場面の ID"),
        text: str | None = Field(None, min_length=1, max_length=m.MAX_TEXT, description="見直した場面の文。変えなければ省く"),
        reaction: str | None = Field(None, max_length=m.MAX_REACTION, description="見直した反応。変えなければ省く"),
        why: str | None = Field(None, max_length=m.MAX_WHY, description="見直したなぜ。変えなければ省く"),
        short_name: str | None = Field(None, max_length=m.MAX_SHORT_NAME, description="短い名前。変えなければ省く"),
        self_image: str | None = Field(None, max_length=m.MAX_SELF_IMAGE, description="見直したそのときの自分。変えなければ省く"),
        practices: list[PracticeItem] | None = Field(
            None, max_length=m.MAX_PRACTICES,
            description="見直したそのためにすること（全部を並べる。いまのものも残すなら入れる）。変えなければ省く。" + PRACTICE_NOTE),
        note: str = Field("", max_length=m.MAX_NOTE, description="どこをなぜ変えたかの一言（任意）"),
    ) -> dict:
        """見直した言葉（とそのためにすること）を「届いた」版として届ける。いまのものと見直したものを並べて見せ、了承を得てから呼ぶ。

        場面の言葉とすることは変わらない（本人がアプリで、いまのものと比べて選ぶ）。省いた項目はいまのまま写す。
        届けたら「アプリに戻ると、いまの言葉と比べて選べます」と伝える。
        """
        sub = subject(WRITE_SCOPE)
        practice_inputs = tuple(_practice_input(p) for p in practices) if practices is not None else None
        with vision_errors():
            return await synced(sub, await service.update_aspiration(
                sub, id, svc.WordsEdit(text, reaction, why, short_name, self_image), note, practice_inputs))

    @mcp.tool(annotations=WRITE)
    async def add_realized_moment(
        aspiration_id: str = Field(description="叶った場面の ID（list_aspirations で確かめる）"),
        happened_on: date | None = Field(None, description="叶った日（YYYY-MM-DD）。省くと今日（日本時間の午前4時で区切る）"),
        note: str = Field("", max_length=m.MAX_NOTE, description="一言。本人の言葉のまま"),
    ) -> dict:
        """叶った瞬間を残す（確認なしで呼んでよい。どの場面か迷うときだけ聞く）。

        アプリでは、初めて叶った場面の写真に落款が押される（first_moment）。大げさに祝わず、一言で喜ぶ。
        """
        sub = subject(WRITE_SCOPE)
        with vision_errors():
            return await synced(sub, await service.add_realized_moment(sub, aspiration_id, happened_on, note))

    @mcp.tool(annotations=WRITE)
    async def suggest_photo(
        aspiration_id: str = Field(description="写真を届ける場面の ID（list_aspirations で確かめる）"),
        image_url: str = Field(min_length=1, max_length=MAX_URL,
                               description="画像そのものの URL（https。images.unsplash.com・images.pexels.com・upload.wikimedia.org など"
                                           "の JPEG・PNG・WebP）。ページの URL ではなく画像の URL。生成した画像は渡せない"),
        credit: str = Field(min_length=1, max_length=m.MAX_CREDIT,
                            description="クレジット。撮った人と出どころ（「Photo by 山田花子 on Unsplash」「Jane Doe / Wikimedia Commons, CC BY-SA 4.0」）"),
        source_page_url: str = Field("", max_length=MAX_URL,
                                     description="写真のページの URL（https。Unsplash の写真のページなど）。ライセンスの確かめに使う"),
        note: str = Field("", max_length=m.MAX_NOTE, description="なぜこの写真にしたかの一言（任意）"),
    ) -> dict:
        """場面に合う写真の案を「届いた」として届ける。候補（画像とクレジット）を見せ、了承を得てから呼ぶ。

        自由に使えるライセンスのサイト（Unsplash・Pexels・Openverse・Wikimedia Commons）の写真にし、クレジットを必ず付ける。
        サーバーは URL とクレジットだけを残し、画像は取りに行かない（アプリが本人の端末で読み、本人が選ぶまで場面の写真は変わらない）。
        https の URL だけ（ユーザー名やパスワード入り・IP アドレス・内向きのホストは断る）。
        届けたら「アプリに戻ると、この写真にするか選べます」と伝える。生成した画像は「共有」→「ひのめ」で渡すよう伝える。
        """
        sub = subject(WRITE_SCOPE)
        with vision_errors():
            return await synced(sub, await service.suggest_photo(
                sub, aspiration_id, svc.PhotoSuggestion(image_url, credit, source_page_url, note)))
