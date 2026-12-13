package expo.modules.visionnudge.policy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 1日×登録アプリの記録（UsageRecorder）と読み方（UsageReport）。時刻は日本時間 */
class UsageTest {
  private val yt = "com.google.android.youtube"
  private val x = "com.twitter.android"
  private val min = 60_000L
  private val quiet = QuietHours(23 * 60, 7 * 60)

  private fun at(iso: String): Long = Testdata.epochMs(iso + "+09:00")
  private fun day(iso: String): Long = DayClock.dayIndexOf(iso)!!

  /** 11/20 から見守りが動いている記録 */
  private fun connected(): UsageLog = UsageRecorder.onConnected(UsageLog(), at("2026-11-20T12:00:00"))

  @Test
  fun dayBoundaryAndWeekStart() {
    assertEquals(day("2026-11-30"), DayClock.dayIndex(at("2026-12-01T03:59:59")))
    assertEquals(day("2026-12-01"), DayClock.dayIndex(at("2026-12-01T04:00:00")))
    assertEquals(at("2026-12-01T04:00:00"), DayClock.startOf(day("2026-12-01")))
    assertEquals(at("2026-12-01T00:00:00"), DayClock.midnightOf(at("2026-12-01T15:30:00")))
    // 2026-12-07 は月曜
    assertEquals(day("2026-12-07"), DayClock.weekStartOf(day("2026-12-10")))
    assertEquals(day("2026-12-07"), DayClock.weekStartOf(day("2026-12-07")))
    assertEquals(day("2026-11-30"), DayClock.weekStartOf(day("2026-12-06")))
    assertEquals(0, DayClock.weekdayOf(day("2026-12-07")))
    assertEquals(6, DayClock.weekdayOf(day("2026-12-13")))
  }

