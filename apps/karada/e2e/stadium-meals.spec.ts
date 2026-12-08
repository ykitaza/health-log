import { expect, Page, test } from '@playwright/test';
import { button, goTab, openApp, TODAY } from './helpers';
import { change, openWith } from './seed';

// スタジアム（#324 の 3 段目）：食事のタブ（計器・スコア・区分の行・長押しで移す）、食事の 1 件、新しく記録、食事の目標を作り直した見た目。
// 中身の動きは meals.spec.ts・meal-move.spec.ts・meal-score.spec.ts（見た目によらない）。ここは見た目の決まりだけを見る：
// 白いカード・紫の主な操作・横にはみ出さない・持ち上げた行と受け皿とメニューが崩れない。SHOT_DIR を渡すと 360 の幅の写しを残す

test.use({ viewport: { width: 360, height: 800 } });

const NONE = { sv_staple: 0, sv_side: 0, sv_main: 0, sv_dairy: 0, sv_fruit: 0, fiber_g: 0, salt_g: 0, alcohol_g: 0, is_snack_or_sweet_drink: false };
const meal = (id: string, date: string, slot: string, description: string) =>
  change('meal', id, { date, slot, time: null, description, source: 'photo', basis: '写真から推定' });
const item = (mealId: string, id: string, order: number, f: Record<string, unknown>) =>
  ({ ...change('meal_item', id, { confidence: 'medium', sort_order: order, ...NONE, ...f }), parent_id: mealId });
const B = 'aaaaaaaa-0000-4000-8000-0000000004b1';
const L = 'aaaaaaaa-0000-4000-8000-0000000004c1';
const Y = 'aaaaaaaa-0000-4000-8000-0000000004a1';
const data = [
  change('nutrition_goal', 'current', {
    policy: 'maintain', body_weight_kg: 70, protein_per_kg: 2, eating_style: null, target_weight_kg: null,
    targets: { training_day: { kcal: 2400, fat_g: 60, carbs_g: 300 }, rest_day: { kcal: 2000, fat_g: 55, carbs_g: 250 } },
  }),
  meal(Y, '2026-11-07', 'dinner', 'ラーメン'),
  item(Y, 'ramen4', 0, { name: 'ラーメン', amount: 1, unit: '杯', kcal: 900, protein_g: 30, fat_g: 35, carbs_g: 110, sv_staple: 2, sv_side: 1, sv_main: 1, fiber_g: 4, salt_g: 6 }),
  meal(B, TODAY, 'breakfast', 'ヨーグルトとバナナ'),
  item(B, 'yogurt4', 0, { name: 'ヨーグルト', amount: 100, unit: 'g', kcal: 160, protein_g: 9, fat_g: 3, carbs_g: 12, sv_dairy: 1, salt_g: 0.1 }),
  item(B, 'banana4', 1, { name: 'バナナ', amount: 1, unit: '個', kcal: 90, protein_g: 1, fat_g: 0.2, carbs_g: 22, sv_fruit: 1, fiber_g: 1.1 }),
  meal(L, TODAY, 'lunch', '鮭定食'),
  item(L, 'rice4', 0, { name: '白米', amount: 200, unit: 'g', kcal: 312, protein_g: 5, fat_g: 0.6, carbs_g: 74, sv_staple: 1.5, fiber_g: 0.6 }),
  item(L, 'salmon4', 1, { name: '鮭', amount: 80, unit: 'g', kcal: 160, protein_g: 18, fat_g: 9, carbs_g: 0, sv_main: 2, salt_g: 1.2 }),
];

