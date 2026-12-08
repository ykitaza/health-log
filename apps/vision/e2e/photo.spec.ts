import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserContext, expect, Page, test } from '@playwright/test';
import type { FakeSyncServer, ServerChange } from '../test-utils/fakeSyncServer';
import { byTest, createFakeSyncServer, setNow, signedInWith, uid } from './helpers';

// 届いた写真（MCP の suggest_photo）：場面の詳細で、今の写真と届いた写真を並べて選ぶ。画像はアプリが読む（サーバーは URL だけ）

const IMAGE_URL = 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1600&q=80';
const CREDIT = 'Photo by Annie Spratt on Unsplash';
const JPEG = readFileSync(join(__dirname, '..', 'assets', 'examples', 'morning_walk.jpg'));

/** 本人が書いた場面（写真なし）と、届いた写真を、サーバーに入れる */
function sceneWithProposal(server: FakeSyncServer, note = '朝の光が合いそう') {
  const id = uid('a', 1);
  const at = '2026-11-29T12:00:00.000Z';
  const base = { parent_id: null, changed_at: at, origin: 'mcp' as const, device_id: null };
  const changes: Omit<ServerChange, 'received_at' | 'seq'>[] = [
    { ...base, change_id: 'a-1', entity_type: 'aspiration', entity_id: id, op: 'create', origin: 'app',
      fields: { text: '少し早く起きて、川沿いを歩いている', reaction: '', why: '', category: 'solo', short_name: '朝の散歩', photo_id: null, hidden: false, origin: 'user' } },
    { ...base, change_id: 'b-1', entity_type: 'aspiration_version', entity_id: uid('b', 1), op: 'create', origin: 'app',
      fields: { aspiration_id: id, kind: 'written', text: '少し早く起きて、川沿いを歩いている', reaction: '', why: '', short_name: '朝の散歩', note: '', status: 'adopted', decided_at: at } },
    { ...base, change_id: 'p-1', entity_type: 'photo_proposal', entity_id: uid('c', 9), op: 'create',
      fields: { aspiration_id: id, image_url: IMAGE_URL, credit: CREDIT, source_page_url: 'https://unsplash.com/photos/x', note, status: 'proposed' } },
  ];
  server.setClock(() => at);
  server.append(changes);
  server.setClock(() => new Date().toISOString());
  return id;
}

/** 写真のサイトの代わり（ok が false なら HTML を返す） */
async function routeImage(context: BrowserContext, ok: { value: boolean }) {
  await context.route(/^https:\/\/images\.unsplash\.com\//, (route) => route.fulfill(ok.value
    ? { status: 200, contentType: 'image/jpeg', body: JPEG, headers: { 'Access-Control-Allow-Origin': '*' } }
    : { status: 200, contentType: 'text/html', body: '<html></html>', headers: { 'Access-Control-Allow-Origin': '*' } }));
}

async function signIn(page: Page) {
  await page.goto('/');
  await byTest(page, 'open-settings').click();
  await byTest(page, 'signin').click();
  await expect(byTest(page, 'account-status')).toHaveText('ログインしています');
  await page.getByRole('button', { name: '戻る' }).filter({ visible: true }).click();
}

test('届いた写真を「この写真にする」と、場面の写真になりクレジットが小さく出る。選んだことがサーバーに届く', async ({ page, context }) => {
  const server = createFakeSyncServer();
  const id = sceneWithProposal(server);
  await signedInWith(page, context, server);
  await routeImage(context, { value: true });
  await setNow(page);
  await signIn(page);
  await expect(byTest(page, 'aspiration-meta')).toContainText('Claude から届いた');
  await byTest(page, 'aspiration').click();

  const sheet = byTest(page, 'photo-proposal-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('今の写真');
  await expect(sheet).toContainText('届いた写真');
  await expect(byTest(page, 'photo-proposal-credit')).toHaveText(`写真：${CREDIT}`);
  await expect(byTest(page, 'photo-proposal-note')).toHaveText('朝の光が合いそう');
  // クレジットはリンクにしない
  await expect(sheet.getByRole('link')).toHaveCount(0);
  await expect(byTest(page, 'photo-proposed')).toBeVisible();
  // 選ぶまでは、場面の写真は変わらない
  await expect(byTest(page, 'photo-credit')).toHaveCount(0);
  await byTest(page, 'photo-adopt').click();
  await expect(byTest(page, 'photo-proposal-sheet')).toHaveCount(0);
  await expect(byTest(page, 'photo-credit')).toHaveText(`写真：${CREDIT}`);
  await expect(byTest(page, 'detail-print').getByTestId('print-fallback')).toHaveCount(0);

  await expect.poll(() => server.state('photo_proposal', uid('c', 9))?.fields.status).toBe('adopted');
  await expect.poll(() => server.state('aspiration', id)?.fields.photo_id).toBeTruthy();
  const photoId = String(server.state('aspiration', id)!.fields.photo_id);
  expect(server.state('photo', photoId)?.fields).toMatchObject({ storage: 'device', credit: CREDIT, source_url: 'https://unsplash.com/photos/x' });
});

test('読み込めなければ静かに「もう一度」。今のままにすると写真は変わらない', async ({ page, context }) => {
  const server = createFakeSyncServer();
  sceneWithProposal(server, '');
  const ok = { value: false };
  await signedInWith(page, context, server);
  await routeImage(context, ok);
  await setNow(page);
  await signIn(page);
  await byTest(page, 'aspiration').click();
  await expect(byTest(page, 'photo-failed')).toBeVisible();
  await expect(byTest(page, 'photo-failed')).toContainText('写真を読み込めませんでした');
  await expect(byTest(page, 'photo-adopt')).toHaveAttribute('aria-disabled', 'true');
  ok.value = true;
  await byTest(page, 'photo-retry').click();
  await expect(byTest(page, 'photo-proposed')).toBeVisible();
  await byTest(page, 'photo-keep').click();
  await expect(byTest(page, 'photo-proposal-sheet')).toHaveCount(0);
  await expect(byTest(page, 'photo-credit')).toHaveCount(0);
  await expect(byTest(page, 'detail-print').getByTestId('print-fallback')).toBeVisible();
  await expect.poll(() => server.state('photo_proposal', uid('c', 9))?.fields.status).toBe('kept');
});
