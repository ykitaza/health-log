package expo.modules.visionnudge.photo

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import java.io.File

/**
 * 読んだ画像（届いた写真・共有で受け取った画像）を、写真として置く形に作り直す。
 * - 大きさだけを先に読み、画素が多すぎるもの（解凍爆弾）は読まない
 * - 長い辺 1600px（lib/photoSize.ts の MAX_EDGE と同じ）の JPEG に描き直す。EXIF（位置情報など）は写さない。向きだけは EXIF に合わせて回す
 * 元のファイルは消す
 */
object ImageNormalizer {
  const val MAX_EDGE = 1600
  const val MAX_PIXELS = 100_000_000L

  /** 長い辺を maxEdge 以上に保てる、いちばん大きい 2 のべき乗の間引き */
  fun sampleSize(width: Int, height: Int, maxEdge: Int = MAX_EDGE): Int {
    var sample = 1
    while (maxOf(width, height) / (sample * 2) >= maxEdge) sample *= 2
    return sample
  }

  fun normalize(source: File, dest: File): Map<String, Any> {
    try {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(source.path, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw PhotoFailure("not_image", "画像として読めません")
      if (bounds.outWidth.toLong() * bounds.outHeight > MAX_PIXELS) throw PhotoFailure("too_large", "画像が大きすぎます")
      val decoded = BitmapFactory.decodeFile(source.path, BitmapFactory.Options().apply {
        inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight)
      }) ?: throw PhotoFailure("not_image", "画像として読めません")
      val rotation = try {
        when (ExifInterface(source.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      } catch (e: Exception) {
        0f
      }
      val long = maxOf(decoded.width, decoded.height)
      val scale = if (long > MAX_EDGE) MAX_EDGE.toFloat() / long else 1f
      val matrix = Matrix().apply {
        postScale(scale, scale)
        postRotate(rotation)
      }
      val out = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
      if (out !== decoded) decoded.recycle()
      try {
        dest.outputStream().use { if (!out.compress(Bitmap.CompressFormat.JPEG, 85, it)) throw PhotoFailure("not_image", "書けませんでした") }
        return mapOf("uri" to android.net.Uri.fromFile(dest).toString(), "width" to out.width, "height" to out.height)
      } finally {
        out.recycle()
      }
    } catch (e: OutOfMemoryError) {
      dest.delete()
      throw PhotoFailure("too_large", "画像が大きすぎます")
    } catch (e: PhotoFailure) {
      dest.delete()
      throw e
    } finally {
      source.delete()
    }
  }
}
