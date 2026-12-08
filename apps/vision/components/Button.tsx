import { ActivityIndicator, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { colors, radius, space, TOUCH } from '@/theme';
import { Icon, IconName } from './Icon';
import { T } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'text';

/**
 * ボタン（v5 の Button）。primary は墨ベタに白字（1画面に1つ）、secondary は白地に枠と墨字、text は補足の色の文字だけ。
 * 高さ 48、角丸 10。差し色の青は使わない
 */
export function Button({ label, onPress, variant = 'primary', disabled, busy, style, testID, accessibilityLabel }: {
  label: string; onPress: () => void; variant?: ButtonVariant; disabled?: boolean; busy?: boolean;
  style?: StyleProp<ViewStyle>; testID?: string; accessibilityLabel?: string;
}) {
  const fg = variant === 'primary' ? colors.onInk : variant === 'secondary' ? colors.ink : colors.sub;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!disabled || !!busy }}
      onPress={onPress} disabled={disabled || busy} testID={testID}
      style={({ pressed }) => [s.button, VARIANT_STYLES[variant], (disabled || busy) && { opacity: 0.4 }, pressed && { opacity: 0.75 }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <T variant="bodyM" color={fg} numberOfLines={1}>{label}</T>}
    </Pressable>
  );
}

const VARIANT_STYLES: Record<ButtonVariant, ViewStyle> = {
  primary: { backgroundColor: colors.ink },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  text: { paddingHorizontal: space.s },
};

/** アイコンだけのボタン（戻る・閉じる・歯車）。当たりは 48 */
export function IconButton({ name, label, onPress, color = colors.ink, style, testID }: {
  name: IconName; label: string; onPress: () => void; color?: string; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID}
      style={({ pressed }) => [s.icon, pressed && { opacity: 0.6 }, style]}>
      <Icon name={name} color={color} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: { minHeight: TOUCH, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.l },
  icon: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
