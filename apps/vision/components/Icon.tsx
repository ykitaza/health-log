import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '@/theme';

/** 線のアイコン（24 の枠、線 1.5。v5 の仕様の7つと、済みの印 check（v6）、時間と閉じるの home・arrowDown・arrowUp（v8）。文字の「<」「>」は使わない） */
type Shape = { p?: string[]; c?: [number, number, number][]; r?: [number, number, number, number, number][] };

const SHAPES = {
  back: { p: ['m12 19-7-7 7-7', 'M19 12H5'] },
  close: { p: ['M18 6 6 18', 'm6 6 12 12'] },
  settings: { p: ['M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'], c: [[12, 12, 3]] },
  plus: { p: ['M5 12h14', 'M12 5v14'] },
  chevronRight: { p: ['m9 18 6-6-6-6'] },
  photo: { r: [[3, 3, 18, 18, 2]], c: [[9, 9, 2]], p: ['m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'] },
  external: { p: ['M7 7h10v10', 'M7 17 17 7'] },
  check: { p: ['M20 6 9 17l-5-5'] },
  /** 「閉じる」（ホームへ。#36） */
  home: { p: ['M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8', 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'] },
  /** 先週との差（色は付けない。#36） */
  arrowDown: { p: ['M12 5v14', 'm19 12-7 7-7-7'] },
  arrowUp: { p: ['M12 19V5', 'm5 12 7-7 7 7'] },
} satisfies Record<string, Shape>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 24, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  const s: Shape = SHAPES[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {s.p?.map((d, i) => <Path key={`p${i}`} d={d} />)}
      {s.c?.map(([cx, cy, r], i) => <Circle key={`c${i}`} cx={cx} cy={cy} r={r} />)}
      {s.r?.map(([x, y, w, h, rx], i) => <Rect key={`r${i}`} x={x} y={y} width={w} height={h} rx={rx} />)}
    </Svg>
  );
}
