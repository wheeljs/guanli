import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LocalDataLayer } from '@/data/local'
import { cleanupLayers, createTestLayer } from './helpers'

let layer: LocalDataLayer

beforeEach(async () => {
  layer = await createTestLayer()
})

afterEach(async () => {
  await cleanupLayers()
})

describe('LocalSettingsRepository', () => {
  it('首次 get 写入默认设置：CNY、五个固定 chip、全部字段可见', async () => {
    const settings = await layer.settings.get()
    expect(settings.key).toBe('app')
    expect(settings.currency).toBe('CNY')
    expect(settings.showMemorialBadge).toBe(true)
    expect(settings.channelSuggestionDismissed).toBe(false)
    expect(settings.chipBar.map((chip) => chip.key)).toEqual([
      'all',
      'past',
      'upcoming',
      'pending',
      'favorites',
    ])
    expect(settings.showFieldConfig).toHaveLength(28)
    expect(settings.showFieldConfig.every((field) => field.visible)).toBe(true)
    expect(await layer.db.settings.get('app')).toEqual(settings)
  })

  it('patch 合并字段并规范化 chipBar / 字段配置', async () => {
    await layer.settings.get()
    await layer.settings.patch({
      currency: 'USD',
      showMemorialBadge: false,
      channelSuggestionDismissed: true,
      chipBar: [
        { key: 'all', kind: 'all', statusEnumId: null, visible: false, order: 0 },
        { key: 'status:s1', kind: 'status', statusEnumId: 's1', visible: true, order: 1 },
      ],
      showFieldConfig: [
        { key: 'title', visible: false, order: 0 },
        { key: 'notes', visible: false, order: 1 },
      ],
    })
    const settings = await layer.settings.get()
    expect(settings.currency).toBe('USD')
    expect(settings.showMemorialBadge).toBe(false)
    expect(settings.channelSuggestionDismissed).toBe(true)
    expect(settings.chipBar).toHaveLength(6)
    expect(settings.chipBar.find((chip) => chip.key === 'all')?.visible).toBe(false)
    expect(settings.chipBar.find((chip) => chip.key === 'status:s1')?.kind).toBe('status')
    expect(settings.showFieldConfig).toHaveLength(28)
    expect(settings.showFieldConfig.find((field) => field.key === 'title')?.visible).toBe(true)
    expect(settings.showFieldConfig.find((field) => field.key === 'notes')?.visible).toBe(false)
    expect(settings.showFieldConfig.map((field) => field.order)).toEqual(
      settings.showFieldConfig.map((_, index) => index),
    )
  })

  it('patch 只更新传入的字段，其余保持不变', async () => {
    await layer.settings.patch({ currency: 'EUR' })
    const settings = await layer.settings.get()
    expect(settings.currency).toBe('EUR')
    expect(settings.showFieldConfig).toHaveLength(28)
    expect(settings.chipBar).toHaveLength(5)
    expect(settings.showMemorialBadge).toBe(true)
  })
})
