"""なりたい自分の MCP のツールを、通信を通さずに呼んで確かめる（ツールごとの動き、上限、届いた版の決まり）。"""

import asyncio
import re
import uuid

import anyio

from sync.model import Change
from vision.presentation.mcp_tools import INSTRUCTIONS

ALL_TOOLS = {"list_aspirations", "get_aspiration", "add_aspiration", "update_aspiration", "add_realized_moment", "suggest_photo", "logout"}
SCENE = "職場で新しく知ったことを話したら、『それ詳しく』と頼られている"


def add(call, text=SCENE, **kw):
    return call("add_aspiration", text=text, **kw)


def app_change(engine, entity_type, entity_id, op, fields=None):
    engine.append("alice", [Change(str(uuid.uuid4()), entity_type, entity_id, None, op, fields,
                                   "2026-12-01T12:30:00.000Z", "app")])


def test_ツールの一覧(call):
    from mcp_connector.tools import register_connector_tools

    register_connector_tools(call.mcp, session=None)
    assert {t.name for t in asyncio.run(call.mcp.list_tools())} == ALL_TOOLS


def test_消すツールは置かない(call):
    """場面・叶った瞬間を消すのはアプリで本人が確かめてからだけ（AI の取り違えで記録を消さないように）。"""
    names = {t.name for t in asyncio.run(call.mcp.list_tools())}
    assert not any(word in n for n in names for word in ("delete", "remove", "hide"))


def test_サーバーの説明にあるツールは全部ある():
    named = set(re.findall(r"\b([a-z]+(?:_[a-z]+)+)\b", INSTRUCTIONS)) - {"last_app_sync_at"}
    assert named <= ALL_TOOLS, named - ALL_TOOLS
    assert {"list_aspirations", "add_aspiration", "update_aspiration", "get_aspiration", "add_realized_moment"} <= named


def test_読む書くツールの注釈(call):
    tools = {t.name: t for t in asyncio.run(call.mcp.list_tools())}
    for name in ("list_aspirations", "get_aspiration"):
        assert tools[name].annotations.read_only_hint is True
    for name in ("add_aspiration", "update_aspiration", "add_realized_moment", "suggest_photo"):
        assert tools[name].annotations.read_only_hint is False and tools[name].annotations.destructive_hint is False


# --- 考える（add_aspiration） ---


def test_考えた場面は届いた版と一緒に作り_一覧に出る(call):
    r = add(call, why="自信を持ちたい", category="work", short_name="それ詳しく",
            steps=[{"text": "気になった技術記事を1本読む", "target_url": "https://zenn.dev/", "target_label": "Zenn のトレンド"},
                   {"text": "メモを1つ書く", "target_package": "com.google.android.keep", "minutes": 3},
                   {"text": "朝会で一言話す"}])
    assert r["status"] == "proposed" and "アプリに戻ると" in r["message"] and "last_app_sync_at" in r
    a = r["aspiration"]
    assert (a["text"], a["short_name"], a["category"], a["origin"], a["hidden"]) == (SCENE, "それ詳しく", "work", "claude", False)
    assert a["has_proposed"] and a["last_version"] is None and not a["realized"] and not a["has_photo"]
    assert a["steps"] == ["気になった技術記事を1本読む", "メモを1つ書く", "朝会で一言話す"]

    listed = call("list_aspirations")
    assert [x["id"] for x in listed["aspirations"]] == [a["id"]]
    assert listed["categories"] == {"work": 1, "family": 0, "friends": 0, "solo": 0, "other": 0, "none": 0}

    got = call("get_aspiration", id=a["id"])
    assert got["why"] == "自信を持ちたい" and got["history"] == []
    (proposed,) = got["proposed"]
    assert (proposed["kind"], proposed["status"], proposed["text"], proposed["on"]) == (
        "claude_drafted", "proposed", SCENE, "2026-12-01")
    assert [(s["target_kind"], s["target_url"], s["target_package"], s["minutes"]) for s in got["steps"]] == [
        ("url", "https://zenn.dev/", None, 5), ("app", None, "com.google.android.keep", 3), ("none", None, None, 5)]


