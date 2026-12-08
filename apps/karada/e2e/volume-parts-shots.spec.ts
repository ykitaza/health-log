import { expect, test } from '@playwright/test';
import { button, moveToDate, openTrainingTrend, recordOn, TODAY } from './helpers';

// 推移の「総負荷量」の色分けを、部位ごとのセット数にした（#368）。3 つの見た目（classic・HUD・stadium）で、表示が崩れないことと、
// 色分けの凡例が記録のある部位（補助の腕・肩も）に出ることを確かめる。SHOT_DIR を渡したときだけ画面写しを撮る

for (const look of ['hud', 'classic', 'stadium'] as const) {
  test(`総負荷量の色分けは部位ごとのセット数（${look}）`, async ({ page }) => {
    test.setTimeout(120_000);
    if (look !== 'hud') await page.addInitScript((l) => localStorage.setItem('appearance.look', l), look);
    await recordOn(page, '2026-11-04', [
      { exercise: 'ベンチプレス', sets: [{ weight: '80', reps: '8' }, { weight: '80', reps: '8' }] },
      { exercise: 'スクワット', sets: [{ weight: '100', reps: '5' }] },
    ]);
    await moveToDate(page, TODAY);
    await openTrainingTrend(page);
    const card = page.getByTestId('trend-volume').filter({ visible: true });
    await card.scrollIntoViewIfNeeded();
    await button(page, '週').click();
    // 凡例：胸（主）・脚（主）・肩と腕（ベンチプレスの補助 0.5）
    await expect(card).toContainText('部位ごとのセット数');
    for (const p of ['胸', '脚', '肩', '腕']) await expect(card.getByText(p, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^11月2日からの週 /, exact: false }).filter({ visible: true }).click();
    const detail = page.getByTestId('volume-week-detail').filter({ visible: true });
    await expect(detail).toContainText('胸2セット');
    await expect(detail).toContainText('脚1セット');
    await expect(detail).toContainText('肩1セット'); // ベンチプレスの補助 0.5 × 2 セット
    await expect(detail).toContainText('腕1セット');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
    if (process.env.SHOT_DIR) {
      await card.screenshot({ path: `${process.env.SHOT_DIR}/${look}-volume-week.png` });
      await button(page, '日').click();
      await page.getByRole('button', { name: /^11月4日（水） /, exact: false }).filter({ visible: true }).click();
      await card.screenshot({ path: `${process.env.SHOT_DIR}/${look}-volume-day.png` });
    }
  });
}
