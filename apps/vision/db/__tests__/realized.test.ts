import { createApiClient } from '@/lib/api';
import { createSyncEngine } from '@/lib/sync/engine';
import { createFakeSyncServer } from '@/test-utils/fakeSyncServer';
import { fakeAccessToken } from '@/test-utils/fakeToken';
import { outbox, setup, testDeps } from '@/test-utils/nodeDb';
import { realizedRepository } from '../repositories/realized';
import { syncStore } from '../repositories/sync';
import type { Db } from '../types';

const A = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-11-30T01:00:00.000Z';

const insertAspiration = (db: Db, o: { id?: string; shortName?: string; photo?: boolean } = {}) => db.runAsync(
  `INSERT INTO aspirations (id, text, category, short_name, hidden, origin, created_at, updated_at) VALUES (?, '職場で新しく知ったことを話したら、「それ詳しく」と頼られている', 'work', ?, 0, 'user', ?, ?)`,
  [o.id ?? A, o.shortName ?? '', NOW, NOW],
);

describe('叶った瞬間のリポジトリ', () => {
  it('足すと realized_moment の create を積み、新しい日が上に並ぶ。一覧の落款の数にも入る', async () => {
    const { db, repos } = await setup();
    const deps = testDeps(NOW);
    const repo = realizedRepository(db, deps);
    await insertAspiration(db, { shortName: '頼られる' });
    await repo.add({ aspirationId: A, happenedOn: '2026-11-12', note: '昼休みに円安のしくみを話したら、「あとで図で教えて」と言われた' });
    deps.advance(1000);
    await repo.add({ aspirationId: A, happenedOn: '2026-11-30', note: null });
    deps.advance(1000);
    await repo.add({ aspirationId: A, happenedOn: '2026-11-26', note: '朝会で質問された' });

    expect((await repo.list(A)).map((m) => [m.happenedOn, m.note])).toEqual([
      ['2026-11-30', ''], ['2026-11-26', '朝会で質問された'], ['2026-11-12', '昼休みに円安のしくみを話したら、「あとで図で教えて」と言われた'],
    ]);
    const box = (await outbox(db)).filter((c) => c.entity_type === 'realized_moment');
    expect(box).toHaveLength(3);
    expect(box[1]).toMatchObject({ op: 'create', fields: { aspiration_id: A, happened_on: '2026-11-30', note: null, photo_id: null } });
    expect((await repos.aspirations.list())[0]).toMatchObject({ id: A, realized: 3 });
  });

  it('写真は任意。足すと photo（storage: device）と叶った瞬間の photo_id を積み、端末の写真の場所を読む', async () => {
    const { db } = await setup();
    const repo = realizedRepository(db, testDeps(NOW));
    await insertAspiration(db);
    await repo.add({ aspirationId: A, happenedOn: '2026-11-30', note: '朝会で質問された', photo: { uri: 'file:///m.jpg', width: 1600, height: 1200 } });
    const [m] = await repo.list(A);
    expect(m).toMatchObject({ note: '朝会で質問された', photoUri: 'file:///m.jpg' });
    const box = await outbox(db);
    const photo = box.find((c) => c.entity_type === 'photo')!;
    expect(photo.fields).toEqual({ width: 1600, height: 1200, storage: 'device', object_key: null, credit: null, source_url: null });
    expect(box.find((c) => c.entity_type === 'realized_moment')!.fields).toMatchObject({ photo_id: photo.entity_id });
  });

  it('同じ日は後に足したものが上。消した行は出さない', async () => {
    const { db } = await setup();
    const deps = testDeps(NOW);
    const repo = realizedRepository(db, deps);
    await insertAspiration(db);
    const first = await repo.add({ aspirationId: A, happenedOn: '2026-11-30', note: '先' });
    deps.advance(1000);
    await repo.add({ aspirationId: A, happenedOn: '2026-11-30', note: '後' });
    expect((await repo.list(A)).map((m) => m.note)).toEqual(['後', '先']);
    await db.runAsync('UPDATE realized_moments SET deleted_at = ?, updated_at = ? WHERE id = ?', [NOW, NOW, first]);
    expect((await repo.list(A)).map((m) => m.note)).toEqual(['後']);
  });

  it('シートと押した瞬間に出す場面：短い名前（空なら文の冒頭）・分野・写真。消えた場面は null', async () => {
    const { db } = await setup();
    const repo = realizedRepository(db, testDeps(NOW));
    await insertAspiration(db);
    expect(await repo.target(A)).toEqual({ id: A, name: '職場で新しく知ったことを話したら、「それ…', category: 'work', photoUri: null });
    await db.runAsync(`INSERT INTO photos (id, width, height, storage, local_uri, created_at, updated_at) VALUES ('p1', 1600, 1200, 'device', 'file:///p1.jpg', ?, ?)`, [NOW, NOW]);
    await db.runAsync(`UPDATE aspirations SET photo_id = 'p1', short_name = '頼られる' WHERE id = ?`, [A]);
    expect(await repo.target(A)).toMatchObject({ name: '頼られる', photoUri: 'file:///p1.jpg' });
    await db.runAsync('UPDATE aspirations SET deleted_at = ? WHERE id = ?', [NOW, A]);
    expect(await repo.target(A)).toBeNull();
  });
});

