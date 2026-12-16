import { DEFAULT_CARD_BG, DEFAULT_CARD_STYLE } from '@/domain/constants'
import { joinWallDateTime, splitWallDateTime } from '@/domain/datetime'
import { emptySetlist, normalizeSetlist } from '@/domain/setlist'
import { validateShow, type ShowValidationError } from '@/domain/validation'
import type { ShowFieldKey } from '@/domain/fields'
import type { ShowPatch, ShowInput } from '@/data/ports/show'
import type {
  CardBg,
  CardStyle,
  CurrencyCode,
  ISODate,
  MediaRef,
  Money,
  Setlist,
  Show,
} from '@/domain/types'

/**
 * 新建 / 编辑页的表单状态（全部可序列化）。
 * 与 Show 的差异：可空文本在表单里用 '' 表示；时长用字符串文本框承载（durationText）。
 */
export interface ShowFormState {
  title: string
  cover: MediaRef | null
  seatMap: MediaRef | null
  artistIds: string[]
  guestIds: string[]
  themeId: string | null
  saleStartAt: ISODate | null
  startAt: ISODate | null
  endAt: ISODate | null
  durationText: string
  cityId: string
  venueId: string
  typeId: string
  statusId: string
  memorialText: string
  tagIds: string[]
  channelId: string | null
  price: Money | null
  paid: Money | null
  seat: string
  ratingHalfStars: number | null
  weather: string
  oneLiner: string
  notes: string
  feeling: string
  cardStyle: CardStyle
  bg: CardBg
  favoritedAt: string | null
  sourceShowId: string | null
  setlist: Setlist
}

export interface ShowFormDefaults {
  normalStatusId: string
  currency: CurrencyCode
}

export function createEmptyShowForm(defaults: ShowFormDefaults): ShowFormState {
  return {
    title: '',
    cover: null,
    seatMap: null,
    artistIds: [],
    guestIds: [],
    themeId: null,
    saleStartAt: null,
    startAt: null,
    endAt: null,
    durationText: '',
    cityId: '',
    venueId: '',
    typeId: '',
    statusId: defaults.normalStatusId,
    memorialText: '',
    tagIds: [],
    channelId: null,
    price: null,
    paid: null,
    seat: '',
    ratingHalfStars: null,
    weather: '',
    oneLiner: '',
    notes: '',
    feeling: '',
    cardStyle: DEFAULT_CARD_STYLE,
    bg: { ...DEFAULT_CARD_BG },
    favoritedAt: null,
    sourceShowId: null,
    setlist: emptySetlist(),
  }
}

export function showToForm(show: Show): ShowFormState {
  return {
    title: show.title,
    cover: show.cover ? { ...show.cover } : null,
    seatMap: show.seatMap ? { ...show.seatMap } : null,
    artistIds: show.artistIds.slice(),
    guestIds: show.guestIds.slice(),
    themeId: show.themeId,
    saleStartAt: show.saleStartAt,
    startAt: show.startAt,
    endAt: show.endAt,
    durationText: show.durationMin === null ? '' : String(show.durationMin),
    cityId: show.cityId,
    venueId: show.venueId,
    typeId: show.typeId,
    statusId: show.statusId,
    memorialText: show.memorialText ?? '',
    tagIds: show.tagIds.slice(),
    channelId: show.channelId,
    price: show.price ? { ...show.price } : null,
    paid: show.paid ? { ...show.paid } : null,
    seat: show.seat ?? '',
    ratingHalfStars: show.ratingHalfStars,
    weather: show.weather ?? '',
    oneLiner: show.oneLiner ?? '',
    notes: show.notes ?? '',
    feeling: show.feeling ?? '',
    cardStyle: show.cardStyle,
    bg: { ...show.bg },
    favoritedAt: show.favoritedAt,
    sourceShowId: show.sourceShowId,
    setlist: normalizeSetlist(show.setlist),
  }
}

export interface ParsedDuration {
  value: number | null
  error: string | null
}

/** 时长文本解析：空 → null；正整数（>0）→ 数字；其余 → 报错 */
export function parseDurationText(text: string): ParsedDuration {
  const trimmed = text.trim()
  if (!trimmed) {
    return { value: null, error: null }
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: '时长需为正整数（分钟）' }
  }
  const value = Number(trimmed)
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { value: null, error: '时长需为正整数（分钟）' }
  }
  return { value, error: null }
}

