import { expect, Page, test } from '@playwright/test';
import type { FakeSyncServer } from '../test-utils/fakeSyncServer';
import { byTest, createFakeSyncServer, mcpAspiration, see, setNow, signedInWith, uid } from './helpers';

// Claude との往復（#399）：Claude と考える（D4c）で Claude アプリを開き、届いた場面（D5）を選ぶ

/** Claude アプリを開く URL を拾う（web の Linking.openURL は window.open） */
async function catchOpened(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __claudeOpened: string[]; open: typeof window.open };
    w.__claudeOpened = [];
    const original = window.open.bind(window);
    window.open = ((url?: string | URL, ...rest: unknown[]) => {
      const u = String(url ?? '');
      if (u.startsWith('https://claude.ai/') || u.startsWith('https://chatgpt.com/')) { w.__claudeOpened.push(u); return null; }
      return original(url, ...(rest as [string?, string?]));
    }) as typeof window.open;
  });
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __claudeOpened: string[] }).__claudeOpened);
const prompt = (url: string) => decodeURIComponent(url.split('?q=')[1]);

test('はじめて：Claude と考える（D4c）で、今ある場面を読まない頼みの文で Claude を開く', async ({ page }) => {
  await catchOpened(page);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'think').click();
  await expect(byTest(page, 'think-sheet')).toBeVisible();
  await expect(see(page, 'Claude アプリが開きます。一緒に場面を考えて、まとまったらここに届きます')).toBeVisible();
  // 場面が0件なら、渡すものの行は出さない
  await expect(byTest(page, 'think-existing')).toHaveCount(0);
  await byTest(page, 'think-open').click();
  await expect(byTest(page, 'think-sheet')).toHaveCount(0);
  const urls = await opened(page);
  expect(urls).toHaveLength(1);
  expect(urls[0].startsWith('https://claude.ai/new?q=')).toBe(true);
  expect(prompt(urls[0])).toContain('今ある場面は読まずに');
});

test('設定の「使う AI」を ChatGPT にすると、考える（D4c）の文と開く先が ChatGPT になる', async ({ page }) => {
  await catchOpened(page);
  await setNow(page);
  await page.goto('/');
  await expect(byTest(page, 'think')).toHaveText('Claude と考える');
  await byTest(page, 'open-settings').click();
  await expect(byTest(page, 'chat-app-value')).toHaveText('Claude');
  await byTest(page, 'open-chat-app').click();
  await byTest(page, 'chat-app-chatgpt').click();
  await expect(byTest(page, 'chat-app-value')).toHaveText('ChatGPT');
  await expect(byTest(page, 'connector-note')).toContainText('ChatGPT');
  await page.goBack();
  await expect(byTest(page, 'think')).toHaveText('ChatGPT と考える');
  await byTest(page, 'think').click();
  await expect(see(page, 'ChatGPT アプリが開きます。一緒に場面を考えて、まとまったらここに届きます')).toBeVisible();
  await byTest(page, 'think-open').click();
  const urls = await opened(page);
  expect(urls).toHaveLength(1);
  expect(urls[0].startsWith('https://chatgpt.com/?q=')).toBe(true);
  expect(prompt(urls[0])).toContain('ひのめ（vision の MCP コネクタ）');
});

