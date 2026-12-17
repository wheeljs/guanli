import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.guanli.app',
  appName: '观历',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    CapacitorUpdater: {
      autoUpdate: false,
      resetWhenUpdate: true,
      appReadyTimeout: 10000,
      responseTimeout: 60,
      httpsOnly: true,
      statsUrl: '',
      allowModifyUrl: false,
      builtinMinimum: false,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
    },
  },
}

export default config