const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phase3-${name}.png` });
};
const bg = (page: Page, id: string) => visible(page, id).first().evaluate((el) => getComputedStyle(el).backgroundColor);
const WHITE = 'rgb(255, 255, 255)';
const ACCENT = 'rgb(91, 61, 245)';

/** 画面の幅から横にはみ出す要素がない（横にスクロールする列の中は除く） */
async function noOverflow(page: Page) {
  const over = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrollers = Array.from(document.querySelectorAll('div')).filter((d) => ['auto', 'scroll'].includes(getComputedStyle(d).overflowX));
    return Array.from(document.querySelectorAll('div')).filter((d) => {
      const r = d.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(d).visibility === 'hidden') return false;
      if (scrollers.some((s) => s !== d && s.contains(d))) return false;
      return r.right > w + 1 || r.left < -1;
    }).map((d) => d.getAttribute('data-testid') ?? d.textContent?.slice(0, 20)).slice(0, 5);
  });
  expect(over).toEqual([]);
}

async function openStadium(page: Page, context: Parameters<typeof openWith>[1]) {
  await openWith(page, context, data);
  await page.evaluate(() => localStorage.setItem('appearance.look', 'stadium'));
  await openApp(page);
  await goTab(page, '食事');
}

/** 行を長押しする（マウスを押したまま、持ち上がるまで待つ） */
async function press(page: Page, name: string) {
  await button(page, name).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(100);
  const box = (await button(page, name).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  return box;
}

test('食事のタブ：計器とスコアと食事の行は白いカード、横にはみ出さない', async ({ page, context }) => {
  await openStadium(page, context);
  await expect(visible(page, 'meal-score')).toBeVisible();
  await shot(page, 'meals');
  expect(await bg(page, 'meal-fuel')).toBe(WHITE);
  expect(await bg(page, 'meal-score-card')).toBe(WHITE);
  expect(await page.getByTestId(`meal-row-${B}`).filter({ visible: true }).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(WHITE);
  expect(await visible(page, 'meal-add').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(ACCENT);
  await noOverflow(page);
  await visible(page, 'meal-score').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, 'meals-score');
  await visible(page, 'meal-slot-lunch').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, 'meals-slots');
});

test('長押しで移す：持ち上げた行・受け皿・メニューが崩れない（スタジアム）', async ({ page, context }) => {
  await openStadium(page, context);
  // ドラッグ：昼食の行を間食の上へ。受け皿が出て、離すと移る
  const from = await press(page, '鮭定食を開く');
  const to = (await visible(page, 'meal-slot-snack').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 12 });
  const target = visible(page, 'meal-slot-snack').getByTestId('meal-drop-target');
  await expect(target).toBeVisible();
  // 受け皿は紫の枠（スタジアムの主な色）で、区分の幅に収まる
  expect(await target.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(ACCENT);
  const zone = (await target.boundingBox())!;
  expect(zone.x).toBeGreaterThanOrEqual(0);
  expect(zone.x + zone.width).toBeLessThanOrEqual(360.5);
  await shot(page, 'move-lifted');
  await page.mouse.up();
  await expect(visible(page, 'meal-slot-snack').getByRole('button', { name: '鮭定食を開く' })).toBeVisible();
  await expect(visible(page, 'meal-moved-notice')).toContainText('「鮭定食」を間食へ移しました');
  await shot(page, 'move-moved');

  // メニュー：動かさずに離す
  await press(page, 'ヨーグルトとバナナを開く');
  await page.mouse.up();
  await expect(visible(page, 'meal-move-sheet')).toBeVisible();
  await expect(button(page, '昼食へ移す')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'move-menu');
  await button(page, '開いて直す').click();

  // 食事の 1 件
  await expect(button(page, 'この食事を消す')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'detail');
});

test('新しく記録と食事の目標も、横にはみ出さない', async ({ page, context }) => {
  await openStadium(page, context);
  await button(page, '夕食を記録').click();
  await expect(visible(page, 'meal-add-sheet').or(page.getByRole('button', { name: '品目を入力', exact: true }).filter({ visible: true })).first()).toBeVisible();
  await shot(page, 'add-sheet');
  await button(page, '品目を入力').click();
  await expect(page.getByRole('textbox', { name: '品目1の品名', exact: true }).filter({ visible: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'new');
  await button(page, '戻る').click();

  await page.getByRole('button', { name: '食事の目標を見る・決める', exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: '目標', exact: true }).filter({ visible: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'goal');
});
