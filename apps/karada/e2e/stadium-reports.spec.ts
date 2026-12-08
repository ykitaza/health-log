import { BrowserContext, expect, Page, test } from '@playwright/test';
import { createFakeSyncServer, FakeSyncServer } from '../test-utils/fakeSyncServer';
import { connect, signInAndSync } from './seed';
import { goTab, openApp, openSettings, settle } from './helpers';

// スタジアム（#324 の 5 段目）：レポートのタブ（日・週・月のまとめ）、フェーズの振り返り、ホームの「最新のレポート」と部位の量、
// 睡眠のブロック（ホームと睡眠の推移）を作り直した見た目。中身の動きは reports.spec.ts・phase-review.spec.ts・part-volume.spec.ts。
// ここは見た目の決まりだけを見る：白いカード・横にはみ出さない・睡眠の棒の長さに差がある。SHOT_DIR を渡すと 360 の幅の写しを残す（SHOT_PREFIX で名前の頭を変えられる）

test.use({ viewport: { width: 360, height: 800 } });

const DAY = '2026-11-12';
const AT = '2026-11-12T03:00:00.000Z';
const BENCH = 'd41c7096-c246-4dfa-945a-e1cb329977a6';
const SQUAT = 'a902b077-031a-4de6-814b-9ffb69b96778';
const DEADLIFT = '2b2e0dc4-c98d-4656-95f6-e9a21cf03004';
const SHOULDER_PRESS = 'fc03a49d-a1f7-478a-b498-1ffaf4f08c5f';
const CURL = '03b4fdba-721e-4c90-ad62-4dd44e25b064';
const BULK = 'ffffffff-0000-4000-8000-000000000511';
const PHASE_REPORT = 'aaaaaaaa-0000-4000-8000-000000000511';

type Change = Parameters<FakeSyncServer['append']>[0][number];
const at = (t: string) => ({ parent_id: null, changed_at: t, origin: 'mcp' as const, device_id: null });
const c = (entity_type: string, entity_id: string, fields: Record<string, unknown>, parent_id: string | null = null, t = AT): Change =>
  ({ ...at(t), parent_id, change_id: crypto.randomUUID(), entity_type, entity_id, op: 'create', fields }) as Change;

