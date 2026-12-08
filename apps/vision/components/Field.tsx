import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, radius, space, type } from '@/theme';
import { T } from './Text';

/**
 * 入力欄（v5 の Field）。見出し、任意のラベル、入力（白地に枠）、補足。
 * hand は本人の言葉の欄（場面の文・なぜ・一言）で、Klee One で書く。使うのは #396 の書く画面から
 */
export function Field({ label, optional, hint, hand, multiline, style, ...rest }: TextInputProps & {
  label: string; optional?: boolean; hint?: string; hand?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: space.s }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s }}>
        <T variant="bodyM">{label}</T>
        {optional && <T variant="small" color={colors.sub}>任意</T>}
      </View>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.sub}
        multiline={multiline}
        {...rest}
        style={[hand ? type.hand : type.body, s.input, multiline && { minHeight: 96, textAlignVertical: 'top' }]}
      />
      {hint ? <T variant="note" color={colors.sub}>{hint}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  input: {
    color: colors.ink, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button,
    minHeight: 48, paddingHorizontal: space.m, paddingVertical: space.s, letterSpacing: 0,
  },
});
