// 初期の部位と種目。ID は固定にして、のちに端末とサーバーで同期するときに同じものとして扱えるようにする。
import type { Muscles } from '@/lib/muscles';
import type { RecordType } from '@/lib/sets';

export const SEED_BODY_PARTS: { id: string; name: string }[] = [
  { id: '3fbee59a-e853-47b5-a143-3c145c2248d7', name: '胸' },
  { id: 'bf32f045-2308-4099-9a21-c5d683db9b81', name: '背中' },
  { id: 'ec37dcca-4ba3-4121-ac04-60d61a8ef112', name: '肩' },
  { id: '4297851d-7332-40e6-9ad8-8e7c9aee7d2f', name: '脚' },
  { id: 'e5e464f3-ce62-4396-ad40-8e25f464eae8', name: '上腕二頭筋' },
  { id: '8079335d-7d18-4764-9c17-06c91e153d62', name: '上腕三頭筋' },
  { id: 'c9166ad9-9bab-4f2f-9af9-69c145ede18f', name: '腹筋' },
];

const [CHEST, BACK, SHOULDER, LEGS, BICEPS, TRICEPS, ABS] = SEED_BODY_PARTS.map((p) => p.id);
const W: RecordType = 'weight_reps';
const R: RecordType = 'reps_only';

export const SEED_EXERCISES: { id: string; bodyPartId: string; name: string; recordType: RecordType }[] = [
  { id: 'd41c7096-c246-4dfa-945a-e1cb329977a6', bodyPartId: CHEST, name: 'ベンチプレス', recordType: W },
  { id: '62470461-a495-425d-87cd-7751b38993cc', bodyPartId: CHEST, name: 'インクラインダンベルプレス', recordType: W },
  { id: '7a03db74-fc9b-454f-98bd-c36d6cca4dfa', bodyPartId: CHEST, name: 'ダンベルフライ', recordType: W },
  { id: 'aab7de2f-aaf3-43fe-80e7-34eff7375f36', bodyPartId: CHEST, name: 'ケーブルフライ', recordType: W },
  { id: '21a1ef87-cb4b-42ea-81f2-a47fc123d68c', bodyPartId: CHEST, name: '腕立て伏せ', recordType: R },
  { id: '2b2e0dc4-c98d-4656-95f6-e9a21cf03004', bodyPartId: BACK, name: 'デッドリフト', recordType: W },
  { id: '02415e5f-7beb-42b8-9572-2f7b6942a6da', bodyPartId: BACK, name: 'ラットプルダウン', recordType: W },
  { id: '49c20811-a712-4f84-b156-8d4571c465b3', bodyPartId: BACK, name: 'ベントオーバーロウ', recordType: W },
  { id: '0899dd52-5e21-4123-b917-fb2859b67f31', bodyPartId: BACK, name: 'シーテッドロウ', recordType: W },
  { id: '11080b36-79ce-4306-a099-c779ae4323b3', bodyPartId: BACK, name: '懸垂', recordType: R },
  { id: 'fc03a49d-a1f7-478a-b498-1ffaf4f08c5f', bodyPartId: SHOULDER, name: 'ショルダープレス', recordType: W },
  { id: '213988f5-7619-44ec-8d5d-c429aa0150a6', bodyPartId: SHOULDER, name: 'サイドレイズ', recordType: W },
  { id: '8b21c2a0-617d-4117-bb9d-29ec6075e477', bodyPartId: SHOULDER, name: 'リアレイズ', recordType: W },
  { id: 'a902b077-031a-4de6-814b-9ffb69b96778', bodyPartId: LEGS, name: 'スクワット', recordType: W },
  { id: 'de80c2e1-a6bd-479f-81a4-67bf46091634', bodyPartId: LEGS, name: 'レッグプレス', recordType: W },
  { id: 'f4e5b99e-69c9-4e32-b3a8-09a504b9bc12', bodyPartId: LEGS, name: 'ルーマニアンデッドリフト', recordType: W },
  { id: '8cf56999-18b6-4181-8b87-e6ff03e24f4a', bodyPartId: LEGS, name: 'レッグエクステンション', recordType: W },
  { id: '7b7a534d-e5aa-4a05-bc80-5abe5a01a9d9', bodyPartId: LEGS, name: 'レッグカール', recordType: W },
  { id: '03b4fdba-721e-4c90-ad62-4dd44e25b064', bodyPartId: BICEPS, name: 'バーベルカール', recordType: W },
  { id: 'bfea78af-73b3-47a6-a6a2-3a67532f7202', bodyPartId: BICEPS, name: 'ダンベルカール', recordType: W },
  { id: '295306fe-33cf-4994-9e57-59e4510b3816', bodyPartId: BICEPS, name: 'ハンマーカール', recordType: W },
  { id: 'c6660364-90b4-464b-bf47-d8c9d2462e98', bodyPartId: TRICEPS, name: 'トライセプスプレスダウン', recordType: W },
  { id: '735f24df-cfb2-4bf4-94d3-d857db3b0671', bodyPartId: TRICEPS, name: 'ライイングトライセプスエクステンション', recordType: W },
  { id: 'ab83499c-9ce9-4749-ae49-24275c91de93', bodyPartId: TRICEPS, name: 'ディップス', recordType: R },
  { id: '6a258b3f-f7a5-4098-9b17-67d95768cb55', bodyPartId: ABS, name: 'クランチ', recordType: R },
  { id: 'c308d40e-c944-4ee2-a5a0-1a1c946dd532', bodyPartId: ABS, name: 'レッグレイズ', recordType: R },
  { id: 'f0930e1c-8c23-400c-9d59-5a91d52b9f7e', bodyPartId: ABS, name: 'アブローラー', recordType: R },
];

