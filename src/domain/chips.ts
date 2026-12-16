import type { ChipBarItem } from './types'

export const FIXED_CHIP_KEYS = ['all', 'past', 'upcoming', 'pending', 'favorites'] as const
export type FixedChipKey = (typeof FIXED_CHIP_KEYS)[number]

const FIXED_CHIP_DEFS: readonly { key: FixedChipKey; kind: ChipBarItem['kind'] }[] = [
  { key: 'all', kind: 'all' },
  { key: 'past', kind: 'stage' },
  { key: 'upcoming', kind: 'stage' },
  { key: 'pending', kind: 'stage' },
  { key: 'favorites', kind: 'favorites' },
]

export function statusChipKey(statusEnumId: string): string {
  return `status:${statusEnumId}`
}

/** 默认快捷状态条：全部 / 已开演 / 待开演 / 未开售 / 收藏夹 */
export function defaultChipBar(): ChipBarItem[] {
  return FIXED_CHIP_DEFS.map((def, index) => ({
    key: def.key,
    kind: def.kind,
    statusEnumId: null,
    visible: true,
    order: index,
  }))
}

function isFixedKey(key: string): key is FixedChipKey {
  return (FIXED_CHIP_KEYS as readonly string[]).includes(key)
}

/**
 * 规范化快捷状态条：
 * - 补齐缺失的固定项（默认可见，排末尾）
 * - 丢弃无 statusEnumId 的状态项、按 statusEnumId 去重
 * - 按 order 排序并重排为 0..n-1
 */
export function normalizeChipBar(items: readonly ChipBarItem[]): ChipBarItem[] {
  const fixed: ChipBarItem[] = []
  const seenFixed = new Set<FixedChipKey>()
  const statusItems: ChipBarItem[] = []
  const seenStatus = new Set<string>()
  let fallbackOrder = items.reduce((max, item) => Math.max(max, item.order), -1) + 1

  for (const item of items) {
    if (isFixedKey(item.key)) {
      if (seenFixed.has(item.key)) {
        continue
      }
      const def = FIXED_CHIP_DEFS.find((d) => d.key === item.key)
      if (!def) {
        continue
      }
      seenFixed.add(item.key)
      fixed.push({
        key: def.key,
        kind: def.kind,
        statusEnumId: null,
        visible: Boolean(item.visible),
        order: Number.isFinite(item.order) ? item.order : fallbackOrder++,
      })
      continue
    }
    if (item.kind !== 'status' || !item.statusEnumId) {
      continue
    }
    if (seenStatus.has(item.statusEnumId)) {
      continue
    }
    seenStatus.add(item.statusEnumId)
    statusItems.push({
      key: statusChipKey(item.statusEnumId),
      kind: 'status',
      statusEnumId: item.statusEnumId,
      visible: Boolean(item.visible),
      order: Number.isFinite(item.order) ? item.order : fallbackOrder++,
    })
  }

  for (const def of FIXED_CHIP_DEFS) {
    if (seenFixed.has(def.key)) {
      continue
    }
    fixed.push({
      key: def.key,
      kind: def.kind,
      statusEnumId: null,
      visible: true,
      order: fallbackOrder++,
    })
  }

  // 固定项在前（保持固定顺序 too 由 order 决定，但缺失项补在末尾），按 order 稳定排序
  const all = [...fixed, ...statusItems]
  return all
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.order - b.item.order || a.index - b.index)
    .map(({ item }, order) => ({ ...item, order }))
}

export function visibleChips(items: readonly ChipBarItem[]): ChipBarItem[] {
  return normalizeChipBar(items).filter((item) => item.visible)
}

export function setChipVisible(
  items: readonly ChipBarItem[],
  key: string,
  visible: boolean,
): ChipBarItem[] {
  return normalizeChipBar(items.map((item) => (item.key === key ? { ...item, visible } : item)))
}

export function moveChip(
  items: readonly ChipBarItem[],
  key: string,
  direction: 'up' | 'down',
): ChipBarItem[] {
  const list = normalizeChipBar(items)
  const index = list.findIndex((item) => item.key === key)
  if (index < 0) {
    return list
  }
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= list.length) {
    return list
  }
  const next = list.slice()
  const a = next[index]
  const b = next[target]
  if (!a || !b) {
    return list
  }
  next[index] = b
  next[target] = a
  return next.map((item, order) => ({ ...item, order }))
}

/** 添加某演出状态为 chip；已存在时仅确保可见 */
export function addStatusChip(items: readonly ChipBarItem[], statusEnumId: string): ChipBarItem[] {
  const base = normalizeChipBar(items)
  const existing = base.find((item) => item.kind === 'status' && item.statusEnumId === statusEnumId)
  if (existing) {
    return setChipVisible(base, existing.key, true)
  }
  const order = base.reduce((max, item) => Math.max(max, item.order), -1) + 1
  return normalizeChipBar([
    ...base,
    {
      key: statusChipKey(statusEnumId),
      kind: 'status',
      statusEnumId,
      visible: true,
      order,
    },
  ])
}

/** 移除状态 chip（固定项不可移除，传入固定项 key 时原样返回） */
export function removeChip(items: readonly ChipBarItem[], key: string): ChipBarItem[] {
  if (isFixedKey(key)) {
    return normalizeChipBar(items)
  }
  return normalizeChipBar(items.filter((item) => item.key !== key))
}
