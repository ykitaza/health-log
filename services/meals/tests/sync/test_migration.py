"""移行のスクリプト（scripts/migrate_to_sync.py）。moto の DynamoDB で、今の形の項目から移す。"""

import importlib.util
import json
from datetime import date, time
from pathlib import Path

import boto3
import pytest

from meals.domain.meal_template import MealTemplate
from meals.domain.nutrition_goal import DailyTarget, NutritionGoal, Policy
from meals.domain.values import DayType, EatenOn, EaterId, MealSlot
from meals.infrastructure import sync_repositories as synced
from meals.infrastructure.serialization import goal_to_dict, meal_to_dict, template_to_dict
from tests.domain.factories import EATER, lunch
from tests.sync.conftest import TABLE, dynamodb_engine

_spec = importlib.util.spec_from_file_location(
    "migrate_to_sync", Path(__file__).parents[2] / "scripts" / "migrate_to_sync.py")
migration = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(migration)

GOAL = NutritionGoal(EATER, Policy.BULK, 70, 2.0, DailyTarget(2800, 70, 380), DailyTarget(2400, 70, 280))
OTHER = EaterId("someone-else")


def _put_old(eater: EaterId, sk: str, data: dict, **attributes) -> None:
    """移行の前の形の項目を、DynamoDB に直に書く（pk は EATER#…、中身は JSON の文字列 data）。"""
    item = {"pk": f"EATER#{eater.value}", "sk": sk, "data": json.dumps(data), **attributes}
    boto3.resource("dynamodb").Table(TABLE).put_item(Item=item)


def _old_data():
    """今の MCP（移行の前）が書く形の項目。"""
    for meal in (lunch("m1", EatenOn(date(2026, 10, 12), MealSlot.LUNCH, time(12, 30))), lunch("m2", eater=OTHER)):
        day_key = f"{meal.eaten_on.day.isoformat()}#{list(MealSlot).index(meal.eaten_on.slot)}"
        _put_old(meal.eater_id, f"MEAL#{meal.id}", meal_to_dict(meal), day_key=day_key)
    template = MealTemplate.from_meal(lunch(), "いつもの昼")
    _put_old(EATER, f"TEMPLATE#{template.name}", template_to_dict(template))
    _put_old(EATER, "GOAL", goal_to_dict(GOAL))
    _put_old(EATER, "DAYTYPE#2026-10-12", {"day_type": DayType.TRAINING.value})
    _put_old(EATER, "WEIGHT#2026-10-12", {"kg": 67.0})  # 体重（今は書かない形）は移さない


@pytest.mark.anyio
async def test_読み取りだけなら何も書かない(dynamodb_table):
    _old_data()
    counts = migration.migrate(TABLE, apply=False)
    assert (counts["meal"], counts["meal_template"], counts["nutrition_goal"], counts["day_type"]) == (2, 1, 1, 1)
    assert counts["users"] == 2 and counts["accepted"] == 0
    assert dynamodb_engine().head(EATER.value) == 0


@pytest.mark.anyio
async def test_移すと同期の実装で同じものが読め_もう一度動かしても増えない(dynamodb_table):
    _old_data()
    counts = migration.migrate(TABLE, apply=True, changed_at="2026-11-08T00:00:00.000Z")
    assert counts["accepted"] == counts["changes"] == 2 * 3 + 1 + 1 + 1  # 食事2件は、食事1つと品目2つずつ
    engine = dynamodb_engine()
    meals = synced.SyncMealRepository(engine)
    assert await meals.get(EATER, "m1") == lunch("m1", EatenOn(date(2026, 10, 12), MealSlot.LUNCH, time(12, 30)))
    assert await meals.get(EATER, "m2") is None  # ほかの人の食事は、その人の pk に移る
    assert await meals.get(OTHER, "m2") == lunch("m2", eater=OTHER)
    assert await synced.SyncMealTemplateRepository(engine).get(EATER, "いつもの昼") == MealTemplate.from_meal(
        lunch(), "いつもの昼")
    assert await synced.SyncGoalRepository(engine).get(EATER) == GOAL
    assert await synced.SyncDayTypeRepository(engine).get(EATER, date(2026, 10, 12)) == DayType.TRAINING

    again = migration.migrate(TABLE, apply=True)
    assert again["accepted"] == 0 and again["duplicate"] == counts["changes"]
    old = boto3.resource("dynamodb").Table(TABLE).get_item(Key={"pk": f"EATER#{EATER.value}", "sk": "MEAL#m1"})
    assert "Item" in old  # 古い項目は消さない