/**
 * 初期の種目の、補助で効く部位（部位の量に 0.5 セットずつ足す。lib/partVolume.ts）。種目の secondary_part_ids が NULL のときに使う。
 * サーバーの services/training/training/domain/catalog.py の SECONDARY_DEFAULTS と同じ（services/training/tests/test_catalog.py で確かめる）
 */
export const SEED_SECONDARY_PARTS: Record<string, string[]> = {
  'd41c7096-c246-4dfa-945a-e1cb329977a6': [TRICEPS, SHOULDER], // ベンチプレス
  '62470461-a495-425d-87cd-7751b38993cc': [TRICEPS, SHOULDER], // インクラインダンベルプレス
  '21a1ef87-cb4b-42ea-81f2-a47fc123d68c': [TRICEPS, SHOULDER], // 腕立て伏せ
  '2b2e0dc4-c98d-4656-95f6-e9a21cf03004': [LEGS], // デッドリフト
  '02415e5f-7beb-42b8-9572-2f7b6942a6da': [BICEPS], // ラットプルダウン
  '49c20811-a712-4f84-b156-8d4571c465b3': [BICEPS], // ベントオーバーロウ
  '0899dd52-5e21-4123-b917-fb2859b67f31': [BICEPS], // シーテッドロウ
  '11080b36-79ce-4306-a099-c779ae4323b3': [BICEPS], // 懸垂
  'fc03a49d-a1f7-478a-b498-1ffaf4f08c5f': [TRICEPS], // ショルダープレス
  'f4e5b99e-69c9-4e32-b3a8-09a504b9bc12': [BACK], // ルーマニアンデッドリフト
  'ab83499c-9ce9-4749-ae49-24275c91de93': [CHEST, SHOULDER], // ディップス
};

/**
 * 初期の種目の筋肉（#376。主は 1 セット、補助は 0.5 セット。lib/muscles.ts）。筋肉を保存していない初期の種目に使う
 * （部位と補助の部位を変えていなければ。db/repositories/catalog.ts の exerciseMuscles）。
 * サーバーの services/training/training/domain/catalog.py の SEED_MUSCLES と同じ（services/training/tests/test_catalog.py で確かめる）。
 * 決め方：主は種目の分類（部位）のまとまりで主に動く筋肉、補助は一般的な共働筋の分類（ExRx.net の Synergists など）を参考に選び、まとまりの数は
 * 今までの既定（部位 1・SEED_SECONDARY_PARTS 0.5）と同じになるようにした（カードの数を変えない）。前腕は、握りで重さを保つ種目
 * （デッドリフト・ルーマニアンデッドリフト）とカール（腕橈骨筋が共働筋。ハンマーカールは腕橈骨筋が主）に付ける（補助の前腕はまとまりに足さない）
 */
