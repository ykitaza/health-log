import { useState } from 'react';
import { View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { T } from '@/components/Text';
import { AppRow } from '@/features/nudge/AppRow';
import { useRepos } from '@/hooks/data';
import { PRESET_APPS } from '@/lib/nudge';
import { colors, space } from '@/theme';

/** はじめに出すアプリ（Figma の O1 と同じ。YouTube と X をオン） */
const INITIAL_ON = new Set(['com.google.android.youtube', 'com.twitter.android']);

/**
 * 出すアプリを選ぶ（Figma v5 の O1。はじめて最初の場面を残したあと）。選んだアプリを「1日の最初の1回」で保存する。
 * ネイティブへの受け渡し（setConfig）は #398 で足す。候補は4つの決まったアプリ（端末のアプリから選ぶのは F の「＋ アプリを追加」）
 */
export function PickAppsSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const repos = useRepos();
  const [on, setOn] = useState(() => new Set(INITIAL_ON));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    try {
      await repos.nudge.chooseApps(PRESET_APPS.map((a) => ({ ...a, on: on.has(a.packageName) })));
      onDone();
    } catch {
      setError('保存できませんでした。もう一度押してください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title="どのアプリを開いたときに出しますか" onClose={onClose} testID="pick-apps-sheet">
      <T variant="note" color={colors.sub}>{'1日1回、下から小さく出ます。\nあとで設定から変えられます'}</T>
      <View style={{ marginTop: space.s }}>
        {PRESET_APPS.map((a) => (
          <AppRow key={a.packageName} packageName={a.packageName} label={a.label} on={on.has(a.packageName)} testID={`pick-${a.label}`}
            onToggle={(v) => setOn((prev) => { const n = new Set(prev); if (v) n.add(a.packageName); else n.delete(a.packageName); return n; })} />
        ))}
      </View>
      {error && <T variant="note" accessibilityRole="alert">{error}</T>}
      <Button label="次へ" onPress={start} busy={busy} style={{ marginTop: space.l }} testID="pick-apps-start" />
    </BottomSheet>
  );
}
