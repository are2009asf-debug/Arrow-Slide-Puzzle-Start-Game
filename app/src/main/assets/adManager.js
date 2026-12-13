(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    LAST_INTERSTITIAL: 'frosty_ad_last_interstitial',
    LAST_APP_OPEN: 'frosty_ad_last_app_open',
    LEVELS_SINCE_INTERSTITIAL: 'frosty_ad_levels_since_interstitial',
  };

  class AdManager {
    constructor() {
      this.callbacks = new Map();
      this.callbackSeq = 1;
      this.toastHandler = null;
      this.overlayContainer = null;
      this.bannerContainer = null;
      this.lastInterstitialAt = Number(this._readLS(STORAGE_KEYS.LAST_INTERSTITIAL, '0'));
      this.lastAppOpenAt = Number(this._readLS(STORAGE_KEYS.LAST_APP_OPEN, '0'));
      this.levelsCompletedSinceInterstitial = Number(
        this._readLS(STORAGE_KEYS.LEVELS_SINCE_INTERSTITIAL, '0')
      );
      this.appOpenShownThisSession = false;
      this.rewardedRequestInFlight = false;
      this.interstitialInFlight = false;
      this.rewardedListeners = new Set();
      this.nativeAdVisible = false;

      this.rewardedState = {
        state: 'LOADING',
        ready: false,
        loading: true,
        showing: false,
        online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
        reason: '',
      };

      // Global callback receiver invoked by window.AndroidAdMob native bridge
      global.onAndroidAdResult = (callbackId, payloadJson) => {
        const resolver = this.callbacks.get(callbackId);
        if (!resolver) return;
        this.callbacks.delete(callbackId);
        try {
          const parsed = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
          resolver(parsed);
        } catch (err) {
          resolver({ success: false, rewarded: false, message: 'Ad response error' });
        }
      };

      // Live RewardedAd readiness listener invoked by AndroidAdMobBridge
      global.onRewardedAdStateChanged = (stateJson) => {
        try {
          const parsed = typeof stateJson === 'string' ? JSON.parse(stateJson) : stateJson;
          this.rewardedState = { ...this.rewardedState, ...parsed };
          this._emitRewardedState();
        } catch (_) {}
      };

      // Native Advanced Ad visibility listener invoked by AndroidAdMobBridge
      global.onNativeAdVisibleChanged = (active) => {
        this.nativeAdVisible = Boolean(active);
        this._applyNativeMenuOffset();
      };
    }

    _applyNativeMenuOffset() {
      const homeEl = typeof document !== 'undefined' ? document.getElementById('home-screen') : null;
      if (homeEl) {
        homeEl.classList.toggle('has-native-ad', this.nativeAdVisible);
      }
    }

    setNativeAdMenuVisible(visible) {
      if (this.hasNativeBridge() && typeof global.AndroidAdMob.setNativeAdMenuVisible === 'function') {
        try {
          global.AndroidAdMob.setNativeAdMenuVisible(Boolean(visible));
        } catch (_) {}
      }
      if (!visible) {
        this.nativeAdVisible = false;
        this._applyNativeMenuOffset();
      }
    }

    _readLS(k, fallback) {
      try {
        const v = localStorage.getItem(k);
        return v !== null ? v : fallback;
      } catch (_) {
        return fallback;
      }
    }

    _writeLS(k, v) {
      try {
        localStorage.setItem(k, String(v));
      } catch (_) {}
    }

    hasNativeBridge() {
      return (
        typeof global.AndroidAdMob !== 'undefined' &&
        global.AndroidAdMob !== null
      );
    }

    syncRewardedStateFromNative() {
      if (!this.hasNativeBridge()) {
        this.rewardedState = {
          state: 'UNAVAILABLE',
          ready: false,
          loading: false,
          showing: false,
          online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
          reason: 'Android AdMob SDK required',
        };
        this._emitRewardedState();
        return this.rewardedState;
      }

      try {
        if (typeof global.AndroidAdMob.getRewardedAdState === 'function') {
          const raw = global.AndroidAdMob.getRewardedAdState();
          const parsed = JSON.parse(raw);
          this.rewardedState = { ...this.rewardedState, ...parsed };
          this._emitRewardedState();
        }
      } catch (_) {}
      return this.rewardedState;
    }

    requestRewardedPreload() {
      if (this.hasNativeBridge() && typeof global.AndroidAdMob.requestRewardedAdLoad === 'function') {
        try {
          global.AndroidAdMob.requestRewardedAdLoad();
        } catch (_) {}
      }
    }

    subscribeRewardedState(listener) {
      this.rewardedListeners.add(listener);
      listener(this.getRewardedState());
      return () => this.rewardedListeners.delete(listener);
    }

    getRewardedState() {
      return {
        ...this.rewardedState,
        inFlight: this.rewardedRequestInFlight,
      };
    }

    _emitRewardedState() {
      const snapshot = this.getRewardedState();
      this.rewardedListeners.forEach((fn) => {
        try {
          fn(snapshot);
        } catch (_) {}
      });
    }

    registerUI({ onToast, overlayRoot, bannerRoot }) {
      this.toastHandler = onToast;
      this.overlayContainer = overlayRoot;
      this.bannerContainer = bannerRoot;
      this.syncRewardedStateFromNative();
      this.requestRewardedPreload();
    }

    showToast(msg) {
      if (typeof this.toastHandler === 'function') {
        this.toastHandler(msg);
      }
    }

    getInterstitialCooldownRemainingSec() {
      const elapsed = Date.now() - this.lastInterstitialAt;
      const rem = Math.max(0, global.AD_CONFIG.COOLDOWNS.INTERSTITIAL_MS - elapsed);
      return Math.ceil(rem / 1000);
    }

    shouldShowInterstitialNow() {
      const levelsNeeded = global.AD_CONFIG.COOLDOWNS.INTERSTITIAL_EVERY_N_LEVELS;
      const cooldownOk =
        Date.now() - this.lastInterstitialAt >= global.AD_CONFIG.COOLDOWNS.INTERSTITIAL_MS;
      return this.levelsCompletedSinceInterstitial >= levelsNeeded && cooldownOk;
    }

    recordLevelCompleted() {
      this.levelsCompletedSinceInterstitial += 1;
      this._writeLS(
        STORAGE_KEYS.LEVELS_SINCE_INTERSTITIAL,
        String(this.levelsCompletedSinceInterstitial)
      );
    }

    // APP OPEN AD — triggered once at eligible launch with cooldown protection
    async showAppOpenIfEligible() {
      if (this.appOpenShownThisSession || !this.hasNativeBridge()) {
        return { shown: false, skipped: true };
      }
      const now = Date.now();
      if (now - this.lastAppOpenAt < global.AD_CONFIG.COOLDOWNS.APP_OPEN_MS && this.lastAppOpenAt > 0) {
        return { shown: false, skipped: true };
      }
      this.appOpenShownThisSession = true;

      const res = await this._callBridge('showAppOpenAd', []);
      if (res && res.success) {
        this.lastAppOpenAt = Date.now();
        this._writeLS(STORAGE_KEYS.LAST_APP_OPEN, String(this.lastAppOpenAt));
        return { shown: true };
      }
      return { shown: false };
    }

    // BANNER AD — delegates to real native AdView in Android; clean placeholder in desktop browser
    mountBanner(visible = true) {
      if (this.hasNativeBridge()) {
        const unitId = global.getAdUnitId('BANNER');
        try {
          if (visible && typeof global.AndroidAdMob.showBannerAd === 'function') {
            global.AndroidAdMob.showBannerAd(unitId);
          } else if (!visible && typeof global.AndroidAdMob.hideBannerAd === 'function') {
            global.AndroidAdMob.hideBannerAd();
          }
        } catch (e) {
          console.warn('Banner bridge error:', e);
        }
        if (this.bannerContainer) {
          this.bannerContainer.innerHTML = '';
        }
        return;
      }

      if (!this.bannerContainer) return;
      if (!visible) {
        this.bannerContainer.innerHTML = '';
        return;
      }

      this.bannerContainer.innerHTML = `
        <div class="ad-banner-card" role="region" aria-label="Advertisement Space">
          <div class="ad-banner-left">
            <span class="ad-badge">AD</span>
            <span class="ad-banner-icon" aria-hidden="true">➤</span>
            <div class="ad-banner-text">
              <div class="ad-banner-title">Arrow Puzzle: Tap Puzzle Games</div>
              <div class="ad-banner-sub">Dedicated 60px Ad Placement · ${global.getAdUnitId('BANNER')}</div>
            </div>
          </div>
          <button type="button" class="ad-banner-cta" data-banner-info>Ad Info</button>
        </div>
      `;
      const cta = this.bannerContainer.querySelector('[data-banner-info]');
      if (cta) {
        cta.addEventListener('click', () => {
          this.showToast('AdMob Banner reserved area (live in Android build).');
        });
      }
    }

    // INTERSTITIAL AD — Only at natural transitions (every 2 completed levels + 60s cooldown)
    async maybeShowInterstitialBetweenLevels() {
      if (!this.shouldShowInterstitialNow() || !this.hasNativeBridge() || this.interstitialInFlight) {
        return { shown: false, reason: 'cooldown_or_unavailable' };
      }

      this.interstitialInFlight = true;
      const unitId = global.getAdUnitId('INTERSTITIAL');
      try {
        const res = await this._callBridge('showInterstitialAd', [unitId]);
        if (res && res.success) {
          this.lastInterstitialAt = Date.now();
          this.levelsCompletedSinceInterstitial = 0;
          this._writeLS(STORAGE_KEYS.LAST_INTERSTITIAL, String(this.lastInterstitialAt));
          this._writeLS(STORAGE_KEYS.LEVELS_SINCE_INTERSTITIAL, '0');
          return { shown: true };
        }
        return { shown: false, error: true };
      } finally {
        this.interstitialInFlight = false;
      }
    }

    // REWARDED VIDEO AD — Strictly uses real Android Google Mobile Ads SDK (no simulated rewards)
    async showRewardedVideo(rewardType) {
      if (this.rewardedRequestInFlight) {
        return { rewarded: false, busy: true };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.showToast('No internet connection. Please connect and try again.');
        return { rewarded: false, error: true };
      }

      if (!this.hasNativeBridge()) {
        this.showToast('Rewarded ads require the Android Google Mobile Ads SDK.');
        return { rewarded: false, unavailable: true };
      }

      const current = this.syncRewardedStateFromNative();
      if (!current.ready) {
        this.requestRewardedPreload();
        this.showToast(current.reason || 'Rewarded ad is still loading, please wait...');
        return { rewarded: false, notReady: true };
      }

      const unitId = global.getAdUnitId('REWARDED_VIDEO');
      this.rewardedRequestInFlight = true;
      this._emitRewardedState();
      try {
        const res = await this._callBridge('showRewardedVideoAd', [rewardType, unitId], 90000);
        if (res && res.success === true && res.rewarded === true) {
          return { rewarded: true, amount: res.amount || 0 };
        }
        if (res && res.dismissedEarly) {
          this.showToast('Watch the full ad to earn your reward.');
          return { rewarded: false, dismissedEarly: true };
        }
        this.showToast((res && res.message) || 'Ad not ready, try again shortly');
        return { rewarded: false, error: true };
      } finally {
        this.rewardedRequestInFlight = false;
        this.syncRewardedStateFromNative();
      }
    }

    // REWARDED INTERSTITIAL AD — Opt-in dialog then real Google Mobile Ads SDK
    async showRewardedInterstitialWithOptIn({ promptTitle, promptBody, rewardType }) {
      if (this.rewardedRequestInFlight) {
        return { rewarded: false, busy: true };
      }

      const accepted = await this._renderOptInDialog({
        title: promptTitle,
        body: promptBody,
      });

      if (!accepted) {
        return { rewarded: false, optedOut: true };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.showToast('No internet connection. Please connect and try again.');
        return { rewarded: false, error: true };
      }

      if (!this.hasNativeBridge()) {
        this.showToast('Rewarded interstitial ads require the Android Google Mobile Ads SDK.');
        return { rewarded: false, unavailable: true };
      }

      const unitId = global.getAdUnitId('REWARDED_INTERSTITIAL');
      this.rewardedRequestInFlight = true;
      this._emitRewardedState();
      try {
        const res = await this._callBridge('showRewardedInterstitialAd', [rewardType, unitId], 90000);
        if (res && res.success === true && res.rewarded === true) {
          return { rewarded: true };
        }
        if (res && res.dismissedEarly) {
          this.showToast('Watch the full ad to earn your reward.');
          return { rewarded: false, dismissedEarly: true };
        }
        this.showToast((res && res.message) || 'Ad not ready, try again shortly');
        return { rewarded: false, error: true };
      } finally {
        this.rewardedRequestInFlight = false;
        this._emitRewardedState();
      }
    }

    _callBridge(methodName, args, timeoutMs = 15000) {
      return new Promise((resolve) => {
        const callbackId = `cb_${Date.now()}_${this.callbackSeq++}`;
        const timeout = setTimeout(() => {
          if (this.callbacks.has(callbackId)) {
            this.callbacks.delete(callbackId);
            resolve({ success: false, rewarded: false, message: 'Ad timed out, try again shortly' });
          }
        }, timeoutMs);

        this.callbacks.set(callbackId, (payload) => {
          clearTimeout(timeout);
          resolve(payload);
        });

        try {
          if (typeof global.AndroidAdMob[methodName] === 'function') {
            global.AndroidAdMob[methodName](...args, callbackId);
          } else {
            clearTimeout(timeout);
            this.callbacks.delete(callbackId);
            resolve({ success: false, rewarded: false, message: 'Ad not ready, try again shortly' });
          }
        } catch (err) {
          clearTimeout(timeout);
          this.callbacks.delete(callbackId);
          resolve({ success: false, rewarded: false, message: 'Ad not ready, try again shortly' });
        }
      });
    }

    _renderOptInDialog({ title, body }) {
      return new Promise((resolve) => {
        if (!this.overlayContainer) {
          resolve(false);
          return;
        }
        const wrap = document.createElement('div');
        wrap.className = 'modal-backdrop';
        wrap.innerHTML = `
          <div class="modal-card optin-card" role="dialog" aria-modal="true">
            <div class="modal-pill">BONUS REWARD</div>
            <div class="optin-icon" aria-hidden="true">✨🪙✨</div>
            <h2 class="modal-title">${title}</h2>
            <p class="modal-desc">${body}</p>
            <div class="modal-actions-row">
              <button type="button" class="btn btn-secondary" data-optin-no>No Thanks</button>
              <button type="button" class="btn btn-gold" data-optin-yes>Watch Ad</button>
            </div>
          </div>
        `;
        const cleanup = (val) => {
          wrap.remove();
          resolve(val);
        };
        wrap.querySelector('[data-optin-no]').addEventListener('click', () => cleanup(false));
        wrap.querySelector('[data-optin-yes]').addEventListener('click', () => cleanup(true));
        this.overlayContainer.appendChild(wrap);
      });
    }
  }

  global.AdManager = new AdManager();
})(window);
