import { StyleSheet } from 'react-native';
import { MIN_TOUCH } from '@/lib/touch';
import { CheckRow } from '../CheckRow';

// チェックの行の押せる範囲が 48dp 以上か（土台の components/__tests__/touch.test.tsx と同じ確かめ方）
test('CheckRow は縦 48 以上', () => {
  const el = CheckRow({ label: '場面の言葉', checked: true, onToggle: () => {} }) as { props: { style: (s: { pressed: boolean }) => unknown } };
  const st = StyleSheet.flatten(el.props.style({ pressed: false }) as never) as { minHeight?: number };
  expect(st.minHeight ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH);
});
