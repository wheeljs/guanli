import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getTombstones } from '@/data/local/sync-state'
import {
  cleanupLayers,
  createShow,
  createTestLayer,
  expectAppError,
  must,
  resolveRefs,
} from './helpers'
import type { LocalDataLayer } from '@/data/local'
import type { ShowPatch } from '@/data/ports/show'
import type { Show } from '@/domain/types'

let layer: LocalDataLayer

beforeEach(async () => {
  layer = await createTestLayer()
})

afterEach(async () => {
  await cleanupLayers()
})

async function putMedia(hash: string): Promise<void> {
  await layer.db.media.put({
    hash,
    mime: 'image/webp',
    bytes: 3,
    width: 10,
    height: 10,
    createdAt: '2026-12-16T00:00:00.000Z',
  })
  await layer.db.blobs.put({ hash, data: new TextEncoder().encode('abc').buffer })
}

describe('create / update', () => {
  it('create 填充默认值、裁剪标题与纪念文本，并维护枚举使用次数', async () => {
    const refs = await resolveRefs(layer)
    const [tag] = await layer.dict.ensure('tag', ['巡演'])
    const tagItem = must(tag)
    const show = await layer.shows.create({
      title: '  李健演唱会  ',
      cityId: refs.cityId,
      venueId: refs.venueId,
      typeId: refs.typeId,
      statusId: refs.statusId,
      tagIds: [tagItem.id],
      memorialText: '  第 100 场  ',
    })

    expect(show.id.length).toBeGreaterThan(0)
    expect(show.title).toBe('李健演唱会')
    expect(show.memorialText).toBe('第 100 场')
    expect(show.cover).toBeNull()
    expect(show.seatMap).toBeNull()
    expect(show.artistIds).toEqual([])
    expect(show.guestIds).toEqual([])
    expect(show.themeId).toBeNull()
    expect(show.channelId).toBeNull()
    expect(show.ratingHalfStars).toBeNull()
    expect(show.cardStyle).toBe('standard')
    expect(show.bg).toEqual({
      mode: 'gradient',
      start: '#1a1714',
      end: '#2e2620',
      textColor: '#f5f3f0',
    })
    expect(show.setlist).toEqual({ chapters: [], songs: [] })
    expect(show.favoritedAt).toBeNull()
    expect(show.sourceShowId).toBeNull()
    expect(show.deletedAt).toBeNull()
    expect(show.createdAt).toBe(show.updatedAt)

    const cityRow = must(await layer.db.enums.get(refs.cityId))
    expect(cityRow.usageCount).toBe(1)
    expect(cityRow.lastUsedAt).toBe(show.createdAt)
    expect(must(await layer.db.enums.get(tagItem.id)).usageCount).toBe(1)
    expect(must(await layer.db.enums.get(refs.typeId)).usageCount).toBe(1)
    expect(must(await layer.db.enums.get(refs.statusId)).usageCount).toBe(1)
    expect(must(await layer.db.enums.get(refs.venueId)).usageCount).toBe(1)

    const blank = await createShow(layer, { memorialText: '   ' })
    expect(blank.memorialText).toBeNull()
  })

  it('update 修改字段、刷新 updatedAt、同步枚举使用次数差值并规范化歌单', async () => {
    let tick = Date.parse('2026-12-16T10:00:00.000Z')
    const timed = await createTestLayer({ nowIso: () => new Date((tick += 1000)).toISOString() })
    const refs = await resolveRefs(timed)
    const [oldCity] = await timed.dict.ensure('city', ['旧城'])
    const [newCity] = await timed.dict.ensure('city', ['新城'])
    const oldItem = must(oldCity)
    const newItem = must(newCity)

    const created = await createShow(
      timed,
      { title: '原标题', cityId: oldItem.id, ratingHalfStars: 2 },
      { ...refs, cityId: oldItem.id },
    )
    expect(must(await timed.db.enums.get(oldItem.id)).usageCount).toBe(1)
    expect(must(await timed.db.enums.get(newItem.id)).usageCount).toBe(0)

    const patch: ShowPatch = {
      title: '新标题',
      cityId: newItem.id,
      ratingHalfStars: 9,
      price: { amountMinor: 68000, currency: 'CNY' },
      bg: { mode: 'solid', start: '#112233', end: null, textColor: '#ffffff' },
      setlist: {
        chapters: [{ id: 'ch1', title: '第一章', order: 3 }],
        songs: [
          { id: 's2', title: '歌二', singers: ['甲'], chapterId: 'ch1', order: 5 },
          { id: 's1', title: '歌一', singers: [], chapterId: null, order: 2 },
        ],
      },
    }
    const updated = await timed.shows.update(created.id, patch)
    expect(updated.id).toBe(created.id)
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt > created.updatedAt).toBe(true)
    expect(updated.title).toBe('新标题')
    expect(updated.cityId).toBe(newItem.id)
    expect(updated.ratingHalfStars).toBe(9)
    expect(updated.price).toEqual({ amountMinor: 68000, currency: 'CNY' })
    expect(updated.bg).not.toBe(patch.bg)
    expect(updated.setlist.chapters.map((c) => c.order)).toEqual([0])
    expect(updated.setlist.songs.map((s) => [s.id, s.order])).toEqual([
      ['s1', 0],
      ['s2', 0],
    ])

    expect(must(await timed.db.enums.get(oldItem.id)).usageCount).toBe(0)
    expect(must(await timed.db.enums.get(newItem.id)).usageCount).toBe(1)
    expect(must(await timed.db.enums.get(newItem.id)).lastUsedAt).toBe(updated.updatedAt)
  })

  it('update 不存在的演出抛 notFound；id / createdAt / deletedAt 不可被 patch 覆盖', async () => {
    await expectAppError(layer.shows.update('missing', { title: 'x' }), 'notFound')
    const refs = await resolveRefs(layer)
    const show = await createShow(layer, {}, refs)
    const hacked = {
      id: 'hacked',
      createdAt: '2000-01-01T00:00:00.000Z',
      deletedAt: '2026-01-01T00:00:00.000Z',
      title: '正常修改',
    } as unknown as ShowPatch
    const updated = await layer.shows.update(show.id, hacked)
    expect(updated.id).toBe(show.id)
    expect(updated.createdAt).toBe(show.createdAt)
    expect(updated.deletedAt).toBeNull()
    expect(updated.title).toBe('正常修改')
  })
})