function seed() {
  const server = createFakeSyncServer({ clock: () => AT });
  const weights: [string, number][] = [
    ['2026-10-16', 71.2], ['2026-10-20', 70.9], ['2026-10-24', 70.6], ['2026-10-28', 70.3], ['2026-11-01', 70.0], ['2026-11-04', 69.7],
    ['2026-11-07', 69.5], ['2026-11-09', 69.3], ['2026-11-10', 69.2], ['2026-11-11', 69.4], [DAY, 69.8],
  ];
  const sets: [string, string, number][] = [
    ['2026-11-09', BENCH, 9], ['2026-11-10', SQUAT, 15], ['2026-11-11', DEADLIFT, 22], ['2026-11-11', SHOULDER_PRESS, 6], [DAY, CURL, 2],
    ['2026-11-03', DEADLIFT, 12], ['2026-11-04', SQUAT, 8], ['2026-11-05', SHOULDER_PRESS, 3], ['2026-11-02', BENCH, 3],
  ];
  // 睡眠：7 日で 5:35〜7:45（差が見える長さで描けるか）
  const sleeps: [string, number][] = [['2026-11-06', 420], ['2026-11-07', 380], ['2026-11-08', 455], ['2026-11-09', 335], ['2026-11-10', 465], ['2026-11-11', 400], [DAY, 387]];
  server.append([
    c('setting', 'goal_weight_kg', { value: '80' }),
    ...weights.map(([date, kg], i) => c('body_record', `f0000000-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`, {
      date, measured_at: `${date}T07:00:00+09:00`, weight_kg: kg, body_fat_pct: date === DAY ? 21.2 : null, source: 'manual',
    })),
    ...sets.flatMap(([date, ex, n], i) => {
      const id = `eeeeeeee-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`;
      return [
        c('workout_entry', id, { date, exercise_id: ex, sort_order: i }),
        ...Array.from({ length: n }, (_, k) => c('workout_set', `${id}-${k}`, { entry_id: id, set_index: k, weight_kg: 40 + i * 5, reps: 8, memo: '', done: true })),
      ];
    }),
    ...sleeps.map(([date, min], i) => c('sleep_session', `aaaa0000-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`, {
      date, start_at: `${date}T00:${String(10 + i * 5).padStart(2, '0')}:00+09:00`, end_at: `${date}T07:30:00+09:00`, asleep_min: min, awake_min: 0, source: 'health_connect',
    })),
    c('nutrition_goal', 'current', {
      policy: 'bulk', body_weight_kg: 70, protein_per_kg: 2,
      targets: { training_day: { kcal: 2600, fat_g: 70, carbs_g: 330 }, rest_day: { kcal: 2290, fat_g: 65, carbs_g: 280 } },
    }),
    c('meal', 'bbbbbbbb-0000-4000-8000-000000000501', { date: DAY, slot: 'lunch', time: '11:00', description: '定食', source: 'text' }),
    c('meal_item', 'i1', { name: '定食', amount: 1, unit: '個', kcal: 2396, protein_g: 122, fat_g: 60, carbs_g: 300, confidence: 'high', sort_order: 0 }, 'bbbbbbbb-0000-4000-8000-000000000501'),
    c('heart_rate_day', DAY, { date: DAY, resting_bpm: 51, avg_bpm: 64, min_bpm: 50, max_bpm: 120, samples: 100 }),
    c('step_day', DAY, { date: DAY, steps: 8300 }),
    c('injury', 'cccccccc-0000-4000-8000-000000000501', {
      occurred_on: '2026-11-11', site: 'shoulder_joint', side: 'right', exercise_id: BENCH, phase: 'ラックアップ時', symptom: '右肩に違和感', cause: '', fix: '', status: 'fixing', fixed_on: null,
    }),
    // 終えた増量（振り返りのレポートつき）
    c('phase', BULK, {
      kind: 'normal', direction: 'bulk', name: '', start_date: '2026-07-06', end_date: '2026-10-25', target_weight_kg: 80, meal_targets: null,
      snapshot: { weight_kg: 66, body_fat_pct: 18.2, big3: { bench: 60, squat: null, deadlift: null }, growth_score: null },
      status: 'ended', paused_phase_id: null, target_history: [], ended_on: '2026-11-01',
    }),
    c('report', PHASE_REPORT, {
      title: '増量 16週の振り返り', kind: 'phase', phase_id: BULK, period_start: '2026-07-06', period_end: '2026-10-31', overall_tone: 'good',
      headline: '体重は目標の 9 割まで増え、ベンチプレスも伸びた',
      highlights: [
        { area: 'meals', tone: 'good', text: '筋トレの日のたんぱく質は 16 週のうち 14 週で目標に届いた' },
        { area: 'meals', tone: 'caution', text: '10〜11 週目は休みの日のカロリーが目標に届かない日が多かった' },
      ],
      next_steps: ['次に減量するなら 8 週ほどで戻せる見込み'], body: '## 次のフェーズ\n\n維持 4 週をはさむのがおすすめ。',
    }),
    c('report', 'aaaaaaaa-0000-4000-8000-000000000503', {
      title: '11月のまとめ', kind: 'monthly', period_start: '2026-11-01', period_end: '2026-11-30', overall_tone: 'good',
      headline: '節目70kgまであと0.2kg。目標80kgへ、良い方向に進んでいます。', highlights: [], next_steps: ['70kgの節目に到達'], body: '',
    }),
  ]);
  server.setClock(() => '2026-11-12T03:10:00.000Z');
  server.append([c('report', 'aaaaaaaa-0000-4000-8000-000000000502', {
    title: '今週のまとめ', kind: 'weekly', period_start: '2026-11-09', period_end: '2026-11-15', overall_tone: 'good',
    headline: '月〜水で筋トレ3日。今日（木）は休みの日で、体重は週間平均を上回っています。',
    highlights: [
      { area: 'body', tone: 'good', text: '体重は週間平均を上回っています', metric: { label: '週の平均体重', value: 69.4, unit: 'kg', delta: -0.6, delta_good: false } },
      { area: 'training', tone: 'good', text: '月〜水で筋トレ3日', metric: { label: '筋トレ', value: 3, unit: '日', delta: 1, delta_good: true } },
    ],
    next_steps: ['肩の種目を増やす（部位バランスで最も手薄）', 'たんぱく質を毎日 140g とる'], body: '',
  }, null, '2026-11-12T03:10:00.000Z')]);
  server.setClock(() => '2026-11-12T03:20:00.000Z');
  server.append([c('report', 'aaaaaaaa-0000-4000-8000-000000000501', {
    title: '増量方向へ', kind: 'daily', period_start: DAY, period_end: DAY, overall_tone: 'good',
    headline: '今日は今週の平均を超えた。ただ28日の流れは週あたり−0.35kgで、まだ下向き。食べる量を保てると流れが変わりやすくなります。',
    highlights: [
      { area: 'body', tone: 'good', text: '体重69.8kgは、今週の平均69.4kgより上。目標80kgに向けて良い方向です' },
      { area: 'meals', tone: 'steady', text: '11時の同期時点で2396kcal・たんぱく質122g。休みの日の目標2290kcalに届きました' },
      { area: 'sleep', tone: 'caution', text: '23:34に寝て6:09に起床、387分。7時間に届いていません' },
      { area: 'training', tone: 'steady', text: '3日続けて筋トレしたあとの休みの日。体を回復させる日です' },
    ],
    next_steps: ['朝ごはんに、たんぱく質のおかずを1品足す'], body: '## メモ\n\n- 寝る前の画面を 30 分へらす',
  }, null, '2026-11-12T03:20:00.000Z')]);
  return server;
}

