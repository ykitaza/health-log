import { expect, test } from '@playwright/test';
import { byTest, createFakeSyncServer, goTab, mcpExpression, setNow, signedInWith } from './helpers';

// 手札の札の表現（明朝）が、かなの途中で折り返さない（360px）。1 行に入る長さなら、札の幅に合わせて小さくして 1 行にする
const SHOTS = process.env.SHOTS_DIR;

test('手札の札：1 行に入る表現は 1 行のまま、入らない表現は元の大きさで折り返す', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const hand = (n: number, text: string) => mcpExpression(server, n, { text, scene: '', place: 'hand', created: '2026-11-10T03:00:00.000Z' });
  hand(1, '身につまされる');
  hand(2, '気に病むことはない');
  hand(3, '腑に落ちる');
  await page.setViewportSize({ width: 360, height: 800 });
  await signedInWith(page, context, server);
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'home-screen')).toBeVisible();
  await goTab(page, 'hand');
  const card = (text: string) => byTest(page, 'hand-card').filter({ hasText: text }).getByText(text, { exact: true });
  const metrics = async (text: string) => card(text).evaluate((el) => ({ h: el.getBoundingClientRect().height, size: parseFloat(getComputedStyle(el).fontSize) }));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hand-360.png` });

  // 1 行（行の高さ 30）に収まり、字は 20 から 16 までの間
  const fit = await metrics('身につまされる');
  expect(fit.h).toBeLessThanOrEqual(30);
  expect(fit.size).toBeGreaterThanOrEqual(16);
  // 1 行に入る表現は、そのまま 20
  expect((await metrics('腑に落ちる')).size).toBe(20);
  // 16 でも入らない表現は、小さくせず 20 のまま折り返す
  const long = await metrics('気に病むことはない');
  expect(long.size).toBe(20);
  expect(long.h).toBeGreaterThan(30);
});
