package expo.modules.visionnudge.policy

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** testdata/vision/nudge_policy.json の出来事を順に渡し、判定を比べる */
class NudgePolicyTest {
  private val data = Testdata.read("nudge_policy.json")

  @Test
  fun casesInTestdata() {
    val self = data.getString("self_package")
    val ignoredJson = data.getJSONArray("ignored_packages")
    val ignored = (0 until ignoredJson.length()).map { ignoredJson.getString(it) }.toSet()
    val cases = data.getJSONArray("cases")
    for (i in 0 until cases.length()) {
      runCase(cases.getJSONObject(i), self, ignored)
    }
  }

  private fun runCase(case: JSONObject, self: String, ignored: Set<String>) {
    val name = case.getString("name")
    val config = parseConfig(case.getJSONObject("config"))
    val env = NudgeEnv(self, ignored, case.getBoolean("has_candidates"))
    val lastShown = mutableMapOf<String, Long>()
    case.optJSONObject("last_shown_day")?.let { obj ->
      obj.keys().forEach { pkg -> lastShown[pkg] = DayClock.dayIndexOf(obj.getString(pkg))!! }
    }
    var state = NudgeState(lastShownDay = lastShown)
    val events = case.getJSONArray("events")
    for (j in 0 until events.length()) {
      val event = events.getJSONObject(j)
      val at = Testdata.epochMs(event.getString("at"))
      val label = "$name [$j] ${event.getString("type")} ${event.optString("package")} ${event.getString("at")}"
      val decision = when (event.getString("type")) {
        "foreground" -> NudgePolicy.onForeground(event.getString("package"), at, config, env, state, event.optBoolean("activity", true))
        "timer" -> NudgePolicy.onWatchTimer(event.getString("package"), at, config, env, state)
        "screen_off" -> NudgePolicy.onScreenOff(state)
        "closed" -> NudgePolicy.onClosed(state)
        else -> error("知らない出来事：$label")
      }
      val expect = event.getJSONObject("expect")
      assertEquals("$label の reason", expect.getString("reason"), decision.reason.name)
      assertEquals("$label の show", expect.getBoolean("show"), decision.show)
      if (expect.has("timer_at")) {
        val timerAt = expect.optStringOrNull("timer_at")?.let { Testdata.epochMs(it) }
        assertEquals("$label の timer_at", timerAt, decision.timerAt)
      }
      if (expect.has("cancel_timer")) {
        assertEquals("$label の cancel_timer", expect.getBoolean("cancel_timer"), decision.cancelTimer)
      }
      // 出す判定なら、今日のひとつを起こせたものとして次へ（起こせなかったときは NudgeLaunchTest）
      state = if (decision.show) NudgePolicy.afterLaunch(decision, event.optString("package").ifEmpty { null }, at, launched = true) else decision.state
    }
  }

  private fun parseConfig(obj: JSONObject): NudgeConfig {
    val appsJson = obj.getJSONObject("apps")
    val apps = appsJson.keys().asSequence().associateWith { NudgeMode.fromWire(appsJson.getString(it)) }
    return NudgeConfig(
      apps = apps,
      quiet = QuietHours.parse(obj.optStringOrNull("quiet_start"), obj.optStringOrNull("quiet_end")),
      watchMinutes = obj.optInt("watch_minutes", NudgeConfig.DEFAULT_WATCH_MINUTES),
    )
  }

  @Test
  fun quietHoursParse() {
    assertEquals(QuietHours(23 * 60, 7 * 60), QuietHours.parse("23:00", "07:00"))
    assertEquals(null, QuietHours.parse(null, "07:00"))
    assertEquals(null, QuietHours.parse("24:00", "07:00"))
    assertEquals(null, QuietHours.parse("7:00", "08:00"))
  }

  @Test
  fun unknownModeIsOff() {
    assertEquals(NudgeMode.OFF, NudgeMode.fromWire("sometimes"))
    assertEquals(NudgeMode.AFTER_WATCH, NudgeMode.fromWire("after_20min"))
    assertEquals(NudgeMode.EVERY_TIME, NudgeMode.fromWire("every_time"))
    assertEquals(NudgeMode.OPEN_AND_EVERY_WATCH, NudgeMode.fromWire("open_and_every_20min"))
  }
}
