"""リポジトリの実装（同期の仕組みの上。テーブルは VisionTable）。読むのは今の状態、書くのは変更の記録（origin は mcp）。

書く前に、アプリから届く変更と同じ決まり（sync_entities.py）で確かめる。
読めない状態（項目がそろっていない、値が決まりに合わない）は飛ばし、ログに残す（残りは返す）。
消えた場面の子（版・すること・一歩・叶った瞬間）は読まない。すぐできる一歩（することに付けない一歩）は並び順の先頭3つ、
することの最初の一歩は、することごとに並び順の先頭1つだけを読む（2つの端末から同時に足したとき）。
することが見つからない一歩（ほかの場面のすること・消えたすること）は読まない。
Lambda が温かいあいだは、SYNC#HEAD の seq が変わっていなければ、読んだものを使い回す（中身は読み取り専用の型）。
"""

from __future__ import annotations

import logging
import threading
import uuid
from dataclasses import dataclass, field
from datetime import date
from functools import partial

import anyio

from sync.engine import SyncEngine
from sync.model import Change, EntityState
from sync.registry import Rejection
from vision.domain import model as m
from vision.domain.day import jst
from vision.domain.errors import VisionError
from vision.infrastructure.sync_entities import (
    ASPIRATION, PHOTO_PROPOSAL, PRACTICE, REALIZED_MOMENT, REQUIRED, SMALL_STEP, VERSION)

logger = logging.getLogger(__name__)


def _complete(state: EntityState, entity_type: str) -> bool:
    return not state.deleted and set(REQUIRED[entity_type]) <= state.values.keys()


def _words(v: dict) -> m.Words:
    return m.Words(v["text"], v.get("reaction") or "", v.get("why") or "", v.get("short_name") or "", v.get("self_image") or "")


def _step_draft(v: dict | None) -> m.StepDraft | None:
    if not v:
        return None
    return m.StepDraft(v["text"], int(v.get("minutes") or m.DEFAULT_MINUTES), m.TargetKind(v.get("target_kind") or "none"),
                       v.get("target_url") or "", v.get("target_package") or "", v.get("target_label") or "")


def practice_drafts(value: list | None) -> tuple[m.PracticeDraft, ...] | None:
    if value is None:
        return None
    return tuple(m.PracticeDraft(p["text"], _step_draft(p.get("first_step"))) for p in value)


def aspiration_from_state(state: EntityState) -> m.Aspiration | None:
    v = state.values
    if not _complete(state, ASPIRATION):
        return None
    try:
        return m.Aspiration(
            id=state.entity_id, words=_words(v), origin=m.Origin(v["origin"]),
            category=m.Category(v["category"]) if v.get("category") else None, photo_id=v.get("photo_id"),
            hidden=bool(v.get("hidden")), created_at=state.created_at, updated_at=state.updated_at)
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない aspiration を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


def version_from_state(state: EntityState) -> m.Version | None:
    v = state.values
    if not _complete(state, VERSION):
        return None
    try:
        return m.Version(
            id=state.entity_id, aspiration_id=v["aspiration_id"], kind=m.VersionKind(v["kind"]), words=_words(v),
            status=m.VersionStatus(v["status"]), note=v.get("note") or "", decided_at=v.get("decided_at"),
            created_at=state.created_at, practices=practice_drafts(v.get("practices")))
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない aspiration_version を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


def step_from_state(state: EntityState) -> m.SmallStep | None:
    v = state.values
    if not _complete(state, SMALL_STEP):
        return None
    try:
        return m.SmallStep(
            id=state.entity_id, aspiration_id=v["aspiration_id"], text=v["text"],
            target_kind=m.TargetKind(v["target_kind"]), target_url=v.get("target_url") or "",
            target_package=v.get("target_package") or "", target_label=v.get("target_label") or "",
            minutes=int(v.get("minutes") or m.DEFAULT_MINUTES), sort_order=int(v.get("sort_order") or 0),
            last_done_on=date.fromisoformat(v["last_done_on"]) if v.get("last_done_on") else None,
            practice_id=v.get("practice_id") or None)
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない small_step を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


def practice_from_state(state: EntityState) -> m.Practice | None:
    v = state.values
    if not _complete(state, PRACTICE):
        return None
    try:
        return m.Practice(id=state.entity_id, aspiration_id=v["aspiration_id"], text=v["text"],
                          sort_order=int(v.get("sort_order") or 0))
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない practice を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


def moment_from_state(state: EntityState) -> m.RealizedMoment | None:
    v = state.values
    if not _complete(state, REALIZED_MOMENT):
        return None
    try:
        return m.RealizedMoment(
            id=state.entity_id, aspiration_id=v["aspiration_id"], happened_on=date.fromisoformat(v["happened_on"]),
            note=v.get("note") or "", photo_id=v.get("photo_id"), created_at=state.created_at)
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない realized_moment を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


def proposal_from_state(state: EntityState) -> m.PhotoProposal | None:
    v = state.values
    if not _complete(state, PHOTO_PROPOSAL):
        return None
    try:
        return m.PhotoProposal(
            id=state.entity_id, aspiration_id=v["aspiration_id"], image_url=v["image_url"], credit=v["credit"],
            status=m.ProposalStatus(v["status"]), source_page_url=v.get("source_page_url") or "", note=v.get("note") or "",
            decided_at=v.get("decided_at"), created_at=state.created_at)
    except (ValueError, KeyError, TypeError) as e:
        logger.warning("読めない photo_proposal を飛ばしました（id=%s）: %s", state.entity_id, e)
        return None


