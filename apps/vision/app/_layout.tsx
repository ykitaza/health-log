import { KleeOne_400Regular } from '@expo-google-fonts/klee-one/400Regular';
import { KleeOne_600SemiBold } from '@expo-google-fonts/klee-one/600SemiBold';
import { NotoSansJP_400Regular } from '@expo-google-fonts/noto-sans-jp/400Regular';
import { NotoSansJP_500Medium } from '@expo-google-fonts/noto-sans-jp/500Medium';
import { NotoSansJP_700Bold } from '@expo-google-fonts/noto-sans-jp/700Bold';
import { ShipporiMinchoB1_800ExtraBold } from '@expo-google-fonts/shippori-mincho-b1/800ExtraBold';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteDatabase, SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { DB_NAME, migrate } from '@/db';
import { AuthProvider } from '@/hooks/auth';
import { NudgePush } from '@/hooks/nudgePush';
import { PhotoProposalPrefetch } from '@/features/photoProposal/PhotoProposalPrefetch';
import { ShareReceiver } from '@/features/share/ShareReceiver';
import { SyncProvider } from '@/hooks/sync';
import { colors, motion } from '@/theme';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

async function onInit(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
}

// 地（明るいテーマだけ）
const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.paper, card: colors.paper, primary: colors.ink, text: colors.ink, border: colors.line },
};

/**
 * 入口。expo-router の Stack だけ（タブは作らない。一覧が入口）。深い画面は右から 0.25秒、動きを減らす設定ではフェード。
 * 画面の置き場所（app/）：index（一覧 D・はじめて D0。O1・O2 のシート）、aspiration/[id]（詳細 D1・D1z）、write（書く D2・D2f・D2ex・書き直す D2b。下から）、
 * settings（設定 E）、nudge-apps（出すアプリ F）、week（週のふりかえり W1）、life-weeks（人生の残りの週 E4）、dev/today-one（開発用：今日のひとつ I1・C1 を web で見る）。
 * あとで足すもの：シート D3・D4・D4c・D5（#397・#399）。
 * 今日のひとつ（TodayOne）は expo-router の画面ではなく、modules/vision-nudge の透過の Activity から出す（登録は index.ts）。
 * 出すアプリと候補は NudgePush がネイティブに写す
 */
export default function RootLayout() {
  // 文字は expo-font でアプリに入れる（Noto Sans JP・Klee One・Shippori Mincho B1。どれも SIL Open Font License 1.1）。使うウェイトだけ
  const [loaded, error] = useFonts({
    NotoSansJP_400Regular, NotoSansJP_500Medium, NotoSansJP_700Bold, KleeOne_400Regular, KleeOne_600SemiBold, ShipporiMinchoB1_800ExtraBold,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  const reduced = useReducedMotion();

  if (!loaded) return null;

  return (
    <SQLiteProvider databaseName={DB_NAME} onInit={onInit}>
      <AuthProvider>
        <SyncProvider>
          <NudgePush />
          <PhotoProposalPrefetch />
          <ThemeProvider value={theme}>
            <StatusBar style="dark" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.paper },
                animation: reduced ? 'fade' : 'ios_from_right',
                animationDuration: reduced ? motion.reducedFade : motion.duration,
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="write" options={{ animation: reduced ? 'fade' : 'slide_from_bottom' }} />
            </Stack>
            <ShareReceiver />
          </ThemeProvider>
        </SyncProvider>
      </AuthProvider>
    </SQLiteProvider>
  );
}
