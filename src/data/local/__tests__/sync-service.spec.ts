import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'

import { makeShow } from '@/domain/__tests__/fixtures'
import { createLocalDataLayer, type LocalDataLayer } from '@/data/local'
import { AppError } from '@/data/ports/errors'
import type { SyncAdapter, SyncAdapterCapabilities, WebDavConfig } from '@/data/ports/sync'
import type { SyncManifest } from '@/data/sync/manifest'
import type { Show } from '@/domain/types'

class MemoryAdapter implements SyncAdapter {
  readonly capabilities: SyncAdapterCapabilities = { binary: true, conditionalWrite: true }
  manifestBytes: Uint8Array | null = null
  etag: string | null = null
  readonly blobs = new Map<string, Uint8Array>()
  readonly calls: string[] = []
  putManifestCount = 0
  putBlobCount = 0
  getBlobCount = 0
  getError: AppError | null = null
  preconditionFailures = 0

  testConnection(): Promise<void> {
    this.calls.push('testConnection')
    return Promise.resolve()
  }

  getManifest(): Promise<{ bytes: Uint8Array; etag?: string } | null> {
    this.calls.push('getManifest')
    if (this.getError) {
      return Promise.reject(this.getError)
    }
    if (!this.manifestBytes) {
      return Promise.resolve(null)
    }
    return Promise.resolve({ bytes: this.manifestBytes.slice(), etag: this.etag ?? undefined })
  }

  putManifest(bytes: Uint8Array, ifMatch?: string): Promise<{ etag?: string }> {
    this.putManifestCount += 1
    this.calls.push(`putManifest:${ifMatch ?? ''}`)
    if (this.preconditionFailures > 0) {
      this.preconditionFailures -= 1
      this.etag = `"remote-${this.putManifestCount}"`
      return Promise.reject(new AppError('precondition', '远端数据已被其他设备更新'))
    }
    if (ifMatch && ifMatch !== this.etag) {
      return Promise.reject(new AppError('precondition', '远端数据已被其他设备更新'))
    }
    this.manifestBytes = bytes.slice()
    this.etag = `"v${this.putManifestCount}"`
    return Promise.resolve({ etag: this.etag })
  }

  blobExists(hash: string): Promise<boolean> {
    this.calls.push(`blobExists:${hash}`)
    return Promise.resolve(this.blobs.has(hash))
  }

  putBlob(hash: string, bytes: Uint8Array): Promise<void> {
    this.putBlobCount += 1
    this.calls.push(`putBlob:${hash}`)
    this.blobs.set(hash, bytes.slice())
    return Promise.resolve()
  }

  getBlob(hash: string): Promise<Uint8Array> {
    this.getBlobCount += 1
    this.calls.push(`getBlob:${hash}`)
    const bytes = this.blobs.get(hash)
    if (!bytes) {
      return Promise.reject(new AppError('notFound', '图片不存在或尚未上传'))
    }
    return Promise.resolve(bytes.slice())
  }

  seedManifest(manifest: SyncManifest, etag = '"remote-0"'): void {
    this.manifestBytes = new TextEncoder().encode(JSON.stringify(manifest))
    this.etag = etag
  }

  manifest(): SyncManifest | null {
    if (!this.manifestBytes) {
      return null
    }
    return JSON.parse(new TextDecoder().decode(this.manifestBytes)) as SyncManifest
  }
}

let seq = 0
const layers: LocalDataLayer[] = []

function uniqueDbName(): string {
  seq += 1
  return `test-m5-sync-${Date.now()}-${seq}`
}

async function createLayer(
  adapter: MemoryAdapter,
  options: { autoSync?: boolean; autoSyncDebounceMs?: number } = {},
): Promise<LocalDataLayer> {
  const layer = await createLocalDataLayer({
    dbName: uniqueDbName(),
    syncAdapterFactory: () => adapter,
    compress: () => Promise.resolve(createCompressed()),
    autoSync: options.autoSync,
    autoSyncDebounceMs: options.autoSyncDebounceMs,
  })
  layers.push(layer)
  return layer
}

let imageSeq = 0
function createCompressed(seed = 'image-bytes'): {
  blob: Blob
  mime: string
  width: number
  height: number
} {
  imageSeq += 1
  return {
    blob: new Blob([new TextEncoder().encode(`${seed}-${imageSeq}`)]),
    mime: 'image/webp',
    width: 1600,
    height: 900,
  }
}

