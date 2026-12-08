// そのときの自分（self_image）・そのためにすること（practice）・することの最初の一歩（small_step.practice_id）。版3
import { createApiClient } from '@/lib/api';
import { AspirationInput, draftError, emptyPractice, emptyStep, normalizeDraft } from '@/lib/draft';
import { createSyncEngine } from '@/lib/sync/engine';
import { candidateOf } from '@/lib/todayOne';
import { practiceRows } from '@/lib/versions';
import { createFakeSyncServer } from '@/test-utils/fakeSyncServer';
import { fakeAccessToken } from '@/test-utils/fakeToken';
import { memoryDb, outbox, setup, testDeps } from '@/test-utils/nodeDb';
import { createRepositories } from '..';
import { LATEST_VERSION, migrate, MIGRATIONS } from '../migrations';
import { syncStore } from '../repositories/sync';
import type { Db } from '../types';

const A = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-01T01:00:00.000Z';

const input = (o: Partial<AspirationInput> = {}): AspirationInput => ({
  text: '友だちに、最近読んだ本の話をして面白がられている', reaction: '', why: '', category: 'friends', shortName: '本の話',
  selfImage: '読んだ本を自分の言葉で話せる', photo: null, steps: [],
  practices: [
    { text: '月に2冊読む', step: { ...emptyStep(), text: '読みたい本を1冊選ぶ', targetKind: 'url', targetUrl: 'https://www.amazon.co.jp/', targetLabel: 'Amazon' } },
    { text: '読んだら3行メモを残す', step: null },
  ],
  ...o,
});

const asReceived = async (db: Db, task: () => Promise<unknown>) => {
  await db.runAsync(`INSERT INTO sync_meta (key, value) VALUES ('applying', '1')`, []);
  await task();
  await db.runAsync(`DELETE FROM sync_meta WHERE key = 'applying'`, []);
};

