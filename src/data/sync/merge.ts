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

/** 合并两侧快照（不修改入参），返回合并后的集合 */
export function mergeSnapshots(local: MergeSide, remote: MergeSide): SnapshotCollections {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones)
  const shows = mergeCollection(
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
  const enums = mergeCollection(
    local.enums,
    local.deviceId,
    remote.enums,
    remote.deviceId,
    tombstones,
  )
  const media: Record<string, MediaMeta> = { ...local.media }
  for (const [hash, meta] of Object.entries(remote.media)) {
    if (!media[hash]) {
      media[hash] = meta
    }
  }
  return { shows, artists, enums, media, tombstones }
}
