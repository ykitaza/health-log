/**
 * クラシック（紙の記録帳）の 3D の体：紙の上のつや消しの体（石膏の像）の値。three.js の場面は components/bodyScene.ts。
 * 値は試作（three r187 で描いて Figma「クラシック（大胆版）」に載せたもの。/private/tmp/claude-501/matte-body/params.md）のまま。
 * 色の混ぜ方も試作と同じく、three.js の Color.lerp と同じ線形の色空間で混ぜる（mixLinear）。
 * このファイルは何も import しない（theme/index.ts と components/bodyScene.ts の両方から読む）
 */
export const MATTE = {
  /** MeshStandardMaterial の粗さ・金属らしさ。面ごとの法線（flatShading）：GLB の法線と面の向きがそろっていないので、なめらかにすると皮膚に黒いしみが出る */
  roughness: 0.85,
  metalness: 0,
  flatShading: true,
  /** 石膏の色（皮膚と、色を付けない筋肉） */
  plaster: '#EAE3D4',
  /** 皮膚を奥へ押す量（m）。皮膚の下 3.5cm までの筋肉が、奥行きの比べで皮膚に勝って色が見える。頭・手・足・関節は皮膚のまま */
  skinPush: 0.035,
  /** 皮膚の不透明度（皮膚だけ半透明。筋肉は不透明のまま、皮膚は筋肉のあとに描く（renderOrder 2、奥行きは書かない））。下の筋肉が淡く透ける */
  skinOpacity: 0.35,
  /** 光（世界の座標。体が回っても光は動かない）。影の地図は使わない */
  hemi: { sky: '#FFFDF7', ground: '#B9AE98', intensity: 2.0 },
  key: { color: '#FFF6E8', intensity: 2.6, position: [-0.9, 4.5, 1.4] as [number, number, number] },
  fill: { color: '#E8EEF5', intensity: 0.9, position: [2.2, 1.2, 1.8] as [number, number, number] },
  /** 部位の量の 0〜5 段の色（0 は石膏。3 と 4 は前と後ろで明るさが近いので 4 を濃くした） */
  volume: ['#EAE3D4', '#CBDBEA', '#A8C5E2', '#86ACD6', '#3A76B4', '#1F63A0'] as readonly string[],
  /**
   * 回復中：藍の一色（#334。橙は筋肉そのものに見えるため）。回復の明るさ k が recoveringMin（回復中の最小。背中の最後の日）のとき淡い藍
   * recoveringLight、1（鍛えた日）のとき濃い藍 recovering。間は線形の色空間で混ぜる。2D の塗り・一覧の印と文字・札も同じ色（紙の上で 4.5:1 以上）。
   * 3D の光の下でも藍に見える（光で明るくなるが色相は変わらない。#334 で three r187 で描いて確かめた）ので、3D 用に色を変えない
   */
  recovering: '#232A62',
  recoveringLight: '#5A62A8',
  recoveringMin: 0.25,
  /** ケガの画面の直せた部位：石膏と緑を半分ずつ（回復マップでは使わない。回復済みは石膏のまま） */
  recovered: '#1E6B47',
  recoveredMix: 0.5,
  /** ケガの部位の塗りと、関節のケガの印の点 */
  injury: '#C2302A',
  /** 関節のケガの印：半径 0.024 の点（奥行きを見ない）と、カメラに向けた紙の色の輪（半径の 1.25〜1.6 倍）。付け根から手前へ 0.06 */
  dot: { r: 0.024, z: 0.06, ring: [1.25, 1.6] as [number, number], ringColor: '#F5F2EA' },
  /** 足元の影：影の地図の代わりに、ぼかした丸を床に置く（0.5 × 0.25 m、右奥へずらす、濃さ 0.14） */
  shadow: { width: 0.5, depth: 0.25, offset: [0.12, -0.06] as [number, number], opacity: 0.14, color: '#1B1916' },
} as const;

const toLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const toSrgb = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** 2 つの色を線形の色空間で混ぜる（three.js の new Color(a).lerp(new Color(b), t) と同じ）。#RRGGBB を返す */
export function mixLinear(a: string, b: string, t: number): string {
  const x = channels(a).map(toLinear), y = channels(b).map(toLinear);
  const k = Math.min(1, Math.max(0, t));
  return `#${x.map((v, i) => Math.round(Math.min(1, Math.max(0, toSrgb(v + (y[i] - v) * k))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** 回復中の色（k は回復の明るさ 0〜1。recoveringMin より小さいときは淡い端） */
export const matteRecovering = (k: number) =>
  mixLinear(MATTE.recoveringLight, MATTE.recovering, (Math.min(1, Math.max(MATTE.recoveringMin, k)) - MATTE.recoveringMin) / (1 - MATTE.recoveringMin));
/** 回復済みの色：石膏のまま（色を付けない。緑は使わない） */
export const MATTE_RECOVERED = MATTE.plaster;
/** ケガの画面の直せた部位の色（石膏と緑を半分ずつ） */
export const MATTE_FIXED = mixLinear(MATTE.plaster, MATTE.recovered, MATTE.recoveredMix);
/** 部位の量の段（0〜5）の色 */
export const matteVolume = (level: number) => MATTE.volume[Math.min(MATTE.volume.length - 1, Math.max(0, Math.round(level)))];

/**
 * スタジアム（#324）のつや消しの体：冷たい明るい灰の体（石膏の代わり）。光も冷たい白にし、地の照り返しを青みの灰にする。
 * 回復中はクラシック（#334）と同じく一色の明るさで混ぜるが、色相はアクセントの紫（淡い端 #5B3DF5 → 濃い端 #2A1A8C。
 * どちらも白と地 #F2F3F7 の上で 4.5:1 以上。肌に見える赤・橙は使わない）。
 * 部位の量は青の 5 段（#324 の見本 a.html）、ケガは危険の赤、関節の印の輪は白、足元の影は墨。ほかの値（粗さ・皮膚の押し出し・印の大きさ）はクラシックのまま。
 * 3D は実機でまだ確かめていない（web は 2D の図）
 */
export const MATTE_STADIUM = {
  ...MATTE,
  plaster: '#E3E6ED',
  hemi: { sky: '#FFFFFF', ground: '#AEB4C2', intensity: 2.0 },
  key: { ...MATTE.key, color: '#FFFFFF' },
  fill: { ...MATTE.fill, color: '#E8EEF5' },
  volume: ['#E3E6ED', '#BFDDF7', '#8CC2EE', '#4E9BDD', '#1F6FBF', '#0B4A8F'] as readonly string[],
  recovering: '#2A1A8C',
  recoveringLight: '#5B3DF5',
  recovered: '#137240',
  injury: '#C62828',
  dot: { ...MATTE.dot, ringColor: '#FFFFFF' },
  shadow: { ...MATTE.shadow, color: '#12131A' },
};

/** つや消しの体の値の形（クラシックの MATTE とスタジアムの MATTE_STADIUM） */
export type MatteSpec = typeof MATTE | typeof MATTE_STADIUM;

/** スタジアムの回復中の色（matteRecovering と同じ混ぜ方で、紫の一色） */
export const stadiumRecovering = (k: number) =>
  mixLinear(
    MATTE_STADIUM.recoveringLight, MATTE_STADIUM.recovering,
    (Math.min(1, Math.max(MATTE_STADIUM.recoveringMin, k)) - MATTE_STADIUM.recoveringMin) / (1 - MATTE_STADIUM.recoveringMin),
  );
/** スタジアムの部位の量の段（0〜5）の色 */
export const stadiumVolume = (level: number) => MATTE_STADIUM.volume[Math.min(MATTE_STADIUM.volume.length - 1, Math.max(0, Math.round(level)))];
/** スタジアムのケガの画面の直せた部位の色（体の灰と緑を半分ずつ） */
export const STADIUM_FIXED = mixLinear(MATTE_STADIUM.plaster, MATTE_STADIUM.recovered, MATTE_STADIUM.recoveredMix);
