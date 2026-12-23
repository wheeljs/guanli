import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { installServices } from '@/app/providers'
import { router } from '@/app/router'
import { createLocalDataLayer } from '@/data/local'
import { consumeBackHandler } from '@/ui/lib/back-stack'
import './style.css'
import App from './App.vue'

async function bootstrap(): Promise<void> {
  const nativePlatform = Capacitor.isNativePlatform()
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
  if (nativePlatform) {
    // 原生壳：用 App 生命周期代替页面可见性，并接管 Android 返回键
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        trySync()
      }
    })
    void CapacitorApp.addListener('backButton', () => {
      // 弹层 / 对话框 / 菜单等覆盖层优先关闭，避免直接返回或退出应用
      if (consumeBackHandler()) {
        return
      }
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
}

void bootstrap()
