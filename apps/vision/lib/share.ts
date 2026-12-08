/**
 * ほかのアプリから「共有」→「ひのめ」で受け取った画像（Android だけ。docs/vision-design.md の「共有で受け取る」）。
 * 読むのはネイティブ（modules/vision-nudge の SharedImage）：content:// だけ・自分の provider は読まない・20MB まで・
 * 先頭のバイトが JPEG・PNG・WebP のものだけ。長い辺 1600px の JPEG に描き直し（EXIF は写さない）、アプリのフォルダに置く。
 * モジュールがない（web・古い APK）ときは何も受け取らない
 */
import type { PhotoInput } from './draft';
import { VisionNudge } from './nudgeBridge';
import { keepPhotoFile } from './photo';

export type SharedPhoto = { ok: true; photo: PhotoInput } | { ok: false; reason: string };

/** 受け取った画像があれば、アプリのフォルダに置いて返す。なければ null */
export async function takeSharedPhoto(): Promise<SharedPhoto | null> {
  const take = VisionNudge?.takeSharedImage;
  if (!take) return null;
  try {
    const r = await take();
    if (!r) return null;
    if (!r.uri || !r.width || !r.height) return { ok: false, reason: r.error ?? 'unknown' };
    return { ok: true, photo: keepPhotoFile(r.uri, r.width, r.height) };
  } catch {
    return { ok: false, reason: 'unknown' };
  }
}

/** アプリが開いているときに共有で受け取ったら呼ぶ。止める関数を返す */
export function onSharedPhoto(listener: () => void): () => void {
  const sub = VisionNudge?.addListener?.('onSharedImage', listener);
  return () => sub?.remove();
}

/** 「新しい場面として書く」で書く画面に渡す写真（道の引数では渡さない。リンクから任意のファイルを指せないように） */
let pending: PhotoInput | null = null;
export function handOverSharedPhoto(photo: PhotoInput) { pending = photo; }
export function peekHandedOverPhoto(): PhotoInput | null {
  return pending;
}
export function clearHandedOverPhoto() { pending = null; }
