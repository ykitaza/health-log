import { outbox, setup } from '@/test-utils/nodeDb';
import { versionsRepository } from '../repositories/versions';
import type { Db } from '../types';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const T0 = '2026-11-02T01:00:00.000Z';

const aspiration = (db: Db, id: string, o: { origin?: string; text?: string; why?: string } = {}) => db.runAsync(
  `INSERT INTO aspirations (id, text, why, short_name, origin, created_at, updated_at) VALUES (?, ?, ?, '頼られる', ?, ?, ?)`,
  [id, o.text ?? 'いまの言葉', o.why ?? 'いまのなぜ', o.origin ?? 'user', T0, T0],
);
const version = (db: Db, id: string, aspirationId: string, o: { kind: string; status: string; text?: string; why?: string; at?: string; decidedAt?: string | null }) => db.runAsync(
  `INSERT INTO aspiration_versions (id, aspiration_id, kind, text, reaction, why, short_name, note, status, decided_at, created_at, updated_at)
   VALUES (?, ?, ?, ?, '', ?, '頼られる', '', ?, ?, ?, ?)`,
  [id, aspirationId, o.kind, o.text ?? 'いまの言葉', o.why ?? 'いまのなぜ', o.status, o.decidedAt ?? null, o.at ?? T0, o.at ?? T0],
);
// 同期で届いたものと同じく、outbox に積まずに入れる
const asReceived = async (db: Db, task: () => Promise<unknown>) => {
  await db.runAsync(`INSERT INTO sync_meta (key, value) VALUES ('applying', '1')`, []);
  await task();
  await db.runAsync(`DELETE FROM sync_meta WHERE key = 'applying'`, []);
};

async function ready() {
  const ctx = await setup();
  const repo = versionsRepository(ctx.db, ctx.deps.now);
  return { ...ctx, repo };
}

