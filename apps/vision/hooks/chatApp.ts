import { useData } from '@/hooks/data';
import { ChatApp, DEFAULT_CHAT_APP } from '@/lib/chat';

/** 設定の「使う AI」。読み終えるまでは既定（Claude）。設定で変えたら読み直す */
export function useChatApp(): ChatApp {
  const { data } = useData((r) => r.local.chatApp());
  return data ?? DEFAULT_CHAT_APP;
}