export const SEED_MUSCLES: Record<string, Muscles> = {
  'd41c7096-c246-4dfa-945a-e1cb329977a6': { primary: ['chest'], secondary: ['triceps', 'shoulder_front'] }, // ベンチプレス
  '62470461-a495-425d-87cd-7751b38993cc': { primary: ['chest'], secondary: ['triceps', 'shoulder_front'] }, // インクラインダンベルプレス
  '7a03db74-fc9b-454f-98bd-c36d6cca4dfa': { primary: ['chest'], secondary: [] }, // ダンベルフライ
  'aab7de2f-aaf3-43fe-80e7-34eff7375f36': { primary: ['chest'], secondary: [] }, // ケーブルフライ
  '21a1ef87-cb4b-42ea-81f2-a47fc123d68c': { primary: ['chest'], secondary: ['triceps', 'shoulder_front'] }, // 腕立て伏せ
  '2b2e0dc4-c98d-4656-95f6-e9a21cf03004': { primary: ['lower_back'], secondary: ['glutes', 'hamstrings', 'trapezius', 'forearm'] }, // デッドリフト
  '02415e5f-7beb-42b8-9572-2f7b6942a6da': { primary: ['lats'], secondary: ['biceps'] }, // ラットプルダウン
  '49c20811-a712-4f84-b156-8d4571c465b3': { primary: ['lats', 'trapezius'], secondary: ['biceps'] }, // ベントオーバーロウ
  '0899dd52-5e21-4123-b917-fb2859b67f31': { primary: ['lats', 'trapezius'], secondary: ['biceps'] }, // シーテッドロウ
  '11080b36-79ce-4306-a099-c779ae4323b3': { primary: ['lats'], secondary: ['biceps'] }, // 懸垂
  'fc03a49d-a1f7-478a-b498-1ffaf4f08c5f': { primary: ['shoulder_front'], secondary: ['shoulder_side', 'triceps'] }, // ショルダープレス
  '213988f5-7619-44ec-8d5d-c429aa0150a6': { primary: ['shoulder_side'], secondary: ['shoulder_front'] }, // サイドレイズ
  '8b21c2a0-617d-4117-bb9d-29ec6075e477': { primary: ['shoulder_rear'], secondary: ['shoulder_side'] }, // リアレイズ
  'a902b077-031a-4de6-814b-9ffb69b96778': { primary: ['quads'], secondary: ['glutes', 'adductors'] }, // スクワット
  'de80c2e1-a6bd-479f-81a4-67bf46091634': { primary: ['quads'], secondary: ['glutes', 'adductors'] }, // レッグプレス
  'f4e5b99e-69c9-4e32-b3a8-09a504b9bc12': { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearm'] }, // ルーマニアンデッドリフト
  '8cf56999-18b6-4181-8b87-e6ff03e24f4a': { primary: ['quads'], secondary: [] }, // レッグエクステンション
  '7b7a534d-e5aa-4a05-bc80-5abe5a01a9d9': { primary: ['hamstrings'], secondary: ['calves'] }, // レッグカール
  '03b4fdba-721e-4c90-ad62-4dd44e25b064': { primary: ['biceps'], secondary: ['forearm'] }, // バーベルカール
  'bfea78af-73b3-47a6-a6a2-3a67532f7202': { primary: ['biceps'], secondary: ['forearm'] }, // ダンベルカール
  '295306fe-33cf-4994-9e57-59e4510b3816': { primary: ['forearm'], secondary: ['biceps'] }, // ハンマーカール
  'c6660364-90b4-464b-bf47-d8c9d2462e98': { primary: ['triceps'], secondary: [] }, // トライセプスプレスダウン
  '735f24df-cfb2-4bf4-94d3-d857db3b0671': { primary: ['triceps'], secondary: [] }, // ライイングトライセプスエクステンション
  'ab83499c-9ce9-4749-ae49-24275c91de93': { primary: ['triceps'], secondary: ['chest', 'shoulder_front'] }, // ディップス
  '6a258b3f-f7a5-4098-9b17-67d95768cb55': { primary: ['abs'], secondary: ['obliques'] }, // クランチ
  'c308d40e-c944-4ee2-a5a0-1a1c946dd532': { primary: ['abs'], secondary: [] }, // レッグレイズ
  'f0930e1c-8c23-400c-9d59-5a91d52b9f7e': { primary: ['abs'], secondary: ['obliques'] }, // アブローラー
};
