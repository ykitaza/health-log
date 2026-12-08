import { expect, test } from '@playwright/test';
import { byTest, see, setNow } from './helpers';

// はじめて（D0）：場面が0件のときの画面

test('場面が0件なら、空のプリントと「自分で書く」「Claude と考える」、例のプリント3枚を出す', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await expect(byTest(page, 'first-screen')).toBeVisible();
  await expect(see(page, 'ひのめ')).toBeVisible();
  await expect(byTest(page, 'empty-print')).toContainText('最初の場面を書いてみましょう');
  await expect(byTest(page, 'write')).toHaveText('自分で書く');
  await expect(byTest(page, 'think')).toHaveText('Claude と考える');
  await expect(see(page, 'たとえば')).toBeVisible();
  for (const key of ['morning_walk', 'reading_book', 'desk_notes']) await expect(byTest(page, `example-${key}`)).toBeVisible();
  await expect(byTest(page, 'example-morning_walk')).toContainText('川沿いを歩いている');

  // 例のプリントから書く画面へ（中身は #396）。閉じると戻る
  await byTest(page, 'example-reading_book').click();
  await expect(byTest(page, 'write-screen')).toBeVisible();
  await page.getByRole('button', { name: '閉じる' }).filter({ visible: true }).click();
  await expect(byTest(page, 'first-screen')).toBeVisible();
});

test('歯車から設定を開く。ログインしていなければログインのボタンを出す', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await expect(byTest(page, 'settings-screen')).toBeVisible();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしていません');
  await expect(byTest(page, 'signin')).toHaveText('パスキーでログイン');
});
