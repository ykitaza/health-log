import { addDays, dayOf, monthDay } from '../date';
import { doneLabel, historyLine } from '../detail';
import { draftError, emptyStep, normalizeDraft } from '../draft';
import { appsSummary, CHOOSABLE_MODES, modeSummary, NudgeApp, parseHm, quietSummary } from '../nudge';
import { fitSize } from '../photoSize';
import { openTarget, targetError, targetFrom, targetText, urlAllowed } from '../steps';
import { candidateOf, hasTarget } from '../todayOne';

describe('日付', () => {
  it('「やった」の日は日本時間の午前4時で区切る', () => {
    expect(dayOf(new Date('2026-11-29T18:59:00Z'))).toBe('2026-11-29'); // 日本時間 3:59
    expect(dayOf(new Date('2026-11-29T19:00:00Z'))).toBe('2026-11-30'); // 日本時間 4:00
    expect(monthDay('2026-11-02')).toBe('11/2');
    expect(monthDay('2026-11-17T16:00:00.000Z')).toBe('11/18');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
  });
});

describe('詳細（D1）の文', () => {
  it('言葉の移り変わりは選んだ版を古い順に、「やった」は最後の日付だけ', () => {
    expect(historyLine([{ kind: 'written', at: '2026-11-02T01:00:00Z' }, { kind: 'claude_reviewed', at: '2026-11-18T01:00:00Z' }]))
      .toBe('11/2 自分で書いた → 11/18 Claude と見直した');
    expect(historyLine([])).toBe('');
    expect(doneLabel('2026-11-29')).toBe('11/29 やった');
    expect(doneLabel(null)).toBeNull();
  });
});

describe('書く（D2）の確かめ', () => {
  it('必須は場面の文だけ。空の一歩は除く', () => {
    const d = normalizeDraft({ text: '  場面  ', reaction: '', why: '', category: null, shortName: '', selfImage: '', practices: [], steps: [emptyStep()] });
    expect(d.text).toBe('場面');
    expect(d.steps).toEqual([]);
    expect(draftError(d)).toBeNull();
    expect(draftError({ ...d, text: '' })).toBe('どんな場面かを書いてください');
    expect(draftError({ ...d, text: 'あ'.repeat(301) })).toBe('場面の文は 300 文字までです');
    expect(draftError({ ...d, steps: [{ ...emptyStep(), text: '' , targetLabel: 'Zenn' }] })).toBe('小さな一歩の文を書いてください');
    expect(draftError({ ...d, steps: [1, 2, 3, 4].map((i) => ({ ...emptyStep(), text: `${i}` })) })).toBe('すぐできる一歩は 3 つまでです');
  });

  it('開く先は https かアプリのリンク（http・javascript などは断る。サーバーと同じ）', () => {
    expect(urlAllowed('https://zenn.dev/')).toBe(true);
    expect(urlAllowed('kindle://book?asin=1')).toBe(true);
    expect(urlAllowed('http://example.com')).toBe(false);
    expect(urlAllowed('javascript:alert(1)')).toBe(false);
    expect(targetError(targetFrom('Zenn', 'http://zenn.dev'))).toBe('URL は https:// で始まるもの（かアプリのリンク）にしてください');
    expect(targetError(targetFrom('Zenn', 'https://zenn.dev'))).toBeNull();
    expect(targetFrom('アラーム', '', 'com.google.android.deskclock').targetKind).toBe('app');
    expect(targetFrom('名前だけ', '').targetKind).toBe('none');
  });

  it('開く先の表示は「名前 ・ アプリ」', () => {
    expect(targetText({ targetKind: 'url', targetUrl: 'https://zenn.dev/', targetPackage: 'com.android.chrome', targetLabel: 'Zenn のトレンド' })).toBe('Zenn のトレンド ・ Chrome');
    expect(targetText({ targetKind: 'url', targetUrl: 'https://zenn.dev/x', targetPackage: '', targetLabel: '' })).toBe('zenn.dev');
    expect(targetText({ targetKind: 'app', targetUrl: '', targetPackage: 'com.google.android.deskclock', targetLabel: 'アラーム' })).toBe('アラーム ・ 時計');
    expect(targetText({ targetKind: 'none', targetUrl: '', targetPackage: '', targetLabel: 'x' })).toBeNull();
  });

  it('開く：URL は Linking、アプリはネイティブのモジュール（ないときは開けない）', async () => {
    const opened: string[] = [];
    const openURL = async (u: string) => { opened.push(u); };
    expect(await openTarget(targetFrom('', 'https://zenn.dev/'), { openURL, nudge: null })).toBe(true);
    expect(opened).toEqual(['https://zenn.dev/']);
    expect(await openTarget(targetFrom('', '', 'com.google.android.keep'), { openURL, nudge: null })).toBe(false);
    const openApp = jest.fn(async () => true);
    expect(await openTarget(targetFrom('', '', 'com.google.android.keep'), { openURL, nudge: { openApp } })).toBe(true);
    expect(openApp).toHaveBeenCalledWith('com.google.android.keep');
    expect(await openTarget(targetFrom('', 'https://zenn.dev/'), { openURL: async () => { throw new Error('x'); }, nudge: null })).toBe(false);
  });

  it('写真は長い辺 1600px に縮める', () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1600, height: 1200, resize: true });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600, resize: false });
  });
});

