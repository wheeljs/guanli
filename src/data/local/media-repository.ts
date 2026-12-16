import type { MediaKind, MediaRepository } from '@/data/ports/media'
import type { MediaMeta, MediaRef } from '@/domain/types'
import type { AppDatabase } from './db'
import { compressImage, type CompressedImage } from './image'

export type ImageCompressor = (file: Blob, kind: MediaKind) => Promise<CompressedImage>

export interface LocalMediaRepositoryOptions {
  compress?: ImageCompressor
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

  constructor(db: AppDatabase, options: LocalMediaRepositoryOptions = {}) {
    this.db = db
    this.compress = options.compress ?? compressImage
  }

  async save(file: Blob, kind: MediaKind): Promise<MediaRef> {
    const compressed = await this.compress(file, kind)
    const data = await compressed.blob.arrayBuffer()
    const hash = await sha256Hex(data)
    const existing = await this.db.media.get(hash)
    if (existing) return { hash }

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
    const [row, meta] = await Promise.all([this.db.blobs.get(hash), this.db.media.get(hash)])
    if (!row) return undefined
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
