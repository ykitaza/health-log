import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Seal } from '@/components/Seal';
import { SectionTitle, T } from '@/components/Text';
import { useData, useRepos } from '@/hooks/data';
import type { RealizedMoment } from '@/db/repositories/realized';
import { monthDay } from '@/lib/date';
import { deletePhotoFile } from '@/lib/photo';
import { ADD_SLOP, cleanNote, MOMENTS_MAX } from '@/lib/realized';
import { colors, radius, space } from '@/theme';
import { MomentSheet } from './MomentSheet';
import { RealizeInput, RealizeModal, RealizePhase } from './RealizeModal';

/**
 * 場面の詳細（D1・D1z・D1r）の「叶った瞬間」のセクション。D1 からは <RealizedSection aspirationId={id} /> の1行で呼ぶ。
 * 見出しの右に「＋ 残す」→ シート（D3）→ 押した瞬間（D3b、1.5秒）→ 先頭に今日の行がある詳細（D1r）。
 * Claude が MCP の add_realized_moment で足した分も、同期で届けばここに並ぶ（読み直しは useData が同期のたびに行う）。
 * 叶った瞬間の行を押すと、直す（日付・一言・写真）・消す のシート（MomentSheet）
 */
export function RealizedSection({ aspirationId }: { aspirationId: string }) {
  const repos = useRepos();
  const { data } = useData(async (r) => {
    const [moments, target] = await Promise.all([r.realized.list(aspirationId), r.realized.target(aspirationId)]);
    return { moments, target };
  }, [aspirationId]);
  const [phase, setPhase] = useState<RealizePhase>(null);
  const [pressedDay, setPressedDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<RealizedMoment | null>(null);

  const open = () => {
    setNotice(null);
    setNow(new Date());
    setPhase('sheet');
  };
  const close = useCallback(() => setPhase(null), []);
  const save = async ({ day, note, photo }: RealizeInput) => {
    if ((data?.moments.length ?? 0) >= MOMENTS_MAX) {
      setNotice(`1つの場面に残せるのは ${MOMENTS_MAX} 件までです`);
      return;
    }
    setBusy(true);
    try {
      await repos.realized.add({ aspirationId, happenedOn: day, note: cleanNote(note), photo });
      setPressedDay(day);
      setPhase('pressed');
    } catch {
      setNotice('残せませんでした。もう一度押してください');
    } finally {
      setBusy(false);
    }
  };

  const closeMoment = useCallback(() => { setSelected(null); setNotice(null); }, []);
  const editMoment = async ({ day, note, photo, photoChanged }: RealizeInput) => {
    if (!selected) return;
    setBusy(true);
    try {
      const removed = await repos.realized.update(selected.id, { happenedOn: day, note: cleanNote(note), photo: photoChanged ? photo : undefined });
      removed.forEach(deletePhotoFile);
      setSelected(null);
    } catch {
      setNotice('直せませんでした。もう一度押してください');
    } finally {
      setBusy(false);
    }
  };
  const deleteMoment = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      (await repos.realized.remove(selected.id)).forEach(deletePhotoFile);
      setSelected(null);
    } catch {
      setNotice('消せませんでした。もう一度押してください');
    } finally {
      setBusy(false);
    }
  };

  const moments = data?.moments ?? [];
  return (
    <View testID="realized-section">
      <SectionTitle
        title="叶った瞬間"
        right={(
          <Pressable accessibilityRole="button" accessibilityLabel="叶った瞬間を残す" onPress={open} hitSlop={ADD_SLOP} testID="realize-open"
            style={({ pressed }) => [s.add, pressed && { opacity: 0.6 }]}>
            <T variant="bodyM" color={colors.sub}>＋ 残す</T>
          </Pressable>
        )}
      />
      {data && moments.length === 0 ? (
        <T variant="body" color={colors.sub} testID="moments-empty">叶ったら、日付と一言をここに残せます</T>
      ) : (
        <View style={{ gap: space.l }} testID="moments">
          {moments.map((m) => (
            <Pressable key={m.id} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]} testID="realized-moment" accessibilityRole="button"
              accessibilityLabel={`${monthDay(m.happenedOn)} 叶った。${m.note}（直す・消す）`}
              onPress={() => { setNotice(null); setNow(new Date()); setSelected(m); }}>
              <View style={{ paddingTop: 4 }}><Seal size={18} /></View>
              <T variant="body" color={colors.sub} style={s.date}>{monthDay(m.happenedOn)}</T>
              <View style={{ flex: 1, gap: space.s }}>
                {m.note ? <T variant="hand" style={{ letterSpacing: 0 }}>{m.note}</T> : null}
                {m.photoUri ? <Image source={{ uri: m.photoUri }} style={s.thumb} accessibilityIgnoresInvertColors testID="realized-photo" /> : null}
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <RealizeModal phase={phase} target={data?.target ?? null} pressedDay={pressedDay} now={now} busy={busy} notice={notice} onSave={save} onClose={close} />
      <MomentSheet key={selected?.id ?? 'none'} moment={selected} target={data?.target ?? null} now={now} busy={busy} notice={notice}
        onClose={closeMoment} onSave={editMoment} onDelete={deleteMoment} />
    </View>
  );
}

const s = StyleSheet.create({
  add: { minHeight: 24, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  thumb: { width: 96, height: 72, borderRadius: radius.print, backgroundColor: colors.line },
  date: { minWidth: 44, fontVariant: ['tabular-nums'] },
});
