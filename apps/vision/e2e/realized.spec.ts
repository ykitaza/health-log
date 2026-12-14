import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { byTest, createFakeSyncServer, mcpAspiration, see, setNow, signedInWith } from './helpers';

// 叶った瞬間（#397）：詳細（D1）の「＋ 残す」→ シート（D3）→ 押した瞬間（D3b）→ 先頭に行がある詳細（D1r）。
// Claude が MCP の add_realized_moment で残したものも、同期で届いて詳細と一覧の落款になる

const PHOTO = join(__dirname, '../assets/examples/desk_notes.jpg');

test('「＋ 残す」から日付・一言・写真を残すと、落款が押され（D3b）、詳細の叶った瞬間の先頭と一覧の落款に出る', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'write').click();
  await byTest(page, 'field-text').fill('後輩に聞かれて、図を描きながら落ち着いて説明できている');
  await byTest(page, 'save').click();
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await byTest(page, 'aspiration').first().click();
  await expect(byTest(page, 'moments-empty')).toHaveText('叶ったら、日付と一言をここに残せます');
  await expect(byTest(page, 'detail-print').getByLabel('叶った', { exact: true })).toHaveCount(0);

  // D3：日付は今日が選ばれている。昨日とほかの日も選べる
  await byTest(page, 'realize-open').click();
  await expect(byTest(page, 'realize-sheet')).toBeVisible();
  await expect(see(page, '叶った瞬間を残す')).toBeVisible();
  await expect(byTest(page, 'realize-target')).toHaveText('後輩に聞かれて、図を描きながら落ち着いて…');
  await expect(byTest(page, 'realize-day-2026-11-30')).toHaveAttribute('aria-selected', 'true');
  await byTest(page, 'realize-day-other').click();
  await byTest(page, 'realize-day-2026-11-20').click();
  await expect(byTest(page, 'realize-day-other')).toHaveText('11/20');
  await byTest(page, 'realize-day-2026-11-29').click();
  await byTest(page, 'realize-note').fill('新人さんに図で説明したら、「わかりやすい」と言われた');
  const chooser = page.waitForEvent('filechooser');
  await byTest(page, 'realize-photo-add').click();
  await (await chooser).setFiles(PHOTO);
  await expect(byTest(page, 'realize-photo')).toBeVisible();
  await byTest(page, 'realize-save').click();

  // D3b：大きな落款と「11/29 叶った瞬間を残しました」。1.5秒で詳細に戻る
  await expect(byTest(page, 'seal-pressed')).toBeVisible();
  await expect(byTest(page, 'seal-caption')).toHaveText('11/29 叶った瞬間を残しました');
  await expect(byTest(page, 'seal-pressed')).toHaveCount(0, { timeout: 5_000 });

  // D1r：叶った瞬間の先頭に今の行、写真の右下に落款
  await expect(byTest(page, 'realized-moment')).toHaveCount(1);
  await expect(byTest(page, 'realized-moment').first()).toContainText('11/29');
  await expect(byTest(page, 'realized-moment').first()).toContainText('「わかりやすい」と言われた');
  await expect(byTest(page, 'realized-photo')).toBeVisible();
  await expect(byTest(page, 'detail-print').getByLabel('叶った', { exact: true })).toHaveCount(1);

  // 2つ目（一言なし・今日）は先頭に。押した瞬間は押すと閉じる
  await byTest(page, 'realize-open').click();
  await byTest(page, 'realize-save').click();
  await byTest(page, 'seal-pressed').click();
  await expect(byTest(page, 'seal-pressed')).toHaveCount(0);
  await expect(byTest(page, 'realized-moment')).toHaveCount(2);
  await expect(byTest(page, 'realized-moment').first()).toContainText('11/30');

  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  // 一覧は回数を出さず、落款1つだけ
  await expect(byTest(page, 'aspiration').first().getByLabel('叶った', { exact: true })).toHaveCount(1);
  await expect(byTest(page, 'aspiration').first()).not.toContainText('叶った 2');
});

test('シートは閉じる・暗幕で何も残さずに閉じる', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'write').click();
  await byTest(page, 'field-text').fill('旅先で、その土地の歴史を少し知っていて、いつもの景色がちがって見えている');
  await byTest(page, 'save').click();
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await byTest(page, 'aspiration').first().click();
  await byTest(page, 'realize-open').click();
  await byTest(page, 'realize-note').fill('残さない');
  await byTest(page, 'realize-sheet').getByRole('button', { name: '閉じる' }).click();
  await expect(byTest(page, 'realize-sheet')).toHaveCount(0);
  await expect(byTest(page, 'moments-empty')).toBeVisible();
});

