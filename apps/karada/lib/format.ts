import { fmt1, fmtInt, kgToUnit, trimNumber, WeightUnit } from './units';

/** 「80.0 kg × 8 回」。回数だけなら「20 回」 */
export function formatSetLong(weightKg: number | null, reps: number, unit: WeightUnit): string {
  return weightKg == null ? `${reps} 回` : `${fmt1(kgToUnit(weightKg, unit))} ${unit} × ${reps} 回`;
}

/** 「80kg × 8」。回数だけなら「20回」 */
export function formatSetShort(weightKg: number | null, reps: number, unit: WeightUnit): string {
  return weightKg == null ? `${reps}回` : `${trimNumber(kgToUnit(weightKg, unit))}${unit} × ${reps}`;
}

/** 負荷量（kg）を t で（12.45） */
export function tonnes(volumeKg: number, unit: WeightUnit = 'kg'): string {
  return (kgToUnit(volumeKg, unit) / 1000).toFixed(2);
}

/** 表示の桁（digits、ふだんは小数1桁）に丸めたら 0 になる値か（-0 や -0.04 も含む）。「±0」の判定と、色・矢印を「変わらず」にする判定に使う。増減の「±0」の決まりはここだけ */
export function isFlat(n: number, digits = 1): boolean {
  return Math.round(Math.abs(n) * 10 ** digits) === 0;
}

/** 増減を符号つきで（+1.6、−0.8、±0。マイナスは全角の「−」。表示の桁 digits（ふだんは小数1桁、0 なら整数）で 0 になる値は ±0） */
export function formatSigned(n: number, digits = 1): string {
  if (isFlat(n, digits)) return '±0';
  const abs = Math.abs(n);
  const text = digits === 0 ? fmtInt(abs) : digits === 1 ? fmt1(abs) : abs.toFixed(digits);
  return `${n > 0 ? '+' : '−'}${text}`;
}
