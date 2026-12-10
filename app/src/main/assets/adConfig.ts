export type AdPlacement =
  | 'APP_ID'
  | 'BANNER'
  | 'INTERSTITIAL'
  | 'REWARDED_INTERSTITIAL'
  | 'REWARDED_VIDEO'
  | 'NATIVE_ADVANCED'
  | 'APP_OPEN';

export interface AdUnitSet {
  APP_ID: string;
  BANNER: string;
  INTERSTITIAL: string;
  REWARDED_INTERSTITIAL: string;
  REWARDED_VIDEO: string;
  NATIVE_ADVANCED: string;
  APP_OPEN: string;
}

export interface AdConfig {
  USE_TEST_IDS: boolean;
  PRODUCTION: AdUnitSet;
  TEST: AdUnitSet;
  COOLDOWNS: {
    INTERSTITIAL_MS: number;
    INTERSTITIAL_EVERY_N_LEVELS: number;
    APP_OPEN_MS: number;
  };
}

export const AD_CONFIG: AdConfig = {
  // Set automatically from Android BuildConfig.DEBUG at runtime (false in release builds)
  USE_TEST_IDS: false,
  PRODUCTION: {
    APP_ID: 'ca-app-pub-4838407130795902~8310932253',
    BANNER: 'ca-app-pub-4838407130795902/1863401414',
    INTERSTITIAL: 'ca-app-pub-4838407130795902/1146437305',
    REWARDED_INTERSTITIAL: 'ca-app-pub-4838407130795902/1089375796',
    REWARDED_VIDEO: 'ca-app-pub-4838407130795902/8592461292',
    NATIVE_ADVANCED: 'ca-app-pub-4838407130795902/5774726263',
    APP_OPEN: 'ca-app-pub-4838407130795902/9522399581',
  },
  // Official Google Mobile Ads Android Test Ad Unit IDs (development mode only)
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
    INTERSTITIAL_MS: 60_000,
    INTERSTITIAL_EVERY_N_LEVELS: 2,
    APP_OPEN_MS: 300_000,
  },
};

export function getAdUnitId(placement: AdPlacement): string {
  return AD_CONFIG.USE_TEST_IDS
    ? AD_CONFIG.TEST[placement]
    : AD_CONFIG.PRODUCTION[placement];
}
