"""3つのアプリをまとめた MCP サーバーを HTTP で通しで確かめる。

- ツールの名前（頭・使える文字・長さ・logout は1つ）と、サーバーの説明（各アプリの決まりはそのまま、ツールの名前だけ頭付き）
- 認証・宛先（aud）・RFC 9728 の文書・JWKS が取れないときの 503・subscriptions/listen はすぐに断る（#430 と同じ）
- ツールごとの scope（アプリの MCP が接続で求めるもの）。たとえば vision:write のないトークンは hinome_ のツールを使えない
- 利用者ごとのデータ（ほかの利用者の記録は読めない）
"""

import json
import re
import time
from datetime import date, datetime

import anyio
import httpx2
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm
from mcp.client import Client
from mcp.client.streamable_http import streamable_http_client
from mcp.server.mcpserver import MCPServer

import hub_main
from connector import karada
from hub import server as hub_server
from hub.aggregate import TOOL_NAME, rename
from mcp_connector.access_token_verifier import AuthzApiTokenVerifier, JwksUnavailableError
from mcp_connector.testing import modern_request, post_once
from vision.domain.day import JST
from vision.main import create_engine as vision_engine
from vision.main import create_service as vision_service
from vision.presentation import mcp_tools as vision_tools
from words.main import create_engine as words_engine
from words.main import create_service as words_service
from words.presentation import mcp_tools as words_tools

ISSUER = "https://authz.example"
RESOURCE = "http://127.0.0.1:8004/mcp"
KARADA = "https://karada.example/mcp"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
KARADA_SCOPES = "meals:read meals:write training:read training:write"
ALL_SCOPES = f"{KARADA_SCOPES} words:read words:write vision:read vision:write"
TODAY = date(2026, 12, 2)
PREFIXES = ("karada_", "kotoba_", "hinome_")


async def jwks() -> dict:
    return {"keys": [{**RSAAlgorithm.to_jwk(KEY.public_key(), as_dict=True), "kid": "k", "alg": "RS256"}]}


def token(aud=RESOURCE, scope=ALL_SCOPES, sub="alice"):
    now = int(time.time())
    return jwt.encode({"iss": ISSUER, "sub": sub, "aud": aud, "client_id": "https://claude.ai/oauth/mcp-oauth-client-metadata",
                       "scope": scope, "iat": now, "exp": now + 300}, KEY, algorithm="RS256",
                      headers={"kid": "k", "typ": "at+jwt"})


class FakeSession:
    def __init__(self):
        self.revoked = []

    async def revoke(self, access_token, client_id):
        self.revoked.append(client_id)

    def logout_url(self):
        return f"{ISSUER}/logout"


def clock() -> datetime:
    return datetime(2026, 12, 2, 21, 0, tzinfo=JST)


def make_server(verifier=None, session=None):
    return hub_server.create_server(
        hub_main.create_karada_engine(None),
        words_service(words_engine(None), clock),
        vision_service(vision_engine(None), clock),
        verifier or AuthzApiTokenVerifier(ISSUER, RESOURCE, fetch_jwks=jwks),
        ISSUER, RESOURCE, session or FakeSession(), today=lambda: TODAY, now=clock)


@pytest.fixture
def server():
    session = FakeSession()
    mcp = make_server(session=session)
    return {"mcp": mcp, "app": hub_server.create_app(mcp, "127.0.0.1"), "session": session}


def http(app, bearer=None):
    headers = {"Authorization": f"Bearer {bearer}"} if bearer else {}
    transport = httpx2.ASGITransport(app=app, raise_app_exceptions=False)
    return httpx2.AsyncClient(transport=transport, base_url="http://127.0.0.1:8004", headers=headers)


def run(server, bearer, body):
    # セッションの管理は1回しか動かせないので、呼ぶたびにアプリを作り直す（サーバーとデータはそのまま）
    app = hub_server.create_app(server["mcp"], "127.0.0.1")

    async def go():
        async with server["mcp"].session_manager.run():
            async with http(app, bearer) as h:
                async with Client(streamable_http_client(RESOURCE, http_client=h)) as client:
                    return await body(client)
    return anyio.run(go)


def call(server, bearer, name, arguments=None):
    """ツールを1回呼び、(エラーか, 結果の JSON か文) を返す。"""
    async def body(client):
        result = await client.call_tool(name, arguments or {})
        text = result.content[0].text
        return result.is_error, (text if result.is_error else json.loads(text))
    return run(server, bearer, body)


