import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { TodayOne } from '@/features/todayOne/TodayOne';
import { closeOutcome, loadTodayContext } from '@/features/todayOne/todayContext';
import { useData, useRepos } from '@/hooks/data';
import { dayOf } from '@/lib/date';
import { openTarget } from '@/lib/steps';
import { candidateOf, TodayOneProps } from '@/lib/todayOne';

/** 開発用の画面で、出した登録アプリの代わり（時間の段・閉じた回数を読むため） */
const PREVIEW_APP = { packageName: 'com.google.android.youtube', label: 'YouTube' };

/**
 * 開発用：今日のひとつ（v8 の I1 と閉じた瞬間 C1）を web と開発用のアプリで見る（本物は #398 の透過の Activity が出す）。
 * 端末の場面のうち、出さないでない最初の場面と、その先頭の一歩を出す（?step=none なら開く先のない一歩を選ぶ）。
 * 時間の段と閉じた回数はネイティブのモジュール（web の E2E では偽のモジュール）から読む。読めなければ出さない。
 * ?hold=ミリ秒 で閉じた瞬間を見せる時間を変える（E2E で押して確かめるため）。後ろは動画アプリの代わりの暗い地
 */
export default function TodayOnePreview() {
  const params = useLocalSearchParams<{ step?: string; hold?: string }>();
  const repos = useRepos();
  const { data } = useData(async (r) => {
    const ctx = await loadTodayContext(r, PREVIEW_APP);
    for (const a of await r.aspirations.list()) {
      const d = await r.aspirations.get(a.id);
      const c = d && candidateOf(d);
      if (!c) continue;
      const step = params.step === 'none' ? c.steps.find((s) => s.targetKind === 'none') : c.steps[0];
      return { props: { aspiration: c.aspiration, step: step ?? null, app: PREVIEW_APP } satisfies TodayOneProps, ctx };
    }
    return null;
  }, [params.step]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: '#161614' }} testID="today-one-preview">
      <View style={[styles.block, { height: 220 }]} />
      {data && (
        <TodayOne {...data.props} time={data.ctx.time} closeHoldMs={params.hold ? Number(params.hold) : undefined} actions={{
          openStep: async () => (data.props.step ? openTarget(data.props.step) : false),
          showScene: () => router.push({ pathname: '/aspiration/[id]', params: { id: data.props.aspiration.id } }),
          close: back,
          recordClose: () => {
            const o = closeOutcome(PREVIEW_APP, data.ctx.closeShown);
            if (o) void repos.local.markCloseShown();
            return o;
          },
          goHome: () => router.replace('/'),
          done: async () => { if (data.props.step) await repos.aspirations.markStepDone(data.props.step.id, dayOf(new Date())); },
        }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ block: { backgroundColor: '#262624' } });
