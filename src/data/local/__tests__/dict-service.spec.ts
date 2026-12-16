import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ENUM_LABEL_MAX_LENGTH } from '@/domain/constants'
import {
  cleanupLayers,
  createShow,
  createTestLayer,
  expectAppError,
  must,
  resolveRefs,
} from './helpers'
import type { LocalDataLayer } from '@/data/local'
import type { DictName } from '@/domain/types'

let layer: LocalDataLayer

beforeEach(async () => {
  layer = await createTestLayer()
})

afterEach(async () => {
  await cleanupLayers()
})

describe('种子数据与基础读取', () => {
  it('首次启动种入内置状态 5、类型 11、渠道 10，城市等为空', async () => {
    const statuses = await layer.dict.list('showStatus', { includeHidden: true })
    expect(statuses).toHaveLength(5)
    expect(statuses.every((item) => item.builtin && !item.hidden)).toBe(true)
    expect(new Set(statuses.map((item) => item.builtinCode))).toEqual(
      new Set([
        'status.normal',
        'status.notOnSale',
        'status.notIssued',
        'status.cancelled',
        'status.missed',
      ]),
    )
    expect(await layer.dict.list('showType')).toHaveLength(11)
    expect(await layer.dict.list('channel')).toHaveLength(10)
    expect(await layer.dict.list('city')).toEqual([])
    expect(await layer.dict.list('artist')).toEqual([])
  })

  it('preload 预热递增版本并通知订阅者，退订后不再通知', async () => {
    const calls: DictName[][] = []
    const off = layer.dict.onChange((names) => calls.push(names))
    const before = layer.dict.version('city')
    await layer.dict.preload(['city'])
    expect(layer.dict.version('city')).toBeGreaterThan(before)
    expect(calls).toEqual([['city']])
    off()
    await layer.dict.preload(['city'])
    expect(calls).toHaveLength(1)
  })

  it('resolve / resolveMany：未知 id 返回 undefined / 不包含', async () => {
    const [shanghai] = await layer.dict.ensure('city', ['上海', '北京'])
    const item = must(shanghai)
    expect((await layer.dict.resolve('city', item.id))?.label).toBe('上海')
    expect(await layer.dict.resolve('city', 'missing')).toBeUndefined()

    const many = await layer.dict.resolveMany('city', [item.id, 'missing', item.id])
    expect(Object.keys(many)).toEqual([item.id])
    expect(many[item.id]?.label).toBe('上海')
  })
})

describe('ensure 自动注册', () => {
  it('归一化后命中已有项返回同一 id，空值跳过，重复输入返回同一项', async () => {
    const first = await layer.dict.ensure('city', [' 上海 ', '上海', '北京', '   '])
    expect(first.map((item) => item.label)).toEqual(['上海', '上海', '北京'])
    expect(first).toHaveLength(3)
    const a = must(first[0])
    const b = must(first[1])
    const c = must(first[2])
    expect(a.id).toBe(b.id)
    expect(a.id).not.toBe(c.id)
    expect(a.builtin).toBe(false)
    expect(a.usageCount).toBe(0)

    const again = await layer.dict.ensure('city', ['上海'])
    expect(must(again[0]).id).toBe(a.id)
    expect(await layer.dict.list('city')).toHaveLength(2)
  })

  it('全半角统一：全角输入与半角输入视为同一项', async () => {
    const [wide] = await layer.dict.ensure('city', ['Ｓｈａｎｇｈａｉ'])
    const [half] = await layer.dict.ensure('city', ['Shanghai'])
    expect(must(wide).id).toBe(must(half).id)
    expect(must(wide).label).toBe('Shanghai')
    expect(await layer.dict.list('city')).toHaveLength(1)
  })

  it('命中内置项时不新建（按 label 匹配）', async () => {
    const types = await layer.dict.list('showType')
    const concert = must(types.find((item) => item.label === '演唱会'))
    const [ensured] = await layer.dict.ensure('showType', [' 演唱会 '])
    expect(must(ensured).id).toBe(concert.id)
    expect(await layer.dict.list('showType')).toHaveLength(11)
  })

  it('名称超过上限抛 validation', async () => {
    await expectAppError(
      layer.dict.ensure('city', ['a'.repeat(ENUM_LABEL_MAX_LENGTH + 1)]),
      'validation',
    )
  })

  it('新建会递增版本号并触发 onChange', async () => {
    const names: DictName[] = []
    layer.dict.onChange((changed) => names.push(...changed))
    await layer.dict.ensure('city', ['上海'])
    expect(names).toContain('city')
    const v = layer.dict.version('city')
    await layer.dict.ensure('city', ['上海'])
    expect(layer.dict.version('city')).toBe(v)
    await layer.dict.ensure('city', ['北京'])
    expect(layer.dict.version('city')).toBeGreaterThan(v)
  })
})

