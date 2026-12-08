// 細かい筋肉（#376）：種目に付ける主・補助の筋肉と、まとまり（部位の量・推移の 6 軸。lib/partBalance.ts の BALANCE_PARTS）。
// サーバーの services/training/training/domain/muscles.py と同じ表（testdata/training/muscles.json を両方のテストで確かめる）。
// 種目の筋肉は、主（1 つ以上。1 セットを数える）と補助（0.5 セットずつ）。まとまりの数え方は groupSets。
// 前腕は補助のときにまとまり（腕）に足さない（groupFromSecondary）：デッドリフトの握りなどで上腕の量が増えて見えないように。
// 筋肉を決めていない種目は、部位の名前から決める（PART_MUSCLES。今までの部位の量と同じ数になる）
import type { BalancePart } from './partBalance';

export type MuscleCode =
  | 'chest' | 'lats' | 'trapezius' | 'lower_back' | 'shoulder_front' | 'shoulder_side' | 'shoulder_rear'
  | 'biceps' | 'triceps' | 'forearm' | 'abs' | 'obliques' | 'glutes' | 'quads' | 'hamstrings' | 'adductors' | 'abductors' | 'calves';

export type MuscleInfo = {
  code: MuscleCode;
  /** 画面の名前 */
  name: string;
  /** まとまり（部位の量の軸） */
  group: BalancePart;
  /** 補助のときにまとまりに足すか（前腕は足さない） */
  groupFromSecondary: boolean;
};

const m = (code: MuscleCode, name: string, group: BalancePart, groupFromSecondary = true): MuscleInfo => ({ code, name, group, groupFromSecondary });

export const MUSCLES: readonly MuscleInfo[] = [
  m('chest', '大胸筋', '胸'),
  m('lats', '広背筋', '背中'),
  m('trapezius', '僧帽筋', '背中'),
  m('lower_back', '腰（脊柱起立筋）', '背中'),
  m('shoulder_front', '肩の前', '肩'),
  m('shoulder_side', '肩の横', '肩'),
  m('shoulder_rear', '肩の後ろ', '肩'),
  m('biceps', '上腕二頭筋', '腕'),
  m('triceps', '上腕三頭筋', '腕'),
  m('forearm', '前腕', '腕', false),
  m('abs', '腹直筋', '腹'),
  m('obliques', '腹斜筋', '腹'),
  m('glutes', 'お尻', '脚'),
  m('quads', 'もも前', '脚'),
  m('hamstrings', 'もも裏', '脚'),
  m('adductors', '内もも', '脚'),
  m('abductors', '外もも', '脚'),
  m('calves', 'ふくらはぎ', '脚'),
];

const BY_CODE = new Map<string, MuscleInfo>(MUSCLES.map((x) => [x.code, x]));

/** code の筋肉。知らない code（あとの版で足した筋肉など）は undefined */
export const muscleInfo = (code: string): MuscleInfo | undefined => BY_CODE.get(code);

/** 筋肉を決めていない種目の、部位の名前 → 筋肉（今の部位の量・体の図と同じ範囲。「腕」「腹」は名前を付け替えたとき用） */
export const PART_MUSCLES: Record<string, readonly MuscleCode[]> = {
  胸: ['chest'],
  背中: ['lats', 'trapezius', 'lower_back'],
  肩: ['shoulder_front', 'shoulder_side', 'shoulder_rear'],
  脚: ['quads', 'hamstrings', 'glutes', 'calves'],
  上腕二頭筋: ['biceps'],
  上腕三頭筋: ['triceps'],
  腕: ['biceps', 'triceps'],
  腹筋: ['abs', 'obliques'],
  腹: ['abs', 'obliques'],
};

/** 種目の筋肉。primary は 1 つ以上、secondary は primary と重ならない（どちらも表にある筋肉だけ） */
export type Muscles = { primary: MuscleCode[]; secondary: MuscleCode[] };

/** 表にない筋肉と重なりを除く（主が先。補助に主と同じ筋肉があれば主にする）。並びは入れた順 */
export function cleanMuscles(primary: readonly string[], secondary: readonly string[]): Muscles {
  const p = [...new Set(primary.filter((c) => BY_CODE.has(c)))] as MuscleCode[];
  const s = [...new Set(secondary.filter((c) => BY_CODE.has(c) && !p.includes(c as MuscleCode)))] as MuscleCode[];
  return { primary: p, secondary: s };
}

/** 部位の名前（引けなければ null）と補助の部位の名前から決めた筋肉。表にない名前は筋肉なし */
export function musclesFromParts(part: string | null, secondaryParts: readonly (string | null)[]): Muscles {
  const of = (n: string | null) => (n == null ? [] : PART_MUSCLES[n.trim()] ?? []);
  return cleanMuscles(of(part), secondaryParts.flatMap(of));
}

/**
 * 1 セットの、まとまりごとの数：主の筋肉のまとまりに 1、補助の筋肉のまとまりに 0.5（1 セットで同じまとまりは 1 回だけ。
 * 主の筋肉のまとまりが 2 つあれば両方に 1）。補助の前腕（groupFromSecondary が false）は足さない。サーバーの muscles.group_sets と同じ
 */
export function groupSets(x: Muscles): Map<BalancePart, number> {
  const out = new Map<BalancePart, number>();
  for (const c of x.primary) out.set(BY_CODE.get(c)!.group, 1);
  for (const c of x.secondary) {
    const info = BY_CODE.get(c)!;
    if (info.groupFromSecondary && !out.has(info.group)) out.set(info.group, 0.5);
  }
  return out;
}

/** JSON の文字列の筋肉の一覧。壊れた値・配列でなければ null（決めていない） */
export function parseMuscleList(raw: string | null): string[] | null {
  if (raw == null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}
