import { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetHeader } from '@/components/SheetHeader';
import { colors, GUTTER, motion, radius, space } from '@/theme';

/**
 * 下から出るシート（D4・D4c・D5）。ことばの Sheet と同じ作り（Modal と Reanimated）で、上は土台の SheetHeader。
 * 下から 0.25秒、動きを減らす設定ではフェードだけ。暗幕を押すと閉じる。中身は長いとスクロールし、footer は下に固定する
 */
export function Sheet({ visible, title, onClose, children, footer, testID }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; testID?: string;
}) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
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
            style={[s.sheet, { maxHeight: height * 0.9, paddingBottom: space.l + insets.bottom }]}
            testID={testID}
            accessibilityViewIsModal
          >
            <SheetHeader title={title} onClose={onClose} />
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: space.s }}>{children}</ScrollView>
            {footer && <View style={{ paddingTop: space.l }}>{footer}</View>}
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

const s = StyleSheet.create({
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: GUTTER },
});
