import { strToU8, zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'
import type { LocalDataLayer } from '@/data/local'
import type { ImageCompressor } from '@/data/local/media-repository'
import { getTombstones } from '@/data/local/sync-state'
import type { Show } from '@/domain/types'
import {
  cleanupLayers,
  createShow,
  createTestLayer,
  expectAppError,
  must,
  resolveRefs,
} from './helpers'

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function zipBlob(files: Record<string, Uint8Array | string>): Blob {
  const input: Record<string, Uint8Array> = {}
  for (const [name, content] of Object.entries(files)) {
    input[name] = typeof content === 'string' ? strToU8(content) : content
  }
  return new Blob([bytesToArrayBuffer(zipSync(input))], { type: 'application/zip' })
}

async function blobText(blob: Blob): Promise<string> {
  return new TextDecoder().decode(await blob.arrayBuffer())
}

interface SourceData {
  layer: LocalDataLayer
  show: Show
  conflict: Show
  purgedShowId: string
  artistId: string
  tagId: string
  coverHash: string
  seatHash: string
}

function createCompressor(): { compress: ImageCompressor; setPayload: (value: string) => void } {
  let payload = 'cover-bytes'
  const compress: ImageCompressor = () => {
    const bytes = new TextEncoder().encode(payload)
    return Promise.resolve({
      blob: new Blob([bytes], { type: 'image/webp' }),
      mime: 'image/webp',
      width: 800,
      height: 600,
    })
  }
  return { compress, setPayload: (value: string) => (payload = value) }
}

async function buildSource(): Promise<SourceData> {
  let tick = Date.parse('2026-12-16T10:00:00.000Z')
  const nowIso = () => new Date((tick += 1000)).toISOString()
  const { compress, setPayload } = createCompressor()
  const layer = await createTestLayer({ compress, nowIso })
  const refs = await resolveRefs(layer)
  const [artist] = await layer.dict.ensure('artist', ['李健'])
  const artistItem = must(artist)
  await layer.dict.update('artist', artistItem.id, {
    profile: { note: '健哥', members: [{ id: 'm1', name: '乐队成员' }] },
  })
  const [tag] = await layer.dict.ensure('tag', ['巡演'])
  const tagItem = must(tag)

  setPayload('cover-bytes')
  const cover = await layer.media.save(new Blob(['raw-cover']), 'cover')
  setPayload('seat-bytes')
  const seatMap = await layer.media.save(new Blob(['raw-seat']), 'seatMap')

  const show = await createShow(
    layer,
    {
      title: '李健「万物安生时」',
      artistIds: [artistItem.id],
      tagIds: [tagItem.id],
      cover,
      seatMap,
      startAt: '2026-12-20T19:30',
      memorialText: '第 100 场',
      price: { amountMinor: 68000, currency: 'CNY' },
      setlist: {
        chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
        songs: [{ id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 }],
      },
    },
    refs,
  )

  const toPurge = await createShow(layer, { title: '已彻底删除的演出' }, refs)
  await layer.shows.softDelete(toPurge.id)
  await layer.shows.purge(toPurge.id)

  const conflict = await createShow(
    layer,
    { title: '远程原始版本', startAt: '2026-12-22T19:30' },
    refs,
  )

  await layer.settings.patch({
    currency: 'JPY',
    showMemorialBadge: false,
    channelSuggestionDismissed: true,
  })

  return {
    layer,
    show,
    conflict,
    purgedShowId: toPurge.id,
    artistId: artistItem.id,
    tagId: tagItem.id,
    coverHash: cover.hash,
    seatHash: seatMap.hash,
  }
}

describe('CatalogExporter：ZIP 导出与 replace 导入', () => {
  afterEach(async () => {
    await cleanupLayers()
  })

  it('导出 ZIP 并完整恢复到空库（演出 / 艺人 / 枚举 / 图片 / 设置 / 墓碑）', async () => {
    const source = await buildSource()
    const zip = await source.layer.exporter.exportZip()
    expect(zip.size).toBeGreaterThan(0)
    expect(zip.type).toBe('application/zip')

    const target = await createTestLayer({ compress: createCompressor().compress })
    const result = await target.exporter.importZip(zip, 'replace')
    expect(result.mode).toBe('replace')
    expect(result.shows).toBe(2)
    expect(result.artists).toBe(1)
    expect(result.enums).toBeGreaterThanOrEqual(26)
    expect(result.blobs).toBe(2)

    const shows = await target.shows.listAll()
    expect(shows).toHaveLength(2)
    const imported = must(await target.shows.get(source.show.id))
    expect(imported.title).toBe('李健「万物安生时」')
    expect(imported.memorialText).toBe('第 100 场')
    expect(imported.cover).toEqual({ hash: source.coverHash })
    expect(imported.seatMap).toEqual({ hash: source.seatHash })
    expect(imported.artistIds).toEqual([source.artistId])
    expect(imported.tagIds).toEqual([source.tagId])
    expect(imported.setlist.songs[0]?.title).toBe('贝加尔湖畔')
    expect(imported.price).toEqual({ amountMinor: 68000, currency: 'CNY' })

    await target.dict.preload()
    const artist = must(await target.dict.resolve('artist', source.artistId))
    expect(artist.label).toBe('李健')
    expect(artist.profile?.note).toBe('健哥')
    expect(artist.profile?.members).toEqual([{ id: 'm1', name: '乐队成员' }])

    const coverBlob = must(await target.media.get(source.coverHash))
    expect(await blobText(coverBlob)).toBe('cover-bytes')
    const seatBlob = must(await target.media.get(source.seatHash))
    expect(await blobText(seatBlob)).toBe('seat-bytes')
    expect(await target.media.getMeta(source.coverHash)).toMatchObject({
      mime: 'image/webp',
      bytes: 11,
      width: 800,
      height: 600,
    })

    const settings = await target.settings.get()
    expect(settings.currency).toBe('JPY')
    expect(settings.showMemorialBadge).toBe(false)
    expect(settings.channelSuggestionDismissed).toBe(true)
    expect(settings.chipBar).toHaveLength(5)

    const tombstones = await getTombstones(target.db)
    expect(tombstones[source.purgedShowId]).toBeTruthy()
    const cards = await target.queries.listCards()
    expect(cards.map((card) => card.title).sort()).toEqual(['李健「万物安生时」', '远程原始版本'])
    expect(cards.find((card) => card.id === source.show.id)?.artistLabels).toEqual(['李健'])
  })

  it('replace 会清空目标库原有数据', async () => {
    const source = await buildSource()
    const zip = await source.layer.exporter.exportZip()
    const target = await createTestLayer()
    const refs = await resolveRefs(target)
    const local = await createShow(target, { title: '目标库原有演出' }, refs)

    await target.exporter.importZip(zip, 'replace')
    expect(await target.shows.get(local.id)).toBeUndefined()
    expect(await target.shows.get(source.show.id)).toBeDefined()
  })
})

describe('CatalogExporter：merge 导入', () => {
  afterEach(async () => {
    await cleanupLayers()
  })

  it('按记录 LWW 合并：保留本地独有、较新覆盖较旧、墓碑删除旧记录、本地设置不变', async () => {
    const source = await buildSource()
    const zip = await source.layer.exporter.exportZip()

    let tick = Date.parse('2026-12-01T00:00:00.000Z')
    const target = await createTestLayer({ nowIso: () => new Date((tick += 1000)).toISOString() })
    const refs = await resolveRefs(target)
    const localOnly = await createShow(target, { title: '本地独有演出' }, refs)

    // 同 id 旧记录：会被远程较新版本覆盖
    const remoteShowId = source.show.id
    await target.db.shows.put({
      ...source.show,
      title: '本地旧版本',
      updatedAt: '2020-01-01T00:00:00.000Z',
    })

    // 同 id 但本地更新：合并后保留本地版本
    await target.db.shows.put({
      ...source.conflict,
      title: '本地较新版本',
      updatedAt: '2030-01-01T00:00:00.000Z',
    })

    // 同 id 已被远程彻底删除：墓碑晚于本地记录 → 删除
    const localForPurge = await createShow(target, { title: '本地待清除' }, refs)
    await target.db.shows.put({
      ...localForPurge,
      id: source.purgedShowId,
      updatedAt: '2026-11-01T00:00:00.000Z',
    })

    await target.settings.patch({ currency: 'EUR' })

    const result = await target.exporter.importZip(zip, 'merge')
    expect(result.mode).toBe('merge')
    expect(result.blobs).toBe(2)

    const keptLocal = must(await target.shows.get(localOnly.id))
    expect(keptLocal.title).toBe('本地独有演出')

    const overwritten = must(await target.shows.get(remoteShowId))
    expect(overwritten.title).toBe('李健「万物安生时」')
    expect(overwritten.updatedAt).toBe(source.show.updatedAt)

    const localNewer = must(await target.shows.get(source.conflict.id))
    expect(localNewer.title).toBe('本地较新版本')

    expect(await target.shows.get(source.purgedShowId)).toBeUndefined()
    const tombstones = await getTombstones(target.db)
    expect(tombstones[source.purgedShowId]).toBeTruthy()

    const settings = await target.settings.get()
    expect(settings.currency).toBe('EUR')

    // 图片二进制随合并写入本地；再次合并不重复写入
    expect(await blobText(must(await target.media.get(source.coverHash)))).toBe('cover-bytes')
    expect(await blobText(must(await target.media.get(source.seatHash)))).toBe('seat-bytes')
    const second = await target.exporter.importZip(zip, 'merge')
    expect(second.blobs).toBe(0)
  })
})

describe('CatalogExporter：异常输入', () => {
  afterEach(async () => {
    await cleanupLayers()
  })

  it('非法 ZIP / 缺少 manifest / 非法 JSON / 版本过高分别报错', async () => {
    const layer = await createTestLayer()
    await expectAppError(layer.exporter.importZip(new Blob(['not a zip']), 'merge'), 'validation')
    await expectAppError(
      layer.exporter.importZip(zipBlob({ 'other.txt': 'x' }), 'merge'),
      'validation',
    )
    await expectAppError(
      layer.exporter.importZip(zipBlob({ 'manifest.json': 'not json' }), 'merge'),
      'validation',
    )
    const higher = JSON.stringify({
      schemaVersion: 99,
      shows: {},
      artists: {},
      enums: {},
      media: {},
      tombstones: {},
    })
    const error = await expectAppError(
      layer.exporter.importZip(zipBlob({ 'manifest.json': higher }), 'replace'),
      'precondition',
    )
    expect(error.message).toContain('升级')
  })
})
