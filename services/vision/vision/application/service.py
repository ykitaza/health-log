"""なりたい自分のユースケース（MCP のツールが呼ぶ）。docs/vision-design.md の「MCP」。

- Claude は場面の言葉を直接書き換えない。新しく作るとき（add_aspiration）は、場面と版（claude_drafted・proposed）を一緒に作り、
  見直し（update_aspiration）は版（claude_reviewed・proposed）を足すだけ。どの言葉にするかは本人がアプリで選ぶ
- 上限（場面は1人100件、そのためにすることは場面に5つ・それぞれ最初の一歩は1つ、すぐできる一歩は場面に3つ、版は50件、
  叶った瞬間は200件、届いた写真は50件）は書く側のここで確かめる
- そのためにすること（practices）は続ける道で、終わらせるタスクではない（済んだ・進み具合は持たない）。
  考えるときは場面と一緒に作り（版にも案を写す）、見直しでは版に案を入れて届けるだけ（本人が選ぶとアプリがすることに写す）
- 写真の提案（suggest_photo）は URL とクレジットだけを残す。サーバーは URL を取りに行かない（画像はアプリが本人の端末で読む）。
  場面の写真は変わらない（本人がアプリで、今の写真と比べて選ぶ）
- 返す時刻は日本時間、日付は YYYY-MM-DD（午前4時で区切る）
- 数で評価しない：一覧に叶った瞬間の回数や一歩をやった回数は出さない（あるかどうかだけ）
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Callable

from vision.domain import model as m
from vision.domain.day import business_day, jst, jst_day
from vision.domain.errors import VisionError
from vision.domain.photo_url import photo_url_problem
from vision.infrastructure.sync_entities import ASPIRATION, PHOTO_PROPOSAL, PRACTICE, REALIZED_MOMENT, SMALL_STEP, VERSION
from vision.infrastructure.sync_repository import SyncVisionRepository, VisionState

INCLUDE_ALL = ("words", "why", "steps", "moments", "history")


@dataclass(frozen=True)
class StepInput:
    text: str
    target_url: str = ""
    target_package: str = ""
    target_label: str = ""
    minutes: int = m.DEFAULT_MINUTES

    @property
    def target_kind(self) -> m.TargetKind:
        if self.target_url:
            return m.TargetKind.URL
        return m.TargetKind.APP if self.target_package else m.TargetKind.NONE

    def draft(self) -> m.StepDraft:
        return m.StepDraft(self.text, self.minutes, self.target_kind, self.target_url, self.target_package,
                           self.target_label)

    def fields(self) -> dict:
        return {"text": self.text, "target_kind": self.target_kind.value, "target_url": self.target_url,
                "target_package": self.target_package, "target_label": self.target_label, "minutes": self.minutes}


@dataclass(frozen=True)
class PracticeInput:
    text: str
    first_step: StepInput | None = None

    def draft(self) -> m.PracticeDraft:
        return m.PracticeDraft(self.text, self.first_step.draft() if self.first_step else None)


@dataclass(frozen=True)
class AspirationInput:
    words: m.Words
    category: m.Category | None = None
    steps: tuple[StepInput, ...] = ()
    practices: tuple[PracticeInput, ...] = ()


@dataclass(frozen=True)
class WordsEdit:
    """見直した言葉。None の項目はいまのまま写す。"""

    text: str | None = None
    reaction: str | None = None
    why: str | None = None
    short_name: str | None = None
    self_image: str | None = None


def _draft_fields(practices: tuple[m.PracticeDraft, ...]) -> list[dict]:
    """版の practices に入れる形（最初の一歩がなければ first_step を省く）。"""
    out = []
    for p in practices:
        item: dict = {"text": p.text}
        if p.first_step:
            item["first_step"] = p.first_step.view()
        out.append(item)
    return out


def _step_view(s: m.SmallStep) -> dict:
    return {"id": s.id, "text": s.text, "target_kind": s.target_kind.value, "target_url": s.target_url or None,
            "target_package": s.target_package or None, "target_label": s.target_label or None,
            "minutes": s.minutes, "last_done_on": s.last_done_on.isoformat() if s.last_done_on else None}


def _version_view(v: m.Version) -> dict:
    return {"id": v.id, "kind": v.kind.value, "status": v.status.value, "on": jst_day(v.created_at),
            **v.words.view(), "note": v.note or None, "decided_at": jst(v.decided_at),
            "practices": [p.view() for p in v.practices] if v.practices is not None else None}


def _practice_view(p: m.Practice, first_step: m.SmallStep | None) -> dict:
    return {"id": p.id, "text": p.text, "first_step": _step_view(first_step) if first_step else None}


def _moment_view(x: m.RealizedMoment) -> dict:
    return {"id": x.id, "happened_on": x.happened_on.isoformat(), "note": x.note or None, "has_photo": bool(x.photo_id)}


def _proposal_view(p: m.PhotoProposal) -> dict:
    return {"id": p.id, "status": p.status.value, "on": jst_day(p.created_at), "image_url": p.image_url, "credit": p.credit,
            "source_page_url": p.source_page_url or None, "note": p.note or None, "decided_at": jst(p.decided_at)}


@dataclass(frozen=True)
class PhotoSuggestion:
    image_url: str
    credit: str
    source_page_url: str = ""
    note: str = ""


class VisionService:
    def __init__(self, repo: SyncVisionRepository, now: Callable[[], datetime]):
        self.repo, self.now = repo, now

    async def state(self, user: str) -> VisionState:
        return await self.repo.state(user)

    async def last_app_sync_at(self, user: str) -> str | None:
        return await self.repo.last_app_sync_at(user)

    def today(self) -> date:
        return business_day(self.now())

    # --- 読む ---

    @staticmethod
    def _aspiration(state: VisionState, aspiration_id: str) -> m.Aspiration:
        found = state.aspirations.get(aspiration_id.lower()) or state.aspirations.get(aspiration_id)
        if found is None:
            raise VisionError(f"場面が見つかりません（id={aspiration_id}）。list_aspirations で ID を確かめてください")
        return found

    @staticmethod
    def _summary(state: VisionState, a: m.Aspiration) -> dict:
        versions = state.versions.get(a.id, ())
        adopted = [v for v in versions if v.status is m.VersionStatus.ADOPTED]
        last = adopted[-1] if adopted else None
        return {
            "id": a.id, "short_name": a.words.short_name or None, "text": a.words.text,
            "category": a.category.value if a.category else None, "origin": a.origin.value, "hidden": a.hidden,
            "has_photo": bool(a.photo_id), "realized": bool(state.moments.get(a.id)),
            "self_image": a.words.self_image or None,
            "practices": [p.text for p in state.practices.get(a.id, ())],
            "steps": [s.text for s in state.steps.get(a.id, ())],
            "last_version": {"kind": last.kind.value, "on": jst_day(last.created_at)} if last else None,
            "has_proposed": any(v.status is m.VersionStatus.PROPOSED for v in versions),
            "has_photo_proposal": any(p.status is m.ProposalStatus.PROPOSED for p in state.photo_proposals.get(a.id, ())),
        }

    async def list_aspirations(self, user: str, include_hidden: bool = False) -> dict:
        state = await self.repo.state(user)
        items = [a for a in reversed(state.aspirations.values()) if include_hidden or not a.hidden]  # 新しい順
        categories = {c.value: 0 for c in m.Category} | {"none": 0}
        for a in items:
            if not a.hidden:
                categories[a.category.value if a.category else "none"] += 1
        return {"aspirations": [self._summary(state, a) for a in items], "categories": categories}

    async def get_aspiration(self, user: str, aspiration_id: str, include: tuple[str, ...] = INCLUDE_ALL) -> dict:
        state = await self.repo.state(user)
        a = self._aspiration(state, aspiration_id)
        out: dict = {"id": a.id, "category": a.category.value if a.category else None, "origin": a.origin.value,
                     "hidden": a.hidden, "has_photo": bool(a.photo_id)}
        if "words" in include:
            out.update(text=a.words.text, reaction=a.words.reaction or None, short_name=a.words.short_name or None,
                       self_image=a.words.self_image or None)
        if "why" in include:
            out["why"] = a.words.why or None
        if "steps" in include:
            out["practices"] = [_practice_view(p, state.first_steps.get(p.id)) for p in state.practices.get(a.id, ())]
            out["steps"] = [_step_view(s) for s in state.steps.get(a.id, ())]
        if "moments" in include:
            moments = state.moments.get(a.id, ())
            out["moments"] = [_moment_view(x) for x in reversed(moments[-m.MOMENTS_SHOWN:])]  # 新しい順
            out["more_moments"] = len(moments) > m.MOMENTS_SHOWN
        if "history" in include:
            versions = state.versions.get(a.id, ())
            # 言葉の移り変わり（この言葉にした版を古い順）と、まだ本人が選んでいない届いた版
            out["history"] = [_version_view(v) for v in versions if v.status is m.VersionStatus.ADOPTED]
            out["proposed"] = [_version_view(v) for v in versions if v.status is m.VersionStatus.PROPOSED]
            out["photo_proposed"] = [_proposal_view(p) for p in state.photo_proposals.get(a.id, ())
                                     if p.status is m.ProposalStatus.PROPOSED]
        return out

    # --- 書く ---

    async def add_aspiration(self, user: str, item: AspirationInput) -> dict:
        state = await self.repo.state(user)
        if len(state.aspirations) >= m.MAX_ASPIRATIONS:
            raise VisionError(f"場面は {m.MAX_ASPIRATIONS} 件までです。アプリで要らない場面を消してから足してください")
        if len(item.steps) > m.MAX_STEPS:
            raise VisionError(f"すぐできる一歩は {m.MAX_STEPS} つまでです")
        if len(item.practices) > m.MAX_PRACTICES:
            raise VisionError(f"そのためにすることは {m.MAX_PRACTICES} つまでです")
        aspiration_id = str(uuid.uuid4())
        words = item.words.view()  # 版は言葉の5つを全部持つ（空の項目も写す）
        repo = self.repo
        version = {"aspiration_id": aspiration_id, "kind": m.VersionKind.CLAUDE_DRAFTED.value, **words,
                   "status": m.VersionStatus.PROPOSED.value}
        if item.practices:  # 届いた場面のシートで、することの案も見せる（場面にはもう作ってある）
            version["practices"] = _draft_fields(tuple(p.draft() for p in item.practices))
        changes = [
            repo.change(ASPIRATION, aspiration_id, "create", {
                **words, "category": item.category.value if item.category else None, "hidden": False,
                "origin": m.Origin.CLAUDE.value}),
            repo.change(VERSION, str(uuid.uuid4()), "create", version),
        ]
        for i, practice in enumerate(item.practices):
            practice_id = str(uuid.uuid4())
            changes.append(repo.change(PRACTICE, practice_id, "create",
                                       {"aspiration_id": aspiration_id, "text": practice.text, "sort_order": i}))
            if practice.first_step:
                changes.append(repo.change(SMALL_STEP, str(uuid.uuid4()), "create", {
                    "aspiration_id": aspiration_id, **practice.first_step.fields(), "sort_order": 0,
                    "practice_id": practice_id}))
        for i, step in enumerate(item.steps):
            fields = {"aspiration_id": aspiration_id, **step.fields(), "sort_order": i}
            changes.append(repo.change(SMALL_STEP, str(uuid.uuid4()), "create", fields))
        await repo.append(user, changes)
        after = await repo.state(user)
        return {"status": "proposed", "aspiration": self._summary(after, after.aspirations[aspiration_id]),
                "message": "アプリに戻ると、この場面にするか選べます"}

    async def update_aspiration(self, user: str, aspiration_id: str, edit: WordsEdit, note: str = "",
                                practices: tuple[PracticeInput, ...] | None = None) -> dict:
        """見直した言葉（と、することの案）を届いた版にする。practices が None なら、することは変えない。"""
        state = await self.repo.state(user)
        a = self._aspiration(state, aspiration_id)
        if len(state.versions.get(a.id, ())) >= m.MAX_VERSIONS:
            raise VisionError(f"1つの場面の言葉の版は {m.MAX_VERSIONS} 件までです")
        if practices is not None and len(practices) > m.MAX_PRACTICES:
            raise VisionError(f"そのためにすることは {m.MAX_PRACTICES} つまでです")
        current = a.words
        reviewed = m.Words(
            text=current.text if edit.text is None else edit.text,
            reaction=current.reaction if edit.reaction is None else edit.reaction,
            why=current.why if edit.why is None else edit.why,
            short_name=current.short_name if edit.short_name is None else edit.short_name,
            self_image=current.self_image if edit.self_image is None else edit.self_image)
        current_practices = state.practice_drafts(a.id)
        proposed = tuple(p.draft() for p in practices) if practices is not None else None
        if proposed == current_practices:
            proposed = None  # することは変わらない（言葉だけの見直し）
        if reviewed == current and proposed is None:
            raise VisionError("見直した言葉が、いまの言葉と同じです。変えるところがなければ届けなくてよいです")
        version_id = str(uuid.uuid4())
        fields = {"aspiration_id": a.id, "kind": m.VersionKind.CLAUDE_REVIEWED.value, **reviewed.view(),
                  "status": m.VersionStatus.PROPOSED.value}
        if proposed is not None:
            fields["practices"] = _draft_fields(proposed)
        if note:
            fields["note"] = note
        await self.repo.append(user, [self.repo.change(VERSION, version_id, "create", fields)])
        after = await self.repo.state(user)
        version = next(v for v in after.versions[a.id] if v.id == version_id)
        return {"status": "proposed", "aspiration_id": a.id,
                "current": {**current.view(), "practices": [p.view() for p in current_practices]},
                "version": _version_view(version),
                "message": "アプリに戻ると、いまの言葉と比べて選べます（選ぶまでアプリの言葉は変わりません）"}

    async def add_realized_moment(self, user: str, aspiration_id: str, happened_on: date | None = None,
                                  note: str = "") -> dict:
        state = await self.repo.state(user)
        a = self._aspiration(state, aspiration_id)
        moments = state.moments.get(a.id, ())
        if len(moments) >= m.MAX_MOMENTS:
            raise VisionError(f"1つの場面の叶った瞬間は {m.MAX_MOMENTS} 件までです")
        today = self.today()
        day = happened_on or today
        if day > today:
            raise VisionError(f"叶った日は今日（{today.isoformat()}）までにしてください")
        moment_id = str(uuid.uuid4())
        fields = {"aspiration_id": a.id, "happened_on": day.isoformat()}
        if note:
            fields["note"] = note
        await self.repo.append(user, [self.repo.change(REALIZED_MOMENT, moment_id, "create", fields)])
        return {"status": "recorded", "moment": {"id": moment_id, "happened_on": day.isoformat(), "note": note or None},
                "aspiration": {"id": a.id, "short_name": a.words.short_name or None, "text": a.words.text},
                "first_moment": not moments}

    async def suggest_photo(self, user: str, aspiration_id: str, item: PhotoSuggestion) -> dict:
        """写真の案を「届いた」として残す。場面の写真は変えない（本人がアプリで選ぶ）。URL は取りに行かない。"""
        state = await self.repo.state(user)
        a = self._aspiration(state, aspiration_id)  # 呼んだ人の場面だけ（ほかの人の ID は見つからない）
        if len(state.photo_proposals.get(a.id, ())) >= m.MAX_PHOTO_PROPOSALS:
            raise VisionError(f"1つの場面に届けられる写真は {m.MAX_PHOTO_PROPOSALS} 件までです")
        image_url, credit = item.image_url.strip(), " ".join(item.credit.split())
        source_page_url, note = item.source_page_url.strip(), item.note.strip()
        if problem := photo_url_problem(image_url):
            raise VisionError(f"画像の URL を受け付けられません（{problem}）")
        if source_page_url and (problem := photo_url_problem(source_page_url)):
            raise VisionError(f"元のページの URL を受け付けられません（{problem}）")
        if not credit:
            raise VisionError("クレジット（撮った人と出どころ）を入れてください")
        proposal_id = str(uuid.uuid4())
        fields = {"aspiration_id": a.id, "image_url": image_url, "credit": credit, "status": m.ProposalStatus.PROPOSED.value}
        if source_page_url:
            fields["source_page_url"] = source_page_url
        if note:
            fields["note"] = note
        await self.repo.append(user, [self.repo.change(PHOTO_PROPOSAL, proposal_id, "create", fields)])
        after = await self.repo.state(user)
        proposal = next(p for p in after.photo_proposals[a.id] if p.id == proposal_id)
        return {"status": "proposed", "proposal": _proposal_view(proposal),
                "aspiration": {"id": a.id, "short_name": a.words.short_name or None, "text": a.words.text,
                               "has_photo": bool(a.photo_id)},
                "message": "アプリに戻ると、この写真にするか選べます"}
