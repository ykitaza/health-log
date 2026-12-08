package expo.modules.visionnudge

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppIconFilesTest {
  @Test
  fun fileNameHasPackageVersionAndSize() {
    assertEquals("com.google.android.youtube__1234_84.png", AppIconFiles.fileName("com.google.android.youtube", 1234, 84))
  }

  @Test
  fun sizeIsClamped() {
    assertEquals(16, AppIconFiles.clampSize(0))
    assertEquals(256, AppIconFiles.clampSize(10_000))
    assertEquals("a__1_256.png", AppIconFiles.fileName("a", 1, 9999))
  }

  @Test
  fun unsafeCharactersDoNotEscapeTheDirectory() {
    val name = AppIconFiles.fileName("../../x/y", 1, 32)
    assertFalse(name.contains("/"))
  }

  @Test
  fun staleIsOtherVersionsOfTheSameAppOnly() {
    val pkg = "com.twitter.android"
    assertTrue(AppIconFiles.isStale("com.twitter.android__9_84.png", pkg, 10))
    assertFalse(AppIconFiles.isStale("com.twitter.android__10_84.png", pkg, 10))
    assertFalse(AppIconFiles.isStale("com.twitter.android__10_64.png", pkg, 10))
    // 名前の頭が同じ別のアプリは消さない
    assertFalse(AppIconFiles.isStale("com.twitter.android.lite__9_84.png", pkg, 10))
  }

  @Test
  fun adaptiveLayersAreDrawnFullBleed() {
    // 108dp の層のうち 72dp が見える：正方形の 1/4 ずつ外まで描く
    assertArrayEquals(intArrayOf(-21, -21, 105, 105), AppIconFiles.adaptiveLayerBounds(84))
  }
}