describe('软删除、恢复、彻底删除', () => {
  it('软删除进入回收站；恢复清空 deletedAt；重复操作幂等；不存在抛 notFound', async () => {
    let tick = Date.parse('2026-12-16T10:00:00.000Z')
    const timed = await createTestLayer({ nowIso: () => new Date((tick += 1000)).toISOString() })
    const refs = await resolveRefs(timed)
    const show = await createShow(timed, {}, refs)

    await timed.shows.softDelete(show.id)
    const deleted = must(await timed.shows.get(show.id))
    expect(deleted.deletedAt).toBeTruthy()
    expect(deleted.updatedAt > show.updatedAt).toBe(true)
    expect((await timed.shows.listAll()).filter((s) => s.deletedAt !== null)).toHaveLength(1)

    await timed.shows.softDelete(show.id)
    expect(must(await timed.shows.get(show.id)).deletedAt).toBe(deleted.deletedAt)

    await timed.shows.restore(show.id)
    const restored = must(await timed.shows.get(show.id))
    expect(restored.deletedAt).toBeNull()
    expect(restored.updatedAt > deleted.updatedAt).toBe(true)

    await timed.shows.restore(show.id)
    expect(must(await timed.shows.get(show.id)).updatedAt).toBe(restored.updatedAt)

    await expectAppError(timed.shows.softDelete('missing'), 'notFound')
    await expectAppError(timed.shows.restore('missing'), 'notFound')
  })

  it('purge 移除记录、写墓碑、递减枚举使用次数，并只清理无引用的媒体', async () => {
    const refs = await resolveRefs(layer)
    await putMedia('h-cover')
    await putMedia('h-seat')
    const show1 = await createShow(
      layer,
      { cover: { hash: 'h-cover' }, seatMap: { hash: 'h-seat' } },
      refs,
    )
    const show2 = await createShow(layer, { cover: { hash: 'h-cover' } }, refs)

    await layer.shows.purge(show1.id)
    expect(await layer.shows.get(show1.id)).toBeUndefined()
    const tombstones = await getTombstones(layer.db)
    expect(tombstones[show1.id]).toBeTruthy()
    // 封面仍被 show2 引用，座位图无引用被清理
    expect(await layer.db.media.get('h-cover')).toBeDefined()
    expect(await layer.db.blobs.get('h-cover')).toBeDefined()
    expect(await layer.db.media.get('h-seat')).toBeUndefined()
    expect(await layer.db.blobs.get('h-seat')).toBeUndefined()
    // 枚举使用次数：创建 2 场 → 1 场
    expect(must(await layer.db.enums.get(refs.cityId)).usageCount).toBe(1)

    await layer.shows.purge(show2.id)
    expect(await layer.db.media.get('h-cover')).toBeUndefined()
    expect(await layer.db.blobs.get('h-cover')).toBeUndefined()
    expect(must(await layer.db.enums.get(refs.cityId)).usageCount).toBe(0)
    await expectAppError(layer.shows.purge(show2.id), 'notFound')
  })

  it('purgeTrashed 只彻底删除回收站中的记录，并写墓碑', async () => {
    const refs = await resolveRefs(layer)
    await putMedia('h1')
    await putMedia('h2')
    await putMedia('h3')
    const s1 = await createShow(layer, { cover: { hash: 'h1' } }, refs)
    const s2 = await createShow(layer, { cover: { hash: 'h2' } }, refs)
    const s3 = await createShow(layer, { cover: { hash: 'h3' } }, refs)
    await layer.shows.softDelete(s1.id)
    await layer.shows.softDelete(s2.id)

    await layer.shows.purgeTrashed()
    const remaining = await layer.shows.listAll()
    expect(remaining.map((s) => s.id)).toEqual([s3.id])
    const tombstones = await getTombstones(layer.db)
    expect(Object.keys(tombstones).sort()).toEqual([s1.id, s2.id].sort())
    expect(await layer.db.media.get('h1')).toBeUndefined()
    expect(await layer.db.media.get('h2')).toBeUndefined()
    expect(await layer.db.media.get('h3')).toBeDefined()
    expect(must(await layer.db.enums.get(refs.cityId)).usageCount).toBe(1)
  })
})

