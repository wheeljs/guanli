import type { App, InjectionKey } from 'vue'
import { inject } from 'vue'

/**
 * 数据层端口集合（M2 起包含 DictService / ShowQueryService / ShowRepository 等，均由 data/ports 定义）。
 * UI 只通过 useServices() 取端口；禁止在 UI / domain 里直接 import Dexie 或 data/local。
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AppServices {}

export const servicesKey: InjectionKey<AppServices> = Symbol('app-services')

export function installServices(app: App, services: AppServices): void {
  app.provide(servicesKey, services)
}

export function useServices(): AppServices {
  const services = inject(servicesKey)
  if (services === undefined) {
    throw new Error('AppServices 未注入：请在 main.ts 调用 installServices')
  }
  return services
}
