package expo.modules.visionnudge.policy

/** アプリごとの出し方（nudge_app.mode） */
enum class NudgeMode(val wire: String) {
  FIRST_OF_DAY("first_of_day"),
  AFTER_WATCH("after_20min"),
  /** 開くたびに（ほかのアプリ・ホームから入るたび。試すとき用） */
  EVERY_TIME("every_time"),
  /** 開いたときと、20分ごと（入ったときに出し、続けて見ている間は20分ごとに出す。新しく登録するアプリの既定） */
  OPEN_AND_EVERY_WATCH("open_and_every_20min"),
  OFF("off");

  companion object {
    /** 知らない値は「出さない」にする */
    fun fromWire(value: String?): NudgeMode = entries.firstOrNull { it.wire == value } ?: OFF
  }
}

/**
 * 判定に使う設定（RN の setConfig で渡されたもの）。
 * watchMinutes は「20分見たら1回」の分（開発用の APK では config plugin で 1 にできる）
 */
data class NudgeConfig(
  val apps: Map<String, NudgeMode>,
  val quiet: QuietHours? = null,
  val watchMinutes: Int = DEFAULT_WATCH_MINUTES,
) {
  /** 出し方が「出さない」でない、登録したアプリ（サービスの packageNames に入れる） */
  val activePackages: Set<String> get() = apps.filterValues { it != NudgeMode.OFF }.keys

  companion object {
    const val DEFAULT_WATCH_MINUTES = 20
  }
}

/** 判定の外から渡すもの（端末から読む） */
data class NudgeEnv(
  /** このアプリ自身（開発用の .dev もあるので、実行時の packageName を渡す） */
  val selfPackage: String,
  /** 前に出ても「離れた」とみなさないもの（通知のシェードなど） */
  val ignoredPackages: Set<String> = emptySet(),
  /** 今日のひとつに出す場面が1つ以上あるか */
  val hasCandidates: Boolean,
)

/**
 * 判定の状態。lastShownDay（アプリごとの最後に出した日の番号）は端末に残す。
 * ほかは「いま見ているアプリ」で、サービスのメモリーにだけ置く
 */
data class NudgeState(
  val lastShownDay: Map<String, Long> = emptyMap(),
  /** いま見ている登録アプリ（ホーム・別のアプリ・画面の消灯で null） */
  val watchingPackage: String? = null,
  /** watchingPackage に入った時刻 */
  val watchStartedAt: Long = 0L,
  /** 続けて見ている間に、もう「20分見たら1回」を出したか */
  val firedThisWatch: Boolean = false,
)

/** 判定の理由（テストとログのため） */
enum class NudgeReason {
  /** 1日の最初の1回で出す */
  SHOW_FIRST_OF_DAY,
  /** 20分見たので出す */
  SHOW_AFTER_WATCH,
  /** 開くたびに出す（入り直したので出す） */
  SHOW_EVERY_TIME,
  /** 開いたときと、20分ごと：入ったので出す */
  SHOW_ON_OPEN,
  /** 開いたときと、20分ごと：続けて見ていて20分たったので出す */
  SHOW_EVERY_WATCH,
  /** このアプリ自身（今日のひとつを含む）・通知のシェードなど。見ていた状態を変えない */
  IGNORED,
  /** 登録していないアプリ・ホームに移った。見ていた時間を切る */
  LEFT,
  /** 出し方が「出さない」のアプリに移った。見ていた時間を切る */
  OFF,
  /** 同じアプリの中で画面が変わっただけ（入り直しとみなさない） */
  CONTINUING,
  /**
   * 登録アプリの、Activity でない窓の切り替わり（FrameLayout など）。入ったとみなさず、見ていた状態を変えない。
   * YouTube はホームに戻った約1秒後にもこれを出すので、入ったとみなすとホームの上に今日のひとつが出てしまう
   */
  NOT_ACTIVITY,
  /** 登録アプリに入った（20分のタイマーを置く） */
  WATCHING,
  /** 今日はもうこのアプリで出した */
  ALREADY_SHOWN_TODAY,
  /** 続けて見ている間に、もう出した */
  ALREADY_FIRED,
  /** 出さない時間 */
  QUIET,
  /** 出す場面がない */
  NO_CANDIDATES,
  /** 古いタイマー（もう見ていない・出し方が変わった） */
  STALE_TIMER,
  /** 画面が消えた */
  SCREEN_OFF,
  /** 今日のひとつの「閉じる」か一歩の開く先でアプリを離れた。見ていた時間を切る */
  CLOSED,
}

