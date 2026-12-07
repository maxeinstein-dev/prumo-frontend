import type { CapacitorConfig } from '@capacitor/cli';

// The web build (dist/) is embedded in the APK. The WebView origin is https://localhost, which the API's CORS accepts.
// Over-the-air screen updates (P42): the plugin only stores and swaps packages. The app checks the site's
// /app-update/manifest.json itself (src/native/liveUpdate.ts), so there is no update server and no statistics:
// autoUpdate is off and statsUrl and updateUrl are empty (the plugin's defaults point at Capgo's servers).
// appReadyTimeout: how long the plugin waits for notifyAppReady before it rolls a screen back. Its default is 10 s, and
// it never waits less than 30 s for a package that is not yet confirmed (the one that just arrived), so a screen that
// has not been confirmed always gets 30 s. It is set to 30 s here so the rule does not depend on that floor, and so the
// 20 s grace of the ready gate (utils/liveUpdate.ts) stays under it.
// allowManualBundleError: lets the app mark a pending package as an error and delete it when the site turns on the
// emergency switch (disabled / rollback); the plugin refuses to delete the package that is "next".
// The https-only rule for downloads stays at its default.
const config: CapacitorConfig = {
  appId: 'dev.maxsueleinstein.prumo',
  appName: 'Prumo',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      updateUrl: '',
      appReadyTimeout: 30000,
      allowManualBundleError: true,
    },
  },
};

export default config;
