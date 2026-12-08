import { Image, ImageSourcePropType, StyleSheet, View, ViewStyle } from 'react-native';
import type { Category } from '@/db/syncSpec';
import { CATEGORY_LABEL } from '@/lib/aspirations';
import { CATEGORY_TINT, colors, radius, space } from '@/theme';
import { Seal } from './Seal';
import { T } from './Text';

export type PrintSize = 'S' | 'M' | 'L';

/** 白フチの幅（S は小さく） */
const FRAME: Record<PrintSize, number> = { S: 4, M: 8, L: 8 };
/** S の写真の幅（今日のひとつ・例のプリント）。M・L は幅いっぱい */
const S_WIDTH = 96;

/**
 * 写真プリント（v5 の Print）。白フチ・角丸 4・ごく薄い影、写真は 4:3。
 * 写真がない（または手元にない）ときは、分野の淡い地に Klee One で短い名前を大きめに書き、左下に小さく分野名（灰色の箱やアイコンにしない）。
 * sealed なら写真の右下に落款を1つ（叶った回数ぶんではなく1つだけ）
 */
export function Print({ size = 'M', photo, name, category, sealed = false, style, testID }: {
  size?: PrintSize; photo?: ImageSourcePropType | null; name: string; category: Category | null; sealed?: boolean; style?: ViewStyle; testID?: string;
}) {
  const frame = FRAME[size];
  return (
    <View style={[s.frame, { padding: frame }, size === 'S' && { width: S_WIDTH + frame * 2 }, style]} testID={testID}>
      <View style={s.photo}>
        {photo ? (
          <Image source={photo} style={s.image} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : (
          <View style={[StyleSheet.absoluteFill, s.fallback, { backgroundColor: CATEGORY_TINT[category ?? 'other'] }]} testID="print-fallback">
            {size !== 'S' && <T variant="handName" numberOfLines={3} style={{ letterSpacing: 0 }}>{name}</T>}
            <View style={{ flex: 1 }} />
            {category && <T variant="small" color={colors.sub}>{CATEGORY_LABEL[category]}</T>}
          </View>
        )}
        {sealed && (
          <View style={[s.seal, size === 'S' && { right: space.xs, bottom: space.xs }]}>
            <Seal size={size === 'S' ? 18 : 28} tilted />
          </View>
        )}
      </View>
    </View>
  );
}

/** はじめて（D0）の空のプリント（枠線 1px の破線、中は地の色）に、Klee で「最初の場面を書いてみましょう」 */
export function EmptyPrint({ text, testID }: { text: string; testID?: string }) {
  return (
    <View style={s.empty} testID={testID}>
      <T variant="handList" color={colors.sub} style={{ letterSpacing: 0 }}>{text}</T>
    </View>
  );
}

const s = StyleSheet.create({
  frame: {
    backgroundColor: colors.surface, borderRadius: radius.print,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  photo: { width: '100%', aspectRatio: 4 / 3, overflow: 'hidden', backgroundColor: colors.line },
  // web では require した画像の大きさが style に入るので、幅と高さを明示する
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  fallback: { padding: space.l },
  seal: { position: 'absolute', right: space.s, bottom: space.s },
  empty: {
    width: '100%', aspectRatio: 4 / 3, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.print,
    alignItems: 'center', justifyContent: 'center', padding: space.xl,
  },
});