describe('書く（D2）：そのときの自分とそのためにすること', () => {
  it('することを作り、最初の一歩は practice_id で指す。outbox はすることが先', async () => {
    const { repos, db } = await setup(NOW);
    const id = await repos.aspirations.create(input());
    const d = (await repos.aspirations.get(id))!;
    expect(d.selfImage).toBe('読んだ本を自分の言葉で話せる');
    expect(d.practices.map((p) => [p.text, p.step?.text ?? null])).toEqual([['月に2冊読む', '読みたい本を1冊選ぶ'], ['読んだら3行メモを残す', null]]);
    expect(d.steps).toEqual([]);
    const rows = await outbox(db);
    expect(rows.map((r) => r.entity_type)).toEqual(['aspiration', 'aspiration_version', 'practice', 'small_step', 'practice']);
    expect(rows[0].fields).toMatchObject({ self_image: '読んだ本を自分の言葉で話せる' });
    expect(rows[1].fields).toMatchObject({ self_image: '読んだ本を自分の言葉で話せる', practices: null });
    expect(rows[2].fields).toEqual({ aspiration_id: id, text: '月に2冊読む', sort_order: 0 });
    expect(rows[3].fields).toMatchObject({ practice_id: rows[2].entity_id, target_kind: 'url', sort_order: 0 });
  });

  it('書き直す：文と並びを合わせ、外したすることは一歩ごと消し、同じ一歩は「やった」の日を残す', async () => {
    const { repos, db, deps } = await setup(NOW);
    const id = await repos.aspirations.create(input());
    const before = (await repos.aspirations.get(id))!;
    const [read, memo] = before.practices;
    await repos.aspirations.markStepDone(read.step!.id, '2026-12-01');
    deps.set('2026-12-02T01:00:00.000Z');
    const n = (await outbox(db)).length;
    await repos.aspirations.update(id, input({
      selfImage: '読んだ本を、自分の言葉で話せる',
      practices: [
        { text: '人に話してみる', step: { ...emptyStep(), text: '話したい本を1冊決める' } },
        { id: read.id, text: '月に2冊読む', step: { ...read.step!, minutes: 10 } },
      ],
    }));
    const d = (await repos.aspirations.get(id))!;
    expect(d.selfImage).toBe('読んだ本を、自分の言葉で話せる');
    expect(d.practices.map((p) => [p.text, p.step?.text, p.step?.minutes])).toEqual([['人に話してみる', '話したい本を1冊決める', 5], ['月に2冊読む', '読みたい本を1冊選ぶ', 10]]);
    expect(d.practices[1].step).toMatchObject({ id: read.step!.id, lastDoneOn: '2026-12-01' });
    const added = (await outbox(db)).slice(n).map((r) => [r.entity_type, r.op, r.entity_id === memo.id]);
    expect(added).toContainEqual(['practice', 'delete', true]);
    expect(added.filter(([t, op]) => t === 'practice' && op === 'create')).toHaveLength(1);
    expect(added.filter(([t]) => t === 'aspiration_version')).toHaveLength(1); // そのときの自分が変わったので版を足す
  });

  it('前からある一歩（すぐできる一歩）は、することの一歩と分けて読み、書き直しても残る', async () => {
    const { repos } = await setup(NOW);
    const id = await repos.aspirations.create(input({ steps: [{ ...emptyStep(), text: '朝会で一言話す' }] }));
    const d = (await repos.aspirations.get(id))!;
    expect(d.steps.map((s) => s.text)).toEqual(['朝会で一言話す']);
    await repos.aspirations.update(id, input({ practices: [], steps: d.steps }));
    const after = (await repos.aspirations.get(id))!;
    expect(after.practices).toEqual([]);
    expect(after.steps.map((s) => s.text)).toEqual(['朝会で一言話す']);
  });

  it('消すと、することも消す', async () => {
    const { repos, db } = await setup(NOW);
    const id = await repos.aspirations.create(input());
    await repos.aspirations.remove(id);
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM practices WHERE deleted_at IS NULL', [])).toEqual({ n: 0 });
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM small_steps WHERE deleted_at IS NULL', [])).toEqual({ n: 0 });
  });

  it('確かめ：することは5つまで・文が要る。空の行は除く', () => {
    const d = normalizeDraft(input({ practices: [emptyPractice(), { text: ' 月に2冊読む ', step: emptyStep() }] }));
    expect(d.practices).toEqual([{ text: '月に2冊読む', step: null }]);
    expect(draftError(d)).toBeNull();
    expect(draftError({ ...d, practices: [{ text: '', step: { ...emptyStep(), text: 'x' } }] })).toBe('そのためにすることの文を書いてください');
    expect(draftError({ ...d, practices: [{ text: 'x', step: { ...emptyStep(), text: '' , targetLabel: 'a' } }] })).toBe('最初の一歩の文を書いてください');
    expect(draftError({ ...d, practices: [1, 2, 3, 4, 5, 6].map((i) => ({ text: `${i}`, step: null })) })).toBe('そのためにすることは 5 つまでです');
    expect(draftError({ ...d, selfImage: 'あ'.repeat(201) })).toBe('そのときの自分は 200 文字までです');
  });
});

