import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { T } from '@/components/Text';
import { colors, space, TOUCH } from '@/theme';

/** チェックの行（D4・D4c の「Claude に渡すもの」）。墨ベタの四角に白いチェック。当たりは縦 48 */
export function CheckRow({ label, checked, onToggle, testID }: { label: string; checked: boolean; onToggle: () => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} aria-checked={checked} onPress={onToggle} testID={testID}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      <View style={[s.box, checked ? { backgroundColor: colors.ink, borderColor: colors.ink } : { borderColor: colors.border }]}>
        {checked && (
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.onInk} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M20 6 9 17l-5-5" />
          </Svg>
        )}
      </View>
      <T variant="body">{label}</T>
    </Pressable>
  );
}

export const CHECK_ROW_HEIGHT = TOUCH;

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: CHECK_ROW_HEIGHT },
  box: { width: 24, height: 24, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
