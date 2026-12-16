/**
 * M0 外壳用的静态快捷状态条；M2 接入 SettingsRepository 后由服务端/本地设置驱动。
 */
export interface ShowListChip {
  key: 'all' | 'past' | 'upcoming' | 'pending' | 'favorites'
  label: string
  active: boolean
}

export const showListChips: ShowListChip[] = [
  { key: 'all', label: '全部', active: true },
  { key: 'past', label: '已开演', active: false },
  { key: 'upcoming', label: '待开演', active: false },
  { key: 'pending', label: '未开售', active: false },
  { key: 'favorites', label: '收藏夹', active: false },
]
