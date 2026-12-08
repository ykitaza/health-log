"""組み立て（DI）。設定を読み、PC か Lambda かで差し込むものを選んで、Flask のアプリを作る。

PC：uv run flask --app main run --port 3000
Lambda：gunicorn "main:create_app()"（cdk/build-lambda.sh の run.sh）
"""

import time
from collections.abc import Callable

from flask import Flask
from werkzeug.middleware.proxy_fix import ProxyFix

from infrastructure.cimd_client_directory import CimdClientDirectory
from infrastructure.settings import Settings, load_settings
from infrastructure.stores import DynamoDBStore, MemoryStore
from oauth.resource_indicators import ResourceServer
from oauth.server import AuthorizationServer
from oauth.store import Store
from presentation.routes import LoginGateway, create_blueprint

# MCP サーバーで使える scope。名前は「対象:操作」（アプリ用の API の torelog-api/meals.read とは別の名前空間）。
# KARADA（食事と筋トレ）の分
MCP_SCOPES = ("meals:read", "meals:write", "training:read", "training:write")
# ことばの分（docs/words-design.md の「MCP の宛先」）
WORDS_SCOPES = ("words:read", "words:write")
# ひのめ（旧称 なりたい自分）の分（docs/vision-design.md の「MCP」）
VISION_SCOPES = ("vision:read", "vision:write")
# 3つのアプリをまとめた MCP サーバー（services/hub）で使える scope。3つのアプリの分をすべて（MCP がツールごとに確かめる）
HUB_SCOPES = MCP_SCOPES + WORDS_SCOPES + VISION_SCOPES
HUB_NAME = "KARADA・ことば・ひのめ"  # 同意画面の見出し
# Lambda で CIMD の文書を取りに行ってよいホスト。使うクライアントは Claude（claude.ai と Claude Code）と ChatGPT、
# それと下の Muse（文書は自分で公開し、取りに行かない）だけなので、ほかのホストには取りに行かない
# （知らないクライアントを断り、外への通信を絞る）。PC で動かすときは絞らない（MCP Inspector など）
CIMD_ALLOWED_HOSTS = frozenset({"claude.ai", "chatgpt.com"})
# Muse（Meta のアシスタント）は CIMD の文書を自分で公開していないので、認可API が代わりに公開する（#211）。
# client_id はこの文書の URL。返すのはこの決まった1つだけで、パスからファイルを読むことはしない
MUSE_CLIENT_PATH = "/clients/muse.json"
MUSE_REDIRECT_URI = "https://agent.meta.ai/api/hatch/oauth/callback"


def muse_client_metadata(issuer: str) -> dict:
    return {
        "client_id": f"{issuer}{MUSE_CLIENT_PATH}",
        "client_name": "Muse",
        "redirect_uris": [MUSE_REDIRECT_URI],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",  # シークレットを持たない（PKCE で確かめる）
        "scope": " ".join(MCP_SCOPES),
    }


def create_app(
    settings: Settings | None = None,
    *,
    store: Store | None = None,
    clients: CimdClientDirectory | None = None,
    login: LoginGateway | None = None,
    clock: Callable[[], float] = time.time,
) -> Flask:
    settings = settings or load_settings()
    app = Flask(__name__, static_folder=None)  # 静的ファイルは配らない
    # ブラウザのセッション（署名付き Cookie）。Authlib の state・nonce と、進行中の認可リクエストの ID を入れる
    app.config.update(
        SECRET_KEY=settings.session_secret,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=settings.on_lambda,
    )
    if settings.on_lambda:
        # API Gateway が https で受けたことを X-Forwarded-Proto で知る（Authlib は https でない要求を断る）
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=0, x_proto=1, x_host=0, x_port=0, x_prefix=0)

    if store is None:
        store = DynamoDBStore(settings.state_table) if settings.state_table else MemoryStore()
    # 知っているリソースサーバーと、そこで使える scope。信頼関係は手で設定する。
    # 3つのアプリ（KARADA・ことば・ひのめ）をまとめた MCP サーバーだけ（アプリごとの MCP は、まとめた MCP に移して消した）。
    # resource を送らないクライアントも、ここ宛てにする
    hub = ResourceServer(settings.hub_resource, HUB_SCOPES, HUB_NAME)
    resource_servers = [hub]
    # localhost の http の client_id（MCP Inspector など）は PC で動かすときだけ認める（Lambda では SSRF になる）
    local = not settings.on_lambda
    server = AuthorizationServer(settings.issuer, settings.signing_key_pem, store, resource_servers,
                                 default_resource_server=hub, allow_loopback_http=local,
                                 refresh_reuse_grace_seconds=settings.refresh_reuse_grace_seconds, clock=clock)
    if login is None:
        from infrastructure.cognito_login import CognitoLogin

        login = CognitoLogin(
            app,
            issuer=settings.cognito_issuer,
            client_id=settings.cognito_client_id,
            client_secret=settings.cognito_client_secret,
            redirect_uri=f"{settings.issuer}/cognito/callback",
        )
    muse = muse_client_metadata(settings.issuer)
    if clients is None:
        clients = CimdClientDirectory(allow_loopback_http=local, allowed_hosts=None if local else CIMD_ALLOWED_HOSTS,
                                      hosted={muse["client_id"]: muse})
    app.register_blueprint(create_blueprint(server, clients, store, login, muse))
    return app
