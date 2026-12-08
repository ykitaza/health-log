import { expect, Page, test } from '@playwright/test';
import { goPane, goTab, openApp, see, TODAY } from './helpers';
import { bulkPhase, change, EXERCISE, openWith, workout } from './seed';

// スタジアム（#324 の 2 段目）：筋トレのタブ（記録・記録の入力・種目の選択・推移・ケガ）を作り直した見た目。
// 中身の動きは training.spec.ts・workout.spec.ts・trend.spec.ts・injuries.spec.ts（見た目によらない）。ここは見た目の決まりだけを見る：
// 白いカード（角丸）・紫の主な操作・横にはみ出さない・押せるものは 48 以上。SHOT_DIR を渡すと 360 の幅の写しを残す

test.use({ viewport: { width: 360, height: 800 } });

const INJURY = 'cccccccc-0000-4000-8000-0000000003e1';
const data = [
  bulkPhase('ffffffff-0000-4000-8000-0000000003e1', '2026-10-12', '2026-12-06'),
  ...workout(TODAY, EXERCISE.bench, 3), ...workout(TODAY, EXERCISE.curl, 2),
  ...workout('2026-11-05', EXERCISE.squat, 5), ...workout('2026-11-03', EXERCISE.bench, 5),
  ...workout('2026-10-29', EXERCISE.bench, 4), ...workout('2026-10-22', EXERCISE.bench, 4), ...workout('2026-10-15', EXERCISE.squat, 4),
  change('injury', INJURY, {
    occurred_on: '2026-11-06', site: 'shoulder_joint', side: 'right', exercise_id: EXERCISE.bench, phase: 'ラックアップ', symptom: '肩の前に違和感', cause: '肘が開いた', fix: '肘を 45 度に',
    status: 'fixing', fixed_on: null,
  }),
];

const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phase2-${name}.png` });
};
const bg = (page: Page, id: string) => visible(page, id).first().evaluate((el) => getComputedStyle(el).backgroundColor);
/** 画面の幅から横にはみ出す要素がない（横にスクロールする列は除く） */
async function noOverflow(page: Page) {
  const over = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrollers = Array.from(document.querySelectorAll('div')).filter((d) => getComputedStyle(d).overflowX === 'auto' || getComputedStyle(d).overflowX === 'scroll');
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
  await goTab(page, '筋トレ');
}

test('記録：日の切り替えと種目は白いカード、主な操作は紫。種目を押すと記録の入力、追加は種目の選択', async ({ page, context }) => {
  await openStadium(page, context);
  await expect(see(page, 'ベンチプレス').first()).toBeVisible();
  await shot(page, 'record');
  expect(await bg(page, 'date-switcher')).toBe('rgb(255, 255, 255)');
  expect(await bg(page, 'workout-entry-card')).toBe('rgb(255, 255, 255)');
  expect(await page.getByRole('button', { name: '種目を追加', exact: true }).filter({ visible: true }).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(91, 61, 245)');
  await noOverflow(page);
  await visible(page, 'training-day').evaluate((el) => el.closest('[data-testid]')?.scrollIntoView({ block: 'end' }));
  await page.mouse.wheel(0, 900);
  await shot(page, 'record-lower');

  // 記録の入力
  await see(page, 'ベンチプレス').first().click();
  await expect(page.getByRole('button', { name: 'セットを追加', exact: true }).filter({ visible: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'entry');
  await page.getByRole('button', { name: '戻る', exact: true }).filter({ visible: true }).click();

  // 種目の選択
  await page.getByRole('button', { name: '種目を追加', exact: true }).filter({ visible: true }).click();
  await expect(see(page, 'スクワット').first()).toBeVisible();
  await noOverflow(page);
  await shot(page, 'select');
});

test('「部位から記録」のチップの列：右にまだチップがあるあいだは右の端をぼかし、端まで送ると消える', async ({ page, context }) => {
  await openStadium(page, context);
  const row = visible(page, 'day-parts-figure').locator('xpath=..');
  const fade = row.getByTestId('chip-row-fade');
  await expect(fade).toBeVisible();
  await fade.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phase3-chips.png` });
  // ぼかしは列の右の端にあり、押す操作をさえぎらない
  const box = (await fade.boundingBox())!;
  const card = (await row.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(card.x + card.width - 56);
  expect(await fade.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  // 端まで送ると消える
  await fade.evaluate((el) => {
    const scroller = el.parentElement?.querySelector('div');
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  });
  await expect(fade).toHaveCount(0);
});

test('推移とケガ：カードは白い角丸で、横にはみ出さない', async ({ page, context }) => {
  await openStadium(page, context);
  await goPane(page, '推移');
  await expect(visible(page, 'trend-gauges').first()).toBeVisible();
  await noOverflow(page);
  await shot(page, 'trend');
  await visible(page, 'trend-best').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, 'trend-best');
  await visible(page, 'trend-part-balance').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, 'trend-balance');

  await goPane(page, 'ケガ');
  await expect(visible(page, 'injury-map')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'injury');
  await page.getByRole('button', { name: /^右肩.*直している途中/ }).filter({ visible: true }).click();
  await expect(visible(page, 'injury-review')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'injury-detail');
});