def post(server, bearer):
    app = hub_server.create_app(server["mcp"], "127.0.0.1")

    async def go():
        async with server["mcp"].session_manager.run():
            async with http(app, bearer) as h:
                return await h.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                                    headers={"Accept": "application/json, text/event-stream"})
    return anyio.run(go)


def tool_list(server):
    return anyio.run(server["mcp"].list_tools)


def original_names() -> dict[str, set[str]]:
    """各アプリの MCP に登録されるツールの名前（logout を除く）。頭ごとに。"""
    found = {}
    for app in hub_server.apps(hub_main.create_karada_engine(None), words_service(words_engine(None), clock),
                               vision_service(vision_engine(None), clock), ISSUER, lambda: TODAY, clock):
        draft = MCPServer(name="draft")
        app.register(draft)
        found[app.prefix] = {t.name for t in anyio.run(draft.list_tools)} - {"logout"}
    return found


# ---- ツールの名前とサーバーの説明 ----


def test_ツールは3つのアプリの分すべてに頭を付けたものと_logout_1つ(server):
    names = [t.name for t in tool_list(server)]
    originals = original_names()
    assert len(names) == len(set(names)) == sum(len(v) for v in originals.values()) + 1
    assert names.count("logout") == 1
    for prefix, own in originals.items():
        assert {n for n in names if n.startswith(prefix)} == {prefix + n for n in own}
    assert all(n == "logout" or n.startswith(PREFIXES) for n in names)


def test_ツールの名前は64文字までで_使える文字だけ(server):
    for t in tool_list(server):
        assert TOOL_NAME.match(t.name) and len(t.name) <= 64, t.name
        assert re.fullmatch(r"[a-z0-9_]+", t.name), t.name


def test_ツールの中身と注釈は元のまま(server):
    tools = {t.name: t for t in tool_list(server)}
    assert tools["karada_record_meal"].annotations.read_only_hint is False
    assert tools["kotoba_stats"].annotations.read_only_hint is True
    assert tools["hinome_list_aspirations"].annotations.read_only_hint is True
    assert "text" in tools["hinome_add_aspiration"].input_schema["properties"]
    assert "hinome_suggest_photo" in tools  # ひのめに足したツールも、頭を付けて自動で入る
    # そのときの自分とそのためにすること（5つまで。それぞれに最初の一歩）も、ひのめのツールの形のまま入る
    add = tools["hinome_add_aspiration"].input_schema
    assert {"self_image", "practices", "steps"} <= set(add["properties"])
    assert add["properties"]["practices"]["maxItems"] == 5
    practice = add["$defs"]["PracticeItem"]
    assert practice["properties"]["text"]["maxLength"] == 100 and "first_step" in practice["properties"]
    update = tools["hinome_update_aspiration"].input_schema["properties"]
    assert {"self_image", "practices"} <= set(update)


def test_サーバーの説明は_頭の説明と3つのアプリの節(server):
    text = server["mcp"].instructions
    assert text.startswith("3つのアプリ（KARADA・ことば・ひのめ）のツールを1つにまとめたサーバー。")
    assert "karada_ は食事と筋トレ（KARADA）、kotoba_ はことば、hinome_ はひのめ" in text
    sections = text.split("\n\n# ")
    assert [s.split("\n", 1)[0] for s in sections[1:]] == ["KARADA（karada_）", "ことば（kotoba_）", "ひのめ（hinome_）"]


@pytest.mark.parametrize("prefix,original", [
    ("karada_", karada.INSTRUCTIONS), ("kotoba_", words_tools.INSTRUCTIONS), ("hinome_", vision_tools.INSTRUCTIONS)])
def test_各アプリの決まりはそのままで_ツールの名前だけ頭付き_見出しは1段下げる(server, prefix, original):
    names = {n: prefix + n for n in original_names()[prefix]}
    expected = "\n".join("#" + line if line.startswith("#") else line for line in rename(original, names).split("\n"))
    assert expected in server["mcp"].instructions
    # 決まりの文は元のまま（ツールの名前と見出しの # を元に戻すと、元の説明と同じ）
    back = re.sub(r"(?<![A-Za-z0-9_])" + prefix, "", expected)
    assert "\n".join(line[1:] if line.startswith("##") else line for line in back.split("\n")) == original


