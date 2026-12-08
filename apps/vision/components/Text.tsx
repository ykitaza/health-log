import { ReactNode } from 'react';
import { ScrollView, StyleProp, Text, TextProps, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, GUTTER, space, type } from '@/theme';

export type TextVariant = keyof typeof type;

/**
 * 文字。UI は Noto Sans JP、本人の言葉（hand…）は Klee One。
 * 複数行の本人の言葉は字間を足さない（かなの途中で1字だけ落ちる行を避ける。ことばと同じ）
 */
export function T({ variant = 'body', color = colors.ink, style, ...rest }: TextProps & { variant?: TextVariant; color?: string }) {
  return <Text {...rest} style={[type[variant], { color }, style]} />;
}

/** 画面の地（安全な余白とスクロール。左右 20）。footer は下に固定する（主ボタンなど） */
export function Screen({ children, scroll = true, footer, testID, contentStyle }: {
  children: ReactNode; scroll?: boolean; footer?: ReactNode; testID?: string; contentStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView contentContainerStyle={[{ paddingHorizontal: GUTTER, paddingBottom: space.xxl }, contentStyle]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : <View style={[{ flex: 1, paddingHorizontal: GUTTER }, contentStyle]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, paddingTop: insets.top, paddingBottom: insets.bottom }} testID={testID}>
      {body}
      {footer && <View style={{ paddingHorizontal: GUTTER, paddingTop: space.m, paddingBottom: space.l }}>{footer}</View>}
    </View>
  );
}

/** セクションの見出し（13 Medium、補足の色）。right は右に置くもの（「＋ 残す」など） */
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xxl, marginBottom: space.m }}>
      <T variant="section" color={colors.sub} accessibilityRole="header">{title}</T>
      {right}
    </View>
  );
}
