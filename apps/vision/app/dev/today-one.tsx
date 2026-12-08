import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { TodayOne } from '@/features/todayOne/TodayOne';
import { useData, useRepos } from '@/hooks/data';
import { dayOf } from '@/lib/date';
import { openTarget } from '@/lib/steps';
import { candidateOf, TodayOneProps } from '@/lib/todayOne';

/**
 * 開発用：今日のひとつ（I1・I1b）を web と開発用のアプリで見る（本物は #398 の透過の Activity が出す）。
 * 端末の場面のうち、出さないでない最初の場面と、その先頭の一歩を出す（?step=none なら開く先のない一歩を選ぶ）。
 * 後ろは動画アプリの代わりの暗い地
 */
export default function TodayOnePreview() {
  const params = useLocalSearchParams<{ step?: string }>();
  const repos = useRepos();
  const { data } = useData(async (r) => {
    for (const a of await r.aspirations.list()) {
      const d = await r.aspirations.get(a.id);
      const c = d && candidateOf(d);
      if (!c) continue;
      const step = params.step === 'none' ? c.steps.find((s) => s.targetKind === 'none') : c.steps[0];
      return { aspiration: c.aspiration, step: step ?? null } satisfies TodayOneProps;
    }
    return null;
  }, [params.step]);

  return (
    <View style={{ flex: 1, backgroundColor: '#161614' }} testID="today-one-preview">
      <View style={[styles.block, { height: 220 }]} />
      {data && (
        <TodayOne {...data} actions={{
          openStep: async () => (data.step ? openTarget(data.step) : false),
          showScene: () => router.push({ pathname: '/aspiration/[id]', params: { id: data.aspiration.id } }),
          close: () => (router.canGoBack() ? router.back() : router.replace('/')),
          done: async () => { if (data.step) await repos.aspirations.markStepDone(data.step.id, dayOf(new Date())); },
        }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ block: { backgroundColor: '#262624' } });
