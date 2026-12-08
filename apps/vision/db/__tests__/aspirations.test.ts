import { outbox, setup } from '@/test-utils/nodeDb';
import { AspirationInput, emptyStep } from '@/lib/draft';
import { LimitError } from '../repositories/aspirations';

const input = (o: Partial<AspirationInput> = {}): AspirationInput => ({
  text: '職場で新しく知ったことを話したら、「それ詳しく」と頼られている', reaction: '', why: '', category: 'work', shortName: '', selfImage: '', photo: null, practices: [],
  steps: [{ ...emptyStep(), text: '気になった技術記事を1本読む', targetKind: 'url', targetUrl: 'https://zenn.dev/trend', targetPackage: 'com.android.chrome', targetLabel: 'Zenn のトレンド' }],
  ...o,
});

describe('場面を書く（D2）', () => {
  it('場面・自分で書いた版（adopted）・一歩・写真を書き、outbox にサーバーが受ける形で積む', async () => {
    const { repos, db } = await setup('2026-11-30T01:00:00.000Z');
    const id = await repos.aspirations.create(input({ photo: { uri: 'file:///photos/a.jpg', width: 1600, height: 1200 } }));
    const d = await repos.aspirations.get(id);
    expect(d).toMatchObject({ text: input().text, category: 'work', origin: 'user', hidden: false, photoUri: 'file:///photos/a.jpg', realized: 0 });
    expect(d!.steps).toEqual([expect.objectContaining({ text: '気になった技術記事を1本読む', targetKind: 'url', targetLabel: 'Zenn のトレンド', minutes: 5, lastDoneOn: null })]);
    expect(d!.history).toEqual([{ kind: 'written', at: '2026-11-30T01:00:00.000Z' }]);

    const rows = await outbox(db);
    expect(rows.map((r) => [r.entity_type, r.op])).toEqual([
      ['photo', 'create'], ['aspiration', 'create'], ['aspiration_version', 'create'], ['small_step', 'create'],
    ]);
    expect(rows[0].fields).toEqual({ width: 1600, height: 1200, storage: 'device', object_key: null, credit: null, source_url: null });
    expect(rows[2].fields).toMatchObject({ kind: 'written', status: 'adopted', decided_at: '2026-11-30T01:00:00.000Z' });
    expect(rows[3].fields).toMatchObject({ target_kind: 'url', target_url: 'https://zenn.dev/trend', target_package: 'com.android.chrome', minutes: 5, sort_order: 0 });
  });

  it('開く先のない一歩は URL もパッケージも NULL（サーバーの決まり）', async () => {
    const { repos, db } = await setup();
    await repos.aspirations.create(input({ steps: [{ ...emptyStep(), text: '説明したいことを1枚の図にしてみる', targetLabel: '残った名前' }] }));
    const step = (await outbox(db)).find((r) => r.entity_type === 'small_step')!;
    expect(step.fields).toMatchObject({ target_kind: 'none', target_url: null, target_package: null, target_label: '' });
  });

  it('場面は 100 件まで', async () => {
    const { repos } = await setup();
    for (let i = 0; i < 100; i++) await repos.aspirations.create(input({ steps: [] }));
    await expect(repos.aspirations.create(input())).rejects.toBeInstanceOf(LimitError);
  });
});

