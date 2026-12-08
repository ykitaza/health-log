"""テスト用の部品：ASGI のアプリに POST を1回送り、応答を受け取る（まとめた MCP と KARADA のツールのテストが使う）。

httpx2 の ASGITransport と違い、本文を渡したあとの receive は応答が終わるまで待つ（Lambda の中の uvicorn と同じ）。
応答が返らない（流れのまま終わらない・空回りする）ときに、テストが止まらずに失敗するよう、別のスレッドで動かして待つ時間を区切る。
"""

import json
import threading

import anyio

# 2026-07-28 の版のリクエストに付ける _meta（版・クライアント・capabilities）
MODERN_VERSION = "2026-07-28"
MODERN_META = {
    "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
    "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"},
    "io.modelcontextprotocol/clientCapabilities": {},
}


def modern_request(method: str, params: dict | None = None, bearer: str | None = None) -> tuple[dict, dict]:
    """2026-07-28 の版の JSON-RPC のリクエスト（本文とヘッダー）を作る。"""
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": {"_meta": MODERN_META, **(params or {})}}
    headers = {"accept": "application/json, text/event-stream", "mcp-protocol-version": MODERN_VERSION,
               "mcp-method": method}
    if bearer:
        headers["authorization"] = f"Bearer {bearer}"
    return body, headers


async def _post(app, path: str, body: dict, headers: dict, host: str) -> tuple[int, dict, bytes]:
    raw = json.dumps(body).encode()
    pending = [{"type": "http.request", "body": raw, "more_body": False}]
    finished = anyio.Event()
    sent = []

    async def receive():
        if pending:
            return pending.pop()
        await finished.wait()  # 本文のあとは、応答が終わる（切断する）まで待つ
        return {"type": "http.disconnect"}

    async def send(message):
        sent.append(message)
        if message["type"] == "http.response.body" and not message.get("more_body", False):
            finished.set()

    all_headers = {"host": host, "content-type": "application/json", "content-length": str(len(raw)), **headers}
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http",
             "path": path, "raw_path": path.encode(), "query_string": b"", "root_path": "",
             "headers": [(k.lower().encode(), v.encode()) for k, v in all_headers.items()],
             "client": ("127.0.0.1", 50000), "server": tuple(host.split(":")) if ":" in host else (host, 80)}
    await app(scope, receive, send)
    start = next(m for m in sent if m["type"] == "http.response.start")
    response_headers = {k.decode().lower(): v.decode() for k, v in start.get("headers", [])}
    return start["status"], response_headers, b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")


def post_once(mcp, app, body: dict, headers: dict, *, host: str, path: str = "/mcp",
              timeout: float = 5.0) -> tuple[int, dict, bytes]:
    """mcp のセッションの管理を動かして、app に POST を1回送る。timeout 秒で返らなければ失敗にする。"""
    result: list = []

    async def go():
        async with mcp.session_manager.run():
            with anyio.fail_after(timeout):
                return await _post(app, path, body, headers, host)

    def target():
        try:
            result.append(("ok", anyio.run(go)))
        except BaseException as e:  # noqa: BLE001  スレッドの外へ渡す
            result.append(("error", e))

    # イベントループが空回りすると fail_after も効かないので、スレッドの外で待つ時間を区切る
    thread = threading.Thread(target=target, daemon=True)
    thread.start()
    thread.join(timeout + 5)
    if thread.is_alive() or not result:
        raise AssertionError(f"{timeout} 秒たっても応答が返らない（流れのまま終わらないか、空回りしている）")
    kind, value = result[0]
    if kind == "error":
        raise value
    return value
