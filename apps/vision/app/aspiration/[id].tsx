import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Row } from '@/components/Row';
import { useClaudeReview } from '@/components/claude/ReviewSheet';
import { WordHistory } from '@/components/claude/WordHistory';
import { PracticeRow } from '@/components/PracticeRow';
import { Print } from '@/components/Print';
import { RealizedSection } from '@/components/realized/RealizedSection';
import { StepRow } from '@/components/StepRow';
import { Screen, SectionTitle, T } from '@/components/Text';
import { TopBar } from '@/components/TopBar';
import { usePhotoProposalSheet } from '@/features/photoProposal/PhotoProposalSheet';
import type { Step } from '@/db/repositories/aspirations';
import { useData, useRepos } from '@/hooks/data';
import { displayName } from '@/lib/aspirations';
import { dayOf } from '@/lib/date';
import { doneLabel } from '@/lib/detail';
import { deletePhotoFile } from '@/lib/photo';
import { OPEN_TARGET_FAILED, openTarget, targetText } from '@/lib/steps';
import { colors, space, TOUCH } from '@/theme';

/**
 * 場面の詳細（Figma v6 の D1・叶った0件の D1z）。vision://aspiration/<id>（今日のひとつの場面の行）もここに来る。
 * 並びは 場面 → そのときの自分 → そのためにすること（と最初の一歩）→ すぐできる一歩 → 叶った瞬間 → なぜ → 言葉の移り変わり（積み上がった証拠を上に）。
 * 小さな一歩を押すと開く先を開き、「やった」は最後の日だけを書く。下に固定のボタンは置かず、最後の行に「Claude と見直す」「書き直す」「しまう」「消す」。
 * 消すのはここだけ（1回だけ確かめる。すること・一歩・叶った瞬間・言葉の移り変わりと、この端末の写真も消す）。MCP には消すツールを置かない
 * 叶った瞬間（「＋ 残す」→ D3 → D3b → D1r）は components/realized/RealizedSection。Claude と見直す（D4）・届いた言葉（D5）・言葉の移り変わりは components/claude/
 */
