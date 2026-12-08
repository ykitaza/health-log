/**
 * 写真の web 版（E2E と開発用）。web にはアプリのフォルダがないので、選んだ写真を縮めた data URI と、例の写真の URL をそのまま持つ
 */
import { Asset } from 'expo-asset';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type { PhotoInput } from './draft';
import { fitSize } from './photoSize';

export async function savePhoto(uri: string, width: number, height: number): Promise<PhotoInput> {
  const size = fitSize(width, height);
  const ctx = ImageManipulator.manipulate(uri);
  if (size.resize) ctx.resize({ width: size.width, height: size.height });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
  return { uri: out.base64 ? `data:image/jpeg;base64,${out.base64}` : out.uri, width: out.width, height: out.height };
}

export async function pickPhoto(): Promise<PhotoInput | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  return savePhoto(a.uri, a.width, a.height);
}

/** web にはアプリのフォルダがないので、そのまま返す */
export function keepPhotoFile(uri: string, width: number, height: number): PhotoInput {
  return { uri, width, height };
}

export function deletePhotoFile(_uri: string) {}

export async function photoFromAsset(module: number): Promise<PhotoInput> {
  const asset = Asset.fromModule(module);
  return { uri: asset.uri, width: asset.width ?? 1600, height: asset.height ?? 1200 };
}
