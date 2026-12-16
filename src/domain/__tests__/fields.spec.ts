import { describe, expect, it } from 'vitest'

import {
  SHOW_FIELD_DEFS,
  SHOW_FIELD_LABELS,
  defaultFieldConfig,
  isFieldVisible,
  isRequiredField,
  moveField,
  normalizeFieldConfig,
  resetFieldConfig,
  toggleField,
  visibleFields,
  type ShowFieldKey,
} from '../fields'
import type { ShowFieldSetting } from '../types'

describe('fields', () => {
  it('字段定义：28 个字段、key 唯一、按分组包含核心字段', () => {
    expect(SHOW_FIELD_DEFS).toHaveLength(28)
    const keys = SHOW_FIELD_DEFS.map((d) => d.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain('title')
    expect(keys).toContain('seatMap')
    expect(keys).toContain('calendarSync')
    expect(Object.keys(SHOW_FIELD_LABELS)).toHaveLength(28)
    expect(SHOW_FIELD_LABELS.title).toBe('演出名称')
  })

  it('必填字段：名称、演出时间、城市、场馆、类型不可隐藏', () => {
    const required = SHOW_FIELD_DEFS.filter((d) => d.required).map((d) => d.key)
    expect(required).toEqual(['title', 'startAt', 'city', 'venue', 'type'])
    expect(isRequiredField('title')).toBe(true)
    expect(isRequiredField('notes')).toBe(false)
  })

  it('默认配置：全部可见、顺序连续', () => {
    const config = defaultFieldConfig()
    expect(config).toHaveLength(28)
    expect(config.every((c) => c.visible)).toBe(true)
    expect(config.map((c) => c.order)).toEqual(config.map((_, i) => i))
    expect(config.map((c) => c.key)).toEqual(SHOW_FIELD_DEFS.map((d) => d.key))
  })

  it('切换显示：普通字段可隐藏，必填字段忽略', () => {
    const base = defaultFieldConfig()
    const hidden = toggleField(base, 'notes', false)
    expect(isFieldVisible(hidden, 'notes')).toBe(false)
    expect(visibleFields(hidden)).not.toContain('notes')

    const attempt = toggleField(base, 'title', false)
    expect(isFieldVisible(attempt, 'title')).toBe(true)
    expect(attempt).toEqual(base)
  })

  it('上移 / 下移字段并重排 order，边界不变', () => {
    const base = defaultFieldConfig()
    const moved = moveField(base, 'theme', 'up')
    expect(moved.findIndex((c) => c.key === 'theme')).toBe(3)
    expect(moved.map((c) => c.order)).toEqual(moved.map((_, i) => i))
    expect(moveField(base, 'cover', 'up')).toEqual(base)
    expect(moveField(base, 'seatMap', 'down')).toEqual(base)
    expect(
      moveField(base, 'cover', 'down')
        .map((c) => c.key)
        .slice(0, 2),
    ).toEqual(['title', 'cover'])
  })

  it('normalize：补齐缺失字段到末尾、丢弃未知 key、强制必填可见、压缩 order', () => {
    const partial: ShowFieldSetting[] = [
      { key: 'title', visible: false, order: 10 },
      { key: 'notes', visible: false, order: 0 },
      { key: 'notes', visible: true, order: 5 }, // 重复项丢弃（保留先出现的）
      { key: 'ghost' as ShowFieldKey, visible: true, order: 1 },
    ]
    const normalized = normalizeFieldConfig(partial)
    expect(normalized).toHaveLength(28)
    expect(normalized[0]).toEqual({ key: 'notes', visible: false, order: 0 })
    expect(normalized[1]).toEqual({ key: 'title', visible: true, order: 1 })
    expect(normalized.map((c) => c.order)).toEqual(normalized.map((_, i) => i))
    const tailKeys = normalized.slice(2).map((c) => c.key)
    const defsWithoutNotesTitle = SHOW_FIELD_DEFS.map((d) => d.key).filter(
      (k) => k !== 'notes' && k !== 'title',
    )
    expect(tailKeys).toEqual(defsWithoutNotesTitle)
    expect(normalized.find((c) => c.key === 'title')?.visible).toBe(true)
    expect(normalized.some((c) => (c.key as string) === 'ghost')).toBe(false)
  })

  it('isFieldVisible：配置缺失的字段默认可见；resetFieldConfig 回到默认', () => {
    expect(isFieldVisible([], 'notes')).toBe(true)
    expect(isFieldVisible([], 'title')).toBe(true)
    expect(resetFieldConfig()).toEqual(defaultFieldConfig())
  })
})
