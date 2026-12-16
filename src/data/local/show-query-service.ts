import {
  buildFacets,
  defaultFilterCriteria,
  isMemorialShow,
  queryGroupedShows,
  type Facets,
} from '@/domain/filter'
import { computeStage, daysSinceStart, resolveEndAt } from '@/domain/stage'
import type { DictItem, DictService } from '@/data/ports/dict'
import type {
  DictRefVM,
  ShowCardVM,
  ShowDetailVM,
  ShowQuery,
  ShowQueryService,
} from '@/data/ports/show'
import type { DictName, Setlist, Show } from '@/domain/types'
import type { AppDatabase } from './db'

export const MISSING_LABEL = '已删除项'
export const EMPTY_LABEL = '未选择'

export interface LocalShowQueryServiceOptions {
  now?: () => Date
}

function unique<T>(items: readonly T[]): T[] {
  return Array.from(new Set(items))
}

function cloneSetlistView(setlist: Setlist): Setlist {
  return {
    chapters: setlist.chapters.map((chapter) => ({ ...chapter })),
    songs: setlist.songs.map((song) => ({ ...song, singers: song.singers.slice() })),
  }
}

export class LocalShowQueryService implements ShowQueryService {
  private readonly db: AppDatabase
  private readonly dict: DictService
  private readonly now: () => Date

  constructor(db: AppDatabase, dict: DictService, options: LocalShowQueryServiceOptions = {}) {
    this.db = db
    this.dict = dict
    this.now = options.now ?? (() => new Date())
  }

  async listCards(query: ShowQuery = {}): Promise<ShowCardVM[]> {
    const [shows, statusCodes] = await Promise.all([
      this.db.shows.toArray(),
      this.loadStatusCodes(),
    ])
    const groups = queryGroupedShows(shows, {
      chip: query.chip ?? null,
      criteria: query.criteria ?? defaultFilterCriteria(),
      now: this.now(),
      statusCodeOf: (statusId) => statusCodes.get(statusId) ?? null,
    })
    const ordered = groups.flatMap((group) => group.shows)
    const now = this.now()
    return this.buildCards(ordered, statusCodes, now)
  }

  async listTrashCards(): Promise<ShowCardVM[]> {
    const [shows, statusCodes] = await Promise.all([
      this.db.shows.toArray(),
      this.loadStatusCodes(),
    ])
    const deleted = shows
      .filter((show) => show.deletedAt !== null)
      .sort(
        (a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '') || a.id.localeCompare(b.id),
      )
    return this.buildCards(deleted, statusCodes, this.now())
  }

  async getDetail(id: string): Promise<ShowDetailVM | undefined> {
    const show = await this.db.shows.get(id)
    if (!show) {
      return undefined
    }

    const resolve = (name: DictName, ids: (string | null | undefined)[]) => {
      const clean = unique(ids.filter((value): value is string => Boolean(value)))
      if (clean.length === 0) {
        return Promise.resolve<Record<string, DictItem>>({})
      }
      return this.dict.resolveMany(name, clean)
    }

    const [
      artistItems,
      themeItems,
      statusItems,
      cityItems,
      venueItems,
      typeItems,
      tagItems,
      channelItems,
    ] = await Promise.all([
      resolve('artist', [...show.artistIds, ...show.guestIds]),
      resolve('theme', [show.themeId]),
      resolve('showStatus', [show.statusId]),
      resolve('city', [show.cityId]),
      resolve('venue', [show.venueId]),
      resolve('showType', [show.typeId]),
      resolve('tag', show.tagIds),
      resolve('channel', [show.channelId]),
    ])

    const toRef = (
      items: Record<string, DictItem>,
      id: string | null | undefined,
    ): DictRefVM | null => {
      if (!id) {
        return null
      }
      const item = items[id]
      if (!item) {
        return { id, label: MISSING_LABEL, missing: true, builtinCode: null }
      }
      return {
        id,
        label: item.label,
        missing: false,
        builtinCode: item.builtinCode,
        hidden: item.hidden,
        note: item.profile?.note ?? null,
      }
    }
    const requiredRef = (
      items: Record<string, DictItem>,
      id: string | null | undefined,
    ): DictRefVM => toRef(items, id) ?? { id: '', label: EMPTY_LABEL, missing: false }

    const now = this.now()
    const status = requiredRef(statusItems, show.statusId)
    const statusCode = status.builtinCode ?? null

    return {
      id: show.id,
      title: show.title,
      coverHash: show.cover?.hash ?? null,
      seatMapHash: show.seatMap?.hash ?? null,
      artists: show.artistIds.map(
        (artistId) =>
          toRef(artistItems, artistId) ?? { id: artistId, label: MISSING_LABEL, missing: true },
      ),
      guests: show.guestIds.map(
        (guestId) =>
          toRef(artistItems, guestId) ?? { id: guestId, label: MISSING_LABEL, missing: true },
      ),
      theme: toRef(themeItems, show.themeId),
      saleStartAt: show.saleStartAt,
      startAt: show.startAt,
      endAt: show.endAt,
      endAtResolution: resolveEndAt(show),
      durationMin: show.durationMin,
      city: requiredRef(cityItems, show.cityId),
      venue: requiredRef(venueItems, show.venueId),
      type: requiredRef(typeItems, show.typeId),
      status,
      memorialText: show.memorialText,
      tags: show.tagIds.map(
        (tagId) => toRef(tagItems, tagId) ?? { id: tagId, label: MISSING_LABEL, missing: true },
      ),
      channel: toRef(channelItems, show.channelId),
      price: show.price ? { ...show.price } : null,
      paid: show.paid ? { ...show.paid } : null,
      seat: show.seat,
      ratingHalfStars: show.ratingHalfStars,
      weather: show.weather,
      oneLiner: show.oneLiner,
      notes: show.notes,
      feeling: show.feeling,
      cardStyle: show.cardStyle,
      bg: { ...show.bg },
      favoritedAt: show.favoritedAt,
      setlist: cloneSetlistView(show.setlist),
      sourceShowId: show.sourceShowId,
      createdAt: show.createdAt,
      updatedAt: show.updatedAt,
      deletedAt: show.deletedAt,
      stage: computeStage(show, now, statusCode),
      daysSinceStart: daysSinceStart(show, now),
    }
  }