test('Claude と考えた場面が届いたら D5 で選ぶ：この言葉にする／今のままにする（しまってある場面へ）', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const first = '夕飯のときに最近知ったことを話したら、家族が面白がって聞いてくれている';
  const second = '友だちと、最近読んだ本の話で時間を忘れて盛り上がっている';
  mcpAspiration(server, 1, { text: first, category: 'family', shortName: '家族に話す' });
  mcpAspiration(server, 2, { text: second, category: 'friends' });
  await signedInWith(page, context, server);
  // ログインのポップアップの差し替え（signedInWith）の後に足し、Claude の URL だけを拾う
  await catchOpened(page);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  // 設定の上には出さない（一覧が前に来てから出す）
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();

  // 1つ目：届いた言葉だけ（いまの欄はない）
  const sheet = byTest(page, 'arrived-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Claude と考えた場面が届きました');
  await expect(byTest(page, 'arrived-next-text')).toHaveText(first);
  await expect(byTest(page, 'arrived-next-shortName')).toHaveText('家族に話す');
  await expect(byTest(page, 'arrived-current-text')).toHaveCount(0);
  await byTest(page, 'arrived-adopt').click();

  // 2つ目：今のままにすると、消さずにしまってある場面へ
  await expect(byTest(page, 'arrived-next-text')).toHaveText(second);
  await expect(sheet).toContainText('今のままにすると、この場面は「しまってある場面」に入ります');
  await byTest(page, 'arrived-keep').click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);

  await expect(byTest(page, 'aspiration')).toHaveCount(1);
  await expect(see(page, first)).toBeVisible();
  await expect(byTest(page, 'aspiration-meta')).not.toContainText('Claude から届いた');
  await expect(byTest(page, 'hidden-count')).toHaveText('しまってある場面');

  // 選んだことが同期でサーバーに届く（版の status と、出さない）
  await expect.poll(() => server.state('aspiration_version', uid('b', 1))?.fields.status).toBe('adopted');
  await expect.poll(() => server.state('aspiration_version', uid('b', 2))?.fields.status).toBe('kept');
  await expect.poll(() => server.state('aspiration', uid('a', 2))?.fields.hidden).toBe(true);
  expect(server.state('aspiration', uid('a', 2))?.deleted).toBeFalsy();

  // Claude と考える（D4c）：渡すもの「今ある場面」（件数は出さない）。チェックを外すと読まない文で開く。本人の言葉は URL に入れない
  await byTest(page, 'think').click();
  await expect(byTest(page, 'think-existing')).toHaveText('今ある場面');
  await expect(byTest(page, 'think-existing')).toHaveAttribute('aria-checked', 'true');
  await byTest(page, 'think-open').click();
  await byTest(page, 'think').click();
  await byTest(page, 'think-existing').click();
  await byTest(page, 'think-open').click();
  const urls = await opened(page);
  expect(urls).toHaveLength(2);
  expect(prompt(urls[0])).toContain('list_aspirations');
  expect(prompt(urls[1])).toContain('今ある場面は読まずに');
  for (const u of urls) {
    expect(prompt(u)).not.toContain(first);
    expect(prompt(u)).not.toContain('家族に話す');
  }
});

test('閉じた D5 は、アプリを開いているあいだは出し直さない（版はそのまま届いたまま）', async ({ page, context }) => {
  const server = createFakeSyncServer();
  mcpAspiration(server, 1, { text: '後輩に聞かれて、図を描きながら落ち着いて説明できている', category: 'work' });
  await signedInWith(page, context, server);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  await expect(byTest(page, 'arrived-sheet')).toBeVisible();
  await byTest(page, 'arrived-sheet').getByRole('button', { name: '閉じる' }).click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);
  await byTest(page, 'open-settings').click();
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  await expect(byTest(page, 'list-screen')).toBeVisible();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);
  await expect(byTest(page, 'aspiration-meta')).toContainText('Claude から届いた');
  expect(server.state('aspiration_version', uid('b', 1))?.fields.status).toBe('proposed');
});

/** Claude と見直した版（MCP の update_aspiration と同じく、届いた版だけを足す。省いた項目はいまの言葉を写す） */
function mcpReviewed(server: FakeSyncServer, n: number, aspirationId: string, f: { text: string; why: string; shortName: string; note?: string }) {
  const at = '2026-11-29T13:00:00.000Z';
  server.setClock(() => at);
  server.append([{
    change_id: `r-${n}`, entity_type: 'aspiration_version', entity_id: uid('b', 100 + n), parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
    fields: { aspiration_id: aspirationId, kind: 'claude_reviewed', text: f.text, reaction: '', why: f.why, short_name: f.shortName, note: f.note ?? '', status: 'proposed', decided_at: null },
  }]);
  server.setClock(() => new Date().toISOString());
}

