package expo.modules.visionnudge.policy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 朝の通知（N1）と月曜の先週のまとめ（N1-月）の判定と文（NotificationPolicy）。時刻は日本時間 */
class NotificationPolicyTest {
  private val yt = "com.google.android.youtube"
  private val x = "com.twitter.android"
  private val ig = "com.instagram.android"
  private val tt = "com.zhiliaoapp.musically"
  private val min = 60_000L
  private val labels = mapOf(yt to "YouTube", x to "X", ig to "Instagram", tt to "TikTok")
  private val quiet = QuietHours(23 * 60, 7 * 60)

  private fun at(iso: String): Long = Testdata.epochMs("$iso+09:00")
  private fun day(iso: String): Long = DayClock.dayIndexOf(iso)!!

  private fun configOf(vararg pairs: Pair<String, NudgeMode>, q: QuietHours? = quiet): NudgeConfig =
    NudgeConfig(linkedMapOf(*pairs), q)

  /** 11/15 からずっと見守りが動いている記録 */
  private fun connected(): UsageLog = UsageRecorder.onConnected(UsageLog(), at("2026-11-15T12:00:00"))

  /** 指定日時に pkg を minutes 分だけ開いて離れた記録を足す */
  private fun watch(log: UsageLog, pkg: String, startIso: String, minutes: Long, closeCount: Int = 0): UsageLog {
    val start = at(startIso)
    var l = UsageRecorder.onWatching(log, pkg, start)
    repeat(closeCount) { l = UsageRecorder.onClose(l, pkg, start + min) }
    return UsageRecorder.onWatching(l, null, start + minutes * min)
  }

  @Test
  fun morningNotOpenedSingleAppAndThisWeekWeekdays() {
    // 2026-12-07 が月曜。月(12/7)・金(12/11)は開かなかった。火・水・木は開いた。土(12/12)の朝 7:00
    var log = connected()
    log = watch(log, yt, "2026-12-08T10:00:00", 30)
    log = watch(log, yt, "2026-12-09T10:00:00", 30)
    log = watch(log, yt, "2026-12-10T10:00:00", 30)
    val now = at("2026-12-12T07:00:00")
    val config = configOf(yt to NudgeMode.OPEN_AND_EVERY_WATCH)

    val content = NotificationPolicy.evaluate(log, config, labels, NotificationPrefs(), now, true, null)
    assertNotNull(content)
    assertEquals("きのうは YouTube を開かなかった", content!!.title)
    assertEquals("今週は 月・金", content.body)
    assertFalse(content.body.contains("日目"))
    assertFalse(content.body.contains("連続"))
  }

  @Test
  fun morningNotOpenedTwoAndThreePlusApps() {
    val log = connected()
    val now = at("2026-12-08T07:00:00") // 火曜（月曜は全アプリ開かなかった）

    val two = NotificationPolicy.evaluate(
      log,
      configOf(yt to NudgeMode.FIRST_OF_DAY, x to NudgeMode.OPEN_AND_EVERY_WATCH, ig to NudgeMode.OFF),
      labels,
      NotificationPrefs(),
      now,
      true,
      null,
    )!!
    assertEquals("きのうは YouTube と X を開かなかった", two.title)
    assertEquals("今週は 月", two.body)

    val three = NotificationPolicy.evaluate(
      log,
      configOf(yt to NudgeMode.FIRST_OF_DAY, x to NudgeMode.FIRST_OF_DAY, ig to NudgeMode.FIRST_OF_DAY),
      labels,
      NotificationPrefs(),
      now,
      true,
      null,
    )!!
    assertEquals("きのうは YouTube と X ほか1つを開かなかった", three.title)

    val four = NotificationPolicy.evaluate(
      log,
      configOf(yt to NudgeMode.FIRST_OF_DAY, x to NudgeMode.FIRST_OF_DAY, ig to NudgeMode.FIRST_OF_DAY, tt to NudgeMode.FIRST_OF_DAY),
      labels,
      NotificationPrefs(),
      now,
      true,
      null,
    )!!
    assertEquals("きのうは YouTube と X ほか2つを開かなかった", four.title)
  }

