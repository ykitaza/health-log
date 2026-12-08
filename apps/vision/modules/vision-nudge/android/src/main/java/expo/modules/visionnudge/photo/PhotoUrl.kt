package expo.modules.visionnudge.photo

import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress

/**
 * 届いた写真の画像の URL の決まり（サーバーの services/vision/vision/domain/photo_url.py、アプリの lib/photoUrl.ts と同じ。
 * testdata/vision/photo_urls.json で確かめる）。取りに行く前と、リダイレクトのたびに確かめる。
 * 名前を引いた先の IP は isPublic で確かめる（PublicDns。内向きの IP に向く名前で端末の中の機器を読ませない）
 */
object PhotoUrl {
  const val MAX_URL = 2000
  private val BLOCKED_HOSTS = setOf("localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback", "metadata.google.internal")
  private val BLOCKED_SUFFIXES = listOf(".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa",
    ".localdomain", ".test", ".invalid", ".example", ".onion", ".arpa")
  private val HOST = Regex("^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
  private val NUMERIC_LABEL = Regex("^(0x[0-9a-f]*|[0-9]+)$")
  private val BAD_CHARS = Regex("[\\s\\x00-\\x1f\\x7f\\\\]")

  fun allowed(url: String): Boolean {
    if (url.isEmpty() || url.length > MAX_URL || BAD_CHARS.containsMatchIn(url) || !url.startsWith("https://")) return false
    val authority = url.substring("https://".length).split('/', '?', '#', limit = 2)[0]
    if (authority.isEmpty() || authority.contains('@') || authority.startsWith("[")) return false
    var host = authority
    val colon = authority.lastIndexOf(':')
    if (colon >= 0) {
      val port = authority.substring(colon + 1)
      if (port.isNotEmpty() && port != "443") return false
      host = authority.substring(0, colon)
    }
    host = host.lowercase().removeSuffix(".")
    if (host.isEmpty() || !HOST.matches(host)) return false
    if (NUMERIC_LABEL.matches(host.substringAfterLast('.'))) return false
    if (host in BLOCKED_HOSTS || BLOCKED_SUFFIXES.any { host.endsWith(it) }) return false
    return true
  }

  /** インターネットの向こうのアドレスか（ループバック・プライベート・リンクローカル・CGNAT・ULA・マルチキャストなどは false） */
  fun isPublic(address: InetAddress): Boolean {
    if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress || address.isSiteLocalAddress ||
      address.isMulticastAddress) return false
    val b = address.address.map { it.toInt() and 0xff }
    return when (address) {
      is Inet4Address -> !(b[0] == 0 || b[0] == 10 || b[0] == 127 || (b[0] == 100 && b[1] in 64..127) || (b[0] == 169 && b[1] == 254) ||
        (b[0] == 172 && b[1] in 16..31) || (b[0] == 192 && b[1] == 168) || (b[0] == 192 && b[1] == 0 && b[2] == 0) ||
        (b[0] == 198 && b[1] in 18..19) || b[0] >= 224)
      is Inet6Address -> !((b[0] and 0xfe) == 0xfc || (b[0] == 0xfe && (b[1] and 0xc0) == 0x80) ||
        // IPv4 を埋めた形（::ffff:a.b.c.d・64:ff9b::a.b.c.d）は、中の IPv4 で決める
        (b.subList(0, 10).all { it == 0 } && b[10] == 0xff && b[11] == 0xff && !isPublic(InetAddress.getByAddress(address.address.copyOfRange(12, 16)))) ||
        (b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b && !isPublic(InetAddress.getByAddress(address.address.copyOfRange(12, 16)))))
      else -> false
    }
  }
}

/** 読んだバイトの形（JPEG・PNG・WebP）。Content-Type だけを信じず、先頭のバイトでも見分ける（lib/photoUrl.ts の sniffImage と同じ） */
object ImageSniff {
  private val TYPES = mapOf("image/jpeg" to "jpeg", "image/jpg" to "jpeg", "image/png" to "png", "image/webp" to "webp")

  fun typeOf(contentType: String?): String? = TYPES[(contentType ?: "").substringBefore(';').trim().lowercase()]

  fun kind(head: ByteArray): String? {
    fun at(i: Int, vararg bytes: Int) = head.size >= i + bytes.size && bytes.withIndex().all { (j, v) -> (head[i + j].toInt() and 0xff) == v }
    return when {
      at(0, 0xff, 0xd8, 0xff) -> "jpeg"
      at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) -> "png"
      at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50) -> "webp"
      else -> null
    }
  }

  fun extension(kind: String) = when (kind) { "png" -> "png"; "webp" -> "webp"; else -> "jpg" }
}
