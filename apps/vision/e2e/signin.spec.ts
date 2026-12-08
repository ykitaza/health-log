import { expect, test } from '@playwright/test';
import { byTest, createFakeSyncServer, mcpAspiration, see, setNow, signedInWith } from './helpers';
import { fakeCognito, fakeLoginPopup } from './login';

// ログイン（偽の Cognito。本物には当てない）と、同期で Claude と考えた場面が届く流れ

test('ログインに失敗したら案内を出す', async ({ page, context }) => {
  await fakeCognito(context, { status: 400, body: { error: 'invalid_grant' } });
  await fakeLoginPopup(page, { code: 'bad' });
  await setNow(page);
  await page.goto('/settings');
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'signin-error')).toHaveText('ログインできませんでした。もう一度ログインしてください。');
  await expect(byTest(page, 'signin')).toHaveText('もう一度ログイン');
});

test('ログインすると同期し、Claude と考えた場面が一覧に並ぶ（写真なしのプリント）', async ({ page, context }) => {
  const server = createFakeSyncServer();
  mcpAspiration(server, 1, { text: '職場で新しく知ったことを話したら、「それ詳しく」と頼られている', category: 'work', shortName: '頼られる', step: '気になった技術記事を1本読む' });
  mcpAspiration(server, 2, { text: '旅先で、その土地の歴史を少し知っていて、いつもの景色がちがって見えている', category: 'solo' });
  await signedInWith(page, context, server);
  await setNow(page);
  await page.goto('/');
  await expect(byTest(page, 'first-screen')).toBeVisible();

  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  // 送っていない変更などは「詳しく」の中（v6）
  await byTest(page, 'settings-details').click();
  await expect(byTest(page, 'sync-pending')).toHaveText('0件');
  await expect(byTest(page, 'sync-last')).not.toHaveText('まだ');

  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  await expect(byTest(page, 'list-screen')).toBeVisible();
  // Claude と考えた場面が届いたので、一覧の上に D5 が出る（#399。e2e/claude.spec.ts）。ここでは閉じて一覧を見る
  await byTest(page, 'arrived-sheet').getByRole('button', { name: '閉じる' }).click();
  await byTest(page, 'arrived-sheet').getByRole('button', { name: '閉じる' }).click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);
  await expect(byTest(page, 'aspiration')).toHaveCount(2);
  await expect(byTest(page, 'balance')).toHaveCount(0);
  await expect(see(page, '職場で新しく知ったことを話したら、「それ詳しく」と頼られている')).toBeVisible();
  // 写真なしのプリントに短い名前（空なら場面の文の冒頭）
  await expect(byTest(page, 'print-fallback').filter({ hasText: '頼られる' })).toBeVisible();
  await expect(byTest(page, 'aspiration-meta').first()).toContainText('Claude から届いた');
});
