package expo.modules.visionnudge

import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import androidx.core.content.ContextCompat
import expo.modules.visionnudge.policy.DayClock
import expo.modules.visionnudge.policy.LastPick
import expo.modules.visionnudge.policy.LaunchOutcome
import expo.modules.visionnudge.policy.LaunchResult
import expo.modules.visionnudge.policy.NudgeConfig
import expo.modules.visionnudge.policy.NudgeDecision
import expo.modules.visionnudge.policy.NudgeEnv
import expo.modules.visionnudge.policy.NudgePolicy
import expo.modules.visionnudge.policy.NudgeReason
import expo.modules.visionnudge.policy.NudgeState
import expo.modules.visionnudge.policy.NotificationPolicy
import expo.modules.visionnudge.policy.TodayLaunch
import expo.modules.visionnudge.policy.UsageRecorder

/**
 * 前に出たアプリのパッケージ名を受け取り、NudgePolicy に聞いて、出すなら TodayOneActivity を起こす。
 *
 * - 受け取るのは画面の切り替わり（typeWindowStateChanged）の packageName と className（窓が Activity かを見るだけ）。画面の中身は読まない
 * - packageNames は、つながったときと設定が変わったときに、登録したアプリ・ホームアプリ・このアプリに絞る
 *   （setServiceInfo。docs/vision-design.md の「前面のアプリの検知」）
 * - 「20分見たら1回」は、登録アプリに入ったときに Handler でタイマーを置き、離れたら消す（ポーリングしない）
 * - 画面の消灯（ACTION_SCREEN_OFF）と点灯（ACTION_SCREEN_ON）は manifest に書けないので、つながっている間だけ受け取る
 * - 見ている登録アプリが変わるたびに、1日×登録アプリの記録（開いた回数・使った時間・最後に離れた時刻）を NudgeStore に残す。
 *   つながったとき・画面の点灯と消灯・出入りのたびに、見守りの生存の記録（UsageRecorder.touch）を進める
 */
class NudgeAccessibilityService : AccessibilityService() {
  private val handler = Handler(Looper.getMainLooper())
  private lateinit var store: NudgeStore
  private var config: NudgeConfig = NudgeConfig(emptyMap())
  private var state = NudgeState()
  private var homePackages: Set<String> = emptySet()
  private var candidateCount = 0
  private var timerPackage: String? = null
  private var screenOffRegistered = false
  /** 朝の通知のフォールバック確認をした日（同じ日に何度も評価しない） */
  private var lastNotificationCheckDay: Long? = null
  /** 「パッケージ名/クラス名」が Activity か（PackageManager を毎回引かない） */
  private val activityCache = HashMap<String, Boolean>()

  private val timer = Runnable {
    val pkg = timerPackage ?: return@Runnable
    timerPackage = null
    apply(NudgePolicy.onWatchTimer(pkg, System.currentTimeMillis(), config, env(), state), pkg)
  }

  private val screenOff = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (intent.action) {
        Intent.ACTION_SCREEN_OFF -> apply(NudgePolicy.onScreenOff(state), null)
        Intent.ACTION_SCREEN_ON -> {
          val now = System.currentTimeMillis()
          store.updateUsage { UsageRecorder.touch(it, now) }
          checkMorningNotification(now)
        }
      }
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    store = NudgeStore(this)
    state = NudgeState(lastShownDay = store.lastShownDay())
    // 前の動きで見ていた途中を閉じ、生存の記録を新しく始める（途切れた日は「記録なし」になる）
    store.updateUsage { UsageRecorder.onConnected(it, System.currentTimeMillis()) }
    reload()
    Log.i(TAG, "つながりました apps=${config.activePackages.size} candidates=$candidateCount")
    val filter = IntentFilter(Intent.ACTION_SCREEN_OFF).apply { addAction(Intent.ACTION_SCREEN_ON) }
    ContextCompat.registerReceiver(this, screenOff, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    screenOffRegistered = true
    instance = this
    val now = System.currentTimeMillis()
    checkMorningNotification(now)
    NudgeNotifier.scheduleNext(this, store, now)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return
    if (!::store.isInitialized) return
    // パッケージ名・クラス名は判定に使ったら捨てる（残すのは、登録したアプリの最後に出した日だけ）
    val isActivity = isActivityWindow(pkg, event.className?.toString())
    apply(NudgePolicy.onForeground(pkg, System.currentTimeMillis(), config, env(), state, isActivity), pkg)
  }

