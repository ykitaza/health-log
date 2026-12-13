import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { Chip } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { Emph, Screen, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import { RingLegend, WeekRings } from '@/components/WeekRings';
import { useData } from '@/hooks/data';
import type { NudgeDayUsage, NudgeWeekUsage } from '@/lib/nudgeBridge';
import { readWeekUsage } from '@/lib/nudgeUsage';
import { approxDuration, dailyAverage, durationParts, notOpenedDays, todayKey, WEEKDAYS, weekDiff, weekPeriod } from '@/lib/timeClose';
import { colors, fonts, space } from '@/theme';

const CHART_H = 150;
const RING = 28;

/**
 * 週のふりかえり（Figma v8 の W1。#36）。今週（月曜の午前4時から）の使った時間と閉じた回数を、ひと目で見る。
 * 上から：アプリの切り替え（すべて・登録アプリ）、期間、1日の平均と先週との差（向きと量だけ。色は付けない）、
 * 使った時間の棒と平均の点線（開かなかった日は棒なし、記録なしは点線の枠）、同じ列に週の輪、閉じた回数と開かなかった日、凡例、アプリごと。
 * 記録はネイティブ（端末の中だけ）。モジュールがない（web・古い APK）ときは「この端末には記録がありません」
 */
export default function WeekScreen() {
  const { data: apps } = useData((r) => r.nudge.listApps());
  const [selected, setSelected] = useState<string | null>(null);
  const [today] = useState(() => todayKey(Date.now()));

  const view = useMemo(() => {
    const week = readWeekUsage(selected, 0);
    const last = readWeekUsage(selected, -1);
    return { week, last };
    // apps が読めたら読み直す（アプリの切り替えの行と合わせる）
  }, [selected, apps]); // eslint-disable-line react-hooks/exhaustive-deps

  const perApp = useMemo(() => (apps ?? []).map((a) => ({ app: a, week: readWeekUsage(a.packageName, 0) })).filter((x) => x.week), [apps]);
  const { week, last } = view;
  const avg = dailyAverage(week);
  const diff = weekDiff(avg, dailyAverage(last));

  return (
    <Screen testID="week-screen">
      <TopBar title="週のふりかえり" onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      {(apps?.length ?? 0) > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s, paddingVertical: space.xs }}>
          <Chip label="すべて" selected={selected === null} onPress={() => setSelected(null)} testID="week-app-all" />
          {apps!.map((a) => (
            <Chip key={a.packageName} label={a.label} selected={selected === a.packageName} onPress={() => setSelected(a.packageName)}
              testID={`week-app-${a.label}`} />
          ))}
        </ScrollView>
      )}

      {!week ? (
        <T variant="body" color={colors.sub} style={{ marginTop: space.xl }} testID="week-empty">
          この端末には記録がありません。今日のひとつを出すと、使った時間と閉じた回数を端末の中だけで数えます
        </T>
      ) : (
        <View testID="week-body">
          <T variant="note" color={colors.sub} style={{ marginTop: space.l }} testID="week-period">{weekPeriod(week.start)}</T>
          <T variant="note" color={colors.sub}>1日の平均</T>
          <View accessible accessibilityLabel={`1日の平均 ${avg == null ? '記録なし' : approxDuration(avg)}`} testID="week-average">
            <Average ms={avg} />
          </View>
          {diff && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }} testID="week-diff">
              {diff.dir !== 'same' && <Icon name={diff.dir === 'down' ? 'arrowDown' : 'arrowUp'} size={16} color={colors.sub} />}
              <Emph text={diff.text} />
            </View>
          )}

          <T variant="section" color={colors.sub} style={{ marginTop: space.xl, marginBottom: space.m }}>使った時間</T>
          <Bars days={week.days} today={today} avg={avg} />
          <View style={{ marginTop: space.s, paddingRight: 36 }}>
            <WeekRings days={week.days} today={today} size={RING} testID="week-rings" />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.l }}>
            <Emph text={`閉じた ${week.closes}回`} variant="bodyM" color={colors.ink} testID="week-closes" />
            <Emph text={`開かなかった日 ${notOpenedDays(week)}日`} variant="bodyM" color={colors.ink} testID="week-not-opened" />
          </View>
          <View style={{ marginTop: space.s, alignItems: 'flex-start' }}><RingLegend /></View>

          {selected === null && perApp.length > 0 && (
            <View style={{ marginTop: space.xl, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.l }}>
              <T variant="section" color={colors.sub} style={{ marginBottom: space.s }}>アプリごと</T>
              {perApp.map(({ app, week: w }) => (
                <AppWeekRow key={app.packageName} packageName={app.packageName} label={app.label} week={w!} onPress={() => setSelected(app.packageName)} />
              ))}
            </View>
          )}
          <T variant="small" color={colors.sub} style={{ marginTop: space.xl }}>
            時間は端末の中だけで数えた目安です（約）。記録なしは、見守りが止まっていた日です
          </T>
        </View>
      )}
    </Screen>
  );
}

