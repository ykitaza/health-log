import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/** 画面が前にあるか（下の画面のシートが、上に重ねた画面の上に出ないように） */
export function useScreenFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return focused;
}