  override fun onInterrupt() {}

  override fun onUnbind(intent: Intent?): Boolean {
    shutdown()
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    shutdown()
    super.onDestroy()
  }

  private fun shutdown() {
    if (instance === this) instance = null
    if (::store.isInitialized) store.updateUsage(forceSave = true) { UsageRecorder.onShutdown(it, System.currentTimeMillis()) }
    handler.removeCallbacks(timer)
    timerPackage = null
    if (screenOffRegistered) {
      runCatching { unregisterReceiver(screenOff) }
      screenOffRegistered = false
    }
  }

  /**
   * 窓が pkg の Activity か。アプリの中の部品（FrameLayout・ダイアログなど）の切り替わりは false。
   * クラス名がない・パッケージが見えない（queries にない）ときは、今までどおり Activity とみなす
   */
  private fun isActivityWindow(pkg: String, className: String?): Boolean {
    if (className.isNullOrEmpty()) return true
    return activityCache.getOrPut("$pkg/$className") {
      try {
        packageManager.getActivityInfo(ComponentName(pkg, className), 0)
        true
      } catch (e: PackageManager.NameNotFoundException) {
        runCatching { packageManager.getPackageInfo(pkg, 0) }.isFailure
      }
    }
  }

  /** 設定と候補を読み直し、受け取るアプリを絞り直す（RN の setConfig・setCandidates のあと） */
  fun reload() {
    activityCache.clear()
    lastNotificationCheckDay = null
    config = store.config()
    candidateCount = store.candidates().size
    homePackages = resolveHomePackages()
    applyServiceInfo()
  }

  private fun checkMorningNotification(now: Long) {
    if (!::store.isInitialized) return
    val today = DayClock.dayIndex(now)
    if (lastNotificationCheckDay == today) return
    if (!NotificationPolicy.isDueNow(now, config.quiet, store.lastNotifiedDay())) return
    lastNotificationCheckDay = today
    NudgeNotifier.checkAndNotify(this, store, now)
    NudgeNotifier.scheduleNext(this, store, now)
  }

  private fun env() = NudgeEnv(
    selfPackage = packageName,
    ignoredPackages = IGNORED_PACKAGES,
    hasCandidates = candidateCount > 0,
  )

  private fun apply(decision: NudgeDecision, pkg: String?) {
    val now = System.currentTimeMillis()
    val before = state.lastShownDay
    val watchingBefore = state.watchingPackage
    state = decision.state
    // 記録は今日のひとつを起こす前に（TodayOne が開いた回数・今日の時間を読むので）
    val watching = state.watchingPackage
    store.updateUsage {
      if (watching != watchingBefore) UsageRecorder.onWatching(it, watching, now) else UsageRecorder.touch(it, now)
    }
    if (decision.cancelTimer) {
      handler.removeCallbacks(timer)
      timerPackage = null
    }
    val at = decision.timerAt
    if (at != null && pkg != null) {
      handler.removeCallbacks(timer)
      timerPackage = pkg
      handler.postDelayed(timer, (at - System.currentTimeMillis()).coerceAtLeast(0L))
    }
    var launch: LaunchResult? = null
    if (decision.show) {
      val outcome = show(now, pkg)
      launch = outcome.result
      // 1日の最初の1回の「最後に出した日」は、実際に起こせたときだけ残す
      state = NudgePolicy.afterLaunch(decision, pkg, now, outcome.shown)
    }
    if (state.lastShownDay != before) store.saveLastShownDay(state.lastShownDay)
    record(decision, pkg, launch, now)
  }

