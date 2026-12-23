import { describe, expect, it } from 'vitest'

import { gradientEndColor, normalizeHexColor, readableTextColor } from '@/ui/lib/cover-color'

describe('封面取色辅助', () => {
  it('normalizeHexColor 归一化大小写与缺失 #', () => {
    expect(normalizeHexColor(' #AABBCC ')).toBe('#aabbcc')
    expect(normalizeHexColor('AABBCC')).toBe('#aabbcc')
    expect(normalizeHexColor('red')).toBeNull()
  })

  it('readableTextColor 按对比度选择白 / 深色字', () => {
    expect(readableTextColor('#14110e')).toBe('#ffffff')
    expect(readableTextColor('#f5f3f0')).toBe('#1a1a1e')
  })

  it('gradientEndColor 输出合法颜色且深色会提亮，浅色会压暗', () => {
    const darkEnd = gradientEndColor('#14110e')
    const lightEnd = gradientEndColor('#f5f3f0')
    expect(darkEnd).toMatch(/^#[0-9a-f]{6}$/)
    expect(lightEnd).toMatch(/^#[0-9a-f]{6}$/)
    expect(darkEnd).not.toBe('#14110e')
    expect(lightEnd).not.toBe('#f5f3f0')
  })
})
