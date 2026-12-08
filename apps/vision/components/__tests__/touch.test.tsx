import { StyleSheet } from 'react-native';
import { ADD_SLOP } from '@/lib/realized';
import { MIN_TOUCH } from '@/lib/touch';
import { Button, IconButton } from '../Button';
import { Chip } from '../Chip';
import { DONE_SLOP } from '../StepRow';

// 押せる部品の押せる範囲（見た目＋hitSlop）が 48dp 以上か。web（E2E）では hitSlop を確かめられないので、値で確かめる（ことばと同じ）
type Side = 'top' | 'bottom' | 'left' | 'right';
const slop = (v: unknown, side: Side) => (typeof v === 'number' ? v : ((v as Record<string, number> | undefined)?.[side] ?? 0));
type El = { props: { style?: unknown; hitSlop?: unknown } };
const flat = (el: El) => {
  const st = typeof el.props.style === 'function' ? (el.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false }) : el.props.style;
  return StyleSheet.flatten(st as never) as { width?: number; height?: number; minHeight?: number };
};
const height = (el: El) => {
  const st = flat(el);
  return (st.minHeight ?? st.height ?? 0) + slop(el.props.hitSlop, 'top') + slop(el.props.hitSlop, 'bottom');
};
const width = (el: El) => (flat(el).width ?? 0) + slop(el.props.hitSlop, 'left') + slop(el.props.hitSlop, 'right');

describe('押せる部品の最小の大きさ', () => {
  test.each(['primary', 'secondary', 'text'] as const)('Button（%s）は縦 48 以上', (variant) => {
    expect(height(Button({ label: '残す', onPress: () => {}, variant }))).toBeGreaterThanOrEqual(MIN_TOUCH);
  });

  test('IconButton は縦横 48 以上', () => {
    const el = IconButton({ name: 'settings', label: '設定', onPress: () => {} });
    expect(width(el)).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(height(el)).toBeGreaterThanOrEqual(MIN_TOUCH);
  });

  test('Chip は縦 48 以上（見た目は 40 のまま）', () => {
    const el = Chip({ label: '仕事', onPress: () => {} });
    expect(flat(el).minHeight).toBe(40);
    expect(height(el)).toBeGreaterThanOrEqual(MIN_TOUCH);
  });

  test('「やった」（見た目は 1 行の文字 24）は縦 48 以上', () => {
    expect(24 + DONE_SLOP.top + DONE_SLOP.bottom).toBeGreaterThanOrEqual(MIN_TOUCH);
  });

  test('「＋ 残す」（叶った瞬間。見た目は 1 行の文字 24）は縦 48 以上', () => {
    expect(24 + ADD_SLOP.top + ADD_SLOP.bottom).toBeGreaterThanOrEqual(MIN_TOUCH);
  });
});
