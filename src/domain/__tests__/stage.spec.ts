import { describe, expect, it } from 'vitest'

import {
  computeStage,
  daysSinceStart,
  deriveDurationMin,
  groupShowsByStage,
  resolveEndAt,
  sortShowsForStage,
} from '../stage'
import { makeShow, statusCodes } from './fixtures'

const CODES = statusCodes({
  'status-normal': 'status.normal',
  'status-not-on-sale': 'status.notOnSale',
  'status-not-issued': 'status.notIssued',
  'status-cancelled': 'status.cancelled',
  'status-missed': 'status.missed',
})

describe('computeStage', () => {
  it('完整时间：now >= startAt 为已开演，之前看开售时间', () => {
    const show = makeShow({ startAt: '2026-12-20T19:30' })
    expect(computeStage(show, new Date(2026, 11, 20, 19, 30))).toBe('past')
    expect(computeStage(show, new Date(2026, 11, 20, 19, 29))).toBe('upcoming')
    expect(computeStage(show, new Date(2026, 11, 21))).toBe('past')
    expect(computeStage(show, new Date(2026, 11, 19))).toBe('upcoming')
  })

  it('完整时间且未到开售时间：未开售', () => {
    const show = makeShow({
      startAt: '2026-12-20T19:30',
      saleStartAt: '2026-12-10T10:00',
    })
    expect(computeStage(show, new Date(2026, 11, 9, 23, 59))).toBe('pending')
    expect(computeStage(show, new Date(2026, 11, 10, 10, 0))).toBe('upcoming')
  })

  it('仅日期：当天算待开演，次日起已开演；开售时间未到仍算未开售', () => {
    const show = makeShow({ startAt: '2026-12-20' })
    expect(computeStage(show, new Date(2026, 11, 19, 23, 59))).toBe('upcoming')
    expect(computeStage(show, new Date(2026, 11, 20, 0, 0))).toBe('upcoming')
    expect(computeStage(show, new Date(2026, 11, 20, 23, 59))).toBe('upcoming')
    expect(computeStage(show, new Date(2026, 11, 21, 0, 0))).toBe('past')

    const withSale = makeShow({ startAt: '2026-12-20', saleStartAt: '2026-12-20T10:00' })
    expect(computeStage(withSale, new Date(2026, 11, 20, 9, 0))).toBe('pending')
    expect(computeStage(withSale, new Date(2026, 11, 20, 10, 0))).toBe('upcoming')
  })

  it('开售时间仅日期按当天 00:00 处理', () => {
    const show = makeShow({ startAt: '2026-12-20T19:30', saleStartAt: '2026-12-10' })
    expect(computeStage(show, new Date(2026, 11, 9, 23, 59))).toBe('pending')
    expect(computeStage(show, new Date(2026, 11, 10, 0, 0))).toBe('upcoming')
  })

  it('无 startAt 但有开售时间：按开售时间判断', () => {
    const show = makeShow({ startAt: null, saleStartAt: '2026-12-10T10:00' })
    expect(computeStage(show, new Date(2026, 11, 10, 9, 59))).toBe('pending')
    expect(computeStage(show, new Date(2026, 11, 10, 10, 0))).toBe('upcoming')
  })

  it('时间都缺失：按状态内置语义码兜底', () => {
    const base = { startAt: null, saleStartAt: null }
    expect(
      computeStage(makeShow({ ...base, statusId: 'status-normal' }), new Date(), 'status.normal'),
    ).toBe('upcoming')
    expect(
      computeStage(
        makeShow({ ...base, statusId: 'status-not-issued' }),
        new Date(),
        'status.notIssued',
      ),
    ).toBe('upcoming')
    expect(
      computeStage(
        makeShow({ ...base, statusId: 'status-not-on-sale' }),
        new Date(),
        'status.notOnSale',
      ),
    ).toBe('pending')
    expect(
      computeStage(
        makeShow({ ...base, statusId: 'status-cancelled' }),
        new Date(),
        'status.cancelled',
      ),
    ).toBe('none')
    expect(
      computeStage(makeShow({ ...base, statusId: 'status-missed' }), new Date(), 'status.missed'),
    ).toBe('none')
    // 自定义状态无 builtinCode → upcoming
    expect(computeStage(makeShow({ ...base, statusId: 'status-custom' }), new Date(), null)).toBe(
      'upcoming',
    )
    expect(
      computeStage(makeShow({ ...base, statusId: 'status-custom' }), new Date(), undefined),
    ).toBe('upcoming')
  })

  it('状态不覆盖时间结论：已失约但时间已过仍算已开演', () => {
    const show = makeShow({
      startAt: '2020-05-01T20:00',
      statusId: 'status-missed',
    })
    expect(computeStage(show, new Date(2026, 11, 16), 'status.missed')).toBe('past')
  })

  it('已软删除返回 none', () => {
    const show = makeShow({
      startAt: '2020-05-01T20:00',
      deletedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(computeStage(show, new Date(2026, 11, 16))).toBe('none')
  })

  it('无效 startAt 视为缺失，回退到开售时间', () => {
    const show = makeShow({ startAt: 'bad', saleStartAt: '2026-12-10T10:00' })
    expect(computeStage(show, new Date(2026, 11, 10, 9, 0))).toBe('pending')
    expect(computeStage(show, new Date(2026, 11, 10, 11, 0))).toBe('upcoming')
  })
})

describe('daysSinceStart', () => {
  it('按本地日历日差计算，当天为 0，未来也为 0', () => {
    const now = new Date(2026, 11, 16, 10, 0)
    expect(daysSinceStart({ startAt: '2026-12-10' }, now)).toBe(6)
    expect(daysSinceStart({ startAt: '2026-12-10T19:30' }, now)).toBe(6)
    expect(daysSinceStart({ startAt: '2026-12-16' }, new Date(2026, 11, 16, 23, 59))).toBe(0)
    expect(daysSinceStart({ startAt: '2026-12-20' }, now)).toBe(0)
    expect(daysSinceStart({ startAt: null }, now)).toBeNull()
    expect(daysSinceStart({ startAt: 'bad' }, now)).toBeNull()
  })
})

describe('resolveEndAt', () => {
  it('手填 endAt 优先', () => {
    expect(
      resolveEndAt(
        makeShow({ startAt: '2026-12-20T19:30', endAt: '2026-12-20T22:00', durationMin: 60 }),
      ),
    ).toEqual({ at: '2026-12-20T22:00', derived: false })
  })

  it('endAt 为空时由 startAt + 时长派生，跨日进位', () => {
    expect(
      resolveEndAt(makeShow({ startAt: '2026-12-20T19:30', endAt: null, durationMin: 150 })),
    ).toEqual({ at: '2026-12-20T22:00', derived: true })
    expect(resolveEndAt(makeShow({ startAt: '2026-12-20T23:30', durationMin: 90 }))).toEqual({
      at: '2026-12-21T01:00',
      derived: true,
    })
  })

  it('无法派生时返回 null', () => {
    expect(resolveEndAt(makeShow({ startAt: '2026-12-20', durationMin: 120 }))).toBeNull()
    expect(resolveEndAt(makeShow({ startAt: '2026-12-20T19:30', durationMin: null }))).toBeNull()
    expect(resolveEndAt(makeShow({ startAt: '2026-12-20T19:30', durationMin: 0 }))).toBeNull()
    expect(resolveEndAt(makeShow({ startAt: null, durationMin: 120 }))).toBeNull()
    expect(resolveEndAt(makeShow({ startAt: null, endAt: null, durationMin: 120 }))).toBeNull()
  })
})

describe('deriveDurationMin', () => {
  it('由开始结束推算时长', () => {
    expect(deriveDurationMin('2026-12-20T19:30', '2026-12-20T22:00')).toBe(150)
    expect(deriveDurationMin('2026-12-20T23:00', '2026-12-21T01:00')).toBe(120)
  })

  it('缺失、非法或结束早于开始返回 null', () => {
    expect(deriveDurationMin('2026-12-20T22:00', '2026-12-20T19:30')).toBeNull()
    expect(deriveDurationMin('2026-12-20T19:30', '2026-12-20T19:30')).toBeNull()
    expect(deriveDurationMin(null, '2026-12-20T22:00')).toBeNull()
    expect(deriveDurationMin('2026-12-20T19:30', 'bad')).toBeNull()
  })
})

describe('排序与分组', () => {
  const now = new Date(2026, 11, 16, 12, 0)

  it('已开演倒序，待开演 / 未开售正序，时间缺失排最后', () => {
    const pastOld = makeShow({ id: 'past-old', startAt: '2024-01-01T20:00' })
    const pastNew = makeShow({ id: 'past-new', startAt: '2026-12-01T20:00' })
    const pastNoTime = makeShow({ id: 'past-none', startAt: null, statusId: 'status-normal' })
    expect(sortShowsForStage([pastOld, pastNoTime, pastNew], 'past').map((s) => s.id)).toEqual([
      'past-new',
      'past-old',
      'past-none',
    ])

    const upcomingLate = makeShow({ id: 'up-late', startAt: '2027-03-01T20:00' })
    const upcomingSoon = makeShow({ id: 'up-soon', startAt: '2026-12-20T20:00' })
    const upcomingNoTime = makeShow({ id: 'up-none', startAt: null })
    expect(
      sortShowsForStage([upcomingLate, upcomingNoTime, upcomingSoon], 'upcoming').map((s) => s.id),
    ).toEqual(['up-soon', 'up-late', 'up-none'])

    const pendingEarly = makeShow({ id: 'pending-early', startAt: '2026-12-25T20:00' })
    const pendingLate = makeShow({ id: 'pending-late', startAt: '2027-01-25T20:00' })
    expect(sortShowsForStage([pendingLate, pendingEarly], 'pending').map((s) => s.id)).toEqual([
      'pending-early',
      'pending-late',
    ])
  })

  it('分组顺序：已开演 → 待开演 → 未开售，跳过软删与 none', () => {
    const shows = [
      makeShow({ id: 'pending', startAt: '2027-01-01T20:00', saleStartAt: '2026-12-30T10:00' }),
      makeShow({ id: 'upcoming', startAt: '2026-12-25T20:00' }),
      makeShow({ id: 'past', startAt: '2026-12-01T20:00' }),
      makeShow({
        id: 'deleted',
        startAt: '2026-12-01T20:00',
        deletedAt: '2026-12-02T00:00:00.000Z',
      }),
      makeShow({ id: 'cancelled', startAt: null, saleStartAt: null, statusId: 'status-cancelled' }),
      makeShow({ id: 'upcoming-later', startAt: '2026-12-28T20:00' }),
    ]
    const groups = groupShowsByStage(shows, now, CODES)
    expect(groups.map((g) => g.stage)).toEqual(['past', 'upcoming', 'pending'])
    expect(groups[0]?.shows.map((s) => s.id)).toEqual(['past'])
    expect(groups[1]?.shows.map((s) => s.id)).toEqual(['upcoming', 'upcoming-later'])
    expect(groups[2]?.shows.map((s) => s.id)).toEqual(['pending'])
  })

  it('没有演出的阶段不产生空分组', () => {
    const shows = [makeShow({ id: 'past', startAt: '2026-12-01T20:00' })]
    const groups = groupShowsByStage(shows, now, CODES)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.stage).toBe('past')
  })
})
