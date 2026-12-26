import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wizchat.social',
  appName: 'WizChat',
  webDir: 'dist',
  backgroundColor: '#ffffff',
  server: {
    // Keep the local Capacitor origin secure so browser APIs used by the app
    // continue to operate in Android WebView where supported.
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
