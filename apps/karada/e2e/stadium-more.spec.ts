import { expect, Page, test } from '@playwright/test';
import { button, goPane, goTab, openRm, openSettings, see } from './helpers';
import { AT, bulkPhase, change, EXERCISE, mcp, openWith, workout } from './seed';

// スタジアム（#324 の 6 段目・#369）：フェーズの画面（今・始める・履歴・計画を変えるシート）、設定・アカウント、
// シートとダイアログ（からだの計測・日を選ぶ・記録する・確認）、チャット（AI で記録・チャットとの連携・自動で作る）、
// 種目の管理・編集、RM計算機、ホームの「今週やること」を作り直した見た目。中身の動きは phase.spec.ts・settings.spec.ts・catalog.spec.ts・
// rm.spec.ts・chat.spec.ts など（見た目によらない）。ここは見た目の決まりだけを見る：横にはみ出さない・白いカード・紫の主な操作。
// SHOT_DIR を渡すと 360 の幅の写しを残す（SHOT_PREFIX で名前の頭を変えられる）

test.use({ viewport: { width: 360, height: 800 } });

const days = ['2026-10-25', '2026-10-29', '2026-11-02', '2026-11-05', '2026-11-08'];
const data = [
  bulkPhase('ffffffff-0000-4000-8000-000000000601', '2026-10-12', '2026-12-06'),
  change('setting', 'goal_weight_kg', { value: '80' }),
  // 終えた維持（これまでのフェーズに出す）
  bulkPhase('ffffffff-0000-4000-8000-000000000602', '2026-08-03', '2026-09-27', { direction: 'maintain', target_weight_kg: 74, status: 'ended', ended_on: '2026-09-27' }),
  ...days.map((date, i) => change('body_record', `bbbbbbbb-0000-4000-8000-0000000006${String(i).padStart(2, '0')}`, {
    date, measured_at: `${date}T07:00:00+09:00`, weight_kg: 74 + i * 0.3, body_fat_pct: 16, source: 'manual',
  })),
  ...workout('2026-11-05', EXERCISE.bench, 4), ...workout('2026-11-07', EXERCISE.squat, 4),
  { ...mcp, changed_at: AT, change_id: crypto.randomUUID(), entity_type: 'report', entity_id: 'aaaaaaaa-0000-4000-8000-000000000601', op: 'create' as const, fields: {
    title: '今週のまとめ', kind: 'weekly', period_start: '2026-11-02', period_end: '2026-11-08', overall_tone: 'good',
    headline: '筋トレ2日。体重は週の平均より上', highlights: [],
    next_steps: ['肩の種目を増やす（部位バランスで最も手薄）', 'たんぱく質を毎日 140g とる', '平日は 23時半までに寝る'], body: '',
  } },
];

