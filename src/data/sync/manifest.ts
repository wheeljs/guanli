import { AppError } from '@/data/ports/errors'
import { isCurrencyCode } from '@/domain/money'
import type {
  Artist,
  ChipBarItem,
  EnumItem,
  MediaMeta,
  Settings,
  Show,
  ShowFieldSetting,
} from '@/domain/types'

/** 本地库与远端快照共用的数据结构版本 */
export const SCHEMA_VERSION = 1

export type ManifestSettings = Omit<Settings, 'key'>

/**
 * 规范化快照：远端 WebDAV manifest.json 与 ZIP 导出的 manifest.json 共用同一结构。
 * shows 里只存枚举 id；enums / artists 是独立集合。
 */
export interface SyncManifest {
  schemaVersion: number
  generatedBy: string
  generatedAt: string
  shows: Record<string, Show>
  artists: Record<string, Artist>
  enums: Record<string, EnumItem>
  media: Record<string, MediaMeta>
  /** 允许缺省字段，读取时用本地默认值补齐 */
  settings: Partial<ManifestSettings>
  /** 设置最近一次修改时间（ISO）；缺省按最早处理，用于设置集合的 LWW 裁决 */
  settingsUpdatedAt?: string
  /** id → purgedAt（彻底删除的墓碑），随同步传播并保留 */
  tombstones: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 校验并返回可用的 manifest；不支持的版本或结构损坏抛 AppError */
export function validateManifest(value: unknown): SyncManifest {
  if (!isRecord(value)) {
    throw new AppError('validation', '数据文件格式不正确：缺少 manifest 对象')
  }
  const version = value.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new AppError('validation', '数据文件缺少有效的 schemaVersion')
  }
  if (version > SCHEMA_VERSION) {
    throw new AppError(
      'precondition',
      `数据版本（${version}）高于当前应用支持的版本（${SCHEMA_VERSION}），请先升级应用后再导入`,
    )
  }
  for (const key of ['shows', 'artists', 'enums', 'media', 'tombstones'] as const) {
    if (value[key] !== undefined && !isRecord(value[key])) {
      throw new AppError('validation', `数据文件字段 ${key} 格式不正确`)
    }
  }
  const rawSettings = isRecord(value.settings) ? value.settings : {}
  const settings: Partial<ManifestSettings> = {}
  if (typeof rawSettings.currency === 'string' && isCurrencyCode(rawSettings.currency)) {
    settings.currency = rawSettings.currency
  }
  if (Array.isArray(rawSettings.chipBar)) {
    settings.chipBar = rawSettings.chipBar as ChipBarItem[]
  }
  if (Array.isArray(rawSettings.showFieldConfig)) {
    settings.showFieldConfig = rawSettings.showFieldConfig as ShowFieldSetting[]
  }
  if (typeof rawSettings.showMemorialBadge === 'boolean') {
    settings.showMemorialBadge = rawSettings.showMemorialBadge
  }
  if (typeof rawSettings.channelSuggestionDismissed === 'boolean') {
    settings.channelSuggestionDismissed = rawSettings.channelSuggestionDismissed
  }
  const manifest: SyncManifest = {
    schemaVersion: version,
    generatedBy: typeof value.generatedBy === 'string' ? value.generatedBy : '',
    generatedAt:
      typeof value.generatedAt === 'string' ? value.generatedAt : new Date(0).toISOString(),
    shows: (value.shows as Record<string, Show> | undefined) ?? {},
    artists: (value.artists as Record<string, Artist> | undefined) ?? {},
    enums: (value.enums as Record<string, EnumItem> | undefined) ?? {},
    media: (value.media as Record<string, MediaMeta> | undefined) ?? {},
    settings,
    tombstones: (value.tombstones as Record<string, string> | undefined) ?? {},
  }
  if (typeof value.settingsUpdatedAt === 'string' && value.settingsUpdatedAt) {
    manifest.settingsUpdatedAt = value.settingsUpdatedAt
  }
  return manifest
}

/** 把 manifest.settings（可能只含部分字段）规范化为完整设置对象 */
export function manifestSettingsToSettings(
  value: Partial<ManifestSettings>,
  defaults: Settings,
): Settings {
  return {
    key: 'app',
    currency: value.currency ?? defaults.currency,
    chipBar: value.chipBar ?? defaults.chipBar,
    showFieldConfig: value.showFieldConfig ?? defaults.showFieldConfig,
    showMemorialBadge: value.showMemorialBadge ?? defaults.showMemorialBadge,
    channelSuggestionDismissed:
      value.channelSuggestionDismissed ?? defaults.channelSuggestionDismissed,
  }
}

export function settingsToManifestSettings(settings: Settings): ManifestSettings {
  const { key: _key, ...rest } = settings
  return rest
}
