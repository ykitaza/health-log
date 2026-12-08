"""細かい筋肉（training.domain.muscles）と、種目の筋肉の決め方（catalog.exercise_muscles・Catalog.muscles）。#376"""

import json
from pathlib import Path

import pytest

from training.domain import muscles as mu
from training.domain.catalog import SEED_BODY_PARTS, SEED_EXERCISES, SEED_MUSCLES, Catalog, exercise_muscles
from training.domain.model import Exercise, RecordType
from training.domain.muscles import Muscles

DATA = json.loads((Path(__file__).parents[3] / "testdata" / "training" / "muscles.json").read_text())
BENCH, DEADLIFT, HAMMER = "d41c7096-c246-4dfa-945a-e1cb329977a6", "2b2e0dc4-c98d-4656-95f6-e9a21cf03004", \
    "295306fe-33cf-4994-9e57-59e4510b3816"
CHEST, BACK, SHOULDER, LEGS, BICEPS, TRICEPS, ABS = (p.id for p in SEED_BODY_PARTS)


def test_筋肉の表は共有のテストデータと同じ():
    assert [{"code": m.code, "name": m.name, "group": m.group, "group_from_secondary": m.group_from_secondary}
            for m in mu.MUSCLES] == DATA["muscles"]
    assert {k: list(v) for k, v in mu.PART_MUSCLES.items()} == DATA["part_muscles"]
    # まとまりは部位の量の 6 軸だけ。前腕だけが補助でまとまりに足さない
    from training.domain.part_sets import BALANCE_PARTS
    assert {m.group for m in mu.MUSCLES} == set(BALANCE_PARTS)
    assert [m.code for m in mu.MUSCLES if not m.group_from_secondary] == ["forearm"]
    assert all(c in mu.BY_CODE for cs in mu.PART_MUSCLES.values() for c in cs)


def test_表にない筋肉と重なりは除き_補助に主と同じ筋肉があれば主にする():
    assert mu.clean(["chest", "x", "chest"], ["triceps", "chest", "y", "triceps"]) == Muscles(("chest",), ("triceps",))


def test_部位の名前から筋肉():
    assert mu.from_parts(" 背中 ", ["上腕二頭筋", None, "首", "背中"]) == Muscles(("lats", "trapezius", "lower_back"), ("biceps",))
    assert mu.from_parts(None, []) == Muscles((), ())


@pytest.mark.parametrize("name, code", [("前腕", "forearm"), (" forearm ", "forearm"), ("肩の横", "shoulder_side"), ("首", None)])
def test_MCP_の筋肉は名前か_code(name, code):
    assert mu.resolve(name) == code


def test_まとまりの数_主1_補助0_5_同じまとまりは1回_補助の前腕は足さない():
    assert mu.group_sets(Muscles(("chest",), ("triceps", "biceps", "shoulder_front"))) == {"胸": 1, "腕": 0.5, "肩": 0.5}
    assert mu.group_sets(Muscles(("lower_back",), ("forearm", "glutes"))) == {"背中": 1, "脚": 0.5}
    assert mu.group_sets(Muscles(("forearm",), ("biceps",))) == {"腕": 1}
    assert mu.group_sets(Muscles(("chest", "triceps"), ())) == {"胸": 1, "腕": 1}


def test_種目の筋肉の決め方():
    # 1. 保存した主の筋肉があればそれ（補助の None は なし。表にない筋肉は除く）
    assert exercise_muscles(BENCH, CHEST, None, ["chest", "triceps"], None) == Muscles(("chest", "triceps"), ())
    assert exercise_muscles("x", CHEST, ["p"], ["forearm"], ["biceps", "zzz"]) == Muscles(("forearm",), ("biceps",))
    # 保存した主の筋肉が表にない筋肉だけなら、保存していないのと同じ
    assert exercise_muscles(BENCH, CHEST, None, ["zzz"], ["triceps"]) == SEED_MUSCLES[BENCH]
    # 2. 初期の種目は、部位も補助の部位も変えていなければ初期の筋肉
    assert exercise_muscles(DEADLIFT, BACK, None, None, None) == SEED_MUSCLES[DEADLIFT]
    # 3. 部位か補助の部位を変えた初期の種目と、ほかの種目は None（部位の名前から決める）
    assert exercise_muscles(DEADLIFT, LEGS, None, None, None) is None
    assert exercise_muscles(DEADLIFT, BACK, [LEGS], None, None) is None
    assert exercise_muscles("custom", CHEST, None, None, None) is None


def test_カタログの筋肉は部位の名前から決める_前の補助の部位は補助の筋肉に():
    custom = Exercise("c1", SHOULDER, "アーノルドプレス", RecordType.WEIGHT_REPS, 9, False, secondary_part_ids=(TRICEPS,))
    moved = Exercise(DEADLIFT, LEGS, "デッドリフト", RecordType.WEIGHT_REPS, 5, False)
    catalog = Catalog(SEED_BODY_PARTS, SEED_EXERCISES + (custom,))
    assert catalog.muscles(custom) == Muscles(("shoulder_front", "shoulder_side", "shoulder_rear"), ("triceps",))
    # 部位を脚に変えたデッドリフト：主は脚の筋肉、補助は初期の既定の補助の部位（脚）が主と重なるのでなし
    assert catalog.muscles(moved) == Muscles(("quads", "hamstrings", "glutes", "calves"), ())
    hammer = next(e for e in SEED_EXERCISES if e.id == HAMMER)
    assert catalog.muscles(hammer) == Muscles(("forearm",), ("biceps",))
