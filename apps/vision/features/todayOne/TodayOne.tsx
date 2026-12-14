import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import { CloseMoment, CloseOutcome } from './CloseMoment';
import { TimeBlock, TodayTime } from './TimeBlock';

export type TodayOneActions = {
  /** 「代わりに」の一歩（開く先のある一歩）。開けなければ false（「この場面を見る」と同じにする）。開いてアプリを離れたら閉じたに数える（C1 は出さない） */
  openStep: () => Promise<boolean>;
  /** 場面の行を押したとき（vision://aspiration/<id>） */
  showScene: () => void;
  /** 「このまま見る」・暗幕・戻る。何もせずに閉じる（数えない） */
  close: () => void;
  /**
   * 「閉じる」（v8 の主ボタン）：1回数える。閉じた瞬間（C1）に見せる回数を返す。
   * 数えなかった（設定の「試す」・モジュールがない・古い APK）ときは null で、C1 を出さずにすぐホームへ
   */
  recordClose?: () => CloseOutcome | null;
  /** ホームへ戻す（C1 のあと・数えなかったとき）。なければ close */
  goHome?: () => void;
  /** 閉じた瞬間の触覚 */
  haptic?: () => void;
  /** 「やった」（開く先のない一歩）。最後の日だけを書く */
  done: () => Promise<void>;
};

/**
 * 今日のひとつ（Figma v8 の I1・I1-短・I1-ぶり・I1-週。#36「時間と閉じる」）。画面の下 45% 以下のシートと暗幕。
 * 上から：時間の段（あれば。TimeBlock）、場面の行（押すと場面の詳細へ）、一歩、下に「このまま見る」（文字）と「閉じる」（緑の主ボタン）。
 * 開く先のある一歩は「代わりに」の枠のボタン。開く先のない一歩は、「閉じる」の上に一歩の文と静かな「やった」（v7 I1b の形）。
 * 「閉じる」を押すと、数えてシートの中身が閉じた瞬間（C1）に替わり、1.2 秒でホームへ。暗幕・戻る・「このまま見る」は数えない（読み上げも「このまま見る」）。
 * 透過の Activity（#398）の中で TodayOneRoot から出す。開発用に web の /dev/today-one でも見られる
 */
export function TodayOne({ aspiration, step, app, time, closeHoldMs, actions }: TodayOneProps & {
  actions: TodayOneActions;
  /** 時間の段（「使った時間を出す」がオフ・記録が読めないときは null） */
  time?: TodayTime | null;
  /** 閉じた瞬間を見せる時間（開発用の画面で長くする。既定 1.2 秒） */
  closeHoldMs?: number;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [done, setDone] = useState(false);
  const [closed, setClosed] = useState<CloseOutcome | null>(null);
  const closing = useRef(false);
  const withTarget = hasTarget(step);
  const goHome = actions.goHome ?? actions.close;

  useEffect(() => {
    if (!closed) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goHome();
      return true;
    });
    return () => sub.remove();
  }, [closed, goHome]);

  const openStep = async () => {
    if (withTarget) {
      if (await actions.openStep()) { actions.close(); return; }
    }
    actions.showScene();
  };

  const closeNow = () => {
    if (closing.current) return;
    closing.current = true;
    actions.haptic?.();
    const outcome = actions.recordClose?.() ?? null;
    if (outcome) setClosed(outcome);
    else goHome();
  };

  return (
    <View style={StyleSheet.absoluteFill} testID="today-one">
      <Animated.View entering={FadeIn.duration(motion.reducedFade)} style={StyleSheet.absoluteFill}>
        {/* 暗幕・戻るは「このまま見る」と同じ（数えない）。閉じた瞬間のあいだはすぐホームへ */}
        <Pressable accessibilityRole="button" accessibilityLabel={closed ? 'ホームへ' : 'このまま見る'} onPress={closed ? goHome : actions.close}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
      </Animated.View>
      <Animated.View entering={reduced ? FadeIn.duration(motion.reducedFade) : SlideInDown.duration(motion.duration)}
        style={[s.sheet, { paddingBottom: space.s + insets.bottom }]} testID="today-one-sheet">
        <View style={s.handle} />
        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
          {closed ? (
            <CloseMoment outcome={closed} reduced={reduced} holdMs={closeHoldMs} onDone={goHome} />
          ) : (
            <View testID="today-one-content">
              {time && app && (
                <>
                  <TimeBlock time={time} app={app} step={step} />
                  <View style={s.rule} />
                </>
              )}

              {/* 場面（写真と文）の行そのものを押すと場面の詳細へ（v6。「この場面を見る」のボタンは置かない） */}
              <Pressable accessibilityRole="button" accessibilityLabel={`この場面を見る。${aspiration.text}`} onPress={actions.showScene}
                style={({ pressed }) => [s.scene, pressed && { opacity: 0.7 }]} testID="today-one-scene">
                <Print size="S" photo={aspiration.photoUri ? { uri: aspiration.photoUri } : null} name={aspiration.shortName || aspiration.text}
                  category={aspiration.category} sealed={aspiration.realized} style={s.print} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="small" color={colors.sub}>今日のひとつ</T>
                  <T variant="hand" numberOfLines={2} style={{ fontSize: 16, lineHeight: 23, letterSpacing: 0 }} testID="today-one-text">{aspiration.text}</T>
                </View>
                <Icon name="chevronRight" size={20} color={colors.sub} />
              </Pressable>

              {step && withTarget && (
                <Pressable accessibilityRole="button" accessibilityLabel={`代わりに、${step.text}（${targetText(step) ?? ''}を開く）`} onPress={openStep}
                  style={({ pressed }) => [s.stepButton, pressed && { opacity: 0.7 }]} testID="today-one-step">
                  <T variant="small" color={colors.sub}>代わりに</T>
                  <T variant="hand" numberOfLines={1} style={{ flex: 1, letterSpacing: 0 }} testID="today-one-step-label">{step.text}</T>
                  {step.targetPackage ? <AppIcon packageName={step.targetPackage} label={appLabel(step.targetPackage)} size={18} /> : null}
                  <Icon name="external" size={18} color={colors.ink} />
                </Pressable>
              )}

              {step && !withTarget && (
                <View style={{ marginTop: space.s, gap: 0 }}>
                  <T variant="small" color={colors.sub} numberOfLines={1} testID="today-one-practice">{step.practiceText ? `${step.practiceText}の一歩` : '小さな一歩'}</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                    <T variant="hand" numberOfLines={2} style={{ flex: 1, letterSpacing: 0 }} testID="today-one-step-text">{step.text}</T>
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

              {/* 下の行：左に「このまま見る」（文字だけ・数えない）、右に「閉じる」（緑の主ボタン・ホームへ・数える） */}
              <View style={s.actions}>
                <Button label="このまま見る" variant="text" onPress={actions.close} testID="today-one-close" />
                <Button label="閉じる" variant="accent" icon="home" accessibilityLabel="閉じてホームへ" onPress={closeNow} style={{ flex: 1 }}
                  testID="today-one-home" />
              </View>
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '45%',
    backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: GUTTER,
  },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: space.s, marginBottom: space.s },
  rule: { height: 1, backgroundColor: colors.line, marginTop: space.s, marginBottom: space.xs },
  scene: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: TOUCH },
  // プリント S を Figma v8 と同じく少し小さく（写真 80 の幅）
  print: { width: 76, padding: 3 },
  stepButton: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.s, minHeight: TOUCH,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, paddingHorizontal: space.l,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginTop: space.s },
});