  @Test
  fun morningNotOpenedPartialAppOmitsThisWeekWhenOtherAppOpened() {
    // 月曜(12/7)に X だけ開き、YouTube は開かなかった → 火曜朝に YouTube だけ知らせるが、今週の全アプリ開かなかった日は空
    var log = connected()
    log = watch(log, x, "2026-12-07T18:00:00", 15)
    val now = at("2026-12-08T07:00:00")
    val config = configOf(yt to NudgeMode.FIRST_OF_DAY, x to NudgeMode.FIRST_OF_DAY)

    val content = NotificationPolicy.evaluate(log, config, labels, NotificationPrefs(), now, true, null)!!
    assertEquals("きのうは YouTube を開かなかった", content.title)
    assertEquals("", content.body)
  }

  @Test
  fun morningNotSentWhenAllOpenedOrNoRecordOrAlreadyNotified() {
    val config = configOf(yt to NudgeMode.FIRST_OF_DAY, x to NudgeMode.FIRST_OF_DAY)
    val now = at("2026-12-08T07:00:00")

    // 全登録アプリを開いた日 → 送らない
    var allOpened = connected()
    allOpened = watch(allOpened, yt, "2026-12-07T10:00:00", 10)
    allOpened = watch(allOpened, x, "2026-12-07T11:00:00", 10)
    assertNull(NotificationPolicy.evaluate(allOpened, config, labels, NotificationPrefs(), now, true, null))

    // 記録なし（見守りがきのう途中で切れた） → 送らない
    val noRecord = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T12:00:00"))
    assertNull(NotificationPolicy.evaluate(noRecord, config, labels, NotificationPrefs(), now, true, null))

    // 今日すでに送った → 送らない
    val clean = connected()
    assertNull(NotificationPolicy.evaluate(clean, config, labels, NotificationPrefs(), now, true, day("2026-12-08")))

    // 両方オフ → 送らない
    assertNull(NotificationPolicy.evaluate(clean, config, labels, NotificationPrefs(false, false), now, true, null))
  }

  @Test
  fun morningOnMondayWithoutSummaryOmitsThisWeekLine() {
    // 月曜(12/14)の朝：きのう(日曜 12/13)は開かなかったが、今週はまだ月曜が始まったばかりなので「今週は ...」は出さない
    val log = connected()
    val now = at("2026-12-14T07:00:00")
    val config = configOf(yt to NudgeMode.FIRST_OF_DAY)

    val content = NotificationPolicy.evaluate(log, config, labels, NotificationPrefs(morningNotOpened = true, mondaySummary = false), now, true, null)!!
    assertEquals("きのうは YouTube を開かなかった", content.title)
    assertEquals("", content.body)
  }

  @Test
  fun mondaySummaryOnlyWithLessMoreSameAndNoPrevWeek() {
    // 2026-12-14 は月曜。先週は 12/7〜12/13、前の週は 11/30〜12/6
    val config = configOf(yt to NudgeMode.FIRST_OF_DAY)
    val mondayMorning = at("2026-12-14T07:00:00")
    val prefs = NotificationPrefs(morningNotOpened = false, mondaySummary = true)

    // 先週：月〜金は 60分ずつ（計 300分、閉じた計 12回）、土・日は開かなかった（2日）→ 7日平均 約 42分（300/7=42.85 → floor=42分）
    // 分かりやすく先週 7日間で計 336分（平均ちょうど 48分）、前の週 7日間で計 420分（平均ちょうど 60分）→ 12分 少ない
    var log = connected()
    // 前の週（11/30〜12/6）：毎日 60分
    for (d in 0..6) {
      val date = DayClock.dayKey(day("2026-11-30") + d)
      log = watch(log, yt, "${date}T10:00:00", 60)
    }
    // 先週（12/7〜12/13）：5日間で計 336分（70, 70, 70, 70, 56）、2日は開かなかった、閉じた計 12回
    val lastMins = listOf(70L, 70L, 70L, 70L, 56L)
    val closes = listOf(3, 3, 2, 2, 2)
    for (i in lastMins.indices) {
      val date = DayClock.dayKey(day("2026-12-07") + i)
      log = watch(log, yt, "${date}T10:00:00", lastMins[i], closeCount = closes[i])
    }

    val less = NotificationPolicy.evaluate(log, config, labels, prefs, mondayMorning, true, null)!!
    assertEquals("先週のまとめ", less.title)
    assertEquals("先週の平均 約 48分・前の週より 12分 少ない\n閉じた 12回・開かなかった日 2日", less.body)

    // 火曜には月曜まとめは出ない
    assertNull(NotificationPolicy.evaluate(log, config, labels, prefs, at("2026-12-15T07:00:00"), true, null))

    // 前の週の記録がない場合（12/7 の 3:00 から見守り開始）
    var noPrev = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    for (i in lastMins.indices) {
      val date = DayClock.dayKey(day("2026-12-07") + i)
      noPrev = watch(noPrev, yt, "${date}T10:00:00", lastMins[i], closeCount = closes[i])
    }
    val onlyLast = NotificationPolicy.evaluate(noPrev, config, labels, prefs, mondayMorning, true, null)!!
    assertEquals("先週の平均 約 48分\n閉じた 12回・開かなかった日 2日", onlyLast.body)

    // 先週の記録が1日もない場合は出さない
    val emptyLog = UsageRecorder.onConnected(UsageLog(), at("2026-12-14T05:00:00"))
    assertNull(NotificationPolicy.evaluate(emptyLog, config, labels, prefs, mondayMorning, true, null))
  }

