package expo.modules.visionnudge

import android.content.Context
import android.content.SharedPreferences
import expo.modules.visionnudge.policy.LastPick
import expo.modules.visionnudge.policy.NudgeCandidate
import expo.modules.visionnudge.policy.NudgeConfig
import expo.modules.visionnudge.policy.NudgeMode
import expo.modules.visionnudge.policy.NudgeStep
import expo.modules.visionnudge.policy.QuietHours
import expo.modules.visionnudge.policy.TodayPick
import expo.modules.visionnudge.policy.AliveSpan
import expo.modules.visionnudge.policy.AppDay
import expo.modules.visionnudge.policy.DayClock
import expo.modules.visionnudge.policy.NotificationPrefs
import expo.modules.visionnudge.policy.OpenWatch
import expo.modules.visionnudge.policy.UsageLog
import expo.modules.visionnudge.policy.UsageRecorder
import org.json.JSONArray
import org.json.JSONObject

/**
 * 端末の中だけに置くもの（SharedPreferences。同期しない）：
 * RN から渡された設定と候補（JSON のまま）、アプリごとの最後に出した日、最後に出した場面、
 * 1日×登録アプリの記録と見守りの生存の記録（UsageLog。60日より古いものは消す）。
 * ネイティブは端末の SQLite を読まないので、RN が保存・同期のあとに setConfig・setCandidates で写す
 */
class NudgeStore(context: Context) {
  private val prefs: SharedPreferences =
    context.applicationContext.getSharedPreferences("expo.modules.visionnudge", Context.MODE_PRIVATE)

  /** 開発用の APK で「20分」を縮める（config plugin が書く meta-data。なければ 20） */
  private val watchMinutes: Int = readWatchMinutes(context)

  fun saveConfig(json: String) {
    parseConfig(json, watchMinutes) // 形が違えば例外（保存しない）
    prefs.edit().putString(KEY_CONFIG, json).apply()
  }

  fun saveCandidates(json: String) {
    parseCandidates(json)
    prefs.edit().putString(KEY_CANDIDATES, json).apply()
  }

  fun config(): NudgeConfig =
    prefs.getString(KEY_CONFIG, null)?.let { runCatching { parseConfig(it, watchMinutes) }.getOrNull() }
      ?: NudgeConfig(emptyMap(), null, watchMinutes)

  fun candidatesJson(): String = prefs.getString(KEY_CANDIDATES, null) ?: "[]"

  /** RN から設定を受け取ったことがあるか（診断） */
  fun hasConfig(): Boolean = prefs.contains(KEY_CONFIG)

  /** 設定のアプリの名前（パッケージ名 → 名前。診断で「今日すでに出したアプリ」を名前で見せる） */
  fun appLabels(): Map<String, String> {
    val raw = prefs.getString(KEY_CONFIG, null) ?: return emptyMap()
    return runCatching {
      val apps = JSONObject(raw).getJSONArray("apps")
      (0 until apps.length()).associate { i ->
        val app = apps.getJSONObject(i)
        app.getString("packageName") to app.optString("label", "")
      }
    }.getOrDefault(emptyMap())
  }

  fun candidates(): List<NudgeCandidate> =
    prefs.getString(KEY_CANDIDATES, null)?.let { runCatching { parseCandidates(it) }.getOrNull() } ?: emptyList()

