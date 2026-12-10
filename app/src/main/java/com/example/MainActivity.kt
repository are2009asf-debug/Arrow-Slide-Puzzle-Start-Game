package com.example

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.webkit.WebViewAssetLoader
import com.example.ui.theme.FrostNight
import com.example.ui.theme.MyApplicationTheme
import com.google.android.gms.ads.nativead.NativeAd
import com.google.android.gms.ads.nativead.NativeAdView

import java.io.File

class MainActivity : ComponentActivity() {
  private var webViewRef: WebView? = null
  private lateinit var adMobBridge: AndroidAdMobBridge

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    cleanupWebViewVariationsSeeds(applicationContext)

    adMobBridge = AndroidAdMobBridge(
      activity = this,
      webViewProvider = { webViewRef },
    )
    adMobBridge.initializeAds()

    setContent {
      MyApplicationTheme {
        FrostyArrowsHostScreen(
          adMobBridge = adMobBridge,
          onWebViewReady = { webViewRef = it },
          onExitRequested = { finish() },
        )
      }
    }
  }

  override fun onDestroy() {
    adMobBridge.destroy()
    webViewRef?.destroy()
    webViewRef = null
    super.onDestroy()
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun FrostyArrowsHostScreen(
  adMobBridge: AndroidAdMobBridge,
  onWebViewReady: (WebView) -> Unit,
  onExitRequested: () -> Unit,
) {
  var webViewInstance by remember { mutableStateOf<WebView?>(null) }
  val bannerState by adMobBridge.bannerState.collectAsStateWithLifecycle()
  val nativeState by adMobBridge.nativeState.collectAsStateWithLifecycle()

  BackHandler {
    val wv = webViewInstance
    if (wv != null) {
      wv.evaluateJavascript("window.handleAndroidBack ? window.handleAndroidBack() : false") { result ->
        if (result == "false" || result == "null") {
          onExitRequested()
        }
      }
    } else {
      onExitRequested()
    }
  }

  DisposableEffect(Unit) {
    onDispose {
      webViewInstance = null
    }
  }

  Scaffold(
    modifier = Modifier
      .fillMaxSize()
      .background(FrostNight),
    containerColor = FrostNight,
    contentWindowInsets = WindowInsets.safeDrawing,
  ) { innerPadding ->
    Box(
      modifier = Modifier
        .fillMaxSize()
        .padding(innerPadding),
    ) {
      AndroidView(
        modifier = Modifier
          .fillMaxSize()
          .testTag("frosty_arrows_webview"),
        factory = { context ->
          val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()

          WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
              ViewGroup.LayoutParams.MATCH_PARENT,
              ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(Color.parseColor("#071426"))
            settings.apply {
              javaScriptEnabled = true
              domStorageEnabled = true
              mediaPlaybackRequiresUserGesture = false
              cacheMode = WebSettings.LOAD_DEFAULT
            }
            webChromeClient = object : WebChromeClient() {
              override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                android.util.Log.d(
                  "FrostyWebView",
                  "${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})",
                )
                return true
              }
            }
            webViewClient = object : WebViewClient() {
              override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
              ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
              }

              override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.requestLayout()
              }
            }
            addJavascriptInterface(adMobBridge, "AndroidAdMob")
            loadUrl("https://appassets.androidplatform.net/assets/index.html")
            webViewInstance = this
            onWebViewReady(this)
          }
        },
        update = { webView ->
          if (webView.layoutParams == null ||
            webView.layoutParams.width != ViewGroup.LayoutParams.MATCH_PARENT ||
            webView.layoutParams.height != ViewGroup.LayoutParams.MATCH_PARENT
          ) {
            webView.layoutParams = ViewGroup.LayoutParams(
              ViewGroup.LayoutParams.MATCH_PARENT,
              ViewGroup.LayoutParams.MATCH_PARENT,
            )
          }
        },
      )

      Column(
        modifier = Modifier
          .align(Alignment.BottomCenter)
          .fillMaxWidth(),
      ) {
        // Real Google Mobile Ads NativeAdView shown only on Menu when a real NativeAd is loaded
        val loadedNative = nativeState.nativeAd
        if (nativeState.menuVisible && loadedNative != null) {
          key(loadedNative) {
            AndroidView(
              modifier = Modifier
                .fillMaxWidth()
                .height(72.dp)
                .padding(horizontal = 10.dp, vertical = 2.dp)
                .testTag("native_advanced_ad_view"),
              factory = { ctx -> buildWinterNativeAdView(ctx, loadedNative) },
            )
          }
        }

        // Official Google Mobile Ads Banner View docked in the reserved 60dp footer
        if (bannerState.visible && bannerState.loaded && bannerState.unitId.isNotEmpty()) {
          key(bannerState.unitId) {
            AndroidView(
              modifier = Modifier
                .fillMaxWidth()
                .height(60.dp)
                .testTag("native_admob_banner"),
              factory = {
                adMobBridge.getOrCreateBannerView(bannerState.unitId)
              },
            )
          }
        }
      }
    }
  }
}

