import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Row } from '@/components/Row';
import { T } from '@/components/Text';
import { NudgeDiagnostics, VisionNudge } from '@/lib/nudgeBridge';
import { diagnosticsRows } from '@/lib/nudgeDiagnostics';
import { lastPushRecord } from '@/lib/nudgePush';
import { colors, space } from '@/theme';

/**
 * 今日のひとつの状態（設定の「今日のひとつの状態」から）。ネイティブが持っている設定のアプリ数・候補の場面数・
 * サービスがつながっているか・今日すでに出したアプリ・最後の判定の理由を見せ、今日の記録を消せる
 */
export function DiagnosticsSheet({ visible, onClose, onChanged }: { visible: boolean; onClose: () => void; onChanged: () => void }) {
  const [diag, setDiag] = useState<NudgeDiagnostics | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    VisionNudge?.getDiagnostics?.().then(setDiag).catch(() => setDiag(null));
  }, []);

  useEffect(() => {
    if (!visible) return;
    setMessage(null);
    load();
  }, [visible, load]);

  const clear = async () => {
    if (!VisionNudge?.clearToday) return;
    setBusy(true);
    try {
      await VisionNudge.clearToday();
      setMessage('今日の記録を消しました。次に出すアプリを開いたときに、また出ます');
      load();
      onChanged();
    } catch {
      setMessage('消せませんでした。もう一度押してください。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title="今日のひとつの状態" onClose={onClose} testID="nudge-diagnostics-sheet">
      {diag ? (
        <View>
          {diagnosticsRows(diag, lastPushRecord()).map((r) => <Row key={r.title} title={r.title} value={r.value} />)}
        </View>
      ) : (
        <T variant="note" color={colors.sub}>読めませんでした</T>
      )}
      {message && <T variant="note" accessibilityRole="alert" style={{ marginTop: space.m }}>{message}</T>}
      {VisionNudge?.clearToday && (
        <Button label="今日の記録を消す" variant="secondary" onPress={clear} busy={busy} style={{ marginTop: space.l }} testID="nudge-clear-today" />
      )}
      <T variant="note" color={colors.sub} style={{ marginTop: space.s }}>今日すでに出したアプリと、今日の場面の記録を消します</T>
    </BottomSheet>
  );
}
