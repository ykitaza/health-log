import { KleeOne_400Regular } from '@expo-google-fonts/klee-one/400Regular';
import { NotoSansJP_400Regular } from '@expo-google-fonts/noto-sans-jp/400Regular';
import { NotoSansJP_500Medium } from '@expo-google-fonts/noto-sans-jp/500Medium';
import { ShipporiMinchoB1_800ExtraBold } from '@expo-google-fonts/shippori-mincho-b1/800ExtraBold';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { openDatabaseAsync } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRepositories, DB_NAME } from '@/db';
import { dayOf } from '@/lib/date';
import { VisionNudge } from '@/lib/nudgeBridge';
import { closeToHome, countStepAsClose } from '@/lib/nudgeUsage';
import { openTarget } from '@/lib/steps';
import type { TodayOneProps } from '@/lib/todayOne';
import { TodayOne, TodayOneActions } from './TodayOne';

/** 「この場面を見る」の道（vision://aspiration/<id>。開発用のアプリでは vision-dev://） */
export const sceneUrl = (id: string) => Linking.createURL(`aspiration/${id}`);

/**
 * 今日のひとつの入口（透過の Activity が AppRegistry.registerComponent('TodayOne', () => TodayOneRoot) で出す。登録は #398）。
 * expo-router の _layout.tsx の外で動くので、フォント・安全な余白・DB をここで用意する。
 * 「やった」は同じプロセスの SQLite に last_done_on を書き、次にアプリを開いたときの同期で送る
 */
export function TodayOneRoot(props: TodayOneProps) {
  const [loaded] = useFonts({ NotoSansJP_400Regular, NotoSansJP_500Medium, KleeOne_400Regular, ShipporiMinchoB1_800ExtraBold });
  const close = () => VisionNudge?.closeTodayOne?.();
  const actions: TodayOneActions = {
    // 一歩の開く先を開いたら「閉じた」に数える（暗幕・戻る・「このまま見る」は数えない）
    openStep: async () => {
      if (!props.step) return false;
      const opened = await openTarget(props.step);
      if (opened) countStepAsClose(props.app);
      return opened;
    },
    closeToHome: () => closeToHome(props.app),
    showScene: () => { void Linking.openURL(sceneUrl(props.aspiration.id)).finally(close); },
    close,
    done: async () => {
      if (!props.step) return;
      const db = await openDatabaseAsync(DB_NAME);
      await createRepositories(db).aspirations.markStepDone(props.step.id, dayOf(new Date()));
    },
  };
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <TodayOne {...props} actions={actions} />
    </SafeAreaProvider>
  );
}