const config: WebDavConfig = {
  baseUrl: 'https://dav.example.com/dav/',
  username: 'alice',
  password: 'secret',
  basePath: 'guanli-data',
  syncBlobs: true,
}

async function seedShow(
  layer: LocalDataLayer,
  overrides: { title?: string; cover?: { hash: string } | null } = {},
): Promise<Show> {
  const [city] = await layer.dict.ensure('city', ['上海'])
  const [venue] = await layer.dict.ensure('venue', ['梅赛德斯-奔驰文化中心'])
  const types = await layer.dict.list('showType', { includeHidden: true })
  const statuses = await layer.dict.list('showStatus', { includeHidden: true })
  const type = types.find((item) => item.label === '演唱会') ?? types[0]
  const status = statuses.find((item) => item.builtinCode === 'status.normal')
  if (!city || !venue || !type || !status) {
    throw new Error('基础枚举未就绪')
  }
  return layer.shows.create({
    title: overrides.title ?? '测试演出',
    cityId: city.id,
    venueId: venue.id,
    typeId: type.id,
    statusId: status.id,
    startAt: '2026-12-20T19:30',
    cover: overrides.cover ?? null,
  })
}

function makeManifest(overrides: Partial<SyncManifest> = {}): SyncManifest {
  return {
    schemaVersion: 1,
    generatedBy: 'remote-device',
    generatedAt: '2026-12-16T09:00:00.000Z',
    shows: {},
    artists: {},
    enums: {},
    media: {},
    settings: {},
    tombstones: {},
    ...overrides,
  }
}

