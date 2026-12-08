"""認可API を HTTP で通しで確かめる（外から見た動き）。

Cognito でのログインは偽物に、CIMD の文書の取得は決め打ちの応答に差し替える。保存先はメモリー。
"""

import hashlib
import json
import logging
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import jwt
import pytest
from authlib.integrations.base_client import MismatchingStateError
from authlib.oauth2 import rfc8414, rfc9207
from flask import redirect

from infrastructure.cimd_client_directory import CimdClientDirectory
from infrastructure.settings import Settings, new_private_key_pem
from infrastructure.stores import MemoryStore
from main import create_app
from oauth.models import Subject, hash_secret
from oauth.server import REFRESH_REUSE_GRACE_SECONDS

ISSUER = "https://authz.example"
RESOURCE = "https://hub.example/mcp"  # まとめた MCP（services/hub）
CLIENT_ID = "https://client.example/metadata.json"
OTHER_CLIENT_ID = "https://other.example/metadata.json"
REDIRECT = "https://client.example/callback"
VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"  # RFC 7636 付録 B
DOCS = {
    url: {"client_id": url, "client_name": "Example", "redirect_uris": [REDIRECT]}
    for url in (CLIENT_ID, OTHER_CLIENT_ID)
}


class FakeLogin:
    def __init__(self):
        self.subject = Subject("user-1", "u@example.com")

    def redirect_to_login(self):
        return redirect("https://login.example/oauth2/authorize")

    def subject_from_callback(self):
        return self.subject

    def logout_url(self, logout_uri):
        return f"https://login.example/logout?logout_uri={logout_uri}"


def fetch_document(url):
    if url not in DOCS:
        return httpx.Response(404)
    return httpx.Response(200, json=DOCS[url])


@pytest.fixture
def store():
    return MemoryStore()


@pytest.fixture
def login():
    return FakeLogin()


class FakeClock:
    """認可API が使う時計。猶予を過ぎたことを、待たずに確かめるため。"""

    def __init__(self):
        self.now = time.time()

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


@pytest.fixture
def clock():
    return FakeClock()


def make_client(store, login, clock):
    settings = Settings(
        issuer=ISSUER, hub_resource=RESOURCE, cognito_issuer="", cognito_client_id="", cognito_client_secret="",
        signing_key_pem=new_private_key_pem(), session_secret="test-secret", state_table=None, on_lambda=False,
    )
    app = create_app(settings, store=store, clients=CimdClientDirectory(http_get=fetch_document), login=login,
                     clock=clock)
    return app.test_client()


@pytest.fixture
def client(store, login, clock):
    return make_client(store, login, clock)


def authorize_params(**overrides):
    params = dict(client_id=CLIENT_ID, redirect_uri=REDIRECT, response_type="code", state="xyz",
                  scope="meals:read meals:write", code_challenge=CHALLENGE, code_challenge_method="S256",
                  resource=RESOURCE)
    return {k: v for k, v in {**params, **overrides}.items() if v is not None}


def query_of(response) -> dict:
    location = response.headers["Location"]
    return {k: v[0] for k, v in parse_qs(urlsplit(location).query).items()}


def login_and_consent(client, decision="allow", **overrides):
    """/authorize → ログイン → 同意 まで進め、/consent の応答を返す。"""
    res = client.get("/authorize", query_string=authorize_params(**overrides))
    assert res.status_code == 302 and res.headers["Location"].startswith("https://login.example/")
    page = client.get("/cognito/callback")
    assert page.status_code == 200
    return client.post("/consent", data={"decision": decision})


def issue_code(client, **overrides) -> str:
    res = login_and_consent(client, **overrides)
    assert res.status_code == 303
    return query_of(res)["code"]


def exchange(client, code, **overrides):
    data = dict(grant_type="authorization_code", code=code, redirect_uri=REDIRECT, client_id=CLIENT_ID,
                code_verifier=VERIFIER, resource=RESOURCE)
    return client.post("/token", data={k: v for k, v in {**data, **overrides}.items() if v is not None})


def tokens_for(client) -> dict:
    res = exchange(client, issue_code(client))
    assert res.status_code == 200, res.json
    return res.json


def refresh(client, refresh_token, **overrides):
    data = dict(grant_type="refresh_token", refresh_token=refresh_token, client_id=CLIENT_ID)
    return client.post("/token", data={k: v for k, v in {**data, **overrides}.items() if v is not None})


