import { View } from 'react-native';
import { BottomSheet } from '@/components/BottomSheet';
import { Chip } from '@/components/Chip';
import { T } from '@/components/Text';
import { CHAT_APP_NAMES, CHAT_APPS, ChatApp } from '@/lib/chat';
import { colors, space } from '@/theme';

/** 設定（E）の「使う AI」を選ぶシート。選んだ AI で、考える（D4c）・見直す（D4）のアプリを開く */
export function ChatAppSheet({ visible, current, onClose, onChoose }: {
  visible: boolean; current: ChatApp; onClose: () => void; onChoose: (app: ChatApp) => void;
}) {
  return (
    <BottomSheet visible={visible} title="使う AI" onClose={onClose} testID="chat-app-sheet">
      <T variant="note" color={colors.sub}>「考える」「見直す」で開くアプリです。選んだ AI にも、コネクタの登録が要ります</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.l, marginBottom: space.l }}>
        {CHAT_APPS.map((a) => (
          <Chip key={a} label={CHAT_APP_NAMES[a]} selected={current === a} onPress={() => onChoose(a)} testID={`chat-app-${a}`} />
        ))}
      </View>
    </BottomSheet>
  );
}

/** コネクタの登録のしかた（設定の「コネクタ」の説明） */
export const CONNECTOR_NOTE: Record<ChatApp, string> = {
  claude: 'Claude アプリのカスタムコネクタに、この URL を登録します（KARADA・ことばと同じ1つのコネクタ。足していれば足し直さなくてよい）',
  chatgpt: 'ChatGPT は web（chatgpt.com）の設定で、この URL のアプリ（カスタムの MCP）を作り、認証に OAuth を選びます（KARADA・ことばと同じ1つのコネクタ）',
};
