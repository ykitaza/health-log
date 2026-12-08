import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/Button';
import { T } from '@/components/Text';
import { useChatApp } from '@/hooks/chatApp';
import { useData } from '@/hooks/data';
import { chatLabels, openReview, REVIEW_PART_LABEL, REVIEW_PARTS, ReviewPart } from '@/lib/chat';
import { colors, space } from '@/theme';
import { useArrivedSheet } from './ArrivedSheet';
import { CheckRow } from './CheckRow';
import { Sheet } from './Sheet';

/**
 * AI と見直す（Figma v5 の D4。開くのは設定で選んだ AI、既定は Claude）と、届いた言葉（D5）。場面の詳細（D1）で使う：
 *   const review = useClaudeReview(id);
 *   <Row title={review.label} onPress={review.open} />  と、画面のどこかに {review.sheets}
 * 届いた版があれば、詳細を開いたとき（前面に戻って同期で届いたときも）D5 を出す
 */
export function useClaudeReview(aspirationId: string) {
  const { data: sources } = useData((r) => r.versions.reviewSources(aspirationId), [aspirationId]);
  const [visible, setVisible] = useState(false);
  const [parts, setParts] = useState<ReviewPart[]>(REVIEW_PARTS);
  const [failed, setFailed] = useState(false);
  const app = useChatApp();
  const l = chatLabels(app);
  const arrived = useArrivedSheet({ aspirationId, blocked: visible });

  const available = REVIEW_PARTS.filter((p) => p === 'words'
    || (p === 'why' && sources?.hasWhy) || (p === 'steps' && (sources?.steps ?? 0) > 0) || (p === 'moments' && (sources?.moments ?? 0) > 0));
  const chosen = parts.filter((p) => available.includes(p));

  const open = () => { setFailed(false); setParts(REVIEW_PARTS); setVisible(true); };
  const toggle = (p: ReviewPart) => setParts((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const go = async () => {
    const ok = await openReview(aspirationId, chosen, undefined, app);
    setFailed(!ok);
    if (ok) setVisible(false);
  };
  // 件数は出さない（v6）
  const label = (p: ReviewPart) => REVIEW_PART_LABEL[p];

  const sheets = (
    <>
      <Sheet visible={visible} title={l.review} onClose={() => setVisible(false)} testID="review-sheet"
        footer={<Button label={l.open} onPress={go} disabled={chosen.length === 0} testID="review-open" accessibilityLabel={l.openA11y} />}>
        <View style={{ gap: space.l }}>
          <T variant="note" color={colors.sub}>{l.reviewNote}</T>
          <View>
            <T variant="section" color={colors.sub} style={{ marginBottom: space.xs }}>{l.pass}</T>
            {available.map((p) => (
              <CheckRow key={p} label={label(p)} checked={parts.includes(p)} onToggle={() => toggle(p)} testID={`review-part-${p}`} />
            ))}
          </View>
          {failed && <T variant="note" color={colors.ink} accessibilityRole="alert" testID="review-failed">{l.failed}</T>}
        </View>
      </Sheet>
      {arrived.sheet}
    </>
  );
  /** 見直す（D4）か届いた言葉（D5）のシートが出ているか（届いた写真のシートを重ねないため） */
  return { open, sheets, label: l.review, showing: visible || arrived.visible };
}
