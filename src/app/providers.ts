import { inject } from 'vue'
import type { App, InjectionKey } from 'vue'

import type { DictService } from '@/data/ports/dict'
import type { DataEvents } from '@/data/ports/events'
import type { CatalogExporter } from '@/data/ports/export'
import type { MediaRepository } from '@/data/ports/media'
import type { SettingsRepository } from '@/data/ports/settings'
import type { ShowQueryService, ShowRepository } from '@/data/ports/show'
import type { SyncService } from '@/data/ports/sync'

/**
 * 数据层端口集合（由 data/ports 定义）。
 * UI 只通过 useServices() 取端口；禁止在 UI / domain 里直接 import Dexie 或 data/local。
 */
export interface AppServices {
  dict: DictService
  shows: ShowRepository
  queries: ShowQueryService
  media: MediaRepository
  settings: SettingsRepository
  exporter: CatalogExporter
  sync: SyncService
  events: DataEvents
}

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