def verify_like_meals(client, access_token) -> dict:
    """MCP の入口（services/mcp_connector/mcp_connector/access_token_verifier.py）と同じ確かめ方をする。"""
    header = jwt.get_unverified_header(access_token)
    assert header["typ"] == "at+jwt"
    keys = {k.key_id: k for k in jwt.PyJWKSet.from_dict(client.get("/.well-known/jwks.json").json).keys}
    return jwt.decode(access_token, keys[header["kid"]], algorithms=["RS256"], issuer=ISSUER, audience=RESOURCE)


def claims_of(body: dict) -> dict:
    return jwt.decode(body["access_token"], options={"verify_signature": False})


# ---- 認可（/authorize、ログイン、同意） ----

def test_full_flow_issues_access_token_for_the_resource(client):
    client.get("/authorize", query_string=authorize_params())
    page = client.get("/cognito/callback")
    assert page.headers["X-Frame-Options"] == "DENY"
    text = page.get_data(as_text=True)
    assert "Example" in text and "client.example" in text and "u@example.com" in text
    assert "食事の記録と目標を読む" in text

    res = client.post("/consent", data={"decision": "allow"})
    assert res.status_code == 303 and res.headers["Location"].startswith(REDIRECT + "?")
    params = query_of(res)
    assert (params["state"], params["iss"]) == ("xyz", ISSUER)  # RFC 9207

    token = exchange(client, params["code"])
    assert token.status_code == 200 and token.headers["Cache-Control"] == "no-store"
    body = token.json
    assert (body["token_type"], body["expires_in"], body["scope"]) == ("Bearer", 300, "meals:read meals:write")
    claims = verify_like_meals(client, body["access_token"])
    assert (claims["sub"], claims["client_id"], claims["scope"]) == ("user-1", CLIENT_ID, "meals:read meals:write")


def test_denied_consent_returns_access_denied(client):
    res = login_and_consent(client, decision="deny")
    params = query_of(res)
    assert (params["error"], params["state"], params["iss"]) == ("access_denied", "xyz", ISSUER)
    assert "code" not in params


@pytest.mark.parametrize("overrides, error", [
    ({"code_challenge": None, "code_challenge_method": None}, "invalid_request"),  # PKCE なし
    ({"code_challenge_method": "plain"}, "invalid_request"),  # S256 だけ
    ({"response_type": "token"}, "unsupported_response_type"),
    ({"resource": "https://other.example/mcp"}, "invalid_target"),  # RFC 8707
    ({"scope": "read"}, "invalid_scope"),  # このリソースサーバーでは使えない scope だけ
])
def test_invalid_request_is_returned_to_the_client(client, overrides, error):
    res = client.get("/authorize", query_string=authorize_params(**overrides))
    assert res.status_code == 302 and res.headers["Location"].startswith(REDIRECT + "?")
    params = query_of(res)
    assert (params["error"], params["state"], params["iss"]) == (error, "xyz", ISSUER)


@pytest.mark.parametrize("overrides", [
    {"client_id": "https://evil.example/metadata.json"},  # 文書を取れない
    {"client_id": "http://evil.example/metadata.json"},  # https でない
    {"redirect_uri": "https://evil.example/callback"},  # 文書にない戻り先
    {"client_id": None},
])
def test_unverified_client_or_redirect_uri_gets_an_error_page(client, overrides):
    res = client.get("/authorize", query_string=authorize_params(**overrides))
    assert res.status_code == 400 and "Location" not in res.headers
    assert "連携を続けられません" in res.get_data(as_text=True)


def test_login_failure_does_not_show_exception_details(client, login):
    def fail():
        raise MismatchingStateError(description="internal detail")

    login.subject_from_callback = fail
    client.get("/authorize", query_string=authorize_params())
    res = client.get("/cognito/callback")
    text = res.get_data(as_text=True)
    assert res.status_code == 400 and "ログインを確かめられません" in text
    assert "internal detail" not in text and "mismatching_state" not in text


def test_scope_defaults_to_all_scopes_of_the_resource_and_resource_defaults_to_the_hub(client):
    code = issue_code(client, scope=None, resource=None)
    body = exchange(client, code, resource=None).json
    claims = verify_like_meals(client, body["access_token"])
    assert claims["scope"] == (
        "meals:read meals:write training:read training:write words:read words:write vision:read vision:write")


