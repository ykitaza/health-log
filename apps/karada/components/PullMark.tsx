import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation, Easing, SharedValue, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue,
  withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  dotPullScale, dotPulse, EXIT_SCALE, MARK_DOT, MARK_GLYPH_PATH, MARK_SIZE, MARK_SPACE, MARK_VIEWBOX, markPose, POP_SCALE,
  PULL_CYCLE_MS, pullMarkMotion, reachedThreshold,
} from '@/lib/sync/pullMark';
import { colors, isHud } from '@/theme';
import { duration, springs } from '@/theme/motion';
import { easeIn, easeOut } from './motion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const easeInOut = Easing.inOut(Easing.ease);
const WIDTH = (MARK_SIZE * MARK_VIEWBOX.width) / MARK_VIEWBOX.height;
/** 字の色：HUD は緑（前のマークと同じ）、クラシックは墨。点はどちらも緑（アイコンと同じ組み合わせ） */
const GLYPH_COLOR = isHud ? colors.accent : colors.text;

/**
 * 下に引っぱって同期するときの印（RefreshControl の丸い印の代わり）。KARADA のマーク（「体」の字と右下の点）がローディングの動きをする。
 * - 出る：字が上から下りてきて薄い状態から濃くなり、後半で点が現れる（250ms、ease-out）。しきい値で点が一度ポンとはずむ
 * - 同期中：点がゆっくりふくらんで薄くなり、また戻る（1.2 秒の周期、ease-in-out）。字は動かさない
 * - 終わり：150ms で小さくなりながら消える。中身（shift を使う側）も元の位置に戻る
 * 動きを減らす設定なら、マークを出して消すだけ。読み上げは usePullToSync（hooks/sync.tsx）が知らせるので、ここは読まない
 */
export function usePullMark(active: boolean) {
  const reduced = useReducedMotion();
  const motion = pullMarkMotion(reduced, duration);
  /** 引っぱった量（0〜1）。Android の RefreshControl は途中の量を渡さないので、放したあとに 0 から 1 まで動かす */
  const progress = useSharedValue(0);
  /** 出ている量（0〜1）。中身を下げる量と、消えるときの大きさ・透明度 */
  const shown = useSharedValue(0);
  /** しきい値で点がはずむ倍率 */
  const pop = useSharedValue(1);
  /** 同期のあいだの、点の 1 周期の中の位置（0〜1） */
  const loop = useSharedValue(0);
  const looping = useSharedValue(false);
  const enteredAt = useRef(0);

  useEffect(() => {
    if (active) {
      enteredAt.current = Date.now();
      looping.set(false);
      loop.set(0);
      pop.set(1);
      progress.set(0);
      progress.set(withTiming(1, { duration: motion.enterMs, easing: easeOut }));
      shown.set(withTiming(1, { duration: motion.enterMs, easing: easeOut }));
      return;
    }
    // 出る動きの途中で同期が終わったときは、出きってから消す（2つの動きを順に見せる。わざと遅くはしない）
    const wait = Math.max(0, motion.enterMs - (Date.now() - enteredAt.current));
    // 点は、そのときの大きさで止めて消す（元の大きさに跳ばない）
    const t = setTimeout(() => {
      cancelAnimation(loop);
      shown.set(withTiming(0, { duration: motion.exitMs, easing: easeIn }));
    }, wait);
    return () => clearTimeout(t);
    // motion は reduced から決まる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduced]);

  // しきい値まで来たら（点が現れきったら）ポンとはずんで、同期中の動きを始める
  useAnimatedReaction(() => reachedThreshold(progress.get()) && shown.get() > 0, (armed, before) => {
    if (!armed || before || !motion.pop) return;
    pop.set(withSequence(withTiming(POP_SCALE, { duration: 90, easing: easeOut }), withSpring(1, springs.pop)));
    if (!motion.loop) return;
    looping.set(true);
    loop.set(withRepeat(withTiming(1, { duration: PULL_CYCLE_MS, easing: easeInOut }), -1, false));
  }, [motion.pop, motion.loop]);

  /** 中身を下げる（マークの場所をあける） */
  const shift = useAnimatedStyle(() => ({ transform: [{ translateY: MARK_SPACE * shown.get() }] }));
  return { shift, values: { progress, shown, pop, loop, looping } };
}

type MarkValues = ReturnType<typeof usePullMark>['values'];

/** マークの絵。上のまん中に重ねて置く（押せない・読まない） */
export function PullMark({ values }: { values: MarkValues }) {
  const { progress, shown, pop, loop, looping } = values;
  const style = useAnimatedStyle(() => {
    const pose = markPose(progress.get());
    const s = shown.get();
    return {
      opacity: pose.opacity * s,
      transform: [{ translateY: pose.translateY }, { scale: EXIT_SCALE + (1 - EXIT_SCALE) * s }],
    };
  });
  return (
    <Animated.View style={[st.mark, style]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pull-mark">
      <Svg width={WIDTH} height={MARK_SIZE} viewBox={`${MARK_VIEWBOX.x} ${MARK_VIEWBOX.y} ${MARK_VIEWBOX.width} ${MARK_VIEWBOX.height}`}>
        <Path d={MARK_GLYPH_PATH} fill={GLYPH_COLOR} />
        <Dot progress={progress} pop={pop} loop={loop} looping={looping} />
      </Svg>
    </Animated.View>
  );
}

/** 右下の点。大きさは半径で変える（SVG の中の scale は web と Android で原点の扱いが違うため） */
function Dot({ progress, pop, loop, looping }: { progress: SharedValue<number>; pop: SharedValue<number>; loop: SharedValue<number>; looping: SharedValue<boolean> }) {
  const props = useAnimatedProps(() => {
    const pulse = looping.get() ? dotPulse(loop.get()) : { scale: 1, opacity: 1 };
    return { r: MARK_DOT.r * dotPullScale(progress.get()) * pop.get() * pulse.scale, fillOpacity: pulse.opacity };
  });
  return <AnimatedCircle cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={0} fill={colors.accent} animatedProps={props} />;
}

const st = StyleSheet.create({
  // 中身を下げた MARK_SPACE（56）の中で、上下 8 ずつあけてまん中に
  mark: { position: 'absolute', top: (MARK_SPACE - MARK_SIZE) / 2, left: '50%', marginLeft: -WIDTH / 2, width: WIDTH, height: MARK_SIZE },
});
