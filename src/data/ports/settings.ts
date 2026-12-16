import type { Settings } from '@/domain/types'

export type SettingsPatch = Partial<Omit<Settings, 'key'>>

export interface SettingsRepository {
  /** 首次读取时写入默认设置（快捷状态条、字段配置、币种 CNY 等） */
  get(): Promise<Settings>
  patch(patch: SettingsPatch): Promise<void>
}
