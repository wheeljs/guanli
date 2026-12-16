import { describe, expect, it } from 'vitest'

import {
  CURRENCIES,
  changeCurrency,
  currencyExponent,
  formatMoney,
  getCurrency,
  isCurrencyCode,
  minorToInputString,
  parseAmountToMinor,
} from '../money'

describe('money', () => {
  it('币种列表固定 11 项，JPY / KRW 指数为 0，其余为 2', () => {
    expect(CURRENCIES.map((c) => c.code)).toEqual([
      'CNY',
      'USD',
      'JPY',
      'HKD',
      'EUR',
      'GBP',
      'KRW',
      'SGD',
      'TWD',
      'MOP',
      'AUD',
    ])
    expect(currencyExponent('JPY')).toBe(0)
    expect(currencyExponent('KRW')).toBe(0)
    expect(currencyExponent('CNY')).toBe(2)
    expect(currencyExponent('HKD')).toBe(2)
    expect(isCurrencyCode('CNY')).toBe(true)
    expect(isCurrencyCode('XXX')).toBe(false)
    expect(getCurrency('CNY').symbol).toBe('¥')
  })

  describe('parseAmountToMinor', () => {
    it('按币种指数转最小单位整数', () => {
      expect(parseAmountToMinor('280', 'CNY')).toBe(28000)
      expect(parseAmountToMinor('280.5', 'CNY')).toBe(28050)
      expect(parseAmountToMinor('280.05', 'CNY')).toBe(28005)
      expect(parseAmountToMinor('0', 'CNY')).toBe(0)
      expect(parseAmountToMinor(' 1,280.50 ', 'CNY')).toBe(128050)
      expect(parseAmountToMinor('3000', 'JPY')).toBe(3000)
    })

    it('非法输入返回 null', () => {
      expect(parseAmountToMinor('', 'CNY')).toBeNull()
      expect(parseAmountToMinor('   ', 'CNY')).toBeNull()
      expect(parseAmountToMinor('12.345', 'CNY')).toBeNull()
      expect(parseAmountToMinor('30.5', 'JPY')).toBeNull()
      expect(parseAmountToMinor('-5', 'CNY')).toBeNull()
      expect(parseAmountToMinor('abc', 'CNY')).toBeNull()
      expect(parseAmountToMinor('1e3', 'CNY')).toBeNull()
      expect(parseAmountToMinor('.5', 'CNY')).toBeNull()
    })
  })

  describe('formatMoney', () => {
    it('格式化金额并带千分位', () => {
      expect(formatMoney({ amountMinor: 28000, currency: 'CNY' })).toBe('¥280.00')
      expect(formatMoney({ amountMinor: 128050, currency: 'CNY' })).toBe('¥1,280.50')
      expect(formatMoney({ amountMinor: 3000, currency: 'JPY' })).toBe('¥3,000')
      expect(formatMoney({ amountMinor: 128000, currency: 'USD' })).toBe('$1,280.00')
      expect(formatMoney({ amountMinor: 123456, currency: 'TWD' })).toBe('NT$1,234.56')
    })

    it('支持币种代码与关闭千分位；空值与负值', () => {
      expect(formatMoney({ amountMinor: 28000, currency: 'CNY' }, { withCode: true })).toBe(
        '¥280.00 CNY',
      )
      expect(formatMoney({ amountMinor: 28000, currency: 'CNY' }, { grouping: false })).toBe(
        '¥280.00',
      )
      expect(formatMoney({ amountMinor: -5000, currency: 'CNY' })).toBe('-¥50.00')
      expect(formatMoney(null)).toBe('')
      expect(formatMoney(undefined)).toBe('')
    })
  })

  it('minorToInputString 与 parseAmountToMinor 往返一致', () => {
    const money = { amountMinor: 128050, currency: 'CNY' as const }
    expect(minorToInputString(money)).toBe('1280.50')
    expect(parseAmountToMinor(minorToInputString(money), 'CNY')).toBe(128050)
    expect(minorToInputString({ amountMinor: 3000, currency: 'JPY' })).toBe('3000')
    expect(minorToInputString({ amountMinor: 5, currency: 'CNY' })).toBe('0.05')
    expect(minorToInputString(null)).toBe('')
  })

  it('changeCurrency 只换单位不换算：保持面值数字，按指数换算最小单位', () => {
    expect(changeCurrency({ amountMinor: 28000, currency: 'CNY' }, 'JPY')).toEqual({
      amountMinor: 280,
      currency: 'JPY',
    })
    expect(changeCurrency({ amountMinor: 280, currency: 'JPY' }, 'CNY')).toEqual({
      amountMinor: 28000,
      currency: 'CNY',
    })
    expect(changeCurrency({ amountMinor: 1250, currency: 'CNY' }, 'JPY')).toEqual({
      amountMinor: 13,
      currency: 'JPY',
    })
    expect(changeCurrency({ amountMinor: 28000, currency: 'CNY' }, 'USD')).toEqual({
      amountMinor: 28000,
      currency: 'USD',
    })
    const original = { amountMinor: 100, currency: 'CNY' as const }
    const same = changeCurrency(original, 'CNY')
    expect(same).toEqual(original)
    expect(same).not.toBe(original)
  })
})
