package expo.modules.visionnudge

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * 朝の通知の定時チェック（ACTION_MORNING_CHECK）と、端末再起動・更新後の予約の張り直し（BOOT_COMPLETED / MY_PACKAGE_REPLACED）
 */
class NotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val store = NudgeStore(context)
    when (intent.action) {
      NudgeNotifier.ACTION_MORNING_CHECK -> {
        NudgeNotifier.checkAndNotify(context, store)
        NudgeNotifier.scheduleNext(context, store)
      }
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
        NudgeNotifier.scheduleNext(context, store)
      }
    }
  }
}
