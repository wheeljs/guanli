import { describe, expect, it } from 'vitest'

import { planSeededEnumDedupe } from '@/data/sync/enum-dedupe'
import { mergeSnapshots, type MergeSide } from '@/data/sync/merge'
import { makeShow } from '@/domain/__tests__/fixtures'
import type { EnumItem } from '@/domain/types'

function enumItem(overrides: Partial<EnumItem> & Pick<EnumItem, 'id' | 'label'>): EnumItem {
  return {
    field: 'showStatus',
    builtin: true,
    builtinCode: 'status.normal',
    hidden: false,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function side(deviceId: string, data: Partial<MergeSide> = {}): MergeSide {
  return {
    deviceId,
    shows: {},
    artists: {},
    enums: {},
    media: {},
    tombstones: {},
    ...data,
  }
}

describe('内置字典去重', () => {
  it('同名字典项只保留一条，并返回被删 id → 保留 id 映射', () => {
    const plan = planSeededEnumDedupe({
      a: enumItem({ id: 'a', label: '正常', updatedAt: '2026-01-02T00:00:00.000Z' }),
      b: enumItem({ id: 'b', label: ' 正常 ', updatedAt: '2026-01-01T00:00:00.000Z' }),
      custom: enumItem({
        id: 'custom',
        label: '正常',
        field: 'city',
        builtin: false,
        builtinCode: null,
      }),
    })
    expect(Object.keys(plan.enums).sort()).toEqual(['a', 'custom'])
    expect(plan.removedIds).toEqual(['b'])
    expect(plan.remap.get('b')).toBe('a')
  })

  it('合并两侧重复内置项后保留一条，并把两边演出的引用改指向保留项', () => {
    const localShow = makeShow({
      id: 's-local',
      statusId: 'local-status',
      typeId: 'local-type',
      channelId: 'local-channel',
    })
    const remoteShow = makeShow({
      id: 's-remote',
      statusId: 'remote-status',
      typeId: 'remote-type',
      channelId: 'remote-channel',
    })
    const local = side('dev-a', {
      shows: { [localShow.id]: localShow },
      enums: {
        'local-status': enumItem({ id: 'local-status', label: '正常' }),
        'local-type': enumItem({
          id: 'local-type',
          field: 'showType',
          label: '演唱会',
          builtinCode: 'type.preset',
        }),
        'local-channel': enumItem({
          id: 'local-channel',
          field: 'channel',
          label: '猫眼',
          builtinCode: 'channel.preset',
        }),
      },
    })
    const remote = side('dev-b', {
      shows: { [remoteShow.id]: remoteShow },
      enums: {
        'remote-status': enumItem({ id: 'remote-status', label: '正常' }),
        'remote-type': enumItem({
          id: 'remote-type',
          field: 'showType',
          label: '演唱会',
          builtinCode: 'type.preset',
        }),
        'remote-channel': enumItem({
          id: 'remote-channel',
          field: 'channel',
          label: '猫眼',
          builtinCode: 'channel.preset',
        }),
      },
    })

    const merged = mergeSnapshots(local, remote)
    expect(Object.keys(merged.enums)).toHaveLength(3)
    const status = merged.enums['local-status']
    const type = merged.enums['local-type']
    const channel = merged.enums['local-channel']
    expect(status).toBeDefined()
    expect(type).toBeDefined()
    expect(channel).toBeDefined()
    expect(merged.shows['s-local']?.statusId).toBe(status?.id)
    expect(merged.shows['s-remote']?.statusId).toBe(status?.id)
    expect(merged.shows['s-local']?.typeId).toBe(type?.id)
    expect(merged.shows['s-remote']?.typeId).toBe(type?.id)
    expect(merged.shows['s-local']?.channelId).toBe(channel?.id)
    expect(merged.shows['s-remote']?.channelId).toBe(channel?.id)

    // 不修改入参
    expect(Object.keys(local.enums)).toHaveLength(3)
    expect(local.shows['s-local']?.statusId).toBe('local-status')
    expect(remote.shows['s-remote']?.statusId).toBe('remote-status')
  })
})
