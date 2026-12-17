import type { ShowCardVM } from '@/data/ports/show'
import type { CardBg, CardStyle } from '@/domain/types'
import { parseWallDateTime, splitWallDateTime } from '@/domain/datetime'
import { cardSurfaceStyle, formatWallLabel } from '@/ui/lib/format'

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

export function startDateLabel(card: Pick<ShowCardVM, 'startAt'>): string {
  return formatWallLabel(card.startAt, '时间待定')
}

export function weekdayLabelOfDate(dateKey: string): string {
  const wall = parseWallDateTime(dateKey)
  if (!wall) {
    return ''
  }
  return WEEKDAYS[new Date(wall.year, wall.month - 1, wall.day).getDay()] ?? ''
}

export function relativeDayLabel(dateKey: string): string {
  const wall = parseWallDateTime(dateKey)
  if (!wall) {
    return ''
  }
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const target = new Date(wall.year, wall.month - 1, wall.day)
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  if (diff === 0) {
    return '就是今天'
  }
  if (diff < 0) {
    return `已过去 ${Math.abs(diff)} 天`
  }
  return `还有 ${diff} 天`
}

export function cardContainerClass(style: CardStyle): string[] {
  const classes = ['border']
  if (style === 'emphasis') {
    classes.push('border-2 font-semibold shadow-md')
  }
  if (style === 'faded') {
    classes.push('opacity-60')
  }
  return classes
}

export function cardBorderColor(bg: Pick<CardBg, 'textColor'>, style: CardStyle): string {
  return style === 'emphasis' ? `${bg.textColor}66` : `${bg.textColor}1f`
}

export function cardInlineStyle(
  card: Pick<ShowCardVM, 'bg' | 'cardStyle'>,
): Record<string, string> {
  return {
    ...cardSurfaceStyle(card.bg),
    borderColor: cardBorderColor(card.bg, card.cardStyle),
  }
}

export function locationLabel(card: Pick<ShowCardVM, 'cityLabel' | 'venueLabel'>): string {
  return [card.cityLabel, card.venueLabel].filter(Boolean).join(' · ')
}

export function showTimeLabel(card: Pick<ShowCardVM, 'startAt'>): string {
  const { date, time } = splitWallDateTime(card.startAt)
  if (!date) {
    return '时间待定'
  }
  return time || '全天'
}

export function dateKeyOf(card: Pick<ShowCardVM, 'startAt'>): string {
  return splitWallDateTime(card.startAt).date
}
