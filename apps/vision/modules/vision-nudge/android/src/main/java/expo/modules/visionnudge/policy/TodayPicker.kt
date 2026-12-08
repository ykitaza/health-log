package expo.modules.visionnudge.policy

/** 小さな一歩（RN の setCandidates で渡されたもの） */
data class NudgeStep(
  val id: String,
  val text: String,
  val minutes: Int = 5,
  /** none・url・app */
  val targetKind: String = "none",
  val targetUrl: String? = null,
  val targetPackage: String? = null,
  val targetLabel: String? = null,
  val sortOrder: Int = 0,
  /** そのためにすることの最初の一歩なら、することの文（すぐできる一歩は null）。選び方には使わない（見せるだけ） */
  val practiceText: String? = null,
) {
  /** 開く先があるか */
  val hasTarget: Boolean
    get() = when (targetKind) {
      "url" -> !targetUrl.isNullOrBlank()
      "app" -> !targetPackage.isNullOrBlank()
      else -> false
    }
}

/** 今日のひとつの候補の場面（出さないでない場面。RN が選んで渡す） */
data class NudgeCandidate(
  val id: String,
  val text: String,
  val shortName: String? = null,
  /** 写真のファイルの場所（file://。なければ null） */
  val photoUri: String? = null,
  /** 叶った瞬間が1件以上あるか */
  val hasRealized: Boolean = false,
  val steps: List<NudgeStep> = emptyList(),
)

/** 最後に出した場面（端末に残す。同じ日はどのアプリでも同じ場面にし、次の日は避ける） */
data class LastPick(val dayIndex: Long, val aspirationId: String)

data class TodayPick(val candidate: NudgeCandidate, val step: NudgeStep?, val dayIndex: Long)

/**
 * 今日のひとつの中身の選び方（docs/vision-design.md の「中身の選び方（日替わり）」）。Android に依存しない。
 *
 * - 場面：その日の番号で決まる数で、重みつきで1つ選ぶ。叶った瞬間が0件の場面は重み2、ほかは1。
 *   最後に出した日が今日でなければ、その場面を避ける（候補が1つだけなら避けない）。
 *   同じ日は、どのアプリで出ても同じ場面（最後に出したものが今日で、まだ候補にあればそれ）
 * - 一歩：開く先のある一歩があれば、その中だけで、なければ全部で、並び順に日ごとに回す
 * - 候補の並びは ID で決める（渡す順に左右されない）
 */
object TodayPicker {
  fun pick(candidates: List<NudgeCandidate>, dayIndex: Long, last: LastPick?): TodayPick? {
    if (candidates.isEmpty()) return null
    val sorted = candidates.sortedBy { it.id }
    val kept = if (last != null && last.dayIndex == dayIndex) sorted.firstOrNull { it.id == last.aspirationId } else null
    val chosen = kept ?: run {
      val avoid = if (last != null && last.dayIndex != dayIndex) last.aspirationId else null
      val pool = sorted.filter { it.id != avoid }.ifEmpty { sorted }
      val weights = pool.map { if (it.hasRealized) 1 else 2 }
      var r = mix(dayIndex) % weights.sum()
      var index = 0
      while (r >= weights[index]) {
        r -= weights[index]
        index += 1
      }
      pool[index]
    }
    return TodayPick(chosen, pickStep(chosen.steps, dayIndex), dayIndex)
  }

  fun pickStep(steps: List<NudgeStep>, dayIndex: Long): NudgeStep? {
    if (steps.isEmpty()) return null
    val withTarget = steps.filter { it.hasTarget }
    val pool = withTarget.ifEmpty { steps }.sortedWith(compareBy<NudgeStep>({ it.sortOrder }, { it.id }))
    return pool[Math.floorMod(dayIndex, pool.size.toLong()).toInt()]
  }

  /**
   * 日の番号から 0〜2^32-1 の数を作る（32 ビットの掛け算と xorshift。JS の Math.imul と同じ結果になる）。
   * testdata/vision/today_pick.json の期待値は、同じ式で求めたもの
   */
  fun mix(dayIndex: Long): Long {
    var h = dayIndex.toInt() * -0x61c88647 // 0x9E3779B9
    h = h xor (h ushr 16)
    h *= -0x7a143595 // 0x85EBCA6B
    h = h xor (h ushr 13)
    return h.toLong() and 0xFFFF_FFFFL
  }
}
