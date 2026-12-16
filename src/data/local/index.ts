import type { DictService } from '@/data/ports/dict'
import type { CatalogExporter } from '@/data/ports/export'
import type { MediaRepository } from '@/data/ports/media'
import type { SettingsRepository } from '@/data/ports/settings'
import type { ShowQueryService, ShowRepository } from '@/data/ports/show'
import type { IdFactory } from '@/domain/ids'
import { AppDatabase } from './db'
import { LocalDictService } from './dict-service'
import { LocalCatalogExporter } from './exporter'
import type { ImageCompressor } from './media-repository'
import { LocalMediaRepository } from './media-repository'
import { ensureBuiltinEnums } from './seed'
import { LocalSettingsRepository } from './settings-repository'
import { LocalShowQueryService } from './show-query-service'
import { LocalShowRepository } from './show-repository'

export interface LocalDataLayer {
  db: AppDatabase
  dict: DictService
  shows: ShowRepository
  queries: ShowQueryService
  media: MediaRepository
  settings: SettingsRepository
  exporter: CatalogExporter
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
  onDataChanged?: () => void | Promise<void>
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

  const dict = new LocalDictService(db)
  const shows = new LocalShowRepository(db, {
    now: options.nowIso,
    newId: options.newId,
  })
  const queries = new LocalShowQueryService(db, dict, { now: options.now })
  const media = new LocalMediaRepository(db, { compress: options.compress })
  const settings = new LocalSettingsRepository(db)
  const exporter = new LocalCatalogExporter(db, dict, {
    now: options.nowIso,
    onDataChanged: options.onDataChanged,
  })

  return {
    db,
    dict,
    shows,
    queries,
    media,
    settings,
    exporter,
    close: () => db.close(),
  }
}
