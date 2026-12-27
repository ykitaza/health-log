"""自重の種目（回数だけ）の重量・負荷量。アプリ（apps/karada/lib/bodyweight.ts）と同じ結果になるようにする
（testdata/training/bodyweight.json で確かめる）。

自重の重量 ＝ その日の体重 × 種目の割合（体重に対する割合、0〜1）を小数第1位（0.1kg）に丸めた値（.5 は上げる）。
体重は、その日の体重。なければ、その前のいちばん近い日の体重（30日以内）。それもなければ None。
割合が 0（プランクなど）や、丸めた結果が 0 以下になる場合は None（workout_sets.weight_kg > 0 を満たす値だけ返す）。
割合は種目ごとに持つ。持っていない種目（割合を足す前の種目、MCP で割合を省いて足した種目）は、名前から決める。
記録時に算出した重量を workout_sets.weight_kg に保存し、過去の weight_kg = None の記録にも同じ式でフォールバックすることで、
負荷量・推定1RM・自己ベスト・推移などすべて重量×回数の種目と同様に扱える。
"""

from __future__ import annotations

from dataclasses import replace

from training.domain.calculations import days_between
from training.domain.catalog import normalize
from training.domain.measures import round1
from training.domain.model import Exercise, RecordType, SetRow

LOOKBACK_DAYS = 30
DEFAULT_RATIO = 0.65  # 名前で決まらない自重の種目

# 名前に含む言葉と割合。上から順に見る（「膝つき腕立て」を「腕立て」より先に見る）。プランクなど時間で行う種目は入れない
NAME_RATIOS: tuple[tuple[str, float], ...] = (
    ("プランク", 0),
    ("膝つき", 0.5),
    ("懸垂", 1),
    ("チンニング", 1),
    ("チンアップ", 1),
    ("プルアップ", 1),
    ("ディップス", 0.95),
    ("スクワット", 0.7),
    ("腕立て", 0.65),
    ("プッシュアップ", 0.65),
    ("クランチ", 0.3),
    ("腹筋", 0.3),
    ("シットアップ", 0.3),
    ("レッグレイズ", 0.3),
    ("アブローラー", 0.3),
)


def default_ratio(name: str) -> float:
    """名前から決める割合（種目の割合の初期値）。"""
    key = normalize(name)
    return next((ratio for word, ratio in NAME_RATIOS if normalize(word) in key), DEFAULT_RATIO)


def ratio_of(exercise: Exercise) -> float | None:
    """その種目の割合。重量×回数の種目は None（重量で出す）。"""
    if exercise.record_type != RecordType.REPS_ONLY:
        return None
    return exercise.bodyweight_ratio if exercise.bodyweight_ratio is not None else default_ratio(exercise.name)


def bodyweight_weight_kg(body_weight_kg: float | None, ratio: float | None) -> float | None:
    """体重と割合から、自重トレの1セット分の重量（kg）を出す（小数第1位に丸める。.5 は上げる）。
    体重がない、割合がない・0 以下、または丸めた結果が 0 以下なら None。"""
    if body_weight_kg is None or ratio is None or body_weight_kg <= 0 or ratio <= 0:
        return None
    w = round1(body_weight_kg * ratio)
    return w if w > 0 else None


def weight_on(weights: list[tuple[str, float]], day: str) -> float | None:
    """その日の体重。なければ、その前のいちばん近い日の体重（30日以内）。weights は日ごとの体重（日付の順でなくてよい）。"""
    best: tuple[str, float] | None = None
    for d, kg in weights:
        if d <= day and days_between(d, day) <= LOOKBACK_DAYS and (best is None or d > best[0]):
            best = (d, kg)
    return best[1] if best else None


def with_bodyweight(rows: list[SetRow], weights: list[tuple[str, float]]) -> list[SetRow]:
    """回数だけのセット（weight_kg が未保存で割合のある行）に、自重の負荷（体重 × 割合、0.1kg 丸め）を入れる。体重がない・割合 0 なら None。"""
    out = []
    for r in rows:
        if r.weight_kg is None and r.bodyweight_ratio is not None:
            kg = weight_on(weights, r.date)
            r = replace(r, bodyweight_load_kg=bodyweight_weight_kg(kg, r.bodyweight_ratio))
        out.append(r)
    return out


def missing_bodyweight(rows: list[SetRow]) -> int:
    """体重の記録がないため、負荷量に入らなかった自重のセットの数（割合が 0 の種目は数えない）。"""
    return sum(1 for r in rows if r.weight_kg is None and (r.reps or 0) > 0 and (r.bodyweight_ratio or 0) > 0
               and r.bodyweight_load_kg is None)
