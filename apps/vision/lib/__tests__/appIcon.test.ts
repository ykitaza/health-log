import { appInitial, clearAppIcons, forgetAppIcon, loadAppIcon, peekAppIcon } from '../appIcon';

const YT = 'com.google.android.youtube';

describe('アプリのアイコン', () => {
  beforeEach(() => clearAppIcons());

  it('モジュールがない（web・iOS）・getAppIcon の前の APK では null（頭文字のタイル）', async () => {
    expect(await loadAppIcon(YT, 84, null)).toBeNull();
    expect(await loadAppIcon(YT, 84, {})).toBeNull();
  });

  it('ネイティブの URI を返し、同じアプリ・大きさは1回だけ呼ぶ', async () => {
    const getAppIcon = jest.fn(async (pkg: string, px: number) => `file:///cache/app-icons/${pkg}__1_${px}.png`);
    const [a, b] = await Promise.all([loadAppIcon(YT, 84, { getAppIcon }), loadAppIcon(YT, 84, { getAppIcon })]);
    expect(a).toBe('file:///cache/app-icons/com.google.android.youtube__1_84.png');
    expect(b).toBe(a);
    expect(await loadAppIcon(YT, 84, { getAppIcon })).toBe(a);
    expect(getAppIcon).toHaveBeenCalledTimes(1);
    expect(peekAppIcon(YT, 84)).toBe(a);
    // 大きさが違えば別に読む
    await loadAppIcon(YT, 64, { getAppIcon });
    expect(getAppIcon).toHaveBeenCalledTimes(2);
  });

  it('入っていないアプリ（null）や失敗も覚えて、何度も呼ばない', async () => {
    const getAppIcon = jest.fn(async () => null);
    expect(await loadAppIcon('com.example.gone', 84, { getAppIcon })).toBeNull();
    expect(await loadAppIcon('com.example.gone', 84, { getAppIcon })).toBeNull();
    expect(getAppIcon).toHaveBeenCalledTimes(1);
    expect(peekAppIcon('com.example.gone', 84)).toBeNull();

    const failing = jest.fn(async () => { throw new Error('boom'); });
    expect(await loadAppIcon('com.example.err', 84, { getAppIcon: failing })).toBeNull();
    expect(peekAppIcon('com.example.unknown', 84)).toBeUndefined();
  });

  it('画像を読めなかったら忘れて、次は読み直す', async () => {
    const getAppIcon = jest.fn(async () => 'file:///x.png');
    await loadAppIcon(YT, 84, { getAppIcon });
    forgetAppIcon(YT, 84);
    expect(peekAppIcon(YT, 84)).toBeUndefined();
    await loadAppIcon(YT, 84, { getAppIcon });
    expect(getAppIcon).toHaveBeenCalledTimes(2);
  });

  it('頭文字のタイルの字', () => {
    expect(appInitial('YouTube')).toBe('Y');
    expect(appInitial('x')).toBe('X');
    expect(appInitial('時計')).toBe('時');
    expect(appInitial('', 'com.google.android.deskclock')).toBe('時');
    expect(appInitial('', 'com.example.notes')).toBe('N');
    expect(appInitial('')).toBe('');
  });
});
