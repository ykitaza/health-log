// 端末だけに置く小さな設定（同期しない。sync_meta に置く。ことばの db/repositories/local.ts と同じ作り）
import { ChatApp, DEFAULT_CHAT_APP, isChatApp } from '@/lib/chat';
import { serializeWrites } from '../serial';
import type { Db } from '../types';

const KEYS = {
  /** 設定の「使う AI」（Claude・ChatGPT）。考える・見直すで開くアプリ */
  chatApp: 'chat.app',
} as const;

export function localRepository(db: Db) {
  const meta = async (key: string) =>
    (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM sync_meta WHERE key = ?', [key]))?.value ?? null;

  const repo = {
    /** 使う AI。決めていない・知らない値なら Claude */
    async chatApp(): Promise<ChatApp> {
      const v = await meta(KEYS.chatApp);
      return isChatApp(v) ? v : DEFAULT_CHAT_APP;
    },
    async setChatApp(app: ChatApp): Promise<void> {
      await db.runAsync('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [KEYS.chatApp, app]);
    },
  };
  // 書いたら画面（useData）が読み直すように、serializeWrites で包む
  return serializeWrites(db, repo, ['setChatApp']);
}

export type LocalRepository = ReturnType<typeof localRepository>;
