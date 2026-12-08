"""届いた写真（photo_proposal）の画像の URL と元のページの URL の決まり（docs/vision-design.md の「届いた写真」）。

サーバーは URL を取りに行かない（HEAD も送らない）。画像を読むのはアプリ（本人の端末）だけで、アプリも同じ決まりで
もう一度確かめ、リダイレクトの先と、名前を引いた先の IP も確かめる。ここで断るのは、取りに行く前に分かるもの：
- https だけ（http・data・file・javascript などは断る）
- 長さ（2000 文字まで）、空白・制御文字
- ユーザー情報（user:pass@）を含む URL
- 443 以外のポート
- IP アドレスをそのまま書いたホスト（10 進・16 進・8 進の書き方も）と、localhost・.local・.internal などの内向きの名前
同じケースを testdata/vision/photo_urls.json に置き、アプリ（jest）とネイティブ（JUnit）でも確かめる。
"""

from __future__ import annotations

import re
from urllib.parse import urlsplit

MAX_URL = 2000
# 内向きの名前（RFC 6761・6762・8375 と、よく使われるもの）
BLOCKED_HOSTS = frozenset({"localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback", "metadata.google.internal"})
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa", ".localdomain",
                    ".test", ".invalid", ".example", ".onion", ".arpa")
_HOST = re.compile(r"^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
_NUMERIC_LABEL = re.compile(r"^(0x[0-9a-f]*|[0-9]+)$")
_BAD_CHARS = re.compile(r"[\s\x00-\x1f\x7f\\]")


def photo_url_problem(url: object) -> str | None:
    """画像や元のページの URL として受け付けないなら、その理由。受け付けるなら None。"""
    if not isinstance(url, str) or not url:
        return "URL がありません"
    if len(url) > MAX_URL:
        return f"URL は {MAX_URL} 文字までです"
    if _BAD_CHARS.search(url):
        return "URL に空白や制御文字は使えません"
    if not url.startswith("https://"):
        return "URL は https:// で始まるものだけです"
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return "URL の形が正しくありません"
    if "@" in parts.netloc:
        return "ユーザー名やパスワードを含む URL は使えません"
    if port not in (None, 443):
        return "443 以外のポートの URL は使えません"
    host = (parts.hostname or "").rstrip(".")
    if not host:
        return "URL にホストがありません"
    if host.startswith("[") or ":" in host:
        return "IP アドレスの URL は使えません"
    if not _HOST.match(host):
        return "ホストの名前の形が正しくありません（IP アドレスや内向きの名前は使えません）"
    if _NUMERIC_LABEL.match(host.rsplit(".", 1)[-1]):
        return "IP アドレスの URL は使えません"
    if host in BLOCKED_HOSTS or host.endswith(BLOCKED_SUFFIXES):
        return "内向きのホストの URL は使えません"
    return None


def photo_url_allowed(url: object) -> bool:
    return photo_url_problem(url) is None
