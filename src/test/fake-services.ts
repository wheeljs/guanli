import type { App } from 'vue'

import { installServices, type AppServices } from '@/app/providers'
import { defaultChipBar } from '@/domain/chips'
import { defaultFilterCriteria, type Facets } from '@/domain/filter'
import { defaultFieldConfig } from '@/domain/fields'
import { AppError } from '@/data/ports/errors'
import type { DictItem, DictListOptions, DictService, DictUpdatePatch } from '@/data/ports/dict'
import type { DataEvents } from '@/data/ports/events'
import type { DictName } from '@/domain/types'
import type { ShowQuery, ShowQueryService } from '@/data/ports/show'
import type { ShowCardVM } from '@/data/ports/show'
import type { SettingsRepository } from '@/data/ports/settings'
import type { MediaRepository } from '@/data/ports/media'
import type { CatalogExporter } from '@/data/ports/export'
import type { SyncOutcome, SyncService, SyncStatus, WebDavConfig } from '@/data/ports/sync'
import type { Settings, Show } from '@/domain/types'

export function createDefaultSettings(overrides: Partial<Omit<Settings, 'key'>> = {}): Settings {
  return {
    key: 'app',
    currency: 'CNY',
    chipBar: defaultChipBar(),
    showFieldConfig: defaultFieldConfig(),
    showMemorialBadge: true,
    ...overrides,
  }
}

export const EMPTY_FACETS: Facets = {
  years: [],
  statusIds: [],
  typeIds: [],
  channelIds: [],
  cityIds: [],
  venueIds: [],
  tagIds: [],
  themeIds: [],
  artistIds: [],
  hasMemorial: false,
}

/** 测试用字典服务：内存实现，行为对齐 DictService 端口约定 */
export class FakeDictService implements DictService {
  private readonly store = new Map<DictName, DictItem[]>()
  private readonly listeners = new Set<(names: DictName[]) => void>()
  private readonly versions = new Map<DictName, number>()
  ensureCalls: { name: DictName; labels: string[] }[] = []

  seed(name: DictName, items: Partial<DictItem>[]): void {
    this.store.set(
      name,
      items.map((item) => ({
        id: item.id ?? `${name}-${item.label ?? 'item'}`,
        label: item.label ?? '未命名',
        hidden: item.hidden ?? false,
        builtin: item.builtin ?? false,
        builtinCode: item.builtinCode ?? null,
        usageCount: item.usageCount ?? 0,
        lastUsedAt: item.lastUsedAt ?? null,
        profile: item.profile,
      })),
    )
    this.bump(name)
  }

  private items(name: DictName): DictItem[] {
    return this.store.get(name) ?? []
  }

  private bump(name: DictName): void {
    this.versions.set(name, (this.versions.get(name) ?? 0) + 1)
    for (const listener of this.listeners) {
      listener([name])
    }
  }

  preload(): Promise<void> {
    return Promise.resolve()
  }

  resolve(name: DictName, id: string): Promise<DictItem | undefined> {
    return Promise.resolve(this.items(name).find((item) => item.id === id))
  }

  resolveMany(name: DictName, ids: readonly string[]): Promise<Record<string, DictItem>> {
    const result: Record<string, DictItem> = {}
    for (const item of this.items(name)) {
      if (ids.includes(item.id)) {
        result[item.id] = item
      }
    }
    return Promise.resolve(result)
  }

  list(name: DictName, options: DictListOptions = {}): Promise<DictItem[]> {
    const keyword = options.keyword?.trim().toLowerCase() ?? ''
    let result = this.items(name).filter((item) => options.includeHidden || !item.hidden)
    if (keyword) {
      result = result.filter((item) => item.label.toLowerCase().includes(keyword))
    }
    return Promise.resolve(result)
  }

  ensure(name: DictName, labels: readonly string[]): Promise<DictItem[]> {
    this.ensureCalls.push({ name, labels: labels.slice() })
    const current = this.items(name).slice()
    const result: DictItem[] = []
    for (const raw of labels) {
      const label = raw.trim()
      if (!label) {
        continue
      }
      let item = current.find((entry) => entry.label === label)
      if (!item) {
        item = {
          id: `${name}-new-${label}`,
          label,
          hidden: false,
          builtin: false,
          builtinCode: null,
          usageCount: 0,
          lastUsedAt: null,
        }
        current.push(item)
      }
      result.push(item)
    }
    this.store.set(name, current)
    this.bump(name)
    return Promise.resolve(result)
  }