/**
 * 判定の結果。
 * - show：今日のひとつを出す
 * - cancelTimer：置いてある20分のタイマーを消す
 * - timerAt：この時刻にタイマーを置く（cancelTimer のあとに置く）
 */
data class NudgeDecision(
  val show: Boolean,
  val reason: NudgeReason,
  val state: NudgeState,
  val cancelTimer: Boolean = false,
  val timerAt: Long? = null,
)

/**
 * 今日のひとつを出すかの判定（docs/vision-design.md の「出す条件の判定」）。Android に依存しない。
 *
 * サービスは、画面の切り替わり（前に出たアプリ）・20分のタイマー・画面の消灯をここに渡し、
 * 返ってきた状態を持ち、show なら今日のひとつを出し、timerAt でタイマーを置く。
 * このアプリ自身（今日のひとつ）が前に出ても見ていた状態を変えないので、
 * 今日のひとつを閉じて同じアプリに戻っても、入り直しとはみなさない
 */
object NudgePolicy {
  /**
   * 前に出た窓の判定。isActivity は、窓が pkg の Activity か（サービスが className から調べる）。
   * 離れたこと（ホーム・登録していないアプリ・出さない）は窓の種類によらず数え、入ったことは Activity のときだけ数える
   */
  fun onForeground(
    pkg: String,
    now: Long,
    config: NudgeConfig,
    env: NudgeEnv,
    state: NudgeState,
    isActivity: Boolean = true,
  ): NudgeDecision {
    if (pkg == env.selfPackage || pkg in env.ignoredPackages) {
      return NudgeDecision(false, NudgeReason.IGNORED, state)
    }
    val mode = config.apps[pkg]
    if (mode == null || mode == NudgeMode.OFF) {
      val left = state.copy(watchingPackage = null, watchStartedAt = 0L, firedThisWatch = false)
      return NudgeDecision(
        show = false,
        reason = if (mode == NudgeMode.OFF) NudgeReason.OFF else NudgeReason.LEFT,
        state = left,
        cancelTimer = state.watchingPackage != null,
      )
    }
    if (!isActivity) {
      return NudgeDecision(false, NudgeReason.NOT_ACTIVITY, state)
    }
    if (state.watchingPackage == pkg) {
      return NudgeDecision(false, NudgeReason.CONTINUING, state)
    }
    // 別の登録アプリから移ったときも、見ていた時間はここで数え直す
    val switched = state.watchingPackage != null
    val entered = state.copy(watchingPackage = pkg, watchStartedAt = now, firedThisWatch = false)
    return when (mode) {
      NudgeMode.FIRST_OF_DAY -> {
        val today = DayClock.dayIndex(now)
        val blocked = when {
          entered.lastShownDay[pkg] == today -> NudgeReason.ALREADY_SHOWN_TODAY
          else -> blockedBy(now, config, env)
        }
        if (blocked != null) {
          NudgeDecision(false, blocked, entered, cancelTimer = switched)
        } else {
          // 最後に出した日は、ここでは入れない。実際に出せたときだけ afterLaunch で入れる
          NudgeDecision(
            show = true,
            reason = NudgeReason.SHOW_FIRST_OF_DAY,
            state = entered,
            cancelTimer = switched,
          )
        }
      }
      NudgeMode.AFTER_WATCH -> NudgeDecision(
        show = false,
        reason = NudgeReason.WATCHING,
        state = entered,
        cancelTimer = switched,
        timerAt = now + watchMillis(config),
      )
      // 最後に出した日は見ない・残さない（afterLaunch は SHOW_FIRST_OF_DAY のときだけ入れる）
      NudgeMode.EVERY_TIME -> {
        val blocked = blockedBy(now, config, env)
        NudgeDecision(
          show = blocked == null,
          reason = blocked ?: NudgeReason.SHOW_EVERY_TIME,
          state = entered,
          cancelTimer = switched,
        )
      }
      // 入ったときに出し、20分ごとのタイマーを置く（出さない時間・場面がないときも置く。鳴ったときに見直す）
      NudgeMode.OPEN_AND_EVERY_WATCH -> {
        val blocked = blockedBy(now, config, env)
        NudgeDecision(
          show = blocked == null,
          reason = blocked ?: NudgeReason.SHOW_ON_OPEN,
          state = entered,
          cancelTimer = switched,
          timerAt = now + watchMillis(config),
        )
      }
      NudgeMode.OFF -> error("unreachable")
    }
  }