export function normalizeOptionalText(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/** 修改墙上时间的日期或时间部分；日期为空 → 整项为 null；时间为空 → 仅保留日期 */
export function setDateTimePart(
  current: ISODate | null,
  part: 'date' | 'time',
  value: string,
): ISODate | null {
  const { date, time } = splitWallDateTime(current)
  if (part === 'date') {
    return joinWallDateTime(value, time)
  }
  return joinWallDateTime(date, value)
}

export type ShowFormErrors = Partial<Record<ShowFieldKey, string>>

/** 校验并返回按字段归并的错误；含时长文本的格式错误 */
export function validateShowForm(form: ShowFormState): ShowFormErrors {
  const duration = parseDurationText(form.durationText)
  const errors = validateShow({
    title: form.title,
    startAt: form.startAt,
    endAt: form.endAt,
    durationMin: duration.value,
    cityId: form.cityId,
    venueId: form.venueId,
    typeId: form.typeId,
    price: form.price,
    paid: form.paid,
    ratingHalfStars: form.ratingHalfStars,
  })
  const result: ShowFormErrors = {}
  const push = (error: ShowValidationError): void => {
    if (!result[error.field]) {
      result[error.field] = error.message
    }
  }
  for (const error of errors) {
    push(error)
  }
  if (duration.error && !result.durationMin) {
    result.durationMin = duration.error
  }
  return result
}

/** 表单 → 新建入参（裁剪文本、空串转 null、解析时长） */
export function formToInput(form: ShowFormState): ShowInput {
  const duration = parseDurationText(form.durationText)
  return {
    title: form.title.trim(),
    cover: form.cover,
    seatMap: form.seatMap,
    artistIds: form.artistIds.slice(),
    guestIds: form.guestIds.slice(),
    themeId: form.themeId,
    saleStartAt: form.saleStartAt,
    startAt: form.startAt,
    endAt: form.endAt,
    durationMin: duration.value,
    cityId: form.cityId,
    venueId: form.venueId,
    typeId: form.typeId,
    statusId: form.statusId,
    memorialText: normalizeOptionalText(form.memorialText),
    tagIds: form.tagIds.slice(),
    channelId: form.channelId,
    price: form.price,
    paid: form.paid,
    seat: normalizeOptionalText(form.seat),
    ratingHalfStars: form.ratingHalfStars,
    weather: normalizeOptionalText(form.weather),
    oneLiner: normalizeOptionalText(form.oneLiner),
    notes: normalizeOptionalText(form.notes),
    feeling: normalizeOptionalText(form.feeling),
    cardStyle: form.cardStyle,
    bg: { ...form.bg },
    favoritedAt: form.favoritedAt,
    sourceShowId: form.sourceShowId,
    setlist: normalizeSetlist(form.setlist),
  }
}

/** 表单 → 更新补丁（与 formToInput 同口径，不含 id/时间戳） */
export function formToPatch(form: ShowFormState): ShowPatch {
  const input = formToInput(form)
  return {
    ...input,
    artistIds: input.artistIds ?? [],
    guestIds: input.guestIds ?? [],
    tagIds: input.tagIds ?? [],
    cover: input.cover ?? null,
    seatMap: input.seatMap ?? null,
    themeId: input.themeId ?? null,
    saleStartAt: input.saleStartAt ?? null,
    startAt: input.startAt ?? null,
    endAt: input.endAt ?? null,
    durationMin: input.durationMin ?? null,
    memorialText: input.memorialText ?? null,
    channelId: input.channelId ?? null,
    price: input.price ?? null,
    paid: input.paid ?? null,
    seat: input.seat ?? null,
    ratingHalfStars: input.ratingHalfStars ?? null,
    weather: input.weather ?? null,
    oneLiner: input.oneLiner ?? null,
    notes: input.notes ?? null,
    feeling: input.feeling ?? null,
    cardStyle: input.cardStyle ?? DEFAULT_CARD_STYLE,
    bg: input.bg ?? { ...DEFAULT_CARD_BG },
    favoritedAt: input.favoritedAt ?? null,
    sourceShowId: input.sourceShowId ?? null,
    setlist: input.setlist ?? emptySetlist(),
  }
}
