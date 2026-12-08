"""レポートの種類（report）を、同期の仕組み（sync）に登録する。項目は docs/api/app-api.yaml の ReportFields と同じ。

書くのは MCP（save_report）だけ。アプリは読むのと消すのと、次の一歩のチェック（next_steps_done）だけなので、アプリから届く変更は
update と delete だけを受け付け、update で書けるのは next_steps_done だけにする（app_ops・app_fields）。
next_steps_done は済んだ次の一歩の番号（0 から。小さい順、重なりなし）。レポートは保存したら変えない（次の一歩の並びも変わらない）ので、
番号で指せる。MCP は書かない（save_report は持たせない）。
scope は筋トレと同じ torelog-api/training.read・training.write（レポートは筋トレと食事の両方をまとめるので、MCP では
接続のところで食事の scope、ツールで筋トレの scope を確かめる。新しい scope は作らない）。
上限は domain/report.py と同じ。
フェーズの振り返り（kind が phase）は、どのフェーズかを phase_id に持つ（項目を足しただけで、キーや今までの項目の形は変えない）。
"""

from __future__ import annotations

import json
from datetime import date
from typing import Annotated

from pydantic import AfterValidator, Field

from reports.domain.report import (
    MAX_BODY,
    MAX_HEADLINE,
    MAX_HIGHLIGHT_TEXT,
    MAX_HIGHLIGHTS,
    MAX_LABEL,
    MAX_LINK_BASIS,
    MAX_LINK_TEXT,
    MAX_LINKS,
    MAX_METRIC_VALUE,
    MAX_NEXT_STEP_TEXT,
    MAX_NEXT_STEPS,
    MAX_PERIOD_DAYS,
    MAX_PHASE_PERIOD_DAYS,
    MAX_REVIEW_TEXT,
    MAX_TITLE,
    MAX_UNIT,
    AreaName,
    KindName,
    ReviewTargetName,
    ToneName,
)
from sync.fields import Day, FieldsModel, Ref
from sync.registry import UUID_PATTERN, EntitySpec, Registry, Rejection

AREA = "training"
ENTITY = "report"
# 項目を JSON（日本語は \uXXXX）にしたときの大きさの上限。変更の記録には項目と今の状態の2つが入るので、
# 2倍しても DynamoDB の1項目（400KB）に収まるようにする。日本語だけの本文 20,000 字は 120KB ほど。
# 絵文字（1字が \uXXXX\uXXXX の12バイト）が多いと字数の上限より先にこちらで断る
MAX_ENCODED_BYTES = 150_000
APP_FIELD = "next_steps_done"  # アプリが書ける、ただ1つの項目
REQUIRED = ("title", "body", "kind")  # create で要る項目。読む側（sync_repository.py の report_from_state）も、これがそろったものだけを読む


def _not_blank(text: str) -> str:
    if not text.strip():
        raise ValueError("空白だけにはできません")
    return text


def _sorted_unique(done: list[int]) -> list[int]:
    if done != sorted(set(done)):
        raise ValueError("小さい順に、重ならないように並べてください")
    return done


Number = Annotated[float, Field(ge=-MAX_METRIC_VALUE, le=MAX_METRIC_VALUE)]


class MetricFields(FieldsModel):
    label: Annotated[str, Field(min_length=1, max_length=MAX_LABEL), AfterValidator(_not_blank)]
    value: Number
    unit: Annotated[str, Field(max_length=MAX_UNIT)] = ""
    delta: Number | None = None
    delta_good: bool | None = None


class HighlightFields(FieldsModel):
    area: AreaName
    tone: ToneName
    text: Annotated[str, Field(min_length=1, max_length=MAX_HIGHLIGHT_TEXT), AfterValidator(_not_blank)]
    metric: MetricFields | None = None


class LinkFields(FieldsModel):
    from_area: AreaName
    to_area: AreaName
    text: Annotated[str, Field(min_length=1, max_length=MAX_LINK_TEXT), AfterValidator(_not_blank)]
    basis: Annotated[str, Field(min_length=1, max_length=MAX_LINK_BASIS), AfterValidator(_not_blank)] | None = None