  fun lastShownDay(): Map<String, Long> {
    val obj = prefs.getString(KEY_LAST_SHOWN, null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return emptyMap()
    return obj.keys().asSequence().associateWith { obj.getLong(it) }
  }

  fun saveLastShownDay(value: Map<String, Long>) {
    prefs.edit().putString(KEY_LAST_SHOWN, JSONObject(value as Map<*, *>).toString()).apply()
  }

  fun lastPick(): LastPick? {
    val obj = prefs.getString(KEY_LAST_PICK, null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return null
    return LastPick(obj.getLong("dayIndex"), obj.getString("aspirationId"))
  }

  fun saveLastPick(value: LastPick) {
    val obj = JSONObject().put("dayIndex", value.dayIndex).put("aspirationId", value.aspirationId)
    prefs.edit().putString(KEY_LAST_PICK, obj.toString()).apply()
  }

  fun watchMinutes(): Int = watchMinutes

  /** 通知の設定（朝の通知・月曜の先週のまとめ）。既定は朝オン・月曜オフ */
  fun notificationPrefs(): NotificationPrefs = NotificationPrefs(
    morningNotOpened = prefs.getBoolean(KEY_NOTIFY_MORNING, true),
    mondaySummary = prefs.getBoolean(KEY_NOTIFY_MONDAY, false),
  )

  fun saveNotificationPrefs(morningNotOpened: Boolean, mondaySummary: Boolean) {
    prefs.edit()
      .putBoolean(KEY_NOTIFY_MORNING, morningNotOpened)
      .putBoolean(KEY_NOTIFY_MONDAY, mondaySummary)
      .apply()
  }

  /** 最後に朝の通知を送った日の番号（午前4時区切り）。未送信なら null */
  fun lastNotifiedDay(): Long? =
    if (prefs.contains(KEY_LAST_NOTIFIED_DAY)) prefs.getLong(KEY_LAST_NOTIFIED_DAY, Long.MIN_VALUE).takeIf { it != Long.MIN_VALUE } else null

  fun saveLastNotifiedDay(dayIndex: Long) {
    prefs.edit().putLong(KEY_LAST_NOTIFIED_DAY, dayIndex).apply()
  }

  /** 今日の記録を消す（最後に出した日と、最後に出した場面） */
  fun clearToday() {
    prefs.edit().remove(KEY_LAST_SHOWN).remove(KEY_LAST_PICK).apply()
  }

  /** 1日×登録アプリの記録と生存の記録（プロセスの中で1つを共有する。サービスとモジュールが同じものを読み書きする） */
  fun usage(): UsageLog = synchronized(USAGE_LOCK) { loadUsage() }

  /**
   * 記録を変えて保存する（読み・変え・書くを1つの鍵の中で）。変えた後のものを返す。
   * 生存の記録を進めただけ（touch）のときは、TOUCH_SAVE_MS ごとにしか書かない（forceSave が true なら未保存があれば必ず書く）
   */
  fun updateUsage(forceSave: Boolean = false, f: (UsageLog) -> UsageLog): UsageLog = synchronized(USAGE_LOCK) {
    val before = loadUsage()
    val after = f(before)
    if (after != before) cachedUsage = after
    if (shouldSaveUsage(before, after, savedUsage, forceSave)) {
      prefs.edit().putString(KEY_USAGE, usageJson(after)).apply()
      savedUsage = after
    }
    after
  }

  private fun loadUsage(): UsageLog {
    cachedUsage?.let { return it }
    val raw = prefs.getString(KEY_USAGE, null)
    val log = raw?.let { runCatching { parseUsage(it) }.getOrNull() } ?: UsageLog()
    cachedUsage = log
    savedUsage = log
    return log
  }

  /**
   * 最後の判定（診断）。登録したアプリの判定だけを残す（このアプリやホームに移ったときに上書きしない）。
   * パッケージ名は登録したアプリのものだけで、画面の中身は持たない
   */
  fun saveLastDecision(reason: String, launch: String?, packageName: String, candidateCount: Int, at: Long) {
    val obj = JSONObject()
      .put("reason", reason)
      .put("launch", launch ?: JSONObject.NULL)
      .put("packageName", packageName)
      .put("candidateCount", candidateCount)
      .put("at", at)
    prefs.edit().putString(KEY_LAST_DECISION, obj.toString()).apply()
  }

  fun lastDecision(): JSONObject? = prefs.getString(KEY_LAST_DECISION, null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  companion object {
    private const val KEY_CONFIG = "config"
    private const val KEY_CANDIDATES = "candidates"
    private const val KEY_LAST_SHOWN = "lastShownDay"
    private const val KEY_LAST_PICK = "lastPick"
    private const val KEY_LAST_DECISION = "lastDecision"
    private const val KEY_USAGE = "usage"
    private const val KEY_NOTIFY_MORNING = "notifyMorning"
    private const val KEY_NOTIFY_MONDAY = "notifyMonday"
    private const val KEY_LAST_NOTIFIED_DAY = "lastNotifiedDay"
    private val USAGE_LOCK = Any()
    /** 読んだ記録（プロセスの中で1つ）。savedUsage は最後に書いたもの */
    @Volatile private var cachedUsage: UsageLog? = null
    @Volatile private var savedUsage: UsageLog? = null
    const val TAG = "VisionNudge"
    const val META_WATCH_MINUTES = "expo.modules.visionnudge.WATCH_MINUTES"

    private fun readWatchMinutes(context: Context): Int {
      return try {
        val info = context.packageManager.getApplicationInfo(context.packageName, android.content.pm.PackageManager.GET_META_DATA)
        val raw = info.metaData?.get(META_WATCH_MINUTES)
        val value = when (raw) {
          is Int -> raw
          is String -> raw.toIntOrNull()
          else -> null
        }
        value?.takeIf { it in 1..240 } ?: NudgeConfig.DEFAULT_WATCH_MINUTES
      } catch (e: Exception) {
        NudgeConfig.DEFAULT_WATCH_MINUTES
      }
    }

    /** RN の setConfig の JSON（apps/vision/lib/nudgeBridge.ts の NudgeConfigInput） */
    fun parseConfig(json: String, watchMinutes: Int): NudgeConfig {
      val obj = JSONObject(json)
      val appsJson = obj.getJSONArray("apps")
      val apps = LinkedHashMap<String, NudgeMode>()
      for (i in 0 until appsJson.length()) {
        val app = appsJson.getJSONObject(i)
        val pkg = app.getString("packageName")
        require(pkg.isNotBlank() && pkg.length <= 200) { "packageName が正しくありません" }
        apps[pkg] = NudgeMode.fromWire(app.getString("mode"))
      }
      val quiet = QuietHours.parse(obj.optNullableString("quietStart"), obj.optNullableString("quietEnd"))
      return NudgeConfig(apps, quiet, watchMinutes)
    }

    /**
     * RN の setCandidates の JSON（apps/vision/lib/todayOne.ts の candidateOf の配列）：
     * { aspiration: { id, text, shortName, category, photoUri, realized }, steps: [TodayOneStep…] }。
     * steps は RN が並べた順（開く先のあるものを先に、することの最初の一歩・すぐできる一歩の並び順）で、その順を並び順にする。
     * practiceText（することの文）は版3から。前に保存した JSON にはないので、なければ null
     */
    fun parseCandidates(json: String): List<NudgeCandidate> {
      val arr = JSONArray(json)
      return (0 until arr.length()).map { i ->
        val c = arr.getJSONObject(i)
        val a = c.getJSONObject("aspiration")
        val stepsJson = c.optJSONArray("steps") ?: JSONArray()
        NudgeCandidate(
          id = a.getString("id"),
          text = a.getString("text"),
          shortName = a.optNullableString("shortName"),
          photoUri = a.optNullableString("photoUri"),
          hasRealized = a.optBoolean("realized", false),
          steps = (0 until stepsJson.length()).map { j ->
            val s = stepsJson.getJSONObject(j)
            NudgeStep(
              id = s.getString("id"),
              text = s.getString("text"),
              minutes = s.optInt("minutes", 5),
              targetKind = s.optString("targetKind", "none"),
              targetUrl = s.optNullableString("targetUrl"),
              targetPackage = s.optNullableString("targetPackage"),
              targetLabel = s.optNullableString("targetLabel"),
              sortOrder = j,
              practiceText = s.optNullableString("practiceText"),
            )
          },
        )
      }
    }

    /**
     * 今日のひとつ（TodayOne）に渡すもの（apps/vision/lib/todayOne.ts の TodayOneProps）：
     * RN が渡した候補の aspiration と、選んだ一歩をそのまま返す。
     * app は今日のひとつを出した登録アプリ（パッケージ名と名前。閉じた回数・今日の時間を読むため）。設定の「試す」では null
     */
    fun propsOf(pick: TodayPick, candidatesJson: String, app: Pair<String, String>? = null): JSONObject? {
      val arr = JSONArray(candidatesJson)
      for (i in 0 until arr.length()) {
        val c = arr.getJSONObject(i)
        val a = c.getJSONObject("aspiration")
        if (a.getString("id") != pick.candidate.id) continue
        val steps = c.optJSONArray("steps") ?: JSONArray()
        var step: Any = JSONObject.NULL
        for (j in 0 until steps.length()) {
          if (steps.getJSONObject(j).getString("id") == pick.step?.id) step = steps.getJSONObject(j)
        }
        val appJson: Any = app?.let { (pkg, label) -> JSONObject().put("packageName", pkg).put("label", label) } ?: JSONObject.NULL
        return JSONObject().put("aspiration", a).put("step", step).put("app", appJson)
      }
      return null
    }

    /**
     * 記録を JSON に：{"days":{"YYYY-MM-DD":{"<パッケージ名>":{"o":開いた,"c":閉じた,"u":使ったミリ秒,"l":最後に離れた時刻}}},
     * "open":{"pkg","at"}|null,"alive":[[つながった時刻,最後に動いていた時刻],…]}
     */
    fun usageJson(log: UsageLog): String {
      val days = JSONObject()
      for ((day, apps) in log.days.toSortedMap()) {
        val obj = JSONObject()
        for ((pkg, d) in apps) {
          obj.put(pkg, JSONObject().put("o", d.opens).put("c", d.closes).put("u", d.usedMs).put("l", d.lastLeftAt ?: JSONObject.NULL))
        }
        days.put(DayClock.dayKey(day), obj)
      }
      val alive = JSONArray()
      log.alive.forEach { alive.put(JSONArray().put(it.startedAt).put(it.lastSeenAt)) }
      return JSONObject()
        .put("days", days)
        .put("open", log.open?.let { JSONObject().put("pkg", it.pkg).put("at", it.startedAt) } ?: JSONObject.NULL)
        .put("alive", alive)
        .toString()
    }

    /** usageJson の逆。読めない日・項目は飛ばす */
    fun parseUsage(json: String): UsageLog {
      val obj = JSONObject(json)
      val days = LinkedHashMap<Long, Map<String, AppDay>>()
      obj.optJSONObject("days")?.let { daysJson ->
        for (key in daysJson.keys()) {
          val day = DayClock.dayIndexOf(key) ?: continue
          val appsJson = daysJson.optJSONObject(key) ?: continue
          days[day] = appsJson.keys().asSequence().mapNotNull { pkg ->
            val d = appsJson.optJSONObject(pkg) ?: return@mapNotNull null
            pkg to AppDay(
              opens = d.optInt("o", 0),
              closes = d.optInt("c", 0),
              usedMs = d.optLong("u", 0L),
              lastLeftAt = if (d.isNull("l")) null else d.optLong("l"),
            )
          }.toMap()
        }
      }
      val open = obj.optJSONObject("open")?.let { o ->
        if (o.isNull("pkg") || o.isNull("at")) return@let null
        runCatching { OpenWatch(o.getString("pkg"), o.getLong("at")) }.getOrNull()
      }
      val aliveJson = obj.optJSONArray("alive") ?: JSONArray()
      val alive = (0 until aliveJson.length()).mapNotNull { i ->
        val a = aliveJson.optJSONArray(i) ?: return@mapNotNull null
        if (a.length() < 2) return@mapNotNull null
        runCatching { AliveSpan(a.getLong(0), a.getLong(1)) }.getOrNull()
      }
      return UsageLog(days, open, alive)
    }

    /** 記録を SharedPreferences に書くべきか（touch だけのときは TOUCH_SAVE_MS ごと。forceSave なら未保存があれば必ず書く） */
    internal fun shouldSaveUsage(before: UsageLog, after: UsageLog, saved: UsageLog?, forceSave: Boolean): Boolean {
      if (forceSave) return after != saved
      if (after == before) return false
      val onlyTouched = after.days == before.days && after.open == before.open && after.alive.size == before.alive.size
      return !onlyTouched || UsageRecorder.touchWorthSaving(saved ?: before, after)
    }

    private fun JSONObject.optNullableString(key: String): String? = if (isNull(key)) null else optString(key)
  }
}