  update(name: DictName, id: string, patch: DictUpdatePatch): Promise<void> {
    const current = this.items(name).slice()
    const index = current.findIndex((item) => item.id === id)
    if (index < 0) {
      return Promise.reject(new AppError('notFound', '该选项不存在或已被删除'))
    }
    const existing = current[index]
    if (!existing) {
      return Promise.reject(new AppError('notFound', '该选项不存在或已被删除'))
    }
    current[index] = {
      ...existing,
      label: patch.label ?? existing.label,
      hidden: patch.hidden ?? existing.hidden,
      profile: patch.profile
        ? {
            note: patch.profile.note ?? existing.profile?.note ?? null,
            members: patch.profile.members ?? existing.profile?.members ?? [],
          }
        : existing.profile,
    }
    this.store.set(name, current)
    this.bump(name)
    return Promise.resolve()
  }

  impactCount(_name: DictName, _id: string): Promise<number> {
    return Promise.resolve(0)
  }

  remove(name: DictName, id: string): Promise<{ affectedShows: number }> {
    this.store.set(
      name,
      this.items(name).filter((item) => item.id !== id),
    )
    this.bump(name)
    return Promise.resolve({ affectedShows: 0 })
  }

  onChange(callback: (names: DictName[]) => void): () => void {
    this.listeners.add(callback)
    return () => {
      this.listeners.delete(callback)
    }
  }

  version(name: DictName): number {
    return this.versions.get(name) ?? 0
  }
}

export function makeCard(
  overrides: Partial<ShowCardVM> & { id: string; title: string },
): ShowCardVM {
  const now = new Date().toISOString()
  return {
    coverHash: null,
    artistLabels: [],
    startAt: '2026-12-20T19:30',
    saleStartAt: null,
    cityLabel: '上海',
    venueLabel: '梅赛德斯-奔驰文化中心',
    typeLabel: '演唱会',
    statusId: 'status-normal',
    statusLabel: '正常',
    statusBuiltinCode: 'status.normal',
    channelLabel: null,
    price: null,
    paid: null,
    seat: null,
    stage: 'upcoming',
    daysSinceStart: null,
    memorialText: null,
    isMemorial: false,
    favorited: false,
    favoriteAt: null,
    cardStyle: 'standard',
    bg: { mode: 'gradient', start: '#1a1714', end: '#2e2620', textColor: '#f5f3f0' },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  }
}

export class FakeSyncService implements SyncService {
  config: WebDavConfig | null
  status: SyncStatus
  syncOutcome: Partial<SyncOutcome>
  testError: Error | null = null
  syncError: Error | null = null
  testCalls: (WebDavConfig | undefined)[] = []
  saveCalls: (WebDavConfig | null)[] = []
  syncCalls = 0

  constructor(
    options: {
      config?: WebDavConfig
      status?: Partial<SyncStatus>
      syncOutcome?: Partial<SyncOutcome>
    } = {},
  ) {
    this.config = options.config ? { ...options.config } : null
    this.status = {
      configured: Boolean(options.config && options.config.baseUrl.trim()),
      lastSyncAt: null,
      lastError: null,
      deviceId: 'test-device',
      ...options.status,
    }
    this.syncOutcome = options.syncOutcome ?? {}
  }

  getConfig(): Promise<WebDavConfig | null> {
    return Promise.resolve(this.config ? { ...this.config } : null)
  }

  saveConfig(config: WebDavConfig | null): Promise<void> {
    this.saveCalls.push(config)
    this.config = config ? { ...config } : null
    this.status = { ...this.status, configured: Boolean(config && config.baseUrl.trim()) }
    return Promise.resolve()
  }

  getStatus(): Promise<SyncStatus> {
    return Promise.resolve({ ...this.status })
  }

  testConnection(config?: WebDavConfig): Promise<void> {
    this.testCalls.push(config)
    if (this.testError) {
      return Promise.reject(this.testError)
    }
    return Promise.resolve()
  }

  syncNow(): Promise<SyncOutcome> {
    this.syncCalls += 1
    if (this.syncError) {
      this.status = { ...this.status, lastError: this.syncError.message }
      return Promise.reject(this.syncError)
    }
    const outcome: SyncOutcome = {
      lastSyncAt: '2026-12-16T10:00:00.000Z',
      shows: 0,
      blobsUploaded: 0,
      ...this.syncOutcome,
    }
    this.status = { ...this.status, lastSyncAt: outcome.lastSyncAt, lastError: null }
    return Promise.resolve(outcome)
  }
}

