import type { ShowFieldSetting } from './types'

export type FieldGroup =
  'basic' | 'relation' | 'place' | 'category' | 'expense' | 'experience' | 'display' | 'image'

export interface ShowFieldDef {
  key: string
  label: string
  group: FieldGroup
  /** 必填核心字段不可隐藏；也用于决定默认字段配置里的顺序 */
  required: boolean
}

/** 页面字段全集，顺序即默认展示顺序 */
export const SHOW_FIELD_DEFS = [
  { key: 'cover', label: '封面图', group: 'basic', required: false },
  { key: 'title', label: '演出名称', group: 'basic', required: true },
  { key: 'artists', label: '艺人', group: 'basic', required: false },
  { key: 'guests', label: '嘉宾', group: 'basic', required: false },
  { key: 'theme', label: '主题 / 剧目', group: 'basic', required: false },
  { key: 'saleStartAt', label: '开售时间', group: 'basic', required: false },
  { key: 'startAt', label: '演出时间', group: 'basic', required: true },
  { key: 'endAt', label: '结束时间', group: 'basic', required: false },
  { key: 'durationMin', label: '时长（分钟）', group: 'basic', required: false },
  { key: 'calendarSync', label: '同步到系统日历', group: 'relation', required: false },
  { key: 'city', label: '城市', group: 'place', required: true },
  { key: 'venue', label: '演出场馆', group: 'place', required: true },
  { key: 'type', label: '演出类型', group: 'category', required: true },
  { key: 'status', label: '演出状态', group: 'category', required: false },
  { key: 'memorial', label: '自定义纪念场次', group: 'category', required: false },
  { key: 'tags', label: '标签', group: 'category', required: false },
  { key: 'channel', label: '购买渠道', group: 'expense', required: false },
  { key: 'price', label: '票价', group: 'expense', required: false },
  { key: 'paid', label: '实付', group: 'expense', required: false },
  { key: 'seat', label: '座位', group: 'expense', required: false },
  { key: 'rating', label: '评分', group: 'experience', required: false },
  { key: 'weather', label: '当天天气', group: 'experience', required: false },
  { key: 'oneLiner', label: '长评短说', group: 'experience', required: false },
  { key: 'notes', label: '备注', group: 'experience', required: false },
  { key: 'feeling', label: '感受', group: 'experience', required: false },
  { key: 'cardStyle', label: '卡片样式', group: 'display', required: false },
  { key: 'bg', label: '卡片背景色', group: 'display', required: false },
  { key: 'seatMap', label: '场馆座位图', group: 'image', required: false },
] as const satisfies readonly ShowFieldDef[]

export type ShowFieldKey = (typeof SHOW_FIELD_DEFS)[number]['key']

export const SHOW_FIELD_LABELS: Record<ShowFieldKey, string> = Object.fromEntries(
  SHOW_FIELD_DEFS.map((def) => [def.key, def.label]),
) as Record<ShowFieldKey, string>

const DEFAULT_ORDER: readonly ShowFieldKey[] = SHOW_FIELD_DEFS.map((def) => def.key)

const REQUIRED_FIELDS: ReadonlySet<ShowFieldKey> = new Set(
  SHOW_FIELD_DEFS.filter((def) => def.required).map((def) => def.key),
)

export function isRequiredField(key: ShowFieldKey): boolean {
  return REQUIRED_FIELDS.has(key)
}

/** 全部字段可见、按默认顺序 */
export function defaultFieldConfig(): ShowFieldSetting[] {
  return DEFAULT_ORDER.map((key, index) => ({ key, visible: true, order: index }))
}

/**
 * 规范化字段配置：补齐缺失的新字段（默认可见，排在末尾）、丢弃未知 key、强制必填字段可见、
 * 按 order 排序并把 order 重排为 0..n-1。
 */
export function normalizeFieldConfig(config: readonly ShowFieldSetting[]): ShowFieldSetting[] {
  const byKey = new Map<ShowFieldKey, ShowFieldSetting>()
  for (const item of config) {
    if (!isKnownField(item.key) || byKey.has(item.key)) {
      continue
    }
    byKey.set(item.key, item)
  }

  const defaultIndex = new Map<ShowFieldKey, number>(
    DEFAULT_ORDER.map((key, index) => [key, index]),
  )
  const entries: { key: ShowFieldKey; visible: boolean; order: number; fallback: number }[] = []

  for (const key of DEFAULT_ORDER) {
    const saved = byKey.get(key)
    const fallback = defaultIndex.get(key) ?? DEFAULT_ORDER.length
    if (saved) {
      entries.push({
        key,
        visible: isRequiredField(key) ? true : Boolean(saved.visible),
        order: Number.isFinite(saved.order) ? saved.order : fallback,
        fallback,
      })
    } else {
      // 新字段排到末尾：order 比现有最大值大
      entries.push({ key, visible: true, order: Number.MAX_SAFE_INTEGER, fallback })
    }
  }

  entries.sort((a, b) => a.order - b.order || a.fallback - b.fallback)

  return entries.map((entry, index) => ({
    key: entry.key,
    visible: entry.visible,
    order: index,
  }))
}

function isKnownField(key: string): key is ShowFieldKey {
  return (DEFAULT_ORDER as readonly string[]).includes(key)
}

export function isFieldVisible(config: readonly ShowFieldSetting[], key: ShowFieldKey): boolean {
  if (isRequiredField(key)) {
    return true
  }
  const found = config.find((item) => item.key === key)
  return found ? found.visible : true
}

/** 可见字段（按配置顺序） */
export function visibleFields(config: readonly ShowFieldSetting[]): ShowFieldKey[] {
  return normalizeFieldConfig(config)
    .filter((item) => item.visible)
    .map((item) => item.key)
}

/** 切换显示；必填字段忽略切换并返回原配置（规范化后） */
export function toggleField(
  config: readonly ShowFieldSetting[],
  key: ShowFieldKey,
  visible: boolean,
): ShowFieldSetting[] {
  if (isRequiredField(key)) {
    return normalizeFieldConfig(config)
  }
  return normalizeFieldConfig(
    config.map((item) => (item.key === key ? { ...item, visible } : item)),
  )
}

/** 上移 / 下移一位 */
export function moveField(
  config: readonly ShowFieldSetting[],
  key: ShowFieldKey,
  direction: 'up' | 'down',
): ShowFieldSetting[] {
  const list = normalizeFieldConfig(config)
  const index = list.findIndex((item) => item.key === key)
  if (index < 0) {
    return list
  }
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= list.length) {
    return list
  }
  const next = list.slice()
  const a = next[index]
  const b = next[target]
  if (!a || !b) {
    return list
  }
  next[index] = b
  next[target] = a
  return next.map((item, order) => ({ ...item, order }))
}

export function resetFieldConfig(): ShowFieldSetting[] {
  return defaultFieldConfig()
}
