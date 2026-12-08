"""組み立て（DI）。なりたい自分の種類を VisionTable 用の同期に登録し、ユースケースを作る。

依存の向き：presentation → application → domain ← infrastructure。KARADA・ことばのコンテキストは import しない。
3つのアプリをまとめた MCP（services/hub）とアプリ用の同期の Lambda（services/vision/app_api.py）が使う。
"""

from datetime import datetime
from typing import Callable

from sync.engine import SyncEngine
from sync.store import DynamoDBSyncStore, InMemorySyncStore
from vision.application.service import VisionService
from vision.infrastructure.sync_entities import create_registry
from vision.infrastructure.sync_repository import SyncVisionRepository

__all__ = ["create_engine", "create_registry", "create_service"]


def create_engine(table_name: str | None) -> SyncEngine:
    """VisionTable の同期。テーブル名がなければメモリーに置く（PC 用。止めると消える）。

    キーと LSI の名前は MealsTable・WordsTable と同じ（pk EATER#<sub>、sk SYNC#…、LSI by_day・day_key）なので、
    同期の部品はそのまま使える。vision では並びのキー（day_key）を使わない。
    """
    registry = create_registry()
    store = DynamoDBSyncStore(table_name, registry.index_key) if table_name else InMemorySyncStore(registry.index_key)
    return SyncEngine(store, registry)


def create_service(engine: SyncEngine, now: Callable[[], datetime]) -> VisionService:
    return VisionService(SyncVisionRepository(engine), now)
