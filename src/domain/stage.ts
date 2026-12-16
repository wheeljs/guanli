import {
  addMinutes,
  calendarDaysBetween,
  parseWallDateTime,
  wallToLocalDate,
  localDateKey,
} from './datetime'
import type { ISODate, Show } from './types'

export type Stage = 'past' | 'upcoming' | 'pending'
/** 'none' 表示不归入三栏（已取消 / 已失约且无时间，或已软删除） */
export type StageResult = Stage | 'none'

export const STAGE_LABELS: Record<Stage, string> = {
  past: '已开演',
  upcoming: '待开演',
  pending: '未开售',
}

export type StatusCodeResolver = (statusId: string) => string | null | undefined

export type StageShow = Pick<Show, 'startAt' | 'saleStartAt' | 'statusId' | 'deletedAt'>

/**
 * 阶段判定：优先按时间自动算；时间缺失时用演出状态的内置语义码兜底。
 * - 已软删除 → 'none'
 * - startAt 有时间：now >= startAt → past；否则开售时间在未来 → pending；否则 upcoming
 * - startAt 仅日期：当天算 upcoming（开售时间未到仍 pending），次日起 past
 * - 无 startAt 但有 saleStartAt：now < saleStartAt → pending，否则 upcoming
 * - 都没有：按 statusBuiltinCode 兜底（正常 / 未出票 / 自定义 → upcoming；未开售 → pending；已取消 / 已失约 → none）
 */
export function computeStage(
  show: StageShow,
  now: Date,
  statusBuiltinCode?: string | null,
): StageResult {
  if (show.deletedAt) {
    return 'none'
  }

  const startWall = parseWallDateTime(show.startAt)
  const saleLocal = wallToLocalDate(show.saleStartAt)
  const beforeSale = saleLocal !== null && now.getTime() < saleLocal.getTime()

  if (startWall) {
    if (startWall.hour !== null && startWall.minute !== null) {
      const startLocal = wallToLocalDate(show.startAt)
      if (startLocal && now.getTime() >= startLocal.getTime()) {
        return 'past'
      }
      return beforeSale ? 'pending' : 'upcoming'
    }
    // 仅日期
    const startDateKey = localDateKey(new Date(startWall.year, startWall.month - 1, startWall.day))
    const todayKey = localDateKey(now)
    if (todayKey > startDateKey) {
      return 'past'
    }
    if (todayKey === startDateKey) {
      return beforeSale ? 'pending' : 'upcoming'
    }
    return beforeSale ? 'pending' : 'upcoming'
  }

  if (saleLocal !== null) {
    return beforeSale ? 'pending' : 'upcoming'
  }

  switch (statusBuiltinCode) {
    case 'status.notOnSale':
      return 'pending'
    case 'status.cancelled':
    case 'status.missed':
      return 'none'
    case 'status.normal':
    case 'status.notIssued':
    default:
      return 'upcoming'
  }
}

/** 已过去天数（按本地日历日差，当天为 0；未来日期返回 0）；无有效 startAt 返回 null */
export function daysSinceStart(show: Pick<Show, 'startAt'>, now: Date): number | null {
  const diff = calendarDaysBetween(show.startAt, now)
  if (diff === null) {
    return null
  }
  return Math.max(0, diff)
}

export interface EndAtResolution {
  at: ISODate
  /** true = 由 startAt + durationMin 自动计算，未写回 endAt */
  derived: boolean
}

/**
 * 结束时间解析：
 * 1. 手填 endAt 优先；
 * 2. 否则 startAt 含完整时间且 durationMin > 0 → startAt + 时长（标注自动计算）；
 * 3. 否则为空。
 */
export function resolveEndAt(
  show: Pick<Show, 'startAt' | 'endAt' | 'durationMin'>,
): EndAtResolution | null {
  if (show.endAt) {
    return { at: show.endAt, derived: false }
  }
  const duration = show.durationMin
  if (duration !== null && Number.isInteger(duration) && duration > 0) {
    const computed = addMinutes(show.startAt, duration)
    if (computed) {
      return { at: computed, derived: true }
    }
  }
  return null
}

/** 由开始、结束时间推算时长（分钟，向下取整）；任一缺失或非法返回 null */
export function deriveDurationMin(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
): number | null {
  const start = wallToLocalDate(startAt)
  const end = wallToLocalDate(endAt)
  if (!start || !end) {
    return null
  }
  const diffMs = end.getTime() - start.getTime()
  if (diffMs <= 0) {
    return null
  }
  return Math.round(diffMs / 60_000)
}

/** 已发生演出按时间倒序（最近在前），未发生按时间正序；时间缺失排最后 */
function compareStartAt(a: Show, b: Show, direction: 'asc' | 'desc'): number {
  const aTime = wallToLocalDate(a.startAt)?.getTime() ?? null
  const bTime = wallToLocalDate(b.startAt)?.getTime() ?? null
  if (aTime === null && bTime === null) {
    return tieBreak(a, b)
  }
  if (aTime === null) {
    return 1
  }
  if (bTime === null) {
    return -1
  }
  if (aTime !== bTime) {
    return direction === 'desc' ? bTime - aTime : aTime - bTime
  }
  return tieBreak(a, b)
}

function tieBreak(a: Show, b: Show): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
}

/** 按阶段规则排序：past 倒序，upcoming / pending 正序 */
export function sortShowsForStage(shows: readonly Show[], stage: Stage): Show[] {
  const direction = stage === 'past' ? 'desc' : 'asc'
  return shows.slice().sort((a, b) => compareStartAt(a, b, direction))
}

export interface StageGroup {
  stage: Stage
  shows: Show[]
}

/** 分组展示顺序：已开演 → 待开演 → 未开售（与设计稿一致） */
export const STAGE_GROUP_ORDER: readonly Stage[] = ['past', 'upcoming', 'pending']

/**
 * 把演出按阶段分组并排好序；跳过已软删除与 'none'。
 * `statusCodeOf` 将 statusId 转为内置语义码（仅无时间时兜底用）。
 */
export function groupShowsByStage(
  shows: readonly Show[],
  now: Date,
  statusCodeOf: StatusCodeResolver = () => null,
): StageGroup[] {
  const buckets = new Map<Stage, Show[]>()
  for (const show of shows) {
    const stage = computeStage(show, now, statusCodeOf(show.statusId))
    if (stage === 'none') {
      continue
    }
    const bucket = buckets.get(stage)
    if (bucket) {
      bucket.push(show)
    } else {
      buckets.set(stage, [show])
    }
  }
  const groups: StageGroup[] = []
  for (const stage of STAGE_GROUP_ORDER) {
    const bucket = buckets.get(stage)
    if (bucket && bucket.length > 0) {
      groups.push({ stage, shows: sortShowsForStage(bucket, stage) })
    }
  }
  return groups
}
