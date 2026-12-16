import { AppError } from '@/data/ports/errors'
import { ENUM_LABEL_MAX_LENGTH } from '@/domain/constants'
import { isValidLabelLength, normalizeLabel } from '@/domain/labels'
import type { DictItem, DictListOptions, DictService, DictUpdatePatch } from '@/data/ports/dict'
import type { Artist, ArtistMember, DictName, EnumField, EnumItem, Show } from '@/domain/types'
import type { AppDatabase } from './db'

const ENUM_FIELDS: readonly EnumField[] = [
  'showType',
  'showStatus',
  'channel',
  'city',
  'venue',
  'theme',
  'tag',
]

const ALL_DICT_NAMES: readonly DictName[] = [...ENUM_FIELDS, 'artist']

function isEnumField(name: DictName): name is EnumField {
  return (ENUM_FIELDS as readonly string[]).includes(name)
}

function compareDictItems(a: DictItem, b: DictItem): number {
  if (a.builtin !== b.builtin) {
    return a.builtin ? -1 : 1
  }
  if (a.usageCount !== b.usageCount) {
    return b.usageCount - a.usageCount
  }
  const aLast = a.lastUsedAt ?? ''
  const bLast = b.lastUsedAt ?? ''
  if (aLast !== bLast) {
    return bLast.localeCompare(aLast)
  }
  return a.label.localeCompare(b.label, 'zh-Hans-CN')
}

function enumRecordToItem(row: EnumItem): DictItem {
  return {
    id: row.id,
    label: row.label,
    hidden: row.hidden,
    builtin: row.builtin,
    builtinCode: row.builtinCode,
    usageCount: row.usageCount,
    lastUsedAt: row.lastUsedAt,
  }
}

function artistRecordToItem(row: Artist, usageCount: number): DictItem {
  return {
    id: row.id,
    label: row.name,
    hidden: false,
    builtin: false,
    builtinCode: null,
    usageCount,
    lastUsedAt: null,
    profile: {
      note: row.note,
      members: row.members.map((m) => ({ ...m })),
    },
  }
}

function uniqueValues<T>(items: readonly T[]): T[] {
  return Array.from(new Set(items))
}

interface DictCache {
  items: Map<string, DictItem>
  loaded: boolean
}

/**
 * 本地 DictService：
 * - 内部缓存每个字典的 id → DictItem；数据源是 enums / artists 两张表（将来换 HTTP 只改加载实现）
 * - preload 预热（single-flight）；读不抛错，写抛 AppError 并递增版本号通知订阅者
 */
export interface LocalDictServiceOptions {
  /** 写入提交后回调（用于跨标签页数据变更通知） */
  onWrite?: () => void
}

export class LocalDictService implements DictService {
  private readonly db: AppDatabase
  private readonly onWrite?: () => void
  private readonly caches = new Map<DictName, DictCache>()
  private readonly inflight = new Map<DictName, Promise<void>>()
  private readonly versions = new Map<DictName, number>()
  private readonly listeners = new Set<(names: DictName[]) => void>()

  constructor(db: AppDatabase, options: LocalDictServiceOptions = {}) {
    this.db = db
    this.onWrite = options.onWrite
  }

  async preload(names: readonly DictName[] = ALL_DICT_NAMES): Promise<void> {
    await Promise.all(
      uniqueValues(names).map(async (name) => {
        try {
          // 预热总是重新拉取（回前台 / 同步后能看到其他设备或导入的变化），并发去重
          await this.loadAndCache(name)
        } catch {
          // 预热失败不阻塞首屏，保留已有陈旧缓存；下次 preload 再试
        }
      }),
    )
  }

  async resolve(name: DictName, id: string): Promise<DictItem | undefined> {
    await this.tryEnsureLoaded(name)
    return this.cacheOf(name).items.get(id)
  }

  async resolveMany(name: DictName, ids: readonly string[]): Promise<Record<string, DictItem>> {
    await this.tryEnsureLoaded(name)
    const cache = this.cacheOf(name).items
    const result: Record<string, DictItem> = {}
    for (const id of uniqueValues(ids)) {
      const item = cache.get(id)
      if (item) {
        result[id] = item
      }
    }
    return result
  }

  async list(name: DictName, options: DictListOptions = {}): Promise<DictItem[]> {
    await this.tryEnsureLoaded(name)
    let items = Array.from(this.cacheOf(name).items.values())
    if (!options.includeHidden) {
      items = items.filter((item) => !item.hidden)
    }
    const keyword = options.keyword ? normalizeLabel(options.keyword).toLowerCase() : ''
    if (keyword) {
      items = items.filter((item) => item.label.toLowerCase().includes(keyword))
    }
    return items.sort(compareDictItems)
  }

