/// <reference types="vite/client" />

// 供 ESLint 的 TS program 解析 .vue 模块；类型检查仍由 vue-tsc 负责。
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
