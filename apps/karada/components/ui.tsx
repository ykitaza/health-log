import { router } from 'expo-router';
import { ReactNode, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { formatJpDate } from '@/lib/date';
import { colors, isHud, isStadium, radius, size as sz, space, stadiumRadius } from '@/theme';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon, IconName } from './Icon';
import { ItemLayout, PressableScale, SlidingMark } from './motion';
import { T } from './Text';

/** 使えないものの文字・アイコンの透明度（M3 の 38%） */
const DISABLED_OPACITY = 0.38;

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View style={[s.card, style]} testID={testID}>{children}</View>;
}

type ButtonVariant = 'primary' | 'tonal' | 'secondary' | 'outline' | 'text' | 'danger';

type ButtonProps = {
  label: string;
  onPress: () => void;
  /**
   * primary：塗り（主な操作）／tonal：薄い緑の塗り／secondary：灰色の塗り（やめる・キャンセルなど）／
   * outline：枠だけ／text：文字だけ／danger：消す・外す（error の色の文字）
   */
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** 高さ 48（M）。ないときは 56（L） */
  small?: boolean;
  testID?: string;
  /** 処理中（保存など）。押せなくし、読み上げで「処理中」と伝える。文言は呼ぶ側で「保存しています…」などに変える */
  busy?: boolean;
  /** 読み上げの名前（並びの中で見た目の文字が同じとき、「ベンチプレスを外す」のように区別する） */
  accessibilityLabel?: string;
};

/**
 * クラシック（紙の記録帳）の、選んだもの・主な操作の色：墨の地に紙の文字（「クラシックの決まり」。緑のボタンは作らない）。
 * HUD は今までどおり緑の濃淡
 */
const SELECTED = isHud ? { bg: colors.accentDark, fg: colors.onAccentDark } : { bg: colors.text, fg: colors.bg };

/** スタジアム（#324）：主な操作は紫の地に白の文字、淡い紫の塗り、文字だけのボタンは紫。選んだもの（SELECTED）はクラシックと同じ墨の地 */
const BUTTON_BG: Record<ButtonVariant, string> = isHud
  ? { primary: colors.accent, tonal: colors.accentDark, secondary: colors.input, outline: 'transparent', text: 'transparent', danger: 'transparent' }
  : isStadium
    ? { primary: colors.accent, tonal: colors.accentDark, secondary: colors.input, outline: 'transparent', text: 'transparent', danger: 'transparent' }
    : { primary: colors.text, tonal: colors.input, secondary: colors.input, outline: 'transparent', text: 'transparent', danger: 'transparent' };
const BUTTON_FG: Record<ButtonVariant, string> = isHud
  ? { primary: colors.onAccent, tonal: colors.onAccentDark, secondary: colors.text, outline: colors.accent, text: colors.accent, danger: colors.danger }
  : isStadium
    ? { primary: colors.onAccent, tonal: colors.onAccentDark, secondary: colors.text, outline: colors.accent, text: colors.accent, danger: colors.danger }
    : { primary: colors.bg, tonal: colors.text, secondary: colors.text, outline: colors.text, text: colors.text, danger: colors.danger };

/**
 * Android でボタンの文字の最後が切れる（「AI で記録」が「AI で記」になる）のを防ぐ。
 * Android の RN は adjustsFontSizeToFit のとき「…」を出さず、測った幅より描く幅がわずかでも広いと、最後の字を2行目に送って隠す。
 * lineHeight があると段落の装飾（LineHeightSpan）が付き、1行専用の BoringLayout が使えず、行を折る StaticLayout で測って描く。
 * 行の高さは付けず（ボタンの高さは minHeight で決まり、文字はまん中に置く）、折り方も simple にして、測る幅と描く幅をそろえる
 */
const ANDROID_LABEL = { lineHeight: undefined };

/** スタジアムの切り替えの選んだ印：一段上の面の丸い溝の中の、墨の丸い札（#324 の案 A の「回復／部位の量」）。溝の色の縁で内側に見せる */
const SEGMENT_MARK_STADIUM: ViewStyle = { borderRadius: radius.full, borderWidth: 4, borderColor: colors.input };

