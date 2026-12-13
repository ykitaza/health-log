package expo.modules.visionnudge.policy

/** 1日の状態（週の輪の列。docs/vision-design.md と設計メモ v8 の「週は、曜日ごとの小さな輪の列」） */
enum class DayState(val wire: String) {
  /** 開かなかった（その日ずっと見守りが動いていて、登録アプリを1回も開かなかった。過ぎた日だけ） */
  NOT_OPENED("not_opened"),
  /** 閉じた（閉じた回数が1回以上） */
  CLOSED("closed"),
  /** 開いたが閉じなかった */
  OPENED("opened"),
  /** 記録なし（見守りが止まっていたことがあり、開かなかったとは言えない） */
  NO_RECORD("no_record"),
  /** まだ（先の日。今日は開くまで） */
  PENDING("pending"),
}

data class DayUsage(
  val dayIndex: Long,
  val state: DayState,
  val opens: Int,
  val closes: Int,
  val usedMs: Long,
)

data class WeekUsage(val startDay: Long, val days: List<DayUsage>) {
  val closes: Int get() = days.sumOf { it.closes }
  val usedMs: Long get() = days.sumOf { it.usedMs }
}

/** 「〜ぶり」の起点 */
enum class SinceKind(val wire: String) {
  /** このアプリから最後に離れた時刻 */
  LEFT("left"),
  /** 今日の出さない時間の終わり */
  QUIET_END("quiet_end"),
  /** 今日の始まり（午前4時。出さない時間がないとき） */
  DAY_START("day_start"),
}

data class Since(val ms: Long, val from: Long, val kind: SinceKind)

/** 今日の残り（出さない時間の始まりまで。なければ 24:00 まで）。endMinute は日本時間の時計の分（24:00 は 1440） */
data class Remaining(val ms: Long, val endMinute: Int)

data class TodayUsage(
  val dayIndex: Long,
  /** このアプリで今日使った時間（見ている途中の分も入れる） */
  val usedMs: Long,
  /** このアプリを今日開いた回数（今入っている分も入れる） */
  val opens: Int,
  /** このアプリで今日閉じた回数 */
  val closes: Int,
  /** 登録アプリをまたいだ今日の閉じた回数 */
  val closesAllApps: Int,
  /** このアプリから最後に離れた時刻（残している日の中で） */
  val lastLeftAt: Long?,
  /** 〜ぶり（30分未満・起点から見守りが止まっていたことがあるときは null） */
  val since: Since?,
  val remaining: Remaining,
  /** このアプリのきのうの状態 */
  val yesterday: DayState,
  /** いま見続けている時間（ミリ秒。このアプリを見ていなければ 0） */
  val sessionMs: Long = 0L,
)

/** 記録の読み方（Android に依存しない）。今日のひとつ・閉じた瞬間・週のふりかえりが読む */
object UsageReport {
  /** 「〜ぶり」を出す下限 */
  const val SINCE_MIN_MS = 30 * 60_000L
  private const val MINUTE_MS = 60_000L

  /**
   * 日 D を「開かなかった」と言えるか：1つの生存の記録が D の午前4時から D+1 の午前4時までを途切れずに覆う
   * （D の間に onServiceConnected が起きていない）。日の途中で止まっていた時間があれば言わない。
   * serviceAlive が true なら、最後の生存の記録は now まで続いているとみなす
   */
  fun covered(log: UsageLog, from: Long, to: Long, now: Long = 0L, serviceAlive: Boolean = false): Boolean =
    log.alive.withIndex().any { (i, span) ->
      val end = if (serviceAlive && i == log.alive.lastIndex) maxOf(span.lastSeenAt, now) else span.lastSeenAt
      span.startedAt <= from && end >= to
    }

  /**
   * 1日の記録。pkg が null なら登録アプリをまたいだ合計。
   * serviceAlive は今サービスがつながっているか（見ている途中の時間を now まで数えるか、最後に動いていた時刻で切るか）
   */
  fun day(log: UsageLog, dayIndex: Long, pkg: String?, now: Long, serviceAlive: Boolean): DayUsage {
    val apps = (log.days[dayIndex] ?: emptyMap()).filterKeys { pkg == null || it == pkg }.values
    val opens = apps.sumOf { it.opens }
    val closes = apps.sumOf { it.closes }
    val used = apps.sumOf { it.usedMs } + liveMs(log, dayIndex, pkg, now, serviceAlive)
    val today = DayClock.dayIndex(now)
    val state = when {
      dayIndex > today -> DayState.PENDING
      closes > 0 -> DayState.CLOSED
      opens > 0 || used > 0 -> DayState.OPENED
      dayIndex == today -> DayState.PENDING
      covered(log, DayClock.startOf(dayIndex), DayClock.startOf(dayIndex + 1), now, serviceAlive) -> DayState.NOT_OPENED
      else -> DayState.NO_RECORD
    }
    return DayUsage(dayIndex, state, opens, closes, used)
  }

