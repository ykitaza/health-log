import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { IconButton } from './Button';
import { T } from './Text';

/**
 * 画面の上（v5 の TopBar）。左に戻る（深い画面）か閉じる（全画面のフォーム）、タイトル、右にアイコン。
 * 一覧の見出し（「ひのめ」22 Bold ＋ 歯車）は large で出す（中央寄せにしない）
 */
export function TopBar({ title, onBack, onClose, right, large = false, testID }: {
  title?: string; onBack?: () => void; onClose?: () => void; right?: ReactNode; large?: boolean; testID?: string;
}) {
  return (
    <View style={[s.bar, large && s.large]} testID={testID}>
      {onBack && <IconButton name="back" label="戻る" onPress={onBack} style={{ marginLeft: -space.m }} />}
      {onClose && <IconButton name="close" label="閉じる" onPress={onClose} style={{ marginLeft: -space.m }} />}
      {title != null && (
        <T variant={large ? 'title' : 'bodyM'} accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T>
      )}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: space.xs },
  large: { minHeight: 72, paddingTop: space.s },
});
