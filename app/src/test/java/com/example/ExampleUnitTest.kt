package com.example

import org.junit.Assert.assertEquals
import org.junit.Test

class ExampleUnitTest {
  @Test
  fun addition_isCorrect() {
    assertEquals(4, 2 + 2)
  }

  @Test
  fun verifyAdUnitCatalogMatchesConfiguredIds() {
    assertEquals("ca-app-pub-4838407130795902~8310932253", AdUnitCatalog.PROD_APP_ID)
    assertEquals("ca-app-pub-4838407130795902/1863401414", AdUnitCatalog.PROD_BANNER)
    assertEquals("ca-app-pub-4838407130795902/1146437305", AdUnitCatalog.PROD_INTERSTITIAL)
    assertEquals("ca-app-pub-4838407130795902/1089375796", AdUnitCatalog.PROD_REWARDED_INTERSTITIAL)
    assertEquals("ca-app-pub-4838407130795902/8592461292", AdUnitCatalog.PROD_REWARDED_VIDEO)
    assertEquals("ca-app-pub-4838407130795902/5774726263", AdUnitCatalog.PROD_NATIVE_ADVANCED)
    assertEquals("ca-app-pub-4838407130795902/9522399581", AdUnitCatalog.PROD_APP_OPEN)
    assertEquals("ca-app-pub-3940256099942544/6300978111", AdUnitCatalog.TEST_BANNER)
    assertEquals("ca-app-pub-3940256099942544/5224354917", AdUnitCatalog.TEST_REWARDED_VIDEO)
  }
}
