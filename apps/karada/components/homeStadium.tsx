// スタジアム（#324 の案 A「明るいスポーツ・ブロック」）のホームの部品：今日の食事のカード（輪と PFC）、
// BIG3・今週の負荷量・昨夜の睡眠のブロック（紫・墨・白）、体重の行。集計は lib/homeHud.ts（HUD・クラシックと同じ数字）。
// 形は白いカード（角 24）と塗りのブロック（角 20）、数字は Oswald、見出しは日本語で 12px 以上。押せるものは 48dp 以上で、
// 読み上げはブロックごとに 1 つの要約（HUD・クラシックの計器と同じ文）。新しい動きは足さない（押したときの縮みだけ。動きを減らす設定では止まる）
import { router } from 'expo-router';
import { ReactNode } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { DateKey } from '@/lib/date';
import { BIG3_LABELS } from '@/lib/exercises';
import { formatSigned, tonnes } from '@/lib/format';
import { formatHM } from '@/lib/health';
import type { Big3Gauge, FuelGauge, LoadGauge, SleepGauge } from '@/lib/homeHud';
import { DAY_TYPE_LABELS, pfcPercents } from '@/lib/meals';
import { fmt1, fmtInt, kgToUnit, WeightUnit } from '@/lib/units';
import { colors, size, space, stadium, stadiumRadius } from '@/theme';
import { PressableScale } from './motion';
import { T } from './Text';

/** 差の基準の言葉（ブロックの補足） */
const DELTA_JA = { PHASE: '開始から', '28D': '28日前から', START: '始めた日から' } as const;

/** 押せる面（ブロック・カード）。読み上げは label の 1 つの要約 */
function Face({ label, onPress, style, testID, children }: { label: string; onPress?: () => void; style: ViewStyle | ViewStyle[]; testID: string; children: ReactNode }) {
  if (!onPress) return <View style={style} accessible accessibilityLabel={label} testID={testID}>{children}</View>;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} scaleTo={0.96} onPress={onPress} style={style} testID={testID}>
      {children}
    </PressableScale>
  );
}

/** 大きな数字と小さな単位（単位は 12px。数字が長いときは単位を次の行へ送る） */
function BigNumber({ value, unit, color = colors.text, size: fs = 30 }: { value: string; unit?: string; color?: string; size?: number }) {
  return (
    <View style={st.big}>
      <T num size={fs} color={color} numberOfLines={1} style={{ lineHeight: Math.round(fs * 1.2) }}>{value}</T>
      {unit ? <T size={12} color={color} style={{ marginLeft: 3 }}>{unit}</T> : null}
    </View>
  );
}

/**
 * 7 日の小さな棒（今週の負荷量・睡眠）。読み上げは面の要約にまかせる。color は棒ごとに変えられる（睡眠は 7 時間に届いた晩を濃く）。
 * spread は、0 からではなく 7 日の最小〜最大で長さを決める（睡眠は 5〜8 時間に集まるので、0 からだと差が見えない。#324）。いちばん短い棒も SPREAD_MIN の長さ
 */
function MiniBars({ values, color, empty, spread = false }: {
  values: (number | null)[]; color: string | ((v: number) => string); empty: string; spread?: boolean;
}) {
  const shown = values.filter((v): v is number => v != null && v > 0);
  const max = Math.max(1, ...shown);
  const lo = spread && shown.length > 0 ? Math.min(...shown) : 0;
  const height = (v: number) => (spread
    ? (max === lo ? BAR_H : SPREAD_MIN + ((v - lo) / (max - lo)) * (BAR_H - SPREAD_MIN))
    : Math.max(4, (v / max) * BAR_H));
  return (
    <View style={st.bars} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {values.map((v, i) => (
        <View key={i} style={st.barCell}>
          <View testID="mini-bar" style={[st.bar, {
            height: v != null && v > 0 ? height(v) : 4,
            backgroundColor: v != null && v > 0 ? (typeof color === 'function' ? color(v) : color) : empty,
          }]} />
        </View>
      ))}
    </View>
  );
}

/** 最小〜最大で長さを決めるときの、いちばん短い棒の長さ */
const SPREAD_MIN = 8;

const BAR_H = 28;

