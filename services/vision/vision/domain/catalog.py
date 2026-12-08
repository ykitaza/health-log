"""vision の名前空間と、決まった ID（testdata/vision/catalog.json と同じ）。

出すアプリ（nudge_app）の ID はパッケージ名から決める（uuid5(名前空間, パッケージ名)。ID は小文字）。
同じアプリを2つの端末で足しても1つになる（ことばの expression_tag と同じ考え方）。
出さない時間（nudge_setting）は1人に1つで、ID は current。
"""

from __future__ import annotations

import uuid

VISION_NAMESPACE = uuid.UUID("5d2c8e1a-7b3f-4a9e-8c6d-1f0e2b4a6c8d")
NUDGE_SETTING_ID = "current"


def nudge_app_id(package_name: str) -> str:
    return str(uuid.uuid5(VISION_NAMESPACE, package_name))
