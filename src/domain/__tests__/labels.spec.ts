import { describe, expect, it } from 'vitest'

import {
  ENUM_LABEL_MAX_LENGTH,
  BUILTIN_CHANNELS,
  BUILTIN_SHOW_TYPES,
  BUILTIN_STATUSES,
  DEFAULT_STATUS_CODE,
  builtinEnumSeeds,
} from '../constants'
import { isValidLabelLength, normalizeLabel } from '../labels'

describe('labels', () => {
  it('trim、全半角统一、压缩空白', () => {
    expect(normalizeLabel('  大麦  ')).toBe('大麦')
    expect(normalizeLabel('ＬｉｖｅＨｏｕｓｅ')).toBe('LiveHouse')
    expect(normalizeLabel('Live   House')).toBe('Live House')
    expect(normalizeLabel('\t演唱会\n')).toBe('演唱会')
    expect(normalizeLabel('   ')).toBe('')
    // 中文全角标点保留原样，仅统一全角字母数字与空白
    expect(normalizeLabel('李健（歌手）')).toBe('李健（歌手）')
    expect(normalizeLabel('大麦　票务')).toBe('大麦 票务')
  })

  it('长度校验：非空且不超过上限', () => {
    expect(isValidLabelLength('')).toBe(false)
    expect(isValidLabelLength('演')).toBe(true)
    expect(isValidLabelLength('a'.repeat(ENUM_LABEL_MAX_LENGTH))).toBe(true)
    expect(isValidLabelLength('a'.repeat(ENUM_LABEL_MAX_LENGTH + 1))).toBe(false)
  })
})

describe('内置种子常量', () => {
  it('内置状态 5 个且带语义码，默认正常', () => {
    expect(BUILTIN_STATUSES.map((s) => s.code)).toEqual([
      'status.normal',
      'status.notOnSale',
      'status.notIssued',
      'status.cancelled',
      'status.missed',
    ])
    expect(DEFAULT_STATUS_CODE).toBe('status.normal')
    expect(BUILTIN_STATUSES.find((s) => s.code === DEFAULT_STATUS_CODE)?.label).toBe('正常')
  })

  it('演出类型 11 项、渠道 10 项', () => {
    expect(BUILTIN_SHOW_TYPES).toHaveLength(11)
    expect(BUILTIN_SHOW_TYPES).toContain('LiveHouse')
    expect(BUILTIN_SHOW_TYPES).toContain('演唱会')
    expect(BUILTIN_CHANNELS).toHaveLength(10)
    expect(BUILTIN_CHANNELS[0]).toBe('大麦')
    expect(BUILTIN_CHANNELS).toContain('Ticketmaster')
  })

  it('builtinEnumSeeds 字段与数量正确且无重复 label', () => {
    const seeds = builtinEnumSeeds()
    expect(seeds).toHaveLength(26)
    expect(new Set(seeds.map((s) => `${s.field}:${s.label}`)).size).toBe(seeds.length)
    expect(seeds.filter((s) => s.field === 'showStatus')).toHaveLength(5)
    expect(seeds.filter((s) => s.field === 'showType')).toHaveLength(11)
    expect(seeds.filter((s) => s.field === 'channel')).toHaveLength(10)
    expect(seeds.every((s) => s.builtin)).toBe(true)
    expect(seeds.find((s) => s.field === 'showType')?.builtinCode).toBe('type.preset')
    expect(seeds.find((s) => s.field === 'channel')?.builtinCode).toBe('channel.preset')
  })
})