describe('list 候选排序、搜索与隐藏', () => {
  it('builtin 优先，其次 usageCount 降序，再按最近使用与 label 升序', async () => {
    const refs = await resolveRefs(layer)
    const [shanghai] = await layer.dict.ensure('city', ['上海'])
    const [beijing] = await layer.dict.ensure('city', ['北京'])
    await layer.dict.ensure('city', ['广州'])
    const sh = must(shanghai)
    const bj = must(beijing)

    await createShow(layer, { title: 'A', cityId: bj.id }, { ...refs, cityId: bj.id })
    await createShow(layer, { title: 'B', cityId: bj.id }, { ...refs, cityId: bj.id })
    await createShow(layer, { title: 'C', cityId: sh.id }, { ...refs, cityId: sh.id })
    await layer.dict.preload(['city'])

    const cities = await layer.dict.list('city')
    expect(cities.map((item) => item.label)).toEqual(['北京', '上海', '广州'])
    expect(cities.map((item) => item.usageCount)).toEqual([2, 1, 0])

    const types = await layer.dict.list('showType')
    expect(types[0]?.builtin).toBe(true)
    expect(types.every((item) => item.builtin)).toBe(true)
  })

  it('同使用次数按 lastUsedAt 降序：后使用的排前面', async () => {
    let tick = Date.parse('2026-12-16T10:00:00.000Z')
    const timed = await createTestLayer({
      nowIso: () => new Date((tick += 1000)).toISOString(),
    })
    const refs = await resolveRefs(timed)
    const [a] = await timed.dict.ensure('city', ['甲城'])
    const [b] = await timed.dict.ensure('city', ['乙城'])
    const cityA = must(a)
    const cityB = must(b)
    await createShow(timed, { cityId: cityA.id }, { ...refs, cityId: cityA.id })
    await createShow(timed, { cityId: cityB.id }, { ...refs, cityId: cityB.id })
    await timed.dict.preload(['city'])
    const cities = await timed.dict.list('city')
    expect(cities.map((item) => item.label).slice(0, 2)).toEqual(['乙城', '甲城'])
  })

  it('keyword 模糊搜索（大小写、首尾空白不敏感）', async () => {
    await layer.dict.ensure('city', ['上海', '北京', 'LiveHouse 上海'])
    const result = await layer.dict.list('city', { keyword: ' 上海 ' })
    expect(result.map((item) => item.label).sort()).toEqual(['LiveHouse 上海', '上海'])
    const eng = await layer.dict.list('city', { keyword: 'livehouse' })
    expect(eng.map((item) => item.label)).toEqual(['LiveHouse 上海'])
  })

  it('隐藏项不出现在候选中，但 resolve 仍可读；includeHidden 可列出', async () => {
    const [shanghai] = await layer.dict.ensure('city', ['上海'])
    const item = must(shanghai)
    await layer.dict.update('city', item.id, { hidden: true })
    expect(await layer.dict.list('city')).toEqual([])
    expect((await layer.dict.resolve('city', item.id))?.label).toBe('上海')
    const all = await layer.dict.list('city', { includeHidden: true })
    expect(all.map((entry) => entry.id)).toEqual([item.id])
    expect(all[0]?.hidden).toBe(true)
    await layer.dict.update('city', item.id, { hidden: false })
    expect(await layer.dict.list('city')).toHaveLength(1)
  })
})

