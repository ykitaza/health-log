import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/Button';
import { T } from '@/components/Text';
import { useChatApp } from '@/hooks/chatApp';
import { chatLabels, openThink } from '@/lib/chat';
import { colors, space } from '@/theme';
import { CheckRow } from './CheckRow';
import { Sheet } from './Sheet';

/**
 * AI と考える（Figma v6 の D4c）。渡すもの「今ある場面」を選んで（件数は出さない）、設定で選んだ AI（既定は Claude）のアプリを開く。
 * 一覧・はじめてで使う：const think = useThinkSheet(件数); ボタンの文は think.label、押したら think.open、画面のどこかに {think.sheet}
 */
export function useThinkSheet(count: number) {
  const [visible, setVisible] = useState(false);
  const [readExisting, setReadExisting] = useState(true);
  const [failed, setFailed] = useState(false);
  const app = useChatApp();
  const l = chatLabels(app);

  const open = () => { setFailed(false); setReadExisting(true); setVisible(true); };
  const close = () => setVisible(false);
  const go = async () => {
    const ok = await openThink(undefined, count > 0 && readExisting, app);
    setFailed(!ok);
    if (ok) setVisible(false);
  };

  const sheet = (
    <Sheet visible={visible} title={l.think} onClose={close} testID="think-sheet"
      footer={<Button label={l.open} onPress={go} testID="think-open" accessibilityLabel={l.openA11y} />}>
      <View style={{ gap: space.l }}>
        <T variant="note" color={colors.sub}>{l.thinkNote}</T>
        {count > 0 && (
          <View>
            <T variant="section" color={colors.sub} style={{ marginBottom: space.xs }}>{l.pass}</T>
            <CheckRow label="今ある場面" checked={readExisting} onToggle={() => setReadExisting((v) => !v)} testID="think-existing" />
          </View>
        )}
        {failed && <T variant="note" color={colors.ink} accessibilityRole="alert" testID="think-failed">{l.failed}</T>}
      </View>
    </Sheet>
  );
  return { open, sheet, visible, label: l.think };
}
