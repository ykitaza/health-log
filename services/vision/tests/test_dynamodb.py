"""VisionTable（moto）の上で、MCP の書き込み・アプリ用の API の送信と受け取りを確かめる。

テーブルは cdk/lib/vision-stack.ts と同じ形（pk・sk、LSI by_day の day_key）。
"""

import json
import uuid
from datetime import UTC, datetime

import anyio
import boto3
import pytest
from moto import mock_aws

import app_api
from tests.conftest import Clock
from vision.application.service import AspirationInput, StepInput
from vision.domain import model as m
from vision.main import create_engine, create_service

TABLE = "vision-test"
APP_CLIENT = "torelog-app-client-id"


@pytest.fixture
def table(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-northeast-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    with mock_aws():
        boto3.client("dynamodb").create_table(
            TableName=TABLE,
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": n, "AttributeType": "S"} for n in ("pk", "sk", "day_key")],
            LocalSecondaryIndexes=[{"IndexName": "by_day", "KeySchema": [
                {"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "day_key", "KeyType": "RANGE"}],
                "Projection": {"ProjectionType": "ALL"}}],
            BillingMode="PAY_PER_REQUEST")
        yield TABLE


def event(method, path, body=None, query=None, scope="torelog-api/training.read torelog-api/training.write",
          client_id=APP_CLIENT):
    return {"rawPath": path, "requestContext": {"http": {"method": method}, "authorizer": {"jwt": {"claims": {
        "sub": "alice", "token_use": "access", "client_id": client_id, "scope": scope}}}},
        "body": json.dumps(body) if body is not None else None, "queryStringParameters": query}


def push(api, changes):
    res = api.handle(event("POST", "/v1/sync/changes", {"device_id": "phone", "changes": changes}))
    return res["statusCode"], json.loads(res["body"])


def app_change(entity_type, op, fields=None, entity_id=None):
    c = {"change_id": str(uuid.uuid4()), "entity_type": entity_type, "entity_id": entity_id or str(uuid.uuid4()),
         "parent_id": None, "op": op,
         # 日付を直書きすると、日が変わってサーバーの書いた時刻より古くなり、後勝ちで負ける。今の時刻を使う
         "changed_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")}
    if fields is not None:
        c["fields"] = fields
    return c


def test_MCP_で作った場面をアプリが受け取り_アプリで選んだものを_MCP_が読む(table):
    engine = create_engine(table)
    service = create_service(engine, Clock())
    api = app_api.create_api(engine, APP_CLIENT)

    added = anyio.run(service.add_aspiration, "alice", AspirationInput(
        m.Words("職場で頼られている"), m.Category.WORK, (StepInput("記事を1本読む", target_url="https://zenn.dev/"),)))
    aspiration_id = added["aspiration"]["id"]

    res = api.handle(event("GET", "/v1/sync/changes", query={"after": "0"}))
    entries = json.loads(res["body"])["entries"]
    assert sorted(e["change"]["entity_type"] for e in entries) == ["aspiration", "aspiration_version", "small_step"]
    assert all(e["change"]["origin"] == "mcp" for e in entries)
    version_id = next(e["change"]["entity_id"] for e in entries if e["change"]["entity_type"] == "aspiration_version")

    # アプリで「この言葉にする」：版を adopted にする。写真を付ける
    photo_id = str(uuid.uuid4())
    status, body = push(api, [
        app_change("aspiration_version", "update", {"status": "adopted", "decided_at": "2026-12-01T12:00:00.000Z"},
                   version_id),
        app_change("photo", "create", {"width": 1600, "height": 1200, "storage": "device", "object_key": None}, photo_id),
        app_change("aspiration", "update", {"photo_id": photo_id}, aspiration_id),
    ])
    assert status == 200 and [r["status"] for r in body["results"]] == ["accepted"] * 3
    got = anyio.run(service.get_aspiration, "alice", aspiration_id)
    assert got["has_photo"] and got["proposed"] == [] and got["history"][0]["status"] == "adopted"
    assert anyio.run(service.last_app_sync_at, "alice") is not None


def test_アプリからは決まりに合わない変更を断る(table):
    api = app_api.create_api(create_engine(table), APP_CLIENT)
    status, body = push(api, [
        app_change("nudge_setting", "delete", entity_id="current"),
        app_change("aspiration_version", "create", {"aspiration_id": str(uuid.uuid4()), "kind": "written", "text": "x",
                                                    "status": "proposed"}),
        app_change("aspiration", "create", {"text": "x", "origin": "user"}),
    ])
    assert status == 200
    assert [r["status"] for r in body["results"]] == ["rejected", "rejected", "accepted"]
    assert [r["error"]["code"] for r in body["results"][:2]] == ["op_not_allowed", "invalid_fields"]


def test_アプリ用の_API_は_torelog_app_のトークンと_training_の_scope_だけ(table):
    api = app_api.create_api(create_engine(table), APP_CLIENT)
    assert api.handle(event("GET", "/v1/sync/snapshot", client_id="authz-api"))["statusCode"] == 401
    meals_only = api.handle(event("GET", "/v1/sync/snapshot", scope="torelog-api/meals.read"))
    assert meals_only["statusCode"] == 200 and json.loads(meals_only["body"])["states"] == []
    res = api.handle(event("POST", "/v1/sync/changes", {"device_id": "d", "changes": [app_change(
        "aspiration", "create", {"text": "y", "origin": "user"})]}, scope="torelog-api/training.read"))
    assert json.loads(res["body"])["results"][0]["error"]["code"] == "insufficient_scope"


def test_ハンドラーは環境変数のテーブルとクライアントで作る(table, monkeypatch):
    monkeypatch.setenv("VISION_TABLE", table)
    monkeypatch.setenv("APP_CLIENT_ID", APP_CLIENT)
    monkeypatch.setattr(app_api, "_api", None)
    res = app_api.handler(event("GET", "/v1/sync/snapshot"), None)
    assert res["statusCode"] == 200 and json.loads(res["body"])["states"] == []
    assert app_api.handler(event("POST", "/v1/audio"), None)["statusCode"] == 404  # 読み上げはことばだけ
