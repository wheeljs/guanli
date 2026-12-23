import { afterEach, describe, expect, it } from 'vitest'

import { dedupeStoredSeededEnums } from '@/data/local/seed'
import { cleanupLayers, createShow, createTestLayer, must, resolveRefs } from './helpers'
import type { EnumItem } from '@/domain/types'

afterEach(async () => {
  await cleanupLayers()
})

describe('本地内置字典重复项清理', () => {
  it('启动清理删除重复状态 / 类型 / 渠道，并改指向演出引用', async () => {
    const layer = await createTestLayer()
    const refs = await resolveRefs(layer)
    const show = await createShow(layer, {}, refs)

    const base: Omit<EnumItem, 'id' | 'field' | 'label' | 'builtinCode'> = {
      builtin: true,
      hidden: false,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }
    const dupStatusId = 'dup-status'
    const dupTypeId = 'dup-type'
    const dupChannelId = 'dup-channel'
    await layer.db.enums.bulkAdd([
      {
        ...base,
        id: dupStatusId,
        field: 'showStatus',
        label: '正常',
        builtinCode: 'status.normal',
      },
      { ...base, id: dupTypeId, field: 'showType', label: '演唱会', builtinCode: 'type.preset' },
      { ...base, id: dupChannelId, field: 'channel', label: '猫眼', builtinCode: 'channel.preset' },
    ])
    await layer.db.shows.put({
      ...show,
      statusId: dupStatusId,
      typeId: dupTypeId,
      channelId: dupChannelId,
    })
    const settings = await layer.settings.get()
    await layer.settings.patch({
      chipBar: [
        ...settings.chipBar,
        {
          key: `status:${dupStatusId}`,
          kind: 'status',
          statusEnumId: dupStatusId,
          visible: true,
          order: 99,
        },
      ],
    })

    await dedupeStoredSeededEnums(layer.db)
    await dedupeStoredSeededEnums(layer.db)

    const statuses = await layer.dict.list('showStatus')
    const types = await layer.dict.list('showType')
    const channels = await layer.dict.list('channel')
    expect(statuses.filter((item) => item.label === '正常')).toHaveLength(1)
    expect(types.filter((item) => item.label === '演唱会')).toHaveLength(1)
    expect(channels.filter((item) => item.label === '猫眼')).toHaveLength(1)

    const saved = must(await layer.shows.get(show.id))
    expect(saved.statusId).toBe(refs.statusId)
    expect(saved.typeId).toBe(refs.typeId)
    expect(saved.channelId).toBe(must(channels.find((item) => item.label === '猫眼')).id)

    const chipStatus = must(
      (await layer.settings.get()).chipBar.find((item) => item.kind === 'status'),
    )
    expect(chipStatus.statusEnumId).toBe(refs.statusId)
    expect(chipStatus.key).toBe(`status:${refs.statusId}`)
  })
})
