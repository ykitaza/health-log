"""アプリ（apps/vision）と同じテストのデータ（testdata/vision）で、同期の決まり・決まった ID・上限・日付の区切りを確かめる。"""

import json
import uuid
from datetime import datetime
from pathlib import Path

import pytest

from sync.registry import Rejection
from vision.domain import model as m
from vision.domain.catalog import NUDGE_SETTING_ID, VISION_NAMESPACE, nudge_app_id
from vision.domain.day import DAY_START_HOUR, business_day
from vision.domain.photo_url import MAX_URL, photo_url_problem
from vision.infrastructure.sync_entities import create_registry

TESTDATA = Path(__file__).parents[3] / "testdata" / "vision"
REGISTRY = create_registry()


def load(name: str) -> dict:
    return json.loads((TESTDATA / name).read_text())


@pytest.mark.parametrize("case", load("changes.json")["cases"], ids=lambda c: c["name"])
def test_アプリから届く変更(case):
    raw = {"change_id": str(uuid.uuid4()), "entity_type": case["entity_type"],
           "entity_id": case.get("entity_id") or str(uuid.uuid4()), "parent_id": None, "op": case["op"],
           "changed_at": "2026-12-01T12:00:00.000Z"}
    if "fields" in case:
        raw["fields"] = case["fields"]
    result = REGISTRY.parse_change(raw, REGISTRY.types_in({"training"}), "device")
    if case["expected"] == "accepted":
        assert not isinstance(result, Rejection), result
    else:
        assert isinstance(result, Rejection) and result.code == case["code"], result


@pytest.mark.parametrize("case", load("photo_urls.json")["cases"], ids=lambda c: c["note"])
def test_届いた写真の_URL(case):
    assert load("photo_urls.json")["max_length"] == MAX_URL
    assert (photo_url_problem(case["url"]) is None) == case["ok"], photo_url_problem(case["url"])


def test_名前空間と出すアプリの_ID():
    data = load("catalog.json")
    assert data["namespace"] == str(VISION_NAMESPACE) and data["nudge_setting_id"] == NUDGE_SETTING_ID
    for case in data["nudge_app_ids"]:
        assert nudge_app_id(case["package_name"]) == case["expected"]


def test_上限():
    limits = load("rules.json")["limits"]
    assert limits == {"aspirations_per_user": m.MAX_ASPIRATIONS, "versions_per_aspiration": m.MAX_VERSIONS,
                      "steps_per_aspiration": m.MAX_STEPS, "practices_per_aspiration": m.MAX_PRACTICES,
                      "moments_per_aspiration": m.MAX_MOMENTS,
                      "moments_shown": m.MOMENTS_SHOWN}


@pytest.mark.parametrize("case", load("rules.json")["business_day"], ids=lambda c: c["at"])
def test_日付の区切りは午前4時(case):
    assert load("rules.json")["day_start_hour"] == DAY_START_HOUR
    assert business_day(datetime.fromisoformat(case["at"].replace("Z", "+00:00"))).isoformat() == case["expected"]
