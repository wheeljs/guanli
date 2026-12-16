import { describe, expect, it } from 'vitest'

import {
  buildFacets,
  defaultFilterCriteria,
  filterShows,
  isDefaultFilterCriteria,
  isMemorialShow,
  matchesChip,
  matchesFilter,
  queryGroupedShows,
  queryShows,
} from '../filter'
import { defaultChipBar } from '../chips'
import { makeShow, statusCodes } from './fixtures'

const CODES = statusCodes({
  'status-normal': 'status.normal',
  'status-not-on-sale': 'status.notOnSale',
  'status-not-issued': 'status.notIssued',
  'status-cancelled': 'status.cancelled',
  'status-missed': 'status.missed',
})

const NOW = new Date(2026, 11, 16, 12, 0)

function baseShow(overrides: Parameters<typeof makeShow>[0] = {}) {
  return makeShow({
    startAt: '2026-12-20T19:30',
    cityId: 'city-sh',
    venueId: 'venue-1',
    typeId: 'type-concert',
    statusId: 'status-normal',
    channelId: 'channel-damai',
    themeId: 'theme-1',
    tagIds: ['tag-1'],
    artistIds: ['artist-1'],
    guestIds: [],
    ...overrides,
  })
}

describe('isMemorialShow', () => {
  it('非空文本即纪念场', () => {
    expect(isMemorialShow({ memorialText: null })).toBe(false)
    expect(isMemorialShow({ memorialText: '   ' })).toBe(false)
    expect(isMemorialShow({ memorialText: '第一百场' })).toBe(true)
  })
})

describe('matchesFilter', () => {
  it('默认条件命中未删除演出，已删除永不命中', () => {
    const show = baseShow()
    expect(isDefaultFilterCriteria(defaultFilterCriteria())).toBe(true)
    expect(matchesFilter(show, defaultFilterCriteria(), NOW)).toBe(true)
    expect(
      matchesFilter(
        baseShow({ deletedAt: '2026-01-01T00:00:00.000Z' }),
        defaultFilterCriteria(),
        NOW,
      ),
    ).toBe(false)
    expect(isDefaultFilterCriteria({ ...defaultFilterCriteria(), cityId: 'city-sh' })).toBe(false)
  })

  it('纪念场次：仅显示 / 不显示', () => {
    const memorial = baseShow({ memorialText: '第一百场' })
    const normal = baseShow({ memorialText: null })
    const only = { ...defaultFilterCriteria(), memorial: 'only' as const }
    const exclude = { ...defaultFilterCriteria(), memorial: 'exclude' as const }
    expect(matchesFilter(memorial, only, NOW)).toBe(true)
    expect(matchesFilter(normal, only, NOW)).toBe(false)
    expect(matchesFilter(memorial, exclude, NOW)).toBe(false)
    expect(matchesFilter(normal, exclude, NOW)).toBe(true)
  })

  it('按年份（startAt 的年份）筛选', () => {
    const criteria = { ...defaultFilterCriteria(), year: 2026 }
    expect(matchesFilter(baseShow({ startAt: '2026-01-01' }), criteria, NOW)).toBe(true)
    expect(matchesFilter(baseShow({ startAt: '2025-12-31' }), criteria, NOW)).toBe(false)
    expect(matchesFilter(baseShow({ startAt: null }), criteria, NOW)).toBe(false)
  })

  it('按阶段筛选（自动计算）', () => {
    const past = { ...defaultFilterCriteria(), stage: 'past' as const }
    const pending = { ...defaultFilterCriteria(), stage: 'pending' as const }
    expect(matchesFilter(baseShow({ startAt: '2026-12-01T20:00' }), past, NOW)).toBe(true)
    expect(matchesFilter(baseShow(), past, NOW)).toBe(false)
    expect(
      matchesFilter(
        baseShow({ startAt: '2027-01-01T20:00', saleStartAt: '2026-12-30T10:00' }),
        pending,
        NOW,
      ),
    ).toBe(true)
  })

  it('状态 / 类型 / 渠道 / 城市 / 场馆 / 主题 / 标签 精确匹配', () => {
    const show = baseShow()
    const withCriteria = (patch: Partial<ReturnType<typeof defaultFilterCriteria>>) =>
      matchesFilter(show, { ...defaultFilterCriteria(), ...patch }, NOW)
    expect(withCriteria({ statusId: 'status-normal' })).toBe(true)
    expect(withCriteria({ statusId: 'status-cancelled' })).toBe(false)
    expect(withCriteria({ typeId: 'type-concert' })).toBe(true)
    expect(withCriteria({ typeId: 'type-other' })).toBe(false)
    expect(withCriteria({ channelId: 'channel-damai' })).toBe(true)
    expect(withCriteria({ channelId: 'channel-other' })).toBe(false)
    expect(withCriteria({ cityId: 'city-sh' })).toBe(true)
    expect(withCriteria({ cityId: 'city-bj' })).toBe(false)
    expect(withCriteria({ venueId: 'venue-1' })).toBe(true)
    expect(withCriteria({ venueId: 'venue-2' })).toBe(false)
    expect(withCriteria({ themeId: 'theme-1' })).toBe(true)
    expect(withCriteria({ themeId: 'theme-2' })).toBe(false)
    expect(withCriteria({ tagId: 'tag-1' })).toBe(true)
    expect(withCriteria({ tagId: 'tag-2' })).toBe(false)
  })

  it('艺人维度匹配 artistIds ∪ guestIds', () => {
    const show = baseShow({ artistIds: ['artist-1'], guestIds: ['artist-guest'] })
    expect(matchesFilter(show, { ...defaultFilterCriteria(), artistId: 'artist-guest' }, NOW)).toBe(
      true,
    )
    expect(matchesFilter(show, { ...defaultFilterCriteria(), artistId: 'artist-x' }, NOW)).toBe(
      false,
    )
  })

  it('多维度取交集；filterShows 透传状态码兜底', () => {
    const shows = [
      baseShow({ id: 'a' }),
      baseShow({ id: 'b', cityId: 'city-bj' }),
      baseShow({ id: 'c', cityId: 'city-sh', typeId: 'type-festival' }),
    ]
    const criteria = { ...defaultFilterCriteria(), cityId: 'city-sh', typeId: 'type-concert' }
    expect(filterShows(shows, criteria, NOW).map((s) => s.id)).toEqual(['a'])

    const noTime = baseShow({ id: 'nt', startAt: null, statusId: 'status-cancelled' })
    const cancelledPending = { ...defaultFilterCriteria(), stage: 'upcoming' as const }
    // 状态码为已取消且无时间：不归入任何阶段
    expect(filterShows([noTime], cancelledPending, NOW, CODES)).toEqual([])
    // 状态码缺失（自定义状态）时按兜底归入待开演
    expect(filterShows([noTime], cancelledPending, NOW, () => null).map((s) => s.id)).toEqual([
      'nt',
    ])
  })
})

