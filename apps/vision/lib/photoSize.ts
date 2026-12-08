/** 写真を縮める大きさ（長い辺 1600px。docs/vision-design.md の「写真の保存と同期」） */
export const MAX_EDGE = 1600;

/** 長い辺を max に収めた大きさ。もとから小さければそのまま（resize が false） */
export function fitSize(width: number, height: number, max = MAX_EDGE): { width: number; height: number; resize: boolean } {
  const long = Math.max(width, height);
  if (!(long > max)) return { width: Math.round(width), height: Math.round(height), resize: false };
  const k = max / long;
  return { width: Math.round(width * k), height: Math.round(height * k), resize: true };
}
