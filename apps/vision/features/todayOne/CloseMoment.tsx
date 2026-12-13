import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { DayRing } from '@/components/DayRing';
import { Emph, T } from '@/components/Text';
import { RingLegend, WeekRings } from '@/components/WeekRings';
import type { NudgeCloseResult } from '@/lib/nudgeBridge';
import { closeMomentText, todayKey } from '@/lib/timeClose';
import { colors, motion, space } from '@/theme';

/** 閉じた瞬間に見せる時間（押してからホームへ） */
export const CLOSE_HOLD_MS = 1200;
/** 輪が閉じきるまで（そのあと回数が入れ替わる） */
const DRAW_MS = 350;

export type CloseOutcome = { result: NudgeCloseResult; first: boolean };

/**
 * 閉じた瞬間（Figma v8 の C1・C1-はじめて・C1-週・C1 動き）。今日のひとつのシートの中身と入れ替えて 1.2 秒見せ、ホームへ（onDone）。どこを押してもすぐホームへ。
 * 輪が上から描かれて閉じ（0.35秒）、中の回数が下から上へ入れ替わる。動きを減らす設定ではフェードだけ（触覚は呼ぶ側でそのまま）。
 * ふだんは輪と回数だけ。はじめての1回と、今週に開かなかった日があるときだけ1行足す。紙吹雪・音は使わない
 */
export function CloseMoment({ outcome, reduced, holdMs = CLOSE_HOLD_MS, onDone }: {
  outcome: CloseOutcome; reduced: boolean; holdMs?: number; onDone: () => void;
}) {
  const { result, first } = outcome;
  const t = closeMomentText(result, first);
  const before = result.closesToday > 1 ? result.closesToday - 1 : null;
  const [count, setCount] = useState<number | null>(reduced ? result.closesToday : before);
  const [today] = useState(() => todayKey(Date.now()));
  const done = useRef(false);
  const leave = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  useEffect(() => {
    const swap = reduced ? null : setTimeout(() => setCount(result.closesToday), DRAW_MS);
    const home = setTimeout(leave, holdMs);
    return () => { if (swap) clearTimeout(swap); clearTimeout(home); };
    // 出たときに1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const progress = useSharedValue(0);
  useEffect(() => {
    if (!reduced) progress.value = withTiming(1, { duration: holdMs, easing: Easing.linear });
  }, [progress, holdMs, reduced]);
  const line = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <Animated.View entering={FadeIn.duration(reduced ? motion.reducedFade : 200)}>
      <Pressable accessibilityRole="button" accessibilityLabel={`閉じた。${t.sub}。${t.week}。ホームに戻ります`} onPress={leave}
        style={{ alignItems: 'center', paddingTop: space.xs }} testID="close-moment">
        <DayRing state="closed" count={count} size={64} draw={!reduced} swap={!reduced} testID="close-moment-ring" />
        <T variant="title" style={{ marginTop: space.s }}>閉じた</T>
        <T variant="bodyM" color={colors.sub} style={{ fontVariant: ['tabular-nums'] }} testID="close-moment-sub">{t.sub}</T>
        {t.note && <T variant="note" color={colors.sub} testID="close-moment-note">{t.note}</T>}
        <View style={{ alignSelf: 'stretch', marginTop: space.m }}>
          <WeekRings days={result.week.days} today={today} size={30} testID="close-moment-week" />
        </View>
        <Emph text={t.week} style={{ marginTop: space.s }} testID="close-moment-week-text" />
        {t.legend && <View style={{ marginTop: space.s }}><RingLegend /></View>}
        {!reduced && (
          <View style={{ alignSelf: 'stretch', height: 2, backgroundColor: colors.line, marginTop: space.m }}>
            <Animated.View style={[{ height: 2, backgroundColor: colors.ink }, line]} />
          </View>
        )}
        <T variant="small" color={colors.sub} style={{ marginTop: reduced ? space.m : space.xs }}>ホームに戻ります</T>
      </Pressable>
    </Animated.View>
  );
}