@dataclass(frozen=True)
class VisionState:
    """利用者のなりたい自分の今の状態（消したもの、消した場面の子は入れない）。"""

    head: int
    aspirations: dict[str, m.Aspiration]  # 作った順
    versions: dict[str, tuple[m.Version, ...]]  # 場面の ID → 版（古い順）
    steps: dict[str, tuple[m.SmallStep, ...]]  # 場面の ID → すぐできる一歩（することに付けない一歩。並び順の先頭3つ）
    moments: dict[str, tuple[m.RealizedMoment, ...]]  # 場面の ID → 叶った瞬間（古い順）
    step_counts: dict[str, int]  # 場面の ID → すぐできる一歩の数（先頭3つで切る前。書く側の上限に使う）
    photo_proposals: dict[str, tuple[m.PhotoProposal, ...]] = field(default_factory=dict)  # 場面の ID → 届いた写真（古い順）
    practices: dict[str, tuple[m.Practice, ...]] = field(default_factory=dict)  # 場面の ID → そのためにすること（並び順）
    first_steps: dict[str, m.SmallStep] = field(default_factory=dict)  # することの ID → 最初の一歩

    def practice_drafts(self, aspiration_id: str) -> tuple[m.PracticeDraft, ...]:
        """いまのすることを、版の案と同じ形にする（見直した案と比べる）。"""
        out = []
        for p in self.practices.get(aspiration_id, ()):
            s = self.first_steps.get(p.id)
            step = m.StepDraft(s.text, s.minutes, s.target_kind, s.target_url, s.target_package, s.target_label) if s else None
            out.append(m.PracticeDraft(p.text, step))
        return tuple(out)


class SyncVisionRepository:
    def __init__(self, engine: SyncEngine):
        self.engine = engine
        self._cache: dict[str, VisionState] = {}
        self._lock = threading.Lock()

    async def _run(self, fn, *args):
        return await anyio.to_thread.run_sync(partial(fn, *args))

    # --- 読む ---

    def _load(self, user: str) -> VisionState:
        head = self.engine.head(user)
        with self._lock:
            cached = self._cache.get(user)
        if cached is not None and cached.head == head:
            return cached
        state = self._read(user, head)
        with self._lock:
            self._cache[user] = state
        return state

    def _read(self, user: str, head: int) -> VisionState:
        def states(entity_type: str) -> list[EntityState]:
            return [d.own for d in self.engine.docs_of_type(user, entity_type) if d.own is not None]

        aspirations = {a.id: a for a in sorted((a for a in map(aspiration_from_state, states(ASPIRATION)) if a),
                                               key=lambda a: (a.created_at, a.id))}

        def children(items) -> dict[str, tuple]:
            grouped: dict[str, list] = {}
            for item in items:
                if item.aspiration_id in aspirations:
                    grouped.setdefault(item.aspiration_id, []).append(item)
            return {k: tuple(v) for k, v in grouped.items()}

        versions = children(sorted((x for x in map(version_from_state, states(VERSION)) if x),
                                   key=lambda x: (x.created_at, x.id)))
        all_steps = children(sorted((x for x in map(step_from_state, states(SMALL_STEP)) if x),
                                    key=lambda x: (x.sort_order, x.id)))
        moments = children(sorted((x for x in map(moment_from_state, states(REALIZED_MOMENT)) if x),
                                  key=lambda x: (x.happened_on, x.created_at, x.id)))
        proposals = children(sorted((x for x in map(proposal_from_state, states(PHOTO_PROPOSAL)) if x),
                                    key=lambda x: (x.created_at, x.id)))
        practices = children(sorted((x for x in map(practice_from_state, states(PRACTICE)) if x),
                                    key=lambda x: (x.sort_order, x.id)))
        practices = {k: v[:m.MAX_PRACTICES] for k, v in practices.items()}
        practice_owner = {p.id: p.aspiration_id for ps in practices.values() for p in ps}
        loose: dict[str, tuple] = {}
        first_steps: dict[str, m.SmallStep] = {}
        for aspiration_id, items in all_steps.items():
            loose[aspiration_id] = tuple(s for s in items if s.practice_id is None)
            for s in items:  # 並び順なので、することごとに先頭の1つ
                if s.practice_id is not None and practice_owner.get(s.practice_id) == aspiration_id:
                    first_steps.setdefault(s.practice_id, s)
        steps = {k: v[:m.MAX_STEPS] for k, v in loose.items() if v}
        return VisionState(head, aspirations, versions, steps, moments, {k: len(v) for k, v in loose.items() if v},
                           proposals, practices, first_steps)

    async def state(self, user: str) -> VisionState:
        return await self._run(self._load, user)

    # --- 書く ---

    def change(self, entity_type: str, entity_id: str, op: str, fields: dict | None = None) -> Change:
        """MCP の変更。create・update は、アプリから届く変更と同じ決まりで確かめる。"""
        if op in ("create", "update"):
            result = self.engine.registry.check_change(entity_type, entity_id, op, fields)
            if isinstance(result, Rejection):
                details = "、".join(f"{e['field']}：{e['message']}" for e in result.errors)
                raise VisionError(f"保存できない値です（{result.message}{'：' + details if details else ''}）")
            fields = result
        # MCP の変更の時刻は、サーバーが受け付けた時刻（エンジンが received_at で切る）
        return Change(str(uuid.uuid4()), entity_type, entity_id, None, op, fields, self.engine.clock(), "mcp")

    def _append(self, user: str, changes: list[Change]) -> None:
        if changes:
            self.engine.append(user, changes)  # 30件ごとに分けて書く（sync.engine）

    async def append(self, user: str, changes: list[Change]) -> None:
        await self._run(self._append, user, changes)

    async def last_app_sync_at(self, user: str) -> str | None:
        """なりたい自分のアプリから最後に同期で受け付けた時刻（日本時間）。まだなければ None。"""
        return jst(await self._run(self.engine.last_app_received_at, user))