def test_consent_page_explains_training_scopes(client):
    client.get("/authorize", query_string=authorize_params(
        scope="meals:read meals:write training:read training:write"))
    text = client.get("/cognito/callback").get_data(as_text=True)
    assert "筋トレ（種目・重量・回数）と体組成の記録を読む" in text
    assert "筋トレと体組成の記録を書く（追加・修正・削除）" in text
    res = client.post("/consent", data={"decision": "allow"})
    body = exchange(client, query_of(res)["code"]).json
    assert body["scope"] == "meals:read meals:write training:read training:write"


def test_scope_is_narrowed_to_what_the_resource_serves(client):
    body = exchange(client, issue_code(client, scope="read meals:read")).json
    assert (body["scope"], claims_of(body)["scope"]) == ("meals:read", "meals:read")


def test_consent_twice_is_rejected(client):
    login_and_consent(client)
    res = client.post("/consent", data={"decision": "allow"})
    assert res.status_code == 400


def test_consent_without_login_is_rejected(client):
    client.get("/authorize", query_string=authorize_params())
    res = client.post("/consent", data={"decision": "allow"})
    assert res.status_code == 400 and "Location" not in res.headers


def test_switch_account_restarts_login_on_the_same_request(client, login):
    client.get("/authorize", query_string=authorize_params())
    login.subject = Subject("wrong-user", "wrong@example.com")
    client.get("/cognito/callback")
    res = client.get("/switch-account")
    assert res.headers["Location"] == f"https://login.example/logout?logout_uri={ISSUER}/relogin"
    assert client.get("/relogin").headers["Location"].startswith("https://login.example/")
    login.subject = Subject("user-1", "u@example.com")
    assert "u@example.com" in client.get("/cognito/callback").get_data(as_text=True)
    code = query_of(client.post("/consent", data={"decision": "allow"}))["code"]
    assert claims_of(exchange(client, code).json)["sub"] == "user-1"


# ---- 認可コードの引き換え（/token） ----

def test_code_can_be_used_only_once(client):
    code = issue_code(client)
    assert exchange(client, code).status_code == 200
    res = exchange(client, code)
    assert (res.status_code, res.json["error"]) == (400, "invalid_grant")


@pytest.mark.parametrize("overrides, error", [
    ({"code_verifier": "x" * 43}, "invalid_grant"),  # PKCE が一致しない
    ({"code_verifier": None}, "invalid_request"),
    ({"client_id": OTHER_CLIENT_ID}, "invalid_grant"),  # 別のクライアント
    ({"redirect_uri": "https://client.example/other"}, "invalid_grant"),
    ({"resource": "https://other.example/mcp"}, "invalid_target"),  # RFC 8707
    ({"client_id": None}, "invalid_client"),
])
def test_code_rejects_mismatches(client, overrides, error):
    res = exchange(client, issue_code(client), **overrides)
    assert (res.status_code, res.json["error"]) == (400, error)


def test_unsupported_grant_type(client):
    res = client.post("/token", data={"grant_type": "password", "client_id": CLIENT_ID})
    assert (res.status_code, res.json["error"]) == (400, "unsupported_grant_type")


def test_access_token_carries_session_id(client):
    tokens = tokens_for(client)
    family_id = tokens["refresh_token"].partition(".")[0]
    claims = claims_of(tokens)
    assert claims["sid"] == family_id
    assert claims["exp"] - claims["iat"] == 300  # 5分


# ---- リフレッシュトークン ----

def test_refresh_token_issues_new_tokens_for_the_same_grant(client):
    first = tokens_for(client)
    second = refresh(client, first["refresh_token"]).json
    assert second["refresh_token"] != first["refresh_token"]  # ローテーション
    assert second["refresh_token"].partition(".")[0] == first["refresh_token"].partition(".")[0]  # 同じ系列
    claims = verify_like_meals(client, second["access_token"])
    assert (claims["scope"], claims["sub"]) == ("meals:read meals:write", "user-1")
    third = refresh(client, second["refresh_token"], resource=RESOURCE)
    assert third.status_code == 200


def family_id_of(refresh_token: str) -> str:
    return refresh_token.partition(".")[0]


def secret_of(refresh_token: str) -> str:
    return refresh_token.partition(".")[2]


@pytest.mark.parametrize("seconds", [REFRESH_REUSE_GRACE_SECONDS, 3600])
def test_reused_refresh_token_revokes_the_whole_family(client, store, clock, seconds):
    # 1つ前のものを、猶予（60秒）を過ぎてからもう一度使った
    first = tokens_for(client)
    second = refresh(client, first["refresh_token"]).json
    clock.advance(seconds)
    assert refresh(client, first["refresh_token"]).json["error"] == "invalid_grant"
    assert store.get("refresh", family_id_of(first["refresh_token"])) is None
    assert refresh(client, second["refresh_token"]).json["error"] == "invalid_grant"  # 系列ごと無効になった