async function openStadium(page: Page, context: BrowserContext) {
  const server = seed();
  await connect(page, context, server);
  await page.addInitScript(() => localStorage.setItem('appearance.look', 'stadium'));
  await openApp(page, DAY);
  await signInAndSync(page);
}

const visible = (page: Page, testID: string) => page.getByTestId(testID).filter({ visible: true });
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${process.env.SHOT_PREFIX ?? 'phase5-'}${name}.png` });
};
/** 画面の高さを中身に合わせて伸ばし、上から下まで 1 枚に撮る（360 の幅のまま） */
const shotFull = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  // 画面はアプリの中のスクロールなので、いちばん長いスクロールの中身の高さまで画面を伸ばす
  const h = await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll('div'))
    .filter((d) => ['auto', 'scroll'].includes(getComputedStyle(d).overflowY) && d.getBoundingClientRect().width > 300)
    .map((d) => d.getBoundingClientRect().top + d.scrollHeight)));
  await page.setViewportSize({ width: 360, height: Math.min(6000, Math.ceil(h) + 120) });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${process.env.SHOT_PREFIX ?? 'phase5-'}${name}.png` });
  // SHOT_PARTS を渡すと、画面 1 枚ぶん（800）ずつに分けた写しも残す（細かいところを見るため）
  if (process.env.SHOT_PARTS) {
    for (let y = 0, i = 0; y < h; y += 800, i++) {
      await page.screenshot({ path: `${process.env.SHOT_PARTS}/${name}-${i}.png`, clip: { x: 0, y, width: 360, height: 800 } });
    }
  }
  await page.setViewportSize({ width: 360, height: 800 });
};
const bg = (page: Page, testID: string) => visible(page, testID).first().evaluate((el) => getComputedStyle(el).backgroundColor);
const WHITE = 'rgb(255, 255, 255)';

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

/** 睡眠のブロックの 7 日の棒の高さ（最も低い棒と最も高い棒の差が見えること） */
const barHeights = (page: Page, testID: string) => visible(page, testID).first().evaluate((el) =>
  Array.from(el.querySelectorAll('[data-testid="mini-bar"]')).map((b) => b.getBoundingClientRect().height));

