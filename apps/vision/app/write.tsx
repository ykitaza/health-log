import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ImageSourcePropType, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Field } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Screen, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import { CATEGORIES, Category } from '@/db/syncSpec';
import { LimitError } from '@/db/repositories/aspirations';
import { PhotoField } from '@/features/write/PhotoField';
import { PracticeEditor } from '@/features/write/PracticeEditor';
import { StepEditor } from '@/features/write/StepEditor';
import { useData, useRepos } from '@/hooks/data';
import { CATEGORY_LABEL, EXAMPLES, Example, SCENE_NOTE, scenePlaceholder } from '@/lib/aspirations';
import { AspirationInput, draftError, emptyPractice, normalizeDraft, PhotoInput, PracticeInput, StepInput } from '@/lib/draft';
import { EXAMPLE_PHOTOS } from '@/lib/examplePhotos';
import { EXAMPLE_PRACTICES } from '@/lib/exampleDrafts';
import { photoFromAsset, pickPhoto } from '@/lib/photo';
import { clearHandedOverPhoto, peekHandedOverPhoto } from '@/lib/share';
import { LIMITS } from '@/lib/steps';
import { colors, space } from '@/theme';

/** 写真：アプリに入れた例の写真・選んで縮めた写真・書き直す前からある写真 */
type PhotoState = { kind: 'asset'; key: Example['key'] } | { kind: 'picked'; input: PhotoInput } | { kind: 'kept'; uri: string } | null;

/**
 * 自分で書く（Figma v6 の D2・はじめての D2f・例からの D2ex）と、書き直す（D2b。params.id）。
 * 場面の欄が先（ラベルは問い、プレースホルダーは日替わりの具体例、欄の下に消えない1行）。写真は任意なので下に小さく。
 * その下に、そのときの自分（その場面でできること）と、そのためにすること（5つまで。それぞれに最初の一歩）。
 * 前からある一歩（することに付けない一歩）は、書き直すときだけ「すぐできる一歩」として出す（消さない）。
 * 必須は場面の文だけ。なぜ・分野・短い名前は「もっと書く」の中（書き直すでは開いた状態）。消すのは詳細（D1）の最後の行だけ。
 * はじめて（場面が0件）で残したら、一覧に戻って「出すアプリを選ぶ」（O1）を出す
 */
