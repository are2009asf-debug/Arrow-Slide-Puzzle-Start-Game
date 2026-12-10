(function (global) {
  'use strict';

  const isDevDebug =
    global.AndroidAdMob && typeof global.AndroidAdMob.isDebugBuild === 'function'
      ? Boolean(global.AndroidAdMob.isDebugBuild())
      : false;

  const AD_CONFIG = {
    // Uses Google Test IDs in Android debug builds only; real production IDs in release builds
    USE_TEST_IDS: isDevDebug,
    PRODUCTION: {
      APP_ID: 'ca-app-pub-4838407130795902~8310932253',
      BANNER: 'ca-app-pub-4838407130795902/1863401414',
      INTERSTITIAL: 'ca-app-pub-4838407130795902/1146437305',
      REWARDED_INTERSTITIAL: 'ca-app-pub-4838407130795902/1089375796',
      REWARDED_VIDEO: 'ca-app-pub-4838407130795902/8592461292',
      NATIVE_ADVANCED: 'ca-app-pub-4838407130795902/5774726263',
      APP_OPEN: 'ca-app-pub-4838407130795902/9522399581',
    },
    TEST: {
      APP_ID: 'ca-app-pub-3940256099942544~3347511713',
      BANNER: 'ca-app-pub-3940256099942544/6300978111',
      INTERSTITIAL: 'ca-app-pub-3940256099942544/1033173712',
      REWARDED_INTERSTITIAL: 'ca-app-pub-3940256099942544/5354046379',
      REWARDED_VIDEO: 'ca-app-pub-3940256099942544/5224354917',
      NATIVE_ADVANCED: 'ca-app-pub-3940256099942544/2247696110',
      APP_OPEN: 'ca-app-pub-3940256099942544/9257395921',
    },
    COOLDOWNS: {
      INTERSTITIAL_MS: 60000,
      INTERSTITIAL_EVERY_N_LEVELS: 2,
      APP_OPEN_MS: 300000,
    },
  };

  function getAdUnitId(placement) {
    return AD_CONFIG.USE_TEST_IDS
      ? AD_CONFIG.TEST[placement]
      : AD_CONFIG.PRODUCTION[placement];
  }

  global.AD_CONFIG = AD_CONFIG;
  global.getAdUnitId = getAdUnitId;
})(window);
