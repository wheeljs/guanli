import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { IMAGE_QUALITY, MEDIA_MAX_EDGE } from '@/data/local/image'
import { sha256Hex, type ImageCompressor } from '@/data/local/media-repository'
import { cleanupLayers, createTestLayer } from './helpers'
import type { LocalDataLayer } from '@/data/local'

async function blobText(blob: Blob): Promise<string> {
  return new TextDecoder().decode(await blob.arrayBuffer())
}

describe('图片管线常量与哈希', () => {
  it('压缩目标：封面 1600 / 座位图 2048，质量 0.8', () => {
    expect(MEDIA_MAX_EDGE).toEqual({ cover: 1600, seatMap: 2048 })
    expect(IMAGE_QUALITY).toBe(0.8)
  })

  it('sha256Hex 输出小写十六进制（标准测试向量）', async () => {
    const bytes = new TextEncoder().encode('abc')
    const hash = await sha256Hex(bytes.buffer)
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('LocalMediaRepository', () => {
  let layer: LocalDataLayer
  let payload: string
  let compressedSize: number

  const fakeCompress: ImageCompressor = () => {
    const bytes = new TextEncoder().encode(payload)
    compressedSize = bytes.byteLength
    return Promise.resolve({
      blob: new Blob([bytes], { type: 'image/webp' }),
      mime: 'image/webp',
      width: 1600,
      height: 900,
    })
  }

  beforeEach(async () => {
    payload = 'image-bytes-1'
    layer = await createTestLayer({ compress: fakeCompress })
  })

  afterEach(async () => {
    await cleanupLayers()
  })

  it('save 压缩后按内容哈希存储并返回引用；相同字节去重只存一份', async () => {
    const ref1 = await layer.media.save(new Blob(['raw-a']), 'cover')
    const expected = await sha256Hex(new TextEncoder().encode('image-bytes-1').buffer)
    expect(ref1).toEqual({ hash: expected })
    expect(await layer.db.media.count()).toBe(1)
    expect(await layer.db.blobs.count()).toBe(1)

    const ref2 = await layer.media.save(new Blob(['raw-b']), 'seatMap')
    expect(ref2.hash).toBe(ref1.hash)
    expect(await layer.db.media.count()).toBe(1)
    expect(await layer.db.blobs.count()).toBe(1)

    const meta = await layer.media.getMeta(ref1.hash)
    expect(meta).toMatchObject({
      hash: ref1.hash,
      mime: 'image/webp',
      bytes: compressedSize,
      width: 1600,
      height: 900,
    })
    expect(meta?.createdAt).toBeTruthy()
  })

  it('不同字节生成不同哈希并分别存储；get 读回原始压缩内容', async () => {
    const ref1 = await layer.media.save(new Blob(['x']), 'cover')
    payload = 'image-bytes-2'
    const ref2 = await layer.media.save(new Blob(['y']), 'cover')
    expect(ref2.hash).not.toBe(ref1.hash)
    expect(await layer.db.media.count()).toBe(2)

    const stored = await layer.media.get(ref2.hash)
    expect(stored).toBeDefined()
    expect(await blobText(stored as Blob)).toBe('image-bytes-2')
    expect(await layer.media.get('missing')).toBeUndefined()
    expect(await layer.media.getMeta('missing')).toBeUndefined()
  })

  it('remove 删除元数据与二进制；缺失 hash 不报错', async () => {
    const ref = await layer.media.save(new Blob(['x']), 'cover')
    await layer.media.remove(ref.hash)
    expect(await layer.media.getMeta(ref.hash)).toBeUndefined()
    expect(await layer.media.get(ref.hash)).toBeUndefined()
    expect(await layer.db.blobs.count()).toBe(0)
    await expect(layer.media.remove(ref.hash)).resolves.toBeUndefined()
  })
})
