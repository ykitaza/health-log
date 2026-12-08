import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { Chip } from '@/components/Chip';
import { T } from '@/components/Text';
import type { StepInput } from '@/lib/draft';
import { LaunchableApp, VisionNudge } from '@/lib/nudgeBridge';
import { appLabel, LIMITS, targetFrom, targetText } from '@/lib/steps';
import { colors, radius, space, type } from '@/theme';

/**
 * 小さな一歩の1つ（D2 の「小さな一歩」の枠）。上に一歩の文（Klee）、下に「開く先(任意)」。
 * 開く先を押すと、名前と URL（https）の欄が開く。ネイティブのモジュール（#398）があれば、端末のアプリからも選べる。
 * embedded は、そのためにすることの枠の中に置くとき（枠を持たない）。testPrefix で testID の頭を変える
 */
export function StepEditor({ step, index, onChange, onRemove, embedded, label = '小さな一歩', removeLabel = 'この一歩を外す', testPrefix = 'step' }: {
  step: StepInput; index: number; onChange: (s: StepInput) => void; onRemove: () => void;
  embedded?: boolean; label?: string; removeLabel?: string; testPrefix?: string;
}) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<LaunchableApp[] | null>(null);
  const shown = targetText(step);

  useEffect(() => {
    if (!open || apps || !VisionNudge?.listLaunchableApps) return;
    VisionNudge.listLaunchableApps().then(setApps).catch(() => setApps([]));
  }, [open, apps]);

  const setTarget = (label: string, url: string, pkg: string) => onChange({ ...step, ...targetFrom(label, url, pkg) });

  return (
    <View style={embedded ? null : s.card} testID={`${testPrefix}-editor-${index}`}>
      <TextInput
        accessibilityLabel={embedded ? label : `${label} ${index + 1}`}
        value={step.text} onChangeText={(text) => onChange({ ...step, text })} maxLength={LIMITS.stepText}
        placeholder="5分でできることを一つ" placeholderTextColor={colors.sub}
        style={[type.hand, s.text]} testID={`${testPrefix}-text-${index}`}
      />
      <View style={s.rule} />
      <Pressable accessibilityRole="button" accessibilityLabel="開く先（任意）" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={s.targetRow} testID={`${testPrefix}-target-${index}`}>
        {shown ? (
          <>
            <T variant="note" color={colors.sub}>開く先</T>
            {step.targetPackage ? <AppIcon packageName={step.targetPackage} label={appLabel(step.targetPackage)} size={20} /> : null}
            <T variant="note" numberOfLines={1} style={{ flex: 1 }}>{shown}</T>
          </>
        ) : (
          <T variant="note" color={colors.sub} style={{ flex: 1 }}>＋ 開く先（任意）</T>
        )}
      </Pressable>
      {open && (
        <View style={{ gap: space.s, paddingBottom: space.s }}>
          <TextInput
            accessibilityLabel="開く先の名前" value={step.targetLabel} maxLength={LIMITS.targetLabel}
            onChangeText={(v) => setTarget(v, step.targetUrl, step.targetPackage)}
            placeholder="名前（Zenn のトレンド など）" placeholderTextColor={colors.sub} style={[type.note, s.input]} testID={`${testPrefix}-label-${index}`}
          />
          <TextInput
            accessibilityLabel="開く先の URL" value={step.targetUrl} maxLength={LIMITS.targetUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url"
            onChangeText={(v) => setTarget(step.targetLabel, v, step.targetPackage)}
            placeholder="https://…" placeholderTextColor={colors.sub} style={[type.note, s.input]} testID={`${testPrefix}-url-${index}`}
          />
          {apps && apps.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              {apps.slice(0, 24).map((a) => (
                <Chip key={a.packageName} label={a.label} selected={step.targetPackage === a.packageName}
                  icon={<AppIcon packageName={a.packageName} label={a.label} size={20} />}
                  onPress={() => setTarget(step.targetLabel, step.targetUrl, step.targetPackage === a.packageName ? '' : a.packageName)} />
              ))}
            </View>
          )}
          {step.targetPackage && !apps?.some((a) => a.packageName === step.targetPackage) ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              <AppIcon packageName={step.targetPackage} label={appLabel(step.targetPackage)} size={20} />
              <T variant="note" color={colors.sub}>開くアプリ：{appLabel(step.targetPackage)}</T>
            </View>
          ) : null}
          <Pressable accessibilityRole="button" onPress={onRemove} hitSlop={{ top: 14, bottom: 14 }} style={{ alignSelf: 'flex-start' }} testID={`${testPrefix}-remove-${index}`}>
            <T variant="note" color={colors.sub}>{removeLabel}</T>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, paddingHorizontal: space.l },
  text: { color: colors.ink, minHeight: 48, paddingVertical: space.s, letterSpacing: 0 },
  rule: { height: 1, backgroundColor: colors.line },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48 },
  input: { color: colors.ink, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, minHeight: 48, paddingHorizontal: space.m },
});
