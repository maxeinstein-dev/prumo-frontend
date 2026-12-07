import type { CapacitorConfig } from '@capacitor/cli';

// The web build (dist/) is embedded in the APK. The WebView origin is https://localhost, which the API's CORS accepts.
// Over-the-air screen updates (P42): the plugin only stores and swaps packages. The app checks the site's
// /app-update/manifest.json itself (src/native/liveUpdate.ts), so no update server and no statistics: autoUpdate is off
// and statsUrl is empty. appReadyTimeout stays at its 30 s default (the screen that does not call notifyAppReady in
// that time is rolled back by the plugin) and the https-only rule stays at its default.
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
    },
  },
};

export default config;
