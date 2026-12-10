import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Print } from '@/components/Print';
import { T } from '@/components/Text';
import type { NudgeCloseResult } from '@/lib/nudgeBridge';
import { hasTarget, TodayOneProps } from '@/lib/todayOne';
import { DONE_SLOP } from '@/components/StepRow';
import { appLabel, targetText } from '@/lib/steps';
import { colors, GUTTER, motion, radius, space, TOUCH } from '@/theme';

export type TodayOneActions = {
  /** 主ボタン（開く先のある一歩）。開けなければ false（「この場面を見る」と同じにする） */
  openStep: () => Promise<boolean>;
  /** 場面の行を押したとき（vision://aspiration/<id>） */
  showScene: () => void;
  /** 「このまま見る」・暗幕・戻る。何もせずに閉じる（数えない） */
  close: () => void;
  /** 「閉じる」：数えてホームへ戻す（v8 の主ボタン。画面は別の PR で置く）。閉じたあとの回数（モジュールがなければ null） */
  closeToHome?: () => NudgeCloseResult | null;
  /** 「やった」（I1b）。最後の日だけを書く */
  done: () => Promise<void>;
};

/**
 * 今日のひとつ（Figma v6 の I1・開く先のない I1b）。画面の下 45% 以下のシートと暗幕。
 * 場面の行（写真と文）を押すと場面の詳細へ。主ボタンは開く先のある一歩だけ（開く先がなければ主ボタンは置かない）。
 * 透過の Activity（#398）の中で TodayOneRoot から出す。開発用に web の /dev/today-one でも見られる。
 * 目的は聞かない。暗幕・「このまま見る」は閉じるだけ
 */
export function TodayOne({ aspiration, step, actions }: TodayOneProps & { actions: TodayOneActions }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [done, setDone] = useState(false);
  const withTarget = hasTarget(step);

  const primary = async () => {
    if (withTarget) {
      if (await actions.openStep()) { actions.close(); return; }
    }
    actions.showScene();
  };

  return (
    <View style={StyleSheet.absoluteFill} testID="today-one">
      <Animated.View entering={FadeIn.duration(motion.reducedFade)} style={StyleSheet.absoluteFill}>
        <Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={actions.close} style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
      </Animated.View>
      <Animated.View entering={reduced ? FadeIn.duration(motion.reducedFade) : SlideInDown.duration(motion.duration)}
        style={[s.sheet, { paddingBottom: space.l + insets.bottom }]} testID="today-one-sheet">
        <View style={s.handle} />
        {/* 場面（写真と文）の行そのものを押すと場面の詳細へ（v6。「この場面を見る」のボタンは置かない） */}
        <Pressable accessibilityRole="button" accessibilityLabel={`この場面を見る。${aspiration.text}`} onPress={actions.showScene}
          style={({ pressed }) => [s.scene, pressed && { opacity: 0.7 }]} testID="today-one-scene">
          <Print size="S" photo={aspiration.photoUri ? { uri: aspiration.photoUri } : null} name={aspiration.shortName || aspiration.text}
            category={aspiration.category} sealed={aspiration.realized} />
          <View style={{ flex: 1, gap: space.xs }}>
            <T variant="small" color={colors.sub}>今日のひとつ</T>
            <T variant="hand" numberOfLines={4} style={{ fontSize: 16, letterSpacing: 0 }} testID="today-one-text">{aspiration.text}</T>
          </View>
          <Icon name="chevronRight" size={20} color={colors.sub} />
        </Pressable>

        {step && withTarget && (
          <Pressable accessibilityRole="button" accessibilityLabel={`${step.text}（${targetText(step) ?? ''}を開く）`} onPress={primary}
            style={({ pressed }) => [s.stepButton, pressed && { opacity: 0.8 }]} testID="today-one-step">
            {step.practiceText ? <T variant="small" color={colors.onInk} style={{ opacity: 0.8 }} numberOfLines={1} testID="today-one-practice">{step.practiceText}</T> : null}
            <T variant="hand" color={colors.onInk} style={{ letterSpacing: 0 }}>{step.text}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              {step.targetPackage ? <AppIcon packageName={step.targetPackage} label={appLabel(step.targetPackage)} size={20} /> : null}
              <T variant="note" color={colors.onInk} style={{ opacity: 0.8 }}>{step.minutes}分 ・ {targetText(step)}を開く</T>
              <Icon name="external" size={16} color={colors.onInk} />
            </View>
          </Pressable>
        )}

        {step && !withTarget && (
          <View style={{ marginTop: space.l, gap: space.xs }}>
            <T variant="section" color={colors.sub} numberOfLines={1} testID="today-one-practice">{step.practiceText ? `${step.practiceText}の一歩` : '小さな一歩'}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <T variant="hand" style={{ flex: 1, letterSpacing: 0 }} testID="today-one-step-text">{step.text}</T>
              {done ? (
                <T variant="note" color={colors.sub} testID="today-one-done">やった</T>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel="やった" hitSlop={DONE_SLOP} testID="today-one-do"
                  onPress={async () => { await actions.done(); setDone(true); }}>
                  <T variant="note" color={colors.sub}>やった</T>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {/* 閉じるのは「このまま見る」1つだけ（「見る」が2つ並ばないように） */}
        <Button label="このまま見る" variant="text" onPress={actions.close} style={{ alignSelf: 'center', marginTop: space.s }} testID="today-one-close" />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '45%',
    backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: GUTTER,
  },
  scene: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: TOUCH },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: space.s, marginBottom: space.l },
  stepButton: { marginTop: space.l, minHeight: TOUCH, backgroundColor: colors.ink, borderRadius: radius.button, paddingHorizontal: space.l, paddingVertical: space.m, gap: 2 },
});
