import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, space } from '@/theme';
import { T } from './Text';

/**
 * そのためにすることの1つ（詳細 D1）。することの文（Klee）と、その下に左の罫で寄せた最初の一歩（StepRow）。
 * することは続ける道なので、済んだ・回数・進み具合は出さない。「やった」は一歩の最後の日だけ
 */
export function PracticeRow({ text, children, testID }: { text: string; children?: ReactNode; testID?: string }) {
  return (
    <View style={s.wrap} testID={testID}>
      <T variant="handList" style={{ letterSpacing: 0 }} testID="practice-text">{text}</T>
      {children ? (
        <View style={s.step}>
          <T variant="small" color={colors.sub}>最初の一歩</T>
          {children}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingVertical: space.m, borderBottomWidth: 1, borderBottomColor: colors.line, gap: space.xs },
  step: { marginTop: space.xs, paddingLeft: space.m, borderLeftWidth: 2, borderLeftColor: colors.line },
});