describe('書き直す（D2b）・出さない・消す・やった', () => {
  it('言葉が変わったら「書き直した」の版を足して場面に写す。一歩は変わったものだけ書く', async () => {
    const { repos, db, deps } = await setup('2026-11-02T01:00:00.000Z');
    const id = await repos.aspirations.create(input({ steps: [
      { ...emptyStep(), text: '一歩A' }, { ...emptyStep(), text: '一歩B' },
    ] }));
    const before = await repos.aspirations.get(id);
    deps.set('2026-11-18T01:00:00.000Z');
    const n = (await outbox(db)).length;
    await repos.aspirations.update(id, input({
      why: '面白いと思ったことを素直に話せたら十分', shortName: '頼られる', category: 'work', photo: undefined,
      steps: [{ ...before!.steps[1] }, { ...emptyStep(), text: '一歩C' }],
    }));
    const d = await repos.aspirations.get(id);
    expect(d).toMatchObject({ why: '面白いと思ったことを素直に話せたら十分', shortName: '頼られる' });
    expect(d!.steps.map((s) => s.text)).toEqual(['一歩B', '一歩C']);
    expect(d!.history.map((h) => h.kind)).toEqual(['written', 'rewritten']);
    const added = (await outbox(db)).slice(n);
    expect(added.map((r) => [r.entity_type, r.op])).toEqual([
      ['aspiration_version', 'create'], ['aspiration', 'update'],
      ['small_step', 'delete'], ['small_step', 'update'], ['small_step', 'create'],
    ]);
    // 言葉の5つは組で送る。分野は変わっていないので送らない
    expect(added[1].fields).toEqual({ text: input().text, reaction: '', why: '面白いと思ったことを素直に話せたら十分', short_name: '頼られる', self_image: '' });
    expect(added[3].fields).toEqual({ sort_order: 0 });
  });

  it('言葉が同じなら版を足さない。写真を外すと写真の情報を消す', async () => {
    const { repos, db } = await setup();
    const id = await repos.aspirations.create(input({ photo: { uri: 'file:///a.jpg', width: 4, height: 3 } }));
    const n = (await outbox(db)).length;
    const cur = await repos.aspirations.get(id);
    await repos.aspirations.update(id, input({ photo: null, steps: cur!.steps }));
    expect((await outbox(db)).slice(n).map((r) => [r.entity_type, r.op, r.fields])).toEqual([
      ['photo', 'delete', null], ['aspiration', 'update', { photo_id: null }],
    ]);
    expect((await repos.aspirations.get(id))!.photoUri).toBeNull();
  });

  it('出さないと一覧の「出さない中」に入り、出すと戻る', async () => {
    const { repos } = await setup();
    const id = await repos.aspirations.create(input());
    await repos.aspirations.setHidden(id, true);
    expect((await repos.aspirations.list())[0].hidden).toBe(true);
    await repos.aspirations.setHidden(id, false);
    expect((await repos.aspirations.list())[0].hidden).toBe(false);
  });

  it('消すと、版・一歩・写真の情報も一緒に消す（論理削除）', async () => {
    const { repos, db } = await setup();
    const id = await repos.aspirations.create(input({ photo: { uri: 'file:///a.jpg', width: 4, height: 3 } }));
    const n = (await outbox(db)).length;
    await repos.aspirations.remove(id);
    expect(await repos.aspirations.list()).toEqual([]);
    expect(await repos.aspirations.get(id)).toBeNull();
    expect((await outbox(db)).slice(n).map((r) => [r.entity_type, r.op])).toEqual([
      ['aspiration_version', 'delete'], ['small_step', 'delete'], ['aspiration', 'delete'], ['photo', 'delete'],
    ]);
  });

  it('「やった」は最後の日だけを書く（同じ日にもう一度押しても積まない）', async () => {
    const { repos, db } = await setup();
    const id = await repos.aspirations.create(input());
    const step = (await repos.aspirations.get(id))!.steps[0];
    const n = (await outbox(db)).length;
    await repos.aspirations.markStepDone(step.id, '2026-11-29');
    await repos.aspirations.markStepDone(step.id, '2026-11-29');
    await repos.aspirations.markStepDone(step.id, '2026-11-30');
    expect((await repos.aspirations.get(id))!.steps[0].lastDoneOn).toBe('2026-11-30');
    expect((await outbox(db)).slice(n).map((r) => r.fields)).toEqual([{ last_done_on: '2026-11-29' }, { last_done_on: '2026-11-30' }]);
  });
});
