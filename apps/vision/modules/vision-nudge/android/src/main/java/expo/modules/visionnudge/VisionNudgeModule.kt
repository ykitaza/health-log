package expo.modules.visionnudge

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.view.HapticFeedbackConstants
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.visionnudge.policy.DayClock
import expo.modules.visionnudge.policy.LastPick
import expo.modules.visionnudge.policy.LaunchOutcome
import expo.modules.visionnudge.policy.TodayLaunch
import expo.modules.visionnudge.policy.TodayUsage
import expo.modules.visionnudge.policy.UsageRecorder
import expo.modules.visionnudge.policy.UsageReport
import expo.modules.visionnudge.policy.WeekUsage
import expo.modules.visionnudge.photo.ImageFetcher
import expo.modules.visionnudge.photo.ImageNormalizer
import expo.modules.visionnudge.photo.PhotoFailure
import expo.modules.visionnudge.photo.SharedImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.util.UUID

/**
 * なりたい自分の「今日のひとつ」の JS から呼ぶ口。RN の側は apps/vision/lib/nudgeBridge.ts（名前 VisionNudge）。
 *
 * - 許可の状態（getStatus）と設定の画面（openSettings：制限付き設定のためのアプリ情報・ユーザー補助・他のアプリの上に表示）
 * - 出すアプリの候補（listLaunchableApps）とそのアイコン（getAppIcon）、出すアプリと出さない時間（setConfig）、今日のひとつの候補（setCandidates）
 * - 開く先：アプリを開く（openApp）、URL を開く（openUrl。アプリに絞れる）
 * - 今日のひとつを閉じる（closeTodayOne。数えない）、閉じてホームへ（closeToHome。数える）、数えるだけ（recordClose）・ホームへ（goHome）、
 *   判定を飛ばして今すぐ出す（showNow。古い名前 showTodayOneNow）
 * - 1日×登録アプリの記録を読む（getTodayUsage・getWeekUsage）
 * - 設定の診断（getDiagnostics）と、今日の記録を消す（clearToday）
 * - 写真：届いた写真の画像を端末で読む（downloadImage）、共有で受け取った画像を写す（takeSharedImage と、受け取ったときの onSharedImage）
 */
class VisionNudgeModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw NotReadyException()

  private val store by lazy { NudgeStore(context) }
  private val fetcher by lazy { ImageFetcher() }

  /** アプリが開いているときに届いた共有（OnNewIntent）。takeSharedImage で読んだら消す */
  @Volatile private var pendingShare: Intent? = null

  override fun definition() = ModuleDefinition {
    Name("VisionNudge")

    /** 共有で画像を受け取った（アプリが開いているとき）。JS は takeSharedImage で読む */
    Events("onSharedImage")

    OnNewIntent { intent ->
      if (SharedImage.uriOf(intent) != null) {
        pendingShare = intent
        sendEvent("onSharedImage", mapOf<String, Any>())
      }
    }

    /**
     * 共有で受け取った画像（起動したときの intent か、開いているときに届いたもの）を、アプリのキャッシュに写す。
     * 長い辺 1600px の JPEG に描き直す（EXIF は写さない。ImageNormalizer）。
     * 返すのは { uri（キャッシュの file://）, width, height } か、読めなければ { error }。受け取っていなければ null。1回読んだら消す
     */
    AsyncFunction("takeSharedImage") Coroutine { ->
      val activity = appContext.currentActivity
      val launched = activity?.intent?.takeIf { SharedImage.uriOf(it) != null }
      val intent = pendingShare ?: launched
      pendingShare = null
      // 読んだら Activity の intent から共有を外す（作り直したときに、もう一度受け取らない）
      if (launched != null) activity?.intent = Intent(Intent.ACTION_MAIN)
      val uri = SharedImage.uriOf(intent) ?: return@Coroutine null
      withContext(Dispatchers.IO) {
        try {
          val copied = File(Uri.parse(SharedImage.copy(context, uri)["uri"] as String).path!!)
          ImageNormalizer.normalize(copied, File(copied.parentFile, UUID.randomUUID().toString() + ".jpg"))
        } catch (e: PhotoFailure) {
          Log.i(NudgeStore.TAG, "共有の画像を読めませんでした（" + e.code + "）")
          mapOf("error" to e.code)
        }
      }
    }

    /**
     * 届いた写真の画像を、この端末から読む（ImageFetcher。https だけ・内向きのアドレスは読まない・10MB まで・30秒まで）。
     * 長い辺 1600px の JPEG に描き直す（EXIF は写さない）。返すのは { uri（キャッシュの file://）, width, height } か { error }。URL はログに出さない
     */
    AsyncFunction("downloadImage") Coroutine { url: String ->
      withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "photo-fetch").apply { mkdirs() }
        SharedImage.cleanOld(dir)
        val tmp = File(dir, UUID.randomUUID().toString() + ".tmp")
        try {
          fetcher.fetch(url, tmp)
          ImageNormalizer.normalize(tmp, File(dir, UUID.randomUUID().toString() + ".jpg"))
        } catch (e: PhotoFailure) {
          tmp.delete()
          Log.i(NudgeStore.TAG, "届いた写真を読めませんでした（" + e.code + "）")
          mapOf("error" to e.code)
        }
      }
    }

    /** 許可とサービスの状態（O2・E が開いたとき、前面に戻ったときに読む） */
    AsyncFunction("getStatus") {
      val ctx = context
      mapOf(
        "accessibility" to isAccessibilityEnabled(ctx),
        "overlay" to Settings.canDrawOverlays(ctx),
        // 制限付き設定を許したかは、Android の公開の API では読めない
        "restrictedAllowed" to null,
        "sdk" to Build.VERSION.SDK_INT,
        // ユーザー補助がオンでも、電池の節約などでサービスが止まっていると false
        "serviceRunning" to (NudgeAccessibilityService.instance != null),
        "watchMinutes" to store.watchMinutes(),
      )
    }

    /** 許可のお願い（O2）の設定の画面。appDetails（制限付き設定。右上の︙から）・accessibility・overlay */
    AsyncFunction("openSettings") { target: String ->
      val ctx = context
      val intent = when (target) {
        "appDetails" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
        "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))
        else -> throw InvalidInputException("openSettings", IllegalArgumentException(target))
      }
      if (!start(ctx, intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))) {
        // 端末によって画面がないときは、設定のトップを開く
        start(ctx, Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    /** ランチャーに出るアプリ（O1・F の「＋ アプリを追加」、一歩の開く先のアプリ）。このアプリは除く。名前の順 */
    AsyncFunction("listLaunchableApps") {
      val ctx = context
      val pm = ctx.packageManager
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(intent, 0)
        .mapNotNull { info ->
          val pkg = info.activityInfo?.packageName ?: return@mapNotNull null
          if (pkg == ctx.packageName) return@mapNotNull null
          pkg to info.loadLabel(pm).toString()
        }
        .distinctBy { it.first }
        .sortedBy { it.second }
        .map { (pkg, label) -> mapOf("packageName" to pkg, "label" to label) }
    }

    /**
     * アプリのアイコン（出すアプリ・アプリの候補・一歩の開く先のアプリ）。PNG に描いて cacheDir/app-icons に置き、file:// の URI を返す。
     * パッケージ名と versionCode と大きさで1つ（AppIconFiles）。入っていないアプリは null
     */
    AsyncFunction("getAppIcon") { packageName: String, sizePx: Int ->
      appIcon(context, packageName, AppIconFiles.clampSize(sizePx))
    }

    /** パッケージ名のアプリを開く（getLaunchIntentForPackage）。開けたら true */
    AsyncFunction("openApp") { packageName: String ->
      val ctx = context
      val launch = ctx.packageManager.getLaunchIntentForPackage(packageName) ?: return@AsyncFunction false
      start(ctx, launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** URL を開く。packageName があればそのアプリに絞り、開けなければ絞らずに開く。開けたら true */
    AsyncFunction("openUrl") { url: String, packageName: String? ->
      val ctx = context
      val uri = Uri.parse(url)
      val scheme = uri.scheme?.lowercase()
      if (scheme.isNullOrBlank() || scheme in BLOCKED_SCHEMES) return@AsyncFunction false
      val view = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (!packageName.isNullOrBlank() && start(ctx, Intent(view).setPackage(packageName))) return@AsyncFunction true
      start(ctx, view)
    }

    /** 出すアプリ・出し方・出さない時間（nudge_app と nudge_setting を写したもの。nudgeBridge.ts の NudgeConfigInput） */
    AsyncFunction("setConfig") { config: Map<String, Any?> ->
      try {
        store.saveConfig(JSONObject(config).toString())
      } catch (e: Exception) {
        throw InvalidInputException("setConfig", e)
      }
      NudgeAccessibilityService.refresh()
      NudgeNotifier.scheduleNext(context, store)
    }

    /** 通知の設定（朝の通知・月曜の先週のまとめ）を保存し、次の朝の予約を置き直す */
    AsyncFunction("setNotificationPrefs") { morningNotOpened: Boolean, mondaySummary: Boolean ->
      store.saveNotificationPrefs(morningNotOpened, mondaySummary)
      NudgeAccessibilityService.refresh()
      NudgeNotifier.scheduleNext(context, store)
    }

    /** 通知の許可があるか（Android 13 以降の POST_NOTIFICATIONS と、端末の通知設定） */
    AsyncFunction("getNotificationPermission") {
      NudgeNotifier.hasPermission(context)
    }

    /**
     * 今日のひとつの候補（出さないでない場面と一歩。lib/todayOne.ts の candidateOf の配列を JSON の文字列にしたもの）。
     * 配列のまま（List<Map<String, Any?>>）受け取ると、入れ子の null（category・photoUri）で Expo の変換が
     * 「Value is null, expected an Object」と失敗し、候補が届かない（NO_CANDIDATES）ので、文字列で受け取る
     */
    AsyncFunction("setCandidates") { candidatesJson: String ->
      try {
        store.saveCandidates(candidatesJson)
      } catch (e: Exception) {
        throw InvalidInputException("setCandidates", e)
      }
      NudgeAccessibilityService.refresh()
    }

    /**
     * 「閉じる」を1回数える（今日のひとつの「閉じる」・一歩の開く先を開いた）。packageName は今日のひとつを出した登録アプリ
     * （TodayOneProps の app。設定の「試す」から出したときは null で、数えない）。見ていたアプリを離れたことにする。
     * 返すのは閉じたあとの回数（登録アプリをまたいだ今日の合計・今週の合計・今週の日ごとの状態）。ホームへは行かない（C1 を見せてから goHome）
     */
    Function("recordClose") { packageName: String? ->
      recordClose(packageName)
    }

    /** ホームへ戻す（Intent.ACTION_MAIN＋CATEGORY_HOME）。今日のひとつが前にあれば閉じる */
    Function("goHome") {
      goHome()
    }

    /** 閉じた瞬間（C1）の触覚。Android 11 以降は CONFIRM、それより前は VIRTUAL_KEY。端末の触覚の設定に従う（performHapticFeedback） */
    Function("confirmHaptic") {
      val activity = appContext.currentActivity ?: return@Function false
      val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
      activity.runOnUiThread { activity.window?.decorView?.performHapticFeedback(constant) }
      true
    }

    /** 「閉じる」：数えて（recordClose）、ホームへ戻す（goHome）。閉じたあとの回数を返す */
    Function("closeToHome") { packageName: String? ->
      val counts = recordClose(packageName)
      goHome()
      counts
    }

    /**
     * 今日のこのアプリの記録：使った時間（見ている途中の分も）・開いた回数・閉じた回数（このアプリと、登録アプリをまたいだ合計）・
     * 最後に離れた時刻・〜ぶり（30分未満は null）・今日の残り（出さない時間の始まりまで。なければ 24:00）・きのうの状態
     */
    Function("getTodayUsage") { packageName: String ->
      val now = System.currentTimeMillis()
      todayMap(UsageReport.today(store.usage(), packageName, now, store.config().quiet, serviceAlive()))
    }

    /** 週（月曜の午前4時から）の日ごとの状態・使った時間・閉じた回数。packageName が null なら登録アプリをまたいだ合計。weekOffset は 0 が今週、-1 が先週 */
    Function("getWeekUsage") { packageName: String?, weekOffset: Int? ->
      weekMap(UsageReport.week(store.usage(), packageName, System.currentTimeMillis(), serviceAlive(), weekOffset ?: 0))
    }

    /** 今日のひとつを閉じる（暗幕・戻る・「このまま見る」、開く先を開いたあと）。数えない */
    Function("closeTodayOne") {
      val activity = appContext.currentActivity as? TodayOneActivity ?: return@Function false
      activity.runOnUiThread { activity.finish() }
      true
    }

    /**
     * 設定の「今日のひとつを試す」：判定を通さずに、今の候補から今日のひとつを出す。
     * 最後に出した日は残さない（1日の最初の1回は、このあとも出る）。出せなかったら理由（LaunchResult）を返す
     */
    AsyncFunction("showNow") {
      val outcome = showNow()
      mapOf("shown" to outcome.shown, "reason" to outcome.result.name)
    }

    /** 古い名前（開発用）。出せたら true */
    AsyncFunction("showTodayOneNow") {
      showNow().shown
    }

    /**
     * 設定の「今日のひとつの状態」：ネイティブが持っている設定のアプリ数・候補の場面数・サービスがつながっているか・
     * 今日すでに出したアプリ・最後の判定の理由
     */
    AsyncFunction("getDiagnostics") {
      val ctx = context
      val config = store.config()
      val labels = store.appLabels()
      val today = DayClock.dayIndex(System.currentTimeMillis())
      val shownToday = store.lastShownDay().filterValues { it == today }.keys.sorted().map { pkg ->
        mapOf("packageName" to pkg, "label" to (labels[pkg] ?: pkg))
      }
      val last = store.lastDecision()?.let { d ->
        val pkg = d.optString("packageName", "")
        mapOf(
          "reason" to d.optString("reason", ""),
          "launch" to (if (d.isNull("launch")) null else d.optString("launch")),
          "packageName" to pkg,
          "label" to (labels[pkg] ?: pkg),
          "candidateCount" to d.optInt("candidateCount", 0),
          "at" to d.optLong("at", 0L).toDouble(),
        )
      }
      mapOf(
        "configSaved" to store.hasConfig(),
        "appCount" to config.apps.size,
        "activeAppCount" to config.activePackages.size,
        "candidateCount" to store.candidates().size,
        "accessibility" to isAccessibilityEnabled(ctx),
        "serviceRunning" to (NudgeAccessibilityService.instance != null),
        "overlay" to Settings.canDrawOverlays(ctx),
        "today" to DayClock.dayKey(today),
        "shownToday" to shownToday,
        "lastDecision" to last,
      )
    }

    /** 今日の記録を消す（最後に出した日と、最後に出した場面）。つながっていれば、サービスのメモリーも消す */
    AsyncFunction("clearToday") {
      store.clearToday()
      NudgeAccessibilityService.clearToday()
      Log.i(NudgeStore.TAG, "今日の記録を消しました")
      Unit
    }
  }

  private fun serviceAlive(): Boolean = NudgeAccessibilityService.instance != null

  private fun recordClose(packageName: String?): Map<String, Any?> {
    val now = System.currentTimeMillis()
    val counted = !packageName.isNullOrBlank()
    val log = if (packageName.isNullOrBlank()) {
      store.usage()
    } else {
      store.updateUsage { UsageRecorder.onClose(it, packageName, now) }.also { NudgeAccessibilityService.onClosed(packageName) }
    }
    val alive = serviceAlive()
    val week = UsageReport.week(log, null, now, alive)
    Log.i(NudgeStore.TAG, "閉じた counted=${counted}")
    return mapOf(
      "counted" to counted,
      "closesToday" to UsageReport.day(log, DayClock.dayIndex(now), null, now, alive).closes,
      "closesThisWeek" to week.closes,
      "week" to weekMap(week),
    )
  }

  private fun goHome(): Boolean {
    val ctx = context
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val started = start(ctx, home)
    (appContext.currentActivity as? TodayOneActivity)?.let { a -> a.runOnUiThread { a.finish() } }
    return started
  }

  private fun weekMap(week: WeekUsage): Map<String, Any?> = mapOf(
    "start" to DayClock.dayKey(week.startDay),
    "closes" to week.closes,
    "usedMs" to week.usedMs.toDouble(),
    "days" to week.days.map { d ->
      mapOf(
        "day" to DayClock.dayKey(d.dayIndex),
        "weekday" to DayClock.weekdayOf(d.dayIndex),
        "state" to d.state.wire,
        "opens" to d.opens,
        "closes" to d.closes,
        "usedMs" to d.usedMs.toDouble(),
      )
    },
  )

  private fun todayMap(t: TodayUsage): Map<String, Any?> = mapOf(
    "day" to DayClock.dayKey(t.dayIndex),
    "usedMs" to t.usedMs.toDouble(),
    "opens" to t.opens,
    "closes" to t.closes,
    "closesAllApps" to t.closesAllApps,
    "lastLeftAt" to t.lastLeftAt?.toDouble(),
    "since" to t.since?.let { mapOf("ms" to it.ms.toDouble(), "from" to it.from.toDouble(), "kind" to it.kind.wire) },
    "remaining" to mapOf("ms" to t.remaining.ms.toDouble(), "endsAt" to hhmm(t.remaining.endMinute)),
    "yesterday" to t.yesterday.wire,
    "sessionMs" to t.sessionMs.toDouble(),
  )

  private fun hhmm(minute: Int): String = String.format(java.util.Locale.ROOT, "%02d:%02d", minute / 60, minute % 60)

  private fun showNow(): LaunchOutcome {
    val ctx = context
    val today = DayClock.dayIndex(System.currentTimeMillis())
    val json = store.candidatesJson()
    val candidates = runCatching { NudgeStore.parseCandidates(json) }.getOrDefault(emptyList())
    val outcome = TodayLaunch.launch(
      candidates, today, store.lastPick(),
      propsOf = { pick -> runCatching { NudgeStore.propsOf(pick, json)?.toString() }.getOrNull() },
      start = { props -> start(ctx, TodayOneActivity.intent(ctx, props)) },
    )
    val pick = outcome.pick
    if (outcome.shown && pick != null) store.saveLastPick(LastPick(today, pick.candidate.id))
    Log.i(NudgeStore.TAG, "試す launch=${outcome.result} candidates=${candidates.size}")
    return outcome
  }

  /** getAppIcon の中身。描いたファイルがあればそれを返す。同じアプリの古い版のファイルは消す */
  private fun appIcon(ctx: Context, packageName: String, size: Int): String? {
    val pm = ctx.packageManager
    val version = try {
      val info = pm.getPackageInfo(packageName, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    } catch (e: PackageManager.NameNotFoundException) {
      return null
    }
    val dir = File(ctx.cacheDir, AppIconFiles.DIR).apply { mkdirs() }
    val file = File(dir, AppIconFiles.fileName(packageName, version, size))
    if (file.length() > 0) return Uri.fromFile(file).toString()

    val drawable = try {
      pm.getApplicationIcon(packageName)
    } catch (e: PackageManager.NameNotFoundException) {
      return null
    }
    val bitmap = renderIcon(drawable, size)
    try {
      // 同時に呼ばれても半端なファイルを読ませないよう、別の名前に書いてから置き換える
      val tmp = File.createTempFile("icon", ".tmp", dir)
      tmp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
      if (!tmp.renameTo(file)) tmp.delete()
    } finally {
      bitmap.recycle()
    }
    dir.listFiles()?.filter { AppIconFiles.isStale(it.name, packageName, version) }?.forEach { it.delete() }
    return if (file.length() > 0) Uri.fromFile(file).toString() else null
  }

  /** アイコンを size の正方形に描く。アダプティブアイコンはマスクをかけずに背景と前景を全面に（角の丸みは RN の側） */
  private fun renderIcon(drawable: Drawable, size: Int): Bitmap {
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && drawable is AdaptiveIconDrawable) {
      val (l, t, r, b) = AppIconFiles.adaptiveLayerBounds(size)
      listOfNotNull(drawable.background, drawable.foreground).forEach { layer ->
        layer.setBounds(l, t, r, b)
        layer.draw(canvas)
      }
    } else {
      drawable.setBounds(0, 0, size, size)
      drawable.draw(canvas)
    }
    return bitmap
  }

  private fun start(ctx: Context, intent: Intent): Boolean = try {
    ctx.startActivity(intent)
    true
  } catch (e: ActivityNotFoundException) {
    false
  } catch (e: SecurityException) {
    false
  }

  companion object {
    /** 開く先にしない（apps/vision/lib/steps.ts の BLOCKED_SCHEMES と同じ） */
    private val BLOCKED_SCHEMES = setOf("http", "javascript", "data", "file", "content", "intent", "vbscript", "blob", "about", "android-app")

    /** 端末の設定で、このアプリのユーザー補助のサービスがオンか */
    fun isAccessibilityEnabled(ctx: Context): Boolean {
      val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
      val mine = ComponentName(ctx, NudgeAccessibilityService::class.java)
      return enabled.split(':').any { ComponentName.unflattenFromString(it) == mine }
    }
  }
}

class NotReadyException : CodedException("アプリの準備ができていません")
class InvalidInputException(name: String, cause: Throwable) : CodedException("${name} に渡したものの形が正しくありません（${cause.message}）", cause)