def test_一歩は3つまで_URL_は_https_かアプリのリンク(call):
    assert "steps" in call.error("add_aspiration", text=SCENE, steps=[{"text": f"一歩{i}"} for i in range(4)])
    assert "https" in call.error("add_aspiration", text=SCENE, steps=[{"text": "x", "target_url": "http://example.com"}])
    assert "https" in call.error("add_aspiration", text=SCENE, steps=[{"text": "x", "target_url": "javascript:alert(1)"}])
    assert call("list_aspirations")["aspirations"] == []


def test_そのときの自分とそのためにすることを一緒に作る(call, engine):
    r = add(call, self_image="読んだ本を自分の言葉で話せる", practices=[
        {"text": "月に2冊読む", "first_step": {"text": "読みたい本を1冊選ぶ", "target_url": "https://www.amazon.co.jp/",
                                         "target_label": "Amazon"}},
        {"text": "読んだら3行メモを残す", "first_step": {"text": "Keep に3行書く", "target_package": "com.google.android.keep"}},
        {"text": "人に話してみる"}])
    a = r["aspiration"]
    assert a["self_image"] == "読んだ本を自分の言葉で話せる"
    assert a["practices"] == ["月に2冊読む", "読んだら3行メモを残す", "人に話してみる"] and a["steps"] == []
    got = call("get_aspiration", id=a["id"])
    assert got["self_image"] == "読んだ本を自分の言葉で話せる" and got["steps"] == []
    assert [(p["text"], p["first_step"] and p["first_step"]["text"]) for p in got["practices"]] == [
        ("月に2冊読む", "読みたい本を1冊選ぶ"), ("読んだら3行メモを残す", "Keep に3行書く"), ("人に話してみる", None)]
    first = got["practices"][0]["first_step"]
    assert (first["target_kind"], first["target_url"], first["minutes"]) == ("url", "https://www.amazon.co.jp/", 5)
    assert got["practices"][1]["first_step"]["target_kind"] == "app"
    (proposed,) = got["proposed"]  # 届いた場面のシートで、することの案も見せる
    assert proposed["self_image"] == "読んだ本を自分の言葉で話せる"
    assert [p["text"] for p in proposed["practices"]] == ["月に2冊読む", "読んだら3行メモを残す", "人に話してみる"]
    assert proposed["practices"][2]["first_step"] is None
    # 一歩は することの ID を指す
    practice_ids = {d.entity_id for d in engine.docs_of_type("alice", "practice")}
    step_practices = {d.own.values.get("practice_id") for d in engine.docs_of_type("alice", "small_step")}
    assert step_practices <= practice_ids and len(step_practices) == 2


def test_することは5つまで_最初の一歩も同じ決まり(call):
    assert "practices" in call.error("add_aspiration", text=SCENE, practices=[{"text": f"する{i}"} for i in range(6)])
    assert "https" in call.error("add_aspiration", text=SCENE,
                                 practices=[{"text": "x", "first_step": {"text": "y", "target_url": "http://example.com"}}])
    assert "空白" in call.error("add_aspiration", text=SCENE, practices=[{"text": "  "}])
    assert call.error("add_aspiration", text=SCENE, practices=[{"text": "x" * 101}])
    assert call.error("add_aspiration", text=SCENE, self_image="x" * 201)
    assert call("list_aspirations")["aspirations"] == []


def test_場面の文は空白だけにできない(call):
    assert "空白" in call.error("add_aspiration", text="   ")


def test_場面は1人100件まで(call, engine):
    for _ in range(100):
        app_change(engine, "aspiration", str(uuid.uuid4()), "create", {"text": "x", "origin": "user"})
    assert "100 件まで" in call.error("add_aspiration", text=SCENE)


def test_ほかの人の場面は見えない(call):
    a = add(call)["aspiration"]
    call.login("bob")
    assert call("list_aspirations")["aspirations"] == []
    assert "見つかりません" in call.error("get_aspiration", id=a["id"])


def test_scope_が足りなければ断る(call):
    call.login("alice", ["vision:read"])
    assert "vision:write" in call.error("add_aspiration", text=SCENE)
    call.login("alice", ["vision:write"])
    assert "vision:read" in call.error("list_aspirations")


