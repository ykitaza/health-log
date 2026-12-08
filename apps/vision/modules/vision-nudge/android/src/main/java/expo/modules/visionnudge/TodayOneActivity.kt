package expo.modules.visionnudge

import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import org.json.JSONObject

/**
 * 今日のひとつ。透過のテーマの ReactActivity で、RN の部品 TodayOne（apps/vision/index.ts で AppRegistry に登録した
 * features/todayOne/TodayOneRoot）を出す。暗幕と下部シートは TodayOne が描く。
 * 選んだ場面と一歩は、起動の引数（initialProps。apps/vision/lib/todayOne.ts の TodayOneProps の形）で渡す。
 *
 * アプリのプロセスが動いていれば、JS はアプリと同じもの（ReactHost は1つ）を使うので、すぐ出る。
 * 止まっていれば JS の読み込みから待つ（どれくらいかは実機で測る）
 */
class TodayOneActivity : ReactActivity() {
  override fun getMainComponentName(): String = COMPONENT

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    object : DefaultReactActivityDelegate(this, COMPONENT) {
      override fun getLaunchOptions(): Bundle {
        val raw = this@TodayOneActivity.intent?.getStringExtra(EXTRA_PROPS) ?: return Bundle()
        return try {
          bundleOf(JSONObject(raw))
        } catch (e: Exception) {
          Bundle()
        }
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    // 前の状態から作り直さない（場面は起動の引数で毎回渡す）
    super.onCreate(null)
  }

  /** タスクの根なので、戻るでタスクを後ろに回さず、閉じる */
  override fun invokeDefaultOnBackPressed() {
    finish()
  }

  override fun finish() {
    super.finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }

  companion object {
    const val COMPONENT = "TodayOne"
    const val EXTRA_PROPS = "expo.modules.visionnudge.PROPS"

    fun intent(context: Context, propsJson: String): Intent =
      Intent(context, TodayOneActivity::class.java)
        .putExtra(EXTRA_PROPS, propsJson)
        // 前の今日のひとつが残っていれば、閉じてから新しく出す
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)

    /** JSON のオブジェクトを、RN の initialProps に渡せる Bundle にする（入れ子のオブジェクト・null・文字・数・真偽） */
    fun bundleOf(obj: JSONObject): Bundle {
      val bundle = Bundle()
      for (key in obj.keys()) {
        when (val v = obj.get(key)) {
          JSONObject.NULL -> bundle.putString(key, null)
          is JSONObject -> bundle.putBundle(key, bundleOf(v))
          is Boolean -> bundle.putBoolean(key, v)
          is Int -> bundle.putInt(key, v)
          is Long -> bundle.putDouble(key, v.toDouble())
          is Number -> bundle.putDouble(key, v.toDouble())
          else -> bundle.putString(key, v.toString())
        }
      }
      return bundle
    }
  }
}