describe('Claude が add_realized_moment で残したもの（同期で届く）', () => {
  it('一言なし（note がない）でも届き、詳細の叶った瞬間と一覧の落款に出る', async () => {
    const { db, repos } = await setup();
    const server = createFakeSyncServer({ clock: () => NOW });
    const api = createApiClient({ baseUrl: 'https://vision.example', getAccessToken: async () => fakeAccessToken('user-a'), fetch: server.fetch });
    const engine = createSyncEngine({ store: syncStore(db), api });
    await insertAspiration(db);
    expect(await engine.run()).toMatchObject({ ok: true, sent: 1 });

    // サーバーの add_realized_moment が書く形（note は空なら入れない）
    server.append([
      {
        change_id: 'm1', entity_type: 'realized_moment', entity_id: '55555555-5555-4555-8555-555555555551', parent_id: null, op: 'create',
        changed_at: NOW, origin: 'mcp', device_id: null, fields: { aspiration_id: A, happened_on: '2026-11-30', note: '設計レビューで出した案に、「それ詳しく」と言われた' },
      },
      {
        change_id: 'm2', entity_type: 'realized_moment', entity_id: '55555555-5555-4555-8555-555555555552', parent_id: null, op: 'create',
        changed_at: NOW, origin: 'mcp', device_id: null, fields: { aspiration_id: A, happened_on: '2026-11-26' },
      },
    ]);
    expect(await engine.run()).toMatchObject({ ok: true });
    expect((await repos.realized.list(A)).map((m) => [m.happenedOn, m.note])).toEqual([
      ['2026-11-30', '設計レビューで出した案に、「それ詳しく」と言われた'], ['2026-11-26', ''],
    ]);
    expect((await repos.aspirations.list())[0]).toMatchObject({ realized: 2 });
    // 受け取った分は送り返さない
    expect((await outbox(db)).filter((c) => c.entity_type === 'realized_moment')).toEqual([]);
  });
});


