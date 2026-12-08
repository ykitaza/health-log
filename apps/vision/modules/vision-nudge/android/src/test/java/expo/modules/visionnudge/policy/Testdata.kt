package expo.modules.visionnudge.policy

import org.json.JSONObject
import java.io.File
import java.time.OffsetDateTime

/** testdata/vision の表を読む（場所は android/build.gradle の systemProperty visionTestdata） */
internal object Testdata {
  fun read(name: String): JSONObject {
    val dir = System.getProperty("visionTestdata") ?: error("visionTestdata が渡されていません（android/build.gradle）")
    return JSONObject(File(dir, name).readText())
  }

  fun epochMs(iso: String): Long = OffsetDateTime.parse(iso).toInstant().toEpochMilli()
}

internal fun JSONObject.optStringOrNull(key: String): String? = if (isNull(key) || !has(key)) null else getString(key)
