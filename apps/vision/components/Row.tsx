import { Pressable, StyleSheet, View } from 'react-native';
import { colors, space, TOUCH } from '@/theme';
import { Icon } from './Icon';
import { T } from './Text';

/**
 * 行（v5 の Row）。左に文（と補足）、右にシェブロンか値。onPress がなければ押せない行（値を見せるだけ）
 */
export function Row({ title, sub, value, onPress, testID, valueTestID }: {
  title: string; sub?: string; value?: string; onPress?: () => void; testID?: string; valueTestID?: string;
}) {
  const body = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body">{title}</T>
        {sub ? <T variant="note" color={colors.sub}>{sub}</T> : null}
      </View>
      {value != null && <T variant="body" color={colors.sub} testID={valueTestID}>{value}</T>}
      {onPress && <Icon name="chevronRight" size={20} color={colors.sub} />}
    </>
  );
  if (!onPress) return <View style={s.row} testID={testID}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} testID={testID}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      {body}
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH + space.s, gap: space.l, borderBottomWidth: 1, borderBottomColor: colors.line },
});