test('詳細（D1）：見直した言葉が届いたら D5 でいまと比べて選び、言葉の移り変わりに残る。Claude と見直す（D4）で渡すものを選んで開く', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const before = '職場で新しく知ったことを話したら、「それ詳しく」と頼られている';
  const after = '職場で面白いと思ったことを話したら、「それ詳しく」と聞き返されている';
  const id = mcpAspiration(server, 1, { text: before, category: 'work', shortName: '頼られる', step: '気になった技術記事を1本読む' });
  mcpReviewed(server, 1, id, { text: after, why: '面白いと思ったことを、素直に話したい', shortName: '頼られる', note: '場面が目に浮かぶように' });
  await signedInWith(page, context, server);
  await catchOpened(page);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();

  // 一覧では、Claude と考えた場面の D5 だけを出す
  await expect(byTest(page, 'arrived-sheet')).toContainText('Claude と考えた場面が届きました');
  await byTest(page, 'arrived-adopt').click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);

  // 詳細を開くと、見直した版の D5（いま／見直した言葉。変わった欄だけ）
  await byTest(page, 'aspiration').click();
  await expect(byTest(page, 'aspiration-screen')).toBeVisible();
  const sheet = byTest(page, 'arrived-sheet');
  await expect(sheet).toContainText('見直した言葉が届きました');
  await expect(byTest(page, 'arrived-current-text')).toHaveText(before);
  await expect(byTest(page, 'arrived-next-text')).toHaveText(after);
  await expect(byTest(page, 'arrived-current-why')).toHaveText('（なし）');
  await expect(byTest(page, 'arrived-next-why')).toHaveText('面白いと思ったことを、素直に話したい');
  await expect(byTest(page, 'arrived-row-shortName')).toHaveCount(0);
  await expect(byTest(page, 'arrived-note')).toContainText('場面が目に浮かぶように');
  await byTest(page, 'arrived-adopt').click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);

  // 場面の言葉が変わり、言葉の移り変わりに残る
  await expect(byTest(page, 'detail-text')).toHaveText(after);
  await expect(byTest(page, 'history')).toHaveText('11/30 Claude と考えた → 11/30 Claude と見直した');
  await byTest(page, 'word-history-toggle').click();
  await expect(byTest(page, 'word-history-item')).toHaveCount(2);
  await expect.poll(() => server.state('aspiration', id)?.fields.text).toBe(after);
  await expect.poll(() => server.state('aspiration_version', uid('b', 101))?.fields.status).toBe('adopted');

  // Claude と見直す（D4）：中身のあるものだけを行に出す（叶った瞬間は0件なので出さない）。外したものは頼みの文に入れない
  await byTest(page, 'review').click();
  await expect(byTest(page, 'review-sheet')).toBeVisible();
  await expect(see(page, 'Claude アプリが開きます。話し終えたら、見直した言葉がここに届きます')).toBeVisible();
  await expect(byTest(page, 'review-part-words')).toBeVisible();
  await expect(byTest(page, 'review-part-why')).toBeVisible();
  await expect(byTest(page, 'review-part-steps')).toBeVisible();
  await expect(byTest(page, 'review-part-moments')).toHaveCount(0);
  await byTest(page, 'review-part-steps').click();
  await expect(byTest(page, 'review-part-steps')).toHaveAttribute('aria-checked', 'false');
  await byTest(page, 'review-open').click();
  await expect(byTest(page, 'review-sheet')).toHaveCount(0);
  const urls = await opened(page);
  expect(urls).toHaveLength(1);
  const text = prompt(urls[0]);
  expect(text).toContain(`場面 ${id} を一緒に見直してください`);
  expect(text).toContain('get_aspiration（include: words, why）で 場面の言葉・なぜ だけを読んでください');
  expect(text).not.toContain(after);
  expect(text).not.toContain('素直に話したい');
});

test('詳細（D1）：見直したそのときの自分とすることが届いたら、いまと並べて選び、すること（と最初の一歩）が変わる', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const text = '友だちに、最近読んだ本の話をして面白がられている';
  const id = mcpAspiration(server, 1, { text, category: 'friends', shortName: '本の話' });
  const at = '2026-11-29T13:00:00.000Z';
  server.setClock(() => at);
  server.append([
    { change_id: 'p-1', entity_type: 'practice', entity_id: uid('c', 201), parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
      fields: { aspiration_id: id, text: '月に2冊読む', sort_order: 0 } },
    { change_id: 'v-2', entity_type: 'aspiration_version', entity_id: uid('b', 102), parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
      fields: { aspiration_id: id, kind: 'claude_reviewed', text, reaction: '', why: '', short_name: '本の話', self_image: '読んだ本を、自分の言葉で話せる', note: '', status: 'proposed', decided_at: null,
        practices: [{ text: '月に2冊読む', first_step: { text: '読みたい本を1冊選ぶ', minutes: 5, target_kind: 'none' } }, { text: '読んだら3行メモを残す' }] } },
  ]);
  server.setClock(() => new Date().toISOString());
  await signedInWith(page, context, server);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  await byTest(page, 'arrived-adopt').click();

  await byTest(page, 'aspiration').click();
  await expect(byTest(page, 'arrived-sheet')).toContainText('見直した言葉が届きました');
  await expect(byTest(page, 'arrived-current-selfImage')).toHaveText('（なし）');
  await expect(byTest(page, 'arrived-next-selfImage')).toHaveText('読んだ本を、自分の言葉で話せる');
  await expect(byTest(page, 'arrived-current-practices')).toContainText('月に2冊読む');
  await expect(byTest(page, 'arrived-next-practices')).toContainText('最初の一歩：読みたい本を1冊選ぶ');
  await expect(byTest(page, 'arrived-next-practices')).toContainText('読んだら3行メモを残す');
  await byTest(page, 'arrived-adopt').click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);

  await expect(byTest(page, 'detail-self-image')).toHaveText('読んだ本を、自分の言葉で話せる');
  await expect(byTest(page, 'practice')).toHaveCount(2);
  await expect(byTest(page, 'practice').first()).toContainText('読みたい本を1冊選ぶ');
  await expect.poll(() => server.state('aspiration', id)?.fields.self_image).toBe('読んだ本を、自分の言葉で話せる');
  // 文が同じすることは残す（ID はそのまま）
  await expect.poll(() => server.state('practice', uid('c', 201))?.deleted).toBe(false);
});