class ReviewFields(FieldsModel):
    text: Annotated[str, Field(min_length=1, max_length=MAX_REVIEW_TEXT), AfterValidator(_not_blank)]
    target: ReviewTargetName | None = None


class ReportFields(FieldsModel):
    title: Annotated[str, Field(min_length=1, max_length=MAX_TITLE), AfterValidator(_not_blank)] = None
    body: Annotated[str, Field(max_length=MAX_BODY)] = None  # Markdown。アプリは文字として表示するだけ
    kind: KindName = None
    period_start: Day | None = None
    period_end: Day | None = None
    overall_tone: ToneName | None = None
    headline: Annotated[str, Field(max_length=MAX_HEADLINE)] = None
    highlights: Annotated[list[HighlightFields], Field(max_length=MAX_HIGHLIGHTS)] = None
    next_steps: Annotated[list[Annotated[str, Field(min_length=1, max_length=MAX_NEXT_STEP_TEXT),
                                          AfterValidator(_not_blank)]], Field(max_length=MAX_NEXT_STEPS)] = None
    links: Annotated[list[LinkFields], Field(max_length=MAX_LINKS)] = None  # 分野をまたぐ気づき（つながり）
    review: ReviewFields | None = None  # 目標の見直し
    # 済んだ次の一歩の番号（アプリのホームとレポートの中身のチェック）。アプリだけが書く
    next_steps_done: Annotated[list[Annotated[int, Field(ge=0, lt=MAX_NEXT_STEPS)]], Field(max_length=MAX_NEXT_STEPS),
                               AfterValidator(_sorted_unique)] = None
    # どのフェーズの振り返りか（kind が phase のときだけ。フェーズ phase の ID。ほかの種類のレポートは持たない）
    phase_id: Ref | None = None


def encoded_size(value: object) -> int:
    """保存するときの JSON の大きさ（バイト）。ストアは ensure_ascii のまま書くので同じ形で数える。"""
    return len(json.dumps(value))


def _check(entity_id: str, fields: dict) -> Rejection | None:
    if encoded_size(fields) > MAX_ENCODED_BYTES:
        return Rejection("invalid_fields", "レポートが大きすぎます。本文を短くしてください（絵文字が多いと字数より先に上限に届きます）",
                         ({"field": "fields.body", "message": f"JSON で {MAX_ENCODED_BYTES} バイトまで"},))
    start, end = fields.get("period_start"), fields.get("period_end")
    kind = fields.get("kind")
    if start and end:
        days = (date.fromisoformat(end) - date.fromisoformat(start)).days
        max_days = MAX_PHASE_PERIOD_DAYS if kind == "phase" else MAX_PERIOD_DAYS
        if not 0 <= days < max_days:
            return Rejection("invalid_fields", f"期間は period_start から period_end まで（{max_days}日以内）にしてください",
                             ({"field": "fields.period_end", "message": "period_start と同じか後の日"},))
    # フェーズの振り返りは、どのフェーズかと期間が要る。ほかの種類は phase_id を持たない（kind のない変更＝アプリのチェックは見ない）
    if kind == "phase" and not (fields.get("phase_id") and start and end):
        return Rejection("invalid_fields", "フェーズの振り返り（phase）は、phase_id と期間（period_start・period_end）を入れてください",
                         ({"field": "fields.phase_id", "message": "フェーズの ID"},))
    if kind is not None and kind != "phase" and fields.get("phase_id") is not None:
        return Rejection("invalid_fields", "phase_id はフェーズの振り返り（kind が phase）だけが持ちます",
                         ({"field": "fields.phase_id", "message": "phase のときだけ"},))
    if fields.get("kind") == "daily" and not (start and start == end):
        return Rejection("invalid_fields", "日のまとめ（daily）は、period_start と period_end を同じ日にしてください",
                         ({"field": "fields.period_end", "message": "period_start と同じ日"},))
    return None


def register(registry: Registry) -> None:
    registry.register(ENTITY, EntitySpec(
        ReportFields, REQUIRED, AREA,
        valid_id=lambda entity_id: bool(UUID_PATTERN.match(entity_id)), check=_check,
        app_ops=("update", "delete"), app_fields=(APP_FIELD,)))
