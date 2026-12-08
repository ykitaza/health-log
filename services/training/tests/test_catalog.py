"""部位と種目のカタログ。初期のものはアプリと同じ ID と名前か、名前での探し方。"""

import re
from pathlib import Path

import pytest

from training.domain.catalog import (
    SECONDARY_DEFAULTS,
    SEED_BODY_PARTS,
    SEED_EXERCISES,
    SEED_MUSCLES,
    Catalog,
    normalize,
    secondary_parts_of,
)
from training.domain.errors import NotFound, TrainingError
from training.domain.model import Exercise, RecordType
from training.domain.muscles import Muscles, clean, from_parts, group_sets

SEED_TS = Path(__file__).parents[3] / "apps" / "karada" / "db" / "seed.ts"
CATALOG = Catalog(SEED_BODY_PARTS, SEED_EXERCISES)


def test_初期の部位と種目はアプリと同じ_ID_名前_並び_記録の仕方():
    src = SEED_TS.read_text()
    parts = re.findall(r"\{ id: '([0-9a-f-]+)', name: '([^']+)' \}", src)
    assert [(p.id, p.name, p.sort_order) for p in SEED_BODY_PARTS] == [(i, n, k) for k, (i, n) in enumerate(parts)]
    consts = dict(zip(["CHEST", "BACK", "SHOULDER", "LEGS", "BICEPS", "TRICEPS", "ABS"], (i for i, _ in parts)))
    exercises = re.findall(r"\{ id: '([0-9a-f-]+)', bodyPartId: (\w+), name: '([^']+)', recordType: (\w) \}", src)
    kinds = {"W": "weight_reps", "R": "reps_only"}
    assert [(e.id, e.body_part_id, e.name, e.record_type.value, e.sort_order) for e in SEED_EXERCISES] == [
        (i, consts[p], n, kinds[k], s) for s, (i, p, n, k) in enumerate(exercises)]


def test_初期の種目の補助の部位はアプリと同じ():
    src = SEED_TS.read_text()
    parts = re.findall(r"\{ id: '([0-9a-f-]+)', name: '([^']+)' \}", src)
    consts = dict(zip(["CHEST", "BACK", "SHOULDER", "LEGS", "BICEPS", "TRICEPS", "ABS"], (i for i, _ in parts)))
    block = src[src.index("SEED_SECONDARY_PARTS"):]
    found = re.findall(r"'([0-9a-f-]+)': \[([A-Z, ]+)\]", block)
    assert found, "seed.ts の SEED_SECONDARY_PARTS が読めない"
    assert {i: tuple(consts[c.strip()] for c in cs.split(",")) for i, cs in found} == SECONDARY_DEFAULTS
    seeds = {e.id for e in SEED_EXERCISES}
    assert set(SECONDARY_DEFAULTS) <= seeds
    # 主の部位と同じ部位は補助にしない
    assert all(e.body_part_id not in SECONDARY_DEFAULTS.get(e.id, ()) for e in SEED_EXERCISES)


def test_補助の部位は_保存した一覧があればそれ_なければ既定():
    bench = "d41c7096-c246-4dfa-945a-e1cb329977a6"
    assert secondary_parts_of(bench, None) == SECONDARY_DEFAULTS[bench]
    assert secondary_parts_of(bench, []) == ()
    assert secondary_parts_of(bench, ["x"]) == ("x",)
    assert secondary_parts_of("custom", None) == ()


def test_名前は全角半角_大文字小文字_空白を同じに扱う():
    assert normalize(" Ｂｅｎｃｈ　Press ") == normalize("bench press") == "benchpress"
    assert CATALOG.find_exercise("ベンチプレス").name == "ベンチプレス"
    assert CATALOG.find_exercise("d41c7096-c246-4dfa-945a-e1cb329977a6").name == "ベンチプレス"


def test_略した名前では選ばず_候補を返す():
    with pytest.raises(NotFound, match="ベンチ.*近い名前：ベンチプレス"):
        CATALOG.find_exercise("ベンチ")
    with pytest.raises(NotFound, match="add_exercise"):
        CATALOG.find_exercise("ケトルベルスイング")


def test_同じ名前が2つあれば_ID_で選ばせる():
    twin = Exercise("x1", SEED_BODY_PARTS[1].id, "ベンチプレス", RecordType.WEIGHT_REPS, 99, False)
    with pytest.raises(TrainingError, match="2つあります.*x1"):
        Catalog(SEED_BODY_PARTS, SEED_EXERCISES + (twin,)).find_exercise("ベンチプレス")


def test_部位は名前で探す():
    assert CATALOG.find_body_part("胸").id == SEED_BODY_PARTS[0].id
    with pytest.raises(NotFound, match="部位：胸、背中"):
        CATALOG.find_body_part("首")


def _codes(text: str) -> tuple[str, ...]:
    return tuple(c.strip().strip("'") for c in text.split(",") if c.strip())


def test_初期の種目の筋肉はアプリと同じ():
    src = SEED_TS.read_text()
    block = src[src.index("SEED_MUSCLES"):]
    found = re.findall(r"'([0-9a-f-]+)': \{ primary: \[([^\]]*)\], secondary: \[([^\]]*)\] \}", block)
    assert found, "seed.ts の SEED_MUSCLES が読めない"
    assert {i: Muscles(_codes(p), _codes(s)) for i, p, s in found} == SEED_MUSCLES


def test_初期の種目の筋肉_全種目に主_表にある_重ならない_まとまりの数は今までの既定と同じ():
    assert set(SEED_MUSCLES) == {e.id for e in SEED_EXERCISES}
    names = {p.id: p.name for p in SEED_BODY_PARTS}
    for e in SEED_EXERCISES:
        m = SEED_MUSCLES[e.id]
        assert m.primary, e.name
        assert clean(m.primary, m.secondary) == m, e.name  # 表にある筋肉だけで、主と補助が重ならない
        # まとまりの数（カードの数）は、今までの既定（部位 1・SECONDARY_DEFAULTS 0.5）と同じ
        before = from_parts(names[e.body_part_id], [names[i] for i in SECONDARY_DEFAULTS.get(e.id, ())])
        assert group_sets(m) == group_sets(before), e.name
    # 前腕：握りで重さを保つ種目とカール（ハンマーカールは主）
    forearm = {e.name: ("主" if "forearm" in SEED_MUSCLES[e.id].primary else "補助")
               for e in SEED_EXERCISES if "forearm" in SEED_MUSCLES[e.id].primary + SEED_MUSCLES[e.id].secondary}
    assert forearm == {"デッドリフト": "補助", "ルーマニアンデッドリフト": "補助", "バーベルカール": "補助",
                       "ダンベルカール": "補助", "ハンマーカール": "主"}
