import { Text, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { DayBand } from '@/components/DayBand';
import { DayRing } from '@/components/DayRing';
import { Emph, T } from '@/components/Text';
import type { NudgeTodayUsage } from '@/lib/nudgeBridge';
import type { TodayOneStep } from '@/lib/todayOne';
import {
  dayBandOf, durationParts, formatCount, headerLabel, Headline, headlineNote, headlineOf, headlineSpeech, remainingText,
} from '@/lib/timeClose';
import { colors, fonts, space } from '@/theme';

/** 今日のひとつに出す時間（TodayOneRoot がネイティブと端末の設定から作る。web の開発用の画面は偽の値） */
export type TodayTime = {
  usage: NudgeTodayUsage;
  /** 出さない時間の終わり（HH:MM）。1日の帯の始まり。なければ 4:00 */
  quietEnd: string | null;
  /** 人生の残りの週（設定でオンにしたときだけ。オフなら null） */
  lifeWeeks: number | null;
  /** 読んだ時刻（エポックのミリ秒） */
  now: number;
};

/**
 * 今日のひとつの時間の段（Figma v8 の I1・I1-短・I1-ぶり・I1-週）。見出しの行（アプリのアイコンと名前・今日の残り）、
 * 大きな数（1つだけ。34 の太字、等幅の数字）、1日の帯、下の1行（一歩への置き換え・離れた時刻・使った時間）。
 * 色は今までのまま（緑は使わない）。赤・警告の形にしない
 */
export function TimeBlock({ time, app, step }: { time: TodayTime; app: { packageName: string; label: string }; step: TodayOneStep | null }) {
  const { usage } = time;
  const h = headlineOf(usage);
  const note = headlineNote(h, usage, step);
  const band = dayBandOf({
    now: time.now, start: time.quietEnd, endsAt: usage.remaining.endsAt, usedMs: usage.usedMs,
    usedEndsAt: h.kind === 'since' ? h.from : time.now,
  });
  const life = time.lifeWeeks != null ? `人生の残り 約 ${formatCount(time.lifeWeeks)}週` : null;
  return (
    <View style={{ gap: space.s }} testID="today-one-time">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <AppIcon packageName={app.packageName} label={app.label} size={20} />
        <T variant="note" color={colors.sub} numberOfLines={1} style={{ flex: 1 }} testID="today-one-time-label">{headerLabel(h, usage, app.label)}</T>
        {h.kind !== 'remaining' && <Emph text={remainingText(usage)} variant="small" testID="today-one-remaining" />}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s }}>
        <View style={{ flex: 1 }} accessible accessibilityLabel={headlineSpeech(h)} testID="today-one-headline">
          <Big h={h} />
        </View>
        <View style={{ alignItems: 'flex-end', paddingBottom: 4 }}>
          {h.kind === 'remaining' && <T variant="small" color={colors.sub}>{usage.remaining.endsAt} まで</T>}
          {life && (
            <View accessible accessibilityLabel={`目安の残り 約 ${formatCount(time.lifeWeeks ?? 0)}週`}>
              <Emph text={life} variant="small" testID="today-one-life" />
            </View>
          )}
        </View>
      </View>
      {band && <DayBand shape={band} testID="today-one-band" />}
      {note && <Emph text={note} testID="today-one-time-note" />}
    </View>
  );
}

const NUM = { fontFamily: fonts.sansBold, fontSize: 34, lineHeight: 44, color: colors.ink, fontVariant: ['tabular-nums'] as const };
const UNIT = { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink };
const PRE = { fontFamily: fonts.sans, fontSize: 15, color: colors.sub };

/** 大きな数。数字だけ太く大きく、単位は小さく、「約」は補足の色 */
function Big({ h }: { h: Headline }) {
  if (h.kind === 'yesterday') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}>
        <DayRing state="not_opened" size={24} />
        <T variant="title" testID="today-one-big">きのうは開かなかった</T>
      </View>
    );
  }
  const ms = h.ms;
  const parts = durationParts(ms);
  const prefix = h.kind === 'remaining' ? 'あと ' : '約 ';
  return (
    <Text style={{ fontFamily: fonts.sans }} numberOfLines={1} testID="today-one-big">
      <Text style={PRE}>{prefix}</Text>
      {parts
        ? parts.map((p) => <Text key={p.unit}><Text style={NUM}>{p.num}</Text><Text style={UNIT}>{p.unit}</Text></Text>)
        : <Text style={[NUM, { fontSize: 26 }]}>1分未満</Text>}
      {h.kind === 'since' && <Text style={UNIT}>ぶり</Text>}
    </Text>
  );
}