/** M3 の button。角は丸めきる。使えないときは灰色の地と 38% の文字（色だけにしない：押しても反応しない・読み上げで使用不可） */
export function Button({ label, onPress, variant = 'primary', icon, disabled: off, style, small, testID, busy, accessibilityLabel }: ButtonProps) {
  const disabled = off || busy;
  const filled = variant === 'primary' || variant === 'tonal' || variant === 'secondary';
  const bg = disabled && filled ? colors.disabledContainer : BUTTON_BG[variant];
  const fg = disabled ? colors.text : BUTTON_FG[variant];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      aria-busy={!!busy}
      testID={testID}
      style={[
        s.button,
        { backgroundColor: bg, minHeight: small ? sz.buttonM : sz.buttonL, paddingLeft: icon ? 16 : 24 },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.outline },
        style,
      ]}
    >
      <View style={[s.buttonInner, disabled && { opacity: DISABLED_OPACITY }]}>
        {icon && <Icon name={icon} color={fg} size={small ? 20 : 24} />}
        <T variant={small ? 'labelL' : 'titleM'} color={fg} numberOfLines={1} adjustsFontSizeToFit textBreakStrategy="simple" style={[{ flexShrink: 1 }, Platform.OS === 'android' && ANDROID_LABEL]}>{label}</T>
      </View>
    </PressableScale>
  );
}

type IconButtonVariant = 'standard' | 'tonal' | 'selected' | 'outlined';

/**
 * M3 の icon button。見た目は 40 の丸、押せる範囲は 48。disabled は押せなくし、読み上げで「使用不可」、アイコンは使えない色。
 * bg を渡すと variant の地より優先する
 */
export function IconButton({ name, onPress, label, color, bg, variant = 'standard', size = sz.iconButton, disabled, testID }: {
  name: IconName; onPress: () => void; label: string; color?: string; bg?: string; variant?: IconButtonVariant; size?: number;
  disabled?: boolean; testID?: string;
}) {
  const base = { standard: 'transparent', tonal: colors.input, selected: SELECTED.bg, outlined: 'transparent' }[variant];
  const fg = disabled ? colors.disabled : color ?? (variant === 'selected' ? SELECTED.fg : colors.text);
  const outer = Math.max(size, sz.touch);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      scaleTo={0.92}
      style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={[
          { width: size, height: size, borderRadius: isHud ? size / 2 : radius.s, backgroundColor: disabled && (bg ?? base) !== 'transparent' ? colors.disabledContainer : bg ?? base, alignItems: 'center', justifyContent: 'center' },
          variant === 'outlined' && { borderWidth: 1, borderColor: colors.outline },
        ]}
      >
        <Icon name={name} color={fg} size={Math.round(size * 0.6)} />
      </View>
    </PressableScale>
  );
}

/** M3 の small top app bar（高さ 64）。戻るボタンと題。overline と subtitle（補足）は題の上に出す（Figma の TopAppBar）。badge は題の横の印 */
export function Header({ title, subtitle, onBack, right, overline, badge }: {
  title: string; subtitle?: string; overline?: string; onBack?: () => void; right?: ReactNode; badge?: ReactNode;
}) {
  return (
    <View style={[s.header, !onBack && { paddingLeft: 12 }]}>
      {onBack && <IconButton name="back" label="戻る" onPress={onBack} />}
      <View style={{ flex: 1 }}>
        {(overline || subtitle) && <T variant="bodyS" color={colors.sub} numberOfLines={1}>{[overline, subtitle].filter(Boolean).join(' ・ ')}</T>}
        {badge && isStadium ? (
          // スタジアムは札を題の下に置く（札の横だと題が「右肩…」と切れる。#324）
          <View style={{ alignItems: 'flex-start', gap: 2, paddingBottom: space.xs }}>
            <T variant="titleL" numberOfLines={2} accessibilityRole="header">{title}</T>
            {badge}
          </View>
        ) : badge ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <T variant="titleL" numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
            {badge}
          </View>
        ) : (
          <T variant="titleL" numberOfLines={1} accessibilityRole="header">{title}</T>
        )}
      </View>
      {right}
    </View>
  );
}

/** 設定への入口（どのタブの右上にも置く） */
export function SettingsButton() {
  return <IconButton name="gear" label="設定" onPress={() => router.push('/settings')} testID="open-settings" />;
}

