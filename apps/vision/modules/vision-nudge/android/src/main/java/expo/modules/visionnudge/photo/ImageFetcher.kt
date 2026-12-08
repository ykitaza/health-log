package expo.modules.visionnudge.photo

import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit

/** 読めなかった理由（JS には ERR_PHOTO_<code> で渡す。画面は理由ごとに文を変えず、静かに「もう一度」を出す） */
class PhotoFailure(val code: String, message: String) : Exception(message)

/** 名前を引いた先のうち、インターネットの向こうのアドレスだけを使う。全部が内向きなら引けなかったことにする */
object PublicDns : Dns {
  override fun lookup(hostname: String): List<InetAddress> {
    val public = Dns.SYSTEM.lookup(hostname).filter { PhotoUrl.isPublic(it) }
    if (public.isEmpty()) throw UnknownHostException("内向きのアドレスしかないホストです")
    return public
  }
}

/** 上限まで読んで書き写す。上限を超えたら too_large。先頭のバイト（形を見分ける分）を返す */
fun copyCapped(input: InputStream, output: OutputStream, maxBytes: Long, headSize: Int = 16): ByteArray {
  val head = java.io.ByteArrayOutputStream()
  val buffer = ByteArray(64 * 1024)
  var total = 0L
  while (true) {
    val n = input.read(buffer)
    if (n < 0) break
    total += n
    if (total > maxBytes) throw PhotoFailure("too_large", "画像が大きすぎます")
    if (head.size() < headSize) head.write(buffer, 0, minOf(n, headSize - head.size()))
    output.write(buffer, 0, n)
  }
  if (total == 0L) throw PhotoFailure("empty", "中身がありません")
  return head.toByteArray()
}

/**
 * 届いた写真の画像を、本人の端末から読む（サーバーは取りに行かない）。
 * - https だけ。リダイレクトは自分でたどり、先ごとに URL の決まり（PhotoUrl）を確かめる（http への格下げもしない）。5回まで
 * - 名前を引いた先が内向きのアドレスなら読まない（PublicDns）
 * - Content-Type は image/jpeg・png・webp だけ、先頭のバイトも同じ形か確かめる。大きさは maxBytes まで、全体で 30 秒まで
 * - Cookie・認証の情報は送らない。User-Agent はアプリの名前だけ
 * 書き出したファイルは、呼ぶ側（JS）が縮め直して（EXIF も落ちる）から消す
 */
class ImageFetcher(
  private val client: OkHttpClient = defaultClient(),
  private val maxBytes: Long = MAX_BYTES,
  private val urlAllowed: (String) -> Boolean = PhotoUrl::allowed,
) {
  /** url の画像を dest に書き、形（jpeg・png・webp）を返す */
  fun fetch(url: String, dest: File): String {
    var current = url
    for (hop in 0..MAX_REDIRECTS) {
      if (!urlAllowed(current)) throw PhotoFailure("blocked_url", "使えない URL です")
      val request = Request.Builder().url(current).header("User-Agent", USER_AGENT)
        .header("Accept", "image/jpeg,image/png,image/webp").build()
      val next: String? = try {
        client.newCall(request).execute().use { res ->
          if (res.isRedirect) {
            val location = res.header("Location") ?: throw PhotoFailure("bad_response", "リダイレクトの先がありません")
            res.request.url.resolve(location)?.toString() ?: throw PhotoFailure("blocked_url", "使えない URL です")
          } else {
            if (!res.isSuccessful) throw PhotoFailure("http_error", "読めませんでした（" + res.code + "）")
            ImageSniff.typeOf(res.header("Content-Type")) ?: throw PhotoFailure("not_image", "画像ではありません")
            val body = res.body ?: throw PhotoFailure("empty", "中身がありません")
            if (body.contentLength() > maxBytes) throw PhotoFailure("too_large", "画像が大きすぎます")
            val head = try {
              dest.outputStream().use { out -> copyCapped(body.byteStream(), out, maxBytes) }
            } catch (e: Exception) {
              dest.delete()
              throw e
            }
            val kind = ImageSniff.kind(head)
            // Content-Type と中身の形は、どちらも JPEG・PNG・WebP のどれかであればよい（どのみち縮め直す）
            if (kind == null) {
              dest.delete()
              throw PhotoFailure("not_image", "画像ではありません")
            }
            return kind
          }
        }
      } catch (e: PhotoFailure) {
        dest.delete()
        throw e
      } catch (e: IOException) {
        dest.delete()
        throw PhotoFailure("network", "読めませんでした")
      }
      current = next ?: break
    }
    throw PhotoFailure("too_many_redirects", "リダイレクトが多すぎます")
  }

  companion object {
    const val MAX_BYTES = 10L * 1024 * 1024
    const val MAX_REDIRECTS = 5
    const val USER_AGENT = "Hinome/1.0 (Android; photo preview)"

    fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
      .followRedirects(false)
      .followSslRedirects(false)
      .dns(PublicDns)
      .connectTimeout(10, TimeUnit.SECONDS)
      .readTimeout(15, TimeUnit.SECONDS)
      .callTimeout(30, TimeUnit.SECONDS)
      .retryOnConnectionFailure(false)
      .build()
  }
}