test('Claude が残した叶った瞬間が届くと、その場面のプリントに落款が押され、回数は出さない', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const id = mcpAspiration(server, 1, { text: '職場で新しく知ったことを話したら、「それ詳しく」と頼られている', category: 'work', shortName: '頼られる' });
  mcpAspiration(server, 2, { text: '旅先で、その土地の歴史を少し知っていて、いつもの景色がちがって見えている', category: 'solo' });
  // サーバーの add_realized_moment が書く形（一言は任意）
  server.append([{
    change_id: 'm-1', entity_type: 'realized_moment', entity_id: 'd0000000-0000-4000-8000-000000000001', parent_id: null, op: 'create',
    changed_at: '2026-11-30T00:30:00.000Z', origin: 'mcp', device_id: null,
    fields: { aspiration_id: id, happened_on: '2026-11-30', note: '設計レビューで出した案に、「それ詳しく」と言われた' },
  }]);
  await signedInWith(page, context, server);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  await expect(byTest(page, 'sync-last')).not.toHaveText('まだ');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  // Claude と考えた場面が届いたので、一覧の上に D5 が出る（#399）。2件とも閉じて一覧を見る（e2e/signin.spec.ts と同じ）
  await byTest(page, 'arrived-sheet').getByRole('button', { name: '閉じる' }).click();
  await byTest(page, 'arrived-sheet').getByRole('button', { name: '閉じる' }).click();
  await expect(byTest(page, 'arrived-sheet')).toHaveCount(0);

  await expect(byTest(page, 'aspiration')).toHaveCount(2);
  const realized = byTest(page, 'aspiration').filter({ hasText: '頼られる' });
  await expect(realized.getByLabel('叶った', { exact: true })).toHaveCount(1);
  await expect(byTest(page, 'aspiration-meta').filter({ hasText: '叶った' })).toHaveCount(0);
  const other = byTest(page, 'aspiration').filter({ hasText: '旅先で' });
  await expect(other.getByLabel('叶った', { exact: true })).toHaveCount(0);

  // 詳細（D1）の叶った瞬間に、Claude が残した一言が並ぶ
  await realized.click();
  await expect(byTest(page, 'realized-moment')).toHaveCount(1);
  await expect(byTest(page, 'realized-moment').first()).toContainText('11/30');
  await expect(byTest(page, 'realized-moment').first()).toContainText('設計レビューで出した案に');
});

test('叶った瞬間を押すと、直す（日付・一言・写真）と消す（確かめてから）', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'write').click();
  await byTest(page, 'field-text').fill('後輩に聞かれて、図を描きながら落ち着いて説明できている');
  await byTest(page, 'save').click();
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await byTest(page, 'aspiration').first().click();
  await byTest(page, 'realize-open').click();
  await byTest(page, 'realize-note').fill('図で説明できた');
  const chooser = page.waitForEvent('filechooser');
  await byTest(page, 'realize-photo-add').click();
  await (await chooser).setFiles(PHOTO);
  await expect(byTest(page, 'realize-photo')).toBeVisible();
  await byTest(page, 'realize-save').click();
  await byTest(page, 'seal-pressed').click();

  // 押すと中身と「直す」「消す」
  await byTest(page, 'realized-moment').first().click();
  await expect(byTest(page, 'moment-sheet')).toBeVisible();
  await expect(byTest(page, 'moment-note')).toHaveText('図で説明できた');
  await byTest(page, 'moment-edit').click();
  await expect(see(page, '叶った瞬間を直す')).toBeVisible();
  await expect(byTest(page, 'realize-note')).toHaveValue('図で説明できた');
  await expect(byTest(page, 'realize-photo')).toBeVisible();
  await byTest(page, 'realize-day-2026-11-29').click();
  await byTest(page, 'realize-note').fill('新人さんに図で説明できた');
  await byTest(page, 'realize-photo-remove').click();
  await byTest(page, 'realize-save').click();
  await expect(byTest(page, 'moment-sheet')).toHaveCount(0);
  await expect(byTest(page, 'realized-moment').first()).toContainText('11/29');
  await expect(byTest(page, 'realized-moment').first()).toContainText('新人さんに図で説明できた');
  await expect(byTest(page, 'realized-photo')).toHaveCount(0);

  // 消す：やめると残る。消すと落款も外れる
  await byTest(page, 'realized-moment').first().click();
  await byTest(page, 'moment-delete').click();
  await expect(byTest(page, 'moment-confirm')).toContainText('11/29 の叶った瞬間を消します');
  await byTest(page, 'moment-delete-cancel').click();
  await expect(byTest(page, 'moment-note')).toBeVisible();
  await byTest(page, 'moment-delete').click();
  await byTest(page, 'moment-delete-ok').click();
  await expect(byTest(page, 'moment-sheet')).toHaveCount(0);
  await expect(byTest(page, 'moments-empty')).toBeVisible();
  await expect(byTest(page, 'detail-print').getByLabel('叶った', { exact: true })).toHaveCount(0);
});
