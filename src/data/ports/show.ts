import type {
  CardBg,
  CardStyle,
  ChipBarItem,
  ISODate,
  MediaRef,
  Money,
  Setlist,
  Show,
} from '@/domain/types'
import type { EndAtResolution, Stage, StageResult } from '@/domain/stage'
import type { Facets, ShowFilterCriteria } from '@/domain/filter'

/** 列表 / 详情里引用的字典项（label 已由查询服务批量解析） */
export interface DictRefVM {
  id: string
  label: string
  /** 引用指向已不存在的字典项（悬空引用） */
  missing: boolean
  builtinCode?: string | null
  hidden?: boolean
  /** 仅艺人：备注 */
  note?: string | null
}

export interface ShowCardVM {
  id: string
  title: string
  coverHash: string | null
  /** 艺人展示名（按 artistIds 顺序） */
  artistLabels: string[]
  startAt: ISODate | null
  saleStartAt: ISODate | null
  cityLabel: string
  venueLabel: string
  typeLabel: string
  statusId: string
  statusLabel: string
  statusBuiltinCode: string | null
  channelLabel: string | null
  price: Money | null
  paid: Money | null
  seat: string | null
  stage: StageResult
  /** 已过去天数（当天为 0；无有效演出时间时为 null） */
  daysSinceStart: number | null
  memorialText: string | null
  isMemorial: boolean
  favorited: boolean
  favoriteAt: string | null
  cardStyle: CardStyle
  bg: CardBg
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface ShowDetailVM {
  id: string
  title: string
  coverHash: string | null
  seatMapHash: string | null
  artists: DictRefVM[]
  guests: DictRefVM[]
  theme: DictRefVM | null
  saleStartAt: ISODate | null
  startAt: ISODate | null
  endAt: ISODate | null
  /** 手填优先 / 由时长自动派生 */
  endAtResolution: EndAtResolution | null
  durationMin: number | null
  city: DictRefVM
  venue: DictRefVM
  type: DictRefVM
  status: DictRefVM
  memorialText: string | null
  tags: DictRefVM[]
  channel: DictRefVM | null
  price: Money | null
  paid: Money | null
  seat: string | null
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
  stage: StageResult
  daysSinceStart: number | null
}

export interface ShowQuery {
  /** 当前快捷状态条；不传或 null 表示“全部” */
  chip?: Pick<ChipBarItem, 'key' | 'kind' | 'statusEnumId'> | null
  criteria?: ShowFilterCriteria
}

export interface ShowCardGroupVM {
  stage: Stage
  cards: ShowCardVM[]
}

/** 查询服务：返回带 label 的视图模型（将来可由服务端直接 join），内部批量解析字典 */
export interface ShowQueryService {
  /** 首页卡片：按 chip + 筛选条件过滤，按阶段分组顺序（已开演→待开演→未开售）排好序 */
  listCards(query?: ShowQuery): Promise<ShowCardVM[]>
  /** 回收站卡片：仅已软删除，按删除时间倒序 */
  listTrashCards(): Promise<ShowCardVM[]>
  getDetail(id: string): Promise<ShowDetailVM | undefined>
  /** 筛选面板选项（由本地已有演出反推） */
  facets(query?: ShowQuery): Promise<Facets>
}

export interface ShowInput {
  title: string
  cover?: MediaRef | null
  seatMap?: MediaRef | null
  artistIds?: string[]
  guestIds?: string[]
  themeId?: string | null
  saleStartAt?: ISODate | null
  startAt?: ISODate | null
  endAt?: ISODate | null
  durationMin?: number | null
  cityId: string
  venueId: string
  typeId: string
  statusId: string
  memorialText?: string | null
  tagIds?: string[]
  channelId?: string | null
  price?: Money | null
  paid?: Money | null
  seat?: string | null
  ratingHalfStars?: number | null
  weather?: string | null
  oneLiner?: string | null
  notes?: string | null
  feeling?: string | null
  cardStyle?: CardStyle
  bg?: CardBg
  favoritedAt?: string | null
  setlist?: Setlist
  sourceShowId?: string | null
}

export type ShowPatch = Partial<Omit<Show, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>>

export interface ShowRepository {
  /** 原始聚合（含回收站中记录），供编辑页 / 查询服务 / 导出使用 */
  listAll(): Promise<Show[]>
  get(id: string): Promise<Show | undefined>
  create(input: ShowInput): Promise<Show>
  update(id: string, patch: ShowPatch): Promise<Show>
  softDelete(id: string): Promise<void>
  restore(id: string): Promise<void>
  /** 彻底删除：移除记录并写墓碑，清理无引用的媒体 */
  purge(id: string): Promise<void>
  purgeTrashed(): Promise<void>
  /** 复制演出：规则见 domain/copyShow，返回新记录 */
  copy(id: string): Promise<Show>
}
