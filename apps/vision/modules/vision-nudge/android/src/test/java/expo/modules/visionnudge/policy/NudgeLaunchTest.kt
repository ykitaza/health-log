package expo.modules.visionnudge.policy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 最後に出した日（lastShownDay）は、今日のひとつを実際に起こせたときだけ残す（#398）。
 * 場面がない・中身を作れない・起こせなかったときは残さず、次に開いたときにまた出す
 */
class NudgeLaunchTest {
  private val youtube = "com.google.android.youtube"
  private val home = "com.google.android.apps.nexuslauncher"
  private val config = NudgeConfig(mapOf(youtube to NudgeMode.FIRST_OF_DAY))
  private val env = NudgeEnv(selfPackage = "com.ykitaza.vision", hasCandidates = true)
  private val at = Testdata.epochMs("2026-12-01T21:10:00+09:00")
  private val today = DayClock.dayIndex(at)
  private val candidate = NudgeCandidate(id = "a", text = "場面", steps = listOf(NudgeStep(id = "s1", text = "一歩")))

  @Test
  fun showDecisionDoesNotSaveTheDayByItself() {
    val decision = NudgePolicy.onForeground(youtube, at, config, env, NudgeState())
    assertTrue(decision.show)
    assertEquals(NudgeReason.SHOW_FIRST_OF_DAY, decision.reason)
    assertTrue(decision.state.lastShownDay.isEmpty())
  }

  @Test
  fun savedOnlyWhenLaunched() {
    val decision = NudgePolicy.onForeground(youtube, at, config, env, NudgeState())
    assertEquals(mapOf(youtube to today), NudgePolicy.afterLaunch(decision, youtube, at, launched = true).lastShownDay)
    assertTrue(NudgePolicy.afterLaunch(decision, youtube, at, launched = false).lastShownDay.isEmpty())
  }

  @Test
  fun failedLaunchShowsAgainNextTime() {
    var state = NudgeState()
    val first = NudgePolicy.onForeground(youtube, at, config, env, state)
    state = NudgePolicy.afterLaunch(first, youtube, at, launched = false)
    state = NudgePolicy.onForeground(home, at + 60_000, config, env, state).state
    val again = NudgePolicy.onForeground(youtube, at + 120_000, config, env, state)
    assertTrue(again.show)
    assertEquals(NudgeReason.SHOW_FIRST_OF_DAY, again.reason)

    // 起こせたら、その日はもう出さない
    state = NudgePolicy.afterLaunch(again, youtube, at + 120_000, launched = true)
    state = NudgePolicy.onForeground(home, at + 180_000, config, env, state).state
    assertEquals(NudgeReason.ALREADY_SHOWN_TODAY, NudgePolicy.onForeground(youtube, at + 240_000, config, env, state).reason)
  }

  @Test
  fun afterWatchDoesNotTouchTheDay() {
    val decision = NudgeDecision(true, NudgeReason.SHOW_AFTER_WATCH, NudgeState(watchingPackage = youtube, firedThisWatch = true))
    assertTrue(NudgePolicy.afterLaunch(decision, youtube, at, launched = true).lastShownDay.isEmpty())
  }

  @Test
  fun everyTimeDoesNotTouchTheDay() {
    val everyTime = NudgeConfig(mapOf(youtube to NudgeMode.EVERY_TIME))
    // 今日もう出していても（1日の最初の1回から変えたときなど）出す
    val decision = NudgePolicy.onForeground(youtube, at, everyTime, env, NudgeState(lastShownDay = mapOf(youtube to today)))
    assertTrue(decision.show)
    assertEquals(NudgeReason.SHOW_EVERY_TIME, decision.reason)
    val fresh = NudgePolicy.onForeground(youtube, at, everyTime, env, NudgeState())
    assertTrue(NudgePolicy.afterLaunch(fresh, youtube, at, launched = true).lastShownDay.isEmpty())
  }

  @Test
  fun clearTodayForgetsTheDayAndWatching() {
    val state = NudgeState(lastShownDay = mapOf(youtube to today), watchingPackage = youtube, watchStartedAt = at, firedThisWatch = true)
    val cleared = NudgePolicy.clearToday(state)
    assertEquals(NudgeState(), cleared)
    assertTrue(NudgePolicy.onForeground(youtube, at, config, env, cleared).show)
  }

  @Test
  fun launchStopsAtNoCandidates() {
    var started = false
    val outcome = TodayLaunch.launch(emptyList(), today, null, { "{}" }, { started = true; true })
    assertEquals(LaunchResult.NO_CANDIDATES, outcome.result)
    assertFalse(outcome.shown)
    assertNull(outcome.pick)
    assertFalse(started)
  }

  @Test
  fun launchStopsAtNoProps() {
    var started = false
    val outcome = TodayLaunch.launch(listOf(candidate), today, null, { null }, { started = true; true })
    assertEquals(LaunchResult.NO_PROPS, outcome.result)
    assertFalse(started)
  }

  @Test
  fun launchReportsStartFailure() {
    val outcome = TodayLaunch.launch(listOf(candidate), today, null, { "{}" }, { false })
    assertEquals(LaunchResult.START_FAILED, outcome.result)
    assertFalse(outcome.shown)
  }

  @Test
  fun launchShown() {
    var props: String? = null
    val outcome = TodayLaunch.launch(listOf(candidate), today, null, { "{\"id\":\"${it.candidate.id}\"}" }, { props = it; true })
    assertEquals(LaunchResult.SHOWN, outcome.result)
    assertTrue(outcome.shown)
    assertEquals("a", outcome.pick?.candidate?.id)
    assertEquals("{\"id\":\"a\"}", props)
  }
}
