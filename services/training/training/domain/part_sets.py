"""部位ごとのセット数（週の「部位の量」）。アプリ（apps/karada/lib/partVolume.ts）と同じ数え方にする。

AI が週のレポートに書く部位のセット数が、アプリのカードの数字と食い違わないよう、同じ規則を移した。
同じ入力と期待する結果を testdata/training/part_sets.json に置き、ここの pytest とアプリの jest の両方で確かめる。

数え方：1行（SetRow）が1セット。種目の筋肉（#376。training.domain.muscles。主は 1 つ以上、補助は 0.5）を、筋肉のまとまり
（胸・肩・背中・腕・脚・腹）に寄せて足す：主の筋肉のまとまりに 1、補助の筋肉のまとまりに 0.5。1行で同じまとまりは1回だけ：
主と同じまとまりの補助は足さず、補助の筋肉が同じまとまりに2つあっても（上腕二頭筋と上腕三頭筋は腕）0.5 だけ。
主の筋肉のまとまりが2つあれば両方に 1（主を胸と上腕三頭筋にした種目は、胸 1・腕 1）。
補助の前腕はまとまりに足さない（握りの補助で腕の量が増えて見えないように。主の前腕（リストカール・ハンマーカール）は腕に 1）。
筋肉を決めていない種目（SetRow.muscles が None）は、部位の名前と補助の部位（secondary_part_ids）の名前から筋肉を決める
（muscles.from_parts。今までの「部位の軸に 1、補助の部位の軸に 0.5」と同じ数になる）。
セット数は 0.5 の倍数になる（2進数でちょうど表せるので丸めない）。整数になるときは int で返す。
ウォームアップの印（warmup）のついた行は数えない（目安の 10〜20 セットは本番セットの数のため）。印のない行は本番セット。
完了の印では絞らない（アプリにない）。回数だけの行も、負荷量が 0 の行も数える。非表示の部位も数える。
名前を付け替えた部位は、新しい名前が表（muscles.PART_MUSCLES）にあるときだけ数える。知らない名前（首など）と、消えて名前が引けない部位は数えない。
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date

from training.domain import muscles as muscle_rules
from training.domain.calculations import add_days
from training.domain.model import SetRow

# 6軸（筋肉のまとまり。アプリの BALANCE_PARTS と同じ順）
BALANCE_PARTS = ("胸", "肩", "背中", "腕", "脚", "腹")

BAND_MIN, BAND_MAX = 10, 20  # 週の目安（1部位あたりのセット数）


def row_muscles(r: SetRow, part_name: Callable[[str], str | None]) -> muscle_rules.Muscles:
    """行の筋肉。種目で決めた筋肉がなければ、部位と補助の部位の名前から。"""
    if r.muscles is not None:
        return r.muscles
    return muscle_rules.from_parts(part_name(r.body_part_id), [part_name(i) for i in r.secondary_part_ids])


def count_sets(rows: list[SetRow], part_name: Callable[[str], str | None], start: str, end: str) -> list[float]:
    """start〜end（両端を含む）の軸ごとのセット数（BALANCE_PARTS の順）。part_name は部位の ID から名前を引く（引けなければ None）。"""
    halves = [0] * len(BALANCE_PARTS)  # 0.5 セットを 1 とした数
    for r in rows:
        if r.warmup or r.date < start or r.date > end:
            continue
        for group, n in muscle_rules.group_sets(row_muscles(r, part_name)).items():
            halves[BALANCE_PARTS.index(group)] += int(n * 2)
    return [half_number(h) for h in halves]


def half_number(halves: int) -> float:
    """0.5 を 1 とした数を、セット数に戻す（整数なら int）。"""
    return halves // 2 if halves % 2 == 0 else halves / 2


@dataclass(frozen=True)
class PartSets:
    """今の期間と、その前の期間（同じ長さ）の、軸ごとのセット数。from_ は start、to は as_of（end と今日の早いほう）。"""

    from_: str
    to: str
    previous_from: str
    previous_to: str
    days: int  # 頼まれた期間の日数（end − start + 1）。as_of で短くなっても変えない
    sets: list[float]  # 0.5 の倍数（整数なら int）
    previous: list[float]


def part_sets(rows: list[SetRow], part_name: Callable[[str], str | None], start: str, end: str, today: str) -> PartSets:
    """期間（start〜end）の部位ごとのセット数と、前の期間との比べ。

    今の期間は start〜as_of（as_of ＝ end と今日の早いほう。今日より先は数えない）。
    前の期間は、今の期間を 7 × ceil(日数 ÷ 7) 日だけ前にずらしたもの：月曜〜日曜なら前の週の月曜〜日曜、
    月曜〜今日なら前の週の月曜〜同じ曜日。
    """
    days = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
    as_of = min(end, today)
    shift = 7 * -(-days // 7)
    previous_from, previous_to = add_days(start, -shift), add_days(as_of, -shift)
    return PartSets(start, as_of, previous_from, previous_to, days,
                    count_sets(rows, part_name, start, as_of), count_sets(rows, part_name, previous_from, previous_to))


def distance(sets: float) -> float:
    """目安（BAND_MIN〜BAND_MAX）までの距離。目安の中なら 0。"""
    return max(0, BAND_MIN - sets) + max(0, sets - BAND_MAX)


def trend(sets: float, previous: float) -> str:
    """前の期間より目安に近づいたか（週＝7日までの期間だけ使う。views.part_sets）：toward（近づいた）・away（離れた）・same（同じ）。"""
    now, before = distance(sets), distance(previous)
    return "toward" if now < before else "away" if now > before else "same"
