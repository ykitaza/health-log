"""なりたい自分の種類の同期の決まり（アプリから届く変更の確かめ）。VisionTable 用の Registry には、vision の種類だけが入る。

項目と範囲のケースは testdata/vision/changes.json（アプリの jest と同じもの）を test_shared_testdata.py で確かめる。
ここは登録そのもの（scope の対象・親・op・並びのキー）を確かめる。
"""

import uuid

from sync.model import Doc, EntityState
from sync.registry import Rejection
from vision.infrastructure.sync_entities import CHILD_TYPES, ENTITY_TYPES, create_registry

REGISTRY = create_registry()
AT = "2026-12-01T12:00:00Z"


def change(entity_type, op="create", fields=None, entity_id=None):
    raw = {"change_id": str(uuid.uuid4()), "entity_type": entity_type, "entity_id": entity_id or str(uuid.uuid4()),
           "parent_id": None, "op": op, "changed_at": AT}
    if fields is not None:
        raw["fields"] = fields
    return REGISTRY.parse_change(raw, REGISTRY.types_in({"training"}), "device")


def test_visionの種類だけを_training_の_scope_で登録する():
    assert set(REGISTRY.specs) == set(ENTITY_TYPES) and len(ENTITY_TYPES) == 9
    assert REGISTRY.types_in({"training"}) == set(ENTITY_TYPES)
    assert REGISTRY.types_in({"meals"}) == set()


def test_版と一歩と叶った瞬間は場面と一緒に消える():
    for entity_type in CHILD_TYPES:
        assert REGISTRY.owner(entity_type) == ("aspiration", "aspiration_id")
    for entity_type in set(ENTITY_TYPES) - set(CHILD_TYPES):
        assert REGISTRY.owner(entity_type) is None


def test_どの種類も親と一緒には保存しない():
    for entity_type in ENTITY_TYPES:
        assert REGISTRY.parent_type(entity_type) is None
    r = REGISTRY.parse_change({"change_id": str(uuid.uuid4()), "entity_type": "small_step", "entity_id": str(uuid.uuid4()),
                               "parent_id": str(uuid.uuid4()), "op": "delete", "changed_at": AT},
                              REGISTRY.types_in({"training"}), "d")
    assert isinstance(r, Rejection) and r.code == "parent_id_not_allowed"


def test_出さない時間と届いた写真のほかは_アプリから全部の_op_を送れる():
    for entity_type in set(ENTITY_TYPES) - {"photo_proposal"}:
        expected = ("create", "update", "restore") if entity_type == "nudge_setting" else ("create", "update", "delete", "restore")
        assert set(REGISTRY.specs[entity_type].app_ops) == set(expected)
        assert REGISTRY.specs[entity_type].app_fields is None  # 版の決まり（アプリは status だけ）はアプリのリポジトリで守る


def test_届いた写真はアプリからは選んだ結果を書くのと消すだけ():
    spec = REGISTRY.specs["photo_proposal"]
    assert set(spec.app_ops) == {"update", "delete"} and set(spec.app_fields) == {"status", "decided_at"}
    proposal_id = str(uuid.uuid4())
    assert not isinstance(change("photo_proposal", "update", {"status": "adopted", "decided_at": AT}, proposal_id), Rejection)
    assert not isinstance(change("photo_proposal", "delete", None, proposal_id), Rejection)
    # アプリは作れない・URL を書き換えられない
    created = change("photo_proposal", "create", {"aspiration_id": str(uuid.uuid4()), "image_url": "https://images.unsplash.com/a.jpg",
                                                  "credit": "x", "status": "proposed"})
    assert isinstance(created, Rejection) and created.code == "op_not_allowed"
    rewritten = change("photo_proposal", "update", {"image_url": "https://evil.example.com/a.jpg"}, proposal_id)
    assert isinstance(rewritten, Rejection) and rewritten.code == "op_not_allowed"


def test_並びのキーは使わない():
    for entity_type in ENTITY_TYPES:
        doc = Doc(entity_type, "x", EntityState(entity_type, "x", None, {"text": "x"}))
        assert REGISTRY.index_key(doc) is None


def test_scope_が_read_だけなら書けない():
    raw = {"change_id": str(uuid.uuid4()), "entity_type": "aspiration", "entity_id": str(uuid.uuid4()), "parent_id": None,
           "op": "create", "changed_at": AT, "fields": {"text": "x", "origin": "user"}}
    r = REGISTRY.parse_change(raw, set(), "d")
    assert isinstance(r, Rejection) and r.code == "insufficient_scope"


