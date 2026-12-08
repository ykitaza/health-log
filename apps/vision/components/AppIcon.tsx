import { useEffect, useState } from 'react';
import { Image, PixelRatio, StyleSheet, Text, View } from 'react-native';
import { appInitial, forgetAppIcon, loadAppIcon, peekAppIcon } from '@/lib/appIcon';
import { colors, fonts } from '@/theme';

/** アイコンの角の丸み（大きさに対して。控えめに） */
const RADIUS_RATIO = 0.22;

/** アプリのアイコンの URI（file://）。読めない・まだのあいだは null */
export function useAppIcon(packageName: string | null | undefined, sizePx: number): string | null {
  const [uri, setUri] = useState<string | null>(() => (packageName ? peekAppIcon(packageName, sizePx) ?? null : null));
  useEffect(() => {
    if (!packageName) { setUri(null); return; }
    let alive = true;
    loadAppIcon(packageName, sizePx).then((u) => { if (alive) setUri(u); });
    return () => { alive = false; };
  }, [packageName, sizePx]);
  return uri;
}

/**
 * アプリのアイコン（出すアプリ・アプリの候補・一歩の開く先のアプリ）。Android ではランチャーのアイコンを、角を少し丸めて出す。
 * 読めない（web・iOS・入っていないアプリ・古い APK）ときは、頭文字の淡いタイル。飾りなので読み上げない（名前は隣の文字が言う）
 */
export function AppIcon({ packageName, label, size = 28, testID }: {
  packageName: string | null | undefined; label: string; size?: number; testID?: string;
}) {
  const px = PixelRatio.getPixelSizeForLayoutSize(size);
  const uri = useAppIcon(packageName, px);
  const [broken, setBroken] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: Math.round(size * RADIUS_RATIO) };

  if (uri && broken !== uri) {
    return (
      <Image source={{ uri }} style={box} accessible={false} testID={testID}
        onError={() => { if (packageName) forgetAppIcon(packageName, px); setBroken(uri); }} />
    );
  }
  const fontSize = Math.round(size * 0.46);
  return (
    <View style={[s.tile, box]} accessible={false} importantForAccessibility="no-hide-descendants" testID={testID}>
      <Text style={[s.letter, { fontSize, lineHeight: Math.round(fontSize * 1.3) }]}>{appInitial(label, packageName ?? '')}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tile: { backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.sansMedium, color: colors.ink },
});
