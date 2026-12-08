import { expect, Page, test } from '@playwright/test';
import { button, goPane, goTab, openApp, openBody, openSettings, TODAY } from './helpers';
import { change, openWith } from './seed';

// スタジアム（#324 の 4 段目）：からだのタブ、体重の推移、体調の推移（睡眠・心拍・歩数）、Health Connect の画面、
// 食事の推移（週）と「いつもの として保存」のつまみを作り直した見た目。中身の動きは body.spec.ts・health-connect.spec.ts・meals.spec.ts。
// ここは見た目の決まりだけを見る：白いカード・横にはみ出さない・押せるものは 48 以上。SHOT_DIR を渡すと 360 の幅の写しを残す

test.use({ viewport: { width: 360, height: 800 } });

const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const data = [
  ...days.map((date, i) => change('body_record', `bbbbbbbb-0000-4000-8000-00000000050${i}`, {
    date, measured_at: `${date}T07:00:00+09:00`, weight_kg: 74 + i * 0.2, body_fat_pct: 16 - i * 0.1, source: 'manual',
  })),
  ...days.map((date, i) => change('sleep_session', `aaaa0000-0000-4000-8000-00000000050${i}`, {
    date, start_at: `${date}T00:${String(10 + i * 5).padStart(2, '0')}:00+09:00`, end_at: `${date}T07:00:00+09:00`, asleep_min: 380 + i * 10, awake_min: 0, source: 'health_connect',
  })),
  ...days.map((date, i) => change('heart_rate_day', `cccccccc-0000-4000-8000-00000000050${i}`, {
    date, resting_bpm: 58 + (i % 3), avg_bpm: 72, min_bpm: 55, max_bpm: 130, samples: 100,
  })),
  ...days.map((date, i) => change('step_day', `dddd0000-0000-4000-8000-00000000050${i}`, { date, steps: 6000 + i * 700 })),
  change('meal', 'aaaaaaaa-0000-4000-8000-0000000005b1', { date: TODAY, slot: 'lunch', time: '12:00', description: '定食', source: 'text' }),
  { ...change('meal_item', 'aaaaaaaa-0000-4000-8000-0000000005b1-i1', { name: '定食', amount: 1, unit: '個', kcal: 800, protein_g: 40, fat_g: 20, carbs_g: 100, confidence: 'high', sort_order: 0 }), parent_id: 'aaaaaaaa-0000-4000-8000-0000000005b1' },
];

const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phase4-${name}.png` });
};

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
}

test('からだのタブ：体重のカードと体調の行は白いカード、横にはみ出さない。推移と Health Connect も', async ({ page, context }) => {
  await openStadium(page, context);
  await openBody(page);
  await expect(visible(page, 'body-weight')).toBeVisible();
  await shot(page, 'body');
  await noOverflow(page);
  await visible(page, 'sleep-day').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(page, 'body-health');
  // 体調の行は押せる大きさ
  for (const id of ['sleep-day', 'heart-day', 'steps-day']) expect((await visible(page, id).boundingBox())!.height).toBeGreaterThanOrEqual(48);

  // 体重の推移
  await goPane(page, '推移');
  await expect(visible(page, 'body-trend-card').or(page.getByText('体重').first())).toBeVisible();
  await noOverflow(page);
  await shot(page, 'body-trend');
  await goPane(page, '今日');

  // 体調の推移（睡眠・心拍・歩数）
  for (const [name, file] of [['睡眠の推移を見る', 'sleep'], ['安静時心拍の推移を見る', 'heart'], ['歩数の推移を見る', 'steps']] as const) {
    await page.getByRole('button', { name }).filter({ visible: true }).first().click();
    await expect(button(page, '戻る')).toBeVisible();
    await page.waitForTimeout(300);
    await noOverflow(page);
    await shot(page, `trend-${file}`);
    await button(page, '戻る').click();
  }
});

test('Health Connect の画面、食事の推移（週）、「いつもの として保存」のつまみ', async ({ page, context }) => {
  await openStadium(page, context);
  await openSettings(page);
  await page.getByRole('button', { name: /^Health Connect/ }).filter({ visible: true }).first().click();
  await expect(visible(page, 'hc-unsupported')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'health-connect');
  await button(page, '戻る').click();
  await button(page, '戻る').click();

  await goTab(page, '食事');
  await goPane(page, '推移');
  await expect(visible(page, 'meals-week')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'meal-week');
  await visible(page, 'weekly-average-kcal').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(page, 'meal-week-lower');

  // いつもの として保存：オンにするとつまみは白、溝は紫
  await goPane(page, '記録');
  await button(page, '夕食を記録').click();
  await button(page, '品目を入力').click();
  const sw = page.getByRole('switch', { name: 'いつものとして保存' }).filter({ visible: true });
  await sw.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(page, 'template-off');
  await sw.click();
  await expect(page.getByRole('textbox', { name: 'いつものの名前', exact: true }).filter({ visible: true })).toBeVisible();
  await shot(page, 'template-on');
});

// 4 段目の続き：グラフを押した札（一段上の面のタイル・紫のリンク）と、言葉の途中で折れないよう塊で折り返す文。写しは phase4b-
const shotB = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phase4b-${name}.png` });
};
/** その文字の塊が 1 行に収まっている（塊の途中で折れていない） */
const oneLine = async (page: Page, text: string) => {
  const box = (await page.getByText(text, { exact: true }).filter({ visible: true }).first().boundingBox())!;
  expect(box.height).toBeLessThan(26);
};
const INPUT = 'rgb(232, 234, 240)';