def test_refresh_token_two_rotations_old_revokes_the_family_at_once(client, store):
    first = tokens_for(client)
    second = refresh(client, first["refresh_token"]).json
    third = refresh(client, second["refresh_token"]).json
    # 猶予の間でも、2つ以上前のものは受け付けない
    assert refresh(client, first["refresh_token"]).json["error"] == "invalid_grant"
    assert store.get("refresh", family_id_of(first["refresh_token"])) is None
    assert refresh(client, third["refresh_token"]).json["error"] == "invalid_grant"


def test_previous_refresh_token_within_grace_rotates_again_and_keeps_the_family(client, store, clock):
    # 応答が届かなかった（ワーカーが止まった・タイムアウト・通信が切れた）ので、同じものでもう一度更新した
    first = tokens_for(client)
    lost = refresh(client, first["refresh_token"]).json
    clock.advance(REFRESH_REUSE_GRACE_SECONDS - 1)
    retried = refresh(client, first["refresh_token"])
    assert retried.status_code == 200, retried.json
    retried = retried.json
    assert len({first["refresh_token"], lost["refresh_token"], retried["refresh_token"]}) == 3
    family_id = family_id_of(first["refresh_token"])
    assert family_id_of(retried["refresh_token"]) == family_id  # 系列は続く
    assert verify_like_meals(client, retried["access_token"])["sid"] == family_id
    stored = store.get("refresh", family_id)
    assert stored["current_hash"] == hash_secret(secret_of(retried["refresh_token"]))
    assert stored["previous_hash"] == hash_secret(secret_of(lost["refresh_token"]))
    assert stored["rotated_at"] == clock.now
    # 出し直して受け取ったものは、そのまま使い続けられる
    assert refresh(client, retried["refresh_token"]).status_code == 200


def test_previous_refresh_token_can_be_reused_only_once(client, store):
    # 猶予の間に1つ前のものを使うと、それは2つ前になる。盗まれた1つ前のものを何度も使わせない
    first = tokens_for(client)
    refresh(client, first["refresh_token"])
    assert refresh(client, first["refresh_token"]).status_code == 200
    assert refresh(client, first["refresh_token"]).json["error"] == "invalid_grant"
    assert store.get("refresh", family_id_of(first["refresh_token"])) is None


class InterleavingStore:
    """ローテーションの書き込みの直前に、別の更新を割り込ませる（2つの更新が、どちらも書く前に読んだ）。"""

    def __init__(self, inner):
        self.inner, self.before_rotation = inner, None

    def put(self, kind, key, data, ttl_seconds, *, expected=None):
        if expected is not None and self.before_rotation is not None:
            interleave, self.before_rotation = self.before_rotation, None
            interleave()
        self.inner.put(kind, key, data, ttl_seconds, expected=expected)

    def get(self, kind, key):
        return self.inner.get(kind, key)

    def pop(self, kind, key):
        return self.inner.pop(kind, key)


def interleaving_client(request, login, clock, backend):
    inner = MemoryStore() if backend == "memory" else request.getfixturevalue("dynamodb_store")
    store = InterleavingStore(inner)
    return store, make_client(store, login, clock)


@pytest.mark.parametrize("backend", ["memory", "dynamodb"])
def test_concurrent_refreshes_with_the_same_token_keep_the_family(request, login, clock, backend):
    store, client = interleaving_client(request, login, clock, backend)
    first = tokens_for(client)
    family_id = family_id_of(first["refresh_token"])

    # A が読んだあと、書く前に、B が同じリフレッシュトークンで更新を終えた。A の書き込みは条件に合わず、読み直して
    # 猶予の道へ進む（B の書き込みを上書きせず、その次にローテーションする）
    responses = {}
    store.before_rotation = lambda: responses.update(b=refresh(client, first["refresh_token"]))
    responses["a"] = refresh(client, first["refresh_token"])
    a, b = responses["a"], responses["b"]
    assert (a.status_code, b.status_code) == (200, 200), (a.json, b.json)
    assert a.json["refresh_token"] != b.json["refresh_token"]
    stored = store.get("refresh", family_id)
    assert stored["current_hash"] == hash_secret(secret_of(a.json["refresh_token"]))
    assert stored["previous_hash"] == hash_secret(secret_of(b.json["refresh_token"]))

    # どちらの応答を受け取ったクライアントも、続けて更新できる（系列は消えない）
    b_next = refresh(client, b.json["refresh_token"])
    assert b_next.status_code == 200, b_next.json
    a_next = refresh(client, a.json["refresh_token"])
    assert a_next.status_code == 200, a_next.json
    assert refresh(client, a_next.json["refresh_token"]).status_code == 200
    assert store.get("refresh", family_id) is not None


