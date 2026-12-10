package com.example

import android.app.Activity
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdLoader
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.appopen.AppOpenAd
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import com.google.android.gms.ads.nativead.NativeAd
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

data class NativeBannerState(
  val visible: Boolean = false,
  val loaded: Boolean = false,
  val unitId: String = "",
)

data class NativeAdvancedUiState(
  val nativeAd: NativeAd? = null,
  val menuVisible: Boolean = true,
)

enum class RewardedLoadState {
  IDLE,
  LOADING,
  READY,
  ERROR,
}

object AdUnitCatalog {
  // Official Google Mobile Ads Android Test Ad Unit IDs (development mode only)
  const val TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713"
  const val TEST_BANNER = "ca-app-pub-3940256099942544/6300978111"
  const val TEST_INTERSTITIAL = "ca-app-pub-3940256099942544/1033173712"
  const val TEST_REWARDED_INTERSTITIAL = "ca-app-pub-3940256099942544/5354046379"
  const val TEST_REWARDED_VIDEO = "ca-app-pub-3940256099942544/5224354917"
  const val TEST_NATIVE_ADVANCED = "ca-app-pub-3940256099942544/2247696110"
  const val TEST_APP_OPEN = "ca-app-pub-3940256099942544/9257395921"

  // Production Google AdMob IDs
  const val PROD_APP_ID = "ca-app-pub-4838407130795902~8310932253"
  const val PROD_BANNER = "ca-app-pub-4838407130795902/1863401414"
  const val PROD_INTERSTITIAL = "ca-app-pub-4838407130795902/1146437305"
  const val PROD_REWARDED_INTERSTITIAL = "ca-app-pub-4838407130795902/1089375796"
  const val PROD_REWARDED_VIDEO = "ca-app-pub-4838407130795902/8592461292"
  const val PROD_NATIVE_ADVANCED = "ca-app-pub-4838407130795902/5774726263"
  const val PROD_APP_OPEN = "ca-app-pub-4838407130795902/9522399581"
}