describe('update 重命名与隐藏', () => {
  it('改名只改枚举自身并通知，不触碰引用它的演出', async () => {
    const refs = await resolveRefs(layer, { city: '上海' })
    const show = await createShow(layer, { cityId: refs.cityId }, refs)
    const names: DictName[] = []
    layer.dict.onChange((changed) => names.push(...changed))
    await layer.dict.update('city', refs.cityId, { label: ' 上海市 ' })
    expect((await layer.dict.resolve('city', refs.cityId))?.label).toBe('上海市')
    expect(names).toEqual(['city'])
    const stored = must(await layer.shows.get(show.id))
    expect(stored.cityId).toBe(refs.cityId)
    expect(stored.updatedAt).toBe(show.updatedAt)
  })

  it('改名冲突抛 precondition；空名 / 超长抛 validation；不存在抛 notFound', async () => {
    const [shanghai, beijing] = await layer.dict.ensure('city', ['上海', '北京'])
    const sh = must(shanghai)
    const bj = must(beijing)
    await expectAppError(layer.dict.update('city', bj.id, { label: '上海' }), 'precondition')
    await expectAppError(layer.dict.update('city', sh.id, { label: '   ' }), 'validation')
    await expectAppError(
      layer.dict.update('city', sh.id, { label: 'a'.repeat(ENUM_LABEL_MAX_LENGTH + 1) }),
      'validation',
    )
    await expectAppError(layer.dict.update('city', 'missing', { label: 'X' }), 'notFound')
  })

  it('内置状态可改 label，但 builtinCode 不变；内置项不可删除', async () => {
    const statuses = await layer.dict.list('showStatus')
    const normal = must(statuses.find((item) => item.builtinCode === 'status.normal'))
    await layer.dict.update('showStatus', normal.id, { label: '正常（改）' })
    const resolved = must(await layer.dict.resolve('showStatus', normal.id))
    expect(resolved.label).toBe('正常（改）')
    expect(resolved.builtinCode).toBe('status.normal')
    expect(resolved.builtin).toBe(true)
    await expectAppError(layer.dict.remove('showStatus', normal.id), 'precondition')
    const concert = must(
      (await layer.dict.list('showType')).find((item) => item.label === '演唱会'),
    )
    await expectAppError(layer.dict.remove('showType', concert.id), 'precondition')
  })
})