/** タブの画面の上の段（高さ 64）。題（24）と、右に操作（actions）と設定の歯車 */
export function TabHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <View style={s.tabHeader}>
      <View style={{ flex: 1 }}><T variant="headlineS" accessibilityRole="header">{title}</T></View>
      {actions}
      <SettingsButton />
    </View>
  );
}

/**
 * 記録する日が今日でないときの知らせ（記録の画面の上）。過去の日なら、その日に記録していることを、
 * 未来の日なら記録できないことを出す。今日なら何も出さない
 */
export function DayNote({ date, today }: { date: string; today: string }) {
  if (date === today) return null;
  const future = date > today;
  return (
    <View style={[s.dayNote, isHud ? { backgroundColor: future ? colors.dangerDark : colors.accentDark } : { borderLeftColor: future ? colors.danger : colors.text }]}>
      <Icon name="calendar" size={20} color={DAY_NOTE_FG[future ? 'future' : 'past']} />
      <T variant="labelL" color={DAY_NOTE_FG[future ? 'future' : 'past']} style={{ flexShrink: 1 }}>
        {future ? '未来の日には記録できません' : `過去の日（${formatJpDate(date)}）に記録しています`}
      </T>
    </View>
  );
}

/** 今日でない日の知らせの文字。クラシックは塗らず、左の罫（墨・未来は赤）と同じ色の文字 */
const DAY_NOTE_FG = isHud ? { past: colors.onAccentDark, future: colors.onDangerDark } : { past: colors.text, future: colors.danger };

/** チップの見た目の高さ。押せる範囲は上下を広げて 48 */
export const CHIP_HEIGHT = 32;

/** M3 の filter chip。選んだものはチェックの印も出す（色だけにしない） */
/** accessibilityLabel：読み上げの名前（省くと label。同じ label のチップが画面に並ぶときに、何の選択肢かを足す） */
/** note は名前の右の小さな補足（記録の画面の部位のチップの「あと1日」）。dot はその前の色の点（色だけにしないよう note と使う） */
export function Chip({ label, active, onPress, disabled, accessibilityLabel, note, dot }: {
  label: string; active?: boolean; onPress: () => void; disabled?: boolean; accessibilityLabel?: string; note?: string; dot?: string;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-selected={!!active}
      onPress={onPress}
      disabled={disabled}
      style={{ minHeight: sz.touch, justifyContent: 'center' }}
    >
      <View
        style={[
          s.chip,
          active ? { backgroundColor: SELECTED.bg, borderColor: SELECTED.bg, paddingLeft: 8 } : { borderColor: colors.outline },
          disabled && { opacity: DISABLED_OPACITY },
        ]}
      >
        {active && <Icon name="check" size={18} color={SELECTED.fg} />}
        <T variant="labelL" bold={!!active} color={active ? SELECTED.fg : CHIP_FG}>{label}</T>
        {dot && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />}
        {note && <T variant="bodyS" color={active ? SELECTED.fg : colors.sub} style={{ marginLeft: dot ? -4 : 0 }}>{note}</T>}
      </View>
    </PressableScale>
  );
}

/** 選んでいないチップの文字（クラシックは墨） */
const CHIP_FG = isHud ? colors.sub : colors.text;

export function ChipRow({ children, fade = colors.bg }: { children: ReactNode; fade?: string }) {
  // スタジアム（#324）：右にまだチップがあるあいだ、右の端を地の色へ薄くぼかし、続きがあると分かるようにする（端まで送ったら消す）。
  // fade は列の後ろの地の色（白いカードの中なら colors.card）。HUD・クラシックは今までどおり
  const [more, setMore] = useState(false);
  const [, setBox] = useState({ w: 0, content: 0, x: 0 });
  const update = (next: Partial<{ w: number; content: number; x: number }>) => setBox((b) => {
    const n = { ...b, ...next };
    setMore(n.w > 0 && n.content - n.w - n.x > 4);
    return n;
  });
  if (!isStadium) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s, paddingRight: space.l }}>
        {children}
      </ScrollView>
    );
  }
  return (
    <View>
      <ScrollView
        horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s, paddingRight: space.l }} scrollEventThrottle={32}
        onLayout={(e) => update({ w: e.nativeEvent.layout.width })} onContentSizeChange={(w) => update({ content: w })}
        onScroll={(e) => update({ x: e.nativeEvent.contentOffset.x })}
      >
        {children}
      </ScrollView>
      {more && (
        <View pointerEvents="none" style={s.chipFade} testID="chip-row-fade" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Svg width={CHIP_FADE_W} height="100%">
            <Defs>
              <LinearGradient id="chipFade" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={fade} stopOpacity={0} />
                <Stop offset="1" stopColor={fade} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={CHIP_FADE_W} height="100%" fill="url(#chipFade)" />
          </Svg>
        </View>
      )}
    </View>
  );
}

