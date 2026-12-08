"""部位と種目のカタログ：初期の部位と種目、名前での探し方。

初期の部位と種目は、アプリ（apps/karada/db/seed.ts）と同じ固定の ID と名前にする（tests/test_catalog.py で確かめる）。
アプリが同期でまだ送っていなくても、MCP から同じ ID で記録できるようにするため。
同期に同じ ID の記録があれば、そちらを使う（名前を変えた・隠した・消したもの）。
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass

from training.domain.errors import NotFound, TrainingError
from training.domain.model import BodyPart, Exercise, RecordType
from training.domain.muscles import Muscles, clean, from_parts

SEED_BODY_PARTS: tuple[BodyPart, ...] = tuple(BodyPart(i, name, n, False) for n, (i, name) in enumerate([
    ("3fbee59a-e853-47b5-a143-3c145c2248d7", "胸"),
    ("bf32f045-2308-4099-9a21-c5d683db9b81", "背中"),
    ("ec37dcca-4ba3-4121-ac04-60d61a8ef112", "肩"),
    ("4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "脚"),
    ("e5e464f3-ce62-4396-ad40-8e25f464eae8", "上腕二頭筋"),
    ("8079335d-7d18-4764-9c17-06c91e153d62", "上腕三頭筋"),
    ("c9166ad9-9bab-4f2f-9af9-69c145ede18f", "腹筋"),
]))

_W, _R = RecordType.WEIGHT_REPS, RecordType.REPS_ONLY
SEED_EXERCISES: tuple[Exercise, ...] = tuple(Exercise(i, part, name, kind, n, False) for n, (i, part, name, kind) in enumerate([
    ("d41c7096-c246-4dfa-945a-e1cb329977a6", "3fbee59a-e853-47b5-a143-3c145c2248d7", "ベンチプレス", _W),
    ("62470461-a495-425d-87cd-7751b38993cc", "3fbee59a-e853-47b5-a143-3c145c2248d7", "インクラインダンベルプレス", _W),
    ("7a03db74-fc9b-454f-98bd-c36d6cca4dfa", "3fbee59a-e853-47b5-a143-3c145c2248d7", "ダンベルフライ", _W),
    ("aab7de2f-aaf3-43fe-80e7-34eff7375f36", "3fbee59a-e853-47b5-a143-3c145c2248d7", "ケーブルフライ", _W),
    ("21a1ef87-cb4b-42ea-81f2-a47fc123d68c", "3fbee59a-e853-47b5-a143-3c145c2248d7", "腕立て伏せ", _R),
    ("2b2e0dc4-c98d-4656-95f6-e9a21cf03004", "bf32f045-2308-4099-9a21-c5d683db9b81", "デッドリフト", _W),
    ("02415e5f-7beb-42b8-9572-2f7b6942a6da", "bf32f045-2308-4099-9a21-c5d683db9b81", "ラットプルダウン", _W),
    ("49c20811-a712-4f84-b156-8d4571c465b3", "bf32f045-2308-4099-9a21-c5d683db9b81", "ベントオーバーロウ", _W),
    ("0899dd52-5e21-4123-b917-fb2859b67f31", "bf32f045-2308-4099-9a21-c5d683db9b81", "シーテッドロウ", _W),
    ("11080b36-79ce-4306-a099-c779ae4323b3", "bf32f045-2308-4099-9a21-c5d683db9b81", "懸垂", _R),
    ("fc03a49d-a1f7-478a-b498-1ffaf4f08c5f", "ec37dcca-4ba3-4121-ac04-60d61a8ef112", "ショルダープレス", _W),
    ("213988f5-7619-44ec-8d5d-c429aa0150a6", "ec37dcca-4ba3-4121-ac04-60d61a8ef112", "サイドレイズ", _W),
    ("8b21c2a0-617d-4117-bb9d-29ec6075e477", "ec37dcca-4ba3-4121-ac04-60d61a8ef112", "リアレイズ", _W),
    ("a902b077-031a-4de6-814b-9ffb69b96778", "4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "スクワット", _W),
    ("de80c2e1-a6bd-479f-81a4-67bf46091634", "4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "レッグプレス", _W),
    ("f4e5b99e-69c9-4e32-b3a8-09a504b9bc12", "4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "ルーマニアンデッドリフト", _W),
    ("8cf56999-18b6-4181-8b87-e6ff03e24f4a", "4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "レッグエクステンション", _W),
    ("7b7a534d-e5aa-4a05-bc80-5abe5a01a9d9", "4297851d-7332-40e6-9ad8-8e7c9aee7d2f", "レッグカール", _W),
    ("03b4fdba-721e-4c90-ad62-4dd44e25b064", "e5e464f3-ce62-4396-ad40-8e25f464eae8", "バーベルカール", _W),
    ("bfea78af-73b3-47a6-a6a2-3a67532f7202", "e5e464f3-ce62-4396-ad40-8e25f464eae8", "ダンベルカール", _W),
    ("295306fe-33cf-4994-9e57-59e4510b3816", "e5e464f3-ce62-4396-ad40-8e25f464eae8", "ハンマーカール", _W),
    ("c6660364-90b4-464b-bf47-d8c9d2462e98", "8079335d-7d18-4764-9c17-06c91e153d62", "トライセプスプレスダウン", _W),
    ("735f24df-cfb2-4bf4-94d3-d857db3b0671", "8079335d-7d18-4764-9c17-06c91e153d62", "ライイングトライセプスエクステンション", _W),
    ("ab83499c-9ce9-4749-ae49-24275c91de93", "8079335d-7d18-4764-9c17-06c91e153d62", "ディップス", _R),
    ("6a258b3f-f7a5-4098-9b17-67d95768cb55", "c9166ad9-9bab-4f2f-9af9-69c145ede18f", "クランチ", _R),
    ("c308d40e-c944-4ee2-a5a0-1a1c946dd532", "c9166ad9-9bab-4f2f-9af9-69c145ede18f", "レッグレイズ", _R),
    ("f0930e1c-8c23-400c-9d59-5a91d52b9f7e", "c9166ad9-9bab-4f2f-9af9-69c145ede18f", "アブローラー", _R),
]))


# 初期の種目の、補助で効く部位（部位の量に 0.5 セットずつ足す。training.domain.part_sets）。アプリの db/seed.ts の
# SEED_SECONDARY_PARTS と同じ（tests/test_catalog.py で確かめる）。種目の secondary_part_ids が null・なしのときに使う
_CHEST, _BACK, _SHOULDER, _LEGS, _BICEPS, _TRICEPS = (p.id for p in SEED_BODY_PARTS[:6])
SECONDARY_DEFAULTS: dict[str, tuple[str, ...]] = {
    "d41c7096-c246-4dfa-945a-e1cb329977a6": (_TRICEPS, _SHOULDER),  # ベンチプレス
    "62470461-a495-425d-87cd-7751b38993cc": (_TRICEPS, _SHOULDER),  # インクラインダンベルプレス
    "21a1ef87-cb4b-42ea-81f2-a47fc123d68c": (_TRICEPS, _SHOULDER),  # 腕立て伏せ
    "2b2e0dc4-c98d-4656-95f6-e9a21cf03004": (_LEGS,),  # デッドリフト
    "02415e5f-7beb-42b8-9572-2f7b6942a6da": (_BICEPS,),  # ラットプルダウン
    "49c20811-a712-4f84-b156-8d4571c465b3": (_BICEPS,),  # ベントオーバーロウ
    "0899dd52-5e21-4123-b917-fb2859b67f31": (_BICEPS,),  # シーテッドロウ
    "11080b36-79ce-4306-a099-c779ae4323b3": (_BICEPS,),  # 懸垂
    "fc03a49d-a1f7-478a-b498-1ffaf4f08c5f": (_TRICEPS,),  # ショルダープレス
    "f4e5b99e-69c9-4e32-b3a8-09a504b9bc12": (_BACK,),  # ルーマニアンデッドリフト
    "ab83499c-9ce9-4749-ae49-24275c91de93": (_CHEST, _SHOULDER),  # ディップス
}


# 初期の種目の筋肉（#376。主は 1 セット、補助は 0.5 セット。training.domain.muscles）。アプリの db/seed.ts の SEED_MUSCLES と同じ
# （tests/test_catalog.py で確かめる）。筋肉を保存していない初期の種目に使う（部位と補助の部位を変えていなければ。exercise_muscles）。
# 決め方：主は種目の分類（部位）のまとまりで主に動く筋肉、補助は一般的な共働筋の分類（ExRx.net の Synergists など）を参考に選び、まとまりの数は
# 今までの既定（部位 1・SECONDARY_DEFAULTS 0.5）と同じになるようにした（カードの数を変えない）。前腕は握りで保つ種目
# （デッドリフト・ルーマニアンデッドリフト）とカール（腕橈骨筋が共働筋。ハンマーカールは腕橈骨筋が主）に付ける（補助の前腕はまとまりに足さない）
SEED_MUSCLES: dict[str, Muscles] = {
    "d41c7096-c246-4dfa-945a-e1cb329977a6": Muscles(("chest",), ("triceps", "shoulder_front")),  # ベンチプレス
    "62470461-a495-425d-87cd-7751b38993cc": Muscles(("chest",), ("triceps", "shoulder_front")),  # インクラインダンベルプレス
    "7a03db74-fc9b-454f-98bd-c36d6cca4dfa": Muscles(("chest",), ()),  # ダンベルフライ
    "aab7de2f-aaf3-43fe-80e7-34eff7375f36": Muscles(("chest",), ()),  # ケーブルフライ
    "21a1ef87-cb4b-42ea-81f2-a47fc123d68c": Muscles(("chest",), ("triceps", "shoulder_front")),  # 腕立て伏せ
    "2b2e0dc4-c98d-4656-95f6-e9a21cf03004": Muscles(("lower_back",), ("glutes", "hamstrings", "trapezius", "forearm")),  # デッドリフト
    "02415e5f-7beb-42b8-9572-2f7b6942a6da": Muscles(("lats",), ("biceps",)),  # ラットプルダウン
    "49c20811-a712-4f84-b156-8d4571c465b3": Muscles(("lats", "trapezius"), ("biceps",)),  # ベントオーバーロウ
    "0899dd52-5e21-4123-b917-fb2859b67f31": Muscles(("lats", "trapezius"), ("biceps",)),  # シーテッドロウ
    "11080b36-79ce-4306-a099-c779ae4323b3": Muscles(("lats",), ("biceps",)),  # 懸垂
    "fc03a49d-a1f7-478a-b498-1ffaf4f08c5f": Muscles(("shoulder_front",), ("shoulder_side", "triceps")),  # ショルダープレス
    "213988f5-7619-44ec-8d5d-c429aa0150a6": Muscles(("shoulder_side",), ("shoulder_front",)),  # サイドレイズ
    "8b21c2a0-617d-4117-bb9d-29ec6075e477": Muscles(("shoulder_rear",), ("shoulder_side",)),  # リアレイズ
    "a902b077-031a-4de6-814b-9ffb69b96778": Muscles(("quads",), ("glutes", "adductors")),  # スクワット
    "de80c2e1-a6bd-479f-81a4-67bf46091634": Muscles(("quads",), ("glutes", "adductors")),  # レッグプレス
    "f4e5b99e-69c9-4e32-b3a8-09a504b9bc12": Muscles(("hamstrings", "glutes"), ("lower_back", "forearm")),  # ルーマニアンデッドリフト
    "8cf56999-18b6-4181-8b87-e6ff03e24f4a": Muscles(("quads",), ()),  # レッグエクステンション
    "7b7a534d-e5aa-4a05-bc80-5abe5a01a9d9": Muscles(("hamstrings",), ("calves",)),  # レッグカール
    "03b4fdba-721e-4c90-ad62-4dd44e25b064": Muscles(("biceps",), ("forearm",)),  # バーベルカール
    "bfea78af-73b3-47a6-a6a2-3a67532f7202": Muscles(("biceps",), ("forearm",)),  # ダンベルカール
    "295306fe-33cf-4994-9e57-59e4510b3816": Muscles(("forearm",), ("biceps",)),  # ハンマーカール
    "c6660364-90b4-464b-bf47-d8c9d2462e98": Muscles(("triceps",), ()),  # トライセプスプレスダウン
    "735f24df-cfb2-4bf4-94d3-d857db3b0671": Muscles(("triceps",), ()),  # ライイングトライセプスエクステンション
    "ab83499c-9ce9-4749-ae49-24275c91de93": Muscles(("triceps",), ("chest", "shoulder_front")),  # ディップス
    "6a258b3f-f7a5-4098-9b17-67d95768cb55": Muscles(("abs",), ("obliques",)),  # クランチ
    "c308d40e-c944-4ee2-a5a0-1a1c946dd532": Muscles(("abs",), ()),  # レッグレイズ
    "f0930e1c-8c23-400c-9d59-5a91d52b9f7e": Muscles(("abs",), ("obliques",)),  # アブローラー
}
_SEED_PART = {e.id: e.body_part_id for e in SEED_EXERCISES}


def exercise_muscles(exercise_id: str, body_part_id: str, secondary_part_ids: list[str] | tuple[str, ...] | None,
                     primary_muscles: list[str] | tuple[str, ...] | None,
                     secondary_muscles: list[str] | tuple[str, ...] | None) -> Muscles | None:
    """種目の筋肉。決まらなければ None（部位の名前から決める：muscles.from_parts。名前は読む側が引く）。

    1. 保存した主の筋肉（表にある筋肉が 1 つ以上）があれば、それと保存した補助（null は なし）
    2. 初期の種目で、部位も補助の部位（secondary_part_ids）も変えていなければ、初期の筋肉（SEED_MUSCLES）
    3. ほかは None。前の版で決めた補助の部位（secondary_part_ids）は、部位の名前から補助の筋肉になる（消さずに移す）
    """
    if primary_muscles is not None:
        saved = clean(primary_muscles, secondary_muscles or ())
        if saved.primary:
            return saved
    seed = SEED_MUSCLES.get(exercise_id)
    if seed is not None and secondary_part_ids is None and _SEED_PART.get(exercise_id) == body_part_id:
        return seed
    return None


def secondary_parts_of(exercise_id: str, stored: list[str] | tuple[str, ...] | None) -> tuple[str, ...]:
    """種目の補助の部位。保存した一覧があればそれ（[] は「なし」と決めたもの）、null・なしなら初期の種目の既定（ほかは なし）。"""
    return tuple(stored) if stored is not None else SECONDARY_DEFAULTS.get(exercise_id, ())


def normalize(name: str) -> str:
    """名前を比べる形：全角と半角をそろえ（NFKC）、大文字と小文字を同じにし、空白を除く。"""
    return "".join(unicodedata.normalize("NFKC", name).casefold().split())


@dataclass(frozen=True)
class Catalog:
    """その人の部位と種目（初期のものと、同期された記録を合わせたもの。消したものは含めない）。"""

    body_parts: tuple[BodyPart, ...]
    exercises: tuple[Exercise, ...]

    def muscles(self, e: Exercise) -> Muscles:
        """種目の筋肉（保存した筋肉・初期の筋肉、なければ部位と補助の部位の名前から。exercise_muscles）。"""
        found = exercise_muscles(e.id, e.body_part_id, e.secondary_part_ids, e.primary_muscles, e.secondary_muscles)
        if found is not None:
            return found

        def name(i: str) -> str | None:
            return p.name if (p := self.body_part(i)) else None
        return from_parts(name(e.body_part_id), [name(i) for i in secondary_parts_of(e.id, e.secondary_part_ids)])

    def body_part(self, body_part_id: str) -> BodyPart | None:
        return next((p for p in self.body_parts if p.id == body_part_id), None)

    def exercise(self, exercise_id: str) -> Exercise | None:
        return next((e for e in self.exercises if e.id == exercise_id), None)

    def find_exercise(self, query: str) -> Exercise:
        """種目を ID か名前で探す。名前は、比べる形（normalize）で完全に一致するものだけを使う。

        「ベンチ」で「ベンチプレス」を選ぶような推測はしない（別の種目を選んで記録が混ざるのを防ぐ）。
        見つからないとき・2つ以上あるときは、候補を添えて断り、AI に名前を選び直させる。
        """
        found = self.exercise(query.strip())
        if found:
            return found
        key = normalize(query)
        exact = [e for e in self.exercises if normalize(e.name) == key]
        if len(exact) == 1:
            return exact[0]
        if len(exact) > 1:
            raise TrainingError(f"「{query}」という種目が{len(exact)}つあります。exercise_id で指定してください："
                                + self._describe(exact))
        similar = [e for e in self.exercises if key and (key in normalize(e.name) or normalize(e.name) in key)]
        if similar:
            raise NotFound(f"「{query}」という名前の種目はありません。近い名前：{self._describe(similar[:10])}。"
                           "利用者の意図がはっきりしていればその名前で、迷うなら利用者に確かめてから呼び直してください")
        raise NotFound(f"「{query}」という名前の種目はありません。list_exercises で名前を確かめるか、"
                       "新しい種目なら add_exercise で足してください")

    def find_body_part(self, query: str) -> BodyPart:
        found = self.body_part(query.strip())
        if found:
            return found
        key = normalize(query)
        exact = [p for p in self.body_parts if normalize(p.name) == key]
        if len(exact) == 1:
            return exact[0]
        names = "、".join(p.name for p in self.body_parts if not p.hidden)
        raise NotFound(f"「{query}」という部位はありません。部位：{names}")

    def _describe(self, exercises: list[Exercise]) -> str:
        def part(e: Exercise) -> str:
            p = self.body_part(e.body_part_id)
            return p.name if p else "?"
        return "、".join(f"{e.name}（{part(e)}、{e.id}）" for e in exercises)