export default function WriteScreen() {
  const params = useLocalSearchParams<{ id?: string; example?: string; shared?: string }>();
  const editId = typeof params.id === 'string' && params.id ? params.id : null;
  const example = EXAMPLES.find((e) => e.key === params.example) ?? null;
  const repos = useRepos();
  const { data: existing } = useData((r) => (editId ? r.aspirations.get(editId) : Promise.resolve(null)), [editId]);
  const { data: all } = useData((r) => r.aspirations.list());

  const [text, setText] = useState(example?.text ?? '');
  const [reaction, setReaction] = useState('');
  const [why, setWhy] = useState('');
  const [category, setCategory] = useState<Category | null>(example?.category ?? null);
  const [shortName, setShortName] = useState('');
  const [selfImage, setSelfImage] = useState('');
  const [practices, setPractices] = useState<PracticeInput[]>([example ? { ...EXAMPLE_PRACTICES[example.key] } : emptyPractice()]);
  // すぐできる一歩（前からある、することに付けない一歩）。書き直すときに今あるものだけ
  const [steps, setSteps] = useState<StepInput[]>([]);
  // 共有で受け取った画像（「新しい場面として書く」）。道の引数ではなく lib/share.ts から受け取る
  const [photo, setPhoto] = useState<PhotoState>(() => {
    const shared = params.shared === '1' && !params.id ? peekHandedOverPhoto() : null;
    if (shared) return { kind: 'picked', input: shared };
    return example ? { kind: 'asset', key: example.key } : null;
  });
  const [photoChanged, setPhotoChanged] = useState(false);
  const [more, setMore] = useState(!!editId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [placeholder] = useState(() => scenePlaceholder(new Date()));
  const [picking, setPicking] = useState(false);
  const loaded = useRef(false);
  useEffect(() => clearHandedOverPhoto, []);

  // 書き直す：今の内容を一度だけ入れる
  useEffect(() => {
    if (!existing || loaded.current) return;
    loaded.current = true;
    setText(existing.text);
    setReaction(existing.reaction);
    setWhy(existing.why);
    setCategory(existing.category);
    setShortName(existing.shortName);
    setSelfImage(existing.selfImage);
    setPractices(existing.practices.length
      ? existing.practices.map((p) => ({ id: p.id, text: p.text, step: p.step ? { ...p.step } : null }))
      : [emptyPractice()]);
    setSteps(existing.steps.map((s) => ({ ...s })));
    setPhoto(existing.photoUri ? { kind: 'kept', uri: existing.photoUri } : null);
  }, [existing]);

  const photoSource: ImageSourcePropType | null = !photo ? null
    : photo.kind === 'asset' ? EXAMPLE_PHOTOS[photo.key]
      : photo.kind === 'picked' ? { uri: photo.input.uri } : { uri: photo.uri };

  const choosePhoto = async () => {
    setPicking(true);
    try {
      const p = await pickPhoto();
      if (p) { setPhoto({ kind: 'picked', input: p }); setPhotoChanged(true); }
    } catch {
      setError('写真を読み込めませんでした。別の写真を選んでください。');
    } finally {
      setPicking(false);
    }
  };

  const save = async () => {
    const draft = normalizeDraft({ text, reaction, why, category, shortName, selfImage, practices, steps });
    const err = draftError(draft);
    if (err) { setError(err); return; }
    setError(null);
    setBusy(true);
    try {
      let photoInput: PhotoInput | null | undefined;
      if (!photo) photoInput = editId && !photoChanged ? undefined : null;
      else if (photo.kind === 'asset') photoInput = await photoFromAsset(EXAMPLE_PHOTOS[photo.key]);
      else if (photo.kind === 'picked') photoInput = photo.input;
      else photoInput = undefined;
      if (editId && !photoChanged) photoInput = undefined;
      const input: AspirationInput = { ...draft, photo: photoInput };
      if (editId) {
        await repos.aspirations.update(editId, input);
        router.back();
        return;
      }
      const first = (all?.length ?? 0) === 0;
      await repos.aspirations.create(input);
      if (first) router.dismissTo({ pathname: '/', params: { welcome: '1' } });
      else router.back();
    } catch (e) {
      setError(e instanceof LimitError ? e.message : '残せませんでした。もう一度押してください。');
    } finally {
      setBusy(false);
    }
  };

  const updateStep = (i: number, s: StepInput) => setSteps((prev) => prev.map((x, j) => (j === i ? s : x)));
  const removeStep = (i: number) => setSteps((prev) => prev.filter((_, j) => j !== i));
  const updatePractice = (i: number, p: PracticeInput) => setPractices((prev) => prev.map((x, j) => (j === i ? p : x)));
  const removePractice = (i: number) => setPractices((prev) => (prev.length === 1 ? [emptyPractice()] : prev.filter((_, j) => j !== i)));

  if (editId && !existing) return <Screen testID="write-loading">{null}</Screen>;

  return (
    <Screen
      testID="write-screen"
      footer={(
        <View style={{ gap: space.s }}>
          {error && <T variant="note" accessibilityRole="alert" testID="write-error">{error}</T>}
          <Button label={editId ? '保存' : '残す'} onPress={save} busy={busy} testID="save" />
        </View>
      )}
    >
      <TopBar title={editId ? '書き直す' : 'なりたい自分を書く'} onClose={() => router.back()} />
      {/* 必須の場面の欄を先に。写真は任意なので、その下に小さく（Figma v6 の D2） */}
      <Field label="どんな場面？" hand multiline value={text} onChangeText={setText} maxLength={LIMITS.text}
        placeholder={placeholder} hint={SCENE_NOTE} style={{ marginTop: space.m }} testID="field-text" />

      <View style={{ marginTop: space.xl }}>
        <PhotoField source={photoSource} onPick={choosePhoto} busy={picking}
          onRemove={() => { setPhoto(null); setPhotoChanged(true); }} />
      </View>

      <Field label="そのときの自分" optional hand multiline value={selfImage} onChangeText={setSelfImage} maxLength={LIMITS.selfImage}
        placeholder="例：読んだ本を、自分の言葉で話せる" hint="その場面で、どんなことができる自分か"
        style={{ marginTop: space.xxl }} testID="field-self-image" />

      <View style={s.sectionHead}>
        <T variant="bodyM">そのためにすること</T>
        <T variant="small" color={colors.sub}>任意・5つまで</T>
      </View>
      <T variant="note" color={colors.sub} style={{ marginBottom: space.m }}>続けること・学ぶこと。大きさは問いません</T>
      <View style={{ gap: space.m }}>
        {practices.map((p, i) => (
          <PracticeEditor key={p.id ?? `new-${i}`} practice={p} index={i} onChange={(v) => updatePractice(i, v)} onRemove={() => removePractice(i)} />
        ))}
      </View>
      {practices.length < LIMITS.practicesPerAspiration && (
        <Pressable accessibilityRole="button" onPress={() => setPractices((p) => [...p, emptyPractice()])} style={s.addStep} testID="add-practice">
          <Icon name="plus" color={colors.sub} />
          <T variant="body" color={colors.sub}>することを足す</T>
        </Pressable>
      )}

      {steps.length > 0 && (
        <>
          <View style={s.sectionHead}>
            <T variant="bodyM">すぐできる一歩</T>
            <T variant="small" color={colors.sub}>前に書いた一歩</T>
          </View>
          <View style={{ gap: space.m }} testID="loose-steps">
            {steps.map((st, i) => (
              <StepEditor key={st.id ?? `new-${i}`} step={st} index={i} onChange={(v) => updateStep(i, v)} onRemove={() => removeStep(i)} />
            ))}
          </View>
        </>
      )}

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={s.more} testID="more">
        <T variant="bodyM">もっと書く</T>
        <T variant="small" color={colors.sub} style={{ flex: 1 }}>任意</T>
        <View style={{ transform: [{ rotate: more ? '-90deg' : '90deg' }] }}><Icon name="chevronRight" color={colors.sub} /></View>
      </Pressable>
      {more && (
        <View style={{ gap: space.xl, marginTop: space.l }}>
          <Field label="なぜ" optional hand multiline value={why} onChangeText={setWhy} maxLength={LIMITS.why} testID="field-why" />
          {editId && reaction ? (
            <Field label="そのとき周りの反応" optional hand multiline value={reaction} onChangeText={setReaction} maxLength={LIMITS.reaction} testID="field-reaction" />
          ) : null}
          <View style={{ gap: space.s }}>
            <T variant="bodyM">分野</T>
            <View style={s.chips}>
              {CATEGORIES.map((c) => (
                <Chip key={c} label={CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(category === c ? null : c)} testID={`category-${c}`} />
              ))}
            </View>
          </View>
          <Field label="短い名前" optional value={shortName} onChangeText={setShortName} maxLength={LIMITS.shortName}
            hint="空けておくと、Claude と話したときに付きます" testID="field-short-name" />
        </View>
      )}    </Screen>
  );
}

const s = StyleSheet.create({
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s, marginTop: space.xxl, marginBottom: space.s },
  addStep: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48, paddingHorizontal: space.s, marginTop: space.s },
  more: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 56, marginTop: space.xl,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
