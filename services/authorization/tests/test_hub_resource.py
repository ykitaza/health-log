"""3つのアプリをまとめた MCP（services/hub）を、ただ1つのリソースサーバー（宛先）にしたときの動き。

- まとめた宛先のトークンは aud がまとめた MCP の URL で、scope は3つのアプリの分（求めたもののうち使えるもの）
- resource を送らないクライアントも、まとめた宛先にする
- 同意画面の見出しは「KARADA・ことば・ひのめ」で、3つのアプリのできるようになることと、写真の注意を2つとも出す
- アプリごとの MCP（KARADA・ことば・ひのめ）の宛先は外した。そこ宛てのトークンは出さず、今までの連携のリフレッシュトークンも断る
"""

import jwt
import pytest

from infrastructure.cimd_client_directory import CimdClientDirectory
from infrastructure.settings import Settings, load_lambda_settings, load_local_settings, new_private_key_pem
from infrastructure.stores import MemoryStore
from main import HUB_SCOPES, create_app
from oauth.models import RefreshTokenFamily
from presentation.pages import render_privacy_page
from tests.test_flow import ISSUER, FakeClock, FakeLogin, authorize_params, exchange, fetch_document, query_of, refresh

HUB = "https://hub.example/mcp"
# 外したアプリごとの MCP の宛先（今までの KARADA・ことば・ひのめ）
OLD = ["https://meals.example/mcp", "https://words.example/mcp", "https://vision.example/mcp"]
ALL = "meals:read meals:write training:read training:write words:read words:write vision:read vision:write"


def hub_client(store=None):
    settings = Settings(
        issuer=ISSUER, hub_resource=HUB, cognito_issuer="", cognito_client_id="", cognito_client_secret="",
        signing_key_pem=new_private_key_pem(), session_secret="test-secret", state_table=None, on_lambda=False,
    )
    app = create_app(settings, store=store or MemoryStore(), clients=CimdClientDirectory(http_get=fetch_document),
                     login=FakeLogin(), clock=FakeClock())
    return app.test_client()


def tokens(client, resource, **overrides):
    res = client.get("/authorize", query_string=authorize_params(resource=resource, **overrides))
    assert res.status_code == 302, res.headers.get("Location")
    page = client.get("/cognito/callback").get_data(as_text=True)
    res = client.post("/consent", data={"decision": "allow"})
    assert res.status_code == 303, res.headers.get("Location")
    token = exchange(client, query_of(res)["code"], resource=resource)
    assert token.status_code == 200, token.json
    return page, token.json


def claims(body):
    return jwt.decode(body["access_token"], options={"verify_signature": False})


def test_まとめた宛先のトークンは_aud_がまとめた_MCP_で_scope_は3つのアプリの分():
    client = hub_client()
    page, body = tokens(client, HUB, scope=ALL)
    assert claims(body)["aud"] == HUB and body["scope"] == ALL
    assert " ".join(HUB_SCOPES) == ALL
    assert "<title>連携の確認 - KARADA・ことば・ひのめ</title>" in page
    for text in ("食事の記録と目標を読む", "筋トレ（種目・重量・回数）", "ことば（集めた表現", "ひのめ（なりたい場面"):
        assert text in page
    assert "食事の写真はこのサービスに送られず" in page and "ひのめの写真は端末の中だけに置き" in page
    again = refresh(client, body["refresh_token"])
    assert again.status_code == 200 and claims(again.json)["aud"] == HUB and again.json["scope"] == ALL


def test_scope_を求めなければ3つのアプリの分をすべて許す():
    _, body = tokens(hub_client(), HUB, scope=None)
    assert body["scope"] == ALL


def test_一部の_scope_だけを求めたら_それだけを許す():
    _, body = tokens(hub_client(), HUB, scope="words:read words:write")
    assert claims(body)["aud"] == HUB and body["scope"] == "words:read words:write"


def test_resource_を送らないクライアントも_まとめた宛先にする():
    _, body = tokens(hub_client(), None, scope="meals:read meals:write")
    assert claims(body)["aud"] == HUB and body["scope"] == "meals:read meals:write"


def test_知らない_scope_だけを求めたら断る():
    res = hub_client().get("/authorize", query_string=authorize_params(resource=HUB, scope="unknown:read"))
    assert query_of(res)["error"] == "invalid_scope"


@pytest.mark.parametrize("old", OLD)
def test_外したアプリごとの_MCP_宛てのトークンは出さない(old):
    res = hub_client().get("/authorize", query_string=authorize_params(resource=old, scope="meals:read"))
    assert query_of(res)["error"] == "invalid_target"


def test_トークンの交換で宛先を変えられない():
    client = hub_client()
    client.get("/authorize", query_string=authorize_params(resource=HUB, scope="vision:read"))
    client.get("/cognito/callback")
    res = client.post("/consent", data={"decision": "allow"})
    token = exchange(client, query_of(res)["code"], resource=OLD[2])
    assert token.status_code == 400 and token.json["error"] == "invalid_target"


@pytest.mark.parametrize("old", OLD)
def test_外した宛先の今までの連携は_リフレッシュで新しいトークンを出さない(old):
    # 宛先を外す前に結んだ連携（リフレッシュトークンの系列）。500 ではなく invalid_grant で断る
    store = MemoryStore()
    client = hub_client(store)
    _, body = tokens(client, HUB, scope="meals:read")
    family_id = body["refresh_token"].partition(".")[0]
    family = RefreshTokenFamily.from_dict(store.get("refresh", family_id))
    store.put("refresh", family_id, {**family.to_dict(), "resource": old}, 3600)
    res = refresh(client, body["refresh_token"])
    assert res.status_code == 400 and res.json["error"] == "invalid_grant"


def test_認可APIの文書の_scope_は3つのアプリの分だけ():
    metadata = hub_client().get("/.well-known/oauth-authorization-server").json
    assert metadata["scopes_supported"] == ALL.split()


def test_プライバシーのページに3つのアプリの情報がある():
    page = render_privacy_page()
    assert "<h2>ひのめで集める情報</h2>" in page and "アプリ「ひのめ」（旧称「なりたい自分」）" in page


def test_PC_の既定はまとめた_MCP_を_8004_番にする(monkeypatch, tmp_path):
    monkeypatch.setenv("COGNITO_ISSUER", "https://cognito.example")
    monkeypatch.setenv("COGNITO_CLIENT_ID", "id")
    monkeypatch.setenv("COGNITO_CLIENT_SECRET", "secret")
    monkeypatch.setattr("infrastructure.settings.APP_DIR", tmp_path)
    monkeypatch.delenv("HUB_RESOURCE", raising=False)
    assert load_local_settings().hub_resource == "http://localhost:8004/mcp"
    monkeypatch.setenv("HUB_RESOURCE", "http://localhost:9000/mcp")
    assert load_local_settings().hub_resource == "http://localhost:9000/mcp"


def test_Lambda_ではまとめた_MCP_の_URL_を_SSM_から読む(aws):
    assert load_lambda_settings().hub_resource == HUB