def test_説明と引数の説明に_頭のない自分のツールの名前が残らない(server):
    originals = original_names()
    text = server["mcp"].instructions
    tools = tool_list(server)
    descriptions = [t.description for t in tools] + [json.dumps(t.input_schema, ensure_ascii=False) for t in tools]
    for prefix, own in originals.items():
        bare = re.compile(r"(?<![A-Za-z0-9_])(" + "|".join(sorted(own, key=len, reverse=True)) + r")(?![A-Za-z0-9_])")
        for piece in [text, *descriptions]:
            # 頭付きの名前（karada_list_exercises）は前が _ なので当たらない。引数の名前（"stats" など）は JSON のキーなので除く
            hits = [m.group(1) for m in bare.finditer(piece) if piece[max(0, m.start() - 1)] != '"']
            assert not hits, (prefix, hits, piece[:200])


def test_アプリのリンクの決まりが残る(server):
    text = server["mcp"].instructions
    assert "結果に app_link があれば、返事の最後に" in text and "[KARADA で開く](app_link の URL)" in text
    assert "karada_record_meal を呼ぶ" in text and "kotoba_" in text and "hinome_add_aspiration で保存する" in text


# ---- 認証・宛先・文書 ----


def test_トークンがなければ_401_で_保護されたリソースの文書を示す(server):
    res = post(server, None)
    assert res.status_code == 401
    assert 'resource_metadata="http://127.0.0.1:8004/.well-known/oauth-protected-resource/mcp"' in res.headers[
        "www-authenticate"]


def test_KARADA_宛てのトークンは断る(server):
    res = post(server, token(aud=KARADA))
    assert res.status_code == 401 and "resource_metadata" in res.headers["www-authenticate"]


def test_保護されたリソースの文書は_まとめた_URL_と3つのアプリの_scope(server):
    async def go():
        async with http(server["app"]) as h:
            return (await h.get("/.well-known/oauth-protected-resource/mcp")).json()

    metadata = anyio.run(go)
    assert metadata["resource"] == RESOURCE and metadata["authorization_servers"] == [ISSUER]
    assert metadata["scopes_supported"] == ALL_SCOPES.split()


def test_JWKS_が取れないときは_401_ではなく_503(server):
    class DownVerifier:
        async def verify_token(self, token):
            raise JwksUnavailableError("down")

    app = hub_server.create_app(make_server(DownVerifier()), "127.0.0.1")

    async def go():
        async with http(app, "x") as h:
            return await h.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})

    res = anyio.run(go)
    assert res.status_code == 503 and res.headers["retry-after"] == "1"


def test_subscriptions_listen_はすぐに_404_で断り_流れにしない(server):
    body, headers = modern_request("subscriptions/listen", {"notifications": {"toolsListChanged": True}}, token())
    status, response_headers, raw = post_once(server["mcp"], server["app"], body, headers, host="127.0.0.1:8004")
    assert status == 404
    assert response_headers["content-type"].startswith("application/json")
    assert json.loads(raw)["error"]["code"] == -32601  # Method not found


def test_server_discover_は変更の通知を名乗らない(server):
    body, headers = modern_request("server/discover", bearer=token())
    status, _, raw = post_once(server["mcp"], server["app"], body, headers, host="127.0.0.1:8004")
    assert status == 200
    capabilities = json.loads(raw)["result"]["capabilities"]
    assert capabilities["tools"]["listChanged"] is False


# ---- 3つのアプリを1つのトークンで ----


def test_すべての_scope_のトークンで3つのアプリを使える(server):
    async def body(client):
        today = await client.call_tool("karada_today_status", {})
        added = await client.call_tool("hinome_add_aspiration", {"text": "家族に料理をふるまっている"})
        captured = await client.call_tool("kotoba_capture_expression", {"text": "腑に落ちる"})
        stats = await client.call_tool("kotoba_stats", {})
        return [r.is_error for r in (today, added, captured, stats)], json.loads(today.content[0].text)

    errors, today = run(server, token(), body)
    assert errors == [False, False, False, False]
    assert today["app_link"] == f"{ISSUER}/open/meals?date={TODAY.isoformat()}"  # アプリへ戻るリンクはそのまま


def test_ログアウトは連携を取り消す(server):
    error, result = call(server, token(), "logout")
    assert not error and result["logout_url"] == f"{ISSUER}/logout" and len(server["session"].revoked) == 1


# ---- ツールごとの scope ----


