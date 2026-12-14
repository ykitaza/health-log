import { expect, Page, test } from '@playwright/test';
import { byTest, setNow } from './helpers';

// 時間と閉じる（#36・Figma「気」v8）：今日のひとつ（I1）・閉じた瞬間（C1）・週のふりかえり（W1）・設定（E）・人生の残りの週（E4）。
// web にはネイティブのモジュールがないので、偽のモジュール（window.__visionNudgeFake。lib/nudgeBridge.ts）を先に入れる

/** 2026-12-05（土）17:20。週は 11/30（月）から */
const SAT = '2026-12-05T17:20:00+09:00';
const MIN = 60_000;
const YOUTUBE = 'com.google.android.youtube';

const day = (i: number, state: string, closes = 0, usedMin = 0) => ({
  day: `2026-${i === 0 ? '11-30' : `12-0${i}`}`, weekday: i, state, opens: closes, closes, usedMs: usedMin * MIN,
});
/** 今週：月 閉じた2（40分）・火 閉じた4（80分）・水 開いた（95分）・木 記録なし・金 開かなかった・土（今日）閉じた2（60分）・日 まだ */
const thisWeek = {
  start: '2026-11-30', closes: 8, usedMs: 0,
  days: [day(0, 'closed', 2, 40), day(1, 'closed', 4, 80), day(2, 'opened', 0, 95), day(3, 'no_record'), day(4, 'not_opened'), day(5, 'closed', 2, 60), day(6, 'pending')],
};
/** 先週：毎日 67分（平均 67分 → 今週の平均 55分 は 12分 少ない） */
const lastWeek = { start: '2026-11-23', closes: 0, usedMs: 0, days: Array.from({ length: 7 }, (_, i) => ({ ...day(i, 'opened', 0, 67), day: `2026-11-${23 + i}` })) };
/** 閉じたあとの今週（土が 3回） */
const afterClose = { ...thisWeek, closes: 9, days: thisWeek.days.map((d) => (d.weekday === 5 ? { ...d, closes: 3, opens: 3 } : d)) };

const today = (o: Record<string, unknown> = {}) => ({
  day: '2026-12-05', usedMs: 72 * MIN, opens: 3, closes: 2, closesAllApps: 2, lastLeftAt: null, since: null,
  remaining: { ms: 340 * MIN, endsAt: '23:00' }, yesterday: 'opened', ...o,
});

/** 偽のモジュールを入れる。今日の記録は localStorage の fakeToday で差し替えられる */
async function fakeNudge(page: Page) {
  await page.addInitScript((f) => {
    let closes = 2;
    (window as unknown as { __visionNudgeFake: unknown }).__visionNudgeFake = {
      getTodayUsage: () => {
        const o = localStorage.getItem('fakeToday');
        return o ? JSON.parse(o) : f.today;
      },
      getWeekUsage: (pkg: string | null, off: number) => (off === -1 ? f.lastWeek : pkg && pkg !== f.youtube ? { ...f.thisWeek, closes: 1, days: f.thisWeek.days.map((d) => ({ ...d, usedMs: 0, closes: 0 })) } : f.thisWeek),
      recordClose: (pkg: string | null) => {
        closes += 1;
        return { counted: !!pkg, closesToday: closes, closesThisWeek: 9, week: f.afterClose };
      },
      goHome: () => true,
    };
  }, { today: today(), thisWeek, lastWeek, afterClose, youtube: YOUTUBE });
}

async function setToday(page: Page, o: Record<string, unknown>) {
  await page.evaluate((v) => localStorage.setItem('fakeToday', JSON.stringify(v)), today(o));
}

/** 場面を1つ書き（開く先のある一歩・開く先のない一歩）、出すアプリを選ぶ */
async function writeScene(page: Page) {
  await page.goto('/');
  await byTest(page, 'write').click();
  await byTest(page, 'field-text').fill('職場で新しく知ったことを話したら、「それ詳しく」と頼られている');
  await byTest(page, 'practice-text-0').fill('週に2本、技術記事を読む');
  await byTest(page, 'first-step-add-0').click();
  await byTest(page, 'first-step-text-0').fill('気になった技術記事を1本読む');
  await byTest(page, 'first-step-target-0').click();
  await byTest(page, 'first-step-label-0').fill('Zenn のトレンド');
  await byTest(page, 'first-step-url-0').fill('https://zenn.dev/');
  await byTest(page, 'add-practice').click();
  await byTest(page, 'practice-text-1').fill('読んだら3行メモを残す');
  await byTest(page, 'first-step-add-1').click();
  await byTest(page, 'first-step-text-1').fill('読んだことを3行でメモする');
  await byTest(page, 'save').click();
  await byTest(page, 'pick-apps-start').click();
  await byTest(page, 'permission-later').click();
  await expect(byTest(page, 'list-screen')).toBeVisible();
}

