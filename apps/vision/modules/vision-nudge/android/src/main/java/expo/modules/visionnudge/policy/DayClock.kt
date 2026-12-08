package expo.modules.visionnudge.policy

/**
 * 日本時間の日付と時刻（Android に依存しない。minSdk 24 なので java.time は使わない）。
 * 日本時間は夏時間がないので、UTC に 9 時間を足すだけで求める。
 *
 * 日は午前4時で区切る（ことばの apps/words/lib/date.ts の DAY_START_HOUR と同じ。夜中は前の日）。
 * 日の番号（dayIndex）は、1970-01-01 を 0 とした日の数
 */
object DayClock {
  const val DAY_START_HOUR = 4
  private const val HOUR_MS = 3_600_000L
  private const val OFFSET_MS = 9 * HOUR_MS
  const val DAY_MS = 24 * HOUR_MS

  /** その時刻が入る日の番号（午前4時で区切る） */
  fun dayIndex(epochMs: Long): Long = Math.floorDiv(epochMs + OFFSET_MS - DAY_START_HOUR * HOUR_MS, DAY_MS)

  /** 日本時間の時計の分（0〜1439。午前4時の区切りとは関係なく、出さない時間に使う） */
  fun minuteOfDay(epochMs: Long): Int = (Math.floorMod(epochMs + OFFSET_MS, DAY_MS) / 60_000L).toInt()

  /** 日の番号を YYYY-MM-DD に */
  fun dayKey(dayIndex: Long): String {
    // Howard Hinnant の civil_from_days
    val z = dayIndex + 719_468
    val era = Math.floorDiv(z, 146_097L)
    val doe = z - era * 146_097
    val yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val d = doy - (153 * mp + 2) / 5 + 1
    val m = if (mp < 10) mp + 3 else mp - 9
    val y = yoe + era * 400 + (if (m <= 2) 1 else 0)
    return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", y, m, d)
  }

  /** YYYY-MM-DD を日の番号に。形が違えば null */
  fun dayIndexOf(key: String): Long? {
    val m = Regex("""^(\d{4})-(\d{2})-(\d{2})$""").matchEntire(key) ?: return null
    val (ys, ms, ds) = m.destructured
    var y = ys.toLong()
    val mo = ms.toLong()
    val d = ds.toLong()
    if (mo !in 1..12 || d !in 1..31) return null
    // Howard Hinnant の days_from_civil
    if (mo <= 2) y -= 1
    val era = Math.floorDiv(y, 400L)
    val yoe = y - era * 400
    val doy = (153 * (if (mo > 2) mo - 3 else mo + 9) + 2) / 5 + d - 1
    val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    return era * 146_097 + doe - 719_468
  }
}
