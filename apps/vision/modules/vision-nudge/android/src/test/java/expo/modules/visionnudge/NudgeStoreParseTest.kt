package expo.modules.visionnudge

import expo.modules.visionnudge.policy.NudgeMode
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
