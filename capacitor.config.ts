import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The App Store and Play Store apps (docs/store-apps.md). They carry the web files built by
 * `pnpm build:store` (dist-store/) and open them from `capacitor://localhost` on iPhone and
 * `https://localhost` on Android. Those two origins are allowed by the Edge Functions
 * (`NATIVE_ORIGINS`). Never point `server.url` at the website: the store apps must work offline
 * and must not change without a store review.
 */
const config: CapacitorConfig = {
  appId: 'in.macrotrophy.app',
  appName: 'Macrotrophy',
  webDir: 'dist-store',
  // The app is dark only: no white flash before the first paint.
  backgroundColor: '#000000',
  ios: {
    // The page handles the notch and home bar itself (viewport-fit=cover, env(safe-area-inset-*)).
    contentInset: 'never',
    // Long press on links and images would show Safari's preview, not the app's own menus.
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
  android: {
    // Matches the website: http content is never mixed in.
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Android: the page draws under the status and navigation bars and keeps clear of them
      // with env(safe-area-inset-*), as it does on iPhone. Older Android web views get padding.
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // Light text and icons: the app is dark only.
      style: 'DARK',
    },
    NativePurchases: {
      // A purchase is finished only after our server has confirmed it with Apple
      // (src/app/storePurchases.ts), so nothing paid is ever lost.
      autoFinishTransactions: false,
    },
    PushNotifications: {
      // A Community reply or duel arriving while the app is open still shows as a banner.
      presentationOptions: ['banner', 'sound', 'list'],
    },
  },
};

export default config;
