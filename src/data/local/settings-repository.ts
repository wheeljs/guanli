import { defaultChipBar, normalizeChipBar } from '@/domain/chips'
import { defaultFieldConfig, normalizeFieldConfig } from '@/domain/fields'
import { DEFAULT_CURRENCY } from '@/domain/money'
import type { SettingsPatch, SettingsRepository } from '@/data/ports/settings'
import type { Settings } from '@/domain/types'
import type { AppDatabase } from './db'

export function createDefaultSettings(): Settings {
  return {
    key: 'app',
    currency: DEFAULT_CURRENCY,
    chipBar: defaultChipBar(),
    showFieldConfig: defaultFieldConfig(),
    showMemorialBadge: true,
  }
}

export interface LocalSettingsRepositoryOptions {
  /** 写入提交后回调（用于跨标签页数据变更通知） */
  onWrite?: () => void
}

export class LocalSettingsRepository implements SettingsRepository {
  private readonly db: AppDatabase
  private readonly onWrite?: () => void

  constructor(db: AppDatabase, options: LocalSettingsRepositoryOptions = {}) {
    this.db = db
    this.onWrite = options.onWrite
  }

  async get(): Promise<Settings> {
    const stored = await this.db.settings.get('app')
    if (!stored) {
      const defaults = createDefaultSettings()
      await this.db.settings.put(defaults)
      return defaults
    }
    return this.normalize(stored)
  }

  async patch(patch: SettingsPatch): Promise<void> {
    const current = await this.get()
    const next: Settings = this.normalize({
      ...current,
      ...patch,
      key: 'app',
    })
    await this.db.transaction('rw', this.db.settings, this.db.syncState, async () => {
      await this.db.settings.put(next)
      // 记录设置修改时间，供同步按 LWW 合并设置
      await this.db.syncState.put({
        key: 'settingsUpdatedAt',
        value: new Date().toISOString(),
      })
    })
    this.onWrite?.()
  }

  private normalize(settings: Settings): Settings {
    return {
      ...createDefaultSettings(),
      ...settings,
      key: 'app',
      chipBar: normalizeChipBar(settings.chipBar ?? []),
      showFieldConfig: normalizeFieldConfig(settings.showFieldConfig ?? []),
    }
  }
}
