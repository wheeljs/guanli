import { createCrossTabNotifier, type CrossTabNotifier } from './cross-tab'
import { LocalDataEvents } from './data-events'
import { AppDatabase } from './db'
import { LocalDictService } from './dict-service'
import { LocalCatalogExporter } from './exporter'
import { LocalMediaRepository } from './media-repository'
import { dedupeStoredSeededEnums, ensureBuiltinEnums } from './seed'
import { LocalSettingsRepository } from './settings-repository'
import { LocalShowQueryService } from './show-query-service'
import { LocalShowRepository } from './show-repository'
import { LocalSyncService } from './sync-service'
import type { ImageCompressor } from './media-repository'
import type { IdFactory } from '@/domain/ids'
import type { SyncAdapter, SyncService, WebDavConfig } from '@/data/ports/sync'
import type { ShowQueryService, ShowRepository } from '@/data/ports/show'
import type { SettingsRepository } from '@/data/ports/settings'
import type { MediaRepository } from '@/data/ports/media'
import type { CatalogExporter } from '@/data/ports/export'
import type { DataEvents } from '@/data/ports/events'
import type { DictService } from '@/data/ports/dict'

export interface LocalDataLayer {
  db: AppDatabase
  dict: DictService
  shows: ShowRepository
  queries: ShowQueryService
  media: MediaRepository
  settings: SettingsRepository
  exporter: CatalogExporter
  sync: SyncService
  events: DataEvents
  close: () => void
}

export interface CreateLocalDataLayerOptions {
  dbName?: string
  /** 传入已有数据库实例（测试用） */
  db?: AppDatabase
  now?: () => Date
  nowIso?: () => string
  newId?: IdFactory
  compress?: ImageCompressor
  /** 跨标签页数据变更通知实现（测试可注入内存实现；默认 BroadcastChannel） */
  crossTabNotifier?: CrossTabNotifier
  /** 同步适配器工厂（测试注入内存适配器；默认 WebDavAdapter） */
  syncAdapterFactory?: (config: WebDavConfig) => SyncAdapter
  /** 本地写操作后防抖自动推送（应用入口开启；测试默认关闭） */
  autoSync?: boolean
  autoSyncDebounceMs?: number
}

/**
 * 组装本地数据层：打开 Dexie、种入内置枚举、构造各端口实现。
 * UI 入口调用一次，得到的对象通过 app/providers 注入；所有访问均经端口接口。
 */
export async function createLocalDataLayer(
  options: CreateLocalDataLayerOptions = {},
): Promise<LocalDataLayer> {
  const db = options.db ?? new AppDatabase(options.dbName)
  await db.open()
  await ensureBuiltinEnums(db)
  await dedupeStoredSeededEnums(db)

  const dataEvents = new LocalDataEvents()
  const crossTab = options.crossTabNotifier ?? createCrossTabNotifier()
  const notifyCrossTab = (): void => crossTab.notify()

  const dict = new LocalDictService(db, { onWrite: notifyCrossTab })
  // 其他标签页写入提交后：刷新本标签页字典缓存，再通知 UI 静默重新拉取页面数据
  const unsubscribeCrossTab = crossTab.subscribe(() => {
    void (async () => {
      await dict.preload()
      dataEvents.notify()
    })()
  })
  const notifySyncOrImport = (): void => dataEvents.notify()
  const shows = new LocalShowRepository(db, {
    now: options.nowIso,
    newId: options.newId,
    onWrite: notifyCrossTab,
  })
  const queries = new LocalShowQueryService(db, dict, { now: options.now })
  const localSync = new LocalSyncService(db, {
    adapterFactory: options.syncAdapterFactory,
    now: options.nowIso,
    dict,
    onWrite: notifyCrossTab,
    onDataChanged: notifySyncOrImport,
    autoSync: options.autoSync,
    autoSyncDebounceMs: options.autoSyncDebounceMs,
  })
  const media = new LocalMediaRepository(db, {
    compress: options.compress,
    fetchMissingBlob: (hash) => localSync.downloadBlob(hash),
  })
  const settings = new LocalSettingsRepository(db, { onWrite: notifyCrossTab })
  const exporter = new LocalCatalogExporter(db, dict, {
    now: options.nowIso,
    onWrite: notifyCrossTab,
    onDataChanged: notifySyncOrImport,
  })

  return {
    db,
    dict,
    shows,
    queries,
    media,
    settings,
    exporter,
    sync: localSync,
    events: dataEvents,
    close: () => {
      unsubscribeCrossTab()
      crossTab.close()
      localSync.dispose()
      db.close()
    },
  }
}