describe('impactCount / remove 删除与清引用', () => {
  it('统计引用场次（含回收站中的演出）', async () => {
    const refs = await resolveRefs(layer, { city: '上海' })
    const [customCity] = await layer.dict.ensure('city', ['测试城'])
    const city = must(customCity)
    const showA = await createShow(
      layer,
      { title: 'A', cityId: city.id },
      { ...refs, cityId: city.id },
    )
    const showB = await createShow(
      layer,
      { title: 'B', cityId: city.id },
      { ...refs, cityId: city.id },
    )
    await layer.shows.softDelete(showA.id)
    expect(await layer.dict.impactCount('city', city.id)).toBe(2)
    await layer.shows.purge(showA.id)
    expect(await layer.dict.impactCount('city', city.id)).toBe(1)
    expect(showB.id).toBeTruthy()
  })

  it('删除枚举：同一事务清空引用并刷新演出 updatedAt；标签移除、可选单值置 null', async () => {
    let tick = Date.parse('2026-12-16T10:00:00.000Z')
    const timed = await createTestLayer({ nowIso: () => new Date((tick += 1000)).toISOString() })
    const refs = await resolveRefs(timed, { city: '上海' })
    const [customCity] = await timed.dict.ensure('city', ['测试城'])
    const [tag] = await timed.dict.ensure('tag', ['巡演'])
    const [channel] = await timed.dict.ensure('channel', ['自制渠道'])
    const city = must(customCity)
    const tagItem = must(tag)
    const channelItem = must(channel)

    const show = await createShow(
      timed,
      { cityId: city.id, tagIds: [tagItem.id], channelId: channelItem.id },
      { ...refs, cityId: city.id },
    )

    const removedCity = await timed.dict.remove('city', city.id)
    expect(removedCity.affectedShows).toBe(1)
    const afterCity = must(await timed.shows.get(show.id))
    expect(afterCity.cityId).toBe('')
    expect(afterCity.updatedAt > show.updatedAt).toBe(true)
    expect(await timed.dict.resolve('city', city.id)).toBeUndefined()
    expect(await timed.db.enums.get(city.id)).toBeUndefined()

    await timed.dict.remove('tag', tagItem.id)
    const afterTag = must(await timed.shows.get(show.id))
    expect(afterTag.tagIds).toEqual([])

    const removeChannel = await timed.dict.remove('channel', channelItem.id)
    expect(removeChannel.affectedShows).toBe(1)
    const afterChannel = must(await timed.shows.get(show.id))
    expect(afterChannel.channelId).toBeNull()
    expect(afterChannel.updatedAt > afterTag.updatedAt).toBe(true)

    await expectAppError(timed.dict.remove('tag', tagItem.id), 'notFound')
  })

  it('艺人同名去重、改备注与成员、删除时清空 artistIds 与 guestIds', async () => {
    const refs = await resolveRefs(layer)
    const [a, b, c] = await layer.dict.ensure('artist', ['李健', ' 李健 ', '乐队X'])
    const lijian = must(a)
    const same = must(b)
    const band = must(c)
    expect(lijian.id).toBe(same.id)
    expect(lijian.id).not.toBe(band.id)
    expect(await layer.dict.list('artist')).toHaveLength(2)

    await expectAppError(layer.dict.update('artist', band.id, { label: '李健' }), 'precondition')
    await layer.dict.update('artist', lijian.id, {
      label: '李健（歌手）',
      profile: {
        note: '健哥',
        members: [
          { id: 'm1', name: '成员A' },
          { id: '', name: ' 成员B ' },
          { id: '', name: '   ' },
        ],
      },
    })
    const resolved = must(await layer.dict.resolve('artist', lijian.id))
    expect(resolved.label).toBe('李健（歌手）')
    expect(resolved.profile?.note).toBe('健哥')
    expect(resolved.profile?.members.map((member) => member.name)).toEqual(['成员A', '成员B'])
    expect(resolved.profile?.members[0]?.id).toBe('m1')
    expect(must(resolved.profile?.members[1]).id.length).toBeGreaterThan(0)

    const show1 = await createShow(layer, { artistIds: [lijian.id], guestIds: [band.id] }, refs)
    const show2 = await createShow(layer, { artistIds: [band.id], guestIds: [lijian.id] }, refs)
    expect(await layer.dict.impactCount('artist', lijian.id)).toBe(2)
    const removed = await layer.dict.remove('artist', lijian.id)
    expect(removed.affectedShows).toBe(2)

    const stored1 = must(await layer.shows.get(show1.id))
    expect(stored1.artistIds).toEqual([])
    expect(stored1.guestIds).toEqual([band.id])
    const stored2 = must(await layer.shows.get(show2.id))
    expect(stored2.artistIds).toEqual([band.id])
    expect(stored2.guestIds).toEqual([])
    expect(await layer.dict.resolve('artist', lijian.id)).toBeUndefined()
  })

  it('艺人 usageCount 由演出引用次数计算（preload 刷新）', async () => {
    const refs = await resolveRefs(layer)
    const [a, b] = await layer.dict.ensure('artist', ['甲', '乙'])
    const jia = must(a)
    const yi = must(b)
    await createShow(layer, { artistIds: [jia.id] }, refs)
    await createShow(layer, { guestIds: [jia.id] }, refs)
    await createShow(layer, { artistIds: [yi.id] }, refs)
    await layer.dict.preload(['artist'])
    const artists = await layer.dict.list('artist')
    expect(artists.map((item) => item.label)).toEqual(['甲', '乙'])
    expect(artists.map((item) => item.usageCount)).toEqual([2, 1])
  })
})
