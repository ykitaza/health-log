import fs from 'fs';
import path from 'path';
import {
  DOT_FROM, dotPullScale, dotPulse, MARK_DOT, MARK_DROP, MARK_GLYPH_PATH, MARK_VIEWBOX, markPose, POP_SCALE, PULSE_MIN_OPACITY,
  PULSE_SCALE, pullMarkMotion, reachedThreshold,
} from '../sync/pullMark';
import { duration } from '@/theme/motion';

const ICON = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'icon-src', 'icon.svg'), 'utf8');

describe('形', () => {
  test('字と点は、アプリのアイコン（assets/icon-src/icon.svg）と同じ', () => {
    expect(ICON).toContain(`<path d="${MARK_GLYPH_PATH}"`);
    expect(ICON).toContain(`<circle cx="${MARK_DOT.cx}" cy="${MARK_DOT.cy}" r="${MARK_DOT.r}"`);
    // アイコンの中で、字と点は動かしていない（座標をそのまま使える）
    expect(ICON).toContain('transform="translate(512 512) scale(1) translate(-512 -512)"');
  });

  test('いちばん大きくなった点（はずむとき・ふくらむとき）も、切り出す範囲に入る', () => {
    const r = MARK_DOT.r * Math.max(POP_SCALE, PULSE_SCALE);
    expect(MARK_DOT.cx + r).toBeLessThanOrEqual(MARK_VIEWBOX.x + MARK_VIEWBOX.width);
    expect(MARK_DOT.cy + r).toBeLessThanOrEqual(MARK_VIEWBOX.y + MARK_VIEWBOX.height);
    // 字の外形（x 242〜789、y 250〜804）も入る
    expect(MARK_VIEWBOX.x).toBeLessThan(242);
    expect(MARK_VIEWBOX.y).toBeLessThan(250);
  });
});

describe('しきい値', () => {
  test('引っぱった量が 1（しきい値）まで来たら、同期すると決まる', () => {
    expect(reachedThreshold(0)).toBe(false);
    expect(reachedThreshold(0.99)).toBe(false);
    expect(reachedThreshold(1)).toBe(true);
    expect(reachedThreshold(1.3)).toBe(true);
  });
});

describe('引っぱった量 → 字と点', () => {
  test('字は上から下りてきて、薄い状態から濃くなる', () => {
    expect(markPose(0)).toEqual({ translateY: -MARK_DROP, opacity: 0.2 });
    expect(markPose(0.5).translateY).toBeCloseTo(-MARK_DROP / 2);
    expect(markPose(1)).toEqual({ translateY: 0, opacity: 1 });
  });

  test('点は後半で 0 から現れ、しきい値で元の大きさになる。行き過ぎても大きくならない', () => {
    expect(dotPullScale(0)).toBe(0);
    expect(dotPullScale(DOT_FROM)).toBe(0);
    const mid = dotPullScale((DOT_FROM + 1) / 2);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);
    expect(dotPullScale(1)).toBe(1);
    expect(dotPullScale(1.5)).toBe(1);
    expect(dotPullScale(-1)).toBe(0);
  });
});

describe('同期のあいだの点', () => {
  test('元の大きさ・濃さから始め、周期のまん中でいちばんふくらんで薄くなり、また戻る。周期の始めと終わりは同じ', () => {
    expect(dotPulse(0)).toEqual({ scale: 1, opacity: 1 });
    const peak = dotPulse(0.5);
    expect(peak.scale).toBeCloseTo(PULSE_SCALE);
    expect(peak.opacity).toBeCloseTo(PULSE_MIN_OPACITY);
    expect(dotPulse(0.25).scale).toBeGreaterThan(1);
    expect(dotPulse(0.25).scale).toBeLessThan(PULSE_SCALE);
    expect(dotPulse(1).scale).toBeCloseTo(1);
    expect(dotPulse(1).opacity).toBeCloseTo(1);
  });

  test('ふくらみは控えめ（はずむときより小さく、消えきらない）', () => {
    expect(PULSE_SCALE).toBeLessThan(POP_SCALE);
    expect(PULSE_MIN_OPACITY).toBeGreaterThan(0.3);
  });
});

describe('動きを減らす設定', () => {
  test('オンなら、はずむ・ふくらむ動きはせず、マークを出して消すだけ（長さ 0）', () => {
    expect(pullMarkMotion(true, duration)).toEqual({ enterMs: 0, exitMs: 0, loop: false, pop: false });
  });

  test('オフなら、出る 250ms、消える 150ms（消えるほうが短い）。同期中はくり返し動く', () => {
    expect(pullMarkMotion(false, duration)).toEqual({ enterMs: 250, exitMs: 150, loop: true, pop: true });
  });
});
