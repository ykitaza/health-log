/**
 * アプリのアイコン（ネイティブのモジュールの getAppIcon）を読む。同じアプリ・大きさは1回だけ呼び、結果（読めなかった null も）を覚える。
 * モジュールがない（web・iOS・jest・getAppIcon の前の APK）ときは null で、components/AppIcon.tsx が頭文字のタイルを出す
 */
import { VisionNudge, VisionNudgeApi } from './nudgeBridge';
import { KNOWN_APPS } from './steps';

type IconApi = Pick<VisionNudgeApi, 'getAppIcon'> | null;

const pending = new Map<string, Promise<string | null>>();
const loaded = new Map<string, string | null>();
const keyOf = (packageName: string, sizePx: number) => `${packageName}@${sizePx}`;

/** もう読んだアイコン（まだなら undefined）。一覧を描き直したときに、頭文字のタイルを一瞬はさまないため */
export function peekAppIcon(packageName: string, sizePx: number): string | null | undefined {
  return loaded.get(keyOf(packageName, sizePx));
}

/** アイコンの URI（file://）。読めなければ null */
export function loadAppIcon(packageName: string, sizePx: number, api: IconApi = VisionNudge): Promise<string | null> {
  if (!packageName || !api?.getAppIcon) return Promise.resolve(null);
  const key = keyOf(packageName, sizePx);
  const hit = pending.get(key);
  if (hit) return hit;
  const p = api.getAppIcon(packageName, sizePx)
    .then((uri) => (typeof uri === 'string' && uri ? uri : null))
    .catch(() => null)
    .then((uri) => { loaded.set(key, uri); return uri; });
  pending.set(key, p);
  return p;
}

/** 画像を読めなかった（キャッシュのファイルが消えたなど）ときに忘れる。次に呼んだときネイティブが描き直す */
export function forgetAppIcon(packageName: string, sizePx: number) {
  const key = keyOf(packageName, sizePx);
  pending.delete(key);
  loaded.delete(key);
}

/** テスト用 */
export function clearAppIcons() {
  pending.clear();
  loaded.clear();
}

/** 頭文字のタイルの字（「YouTube」→ Y）。名前がなければパッケージ名の最後（com.example.notes → N） */
export function appInitial(label: string, packageName = ''): string {
  const name = label.trim() || KNOWN_APPS[packageName] || packageName.split('.').pop() || '';
  return [...name][0]?.toUpperCase() ?? '';
}
