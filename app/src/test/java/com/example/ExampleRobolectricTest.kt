package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

  @Test
  fun `read string from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertEquals("Frosty Arrows", appName)
  }

  @Test
  fun `verify ad unit catalog matches configured production and test ids`() {
    assertEquals("ca-app-pub-4838407130795902/7588099876", AdUnitCatalog.PROD_BANNER)
    assertEquals("ca-app-pub-4838407130795902/5131833639", AdUnitCatalog.PROD_INTERSTITIAL)
    assertEquals("ca-app-pub-4838407130795902/5082190184", AdUnitCatalog.PROD_REWARDED_INTERSTITIAL)
    assertEquals("ca-app-pub-4838407130795902/7242991658", AdUnitCatalog.PROD_REWARDED_VIDEO)
    assertEquals("ca-app-pub-4838407130795902/6253343613", AdUnitCatalog.PROD_NATIVE_ADVANCED)
    assertEquals("ca-app-pub-4838407130795902/6399141281", AdUnitCatalog.PROD_APP_OPEN)
    assertEquals("ca-app-pub-3940256099942544/6300978111", AdUnitCatalog.TEST_BANNER)
  }
}
