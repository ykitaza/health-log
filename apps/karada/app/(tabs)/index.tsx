import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { HomeHeader, ReceivedNotice, RecordSheet } from '@/components/home';
import { HeroData, HomeHero, HeroLatest } from '@/components/HomeHero';
import { BodyPanel, Big3Panel, FuelPanel, LoadPanel, LogPanel, SleepPanel } from '@/components/homeHud';
import { HomeReportsCard } from '@/components/HomeReports';
import { StadiumBlocks, StadiumBodyRow, StadiumCard, StadiumFuelCard } from '@/components/homeStadium';
import { LoadError } from '@/components/LoadError';
import { loadPartDays, todaySuggestion } from '@/components/partDay';
import { Screen } from '@/components/Screen';
import { SyncAlertLine } from '@/components/SyncStatus';
import { T } from '@/components/Text';
import { Button, Fab } from '@/components/ui';
import { useBackToToday } from '@/hooks/backToToday';
import { useFocusData } from '@/hooks/data';
import { useToday } from '@/hooks/today';
import { addDays, DateKey, formatJpDate, formatMonthDay, pickedDayOrToday, weekStart, yearMonth } from '@/lib/date';
import { dayBodyEntries } from '@/lib/dayBody';
import { big3Assignments } from '@/lib/exercises';
import {
  heroPages, heroPhase, injuryCorners, normalPhaseOf, phaseRing,
} from '@/lib/homeHero';
import { goalLine } from '@/lib/home';
import {
  big3Gauge, fuelGauge, latestSession, loadGauge, LOG_LOAD_MORE_WEEKS, LOG_MAX_WEEKS, logFrom, logGrid, logWeekCount, monthSummary, monthSummaryFor, sleepGauge,
} from '@/lib/homeHud';
import { MISSING_BODYWEIGHT_NOTE, recentMissingBodyweight } from '@/lib/bodyweight';
import { injuryNumbers } from '@/lib/injuries';
import { phasePartVolume, volumeWindow } from '@/lib/partVolume';
import { fixingOn, idleMeshes, partRecoveries, recoveryLevels } from '@/lib/recoveryMap';
import { colors, isHud, isStadium, lbl, size, space } from '@/theme';

/**
 * ホーム（刷新 A「計器の盤」）：見出しの行、ヒーロー（フェーズの 1 行と輪、LATEST・INJURY の横スライド。体の色は回復／部位の量）、
 * FUEL、計器の段（BIG3・LOAD・SLEEP）とその下の BODY の 1 行、LOG（直近 4 週の方眼）、
 * レポートのカード（最新のレポート・お知らせ・今週やること）。集計は lib/homeHud.ts と lib/homeHero.ts
 */
