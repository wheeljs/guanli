import { wallYear } from './datetime'
import {
  computeStage,
  groupShowsByStage,
  type Stage,
  type StageGroup,
  type StatusCodeResolver,
} from './stage'
import type { ChipBarItem, Show } from './types'

export function isMemorialShow(show: Pick<Show, 'memorialText'>): boolean {
  return (show.memorialText ?? '').trim().length > 0
}

export type MemorialFilter = 'all' | 'only' | 'exclude'

/** 筛选维度中表示“不限”的取值 */
export const ALL_FILTER_VALUE = 'all'

export interface ShowFilterCriteria {
  memorial: MemorialFilter
  /** 'all' 或具体年份（按演出时间 startAt 的年份） */
  year: number | 'all'
  stage: Stage | 'all'
  /** 以下 id 维度均为 'all'（不限）或具体枚举 / 艺人 id */
  statusId: string
  typeId: string
  channelId: string
  cityId: string
  venueId: string
  tagId: string
  themeId: string
  /** 匹配 artistIds ∪ guestIds 任一 */
  artistId: string
}

export function defaultFilterCriteria(): ShowFilterCriteria {
  return {
    memorial: 'all',
    year: 'all',
    stage: 'all',
    statusId: ALL_FILTER_VALUE,
    typeId: ALL_FILTER_VALUE,
    channelId: ALL_FILTER_VALUE,
    cityId: ALL_FILTER_VALUE,
    venueId: ALL_FILTER_VALUE,
    tagId: ALL_FILTER_VALUE,
    themeId: ALL_FILTER_VALUE,
    artistId: ALL_FILTER_VALUE,
  }
}

export function isDefaultFilterCriteria(criteria: ShowFilterCriteria): boolean {
  const defaults = defaultFilterCriteria()
  return (Object.keys(defaults) as (keyof ShowFilterCriteria)[]).every(
    (key) => criteria[key] === defaults[key],
  )
}

/**
 * 判断演出是否满足筛选面板条件（各维度取交集）；
 * 已软删除的演出永不命中。
 */
export function matchesFilter(
  show: Show,
  criteria: ShowFilterCriteria,
  now: Date,
  statusBuiltinCode?: string | null,
): boolean {
  if (show.deletedAt) {
    return false
  }

  if (criteria.memorial === 'only' && !isMemorialShow(show)) {
    return false
  }
  if (criteria.memorial === 'exclude' && isMemorialShow(show)) {
    return false
  }

  if (criteria.year !== 'all' && wallYear(show.startAt) !== criteria.year) {
    return false
  }

  if (criteria.stage !== 'all' && computeStage(show, now, statusBuiltinCode) !== criteria.stage) {
    return false
  }

  if (criteria.statusId !== 'all' && show.statusId !== criteria.statusId) {
    return false
  }
  if (criteria.typeId !== 'all' && show.typeId !== criteria.typeId) {
    return false
  }
  if (criteria.channelId !== 'all' && show.channelId !== criteria.channelId) {
    return false
  }
  if (criteria.cityId !== 'all' && show.cityId !== criteria.cityId) {
    return false
  }
  if (criteria.venueId !== 'all' && show.venueId !== criteria.venueId) {
    return false
  }
  if (criteria.tagId !== 'all' && !show.tagIds.includes(criteria.tagId)) {
    return false
  }
  if (criteria.themeId !== 'all' && show.themeId !== criteria.themeId) {
    return false
  }
  if (
    criteria.artistId !== 'all' &&
    !show.artistIds.includes(criteria.artistId) &&
    !show.guestIds.includes(criteria.artistId)
  ) {
    return false
  }

  return true
}

export function filterShows(
  shows: readonly Show[],
  criteria: ShowFilterCriteria,
  now: Date,
  statusCodeOf: StatusCodeResolver = () => null,
): Show[] {
  return shows.filter((show) => matchesFilter(show, criteria, now, statusCodeOf(show.statusId)))
}

