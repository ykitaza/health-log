import { KleeOne_400Regular } from '@expo-google-fonts/klee-one/400Regular';
import { NotoSansJP_400Regular } from '@expo-google-fonts/noto-sans-jp/400Regular';
import { NotoSansJP_500Medium } from '@expo-google-fonts/noto-sans-jp/500Medium';
import { NotoSansJP_700Bold } from '@expo-google-fonts/noto-sans-jp/700Bold';
import { ShipporiMinchoB1_800ExtraBold } from '@expo-google-fonts/shippori-mincho-b1/800ExtraBold';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { openDatabaseAsync } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRepositories, DB_NAME, Repositories } from '@/db';
import { dayOf } from '@/lib/date';
import { VisionNudge } from '@/lib/nudgeBridge';
import { countStepAsClose, goHomeFrom } from '@/lib/nudgeUsage';
import { openTarget } from '@/lib/steps';
import type { TodayOneProps } from '@/lib/todayOne';
import { TodayOne, TodayOneActions } from './TodayOne';
import { closeOutcome, loadTodayContext, TodayContext } from './todayContext';

/** 「この場面を見る」の道（vision://aspiration/<id>。開発用のアプリでは vision-dev://） */
export const sceneUrl = (id: string) => Linking.createURL(`aspiration/${id}`);

/**
 * 今日のひとつの入口（透過の Activity が AppRegistry.registerComponent('TodayOne', () => TodayOneRoot) で出す。登録は #398）。
 * expo-router の _layout.tsx の外で動くので、フォント・安全な余白・DB をここで用意する。
 * 出す前に、端末の設定（使った時間を出す・人生の残りの週・出さない時間）と、ネイティブの今日の記録を読む（#36）。
 * 「やった」は同じプロセスの SQLite に last_done_on を書き、次にアプリを開いたときの同期で送る
 */
export function TodayOneRoot(props: TodayOneProps) {
  const [loaded] = useFonts({ NotoSansJP_400Regular, NotoSansJP_500Medium, NotoSansJP_700Bold, KleeOne_400Regular, ShipporiMinchoB1_800ExtraBold });
  const [ctx, setCtx] = useState<TodayContext | null>(null);
  const repos = useRef<Repositories | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        repos.current = createRepositories(await openDatabaseAsync(DB_NAME));
      } catch {
        repos.current = null;
      }
      const c = await loadTodayContext(repos.current, props.app);
      if (alive) setCtx(c);
    })();
    return () => { alive = false; };
    // 出したときに1回だけ読む
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => VisionNudge?.closeTodayOne?.();
  const actions: TodayOneActions = {
    // 一歩の開く先を開いたら「閉じた」に数える（C1 は出さない。暗幕・戻る・「このまま見る」は数えない）
    openStep: async () => {
      if (!props.step) return false;
      const opened = await openTarget(props.step);
      if (opened) countStepAsClose(props.app);
      return opened;
    },
    recordClose: () => {
      const outcome = closeOutcome(props.app, ctx?.closeShown ?? false);
      if (outcome) void repos.current?.local.markCloseShown().catch(() => {});
      return outcome;
    },
    goHome: () => goHomeFrom(props.app),
    haptic: () => { try { VisionNudge?.confirmHaptic?.(); } catch { /* 触覚がなくても閉じる */ } },
    showScene: () => { void Linking.openURL(sceneUrl(props.aspiration.id)).finally(close); },
    close,
    done: async () => {
      if (!props.step) return;
      const db = repos.current ?? createRepositories(await openDatabaseAsync(DB_NAME));
      await db.aspirations.markStepDone(props.step.id, dayOf(new Date()));
    },
  };
  if (!loaded || !ctx) return null;
  return (
    <SafeAreaProvider>
      <TodayOne {...props} time={ctx.time} actions={actions} />
    </SafeAreaProvider>
  );
}