  @Test
  fun weeklyAvgLineFormatsMoreSameAndHours() {
    assertEquals("先週の平均 約 1時間12分・前の週より 12分 多い", NotificationPolicy.formatWeeklyAvgLine(72.0 * min, 60.0 * min))
    assertEquals("先週の平均 約 48分・前の週と同じ", NotificationPolicy.formatWeeklyAvgLine(48.0 * min, 48.0 * min))
    assertEquals("先週の平均 1分未満・前の週より 15分 少ない", NotificationPolicy.formatWeeklyAvgLine(0.0, 15.0 * min))
    assertEquals("先週の平均 約 2時間", NotificationPolicy.formatWeeklyAvgLine(120.0 * min, null))
  }

  @Test
  fun mondayCombinesMorningNotOpenedAndWeeklySummaryIntoOneNotification() {
    // 2026-12-14（月）朝：きのう(12/13 日)は YouTube を開かなかった ＋ 月曜まとめもオン → 1通にまとめる
    var log = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    // 月〜土は 56分ずつ（計 336分、7日平均 48分）、日曜は開かなかった
    for (d in 0..5) {
      val date = DayClock.dayKey(day("2026-12-07") + d)
      log = watch(log, yt, "${date}T10:00:00", 56, closeCount = 1)
    }
    val config = configOf(yt to NudgeMode.FIRST_OF_DAY)
    val prefs = NotificationPrefs(morningNotOpened = true, mondaySummary = true)

    val combined = NotificationPolicy.evaluate(log, config, labels, prefs, at("2026-12-14T07:00:00"), true, null)!!
    assertEquals("きのうは YouTube を開かなかった", combined.title)
    assertEquals("先週の平均 約 48分\n閉じた 6回・開かなかった日 1日", combined.body)
  }

  @Test
  fun triggerTimeAndNextScheduleRespectQuietHoursAndLastNotifiedDay() {
    val q730 = QuietHours(23 * 60, 7 * 60 + 30)
    // 出さない時間の終わり 7:30、なければ 7:00
    assertEquals(7 * 60 + 30, NotificationPolicy.triggerMinute(q730))
    assertEquals(7 * 60, NotificationPolicy.triggerMinute(null))
    assertEquals(7 * 60, NotificationPolicy.triggerMinute(QuietHours(60, 60)))

    val before = at("2026-12-08T07:29:59")
    val exact = at("2026-12-08T07:30:00")
    val after = at("2026-12-08T08:00:00")
    val today = day("2026-12-08")

    assertFalse(NotificationPolicy.isDueNow(before, q730, null))
    assertTrue(NotificationPolicy.isDueNow(exact, q730, null))
    assertTrue(NotificationPolicy.isDueNow(after, q730, null))
    assertFalse(NotificationPolicy.isDueNow(after, q730, today))

    // 7:29 なら今日の 7:30、7:30 以降は明日の 7:30、今日送信済みなら 7:29 でも明日の 7:30
    assertEquals(at("2026-12-08T07:30:00"), NotificationPolicy.nextTriggerAtMs(before, q730, null))
    assertEquals(at("2026-12-09T07:30:00"), NotificationPolicy.nextTriggerAtMs(exact, q730, null))
    assertEquals(at("2026-12-09T07:30:00"), NotificationPolicy.nextTriggerAtMs(before, q730, today))

    // 出さない時間の終わりが午前4時より前（例 02:00）でも、その日の区間内（翌暦日の 02:00）になる
    val earlyEnd = QuietHours(22 * 60, 2 * 60)
    assertEquals(at("2026-12-09T02:00:00"), NotificationPolicy.triggerAtMs(today, earlyEnd))
  }
}
