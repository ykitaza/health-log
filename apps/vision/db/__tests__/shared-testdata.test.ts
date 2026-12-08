/**
 * サーバー（services/vision の tests/test_shared_testdata.py）と同じテストのデータ（testdata/vision）で、
 * アプリの種類と項目（db/syncSpec.ts）がサーバーの登録（sync_entities.py）とそろっているかを確かめる
 */
import * as fs from 'fs';
import * as path from 'path';
import { SPEC_BY_TYPE, SyncType } from '../syncSpec';

const load = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'testdata', 'vision', name), 'utf8'));

type Case = { name: string; entity_type: string; op: string; fields?: Record<string, unknown>; expected: 'accepted' | 'rejected'; code?: string };
const cases = load('changes.json').cases as Case[];

describe('アプリから届く変更（changes.json）', () => {
  it.each(cases.map((c) => [c.name, c]))('%s：種類と項目をアプリも持つ', (_name, c) => {
    const spec = SPEC_BY_TYPE.get(c.entity_type as SyncType);
    expect(spec).toBeDefined();
    // 知らない項目を断るケース（unknown のような名前）は除く。受け付けるケースの項目は、どれもアプリの列にある
    if (c.expected === 'accepted') for (const k of Object.keys(c.fields ?? {})) expect(Object.keys(spec!.columns)).toContain(k);
  });

  it.each(cases.filter((c) => c.code === 'missing_fields' && c.op === 'create').map((c) => [c.name, c]))('%s：アプリの required でも足りない', (_name, c) => {
    const spec = SPEC_BY_TYPE.get(c.entity_type as SyncType)!;
    expect(spec.required.some((k) => !(k in (c.fields ?? {})))).toBe(true);
  });

  it.each(cases.filter((c) => c.expected === 'accepted' && c.op === 'create').map((c) => [c.name, c]))('%s：アプリの required がそろっている', (_name, c) => {
    const spec = SPEC_BY_TYPE.get(c.entity_type as SyncType)!;
    for (const k of spec.required) expect(Object.keys(c.fields ?? {})).toContain(k);
  });
});
