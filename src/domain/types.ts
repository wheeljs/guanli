import type { ShowFieldKey } from './fields'

/** 本地墙上时间：'YYYY-MM-DD' 或 'YYYY-MM-DDTHH:mm'（不带时区，避免跨时区挪动演出时间） */
export type ISODate = string

export type CurrencyCode =
  'CNY' | 'USD' | 'JPY' | 'HKD' | 'EUR' | 'GBP' | 'KRW' | 'SGD' | 'TWD' | 'MOP' | 'AUD'

/** 金额以最小货币单位整数存储，指数按币种（JPY / KRW 为 0，其余为 2） */
export interface Money {
  amountMinor: number
  currency: CurrencyCode
}

export type CardStyle = 'standard' | 'emphasis' | 'faded'
export type CardBgMode = 'solid' | 'gradient'

export interface CardBg {
  mode: CardBgMode
  /** 小写 #rrggbb */
  start: string
  /** 渐变结束色；纯色模式为 null */
  end: string | null
  textColor: string
}

export type EnumField = 'showType' | 'showStatus' | 'channel' | 'city' | 'venue' | 'theme' | 'tag'

/** 字典名：枚举字段 + 艺人（艺人与嘉宾共用同一数据源） */
export type DictName = EnumField | 'artist'

export interface EnumItem {
  id: string
  field: EnumField
  /** 全局仅此一份，展示时按 id 解析 */
  label: string
  builtin: boolean
  /** 内置语义码，如 'status.normal'；阶段兜底只读它，不依赖文案 */
  builtinCode: string | null
  /** 不出现在候选中，已有引用仍正常显示 */
  hidden: boolean
  /** 由写入时维护，仅用于“常看”排序 */
  usageCount: number
  lastUsedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ArtistMember {
  id: string
  name: string
}

/** 艺人 / 嘉宾共用实体 */
export interface Artist {
  id: string
  name: string
  note: string | null
  members: ArtistMember[]
  createdAt: string
  updatedAt: string
}

export interface MediaRef {
  hash: string
}

export interface MediaMeta {
  hash: string
  mime: string
  bytes: number
  width: number
  height: number
  createdAt: string
}

export interface Chapter {
  id: string
  title: string
  /** 章节内从 0 连续的排序号 */
  order: number
}

export interface Song {
  id: string
  title: string
  singers: string[]
  /** 未分配为 null */
  chapterId: string | null
  /** 所属分组（未分配区或所在章节）内从 0 连续的排序号 */
  order: number
}

export interface Setlist {
  chapters: Chapter[]
  songs: Song[]
}

export interface Show {
  id: string
  title: string
  cover: MediaRef | null
  seatMap: MediaRef | null
  /** 引用 artists */
  artistIds: string[]
  /** 引用 artists（与艺人同一数据源） */
  guestIds: string[]
  /** 引用 enums(theme) */
  themeId: string | null
  saleStartAt: ISODate | null
  /** 日期必填、时间可留空（留空即时间待定）；编辑草稿允许为空，由校验兜底 */
  startAt: ISODate | null
  endAt: ISODate | null
  durationMin: number | null
  /** 引用 enums(city) */
  cityId: string
  /** 引用 enums(venue) */
  venueId: string
  /** 引用 enums(showType) */
  typeId: string
  /** 引用 enums(showStatus) */
  statusId: string
  /** 非空即纪念场 */
  memorialText: string | null
  /** 引用 enums(tag) */
  tagIds: string[]
  /** 引用 enums(channel) */
  channelId: string | null
  price: Money | null
  paid: Money | null
  seat: string | null
  /** 0..10 的整数半星，5 = 2.5 星 */
  ratingHalfStars: number | null
  weather: string | null
  oneLiner: string | null
  notes: string | null
  feeling: string | null
  cardStyle: CardStyle
  bg: CardBg
  favoritedAt: string | null
  setlist: Setlist
  sourceShowId: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type ChipBarKind = 'all' | 'stage' | 'favorites' | 'status'

export interface ChipBarItem {
  /** 固定项：'all' | 'past' | 'upcoming' | 'pending' | 'favorites'；状态项：'status:<enumId>' */
  key: string
  kind: ChipBarKind
  /** 仅 kind='status' 时有值，引用 enums(showStatus)，label 异步解析 */
  statusEnumId: string | null
  visible: boolean
  order: number
}

export interface ShowFieldSetting {
  key: ShowFieldKey
  visible: boolean
  order: number
}

export interface Settings {
  key: 'app'
  currency: CurrencyCode
  chipBar: ChipBarItem[]
  showFieldConfig: ShowFieldSetting[]
  /** 列表是否展示纪念场次标识（展示开关，不改数据） */
  showMemorialBadge: boolean
  channelSuggestionDismissed: boolean
}

/** 状态枚举内置语义码 */
export type StatusBuiltinCode =
  'status.normal' | 'status.notOnSale' | 'status.notIssued' | 'status.cancelled' | 'status.missed'

export interface Tombstone {
  id: string
  purgedAt: string
}