describe('叶った瞬間を直す・消す', () => {
  it('直す：日付・一言・写真を変え、変えた項目だけを update で積む。入れ替えた前の写真は消して、そのファイルの場所を返す', async () => {
    const { db } = await setup();
    const deps = testDeps(NOW);
    const repo = realizedRepository(db, deps);
    await insertAspiration(db);
    const id = await repo.add({ aspirationId: A, happenedOn: '2026-11-29', note: '朝会で質問された', photo: { uri: 'file:///old.jpg', width: 10, height: 10 } });
    const [before] = await repo.list(A);
    deps.advance(1000);
    const n = (await outbox(db)).length;
    expect(await repo.update(id, { happenedOn: '2026-11-28', note: '朝会で「それ詳しく」と言われた', photo: { uri: 'file:///new.jpg', width: 20, height: 20 } }))
      .toEqual(['file:///old.jpg']);
    const [m] = await repo.list(A);
    expect(m).toMatchObject({ happenedOn: '2026-11-28', note: '朝会で「それ詳しく」と言われた', photoUri: 'file:///new.jpg' });
    const added = (await outbox(db)).slice(n);
    expect(added.map((c) => [c.entity_type, c.op])).toEqual([['photo', 'delete'], ['photo', 'create'], ['realized_moment', 'update']]);
    expect(added[0].entity_id).toBe(before.photoId);
    expect(added[2].fields).toEqual({ happened_on: '2026-11-28', note: '朝会で「それ詳しく」と言われた', photo_id: added[1].entity_id });

    // 写真を変えないときは undefined、外すときは null
    expect(await repo.update(id, { happenedOn: '2026-11-28', note: null })).toEqual([]);
    expect((await repo.list(A))[0]).toMatchObject({ note: '', photoUri: 'file:///new.jpg' });
    expect(await repo.update(id, { happenedOn: '2026-11-28', note: null, photo: null })).toEqual(['file:///new.jpg']);
    expect((await repo.list(A))[0].photoUri).toBeNull();
  });

  it('消す：叶った瞬間と写真の情報を delete で積み、落款の数から外れる。ファイルの場所を返す', async () => {
    const { db, repos } = await setup();
    const repo = realizedRepository(db, testDeps(NOW));
    await insertAspiration(db);
    const id = await repo.add({ aspirationId: A, happenedOn: '2026-11-29', note: 'x', photo: { uri: 'file:///m.jpg', width: 10, height: 10 } });
    const n = (await outbox(db)).length;
    expect(await repo.remove(id)).toEqual(['file:///m.jpg']);
    expect(await repo.list(A)).toEqual([]);
    expect((await outbox(db)).slice(n).map((c) => [c.entity_type, c.op])).toEqual([['realized_moment', 'delete'], ['photo', 'delete']]);
    expect((await repos.aspirations.list())[0].realized).toBe(0);
    expect(await repo.remove(id)).toEqual([]); // 2回目は何もしない
  });

  it('同期で、直した・消したことをサーバーが受け付ける（偽のサーバー）', async () => {
    const { db } = await setup();
    const repo = realizedRepository(db, testDeps(NOW));
    const server = createFakeSyncServer({ clock: () => NOW });
    const api = createApiClient({ baseUrl: 'https://vision.example', getAccessToken: async () => fakeAccessToken('user-a'), fetch: server.fetch });
    const engine = createSyncEngine({ store: syncStore(db), api });
    await insertAspiration(db);
    const id = await repo.add({ aspirationId: A, happenedOn: '2026-11-29', note: 'x' });
    await engine.run();
    await repo.update(id, { happenedOn: '2026-11-27', note: 'y' });
    expect(await engine.run()).toMatchObject({ ok: true, rejected: 0 });
    expect(server.state('realized_moment', id)?.fields).toMatchObject({ happened_on: '2026-11-27', note: 'y' });
    await repo.remove(id);
    expect(await engine.run()).toMatchObject({ ok: true, rejected: 0 });
    expect(server.state('realized_moment', id)?.deleted).toBe(true);
  });
});

describe('場面を消す', () => {
  it('場面の写真・叶った瞬間の写真・読んだ届いた写真のファイルの場所を返し、写真の情報も消す', async () => {
    const { db, repos } = await setup();
    const id = await repos.aspirations.create({ text: '本の話', reaction: '', why: '', category: null, shortName: '', selfImage: '', practices: [{ text: '月に2冊読む', step: null }], steps: [],
      photo: { uri: 'file:///scene.jpg', width: 10, height: 10 } });
    await repos.realized.add({ aspirationId: id, happenedOn: '2026-11-29', note: null, photo: { uri: 'file:///moment.jpg', width: 10, height: 10 } });
    await db.runAsync(`INSERT INTO photo_proposals (id, aspiration_id, image_url, credit, status, local_uri, created_at, updated_at)
      VALUES ('pp', ?, 'https://images.unsplash.com/a.jpg', 'x', 'proposed', 'file:///proposal.jpg', ?, ?)`, [id, NOW, NOW]);
    const files = await repos.aspirations.remove(id);
    expect(files.sort()).toEqual(['file:///moment.jpg', 'file:///proposal.jpg', 'file:///scene.jpg']);
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM photos WHERE deleted_at IS NULL', [])).toEqual({ n: 0 });
    const deleted = (await outbox(db)).filter((c) => c.op === 'delete').map((c) => c.entity_type).sort();
    expect(deleted).toEqual(['aspiration', 'aspiration_version', 'photo', 'photo', 'photo_proposal', 'practice', 'realized_moment']);
  });
});
