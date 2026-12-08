"""3つのアプリをまとめた MCP サーバーの起動（設定の読み込みと DI）。Lambda Web Adapter の上で uvicorn が動かす（cdk/build-lambda.sh の run.sh）。

組み立ては hub/server.py。ここでは、3つのテーブルの同期の仕組み（KARADA・ことば・ひのめ）とトークンの検証・logout を作ってつなぐ。
"""

import logging
import os
from dataclasses import dataclass
from datetime import datetime

from composition.clock import JST, today
from composition.registry import create_registry
from hub.server import create_app, create_server
from mcp_connector.access_token_verifier import AuthzApiTokenVerifier
from mcp_connector.authz_session import AuthzApiSession
from sync.engine import SyncEngine
from sync.store import DynamoDBSyncStore, InMemorySyncStore
from vision.main import create_engine as create_vision_engine
from vision.main import create_service as create_vision_service
from words.main import create_engine as create_words_engine
from words.main import create_service as create_words_service

LOCAL_PORT = 8004  # PC で動かすとき（認可API の HUB_RESOURCE の既定と同じ）


def now() -> datetime:
    return datetime.now(JST)


@dataclass(frozen=True)
class Settings:
    trusted_issuer: str  # 信じる認可API（アクセストークンの iss）
    resource_url: str  # このMCPサーバーの名前（RFC 8707 の resource、アクセストークンの aud）
    meals_table: str | None  # None ならメモリーに置く（PC 用）
    words_table: str | None
    vision_table: str | None
    on_lambda: bool


def load_settings() -> Settings:
    trusted_issuer = os.environ.get("AUTHZ_ISSUER", "http://localhost:3000").rstrip("/")
    tables = [os.environ.get(name) for name in ("MEALS_TABLE", "WORDS_TABLE", "VISION_TABLE")]
    if "AWS_LAMBDA_FUNCTION_NAME" not in os.environ:
        return Settings(trusted_issuer, f"http://localhost:{LOCAL_PORT}/mcp", *tables, on_lambda=False)

    import boto3  # Lambda の実行環境に入っている

    # 自分の URL（HTTP API）は作成後に決まるので、CDK が SSM に書いたものを読む（/cognito-study/hub/url）
    own_url = boto3.client("ssm").get_parameter(Name=os.environ["MCP_URL_PARAM"])["Parameter"]["Value"]
    return Settings(trusted_issuer, own_url.rstrip("/") + "/mcp", *tables, on_lambda=True)


def create_karada_engine(table_name: str | None) -> SyncEngine:
    registry = create_registry()
    if table_name:
        return SyncEngine(DynamoDBSyncStore(table_name, registry.index_key), registry)
    return SyncEngine(InMemorySyncStore(registry.index_key), registry)  # PC：メモリーに置く（止めると消える）


settings = load_settings()
mcp = create_server(
    create_karada_engine(settings.meals_table),
    create_words_service(create_words_engine(settings.words_table), now),
    create_vision_service(create_vision_engine(settings.vision_table), now),
    token_verifier=AuthzApiTokenVerifier(settings.trusted_issuer, settings.resource_url),
    trusted_issuer=settings.trusted_issuer,
    resource_url=settings.resource_url,
    session=AuthzApiSession(settings.trusted_issuer),
    today=today,
    now=now,
)
# PC では 127.0.0.1 で待ち受ける（SDK が DNS リバインディング対策を自動で入れる）。Lambda では 0.0.0.0
HOST = "0.0.0.0" if settings.on_lambda else "127.0.0.1"
app = create_app(mcp, HOST)
logging.getLogger("mcp.requests").setLevel(logging.INFO)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=HOST, port=LOCAL_PORT)
