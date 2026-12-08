// 部位の名前の対応表（1か所）。部位の名前（種目と部位の管理の名前。db/seed.ts の初期の部位）をキーに、
// レーダーの軸（lib/partBalance.ts）・回復の日数と英字名・3D の部品・アンカー（lib/recoveryMap.ts）・2D の筋肉の図（lib/muscleFigure.ts）を引く。
// 部位を足す・名前を付け替えるときは、ここに1行足せば、どの表にも出る（以前は各ファイルの表を別々に直していて、キーがずれるおそれがあった）。
// 「腕」「腹」は名前を付け替えたとき用。知らない部位の扱い（数えない・2日・'PART'・光らせない・どこも塗らない）は、引く側が決める
import type { Muscle, MuscleFigureSpec } from './muscleFigure';

/** レーダーの軸（lib/partBalance.ts の BALANCE_PARTS の要素） */
export type PartAxis = '胸' | '肩' | '背中' | '腕' | '脚' | '腹';

export type PartInfo = {
  /** レーダーの軸。上腕二頭筋・上腕三頭筋は腕、腹筋は腹 */
  axis: PartAxis;
  /** 回復の日数 R（lib/recoveryMap.ts） */
  recoveryDays: number;
  /** 英字の名前 */
  en: string;
  /** 3D の GLB の部品の名前の頭 */
  meshes: string[];
  /** 札を引く側（本人の右 r・左 l・左右なし null）と、体の前と後ろのどちらか */
  anchor: { side: 'r' | 'l' | null; facing: 'front' | 'back' };
  /** 2D の図の向きと塗る筋肉（ホームの小さな図など、図が1つの所） */
  figure: MuscleFigureSpec;
  /** 前と後ろの2つの図を並べる所（記録の画面）で figure から変える部位 */
  pairFigure?: MuscleFigureSpec;
};

const m = (...muscles: Muscle[]) => muscles;

export const PART_MASTER: Record<string, PartInfo> = {
  胸: {
    axis: '胸', recoveryDays: 2, en: 'CHEST', meshes: ['pec'],
    anchor: { side: 'r', facing: 'front' }, figure: { view: 'front', muscles: m('pecs') },
  },
  背中: {
    axis: '背中', recoveryDays: 3, en: 'BACK', meshes: ['trap', 'lat', 'erector_up', 'erector_low'],
    anchor: { side: 'l', facing: 'back' }, figure: { view: 'back', muscles: m('trapezius', 'lats', 'erectorsUpper', 'erectorsLower') },
  },
  肩: {
    axis: '肩', recoveryDays: 2, en: 'SHOULDERS', meshes: ['delt_front', 'delt_mid', 'delt_rear'],
    anchor: { side: 'l', facing: 'front' }, figure: { view: 'front', muscles: m('deltoid') },
  },
  脚: {
    axis: '脚', recoveryDays: 3, en: 'LEGS', meshes: ['quad', 'ham', 'glute', 'calf', 'shin'],
    anchor: { side: 'l', facing: 'front' }, figure: { view: 'front', muscles: m('quads', 'shins') },
  },
  上腕二頭筋: {
    axis: '腕', recoveryDays: 2, en: 'BICEPS', meshes: ['biceps', 'forearm'],
    anchor: { side: 'r', facing: 'front' }, figure: { view: 'front', muscles: m('biceps', 'forearm') },
  },
  上腕三頭筋: {
    axis: '腕', recoveryDays: 2, en: 'TRICEPS', meshes: ['triceps', 'forearm'],
    anchor: { side: 'l', facing: 'back' }, figure: { view: 'front', muscles: m('biceps', 'forearm') },
    pairFigure: { view: 'back', muscles: m('triceps', 'forearm') },
  },
  腕: {
    axis: '腕', recoveryDays: 2, en: 'ARMS', meshes: ['biceps', 'triceps', 'forearm'],
    anchor: { side: 'r', facing: 'front' }, figure: { view: 'front', muscles: m('biceps', 'forearm') },
  },
  腹筋: {
    axis: '腹', recoveryDays: 1, en: 'ABS', meshes: ['abs', 'oblique'],
    anchor: { side: null, facing: 'front' }, figure: { view: 'front', muscles: m('abs', 'obliques') },
  },
  腹: {
    axis: '腹', recoveryDays: 1, en: 'ABS', meshes: ['abs', 'oblique'],
    anchor: { side: null, facing: 'front' }, figure: { view: 'front', muscles: m('abs', 'obliques') },
  },
};

/** 部位の名前（前後の空白は無視）から引く。知らない部位は undefined */
export const partInfo = (name: string): PartInfo | undefined => PART_MASTER[name.trim()];