# --- 読む ---


def test_出さない場面は_include_hidden_のときだけ_分野の件数は出す場面だけ(call, engine, clock):
    shown = add(call, category="family")["aspiration"]
    clock.advance(hours=0.25)  # アプリの変更（12:30Z）より前に作る（後勝ちで負けないように）
    hidden = add(call, text="ひとりで山に登っている", category="solo")["aspiration"]
    app_change(engine, "aspiration", hidden["id"], "update", {"hidden": True})
    listed = call("list_aspirations")
    assert [x["id"] for x in listed["aspirations"]] == [shown["id"]]
    assert listed["categories"]["family"] == 1 and listed["categories"]["solo"] == 0
    assert [x["id"] for x in call("list_aspirations", include_hidden=True)["aspirations"]] == [hidden["id"], shown["id"]]


def test_選んだものだけを読む_言葉の移り変わりはこの言葉にした版(call, engine):
    a = add(call, why="なぜ")["aspiration"]
    version = call("get_aspiration", id=a["id"])["proposed"][0]
    app_change(engine, "aspiration_version", version["id"], "update",
               {"status": "adopted", "decided_at": "2026-12-01T12:30:00.000Z"})
    got = call("get_aspiration", id=a["id"], include=["history"])
    assert set(got) == {"id", "category", "origin", "hidden", "has_photo", "history", "proposed", "photo_proposed",
                        "last_app_sync_at"}
    assert [(h["kind"], h["status"], h["decided_at"]) for h in got["history"]] == [
        ("claude_drafted", "adopted", "2026-12-01T21:30:00+09:00")]
    assert got["proposed"] == []
    only_words = call("get_aspiration", id=a["id"], include=["words"])
    assert only_words["text"] == SCENE and "why" not in only_words and "steps" not in only_words
    listed = call("list_aspirations")["aspirations"][0]
    assert listed["last_version"] == {"kind": "claude_drafted", "on": "2026-12-01"} and not listed["has_proposed"]


def test_叶った瞬間は新しい20件(call):
    a = add(call)["aspiration"]
    for day in range(1, 23):
        call("add_realized_moment", aspiration_id=a["id"], happened_on=f"2026-11-{day:02d}")
    got = call("get_aspiration", id=a["id"], include=["moments"])
    assert len(got["moments"]) == 20 and got["more_moments"]
    assert got["moments"][0]["happened_on"] == "2026-11-22" and got["moments"][-1]["happened_on"] == "2026-11-03"


# --- 見直す（update_aspiration） ---


def test_見直した言葉は届いた版で_場面の言葉は変えない(call):
    a = add(call, reaction="「それ詳しく」と言われる", short_name="頼られる")["aspiration"]
    r = call("update_aspiration", id=a["id"], text="朝会で話したら『それ詳しく』と頼られている", note="場面を朝会にした")
    assert r["status"] == "proposed" and r["current"]["text"] == SCENE
    v = r["version"]
    assert (v["kind"], v["status"], v["note"]) == ("claude_reviewed", "proposed", "場面を朝会にした")
    assert (v["text"], v["reaction"], v["short_name"]) == (
        "朝会で話したら『それ詳しく』と頼られている", "「それ詳しく」と言われる", "頼られる")  # 省いた項目はいまのまま
    got = call("get_aspiration", id=a["id"])
    assert got["text"] == SCENE and len(got["proposed"]) == 2


def test_見直した言葉がいまと同じなら届けない(call):
    a = add(call)["aspiration"]
    assert "同じ" in call.error("update_aspiration", id=a["id"], text=SCENE)
    assert "見つかりません" in call.error("update_aspiration", id=str(uuid.uuid4()), text="x")


