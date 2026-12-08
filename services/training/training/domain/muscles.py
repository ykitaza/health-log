"""細かい筋肉（#376）：種目に付ける主・補助の筋肉と、まとまり（部位の量の 6 軸）。アプリの lib/muscles.ts と同じ表。

同じ表を testdata/training/muscles.json に置き、ここの pytest とアプリの jest の両方で確かめる。
種目の筋肉は、主（1つ以上。1セットを数える）と補助（0.5 セットずつ）。まとまりの数え方は training.domain.part_sets。
前腕は補助のときにまとまり（腕）に足さない（group_from_secondary）：デッドリフトの握りなどで上腕の量が増えて見えないように。
筋肉を決めていない種目は、部位の名前から決める（PART_MUSCLES。今までの部位の量と同じ数になる）。
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True)
class Muscle:
    code: str  # 同期・MCP で使う名前
    name: str  # 画面の名前
    group: str  # まとまり（胸・肩・背中・腕・脚・腹）
    group_from_secondary: bool = True  # 補助のときにまとまりに足すか（前腕は足さない）


MUSCLES: tuple[Muscle, ...] = (
    Muscle("chest", "大胸筋", "胸"),
    Muscle("lats", "広背筋", "背中"),
    Muscle("trapezius", "僧帽筋", "背中"),
    Muscle("lower_back", "腰（脊柱起立筋）", "背中"),
    Muscle("shoulder_front", "肩の前", "肩"),
    Muscle("shoulder_side", "肩の横", "肩"),
    Muscle("shoulder_rear", "肩の後ろ", "肩"),
    Muscle("biceps", "上腕二頭筋", "腕"),
    Muscle("triceps", "上腕三頭筋", "腕"),
    Muscle("forearm", "前腕", "腕", group_from_secondary=False),
    Muscle("abs", "腹直筋", "腹"),
    Muscle("obliques", "腹斜筋", "腹"),
    Muscle("glutes", "お尻", "脚"),
    Muscle("quads", "もも前", "脚"),
    Muscle("hamstrings", "もも裏", "脚"),
    Muscle("adductors", "内もも", "脚"),
    Muscle("abductors", "外もも", "脚"),
    Muscle("calves", "ふくらはぎ", "脚"),
)
BY_CODE: dict[str, Muscle] = {m.code: m for m in MUSCLES}

# 筋肉を決めていない種目の、部位の名前 → 筋肉（今の部位の量・体の図と同じ範囲。「腕」「腹」は名前を付け替えたとき用）
PART_MUSCLES: dict[str, tuple[str, ...]] = {
    "胸": ("chest",),
    "背中": ("lats", "trapezius", "lower_back"),
    "肩": ("shoulder_front", "shoulder_side", "shoulder_rear"),
    "脚": ("quads", "hamstrings", "glutes", "calves"),
    "上腕二頭筋": ("biceps",),
    "上腕三頭筋": ("triceps",),
    "腕": ("biceps", "triceps"),
    "腹筋": ("abs", "obliques"),
    "腹": ("abs", "obliques"),
}


@dataclass(frozen=True)
class Muscles:
    """種目の筋肉。primary は 1 つ以上、secondary は primary と重ならない（どちらも表にある筋肉だけ）。"""

    primary: tuple[str, ...]
    secondary: tuple[str, ...] = ()


def clean(primary: Iterable[str], secondary: Iterable[str]) -> Muscles:
    """表にない筋肉と重なりを除く（主が先。補助に主と同じ筋肉があれば主にする）。並びは入れた順。"""
    p = tuple(dict.fromkeys(c for c in primary if c in BY_CODE))
    s = tuple(dict.fromkeys(c for c in secondary if c in BY_CODE and c not in p))
    return Muscles(p, s)


def from_parts(part: str | None, secondary_parts: Iterable[str | None]) -> Muscles:
    """部位の名前（引けなければ None）と補助の部位の名前から決めた筋肉。表にない名前は筋肉なし。"""
    primary = PART_MUSCLES.get(part.strip(), ()) if part is not None else ()
    secondary = [c for n in secondary_parts if n is not None for c in PART_MUSCLES.get(n.strip(), ())]
    return clean(primary, secondary)


def resolve(name: str) -> str | None:
    """MCP で受けた筋肉（code か画面の名前）を code にする。知らなければ None。"""
    key = name.strip()
    if key in BY_CODE:
        return key
    return next((m.code for m in MUSCLES if m.name == key), None)


def group_sets(m: Muscles) -> dict[str, float]:
    """1セットの、まとまりごとの数：主の筋肉のまとまりに 1、補助の筋肉のまとまりに 0.5（1セットで同じまとまりは1回だけ。
    主の筋肉のまとまりが 2 つあれば両方に 1）。補助の前腕（group_from_secondary が false）は足さない。"""
    out: dict[str, float] = {}
    for c in m.primary:
        out[BY_CODE[c].group] = 1
    for c in m.secondary:
        muscle = BY_CODE[c]
        if muscle.group_from_secondary and muscle.group not in out:
            out[muscle.group] = 0.5
    return out
