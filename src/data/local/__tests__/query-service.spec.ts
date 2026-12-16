import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { cleanupLayers, createShow, createTestLayer, must, resolveRefs } from './helpers'
import type { LocalDataLayer } from '@/data/local'
import type { Show } from '@/domain/types'

const NOW = new Date(2026, 11, 16, 12, 0)

interface Fixture {
  refs: Awaited<ReturnType<typeof resolveRefs>>
  ids: {
    cityBj: string
    venue2: string
    typeFestival: string
    channel: string
    theme: string
    tag1: string
    tag2: string
    tagDeleted: string
    lijian: string
    band: string
  }
  past: Show
  upcomingLate: Show
  upcomingSoon: Show
  pending: Show
  deleted: Show
}

async function buildFixture(layer: LocalDataLayer): Promise<Fixture> {
  const refs = await resolveRefs(layer, {
    city: '上海',
    venue: '梅赛德斯-奔驰文化中心',
    type: '演唱会',
  })
  const ensureId = async (name: Parameters<LocalDataLayer['dict']['ensure']>[0], label: string) => {
    const [item] = await layer.dict.ensure(name, [label])
    return must(item).id
  }
  const ids = {
    cityBj: await ensureId('city', '北京'),
    venue2: await ensureId('venue', '国家大剧院'),
    typeFestival: await ensureId('showType', '音乐节'),
    channel: await ensureId('channel', '大麦'),
    theme: await ensureId('theme', '万物安生时'),
    tag1: await ensureId('tag', '巡演'),
    tag2: await ensureId('tag', '安可'),
    tagDeleted: await ensureId('tag', '仅回收站使用'),
    lijian: await ensureId('artist', '李健'),
    band: await ensureId('artist', '乐队X'),
  }
  await layer.dict.update('artist', ids.lijian, { profile: { note: '健哥' } })

  const past = await createShow(
    layer,
    {
      title: '过去的演出',
      cover: { hash: 'cover-1' },
      seatMap: { hash: 'seat-1' },
      artistIds: [ids.lijian],
      guestIds: [ids.band],
      themeId: ids.theme,
      startAt: '2026-12-01T19:30',
      durationMin: 120,
      channelId: ids.channel,
      tagIds: [ids.tag1, ids.tag2],
      price: { amountMinor: 68000, currency: 'CNY' },
      paid: { amountMinor: 72000, currency: 'CNY' },
      seat: '内场 1 排 8 号',
      ratingHalfStars: 9,
      memorialText: '第 100 场',
      favoritedAt: '2026-12-02T00:00:00.000Z',
      cardStyle: 'emphasis',
      bg: { mode: 'gradient', start: '#111111', end: '#222222', textColor: '#ffffff' },
      setlist: {
        chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
        songs: [{ id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 }],
      },
    },
    refs,
  )

  const upcomingLate = await createShow(
    layer,
    {
      title: '北京音乐节',
      startAt: '2026-12-25T20:00',
      endAt: '2026-12-25T22:30',
      durationMin: 120,
      cityId: ids.cityBj,
      venueId: ids.venue2,
      typeId: ids.typeFestival,
      artistIds: [ids.band],
    },
    refs,
  )

  const upcomingSoon = await createShow(
    layer,
    { title: '下周演出', startAt: '2026-12-20T19:30' },
    refs,
  )

  const pending = await createShow(
    layer,
    {
      title: '未开售演出',
      startAt: '2027-01-10T19:30',
      saleStartAt: '2026-12-30T10:00',
    },
    refs,
  )

  const deleted = await createShow(
    layer,
    { title: '回收站演出', startAt: '2026-12-10T19:30', tagIds: [ids.tagDeleted] },
    refs,
  )
  await layer.shows.softDelete(deleted.id)
  const deletedAfter = must(await layer.shows.get(deleted.id))

  return { refs, ids, past, upcomingLate, upcomingSoon, pending, deleted: deletedAfter }
}

