import { describe, expect, it } from 'vitest'

import { makeShow } from '@/domain/__tests__/fixtures'
import { defaultFilterCriteria } from '@/domain/filter'
import {
  createEmptyShowForm,
  formToInput,
  formToPatch,
  parseDurationText,
  setDateTimePart,
  showToForm,
  validateShowForm,
} from '@/ui/lib/show-form'

describe('show-form 纯函数', () => {
  it('createEmptyShowForm 使用默认状态、默认卡片样式与背景', () => {
    const form = createEmptyShowForm({ normalStatusId: 'status-normal', currency: 'CNY' })
    expect(form.statusId).toBe('status-normal')
    expect(form.cardStyle).toBe('standard')
    expect(form.bg.mode).toBe('gradient')
    expect(form.artistIds).toEqual([])
    expect(form.ratingHalfStars).toBeNull()
    expect(validateShowForm(form).title).toBe('请填写演出名称')
  })

  it('showToForm / formToInput 往返保留全部字段并裁剪空文本', () => {
    const show = makeShow({
      title: '  李健演唱会  ',
      artistIds: ['a1'],
      guestIds: ['g1'],
      themeId: 'theme-1',
      saleStartAt: '2026-11-01T12:00',
      startAt: '2026-12-20T19:30',
      endAt: '2026-12-20T22:00',
      durationMin: 150,
      memorialText: '第 100 场',
      tagIds: ['t1', 't2'],
      channelId: 'ch-1',
      price: { amountMinor: 68000, currency: 'CNY' },
      paid: { amountMinor: 68000, currency: 'CNY' },
      seat: 'A 区 1 排',
      ratingHalfStars: 9,
      weather: '晴',
      oneLiner: '值回票价',
      notes: '备注',
      feeling: '感动',
      cardStyle: 'emphasis',
      favoritedAt: '2026-12-21T00:00:00.000Z',
    })

    const form = showToForm(show)
    expect(form.durationText).toBe('150')
    const input = formToInput(form)
    expect(input).toMatchObject({
      title: '李健演唱会',
      artistIds: ['a1'],
      guestIds: ['g1'],
      themeId: 'theme-1',
      saleStartAt: '2026-11-01T12:00',
      startAt: '2026-12-20T19:30',
      endAt: '2026-12-20T22:00',
      durationMin: 150,
      memorialText: '第 100 场',
      tagIds: ['t1', 't2'],
      channelId: 'ch-1',
      price: { amountMinor: 68000, currency: 'CNY' },
      paid: { amountMinor: 68000, currency: 'CNY' },
      seat: 'A 区 1 排',
      ratingHalfStars: 9,
      weather: '晴',
      oneLiner: '值回票价',
      notes: '备注',
      feeling: '感动',
      cardStyle: 'emphasis',
      favoritedAt: '2026-12-21T00:00:00.000Z',
    })

    const form2 = showToForm(makeShow({ memorialText: null, notes: '   ' }))
    expect(form2.memorialText).toBe('')
    expect(formToInput(form2).memorialText).toBeNull()
    expect(formToInput(form2).notes).toBeNull()
  })

  it('formToPatch 输出完整可空字段', () => {
    const form = createEmptyShowForm({ normalStatusId: 'status-normal', currency: 'CNY' })
    form.title = '测试'
    const patch = formToPatch(form)
    expect(patch).toMatchObject({
      title: '测试',
      artistIds: [],
      guestIds: [],
      tagIds: [],
      cover: null,
      seatMap: null,
      themeId: null,
      durationMin: null,
      memorialText: null,
      channelId: null,
      ratingHalfStars: null,
      cardStyle: 'standard',
      favoritedAt: null,
    })
  })

  it('时长解析：空 / 正整数 / 非法值', () => {
    expect(parseDurationText('')).toEqual({ value: null, error: null })
    expect(parseDurationText(' 150 ')).toEqual({ value: 150, error: null })
    expect(parseDurationText('0').error).toBe('时长需为正整数（分钟）')
    expect(parseDurationText('-5').error).toBe('时长需为正整数（分钟）')
    expect(parseDurationText('1.5').error).toBe('时长需为正整数（分钟）')
    expect(parseDurationText('abc').error).toBe('时长需为正整数（分钟）')
  })

  it('validateShowForm 归并字段错误与时长错误', () => {
    const form = createEmptyShowForm({ normalStatusId: 'status-normal', currency: 'CNY' })
    expect(validateShowForm(form)).toMatchObject({
      title: '请填写演出名称',
      startAt: '请选择演出日期',
      city: '请选择城市',
      venue: '请选择演出场馆',
      type: '请选择演出类型',
    })

    form.title = '演出'
    form.startAt = '2026-12-20T19:30'
    form.endAt = '2026-12-20T18:00'
    form.durationText = 'abc'
    form.cityId = 'city'
    form.venueId = 'venue'
    form.typeId = 'type'
    const errors = validateShowForm(form)
    expect(errors.endAt).toBe('结束时间不能早于演出时间')
    expect(errors.durationMin).toBe('时长需为正整数（分钟）')
    expect(errors.title).toBeUndefined()
  })

  it('setDateTimePart 组合日期与时间；清空日期得到 null，清空时间仅保留日期', () => {
    expect(setDateTimePart(null, 'date', '2026-12-20')).toBe('2026-12-20')
    expect(setDateTimePart('2026-12-20', 'time', '19:30')).toBe('2026-12-20T19:30')
    expect(setDateTimePart('2026-12-20T19:30', 'time', '')).toBe('2026-12-20')
    expect(setDateTimePart('2026-12-20T19:30', 'date', '')).toBeNull()
    expect(setDateTimePart('2026-12-20', 'date', '2026-12-21')).toBe('2026-12-21')
  })

  it('默认筛选条件不受表单逻辑影响（防止误改共享对象）', () => {
    const criteria = defaultFilterCriteria()
    expect(criteria.memorial).toBe('all')
    expect(criteria.stage).toBe('all')
  })

  it('歌单随表单往返：空表单为空歌单，showToForm 规范化副本，formToInput/formToPatch 原样带出', () => {
    const empty = createEmptyShowForm({ normalStatusId: 'status-normal', currency: 'CNY' })
    expect(empty.setlist).toEqual({ chapters: [], songs: [] })
    expect(formToPatch(empty).setlist).toEqual({ chapters: [], songs: [] })

    const show = makeShow({
      setlist: {
        chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
        songs: [
          { id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 },
          { id: 's2', title: '传奇', singers: [], chapterId: null, order: 0 },
        ],
      },
    })
    const form = showToForm(show)
    expect(form.setlist.songs.map((song) => song.title)).toEqual(['传奇', '贝加尔湖畔'])
    form.setlist = {
      ...form.setlist,
      chapters: [...form.setlist.chapters, { id: 'ch2', title: '安可', order: 1 }],
    }
    expect(formToInput(form).setlist?.chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '安可',
    ])
    expect(formToPatch(form).setlist?.songs).toHaveLength(2)
  })
})
