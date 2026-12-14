"""なりたい自分の種類を、同期の仕組み（sync）に登録する。項目と範囲は docs/vision-design.md の「データ」と同じ。

vision の種類は VisionTable 用の別の Registry（create_registry）に登録する。KARADA・ことばのアプリ用の API と同期の流れには入らない。
scope の対象（area）は training（torelog-api/training.read・training.write）。ログインの情報を KARADA と共通にし、
新しい scope を作らないため（ことばと同じ）。
種類ごとの決まり：
- aspiration（場面）：言葉の5つ（text・reaction・why・short_name・self_image）はアプリが組で送る。件数（1人100件）は書く側
- aspiration_version（言葉の版）・practice（そのためにすること）・small_step（小さな一歩）・realized_moment（叶った瞬間）：
  場面と一緒に消える（owner）。消すときは、書く側が場面の delete と一緒に子の delete を書く
- 版の practices（することの案）は、Claude の版だけが持つ JSON。null は「することは変えない」。最初の一歩の案は small_step と同じ決まり
- small_step の practice_id：そのためにすることの最初の一歩なら、その practice の ID。null は すぐできる一歩（前からある形）。
  することを消すときは、書く側がその一歩も一緒に消す
- nudge_app（出すアプリ）：ID はパッケージ名から決める（違えば断る）
- nudge_setting（出さない時間）：1人に1つで ID は current。アプリからは create・update・restore だけ
- photo（写真の情報）：写真そのものは入れない。URL から選んだ写真は、クレジットと元のページ（credit・source_url）を持つ
- photo_proposal（届いた写真）：MCP（suggest_photo）が作り、アプリは status・decided_at だけを変える（と、場面と一緒に消す）。
  画像の URL と元のページは https だけ（domain/photo_url.py）。サーバーは URL を取りに行かない
- 並びのキー（LSI by_day）は使わない（件数が少なく、全部を読んでから並べる）
項目ごとに後勝ちで当てはめるので、項目の組み合わせは、同じ変更に両方の項目があるときだけ確かめる。
"""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import Field

from sync.fields import Day, FieldsModel, Moment, Ref, SortOrder
from sync.registry import UUID_PATTERN, EntitySpec, Registry, Rejection
from vision.domain import model as m
from vision.domain.catalog import NUDGE_SETTING_ID, nudge_app_id
from vision.domain.photo_url import photo_url_problem

AREA = "training"
ASPIRATION, VERSION, SMALL_STEP, REALIZED_MOMENT, NUDGE_APP, NUDGE_SETTING, PHOTO, PHOTO_PROPOSAL, PRACTICE = (
    "aspiration", "aspiration_version", "small_step", "realized_moment", "nudge_app", "nudge_setting", "photo", "photo_proposal",
    "practice")
ENTITY_TYPES = (ASPIRATION, VERSION, SMALL_STEP, REALIZED_MOMENT, NUDGE_APP, NUDGE_SETTING, PHOTO, PHOTO_PROPOSAL, PRACTICE)
CHILD_TYPES = (VERSION, SMALL_STEP, REALIZED_MOMENT, PHOTO_PROPOSAL, PRACTICE)  # 場面と一緒に消える


def _text(max_length: int, min_length: int = 0):
    return Annotated[str, Field(min_length=min_length, max_length=max_length)]


CategoryValue = Literal["work", "family", "friends", "solo", "other"]
HourMinute = Annotated[str, Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]
# 開く先の URL のスキーム。https か、アプリのリンク（Kindle の本など）。端末の中のものや、スクリプトになるものは断る
URL_SCHEME = re.compile(r"^([a-zA-Z][a-zA-Z0-9+.-]*):\S+$")
BLOCKED_SCHEMES = frozenset({"http", "javascript", "data", "file", "content", "intent", "vbscript", "blob", "about"})


class AspirationFields(FieldsModel):
    text: _text(m.MAX_TEXT, 1) = None
    reaction: _text(m.MAX_REACTION) = None
    why: _text(m.MAX_WHY) = None
    category: CategoryValue | None = None
    short_name: _text(m.MAX_SHORT_NAME) = None
    # アプリは言葉の組で送るので、版3より前に作った場面（列が NULL）では null が届く。null は空と同じ
    self_image: _text(m.MAX_SELF_IMAGE) | None = None
    photo_id: Ref | None = None
    hidden: bool = None
    origin: Literal["user", "claude"] = None


