import process from 'node:process'

import type { CapacitorConfig } from '@capacitor/cli'

// 仅开发期通过环境变量注入 Vite 开发服务器地址；正式构建不设置，始终加载安装包内置的 dist 资源
const liveReloadUrl = process.env.CAPACITOR_LIVE_RELOAD_URL?.trim()

const config: CapacitorConfig = {
  appId: 'com.guanli.app',
  appName: '观历',
  webDir: 'dist',
  server: liveReloadUrl
    ? {
        androidScheme: 'https',
        url: liveReloadUrl,
        cleartext: liveReloadUrl.startsWith('http://'),
      }
    : {
        androidScheme: 'https',
      },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
  },
}

export default config
