"""筋トレの対象の種類を、同期の仕組み（sync）に登録する。項目はアプリの SQLite（apps/karada/db/migrations.ts）と同じ。

範囲はアプリの apps/karada/lib/limits.ts に合わせる（アプリで通った記録を、同期で断らないように）。
名前の長さは、アプリが書記素（絵文字も1文字）で40文字までにしているので、ここではコードポイントで200までにする。
scope は torelog-api/training.read・training.write。
睡眠（sleep_session）と心拍の日のまとめ（heart_rate_day）と歩数の日の合計（step_day）は、アプリが Health Connect から
取り込んだものだけ（手入力はない。origin は import）。心拍のサンプルと歩数の1件ごとの記録そのものは受け取らない。
ケガ（injury）とその振り返り（injury_review）は、MCP もアプリも書く。上限と部位のコードは training.domain.injury と同じ。
項目ごとに後勝ちで当てはめるので、項目の組み合わせ（部位と左右、状態と直せた日）は、同じ変更に両方の項目があるときだけ確かめる
（読む側は、食い違っていても読めるようにする。sync_repository.py）。
フェーズ（phase）はアプリだけが書く（MCP は読むだけ）。上限と決まりは training.domain.phase と同じ。組み合わせの決まりは、
ケガと同じく同じ変更に両方の項目があるときだけ確かめる。同時に実施中は1つ・止まっているかは、読む側が療養の行から決める。
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, model_validator

from sync.fields import Day, FieldsModel, Memo, Moment, Ref, SortOrder
from sync.registry import EntitySpec, Registry, Rejection
from training.domain.injury import (
    MAX_CAUSE,
    MAX_FIX,
    MAX_PHASE,
    MAX_REVIEW_NOTE,
    MAX_SYMPTOM,
    SITES,
    ReviewResult,
    Side,
    SiteCode,
    Status,
)
from training.domain.phase import MAX_NAME as MAX_PHASE_NAME
from training.domain.phase import MAX_TARGET_HISTORY, Direction
from training.domain.phase import Kind as PhaseKind
from training.domain.phase import Status as PhaseStatus
from training.domain.rules import (
    BODY_FAT_MAX,
    BODY_FAT_MIN,
    BODY_WEIGHT_MAX,
    BODY_WEIGHT_MIN,
    RATIO_MAX,
    RATIO_MIN,
    REPS_MAX,
    SET_WEIGHT_MAX,
)

AREA = "training"
Name = Annotated[str, Field(min_length=1, max_length=200)]
# フォームの動画のリンク。https:// で始まり、空白を含まないもの（アプリの lib/limits.ts の FORM_VIDEO_URL_MAX_LENGTH・formVideoUrlError と同じ）
MuscleCode = Annotated[str, Field(min_length=1, max_length=40)]
FormVideoUrl = Annotated[str, Field(max_length=2000, pattern=r"^https://\S+$")]


class BodyPartFields(FieldsModel):
    name: Name = None
    sort_order: SortOrder = None
    hidden: bool = None


class ExerciseFields(FieldsModel):
    body_part_id: Ref = None
    name: Name = None
    record_type: Literal["weight_reps", "reps_only"] = None
    sort_order: SortOrder = None
    hidden: bool = None
    # 回数だけの種目の、体重に対する割合（0〜1。自重の負荷量 ＝ 体重 × 割合 × 回数）。null・なしは名前から決める
    bodyweight_ratio: Annotated[float, Field(ge=RATIO_MIN, le=RATIO_MAX)] | None = None
    # BIG3 の役。1つの役は1つの種目だけ（アプリが前の種目から外して送る。重なったら ID の小さいほう。training.domain.big3）
    big3: Literal["bench", "squat", "deadlift"] | None = None
    form_video_url: FormVideoUrl | None = None  # フォームの動画のリンク。記録の入力の画面から開く
    # 補助で効く部位の ID（部位の量に 0.5 セットずつ足す。training.domain.part_sets）。前の版のアプリは送らないので省いてよい。
    # null・なしは既定（初期の種目は training.domain.catalog の SECONDARY_DEFAULTS、ほかは なし）、[] は「なし」と決めたもの。
    # 断った変更は送り直されないので、重なり・主の部位・ない部位は断らず、読む側が除く
    secondary_part_ids: Annotated[list[Ref], Field(max_length=50)] | None = None
    # 主・補助の筋肉の code（#376。training.domain.muscles）。前の版のアプリは送らないので省いてよい。null は決めていない
    # （初期の筋肉か、部位の名前から決める。catalog.exercise_muscles）。アプリは 2 つを組で送る（どちらかを変えたら両方）。
    # 知らない code（あとの版で足した筋肉）・重なりは断らず、読む側が除く（断った変更は送り直されないため）
    primary_muscles: Annotated[list[MuscleCode], Field(max_length=30)] | None = None
    secondary_muscles: Annotated[list[MuscleCode], Field(max_length=30)] | None = None


class WorkoutEntryFields(FieldsModel):
    date: Day = None
    exercise_id: Ref = None
    sort_order: SortOrder = None


class WorkoutSetFields(FieldsModel):
    entry_id: Ref = None
    set_index: Annotated[int, Field(ge=0, le=1000)] = None
    weight_kg: Annotated[float, Field(gt=0, le=SET_WEIGHT_MAX)] | None = None  # 回数だけの種目は直近体重×割合（体重なし・割合0は null）
    reps: Annotated[int, Field(ge=0, le=REPS_MAX)] = None
    memo: Memo = None
    done: bool = None
    # ウォームアップのセット（部位の量に数えない）。前の版のアプリは送らないので省いてよい。読む側はないとき false にする
    warmup: bool = None


class BodyRecordFields(FieldsModel):
    date: Day = None
    measured_at: Moment = None
    weight_kg: Annotated[float, Field(ge=BODY_WEIGHT_MIN, le=BODY_WEIGHT_MAX)] | None = None
    body_fat_pct: Annotated[float, Field(ge=BODY_FAT_MIN, le=BODY_FAT_MAX)] | None = None
    lean_mass_kg: Annotated[float, Field(ge=0, le=300)] | None = None
    memo: Memo = None
    source: Literal["manual", "health_connect"] = None
    external_id: Annotated[str, Field(max_length=200)] | None = None
    origin_package: Annotated[str, Field(max_length=200)] | None = None

    @model_validator(mode="before")
    @classmethod
    def _drop_removed(cls, data: object) -> object:
        """筋肉率（muscle_pct）とウエスト（waist_cm）は外した。前の版のアプリが送ってきても、断らずに捨てる。"""
        if isinstance(data, dict):
            return {k: v for k, v in data.items() if k not in ("muscle_pct", "waist_cm")}
        return data


Minutes = Annotated[int, Field(ge=0, le=1440)]  # 1件の睡眠は24時間まで（アプリの SLEEP_MAX_MIN）


class SleepSessionFields(FieldsModel):
    date: Day = None  # 起きた日（その土地の日付）
    start_at: Moment = None
    end_at: Moment = None
    asleep_min: Minutes = None  # 眠っていた分（全体から、起きていた・ベッドの外の段階を引いたもの）
    awake_min: Minutes = None
    source: Literal["health_connect"] = None
    external_id: Annotated[str, Field(max_length=200)] | None = None
    origin_package: Annotated[str, Field(max_length=200)] | None = None


Bpm = Annotated[float, Field(ge=1, le=300)]  # 拍/分（Health Connect の範囲。アプリの BPM_MIN・BPM_MAX）


class HeartRateDayFields(FieldsModel):
    date: Day = None  # 端末の暦の日付。ID は日付から決める（アプリの heartRateDayId）
    resting_bpm: Bpm | None = None
    avg_bpm: Bpm | None = None  # その日のサンプルの平均・最低・最高（サンプルがなければ null）
    min_bpm: Bpm | None = None
    max_bpm: Bpm | None = None
    samples: Annotated[int, Field(ge=0, le=1000000)] = None  # その日のサンプルの数


StepCount = Annotated[int, Field(ge=1, le=1000000)]  # 1日の歩数（Health Connect の Steps の1件の範囲。アプリの STEPS_MIN・STEPS_MAX）


class StepDayFields(FieldsModel):
    date: Day = None  # 端末の暦の日付。ID は日付から決める（アプリの stepDayId）
    steps: StepCount = None  # その日の合計（Health Connect の集計。複数のアプリが同じ時間を書いた重なりは除かれている）


class SettingFields(FieldsModel):
    value: Annotated[str, Field(max_length=1000)] | None = None


class InjuryFields(FieldsModel):
    occurred_on: Day = None  # 痛めた日
    site: SiteCode = None  # 部位のコード（training.domain.injury.SITES）
    side: Side | None = None  # 左右のない部位と、左右が分からないときは null
    exercise_id: Ref | None = None  # そのときの種目（なければ null）
    phase: Annotated[str, Field(max_length=MAX_PHASE)] = None  # 場面
    symptom: Annotated[str, Field(max_length=MAX_SYMPTOM)] = None  # 症状
    cause: Annotated[str, Field(max_length=MAX_CAUSE)] = None  # 原因の自己分析（本人の言葉。空でもよい）
    fix: Annotated[str, Field(max_length=MAX_FIX)] = None  # 次の直し方（本人の言葉。空でもよい）
    status: Status = None  # fixing（直している途中）・fixed（直せた）
    fixed_on: Day | None = None  # 直せたにした日（直している途中なら null）


class InjuryReviewFields(FieldsModel):
    injury_id: Ref = None  # 振り返るケガ
    date: Day = None  # 試した日
    result: ReviewResult = None  # fixed（直せた）・not_yet（まだ）・pain（痛んだ）
    note: Annotated[str, Field(max_length=MAX_REVIEW_NOTE)] = None
    exercise_id: Ref | None = None  # 試した種目（なければ null）


Weight = Annotated[float, Field(ge=BODY_WEIGHT_MIN, le=BODY_WEIGHT_MAX)]  # 体重（体組成の weight_kg と同じ範囲）
# 食事の目標と同じ範囲（meals の sync_entities.py の Kcal・Grams）。training は meals に依存しない（pyproject に meals がない）ので
# import せず、値が同じことは両方を入れる組み立ての場所のテスト（services/app_api/tests）で確かめる
Kcal = Annotated[float, Field(ge=0, le=20000)]
Grams = Annotated[float, Field(ge=0, le=5000)]
OneRm = Annotated[float, Field(gt=0, le=1000)]


class PhaseDayTarget(FieldsModel):
    kcal: Kcal | None = None
    protein_g: Grams | None = None


class PhaseMealTargets(FieldsModel):
    """フェーズの食事の目標。食事の目標（nutrition_goal の targets）と同じく、筋トレの日と休みの日を1つの項目にする。"""

    training_day: PhaseDayTarget
    rest_day: PhaseDayTarget


class PhaseBig3(FieldsModel):
    """BIG3 の推定1RM（kg。アプリが開始前の記録から出す）。記録がなければ null。"""

    bench: OneRm | None = None
    squat: OneRm | None = None
    deadlift: OneRm | None = None


class PhaseSnapshot(FieldsModel):
    """開始時の記録（振り返りの before に使う）。ないものは null。"""

    weight_kg: Weight | None = None
    body_fat_pct: Annotated[float, Field(ge=BODY_FAT_MIN, le=BODY_FAT_MAX)] | None = None
    big3: PhaseBig3 | None = None
    growth_score: Annotated[int, Field(ge=0, le=100)] | None = None


class PhaseTargetChange(FieldsModel):
    date: Day  # 変えた日（最初の1件は開始日）
    target_weight_kg: Weight
    end_date: Day
    weight_kg: Weight | None = None  # 線の始まりの体重（なければ前の線の値から引く）


class PhaseFields(FieldsModel):
    kind: PhaseKind = None  # normal（通常）・rehab（療養）
    direction: Direction | None = None  # bulk・cut・maintain（通常だけ。療養は null）
    name: Annotated[str, Field(max_length=MAX_PHASE_NAME)] = None  # 空なら「増量 16週」のように出す
    start_date: Day = None
    end_date: Day | None = None  # 予定の終わり（止まった日を含まない。療養は null）
    target_weight_kg: Weight | None = None  # 通常だけ
    meal_targets: PhaseMealTargets | None = None
    snapshot: PhaseSnapshot | None = None
    status: PhaseStatus = None  # active・ended・aborted
    paused_phase_id: Ref | None = None  # 療養だけ：止めた通常のフェーズ
    # 目標と終了日の変更の履歴（最初の1件は開始日）。予定の線を引き直すのに使う。一覧ごと置き換わる
    target_history: Annotated[list[PhaseTargetChange], Field(max_length=MAX_TARGET_HISTORY)] = None
    ended_on: Day | None = None  # 終えた・中断した日（この日はフェーズに含まない）


def _reject(field: str, message: str, detail: str) -> Rejection:
    return Rejection("invalid_fields", message, ({"field": f"fields.{field}", "message": detail},))


APPEARANCE_LOOK_ID = "appearance_look"  # 見た目（アプリの設定。端末の sync_meta の appearance.look にも写す）
APPEARANCE_LOOKS = ("hud", "classic", "stadium")  # stadium は #324 で足した（古い版のアプリは知らない値を写さない）


def _check_setting(entity_id: str, fields: dict) -> Rejection | None:
    """設定は、ほかの ID なら何でも受ける（古い版・新しい版が違う ID を足しても止まらない）。見た目だけ、値を決める。"""
    if entity_id == APPEARANCE_LOOK_ID and "value" in fields and fields["value"] not in APPEARANCE_LOOKS:
        return _reject("value", "見た目（appearance_look）は hud・classic・stadium のどれかにしてください", "hud・classic・stadium")
    return None


def _check_phase(entity_id: str, fields: dict) -> Rejection | None:
    """同じ変更に入っている項目どうしの決まり（入っていない項目とは比べない。項目ごとに後勝ちのため）。"""
    kind = fields.get("kind")
    if kind == "rehab":
        for name in ("direction", "target_weight_kg", "end_date"):
            if fields.get(name) is not None:
                return _reject(name, f"療養（rehab）には {name} を入れません", "rehab は null")
    if kind == "normal":
        if fields.get("paused_phase_id") is not None:
            return _reject("paused_phase_id", "止めたフェーズ（paused_phase_id）は療養だけが持ちます", "normal は null")
        for name in ("direction", "target_weight_kg", "end_date"):
            if name in fields and fields[name] is None:
                return _reject(name, f"通常のフェーズには {name} が要ります", "normal は必須")
    start, end, ended = fields.get("start_date"), fields.get("end_date"), fields.get("ended_on")
    if start and end and end < start:
        return _reject("end_date", "終了日は開始日と同じか後の日にしてください", "start_date と同じか後の日")
    if start and ended and ended < start:
        return _reject("ended_on", "終えた日は開始日と同じか後の日にしてください", "start_date と同じか後の日")
    if "status" in fields and "ended_on" in fields and (fields["status"] == "active") != (fields["ended_on"] is None):
        return _reject("ended_on", "終えた日（ended_on）は、状態が ended・aborted のときだけ入れてください",
                       "active なら null、ended・aborted なら日付")
    if fields.get("paused_phase_id") == entity_id:
        return _reject("paused_phase_id", "自分を止めることはできません", "ほかのフェーズの ID")
    return None


def _check_injury(entity_id: str, fields: dict) -> Rejection | None:
    """同じ変更に入っている項目どうしの決まり（入っていない項目とは比べない。項目ごとに後勝ちのため）。"""
    site, side = fields.get("site"), fields.get("side")
    if site is not None and side is not None and not SITES[site].sided:
        return _reject("side", f"{site} には左右がありません", "左右のない部位は null")
    if "status" in fields and "fixed_on" in fields and (fields["status"] == "fixed") != (fields["fixed_on"] is not None):
        return _reject("fixed_on", "直せた日（fixed_on）は、状態が fixed のときだけ入れてください", "fixed なら日付、fixing なら null")
    occurred, fixed = fields.get("occurred_on"), fields.get("fixed_on")
    if occurred and fixed and fixed < occurred:
        return _reject("fixed_on", "直せた日は、痛めた日と同じか後の日にしてください", "occurred_on と同じか後の日")
    return None


# create で要る項目。読む側（sync_repository.py）も、これがそろったものだけを読む
REQUIRED: dict[str, tuple[str, ...]] = {
    "body_part": ("name", "sort_order", "hidden"),
    "exercise": ("body_part_id", "name", "record_type", "sort_order", "hidden"),
    "workout_entry": ("date", "exercise_id", "sort_order"),
    "workout_set": ("entry_id", "set_index", "reps"),
    "body_record": ("date", "measured_at", "source"),
    "setting": ("value",),
    "sleep_session": ("date", "start_at", "end_at", "asleep_min", "awake_min", "source"),
    "heart_rate_day": ("date", "samples"),
    "step_day": ("date", "steps"),
    "injury": ("occurred_on", "site", "status"),
    "injury_review": ("injury_id", "date", "result"),
    "phase": ("kind", "start_date", "status"),
}


def register(registry: Registry) -> None:
    registry.register("body_part", EntitySpec(BodyPartFields, REQUIRED["body_part"], AREA))
    registry.register("exercise", EntitySpec(ExerciseFields, REQUIRED["exercise"], AREA))
    registry.register("workout_entry", EntitySpec(WorkoutEntryFields, REQUIRED["workout_entry"], AREA))
    registry.register("workout_set", EntitySpec(WorkoutSetFields, REQUIRED["workout_set"], AREA,
                                                owner=("workout_entry", "entry_id")))
    registry.register("body_record", EntitySpec(BodyRecordFields, REQUIRED["body_record"], AREA))
    registry.register("setting", EntitySpec(SettingFields, REQUIRED["setting"], AREA, check=_check_setting))
    registry.register("sleep_session", EntitySpec(SleepSessionFields, REQUIRED["sleep_session"], AREA))
    registry.register("heart_rate_day", EntitySpec(HeartRateDayFields, REQUIRED["heart_rate_day"], AREA))
    registry.register("step_day", EntitySpec(StepDayFields, REQUIRED["step_day"], AREA))
    registry.register("injury", EntitySpec(InjuryFields, REQUIRED["injury"], AREA, check=_check_injury))
    # 振り返りはケガといっしょに消す（アプリも MCP も、ケガを消すときに振り返りも消す）。owner は大量の削除の数え方だけが使う
    registry.register("injury_review", EntitySpec(InjuryReviewFields, REQUIRED["injury_review"], AREA,
                                                  owner=("injury", "injury_id")))
    registry.register("phase", EntitySpec(PhaseFields, REQUIRED["phase"], AREA, check=_check_phase))
