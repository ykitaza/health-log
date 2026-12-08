import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { SectionTitle, T } from '@/components/Text';
import { useData } from '@/hooks/data';
import { historyLine, monthDay, VERSION_KIND_LABEL } from '@/lib/versions';
import { colors, space, TOUCH } from '@/theme';

/**
 * 言葉の移り変わり（Figma v5 の D1 の下のセクション）。この言葉にした版を古い順に。
 * 閉じた状態は1行（「11/02 自分で書いた → 11/18 Claude と見直した」）、押すと版ごとの言葉を開く。
 * 場面の詳細（D1）で使う：<WordHistory aspirationId={id} />
 */
export function WordHistory({ aspirationId }: { aspirationId: string }) {
  const { data } = useData((r) => r.versions.history(aspirationId), [aspirationId]);
  const [open, setOpen] = useState(false);
  if (!data || data.length === 0) return null;
  return (
    <View testID="word-history">
      <SectionTitle title="言葉の移り変わり" />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`言葉の移り変わり。${historyLine(data)}`}
        onPress={() => setOpen((v) => !v)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]} testID="word-history-toggle">
        <T variant="note" color={colors.sub} style={{ flex: 1 }} testID="history">{historyLine(data)}</T>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}><Icon name="chevronRight" size={20} color={colors.sub} /></View>
      </Pressable>
      {open && (
        <View style={{ gap: space.l, marginTop: space.m }}>
          {data.map((v) => (
            <View key={v.id} style={{ gap: space.xs }} testID="word-history-item">
              <T variant="small" color={colors.sub}>{monthDay(v.at)} {VERSION_KIND_LABEL[v.kind]}</T>
              <T variant="hand" style={{ letterSpacing: 0 }}>{v.words.text}</T>
              {v.note ? <T variant="small" color={colors.sub}>{v.note}</T> : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: TOUCH },
});
