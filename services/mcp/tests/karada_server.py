"""テストで使う、KARADA のツールだけを載せた MCP サーバーの組み立て（副作用のない関数だけ）。

KARADA だけの MCP（MealsFunction・services/mcp/main.py）は、3つのアプリをまとめた MCP（services/hub）に移って消した。
ツールの登録（connector/karada.py）はまとめた MCP がそのまま使うので、その中身（食事・筋トレ・レポート・期間の材料と、
コンテキストをまたぐポートのつなぎ）を、KARADA のツールだけのサーバーで HTTP を通して確かめる。
名前の頭（karada_）やツールごとの scope の確かめは、まとめた MCP のテスト（services/hub/tests）が見る。
"""

from datetime import datetime

from mcp.server.auth.provider import TokenVerifier
from mcp.server.auth.routes import create_protected_resource_routes
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver import MCPServer

from composition.adapters import BodyRecordWeights  # noqa: F401  テストがここから使う
from composition.body_data import SyncedBodyData  # noqa: F401  テストがここから使う
from composition.clock import JST, today
from composition.registry import create_registry  # noqa: F401  テストがここから使う
from connector.karada import INSTRUCTIONS, REQUIRED_SCOPES, SUPPORTED_SCOPES, register_karada_tools
from mcp_connector.errors import unhandled_error
from mcp_connector.request_log import JsonRpcLogMiddleware
from mcp_connector.tools import Session, register_connector_tools
from sync.engine import SyncEngine
from training.main import create_commands, create_queries  # noqa: F401  テストがここから使う


def now() -> datetime:
    return datetime.now(JST)


def create_server(
    engine: SyncEngine,
    token_verifier: TokenVerifier,
    trusted_issuer: str,
    resource_url: str,
    session: Session,
    today=today,
    now=now,
) -> MCPServer:
    mcp = MCPServer(
        name="karada",
        title="KARADA",
        instructions=INSTRUCTIONS,
        token_verifier=token_verifier,
        auth=AuthSettings(
            issuer_url=trusted_issuer,
            resource_server_url=resource_url,
            required_scopes=REQUIRED_SCOPES,  # 足りなければ SDK が 403 を返す
            validate_token_resource=False,
        ),
        subscriptions=False,
    )
    register_karada_tools(mcp, engine, trusted_issuer, today, now)
    register_connector_tools(mcp, session)
    return mcp


def create_app(mcp: MCPServer, host: str):
    # ステートレスで、応答は SSE ではなく JSON にする（まとめた MCP と同じ）
    app = mcp.streamable_http_app(streamable_http_path="/mcp", stateless_http=True, json_response=True, host=host)
    app.add_exception_handler(Exception, unhandled_error)
    # RFC 9728 の文書は、scopes_supported を KARADA の4つにして先に置く（SDK は required_scopes をそのまま並べるため）
    auth = mcp.settings.auth
    app.router.routes[:0] = create_protected_resource_routes(
        auth.resource_server_url, [auth.issuer_url], scopes_supported=SUPPORTED_SCOPES)
    return JsonRpcLogMiddleware(app)
