import type { IdFactory } from '../ids'
import type { StatusCodeResolver } from '../stage'
import type { Show } from '../types'

export function makeShow(overrides: Partial<Show> = {}): Show {
  return {
    id: 'show-1',
    title: '测试演出',
    cover: null,
    seatMap: null,
    artistIds: [],
    guestIds: [],
    themeId: null,
    saleStartAt: null,
    startAt: '2026-12-20T19:30',
    endAt: null,
    durationMin: null,
    cityId: 'city-sh',
    venueId: 'venue-1',
    typeId: 'type-concert',
    statusId: 'status-normal',
    memorialText: null,
    tagIds: [],
    channelId: null,
    price: null,
    paid: null,
    seat: null,
    ratingHalfStars: null,
    weather: null,
    oneLiner: null,
    notes: null,
    feeling: null,
    cardStyle: 'standard',
    bg: { mode: 'solid', start: '#1a1714', end: null, textColor: '#f5f3f0' },
    favoritedAt: null,
    setlist: { chapters: [], songs: [] },
    sourceShowId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

export function seqIds(prefix = 'id'): IdFactory {
  let n = 0
  return () => `${prefix}-${++n}`
}

/** 测试用状态码映射 */
export function statusCodes(map: Record<string, string>): StatusCodeResolver {
  return (statusId) => map[statusId] ?? null
}

export const STATUS_ID_BY_CODE: Record<string, string> = {
  'status.normal': 'status-normal',
  'status.notOnSale': 'status-not-on-sale',
  'status.notIssued': 'status-not-issued',
  'status.cancelled': 'status-cancelled',
  'status.missed': 'status-missed',
}