class AndroidAdMobBridge(
  private val activity: Activity,
  private val webViewProvider: () -> WebView?,
) {
  // Use Google Test IDs only in debug/development builds; always use production IDs in release builds
  private val useTestIds: Boolean = BuildConfig.DEBUG

  @Volatile private var sdkInitialized: Boolean = false
  @Volatile private var isDestroyed: Boolean = false
  @Volatile private var isShowingFullScreenAd: Boolean = false

  private var appOpenAd: AppOpenAd? = null
  private var isLoadingAppOpen: Boolean = false

  private var interstitialAd: InterstitialAd? = null
  private var isLoadingInterstitial: Boolean = false

  private var rewardedAd: RewardedAd? = null
  private var rewardedLoadState: RewardedLoadState = RewardedLoadState.IDLE
  private var rewardedErrorReason: String = ""
  private var rewardedRetryAttempt: Int = 0

  private var rewardedInterstitialAd: RewardedInterstitialAd? = null
  private var isLoadingRewardedInterstitial: Boolean = false

  private var isLoadingNativeAd: Boolean = false
  private var bannerAdView: AdView? = null

  private val mainHandler = Handler(Looper.getMainLooper())
  private var rewardedRetryRunnable: Runnable? = null
  private var networkCallback: ConnectivityManager.NetworkCallback? = null

  private val _bannerState = MutableStateFlow(NativeBannerState())
  val bannerState: StateFlow<NativeBannerState> = _bannerState.asStateFlow()

  private val _nativeState = MutableStateFlow(NativeAdvancedUiState())
  val nativeState: StateFlow<NativeAdvancedUiState> = _nativeState.asStateFlow()

  fun initializeAds() {
    activity.runOnUiThread {
      if (isDestroyed) return@runOnUiThread
      registerNetworkMonitor()
      try {
        MobileAds.initialize(activity) {
          if (isDestroyed) return@initialize
          sdkInitialized = true
          if (rewardedAd == null && rewardedLoadState == RewardedLoadState.ERROR) {
            rewardedRetryAttempt = 0
          }
          preloadRewardedVideo()
          preloadInterstitial()
          preloadRewardedInterstitial()
          preloadAppOpen()
          preloadNativeAdvanced()
        }
      } catch (t: Throwable) {
        rewardedLoadState = RewardedLoadState.ERROR
        rewardedErrorReason = t.message ?: "Ad SDK unavailable"
        notifyRewardedStateToJs()
      }
      preloadRewardedVideo()
    }
  }

  private fun isNetworkAvailable(): Boolean {
    return try {
      val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        ?: return true
      val network = cm.activeNetwork ?: return false
      val caps = cm.getNetworkCapabilities(network) ?: return false
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    } catch (_: Throwable) {
      true
    }
  }

  private fun registerNetworkMonitor() {
    if (networkCallback != null) return
    try {
      val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        ?: return
      val cb = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
          mainHandler.post {
            if (!isDestroyed) {
              if (rewardedAd == null && rewardedLoadState != RewardedLoadState.LOADING) {
                rewardedRetryAttempt = 0
                preloadRewardedVideo()
              }
              if (interstitialAd == null && !isLoadingInterstitial) {
                preloadInterstitial()
              }
              if (rewardedInterstitialAd == null && !isLoadingRewardedInterstitial) {
                preloadRewardedInterstitial()
              }
              if (_nativeState.value.nativeAd == null && !isLoadingNativeAd) {
                preloadNativeAdvanced()
              }
            }
          }
        }

        override fun onLost(network: Network) {
          mainHandler.post {
            if (!isDestroyed && rewardedAd == null) {
              rewardedLoadState = RewardedLoadState.ERROR
              rewardedErrorReason = "No internet connection"
              notifyRewardedStateToJs()
            }
          }
        }
      }
      cm.registerDefaultNetworkCallback(cb)
      networkCallback = cb
    } catch (_: Throwable) {
      // Ignore on restricted devices
    }
  }

  private fun activeBannerId() =
    if (useTestIds) AdUnitCatalog.TEST_BANNER else AdUnitCatalog.PROD_BANNER

  private fun activeInterstitialId() =
    if (useTestIds) AdUnitCatalog.TEST_INTERSTITIAL else AdUnitCatalog.PROD_INTERSTITIAL

  private fun activeRewardedVideoId() =
    if (useTestIds) AdUnitCatalog.TEST_REWARDED_VIDEO else AdUnitCatalog.PROD_REWARDED_VIDEO

  private fun activeRewardedInterstitialId() =
    if (useTestIds) AdUnitCatalog.TEST_REWARDED_INTERSTITIAL else AdUnitCatalog.PROD_REWARDED_INTERSTITIAL

  private fun activeNativeAdvancedId() =
    if (useTestIds) AdUnitCatalog.TEST_NATIVE_ADVANCED else AdUnitCatalog.PROD_NATIVE_ADVANCED

  private fun activeAppOpenId() =
    if (useTestIds) AdUnitCatalog.TEST_APP_OPEN else AdUnitCatalog.PROD_APP_OPEN

  fun getOrCreateBannerView(unitId: String = activeBannerId()): AdView {
    val resolvedUnitId = activeBannerId()
    val existing = bannerAdView
    if (existing != null && existing.adUnitId == resolvedUnitId) {
      (existing.parent as? ViewGroup)?.removeView(existing)
      return existing
    }
    (existing?.parent as? ViewGroup)?.removeView(existing)
    existing?.destroy()
    return AdView(activity).apply {
      setAdSize(AdSize.BANNER)
      adUnitId = resolvedUnitId
      adListener = object : AdListener() {
        override fun onAdLoaded() {
          _bannerState.value = _bannerState.value.copy(loaded = true, unitId = resolvedUnitId)
        }

        override fun onAdFailedToLoad(error: LoadAdError) {
          _bannerState.value = _bannerState.value.copy(loaded = false, unitId = resolvedUnitId)
        }
      }
      loadAd(AdRequest.Builder().build())
      bannerAdView = this
    }
  }

  private fun preloadAppOpen() {
    if (isDestroyed || appOpenAd != null || isLoadingAppOpen || !isNetworkAvailable()) return
    isLoadingAppOpen = true
    try {
      AppOpenAd.load(
        activity,
        activeAppOpenId(),
        AdRequest.Builder().build(),
        object : AppOpenAd.AppOpenAdLoadCallback() {
          override fun onAdLoaded(ad: AppOpenAd) {
            isLoadingAppOpen = false
            appOpenAd = ad
          }

          override fun onAdFailedToLoad(err: LoadAdError) {
            isLoadingAppOpen = false
            appOpenAd = null
          }
        },
      )
    } catch (_: Throwable) {
      isLoadingAppOpen = false
      appOpenAd = null
    }
  }

  private fun preloadInterstitial() {
    if (isDestroyed || interstitialAd != null || isLoadingInterstitial || !isNetworkAvailable()) return
    isLoadingInterstitial = true
    try {
      InterstitialAd.load(
        activity,
        activeInterstitialId(),
        AdRequest.Builder().build(),
        object : InterstitialAdLoadCallback() {
          override fun onAdLoaded(ad: InterstitialAd) {
            isLoadingInterstitial = false
            interstitialAd = ad
          }

          override fun onAdFailedToLoad(err: LoadAdError) {
            isLoadingInterstitial = false
            interstitialAd = null
          }
        },
      )
    } catch (_: Throwable) {
      isLoadingInterstitial = false
      interstitialAd = null
    }
  }

  private fun preloadNativeAdvanced() {
    if (isDestroyed || _nativeState.value.nativeAd != null || isLoadingNativeAd || !isNetworkAvailable()) {
      return
    }
    isLoadingNativeAd = true
    try {
      val loader = AdLoader.Builder(activity, activeNativeAdvancedId())
        .forNativeAd { ad ->
          if (isDestroyed) {
            ad.destroy()
            return@forNativeAd
          }
          isLoadingNativeAd = false
          _nativeState.value.nativeAd?.destroy()
          _nativeState.value = _nativeState.value.copy(nativeAd = ad)
          notifyNativeVisibilityToJs()
        }
        .withAdListener(object : AdListener() {
          override fun onAdFailedToLoad(err: LoadAdError) {
            isLoadingNativeAd = false
            _nativeState.value = _nativeState.value.copy(nativeAd = null)
            notifyNativeVisibilityToJs()
          }
        })
        .build()
      loader.loadAd(AdRequest.Builder().build())
    } catch (_: Throwable) {
      isLoadingNativeAd = false
    }
  }

  private fun notifyNativeVisibilityToJs() {
    val active = _nativeState.value.menuVisible && _nativeState.value.nativeAd != null
    activity.runOnUiThread {
      webViewProvider()?.evaluateJavascript(
        "window.onNativeAdVisibleChanged && window.onNativeAdVisibleChanged($active);",
        null,
      )
    }
  }

  private fun cancelRewardedRetry() {
    rewardedRetryRunnable?.let { mainHandler.removeCallbacks(it) }
    rewardedRetryRunnable = null
  }

  private fun scheduleRewardedRetry() {
    if (isDestroyed) return
    cancelRewardedRetry()
    val delayMs = when (rewardedRetryAttempt) {
      0 -> 3_000L
      1 -> 6_000L
      2 -> 12_000L
      3 -> 20_000L
      else -> 30_000L
    }
    rewardedRetryAttempt = (rewardedRetryAttempt + 1).coerceAtMost(5)
    val runnable = Runnable {
      if (!isDestroyed && rewardedAd == null) {
        preloadRewardedVideo()
      }
    }
    rewardedRetryRunnable = runnable
    mainHandler.postDelayed(runnable, delayMs)
  }

  private fun preloadRewardedVideo() {
    if (isDestroyed) return
    if (rewardedAd != null) {
      rewardedLoadState = RewardedLoadState.READY
      rewardedErrorReason = ""
      notifyRewardedStateToJs()
      return
    }
    if (rewardedLoadState == RewardedLoadState.LOADING) {
      return
    }
    if (!isNetworkAvailable()) {
      rewardedLoadState = RewardedLoadState.ERROR
      rewardedErrorReason = "No internet connection"
      notifyRewardedStateToJs()
      scheduleRewardedRetry()
      return
    }

    cancelRewardedRetry()
    rewardedLoadState = RewardedLoadState.LOADING
    rewardedErrorReason = ""
    notifyRewardedStateToJs()

    try {
      RewardedAd.load(
        activity,
        activeRewardedVideoId(),
        AdRequest.Builder().build(),
        object : RewardedAdLoadCallback() {
          override fun onAdLoaded(ad: RewardedAd) {
            if (isDestroyed) return
            rewardedAd = ad
            rewardedLoadState = RewardedLoadState.READY
            rewardedErrorReason = ""
            rewardedRetryAttempt = 0
            notifyRewardedStateToJs()
          }

          override fun onAdFailedToLoad(err: LoadAdError) {
            if (isDestroyed) return
            rewardedAd = null
            rewardedLoadState = RewardedLoadState.ERROR
            rewardedErrorReason = when (err.code) {
              AdRequest.ERROR_CODE_NO_FILL -> "No ad available right now, retrying..."
              AdRequest.ERROR_CODE_NETWORK_ERROR -> "Network error while loading ad, retrying..."
              else -> "Ad unavailable (code ${err.code}), retrying..."
            }
            notifyRewardedStateToJs()
            scheduleRewardedRetry()
          }
        },
      )
    } catch (t: Throwable) {
      rewardedAd = null
      rewardedLoadState = RewardedLoadState.ERROR
      rewardedErrorReason = t.message ?: "Failed to load ad"
      notifyRewardedStateToJs()
      scheduleRewardedRetry()
    }
  }

  private fun preloadRewardedInterstitial() {
    if (isDestroyed || rewardedInterstitialAd != null || isLoadingRewardedInterstitial || !isNetworkAvailable()) {
      return
    }
    isLoadingRewardedInterstitial = true
    try {
      RewardedInterstitialAd.load(
        activity,
        activeRewardedInterstitialId(),
        AdRequest.Builder().build(),
        object : RewardedInterstitialAdLoadCallback() {
          override fun onAdLoaded(ad: RewardedInterstitialAd) {
            isLoadingRewardedInterstitial = false
            rewardedInterstitialAd = ad
          }

          override fun onAdFailedToLoad(err: LoadAdError) {
            isLoadingRewardedInterstitial = false
            rewardedInterstitialAd = null
          }
        },
      )
    } catch (_: Throwable) {
      isLoadingRewardedInterstitial = false
      rewardedInterstitialAd = null
    }
  }

  private fun buildRewardedStateJson(): JSONObject {
    val ready = rewardedAd != null && !isShowingFullScreenAd
    val loading = rewardedLoadState == RewardedLoadState.LOADING
    val online = isNetworkAvailable()
    return JSONObject()
      .put("state", if (ready) "READY" else rewardedLoadState.name)
      .put("ready", ready)
      .put("loading", loading)
      .put("showing", isShowingFullScreenAd)
      .put("online", online)
      .put("reason", rewardedErrorReason)
      .put("unitId", activeRewardedVideoId())
  }

  private fun notifyRewardedStateToJs() {
    val json = buildRewardedStateJson()
    val safeJson = JSONObject.quote(json.toString())
    activity.runOnUiThread {
      webViewProvider()?.evaluateJavascript(
        "window.onRewardedAdStateChanged && window.onRewardedAdStateChanged($safeJson);",
        null,
      )
    }
  }

  private fun sendCallback(callbackId: String, payload: JSONObject) {
    val safeId = JSONObject.quote(callbackId)
    val safeJson = JSONObject.quote(payload.toString())
    activity.runOnUiThread {
      webViewProvider()?.evaluateJavascript(
        "window.onAndroidAdResult && window.onAndroidAdResult($safeId, $safeJson);",
        null,
      )
    }
  }

  @JavascriptInterface
  fun isNativeBridgeAvailable(): Boolean = true

  @JavascriptInterface
  fun isDebugBuild(): Boolean = BuildConfig.DEBUG

  @JavascriptInterface
  fun getRewardedAdState(): String = buildRewardedStateJson().toString()

  @JavascriptInterface
  fun requestRewardedAdLoad() {
    activity.runOnUiThread {
      if (rewardedAd == null && rewardedLoadState != RewardedLoadState.LOADING) {
        rewardedRetryAttempt = 0
        preloadRewardedVideo()
      } else {
        notifyRewardedStateToJs()
      }
    }
  }

  @JavascriptInterface
  fun setNativeAdMenuVisible(visible: Boolean) {
    activity.runOnUiThread {
      _nativeState.value = _nativeState.value.copy(menuVisible = visible)
      if (visible && _nativeState.value.nativeAd == null) {
        preloadNativeAdvanced()
      }
      notifyNativeVisibilityToJs()
    }
  }

  @JavascriptInterface
  fun showBannerAd(unitId: String) {
    activity.runOnUiThread {
      val resolved = activeBannerId()
      _bannerState.value = _bannerState.value.copy(visible = true, unitId = resolved)
      getOrCreateBannerView(resolved)
    }
  }

  @JavascriptInterface
  fun hideBannerAd() {
    activity.runOnUiThread {
      _bannerState.value = _bannerState.value.copy(visible = false)
    }
  }

  @JavascriptInterface
  fun showAppOpenAd(callbackId: String) {
    activity.runOnUiThread {
      val ad = appOpenAd
      if (ad == null || isShowingFullScreenAd) {
        if (ad == null) preloadAppOpen()
        sendCallback(
          callbackId,
          JSONObject().put("success", false).put("message", "Ad not ready"),
        )
        return@runOnUiThread
      }
      isShowingFullScreenAd = true
      appOpenAd = null
      ad.fullScreenContentCallback = object : FullScreenContentCallback() {
        override fun onAdDismissedFullScreenContent() {
          isShowingFullScreenAd = false
          preloadAppOpen()
          sendCallback(callbackId, JSONObject().put("success", true))
        }

        override fun onAdFailedToShowFullScreenContent(err: AdError) {
          isShowingFullScreenAd = false
          preloadAppOpen()
          sendCallback(
            callbackId,
            JSONObject().put("success", false).put("message", "Ad not ready"),
          )
        }
      }
      ad.show(activity)
    }
  }

  @JavascriptInterface
  fun showInterstitialAd(unitId: String, callbackId: String) {
    activity.runOnUiThread {
      val ad = interstitialAd
      if (ad == null || isShowingFullScreenAd) {
        if (ad == null) preloadInterstitial()
        sendCallback(
          callbackId,
          JSONObject().put("success", false).put("message", "Ad not ready"),
        )
        return@runOnUiThread
      }
      isShowingFullScreenAd = true
      interstitialAd = null
      ad.fullScreenContentCallback = object : FullScreenContentCallback() {
        override fun onAdDismissedFullScreenContent() {
          isShowingFullScreenAd = false
          preloadInterstitial()
          sendCallback(callbackId, JSONObject().put("success", true))
        }

        override fun onAdFailedToShowFullScreenContent(err: AdError) {
          isShowingFullScreenAd = false
          preloadInterstitial()
          sendCallback(
            callbackId,
            JSONObject().put("success", false).put("message", "Ad not ready"),
          )
        }
      }
      ad.show(activity)
    }
  }

  @JavascriptInterface
  fun showRewardedVideoAd(rewardType: String, unitId: String, callbackId: String) {
    activity.runOnUiThread {
      if (isShowingFullScreenAd) {
        sendCallback(
          callbackId,
          JSONObject()
            .put("success", false)
            .put("rewarded", false)
            .put("busy", true)
            .put("message", "An ad is already open"),
        )
        return@runOnUiThread
      }

      if (!isNetworkAvailable() && rewardedAd == null) {
        rewardedLoadState = RewardedLoadState.ERROR
        rewardedErrorReason = "No internet connection"
        notifyRewardedStateToJs()
        scheduleRewardedRetry()
        sendCallback(
          callbackId,
          JSONObject()
            .put("success", false)
            .put("rewarded", false)
            .put("message", "No internet connection. Please reconnect and try again."),
        )
        return@runOnUiThread
      }

      val ad = rewardedAd
      if (ad == null) {
        if (rewardedLoadState != RewardedLoadState.LOADING) {
          preloadRewardedVideo()
        }
        sendCallback(
          callbackId,
          JSONObject()
            .put("success", false)
            .put("rewarded", false)
            .put("message", "Rewarded ad is still loading, please wait..."),
        )
        return@runOnUiThread
      }

      isShowingFullScreenAd = true
      rewardedAd = null
      rewardedLoadState = RewardedLoadState.LOADING
      notifyRewardedStateToJs()

      var userEarnedReward = false
      var rewardAmount = 0
      var callbackDispatched = false

      ad.fullScreenContentCallback = object : FullScreenContentCallback() {
        override fun onAdDismissedFullScreenContent() {
          isShowingFullScreenAd = false
          preloadRewardedVideo()
          if (!callbackDispatched) {
            callbackDispatched = true
            sendCallback(
              callbackId,
              JSONObject()
                .put("success", userEarnedReward)
                .put("rewarded", userEarnedReward)
                .put("amount", rewardAmount)
                .put("dismissedEarly", !userEarnedReward)
                .put("rewardType", rewardType)
                .put(
                  "message",
                  if (userEarnedReward) "" else "Watch the full ad to earn your reward",
                ),
            )
          }
        }

        override fun onAdFailedToShowFullScreenContent(err: AdError) {
          isShowingFullScreenAd = false
          preloadRewardedVideo()
          if (!callbackDispatched) {
            callbackDispatched = true
            sendCallback(
              callbackId,
              JSONObject()
                .put("success", false)
                .put("rewarded", false)
                .put("amount", 0)
                .put("message", "Ad failed to display: ${err.message}"),
            )
          }
        }
      }

      ad.show(activity) { rewardItem ->
        userEarnedReward = true
        rewardAmount = rewardItem.amount
      }
    }
  }

  @JavascriptInterface
  fun showRewardedInterstitialAd(rewardType: String, unitId: String, callbackId: String) {
    activity.runOnUiThread {
      if (isShowingFullScreenAd) {
        sendCallback(
          callbackId,
          JSONObject()
            .put("success", false)
            .put("rewarded", false)
            .put("busy", true)
            .put("message", "An ad is already open"),
        )
        return@runOnUiThread
      }
      val ad = rewardedInterstitialAd
      if (ad == null) {
        preloadRewardedInterstitial()
        sendCallback(
          callbackId,
          JSONObject()
            .put("success", false)
            .put("rewarded", false)
            .put("message", "Ad not ready, try again shortly"),
        )
        return@runOnUiThread
      }
      isShowingFullScreenAd = true
      rewardedInterstitialAd = null
      var userEarnedReward = false
      var callbackDispatched = false

      ad.fullScreenContentCallback = object : FullScreenContentCallback() {
        override fun onAdDismissedFullScreenContent() {
          isShowingFullScreenAd = false
          preloadRewardedInterstitial()
          if (!callbackDispatched) {
            callbackDispatched = true
            sendCallback(
              callbackId,
              JSONObject()
                .put("success", userEarnedReward)
                .put("rewarded", userEarnedReward)
                .put("dismissedEarly", !userEarnedReward)
                .put("rewardType", rewardType)
                .put(
                  "message",
                  if (userEarnedReward) "" else "Watch the full ad to earn your reward",
                ),
            )
          }
        }

        override fun onAdFailedToShowFullScreenContent(err: AdError) {
          isShowingFullScreenAd = false
          preloadRewardedInterstitial()
          if (!callbackDispatched) {
            callbackDispatched = true
            sendCallback(
              callbackId,
              JSONObject()
                .put("success", false)
                .put("rewarded", false)
                .put("message", "Ad not ready, try again shortly"),
            )
          }
        }
      }
      ad.show(activity) {
        userEarnedReward = true
      }
    }
  }

  fun destroy() {
    isDestroyed = true
    cancelRewardedRetry()
    try {
      networkCallback?.let { cb ->
        val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        cm?.unregisterNetworkCallback(cb)
      }
    } catch (_: Throwable) {}
    networkCallback = null
    bannerAdView?.destroy()
    bannerAdView = null
    _nativeState.value.nativeAd?.destroy()
    _nativeState.value = NativeAdvancedUiState()
    rewardedAd = null
    interstitialAd = null
    rewardedInterstitialAd = null
    appOpenAd = null
  }
}
