import { chatLabels, isChatApp, MAX_URL_LENGTH, openFailedMessage, openReview, openThink, reviewPromptText, reviewUrl, thinkPromptText, thinkUrl } from '../chat';

const ID = '11111111-1111-4111-8111-111111111111';

describe('Claude と考える', () => {
  it('https の claude.ai を、決まった頼みの文で開く（本人の言葉は入れない）', () => {
    const url = thinkUrl();
    expect(url.startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    expect(decodeURIComponent(url.split('?q=')[1])).toBe(thinkPromptText());
    expect(thinkPromptText()).toContain('list_aspirations');
    expect(thinkPromptText(false)).not.toContain('list_aspirations');
    expect(decodeURIComponent(thinkUrl(false).split('?q=')[1])).toBe(thinkPromptText(false));
  });

  it('開けなければ false', async () => {
    expect(await openThink(async () => { throw new Error('x'); })).toBe(false);
    expect(await openThink(async () => undefined)).toBe(true);
  });

  it('チェックを外したら、今ある場面を読まない文で開く', async () => {
    const opened: string[] = [];
    await openThink(async (u) => { opened.push(u); }, false);
    expect(decodeURIComponent(opened[0].split('?q=')[1])).toBe(thinkPromptText(false));
  });
});

describe('Claude と見直す', () => {
  it('場面の ID と、選んだものの名前だけを入れる（get_aspiration の include と同じ並び）', () => {
    const text = reviewPromptText(ID, ['moments', 'words']);
    expect(text).toContain(`場面 ${ID} を一緒に見直してください`);
    expect(text).toContain('get_aspiration（include: words, moments）で 場面の言葉・叶った瞬間 だけを読んでください');
    expect(text).toContain('update_aspiration');
    expect(text).not.toContain('なぜ');
    const all = reviewPromptText(ID, ['words', 'why', 'steps', 'moments']);
    expect(all).toContain('include: words, why, steps, moments');
  });

  it('URL は 2,000 文字に収まり、文をそのまま入れる', () => {
    const url = reviewUrl(ID, ['words', 'why', 'steps', 'moments']);
    expect(url.startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    expect(decodeURIComponent(url.split('?q=')[1])).toBe(reviewPromptText(ID, ['words', 'why', 'steps', 'moments']));
  });

  it('UUID でない ID・何も選んでいないときは作らない（URL に余計な文字を入れない）', () => {
    expect(() => reviewPromptText('職場で頼られる', ['words'])).toThrow();
    expect(() => reviewPromptText(ID, [])).toThrow();
  });

  it('開けなければ false', async () => {
    expect(await openReview(ID, ['words'], async () => { throw new Error('x'); })).toBe(false);
    const opened: string[] = [];
    expect(await openReview(ID, ['words'], async (u) => { opened.push(u); })).toBe(true);
    expect(opened).toEqual([reviewUrl(ID, ['words'])]);
  });
});

describe('使う AI（Claude・ChatGPT）', () => {
  it('ChatGPT なら chatgpt.com を、同じ頼みの文で開く（文に AI の名前を入れない）', () => {
    const think = thinkUrl(true, 'chatgpt');
    expect(think.startsWith('https://chatgpt.com/?q=')).toBe(true);
    expect(decodeURIComponent(think.split('?q=')[1])).toBe(thinkPromptText());
    const review = reviewUrl(ID, ['words', 'why', 'steps', 'moments'], 'chatgpt');
    expect(review.startsWith('https://chatgpt.com/?q=')).toBe(true);
    expect(review.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    for (const text of [thinkPromptText(), thinkPromptText(false), reviewPromptText(ID, ['words'])]) {
      expect(text).not.toMatch(/Claude|ChatGPT/);
    }
  });

  it('既定は Claude（前と同じ URL）', () => {
    expect(thinkUrl()).toBe(thinkUrl(true, 'claude'));
    expect(reviewUrl(ID, ['words'])).toBe(reviewUrl(ID, ['words'], 'claude'));
  });

  it('選んだ AI で開く', async () => {
    const opened: string[] = [];
    await openThink(async (u) => { opened.push(u); }, true, 'chatgpt');
    await openReview(ID, ['words'], async (u) => { opened.push(u); }, 'chatgpt');
    expect(opened.every((u) => u.startsWith('https://chatgpt.com/?q='))).toBe(true);
  });

  it('ボタン・シートの文は AI の名前で作る（Claude のときは前と同じ文）', () => {
    expect(chatLabels('claude')).toMatchObject({
      think: 'Claude と考える', review: 'Claude と見直す', open: 'Claude で開く', openA11y: 'Claude で開く（外のアプリ）', pass: 'Claude に渡すもの',
      thinkNote: 'Claude アプリが開きます。一緒に場面を考えて、まとまったらここに届きます',
      reviewNote: 'Claude アプリが開きます。話し終えたら、見直した言葉がここに届きます',
      failed: 'Claude を開けませんでした。ブラウザで開けるか確かめてください。',
    });
    expect(chatLabels('chatgpt')).toMatchObject({ think: 'ChatGPT と考える', review: 'ChatGPT と見直す', open: 'ChatGPT で開く' });
    expect(openFailedMessage('chatgpt')).toBe('ChatGPT を開けませんでした。ブラウザで開けるか確かめてください。');
  });

  it('知らない値は AI と見なさない', () => {
    expect(isChatApp('chatgpt')).toBe(true);
    expect(isChatApp('gemini')).toBe(false);
    expect(isChatApp(null)).toBe(false);
  });
});
