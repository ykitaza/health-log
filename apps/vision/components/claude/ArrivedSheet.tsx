import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/Button';
import { T } from '@/components/Text';
import type { Proposal } from '@/db/repositories/versions';
import { useData, useRepos } from '@/hooks/data';
import { PracticeDraft, practiceRows, proposalRows, proposalTitle } from '@/lib/versions';
import { colors, space } from '@/theme';
import { useScreenFocused } from './focus';
import { Sheet } from './Sheet';

/** 閉じる（×・暗幕）で見送った版。アプリを開いているあいだだけ覚える（版の status は変えない） */
const dismissed = new Set<string>();

/**
 * Claude から届いた言葉（Figma v5 の D5）。届いた版があれば、画面が前にあるときに1つずつ出す。
 * aspirationId があればその場面だけ（詳細 D1）、なければ Claude と考えた新しい場面だけ（一覧 D。D4c から戻ったとき）。
 * 「この言葉にする」で版を adopted（見直した版は場面の言葉に写す）、「今のままにする」で kept（Claude と考えた場面は「しまってある場面」へ）
 */
export function useArrivedSheet({ aspirationId, blocked = false }: { aspirationId?: string; blocked?: boolean } = {}) {
  const repos = useRepos();
  const focused = useScreenFocused();
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const { data } = useData(async (r): Promise<Proposal[]> => {
    if (aspirationId) {
      const p = await r.versions.proposalFor(aspirationId);
      return p ? [p] : [];
    }
    return (await r.versions.proposals('claude_drafted')).reverse();
  }, [aspirationId ?? '']);

  const proposal = (data ?? []).find((p) => !dismissed.has(p.id)) ?? null;
  const visible = !!proposal && focused && !blocked;

  const close = () => {
    if (proposal) dismissed.add(proposal.id);
    setTick((n) => n + 1);
  };
  const decide = async (choice: 'adopted' | 'kept') => {
    if (!proposal) return;
    setBusy(true);
    try {
      await repos.versions.decide(proposal.id, choice);
    } finally {
      setBusy(false);
    }
  };

  const drafted = proposal?.kind === 'claude_drafted';
  const sheet = (
    <Sheet visible={visible} title={proposal ? proposalTitle(proposal.kind) : ''} onClose={close} testID="arrived-sheet"
      footer={(
        <View style={{ gap: space.xs }}>
          <Button label="この言葉にする" onPress={() => decide('adopted')} busy={busy} testID="arrived-adopt" />
          <Button label="今のままにする" variant="text" onPress={() => decide('kept')} disabled={busy} testID="arrived-keep"
            style={{ alignSelf: 'flex-start' }}
            accessibilityLabel={drafted ? '今のままにする（この場面はしまってある場面に入ります）' : '今のままにする'} />
          {drafted && <T variant="small" color={colors.sub} style={{ paddingHorizontal: space.s }}>今のままにすると、この場面は「しまってある場面」に入ります</T>}
        </View>
      )}>
      {proposal && (
        <View style={{ gap: space.xl }}>
          {proposalRows(proposal).map((row) => (
            <View key={row.key} style={{ gap: space.xs }} testID={`arrived-row-${row.key}`}>
              <T variant="section" color={colors.sub}>{row.label}</T>
              {row.current !== null && (
                <>
                  <T variant="small" color={colors.sub}>いま</T>
                  <T variant="hand" color={colors.sub} style={{ letterSpacing: 0 }} testID={`arrived-current-${row.key}`}>{row.current || '（なし）'}</T>
                  <T variant="small" color={colors.sub}>見直した言葉</T>
                </>
              )}
              <T variant="hand" style={{ letterSpacing: 0 }} testID={`arrived-next-${row.key}`}>{row.next || '（なし）'}</T>
            </View>
          ))}
          {(() => {
            const rows = practiceRows(proposal);
            if (!rows) return null;
            return (
              <View style={{ gap: space.xs }} testID="arrived-row-practices">
                <T variant="section" color={colors.sub}>そのためにすること</T>
                {rows.current !== null && (
                  <>
                    <T variant="small" color={colors.sub}>いま</T>
                    <PracticeList items={rows.current} muted testID="arrived-current-practices" />
                    <T variant="small" color={colors.sub}>見直したもの</T>
                  </>
                )}
                <PracticeList items={rows.next} testID="arrived-next-practices" />
              </View>
            );
          })()}
          {proposal.note ? <T variant="note" color={colors.sub} testID="arrived-note">Claude から：{proposal.note}</T> : null}
        </View>
      )}
    </Sheet>
  );
  return { sheet, visible };
}

/** 届いた することの案（とそれぞれの最初の一歩）。muted は「いま」の側 */
function PracticeList({ items, muted, testID }: { items: PracticeDraft[]; muted?: boolean; testID?: string }) {
  const color = muted ? colors.sub : colors.ink;
  if (items.length === 0) return <T variant="hand" color={color} testID={testID}>（なし）</T>;
  return (
    <View style={{ gap: space.s }} testID={testID}>
      {items.map((p, i) => (
        <View key={i}>
          <T variant="hand" color={color} style={{ letterSpacing: 0 }}>・{p.text}</T>
          {p.firstStep ? <T variant="note" color={colors.sub} style={{ paddingLeft: space.l }}>最初の一歩：{p.firstStep.text}</T> : null}
        </View>
      ))}
    </View>
  );
}