/** 快捷状态条命中判断：全部 / 阶段（past|upcoming|pending）/ 收藏夹 / 指定状态枚举 */
export function matchesChip(
  show: Show,
  chip: Pick<ChipBarItem, 'key' | 'kind' | 'statusEnumId'>,
  now: Date,
  statusBuiltinCode?: string | null,
): boolean {
  if (show.deletedAt) {
    return false
  }
  switch (chip.kind) {
    case 'all':
      return true
    case 'favorites':
      return show.favoritedAt !== null
    case 'stage': {
      if (chip.key !== 'past' && chip.key !== 'upcoming' && chip.key !== 'pending') {
        return false
      }
      return computeStage(show, now, statusBuiltinCode) === chip.key
    }
    case 'status':
      return chip.statusEnumId !== null && show.statusId === chip.statusEnumId
  }
}

export interface ShowQueryOptions {
  /** 当前选中的快捷状态条；null 表示“全部” */
  chip?: Pick<ChipBarItem, 'key' | 'kind' | 'statusEnumId'> | null
  criteria?: ShowFilterCriteria
  now: Date
  /** 将 statusId 解析为内置语义码（阶段兜底用） */
  statusCodeOf?: StatusCodeResolver
}

/** 按快捷键 + 筛选条件过滤出演出（不排序） */
export function queryShows(shows: readonly Show[], options: ShowQueryOptions): Show[] {
  const {
    chip = null,
    criteria = defaultFilterCriteria(),
    now,
    statusCodeOf = () => null,
  } = options
  return shows.filter((show) => {
    const code = statusCodeOf(show.statusId)
    if (chip && !matchesChip(show, chip, now, code)) {
      return false
    }
    return matchesFilter(show, criteria, now, code)
  })
}

/** 查询并按阶段分组排序（首页列表直接消费） */
export function queryGroupedShows(shows: readonly Show[], options: ShowQueryOptions): StageGroup[] {
  const matched = queryShows(shows, options)
  return groupShowsByStage(matched, options.now, options.statusCodeOf)
}

export interface Facets {
  /** 演出年份，降序 */
  years: number[]
  statusIds: string[]
  typeIds: string[]
  channelIds: string[]
  cityIds: string[]
  venueIds: string[]
  tagIds: string[]
  themeIds: string[]
  /** artistIds ∪ guestIds */
  artistIds: string[]
  hasMemorial: boolean
}

function orderedByFrequency(counts: Map<string, number>): string[] {
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id)
}

function bump(counts: Map<string, number>, id: string | null | undefined): void {
  if (!id) {
    return
  }
  counts.set(id, (counts.get(id) ?? 0) + 1)
}

/**
 * 由本地已有演出反推筛选项（排除已软删除）；各维度按出现次数降序。
 * label 解析由上层通过 DictService 完成。
 */
export function buildFacets(shows: readonly Show[]): Facets {
  const years = new Set<number>()
  const status = new Map<string, number>()
  const type = new Map<string, number>()
  const channel = new Map<string, number>()
  const city = new Map<string, number>()
  const venue = new Map<string, number>()
  const tag = new Map<string, number>()
  const theme = new Map<string, number>()
  const artist = new Map<string, number>()
  let hasMemorial = false

  for (const show of shows) {
    if (show.deletedAt) {
      continue
    }
    const year = wallYear(show.startAt)
    if (year !== null) {
      years.add(year)
    }
    bump(status, show.statusId)
    bump(type, show.typeId)
    bump(channel, show.channelId)
    bump(city, show.cityId)
    bump(venue, show.venueId)
    bump(theme, show.themeId)
    for (const id of show.tagIds) {
      bump(tag, id)
    }
    for (const id of show.artistIds) {
      bump(artist, id)
    }
    for (const id of show.guestIds) {
      bump(artist, id)
    }
    if (isMemorialShow(show)) {
      hasMemorial = true
    }
  }

  return {
    years: Array.from(years).sort((a, b) => b - a),
    statusIds: orderedByFrequency(status),
    typeIds: orderedByFrequency(type),
    channelIds: orderedByFrequency(channel),
    cityIds: orderedByFrequency(city),
    venueIds: orderedByFrequency(venue),
    tagIds: orderedByFrequency(tag),
    themeIds: orderedByFrequency(theme),
    artistIds: orderedByFrequency(artist),
    hasMemorial,
  }
}
