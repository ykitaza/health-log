import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { T } from '@/components/Text';
import { NudgeStatus, SettingsTarget, VisionNudge } from '@/lib/nudgeBridge';
import { colors, space } from '@/theme';

type Step = { key: SettingsTarget; title: string; sub: string; open: string; done: (s: NudgeStatus | null) => boolean };

/** 許可の手順（docs/vision-design.md の「権限の取り方」）。状態はネイティブのモジュールの getStatus から読む */
const STEPS: Step[] = [
  {
    key: 'appDetails', title: '制限付き設定を許可', open: 'アプリ情報を開く',
    sub: 'ストア以外から入れたアプリのため、先に要ります。\nアプリ情報の右上の︙から\n「制限付き設定を許可」を押してください',
    done: (s) => !!s && (s.accessibility || s.restrictedAllowed === true || s.sdk < 33),
  },
  {
    key: 'accessibility', title: 'ユーザー補助をオンにする', open: 'ユーザー補助の設定を開く',
    sub: 'どのアプリを開いたかだけを使います。\n画面の中身は読みません。\n開いた画面で「ひのめ」をオンに',
    done: (s) => !!s?.accessibility,
  },
  { key: 'overlay', title: '他のアプリの上に表示を許可', open: '表示の許可を開く', sub: '開いた画面で「ひのめ」をオンに', done: (s) => !!s?.overlay },
];

/**
 * 今日のひとつを出すための許可（Figma v6 の O2）。残っている手順の先頭の設定を開く。前面に戻るたびに状態を読み直す。
 * 説明を出すのは今の手順だけ（済みは ✓、まだの手順は名前だけ薄く）。ボタンは行き先の名前（「ユーザー補助の設定を開く」など）。
 * 状態を読む・設定を開く関数は、ネイティブのモジュール modules/vision-nudge（lib/nudgeBridge.ts の getStatus・openSettings）。
 * モジュールがない（web・E2E、モジュールの前の APK）ときは、どの手順も「まだ」で、「設定を開く」はこのアプリの設定（アプリ情報）を開く
 */
export function PermissionSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<NudgeStatus | null>(null);

  const refresh = useCallback(() => {
    VisionNudge?.getStatus?.().then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    if (!visible) return;
    refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refresh(); });
    return () => sub.remove();
  }, [visible, refresh]);

  const next = STEPS.find((s) => !s.done(status));
  const openNext = async () => {
    try {
      if (next && VisionNudge?.openSettings) await VisionNudge.openSettings(next.key);
      else await Linking.openSettings();
    } catch {
      // 開けなくても、手順の文は読める
    }
  };

  return (
    <BottomSheet visible={visible} title="今日のひとつを出すための許可" onClose={onClose} testID="permission-sheet">
      <View>
        {STEPS.map((st, i) => {
          const done = st.done(status);
          const current = st === next;
          return (
            <View key={st.key} style={{ flexDirection: 'row', gap: space.l, paddingVertical: space.m, borderBottomWidth: i < STEPS.length - 1 ? 1 : 0, borderBottomColor: colors.line }}
              accessible accessibilityLabel={`${i + 1}. ${st.title}${done ? '（済み）' : ''}`} testID={`permission-${st.key}`}>
              <T variant="bodyM" color={current ? colors.ink : colors.sub} style={{ width: 16 }}>{i + 1}</T>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="body" color={current ? colors.ink : colors.sub}>{st.title}</T>
                {current ? <T variant="note" color={colors.sub} testID="permission-current-sub">{st.sub}</T> : null}
              </View>
              {done ? <Icon name="check" size={20} color={colors.sub} /> : null}
            </View>
          );
        })}
      </View>
      {next ? (
        <Button label={next.open} onPress={openNext} style={{ marginTop: space.l }} testID="permission-open" />
      ) : (
        <T variant="body" style={{ marginTop: space.l }} testID="permission-done">許可はそろっています</T>
      )}
      <Button label={next ? 'あとで（設定からいつでも）' : '閉じる'} variant="text" onPress={onClose} style={{ alignSelf: 'flex-start' }} testID="permission-later" />
    </BottomSheet>
  );
}
