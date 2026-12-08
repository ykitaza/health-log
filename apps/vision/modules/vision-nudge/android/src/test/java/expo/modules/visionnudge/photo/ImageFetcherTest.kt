package expo.modules.visionnudge.photo

import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.util.concurrent.TimeUnit

/**
 * 届いた写真を読む部品（ImageFetcher）。テストのサーバーは localhost の http なので、URL の決まりだけ差し替える
 * （そのサーバーの URL だけを通す）。https・内向きのアドレスの決まりは PhotoUrlTest で確かめる
 */
class ImageFetcherTest {
  @get:Rule val tmp = TemporaryFolder()
  private val server = MockWebServer()
  private val jpeg = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 0xe0.toByte()) + ByteArray(200) { 1 }

  @Before fun start() = server.start()
  @After fun stop() = server.shutdown()

  private fun fetcher(maxBytes: Long = 1000) = ImageFetcher(
    OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).callTimeout(5, TimeUnit.SECONDS).build(),
    maxBytes,
    urlAllowed = { it.startsWith(server.url("/").toString()) },
  )

  private fun image(bytes: ByteArray, type: String = "image/jpeg") =
    MockResponse().setHeader("Content-Type", type).setBody(Buffer().write(bytes))

  private fun failure(block: () -> Unit): String = (runCatching(block).exceptionOrNull() as PhotoFailure).code

  @Test
  fun 画像を読んで書き出す_Cookie_や認証は送らない() {
    server.enqueue(image(jpeg))
    val dest = tmp.newFile("a.tmp")
    assertEquals("jpeg", fetcher().fetch(server.url("/a.jpg").toString(), dest))
    assertEquals(jpeg.size.toLong(), dest.length())
    val req = server.takeRequest()
    assertEquals(ImageFetcher.USER_AGENT, req.getHeader("User-Agent"))
    assertEquals(null, req.getHeader("Cookie"))
    assertEquals(null, req.getHeader("Authorization"))
  }

  @Test
  fun リダイレクトは先ごとに確かめる() {
    server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/b.jpg"))
    server.enqueue(image(jpeg))
    assertEquals("jpeg", fetcher().fetch(server.url("/a.jpg").toString(), tmp.newFile()))
    // 決まりに合わない先（ほかのホスト・http の外）へのリダイレクトは読まない
    server.enqueue(MockResponse().setResponseCode(301).setHeader("Location", "http://169.254.169.254/latest/meta-data"))
    assertEquals("blocked_url", failure { fetcher().fetch(server.url("/c.jpg").toString(), tmp.newFile()) })
    assertEquals(3, server.requestCount)
  }

  @Test
  fun リダイレクトは5回まで() {
    repeat(7) { server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/loop")) }
    assertEquals("too_many_redirects", failure { fetcher().fetch(server.url("/loop").toString(), tmp.newFile()) })
  }

  @Test
  fun 画像でないもの_大きすぎるもの_読めないものは書き残さない() {
    server.enqueue(image("<html>".toByteArray(), "text/html"))
    server.enqueue(image("<svg></svg>".toByteArray(), "image/svg+xml"))
    server.enqueue(image("<html><script>".toByteArray(), "image/jpeg"))
    server.enqueue(image(jpeg + ByteArray(1000), "image/jpeg"))
    server.enqueue(MockResponse().setResponseCode(404))
    val url = server.url("/a.jpg").toString()
    val dests = List(5) { tmp.newFile() }
    assertEquals("not_image", failure { fetcher().fetch(url, dests[0]) })
    assertEquals("not_image", failure { fetcher().fetch(url, dests[1]) })
    assertEquals("not_image", failure { fetcher().fetch(url, dests[2]) })
    assertEquals("too_large", failure { fetcher().fetch(url, dests[3]) })
    assertEquals("http_error", failure { fetcher().fetch(url, dests[4]) })
    // 読めなかったら、書きかけのファイルも残さない
    for (d in dests) assertFalse(d.exists())
  }

  @Test
  fun 決まりに合わない_URL_は取りに行かない() {
    assertEquals("blocked_url", failure { ImageFetcher().fetch("http://example.com/a.jpg", tmp.newFile()) })
    assertEquals("blocked_url", failure { ImageFetcher().fetch("https://127.0.0.1/a.jpg", tmp.newFile()) })
    assertTrue(server.requestCount == 0)
  }
}
