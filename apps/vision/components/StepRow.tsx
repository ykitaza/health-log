import { Pressable, StyleSheet, View } from 'react-native';
import { colors, space, TOUCH } from '@/theme';
import { AppIcon } from './AppIcon';
import { Icon } from './Icon';
import { T } from './Text';

/** 「やった」の見た目は 1 行の文字。押せる範囲を縦 48 に（上下 12） */
export const DONE_SLOP = { top: 12, bottom: 12, left: 8, right: 8 } as const;

/**
 * 小さな一歩の行（v5 の StepRow）。Klee の一歩の文、右に開く先の名前と外部の矢印、下に静かな「やった」。
 * 「やった」を押した日は「11/29 やった」と日付だけを出す（回数・連続日数・時間は数えない・出さない）。
 * 開く先がなければ右は出さない。doneLabel と onDone の両方があれば、日付の文字を押してまた「やった」にできる（最後の日だけを書き直す）
 */
export function StepRow({ text, targetLabel, targetPackage, doneLabel, onOpen, onDone, bare, testID }: {
  text: string;
  /** 開く先の表示名（「Chrome」「Keep」）。なければ null */
  targetLabel?: string | null;
  /** 開く先のアプリのパッケージ名。あれば名前の左にアイコンを出す */
  targetPackage?: string | null;
  /** 最後に「やった」を押した日の表示（「11/29 やった」）。まだなら null */
  doneLabel?: string | null;
  onOpen?: () => void;
  onDone?: () => void;
  /** 罫を引かない（そのためにすることの中に置くとき） */
  bare?: boolean;
  testID?: string;
}) {
  return (
    <View style={[s.wrap, bare && s.bare]} testID={testID}>
      <Pressable
        accessibilityRole="button" accessibilityLabel={targetLabel ? `${text}（${targetLabel}で開く）` : text}
        onPress={onOpen} disabled={!onOpen}
        style={({ pressed }) => [s.main, pressed && { opacity: 0.6 }]}
      >
        <T variant="hand" style={{ flex: 1, letterSpacing: 0 }}>{text}</T>
        {targetLabel ? (
          <View style={s.target}>
            {targetPackage ? <AppIcon packageName={targetPackage} label={targetLabel} size={20} /> : null}
            <T variant="note" color={colors.sub}>{targetLabel}</T>
            <Icon name="external" size={18} color={colors.sub} />
          </View>
        ) : null}
      </Pressable>
      {doneLabel && onDone ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`やった（${doneLabel}）`} onPress={onDone} hitSlop={DONE_SLOP} style={s.done} testID="step-done">
          <T variant="small" color={colors.sub}>{doneLabel}</T>
        </Pressable>
      ) : doneLabel ? (
        <T variant="small" color={colors.sub}>{doneLabel}</T>
      ) : onDone ? (
        <Pressable accessibilityRole="button" accessibilityLabel="やった" onPress={onDone} hitSlop={DONE_SLOP} style={s.done} testID="step-done">
          <T variant="small" color={colors.sub}>やった</T>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: space.xs, paddingVertical: space.s, borderBottomWidth: 1, borderBottomColor: colors.line },
  bare: { borderBottomWidth: 0, paddingVertical: 0 },
  main: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH, gap: space.m },
  target: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  done: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' },
});
