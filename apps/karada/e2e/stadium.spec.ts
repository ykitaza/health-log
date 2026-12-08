import { expect, Page, test } from '@playwright/test';
import { button, goTab, moveToDate, openApp, openSettings, see, TODAY } from './helpers';
import { bulkPhase, change, EXERCISE, openWith, workout } from './seed';

// スタジアム（#324 の案 A）：3 つ目の見た目。web は localStorage の appearance.look が 'stadium' のとき。
// ホームだけ作り直した（白いカードのヒーロー・四隅のタイル・今日の食事・BIG3／負荷量／睡眠のブロック・紫の「記録する」）。
// ほかの画面はクラシックの形をスタジアムの色と字で描く（2 段目以降で作り直す）。HUD・クラシックは appearance.spec.ts のまま

const latestCorner = (page: Page) => page.getByTestId('home-latest').filter({ visible: true });
const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
/** 画面の地の色（いちばん外の塗った面） */
const screenColor = (page: Page) => page.evaluate(() => {
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
  }
  return null;
});
const STADIUM_BG = 'rgb(242, 243, 247)';
const ACCENT = 'rgb(91, 61, 245)';

const sleeps = ([['2026-11-08', 418], ['2026-11-07', 380], ['2026-11-06', 455], ['2026-11-05', 420], ['2026-11-04', 335], ['2026-11-03', 465], ['2026-11-02', 300]] as const)
  .map(([date, min], i) => change('sleep_session', `aaaa0000-0000-4000-8000-00000000020${i}`, {
    date, start_at: `${date}T00:${String(10 + i * 5).padStart(2, '0')}:00+09:00`, end_at: `${date}T07:00:00+09:00`, asleep_min: min, awake_min: 0, source: 'health_connect',
  }));
const MEAL = 'dddddddd-0000-4000-8000-000000000201';
const data = [
  bulkPhase('ffffffff-0000-4000-8000-0000000002e1', '2026-10-12', '2026-12-06'),
  ...sleeps,
  ...workout('2026-11-03', EXERCISE.bench, 5), ...workout('2026-11-05', EXERCISE.squat, 5),
  ...workout('2026-11-07', EXERCISE.pullUp, 4), ...workout('2026-11-07', EXERCISE.curl, 3),
  ...workout('2026-10-28', EXERCISE.bench, 4), ...workout('2026-10-21', EXERCISE.squat, 6),
  change('meal', MEAL, { date: TODAY, slot: 'lunch', time: '12:00', description: '定食', source: 'text' }),
  { ...change('meal_item', `${MEAL}-i1`, { name: '定食', amount: 1, unit: '個', kcal: 1480, protein_g: 96, fat_g: 42, carbs_g: 168, confidence: 'high', sort_order: 0 }), parent_id: MEAL },
];

async function openStadium(page: Page, context: Parameters<typeof openWith>[1]) {
  await openWith(page, context, data);
  await page.evaluate(() => localStorage.setItem('appearance.look', 'stadium'));
  await openApp(page);
}

test('スタジアム：ホームは明るい地に白いカード、四隅の数字はタイル、食事とブロックと紫の「記録する」が出る', async ({ page, context }) => {
  await openStadium(page, context);
  expect(await screenColor(page)).toBe(STADIUM_BG);
  // 英字の見出しはなく、四隅の数字は体の下のタイル
  await expect(latestCorner(page)).toContainText('直近');
  await expect(see(page, 'LATEST //')).toHaveCount(0);
  const tiles = visible(page, 'hero-ledger');
  await expect(tiles.getByTestId('home-latest')).toHaveCount(1);
  const hero = (await visible(page, 'hero-swipe').boundingBox())!;
  expect((await tiles.boundingBox())!.y).toBeGreaterThan(hero.y + hero.height);
  // ヒーローは白いカード、フェーズの行は「増量」のチップと週
  expect(await visible(page, 'home-hero').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  await expect(visible(page, 'hero-phase')).toContainText('増量');
  // 今日の食事・ブロック（BIG3 は紫、負荷量は墨）・体重
  await expect(visible(page, 'home-fuel')).toContainText('今日の食事');
  await expect(visible(page, 'home-fuel')).toContainText('1,480');
  expect(await visible(page, 'home-big3').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(ACCENT);
  expect(await visible(page, 'volume-week').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(18, 19, 26)');
  await expect(visible(page, 'home-sleep')).toContainText('6:58');
  await expect(visible(page, 'home-body')).toContainText('体重');
  // 読み上げは 1 つの要約
  await expect(page.getByRole('button', { name: /^睡眠。昨夜 6:58。7日の平均/ }).filter({ visible: true })).toHaveCount(1);
  expect(await visible(page, 'home-record').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(ACCENT);
  // 色の見方の切り替え：見本が回復から部位の量へ
  await expect(visible(page, 'hero-legend')).toContainText('回復中');
  await visible(page, 'hero-body-mode').getByRole('button', { name: '部位の量' }).click();
  await expect(visible(page, 'hero-legend')).toContainText('部位の量 · 1週あたり');
  // スタジアムの字（M PLUS 1・Oswald）を読んでいる
  const families = await page.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll('div[dir], div')).map((el) => getComputedStyle(el).fontFamily))).join('|'));
  expect(families).toContain('MPLUS1_');
  expect(families).not.toContain('NotoSansJP_');
  // 記録するのシートは今までどおり開く
  await visible(page, 'home-record').click();
  await expect(see(page, '筋トレ', { exact: true }).first()).toBeVisible();
});