const scrollTo = (page: Page, testID: string, block: 'start' | 'center' | 'end' = 'start') =>
  visible(page, testID).first().evaluate((el, b) => el.scrollIntoView({ block: b }), block);

test('ホーム：最新のレポートと部位の量は白いカード。睡眠のブロックの棒は長さの差が見える', async ({ page, context }) => {
  await openStadium(page, context);
  await expect(visible(page, 'home-reports')).toBeVisible();
  await scrollTo(page, 'home-sleep', 'center');
  const bars = await barHeights(page, 'home-sleep');
  expect(bars).toHaveLength(7);
  expect(Math.max(...bars) - Math.min(...bars)).toBeGreaterThanOrEqual(12);
  await expect(visible(page, 'home-sleep')).toContainText('時間');
  await shot(page, 'home-sleep');
  await scrollTo(page, 'home-reports');
  // レポートの段は白いカードの中、最新のレポートは一段上の面のタイル
  expect(await visible(page, 'home-reports').evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor)).toBe(WHITE);
  expect(await visible(page, 'latest-report').locator('[data-testid^="report-aaaa"]').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(232, 234, 240)');
  await noOverflow(page);
  await shot(page, 'home-reports');
});

test('レポートのタブ：日・週・月のまとめは白いカードで、横にはみ出さない', async ({ page, context }) => {
  await openStadium(page, context);
  await goTab(page, 'レポート');
  const tabs = visible(page, 'report-period-tabs');
  await settle(tabs);
  await expect(visible(page, 'report-hero-daily')).toBeVisible();
  // 見出しの帯と段は白いカード、期間のタブは墨の丸い札
  expect(await bg(page, 'report-band')).toBe(WHITE);
  expect(await bg(page, 'report-week-rhythm')).toBe(WHITE);
  expect(await tabs.getByRole('button', { name: '日', exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(18, 19, 26)');
  await noOverflow(page);
  await shot(page, 'report-tab');
  await shotFull(page, 'report-daily');
  await tabs.getByRole('button', { name: '週', exact: true }).click();
  await expect(visible(page, 'report-weekly-volume')).toBeVisible();
  await noOverflow(page);
  await shotFull(page, 'report-weekly');
  await scrollTo(page, 'report-weekly-volume', 'center');
  await shot(page, 'report-part-volume');
  await tabs.getByRole('button', { name: '月', exact: true }).click();
  await expect(visible(page, 'report-big3')).toBeVisible();
  await noOverflow(page);
  await shotFull(page, 'report-monthly');
});

test('フェーズの振り返りと、睡眠の推移の睡眠のブロック', async ({ page, context }) => {
  await openStadium(page, context);
  // 読み込み直すと同期の書き込みと競うことがあるので、画面の中を移って開く（設定 › これまでのフェーズ › 増量 16週）
  await openSettings(page);
  await visible(page, 'settings-phase-history').click();
  await page.getByRole('button', { name: /^増量 16週/ }).filter({ visible: true }).click();
  await expect(visible(page, 'phase-review-report')).toBeVisible();
  await noOverflow(page);
  await shotFull(page, 'phase-review');

  // 振り返り → これまでのフェーズ → 設定 → タブへ戻る
  for (let i = 0; i < 4 && !(await page.getByRole('tab', { name: 'からだ', exact: true }).filter({ visible: true }).count()); i++) {
    await page.getByRole('button', { name: '戻る', exact: true }).filter({ visible: true }).first().click();
    await page.waitForTimeout(300);
  }
  await goTab(page, 'からだ');
  await page.getByRole('button', { name: /睡眠の推移を見る$/ }).filter({ visible: true }).first().click();
  await expect(visible(page, 'sleep-gauge')).toBeVisible();
  const bars = await barHeights(page, 'sleep-gauge');
  expect(Math.max(...bars) - Math.min(...bars)).toBeGreaterThanOrEqual(12);
  await expect(visible(page, 'sleep-gauge')).toContainText('時間');
  await noOverflow(page);
  await shot(page, 'sleep-trend');
});