describe('matchesChip', () => {
  const chips = defaultChipBar()
  const all = chips[0]
  const past = chips[1]
  const upcoming = chips[2]
  const pending = chips[3]
  const favorites = chips[4]
  if (!all || !past || !upcoming || !pending || !favorites) {
    throw new Error('chips missing')
  }

  it('全部 / 阶段 / 收藏夹', () => {
    const upcomingShow = baseShow()
    const pastShow = baseShow({ startAt: '2026-12-01T20:00' })
    const pendingShow = baseShow({ startAt: '2027-01-01T20:00', saleStartAt: '2026-12-30T10:00' })
    const favShow = baseShow({ favoritedAt: '2026-12-10T00:00:00.000Z' })

    expect(matchesChip(upcomingShow, all, NOW)).toBe(true)
    expect(matchesChip(pastShow, past, NOW)).toBe(true)
    expect(matchesChip(upcomingShow, past, NOW)).toBe(false)
    expect(matchesChip(upcomingShow, upcoming, NOW)).toBe(true)
    expect(matchesChip(pendingShow, upcoming, NOW)).toBe(false)
    expect(matchesChip(pendingShow, pending, NOW)).toBe(true)
    expect(matchesChip(favShow, favorites, NOW)).toBe(true)
    expect(matchesChip(upcomingShow, favorites, NOW)).toBe(false)
  })

  it('状态 chip 按 statusEnumId 匹配', () => {
    const statusChip = {
      key: 'status:status-cancelled',
      kind: 'status' as const,
      statusEnumId: 'status-cancelled',
    }
    expect(matchesChip(baseShow({ statusId: 'status-cancelled' }), statusChip, NOW)).toBe(true)
    expect(matchesChip(baseShow(), statusChip, NOW)).toBe(false)
    expect(matchesChip(baseShow(), { key: 'x', kind: 'status', statusEnumId: null }, NOW)).toBe(
      false,
    )
  })

  it('已删除演出不命中任何 chip', () => {
    const deleted = baseShow({ deletedAt: '2026-01-01T00:00:00.000Z', startAt: '2026-12-01' })
    expect(matchesChip(deleted, all, NOW)).toBe(false)
    expect(matchesChip(deleted, past, NOW)).toBe(false)
  })
})

