package expo.modules.visionnudge.policy

/**
 * 出さない時間（日本時間の時計の分。日をまたいでよい）。始まりは含み、終わりは含まない。
 * 始まりと終わりが同じなら、出さない時間なし（null と同じ）にする
 */
data class QuietHours(val startMinute: Int, val endMinute: Int) {
  fun contains(minute: Int): Boolean = when {
    startMinute == endMinute -> false
    startMinute < endMinute -> minute >= startMinute && minute < endMinute
    else -> minute >= startMinute || minute < endMinute
  }

  companion object {
    /** "HH:MM" の組から。どちらかが null か形が違えば null（出さない時間なし） */
    fun parse(start: String?, end: String?): QuietHours? {
      val s = parseHhMm(start) ?: return null
      val e = parseHhMm(end) ?: return null
      return QuietHours(s, e)
    }

    fun parseHhMm(value: String?): Int? {
      val m = Regex("""^(\d{2}):(\d{2})$""").matchEntire(value ?: return null) ?: return null
      val h = m.groupValues[1].toInt()
      val min = m.groupValues[2].toInt()
      if (h !in 0..23 || min !in 0..59) return null
      return h * 60 + min
    }
  }
}
