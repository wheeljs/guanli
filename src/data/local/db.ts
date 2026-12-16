import Dexie, { type Table } from 'dexie'

import type { Artist, EnumItem, MediaMeta, Settings, Show } from '@/domain/types'

export interface BlobRow {
  hash: string
  /** 存原始字节而非 Blob：IndexedDB 结构化克隆 ArrayBuffer 最稳定，读出时再按 mime 组装 Blob */
  data: ArrayBuffer
}

export interface SyncStateRow {
  key: string
  value: unknown
}

/** Dexie 本地库；只在 data/local 与测试里出现，UI / domain 不直接依赖 */
export class AppDatabase extends Dexie {
  shows!: Table<Show, string>
  artists!: Table<Artist, string>
  enums!: Table<EnumItem, string>
  media!: Table<MediaMeta, string>
  blobs!: Table<BlobRow, string>
  settings!: Table<Settings, string>
  syncState!: Table<SyncStateRow, string>

  constructor(name = 'guanli') {
    super(name)
    this.version(1).stores({
      shows: 'id, updatedAt, deletedAt, startAt, statusId, typeId, cityId',
      artists: 'id, name, updatedAt',
      enums: 'id, field, label, updatedAt',
      media: 'hash, createdAt',
      blobs: 'hash',
      settings: 'key',
      syncState: 'key',
    })
  }
}