describe('届いた版のすることの案（D5）', () => {
  async function withProposal(practices: unknown, selfImage = '本の話ができる自分') {
    const ctx = await setup(NOW);
    const id = await ctx.repos.aspirations.create(input());
    const read = (await ctx.repos.aspirations.get(id))!.practices[0];
    await ctx.repos.aspirations.markStepDone(read.step!.id, '2026-12-01');
    await asReceived(ctx.db, () => ctx.db.runAsync(
      `INSERT INTO aspiration_versions (id, aspiration_id, kind, text, reaction, why, short_name, self_image, practices, note, status, created_at, updated_at)
       VALUES ('v1', ?, 'claude_reviewed', ?, '', '', '本の話', ?, ?, '', 'proposed', ?, ?)`,
      [id, input().text, selfImage, practices == null ? null : JSON.stringify(practices), NOW, NOW]));
    return { ...ctx, id, read };
  }

  it('いまのすることと並べて出し、選ぶと文の同じすることは残して（やった日も）、ほかは入れ替える', async () => {
    const { repos, id, read } = await withProposal([
      { text: '月に2冊読む', first_step: { text: '読みたい本を1冊選ぶ', minutes: 5, target_kind: 'url', target_url: 'https://www.amazon.co.jp/', target_package: '', target_label: 'Amazon' } },
      { text: '人に話してみる', first_step: { text: '話したい本を1冊決める', minutes: 5, target_kind: 'url', target_url: 'http://bad.example.com' } },
    ]);
    const p = (await repos.versions.proposalFor(id))!;
    expect(p.words.selfImage).toBe('本の話ができる自分');
    expect(practiceRows(p)).toEqual({
      current: [expect.objectContaining({ text: '月に2冊読む' }), { text: '読んだら3行メモを残す', firstStep: null }],
      next: [expect.objectContaining({ text: '月に2冊読む' }), expect.objectContaining({ text: '人に話してみる' })],
    });
    await repos.versions.decide('v1', 'adopted');
    const d = (await repos.aspirations.get(id))!;
    expect(d.selfImage).toBe('本の話ができる自分');
    expect(d.practices.map((x) => [x.text, x.step?.text])).toEqual([['月に2冊読む', '読みたい本を1冊選ぶ'], ['人に話してみる', '話したい本を1冊決める']]);
    expect(d.practices[0]).toMatchObject({ id: read.id, step: { id: read.step!.id, lastDoneOn: '2026-12-01' } });
    expect(d.practices[1].step).toMatchObject({ targetKind: 'none', targetUrl: '' }); // 決まりに合わない開く先は外す
  });

  it('案がない版（言葉だけの見直し）は、することを変えない', async () => {
    const { repos, id } = await withProposal(null);
    expect(practiceRows((await repos.versions.proposalFor(id))!)).toBeNull();
    await repos.versions.decide('v1', 'adopted');
    expect((await repos.aspirations.get(id))!.practices.map((x) => x.text)).toEqual(['月に2冊読む', '読んだら3行メモを残す']);
  });

  it('いまと同じ案は欄を出さない', async () => {
    const { repos, id } = await withProposal([{ text: '月に2冊読む', first_step: { text: '読みたい本を1冊選ぶ' } }, { text: '読んだら3行メモを残す' }]);
    expect(practiceRows((await repos.versions.proposalFor(id))!)).toBeNull();
  });
});

describe('今日のひとつの候補', () => {
  it('することの最初の一歩とすぐできる一歩を合わせ、開く先のあるものを先に。することの文も渡す', async () => {
    const { repos } = await setup(NOW);
    const id = await repos.aspirations.create(input({ steps: [{ ...emptyStep(), text: 'Keep を開く', targetKind: 'app', targetPackage: 'com.google.android.keep' }, { ...emptyStep(), text: '朝会で一言話す' }] }));
    const c = candidateOf((await repos.aspirations.get(id))!)!;
    expect(c.steps.map((s) => [s.text, s.practiceText])).toEqual([
      ['読みたい本を1冊選ぶ', '月に2冊読む'], ['Keep を開く', null], ['朝会で一言話す', null],
    ]);
  });
});

