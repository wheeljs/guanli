import { planSeededEnumDedupe, remapShowSeededEnumRefs } from './enum-dedupe'
import type { Artist, EnumItem, MediaMeta, Show } from '@/domain/types'

export interface SnapshotCollections {
  shows: Record<string, Show>
  artists: Record<string, Artist>
  enums: Record<string, EnumItem>
  media: Record<string, MediaMeta>
  tombstones: Record<string, string>
}

export interface MergeSide extends SnapshotCollections {
  /** 该侧快照的生成设备；updatedAt 平局时用于确定性裁决 */
  deviceId: string
}

function mergeTombstones(
  local: Record<string, string>,
  remote: Record<string, string>,
): Record<string, string> {
  const merged: Record<string, string> = { ...local }
  for (const [id, purgedAt] of Object.entries(remote)) {
    const existing = merged[id]
    if (!existing || purgedAt > existing) {
      merged[id] = purgedAt
    }
  }
  return merged
}

/**
 * 记录级 LWW 合并：
 * - 同 id 取 updatedAt 较新者；相同则取 deviceId 字典序较大一侧（两端结果一致）
 * - 墓碑 purgedAt >= 记录 updatedAt 时移除记录（彻底删除传播）；记录比墓碑新则保留
 */
export function mergeCollection<T extends { id: string; updatedAt: string }>(
  local: Record<string, T>,
  localDeviceId: string,
  remote: Record<string, T>,
  remoteDeviceId: string,
  tombstones: Record<string, string>,
): Record<string, T> {
  const merged: Record<string, T> = {}
  const ids = new Set([...Object.keys(local), ...Object.keys(remote)])
  for (const id of ids) {
    const a = local[id]
    const b = remote[id]
    let winner: T | undefined
    if (a && b) {
      if (a.updatedAt > b.updatedAt) {
        winner = a
      } else if (b.updatedAt > a.updatedAt) {
        winner = b
      } else {
        winner = localDeviceId >= remoteDeviceId ? a : b
      }
    } else {
      winner = a ?? b
    }
    if (!winner) {
      continue
    }
    const purgedAt = tombstones[id]
    if (purgedAt && purgedAt >= winner.updatedAt) {
      continue
    }
    merged[id] = winner
  }
  return merged
}

export interface MergedSnapshot extends SnapshotCollections {
  /** 被去重删除的字典项 id → 保留项 id */
  enumRemap: Record<string, string>
}

/** 合并两侧快照（不修改入参），返回合并后的集合 */
export function mergeSnapshots(local: MergeSide, remote: MergeSide): MergedSnapshot {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones)
  const mergedShows = mergeCollection(
    local.shows,
    local.deviceId,
    remote.shows,
    remote.deviceId,
    tombstones,
  )
  const artists = mergeCollection(
    local.artists,
    local.deviceId,
    remote.artists,
    remote.deviceId,
    tombstones,
  )
  // 跨设备各自种入的内置字典可能同名不同 id：合并后去重并把演出引用改指向保留项
  const { enums, remap } = planSeededEnumDedupe(
    mergeCollection(local.enums, local.deviceId, remote.enums, remote.deviceId, tombstones),
  )
  const shows = remapShowSeededEnumRefs(mergedShows, remap)
  const media: Record<string, MediaMeta> = { ...local.media }
  for (const [hash, meta] of Object.entries(remote.media)) {
    if (!media[hash]) {
      media[hash] = meta
    }
  }
  return { shows, artists, enums, media, tombstones, enumRemap: Object.fromEntries(remap) }
}
