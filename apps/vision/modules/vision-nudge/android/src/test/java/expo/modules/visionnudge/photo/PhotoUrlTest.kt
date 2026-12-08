package expo.modules.visionnudge.photo

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.InetAddress

/** 届いた写真の URL の決まり（testdata/vision/photo_urls.json。サーバー・アプリと同じケース）と、名前を引いた先・画像の形 */
class PhotoUrlTest {
  private fun testdata(): JSONObject {
    val dir = System.getProperty("visionTestdata") ?: error("visionTestdata が渡されていません（android/build.gradle）")
    return JSONObject(File(dir, "photo_urls.json").readText())
  }

  @Test
  fun 共有のケースと同じ結果() {
    val data = testdata()
    assertEquals(PhotoUrl.MAX_URL, data.getInt("max_length"))
    val cases = data.getJSONArray("cases")
    for (i in 0 until cases.length()) {
      val c = cases.getJSONObject(i)
      assertEquals(c.getString("note"), c.getBoolean("ok"), PhotoUrl.allowed(c.getString("url")))
    }
  }

  private fun ip(text: String) = InetAddress.getByName(text)

  @Test
  fun 内向きのアドレスは使わない() {
    for (a in listOf("127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1",
      "0.0.0.0", "224.0.0.1", "::1", "fe80::1", "fd00::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:192.168.0.1", "64:ff9b::a9fe:a9fe")) {
      assertFalse(a, PhotoUrl.isPublic(ip(a)))
    }
    for (a in listOf("8.8.8.8", "151.101.1.69", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8")) {
      assertTrue(a, PhotoUrl.isPublic(ip(a)))
    }
  }

  @Test
  fun 画像の形を先頭のバイトで見分ける() {
    fun bytes(vararg b: Int) = ByteArray(b.size) { b[it].toByte() }
    assertEquals("jpeg", ImageSniff.kind(bytes(0xff, 0xd8, 0xff, 0xe0)))
    assertEquals("png", ImageSniff.kind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)))
    assertEquals("webp", ImageSniff.kind(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50)))
    assertNull(ImageSniff.kind("<html>".toByteArray()))
    assertNull(ImageSniff.kind("<svg ".toByteArray()))
    assertNull(ImageSniff.kind("GIF89a".toByteArray()))
    assertNull(ImageSniff.kind(bytes(0xff, 0xd8)))
    assertEquals("jpeg", ImageSniff.typeOf("image/jpeg; charset=binary"))
    assertNull(ImageSniff.typeOf("image/svg+xml"))
    assertNull(ImageSniff.typeOf(null))
  }

  @Test
  fun 間引きは長い辺を_1600_以上に保つ() {
    assertEquals(1, ImageNormalizer.sampleSize(1600, 1200))
    assertEquals(1, ImageNormalizer.sampleSize(3199, 2000))
    assertEquals(2, ImageNormalizer.sampleSize(3200, 2400))
    assertEquals(4, ImageNormalizer.sampleSize(8000, 6000))
    assertEquals(1, ImageNormalizer.sampleSize(800, 600))
  }

  @Test
  fun 上限を超えたら読むのをやめる() {
    val out = ByteArrayOutputStream()
    val head = copyCapped(ByteArrayInputStream(ByteArray(100) { 7 }), out, 100)
    assertEquals(16, head.size)
    assertEquals(100, out.size())
    val e = runCatching { copyCapped(ByteArrayInputStream(ByteArray(101)), ByteArrayOutputStream(), 100) }.exceptionOrNull()
    assertEquals("too_large", (e as PhotoFailure).code)
    assertEquals("empty", (runCatching { copyCapped(ByteArrayInputStream(ByteArray(0)), ByteArrayOutputStream(), 100) }.exceptionOrNull() as PhotoFailure).code)
  }

  @Test
  fun 共有で読むのは_content_だけで_自分の_provider_は読まない() {
    assertNull(SharedImage.refusal("content", "com.google.android.apps.photos", "com.ykitaza.vision"))
    assertNull(SharedImage.refusal("content", null, "com.ykitaza.vision"))
    assertEquals("not_content", SharedImage.refusal("file", null, "com.ykitaza.vision"))
    assertEquals("not_content", SharedImage.refusal(null, null, "com.ykitaza.vision"))
    assertEquals("not_content", SharedImage.refusal("https", null, "com.ykitaza.vision"))
    assertEquals("own_provider", SharedImage.refusal("content", "com.ykitaza.vision", "com.ykitaza.vision"))
  }
}
