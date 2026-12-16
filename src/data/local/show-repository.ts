import { AppError } from '@/data/ports/errors'
import { copyShow } from '@/domain/copy'
import { DEFAULT_CARD_BG, DEFAULT_CARD_STYLE, DEFAULT_STATUS_CODE } from '@/domain/constants'
import { defaultIdFactory, type IdFactory } from '@/domain/ids'
import { emptySetlist, normalizeSetlist } from '@/domain/setlist'
import { addTombstone } from './sync-state'
import type { AppDatabase } from './db'
import type { CardBg, EnumField, MediaRef, Money, Setlist, Show } from '@/domain/types'
import type { ShowInput, ShowPatch, ShowRepository } from '@/data/ports/show'

export interface LocalShowRepositoryOptions {
  now?: () => string
  newId?: IdFactory
  /** 写入提交后回调（用于跨标签页数据变更通知） */
  onWrite?: () => void
}

interface EnumRef {
  field: EnumField
  id: string
}

function defaultNow(): string {
  return new Date().toISOString()
}

function cloneMediaRef(ref: MediaRef | null | undefined): MediaRef | null {
  return ref ? { hash: ref.hash } : null
}

function cloneMoney(money: Money | null | undefined): Money | null {
  return money ? { amountMinor: money.amountMinor, currency: money.currency } : null
}

function cloneBg(bg: CardBg | null | undefined): CardBg {
  const source = bg ?? DEFAULT_CARD_BG
  return {
    mode: source.mode,
    start: source.start,
    end: source.end ?? null,
    textColor: source.textColor,
  }
}

function cloneSetlist(setlist: Setlist | undefined): Setlist {
  if (!setlist) {
    return emptySetlist()
  }
  return normalizeSetlist({
    chapters: setlist.chapters.map((chapter) => ({ ...chapter })),
    songs: setlist.songs.map((song) => ({ ...song, singers: song.singers.slice() })),
  })
}

function trimOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  return value.trim().length > 0 ? value : null
}

function collectEnumRefs(show: Show): EnumRef[] {
  const refs: EnumRef[] = []
  const push = (field: EnumField, id: string | null | undefined) => {
    if (id) {
      refs.push({ field, id })
    }
  }
  push('showType', show.typeId)
  push('showStatus', show.statusId)
  push('city', show.cityId)
  push('venue', show.venueId)
  push('channel', show.channelId)
  push('theme', show.themeId)
  for (const id of show.tagIds) {
    push('tag', id)
  }
  return refs
}

function refKey(ref: EnumRef): string {
  return `${ref.field}:${ref.id}`
}

export class LocalShowRepository implements ShowRepository {
  private readonly db: AppDatabase
  private readonly now: () => string
  private readonly newId: IdFactory
  private readonly onWrite?: () => void

  constructor(db: AppDatabase, options: LocalShowRepositoryOptions = {}) {
    this.db = db
    this.now = options.now ?? defaultNow
    this.newId = options.newId ?? defaultIdFactory
    this.onWrite = options.onWrite
  }

  async listAll(): Promise<Show[]> {
    return this.db.shows.toArray()
  }

  async get(id: string): Promise<Show | undefined> {
    return this.db.shows.get(id)
  }