/**
 * 今日の食事：左に kcal の輪（目標に対する割合）、右に見出し・日の種類・kcal（摂った／目標）・P・F・C のグラム。
 * 押すと食事のタブ（同じカードまでスクロール）
 */
export function StadiumFuelCard({ fuel, date, dayLabel = '今日', link = true, targets = false, testID = 'home-fuel' }: {
  fuel: FuelGauge | null; date: DateKey; dayLabel?: string;
  /** false なら押せない（食事のタブに置くとき。HUD・クラシックの FuelPanel の link と同じ） */
  link?: boolean;
  /** P・F・C の目標のグラムも出す（食事のタブ）。ホームは摂った量だけ（#324 の見本） */
  targets?: boolean;
  testID?: string;
}) {
  const ratio = fuel?.kcalTarget ? fuel.kcal / fuel.kcalTarget : null;
  const pct = ratio != null ? Math.round(ratio * 100) : null;
  const shown = fuel?.ratio ? pfcPercents(fuel.ratio) : null;
  const pctOf = (k: 'P' | 'F' | 'C') => (shown ? (k === 'P' ? shown.p : k === 'F' ? shown.f : shown.c) : null);
  const open = link ? '。食事のタブを開く' : '';
  const label = fuel == null ? `${dayLabel}の食事。まだ記録がありません${open}`
    : [
      `${dayLabel}の食事 ${fmtInt(fuel.kcal)}kcal${fuel.kcalTarget != null ? `、目標 ${fmtInt(fuel.kcalTarget)}kcal（${pct}%）` : ''}`,
      DAY_TYPE_LABELS[fuel.dayType],
      fuel.grams.map((g) => `${PFC_JA[g.key]} ${fmtInt(g.g)}g${g.target != null ? `／${fmtInt(g.target)}g` : ''}${pctOf(g.key) != null ? `（${pctOf(g.key)}%）` : ''}`).join('、'),
    ].join('。') + open;
  const grams = fuel?.grams ?? (['P', 'F', 'C'] as const).map((key) => ({ key, g: 0, target: null }));
  return (
    <Face label={label} testID={testID} style={st.card} onPress={link ? () => router.navigate({ pathname: '/meals', params: { date, focus: 'fuel' } }) : undefined}>
      <View style={st.fuelRow}>
        <Ring ratio={ratio} text={pct != null ? `${pct}%` : '—'} />
        <View style={{ flex: 1, minWidth: 0, gap: space.xs }}>
          <View style={st.headRow}>
            <T bold size={16} style={{ flexShrink: 1 }}>{`${dayLabel}の食事`}</T>
            {fuel ? <T size={12} color={colors.sub}>{DAY_TYPE_LABELS[fuel.dayType]}</T> : null}
          </View>
          <View style={st.big}>
            <T num size={30} style={{ lineHeight: 36 }}>{fuel ? fmtInt(fuel.kcal) : '—'}</T>
            <T size={12} color={colors.sub} style={{ marginLeft: 4 }}>{fuel?.kcalTarget != null ? `/ ${fmtInt(fuel.kcalTarget)} kcal` : 'kcal'}</T>
          </View>
          <View style={st.pfcRow}>
            {grams.map((g) => (
              <View key={g.key} style={{ flex: 1, minWidth: 0 }}>
                <T size={12} color={colors.sub} numberOfLines={1}>{PFC_JA[g.key]}</T>
                <T num size={20} style={{ lineHeight: 26 }} numberOfLines={1}>{`${fmtInt(g.g)}g`}</T>
                {targets && g.target != null ? <T size={12} color={colors.sub} numberOfLines={1}>{`目標 ${fmtInt(g.target)}g`}</T> : null}
              </View>
            ))}
          </View>
        </View>
      </View>
    </Face>
  );
}

const PFC_JA = { P: 'たんぱく質', F: '脂質', C: '炭水化物' } as const;

