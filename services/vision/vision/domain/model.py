"""なりたい自分のドメインの型と上限（docs/vision-design.md の「データ」）。"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from enum import StrEnum

# 上限（書く側が確かめる。testdata/vision/rules.json と同じ）
MAX_ASPIRATIONS = 100  # 1人の場面
MAX_VERSIONS = 50  # 1つの場面の版
MAX_STEPS = 3  # 1つの場面の、することに付けない一歩（すぐできる一歩。前からある形）
MAX_PRACTICES = 5  # 1つの場面のそのためにすること（することごとに最初の一歩は1つ）
MAX_MOMENTS = 200  # 1つの場面の叶った瞬間
MOMENTS_SHOWN = 20  # get_aspiration で返す叶った瞬間（新しい順）
MAX_PHOTO_PROPOSALS = 50  # 1つの場面の届いた写真（選んだもの・見送ったものも数える）

# 文字数
MAX_TEXT = 300  # 場面の文（1〜）
MAX_REACTION = 300
MAX_WHY = 1000
MAX_SHORT_NAME = 40
MAX_NOTE = 300  # 版の一言・叶った瞬間の一言
MAX_STEP_TEXT = 100  # 一歩の文（1〜）
MAX_SELF_IMAGE = 200  # そのときの自分（できること・どんな人か）
MAX_PRACTICE_TEXT = 100  # そのためにすることの文（1〜）
MAX_URL = 2000
MAX_PACKAGE = 200
MAX_TARGET_LABEL = 60
MAX_APP_LABEL = 60
MAX_CREDIT = 200  # 写真のクレジット（撮った人・出どころ）
MIN_MINUTES, MAX_MINUTES, DEFAULT_MINUTES = 1, 60, 5


class Category(StrEnum):
    WORK = "work"
    FAMILY = "family"
    FRIENDS = "friends"
    SOLO = "solo"
    OTHER = "other"


class Origin(StrEnum):
    USER = "user"
    CLAUDE = "claude"


class VersionKind(StrEnum):
    WRITTEN = "written"  # 自分で書いた
    REWRITTEN = "rewritten"  # 書き直した
    CLAUDE_DRAFTED = "claude_drafted"  # Claude と考えた
    CLAUDE_REVIEWED = "claude_reviewed"  # Claude と見直した


class VersionStatus(StrEnum):
    PROPOSED = "proposed"  # 届いた
    ADOPTED = "adopted"  # この言葉にした
    KEPT = "kept"  # 今のままにした


class TargetKind(StrEnum):
    NONE = "none"
    URL = "url"
    APP = "app"


@dataclass(frozen=True)
class Words:
    """場面の言葉（場面と版が持つ5つ。組で送る）。self_image は そのときの自分（できること・どんな人か）。"""

    text: str
    reaction: str = ""
    why: str = ""
    short_name: str = ""
    self_image: str = ""

    def view(self) -> dict:
        return {"text": self.text, "reaction": self.reaction, "why": self.why, "short_name": self.short_name,
                "self_image": self.self_image}


@dataclass(frozen=True)
class StepDraft:
    """版が持つ、することの最初の一歩の案（選ぶと small_step になる）。"""

    text: str
    minutes: int = DEFAULT_MINUTES
    target_kind: TargetKind = TargetKind.NONE
    target_url: str = ""
    target_package: str = ""
    target_label: str = ""

    def view(self) -> dict:
        return {"text": self.text, "minutes": self.minutes, "target_kind": self.target_kind.value,
                "target_url": self.target_url, "target_package": self.target_package, "target_label": self.target_label}


@dataclass(frozen=True)
class PracticeDraft:
    """版が持つ、そのためにすることの案（文と、任意の最初の一歩）。"""

    text: str
    first_step: StepDraft | None = None

    def view(self) -> dict:
        return {"text": self.text, "first_step": self.first_step.view() if self.first_step else None}


@dataclass(frozen=True)
class Aspiration:
    id: str
    words: Words
    origin: Origin
    category: Category | None = None
    photo_id: str | None = None
    hidden: bool = False
    created_at: str = ""
    updated_at: str = ""


@dataclass(frozen=True)
class Version:
    id: str
    aspiration_id: str
    kind: VersionKind
    words: Words
    status: VersionStatus
    note: str = ""
    decided_at: str | None = None
    created_at: str = ""
    # そのためにすることの案（Claude の版だけ）。None は「することは変えない」（本人の版・言葉だけの見直し）
    practices: tuple[PracticeDraft, ...] | None = None


class ProposalStatus(StrEnum):
    PROPOSED = "proposed"  # 届いた
    ADOPTED = "adopted"  # この写真にした
    KEPT = "kept"  # 今のままにした


@dataclass(frozen=True)
class PhotoProposal:
    """Claude（ChatGPT）から届いた写真。画像そのものは持たず、URL とクレジットだけ（アプリが本人の端末で読む）。"""

    id: str
    aspiration_id: str
    image_url: str
    credit: str
    status: ProposalStatus
    source_page_url: str = ""
    note: str = ""
    decided_at: str | None = None
    created_at: str = ""


@dataclass(frozen=True)
class SmallStep:
    id: str
    aspiration_id: str
    text: str
    target_kind: TargetKind = TargetKind.NONE
    target_url: str = ""
    target_package: str = ""
    target_label: str = ""
    minutes: int = DEFAULT_MINUTES
    sort_order: int = 0
    last_done_on: date | None = None
    practice_id: str | None = None  # そのためにすることの最初の一歩なら、その ID。None は すぐできる一歩


@dataclass(frozen=True)
class Practice:
    """そのためにすること（続ける練習・学ぶこと。終わらせるタスクではない）。"""

    id: str
    aspiration_id: str
    text: str
    sort_order: int = 0


@dataclass(frozen=True)
class RealizedMoment:
    id: str
    aspiration_id: str
    happened_on: date
    note: str = ""
    photo_id: str | None = None
    created_at: str = ""
