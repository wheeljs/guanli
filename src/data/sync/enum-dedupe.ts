import { normalizeChipBar, statusChipKey } from '@/domain/chips'
import { normalizeLabel } from '@/domain/labels'
import type { ChipBarItem, EnumField, EnumItem, Show } from '@/domain/types'

/** 首次启动自动种入的字典字段（跨设备同步时可能因各自种入产生同名重复项） */
const SEEDED_ENUM_FIELDS: ReadonlySet<EnumField> = new Set(['showStatus', 'showType', 'channel'])

export interface SeededEnumDedupePlan {
  enums: Record<string, EnumItem>
  removedIds: string[]
  /** 被删除重复项 id → 保留项 id */
  remap: Map<string, string>
}

function compareCanonical(a: EnumItem, b: EnumItem): number {
  if (a.builtin !== b.builtin) {
    return a.builtin ? -1 : 1
  }
  if (a.hidden !== b.hidden) {
    return a.hidden ? 1 : -1
  }
  if (a.updatedAt !== b.updatedAt) {
    return b.updatedAt.localeCompare(a.updatedAt)
  }
  return a.id.localeCompare(b.id)
}

/**
 * 对内置种子字典按「字段 + 归一化名称」去重。
 * 纯函数，不修改入参；相同集合在任意设备上得到相同结果。
 */
export function planSeededEnumDedupe(enums: Record<string, EnumItem>): SeededEnumDedupePlan {
  const groups = new Map<string, EnumItem[]>()
  for (const item of Object.values(enums)) {
    if (!SEEDED_ENUM_FIELDS.has(item.field)) {
      continue
    }
    const key = `${item.field}:${normalizeLabel(item.label)}`
    const group = groups.get(key)
    if (group) {
      group.push(item)
    } else {
      groups.set(key, [item])
    }
  }

  const nextEnums: Record<string, EnumItem> = { ...enums }
  const remap = new Map<string, string>()
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue
    }
    const [canonical, ...duplicates] = [...group].sort(compareCanonical)
    if (!canonical) {
      continue
    }
    for (const duplicate of duplicates) {
      delete nextEnums[duplicate.id]
      remap.set(duplicate.id, canonical.id)
    }
  }

  return { enums: nextEnums, removedIds: Array.from(remap.keys()), remap }
}

/** 将演出对已删除重复字典项的引用改指向保留项；不修改入参 */
export function remapShowSeededEnumRefs<T extends Show>(
  shows: Record<string, T>,
  remap: ReadonlyMap<string, string>,
): Record<string, T> {
  if (remap.size === 0) {
    return shows
  }
  const result: Record<string, T> = {}
  for (const [id, show] of Object.entries(shows)) {
    const statusId = remap.get(show.statusId) ?? show.statusId
    const typeId = remap.get(show.typeId) ?? show.typeId
    const channelId = show.channelId
      ? (remap.get(show.channelId) ?? show.channelId)
      : show.channelId
    if (statusId === show.statusId && typeId === show.typeId && channelId === show.channelId) {
      result[id] = show
    } else {
      result[id] = { ...show, statusId, typeId, channelId }
    }
  }
  return result
}

/** 快捷状态条里引用了被删除重复状态时，改指向保留项并重新规范化 */
export function remapChipBarSeededStatuses(
  items: readonly ChipBarItem[],
  remap: ReadonlyMap<string, string>,
): ChipBarItem[] {
  if (remap.size === 0) {
    return [...items]
  }
  const mapped = items.map((item) => {
    const nextId = item.statusEnumId ? remap.get(item.statusEnumId) : undefined
    if (!nextId) {
      return item
    }
    return { ...item, statusEnumId: nextId, key: statusChipKey(nextId) }
  })
  return normalizeChipBar(mapped)
}
