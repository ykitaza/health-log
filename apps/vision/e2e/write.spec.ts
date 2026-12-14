import { expect, Page, test } from '@playwright/test';
import { byTest, see, setNow } from './helpers';

// 書く（D2・D2f・D2ex）→ はじめての O1・O2 → 一覧（D）→ 詳細（D1）→ 書き直す（D2b）・しまう・消す。設定（E）と出すアプリ（F）。今日のひとつ（I1・I1b）

async function writeFirst(page: Page) {
  await page.goto('/');
  await byTest(page, 'write').click();
  await expect(byTest(page, 'write-screen')).toBeVisible();
  // 場面の手がかりは押せるチップではなく、プレースホルダーと欄の下の1行
  // プレースホルダーは日替わりの具体例、欄の下に消えない1行（Figma v6 の D2）
  await expect(byTest(page, 'field-text')).toHaveAttribute('placeholder', /^例：/);
  await expect(page.getByText('いつ・どこで・だれと。大げさでも大丈夫')).toBeVisible();
  await expect(page.getByRole('button', { name: /書くヒント/ })).toHaveCount(0);
  await byTest(page, 'field-text').fill('職場で新しく知ったことを話したら、「それ詳しく」と頼られている');
  await byTest(page, 'field-self-image').fill('新しく知った技術を、自分の言葉で説明できる');
  // そのためにすること（続けること）と、それぞれの最初の一歩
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
  await byTest(page, 'more').click();
  await byTest(page, 'field-why').fill('面白いと思ったことを素直に話せたら、それで十分な気がする。');
  await byTest(page, 'category-work').click();
  await byTest(page, 'save').click();
}

test('はじめて書く：残すと出すアプリを選ぶ（O1）→ 許可のお願い（O2）→ 一覧', async ({ page }) => {
  await setNow(page);
  await writeFirst(page);
  await expect(byTest(page, 'pick-apps-sheet')).toBeVisible();
  await expect(byTest(page, 'pick-YouTube')).toBeVisible();
  await byTest(page, 'pick-apps-start').click();
  await expect(byTest(page, 'permission-sheet')).toBeVisible();
  // 説明は今の手順だけ。ボタンは行き先の名前（モジュールのない web では、先頭の手順から）
  await expect(byTest(page, 'permission-open')).toHaveText('アプリ情報を開く');
  await expect(byTest(page, 'permission-current-sub')).toHaveCount(1);
  await byTest(page, 'permission-later').click();
  await expect(byTest(page, 'permission-sheet')).toHaveCount(0);

  await expect(byTest(page, 'list-screen')).toBeVisible();
  await expect(byTest(page, 'aspiration')).toHaveCount(1);
  // 件数の行は出さない（v6）。メタは分野だけ
  await expect(byTest(page, 'balance')).toHaveCount(0);
  await expect(byTest(page, 'aspiration-meta')).toHaveText('仕事');

  // 設定（E）に、選んだアプリが出る。出し方はアプリごと（F）だけで、設定には出さない（v6）
  await byTest(page, 'open-settings').click();
  await expect(byTest(page, 'nudge-apps-value')).toHaveText('YouTube ほか1');
  await expect(byTest(page, 'mode-value')).toHaveCount(0);
  await expect(byTest(page, 'quiet-value')).toHaveText('なし');
});