export default function HomeScreen() {
  // LOG で選んだ日（過去の日の記録を足す・体調を見る）。null なら今日。未来の日は選べない
  const [picked, setPicked] = useState<DateKey | null>(null);
  // LOG のスクロールでさらにさかのぼる追加の週数
  const [extraLogWeeks, setExtraLogWeeks] = useState(0);
  // 開いたまま日をまたいだら、LOG で選んでいた過去の日も解除して新しい今日へ戻す（前の日に誤って記録を足さないように）
  const today = useToday(() => { setPicked(null); setExtraLogWeeks(0); });
  const selected = pickedDayOrToday(picked, today);
  const isToday = selected === today;
  // 過去の日を見ているときは、Android の戻るでまず今日に戻す
  useBackToToday(isToday, () => setPicked(null));
  const [recording, setRecording] = useState(false);
  const { year, month } = yearMonth(today);
  const { data, error, reload } = useFocusData(async (r) => {
    const [rows, settings, daily, sleep, exercises, injuries, phases, heroBodyMode] = await Promise.all([
      r.workouts.allSetRows(), r.settings.get(), r.body.listDaily(),
      r.health.sleepDays(addDays(today, -6), today),
      // BIG3 の割り当て（筋トレの推移のグラフと同じく、非表示の種目も）
      r.catalog.listExercises({ includeHidden: true }),
      r.injuries.list(),
      r.phases.list(), r.settings.heroBodyMode(),
    ]);
    const baseLogWeeks = logWeekCount(
      [...rows.map((x) => x.date), ...daily.filter((d) => d.weightKg != null).map((d) => d.date), ...injuries.map((i) => i.occurredOn)],
      today,
    );
    const logWeeks = Math.min(LOG_MAX_WEEKS, baseLogWeeks + extraLogWeeks);
    const from = logFrom(today, logWeeks);
    const [meals, partDays] = await Promise.all([r.meals.summaries(from, today), loadPartDays(r, rows)]);
    // 直近のトレーニングの日の種目（ヒーローの札）
    const latest = latestSession(rows, today);
    const entries = latest ? await r.workouts.getDays([latest.date]) : [];
    const weightKg = daily.find((d) => d.date === selected)?.weightKg ?? null;
    return {
      rows, settings, meals: meals.days, daily, sleep, partDays, latest, entries, injuries, phases, big3: big3Assignments(exercises),
      day: selected, weightKg, heroBodyMode, logWeeks,
    };
  }, `${selected}|${today}|${extraLogWeeks}`);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const unit = data?.settings.weightUnit ?? 'kg';
  const ready = data != null;
  const partName = useMemo(() => {
    const m = data?.partDays.nameById;
    return (id: string) => m?.get(id) ?? '';
  }, [data]);

  const hero = useMemo<HeroLatest | null>(() => {
    if (!data?.latest) return null;
    const names = new Map(data.entries.map((e) => [e.exerciseId, e.exerciseName]));
    return {
      session: data.latest,
      ...dayBodyEntries(data.entries, unit),
      prNames: data.latest.prs.map((p) => names.get(p.exerciseId) ?? ''),
    };
  }, [data, unit]);
  // フェーズ（今のフェーズ・療養・止めたフェーズ）。体重は日ごとの値
  const weights = useMemo(() => (data?.daily ?? []).flatMap((d) => (d.weightKg != null ? [{ date: d.date, kg: d.weightKg }] : [])), [data]);
  const phase = useMemo(() => (data ? heroPhase(data.phases, weights, today) : null), [data, weights, today]);
  const normal = phase ? normalPhaseOf(phase) : null;
  const big3 = useMemo(() => (data ? big3Gauge(rows, data.big3, today, normal?.phase.snapshot?.big3 ?? null) : null), [data, rows, today, normal]);
  const load = useMemo(() => loadGauge(rows, today), [rows, today]);
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i)), [today]);
  const sleep = useMemo(() => sleepGauge(data?.sleep ?? [], today), [data, today]);
  const log = useMemo(() => {
    if (!data) return null;
    const suggest = todaySuggestion(data.partDays, today).suggest?.name ?? null;
    return logGrid({
      rows, partName, meals: data.meals, suggest,
      weighed: new Set(data.daily.filter((d) => d.weightKg != null).map((d) => d.date)),
      injured: new Set(data.injuries.map((i) => i.occurredOn)),
      phaseWeek: normal?.progress.week ?? null,
    }, today, data.logWeeks);
  }, [data, rows, partName, today, normal]);
  const monthSum = useMemo(() => (data ? monthSummary(rows, today) : null), [data, rows, today]);
  // 部位の量：今のフェーズ（なければ直近 4 週）の、部位ごとのセット数と 1 週間あたり（カードと体の色・札で同じ数字）
  const volume = useMemo(() => (data ? phasePartVolume(rows, partName, volumeWindow(data.phases, today)) : null), [data, rows, partName, today]);
  const recovery = useMemo(() => {
    if (!data) return null;
    const list = partRecoveries(rows, partName, data.partDays.names, today);
    return { list, fixing: fixingOn(data.injuries, today) };
  }, [data, rows, partName, today]);
  const heroData = useMemo<HeroData | null>(() => {
    if (!data || !phase || !recovery) return null;
    const { list, fixing } = recovery;
    const rehab = phase.kind === 'rehab' ? phase.rehab : null;
    return {
      phase,
      ring: phaseRing(phase, weights, today),
      pages: heroPages(fixing.length > 0),
      recovery: { list, levels: recoveryLevels(list), idle: idleMeshes(list) },
      injury: { fixing, numbers: injuryNumbers(data.injuries), corners: injuryCorners(fixing, rehab, today) },
      volume,
      bodyMode: data.heroBodyMode,
    };
  }, [data, phase, recovery, weights, today, volume]);
  const todayMeal = data?.meals.find((d) => d.date === today) ?? null;
  const fuel = todayMeal ? fuelGauge(todayMeal) : null;
  const body = data?.day === selected ? data : null;

  const bodyPanel = (
    <BodyPanel
      label={isToday ? lbl('BODY', '体重') : lbl(`BODY // ${formatMonthDay(selected)}`, `体重 ${formatMonthDay(selected)}`)}
      weightKg={body?.weightKg ?? null}
      goal={body ? goalLine(body.weightKg, body.settings.goalWeightKg ?? null, unit) : null}
      unit={unit}
      onPress={() => router.navigate({ pathname: '/body', params: { date: selected } })}
    />
  );

  if (error) return <Screen tab><LoadError onRetry={reload} /></Screen>;

  if (isStadium) {
    // スタジアム（#324 の案 A）：見出し → ヒーローの白いカード（フェーズ・体・切り替え・四隅のタイル）→ 今日の食事 →
    // BIG3・今週の負荷量・昨夜の睡眠のブロック → 体重 → 直近4週（LOG。過去の日を選ぶ）→ レポート。
    // 集計は HUD・クラシックと同じ。LOG とレポートのカードはまだ作り直していない（クラシックの形をスタジアムの色で、白いカードに載せる）
    return (
      <View style={{ flex: 1 }}>
      <Screen tab fab bottomSpace={size.fab + space.l * 2} underStatusBar>
        <HomeHeader year={year} month={month} />
        <SyncAlertLine />
        <HomeHero today={today} unit={unit} latest={hero} ready={ready} data={heroData} />
        <View style={s.stadiumSection}><StadiumFuelCard fuel={fuel} date={today} /></View>
        <View style={s.stadiumSection}><StadiumBlocks big3={big3} load={load} sleep={sleep} unit={unit} ready={ready} /></View>
        <View style={s.stadiumSection}>
          <StadiumBodyRow
            label={isToday ? '体重' : `体重 ${formatMonthDay(selected)}`}
            weightKg={body?.weightKg ?? null}
            goal={body ? goalLine(body.weightKg, body.settings.goalWeightKg ?? null, unit) : null}
            unit={unit}
            onPress={() => router.navigate({ pathname: '/body', params: { date: selected } })}
          />
        </View>
        {log && (
          <StadiumCard style={s.stadiumSection}>
            <LogPanel
              weeks={log} month={monthSum} monthFor={(y, m) => monthSummaryFor(rows, y, m, today)}
              selected={selected} unit={unit} onPressDay={(d) => setPicked(d === today ? null : d)}
              canLoadMore={(data?.logWeeks ?? 0) < LOG_MAX_WEEKS}
              onReachTop={() => setExtraLogWeeks((n) => n + LOG_LOAD_MORE_WEEKS)}
            />
          </StadiumCard>
        )}
        {!isToday && (
          <View style={s.pickedRow}>
            <T variant="bodyM" color={colors.sub}>{formatJpDate(selected)}を表示しています</T>
            <Button label="今日に戻る" icon="calendar" variant="text" small onPress={() => setPicked(null)} style={{ paddingLeft: 12, paddingRight: 12 }} />
          </View>
        )}
        {data != null && recentMissingBodyweight(rows, today) && (
          <T variant="bodyS" color={colors.sub} style={{ marginTop: space.s }} testID="missing-bodyweight">{MISSING_BODYWEIGHT_NOTE}</T>
        )}
        <StadiumCard style={s.stadiumSection}>
          <HomeReportsCard />
        </StadiumCard>
      </Screen>
      <Fab label="記録する" onPress={() => setRecording(true)} style={s.fab} testID="home-record" />
      <ReceivedNotice bottom={size.fab + space.l * 2} />
      <RecordSheet visible={recording} date={selected} today={today} onClose={() => setRecording(false)} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
    <Screen tab fab bottomSpace={size.fab + space.l * 2} underStatusBar>
      <HomeHeader year={year} month={month} />
      {/* 同期が続けて失敗しているときだけ、見出しの下に1行で知らせる（ふだんは出さない。時刻と未送信の件数はアカウントの画面） */}
      <SyncAlertLine />
      <HomeHero today={today} unit={unit} latest={hero} ready={ready} data={heroData} />

      <View style={[s.row, CLASSIC_SECTION]}>
        <FuelPanel fuel={fuel} date={today} />
      </View>
      {/* クラシックは数字の帳：BIG3・今週の負荷量・昨夜の睡眠・体重を同じ高さの行に縦に並べ、上に墨の罫（「クラシックの決まり」） */}
      <View style={[isHud ? s.row : s.ledger, CLASSIC_SECTION]}>
        <Big3Panel gauge={big3} unit={unit} ready={ready} />
        <LoadPanel gauge={load} dates={weekDates} today={today} unit={unit} ready={ready} />
        <SleepPanel gauge={sleep} today={today} />
        {!isHud && bodyPanel}
        {!isHud && <View style={s.ledgerRule} pointerEvents="none" />}
      </View>
      {/* BODY：体重と目標まで（その日。LOG で選んだ日）。睡眠は SLEEP だけ、安静時心拍はホームに出さない */}
      {isHud && <View style={{ marginTop: space.s }}>{bodyPanel}</View>}
      {log && (
        <View style={[{ marginTop: space.s }, CLASSIC_SECTION]}>
          <LogPanel
            weeks={log} month={monthSum} monthFor={(y, m) => monthSummaryFor(rows, y, m, today)}
            selected={selected} unit={unit} onPressDay={(d) => setPicked(d === today ? null : d)}
            canLoadMore={(data?.logWeeks ?? 0) < LOG_MAX_WEEKS}
            onReachTop={() => setExtraLogWeeks((n) => n + LOG_LOAD_MORE_WEEKS)}
          />
        </View>
      )}
      {/* LOG で選んだ日（BODY と「記録する」がその日になる）。押した所の近くに出す */}
      {!isToday && (
        <View style={s.pickedRow}>
          <T variant="bodyM" color={colors.sub}>{formatJpDate(selected)}を表示しています</T>
          <Button label="今日に戻る" icon="calendar" variant="text" small onPress={() => setPicked(null)} style={{ paddingLeft: 12, paddingRight: 12 }} />
        </View>
      )}

      {data != null && recentMissingBodyweight(rows, today) && (
        <T variant="bodyS" color={colors.sub} style={{ marginTop: space.s }} testID="missing-bodyweight">{MISSING_BODYWEIGHT_NOTE}</T>
      )}
      <View style={[{ marginTop: space.l }, CLASSIC_SECTION]}>
        <HomeReportsCard />
      </View>
    </Screen>
    <Fab label="記録する" onPress={() => setRecording(true)} style={s.fab} testID="home-record" />
    <ReceivedNotice bottom={size.fab + space.l * 2} />
    <RecordSheet visible={recording} date={selected} today={today} onClose={() => setRecording(false)} />
    </View>
  );
}

/** クラシックの段の間（「クラシックの決まり」の段の間 48） */
const CLASSIC_SECTION = isHud ? null : { marginTop: 48 };

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.s, marginTop: space.s },
  ledger: { marginTop: space.s },
  ledgerRule: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: colors.text },
  pickedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.s },
  fab: { position: 'absolute', right: space.l, bottom: space.l },
  stadiumSection: { marginTop: space.m },
});
