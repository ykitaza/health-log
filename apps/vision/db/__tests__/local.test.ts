import { outbox, setup } from '@/test-utils/nodeDb';

describe('端末だけの設定（使う AI）', () => {
  it('決めていなければ Claude。ChatGPT にしたら ChatGPT を読み、同期の送る列には積まない', async () => {
    const { repos, db } = await setup();
    expect(await repos.local.chatApp()).toBe('claude');
    await repos.local.setChatApp('chatgpt');
    expect(await repos.local.chatApp()).toBe('chatgpt');
    await repos.local.setChatApp('claude');
    expect(await repos.local.chatApp()).toBe('claude');
    expect(await outbox(db)).toEqual([]);
  });

  it('知らない値が入っていたら Claude', async () => {
    const { repos, db } = await setup();
    await db.runAsync("INSERT INTO sync_meta (key, value) VALUES ('chat.app', 'gemini')", []);
    expect(await repos.local.chatApp()).toBe('claude');
  });
});
