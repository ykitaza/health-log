package expo.modules.visionnudge.policy

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** testdata/vision/today_pick.json の日替わりの選び方と、日の区切り（DayClock）を比べる */
class TodayPickerTest {
  private val data = Testdata.read("today_pick.json")

  @Test
  fun mix() {
    val rows = data.getJSONArray("mix")
    for (i in 0 until rows.length()) {
      val row = rows.getJSONObject(i)
      assertEquals("mix(${row.getLong("day_index")})", row.getLong("value"), TodayPicker.mix(row.getLong("day_index")))
    }
  }

  @Test
  fun dayClock() {
    val rows = data.getJSONArray("day_clock")
    for (i in 0 until rows.length()) {
      val row = rows.getJSONObject(i)
      val at = Testdata.epochMs(row.getString("at"))
      val label = row.getString("at")
      assertEquals("$label の日の番号", row.getLong("day_index"), DayClock.dayIndex(at))
      assertEquals("$label の日付", row.getString("day"), DayClock.dayKey(DayClock.dayIndex(at)))
      assertEquals("$label の日付から日の番号", row.getLong("day_index"), DayClock.dayIndexOf(row.getString("day")))
      assertEquals("$label の分", row.getInt("minute"), DayClock.minuteOfDay(at))
    }
    assertNull(DayClock.dayIndexOf("2026-13-01"))
    assertNull(DayClock.dayIndexOf("2026/12/01"))
  }

  @Test
  fun casesInTestdata() {
    val cases = data.getJSONArray("cases")
    for (i in 0 until cases.length()) {
      val case = cases.getJSONObject(i)
      val name = case.getString("name")
      val day = DayClock.dayIndexOf(case.getString("day"))!!
      val last = case.optJSONObject("last")?.let {
        LastPick(DayClock.dayIndexOf(it.getString("day"))!!, it.getString("aspiration_id"))
      }
      val candidatesJson = case.getJSONArray("candidates")
      val candidates = (0 until candidatesJson.length()).map { parseCandidate(candidatesJson.getJSONObject(it)) }
      val pick = TodayPicker.pick(candidates, day, last)
      val expect = case.optJSONObject("expect")
      if (expect == null) {
        assertNull(name, pick)
        continue
      }
      assertEquals("$name の場面", expect.getString("aspiration_id"), pick!!.candidate.id)
      assertEquals("$name の一歩", expect.optStringOrNull("step_id"), pick.step?.id)
    }
  }

  private fun parseCandidate(obj: JSONObject): NudgeCandidate {
    val stepsJson = obj.getJSONArray("steps")
    val steps = (0 until stepsJson.length()).map { i ->
      val s = stepsJson.getJSONObject(i)
      NudgeStep(
        id = s.getString("id"),
        text = s.getString("text"),
        minutes = s.getInt("minutes"),
        targetKind = s.getString("target_kind"),
        targetUrl = s.optStringOrNull("target_url"),
        targetPackage = s.optStringOrNull("target_package"),
        targetLabel = s.optStringOrNull("target_label"),
        sortOrder = s.getInt("sort_order"),
      )
    }
    return NudgeCandidate(
      id = obj.getString("id"),
      text = obj.getString("text"),
      shortName = obj.optStringOrNull("short_name"),
      photoUri = obj.optStringOrNull("photo_uri"),
      hasRealized = obj.getBoolean("has_realized"),
      steps = steps,
    )
  }
}
