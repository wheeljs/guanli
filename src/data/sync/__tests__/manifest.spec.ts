import { describe, expect, it } from 'vitest'
import { AppError } from '@/data/ports/errors'
import {
  SCHEMA_VERSION,
  manifestSettingsToSettings,
  settingsToManifestSettings,
  validateManifest,
} from '@/data/sync/manifest'
import { createDefaultSettings } from '@/data/local/settings-repository'

function expectCode(fn: () => unknown, code: string): AppError {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(code)
    return error as AppError
  }
  throw new Error('预期抛出 AppError')
}

describe('validateManifest', () => {
  it('最小合法 manifest 补齐默认集合与字段', () => {
    const manifest = validateManifest({ schemaVersion: SCHEMA_VERSION })
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.shows).toEqual({})
    expect(manifest.artists).toEqual({})
    expect(manifest.enums).toEqual({})
    expect(manifest.media).toEqual({})
    expect(manifest.tombstones).toEqual({})
    expect(manifest.settings).toEqual({})
    expect(manifest.generatedBy).toBe('')
  })

  it('非法输入抛 validation；版本过高抛 precondition', () => {
    expectCode(() => validateManifest(null), 'validation')
    expectCode(() => validateManifest([]), 'validation')
    expectCode(() => validateManifest({}), 'validation')
    expectCode(() => validateManifest({ schemaVersion: 0 }), 'validation')
    expectCode(() => validateManifest({ schemaVersion: 1.5 }), 'validation')
    expectCode(() => validateManifest({ schemaVersion: 2 }), 'precondition')
    expectCode(() => validateManifest({ schemaVersion: 1, shows: [] }), 'validation')
    expectCode(() => validateManifest({ schemaVersion: 1, tombstones: 'x' }), 'validation')
  })

  it('settings 只保留类型正确的已知字段', () => {
    const manifest = validateManifest({
      schemaVersion: 1,
      settings: {
        currency: 'USD',
        showMemorialBadge: false,
        channelSuggestionDismissed: 'yes',
        chipBar: [{ key: 'all' }],
        showFieldConfig: 'bad',
      },
    })
    expect(manifest.settings.currency).toBe('USD')
    expect(manifest.settings.showMemorialBadge).toBe(false)
    expect(manifest.settings.channelSuggestionDismissed).toBeUndefined()
    expect(manifest.settings.chipBar).toEqual([{ key: 'all' }])
    expect(manifest.settings.showFieldConfig).toBeUndefined()

    const badCurrency = validateManifest({ schemaVersion: 1, settings: { currency: 'XXX' } })
    expect(badCurrency.settings.currency).toBeUndefined()
  })
})

describe('settings 与 manifest 互转', () => {
  it('缺省字段用本地默认值补齐', () => {
    const defaults = createDefaultSettings()
    const partial = manifestSettingsToSettings({ currency: 'JPY' }, defaults)
    expect(partial.currency).toBe('JPY')
    expect(partial.chipBar).toEqual(defaults.chipBar)
    expect(partial.showFieldConfig).toEqual(defaults.showFieldConfig)
    expect(partial.showMemorialBadge).toBe(true)
    expect(partial.key).toBe('app')
  })

  it('导出时去掉本地主键 key，导入后还原完整设置', () => {
    const defaults = createDefaultSettings()
    const exported = settingsToManifestSettings(defaults)
    expect('key' in exported).toBe(false)
    const restored = manifestSettingsToSettings(exported, createDefaultSettings())
    expect(restored).toEqual(defaults)
  })
})
