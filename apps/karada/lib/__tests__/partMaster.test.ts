import { SEED_BODY_PARTS } from '@/db/seed';
import { BALANCE_PARTS, balanceAxisOf } from '../partBalance';
import { MUSCLE_PARTS, muscleFigureFor, pairFigureFor } from '../muscleFigure';
import { PART_MASTER } from '../partMaster';
import { partEnglish, recoveryAnchor, recoveryDaysFor, recoveryMeshesFor, recoveryMusclesFor } from '../recoveryMap';

// 表を1か所（partMaster.ts）にまとめる前の、部位ごとの値（各ファイルの表の写し）。まとめたあとも同じ答えになることを確かめる
const BEFORE: Record<string, { axis: string; days: number; en: string; meshes: string[]; figure: unknown; pair: unknown }> = {
  胸: { axis: '胸', days: 2, en: 'CHEST', meshes: ['pec'], figure: { view: 'front', muscles: ['pecs'] }, pair: { view: 'front', muscles: ['pecs'] } },
  背中: {
    axis: '背中', days: 3, en: 'BACK', meshes: ['trap', 'lat', 'erector_up', 'erector_low'],
    figure: { view: 'back', muscles: ['trapezius', 'lats', 'erectorsUpper', 'erectorsLower'] },
    pair: { view: 'back', muscles: ['trapezius', 'lats', 'erectorsUpper', 'erectorsLower'] },
  },
  肩: {
    axis: '肩', days: 2, en: 'SHOULDERS', meshes: ['delt_front', 'delt_mid', 'delt_rear'],
    figure: { view: 'front', muscles: ['deltoid'] }, pair: { view: 'front', muscles: ['deltoid'] },
  },
  脚: {
    axis: '脚', days: 3, en: 'LEGS', meshes: ['quad', 'ham', 'glute', 'calf', 'shin'],
    figure: { view: 'front', muscles: ['quads', 'shins'] }, pair: { view: 'front', muscles: ['quads', 'shins'] },
  },
  上腕二頭筋: {
    axis: '腕', days: 2, en: 'BICEPS', meshes: ['biceps', 'forearm'],
    figure: { view: 'front', muscles: ['biceps', 'forearm'] }, pair: { view: 'front', muscles: ['biceps', 'forearm'] },
  },
  上腕三頭筋: {
    axis: '腕', days: 2, en: 'TRICEPS', meshes: ['triceps', 'forearm'],
    figure: { view: 'front', muscles: ['biceps', 'forearm'] }, pair: { view: 'back', muscles: ['triceps', 'forearm'] },
  },
  腕: {
    axis: '腕', days: 2, en: 'ARMS', meshes: ['biceps', 'triceps', 'forearm'],
    figure: { view: 'front', muscles: ['biceps', 'forearm'] }, pair: { view: 'front', muscles: ['biceps', 'forearm'] },
  },
  腹筋: {
    axis: '腹', days: 1, en: 'ABS', meshes: ['abs', 'oblique'],
    figure: { view: 'front', muscles: ['abs', 'obliques'] }, pair: { view: 'front', muscles: ['abs', 'obliques'] },
  },
  腹: {
    axis: '腹', days: 1, en: 'ABS', meshes: ['abs', 'oblique'],
    figure: { view: 'front', muscles: ['abs', 'obliques'] }, pair: { view: 'front', muscles: ['abs', 'obliques'] },
  },
};

describe('部位の名前の対応表（partMaster）', () => {
  test('キーは今までの 9 つのまま', () => {
    expect(Object.keys(PART_MASTER).sort()).toEqual(Object.keys(BEFORE).sort());
  });

  test.each(Object.keys(BEFORE))('%s：軸・回復の日数・英字・3D の部品・2D の図が今までどおり', (name) => {
    const b = BEFORE[name];
    expect(balanceAxisOf(name)).toBe(b.axis);
    expect(recoveryDaysFor(name)).toBe(b.days);
    expect(partEnglish(name)).toBe(b.en);
    expect(recoveryMeshesFor(name)).toEqual(b.meshes.flatMap((h) => (h === 'abs' ? [h] : [`${h}_r`, `${h}_l`])));
    expect(muscleFigureFor(name)).toEqual(b.figure);
    expect(pairFigureFor(name)).toEqual(b.pair);
    expect(recoveryAnchor(name)).not.toBeNull();
  });

  test('前後の空白は無視し、知らない部位は今までの既定値', () => {
    expect(balanceAxisOf(' 胸 ')).toBe('胸');
    expect(balanceAxisOf('ふくらはぎ')).toBeNull();
    expect(recoveryDaysFor('ふくらはぎ')).toBe(2);
    expect(partEnglish('ふくらはぎ')).toBe('PART');
    expect(recoveryMeshesFor('ふくらはぎ')).toEqual([]);
    expect(recoveryMusclesFor('ふくらはぎ')).toEqual([]);
    expect(recoveryAnchor('ふくらはぎ')).toBeNull();
    expect(muscleFigureFor('ふくらはぎ')).toEqual({ view: 'front', muscles: [] });
    expect(pairFigureFor('ふくらはぎ')).toEqual({ view: 'front', muscles: [] });
  });

  test('キーのずれがない：軸は 6 軸のどれか、初期の部位と筋肉の逆引きの部位名はすべて表にある', () => {
    for (const info of Object.values(PART_MASTER)) expect(BALANCE_PARTS).toContain(info.axis);
    for (const p of SEED_BODY_PARTS) expect(PART_MASTER[p.name]).toBeDefined();
    for (const names of Object.values(MUSCLE_PARTS)) for (const n of names) expect(PART_MASTER[n]).toBeDefined();
  });
});