def test_vision_write_のないトークンは_ひのめのツールを使えず_ほかのアプリは使える(server):
    partial = token(scope=f"{KARADA_SCOPES} words:read words:write vision:read")
    for name in ("hinome_add_aspiration", "hinome_list_aspirations"):
        error, text = call(server, partial, name, {"text": "x"} if name == "hinome_add_aspiration" else {})
        assert error and "ひのめを使う許可（vision:write）がありません" in text
    assert call(server, partial, "kotoba_stats")[0] is False
    assert call(server, partial, "karada_today_status")[0] is False


def test_KARADA_の_scope_だけのトークンは_ことばとひのめを使えない(server):
    only = token(scope=KARADA_SCOPES)
    error, text = call(server, only, "kotoba_list_facets")
    assert error and "ことばを使う許可（words:read words:write）がありません" in text
    error, text = call(server, only, "hinome_list_aspirations")
    assert error and "vision:read vision:write" in text
    assert call(server, only, "karada_today_status")[0] is False


def test_食事の_scope_がなければ_KARADA_のツールを使えない(server):
    period = {"start": "2026-12-01", "end": "2026-12-02"}
    error, text = call(server, token(scope="training:read training:write words:read words:write"), "karada_list_workouts", period)
    assert error and "KARADAを使う許可（meals:read meals:write）がありません" in text


def test_筋トレの_scope_がなければ_筋トレのツールの中の確かめで断る(server):
    period = {"start": "2026-12-01", "end": "2026-12-02"}
    error, text = call(server, token(scope="meals:read meals:write"), "karada_list_workouts", period)
    assert error and "training:read" in text and "validation" not in text
    assert call(server, token(scope="meals:read meals:write"), "karada_today_status")[0] is False


def test_scope_のないトークンでもつながり_logout_はできる(server):
    assert post(server, token(scope="")).status_code == 200
    assert call(server, token(scope=""), "logout")[0] is False
    assert call(server, token(scope=""), "karada_today_status")[0] is True


# ---- 利用者ごとのデータ ----


def test_ほかの利用者の記録は読めない(server):
    _, added = call(server, token(sub="alice"), "hinome_add_aspiration", {"text": "家族に料理をふるまっている"})
    aspiration_id = added["aspiration"]["id"]
    _, listed = call(server, token(sub="bob"), "hinome_list_aspirations")
    assert listed["aspirations"] == []
    error, text = call(server, token(sub="bob"), "hinome_get_aspiration", {"id": aspiration_id})
    assert error and "場面が見つかりません" in text

    call(server, token(sub="alice"), "kotoba_capture_expression", {"text": "腑に落ちる"})
    _, mine = call(server, token(sub="alice"), "kotoba_grep_words", {"patterns": ["腑に落ちる"]})
    _, grep = call(server, token(sub="bob"), "kotoba_grep_words", {"patterns": ["腑に落ちる"]})
    assert "腑に落ちる" in json.dumps(mine, ensure_ascii=False)
    assert "腑に落ちる" not in json.dumps(grep, ensure_ascii=False)

    call(server, token(sub="alice"), "karada_record_weight", {"kg": 70.4})
    _, alice = call(server, token(sub="alice"), "karada_body_progress")
    _, bob = call(server, token(sub="bob"), "karada_body_progress")
    assert "70.4" in json.dumps(alice) and "70.4" not in json.dumps(bob)


# ---- 案内の文のツールの名前 ----


def test_エラーの案内のツールの名前も頭付き(server):
    error, text = call(server, token(), "hinome_get_aspiration", {"id": "nope"})
    assert error and "hinome_list_aspirations で ID を確かめてください" in text
    assert text.startswith("Error executing tool hinome_get_aspiration")


def test_結果の案内の文のツールの名前も頭付き(server):
    _, today = call(server, token(), "karada_today_status")
    assert "karada_set_goals を呼んでください" in today["note"]


def test_書き換えは名前の切れ目だけで_二重に頭を付けない():
    names = {"stats": "kotoba_stats", "get_words": "kotoba_get_words"}
    assert rename("statsで見る。kotoba_stats はそのまま。get_words_x と my_stats は別", names) == (
        "kotoba_statsで見る。kotoba_stats はそのまま。get_words_x と my_stats は別")


def test_PC_の設定は_8004_番(monkeypatch):
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    monkeypatch.setenv("WORDS_TABLE", "w")
    settings = hub_main.load_settings()
    assert settings.resource_url == "http://localhost:8004/mcp" and settings.words_table == "w"
    assert not settings.on_lambda
