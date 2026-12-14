import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { Emph, Screen, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import { useData, useRepos } from '@/hooks/data';
import { DEFAULT_LIFE_AGE, formatCount, LIFE_AGES, lifeWeeksLeft, lifeYearDots, parseBirth } from '@/lib/timeClose';
import { colors, radius, space } from '@/theme';

/** まだ決めていないときの見本の生まれた年月（Figma v7 E4 の見本） */
const SAMPLE_BIRTH = '1985-04';
const DOTS_PER_ROW = 17;

/**
 * 人生の残りの週（Figma v7 E4。#36）。生まれた年月と何歳までから、残りのおおよその週を出す。今日のひとつの大きな数の右に小さく出る。
 * 端末の中だけに置き、同期しない。見本は 1点＝1年（過ぎた年は文字の色、今の年は輪、残りは line）
 */
export default function LifeWeeksScreen() {
  const repos = useRepos();
  const { data: saved } = useData((r) => r.local.timeSettings());
  const [birth, setBirth] = useState(SAMPLE_BIRTH);
  const [age, setAge] = useState<number>(DEFAULT_LIFE_AGE);
  const [sheet, setSheet] = useState<'year' | 'month' | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!saved || ready) return;
    if (saved.life.birth) setBirth(saved.life.birth);
    setAge(saved.life.age);
    setReady(true);
  }, [saved, ready]);

  const [now] = useState(() => Date.now());
  const b = parseBirth(birth)!;
  const weeks = lifeWeeksLeft(birth, age, now) ?? 0;
  const dots = lifeYearDots(birth, age, now);
  const on = saved?.life.on ?? false;
  const thisYear = new Date(now).getFullYear();
  const years = Array.from({ length: 100 }, (_, i) => thisYear - 10 - i);
  const save = async (next: boolean) => {
    await repos.local.setLife({ on: next, birth, age });
    router.back();
  };

  return (
    <Screen testID="life-weeks-screen" footer={(
      <View style={{ gap: space.s }}>
        <Button label={on ? '保存' : 'オンにする'} onPress={() => save(true)} testID="life-weeks-on" />
        <Button label={on ? 'オフにする' : 'やめる'} variant="text" onPress={() => (on ? save(false) : router.back())} testID="life-weeks-cancel" />
      </View>
    )}>
      <TopBar title="人生の残りの週" onBack={() => router.back()} />
      <T variant="body" style={{ marginTop: space.s }}>生まれた年月と目安の年齢から、残りのおおよその週を出します。今日のひとつの右上に、小さく出ます。</T>

      <T variant="section" color={colors.sub} style={{ marginTop: space.xl, marginBottom: space.s }}>生まれた年月</T>
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <Select label={`${b.year} 年`} a11y={`生まれた年 ${b.year}年`} onPress={() => setSheet('year')} testID="life-year" />
        <Select label={`${b.month}月`} a11y={`生まれた月 ${b.month}月`} onPress={() => setSheet('month')} testID="life-month" />
      </View>

      <T variant="section" color={colors.sub} style={{ marginTop: space.xl, marginBottom: space.s }}>何歳までで数えるか</T>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        {LIFE_AGES.map((a) => <Chip key={a} label={`${a} 歳`} selected={age === a} onPress={() => setAge(a)} testID={`life-age-${a}`} />)}
      </View>

      <View style={{ marginTop: space.xl, padding: space.l, borderRadius: radius.button, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, gap: space.m }}
        testID="life-weeks-sample">
        <T variant="small" color={colors.sub}>見本</T>
        <Emph text={`残り 約 ${formatCount(weeks)}週`} variant="body" color={colors.ink} style={{ fontSize: 17 }} testID="life-weeks-sample-text" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: DOTS_PER_ROW * 16, width: '100%' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {dots.map((d, i) => (
            <View key={i} style={{
              width: 10, height: 10, borderRadius: 5,
              backgroundColor: d === 'past' ? colors.ink : d === 'rest' ? colors.line : 'transparent',
              borderWidth: d === 'now' ? 1.5 : 0, borderColor: colors.ink,
            }} />
          ))}
        </View>
        <T variant="small" color={colors.sub}>点ひとつが 1 年。濃い点は過ぎた年、輪は今の年</T>
      </View>
      <T variant="note" color={colors.sub} style={{ marginTop: space.m }}>端末の中だけに置きます。同期しません。目安なので、正確な数ではありません。</T>

      <BottomSheet visible={sheet === 'year'} title="生まれた年" onClose={() => setSheet(null)} testID="life-year-sheet">
        <ScrollView style={{ maxHeight: 360 }}>
          {years.map((y) => (
            <Pressable key={y} accessibilityRole="button" accessibilityState={{ selected: y === b.year }} onPress={() => { setBirth(`${y}-${String(b.month).padStart(2, '0')}`); setSheet(null); }}
              style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center' }, pressed && { opacity: 0.6 }]} testID={`life-year-${y}`}>
              <T variant={y === b.year ? 'bodyM' : 'body'}>{y} 年</T>
            </Pressable>
          ))}
        </ScrollView>
      </BottomSheet>
      <BottomSheet visible={sheet === 'month'} title="生まれた月" onClose={() => setSheet(null)} testID="life-month-sheet">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingBottom: space.m }}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <Chip key={m} label={`${m}月`} selected={m === b.month} testID={`life-month-${m}`}
              onPress={() => { setBirth(`${b.year}-${String(m).padStart(2, '0')}`); setSheet(null); }} />
          ))}
        </View>
      </BottomSheet>
    </Screen>
  );
}

/** 選ぶ欄（押すとシート） */
function Select({ label, a11y, onPress, testID }: { label: string; a11y: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} testID={testID}
      style={({ pressed }) => [{
        flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 48, paddingHorizontal: space.l,
        borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, backgroundColor: colors.surface,
      }, pressed && { opacity: 0.7 }]}>
      <T variant="body" style={{ minWidth: 56 }}>{label}</T>
      <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chevronRight" size={18} color={colors.sub} /></View>
    </Pressable>
  );
}
