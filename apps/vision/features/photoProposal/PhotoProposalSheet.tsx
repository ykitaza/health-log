import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { Print } from '@/components/Print';
import { Sheet } from '@/components/claude/Sheet';
import { useScreenFocused } from '@/components/claude/focus';
import { T } from '@/components/Text';
import type { AspirationItem } from '@/db/repositories/aspirations';
import type { PhotoProposal } from '@/db/repositories/photoProposals';
import { useData, useRepos } from '@/hooks/data';
import { displayName } from '@/lib/aspirations';
import { deletePhotoFile } from '@/lib/photo';
import { colors, radius, space } from '@/theme';
import { ensureProposalPhoto, useLoadState } from './loader';

/** 閉じる（×・暗幕）で見送った届いた写真。アプリを開いているあいだだけ覚える（status は変えない） */
const dismissed = new Set<string>();

/**
 * 届いた写真（MCP の suggest_photo。場面の詳細 D1 で、届いた言葉 D5 と同じ作り）。今の写真と届いた写真を並べ、
 * 「この写真にする」で場面の写真にし（クレジットも写す）、「今のままにする」で見送る。本人が選ぶまで場面の写真は変えない。
 * 画像は端末で読む（features/photoProposal/loader.ts）。読めなかったら、責めずに「もう一度」だけを出す。
 * クレジットと一言は文字のまま出す（リンクにしない）
 */
export function usePhotoProposalSheet(a: AspirationItem | null, { blocked = false }: { blocked?: boolean } = {}) {
  const repos = useRepos();
  const focused = useScreenFocused();
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const { data: proposal } = useData((r): Promise<PhotoProposal | null> => (a ? r.photoProposals.pendingFor(a.id) : Promise.resolve(null)), [a?.id ?? '']);
  const shown = proposal && !dismissed.has(proposal.id) ? proposal : null;
  const state = useLoadState(shown?.id ?? null);
  const visible = !!shown && !!a && focused && !blocked;

  // 画像がまだなら、シートを出すときに読む（同期のときに先に読んでいれば、すぐ出る）
  useEffect(() => {
    if (visible && shown && !shown.localUri) void ensureProposalPhoto(repos, shown);
  }, [visible, shown, repos]);

  const close = () => {
    if (shown) dismissed.add(shown.id);
    setTick((n) => n + 1);
  };
  const decide = async (choice: 'adopted' | 'kept') => {
    if (!shown) return;
    setBusy(true);
    try {
      for (const uri of await repos.photoProposals.decide(shown.id, choice)) deletePhotoFile(uri);
    } catch {
      // 読み込む前に押せないようにしてあるので、ここには来ない。来ても止めない
    } finally {
      setBusy(false);
    }
  };

  const ready = !!shown?.localUri;
  const sheet = (
    <Sheet visible={visible} title="届いた写真" onClose={close} testID="photo-proposal-sheet"
      footer={(
        <View style={{ gap: space.xs }}>
          <Button label="この写真にする" onPress={() => decide('adopted')} busy={busy} disabled={!ready} testID="photo-adopt" />
          <Button label="今のままにする" variant="text" onPress={() => decide('kept')} disabled={busy} testID="photo-keep" style={{ alignSelf: 'flex-start' }} />
        </View>
      )}>
      {shown && a && (
        <View style={{ gap: space.l }}>
          <View style={s.pair}>
            <View style={s.half}>
              <T variant="small" color={colors.sub}>今の写真</T>
              <Print size="M" photo={a.photoUri ? { uri: a.photoUri } : null} name={displayName(a)} category={a.category} testID="photo-current" />
            </View>
            <View style={s.half}>
              <T variant="small" color={colors.sub}>届いた写真</T>
              {ready ? (
                <Print size="M" photo={{ uri: shown.localUri! }} name={displayName(a)} category={a.category} testID="photo-proposed" />
              ) : (
                <View style={s.waiting} testID={state === 'failed' ? 'photo-failed' : 'photo-loading'}>
                  {state === 'failed' ? (
                    <>
                      <T variant="small" color={colors.sub} style={{ textAlign: 'center' }}>写真を読み込めませんでした</T>
                      <Button label="もう一度" variant="text" onPress={() => void ensureProposalPhoto(repos, shown, true)} testID="photo-retry" />
                    </>
                  ) : <T variant="small" color={colors.sub}>読み込んでいます</T>}
                </View>
              )}
            </View>
          </View>
          <T variant="small" color={colors.sub} testID="photo-proposal-credit">写真：{shown.credit}</T>
          {shown.note ? <T variant="note" color={colors.sub} testID="photo-proposal-note">{shown.note}</T> : null}
        </View>
      )}
    </Sheet>
  );
  return { sheet, visible };
}

const s = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.m },
  half: { flex: 1, gap: space.xs },
  waiting: {
    width: '100%', aspectRatio: 4 / 3, borderRadius: radius.print, backgroundColor: colors.line,
    alignItems: 'center', justifyContent: 'center', padding: space.s, gap: space.xs,
  },
});