/** チップの列の右の端のぼかしの幅（スタジアム） */
const CHIP_FADE_W = 56;

/**
 * 2〜5個の切り替え（M3 の segmented button）。見た目の高さ 40、押せる範囲 48。選んだものはチェックの印も出す。
 * 幅が足りず文字が切れるときは、check を false にして印を出さない（選んだものは塗りと太字で分かる）
 */
export function Segmented<K extends string>({ options, value, onChange, check = true }: {
  options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; check?: boolean;
}) {
  // 選んだ印は、選んだものへ横にすべる。大きさが分かるまでは、選んだものの背景に出す
  const [layouts, setLayouts] = useLayouts();
  const mark = layouts[value];
  return (
    <View style={s.segment}>
      <View pointerEvents="none" style={s.segmentFrame}>
        <SlidingMark layout={mark} style={[{ top: 0, bottom: 0, backgroundColor: SELECTED.bg }, isStadium && SEGMENT_MARK_STADIUM]} />
      </View>
      {options.map((o, i) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            aria-selected={active}
            onPress={() => onChange(o.key)}
            onLayout={(e) => setLayouts(o.key, e.nativeEvent.layout)}
            style={s.segmentItem}
          >
            <View style={[s.segmentFace, i > 0 && !isStadium && s.segmentDivider, active && !mark && { backgroundColor: SELECTED.bg }, isStadium && active && !mark && SEGMENT_MARK_STADIUM]}>
              {active && check && !isStadium && <Icon name="check" size={18} color={SELECTED.fg} />}
              <T variant="labelL" bold={active} color={active ? SELECTED.fg : colors.text} numberOfLines={1} style={{ flexShrink: 1 }}>{o.label}</T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * M3 の primary tabs（タブの画面の中の切り替え：「今日」と「履歴」など）。高さ 48、選んだものは緑の文字と下の線。
 * 下の線は選んだものへ横にすべる（250ms、行き帰り同じ）
 */
export function PrimaryTabs<K extends string>({ options, value, onChange }: { options: { key: K; label: string; icon?: IconName }[]; value: K; onChange: (k: K) => void }) {
  const [layouts, setLayouts] = useLayouts();
  const mark = layouts[value];
  if (isStadium) {
    // スタジアム（#324）：一段上の面の丸い溝に、選んだものを墨の丸い札で（ホームの「回復／部位の量」と同じ形）。押せる高さ 48
    return (
      <View accessibilityRole="tablist" style={s.stadiumTabs} testID="primary-tabs">
        <SlidingMark layout={mark} style={[s.stadiumTabMark, SEGMENT_MARK_STADIUM]} />
        {options.map((o) => {
          const active = o.key === value;
          return (
            <Pressable
              key={o.key} accessibilityRole="tab" aria-selected={active} onPress={() => onChange(o.key)}
              onLayout={(e) => setLayouts(o.key, e.nativeEvent.layout)} style={s.stadiumTabItem}
            >
              <View style={[s.stadiumTabFace, active && !mark && { backgroundColor: SELECTED.bg }, active && !mark && SEGMENT_MARK_STADIUM]}>
                <T variant="titleS" bold={active} color={active ? SELECTED.fg : colors.text}>{o.label}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View accessibilityRole="tablist" style={s.tabs} testID="primary-tabs">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            aria-selected={active}
            onPress={() => onChange(o.key)}
            onLayout={(e) => setLayouts(o.key, e.nativeEvent.layout)}
            style={s.tabItem}
          >
            {/* クラシックはアイコンを付けず、文字と墨の下線だけ */}
            {o.icon && isHud && <Icon name={o.icon} size={24} color={active ? TAB_ON : colors.sub} />}
            <T variant="titleS" color={active ? TAB_ON : colors.sub}>{o.label}</T>
            {active && !mark && <View style={[s.tabMark, { left: 16, right: 16 }]} />}
          </Pressable>
        );
      })}
      {/* 下の線は文字の幅（左右 16 を除く） */}
      <SlidingMark layout={mark && { x: mark.x + 16, width: mark.width - 32 }} style={s.tabMark} />
    </View>
  );
}

/** 選んだタブの文字と下の線（クラシックは墨） */
const TAB_ON = isHud ? colors.accent : colors.text;

/** 並んだものの位置と幅（key ごと）。選んだ印をすべらせるのに使う */
export function useLayouts(): [Record<string, ItemLayout | undefined>, (key: string, l: ItemLayout) => void] {
  const [layouts, set] = useState<Record<string, ItemLayout | undefined>>({});
  const update = (key: string, { x, width }: ItemLayout) =>
    set((cur) => (cur[key]?.x === x && cur[key]?.width === width ? cur : { ...cur, [key]: { x, width } }));
  return [layouts, update];
}

/** M3 の空の状態：アイコン（88 の丸）、題 22、説明 14、操作は 1 つまで */
/** compact は1行の見出しと1行の補足を、小さなアイコンの横に並べる（下にヒーローの図を続ける所。記録の画面の記録のない日） */
export function EmptyState({ icon = 'dumbbell', title, body, action, compact, testID }: {
  icon?: IconName; title: string; body?: string; action?: ReactNode; compact?: boolean; testID?: string;
}) {
  if (compact) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s }} testID={testID}>
        <View style={[s.emptyIcon, isHud && { width: 48, height: 48, borderRadius: 24 }]}>
          <Icon name={icon} color={colors.sub} size={24} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="titleM" accessibilityRole="header">{title}</T>
          {body && <T variant="bodyM" color={colors.sub}>{body}</T>}
        </View>
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.l, gap: space.s }}>
      <View style={s.emptyIcon}>
        <Icon name={icon} color={colors.sub} size={isHud ? 40 : 32} />
      </View>
      <T variant="titleL" align="center" style={{ marginTop: space.s }}>{title}</T>
      {body && <T variant="bodyM" color={colors.sub} align="center">{body}</T>}
      {action && <View style={{ marginTop: space.s, alignSelf: 'stretch' }}>{action}</View>}
    </View>
  );
}

