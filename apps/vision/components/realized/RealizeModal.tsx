import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Chip } from '@/components/Chip';
import { Print } from '@/components/Print';
import { Seal } from '@/components/Seal';
import { T } from '@/components/Text';
import type { RealizedTarget } from '@/db/repositories/realized';
import type { PhotoInput } from '@/lib/draft';
import { pickPhoto } from '@/lib/photo';
import { monthDay } from '@/lib/date';
import { dayChoices, NOTE_MAX, otherDayChoices, PRESSED_MS, pressedCaption } from '@/lib/realized';
import { colors, GUTTER, motion, radius, space, type } from '@/theme';

/** 押す動きの曲線と長さ（ことばの「使えた」の落款と同じ：大きさ 1.25 → 1.0、不透明度 0 → 1） */
const EASE = Easing.bezier(0.2, 0, 0, 1);
const PRESS_MS = 240;

export type RealizePhase = 'sheet' | 'pressed' | null;
/** photoChanged は直すときだけ使う（false なら写真は変えない） */
export type RealizeInput = { day: string; note: string; photo: PhotoInput | null; photoChanged?: boolean };
/** 直すときの今の値 */
export type RealizeInitial = { day: string; note: string; photoUri: string | null };

/**
 * 叶った瞬間を残すシート（Figma v5 の D3。土台の BottomSheet）と、押した瞬間（D3b）。
 * シートは下から（動きを減らす設定ではフェード）。押した瞬間は、場面の写真に大きな落款 72 が押され、1.5秒（か、押すと）で閉じて詳細（D1r）に戻る
 */
export function RealizeModal({ phase, target, pressedDay, now, busy, notice, onSave, onClose }: {
  phase: RealizePhase; target: RealizedTarget | null; pressedDay: string | null; now: Date; busy: boolean; notice: string | null;
  onSave: (input: RealizeInput) => void; onClose: () => void;
}) {
  return (
    <>
      <BottomSheet visible={phase === 'sheet'} title="叶った瞬間を残す" onClose={onClose} testID="realize-sheet">
        <RealizeForm target={target} now={now} busy={busy} notice={notice} onSave={onSave} />
      </BottomSheet>
      <Modal visible={phase === 'pressed' && !!pressedDay} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
        {phase === 'pressed' && pressedDay && <SealPressed target={target} day={pressedDay} onDone={onClose} />}
      </Modal>
    </>
  );
}

/**
 * 叶った瞬間の日付・一言・写真の欄（残す D3 と、直す）。initial があれば直す（今の値を入れる。今日より先の日は選べない）
 */
