import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

export type KeyboardState = {
  /** 現在表示されているキーボードの高さ（dp）。閉じているときや web では 0 */
  keyboardHeight: number;
  /** キーボードが表示中かどうか（web では常に false） */
  keyboardVisible: boolean;
};

/**
 * キーボードの表示状態と高さを追うフック。
 * iOS は keyboardWillShow / keyboardWillHide、Android は keyboardDidShow / keyboardDidHide を購読し、
 * web（E2E 等）ではリスナーを張らず常に { keyboardHeight: 0, keyboardVisible: false } を返す。
 */
export function useKeyboardHeight(): KeyboardState {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0;
      setKeyboardHeight(h > 0 ? h : 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return { keyboardHeight, keyboardVisible: keyboardHeight > 0 };
}