/**
 * 確認のダイアログ（M3 の basic dialog）。題は短く1行（「種目を外しますか？」）、対象の名前は本文に、ボタンは動作の名前。
 * 後ろの画面は 60% の黒で暗くする
 */
export function ConfirmDialog({ visible, title, body, confirmLabel, cancelLabel = 'やめる', onConfirm, onCancel, danger = true, busy }: {
  visible: boolean; title: string; body?: string; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void; danger?: boolean;
  /** 確かめたあとの処理（消すなど）の途中。どちらのボタンも押せなくする */
  busy?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.backdrop}>
        <View style={s.dialog} accessibilityViewIsModal>
          <T variant="headlineS" accessibilityRole="header">{title}</T>
          {body && <T variant="bodyM" color={colors.sub}>{body}</T>}
          <View style={s.dialogActions}>
            <Button label={cancelLabel} variant="text" onPress={onCancel} disabled={busy} small style={s.dialogButton} />
            <Button label={confirmLabel} variant={danger ? 'danger' : 'text'} onPress={onConfirm} busy={busy} small style={s.dialogButton} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * シートの中の選択肢の並び（記録する・AI で記録・ケガを記録）。HUD は一段明るい面の角丸のまとまり。
 * クラシックは塗らず、上と下の罫で挟んだ帳の数行にする（中の行は ListRow の区切りの罫）
 */
export const LIST_GROUP: ViewStyle = isHud
  ? { backgroundColor: colors.input, borderRadius: radius.card, overflow: 'hidden' }
  // スタジアムは白い面の角丸のまとまり（中の行は ListRow の区切りの罫）
  : isStadium ? { backgroundColor: colors.card, borderRadius: stadiumRadius.block, overflow: 'hidden' }
  : { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line };

/**
 * 塗った入力欄（一段明るい面の角丸）を、クラシックでは帳の記入欄にする上書き：塗らず、枠を消し、下の罫だけ（components/Field と同じ）。
 * 画面の入力欄の style の後ろに重ねる。HUD は null（何も変えない）
 */
export const RULED: ViewStyle | null = isHud || isStadium
  ? null
  : { backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, borderBottomWidth: 1, borderBottomColor: colors.outline, paddingHorizontal: 0 };

/**
 * 「品目を追加」など、一覧の下に行を足す入口（HUD は点線の箱）。クラシックは箱にせず、帳の端にそろえた墨の文字の行（押せる高さ 48）。
 * style は画面の点線の箱の後ろに重ねる（HUD は null で何も変えない）。fg は文字とアイコンの色
 */
export const ADD_ROW: { style: ViewStyle | null; fg: string } = isHud || isStadium
  ? { style: null, fg: colors.accent }
  : { style: { borderWidth: 0, borderRadius: 0, justifyContent: 'flex-start', height: sz.touch }, fg: colors.text };

/** M3 の list item。1行は高さ 56、2行（subtitle あり）は 72。右に値や矢印。badge は題の横の印 */
export function ListRow({ title, subtitle, right, onPress, dim, first, chevron = true, icon, left, testID, label, badge }: {
  title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; dim?: boolean; first?: boolean; chevron?: boolean;
  /** 左のアイコン */ icon?: IconName; /** 左に置くもの（アイコンの代わりの写真など） */ left?: ReactNode;
  testID?: string; /** 読み上げの名前（ないときは中の文字） */ label?: string; badge?: ReactNode;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      testID={testID}
      scaleTo={0.98}
      style={[s.row, { minHeight: subtitle ? 72 : 56 }, !first && s.rowLine]}
    >
      {icon && <Icon name={icon} color={colors.sub} size={24} />}
      {left}
      <View style={{ flex: 1, opacity: dim ? DISABLED_OPACITY : 1 }}>
        {badge ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <T variant="titleM" style={{ flexShrink: 1 }}>{title}</T>
            {badge}
          </View>
        ) : (
          <T variant="titleM">{title}</T>
        )}
        {subtitle ? <T variant="bodyM" color={colors.sub}>{subtitle}</T> : null}
      </View>
      {right}
      {onPress && chevron && <Icon name="chevron" color={colors.sub} size={24} />}
    </PressableScale>
  );
}

