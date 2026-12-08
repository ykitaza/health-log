import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { T } from '@/components/Text';
import { colors, space } from '@/theme';

/**
 * 出すアプリの行（O1・F）。左にアプリのアイコン（読めなければ頭文字のタイル。components/AppIcon.tsx）、名前と出し方、右にトグル
 */
export function AppRow({ packageName, label, sub, on, onToggle, onPress, testID }: {
  packageName: string; label: string; sub?: string; on: boolean; onToggle: (on: boolean) => void; onPress?: () => void; testID?: string;
}) {
  return (
    <View style={s.row} testID={testID}>
      {/* 行（トグル以外）全体を押せる（v6） */}
      <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={sub ? `${label}。${sub}` : label} onPress={onPress} disabled={!onPress}
        style={({ pressed }) => [s.main, pressed && { opacity: 0.6 }]}>
        <AppIcon packageName={packageName} label={label} size={32} testID={testID ? `${testID}-icon` : undefined} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="body">{label}</T>
          {sub ? <T variant="note" color={colors.sub} testID={testID ? `${testID}-mode` : undefined}>{sub}</T> : null}
        </View>
      </Pressable>
      <Switch
        accessibilityLabel={`${label}を開いたときに出す`} value={on} onValueChange={onToggle}
        trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line}
        testID={testID ? `${testID}-toggle` : undefined}
      />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64 },});
