import * as fs from 'fs';
import * as path from 'path';
import { imageTypeOf, MAX_URL, photoUrlAllowed, sniffImage } from '../photoUrl';

// サーバー（services/vision の tests/test_shared_testdata.py）・ネイティブ（PhotoUrlTest.kt）と同じケース
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'testdata', 'vision', 'photo_urls.json'), 'utf8')) as {
  max_length: number; cases: { url: string; ok: boolean; note: string }[];
};

describe('届いた写真の URL（photo_urls.json）', () => {
  it('上限の長さがサーバーと同じ', () => expect(data.max_length).toBe(MAX_URL));
  it.each(data.cases.map((c) => [c.note, c]))('%s', (_note, c) => {
    expect(photoUrlAllowed(c.url)).toBe(c.ok);
  });
  it('文字列でないものは断る', () => {
    expect(photoUrlAllowed(null)).toBe(false);
    expect(photoUrlAllowed(42)).toBe(false);
  });
});

describe('画像の形を先頭のバイトで見分ける', () => {
  const bytes = (...b: number[]) => new Uint8Array(b);
  const text = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  it('JPEG・PNG・WebP', () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('png');
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe('webp');
  });
  it('HTML・SVG・GIF・短いものは断る', () => {
    expect(sniffImage(text('<html><body>'))).toBeNull();
    expect(sniffImage(text('<svg xmlns='))).toBeNull();
    expect(sniffImage(text('GIF89a'))).toBeNull();
    expect(sniffImage(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20))).toBeNull();
  });
  it('Content-Type は jpeg・png・webp だけ', () => {
    expect(imageTypeOf('image/jpeg; charset=binary')).toBe('jpeg');
    expect(imageTypeOf('IMAGE/PNG')).toBe('png');
    expect(imageTypeOf('image/webp')).toBe('webp');
    expect(imageTypeOf('image/svg+xml')).toBeNull();
    expect(imageTypeOf('text/html')).toBeNull();
    expect(imageTypeOf(null)).toBeNull();
  });
});