class StepDraftFields(FieldsModel):
    """版の practices の中の、最初の一歩の案（small_step と同じ範囲）。"""

    text: _text(m.MAX_STEP_TEXT, 1)
    minutes: Annotated[int, Field(ge=m.MIN_MINUTES, le=m.MAX_MINUTES)] = m.DEFAULT_MINUTES
    target_kind: Literal["none", "url", "app"] = "none"
    target_url: _text(m.MAX_URL) = ""
    target_package: _text(m.MAX_PACKAGE) = ""
    target_label: _text(m.MAX_TARGET_LABEL) = ""


class PracticeDraftFields(FieldsModel):
    """版の practices の1つ（そのためにすることの案）。"""

    text: _text(m.MAX_PRACTICE_TEXT, 1)
    first_step: StepDraftFields | None = None


class VersionFields(FieldsModel):
    aspiration_id: Ref = None
    kind: Literal["written", "rewritten", "claude_drafted", "claude_reviewed"] = None
    text: _text(m.MAX_TEXT, 1) = None
    reaction: _text(m.MAX_REACTION) = None
    why: _text(m.MAX_WHY) = None
    short_name: _text(m.MAX_SHORT_NAME) = None
    self_image: _text(m.MAX_SELF_IMAGE) | None = None
    note: _text(m.MAX_NOTE) = None
    status: Literal["proposed", "adopted", "kept"] = None
    decided_at: Moment | None = None
    # そのためにすることの案（Claude の版だけ。null は「することは変えない」）
    practices: Annotated[list[PracticeDraftFields], Field(max_length=m.MAX_PRACTICES)] | None = None


class PracticeFields(FieldsModel):
    aspiration_id: Ref = None
    text: _text(m.MAX_PRACTICE_TEXT, 1) = None
    sort_order: SortOrder = None


class SmallStepFields(FieldsModel):
    aspiration_id: Ref = None
    text: _text(m.MAX_STEP_TEXT, 1) = None
    target_kind: Literal["none", "url", "app"] = None
    # アプリは開く先のない側を null で送る（apps/vision の stepValues）。null も空と同じに受け付ける
    target_url: _text(m.MAX_URL) | None = None
    target_package: _text(m.MAX_PACKAGE) | None = None
    target_label: _text(m.MAX_TARGET_LABEL) = None
    minutes: Annotated[int, Field(ge=m.MIN_MINUTES, le=m.MAX_MINUTES)] = None
    sort_order: SortOrder = None
    last_done_on: Day | None = None
    practice_id: Ref | None = None  # そのためにすることの最初の一歩なら、その ID（null は すぐできる一歩）


class RealizedMomentFields(FieldsModel):
    aspiration_id: Ref = None
    happened_on: Day = None
    note: _text(m.MAX_NOTE) = None
    photo_id: Ref | None = None


class NudgeAppFields(FieldsModel):
    package_name: _text(m.MAX_PACKAGE, 1) = None
    label: _text(m.MAX_APP_LABEL, 1) = None
    mode: Literal["open_and_every_20min", "first_of_day", "after_20min", "every_time", "off"] = None
    sort_order: SortOrder = None


class NudgeSettingFields(FieldsModel):
    quiet_start: HourMinute | None = None
    quiet_end: HourMinute | None = None


class PhotoFields(FieldsModel):
    width: Annotated[int, Field(ge=1, le=20000)] = None
    height: Annotated[int, Field(ge=1, le=20000)] = None
    storage: Literal["device", "s3"] = None
    object_key: _text(1024) | None = None
    credit: _text(m.MAX_CREDIT) | None = None  # URL から選んだ写真のクレジット（本人の写真では null）
    source_url: _text(m.MAX_URL) | None = None  # その元のページ（https）


class PhotoProposalFields(FieldsModel):
    aspiration_id: Ref = None
    image_url: _text(m.MAX_URL, 1) = None
    credit: _text(m.MAX_CREDIT, 1) = None
    source_page_url: _text(m.MAX_URL) | None = None
    note: _text(m.MAX_NOTE) = None
    status: Literal["proposed", "adopted", "kept"] = None
    decided_at: Moment | None = None


