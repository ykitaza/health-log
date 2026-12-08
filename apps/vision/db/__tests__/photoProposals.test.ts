/**
 * 届いた写真（MCP の suggest_photo）と、共有で受け取った画像を場面に付ける（docs/vision-design.md の「届いた写真」「共有で受け取る」）
 */
import { memoryDb, outbox, setup, testDeps } from '@/test-utils/nodeDb';
import { createRepositories } from '..';
import { backfillOutbox, LATEST_VERSION, migrate, MIGRATIONS } from '../migrations';
import { syncStore } from '../repositories/sync';
import type { Db } from '../types';

const A = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222221';
const P2 = '22222222-2222-4222-8222-222222222222';
const AT = '2026-11-30T01:00:00.000Z';
const URL1 = 'https://images.unsplash.com/photo-1?w=1600';

const state = (type: string, id: string, fields: Record<string, unknown>, seq: number, at = AT) => ({
  entity_type: type, entity_id: id, parent_id: null, fields, deleted: false, created_at: at, updated_at: at, deleted_at: null, seq,
});

async function withProposals(db: Db) {
  await syncStore(db).applyStates([
    state('photo', '33333333-3333-4333-8333-333333333333', { width: 800, height: 600, storage: 'device', object_key: null }, 1),
    state('aspiration', A, { text: '川沿いを歩いている', origin: 'claude', photo_id: '33333333-3333-4333-8333-333333333333', hidden: false }, 2),
    state('photo_proposal', P1, { aspiration_id: A, image_url: URL1, credit: 'Photo by A on Unsplash', source_page_url: 'https://unsplash.com/photos/x', note: '朝の光', status: 'proposed' }, 3),
    state('photo_proposal', P2, { aspiration_id: A, image_url: 'https://images.pexels.com/2.jpeg', credit: 'Pexels', status: 'proposed' }, 4, '2026-11-30T02:00:00.000Z'),
  ]);
}

describe('マイグレーション', () => {
  it('はじめて入れた端末で、最後の版まで当たる（届いた写真の表と、写真のクレジットの列がある）', async () => {
    const db = memoryDb();
    expect(await migrate(db)).toBe(LATEST_VERSION);
    expect(LATEST_VERSION).toBe(3);
    const cols = (t: string) => db.raw.prepare(`PRAGMA table_info(${t})`).all().map((r) => (r as { name: string }).name);
    expect(cols('photos')).toEqual(expect.arrayContaining(['credit', 'source_url', 'local_uri']));
    expect(cols('photo_proposals')).toEqual(expect.arrayContaining(['image_url', 'credit', 'status', 'local_uri', 'local_width', 'local_height']));
    // 届いた写真はアプリが作らないので、作ったときのトリガーはない
    const triggers = db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'photo_proposals'").all().map((r) => (r as { name: string }).name);
    expect(triggers).toEqual(['sync_photo_proposals_update']);
  });

  it('版1の端末を版2にすると、同期を最初から読み直す（版1が飛ばした届いた写真を受け取る）', async () => {
    const db = memoryDb();
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[0].up(db, AT);
      await db.execAsync('PRAGMA user_version = 1');
    });
    await db.runAsync("INSERT INTO sync_meta (key, value) VALUES ('cursor', '42')", []);
    await migrate(db);
    expect(await db.getFirstAsync("SELECT value FROM sync_meta WHERE key = 'cursor'", [])).toBeNull();
    await withProposals(db);
    expect((await createRepositories(db, testDeps()).photoProposals.pendingFor(A))!.id).toBe(P2);
  });

  it('版1の端末を版2にすると、今の写真はそのままで、写真のトリガーがクレジットも積む', async () => {
    const db = memoryDb();
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[0].up(db, AT);
      await db.execAsync('PRAGMA user_version = 1');
    });
    await db.runAsync(`INSERT INTO photos (id, width, height, storage, local_uri, created_at, updated_at) VALUES ('p', 10, 10, 'device', 'file:///a.jpg', ?, ?)`, [AT, AT]);
    expect(await migrate(db)).toBe(LATEST_VERSION);
    expect(await db.getFirstAsync('SELECT local_uri, credit FROM photos WHERE id = ?', ['p'])).toEqual({ local_uri: 'file:///a.jpg', credit: null });
    await db.runAsync(`UPDATE photos SET credit = 'x', updated_at = ? WHERE id = 'p'`, ['2026-11-30T03:00:00.000Z']);
    const box = await outbox(db);
    expect(box.at(-1)).toMatchObject({ entity_type: 'photo', op: 'update', fields: { credit: 'x' } });
  });
});

