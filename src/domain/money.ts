import type { CurrencyCode, Money } from './types'

export interface CurrencyInfo {
  code: CurrencyCode
  symbol: string
  name: string
  /** 最小货币单位指数：JPY / KRW 为 0，其余为 2 */
  exponent: number
}

export const CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'CNY', symbol: '¥', name: '人民币', exponent: 2 },
  { code: 'USD', symbol: '$', name: '美元', exponent: 2 },
  { code: 'JPY', symbol: '¥', name: '日元', exponent: 0 },
  { code: 'HKD', symbol: 'HK$', name: '港币', exponent: 2 },
  { code: 'EUR', symbol: '€', name: '欧元', exponent: 2 },
  { code: 'GBP', symbol: '£', name: '英镑', exponent: 2 },
  { code: 'KRW', symbol: '₩', name: '韩元', exponent: 0 },
  { code: 'SGD', symbol: 'S$', name: '新加坡元', exponent: 2 },
  { code: 'TWD', symbol: 'NT$', name: '新台币', exponent: 2 },
  { code: 'MOP', symbol: 'MOP$', name: '澳门元', exponent: 2 },
  { code: 'AUD', symbol: 'A$', name: '澳元', exponent: 2 },
]

export const DEFAULT_CURRENCY: CurrencyCode = 'CNY'

const CURRENCY_MAP: Record<CurrencyCode, CurrencyInfo> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c]),
) as Record<CurrencyCode, CurrencyInfo>

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCY_MAP, value)
}

export function getCurrency(code: CurrencyCode): CurrencyInfo {
  return CURRENCY_MAP[code]
}

export function currencyExponent(code: CurrencyCode): number {
  return CURRENCY_MAP[code].exponent
}

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** 最小单位整数 → 可编辑的金额字符串（不带符号、不带千分位） */
export function minorToInputString(money: Money | null | undefined): string {
  if (!money) {
    return ''
  }
  const exponent = currencyExponent(money.currency)
  const negative = money.amountMinor < 0
  const abs = Math.abs(Math.trunc(money.amountMinor))
  const sign = negative ? '-' : ''
  if (exponent === 0) {
    return `${sign}${abs}`
  }
  const factor = 10 ** exponent
  const intPart = Math.floor(abs / factor)
  const fracPart = String(abs % factor).padStart(exponent, '0')
  return `${sign}${intPart}.${fracPart}`
}

/**
 * 解析用户输入的金额为最小货币单位整数：
 * - 支持整数或小数，小数位数不能超过币种指数（CNY 2 位、JPY 0 位）
 * - 允许千分位逗号与首尾空白；不接受负数、科学计数法、空串
 */
export function parseAmountToMinor(input: string, currency: CurrencyCode): number | null {
  const text = input.trim().replace(/,/g, '')
  if (!text) {
    return null
  }
  if (!/^\d+(?:\.\d+)?$/.test(text)) {
    return null
  }
  const exponent = currencyExponent(currency)
  const [intPartRaw, fracPartRaw = ''] = text.split('.')
  if (fracPartRaw.length > exponent) {
    return null
  }
  const intPart = intPartRaw ?? '0'
  const fracPart = fracPartRaw.padEnd(exponent, '0')
  const digits = exponent === 0 ? intPart : `${intPart}${fracPart}`
  const value = Number(digits)
  if (!Number.isSafeInteger(value)) {
    return null
  }
  return value
}

export interface FormatMoneyOptions {
  /** 是否附带币种代码，如 “¥280.00 CNY” */
  withCode?: boolean
  /** 是否显示千分位，默认 true */
  grouping?: boolean
}

/** 格式化金额为展示文本，如 “¥280.00”；空值返回空串 */
export function formatMoney(
  money: Money | null | undefined,
  options: FormatMoneyOptions = {},
): string {
  if (!money) {
    return ''
  }
  const info = CURRENCY_MAP[money.currency]
  if (!info) {
    return ''
  }
  const exponent = info.exponent
  const negative = money.amountMinor < 0
  const abs = Math.abs(Math.trunc(money.amountMinor))
  let body: string
  if (exponent === 0) {
    body = String(abs)
  } else {
    const factor = 10 ** exponent
    const intPart = Math.floor(abs / factor)
    const fracPart = String(abs % factor).padStart(exponent, '0')
    body = `${intPart}.${fracPart}`
  }
  if (options.grouping !== false) {
    const [intPart = '0', frac] = body.split('.')
    body = frac === undefined ? groupThousands(intPart) : `${groupThousands(intPart)}.${frac}`
  }
  const formatted = `${negative ? '-' : ''}${info.symbol}${body}`
  return options.withCode ? `${formatted} ${info.code}` : formatted
}

/**
 * 只切换币种单位，不做汇率换算：保持用户输入的“面值数字”不变，仅换算最小单位指数。
 * 例：CNY 280.00（28000）切到 JPY 仍是面值 280（280 minor）；JPY 280 切到 CNY 为 280.00（28000）。
 * 目标币种指数更小时四舍五入到整数（如 JPY 12.5 → 13）。
 */
export function changeCurrency(money: Money, currency: CurrencyCode): Money {
  if (money.currency === currency) {
    return { ...money }
  }
  const fromExp = currencyExponent(money.currency)
  const toExp = currencyExponent(currency)
  if (fromExp === toExp) {
    return { amountMinor: money.amountMinor, currency }
  }
  if (toExp > fromExp) {
    return {
      amountMinor: money.amountMinor * 10 ** (toExp - fromExp),
      currency,
    }
  }
  return {
    amountMinor: Math.round(money.amountMinor / 10 ** (fromExp - toExp)),
    currency,
  }
}
