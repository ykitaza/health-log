"""日付の区切り。日本時間の午前4時で区切る（ことばの words/domain/schedule.py・アプリの DAY_START_HOUR と同じ。夜中は前の日）。"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
DAY_START_HOUR = 4


def business_day(moment: datetime) -> date:
    """その時刻の「日」（日本時間の午前4時で区切る）。"""
    return (moment.astimezone(JST) - timedelta(hours=DAY_START_HOUR)).date()


def jst(text: str | None) -> str | None:
    """同期の時刻（UTC の RFC 3339）を日本時間の ISO 8601（秒まで）にする。"""
    if not text:
        return None
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(JST).isoformat(timespec="seconds")


def jst_day(text: str | None) -> str | None:
    """同期の時刻の「日」（YYYY-MM-DD。午前4時で区切る）。"""
    if not text:
        return None
    return business_day(datetime.fromisoformat(text.replace("Z", "+00:00"))).isoformat()
