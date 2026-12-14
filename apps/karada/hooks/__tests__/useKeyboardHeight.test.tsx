import { act } from 'react';
import { Keyboard, Platform } from 'react-native';
import { createRoot } from 'test-renderer';
import { useKeyboardHeight } from '../useKeyboardHeight';

function Probe() {
  const { keyboardHeight, keyboardVisible } = useKeyboardHeight();
  return `${keyboardHeight}:${keyboardVisible}`;
}

describe('useKeyboardHeight', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    jest.restoreAllMocks();
  });

  test('iOS: keyboardWillShow / keyboardWillHide に反応し、アンマウント時に解除する', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const listeners = new Map<string, (e: unknown) => void>();
    const removes: jest.Mock[] = [];
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, cb) => {
      listeners.set(event, cb as (e: unknown) => void);
      const remove = jest.fn();
      removes.push(remove);
      return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
    });

    const root = createRoot();
    const state = () => String(root.container.children[0]);

    await act(async () => root.render(<Probe />));
    expect(state()).toBe('0:false');
    expect(Array.from(listeners.keys())).toEqual(['keyboardWillShow', 'keyboardWillHide']);

    await act(async () => {
      listeners.get('keyboardWillShow')?.({ endCoordinates: { height: 312 } });
    });
    expect(state()).toBe('312:true');

    await act(async () => {
      listeners.get('keyboardWillHide')?.({});
    });
    expect(state()).toBe('0:false');

    await act(async () => root.unmount());
    expect(removes).toHaveLength(2);
    for (const r of removes) expect(r).toHaveBeenCalledTimes(1);
  });

  test('Android: keyboardDidShow / keyboardDidHide に反応し、アンマウント時に解除する', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const listeners = new Map<string, (e: unknown) => void>();
    const removes: jest.Mock[] = [];
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, cb) => {
      listeners.set(event, cb as (e: unknown) => void);
      const remove = jest.fn();
      removes.push(remove);
      return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
    });

    const root = createRoot();
    const state = () => String(root.container.children[0]);

    await act(async () => root.render(<Probe />));
    expect(state()).toBe('0:false');
    expect(Array.from(listeners.keys())).toEqual(['keyboardDidShow', 'keyboardDidHide']);

    await act(async () => {
      listeners.get('keyboardDidShow')?.({ endCoordinates: { height: 280 } });
    });
    expect(state()).toBe('280:true');

    await act(async () => {
      listeners.get('keyboardDidHide')?.({});
    });
    expect(state()).toBe('0:false');

    await act(async () => root.unmount());
    expect(removes).toHaveLength(2);
    for (const r of removes) expect(r).toHaveBeenCalledTimes(1);
  });

  test('web: リスナーを張らず常に 0 / false を返す', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const spy = jest.spyOn(Keyboard, 'addListener');

    const root = createRoot();
    const state = () => String(root.container.children[0]);

    await act(async () => root.render(<Probe />));
    expect(state()).toBe('0:false');
    expect(spy).not.toHaveBeenCalled();

    await act(async () => root.unmount());
  });
});
