import { displayName, EXAMPLES, metaLine, SCENE_EXAMPLES, SCENE_NOTE, scenePlaceholder, splitHidden } from '../aspirations';

describe('一覧に出す文', () => {
  it('短い名前が空なら、場面の文の冒頭を出す', () => {
    expect(displayName({ shortName: '頼られる', text: '職場で…' })).toBe('頼られる');
    expect(displayName({ shortName: ' ', text: '職場で新しく知ったことを話したら、「それ詳しく」と頼られている' })).toBe('職場で新しく知ったことを話したら、「それ…');
    expect(displayName({ shortName: '', text: '短い場面' })).toBe('短い場面');
  });

  it('メタは分野・Claude から届いた。叶った回数は出さない（落款だけで見せる）', () => {
    expect(metaLine({ category: 'work', proposed: false })).toBe('仕事');
    expect(metaLine({ category: null, proposed: true })).toBe('Claude から届いた');
    expect(metaLine({ category: 'solo', proposed: true })).toBe('ひとり ・ Claude から届いた');
  });

  it('出さない場面は一覧から外し、数だけ返す', () => {
    expect(splitHidden([{ hidden: false }, { hidden: true }, { hidden: true }])).toEqual({ shown: [{ hidden: false }], hidden: 2 });
  });

  it('例のプリントは同梱した3枚', () => {
    expect(EXAMPLES.map((e) => e.key)).toEqual(['morning_walk', 'reading_book', 'desk_notes']);
    for (const e of EXAMPLES) expect(e.lines.join('')).toBe(e.text);
  });
});

describe('場面の欄の手がかり', () => {
  it('欄の下の1行は消えない問いと安心（いつ・どこで・だれと。大げさでも大丈夫）', () => {
    expect(SCENE_NOTE).toBe('いつ・どこで・だれと。大げさでも大丈夫');
  });

  it('プレースホルダーは具体例で、日替わりに4つの例（仕事・家族・友人・ひとり）を回す。飲み会に寄せない', () => {
    expect(SCENE_EXAMPLES).toHaveLength(4);
    for (const s of [...SCENE_EXAMPLES, SCENE_NOTE]) expect(s).not.toMatch(/飲み会/);
    for (const s of SCENE_EXAMPLES) expect(s.startsWith('例：')).toBe(true);
    const days = [0, 1, 2, 3].map((d) => scenePlaceholder(new Date(2026, 11, 1 + d, 12)));
    expect(new Set(days).size).toBe(4);
    // 同じ日は同じ例（朝と夜で変わらない）
    expect(scenePlaceholder(new Date(2026, 11, 1, 6))).toBe(scenePlaceholder(new Date(2026, 11, 1, 23)));
  });
});