WORD_FIELDS = ("text", "reaction", "why", "short_name", "self_image")  # 言葉の5つ（アプリは syncSpec.ts の together で送る）

REQUIRED: dict[str, tuple[str, ...]] = {
    ASPIRATION: ("text", "origin"),
    VERSION: ("aspiration_id", "kind", "text", "status"),
    SMALL_STEP: ("aspiration_id", "text", "target_kind"),
    REALIZED_MOMENT: ("aspiration_id", "happened_on"),
    NUDGE_APP: ("package_name", "label", "mode"),
    NUDGE_SETTING: (),
    PHOTO: ("width", "height", "storage"),
    PHOTO_PROPOSAL: ("aspiration_id", "image_url", "credit", "status"),
    PRACTICE: ("aspiration_id", "text"),
}
PROPOSAL_APP_FIELDS = ("status", "decided_at")  # アプリが届いた写真に書ける項目


def _reject(field: str, message: str, detail: str) -> Rejection:
    return Rejection("invalid_fields", message, ({"field": f"fields.{field}", "message": detail},))


def _not_blank(field: str, fields: dict) -> Rejection | None:
    # null を許す項目（写真の credit など）は、形（FieldsModel）で通ったまま null が届く。空白の確かめは文字だけ
    value = fields.get(field)
    if isinstance(value, str) and not value.strip():
        return _reject(field, f"{field} を空白だけにはできません", "空白以外の文字が要ります")
    return None


def _check_aspiration(entity_id: str, fields: dict) -> Rejection | None:
    return _not_blank("text", fields)


def _check_version(entity_id: str, fields: dict) -> Rejection | None:
    if rejection := _not_blank("text", fields):
        return rejection
    kind, status = fields.get("kind"), fields.get("status")
    if "kind" in fields and "status" in fields and kind in ("written", "rewritten") and status != "adopted":
        return _reject("status", "本人が書いた版（written・rewritten）は adopted にしてください",
                       "written・rewritten なら adopted")
    for i, practice in enumerate(fields.get("practices") or []):
        if not practice["text"].strip():
            return _reject(f"practices.{i}.text", "することの文を空白だけにはできません", "空白以外の文字が要ります")
        if step := practice.get("first_step"):
            full = {"target_kind": "none", "target_url": "", "target_package": "", **step}
            if rejection := _check_small_step(entity_id, full):
                field = rejection.errors[0]["field"].removeprefix("fields.") if rejection.errors else "first_step"
                return _reject(f"practices.{i}.first_step.{field}", rejection.message,
                               rejection.errors[0]["message"] if rejection.errors else rejection.message)
    return None


def _check_practice(entity_id: str, fields: dict) -> Rejection | None:
    return _not_blank("text", fields)


def url_allowed(url: str) -> bool:
    """開く先の URL として受け付けるか（https か、アプリのリンク）。"""
    match = URL_SCHEME.match(url)
    return bool(match) and match.group(1).lower() not in BLOCKED_SCHEMES


def _check_small_step(entity_id: str, fields: dict) -> Rejection | None:
    if rejection := _not_blank("text", fields):
        return rejection
    url, package = fields.get("target_url"), fields.get("target_package")
    if url and not url_allowed(url):
        return _reject("target_url", "開く先の URL は https か、アプリのリンクにしてください",
                       f"使えないスキーム（{'・'.join(sorted(BLOCKED_SCHEMES))}）")
    if "target_kind" not in fields:
        return None
    kind = fields["target_kind"]
    if "target_url" in fields and (kind == "url") != bool(url):
        return _reject("target_url", "target_url は開く先が url のときだけ入れてください", "url なら URL、ほかは空")
    if "target_package" in fields and ((kind == "app" and not package) or (kind == "none" and package)):
        return _reject("target_package", "target_package は開く先が app のときに入れてください（url では任意）",
                       "app ならパッケージ名、none なら空")
    return None


def _check_nudge_app(entity_id: str, fields: dict) -> Rejection | None:
    if rejection := _not_blank("package_name", fields):
        return rejection
    package = fields.get("package_name")
    if package and entity_id.lower() != nudge_app_id(package):
        return _reject("package_name", "ID はパッケージ名から決めてください（uuid5(vision の名前空間, package_name)）",
                       "nudge_app_id と同じ")
    return None


