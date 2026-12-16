import { describe, expect, it } from 'vitest'

import {
  addMinutes,
  calendarDaysBetween,
  formatWallDate,
  formatWallDateTime,
  joinWallDateTime,
  localDateKey,
  parseWallDateTime,
  splitWallDateTime,
  wallToLocalDate,
  wallYear,
} from '../datetime'

describe('datetime', () => {
  describe('parseWallDateTime', () => {
    it('解析仅日期与完整时间', () => {
      expect(parseWallDateTime('2026-12-20')).toEqual({
        year: 2026,
        month: 12,
        day: 20,
        hour: null,
        minute: null,
      })
      expect(parseWallDateTime('2026-12-20T19:30')).toEqual({
        year: 2026,
        month: 12,
        day: 20,
        hour: 19,
        minute: 30,
      })
    })

    it('非法格式或不存在日期返回 null', () => {
      expect(parseWallDateTime(null)).toBeNull()
      expect(parseWallDateTime(undefined)).toBeNull()
      expect(parseWallDateTime('')).toBeNull()
      expect(parseWallDateTime('2026/12/20')).toBeNull()
      expect(parseWallDateTime('2026-02-30')).toBeNull()
      expect(parseWallDateTime('2026-13-01')).toBeNull()
      expect(parseWallDateTime('2026-12-20T24:00')).toBeNull()
      expect(parseWallDateTime('2026-12-20T19:60')).toBeNull()
      expect(parseWallDateTime('2026-12-20T19:30:00')).toBeNull()
    })
  })

  describe('splitWallDateTime / joinWallDateTime', () => {
    it('拆分日期与时间', () => {
      expect(splitWallDateTime('2026-12-20T19:30')).toEqual({ date: '2026-12-20', time: '19:30' })
      expect(splitWallDateTime('2026-12-20')).toEqual({ date: '2026-12-20', time: '' })
      expect(splitWallDateTime(null)).toEqual({ date: '', time: '' })
      expect(splitWallDateTime('bad')).toEqual({ date: '', time: '' })
    })

    it('拼回墙上时间：无时间只留日期，无日期返回 null', () => {
      expect(joinWallDateTime('2026-12-20', '19:30')).toBe('2026-12-20T19:30')
      expect(joinWallDateTime('2026-12-20', '')).toBe('2026-12-20')
      expect(joinWallDateTime('', '19:30')).toBeNull()
      expect(joinWallDateTime('2026-02-30', '')).toBeNull()
      expect(joinWallDateTime('2026-12-20', '25:00')).toBeNull()
    })
  })

  describe('wallToLocalDate', () => {
    it('按本地时区构造 Date，仅日期取当天 00:00', () => {
      const dateOnly = wallToLocalDate('2026-12-20')
      expect(dateOnly?.getFullYear()).toBe(2026)
      expect(dateOnly?.getMonth()).toBe(11)
      expect(dateOnly?.getDate()).toBe(20)
      expect(dateOnly?.getHours()).toBe(0)
      expect(dateOnly?.getMinutes()).toBe(0)

      const full = wallToLocalDate('2026-12-20T19:30')
      expect(full?.getHours()).toBe(19)
      expect(full?.getMinutes()).toBe(30)
      expect(wallToLocalDate('bad')).toBeNull()
    })
  })

  describe('format', () => {
    it('格式化为墙上时间与日期', () => {
      const d = new Date(2026, 11, 20, 9, 5)
      expect(formatWallDate(d)).toBe('2026-12-20')
      expect(formatWallDateTime(d)).toBe('2026-12-20T09:05')
      expect(localDateKey(d)).toBe('2026-12-20')
      expect(wallYear('2026-12-20T09:05')).toBe(2026)
      expect(wallYear(null)).toBeNull()
    })
  })

  describe('addMinutes', () => {
    it('完整时间加分钟，跨日自动进位', () => {
      expect(addMinutes('2026-12-20T19:30', 90)).toBe('2026-12-20T21:00')
      expect(addMinutes('2026-12-20T23:30', 90)).toBe('2026-12-21T01:00')
      expect(addMinutes('2026-12-31T23:00', 61)).toBe('2027-01-01T00:01')
    })

    it('仅日期或非法输入返回 null', () => {
      expect(addMinutes('2026-12-20', 60)).toBeNull()
      expect(addMinutes(null, 60)).toBeNull()
      expect(addMinutes('bad', 60)).toBeNull()
    })
  })

  describe('calendarDaysBetween', () => {
    it('按本地日历日计算天数差', () => {
      expect(calendarDaysBetween('2026-12-10', new Date(2026, 11, 16, 10, 0))).toBe(6)
      expect(calendarDaysBetween('2026-12-16', new Date(2026, 11, 16, 23, 59))).toBe(0)
      expect(calendarDaysBetween('2026-12-20', new Date(2026, 11, 16))).toBe(-4)
      expect(calendarDaysBetween('2026-12-16T19:30', new Date(2026, 11, 16, 0, 1))).toBe(0)
      expect(calendarDaysBetween('bad', new Date())).toBeNull()
    })
  })
})
