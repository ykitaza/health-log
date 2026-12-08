"""まとめた MCP サーバーの組み立て（副作用のない関数だけ）。設定の読み込みと起動は hub_main.py。

3つのアプリのツールを、それぞれの登録の関数から1つのサーバーに登録する（コードは複製しない）。
- KARADA（services/mcp/connector/karada.py）：食事・筋トレ・期間の材料・レポート。名前の頭は karada_
- ことば（services/words/words/presentation/mcp_tools.py）：名前の頭は kotoba_
- ひのめ（services/vision/vision/presentation/mcp_tools.py）：名前の頭は hinome_
トークンは共有の認可API が出したもので、宛先（aud）がこのサーバーの URL のものだけを受け付ける。
接続のところでは scope を求めず（どれか1つのアプリだけを許したトークンでもつながる）、ツールごとに、そのアプリの MCP が
接続のところで求める scope を確かめる（hub/aggregate.py）。RFC 9728 の文書には3つのアプリの scope をすべて並べる。
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Callable

from mcp.server.auth.provider import TokenVerifier
from mcp.server.auth.routes import create_protected_resource_routes
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver import MCPServer

from connector import karada
from hub.aggregate import App, AppTools, collect
from mcp_connector.errors import unhandled_error
from mcp_connector.request_log import JsonRpcLogMiddleware
from mcp_connector.tools import Session, register_connector_tools
from sync.engine import SyncEngine
from vision.application.service import VisionService
from vision.presentation import mcp_tools as vision_tools
from words.application.service import WordsService
from words.presentation import mcp_tools as words_tools

# 3つのアプリの MCP が使う scope（認可API の HUB_SCOPES と同じ並び）。RFC 9728 の scopes_supported に並べ、クライアントはこれを求める
SUPPORTED_SCOPES = [
    *karada.SUPPORTED_SCOPES,
    words_tools.READ_SCOPE, words_tools.WRITE_SCOPE,
    vision_tools.READ_SCOPE, vision_tools.WRITE_SCOPE,
]

OVERVIEW = """3つのアプリ（KARADA・ことば・ひのめ）のツールを1つにまとめたサーバー。
ツールの名前の頭でアプリが分かる：karada_ は食事と筋トレ（KARADA）、kotoba_ はことば、hinome_ はひのめ。
下の節の決まりは、その節のアプリのツールにだけ当てはめる（結果の last_app_sync_at・app_link も、そのツールのアプリのもの）。
logout は1つだけで、このコネクタの連携（3つのアプリの分）をまとめて終わらせる。"""


def apps(karada_engine: SyncEngine, words: WordsService, vision: VisionService, trusted_issuer: str,
         today: Callable[[], date], now: Callable[[], datetime]) -> list[App]:
    """まとめるアプリ。required_scopes は、それぞれの MCP が接続のところで求める scope（同じ確かめをツールごとにする）。"""
    return [
        App("karada_", "KARADA", karada.INSTRUCTIONS, tuple(karada.REQUIRED_SCOPES),
            lambda mcp: karada.register_karada_tools(mcp, karada_engine, trusted_issuer, today, now),
            # 食事の結果の案内の文（目標が未設定・体重の記録がないとき。meals/presentation/views.py）
            result_names=("record_weight", "set_goals")),
        App("kotoba_", "ことば", words_tools.INSTRUCTIONS, (words_tools.READ_SCOPE, words_tools.WRITE_SCOPE),
            lambda mcp: words_tools.register_words_tools(mcp, words),
            # 消す前の確かめの案内の文（delete_expression の message。words/application/service.py）
            result_names=("move_expression",)),
        App("hinome_", "ひのめ", vision_tools.INSTRUCTIONS, (vision_tools.READ_SCOPE, vision_tools.WRITE_SCOPE),
            lambda mcp: vision_tools.register_vision_tools(mcp, vision)),
    ]


def section(collected: AppTools) -> str:
    """アプリの説明を、ツールの名前を頭付きに書き換え、見出しを1段下げて節にする（決まりの文は変えない）。"""
    body = "\n".join("#" + line if line.startswith("#") else line
                     for line in collected.rename(collected.app.instructions).split("\n"))
    return f"# {collected.app.title}（{collected.app.prefix}）\n{body}"


def instructions(collected: list[AppTools]) -> str:
    return "\n\n".join([OVERVIEW, *(section(c) for c in collected)])


def create_server(
    karada_engine: SyncEngine,
    words: WordsService,
    vision: VisionService,
    token_verifier: TokenVerifier,
    trusted_issuer: str,
    resource_url: str,
    session: Session,
    today: Callable[[], date],
    now: Callable[[], datetime],
) -> MCPServer:
    collected = [collect(app) for app in apps(karada_engine, words, vision, trusted_issuer, today, now)]
    mcp = MCPServer(
        name="health-log",
        title="KARADA・ことば・ひのめ",
        instructions=instructions(collected),
        token_verifier=token_verifier,
        auth=AuthSettings(
            issuer_url=trusted_issuer,
            resource_server_url=resource_url,
            required_scopes=[],  # 接続では求めない。ツールごとに、そのアプリの scope を確かめる（hub/aggregate.py）
            validate_token_resource=False,  # aud はトークンの検証で確かめている
        ),
        tools=[tool for c in collected for tool in c.tools],
        subscriptions=False,  # subscriptions/listen はつながったままの通知の流れ。Lambda（応答をまとめて返す）では 15 秒で切れてエラーになるので出さない
    )
    register_connector_tools(mcp, session)  # logout は1つだけ（各アプリの分は collect が捨てる）
    return mcp


def create_app(mcp: MCPServer, host: str):
    # ステートレスで、応答は SSE ではなく JSON にする（Lambda は応答をまとめて返すため）
    app = mcp.streamable_http_app(streamable_http_path="/mcp", stateless_http=True, json_response=True, host=host)
    app.add_exception_handler(Exception, unhandled_error)  # JWKS が取れないときは 401 ではなく 503
    # RFC 9728 の文書（/.well-known/oauth-protected-resource/mcp）は、SDK の同じ関数で scopes_supported を3つのアプリの分にして先に置く
    # （SDK は required_scopes をそのまま並べるので、接続で求めない scope は出ない）
    auth = mcp.settings.auth
    app.router.routes[:0] = create_protected_resource_routes(
        auth.resource_server_url, [auth.issuer_url], scopes_supported=SUPPORTED_SCOPES)
    return JsonRpcLogMiddleware(app)  # 診断用：どのツールが呼ばれたかをログに出す（引数の値は出さない）