test('グラフの札は一段上の面のタイルでリンクは紫。補足と説明の文は塊ごとに折り返す', async ({ page, context }) => {
  await openStadium(page, context);
  await openBody(page);
  // 心拍の補足は括弧の前で折れる（「（55〜130）」は 1 つの塊）
  await visible(page, 'heart-day').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await oneLine(page, '（55〜130）');
  await shotB(page, 'body-health');

  // 睡眠の推移：札と「…の朝まで」
  await page.getByRole('button', { name: '睡眠の推移を見る' }).filter({ visible: true }).first().click();
  await oneLine(page, '11月8日（日）の朝まで');
  await page.getByRole('button', { name: /^11月4日（水） / }).filter({ visible: true }).click();
  const detail = visible(page, 'sleep-chart-detail');
  await expect(detail).toBeVisible();
  const card = detail.locator('> div').first();
  expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(INPUT);
  expect(await card.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px');
  expect(await visible(page, 'sleep-chart-detail-link').getByText('この日のからだを見る').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(91, 61, 245)');
  await noOverflow(page);
  await detail.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await shotB(page, 'sleep-select');
  await button(page, '戻る').click();

  // Health Connect の注
  await openSettings(page);
  await page.getByRole('button', { name: /^Health Connect/ }).filter({ visible: true }).first().click();
  await oneLine(page, '手で入れた値を出します。');
  await shotB(page, 'health-connect');
  await button(page, '戻る').click();
  await button(page, '戻る').click();

  // 食事の推移（週）：札・週の平均の説明・PFC の 1 日の平均（12px）
  await goTab(page, '食事');
  await goPane(page, '推移');
  await page.getByRole('button', { name: '11月8日（日） 800 kcal', exact: true }).filter({ visible: true }).click();
  await expect(visible(page, 'meal-kcal-detail')).toBeVisible();
  await visible(page, 'meal-kcal-detail').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await shotB(page, 'meal-week-select');
  await oneLine(page, '今日の分は途中の値です。');
  expect(await page.getByText(/^平均 .*g／日$/).filter({ visible: true }).first().evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px');
  await visible(page, 'weekly-average-kcal').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shotB(page, 'meal-week-lower');

  // いつもの として保存の説明
  await goPane(page, '記録');
  await button(page, '夕食を記録').click();
  await button(page, '品目を入力').click();
  await page.getByRole('switch', { name: 'いつものとして保存' }).filter({ visible: true }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await oneLine(page, '1回で記録できます。');
  await noOverflow(page);
  await shotB(page, 'template');
});