export function RealizeForm({ target, now, busy, notice, onSave, initial, saveLabel = '残す', footer }: {
  target: RealizedTarget | null; now: Date; busy: boolean; notice: string | null; onSave: (input: RealizeInput) => void;
  initial?: RealizeInitial; saveLabel?: string; footer?: ReactNode;
}) {
  const choices = useMemo(() => dayChoices(now), [now]);
  const others = useMemo(() => {
    const list = otherDayChoices(now);
    // 直すとき、今の日付がチップにない古い日なら、ほかの日の先頭に足す
    const d = initial?.day;
    return d && ![...choices, ...list].some((c) => c.day === d) ? [{ day: d, label: monthDay(d) }, ...list] : list;
  }, [now, choices, initial?.day]);
  const [day, setDay] = useState(initial?.day ?? choices[0].day);
  const [showOthers, setShowOthers] = useState(false);
  const [note, setNote] = useState(initial?.note ?? '');
  const [photo, setPhoto] = useState<PhotoInput | null>(null);
  const [keptUri, setKeptUri] = useState<string | null>(initial?.photoUri ?? null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const choosePhoto = async () => {
    setPhotoError(null);
    try {
      const p = await pickPhoto();
      if (p) { setPhoto(p); setPhotoChanged(true); }
    } catch {
      setPhotoError('写真を読み込めませんでした。別の写真を選んでください。');
    }
  };
  const shownUri = photo?.uri ?? keptUri;
  const other = others.find((o) => o.day === day);

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.l, paddingBottom: space.s }}>
        {target ? <T variant="note" color={colors.sub} numberOfLines={2} testID="realize-target">{target.name}</T> : null}
        <View style={{ gap: space.s }}>
          <T variant="note" color={colors.sub}>日付</T>
          <View style={s.chips}>
            {choices.map((c) => (
              <Chip key={c.day} label={c.label} selected={day === c.day} onPress={() => { setDay(c.day); setShowOthers(false); }} testID={`realize-day-${c.day}`} />
            ))}
            <Chip label={other ? other.label : 'ほかの日'} selected={!!other} accessibilityLabel={other ? `ほかの日（${other.label}）` : 'ほかの日'}
              onPress={() => setShowOthers((v) => !v)} testID="realize-day-other" />
          </View>
          {showOthers && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={[s.chips, { flexWrap: 'nowrap', paddingVertical: space.xs }]} testID="realize-other-days">
              {others.map((c) => (
                <Chip key={c.day} label={c.label} selected={day === c.day} onPress={() => { setDay(c.day); setShowOthers(false); }} testID={`realize-day-${c.day}`} />
              ))}
            </ScrollView>
          )}
        </View>
        <View style={{ gap: space.s }}>
          <T variant="note" color={colors.sub}>一言</T>
          <TextInput
            accessibilityLabel="一言" value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline
            placeholder="どんな瞬間だったか、ひとこと" placeholderTextColor={colors.sub}
            style={[type.hand, s.input]} testID="realize-note"
          />
        </View>
        {shownUri ? (
          <View style={s.photoRow}>
            <Image source={{ uri: shownUri }} style={s.thumb} accessibilityLabel="足した写真" testID="realize-photo" />
            <Button label="写真を外す" variant="text" onPress={() => { setPhoto(null); setKeptUri(null); setPhotoChanged(true); }} testID="realize-photo-remove" />
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="写真を足す（任意）" onPress={choosePhoto} testID="realize-photo-add"
            style={({ pressed }) => [s.addPhoto, pressed && { opacity: 0.6 }]}>
            <Icon name="plus" size={20} color={colors.sub} />
            <T variant="body" color={colors.sub}>写真を足す</T>
          </Pressable>
        )}
        {photoError || notice ? <T variant="note" color={colors.sub} accessibilityRole="alert" testID="realize-notice">{photoError ?? notice}</T> : null}
      </ScrollView>
      <Button label={saveLabel} onPress={() => onSave({ day, note, photo, photoChanged })} busy={busy} testID="realize-save" style={{ marginTop: space.m }} />
      {footer}
    </>
  );
}

/** 押した瞬間（D3b）。写真の中央やや右下に落款 72 を -6° で押す。動きを減らす設定ではフェードだけ */
function SealPressed({ target, day, onDone }: { target: RealizedTarget | null; day: string; onDone: () => void }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: reduced ? motion.reducedFade : PRESS_MS, easing: EASE });
  }, [p, reduced]);
  useEffect(() => {
    const t = setTimeout(onDone, PRESSED_MS);
    return () => clearTimeout(t);
  }, [onDone]);
  const anim = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ scale: reduced ? 1 : motion.sealScaleFrom - (motion.sealScaleFrom - 1) * p.value }],
  }));
  const caption = pressedCaption(day);

  return (
    <Animated.View entering={FadeIn.duration(motion.reducedFade)} exiting={FadeOut.duration(motion.reducedFade)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.paper }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${caption}。閉じる`} onPress={onDone} testID="seal-pressed"
        style={{ flex: 1, paddingTop: insets.top + 56, paddingHorizontal: GUTTER }}>
        <View>
          <Print size="L" photo={target?.photoUri ? { uri: target.photoUri } : null} name={target?.name ?? ''} category={target?.category ?? null} />
          <Animated.View pointerEvents="none" style={[s.bigSeal, anim]} testID="seal-big">
            <Seal size={72} tilted />
          </Animated.View>
        </View>
        <T variant="note" color={colors.sub} accessibilityLiveRegion="polite" style={{ marginTop: space.m }} testID="seal-caption">{caption}</T>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  addPhoto: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 48, alignSelf: 'flex-start' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  thumb: { width: 96, height: 72, borderRadius: radius.print, backgroundColor: colors.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  input: {
    color: colors.ink, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button,
    minHeight: 96, paddingHorizontal: space.m, paddingVertical: space.s, textAlignVertical: 'top', letterSpacing: 0,
  },
  // 写真の中央やや右下（Figma の D3b：横 75%・縦 67% のあたりに中心）
  bigSeal: { position: 'absolute', left: '75%', top: '67%', marginLeft: -36, marginTop: -36 },
});
