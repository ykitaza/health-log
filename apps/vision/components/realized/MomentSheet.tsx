import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { T } from '@/components/Text';
import type { RealizedMoment, RealizedTarget } from '@/db/repositories/realized';
import { monthDay } from '@/lib/date';
import { colors, radius, space } from '@/theme';
import { RealizeForm, RealizeInput } from './RealizeModal';

type Mode = 'view' | 'edit' | 'confirm';

/**
 * 叶った瞬間を押したときのシート。中身（日付・一言・写真）と「直す」「消す」。
 * 直すは残すときと同じ欄（日付・一言・写真）。消すは1回だけ確かめる（写真もこの端末から消える）
 */
export function MomentSheet({ moment, target, now, busy, notice, onClose, onSave, onDelete }: {
  moment: RealizedMoment | null; target: RealizedTarget | null; now: Date; busy: boolean; notice: string | null;
  onClose: () => void; onSave: (input: RealizeInput) => void; onDelete: () => void;
}) {
  const [mode, setMode] = useState<Mode>('view');
  const close = () => { setMode('view'); onClose(); };
  const title = mode === 'edit' ? '叶った瞬間を直す' : mode === 'confirm' ? 'この叶った瞬間を消しますか' : '叶った瞬間';
  return (
    <BottomSheet visible={!!moment} title={title} onClose={close} testID="moment-sheet">
      {moment && mode === 'view' && (
        <View style={{ gap: space.l }}>
          <View style={{ gap: space.s }}>
            <T variant="note" color={colors.sub} testID="moment-date">{monthDay(moment.happenedOn)}</T>
            {moment.note ? <T variant="hand" style={{ letterSpacing: 0 }} testID="moment-note">{moment.note}</T> : null}
            {moment.photoUri ? <Image source={{ uri: moment.photoUri }} style={s.photo} accessibilityIgnoresInvertColors /> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <Button label="直す" variant="secondary" onPress={() => setMode('edit')} style={{ flex: 1 }} testID="moment-edit" />
            <Button label="消す" variant="text" onPress={() => setMode('confirm')} style={{ flex: 1 }} testID="moment-delete" />
          </View>
        </View>
      )}
      {moment && mode === 'edit' && (
        <RealizeForm key={moment.id} target={target} now={now} busy={busy} notice={notice} saveLabel="直す"
          initial={{ day: moment.happenedOn, note: moment.note, photoUri: moment.photoUri }}
          onSave={onSave} />
      )}
      {moment && mode === 'confirm' && (
        <View style={{ gap: space.l }} testID="moment-confirm">
          <T variant="body">
            {monthDay(moment.happenedOn)} の叶った瞬間を消します。{moment.photoUri ? '付けた写真も、この端末から消えます。' : ''}元には戻せません。
          </T>
          {notice ? <T variant="note" color={colors.sub} accessibilityRole="alert">{notice}</T> : null}
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <Button label="消す" variant="secondary" onPress={onDelete} busy={busy} style={{ flex: 1 }} testID="moment-delete-ok" />
            <Button label="やめる" variant="text" onPress={() => setMode('view')} style={{ flex: 1 }} testID="moment-delete-cancel" />
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.print, backgroundColor: colors.line },
});
