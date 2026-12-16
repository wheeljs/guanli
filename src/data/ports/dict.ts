import type { ArtistMember, DictName } from '@/domain/types'

/**
 * 字典项视图：枚举（label + 元信息）或艺人（label = 姓名，profile 承载备注与成员）。
 * 展示用 label 只在这里输出，调用方不感知数据来自内存缓存、本地库还是将来的服务端。
 */
export interface DictItem {
  id: string
  label: string
  hidden: boolean
  builtin: boolean
  builtinCode: string | null
  usageCount: number
  lastUsedAt: string | null
  /** 仅 artist 有值 */
  profile?: {
    note: string | null
    members: ArtistMember[]
  }
}

export interface DictListOptions {
  keyword?: string
  includeHidden?: boolean
}

export interface DictUpdatePatch {
  label?: string
  hidden?: boolean
  /** 仅 artist 生效 */
  profile?: Partial<{ note: string | null; members: ArtistMember[] }>
}

/**
 * 字典读取 / 维护统一入口（覆盖枚举 7 类 + artist）。
 * - 缓存、预热、失效全部收在实现内部，调用方不感知数据来源
 * - 读方法不抛错（失败回退陈旧缓存，没有则 undefined / []）；写方法抛 AppError
 */
export interface DictService {
  /** 启动 / 回前台 / 同步后集中预热；并发调用合并 */
  preload(names?: DictName[]): Promise<void>
  resolve(name: DictName, id: string): Promise<DictItem | undefined>
  resolveMany(name: DictName, ids: readonly string[]): Promise<Record<string, DictItem>>
  /** 候选项，按“常看”排序（builtin 优先 → usageCount 降序 → lastUsedAt 降序 → label 升序） */
  list(name: DictName, options?: DictListOptions): Promise<DictItem[]>
  /** 新值自动注册：归一化后命中返回已有项，否则新建；返回与输入非空项对应的字典项 */
  ensure(name: DictName, labels: readonly string[]): Promise<DictItem[]>
  update(name: DictName, id: string, patch: DictUpdatePatch): Promise<void>
  /** 引用该字典项的演出数（含回收站中的演出） */
  impactCount(name: DictName, id: string): Promise<number>
  /** 删除字典项并在同一事务内清空所有演出对它的引用；内置项不可删 */
  remove(name: DictName, id: string): Promise<{ affectedShows: number }>
  /** 通知订阅者哪些字典发生了变化（改名 / 删除 / 预热完成 / ensure 新建） */
  onChange(callback: (names: DictName[]) => void): () => void
  /** 字典版本号递增；Vue 适配层据此重算 */
  version(name: DictName): number
}
