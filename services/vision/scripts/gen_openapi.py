"""なりたい自分のアプリ用 API の仕様（docs/api/vision-app-api.yaml）を作る。

同期の封筒（送信・受け取り・スナップショット・エラー）は KARADA の docs/api/app-api.yaml から写し、scope を training だけにする。
種類ごとの項目（*Fields）は、サーバーの登録（vision/infrastructure/sync_entities.py の pydantic のモデル）から作る。
サーバーの決まりを変えたら、これを流し直す（tests/test_openapi.py が、今のファイルと同じかを確かめる）。

  uv run python scripts/gen_openapi.py
"""

from __future__ import annotations

import copy
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from vision.infrastructure import sync_entities as se  # noqa: E402

SOURCE = ROOT / "docs" / "api" / "app-api.yaml"
TARGET = ROOT / "docs" / "api" / "vision-app-api.yaml"

MODELS = {
    se.ASPIRATION: ("AspirationFields", se.AspirationFields,
                    "なりたい場面1つ。言葉の5つ（text・reaction・why・short_name・self_image）は組で送り、変えるときは版（aspiration_version）を1件足す。"
                    "self_image は そのときの自分（その場面でできること・どんな人か）。"
                    "消すときは、版・そのためにすること・小さな一歩・叶った瞬間の delete も同じ送信に入れる。1人100件まで"),
    se.VERSION: ("AspirationVersionFields", se.VersionFields,
                 "言葉の版。本人が書いた版（written・rewritten）は adopted で作る。Claude の版（claude_drafted・claude_reviewed）は"
                 "proposed で届き、アプリは status・decided_at だけを変える。practices（そのためにすることの案。最初の一歩の案は small_step と"
                 "同じ決まり）は Claude の版だけが持ち、null は「することは変えない」。場面と一緒に消す。1つの場面に50件まで"),
    se.PRACTICE: ("PracticeFields", se.PracticeFields,
                  "そのためにすること（続ける練習・学ぶこと。済んだ・進み具合は持たない）。最初の一歩は small_step の practice_id で指す。"
                  "消すときは、その一歩の delete も同じ送信に入れる。場面と一緒に消す。1つの場面に5つまで"),
    se.SMALL_STEP: ("SmallStepFields", se.SmallStepFields,
                    "小さな一歩。target_kind が url なら target_url（https かアプリのリンク）、app なら target_package。"
                    "practice_id があれば、そのためにすることの最初の一歩（することごとに1つ。読む側は並び順の先頭1つ）。"
                    "null は すぐできる一歩（1つの場面に3つまで。読む側は並び順の先頭3つ）。場面と一緒に消す"),
    se.REALIZED_MOMENT: ("RealizedMomentFields", se.RealizedMomentFields, "叶った瞬間1回。場面と一緒に消す。1つの場面に200件まで"),
    se.NUDGE_APP: ("NudgeAppFields", se.NudgeAppFields,
                   "今日のひとつを出すアプリ1つ。entity_id は uuid5(vision の名前空間, package_name)（testdata/vision/catalog.json）"),
    se.NUDGE_SETTING: ("NudgeSettingFields", se.NudgeSettingFields,
                       "出さない時間（1人に1つ。entity_id は current）。アプリからは create・update・restore だけ"),
    se.PHOTO: ("PhotoFields", se.PhotoFields, "写真の情報（写真そのものは入れない。v1 は storage が device だけ）。"
               "URL から選んだ写真は credit（クレジット）と source_url（元のページ。https）を持つ"),
    se.PHOTO_PROPOSAL: ("PhotoProposalFields", se.PhotoProposalFields,
                        "届いた写真（MCP の suggest_photo が作る。画像の URL・クレジット・元のページは https で、サーバーは取りに行かない）。"
                        "アプリからは update（status・decided_at だけ）と、場面と一緒に消す delete だけ。1つの場面に50件まで"),
}
ENVELOPE = ["PushRequest", "PushResult", "ChangeError", "PushResponse", "EntityState", "ChangeRecord", "ChangesPage",
            "SnapshotPage", "FieldError", "Problem", "GatewayError"]
ENTITY_ID = {
    se.NUDGE_APP: "対象の ID（uuid5(vision の名前空間, package_name)）",
    se.NUDGE_SETTING: "current だけ",
}


def camel(entity_type: str) -> str:
    return "".join(part.capitalize() for part in entity_type.split("_"))


def _strip_titles(node):
    if isinstance(node, dict):
        node.pop("title", None)
        for value in node.values():
            _strip_titles(value)
    elif isinstance(node, list):
        for value in node:
            _strip_titles(value)


