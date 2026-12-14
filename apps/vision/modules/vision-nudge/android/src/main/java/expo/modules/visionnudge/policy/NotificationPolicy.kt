package expo.modules.visionnudge.policy

import kotlin.math.roundToLong

/**
 * 通知の設定（端末の中だけに置く）。
 * - morningNotOpened：開かなかった日を朝に知らせる（N1。既定オン）
 * - mondaySummary：月曜に先週のまとめ（N1-月。既定オフ）
 */
data class NotificationPrefs(
  val morningNotOpened: Boolean = true,
  val mondaySummary: Boolean = false,
)

/** 通知に出す文（タイトルと本文。本文が空のときはタイトルだけ出す） */
data class NotificationContent(
  val title: String,
  val body: String,
)

/**
 * 朝の通知（N1）と月曜の先週のまとめ（N1-月）の判定と文（docs/vision-time-close.md の「通知」）。
 * Android に依存しない。
 *
 * - 連続日数（ストリーク）や「N日目」は出さない
 * - 登録アプリを全部開いた日・記録なしの日・1日に2回目は送らない
 * - 朝の通知と月曜のまとめが同じ朝に重なったら1通にまとめる
 */
object NotificationPolicy {
  /** 出さない時間がないときの朝の時刻（7:00） */
  const val DEFAULT_TRIGGER_MINUTE = 7 * 60
  private const val MINUTE_MS = 60_000L
  private const val DAY_START_MINUTE = DayClock.DAY_START_HOUR * 60
  private val WEEKDAYS = listOf("月", "火", "水", "木", "金", "土", "日")
  private val RECORDED_STATES = setOf(DayState.NOT_OPENED, DayState.CLOSED, DayState.OPENED)

  /** 朝の通知を出す日本時間の時計の分（出さない時間の終わり。なければ 7:00） */
  fun triggerMinute(quiet: QuietHours?): Int =
    if (quiet != null && quiet.startMinute != quiet.endMinute) quiet.endMinute else DEFAULT_TRIGGER_MINUTE

  /** dayIndex の日の通知の時刻（エポックのミリ秒）。[startOf(dayIndex), startOf(dayIndex + 1)) の中に入る */
  fun triggerAtMs(dayIndex: Long, quiet: QuietHours?): Long {
    val minute = triggerMinute(quiet)
    val offsetMinutes = if (minute >= DAY_START_MINUTE) minute - DAY_START_MINUTE else minute + 24 * 60 - DAY_START_MINUTE
    return DayClock.startOf(dayIndex) + offsetMinutes * MINUTE_MS
  }

  /** いま通知の時刻を過ぎていて、今日まだ送っていないか */
  fun isDueNow(now: Long, quiet: QuietHours?, lastNotifiedDayIndex: Long?): Boolean {
    val today = DayClock.dayIndex(now)
    if (lastNotifiedDayIndex != null && lastNotifiedDayIndex >= today) return false
    return now >= triggerAtMs(today, quiet)
  }

  /** 次にアラームを置く時刻（今日まだ時刻前かつ未送信なら今日、それ以外は明日） */
  fun nextTriggerAtMs(now: Long, quiet: QuietHours?, lastNotifiedDayIndex: Long?): Long {
    val today = DayClock.dayIndex(now)
    val todayTrigger = triggerAtMs(today, quiet)
    val alreadySentToday = lastNotifiedDayIndex != null && lastNotifiedDayIndex >= today
    return if (!alreadySentToday && now < todayTrigger) todayTrigger else triggerAtMs(today + 1, quiet)
  }

  /**
   * 通知を出すべきなら中身を返す。出さないなら null。
   * appLabels はパッケージ名 → 表示名（なければパッケージ名をそのまま使う）
   */
  fun evaluate(
    log: UsageLog,
    config: NudgeConfig,
    appLabels: Map<String, String>,
    prefs: NotificationPrefs,
    now: Long,
    serviceAlive: Boolean,
    lastNotifiedDayIndex: Long?,
  ): NotificationContent? {
    if (!prefs.morningNotOpened && !prefs.mondaySummary) return null
    if (!isDueNow(now, config.quiet, lastNotifiedDayIndex)) return null

    val today = DayClock.dayIndex(now)
    val morning = if (prefs.morningNotOpened) buildMorning(log, config, appLabels, today, now, serviceAlive) else null
    val monday = if (prefs.mondaySummary && DayClock.weekdayOf(today) == 0) buildMondaySummary(log, now, serviceAlive) else null

    return when {
      morning != null && monday != null -> NotificationContent(title = morning.title, body = monday)
      morning != null -> morning
      monday != null -> NotificationContent(title = "先週のまとめ", body = monday)
      else -> null
    }
  }