describe('届いた写真', () => {
  it('届いても場面の写真は変わらない。読んだ画像の場所は送らない', async () => {
    const { db, repos } = await setup();
    await withProposals(db);
    const before = await db.getFirstAsync<{ photo_id: string | null }>('SELECT photo_id FROM aspirations WHERE id = ?', [A]);
    // 新しい1つ（P2）が出る
    const p = (await repos.photoProposals.pendingFor(A))!;
    expect(p.id).toBe(P2);
    expect((await repos.photoProposals.needingDownload()).map((x) => x.id)).toEqual([P2]);
    await repos.photoProposals.setLocal(P2, { uri: 'file:///p2.jpg', width: 1600, height: 1067 });
    expect((await repos.photoProposals.pendingFor(A))!.localUri).toBe('file:///p2.jpg');
    expect(await repos.photoProposals.needingDownload()).toEqual([]);
    expect(await outbox(db)).toEqual([]);
    expect(await db.getFirstAsync('SELECT photo_id FROM aspirations WHERE id = ?', [A])).toEqual(before);
    expect((await repos.aspirations.list())[0].proposed).toBe(true);
  });

  it('「この写真にする」で場面の写真にし、クレジットを写す。送るのは status・decided_at だけ。古い届いた写真も見送る', async () => {
    const { db, repos } = await setup();
    await withProposals(db);
    await repos.photoProposals.setLocal(P1, { uri: 'file:///p1.jpg', width: 1600, height: 1200 });
    await repos.photoProposals.setLocal(P2, { uri: 'file:///p2.jpg', width: 1600, height: 1067 });
    await expect(repos.photoProposals.decide(P2, 'adopted')).resolves.toEqual(['file:///p1.jpg']);
    const a = (await repos.aspirations.get(A))!;
    expect(a.photoUri).toBe('file:///p2.jpg');
    expect(a.photoCredit).toBe('Pexels');
    expect(a.proposed).toBe(false);
    expect(await repos.photoProposals.pendingFor(A)).toBeNull();
    const box = await outbox(db);
    const proposals = box.filter((c) => c.entity_type === 'photo_proposal');
    expect(proposals.map((c) => [c.entity_id, c.op, Object.keys(c.fields!).sort()])).toEqual([
      [P2, 'update', ['decided_at', 'status']], [P1, 'update', ['decided_at', 'status']]]);
    expect(proposals.map((c) => c.fields!.status)).toEqual(['adopted', 'kept']);
    const photo = box.find((c) => c.entity_type === 'photo' && c.op === 'create')!;
    expect(photo.fields).toMatchObject({ width: 1600, height: 1067, storage: 'device', credit: 'Pexels', source_url: null });
    expect(box.find((c) => c.entity_type === 'aspiration')!.fields).toEqual({ photo_id: photo.entity_id });
    // 前の写真の情報は消す
    expect(box.find((c) => c.entity_type === 'photo' && c.op === 'delete')!.entity_id).toBe('33333333-3333-4333-8333-333333333333');
  });

  it('読み込む前は選べない。「今のままにする」は場面の写真を変えず、読んだ画像を返す（呼ぶ側が消す）', async () => {
    const { db, repos } = await setup();
    await withProposals(db);
    await expect(repos.photoProposals.decide(P2, 'adopted')).rejects.toThrow();
    await repos.photoProposals.setLocal(P2, { uri: 'file:///p2.jpg', width: 1600, height: 1067 });
    await expect(repos.photoProposals.decide(P2, 'kept')).resolves.toEqual(['file:///p2.jpg']);
    expect((await repos.aspirations.get(A))!.photoCredit).toBe('');
    expect((await outbox(db)).filter((c) => c.entity_type !== 'photo_proposal')).toEqual([]);
    // もう選んだものは何もしない
    await expect(repos.photoProposals.decide(P2, 'adopted')).resolves.toEqual([]);
  });

  it('場面を消すと届いた写真も消す（delete を送る）。アカウントを移すときに届いた写真は積まない', async () => {
    const { db, repos } = await setup();
    await withProposals(db);
    await repos.aspirations.remove(A);
    const box = await outbox(db);
    expect(box.filter((c) => c.entity_type === 'photo_proposal').map((c) => c.op)).toEqual(['delete', 'delete']);
    await db.runAsync('DELETE FROM sync_outbox', []);
    await db.runAsync('UPDATE aspirations SET deleted_at = NULL', []);
    await db.runAsync('UPDATE photo_proposals SET deleted_at = NULL', []);
    await db.runAsync('DELETE FROM sync_outbox', []);
    await backfillOutbox(db);
    expect((await outbox(db)).some((c) => c.entity_type === 'photo_proposal')).toBe(false);
  });
});

describe('共有で受け取った画像を場面に付ける', () => {
  it('選んだ場面の写真にし、元に戻すと前の写真に戻る', async () => {
    const db = memoryDb();
    const deps = testDeps();
    await migrate(db, deps.now);
    const repos = createRepositories(db, deps);
    const id = await repos.aspirations.create({ text: '本を読み終えている', reaction: '', why: '', category: null, shortName: '', selfImage: '', practices: [], steps: [], photo: { uri: 'file:///old.jpg', width: 800, height: 600 } });
    const change = await repos.aspirations.setPhoto(id, { uri: 'file:///shared.jpg', width: 1600, height: 1200 });
    expect((await repos.aspirations.get(id))!.photoUri).toBe('file:///shared.jpg');
    expect(await repos.aspirations.undoPhoto(change)).toBe(true);
    expect((await repos.aspirations.get(id))!.photoUri).toBe('file:///old.jpg');
    const ops = (await outbox(db)).filter((c) => c.entity_type === 'photo').map((c) => [c.entity_id, c.op]);
    expect(ops).toEqual([
      [change.previousPhotoId, 'create'], [change.previousPhotoId, 'delete'], [change.photoId, 'create'],
      [change.previousPhotoId, 'restore'], [change.photoId, 'delete'],
    ]);
    // 2回目は何もしない
    expect(await repos.aspirations.undoPhoto(change)).toBe(false);
  });

  it('写真のない場面にも付けられ、元に戻すと写真なしに戻る', async () => {
    const { repos } = await setup();
    const id = await repos.aspirations.create({ text: '朝会で話している', reaction: '', why: '', category: 'work', shortName: '', selfImage: '', practices: [], steps: [], photo: null });
    const change = await repos.aspirations.setPhoto(id, { uri: 'file:///s.jpg', width: 10, height: 10 });
    expect(change.previousPhotoId).toBeNull();
    await repos.aspirations.undoPhoto(change);
    expect((await repos.aspirations.get(id))!.photoUri).toBeNull();
  });
});