describe('queryShows / queryGroupedShows', () => {
  const shows = [
    baseShow({ id: 'past', startAt: '2026-12-01T20:00', typeId: 'type-concert' }),
    baseShow({ id: 'upcoming-1', startAt: '2026-12-25T20:00', typeId: 'type-concert' }),
    baseShow({
      id: 'upcoming-2',
      startAt: '2026-12-20T20:00',
      typeId: 'type-festival',
      cityId: 'city-bj',
    }),
    baseShow({
      id: 'pending',
      startAt: '2027-02-01T20:00',
      saleStartAt: '2027-01-01T10:00',
    }),
  ]

  it('chip 与筛选条件叠加', () => {
    const filtered = queryShows(shows, {
      chip: { key: 'upcoming', kind: 'stage', statusEnumId: null },
      criteria: { ...defaultFilterCriteria(), cityId: 'city-sh' },
      now: NOW,
    })
    expect(filtered.map((s) => s.id)).toEqual(['upcoming-1'])
  })

  it('分组顺序与组内排序', () => {
    const groups = queryGroupedShows(shows, {
      criteria: defaultFilterCriteria(),
      now: NOW,
      statusCodeOf: CODES,
    })
    expect(groups.map((g) => g.stage)).toEqual(['past', 'upcoming', 'pending'])
    expect(groups[1]?.shows.map((s) => s.id)).toEqual(['upcoming-2', 'upcoming-1'])
  })

  it('收藏夹 chip 只保留已收藏演出', () => {
    const list = [
      baseShow({ id: 'a', favoritedAt: '2026-12-01T00:00:00.000Z' }),
      baseShow({ id: 'b' }),
    ]
    const groups = queryGroupedShows(list, {
      chip: { key: 'favorites', kind: 'favorites', statusEnumId: null },
      now: NOW,
    })
    expect(groups.flatMap((g) => g.shows.map((s) => s.id))).toEqual(['a'])
  })
})

describe('buildFacets', () => {
  it('由本地已有演出反推选项、按频次排序、合并嘉宾到艺人', () => {
    const shows = [
      baseShow({
        id: '1',
        startAt: '2026-01-01',
        cityId: 'city-sh',
        artistIds: ['artist-1'],
        guestIds: ['artist-2'],
        tagIds: ['tag-1'],
        memorialText: '第一次',
      }),
      baseShow({
        id: '2',
        startAt: '2025-06-01',
        cityId: 'city-sh',
        venueId: 'venue-2',
        typeId: 'type-festival',
        channelId: null,
        themeId: null,
        tagIds: ['tag-1', 'tag-2'],
        artistIds: ['artist-2'],
        statusId: 'status-cancelled',
      }),
      baseShow({
        id: '3',
        startAt: '2025-07-01',
        cityId: 'city-bj',
        guestIds: ['artist-2'],
        deletedAt: '2026-01-01T00:00:00.000Z',
      }),
    ]
    const facets = buildFacets(shows)
    expect(facets.years).toEqual([2026, 2025])
    expect(facets.cityIds[0]).toBe('city-sh')
    expect(facets.cityIds).not.toContain('city-bj')
    expect(facets.venueIds).toEqual(['venue-1', 'venue-2'])
    expect(facets.typeIds).toEqual(['type-concert', 'type-festival'])
    expect(facets.statusIds).toEqual(['status-cancelled', 'status-normal'])
    expect(facets.channelIds).toEqual(['channel-damai'])
    expect(facets.themeIds).toEqual(['theme-1'])
    expect(facets.tagIds[0]).toBe('tag-1')
    expect(facets.tagIds).toContain('tag-2')
    // artist-2：演出 1 为嘉宾 + 演出 2 为艺人 = 2 次，排第一
    expect(facets.artistIds).toEqual(['artist-2', 'artist-1'])
    expect(facets.hasMemorial).toBe(true)
  })

  it('空库返回空选项', () => {
    const facets = buildFacets([])
    expect(facets).toEqual({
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
    })
  })
})