  private fun buildMorning(
    log: UsageLog,
    config: NudgeConfig,
    appLabels: Map<String, String>,
    today: Long,
    now: Long,
    serviceAlive: Boolean,
  ): NotificationContent? {
    val yesterday = today - 1
    val notOpenedLabels = config.apps.entries
      .filter { it.value != NudgeMode.OFF }
      .mapNotNull { (pkg, _) ->
        val state = UsageReport.day(log, yesterday, pkg, now, serviceAlive).state
        if (state == DayState.NOT_OPENED) appLabels[pkg]?.takeIf { it.isNotBlank() } ?: pkg else null
      }
    if (notOpenedLabels.isEmpty()) return null

    val title = formatMorningTitle(notOpenedLabels)
    val thisWeek = UsageReport.week(log, null, now, serviceAlive, weekOffset = 0)
    val weekdays = thisWeek.days
      .filter { it.state == DayState.NOT_OPENED }
      .map { WEEKDAYS[DayClock.weekdayOf(it.dayIndex)] }
    val body = if (weekdays.isNotEmpty()) "今週は ${weekdays.joinToString("・")}" else ""
    return NotificationContent(title = title, body = body)
  }

  private fun buildMondaySummary(log: UsageLog, now: Long, serviceAlive: Boolean): String? {
    val lastWeek = UsageReport.week(log, null, now, serviceAlive, weekOffset = -1)
    val lastAvgMs = dailyAverageMs(lastWeek) ?: return null
    val prevWeek = UsageReport.week(log, null, now, serviceAlive, weekOffset = -2)
    val prevAvgMs = dailyAverageMs(prevWeek)

    val line1 = formatWeeklyAvgLine(lastAvgMs, prevAvgMs)
    val notOpenedDays = lastWeek.days.count { it.state == DayState.NOT_OPENED }
    val line2 = "閉じた ${lastWeek.closes}回・開かなかった日 ${notOpenedDays}日"
    return "$line1\n$line2"
  }

  internal fun formatMorningTitle(labels: List<String>): String = when (labels.size) {
    1 -> "きのうは ${labels[0]} を開かなかった"
    2 -> "きのうは ${labels[0]} と ${labels[1]} を開かなかった"
    else -> "きのうは ${labels[0]} と ${labels[1]} ほか${labels.size - 2}つを開かなかった"
  }

  internal fun dailyAverageMs(week: WeekUsage): Double? {
    val recorded = week.days.filter { it.state in RECORDED_STATES }
    if (recorded.isEmpty()) return null
    return recorded.sumOf { it.usedMs }.toDouble() / recorded.size
  }

  internal fun formatWeeklyAvgLine(lastAvgMs: Double, prevAvgMs: Double?): String {
    val avgText = "先週の平均 ${approxDuration(lastAvgMs.toLong())}"
    if (prevAvgMs == null) return avgText
    val diffMin = ((lastAvgMs - prevAvgMs) / MINUTE_MS).roundToLong()
    val diffText = when {
      diffMin == 0L -> "前の週と同じ"
      diffMin < 0L -> "前の週より ${formatDuration(-diffMin * MINUTE_MS)} 少ない"
      else -> "前の週より ${formatDuration(diffMin * MINUTE_MS)} 多い"
    }
    return "$avgText・$diffText"
  }

  internal fun formatDuration(ms: Long): String {
    val minutes = (ms.coerceAtLeast(0L)) / MINUTE_MS
    if (minutes < 1L) return "1分未満"
    val h = minutes / 60L
    val r = minutes % 60L
    return when {
      h == 0L -> "${r}分"
      r == 0L -> "${h}時間"
      else -> "${h}時間${r}分"
    }
  }

  internal fun approxDuration(ms: Long): String =
    if (ms >= MINUTE_MS) "約 ${formatDuration(ms)}" else "1分未満"
}