@pytest.mark.parametrize("backend", ["memory", "dynamodb"])
def test_rotation_conflict_without_grace_is_rejected_without_overwriting(request, login, clock, backend, caplog):
    # 読んだあと、書く前に、系列が2回ローテーションした（出されたものは2つ前になった）。上書きせずに断る
    store, client = interleaving_client(request, login, clock, backend)
    first = tokens_for(client)
    family_id = family_id_of(first["refresh_token"])
    responses = {}

    def two_rotations():
        second = refresh(client, first["refresh_token"]).json
        responses["third"] = refresh(client, second["refresh_token"]).json

    store.before_rotation = two_rotations
    with caplog.at_level(logging.WARNING, logger="oauth.server"):
        res = refresh(client, first["refresh_token"])
    assert (res.status_code, res.json["error"]) == (400, "invalid_grant")
    assert rejection_logs(caplog) == [
        f"refresh token rejected: reason=rotation conflict client_id={CLIENT_ID} family={short_hash(family_id)}"]
    # 割り込んだ更新の結果は残り、使える
    assert store.get("refresh", family_id)["current_hash"] == hash_secret(secret_of(responses["third"]["refresh_token"]))
    assert refresh(client, responses["third"]["refresh_token"]).status_code == 200


def rejection_logs(caplog):
    return [r.getMessage() for r in caplog.records if "refresh token rejected" in r.getMessage()]


def short_hash(family_id):
    return hashlib.sha256(family_id.encode()).hexdigest()[:8]


def test_reused_refresh_token_logs_one_warning_without_secrets(client, caplog):
    first = tokens_for(client)
    second = refresh(client, first["refresh_token"]).json
    refresh(client, second["refresh_token"])
    with caplog.at_level(logging.WARNING, logger="oauth.server"):
        refresh(client, first["refresh_token"])  # 2つ前
    family_id, _, secret = first["refresh_token"].partition(".")
    assert rejection_logs(caplog) == [
        f"refresh token rejected: reason=reuse detected client_id={CLIENT_ID} family={short_hash(family_id)}"]
    assert all(t not in caplog.text for t in (first["refresh_token"], second["refresh_token"], secret, family_id))


def test_previous_refresh_token_after_grace_logs_a_warning(client, clock, caplog):
    first = tokens_for(client)
    refresh(client, first["refresh_token"])
    clock.advance(REFRESH_REUSE_GRACE_SECONDS)
    with caplog.at_level(logging.WARNING, logger="oauth.server"):
        refresh(client, first["refresh_token"])
    assert rejection_logs(caplog) == [f"refresh token rejected: reason=reuse after grace client_id={CLIENT_ID} "
                                      f"family={short_hash(family_id_of(first['refresh_token']))}"]


def test_unknown_family_refresh_token_logs_a_warning(client, caplog):
    first = tokens_for(client)
    with caplog.at_level(logging.WARNING, logger="oauth.server"):
        refresh(client, "unknown." + first["refresh_token"].partition(".")[2])
    assert rejection_logs(caplog) == [
        f"refresh token rejected: reason=unknown family client_id={CLIENT_ID} family={short_hash('unknown')}"]


def test_expired_refresh_token_logs_a_warning(client, store, caplog):
    first = tokens_for(client)
    family_id = first["refresh_token"].partition(".")[0]
    data, _ = store.items[f"refresh#{family_id}"]
    data["expires_at"] = time.time() - 1  # 系列の期限は切れたが、ストアにはまだ残っている
    with caplog.at_level(logging.WARNING, logger="oauth.server"):
        assert refresh(client, first["refresh_token"]).status_code == 400
    assert rejection_logs(caplog) == [
        f"refresh token rejected: reason=expired client_id={CLIENT_ID} family={short_hash(family_id)}"]


@pytest.mark.parametrize("change", [
    lambda rt: {"client_id": OTHER_CLIENT_ID},  # 別のクライアント
    lambda rt: {"refresh_token": "unknown." + rt.partition(".")[2]},  # 知らない系列
    lambda rt: {"refresh_token": "no-dot"},  # 形が正しくない
])
def test_refresh_rejects_invalid_requests(client, change):
    first = tokens_for(client)
    res = refresh(client, **{"refresh_token": first["refresh_token"], **change(first["refresh_token"])})
    assert (res.status_code, res.json["error"]) == (400, "invalid_grant")


