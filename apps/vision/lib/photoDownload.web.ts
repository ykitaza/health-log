/**
 * 届いた写真の web 版（E2E と開発用）。ブラウザの fetch で読み、ネイティブと同じ決まり（https・Content-Type・先頭のバイト・10MB）で確かめ、
 * 縮めた data URI にする（lib/photo.web.ts）。リダイレクトの先の確かめ・内向きのアドレスの確かめはブラウザに任せる（本番はネイティブ）
 */
import type { PhotoInput } from './draft';
import { savePhoto } from './photo';
import { imageTypeOf, photoUrlAllowed, sniffImage } from './photoUrl';

export type PhotoLoad = { ok: true; photo: PhotoInput } | { ok: false; reason: string };

const MAX_BYTES = 10 * 1024 * 1024;

export async function loadProposalPhoto(url: string): Promise<PhotoLoad> {
  if (!photoUrlAllowed(url)) return { ok: false, reason: 'blocked_url' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return { ok: false, reason: 'http_error' };
    if (!photoUrlAllowed(res.url || url)) return { ok: false, reason: 'blocked_url' };
    const type = imageTypeOf(res.headers.get('content-type'));
    if (!type) return { ok: false, reason: 'not_image' };
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) return { ok: false, reason: 'too_large' };
    const kind = sniffImage(bytes.subarray(0, 16));
    if (!kind) return { ok: false, reason: 'not_image' };
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: `image/${kind}` }));
    try {
      const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = reject;
        img.src = blobUrl;
      });
      return { ok: true, photo: await savePhoto(blobUrl, size.width, size.height) };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}