  /** 20分のタイマーが鳴った。pkg はタイマーを置いたときのアプリ */
  fun onWatchTimer(pkg: String, now: Long, config: NudgeConfig, env: NudgeEnv, state: NudgeState): NudgeDecision {
    val mode = config.apps[pkg]
    if (state.watchingPackage != pkg || (mode != NudgeMode.AFTER_WATCH && mode != NudgeMode.OPEN_AND_EVERY_WATCH)) {
      return NudgeDecision(false, NudgeReason.STALE_TIMER, state)
    }
    if (mode == NudgeMode.OPEN_AND_EVERY_WATCH) return everyWatch(now, config, env, state)
    if (state.firedThisWatch) {
      return NudgeDecision(false, NudgeReason.ALREADY_FIRED, state)
    }
    val due = state.watchStartedAt + watchMillis(config)
    if (now < due) {
      // 設定の分が延びたときなど。残りの分だけ置き直す
      return NudgeDecision(false, NudgeReason.WATCHING, state, cancelTimer = true, timerAt = due)
    }
    val blocked = blockedBy(now, config, env)
    if (blocked != null) {
      // 出さない時間に20分になったら、その続けて見ている間は出さない
      return NudgeDecision(false, blocked, state.copy(firedThisWatch = true))
    }
    return NudgeDecision(true, NudgeReason.SHOW_AFTER_WATCH, state.copy(firedThisWatch = true))
  }

  /**
   * 今日のひとつを出そうとしたあとの状態。1日の最初の1回は、実際に今日のひとつを起こせた（launched）ときだけ、
   * その日をアプリの最後に出した日にする。場面がない・中身を作れない・起こせなかったときは残さず、次に開いたときにまた出す
   */
  fun afterLaunch(decision: NudgeDecision, pkg: String?, now: Long, launched: Boolean): NudgeState {
    val state = decision.state
    if (!launched || pkg == null || decision.reason != NudgeReason.SHOW_FIRST_OF_DAY) return state
    return state.copy(lastShownDay = state.lastShownDay + (pkg to DayClock.dayIndex(now)))
  }

  /**
   * 開いたときと、20分ごと：入った時刻から 20分・40分・… に出す。鳴るたびに次の区切りにタイマーを置き直す
   * （出さない時間・場面がないときも置き直し、出せるようになった次の区切りで出す）
   */
  private fun everyWatch(now: Long, config: NudgeConfig, env: NudgeEnv, state: NudgeState): NudgeDecision {
    val w = watchMillis(config)
    val elapsed = now - state.watchStartedAt
    if (elapsed < w) {
      return NudgeDecision(false, NudgeReason.WATCHING, state, cancelTimer = true, timerAt = state.watchStartedAt + w)
    }
    val next = state.watchStartedAt + (elapsed / w + 1) * w
    val blocked = blockedBy(now, config, env)
    return NudgeDecision(
      show = blocked == null,
      reason = blocked ?: NudgeReason.SHOW_EVERY_WATCH,
      state = state,
      cancelTimer = true,
      timerAt = next,
    )
  }

  /**
   * 今日のひとつの「閉じる」（ホームへ）か、一歩の開く先を開いた。見ていた時間を切る。
   * サービスはホーム・登録アプリ・このアプリしか受け取らないので、一歩の開く先（ブラウザなど）に移ったことは見えない。
   * ここで離れたことにし、戻ってきたら入り直しとみなす
   */
  fun onClosed(state: NudgeState): NudgeDecision = NudgeDecision(
    show = false,
    reason = NudgeReason.CLOSED,
    state = state.copy(watchingPackage = null, watchStartedAt = 0L, firedThisWatch = false),
    cancelTimer = state.watchingPackage != null,
  )

  /** 今日の記録を消す（設定の診断から）。最後に出した日と、見ていた状態を消す（次に開いたら入り直しとみなす） */
  fun clearToday(state: NudgeState): NudgeState =
    state.copy(lastShownDay = emptyMap(), watchingPackage = null, watchStartedAt = 0L, firedThisWatch = false)

  /** 画面が消えた。見ていた時間を切る */
  fun onScreenOff(state: NudgeState): NudgeDecision = NudgeDecision(
    show = false,
    reason = NudgeReason.SCREEN_OFF,
    state = state.copy(watchingPackage = null, watchStartedAt = 0L, firedThisWatch = false),
    cancelTimer = state.watchingPackage != null,
  )

  private fun blockedBy(now: Long, config: NudgeConfig, env: NudgeEnv): NudgeReason? = when {
    config.quiet?.contains(DayClock.minuteOfDay(now)) == true -> NudgeReason.QUIET
    !env.hasCandidates -> NudgeReason.NO_CANDIDATES
    else -> null
  }

  private fun watchMillis(config: NudgeConfig): Long = config.watchMinutes.coerceAtLeast(1) * 60_000L
}
