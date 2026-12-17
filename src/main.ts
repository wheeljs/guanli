import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { autoCheckOtaUpdate } from '@/app/ota-update'
import { installServices } from '@/app/providers'
import { router } from '@/app/router'
import { createLocalDataLayer } from '@/data/local'
import { showToast } from '@/ui/composables/use-toast'
import './style.css'
import App from './App.vue'

async function bootstrap(): Promise<void> {
  const nativePlatform = Capacitor.isNativePlatform()
  if (nativePlatform) {
    // 热更新就绪信号：新 bundle 启动后必须尽快上报，否则插件会判定失败并自动回滚
    void CapacitorUpdater.notifyAppReady().catch(() => undefined)
  }
  const layer = await createLocalDataLayer({ autoSync: true })
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  installServices(app, layer)
  app.mount('#app')

  // 回到前台 / 网络恢复时尝试同步（未配置数据源时静默跳过）
  const trySync = (): void => {
    void layer.sync.syncNow().catch(() => undefined)
  }
  const checkOtaInBackground = (): void => {
    if (!nativePlatform) {
      return
    }
    void autoCheckOtaUpdate().then((staged) => {
      if (staged) {
        showToast('新版本已下载，将在下次启动时生效')
      }
    })
  }
  if (nativePlatform) {
    // 原生壳：用 App 生命周期代替页面可见性，并接管 Android 返回键
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        trySync()
        checkOtaInBackground()
      }
    })
    void CapacitorApp.addListener('backButton', () => {
      if (router.options.history.state.back) {
        router.back()
      } else {
        void CapacitorApp.exitApp()
      }
    })
  } else {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        trySync()
      }
    })
  }
  window.addEventListener('online', trySync)
  checkOtaInBackground()

  // 生产环境 Web 端注册 Service Worker（应用壳离线缓存）；原生壳自带本地资源，不注册
  if (import.meta.env.PROD && !nativePlatform && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .catch(() => undefined)
    })
  }
}

void bootstrap()