  async ensure(name: DictName, labels: readonly string[]): Promise<DictItem[]> {
    const normalized: string[] = []
    for (const raw of labels) {
      const label = normalizeLabel(raw)
      if (!label) {
        normalized.push('')
        continue
      }
      if (!isValidLabelLength(label)) {
        throw new AppError('validation', `名称不能超过 ${ENUM_LABEL_MAX_LENGTH} 个字符`)
      }
      normalized.push(label)
    }

    await this.ensureLoaded(name)
    const cache = this.cacheOf(name)
    const now = new Date().toISOString()
    const result: DictItem[] = []
    let created = false

    for (const label of normalized) {
      if (!label) {
        continue
      }
      let item = this.findByLabel(cache.items, label)
      if (!item) {
        if (isEnumField(name)) {
          const row: EnumItem = {
            id: crypto.randomUUID(),
            field: name,
            label,
            builtin: false,
            builtinCode: null,
            hidden: false,
            usageCount: 0,
            lastUsedAt: null,
            createdAt: now,
            updatedAt: now,
          }
          await this.db.enums.add(row)
          item = enumRecordToItem(row)
        } else {
          const row: Artist = {
            id: crypto.randomUUID(),
            name: label,
            note: null,
            members: [],
            createdAt: now,
            updatedAt: now,
          }
          await this.db.artists.add(row)
          item = artistRecordToItem(row, 0)
        }
        cache.items.set(item.id, item)
        created = true
      }
      result.push(item)
    }

    if (created) {
      this.bumpVersion([name])
      this.onWrite?.()
    }
    return result
  }

  async update(name: DictName, id: string, patch: DictUpdatePatch): Promise<void> {
    await this.ensureLoaded(name)
    const cache = this.cacheOf(name)
    const cached = cache.items.get(id)
    if (!cached) {
      throw new AppError('notFound', '该选项不存在或已被删除')
    }
    const now = new Date().toISOString()

    let nextLabel: string | undefined
    if (patch.label !== undefined) {
      const normalized = normalizeLabel(patch.label)
      if (!normalized) {
        throw new AppError('validation', '名称不能为空')
      }
      if (!isValidLabelLength(normalized)) {
        throw new AppError('validation', `名称不能超过 ${ENUM_LABEL_MAX_LENGTH} 个字符`)
      }
      const duplicate = this.findByLabel(cache.items, normalized)
      if (duplicate && duplicate.id !== id) {
        throw new AppError('precondition', `已存在同名选项「${normalized}」`)
      }
      nextLabel = normalized
    }

    if (isEnumField(name)) {
      const row = await this.db.enums.get(id)
      if (!row) {
        throw new AppError('notFound', '该选项不存在或已被删除')
      }
      let changed = false
      if (nextLabel !== undefined && row.label !== nextLabel) {
        row.label = nextLabel
        changed = true
      }
      if (patch.hidden !== undefined && row.hidden !== Boolean(patch.hidden)) {
        row.hidden = Boolean(patch.hidden)
        changed = true
      }
      if (!changed) {
        return
      }
      row.updatedAt = now
      await this.db.enums.put(row)
      const nextItem = enumRecordToItem(row)
      cache.items.set(id, nextItem)
      this.bumpVersion([name])
      this.onWrite?.()
      return
    }

    const row = await this.db.artists.get(id)
    if (!row) {
      throw new AppError('notFound', '该艺人不存在或已被删除')
    }
    let changed = false
    if (nextLabel !== undefined && row.name !== nextLabel) {
      row.name = nextLabel
      changed = true
    }
    if (patch.profile) {
      if (patch.profile.note !== undefined && patch.profile.note !== row.note) {
        row.note = patch.profile.note === null ? null : patch.profile.note
        changed = true
      }
      if (patch.profile.members !== undefined) {
        const members: ArtistMember[] = []
        for (const member of patch.profile.members) {
          const memberName = normalizeLabel(member.name)
          if (!memberName) {
            continue
          }
          members.push({ id: member.id || crypto.randomUUID(), name: memberName })
        }
        row.members = members
        changed = true
      }
    }
    if (!changed) {
      return
    }
    row.updatedAt = now
    await this.db.artists.put(row)
    const previousUsage = cached.usageCount
    cache.items.set(id, artistRecordToItem(row, previousUsage))
    this.bumpVersion([name])
    this.onWrite?.()
  }

  async impactCount(name: DictName, id: string): Promise<number> {
    const shows = await this.db.shows.toArray()
    return shows.filter((show) => showReferencesDict(show, name, id)).length
  }

