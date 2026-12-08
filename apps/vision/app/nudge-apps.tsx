import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { BottomSheet } from '@/components/BottomSheet';
import { Icon } from '@/components/Icon';
import { Screen, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import { AppRow } from '@/features/nudge/AppRow';
import { useData, useRepos } from '@/hooks/data';
import { CHOOSABLE_MODES, DEFAULT_MODE, MODE_DESC, MODE_LABEL, NudgeApp, PRESET_APPS } from '@/lib/nudge';
import { LaunchableApp, VisionNudge } from '@/lib/nudgeBridge';
import { colors, space } from '@/theme';

/**
 * 出すアプリ（Figma v6 の F・F2）。アプリごとの出し方とトグル（オフは「オフ」）。行（トグル以外）を押すと出し方を選ぶ。
 * 出し方のシートに「出さない」は置かない（オンとオフはトグルだけ。オフのアプリで出し方を選ぶとオンになる。トグルでオンに戻すと 1日の最初の1回）。
 * 「＋ アプリを追加」は、ネイティブのモジュール（#398 の listLaunchableApps）があれば端末のアプリから、なければ決まった4つから選ぶ。
 * 保存したものは、hooks/nudgePush.ts がネイティブに写す（setConfig）
 */
export default function NudgeAppsScreen() {
  const repos = useRepos();
  const { data: apps } = useData((r) => r.nudge.listApps());
  const [editing, setEditing] = useState<NudgeApp | null>(null);
  const [adding, setAdding] = useState<LaunchableApp[] | null>(null);
  const toggle = async (a: NudgeApp, on: boolean) => {
    await repos.nudge.setApp(a.packageName, a.label, on ? DEFAULT_MODE : 'off');
  };

  const openAdd = async () => {
    let list: LaunchableApp[] = PRESET_APPS;
    try {
      if (VisionNudge?.listLaunchableApps) list = await VisionNudge.listLaunchableApps();
    } catch {
      // 読めなければ決まった4つ
    }
    const have = new Set((apps ?? []).map((a) => a.packageName));
    setAdding(list.filter((a) => !have.has(a.packageName)));
  };

  return (
    <Screen testID="nudge-apps-screen">
      <TopBar title="出すアプリ" onBack={() => router.back()} />
      <View style={{ marginTop: space.s }}>
        {(apps ?? []).map((a) => (
          <AppRow key={a.id} packageName={a.packageName} label={a.label} sub={MODE_LABEL[a.mode]} on={a.mode !== 'off'} onToggle={(v) => toggle(a, v)}
            onPress={() => setEditing(a)} testID={`app-${a.label}`} />
        ))}
        {apps && apps.length === 0 && <T variant="body" color={colors.sub} style={{ marginVertical: space.l }}>まだありません</T>}
      </View>
      <Pressable accessibilityRole="button" onPress={openAdd} testID="add-app"
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48, marginTop: space.l }, pressed && { opacity: 0.6 }]}>
        <Icon name="plus" color={colors.sub} />
        <T variant="body" color={colors.sub}>アプリを追加</T>
      </Pressable>

      <BottomSheet visible={!!editing} title={editing ? `${editing.label}の出し方` : ''} onClose={() => setEditing(null)} testID="app-mode-sheet">
        {/* 選ぶものを1つずつの行に、一言の説明（Figma v6 の F2） */}
        <View style={{ marginBottom: space.l }} accessibilityRole="radiogroup">
          {CHOOSABLE_MODES.map((m) => {
            const on = editing?.mode === m;
            return (
              <Pressable key={m} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${MODE_LABEL[m]}。${MODE_DESC[m]}`} testID={`app-mode-${m}`}
                onPress={async () => { if (editing) await repos.nudge.setApp(editing.packageName, editing.label, m); setEditing(null); }}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64, paddingVertical: space.s }, pressed && { opacity: 0.6 }]}>
                <View style={[s.radio, on && { borderColor: colors.ink, backgroundColor: colors.ink }]}>{on ? <View style={s.dot} /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="body">{MODE_LABEL[m]}</T>
                  <T variant="note" color={colors.sub}>{MODE_DESC[m]}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      <BottomSheet visible={!!adding} title="アプリを追加" onClose={() => setAdding(null)} testID="add-app-sheet">
        {adding && adding.length === 0 && <T variant="body" color={colors.sub} style={{ marginBottom: space.l }}>足せるアプリはありません</T>}
        <View style={{ marginBottom: space.l }}>
          {adding?.slice(0, 50).map((a) => (
            <Pressable key={a.packageName} accessibilityRole="button" accessibilityLabel={a.label} testID={`add-${a.label}`}
              onPress={async () => { await repos.nudge.setApp(a.packageName, a.label, DEFAULT_MODE); setAdding(null); }}
              style={({ pressed }) => [{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.m }, pressed && { opacity: 0.6 }]}>
              <AppIcon packageName={a.packageName} label={a.label} size={28} />
              <T variant="body" style={{ flex: 1 }}>{a.label}</T>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surface },
});