/** 区分けの見出し（14、M3 の titleSmall）。どの画面でも緑 */
export function SectionTitle({ title, right }: { title: string; right?: string }) {
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.l, marginBottom: space.s }, SECTION_RULE]}>
      <T variant="titleS" color={isHud ? colors.accent : colors.text} accessibilityRole="header">{title}</T>
      {right && <T variant="bodyS" color={colors.sub}>{right}</T>}
    </View>
  );
}

/** クラシックの区分けの見出しは、上に墨の 1px の罫（「クラシックの決まり」の段の見出し） */
const SECTION_RULE: ViewStyle | null = isHud ? null : isStadium ? { paddingTop: space.m } : { borderTopWidth: 1, borderTopColor: colors.text, paddingTop: space.m };

type BadgeTone = 'primary' | 'neutral' | 'error' | 'star' | 'solid';
const BADGE: Record<BadgeTone, { bg: string; fg: string }> = {
  primary: { bg: colors.accentDark, fg: colors.onAccentDark },
  neutral: { bg: colors.input, fg: colors.sub },
  error: { bg: colors.dangerDark, fg: colors.onDangerDark },
  star: { bg: colors.input, fg: colors.star },
  solid: { bg: colors.accent, fg: colors.onAccent },
};

/**
 * クラシックの札：塗らず、罫の色の 1px の枠に、意味の色の文字（紙の上で 4.5:1 以上）。新着（solid）だけ墨の地に紙の文字。
 * 呼ぶ側が渡す地の色（bg）は使わない（帳の上に色の面を作らない）
 */
const CLASSIC_BADGE_FG: Record<BadgeTone, string> = { primary: colors.accent, neutral: colors.sub, error: colors.danger, star: colors.star, solid: colors.bg };

/**
 * 画面の中の小さな札（種目の管理の「表示中」、ケガの詳細の種目・場面など。押せない）。
 * HUD は呼ぶ側の形のまま（null）。クラシックは塗らず、罫の色の 1px の枠と小さな角（Badge と同じ形）
 */