  async remove(name: DictName, id: string): Promise<{ affectedShows: number }> {
    await this.ensureLoaded(name)
    const cache = this.cacheOf(name)
    const cached = cache.items.get(id)
    if (!cached) {
      throw new AppError('notFound', '该选项不存在或已被删除')
    }
    const now = new Date().toISOString()
    let affectedShows: number

    if (isEnumField(name)) {
      if (cached.builtin) {
        throw new AppError('precondition', '内置选项不可删除，可将其隐藏')
      }
      const field = name
      affectedShows = await this.db.transaction('rw', this.db.enums, this.db.shows, async () => {
        await this.db.enums.delete(id)
        const shows = await this.db.shows.toArray()
        let affected = 0
        for (const show of shows) {
          const cleared = clearShowEnumReference(show, field, id)
          if (!cleared) {
            continue
          }
          cleared.updatedAt = now
          await this.db.shows.put(cleared)
          affected += 1
        }
        return affected
      })
    } else {
      affectedShows = await this.db.transaction('rw', this.db.artists, this.db.shows, async () => {
        await this.db.artists.delete(id)
        const shows = await this.db.shows.toArray()
        let affected = 0
        for (const show of shows) {
          const hasArtist = show.artistIds.includes(id)
          const hasGuest = show.guestIds.includes(id)
          if (!hasArtist && !hasGuest) {
            continue
          }
          const next: Show = {
            ...show,
            artistIds: hasArtist ? show.artistIds.filter((x) => x !== id) : show.artistIds,
            guestIds: hasGuest ? show.guestIds.filter((x) => x !== id) : show.guestIds,
            updatedAt: now,
          }
          await this.db.shows.put(next)
          affected += 1
        }
        return affected
      })
    }

    cache.items.delete(id)
    this.bumpVersion([name])
    this.onWrite?.()
    return { affectedShows }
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

  private cacheOf(name: DictName): DictCache {
    let cache = this.caches.get(name)
    if (!cache) {
      cache = { items: new Map(), loaded: false }
      this.caches.set(name, cache)
    }
    return cache
  }

  private async tryEnsureLoaded(name: DictName): Promise<void> {
    try {
      await this.ensureLoaded(name)
    } catch {
      // 读接口不抛错：失败时回退陈旧缓存（没有则是空缓存）
    }
  }

  private async ensureLoaded(name: DictName): Promise<void> {
    if (this.cacheOf(name).loaded) {
      return
    }
    await this.loadAndCache(name)
  }

  /** 从数据源加载并替换缓存（single-flight）；成功后递增版本号通知订阅者 */
  private loadAndCache(name: DictName): Promise<void> {
    const pending = this.inflight.get(name)
    if (pending) {
      return pending
    }
    const task = (async () => {
      const items = await this.loadFromDb(name)
      const cache = this.cacheOf(name)
      cache.items = items
      cache.loaded = true
      this.bumpVersion([name])
    })().finally(() => {
      this.inflight.delete(name)
    })
    this.inflight.set(name, task)
    return task
  }

  private async loadFromDb(name: DictName): Promise<Map<string, DictItem>> {
    const map = new Map<string, DictItem>()
    if (isEnumField(name)) {
      const rows = await this.db.enums.where('field').equals(name).toArray()
      for (const row of rows) {
        map.set(row.id, enumRecordToItem(row))
      }
      return map
    }
    const [artists, shows] = await Promise.all([this.db.artists.toArray(), this.db.shows.toArray()])
    const usage = new Map<string, number>()
    for (const show of shows) {
      for (const id of uniqueValues([...show.artistIds, ...show.guestIds])) {
        usage.set(id, (usage.get(id) ?? 0) + 1)
      }
    }
    for (const artist of artists) {
      map.set(artist.id, artistRecordToItem(artist, usage.get(artist.id) ?? 0))
    }
    return map
  }

  private findByLabel(items: Map<string, DictItem>, normalizedLabel: string): DictItem | undefined {
    for (const item of items.values()) {
      if (normalizeLabel(item.label) === normalizedLabel) {
        return item
      }
    }
    return undefined
  }

  private bumpVersion(names: readonly DictName[]): void {
    const unique = Array.from(new Set(names))
    for (const name of unique) {
      this.versions.set(name, (this.versions.get(name) ?? 0) + 1)
    }
    for (const listener of this.listeners) {
      try {
        listener(unique)
      } catch {
        // 订阅者异常不影响其他订阅者与主流程
      }
    }
  }
}

function showReferencesDict(show: Show, name: DictName, id: string): boolean {
  switch (name) {
    case 'showType':
      return show.typeId === id
    case 'showStatus':
      return show.statusId === id
    case 'channel':
      return show.channelId === id
    case 'city':
      return show.cityId === id
    case 'venue':
      return show.venueId === id
    case 'theme':
      return show.themeId === id
    case 'tag':
      return show.tagIds.includes(id)
    case 'artist':
      return show.artistIds.includes(id) || show.guestIds.includes(id)
  }
}

/** 删除枚举时清空演出引用：可选单值为 null、必填单值置空串 ''（保存前校验会要求重选）、多值移除该项 */
function clearShowEnumReference(show: Show, field: EnumField, id: string): Show | null {
  switch (field) {
    case 'showType':
      return show.typeId === id ? { ...show, typeId: '' } : null
    case 'showStatus':
      return show.statusId === id ? { ...show, statusId: '' } : null
    case 'city':
      return show.cityId === id ? { ...show, cityId: '' } : null
    case 'venue':
      return show.venueId === id ? { ...show, venueId: '' } : null
    case 'channel':
      return show.channelId === id ? { ...show, channelId: null } : null
    case 'theme':
      return show.themeId === id ? { ...show, themeId: null } : null
    case 'tag': {
      if (!show.tagIds.includes(id)) {
        return null
      }
      return { ...show, tagIds: show.tagIds.filter((x) => x !== id) }
    }
  }
}