  async create(input: ShowInput): Promise<Show> {
    const now = this.now()
    const show: Show = {
      id: this.newId(),
      title: input.title.trim(),
      cover: cloneMediaRef(input.cover),
      seatMap: cloneMediaRef(input.seatMap),
      artistIds: input.artistIds ? [...input.artistIds] : [],
      guestIds: input.guestIds ? [...input.guestIds] : [],
      themeId: input.themeId ?? null,
      saleStartAt: input.saleStartAt ?? null,
      startAt: input.startAt ?? null,
      endAt: input.endAt ?? null,
      durationMin: input.durationMin ?? null,
      cityId: input.cityId,
      venueId: input.venueId,
      typeId: input.typeId,
      statusId: input.statusId,
      memorialText: trimOrNull(input.memorialText?.trim()),
      tagIds: input.tagIds ? [...input.tagIds] : [],
      channelId: input.channelId ?? null,
      price: cloneMoney(input.price),
      paid: cloneMoney(input.paid),
      seat: input.seat ?? null,
      ratingHalfStars: input.ratingHalfStars ?? null,
      weather: input.weather ?? null,
      oneLiner: input.oneLiner ?? null,
      notes: input.notes ?? null,
      feeling: input.feeling ?? null,
      cardStyle: input.cardStyle ?? DEFAULT_CARD_STYLE,
      bg: cloneBg(input.bg),
      favoritedAt: input.favoritedAt ?? null,
      setlist: cloneSetlist(input.setlist),
      sourceShowId: input.sourceShowId ?? null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }

    await this.db.transaction('rw', this.db.shows, this.db.enums, async () => {
      await this.db.shows.add(show)
      await this.applyEnumUsageDelta(collectEnumRefs(show), 1, true, now)
    })
    this.onWrite?.()
    return show
  }

  async update(id: string, patch: ShowPatch): Promise<Show> {
    const now = this.now()
    const next = await this.db.transaction('rw', this.db.shows, this.db.enums, async () => {
      const existing = await this.db.shows.get(id)
      if (!existing) {
        throw new AppError('notFound', '演出不存在或已被彻底删除')
      }

      const next: Show = {
        ...existing,
        ...patch,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: now,
        deletedAt: existing.deletedAt,
      }
      if (patch.cover !== undefined) {
        next.cover = cloneMediaRef(patch.cover)
      }
      if (patch.seatMap !== undefined) {
        next.seatMap = cloneMediaRef(patch.seatMap)
      }
      if (patch.artistIds !== undefined) {
        next.artistIds = [...patch.artistIds]
      }
      if (patch.guestIds !== undefined) {
        next.guestIds = [...patch.guestIds]
      }
      if (patch.tagIds !== undefined) {
        next.tagIds = [...patch.tagIds]
      }
      if (patch.price !== undefined) {
        next.price = cloneMoney(patch.price)
      }
      if (patch.paid !== undefined) {
        next.paid = cloneMoney(patch.paid)
      }
      if (patch.bg !== undefined) {
        next.bg = cloneBg(patch.bg)
      }
      if (patch.setlist !== undefined) {
        next.setlist = cloneSetlist(patch.setlist)
      }
      if (patch.memorialText !== undefined) {
        next.memorialText = trimOrNull(patch.memorialText)
      }

      await this.db.shows.put(next)
      await this.syncEnumUsage(existing, next, now)
      return next
    })
    this.onWrite?.()
    return next
  }

  async softDelete(id: string): Promise<void> {
    const now = this.now()
    await this.db.transaction('rw', this.db.shows, async () => {
      const existing = await this.db.shows.get(id)
      if (!existing) {
        throw new AppError('notFound', '演出不存在或已被彻底删除')
      }
      if (existing.deletedAt) {
        return
      }
      await this.db.shows.put({ ...existing, deletedAt: now, updatedAt: now })
    })
    this.onWrite?.()
  }

  async restore(id: string): Promise<void> {
    const now = this.now()
    await this.db.transaction('rw', this.db.shows, async () => {
      const existing = await this.db.shows.get(id)
      if (!existing) {
        throw new AppError('notFound', '演出不存在或已被彻底删除')
      }
      if (!existing.deletedAt) {
        return
      }
      await this.db.shows.put({ ...existing, deletedAt: null, updatedAt: now })
    })
    this.onWrite?.()
  }

  async purge(id: string): Promise<void> {
    const now = this.now()
    await this.db.transaction(
      'rw',
      [this.db.shows, this.db.enums, this.db.syncState, this.db.media, this.db.blobs],
      async () => {
        const existing = await this.db.shows.get(id)
        if (!existing) {
          throw new AppError('notFound', '演出不存在或已被彻底删除')
        }
        await this.db.shows.delete(id)
        await addTombstone(this.db, id, now)
        await this.applyEnumUsageDelta(collectEnumRefs(existing), -1, false, now)
        await this.cleanupUnreferencedMedia([existing.cover?.hash, existing.seatMap?.hash])
      },
    )
    this.onWrite?.()
  }

