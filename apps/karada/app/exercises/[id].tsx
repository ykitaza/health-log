import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BodyweightRatioField } from '@/components/BodyweightRatio';
import { Big3Field, FormVideoUrlField, SecondaryPartsField } from '@/components/ExerciseFields';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { ErrorText, T } from '@/components/Text';
import { Button, Card, Chip, Header, RULED } from '@/components/ui';
import { BodyPart, Exercise } from '@/db/repositories/catalog';
import { useBusy } from '@/hooks/busy';
import { useConfirmDiscard } from '@/hooks/confirmDiscard';
import { useRepos } from '@/hooks/data';
import { parseRatioPct, ratioOf, ratioToPct } from '@/lib/bodyweight';
import { big3Assignments, Big3Role } from '@/lib/exercises';
import { parseFormVideoUrl } from '@/lib/limits';
import { colors, fonts } from '@/theme';

const TYPE_LABEL = { weight_reps: '重量 × 回数', reps_only: '回数だけ' } as const;

/** 部位の ID の組が同じか（並びは見ない） */
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * 種目の編集（名前、部位、補助で効く部位、BIG3 の役、フォームの動画のリンク、回数だけの種目は体重に対する割合、選択に表示するか）。
 * 記録は種目の ID でつながるので、過去の記録も新しい名前で出る（割合を変えると、過去の負荷量も新しい割合で出る）
 */