def test_版のすることの案は一歩と同じ決まりで確かめる():
    version = {"aspiration_id": str(uuid.uuid4()), "kind": "claude_reviewed", "text": "x", "status": "proposed"}
    ok = change("aspiration_version", "create", {**version, "self_image": "読んだ本を自分の言葉で話せる", "practices": [
        {"text": "月に2冊読む", "first_step": {"text": "読みたい本を1冊選ぶ", "target_kind": "url", "target_url": "https://www.amazon.co.jp/"}},
        {"text": "読んだら3行メモを残す"}]})
    assert not isinstance(ok, Rejection), ok
    assert ok.fields["practices"][1] == {"text": "読んだら3行メモを残す"}
    for practices, field in (
        ([{"text": "x", "first_step": {"text": "y", "target_kind": "url", "target_url": "http://example.com"}}],
         "fields.practices.0.first_step.target_url"),
        ([{"text": "x", "first_step": {"text": "y", "target_kind": "url"}}], "fields.practices.0.first_step.target_url"),
        ([{"text": "x", "first_step": {"text": "y", "target_kind": "none", "target_package": "com.x"}}],
         "fields.practices.0.first_step.target_package"),
        ([{"text": "  "}], "fields.practices.0.text"),
    ):
        r = change("aspiration_version", "create", {**version, "practices": practices})
        assert isinstance(r, Rejection) and r.errors[0]["field"] == field, (practices, r)
    for practices in ([{"text": f"する{i}"} for i in range(6)], [{"text": "x", "first_step": {"text": "y", "minutes": 61}}],
                      [{"text": "x", "extra": 1}], [{"text": "x" * 101}]):
        r = change("aspiration_version", "create", {**version, "practices": practices})
        assert isinstance(r, Rejection) and r.code == "invalid_fields", practices
    assert not isinstance(change("aspiration_version", "create", {**version, "practices": None}), Rejection)


def test_することは場面と一緒に消え_一歩は_practice_id_で指す():
    assert REGISTRY.owner("practice") == ("aspiration", "aspiration_id")
    aspiration_id, practice_id = str(uuid.uuid4()), str(uuid.uuid4())
    assert not isinstance(change("practice", "create", {"aspiration_id": aspiration_id, "text": "月に2冊読む", "sort_order": 0},
                                 practice_id), Rejection)
    assert isinstance(change("practice", "create", {"text": "x"}), Rejection)
    assert isinstance(change("practice", "update", {"text": " "}, practice_id), Rejection)
    step = {"aspiration_id": aspiration_id, "text": "本を1冊選ぶ", "target_kind": "none", "practice_id": practice_id}
    assert not isinstance(change("small_step", "create", step), Rejection)
    assert not isinstance(change("small_step", "update", {"practice_id": None}), Rejection)
    assert isinstance(change("small_step", "update", {"practice_id": "not a ref!"}), Rejection)


def test_前の形の変更もそのまま受け付ける():
    """新しい項目（self_image・practices・practice_id）を知らないアプリ（版2）の変更"""
    aspiration_id = str(uuid.uuid4())
    for entity_type, fields in (
        ("aspiration", {"text": "x", "reaction": "", "why": "", "short_name": "", "origin": "user"}),
        ("aspiration_version", {"aspiration_id": aspiration_id, "kind": "written", "text": "x", "reaction": "", "why": "",
                                "short_name": "", "note": "", "status": "adopted", "decided_at": AT}),
        ("small_step", {"aspiration_id": aspiration_id, "text": "x", "target_kind": "none", "target_url": None,
                        "target_package": None, "target_label": "", "minutes": 5, "sort_order": 0, "last_done_on": None}),
    ):
        r = change(entity_type, "create", fields)
        assert not isinstance(r, Rejection), (entity_type, r)


def test_本人の写真は_credit_と_source_url_を_null_で送れる():
    # アプリは写真の行の項目を全部送る（本人の写真では credit・source_url が null）。#440 で空白の確かめが null で落ちて 500 になった
    photo_id = str(uuid.uuid4())
    fields = {"width": 1080, "height": 1440, "storage": "device", "object_key": None, "credit": None, "source_url": None}
    assert not isinstance(change("photo", "create", fields, photo_id), Rejection)
    assert not isinstance(change("photo", "update", {"credit": None, "source_url": None}, photo_id), Rejection)
    blank = change("photo", "update", {"credit": "  "}, photo_id)
    assert isinstance(blank, Rejection) and blank.errors[0]["field"] == "fields.credit"