describe('copy', () => {
  it('复制全部字段与歌单，状态重置为正常，清空体验与日期字段，追踪来源', async () => {
    const refs = await resolveRefs(layer)
    const cancelled = await resolveRefs(layer, { statusCode: 'status.cancelled', city: '北京' })
    const source = await createShow(
      layer,
      {
        title: '李健「万物安生时」',
        cover: { hash: 'h-cover' },
        seatMap: { hash: 'h-seat' },
        statusId: cancelled.statusId,
        saleStartAt: '2026-11-01T10:00',
        startAt: '2026-12-20T19:30',
        endAt: '2026-12-20T22:00',
        durationMin: 150,
        ratingHalfStars: 9,
        notes: '备注',
        feeling: '感动',
        oneLiner: '值得',
        weather: '小雨',
        favoritedAt: '2026-12-21T00:00:00.000Z',
        memorialText: '第 100 场',
        seat: '内场 1 排',
        setlist: {
          chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
          songs: [
            { id: 'song1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 },
            { id: 'song2', title: '假如爱有天意', singers: ['李健'], chapterId: null, order: 0 },
          ],
        },
      },
      refs,
    )
    const copied = await layer.shows.copy(source.id)

    expect(copied.id).not.toBe(source.id)
    expect(copied.sourceShowId).toBe(source.id)
    expect(copied.title).toBe(source.title)
    expect(copied.statusId).toBe(refs.statusId)
    expect(must(await layer.dict.resolve('showStatus', copied.statusId)).builtinCode).toBe(
      'status.normal',
    )
    expect(copied.ratingHalfStars).toBeNull()
    expect(copied.notes).toBeNull()
    expect(copied.feeling).toBeNull()
    expect(copied.oneLiner).toBeNull()
    expect(copied.weather).toBeNull()
    expect(copied.saleStartAt).toBeNull()
    expect(copied.startAt).toBeNull()
    expect(copied.endAt).toBeNull()
    expect(copied.favoritedAt).toBeNull()
    expect(copied.cover).toEqual({ hash: 'h-cover' })
    expect(copied.seatMap).toEqual({ hash: 'h-seat' })
    expect(copied.durationMin).toBe(150)
    expect(copied.memorialText).toBe('第 100 场')
    expect(copied.seat).toBe('内场 1 排')
    expect(copied.setlist.chapters).toHaveLength(1)
    expect(copied.setlist.chapters[0]?.id).not.toBe('ch1')
    expect(copied.setlist.songs).toHaveLength(2)
    expect(copied.setlist.songs.some((s) => s.id === 'song1' || s.id === 'song2')).toBe(false)
    expect(copied.setlist.songs.find((s) => s.title === '贝加尔湖畔')?.chapterId).toBe(
      copied.setlist.chapters[0]?.id,
    )

    const sourceAfter = must(await layer.shows.get(source.id))
    expect(sourceAfter.setlist.chapters[0]?.id).toBe('ch1')
    // 城市/场馆复用同一枚举，使用次数增加
    expect(must(await layer.db.enums.get(refs.cityId)).usageCount).toBe(2)

    await expectAppError(layer.shows.copy('missing'), 'notFound')
  })
})

describe('持久化', () => {
  it('同库名重新打开仍能读到数据', async () => {
    const refs = await resolveRefs(layer)
    const created = await createShow(layer, { title: '持久化演出' }, refs)
    const dbName = layer.db.name
    const reopened = await createTestLayer({ dbName })
    const loaded = await reopened.shows.get(created.id)
    expect(loaded?.title).toBe('持久化演出')
    const sameShow = loaded as Show
    expect(sameShow.cityId).toBe(refs.cityId)
  })
})
