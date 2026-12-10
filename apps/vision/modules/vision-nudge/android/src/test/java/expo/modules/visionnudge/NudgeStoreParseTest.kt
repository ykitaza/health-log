package expo.modules.visionnudge

import expo.modules.visionnudge.policy.AliveSpan
import expo.modules.visionnudge.policy.AppDay
import expo.modules.visionnudge.policy.DayClock
import expo.modules.visionnudge.policy.NudgeMode
import expo.modules.visionnudge.policy.OpenWatch
import expo.modules.visionnudge.policy.UsageLog
import expo.modules.visionnudge.policy.TodayPicker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** RN（lib/nudgePush.ts の configOf・lib/todayOne.ts の candidateOf）が渡す形を、そのまま読めるか */
class NudgeStoreParseTest {
  private val configJson = """
    {"apps":[
      {"packageName":"com.google.android.youtube","label":"YouTube","mode":"first_of_day"},
      {"packageName":"com.twitter.android","label":"X","mode":"first_of_day"},
      {"packageName":"com.instagram.android","label":"Instagram","mode":"off"}
    ],"quietStart":null,"quietEnd":null}
  """.trimIndent()

  private val candidatesJson = """
    [{"aspiration":{"id":"a1","text":"場面","shortName":"","category":null,"photoUri":"file:///data/user/0/com.ykitaza.vision/files/photos/p.jpg","realized":false},
      "steps":[]}]
  """.trimIndent()

  @Test
  fun parsesConfigFromRn() {
    val config = NudgeStore.parseConfig(configJson, 20)
    assertEquals(NudgeMode.FIRST_OF_DAY, config.apps["com.google.android.youtube"])
    assertEquals(NudgeMode.FIRST_OF_DAY, config.apps["com.twitter.android"])
    assertEquals(setOf("com.google.android.youtube", "com.twitter.android"), config.activePackages)
    assertNull(config.quiet)
  }

  @Test
  fun parsesCandidatesFromRnWithoutSteps() {
    val candidates = NudgeStore.parseCandidates(candidatesJson)
    assertEquals(1, candidates.size)
    assertEquals("a1", candidates[0].id)
    assertEquals("file:///data/user/0/com.ykitaza.vision/files/photos/p.jpg", candidates[0].photoUri)
    assertTrue(candidates[0].steps.isEmpty())

    // 一歩がなくても、場面だけで今日のひとつの中身を作れる
    val pick = TodayPicker.pick(candidates, 20_000, null)
    assertNotNull(pick)
    val props = NudgeStore.propsOf(pick!!, candidatesJson)
    assertNotNull(props)
    assertEquals("a1", props!!.getJSONObject("aspiration").getString("id"))
    assertTrue(props.isNull("step"))
    // 設定の「試す」から出したときは、どのアプリの上でもない
    assertTrue(props.isNull("app"))
    val withApp = NudgeStore.propsOf(pick, candidatesJson, "com.google.android.youtube" to "YouTube")!!.getJSONObject("app")
    assertEquals("com.google.android.youtube", withApp.getString("packageName"))
    assertEquals("YouTube", withApp.getString("label"))
  }

  @Test
  fun newModeFromRn() {
    val json = """{"apps":[{"packageName":"com.google.android.youtube","label":"YouTube","mode":"open_and_every_20min"}],"quietStart":"23:00","quietEnd":"07:00"}"""
    assertEquals(NudgeMode.OPEN_AND_EVERY_WATCH, NudgeStore.parseConfig(json, 20).apps["com.google.android.youtube"])
  }

  @Test
  fun usageRoundTrip() {
    val log = UsageLog(
      days = mapOf(
        DayClock.dayIndexOf("2026-12-01")!! to mapOf("com.google.android.youtube" to AppDay(3, 2, 4_000_000L, 1_764_000_000_000L)),
        DayClock.dayIndexOf("2026-12-02")!! to mapOf("com.twitter.android" to AppDay(1, 0, 60_000L, null)),
      ),
      open = OpenWatch("com.google.android.youtube", 1_764_600_000_000L),
      alive = listOf(AliveSpan(1_764_000_000_000L, 1_764_500_000_000L), AliveSpan(1_764_550_000_000L, 1_764_600_000_000L)),
    )
    assertEquals(log, NudgeStore.parseUsage(NudgeStore.usageJson(log)))
    assertEquals(UsageLog(), NudgeStore.parseUsage("{}"))
    // 読めない日は飛ばす
    assertTrue(NudgeStore.parseUsage("""{"days":{"bad":{"a":{"o":1}}},"open":null,"alive":[]}""").days.isEmpty())
  }

  @Test
  fun parsesPracticeTextAndPassesItToTodayOne() {
    val json = """[{"aspiration":{"id":"a","text":"t","shortName":"s","category":"work","photoUri":null,"realized":false},
      "steps":[{"id":"s1","text":"本を1冊選ぶ","minutes":5,"targetKind":"url","targetUrl":"https://www.amazon.co.jp/","targetPackage":"","targetLabel":"Amazon","practiceText":"月に2冊読む"},
               {"id":"s2","text":"朝会で一言話す","minutes":5,"targetKind":"none","targetUrl":"","targetPackage":"","targetLabel":"","practiceText":null},
               {"id":"s3","text":"前の形の一歩","minutes":5,"targetKind":"none"}]}]"""
    val c = NudgeStore.parseCandidates(json)[0]
    assertEquals(listOf("月に2冊読む", null, null), c.steps.map { it.practiceText })
    assertEquals(listOf(0, 1, 2), c.steps.map { it.sortOrder })
    // 選び方は変わらない（開く先のある一歩だけで回す）。選んだ一歩はそのまま渡す
    val pick = TodayPicker.pick(listOf(c), 20_000, null)!!
    assertEquals("s1", pick.step!!.id)
    val step = NudgeStore.propsOf(pick, json)!!.getJSONObject("step")
    assertEquals("月に2冊読む", step.getString("practiceText"))
  }

  @Test
  fun numbersFromJsAreDoubles() {
    val json = """[{"aspiration":{"id":"a","text":"t","shortName":"s","category":"work","photoUri":null,"realized":true},
      "steps":[{"id":"s1","text":"一歩","minutes":5.0,"targetKind":"none","targetUrl":"","targetPackage":"","targetLabel":""}]}]"""
    val c = NudgeStore.parseCandidates(json)[0]
    assertEquals(5, c.steps[0].minutes)
    assertNull(c.photoUri)
    assertTrue(c.hasRealized)
  }
}
