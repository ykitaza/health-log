import { View } from 'react-native';
import type { NudgeDayUsage } from '@/lib/nudgeBridge';
import { dayStateSpeech, WEEKDAYS } from '@/lib/timeClose';
import { colors, fonts, space } from '@/theme';
import { DayRing } from './DayRing';
import { T } from './Text';

/**
 * 週の輪の列（月〜日。v8 の C1・W1）。今日の曜日だけ太く。週は月曜の午前4時から（ネイティブの getWeekUsage）
 */
export function WeekRings({ days, today, size = 30, testID }: { days: NudgeDayUsage[]; today: string; size?: number; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} testID={testID}>
      {days.map((d, i) => {
        const isToday = d.day === today;
        const label = WEEKDAYS[d.weekday] ?? WEEKDAYS[i];
        return (
          <View key={d.day || i} style={{ flex: 1, alignItems: 'center', gap: space.xs }} accessible
            accessibilityLabel={`${label}曜日${isToday ? '（今日）' : ''}。${dayStateSpeech(d)}`} testID={testID ? `${testID}-${i}` : undefined}>
            <DayRing state={d.state} count={d.closes} size={size} />
            <T variant="small" color={isToday ? colors.ink : colors.sub} style={isToday ? { fontFamily: fonts.sansBold } : undefined}>{label}</T>
          </View>
        );
      })}
    </View>
  );
}

/** 凡例（開かなかった・閉じた・開いた・記録なし） */
export function RingLegend({ testID }: { testID?: string }) {
  const items = [['not_opened', '開かなかった'], ['closed', '閉じた'], ['opened', '開いた'], ['no_record', '記録なし']] as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.m, rowGap: space.xs }} testID={testID}>
      {items.map(([state, label]) => (
        <View key={state} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <DayRing state={state} count={null} size={14} />
          <T variant="small" color={colors.sub}>{label}</T>
        </View>
      ))}
    </View>
  );
}
