import { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, GUTTER, motion, radius, space } from '@/theme';
import { SheetHeader } from './SheetHeader';

/**
 * 下から出すシート（v5 の O1・O2 など。ことばの components/ui.tsx の Sheet と同じ作り）。暗幕を押すと閉じる。
 * 下から 0.25秒、動きを減らす設定ではフェード。上は SheetHeader（取っ手・見出し・閉じる）
 */
export function BottomSheet({ visible, title, onClose, children, testID }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode; testID?: string;
}) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible && (
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Animated.View entering={FadeIn.duration(motion.reducedFade)} exiting={FadeOut.duration(motion.reducedFade)} style={StyleSheet.absoluteFill}>
            <Pressable accessibilityRole="button" accessibilityLabel="閉じる" style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} />
          </Animated.View>
          <Animated.View
            entering={reduced ? FadeIn.duration(motion.reducedFade) : SlideInDown.duration(motion.duration)}
            exiting={reduced ? FadeOut.duration(motion.reducedFade) : SlideOutDown.duration(200)}
            style={[s.sheet, { paddingBottom: space.l + insets.bottom }]}
            testID={testID}
          >
            <SheetHeader title={title} onClose={onClose} />
            {children}
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

const s = StyleSheet.create({
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    paddingHorizontal: GUTTER, maxHeight: '90%',
  },
});
