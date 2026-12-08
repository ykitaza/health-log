import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { colors, radius, space } from '@/theme';
import { T } from './Text';

/** チップの見た目は 40。押せる範囲を縦 48 に（上下 4） */
export const CHIP_SLOP = { top: 4, bottom: 4 } as const;

/** チップ（v5 の Chip。off は白地に枠、on は墨ベタに白字）。分野・日付で使う。icon は名前の左（開く先のアプリのアイコン） */
export function Chip({ label, selected = false, onPress, testID, accessibilityLabel, icon }: {
  label: string; selected?: boolean; onPress: () => void; testID?: string; accessibilityLabel?: string; icon?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected }} aria-selected={selected}
      onPress={onPress} testID={testID} hitSlop={CHIP_SLOP}
      style={({ pressed }) => [s.chip, icon ? s.withIcon : null, selected ? s.on : s.off, pressed && { opacity: 0.7 }]}
    >
      {icon}
      <T variant="note" color={selected ? colors.onInk : colors.ink}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { minHeight: 40, borderRadius: radius.pill, paddingHorizontal: space.l, alignItems: 'center', justifyContent: 'center' },
  withIcon: { flexDirection: 'row', gap: space.s, paddingLeft: space.s + 2 },
  off: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  on: { backgroundColor: colors.ink, borderWidth: 1, borderColor: colors.ink },
});