def _check_nudge_setting(entity_id: str, fields: dict) -> Rejection | None:
    if "quiet_start" in fields and "quiet_end" in fields and (fields["quiet_start"] is None) != (fields["quiet_end"] is None):
        return _reject("quiet_end", "出さない時間は、始まりと終わりの両方を入れるか、両方を null にしてください",
                       "quiet_start と組")
    return None


_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def _plain_text(field: str, fields: dict) -> Rejection | None:
    """クレジットは1行のプレーンテキスト（改行・制御文字は断る）。"""
    value = fields.get(field)
    if value and _CONTROL.search(value):
        return _reject(field, f"{field} に改行や制御文字は使えません", "1行の文字")
    return _not_blank(field, fields)


def _url_field(field: str, fields: dict) -> Rejection | None:
    value = fields.get(field)
    if value and (problem := photo_url_problem(value)):
        return _reject(field, f"{field}：{problem}", "https の URL（ユーザー情報・IP アドレス・内向きのホストは使えない）")
    return None


def _check_photo(entity_id: str, fields: dict) -> Rejection | None:
    if "storage" in fields and "object_key" in fields and (fields["storage"] == "s3") != bool(fields["object_key"]):
        return _reject("object_key", "object_key は storage が s3 のときだけ入れてください", "s3 なら鍵、device なら null")
    return _plain_text("credit", fields) or _url_field("source_url", fields)


def _check_photo_proposal(entity_id: str, fields: dict) -> Rejection | None:
    if "image_url" in fields and not fields["image_url"]:
        return _reject("image_url", "image_url を空にはできません", "https の画像の URL")
    return _url_field("image_url", fields) or _url_field("source_page_url", fields) or _plain_text("credit", fields)


def _uuid(entity_id: str) -> bool:
    return bool(UUID_PATTERN.match(entity_id))


def register(registry: Registry) -> None:
    owner = (ASPIRATION, "aspiration_id")
    registry.register(ASPIRATION, EntitySpec(AspirationFields, REQUIRED[ASPIRATION], AREA, valid_id=_uuid,
                                             check=_check_aspiration))
    registry.register(VERSION, EntitySpec(VersionFields, REQUIRED[VERSION], AREA, valid_id=_uuid, check=_check_version,
                                          owner=owner))
    registry.register(PRACTICE, EntitySpec(PracticeFields, REQUIRED[PRACTICE], AREA, valid_id=_uuid, check=_check_practice,
                                           owner=owner))
    registry.register(SMALL_STEP, EntitySpec(SmallStepFields, REQUIRED[SMALL_STEP], AREA, valid_id=_uuid,
                                             check=_check_small_step, owner=owner))
    registry.register(REALIZED_MOMENT, EntitySpec(RealizedMomentFields, REQUIRED[REALIZED_MOMENT], AREA, valid_id=_uuid,
                                                  owner=owner))
    registry.register(NUDGE_APP, EntitySpec(NudgeAppFields, REQUIRED[NUDGE_APP], AREA, valid_id=_uuid,
                                            check=_check_nudge_app))
    registry.register(NUDGE_SETTING, EntitySpec(NudgeSettingFields, REQUIRED[NUDGE_SETTING], AREA,
                                                valid_id=lambda entity_id: entity_id == NUDGE_SETTING_ID,
                                                check=_check_nudge_setting, app_ops=("create", "update", "restore")))
    registry.register(PHOTO, EntitySpec(PhotoFields, REQUIRED[PHOTO], AREA, valid_id=_uuid, check=_check_photo))
    # 届いた写真は MCP が作る。アプリは選んだ結果（status・decided_at）を書くのと、場面と一緒に消すだけ
    registry.register(PHOTO_PROPOSAL, EntitySpec(PhotoProposalFields, REQUIRED[PHOTO_PROPOSAL], AREA, valid_id=_uuid,
                                                 check=_check_photo_proposal, owner=owner, app_ops=("update", "delete"),
                                                 app_fields=PROPOSAL_APP_FIELDS))


def create_registry() -> Registry:
    """VisionTable で扱う種類（なりたい自分だけ）。"""
    registry = Registry()
    register(registry)
    return registry
