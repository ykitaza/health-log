package expo.modules.visionnudge.policy

/**
 * 1日（DayClock の午前4時で区切る）×登録アプリの記録。端末の中だけに置く（NudgeStore。同期しない・送らない）。
 * - opens：入った回数（ホーム・別の登録アプリ・画面の消灯のあとに、登録アプリの Activity が前に出た）
 * - closes：今日のひとつの「閉じる」と、一歩の開く先を開いた回数（暗幕・戻る・「このまま見る」は数えない）
 * - usedMs：入ってから離れる（ホーム・別の登録アプリ・登録していないアプリ・画面の消灯・閉じる）までの時間。
 *   サービスはホーム・登録アプリ・このアプリしか受け取らないので、通知から別のアプリへ移ったときは多めになる（画面には「約」を付ける）
 * - lastLeftAt：その日に最後に離れた時刻
 */
data class AppDay(
  val opens: Int = 0,
  val closes: Int = 0,
  val usedMs: Long = 0L,
  val lastLeftAt: Long? = null,
)

/** いま見ている登録アプリと、入った時刻（サービスが止まって残ったら、次につながったときに閉じる） */
data class OpenWatch(val pkg: String, val startedAt: Long)

/**
 * 見守り（ユーザー補助のサービス）が途切れずに動いていた1続きの時間（生存の記録）。
 * つながった（onServiceConnected）ときに1つ作り、画面の点灯・消灯・出入りのたびに lastSeenAt を進める。
 * startedAt から lastSeenAt までは、同じサービスの動きの中で途切れていない（途切れたら、次につながったときに新しく作る）
 */
data class AliveSpan(val startedAt: Long, val lastSeenAt: Long)

data class UsageLog(
  /** 日の番号 → パッケージ名 → その日の記録 */
  val days: Map<Long, Map<String, AppDay>> = emptyMap(),
  val open: OpenWatch? = null,
  /** 古い順 */
  val alive: List<AliveSpan> = emptyList(),
)

/** 記録を変える（Android に依存しない）。サービスとモジュールが、出来事ごとに呼ぶ */
object UsageRecorder {
  /** 残す日の数（これより古い日と生存の記録は消す） */
  const val KEEP_DAYS = 60
  /** 生存の記録の上限（再接続が多い端末でも大きくならないように） */
  const val MAX_SPANS = 300
  /** 生存の記録を進めるだけのときに、保存し直す間隔（出来事のたびに書かない） */
  const val TOUCH_SAVE_MS = 60_000L

  /** サービスがつながった。前の動きで見ていた途中のものは、最後に動いていたと分かる時刻で閉じ、新しい生存の記録を始める */
  fun onConnected(log: UsageLog, now: Long): UsageLog {
    var l = log
    val open = l.open
    if (open != null) {
      val lastSeen = l.alive.lastOrNull()?.lastSeenAt ?: open.startedAt
      l = leave(l, lastSeen.coerceIn(open.startedAt, maxOf(open.startedAt, now)))
    }
    return prune(l.copy(alive = l.alive + AliveSpan(now, now)), now)
  }

  /** サービスが止まる（onUnbind・onDestroy）。見ていた途中を閉じ、生存の記録を今まで進める */
  fun onShutdown(log: UsageLog, now: Long): UsageLog = leave(touch(log, now), now)

  /** 生存の記録を now まで進める（サービスがつながっていなければ何もしない） */
  fun touch(log: UsageLog, now: Long): UsageLog {
    val last = log.alive.lastOrNull() ?: return log
    if (now <= last.lastSeenAt) return log
    return log.copy(alive = log.alive.dropLast(1) + last.copy(lastSeenAt = now))
  }

  /** 保存し直すほど生存の記録が進んだか（before は前に保存したもの） */
  fun touchWorthSaving(before: UsageLog, after: UsageLog): Boolean {
    val a = before.alive.lastOrNull()?.lastSeenAt ?: return after.alive.isNotEmpty()
    val b = after.alive.lastOrNull()?.lastSeenAt ?: return false
    return b - a >= TOUCH_SAVE_MS
  }

  /**
   * いま見ている登録アプリが変わった（NudgePolicy の watchingPackage。null はどれも見ていない）。
   * 前のアプリを離れ（使った時間と最後に離れた時刻）、新しいアプリに入る（開いた回数）
   */
  fun onWatching(log: UsageLog, pkg: String?, now: Long): UsageLog {
    val touched = touch(log, now)
    if (touched.open?.pkg == pkg) return touched
    val left = leave(touched, now)
    // つながったまま何十日も動いても古い日が残らないよう、入るたびに消す
    return if (pkg == null) left else prune(enter(left, pkg, now), now)
  }

  /** 「閉じる」・一歩の開く先を開いた。その日の閉じた回数を足す */
  fun onClose(log: UsageLog, pkg: String, now: Long): UsageLog {
    val touched = touch(log, now)
    return update(touched, DayClock.dayIndex(now), pkg) { it.copy(closes = it.closes + 1) }
  }

  /** KEEP_DAYS より古い日と生存の記録を消す */
  fun prune(log: UsageLog, now: Long): UsageLog {
    val oldest = DayClock.dayIndex(now) - KEEP_DAYS
    val from = DayClock.startOf(oldest)
    val days = log.days.filterKeys { it >= oldest }
    val alive = log.alive.filter { it.lastSeenAt >= from }.takeLast(MAX_SPANS)
    return if (days.size == log.days.size && alive.size == log.alive.size) log else log.copy(days = days, alive = alive)
  }

  private fun enter(log: UsageLog, pkg: String, now: Long): UsageLog =
    update(log, DayClock.dayIndex(now), pkg) { it.copy(opens = it.opens + 1) }.copy(open = OpenWatch(pkg, now))

  /** 見ていた途中を閉じる。使った時間は午前4時の区切りで日ごとに分ける */
  private fun leave(log: UsageLog, at: Long): UsageLog {
    val open = log.open ?: return log
    val end = maxOf(at, open.startedAt)
    var l = log.copy(open = null)
    var from = open.startedAt
    while (from < end) {
      val day = DayClock.dayIndex(from)
      val to = minOf(end, DayClock.startOf(day + 1))
      val ms = to - from
      l = update(l, day, open.pkg) { it.copy(usedMs = it.usedMs + ms) }
      from = to
    }
    return update(l, DayClock.dayIndex(end), open.pkg) { it.copy(lastLeftAt = end) }
  }

  private fun update(log: UsageLog, day: Long, pkg: String, f: (AppDay) -> AppDay): UsageLog {
    val apps = log.days[day] ?: emptyMap()
    return log.copy(days = log.days + (day to (apps + (pkg to f(apps[pkg] ?: AppDay())))))
  }
}
