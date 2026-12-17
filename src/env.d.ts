/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 构建期默认的热更新资源清单地址（HTTPS），也可在原生 App 设置页覆盖 */
  readonly VITE_OTA_MANIFEST_URL?: string
}

// 供 ESLint 的 TS program 解析 .vue 模块；类型检查仍由 vue-tsc 负责。
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
