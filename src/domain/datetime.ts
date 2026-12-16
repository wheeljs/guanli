import type { ISODate } from './types'

export interface WallDateTime {
  year: number
  month: number
  day: number
  /** 日期型（无时间）时为 null */
  hour: number | null
  minute: number | null
}

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/

/** 解析本地墙上时间；格式非法或日期不存在返回 null */
export function parseWallDateTime(value: string | null | undefined): WallDateTime | null {
  if (!value) {
    return null
  }
  const match = WALL_RE.exec(value)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] === undefined ? null : Number(match[4])
  const minute = match[5] === undefined ? null : Number(match[5])
  if (hour !== null && (hour > 23 || minute === null || minute > 59)) {
    return null
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }
  const check = new Date(year, month - 1, day)
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
    return null
  }
  return { year, month, day, hour, minute }
}

export function hasTimePart(wall: WallDateTime): boolean {
  return wall.hour !== null && wall.minute !== null
}

/** 墙上时间 → 设备本地 Date；仅日期按当天 00:00 处理 */
export function wallToLocalDate(value: string | null | undefined): Date | null {
  const wall = parseWallDateTime(value)
  if (!wall) {
    return null
  }
  return new Date(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0, 0, 0)
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** 本地 Date → 'YYYY-MM-DDTHH:mm' */
export function formatWallDateTime(date: Date): ISODate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/** 本地 Date → 'YYYY-MM-DD' */
export function formatWallDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** 拆成日期串与时间串，供日期 / 时间两个原生控件分别绑定；非法输入返回空串 */
export function splitWallDateTime(value: string | null | undefined): {
  date: string
  time: string
} {
  const wall = parseWallDateTime(value)
  if (!wall) {
    return { date: '', time: '' }
  }
  const date = `${wall.year}-${pad2(wall.month)}-${pad2(wall.day)}`
  const time = hasTimePart(wall) ? `${pad2(wall.hour ?? 0)}:${pad2(wall.minute ?? 0)}` : ''
  return { date, time }
}

/** 由日期串与时间串拼回墙上时间；日期为空返回 null，时间为空则只保留日期 */
export function joinWallDateTime(date: string, time: string): ISODate | null {
  const datePart = date.trim()
  if (!datePart) {
    return null
  }
  const timePart = time.trim()
  const combined = timePart ? `${datePart}T${timePart}` : datePart
  return parseWallDateTime(combined) ? combined : null
}

/** 本地日历日 'YYYY-MM-DD' */
export function localDateKey(date: Date): string {
  return formatWallDate(date)
}

/** 仅完整时间（含 HH:mm）才能加分钟；返回新的墙上时间，跨日自动进位 */
export function addMinutes(value: string | null | undefined, minutes: number): ISODate | null {
  const wall = parseWallDateTime(value)
  if (!wall || !hasTimePart(wall) || !Number.isFinite(minutes)) {
    return null
  }
  const base = new Date(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0, 0, 0)
  const next = new Date(base.getTime() + Math.round(minutes) * 60_000)
  return formatWallDateTime(next)
}

/** 两个墙上时间之间的本地日历天数差（to - from）；仅取日期部分，非法输入返回 null */
export function calendarDaysBetween(from: string | null | undefined, to: Date): number | null {
  const wall = parseWallDateTime(from)
  if (!wall) {
    return null
  }
  const fromUtc = Date.UTC(wall.year, wall.month - 1, wall.day)
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((toUtc - fromUtc) / 86_400_000)
}

/** 从墙上时间取年份；非法返回 null */
export function wallYear(value: string | null | undefined): number | null {
  const wall = parseWallDateTime(value)
  return wall ? wall.year : null
}
