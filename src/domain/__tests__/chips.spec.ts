import { describe, expect, it } from 'vitest'

import {
  FIXED_CHIP_KEYS,
  addStatusChip,
  defaultChipBar,
  moveChip,
  normalizeChipBar,
  removeChip,
  setChipVisible,
  statusChipKey,
  visibleChips,
} from '../chips'
import type { ChipBarItem } from '../types'

describe('chips', () => {
  it('默认快捷状态条：五个固定项按顺序可见', () => {
    const chips = defaultChipBar()
    expect(chips.map((c) => c.key)).toEqual([...FIXED_CHIP_KEYS])
    expect(chips.map((c) => c.kind)).toEqual(['all', 'stage', 'stage', 'stage', 'favorites'])
    expect(chips.every((c) => c.visible && c.statusEnumId === null)).toBe(true)
    expect(chips.map((c) => c.order)).toEqual([0, 1, 2, 3, 4])
  })

  it('normalizeChipBar 补齐缺失固定项、丢弃非法状态项、去重并重排 order', () => {
    const input: ChipBarItem[] = [
      { key: 'favorites', kind: 'favorites', statusEnumId: null, visible: false, order: 0 },
      { key: 'all', kind: 'all', statusEnumId: null, visible: true, order: 5 },
      { key: 'status:s1', kind: 'status', statusEnumId: 's1', visible: true, order: 2 },
      { key: 'status:s1', kind: 'status', statusEnumId: 's1', visible: false, order: 3 },
      { key: 'status:bad', kind: 'status', statusEnumId: null, visible: true, order: 4 },
      { key: 'custom-unknown', kind: 'status', statusEnumId: 's2', visible: true, order: 6 },
    ]
    const normalized = normalizeChipBar(input)
    expect(normalized.map((c) => c.key)).toEqual([
      'favorites',
      'status:s1',
      'all',
      'status:s2',
      'past',
      'upcoming',
      'pending',
    ])
    expect(normalized.map((c) => c.order)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(normalized.find((c) => c.key === 'favorites')?.visible).toBe(false)
    expect(normalized.filter((c) => c.statusEnumId === 's1')).toHaveLength(1)
    expect(normalized.find((c) => c.key === 'past')?.visible).toBe(true)
  })

  it('状态项 key 为 status:<enumId>，重复添加不产生重复项；隐藏后再添加会恢复可见', () => {
    let chips = addStatusChip(defaultChipBar(), 'status-cancelled')
    expect(chips.map((c) => c.key)).toContain(statusChipKey('status-cancelled'))
    const added = chips.find((c) => c.key === statusChipKey('status-cancelled'))
    expect(added).toMatchObject({ kind: 'status', statusEnumId: 'status-cancelled', visible: true })
    expect(chips).toHaveLength(6)

    chips = setChipVisible(chips, statusChipKey('status-cancelled'), false)
    expect(chips.find((c) => c.statusEnumId === 'status-cancelled')?.visible).toBe(false)
    expect(visibleChips(chips).map((c) => c.key)).not.toContain(statusChipKey('status-cancelled'))

    chips = addStatusChip(chips, 'status-cancelled')
    expect(chips).toHaveLength(6)
    expect(chips.find((c) => c.statusEnumId === 'status-cancelled')?.visible).toBe(true)
  })

  it('上移 / 下移与边界', () => {
    const base = defaultChipBar()
    const movedUp = moveChip(base, 'pending', 'up')
    expect(movedUp.map((c) => c.key)).toEqual(['all', 'past', 'pending', 'upcoming', 'favorites'])
    expect(movedUp.map((c) => c.order)).toEqual([0, 1, 2, 3, 4])
    expect(moveChip(base, 'all', 'up').map((c) => c.key)).toEqual(base.map((c) => c.key))
    expect(moveChip(base, 'favorites', 'down').map((c) => c.key)).toEqual(base.map((c) => c.key))
  })

  it('固定项不可移除，状态项可移除', () => {
    const base = defaultChipBar()
    expect(removeChip(base, 'all').map((c) => c.key)).toEqual(base.map((c) => c.key))
    const withStatus = addStatusChip(base, 's1')
    expect(removeChip(withStatus, statusChipKey('s1')).map((c) => c.key)).toEqual(
      base.map((c) => c.key),
    )
  })
})
