import { candidatesOf, configOf, lastPushRecord, pushNudge, recordPush } from '../nudgePush';
import type { VisionNudgeApi } from '../nudgeBridge';

const step = (id: string, sortOrder: number, targetKind: 'none' | 'url' | 'app' = 'none') => ({
  id, text: `一歩 ${id}`, minutes: 5, targetKind, targetUrl: targetKind === 'url' ? 'https://zenn.dev/' : '', targetPackage: '', targetLabel: '',
  sortOrder, lastDoneOn: null,
});

const detail = (id: string, hidden: boolean, steps: ReturnType<typeof step>[]) => ({
  id, text: `場面 ${id}`, shortName: '', category: null, photoId: null, photoUri: null, hidden, origin: 'user' as const, realized: id === 'a' ? 1 : 0,
  proposed: false, sortKey: '', reaction: '', why: '', steps, moments: [], history: [],
});

const details = [
  detail('a', false, [step('s1', 0), step('s2', 1, 'url'), step('s3', 2), step('s4', 3, 'url')]),
  detail('b', true, [step('s5', 0)]),
  detail('c', false, []),
];

const repos: any = {
  aspirations: {
    list: async () => details,
    get: async (id: string) => details.find((d) => d.id === id) ?? null,
  },
  nudge: {
    listApps: async () => [{ id: 'x', packageName: 'com.google.android.youtube', label: 'YouTube', mode: 'first_of_day', sortOrder: 0 }],
    getQuiet: async () => ({ start: '23:00', end: '07:00' }),
  },
  local: {
    timeSettings: async () => ({ showUsed: true, notify: { morning: true, monday: true }, life: { on: false, birth: null, age: 85 } }),
  },
};

describe('nudgePush', () => {
  it('出さない場面を除き、一歩は並び順の先頭3つから開く先のあるものを先にする', async () => {
    const c = await candidatesOf(repos);
    expect(c.map((x) => x.aspiration.id)).toEqual(['a', 'c']);
    expect(c[0].aspiration.realized).toBe(true);
    expect(c[0].steps.map((s) => s.id)).toEqual(['s2', 's1', 's3']);
    expect(c[1].steps).toEqual([]);
  });

  it('設定はアプリと出さない時間を写す', () => {
    expect(configOf([{ id: 'x', packageName: 'p', label: 'P', mode: 'off', sortOrder: 0 }], { start: null, end: null }))
      .toEqual({ apps: [{ packageName: 'p', label: 'P', mode: 'off' }], quietStart: null, quietEnd: null });
  });

  it('モジュールがあれば setConfig・setCandidates・setNotificationPrefs を呼ぶ。なければ何もしない', async () => {
    const setConfig = jest.fn(async () => {});
    const setCandidates = jest.fn(async () => {});
    const setNotificationPrefs = jest.fn(async () => {});
    const nudge: VisionNudgeApi = { setConfig, setCandidates, setNotificationPrefs };
    expect(await pushNudge(repos, nudge)).toBe(true);
    expect(setConfig).toHaveBeenCalledWith({
      apps: [{ packageName: 'com.google.android.youtube', label: 'YouTube', mode: 'first_of_day' }], quietStart: '23:00', quietEnd: '07:00',
    });
    expect(setNotificationPrefs).toHaveBeenCalledWith(true, true);
    // 入れ子の null（category・photoUri）があっても渡せるよう、JSON の文字列で渡す
    const sent = (setCandidates.mock.calls[0] as unknown[])[0];
    expect(typeof sent).toBe('string');
    expect(JSON.parse(sent as string)).toHaveLength(2);
    expect(JSON.parse(sent as string)[0].aspiration.photoUri).toBeNull();
    expect(await pushNudge(repos, null)).toBe(false);
  });

  it('setNotificationPrefs が失敗しても setConfig・setCandidates は写し、理由をまとめて投げる', async () => {
    const setConfig = jest.fn(async () => {});
    const setCandidates = jest.fn(async () => {});
    const setNotificationPrefs = jest.fn(async () => { throw new Error('通知の予約に失敗'); });
    await expect(pushNudge(repos, { setConfig, setCandidates, setNotificationPrefs })).rejects.toThrow('setNotificationPrefs: 通知の予約に失敗');
    expect(setConfig).toHaveBeenCalledTimes(1);
    expect(setCandidates).toHaveBeenCalledTimes(1);
  });

  it('setConfig が失敗しても setCandidates は写し、理由をまとめて投げる', async () => {
    const setConfig = jest.fn(async () => { throw new Error('形が正しくありません'); });
    const setCandidates = jest.fn(async () => {});
    await expect(pushNudge(repos, { setConfig, setCandidates })).rejects.toThrow('setConfig: 形が正しくありません');
    expect(setCandidates).toHaveBeenCalledTimes(1);
  });

  it('写した結果を残す', () => {
    expect(recordPush(new Error('x'), new Date('2026-12-01T12:00:00Z'))).toEqual({ at: '2026-12-01T12:00:00.000Z', error: 'x' });
    recordPush(null, new Date('2026-12-01T12:01:00Z'));
    expect(lastPushRecord()).toEqual({ at: '2026-12-01T12:01:00.000Z', error: null });
  });
});