/** 测试用数据事件：手动触发“数据已变化” */
export class FakeDataEvents implements DataEvents {
  private readonly listeners = new Set<() => void>()

  onDataChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(): void {
    for (const listener of [...this.listeners]) {
      listener()
    }
  }
}

export interface FakeServicesOptions {
  cards?: ShowCardVM[]
  trashCards?: ShowCardVM[]
  settings?: Partial<Omit<Settings, 'key'>>
  dict?: FakeDictService
  /** shows.listAll() 的返回（复用歌单 / 复用歌曲候选） */
  shows?: Show[]
  sync?: FakeSyncService
  events?: FakeDataEvents
}

export interface FakeServicesBag extends AppServices {
  dict: FakeDictService
  cards: ShowCardVM[]
  sync: FakeSyncService
  events: FakeDataEvents
  listCardsQueries: ShowQuery[]
  updateCalls: { id: string; patch: Record<string, unknown> }[]
}

export function createFakeServices(options: FakeServicesOptions = {}): FakeServicesBag {
  const dict = options.dict ?? new FakeDictService()
  const cards = options.cards ?? []
  const sync = options.sync ?? new FakeSyncService()
  const events = options.events ?? new FakeDataEvents()
  const trashCards = options.trashCards ?? []
  const allShows = options.shows ?? []
  let settings: Settings = createDefaultSettings(options.settings)
  const listCardsQueries: ShowQuery[] = []
  const updateCalls: { id: string; patch: Record<string, unknown> }[] = []

  const queries: ShowQueryService = {
    listCards(query = {}) {
      listCardsQueries.push(query)
      const chip = query.chip
      let result = cards.slice()
      if (chip) {
        if (chip.kind === 'stage') {
          result = result.filter((card) => card.stage === chip.key)
        } else if (chip.kind === 'favorites') {
          result = result.filter((card) => card.favorited)
        } else if (chip.kind === 'status') {
          result = result.filter((card) => card.statusId === chip.statusEnumId)
        }
      }
      const criteria = query.criteria ?? defaultFilterCriteria()
      if (criteria.stage !== 'all') {
        result = result.filter((card) => card.stage === criteria.stage)
      }
      if (criteria.cityId !== 'all') {
        result = result.filter((card) => card.cityLabel === criteria.cityId)
      }
      return Promise.resolve(result)
    },
    listTrashCards() {
      return Promise.resolve(trashCards)
    },
    getDetail() {
      return Promise.resolve(undefined)
    },
    facets() {
      return Promise.resolve(EMPTY_FACETS)
    },
  }

  const bag: FakeServicesBag = {
    dict,
    cards,
    sync,
    events,
    listCardsQueries,
    updateCalls,
    queries,
    shows: {
      listAll: () => Promise.resolve(allShows),
      get: () => Promise.resolve(undefined),
      create: () => Promise.reject(new Error('not implemented')),
      update: (id, patch) => {
        updateCalls.push({ id, patch })
        return Promise.reject(new Error('not implemented'))
      },
      softDelete: () => Promise.resolve(),
      restore: () => Promise.resolve(),
      purge: () => Promise.resolve(),
      purgeTrashed: () => Promise.resolve(),
      copy: () => Promise.reject(new Error('not implemented')),
    },
    media: {
      save: () => Promise.resolve({ hash: 'saved-hash' }),
      get: () => Promise.resolve(undefined),
      getMeta: () => Promise.resolve(undefined),
      remove: () => Promise.resolve(),
    } satisfies MediaRepository,
    settings: {
      get: () => Promise.resolve({ ...settings, chipBar: settings.chipBar.slice() }),
      patch: (patch) => {
        settings = { ...settings, ...patch }
        return Promise.resolve()
      },
    } satisfies SettingsRepository,
    exporter: {
      exportZip: () => Promise.reject(new Error('not implemented')),
      importZip: () => Promise.reject(new Error('not implemented')),
    } satisfies CatalogExporter,
  }

  return bag
}

/** 作为 Vue 插件注入 AppServices（测试用） */
export function servicesPlugin(services: AppServices): { install(app: App): void } {
  return {
    install(app: App): void {
      installServices(app, services)
    },
  }
}