test('設定でスタジアムを選ぶと、確かめてから開き直し、スタジアムのホームになる。HUD に戻せる', async ({ page }) => {
  await openApp(page);
  await openSettings(page);
  await expect(button(page, 'HUD')).toHaveAttribute('aria-selected', 'true');
  await button(page, 'スタジアム').click();
  await expect(see(page, '見た目を切り替えますか？')).toBeVisible();
  await expect(see(page, 'スタジアムにして、アプリを開き直します。')).toBeVisible();
  await Promise.all([page.waitForEvent('load'), button(page, '切り替える').click()]);
  expect(await page.evaluate(() => localStorage.getItem('appearance.look'))).toBe('stadium');

  await moveToDate(page, TODAY);
  expect(await screenColor(page)).toBe(STADIUM_BG);
  await expect(visible(page, 'home-fuel')).toContainText('今日の食事');
  await expect(see(page, 'LATEST //')).toHaveCount(0);
  await openSettings(page);
  await expect(button(page, 'スタジアム')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('appearance-mismatch')).toHaveCount(0);

  await button(page, 'HUD').click();
  await Promise.all([page.waitForEvent('load'), button(page, '切り替える').click()]);
  await moveToDate(page, TODAY);
  await expect(latestCorner(page)).toContainText('LATEST //');
});

test('スタジアムのまだ作り直していない画面（筋トレのタブ）も開ける', async ({ page, context }) => {
  await openStadium(page, context);
  await goTab(page, '筋トレ');
  expect(await screenColor(page)).toBe(STADIUM_BG);
  await expect(see(page, 'LATEST //')).toHaveCount(0);
});

test.describe('360dp の幅', () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test('スタジアムのホームは 360dp で横にはみ出さない', async ({ page, context }) => {
    await openStadium(page, context);
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    for (const id of ['home-hero', 'hero-ledger', 'home-fuel', 'home-big3', 'volume-week', 'home-sleep', 'home-body']) {
      const b = (await visible(page, id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
    }
    // 体の札（部位の名前）は 1 行に収まり、札どうしが重ならない（「上腕二頭筋」が折れて胸の札に重なっていた。#324）
    const tags = page.getByTestId('hero-body-tag').filter({ visible: true });
    const n = await tags.count();
    expect(n).toBeGreaterThan(0);
    const boxes = [];
    for (let i = 0; i < n; i++) {
      const t = tags.nth(i);
      expect(await t.evaluate((el) => [...el.querySelectorAll('div')].filter((d) => d.childElementCount === 0).every((d) => d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().height < 24))).toBe(true);
      boxes.push((await t.boundingBox())!);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
    // タイルとブロックは押せる大きさ（48 以上）
    for (const id of ['home-latest', 'home-latest-ex', 'home-latest-load', 'home-latest-pr', 'home-big3', 'volume-week', 'home-sleep']) {
      expect((await visible(page, id).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
  });

  test('端末の文字を 130% にしても、スタジアムのホームのカードとブロックは横にはみ出さない（高さが伸びるだけ）', async ({ page, context }) => {
    await page.addInitScript(() => { (globalThis as { __KARADA_FONT_SCALE__?: number }).__KARADA_FONT_SCALE__ = 1.3; });
    await openStadium(page, context);
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    for (const id of ['home-hero', 'hero-ledger', 'home-fuel', 'home-big3', 'volume-week', 'home-sleep', 'home-body']) {
      const b = (await visible(page, id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
    }
    // 中の文字もブロックの外へはみ出さない
    for (const id of ['home-big3', 'volume-week', 'home-sleep', 'home-fuel']) {
      const over = await visible(page, id).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return Array.from(el.querySelectorAll('div')).filter((t) => t.childElementCount === 0 && t.textContent).some((t) => t.getBoundingClientRect().right > r.right + 1);
      });
      expect(over).toBe(false);
    }
  });

  test('スタジアムのホーム・設定の見た目・筋トレのタブを撮る（SHOT_DIR）', async ({ page, context }) => {
    test.skip(!process.env.SHOT_DIR, 'SHOT_DIR を渡したときだけ撮る');
    // 設定から選ぶ（保存した値と表示がそろい、違いの知らせが出ない）
    await openWith(page, context, data);
    await openSettings(page);
    await button(page, 'スタジアム').click();
    await Promise.all([page.waitForEvent('load'), button(page, '切り替える').click()]);
    await moveToDate(page, TODAY);
    const dir = process.env.SHOT_DIR;
    await page.screenshot({ path: `${dir}/stadium-home.png` });
    await page.screenshot({ path: `${dir}/stadium-home-full.png`, fullPage: true });
    await visible(page, 'home-fuel').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${dir}/stadium-home-lower.png` });
    await visible(page, 'hero-body-mode').getByRole('button', { name: '部位の量' }).click();
    await visible(page, 'home-hero').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${dir}/stadium-home-volume.png` });
    await openSettings(page);
    await see(page, '見た目', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `${dir}/stadium-settings-look.png` });
    await button(page, '戻る').click();
    await goTab(page, '筋トレ');
    await page.screenshot({ path: `${dir}/stadium-training.png` });
  });
});
