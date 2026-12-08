import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { T } from '@/components/Text';
import type { PhotoChange } from '@/db/repositories/aspirations';
import type { PhotoInput } from '@/lib/draft';
import { useData, useRepos } from '@/hooks/data';
import { displayName } from '@/lib/aspirations';
import { deletePhotoFile } from '@/lib/photo';
import { handOverSharedPhoto, onSharedPhoto, takeSharedPhoto } from '@/lib/share';
import { CATEGORY_TINT, colors, radius, space, TOUCH } from '@/theme';

const UNDO_MS = 6000;

/**
 * 共有で受け取った画像（「共有」→「ひのめ」。ChatGPT・フォト・Chrome など）。アプリの起動のときと、開いているときに届いたときに読む。
 * 「どの場面の写真にする？」で場面を選ぶと、その場面の写真にする（本人が選んだので、確かめずに変える）。下に「元に戻す」を少し出す。
 * 「新しい場面として書く」なら、書く画面に写真を入れて開く。閉じたら画像は消す
 */
export function ShareReceiver() {
  const repos = useRepos();
  const [photo, setPhoto] = useState<PhotoInput | null>(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<{ change: PhotoChange; name: string; uri: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { data: scenes } = useData((r) => r.aspirations.list());

  const receive = useCallback(async () => {
    const r = await takeSharedPhoto();
    if (!r) return;
    if (r.ok) { setFailed(false); setPhoto(r.photo); } else { setPhoto(null); setFailed(true); }
  }, []);

  useEffect(() => {
    void receive();
    return onSharedPhoto(() => { void receive(); });
  }, [receive]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const close = () => {
    if (photo) deletePhotoFile(photo.uri);
    setPhoto(null);
    setFailed(false);
  };

  const choose = async (id: string, name: string) => {
    if (!photo) return;
    const change = await repos.aspirations.setPhoto(id, photo);
    setPhoto(null);
    setDone({ change, name, uri: photo.uri });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(null), UNDO_MS);
    router.push({ pathname: '/aspiration/[id]', params: { id } });
  };

  const undo = async () => {
    if (!done) return;
    if (timer.current) clearTimeout(timer.current);
    const { change, uri } = done;
    setDone(null);
    if (await repos.aspirations.undoPhoto(change)) deletePhotoFile(uri);
  };

  const writeNew = () => {
    if (!photo) return;
    handOverSharedPhoto(photo);
    setPhoto(null);
    router.push({ pathname: '/write', params: { shared: '1' } });
  };

  const list = (scenes ?? []).filter((a) => !a.hidden).concat((scenes ?? []).filter((a) => a.hidden));

  return (
    <>
      <BottomSheet visible={!!photo} title="どの場面の写真にする？" onClose={close} testID="share-sheet">
        {photo && (
          <View style={{ gap: space.m }}>
            <Image source={{ uri: photo.uri }} style={s.preview} resizeMode="cover" accessibilityIgnoresInvertColors testID="share-preview" />
            <ScrollView style={{ maxHeight: 360 }}>
              {list.map((a) => (
                <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`「${displayName(a)}」の写真にする`}
                  onPress={() => void choose(a.id, displayName(a))} testID="share-scene"
                  style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
                  {a.photoUri
                    ? <Image source={{ uri: a.photoUri }} style={s.thumb} resizeMode="cover" accessibilityIgnoresInvertColors />
                    : <View style={[s.thumb, { backgroundColor: CATEGORY_TINT[a.category ?? 'other'] }]} />}
                  <T variant="body" numberOfLines={1} style={{ flex: 1 }}>{displayName(a)}</T>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" onPress={writeNew} testID="share-new" style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
                <View style={[s.thumb, s.plus]}><Icon name="plus" color={colors.sub} /></View>
                <T variant="body" style={{ flex: 1 }}>新しい場面として書く</T>
              </Pressable>
            </ScrollView>
          </View>
        )}
      </BottomSheet>
      <BottomSheet visible={failed} title="画像を受け取れませんでした" onClose={close} testID="share-failed">
        <View style={{ gap: space.l }}>
          <T variant="note" color={colors.sub}>写真（JPEG・PNG・WebP）を、もう一度「共有」から送ってください。</T>
          <Button label="閉じる" variant="secondary" onPress={close} />
        </View>
      </BottomSheet>
      {done && (
        <View style={s.toast} accessibilityLiveRegion="polite" testID="share-toast">
          <T variant="note" color={colors.onInk} numberOfLines={1} style={{ flex: 1 }}>「{done.name}」の写真にしました</T>
          <Pressable accessibilityRole="button" onPress={() => void undo()} hitSlop={12} testID="share-undo">
            <T variant="bodyM" color={colors.onInk}>元に戻す</T>
          </Pressable>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.print, backgroundColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH + space.s },
  thumb: { width: 64, height: 48, borderRadius: radius.print, overflow: 'hidden' },
  plus: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  toast: {
    position: 'absolute', left: space.l, right: space.l, bottom: space.xxl, flexDirection: 'row', alignItems: 'center', gap: space.m,
    backgroundColor: colors.ink, borderRadius: radius.button, paddingHorizontal: space.l, minHeight: TOUCH,
  },
});
