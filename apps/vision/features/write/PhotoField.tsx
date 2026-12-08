import { Image, ImageSourcePropType, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { T } from '@/components/Text';
import { colors, radius, space } from '@/theme';

/**
 * 書く画面の写真（Figma v6 の D2。場面の欄の下）。写真は任意なので小さな枠（4:3）にし、右に文を置く。
 * 写真がなければ破線の枠と「写真を選ぶ（任意）」、あれば写真と「写真を変える」「写真を外す」
 */
export function PhotoField({ source, onPick, onRemove, busy }: {
  source: ImageSourcePropType | null; onPick: () => void; onRemove?: () => void; busy?: boolean;
}) {
  return (
    <View style={s.row}>
      {source ? (
        <Pressable accessibilityRole="button" accessibilityLabel="写真を変える" onPress={onPick} disabled={busy} testID="change-photo"
          style={({ pressed }) => [s.frame, pressed && { opacity: 0.7 }]}>
          <Image source={source} style={s.image} resizeMode="cover" accessibilityIgnoresInvertColors testID="write-photo" />
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="写真を選ぶ（任意）" onPress={onPick} disabled={busy} testID="pick-photo"
          style={({ pressed }) => [s.frame, s.empty, pressed && { opacity: 0.7 }]}>
          <Icon name="photo" color={colors.sub} />
        </Pressable>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        {source ? (
          <>
            <Pressable accessibilityRole="button" onPress={onPick} disabled={busy} hitSlop={{ top: 12, bottom: 12 }}>
              <T variant="body">{busy ? '写真を縮めています' : '写真を変える'}</T>
            </Pressable>
            {onRemove ? (
              <Pressable accessibilityRole="button" onPress={onRemove} hitSlop={{ top: 12, bottom: 12 }} testID="remove-photo">
                <T variant="note" color={colors.sub}>写真を外す</T>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <T variant="body" onPress={busy ? undefined : onPick} suppressHighlighting>{busy ? '写真を縮めています' : '写真を選ぶ（任意）'}</T>
            <T variant="note" color={colors.sub}>その場面に近い写真なら何でも</T>
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  frame: { width: 112, aspectRatio: 4 / 3, borderRadius: radius.print, overflow: 'hidden', backgroundColor: colors.surface },
  image: { width: '100%', height: '100%' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
});
