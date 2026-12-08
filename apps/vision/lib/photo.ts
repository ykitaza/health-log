/**
 * 写真（端末だけに置く。docs/vision-design.md の「写真の保存と同期」の (A)）。
 * Android の写真の選択ツールで選び（ストレージの権限は要らない）、長い辺 1600px の JPEG に縮めて、アプリのフォルダ（documents/photos）に置く。
 * 元の写真はギャラリーに残る。web（E2E）は lib/photo.web.ts
 */
import { Asset } from 'expo-asset';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type { PhotoInput } from './draft';
import { fitSize } from './photoSize';

/** 縮めてアプリのフォルダに置く */
export async function savePhoto(uri: string, width: number, height: number): Promise<PhotoInput> {
  const size = fitSize(width, height);
  const ctx = ImageManipulator.manipulate(uri);
  if (size.resize) ctx.resize({ width: size.width, height: size.height });
  const image = await ctx.renderAsync();
  const out = await image.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, `${randomUUID()}.jpg`);
  new File(out.uri).move(dest);
  return { uri: dest.uri, width: out.width, height: out.height };
}

/** ギャラリーから1枚選ぶ。やめたら null */
export async function pickPhoto(): Promise<PhotoInput | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  return savePhoto(a.uri, a.width, a.height);
}

/** ネイティブが描き直した画像（キャッシュの JPEG）を、アプリのフォルダ（documents/photos）に移す */
export function keepPhotoFile(uri: string, width: number, height: number): PhotoInput {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, `${randomUUID()}.jpg`);
  new File(uri).move(dest);
  return { uri: dest.uri, width, height };
}

/** もう要らない写真のファイルを消す（見送った届いた写真）。なければ何もしない */
export function deletePhotoFile(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // 消せなくても止めない
  }
}

/** アプリに入れた例の写真（D2ex）を、場面の写真としてアプリのフォルダに写す */
export async function photoFromAsset(module: number): Promise<PhotoInput> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  return savePhoto(asset.localUri ?? asset.uri, asset.width ?? 1600, asset.height ?? 1200);
}
