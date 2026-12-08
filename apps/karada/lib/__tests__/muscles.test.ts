import * as fs from 'fs';
import * as path from 'path';
import { exerciseMuscles } from '@/db/repositories/catalog';
import { SEED_BODY_PARTS, SEED_EXERCISES, SEED_MUSCLES, SEED_SECONDARY_PARTS } from '@/db/seed';
import { cleanMuscles, groupSets, MUSCLES, musclesFromParts, PART_MUSCLES, parseMuscleList } from '../muscles';
import { BALANCE_PARTS } from '../partBalance';

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'testdata', 'training', 'muscles.json'), 'utf8'));
const id = (name: string) => SEED_BODY_PARTS.find((p) => p.name === name)!.id;
const ex = (name: string) => SEED_EXERCISES.find((e) => e.name === name)!.id;
const asObject = (m: Map<string, number>) => Object.fromEntries(m);

describe('細かい筋肉の表（#376）', () => {
  test('サーバーと同じ表（testdata/training/muscles.json）', () => {
    expect(MUSCLES.map((m) => ({ code: m.code, name: m.name, group: m.group, group_from_secondary: m.groupFromSecondary }))).toEqual(DATA.muscles);
    expect(PART_MUSCLES).toEqual(DATA.part_muscles);
    expect(new Set(MUSCLES.map((m) => m.group))).toEqual(new Set(BALANCE_PARTS));
    expect(MUSCLES.filter((m) => !m.groupFromSecondary).map((m) => m.code)).toEqual(['forearm']);
  });

  test('表にない筋肉と重なりは除く。部位の名前から決める', () => {
    expect(cleanMuscles(['chest', 'x', 'chest'], ['triceps', 'chest', 'y'])).toEqual({ primary: ['chest'], secondary: ['triceps'] });
    expect(musclesFromParts(' 背中 ', ['上腕二頭筋', null, '首', '背中'])).toEqual({ primary: ['lats', 'trapezius', 'lower_back'], secondary: ['biceps'] });
    expect(musclesFromParts(null, [])).toEqual({ primary: [], secondary: [] });
    expect(parseMuscleList('["chest",1]')).toEqual(['chest']);
    expect(parseMuscleList('{')).toBeNull();
    expect(parseMuscleList(null)).toBeNull();
  });

  test('まとまりの数：主 1・補助 0.5、同じまとまりは 1 回、主のまとまりが 2 つなら両方、補助の前腕は足さない', () => {
    expect(asObject(groupSets({ primary: ['chest'], secondary: ['triceps', 'biceps', 'shoulder_front'] }))).toEqual({ 胸: 1, 腕: 0.5, 肩: 0.5 });
    expect(asObject(groupSets({ primary: ['lower_back'], secondary: ['forearm', 'glutes'] }))).toEqual({ 背中: 1, 脚: 0.5 });
    expect(asObject(groupSets({ primary: ['forearm'], secondary: ['biceps'] }))).toEqual({ 腕: 1 });
    expect(asObject(groupSets({ primary: ['chest', 'triceps'], secondary: [] }))).toEqual({ 胸: 1, 腕: 1 });
  });
});

describe('初期の種目の筋肉（#376）', () => {
  test('全種目に主が 1 つ以上、表にある筋肉で重ならない。まとまりの数は今までの既定（部位 1・補助の部位 0.5）と同じ', () => {
    const names = new Map(SEED_BODY_PARTS.map((p) => [p.id, p.name]));
    expect(new Set(Object.keys(SEED_MUSCLES))).toEqual(new Set(SEED_EXERCISES.map((e) => e.id)));
    for (const e of SEED_EXERCISES) {
      const m = SEED_MUSCLES[e.id];
      expect(m.primary.length).toBeGreaterThan(0);
      expect(cleanMuscles(m.primary, m.secondary)).toEqual(m);
      const before = musclesFromParts(names.get(e.bodyPartId)!, (SEED_SECONDARY_PARTS[e.id] ?? []).map((x) => names.get(x)!));
      expect([e.name, asObject(groupSets(m))]).toEqual([e.name, asObject(groupSets(before))]);
    }
  });

  test('種目の筋肉の決め方：保存した主の筋肉 → 初期の筋肉（部位も補助の部位も変えていなければ）→ null（部位から）', () => {
    const bench = ex('ベンチプレス');
    const deadlift = ex('デッドリフト');
    expect(exerciseMuscles(bench, id('胸'), null, '["chest","triceps"]', null)).toEqual({ primary: ['chest', 'triceps'], secondary: [] });
    expect(exerciseMuscles('x', id('胸'), '["p"]', '["forearm"]', '["biceps","zzz"]')).toEqual({ primary: ['forearm'], secondary: ['biceps'] });
    expect(exerciseMuscles(bench, id('胸'), null, '["zzz"]', '["triceps"]')).toEqual(SEED_MUSCLES[bench]);
    expect(exerciseMuscles(deadlift, id('背中'), null, null, null)).toEqual(SEED_MUSCLES[deadlift]);
    expect(exerciseMuscles(deadlift, id('脚'), null, null, null)).toBeNull();
    expect(exerciseMuscles(deadlift, id('背中'), JSON.stringify([id('脚')]), null, null)).toBeNull();
    expect(exerciseMuscles('custom', id('胸'), null, null, null)).toBeNull();
  });
});
