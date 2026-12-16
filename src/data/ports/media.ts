import type { MediaMeta, MediaRef } from '@/domain/types'

export type MediaKind = 'cover' | 'seatMap'

export interface MediaRepository {
  /** 压缩（封面长边 1600 / 座位图 2048，WebP q0.8，失败回退 JPEG）→ SHA-256 → 内容寻址去重存储 */
  save(file: Blob, kind: MediaKind): Promise<MediaRef>
  /** 读取二进制；本地缺失时返回 undefined（同步层可按需拉取） */
  get(hash: string): Promise<Blob | undefined>
  getMeta(hash: string): Promise<MediaMeta | undefined>
  /** 仅在无演出引用时删除（调用方保证） */
  remove(hash: string): Promise<void>
}
