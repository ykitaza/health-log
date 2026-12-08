import { BrowserContext, Page } from '@playwright/test';
import { createFakeSyncServer, FakeSyncServer, ServerChange } from '../test-utils/fakeSyncServer';
import { fakeAccessToken } from '../test-utils/fakeToken';
import { fakeCognito, fakeLoginPopup } from './login';

/** テストの「今」。2026-11-30（月）の日本時間 10 時 */
export const NOW = '2026-11-30T10:00:00+09:00';

/** 端末の時刻を固定する（タイマーはふつうに進む） */
export async function setNow(page: Page, iso = NOW) {
  await page.clock.setFixedTime(new Date(iso));
}

export const byTest = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
export const see = (page: Page, text: string | RegExp) => page.getByText(text, { exact: typeof text === 'string' }).filter({ visible: true });

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, accept', 'Access-Control-Allow-Methods': 'GET, POST' };

/** アプリ用の API（偽の execute-api。書き出しのときの EXPO_PUBLIC_VISION_API_URL）を、偽の同期サーバーにつなぐ */
export async function routeSyncServer(context: BrowserContext, server: FakeSyncServer) {
  await context.route(/^https:\/\/[^/]+\.execute-api\.[^/]+\.amazonaws\.com\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: CORS }); return; }
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    const res = server.handle(req.method(), req.url(), body);
    await route.fulfill({ status: res.status, contentType: 'application/json', body: JSON.stringify(res.body), headers: CORS });
  });
}

/** 偽のログイン（本物の Cognito には当てない）と、偽の同期サーバー */
export async function signedInWith(page: Page, context: BrowserContext, server: FakeSyncServer) {
  const token = { status: 200, body: { access_token: fakeAccessToken('user-a'), refresh_token: 'r', expires_in: 3600, token_type: 'Bearer' } };
  await fakeCognito(context, token);
  await fakeLoginPopup(page, { code: 'test-code' });
  // fakeCognito は execute-api を止めるので、そのあとに偽のサーバーをつなぎ直す（後に足したものが先に当たる）
  await routeSyncServer(context, server);
}

/** テスト用の UUID（kind：a 場面・b 版・c 一歩） */
export const uid = (kind: 'a' | 'b' | 'c', n: number) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Claude と考えた場面（MCP の add_aspiration と同じく、場面・届いた版・一歩）を、サーバーに入れる。返すのは場面の ID */
export function mcpAspiration(server: FakeSyncServer, n: number, o: { text: string; category?: string | null; shortName?: string; step?: string }) {
  const id = uid('a', n);
  const at = '2026-11-29T12:00:00.000Z';
  const changes: Omit<ServerChange, 'received_at' | 'seq'>[] = [
    {
      change_id: `a-${n}`, entity_type: 'aspiration', entity_id: id, parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
      fields: { text: o.text, reaction: '', why: '', category: o.category ?? null, short_name: o.shortName ?? '', photo_id: null, hidden: false, origin: 'claude' },
    },
    {
      change_id: `b-${n}`, entity_type: 'aspiration_version', entity_id: uid('b', n), parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
      fields: { aspiration_id: id, kind: 'claude_drafted', text: o.text, reaction: '', why: '', short_name: o.shortName ?? '', note: '', status: 'proposed', decided_at: null },
    },
  ];
  if (o.step) {
    changes.push({
      change_id: `c-${n}`, entity_type: 'small_step', entity_id: uid('c', n), parent_id: null, op: 'create', changed_at: at, origin: 'mcp', device_id: null,
      fields: { aspiration_id: id, text: o.step, target_kind: 'none', target_url: null, target_package: null, target_label: null, minutes: 5, sort_order: 0, last_done_on: null },
    });
  }
  server.setClock(() => at);
  server.append(changes);
  server.setClock(() => new Date().toISOString());
  return id;
}

export { createFakeSyncServer };
