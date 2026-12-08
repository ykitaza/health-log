import { historyLine, monthDay, proposalRows, proposalTitle, Words } from '../versions';

const words = (o: Partial<Words> = {}): Words =>
  ({ text: '職場で新しく知ったことを話したら、「それ詳しく」と頼られている', reaction: '', why: '自分の話はつまらないと思われるのが怖い', shortName: '頼られる', selfImage: '', ...o });

describe('言葉の移り変わり', () => {
  it('日本時間の月/日（夜中の UTC は次の日）', () => {
    expect(monthDay('2026-11-01T16:00:00.000Z')).toBe('11/2');
    expect(monthDay('2026-11-18T01:00:00.000Z')).toBe('11/18');
  });

  it('古い順に「日付 だれと」を矢印でつなぐ。4つ以上なら最初と最後の2つ', () => {
    expect(historyLine([
      { kind: 'written', at: '2026-11-02T01:00:00.000Z' },
      { kind: 'claude_reviewed', at: '2026-11-18T01:00:00.000Z' },
    ])).toBe('11/2 自分で書いた → 11/18 Claude と見直した');
    expect(historyLine([
      { kind: 'claude_drafted', at: '2026-11-01T01:00:00.000Z' },
      { kind: 'rewritten', at: '2026-11-03T01:00:00.000Z' },
      { kind: 'claude_reviewed', at: '2026-11-10T01:00:00.000Z' },
      { kind: 'rewritten', at: '2026-11-20T01:00:00.000Z' },
    ])).toBe('11/1 Claude と考えた → … → 11/10 Claude と見直した → 11/20 書き直した');
  });
});

describe('届いた言葉（D5）', () => {
  it('見直した版：場面の言葉はいつも、ほかは変わった欄だけを、いまと並べる', () => {
    const rows = proposalRows({ kind: 'claude_reviewed', current: words(), words: words({ why: '面白いと思ったことを、素直に話したい' }) });
    expect(rows.map((r) => r.key)).toEqual(['text', 'why']);
    expect(rows[1]).toEqual({ key: 'why', label: 'なぜ', current: '自分の話はつまらないと思われるのが怖い', next: '面白いと思ったことを、素直に話したい' });
  });

  it('短い名前だけが変わっても見える', () => {
    const rows = proposalRows({ kind: 'claude_reviewed', current: words(), words: words({ shortName: 'それ詳しく' }) });
    expect(rows.map((r) => r.key)).toEqual(['text', 'shortName']);
  });

  it('Claude と考えた版：いまはなく、空でない欄だけ', () => {
    const rows = proposalRows({ kind: 'claude_drafted', current: words(), words: words({ why: '' }) });
    expect(rows.map((r) => [r.key, r.current])).toEqual([['text', null], ['shortName', null]]);
  });

  it('見出し', () => {
    expect(proposalTitle('claude_reviewed')).toBe('見直した言葉が届きました');
    expect(proposalTitle('claude_drafted')).toBe('Claude と考えた場面が届きました');
  });
});