  /**
   * 判定の理由を出す（logcat の VisionNudge）。理由・登録したアプリか・候補の数だけ。
   * パッケージ名は登録したアプリのときだけ出し、診断のために最後の判定として残す
   */
  private fun record(decision: NudgeDecision, pkg: String?, launch: LaunchResult?, now: Long) {
    val registered = pkg != null && config.apps.containsKey(pkg)
    val app = if (registered) " app=$pkg" else ""
    val launched = if (launch != null) " launch=$launch" else ""
    Log.i(TAG, "判定 reason=${decision.reason} registered=$registered candidates=$candidateCount$app$launched")
    // アプリの中の部品の切り替わりは多いので、最後の判定（診断）には残さない
    if (registered && pkg != null && decision.reason != NudgeReason.NOT_ACTIVITY) store.saveLastDecision(decision.reason.name, launch?.name, pkg, candidateCount, now)
  }

  /** 今日の場面を選んで、今日のひとつを出す。起こせたかを返す */
  private fun show(now: Long, pkg: String?): LaunchOutcome {
    val today = DayClock.dayIndex(now)
    val candidatesJson = store.candidatesJson()
    val app = pkg?.let { it to (store.appLabels()[it]?.takeIf { l -> l.isNotEmpty() } ?: it) }
    val candidates = runCatching { NudgeStore.parseCandidates(candidatesJson) }.getOrDefault(emptyList())
    val outcome = TodayLaunch.launch(
      candidates, today, store.lastPick(),
      propsOf = { pick -> runCatching { NudgeStore.propsOf(pick, candidatesJson, app)?.toString() }.getOrNull() },
      start = { props ->
        try {
          startActivity(TodayOneActivity.intent(this, props))
          true
        } catch (e: Exception) {
          // 他のアプリの上に表示の許可がなく、バックグラウンドからの起動が止められたときなど
          Log.w(TAG, "今日のひとつを出せませんでした", e)
          false
        }
      },
    )
    val pick = outcome.pick
    if (outcome.shown && pick != null) store.saveLastPick(LastPick(today, pick.candidate.id))
    return outcome
  }

  /** 受け取るアプリを、登録したアプリ・ホームアプリ・このアプリに絞る */
  private fun applyServiceInfo() {
    val info = serviceInfo ?: return
    val packages = LinkedHashSet<String>()
    packages += config.activePackages
    packages += homePackages
    packages += packageName
    info.packageNames = packages.toTypedArray()
    serviceInfo = info
  }

  @Suppress("DEPRECATION")
  private fun resolveHomePackages(): Set<String> {
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    return packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
      .mapNotNull { it.activityInfo?.packageName }
      .toSet()
  }

  companion object {
    private const val TAG = NudgeStore.TAG
    private val IGNORED_PACKAGES = setOf("com.android.systemui")

    @Volatile
    var instance: NudgeAccessibilityService? = null
      private set

    /** つながっていれば、設定と候補を読み直させる */
    fun refresh() {
      val service = instance ?: return
      service.handler.post { service.reload() }
    }

    /**
     * 今日のひとつの「閉じる」・一歩の開く先を開いた（VisionNudgeModule.recordClose）。見ていたアプリを離れたことにする
     * （使った時間を切り、20分のタイマーを消す。戻ってきたら入り直し）。すでに別の登録アプリへ移っていれば消さない
     */
    fun onClosed(packageName: String) {
      val service = instance ?: return
      service.handler.post {
        if (service.state.watchingPackage == packageName) {
          service.apply(NudgePolicy.onClosed(service.state), null)
        }
      }
    }

    /** つながっていれば、メモリーの今日の記録（最後に出した日・見ていた状態）も消す。端末の記録は NudgeStore.clearToday */
    fun clearToday() {
      val service = instance ?: return
      service.handler.post {
        service.state = NudgePolicy.clearToday(service.state)
        service.handler.removeCallbacks(service.timer)
        service.timerPackage = null
      }
    }
  }
}
