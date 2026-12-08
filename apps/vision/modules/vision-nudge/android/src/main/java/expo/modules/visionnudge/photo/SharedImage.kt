package expo.modules.visionnudge.photo

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import java.io.File
import java.util.UUID

/**
 * ほかのアプリから「共有」で受け取った画像（ACTION_SEND・MIME が image で始まるもの・1枚）。docs/vision-design.md の「共有で受け取る」。
 * - content:// だけを読む（file:// などのパスは読まない）。このアプリ自身の provider を指すものも読まない（アプリの中のファイルを読ませない）
 * - 上限（20MB）まで読み、先頭のバイトで JPEG・PNG・WebP か確かめてから、キャッシュに写す。JS が縮め直して（EXIF も落ちる）写真にし、写しは消す
 */
object SharedImage {
  const val MAX_BYTES = 20L * 1024 * 1024
  const val DIR = "shared-images"

  /** 共有の intent なら、画像の URI（EXTRA_STREAM、なければ ClipData の先頭）。ほかは null */
  fun uriOf(intent: Intent?): Uri? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    val type = intent.type ?: return null
    if (!type.startsWith("image/")) return null
    val stream: Uri? = if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }
    return stream ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
  }

  /** 読んでよい URI か。ダメなら理由（content 以外・自分の provider） */
  fun refusal(scheme: String?, providerPackage: String?, ownPackage: String): String? = when {
    scheme?.lowercase() != "content" -> "not_content"
    providerPackage == ownPackage -> "own_provider"
    else -> null
  }

  /** 画像をキャッシュに写し、file:// の URI と形を返す */
  fun copy(ctx: Context, uri: Uri): Map<String, Any> {
    val authority = uri.authority
    val provider = authority?.let {
      try {
        ctx.packageManager.resolveContentProvider(it, 0)?.packageName
      } catch (e: Exception) {
        null
      }
    }
    refusal(uri.scheme, provider, ctx.packageName)?.let { throw PhotoFailure(it, "読めない場所の画像です") }
    val declared = ctx.contentResolver.getType(uri)
    if (declared != null && !declared.startsWith("image/")) throw PhotoFailure("not_image", "画像ではありません")
    val dir = File(ctx.cacheDir, DIR).apply { mkdirs() }
    cleanOld(dir)
    val tmp = File(dir, UUID.randomUUID().toString() + ".tmp")
    try {
      val head = (ctx.contentResolver.openInputStream(uri) ?: throw PhotoFailure("unreadable", "読めませんでした")).use { input ->
        tmp.outputStream().use { out -> copyCapped(input, out, MAX_BYTES) }
      }
      val kind = ImageSniff.kind(head) ?: throw PhotoFailure("not_image", "画像ではありません")
      val dest = File(dir, tmp.nameWithoutExtension + "." + ImageSniff.extension(kind))
      if (!tmp.renameTo(dest)) throw PhotoFailure("unreadable", "読めませんでした")
      return mapOf("uri" to Uri.fromFile(dest).toString(), "kind" to kind)
    } catch (e: PhotoFailure) {
      tmp.delete()
      throw e
    } catch (e: SecurityException) {
      tmp.delete()
      throw PhotoFailure("unreadable", "読めませんでした")
    } catch (e: java.io.IOException) {
      tmp.delete()
      throw PhotoFailure("unreadable", "読めませんでした")
    }
  }

  /** 1日より古い写し（縮める前にアプリが止まったときの残り）を消す */
  fun cleanOld(dir: File, now: Long = System.currentTimeMillis()) {
    dir.listFiles()?.filter { now - it.lastModified() > 24L * 60 * 60 * 1000 }?.forEach { it.delete() }
  }
}