/** kcal の輪（主の紫。地は一段上の面）。100% を超えても輪は満ちたまま、数字はそのまま出す */
function Ring({ ratio, text }: { ratio: number | null; text: string }) {
  const sz = 76, sw = 10, r = (sz - sw) / 2, c = 2 * Math.PI * r;
  const k = ratio == null ? 0 : Math.min(1, Math.max(0, ratio));
  return (
    <View style={{ width: sz, height: sz, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={sz} height={sz} style={StyleSheet.absoluteFill}>
        <Circle cx={sz / 2} cy={sz / 2} r={r} stroke={colors.input} strokeWidth={sw} fill="none" />
        {k > 0 && (
          <Circle cx={sz / 2} cy={sz / 2} r={r} stroke={colors.accent} strokeWidth={sw} fill="none" strokeLinecap="round"
            strokeDasharray={`${c * k} ${c}`} transform={`rotate(-90 ${sz / 2} ${sz / 2})`} />
        )}
      </Svg>
      <T num size={18}>{text}</T>
    </View>
  );
}

/**
 * 計器のブロックの段：BIG3（紫）・今週の負荷量（墨）・昨夜の睡眠（白）。押すと HUD・クラシックと同じ行き先。
 * 筋トレの推移では sleep を渡さず、link を false にして押せなくし、testID を変える（行き先の画面に同じブロックを置く。HUD・クラシックの Placement と同じ）
 */
export function StadiumBlocks({ big3, load, sleep, unit, ready, link = true, ids = { big3: 'home-big3', load: 'volume-week' } }: {
  big3: Big3Gauge | null; load: LoadGauge; sleep?: SleepGauge; unit: WeightUnit; ready: boolean; link?: boolean; ids?: { big3: string; load: string };
}) {
  const u = (kg: number) => kgToUnit(kg, unit);
  const big3Label = !ready ? 'BIG3 推定1RM 合計'
    : !big3 ? 'BIG3 推定1RM 合計。BIG3 の記録がまだありません'
    : [
      `BIG3 推定1RM 合計 ${fmt1(u(big3.totalKg))}${unit}`,
      big3.deltaKg != null ? `${DELTA_JA[big3.deltaBase]} ${formatSigned(u(big3.deltaKg))}${unit}` : '',
      big3.lifts.map((l) => `${BIG3_LABELS[l.role]} ${l.kg == null ? 'まだ' : `${fmt1(u(l.kg))}${unit}`}`).join('、'),
    ].filter(Boolean).join('。');
  const pct = load.vsLastWeekPct;
  const pctText = pct != null ? `${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%` : '—';
  const loadLabel = `今週の合計負荷量 ${tonnes(load.totalKg, unit)}${unit === 'kg' ? 'トン' : '千ポンド'}${pct != null ? `。先週の同じ曜日までより ${pct >= 0 ? `${pct}% 多い` : `${-pct}% 少ない`}` : ''}`;
  const sleepLabel = !sleep ? '' : `睡眠。昨夜 ${sleep.lastNightMin != null ? formatHM(sleep.lastNightMin) : '記録なし'}${sleep.averageMin != null ? `。7日の平均 ${formatHM(sleep.averageMin)}` : ''}。目標 7時間`;
  return (
    <View style={st.blocks}>
      <Face label={link ? `${big3Label}。筋トレの推移を開く` : big3Label} testID={ids.big3} style={[st.block, { backgroundColor: colors.accent }]}
        onPress={link ? () => router.navigate({ pathname: '/training', params: { view: 'trend', focus: 'big3' } }) : undefined}>
        <T bold size={13} color={colors.onAccent}>BIG3</T>
        <BigNumber value={ready && big3 ? fmt1(u(big3.totalKg)) : '—'} unit={unit} color={colors.onAccent} size={26} />
        <T size={12} color={colors.onAccent} numberOfLines={2}>
          {big3?.deltaKg != null ? `${DELTA_JA[big3.deltaBase]} ${formatSigned(u(big3.deltaKg))}` : ready && !big3 ? '記録なし' : ' '}
        </T>
      </Face>
      <Face label={link ? `${loadLabel}。筋トレの推移を開く` : loadLabel} testID={ids.load} style={[st.block, { backgroundColor: stadium.ink }]}
        onPress={link ? () => router.navigate({ pathname: '/training', params: { view: 'trend', focus: 'load' } }) : undefined}>
        <T bold size={13} color={stadium.onInk} numberOfLines={2}>今週の負荷量</T>
        <BigNumber value={ready ? tonnes(load.totalKg, unit) : '—'} unit={unit === 'kg' ? 't' : 'k lb'} color={stadium.onInk} size={26} />
        <T size={12} color={stadium.inkSub} numberOfLines={2}>{`先週比 ${pctText}`}</T>
        <MiniBars values={load.thisWeek} color={stadium.inkSub} empty="#2C2E3A" />
      </Face>
      {sleep && <StadiumSleepBlock gauge={sleep} label={sleepLabel} />}
    </View>
  );
}

/**
 * 昨夜の睡眠のブロック（白）。ホームの段の 3 つ目と、睡眠の推移のいちばん上（link を false にして押せなくする）
 */
export function StadiumSleepBlock({ gauge, label, link = true, testID = 'home-sleep', style }: {
  gauge: SleepGauge; label?: string; link?: boolean; testID?: string; style?: ViewStyle;
}) {
  const spoken = label ?? `睡眠。昨夜 ${gauge.lastNightMin != null ? formatHM(gauge.lastNightMin) : '記録なし'}${gauge.averageMin != null ? `。7日の平均 ${formatHM(gauge.averageMin)}` : ''}。目標 7時間`;
  return (
    <Face label={link ? `${spoken}。睡眠の推移を開く` : spoken} testID={testID} style={[st.block, { backgroundColor: colors.card }, ...(style ? [style] : [])]}
      onPress={link ? () => router.push({ pathname: '/health-trend', params: { kind: 'sleep' } }) : undefined}>
      <T bold size={13} numberOfLines={2}>昨夜の睡眠</T>
      <BigNumber value={gauge.lastNightMin != null ? formatHM(gauge.lastNightMin) : '—'} unit={gauge.lastNightMin != null ? '時間' : undefined} size={26} />
      <T size={12} color={colors.sub} numberOfLines={1}>{`平均 ${gauge.averageMin != null ? formatHM(gauge.averageMin) : '—'}`}</T>
      {/* 7 時間（目標）に届いた晩は紫、届かない晩は淡い紫（からだの推移の睡眠のカードと同じ考え）。長さは 7 日の最小〜最大で */}
      <MiniBars values={gauge.days.map((d) => d.min)} color={(v) => (v >= gauge.goalMin ? colors.accent : colors.accentMuted)} empty={colors.input} spread />
    </Face>
  );
}

/** 体重の行（その日。LOG で選んだ日）：体重と、目標まで。押すとからだのタブ */
export function StadiumBodyRow({ label, weightKg, goal, unit, onPress }: {
  label: string; weightKg: number | null; goal: string | null; unit: WeightUnit; onPress: () => void;
}) {
  const value = weightKg != null ? fmt1(kgToUnit(weightKg, unit)) : '—';
  const spoken = weightKg != null ? `体重 ${value} ${unit}${goal ? `。${goal}` : ''}` : '体重 記録なし';
  return (
    <Face label={`${spoken}。からだのタブを開く`} testID="home-body" style={[st.card, st.bodyRow]} onPress={onPress}>
      <T bold size={16}>{label}</T>
      <BigNumber value={value} unit={unit} size={26} />
      <T size={12} color={colors.sub} numberOfLines={2} style={{ flex: 1, textAlign: 'right' }}>{goal ?? ''}</T>
    </Face>
  );
}

/** スタジアムの白いカード（ホームの中で、ほかの部品を包む） */
export function StadiumCard({ children, style, testID }: { children: ReactNode; style?: ViewStyle; testID?: string }) {
  return <View style={[st.card, style]} testID={testID}>{children}</View>;
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: stadiumRadius.card, padding: space.l, minHeight: size.touch },
  fuelRow: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s },
  pfcRow: { flexDirection: 'row', gap: space.s },
  big: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  blocks: { flexDirection: 'row', gap: space.s, flexWrap: 'wrap' },
  block: { flexGrow: 1, flexBasis: 96, minHeight: 136, borderRadius: stadiumRadius.block, padding: space.m, gap: 2 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: BAR_H, gap: 3, marginTop: 'auto' },
  barCell: { flex: 1, justifyContent: 'flex-end' },
  bar: { borderRadius: 3 },
  bodyRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