test('詳細（D1）：一歩・やった・なぜ・言葉の移り変わり。書き直す（D2b）としまう・消す（詳細の最後の行）', async ({ page }) => {
  await setNow(page);
  await writeFirst(page);
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await byTest(page, 'aspiration').first().click();
  await expect(byTest(page, 'aspiration-screen')).toBeVisible();
  await expect(byTest(page, 'detail-text')).toHaveText('職場で新しく知ったことを話したら、「それ詳しく」と頼られている');
  await expect(byTest(page, 'detail-self-image')).toHaveText('新しく知った技術を、自分の言葉で説明できる');
  await expect(byTest(page, 'practice')).toHaveCount(2);
  await expect(byTest(page, 'practice').first()).toContainText('週に2本、技術記事を読む');
  await expect(byTest(page, 'step')).toHaveCount(2);
  await expect(byTest(page, 'step').first()).toContainText('Zenn のトレンド');
  await expect(byTest(page, 'detail-why')).toContainText('素直に話せたら');
  await expect(byTest(page, 'moments-empty')).toHaveText('叶ったら、日付と一言をここに残せます');
  await expect(byTest(page, 'history')).toHaveText('11/30 自分で書いた');

  // 「やった」は日付だけ（回数は出さない）
  await byTest(page, 'step').nth(1).getByTestId('step-done').click();
  await expect(byTest(page, 'step').nth(1)).toContainText('11/30 やった');

  // 書き直す
  await byTest(page, 'rewrite').click();
  await expect(see(page, '書き直す')).toBeVisible();
  await expect(byTest(page, 'field-text')).toHaveValue('職場で新しく知ったことを話したら、「それ詳しく」と頼られている');
  await expect(byTest(page, 'field-short-name')).toBeVisible();
  await expect(byTest(page, 'practice-text-1')).toHaveValue('読んだら3行メモを残す');
  await expect(byTest(page, 'first-step-text-1')).toHaveValue('読んだことを3行でメモする');
  await byTest(page, 'field-short-name').fill('職場で頼られる');
  await byTest(page, 'save').click();
  await expect(byTest(page, 'detail-short-name')).toHaveText('職場で頼られる');
  await expect(byTest(page, 'history')).toHaveText('11/30 自分で書いた → 11/30 書き直した');
  await expect(byTest(page, 'step').nth(1)).toContainText('11/30 やった');

  // しまう → 一覧の「しまってある場面」（数は出さない）。開くと見られて、戻せる
  await byTest(page, 'toggle-hidden').click();
  await expect(byTest(page, 'list-screen')).toBeVisible();
  await expect(byTest(page, 'hidden-count')).toHaveText('しまってある場面');
  await byTest(page, 'hidden-count').click();
  await byTest(page, 'hidden-list').getByTestId('aspiration').click();
  await expect(byTest(page, 'hidden-note')).toBeVisible();
  await expect(byTest(page, 'toggle-hidden')).toHaveText('戻す');

  // 書き直すには消すを置かない（消すのは詳細の最後の行だけ）
  await byTest(page, 'rewrite').click();
  await expect(byTest(page, 'delete')).toHaveCount(0);
  await page.getByRole('button', { name: '閉じる' }).filter({ visible: true }).first().click();

  // 消す：1回だけ確かめる（やめると何も消さない）
  await byTest(page, 'delete').click();
  await expect(byTest(page, 'confirm-delete')).toContainText('叶った瞬間・言葉の移り変わりも一緒に消えます');
  await byTest(page, 'delete-cancel').click();
  await expect(byTest(page, 'aspiration-screen')).toBeVisible();
  await byTest(page, 'delete').click();
  await byTest(page, 'delete-ok').click();
  await expect(byTest(page, 'first-screen')).toBeVisible();
});

test('例のプリントから書く（D2ex）：写真・文・することと最初の一歩が入っている', async ({ page }) => {
  await setNow(page);
  await page.goto('/');
  await byTest(page, 'example-morning_walk').click();
  await expect(byTest(page, 'write-photo')).toBeVisible();
  await expect(byTest(page, 'field-text')).toHaveValue('少し早く起きて、川沿いを歩いている');
  await expect(byTest(page, 'practice-text-0')).toHaveValue('朝の時間を少しずつ早める');
  await expect(byTest(page, 'first-step-text-0')).toHaveValue('寝る前にアラームを15分早める');
  await expect(byTest(page, 'first-step-target-0')).toContainText('アラーム ・ 時計');
  await byTest(page, 'save').click();
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await expect(byTest(page, 'aspiration')).toHaveCount(1);
  // 写真ありのプリント（写真なしの地ではない）
  await expect(byTest(page, 'aspiration').getByTestId('print-fallback')).toHaveCount(0);
  await expect(byTest(page, 'aspiration-meta')).toHaveText('ひとり');
});