export default function EditExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const repos = useRepos();
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [parts, setParts] = useState<BodyPart[]>([]);
  const [name, setName] = useState('');
  const [partId, setPartId] = useState('');
  const [hidden, setHidden] = useState(false);
  // 回数だけの種目の、体重に対する割合（%）。持っていなければ名前から決めた値を出す
  const [ratio, setRatio] = useState('');
  const [ratioInvalid, setRatioInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // BIG3 の役（今の役。名前で決めた役も含む）と、ほかの種目が持っている役（付け替えるときに、外す種目を伝える）
  const [savedBig3, setSavedBig3] = useState<Big3Role | null>(null);
  const [big3, setBig3] = useState<Big3Role | null>(null);
  const [holders, setHolders] = useState<Partial<Record<Big3Role, string>>>({});
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  // 補助で効く部位（既定も選んだ形で出す。変えたときだけ保存する）
  const [secondary, setSecondary] = useState<string[]>([]);
  const secondaryChanged = exercise != null && !sameIds(secondary, exercise.secondaryPartIds.filter((x) => x !== partId));
  const savedRatio = exercise ? ratioOf(exercise) : null;
  const dirty = exercise != null && (name.trim() !== exercise.name || partId !== exercise.bodyPartId || hidden !== exercise.hidden
    || (savedRatio != null && ratio !== ratioToPct(savedRatio)) || big3 !== savedBig3 || url.trim() !== (exercise.formVideoUrl ?? '') || secondaryChanged);
  const { dialog, allowLeave } = useConfirmDiscard(dirty, '変更は保存されません。');

  useEffect(() => {
    Promise.all([
      repos.catalog.getExercise(id), repos.catalog.listBodyParts({ includeHidden: true }), repos.catalog.listExercises({ includeHidden: true }),
    ]).then(([ex, ps, all]) => {
      if (!ex) return;
      setExercise(ex);
      const roles = big3Assignments(all);
      const mine = (Object.keys(roles) as Big3Role[]).find((r) => roles[r] === ex.id) ?? null;
      setSavedBig3(mine);
      setBig3(mine);
      setHolders(Object.fromEntries(Object.entries(roles).filter(([, eid]) => eid !== ex.id).map(([r, eid]) => [r, all.find((e) => e.id === eid)?.name ?? ''])));
      setUrl(ex.formVideoUrl ?? '');
      setName(ex.name);
      setPartId(ex.bodyPartId);
      setHidden(ex.hidden);
      setSecondary(ex.secondaryPartIds.filter((x) => x !== ex.bodyPartId));
      const r = ratioOf(ex);
      if (r != null) setRatio(ratioToPct(r));
      // 非表示の部位は選べない（今の部位だけは出す）
      setParts(ps.filter((p) => !p.hidden || p.id === ex.bodyPartId));
    });
  }, [repos, id]);

  const { busy, run } = useBusy();
  const submit = () => run(async (stayBusy) => {
    if (!exercise) return;
    const pct = parseRatioPct(ratio);
    const reps = exercise.recordType === 'reps_only';
    if (reps && pct == null) { setRatioInvalid(true); setError('体重に対する割合を 0〜100 で入れてください'); return; }
    const link = parseFormVideoUrl(url);
    if ('error' in link) { setUrlError(link.error); setError(link.error); return; }
    try {
      // 回数だけの種目は、出している割合をそのまま残す（名前を変えても、割合が名前から決め直されないように）
      await repos.catalog.updateExercise(exercise.id, {
        name, bodyPartId: partId, big3, formVideoUrl: link.value, ...(reps ? { bodyweightRatio: pct! / 100 } : {}),
        ...(secondaryChanged ? { secondaryPartIds: secondary } : {}),
      });
      if (hidden !== exercise.hidden) await repos.catalog.setExerciseHidden(exercise.id, hidden);
      stayBusy();
      allowLeave();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  });

  return (
    <Screen footer={<>{error && <ErrorText size={13} align="center">{error}</ErrorText>}<Button label={busy ? '保存しています…' : '変更を保存'} onPress={submit} disabled={!exercise} busy={busy} /></>}>
      {dialog}
      <Header title="種目を編集" onBack={() => router.back()} />
      {exercise && (
        <>
          <T size={13} color={colors.sub} style={{ marginTop: 12, marginBottom: 6 }}>種目の名前</T>
          <Input
            value={name}
            onChangeText={(t) => { setName(t); setError(null); }}
            placeholder="種目の名前"
            placeholderTextColor={colors.sub}
            accessibilityLabel="種目の名前"
            style={[{ height: 52, borderRadius: 12, backgroundColor: colors.input, borderWidth: 1.5, borderColor: colors.accent, color: colors.text, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 14 }, RULED]}
          />
          <T size={12} color={colors.sub} style={{ marginTop: 6 }}>名前を変えても、これまでの記録は新しい名前で残ります。</T>
          <T size={13} color={colors.sub} style={{ marginTop: 18, marginBottom: 6 }}>部位</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {parts.map((p) => <Chip key={p.id} label={p.name} active={partId === p.id} onPress={() => { setPartId(p.id); setSecondary((s) => s.filter((x) => x !== p.id)); setError(null); }} />)}
          </View>
          <SecondaryPartsField parts={parts.filter((p) => p.id !== partId)} value={secondary} onChange={(ids) => { setSecondary(ids); setError(null); }} />
          <Big3Field value={big3} onChange={(v) => { setBig3(v); setError(null); }} holders={holders} />
          <FormVideoUrlField value={url} error={urlError} onChange={(t) => { setUrl(t); setUrlError(null); setError(null); }} />
          <T size={13} color={colors.sub} style={{ marginTop: 18, marginBottom: 6 }}>記録のしかた</T>
          <Card>
            <T bold size={16}>{TYPE_LABEL[exercise.recordType]}</T>
            <T size={12} color={colors.sub}>これまでの記録と合わなくなるため、変えられません。</T>
          </Card>
          {exercise.recordType === 'reps_only' && (
            <BodyweightRatioField value={ratio} invalid={ratioInvalid} onChange={(t) => { setRatio(t); setRatioInvalid(false); setError(null); }} />
          )}
          <Card style={{ marginTop: 18, padding: 0 }}>
            <Pressable
              accessibilityRole="switch"
              aria-checked={!hidden}
              accessibilityLabel="種目の選択に表示する"
              onPress={() => setHidden((h) => !h)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}
            >
              <View style={{ flex: 1 }}>
                <T bold size={16}>種目の選択に表示する</T>
                <T size={12} color={colors.sub}>使わなくなった種目は、消さずに非表示にできます。これまでの記録は残ります。</T>
              </View>
              <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: hidden ? colors.input : colors.accent, alignItems: hidden ? 'flex-start' : 'flex-end' }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: hidden ? colors.sub : colors.onAccent }} />
              </View>
            </Pressable>
          </Card>
        </>
      )}
    </Screen>
  );
}
