import { View } from 'react-native';
import type { DayBandShape } from '@/lib/timeClose';
import { colors } from '@/theme';

/**
 * 1日の帯（v8 の部品「1日の帯」）：出さない時間の終わりから始まりまでの細い帯。過ぎた時間は border の灰、
 * そのうちこのアプリを使った時間は文字の色、残りは line。形は lib/timeClose.ts の dayBandOf（時刻から幅を出す）
 */
export function DayBand({ shape, testID }: { shape: DayBandShape; testID?: string }) {
  const pct = (v: number) => `${(v * 100).toFixed(2)}%` as const;
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' }} testID={testID}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(shape.past), backgroundColor: colors.border }} />
      {shape.used && (
        <View style={{
          position: 'absolute', top: 0, bottom: 0, left: pct(shape.used.from), width: pct(shape.used.to - shape.used.from),
          minWidth: 3, backgroundColor: colors.ink,
        }} />
      )}
    </View>
  );
}
