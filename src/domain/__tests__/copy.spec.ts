import { describe, expect, it } from 'vitest'

import { copyShow } from '../copy'
import { makeShow, seqIds } from './fixtures'

describe('copyShow', () => {
  const source = makeShow({
    id: 'show-src',
    title: '李健「万物安生时」',
    cover: { hash: 'cover-hash' },
    seatMap: { hash: 'seat-hash' },
    artistIds: ['artist-1', 'artist-2'],
    guestIds: ['guest-1'],
    themeId: 'theme-1',
    saleStartAt: '2026-11-01T10:00',
    startAt: '2026-12-20T19:30',
    endAt: '2026-12-20T22:00',
    durationMin: 150,
    cityId: 'city-sh',
    venueId: 'venue-1',
    typeId: 'type-concert',
    statusId: 'status-cancelled',
    memorialText: '第一百场',
    tagIds: ['tag-1', 'tag-2'],
    channelId: 'channel-1',
    price: { amountMinor: 68000, currency: 'CNY' },
    paid: { amountMinor: 72000, currency: 'CNY' },
    seat: '内场 1 排 8 号',
    ratingHalfStars: 9,
    weather: '小雨',
    oneLiner: '值得',
    notes: '很长的备注',
    feeling: '感动',
    cardStyle: 'emphasis',
    bg: { mode: 'gradient', start: '#111111', end: '#222222', textColor: '#ffffff' },
    favoritedAt: '2026-12-21T00:00:00.000Z',
    setlist: {
      chapters: [{ id: 'ch-1', title: '第一章', order: 0 }],
      songs: [
        { id: 'song-1', title: '贝加尔湖畔', singers: ['李健'], chapterId: null, order: 0 },
        { id: 'song-2', title: '假如爱有天意', singers: ['李健'], chapterId: 'ch-1', order: 0 },
      ],
    },
    sourceShowId: 'older-show',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    deletedAt: '2026-12-22T00:00:00.000Z',
  })

  function runCopy() {
    return copyShow(source, {
      now: '2026-12-16T10:00:00.000Z',
      normalStatusId: 'status-normal',
      newId: seqIds('new'),
    })
  }

  it('生成新 id、追踪来源并重置状态与时间戳', () => {
    const copy = runCopy()
    expect(copy.id).toBe('new-1')
    expect(copy.sourceShowId).toBe('show-src')
    expect(copy.statusId).toBe('status-normal')
    expect(copy.createdAt).toBe('2026-12-16T10:00:00.000Z')
    expect(copy.updatedAt).toBe('2026-12-16T10:00:00.000Z')
    expect(copy.deletedAt).toBeNull()
  })

  it('清空评分、感受、备注、长评短说、天气、日期类字段与收藏', () => {
    const copy = runCopy()
    expect(copy.ratingHalfStars).toBeNull()
    expect(copy.feeling).toBeNull()
    expect(copy.notes).toBeNull()
    expect(copy.oneLiner).toBeNull()
    expect(copy.weather).toBeNull()
    expect(copy.saleStartAt).toBeNull()
    expect(copy.startAt).toBeNull()
    expect(copy.endAt).toBeNull()
    expect(copy.favoritedAt).toBeNull()
  })

  it('保留其余字段、封面与座位图（并复制引用，不与源共享数组/对象）', () => {
    const copy = runCopy()
    expect(copy.title).toBe(source.title)
    expect(copy.cover).toEqual({ hash: 'cover-hash' })
    expect(copy.seatMap).toEqual({ hash: 'seat-hash' })
    expect(copy.cover).not.toBe(source.cover)
    expect(copy.artistIds).toEqual(['artist-1', 'artist-2'])
    expect(copy.artistIds).not.toBe(source.artistIds)
    expect(copy.guestIds).toEqual(['guest-1'])
    expect(copy.themeId).toBe('theme-1')
    expect(copy.durationMin).toBe(150)
    expect(copy.cityId).toBe('city-sh')
    expect(copy.venueId).toBe('venue-1')
    expect(copy.typeId).toBe('type-concert')
    expect(copy.memorialText).toBe('第一百场')
    expect(copy.tagIds).toEqual(['tag-1', 'tag-2'])
    expect(copy.channelId).toBe('channel-1')
    expect(copy.price).toEqual({ amountMinor: 68000, currency: 'CNY' })
    expect(copy.paid).toEqual({ amountMinor: 72000, currency: 'CNY' })
    expect(copy.seat).toBe('内场 1 排 8 号')
    expect(copy.cardStyle).toBe('emphasis')
    expect(copy.bg).toEqual(source.bg)
    expect(copy.bg).not.toBe(source.bg)
  })

  it('歌单与章节完整复制且全部生成新 id、章节归属保持', () => {
    const copy = runCopy()
    expect(copy.setlist.chapters).toHaveLength(1)
    expect(copy.setlist.chapters[0]?.id).not.toBe('ch-1')
    expect(copy.setlist.chapters[0]?.title).toBe('第一章')
    expect(copy.setlist.songs).toHaveLength(2)
    const newChapters = new Set(copy.setlist.chapters.map((c) => c.id))
    expect(newChapters.size).toBe(1)
    const songA = copy.setlist.songs.find((s) => s.title === '贝加尔湖畔')
    const songB = copy.setlist.songs.find((s) => s.title === '假如爱有天意')
    expect(songA?.chapterId).toBeNull()
    expect(songB?.chapterId).toBe(copy.setlist.chapters[0]?.id)
    expect(songB?.singers).toEqual(['李健'])
    expect(songB?.singers).not.toBe(source.setlist.songs.find((s) => s.id === 'song-2')?.singers)
    expect(copy.setlist.songs.some((s) => s.id === 'song-1' || s.id === 'song-2')).toBe(false)
    // 源歌单不受影响
    expect(source.setlist.chapters[0]?.id).toBe('ch-1')
  })
})