describe('マイグレーション（版2 → 版3）', () => {
  async function v2Db() {
    const db = memoryDb();
    for (const m of MIGRATIONS.slice(0, 2)) {
      await db.withTransactionAsync(async () => {
        await m.up(db, NOW);
        await db.execAsync(`PRAGMA user_version = ${m.version}`);
      });
    }
    return db;
  }

  it('前からある一歩はすぐできる一歩のまま残り、受け取り直しの印を消し、断られた一歩は送り直す', async () => {
    const db = await v2Db();
    await db.runAsync(`INSERT INTO aspirations (id, text, origin, created_at, updated_at) VALUES (?, '本の話', 'user', ?, ?)`, [A, NOW, NOW]);
    await db.runAsync(`INSERT INTO small_steps (id, aspiration_id, text, target_kind, created_at, updated_at) VALUES ('s1', ?, '本を5ページ読む', 'none', ?, ?)`, [A, NOW, NOW]);
    await db.runAsync("INSERT INTO sync_meta (key, value) VALUES ('cursor', '42')", []);
    await db.runAsync("INSERT INTO sync_seen (entity_type, entity_id, seq) VALUES ('aspiration', ?, 5), ('nudge_app', 'n', 6)", [A]);
    await db.runAsync("UPDATE sync_outbox SET status = 'rejected', error_code = 'invalid_fields' WHERE entity_type = 'small_step'", []);
    expect(await migrate(db)).toBe(LATEST_VERSION);
    expect(LATEST_VERSION).toBe(3);
    expect(await db.getFirstAsync("SELECT value FROM sync_meta WHERE key = 'cursor'", [])).toBeNull();
    expect(await db.getAllAsync('SELECT entity_type FROM sync_seen', [])).toEqual([{ entity_type: 'nudge_app' }]);
    expect(await db.getAllAsync("SELECT entity_type, status FROM sync_outbox WHERE entity_type = 'small_step'", [])).toEqual([{ entity_type: 'small_step', status: 'pending' }]);
    const repos = createRepositories(db, testDeps(NOW));
    const d = (await repos.aspirations.get(A))!;
    expect(d.steps.map((s) => s.text)).toEqual(['本を5ページ読む']);
    expect(d.practices).toEqual([]);
    // 新しいトリガーは self_image と practice_id も積む
    await db.runAsync("UPDATE aspirations SET self_image = '本の話ができる', updated_at = ? WHERE id = ?", ['2026-12-01T02:00:00.000Z', A]);
    expect((await outbox(db)).at(-1)).toMatchObject({ entity_type: 'aspiration', op: 'update', fields: { self_image: '本の話ができる', text: '本の話' } });
  });

  it('版2のときに捨てた項目と種類を、次の同期で受け取り直す', async () => {
    const db = await v2Db();
    const server = createFakeSyncServer({ clock: () => NOW });
    const P = '22222222-2222-4222-8222-222222222222';
    server.append([
      { change_id: 'a', entity_type: 'aspiration', entity_id: A, parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
        fields: { text: '本の話', origin: 'claude', hidden: false, self_image: '本の話ができる' } },
      { change_id: 'p', entity_type: 'practice', entity_id: P, parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
        fields: { aspiration_id: A, text: '月に2冊読む', sort_order: 0 } },
      { change_id: 's', entity_type: 'small_step', entity_id: '33333333-3333-4333-8333-333333333333', parent_id: null, op: 'create', changed_at: NOW, origin: 'mcp', device_id: null,
        fields: { aspiration_id: A, text: '本を1冊選ぶ', target_kind: 'none', practice_id: P, sort_order: 0 } },
    ]);
    const api = createApiClient({ baseUrl: 'https://vision.example', getAccessToken: async () => fakeAccessToken('user-a'), fetch: server.fetch });
    // 版2のアプリとして同期する（知らない項目と種類は捨てる）
    const { SPEC_BY_TYPE } = jest.requireActual('../syncSpec') as typeof import('../syncSpec');
    const saved = new Map(SPEC_BY_TYPE);
    SPEC_BY_TYPE.delete('practice');
    const aspiration = SPEC_BY_TYPE.get('aspiration')!;
    const step = SPEC_BY_TYPE.get('small_step')!;
    SPEC_BY_TYPE.set('aspiration', { ...aspiration, columns: Object.fromEntries(Object.entries(aspiration.columns).filter(([k]) => k !== 'self_image')) });
    SPEC_BY_TYPE.set('small_step', { ...step, columns: Object.fromEntries(Object.entries(step.columns).filter(([k]) => k !== 'practice_id')), refs: { aspiration_id: 'aspirations' } });
    try {
      expect(await createSyncEngine({ store: syncStore(db), api }).run()).toMatchObject({ ok: true });
    } finally {
      for (const [k, v] of saved) SPEC_BY_TYPE.set(k, v);
    }
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM small_steps', [])).toEqual({ n: 1 });

    await migrate(db);
    expect(await createSyncEngine({ store: syncStore(db), api }).run()).toMatchObject({ ok: true });
    const d = (await createRepositories(db, testDeps(NOW)).aspirations.get(A))!;
    expect(d.selfImage).toBe('本の話ができる');
    expect(d.practices.map((p) => [p.text, p.step?.text])).toEqual([['月に2冊読む', '本を1冊選ぶ']]);
    expect(d.steps).toEqual([]);
  });
});