def test_refresh_rejects_other_resource(client):
    first = tokens_for(client)
    res = refresh(client, first["refresh_token"], resource="https://other.example/mcp")
    assert res.json["error"] == "invalid_target"


def test_refresh_token_issued_before_the_switch_to_authlib_still_works(client, store):
    # 自作の実装のときに保存した系列（同じ形）と、そのときのリフレッシュトークン
    store.put("refresh", "fam", {
        "id": "fam", "client_id": CLIENT_ID, "subject": {"id": "user-1", "email": "u@example.com"},
        "scope": ["meals:read", "meals:write"], "resource": RESOURCE, "current_hash": hash_secret("secret-1"),
        "expires_at": time.time() + 3600,
    }, 3600)
    body = refresh(client, "fam.secret-1").json
    claims = verify_like_meals(client, body["access_token"])
    # 筋トレの scope は足さない（同意したときの scope のまま。筋トレを使うには同意し直す）
    assert (claims["sub"], claims["sid"], claims["scope"]) == ("user-1", "fam", "meals:read meals:write")


@pytest.mark.parametrize("backend", ["memory", "dynamodb"])
def test_family_stored_without_previous_hash_still_rotates(request, login, clock, backend):
    # previous_hash・rotated_at を足す前に保存した系列（DynamoDB では current_hash の項目もない）
    store = MemoryStore() if backend == "memory" else request.getfixturevalue("dynamodb_store")
    client = make_client(store, login, clock)
    legacy = {
        "id": "fam", "client_id": CLIENT_ID, "subject": {"id": "user-1", "email": "u@example.com"},
        "scope": ["meals:read", "meals:write"], "resource": RESOURCE, "current_hash": hash_secret("secret-1"),
        "expires_at": time.time() + 3600,
    }
    if backend == "memory":
        store.put("refresh", "fam", legacy, 3600)
    else:
        store.table.put_item(Item={"pk": "refresh#fam", "data": json.dumps(legacy),
                                   "expires_at": int(time.time()) + 3600})
    second = refresh(client, "fam.secret-1")
    assert second.status_code == 200, second.json
    stored = store.get("refresh", "fam")
    assert (stored["previous_hash"], stored["rotated_at"]) == (hash_secret("secret-1"), clock.now)
    # 移したあとも、猶予の道とローテーションが使える
    retried = refresh(client, "fam.secret-1")
    assert retried.status_code == 200, retried.json
    assert refresh(client, retried.json["refresh_token"]).status_code == 200


# ---- 失効（/revoke） ----

def revoke(client, token, client_id=CLIENT_ID):
    return client.post("/revoke", data={"token": token, "client_id": client_id})


@pytest.mark.parametrize("which", ["refresh_token", "access_token"])
def test_revoking_either_token_ends_the_connection(client, which):
    tokens = tokens_for(client)
    assert revoke(client, tokens[which]).status_code == 200
    assert refresh(client, tokens["refresh_token"]).json["error"] == "invalid_grant"


@pytest.mark.parametrize("token", ["unknown.secret", "not-a-token", "a.b.c"])
def test_revoking_unknown_token_does_nothing(client, token):
    tokens = tokens_for(client)
    assert revoke(client, token).status_code == 200  # エラーにしない（RFC 7009）
    assert refresh(client, tokens["refresh_token"]).status_code == 200


def test_other_client_cannot_revoke(client):
    tokens = tokens_for(client)
    assert revoke(client, tokens["refresh_token"], OTHER_CLIENT_ID).status_code == 200
    assert refresh(client, tokens["refresh_token"]).status_code == 200  # まだ使える


# ---- 公開する文書 ----

def test_metadata(client):
    metadata = client.get("/.well-known/oauth-authorization-server").json
    assert metadata == {
        "issuer": ISSUER,
        "authorization_endpoint": f"{ISSUER}/authorize",
        "token_endpoint": f"{ISSUER}/token",
        "jwks_uri": f"{ISSUER}/.well-known/jwks.json",
        "revocation_endpoint": f"{ISSUER}/revoke",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "scopes_supported": ["meals:read", "meals:write", "training:read", "training:write",
                             "words:read", "words:write", "vision:read", "vision:write"],
        "authorization_response_iss_parameter_supported": True,
        "client_id_metadata_document_supported": True,
    }
    rfc8414.AuthorizationServerMetadata(metadata).validate(metadata_classes=[rfc9207.AuthorizationServerMetadata])


