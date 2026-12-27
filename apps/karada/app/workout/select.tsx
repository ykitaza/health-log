import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Big3Badge } from '@/components/ExerciseFields';
import { Icon } from '@/components/Icon';
import { Input } from '@/components/Input';
import { LoadError } from '@/components/LoadError';
import { Screen } from '@/components/Screen';
import { Badge, Button, Card, Chip, ChipRow, DayNote, EmptyState, Header, ListRow, SectionTitle } from '@/components/ui';
import { useBusy } from '@/hooks/busy';
import { useFocusData } from '@/hooks/data';
import { useToday } from '@/hooks/today';
import { formatJpDate, lastDoneLabel } from '@/lib/date';
import { big3RoleById, searchExercises } from '@/lib/exercises';
import { formatSetShort } from '@/lib/format';
import { effectiveWeightKg, lastTopSets } from '@/lib/training';
import { colors, fonts, radius, space } from '@/theme';

/** 種目の選択（検索、部位のチップ、部位ごとの一覧、前回の記録）。part を渡すと、その部位のチップを選んで開く */
export default function SelectExerciseScreen() {
  const today = useToday();
  // part：はじめに選んでおく部位（記録のタブの「背中の種目を選ぶ」から）
  const { date = today, part: initialPart } = useLocalSearchParams<{ date?: string; part?: string }>();
  const [query, setQuery] = useState('');
  const [part, setPart] = useState<string | null>(initialPart ?? null);
  const { data, error, reload, repos } = useFocusData(async (r) => {
    const [parts, exercises, rows, settings, day, all] = await Promise.all([
      r.catalog.listBodyParts(), r.catalog.listExercises(), r.workouts.allSetRows(), r.settings.get(), r.workouts.getDay(date),
      r.catalog.listExercises({ includeHidden: true }),
    ]);
    return { parts, exercises, rows, settings, day, big3: big3RoleById(all) };
  }, date);

  // 種目ごとの前回（その日まで）のいちばん重いセット
  const last = useMemo(() => {
    const m = new Map<string, { date: string; text: string }>();
    if (!data) return m;
    for (const [id, v] of lastTopSets(data.rows, date)) {
      m.set(id, { date: v.date, text: `前回 ${formatSetShort(effectiveWeightKg(v.top), v.top.reps ?? 0, data.settings.weightUnit)} ・ ${lastDoneLabel(v.date, date, today)}` });
    }
    return m;
  }, [data, date, today]);

  const recordedIds = useMemo(() => new Set((data?.day ?? []).map((e) => e.exerciseId)), [data?.day]);
  const filtered = searchExercises(data?.exercises ?? [], part, query);
  const groups = (data?.parts ?? []).map((p) => ({ part: p, items: filtered.filter((e) => e.bodyPartId === p.id) })).filter((g) => g.items.length > 0);

  // 続けて押しても、記録の入力を2つ開かない
  const { run } = useBusy();
  const choose = (exerciseId: string) => run(async (stayBusy) => {
    const existing = data?.day.find((e) => e.exerciseId === exerciseId) ?? (await repos.workouts.findEntry(date, exerciseId));
    stayBusy();
    router.replace({ pathname: '/workout/entry', params: existing ? { date, entryId: existing.id } : { date, exerciseId } });
  });

  if (error) return <Screen><Header title="種目を選ぶ" onBack={() => router.back()} /><LoadError onRetry={reload} /></Screen>;

  return (
    <Screen>
      <Header
        title="種目を選ぶ"
        subtitle={`${date === today ? '今日' : formatJpDate(date)}に記録`}
        onBack={() => router.back()}
        right={
          <Button label="種目を追加" icon="plus" variant="text" small onPress={() => router.push({ pathname: '/exercises/new', params: part ? { bodyPartId: part } : {} })} style={{ paddingLeft: 12, paddingRight: 12 }} />
        }
      />
      <DayNote date={date} today={today} />
      {/* M3 の search bar（高さ 56、角を丸めきる） */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.l, backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: space.l, height: 56, marginTop: space.s, marginBottom: space.xs }}>
        <Icon name="search" size={24} color={colors.sub} />
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="種目を検索"
          accessibilityLabel="種目を検索"
          returnKeyType="search"
          style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', color: colors.text, fontFamily: fonts.regular, fontSize: 16 }}
        />
      </View>
      <ChipRow>
        <Chip label="すべて" active={part == null} onPress={() => setPart(null)} />
        {data?.parts.map((p) => <Chip key={p.id} label={p.name} active={part === p.id} onPress={() => setPart(p.id)} />)}
      </ChipRow>
      {data && groups.length === 0 && <EmptyState icon="search" title="見つかりません" body="右上の「種目を追加」で新しい種目を作れます" />}
      {groups.map((g) => (
        <View key={g.part.id}>
          <SectionTitle title={g.part.name} />
          <Card style={{ padding: 0 }}>
            {g.items.map((e, i) => {
              const recorded = recordedIds.has(e.id);
              const big3 = data?.big3.has(e.id) ?? false;
              const badge = recorded || big3 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                  {big3 && <Big3Badge />}
                  {recorded && <Badge label="記録済み" tone="star" icon="check" />}
                </View>
              ) : undefined;
              return (
                <ListRow
                  key={e.id}
                  first={i === 0}
                  title={e.name}
                  subtitle={last.get(e.id)?.text ?? 'まだ記録がありません'}
                  badge={badge}
                  onPress={() => choose(e.id)}
                />
              );
            })}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
