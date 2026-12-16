import { describe, expect, it } from 'vitest'

import { cardSurfaceStyle, formatIsoDateTime, formatWallLabel, textOrDash } from '@/ui/lib/format'

describe('format 展示辅助', () => {
  it('formatWallLabel 支持完整时间 / 仅日期 / 空值占位', () => {
    expect(formatWallLabel('2026-12-20T19:30')).toBe('2026-12-20 19:30')
    expect(formatWallLabel('2026-12-20')).toBe('2026-12-20')
    expect(formatWallLabel(null)).toBe('时间待定')
    expect(formatWallLabel(null, '—')).toBe('—')
  })

  it('formatIsoDateTime 转本地时间；非法返回占位', () => {
    expect(formatIsoDateTime(null)).toBe('—')
    expect(formatIsoDateTime('not-a-date')).toBe('—')
    expect(formatIsoDateTime('2026-12-16T10:00:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  })

  it('cardSurfaceStyle 生成渐变 / 纯色样式', () => {
    expect(
      cardSurfaceStyle({
        mode: 'gradient',
        start: '#1a1714',
        end: '#2e2620',
        textColor: '#f5f3f0',
      }),
    ).toEqual({
      backgroundImage: 'linear-gradient(135deg, #1a1714, #2e2620)',
      color: '#f5f3f0',
    })
    expect(
      cardSurfaceStyle({ mode: 'solid', start: '#14110e', end: null, textColor: '#ffffff' }),
    ).toEqual({ backgroundColor: '#14110e', color: '#ffffff' })
  })

  it('textOrDash 空串与空白回退占位', () => {
    expect(textOrDash('  ')).toBe('—')
    expect(textOrDash(null, '暂无数据')).toBe('暂无数据')
    expect(textOrDash(' 内容 ')).toBe('内容')
  })
})