test('書く：場面の文が空なら残さず、案内を出す。http の URL は断る', async ({ page }) => {
  await setNow(page);
  await page.goto('/write');
  await byTest(page, 'save').click();
  await expect(byTest(page, 'write-error')).toHaveText('どんな場面かを書いてください');
  await byTest(page, 'field-text').fill('後輩に聞かれて、図を描きながら落ち着いて説明できている');
  await byTest(page, 'practice-text-0').fill('考えを図にして話す');
  await byTest(page, 'first-step-add-0').click();
  await byTest(page, 'first-step-text-0').fill('説明したいことを1枚の図にしてみる');
  await byTest(page, 'first-step-target-0').click();
  await byTest(page, 'first-step-url-0').fill('http://example.com');
  await byTest(page, 'save').click();
  await expect(byTest(page, 'write-error')).toHaveText('URL は https:// で始まるもの（かアプリのリンク）にしてください');
});

test('出すアプリ（F）：トグルでオフにし、出し方を変え、アプリを足す。出さない時間を決める', async ({ page }) => {
  await setNow(page);
  await page.goto('/settings');
  await byTest(page, 'open-nudge-apps').click();
  await expect(byTest(page, 'nudge-apps-screen')).toBeVisible();
  await byTest(page, 'add-app').click();
  await byTest(page, 'add-YouTube').click();
  await byTest(page, 'add-app').click();
  await byTest(page, 'add-X').click();
  await expect(byTest(page, 'app-YouTube-mode')).toHaveText('開いたときと、20分ごと');
  await byTest(page, 'app-X-mode').click();
  await expect(byTest(page, 'app-mode-off')).toHaveCount(0);
  // 出し方は行と一言の説明
  await expect(byTest(page, 'app-mode-every_time')).toContainText('試すとき向け');
  await byTest(page, 'app-mode-after_20min').click();
  await expect(byTest(page, 'app-X-mode')).toHaveText('20分見たら1回');
  await byTest(page, 'app-YouTube-toggle').click();
  await expect(byTest(page, 'app-YouTube-mode')).toHaveText('オフ');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
  await expect(byTest(page, 'nudge-apps-value')).toHaveText('X');

  await byTest(page, 'open-quiet').click();
  await byTest(page, 'quiet-start').fill('23:00');
  await byTest(page, 'quiet-end').fill('7:00');
  await byTest(page, 'quiet-save').click();
  await expect(byTest(page, 'quiet-value')).toHaveText('23:00–7:00');
});

test('今日のひとつ（v8、開発用の画面）：開く先のある一歩は「代わりに」の枠のボタン。ない一歩は「やった」。場面の行を押すと場面へ', async ({ page }) => {
  await setNow(page);
  await writeFirst(page);
  await byTest(page, 'pick-apps-sheet').getByRole('button', { name: '閉じる' }).last().click();
  await page.goto('/dev/today-one');
  await expect(byTest(page, 'today-one-text')).toHaveText('職場で新しく知ったことを話したら、「それ詳しく」と頼られている');
  await expect(byTest(page, 'today-one-step')).toContainText('気になった技術記事を1本読む');
  await expect(byTest(page, 'today-one-step')).toContainText('代わりに');
  // 「この場面を見る」のボタンはない。下は「このまま見る」（文字）と「閉じる」（主ボタン）
  await expect(page.getByRole('button', { name: 'この場面を見る', exact: true })).toHaveCount(0);
  await expect(byTest(page, 'today-one-close')).toHaveText('このまま見る');
  await expect(byTest(page, 'today-one-home')).toHaveText('閉じる');
  // ネイティブのモジュールがない web では、時間の段は出さない
  await expect(byTest(page, 'today-one-time')).toHaveCount(0);

  await page.goto('/dev/today-one?step=none');
  await expect(byTest(page, 'today-one-step-text')).toHaveText('読んだことを3行でメモする');
  await expect(byTest(page, 'today-one-practice')).toHaveText('読んだら3行メモを残すの一歩');
  await byTest(page, 'today-one-do').click();
  await expect(byTest(page, 'today-one-done')).toBeVisible();
  await byTest(page, 'today-one-scene').click();
  await expect(byTest(page, 'aspiration-screen')).toBeVisible();
  await expect(byTest(page, 'step').nth(1)).toContainText('11/30 やった');
});