describe('ShowQueryService', () => {
  let layer: LocalDataLayer
  let fixture: Fixture

  beforeEach(async () => {
    layer = await createTestLayer({ now: () => NOW })
    fixture = await buildFixture(layer)
  })

  afterEach(async () => {
    await cleanupLayers()
  })

  it('listCards 解析全部 label、计算阶段 / 天数，按阶段分组顺序排序并排除已删除', async () => {
    const cards = await layer.queries.listCards()
    expect(cards.map((card) => card.title)).toEqual([
      '过去的演出',
      '下周演出',
      '北京音乐节',
      '未开售演出',
    ])

    const past = must(cards.find((card) => card.id === fixture.past.id))
    expect(past).toMatchObject({
      title: '过去的演出',
      coverHash: 'cover-1',
      artistLabels: ['李健'],
      startAt: '2026-12-01T19:30',
      cityLabel: '上海',
      venueLabel: '梅赛德斯-奔驰文化中心',
      typeLabel: '演唱会',
      statusLabel: '正常',
      statusBuiltinCode: 'status.normal',
      channelLabel: '大麦',
      price: { amountMinor: 68000, currency: 'CNY' },
      paid: { amountMinor: 72000, currency: 'CNY' },
      seat: '内场 1 排 8 号',
      stage: 'past',
      daysSinceStart: 15,
      memorialText: '第 100 场',
      isMemorial: true,
      favorited: true,
      favoriteAt: '2026-12-02T00:00:00.000Z',
      cardStyle: 'emphasis',
      deletedAt: null,
    })
    expect(past.bg).toEqual({
      mode: 'gradient',
      start: '#111111',
      end: '#222222',
      textColor: '#ffffff',
    })

    const late = must(cards.find((card) => card.id === fixture.upcomingLate.id))
    expect(late.artistLabels).toEqual(['乐队X'])
    expect(late.cityLabel).toBe('北京')
    expect(late.venueLabel).toBe('国家大剧院')
    expect(late.typeLabel).toBe('音乐节')
    expect(late.channelLabel).toBeNull()
    expect(late.stage).toBe('upcoming')

    const soon = must(cards.find((card) => card.id === fixture.upcomingSoon.id))
    expect(soon.stage).toBe('upcoming')
    expect(soon.favorited).toBe(false)
    expect(soon.isMemorial).toBe(false)

    const pendingCard = must(cards.find((card) => card.id === fixture.pending.id))
    expect(pendingCard.stage).toBe('pending')

    expect(cards.some((card) => card.id === fixture.deleted.id)).toBe(false)
  })

  it('chip 快捷状态条与筛选条件叠加生效', async () => {
    const favorites = await layer.queries.listCards({
      chip: { key: 'favorites', kind: 'favorites', statusEnumId: null },
    })
    expect(favorites.map((card) => card.id)).toEqual([fixture.past.id])

    const past = await layer.queries.listCards({
      chip: { key: 'past', kind: 'stage', statusEnumId: null },
    })
    expect(past.map((card) => card.id)).toEqual([fixture.past.id])

    const pending = await layer.queries.listCards({
      chip: { key: 'pending', kind: 'stage', statusEnumId: null },
    })
    expect(pending.map((card) => card.id)).toEqual([fixture.pending.id])

    const byCity = await layer.queries.listCards({
      criteria: {
        memorial: 'all',
        year: 'all',
        stage: 'all',
        statusId: 'all',
        typeId: 'all',
        channelId: 'all',
        cityId: fixture.ids.cityBj,
        venueId: 'all',
        tagId: 'all',
        themeId: 'all',
        artistId: 'all',
      },
    })
    expect(byCity.map((card) => card.id)).toEqual([fixture.upcomingLate.id])

    const memorial = await layer.queries.listCards({
      criteria: {
        memorial: 'only',
        year: 'all',
        stage: 'all',
        statusId: 'all',
        typeId: 'all',
        channelId: 'all',
        cityId: 'all',
        venueId: 'all',
        tagId: 'all',
        themeId: 'all',
        artistId: 'all',
      },
    })
    expect(memorial.map((card) => card.id)).toEqual([fixture.past.id])

    const byArtistGuest = await layer.queries.listCards({
      criteria: {
        memorial: 'all',
        year: 'all',
        stage: 'all',
        statusId: 'all',
        typeId: 'all',
        channelId: 'all',
        cityId: 'all',
        venueId: 'all',
        tagId: 'all',
        themeId: 'all',
        artistId: fixture.ids.lijian,
      },
    })
    expect(byArtistGuest.map((card) => card.id)).toEqual([fixture.past.id])
  })

  it('listTrashCards 仅返回回收站条目并按删除时间倒序', async () => {
    let tick = Date.parse('2026-12-16T10:00:00.000Z')
    const timed = await createTestLayer({
      now: () => NOW,
      nowIso: () => new Date((tick += 1000)).toISOString(),
    })
    const refs = await resolveRefs(timed)
    const first = await createShow(timed, { title: '先删' }, refs)
    const second = await createShow(timed, { title: '后删' }, refs)
    await timed.shows.softDelete(first.id)
    await timed.shows.softDelete(second.id)
    const trash = await timed.queries.listTrashCards()
    expect(trash.map((card) => card.title)).toEqual(['后删', '先删'])
    expect(trash.every((card) => card.deletedAt !== null && card.stage === 'none')).toBe(true)

    const fixtureTrash = await layer.queries.listTrashCards()
    expect(fixtureTrash.map((card) => card.id)).toEqual([fixture.deleted.id])
    expect(fixtureTrash[0]?.statusLabel).toBe('正常')
    expect(fixtureTrash[0]?.cityLabel).toBe('上海')
  })

  it('getDetail 解析所有引用、备注、结束时间派生与歌单副本', async () => {
    const detail = must(await layer.queries.getDetail(fixture.past.id))
    expect(detail.coverHash).toBe('cover-1')
    expect(detail.seatMapHash).toBe('seat-1')
    expect(detail.artists).toEqual([
      {
        id: fixture.ids.lijian,
        label: '李健',
        missing: false,
        builtinCode: null,
        hidden: false,
        note: '健哥',
      },
    ])
    expect(detail.guests).toEqual([
      expect.objectContaining({ id: fixture.ids.band, label: '乐队X', missing: false }),
    ])
    expect(detail.theme).toEqual(expect.objectContaining({ label: '万物安生时', missing: false }))
    expect(detail.tags.map((tag) => tag.label)).toEqual(['巡演', '安可'])
    expect(detail.channel).toEqual(expect.objectContaining({ label: '大麦', missing: false }))
    expect(detail.city).toEqual(expect.objectContaining({ label: '上海', missing: false }))
    expect(detail.venue).toEqual(expect.objectContaining({ label: '梅赛德斯-奔驰文化中心' }))
    expect(detail.type).toEqual(expect.objectContaining({ label: '演唱会' }))
    expect(detail.status).toEqual(
      expect.objectContaining({ label: '正常', missing: false, builtinCode: 'status.normal' }),
    )
    expect(detail.endAtResolution).toEqual({ at: '2026-12-01T21:30', derived: true })
    expect(detail.stage).toBe('past')
    expect(detail.daysSinceStart).toBe(15)
    expect(detail.price).toEqual({ amountMinor: 68000, currency: 'CNY' })
    expect(detail.ratingHalfStars).toBe(9)
    expect(detail.cardStyle).toBe('emphasis')
    expect(detail.setlist.chapters).toHaveLength(1)

    // 手填结束时间优先
    const manual = must(await layer.queries.getDetail(fixture.upcomingLate.id))
    expect(manual.endAtResolution).toEqual({ at: '2026-12-25T22:30', derived: false })
    expect(manual.seatMapHash).toBeNull()
    expect(manual.theme).toBeNull()
    expect(manual.channel).toBeNull()

    // 歌单为副本：外部修改不影响存储
    const chapter = must(detail.setlist.chapters[0])
    chapter.title = '被改了'
    const again = must(await layer.queries.getDetail(fixture.past.id))
    expect(again.setlist.chapters[0]?.title).toBe('第一章')

    expect(await layer.queries.getDetail('missing')).toBeUndefined()
  })

  it('悬空引用显示“已删除项”且不崩溃；必填字段为空显示“未选择”', async () => {
    const ghost: Show = {
      ...fixture.upcomingSoon,
      id: 'ghost-show',
      title: '悬空引用演出',
      cityId: 'ghost-city',
      statusId: 'ghost-status',
      artistIds: ['ghost-artist'],
      channelId: 'ghost-channel',
      startAt: '2026-12-22T19:30',
    }
    await layer.db.shows.put(ghost)
    const cards = await layer.queries.listCards()
    const ghostCard = must(cards.find((card) => card.id === 'ghost-show'))
    expect(ghostCard.cityLabel).toBe('已删除项')
    expect(ghostCard.statusLabel).toBe('已删除项')
    expect(ghostCard.statusBuiltinCode).toBeNull()
    expect(ghostCard.artistLabels).toEqual(['已删除项'])
    expect(ghostCard.channelLabel).toBe('已删除项')
    expect(ghostCard.stage).toBe('upcoming')

    const ghostDetail = must(await layer.queries.getDetail('ghost-show'))
    expect(ghostDetail.city).toEqual({
      id: 'ghost-city',
      label: '已删除项',
      missing: true,
      builtinCode: null,
    })
    expect(ghostDetail.status).toEqual(
      expect.objectContaining({ id: 'ghost-status', label: '已删除项', missing: true }),
    )
    expect(ghostDetail.artists[0]).toEqual(
      expect.objectContaining({ id: 'ghost-artist', label: '已删除项', missing: true }),
    )
    expect(ghostDetail.channel).toEqual(
      expect.objectContaining({ id: 'ghost-channel', label: '已删除项', missing: true }),
    )

    const blank = await createShow(
      layer,
      {
        title: '空字段演出',
        cityId: '',
        venueId: '',
        typeId: '',
        statusId: '',
        startAt: '2026-12-23T19:30',
      },
      fixture.refs,
    )
    const blankCard = must((await layer.queries.listCards()).find((card) => card.id === blank.id))
    expect(blankCard.cityLabel).toBe('')
    expect(blankCard.statusLabel).toBe('')
    const blankDetail = must(await layer.queries.getDetail(blank.id))
    expect(blankDetail.city.label).toBe('未选择')
    expect(blankDetail.venue.label).toBe('未选择')
    expect(blankDetail.type.label).toBe('未选择')
    expect(blankDetail.status.label).toBe('未选择')
  })

  it('facets 由本地已有演出反推筛选选项（排除回收站）', async () => {
    const facets = await layer.queries.facets()
    expect(facets.years).toEqual([2027, 2026])
    expect(facets.cityIds).toHaveLength(2)
    expect(facets.cityIds).toContain(fixture.refs.cityId)
    expect(facets.cityIds).toContain(fixture.ids.cityBj)
    expect(facets.typeIds).toContain(fixture.refs.typeId)
    expect(facets.typeIds).toContain(fixture.ids.typeFestival)
    expect(facets.channelIds).toEqual([fixture.ids.channel])
    expect(facets.statusIds).toEqual([fixture.refs.statusId])
    expect(facets.themeIds).toEqual([fixture.ids.theme])
    expect(facets.tagIds).toContain(fixture.ids.tag1)
    expect(facets.tagIds).toContain(fixture.ids.tag2)
    expect(facets.tagIds).not.toContain(fixture.ids.tagDeleted)
    expect(facets.artistIds).toContain(fixture.ids.lijian)
    expect(facets.artistIds).toContain(fixture.ids.band)
    expect(facets.hasMemorial).toBe(true)
  })
})