async function waitFor(condition: () => boolean, timeoutMs = 1500): Promise<void> {
  const started = Date.now()
  while (!condition() && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

afterEach(async () => {
  for (const layer of layers.splice(0)) {
    const name = layer.db.name
    layer.close()
    await Dexie.delete(name).catch(() => undefined)
  }
})

describe('LocalSyncService', () => {
  it('配置读写：裁剪空白并规范 basePath；传 null 清除配置', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    expect(await layer.sync.getConfig()).toBeNull()
    expect((await layer.sync.getStatus()).configured).toBe(false)

    await layer.sync.saveConfig({
      baseUrl: ' https://dav.example.com/dav/ ',
      username: ' alice ',
      password: ' p ',
      basePath: ' /data/ ',
      syncBlobs: false,
    })
    expect(await layer.sync.getConfig()).toEqual({
      baseUrl: 'https://dav.example.com/dav/',
      username: 'alice',
      password: ' p ',
      basePath: 'data',
      syncBlobs: false,
    })
    expect((await layer.sync.getStatus()).configured).toBe(true)

    await layer.sync.saveConfig(null)
    expect(await layer.sync.getConfig()).toBeNull()
  })

  it('测试连接使用传入配置或已保存配置；未配置时拒绝', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    await expect(layer.sync.testConnection()).rejects.toMatchObject({ code: 'validation' })
    await layer.sync.saveConfig(config)
    await layer.sync.testConnection()
    await layer.sync.testConnection({ ...config, username: 'bob' })
    expect(adapter.calls.filter((call) => call === 'testConnection')).toHaveLength(2)
  })

  it('首次同步：推送本地演出、枚举与设置，并记录同步状态', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    const show = await seedShow(layer, { title: '李健演唱会' })
    await layer.settings.patch({ currency: 'USD' })
    await layer.sync.saveConfig(config)

    const outcome = await layer.sync.syncNow()
    expect(outcome.shows).toBe(1)
    expect(outcome.blobsUploaded).toBe(0)
    expect(adapter.manifest()?.shows[show.id]?.title).toBe('李健演唱会')
    expect(adapter.manifest()?.settings.currency).toBe('USD')
    expect(adapter.manifest()?.settingsUpdatedAt).toBeTruthy()
    expect(adapter.manifest()?.generatedBy).toBeTruthy()
    expect(Object.keys(adapter.manifest()?.enums ?? {}).length).toBeGreaterThan(0)

    const status = await layer.sync.getStatus()
    expect(status.configured).toBe(true)
    expect(status.lastSyncAt).toBe(outcome.lastSyncAt)
    expect(status.lastError).toBeNull()
  })

  it('合并：远端较新记录胜出、远端新增入库、墓碑删除本地记录、设置按时间取新', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    const localShow = await seedShow(layer, { title: '本地场' })
    const purgedShow = await seedShow(layer, { title: '将被彻底删除' })
    await layer.sync.saveConfig(config)

    const remoteOnly = makeShow({
      id: 'remote-only',
      title: '远端新增场',
      updatedAt: '2090-01-01T00:00:00.000Z',
    })
    const remoteRenamed: Show = {
      ...localShow,
      title: '远端改名',
      updatedAt: '2099-01-01T00:00:00.000Z',
    }
    adapter.seedManifest(
      makeManifest({
        shows: { [remoteRenamed.id]: remoteRenamed, [remoteOnly.id]: remoteOnly },
        tombstones: { [purgedShow.id]: '2099-01-01T00:00:00.000Z' },
        settings: { currency: 'EUR' },
        settingsUpdatedAt: '2020-01-01T00:00:00.000Z',
      }),
    )

    const outcome = await layer.sync.syncNow()
    expect(outcome.shows).toBe(2)

    expect((await layer.shows.get(localShow.id))?.title).toBe('远端改名')
    expect((await layer.shows.get('remote-only'))?.title).toBe('远端新增场')
    expect(await layer.shows.get(purgedShow.id)).toBeUndefined()
    expect((await layer.settings.get()).currency).toBe('EUR')

    const remote = adapter.manifest()
    expect(remote?.shows[localShow.id]?.title).toBe('远端改名')
    expect(remote?.shows['remote-only']?.title).toBe('远端新增场')
    expect(remote?.tombstones[purgedShow.id]).toBe('2099-01-01T00:00:00.000Z')
    expect(remote?.settings.currency).toBe('EUR')
    expect(remote?.settingsUpdatedAt).toBe('2020-01-01T00:00:00.000Z')

    // 本地更新设置后重新同步：设置比远端新时以本地为准推送
    await layer.settings.patch({ currency: 'JPY' })
    await layer.sync.syncNow()
    expect(adapter.manifest()?.settings.currency).toBe('JPY')
    expect((await layer.settings.get()).currency).toBe('JPY')
  })

  it('远端变更导致 412 时重新拉取合并并重试；连续失败则记录错误', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    await seedShow(layer, { title: '重试成功' })
    await layer.sync.saveConfig(config)

    adapter.preconditionFailures = 1
    const outcome = await layer.sync.syncNow()
    expect(outcome.shows).toBe(1)
    expect(adapter.putManifestCount).toBe(2)
    expect(adapter.calls.filter((call) => call === 'getManifest')).toHaveLength(2)

    const alwaysFail = new MemoryAdapter()
    alwaysFail.preconditionFailures = 5
    const layer2 = await createLayer(alwaysFail)
    await seedShow(layer2, { title: '始终冲突' })
    await layer2.sync.saveConfig(config)
    await expect(layer2.sync.syncNow()).rejects.toMatchObject({ code: 'precondition' })
    expect(alwaysFail.putManifestCount).toBe(3)
    const status = await layer2.sync.getStatus()
    expect(status.lastSyncAt).toBeNull()
    expect(status.lastError).toContain('已被其他设备更新')
  })

  it('图片同步：首次直接上传，后续同步不重复 HEAD；只有新增图片才检查一次远端', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    const refA = await layer.media.save(new Blob(['a']), 'cover')
    const show = await seedShow(layer, { title: '两张封面替换', cover: refA })
    await layer.sync.saveConfig(config)
    const blobExistsCount = () =>
      adapter.calls.filter((call) => call.startsWith('blobExists:')).length

    const first = await layer.sync.syncNow()
    expect(first.blobsUploaded).toBe(1)
    expect(adapter.putBlobCount).toBe(1)
    expect(blobExistsCount()).toBe(0)

    const second = await layer.sync.syncNow()
    expect(second.blobsUploaded).toBe(0)
    expect(adapter.putBlobCount).toBe(1)
    expect(blobExistsCount()).toBe(0)

    const refB = await layer.media.save(new Blob(['b']), 'cover')
    await layer.shows.update(show.id, { cover: refB })
    const third = await layer.sync.syncNow()
    expect(third.blobsUploaded).toBe(1)
    expect(adapter.putBlobCount).toBe(2)
    expect(blobExistsCount()).toBe(1)

    const fourth = await layer.sync.syncNow()
    expect(fourth.blobsUploaded).toBe(0)
    expect(adapter.putBlobCount).toBe(2)
    expect(blobExistsCount()).toBe(1)

    // 远端被清空（manifest 消失）时清掉缓存，直接重传，不浪费 HEAD
    adapter.manifestBytes = null
    adapter.etag = null
    adapter.blobs.clear()
    const fifth = await layer.sync.syncNow()
    expect(fifth.blobsUploaded).toBe(1)
    expect(adapter.putBlobCount).toBe(3)
    expect(blobExistsCount()).toBe(1)
  })

  it('图片同步：仅上传被引用且远端缺失的 blob；新设备按需懒下载', async () => {
    const adapter = new MemoryAdapter()
    const layerA = await createLayer(adapter)
    const ref = await layerA.media.save(new Blob(['raw']), 'cover')
    const show = await seedShow(layerA, { title: '带封面的演出', cover: ref })
    await layerA.sync.saveConfig(config)

    const first = await layerA.sync.syncNow()
    expect(first.blobsUploaded).toBe(1)
    expect(adapter.putBlobCount).toBe(1)
    expect(adapter.blobs.has(ref.hash)).toBe(true)
    expect(adapter.manifest()?.media[ref.hash]).toBeDefined()

    const second = await layerA.sync.syncNow()
    expect(second.blobsUploaded).toBe(0)
    expect(adapter.putBlobCount).toBe(1)

    // 设备 B：同步只拿元数据，图片在首次读取时懒下载
    const layerB = await createLayer(adapter)
    await layerB.sync.saveConfig(config)
    await layerB.sync.syncNow()
    expect((await layerB.shows.get(show.id))?.cover?.hash).toBe(ref.hash)
    expect(await layerB.db.blobs.get(ref.hash)).toBeUndefined()
    expect(adapter.getBlobCount).toBe(0)

    const blobB = await layerB.media.get(ref.hash)
    expect(adapter.getBlobCount).toBe(1)
    const blobA = await layerA.media.get(ref.hash)
    if (!blobA || !blobB) {
      throw new Error('图片读取失败')
    }
    expect(Array.from(new Uint8Array(await blobB.arrayBuffer()))).toEqual(
      Array.from(new Uint8Array(await blobA.arrayBuffer())),
    )
    expect(await layerB.db.blobs.get(ref.hash)).toBeDefined()

    // 再次读取不再下载
    await layerB.media.get(ref.hash)
    expect(adapter.getBlobCount).toBe(1)

    // 设备 B 已从远端下载过该图，再次同步不再 HEAD 检查
    await layerB.sync.syncNow()
    expect(adapter.calls.filter((call) => call === `blobExists:${ref.hash}`)).toHaveLength(0)
  })

  it('关闭图片同步时只同步元数据，不上传 blob', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    const ref = await layer.media.save(new Blob(['raw']), 'cover')
    await seedShow(layer, { title: '不传图片', cover: ref })
    await layer.sync.saveConfig({ ...config, syncBlobs: false })
    const outcome = await layer.sync.syncNow()
    expect(outcome.blobsUploaded).toBe(0)
    expect(adapter.putBlobCount).toBe(0)
    expect(adapter.manifest()?.media[ref.hash]).toBeDefined()
  })

  it('同步失败写入 lastError 且不丢本地数据', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter)
    const show = await seedShow(layer, { title: '本地数据' })
    await layer.sync.saveConfig(config)
    adapter.getError = new AppError('auth', 'WebDAV 认证失败，请检查账号与应用密码')

    await expect(layer.sync.syncNow()).rejects.toMatchObject({ code: 'auth' })
    const status = await layer.sync.getStatus()
    expect(status.lastError).toContain('认证失败')
    expect(status.lastSyncAt).toBeNull()
    expect((await layer.shows.get(show.id))?.title).toBe('本地数据')
  })

  it('开启自动同步后，本地写入经防抖自动推送', async () => {
    const adapter = new MemoryAdapter()
    const layer = await createLayer(adapter, { autoSync: true, autoSyncDebounceMs: 60 })
    await layer.sync.saveConfig(config)
    await seedShow(layer, { title: '自动同步场' })
    expect(adapter.putManifestCount).toBe(0)

    await waitFor(() => adapter.putManifestCount > 0)
    expect(adapter.putManifestCount).toBe(1)
    expect((await layer.sync.getStatus()).lastSyncAt).not.toBeNull()
    expect(Object.values(adapter.manifest()?.shows ?? {})[0]?.title).toBe('自动同步场')
  })
})
