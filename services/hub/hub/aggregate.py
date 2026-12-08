"""アプリごとのツールを、名前の頭（karada_・kotoba_・hinome_）を付けて1つのサーバーにまとめる部品。

ツールの中身は各アプリの登録の関数（register_*_tools）がそのまま作る。ここでは次のことだけをする。
- アプリごとに、認証のない下書きのサーバー（MCPServer）に登録させ、できたツールを取り出す
- 名前に頭を付け、説明（ツールの説明・引数の説明・サーバーの説明）の中の自分のツールの名前も、頭を付けた名前に書き換える
- 呼ぶ前に、そのアプリの MCP が接続のところで求める scope を確かめる（それぞれの MCP と同じ。足りなければ ToolError）。
  ツールの中の確かめ（筋トレの scope、ことば・ひのめの subject）は、そのまま2つ目の確かめとして残る
- サーバーが作る文のうち、ツールの名前を案内するもの（ToolError の文と、結果の決まった案内の文）も、頭を付けた名前に書き換える。
  結果には利用者の書いた文が入るので、結果は App.result_names に挙げた名前だけを書き換える（ほかの文字は変えない）
- logout は各アプリの分を捨て、まとめたサーバーに1つだけ置く（組み立ての hub_main.py）
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Callable

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.mcpserver.tools.base import Tool

# MCP のツールの名前に使える文字と長さ（SEP-986。Claude・ChatGPT が受け付ける形）
TOOL_NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
# 各アプリの logout は使わない（まとめたサーバーの logout が、この連携をまとめて終わらせる）
DROPPED = ("logout",)


@dataclass(frozen=True)
class App:
    """まとめるアプリ1つ。"""

    prefix: str  # ツールの名前の頭（karada_ など）
    title: str  # 説明の見出し・エラーに出す名前（KARADA・ことば・ひのめ）
    instructions: str  # そのアプリの MCP のサーバーの説明（そのまま）
    required_scopes: tuple[str, ...]  # そのアプリの MCP が接続のところで求める scope
    register: Callable[[MCPServer], None]  # 下書きのサーバーにツールを登録する
    # 結果の中のサーバーの案内の文（例「… set_goals を呼んでください」）に出てくるツールの名前。結果ではこれだけを書き換える
    result_names: tuple[str, ...] = ()


@dataclass(frozen=True)
class AppTools:
    app: App
    names: dict[str, str]  # 元の名前 → 頭を付けた名前
    tools: list[Tool]

    def rename(self, text: str) -> str:
        return rename(text, self.names)


def rename(text: str, names: dict[str, str]) -> str:
    """文の中のツールの名前（英数字と _ の切れ目にあるもの）を、頭を付けた名前に書き換える。

    日本語の文字は \\b の切れ目にならないので（「statsで」）、前後が英数字・_ でないことで見る。
    すでに頭の付いた名前（karada_record_meal）は、前が _ なので二重に付けない。長い名前から先に置き換える。
    """
    if not names:
        return text
    pattern = re.compile(
        r"(?<![A-Za-z0-9_])(" + "|".join(re.escape(n) for n in sorted(names, key=len, reverse=True)) + r")(?![A-Za-z0-9_])")
    return pattern.sub(lambda m: names[m.group(1)], text)


def _rename_values(value: Any, names: dict[str, str]) -> Any:
    """結果（dict・list・文字）の中の文字の値を書き換える。キーは変えない。"""
    if isinstance(value, str):
        return rename(value, names)
    if isinstance(value, dict):
        return {k: _rename_values(v, names) for k, v in value.items()}
    if isinstance(value, list):
        return [_rename_values(v, names) for v in value]
    return value


def _rename_schema(value: Any, names: dict[str, str]) -> Any:
    """引数の JSON Schema のうち、description の文だけを書き換える（キーや型の名前は変えない）。"""
    if isinstance(value, dict):
        return {k: (rename(v, names) if k == "description" and isinstance(v, str) else _rename_schema(v, names))
                for k, v in value.items()}
    if isinstance(value, list):
        return [_rename_schema(v, names) for v in value]
    return value


def collect(app: App) -> AppTools:
    """app のツールを下書きのサーバーに登録させ、頭を付けて scope を確かめるツールにして返す。"""
    draft = MCPServer(name=app.prefix.rstrip("_"))
    app.register(draft)
    originals = [t for t in draft._tool_manager.list_tools() if t.name not in DROPPED]  # 登録の結果を読むだけ
    names = {t.name: app.prefix + t.name for t in originals}
    tools = []
    for tool in originals:
        name = names[tool.name]
        if not TOOL_NAME.match(name):
            raise ValueError(f"ツールの名前に使えない形です：{name}")
        tools.append(tool.model_copy(update={
            "name": name,
            "description": rename(tool.description, names),
            "parameters": _rename_schema(tool.parameters, names),
            "fn": _guarded(tool, app, names),
            "is_async": True,
        }))
    return AppTools(app, names, tools)


def _guarded(tool: Tool, app: App, names: dict[str, str]):
    """呼ぶ前に、app の MCP が接続のところで求める scope を確かめる。中身（tool.fn）は変えない。"""
    fn, is_async = tool.fn, tool.is_async
    in_results = {n: names[n] for n in app.result_names if n in names}

    async def guarded(**kwargs):
        token = get_access_token()  # SDK が検証済みのアクセストークン（aud がまとめた MCP のもの）
        missing = [s for s in app.required_scopes if token is None or s not in token.scopes]
        if missing:
            raise ToolError(
                f"{app.title}を使う許可（{' '.join(missing)}）がありません。"
                "利用者に、コネクタの連携をいったん解除してつなぎ直し、同意画面で許可するよう伝えてください。")
        try:
            if is_async:
                result = await fn(**kwargs)
            else:
                import anyio

                result = await anyio.to_thread.run_sync(lambda: fn(**kwargs))
        except ToolError as e:
            raise ToolError(rename(str(e), names)) from e  # 「list_exercises で確かめて」などの案内を、頭を付けた名前にする
        return _rename_values(result, in_results) if in_results else result

    return guarded