def test_することだけの見直しも届けられ_省けばすることは変えない(call):
    a = add(call, self_image="本の話ができる", practices=[{"text": "月に2冊読む", "first_step": {"text": "本を1冊選ぶ"}}])["aspiration"]
    current = [{"text": "月に2冊読む", "first_step": {"text": "本を1冊選ぶ"}}]
    assert "同じ" in call.error("update_aspiration", id=a["id"], practices=current)
    r = call("update_aspiration", id=a["id"], practices=[*current, {"text": "読んだら3行メモを残す"}])
    v = r["version"]
    assert v["text"] == SCENE and v["self_image"] == "本の話ができる"
    assert [p["text"] for p in v["practices"]] == ["月に2冊読む", "読んだら3行メモを残す"]
    assert v["practices"][0]["first_step"]["text"] == "本を1冊選ぶ"
    assert [p["text"] for p in r["current"]["practices"]] == ["月に2冊読む"]
    words_only = call("update_aspiration", id=a["id"], self_image="読んだ本を自分の言葉で話せる")["version"]
    assert words_only["practices"] is None and words_only["self_image"] == "読んだ本を自分の言葉で話せる"
    emptied = call("update_aspiration", id=a["id"], practices=[])["version"]
    assert emptied["practices"] == []
    assert "practices" in call.error("update_aspiration", id=a["id"], practices=[{"text": f"する{i}"} for i in range(6)])
    # アプリのすることは、本人が選ぶまで変わらない
    got = call("get_aspiration", id=a["id"])
    assert [p["text"] for p in got["practices"]] == ["月に2冊読む"] and got["self_image"] == "本の話ができる"


def test_版は場面に50件まで(call):
    a = add(call)["aspiration"]  # 版が1件
    for i in range(49):
        call("update_aspiration", id=a["id"], text=f"見直し{i}")
    assert "50 件まで" in call.error("update_aspiration", id=a["id"], text="もう1つ")


# --- 叶った瞬間（add_realized_moment） ---


def test_叶った瞬間は確認なしで残り_初めてかを返す(call, clock):
    a = add(call)["aspiration"]
    r = call("add_realized_moment", aspiration_id=a["id"], note="朝会で質問された")
    assert r["status"] == "recorded" and r["first_moment"]
    assert r["moment"]["happened_on"] == "2026-12-01" and r["aspiration"]["text"] == SCENE
    clock.advance(hours=6)  # 12/02 03:00 はまだ 12/01
    again = call("add_realized_moment", aspiration_id=a["id"])
    assert not again["first_moment"] and again["moment"]["happened_on"] == "2026-12-01"
    assert call("list_aspirations")["aspirations"][0]["realized"]


def test_叶った日は今日まで(call):
    a = add(call)["aspiration"]
    assert "今日" in call.error("add_realized_moment", aspiration_id=a["id"], happened_on="2026-12-02")
    assert "見つかりません" in call.error("add_realized_moment", aspiration_id=str(uuid.uuid4()))


def test_叶った瞬間は場面に200件まで(call, engine):
    a = add(call)["aspiration"]
    for _ in range(200):
        app_change(engine, "realized_moment", str(uuid.uuid4()), "create",
                   {"aspiration_id": a["id"], "happened_on": "2026-11-30"})
    assert "200 件まで" in call.error("add_realized_moment", aspiration_id=a["id"])


def test_アプリで消した場面には残せない(call, engine):
    a = add(call)["aspiration"]
    app_change(engine, "aspiration", a["id"], "delete")
    assert "見つかりません" in call.error("add_realized_moment", aspiration_id=a["id"])


def test_最後の同期の時刻は日本時間(call, engine, service):
    assert call("list_aspirations")["last_app_sync_at"] is None
    app_change(engine, "aspiration", str(uuid.uuid4()), "create", {"text": "x", "origin": "user"})
    at = anyio.run(service.last_app_sync_at, "alice")
    assert at is not None and at.endswith("+09:00") and call("list_aspirations")["last_app_sync_at"] == at

# --- 写真を届ける（suggest_photo） ---

PHOTO = "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1600&q=80"
PAGE = "https://unsplash.com/photos/a-person-walking-NiTlld3xoqc"


