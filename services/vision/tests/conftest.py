"""なりたい自分のテストの共通の部品。MCP のツールは通信を通さずに呼び、アクセストークンは検証済みのものに差し替える。"""

import asyncio
import json
from datetime import datetime, timedelta

import pytest
from mcp.server.auth.provider import AccessToken
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from sync.model import to_timestamp
from vision.domain.day import JST
from vision.main import create_engine, create_service
from vision.presentation import mcp_tools

ALL_SCOPES = ["vision:read", "vision:write"]


class Clock:
    """テストの時計（日本時間）。advance で進める。"""

    def __init__(self, at: datetime = datetime(2026, 12, 1, 21, 0, tzinfo=JST)):
        self.at = at

    def __call__(self) -> datetime:
        return self.at

    def advance(self, days: float = 0, hours: float = 0) -> None:
        self.at += timedelta(days=days, hours=hours)


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def engine(clock):
    """同期の受け付けの時刻も、テストの時計に合わせる（版の日などが、テストを流す日によって変わらないように）。"""
    engine = create_engine(None)
    engine.clock = lambda: to_timestamp(clock())
    return engine


@pytest.fixture
def service(engine, clock):
    return create_service(engine, clock)


@pytest.fixture
def call(monkeypatch, service):
    """call(ツール, **引数) で呼び、JSON を返す。call.error(ツール, **引数) は ToolError の文を返す。
    call.login(sub, scopes) で呼ぶ人と scope を変えられる。"""
    current = {"token": AccessToken(token="t", client_id="c", scopes=ALL_SCOPES, subject="alice")}
    monkeypatch.setattr(mcp_tools, "get_access_token", lambda: current["token"])
    mcp = MCPServer(name="test")
    mcp_tools.register_vision_tools(mcp, service)

    def _call(tool: str, **arguments):
        result = asyncio.run(mcp.call_tool(tool, arguments))
        return json.loads(result.content[0].text)

    def error(tool: str, **arguments) -> str:
        with pytest.raises(ToolError) as e:
            asyncio.run(mcp.call_tool(tool, arguments))
        return str(e.value)

    def login(subject, scopes=ALL_SCOPES):
        current["token"] = AccessToken(token="t", client_id="c", scopes=scopes, subject=subject)

    _call.login, _call.mcp, _call.error = login, mcp, error
    return _call
