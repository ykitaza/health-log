/**
 * 届いた写真の画像の URL の決まり（サーバーの services/vision/vision/domain/photo_url.py と同じ。testdata/vision/photo_urls.json で確かめる）。
 * https だけ・ユーザー情報なし・443 だけ・IP アドレスや内向きの名前のホストは断る。名前を引いた先の IP は、ネイティブが取りに行くときに確かめる。
 * 読んだ画像の形（JPEG・PNG・WebP）を、先頭のバイトで見分ける（Content-Type だけを信じない）
 */
export const MAX_URL = 2000;

const BLOCKED_HOSTS = new Set(['localhost', 'localhost.localdomain', 'ip6-localhost', 'ip6-loopback', 'metadata.google.internal']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp', '.home.arpa', '.localdomain',
  '.test', '.invalid', '.example', '.onion', '.arpa'];
const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const NUMERIC_LABEL = /^(0x[0-9a-f]*|[0-9]+)$/;
const BAD_CHARS = /[\s\x00-\x1f\x7f\\]/;

/** 画像や元のページの URL として受け付けるか */
export function photoUrlAllowed(url: unknown): url is string {
  if (typeof url !== 'string' || !url || url.length > MAX_URL || BAD_CHARS.test(url) || !url.startsWith('https://')) return false;
  const rest = url.slice('https://'.length);
  const authority = rest.split(/[/?#]/, 1)[0];
  if (!authority || authority.includes('@')) return false;
  if (authority.startsWith('[')) return false;
  const colon = authority.lastIndexOf(':');
  let host = authority;
  if (colon >= 0) {
    const port = authority.slice(colon + 1);
    if (port !== '' && port !== '443') return false;
    host = authority.slice(0, colon);
  }
  host = host.toLowerCase().replace(/\.$/, '');
  if (!host || !HOST.test(host)) return false;
  if (NUMERIC_LABEL.test(host.slice(host.lastIndexOf('.') + 1))) return false;
  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return false;
  return true;
}

export type ImageKind = 'jpeg' | 'png' | 'webp';
export const IMAGE_TYPES: Record<string, ImageKind> = { 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };

/** 先頭のバイトで画像の形を見分ける（JPEG・PNG・WebP だけ）。ほかは null */
export function sniffImage(head: Uint8Array): ImageKind | null {
  const at = (i: number, bytes: number[]) => bytes.every((b, j) => head[i + j] === b);
  if (head.length >= 3 && at(0, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (head.length >= 8 && at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (head.length >= 12 && at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'webp';
  return null;
}

/** Content-Type（; charset などは除く）が、受け付ける画像の形か */
export function imageTypeOf(contentType: string | null | undefined): ImageKind | null {
  const t = (contentType ?? '').split(';', 1)[0].trim().toLowerCase();
  return IMAGE_TYPES[t] ?? null;
}
