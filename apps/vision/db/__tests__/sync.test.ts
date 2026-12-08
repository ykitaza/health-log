import { createApiClient } from '@/lib/api';
import { createSyncEngine } from '@/lib/sync/engine';
import { createFakeSyncServer, ServerChange } from '@/test-utils/fakeSyncServer';
import { fakeAccessToken } from '@/test-utils/fakeToken';
import { outbox, setup } from '@/test-utils/nodeDb';
import type { Db } from '../types';
import { syncStore, toPushChange } from '../repositories/sync';
import { ENTITIES, sendableOf } from '../syncSpec';

const A = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-11-30T01:00:00.000Z';

describe('種類の対応（docs/vision-design.md の「データ」）', () => {
  it('9つの種類を、親が先の順で持つ', () => {
    expect(ENTITIES.map((s) => s.type)).toEqual(['photo', 'aspiration', 'aspiration_version', 'photo_proposal', 'practice', 'small_step', 'realized_moment', 'nudge_app', 'nudge_setting']);
  });

  it('項目と create に要る項目が設計メモと同じ', () => {
    const cols = Object.fromEntries(ENTITIES.map((s) => [s.type, Object.keys(s.columns).sort()]));
    expect(cols).toEqual({
      photo: ['credit', 'height', 'object_key', 'source_url', 'storage', 'width'],
      aspiration: ['category', 'hidden', 'origin', 'photo_id', 'reaction', 'self_image', 'short_name', 'text', 'why'],
      aspiration_version: ['aspiration_id', 'decided_at', 'kind', 'note', 'practices', 'reaction', 'self_image', 'short_name', 'status', 'text', 'why'],
      photo_proposal: ['aspiration_id', 'credit', 'decided_at', 'image_url', 'note', 'source_page_url', 'status'],
      practice: ['aspiration_id', 'sort_order', 'text'],
      small_step: ['aspiration_id', 'last_done_on', 'minutes', 'practice_id', 'sort_order', 'target_kind', 'target_label', 'target_package', 'target_url', 'text'],
      realized_moment: ['aspiration_id', 'happened_on', 'note', 'photo_id'],
      nudge_app: ['label', 'mode', 'package_name', 'sort_order'],
      nudge_setting: ['quiet_end', 'quiet_start'],
    });
    expect(Object.fromEntries(ENTITIES.map((s) => [s.type, s.required]))).toEqual({
      photo: ['width', 'height', 'storage'],
      aspiration: ['text', 'origin'],
      aspiration_version: ['aspiration_id', 'kind', 'text', 'status'],
      photo_proposal: ['aspiration_id', 'image_url', 'credit', 'status'],
      practice: ['aspiration_id', 'text'],
      small_step: ['aspiration_id', 'text', 'target_kind'],
      realized_moment: ['aspiration_id', 'happened_on'],
      nudge_app: ['package_name', 'label', 'mode'],
      nudge_setting: [],
    });
  });

  it('アプリは全部の項目を送る（届いた写真は status・decided_at だけ）。出さない時間は消さない（delete を送らない）', () => {
    for (const s of ENTITIES.filter((x) => x.type !== 'photo_proposal')) expect(sendableOf(s)).toEqual(Object.keys(s.columns));
    const proposal = ENTITIES.find((s) => s.type === 'photo_proposal')!;
    expect(sendableOf(proposal)).toEqual(['status', 'decided_at']);
    expect(proposal.ops).toEqual(['update', 'delete']);
    expect(ENTITIES.find((s) => s.type === 'nudge_setting')!.ops).toEqual(['create', 'update', 'restore']);
  });
});

const insertAspiration = (db: Db, o: { id?: string; text?: string; hidden?: number } = {}) => db.runAsync(
  `INSERT INTO aspirations (id, text, category, hidden, origin, created_at, updated_at) VALUES (?, ?, 'work', ?, 'user', ?, ?)`,
  [o.id ?? A, o.text ?? '職場で「それ詳しく」と頼られている', o.hidden ?? 0, NOW, NOW],
);

describe('outbox に積むもの', () => {
  it('場面を足すと create、言葉を直すと言葉の5つを組で update に積む。真偽値は true/false で送る', async () => {
    const { db } = await setup();
    await insertAspiration(db);
    await db.runAsync(`UPDATE aspirations SET why = 'なぜ', updated_at = ? WHERE id = ?`, ['2026-11-30T02:00:00.000Z', A]);
    await db.runAsync(`UPDATE aspirations SET hidden = 1, updated_at = ? WHERE id = ?`, ['2026-11-30T03:00:00.000Z', A]);
    const rows = await outbox(db);
    expect(rows.map((r) => [r.entity_type, r.op])).toEqual([['aspiration', 'create'], ['aspiration', 'update'], ['aspiration', 'update']]);
    expect(rows[1].fields).toEqual({ text: '職場で「それ詳しく」と頼られている', reaction: null, why: 'なぜ', short_name: null, self_image: null });
    const raw = await db.getAllAsync<Parameters<typeof toPushChange>[0]>('SELECT * FROM sync_outbox ORDER BY seq', []);
    expect(toPushChange(raw[2]).fields).toEqual({ hidden: true });
  });

  it('同期で受け取った当てはめは積まない', async () => {
    const { db } = await setup();
    await syncStore(db).applyStates([{
      entity_type: 'aspiration', entity_id: A, parent_id: null, fields: { text: '届いた場面', origin: 'claude', hidden: false },
      deleted: false, created_at: NOW, updated_at: NOW, deleted_at: null, seq: 1,
    }]);
    expect(await outbox(db)).toEqual([]);
  });
});