describe('設定（E）の値', () => {
  const app = (label: string, mode: NudgeApp['mode']): NudgeApp => ({ id: label, packageName: label, label, mode, sortOrder: 0 });
  it('出すアプリ・出し方・出さない時間', () => {
    expect(appsSummary([app('YouTube', 'first_of_day'), app('X', 'after_20min'), app('Instagram', 'after_20min'), app('TikTok', 'off')])).toBe('YouTube ほか2');
    expect(appsSummary([])).toBe('なし');
    expect(modeSummary([app('YouTube', 'first_of_day'), app('TikTok', 'off')])).toBe('1日の最初の1回');
    expect(modeSummary([app('YouTube', 'first_of_day'), app('X', 'after_20min')])).toBe('アプリごと');
    expect(modeSummary([app('YouTube', 'every_time')])).toBe('開くたびに');
    // 出し方のシートに「出さない」は置かない（オフはトグルだけ）
    expect(CHOOSABLE_MODES).toEqual(['open_and_every_20min', 'first_of_day', 'after_20min', 'every_time']);
    // 何も出していないときは、新しく足したときの出し方（開いたときと、20分ごと）
    expect(modeSummary([])).toBe('開いたときと、20分ごと');
    expect(modeSummary([app('YouTube', 'open_and_every_20min')])).toBe('開いたときと、20分ごと');
    expect(quietSummary('23:00', '07:00')).toBe('23:00–7:00');
    expect(quietSummary(null, null)).toBe('なし');
    expect(parseHm('7:00')).toBe('07:00');
    expect(parseHm('2330')).toBe('23:30');
    expect(parseHm('24:00')).toBeNull();
  });
});

// Claude と見直すの頼みの文は lib/chat.ts（#399。lib/__tests__/chat.test.ts）
describe('今日のひとつ', () => {
  it('候補は出さない場面を除き、一歩は開く先のあるものを先に', () => {
    const step = (id: string, kind: 'none' | 'url', sortOrder: number) => ({
      id, text: id, targetKind: kind, targetUrl: kind === 'url' ? 'https://a.example' : '', targetPackage: '', targetLabel: '', minutes: 5, sortOrder, lastDoneOn: null,
    });
    const a = { id: 'a', text: '場面', shortName: '', category: null, photoUri: null, realized: 2, hidden: false, steps: [step('s1', 'none', 0), step('s2', 'url', 1)] };
    const c = candidateOf(a)!;
    expect(c.aspiration.realized).toBe(true);
    expect(c.steps.map((s) => s.id)).toEqual(['s2', 's1']);
    expect(hasTarget(c.steps[0])).toBe(true);
    expect(hasTarget(c.steps[1])).toBe(false);
    expect(candidateOf({ ...a, hidden: true })).toBeNull();
  });
});