  @Test
  fun opensUsedTimeAndLastLeftSplitAtFourAm() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T03:30:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-01T04:30:00"))
    val before = log.days[day("2026-11-30")]!![yt]!!
    val after = log.days[day("2026-12-01")]!![yt]!!
    assertEquals(1, before.opens)
    assertEquals(30 * min, before.usedMs)
    assertNull(before.lastLeftAt)
    assertEquals(0, after.opens)
    assertEquals(30 * min, after.usedMs)
    assertEquals(at("2026-12-01T04:30:00"), after.lastLeftAt)
    assertNull(log.open)
  }

  @Test
  fun switchingAppsAndSameAppDoNotDoubleCount() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T10:00:00"))
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T10:05:00"))
    log = UsageRecorder.onWatching(log, x, at("2026-12-01T10:10:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-01T10:15:00"))
    val d = log.days[day("2026-12-01")]!!
    assertEquals(AppDay(1, 0, 10 * min, at("2026-12-01T10:10:00")), d[yt])
    assertEquals(AppDay(1, 0, 5 * min, at("2026-12-01T10:15:00")), d[x])
  }

  @Test
  fun closesAreCountedPerAppAndSummedAcrossApps() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-08T10:00:00"))
    log = UsageRecorder.onClose(log, yt, at("2026-12-08T10:01:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-08T10:01:00"))
    log = UsageRecorder.onWatching(log, x, at("2026-12-08T11:00:00"))
    log = UsageRecorder.onClose(log, x, at("2026-12-08T11:02:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-08T11:02:00"))
    val now = at("2026-12-08T12:00:00")
    assertEquals(2, UsageReport.day(log, day("2026-12-08"), null, now, true).closes)
    assertEquals(1, UsageReport.day(log, day("2026-12-08"), yt, now, true).closes)
    val today = UsageReport.today(log, yt, now, null, true)
    assertEquals(1, today.closes)
    assertEquals(2, today.closesAllApps)
    assertEquals(1 * min, today.usedMs)
  }

  @Test
  fun staleOpenIsClosedAtLastSeenWhenReconnected() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T10:00:00"))
    log = UsageRecorder.touch(log, at("2026-12-01T10:20:00"))
    // プロセスが殺され、3時間後につながり直した
    log = UsageRecorder.onConnected(log, at("2026-12-01T13:20:00"))
    val d = log.days[day("2026-12-01")]!![yt]!!
    assertEquals(20 * min, d.usedMs)
    assertEquals(at("2026-12-01T10:20:00"), d.lastLeftAt)
    assertEquals(2, log.alive.size)
    assertNull(log.open)
  }

  @Test
  fun liveWatchIsAddedToToday() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T10:00:00"))
    log = UsageRecorder.touch(log, at("2026-12-01T10:05:00"))
    val now = at("2026-12-01T10:30:00")
    val live = UsageReport.today(log, yt, now, null, serviceAlive = true)
    assertEquals(30 * min, live.usedMs)
    assertEquals(30 * min, live.sessionMs)
    // 開いた直後（5秒後）と20分後
    assertEquals(5_000L, UsageReport.today(log, yt, at("2026-12-01T10:00:05"), null, serviceAlive = true).sessionMs)
    assertEquals(20 * min, UsageReport.today(log, yt, at("2026-12-01T10:20:00"), null, serviceAlive = true).sessionMs)
    // サービスが止まっていれば、最後に動いていた時刻で切る
    val stopped = UsageReport.today(log, yt, now, null, serviceAlive = false)
    assertEquals(5 * min, stopped.usedMs)
    assertEquals(5 * min, stopped.sessionMs)
    // 別のアプリを見ているとき・離れたあとは 0
    val other = UsageReport.today(log, x, now, null, serviceAlive = true)
    assertEquals(0L, other.usedMs)
    assertEquals(0L, other.sessionMs)
    val left = UsageRecorder.onWatching(log, null, at("2026-12-01T10:30:00"))
    assertEquals(0L, UsageReport.today(left, yt, at("2026-12-01T10:35:00"), null, serviceAlive = true).sessionMs)
  }

  @Test
  fun weekStates() {
    // 12/7（月）の 3:00 につながり、ずっと動いている
    var log = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    // 月：開かなかった。火：開いて閉じた2回。水：開いたが閉じなかった。木（今日）：まだ開いていない
    log = UsageRecorder.onWatching(log, yt, at("2026-12-08T09:00:00"))
    log = UsageRecorder.onClose(log, yt, at("2026-12-08T09:01:00"))
    log = UsageRecorder.onClose(log, yt, at("2026-12-08T20:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-08T20:00:00"))
    log = UsageRecorder.onWatching(log, x, at("2026-12-09T09:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-09T09:10:00"))
    val now = at("2026-12-10T10:00:00")
    log = UsageRecorder.touch(log, now)
    val week = UsageReport.week(log, null, now, true)
    assertEquals(day("2026-12-07"), week.startDay)
    assertEquals(
      listOf(DayState.NOT_OPENED, DayState.CLOSED, DayState.OPENED, DayState.PENDING, DayState.PENDING, DayState.PENDING, DayState.PENDING),
      week.days.map { it.state },
    )
    assertEquals(2, week.closes)
    assertEquals(listOf(0, 2, 0, 0, 0, 0, 0), week.days.map { it.closes })
    assertEquals(11 * 60 * min + 10 * min, week.usedMs)
    // アプリごと：X だけなら火は開かなかった
    val xWeek = UsageReport.week(log, x, now, true)
    assertEquals(DayState.NOT_OPENED, xWeek.days[1].state)
    assertEquals(DayState.OPENED, xWeek.days[2].state)
    // 先週は、つながる前なので記録なし
    val last = UsageReport.week(log, null, now, true, weekOffset = -1)
    assertEquals(day("2026-11-30"), last.startDay)
    assertTrue(last.days.all { it.state == DayState.NO_RECORD })
  }

  @Test
  fun notOpenedNeedsOneUnbrokenSpanOverTheWholeDay() {
    val d = day("2026-12-08")
    val now = at("2026-12-10T10:00:00")
    // その日のうちにつながり直した（再起動など）→ 記録なし
    var log = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    log = UsageRecorder.touch(log, at("2026-12-08T12:00:00"))
    log = UsageRecorder.onShutdown(log, at("2026-12-08T12:00:00"))
    log = UsageRecorder.onConnected(log, at("2026-12-08T12:30:00"))
    log = UsageRecorder.touch(log, now)
    assertEquals(DayState.NO_RECORD, UsageReport.day(log, d, null, now, true).state)
    assertEquals(DayState.NOT_OPENED, UsageReport.day(log, d + 1, null, now, true).state)
    // 次の日の 4:00 より後に動いた印がない：止まっていれば記録なし、つながっていれば now まで続いているので開かなかった
    var log2 = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    log2 = UsageRecorder.touch(log2, at("2026-12-09T03:59:00"))
    assertEquals(DayState.NO_RECORD, UsageReport.day(log2, d, null, now, false).state)
    assertFalse(UsageReport.covered(log2, DayClock.startOf(d), DayClock.startOf(d + 1), now, false))
    assertEquals(DayState.NOT_OPENED, UsageReport.day(log2, d, null, now, true).state)
    assertTrue(UsageReport.covered(log2, DayClock.startOf(d), DayClock.startOf(d + 1), now, true))
    log2 = UsageRecorder.touch(log2, at("2026-12-09T04:00:00"))
    assertTrue(UsageReport.covered(log2, DayClock.startOf(d), DayClock.startOf(d + 1)))
  }

  @Test
  fun sinceFromQuietEndThenFromLastLeft() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-11-30T21:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-11-30T22:00:00"))
    // 今日はじめて 9:41 に開いた：起点は出さない時間の終わり（7:00）。きのう 22:00 に離れたが、寝ている時間は数えない
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T09:41:00"))
    var s = UsageReport.since(log, yt, at("2026-12-01T09:41:05"), quiet, true)!!
    assertEquals(SinceKind.QUIET_END, s.kind)
    assertEquals(at("2026-12-01T07:00:00"), s.from)
    assertEquals(161 * min, s.ms)
    // 13:20 に離れ、17:32 に開いた：起点は離れた時刻
    log = UsageRecorder.onWatching(log, null, at("2026-12-01T13:20:00"))
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T17:32:00"))
    s = UsageReport.since(log, yt, at("2026-12-01T17:40:00"), quiet, true)!!
    assertEquals(SinceKind.LEFT, s.kind)
    assertEquals(at("2026-12-01T13:20:00"), s.from)
    assertEquals(252 * min, s.ms)
    // 30分未満は出さない
    log = UsageRecorder.onWatching(log, null, at("2026-12-01T17:50:00"))
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T18:15:00"))
    assertNull(UsageReport.since(log, yt, at("2026-12-01T18:16:00"), quiet, true))
    // 見ていないときは今まで
    log = UsageRecorder.onWatching(log, null, at("2026-12-01T18:20:00"))
    assertEquals(40 * min, UsageReport.since(log, yt, at("2026-12-01T19:00:00"), quiet, true)!!.ms)
    // サービスが止まっていて最後の生存時刻が今より前なら出さない
    assertNull(UsageReport.since(log, yt, at("2026-12-01T19:00:00"), quiet, false))
    assertNull(UsageReport.today(log, yt, at("2026-12-01T19:00:00"), quiet, false).since)
  }

  @Test
  fun sinceWithoutQuietStartsAtFourAmAndNeedsTheServiceAllAlong() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T06:00:00"))
    val s = UsageReport.since(log, yt, at("2026-12-01T06:00:10"), null, true)!!
    assertEquals(SinceKind.DAY_START, s.kind)
    assertEquals(at("2026-12-01T04:00:00"), s.from)
    // 見ていて、入った時刻（6:00）までは見守りが動いていれば、サービスが止まったあとでも出せる
    assertEquals(120 * min, UsageReport.since(log, yt, at("2026-12-01T06:10:00"), null, false)!!.ms)
    // 起点（13:20）のあとにつながり直した → 止まっていたかもしれないので出さない
    var log2 = connected()
    log2 = UsageRecorder.onWatching(log2, yt, at("2026-12-01T13:00:00"))
    log2 = UsageRecorder.onWatching(log2, null, at("2026-12-01T13:20:00"))
    log2 = UsageRecorder.onConnected(log2, at("2026-12-01T15:00:00"))
    log2 = UsageRecorder.onWatching(log2, yt, at("2026-12-01T17:00:00"))
    assertNull(UsageReport.since(log2, yt, at("2026-12-01T17:00:00"), null, true))
  }

  @Test
  fun remainingUntilQuietStartOrMidnight() {
    assertEquals(Remaining(340 * min, 23 * 60), UsageReport.remaining(at("2026-12-01T17:20:00"), quiet))
    assertEquals(Remaining(0L, 23 * 60), UsageReport.remaining(at("2026-12-01T23:30:00"), quiet))
    assertEquals(Remaining(0L, 23 * 60), UsageReport.remaining(at("2026-12-01T06:59:00"), quiet))
    assertEquals(Remaining(180 * min, 24 * 60), UsageReport.remaining(at("2026-12-01T21:00:00"), null))
    // 0時のあとに始まる出さない時間は、次に来る始まりまで
    assertEquals(Remaining(180 * min, 60), UsageReport.remaining(at("2026-12-01T22:00:00"), QuietHours(60, 7 * 60)))
    // 始まりと終わりが同じは、出さない時間なし
    assertEquals(Remaining(180 * min, 24 * 60), UsageReport.remaining(at("2026-12-01T21:00:00"), QuietHours(60, 60)))
  }

  @Test
  fun yesterdayStateOfThisApp() {
    var log = UsageRecorder.onConnected(UsageLog(), at("2026-12-07T03:00:00"))
    log = UsageRecorder.onWatching(log, x, at("2026-12-08T09:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-12-08T09:10:00"))
    log = UsageRecorder.onWatching(log, yt, at("2026-12-09T08:00:00"))
    val now = at("2026-12-09T08:00:05")
    assertEquals(DayState.NOT_OPENED, UsageReport.today(log, yt, now, quiet, true).yesterday)
    assertEquals(DayState.OPENED, UsageReport.today(log, x, now, quiet, true).yesterday)
    assertEquals(1, UsageReport.today(log, yt, now, quiet, true).opens)
  }

  @Test
  fun pruneDropsOldDaysAndSpans() {
    var log = UsageRecorder.onConnected(UsageLog(), at("2026-09-01T12:00:00"))
    log = UsageRecorder.onWatching(log, yt, at("2026-09-01T13:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-09-01T13:10:00"))
    log = UsageRecorder.onShutdown(log, at("2026-09-01T14:00:00"))
    log = UsageRecorder.onConnected(log, at("2026-12-01T12:00:00"))
    assertTrue(log.days.isEmpty())
    assertEquals(1, log.alive.size)
    log = UsageRecorder.onWatching(log, yt, at("2026-12-01T13:00:00"))
    assertEquals(setOf(day("2026-12-01")), UsageRecorder.prune(log, at("2027-01-29T12:00:00")).days.keys)
    assertTrue(UsageRecorder.prune(log, at("2027-02-01T12:00:00")).days.isEmpty())
  }

  @Test
  fun oldDaysAreDroppedWhileConnected() {
    var log = connected()
    log = UsageRecorder.onWatching(log, yt, at("2026-11-21T10:00:00"))
    log = UsageRecorder.onWatching(log, null, at("2026-11-21T10:10:00"))
    // つながったまま 61日後に入った
    log = UsageRecorder.onWatching(log, yt, at("2027-01-21T10:00:00"))
    assertEquals(setOf(day("2027-01-21")), log.days.keys)
    assertEquals(1, log.alive.size)
  }

  @Test
  fun touchIsSavedOnlyEveryMinute() {
    val log = connected()
    val t1 = UsageRecorder.touch(log, at("2026-11-20T12:00:30"))
    val t2 = UsageRecorder.touch(log, at("2026-11-20T12:01:00"))
    assertFalse(UsageRecorder.touchWorthSaving(log, t1))
    assertTrue(UsageRecorder.touchWorthSaving(log, t2))
    // つながっていない（生存の記録がない）ときは進めない
    assertEquals(UsageLog(), UsageRecorder.touch(UsageLog(), at("2026-11-20T12:00:00")))
  }
}
