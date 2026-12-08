import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo } from 'react';
import { createRepositories } from '@/db';
import { onLocalWrite } from '@/db/serial';
import { VisionNudge } from '@/lib/nudgeBridge';
import { pushNudge, recordPush } from '@/lib/nudgePush';
import { onRemoteChange } from '@/lib/sync/events';

/**
 * 起動のとき・書いたとき・同期で受け取ったときに、出すアプリと今日のひとつの候補をネイティブに写す（lib/nudgePush.ts）。
 * 続けて書いたときは、まとめて1回にする。モジュールがない（web・jest・E2E）ときは何もしない
 */
export function useNudgePush() {
  const db = useSQLiteContext();
  const repos = useMemo(() => createRepositories(db), [db]);
  useEffect(() => {
    if (!VisionNudge?.setConfig) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        pushNudge(repos).then((pushed) => { if (pushed) recordPush(null); }, (e) => {
          // 黙って捨てない：設定の「今日のひとつの状態」に出し、logcat（ReactNativeJS）にも出す
          recordPush(e);
          console.warn('今日のひとつの設定と候補を写せませんでした', e);
        });
      }, 500);
    };
    schedule();
    const offLocal = onLocalWrite(db, schedule);
    const offRemote = onRemoteChange(schedule);
    return () => {
      if (timer) clearTimeout(timer);
      offLocal();
      offRemote();
    };
  }, [db, repos]);
}

/** _layout.tsx の SQLiteProvider の中に置く */
export function NudgePush() {
  useNudgePush();
  return null;
}
