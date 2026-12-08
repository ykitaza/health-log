"""診断のログのミドルウェア（JsonRpcLogMiddleware）を確かめる。"""

import anyio

from mcp_connector.request_log import JsonRpcLogMiddleware


def test_本文は1回だけ渡し_そのあとは元の_receive_に任せる():
    # すぐに本文を返し続けると、SDK の切断の見張り（receive を待つループ）が空回りしてイベントループを止める
    # （subscriptions/listen が返らず、Lambda が 15 秒で切れた）
    upstream = [{"type": "http.request", "body": b'{"jsonrpc":"2.0",', "more_body": True},
                {"type": "http.request", "body": b'"id":1,"method":"tools/list"}', "more_body": False},
                {"type": "http.disconnect"}]
    seen = []

    async def receive():
        return upstream.pop(0)

    async def app(scope, receive, send):
        seen.append(await receive())
        seen.append(await receive())

    async def send(message):
        pass

    anyio.run(JsonRpcLogMiddleware(app), {"type": "http", "method": "POST"}, receive, send)

    assert seen == [{"type": "http.request", "body": b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}', "more_body": False},
                    {"type": "http.disconnect"}]
