import { splitWallDateTime } from '@/domain/datetime'
import type { CardBg } from '@/domain/types'

/** 墙上时间展示：'YYYY-MM-DD HH:mm' 或 'YYYY-MM-DD'；空值返回占位文案 */
export function formatWallLabel(value: string | null | undefined, empty = '时间待定'): string {
  if (!value) {
    return empty
  }
  const { date, time } = splitWallDateTime(value)
  if (!date) {
    return value
  }
  return time ? `${date} ${time}` : date
}

/** ISO 时间戳（createdAt / deletedAt 等）→ 本地 'YYYY-MM-DD HH:mm' */
export function formatIsoDateTime(iso: string | null | undefined, empty = '—'): string {
  if (!iso) {
    return empty
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return empty
  }
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n))
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 卡片背景：纯色 / 渐变 → 内联样式对象 */
export function cardSurfaceStyle(
  bg: Pick<CardBg, 'mode' | 'start' | 'end' | 'textColor'>,
): Record<string, string> {
  if (bg.mode === 'gradient' && bg.end) {
    return {
      backgroundImage: `linear-gradient(135deg, ${bg.start}, ${bg.end})`,
      color: bg.textColor,
    }
  }
  return {
    backgroundColor: bg.mode === 'solid' ? bg.start : (bg.end ?? bg.start),
    color: bg.textColor,
  }
}

/** 可选文本展示：空串 / null → 占位符 */
export function textOrDash(value: string | null | undefined, dash = '—'): string {
  const text = (value ?? '').trim()
  return text || dash
}

/** 把本地时间戳（毫秒）格式化为 HH:mm 之外不需要；保留给未来统计用 */
export function formatDateKeyFromWall(value: string | null | undefined): string {
  return splitWallDateTime(value).date
}