describe('届いた版（D5）', () => {
  it('場面ごとに新しい1つを、いまの言葉と一緒に返す。自分で書いた版・選んだ版は入れない', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v1', A1, { kind: 'written', status: 'adopted' });
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'proposed', text: '古い見直し', at: '2026-11-10T00:00:00.000Z' });
      await version(db, 'v3', A1, { kind: 'claude_reviewed', status: 'proposed', text: '新しい見直し', at: '2026-11-18T00:00:00.000Z' });
      await version(db, 'v4', A1, { kind: 'claude_reviewed', status: 'kept', at: '2026-11-20T00:00:00.000Z' });
    });
    const p = await repo.proposalFor(A1);
    expect(p).toMatchObject({ id: 'v3', kind: 'claude_reviewed', words: { text: '新しい見直し' }, current: { text: 'いまの言葉', why: 'いまのなぜ', shortName: '頼られる' } });
    expect((await repo.proposals()).map((x) => x.id)).toEqual(['v3']);
  });

  it('種類を選ぶと、その種類の版だけから選ぶ（見直した版が後から届いても、Claude と考えた版を一覧で出せる）', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1, { origin: 'claude' });
      await version(db, 'd1', A1, { kind: 'claude_drafted', status: 'proposed' });
      await version(db, 'r1', A1, { kind: 'claude_reviewed', status: 'proposed', at: '2026-11-18T00:00:00.000Z' });
    });
    expect((await repo.proposals()).map((x) => x.id)).toEqual(['r1']);
    expect((await repo.proposals('claude_drafted')).map((x) => x.id)).toEqual(['d1']);
  });

  it('見直した版を「この言葉にする」：版を adopted にし、場面の言葉に写す（どちらも組で送る）', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'proposed', text: '見直した言葉', why: '見直したなぜ' });
    });
    await repo.decide('v2', 'adopted');
    const rows = await outbox(db);
    expect(rows.map((r) => [r.entity_type, r.op])).toEqual([['aspiration_version', 'update'], ['aspiration', 'update']]);
    expect(rows[0].fields).toEqual({ status: 'adopted', decided_at: '2026-11-18T01:00:00.000Z' });
    expect(rows[1].fields).toEqual({ text: '見直した言葉', reaction: '', why: '見直したなぜ', short_name: '頼られる', self_image: '' });
    expect(await repo.proposalFor(A1)).toBeNull();
    expect((await repo.history(A1)).map((h) => [h.kind, h.words.text])).toEqual([['claude_reviewed', '見直した言葉']]);
  });

  it('見直した版を「今のままにする」：版を kept にするだけ（場面の言葉は変えない）', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'proposed', text: '見直した言葉' });
    });
    await repo.decide('v2', 'kept');
    const rows = await outbox(db);
    expect(rows.map((r) => [r.entity_type, r.op, r.fields])).toEqual([['aspiration_version', 'update', { status: 'kept', decided_at: '2026-11-18T01:00:00.000Z' }]]);
    expect((await db.getFirstAsync<{ text: string; hidden: number }>('SELECT text, hidden FROM aspirations WHERE id = ?', [A1]))).toEqual({ text: 'いまの言葉', hidden: 0 });
  });

  it('Claude と考えた場面：「この言葉にする」は版だけ、「今のままにする」は消さずに出さない中へ', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1, { origin: 'claude', text: '届いた場面1' });
      await version(db, 'd1', A1, { kind: 'claude_drafted', status: 'proposed', text: '届いた場面1' });
      await aspiration(db, A2, { origin: 'claude', text: '届いた場面2' });
      await version(db, 'd2', A2, { kind: 'claude_drafted', status: 'proposed', text: '届いた場面2', at: '2026-11-03T00:00:00.000Z' });
    });
    expect((await repo.proposals()).map((p) => p.id)).toEqual(['d2', 'd1']);
    await repo.decide('d1', 'adopted');
    await repo.decide('d2', 'kept');
    const rows = await outbox(db);
    expect(rows.map((r) => [r.entity_type, r.entity_id, r.fields])).toEqual([
      ['aspiration_version', 'd1', { status: 'adopted', decided_at: '2026-11-18T01:00:00.000Z' }],
      ['aspiration_version', 'd2', { status: 'kept', decided_at: '2026-11-18T01:00:00.000Z' }],
      ['aspiration', A2, { hidden: 1 }],
    ]);
    const hidden = await db.getAllAsync<{ id: string; hidden: number; deleted_at: string | null }>('SELECT id, hidden, deleted_at FROM aspirations ORDER BY id', []);
    expect(hidden).toEqual([{ id: A1, hidden: 0, deleted_at: null }, { id: A2, hidden: 1, deleted_at: null }]);
    expect(await repo.proposals()).toEqual([]);
  });

  it('もう選んだ版は、もう一度選んでも変えない', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'kept' });
    });
    await repo.decide('v2', 'adopted');
    expect(await outbox(db)).toEqual([]);
  });

  it('消した場面の届いた版は出さない', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'proposed' });
      await db.runAsync('UPDATE aspirations SET deleted_at = ? WHERE id = ?', [T0, A1]);
    });
    expect(await repo.proposals()).toEqual([]);
    expect(await repo.proposalFor(A1)).toBeNull();
  });
});

describe('言葉の移り変わりと、見直すときに渡せるもの', () => {
  it('この言葉にした版を、選んだ時刻の古い順に（今のままにした版は入れない）', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1);
      await version(db, 'v1', A1, { kind: 'written', status: 'adopted', text: '最初の言葉' });
      await version(db, 'v2', A1, { kind: 'claude_reviewed', status: 'adopted', text: '見直した言葉', decidedAt: '2026-11-18T03:00:00.000Z' });
      await version(db, 'v3', A1, { kind: 'claude_reviewed', status: 'kept', decidedAt: '2026-11-19T03:00:00.000Z' });
    });
    expect((await repo.history(A1)).map((h) => [h.kind, h.at])).toEqual([['written', T0], ['claude_reviewed', '2026-11-18T03:00:00.000Z']]);
  });

  it('なぜがあるか、一歩と叶った瞬間の数', async () => {
    const { db, repo } = await ready();
    await asReceived(db, async () => {
      await aspiration(db, A1, { why: '  ' });
      await db.runAsync(`INSERT INTO small_steps (id, aspiration_id, text, created_at, updated_at) VALUES ('s1', ?, '一歩', ?, ?)`, [A1, T0, T0]);
      for (const id of ['m1', 'm2']) {
        await db.runAsync(`INSERT INTO realized_moments (id, aspiration_id, happened_on, created_at, updated_at) VALUES (?, ?, '2026-11-26', ?, ?)`, [id, A1, T0, T0]);
      }
    });
    expect(await repo.reviewSources(A1)).toEqual({ hasWhy: false, steps: 1, moments: 2 });
  });
});
