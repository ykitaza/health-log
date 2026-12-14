// 端末だけに置く小さな設定（同期しない。sync_meta に置く。ことばの db/repositories/local.ts と同じ作り）
import { ChatApp, DEFAULT_CHAT_APP, isChatApp } from '@/lib/chat';
import { DEFAULT_LIFE_AGE, LIFE_AGES, parseBirth } from '@/lib/timeClose';
import { serializeWrites } from '../serial';
import type { Db } from '../types';

const KEYS = {
  /** 設定の「使う AI」（Claude・ChatGPT）。考える・見直すで開くアプリ */
  chatApp: 'chat.app',
  /** 設定の「使った時間を出す」（#36）。'0' ならオフ。既定はオン */
  showUsed: 'time.show_used',
  /** 設定の通知（#36・N1 / N1-月）：朝の通知（既定オン）・月曜の先週のまとめ（既定オフ） */
  notifyMorning: 'notify.morning',
  notifyMonday: 'notify.monday',
  /** 人生の残りの週（#36・v7 E4）：オンか・生まれた年月（YYYY-MM）・何歳まで */
  lifeOn: 'life.on',
  lifeBirth: 'life.birth',
  lifeAge: 'life.age',
  /** 閉じた瞬間（C1）を一度でも見せたか（「はじめての 1回」を2回出さない） */
  closeShown: 'close.shown',
} as const;

/** 「時間と閉じる」の端末だけの設定（同期しない・送らない） */
export type TimeSettings = {
  showUsed: boolean;
  notify: { morning: boolean; monday: boolean };
  life: { on: boolean; birth: string | null; age: number };
};

export function localRepository(db: Db) {
  const meta = async (key: string) =>
    (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM sync_meta WHERE key = ?', [key]))?.value ?? null;

  const put = (key: string, value: string) =>
    db.runAsync('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);

  const repo = {
    /** 使う AI。決めていない・知らない値なら Claude */
    async chatApp(): Promise<ChatApp> {
      const v = await meta(KEYS.chatApp);
      return isChatApp(v) ? v : DEFAULT_CHAT_APP;
    },
    async setChatApp(app: ChatApp): Promise<void> {
      await put(KEYS.chatApp, app);
    },
    /** 「時間と閉じる」の設定。生まれた年月が読めなければ、人生の残りの週はオフ */
    async timeSettings(): Promise<TimeSettings> {
      const [showUsed, notifyMorning, notifyMonday, on, birth, age] = await Promise.all([
        meta(KEYS.showUsed), meta(KEYS.notifyMorning), meta(KEYS.notifyMonday),
        meta(KEYS.lifeOn), meta(KEYS.lifeBirth), meta(KEYS.lifeAge),
      ]);
      const validBirth = parseBirth(birth) ? birth : null;
      const n = Number(age);
      return {
        showUsed: showUsed !== '0',
        notify: { morning: notifyMorning !== '0', monday: notifyMonday === '1' },
        life: { on: on === '1' && !!validBirth, birth: validBirth, age: (LIFE_AGES as readonly number[]).includes(n) ? n : DEFAULT_LIFE_AGE },
      };
    },
    async setShowUsed(on: boolean): Promise<void> {
      await put(KEYS.showUsed, on ? '1' : '0');
    },
    async setNotifyMorning(on: boolean): Promise<void> {
      await put(KEYS.notifyMorning, on ? '1' : '0');
    },
    async setNotifyMonday(on: boolean): Promise<void> {
      await put(KEYS.notifyMonday, on ? '1' : '0');
    },
    async setLife(life: { on: boolean; birth: string | null; age: number }): Promise<void> {
      await put(KEYS.lifeOn, life.on ? '1' : '0');
      if (life.birth) await put(KEYS.lifeBirth, life.birth);
      await put(KEYS.lifeAge, String(life.age));
    },
    async closeShown(): Promise<boolean> {
      return (await meta(KEYS.closeShown)) === '1';
    },
    async markCloseShown(): Promise<void> {
      await put(KEYS.closeShown, '1');
    },
  };
  // 書いたら画面（useData）が読み直すように、serializeWrites で包む
  return serializeWrites(db, repo, ['setChatApp', 'setShowUsed', 'setNotifyMorning', 'setNotifyMonday', 'setLife', 'markCloseShown']);
}

export type LocalRepository = ReturnType<typeof localRepository>;