export default function AspirationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const repos = useRepos();
  // 読み終えたら { item }（ない場面・消した場面は item が null）。読んでいる間は data が null
  const { data: loaded, reload } = useData(async (r) => ({ item: await r.aspirations.get(String(id)) }), [id]);
  const data = loaded?.item ?? null;
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const review = useClaudeReview(String(id));
  const photoProposal = usePhotoProposalSheet(data, { blocked: review.showing });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!data) {
    return (
      <Screen testID={loaded ? 'aspiration-missing' : 'aspiration-loading'}>
        <TopBar onBack={back} />
        {loaded ? <T variant="body" color={colors.sub}>この場面は見つかりませんでした。</T> : null}
      </Screen>
    );
  }

  const a = data;
  const stepRow = (st: Step, inPractice = false) => (
    <StepRow key={st.id} text={st.text} targetLabel={targetText(st)} targetPackage={st.targetKind === 'none' ? null : st.targetPackage || null}
      doneLabel={doneLabel(st.lastDoneOn)} testID="step" bare={inPractice}
      onOpen={st.targetKind === 'none' ? undefined : async () => setNotice((await openTarget(st)) ? null : OPEN_TARGET_FAILED)}
      onDone={() => repos.aspirations.markStepDone(st.id, dayOf(new Date()))} />
  );

  const remove = async () => {
    setDeleting(true);
    try {
      const files = await repos.aspirations.remove(a.id);
      files.forEach(deletePhotoFile);
      setConfirmDelete(false);
      router.dismissTo('/');
    } catch {
      setNotice('消せませんでした。もう一度押してください。');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const toggleHidden = async () => {
    await repos.aspirations.setHidden(a.id, !a.hidden);
    if (!a.hidden) back();
    else reload();
  };

  return (
    <Screen testID="aspiration-screen">
      <TopBar onBack={back} />
      <Print size="L" photo={a.photoUri ? { uri: a.photoUri } : null} name={displayName(a)} category={a.category} sealed={a.realized > 0} testID="detail-print" />
      {/* URL から選んだ写真のクレジット（文字だけ。リンクにしない） */}
      {a.photoUri && a.photoCredit ? <T variant="small" color={colors.sub} style={{ marginTop: space.xs }} testID="photo-credit">写真：{a.photoCredit}</T> : null}
      {a.hidden && <T variant="note" color={colors.sub} style={{ marginTop: space.m }} testID="hidden-note">しまってある場面です。今日のひとつには出ません</T>}
      <View style={{ gap: space.s, marginTop: space.l }}>
        {a.shortName ? <T variant="note" color={colors.sub} testID="detail-short-name">{a.shortName}</T> : null}
        <T variant="handDetail" style={{ letterSpacing: 0 }} testID="detail-text">{a.text}</T>
      </View>
      {notice && <T variant="note" accessibilityRole="alert" style={{ marginTop: space.m }} testID="detail-notice">{notice}</T>}

      {a.reaction ? (
        <>
          <SectionTitle title="そのとき周りの反応" />
          <T variant="hand" style={{ letterSpacing: 0 }}>{a.reaction}</T>
        </>
      ) : null}

      {a.selfImage ? (
        <>
          <SectionTitle title="そのときの自分" />
          <T variant="hand" style={{ letterSpacing: 0 }} testID="detail-self-image">{a.selfImage}</T>
        </>
      ) : null}

      {a.practices.length > 0 && (
        <>
          <SectionTitle title="そのためにすること" />
          <View testID="practices">
            {a.practices.map((p) => (
              <PracticeRow key={p.id} text={p.text} testID="practice">
                {p.step ? stepRow(p.step, true) : null}
              </PracticeRow>
            ))}
          </View>
        </>
      )}

      {a.steps.length > 0 && (
        <>
          <SectionTitle title={a.practices.length > 0 ? 'すぐできる一歩' : '小さな一歩'} />
          <View testID="steps">{a.steps.map((st) => stepRow(st))}</View>
        </>
      )}

      <RealizedSection aspirationId={a.id} />

      {a.why ? (
        <>
          <SectionTitle title="なぜ" />
          <T variant="hand" style={{ letterSpacing: 0 }} testID="detail-why">{a.why}</T>
        </>
      ) : null}

      <WordHistory aspirationId={a.id} />

      <View style={{ marginTop: space.xxl, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Row title={review.label} onPress={review.open} testID="review" />
        <Row title="書き直す" onPress={() => router.push({ pathname: '/write', params: { id: a.id } })} testID="rewrite" />
        <Pressable accessibilityRole="button" onPress={toggleHidden} testID="toggle-hidden"
          style={({ pressed }) => [{ minHeight: TOUCH + space.s, justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
          <T variant="body">{a.hidden ? '戻す' : 'しまう'}</T>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} testID="delete"
          style={({ pressed }) => [{ minHeight: TOUCH + space.s, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line }, pressed && { opacity: 0.6 }]}>
          <T variant="body" color={colors.sub}>消す</T>
        </Pressable>
      </View>
      <BottomSheet visible={confirmDelete} title="この場面を消しますか" onClose={() => setConfirmDelete(false)} testID="confirm-delete">
        <View style={{ gap: space.l }}>
          <T variant="body">
            そのためにすること・一歩・叶った瞬間・言葉の移り変わりも一緒に消えます。この端末にある写真（場面と叶った瞬間）も消します。元には戻せません。
          </T>
          <T variant="note" color={colors.sub}>残しておきたいときは「しまう」にすると、今日のひとつに出なくなります。</T>
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <Button label="消す" variant="secondary" onPress={remove} busy={deleting} style={{ flex: 1 }} testID="delete-ok" />
            <Button label="やめる" variant="text" onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} testID="delete-cancel" />
          </View>
        </View>
      </BottomSheet>
      {review.sheets}
      {photoProposal.sheet}
    </Screen>
  );
}
