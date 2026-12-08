import { router } from 'expo-router';
import { Button } from '@/components/Button';
import { Screen, T } from '@/components/Text';
import { space } from '@/theme';

export default function NotFoundScreen() {
  return (
    <Screen>
      <T variant="title" style={{ marginTop: space.xxl }}>この画面は見つかりませんでした</T>
      <Button label="一覧へ" variant="secondary" onPress={() => router.replace('/')} style={{ marginTop: space.xl }} />
    </Screen>
  );
}