  async facets(): Promise<Facets> {
    const shows = await this.db.shows.toArray()
    return buildFacets(shows)
  }

  private async loadStatusCodes(): Promise<Map<string, string | null>> {
    const items = await this.dict.list('showStatus', { includeHidden: true })
    const map = new Map<string, string | null>()
    for (const item of items) {
      map.set(item.id, item.builtinCode)
    }
    return map
  }

  private async buildCards(
    shows: readonly Show[],
    statusCodes: Map<string, string | null>,
    now: Date,
  ): Promise<ShowCardVM[]> {
    if (shows.length === 0) {
      return []
    }
    const cleanIds = (ids: (string | null | undefined)[]) =>
      unique(ids.filter((value): value is string => Boolean(value)))

    const [statusItems, cityItems, venueItems, typeItems, channelItems, artistItems] =
      await Promise.all([
        this.dict.resolveMany('showStatus', cleanIds(shows.map((s) => s.statusId))),
        this.dict.resolveMany('city', cleanIds(shows.map((s) => s.cityId))),
        this.dict.resolveMany('venue', cleanIds(shows.map((s) => s.venueId))),
        this.dict.resolveMany('showType', cleanIds(shows.map((s) => s.typeId))),
        this.dict.resolveMany('channel', cleanIds(shows.map((s) => s.channelId))),
        this.dict.resolveMany(
          'artist',
          cleanIds(shows.flatMap((s) => [...s.artistIds, ...s.guestIds])),
        ),
      ])

    const labelOf = (items: Record<string, DictItem>, id: string | null | undefined): string => {
      if (!id) {
        return ''
      }
      return items[id]?.label ?? MISSING_LABEL
    }

    return shows.map((show) => {
      const statusCode = statusCodes.get(show.statusId) ?? null
      const statusItem = statusItems[show.statusId]
      const stage = computeStage(show, now, statusCode)
      return {
        id: show.id,
        title: show.title,
        coverHash: show.cover?.hash ?? null,
        artistLabels: show.artistIds.map((id) => labelOf(artistItems, id)),
        startAt: show.startAt,
        saleStartAt: show.saleStartAt,
        cityLabel: labelOf(cityItems, show.cityId),
        venueLabel: labelOf(venueItems, show.venueId),
        typeLabel: labelOf(typeItems, show.typeId),
        statusId: show.statusId,
        statusLabel: statusItem ? statusItem.label : show.statusId ? MISSING_LABEL : '',
        statusBuiltinCode: statusCode,
        channelLabel: show.channelId ? labelOf(channelItems, show.channelId) : null,
        price: show.price ? { ...show.price } : null,
        paid: show.paid ? { ...show.paid } : null,
        seat: show.seat,
        stage,
        daysSinceStart: daysSinceStart(show, now),
        memorialText: show.memorialText,
        isMemorial: isMemorialShow(show),
        favorited: show.favoritedAt !== null,
        favoriteAt: show.favoritedAt,
        cardStyle: show.cardStyle,
        bg: { ...show.bg },
        createdAt: show.createdAt,
        updatedAt: show.updatedAt,
        deletedAt: show.deletedAt,
      }
    })
  }
}
