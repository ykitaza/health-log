"""リポジトリ：先頭の seq が変わっていなければ読んだものを使い回す。消えた場面の子は読まない。読めない状態は飛ばす。
すぐできる一歩は先頭3つ、することの最初の一歩はすることごとに先頭1つ。"""

import uuid

import anyio

from sync.model import Change
from vision.infrastructure.sync_repository import SyncVisionRepository
from vision.main import create_engine


def app_change(engine, entity_type, entity_id, op, fields=None):
    engine.append("alice", [Change(str(uuid.uuid4()), entity_type, entity_id, None, op, fields,
                                   "2026-12-01T12:00:00.000Z", "app")])


def aspiration(engine, text="職場で頼られている", **fields):
    aspiration_id = str(uuid.uuid4())
    app_change(engine, "aspiration", aspiration_id, "create", {"text": text, "origin": "user", **fields})
    return aspiration_id


def test_先頭が変わらなければ読み直さない(monkeypatch):
    engine = create_engine(None)
    repo = SyncVisionRepository(engine)
    reads = []
    original = engine.docs_of_type
    monkeypatch.setattr(engine, "docs_of_type", lambda user, t: reads.append(t) or original(user, t))
    first = anyio.run(repo.state, "alice")
    n = len(reads)
    assert anyio.run(repo.state, "alice") is first and len(reads) == n
    aspiration(engine)
    second = anyio.run(repo.state, "alice")
    assert second is not first and len(second.aspirations) == 1 and len(reads) == 2 * n


def test_消えた場面の子は読まず_読めない状態は飛ばす():
    engine = create_engine(None)
    kept, gone = aspiration(engine), aspiration(engine, "家族に料理をふるまっている")
    for owner in (kept, gone):
        app_change(engine, "aspiration_version", str(uuid.uuid4()), "create",
                   {"aspiration_id": owner, "kind": "written", "text": "x", "status": "adopted"})
        app_change(engine, "realized_moment", str(uuid.uuid4()), "create",
                   {"aspiration_id": owner, "happened_on": "2026-11-30"})
    app_change(engine, "aspiration", str(uuid.uuid4()), "create", {"text": "origin がない"})
    app_change(engine, "aspiration", gone, "delete")
    state = anyio.run(SyncVisionRepository(engine).state, "alice")
    assert list(state.aspirations) == [kept]
    assert set(state.versions) == {kept} and set(state.moments) == {kept}


def test_一歩は並び順の先頭3つ():
    engine = create_engine(None)
    owner = aspiration(engine)
    for i in (3, 0, 2, 1):  # 2つの端末から同時に足して4つになった
        app_change(engine, "small_step", str(uuid.uuid4()), "create",
                   {"aspiration_id": owner, "text": f"一歩{i}", "target_kind": "none", "sort_order": i})
    state = anyio.run(SyncVisionRepository(engine).state, "alice")
    assert [s.text for s in state.steps[owner]] == ["一歩0", "一歩1", "一歩2"]
    assert state.step_counts[owner] == 4


def test_アプリが変えた項目だけを重ねる():
    engine = create_engine(None)
    owner = aspiration(engine, category="work")
    app_change(engine, "aspiration", owner, "update", {"hidden": True, "short_name": "頼られる"})
    a = anyio.run(SyncVisionRepository(engine).state, "alice").aspirations[owner]
    assert (a.words.text, a.words.short_name, a.category.value, a.hidden) == ("職場で頼られている", "頼られる", "work", True)


def test_することと最初の一歩():
    engine = create_engine(None)
    owner, other = aspiration(engine), aspiration(engine, "家族に料理をふるまっている")
    practices = [str(uuid.uuid4()) for _ in range(6)]
    for i, practice_id in enumerate(practices):  # 6つ（2つの端末から足した）。読むのは並び順の先頭5つ
        app_change(engine, "practice", practice_id, "create", {"aspiration_id": owner, "text": f"する{i}", "sort_order": i})
    gone = str(uuid.uuid4())
    app_change(engine, "practice", gone, "create", {"aspiration_id": owner, "text": "消した", "sort_order": 0})
    app_change(engine, "practice", gone, "delete")

    def step(text, practice_id, sort_order=0, aspiration_id=owner):
        app_change(engine, "small_step", str(uuid.uuid4()), "create",
                   {"aspiration_id": aspiration_id, "text": text, "target_kind": "none", "sort_order": sort_order,
                    "practice_id": practice_id})

    step("一歩A", practices[0], 1)
    step("一歩B", practices[0], 0)  # することごとに並び順の先頭1つ
    step("消したすることの一歩", gone)
    step("ほかの場面のすることを指す一歩", practices[1], aspiration_id=other)
    for i in range(4):
        step(f"すぐ{i}", None, i)
    state = anyio.run(SyncVisionRepository(engine).state, "alice")
    assert [p.text for p in state.practices[owner]] == [f"する{i}" for i in range(5)]
    assert state.first_steps[practices[0]].text == "一歩B" and practices[1] not in state.first_steps
    assert [s.text for s in state.steps[owner]] == ["すぐ0", "すぐ1", "すぐ2"] and state.step_counts[owner] == 4
    assert other not in state.steps
    drafts = state.practice_drafts(owner)
    assert drafts[0].text == "する0" and drafts[0].first_step.text == "一歩B" and drafts[1].first_step is None
