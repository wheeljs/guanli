import type { CardBg, CardStyle, EnumField, StatusBuiltinCode } from './types'

/** 内置状态语义码与文案；阶段兜底只认 code */
export const BUILTIN_STATUSES: readonly { code: StatusBuiltinCode; label: string }[] = [
  { code: 'status.normal', label: '正常' },
  { code: 'status.notOnSale', label: '未开售' },
  { code: 'status.notIssued', label: '未出票' },
  { code: 'status.cancelled', label: '已取消' },
  { code: 'status.missed', label: '已失约' },
]

export const DEFAULT_STATUS_CODE: StatusBuiltinCode = 'status.normal'

/** 内置演出类型预设 */
export const BUILTIN_SHOW_TYPES: readonly string[] = [
  '演唱会',
  '音乐节',
  'LiveHouse',
  '音乐剧',
  '音乐会',
  '脱口秀',
  '舞剧',
  '舞台剧',
  '戏曲',
  '话剧',
  '歌剧',
]

/** 内置购票渠道预设 */
export const BUILTIN_CHANNELS: readonly string[] = [
  '大麦',
  '猫眼',
  '秀动',
  '纷玩岛',
  'URBTIX',
  'Cityline',
  'TicketPlus',
  'KKTIX',
  'Tixcraft',
  'Ticketmaster',
]

/** 购票渠道空值时的建议提示 */
export const CHANNEL_SUGGESTION = '大麦'

export interface EnumSeed {
  field: EnumField
  label: string
  builtin: true
  builtinCode: string
}

/** 首次启动时需要种入枚举表的内置项（M2 种子使用） */
export function builtinEnumSeeds(): EnumSeed[] {
  return [
    ...BUILTIN_STATUSES.map((s) => ({
      field: 'showStatus' as const,
      label: s.label,
      builtin: true as const,
      builtinCode: s.code,
    })),
    ...BUILTIN_SHOW_TYPES.map((label) => ({
      field: 'showType' as const,
      label,
      builtin: true as const,
      builtinCode: 'type.preset',
    })),
    ...BUILTIN_CHANNELS.map((label) => ({
      field: 'channel' as const,
      label,
      builtin: true as const,
      builtinCode: 'channel.preset',
    })),
  ]
}

/** 用户输入枚举 / 艺人名称的长度上限 */
export const ENUM_LABEL_MAX_LENGTH = 50

export const DEFAULT_CARD_STYLE: CardStyle = 'standard'

/** 默认卡片背景（与设计稿深色卡片一致） */
export const DEFAULT_CARD_BG: CardBg = {
  mode: 'gradient',
  start: '#1a1714',
  end: '#2e2620',
  textColor: '#f5f3f0',
}

/** 卡片背景色预设色板（由深到浅、含品牌色系） */
export const BG_COLOR_PRESETS: readonly string[] = [
  '#1a1714',
  '#2e2620',
  '#14110e',
  '#1f2a28',
  '#243832',
  '#357f74',
  '#4f9a8f',
  '#2b3a55',
  '#3d2f4f',
  '#4a2f2f',
  '#5c4033',
  '#3a3a3c',
  '#6b6b73',
  '#a8a8b0',
  '#e8e4dd',
  '#f5f3f0',
  '#e8a56c',
  '#d97757',
  '#8fb7a3',
  '#c9b37e',
]

export const BG_TEXT_PRESETS: readonly string[] = ['#f5f3f0', '#ffffff', '#1a1a1e', '#2b1a0c']