def test_jwks_publishes_only_the_public_key(client):
    (key,) = client.get("/.well-known/jwks.json").json["keys"]
    assert (key["kid"], key["use"], key["alg"], key["kty"]) == ("authz-key-1", "sig", "RS256", "RSA")
    assert "d" not in key


def test_logout_clears_the_login_page_session(client):
    res = client.get("/logout")
    assert res.headers["Location"] == f"https://login.example/logout?logout_uri={ISSUER}/logged-out"


# ---- PC と Lambda の違い ----

LOCAL_CLIENT_ID = "http://localhost:3005/client-metadata.json"


def app_for(on_lambda: bool, login):
    settings = Settings(
        issuer=ISSUER, hub_resource=RESOURCE, cognito_issuer="", cognito_client_id="", cognito_client_secret="",
        signing_key_pem=new_private_key_pem(), session_secret="test-secret", state_table=None, on_lambda=on_lambda,
    )
    return create_app(settings, store=MemoryStore(), login=login).test_client()  # CIMD の取得は本物（main の組み立て）


def test_lambda_does_not_fetch_localhost_client_id(monkeypatch, login):
    # SSRF の対策：Lambda では、localhost の client_id を取りに行かずにエラー画面にする
    fetched = []
    real_client = httpx.Client
    transport = httpx.MockTransport(lambda request: fetched.append(str(request.url)) or httpx.Response(404))
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: real_client(transport=transport, **kwargs))
    client = app_for(True, login)
    res = client.get("/authorize", query_string=authorize_params(client_id=LOCAL_CLIENT_ID))
    assert res.status_code == 400 and fetched == []
    token = client.post("/token", data=dict(grant_type="authorization_code", code="x", redirect_uri=REDIRECT,
                                             client_id=LOCAL_CLIENT_ID, code_verifier=VERIFIER),
                        base_url="https://authz.example")
    assert token.json["error"] == "invalid_client"


@pytest.mark.parametrize(("on_lambda", "client_id", "fetched_expected"), [
    (True, "https://client.example/metadata.json", False),  # Lambda：Claude と ChatGPT 以外には取りに行かない
    (True, "https://chatgpt.com/oauth/client.json", True),
    (True, "https://claude.ai/oauth/mcp-oauth-client-metadata", True),
    (False, "https://client.example/metadata.json", True),  # PC：絞らない
])
def test_lambda_fetches_metadata_only_from_claude_and_chatgpt(monkeypatch, login, on_lambda, client_id, fetched_expected):
    fetched = []
    real_client = httpx.Client
    transport = httpx.MockTransport(lambda request: fetched.append(str(request.url)) or httpx.Response(404))
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: real_client(transport=transport, **kwargs))
    res = app_for(on_lambda, login).get("/authorize", query_string=authorize_params(client_id=client_id))
    assert res.status_code == 400  # 文書は 404 なので、どちらもエラー画面
    assert fetched == ([client_id] if fetched_expected else [])


def test_local_pc_accepts_localhost_client_id(monkeypatch, login):
    # PC（docs/development.md の手順）では、自分の PC の中のクライアント（MCP Inspector など）を http の localhost で使える
    doc = {"client_id": LOCAL_CLIENT_ID, "client_name": "Local", "redirect_uris": ["http://localhost/callback"]}
    real_client = httpx.Client
    transport = httpx.MockTransport(lambda request: httpx.Response(200, json=doc))
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: real_client(transport=transport, **kwargs))
    client = app_for(False, login)
    res = client.get("/authorize", query_string=authorize_params(
        client_id=LOCAL_CLIENT_ID, redirect_uri="http://localhost:6274/callback"))
    assert res.status_code == 302 and res.headers["Location"].startswith("https://login.example/")
    client.get("/cognito/callback")
    consent = client.post("/consent", data={"decision": "allow"})
    assert consent.headers["Location"].startswith("http://localhost:6274/callback?")
    code = query_of(consent)["code"]
    token = client.post("/token", data=dict(grant_type="authorization_code", code=code,
                                             redirect_uri="http://localhost:6274/callback",
                                             client_id=LOCAL_CLIENT_ID, code_verifier=VERIFIER, resource=RESOURCE))
    assert token.status_code == 200, token.json


# ---- Muse（認可API が自分で公開する CIMD の文書） ----

