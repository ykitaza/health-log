/**
 * 届いた写真（MCP の suggest_photo）の画像を、本人の端末で読む（サーバーは取りに行かない。docs/vision-design.md の「届いた写真」）。
 * 読むのはネイティブ（modules/vision-nudge の ImageFetcher）：https だけ・リダイレクトの先も確かめる・名前を引いた先が内向きなら読まない・
 * Content-Type と先頭のバイトが JPEG・PNG・WebP・10MB・30秒まで。長い辺 1600px の JPEG に描き直し（EXIF は写さない）、アプリのフォルダに置く。
 * ネイティブのモジュールがない APK（古いもの）では読めない（静かに「もう一度」を出すだけ）。web（E2E）は photoDownload.web.ts
 */
import { VisionNudge } from './nudgeBridge';
import type { PhotoInput } from './draft';
import { keepPhotoFile } from './photo';
import { photoUrlAllowed } from './photoUrl';

export type PhotoLoad = { ok: true; photo: PhotoInput } | { ok: false; reason: string };

export async function loadProposalPhoto(url: string): Promise<PhotoLoad> {
  if (!photoUrlAllowed(url)) return { ok: false, reason: 'blocked_url' };
  const download = VisionNudge?.downloadImage;
  if (!download) return { ok: false, reason: 'unsupported' };
  try {
    const r = await download(url);
    if (!r.uri || !r.width || !r.height) return { ok: false, reason: r.error ?? 'unknown' };
    return { ok: true, photo: keepPhotoFile(r.uri, r.width, r.height) };
  } catch {
    return { ok: false, reason: 'unknown' };
  }
}
