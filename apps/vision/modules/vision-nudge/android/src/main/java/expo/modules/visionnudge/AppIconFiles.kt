package expo.modules.visionnudge

/**
 * アプリのアイコン（getAppIcon）のキャッシュのファイル名と、描く大きさ。Android に依存しない（AppIconFilesTest）。
 * ファイルは cacheDir/app-icons/<パッケージ名>__<versionCode>_<px>.png。アプリを更新したら versionCode が変わって描き直す
 */
object AppIconFiles {
  const val DIR = "app-icons"
  const val MIN_PX = 16
  const val MAX_PX = 256

  /** アダプティブアイコンの層は、見える範囲より上下左右に 1/4 ずつ大きい（AdaptiveIconDrawable の EXTRA_INSET_PERCENTAGE） */
  private const val ADAPTIVE_EXTRA_INSET = 0.25f

  private val UNSAFE = Regex("[^A-Za-z0-9._]")

  fun clampSize(px: Int): Int = px.coerceIn(MIN_PX, MAX_PX)

  /** 同じアプリのファイルの頭（古い版を消すときに使う）。パッケージ名に使えない字（/ など）は _ にする */
  fun prefix(packageName: String): String = packageName.replace(UNSAFE, "_") + "__"

  fun fileName(packageName: String, versionCode: Long, sizePx: Int): String =
    "${prefix(packageName)}${versionCode}_${clampSize(sizePx)}.png"

  /** 同じアプリの、いまの版でないファイルなら true（消してよい） */
  fun isStale(name: String, packageName: String, versionCode: Long): Boolean =
    name.startsWith(prefix(packageName)) && !name.startsWith("${prefix(packageName)}${versionCode}_")

  /**
   * アダプティブアイコンの層（背景・前景）を描く範囲（left, top, right, bottom）。
   * sizePx の正方形に、端末のマスク（Pixel なら丸）をかけずに全面に描く。角の丸みは RN の側で付ける
   */
  fun adaptiveLayerBounds(sizePx: Int): IntArray {
    val inset = Math.round(sizePx * ADAPTIVE_EXTRA_INSET)
    return intArrayOf(-inset, -inset, sizePx + inset, sizePx + inset)
  }
}