private fun dp(context: Context, value: Int): Int {
  return TypedValue.applyDimension(
    TypedValue.COMPLEX_UNIT_DIP,
    value.toFloat(),
    context.resources.displayMetrics,
  ).toInt()
}

private fun buildWinterNativeAdView(context: Context, nativeAd: NativeAd): NativeAdView {
  val adView = NativeAdView(context).apply {
    layoutParams = ViewGroup.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    )
    background = GradientDrawable().apply {
      setColor(Color.parseColor("#0F2744"))
      cornerRadius = dp(context, 14).toFloat()
      setStroke(dp(context, 1), Color.parseColor("#47BAE6FD"))
    }
    setPadding(dp(context, 10), dp(context, 6), dp(context, 10), dp(context, 6))
  }

  val row = LinearLayout(context).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    layoutParams = ViewGroup.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    )
  }

  val iconView = ImageView(context).apply {
    val size = dp(context, 42)
    layoutParams = LinearLayout.LayoutParams(size, size).apply {
      marginEnd = dp(context, 10)
    }
    scaleType = ImageView.ScaleType.CENTER_CROP
    val drawable = nativeAd.icon?.drawable
    if (drawable != null) {
      setImageDrawable(drawable)
      visibility = View.VISIBLE
    } else {
      visibility = View.GONE
    }
  }

  val textCol = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
      marginEnd = dp(context, 8)
    }
  }

  val badgeAndHeadline = LinearLayout(context).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
  }

  val adBadge = TextView(context).apply {
    text = "Ad"
    textSize = 9f
    setTextColor(Color.parseColor("#1C1917"))
    setPadding(dp(context, 5), dp(context, 1), dp(context, 5), dp(context, 1))
    background = GradientDrawable().apply {
      setColor(Color.parseColor("#FBBF24"))
      cornerRadius = dp(context, 4).toFloat()
    }
    layoutParams = LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.WRAP_CONTENT,
      ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply { marginEnd = dp(context, 6) }
  }

  val headlineView = TextView(context).apply {
    text = nativeAd.headline ?: ""
    textSize = 13f
    setTextColor(Color.WHITE)
    maxLines = 1
    ellipsize = TextUtils.TruncateAt.END
  }

  val bodyView = TextView(context).apply {
    text = nativeAd.body ?: nativeAd.advertiser ?: ""
    textSize = 11f
    setTextColor(Color.parseColor("#BAE6FD"))
    maxLines = 1
    ellipsize = TextUtils.TruncateAt.END
  }

  val ctaButton = Button(context).apply {
    text = nativeAd.callToAction ?: "Open"
    textSize = 11f
    isAllCaps = false
    setTextColor(Color.parseColor("#082F49"))
    setPadding(dp(context, 12), dp(context, 4), dp(context, 12), dp(context, 4))
    background = GradientDrawable().apply {
      setColor(Color.parseColor("#38BDF8"))
      cornerRadius = dp(context, 10).toFloat()
    }
    minHeight = dp(context, 34)
    layoutParams = LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.WRAP_CONTENT,
      ViewGroup.LayoutParams.WRAP_CONTENT,
    )
  }

  badgeAndHeadline.addView(adBadge)
  badgeAndHeadline.addView(headlineView)
  textCol.addView(badgeAndHeadline)
  textCol.addView(bodyView)

  row.addView(iconView)
  row.addView(textCol)
  row.addView(ctaButton)
  adView.addView(row)

  adView.iconView = iconView
  adView.headlineView = headlineView
  adView.bodyView = bodyView
  adView.callToActionView = ctaButton
  adView.setNativeAd(nativeAd)

  return adView
}

private fun cleanupWebViewVariationsSeeds(context: Context) {
  try {
    val dataDir = context.applicationInfo?.dataDir?.let { File(it) } ?: return
    val seedNames = listOf("variations_seed", "variations_seed_new", "variations_stamp")
    dataDir.listFiles()?.forEach { dir ->
      if (dir.isDirectory && (dir.name == "app_webview" || dir.name.startsWith("app_webview_"))) {
        seedNames.forEach { name ->
          val seedFile = File(dir, name)
          if (seedFile.exists()) {
            seedFile.delete()
          }
        }
      }
    }
  } catch (_: Throwable) {
    // Best-effort cleanup only
  }
}