export const TAG: ViewStyle | null = isHud
  ? null
  // スタジアムは丸い札（#324）
  : { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.outline, borderRadius: isStadium ? radius.full : radius.xs, ...(isStadium ? { paddingHorizontal: 10 } : null) };

/** 小さな札（角 8、文字 12）。icon を添えると色だけで伝えない。クラシックは枠だけの札（CLASSIC_BADGE_FG） */
export function Badge({ label, tone = 'primary', icon, color, bg }: { label: string; tone?: BadgeTone; icon?: IconName; color?: string; bg?: string }) {
  const fg = color ?? (isHud ? BADGE[tone] : { fg: CLASSIC_BADGE_FG[tone] }).fg;
  const face = isHud ? { backgroundColor: bg ?? BADGE[tone].bg } : tone === 'solid' && bg == null ? { backgroundColor: colors.text } : TAG;
  return (
    <View style={[s.badge, face]}>
      {icon && <Icon name={icon} size={14} color={fg} />}
      <T variant="labelM" color={fg}>{label}</T>
    </View>
  );
}

/** M3 の extended FAB（高さ 56、角 16）。画面の右下に置く（置き場所は呼ぶ側） */
export function Fab({ label, icon = 'plus', onPress, testID, style }: { label: string; icon?: IconName; onPress: () => void; testID?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} testID={testID} style={[s.fab, style]}>
      <Icon name={icon} size={24} color={BUTTON_FG.primary} />
      <T variant="titleM" color={BUTTON_FG.primary} numberOfLines={1}>{label}</T>
    </PressableScale>
  );
}