MUSE_CLIENT_ID = f"{ISSUER}/clients/muse.json"
MUSE_REDIRECT = "https://agent.meta.ai/api/hatch/oauth/callback"


def test_muse_client_metadata_is_published_at_its_client_id(client):
    res = client.get("/clients/muse.json")
    assert res.status_code == 200 and res.mimetype == "application/json"
    assert res.headers["Cache-Control"] == "public, max-age=3600"
    assert "Set-Cookie" not in res.headers
    assert res.json == {
        "client_id": MUSE_CLIENT_ID,
        "client_name": "Muse",
        "redirect_uris": [MUSE_REDIRECT],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
        "scope": "meals:read meals:write training:read training:write",
    }


@pytest.mark.parametrize("path", [
    "/clients/other.json",
    "/clients/muse.json/",
    "/clients/../main.py",
    "/clients/%2e%2e/main.py",
    "/clients/..%2fmain.py",
    "/clients/muse.json/../../.env",
    "/clients/MUSE.json",
    "/clients/muse.json%00",
    "/clients/",
    "/clients",
])
def test_only_the_muse_document_is_served_under_clients(client, path):
    # パスを書き換えても、ほかのファイルは読まれない（パスからファイルを読む作りにしていない）
    assert client.get(path).status_code == 404


def hosted_fetch_guard(monkeypatch):
    """CIMD の取得を記録する（本物の取得の代わり）。自分の文書は取りに行かないことを確かめる。"""
    fetched = []
    real_client = httpx.Client
    transport = httpx.MockTransport(lambda request: fetched.append(str(request.url)) or httpx.Response(404))
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: real_client(transport=transport, **kwargs))
    return fetched


def test_lambda_accepts_muse_without_fetching_its_own_document(monkeypatch, login):
    fetched = hosted_fetch_guard(monkeypatch)
    client = app_for(True, login)
    res = client.get("/authorize", query_string=authorize_params(client_id=MUSE_CLIENT_ID, redirect_uri=MUSE_REDIRECT))
    assert res.status_code == 302 and res.headers["Location"].startswith("https://login.example/")
    page = client.get("/cognito/callback").get_data(as_text=True)
    assert "Muse" in page
    consent = client.post("/consent", data={"decision": "allow"})
    assert consent.status_code == 303 and consent.headers["Location"].startswith(MUSE_REDIRECT + "?")
    code = query_of(consent)["code"]
    token = client.post("/token", data=dict(grant_type="authorization_code", code=code, redirect_uri=MUSE_REDIRECT,
                                             client_id=MUSE_CLIENT_ID, code_verifier=VERIFIER, resource=RESOURCE),
                        base_url=ISSUER)
    assert token.status_code == 200, token.json
    assert claims_of(token.json)["client_id"] == MUSE_CLIENT_ID
    assert fetched == []  # 自分の API Gateway へは取りに行かない


@pytest.mark.parametrize("redirect_uri", [
    MUSE_REDIRECT + "/",
    MUSE_REDIRECT + "/extra",
    MUSE_REDIRECT + "?next=https://evil.example",
    "https://agent.meta.ai.evil.example/api/hatch/oauth/callback",
    "http://agent.meta.ai/api/hatch/oauth/callback",
    REDIRECT,  # 他のクライアントの戻り先
])
def test_muse_rejects_other_redirect_uris(monkeypatch, login, redirect_uri):
    fetched = hosted_fetch_guard(monkeypatch)
    res = app_for(True, login).get("/authorize", query_string=authorize_params(
        client_id=MUSE_CLIENT_ID, redirect_uri=redirect_uri))
    assert res.status_code == 400 and "Location" not in res.headers
    assert fetched == []


@pytest.mark.parametrize("client_id", [
    f"{ISSUER}/clients/other.json",  # 自分のホストのほかのパス
    f"{ISSUER}/clients/muse.json?x=1",
    f"{ISSUER}/clients/muse.json/",
    f"{ISSUER}/.well-known/oauth-authorization-server",
])
def test_lambda_does_not_fetch_other_paths_on_its_own_host(monkeypatch, login, client_id):
    # 自分のホストは取りに行ってよいホストに入れていない。完全に一致する Muse の client_id だけを受け付ける
    fetched = hosted_fetch_guard(monkeypatch)
    res = app_for(True, login).get("/authorize", query_string=authorize_params(
        client_id=client_id, redirect_uri=MUSE_REDIRECT))
    assert res.status_code == 400 and "Location" not in res.headers
    assert fetched == []