  /** 週（月曜の午前4時から）。weekOffset は 0 が今週、-1 が先週 */
  fun week(log: UsageLog, pkg: String?, now: Long, serviceAlive: Boolean, weekOffset: Int = 0): WeekUsage {
    val start = DayClock.weekStartOf(DayClock.dayIndex(now)) + weekOffset * 7L
    return WeekUsage(start, (0 until 7).map { day(log, start + it, pkg, now, serviceAlive) })
  }

  fun today(log: UsageLog, pkg: String, now: Long, quiet: QuietHours?, serviceAlive: Boolean): TodayUsage {
    val todayIndex = DayClock.dayIndex(now)
    val d = day(log, todayIndex, pkg, now, serviceAlive)
    val all = day(log, todayIndex, null, now, serviceAlive)
    val lastLeft = log.days.values.mapNotNull { it[pkg]?.lastLeftAt }.maxOrNull()
    val sessionMs = log.open?.takeIf { it.pkg == pkg }?.let { open ->
      val end = if (serviceAlive) now else maxOf(open.startedAt, log.alive.lastOrNull()?.lastSeenAt ?: open.startedAt)
      (end - open.startedAt).coerceAtLeast(0L)
    } ?: 0L
    return TodayUsage(
      dayIndex = todayIndex,
      usedMs = d.usedMs,
      opens = d.opens,
      closes = d.closes,
      closesAllApps = all.closes,
      lastLeftAt = lastLeft,
      since = since(log, pkg, now, quiet, serviceAlive),
      remaining = remaining(now, quiet),
      yesterday = day(log, todayIndex - 1, pkg, now, serviceAlive).state,
      sessionMs = sessionMs,
    )
  }

  /**
   * 〜ぶり：起点 = max(このアプリから最後に離れた時刻, 今日の出さない時間の終わり（なければ今日の午前4時))。
   * 測るのは、起点から このアプリに入った時刻（見ていなければ今）まで。
   * 寝ている時間で毎朝「9時間ぶり」と膨らまないよう、出さない時間の終わりと比べる。
   * 30分未満、または起点から基準時刻（入った時刻・見ていなければ今）までに見守りが止まっていたことがあるときは null
   */
  fun since(log: UsageLog, pkg: String, now: Long, quiet: QuietHours?, serviceAlive: Boolean): Since? {
    val ref = log.open?.takeIf { it.pkg == pkg }?.startedAt ?: now
    val base = if (quiet != null && quiet.startMinute != quiet.endMinute) latestAtMinute(ref, quiet.endMinute) else DayClock.startOf(DayClock.dayIndex(ref))
    val baseKind = if (quiet != null && quiet.startMinute != quiet.endMinute) SinceKind.QUIET_END else SinceKind.DAY_START
    val lastLeft = log.days.values.mapNotNull { it[pkg]?.lastLeftAt }.filter { it <= ref }.maxOrNull()
    val (from, kind) = if (lastLeft != null && lastLeft >= base) lastLeft to SinceKind.LEFT else base to baseKind
    val ms = ref - from
    if (ms < SINCE_MIN_MS) return null
    val span = log.alive.lastOrNull() ?: return null
    val spanEnd = if (serviceAlive) maxOf(span.lastSeenAt, now) else span.lastSeenAt
    if (span.startedAt > from || spanEnd < ref) return null
    return Since(ms, from, kind)
  }

  /**
   * 今日の残り：出さない時間の始まり（次に来るもの）まで。出さない時間がなければ 24:00 まで。
   * 出さない時間の中では 0（今日のひとつは出ない）
   */
  fun remaining(now: Long, quiet: QuietHours?): Remaining {
    val midnight = DayClock.midnightOf(now)
    if (quiet == null || quiet.startMinute == quiet.endMinute) return Remaining(midnight + DayClock.DAY_MS - now, 24 * 60)
    if (quiet.contains(DayClock.minuteOfDay(now))) return Remaining(0L, quiet.startMinute)
    var end = midnight + quiet.startMinute * MINUTE_MS
    if (end <= now) end += DayClock.DAY_MS
    return Remaining(end - now, quiet.startMinute)
  }

  /** 今の見ている途中のうち、その日に入る分 */
  private fun liveMs(log: UsageLog, dayIndex: Long, pkg: String?, now: Long, serviceAlive: Boolean): Long {
    val open = log.open ?: return 0L
    if (pkg != null && open.pkg != pkg) return 0L
    val end = if (serviceAlive) now else maxOf(open.startedAt, log.alive.lastOrNull()?.lastSeenAt ?: open.startedAt)
    val from = maxOf(open.startedAt, DayClock.startOf(dayIndex))
    val to = minOf(end, DayClock.startOf(dayIndex + 1))
    return (to - from).coerceAtLeast(0L)
  }

  /** ref 以前で、日本時間の時計が minute になった最後の時刻 */
  private fun latestAtMinute(ref: Long, minute: Int): Long {
    var t = DayClock.midnightOf(ref) + minute * MINUTE_MS
    if (t > ref) t -= DayClock.DAY_MS
    return t
  }
}
