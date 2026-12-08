import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, IconButton } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { useArrivedSheet } from '@/components/claude/ArrivedSheet';
import { useThinkSheet } from '@/components/claude/ThinkSheet';
import { EmptyPrint, Print } from '@/components/Print';
import { Screen, SectionTitle, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import type { AspirationItem } from '@/db/repositories/aspirations';
import { PermissionSheet } from '@/features/onboarding/PermissionSheet';
import { PickAppsSheet } from '@/features/onboarding/PickAppsSheet';
import { useData } from '@/hooks/data';
import { displayName, EXAMPLES, metaLine, splitHidden } from '@/lib/aspirations';
import { EXAMPLE_PHOTOS } from '@/lib/examplePhotos';
import { colors, space } from '@/theme';

/**
 * 一覧（Figma v6 の D）。場面が0件なら、はじめて（D0）の形で出す。
 * 場面が先に見えるよう、「自分で書く」「Claude と考える」は下に固定する（D0 はまん中のまま）。件数は出さない（叶ったは落款だけ）。
 * プリントを押すと詳細（D1）。最下部の「しまってある場面」を押すと、しまった場面を開いて見られる（消さない）。
 * はじめて最初の場面を残して戻ったとき（params.welcome）は、出すアプリを選ぶ（O1）→ 許可のお願い（O2）を出す。
 * 叶った（D3）は #397。Claude と考える（D4c）・Claude と考えた場面が届いたとき（D5）は components/claude/
 */
export default function HomeScreen() {
  const { data } = useData((r) => r.aspirations.list());
  const [showHidden, setShowHidden] = useState(false);
  const params = useLocalSearchParams<{ welcome?: string }>();
  const [onboarding, setOnboarding] = useState<'apps' | 'permission' | null>(null);
  const think = useThinkSheet(data?.filter((a) => !a.hidden).length ?? 0);
  const arrived = useArrivedSheet({ blocked: think.visible || onboarding !== null });

  useEffect(() => {
    if (params.welcome !== '1') return;
    setOnboarding('apps');
    router.setParams({ welcome: undefined });
  }, [params.welcome]);

  const sheets = (
    <>
      <PickAppsSheet visible={onboarding === 'apps'} onClose={() => setOnboarding(null)} onDone={() => setOnboarding('permission')} />
      <PermissionSheet visible={onboarding === 'permission'} onClose={() => setOnboarding(null)} />
      {think.sheet}
      {arrived.sheet}
    </>
  );

  const header = <TopBar title="ひのめ" large right={<IconButton name="settings" label="設定" onPress={() => router.push('/settings')} style={{ marginRight: -space.m }} testID="open-settings" />} />;
  const actions = (
    <View style={s.actions}>
      <Button label="自分で書く" onPress={() => router.push('/write')} style={{ flex: 1 }} testID="write" />
      <Button label={think.label} variant="secondary" onPress={think.open} style={{ flex: 1 }} testID="think" />
    </View>
  );

  if (!data) return <Screen testID="loading">{null}</Screen>;

  if (data.length === 0) {
    return (
      <Screen testID="first-screen">
        {header}
        <View style={{ marginTop: space.l }}>
          <EmptyPrint text="最初の場面を書いてみましょう" testID="empty-print" />
        </View>
        <View style={{ marginTop: space.xl }}>{actions}</View>
          <SectionTitle title="たとえば" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.l, paddingRight: space.xl }} style={{ marginHorizontal: -space.xs }}>
          {EXAMPLES.map((e) => (
            <Pressable key={e.key} accessibilityRole="button" accessibilityLabel={`例：${e.text}`} testID={`example-${e.key}`}
              onPress={() => router.push({ pathname: '/write', params: { example: e.key } })}
              style={({ pressed }) => [s.example, pressed && { opacity: 0.7 }]}>
              <Print size="S" photo={EXAMPLE_PHOTOS[e.key]} name={e.text} category={e.category} />
              <T variant="hand" style={{ letterSpacing: 0 }}>{e.lines.join('\n')}</T>
            </Pressable>
          ))}
        </ScrollView>
        {sheets}
      </Screen>
    );
  }

  const { shown } = splitHidden(data);
  const hiddenItems = data.filter((a) => a.hidden);
  return (
    <Screen testID="list-screen" footer={actions}>
      {header}
      <View style={{ gap: space.xxl, marginTop: space.l }}>
        {shown.map((a) => <AspirationCard key={a.id} a={a} />)}
      </View>
      {hiddenItems.length > 0 && (
        <View style={s.hidden}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHidden }} onPress={() => setShowHidden(!showHidden)}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.xs }} testID="hidden-count">
            <T variant="note" color={colors.sub}>しまってある場面</T>
            <View style={{ transform: [{ rotate: showHidden ? '-90deg' : '90deg' }] }}><Icon name="chevronRight" size={18} color={colors.sub} /></View>
          </Pressable>
          {showHidden && (
            <View style={{ gap: space.xxl, marginTop: space.l }} testID="hidden-list">
              {hiddenItems.map((a) => <AspirationCard key={a.id} a={a} />)}
            </View>
          )}
        </View>
      )}
      {sheets}
    </Screen>
  );
}

/** 一覧の場面1つ（プリント・場面の文・メタ）。押すと詳細 */
function AspirationCard({ a }: { a: AspirationItem }) {
  const meta = metaLine(a);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a.text} testID="aspiration"
      onPress={() => router.push({ pathname: '/aspiration/[id]', params: { id: a.id } })}
      style={({ pressed }) => [{ gap: space.m }, pressed && { opacity: 0.8 }]}>
      <Print size="M" photo={a.photoUri ? { uri: a.photoUri } : null} name={displayName(a)} category={a.category} sealed={a.realized > 0} />
      <View style={{ gap: space.xs }}>
        <T variant="handList" numberOfLines={2} style={{ letterSpacing: 0 }} testID="aspiration-text">{a.text}</T>
        {meta ? <T variant="small" color={colors.sub} testID="aspiration-meta">{meta}</T> : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.m },
  example: { width: 168, gap: space.s },
  hidden: { marginTop: space.xxl, paddingTop: space.s, borderTopWidth: 1, borderTopColor: colors.line },
});