def fields_schema(model, description: str, entity_type: str) -> dict:
    schema = model.model_json_schema()
    _strip_titles(schema)
    for prop in schema.get("properties", {}).values():
        prop.pop("default", None)  # 既定の None は「送らない」の意味（サーバーは送られた項目だけを当てはめる）
    schema["additionalProperties"] = False
    required = "・".join(se.REQUIRED[entity_type]) or "なし"
    schema["description"] = f"{description}。create で要る項目：{required}"
    return schema


def change_schema(template: dict, entity_type: str, spec) -> dict:
    out = copy.deepcopy(template)
    props = out["properties"]
    props["entity_type"] = {"type": "string", "const": entity_type}
    props["entity_id"]["description"] = ENTITY_ID.get(entity_type, "対象の ID（UUID）")
    props["parent_id"] = {"type": "null", "description": "vision の種類は親と一緒に保存しない（子は aspiration_id で指す）。null か省く"}
    props["op"] = {"type": "string", "enum": list(spec.app_ops),
                   "description": f"アプリから送れる op：{'・'.join(spec.app_ops)}"}
    props["fields"] = {"$ref": f"#/components/schemas/{MODELS[entity_type][0]}",
                       "description": "create・update の項目。delete・restore には入れない"}
    return out


def build() -> dict:
    base = yaml.safe_load(SOURCE.read_text())
    paths = {p: copy.deepcopy(base["paths"][p]) for p in ("/v1/sync/changes", "/v1/sync/snapshot")}
    for item in paths.values():
        for operation in item.values():
            scopes = {s for req in operation.get("security", []) for s in req.get("cognito", [])}
            action = "write" if any(s.endswith(".write") for s in scopes) else "read"
            operation["security"] = [{"cognito": [f"torelog-api/training.{action}"]}]
    components = copy.deepcopy(base["components"])
    components["securitySchemes"]["cognito"]["flows"]["authorizationCode"]["scopes"] = {
        "openid": "OIDC", "torelog-api/training.read": "ひのめの記録を読む（KARADA の筋トレと同じ scope）",
        "torelog-api/training.write": "ひのめの記録を書く（同上）"}
    schemas = {"EntityType": {"type": "string", "enum": list(se.ENTITY_TYPES),
                              "description": "対象の種類。どれも torelog-api/training.* の scope で扱う"}}
    registry = se.create_registry()
    template = base["components"]["schemas"]["ReportChange"]
    for entity_type, (name, model, description) in MODELS.items():
        schemas[name] = fields_schema(model, description, entity_type)
    for entity_type in MODELS:
        schemas[f"{camel(entity_type)}Change"] = change_schema(template, entity_type, registry.specs[entity_type])
    schemas["Change"] = {
        "oneOf": [{"$ref": f"#/components/schemas/{camel(t)}Change"} for t in MODELS],
        "discriminator": {"propertyName": "entity_type",
                          "mapping": {t: f"#/components/schemas/{camel(t)}Change" for t in MODELS}},
    }
    for name in ENVELOPE:
        schemas[name] = base["components"]["schemas"][name]
    components["schemas"] = schemas
    return {
        "openapi": base["openapi"],
        "info": {
            "title": "ひのめ アプリ用 API",
            "version": "0.1.0",
            "description": (
                "スマホアプリ（ひのめ、apps/vision）の同期の API。設計は docs/vision-design.md の「データ」。\n\n"
                "- 形は KARADA のアプリ用 API（docs/api/app-api.yaml）の同期と同じ。テーブルと変更の番号は KARADA・ことばと別（VisionTable）\n"
                "- 認可：KARADA と同じ Cognito のアプリ用クライアント（torelog-app）のアクセストークン。scope は torelog-api/training.*\n"
                "- 利用者はトークンの sub で決まる。本文や URL に利用者の ID は入れない\n"
                "- 時刻は UTC の RFC 3339（ミリ秒まで）。日付は日本時間（午前4時で区切る）\n"
                "- 流量の制限：1秒2回・瞬間10回。超えると 429\n"
                "- 写真そのものは送らない（端末だけに置く。photo は大きさと置き場所だけ）"),
        },
        "servers": [{"url": "https://{apiId}.execute-api.ap-northeast-1.amazonaws.com",
                     "description": "cdk deploy の出力 VisionAppApiUrl（SSM /cognito-study/vision/app/api-url）",
                     "variables": {"apiId": {"default": "xxxxxxxxxx"}}}],
        "security": [],
        "paths": paths,
        "components": components,
    }


def render() -> str:
    header = ("# ひのめ アプリ用 API（同期）。設計は docs/vision-design.md。\n"
              "# services/vision/scripts/gen_openapi.py で作る（直接は直さない）。\n")
    return header + yaml.safe_dump(build(), allow_unicode=True, sort_keys=False, width=120)


if __name__ == "__main__":
    TARGET.write_text(render())
    print(f"{TARGET} を作りました")
