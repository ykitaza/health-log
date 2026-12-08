import { expect, test } from '@playwright/test';
import { button, openTrainingTrend } from './helpers';
import { AT, change, EXERCISE, mcp, openWith, workout } from './seed';

// 種目の主・補助の筋肉（#376 の 1 段目：データの形）。部位の量（推移の色分けの札）は、筋肉をまとまり（6 軸）に足し合わせた数になる。
// 数え方は jest（lib/__tests__/muscles.test.ts・partVolume.test.ts と共有の testdata/training/part_sets.json）。ここは画面に出ること：
// - デッドリフト（初期の筋肉：主は腰、補助はお尻・もも裏・僧帽筋・前腕）：背中 1、脚 0.5。補助の前腕は腕に足さない
// - ハンマーカール（初期の筋肉：主は前腕、補助は上腕二頭筋）：腕 1
// - MCP で筋肉を変えたベンチプレス（主を大胸筋と上腕三頭筋、補助なし）：胸 1・腕 1（同期で届いた筋肉で数える。肩の補助はなくなる）
// SHOT_DIR を渡したときだけ画面写しを撮る

const DEADLIFT = '2b2e0dc4-c98d-4656-95f6-e9a21cf03004';
const HAMMER = '295306fe-33cf-4994-9e57-59e4510b3816';

test('部位の量は、種目の筋肉をまとまりに足し合わせる（補助の前腕は腕に足さない。MCP で変えた筋肉も同期で届く）', async ({ page, context }) => {
  test.setTimeout(120_000);
  await openWith(page, context, [
    ...workout('2026-11-04', DEADLIFT, 3), ...workout('2026-11-04', HAMMER, 2), ...workout('2026-11-04', EXERCISE.bench, 2),
    { ...mcp, change_id: crypto.randomUUID(), entity_type: 'exercise', entity_id: EXERCISE.bench, op: 'update', changed_at: AT,
      fields: { primary_muscles: ['chest', 'triceps'], secondary_muscles: [] } } as ReturnType<typeof change>,
  ]);
  await openTrainingTrend(page);
  const card = page.getByTestId('trend-volume').filter({ visible: true });
  await card.scrollIntoViewIfNeeded();
  await button(page, '週').click();
  await page.getByRole('button', { name: /^11月2日からの週 / }).filter({ visible: true }).click();
  const detail = page.getByTestId('volume-week-detail').filter({ visible: true });
  // 背中 3（デッドリフト）、脚 1.5（デッドリフトの補助 0.5 × 3）、腕 4（ハンマーカール 2 ＋ ベンチプレスの主の上腕三頭筋 2）、胸 2。
  // デッドリフトの補助の前腕は腕に足さず、ベンチプレスは筋肉を保存したので肩の補助（前の既定）はなくなる
  await expect(detail).toContainText('背中3セット');
  await expect(detail).toContainText('脚1.5セット');
  await expect(detail).toContainText('腕4セット');
  await expect(detail).toContainText('胸2セット');
  await expect(detail).not.toContainText('肩');
  if (process.env.SHOT_DIR) await card.screenshot({ path: `${process.env.SHOT_DIR}/muscles-volume-week.png` });
});
