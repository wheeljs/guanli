import { describe, expect, it } from 'vitest'

import {
  errorsByField,
  hasValidationErrors,
  validateShow,
  type ShowValidationInput,
} from '../validation'

function validInput(overrides: Partial<ShowValidationInput> = {}): ShowValidationInput {
  return {
    title: '李健「万物安生时」巡回演唱会',
    startAt: '2026-12-20T19:30',
    endAt: null,
    durationMin: null,
    cityId: 'city-sh',
    venueId: 'venue-1',
    typeId: 'type-concert',
    price: { amountMinor: 68000, currency: 'CNY' },
    paid: { amountMinor: 68000, currency: 'CNY' },
    ratingHalfStars: 9,
    ...overrides,
  }
}

describe('validateShow', () => {
  it('完整合法输入无错误', () => {
    expect(validateShow(validInput())).toEqual([])
    expect(validateShow(validInput({ startAt: '2026-12-20' }))).toEqual([])
    expect(validateShow(validInput({ endAt: '2026-12-20T22:00', durationMin: 150 }))).toEqual([])
    expect(validateShow(validInput({ price: null, paid: null, ratingHalfStars: 0 }))).toEqual([])
  })

  it('必填项缺失', () => {
    const errors = validateShow(
      validInput({ title: '   ', startAt: null, cityId: '', venueId: '', typeId: '' }),
    )
    expect(errors.map((e) => [e.field, e.code])).toEqual([
      ['title', 'required'],
      ['startAt', 'required'],
      ['city', 'required'],
      ['venue', 'required'],
      ['type', 'required'],
    ])
    expect(errors.every((e) => e.message.length > 0)).toBe(true)
  })

  it('时间格式非法与结束早于开始', () => {
    expect(validateShow(validInput({ startAt: '2026/12/20' }))).toEqual([
      expect.objectContaining({ field: 'startAt', code: 'invalid_format' }),
    ])
    expect(validateShow(validInput({ endAt: '2026-12-20T25:00' }))).toEqual([
      expect.objectContaining({ field: 'endAt', code: 'invalid_format' }),
    ])
    expect(validateShow(validInput({ endAt: '2026-12-20T19:00' }))).toEqual([
      expect.objectContaining({ field: 'endAt', code: 'end_before_start' }),
    ])
    // 结束时间等于开始时间允许
    expect(validateShow(validInput({ endAt: '2026-12-20T19:30' }))).toEqual([])
    // 仅日期演出，结束时间同一天不算早于
    expect(validateShow(validInput({ startAt: '2026-12-20', endAt: '2026-12-20T22:00' }))).toEqual(
      [],
    )
  })

  it('时长、评分、金额校验', () => {
    for (const bad of [0, -10, 1.5]) {
      expect(validateShow(validInput({ durationMin: bad }))).toEqual([
        expect.objectContaining({ field: 'durationMin', code: 'invalid_duration' }),
      ])
    }
    for (const bad of [-1, 11, 4.5]) {
      expect(validateShow(validInput({ ratingHalfStars: bad }))).toEqual([
        expect.objectContaining({ field: 'rating', code: 'invalid_rating' }),
      ])
    }
    expect(validateShow(validInput({ price: { amountMinor: -1, currency: 'CNY' } }))).toEqual([
      expect.objectContaining({ field: 'price', code: 'invalid_amount' }),
    ])
    expect(validateShow(validInput({ paid: { amountMinor: 10.5, currency: 'CNY' } }))).toEqual([
      expect.objectContaining({ field: 'paid', code: 'invalid_amount' }),
    ])
    expect(
      validateShow(
        validInput({ price: { amountMinor: 100, currency: 'XXX' as unknown as 'CNY' } }),
      ),
    ).toEqual([expect.objectContaining({ field: 'price', code: 'invalid_currency' })])
  })

  it('errorsByField 取每个字段第一条，hasValidationErrors 判断', () => {
    const errors = validateShow(
      validInput({
        title: '',
        price: { amountMinor: -1, currency: 'XXX' as unknown as 'CNY' },
      }),
    )
    expect(hasValidationErrors(errors)).toBe(true)
    expect(hasValidationErrors(validateShow(validInput()))).toBe(false)
    const byField = errorsByField(errors)
    expect(byField.title).toBe('请填写演出名称')
    expect(byField.price).toBe('金额需为不小于 0 的数字')
  })
})
