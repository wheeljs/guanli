import { describe, expect, it } from 'vitest'

import { mergeCollection, mergeSnapshots, type MergeSide } from '@/data/sync/merge'
import { makeShow } from '@/domain/__tests__/fixtures'
import type { Show } from '@/domain/types'

function indexShows(shows: Show[]): Record<string, Show> {
  return Object.fromEntries(shows.map((show) => [show.id, show]))
}

function side(deviceId: string, shows: Show[], tombstones: Record<string, string> = {}): MergeSide {
  return {
    deviceId,
    shows: indexShows(shows),
    artists: {},
    enums: {},
    media: {},
    tombstones,
  }
}

describe('mergeCollection / mergeSnapshots', () => {
  it('updatedAt 较新者胜出', () => {
    const oldLocal = makeShow({ id: 's1', title: '旧本地', updatedAt: '2026-01-01T00:00:00.000Z' })
    const newRemote = makeShow({ id: 's1', title: '新远程', updatedAt: '2026-02-01T00:00:00.000Z' })
    const a = mergeCollection({ s1: oldLocal }, 'dev-a', { s1: newRemote }, 'dev-b', {})
    expect(a.s1?.title).toBe('新远程')

    const newLocal = makeShow({ id: 's1', title: '新本地', updatedAt: '2026-03-01T00:00:00.000Z' })
    const b = mergeCollection({ s1: newLocal }, 'dev-a', { s1: newRemote }, 'dev-b', {})
    expect(b.s1?.title).toBe('新本地')
  })

  it('updatedAt 相同按 deviceId 字典序裁决，两端结果一致', () => {
    const localRecord = makeShow({
      id: 's1',
      title: 'A 设备',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const remoteRecord = makeShow({
      id: 's1',
      title: 'B 设备',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    const fromA = mergeCollection({ s1: localRecord }, 'dev-a', { s1: remoteRecord }, 'dev-b', {})
    const fromB = mergeCollection({ s1: remoteRecord }, 'dev-b', { s1: localRecord }, 'dev-a', {})
    expect(fromA.s1?.title).toBe('B 设备')
    expect(fromB.s1?.title).toBe('B 设备')
  })

  it('墓碑与记录：purgedAt >= updatedAt 移除记录，记录更新则保留', () => {
    const old = makeShow({ id: 's1', updatedAt: '2026-01-01T00:00:00.000Z' })
    const newer = makeShow({ id: 's2', updatedAt: '2026-03-01T00:00:00.000Z' })

    const merged = mergeCollection({ s1: old, s2: newer }, 'dev-a', {}, 'dev-b', {
      s1: '2026-02-01T00:00:00.000Z',
      s2: '2026-02-01T00:00:00.000Z',
    })
    expect(merged.s1).toBeUndefined()
    expect(merged.s2?.id).toBe('s2')

    // 墓碑时间与记录相同：视为已彻底删除
    const equal = mergeCollection({ s1: old }, 'dev-a', {}, 'dev-b', {
      s1: '2026-01-01T00:00:00.000Z',
    })
    expect(equal.s1).toBeUndefined()
  })

  it('墓碑合并取较晚时间；媒体按哈希取并集', () => {
    const local = side('dev-a', [], {
      x: '2026-01-01T00:00:00.000Z',
      keep: '2026-01-01T00:00:00.000Z',
    })
    const remote: MergeSide = {
      ...side('dev-b', [], { x: '2026-02-01T00:00:00.000Z', extra: '2026-03-01T00:00:00.000Z' }),
      media: {
        m1: { hash: 'm1', mime: 'image/webp', bytes: 10, width: 10, height: 10, createdAt: 't' },
      },
    }
    const merged = mergeSnapshots(local, remote)
    expect(merged.tombstones.x).toBe('2026-02-01T00:00:00.000Z')
    expect(merged.tombstones.keep).toBe('2026-01-01T00:00:00.000Z')
    expect(merged.tombstones.extra).toBe('2026-03-01T00:00:00.000Z')
    expect(Object.keys(merged.media)).toEqual(['m1'])
  })

  it('并集合并双方独有记录，且不修改入参', () => {
    const localRecord = makeShow({ id: 'local', title: '本地' })
    const remoteRecord = makeShow({ id: 'remote', title: '远程' })
    const local = side('dev-a', [localRecord])
    const remote = side('dev-b', [remoteRecord])
    const merged = mergeSnapshots(local, remote)
    expect(Object.keys(merged.shows).sort()).toEqual(['local', 'remote'])
    expect(Object.keys(local.shows)).toEqual(['local'])
    expect(Object.keys(remote.shows)).toEqual(['remote'])
  })
})