const visible = (page: Page, testID: string) => page.getByTestId(testID).filter({ visible: true });
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name }).filter({ visible: true });
const prefix = () => process.env.SHOT_PREFIX ?? 'phase6-';
/** 変える前の写しを撮るとき（SHOT_PREFIX を渡したとき）は、見た目の決まりを見ない */
const checking = () => !process.env.SHOT_PREFIX;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  // 画面の移り変わりが終わるのを待つ
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${prefix()}${name}.png` });
};

/** 画面の幅から横にはみ出す要素がない（横にスクロールする列の中は除く） */
async function noOverflow(page: Page) {
  if (!checking()) return;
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

async function openStadium(page: Page, context: Parameters<typeof openWith>[1], changes = data) {
  await page.addInitScript(() => localStorage.setItem('appearance.look', 'stadium'));
  await openWith(page, context, changes);
}

/** 戻るを押してタブまで戻る */
async function backToTabs(page: Page) {
  for (let i = 0; i < 5 && !(await page.getByRole('tab', { name: 'ホーム', exact: true }).filter({ visible: true }).count()); i++) {
    await page.getByRole('button', { name: '戻る', exact: true }).filter({ visible: true }).first().click();
    await page.waitForTimeout(300);
  }
}

test('フェーズ：今の画面・計画を変えるシート・これまでのフェーズ', async ({ page, context }) => {
  await openStadium(page, context);
  await visible(page, 'hero-phase').click();
  await expect(visible(page, 'phase-progress')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'phase');
  await visible(page, 'phase-plan-change').click();
  await expect(visible(page, 'phase-edit-save')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'phase-edit');
  await page.keyboard.press('Escape');
  await backToTabs(page);

  await openSettings(page);
  await noOverflow(page);
  await shot(page, 'settings');
  await visible(page, 'settings-phase-history').click();
  await expect(visible(page, 'phase-history')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'phase-history');
});

test('フェーズを始める：向きと目標の段', async ({ page, context }) => {
  await openStadium(page, context, data.filter((c) => c.entity_type !== 'phase'));
  await button(page, 'フェーズは未設定。フェーズを始める').click();
  await expect(heading(page, 'フェーズを始める')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'phase-new');
  await visible(page, 'phase-direction-bulk').click();
  await button(page, '次へ').click();
  await expect(visible(page, 'phase-target')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'phase-new-target');
});

test('設定の先：アカウント・種目と部位の管理・種目の編集・チャットとの連携・自動で作る', async ({ page, context }) => {
  await openStadium(page, context);
  await openSettings(page);
  await visible(page, 'settings-account').click();
  await expect(see(page, 'プロフィール', { exact: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'account');
  await button(page, '戻る').click();

  await page.getByRole('button', { name: /^種目と部位の管理/ }).filter({ visible: true }).click();
  await expect(see(page, '種目と部位の管理', { exact: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'exercises');
  await page.getByRole('button', { name: /^ベンチプレス/ }).filter({ visible: true }).first().click();
  await expect(see(page, '種目を編集', { exact: true })).toBeVisible();
  await noOverflow(page);
  await shot(page, 'exercise-edit');
  await button(page, '戻る').click();
  await button(page, '戻る').click();

  await page.getByRole('button', { name: /^チャットとの連携/ }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: 'チャットとの連携' }).filter({ visible: true })).toBeVisible();
  await page.waitForTimeout(500);
  await noOverflow(page);
  await shot(page, 'chat-link');
  await page.getByRole('button', { name: /^自動で作る/ }).filter({ visible: true }).first().click();
  await page.waitForTimeout(400);
  await noOverflow(page);
  await shot(page, 'schedule');
});

test('シートとダイアログ：記録する・AI で記録・からだの計測・日を選ぶ・確認', async ({ page, context }) => {
  await openStadium(page, context);
  // ホームの今週やること
  await visible(page, 'home-reports').evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await shot(page, 'home-todo');

  await button(page, '記録する').click();
  await expect(visible(page, 'record-sheet')).toBeVisible();
  await page.waitForTimeout(300);
  await noOverflow(page);
  await shot(page, 'record-sheet');
  await visible(page, 'record-ai').click();
  await page.waitForTimeout(400);
  await noOverflow(page);
  await shot(page, 'chat-sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await goTab(page, 'からだ');
  await goPane(page, '今日');
  await page.getByRole('button', { name: /^(入力・編集|計測を入れる)$/ }).filter({ visible: true }).click();
  await expect(page.getByRole('textbox', { name: '体重', exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  await noOverflow(page);
  await shot(page, 'body-sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await goTab(page, '筋トレ');
  await button(page, '日を選ぶ（11月8日（日））').click();
  await expect(see(page, '日を選ぶ', { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(300);
  await noOverflow(page);
  await shot(page, 'day-picker');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 確認のダイアログ：フェーズの「途中で終える」
  await goTab(page, 'ホーム');
  await visible(page, 'hero-phase').click();
  await expect(visible(page, 'phase-progress')).toBeVisible();
  await page.getByRole('button', { name: /終える/ }).filter({ visible: true }).first().click();
  await page.waitForTimeout(400);
  await noOverflow(page);
  await shot(page, 'confirm');
});

test('RM計算機', async ({ page, context }) => {
  await openStadium(page, context);
  await openRm(page);
  await noOverflow(page);
  await shot(page, 'rm');
});