def test_写真の案は届いた写真として残り_場面の写真は変えない(call, engine):
    a = add(call)["aspiration"]
    r = call("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="  Photo by Annie Spratt\non Unsplash ",
             source_page_url=PAGE, note="朝の光が合いそう")
    assert r["status"] == "proposed" and r["message"] == "アプリに戻ると、この写真にするか選べます" and "last_app_sync_at" in r
    p = r["proposal"]
    assert (p["image_url"], p["credit"], p["source_page_url"], p["note"], p["status"], p["on"]) == (
        PHOTO, "Photo by Annie Spratt on Unsplash", PAGE, "朝の光が合いそう", "proposed", "2026-12-01")
    assert r["aspiration"] == {"id": a["id"], "short_name": None, "text": SCENE, "has_photo": False}
    listed = call("list_aspirations")["aspirations"][0]
    assert listed["has_photo_proposal"] is True and listed["has_photo"] is False
    got = call("get_aspiration", id=a["id"], include=["history"])
    assert [x["id"] for x in got["photo_proposed"]] == [p["id"]]
    # 場面の写真（photo_id）は書かない。届いた写真の変更は MCP の1件だけ
    state = engine.docs_of_type("alice", "aspiration")[0].own
    assert "photo_id" not in state.values or state.values["photo_id"] is None
    (doc,) = engine.docs_of_type("alice", "photo_proposal")
    assert doc.own.values["aspiration_id"] == a["id"]

    # アプリで選ぶと、届いた写真ではなくなる
    app_change(engine, "photo_proposal", p["id"], "update", {"status": "adopted", "decided_at": "2026-12-01T12:40:00.000Z"})
    assert call("list_aspirations")["aspirations"][0]["has_photo_proposal"] is False
    assert call("get_aspiration", id=a["id"], include=["history"])["photo_proposed"] == []


def test_写真の_URL_は_https_だけで_取りに行かない(call, monkeypatch):
    import socket
    import urllib.request

    def no_network(*args, **kwargs):
        raise AssertionError("サーバーは写真の URL を取りに行かない")

    monkeypatch.setattr(socket, "getaddrinfo", no_network)
    monkeypatch.setattr(urllib.request, "urlopen", no_network)
    a = add(call)["aspiration"]
    ok = call("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")
    assert ok["status"] == "proposed" and ok["proposal"]["source_page_url"] is None and ok["proposal"]["note"] is None
    for bad in ("http://images.unsplash.com/a.jpg", "https://user:pass@images.unsplash.com/a.jpg", "https://127.0.0.1/a.jpg",
                "https://169.254.169.254/latest/meta-data", "https://localhost/a.jpg", "https://[::1]/a.jpg",
                "https://images.unsplash.com:8443/a.jpg", "file:///etc/passwd", "javascript:alert(1)",
                "data:image/png;base64,AAAA", "https://printer.local/a.jpg"):
        assert "URL" in call.error("suggest_photo", aspiration_id=a["id"], image_url=bad, credit="x"), bad
    assert "URL" in call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="x",
                               source_page_url="http://unsplash.com/photos/x")
    assert call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO + "a" * 2000, credit="x")
    assert call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="x" * 201)
    assert call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="   ")
    assert call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="x", note="x" * 301)
    assert len(call("get_aspiration", id=a["id"], include=["history"])["photo_proposed"]) == 1


def test_ほかの人の場面には写真を届けられない(call, engine):
    a = add(call)["aspiration"]
    call.login("bob")
    assert "見つかりません" in call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")
    assert engine.docs_of_type("alice", "photo_proposal") == [] and engine.docs_of_type("bob", "photo_proposal") == []
    call.login("alice", ["vision:read"])
    assert "vision:write" in call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")


def test_消した場面には写真を届けられない_届いた写真は場面と一緒に読まない(call, engine):
    a = add(call)["aspiration"]
    call("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")
    app_change(engine, "aspiration", a["id"], "delete")
    assert "見つかりません" in call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")


def test_届いた写真は1つの場面に50件まで(call):
    a = add(call)["aspiration"]
    for i in range(50):
        call("suggest_photo", aspiration_id=a["id"], image_url=f"{PHOTO}&n={i}", credit="Unsplash")
    assert "50" in call.error("suggest_photo", aspiration_id=a["id"], image_url=PHOTO, credit="Unsplash")