/** M3 の snackbar（明るい地の短い知らせ）。消すのは呼ぶ側（数秒で消す）。action は右に添える操作（「やり直す」など、緑の文字のボタン） */
export function Snackbar({ message, testID, action }: { message: string; testID?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={s.snackbar} accessibilityLiveRegion="polite" testID={testID}>
      <T variant="bodyM" color={colors.card} style={{ flexShrink: 1 }}>{message}</T>
      {action && (
        <PressableScale accessibilityRole="button" accessibilityLabel={`${message}。${action.label}`} onPress={action.onPress} style={s.snackbarAction}>
          <T variant="labelL" color={colors.inverseAccent}>{action.label}</T>
        </PressableScale>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  snackbar: { minHeight: sz.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s, backgroundColor: colors.text, borderRadius: radius.xs, paddingHorizontal: space.l, paddingVertical: space.s },
  // 押せる高さ 48。右の余白は snackbar の余白に重ねて、文字の端を M3 の位置（右から 8）に寄せる
  snackbarAction: { minHeight: sz.touch, justifyContent: 'center', paddingHorizontal: space.s, marginVertical: -space.s, marginRight: -space.s },
  // クラシックはカードの塗りを作らず、罫の枠で囲む
  // クラシックはカードを箱にせず、上の罫で区切る帳の段にする（左右の余白なし。中身は画面の余白にそろう）。
  // 呼ぶ側の padding: 0 などがそのまま効くよう、上下は padding の一括指定で取る（paddingVertical にすると padding より強くなる）
  // スタジアムは白い面の大きな角丸（#324 の案 A。罫は使わず、塗りの面で分ける）
  card: isHud ? { backgroundColor: colors.card, borderRadius: radius.card, padding: space.l }
    : isStadium ? { backgroundColor: colors.card, borderRadius: stadiumRadius.card, padding: space.l }
    : { borderTopWidth: 1, borderTopColor: colors.line, padding: space.l, paddingHorizontal: 0 },
  // クラシックのボタンは角 12（「クラシックの決まり」の下のボタン）
  button: { alignItems: 'center', justifyContent: 'center', borderRadius: isHud || isStadium ? radius.full : radius.m, paddingRight: 24 },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: sz.topBar, marginHorizontal: -12 },
  tabHeader: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: sz.topBar, marginRight: -12 },
  // クラシックは塗らず、左に 2px の罫
  dayNote: isHud
    ? { flexDirection: 'row', alignItems: 'center', gap: space.s, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: space.m, marginTop: space.xs }
    : { flexDirection: 'row', alignItems: 'center', gap: space.s, borderLeftWidth: 2, paddingHorizontal: space.m, paddingVertical: space.s, marginTop: space.s },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l, height: CHIP_HEIGHT, borderRadius: isStadium ? radius.full : radius.s, borderWidth: 1 },
  chipFade: { position: 'absolute', top: 0, bottom: 0, right: 0, width: CHIP_FADE_W },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.line, marginHorizontal: -space.screen },
  stadiumTabs: { flexDirection: 'row', height: sz.touch, borderRadius: radius.full, backgroundColor: colors.input, overflow: 'hidden', marginTop: space.xs },
  stadiumTabMark: { top: 0, bottom: 0, backgroundColor: SELECTED.bg },
  stadiumTabItem: { flex: 1, height: sz.touch, justifyContent: 'center' },
  stadiumTabFace: { height: sz.touch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  tabItem: { flex: 1, minHeight: sz.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, paddingHorizontal: space.l },
  tabMark: { position: 'absolute', bottom: 0, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: TAB_ON },
  segment: { flexDirection: 'row', height: sz.touch },
  segmentFrame: isStadium
    ? { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.full, backgroundColor: colors.input, overflow: 'hidden' }
    : { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, borderRadius: isHud ? radius.full : radius.s, borderWidth: 1, borderColor: colors.outline, overflow: 'hidden' },
  segmentItem: { flex: 1, height: sz.touch, justifyContent: 'center' },
  segmentFace: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, paddingHorizontal: space.m },
  segmentDivider: { borderLeftWidth: 1, borderLeftColor: colors.outline },
  // クラシックはアイコンを丸に載せない
  emptyIcon: isHud ? { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' } : { alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  // クラシックのダイアログは紙の地に罫の枠、角は小さく
  dialog: isHud
    ? { width: '100%', minWidth: 280, maxWidth: 560, backgroundColor: colors.input, borderRadius: radius.dialog, paddingTop: space.xl, paddingHorizontal: space.xl, paddingBottom: space.l, gap: space.l }
    : isStadium ? { width: '100%', minWidth: 280, maxWidth: 560, backgroundColor: colors.card, borderRadius: radius.dialog, paddingTop: space.xl, paddingHorizontal: space.xl, paddingBottom: space.l, gap: space.l }
    : { width: '100%', minWidth: 280, maxWidth: 560, backgroundColor: colors.bg, borderRadius: radius.s, borderWidth: 1, borderColor: colors.outline, paddingTop: space.xl, paddingHorizontal: space.xl, paddingBottom: space.l, gap: space.l },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s, paddingTop: space.s },
  dialogButton: { paddingLeft: 12, paddingRight: 12 },
  // クラシックの行は、画面の余白（帳の左右の端）にそろえる
  // スタジアムは行を白い面の中に置くので、HUD と同じく左右に余白をとる
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l, paddingHorizontal: isHud || isStadium ? space.l : 0, paddingVertical: space.s },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  badge: { flexDirection: 'row', alignItems: 'center', gap: space.xs, borderRadius: radius.s, paddingHorizontal: space.s, paddingVertical: space.xs, alignSelf: 'flex-start' },
  // クラシックの FAB は紙の上の墨の札：角はボタンと同じ 12、影は付けない（紙に浮かせない）
  // スタジアムの FAB は紫の丸い札に、紫の淡い影（#324 の案 A。影は FAB だけ）
  fab: isStadium
    ? {
      flexDirection: 'row', alignItems: 'center', gap: space.s, height: sz.fab, borderRadius: radius.full, paddingLeft: 20, paddingRight: 24, backgroundColor: BUTTON_BG.primary,
      elevation: 6, shadowColor: colors.accent, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
    }
    : { flexDirection: 'row', alignItems: 'center', gap: space.m, height: sz.fab, borderRadius: isHud ? radius.l : radius.m, paddingLeft: space.l, paddingRight: 20, backgroundColor: BUTTON_BG.primary, elevation: isHud ? 3 : 0 },
});

/** セットの番号の丸（24） */
export function SetNo({ n, active }: { n: number; active?: boolean }) {
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: isHud ? (active ? colors.accentDark : colors.input) : undefined, alignItems: 'center', justifyContent: 'center' }}>
      <T variant="labelM" color={isHud ? (active ? colors.onAccentDark : colors.sub) : active ? colors.text : colors.sub}>{n}</T>
    </View>
  );
}
