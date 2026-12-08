import { Text, View } from 'react-native';
import { colors, fonts, motion, radius } from '@/theme';

export type SealSize = 18 | 28 | 72;

/**
 * 落款（v5 の Seal）。角丸 2 の正方形に朱ベタ、白抜きの「叶」（Shippori Mincho B1 の ExtraBold）。
 * 18 は一覧のメタ・叶った瞬間の行、28 は写真の右下、72 は押した瞬間の見せ場（D3b。押す動きは #397）。
 * 写真に押すとき（tilted）は -6° 傾け、不透明度 0.92。朱を使うのは落款だけ
 */
export function Seal({ size = 28, tilted = false, testID }: { size?: SealSize; tilted?: boolean; testID?: string }) {
  return (
    <View
      accessible accessibilityLabel="叶った" testID={testID}
      style={{
        width: size, height: size, borderRadius: radius.seal, backgroundColor: colors.seal, alignItems: 'center', justifyContent: 'center',
        ...(tilted ? { transform: [{ rotate: `${motion.sealTilt}deg` }], opacity: 0.92 } : {}),
      }}
    >
      <Text style={{ fontFamily: fonts.seal, fontSize: Math.round(size * 0.72), lineHeight: Math.round(size * 0.9), color: colors.onInk }}
        allowFontScaling={false} importantForAccessibility="no">叶</Text>
    </View>
  );
}