  async purgeTrashed(): Promise<void> {
    const now = this.now()
    await this.db.transaction(
      'rw',
      [this.db.shows, this.db.enums, this.db.syncState, this.db.media, this.db.blobs],
      async () => {
        const trashed = (await this.db.shows.toArray()).filter((show) => show.deletedAt !== null)
        if (trashed.length === 0) {
          return
        }
        const mediaHashes: (string | undefined)[] = []
        for (const show of trashed) {
          await this.db.shows.delete(show.id)
          await addTombstone(this.db, show.id, now)
          await this.applyEnumUsageDelta(collectEnumRefs(show), -1, false, now)
          mediaHashes.push(show.cover?.hash, show.seatMap?.hash)
        }
        await this.cleanupUnreferencedMedia(mediaHashes)
      },
    )
    this.onWrite?.()
  }

  async copy(id: string): Promise<Show> {
    const now = this.now()
    const copied = await this.db.transaction('rw', this.db.shows, this.db.enums, async () => {
      const source = await this.db.shows.get(id)
      if (!source) {
        throw new AppError('notFound', '演出不存在或已被彻底删除')
      }
      const statusEnums = await this.db.enums.where('field').equals('showStatus').toArray()
      const normal = statusEnums.find((item) => item.builtinCode === DEFAULT_STATUS_CODE)
      if (!normal) {
        throw new AppError('notFound', '内置状态“正常”不存在，无法复制演出')
      }
      const copied = copyShow(source, {
        now,
        normalStatusId: normal.id,
        newId: this.newId,
      })
      await this.db.shows.add(copied)
      await this.applyEnumUsageDelta(collectEnumRefs(copied), 1, true, now)
      return copied
    })
    this.onWrite?.()
    return copied
  }

  private async syncEnumUsage(previous: Show, next: Show, now: string): Promise<void> {
    const before = new Map(collectEnumRefs(previous).map((ref) => [refKey(ref), ref]))
    const after = new Map(collectEnumRefs(next).map((ref) => [refKey(ref), ref]))
    const added: EnumRef[] = []
    const removed: EnumRef[] = []
    const kept: EnumRef[] = []
    for (const [key, ref] of after) {
      if (before.has(key)) {
        kept.push(ref)
      } else {
        added.push(ref)
      }
    }
    for (const [key, ref] of before) {
      if (!after.has(key)) {
        removed.push(ref)
      }
    }
    await this.applyEnumUsageDelta(removed, -1, false, now)
    await this.applyEnumUsageDelta(added, 1, true, now)
    await this.applyEnumUsageDelta(kept, 0, true, now)
  }

  /** 维护枚举的 usageCount / lastUsedAt（仅用于“常看”排序，不改枚举 updatedAt） */
  private async applyEnumUsageDelta(
    refs: readonly EnumRef[],
    delta: number,
    touch: boolean,
    now: string,
  ): Promise<void> {
    const seen = new Set<string>()
    for (const ref of refs) {
      const key = refKey(ref)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const row = await this.db.enums.get(ref.id)
      if (!row) {
        continue
      }
      const nextCount = Math.max(0, row.usageCount + delta)
      const nextLastUsedAt = touch ? now : row.lastUsedAt
      if (nextCount === row.usageCount && nextLastUsedAt === row.lastUsedAt) {
        continue
      }
      await this.db.enums.put({ ...row, usageCount: nextCount, lastUsedAt: nextLastUsedAt })
    }
  }

  private async cleanupUnreferencedMedia(hashes: (string | undefined)[]): Promise<void> {
    const candidates = new Set(hashes.filter((hash): hash is string => Boolean(hash)))
    if (candidates.size === 0) {
      return
    }
    const remaining = await this.db.shows.toArray()
    for (const hash of candidates) {
      const referenced = remaining.some(
        (show) => show.cover?.hash === hash || show.seatMap?.hash === hash,
      )
      if (referenced) {
        continue
      }
      await this.db.media.delete(hash)
      await this.db.blobs.delete(hash)
    }
  }
}
