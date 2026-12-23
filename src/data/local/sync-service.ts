import { strFromU8, strToU8 } from 'fflate'

import { AppError, isAppError, toAppError } from '@/data/ports/errors'
import { WebDavAdapter } from '@/data/remote/webdav-adapter'
import { plainCodec, type SyncCodec } from '@/data/sync/codec'
import {
  SCHEMA_VERSION,
  manifestSettingsToSettings,
  settingsToManifestSettings,
  validateManifest,
  type SyncManifest,
} from '@/data/sync/manifest'
import { remapChipBarSeededStatuses } from '@/data/sync/enum-dedupe'
import { mergeSnapshots, type MergedSnapshot, type SnapshotCollections } from '@/data/sync/merge'
import { createDefaultSettings, LocalSettingsRepository } from './settings-repository'
import {
  getOrCreateDeviceId,
  getSyncStateValue,
  getTombstones,
  setSyncStateValue,
} from './sync-state'
import type { AppDatabase } from './db'
import type { Artist, EnumItem, MediaMeta, Settings, Show } from '@/domain/types'
import type {
  SyncAdapter,
  SyncOutcome,
  SyncService,
  SyncStatus,
  WebDavConfig,
} from '@/data/ports/sync'
import type { DictService } from '@/data/ports/dict'

const CONFIG_KEY = 'webdavConfig'
const SYNCED_BLOBS_KEY = 'syncedBlobs'
const MAX_ATTEMPTS = 3

interface SyncedBlobsState {
  remoteKey: string
  hashes: Set<string>
}

/** 按远端目标区分已确认上传的图片，避免切换数据源后误跳过上传 */
function remoteKeyOf(config: WebDavConfig): string {
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, '')
  const basePath = config.basePath.trim().replace(/^\/+|\/+$/g, '')
  return `${baseUrl}|${basePath}|${config.username.trim().toLowerCase()}`
}

export interface LocalSyncServiceOptions {
  adapterFactory?: (config: WebDavConfig) => SyncAdapter
  codec?: SyncCodec
  now?: () => string
  dict?: DictService
  onDataChanged?: () => void | Promise<void>
  /** 写回本地提交后回调（用于跨标签页数据变更通知） */
  onWrite?: () => void
  /** 是否在本地写操作后防抖自动推送（默认关闭；应用入口开启） */
  autoSync?: boolean
  /** 自动推送防抖延迟（毫秒），默认 30000 */
  autoSyncDebounceMs?: number
}

function indexById<T extends { id: string }>(items: readonly T[]): Record<string, T> {
  const result: Record<string, T> = {}
  for (const item of items) {
    result[item.id] = item
  }
  return result
}

function indexByHash(items: readonly MediaMeta[]): Record<string, MediaMeta> {
  const result: Record<string, MediaMeta> = {}
  for (const item of items) {
    result[item.hash] = item
  }
  return result
}