/** 「約 48分」（数字だけ大きく） */
function Average({ ms }: { ms: number | null }) {
  const parts = ms == null ? null : durationParts(ms);
  if (!parts) return <T variant="title" testID="week-average-text">{ms == null ? '–' : '1分未満'}</T>;
  return (
    <T variant="body" color={colors.sub} testID="week-average-text">
      約 {parts.map((p) => (
        <T key={p.unit} variant="body"><T variant="body" style={{ fontFamily: fonts.sansBold, fontSize: 34, lineHeight: 44, fontVariant: ['tabular-nums'] }}>{p.num}</T>{p.unit}</T>
      ))}
    </T>
  );
}

/** 使った時間の棒（月〜日）と平均の点線。今日は文字の色、過ぎた日は border。開かなかった日は棒なし、記録なしは点線の枠、先の日は短い線 */
function Bars({ days, today, avg }: { days: NudgeDayUsage[]; today: string; avg: number | null }) {
  const max = Math.max(60_000, avg ?? 0, ...days.filter((d) => d.state !== 'no_record').map((d) => d.usedMs));
  const h = (ms: number) => Math.max(2, Math.round((ms / max) * CHART_H));
  return (
    <View style={{ height: CHART_H, flexDirection: 'row', paddingRight: 36 }} testID="week-bars">
      {days.map((d, i) => {
        const label = WEEKDAYS[d.weekday] ?? WEEKDAYS[i];
        const value = d.state === 'no_record' ? '記録なし' : d.state === 'pending' ? 'まだ' : d.state === 'not_opened' ? '開かなかった' : approxDuration(d.usedMs);
        return (
          <View key={d.day || i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }} testID={`week-bar-${i}`}
            accessible accessibilityLabel={`${label}曜日。${value}`}>
            {d.state === 'no_record' ? (
              <View style={{ width: 26, height: CHART_H, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 3 }} />
            ) : d.state === 'pending' ? (
              <View style={{ width: 24, height: 2, backgroundColor: colors.line }} />
            ) : d.usedMs >= 60_000 ? (
              <View style={{ width: 26, height: h(d.usedMs), borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: d.day === today ? colors.ink : colors.border }} />
            ) : null}
          </View>
        );
      })}
      {avg != null && avg >= 60_000 && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(0, h(avg) - 9), flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.sub }} />
          <T variant="small" color={colors.sub} style={{ width: 32, textAlign: 'right' }}>平均</T>
        </View>
      )}
    </View>
  );
}

function AppWeekRow({ packageName, label, week, onPress }: { packageName: string; label: string; week: NudgeWeekUsage; onPress: () => void }) {
  const avg = dailyAverage(week);
  const sub = `1日平均 ${avg == null ? '記録なし' : approxDuration(avg)} ・ 閉じた ${week.closes}回`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}。${sub}`} onPress={onPress} testID={`week-row-${label}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 64 }, pressed && { opacity: 0.6 }]}>
      <AppIcon packageName={packageName} label={label} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body">{label}</T>
        <T variant="note" color={colors.sub} testID={`week-row-${label}-sub`}>{sub}</T>
      </View>
      <Icon name="chevronRight" size={20} color={colors.sub} />
    </Pressable>
  );
}