/**
 * シートの中身（シートの上から下の「閉じる」まで）に、下の余白 8 と端末の下の余白（ナビゲーションバー）の見込み 24 を足しても、画面の下 45% 以下に収まる。
 * シートは maxHeight 45% で切れるので、シートの高さではなく中身の高さで確かめる
 */
async function expectSheetFits(page: Page, inner = 'today-one-content') {
  const vh = page.viewportSize()!.height;
  const sheet = (await byTest(page, 'today-one-sheet').boundingBox())!;
  const content = (await byTest(page, inner).boundingBox())!;
  expect(content.y + content.height - sheet.y + 8 + 24).toBeLessThanOrEqual(vh * 0.45);
}

test('今日のひとつ（I1）：大きな数は1つ、1日の帯、一歩への置き換え。「閉じる」で閉じた瞬間（C1）を見せてホームへ', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await setNow(page, SAT);
  await fakeNudge(page);
  await writeScene(page);
  await page.goto('/dev/today-one?hold=60000');

  await expect(byTest(page, 'today-one-time-label')).toHaveText('今日の YouTube');
  await expect(byTest(page, 'today-one-big')).toHaveText('約 1時間12分');
  await expect(byTest(page, 'today-one-remaining')).toHaveText('23:00 まで あと 5時間40分');
  await expect(byTest(page, 'today-one-band')).toBeVisible();
  await expect(byTest(page, 'today-one-time-note')).toHaveText('この時間で、気になった技術記事を1本読む が 14回');
  await expect(byTest(page, 'today-one-step')).toContainText('代わりに気になった技術記事を1本読む');
  await expect(page.getByRole('button', { name: '閉じてホームへ' })).toBeVisible();
  await expectSheetFits(page);

  // 閉じる → シートの中で閉じた瞬間（輪の中に今日の回数・週の輪・開かなかった日がある週は1行と凡例）
  await byTest(page, 'today-one-home').click();
  await expect(byTest(page, 'close-moment')).toBeVisible();
  await expect(byTest(page, 'close-moment-ring-count')).toHaveText('3');
  await expect(byTest(page, 'close-moment-sub')).toHaveText('今日 3回目');
  await expect(byTest(page, 'close-moment-week-text')).toHaveText('今週は 1日、開かなかった ・ 閉じた 9回');
  await expect(byTest(page, 'close-moment-week-4')).toHaveAttribute('aria-label', '金曜日。開かなかった');
  await expect(byTest(page, 'close-moment-week-5')).toHaveAttribute('aria-label', '土曜日（今日）。閉じた 3回');
  await expect(byTest(page, 'today-one-content')).toHaveCount(0);
  await expectSheetFits(page, 'close-moment');
  // どこを押してもすぐホームへ
  await byTest(page, 'close-moment').click();
  await expect(byTest(page, 'list-screen')).toBeVisible();
});

test('今日のひとつ（I1）の形：〜ぶり・今日はじめて・きのう開かなかった。開く先のない一歩は「閉じる」の上に一歩と「やった」', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await setNow(page, SAT);
  await fakeNudge(page);
  await writeScene(page);

  // 〜ぶり（前にこのアプリから離れてから 30分以上）
  await setToday(page, { usedMs: 61 * MIN, since: { ms: 252 * MIN, from: Date.parse('2026-12-05T13:20:00+09:00'), kind: 'left' } });
  await page.goto('/dev/today-one?step=none');
  await expect(byTest(page, 'today-one-time-label')).toHaveText('YouTube');
  await expect(byTest(page, 'today-one-big')).toHaveText('約 4時間12分ぶり');
  await expect(byTest(page, 'today-one-time-note')).toHaveText('13:20 に閉じてから。今日は 約 1時間1分 使った');
  await expect(byTest(page, 'today-one-step-text')).toHaveText('読んだことを3行でメモする');
  await expect(byTest(page, 'today-one-do')).toBeVisible();
  await expect(byTest(page, 'today-one-home')).toBeVisible();
  await expectSheetFits(page);

  // 今日はじめて・まだ短い：大きな数は今日の残り
  await setToday(page, { usedMs: 20_000, opens: 1, remaining: { ms: 799 * MIN, endsAt: '23:00' } });
  await page.reload();
  await expect(byTest(page, 'today-one-time-label')).toHaveText('今日はじめての YouTube');
  await expect(byTest(page, 'today-one-big')).toHaveText('あと 13時間19分');
  await expect(byTest(page, 'today-one-time-note')).toHaveText('今日の残りの時間。使った時間は、まだ 1分未満');

  // きのう開かなかった（今日はじめて）
  await setToday(page, { usedMs: 0, opens: 1, yesterday: 'not_opened' });
  await page.reload();
  await expect(byTest(page, 'today-one-big')).toHaveText('きのうは開かなかった');
});

