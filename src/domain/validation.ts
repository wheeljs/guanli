import { parseWallDateTime, wallToLocalDate } from './datetime'
import { isCurrencyCode } from './money'
import { isValidHalfStars } from './rating'
import type { ShowFieldKey } from './fields'
import type { Money } from './types'

export interface ShowValidationInput {
  title: string
  startAt: string | null
  endAt: string | null
  durationMin: number | null
  cityId: string
  venueId: string
  typeId: string
  price: Money | null
  paid: Money | null
  ratingHalfStars: number | null
}

export type ShowValidationField = Extract<
  ShowFieldKey,
  | 'title'
  | 'startAt'
  | 'endAt'
  | 'durationMin'
  | 'city'
  | 'venue'
  | 'type'
  | 'price'
  | 'paid'
  | 'rating'
>

export interface ShowValidationError {
  field: ShowValidationField
  code:
    | 'required'
    | 'invalid_format'
    | 'end_before_start'
    | 'invalid_duration'
    | 'invalid_rating'
    | 'invalid_amount'
    | 'invalid_currency'
  message: string
}

function validateMoney(money: Money | null, field: 'price' | 'paid'): ShowValidationError[] {
  if (!money) {
    return []
  }
  const errors: ShowValidationError[] = []
  if (!Number.isInteger(money.amountMinor) || money.amountMinor < 0) {
    errors.push({ field, code: 'invalid_amount', message: '金额需为不小于 0 的数字' })
  }
  if (!isCurrencyCode(money.currency)) {
    errors.push({ field, code: 'invalid_currency', message: '不支持的币种' })
  }
  return errors
}

/** 保存前校验：仅校验与“能否保存”相关的规则；空的可选字段不报错 */
export function validateShow(input: ShowValidationInput): ShowValidationError[] {
  const errors: ShowValidationError[] = []

  if (!input.title.trim()) {
    errors.push({ field: 'title', code: 'required', message: '请填写演出名称' })
  }

  if (!input.startAt) {
    errors.push({ field: 'startAt', code: 'required', message: '请选择演出日期' })
  } else if (!parseWallDateTime(input.startAt)) {
    errors.push({ field: 'startAt', code: 'invalid_format', message: '演出时间格式不正确' })
  }

  if (!input.cityId) {
    errors.push({ field: 'city', code: 'required', message: '请选择城市' })
  }
  if (!input.venueId) {
    errors.push({ field: 'venue', code: 'required', message: '请选择演出场馆' })
  }
  if (!input.typeId) {
    errors.push({ field: 'type', code: 'required', message: '请选择演出类型' })
  }

  if (input.endAt) {
    if (!parseWallDateTime(input.endAt)) {
      errors.push({ field: 'endAt', code: 'invalid_format', message: '结束时间格式不正确' })
    } else if (input.startAt && parseWallDateTime(input.startAt)) {
      const start = wallToLocalDate(input.startAt)
      const end = wallToLocalDate(input.endAt)
      if (start && end && end.getTime() < start.getTime()) {
        errors.push({
          field: 'endAt',
          code: 'end_before_start',
          message: '结束时间不能早于演出时间',
        })
      }
    }
  }

  if (input.durationMin !== null) {
    if (!Number.isInteger(input.durationMin) || input.durationMin <= 0) {
      errors.push({
        field: 'durationMin',
        code: 'invalid_duration',
        message: '时长需为正整数（分钟）',
      })
    }
  }

  if (input.ratingHalfStars !== null && !isValidHalfStars(input.ratingHalfStars)) {
    errors.push({
      field: 'rating',
      code: 'invalid_rating',
      message: '评分需在 0 到 5 星之间，且以 0.5 星为步进',
    })
  }

  errors.push(...validateMoney(input.price, 'price'))
  errors.push(...validateMoney(input.paid, 'paid'))

  return errors
}

export function hasValidationErrors(errors: readonly ShowValidationError[]): boolean {
  return errors.length > 0
}

export function errorsByField(
  errors: readonly ShowValidationError[],
): Partial<Record<ShowValidationField, string>> {
  const result: Partial<Record<ShowValidationField, string>> = {}
  for (const error of errors) {
    if (!result[error.field]) {
      result[error.field] = error.message
    }
  }
  return result
}