const engineFor = async () => {
  const ctx = await setup();
  const server = createFakeSyncServer({ clock: () => NOW });
  const api = createApiClient({ baseUrl: 'https://vision.example', getAccessToken: async () => fakeAccessToken('user-a'), fetch: server.fetch });
  return { ...ctx, server, engine: createSyncEngine({ store: syncStore(ctx.db), api }) };
};

/** Claude が add_aspiration で書くもの（場面・届いた版・一歩）。子を先に並べて、親が後から届いても当てはめられるかも見る */
const mcpAspiration = (id: string, text: string): Omit<ServerChange, 'received_at' | 'seq'>[] => [
  {
    change_id: `s-${id}`, entity_type: 'small_step', entity_id: `${id.slice(0, -1)}2`, parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
    fields: { aspiration_id: id, text: '気になった技術記事を1本読む', target_kind: 'url', target_url: 'https://zenn.dev/', target_package: null, target_label: 'Zenn', minutes: 5, sort_order: 0, last_done_on: null },
  },
  {
    change_id: `a-${id}`, entity_type: 'aspiration', entity_id: id, parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
    fields: { text, reaction: '', why: '', category: 'friends', short_name: '', photo_id: null, hidden: false, origin: 'claude' },
  },
  {
    change_id: `v-${id}`, entity_type: 'aspiration_version', entity_id: `${id.slice(0, -1)}1`, parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
    fields: { aspiration_id: id, kind: 'claude_drafted', text, reaction: '', why: '', short_name: '', note: '', status: 'proposed', decided_at: null },
  },
];

describe('同期（偽のサーバー）', () => {
  it('Claude と考えた場面が届くと、一覧に「Claude から届いた」で出る。一歩も受け取る', async () => {
    const { repos, server, engine, db } = await engineFor();
    server.append(mcpAspiration(A, '友だちと、最近読んだ本の話で時間を忘れて盛り上がっている'));
    expect(await engine.run()).toMatchObject({ ok: true, sent: 0 });
    const list = await repos.aspirations.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: A, text: '友だちと、最近読んだ本の話で時間を忘れて盛り上がっている', origin: 'claude', proposed: true, category: 'friends', realized: 0 });
    expect(await db.getFirstAsync('SELECT text, target_label FROM small_steps', [])).toEqual({ text: '気になった技術記事を1本読む', target_label: 'Zenn' });
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM sync_held', [])).toEqual({ n: 0 });

    // 2回目：ほかから届いた場面の数
    const B = '22222222-2222-4222-8222-222222222220';
    server.append(mcpAspiration(B, '後輩に図で説明できている'));
    expect(await engine.run()).toMatchObject({ ok: true, received: 1 });
    expect((await repos.aspirations.list()).map((a) => a.id).sort()).toEqual([A, B].sort());
  });

  it('端末で足した場面を送り、出さない場面と消した場面は一覧の数に入れない', async () => {
    const { repos, server, engine, db } = await engineFor();
    await insertAspiration(db);
    await insertAspiration(db, { id: '33333333-3333-4333-8333-333333333333', text: '出さない場面', hidden: 1 });
    expect(await engine.run()).toMatchObject({ ok: true, sent: 2, rejected: 0 });
    expect(server.state('aspiration', A)?.fields).toMatchObject({ text: '職場で「それ詳しく」と頼られている', hidden: false, origin: 'user' });
    server.append([{ change_id: 'd', entity_type: 'aspiration', entity_id: A, parent_id: null, op: 'delete', changed_at: NOW, origin: 'mcp', device_id: null, fields: null }]);
    await engine.run();
    const list = await repos.aspirations.list();
    expect(list.map((a) => [a.text, a.hidden])).toEqual([['出さない場面', true]]);
  });

  it('叶った瞬間があれば数え、選んだ版の時刻で並べる', async () => {
    const { repos, db } = await setup();
    const B = '44444444-4444-4444-8444-444444444444';
    await insertAspiration(db);
    await insertAspiration(db, { id: B, text: 'あとから見直した場面' });
    await db.runAsync(`INSERT INTO realized_moments (id, aspiration_id, happened_on, created_at, updated_at) VALUES ('m1', ?, '2026-11-26', ?, ?)`, [A, NOW, NOW]);
    await db.runAsync(`INSERT INTO aspiration_versions (id, aspiration_id, kind, text, status, decided_at, created_at, updated_at)
      VALUES ('v1', ?, 'claude_reviewed', 'あとから見直した場面', 'adopted', '2026-11-30T05:00:00.000Z', ?, ?)`, [B, NOW, NOW]);
    const list = await repos.aspirations.list();
    expect(list.map((a) => [a.id, a.realized])).toEqual([[B, 0], [A, 1]]);
  });

  it('前と違うアカウントなら送らずに止め、選んだら受け取り直す', async () => {
    const { server, db, repos } = await engineFor();
    const store = syncStore(db);
    await store.rememberAccount('user-old');
    await insertAspiration(db);
    const api = createApiClient({ baseUrl: 'https://vision.example', getAccessToken: async () => fakeAccessToken('user-a'), fetch: server.fetch });
    const engine = createSyncEngine({ store, api });
    expect(await engine.run()).toEqual({ ok: false, error: 'accountChanged', retry: false });
    await store.switchAccount('user-a', 'replace');
    expect(await repos.aspirations.list()).toEqual([]);
    expect(await engine.run()).toMatchObject({ ok: true, sent: 0 });
  });
});