test('設定（E）：使った時間を出す・人生の残りの週（E4）。オフにすると今日のひとつに時間を出さない', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await setNow(page, SAT);
  await fakeNudge(page);
  await writeScene(page);
  await byTest(page, 'open-settings').click();
  await expect(byTest(page, 'life-weeks-value')).toHaveText('オフ');

  // 人生の残りの週：1985年4月・85歳（見本と同じ）
  await byTest(page, 'open-life-weeks').click();
  await expect(byTest(page, 'life-weeks-screen')).toBeVisible();
  await byTest(page, 'life-year').click();
  await byTest(page, 'life-year-1985').click();
  await byTest(page, 'life-month').click();
  await byTest(page, 'life-month-4').click();
  await expect(byTest(page, 'life-age-85')).toHaveAttribute('aria-selected', 'true');
  await expect(byTest(page, 'life-weeks-sample-text')).toHaveText('残り 約 2,260週');
  await byTest(page, 'life-weeks-on').click();
  await expect(byTest(page, 'life-weeks-value')).toHaveText('約 2,260週');

  await page.goto('/dev/today-one');
  await expect(byTest(page, 'today-one-life')).toHaveText('人生の残り 約 2,260週');
  await expectSheetFits(page);
  // いちばん高い形：今日の残り（右に「23:00 まで」と人生の残りの2行）・開く先のない一歩
  await setToday(page, { usedMs: 20_000, opens: 1, remaining: { ms: 799 * MIN, endsAt: '23:00' } });
  await page.goto('/dev/today-one?step=none');
  await expect(byTest(page, 'today-one-big')).toHaveText('あと 13時間19分');
  await expect(byTest(page, 'today-one-life')).toBeVisible();
  await expectSheetFits(page);

  // 使った時間を出す をオフ → 時間の段を出さない（「閉じる」は残る）
  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: '使った時間を出す' });
  await expect(toggle).toBeChecked();
  await toggle.click();
  // 保存して読み直したら、トグルがオフになる
  await expect(toggle).not.toBeChecked();

  // 通知の2つのトグル（既定は朝の通知オン・月曜のまとめオフ）
  const morningToggle = page.getByRole('switch', { name: '開かなかった日を朝に知らせる' });
  const mondayToggle = page.getByRole('switch', { name: '月曜に先週のまとめ' });
  await expect(morningToggle).toBeChecked();
  await expect(mondayToggle).not.toBeChecked();
  await morningToggle.click();
  await expect(morningToggle).not.toBeChecked();
  await mondayToggle.click();
  await expect(mondayToggle).toBeChecked();

  await page.goto('/dev/today-one');
  await expect(byTest(page, 'today-one-text')).toBeVisible();
  await expect(byTest(page, 'today-one-time')).toHaveCount(0);
  await expect(byTest(page, 'today-one-home')).toBeVisible();
});

test('週のふりかえり（W1）：1日の平均と先週との差、使った時間の棒、週の輪、アプリごと', async ({ page }) => {
  await setNow(page, SAT);
  await fakeNudge(page);
  await writeScene(page);
  await byTest(page, 'open-settings').click();
  await byTest(page, 'open-week').click();
  await expect(byTest(page, 'week-screen')).toBeVisible();

  await expect(byTest(page, 'week-period')).toHaveText('11月30日（月）〜 12月6日（日）');
  await expect(byTest(page, 'week-average-text')).toHaveText('約 55分');
  await expect(byTest(page, 'week-diff')).toHaveText('先週より 約 12分 少ない');
  await expect(byTest(page, 'week-closes')).toHaveText('閉じた 8回');
  await expect(byTest(page, 'week-not-opened')).toHaveText('開かなかった日 1日');
  await expect(byTest(page, 'week-rings-3')).toHaveAttribute('aria-label', '木曜日。記録なし');
  await expect(byTest(page, 'week-bar-2')).toHaveAttribute('aria-label', '水曜日。約 1時間35分');
  await expect(byTest(page, 'week-bar-4')).toHaveAttribute('aria-label', '金曜日。開かなかった');
  await expect(byTest(page, 'week-row-YouTube-sub')).toHaveText('1日平均 約 55分 ・ 閉じた 8回');

  // アプリを切り替えると、そのアプリの週（アプリごとの行は「すべて」のときだけ）
  await byTest(page, 'week-row-YouTube').click();
  await expect(byTest(page, 'week-app-YouTube')).toHaveAttribute('aria-selected', 'true');
  await expect(byTest(page, 'week-row-YouTube')).toHaveCount(0);
});
