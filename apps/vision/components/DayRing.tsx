import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import type { NudgeDayState } from '@/lib/nudgeBridge';
import { colors, fonts } from '@/theme';

/**
 * 日の輪（Figma「気」v8 の部品「日の輪」。状態×大きさ 64・30・28・20・14）。#36 の「時間と閉じる」の1つの形を、閉じた瞬間・週の列・凡例で使う。
 * 開かなかった＝緑の塗りに白のチェック（この形はこの意味だけ）／閉じた＝緑の輪の中に回数／開いた＝灰の細い輪／記録なし＝灰の点線の輪と「–」／先の日（pending）＝小さな点。
 * 形でも分かる（色だけで意味を伝えない）。読み上げは隣の曜日と合わせて呼ぶ側で付ける
 */
export function DayRing({ state, count = 0, size = 30, draw = false, swap = false, testID }: {
  /** 閉じたの回数。null なら輪だけ（閉じた瞬間の、回数が入れ替わる前） */
  state: NudgeDayState; count?: number | null; size?: number;
  /** 閉じた瞬間の大きな輪：上から時計回りに描く（0.35秒）。動きを減らす設定では呼ぶ側が false にする */
  draw?: boolean;
  /** 回数が変わったら下から上へ入れ替える（閉じた瞬間。動きを減らす設定では false） */
  swap?: boolean; testID?: string;
}) {
  const box = { width: size, height: size };
  if (state === 'pending') {
    const d = Math.max(3, Math.round(size * 0.23));
    return <View style={[box, s.center]} testID={testID}><View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: colors.line }} /></View>;
  }
  if (state === 'not_opened') {
    const sw = size * 0.11;
    // チェック（Figma の「チェック」：30 の中で 14×10）
    const p = (x: number, y: number) => `${(x * size).toFixed(2)} ${(y * size).toFixed(2)}`;
    return (
      <View style={box} testID={testID}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={colors.accent} />
          <Path d={`M${p(0.28, 0.5)} L${p(0.43, 0.65)} L${p(0.73, 0.35)}`} stroke={colors.onInk} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
    );
  }
  const closed = state === 'closed';
  const sw = closed ? Math.max(1.6, size * 0.085) : Math.max(1, size * 0.05);
  const r = (size - sw) / 2;
  const color = closed ? colors.accent : colors.border;
  const mark = closed ? (count == null ? '' : String(count)) : state === 'no_record' ? '–' : '';
  const dash = state === 'no_record' ? [size * 0.083, size * 0.083] : undefined;
  return (
    <View style={box} testID={testID}>
      <Svg width={size} height={size}>
        {closed && draw
          ? <DrawnCircle size={size} r={r} sw={sw} color={color} />
          : <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={sw} strokeDasharray={dash} fill="none" />}
      </Svg>
      {mark ? (
        <Animated.View key={swap ? mark : 'mark'} entering={swap ? FadeInDown.duration(250) : undefined} style={[StyleSheet.absoluteFill, s.center]} pointerEvents="none">
          <Text allowFontScaling={false} style={{
            fontFamily: closed ? fonts.sansBold : fonts.sansMedium, fontSize: Math.round(size * (closed ? 0.46 : 0.43)),
            lineHeight: Math.round(size * 0.62), color: closed ? colors.accent : colors.sub, fontVariant: ['tabular-nums'], textAlign: 'center',
          }} testID={testID ? `${testID}-count` : undefined}>{mark}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 上から時計回りに描かれて閉じる輪（動きを減らす設定では使わない） */
function DrawnCircle({ size, r, sw, color }: { size: number; r: number; sw: number; color: string }) {
  const length = 2 * Math.PI * r;
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) });
  }, [progress]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  return (
    <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round"
      strokeDasharray={[length, length]} animatedProps={props} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
  );
}

const s = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
