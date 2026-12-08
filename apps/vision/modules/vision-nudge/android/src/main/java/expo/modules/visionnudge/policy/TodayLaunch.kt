package expo.modules.visionnudge.policy

/** 今日のひとつを起こした結果（ログと設定の診断のため） */
enum class LaunchResult {
  /** 起こせた */
  SHOWN,
  /** 出す場面がない（候補が空） */
  NO_CANDIDATES,
  /** 選んだ場面の中身を作れなかった */
  NO_PROPS,
  /** 画面（TodayOneActivity）を起こせなかった */
  START_FAILED,
}

data class LaunchOutcome(val result: LaunchResult, val pick: TodayPick?) {
  val shown: Boolean get() = result == LaunchResult.SHOWN
}

/**
 * 今日のひとつを起こす手順（場面を選ぶ → 中身を作る → 起こす）。Android に依存しない。
 * 中身の作り方（propsOf）と起こし方（start）は外から渡す。どこかで止まれば、その先は呼ばない
 */
object TodayLaunch {
  fun launch(
    candidates: List<NudgeCandidate>,
    dayIndex: Long,
    last: LastPick?,
    propsOf: (TodayPick) -> String?,
    start: (String) -> Boolean,
  ): LaunchOutcome {
    val pick = TodayPicker.pick(candidates, dayIndex, last) ?: return LaunchOutcome(LaunchResult.NO_CANDIDATES, null)
    val props = propsOf(pick) ?: return LaunchOutcome(LaunchResult.NO_PROPS, pick)
    return LaunchOutcome(if (start(props)) LaunchResult.SHOWN else LaunchResult.START_FAILED, pick)
  }
}