function collectReferencedHashes(shows: Record<string, Show>): string[] {
  const hashes = new Set<string>()
  for (const show of Object.values(shows)) {
    if (show.cover?.hash) {
      hashes.add(show.cover.hash)
    }
    if (show.seatMap?.hash) {
      hashes.add(show.seatMap.hash)
    }
  }
  return Array.from(hashes)
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function normalizeConfig(config: WebDavConfig): WebDavConfig {
  return {
    baseUrl: config.baseUrl.trim(),
    username: config.username.trim(),
    password: config.password,
    basePath: config.basePath.trim().replace(/^\/+|\/+$/g, '') || 'guanli-data',
    syncBlobs: config.syncBlobs,
  }
}

interface LocalSide extends SnapshotCollections {
  deviceId: string
  settings: Settings
}

/**
 * 本地同步服务：
 * - 配置与同步状态存放在 syncState 表（密码明文存本机 IndexedDB，界面需说明）
 * - 一次同步：GET manifest → 合并（记录级 LWW + 墓碑）→ 写回本地 → 上传缺失 blob（缓存已确认存在的 hash，避免每次同步逐张 HEAD）→ PUT manifest（If-Match，412 最多重试 3 次）
 * - 图片懒下载：媒体读取本地缺失时通过 downloadBlob 按需从远端拉取
 */
export class LocalSyncService implements SyncService {
  private readonly db: AppDatabase
  private readonly adapterFactory: (config: WebDavConfig) => SyncAdapter
  private readonly codec: SyncCodec
  private readonly now: () => string
  private readonly dict?: DictService
  private readonly onDataChanged?: () => void | Promise<void>
  private readonly onWrite?: () => void
  private readonly autoSync: boolean
  private readonly autoSyncDebounceMs: number
  private readonly settingsRepository: LocalSettingsRepository
  private running: Promise<SyncOutcome> | null = null
  private autoTimer: ReturnType<typeof setTimeout> | null = null
  private applying = false

  constructor(db: AppDatabase, options: LocalSyncServiceOptions = {}) {
    this.db = db
    this.adapterFactory = options.adapterFactory ?? ((config) => new WebDavAdapter(config))
    this.codec = options.codec ?? plainCodec
    this.now = options.now ?? (() => new Date().toISOString())
    this.dict = options.dict
    this.onDataChanged = options.onDataChanged
    this.onWrite = options.onWrite
    this.autoSync = options.autoSync ?? false
    this.autoSyncDebounceMs = options.autoSyncDebounceMs ?? 30_000
    this.settingsRepository = new LocalSettingsRepository(db)
    if (this.autoSync) {
      this.installWriteHooks()
    }
  }

  async getConfig(): Promise<WebDavConfig | null> {
    const stored = await getSyncStateValue<WebDavConfig>(this.db, CONFIG_KEY)
    if (!stored || typeof stored !== 'object') {
      return null
    }
    return normalizeConfig({
      baseUrl: typeof stored.baseUrl === 'string' ? stored.baseUrl : '',
      username: typeof stored.username === 'string' ? stored.username : '',
      password: typeof stored.password === 'string' ? stored.password : '',
      basePath: typeof stored.basePath === 'string' ? stored.basePath : '',
      syncBlobs: stored.syncBlobs !== false,
    })
  }

  async saveConfig(config: WebDavConfig | null): Promise<void> {
    await setSyncStateValue(this.db, CONFIG_KEY, config ? normalizeConfig(config) : null)
  }

  async getStatus(): Promise<SyncStatus> {
    const [config, lastSyncAt, lastError, deviceId] = await Promise.all([
      this.getConfig(),
      getSyncStateValue<string>(this.db, 'lastSyncAt'),
      getSyncStateValue<string>(this.db, 'lastError'),
      getOrCreateDeviceId(this.db),
    ])
    return {
      configured: Boolean(config && config.baseUrl.trim()),
      lastSyncAt: typeof lastSyncAt === 'string' && lastSyncAt ? lastSyncAt : null,
      lastError: typeof lastError === 'string' && lastError ? lastError : null,
      deviceId,
    }
  }

  async testConnection(config?: WebDavConfig): Promise<void> {
    const resolved = config ?? (await this.getConfig())
    if (!resolved || !resolved.baseUrl.trim()) {
      throw new AppError('validation', '请先填写同步网盘的服务地址')
    }
    const adapter = this.adapterFactory(normalizeConfig(resolved))
    await adapter.testConnection()
  }

  async syncNow(): Promise<SyncOutcome> {
    if (this.running) {
      return this.running
    }
    const task = this.withLock(() => this.runSyncWithState())
    this.running = task
    try {
      return await task
    } finally {
      if (this.running === task) {
        this.running = null
      }
    }
  }

  /** 按需下载远端图片到本地 blobs 表（本地已有或未配置文件时直接返回） */
  async downloadBlob(hash: string): Promise<boolean> {
    const existing = await this.db.blobs.get(hash)
    if (existing) {
      return true
    }
    const meta = await this.db.media.get(hash)
    if (!meta) {
      return false
    }
    const config = await this.getConfig()
    if (!config || !config.baseUrl.trim() || !config.syncBlobs) {
      return false
    }
    try {
      const bytes = await this.adapterFactory(config).getBlob(hash)
      await this.db.blobs.put({ hash, data: bytesToArrayBuffer(bytes) })
      await this.rememberRemoteBlob(config, hash).catch(() => undefined)
      return true
    } catch {
      return false
    }
  }

  dispose(): void {
    if (this.autoTimer) {
      clearTimeout(this.autoTimer)
      this.autoTimer = null
    }
  }

  private async withLock<T>(task: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined') {
      const locks = (navigator as Navigator & { locks?: LockManager }).locks
      if (locks && typeof locks.request === 'function') {
        return locks.request('guanli-sync', () => task())
      }
    }
    return task()
  }

  private async runSyncWithState(): Promise<SyncOutcome> {
    try {
      const outcome = await this.runSync()
      await setSyncStateValue(this.db, 'lastSyncAt', outcome.lastSyncAt)
      await setSyncStateValue(this.db, 'lastError', null)
      return outcome
    } catch (error) {
      const appError = toAppError(error)
      // 未配置数据源属于使用前提而非同步故障，不写入错误状态
      if (appError.code !== 'validation') {
        try {
          await setSyncStateValue(this.db, 'lastError', appError.message)
        } catch {
          // 写错误状态失败不遮蔽原始错误
        }
      }
      throw appError
    }
  }

  private async runSync(): Promise<SyncOutcome> {
    const config = await this.getConfig()
    if (!config || !config.baseUrl.trim()) {
      throw new AppError('validation', '请先在设置中配置同步网盘')
    }
    const adapter = this.adapterFactory(config)
    const syncedBlobs = await this.loadSyncedBlobState(config)
    let lastPrecondition: AppError | null = null

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const remoteRaw = await adapter.getManifest()
      const remoteManifest = remoteRaw ? this.parseManifest(remoteRaw.bytes) : null
      let syncedBlobsChanged = false
      if (!remoteRaw && syncedBlobs.hashes.size > 0) {
        // 远端没有 manifest（首次使用或被清空），旧的已上传记录可能已失效，重新按需上传
        syncedBlobs.hashes.clear()
        syncedBlobsChanged = true
      }
      const deviceId = await getOrCreateDeviceId(this.db)
      const local = await this.readLocalSide(deviceId)
      const localSettingsAt = (await getSyncStateValue<string>(this.db, 'settingsUpdatedAt')) ?? ''

      let merged: MergedSnapshot | SnapshotCollections
      let settingsChoice: Settings
      let settingsUpdatedAt: string | undefined

      if (remoteManifest) {
        const remoteSide = {
          shows: remoteManifest.shows,
          artists: remoteManifest.artists,
          enums: remoteManifest.enums,
          media: remoteManifest.media,
          tombstones: remoteManifest.tombstones,
          deviceId: remoteManifest.generatedBy || 'remote',
        }
        merged = mergeSnapshots(local, remoteSide)
        const remoteSettingsAt = remoteManifest.settingsUpdatedAt ?? ''
        if (remoteSettingsAt && remoteSettingsAt > localSettingsAt) {
          settingsChoice = manifestSettingsToSettings(
            remoteManifest.settings,
            createDefaultSettings(),
          )
          settingsUpdatedAt = remoteSettingsAt
        } else {
          settingsChoice = local.settings
          settingsUpdatedAt = localSettingsAt || undefined
        }
      } else {
        merged = {
          shows: local.shows,
          artists: local.artists,
          enums: local.enums,
          media: local.media,
          tombstones: local.tombstones,
        }
        settingsChoice = local.settings
        settingsUpdatedAt = localSettingsAt || undefined
      }
      const enumRemap = 'enumRemap' in merged ? merged.enumRemap : {}
      if (Object.keys(enumRemap).length > 0) {
        const remap = new Map(Object.entries(enumRemap))
        settingsChoice = {
          ...settingsChoice,
          chipBar: remapChipBarSeededStatuses(settingsChoice.chipBar, remap),
        }
      }

      await this.applyMerged(merged, settingsChoice, settingsUpdatedAt ?? null)

      let blobsUploaded = 0
      if (config.syncBlobs) {
        for (const hash of collectReferencedHashes(merged.shows)) {
          const row = await this.db.blobs.get(hash)
          if (!row) {
            continue
          }
          if (syncedBlobs.hashes.has(hash)) {
            continue
          }
          if (remoteRaw && (await adapter.blobExists(hash))) {
            syncedBlobs.hashes.add(hash)
            syncedBlobsChanged = true
            continue
          }
          await adapter.putBlob(hash, new Uint8Array(row.data))
          blobsUploaded += 1
          syncedBlobs.hashes.add(hash)
          syncedBlobsChanged = true
        }
      }
      if (syncedBlobsChanged) {
        await this.saveSyncedBlobState(syncedBlobs)
      }

      const nowIso = this.now()
      const manifest: SyncManifest = {
        schemaVersion: SCHEMA_VERSION,
        generatedBy: deviceId,
        generatedAt: nowIso,
        shows: merged.shows,
        artists: merged.artists,
        enums: merged.enums,
        media: merged.media,
        settings: settingsToManifestSettings(settingsChoice),
        tombstones: merged.tombstones,
        ...(settingsUpdatedAt ? { settingsUpdatedAt } : {}),
      }
      const bytes = this.codec.encode(strToU8(JSON.stringify(manifest)))

      try {
        await adapter.putManifest(bytes, remoteRaw?.etag)
        return { lastSyncAt: nowIso, shows: Object.keys(merged.shows).length, blobsUploaded }
      } catch (error) {
        if (isAppError(error) && error.code === 'precondition') {
          lastPrecondition = error
          continue
        }
        throw error
      }
    }

    throw lastPrecondition ?? new AppError('precondition', '远端数据频繁变化，请稍后重试')
  }

  private parseManifest(bytes: Uint8Array): SyncManifest {
    const decoded = this.codec.decode(bytes)
    let parsed: unknown
    try {
      parsed = JSON.parse(strFromU8(decoded))
    } catch {
      throw new AppError('validation', '远端 manifest.json 不是有效的 JSON')
    }
    return validateManifest(parsed)
  }

  private async loadSyncedBlobState(config: WebDavConfig): Promise<SyncedBlobsState> {
    const remoteKey = remoteKeyOf(config)
    const stored = await getSyncStateValue<unknown>(this.db, SYNCED_BLOBS_KEY)
    const hashes = new Set<string>()
    if (stored && typeof stored === 'object') {
      const record = stored as { remoteKey?: unknown; hashes?: unknown }
      if (record.remoteKey === remoteKey && Array.isArray(record.hashes)) {
        for (const hash of record.hashes) {
          if (typeof hash === 'string' && hash) {
            hashes.add(hash)
          }
        }
      }
    }
    return { remoteKey, hashes }
  }

  private async saveSyncedBlobState(state: SyncedBlobsState): Promise<void> {
    await setSyncStateValue(this.db, SYNCED_BLOBS_KEY, {
      remoteKey: state.remoteKey,
      hashes: Array.from(state.hashes),
    })
  }

  private async rememberRemoteBlob(config: WebDavConfig, hash: string): Promise<void> {
    const state = await this.loadSyncedBlobState(config)
    if (state.hashes.has(hash)) {
      return
    }
    state.hashes.add(hash)
    await this.saveSyncedBlobState(state)
  }

  private async readLocalSide(deviceId: string): Promise<LocalSide> {
    const [shows, artists, enums, mediaRows, tombstones, settings] = await Promise.all([
      this.db.shows.toArray(),
      this.db.artists.toArray(),
      this.db.enums.toArray(),
      this.db.media.toArray(),
      getTombstones(this.db),
      this.settingsRepository.get(),
    ])
    return {
      shows: indexById<Show>(shows),
      artists: indexById<Artist>(artists),
      enums: indexById<EnumItem>(enums),
      media: indexByHash(mediaRows),
      tombstones,
      deviceId,
      settings,
    }
  }

  private async applyMerged(
    merged: SnapshotCollections,
    settings: Settings,
    settingsUpdatedAt: string | null,
  ): Promise<void> {
    this.applying = true
    try {
      await this.db.transaction(
        'rw',
        [
          this.db.shows,
          this.db.artists,
          this.db.enums,
          this.db.media,
          this.db.settings,
          this.db.syncState,
        ],
        async () => {
          const showIds = await this.db.shows.toCollection().primaryKeys()
          for (const id of showIds) {
            if (!merged.shows[id]) {
              await this.db.shows.delete(id)
            }
          }
          const artistIds = await this.db.artists.toCollection().primaryKeys()
          for (const id of artistIds) {
            if (!merged.artists[id]) {
              await this.db.artists.delete(id)
            }
          }
          const enumIds = await this.db.enums.toCollection().primaryKeys()
          for (const id of enumIds) {
            if (!merged.enums[id]) {
              await this.db.enums.delete(id)
            }
          }

          await this.db.shows.bulkPut(Object.values(merged.shows))
          await this.db.artists.bulkPut(Object.values(merged.artists))
          await this.db.enums.bulkPut(Object.values(merged.enums))
          await this.db.media.bulkPut(Object.values(merged.media))
          await this.db.settings.put({ ...settings, key: 'app' })
          if (settingsUpdatedAt) {
            await this.db.syncState.put({ key: 'settingsUpdatedAt', value: settingsUpdatedAt })
          }
          for (const [id, purgedAt] of Object.entries(merged.tombstones)) {
            const existing = await this.db.syncState.get(`tombstone:${id}`)
            if (!existing || typeof existing.value !== 'string' || purgedAt > existing.value) {
              await this.db.syncState.put({ key: `tombstone:${id}`, value: purgedAt })
            }
          }
        },
      )
    } finally {
      this.applying = false
    }
    this.onWrite?.()
    await this.dict?.preload()
    await this.onDataChanged?.()
  }

  /** 本地写操作后 30s 防抖推送（同步写回本地时通过 applying 标记跳过） */
  private installWriteHooks(): void {
    const tables = [this.db.shows, this.db.artists, this.db.enums, this.db.settings, this.db.media]
    for (const table of tables) {
      table.hook('creating', () => this.scheduleAutoSync())
      table.hook('updating', () => this.scheduleAutoSync())
      table.hook('deleting', () => this.scheduleAutoSync())
    }
  }

  private scheduleAutoSync(): void {
    if (!this.autoSync || this.applying) {
      return
    }
    if (this.autoTimer) {
      clearTimeout(this.autoTimer)
    }
    this.autoTimer = setTimeout(() => {
      this.autoTimer = null
      void this.autoSyncIfConfigured()
    }, this.autoSyncDebounceMs)
    const handle = this.autoTimer as unknown as { unref?: () => void }
    if (typeof handle.unref === 'function') {
      handle.unref()
    }
  }

  private async autoSyncIfConfigured(): Promise<void> {
    try {
      const config = await this.getConfig()
      if (!config || !config.baseUrl.trim()) {
        return
      }
      await this.syncNow()
    } catch {
      // 自动同步失败写入 lastError，由设置页展示；不打断用户操作
    }
  }
}
