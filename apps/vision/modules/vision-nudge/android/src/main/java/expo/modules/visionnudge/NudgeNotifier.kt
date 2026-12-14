package expo.modules.visionnudge

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.visionnudge.policy.DayClock
import expo.modules.visionnudge.policy.NotificationContent
import expo.modules.visionnudge.policy.NotificationPolicy

/**
 * 朝の通知（N1）と月曜の先週のまとめ（N1-月）のチャネル作成・表示・次の朝の予約（AlarmManager）。
 * 音・振動なし・バッジなし、ロック画面には出る（IMPORTANCE_DEFAULT）。
 * タップすると週のふりかえり（/week）を開く
 */
object NudgeNotifier {
  const val CHANNEL_ID = "vision_morning_reflection"
  const val ACTION_MORNING_CHECK = "expo.modules.visionnudge.ACTION_MORNING_CHECK"
  private const val NOTIFICATION_ID = 3601
  private const val REQUEST_CODE_ALARM = 3602
  private const val REQUEST_CODE_OPEN_WEEK = 3603
  private val ACCENT_GREEN = 0xFF2E7D4F.toInt()
  private val LOCK = Any()

  /** 通知の許可があるか（Android 13 以降の POST_NOTIFICATIONS と、端末の通知設定） */
  fun hasPermission(context: Context): Boolean {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    }
    return true
  }

  /** 朝の通知チャネルを作る（音なし・振動なし・バッジなし・ロック画面に出る） */
  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val channel = NotificationChannel(
      CHANNEL_ID,
      context.getString(R.string.vision_nudge_notification_channel_name),
      NotificationManager.IMPORTANCE_DEFAULT,
    ).apply {
      description = context.getString(R.string.vision_nudge_notification_channel_description)
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
    }
    nm.createNotificationChannel(channel)
  }

  /** 次の朝のチェックを AlarmManager（非厳密・SCHEDULE_EXACT_ALARM 不要）で予約する。両方オフなら消す */
  fun scheduleNext(context: Context, store: NudgeStore = NudgeStore(context), now: Long = System.currentTimeMillis()) {
    val appCtx = context.applicationContext
    val am = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pending = alarmPendingIntent(appCtx)
    val prefs = store.notificationPrefs()
    if (!prefs.morningNotOpened && !prefs.mondaySummary) {
      am.cancel(pending)
      return
    }
    val triggerAt = NotificationPolicy.nextTriggerAtMs(now, store.config().quiet, store.lastNotifiedDay())
    try {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
    } catch (e: Exception) {
      Log.w(NudgeStore.TAG, "朝の通知の予約ができませんでした", e)
    }
  }

  /** いま出すべき朝の通知があれば1回だけ出す。出したら true */
  fun checkAndNotify(context: Context, store: NudgeStore = NudgeStore(context), now: Long = System.currentTimeMillis()): Boolean {
    return synchronized(LOCK) {
      val appCtx = context.applicationContext
      val content = NotificationPolicy.evaluate(
        log = store.usage(),
        config = store.config(),
        appLabels = store.appLabels(),
        prefs = store.notificationPrefs(),
        now = now,
        serviceAlive = NudgeAccessibilityService.instance != null,
        lastNotifiedDayIndex = store.lastNotifiedDay(),
      ) ?: return false

      if (!hasPermission(appCtx)) {
        Log.i(NudgeStore.TAG, "通知の許可がないため送りませんでした")
        return false
      }
      if (!post(appCtx, content)) return false
      store.saveLastNotifiedDay(DayClock.dayIndex(now))
      Log.i(NudgeStore.TAG, "朝の通知を出しました day=${DayClock.dayKey(DayClock.dayIndex(now))}")
      true
    }
  }

  private fun post(context: Context, content: NotificationContent): Boolean {
    ensureChannel(context)
    val openWeek = openWeekPendingIntent(context)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIconRes(context))
      .setColor(ACCENT_GREEN)
      .setContentTitle(content.title)
      .setContentIntent(openWeek)
      .setAutoCancel(true)
      .setSilent(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

    if (content.body.isNotEmpty()) {
      builder.setContentText(content.body)
      builder.setStyle(NotificationCompat.BigTextStyle().bigText(content.body))
    }

    return try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
      true
    } catch (e: SecurityException) {
      Log.w(NudgeStore.TAG, "通知を出せませんでした（権限なし）", e)
      false
    } catch (e: Exception) {
      Log.w(NudgeStore.TAG, "通知を出せませんでした", e)
      false
    }
  }

  /** アプリのモノクロアイコン（Expo prebuild が生成する ic_launcher_monochrome）を優先し、なければモジュール内の単色アイコン */
  private fun smallIconRes(context: Context): Int {
    val mono = context.resources.getIdentifier("ic_launcher_monochrome", "mipmap", context.packageName)
    return if (mono != 0) mono else R.drawable.ic_vision_notification
  }

  /** 週のふりかえり（/week）を直接開く PendingIntent（dev は vision-dev://week、本番は vision://week） */
  private fun openWeekPendingIntent(context: Context): PendingIntent {
    val scheme = if (context.packageName.endsWith(".dev")) "vision-dev" else "vision"
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("$scheme://week"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context,
      REQUEST_CODE_OPEN_WEEK,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun alarmPendingIntent(context: Context): PendingIntent {
    val intent = Intent(context, NotificationReceiver::class.java).setAction(ACTION_MORNING_CHECK)
    return PendingIntent.getBroadcast(
      context,
      REQUEST_CODE_ALARM,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
