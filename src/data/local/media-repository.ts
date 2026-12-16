import { compressImage, type CompressedImage } from './image'
import type { MediaKind, MediaRepository } from '@/data/ports/media'
import type { MediaMeta, MediaRef } from '@/domain/types'
import type { AppDatabase } from './db'

export type ImageCompressor = (file: Blob, kind: MediaKind) => Promise<CompressedImage>

export interface LocalMediaRepositoryOptions {
  compress?: ImageCompressor
  /** 本地缺失图片字节时按需从远端下载（同步懒下载）；返回是否成功 */
  fetchMissingBlob?: (hash: string) => Promise<boolean>
}

/** 字节摘要转小写十六进制（内容寻址文件名） */
export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  let hex = ''
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

export class LocalMediaRepository implements MediaRepository {
  private readonly db: AppDatabase
  private readonly compress: ImageCompressor
  private readonly fetchMissingBlob?: (hash: string) => Promise<boolean>

  constructor(db: AppDatabase, options: LocalMediaRepositoryOptions = {}) {
    this.db = db
    this.compress = options.compress ?? compressImage
    this.fetchMissingBlob = options.fetchMissingBlob
  }

  async save(file: Blob, kind: MediaKind): Promise<MediaRef> {
    const compressed = await this.compress(file, kind)
    const data = await compressed.blob.arrayBuffer()
    const hash = await sha256Hex(data)
    const existing = await this.db.media.get(hash)
    if (existing) {
      return { hash }
    }

    const meta: MediaMeta = {
      hash,
      mime: compressed.mime,
      bytes: data.byteLength,
      width: compressed.width,
      height: compressed.height,
      createdAt: new Date().toISOString(),
    }
    await this.db.transaction('rw', this.db.media, this.db.blobs, async () => {
      await this.db.media.put(meta)
      await this.db.blobs.put({ hash, data })
    })
    return { hash }
  }

  async get(hash: string): Promise<Blob | undefined> {
    const meta = await this.db.media.get(hash)
    let row = await this.db.blobs.get(hash)
    if (!row && meta && this.fetchMissingBlob) {
      // 同步后只有 manifest 元数据、图片字节按需懒下载
      try {
        await this.fetchMissingBlob(hash)
      } catch {
        // 下载失败按缺失处理，由 UI 显示占位
      }
      row = await this.db.blobs.get(hash)
    }
    if (!row) {
      return undefined
    }
    return new Blob([row.data], { type: meta?.mime ?? 'application/octet-stream' })
  }

  async getMeta(hash: string): Promise<MediaMeta | undefined> {
    return this.db.media.get(hash)
  }

  async remove(hash: string): Promise<void> {
    await this.db.transaction('rw', this.db.media, this.db.blobs, async () => {
      await this.db.media.delete(hash)
      await this.db.blobs.delete(hash)
    })
  }
}
