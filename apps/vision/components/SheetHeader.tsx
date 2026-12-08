import { StyleSheet, View } from 'react-native';
import { colors, space } from '@/theme';
import { IconButton } from './Button';
import { T } from './Text';

/**
 * シートの上（v5 の SheetHeader）。取っ手・見出し・閉じる。
 * シートそのもの（下から 0.25秒、暗幕、Reanimated）は、ことばの ChatSheet と同じ作りで #396・#397・#399 で足す
 */
export function SheetHeader({ title, onClose, testID }: { title: string; onClose: () => void; testID?: string }) {
  return (
    <View testID={testID}>
      <View style={s.handle} />
      <View style={s.row}>
        <T variant="bodyM" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
        <IconButton name="close" label="閉じる" onPress={onClose} style={{ marginRight: -space.m }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: space.s, marginBottom: space.s },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
