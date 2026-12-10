import { outbox, setup } from '@/test-utils/nodeDb';
import { nudgeAppId } from '@/lib/nudge';

describe('出すアプリ・出さない時間', () => {
  it('ID はパッケージ名から決める（サーバーの testdata/vision/catalog.json の値と同じ）', () => {
    // #394 の testdata/vision/catalog.json の nudge_app_ids を写した
    expect(nudgeAppId('com.google.android.youtube')).toBe('f47eb91e-6e30-5b77-9593-3c6d946b7d7d');
    expect(nudgeAppId('com.twitter.android')).toBe('246b40d5-ced3-5658-934d-e7e6d796d9ea');
    expect(nudgeAppId('jp.co.yahoo.android.yjtop')).toBe('4283c520-c76e-5ca3-b629-9248155c077e');
  });

  it('はじめて（O1）：選んだアプリを「開いたときと、20分ごと」で足し、選ばなかった候補は足さない', async () => {
    const { repos, db } = await setup();
    await repos.nudge.chooseApps([
      { packageName: 'com.google.android.youtube', label: 'YouTube', on: true },
      { packageName: 'com.twitter.android', label: 'X', on: false },
    ]);
    expect((await repos.nudge.listApps()).map((a) => [a.label, a.mode])).toEqual([['YouTube', 'open_and_every_20min']]);
    const rows = await outbox(db);
    expect(rows).toEqual([{ entity_type: 'nudge_app', entity_id: 'f47eb91e-6e30-5b77-9593-3c6d946b7d7d', op: 'create',
      fields: { package_name: 'com.google.android.youtube', label: 'YouTube', mode: 'open_and_every_20min', sort_order: 0 } }]);
  });

  it('はじめて（O1）を選び直しても、もう出しているアプリの出し方は変えない（出さないにしていたアプリは既定で出す）', async () => {
    const { repos } = await setup();
    await repos.nudge.setApp('com.google.android.youtube', 'YouTube', 'first_of_day');
    await repos.nudge.setApp('com.twitter.android', 'X', 'off');
    await repos.nudge.chooseApps([
      { packageName: 'com.google.android.youtube', label: 'YouTube', on: true },
      { packageName: 'com.twitter.android', label: 'X', on: true },
      { packageName: 'com.instagram.android', label: 'Instagram', on: true },
    ]);
    expect((await repos.nudge.listApps()).map((a) => [a.label, a.mode])).toEqual([
      ['YouTube', 'first_of_day'], ['X', 'open_and_every_20min'], ['Instagram', 'open_and_every_20min'],
    ]);
  });

  it('出し方をそろえる（出さないにしたアプリはそのまま）', async () => {
    const { repos } = await setup();
    await repos.nudge.setApp('com.google.android.youtube', 'YouTube', 'first_of_day');
    await repos.nudge.setApp('com.twitter.android', 'X', 'off');
    await repos.nudge.setModeForAll('after_20min');
    expect((await repos.nudge.listApps()).map((a) => [a.label, a.mode, a.sortOrder])).toEqual([['YouTube', 'after_20min', 0], ['X', 'off', 1]]);
  });

  it('開くたびに（every_time）はそのまま残して送る。知らない出し方は「出さない」として読む', async () => {
    const { repos, db } = await setup();
    await repos.nudge.setApp('com.google.android.youtube', 'YouTube', 'every_time');
    expect((await repos.nudge.listApps()).map((a) => [a.label, a.mode])).toEqual([['YouTube', 'every_time']]);
    expect((await outbox(db)).map((r) => r.fields)).toEqual([
      { package_name: 'com.google.android.youtube', label: 'YouTube', mode: 'every_time', sort_order: 0 },
    ]);
    await db.runAsync("UPDATE nudge_apps SET mode = 'sometimes'", []);
    expect((await repos.nudge.listApps()).map((a) => a.mode)).toEqual(['off']);
  });

  it('出さない時間は ID current の1件。両方か、両方 null', async () => {
    const { repos, db } = await setup();
    await repos.nudge.setQuiet('23:00', '07:00');
    expect(await repos.nudge.getQuiet()).toEqual({ start: '23:00', end: '07:00' });
    await repos.nudge.setQuiet('23:00', null);
    expect(await repos.nudge.getQuiet()).toEqual({ start: null, end: null });
    expect((await outbox(db)).map((r) => [r.entity_id, r.op, r.fields])).toEqual([
      ['current', 'create', { quiet_start: '23:00', quiet_end: '07:00' }],
      ['current', 'update', { quiet_start: null, quiet_end: null }],
    ]);
  });
});
