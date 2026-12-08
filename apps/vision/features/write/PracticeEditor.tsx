import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { T } from '@/components/Text';
import { emptyStep, PracticeInput } from '@/lib/draft';
import { LIMITS } from '@/lib/steps';
import { colors, radius, space, type } from '@/theme';
import { StepEditor } from './StepEditor';

/** 「外す」の × は見た目 20。押せる範囲を 48 に */
const REMOVE_SLOP = { top: 14, bottom: 14, left: 14, right: 14 } as const;

/**
 * そのためにすることの1つ（D2 の「そのためにすること」の枠）。上にすることの文（Klee）、右に外す ×。
 * 下に最初の一歩（任意。5分でできること・開く先）。することは続ける道なので、済んだ・回数・期限の欄は置かない
 */
export function PracticeEditor({ practice, index, onChange, onRemove }: {
  practice: PracticeInput; index: number; onChange: (p: PracticeInput) => void; onRemove: () => void;
}) {
  return (
    <View style={s.card} testID={`practice-editor-${index}`}>
      <View style={s.head}>
        <TextInput
          accessibilityLabel={`そのためにすること ${index + 1}`}
          value={practice.text} onChangeText={(text) => onChange({ ...practice, text })} maxLength={LIMITS.practiceText}
          placeholder={index === 0 ? '続けること（月に2冊読む など）' : '続けること・学ぶこと'} placeholderTextColor={colors.sub}
          style={[type.hand, s.text]} testID={`practice-text-${index}`}
        />
        <Pressable accessibilityRole="button" accessibilityLabel={`そのためにすること ${index + 1} を外す`} onPress={onRemove}
          hitSlop={REMOVE_SLOP} style={s.remove} testID={`practice-remove-${index}`}>
          <Icon name="close" size={18} color={colors.sub} />
        </Pressable>
      </View>
      <View style={s.rule} />
      {practice.step ? (
        <View style={s.step}>
          <T variant="small" color={colors.sub} style={{ marginTop: space.s }}>最初の一歩</T>
          <StepEditor embedded step={practice.step} index={index} label={`最初の一歩（${practice.text || `すること ${index + 1}`}）`}
            removeLabel="最初の一歩を外す" testPrefix="first-step"
            onChange={(step) => onChange({ ...practice, step })} onRemove={() => onChange({ ...practice, step: null })} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => onChange({ ...practice, step: emptyStep() })} style={s.addStep}
          testID={`first-step-add-${index}`}>
          <T variant="note" color={colors.sub}>＋ 最初の一歩（任意・5分でできること）</T>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, paddingHorizontal: space.l },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  text: { flex: 1, color: colors.ink, minHeight: 48, paddingVertical: space.s, letterSpacing: 0 },
  remove: { minHeight: 48, justifyContent: 'center' },
  rule: { height: 1, backgroundColor: colors.line },
  step: { paddingLeft: space.m, borderLeftWidth: 2, borderLeftColor: colors.line, marginVertical: space.s },
  addStep: { minHeight: 48, justifyContent: 'center' },
});
