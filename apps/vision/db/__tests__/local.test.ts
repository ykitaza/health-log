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

describe('端末だけの設定（時間と閉じる・#36）', () => {
  it('既定は使った時間を出す・朝の通知オン・月曜のまとめオフ・人生の残りの週はオフ（85歳）。変えても同期の送る列には積まない', async () => {
    const { repos, db } = await setup();
    expect(await repos.local.timeSettings()).toEqual({
      showUsed: true,
      notify: { morning: true, monday: false },
      life: { on: false, birth: null, age: 85 },
    });
    await repos.local.setShowUsed(false);
    await repos.local.setNotifyMorning(false);
    await repos.local.setNotifyMonday(true);
    await repos.local.setLife({ on: true, birth: '1985-04', age: 90 });
    expect(await repos.local.timeSettings()).toEqual({
      showUsed: false,
      notify: { morning: false, monday: true },
      life: { on: true, birth: '1985-04', age: 90 },
    });
    await repos.local.setNotifyMorning(true);
    await repos.local.setNotifyMonday(false);
    expect((await repos.local.timeSettings()).notify).toEqual({ morning: true, monday: false });
    await repos.local.setLife({ on: false, birth: '1985-04', age: 90 });
    expect((await repos.local.timeSettings()).life).toEqual({ on: false, birth: '1985-04', age: 90 });
    expect(await outbox(db)).toEqual([]);
  });

  it('生まれた年月が読めなければオフ、知らない年齢は 85', async () => {
    const { repos, db } = await setup();
    await db.runAsync("INSERT INTO sync_meta (key, value) VALUES ('life.on', '1'), ('life.birth', '1985-4'), ('life.age', '100')", []);
    expect((await repos.local.timeSettings()).life).toEqual({ on: false, birth: null, age: 85 });
  });

  it('閉じた瞬間を見せたことを残す', async () => {
    const { repos } = await setup();
    expect(await repos.local.closeShown()).toBe(false);
    await repos.local.markCloseShown();
    expect(await repos.local.closeShown()).toBe(true);
  });
});
